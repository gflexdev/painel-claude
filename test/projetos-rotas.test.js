// test/projetos-rotas.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createBanco } from '../src/banco.js';
import { criarEstadoDe } from '../src/demandas.js';
import { sendJson } from '../src/http.js';
import { createProjetosRoutes } from '../src/projetos-rotas.js';
import { projectOf } from '../src/state.js';

const TOKEN = 'token-de-teste';
const CHAVE = 'chave-do-log-job';

/** Servidor de verdade com as rotas, banco em memória e store, motor e log-job falsos. */
async function montar({ launch = true, semBanco = false, logJob: falhaDoLogJob = null } = {}) {
  const banco = createBanco({ arquivo: ':memory:' });
  banco.acrescentarProjeto('Loja', 'Gflex', 1);
  banco.acrescentarProjeto('site', null, 1);
  banco.criarDemanda({ id: 'd1', titulo: 'Relatório', pasta: '/u/dev/Loja', projeto: 'Loja', criadaEm: 10 });
  banco.criarDemanda({ id: 'd2', titulo: 'Do site', pasta: '/u/dev/site', projeto: 'site', criadaEm: 20 });
  banco.criarDemanda({ id: 'd3', titulo: 'Velha', pasta: '/u/dev/loja', projeto: 'loja', criadaEm: 5 });
  banco.concluirDemanda('d3', 30);
  banco.criarSessao({ id: 'm1', demandaId: 'd1', modo: 'livre', maquina: 'mac', modelo: 'opus', cwd: '/u/dev/Loja', abertaEm: 11 });
  const sessoes = {
    m1: { id: 'm1', cwd: '/u/dev/Loja', status: 'idle', motor: true },
    app: { id: 'app', cwd: '/u/dev/loja/.claude/worktrees/x', status: 'waiting', title: 'ajusta o relatório' },
    vps: { id: 'vps', cwd: '/home/dev/projects/loja', status: 'working', machine: 'vps-dev', firstPrompt: 'confere a trava' },
    outra: { id: 'outra', cwd: '/u/dev/site', status: 'idle', title: 'do site' },
    fim: { id: 'fim', cwd: '/u/dev/loja', status: 'ended', title: 'acabou' },
  };
  const avisos = [];
  const store = { get: (id) => sessoes[id], notify: () => avisos.push('notify') };
  const statusAtual = (id) => sessoes[id]?.status;
  const estadoDe = criarEstadoDe({ banco, statusAtual });
  const chamadas = [];
  const logJob = {
    ligado: falhaDoLogJob !== 'desligado',
    registros: async (nome, limite) => {
      chamadas.push([nome, limite]);
      if (falhaDoLogJob) throw new Error(falhaDoLogJob);
      return [{ description: 'Fez X', status: 'done', machine: 'mac', branch: 'main', loggedAt: '2026-12-07T10:00:00Z' }];
    },
  };
  const linhas = [];
  const routes = createProjetosRoutes({
    banco: semBanco ? null : banco,
    logJob,
    store,
    motor: { conhece: (id) => id === 'm1' },
    sessoes: () => Object.values(sessoes).map((s) => ({ ...s, project: projectOf(s.cwd), name: s.title ?? s.id, lastEventAt: 50 })),
    estadoDe,
    maquinas: () => ['mac', 'vps-dev'],
    isOn: (chave) => chave === 'launch' && launch,
    hasToken: (req) => req.headers.authorization === `Bearer ${TOKEN}`,
    log: (linha) => linhas.push(linha),
    agora: () => 100,
  });
  const server = createServer((req, res) => {
    routes.handle(req, res, new URL(req.url, 'http://x')).then((tratou) => { if (!tratou) sendJson(res, 404, { success: false, error: 'rota não existe' }); });
  });
  await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const pedir = async (caminho, { method = 'GET', body, token = TOKEN, query } = {}) => {
    const resposta = await fetch(base + caminho + (query ?? ''), {
      method,
      headers: { ...(token && { Authorization: `Bearer ${token}` }), 'Content-Type': 'application/json' },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
    return { status: resposta.status, body: await resposta.json().catch(() => null) };
  };
  const close = () => new Promise((resolve) => { server.closeAllConnections(); server.close(resolve); });
  return { pedir, close, banco, avisos, chamadas, linhas };
}

const ROTAS = [
  ['GET', '/api/projetos'], ['GET', '/api/projetos/loja'], ['GET', '/api/projetos/loja/registros'], ['POST', '/api/projetos/loja'],
  ['POST', '/api/ligacoes/app'], ['POST', '/api/ligacoes/app/desligar'],
];

test('todas as rotas novas: token só no cabeçalho (na URL é recusado); banco desligado dá 409', async () => {
  const app = await montar();
  try {
    for (const [method, caminho] of ROTAS) {
      assert.equal((await app.pedir(caminho, { method, token: null, query: `?t=${TOKEN}`, body: method === 'POST' ? {} : undefined })).status, 401, caminho);
    }
  } finally {
    await app.close();
  }
  const semBanco = await montar({ semBanco: true });
  try {
    for (const [method, caminho] of ROTAS) {
      const { status, body } = await semBanco.pedir(caminho, { method, body: method === 'POST' ? {} : undefined });
      assert.equal(status, 409, caminho);
      assert.equal(body.error, 'o motor está desligado');
    }
  } finally {
    await semBanco.close();
  }
});

test('nome malformado na URL dá 400; nome que não existe dá 404; o nome não diferencia maiúsculas', async () => {
  const app = await montar();
  try {
    assert.equal((await app.pedir('/api/projetos/%E0%A4%A')).status, 400);
    assert.equal((await app.pedir(`/api/projetos/${'a'.repeat(201)}`)).status, 400);
    assert.equal((await app.pedir('/api/projetos/%E0%A4%A/registros')).status, 400);
    assert.equal((await app.pedir('/api/projetos/%E0%A4%A', { method: 'POST', body: { escondido: true } })).status, 400);
    assert.equal((await app.pedir('/api/projetos/nao-existe')).status, 404);
    assert.equal((await app.pedir('/api/projetos/nao-existe/registros')).status, 404);
    assert.equal((await app.pedir('/api/projetos/LOJA')).body.data.projeto.nome, 'Loja');
  } finally {
    await app.close();
  }
});

test('GET /api/projetos: grupos por cliente; ?escondidos=1 traz os escondidos', async () => {
  const app = await montar();
  try {
    const { body } = await app.pedir('/api/projetos');
    assert.deepEqual(body.data.grupos.map((g) => [g.cliente, g.projetos.map((p) => [p.nome, p.demandasAbertas, p.rodando])]), [
      ['Gflex', [['Loja', 1, 2]]],
      [null, [['site', 1, 0]]],
    ]);
    app.banco.mudarProjeto('site', { escondido: true });
    assert.deepEqual((await app.pedir('/api/projetos')).body.data.grupos.map((g) => g.cliente), ['Gflex']);
    const todos = await app.pedir('/api/projetos', { query: '?escondidos=1' });
    assert.equal(todos.body.data.escondidos, 1);
    assert.deepEqual(todos.body.data.grupos.at(-1).projetos.map((p) => [p.nome, p.escondido]), [['site', true]]);
  } finally {
    await app.close();
  }
});

test('GET /api/projetos/<nome>: sessões abertas (do motor e de fora), demandas abertas e concluídas', async () => {
  const app = await montar();
  try {
    const { status, body } = await app.pedir('/api/projetos/loja');
    assert.equal(status, 200);
    assert.deepEqual(body.data.sessoes.map((s) => [s.id, s.deFora]), [['m1', false], ['app', true], ['vps', true]]);
    assert.deepEqual(body.data.demandas.abertas.map((d) => [d.id, d.estado.estado]), [['d1', 'parada']]);
    assert.deepEqual(body.data.demandas.concluidas.map((d) => d.id), ['d3']);
  } finally {
    await app.close();
  }
});

test('registros: os 20 mais novos pelo nome do projeto; falha vira { erro } com o motivo, sem a chave', async () => {
  const app = await montar();
  try {
    const { status, body } = await app.pedir('/api/projetos/LOJA/registros');
    assert.equal(status, 200);
    assert.equal(body.data.registros[0].description, 'Fez X');
    assert.deepEqual(app.chamadas, [['Loja', 20]]);
  } finally {
    await app.close();
  }
  for (const motivo of ['fora do ar', 'chave recusada', 'desligado']) {
    const falha = await montar({ logJob: motivo });
    try {
      const { status, body } = await falha.pedir('/api/projetos/loja/registros');
      assert.equal(status, 200);
      assert.deepEqual(body.data, { erro: motivo });
      assert.ok(!JSON.stringify(body).includes(CHAVE));
    } finally {
      await falha.close();
    }
  }
});

test('POST /api/projetos/<nome>: só com Abrir sessões; muda o cliente e esconde; corpo inválido dá 400', async () => {
  const desligado = await montar({ launch: false });
  try {
    assert.equal((await desligado.pedir('/api/projetos/site', { method: 'POST', body: { cliente: 'X' } })).status, 403);
  } finally {
    await desligado.close();
  }
  const app = await montar();
  try {
    const { status, body } = await app.pedir('/api/projetos/SITE', { method: 'POST', body: { cliente: 'OAB-RJ' } });
    assert.equal(status, 200);
    assert.deepEqual(body.data.projeto, {
      nome: 'site', cliente: 'OAB-RJ', escondido: false, criadoEm: 1, mudadoEm: 100, pastas: {}, repositorios: [], apelidos: [],
    });
    assert.equal((await app.pedir('/api/projetos/site', { method: 'POST', body: { escondido: true } })).body.data.projeto.escondido, true);
    assert.equal((await app.pedir('/api/projetos/site', { method: 'POST', body: { cliente: 'x'.repeat(61) } })).status, 400);
    assert.equal((await app.pedir('/api/projetos/site', { method: 'POST', body: {} })).status, 400);
    assert.equal((await app.pedir('/api/projetos/nao-existe', { method: 'POST', body: { escondido: true } })).status, 404);
  } finally {
    await app.close();
  }
});

test('ligar a uma demanda existente do mesmo projeto: grava a ligação com o nome da sessão e avisa o store; desligar desfaz', async () => {
  const app = await montar();
  try {
    const { status, body } = await app.pedir('/api/ligacoes/vps', { method: 'POST', body: { demandaId: 'd1' } });
    assert.equal(status, 200);
    assert.equal(body.data.demandaId, 'd1');
    assert.deepEqual(app.banco.ligacaoDe('vps'), { sessaoId: 'vps', demandaId: 'd1', maquina: 'vps-dev', titulo: 'confere a trava', ligadaEm: 100 });
    assert.deepEqual(app.avisos, ['notify']);
    const deNovo = await app.pedir('/api/ligacoes/vps', { method: 'POST', body: { demandaId: 'd1' } });
    assert.equal(deNovo.status, 409);
    assert.match(deNovo.body.error, /desligue/);
    assert.deepEqual((await app.pedir('/api/ligacoes/vps/desligar', { method: 'POST' })).body.data, { changed: true });
    assert.equal(app.banco.ligacaoDe('vps'), null);
    assert.deepEqual((await app.pedir('/api/ligacoes/vps/desligar', { method: 'POST' })).body.data, { changed: false });
  } finally {
    await app.close();
  }
});

test('ligar com "Nova demanda": cria a demanda do projeto e da pasta da sessão, sem sessão do motor, e liga', async () => {
  const app = await montar();
  try {
    const { status, body } = await app.pedir('/api/ligacoes/app', { method: 'POST', body: { nova: { titulo: '' } } });
    assert.equal(status, 200);
    const demanda = app.banco.demanda(body.data.demandaId);
    assert.deepEqual([demanda.titulo, demanda.projeto, demanda.pasta], ['ajusta o relatório', 'loja', '/u/dev/loja']);
    assert.equal(app.banco.ligacaoDe('app').demandaId, demanda.id);
    assert.deepEqual(app.banco.sessoesDaDemanda(demanda.id), []);
  } finally {
    await app.close();
  }
});

test('ligar é recusado com o motivo: Ajuste desligado, sessão do motor, demanda concluída, de outro projeto, inexistente', async () => {
  const desligado = await montar({ launch: false });
  try {
    assert.equal((await desligado.pedir('/api/ligacoes/app', { method: 'POST', body: { demandaId: 'd1' } })).status, 403);
    assert.equal((await desligado.pedir('/api/ligacoes/app/desligar', { method: 'POST' })).status, 403);
  } finally {
    await desligado.close();
  }
  const app = await montar();
  try {
    const recusa = async (sessao, body) => {
      const { status, body: resposta } = await app.pedir(`/api/ligacoes/${sessao}`, { method: 'POST', body });
      return [status, resposta.error];
    };
    assert.deepEqual(await recusa('m1', { demandaId: 'd1' }), [409, 'sessões abertas pelo painel já são da demanda delas']);
    assert.deepEqual(await recusa('app', { demandaId: 'd3' }), [409, 'a demanda já foi concluída']);
    assert.deepEqual(await recusa('app', { demandaId: 'd2' }), [409, 'a demanda é de outro projeto']);
    assert.deepEqual(await recusa('app', { demandaId: 'nao-existe' }), [404, 'demanda não encontrada']);
    assert.deepEqual(await recusa('nao-existe', { demandaId: 'd1' }), [404, 'sessão não encontrada']);
    assert.deepEqual(await recusa('fim', { demandaId: 'd1' }), [404, 'sessão não encontrada']);
    assert.equal((await recusa('app', {}))[0], 400);
    assert.equal((await app.pedir('/api/ligacoes/app', { method: 'POST', body: [] })).status, 400);
    assert.equal(app.banco.ligacaoDe('app'), null);
  } finally {
    await app.close();
  }
});
