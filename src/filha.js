// src/filha.js
// A Sessão filha de uma Demanda (#243, ADR 0014): o pedido da `abrir_filha` da principal e a pasta onde a filha abre
// na Máquina que o dono escolheu. O repositório é a Pasta do projeto (".") ou um dos repositórios de dentro dela, pelo
// nome do cadastro; o caminho muda de Máquina para Máquina. E o recado que acorda a principal no fim do turno da filha
// (#244). Puro.
import { posix } from 'node:path';
import { MAX_PEDIDO, MAX_TITULO } from './demandas.js';
import { chave } from './projetos.js';

export const MODOS_DA_FILHA = Object.freeze(['livre', 'investigacao', 'analise']);
export const MAX_PORQUE_DA_FILHA = 1000;
export const MAX_MOTIVO_DA_RECUSA = 500;
const TICKET = /^[\w.-]+\/[\w.-]+#\d+$/;
const NOME = /^[\w.-]+$/;

const texto = (valor, max) => typeof valor === 'string' && valor.trim().length > 0 && valor.length <= max;

/** O repositório pedido existe no projeto: a Pasta do projeto (".") ou um dos de dentro, pelo nome. */
export const repositorioDoProjeto = (projeto, repositorio) => repositorio === '.'
  || (typeof repositorio === 'string' && NOME.test(repositorio) && repositorio !== '..'
    && Boolean(projeto?.repositorios.some((r) => chave(r) === chave(repositorio))));

/**
 * Os argumentos da `abrir_filha` → o pedido limpo. Lança Error com a mensagem para o agente.
 * @param {object} args { titulo, pedido, repositorio, modo, porque, ticket? }
 * @param {object | null} projeto o do cadastro (repositorios)
 */
export function pedidoDaFilha({ titulo, pedido, repositorio, modo, porque, ticket }, projeto) {
  if (!texto(titulo, MAX_TITULO)) throw new Error(`titulo de 1 a ${MAX_TITULO} caracteres`);
  if (!texto(pedido, MAX_PEDIDO)) throw new Error(`pedido de 1 a ${MAX_PEDIDO} caracteres`);
  if (!MODOS_DA_FILHA.includes(modo)) throw new Error(`modo deve ser ${MODOS_DA_FILHA.join(', ')}`);
  if (!texto(porque, MAX_PORQUE_DA_FILHA)) throw new Error(`porque de 1 a ${MAX_PORQUE_DA_FILHA} caracteres: diga por que abrir a filha`);
  if (ticket != null && !(typeof ticket === 'string' && TICKET.test(ticket))) throw new Error('ticket no formato dono/repo#N');
  if (!repositorioDoProjeto(projeto, repositorio)) {
    throw new Error(`repositorio deve ser "." (a Pasta do projeto)${projeto?.repositorios.length ? ` ou um de: ${projeto.repositorios.join(', ')}` : ''}`);
  }
  return { titulo: titulo.trim().replace(/\s+/g, ' '), pedido: pedido.trim(), repositorio, modo, porque: porque.trim(), ticket: ticket ?? null };
}

const MAX_TITULO_DO_PEDIDO = 60;
/** O título da filha que o dono pede: a primeira linha do pedido, cortada em 60 caracteres. */
const tituloDoPedido = (pedido) => {
  const linha = pedido.trim().split('\n')[0].replace(/\s+/g, ' ');
  return linha.length > MAX_TITULO_DO_PEDIDO ? `${linha.slice(0, MAX_TITULO_DO_PEDIDO - 1).trimEnd()}…` : linha;
};

/**
 * O corpo do Abrir sessão filha da página da Demanda (#245) → o pedido limpo, sem o porquê (quem pede é o dono). O
 * título, sem `titulo`, é a primeira linha do pedido; o `ticket` (dono/repo#N) é o da filha de um Ticket pelo Mapa
 * (#251). Lança Error com a mensagem para a pessoa.
 * @param {object} corpo { pedido, repositorio, modo, titulo?, ticket? }
 */
export function pedidoDoDono({ pedido, repositorio, modo, titulo, ticket }, projeto) {
  if (!texto(pedido, MAX_PEDIDO)) throw new Error('escreva o pedido da filha');
  const { porque, ...limpo } = pedidoDaFilha({ titulo: titulo ?? tituloDoPedido(pedido), pedido, repositorio, modo, porque: 'pedida pelo dono', ticket }, projeto);
  return limpo;
}

/** O motivo da recusa do dono, limpo. Lança Error com a mensagem para a pessoa. */
export function motivoDaRecusa(motivo) {
  if (!texto(motivo, MAX_MOTIVO_DA_RECUSA)) throw new Error(`diga por que recusa (até ${MAX_MOTIVO_DA_RECUSA} caracteres)`);
  return motivo.trim();
}

/** A pasta da filha numa Máquina: a Pasta do projeto de lá ou, se o repositório é um de dentro, a subpasta dele. */
export const pastaDaFilha = (pastaDoProjeto, repositorio) => (repositorio === '.' || chave(posix.basename(pastaDoProjeto)) === chave(repositorio)
  ? pastaDoProjeto
  : posix.join(pastaDoProjeto, repositorio));

/** O número do Ticket (dono/repo#N → N), para o nome da branch; null sem Ticket. */
export const numeroDoTicket = (ticket) => ticket?.split('#')[1] ?? null;

/** Quanto do fim da resposta da filha vai no "terminou sem relato". */
export const MAX_FIM_DA_RESPOSTA = 600;

const fimDaResposta = (texto) => {
  const limpo = (texto ?? '').trim();
  if (!limpo) return 'ela não escreveu nada';
  return limpo.length > MAX_FIM_DA_RESPOSTA ? `…${limpo.slice(-MAX_FIM_DA_RESPOSTA)}` : limpo;
};

const linhaDaBranch = (branch, push) => {
  if (!branch) return 'Sem branch: a filha não tem worktree.';
  if (push?.erro) return `Branch ${branch}: o push falhou (${push.erro}), e o que ela fez ficou só na Máquina dela.`;
  return `Branch ${branch}, no commit ${push?.commit}, já no origin: \`git fetch\` para ver.`;
};

/**
 * O recado à principal quando a filha acaba o turno: o relato dela, ou "terminou sem relato" com o fim da resposta, e
 * a branch com o commit que subiu (ou o push que falhou).
 * @param {{ titulo: string, onde: string, relato: { feito: string, falta: string } | null, resposta?: string,
 *   branch: string | null, push: { commit: string } | { erro: string } | null }} fimDoTurno
 */
export function recadoDaFilha({ titulo, onde, relato, resposta, branch, push }) {
  const abertura = `A filha «${titulo}», ${onde},`;
  const meio = relato
    ? [`${abertura} acabou o turno e relatou.`, `Feito: ${relato.feito}`, `Falta: ${relato.falta}`]
    : [`${abertura} terminou sem relato.`, `O fim da resposta dela: «${fimDaResposta(resposta)}»`];
  return [...meio, linhaDaBranch(branch, push)].join('\n');
}
