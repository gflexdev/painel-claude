// test/woodpecker.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { alvoDaExecucao, createWoodpecker, createWoodpeckerRoutes, hostDoWoodpecker } from '../src/woodpecker.js';
import { sendJson } from '../src/http.js';

const HOST = 'https://ci.example.com';
const TOKEN = 'wp-segredo-123';
const URL_DA_EXECUCAO = `${HOST}/repos/5/pipeline/17/1`;

const PIPELINE = {
  number: 17, status: 'failure', branch: 'staging', commit: 'aaa', event: 'push',
  workflows: [{
    id: 10, name: 'staging-web', state: 'failure',
    children: [
      { id: 101, name: 'clone', state: 'success', started: 1000, finished: 1008 },
      { id: 102, name: 'build', state: 'success', started: 1008, finished: 1188 },
      { id: 103, name: 'push-image', state: 'failure', started: 1188, finished: 1200 },
      { id: 104, name: 'deploy-manifests', state: 'skipped', started: 0, finished: 0 },
    ],
  }],
};
const b64 = (texto) => Buffer.from(texto).toString('base64');
const LOG = Array.from({ length: 60 }, (_, i) => ({ line: i, data: b64(`linha ${i + 1}\n`) }));

/** fetch falso: guarda cada pedido e responde pelo caminho. */
function fetchFalso(respostas = {}) {
  const pedidos = [];
  const fetch = async (url, opcoes = {}) => {
    pedidos.push({ url: String(url), method: opcoes.method ?? 'GET', headers: opcoes.headers ?? {} });
    const caminho = new URL(url).pathname;
    const r = respostas[`${opcoes.method ?? 'GET'} ${caminho}`] ?? respostas[caminho] ?? (caminho === '/api/repos/5/pipelines/17' ? PIPELINE : caminho === '/api/repos/5/pipelines' ? [PIPELINE] : caminho === '/api/repos/5/logs/17/103' ? LOG : { http: 404 });
    if (r === 'pendura') {
      return new Promise((_, reject) => opcoes.signal.addEventListener('abort', () => reject(Object.assign(new Error('abortado'), { name: 'AbortError' }))));
    }
    const status = r.http ?? 200;
    return { ok: status < 400, status, json: async () => r };
  };
  return { fetch, pedidos };
}

const cliente = (extra = {}) => {
  const f = fetchFalso(extra.respostas);
  const wp = createWoodpecker({ config: () => ('config' in extra ? extra.config : { host: HOST, token: TOKEN }), fetch: f.fetch, prazoMs: extra.prazoMs });
  return { wp, ...f };
};

test('hostDoWoodpecker aceita só https:// sem caminho', () => {
  assert.equal(hostDoWoodpecker('https://ci.example.com'), HOST);
  assert.equal(hostDoWoodpecker(' https://ci.example.com/ '), HOST);
  assert.equal(hostDoWoodpecker('https://ci.example.com:8443'), 'https://ci.example.com:8443');
  for (const ruim of ['http://ci.example.com', 'https://ci.example.com/woodpecker', 'https://u:s@ci.example.com', 'https://ci.example.com?x=1', 'ci.example.com', '', null, 5]) {
    assert.equal(hostDoWoodpecker(ruim), null, String(ruim));
  }
});

test('alvoDaExecucao lê repo e número e recusa outra origem', () => {
  assert.deepEqual(alvoDaExecucao(URL_DA_EXECUCAO, HOST), { origem: HOST, repoId: 5, numero: 17 });
  assert.deepEqual(alvoDaExecucao(`${HOST}/repos/5/pipeline/17`, HOST), { origem: HOST, repoId: 5, numero: 17 });
  assert.equal(alvoDaExecucao('https://outro.example.com/repos/5/pipeline/17/1', HOST), null);
  assert.equal(alvoDaExecucao('http://ci.example.com/repos/5/pipeline/17/1', HOST), null);
  assert.equal(alvoDaExecucao(`${HOST}/repos/x/pipeline/17`, HOST), null);
  assert.equal(alvoDaExecucao('lixo', HOST), null);
});

test('pipeline: os passos de cada workflow e as últimas 40 linhas do passo que falhou', async () => {
  const { wp } = cliente();
  const p = await wp.pipeline(URL_DA_EXECUCAO);
  assert.deepEqual(p.workflows, [{
    nome: 'staging-web', situacao: 'falhou',
    passos: [
      { id: 101, nome: 'clone', situacao: 'ok', duracao: 8 },
      { id: 102, nome: 'build', situacao: 'ok', duracao: 180 },
      { id: 103, nome: 'push-image', situacao: 'falhou', duracao: 12 },
      { id: 104, nome: 'deploy-manifests', situacao: 'nao_rodou', duracao: null },
    ],
  }]);
  assert.equal(p.log.passo, 'push-image');
  assert.equal(p.log.linhas.length, 40);
  assert.equal(p.log.linhas[0], 'linha 21');
  assert.equal(p.log.linhas.at(-1), 'linha 60');
});

test('a autorização só vai para o host configurado', async () => {
  const { wp, pedidos } = cliente();
  assert.deepEqual(await wp.pipeline('https://evil.example.com/repos/5/pipeline/17/1'), { erro: 'a execução não é do Woodpecker dos Ajustes' });
  await wp.pipeline(URL_DA_EXECUCAO);
  assert.ok(pedidos.length >= 2);
  for (const p of pedidos) {
    assert.equal(new URL(p.url).origin, HOST);
    assert.equal(p.headers.Authorization, `Bearer ${TOKEN}`);
  }
});

test('sem token não pede nada', async () => {
  const { wp, pedidos } = cliente({ config: null });
  assert.equal(wp.configurado(), false);
  assert.equal(await wp.pipeline(URL_DA_EXECUCAO), null);
  assert.equal(pedidos.length, 0);
});

test('o 401 vira a mensagem do token vencido', async () => {
  const { wp } = cliente({ respostas: { '/api/repos/5/pipelines/17': { http: 401 } } });
  assert.deepEqual(await wp.pipeline(URL_DA_EXECUCAO), { erro: 'o token do Woodpecker venceu; troque nos Ajustes' });
});

test('o tempo-limite vira "o Woodpecker não respondeu"', async () => {
  const { wp } = cliente({ respostas: { '/api/repos/5/pipelines/17': 'pendura' }, prazoMs: 20 });
  assert.deepEqual(await wp.pipeline(URL_DA_EXECUCAO), { erro: 'o Woodpecker não respondeu' });
});

test('o log que falha não derruba os passos', async () => {
  const { wp } = cliente({ respostas: { '/api/repos/5/logs/17/103': { http: 500 } } });
  const p = await wp.pipeline(URL_DA_EXECUCAO);
  assert.equal(p.workflows[0].passos.length, 4);
  assert.equal(p.log, null);
});

test('reexecutar: POST no Pipeline da execução, só ao host dos Ajustes; devolve o número e o endereço da execução nova', async () => {
  const { wp, pedidos } = cliente({ respostas: { 'POST /api/repos/5/pipelines/17': { number: 18, status: 'pending' } } });
  assert.deepEqual(await wp.reexecutar(URL_DA_EXECUCAO), { numero: 18, url: `${HOST}/repos/5/pipeline/18` });
  assert.deepEqual(pedidos.map((p) => [p.method, p.url, p.headers.Authorization]), [
    ['GET', `${HOST}/api/repos/5/pipelines/17`, `Bearer ${TOKEN}`],
    ['GET', `${HOST}/api/repos/5/pipelines?branch=staging&perPage=50`, `Bearer ${TOKEN}`],
    ['POST', `${HOST}/api/repos/5/pipelines/17`, `Bearer ${TOKEN}`],
  ]);
});

test('reexecutar recusa sem token, de outra origem, com o 401 e sem o número novo', async () => {
  const erroDe = (p) => p.then(() => null, (e) => e.message);
  assert.equal(await erroDe(cliente({ config: null }).wp.reexecutar(URL_DA_EXECUCAO)), 'sem o token do Woodpecker nos Ajustes');
  const fora = cliente();
  assert.equal(await erroDe(fora.wp.reexecutar('https://evil.example.com/repos/5/pipeline/17/1')), 'a execução não é do Woodpecker dos Ajustes');
  assert.equal(fora.pedidos.length, 0);
  assert.equal(await erroDe(cliente({ respostas: { 'POST /api/repos/5/pipelines/17': { http: 401 } } }).wp.reexecutar(URL_DA_EXECUCAO)), 'o token do Woodpecker venceu; troque nos Ajustes');
  assert.equal(await erroDe(cliente({ respostas: { 'POST /api/repos/5/pipelines/17': { status: 'pending' } } }).wp.reexecutar(URL_DA_EXECUCAO)), 'o Woodpecker não devolveu o número da execução nova');
});

test('com execução mais nova na branch, não reexecuta: publicaria código antigo', async () => {
  const nova = { number: 19, branch: 'staging', commit: 'bbb', event: 'push' };
  const { wp, pedidos } = cliente({ respostas: { '/api/repos/5/pipelines': [nova, PIPELINE] } });
  const motivo = await wp.antigo(URL_DA_EXECUCAO);
  assert.match(motivo, /^a branch staging já tem a execução #19, mais nova: reexecutar a #17 publicaria código antigo\./);
  await assert.rejects(wp.reexecutar(URL_DA_EXECUCAO), { message: motivo });
  assert.deepEqual(pedidos.filter((p) => p.method === 'POST'), []);
  assert.equal((await wp.pipeline(URL_DA_EXECUCAO)).antigo, true);
  // A de PR (mesma branch de destino), a de outra branch e a do mesmo commit não voltam o ambiente.
  const inofensivas = [{ ...nova, event: 'pull_request' }, { ...nova, branch: 'master' }, { ...nova, commit: 'aaa' }];
  assert.equal(await cliente({ respostas: { '/api/repos/5/pipelines': inofensivas } }).wp.antigo(URL_DA_EXECUCAO), null);
});

test('pipeline: o cancelado (killed) não é falha e não puxa log', async () => {
  const morto = { ...PIPELINE, workflows: [{ name: 'staging-web', state: 'killed', children: [{ id: 101, name: 'build', state: 'killed' }] }] };
  const p = await cliente({ respostas: { '/api/repos/5/pipelines/17': morto } }).wp.pipeline(URL_DA_EXECUCAO);
  assert.deepEqual([p.workflows[0].situacao, p.workflows[0].passos[0].situacao, p.log], ['cancelado', 'cancelado', null]);
});

// --- As rotas dos Ajustes ---

async function montarRotas({ loopback = true } = {}) {
  let guardado = null;
  const logs = [];
  const routes = createWoodpeckerRoutes({
    ler: () => guardado,
    gravar: (valor) => { guardado = valor; },
    isLoopback: () => loopback,
    hasToken: (req) => req.headers.authorization === 'Bearer tela',
    log: (linha) => logs.push(linha),
  });
  const server = createServer((req, res) => {
    routes.handle(req, res, new URL(req.url, 'http://x')).then((tratou) => { if (!tratou) sendJson(res, 404, { success: false }); });
  });
  await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const corpos = [];
  const pedir = async (method, body) => {
    const r = await fetch(`${base}/api/ajustes/woodpecker`, {
      method, headers: { Authorization: 'Bearer tela', 'Content-Type': 'application/json' }, ...(body && { body: JSON.stringify(body) }),
    });
    const texto = await r.text();
    corpos.push(texto);
    return { status: r.status, body: JSON.parse(texto) };
  };
  return { pedir, corpos, logs, guardado: () => guardado, fechar: () => new Promise((resolve) => { server.close(resolve); }) };
}

test('Ajustes: grava pelo Mac e o token nunca volta em resposta nem em log', async (t) => {
  const r = await montarRotas();
  t.after(r.fechar);
  assert.deepEqual((await r.pedir('GET')).body.data, { host: null, configurado: false, canChange: true });
  const gravou = await r.pedir('POST', { host: HOST, token: TOKEN });
  assert.equal(gravou.status, 200);
  assert.deepEqual(gravou.body.data, { host: HOST, configurado: true, canChange: true });
  assert.deepEqual(r.guardado(), { host: HOST, token: TOKEN });
  assert.deepEqual((await r.pedir('GET')).body.data, { host: HOST, configurado: true, canChange: true });
  assert.equal((await r.pedir('POST', { host: 'http://ci.example.com', token: TOKEN })).status, 400);
  assert.equal((await r.pedir('POST', { host: HOST, token: 'com espaço' })).status, 400);
  assert.equal((await r.pedir('POST', { host: HOST })).status, 400);
  const tirou = await r.pedir('POST', { tirar: true });
  assert.deepEqual(tirou.body.data, { host: null, configurado: false, canChange: true });
  assert.equal(r.guardado(), null);
  for (const corpo of [...r.corpos, ...r.logs]) assert.ok(!corpo.includes(TOKEN), corpo);
});

test('Ajustes: o celular lê e recebe 403 no POST', async (t) => {
  const r = await montarRotas({ loopback: false });
  t.after(r.fechar);
  assert.equal((await r.pedir('GET')).body.data.canChange, false);
  const post = await r.pedir('POST', { host: HOST, token: TOKEN });
  assert.equal(post.status, 403);
  assert.equal(r.guardado(), null);
});
