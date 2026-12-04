// Ícones dos Avisos: o Clawd de estrelas (public/clawd-estrelas.js) parado na pose e na cor de cada Situação
// (public/aparencia.js), sobre o fundo índigo do app. O mesmo desenho do painel: corpo em 50% da cor, a poeira de
// pontos brancos por cima e o brilho em volta. Usado por scripts/gerar-icones.js.
import { SITUACOES } from '../public/aparencia.js';
import { EFEITOS, OLHOS, PECAS, caraDaPose, retangulosDoDesenho } from '../public/clawd-estrelas.js';
import { corDoFundo, mix, pngDe, rgb } from './raster.js';

/**
 * Células da grade do Clawd no lado do ícone. O Android pode recortar o ícone em círculo: com 32 células o Clawd
 * inteiro (até o braço que acena) cabe em 42% do lado a partir do centro.
 */
const VISTA = 32;
/** O meio do Clawd na grade (22 × 15 células, do alto do corpo ao pé), que vai no meio do ícone. */
const MEIO = Object.freeze({ x: 11, y: 8.5 });
/** Corpo em 50% da cor da Situação, como no painel. */
const OPACIDADE_DO_CORPO = 0.5;
/** Brilho em volta: o drop-shadow do painel, em células. */
const BRILHO = Object.freeze({ forca: 0.6, raio: 1.4 });
/** O padrão de poeira do painel (#clawd-poeira): a cada 2,2 células, dois pontos brancos. */
const POEIRA = Object.freeze({
  passo: 2.2,
  pontos: Object.freeze([{ cx: 0.6, cy: 0.7, r: 0.42, alfa: 0.9 }, { cx: 1.7, cy: 1.6, r: 0.28, alfa: 0.6 }]),
});
const BRANCO = Object.freeze([255, 255, 255]);
const COR_DO_ZZZ = '#9FB6E0';

/**
 * A pose parada de cada Situação: o quadro da animação do painel que melhor a diz. Braços e pernas sobem
 * (negativo) ou descem em células; efeitos em volta; a encerrada fica sem brilho.
 */
const POSES = Object.freeze({
  anda: { pernasA: -1 },
  acena: { bracoD: -3 },
  comemora: { bracoE: -2, bracoD: -2, efeitos: ['brilho-e', 'brilho-d'] },
  treme: { bracoE: 1, bracoD: 1 },
  dorme: { efeitos: ['z-1', 'z-2'] },
  apagada: { semBrilho: true },
});

const desce = (rects, dy = 0) => rects.map(([x, y, w, h]) => [x, y + dy, w, h]);

/** O desenho parado do Clawd de uma Situação, em retângulos da grade. */
function desenhoDe(situacao) {
  const { pose, corCorpo } = SITUACOES[situacao];
  const p = POSES[pose] ?? {};
  const cor = rgb(corCorpo);
  return {
    cor,
    brilho: !p.semBrilho,
    pecas: [
      ...PECAS.corpo,
      ...desce(PECAS['braco-e'], p.bracoE),
      ...desce(PECAS['braco-d'], p.bracoD),
      ...desce(PECAS['pernas-a'], p.pernasA),
      ...PECAS['pernas-b'],
    ],
    furos: OLHOS[caraDaPose(pose)],
    efeitos: (p.efeitos ?? []).map((nome) => ({
      rects: retangulosDoDesenho(EFEITOS[nome].desenho, EFEITOS[nome].em),
      cor: nome.startsWith('z-') ? rgb(COR_DO_ZZZ) : cor,
    })),
  };
}

const DESENHOS = Object.freeze(Object.fromEntries(Object.keys(SITUACOES).map((s) => [s, desenhoDe(s)])));

const contem = ([x, y, w, h], gx, gy) => gx >= x && gx < x + w && gy >= y && gy < y + h;
const distanciaAte = ([x, y, w, h], gx, gy) => Math.hypot(Math.max(x - gx, 0, gx - (x + w)), Math.max(y - gy, 0, gy - (y + h)));

/** O ponto (x, y) do ícone de lado `size`, na grade do Clawd. */
function naGrade(x, y, size) {
  const celula = size / VISTA;
  return { gx: (x - size / 2) / celula + MEIO.x, gy: (y - size / 2) / celula + MEIO.y };
}

/**
 * O que há do Clawd no ponto (x, y): 'efeito' (brilhos, zzz), 'peca' (o corpo, braços e pernas) ou null (fundo,
 * inclusive dentro dos furos dos olhos).
 */
export function clawdNoPonto(x, y, size, situacao) {
  const { gx, gy } = naGrade(x, y, size);
  const desenho = DESENHOS[situacao];
  if (desenho.efeitos.some((efeito) => efeito.rects.some((r) => contem(r, gx, gy)))) return 'efeito';
  if (desenho.furos.some((r) => contem(r, gx, gy))) return null;
  return desenho.pecas.some((r) => contem(r, gx, gy)) ? 'peca' : null;
}

/** Quanto de branco a poeira põe no ponto (gx, gy) da grade. */
function poeiraEm(gx, gy) {
  const px = ((gx % POEIRA.passo) + POEIRA.passo) % POEIRA.passo;
  const py = ((gy % POEIRA.passo) + POEIRA.passo) % POEIRA.passo;
  return POEIRA.pontos.find(({ cx, cy, r }) => Math.hypot(px - cx, py - cy) <= r)?.alfa ?? 0;
}

/** Cor do pixel (x, y) do ícone do Aviso: fundo índigo, brilho, corpo com poeira e os efeitos por cima. */
export function pixelDoIconeDoAviso(x, y, size, situacao) {
  const desenho = DESENHOS[situacao];
  const { gx, gy } = naGrade(x, y, size);
  const onde = clawdNoPonto(x, y, size, situacao);
  if (onde === 'efeito') return desenho.efeitos.find((efeito) => efeito.rects.some((r) => contem(r, gx, gy))).cor;
  let cor = corDoFundo(x, y, size);
  // Os furos dos olhos mostram o céu: com brilho por dentro, a cara some em 192 px.
  if (desenho.furos.some((r) => contem(r, gx, gy))) return cor;
  if (desenho.brilho) {
    const d = Math.min(...desenho.pecas.map((r) => distanciaAte(r, gx, gy)));
    cor = mix(cor, desenho.cor, BRILHO.forca * Math.exp(-((d / BRILHO.raio) ** 2)));
  }
  if (onde !== 'peca') return cor;
  return mix(mix(cor, desenho.cor, OPACIDADE_DO_CORPO), BRANCO, poeiraEm(gx, gy));
}

/** PNG RGB do ícone do Aviso de uma Situação. */
export const renderIconeDoAviso = (situacao, size) => pngDe(size, (x, y) => pixelDoIconeDoAviso(x, y, size, situacao));
