import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MODELOS, estadoDaDemanda, novaDemanda, pedidoDeDemanda, pedidoDeLivre } from '../src/demandas.js';

const PASTAS = ['/u/dev/loja'];
const BOM = { titulo: '  Filtro   de período ', pasta: '/u/dev/loja', modelo: 'sonnet', pedido: ' Investigue a consulta. ', vigiar: true };

test('pedido válido sai limpo', () => {
  assert.deepEqual(pedidoDeDemanda(BOM, PASTAS), {
    titulo: 'Filtro de período', pasta: '/u/dev/loja', modelo: 'sonnet', modo: 'livre', pedido: 'Investigue a consulta.', vigiar: true,
  });
});

test('sem modelo vale Opus; vigiar só com true', () => {
  const { modelo, vigiar } = pedidoDeDemanda({ ...BOM, modelo: undefined, vigiar: 'sim' }, PASTAS);
  assert.equal(modelo, 'opus');
  assert.equal(vigiar, false);
});

test('recusa título e pedido vazios ou longos, pasta fora da lista e modelo fora da lista fixa', () => {
  assert.throws(() => pedidoDeDemanda({ ...BOM, titulo: ' ' }, PASTAS), /título/);
  assert.throws(() => pedidoDeDemanda({ ...BOM, modo: ['analise'] }, PASTAS), /modo/);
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

test('o modo vem do pedido, Livre sem ele; fora da lista é recusado', () => {
  assert.equal(pedidoDeDemanda({ ...BOM, modo: 'investigacao' }, PASTAS).modo, 'investigacao');
  assert.equal(pedidoDeDemanda({ ...BOM, modo: undefined }, PASTAS).modo, 'livre');
  assert.throws(() => pedidoDeDemanda({ ...BOM, modo: 'implementacao' }, PASTAS), /modo/);
  assert.throws(() => pedidoDeDemanda({ ...BOM, modo: 'toString' }, PASTAS), /modo/);
});

test('pedido da sessão Livre: curto, com a entrega só com true', () => {
  assert.deepEqual(pedidoDeLivre({ pedido: ' Siga a entrega abaixo. ', comEntrega: true }), { pedido: 'Siga a entrega abaixo.', comEntrega: true });
  assert.equal(pedidoDeLivre({ pedido: 'x', comEntrega: 'sim' }).comEntrega, false);
  assert.throws(() => pedidoDeLivre({ pedido: ' ' }), /pedido/);
  assert.throws(() => pedidoDeLivre({ pedido: 'x'.repeat(4001) }), /4000/);
});

const DEMANDA_ABERTA = { id: 'd1', concluidaEm: null };
const viva = (extra = {}) => ({ id: 's1', modo: 'investigacao', encerradaEm: null, propostaModo: null, status: 'idle', ...extra });
const estado = (dados) => estadoDaDemanda({ demanda: DEMANDA_ABERTA, sessoes: [], entregas: [], ...dados });

test('estado da demanda: o primeiro que valer, na ordem da spec', () => {
  assert.deepEqual(estado({ demanda: { ...DEMANDA_ABERTA, concluidaEm: 9 }, sessoes: [viva({ status: 'waiting' })] }), { estado: 'concluida' });
  assert.deepEqual(estado({ sessoes: [viva({ status: 'waiting' })] }), { estado: 'sua-vez' });
  assert.deepEqual(estado({ sessoes: [viva({ propostaModo: 'livre', status: 'working' })] }), { estado: 'sua-vez' });
  assert.deepEqual(estado({ sessoes: [viva({ status: 'working' })], entregas: [{ respondidaEm: null }] }), { estado: 'sua-vez' });
  assert.deepEqual(estado({ sessoes: [viva({ status: 'working' })], entregas: [{ respondidaEm: 5 }] }), { estado: 'em-andamento', modo: 'investigacao' });
  assert.deepEqual(estado({ sessoes: [viva()], entregas: [{ respondidaEm: 5 }] }), { estado: 'entregue' });
  assert.deepEqual(estado({ sessoes: [viva()] }), { estado: 'parada' });
});

test('sessão encerrada não conta: nem a proposta, nem a espera, nem o trabalho', () => {
  const encerrada = viva({ encerradaEm: 3, propostaModo: 'livre', status: 'waiting' });
  assert.deepEqual(estado({ sessoes: [encerrada] }), { estado: 'parada' });
  assert.deepEqual(estado({ sessoes: [viva({ encerradaEm: 3, status: 'working' })] }), { estado: 'parada' });
});
