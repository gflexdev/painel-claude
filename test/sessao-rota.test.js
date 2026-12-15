// test/sessao-rota.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { enderecoDaSessao, sessaoDaRota, vizinhaNaLista } from '../public/sessao-rota.js';
import { chavesDasLinhas, linhasDaConversa, mensagensDoPainel } from '../public/conversa.js';

test('o endereço do Detalhe é #/sessao/<id>, e só ele', () => {
  assert.equal(enderecoDaSessao('abc-1'), '#/sessao/abc-1');
  assert.equal(sessaoDaRota('#/sessao/abc-1'), 'abc-1');
  assert.equal(sessaoDaRota('#sessao=abc-1'), null);
  assert.equal(sessaoDaRota('#/sessao/abc/x'), null);
  assert.equal(sessaoDaRota(''), null);
});

test('J e K andam na lista sem dar a volta; fora dela, J vai à primeira e K à última', () => {
  const ids = ['a', 'b', 'c'];
  assert.equal(vizinhaNaLista(ids, 'b', 1), 'c');
  assert.equal(vizinhaNaLista(ids, 'b', -1), 'a');
  assert.equal(vizinhaNaLista(ids, 'c', 1), null);
  assert.equal(vizinhaNaLista(ids, 'x', 1), 'a');
  assert.equal(vizinhaNaLista(ids, 'x', -1), 'c');
  assert.equal(vizinhaNaLista([], 'x', 1), null);
});

test('a chave da linha não muda quando a conversa cresce, e o Passo novo entra no mesmo grupo', () => {
  const antes = [
    { tipo: 'voce', texto: 'Oi', em: 1 },
    { tipo: 'ferramenta', ferramenta: 'Read: a.js', id: 't1', em: 2 },
  ];
  const depois = [...antes, { tipo: 'ferramenta', ferramenta: 'Read: b.js', id: 't2', em: 3 }, { tipo: 'claude', texto: 'Pronto', em: 4 }];
  const [a, b] = [antes, depois].map((itens) => chavesDasLinhas(linhasDaConversa(itens)));
  assert.deepEqual(b.slice(0, 2), a);
  assert.equal(b.length, 3);
});

test('o mesmo texto na mesma hora ganha chaves diferentes', () => {
  const chaves = chavesDasLinhas([{ tipo: 'nota', texto: 'x', em: 1 }, { tipo: 'nota', texto: 'x', em: 1 }]);
  assert.notEqual(chaves[0], chaves[1]);
});

test('a mensagem do painel que já está na conversa dá a frase ao pedido; a outra fica solta, para o fim', () => {
  const linhas = [{ tipo: 'voce', texto: 'Roda os testes' }];
  const entregue = { text: 'Roda os testes ', status: 'delivered', at: 1 };
  const naFila = { text: 'E o lint', status: 'pending', at: 2 };
  const { meta, soltas } = mensagensDoPainel(linhas, [entregue, naFila]);
  assert.equal(meta.get('Roda os testes'), entregue);
  assert.deepEqual(soltas, [naFila]);
});
