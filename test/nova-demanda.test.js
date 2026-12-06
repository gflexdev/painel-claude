import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MODELOS, MODELO_DE_PARTIDA, VIGIAR_DE_PARTIDA, opcaoDaPasta, pedidoDaNovaDemanda } from '../public/nova-demanda.js';

test('Nova demanda abre com Vigiar ligado e Opus escolhido', () => {
  assert.equal(VIGIAR_DE_PARTIDA, true);
  assert.equal(MODELO_DE_PARTIDA, 'opus');
  assert.deepEqual(MODELOS.map((m) => m.valor), ['opus', 'sonnet', 'haiku']);
  assert.deepEqual(MODELOS.map((m) => m.texto), ['Opus', 'Sonnet', 'Haiku']);
});

test('o pedido leva título, primeiro pedido, modelo e a pasta; vigiar só quando ligado', () => {
  assert.deepEqual(
    pedidoDaNovaDemanda({ titulo: 'Filtro', pedido: 'Investigue', pasta: '/dev/loja', modelo: 'sonnet', vigiar: true }),
    { titulo: 'Filtro', pedido: 'Investigue', modelo: 'sonnet', pasta: '/dev/loja', vigiar: true },
  );
  assert.deepEqual(
    pedidoDaNovaDemanda({ titulo: 'Filtro', pedido: 'Investigue', pasta: '/dev/loja', modelo: 'opus', vigiar: false }),
    { titulo: 'Filtro', pedido: 'Investigue', modelo: 'opus', pasta: '/dev/loja' },
  );
});

test('a demanda filha vai com a mãe (parentId) em vez da pasta', () => {
  assert.deepEqual(
    pedidoDaNovaDemanda({ titulo: 'Testes', pedido: 'Escreva', pasta: '/dev/loja', modelo: 'haiku', pai: 'sessao-1', vigiar: true }),
    { titulo: 'Testes', pedido: 'Escreva', modelo: 'haiku', parentId: 'sessao-1', vigiar: true },
  );
});

test('a pasta aparece pelo nome do projeto, com o caminho curto como ajuda, e o valor continua o caminho inteiro', () => {
  const opcao = opcaoDaPasta({ path: '/Users/gui/dev/loja-web', name: 'loja-web' });
  assert.deepEqual(opcao, { texto: 'loja-web', valor: '/Users/gui/dev/loja-web', ajuda: '~/dev/loja-web' });
});

test('a ajuda encurta a pasta de casa no Linux também, e deixa como está o caminho fora de casa', () => {
  assert.equal(opcaoDaPasta({ path: '/home/gui/api', name: 'api' }).ajuda, '~/api');
  assert.equal(opcaoDaPasta({ path: '/Users/Shared/infra', name: 'infra' }).ajuda, '/Users/Shared/infra');
  assert.equal(opcaoDaPasta({ path: '/opt/sites/blog', name: 'blog' }).ajuda, '/opt/sites/blog');
});
