import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FILAS, chipDaFila, contarFilas, enderecoComFila, filaDepoisDoToque, filaDoEndereco, naFila, vazioDaFila } from '../public/filas.js';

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

test('filaDoEndereco: lê ?fila= das três Filas que filtram; desconhecida, Arquivadas ou sem ?fila = sem filtro', () => {
  assert.equal(filaDoEndereco('?fila=vigiadas'), 'vigiadas');
  assert.equal(filaDoEndereco('?t=abc&fila=esperando'), 'esperando');
  assert.equal(filaDoEndereco('fila=agendadas'), 'agendadas');
  assert.equal(filaDoEndereco('?fila=arquivadas'), null);
  assert.equal(filaDoEndereco('?fila=qualquer'), null);
  assert.equal(filaDoEndereco('?fila='), null);
  assert.equal(filaDoEndereco(''), null);
  assert.equal(filaDoEndereco(undefined), null);
});

test('enderecoComFila: põe ou tira o ?fila= e guarda os outros parâmetros', () => {
  assert.equal(enderecoComFila('', 'vigiadas'), '?fila=vigiadas');
  assert.equal(enderecoComFila('?fila=vigiadas', 'agendadas'), '?fila=agendadas');
  assert.equal(enderecoComFila('?fila=vigiadas', null), '');
  assert.equal(enderecoComFila('?x=1&fila=vigiadas', null), '?x=1');
  assert.equal(enderecoComFila('?x=1', 'esperando'), '?x=1&fila=esperando');
  assert.equal(enderecoComFila('?fila=qualquer', 'arquivadas'), '');
  assert.equal(enderecoComFila(undefined, null), '');
});

test('chipDaFila: o chip do topo diz a Fila ligada ("Só vigiadas") e que tocar mostra todas; sem filtro, nenhum', () => {
  assert.deepEqual(chipDaFila('vigiadas'), { texto: 'Só vigiadas', rotulo: 'Só vigiadas. Tocar mostra todas as sessões' });
  assert.equal(chipDaFila('esperando').texto, 'Só esperando você');
  assert.equal(chipDaFila('agendadas').texto, 'Só agendadas');
  assert.equal(chipDaFila('arquivadas'), null);
  assert.equal(chipDaFila('qualquer'), null);
  assert.equal(chipDaFila(null), null);
});
