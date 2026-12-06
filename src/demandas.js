// src/demandas.js
// Demanda: o trabalho que você pede ao painel, com título e projeto; vive além das sessões que trabalham nela.
// Aqui ficam a validação do pedido de Nova demanda e o registro novo. Puro (o banco guarda; src/banco.js).
// O estado calculado (em andamento, sua vez, entregue, concluída) chega com os modos (PR 3) e o log-job (PR 4).
import { randomUUID } from 'node:crypto';
import { projectOf } from './state.js';

/** Lista fixa: o motor passa o apelido ao `claude`, que escolhe a versão mais nova de cada um. */
export const MODELOS = Object.freeze(['opus', 'sonnet', 'haiku']);
export const MAX_TITULO = 120;
export const MAX_PEDIDO = 4000;

const texto = (valor) => (typeof valor === 'string' ? valor.trim() : '');

/**
 * Corpo de POST /api/demandas → campos limpos. Lança Error com a mensagem para a pessoa.
 * @param {object} corpo { titulo, pasta, modelo?, pedido, vigiar? }
 * @param {string[]} pastas pastas de projeto conhecidas (só nelas o painel abre sessão)
 */
export function pedidoDeDemanda(corpo, pastas) {
  const titulo = texto(corpo.titulo).replace(/\s+/g, ' ');
  if (!titulo) throw new Error('dê um título à demanda');
  if (titulo.length > MAX_TITULO) throw new Error(`o título passa de ${MAX_TITULO} caracteres`);
  const pedido = texto(corpo.pedido);
  if (!pedido) throw new Error('escreva o primeiro pedido');
  if (pedido.length > MAX_PEDIDO) throw new Error(`o pedido passa de ${MAX_PEDIDO} caracteres`);
  if (!pastas.includes(corpo.pasta)) throw new Error('escolha uma pasta de projeto da lista');
  const modelo = corpo.modelo ?? 'opus';
  if (!MODELOS.includes(modelo)) throw new Error('o modelo deve ser opus, sonnet ou haiku');
  return { titulo, pasta: corpo.pasta, modelo, pedido, vigiar: corpo.vigiar === true };
}

/** O registro da demanda nova (o modo é da sessão; a demanda só tem título e projeto). */
export function novaDemanda({ titulo, pasta }, { agora = Date.now(), id = randomUUID() } = {}) {
  return { id, titulo, pasta, projeto: projectOf(pasta), criadaEm: agora };
}
