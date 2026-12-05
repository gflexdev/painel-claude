import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';
import { clawdNoPonto, pixelDoIconeDoAviso } from '../scripts/icones-aviso.js';
import { pixelDoBadge, renderBadge } from '../scripts/gerar-icones.js';
import { corDoFundo } from '../scripts/raster.js';
import { ARQUIVOS, BADGE_DO_AVISO, SITUACOES } from '../public/aparencia.js';

const PUBLIC = join(import.meta.dirname, '..', 'public');
const SIZE = 192;
const PASSO = 2;

/** Os pontos (de PASSO em PASSO) de um ícone de lado `size` em que `teste` é verdadeiro. */
function pontos(size, teste) {
  const achados = [];
  for (let y = 0; y < size; y += PASSO) {
    for (let x = 0; x < size; x += PASSO) if (teste(x + 0.5, y + 0.5)) achados.push({ x: x + 0.5, y: y + 0.5 });
  }
  return achados;
}

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const distancia = (a, b) => Math.hypot(...a.map((c, i) => c - b[i]));
const media = (cores) => cores.reduce((soma, cor) => soma.map((c, i) => c + cor[i] / cores.length), [0, 0, 0]);

/** Abre um PNG sem filtro (o que o gerador escreve): lado, canais e os pixels. */
function abrirPng(buffer) {
  const lado = buffer.readUInt32BE(16);
  const tipo = buffer[25];
  let at = 8;
  const idat = [];
  while (at < buffer.length) {
    const tamanho = buffer.readUInt32BE(at);
    if (buffer.subarray(at + 4, at + 8).toString('ascii') === 'IDAT') idat.push(buffer.subarray(at + 8, at + 8 + tamanho));
    at += tamanho + 12;
  }
  const canais = tipo === 6 ? 4 : 3;
  const raw = inflateSync(Buffer.concat(idat));
  const pixel = (x, y) => [...raw.subarray(y * (lado * canais + 1) + 1 + x * canais, y * (lado * canais + 1) + 1 + (x + 1) * canais)];
  return { lado, tipo, pixel };
}

test('o ícone de cada Aviso mostra o Clawd na cor da Situação dele', () => {
  const cores = Object.fromEntries(Object.entries(SITUACOES).map(([s, { corCorpo }]) => [s, hex(corCorpo)]));
  Object.keys(SITUACOES).forEach((situacao) => {
    const corpo = pontos(SIZE, (x, y) => clawdNoPonto(x, y, SIZE, situacao) === 'peca');
    const cor = media(corpo.map(({ x, y }) => pixelDoIconeDoAviso(x, y, SIZE, situacao)));
    const maisPerto = Object.keys(cores).sort((a, b) => distancia(cor, cores[a]) - distancia(cor, cores[b]))[0];
    assert.equal(maisPerto, situacao);
  });
});

test('o Clawd fica no centro do ícone e dentro do círculo que o Android não recorta, sem ficar miúdo', () => {
  Object.keys(SITUACOES).forEach((situacao) => {
    const corpo = pontos(SIZE, (x, y) => clawdNoPonto(x, y, SIZE, situacao) === 'peca');
    const longe = Math.max(...corpo.map(({ x, y }) => Math.hypot(x - SIZE / 2, y - SIZE / 2)));
    assert.ok(longe < SIZE * 0.42, `${situacao}: o Clawd chega a ${longe.toFixed(0)}px do centro`);
    assert.ok(longe > SIZE * 0.3, `${situacao}: o Clawd ficou pequeno (${longe.toFixed(0)}px)`);
    const xs = corpo.map((p) => p.x);
    assert.ok(Math.abs(Math.min(...xs) - (SIZE - Math.max(...xs))) <= PASSO * 2, `${situacao}: fora do centro`);
  });
});

test('a pose aparece no ícone: cada Situação tem um desenho próprio, não só outra cor', () => {
  const forma = (situacao) => pontos(SIZE, (x, y) => clawdNoPonto(x, y, SIZE, situacao) !== null).map((p) => `${p.x},${p.y}`).join(' ');
  const formas = Object.keys(SITUACOES).map(forma);
  assert.equal(new Set(formas).size, formas.length);
});

test('o Clawd é poeira de estrelas: pontos brancos sobre o corpo, e brilho em volta, menos na encerrada', () => {
  const branco = pontos(SIZE, (x, y) => clawdNoPonto(x, y, SIZE, 'rodando') === 'peca'
    && Math.min(...pixelDoIconeDoAviso(x, y, SIZE, 'rodando')) > 230);
  assert.ok(branco.length > 10, 'sem poeira no corpo');
  const fundo = pixelDoIconeDoAviso(2, 2, SIZE, 'rodando');
  // Perto do corpo, fora dele: o brilho puxa para a cor da Situação; na encerrada, fica o fundo.
  const pertoDoCorpo = (situacao) => pontos(SIZE, (x, y) => clawdNoPonto(x, y, SIZE, situacao) === null
    && clawdNoPonto(x + 4, y, SIZE, situacao) === 'peca');
  const brilho = (situacao) => media(pertoDoCorpo(situacao).map(({ x, y }) => pixelDoIconeDoAviso(x, y, SIZE, situacao)));
  assert.ok(distancia(brilho('rodando'), hex(SITUACOES.rodando.cor)) < distancia(fundo, hex(SITUACOES.rodando.cor)) - 40);
  pertoDoCorpo('encerrada').forEach(({ x, y }) => {
    assert.ok(distancia(pixelDoIconeDoAviso(x, y, SIZE, 'encerrada'), corDoFundo(x, y, SIZE)) < 1, 'a encerrada não brilha');
  });
});

test('o badge é o CB em branco sobre fundo transparente, no centro', () => {
  const lado = 96;
  const cb = pontos(lado, (x, y) => pixelDoBadge(x, y, lado)[3] > 0);
  assert.ok(cb.length > 50);
  pontos(lado, () => true).forEach(({ x, y }) => assert.deepEqual(pixelDoBadge(x, y, lado).slice(0, 3), [255, 255, 255]));
  [[0.5, 0.5], [95.5, 0.5], [0.5, 95.5], [95.5, 95.5]].forEach(([x, y]) => assert.equal(pixelDoBadge(x, y, lado)[3], 0));
  const xs = cb.map((p) => p.x);
  const ys = cb.map((p) => p.y);
  assert.ok(Math.max(...xs) - Math.min(...xs) > Math.max(...ys) - Math.min(...ys), 'o CB é mais largo que alto');
  assert.ok(Math.max(...xs) - Math.min(...xs) > lado * 0.7, 'o CB ocupa a maior parte do badge');
});

test('o badge sai em PNG com canal alfa', () => {
  const { lado, tipo, pixel } = abrirPng(renderBadge(24));
  assert.equal(lado, 24);
  assert.equal(tipo, 6);
  assert.deepEqual(pixel(0, 0), [255, 255, 255, 0]);
});

test('os PNGs gerados estão no repositório: um Clawd de 192 px por Situação e o badge com alfa', () => {
  Object.keys(SITUACOES).forEach((situacao) => {
    const png = abrirPng(readFileSync(join(PUBLIC, ARQUIVOS[situacao].iconeAviso)));
    assert.equal(png.lado, 192, situacao);
    assert.equal(png.tipo, 2, situacao);
  });
  const badge = abrirPng(readFileSync(join(PUBLIC, BADGE_DO_AVISO)));
  assert.equal(badge.tipo, 6);
  assert.deepEqual(badge.pixel(0, 0), [255, 255, 255, 0]);
});
