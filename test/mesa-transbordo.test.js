// test/mesa-transbordo.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LARGURAS, transbordos } from '../scripts/mesa-transbordo.mjs';

const medida = (o) => ({
  nome: 'span.mesa-caixa-linha', scrollWidth: 100, clientWidth: 100, rolagem: false, reticencias: false, left: 10, right: 110, dentro: null, rolado: false, ...o,
});

test('transbordo: as quatro larguras da spec', () => {
  assert.deepEqual(LARGURAS, [375, 768, 1280, 1600]);
});

test('transbordo: texto cortado sem reticências e conteúdo que sai do elemento acusam; com reticências ou rolagem, não', () => {
  assert.deepEqual(transbordos([medida({ scrollWidth: 130 })], 1280), ['span.mesa-caixa-linha: o conteúdo passa 30 px da largura dele']);
  assert.deepEqual(transbordos([medida({ scrollWidth: 130, reticencias: true })], 1280), []);
  assert.deepEqual(transbordos([medida({ scrollWidth: 1300, rolagem: true })], 1280), [], 'quem rola de lado (o mapa) pode ser mais largo');
  assert.deepEqual(transbordos([medida({ scrollWidth: 101 })], 1280), [], 'um pixel é arredondamento');
  assert.deepEqual(transbordos([medida({ scrollWidth: 140, enfeite: true })], 1280), [], 'o anel do Clawd passa da borda de propósito');
});

test('transbordo: sair da caixa, da linha ou da gaveta que contém, ou da tela, acusa; dentro do mapa que rola, a tela não conta', () => {
  const caixa = { nome: 'div.mesa-caixa', left: 0, right: 100 };
  assert.deepEqual(transbordos([medida({ left: 10, right: 120, dentro: caixa })], 1280), ['span.mesa-caixa-linha: sai 20 px de div.mesa-caixa']);
  assert.deepEqual(transbordos([medida({ left: 2, right: 90, dentro: { ...caixa, left: 10 } })], 1280), ['span.mesa-caixa-linha: sai 8 px de div.mesa-caixa']);
  assert.deepEqual(transbordos([medida({ left: 300, right: 400 })], 375), ['span.mesa-caixa-linha: passa 25 px da tela (375 px)']);
  assert.deepEqual(transbordos([medida({ left: 300, right: 400, rolado: true })], 375), []);
});
