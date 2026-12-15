// src/checkup.js
// O Checkup (spec-auditoria, 4; #139): um agente barato (Haiku) que lê a Mesa e avisa com o diagnóstico. Roda pelo
// Agent SDK do motor, no Mac, sem sessão: nada no store, nada na lista, sem transcript nem hooks. As ferramentas são
// travadas aqui: só as quatro leituras do servidor MCP `checkup` (o log desde a última rodada, as Ações ativas com o
// histórico, a Sincronia das Raias e os alarmes abertos); as nativas ficam todas fora. Ele só lê e avisa: nunca age
// na Mesa nem no Dev-flow. Cada rodada é uma linha na tabela `checkup` e uma `checkup.rodou` no log.
import { randomUUID } from 'node:crypto';
import { dirname } from 'node:path';
import { ambienteDoMotor, motivoDaChave } from './ambiente.js';
import { REGRAS_DE_ALARME, emAndamento } from './alarmes.js';
import { DISCOVER_EVERY_MS } from './discover.js';
import { arredondar, retratoDoResult } from './medicao.js';
import { comLimite } from './motor.js';

const MIN = 60_000;
/** O modelo do Checkup: barato, porque roda a cada 15 min com a Mesa andando. */
export const MODELO_DO_CHECKUP = 'claude-haiku-5-5';
export const INTERVALO_DO_CHECKUP_MS = 15 * MIN;
/** Rodada que passa disso é cortada e registrada com erro. */
export const LIMITE_DO_CHECKUP_MS = 3 * MIN;
export const MAX_TURNOS = 8;
/** O servidor MCP e as ferramentas dele: a lista inteira do que o agente pode chamar. */
export const SERVIDOR_DO_CHECKUP = 'checkup';
export const LEITURAS_DO_CHECKUP = Object.freeze(['log', 'acoes', 'sincronia', 'alarmes']);
export const FERRAMENTAS_DO_CHECKUP = Object.freeze(LEITURAS_DO_CHECKUP.map((nome) => `mcp__${SERVIDOR_DO_CHECKUP}__${nome}`));
/** As nativas, recusadas pelo nome também (o `tools: []` já as tira do contexto). */
export const NATIVAS_RECUSADAS = Object.freeze(['Bash', 'Read', 'Write', 'Edit', 'MultiEdit', 'NotebookEdit', 'Glob', 'Grep',
  'WebFetch', 'WebSearch', 'Task', 'Agent', 'Skill', 'TodoWrite', 'KillShell', 'BashOutput']);
export const GATILHOS_DO_CHECKUP = Object.freeze(['alarme', 'intervalo']);
/** O log vai à rodada só no fim: as últimas linhas desde a rodada anterior. */
export const MAX_LINHAS_DO_LOG = 200;
const MAX_HISTORICO = 30;
const MAX_ACHADOS = 10;
const LIMITES = Object.freeze({ alvo: 120, diagnostico: 600, sugestao: 400 });
/** Os diagnósticos da tela: as últimas 24 h, no máximo 50. */
const RECENTES_MS = 24 * 60 * MIN;
const MAX_RECENTES = 50;

export const PROMPT_DO_CHECKUP = `Você é o Checkup do painel-claude. O painel roda Ações no Dev-flow (Train, deploy, merge) pela Mesa, e você confere se alguma está travada, falhando ou divergindo.
Você só lê, pelas quatro ferramentas: log (o log do painel desde o último Checkup), acoes (as Ações ativas e as Divergências, com o histórico), sincronia (há quanto tempo cada Raia leu o Dev-flow) e alarmes (os alarmes abertos). Leia as quatro e cruze o que elas dizem. Você não age e não pede para rodar nada. O Mac dorme às vezes: a linha mac.acordou marca o despertar, e a leitura mac.dormiu e as falhas de máquina logo depois do despertar são do sono, não um problema.
Responda só com o JSON { "situacao": "ok" | "alerta", "achados": [{ "alvo", "diagnostico", "sugestao" }] }.
- situacao "ok": nada pede o dono agora. "alerta": algo está parado, falhando ou divergindo e o dono precisa olhar.
- alvo: o que tem o problema, pelo nome que aparece nos dados (o título da Ação, a Raia, a Máquina ou a sessão).
- diagnostico: o que está errado e por quê, em uma ou duas frases, com o fato que mostra (o evento, a hora, o erro).
- sugestao: o que o dono pode fazer, em uma frase.
Um achado por problema, no máximo 5, em português do Brasil. Sem problema, achados vazio.`;

const SAIDA_DO_CHECKUP = Object.freeze({
  type: 'object',
  properties: {
    situacao: { type: 'string', enum: ['ok', 'alerta'] },
    achados: {
      type: 'array',
      maxItems: MAX_ACHADOS,
      items: {
        type: 'object',
        properties: { alvo: { type: 'string' }, diagnostico: { type: 'string' }, sugestao: { type: 'string' } },
        required: ['alvo', 'diagnostico', 'sugestao'],
        additionalProperties: false,
      },
    },
  },
  required: ['situacao', 'achados'],
  additionalProperties: false,
});

const iso = (ms) => (Number.isFinite(ms) ? new Date(ms).toISOString() : null);
export const cortar = (texto, max) => (texto.length > max ? `${texto.slice(0, max - 1)}…` : texto);

/**
 * A resposta do agente → { situacao, achados }, conferida. Aceita o objeto (structured_output) ou o texto com o JSON
 * (com ou sem a cerca ```). Resposta torta lança, e a rodada fica com o erro.
 */
export function lerSaida(valor) {
  let saida = valor;
  if (typeof saida === 'string') {
    const texto = saida.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
    try {
      saida = JSON.parse(texto);
    } catch {
      throw new Error('a resposta não é JSON');
    }
  }
  if (!saida || typeof saida !== 'object' || !['ok', 'alerta'].includes(saida.situacao)) throw new Error('a resposta não diz a situação (ok ou alerta)');
  if (!Array.isArray(saida.achados)) throw new Error('a resposta não traz a lista de achados');
  const achados = saida.achados.slice(0, MAX_ACHADOS).map((a) => {
    const campos = Object.fromEntries(Object.entries(LIMITES).map(([k, max]) => [k, typeof a?.[k] === 'string' ? cortar(a[k].trim(), max) : '']));
    if (!campos.alvo || !campos.diagnostico) throw new Error('um achado veio sem alvo ou sem diagnóstico');
    return campos;
  });
  return { situacao: saida.situacao, achados };
}

const normalizar = (texto) => String(texto ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const palavras = (texto) => new Set(normalizar(texto).replace(/[^a-z]+/g, ' ').split(' ').filter((p) => p.length > 2));

/**
 * O mesmo achado de outra rodada: o mesmo alvo (um nome contém o outro) e o diagnóstico parecido (metade das palavras
 * em comum, sem números: "há 16 min" e "há 31 min" contam igual).
 * shortcut: semelhança por palavras; se o Haiku reescrever muito o mesmo problema, um id do alvo vindo das ferramentas.
 */
export function mesmoAchado(a, b) {
  const [x, y] = [normalizar(a.alvo).trim(), normalizar(b.alvo).trim()];
  if (!x || !y || !(x.includes(y) || y.includes(x))) return false;
  const [p, q] = [palavras(a.diagnostico), palavras(b.diagnostico)];
  const comuns = [...p].filter((w) => q.has(w)).length;
  return comuns / Math.max(1, Math.min(p.size, q.size)) >= 0.5;
}

/**
 * As quatro leituras, cada uma um objeto pronto para virar JSON. Puras sobre as fontes.
 * @param {{ banco: object, lerLog: (filtros: object) => object[], raias: () => object[], estadoDaRaia: (id: string) => object,
 *   desde: number }} fontes `desde`: a hora da rodada anterior (o log vem dali)
 */
export function leiturasDoCheckup({ banco, lerLog, raias, estadoDaRaia, desde }) {
  return {
    log: () => {
      const linhas = lerLog({ desde });
      return { desde: iso(desde), total: linhas.length, linhas: linhas.slice(-MAX_LINHAS_DO_LOG) };
    },
    acoes: () => banco.acoesEmCurso().map((a) => ({
      id: a.id, titulo: a.titulo, tipo: a.tipo, estado: a.estado, raia: [a.projeto, a.repositorio].filter(Boolean).join('/'), caixa: a.caixa,
      changes: a.changes, maquina: a.maquina, motivo: a.motivo, pedidaEm: iso(a.pedidaEm), prazoAte: iso(a.prazoAte),
      historico: banco.historicoDaAcao(a.id).slice(-MAX_HISTORICO).map((e) => ({ em: iso(e.em), de: e.de, para: e.para, porQue: e.porQue })),
    })),
    sincronia: () => raias().map((r) => {
      const e = estadoDaRaia(r.id);
      return {
        raia: r.id, automatica: Boolean(r.auto), lidaEm: iso(e.sincronia?.lidaEm), lendo: Boolean(e.sincronia?.lendo),
        motivo: e.sincronia?.motivo ?? null, passosLidosEm: iso(e.passosLidosEm),
        passosSemSinal: (e.passos ?? []).filter((p) => p.semSinal).map((p) => ({ id: p.id, passo: p.passo, ambiente: p.ambiente })),
      };
    }),
    alarmes: () => banco.alarmesAbertos().map((a) => ({ regra: REGRAS_DE_ALARME[a.regra] ?? a.regra, alvo: a.rotulo, detalhe: a.detalhe, abertoEm: iso(a.abertoEm) })),
  };
}

/**
 * O servidor MCP `checkup`: as quatro leituras, sem argumento. Só lê: nenhuma escreve no banco nem chama o Dev-flow.
 * @param {{ createSdkMcpServer: Function, tool: Function }} sdk
 * @param {ReturnType<typeof leiturasDoCheckup>} leituras
 */
export function servidorDoCheckup({ createSdkMcpServer, tool }, leituras) {
  const descricoes = {
    log: 'O log do painel (JSON Lines) desde o último Checkup: as últimas linhas, com evento, nível, alvo e erro.',
    acoes: 'As Ações ativas da Mesa e as Divergências abertas, cada uma com o histórico de estados.',
    sincronia: 'A Sincronia de cada Raia: quando leu o Dev-flow, o motivo se está desatualizada e os passos sem sinal.',
    alarmes: 'Os alarmes abertos das regras do painel: a regra, o alvo, o detalhe e desde quando.',
  };
  const ler = (nome) => async () => {
    try {
      return { content: [{ type: 'text', text: JSON.stringify(leituras[nome]()) }] };
    } catch (erro) {
      return { content: [{ type: 'text', text: `não consegui ler: ${erro.message}` }], isError: true };
    }
  };
  return createSdkMcpServer({
    name: SERVIDOR_DO_CHECKUP,
    version: '1.0.0',
    tools: LEITURAS_DO_CHECKUP.map((nome) => tool(nome, descricoes[nome], {}, ler(nome))),
  });
}

/**
 * As opções do `query` do Checkup: sem as ferramentas nativas, sem as configurações do disco (hooks, plugins, MCPs do
 * usuário), sem sessão guardada e com a resposta em JSON. O `dontAsk` nega, sem perguntar, tudo o que não está em
 * `allowedTools` (sem canUseTool: ele nunca seria chamado, e o SDK avisa no stderr a cada rodada).
 */
export function opcoesDoCheckup({ claudePath, cwd, servidor, sessionId, modelo = MODELO_DO_CHECKUP }) {
  return {
    pathToClaudeCodeExecutable: claudePath,
    cwd,
    env: ambienteDoMotor(process.env, { pastas: [dirname(process.execPath), dirname(claudePath)] }),
    model: modelo,
    systemPrompt: PROMPT_DO_CHECKUP,
    tools: [],
    allowedTools: [...FERRAMENTAS_DO_CHECKUP],
    disallowedTools: [...NATIVAS_RECUSADAS],
    permissionMode: 'dontAsk',
    mcpServers: { [SERVIDOR_DO_CHECKUP]: servidor },
    strictMcpConfig: true,
    settingSources: [],
    settings: { disableAllHooks: true },
    persistSession: false,
    sessionId,
    maxTurns: MAX_TURNOS,
    outputFormat: { type: 'json_schema', schema: SAIDA_DO_CHECKUP },
  };
}

/** O pedido da rodada: o gatilho e a hora. */
export function pedidoDoCheckup(gatilho, alarme, agora) {
  const porque = gatilho === 'alarme' && alarme
    ? `Um alarme acabou de abrir: ${REGRAS_DE_ALARME[alarme.regra] ?? alarme.regra} em ${alarme.rotulo} (${alarme.detalhe}).`
    : 'É a conferência de 15 min da Mesa com Ação em andamento.';
  const local = new Date(agora).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  return `${porque} Agora é ${iso(agora)} (${local} na hora do Mac). As ferramentas dão as horas em UTC; o detalhe dos alarmes e o log em texto usam a hora do Mac. Leia as quatro ferramentas e responda o JSON.`;
}

/** O Aviso de um achado: o alvo e o diagnóstico (curtos, porque aparecem na tela bloqueada). */
const avisoDo = (achado, checkupId) => ({ status: 'checkup', name: cortar(achado.alvo, 80), diagnostico: cortar(achado.diagnostico, 160), checkupId });

/** O resumo da rodada, para a tela: o erro, "tudo certo" ou os alvos dos achados. */
export function resumoDoCheckup(c) {
  if (c.erro) return `Não terminou: ${c.erro}`;
  if (!c.achados.length) return 'Tudo certo: nada pede você.';
  const alvos = c.achados.map((a) => a.alvo).join(', ');
  return c.situacao === 'alerta' ? `Alerta em ${alvos}` : `Tudo certo; anotou ${alvos}`;
}

/** O primeiro `result` do query (null se acabou sem). O `init` com chave de API para tudo: o Checkup só usa o plano. */
export async function resultDe(q) {
  for await (const msg of q) {
    if (msg.type === 'system' && msg.subtype === 'init') {
      const motivo = motivoDaChave(msg.apiKeySource);
      if (motivo) throw new Error(motivo);
    }
    if (msg.type === 'result') return msg;
  }
  return null;
}

/**
 * @param {{ banco: object, query: Function, ferramentas: { createSdkMcpServer: Function, tool: Function }, claudePath: string,
 *   cwd: string, fontes: { lerLog: Function, raias: () => object[], estadoDaRaia: (id: string) => object },
 *   avisar: (aviso: object) => void, registrar?: Function, agora?: () => number, onErro?: Function, gerarId?: () => string,
 *   limiteMs?: number, modelo?: string }} deps
 */
export function createCheckup(deps) {
  const { banco, query, ferramentas, claudePath, cwd, fontes, avisar, registrar = () => {}, agora = Date.now, onErro = () => {} } = deps;
  const { gerarId = randomUUID, limiteMs = LIMITE_DO_CHECKUP_MS, modelo = MODELO_DO_CHECKUP } = deps;
  /** Os sessionIds das rodadas: a descoberta não os adota (o `claude agents` pode fotografar o processo). */
  const ids = new Set();
  let rodando = null;
  let pendente = null;
  let emAndamentoDesde = null;

  // Uma Divergência sozinha não conta (spec-investigar-divergencia, 7): quem a explica é a Investigação.
  const haAcaoEmAndamento = () => emAndamento(banco.acoesEmCurso()).length > 0;
  const haTrabalho = () => haAcaoEmAndamento() || banco.alarmesAbertos().length > 0;

  async function rodada(gatilho, alarme) {
    const inicio = agora();
    const anterior = banco.ultimoCheckup();
    const comparar = banco.ultimoCheckup({ semErro: true });
    const id = gerarId();
    ids.add(id);
    let q = null;
    let result = null;
    let saida = null;
    let erro = null;
    try {
      const leituras = leiturasDoCheckup({ banco, ...fontes, desde: anterior?.em ?? inicio - INTERVALO_DO_CHECKUP_MS });
      const servidor = servidorDoCheckup(ferramentas, leituras);
      q = query({ prompt: pedidoDoCheckup(gatilho, alarme, inicio), options: opcoesDoCheckup({ claudePath, cwd, servidor, sessionId: id, modelo }) });
      result = await comLimite(resultDe(q), limiteMs);
      if (!result) throw new Error(`não respondeu em ${Math.round(limiteMs / 1000)} s`);
      if (result.subtype !== 'success') throw new Error(`a rodada parou (${result.subtype})`);
      saida = lerSaida(result.structured_output ?? result.result);
    } catch (e) {
      erro = e.message;
    } finally {
      q?.close();
      setTimeout(() => ids.delete(id), 2 * DISCOVER_EVERY_MS).unref?.();
    }
    const retrato = retratoDoResult(result);
    const ms = agora() - inicio;
    const gravado = banco.gravarCheckup({
      em: inicio, gatilho, situacao: saida?.situacao ?? null, achados: saida?.achados ?? [], ms,
      entrada: retrato.entrada, saida: retrato.saida, cacheLido: retrato.cacheLido, cacheGravado: retrato.cacheGravado, custo: arredondar(retrato.custo), erro,
    });
    const tokens = retrato.entrada + retrato.saida + retrato.cacheLido + retrato.cacheGravado;
    registrar({
      nivel: erro ? 'erro' : saida.situacao === 'alerta' ? 'aviso' : 'info',
      evento: 'checkup.rodou',
      msg: erro ? `o Checkup (${gatilho}) não terminou` : `Checkup (${gatilho}): ${saida.situacao}, ${saida.achados.length} achado(s)`,
      gatilho, situacao: saida?.situacao, achados: saida?.achados.length ?? 0, tokens, ms, erro,
    });
    // A trava dos alarmes (spec-auditoria, 2) vale aqui: sem Ação em andamento, o alerta fica só no banco e no log.
    if (saida?.situacao === 'alerta' && haAcaoEmAndamento()) {
      // O mesmo achado da rodada anterior em alerta já avisou: não repete.
      const ja = comparar?.situacao === 'alerta' ? comparar.achados : [];
      for (const achado of saida.achados.filter((a) => !ja.some((b) => mesmoAchado(a, b)))) avisar(avisoDo(achado, gravado.id));
    }
    return gravado;
  }

  /**
   * Pede uma rodada. Durante uma rodada, o pedido vira no máximo uma rodada seguinte (o alarme passa na frente do
   * intervalo). Sem Ação em andamento e sem alarme aberto, não roda. Devolve a rodada em andamento (ou null).
   */
  function pedir(gatilho, alarme = null) {
    if (rodando) {
      if (!pendente || (gatilho === 'alarme' && pendente.gatilho !== 'alarme')) pendente = { gatilho, alarme };
      return rodando;
    }
    if (!haTrabalho()) return Promise.resolve(null);
    rodando = rodada(gatilho, alarme)
      .catch((e) => {
        onErro('o Checkup', e);
        return null;
      })
      .finally(() => {
        rodando = null;
        const proximo = pendente;
        pendente = null;
        if (proximo) pedir(proximo.gatilho, proximo.alarme);
      });
    return rodando;
  }

  return {
    pedir,
    /** O tique de 1 min: com Ação em andamento, uma rodada a cada 15 min desde a anterior ou desde que ficou em andamento. */
    tique() {
      if (!haAcaoEmAndamento()) {
        emAndamentoDesde = null;
        return;
      }
      emAndamentoDesde ??= agora();
      const ultima = banco.ultimoCheckup()?.em ?? 0;
      if (agora() - Math.max(ultima, emAndamentoDesde) >= INTERVALO_DO_CHECKUP_MS) pedir('intervalo');
    },
    /** Espera a rodada em andamento e a seguinte, se houver (os testes e o desligar). */
    async ocioso() {
      while (rodando) await rodando;
    },
    /** A sessão é de uma rodada do Checkup (a descoberta não a adota). */
    conhece: (id) => ids.has(id),
    /** O último Checkup para a tela: { em, gatilho, situacao, resumo }, ou null. */
    ultimo() {
      const c = banco.ultimoCheckup();
      return c && { em: c.em, gatilho: c.gatilho, situacao: c.situacao, resumo: resumoDoCheckup(c) };
    },
    /**
     * Os achados das últimas 24 h, do mais novo ao mais antigo; o mesmo achado de rodadas seguidas vira um só, com
     * `vezes` e o `em` da mais nova.
     */
    diagnosticos() {
      const juntos = [];
      for (const c of banco.checkupsDesde(agora() - RECENTES_MS, 200)) {
        for (const a of c.achados) {
          const igual = juntos.find((j) => mesmoAchado(j, a));
          if (igual) igual.vezes += 1;
          else juntos.push({ ...a, em: c.em, situacao: c.situacao, vezes: 1 });
        }
      }
      return juntos.slice(0, MAX_RECENTES);
    },
  };
}
