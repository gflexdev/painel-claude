import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ITENS_DA_BARRA, itensDaBarra, visaoInicial, visaoNoCelular } from '../public/navegacao.js';

test('a barra de baixo do celular tem seis itens com rótulos curtos; Nova e Aparelho dizem o nome inteiro no leitor de tela', () => {
  assert.deepEqual(ITENS_DA_BARRA.map((item) => item.nome), ['Agora', 'Mapa', 'Nova', 'Famílias', 'Projetos', 'Aparelho']);
  assert.deepEqual(ITENS_DA_BARRA.filter((item) => item.titulo).map((item) => item.titulo), ['Nova demanda', 'Este aparelho']);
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
  assert.equal(visaoNoCelular('projetos'), 'projetos');
  assert.equal(visaoNoCelular('quadros'), 'agora');
  // A Mesa não está na barra (abre pelo Aviso e pelo endereço #/mesa), mas cabe no celular: fica aberta.
  assert.equal(visaoNoCelular('mesa'), 'mesa');
  // Ações da barra não são visões: nunca viram a visão aberta.
  assert.equal(visaoNoCelular('nova'), 'agora');
  assert.equal(visaoNoCelular('aparelho'), 'agora');
});

test('Nova demanda só fica na barra com o ajuste de abrir sessões ligado; o resto fica sempre', () => {
  const nomes = (features) => itensDaBarra(features).map((item) => item.nome);
  assert.deepEqual(nomes({ launch: true }), ['Agora', 'Mapa', 'Nova', 'Famílias', 'Projetos', 'Aparelho']);
  assert.deepEqual(nomes({ launch: false }), ['Agora', 'Mapa', 'Famílias', 'Projetos', 'Aparelho']);
  assert.deepEqual(nomes({}), ['Agora', 'Mapa', 'Famílias', 'Projetos', 'Aparelho']);
  assert.deepEqual(nomes(undefined), ['Agora', 'Mapa', 'Famílias', 'Projetos', 'Aparelho']);
});
