// test/cadastro-rotas.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createBanco } from '../src/banco.js';
import { createCadastroRoutes, lerDoMac } from '../src/cadastro-rotas.js';
import { sendJson } from '../src/http.js';

const TOKEN = 'token-de-teste';
const MAQUINAS = [{ id: 'mac', nome: 'Mac', tipo: 'mac' }, { id: 'vps-dev', nome: 'vps-dev', tipo: 'linux', ssh: 'dev' }];
const CLAUDE_JSON_DA_VPS = JSON.stringify({ projects: { '/home/dev/projects/jaguar-beta': {}, '/home/dev/projects/loja': {}, '/tmp/x': {} } });

/** Servidor de verdade com as rotas, banco em memória, runner e leitura do Mac falsos. */
async function montar({ launch = true, run: runFalso, lerLocal } = {}) {
  const banco = createBanco({ arquivo: ':memory:' });
  banco.salvarProjeto(null, { nome: 'loja', cliente: null, pastas: { 'vps-dev': '/home/dev/projects/loja' }, repositorios: [], apelidos: [] }, 1);
  banco.verPasta({ maquina: 'vps-dev', caminho: '/home/dev/projects/site/.claude/worktrees/a', nome: 'site', vistaEm: 5 });
  banco.verPasta({ maquina: 'mac', caminho: '/u/dev/mac-so', nome: 'mac-so', vistaEm: 5 });
  const scripts = [];
  let relogio = 0;
  const run = runFalso ?? (async (maquina, script, opcoes) => {
    scripts.push([maquina.id, script, opcoes.timeout]);
    if (script.startsWith('head -c')) return CLAUDE_JSON_DA_VPS;
    return 'sim\npasta\nintranet-backend\nintranet-frontend\n';
  });
  const linhas = [];
  const routes = createCadastroRoutes({
    banco,
    cadastro: () => banco.cadastro(),
    run,
    maquinas: () => MAQUINAS,
    lerLocal: lerLocal ?? { claudeJson: async () => '{}', pasta: async () => ({ existe: false, repositorio: false, repositorios: [] }) },
    isOn: (chave) => chave === 'launch' && launch,
    hasToken: (req) => req.headers.authorization === `Bearer ${TOKEN}`,
    log: (linha) => linhas.push(linha),
    agora: () => relogio,
  });
  const server = createServer((req, res) => {
    routes.handle(req, res, new URL(req.url, 'http://x')).then((tratou) => { if (!tratou) sendJson(res, 404, { success: false, error: 'rota não existe' }); });
  });
  await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const pedir = async (caminho, { token = TOKEN } = {}) => {
    const resposta = await fetch(base + caminho, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    return { status: resposta.status, body: await resposta.json() };
  };
  const close = () => new Promise((resolve) => { server.closeAllConnections(); server.close(resolve); });
  return { pedir, close, scripts, linhas, avancar: (ms) => { relogio += ms; }, pastaExiste: routes.pastaExiste };
}

test('pastaExiste (a Nova demanda): pelo fs no Mac, pelo ssh na VPS; lança sem resposta ou fora da lista', async () => {
  const app = await montar();
  try {
    assert.equal(await app.pastaExiste('vps-dev', '/home/dev/projects/intranet'), true);
    assert.deepEqual(app.scripts.map(([maquina]) => maquina), ['vps-dev']);
    assert.equal(await app.pastaExiste('mac', '/u/dev/ainda-nao-clonada'), false);
    await assert.rejects(app.pastaExiste('vps-qa', '/x'), /não está na lista/);
  } finally {
    await app.close();
  }
  const muda = await montar({ run: async () => { throw new Error('Connection timed out'); } });
  try {
    await assert.rejects(muda.pastaExiste('vps-dev', '/home/dev/projects/loja'), /timed out/);
  } finally {
    await muda.close();
  }
});

test('as rotas do cadastro: token, Ajuste Abrir sessões e máquina da lista', async () => {
  const desligado = await montar({ launch: false });
  try {
    assert.equal((await desligado.pedir('/api/cadastro/pastas?maquina=mac', { token: null })).status, 401);
    assert.equal((await desligado.pedir('/api/cadastro/pastas?maquina=mac')).status, 403);
  } finally {
    await desligado.close();
  }
  const app = await montar();
  try {
    assert.deepEqual((await app.pedir('/api/cadastro/maquinas')).body.data.maquinas, [{ id: 'mac', nome: 'Mac' }, { id: 'vps-dev', nome: 'vps-dev' }]);
    assert.deepEqual((await app.pedir('/api/cadastro/repositorios?maquina=vps-qa&caminho=/x')).body.error, 'escolha uma máquina da lista');
  } finally {
    await app.close();
  }
});

test('pastas na VPS: pasta vista e ~/.claude.json, úteis, filtradas pelo texto no Node, com o dono; o ssh fica 5 minutos guardado', async () => {
  const app = await montar();
  try {
    const { body } = await app.pedir('/api/cadastro/pastas?maquina=vps-dev&q=');
    assert.deepEqual(body.data.sugestoes, [
      { caminho: '/home/dev/projects/site', projeto: null },
      { caminho: '/home/dev/projects/jaguar-beta', projeto: null },
      { caminho: '/home/dev/projects/loja', projeto: 'loja' },
    ]);
    const filtrada = await app.pedir(`/api/cadastro/pastas?maquina=vps-dev&q=${encodeURIComponent("JAGUAR'; rm -rf ~")}`);
    assert.deepEqual(filtrada.body.data.sugestoes, []);
    assert.deepEqual((await app.pedir('/api/cadastro/pastas?maquina=vps-dev&q=jaguar')).body.data.sugestoes.map((s) => s.caminho), ['/home/dev/projects/jaguar-beta']);
    assert.deepEqual(app.scripts, [['vps-dev', 'head -c 2000000 ~/.claude.json', 8000]], 'o q nunca entra no script; um ssh só');
    app.avancar(5 * 60_000);
    await app.pedir('/api/cadastro/pastas?maquina=vps-dev');
    assert.equal(app.scripts.length, 2);
  } finally {
    await app.close();
  }
});

test('pastas com a VPS fora: só a pasta vista, e o motivo vai ao log', async () => {
  const app = await montar({ run: async () => { throw new Error('demorou demais para responder'); } });
  try {
    const { body } = await app.pedir('/api/cadastro/pastas?maquina=vps-dev');
    assert.deepEqual(body.data.sugestoes, [{ caminho: '/home/dev/projects/site', projeto: null }]);
    assert.deepEqual(app.linhas, ['pastas do ~/.claude.json da vps-dev não lidas: demorou demais para responder']);
    await app.pedir('/api/cadastro/pastas?maquina=vps-dev');
    assert.equal(app.linhas.length, 2, 'a falha não fica guardada: a próxima pergunta tenta de novo');
  } finally {
    await app.close();
  }
});

test('repositorios na VPS: o caminho validado entre aspas no script; caminho ruim dá 400; VPS fora dá { erro }', async () => {
  const app = await montar();
  try {
    const { body } = await app.pedir(`/api/cadastro/repositorios?maquina=vps-dev&caminho=${encodeURIComponent('/home/dev/oabrj intranet/')}`);
    assert.deepEqual(body.data, { existe: true, repositorio: false, repositorios: ['intranet-backend', 'intranet-frontend'] });
    assert.match(app.scripts[0][1], /^p='\/home\/dev\/oabrj intranet'\n/);
    for (const ruim of ["/home/dev/x'; id; '", '/home/dev/$(id)', '../etc', '/home/dev/../../etc']) {
      const recusa = await app.pedir(`/api/cadastro/repositorios?maquina=vps-dev&caminho=${encodeURIComponent(ruim)}`);
      assert.equal(recusa.status, 400, ruim);
    }
    assert.equal(app.scripts.length, 1, 'caminho recusado não chega ao ssh');
  } finally {
    await app.close();
  }
  const fora = await montar({ run: async () => { throw new Error('Connection timed out'); } });
  try {
    const { body } = await fora.pedir('/api/cadastro/repositorios?maquina=vps-dev&caminho=/home/dev/x');
    assert.deepEqual(body.data, { erro: 'não consegui falar com a vps-dev agora' });
  } finally {
    await fora.close();
  }
});

test('no Mac, sem shell: lerDoMac acha a pasta-mãe, o repositório e o worktree (arquivo .git)', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'painel-cadastro-mac-'));
  try {
    mkdirSync(join(dir, 'intranet-backend', '.git'), { recursive: true });
    mkdirSync(join(dir, 'wellhub-key'));
    writeFileSync(join(dir, 'wellhub-key', '.git'), 'gitdir: ../intranet-backend/.git/worktrees/w\n');
    mkdirSync(join(dir, '.escondida', '.git'), { recursive: true });
    mkdirSync(join(dir, 'docs'));
    symlinkSync(join(dir, 'intranet-backend'), join(dir, 'atalho'));
    assert.deepEqual(await lerDoMac.pasta(dir), { existe: true, repositorio: false, repositorios: ['atalho', 'intranet-backend', 'wellhub-key'] }, 'o link para um repositório conta, como no glob da VPS');
    assert.deepEqual(await lerDoMac.pasta(join(dir, 'wellhub-key')), { existe: true, repositorio: true, repositorios: [] });
    assert.deepEqual(await lerDoMac.pasta(join(dir, 'nao-existe')), { existe: false, repositorio: false, repositorios: [] });
    const app = await montar({ lerLocal: { claudeJson: async () => JSON.stringify({ projects: { '/u/dev/oabrj/intranet': {} } }), pasta: lerDoMac.pasta } });
    try {
      assert.deepEqual((await app.pedir('/api/cadastro/pastas?maquina=mac')).body.data.sugestoes.map((s) => s.caminho), ['/u/dev/mac-so', '/u/dev/oabrj/intranet']);
      assert.equal((await app.pedir(`/api/cadastro/repositorios?maquina=mac&caminho=${encodeURIComponent(dir)}`)).body.data.repositorios.length, 3);
      assert.deepEqual(app.scripts, [], 'o Mac não usa o runner');
    } finally {
      await app.close();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
