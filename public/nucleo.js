// O núcleo do Mapa: o Clawd feito de poeira de estrelas, um ponto por grão, nas cores das Sessões, com um halo de
// poeira em volta. Aqui fica só a conta, pura (sem DOM): onde cada ponto fica, de que cor e como cintila.
// Quem desenha num canvas 2D é nucleo-view.js.
import { ORDEM_DE_URGENCIA, SITUACOES, situacaoDe } from './aparencia.js';
import { OLHOS, PECAS } from './clawd-estrelas.js';

/** Teto de pontos do núcleo: o canvas precisa ficar leve no celular com muitas sessões. */
export const MAX_PONTOS = 600;
/** Lado de uma célula do Clawd (22 × 15 células), em px do mapa: 242 × 165 px, como no quadro Web-Mapa. */
export const CELULA_DO_NUCLEO = 11;
const CELULA = CELULA_DO_NUCLEO;
/** Grãos de poeira em cada célula do corpo. */
const GRAOS_POR_CELULA = 2;
/** Halo: pontos soltos num anel em volta do Clawd, entre estes raios (px do mapa); achatado na vertical. */
const HALO = Object.freeze({ pontos: 60, de: 120, ate: 175, achatado: 0.9 });
/** Laranja da marca (--cb-marca): um quarto da poeira do Clawd; o resto vem das Sessões. */
export const COR_MARCA = '#F0844C';
const PARTE_DA_MARCA = 0.25;
/** A poeira solta do halo (--cb-tinta-suave). */
export const COR_POEIRA = '#C8C6E4';
/** O meio do Clawd na grade (22 × 15), que fica no centro do mapa. */
const MEIO = Object.freeze({ x: 11, y: 7.5 });

/** Gerador pseudoaleatório (Park-Miller): o mesmo núcleo (e o mesmo céu) a cada desenho, sem pontos pulando de lugar. */
export function sorteio(semente) {
  let estado = semente % 2147483647 || 1;
  return () => {
    estado = (estado * 16807) % 2147483647;
    return (estado - 1) / 2147483646;
  };
}

const furo = (x, y) => OLHOS.abertos.some(([ox, oy, w, h]) => x >= ox && x < ox + w && y >= oy && y < oy + h);
/** As células do corpo do Clawd (com braços e pernas), sem os olhos. */
const CELULAS = Object.freeze(Object.values(PECAS).flat().flatMap(([rx, ry, rw, rh]) => {
  const celulas = [];
  for (let x = rx; x < rx + rw; x += 1) for (let y = ry; y < ry + rh; y += 1) if (!furo(x, y)) celulas.push([x, y]);
  return celulas;
}));

/**
 * Faixas de cor da poeira do Clawd: [até, cor], em ordem, de 0 a 1. Um quarto é da marca; o resto se divide entre
 * as Situações na proporção das Sessões (o corpo do Clawd de cada uma), da mais urgente para a menos.
 */
function faixasDeCor(sessoes) {
  if (!sessoes.length) return [[1, COR_MARCA]];
  const conta = new Map();
  sessoes.forEach((sessao) => { const sit = situacaoDe(sessao); conta.set(sit, (conta.get(sit) ?? 0) + 1); });
  const faixas = [[PARTE_DA_MARCA, COR_MARCA]];
  let ate = PARTE_DA_MARCA;
  ORDEM_DE_URGENCIA.filter((sit) => conta.has(sit)).forEach((sit) => {
    ate += ((1 - PARTE_DA_MARCA) * conta.get(sit)) / sessoes.length;
    faixas.push([ate, SITUACOES[sit].corCorpo]);
  });
  return faixas;
}
const corNaFaixa = (faixas, u) => (faixas.find(([ate]) => u < ate) ?? faixas[faixas.length - 1])[1];

/**
 * Os pontos do núcleo, em px do mapa com o centro em (0, 0). Cada ponto: `x`, `y`, raio `r` (grãos de 2 a 3 px de
 * diâmetro no Clawd, de 1 a 2 no halo), `cor`, e o cintilar (`fase` de 0 a 1 e `periodo` em ms).
 * @param {object[]} sessoes as Sessões que o Mapa mostra
 * @param {{ semente?: number }} [opcoes]
 */
export function pontosDoNucleo(sessoes, { semente = 11 } = {}) {
  const sorte = sorteio(semente);
  const faixas = faixasDeCor(sessoes);
  const pontos = [];
  CELULAS.forEach(([cx, cy]) => {
    for (let k = 0; k < GRAOS_POR_CELULA; k += 1) {
      pontos.push({
        x: (cx + sorte() - MEIO.x) * CELULA,
        y: (cy + sorte() - MEIO.y) * CELULA,
        r: sorte() < 0.3 ? 1.5 : 1,
        cor: corNaFaixa(faixas, sorte()),
        fase: sorte(),
        periodo: 2200 + sorte() * 2400,
      });
    }
  });
  for (let i = 0; i < HALO.pontos; i += 1) {
    const angulo = sorte() * Math.PI * 2;
    const raio = HALO.de + sorte() * (HALO.ate - HALO.de);
    pontos.push({
      x: Math.cos(angulo) * raio,
      y: Math.sin(angulo) * raio * HALO.achatado,
      r: sorte() < 0.3 ? 1 : 0.5,
      cor: COR_POEIRA,
      fase: sorte(),
      periodo: 3000 + sorte() * 3000,
    });
  }
  return pontos.slice(0, MAX_PONTOS);
}

/** Cintilar de um ponto no instante `t` (ms): de 25% a 100% de brilho e de volta, uma vez por período. */
export function brilhoDoPonto({ fase, periodo }, t) {
  const volta = t / periodo + fase;
  return 0.25 + 0.75 * (0.5 - 0.5 * Math.cos(2 * Math.PI * volta));
}

/**
 * O núcleo só anima quando dá para ver: o Mapa na tela, a aba à vista e sem pedido de menos movimento.
 * Fora disso fica num quadro parado (ou nem é desenhado).
 */
export const deveAnimar = ({ naTela, abaEscondida, movimentoReduzido }) => Boolean(naTela && !abaEscondida && !movimentoReduzido);

/** A legenda embaixo do núcleo: quantas Sessões e quantas esperam você. */
export function resumoDoNucleo(sessoes) {
  if (!sessoes.length) return 'Nenhuma sessão';
  const total = `${sessoes.length} ${sessoes.length === 1 ? 'sessão' : 'sessões'}`;
  const esperando = sessoes.filter((sessao) => situacaoDe(sessao) === 'esperando').length;
  if (!esperando) return total;
  return `${total}, ${esperando} ${esperando === 1 ? 'espera' : 'esperam'} você`;
}
