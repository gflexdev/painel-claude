// O Clawd de estrelas (ADR 0005): o personagem de toda Sessão no painel web. O corpo é poeira de estrelas na cor
// da Situação: o desenho em 50% da cor, um padrão de pontos brancos por cima e brilho em volta. Os olhos são
// furos no corpo (fill-rule evenodd). A cor e a pose vêm do módulo de aparência (aparencia.js).
import { pintarSituacao } from './format.js';
import { movimentoReduzido } from './movimento.js';

/**
 * As peças, em retângulos [x, y, largura, altura] na grade do canvas (22 × 15 células; a tela vai de -1 a 23
 * na horizontal e de -1 a 17 na vertical, para o brilho e os pulos caberem). Pernas "a" são as de fora e "b" as
 * de dentro: andando, uma dupla sobe enquanto a outra desce.
 */
export const PECAS = Object.freeze({
  corpo: [[3, 2, 16, 9]],
  'braco-e': [[0, 5, 3, 3]],
  'braco-d': [[19, 5, 3, 3]],
  'pernas-a': [[4, 11, 2, 4], [16, 11, 2, 4]],
  'pernas-b': [[7, 11, 2, 4], [13, 11, 2, 4]],
});

/** Os furos dos olhos de cada cara: abertos (o padrão), fechados (dorme), felizes (^ ^, comemora) e x (erro). */
export const OLHOS = Object.freeze({
  abertos: [[6, 4, 2, 2], [14, 4, 2, 2]],
  fechados: [[6, 5, 2, 1], [14, 5, 2, 1]],
  felizes: [[5, 5, 1, 1], [6, 4, 2, 1], [8, 5, 1, 1], [13, 5, 1, 1], [14, 4, 2, 1], [16, 5, 1, 1]],
  x: [
    [5, 4, 1, 1], [7, 4, 1, 1], [6, 5, 1, 1], [5, 6, 1, 1], [7, 6, 1, 1],
    [14, 4, 1, 1], [16, 4, 1, 1], [15, 5, 1, 1], [14, 6, 1, 1], [16, 6, 1, 1],
  ],
});

const retangulo = ([x, y, w, h]) => `M${x} ${y}h${w}v${h}H${x}z`;

/** O `d` de uma peça. */
export const caminhoDe = (rects) => rects.map(retangulo).join('');

/**
 * O `d` do corpo com os olhos furados (evenodd), deslocados para onde o Clawd olha.
 * @param {keyof OLHOS} olhos a cara
 * @param {{ lx: number, ly: number }} [olhar] -1, 0 ou 1 em cada eixo
 */
export function corpoComOlhos(olhos, { lx = 0, ly = 0 } = {}) {
  const furos = OLHOS[olhos].map(([x, y, w, h]) => [x + lx, y + ly, w, h]);
  return caminhoDe([...PECAS.corpo, ...furos]);
}

/** A tela do SVG (a mesma do canvas) e o meio do corpo, para onde os olhos "apontam" a conta. */
export const TELA = Object.freeze({ x: -1, y: -1, width: 24, height: 18 });
const MEIO = Object.freeze({ x: 11, y: 6.5 });
/** Até onde (px da tela) ele presta atenção no ponteiro. */
const RAIO_DE_ATENCAO = 320;

/**
 * Para onde os olhos olham: -1, 0 ou 1 em cada eixo (uma célula inteira, para não borrar).
 * @param {{ left: number, top: number, width: number, height: number }} caixa onde o Clawd está na tela
 * @param {{ x: number, y: number } | null} ponteiro o ponteiro, ou null quando saiu da janela
 */
export function olharPara(caixa, ponteiro) {
  if (!ponteiro || !caixa.width || !caixa.height) return { lx: 0, ly: 0 };
  const cx = caixa.left + (caixa.width * (MEIO.x - TELA.x)) / TELA.width;
  const cy = caixa.top + (caixa.height * (MEIO.y - TELA.y)) / TELA.height;
  const dx = ponteiro.x - cx;
  const dy = ponteiro.y - cy;
  if (Math.hypot(dx, dy) > RAIO_DE_ATENCAO) return { lx: 0, ly: 0 };
  const eixo = (delta, zonaMorta) => (Math.abs(delta) <= zonaMorta ? 0 : Math.sign(delta));
  return { lx: eixo(dx, caixa.width * 0.15), ly: eixo(dy, caixa.height * 0.25) };
}

/** Desenho de pixel ('#') → retângulos de uma célula, a partir de [x, y]. */
export function retangulosDoDesenho(linhas, [x0, y0]) {
  return linhas.flatMap((linha, y) => [...linha].flatMap((ch, x) => (ch === '#' ? [[x0 + x, y0 + y, 1, 1]] : [])));
}

/** Efeitos em volta do Clawd, em desenho de pixel, com onde começam. */
export const EFEITOS = Object.freeze({
  'z-1': { em: [19, -2], desenho: ['###', '.#.', '###'] },
  'z-2': { em: [22, -5], desenho: ['##', '##'] },
  'brilho-e': { em: [-1, -1], desenho: ['.#.', '###', '.#.'] },
  'brilho-d': { em: [20, -2], desenho: ['.#.', '###', '.#.'] },
  coracao: { em: [9, -5], desenho: ['##.##', '#####', '.###.', '..#..'] },
});

// ---------- desenho no DOM (o resto acima é puro, para os testes) ----------

const SVG_NS = 'http://www.w3.org/2000/svg';
const POEIRA_ID = 'clawd-poeira';
/** Qual cara cada pose mostra; a que não está aqui fica de olhos abertos. */
const CARA_DA_POSE = Object.freeze({ comemora: 'felizes', treme: 'x', dorme: 'fechados', apagada: 'fechados' });
export const caraDaPose = (pose) => CARA_DA_POSE[pose] ?? 'abertos';

function no(doc, tag, attrs = {}) {
  const element = doc.createElementNS(SVG_NS, tag);
  Object.entries(attrs).forEach(([key, value]) => element.setAttribute(key, String(value)));
  return element;
}

/** O padrão de pontos brancos (o mesmo do canvas), uma vez por página. */
function garantirPoeira(doc) {
  if (doc.getElementById(POEIRA_ID)) return;
  const svg = no(doc, 'svg', { width: 0, height: 0, 'aria-hidden': 'true', class: 'clawd-defs' });
  const pattern = no(doc, 'pattern', { id: POEIRA_ID, width: 2.2, height: 2.2, patternUnits: 'userSpaceOnUse' });
  pattern.append(
    no(doc, 'circle', { cx: 0.6, cy: 0.7, r: 0.42, fill: '#ffffff', opacity: 0.9 }),
    no(doc, 'circle', { cx: 1.7, cy: 1.6, r: 0.28, fill: '#ffffff', opacity: 0.6 }),
  );
  const defs = no(doc, 'defs');
  defs.appendChild(pattern);
  svg.appendChild(defs);
  doc.body.appendChild(svg);
}

/** Uma peça: a cor da Situação em 50% e a poeira por cima, com o mesmo contorno. */
function peca(doc, classe, d) {
  const grupo = no(doc, 'g', { class: classe });
  grupo.append(
    no(doc, 'path', { class: 'ce-cor', d, fill: 'currentColor', 'fill-opacity': 0.5, 'fill-rule': 'evenodd' }),
    no(doc, 'path', { class: 'ce-poeira', d, fill: `url(#${POEIRA_ID})`, 'fill-rule': 'evenodd' }),
  );
  return grupo;
}

function efeito(doc, nome) {
  const { em, desenho } = EFEITOS[nome];
  return no(doc, 'path', { class: `ce-fx ce-${nome}`, d: caminhoDe(retangulosDoDesenho(desenho, em)) });
}

/**
 * O Clawd de uma Sessão.
 * @param {{ situacao: string, cor: string, corCorpo?: string, pose: string }} aparencia o que `aparenciaDe(sessao)` devolve
 * @param {Document} [doc]
 */
export function clawdSvg(aparencia, doc = document) {
  garantirPoeira(doc);
  const { x, y, width, height } = TELA;
  const svg = no(doc, 'svg', { viewBox: `${x} ${y} ${width} ${height}`, 'aria-hidden': 'true', class: 'clawd-estrelas' });
  pintarClawd(svg, aparencia);

  const cima = no(doc, 'g', { class: 'ce-cima' });
  cima.append(
    peca(doc, 'ce-braco-e', caminhoDe(PECAS['braco-e'])),
    peca(doc, 'ce-braco-d', caminhoDe(PECAS['braco-d'])),
    ...Object.keys(OLHOS).map((cara) => peca(doc, `ce-corpo ce-olhos-${cara}`, corpoComOlhos(cara))),
  );
  const tudo = no(doc, 'g', { class: 'ce-tudo' });
  tudo.append(peca(doc, 'ce-pernas-a', caminhoDe(PECAS['pernas-a'])), peca(doc, 'ce-pernas-b', caminhoDe(PECAS['pernas-b'])), cima);
  svg.append(tudo, ...Object.keys(EFEITOS).map((nome) => efeito(doc, nome)));
  return svg;
}

/** Troca a Situação de um Clawd já desenhado (cor do corpo e pose), sem redesenhar. */
export function pintarClawd(svg, { situacao, cor, corCorpo = cor, pose }) {
  svg.dataset.situacao = situacao;
  svg.dataset.pose = pose;
  svg.style.color = corCorpo;
}

/**
 * O astro: o Clawd dentro da bolha de vidro, com o anel da Situação em volta (como nos quadros do canvas).
 * @param {{ situacao: string, cor: string, pose: string, anel: string }} aparencia
 * @param {Document} [doc]
 */
export function astroDe(aparencia, doc = document) {
  const astro = doc.createElement('span');
  astro.className = 'astro';
  const anel = doc.createElement('span');
  anel.className = 'astro-anel';
  astro.append(anel, clawdSvg(aparencia, doc));
  pintarAstro(astro, aparencia);
  return astro;
}

/** Troca a Situação de um astro já desenhado: anel, cor e pose do Clawd. */
export function pintarAstro(astro, aparencia) {
  astro.dataset.anel = aparencia.anel;
  astro.toggleAttribute('data-sem-sinal', aparencia.semSinal === true);
  pintarSituacao(astro, aparencia);
  const svg = astro.querySelector('svg.clawd-estrelas');
  if (svg) pintarClawd(svg, aparencia);
}

/** Onde um toque faz o Clawd reagir: no quadro inteiro, não só no desenho. */
const ANFITRIOES_DO_TOQUE = '.tile, .agora-linha, .compacta-linha, .detail-bot, .orb';
const TOQUES = Object.freeze(['pulo', 'giro']);
const TOQUE_MS = 640;

/**
 * Liga as reações (uma vez por página): olhos que seguem o mouse e pulo/pirueta a cada toque.
 * Com "reduzir movimento" ligado no sistema, ele fica quieto.
 */
export function ligarClawd(doc = document) {
  const win = doc.defaultView;
  if (!win || doc.documentElement.dataset.clawdEstrelas) return;
  doc.documentElement.dataset.clawdEstrelas = 'ligado';
  const timers = new WeakMap();
  let ponteiro = null;
  let quadro = 0;

  const olhar = () => {
    quadro = 0;
    doc.querySelectorAll('svg.clawd-estrelas').forEach((svg) => {
      const parado = movimentoReduzido(win) || caraDaPose(svg.dataset.pose) !== 'abertos';
      const alvo = parado ? { lx: 0, ly: 0 } : olharPara(svg.getBoundingClientRect(), ponteiro);
      const chave = `${alvo.lx},${alvo.ly}`;
      if (svg.dataset.olhar === chave) return;
      svg.dataset.olhar = chave;
      const d = corpoComOlhos('abertos', alvo);
      svg.querySelectorAll('.ce-olhos-abertos path').forEach((path) => path.setAttribute('d', d));
    });
  };
  const agendar = () => { if (!quadro) quadro = win.requestAnimationFrame(olhar); };

  doc.addEventListener('pointermove', (event) => {
    if (event.pointerType !== 'mouse') return;
    ponteiro = { x: event.clientX, y: event.clientY };
    agendar();
  }, { passive: true });
  doc.documentElement.addEventListener('pointerleave', () => { ponteiro = null; agendar(); });

  const classesDoToque = ['ce-toque', ...TOQUES.map((tipo) => `ce-toque-${tipo}`)];
  doc.addEventListener('pointerdown', (event) => {
    if (movimentoReduzido(win)) return;
    const svg = event.target.closest?.(ANFITRIOES_DO_TOQUE)?.querySelector('svg.clawd-estrelas');
    if (!svg) return;
    const vezes = Number(svg.dataset.toques ?? 0);
    svg.dataset.toques = String(vezes + 1);
    svg.classList.remove(...classesDoToque);
    svg.getBoundingClientRect(); // recomeça a animação mesmo com toques seguidos
    svg.classList.add('ce-toque', `ce-toque-${TOQUES[vezes % TOQUES.length]}`);
    win.clearTimeout(timers.get(svg));
    timers.set(svg, win.setTimeout(() => svg.classList.remove(...classesDoToque), TOQUE_MS));
  }, { passive: true });
}
