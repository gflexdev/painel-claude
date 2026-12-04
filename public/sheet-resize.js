// Largura do painel lateral do detalhe (tela larga): arrasta a borda esquerda, ou usa as setas com ela em foco;
// dois cliques voltam ao padrão. O aparelho lembra a largura.
import { readPref, writePref } from './prefs.js';

const KEY = 'painel-claude-largura-painel';
/** Como no canvas "Web · Detalhe": largo o bastante para o pedido e a conversa, com a visão ainda ao lado. */
export const DEFAULT_WIDTH = 520;
export const MIN_WIDTH = 360;
/** Sempre sobra pelo menos isto de grade ao lado do painel. */
export const KEEP_FOR_GRID = 320;
const STEP = 40;
/** A margem da casca (--casca-margem em casca.css): à direita do detalhe e entre ele e a visão. */
const CASCA_MARGEM = 20;

const maxWidth = (viewport, ocupado = 0) => Math.max(MIN_WIDTH, viewport - ocupado - KEEP_FOR_GRID);

/**
 * Largura pedida → largura que cabe na tela agora.
 * @param {number} ocupado o que já não é da visão nem do detalhe: o menu da casca e as margens em volta.
 */
export const clampWidth = (width, viewport, ocupado = 0) =>
  Math.round(Math.min(Math.max(width, MIN_WIDTH), maxWidth(viewport, ocupado)));

/** Menu da casca à esquerda da visão, a margem da direita e o respiro entre a visão e o detalhe. */
const ocupadoAoLado = () => {
  const palco = document.querySelector('.palco');
  return palco ? Math.round(palco.getBoundingClientRect().left) + 2 * CASCA_MARGEM : 0;
};

export function setupSheetResize(handle) {
  const saved = Number(readPref(KEY, DEFAULT_WIDTH));
  let width = Number.isFinite(saved) && saved > 0 ? saved : DEFAULT_WIDTH;
  const apply = () => {
    const ocupado = ocupadoAoLado();
    const shown = clampWidth(width, window.innerWidth, ocupado);
    document.documentElement.style.setProperty('--sheet-w', `${shown}px`);
    handle.setAttribute('aria-valuenow', String(shown));
    handle.setAttribute('aria-valuemin', String(MIN_WIDTH));
    handle.setAttribute('aria-valuemax', String(maxWidth(window.innerWidth, ocupado)));
  };
  const set = (next) => { width = clampWidth(next, window.innerWidth, ocupadoAoLado()); apply(); };
  const save = () => writePref(KEY, width);

  handle.addEventListener('pointerdown', (event) => {
    event.preventDefault();
    handle.setPointerCapture(event.pointerId);
    document.body.setAttribute('data-resizing', '');
  });
  handle.addEventListener('pointermove', (event) => {
    // O detalhe tem a margem da casca à direita: a borda dele fica antes do fim da tela.
    if (handle.hasPointerCapture(event.pointerId)) set(window.innerWidth - CASCA_MARGEM - event.clientX);
  });
  const finish = (event) => {
    if (!handle.hasPointerCapture(event.pointerId)) return;
    handle.releasePointerCapture(event.pointerId);
    document.body.removeAttribute('data-resizing');
    save();
  };
  handle.addEventListener('pointerup', finish);
  handle.addEventListener('pointercancel', finish);
  handle.addEventListener('dblclick', () => { set(DEFAULT_WIDTH); save(); });
  handle.addEventListener('keydown', (event) => {
    const delta = { ArrowLeft: STEP, ArrowRight: -STEP }[event.key];
    if (!delta) return;
    event.preventDefault();
    set(clampWidth(width, window.innerWidth, ocupadoAoLado()) + delta);
    save();
  });
  window.addEventListener('resize', apply);
  apply();
}
