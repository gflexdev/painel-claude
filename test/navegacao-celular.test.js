import { test } from 'node:test';
import assert from 'node:assert/strict';
import { visaoInicial, visaoNoCelular } from '../public/navegacao.js';

test('no celular o painel abre na Agora, seja qual for a visão guardada; na tela larga abre a guardada', () => {
  assert.equal(visaoInicial({ guardada: 'quadros', celular: true }), 'agora');
  assert.equal(visaoInicial({ guardada: 'mapa', celular: true }), 'agora');
  assert.equal(visaoInicial({ guardada: null, celular: true }), 'agora');
  assert.equal(visaoInicial({ guardada: 'mapa', celular: false }), 'mapa');
  assert.equal(visaoInicial({ guardada: 'grade', celular: false }), 'agora');
  assert.equal(visaoInicial({ guardada: null, celular: false }), 'quadros');
});

test('a tela estreita vira celular: a visão aberta fica se cabe nele; os Quadros dão lugar à Agora', () => {
  assert.equal(visaoNoCelular('agora'), 'agora');
  assert.equal(visaoNoCelular('mapa'), 'mapa');
  assert.equal(visaoNoCelular('familias'), 'familias');
  assert.equal(visaoNoCelular('projetos'), 'projetos');
  assert.equal(visaoNoCelular('quadros'), 'agora');
  assert.equal(visaoNoCelular('mesa'), 'mesa');
  // O que não é visão nunca vira a visão aberta.
  assert.equal(visaoNoCelular('nova'), 'agora');
  assert.equal(visaoNoCelular('aparelho'), 'agora');
});
