// test/demanda-tela.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cabecaDaPerguntaDaFilha, demandaDaRota, enderecoDaDemanda, linhaDaDemandaNaPagina, branchDaSessao, maquinaDaSessao, papelDaSessao } from '../public/demanda.js';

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

test('a pergunta de uma filha no Espera você: o Ticket, o título e a Máquina', () => {
  assert.equal(cabecaDaPerguntaDaFilha({ nome: 'Regras do painel', ticket: 'gflexdev/painel-claude#237', maquina: 'macbook' }, 'mac-m4'), '#237 · Regras do painel, na macbook, pergunta');
  assert.equal(cabecaDaPerguntaDaFilha({ nome: 'Sonda', ticket: null, maquina: 'mac' }, 'mac-m4'), 'Sonda, no mac-m4, pergunta');
});
