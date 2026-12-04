import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gruposDaAgora, ordemDaAgora, palavraDaLinha } from '../public/agora.js';

const T0 = 1_000_000;
const sessao = (id, status, extra = {}) => ({ id, name: id, status, since: T0, lastEventAt: T0, ...extra });

/** O que se lê na Agora: o título de cada grupo e, dentro, os nomes (família entre colchetes, na ordem dela). */
function lida(sessoes, anterior = null) {
  const ordem = ordemDaAgora(sessoes, anterior);
  return gruposDaAgora(sessoes, ordem).map((g) => [
    g.titulo,
    g.itens.map((item) => (item.kind === 'single' ? item.session.id : `[${item.members.map((m) => m.session.id).join(' ')}]`)),
  ]);
}

test('Agora: lista por urgência, esperando você no topo, e um grupo por Situação', () => {
  const sessoes = [
    sessao('parada', 'idle'),
    sessao('rodando', 'working'),
    sessao('encerrada', 'ended'),
    sessao('terminou', 'idle', { unseen: true }),
    sessao('erro', 'error'),
    sessao('esperando', 'waiting'),
  ];
  assert.deepEqual(lida(sessoes), [
    ['Esperando você', ['esperando']],
    ['Com erro', ['erro']],
    ['Para ver', ['terminou']],
    ['Rodando', ['rodando']],
    ['Paradas', ['parada']],
    ['Encerradas', ['encerrada']],
  ]);
});

test('Agora: pedido em aberto conta como esperando você, mesmo com a Sessão ainda rodando', () => {
  const sessoes = [sessao('a', 'working'), sessao('b', 'working', { permission: { id: 'p', kind: 'tool' } })];
  assert.deepEqual(lida(sessoes), [['Esperando você', ['b']], ['Rodando', ['a']]]);
});

test('Agora: na mesma Situação, quem entrou nela por último vem primeiro', () => {
  const sessoes = [
    sessao('antiga', 'working', { since: T0 }),
    sessao('nova', 'working', { since: T0 + 5000 }),
    sessao('meio', 'working', { since: T0 + 2000 }),
  ];
  assert.deepEqual(lida(sessoes), [['Rodando', ['nova', 'meio', 'antiga']]]);
});

test('Agora: a família fica no lugar do membro mais urgente, com a principal na frente e as filhas depois', () => {
  const sessoes = [
    sessao('solta', 'idle', { unseen: true }),
    sessao('mae', 'working'),
    sessao('filha', 'waiting', { parentId: 'mae', depth: 1 }),
    sessao('outra', 'working'),
  ];
  assert.deepEqual(lida(sessoes), [
    ['Esperando você', ['[mae filha]']],
    ['Para ver', ['solta']],
    ['Rodando', ['outra']],
  ]);
});

test('Agora: a ordem não pula quando nada mudou de Situação, mesmo com o servidor mandando outra ordem', () => {
  const antes = [
    sessao('a', 'working', { since: T0 + 1000 }),
    sessao('b', 'working', { since: T0 + 2000 }),
    sessao('c', 'waiting'),
  ];
  const primeira = ordemDaAgora(antes);
  // Chegam eventos: o servidor reordena por último evento, os textos e até o `since` mudam, a Situação não.
  const depois = [
    sessao('c', 'waiting', { since: T0 + 9000, lastEventAt: T0 + 9000, detail: 'permissão: Bash' }),
    sessao('a', 'working', { since: T0 + 8000, lastEventAt: T0 + 8000, activity: 'web' }),
    sessao('b', 'working', { lastEventAt: T0 + 3000, permission: null }),
  ];
  assert.equal(ordemDaAgora(depois, primeira), primeira);
  assert.deepEqual(lida(depois, primeira), [['Esperando você', ['c']], ['Rodando', ['b', 'a']]]);
});

test('Agora: quando uma Sessão muda de Situação, a lista se reordena', () => {
  const antes = [sessao('a', 'working'), sessao('b', 'working', { since: T0 + 1000 })];
  const primeira = ordemDaAgora(antes);
  const depois = [sessao('a', 'waiting', { since: T0 + 5000 }), sessao('b', 'working', { since: T0 + 1000 })];
  const segunda = ordemDaAgora(depois, primeira);
  assert.notEqual(segunda, primeira);
  assert.deepEqual(lida(depois, primeira), [['Esperando você', ['a']], ['Rodando', ['b']]]);
});

test('Agora: Sessão que chega ou sai também reordena; sem Sessão, nenhum grupo', () => {
  const primeira = ordemDaAgora([sessao('a', 'working')]);
  const comNova = [sessao('a', 'working'), sessao('n', 'working', { since: T0 + 1 })];
  assert.deepEqual(lida(comNova, primeira), [['Rodando', ['n', 'a']]]);
  assert.deepEqual(lida([], primeira), []);
});

test('linha da Agora: a palavra da direita diz o que fazer ou o que a Sessão está fazendo', () => {
  assert.equal(palavraDaLinha(sessao('a', 'waiting', { permission: { kind: 'tool' } })), 'Aprovar');
  assert.equal(palavraDaLinha(sessao('a', 'waiting', { permission: { kind: 'tool', count: 3 } })), 'Aprovar (3)');
  assert.equal(palavraDaLinha(sessao('a', 'waiting', { permission: { kind: 'question' } })), 'Responder');
  assert.equal(palavraDaLinha(sessao('a', 'waiting', { permission: { kind: 'plan' } })), 'Aprovar plano');
  assert.equal(palavraDaLinha(sessao('a', 'working', { permission: { kind: 'tool', agentType: 'test-runner' } })), 'Aprovar');
  assert.equal(palavraDaLinha(sessao('a', 'waiting')), 'Esperando você');
  assert.equal(palavraDaLinha(sessao('a', 'idle', { unseen: true })), 'Ver');
  assert.equal(palavraDaLinha(sessao('a', 'working', { activity: 'delegate' })), 'Delegando');
  assert.equal(palavraDaLinha(sessao('a', 'working', { activity: 'web' })), 'Na web');
  assert.equal(palavraDaLinha(sessao('a', 'working')), 'Rodando');
  assert.equal(palavraDaLinha(sessao('a', 'error')), 'Erro');
  assert.equal(palavraDaLinha(sessao('a', 'idle')), 'Parada');
  assert.equal(palavraDaLinha(sessao('a', 'ended')), 'Encerrada');
});
