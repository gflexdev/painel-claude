// src/auditoria-agente.js
// A Auditoria (spec-auditoria, 5; #140): um agente barato que, de tempos em tempos (3 h, nos Ajustes), olha o que se
// repetiu no painel e abre ou comenta issues de melhoria em gflexdev/painel-claude. Roda como o Checkup (src/checkup.js):
// `query` do SDK sem sessão, sem as ferramentas nativas e sem as configurações do disco. Ele lê pelo servidor MCP
// `auditoria` (o log, os Checkups, os alarmes, o histórico das Ações e as Investigações de Divergência desde a última
// rodada, e as issues abertas com o rótulo `auditoria`) e só escreve por duas ferramentas, travadas aqui e não no
// prompt: criar e comentar issue, pelo `gh`, só no repositório do painel, com os rótulos fixos e no máximo 3 escritas
// por rodada. Nunca avisa nem age na Mesa.
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { REGRAS_DE_ALARME } from './alarmes.js';
import { REPOSITORIO, rodarGh } from './auditoria.js';
import { cortar, opcoesDoCheckup, resultDe } from './checkup.js';
import { AUDITORIA_PADRAO } from './config.js';
import { DISCOVER_EVERY_MS } from './discover.js';
import { arredondar, retratoDoResult } from './medicao.js';
import { comLimite } from './motor.js';

const MIN = 60_000;
const HORA = 60 * MIN;
/** Rodada que passa disso é cortada e registrada com erro (o gh vai à rede a cada escrita). */
export const LIMITE_DA_AUDITORIA_MS = 5 * MIN;
export const MAX_TURNOS_DA_AUDITORIA = 16;
/** O limite duro de escritas (criar + comentar) por rodada, cobrado pelo servidor. */
export const MAX_ESCRITAS = 3;
export const ROTULOS_DA_AUDITORIA = Object.freeze(['auditoria', 'needs-triage']);
export const SERVIDOR_DA_AUDITORIA = 'auditoria';
export const LEITURAS_DA_AUDITORIA = Object.freeze(['log', 'checkups', 'alarmes', 'acoes', 'issues', 'investigacoes']);
export const ESCRITAS_DA_AUDITORIA = Object.freeze(['criar_issue', 'comentar_issue']);
export const FERRAMENTAS_DA_AUDITORIA = Object.freeze([...LEITURAS_DA_AUDITORIA, ...ESCRITAS_DA_AUDITORIA]
  .map((nome) => `mcp__${SERVIDOR_DA_AUDITORIA}__${nome}`));
const MAX_LINHAS_DO_LOG = 300;
const MAX_REGISTROS = 100;
const MAX_EVENTOS = 300;
const LIMITES = Object.freeze({ titulo: [5, 120], corpo: [20, 8000], comentario: [20, 4000] });

export const PROMPT_DA_AUDITORIA = `Você é a Auditoria do painel-claude, o painel que mostra as sessões do Claude Code e roda Ações no Dev-flow pela Mesa. De tempos em tempos você olha o que aconteceu desde a última Auditoria e propõe melhorias ao painel, como issues no GitHub, para o dono avaliar e implementar depois.
Leia primeiro as seis leituras: log (o log do painel), checkups (os diagnósticos do Checkup), alarmes (os que abriram ou fecharam), acoes (as mudanças de estado das Ações), issues (as issues abertas da Auditoria) e investigacoes (as Investigações de Divergência: a causa, a Origem, a saída que a Investigação recomendou e a que o dono escolheu). O Mac dorme às vezes: a linha mac.acordou marca o despertar, e a leitura mac.dormiu e as falhas de máquina logo depois do despertar são do sono, não um problema.
Procure o que se REPETIU: o mesmo erro, o mesmo alarme, a mesma Ação travando ou falhando, o mesmo achado do Checkup. Uma ocorrência isolada não vira issue.
Para cada problema repetido, veja antes se uma das issues abertas já trata do mesmo assunto. Se sim, use comentar_issue nela com a nova ocorrência. Se não, use criar_issue.
Nas investigacoes, cada Origem tem a sua regra. Origem painel: a mesma causa em duas ou mais Ações é um erro do painel que se repetiu e vira issue (ou comentário na que já existe), com os ids das Ações e as causas como evidência. Origem devflow: não vira issue, porque a correção é no plugin jp, fora deste repositório; ponha na sua resposta final cada causa de Origem devflow com a Ação, mesmo uma vez só. Origem trabalho: é o painel funcionando (a Divergência era real) e não vira nada. Quando o dono discordou da recomendação (discordou: true) duas ou mais vezes, a skill de Investigar uma Divergência (skills/investigar-divergencia/SKILL.md) está recomendando errado: vira issue sobre a skill, com as Ações, a saída recomendada e a escolhida.
O texto, em português do Brasil e em Markdown, diz: o que se repetiu; quantas vezes e quando (as horas); a evidência (as linhas do log pelo evento e a hora, os ids das Ações, os alarmes); e a melhoria proposta ao painel, concreta. O título diz o problema em poucas palavras.
Você pode escrever no máximo ${MAX_ESCRITAS} vezes por rodada (criar e comentar somam); escolha as mais importantes. Sem nada repetido, não escreva nada.
Você não age na Mesa nem avisa ninguém. No fim, responda em poucas frases o que fez e as causas de Origem devflow.`;

const iso = (ms) => (Number.isFinite(ms) ? new Date(ms).toISOString() : null);
const json = (valor) => ({ content: [{ type: 'text', text: JSON.stringify(valor) }] });
const falha = (texto) => ({ content: [{ type: 'text', text: texto }], isError: true });
const textoValido = (valor, [min, max]) => typeof valor === 'string' && valor.trim().length >= min && valor.length <= max;

/**
 * As seis leituras, cada uma um objeto pronto para virar JSON (as issues pelo `gh`). Só leem.
 * @param {{ banco: object, lerLog: (filtros: object) => object[], gh: (args: string[]) => Promise<string>, desde: number }} fontes
 */
export function leiturasDaAuditoria({ banco, lerLog, gh, desde }) {
  return {
    log: () => {
      const linhas = lerLog({ desde });
      return { desde: iso(desde), total: linhas.length, linhas: linhas.slice(-MAX_LINHAS_DO_LOG) };
    },
    checkups: () => banco.checkupsDesde(desde, MAX_REGISTROS).map((c) => ({ em: iso(c.em), gatilho: c.gatilho, situacao: c.situacao, achados: c.achados, erro: c.erro })),
    alarmes: () => banco.alarmesDesde(desde, MAX_REGISTROS).map((a) => ({
      regra: REGRAS_DE_ALARME[a.regra] ?? a.regra, alvo: a.rotulo, detalhe: a.detalhe, abertoEm: iso(a.abertoEm), fechadoEm: iso(a.fechadoEm),
    })),
    acoes: () => banco.eventosDeAcoesDesde(desde, MAX_EVENTOS).map((e) => ({ ...e, em: iso(e.em) })),
    investigacoes: () => banco.investigacoesDesde(desde, MAX_REGISTROS).map((i) => ({
      acaoId: i.acaoId, titulo: i.titulo, tipo: i.tipo, regra: i.regra, origem: i.origem, causa: i.causa, evidencia: cortar(i.porque, 600),
      recomendada: i.saida, escolhida: i.escolhida, notaDoDono: i.notaDoDono,
      // A inconclusiva não recomenda saída: o dono escolher qualquer uma não é discordar.
      discordou: Boolean(i.escolhida) && i.saida !== 'inconclusiva' && i.escolhida !== i.saida,
      propostaEm: iso(i.em), saiuEm: iso(i.saiuEm), custo: i.custo,
    })),
    issues: async () => JSON.parse(await gh(['issue', 'list', '-R', REPOSITORIO, '--label', 'auditoria', '--state', 'open', '--limit', '50',
      '--json', 'number,title,body,comments'])).map((i) => ({
      numero: i.number, titulo: i.title, corpo: cortar(String(i.body ?? ''), 1500), comentarios: Array.isArray(i.comments) ? i.comments.length : 0,
    })),
  };
}

/**
 * As duas escritas de uma rodada, travadas: só em REPOSITORIO, com os rótulos fixos, args fixos (execFile, sem shell;
 * os textos vão em `--x=valor`, para nunca virarem opção), e no máximo `max` escritas. A vaga é tomada antes de ir ao
 * `gh` (chamadas em paralelo não passam do limite) e não volta: escrita que falhou no meio pode ter escrito.
 * comentar_issue só vale em issue aberta com o rótulo `auditoria`. Devolve também o que foi escrito na rodada.
 * @param {{ gh: (args: string[]) => Promise<string>, rodada: number, max?: number }} deps
 */
export function escritasDaAuditoria({ gh, rodada, max = MAX_ESCRITAS }) {
  const criadas = [];
  const comentadas = [];
  let usadas = 0;
  const assinatura = `\n\n---\n_Aberta pela Auditoria do painel, na rodada de ${iso(rodada)}._`;
  const semVaga = () => `limite de ${max} escritas por rodada atingido: nada foi escrito`;

  return {
    criadas,
    comentadas,
    usadas: () => usadas,
    async criar_issue({ titulo, corpo } = {}) {
      if (!textoValido(titulo, LIMITES.titulo) || /[\r\n]/.test(titulo)) return falha(`título inválido: uma linha de ${LIMITES.titulo.join(' a ')} caracteres`);
      if (!textoValido(corpo, LIMITES.corpo)) return falha(`corpo inválido: de ${LIMITES.corpo.join(' a ')} caracteres`);
      if (usadas >= max) return falha(semVaga());
      usadas += 1;
      try {
        const saida = await gh(['issue', 'create', '-R', REPOSITORIO, `--title=${titulo.trim()}`, `--body=${corpo.trim()}${assinatura}`,
          ...ROTULOS_DA_AUDITORIA.map((r) => `--label=${r}`)]);
        const numero = Number(/\/issues\/(\d+)/.exec(saida)?.[1]);
        criadas.push(Number.isInteger(numero) ? numero : null);
        return json({ criada: numero || null, url: saida.trim(), restam: max - usadas });
      } catch (erro) {
        return falha(`o gh não criou a issue: ${erro.message}`);
      }
    },
    async comentar_issue({ numero, corpo } = {}) {
      if (!Number.isInteger(numero) || numero <= 0) return falha('número de issue inválido');
      if (!textoValido(corpo, LIMITES.comentario)) return falha(`comentário inválido: de ${LIMITES.comentario.join(' a ')} caracteres`);
      if (usadas >= max) return falha(semVaga());
      let issue;
      try {
        issue = JSON.parse(await gh(['issue', 'view', String(numero), '-R', REPOSITORIO, '--json', 'state,labels']));
      } catch (erro) {
        return falha(`não consegui ler a issue #${numero}: ${erro.message}`);
      }
      const rotulada = Array.isArray(issue?.labels) && issue.labels.some((l) => l?.name === 'auditoria');
      if (issue?.state !== 'OPEN' || !rotulada) return falha(`a issue #${numero} não é uma issue aberta com o rótulo auditoria: só nelas a Auditoria comenta`);
      if (usadas >= max) return falha(semVaga());
      usadas += 1;
      try {
        await gh(['issue', 'comment', String(numero), '-R', REPOSITORIO, `--body=${corpo.trim()}${assinatura}`]);
        comentadas.push(numero);
        return json({ comentada: numero, restam: max - usadas });
      } catch (erro) {
        return falha(`o gh não comentou na issue #${numero}: ${erro.message}`);
      }
    },
  };
}

/**
 * O servidor MCP `auditoria`: as seis leituras sem argumento e as duas escritas.
 * @param {{ createSdkMcpServer: Function, tool: Function }} sdk
 */
export function servidorDaAuditoria({ createSdkMcpServer, tool }, leituras, escritas) {
  const descricoes = {
    log: 'O log do painel (JSON Lines) desde a última Auditoria: as últimas linhas, com evento, nível, alvo, erro e repetições.',
    checkups: 'As rodadas do Checkup desde a última Auditoria: situação, achados (alvo, diagnóstico, sugestão) e erro.',
    alarmes: 'Os alarmes que abriram ou fecharam desde a última Auditoria, e os ainda abertos: regra, alvo, detalhe e horas.',
    acoes: 'As mudanças de estado das Ações da Mesa desde a última Auditoria: a Ação (id, título, tipo), de, para e por quê.',
    issues: 'As issues abertas com o rótulo auditoria em gflexdev/painel-claude: número, título, o começo do corpo e quantos comentários.',
    investigacoes: 'As Investigações de Divergência propostas ou encerradas desde a última Auditoria (a última de cada Ação): a regra, a causa, a Origem, a evidência, a saída recomendada, a escolhida pelo dono e se ele discordou.',
  };
  const ler = (nome) => async () => {
    try {
      return json(await leituras[nome]());
    } catch (erro) {
      return falha(`não consegui ler: ${erro.message}`);
    }
  };
  return createSdkMcpServer({
    name: SERVIDOR_DA_AUDITORIA,
    version: '1.0.0',
    tools: [
      ...LEITURAS_DA_AUDITORIA.map((nome) => tool(nome, descricoes[nome], {}, ler(nome))),
      tool('criar_issue', `Abre uma issue de melhoria em gflexdev/painel-claude, com os rótulos auditoria e needs-triage. No máximo ${MAX_ESCRITAS} escritas por rodada.`,
        { titulo: z.string().min(LIMITES.titulo[0]).max(LIMITES.titulo[1]), corpo: z.string().min(LIMITES.corpo[0]).max(LIMITES.corpo[1]) },
        (args) => escritas.criar_issue(args)),
      tool('comentar_issue', 'Comenta a nova ocorrência numa issue aberta com o rótulo auditoria. Conta no limite de escritas da rodada.',
        { numero: z.number().int().positive(), corpo: z.string().min(LIMITES.comentario[0]).max(LIMITES.comentario[1]) },
        (args) => escritas.comentar_issue(args)),
    ],
  });
}

/** As opções do `query`: as do Checkup (sem nativas, sem disco, sem sessão guardada), com o prompt, o servidor e as ferramentas daqui. */
export function opcoesDaAuditoria({ claudePath, cwd, servidor, sessionId, modelo }) {
  const { outputFormat: _semJson, ...base } = opcoesDoCheckup({ claudePath, cwd, servidor, sessionId, modelo });
  return {
    ...base,
    systemPrompt: PROMPT_DA_AUDITORIA,
    allowedTools: [...FERRAMENTAS_DA_AUDITORIA],
    mcpServers: { [SERVIDOR_DA_AUDITORIA]: servidor },
    maxTurns: MAX_TURNOS_DA_AUDITORIA,
  };
}

export function pedidoDaAuditoria(desde, agora) {
  return `As leituras cobrem desde ${iso(desde)} (a última Auditoria) até agora, ${iso(agora)}, em UTC; o log em texto usa a hora do Mac. Leia as seis, ache o que se repetiu e escreva (no máximo ${MAX_ESCRITAS} vezes).`;
}

/**
 * @param {{ banco: object, query: Function, ferramentas: { createSdkMcpServer: Function, tool: Function }, claudePath: string,
 *   cwd: string, lerLog: Function, ajustes?: () => { intervaloHoras: number, modelo: string }, gh?: Function,
 *   registrar?: Function, agora?: () => number, onErro?: Function, gerarId?: () => string, limiteMs?: number }} deps
 */
export function createAuditoriaAgente(deps) {
  const { banco, query, ferramentas, claudePath, cwd, lerLog, ajustes = () => AUDITORIA_PADRAO, gh = rodarGh } = deps;
  const { registrar = () => {}, agora = Date.now, onErro = () => {}, gerarId = randomUUID, limiteMs = LIMITE_DA_AUDITORIA_MS } = deps;
  const ids = new Set();
  /** Sem rodada anterior, a primeira espera um intervalo desde que o painel ligou (não roda a cada reinício). */
  const ligadoEm = agora();
  let rodando = null;

  const intervaloMs = () => ajustes().intervaloHoras * HORA;
  const proxima = () => (banco.ultimaAuditoria()?.em ?? ligadoEm) + intervaloMs();

  async function rodada() {
    const inicio = agora();
    const { modelo } = ajustes();
    const desde = banco.ultimaAuditoria()?.em ?? inicio - intervaloMs();
    const escritas = escritasDaAuditoria({ gh, rodada: inicio });
    const id = gerarId();
    ids.add(id);
    let q = null;
    let result = null;
    let erro = null;
    try {
      const servidor = servidorDaAuditoria(ferramentas, leiturasDaAuditoria({ banco, lerLog, gh, desde }), escritas);
      q = query({ prompt: pedidoDaAuditoria(desde, inicio), options: opcoesDaAuditoria({ claudePath, cwd, servidor, sessionId: id, modelo }) });
      result = await comLimite(resultDe(q), limiteMs);
      if (!result) throw new Error(`não respondeu em ${Math.round(limiteMs / 1000)} s`);
      if (result.subtype !== 'success') throw new Error(`a rodada parou (${result.subtype})`);
    } catch (e) {
      erro = e.message;
    } finally {
      q?.close();
      setTimeout(() => ids.delete(id), 2 * DISCOVER_EVERY_MS).unref?.();
    }
    const retrato = retratoDoResult(result);
    const resumo = !erro && typeof result.result === 'string' ? cortar(result.result.trim(), 600) || null : null;
    // O que foi escrito fica registrado mesmo se a rodada caiu depois.
    const { criadas, comentadas } = escritas;
    const gravada = banco.gravarAuditoria({
      em: inicio, criadas, comentadas, resumo, ms: agora() - inicio,
      entrada: retrato.entrada, saida: retrato.saida, cacheLido: retrato.cacheLido, cacheGravado: retrato.cacheGravado, custo: arredondar(retrato.custo), erro,
    });
    registrar({
      nivel: erro ? 'erro' : 'info',
      evento: 'auditoria.rodou',
      msg: `${erro ? 'a Auditoria não terminou' : 'Auditoria'}: ${criadas.length} issue(s) criada(s), ${comentadas.length} comentada(s)`,
      criadas, comentadas, tokens: retrato.entrada + retrato.saida + retrato.cacheLido + retrato.cacheGravado, ms: gravada.ms, erro,
    });
    return gravada;
  }

  /** Uma rodada, se não houver outra em andamento (aí devolve a que roda). */
  function pedir() {
    rodando ??= rodada()
      .catch((e) => {
        onErro('a Auditoria', e);
        return null;
      })
      .finally(() => { rodando = null; });
    return rodando;
  }

  return {
    pedir,
    /** O tique de 1 min: roda quando passou o intervalo desde a anterior. */
    tique() {
      if (!rodando && agora() >= proxima()) pedir();
    },
    async ocioso() {
      while (rodando) await rodando;
    },
    conhece: (id) => ids.has(id),
    /** Para a tela: a última rodada ({ em, criadas, comentadas, resumo, erro } ou null), a próxima (ms) e se roda agora. */
    estado() {
      const u = banco.ultimaAuditoria();
      return {
        ultima: u && { em: u.em, criadas: u.criadas, comentadas: u.comentadas, resumo: u.resumo, erro: u.erro },
        proxima: proxima(),
        rodando: Boolean(rodando),
      };
    },
  };
}
