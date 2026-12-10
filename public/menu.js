// Menu de vidro (quadro "Web · Quadros"): as visões, com a gota clara na visão aberta, que escorre até a nova
// quando o dono troca. Camada fina de DOM sobre navegacao.js, que decide a visão e o teclado.
import { VISOES, visaoPelaTecla } from './navegacao.js';

const SVG = 'http://www.w3.org/2000/svg';

/** Ícones das visões (traço de 2 px em 24×24, como no canvas). */
const ICONES = Object.freeze({
  quadros: [['rect', { x: 3, y: 4, width: 8, height: 7, rx: 2 }], ['rect', { x: 13, y: 4, width: 8, height: 7, rx: 2 }],
    ['rect', { x: 3, y: 13, width: 8, height: 7, rx: 2 }], ['rect', { x: 13, y: 13, width: 8, height: 7, rx: 2 }]],
  agora: [['path', { d: 'M4 6h16M4 12h16M4 18h16' }]],
  mapa: [['circle', { cx: 12, cy: 12, r: 3 }], ['ellipse', { cx: 12, cy: 12, rx: 10, ry: 5 }]],
  familias: [['circle', { cx: 5, cy: 12, r: 2.5 }], ['circle', { cx: 19, cy: 6, r: 2.5 }], ['circle', { cx: 19, cy: 18, r: 2.5 }],
    ['path', { d: 'M7.5 12h4l5-5M11.5 12l5 5' }]],
  projetos: [['path', { d: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z' }]],
  mesa: [['rect', { x: 2, y: 6, width: 5, height: 12, rx: 1.5 }], ['rect', { x: 9.5, y: 6, width: 5, height: 12, rx: 1.5 }],
    ['rect', { x: 17, y: 6, width: 5, height: 12, rx: 1.5 }]],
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
  let atual = inicial;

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
    // A pílula de contagem (a Mesa: "sua vez"), escondida em zero; contar() a acende.
    const conta = document.createElement('span');
    conta.className = 'menu-item-conta';
    conta.hidden = true;
    botao.append(icone(visao.icone), nome, conta);
    const item = document.createElement('li');
    item.append(botao);
    lista.append(item);
    return [visao.id, botao];
  }));

  /**
   * Leva a gota (e a cor escura do texto) à visão aberta. Ela não segue o ponteiro: passar o mouse só clareia o
   * fundo do item (casca.css), e o foco do teclado aparece pelo contorno.
   */
  function pintarGota() {
    const alvo = botoes.get(atual);
    botoes.forEach((botao) => botao.toggleAttribute('data-gota', botao === alvo));
    if (!alvo) return;
    // As medidas vão para o pai posicionado, que a gota e o rastro leem.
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
    // A visão já aberta também chama: na página de um projeto, "Projetos" volta à lista.
    if (!botao) return;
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
  // O menu muda de forma (trilho, deitado no celular): a gota mede o item de novo.
  new ResizeObserver(pintarGota).observe(lista);

  marcar(atual);
  // A gota nasce no lugar; só depois de posta ela escorre (sem isso ela entraria deslizando do canto).
  requestAnimationFrame(() => liquido.parentElement.toggleAttribute('data-pronta', true));
  /** A pílula vermelha ao lado de uma visão (a Mesa: rascunhos esperando o seu OK); some em zero. */
  function contar(id, n) {
    const botao = botoes.get(id);
    const conta = botao?.querySelector('.menu-item-conta');
    if (!conta) return;
    conta.hidden = !(n > 0);
    conta.textContent = n > 0 ? String(n) : '';
    conta.title = `${n} sua vez`;
  }

  return { atual: () => atual, marcar, contar };
}
