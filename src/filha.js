// src/filha.js
// A Sessão filha de uma Demanda (#243, ADR 0014): o pedido da `abrir_filha` da principal e a pasta onde a filha abre
// na Máquina que o dono escolheu. O repositório é a Pasta do projeto (".") ou um dos repositórios de dentro dela, pelo
// nome do cadastro; o caminho muda de Máquina para Máquina. Puro.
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
/** O título da filha que o dono pede sem dar um: a primeira linha do pedido, cortada em 60 caracteres. */
const tituloDoPedido = (pedido) => {
  const linha = pedido.trim().split('\n')[0].replace(/\s+/g, ' ');
  return linha.length > MAX_TITULO_DO_PEDIDO ? `${linha.slice(0, MAX_TITULO_DO_PEDIDO - 1).trimEnd()}…` : linha;
};

/**
 * O corpo do Abrir sessão filha da página da Demanda (#245) → o pedido limpo, sem o porquê (quem pede é o dono).
 * O título é opcional. Lança Error com a mensagem para a pessoa.
 * @param {object} corpo { titulo?, pedido, repositorio, modo, ticket? }
 */
export function pedidoDoDono(corpo, projeto) {
  if (!texto(corpo.pedido, MAX_PEDIDO)) throw new Error('escreva o pedido da filha');
  const titulo = corpo.titulo ?? tituloDoPedido(corpo.pedido);
  const { porque, ...pedido } = pedidoDaFilha({ ...corpo, titulo, porque: 'pedida pelo dono' }, projeto);
  return pedido;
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
