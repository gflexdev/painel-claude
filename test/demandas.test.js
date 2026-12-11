import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MODELOS, criarEstadoDe, estadoDaDemanda, novaDemanda, pedidoDeDemanda, pedidoDeLivre } from '../src/demandas.js';
import { createBanco } from '../src/banco.js';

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

test('a demanda nova leva o projeto cadastrado que vem de quem chama, não o nome da pasta', () => {
  assert.deepEqual(novaDemanda({ titulo: 'T', pasta: '/u/dev/oabrj/intranet/intranet-backend', projeto: 'intranet' }, { agora: 5, id: 'd1' }), {
    id: 'd1', titulo: 'T', pasta: '/u/dev/oabrj/intranet/intranet-backend', projeto: 'intranet', criadaEm: 5,
  });
  assert.deepEqual(MODELOS, ['opus', 'sonnet', 'haiku']);
});

test('Revisão e Publicação só nascem pela Mesa: a Nova demanda os recusa', () => {
  assert.throws(() => pedidoDeDemanda({ ...BOM, modo: 'revisao' }, PASTAS), /o modo deve ser livre, investigacao ou analise/);
  assert.throws(() => pedidoDeDemanda({ ...BOM, modo: 'publicacao' }, PASTAS), /o modo deve ser/);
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

/** Banco em memória com a demanda d1, uma sessão do motor parada e o status de cada sessão vindo de `status`. */
function comLigadas(status) {
  const banco = createBanco({ arquivo: ':memory:' });
  banco.criarDemanda({ id: 'd1', titulo: 'Relatório', pasta: '/u/dev/loja', projeto: 'loja', criadaEm: 1 });
  banco.criarSessao({ id: 'm1', demandaId: 'd1', modo: 'livre', maquina: 'mac', modelo: 'opus', cwd: '/u/dev/loja', abertaEm: 2 });
  banco.ligar({ sessaoId: 'fora-1', demandaId: 'd1', maquina: 'mac', titulo: 'do app', ligadaEm: 3 });
  return { banco, estadoDe: criarEstadoDe({ banco, statusAtual: (id) => status[id] }) };
}

test('estadoDe: a ligada esperando você é sua vez; trabalhando é em andamento, sem modo', () => {
  assert.deepEqual(comLigadas({ m1: 'idle', 'fora-1': 'waiting' }).estadoDe('d1'), { estado: 'sua-vez' });
  assert.deepEqual(comLigadas({ m1: 'idle', 'fora-1': 'working' }).estadoDe('d1'), { estado: 'em-andamento', modo: undefined });
  assert.deepEqual(comLigadas({ m1: 'working', 'fora-1': 'idle' }).estadoDe('d1'), { estado: 'em-andamento', modo: 'livre' });
});

test('estadoDe: a ligada que o store esqueceu, encerrada ou com erro não conta; demanda que não existe dá null', () => {
  assert.deepEqual(comLigadas({ m1: 'idle' }).estadoDe('d1'), { estado: 'parada' });
  assert.deepEqual(comLigadas({ m1: 'idle', 'fora-1': 'ended' }).estadoDe('d1'), { estado: 'parada' });
  assert.deepEqual(comLigadas({ m1: 'idle', 'fora-1': 'error' }).estadoDe('d1'), { estado: 'parada' });
  assert.equal(comLigadas({}).estadoDe('nao-existe'), null);
});

test('estadoDe: a sessão do motor com pedido aberto vem como esperando (o statusAtual), não como trabalhando', () => {
  const { banco, estadoDe } = comLigadas({ m1: 'waiting', 'fora-1': 'working' });
  assert.deepEqual(estadoDe('d1'), { estado: 'sua-vez' });
  banco.concluirDemanda('d1', 9);
  assert.deepEqual(estadoDe('d1'), { estado: 'concluida' });
});
