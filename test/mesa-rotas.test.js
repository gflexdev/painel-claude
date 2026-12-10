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

/** Servidor de verdade com as rotas da Mesa, banco em memória, medição de verdade e runner falso. */
async function montar(t, { launch = true, respostas = {} } = {}) {
  const banco = createBanco({ arquivo: ':memory:' });
  banco.salvarProjeto(null, { nome: 'BETA', cliente: null, pastas: { mac: '/m/jaguar-beta', 'vps-dev': '/home/dev/projects/jaguar-beta' }, repositorios: [], apelidos: [] }, 1);
  banco.salvarProjeto(null, { nome: 'Hering', cliente: null, pastas: { mac: '/m/hering' }, repositorios: ['hering-beta', 'hering-front'], apelidos: [] }, 1);
  banco.salvarChavesDaMesa({ projeto: 'BETA', repositorio: '', naMesa: true });
  const dir = mkdtempSync(join(tmpdir(), 'mesa-rotas-'));
  const scripts = [];
  const run = async (maquina, script) => {
    scripts.push([maquina.id, script]);
    const qual = ['installed_plugins.json', '.claude-plugin/plugin.json', 'flow-queue', 'step-session', 'rascunho.sh', 'whoami', 'flow.sh']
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
    }[qual];
  };
  const raias = () => raiasDaMesa(banco.cadastro(), banco.chavesDaMesa());
  const medicao = createMedicao({ raias, maquinas: () => MAQUINAS, run, pastaExiste: async (m) => m === 'mac', dir });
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
  assert.equal(body.data.podeMedir, false);
  assert.doesNotMatch(JSON.stringify(body), /\/m\/|\/home\/|\/u\//, 'nenhum caminho');
  const comLaunch = await montar(t);
  comLaunch.medicao.pedir('BETA');
  await comLaunch.medicao.ocioso();
  assert.deepEqual((await comLaunch.pedir('/api/mesa')).body.data.raias[0].semClone, [{ maquina: 'vps-dev', caminho: '/home/dev/projects/jaguar-beta' }]);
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

test('ficha: flow.sh no clone do Mac com cache de 60 s; raia e PR inválidos dão 400 sem chegar ao runner', async (t) => {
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
