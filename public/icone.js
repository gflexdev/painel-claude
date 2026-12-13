// Os ícones de traço do painel (24×24, linha na cor do texto), num só lugar: menu, barra, Mesa e Ajustes.
// Dois traços só: 2 nos ícones de 18 px ou mais, 2.2 nos menores (o traço fino some em tamanho pequeno).
const SVG = 'http://www.w3.org/2000/svg';

/** Um caminho `d` ou uma lista de formas [tag, atributos]. */
export function icone(formas, tamanho = 18) {
  const svg = document.createElementNS(SVG, 'svg');
  Object.entries({ width: tamanho, height: tamanho, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': tamanho >= 18 ? 2 : 2.2,
    'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' }).forEach(([k, v]) => svg.setAttribute(k, String(v)));
  for (const [tag, attrs] of typeof formas === 'string' ? [['path', { d: formas }]] : formas) {
    const forma = document.createElementNS(SVG, tag);
    Object.entries(attrs).forEach(([k, v]) => forma.setAttribute(k, String(v)));
    svg.append(forma);
  }
  return svg;
}

/** O ✕ de fechar e de remover. */
export const FECHAR = 'M6 6l12 12M18 6 6 18';

/** Ícones das visões: o menu e o ⌘K (traço de 2 px em 24×24, como no canvas). */
export const ICONES_DAS_VISOES = Object.freeze({
  quadros: [['rect', { x: 3, y: 4, width: 8, height: 7, rx: 2 }], ['rect', { x: 13, y: 4, width: 8, height: 7, rx: 2 }],
    ['rect', { x: 3, y: 13, width: 8, height: 7, rx: 2 }], ['rect', { x: 13, y: 13, width: 8, height: 7, rx: 2 }]],
  agora: [['path', { d: 'M4 6h16M4 12h16M4 18h16' }]],
  mapa: [['circle', { cx: 12, cy: 12, r: 3 }], ['ellipse', { cx: 12, cy: 12, rx: 10, ry: 5 }]],
  familias: [['circle', { cx: 5, cy: 12, r: 2.5 }], ['circle', { cx: 19, cy: 6, r: 2.5 }], ['circle', { cx: 19, cy: 18, r: 2.5 }],
    ['path', { d: 'M7.5 12h4l5-5M11.5 12l5 5' }]],
  projetos: [['path', { d: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z' }]],
  mesa: [['rect', { x: 2, y: 6, width: 5, height: 12, rx: 1.5 }], ['rect', { x: 9.5, y: 6, width: 5, height: 12, rx: 1.5 }],
    ['rect', { x: 17, y: 6, width: 5, height: 12, rx: 1.5 }]],
  // Auditoria: o escudo com o visto.
  auditoria: [['path', { d: 'M12 3l8 3v6c0 4.5-3.4 8.2-8 9-4.6-.8-8-4.5-8-9V6z' }], ['path', { d: 'm9 12 2 2 4-4' }]],
});
