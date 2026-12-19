// src/motor.js
// Motor de sessões (ADR 0006): abre e conduz sessões do Claude Code pelo Agent SDK, com o `claude` instalado e o
// login do plano, nunca pela API (src/ambiente.js). Cada sessão viva é uma consulta (`query`) com uma fila de
// entrada: o que você manda entra no turno em andamento ou abre o seguinte. O stream vira eventos de hook no store
// (grade, Filas, vigia e Avisos seguem iguais) e itens da conversa do detalhe (src/motor-eventos.js). A sessão fica
// no banco até ser encerrada; sem processo (o painel reiniciou, o claude caiu ou o ssh caiu) ela fica Desligada, e a
// próxima mensagem a retoma com o mesmo id, na mesma máquina. Numa VPS o claude roda pelo ssh (src/remoto.js) e o
// título, o contexto e o histórico vêm do transcript de lá, lido pelo runner da Carga. Nas sessões de leitura
// (Investigação e Análise, src/modos.js) o query leva a trava (src/trava-motor.js) e as ferramentas do painel
// (src/ferramentas-painel.js); a sessão Livre abre sem a trava, mas num worktree próprio (src/worktree.js, ADR 0015)
// que o painel sobe ao fim de cada turno e remove ao encerrar, se tudo subiu. A Sessão principal de uma Demanda, em
// todo modo, tem a `abrir_filha` (#243): a chamada põe o cartão de Máquina e espera o dono escolher onde a filha abre
// (abrirFilha) ou recusar (recusarFilha); a filha é da mesma Demanda e não abre outras. A filha tem a `relatar` (#244):
// no fim de cada turno dela, o relato (ou "terminou sem relato"), a branch e o commit vão à principal, que acorda.
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { ambienteDoMotor, motivoDaChave, motivoForaDoPlano } from './ambiente.js';
import { MAC_ID } from './config.js';
import { ABRIR_FILHA, acoesDoPainel, RELATAR, servidorDoPainel } from './ferramentas-painel.js';
import { motivoDaRecusa, numeroDoTicket, recadoDaFilha } from './filha.js';
import { leiturasDaInvestigacao } from './investigacao.js';
import { CAMPOS, retratoDoResult } from './medicao.js';
import { FICA_NA_ANALISE, FICA_NA_INVESTIGACAO, ehLeitura, itensDoPedido, mensagemDeTroca, nomeDoModo, pedidoComEntrega, primeiroPedido, recadoDoPainel } from './modos.js';
import { eventosDaMensagem, itensDaMensagem, itensDoHistorico, juntarItens } from './motor-eventos.js';
import { ambienteDoPerfil, opcoesDoPerfil, pluginsQueFaltam } from './perfil-painel.js';
import { criarCanUseTool } from './permissao-motor.js';
import { summarizeTranscript } from './remote.js';
import { fichaDoClienteNaSessao, fichasDaSessao } from './fichas-sessao.js';
import { regrasDoPainel } from './regras-painel.js';
import { ROTEIRO_DA_PRINCIPAL, roteiroDaFilha } from './roteiros.js';
import { criarSpawnRemoto, mensagensDoJsonl, scriptDoHistorico, scriptDoPkill, scriptDoTranscript } from './remoto.js';
import { describeTool } from './tools.js';
import { ganchosDaTrava } from './trava-motor.js';
import { nomeDaBranch } from './worktree.js';

/** Itens da conversa guardados em memória por sessão: duas páginas do detalhe (o resto continua no transcript). */
export const MAX_ITENS = 300;
/** Quanto o motor espera o accountInfo; sem resposta, a conta não foi conferida e a sessão é recusada. */
export const LIMITE_CONTA_MS = 30_000;
/** Na VPS o claude sobe pelo ssh e numa máquina que pode estar carregada: com load 51 em 2 CPUs passou dos 30 s. */
export const LIMITE_CONTA_VPS_MS = 90_000;
/** Quanto a lista de comandos espera a sessão viva (ou a retomada em curso) responder. */
export const LIMITE_COMANDOS_MS = 5_000;
const TRABALHANDO = new Set(['working', 'waiting']);
const INTERROMPIDO = 'Turno interrompido pelo painel.';
const HISTORICO_INDISPONIVEL = 'histórico indisponível';
/** Leituras pelo runner da Carga (ssh com ControlMaster): o fim do transcript, o histórico e o pkill. */
const LEITURA_MS = 20_000;
/** "Recomendou dar por resolvida": a linha da conversa quando a `propor_saida` guarda a recomendação. */
const RECOMENDOU = Object.freeze({ resolver: 'dar por resolvida', refazer: 'tentar de novo', inconclusiva: 'nada: a Investigação ficou inconclusiva' });
/** O Mac para o runner (src/carga-rotas.js): a Investigação lê o `pmset` dele. */
const MAQUINA_DO_MAC = Object.freeze({ id: MAC_ID, nome: 'Mac', tipo: 'mac' });
/**
 * Quanto a nova tentativa de limpar uma Sobra espera: a pendente (a Máquina não respondeu) refaz na primeira leitura
 * boa; a que ficou espera o dono agir lá, e cada tentativa roda o git na Máquina.
 */
const REFAZER_LIMPEZA_MS = Object.freeze({ pendente: 0, ficou: 10 * 60_000 });
/** A branch remota que o gh do Mac não conseguiu ler ou apagar tenta de novo depois disto (#247). */
const REFAZER_REMOTA_MS = 10 * 60_000;
/** "Entregou achados à demanda": a linha da conversa quando a ferramenta `entregar` guarda a entrega. */
const ENTREGOU = Object.freeze({ achados: 'achados', proposta: 'uma proposta', plano: 'um plano', spec: 'uma spec', decisoes: 'decisões', ficha: 'a proposta da Ficha' });
const SEM_WORKTREE = 'Sem worktree: a pasta do projeto não é um clone git com origin, e a sessão abre nela.';
const JA_HA_CARTAO = 'já há um cartão de Máquina esperando o dono: espere a resposta dele antes de propor outra filha';
const semCartao = () => Object.assign(new Error('o cartão já foi respondido'), { code: 'sem-cartao' });
/** Onde o claude da sessão roda: o worktree dela, se tiver; senão a pasta do projeto. */
const pastaDe = (sessao) => sessao?.worktree ?? sessao?.cwd;
const textoDaFila = (n) => (n === 1
  ? 'A mensagem que estava na fila vai no próximo turno.'
  : `As ${n} mensagens que estavam na fila vão no próximo turno.`);

/** Fila de entrada assíncrona: o que entra por `por` sai no for-await do SDK, na ordem; `fechar` encerra. */
export function criarFila() {
  const itens = [];
  let acordar = null;
  let fechada = false;
  const despertar = () => {
    const resolver = acordar;
    acordar = null;
    resolver?.();
  };
  return {
    por(item) {
      if (fechada) return;
      itens.push(item);
      despertar();
    },
    fechar() {
      fechada = true;
      despertar();
    },
    async *[Symbol.asyncIterator]() {
      for (;;) {
        while (itens.length && !fechada) yield itens.shift();
        if (fechada) return;
        await new Promise((resolve) => { acordar = resolve; });
      }
    },
  };
}

/** Sem o accountInfo no prazo: quem demorou foi o claude (ou a máquina), não a conta. */
function motivoDaDemora(maquina, ms) {
  const prazo = `(mais de ${Math.round(ms / 1000)} s)`;
  return maquina
    ? `o claude da ${maquina.nome} demorou demais para abrir ${prazo}; a máquina pode estar carregada, tente de novo`
    : `o claude demorou demais para abrir ${prazo}; tente de novo`;
}

/** A promessa ou null depois de `ms`. */
export function comLimite(promessa, ms) {
  let timer;
  const limite = new Promise((resolve) => { timer = setTimeout(resolve, ms, null); });
  return Promise.race([promessa, limite]).finally(() => clearTimeout(timer));
}

/**
 * @param {object} deps query e getSessionMessages (do SDK; falsos nos testes), claudePath, permissions, store,
 *   banco, transcriptOf(cwd, id) e, opcionais, agora(), gerarId(), onErro(contexto, erro, campos do log), limiteConta e limiteContaVps (ms),
 *   maquinas (as da Carga, src/carga.js), run (o runner da Carga), spawnar (o spawn do ssh), pastaLocal (o cwd do
 *   query das sessões de VPS: uma pasta do Mac), ferramentas ({ createSdkMcpServer, tool } do SDK, para o servidor
 *   do painel nas sessões de leitura), limiteComandos (ms) e worktrees (src/worktree.js, criarWorktrees: sem ele, a
 *   Livre abre na pasta do projeto)
 */
export function createMotor(deps) {
  const { query, getSessionMessages, claudePath, permissions, store, banco, transcriptOf } = deps;
  const { agora = Date.now, gerarId = randomUUID, onErro = () => {}, limiteConta = LIMITE_CONTA_MS } = deps;
  const { limiteContaVps = LIMITE_CONTA_VPS_MS, limiteComandos = LIMITE_COMANDOS_MS } = deps;
  const { maquinas = [], run = null, spawnar = spawn, pastaLocal = homedir(), ferramentas = null } = deps;
  // A Investigação de uma Divergência lê o log do painel (src/registro.js) e a Raia da Ação (para filtrar o log).
  const { lerLog = () => [], raiaDe = () => null, medicao = null } = deps;
  // A recomendação da Investigação (propor_saida) muda o cartão da Divergência: a Mesa relê.
  const { aoRecomendar = () => {} } = deps;
  const { worktrees = null, branchesRemotas = null } = deps;
  /** O texto do settings.json do usuário do Mac: dele o Perfil só tira o log-job (src/perfil-painel.js). */
  const { settingsDoMac = () => readFileSync(join(homedir(), '.claude', 'settings.json'), 'utf8') } = deps;
  /** id → { q, fila, ocupada, interrompendo, encerrando } das sessões com processo. */
  const vivas = new Map();
  /** id → abertura ou retomada em andamento: as mensagens que chegam nesse meio esperam o mesmo processo. */
  const abrindo = new Map();
  const passandoParaLivre = new Set();
  /** Sessões com uma troca de modo em curso: duas trocas ao mesmo tempo mandariam a instrução duas vezes. */
  const trocandoModo = new Set();
  /** id → { itens, seq }: seq muda a cada item novo, para o detalhe saber que deve reler. */
  const conversas = new Map();
  /** id → os passos que esperam o resultado (tool_use_id → tool_use), entre uma mensagem do stream e outra. */
  const passosAbertos = new Map();
  /** id → título da Demanda (ou o da filha): o nome da sessão do motor no painel, sem ler o banco a cada snapshot. */
  const titulos = new Map();
  /**
   * principal → o cartão de Máquina da `abrir_filha` que espera o dono ({ id, titulo, pedido, repositorio, modo, porque,
   * ticket, desde, responder }). Só em memória: a chamada que espera morre com o processo.
   */
  const cartoes = new Map();
  /** filha → o relato do turno em curso ({ feito, falta }), até o fim do turno levá-lo à principal. */
  const relatos = new Map();
  /** id → o fim do system prompt (Regras e Fichas) da abertura, que a retomada repete. */
  const fimDosPrompts = new Map();

  const eventoBase = (id) => {
    const sessao = banco.sessao(id);
    // O cwd do evento é a pasta do projeto (o projeto da grade sai dela); o transcript fica onde o claude roda.
    const transcript = sessao ? transcriptOf(pastaDe(sessao), id) : null;
    return { session_id: id, ...(sessao && { cwd: sessao.cwd }), ...(transcript && { transcript_path: transcript }) };
  };
  /** Nome da máquina da sessão no store: null no Mac (como os hooks locais), o nome dela numa VPS. */
  const machineDe = (id) => {
    const maquina = banco.sessao(id)?.maquina;
    return maquina && maquina !== MAC_ID ? maquina : null;
  };

  /** A Máquina da sessão (src/carga.js, listaDeMaquinas); null no Mac. Lança se ela saiu dos Ajustes. */
  function maquinaDe(id) {
    const nome = machineDe(id);
    if (!nome) return null;
    const maquina = maquinas.find((m) => m.id === nome);
    if (!maquina) throw Object.assign(new Error(`a máquina ${nome} não está mais nos Ajustes`), { code: 'sem-maquina' });
    return maquina;
  }

  /** O evento vai ao store com a máquina (sem ela o store o recusa como conflito); na VPS, lê o transcript quando ele pede. */
  function ingerir(id, evento) {
    const machine = machineDe(id);
    const resultado = store.ingest(evento, { machine });
    if (machine && resultado?.wantsTranscript) lerMetaRemota(id);
    return resultado;
  }
  const emitir = (id, parcial) => ingerir(id, { ...eventoBase(id), ...parcial });

  /** id → pediram de novo durante a leitura: uma leitura por sessão de cada vez, e a última vale. */
  const lendoMeta = new Map();
  /** Título, modelo, contexto e resumo da sessão da VPS, do fim do transcript de lá (como /remote/transcript). */
  function lerMetaRemota(id) {
    if (lendoMeta.has(id)) {
      lendoMeta.set(id, true);
      return;
    }
    let maquina;
    try {
      maquina = maquinaDe(id);
    } catch {
      return; // saiu dos Ajustes: a retomada é que diz por quê
    }
    const sessao = banco.sessao(id);
    if (!maquina || !sessao) return;
    lendoMeta.set(id, false);
    run(maquina, scriptDoTranscript(pastaDe(sessao), id), { timeout: LEITURA_MS })
      .then((texto) => store.applyTranscript(id, maquina.id, summarizeTranscript(texto, banco.medicao(id).turnos)))
      .catch((erro) => onErro(`transcript da ${maquina.nome}`, erro))
      .finally(() => {
        const deNovo = lendoMeta.get(id);
        lendoMeta.delete(id);
        if (deNovo) lerMetaRemota(id);
      });
  }

  /** Versão do claude vista no init de cada máquina: a da VPS diferente da do Mac vai ao log (o stream-json muda). */
  const versoes = new Map();
  function conferirVersao(id, versao) {
    if (!versao) return;
    // shortcut: só avisa depois que uma sessão do Mac mostrou a versão; sem ela, a da VPS passa calada até o próximo init.
    const onde = machineDe(id) ?? MAC_ID;
    versoes.set(onde, versao);
    const doMac = versoes.get(MAC_ID);
    if (onde !== MAC_ID && doMac && doMac !== versao) onErro(`claude da ${onde}`, new Error(`versão ${versao}, diferente da do Mac (${doMac})`));
  }

  function avisarPluginsQueFaltam(id, plugins) {
    const faltam = pluginsQueFaltam(plugins);
    if (faltam.length) anotar(id, [{ tipo: 'aviso', texto: `Plugins do Perfil do painel que faltam na ${nomeDaMaquina(id)}: ${faltam.join(', ')}. A sessão segue sem eles.`, em: agora() }]);
  }

  function anotar(id, novos) {
    if (!novos.length) return;
    const atual = conversas.get(id) ?? { itens: [], seq: 0 };
    conversas.set(id, { ...atual, itens: juntarItens(atual.itens, novos).slice(-MAX_ITENS), seq: atual.seq + 1 });
    store.notify();
  }

  /** Mudou algo do detalhe fora da conversa (proposta, entrega respondida): o seq muda e o detalhe relê. */
  function tocar(id) {
    const atual = conversas.get(id) ?? { itens: [], seq: 0 };
    conversas.set(id, { ...atual, seq: atual.seq + 1 });
    store.notify();
  }

  /** O modo atual da sessão, do banco: a troca vale na hora para a trava e para a medição. */
  const modoDe = (id) => banco.sessao(id)?.modo ?? 'livre';

  function anotarRecusa(id, nome, input) {
    anotar(id, [{ tipo: 'trava', texto: `Recusado pela trava: ${describeTool(nome, input)} (modo ${nomeDoModo(modoDe(id))}, só leitura)`, em: agora() }]);
  }

  /** O que as ferramentas do painel mudaram vira uma linha na conversa (e o detalhe relê a entrega ou a proposta). */
  function aoMudarPeloPainel(id, { entrega, proposta, saida }) {
    const texto = saida ? `Recomendou ${RECOMENDOU[saida]}` : entrega ? `Entregou ${ENTREGOU[entrega]} à demanda` : `Propôs passar para ${nomeDoModo(proposta)}`;
    anotar(id, [{ tipo: 'nota', texto, em: agora() }]);
    if (saida) aoRecomendar();
  }

  /** A abrir_filha: o cartão entra e a chamada espera; lança se já há um esperando. */
  function pedirFilha(id, pedido, sinal) {
    if (cartoes.has(id)) throw new Error(JA_HA_CARTAO);
    return new Promise((responder) => {
      cartoes.set(id, { ...pedido, id: randomUUID(), desde: agora(), responder });
      sinal?.addEventListener('abort', () => soltarCartao(id, 'a chamada foi cancelada'), { once: true });
      tocar(id);
    });
  }

  /** A principal parou (encerrada, Desligada, interrompida): a chamada que esperava recebe a resposta, sem filha. */
  function soltarCartao(id, porque) {
    const cartao = cartoes.get(id);
    if (!cartao) return;
    cartoes.delete(id);
    cartao.responder(`O cartão de Máquina saiu sem resposta do dono (${porque}); nenhuma filha abriu.`);
    tocar(id);
  }

  /**
   * Abre a filha da principal `id` ({ titulo, pedido, modo, ticket }) na Máquina e na pasta dadas, com o modelo da
   * principal, e guarda a linha na conversa dela. Devolve { filha, nome, branch }; lança com o motivo.
   */
  async function abrirFilhaDe(id, { titulo, pedido, modo, ticket }, maquina, pasta) {
    const principal = banco.sessao(id);
    const demanda = banco.demanda(principal.demandaId);
    const filha = await abrir({ dono: { tipo: 'demanda', ...demanda, pasta }, modelo: principal.modelo, pedido, maquina, modo, principalId: id, titulo, ticket });
    const nome = nomeDaMaquina(filha);
    anotar(id, [{ tipo: 'filha', recusa: false, filhaId: filha, maquina: nome, noMac: maquina === MAC_ID, titulo, texto: `Filha aberta ${maquina === MAC_ID ? 'no' : 'na'} ${nome} por você: ${titulo}`, em: agora() }]);
    return { filha, nome, branch: banco.sessao(filha).branch };
  }

  /** O cartão que o dono responde: o que espera, com o mesmo id; senão já foi respondido. */
  function cartaoAberto(id, cartaoId) {
    const cartao = cartoes.get(id);
    if (!cartao || cartao.id !== cartaoId) throw semCartao();
    return cartao;
  }

  /**
   * O servidor `painel` e, nas de leitura, a trava (hooks). A de leitura tem entregar e propor_modo; a que pertence a uma
   * Ação é a Investigação da Divergência dela: o servidor ganha as leituras travadas nessa Ação. A principal de uma
   * Demanda tem a abrir_filha, e a filha, a relatar, as duas liberadas no modo auto. A Livre de uma Ação fica sem nada.
   */
  const opcoesDoPainel = (id) => {
    const sessao = banco.sessao(id);
    const deLeitura = ehLeitura(sessao.modo);
    // A Análise da ficha não abre filhas (#248): a filha Livre escreveria no repositório.
    const principal = Boolean(ferramentas && sessao.demandaId && !sessao.principalId && !daAnaliseDaFicha(sessao));
    const filha = Boolean(ferramentas && sessao.principalId);
    if (!deLeitura && !principal && !filha) return {};
    const { acaoId } = sessao;
    const leituras = deLeitura && acaoId ? leiturasDaInvestigacao({
      acaoId, banco, lerLog, raiaDe, agora, medicao,
      lerMensagens: (sessao) => lerMensagens(sessao.id, sessao),
      rodarNoMac: (script, opcoes) => run(MAQUINA_DO_MAC, script, opcoes),
    }) : null;
    const acoes = acoesDoPainel({ id, banco, agora, aoMudar: (oQue) => aoMudarPeloPainel(id, oQue), aoPedirFilha: (pedido, sinal) => pedirFilha(id, pedido, sinal),
      aoRelatar: (relato) => relatos.set(id, relato) });
    return {
      ...(deLeitura && {
        hooks: ganchosDaTrava({ modoDe: () => banco.sessao(id)?.modo, // sem padrão: linha sumida nega, não vira Livre
          aoRecusar: (nome, input) => anotarRecusa(id, nome, input) }),
      }),
      // A filha não entrega à Demanda nem propõe modo: o que ela acha vai à principal pela relatar.
      mcpServers: { painel: servidorDoPainel(ferramentas, acoes, { leituras, deLeitura: deLeitura && !filha, principal, filha }) },
      ...(principal && { allowedTools: [ABRIR_FILHA] }),
      ...(filha && { allowedTools: [RELATAR] }),
    };
  };

  /** id → o git em curso da sessão (fim de turno, limpeza): um de cada vez, na ordem, para a limpeza ver o push. */
  const gitEmCurso = new Map();
  function emSerie(id, tarefa) {
    // A falha da anterior já foi tratada por quem a pediu: a seguinte roda assim mesmo.
    const proxima = (gitEmCurso.get(id) ?? Promise.resolve()).catch(() => {}).then(tarefa)
      .finally(() => { if (gitEmCurso.get(id) === proxima) gitEmCurso.delete(id); });
    gitEmCurso.set(id, proxima);
    return proxima;
  }
  const maquinaDoGit = (id) => maquinaDe(id) ?? MAQUINA_DO_MAC;

  /** A Livre de uma Demanda abre num worktree próprio; sem clone git com origin, na pasta, com o aviso. Lança se o git falhar. */
  async function prepararWorktree(id, dono, modo, ticket) {
    if (!worktrees || modo !== 'livre' || dono.tipo !== 'demanda') return;
    let criado;
    try {
      criado = await worktrees.criar(maquinaDoGit(id), { repo: dono.pasta, branch: nomeDaBranch(dono.titulo, id, numeroDoTicket(ticket)) });
    } catch (erro) {
      throw new Error(`não consegui criar o worktree: ${erro.message}`);
    }
    if (criado) banco.gravarWorktree(id, criado);
    else anotar(id, [{ tipo: 'aviso', texto: SEM_WORKTREE, em: agora() }]);
  }

  /**
   * Fim do turno: commit do que sobrou e push da branch. A falha vira aviso no Detalhe; a sessão segue. Resolve com
   * `{ commit }`, `{ erro }` ou null (sem worktree); nunca rejeita.
   */
  function subirBranch(id) {
    const sessao = banco.sessao(id);
    if (!worktrees || !sessao?.worktree) return Promise.resolve(null);
    return emSerie(id, () => worktrees.subir(maquinaDoGit(id), sessao)).then((commit) => ({ commit }), (erro) => {
      anotar(id, [{ tipo: 'aviso', texto: `O push da branch ${sessao.branch} falhou: ${erro.message}`, em: agora() }]);
      onErro(`push da sessão ${id.slice(0, 8)}`, erro);
      return { erro: erro.message };
    });
  }

  /**
   * Fim do turno de uma filha: depois do push, o relato do turno (ou "terminou sem relato", com o fim da resposta), a
   * branch e o commit vão à principal, que acorda (a Desligada retoma). A principal encerrada não recebe nada.
   */
  function acordarPrincipal(id, resposta, pushDoTurno) {
    const sessao = banco.sessao(id);
    if (!sessao?.principalId) return;
    // Lido agora: o turno seguinte da filha pode relatar de novo antes de o push acabar.
    const relato = relatos.get(id) ?? null;
    relatos.delete(id);
    const onde = `${sessao.maquina === MAC_ID ? 'no' : 'na'} ${nomeDaMaquina(id)}`;
    pushDoTurno.then((push) => {
      const principal = banco.sessao(sessao.principalId);
      if (!principal || principal.encerradaEm) return undefined;
      const recado = recadoDaFilha({ titulo: sessao.titulo ?? titulos.get(id), onde, relato, resposta, branch: sessao.branch, push });
      return enviar(sessao.principalId, recado);
    }).catch((erro) => onErro(`recado da filha ${id.slice(0, 8)} à principal`, erro));
  }

  /**
   * Encerrada: remove o worktree e a branch local se tudo subiu e grava o resultado (src/banco.js, `sobras`): limpa,
   * ficou (trabalho que não subiu, o git recusou ou a Máquina saiu dos Ajustes, com o motivo na conversa) ou pendente
   * (a Máquina não respondeu). Limpa e com a Demanda concluída, cuida da branch remota (#247). Tudo em série com o
   * resto do git da sessão. Nunca rejeita.
   */
  function limparWorktree(id) {
    if (!worktrees || !banco.sessao(id)?.worktree) return Promise.resolve();
    return emSerie(id, async () => {
      if (banco.sessao(id).limpeza !== 'limpa') await limparLocal(id);
      await limparRemota(id);
    });
  }

  async function limparLocal(id) {
    const sessao = banco.sessao(id);
    let resultado;
    try {
      resultado = await worktrees.limpar(maquinaDoGit(id), { ...sessao, repo: sessao.cwd });
    } catch (erro) {
      // A Máquina que saiu dos Ajustes não volta sozinha: a Sobra fica com o motivo, não "pendente".
      if (erro.code === 'sem-maquina') return banco.gravarLimpeza(id, { limpeza: 'ficou', motivo: erro.message }, agora());
      banco.gravarLimpeza(id, { limpeza: 'pendente', motivo: erro.message }, agora());
      if (sessao.limpeza !== 'pendente') onErro(`limpeza do worktree da sessão ${id.slice(0, 8)}`, erro);
      return undefined;
    }
    const { removido, motivo } = resultado;
    banco.gravarLimpeza(id, removido ? { limpeza: 'limpa' } : { limpeza: 'ficou', motivo }, agora());
    // A nova tentativa que esbarra no mesmo motivo não repete o aviso.
    if (!removido && (sessao.limpeza !== 'ficou' || sessao.limpezaMotivo !== motivo)) {
      anotar(id, [{ tipo: 'aviso', texto: `O worktree ficou (${motivo}): ${sessao.worktree}`, em: agora() }]);
    }
    return undefined;
  }

  /**
   * A branch remota da sessão, com a Demanda concluída e o worktree já limpo (antes disso, apagá-la deixaria o
   * trabalho que não subiu sem remoto para conferir): com PR mergeado na ponta dela, sai do GitHub; sem, vira a
   * pergunta da página da Demanda; o gh que falha deixa pendente, e a leitura da Carga do Mac tenta de novo.
   */
  async function limparRemota(id) {
    const sessao = banco.sessao(id);
    if (!branchesRemotas || sessao.limpeza !== 'limpa' || !sessao.branch || !['pendente', null].includes(sessao.remota)) return;
    if (!banco.demanda(sessao.demandaId)?.concluidaEm) return;
    try {
      const lida = await branchesRemotas.ler(sessao);
      if (!lida.existe) return banco.gravarRemota(id, 'fora');
      if (!lida.mergeada) return banco.gravarRemota(id, 'pergunta', lida.info);
      await branchesRemotas.apagar(sessao);
      banco.gravarRemota(id, 'apagada');
    } catch (erro) {
      banco.gravarRemota(id, 'pendente', { motivo: erro.message, em: agora() });
      if (sessao.remota !== 'pendente') onErro(`branch remota da sessão ${id.slice(0, 8)}`, erro);
    }
  }

  function fechar(viva) {
    viva.encerrando = true;
    viva.fila.fechar();
    viva.q.close();
  }

  function medir(id, result) {
    const retrato = retratoDoResult(result);
    // Um result de crash vem zerado: gravado, ele viraria o acumulado anterior e o turno seguinte contaria a sessão inteira.
    if (CAMPOS.every((campo) => retrato[campo] === 0)) return;
    try {
      banco.gravarTurno({ sessaoId: id, fim: agora(), duracaoMs: result.duration_ms ?? 0, resultado: result.subtype ?? '', modo: modoDe(id), retrato });
    } catch (erro) {
      onErro('medição do turno', erro);
    }
  }

  /** Fora do plano: encerra no banco e no painel e mostra o motivo. Nunca roda pela API. */
  function encerrarRecusada(id, motivo) {
    permissions.cancelSession(id);
    soltarCartao(id, 'a sessão foi encerrada');
    if (!banco.encerrarSessao(id, agora())) return;
    limparWorktree(id);
    emitir(id, { hook_event_name: 'StopFailure', error: motivo });
    anotar(id, [{ tipo: 'aviso', texto: motivo, em: agora() }]);
    store.end(id);
  }

  function recusar(id, viva, motivo) {
    fechar(viva);
    if (vivas.get(id) === viva) vivas.delete(id);
    encerrarRecusada(id, motivo);
  }

  /**
   * Começo de turno. Ordem real do CLI (2.1.332) com uma mensagem que vira turno próprio: running, init, result (fim
   * do turno 1), init (o turno da fila, SEM running), result, idle. Depois de um Interromper o turno seguinte pode vir
   * com running. Nos dois, o turno volta a contar como ocupado e a sessão, a trabalhando.
   */
  function comecarTurno(id, viva) {
    // Sem pedido ainda (a abertura do processo), não é turno; o mandar já marca o começo do primeiro.
    if (!viva.ultimoPedido) return;
    viva.ocupada = true;
    if (!TRABALHANDO.has(store.get(id)?.status)) emitir(id, { hook_event_name: 'UserPromptSubmit', prompt: viva.ultimoPedido });
  }

  function aoMudarEstado(id, viva, estado) {
    if (estado === 'idle') viva.ocupada = false;
    if (estado === 'running') comecarTurno(id, viva);
  }

  /** Sem processo: o painel continua mostrando a sessão, Desligada; a próxima mensagem a retoma. */
  function desligar(id, viva, erro) {
    fechar(viva);
    if (vivas.get(id) === viva) vivas.delete(id);
    permissions.cancelSession(id);
    soltarCartao(id, 'a sessão ficou Desligada');
    // O turno caiu antes do fim: o relato dele não vale para o turno da retomada.
    relatos.delete(id);
    if (erro) {
      onErro(`sessão do motor ${id.slice(0, 8)}`, erro, {
        evento: 'sessao.caiu', sessao: id, maquina: machineDe(id) ?? MAC_ID, porque: viva.remoto?.motivo, erro: viva.remoto?.stderr || erro,
      });
      // Saída conhecida do ssh (127, 255) no lugar do "exited with code" do SDK.
      emitir(id, { hook_event_name: 'StopFailure', error: `o claude parou: ${viva.remoto?.motivo ?? erro.message}` });
    }
    store.marcarMotor(id, { desligada: true });
  }

  function aoReceber(id, viva, msg) {
    if (msg.type === 'system' && msg.subtype === 'session_state_changed') {
      aoMudarEstado(id, viva, msg.state);
      return;
    }
    if (msg.type === 'system' && msg.subtype === 'init') {
      const motivo = motivoDaChave(msg.apiKeySource);
      if (motivo) {
        recusar(id, viva, motivo);
        return;
      }
      conferirVersao(id, msg.claude_code_version);
      avisarPluginsQueFaltam(id, msg.plugins);
      comecarTurno(id, viva);
    }
    if (msg.type === 'assistant' && !msg.parent_tool_use_id) {
      const texto = (msg.message?.content ?? []).filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim();
      if (texto) viva.ultimoTexto = texto;
    }
    if (msg.type === 'result') {
      viva.ocupada = false;
      medir(id, msg);
      const pushDoTurno = subirBranch(id);
      // O result de erro vem sem o texto: o fim da resposta é o último que ela escreveu.
      const resposta = msg.result || viva.ultimoTexto;
      viva.ultimoTexto = '';
      if (viva.interrompendo) {
        // O dono cortou o turno: a principal segue dormindo, e o relato do turno cortado não vale para o seguinte.
        relatos.delete(id);
        viva.interrompendo = false;
        emitir(id, { hook_event_name: 'Stop' });
        anotar(id, [{ tipo: 'aviso', texto: INTERROMPIDO, em: agora() }]);
        return;
      }
      acordarPrincipal(id, resposta, pushDoTurno);
    }
    eventosDaMensagem(msg).forEach((evento) => emitir(id, evento));
    if (!passosAbertos.has(id)) passosAbertos.set(id, new Map());
    anotar(id, itensDaMensagem(msg, agora(), passosAbertos.get(id)));
  }

  async function consumir(id, viva) {
    let falha = null;
    try {
      for await (const msg of viva.q) {
        aoReceber(id, viva, msg);
        if (viva.encerrando) return;
      }
    } catch (erro) {
      falha = erro;
    }
    // Fora do try: uma falha ao desligar vai para o .catch de quem chamou, não some.
    if (!viva.encerrando) desligar(id, viva, falha);
  }

  // A Máquina remota que saiu dos Ajustes já recusou no maquinaDe: sem achar, é o Mac sem nomeLocal.
  const nomeDaMaquina = (id) => maquinas.find((m) => m.id === banco.sessao(id)?.maquina)?.nome ?? MAQUINA_DO_MAC.nome;

  /** As Regras do painel da sessão: o papel (a filha tem a principal gravada), o dono, o Ticket, a Máquina e a pasta. */
  function regrasDaSessao(id, pasta) {
    const sessao = banco.sessao(id);
    const dono = sessao.acaoId ? banco.lerAcao(sessao.acaoId) : banco.demanda(sessao.demandaId);
    return regrasDoPainel({
      papel: sessao.principalId ? 'filha' : 'principal',
      dono: { tipo: sessao.acaoId ? 'acao' : 'demanda', titulo: dono?.titulo ?? titulos.get(id) },
      ticket: sessao.ticket ?? undefined,
      maquina: nomeDaMaquina(id),
      pasta,
    });
  }

  /**
   * As Fichas do projeto da Demanda (src/fichas-sessao.js); '' na Ação, no projeto sem cadastro e sem Bloco pensado. A
   * Análise da ficha do cliente (#249) não é de um projeto: leva só a Ficha do cliente.
   */
  function fichasDaDemanda(id) {
    const demanda = banco.demanda(banco.sessao(id).demandaId);
    if (demanda?.cliente) return fichaDoClienteNaSessao(demanda.cliente, banco.fichaDoCliente(demanda.cliente));
    const projeto = demanda?.projeto && banco.projeto(demanda.projeto);
    if (!projeto) return '';
    return fichasDaSessao(projeto, banco.fichaDoProjeto(projeto.nome), banco.fichaDoCliente(projeto.cliente));
  }

  /**
   * O texto do fim do system prompt: as Regras e as Fichas, montado uma vez e repetido na retomada, para o cache valer;
   * a Ficha editada no meio da sessão vale para a próxima.
   * shortcut: guardado em memória, então a retomada depois de reiniciar o painel lê as Fichas de novo; guardar no banco
   * se isso passar a pesar.
   */
  function fimDoPrompt(id, pasta) {
    if (!fimDosPrompts.has(id)) fimDosPrompts.set(id, [regrasDaSessao(id, pasta), fichasDaDemanda(id)].filter(Boolean).join('\n\n'));
    return fimDosPrompts.get(id);
  }

  /** Abre o processo (nova ou retomada) e confere a conta antes de qualquer pedido. Numa VPS, pelo ssh. */
  async function iniciar(id, { cwd, modelo, retomar }) {
    const maquina = maquinaDe(id);
    // A saída conhecida do ssh vira o motivo na tela (src/remoto.js, motivoDaSaida).
    const remoto = { motivo: null, stderr: '' };
    const fila = criarFila();
    const q = query({
      prompt: fila,
      options: {
        pathToClaudeCodeExecutable: claudePath,
        // Na VPS o cwd só serve ao spawn local (uma pasta de lá daria ENOENT no Mac); a pasta de lá vai no comando.
        cwd: maquina ? pastaLocal : cwd,
        ...(maquina && {
          // base: o herdado do processo do painel (tokens, ids) fica fora da linha do ssh; o que o motor e o SDK somam vai.
          spawnClaudeCodeProcess: criarSpawnRemoto({ maquina, pasta: cwd, base: process.env, spawnar, aoSair: (motivo, stderr) => Object.assign(remoto, { motivo, stderr }) }),
        }),
        model: modelo,
        // O Perfil do painel, não a configuração do usuário da Máquina (src/perfil-painel.js).
        ...opcoesDoPerfil(),
        // As Regras do painel e as Fichas no fim do system prompt: o mesmo texto na abertura e na retomada.
        systemPrompt: { type: 'preset', preset: 'claude_code', append: fimDoPrompt(id, cwd) },
        env: ambienteDoPerfil(ambienteDoMotor(process.env, { pastas: [dirname(process.execPath), dirname(claudePath)] }), maquina ? null : settingsDoMac),
        canUseTool: criarCanUseTool({ permissions, evento: (parcial) => ({ ...eventoBase(id), ...parcial }), aoPedir: (evento) => ingerir(id, evento) }),
        ...opcoesDoPainel(id),
        ...(retomar ? { resume: id } : { sessionId: id }),
      },
    });
    const viva = { q, fila, ocupada: false, interrompendo: false, encerrando: false, ultimoPedido: '', remoto };
    consumir(id, viva).catch((erro) => onErro(`sessão do motor ${id.slice(0, 8)}`, erro));
    let motivo;
    let recusa = false;
    try {
      const limite = maquina ? limiteContaVps : limiteConta;
      const conta = await comLimite(q.accountInfo(), limite);
      motivo = conta ? motivoForaDoPlano(conta) : motivoDaDemora(maquina, limite);
      // Só a garantia do plano recusa (e encerra na retomada); a demora deixa a sessão Desligada para tentar de novo.
      recusa = Boolean(conta && motivo);
    } catch (erro) {
      motivo = `o claude não abriu: ${remoto.motivo ?? erro.message}`;
    }
    // O processo caiu enquanto a conta era conferida (o consumir já o desligou).
    if (!motivo && viva.encerrando) motivo = remoto.motivo ?? 'o claude parou ao abrir';
    if (motivo) {
      fechar(viva);
      throw Object.assign(new Error(motivo), recusa && { code: 'fora-do-plano' });
    }
    // Encerrada enquanto o processo abria (Encerrar durante o abrir ou a retomada): não fica um processo órfão.
    if (banco.sessao(id)?.encerradaEm) {
      fechar(viva);
      throw Object.assign(new Error('sessão encerrada'), { code: 'encerrada' });
    }
    vivas.set(id, viva);
    store.marcarMotor(id, { desligada: false });
    return viva;
  }

  function mandar(id, viva, texto) {
    const status = viva.ocupada ? 'queued' : 'delivered';
    // A instrução do modo vai ao claude, mas na tela vira um item próprio e não conta como o seu pedido.
    const { itens, visivel } = itensDoPedido(texto, agora());
    viva.ocupada = true;
    viva.ultimoPedido = visivel;
    // Com uuid: o SDK só lista em still_queued (Interromper) as mensagens que têm um.
    viva.fila.por({ type: 'user', message: { role: 'user', content: texto }, parent_tool_use_id: null, session_id: '', uuid: randomUUID() });
    emitir(id, { hook_event_name: 'UserPromptSubmit', prompt: visivel });
    anotar(id, itens);
    return status;
  }

  /** As mensagens guardadas: no Mac pelo SDK; na VPS, o fim do transcript de lá pelo runner. Lança se falhar. */
  async function lerMensagens(id, sessao) {
    const maquina = maquinaDe(id);
    if (!maquina) return getSessionMessages(id, { dir: pastaDe(sessao) });
    return mensagensDoJsonl(await run(maquina, scriptDoHistorico(pastaDe(sessao), id), { timeout: LEITURA_MS }));
  }

  /** A conversa guardada → itens. Lança se falhar. */
  const lerHistorico = async (id, sessao) => itensDoHistorico(await lerMensagens(id, sessao));

  /** id → leitura do histórico em andamento: quem pede a conversa nesse meio espera a mesma. */
  const lendoHistorico = new Map();
  /**
   * A conversa guardada entra na memória ao reabrir ou ao ler o detalhe. Se a leitura falhar, a sessão segue com o
   * aviso (parcial) e a próxima chamada tenta de novo; depois de dar certo, não lê mais.
   */
  function carregarHistorico(id) {
    if (conversas.has(id) && !conversas.get(id).parcial) return Promise.resolve();
    if (!lendoHistorico.has(id)) lendoHistorico.set(id, lerConversa(id).finally(() => lendoHistorico.delete(id)));
    return lendoHistorico.get(id);
  }

  async function lerConversa(id) {
    let itens;
    try {
      itens = (await lerHistorico(id, banco.sessao(id))).slice(-MAX_ITENS);
    } catch (erro) {
      onErro('conversa guardada', erro);
      if (!conversas.has(id)) conversas.set(id, { itens: [{ tipo: 'aviso', texto: HISTORICO_INDISPONIVEL, em: agora() }], seq: 0, parcial: true });
      return;
    }
    const atual = conversas.get(id);
    if (!atual) conversas.set(id, { itens, seq: 0 });
    else if (atual.parcial) {
      // O transcript já tem o que entrou depois do aviso: a leitura nova substitui tudo.
      conversas.set(id, { itens, seq: atual.seq + 1 });
      store.notify();
    }
  }

  /**
   * Sem tty, o claude da VPS pode seguir vivo depois de o ssh cair (no meio de uma ferramenta). Antes de retomar,
   * encerra o que sobrou dessa sessão, para não haver dois processos no mesmo transcript.
   */
  async function encerrarOrfao(id) {
    const maquina = maquinaDe(id);
    if (!maquina) return;
    await run(maquina, scriptDoPkill(id), { timeout: LEITURA_MS }).catch((erro) => onErro(`claude antigo na ${maquina.nome}`, erro));
  }

  function retomar(id) {
    if (!abrindo.has(id)) {
      const sessao = banco.sessao(id);
      // Juntos: uma VPS fora do ar custa um tempo-limite, não dois.
      const pronta = Promise.all([carregarHistorico(id), encerrarOrfao(id)])
        .then(() => iniciar(id, { cwd: pastaDe(sessao), modelo: sessao.modelo, retomar: true }))
        .catch((erro) => {
          // A garantia do plano recusou: a sessão encerra, não fica Desligada tentando de novo.
          if (erro.code === 'fora-do-plano') encerrarRecusada(id, erro.message);
          // Encerrada no meio da retomada: um StopFailure agora a traria de volta ao painel como erro.
          else if (!banco.sessao(id)?.encerradaEm) emitir(id, { hook_event_name: 'StopFailure', error: `não consegui retomar a sessão: ${erro.message}` });
          throw erro;
        })
        .finally(() => abrindo.delete(id));
      abrindo.set(id, pronta);
    }
    return abrindo.get(id);
  }

  /**
   * Abre a sessão do dono (`{ tipo: 'demanda' | 'acao', id, titulo, pasta, projeto }`) no modo pedido, na máquina pedida, e
   * manda o primeiro pedido (com a instrução do modo na frente, se for de leitura). A sessão de uma Demanda leva o
   * Roteiro da principal, outro Roteiro (`roteiro`: o objeto, como o da Análise da ficha) ou nenhum (`roteiro: false`,
   * a filha antiga); a Sessão filha (`principalId`, com o `titulo` dela e o `ticket`) leva o Roteiro da filha. Devolve o
   * id; lança com o motivo.
   */
  async function abrir({ dono, modelo, pedido, maquina = MAC_ID, modo = 'livre', roteiro = true, principalId = null, titulo = null, ticket = null }) {
    const id = gerarId();
    const donoDaSessao = dono.tipo === 'acao' ? { acaoId: dono.id } : { demandaId: dono.id };
    banco.criarSessao({ id, ...donoDaSessao, modo, maquina, modelo, cwd: dono.pasta, abertaEm: agora(), principalId, titulo, ticket });
    titulos.set(id, titulo ?? dono.titulo);
    conversas.set(id, { itens: [], seq: 0 });
    emitir(id, { hook_event_name: 'SessionStart' });
    // Em `abrindo`: uma mensagem de outra tela enquanto a conta é conferida espera este processo, não abre outro.
    const pronto = prepararWorktree(id, dono, modo, ticket).then(() => iniciar(id, { cwd: pastaDe(banco.sessao(id)), modelo, retomar: false }));
    abrindo.set(id, pronto);
    try {
      // A de leitura de uma Ação é a Investigação da Divergência dela: a instrução própria (src/modos.js). A sessão de
      // uma Demanda é a principal dela e leva o Roteiro (ADR 0016); a de uma Ação, não.
      // A filha leva o dela (relatar ao fim de cada turno, #244; a Livre de um Ticket, também assumir e fechar a issue,
      // #251); a Análise da ficha, o objeto que veio em `roteiro`.
      const doPapel = principalId ? roteiroDaFilha(ticket, modo) : roteiro === true ? ROTEIRO_DA_PRINCIPAL : roteiro || null;
      mandar(id, await pronto, primeiroPedido(modo, pedido, { divergencia: dono.tipo === 'acao', roteiro: dono.tipo === 'demanda' && roteiro ? doPapel : null, ficha: Boolean(dono.ficha) }));
    } catch (erro) {
      // Se o Encerrar chegou antes, ele já encerrou no banco e no painel.
      if (banco.encerrarSessao(id, agora())) {
        limparWorktree(id);
        emitir(id, { hook_event_name: 'StopFailure', error: erro.message });
        store.end(id);
      }
      throw erro;
    } finally {
      abrindo.delete(id);
    }
    return id;
  }

  /** 'delivered' (abre um turno) ou 'queued' (entra no turno em andamento ou no seguinte). Retoma se Desligada. */
  async function enviar(id, texto) {
    const sessao = banco.sessao(id);
    if (!sessao || sessao.encerradaEm) throw Object.assign(new Error('sessão não encontrada'), { code: 'nao-encontrada' });
    return mandar(id, vivas.get(id) ?? await retomar(id), texto);
  }

  /** Religa a sessão Desligada sem mandar nada (a recuperação da Mesa, spec 3.6); a viva fica. Lança se não retomou. */
  async function religar(id) {
    const sessao = banco.sessao(id);
    if (!sessao || sessao.encerradaEm) throw Object.assign(new Error('sessão não encontrada'), { code: 'nao-encontrada' });
    if (!vivas.has(id)) await retomar(id);
  }

  /** Fecha o processo, nega o pedido pendente e encerra no banco (a proposta sai junto). true se ela estava aberta. */
  function encerrar(id) {
    const viva = vivas.get(id);
    if (viva) {
      fechar(viva);
      vivas.delete(id);
    }
    permissions.cancelSession(id);
    soltarCartao(id, 'a sessão foi encerrada');
    relatos.delete(id);
    const mudou = banco.encerrarSessao(id, agora());
    if (mudou) limparWorktree(id);
    fimDosPrompts.delete(id);
    store.end(id);
    return mudou;
  }

  /** A sessão aberta no banco, ou o erro que a rota traduz (404). */
  function sessaoAberta(id) {
    const sessao = banco.sessao(id);
    if (!sessao || sessao.encerradaEm) throw Object.assign(new Error('sessão não encontrada'), { code: 'nao-encontrada' });
    return sessao;
  }
  const modoInvalido = (texto) => Object.assign(new Error(texto), { code: 'modo-invalido' });
  const daAnaliseDaFicha = (sessao) => Boolean(sessao.demandaId && banco.demanda(sessao.demandaId)?.ficha);

  return {
    disponivel: () => Boolean(claudePath),
    /** A sessão é do motor (aberta pelo painel, viva, Desligada ou encerrada)? */
    conhece: (id) => typeof id === 'string' && Boolean(banco.sessao(id)),
    abrir,
    enviar,
    /** O modo da sessão do motor; undefined se não for do motor. */
    modo: (id) => banco.sessao(id)?.modo,
    /**
     * Investigação ↔ Análise na mesma sessão: grava o modo, limpa a proposta (a trava muda na hora) e manda a
     * instrução do modo novo (entra na fila se houver turno; retoma se Desligada). Devolve o status do enviar.
     */
    async trocarModo(id, modo) {
      const sessao = sessaoAberta(id);
      if (sessao.acaoId) throw modoInvalido(FICA_NA_INVESTIGACAO);
      if (daAnaliseDaFicha(sessao)) throw modoInvalido(FICA_NA_ANALISE);
      if (typeof modo !== 'string' || !ehLeitura(sessao.modo) || !ehLeitura(modo) || modo === sessao.modo) {
        throw modoInvalido('a troca na mesma sessão é só entre Investigação e Análise');
      }
      if (trocandoModo.has(id)) throw Object.assign(new Error('já está trocando de modo'), { code: 'em-andamento' });
      trocandoModo.add(id);
      try {
        // Primeiro o processo vivo: uma retomada que falha deixa o modo como estava.
        const viva = vivas.get(id) ?? await retomar(id);
        sessaoAberta(id); // encerrada durante a retomada: não grava nem manda
        banco.mudarModo(id, modo);
        return mandar(id, viva, mensagemDeTroca(modo));
      } finally {
        trocandoModo.delete(id);
      }
    },
    /**
     * Leitura → Livre: abre uma sessão Livre na mesma demanda, máquina, pasta e modelo, com o pedido e, se pedida,
     * a entrega mais nova anexada. Só depois de ela abrir encerra a de leitura; se falhar, a de leitura continua.
     */
    async passarParaLivre(id, { pedido, comEntrega }) {
      const sessao = sessaoAberta(id);
      if (!ehLeitura(sessao.modo)) throw modoInvalido('a sessão já é Livre');
      // Uma Livre que escreve, dona da Ação, sairia da Divergência por fora do dono (ADR 0008).
      if (sessao.acaoId) throw modoInvalido(FICA_NA_INVESTIGACAO);
      if (daAnaliseDaFicha(sessao)) throw modoInvalido(FICA_NA_ANALISE);
      if (passandoParaLivre.has(id)) throw Object.assign(new Error('já está passando para Livre'), { code: 'em-andamento' });
      passandoParaLivre.add(id);
      try {
        // A Livre é da mesma demanda (a de leitura de uma Ação, a Investigação, foi recusada acima).
        const demanda = banco.demanda(sessao.demandaId);
        const entrega = comEntrega ? banco.ultimaEntrega(demanda.id) : null;
        // A filha que passa para Livre continua filha, na pasta dela (a da Máquina dela, não a do Mac).
        const nova = await abrir({
          dono: { tipo: 'demanda', ...demanda, pasta: sessao.cwd }, modelo: sessao.modelo, pedido: pedidoComEntrega(pedido, entrega), maquina: sessao.maquina,
          modo: 'livre', principalId: sessao.principalId, titulo: sessao.titulo, ticket: sessao.ticket,
        });
        // Concluída enquanto a Livre abria: a nova não fica órfã numa demanda concluída.
        if (banco.demanda(demanda.id)?.concluidaEm) {
          encerrar(nova);
          throw Object.assign(new Error('demanda concluída'), { code: 'encerrada' });
        }
        encerrar(id);
        // A entrega foi junto para a Livre: ela já é a resposta (spec 3.6).
        if (entrega && banco.responderEntregaPorId(entrega.id, agora())) tocar(nova);
        return nova;
      } finally {
        passandoParaLivre.delete(id);
      }
    },
    /** O cartão de Máquina que a principal pôs e espera o dono, sem a função de resposta; null sem cartão. */
    cartaoDaFilha(id) {
      const cartao = cartoes.get(id);
      if (!cartao) return null;
      const { responder, abrindo, ...visivel } = cartao;
      return visivel;
    },
    /**
     * O dono escolheu a Máquina no cartão: abre a filha na mesma Demanda, com o modelo da principal, na `pasta` daquela
     * Máquina (quem chama a resolve e confere), e responde a abrir_filha com o id. Se não abrir, o cartão fica para o
     * dono tentar outra Máquina. Devolve o id da filha; lança com o motivo.
     */
    async abrirFilha(id, { cartao: cartaoId, maquina, pasta }) {
      sessaoAberta(id);
      const cartao = cartaoAberto(id, cartaoId);
      if (cartao.abrindo) throw Object.assign(new Error('a filha já está abrindo'), { code: 'em-andamento' });
      cartao.abrindo = true;
      let aberta;
      try {
        aberta = await abrirFilhaDe(id, cartao, maquina, pasta);
      } finally {
        cartao.abrindo = false;
      }
      const { filha, nome, branch } = aberta;
      // A principal parou enquanto a filha abria: a chamada já foi respondida; a filha fica, e a página a mostra.
      if (cartoes.get(id) === cartao) {
        cartoes.delete(id);
        cartao.responder(`O dono escolheu ${maquina === MAC_ID ? 'o' : 'a'} ${nome}: a filha ${filha} («${cartao.titulo}») abriu lá${branch ? `, na branch ${branch}` : ''}. Ela trabalha sozinha; siga o seu plano.`);
      }
      return filha;
    },
    /**
     * A filha que o dono pede pela página da Demanda (#245), sem cartão: abre como a do cartão, na `pasta` daquela
     * Máquina (quem chama confere), e a principal recebe um Recado do painel com o id, o título e a branch (entra no
     * turno em curso; parada, abre um; Desligada, religa). Devolve o id da filha sem esperar o recado; lança com o motivo.
     */
    async abrirFilhaDoDono(id, { titulo, pedido, modo, ticket, maquina, pasta }) {
      sessaoAberta(id);
      const { filha, nome, branch } = await abrirFilhaDe(id, { titulo, pedido, modo, ticket }, maquina, pasta);
      const recado = [
        `O dono abriu ${ticket ? `pelo Mapa, para o Ticket ${ticket},` : 'pela página da Demanda'} uma filha ${maquina === MAC_ID ? 'no' : 'na'} ${nome}: ${filha} («${titulo}», ${nomeDoModo(modo)})${branch ? `, na branch ${branch}` : ''}.`,
        `Pedido: «${pedido}»`,
        `Ela trabalha sozinha e relata a você quando acabar o turno; siga o seu plano.${cartoes.has(id) ? ' Ela não responde ao seu cartão de Máquina, que segue esperando o dono.' : ''}`,
      ].join('\n');
      // A filha já abriu: o recado que falha (a principal não religou) fica na conversa dela e no log, sem desfazer nada.
      enviar(id, recadoDoPainel(recado)).catch((erro) => {
        onErro(`passar à principal ${id.slice(0, 8)} o recado da filha`, erro);
        anotar(id, [{ tipo: 'aviso', texto: `Não consegui passar à principal o recado da filha ${titulo} (${erro.message}). Conte a ela pela conversa.`, em: agora() }]);
      });
      return filha;
    },
    /** O dono recusou a filha: o motivo vai à principal, que segue sem ela. Lança se o motivo falta ou o cartão já foi respondido. */
    recusarFilha(id, { cartao: cartaoId, motivo }) {
      sessaoAberta(id);
      const cartao = cartaoAberto(id, cartaoId);
      if (cartao.abrindo) throw Object.assign(new Error('a filha já está abrindo'), { code: 'em-andamento' });
      const limpo = motivoDaRecusa(motivo);
      cartoes.delete(id);
      cartao.responder(`O dono recusou a filha: «${limpo}». Siga sem ela.`);
      anotar(id, [{ tipo: 'filha', recusa: true, motivo: limpo, titulo: cartao.titulo, texto: `Recusada por você: “${limpo}”`, em: agora() }]);
    },
    /** "Agora não": a proposta sai; nada é mandado à sessão. */
    descartarProposta(id) {
      sessaoAberta(id);
      banco.descartarProposta(id);
      tocar(id);
    },
    /** Grava a conclusão, responde a entrega mais nova e encerra as sessões vivas. false se já estava concluída. */
    concluir(demandaId) {
      if (!banco.concluirDemanda(demandaId, agora())) return false;
      banco.responderEntrega(demandaId, agora());
      for (const s of banco.sessoesDaDemanda(demandaId)) {
        // A encerrada antes, com o worktree que ficou ou ficou pendente, tenta de novo agora (#246).
        if (s.encerradaEm) {
          limparWorktree(s.id);
          continue;
        }
        try {
          encerrar(s.id);
        } catch (erro) {
          onErro(`encerrar a sessão ${s.id.slice(0, 8)} ao concluir`, erro);
        }
      }
      return true;
    },
    /**
     * Uma leitura boa da Carga da Máquina (src/carga.js, `aoLer`): refaz a limpeza das Sobras dela, a pendente logo e a
     * que ficou depois de dez minutos (o dono tem de subir ou descartar lá). Resolve ao acabar.
     */
    limparSobras(maquinaId) {
      const vez = banco.sobras().filter((s) => s.maquina === maquinaId && !gitEmCurso.has(s.sessaoId)
        && (!s.limpeza || agora() - s.limpezaEm >= REFAZER_LIMPEZA_MS[s.limpeza]));
      // O gh das branches remotas roda no Mac: a leitura boa dele refaz as pendentes depois de dez minutos.
      const remotas = maquinaId !== MAC_ID ? [] : banco.remotasPendentes().filter((s) => !gitEmCurso.has(s.id)
        && (!s.remota || agora() - (s.remotaInfo?.em ?? 0) >= REFAZER_REMOTA_MS));
      return Promise.all([...vez.map((s) => limparWorktree(s.sessaoId)), ...remotas.map((s) => limparWorktree(s.id))]);
    },
    /** Continuar (a faixa de concluir): a entrega mais nova fica respondida; a conversa segue aberta. */
    continuar(demandaId) {
      const mudou = banco.responderEntrega(demandaId, agora());
      banco.sessoesDaDemanda(demandaId).filter((s) => !s.encerradaEm).forEach((s) => tocar(s.id));
      return mudou;
    },
    async interromper(id) {
      const viva = vivas.get(id);
      if (!viva?.ocupada) return { interrompida: false, naFila: 0 };
      viva.interrompendo = true;
      // O pedido pendente do turno sai como "negado" (os do motor não têm tempo-limite).
      permissions.cancelSession(id);
      soltarCartao(id, 'o turno foi interrompido');
      const recibo = await viva.q.interrupt();
      const naFila = recibo?.still_queued?.length ?? 0;
      if (naFila) anotar(id, [{ tipo: 'aviso', texto: textoDaFila(naFila), em: agora() }]);
      return { interrompida: true, naFila };
    },
    encerrar,
    religar,
    async conversa(id) {
      await carregarHistorico(id);
      return conversas.get(id).itens;
    },
    seq: (id) => conversas.get(id)?.seq ?? 0,
    /**
     * De onde vem a lista de comandos da sessão (spec 4.2), sem abrir processo: viva → { itens } (a lista do SDK, do
     * próprio processo), Desligada → { maquina, pasta } (src/comandos.js lista), encerrada ou desconhecida → null.
     * Lança se a viva não responde, ou a retomada em curso não termina, em `limiteComandos`.
     */
    async fonteDeComandos(id) {
      const sessao = banco.sessao(id);
      if (!sessao || sessao.encerradaEm) return null;
      let viva = vivas.get(id);
      if (!viva && abrindo.has(id)) {
        viva = await comLimite(abrindo.get(id).catch(() => null), limiteComandos);
        if (!viva) throw new Error('a sessão ainda está abrindo');
      }
      if (!viva) return { maquina: sessao.maquina, pasta: pastaDe(sessao) };
      const itens = await comLimite(viva.q.supportedCommands(), limiteComandos);
      if (!itens) throw new Error('a sessão não respondeu a tempo');
      return { itens };
    },
    /** O git em curso da sessão (fim de turno, limpeza) terminar; resolve na hora se não há nenhum. */
    gitDaSessao: (id) => (gitEmCurso.get(id) ?? Promise.resolve()).catch(() => {}),
    /** Título do dono da sessão (aberta ou semeada por este processo); undefined se não for do motor. */
    titulo: (id) => titulos.get(id),
    /**
     * Ao subir o servidor: as sessões abertas no banco voltam ao painel como Desligadas, e as que o banco já encerrou
     * saem do painel (ele caiu entre o encerramento no banco e o estado ir ao disco).
     */
    semear() {
      store.all().filter((sessao) => sessao.motor && banco.sessao(sessao.id)?.encerradaEm).forEach((sessao) => store.end(sessao.id));
      banco.sessoesAbertas().forEach((sessao) => {
        const dono = sessao.acaoId ? banco.lerAcao(sessao.acaoId) : banco.demanda(sessao.demandaId);
        if (dono) titulos.set(sessao.id, sessao.titulo ?? dono.titulo);
        if (!store.get(sessao.id)) emitir(sessao.id, { hook_event_name: 'SessionStart' });
        store.marcarMotor(sessao.id, { desligada: true });
      });
    },
    /** No desligamento do servidor: fecha os processos; no banco elas seguem abertas e voltam Desligadas. */
    fecharTudo() {
      [...vivas.values()].forEach(fechar);
      vivas.clear();
    },
  };
}
