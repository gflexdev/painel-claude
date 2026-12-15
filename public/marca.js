// Marca do Clawdboard: o CB de poeira, feito em código (quadro "Logo" do canvas).
// É a marca do produto e nunca representa uma Sessão: quem representa a Sessão é sempre o Clawd (clawd-estrelas.js).
// Módulo puro, sem DOM: devolve o SVG em texto, animado (menu) ou parado (aba, favicon, Sobre, ícones do app).
import { SITUACOES } from './aparencia.js';

export const NOME = 'Clawdboard';

/** Grade do CB: C em 4×9 células e B em 5×9, com uma coluna vazia entre eles. */
const C = Object.freeze(['.XXX', 'XX..', 'X...', 'X...', 'X...', 'X...', 'X...', 'XX..', '.XXX']);
const B = Object.freeze(['XXXX.', 'X..XX', 'X...X', 'X..XX', 'XXXX.', 'X..XX', 'X...X', 'X..XX', 'XXXX.']);
const COLUNA_DO_B = 5;
export const CB_LARGURA = 10;
export const CB_ALTURA = 9;

/** O laranja do Clawd domina; coral, âmbar, azul e verde aparecem de leve, como as situações. */
const LARANJA = '#F0844C';
const CORES = Object.freeze([
  LARANJA, LARANJA, LARANJA, LARANJA, LARANJA,
  '#F59A68', SITUACOES.esperando.corTexto, SITUACOES.rodando.cor, SITUACOES.terminou.cor, SITUACOES.parada.cor, '#EDEBFA',
]);
/** Semente do quadro "Só a marca: ícone do app e da aba": o mesmo desenho em toda Tela. */
const SEMENTE = 29;
const LADO_GRANDE = 0.86;
const LADO_PEQUENO = 0.72;
const CHANCE_PEQUENO = 0.25;
const CICLO_CINTILA_S = 2.8;
/** Margem de uma célula em volta da grade, como no canvas. */
const MARGEM = 1;
/** Quadradinhos que se soltam das bordas (em células, a partir do canto da grade). */
const SOLTOS = Object.freeze([[-0.2, 1.2], [10.3, 7.4], [9.6, 8.6], [-0.6, 6.5], [4.4, -0.6], [10.6, 0.4]]);
const LADO_SOLTO = 0.55;

/** Gerador de Park-Miller: sempre a mesma sequência para a mesma semente. */
function sorteio(semente) {
  let s = semente;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

const celulas = () => [
  ...C.flatMap((linha, y) => [...linha].flatMap((ch, x) => (ch === 'X' ? [[x, y]] : []))),
  ...B.flatMap((linha, y) => [...linha].flatMap((ch, x) => (ch === 'X' ? [[COLUNA_DO_B + x, y]] : []))),
];

function desenhar() {
  const rnd = sorteio(SEMENTE);
  const quadrados = celulas().map(([cx, cy]) => {
    const lado = rnd() < CHANCE_PEQUENO ? LADO_PEQUENO : LADO_GRANDE;
    const folga = (1 - lado) / 2;
    return Object.freeze({
      x: cx + folga, y: cy + folga, lado,
      cor: CORES[Math.floor(rnd() * CORES.length)],
      atraso: Number((rnd() * CICLO_CINTILA_S).toFixed(2)),
    });
  });
  const soltos = SOLTOS.map(([x, y], i) => Object.freeze({
    x, y, lado: LADO_SOLTO,
    cor: CORES[(i * 4) % CORES.length],
    dx: (x < CB_LARGURA / 2 ? -1 : 1) * 1.4,
    dy: Number((-(0.6 + rnd())).toFixed(2)),
    atraso: Number((i * 0.7).toFixed(2)),
  }));
  return { quadrados: Object.freeze(quadrados), soltos: Object.freeze(soltos) };
}

const DESENHO = desenhar();

/** Os quadradinhos do CB, em células da grade de 10×9 (os ícones do app são rasterizados a partir deles). */
export const quadradosDoCb = () => DESENHO.quadrados;

const n = (v) => Number(v.toFixed(3));
const raio = (lado) => n(lado * 0.18);

/** Todas as regras presas a .cb-animado: o <style> de um SVG embutido vale para a página toda. */
const ESTILO_ANIMADO = [
  '<style>',
  `.cb-animado .cb-q{animation:cb-cintila ${CICLO_CINTILA_S}s ease-in-out infinite}`,
  '.cb-animado .cb-solto{animation:cb-solta 4s ease-out infinite;transform-box:fill-box}',
  '@keyframes cb-cintila{0%,100%{opacity:.55}50%{opacity:1}}',
  '@keyframes cb-solta{0%{transform:translate(0,0);opacity:.9}100%{transform:translate(var(--dx),var(--dy));opacity:0}}',
  '@media (prefers-reduced-motion: reduce){.cb-animado .cb-q,.cb-animado .cb-solto{animation:none}.cb-animado .cb-solto{opacity:0}}',
  '.cb-animado .cb-q:is([data-quieto] *),.cb-animado .cb-solto:is([data-quieto] *){animation:none}.cb-animado .cb-solto:is([data-quieto] *){opacity:0}',
  '</style>',
].join('');

/**
 * O CB em SVG. `animado`: cada quadradinho cintila e alguns se soltam das bordas (parado com movimento reduzido).
 * `fundo`: cor de um fundo arredondado e quadrado atrás da marca (o favicon usa; no menu e no Sobre o fundo é a
 * página).
 */
export function cbSvg({ animado = false, fundo = null } = {}) {
  const largura = CB_LARGURA + MARGEM * 2;
  // Com fundo, o desenho vira um quadrado (favicon) com a marca centrada na vertical.
  const altura = fundo ? largura : CB_ALTURA + MARGEM * 2;
  const topo = MARGEM + (altura - CB_ALTURA - MARGEM * 2) / 2;
  const quadrados = DESENHO.quadrados.map((q) => {
    const atraso = animado ? ` style="animation-delay:${q.atraso}s"` : '';
    return `<rect class="cb-q" x="${n(q.x + MARGEM)}" y="${n(q.y + topo)}" width="${q.lado}" height="${q.lado}" rx="${raio(q.lado)}" fill="${q.cor}"${atraso}/>`;
  });
  const soltos = animado
    ? DESENHO.soltos.map((s) => `<rect class="cb-solto" x="${n(s.x + MARGEM)}" y="${n(s.y + topo)}" width="${s.lado}" height="${s.lado}" rx="${raio(s.lado)}" fill="${s.cor}" style="--dx:${s.dx}px;--dy:${s.dy}px;animation-delay:${s.atraso}s"/>`)
    : [];
  return [
    `<svg xmlns="http://www.w3.org/2000/svg"${animado ? ' class="cb-animado"' : ''} viewBox="0 0 ${largura} ${altura}" role="img" aria-label="${NOME}" overflow="visible">`,
    animado ? ESTILO_ANIMADO : '',
    fundo ? `<rect width="${largura}" height="${altura}" rx="2.4" fill="${fundo}"/>` : '',
    ...quadrados,
    ...soltos,
    '</svg>',
  ].join('');
}

/**
 * Título da aba: o nome, com as sessões esperando você na frente quando há alguma. Com uma Sessão aberta, o nome dela
 * vem antes (o leitor de tela anuncia o título ao trocar de endereço, e com J e K).
 */
export function tituloDaPagina(esperando, sessao = null) {
  const titulo = sessao ? `${sessao} · ${NOME}` : NOME;
  return esperando > 0 ? `(${esperando}) ${titulo}` : titulo;
}
