// test/mesa-rotas.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createBanco } from '../src/banco.js';
import { sendJson } from '../src/http.js';
import { createMedicao } from '../src/mesa-medicao.js';
import { raiasDaMesa } from '../src/mesa-raias.js';
import { createMesaRoutes } from '../src/mesa-rotas.js';

const TOKEN = 'token-de-teste';
const PLUGIN = '/u/.claude/plugins/cache/onebeat/jaguar-plus/0.49.2';
const MAQUINAS = [{ id: 'mac', nome: 'Mac', tipo: 'mac' }, { id: 'vps-dev', nome: 'vps-dev', tipo: 'linux', ssh: 'vps-dev' }];
const FILA = JSON.stringify({ souRevisor: true, urlRepo: 'https://github.com/onebeatco/jaguar-beta', mesa: { revisar: [], publicarHml: [], publicarProd: [], comAutores: [], alerta: [] } });
const FICHA = JSON.stringify({ state: { state: '5', label: 'aprovada, esperando a Release de Staging', trilha: { passos: [] } }, obs: { events: [], prs: [] } });

const passoDoPlano = (prod, hml, extra = {}) => ({ prod, hml, titulo: `PR ${prod}`, autor: 'ana', state: '5', desde: '2026-12-10T10:00:00Z', ...extra });
const PLANO = JSON.stringify({
  em_curso: [passoDoPlano(1071, 1070, { state: '5c', passo: 'follow' })],
  ordem: [passoDoPlano(825, 1214), passoDoPlano(735, 736, { encosta: true })],
  espera: [passoDoPlano(542, 554, { espera: { em_espera: true } })],
  motivo: null,
});
const FICHA_EM_CURSO = JSON.stringify({
  state: { state: '5c', warnings: [{ code: 'pipeline_failed', msg: 'O Pipeline de Staging falhou' }, { code: 'outro', msg: 'x' }] },
  obs: { prs: [{ number: 1070, pipeline: { execucoes: [{ workflow: 'staging-frontend', status: 'completed', conclusao: 'failure', url: 'https://ci/p/17' }] } }] },
});

/** Servidor de verdade com as rotas da Mesa, banco em memória, medição de verdade e runner falso. */
async function montar(t, { launch = true, respostas = {}, mesaAcoes = null, motorDisponivel = () => true, agora = Date.now, woodpecker } = {}) {
  const banco = createBanco({ arquivo: ':memory:' });
  banco.salvarProjeto(null, { nome: 'BETA', cliente: null, pastas: { mac: '/m/jaguar-beta', 'vps-dev': '/home/dev/projects/jaguar-beta' }, repositorios: [], apelidos: [] }, 1);
  banco.salvarProjeto(null, { nome: 'Hering', cliente: null, pastas: { mac: '/m/hering' }, repositorios: ['hering-beta', 'hering-front'], apelidos: [] }, 1);
  banco.salvarChavesDaMesa({ projeto: 'BETA', repositorio: '', naMesa: true });
  const dir = mkdtempSync(join(tmpdir(), 'mesa-rotas-'));
  const scripts = [];
  const run = async (maquina, script) => {
    scripts.push([maquina.id, script]);
    const qual = ['installed_plugins.json', '.claude-plugin/plugin.json', 'flow-train-collect', 'flow-queue', 'step-session', 'rascunho.sh', 'whoami', 'flow.sh']
      .find((trecho) => script.includes(trecho));
    const resposta = respostas[qual]?.(script);
    if (resposta instanceof Error) throw resposta;
    return resposta ?? {
      'installed_plugins.json': JSON.stringify({ plugins: { jp: [{ installPath: PLUGIN, version: '0.49.2' }] } }),
      '.claude-plugin/plugin.json': `== ${PLUGIN}\n{"name":"jp","version":"0.49.2"}\n`,
      'flow-queue': FILA,
      'step-session': '{"sessions":[]}',
      'rascunho.sh': '[]',
      whoami: 'host mac\nyou    : @eu\nsaida 0\n',
      'flow.sh': FICHA,
      'flow-train-collect': PLANO,
    }[qual];
  };
  const raias = () => raiasDaMesa(banco.cadastro(), banco.chavesDaMesa());
  const medicao = createMedicao({ raias, maquinas: () => MAQUINAS, run, pastaExiste: async (m) => m === 'mac', dir, agora });
  let mudou = 0;
  const routes = createMesaRoutes({
    banco,
    cadastro: () => banco.cadastro(),
    raias,
    medicao,
    maquinas: () => MAQUINAS,
    corDe: () => 3,
    temTopologia: (clone) => clone !== '/m/hering/hering-front',
    aoMudarChaves: () => { mudou += 1; },
    isOn: (chave) => chave === 'launch' && launch,
    hasToken: (req) => req.headers.authorization === `Bearer ${TOKEN}`,
    mesaAcoes,
    motorDisponivel,
    woodpecker,
  });
  const server = createServer((req, res) => {
    routes.handle(req, res, new URL(req.url, 'http://x')).then((tratou) => { if (!tratou) sendJson(res, 404, { success: false, error: 'rota não existe' }); });
  });
  await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  t.after(() => new Promise((resolve) => {
    rmSync(dir, { recursive: true, force: true });
    server.closeAllConnections();
    server.close(resolve);
  }));
  const base = `http://127.0.0.1:${server.address().port}`;
  const pedir = async (caminho, { token = TOKEN, corpo } = {}) => {
    const resposta = await fetch(base + caminho, {
      method: corpo ? 'POST' : 'GET',
      headers: { ...(token && { Authorization: `Bearer ${token}` }), ...(corpo && { 'Content-Type': 'application/json' }) },
      ...(corpo && { body: JSON.stringify(corpo) }),
    });
    return { status: resposta.status, body: await resposta.json() };
  };
  return { pedir, banco, medicao, scripts, fichas: () => scripts.filter(([, s]) => s.includes('flow.sh')), mudou: () => mudou };
}

test('GET /api/mesa: pede o token, não o launch, e sem o launch não devolve caminho de máquina', async (t) => {
  const app = await montar(t, { launch: false });
  assert.equal((await app.pedir('/api/mesa', { token: null })).status, 401);
  app.medicao.pedir('BETA');
  await app.medicao.ocioso();
  const { status, body } = await app.pedir('/api/mesa');
  assert.equal(status, 200);
  const [beta] = body.data.raias;
  assert.deepEqual([beta.id, beta.nome, beta.cor, beta.vigiado, beta.auto], ['BETA', 'BETA', 3, false, true]);
  assert.equal(beta.repositorio, '', 'o repositório da raia, para gravar a ordem pelo POST /api/mesa/chaves');
  assert.deepEqual(beta.semClone, [{ maquina: 'vps-dev', caminho: null }]);
  assert.deepEqual(body.data.maquinas, [{ id: 'mac', nome: 'Mac' }, { id: 'vps-dev', nome: 'vps-dev' }]);
  assert.deepEqual(body.data.plugin, { versao: '0.49.2', serve: true });
  assert.equal(body.data.woodpecker, false, 'sem o token do Woodpecker: a gaveta não mostra o Reexecutar');
  assert.equal(body.data.podeMedir, false);
  assert.doesNotMatch(JSON.stringify(body), /\/m\/|\/home\/|\/u\//, 'nenhum caminho');
  const comLaunch = await montar(t);
  comLaunch.medicao.pedir('BETA');
  await comLaunch.medicao.ocioso();
  assert.deepEqual((await comLaunch.pedir('/api/mesa')).body.data.raias[0].semClone, [{ maquina: 'vps-dev', caminho: '/home/dev/projects/jaguar-beta' }]);
});

test('GET /api/mesa: no meio de uma medição, com a Fila nova e os rascunhos velhos, as recentes vêm desde a leitura das máquinas', async (t) => {
  let relogio = 1_000;
  let segurar = null;
  const desdes = [];
  const mesaAcoes = { ...acoesFalsas(), recentesDaRaia: (r, desde) => { desdes.push(desde); return []; } };
  const respostas = { 'rascunho.sh': () => (segurar ? segurar.promise : '[]') };
  const app = await montar(t, { mesaAcoes, respostas, agora: () => (relogio += 1_000) });
  app.medicao.pedir('BETA');
  await app.medicao.ocioso();
  const { passosEm } = app.medicao.estado('BETA');
  assert.ok(passosEm > 0, 'o estado da raia diz quando as máquinas foram lidas');
  // A segunda medição lê a Fila e para nos rascunhos: a leitura é nova, os rascunhos ainda são os da primeira.
  segurar = Promise.withResolvers();
  app.medicao.pedir('BETA');
  while (app.medicao.estado('BETA').leitura.em < passosEm) await new Promise((r) => { setImmediate(r); });
  await app.pedir('/api/mesa');
  assert.equal(desdes.at(-1), passosEm, 'o corte é a leitura mais velha, não a Fila nova');
  segurar.resolve('[]');
  await app.medicao.ocioso();
});

test('POST /api/mesa/medir: o launch, a raia pelo id e as velhas', async (t) => {
  const sem = await montar(t, { launch: false });
  assert.equal((await sem.pedir('/api/mesa/medir', { corpo: {} })).status, 403);
  const app = await montar(t);
  assert.equal((await app.pedir('/api/mesa/medir', { corpo: { raia: 'nada' } })).status, 400);
  assert.equal((await app.pedir('/api/mesa/medir', { corpo: { raia: 7 } })).status, 400);
  assert.deepEqual((await app.pedir('/api/mesa/medir', { corpo: { raia: 'beta' } })).body, { success: true, data: { pedidas: 1 } });
  await app.medicao.ocioso();
  assert.equal(app.medicao.estado('BETA').leitura.github, 'onebeatco/jaguar-beta');
  assert.equal((await app.pedir('/api/mesa/medir', { corpo: { velhas: true } })).status, 200);
});

test('pipeline: as execuções de cada PR da Ficha e, com token, os passos do Woodpecker', async (t) => {
  const lidas = [];
  const woodpecker = { configurado: () => true, pipeline: async (url) => { lidas.push(url); return { workflows: [{ nome: 'staging-frontend', situacao: 'falhou', passos: [] }], log: null }; } };
  const app = await montar(t, { respostas: { 'flow.sh': () => FICHA_EM_CURSO }, woodpecker });
  const { status, body } = await app.pedir('/api/mesa/pipeline/BETA/1071');
  assert.equal(status, 200);
  assert.equal(body.data.configurado, true);
  assert.deepEqual(body.data.prs.map((p) => [p.pr, p.execucoes.length, p.detalhe.workflows[0].nome]), [[1070, 1, 'staging-frontend']]);
  assert.deepEqual(lidas, ['https://ci/p/17']);
  assert.equal(body.data.change, 1071);
  assert.equal(body.data.prs[0].caixa, null, 'a Change fora da Fila lida: sem caixa, sem Reexecutar');
  // A Change em Staging com o PR de HML 1070: o Pipeline dele é o da caixa (o Reexecutar, #126).
  const fila = JSON.stringify({ ...JSON.parse(FILA), mesa: { ...JSON.parse(FILA).mesa, publicarHml: [{ prod: 1071, hml: 1070, titulo: 'PR 1071' }] } });
  const emStaging = await montar(t, { respostas: { 'flow.sh': () => FICHA_EM_CURSO, 'flow-queue': () => fila }, woodpecker });
  emStaging.medicao.pedir('BETA');
  await emStaging.medicao.ocioso();
  assert.equal((await emStaging.pedir('/api/mesa/pipeline/BETA/1071')).body.data.prs[0].caixa, 'staging');
  // Sem token: as execuções (status e link) e nada do Woodpecker.
  const sem = await montar(t, { respostas: { 'flow.sh': () => FICHA_EM_CURSO }, woodpecker: { configurado: () => false, pipeline: async () => null } });
  const semToken = (await sem.pedir('/api/mesa/pipeline/BETA/1071')).body.data;
  assert.equal(semToken.configurado, false);
  assert.equal(semToken.prs[0].detalhe, null);
  assert.equal((await app.pedir('/api/mesa/pipeline/BETA/1a')).status, 400);
  assert.equal((await app.pedir('/api/mesa/pipeline/Nada/1071')).status, 400);
});

test('ficha: flow.sh no clone do Mac com cache de 60 s; raia e PR inválidos dão 400 sem chegar ao runner', async (t) => {
  const app = await montar(t);
  const { status, body } = await app.pedir('/api/mesa/ficha/BETA/1170');
  assert.equal(status, 200);
  assert.equal(body.data.state.state, '5');
  assert.match(app.fichas()[0][1], /cd '\/m\/jaguar-beta' && .*flow\.sh" --json --pr 1170 >"\$f"; /);
  await app.pedir('/api/mesa/ficha/beta/1170');
  assert.equal(app.fichas().length, 1, 'a segunda vem do cache');
  for (const caminho of ['/api/mesa/ficha/..%2F..%2Fetc/1170', '/api/mesa/ficha/BETA%3Brm/1170', '/api/mesa/ficha/Hering/1170',
    '/api/mesa/ficha/%E0%A4%A/1170', '/api/mesa/ficha/BETA/11a70', '/api/mesa/ficha/BETA/12345678', '/api/mesa/pr/1170%3B']) {
    assert.equal((await app.pedir(caminho)).status, 400, caminho);
  }
  assert.equal(app.fichas().length, 1, 'nenhum chegou ao runner');
  const sem = await montar(t, { launch: false });
  assert.equal((await sem.pedir('/api/mesa/ficha/BETA/1170')).status, 403);
  const fora = await montar(t, { respostas: { 'flow.sh': () => Object.assign(new Error('x'), { codigo: 3, stderr: 'Dev-flow indisponível\n' }) } });
  assert.deepEqual((await fora.pedir('/api/mesa/ficha/BETA/1170')).body, { success: false, error: 'Dev-flow indisponível', tipo: 'fora' });
  const recusa = await montar(t, { respostas: { 'flow.sh': () => Object.assign(new Error('x'), { codigo: 1, stderr: 'PR #1102 não encontrado\n' }) } });
  const naoConhece = await recusa.pedir('/api/mesa/ficha/BETA/1102');
  assert.deepEqual([naoConhece.status, naoConhece.body.tipo], [404, 'recusa'], 'o PR que o Dev-flow não conhece');
  const torto = await montar(t, { respostas: { 'flow.sh': () => '{"x":1}' } });
  assert.equal((await torto.pedir('/api/mesa/ficha/BETA/1170')).body.tipo, 'formato');
});

test('GET /api/mesa/pr/:pr: o flow.sh em cada raia da Mesa; quem responde vira um achado com a raia', async (t) => {
  const app = await montar(t);
  app.banco.salvarChavesDaMesa({ projeto: 'Hering', repositorio: 'hering-beta', naMesa: true });
  const { body } = await app.pedir('/api/mesa/pr/1102');
  assert.deepEqual(body.data.achados.map((a) => [a.raia, a.nome, a.ficha.state.state]), [['BETA', 'BETA', '5'], ['hering-beta', 'Hering · hering-beta', '5']]);
  assert.match(app.fichas()[1][1], /cd '\/m\/hering\/hering-beta'/);
});

test('repositórios e chaves: as candidatas com o Mac e a topologia; o POST valida, grava e apaga as órfãs', async (t) => {
  const app = await montar(t);
  const { body } = await app.pedir('/api/mesa/repositorios');
  assert.deepEqual(body.data.map((r) => [r.id, r.projeto, r.repositorio, r.topologia, r.naMesa]), [
    ['BETA', 'BETA', '', true, true], ['hering-beta', 'Hering', 'hering-beta', true, false], ['hering-front', 'Hering', 'hering-front', false, false],
  ]);
  assert.doesNotMatch(JSON.stringify(body), /\/m\//);
  for (const corpo of [{ projeto: 'nada', repositorio: '' }, { projeto: 'Hering', repositorio: '' }, { projeto: 'Hering', repositorio: 'outro' },
    { projeto: 'BETA', repositorio: '', vigiado: 'sim' }, { projeto: 'BETA', repositorio: '', ordem: 1.5 }]) {
    assert.equal((await app.pedir('/api/mesa/chaves', { corpo })).status, 400, JSON.stringify(corpo));
  }
  app.banco.salvarChavesDaMesa({ projeto: 'Hering', repositorio: 'velho', naMesa: true });
  const salvo = await app.pedir('/api/mesa/chaves', { corpo: { projeto: 'hering', repositorio: 'HERING-FRONT', na_mesa: true, vigiado: true } });
  assert.equal(salvo.status, 200);
  assert.deepEqual(app.banco.chavesDaMesa().map((c) => [c.projeto, c.repositorio, c.naMesa, c.vigiado]), [['BETA', '', true, false], ['Hering', 'hering-front', true, true]]);
  assert.equal(app.mudou(), 1);
  assert.deepEqual((await app.pedir('/api/mesa')).body.data.raias.map((r) => r.id), ['BETA', 'hering-front']);
  const sem = await montar(t, { launch: false });
  assert.equal((await sem.pedir('/api/mesa/repositorios')).status, 403);
  assert.equal((await sem.pedir('/api/mesa/chaves', { corpo: { projeto: 'BETA', repositorio: '' } })).status, 403);
});

/** As ações falsas: anotam o que chega; `erro` faz o pedir lançar. */
function acoesFalsas({ erro = null } = {}) {
  const pedidos = [];
  return {
    pedidos,
    pedir: async (corpo) => { pedidos.push(['pedir', corpo]); if (erro) throw erro; return { abertas: ['a1'], esperando: 0, recusadas: [], falhas: [] }; },
    decidirReview: async (corpo) => { pedidos.push(['decidir', corpo]); return { sessionId: 's1', entrega: 'delivered' }; },
    cancelar: (id) => {
      pedidos.push(['cancelar', id]);
      if (id === 'rodando') throw Object.assign(new Error('só a Ação aguardando pode ser cancelada'), { status: 409 });
      return { id, estado: 'cancelada' };
    },
    andamentoDaRaia: (r) => [{ id: 'n1', tipo: 'review', estado: 'executando', efeito: 'em revisão', raia: r.id }],
    recentesDaRaia: () => [],
    refazer: async (id, aparelho) => { pedidos.push(['refazer', id, aparelho]); return { acoes: [{ id: 'n2', refeitaDe: id }] }; },
    investigar: async (id) => {
      pedidos.push(['investigar', id]);
      if (id === 'rodando') throw Object.assign(new Error('só a Ação em Divergência pode ser investigada'), { status: 409 });
      return { sessionId: 's9' };
    },
    resolver: (id, nota) => {
      pedidos.push(['resolver', id, nota]);
      if (!String(nota).trim()) throw Object.assign(new Error('dar por resolvida pede uma nota'), { status: 400 });
      return { id, estado: 'resolvida', nota };
    },
    verAcao: (id) => { pedidos.push(['ver', id]); return id === 'n1' ? { id, historico: [{ de: null, para: 'registrada' }] } : null; },
    historicoDaRaia: (r, o) => { pedidos.push(['historico', r.id, o]); return { acoes: [{ id: 'v1', estado: 'validada', encerradaEm: 90 }], proximo: null }; },
  };
}

test('POST /api/mesa/acao e /decisao (as rotas script, cancelar e dispensar saíram): token, launch e corpo torto antes de chegar às ações', async (t) => {
  const falsas = acoesFalsas();
  const sem = await montar(t, { launch: false, mesaAcoes: falsas });
  assert.equal((await sem.pedir('/api/mesa/acao', { corpo: { raia: 'BETA', acao: 'review', prs: [1] } })).status, 403);
  assert.equal((await sem.pedir('/api/mesa/acao', { token: null, corpo: {} })).status, 401);
  const app = await montar(t, { mesaAcoes: falsas });
  const tortos = [
    { raia: 'nada', acao: 'review', prs: [1] },
    { raia: 'BETA', acao: 'apagar' },
    { raia: 'BETA', acao: 'release', caixa: 'lixo', prs: [1] },
    { raia: 'BETA', acao: 'review', prs: ['1; rm -rf'] },
    { raia: 'BETA', acao: 'review', prs: [12345678] },
    { raia: 'BETA', acao: 'review', prs: 1 },
    { raia: 'BETA', acao: 'review', prs: [1], maquina: 'vps-b' },
    { raia: 'BETA', acao: 'login' },
    { raia: 'BETA', acao: 'review', prs: [1], aparelho: 'tablet' },
    { raia: 'BETA', acao: 'descartar_rascunho', prs: ['x'] },
    { raia: 'BETA', acao: 'descartar_registro' },
    { raia: 'BETA', acao: 'descartar_registro', alvo: '../x' },
    { raia: 'BETA', acao: 'release', caixa: 'staging', prs: [1], nota: 7 },
    { raia: 'BETA', acao: 'release', caixa: 'staging', prs: [1], nota: 'x'.repeat(1001) },
    { raia: 'BETA', acao: 'reprovar', caixa: 'validacao', prs: [1120] },
    { raia: 'BETA', acao: 'reprovar', caixa: 'validacao', prs: [1120], nota: '   ' },
  ];
  for (const corpo of tortos) assert.equal((await app.pedir('/api/mesa/acao', { corpo })).status, 400, JSON.stringify(corpo));
  for (const velha of ['/api/mesa/script', '/api/mesa/cancelar', '/api/mesa/dispensar']) {
    assert.equal((await app.pedir(velha, { corpo: { raia: 'BETA', script: 'descartar_rascunho', alvo: 1, id: 'a1', ids: ['a1'] } })).status, 404, velha);
  }
  for (const corpo of [{ raia: 'nada', pr: 1, decisao: 'publicar' }, { raia: 'BETA', pr: '1', decisao: 'publicar' }, { raia: 'BETA', pr: 1, decisao: 'apagar' }]) {
    assert.equal((await app.pedir('/api/mesa/decisao', { corpo })).status, 400, JSON.stringify(corpo));
  }
  assert.equal((await sem.pedir('/api/mesa/decisao', { corpo: { raia: 'BETA', pr: 1016, decisao: 'publicar' } })).status, 403, 'decidir pede o launch');
  assert.deepEqual(falsas.pedidos, [], 'nada torto chegou às ações');
  assert.deepEqual(app.scripts, [], 'nem ao runner');
  const bom = await app.pedir('/api/mesa/acao', { corpo: { raia: 'beta', acao: 'review', prs: [1016], extra: 'fora' } });
  assert.deepEqual(bom.body, { success: true, data: { abertas: ['a1'], esperando: 0, recusadas: [], falhas: [] } });
  assert.deepEqual(falsas.pedidos[0], ['pedir', { raia: 'BETA', acao: 'review', caixa: undefined, prs: [1016], maquina: undefined, alvo: undefined, aparelho: undefined, nota: undefined }]);
  assert.equal((await app.pedir('/api/mesa/acao', { corpo: { raia: 'BETA', acao: 'release', caixa: 'staging', prs: [1170], nota: 'o autor liberou' } })).status, 200);
  assert.equal(falsas.pedidos.at(-1)[1].nota, 'o autor liberou', 'a nota chega às ações');
  const reprovar = await app.pedir('/api/mesa/acao', { corpo: { raia: 'BETA', acao: 'reprovar', caixa: 'validacao', prs: [1120] } });
  assert.deepEqual([reprovar.status, reprovar.body.error], [400, 'reprovar pede o motivo'], 'sem motivo, nada chega às ações');
  assert.equal((await app.pedir('/api/mesa/acao', { corpo: { raia: 'BETA', acao: 'reprovar', caixa: 'validacao', prs: [1120], nota: 'zera a loja 12' } })).status, 200);
  assert.equal((await app.pedir('/api/mesa/acao', { corpo: { raia: 'BETA', acao: 'validar', caixa: 'validacao', prs: [1120] } })).status, 200, 'validar não pede nota');
  assert.equal((await app.pedir('/api/mesa/acao', { corpo: { raia: 'BETA', acao: 'descartar_registro', alvo: 'falso-train-beta' } })).status, 200);
  assert.equal(falsas.pedidos.at(-1)[1].alvo, 'falso-train-beta');
  assert.equal((await app.pedir('/api/mesa/acao', { corpo: { raia: 'BETA', acao: 'descartar_rascunho', prs: [1163, 1164] } })).status, 200, 'o descarte aceita vários PRs');
  assert.deepEqual((await app.pedir('/api/mesa/decisao', { corpo: { raia: 'beta', pr: 1016, decisao: 'trocar', aparelho: 'celular' } })).body.data, { sessionId: 's1', entrega: 'delivered' });
  assert.deepEqual(falsas.pedidos.at(-1), ['decidir', { raia: 'BETA', pr: 1016, decisao: 'trocar', aparelho: 'celular' }]);
  const recusa = await montar(t, { mesaAcoes: acoesFalsas({ erro: Object.assign(new Error('Train de Staging viva na vps-dev'), { status: 409 }) }) });
  assert.deepEqual((await recusa.pedir('/api/mesa/acao', { corpo: { raia: 'BETA', acao: 'train', caixa: 'staging' } })).body,
    { success: false, error: 'Train de Staging viva na vps-dev' });
  const dupla = Object.assign(new Error('esta Ação já está em curso'), { status: 409, acao: { id: 'n1', efeito: 'em revisão' } });
  assert.deepEqual((await (await montar(t, { mesaAcoes: acoesFalsas({ erro: dupla }) })).pedir('/api/mesa/acao', { corpo: { raia: 'BETA', acao: 'review', prs: [1016], aparelho: 'celular' } })).body,
    { success: false, error: 'esta Ação já está em curso', acao: { id: 'n1', efeito: 'em revisão' } }, 'o 409 do pedido igual traz a Ação que segura');
  const semNota = Object.assign(new Error('publicar o #1170 em Espera pede uma nota'), { status: 400, tipo: 'nota' });
  assert.deepEqual((await (await montar(t, { mesaAcoes: acoesFalsas({ erro: semNota }) })).pedir('/api/mesa/acao', { corpo: { raia: 'BETA', acao: 'release', caixa: 'staging', prs: [1170] } })).body,
    { success: false, error: 'publicar o #1170 em Espera pede uma nota', tipo: 'nota' }, 'o 400 da nota diz o tipo: a tela abre o campo');
  const semBanco = await montar(t);
  assert.equal((await semBanco.pedir('/api/mesa/acao', { corpo: { raia: 'BETA', acao: 'train', caixa: 'staging' } })).status, 409);
});

test('GET /api/mesa: podeAgir (launch e o claude) e o Andamento de cada raia', async (t) => {
  const app = await montar(t, { mesaAcoes: acoesFalsas() });
  const { body } = await app.pedir('/api/mesa');
  assert.equal(body.data.podeAgir, true);
  assert.equal(body.data.raias[0].acoes, undefined, 'a mesa_acao antiga não vai mais à Mesa (#127)');
  assert.equal((await (await montar(t, { mesaAcoes: acoesFalsas(), motorDisponivel: () => false })).pedir('/api/mesa')).body.data.podeAgir, false);
  assert.equal((await (await montar(t, { launch: false, mesaAcoes: acoesFalsas() })).pedir('/api/mesa')).body.data.podeAgir, false);
  assert.deepEqual(body.data.raias[0].andamento.map((a) => [a.id, a.efeito]), [['n1', 'em revisão']]);
});

test('GET /api/mesa/acao/<id>: a Ação com o histórico; id torto dá 400 antes das ações, a que não existe 404', async (t) => {
  const falsas = acoesFalsas();
  const app = await montar(t, { mesaAcoes: falsas });
  assert.equal((await app.pedir('/api/mesa/acao/n1', { token: null })).status, 401);
  assert.equal((await app.pedir('/api/mesa/acao/a%20b')).status, 400);
  assert.deepEqual(falsas.pedidos, []);
  assert.equal((await app.pedir('/api/mesa/acao/nada')).status, 404);
  assert.deepEqual((await app.pedir('/api/mesa/acao/n1')).body.data, { id: 'n1', historico: [{ de: null, para: 'registrada' }] });
  assert.equal((await (await montar(t, { launch: false, mesaAcoes: falsas })).pedir('/api/mesa/acao/n1')).status, 403);
});

test('GET /api/mesa/acoes?raia=&ate= (#127): o Andamento da raia e, com ate, o histórico; raia e ate tortos dão 400', async (t) => {
  const falsas = acoesFalsas();
  const app = await montar(t, { mesaAcoes: falsas });
  assert.equal((await app.pedir('/api/mesa/acoes?raia=BETA', { token: null })).status, 401);
  assert.equal((await (await montar(t, { launch: false, mesaAcoes: falsas })).pedir('/api/mesa/acoes?raia=BETA')).status, 403);
  assert.equal((await app.pedir('/api/mesa/acoes?raia=nada')).status, 400);
  assert.equal((await app.pedir('/api/mesa/acoes?raia=BETA&ate=ontem')).status, 400);
  assert.deepEqual(falsas.pedidos, []);
  assert.deepEqual((await app.pedir('/api/mesa/acoes?raia=beta')).body.data, { andamento: [{ id: 'n1', tipo: 'review', estado: 'executando', efeito: 'em revisão', raia: 'BETA' }] });
  const { data } = (await app.pedir('/api/mesa/acoes?raia=BETA&ate=1000')).body;
  assert.deepEqual([data.historico, data.proximo], [[{ id: 'v1', estado: 'validada', encerradaEm: 90 }], null]);
  assert.equal((await app.pedir('/api/mesa/acoes?raia=BETA&ate=1000:a%20b')).status, 400, 'o id do cursor é um id');
  await app.pedir('/api/mesa/acoes?raia=BETA&ate=1000:v1');
  assert.deepEqual(falsas.pedidos, [['historico', 'BETA', { ate: '1000' }], ['historico', 'BETA', { ate: '1000:v1' }]]);
});

test('POST /api/mesa/acao/<id>/cancelar: só a Ação aguardando; o id torto dá 400', async (t) => {
  const falsas = acoesFalsas();
  const app = await montar(t, { mesaAcoes: falsas });
  assert.equal((await (await montar(t, { launch: false, mesaAcoes: falsas })).pedir('/api/mesa/acao/n1/cancelar', { corpo: {} })).status, 403);
  assert.equal((await app.pedir('/api/mesa/acao/a%20b/cancelar', { corpo: {} })).status, 400);
  assert.deepEqual((await app.pedir('/api/mesa/acao/n1/cancelar', { corpo: {} })).body.data, { id: 'n1', estado: 'cancelada' });
  assert.equal((await app.pedir('/api/mesa/acao/rodando/cancelar', { corpo: {} })).status, 409);
  assert.deepEqual(falsas.pedidos, [['cancelar', 'n1'], ['cancelar', 'rodando']]);
});

test('POST /api/mesa/acao/<id>/refazer e /resolver: token, launch, corpo e nota; a nota vazia dá 400', async (t) => {
  const falsas = acoesFalsas();
  const app = await montar(t, { mesaAcoes: falsas });
  assert.equal((await app.pedir('/api/mesa/acao/n1/resolver', { token: null, corpo: { nota: 'x' } })).status, 401);
  assert.equal((await (await montar(t, { launch: false, mesaAcoes: falsas })).pedir('/api/mesa/acao/n1/refazer', { corpo: {} })).status, 403);
  assert.equal((await app.pedir('/api/mesa/acao/a%20b/refazer', { corpo: {} })).status, 400);
  for (const corpo of [{}, { nota: 1 }, { nota: 'x'.repeat(1001) }]) {
    assert.equal((await app.pedir('/api/mesa/acao/n1/resolver', { corpo })).status, 400, JSON.stringify(corpo).slice(0, 30));
  }
  assert.equal((await app.pedir('/api/mesa/acao/n1/refazer', { corpo: { aparelho: 'tablet' } })).status, 400);
  assert.deepEqual(falsas.pedidos, [], 'nada torto chegou às ações');
  assert.equal((await app.pedir('/api/mesa/acao/n1/resolver', { corpo: { nota: '   ' } })).status, 400, 'a nota só de espaços');
  assert.deepEqual((await app.pedir('/api/mesa/acao/n1/resolver', { corpo: { nota: 'subi à mão' } })).body.data, { id: 'n1', estado: 'resolvida', nota: 'subi à mão' });
  assert.deepEqual((await app.pedir('/api/mesa/acao/n1/refazer', { corpo: { aparelho: 'celular' } })).body.data, { acoes: [{ id: 'n2', refeitaDe: 'n1' }] });
  assert.deepEqual(falsas.pedidos.at(-1), ['refazer', 'n1', 'celular']);
  assert.equal((await app.pedir('/api/mesa/acao/n1/resolver')).status, 404, 'GET não é rota');
});

test('POST /api/mesa/acao/<id>/investigar: token e launch (abre sessão); devolve a sessão; o 409 da Ação fora da Divergência passa', async (t) => {
  const falsas = acoesFalsas();
  const app = await montar(t, { mesaAcoes: falsas });
  assert.equal((await app.pedir('/api/mesa/acao/n1/investigar', { token: null, corpo: {} })).status, 401);
  assert.equal((await (await montar(t, { launch: false, mesaAcoes: falsas })).pedir('/api/mesa/acao/n1/investigar', { corpo: {} })).status, 403);
  assert.equal((await app.pedir('/api/mesa/acao/a%20b/investigar', { corpo: {} })).status, 400);
  assert.deepEqual(falsas.pedidos, []);
  assert.deepEqual((await app.pedir('/api/mesa/acao/n1/investigar', { corpo: {} })).body.data, { sessionId: 's9' });
  const recusa = await app.pedir('/api/mesa/acao/rodando/investigar', { corpo: {} });
  assert.deepEqual([recusa.status, recusa.body.error], [409, 'só a Ação em Divergência pode ser investigada']);
  assert.equal((await app.pedir('/api/mesa/acao/n1/investigar')).status, 404, 'GET não é rota');
});

test('train: o plano do jp no clone do Mac, o Pipeline de quem está em curso e as que subiram desde o começo', async (t) => {
  let plano = PLANO;
  let relogio = 1_000_000;
  const app = await montar(t, { agora: () => relogio, respostas: { 'flow.sh': () => FICHA_EM_CURSO, 'flow-train-collect': () => plano } });
  const { status, body } = await app.pedir('/api/mesa/train/BETA/staging?desde=1000');
  assert.equal(status, 200);
  assert.match(app.scripts.find(([, s]) => s.includes('flow-train-collect'))[1], /plan --environment staging --json/);
  assert.deepEqual(body.data.emCurso[0].pipeline, {
    execucoes: [{ workflow: 'staging-frontend', status: 'completed', conclusao: 'failure', url: 'https://ci/p/17', inicio: null, fim: null }],
    avisos: ['O Pipeline de Staging falhou'],
  });
  assert.deepEqual(body.data.ordem.map((p) => [p.prod, p.encosta]), [[825, false], [735, true]]);
  assert.deepEqual(body.data.espera.map((p) => [p.prod, p.espera]), [[542, true]]);
  assert.deepEqual(body.data.subiram, []);
  // A 1071 e a 825 saíram do plano: subiram. A 542 saiu da Espera para a ordem.
  plano = JSON.stringify({ em_curso: [], ordem: [passoDoPlano(735, 736), passoDoPlano(542, 554)], espera: [], motivo: null });
  assert.equal((await app.pedir('/api/mesa/train/BETA/staging?desde=1000')).body.data.ordem.length, 2, 'ainda o guardado');
  relogio += 2 * 60_000;
  assert.equal((await app.pedir('/api/mesa/train/BETA/staging?desde=1000')).body.data.ordem.length, 2, 'o guardado na hora, relendo por trás');
  await new Promise((resolve) => { setTimeout(resolve, 50); });
  const depois = (await app.pedir('/api/mesa/train/BETA/staging?desde=1000')).body.data;
  assert.deepEqual(depois.subiram.map((p) => p.prod), [1071, 825]);
  relogio += 11 * 60_000;
  plano = PLANO;
  assert.equal((await app.pedir('/api/mesa/train/BETA/staging?desde=1000')).body.data.emCurso.length, 1, 'velho demais: espera o novo');
  assert.deepEqual((await app.pedir('/api/mesa/train/BETA/staging?desde=2000')).body.data.subiram, [], 'outra Train recomeça a conta');
  assert.deepEqual((await app.pedir('/api/mesa/train/BETA/staging')).body.data.subiram, [], 'sem desde, sem conta');
  const antes = app.scripts.length;
  for (const caminho of ['/api/mesa/train/BETA/revisar', '/api/mesa/train/BETA/__proto__', '/api/mesa/train/Hering/staging',
    '/api/mesa/train/BETA/staging?desde=ontem', '/api/mesa/train/BETA%3Brm/staging']) {
    assert.equal((await app.pedir(caminho)).status, 400, caminho);
  }
  assert.equal(app.scripts.length, antes, 'nenhum chegou ao runner');
  const sem = await montar(t, { launch: false });
  assert.equal((await sem.pedir('/api/mesa/train/BETA/staging')).status, 403);
});
