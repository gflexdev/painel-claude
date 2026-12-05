import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CORES_DE_PROJETO, contagensDoQuadro, corDoProjeto, groupItems, groupKeyOf, pinnedFirst, totalDoQuadro, visibleSessions,
} from '../public/groups.js';
import { clampWidth, MIN_WIDTH, KEEP_FOR_GRID } from '../public/sheet-resize.js';

const s = (id, project, status, extra = {}) => ({ id, name: id, project, status, machine: '', unseen: false, ...extra });
const item = (session, sessions = [session]) => ({ session, sessions });

test('contagensDoQuadro: pela Situação, na ordem de urgência, só as que existem, no singular e no plural', () => {
  const contagens = contagensDoQuadro([
    s('a', 'p', 'waiting'), s('b', 'p', 'working'), s('c', 'p', 'working'), s('d', 'p', 'idle', { unseen: true }), s('e', 'p', 'idle'),
    s('f', 'p', 'ended'),
  ]);
  assert.deepEqual(contagens.map((c) => c.texto), ['1 esperando', '1 para ver', '2 rodando', '1 parada']);
  assert.equal(contagens[0].corTexto, '#FF8A96', 'a cor de letra da Situação');
  assert.deepEqual(contagensDoQuadro([s('a', 'p', 'idle'), s('b', 'p', 'idle')]).map((c) => c.texto), ['2 paradas']);
  assert.deepEqual(contagensDoQuadro([s('a', 'p', 'working', { permission: { id: 'x' } })]).map((c) => c.texto), ['1 esperando'],
    'pedido em aberto é esperando, como no topo');
});

test('totalDoQuadro: "2 sessões", "1 sessão" e "1 família, 3 sessões"', () => {
  assert.equal(totalDoQuadro({ sessoes: 2 }), '2 sessões');
  assert.equal(totalDoQuadro({ sessoes: 1 }), '1 sessão');
  assert.equal(totalDoQuadro({ familias: 1, sessoes: 3 }), '1 família, 3 sessões');
  assert.equal(totalDoQuadro({ familias: 2, sessoes: 7 }), '2 famílias, 7 sessões');
});

test('corDoProjeto: de 1 a 6, a mesma para o mesmo nome', () => {
  const nomes = ['loja-web', 'api-pagamentos', 'painel', 'site', '', 'app-mobile', 'x'];
  nomes.forEach((nome) => {
    const cor = corDoProjeto(nome);
    assert.ok(cor >= 1 && cor <= CORES_DE_PROJETO, `${nome}: ${cor}`);
    assert.equal(corDoProjeto(nome), cor);
  });
  assert.ok(new Set(nomes.map(corDoProjeto)).size > 2, 'projetos diferentes ganham cores diferentes');
});

test('groupItems: junta por projeto e máquina, na ordem de urgência, e conta as sessões das famílias', () => {
  const mae = s('mae', 'painel', 'working');
  const filha = s('filha', 'painel', 'waiting', { parentId: 'mae' });
  const groups = groupItems([
    item(s('deploy', 'loja', 'waiting')),
    item(mae, [mae, filha]),
    item(s('vps', 'loja', 'idle', { machine: 'vps-dev' })),
    item(s('testes', 'loja', 'working')),
    item(s('solta', '', 'idle')),
  ]);
  assert.deepEqual(groups.map((g) => [g.label, g.machine, g.items.length, g.sessions.length]), [
    ['loja', '', 2, 2], ['painel', '', 1, 2], ['loja', 'vps-dev', 1, 1], ['sem projeto', '', 1, 1],
  ]);
  assert.equal(groups[1].contagens[0].texto, '1 esperando', 'a filha que espera conta no quadro da família');
  assert.equal(groups[0].key, groupKeyOf({ project: 'loja' }));
});

test('pinnedFirst: fixados no começo, na ordem em que foram fixados; o resto segue a urgência', () => {
  const groups = ['a', 'b', 'c', 'd'].map((key) => ({ key }));
  assert.deepEqual(pinnedFirst(groups, ['c', 'a']).map((g) => g.key), ['c', 'a', 'b', 'd']);
  assert.deepEqual(pinnedFirst(groups, ['x']).map((g) => g.key), ['a', 'b', 'c', 'd']);
  assert.deepEqual(groups.map((g) => g.key), ['a', 'b', 'c', 'd'], 'não altera a lista original');
});

test('visibleSessions: arquivadas somem, menos quem espera você; agendadas ficam', () => {
  const list = [
    s('arq', 'p', 'idle', { archived: true }),
    s('arq-esperando', 'p', 'waiting', { archived: true }),
    s('agendada', 'p', 'idle', { scheduled: true }),
    s('agendada-esperando', 'p', 'waiting', { scheduled: true }),
    s('normal', 'p', 'working'),
  ];
  assert.deepEqual(visibleSessions(list).map((x) => x.id), ['arq-esperando', 'agendada', 'agendada-esperando', 'normal']);
});

test('clampWidth: o painel lateral respeita o mínimo e deixa espaço para a grade', () => {
  assert.equal(clampWidth(100, 1440), MIN_WIDTH);
  assert.equal(clampWidth(600, 1440), 600);
  assert.equal(clampWidth(5000, 1440), 1440 - KEEP_FOR_GRID);
  assert.equal(clampWidth(500, 500), MIN_WIDTH, 'tela pequena: fica no mínimo');
});
