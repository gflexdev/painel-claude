// test/demanda-tela.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  demandaDaRota, enderecoDaDemanda, linhaDaDemandaNaPagina, branchDaSessao, maquinaDaSessao, papelDaSessao, contagemDoMapa, lidoDoGitHub,
  linhaDoTicket, textoDoVerTodos,
} from '../public/demanda.js';

const DIA = 24 * 60 * 60 * 1000;

test('o endereço da página da Demanda: #/demanda/<id>, ida e volta; outro endereço não é dela', () => {
  assert.equal(enderecoDaDemanda('d-1'), '#/demanda/d-1');
  assert.equal(demandaDaRota('#/demanda/d-1'), 'd-1');
  assert.equal(demandaDaRota('#/sessao/d-1'), null);
  assert.equal(demandaDaRota('#/demanda/'), null);
  assert.equal(demandaDaRota(undefined), null);
});

test('a linha do cabeçalho: o projeto, o Cliente (se houver) e quando abriu', () => {
  assert.equal(linhaDaDemandaNaPagina({ projeto: 'painel-claude', cliente: 'GFLEX', criadaEm: 0 }, 2 * DIA), 'painel-claude, GFLEX, aberta há 2 dias');
  assert.equal(linhaDaDemandaNaPagina({ projeto: 'loja', cliente: null, criadaEm: 0 }, 3 * 60 * 1000), 'loja, aberta há 3\u00a0min', 'o número e a unidade não se separam');
});

test('o papel embaixo do nome: principal com o modo; a de fora, ligada', () => {
  assert.equal(papelDaSessao({ papel: 'principal', modo: 'livre', deFora: false }), 'principal, Livre');
  assert.equal(papelDaSessao({ papel: 'principal', modo: 'investigacao', deFora: false }), 'principal, Investigação');
  assert.equal(papelDaSessao({ papel: null, modo: null, deFora: true }), 'de fora, ligada à Demanda');
});

test('a Máquina pelo nome da tela: o Mac do painel vira o nomeLocal', () => {
  assert.equal(maquinaDaSessao('mac', 'mac-m4'), 'mac-m4');
  assert.equal(maquinaDaSessao('vps-dev', 'mac-m4'), 'vps-dev');
});

test('a branch e a base embaixo; sem worktree, "no clone, sem branch"', () => {
  assert.deepEqual(branchDaSessao({ branch: 'painel/clientes-fichas', base: 'main' }), { branch: 'painel/clientes-fichas', nota: 'de main' });
  assert.deepEqual(branchDaSessao({ branch: null, base: null }), { branch: null, nota: 'no clone, sem branch' });
});

const T = (estado, extra = {}) => ({ rotulo: '#1', titulo: 'T', url: 'u', estado, bloqueadoPor: [], responsaveis: [], pr: null, ...extra });

test('Mapa: a linha de cada Ticket diz o estado em texto (feito, livre, bloqueado e por quem) e o PR à parte', () => {
  const pr = { numero: 253, url: 'https://github.com/o/r/pull/253' };
  assert.deepEqual(linhaDoTicket(T('feito', { pr })), { texto: 'feito', pr: { texto: 'PR #253', url: pr.url } });
  assert.deepEqual(linhaDoTicket(T('feito')), { texto: 'feito', pr: null });
  assert.equal(linhaDoTicket(T('bloqueado', { bloqueadoPor: ['#233'] })).texto, 'bloqueado por #233');
  assert.equal(linhaDoTicket(T('bloqueado', { bloqueadoPor: ['#236', '#238'] })).texto, 'bloqueado por #236 e #238');
  assert.equal(linhaDoTicket(T('bloqueado', { bloqueadoPor: ['#1', '#2', 'o/r#3'] })).texto, 'bloqueado por #1, #2 e o/r#3');
  assert.equal(linhaDoTicket(T('livre')).texto, 'livre, sem filha');
  assert.equal(linhaDoTicket(T('livre', { responsaveis: ['guisjlender'] })).texto, 'responsável: guisjlender');
  assert.equal(linhaDoTicket(T('livre', { responsaveis: ['a', 'b'] })).texto, 'responsáveis: a e b');
  assert.equal(linhaDoTicket(T('bloqueado', { bloqueadoPor: ['#9'], responsaveis: ['a'] })).texto, 'bloqueado por #9, responsável: a');
});

test('Mapa: a contagem no alto, no singular e no plural, e quando foi lido', () => {
  const tickets = [T('feito'), T('feito'), T('livre'), T('bloqueado')];
  assert.equal(contagemDoMapa(tickets), '2 feitos, 1 livre, 1 bloqueado');
  assert.equal(contagemDoMapa([T('livre'), T('livre')]), '0 feitos, 2 livres, 0 bloqueados');
  assert.equal(contagemDoMapa([]), 'nenhum Ticket');
  assert.equal(lidoDoGitHub(1000, 21_000), 'lido do GitHub agora');
  assert.equal(lidoDoGitHub(0, 5 * 60 * 1000), 'lido do GitHub há 5\u00a0min');
  assert.equal(textoDoVerTodos(21), 'Ver os 21 Tickets, em ordem');
});
