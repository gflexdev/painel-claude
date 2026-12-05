import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FILAS, contarFilas, filaDepoisDoToque, naFila, vazioDaFila } from '../public/filas.js';

const s = (id, extra = {}) => ({ id, name: id, status: 'working', unseen: false, ...extra });
const SESSOES = [
  s('pede', { status: 'waiting', permission: { id: 'p', kind: 'permission' } }),
  s('vigiada', { watched: true }),
  s('agendada', { scheduled: true }),
  s('arquivada', { archived: true, watched: true }),
  s('arquivada-esperando', { archived: true, status: 'waiting' }),
  s('solta'),
];

test('FILAS: a ordem do menu e o que cada uma faz', () => {
  assert.deepEqual(FILAS.map((f) => [f.nome, f.tipo]), [
    ['Esperando você', 'filtro'], ['Vigiadas', 'filtro'], ['Agendadas', 'filtro'], ['Arquivadas', 'lista'],
  ]);
});

test('contarFilas: quem espera conta mesmo arquivada; vigiada e agendada arquivadas só contam em Arquivadas', () => {
  assert.deepEqual(contarFilas(SESSOES), { esperando: 2, vigiadas: 1, agendadas: 1, arquivadas: 2 });
  assert.deepEqual(contarFilas([]), { esperando: 0, vigiadas: 0, agendadas: 0, arquivadas: 0 });
});

test('naFila: filtra pela fila ligada; sem fila, ou Arquivadas, mostra todas', () => {
  const visiveis = SESSOES.filter((x) => !x.archived || x.status === 'waiting');
  assert.deepEqual(naFila(visiveis, 'esperando').map((x) => x.id), ['pede', 'arquivada-esperando']);
  assert.deepEqual(naFila(visiveis, 'vigiadas').map((x) => x.id), ['vigiada']);
  assert.deepEqual(naFila(visiveis, 'agendadas').map((x) => x.id), ['agendada']);
  assert.equal(naFila(visiveis, null), visiveis);
  assert.equal(naFila(visiveis, 'arquivadas'), visiveis);
});

test('filaDepoisDoToque: liga, desliga no segundo toque e Arquivadas não mexe no filtro', () => {
  assert.equal(filaDepoisDoToque(null, 'vigiadas'), 'vigiadas');
  assert.equal(filaDepoisDoToque('vigiadas', 'vigiadas'), null);
  assert.equal(filaDepoisDoToque('vigiadas', 'esperando'), 'esperando');
  assert.equal(filaDepoisDoToque('agendadas', 'arquivadas'), 'agendadas');
  assert.equal(filaDepoisDoToque(null, 'outra'), null);
});

test('vazioDaFila: os textos do quadro Textos; sem fila, null', () => {
  assert.equal(vazioDaFila('esperando').titulo, 'Ninguém espera você.');
  assert.equal(vazioDaFila('esperando').texto, 'Os pedidos aparecem aqui na hora.');
  assert.equal(vazioDaFila('vigiadas').texto, 'Vigie uma para ser avisado quando ela terminar.');
  assert.equal(vazioDaFila('agendadas').acao, null);
  assert.equal(vazioDaFila(null), null);
});
