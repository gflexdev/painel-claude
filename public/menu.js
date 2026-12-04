// Menu de vidro (quadro "Web · Quadros"): as visões com a gota que escorre até o item sob o ponteiro.
// Camada fina de DOM sobre navegacao.js, que decide a visão, o teclado e onde a gota fica.
import { VISOES, ondeFicaAGota, visaoPelaTecla } from './navegacao.js';

const SVG = 'http://www.w3.org/2000/svg';

/** Ícones das visões (traço de 2 px em 24×24, como no canvas). */
const ICONES = Object.freeze({
  quadros: [['rect', { x: 3, y: 4, width: 8, height: 7, rx: 2 }], ['rect', { x: 13, y: 4, width: 8, height: 7, rx: 2 }],
    ['rect', { x: 3, y: 13, width: 8, height: 7, rx: 2 }], ['rect', { x: 13, y: 13, width: 8, height: 7, rx: 2 }]],
  agora: [['path', { d: 'M4 6h16M4 12h16M4 18h16' }]],
  mapa: [['circle', { cx: 12, cy: 12, r: 3 }], ['ellipse', { cx: 12, cy: 12, rx: 10, ry: 5 }]],
  familias: [['circle', { cx: 5, cy: 12, r: 2.5 }], ['circle', { cx: 19, cy: 6, r: 2.5 }], ['circle', { cx: 19, cy: 18, r: 2.5 }],
    ['path', { d: 'M7.5 12h4l5-5M11.5 12l5 5' }]],
});

function icone(nome) {
  const svg = document.createElementNS(SVG, 'svg');
  Object.entries({ width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'aria-hidden': 'true' })
    .forEach(([k, v]) => svg.setAttribute(k, String(v)));
  ICONES[nome].forEach(([tag, attrs]) => {
    const forma = document.createElementNS(SVG, tag);
    Object.entries(attrs).forEach(([k, v]) => forma.setAttribute(k, String(v)));
    svg.append(forma);
  });
  return svg;
}

/**
 * @param {{ lista: HTMLElement, liquido: HTMLElement, inicial: string, aoEscolher: (id: string) => void }} opcoes
 *   lista: o <ul> das visões; liquido: a camada da gota (mesmo pai posicionado da lista).
 */
export function createMenu({ lista, liquido, inicial, aoEscolher }) {
  const reduzido = window.matchMedia('(prefers-reduced-motion: reduce)');
  let atual = inicial;
  let apontada = null;
  let focada = null;

  const botoes = new Map(VISOES.map((visao) => {
    const botao = document.createElement('button');
    botao.type = 'button';
    botao.className = 'menu-item';
    botao.dataset.visao = visao.id;
    // Nome sempre no DOM: no menu estreito (trilho) ele some da vista, mas segue como nome acessível e dica.
    const nome = document.createElement('span');
    nome.className = 'menu-item-nome';
    nome.textContent = visao.nome;
    botao.title = visao.nome;
    botao.append(icone(visao.icone), nome);
    const item = document.createElement('li');
    item.append(botao);
    lista.append(item);
    return [visao.id, botao];
  }));

  /** Leva a gota (e a cor escura do texto) ao item que navegacao.js manda. */
  function pintarGota() {
    const alvo = botoes.get(ondeFicaAGota({ atual, apontada, focada, movimentoReduzido: reduzido.matches }));
    botoes.forEach((botao) => botao.toggleAttribute('data-gota', botao === alvo));
    if (!alvo) return;
    // As medidas vão para o pai posicionado, que a gota, o rastro e a espinha leem.
    const caixa = liquido.parentElement.style;
    caixa.setProperty('--gota-x', `${alvo.offsetLeft}px`);
    caixa.setProperty('--gota-y', `${alvo.offsetTop}px`);
    caixa.setProperty('--gota-w', `${alvo.offsetWidth}px`);
    caixa.setProperty('--gota-h', `${alvo.offsetHeight}px`);
  }

  function marcar(id) {
    atual = id;
    botoes.forEach((botao, visao) => {
      const aberta = visao === id;
      if (aberta) botao.setAttribute('aria-current', 'page');
      else botao.removeAttribute('aria-current');
      // Um ponto de parada só no Tab: as setas andam dentro do menu.
      botao.tabIndex = aberta ? 0 : -1;
    });
    pintarGota();
  }

  lista.addEventListener('click', (event) => {
    const botao = event.target.closest('.menu-item');
    if (!botao || botao.dataset.visao === atual) return;
    marcar(botao.dataset.visao);
    aoEscolher(atual);
  });
  lista.addEventListener('keydown', (event) => {
    const botao = event.target.closest('.menu-item');
    const destino = botao && visaoPelaTecla(botao.dataset.visao, event.key);
    if (!destino) return;
    event.preventDefault();
    botoes.get(destino).focus();
  });
  lista.addEventListener('pointerover', (event) => {
    const botao = event.target.closest('.menu-item');
    if (event.pointerType === 'touch' || !botao) return;
    apontada = botao.dataset.visao;
    pintarGota();
  });
  lista.addEventListener('pointerleave', () => { apontada = null; pintarGota(); });
  lista.addEventListener('focusin', (event) => {
    // Só o foco do teclado puxa a gota; o do clique já veio com o ponteiro.
    focada = event.target.matches(':focus-visible') ? event.target.dataset.visao : null;
    pintarGota();
  });
  lista.addEventListener('focusout', () => { focada = null; pintarGota(); });
  // O menu muda de forma (trilho, deitado no celular): a gota mede o item de novo.
  new ResizeObserver(pintarGota).observe(lista);
  reduzido.addEventListener('change', pintarGota);

  marcar(atual);
  // A gota nasce no lugar; só depois de posta ela escorre (sem isso ela entraria deslizando do canto).
  requestAnimationFrame(() => liquido.parentElement.toggleAttribute('data-pronta', true));
  return { atual: () => atual, marcar };
}
