// src/demandas.js
// Demanda: o trabalho que você pede ao painel, com título e projeto; vive além das sessões que trabalham nela.
// Aqui ficam a validação do pedido de Nova demanda e o registro novo. Puro (o banco guarda; src/banco.js).
// O estado calculado (spec 3.8) vem do banco e do store, nunca marcado à mão: sobrevive ao painel reiniciar.
// criarEstadoDe recebe o banco e o status de cada sessão por injeção; não faz I/O próprio.
import { randomUUID } from 'node:crypto';
import { specDe } from './mapa.js';
import { MODOS, daMesa, ehLeitura } from './modos.js';

/** Lista fixa: o motor passa o apelido ao `claude`, que escolhe a versão mais nova de cada um. */
export const MODELOS = Object.freeze(['opus', 'sonnet', 'haiku']);
export const MAX_TITULO = 120;
export const MAX_PEDIDO = 4000;

const texto = (valor) => (typeof valor === 'string' ? valor.trim() : '');

/**
 * Corpo de POST /api/demandas → campos limpos. Lança Error com a mensagem para a pessoa.
 * @param {object} corpo { titulo, pasta, modelo?, pedido, vigiar?, spec? } (spec: a issue `dono/repo#N`, #250)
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
  const modo = corpo.modo ?? 'livre';
  if (typeof modo !== 'string' || !Object.hasOwn(MODOS, modo) || daMesa(modo)) throw new Error('o modo deve ser livre, investigacao ou analise');
  return { titulo, pasta: corpo.pasta, modelo, modo, pedido, vigiar: corpo.vigiar === true, spec: specDe(corpo.spec) };
}

/** Corpo de POST /api/sessions/:id/livre → { pedido, comEntrega }. Lança Error com a mensagem para a pessoa. */
export function pedidoDeLivre(corpo) {
  const pedido = texto(corpo.pedido);
  if (!pedido) throw new Error('escreva o pedido da sessão Livre');
  if (pedido.length > MAX_PEDIDO) throw new Error(`o pedido passa de ${MAX_PEDIDO} caracteres`);
  return { pedido, comEntrega: corpo.comEntrega === true };
}

/**
 * O estado da demanda, o primeiro que valer (spec 3.8). "Viva" é a sessão não encerrada, Desligada inclusive.
 * "Terminou sem entrega" (#240): a sessão de leitura acabou o turno sem uma entrega nova depois do último pedido; o
 * `sessaoId` leva ao Detalhe dela.
 * @param {{ demanda: object, sessoes: object[], entregas: object[] }} dados as sessões do banco com o `status` do
 *   store e o `ultimoTurno` ({ fim, duracaoMs, modo }) do banco; as entregas da mais nova para a mais velha (basta a
 *   mais nova)
 * @returns {{ estado: 'concluida' | 'sua-vez' | 'em-andamento' | 'sem-entrega' | 'entregue' | 'parada', modo?: string, sessaoId?: string }}
 */
export function estadoDaDemanda({ demanda, sessoes, entregas }) {
  if (demanda.concluidaEm) return { estado: 'concluida' };
  const vivas = sessoes.filter((sessao) => !sessao.encerradaEm);
  const [maisNova] = entregas;
  if (vivas.some((sessao) => sessao.status === 'waiting' || sessao.propostaModo) || (maisNova && !maisNova.respondidaEm)) {
    return { estado: 'sua-vez' };
  }
  const trabalhando = vivas.find((sessao) => sessao.status === 'working');
  if (trabalhando) return { estado: 'em-andamento', modo: trabalhando.modo };
  const semEntrega = vivas.find((sessao) => terminouSemEntrega(sessao.ultimoTurno, maisNova));
  if (semEntrega) return { estado: 'sem-entrega', sessaoId: semEntrega.id };
  return { estado: entregas.length ? 'entregue' : 'parada' };
}

/** O último turno foi de leitura e nenhuma entrega nasceu desde o começo dele (o pedido que o abriu). */
const terminouSemEntrega = (turno, entrega) => Boolean(turno) && ehLeitura(turno.modo) && !(entrega?.criadaEm >= turno.fim - turno.duracaoMs);

/** Status de sessão ligada que não conta para o estado: ela já acabou. */
const ACABOU = new Set(['ended', 'error']);

/**
 * O estado de uma demanda pelo id (spec 3.7 do PR 4): junta as sessões do motor (do banco) e as de fora ligadas,
 * cada uma com `statusAtual(id)` (o pedido aberto conta como esperando). Ligada que o store esqueceu, encerrada ou com
 * erro entra como encerrada e não conta. Devolve null para demanda que não existe.
 * @param {{ banco: object, statusAtual: (sessaoId: string) => string | undefined }} deps
 */
export function criarEstadoDe({ banco, statusAtual }) {
  return (demandaId) => {
    const demanda = demandaId ? banco.demanda(demandaId) : null;
    if (!demanda) return null;
    const doMotor = banco.sessoesDaDemanda(demandaId).map((sessao) => ({ ...sessao, status: statusAtual(sessao.id), ultimoTurno: banco.ultimoTurno(sessao.id) }));
    const ligadas = banco.ligacoesDaDemanda(demandaId).map(({ sessaoId }) => {
      const status = statusAtual(sessaoId);
      return { id: sessaoId, status, encerradaEm: !status || ACABOU.has(status) ? 1 : null };
    });
    return estadoDaDemanda({ demanda, sessoes: [...doMotor, ...ligadas], entregas: [banco.ultimaEntrega(demandaId)].filter(Boolean) });
  };
}

/**
 * O registro da demanda nova (o modo é da sessão; a demanda tem título, projeto, o cadastrado, de quem chama, e a Spec).
 * `ficha`: a Demanda é a Análise da Ficha do projeto ('projeto', #248) ou a do Cliente ('cliente', #249, com o `cliente`).
 */
export function novaDemanda({ titulo, pasta, projeto, spec = null, ficha = null, cliente = null }, { agora = Date.now(), id = randomUUID() } = {}) {
  return { id, titulo, pasta, projeto, criadaEm: agora, spec, ...(ficha && { ficha }), ...(cliente && { cliente }) };
}
