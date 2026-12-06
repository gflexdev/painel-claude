import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lugarDoCartao } from '../public/mapa-pedido.js';

const CARTAO = { width: 250, height: 120 };
const PALCO = { width: 1100, height: 750 };
const caixa = (left, top, width, height) => ({ left, top, right: left + width, bottom: top + height });

test('cartão de pedido: à direita do astro e subindo acima dele, como no quadro Web-Mapa', () => {
  assert.deepEqual(lugarDoCartao({ x: 300, y: 300, raio: 29 }, CARTAO, PALCO), { left: 350, top: 196, cobre: 0 });
});

test('cartão de pedido: não sai do palco (vai para a esquerda na borda e desce no alto)', () => {
  const naBorda = lugarDoCartao({ x: 1000, y: 300, raio: 29 }, CARTAO, PALCO);
  assert.equal(naBorda.left, 1000 - 29 - 21 - 250);
  const noAlto = lugarDoCartao({ x: 300, y: 40, raio: 29 }, CARTAO, PALCO);
  assert.equal(noAlto.top, 12);
});

test('cartão de pedido: fica fora do trilho à esquerda e das pílulas no alto, as folgas do palco', () => {
  const palco = { ...PALCO, esquerda: 108, cima: 72 };
  const lugar = lugarDoCartao({ x: 130, y: 60, raio: 29 }, CARTAO, palco, [caixa(180, 0, 300, 400)]);
  assert.ok(lugar.left >= 108 + 12, `cartão em x ${lugar.left}, sob o trilho`);
  assert.ok(lugar.top >= 72 + 12, `cartão em y ${lugar.top}, sob as pílulas`);
});

test('cartão de pedido: evita cobrir outro círculo ou pílula, e fica no lugar que menos cobre', () => {
  const pilulaADireita = caixa(460, 200, 120, 50);
  const lugar = lugarDoCartao({ x: 400, y: 300, raio: 29 }, CARTAO, PALCO, [pilulaADireita]);
  assert.equal(lugar.cobre, 0);
  assert.equal(lugar.left, 400 - 29 - 21 - 250, 'foi para a esquerda');
  const cercado = [caixa(0, 0, 1100, 260), caixa(0, 300, 1100, 50)];
  const menosPior = lugarDoCartao({ x: 300, y: 300, raio: 29 }, CARTAO, PALCO, cercado);
  assert.deepEqual([menosPior.left, menosPior.top, menosPior.cobre], [300 - 125, 300 + 29 + 52, 0], 'embaixo do nome, que não cobre nada');
  const semSaida = lugarDoCartao({ x: 300, y: 300, raio: 29 }, CARTAO, PALCO, [...cercado, caixa(0, 350, 1100, 400)]);
  assert.deepEqual([semSaida.left, semSaida.top], [350, 196], 'tudo cobre: fica onde cobre menos (o do quadro)');
});
