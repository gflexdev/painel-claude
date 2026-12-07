// test/banco.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createBanco } from '../src/banco.js';

const DEMANDA = { id: 'd1', titulo: 'Filtro de período', pasta: '/u/dev/loja', projeto: 'loja', criadaEm: 1000 };
const SESSAO = { id: 's1', demandaId: 'd1', modo: 'livre', maquina: 'mac', modelo: 'opus', cwd: '/u/dev/loja', abertaEm: 2000 };
const medida = (custo, entrada, saida) => ({ custo, entrada, cacheLido: 0, cacheGravado: 0, saida });
const retrato = (custo, entrada, saida, porModelo = {}) => ({ ...medida(custo, entrada, saida), porModelo });
const turno = (banco, r) => banco.gravarTurno({ sessaoId: 's1', fim: 1, duracaoMs: 900, resultado: 'success', retrato: r });

function novo(arquivo = ':memory:') {
  const banco = createBanco({ arquivo });
  banco.criarDemanda(DEMANDA);
  banco.criarSessao(SESSAO);
  return banco;
}

test('guarda e lê a demanda e a sessão', () => {
  const banco = novo();
  assert.deepEqual(banco.demanda('d1'), { ...DEMANDA, concluidaEm: null });
  assert.deepEqual(banco.sessao('s1'), { ...SESSAO, encerradaEm: null, propostaModo: null, propostaMotivo: null });
  assert.equal(banco.sessao('nao-existe'), null);
});

test('encerrar tira a sessão das abertas, uma vez só', () => {
  const banco = novo();
  assert.deepEqual(banco.sessoesAbertas().map((s) => s.id), ['s1']);
  assert.equal(banco.encerrarSessao('s1', 3000), true);
  assert.equal(banco.encerrarSessao('s1', 4000), false);
  assert.equal(banco.sessao('s1').encerradaEm, 3000);
  assert.deepEqual(banco.sessoesAbertas(), []);
});

test('o turno grava a diferença do acumulado; a soma dos turnos bate com o último acumulado', () => {
  const banco = novo();
  assert.deepEqual(turno(banco, retrato(0.3, 100, 20)), medida(0.3, 100, 20));
  assert.deepEqual(turno(banco, retrato(0.5, 160, 45)), medida(0.2, 60, 25));
  const { turnos, total, ultimo } = banco.medicao('s1');
  assert.equal(turnos, 2);
  assert.deepEqual(total, medida(0.5, 160, 45));
  assert.deepEqual(ultimo, { duracaoMs: 900, modo: 'livre', ...medida(0.2, 60, 25) });
});

test('sem turno, a medição vem zerada', () => {
  assert.deepEqual(novo().medicao('s1'), { turnos: 0, total: medida(0, 0, 0), ultimo: null, modelos: [] });
});

test('acumulado menor que o anterior (um /clear): o turno vale o próprio acumulado', () => {
  const banco = novo();
  turno(banco, retrato(0.9, 900, 90));
  assert.deepEqual(turno(banco, retrato(0.1, 100, 10)), medida(0.1, 100, 10));
});

test('uso por modelo em linhas próprias, com a diferença de cada modelo', () => {
  const banco = novo();
  turno(banco, retrato(0.3, 100, 20, { opus: medida(0.3, 100, 20) }));
  turno(banco, retrato(0.4, 130, 30, { opus: medida(0.35, 120, 25), haiku: medida(0.05, 10, 5) }));
  assert.deepEqual(banco.medicao('s1').modelos, [
    { modelo: 'haiku', ...medida(0.05, 10, 5) },
    { modelo: 'opus', ...medida(0.35, 120, 25) },
  ]);
});

test('o arquivo sobrevive ao reinício (modo 600) e a base do resume é o último acumulado gravado', () => {
  const pasta = mkdtempSync(join(tmpdir(), 'painel-banco-'));
  const arquivo = join(pasta, 'painel.db');
  const primeiro = novo(arquivo);
  turno(primeiro, retrato(0.4, 100, 10));
  primeiro.fechar();
  const depois = createBanco({ arquivo });
  assert.equal(turno(depois, retrato(0.7, 180, 30)).entrada, 80);
  assert.equal(depois.medicao('s1').total.entrada, 180);
  assert.equal(statSync(arquivo).mode & 0o777, 0o600);
  depois.fechar();
  rmSync(pasta, { recursive: true, force: true });
});

test('a soma dos custos dos turnos não carrega ruído de ponto flutuante', () => {
  const banco = novo();
  turno(banco, retrato(0.1, 10, 1, { opus: medida(0.1, 10, 1) }));
  turno(banco, retrato(0.3, 30, 3, { opus: medida(0.3, 30, 3) }));
  const { total, modelos } = banco.medicao('s1');
  assert.equal(total.custo, 0.3);
  assert.equal(modelos[0].custo, 0.3);
});

test('pastas vistas: uma linha por máquina e caminho, a vista mais nova primeiro (uma vista velha não volta a data)', () => {
  const banco = createBanco({ arquivo: ':memory:' });
  banco.verPasta({ maquina: 'mac', caminho: '/u/dev/loja', nome: 'loja', vistaEm: 10 });
  banco.verPasta({ maquina: 'vps-dev', caminho: '/home/dev/projects/loja', nome: 'loja', vistaEm: 20 });
  banco.verPasta({ maquina: 'mac', caminho: '/u/dev/loja', nome: 'loja', vistaEm: 30 });
  banco.verPasta({ maquina: 'mac', caminho: '/u/dev/loja', nome: 'loja', vistaEm: 5 });
  assert.deepEqual(banco.pastasVistas(), [
    { maquina: 'mac', caminho: '/u/dev/loja', nome: 'loja', vistaEm: 30 },
    { maquina: 'vps-dev', caminho: '/home/dev/projects/loja', nome: 'loja', vistaEm: 20 },
  ]);
});

test('o turno grava o modo da sessão; sem modo, Livre (os turnos de antes da migração também)', () => {
  const banco = novo();
  banco.gravarTurno({ sessaoId: 's1', fim: 1, duracaoMs: 900, resultado: 'success', modo: 'investigacao', retrato: retrato(0.3, 100, 20) });
  assert.equal(banco.medicao('s1').ultimo.modo, 'investigacao');
  turno(banco, retrato(0.5, 160, 45));
  assert.equal(banco.medicao('s1').ultimo.modo, 'livre');
});

test('proposta de modo: a nova substitui a anterior; trocar de modo e encerrar a limpam', () => {
  const banco = novo();
  banco.proporModo('s1', { modo: 'analise', motivo: 'virou plano' });
  banco.proporModo('s1', { modo: 'livre', motivo: 'precisa editar' });
  assert.deepEqual([banco.sessao('s1').propostaModo, banco.sessao('s1').propostaMotivo], ['livre', 'precisa editar']);
  banco.mudarModo('s1', 'analise');
  assert.deepEqual([banco.sessao('s1').modo, banco.sessao('s1').propostaModo], ['analise', null]);
  banco.proporModo('s1', { modo: 'livre', motivo: 'x' });
  banco.descartarProposta('s1');
  assert.equal(banco.sessao('s1').propostaModo, null);
  banco.proporModo('s1', { modo: 'livre', motivo: 'x' });
  banco.encerrarSessao('s1', 3000);
  assert.equal(banco.sessao('s1').propostaModo, null);
});

test('entrega: a mais nova vale; Concluir ou Continuar marca só ela, uma vez', () => {
  const banco = novo();
  assert.equal(banco.ultimaEntrega('d1'), null);
  const entrega = { demandaId: 'd1', sessaoId: 's1', modo: 'investigacao', tipo: 'achados', texto: '## Causa' };
  banco.gravarEntrega({ ...entrega, criadaEm: 10 });
  const id = banco.gravarEntrega({ ...entrega, tipo: 'proposta', texto: 'Trave pela competência.', criadaEm: 20 });
  assert.deepEqual(banco.ultimaEntrega('d1'), { id, ...entrega, tipo: 'proposta', texto: 'Trave pela competência.', criadaEm: 20, respondidaEm: null });
  assert.equal(banco.contarEntregas('d1'), 2);
  assert.equal(banco.responderEntrega('d1', 30), true);
  assert.equal(banco.responderEntrega('d1', 40), false);
  assert.equal(banco.ultimaEntrega('d1').respondidaEm, 30);
});

test('concluir a demanda, uma vez; as sessões da demanda, abertas e encerradas', () => {
  const banco = novo();
  banco.criarSessao({ ...SESSAO, id: 's2', abertaEm: 2500 });
  banco.encerrarSessao('s1', 3000);
  assert.deepEqual(banco.sessoesDaDemanda('d1').map((s) => [s.id, s.encerradaEm]), [['s1', 3000], ['s2', null]]);
  assert.equal(banco.concluirDemanda('d1', 4000), true);
  assert.equal(banco.concluirDemanda('d1', 5000), false);
  assert.equal(banco.demanda('d1').concluidaEm, 4000);
});
