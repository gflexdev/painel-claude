// Topo do detalhe da sessão (#51): o loop da Situação, a linha da Sessão, o contexto numa barra e a cabeça do pedido.
// Puro (sem DOM): detail.js põe na tela o que sai daqui.
import { aparenciaDe } from './aparencia.js';
import { ACTIVITY_WORD, elapsed, placeOf } from './format.js';

/**
 * O que toca no topo do detalhe: o loop em vídeo da Situação (com a arte parada de poster enquanto carrega), ou só
 * a arte parada com movimento reduzido.
 * O src só muda quando a Situação muda; o detalhe compara o src para não recomeçar o vídeo a cada snapshot.
 * @param {object} sessao a Sessão (do snapshot ou do GET do detalhe)
 * @param {{ movimentoReduzido?: boolean }} opcoes
 */
export function midiaDoTopo(sessao, { movimentoReduzido = false } = {}) {
  const { situacao, loop, arte } = aparenciaDe(sessao);
  return movimentoReduzido
    ? { situacao, tipo: 'imagem', src: arte }
    : { situacao, tipo: 'video', src: loop, poster: arte };
}

/**
 * A linha da Situação sob o contexto ("terminou há 2 min — pronto"): a mesma Situação que o Clawd pinta, com a
 * atividade de quem está rodando.
 * @param {object} sessao a Sessão (do snapshot ou do GET do detalhe)
 * @param {number} agora relógio do servidor, em ms
 */
export function linhaDaSituacao(sessao, agora) {
  const { situacao, nome } = aparenciaDe(sessao);
  const fazendo = situacao === 'rodando' && sessao.activity ? ` · ${ACTIVITY_WORD[sessao.activity] ?? ''}` : '';
  const desde = elapsed(sessao.since, agora);
  return `${nome}${fazendo} ${desde === 'agora' ? 'agora' : `há ${desde}`} — ${sessao.detail}`;
}

const ORIGEM = Object.freeze({ app: 'pelo app', cli: 'pelo terminal' });

/**
 * Linha sob o nome da Sessão ("loja-web, opus 5.5, 3 pedidos seus, aberta há 12 min") e as marcas ao lado.
 * O caminho inteiro (cwd) não entra: o detalhe põe no title.
 * @param {object} sessao a Sessão (sem o GET do detalhe, ainda sem startedAt)
 * @param {number} agora relógio do servidor, em ms
 */
export function linhaDaSessao(sessao, agora) {
  const { machine, model, turns, startedAt } = sessao;
  const partes = [
    placeOf(sessao),
    machine ? `na ${machine}` : '',
    model ?? '',
    turns > 0 ? `${turns} ${turns === 1 ? 'pedido seu' : 'pedidos seus'}` : '',
    Number.isFinite(startedAt) ? `aberta há ${elapsed(startedAt, agora)}` : '',
  ];
  const marcas = [
    sessao.watched ? '◉ vigiada' : '',
    sessao.scheduled ? '⏱ tarefa agendada' : '',
    sessao.archived ? 'arquivada no painel' : '',
    sessao.background ? 'segundo plano' : '',
    ORIGEM[sessao.origin] ?? '',
  ];
  return { linha: partes.filter(Boolean).join(', '), marcas: marcas.filter(Boolean) };
}

/** Janela de contexto: a comum e a longa (modelos [1m]); passou da comum, só pode ser a longa (relógio e display contam igual). */
const JANELA = 200_000;
const JANELA_LONGA = 1_000_000;
/** A partir daqui a barra avisa: âmbar perto de compactar, coral quase cheia. */
const ALTO = 70;
const CRITICO = 90;

/** 156000 → "156 mil"; 1000000 → "1 milhão"; 1250000 → "1,3 milhão". */
function emPalavras(n) {
  if (n < 1_000_000) return `${Math.round(n / 1000)} mil`;
  const milhoes = Math.round(n / 100_000) / 10;
  return `${String(milhoes).replace('.', ',')} milhão`;
}

/**
 * Quanto da janela de contexto a Sessão já usou, para a barra do topo; null sem leitura.
 * @param {{ contextTokens?: number | null }} sessao
 * @returns {{ pct: number, nivel: 'normal' | 'alto' | 'critico', texto: string } | null}
 */
export function contextoDe({ contextTokens } = {}) {
  if (!Number.isFinite(contextTokens) || contextTokens <= 0) return null;
  const janela = contextTokens > JANELA ? JANELA_LONGA : JANELA;
  const pct = Math.min(100, Math.round((contextTokens * 100) / janela));
  const nivel = pct >= CRITICO ? 'critico' : pct >= ALTO ? 'alto' : 'normal';
  const total = emPalavras(janela);
  const de = total.endsWith('milhão') ? `${total} de tokens` : `${total} tokens`;
  return { pct, nivel, texto: `Contexto em ${pct}%: ${emPalavras(contextTokens)} de ${de}` };
}

/** O que o Claude quer fazer, pela ferramenta do pedido. A que não está aqui aparece pelo nome. */
const FRASE_DA_FERRAMENTA = Object.freeze({
  Bash: 'quer rodar um comando',
  Edit: 'quer editar um arquivo',
  MultiEdit: 'quer editar um arquivo',
  Write: 'quer editar um arquivo',
  NotebookEdit: 'quer editar um arquivo',
  Read: 'quer ler um arquivo',
  WebFetch: 'quer usar a web',
  WebSearch: 'quer usar a web',
  Task: 'quer chamar um Subagente',
  Agent: 'quer chamar um Subagente',
});

function fraseDoPedido({ kind, toolName = '' }) {
  if (kind === 'question') return 'tem uma pergunta';
  if (kind === 'plan') return 'quer seguir um plano';
  if (toolName.startsWith('mcp__')) return 'quer usar um conector';
  return FRASE_DA_FERRAMENTA[toolName] ?? `quer usar ${toolName}`;
}

function esperaDoPedido(createdAt, agora) {
  if (!Number.isFinite(createdAt)) return '';
  const passou = elapsed(createdAt, agora);
  return passou === 'agora' ? ', pediu agora' : `, esperando há ${passou}`;
}

/** O título grande do cartão: o comando (sem o "Bash: "), a ferramenta, ou nada na pergunta (as perguntas falam). */
function tituloDoPedido({ kind, tool = '' }) {
  if (kind === 'question') return '';
  if (kind === 'plan') return 'Plano para aprovar';
  return tool.replace(/^Bash: /, '');
}

/**
 * Cabeça do cartão de pedido: "Quer rodar um comando, esperando há 32s" e o título.
 * Pedido de dentro de um Subagente começa por ele: "◇ test-runner quer rodar um comando…".
 * @param {{ kind: string, toolName?: string, tool?: string, createdAt?: number, agentType?: string | null }} pedido
 * @param {number} agora relógio do servidor, em ms
 */
export function cabecaDoPedido(pedido, agora) {
  const frase = fraseDoPedido(pedido);
  const quem = pedido.agentType ? `◇ ${pedido.agentType} ${frase}` : frase[0].toUpperCase() + frase.slice(1);
  return { rotulo: `${quem}${esperaDoPedido(pedido.createdAt, agora)}`, titulo: tituloDoPedido(pedido) };
}

/** Celular (#58): a folha em que o detalhe abre, pelo pedido em aberto dele (plano é pedido, com Aprovar). */
export function tipoDaFolha(pedido) {
  if (!pedido) return 'detalhe';
  return pedido.kind === 'question' ? 'pergunta' : 'pedido';
}

/**
 * O botão de mandar a resposta (quadro Cel-Pergunta): "Responder com Zod" quando há uma pergunta só, de uma
 * opção, já escolhida; com mais de uma pergunta, "Enviar respostas".
 */
export function rotuloDoResponder(pedido, escolhas = {}) {
  const perguntas = pedido?.questions ?? [];
  if (perguntas.length > 1) return 'Enviar respostas';
  const [pergunta] = perguntas;
  const escolha = pergunta ? escolhas[pergunta.question] : null;
  return pergunta?.kind === 'choice' && typeof escolha === 'string' && escolha ? `Responder com ${escolha}` : 'Responder';
}
