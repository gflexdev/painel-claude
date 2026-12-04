import { test } from 'node:test';
import assert from 'node:assert/strict';
import { VIGIAR_DE_PARTIDA, pedidoDaNovaSessao } from '../public/nova-sessao.js';

test('Nova sessão abre com Vigiar ligado', () => {
  assert.equal(VIGIAR_DE_PARTIDA, true);
});

test('com Vigiar ligado, o pedido leva vigiar: true, pelo mesmo caminho de hoje', () => {
  const pedido = pedidoDaNovaSessao({ prompt: 'Revisa o checkout', nome: '', pasta: '/dev/loja', vigiar: true });
  assert.deepEqual(pedido, { prompt: 'Revisa o checkout', name: '', cwd: '/dev/loja', vigiar: true });
});

test('com Vigiar desligado, o pedido não leva o campo vigiar', () => {
  const pedido = pedidoDaNovaSessao({ prompt: 'Roda os testes', nome: 'Testes', pasta: '/dev/loja', vigiar: false });
  assert.deepEqual(pedido, { prompt: 'Roda os testes', name: 'Testes', cwd: '/dev/loja' });
});

test('a sessão filha vai na pasta da principal (parentId) e também chega vigiada', () => {
  const pedido = pedidoDaNovaSessao({ prompt: 'Escreve os testes', nome: '', pasta: '/dev/loja', pai: 'sessao-1', vigiar: true });
  assert.deepEqual(pedido, { prompt: 'Escreve os testes', name: '', parentId: 'sessao-1', vigiar: true });
});
