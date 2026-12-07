import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MODELOS, novaDemanda, pedidoDeDemanda } from '../src/demandas.js';

const PASTAS = ['/u/dev/loja'];
const BOM = { titulo: '  Filtro   de período ', pasta: '/u/dev/loja', modelo: 'sonnet', pedido: ' Investigue a consulta. ', vigiar: true };

test('pedido válido sai limpo', () => {
  assert.deepEqual(pedidoDeDemanda(BOM, PASTAS), {
    titulo: 'Filtro de período', pasta: '/u/dev/loja', modelo: 'sonnet', pedido: 'Investigue a consulta.', vigiar: true,
  });
});

test('sem modelo vale Opus; vigiar só com true', () => {
  const { modelo, vigiar } = pedidoDeDemanda({ ...BOM, modelo: undefined, vigiar: 'sim' }, PASTAS);
  assert.equal(modelo, 'opus');
  assert.equal(vigiar, false);
});

test('recusa título e pedido vazios ou longos, pasta fora da lista e modelo fora da lista fixa', () => {
  assert.throws(() => pedidoDeDemanda({ ...BOM, titulo: ' ' }, PASTAS), /título/);
  assert.throws(() => pedidoDeDemanda({ ...BOM, titulo: 'x'.repeat(121) }, PASTAS), /120/);
  assert.throws(() => pedidoDeDemanda({ ...BOM, pedido: '' }, PASTAS), /primeiro pedido/);
  assert.throws(() => pedidoDeDemanda({ ...BOM, pedido: 'x'.repeat(4001) }, PASTAS), /4000/);
  assert.throws(() => pedidoDeDemanda({ ...BOM, pasta: '/etc' }, PASTAS), /pasta de projeto da lista/);
  assert.throws(() => pedidoDeDemanda({ ...BOM, modelo: 'gpt' }, PASTAS), /opus, sonnet ou haiku/);
});

test('a demanda nova leva o projeto da pasta (worktree conta como o repositório)', () => {
  assert.deepEqual(novaDemanda({ titulo: 'T', pasta: '/u/dev/loja/.claude/worktrees/x' }, { agora: 5, id: 'd1' }), {
    id: 'd1', titulo: 'T', pasta: '/u/dev/loja/.claude/worktrees/x', projeto: 'loja', criadaEm: 5,
  });
  assert.deepEqual(MODELOS, ['opus', 'sonnet', 'haiku']);
});
