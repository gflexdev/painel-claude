import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ladoDoDetalhe, listaCompacta } from '../public/lista-compacta.js';

const T0 = 1_000_000;
const sessao = (id, status, extra = {}) => ({ id, name: id, status, since: T0, lastEventAt: T0, ...extra });

/** O que se lê na lista: o nome e a ação de cada linha, na ordem. */
const lida = ({ linhas }) => linhas.map((l) => `${l.nome}: ${l.acao}`);

test('lista compacta: uma linha por Sessão na ordem da Agora, esperando você no topo', () => {
  const sessoes = [
    sessao('Onboarding', 'idle'),
    sessao('Migração', 'working', { activity: 'web' }),
    sessao('Documentação', 'idle', { unseen: true }),
    // Na mesma Situação, quem entrou nela por último vem antes (como na Agora).
    sessao('Deploy', 'waiting', { since: T0 + 5, permission: { id: 'p1', kind: 'permission', toolName: 'Bash' } }),
    sessao('Checkout', 'waiting', { permission: { id: 'p2', kind: 'question' } }),
  ];
  assert.deepEqual(lida(listaCompacta(sessoes)), [
    'Deploy: Aprovar comando',
    'Checkout: Responder',
    'Documentação: Terminou, ver',
    'Migração: Na web',
    'Onboarding: Parada',
  ]);
});

test('lista compacta: a família fica junta no lugar do membro mais urgente, as filhas com o nível', () => {
  const sessoes = [
    sessao('solta', 'working'),
    sessao('principal', 'working', { since: T0 - 5 }),
    sessao('filha', 'waiting', { parentId: 'principal', permission: { id: 'p', kind: 'permission', toolName: 'Edit' } }),
  ];
  const { linhas } = listaCompacta(sessoes);
  assert.deepEqual(linhas.map((l) => [l.nome, l.nivel]), [['principal', 0], ['filha', 1], ['solta', 0]]);
});

test('lista compacta: só a Sessão aberta no detalhe fica marcada', () => {
  const sessoes = [sessao('a', 'working'), sessao('b', 'idle')];
  const { linhas } = listaCompacta(sessoes, { aberta: 'b' });
  assert.deepEqual(linhas.map((l) => [l.id, l.aberta]), [['a', false], ['b', true]]);
});

test('lista compacta: cada linha traz a Situação para a cor', () => {
  const sessoes = [sessao('a', 'waiting'), sessao('b', 'idle', { unseen: true }), sessao('c', 'error')];
  assert.deepEqual(listaCompacta(sessoes).linhas.map((l) => l.situacao), ['esperando', 'erro', 'terminou']);
});

test('lista compacta: a ordem não pula com evento que não muda a Situação', () => {
  const antes = [sessao('a', 'working', { since: T0 }), sessao('b', 'working', { since: T0 + 10 })];
  const primeira = listaCompacta(antes);
  const depois = [sessao('a', 'working', { since: T0 + 99 }), sessao('b', 'working', { since: T0 + 10 })];
  const segunda = listaCompacta(depois, { anterior: primeira.ordem });
  assert.deepEqual(segunda.linhas.map((l) => l.id), ['b', 'a']);
  assert.equal(segunda.ordem, primeira.ordem);
});

test('ladoDoDetalhe: em Quadros e Agora, a partir de 1100 px, a lista compacta fica ao lado do detalhe', () => {
  assert.equal(ladoDoDetalhe({ visao: 'quadros', detalheAberto: true, largura: 1440 }), 'lista');
  assert.equal(ladoDoDetalhe({ visao: 'agora', detalheAberto: true, largura: 1100 }), 'lista');
});

test('ladoDoDetalhe: abaixo de 1100 px a lista some e o detalhe ocupa o espaço', () => {
  assert.equal(ladoDoDetalhe({ visao: 'quadros', detalheAberto: true, largura: 1099 }), 'cheio');
  assert.equal(ladoDoDetalhe({ visao: 'agora', detalheAberto: true, largura: 900 }), 'cheio');
});

test('ladoDoDetalhe: detalhe fechado, Mapa, Famílias e a folha do celular ficam como estão', () => {
  assert.equal(ladoDoDetalhe({ visao: 'quadros', detalheAberto: false, largura: 1440 }), null);
  assert.equal(ladoDoDetalhe({ visao: 'mapa', detalheAberto: true, largura: 1440 }), null);
  assert.equal(ladoDoDetalhe({ visao: 'familias', detalheAberto: true, largura: 1024 }), null);
  assert.equal(ladoDoDetalhe({ visao: 'agora', detalheAberto: true, largura: 899 }), null);
});

test('ladoDoDetalhe: com o menu aberto (180 px mais largo que o trilho) a lista só cabe a partir de 1280 px', () => {
  assert.equal(ladoDoDetalhe({ visao: 'quadros', detalheAberto: true, largura: 1280, menuAberto: true }), 'lista');
  assert.equal(ladoDoDetalhe({ visao: 'quadros', detalheAberto: true, largura: 1279, menuAberto: true }), 'cheio');
  assert.equal(ladoDoDetalhe({ visao: 'quadros', detalheAberto: true, largura: 1279, menuAberto: false }), 'lista');
});
