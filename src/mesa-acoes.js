// src/mesa-acoes.js
// As ações da Mesa (spec do PR 8, 3.8 a 3.10): o ▶ de uma caixa ou gaveta vira uma Demanda do motor no clone da raia,
// com o comando do jp. Cada pedido é uma linha da `mesa_acao`: espera por vaga, roda, termina pelo registro local
// das Sessões de passo (a chave apareceu e sumiu) ou é cancelada na espera. A parte pura fica exportada para os testes.
// Os tipos do CATALOGO de src/acoes.js (review, publicação do review, descartes, release, Train, conferir e login) são
// Ações (spec da Mesa com Ações, 3.6): gravadas como registradas antes de abrir, com sessão sem Demanda ou com o script
// pela medição, e confirmadas pela conferência (src/acoes-conferencia.js). O reexecutar do Pipeline
// (#126) chama a API do Woodpecker.
import { randomUUID } from 'node:crypto';
import { CATALOGO, ESPERA_FORA, SUMIDA_MS, aplicar, efeitoDe, esperadoDe, semResposta } from './acoes.js';
import { MODOS } from './modos.js';
import { AVISO, avisoOf } from './vigia.js';
import { raiaPeloId } from './mesa-raias.js';
import { pipelineDaFicha } from './mesa-plugin.js';
import { chave as chaveDoNome } from './projetos.js';

export const ACOES = Object.freeze([
  'review', 'publicar_review', 'release', 'train', 'reexecutar_pipeline', 'conferir', 'conferir_todas', 'login', 'descartar_rascunho', 'descartar_registro',
  'validar', 'reprovar',
]);
export const DECISOES = Object.freeze(['publicar', 'trocar', 'descartar']);
const GRUPO = Object.freeze({ revisar: 'revisar', staging: 'publicarHml', validacao: 'validacao', production: 'publicarProd' });
const AMBIENTE = Object.freeze({ staging: 'hml', production: 'prod' });
const NOME_DO_AMBIENTE = Object.freeze({ staging: 'Staging', production: 'Production' });
const MODO = Object.freeze({
  review: 'revisao', publicar_review: 'revisao', release: 'publicacao', train: 'publicacao',
  conferir: 'publicacao', conferir_todas: 'publicacao', login: 'livre',
});
const UM_PR = new Set(['publicar_review', 'release', 'reexecutar_pipeline', 'conferir', 'validar', 'reprovar']);
const VALIDACAO = new Set(['validar', 'reprovar']);
/** A nota que o validar leva quando você não escreve uma: o `--note` diz o que foi validado. */
const NOTA_DO_VALIDAR = 'validado pela Mesa';
const DIA = 24 * 60 * 60_000;
const MINUTO = 60_000;
const MAX_RESUMO = 2000;
const VENCIDO = 'o login do Dev-flow venceu';
const FORA = 'o Dev-flow não respondeu; os ▶ voltam quando ele responder';


const falha = (status, texto) => Object.assign(new Error(texto), { status });
const emEspera = (l) => Boolean(l.espera?.em_espera);
/** O número da Change, o que a Mesa mostra: o `prod`, ou o que houver. */
export const numeroDaChange = (l) => l.prod ?? l.hml ?? l.review;
const nomeDa = (maquinas, id) => maquinas.find((m) => m.id === id)?.nome ?? id;
const noNa = (maquinas, id) => `${id === 'mac' ? 'no' : 'na'} ${nomeDa(maquinas, id)}`;

/** A chave do registro local que a ação cria (só review, release e train), ou null. */
export function chaveDaAcao({ acao, pr, caixa }) {
  if (acao === 'review') return `review-${pr}`;
  if (acao === 'release' || acao === 'train') return `esteira-${AMBIENTE[caixa]}`;
  return null;
}

/** O que cada ação pede (spec 3.8): { modo, pedido, titulo }. `n` conta as Changes; `prompt` vem do flow-actions do jp. */
export function pedidoDaAcao(acao, { pr, caixa, n, raia, prompt, maquinaNome }) {
  const amb = caixa === 'production' ? 'production' : 'staging';
  const pedido = {
    review: `/jp:pr-review ${pr} --session`,
    publicar_review: `/jp:pr-review ${pr} --publish`,
    release: `/jp:flow train ${amb} --only ${pr} --session`,
    train: `/jp:flow train ${amb} --session`,
    reexecutar_pipeline: `reexecutar o Pipeline do #${pr} no Woodpecker`,
    conferir: prompt,
    conferir_todas: prompt,
    login: '/jp:devflow login',
    validar: `flow-validated.sh ${pr} --note`,
    reprovar: `event.sh ${pr} rejected --note`,
  }[acao];
  const titulo = {
    review: `Review #${pr} · ${raia}`,
    publicar_review: `Publicar review #${pr} · ${raia}`,
    release: `Publicar #${pr} em ${NOME_DO_AMBIENTE[caixa]} · ${raia}`,
    train: `Train ${NOME_DO_AMBIENTE[amb]} · ${raia} (${n})`,
    reexecutar_pipeline: `Reexecutar o Pipeline #${pr} · ${raia}`,
    conferir: `Conferir a Espera #${pr} · ${raia}`,
    conferir_todas: `Conferir a Espera (${n}) · ${raia}`,
    login: `Login do Dev-flow · ${maquinaNome}`,
    validar: `Validar #${pr} · ${raia}`,
    reprovar: `Reprovar #${pr} · ${raia}`,
  }[acao];
  return { modo: MODO[acao], pedido, titulo };
}

/** A caixa que a ação usa: a fixa (Revisar) ou a do corpo, conferida. Lança 400. */
function caixaDoPedido(acao, caixa) {
  if (acao === 'review' || acao === 'publicar_review') return 'revisar';
  if (VALIDACAO.has(acao)) return 'validacao';
  if (acao === 'login') return null;
  const aceitas = acao.startsWith('conferir') ? Object.keys(GRUPO) : ['staging', 'production'];
  if (!aceitas.includes(caixa)) throw falha(400, 'caixa inválida para a ação');
  return caixa;
}

/**
 * As ações de um pedido da rota, cada uma { acao, caixa, pr, change }: o `review` com vários PRs vira várias, na ordem
 * da caixa. Cada Change tem de estar na caixa da última leitura (Desvio 4). Lança 400 (pedido torto) ou 409.
 */
export function acoesDoPedido(raia, corpo, leitura) {
  const { acao } = corpo;
  if (!ACOES.includes(acao)) throw falha(400, 'ação desconhecida');
  const caixa = caixaDoPedido(acao, corpo.caixa);
  if (acao === 'login') {
    if (!raia.clones[corpo.maquina]) throw falha(409, 'a raia não tem o clone nesta máquina');
    return [{ acao, caixa, pr: null, change: null, maquina: corpo.maquina }];
  }
  if (!leitura) throw falha(409, 'a raia ainda não foi medida');
  const linhas = leitura.grupos?.[GRUPO[caixa]] ?? [];
  const prs = corpo.prs ?? [];
  if (acao === 'train' || acao === 'conferir_todas') {
    const delas = linhas.filter((l) => (acao === 'train' ? !emEspera(l) : emEspera(l)));
    if (!delas.length) throw falha(409, acao === 'train' ? 'nada para subir nesta caixa' : 'nada em Espera nesta caixa');
    // A Train confirma por Change, cada uma pelo PR do ambiente (o evento deploy_* dela).
    const prDa = (l) => {
      if (acao !== 'train') return numeroDaChange(l);
      const pr = caixa === 'staging' ? l.hml : l.prod;
      if (pr == null) throw falha(409, `a Change #${numeroDaChange(l)} não tem o PR de ${AMBIENTE[caixa] === 'prod' ? 'PROD' : 'HML'}`);
      return pr;
    };
    return [{ acao, caixa, pr: null, change: null, changes: delas.map((l) => ({ change: numeroDaChange(l), pr: prDa(l) })) }];
  }
  if (!prs.length || (UM_PR.has(acao) && prs.length !== 1)) throw falha(400, UM_PR.has(acao) ? 'a ação pede um PR' : 'a ação pede os PRs');
  const achadas = linhas.filter((l) => prs.includes(numeroDaChange(l)));
  if (achadas.length !== new Set(prs).size) throw falha(409, 'a Change saiu da caixa; meça de novo');
  return achadas.map((l) => {
    const change = numeroDaChange(l);
    if (acao === 'conferir' && !emEspera(l)) throw falha(409, 'a Change não está em Espera');
    let pr = change;
    if (acao === 'review' || acao === 'publicar_review') pr = l.review ?? l.hml ?? l.prod;
    else if (acao === 'release' || acao === 'reexecutar_pipeline') pr = caixa === 'staging' ? l.hml : l.prod;
    // A Validação grava no PR de PROD (o `flow validate` e o `flow reject` do jp), sem sessão, pelo Mac.
    else if (VALIDACAO.has(acao)) pr = l.prod;
    if (pr == null) throw falha(409, `a Change #${change} não tem o PR de ${AMBIENTE[caixa] === 'prod' || VALIDACAO.has(acao) ? 'PROD' : 'HML'}`);
    // A Validação e o reexecutar rodam no Mac, sem sessão.
    if (VALIDACAO.has(acao) || acao === 'reexecutar_pipeline') return { acao, caixa, pr, change, maquina: 'mac' };
    // A release de uma Change em Espera é o "publicar assim mesmo": pede nota.
    return acao === 'release' && emEspera(l) ? { acao, caixa, pr, change, assimMesmo: true } : { acao, caixa, pr, change };
  });
}

/** O bloqueio de uma ação (spec 3.8 e Desvio 13): o texto da recusa, ou null. `ativas` são as linhas da Mesa. */
export function bloqueio(acao, { passos, ativas, maquinas }) {
  const outras = ativas.filter((a) => a.id !== acao.id);
  if (acao.chave && outras.some((a) => a.chave === acao.chave)) return 'já pedida pela Mesa';
  if (acao.acao === 'review') {
    const vivo = passos.find((p) => p.passo === 'review' && p.pr === acao.pr);
    if (vivo) return `em review por @${vivo.login} ${noNa(maquinas, vivo.maquina)}`;
  }
  if (acao.acao === 'release' || acao.acao === 'train') {
    const train = passos.find((p) => p.passo === 'train');
    if (train) return `Train de ${NOME_DO_AMBIENTE[train.ambiente] ?? train.ambiente} viva ${noNa(maquinas, train.maquina)}`;
    const daMesa = outras.find((a) => a.chave?.startsWith('esteira-'));
    if (daMesa) return `Train de ${daMesa.chave === 'esteira-prod' ? 'Production' : 'Staging'} pedida pela Mesa`;
  }
  return null;
}

/** O veredito do rascunho em palavras: o jp grava `approved` (antes `aprovado`) ou `review`, que é pedir mudanças. */
export const aprovado = (veredito) => /^(approved|aprovado)$/i.test(String(veredito ?? ''));
const NOME_DO_VEREDITO = (sim) => (sim ? 'aprovado' : 'pedindo mudanças');

/**
 * O que a Mesa escreve na sessão de review quando você decide pela linha (a sessão espera o seu OK, pr-review
 * reference-session.md, passo 3). Ela mesma publica, põe as dependências no corpo e fecha o registro.
 */
export function textoDaDecisao(decisao, { pr, veredito }) {
  const sim = aprovado(veredito);
  if (decisao === 'publicar') return `OK pela Mesa: publique o review do #${pr} como está no rascunho (${NOME_DO_VEREDITO(sim)}) e feche o passo.`;
  if (decisao === 'trocar') {
    const efeito = sim ? 'os achados voltam ao autor' : 'os achados ficam como sugestão e não seguram o merge';
    return `Pela Mesa: troque o veredito do #${pr} para ${NOME_DO_VEREDITO(!sim)} (${efeito}), salve o rascunho de novo e publique. Se o publish.sh recusar, pare e diga por quê.`;
  }
  return `Pela Mesa: desisto deste review. Descarte o rascunho (rascunho.sh discard ${pr}) e feche o registro (session.sh close review-${pr}), sem publicar nada.`;
}

/** O fim do passo pelo registro (Desvio 1): 'fim' (vista e sumiu), 'vivo' (está lá) ou 'antes' (ainda não apareceu). */
export function fimPeloRegistro(acao, chaves) {
  if (chaves.includes(acao.chave)) return 'vivo';
  return acao.vista ? 'fim' : 'antes';
}

/** A Ação como o GET /api/mesa e o POST a entregam: o selo (Efeito esperado) e quem pediu. */
export function vistaDaAcao(a, sessao = null, situacao = null, { pergunta = null, emFundo = false } = {}) {
  const [primeira] = a.changes;
  return {
    id: a.id, tipo: a.tipo, estado: a.estado, caixa: a.caixa, changes: a.changes, change: primeira?.change ?? null, pr: primeira?.pr ?? null,
    titulo: a.titulo, assunto: a.contexto?.titulo ?? null, efeito: efeitoDe(a), motivo: a.motivo, quem: a.quem, maquina: a.maquina, modelo: a.modelo, pedidaEm: a.pedidaEm,
    sessionId: sessao?.id ?? null, situacao, pergunta, emFundo,
  };
}

/**
 * @param {object} deps banco, medicao (src/mesa-medicao.js), raias(), maquinas() ([{ id, nome }]), abrirDemanda
 *   (src/actions.js), abrirSessaoDaAcao (src/actions.js), conferir(acaoId) (pede a conferência da Ação já), escolher(raia, { recusas }) → id da máquina ou null, motor ({ concluir, conversa, enviar }), store
 *   ({ get }), avisar(aviso), avisarDivergencia(aviso) (o Aviso da Ação que vira Divergência: { status: 'acao', name, raia,
 *   acaoId }), prompts() → { checkPrompt, batchCheckPrompt }, modelo (PAINEL_MESA_MODELO ou null),
 *   pedidos(sessionId) → os pedidos pendentes da sessão (permissions.forSession), para a pergunta com opções,
 *   agora(), log(linha), onError(contexto, erro)
 */
export function createMesaAcoes(deps) {
  const {
    banco, medicao, raias, maquinas, abrirDemanda, abrirSessaoDaAcao, conferir = () => {}, escolher, motor, store, avisar, avisarDivergencia = () => {}, prompts, modelo = null, pedidos = () => [],
    woodpecker = null, agora = Date.now, log = () => {}, onError = () => {},
  } = deps;
  let fila = Promise.resolve();
  const decidindo = new Set();
  const lidaEm = new Map();
  /** As Trains da Mesa cujo `run` está vivo na máquina: a sessão ociosa está esperando ele, não você. */
  const emFundo = new Set();
  const perguntaDe = (sessionId) => {
    const p = pedidos(sessionId).find((x) => x.kind === 'question');
    return p ? { id: p.id, questions: p.questions } : null;
  };
  /** Uma vez de cada: a espera, o pedido e o tique não abrem sessões juntos. */
  const emFila = (fn) => {
    const vez = fila.then(fn);
    fila = vez.catch(() => {});
    return vez;
  };

  const raiaDa = (a) => raias().find((r) => chaveDoNome(r.projeto) === chaveDoNome(a.projeto) && chaveDoNome(r.repositorio) === chaveDoNome(a.repositorio)) ?? null;
  const sessaoDa = (a) => (a.demandaId ? banco.sessoesDaDemanda(a.demandaId).at(-1) ?? null : null);
  /** A situação da sessão para a Mesa: o turno acabou e só o segundo plano roda (`awaiting`) = parada, espera você. */
  const situacaoDe = (id) => {
    const s = id ? store.get(id) : null;
    if (!s) return null;
    return s.status === 'working' && s.awaiting ? 'idle' : s.status;
  };
  const recusas = () => Object.fromEntries(Object.entries(medicao.logins()).filter(([, l]) => l.estado === 'vencido').map(([id]) => [id, VENCIDO]));

  /** As Sessões de passo agora; o Dev-flow fora vira 409 (Desvio 14). */
  async function passosAgora(raia) {
    try {
      return await medicao.passosAgora(raia.id);
    } catch (error) {
      if (error.tipo === 'fora') throw Object.assign(falha(409, FORA), { tipo: 'fora' });
      throw falha(409, `as Sessões de passo não vieram: ${error.message}`);
    }
  }

  /** O pedido de uma Ação nova: train e conferir contam as Changes, e o conferir pede o prompt ao flow-actions do jp. */
  async function pedidoDaNova(nova, raia) {
    let prompt = null;
    if (nova.acao === 'conferir' || nova.acao === 'conferir_todas') {
      const { checkPrompt, batchCheckPrompt } = await prompts();
      const espera = (medicao.estado(raia.id).leitura?.grupos?.[GRUPO[nova.caixa]] ?? []).filter(emEspera);
      prompt = nova.acao === 'conferir' ? checkPrompt(espera.find((l) => numeroDaChange(l) === nova.change)) : batchCheckPrompt(espera);
      if (!prompt) throw falha(409, 'nada em Espera para conferir');
    }
    return pedidoDaAcao(nova.acao, { pr: nova.pr, caixa: nova.caixa, n: nova.changes?.length, raia: raia.nome, prompt, maquinaNome: nomeDa(maquinas(), nova.maquina) });
  }

  /** Abre a Demanda de uma linha esperando; false se não há máquina (fica esperando). Falha cancela a linha. */
  async function abrir(a, raia) {
    const m = a.maquina ?? escolher(raia, { recusas: recusas() });
    if (!m) return false;
    try {
      const { modo, pedido, titulo } = pedidoDaAcao(a.acao, { pr: a.pr, caixa: a.caixa, raia: raia.nome });
      const { demandaId, sessionId } = await abrirDemanda({
        titulo, pasta: raia.clones[m], projeto: raia.projeto, maquina: m, modelo: modelo ?? MODOS[modo].modelo,
        modo, pedido, vigiar: true,
      });
      banco.mudarAcao(a.id, { estado: 'rodando', maquina: m, demandaId });
      log(`mesa: ${a.acao} aberta (${titulo}, sessão ${sessionId.slice(0, 8)}, ${m})`);
    } catch (error) {
      banco.mudarAcao(a.id, { estado: 'cancelada', terminadaEm: agora(), resumo: error.message });
      onError(`a ação ${a.acao} da Mesa não abriu`, error);
    }
    return true;
  }

  /**
   * A espera por vaga (spec 3.9): a mais antiga primeiro, os bloqueios de novo; na primeira sem máquina, a Escolha para
   * e só as de máquina dada por você (vão mesmo no limite) seguem.
   */
  async function esperaAgora(passosDe = new Map()) {
    let semVaga = false;
    for (const a of banco.acoesAtivas().filter((x) => x.estado === 'esperando')) {
      if (semVaga && !a.maquina) continue;
      const raia = raiaDa(a);
      if (!raia) {
        banco.mudarAcao(a.id, { estado: 'cancelada', terminadaEm: agora(), resumo: 'a raia saiu da Mesa' });
        continue;
      }
      if (a.acao !== 'login') {
        if (!passosDe.has(raia.id)) {
          try {
            passosDe.set(raia.id, await passosAgora(raia));
          } catch {
            return; // o Dev-flow fora: tenta no próximo minuto
          }
        }
        const motivo = bloqueio(a, { passos: passosDe.get(raia.id), ativas: banco.acoesAtivas(), maquinas: maquinas() });
        if (motivo) {
          banco.mudarAcao(a.id, { estado: 'cancelada', terminadaEm: agora(), resumo: motivo });
          continue;
        }
      }
      if (!await abrir(a, raia)) semVaga = true;
    }
  }

  /** A máquina do rascunho do PR, pela lista guardada de cada máquina; lança 409 sem ela. */
  function maquinaDoRascunho(raia, pr) {
    const r = medicao.estado(raia.id).rascunhos.find((x) => x.pr === pr);
    if (!r) throw falha(409, 'o rascunho não está em nenhuma máquina; meça de novo');
    return r.maquina;
  }

  /** O último texto do Claude na sessão, até 2000 caracteres. */
  async function ultimoTexto(sessionId) {
    try {
      return (await motor.conversa(sessionId)).filter((i) => i.tipo === 'claude').at(-1)?.texto?.slice(0, MAX_RESUMO) ?? null;
    } catch {
      return null;
    }
  }

  /** Confere se o `run` da Train está vivo na máquina da Ação; falha na conferência conta como parada (avisa você). */
  async function verFundo(a, trabalhando) {
    if (trabalhando) {
      emFundo.delete(a.id);
      return;
    }
    const raia = raiaDa(a);
    try {
      const saida = raia ? await medicao.rodar(raia.id, a.maquina, 'train_rodando', { ambiente: a.caixa === 'production' ? 'production' : 'staging' }) : '';
      if (/^sim$/m.test(String(saida))) emFundo.add(a.id);
      else emFundo.delete(a.id);
    } catch {
      emFundo.delete(a.id);
    }
  }

  async function guardarPergunta(a, sessionId) {
    const texto = await ultimoTexto(sessionId);
    if (texto && banco.acao(a.id)?.estado === 'rodando') banco.mudarAcao(a.id, { resumo: texto });
  }

  async function terminar(a, sessionId, resumo = undefined) {
    const texto = resumo === undefined ? await ultimoTexto(sessionId) : resumo;
    banco.mudarAcao(a.id, { estado: 'terminada', terminadaEm: agora(), resumo: texto });
    if (a.demandaId) motor.concluir(a.demandaId);
    const raia = raiaDa(a);
    if (raia) medicao.pedir(raia.id, 'tudo');
    log(`mesa: ${a.acao} terminada (${a.chave ?? 'sem chave'})`);
  }

  /** Lê o registro da máquina da ação e decide (spec 3.10). `avisa` dá o Aviso do fim do turno. */
  async function decidir(a, sessao, { avisa }) {
    if (decidindo.has(a.id)) return;
    decidindo.add(a.id);
    try {
      const raia = raiaDa(a);
      if (!raia) return;
      let chaves;
      try {
        chaves = (await medicao.registrosAgora(raia.id, a.maquina)).map((r) => r.chave);
      } catch (error) {
        onError(`o registro local da ${a.maquina} não veio (a ação ${a.acao} segue)`, error);
        return; // ssh fora: não decide
      }
      lidaEm.set(a.id, agora());
      const atual = banco.acao(a.id);
      if (atual.estado !== 'rodando') return;
      const fim = fimPeloRegistro(atual, chaves);
      if (fim === 'vivo' && !atual.vista) banco.mudarAcao(a.id, { vista: true });
      if (fim === 'fim') {
        if (atual.chave) medicao.esquecer(raia.id, atual);
        await terminar(atual, sessao?.id);
        if (avisa && sessao) avisar(avisoOf(AVISO.DONE, sessao));
      } else if (avisa && sessao) avisar(avisoOf(AVISO.WAITING, sessao));
    } finally {
      decidindo.delete(a.id);
    }
  }

  // ---------- as Ações (tabela acao) ----------
  const sessaoDaAcao = (id) => banco.sessoesDaAcao(id).at(-1) ?? null;
  const rascunhoDaAcao = (a) => {
    const raia = raiaDa(a);
    return Boolean(raia) && medicao.estado(raia.id).rascunhos.some((r) => r.pr === a.changes[0]?.pr);
  };
  const vista = (a) => {
    const sessao = sessaoDaAcao(a.id);
    // A pergunta do Claude que a sessão espera (o OK da Train): as opções viram botões na linha.
    const pergunta = a.estado === 'executando' && sessao && !sessao.encerradaEm ? perguntaDe(sessao.id) : null;
    return vistaDaAcao(a, sessao, situacaoDe(sessao?.id), { pergunta, emFundo: emFundo.has(a.id) });
  };
  /** As Changes de uma Ação nova (a Train e o conferir todas levam a lista; o login, nenhuma). */
  const changesDa = (nova) => (nova.changes ?? [{ change: nova.change, pr: nova.pr }]).filter((c) => c.change != null);
  const tocaAs = (a, nova) => changesDa(nova).some((n) => a.changes.some((c) => c.change === n.change));
  /** O mesmo alvo: o mesmo passo (descarte do registro), a mesma máquina (login), a mesma caixa (Train, conferir todas) ou a Change. */
  const mesmoAlvo = (a, nova) => {
    if (nova.acao === 'descartar_registro') return a.contexto?.id === nova.contexto.id;
    if (nova.acao === 'login') return a.maquina === nova.maquina;
    if (nova.acao === 'train' || nova.acao === 'conferir_todas') return a.caixa === nova.caixa;
    return tocaAs(a, nova);
  };
  /** A Ação ativa do mesmo tipo e do mesmo alvo na raia, ou null: a trava contra o pedido duplo. */
  const ativaIgual = (raia, nova) => banco.acoesEmCurso().find((a) => a.tipo === nova.acao && raiaDa(a)?.id === raia.id && mesmoAlvo(a, nova)) ?? null;
  /** As release e Train ativas da raia (sem a Divergência), com a chave da esteira: uma Train por repositório (regra do jp). */
  const esteirasDa = (raia) => banco.acoesEmCurso().filter((a) => (a.tipo === 'release' || a.tipo === 'train') && a.estado !== 'divergencia' && raiaDa(a)?.id === raia.id)
    .map((a) => ({ id: a.id, chave: chaveDaAcao({ acao: a.tipo, caixa: a.caixa }) }));
  /**
   * Por que o pedido pede nota (spec 3.9), ou null: o "publicar assim mesmo" (a release de uma Change em Espera) e a
   * Ação repetida sobre a mesma Change no mesmo dia. O "tentar de novo" de uma Divergência não conta como repetida.
   */
  const pedeNota = (raia, nova, refeita) => {
    if (nova.assimMesmo) return `publicar o #${nova.change} em Espera pede uma nota`;
    if (refeita || !changesDa(nova).length) return null;
    const hoje = new Date(agora());
    hoje.setHours(0, 0, 0, 0);
    // O dia é o do Mac, onde o painel roda. A mesma caixa: subir para Staging e depois para Production não é repetir.
    const antes = banco.acoesDesde(raia.projeto, raia.repositorio, hoje.getTime())
      .find((a) => a.tipo === nova.acao && a.caixa === nova.caixa && a.estado !== 'cancelada' && tocaAs(a, nova));
    if (!antes) return null;
    const repetida = changesDa(nova).find((n) => antes.changes.some((c) => c.change === n.change));
    return `a mesma Ação sobre o #${repetida.change} já foi pedida hoje: repetir pede uma nota`;
  };

  /**
   * Por que a Ação nova não pode abrir agora, ou null: o bloqueio dos passos e das Trains da Mesa e, no review, o
   * rascunho que já existe (ele confirmaria a Ação sem ela ter feito nada). No pedido e na volta do Dev-flow.
   */
  function impedimento(raia, nova, passos) {
    const motivo = bloqueio({ ...nova, chave: chaveDaAcao(nova) }, { passos, ativas: esteirasDa(raia), maquinas: maquinas() });
    if (motivo) return motivo;
    return nova.acao === 'review' && medicao.estado(raia.id).rascunhos.some((r) => r.pr === nova.pr) ? 'o review já tem rascunho; publique ou descarte antes' : null;
  }

  /** Grava a Ação como registrada, antes de qualquer efeito; devolve o id. */
  function gravar(raia, { acao, caixa, change, pr, changes = [{ change, pr }], titulo, comando, maquina, contexto, quem, refeitaDe = null, nota = null }) {
    const id = randomUUID();
    banco.registrarAcao({
      id, projeto: raia.projeto, repositorio: raia.repositorio, tipo: acao, caixa, changes,
      titulo, estado: 'registrada', quem, maquina, comando, contexto, pedidaEm: agora(), refeitaDe, nota,
    }, `pedida por você ${quem === 'celular' ? 'no celular' : 'no Mac'}${nota ? `: ${nota}` : ''}`);
    medicao.mudou();
    return id;
  }

  /** Aplica um fato na Ação e grava a transição com o histórico; null se o fato não mudou nada. `extra` vai junto. */
  function aplicarNaAcao(id, fato, extra = {}) {
    const a = banco.lerAcao(id);
    const r = a && aplicar(a, fato, agora());
    if (!r) return null;
    banco.transitarAcao(id, { ...r.campos, ...extra }, r.evento);
    log(`mesa: ação ${a.tipo} ${id.slice(0, 8)} ${r.evento.de} → ${r.evento.para} (${r.evento.porQue})`);
    medicao.mudou();
    // A Divergência avisa sempre e o Aviso abre a Ação (spec 3.10); a validada não avisa: só sai do Andamento.
    if (r.campos.estado === 'divergencia') avisarDivergencia({ status: 'acao', name: a.titulo, raia: raiaDa(a)?.id ?? null, acaoId: id });
    // A Ação validada pede a Fila da raia já, fora do ritmo de 20 min (spec 3.3).
    const raia = r.campos.estado === 'validada' ? raiaDa(a) : null;
    if (raia) medicao.pedir(raia.id, 'tudo');
    return r;
  }

  /** A Ação em Divergência, para as duas saídas dela; 404 se não existe, 409 em outro estado. */
  function emDivergencia(id, saida) {
    const a = banco.lerAcao(id);
    if (!a) throw falha(404, 'a Ação não existe');
    if (a.estado !== 'divergencia') throw falha(409, `só a Ação em Divergência pode ser ${saida}`);
    return a;
  }

  /** O script do descarte (spec 3.2): roda pela medição na máquina da Ação; a saída diz confirmando ou Divergência. */
  async function executarScript(a, raia) {
    aplicarNaAcao(a.id, { tipo: 'comecou', maquina: a.maquina });
    const { pr } = a.changes[0] ?? {};
    const [chamada, extra] = a.tipo === 'descartar_rascunho' ? ['descartar_rascunho', { pr }]
      : VALIDACAO.has(a.tipo) ? [a.tipo, { pr, nota: a.nota ?? NOTA_DO_VALIDAR }]
        : [a.contexto.chamada, a.contexto.extra];
    try {
      await medicao.rodar(raia.id, a.maquina, chamada, extra);
    } catch (error) {
      if (error.tipo === 'fora') {
        aplicarNaAcao(a.id, { tipo: 'devflowFora' });
        return;
      }
      aplicarNaAcao(a.id, error.tipo === 'recusa' ? { tipo: 'saiu', codigo: 1, texto: error.message }
        : { tipo: 'falhou', texto: error.message, porQue: `o script falhou: ${error.message}` });
      onError(`a Ação ${a.tipo} da Mesa não rodou`, error);
      return;
    }
    aplicarNaAcao(a.id, { tipo: 'saiu', codigo: 0 });
    medicao.pedir(raia.id, 'passos');
    log(`mesa: ${chamada} em ${raia.id} (${a.maquina})`);
  }

  /**
   * O reexecutar do Pipeline (spec 3.7): a execução do PR do ambiente sai da Ficha, o POST vai ao Woodpecker e a
   * execução nova entra em changes, junto com a ida a confirmando. A conferência lê a execução nova.
   */
  async function reexecutarPipeline(a, raia) {
    aplicarNaAcao(a.id, { tipo: 'comecou', maquina: a.maquina, porQue: 'o pedido foi ao Woodpecker' });
    const [c] = a.changes;
    let nova;
    try {
      if (!woodpecker) throw new Error('sem o token do Woodpecker nos Ajustes');
      const url = pipelineDaFicha(await medicao.ficha(raia.id, c.change), c.pr).execucoes.find((e) => e.url)?.url;
      if (!url) throw new Error(`o #${c.pr} não tem execução do Pipeline na Ficha`);
      nova = await woodpecker.reexecutar(url);
    } catch (error) {
      if (error.tipo === 'fora') aplicarNaAcao(a.id, { tipo: 'devflowFora' });
      else aplicarNaAcao(a.id, { tipo: 'falhou', texto: error.message, porQue: `o Woodpecker não reexecutou: ${error.message}` });
      return;
    }
    aplicarNaAcao(a.id, { tipo: 'saiu', codigo: 0, porQue: `o Woodpecker abriu a execução #${nova.numero}` }, { changes: [{ ...c, execucao: nova }] });
    log(`mesa: Pipeline do #${c.pr} reexecutado em ${raia.id} (#${nova.numero})`);
  }

  /** Abre a sessão da Ação registrada ou aguardando (o descarte roda o script); sem máquina livre, ela fica aguardando. */
  async function executar(a, raia) {
    if (CATALOGO[a.tipo].executa === 'script') return executarScript(a, raia);
    if (CATALOGO[a.tipo].executa === 'api') return reexecutarPipeline(a, raia);
    const m = a.maquina ?? escolher(raia, { recusas: recusas() });
    if (!m) {
      aplicarNaAcao(a.id, { tipo: 'espera', motivo: 'aguardando máquina livre' });
      return;
    }
    const { modo } = CATALOGO[a.tipo];
    const modeloDaAcao = modelo ?? MODOS[modo].modelo ?? 'sonnet';
    try {
      await abrirSessaoDaAcao({ acao: a, pasta: raia.clones[m], maquina: m, modelo: modeloDaAcao, modo, pedido: a.comando });
      aplicarNaAcao(a.id, { tipo: 'abriu', maquina: m }, { modelo: modeloDaAcao });
    } catch (error) {
      aplicarNaAcao(a.id, { tipo: 'falhou', texto: error.message });
      onError(`a Ação ${a.tipo} da Mesa não abriu`, error);
    }
  }

  /**
   * Os descartes do pedido (spec 3.2), cada um com a máquina, o título e o comando. O rascunho: `prs` são as Changes
   * de Revisar ou, para a sobra (o PR que saiu de Revisar), o PR do rascunho. O registro: `alvo` é o id da Sessão de
   * passo; o seu sai do registro local da máquina, o de outro sai do Dev-flow pelo Mac. Lança 409 sem o alvo.
   */
  function descartesDoPedido(raia, corpo, passos) {
    if (corpo.acao === 'descartar_registro') {
      const p = passos.find((x) => x.id === corpo.alvo);
      if (!p) throw falha(409, 'a Sessão de passo não está mais no Dev-flow; meça de novo');
      const minha = maquinas().some((m) => m.id === p.maquina) && medicao.logins()[p.maquina]?.login === p.login;
      const chave = p.passo === 'review' ? `review-${p.pr}` : `esteira-${p.ambiente === 'production' ? 'prod' : 'hml'}`;
      const [chamada, extra, comando] = minha
        ? ['descartar_registro', { chave }, `session.sh discard ${chave}`]
        : ['descartar_passo', { id: p.id }, `devflow step-session discard ${p.id}`];
      return [{
        acao: corpo.acao, caixa: p.passo === 'review' ? 'revisar' : p.ambiente === 'production' ? 'production' : 'staging', change: p.pr, pr: p.pr,
        maquina: minha ? p.maquina : 'mac', contexto: { ...p, chamada, extra }, titulo: `Descartar o registro ${chave} · ${raia.nome}`, comando,
      }];
    }
    const prs = corpo.prs ?? [];
    if (!prs.length) throw falha(400, 'a ação pede os PRs');
    const revisar = medicao.estado(raia.id).leitura?.grupos?.revisar ?? [];
    return prs.map((change) => {
      const l = revisar.find((x) => numeroDaChange(x) === change) ?? null;
      const pr = l ? l.review ?? l.hml ?? l.prod : change;
      const maquina = maquinaDoRascunho(raia, pr);
      return { acao: corpo.acao, caixa: 'revisar', change, pr, maquina, contexto: l, titulo: `Descartar o rascunho #${pr} · ${raia.nome}`, comando: `rascunho.sh discard ${pr}` };
    });
  }

  /** O ▶ de um tipo do CATALOGO: grava cada Ação como registrada antes de abrir qualquer sessão (spec 3.6). */
  async function pedirAcoes(raia, novas, passos, corpo) {
    const recusadas = [];
    const criadas = [];
    const quem = corpo.aparelho === 'celular' ? 'celular' : 'mac';
    const nota = typeof corpo.nota === 'string' && corpo.nota.trim() ? corpo.nota.trim() : null;
    // O motivo do reprovar é o `--note` do evento rejected: o que o autor lê (spec 3.9).
    if (corpo.acao === 'reprovar' && !nota) throw Object.assign(falha(400, 'reprovar pede o motivo'), { tipo: 'nota' });
    // Sem o token, a tela não mostra o Reexecutar; o pedido que chega assim mesmo não grava nada.
    if (corpo.acao === 'reexecutar_pipeline' && !woodpecker?.configurado()) throw falha(409, 'sem o token do Woodpecker nos Ajustes');
    // A nota se confere antes de gravar qualquer Ação do pedido: sem ela, 400 e nada muda.
    // A que já está em curso volta com o 409 dela, não pede nota.
    const semNota = nota ? null : novas.map((nova) => {
      const igual = ativaIgual(raia, nova);
      return igual && igual.estado !== 'divergencia' ? null : pedeNota(raia, nova, Boolean(igual));
    }).find(Boolean);
    if (semNota) throw Object.assign(falha(400, semNota), { tipo: 'nota' });
    for (const nova of novas) {
      let igual = ativaIgual(raia, nova);
      // A Divergência não segura o ▶: pedir de novo é o "tentar de novo" (refazer), com a Ação nova ligada à velha.
      const refeita = igual?.estado === 'divergencia' ? igual : null;
      if (refeita) igual = null;
      if (igual && novas.length === 1) throw Object.assign(falha(409, 'esta Ação já está em curso'), { acao: vista(igual) });
      // Sem os passos (o Dev-flow fora), o bloqueio deles se confere quando ele voltar (aguardandoAgora).
      const motivo = igual ? 'já pedida pela Mesa' : impedimento(raia, nova, passos ?? []);
      if (motivo) {
        if (novas.length === 1) throw falha(409, motivo);
        recusadas.push({ pr: nova.change, motivo });
        continue;
      }
      // O publicar pelo ▶ roda na máquina do rascunho e leva o veredito dele (o Efeito esperado).
      const rascunho = nova.acao === 'publicar_review' ? medicao.estado(raia.id).rascunhos.find((r) => r.pr === nova.pr) : null;
      const maquina = nova.maquina ?? rascunho?.maquina ?? corpo.maquina ?? null;
      if (maquina && !raia.clones[maquina]) throw falha(409, 'a raia não tem o clone nesta máquina');
      if (nova.acao === 'publicar_review' && !rascunho) throw falha(409, 'o rascunho não está em nenhuma máquina; meça de novo');
      const { pedido, titulo } = nova.titulo ? { pedido: nova.comando, titulo: nova.titulo } : await pedidoDaNova({ ...nova, maquina }, raia);
      const linha = nova.contexto !== undefined ? nova.contexto
        : (medicao.estado(raia.id).leitura?.grupos?.[GRUPO[nova.caixa]] ?? []).find((l) => nova.change != null && numeroDaChange(l) === nova.change) ?? null;
      const id = gravar(raia, {
        ...nova, titulo, comando: pedido, maquina, quem, nota, refeitaDe: refeita?.id ?? null, contexto: rascunho ? { ...linha, veredito: rascunho.veredito } : linha,
      });
      if (refeita) aplicarNaAcao(refeita.id, { tipo: 'refazer' });
      criadas.push(id);
    }
    for (const id of criadas) {
      if (passos) await executar(banco.lerAcao(id), raia);
      else aplicarNaAcao(id, { tipo: 'devflowFora' });
    }
    const fim = criadas.map((id) => banco.lerAcao(id));
    const falhas = fim.filter((a) => a.estado === 'divergencia').map((a) => ({ pr: a.changes[0]?.change ?? null, erro: a.motivo }));
    if (novas.length === 1 && falhas.length) throw falha(502, falhas[0].erro);
    return {
      acoes: fim.map(vista),
      abertas: fim.filter((a) => a.estado === 'executando').map((a) => a.id),
      esperando: fim.filter((a) => a.estado === 'aguardando').length,
      recusadas,
      falhas,
    };
  }

  /**
   * Religa a sessão da Ação na máquina dela (spec 3.6). Sem resposta, a Ação fica aguardando com o motivo e, passado o
   * SUMIDA_MS assim, vira Divergência. Nunca abre outra sessão: a Ação não reabre em outra máquina.
   */
  async function religar(a) {
    try {
      await motor.religar(sessaoDaAcao(a.id)?.id);
    } catch (error) {
      log(`mesa: a sessão da ação ${a.tipo} ${a.id.slice(0, 8)} não religou: ${error.message}`);
      // A sessão acabou (encerrada por você, ou recusada pela garantia do plano): não é a máquina.
      const semSessao = error.code === 'nao-encontrada' || error.code === 'encerrada';
      if (semSessao && a.estado === 'executando') aplicarNaAcao(a.id, { tipo: 'sessaoFim', porQue: 'a sessão da Ação foi encerrada: a conferência decide' });
      else if (semSessao) aplicarNaAcao(a.id, { tipo: 'falhou', texto: 'a sessão foi encerrada enquanto a máquina não respondia' });
      else if (error.code === 'fora-do-plano') aplicarNaAcao(a.id, { tipo: 'falhou', texto: error.message });
      else {
        // shortcut: toda outra falha conta como a máquina, mesmo o claude que abre e recusa (o transcript que sumiu);
        // separar quando o motor der um código próprio à queda do ssh.
        aplicarNaAcao(a.id, { tipo: 'maquinaNaoResponde' });
        const desde = banco.historicoDaAcao(a.id).findLast((e) => e.para === 'aguardando').em;
        aplicarNaAcao(a.id, { tipo: 'maquinaSumiu', desde });
      }
      return;
    }
    if (a.estado === 'aguardando') aplicarNaAcao(a.id, { tipo: 'comecou', maquina: a.maquina, porQue: `a sessão foi religada na máquina ${a.maquina}` });
    else log(`mesa: a sessão da ação ${a.tipo} ${a.id.slice(0, 8)} foi religada na máquina ${a.maquina}`);
  }

  /**
   * As aguardando tentam de novo, a mais antiga primeiro; a primeira sem máquina para a fila. A registrada que sobrou de
   * uma queda do servidor (gravada, sem sessão) também: o pedido roda na mesma fila, então nenhuma está a meio caminho.
   */
  async function aguardandoAgora() {
    const passosDe = new Map();
    for (const a of banco.acoesEmCurso().filter((x) => x.estado === 'aguardando' || x.estado === 'registrada')) {
      if (a.motivo === semResposta(a)) {
        await religar(a);
        continue;
      }
      const raia = raiaDa(a);
      if (!raia) continue;
      // Com o Dev-flow fora, nenhuma abre: espera (spec 3.4). A que esperava por ele confere na volta o impedimento
      // que ficou para agora. Outra falha da leitura segue como antes: abre.
      if (!passosDe.has(raia.id)) passosDe.set(raia.id, await medicao.passosAgora(raia.id).catch((e) => (e.tipo === 'fora' ? 'fora' : null)));
      const passos = passosDe.get(raia.id);
      if (passos === 'fora') {
        aplicarNaAcao(a.id, { tipo: 'devflowFora' });
        continue;
      }
      if (passos && a.motivo === ESPERA_FORA) {
        const [{ change, pr } = {}] = a.changes;
        const motivo = impedimento(raia, { id: a.id, acao: a.tipo, caixa: a.caixa, change, pr }, passos);
        if (motivo) {
          aplicarNaAcao(a.id, { tipo: 'falhou', texto: motivo, porQue: `o Dev-flow voltou e ela não abriu: ${motivo}` });
          continue;
        }
      }
      await executar(a, raia);
      if (banco.lerAcao(a.id).estado === 'aguardando') return;
    }
  }

  const tentarEspera = () => emFila(async () => {
    await esperaAgora();
    await aguardandoAgora();
  });

  return {
    /** O ▶ (a rota): as linhas esperando, abertas uma por vez. Devolve { abertas, esperando, recusadas, falhas }. */
    async pedir(corpo) {
      const raia = raiaPeloId(raias(), corpo.raia);
      if (!raia) throw falha(400, 'a raia não está na Mesa');
      // O Dev-flow fora não recusa o ▶: as Ações dele ficam aguardando até ele voltar (spec 3.4, crit. 6). Só o
      // descarte do registro, que precisa achar o passo, segue com o 409.
      const passosOuFora = () => passosAgora(raia).catch((e) => {
        if (e.tipo === 'fora') return null;
        throw e;
      });
      if (corpo.acao?.startsWith('descartar_')) {
        const passos = corpo.acao === 'descartar_registro' ? await passosAgora(raia) : await passosOuFora();
        return emFila(() => pedirAcoes(raia, descartesDoPedido(raia, corpo, passos), passos, corpo));
      }
      const novas = acoesDoPedido(raia, corpo, medicao.estado(raia.id).leitura);
      const passos = corpo.acao === 'login' ? [] : await passosOuFora();
      return emFila(() => pedirAcoes(raia, novas, passos, corpo));
    },
    /** No fim de cada sessão do motor e a cada minuto. */
    tentarEspera,
    /**
     * Ao subir o servidor, depois do motor (spec 3.6, crit. 7): a executando com a sessão aberta no banco é religada; a
     * sem sessão (encerrada, ou o script que a queda cortou) passa a confirmando, e a conferência decide; a aguardando
     * volta para a fila. A confirmando segue conferindo, com o prazo intacto.
     */
    recuperar: () => emFila(async () => {
      // A fila antes: a executando que não religar agora vira aguardando e não deve tentar de novo na mesma subida.
      await aguardandoAgora();
      for (const a of banco.acoesEmCurso().filter((x) => x.estado === 'executando')) {
        const { executa } = CATALOGO[a.tipo];
        const sessao = executa === 'sessao' ? sessaoDaAcao(a.id) : null;
        const meio = { sessao: 'sem a sessão viva', script: 'no meio do script', api: 'no meio do pedido ao Woodpecker' }[executa];
        if (sessao && !sessao.encerradaEm) await religar(a);
        else aplicarNaAcao(a.id, { tipo: 'sessaoFim', porQue: `o servidor reiniciou ${meio}: a conferência decide` });
      }
    }),
    /** Do onSessionChange: o fim do turno de uma sessão da Mesa e a vaga que uma encerrada deixa. */
    aoMudarSessao(antes, depois, evento) {
      if (depois?.status === 'ended' && antes?.status !== 'ended') tentarEspera().catch((e) => onError('a espera por vaga da Mesa', e));
      if (evento?.hook_event_name !== 'Stop' || !depois?.id) return;
      // A sessão de uma Ação parou: a conferência olha o Dev-flow já, sem esperar o próximo minuto.
      const acaoId = banco.sessao(depois.id)?.acaoId;
      if (acaoId) {
        conferir(acaoId);
        // O review pode ter salvo o rascunho: relê os rascunhos já, para os botões da decisão virem sem esperar a medição.
        const acao = banco.lerAcao(acaoId);
        const raia = raiaDa(acao);
        // O conferir valida pela Fila lida depois dele: ela vem já, fora dos 20 min.
        if (raia) medicao.pedir(raia.id, acao.tipo.startsWith('conferir') ? 'tudo' : 'passos');
        return;
      }
      const demandaId = banco.sessao(depois.id)?.demandaId;
      const a = demandaId ? banco.acaoDaDemanda(demandaId) : null;
      if (a?.estado !== 'rodando') return;
      guardarPergunta(a, depois.id).catch((e) => onError('a pergunta da sessão da Mesa', e));
      if (!a.chave) {
        const raia = raiaDa(a);
        if (raia) medicao.pedir(raia.id, 'tudo');
        return;
      }
      decidir(a, depois, { avisa: true }).catch((e) => onError('o fim do passo da Mesa', e));
    },
    /** A cada minuto: a espera, o registro das que trabalham (cada minuto) e das paradas (cada 5), e as largadas. */
    async tique() {
      await tentarEspera();
      // A máquina que caiu com o servidor no ar deixa a sessão da Ação Desligada: religa, ou a Ação espera a máquina.
      for (const a of banco.acoesEmCurso().filter((x) => x.estado === 'executando')) {
        const sessao = sessaoDaAcao(a.id);
        if (sessao && !sessao.encerradaEm && store.get(sessao.id)?.desligada) await emFila(() => religar(a));
      }
      // A Train e a release da Mesa paradas: o `run` vivo na máquina diz que andam em segundo plano, não que esperam você.
      for (const a of banco.acoesEmCurso().filter((x) => x.estado === 'executando' && (x.tipo === 'train' || x.tipo === 'release'))) {
        const sessao = sessaoDaAcao(a.id);
        if (sessao && !sessao.encerradaEm) await verFundo(a, situacaoDe(sessao.id) === 'working');
      }
      for (const a of banco.acoesAtivas().filter((x) => x.estado === 'rodando')) {
        const sessoes = a.demandaId ? banco.sessoesDaDemanda(a.demandaId) : [];
        if (banco.demanda(a.demandaId)?.concluidaEm) {
          banco.mudarAcao(a.id, { estado: 'terminada', terminadaEm: agora(), resumo: a.chave ? 'a Demanda foi concluída antes do fim do passo' : await ultimoTexto(sessoes.at(-1)?.id) });
          continue;
        }
        if (sessoes.length && sessoes.every((s) => s.encerradaEm)) {
          banco.mudarAcao(a.id, { estado: 'terminada', terminadaEm: agora(), resumo: 'a sessão foi encerrada antes do fim do passo' });
          continue;
        }
        const sessao = sessoes.at(-1);
        const trabalhando = situacaoDe(sessao?.id) === 'working';
        if (sessao && !trabalhando && !a.resumo) await guardarPergunta(a, sessao.id);
        if (!a.chave) continue;
        const lida = lidaEm.get(a.id);
        if (lida === undefined || agora() - lida >= (trabalhando ? MINUTO : 5 * MINUTO)) {
          await decidir(a, store.get(sessao?.id) ?? null, { avisa: false });
        }
      }
    },
    /**
     * A decisão de um review pronto (publicar, trocar o veredito, descartar): o texto vai à sessão de review da Mesa,
     * que espera o seu OK. A decisão vira uma Ação (spec 3.2): publicar e trocar, a `publicar_review`, confirmada pelo
     * evento de review do PR; descartar, a `descartar_rascunho`, confirmada quando o rascunho some. O review, com o
     * rascunho pronto, termina: validado, ou cancelado no descarte. Review feito fora da Mesa não tem sessão aqui: 409,
     * e fica o ▶ Publicar review.
     */
    async decidirReview({ raia: id, pr, decisao, aparelho }) {
      if (!DECISOES.includes(decisao)) throw falha(400, 'decisão desconhecida');
      const raia = raiaPeloId(raias(), id);
      if (!raia) throw falha(400, 'a raia não está na Mesa');
      const a = banco.acoesEmCurso().find((x) => x.tipo === 'review' && x.estado === 'executando' && x.changes[0]?.change === pr && raiaDa(x)?.id === raia.id);
      if (!a) throw falha(409, 'nenhum review da Mesa está rodando nesta Change');
      const { pr: prDoReview } = a.changes[0];
      const r = medicao.estado(raia.id).rascunhos.find((x) => x.pr === prDoReview);
      if (!r) throw falha(409, 'o rascunho ainda não está pronto; meça de novo');
      const sessao = sessaoDaAcao(a.id);
      if (!sessao || sessao.encerradaEm) throw falha(409, 'a sessão do review não existe mais; use o Publicar review');
      const nova = { acao: decisao === 'descartar' ? 'descartar_rascunho' : 'publicar_review', change: pr };
      const igual = ativaIgual(raia, nova);
      if (igual) throw Object.assign(falha(409, 'esta Ação já está em curso'), { acao: vista(igual) });
      const texto = textoDaDecisao(decisao, { pr: prDoReview, veredito: r.veredito });
      const veredito = decisao === 'trocar' ? (aprovado(r.veredito) ? 'review' : 'approved') : r.veredito;
      const acaoId = gravar(raia, {
        ...nova, caixa: 'revisar', pr: prDoReview, comando: texto, maquina: a.maquina, quem: aparelho === 'celular' ? 'celular' : 'mac',
        titulo: nova.acao === 'publicar_review' ? pedidoDaAcao('publicar_review', { pr: prDoReview, raia: raia.nome }).titulo : `Descartar o rascunho #${prDoReview} · ${raia.nome}`,
        contexto: nova.acao === 'publicar_review' ? { ...a.contexto, veredito } : a.contexto,
      });
      aplicarNaAcao(acaoId, { tipo: 'comecou', maquina: a.maquina, porQue: `a decisão foi à sessão do review na máquina ${a.maquina}` });
      let entrega;
      try {
        entrega = await motor.enviar(sessao.id, texto);
      } catch (error) {
        aplicarNaAcao(acaoId, { tipo: 'falhou', texto: error.message });
        throw falha(502, error.message);
      }
      log(`mesa: decisão ${decisao} do review #${prDoReview} enviada (sessão ${sessao.id.slice(0, 8)})`);
      aplicarNaAcao(acaoId, { tipo: 'saiu', codigo: 0, porQue: 'a sessão do review recebeu a decisão; esperando o Dev-flow' });
      aplicarNaAcao(a.id, { tipo: 'decidiu', decisao });
      return { sessionId: sessao.id, entrega, acoes: [vista(banco.lerAcao(acaoId))] };
    },
    /**
     * Cancelar (POST /api/mesa/acao/<id>/cancelar): só a Ação aguardando. 404 se não existe, 409 em outro estado.
     */
    cancelar(id) {
      const a = banco.lerAcao(id);
      if (!a) throw falha(404, 'a Ação não existe');
      if (a.estado !== 'aguardando') throw falha(409, 'só a Ação aguardando pode ser cancelada');
      aplicarNaAcao(id, { tipo: 'cancelou' });
      return vista(banco.lerAcao(id));
    },
    /** As sessões da Mesa paradas esperando você (o selo do menu). */
    paradas() {
      const parada = (id) => {
        const status = situacaoDe(id);
        return Boolean(status) && status !== 'working' && status !== 'ended';
      };
      const velhas = banco.acoesAtivas().filter((a) => a.estado === 'rodando' && !emFundo.has(a.id) && parada(sessaoDa(a)?.id)).length;
      // As Ações: a sessão parada no meio (uma pergunta, o OK da Train), menos o review com rascunho (já conta pela
      // medição) e a Train que roda em segundo plano.
      const novas = banco.acoesEmCurso().filter((a) => a.estado === 'executando' && !emFundo.has(a.id) && parada(sessaoDaAcao(a.id)?.id)
        && !(a.tipo === 'review' && rascunhoDaAcao(a))).length;
      return velhas + novas;
    },
    /** Para o GET /api/mesa: as ativas e as das últimas 24 h, com a sessão, a situação e a posição na espera. */
    daRaia(raia) {
      const espera = banco.acoesAtivas().filter((a) => a.estado === 'esperando').map((a) => a.id);
      return banco.acoesDaRaia(raia.projeto, raia.repositorio, agora() - DIA).map((a) => {
        const sessao = sessaoDa(a);
        return {
          id: a.id, acao: a.acao, caixa: a.caixa, pr: a.pr, change: a.change, chave: a.chave, maquina: a.maquina, estado: a.estado,
          modo: MODO[a.acao], pedidaEm: a.pedidaEm, terminadaEm: a.terminadaEm, resumo: a.resumo,
          titulo: a.demandaId ? banco.demanda(a.demandaId)?.titulo ?? null : null,
          demandaId: a.demandaId, sessionId: sessao?.id ?? null, situacao: situacaoDe(sessao?.id),
          posicao: a.estado === 'esperando' ? espera.indexOf(a.id) + 1 : null,
          emFundo: a.estado === 'rodando' && emFundo.has(a.id),
          // A pergunta do Claude (AskUserQuestion) que a sessão espera: as opções viram botões na gaveta.
          pergunta: a.estado === 'rodando' && sessao ? perguntaDe(sessao.id) : null,
        };
      });
    },
    /**
     * O histórico da Raia (GET /api/mesa/acoes?ate=): as Ações encerradas antes de `ate`, a mais recente primeiro, com
     * `encerradaEm`; `proximo` é o `ate` da página seguinte, ou null.
     */
    historicoDaRaia(raia, { ate, limite = 20 }) {
      const linhas = banco.acoesEncerradas(raia.projeto, raia.repositorio, ate, limite + 1);
      const acoes = linhas.slice(0, limite).map((a) => ({ ...vistaDaAcao(a), encerradaEm: a.encerradaEm }));
      return { acoes, proximo: linhas.length > limite ? acoes.at(-1).encerradaEm : null };
    },
    /** Para o GET /api/mesa: as Ações ativas da raia (o Andamento e os selos). */
    andamentoDaRaia: (raia) => banco.acoesEmCurso().filter((a) => raiaDa(a)?.id === raia.id).map(vista),
    /**
     * A Ação aberta (GET /api/mesa/acao/<id>), ou null: o esperado ao lado do que o Dev-flow mostra (o motivo do estado
     * ou a última transição, com a hora da leitura da raia), quem, quando, como, por quê, o contexto, o histórico e as
     * Ações ligadas pelo "tentar de novo".
     */
    verAcao(id) {
      const a = banco.lerAcao(id);
      if (!a) return null;
      const historico = banco.historicoDaAcao(id);
      const raia = raiaDa(a);
      return {
        ...vista(a), raia: raia?.id ?? null, porQue: a.porQue, comando: a.comando, contexto: a.contexto, nota: a.nota,
        esperado: esperadoDe(a), mostra: a.motivo ?? historico.at(-1)?.porQue ?? null, lidaEm: raia ? medicao.estado(raia.id).leitura?.em ?? null : null,
        prazoAte: a.prazoAte, refeitaDe: a.refeitaDe, refeitaPor: banco.refeitaPor(id), historico,
      };
    },
    /** Tentar de novo (POST /api/mesa/acao/<id>/refazer): só da Divergência; o pedido igual cria a Ação nova ligada a ela. */
    async refazer(id, aparelho) {
      const a = emDivergencia(id, 'tentada de novo');
      const raia = raiaDa(a);
      if (!raia) throw falha(409, 'a raia da Ação saiu da Mesa');
      try {
        // A Validação refeita leva a nota de antes: o motivo do reprovar é obrigatório.
        const nota = VALIDACAO.has(a.tipo) ? a.nota ?? undefined : undefined;
        return await this.pedir({ raia: raia.id, acao: a.tipo, caixa: a.caixa, prs: a.changes.map((c) => c.change), alvo: a.contexto?.id, aparelho, nota });
      } catch (error) {
        // A Ação nova foi gravada e não abriu (502): ela é a resposta, já em Divergência, para a tela abrir.
        const nova = error.status === 502 ? banco.refeitaPor(id) : null;
        if (!nova) throw error;
        return { acoes: [vista(banco.lerAcao(nova))], abertas: [], esperando: 0, recusadas: [], falhas: [{ pr: a.changes[0].change, erro: error.message }] };
      }
    },
    /** Dar por resolvida (POST /api/mesa/acao/<id>/resolver): só da Divergência e só com nota (400 sem ela). */
    resolver(id, nota) {
      emDivergencia(id, 'dada por resolvida');
      aplicarNaAcao(id, { tipo: 'resolver', nota });
      const resolvida = banco.lerAcao(id);
      return { ...vista(resolvida), nota: resolvida.nota };
    },
    /** Um fato numa Ação (a conferência): a transição gravada, ou null. */
    aplicar: aplicarNaAcao,
    /** A sessão é de uma Ação, ou de uma ação com chave? Nela o terminou é da Mesa (a vigia não avisa). */
    fimPorFora(sessionId) {
      if (banco.sessao(sessionId)?.acaoId) return true;
      const demandaId = banco.sessao(sessionId)?.demandaId;
      return Boolean(demandaId && banco.acaoDaDemanda(demandaId)?.chave);
    },
    /** Para os testes: espera o que está na fila. */
    ocioso: () => fila,
  };
}
