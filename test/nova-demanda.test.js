import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MODELOS, MODELO_DE_PARTIDA, VIGIAR_DE_PARTIDA, avisoSemPastaNoMac, caminhoCurto, partesDeOnde, pedidoDaNovaDemanda, partesDaRedeDoProjeto,
} from '../public/nova-demanda.js';

test('Nova demanda abre com Vigiar ligado e Opus escolhido', () => {
  assert.equal(VIGIAR_DE_PARTIDA, true);
  assert.equal(MODELO_DE_PARTIDA, 'opus');
  assert.deepEqual(MODELOS.map((m) => m.valor), ['opus', 'sonnet', 'haiku']);
  assert.deepEqual(MODELOS.map((m) => m.texto), ['Opus', 'Sonnet', 'Haiku']);
});

test('o pedido leva título, primeiro pedido, modelo, modo e a pasta do Mac, sem Máquina; vigiar só quando ligado', () => {
  assert.deepEqual(
    pedidoDaNovaDemanda({ titulo: 'Filtro', pedido: 'Investigue', pasta: '/u/dev/loja', modelo: 'sonnet', modo: 'investigacao', vigiar: true }),
    { titulo: 'Filtro', pedido: 'Investigue', modelo: 'sonnet', modo: 'investigacao', pasta: '/u/dev/loja', vigiar: true },
  );
  assert.deepEqual(
    pedidoDaNovaDemanda({ titulo: 'Filtro', pedido: 'Investigue', pasta: '/dev/loja', modelo: 'opus', modo: 'livre', vigiar: false }),
    { titulo: 'Filtro', pedido: 'Investigue', modelo: 'opus', modo: 'livre', pasta: '/dev/loja' },
  );
});

test('a Spec da demanda vai no pedido só quando foi escrita', () => {
  const base = { titulo: 'T', pedido: 'P', pasta: '/dev/loja', modelo: 'opus', modo: 'livre', vigiar: false };
  assert.equal(pedidoDaNovaDemanda({ ...base, spec: ' gflexdev/painel-claude#223 ' }).spec, 'gflexdev/painel-claude#223');
  assert.equal('spec' in pedidoDaNovaDemanda({ ...base, spec: '  ' }), false);
  assert.equal('spec' in pedidoDaNovaDemanda(base), false);
});

test('onde a principal abre: no Mac do painel, num worktree novo no Livre e no clone nos de leitura', () => {
  assert.deepEqual(partesDeOnde({ mac: 'mac-m4', modo: 'livre' }), [
    { texto: 'A Sessão principal abre no ' }, { texto: 'mac-m4', forte: true },
    { texto: ', o Mac do painel, num worktree novo a partir da branch padrão do GitHub. As filhas abrem onde você escolher, quando a principal propuser ou você pedir.' },
  ]);
  assert.deepEqual(partesDeOnde({ mac: 'Mac', modo: 'analise' })[2], {
    texto: ', o Mac do painel, lendo no clone, sem worktree. As filhas abrem onde você escolher, quando a principal propuser ou você pedir.',
  });
});

test('o aviso do projeto sem pasta no Mac do painel diz que a principal abre lá', () => {
  assert.equal(avisoSemPastaNoMac('loja-web', 'mac-m4'), 'O loja-web não tem pasta no mac-m4, e a Sessão principal abre lá. Cadastre a pasta para abrir a demanda.');
});

test('a demanda filha vai com a mãe (parentId) em vez da pasta', () => {
  assert.deepEqual(
    pedidoDaNovaDemanda({ titulo: 'Testes', pedido: 'Escreva', pasta: '/dev/loja', maquina: 'vps-dev', modelo: 'haiku', modo: 'analise', pai: 'sessao-1', vigiar: true }),
    { titulo: 'Testes', pedido: 'Escreva', modelo: 'haiku', modo: 'analise', parentId: 'sessao-1', vigiar: true },
  );
});

test('caminhoCurto: a pasta de casa (macOS ou Linux) vira "~"; fora de casa fica como está', () => {
  assert.equal(caminhoCurto('/Users/gui/dev/loja-web'), '~/dev/loja-web');
  assert.equal(caminhoCurto('/home/gui/api'), '~/api');
  assert.equal(caminhoCurto('/Users/Shared/infra'), '/Users/Shared/infra');
  assert.equal(caminhoCurto('/opt/sites/blog'), '/opt/sites/blog');
});

test('a rede debaixo do Projeto', () => {
  assert.deepEqual(partesDaRedeDoProjeto({ rede: 'oab-vpn', cliente: 'OAB-RJ' }), [
    { texto: 'Rede do projeto: ' }, { texto: 'oab-vpn', forte: true }, { texto: ', da Ficha do cliente OAB-RJ' },
  ]);
  assert.deepEqual(partesDaRedeDoProjeto({ rede: 'internet', cliente: null }), [
    { texto: 'Rede do projeto: ' }, { texto: 'internet', forte: true }, { texto: ', porque o projeto não tem Cliente' },
  ]);
});
