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
  // Finanças: a carteira.
  financas: [['path', { d: 'M4 7a2 2 0 0 1 2-2h11v4' }], ['path', { d: 'M4 7v10a2 2 0 0 0 2 2h13a1 1 0 0 0 1-1V10a1 1 0 0 0-1-1H6a2 2 0 0 1-2-2z' }],
    ['circle', { cx: 16, cy: 14, r: 1 }]],
});

/** Os Avisos de Finanças pelo tipo (quadro Web-Financas): o triângulo da falta de saldo, o calendário da parcela e as setas da transferência. */
export const ICONES_DOS_AVISOS_DE_FINANCAS = Object.freeze({
  falta_de_saldo: [['path', { d: 'M12 9v4M12 17h.01' }], ['path', { d: 'M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z' }]],
  parcela: [['rect', { x: 3, y: 5, width: 18, height: 16, rx: 2 }], ['path', { d: 'M16 3v4M8 3v4M3 10h18' }]],
  transferencia: [['path', { d: 'M4 8h14l-4-4M20 16H6l4 4' }]],
  conexao: [['path', { d: 'M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7' }], ['path', { d: 'M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7' }]],
});

/** O envio do extrato (quadro Financas-Extrato): a seta que sobe da bandeja, o visto do importado e o arco do enviando. */
export const ICONES_DO_EXTRATO = Object.freeze({
  enviar: [['path', { d: 'M12 15V4M7 9l5-5 5 5' }], ['path', { d: 'M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4' }]],
  visto: [['path', { d: 'M5 12.5l4.5 4.5L19 7.5' }]],
  giro: [['circle', { cx: 12, cy: 12, r: 9, opacity: 0.3 }], ['path', { d: 'M21 12a9 9 0 0 0-9-9' }]],
});
