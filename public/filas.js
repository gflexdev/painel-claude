// Filas do menu (quadro "Web · Quadros"): Esperando você, Vigiadas, Agendadas e Arquivadas, com quantas Sessões
// cada uma tem. As três primeiras filtram a visão aberta; Arquivadas abre a lista das arquivadas. A Fila ligada vai
// no endereço (?fila=vigiadas) e no chip do topo. Puro, sem DOM: filas-menu.js desenha e o app.js aplica o filtro.
import { situacaoDe } from './aparencia.js';

/**
 * As filas, na ordem do menu.
 * - tipo 'filtro': tocar mostra só as Sessões dela na visão aberta (tocar de novo volta a mostrar todas);
 * - tipo 'lista': tocar abre a janela das arquivadas, sem filtrar.
 * - acesa: o número vem aceso (coral) quando não é zero.
 */
export const FILAS = Object.freeze([
  Object.freeze({ id: 'esperando', nome: 'Esperando você', tipo: 'filtro', acesa: true }),
  Object.freeze({ id: 'vigiadas', nome: 'Vigiadas', tipo: 'filtro', acesa: false }),
  Object.freeze({ id: 'agendadas', nome: 'Agendadas', tipo: 'filtro', acesa: false }),
  Object.freeze({ id: 'arquivadas', nome: 'Arquivadas', tipo: 'lista', acesa: false }),
]);

/** Quem está em cada fila. Arquivada só conta em Arquivadas (some das visões), menos quando espera você. */
const NA_FILA = Object.freeze({
  esperando: (s) => situacaoDe(s) === 'esperando',
  vigiadas: (s) => s.watched === true && !s.archived,
  agendadas: (s) => s.scheduled === true && !s.archived,
  arquivadas: (s) => s.archived === true,
});

/** A Fila que filtra com este id, ou undefined (Arquivadas e valores desconhecidos não filtram). */
const filaQueFiltra = (id) => FILAS.find((f) => f.id === id && f.tipo === 'filtro');

/**
 * Quantas Sessões há em cada fila.
 * @param {object[]} sessoes todas as do snapshot (com as arquivadas)
 * @returns {Record<string, number>}
 */
export function contarFilas(sessoes) {
  return Object.fromEntries(FILAS.map(({ id }) => [id, sessoes.filter(NA_FILA[id]).length]));
}

/**
 * As Sessões que a visão mostra com a fila ligada; sem fila (ou com uma que não filtra), todas.
 * @param {object[]} sessoes as que a visão mostraria
 * @param {string | null} fila
 */
export function naFila(sessoes, fila) {
  const filtro = filaQueFiltra(fila);
  return filtro ? sessoes.filter(NA_FILA[filtro.id]) : sessoes;
}

/**
 * A fila ligada depois de um toque: tocar numa fila liga ela; tocar na que já está ligada desliga; Arquivadas
 * (que só abre a lista) não muda nada.
 * @param {string | null} atual
 * @param {string} tocada
 */
export function filaDepoisDoToque(atual, tocada) {
  const fila = FILAS.find((f) => f.id === tocada);
  if (!fila || fila.tipo !== 'filtro') return atual;
  return atual === tocada ? null : tocada;
}

/** O parâmetro do endereço que guarda a Fila ligada (?fila=vigiadas): recarregar mantém e o link pode ser guardado. */
const PARAMETRO = 'fila';

/**
 * A Fila ligada pelo endereço; valor desconhecido (ou Arquivadas, que não filtra) é sem filtro.
 * @param {string | undefined} search o location.search ("?fila=vigiadas&t=...")
 * @returns {string | null}
 */
export function filaDoEndereco(search) {
  const id = new URLSearchParams(search ?? '').get(PARAMETRO);
  return filaQueFiltra(id)?.id ?? null;
}

/**
 * O search do endereço com a Fila ligada: põe ?fila= (ou tira, sem Fila que filtre) e guarda os outros parâmetros.
 * @param {string | undefined} search o location.search de agora
 * @param {string | null} fila
 * @returns {string} "" ou "?..." (pronto para pathname + search + hash)
 */
export function enderecoComFila(search, fila) {
  const parametros = new URLSearchParams(search ?? '');
  const filtro = filaQueFiltra(fila);
  if (filtro) parametros.set(PARAMETRO, filtro.id);
  else parametros.delete(PARAMETRO);
  const texto = parametros.toString();
  return texto ? `?${texto}` : '';
}

/**
 * O chip do topo com uma Fila ligada (decisão 8 da revisão): diz o que a visão mostra e tocar nele tira a Fila.
 * O ✕ é desenho do chip, fora do texto.
 * @param {string | null} fila
 * @returns {{ texto: string, rotulo: string } | null} null sem Fila que filtre (o chip some)
 */
export function chipDaFila(fila) {
  const filtro = filaQueFiltra(fila);
  if (!filtro) return null;
  const texto = `Só ${filtro.nome.toLowerCase()}`;
  return { texto, rotulo: `${texto}. Tocar mostra todas as sessões` };
}

/** O palco de uma fila vazia (quadro "Textos", Vazios): o que é o lugar e por que está vazio. */
const VAZIOS = Object.freeze({
  esperando: Object.freeze({ titulo: 'Ninguém espera você.', texto: 'Os pedidos aparecem aqui na hora.', acao: null }),
  vigiadas: Object.freeze({
    titulo: 'Nenhuma sessão vigiada.', texto: 'Vigie uma para ser avisado quando ela terminar.', acao: null,
  }),
  agendadas: Object.freeze({
    titulo: 'Nenhuma sessão agendada.', texto: 'As tarefas agendadas do app do Claude aparecem aqui quando rodam.', acao: null,
  }),
});

/** O texto do palco quando a fila ligada está vazia; null sem fila (vale o vazio de sempre). */
export const vazioDaFila = (fila) => VAZIOS[fila] ?? null;
