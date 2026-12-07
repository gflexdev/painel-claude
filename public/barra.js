// Barra de baixo do celular (quadro "Celular, lista"): Agora, Mapa, Nova demanda, Famílias e Este aparelho.
// Camada fina de DOM sobre navegacao.js, que diz os itens e quais aparecem. No celular ela substitui o menu de vidro.
import { ITENS_DA_BARRA, itensDaBarra } from './navegacao.js';

const SVG = 'http://www.w3.org/2000/svg';

/** Ícones da barra (traço em 24×24, como no canvas). */
const ICONES = Object.freeze({
  agora: [['path', { d: 'M4 6h16M4 12h16M4 18h10' }]],
  mapa: [['circle', { cx: 12, cy: 12, r: 3 }], ['ellipse', { cx: 12, cy: 12, rx: 10, ry: 5 }]],
  nova: [['path', { d: 'M12 5v14M5 12h14' }]],
  familias: [['circle', { cx: 5, cy: 12, r: 2.5 }], ['circle', { cx: 19, cy: 6, r: 2.5 }], ['circle', { cx: 19, cy: 18, r: 2.5 }],
    ['path', { d: 'M7.5 12h4l5-5M11.5 12l5 5' }]],
  aparelho: [['circle', { cx: 12, cy: 12, r: 3 }],
    ['path', { d: 'M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1' }]],
});

function icone(nome) {
  const svg = document.createElementNS(SVG, 'svg');
  const traco = nome === 'nova' ? 2.6 : 2;
  const lado = nome === 'nova' ? 20 : 19;
  Object.entries({ width: lado, height: lado, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': traco, 'aria-hidden': 'true' })
    .forEach(([k, v]) => svg.setAttribute(k, String(v)));
  ICONES[nome].forEach(([tag, attrs]) => {
    const forma = document.createElementNS(SVG, tag);
    Object.entries(attrs).forEach(([k, v]) => forma.setAttribute(k, String(v)));
    svg.append(forma);
  });
  return svg;
}

/** Um botão da barra: a visão (ícone na pílula e nome embaixo) ou a ação (Nova demanda só com o +). */
function botaoDoItem(item) {
  const botao = document.createElement('button');
  botao.type = 'button';
  botao.className = 'barra-item';
  botao.dataset.item = item.id;
  if (item.id === 'nova') {
    botao.classList.add('barra-nova');
    botao.setAttribute('aria-label', item.nome);
    botao.title = item.nome;
    botao.append(icone(item.id));
    return botao;
  }
  if (item.tipo === 'acao') botao.setAttribute('aria-haspopup', 'dialog');
  const pilula = document.createElement('span');
  pilula.className = 'barra-pilula';
  pilula.append(icone(item.id));
  const nome = document.createElement('span');
  nome.className = 'barra-nome';
  nome.textContent = item.nome;
  botao.append(pilula, nome);
  return botao;
}

/**
 * @param {{ raiz: HTMLElement, inicial: string, aoEscolher: (visao: string) => void, aoNova: () => void,
 *   aoAparelho: () => void }} opcoes
 *   raiz: o <nav> da barra; aoEscolher recebe o id da visão (o de VISOES).
 */
export function createBarra({ raiz, inicial, aoEscolher, aoNova, aoAparelho }) {
  const lista = document.createElement('ul');
  lista.className = 'barra-lista';
  const botoes = new Map(ITENS_DA_BARRA.map((item) => {
    const li = document.createElement('li');
    li.append(botaoDoItem(item));
    lista.append(li);
    return [item.id, li];
  }));
  raiz.append(lista);
  const ACOES = { nova: aoNova, aparelho: aoAparelho };

  /** Marca a visão aberta (as ações nunca ficam marcadas). */
  function marcar(id) {
    botoes.forEach((li, item) => {
      const botao = li.firstChild;
      if (item === id) botao.setAttribute('aria-current', 'page');
      else botao.removeAttribute('aria-current');
    });
  }

  lista.addEventListener('click', (event) => {
    const botao = event.target.closest('.barra-item');
    if (!botao) return;
    const item = ITENS_DA_BARRA.find((i) => i.id === botao.dataset.item);
    if (item.tipo === 'acao') {
      ACOES[item.id]();
      return;
    }
    if (botao.getAttribute('aria-current') === 'page') return;
    marcar(item.id);
    aoEscolher(item.id);
  });

  marcar(inicial);
  return {
    marcar,
    /** Novo snapshot: Nova demanda aparece só com o ajuste de abrir ligado (navegacao.js#itensDaBarra). */
    atualizar(features) {
      const visiveis = new Set(itensDaBarra(features).map((item) => item.id));
      botoes.forEach((li, item) => { li.hidden = !visiveis.has(item); });
    },
  };
}
