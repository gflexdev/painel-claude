import { test } from 'node:test';
import assert from 'node:assert/strict';
import { contadoresDoTopo } from '../public/contadores.js';

/** Os contadores do topo como texto, do jeito que o dono lê ("3 esperando você"). */
const lidos = (sessoes) => contadoresDoTopo(sessoes).filter((c) => c.visivel).map((c) => `${c.n} ${c.rotulo}`);

const SESSOES = Object.freeze([
  { id: 'a', status: 'waiting' },
  { id: 'b', status: 'working', permission: { id: 'p1' } },
  { id: 'c', status: 'working' },
  { id: 'd', status: 'idle', unseen: true },
  { id: 'e', status: 'idle' },
  { id: 'f', status: 'idle' },
  { id: 'g', status: 'ended' },
]);

test('os contadores batem com a lista de sessões, pela Situação de cada uma', () => {
  // A "b" roda, mas tem um pedido em aberto: conta como esperando você, como a aparência dela.
  assert.deepEqual(lidos(SESSOES), ['2 esperando você', '1 para ver', '1 rodando', '2 paradas']);
});

test('a soma dos contadores é a lista, menos as encerradas', () => {
  const total = contadoresDoTopo(SESSOES).reduce((soma, c) => soma + c.n, 0);
  assert.equal(total, SESSOES.filter((s) => s.status !== 'ended').length);
});

test('sem sessões, os quatro de sempre aparecem zerados; erro só aparece quando tem', () => {
  assert.deepEqual(lidos([]), ['0 esperando você', '0 para ver', '0 rodando', '0 paradas']);
  assert.deepEqual(lidos([{ status: 'error' }, { status: 'error', unseen: true }]),
    ['0 esperando você', '2 com erro', '0 para ver', '0 rodando', '0 paradas']);
});

test('na ordem de urgência, com a cor e a palavra da Situação no singular quando é uma', () => {
  const topo = contadoresDoTopo([{ status: 'idle' }, { status: 'error' }]);
  assert.deepEqual(topo.map((c) => c.situacao), ['esperando', 'erro', 'terminou', 'rodando', 'parada']);
  assert.equal(topo.find((c) => c.situacao === 'parada').rotulo, 'parada');
  assert.equal(topo.find((c) => c.situacao === 'esperando').cor, '#FF6B7A');
  assert.equal(topo.find((c) => c.situacao === 'terminou').corTexto, '#9FC2FF');
});

test('no celular "esperando você" fica só "esperando"; os outros não mudam', () => {
  const curtos = contadoresDoTopo(SESSOES).filter((c) => c.visivel).map((c) => c.rotuloCurto);
  assert.deepEqual(curtos, ['esperando', 'para ver', 'rodando', 'paradas']);
});
