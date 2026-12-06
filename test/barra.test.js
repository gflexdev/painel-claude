import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ITENS_DA_BARRA, itensDaBarra, visaoInicial, visaoNoCelular } from '../public/navegacao.js';

test('a barra de baixo do celular tem Agora, Mapa, Nova demanda, Famílias e Este aparelho, nessa ordem', () => {
  assert.deepEqual(ITENS_DA_BARRA.map((item) => item.nome), ['Agora', 'Mapa', 'Nova demanda', 'Famílias', 'Este aparelho']);
});

test('no celular o painel abre na Agora, seja qual for a visão guardada; na tela larga abre a guardada', () => {
  assert.equal(visaoInicial({ guardada: 'quadros', celular: true }), 'agora');
  assert.equal(visaoInicial({ guardada: 'mapa', celular: true }), 'agora');
  assert.equal(visaoInicial({ guardada: null, celular: true }), 'agora');
  assert.equal(visaoInicial({ guardada: 'mapa', celular: false }), 'mapa');
  assert.equal(visaoInicial({ guardada: 'grade', celular: false }), 'agora');
  assert.equal(visaoInicial({ guardada: null, celular: false }), 'quadros');
});

test('a tela estreita vira celular: a visão aberta fica se está na barra; os Quadros, que não estão, dão lugar à Agora', () => {
  assert.equal(visaoNoCelular('agora'), 'agora');
  assert.equal(visaoNoCelular('mapa'), 'mapa');
  assert.equal(visaoNoCelular('familias'), 'familias');
  assert.equal(visaoNoCelular('quadros'), 'agora');
  // Ações da barra não são visões: nunca viram a visão aberta.
  assert.equal(visaoNoCelular('nova'), 'agora');
  assert.equal(visaoNoCelular('aparelho'), 'agora');
});

test('Nova demanda só fica na barra com o ajuste de abrir sessões ligado; o resto fica sempre', () => {
  const nomes = (features) => itensDaBarra(features).map((item) => item.nome);
  assert.deepEqual(nomes({ launch: true }), ['Agora', 'Mapa', 'Nova demanda', 'Famílias', 'Este aparelho']);
  assert.deepEqual(nomes({ launch: false }), ['Agora', 'Mapa', 'Famílias', 'Este aparelho']);
  assert.deepEqual(nomes({}), ['Agora', 'Mapa', 'Famílias', 'Este aparelho']);
  assert.deepEqual(nomes(undefined), ['Agora', 'Mapa', 'Famílias', 'Este aparelho']);
});
