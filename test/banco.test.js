// test/banco.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { MIGRACOES, createBanco } from '../src/banco.js';

const DEMANDA = { id: 'd1', titulo: 'Filtro de período', pasta: '/u/dev/loja', projeto: 'loja', criadaEm: 1000 };
const SESSAO = { id: 's1', demandaId: 'd1', modo: 'livre', maquina: 'mac', modelo: 'opus', cwd: '/u/dev/loja', abertaEm: 2000 };
const medida = (custo, entrada, saida) => ({ custo, entrada, cacheLido: 0, cacheGravado: 0, saida });
const retrato = (custo, entrada, saida, porModelo = {}) => ({ ...medida(custo, entrada, saida), porModelo });
const turno = (banco, r) => banco.gravarTurno({ sessaoId: 's1', fim: 1, duracaoMs: 900, resultado: 'success', retrato: r });

const ACAO = {
  id: 'a1', projeto: 'BETA', repositorio: '', tipo: 'review', caixa: 'revisar', changes: [{ change: 1185, pr: 1184 }], titulo: 'Review #1184 · BETA',
  estado: 'registrada', quem: 'mac', comando: '/jp:pr-review 1184 --session', contexto: { prod: 1185 }, pedidaEm: 5000,
};

function novo(arquivo = ':memory:') {
  const banco = createBanco({ arquivo });
  banco.criarDemanda(DEMANDA);
  banco.criarSessao(SESSAO);
  return banco;
}

test('guarda e lê a demanda e a sessão', () => {
  const banco = novo();
  assert.deepEqual(banco.demanda('d1'), { ...DEMANDA, concluidaEm: null, spec: null, ficha: null, cliente: null });
  assert.deepEqual(banco.sessao('s1'), { ...SESSAO, encerradaEm: null, propostaModo: null, propostaMotivo: null, acaoId: null, worktree: null, branch: null, base: null, limpeza: null, limpezaMotivo: null, limpezaEm: null, principalId: null, titulo: null, ticket: null, origem: null, remota: null, remotaInfo: null });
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

// O SQL das migrações 1 e 2 como era no PR 2 (src/banco.js em 4623b8f), com as colunas de medição escritas por extenso.
const MEDIDAS = ['custo_api_usd REAL', 'entrada INTEGER', 'cache_lido INTEGER', 'cache_gravado INTEGER', 'saida INTEGER']
  .flatMap((coluna) => [`${coluna} NOT NULL`, `${coluna.replace(' ', '_turno ')} NOT NULL`]).join(', ');
const BANCO_DO_PR2 = `
  CREATE TABLE demanda (id TEXT PRIMARY KEY, titulo TEXT NOT NULL, pasta TEXT NOT NULL, projeto TEXT NOT NULL,
    criada_em INTEGER NOT NULL, concluida_em INTEGER);
  CREATE TABLE sessao (id TEXT PRIMARY KEY, demanda_id TEXT NOT NULL REFERENCES demanda(id), modo TEXT NOT NULL,
    maquina TEXT NOT NULL, modelo TEXT NOT NULL, cwd TEXT NOT NULL, aberta_em INTEGER NOT NULL, encerrada_em INTEGER);
  CREATE TABLE turno (id INTEGER PRIMARY KEY AUTOINCREMENT, sessao_id TEXT NOT NULL REFERENCES sessao(id), fim INTEGER NOT NULL,
    duracao_ms INTEGER NOT NULL, resultado TEXT NOT NULL, ${MEDIDAS});
  CREATE INDEX turno_por_sessao ON turno(sessao_id, id);
  CREATE TABLE turno_modelo (turno_id INTEGER NOT NULL REFERENCES turno(id), modelo TEXT NOT NULL, ${MEDIDAS}, PRIMARY KEY (turno_id, modelo));
  CREATE TABLE pasta_vista (maquina TEXT NOT NULL, caminho TEXT NOT NULL, nome TEXT NOT NULL, vista_em INTEGER NOT NULL,
    PRIMARY KEY (maquina, caminho));
  PRAGMA user_version = 2;`;

test('a migração 3 sobre um banco do PR 2 guarda os dados e dá modo livre ao turno antigo; reabrir não muda nada', () => {
  const dir = mkdtempSync(join(tmpdir(), 'painel-banco-v2-'));
  const arquivo = join(dir, 'painel.db');
  try {
    const antigo = new DatabaseSync(arquivo);
    antigo.exec(BANCO_DO_PR2);
    antigo.prepare('INSERT INTO demanda (id, titulo, pasta, projeto, criada_em) VALUES (?, ?, ?, ?, ?)')
      .run(DEMANDA.id, DEMANDA.titulo, DEMANDA.pasta, DEMANDA.projeto, DEMANDA.criadaEm);
    antigo.prepare('INSERT INTO sessao (id, demanda_id, modo, maquina, modelo, cwd, aberta_em) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(SESSAO.id, SESSAO.demandaId, SESSAO.modo, SESSAO.maquina, SESSAO.modelo, SESSAO.cwd, SESSAO.abertaEm);
    antigo.prepare(`INSERT INTO turno (sessao_id, fim, duracao_ms, resultado, custo_api_usd, custo_api_usd_turno, entrada, entrada_turno,
      cache_lido, cache_lido_turno, cache_gravado, cache_gravado_turno, saida, saida_turno) VALUES ('s1', 1, 900, 'success', 0.3, 0.3, 100, 100, 0, 0, 0, 0, 20, 20)`).run();
    antigo.close();

    const verifica = (banco) => {
      assert.deepEqual(banco.demanda('d1'), { ...DEMANDA, concluidaEm: null, spec: null, ficha: null, cliente: null });
      assert.deepEqual(banco.sessao('s1'), { ...SESSAO, encerradaEm: null, propostaModo: null, propostaMotivo: null, acaoId: null, worktree: null, branch: null, base: null, limpeza: null, limpezaMotivo: null, limpezaEm: null, principalId: null, titulo: null, ticket: null, origem: null, remota: null, remotaInfo: null });
      const { ultimo } = banco.medicao('s1');
      assert.equal(ultimo.modo, 'livre');
      assert.equal(ultimo.duracaoMs, 900);
      assert.equal(ultimo.custo, 0.3);
      assert.equal(ultimo.entrada, 100);
      assert.equal(ultimo.saida, 20);
    };
    const versao = () => {
      const db = new DatabaseSync(arquivo);
      const { user_version: v } = db.prepare('PRAGMA user_version').get();
      db.close();
      return v;
    };
    createBanco({ arquivo });
    assert.equal(versao(), MIGRACOES.length);
    verifica(createBanco({ arquivo }));
    assert.equal(versao(), MIGRACOES.length);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a migração 5 começa o cadastro do zero: os projetos da semente saem, as demandas ficam', () => {
  const dir = mkdtempSync(join(tmpdir(), 'painel-banco-v5-'));
  const arquivo = join(dir, 'painel.db');
  try {
    const antigo = new DatabaseSync(arquivo);
    antigo.exec(BANCO_DO_PR2);
    antigo.prepare('INSERT INTO pasta_vista (maquina, caminho, nome, vista_em) VALUES (?, ?, ?, ?)').run('mac', '/u/dev/Loja', 'Loja', 10);
    antigo.prepare('INSERT INTO demanda (id, titulo, pasta, projeto, criada_em) VALUES (?, ?, ?, ?, ?)').run('d9', 'x', '/u/dev/api', 'api', 30);
    antigo.close();
    const banco = createBanco({ arquivo });
    assert.deepEqual(banco.cadastro(), []);
    assert.equal(banco.demanda('d9').projeto, 'api');
    assert.equal(banco.pastasVistas().length, 1);
    banco.fechar();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

const LOJA = Object.freeze({
  nome: 'Loja', cliente: 'Gflex', pastas: { mac: '/u/dev/Loja', 'vps-dev': '/home/dev/projects/loja' },
  repositorios: ['loja-api', 'loja-web'], apelidos: ['loja-hml'],
});

test('salvarProjeto cria com as pastas e os nomes; projeto(nome) não diferencia maiúsculas', () => {
  const banco = createBanco({ arquivo: ':memory:' });
  banco.salvarProjeto(null, LOJA, 10);
  assert.deepEqual(banco.projeto('LOJA'), {
    nome: 'Loja', cliente: 'Gflex', escondido: false, criadoEm: 10, mudadoEm: 10,
    pastas: { mac: '/u/dev/Loja', 'vps-dev': '/home/dev/projects/loja' },
    repositorios: ['loja-api', 'loja-web'], apelidos: ['loja-hml'],
  });
  assert.equal(banco.projeto('nao-existe'), null);
  assert.deepEqual(banco.cadastro().map((p) => p.nome), ['Loja']);
});

test('salvarProjeto troca as pastas e os nomes, e renomear leva as demandas (só a grafia também)', () => {
  const banco = createBanco({ arquivo: ':memory:' });
  banco.salvarProjeto(null, LOJA, 10);
  banco.criarDemanda({ id: 'd1', titulo: 'Velha', pasta: '/u/dev/Loja', projeto: 'loja', criadaEm: 5 });
  banco.salvarProjeto('loja', { ...LOJA, nome: 'loja', escondido: true, pastas: { mac: '/u/dev/Loja' }, apelidos: [] }, 20);
  assert.deepEqual(banco.projeto('Loja'), {
    nome: 'loja', cliente: 'Gflex', escondido: true, criadoEm: 10, mudadoEm: 20,
    pastas: { mac: '/u/dev/Loja' }, repositorios: ['loja-api', 'loja-web'], apelidos: [],
  });
  banco.salvarProjeto('loja', { ...LOJA, nome: 'mercado', pastas: { mac: '/u/dev/Loja' } }, 30);
  assert.equal(banco.projeto('loja'), null);
  assert.deepEqual(banco.projeto('mercado').pastas, { mac: '/u/dev/Loja' });
  assert.deepEqual(banco.projeto('mercado').repositorios, ['loja-api', 'loja-web']);
  assert.equal(banco.demanda('d1').projeto, 'mercado');
  assert.deepEqual(banco.demandasDoProjeto('MERCADO').map((d) => d.id), ['d1']);
});

test('maiúscula com acento: renomear leva a demanda gravada em minúscula, e a busca e a atividade a acham', () => {
  const banco = createBanco({ arquivo: ':memory:' });
  banco.salvarProjeto(null, { ...LOJA, nome: 'Órion', pastas: { mac: '/u/dev/orion' }, repositorios: [], apelidos: [] }, 10);
  banco.criarDemanda({ id: 'd1', titulo: 'x', pasta: '/u/dev/orion', projeto: 'órion', criadaEm: 5 });
  assert.deepEqual(banco.demandasDoProjeto('ÓRION').map((d) => d.id), ['d1']);
  assert.deepEqual(banco.ultimaAtividadePorProjeto(), { órion: 5 });
  banco.salvarProjeto('Órion', { ...LOJA, nome: 'Vega', pastas: { mac: '/u/dev/orion' }, repositorios: [], apelidos: [] }, 20);
  assert.equal(banco.demanda('d1').projeto, 'Vega');
});

test('salvarProjeto: o banco recusa a mesma pasta e o mesmo nome em dois projetos, e não grava nada', () => {
  const banco = createBanco({ arquivo: ':memory:' });
  banco.salvarProjeto(null, LOJA, 10);
  const site = { nome: 'site', cliente: null, pastas: { mac: '/u/dev/site' }, repositorios: [], apelidos: [] };
  assert.throws(() => banco.salvarProjeto(null, { ...site, pastas: { mac: '/u/dev/Loja' } }, 20), /UNIQUE/);
  assert.throws(() => banco.salvarProjeto(null, { ...site, apelidos: ['LOJA-API'] }, 20), /UNIQUE/);
  assert.deepEqual(banco.cadastro().map((p) => p.nome), ['Loja']);
  banco.salvarProjeto(null, { ...site, pastas: { 'vps-dev': '/u/dev/Loja' } }, 20);
  assert.deepEqual(banco.cadastro().map((p) => p.nome), ['Loja', 'site'], 'a mesma pasta em outra máquina pode');
  banco.criarDemanda({ id: 'd1', titulo: 'Velha', pasta: '/u/dev/Loja', projeto: 'Loja', criadaEm: 5 });
  assert.throws(() => banco.salvarProjeto('Loja', { ...LOJA, nome: 'mercado', pastas: { 'vps-dev': '/u/dev/Loja' } }, 30), /UNIQUE/);
  assert.equal(banco.demanda('d1').projeto, 'Loja', 'renomear que falha no meio volta tudo, a demanda também');
});

test('apagarProjeto tira as pastas e os nomes; as demandas guardam o texto e voltam com o mesmo nome', () => {
  const banco = createBanco({ arquivo: ':memory:' });
  banco.salvarProjeto(null, LOJA, 10);
  banco.criarDemanda({ id: 'd1', titulo: 'Velha', pasta: '/u/dev/Loja', projeto: 'Loja', criadaEm: 5 });
  assert.equal(banco.apagarProjeto('LOJA'), true);
  assert.equal(banco.apagarProjeto('loja'), false);
  assert.deepEqual(banco.cadastro(), []);
  banco.salvarProjeto(null, { ...LOJA, apelidos: [] }, 30);
  assert.deepEqual(banco.projeto('loja').apelidos, [], 'os nomes de antes não sobraram');
  assert.deepEqual(banco.demandasDoProjeto('loja').map((d) => d.id), ['d1']);
});

test('demandas do projeto sem diferença de maiúsculas; abertas de todos; a última atividade por projeto', () => {
  const banco = novo();
  banco.criarDemanda({ id: 'd2', titulo: 'Outra', pasta: '/u/dev/Loja', projeto: 'Loja', criadaEm: 1500 });
  banco.criarDemanda({ id: 'd3', titulo: 'Site', pasta: '/u/dev/site', projeto: 'site', criadaEm: 1200 });
  banco.concluirDemanda('d3', 1300);
  assert.deepEqual(banco.demandasDoProjeto('LOJA').map((d) => d.id), ['d2', 'd1'], 'da mais nova para a mais velha');
  assert.deepEqual(banco.demandasAbertas().map((d) => d.id).sort(), ['d1', 'd2']);
  banco.gravarEntrega({ demandaId: 'd1', sessaoId: 's1', modo: 'investigacao', tipo: 'achados', texto: 'x', criadaEm: 4000 });
  banco.ligar({ sessaoId: 'fora-1', demandaId: 'd3', maquina: 'mac', titulo: 'Sessão do app', ligadaEm: 5000 });
  assert.deepEqual(banco.ultimaAtividadePorProjeto(), { loja: 4000, site: 5000 });
});

test('ligação: ligar, ler, listar da demanda, desligar; a demanda nova com a ligação numa transação só', () => {
  const banco = novo();
  const ligacao = { sessaoId: 'fora-1', demandaId: 'd1', maquina: 'mac', titulo: 'ajusta o relatório', ligadaEm: 3000 };
  banco.ligar(ligacao);
  assert.deepEqual(banco.ligacaoDe('fora-1'), ligacao);
  assert.throws(() => banco.ligar({ ...ligacao, ligadaEm: 3100 }), /UNIQUE|PRIMARY/);
  assert.throws(() => banco.ligar({ ...ligacao, sessaoId: 'fora-2', demandaId: 'nao-existe' }), /FOREIGN KEY/);
  assert.deepEqual(banco.ligacoesDaDemanda('d1'), [ligacao]);
  assert.equal(banco.desligar('fora-1'), true);
  assert.equal(banco.desligar('fora-1'), false);
  assert.equal(banco.ligacaoDe('fora-1'), null);

  const demanda = { id: 'd2', titulo: 'Da sessão', pasta: '/u/dev/loja', projeto: 'loja', criadaEm: 3500 };
  banco.criarDemandaLigada(demanda, { ...ligacao, demandaId: 'd2', ligadaEm: 3500 });
  assert.equal(banco.demanda('d2').titulo, 'Da sessão');
  assert.equal(banco.ligacaoDe('fora-1').demandaId, 'd2');
  banco.ligar({ ...ligacao, sessaoId: 'fora-2', demandaId: 'd2' });
  assert.throws(() => banco.criarDemandaLigada({ ...demanda, id: 'd3' }, { ...ligacao, sessaoId: 'fora-2', demandaId: 'd3' }), /UNIQUE|PRIMARY/);
  assert.equal(banco.demanda('d3'), null, 'a ligação falhou: a demanda não fica');
});

const BETA = { nome: 'BETA', cliente: 'Onebeat', escondido: false, pastas: { mac: '/u/onebeat/jaguar-beta' }, repositorios: [], apelidos: [] };
const INTRANET = { nome: 'Intranet', cliente: 'OAB', escondido: false, pastas: { mac: '/u/oab/intranet' }, repositorios: ['back', 'front'], apelidos: [] };

test('chaves da Mesa (migração 6): gravar cria com a próxima ordem, gravar de novo muda só o que veio', () => {
  const banco = createBanco({ arquivo: ':memory:' });
  banco.salvarProjeto(null, BETA, 1);
  banco.salvarProjeto(null, INTRANET, 1);
  assert.deepEqual(banco.chavesDaMesa(), []);
  banco.salvarChavesDaMesa({ projeto: 'BETA', repositorio: '', naMesa: true });
  banco.salvarChavesDaMesa({ projeto: 'Intranet', repositorio: 'front', naMesa: true, vigiado: true });
  banco.salvarChavesDaMesa({ projeto: 'beta', repositorio: '', vigiado: true, auto: false });
  assert.deepEqual(banco.chavesDaMesa(), [
    { projeto: 'BETA', repositorio: '', naMesa: true, vigiado: true, auto: false, ordem: 1 },
    { projeto: 'Intranet', repositorio: 'front', naMesa: true, vigiado: true, auto: true, ordem: 2 },
  ]);
  banco.salvarChavesDaMesa({ projeto: 'Intranet', repositorio: 'FRONT', ordem: 0 });
  assert.equal(banco.chavesDaMesa().find((c) => c.repositorio === 'front').ordem, 0, 'o repositório não diferencia maiúsculas');
  assert.throws(() => banco.salvarChavesDaMesa({ projeto: 'Sumiu', repositorio: '', naMesa: true }), /FOREIGN KEY/);
});

test('chaves da Mesa: renomear o projeto (até só a grafia) leva as chaves; apagar tira; as órfãs saem pelo projeto', () => {
  const banco = createBanco({ arquivo: ':memory:' });
  banco.salvarProjeto(null, BETA, 1);
  banco.salvarProjeto(null, INTRANET, 1);
  banco.salvarChavesDaMesa({ projeto: 'BETA', repositorio: '', naMesa: true });
  banco.salvarChavesDaMesa({ projeto: 'Intranet', repositorio: 'back', naMesa: true });
  banco.salvarChavesDaMesa({ projeto: 'Intranet', repositorio: 'front', naMesa: true });
  // Só a grafia: o NOCASE não dispara o CASCADE e a chave fica com a grafia velha, que a Mesa acha sem maiúsculas.
  banco.salvarProjeto('BETA', { ...BETA, nome: 'Beta' }, 2);
  assert.deepEqual(banco.chavesDaMesa().map((c) => c.projeto.toLowerCase()), ['beta', 'intranet', 'intranet']);
  banco.salvarProjeto('Beta', { ...BETA, nome: 'JAGUAR BETA' }, 3);
  assert.deepEqual(banco.chavesDaMesa().map((c) => c.projeto), ['JAGUAR BETA', 'Intranet', 'Intranet']);
  assert.equal(banco.limparChavesDaMesa('intranet', ['front']), 1);
  assert.deepEqual(banco.chavesDaMesa().map((c) => c.repositorio), ['', 'front']);
  banco.apagarProjeto('JAGUAR BETA');
  assert.deepEqual(banco.chavesDaMesa().map((c) => c.projeto), ['Intranet']);
});

test('a migração 9 reconstrói a sessão com dono: as sessões de um banco na versão 8 ficam com todos os campos', () => {
  const dir = mkdtempSync(join(tmpdir(), 'painel-banco-v8-'));
  const arquivo = join(dir, 'painel.db');
  try {
    const antigo = new DatabaseSync(arquivo);
    antigo.exec('PRAGMA foreign_keys = ON;');
    MIGRACOES.slice(0, 8).forEach((sql) => antigo.exec(sql));
    antigo.exec('PRAGMA user_version = 8;');
    antigo.prepare('INSERT INTO demanda (id, titulo, pasta, projeto, criada_em) VALUES (?, ?, ?, ?, ?)')
      .run(DEMANDA.id, DEMANDA.titulo, DEMANDA.pasta, DEMANDA.projeto, DEMANDA.criadaEm);
    const sessoes = [
      { ...SESSAO, encerradaEm: null, propostaModo: null, propostaMotivo: null },
      { ...SESSAO, id: 's2', modo: 'investigacao', abertaEm: 2100, encerradaEm: null, propostaModo: 'analise', propostaMotivo: 'achei a causa' },
      { ...SESSAO, id: 's3', maquina: 'vps-dev', modelo: 'haiku', abertaEm: 2200, encerradaEm: 2500, propostaModo: null, propostaMotivo: null },
    ];
    const insere = antigo.prepare(`INSERT INTO sessao (id, demanda_id, modo, maquina, modelo, cwd, aberta_em, encerrada_em,
      proposta_modo, proposta_motivo) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    sessoes.forEach((s) => insere.run(s.id, s.demandaId, s.modo, s.maquina, s.modelo, s.cwd, s.abertaEm, s.encerradaEm, s.propostaModo, s.propostaMotivo));
    antigo.prepare(`INSERT INTO entrega (demanda_id, sessao_id, modo, tipo, texto, criada_em) VALUES ('d1', 's2', 'investigacao', 'achados', 'x', 2300)`).run();
    antigo.close();

    const banco = createBanco({ arquivo });
    assert.deepEqual(banco.sessoesDaDemanda('d1'), sessoes.map((s) => ({ ...s, acaoId: null, worktree: null, branch: null, base: null, limpeza: null, limpezaMotivo: null, limpezaEm: null, principalId: null, titulo: null, ticket: null, origem: null, remota: null, remotaInfo: null })));
    assert.equal(banco.ultimaEntrega('d1').sessaoId, 's2');
    banco.fechar();
    const db = new DatabaseSync(arquivo);
    assert.equal(db.prepare('PRAGMA user_version').get().user_version, MIGRACOES.length);
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
    db.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a sessão tem um dono só: Demanda ou Ação; a da Ação não entra nas sessões de nenhuma Demanda', () => {
  const banco = novo();
  const { id, demandaId, ...resto } = SESSAO;
  assert.throws(() => banco.criarSessao({ ...resto, id: 's5', acaoId: 'a1' }), /FOREIGN KEY/);
  banco.registrarAcao(ACAO, 'pedida por você no Mac');
  assert.throws(() => banco.criarSessao({ ...resto, id: 's2' }), /CHECK/);
  assert.throws(() => banco.criarSessao({ ...resto, id: 's3', demandaId, acaoId: 'a1' }), /CHECK/);
  banco.criarSessao({ ...resto, id: 's4', acaoId: 'a1' });
  assert.equal(banco.sessao('s4').acaoId, 'a1');
  assert.equal(banco.sessao('s4').demandaId, null);
  assert.deepEqual(banco.sessoesDaDemanda('d1').map((s) => s.id), [id]);
});

test('a Ação nasce com o primeiro evento, e cada transição grava de, para, quando e por quê', () => {
  const banco = novo();
  banco.registrarAcao(ACAO, 'pedida por você no Mac');
  banco.transitarAcao('a1', { estado: 'executando', maquina: 'vps-dev' }, { em: 6000, de: 'registrada', para: 'executando', porQue: 'a sessão abriu' });
  const a = banco.lerAcao('a1');
  assert.equal(a.estado, 'executando');
  assert.equal(a.maquina, 'vps-dev');
  assert.deepEqual(a.changes, [{ change: 1185, pr: 1184 }]);
  assert.deepEqual(a.contexto, { prod: 1185 });
  assert.deepEqual(banco.historicoDaAcao('a1'), [
    { em: 5000, de: null, para: 'registrada', porQue: 'pedida por você no Mac', regra: null },
    { em: 6000, de: 'registrada', para: 'executando', porQue: 'a sessão abriu', regra: null },
  ]);
  assert.deepEqual(banco.acoesEmCurso().map((x) => x.id), ['a1']);
  banco.transitarAcao('a1', { estado: 'validada' }, { em: 7000, de: 'confirmando', para: 'validada', porQue: 'ok' });
  assert.deepEqual(banco.acoesEmCurso(), []);
  assert.throws(() => banco.transitarAcao('a1', { estado: 'resolvida' }), /pede o evento/);
  assert.equal(banco.lerAcao('a1').estado, 'validada');
  assert.throws(() => banco.registrarAcao({ ...ACAO, id: 'a2', estado: 'rodando' }, 'x'), /CHECK/);
  assert.equal(banco.lerAcao('a2'), null);
});

test('o relógio do prazo muda sem evento e só nos campos do prazo; a Ação refeita aponta a nova', () => {
  const banco = novo();
  banco.registrarAcao(ACAO, 'pedida por você no Mac');
  banco.ajustarPrazo('a1', { prazoAte: 9000, prazoParadoEm: 8000, estado: 'validada' });
  const a = banco.lerAcao('a1');
  assert.equal(a.prazoAte, 9000);
  assert.equal(a.prazoParadoEm, 8000);
  assert.equal(a.estado, 'registrada', 'o estado só muda por transição');
  assert.equal(banco.historicoDaAcao('a1').length, 1);
  assert.equal(banco.refeitaPor('a1'), null);
  banco.registrarAcao({ ...ACAO, id: 'a2', refeitaDe: 'a1' }, 'tentar de novo');
  assert.equal(banco.refeitaPor('a1'), 'a2');
});

test('a migração 10 arquiva a mesa_acao: a esperando e a rodando viram canceladas com o resumo; a terminada fica', () => {
  const dir = mkdtempSync(join(tmpdir(), 'painel-banco-v9-'));
  const arquivo = join(dir, 'painel.db');
  try {
    const antigo = new DatabaseSync(arquivo);
    MIGRACOES.slice(0, 9).forEach((sql) => antigo.exec(sql));
    antigo.exec(`PRAGMA user_version = 9;
      INSERT INTO projeto (nome, criado_em) VALUES ('BETA', 1);
      INSERT INTO mesa_acao (id, projeto, acao, estado, pedida_em) VALUES ('e', 'BETA', 'review', 'esperando', 1), ('r', 'BETA', 'train', 'rodando', 2);
      INSERT INTO mesa_acao (id, projeto, acao, estado, pedida_em, terminada_em, resumo) VALUES ('t', 'BETA', 'review', 'terminada', 3, 4, 'feito');`);
    antigo.close();
    createBanco({ arquivo }).fechar();
    const db = new DatabaseSync(arquivo);
    const linhas = db.prepare('SELECT id, estado, resumo, terminada_em AS fim FROM mesa_acao ORDER BY id').all();
    assert.deepEqual(linhas.map((l) => [l.id, l.estado, l.resumo]), [
      ['e', 'cancelada', 'a Mesa passou a usar Ações'],
      ['r', 'cancelada', 'a Mesa passou a usar Ações; a sessão segue aberta'],
      ['t', 'terminada', 'feito'],
    ]);
    assert.ok(linhas[0].fim > 1_700_000_000_000);
    assert.equal(linhas[2].fim, 4);
    db.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a transição para Divergência grava a regra na Ação e no histórico; sair dela não apaga a regra', () => {
  const banco = novo();
  banco.registrarAcao(ACAO, 'pedida por você no Mac');
  assert.equal(banco.lerAcao('a1').regra, null);
  banco.transitarAcao('a1', { estado: 'divergencia', motivo: 'a pasta não existe', regra: 'falhou' },
    { em: 6000, de: 'registrada', para: 'divergencia', porQue: 'não abriu: a pasta não existe', regra: 'falhou' });
  assert.equal(banco.lerAcao('a1').regra, 'falhou');
  assert.deepEqual(banco.historicoDaAcao('a1').map((e) => e.regra), [null, 'falhou']);
  assert.equal(banco.eventosDeAcoesDesde(0, 10).at(-1).regra, 'falhou');
  banco.transitarAcao('a1', { estado: 'resolvida', nota: 'x' }, { em: 7000, de: 'divergencia', para: 'resolvida', porQue: 'dada por resolvida: x' });
  assert.equal(banco.lerAcao('a1').regra, 'falhou');
  assert.equal(banco.historicoDaAcao('a1').at(-1).regra, null);
});

test('a migração 14 deixa a Divergência antiga sem regra, e ela sai normalmente', () => {
  const dir = mkdtempSync(join(tmpdir(), 'painel-banco-v13-'));
  const arquivo = join(dir, 'painel.db');
  try {
    const antigo = new DatabaseSync(arquivo);
    MIGRACOES.slice(0, 13).forEach((sql) => antigo.exec(sql));
    antigo.exec(`PRAGMA user_version = 13;
      INSERT INTO acao (id, projeto, tipo, changes, titulo, estado, motivo, quem, pedida_em) VALUES ('v', 'BETA', 'review', '[]', 'Review', 'divergencia', 'a pasta não existe', 'mac', 1);
      INSERT INTO acao_evento (acao_id, em, de, para, por_que) VALUES ('v', 1, NULL, 'registrada', 'pedida'), ('v', 2, 'registrada', 'divergencia', 'não abriu');`);
    antigo.close();
    const banco = createBanco({ arquivo });
    assert.equal(banco.lerAcao('v').regra, null);
    assert.deepEqual(banco.historicoDaAcao('v').map((e) => e.regra), [null, null]);
    banco.transitarAcao('v', { estado: 'resolvida', nota: 'x' }, { em: 3, de: 'divergencia', para: 'resolvida', porQue: 'dada por resolvida: x' });
    assert.equal(banco.lerAcao('v').estado, 'resolvida');
    banco.fechar();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a migração 18 (#233) faz de cada cliente em texto um Cliente cadastrado, sem diferença de maiúsculas', () => {
  const dir = mkdtempSync(join(tmpdir(), 'painel-banco-v17-'));
  const arquivo = join(dir, 'painel.db');
  try {
    const antigo = new DatabaseSync(arquivo);
    MIGRACOES.slice(0, 17).forEach((sql) => antigo.exec(sql));
    antigo.exec('PRAGMA user_version = 17;');
    const insere = antigo.prepare('INSERT INTO projeto (nome, cliente, criado_em) VALUES (?, ?, ?)');
    [['intranet', 'OAB-RJ', 30], ['convenios', 'oab-rj', 20], ['jaguar', 'Onebeat', 40], ['garmin', null, 50], ['vazio', '', 60]]
      .forEach(([nome, cliente, em]) => insere.run(nome, cliente, em));
    antigo.close();

    const banco = createBanco({ arquivo });
    assert.deepEqual(banco.clientes().map((c) => [c.nome.toLowerCase(), c.criadoEm]), [['oab-rj', 20], ['onebeat', 40]]);
    const nomes = new Set(banco.clientes().map((c) => c.nome));
    const cadastro = Object.fromEntries(banco.cadastro().map((p) => [p.nome, p.cliente]));
    assert.ok(nomes.has(cadastro.intranet) && cadastro.intranet === cadastro.convenios, 'os dois apontam para o mesmo Cliente');
    assert.equal(cadastro.jaguar, 'Onebeat');
    assert.equal(cadastro.garmin, null);
    assert.equal(cadastro.vazio, null);
    banco.fechar();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('Clientes: criar, renomear (os projetos vão junto) e apagar; o nome não diferencia maiúsculas', () => {
  const banco = createBanco({ arquivo: ':memory:' });
  banco.salvarCliente(null, 'Gflex', 10);
  banco.salvarCliente(null, 'OAB-RJ', 11);
  assert.throws(() => banco.salvarCliente(null, 'gflex', 12), /UNIQUE/);
  banco.salvarProjeto(null, LOJA, 13);
  assert.deepEqual(banco.cliente('GFLEX'), { nome: 'Gflex', criadoEm: 10, mudadoEm: 10 });
  banco.salvarCliente('gflex', 'GFLEX Dev', 20);
  assert.deepEqual(banco.cliente('gflex dev'), { nome: 'GFLEX Dev', criadoEm: 10, mudadoEm: 20 });
  assert.equal(banco.projeto('Loja').cliente, 'GFLEX Dev');
  assert.equal(banco.cliente('Gflex'), null);
  assert.equal(banco.apagarCliente('gflex dev'), false, 'o Cliente com projeto não sai');
  assert.equal(banco.cliente('GFLEX Dev').nome, 'GFLEX Dev');
  assert.equal(banco.apagarCliente('oab-rj'), true);
  assert.equal(banco.apagarCliente('oab-rj'), false);
  assert.deepEqual(banco.clientes().map((c) => c.nome), ['GFLEX Dev']);
});
