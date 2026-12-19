import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { createAbrirDemanda, createActionRoutes, pastaVistaDe } from '../src/actions.js';
import { createBanco } from '../src/banco.js';
import { createChat } from '../src/chat.js';
import { createPanelData } from '../src/panel-data.js';
import { normalizeFeatures } from '../src/config.js';
import { fromBrowser, isLocalHook } from '../src/network.js';
import { sendJson } from '../src/http.js';
import { createVigia } from '../src/vigia.js';

const TOKEN = 'token-de-teste';
const PROJECT = mkdtempSync(join(tmpdir(), 'painel-acoes-'));
const NOME = basename(PROJECT);
const NA_VPS = `/home/dev/projects/${NOME}`;
const CADASTRO = Object.freeze([
  { nome: 'Projeto', cliente: null, escondido: false, pastas: { mac: PROJECT, 'vps-dev': NA_VPS }, repositorios: [], apelidos: [] },
]);

/** Servidor de verdade com as rotas de ação e dependências falsas; devolve o que cada uma recebeu. */
async function setup({ semBanco = false, features = {}, agents = [], falhaDoMotor = null, semClaude = false, cadastro = CADASTRO, pastasAusentes = [], maquinaMuda = false, cartao = null, daDemanda = [{ id: 'm1', principalId: null, encerradaEm: null }], concluida = false, bancoReal = null, run = null } = {}) {
  let current = normalizeFeatures(features);
  const calls = [];
  const ended = [];
  const demandas = [];
  const sessions = {
    s1: { id: 's1', cwd: PROJECT, status: 'idle' },
    bg: { id: 'bg', cwd: PROJECT, status: 'working' },
    m1: { id: 'm1', cwd: PROJECT, status: 'working', motor: true },
    remota: { id: 'remota', cwd: '/srv/x', status: 'idle', machine: 'vps' },
    mv: { id: 'mv', cwd: NA_VPS, status: 'idle', machine: 'vps-dev', motor: true },
  };
  const store = {
    get: (id) => sessions[id],
    all: () => Object.values(sessions),
    noteChat: () => {},
    end: (id) => ended.push(id),
    notify: () => calls.push(['notify']),
  };
  const chat = createChat({ enabled: current.chat });
  const panel = createPanelData({ file: join(mkdtempSync(join(tmpdir(), 'painel-acoes-dados-')), 'painel.json') });
  const control = {
    stopJob: async (id) => { calls.push(['stop', id]); },
    removeJob: async (id) => { calls.push(['rm', id]); },
  };
  const doMotor = new Set(['m1']);
  const motor = {
    disponivel: () => !semClaude,
    conhece: (id) => doMotor.has(id),
    abrir: async ({ dono, modelo, pedido, maquina, modo, roteiro }) => {
      if (falhaDoMotor) throw Object.assign(new Error(falhaDoMotor.message), { code: falhaDoMotor.code });
      calls.push(['abrir', { pasta: dono.pasta, titulo: dono.titulo, modelo, pedido, maquina, modo, roteiro }]);
      doMotor.add('nova-1');
      return 'nova-1';
    },
    enviar: async (id, texto) => {
      if (falhaDoMotor) throw Object.assign(new Error(falhaDoMotor.message), { code: falhaDoMotor.code });
      calls.push(['enviar', id, texto]);
      return 'delivered';
    },
    interromper: async (id) => { calls.push(['interromper', id]); return { interrompida: true, naFila: 0 }; },
    encerrar: (id) => { calls.push(['encerrar', id]); return true; },
    trocarModo: async (id, modo) => {
      if (modo !== 'analise') throw Object.assign(new Error('a troca na mesma sessão é só entre Investigação e Análise'), { code: 'modo-invalido' });
      calls.push(['trocarModo', id, modo]);
      return 'queued';
    },
    passarParaLivre: async (id, pedido) => {
      if (falhaDoMotor) throw Object.assign(new Error(falhaDoMotor.message), { code: falhaDoMotor.code });
      calls.push(['passarParaLivre', id, pedido]);
      doMotor.add('livre-1');
      return 'livre-1';
    },
    descartarProposta: (id) => calls.push(['descartarProposta', id]),
    concluir: (id) => { calls.push(['concluir', id]); return true; },
    cartaoDaFilha: (id) => (id === 'm1' ? cartao : null),
    abrirFilha: async (id, escolha) => {
      if (falhaDoMotor) throw Object.assign(new Error(falhaDoMotor.message), { code: falhaDoMotor.code });
      calls.push(['abrirFilha', id, escolha]);
      doMotor.add('filha-1');
      return 'filha-1';
    },
    recusarFilha: (id, recusa) => calls.push(['recusarFilha', id, recusa]),
    abrirFilhaDoDono: async (id, pedido) => {
      if (falhaDoMotor) throw Object.assign(new Error(falhaDoMotor.message), { code: falhaDoMotor.code });
      calls.push(['abrirFilhaDoDono', id, pedido]);
      doMotor.add('filha-2');
      return 'filha-2';
    },
    continuar: (id) => { calls.push(['continuar', id]); return false; },
  };
  const banco = {
    criarDemanda: (demanda) => demandas.push(demanda),
    demanda: (id) => (id === 'd1' ? { id, projeto: 'Projeto', concluidaEm: concluida ? 5 : null } : null),
    sessoesDaDemanda: (id) => (id === 'd1' ? daDemanda : []),
    sessao: (id) => (doMotor.has(id) ? { id, demandaId: 'd1' } : null),
  };
  const discovery = { latest: () => agents, refresh: async () => agents };
  const vigia = createVigia({ file: join(mkdtempSync(join(tmpdir(), 'painel-acoes-vigia-')), 'vigia.json') });
  const errors = [];
  const actions = createActionRoutes({
    store,
    chat,
    panel,
    control,
    discovery,
    motor,
    banco: semBanco ? null : (bancoReal ?? banco),
    cadastro: () => cadastro,
    run,
    maquinas: () => ['mac', 'vps-dev'],
    pastaExiste: async (maquina, caminho) => {
      if (maquinaMuda) throw new Error('ssh: tempo esgotado');
      return !pastasAusentes.includes(caminho);
    },
    features: { get: () => current, set: (next) => { current = normalizeFeatures(next); chat.setEnabled(current.chat); return current; } },
    isLoopback: (req) => isLocalHook(req.socket.remoteAddress ?? '', req.headers),
    isHookCaller: (req) => isLocalHook(req.socket.remoteAddress ?? '', req.headers) && !fromBrowser(req.headers),
    hasToken: (req) => req.headers.authorization === `Bearer ${TOKEN}`,
    vigia,
    logError: (context) => errors.push(context),
    log: () => {},
  });
  const server = createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    actions.handle(req, res, url).then((handled) => { if (!handled) sendJson(res, 404, { success: false }); });
  });
  await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = async (path, body, headers = {}) => {
    const response = await fetch(base + path, {
      method: 'POST',
      headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body ?? {}),
    });
    return { status: response.status, body: response.status === 204 ? null : await response.json().catch(() => null) };
  };
  const close = () => new Promise((resolve) => { server.closeAllConnections?.(); server.close(resolve); });
  const get = async (path) => {
    const response = await fetch(base + path, { headers: { Authorization: `Bearer ${TOKEN}` } });
    return { status: response.status, body: await response.json().catch(() => null) };
  };
  return { post, get, close, calls, ended, demandas, errors, panel, chat, vigia, base, features: () => current };
}

test('Nova demanda: só abre na pasta que existe na máquina; a filha não confere', async () => {
  const ausente = await setup({ features: { launch: true }, pastasAusentes: [PROJECT] });
  try {
    const noMac = await ausente.post('/api/demandas', { titulo: 'T', pasta: PROJECT, pedido: 'x' });
    assert.deepEqual([noMac.status, noMac.body.error], [400, `a pasta ${PROJECT} não existe no Mac; clone antes`]);
    assert.equal(ausente.demandas.length, 0, 'nada é criado');
  } finally {
    await ausente.close();
  }
  const muda = await setup({ features: { launch: true }, maquinaMuda: true });
  try {
    const semResposta = await muda.post('/api/demandas', { titulo: 'T', pasta: PROJECT, pedido: 'x' });
    assert.deepEqual([semResposta.status, semResposta.body.error], [502, 'não consegui falar com a máquina para conferir a pasta no Mac']);
    assert.equal(muda.demandas.length, 0);
    assert.equal((await muda.post('/api/demandas', { titulo: 'Filha', parentId: 's1', pedido: 'x' })).status, 200, 'a filha não pergunta à máquina');
  } finally {
    await muda.close();
  }
});

test('Ajustes: só muda do próprio Mac e com token; pelo proxy (celular) é recusado', async () => {
  const app = await setup();
  try {
    assert.equal((await app.post('/api/settings', { chat: true }, { Authorization: 'Bearer errado' })).status, 401);
    const viaProxy = await app.post('/api/settings', { chat: true }, { 'X-Forwarded-For': '100.64.0.5' });
    assert.equal(viaProxy.status, 403);
    assert.match(viaProxy.body.error, /abra o painel no Mac/);
    assert.equal(app.features().chat, false);
    const local = await app.post('/api/settings', { chat: true, launch: 'sim', outra: true });
    assert.equal(local.status, 200);
    assert.deepEqual(local.body.data.features, { chat: true, launch: false, closeRemove: false, machines: false });
    assert.equal((await app.post('/api/settings', { nada: 1 })).status, 400);
    const read = async (headers) => (await fetch(`${app.base}/api/settings`, { headers: { Authorization: `Bearer ${TOKEN}`, ...headers } })).json();
    assert.equal((await read({})).data.canChange, true);
    assert.equal((await read({ 'X-Forwarded-For': '100.64.0.5' })).data.canChange, false);
    assert.equal((await read({ 'X-Forwarded-For': '100.64.0.5' })).data.features.chat, true);
  } finally {
    await app.close();
  }
});

test('grupo 2 desligado: mensagem, abrir e fechar respondem 403 "desligado nos Ajustes"', async () => {
  const app = await setup({ agents: [{ sessionId: 'bg', kind: 'background', jobId: 'abcd1234' }] });
  try {
    for (const [path, body] of [['/api/sessions/s1/message', { text: 'oi' }], ['/api/demandas', { titulo: 'T', pasta: PROJECT, pedido: 'x' }], ['/api/sessions/bg/close'], ['/api/sessions/bg/remove']]) {
      const result = await app.post(path, body);
      assert.equal(result.status, 403, path);
      assert.equal(result.body.error, 'desligado nos Ajustes');
    }
    assert.deepEqual(app.calls, []);
    const projects = await fetch(`${app.base}/api/projects`, { headers: { Authorization: `Bearer ${TOKEN}` } });
    assert.equal(projects.status, 403);
  } finally {
    await app.close();
  }
});

test('arquivar vale sempre (grupo 1) e pede token', async () => {
  const app = await setup();
  try {
    assert.equal((await app.post('/api/sessions/s1/archive', {}, { Authorization: '' })).status, 401);
    assert.equal((await app.post('/api/sessions/s1/archive')).body.data.changed, true);
    assert.equal(app.panel.isArchived('s1'), true);
    assert.equal((await app.post('/api/sessions/s1/unarchive')).body.data.changed, true);
    assert.equal((await app.post('/api/sessions/nao-existe/archive')).status, 404);
  } finally {
    await app.close();
  }
});

test('chat ligado: mensagem para sessão que ainda não ouve dá 409; com o hook esperando, entrega', async () => {
  const app = await setup({ features: { chat: true } });
  try {
    assert.equal((await app.post('/api/sessions/s1/message', { text: 'oi' })).status, 409);
    assert.equal((await app.post('/api/sessions/s1/message', { text: '' })).status, 400);
    assert.equal((await app.post('/api/sessions/s1/message', { text: 'x'.repeat(4001) })).status, 400);
    assert.equal((await app.post('/api/sessions/remota/message', { text: 'oi' })).status, 409);
    const waiting = fetch(`${app.base}/chat/wait`, { method: 'POST', body: JSON.stringify({ session_id: 's1', hook_event_name: 'Stop' }) });
    await new Promise((resolve) => { setTimeout(resolve, 100); });
    const sent = await app.post('/api/sessions/s1/message', { text: 'roda os testes' });
    assert.equal(sent.body.data.status, 'delivered');
    const response = await waiting;
    assert.equal(response.status, 200);
    const text = await response.text();
    assert.match(text, /Painel Claude/);
    assert.ok(text.endsWith('roda os testes'));
  } finally {
    await app.close();
  }
});

test('/chat/wait: com o ajuste desligado responde 204 na hora; pelo proxy, 403', async () => {
  const app = await setup();
  try {
    const started = Date.now();
    const off = await fetch(`${app.base}/chat/wait`, { method: 'POST', body: JSON.stringify({ session_id: 's1', hook_event_name: 'Stop' }) });
    assert.equal(off.status, 204);
    assert.ok(Date.now() - started < 1000);
    const proxied = await fetch(`${app.base}/chat/wait`, { method: 'POST', headers: { 'X-Forwarded-For': '1.2.3.4' }, body: '{}' });
    assert.equal(proxied.status, 403);
    // Uma página aberta no navegador do Mac também sai do 127.0.0.1, mas não lê as mensagens do dono.
    const pagina = await fetch(`${app.base}/chat/wait`, { method: 'POST', headers: { Origin: 'https://site.qualquer' }, body: '{}' });
    assert.equal(pagina.status, 403);
  } finally {
    await app.close();
  }
});

test('desligar o chat nos Ajustes solta o hook pendurado com 204', async () => {
  const app = await setup({ features: { chat: true } });
  try {
    const waiting = fetch(`${app.base}/chat/wait`, { method: 'POST', body: JSON.stringify({ session_id: 's1', hook_event_name: 'Stop' }) });
    await new Promise((resolve) => { setTimeout(resolve, 100); });
    await app.post('/api/settings', { chat: false });
    assert.equal((await waiting).status, 204);
  } finally {
    await app.close();
  }
});

test('Nova demanda: só em pasta de projeto conhecida e com modelo da lista; filha abre na pasta da mãe', async () => {
  const app = await setup({ features: { launch: true } });
  try {
    assert.equal((await app.post('/api/demandas', { titulo: 'T', pasta: '/etc', pedido: 'x' })).status, 400);
    assert.equal((await app.post('/api/demandas', { titulo: 'T', pasta: PROJECT, pedido: 'x', modelo: 'gpt' })).status, 400);
    const aberta = await app.post('/api/demandas', { titulo: 'Filtro', pasta: PROJECT, pedido: 'investigue', modelo: 'haiku' });
    assert.equal(aberta.status, 200);
    assert.equal(aberta.body.data.sessionId, 'nova-1');
    assert.equal(aberta.body.data.demandaId, app.demandas[0].id);
    assert.deepEqual([app.demandas[0].titulo, app.demandas[0].projeto], ['Filtro', 'Projeto'], 'o nome é o do cadastro, não o da pasta');
    assert.equal(app.demandas[0].spec, null, 'a Spec é opcional');
    assert.equal((await app.post('/api/demandas', { titulo: 'T', pasta: PROJECT, pedido: 'x', spec: 'issue 223' })).status, 400, 'Spec fora do formato');
    assert.equal((await app.post('/api/demandas', { titulo: 'Com Spec', pasta: PROJECT, pedido: 'x', spec: ' gflexdev/painel-claude#223 ' })).status, 200);
    assert.equal(app.demandas[1].spec, 'gflexdev/painel-claude#223');
    assert.equal((await app.post('/api/demandas', { titulo: 'Filha', parentId: 's1', pedido: 'testes' })).status, 200);
    assert.equal((await app.post('/api/demandas', { titulo: 'X', parentId: 'remota', pedido: 'x' })).status, 404);
    assert.deepEqual(app.calls.map(([, args]) => [args.pasta, args.modelo, args.pedido, args.modo]), [[PROJECT, 'haiku', 'investigue', 'livre'], [PROJECT, 'opus', 'x', 'livre'], [PROJECT, 'opus', 'testes', 'livre']]);
    assert.equal(app.panel.parentOf('nova-1'), 's1');
  } finally {
    await app.close();
  }
});

test('fechar e apagar: só sessões de segundo plano, pelo id curto; interativa dá 409 e nada roda', async () => {
  const app = await setup({ features: { closeRemove: true }, agents: [{ sessionId: 'bg', kind: 'background', jobId: 'abcd1234' }] });
  try {
    const interactive = await app.post('/api/sessions/s1/close');
    assert.equal(interactive.status, 409);
    assert.deepEqual(app.calls, []);
    assert.equal((await app.post('/api/sessions/bg/close')).status, 200);
    assert.equal((await app.post('/api/sessions/bg/remove')).status, 200);
    assert.deepEqual(app.calls, [['stop', 'abcd1234'], ['rm', 'abcd1234']]);
    assert.deepEqual(app.ended, ['bg', 'bg']);
  } finally {
    await app.close();
  }
});

test('pastaVistaDe: a sessão que ganhou pasta agora vira a raiz do projeto naquela máquina', () => {
  assert.deepEqual(pastaVistaDe(undefined, { cwd: '/u/dev/site/.claude/worktrees/x' }, 7), { maquina: 'mac', caminho: '/u/dev/site', nome: 'site', vistaEm: 7 });
  assert.equal(pastaVistaDe(undefined, { cwd: '/home/dev/projects/site', machine: 'vps-dev' }, 7).maquina, 'vps-dev');
  assert.equal(pastaVistaDe({ cwd: '/u/dev/site' }, { cwd: '/u/dev/site', status: 'idle' }, 7), null);
  assert.equal(pastaVistaDe({ cwd: '/u/dev/site' }, undefined, 7), null);
  assert.equal(pastaVistaDe(undefined, { id: 'sem-pasta' }, 7), null);
});

test('GET /api/projects: os projetos cadastrados, com a pasta de cada máquina', async () => {
  const app = await setup({ features: { launch: true } });
  try {
    const { status, body } = await app.get('/api/projects');
    assert.equal(status, 200);
    assert.deepEqual(body.data.projects, [{ nome: 'Projeto', cliente: null, pastas: { mac: PROJECT, 'vps-dev': NA_VPS } }]);
  } finally {
    await app.close();
  }
  const escondido = await setup({ features: { launch: true }, cadastro: [{ ...CADASTRO[0], escondido: true }] });
  try {
    assert.deepEqual((await escondido.get('/api/projects')).body.data.projects, [], 'projeto escondido sai da Nova demanda');
  } finally {
    await escondido.close();
  }
});

test('Nova demanda: a Sessão principal abre sempre no Mac do painel, na pasta do projeto lá; a filha abre na máquina da mãe', async () => {
  const app = await setup({ features: { launch: true } });
  try {
    const daVps = await app.post('/api/demandas', { titulo: 'T', pasta: NA_VPS, pedido: 'x', maquina: 'vps-dev' });
    assert.deepEqual([daVps.status, daVps.body.error], [400, 'escolha uma pasta de projeto da lista'], 'a pasta de outra Máquina não serve');
    assert.equal((await app.post('/api/demandas', { titulo: 'T', pasta: PROJECT, pedido: 'x', maquina: 'vps-dev' })).status, 200, 'a Máquina pedida não conta');
    assert.equal((await app.post('/api/demandas', { titulo: 'Filha', parentId: 'mv', pedido: 'x' })).status, 200);
    assert.equal((await app.post('/api/demandas', { titulo: 'Filha', parentId: 's1', pedido: 'x', maquina: 'vps-dev' })).status, 200);
    assert.deepEqual(app.calls.map(([, a]) => [a.maquina, a.pasta, a.roteiro]), [['mac', PROJECT, true], ['vps-dev', NA_VPS, false], ['mac', PROJECT, false]], 'só a principal leva o Roteiro');
  } finally {
    await app.close();
  }
  const semPasta = await setup({ features: { launch: true }, cadastro: [{ ...CADASTRO[0], pastas: { 'vps-dev': NA_VPS } }] });
  try {
    const filha = await semPasta.post('/api/demandas', { titulo: 'Filha', parentId: 's1', pedido: 'x' });
    assert.deepEqual([filha.status, filha.body.error], [400, 'a pasta da sessão mãe não é de nenhum projeto cadastrado']);
    assert.equal((await semPasta.post('/api/demandas', { titulo: 'T', pasta: PROJECT, pedido: 'x' })).status, 400);
  } finally {
    await semPasta.close();
  }
});

/** Deixa o hook do chat de s1 esperando, para a próxima mensagem ser entregue. */
async function listening(app) {
  const waiting = fetch(`${app.base}/chat/wait`, { method: 'POST', body: JSON.stringify({ session_id: 's1', hook_event_name: 'Stop' }) });
  await new Promise((resolve) => { setTimeout(resolve, 100); });
  return waiting;
}

test('pedido com "vigiar" liga a vigia da sessão; sem "vigiar" não liga', async () => {
  const app = await setup({ features: { chat: true } });
  try {
    let waiting = listening(app);
    const plain = await app.post('/api/sessions/s1/message', { text: 'roda os testes' });
    assert.equal(plain.status, 200);
    assert.equal(plain.body.data.watched, false);
    assert.equal(app.vigia.isWatched('s1'), false);
    await waiting;
    waiting = listening(app);
    const watched = await app.post('/api/sessions/s1/message', { text: 'agora o build', vigiar: true });
    assert.equal(watched.status, 200);
    assert.equal(watched.body.data.watched, true);
    assert.equal(app.vigia.isWatched('s1'), true);
    await waiting;
  } finally {
    await app.close();
  }
});

test('pedido com "vigiar" que não chega à sessão não liga a vigia', async () => {
  const app = await setup({ features: { chat: true } });
  try {
    assert.equal((await app.post('/api/sessions/s1/message', { text: 'oi', vigiar: true })).status, 409);
    assert.equal((await app.post('/api/sessions/s1/message', { text: '', vigiar: true })).status, 400);
    assert.equal(app.vigia.isWatched('s1'), false);
  } finally {
    await app.close();
  }
});

test('Nova demanda com "vigiar" liga a vigia da sessão na hora; sem "vigiar" não liga', async () => {
  const app = await setup({ features: { launch: true } });
  try {
    await app.post('/api/demandas', { titulo: 'T', pasta: PROJECT, pedido: 'x' });
    assert.equal(app.vigia.isWatched('nova-1'), false);
    const vigiada = await app.post('/api/demandas', { titulo: 'T', pasta: PROJECT, pedido: 'x', vigiar: true });
    assert.equal(vigiada.body.data.vigiar, true);
    assert.equal(app.vigia.isWatched('nova-1'), true);
  } finally {
    await app.close();
  }
});

test('sessão do motor: a mensagem vai ao motor mesmo com o chat desligado; interromper e encerrar só nela', async () => {
  const app = await setup();
  try {
    const mensagem = await app.post('/api/sessions/m1/message', { text: 'continua', vigiar: true });
    assert.equal(mensagem.status, 200);
    assert.equal(mensagem.body.data.status, 'delivered');
    assert.equal(app.vigia.isWatched('m1'), true);
    assert.equal((await app.post('/api/sessions/m1/interrupt')).status, 200);
    assert.equal((await app.post('/api/sessions/s1/interrupt')).status, 409);
    assert.equal((await app.post('/api/sessions/m1/remove')).status, 409);
    assert.equal((await app.post('/api/sessions/m1/close')).status, 200);
    assert.deepEqual(app.calls, [['enviar', 'm1', 'continua'], ['interromper', 'm1'], ['encerrar', 'm1']]);
  } finally {
    await app.close();
  }
});

test('/chat/wait de sessão do motor responde 204 na hora, mesmo com o chat ligado', async () => {
  const app = await setup({ features: { chat: true } });
  try {
    const response = await fetch(`${app.base}/chat/wait`, { method: 'POST', body: JSON.stringify({ session_id: 'm1', hook_event_name: 'Stop' }) });
    assert.equal(response.status, 204);
  } finally {
    await app.close();
  }
});

test('Encerrar durante a abertura ou a retomada não vira erro do claude: 409 com aviso calmo, fora do log de erros', async () => {
  const app = await setup({ features: { launch: true }, falhaDoMotor: { code: 'encerrada', message: 'sessão encerrada' } });
  try {
    const demanda = await app.post('/api/demandas', { titulo: 'T', pasta: PROJECT, pedido: 'x' });
    assert.equal(demanda.status, 409);
    assert.match(demanda.body.error, /encerrada/);
    assert.equal((await app.post('/api/sessions/m1/message', { text: 'continua' })).status, 409);
    assert.deepEqual(app.errors, []);
  } finally {
    await app.close();
  }
  const quebrado = await setup({ features: { launch: true }, falhaDoMotor: { message: `o claude não abriu: ${'x'.repeat(1000)}` } });
  try {
    const demanda = await quebrado.post('/api/demandas', { titulo: 'T', pasta: PROJECT, pedido: 'x' });
    assert.equal(demanda.status, 502);
    assert.equal(demanda.body.error.length, 300);
    const mensagem = await quebrado.post('/api/sessions/m1/message', { text: 'continua' });
    assert.equal(mensagem.status, 502);
    assert.equal(mensagem.body.error.length, 300);
  } finally {
    await quebrado.close();
  }
});

test('mensagem para sessão do motor que o banco já não tem dá 404, não 502', async () => {
  const app = await setup({ falhaDoMotor: { code: 'nao-encontrada', message: 'sessão não encontrada' } });
  try {
    const mensagem = await app.post('/api/sessions/m1/message', { text: 'continua' });
    assert.equal(mensagem.status, 404);
    assert.match(mensagem.body.error, /não encontrada/);
  } finally {
    await app.close();
  }
});

test('sem o claude, Nova demanda dá 502 e nada é criado', async () => {
  const app = await setup({ features: { launch: true }, semClaude: true });
  try {
    const demanda = await app.post('/api/demandas', { titulo: 'T', pasta: PROJECT, pedido: 'x' });
    assert.equal(demanda.status, 502);
    assert.match(demanda.body.error, /não achei o comando claude/);
    assert.deepEqual(app.demandas, []);
    assert.deepEqual(app.calls, []);
  } finally {
    await app.close();
  }
});

test('Nova demanda com modo: Investigação vai ao motor; modo fora da lista dá 400', async () => {
  const app = await setup({ features: { launch: true } });
  try {
    assert.equal((await app.post('/api/demandas', { titulo: 'T', pasta: PROJECT, pedido: 'x', modo: 'implementacao' })).status, 400);
    assert.equal((await app.post('/api/demandas', { titulo: 'Boletos', pasta: PROJECT, pedido: 'ache', modo: 'investigacao' })).status, 200);
    assert.equal(app.calls[0][1].modo, 'investigacao');
  } finally {
    await app.close();
  }
});

test('troca de modo e proposta: só em sessão do motor; modo inválido dá 400; aceitar pela proposta dá 400', async () => {
  const app = await setup();
  try {
    assert.equal((await app.post('/api/sessions/m1/modo', { modo: 'analise' })).body.data.status, 'queued');
    assert.equal((await app.post('/api/sessions/m1/modo', { modo: 'livre' })).status, 400);
    assert.equal((await app.post('/api/sessions/s1/modo', { modo: 'analise' })).status, 409);
    assert.equal((await app.post('/api/sessions/m1/proposta', { aceitar: true })).status, 400);
    assert.equal((await app.post('/api/sessions/m1/proposta', { aceitar: false })).status, 200);
    assert.equal((await app.post('/api/sessions/m1/modo', { modo: 'analise' }, { Authorization: 'Bearer outro' })).status, 401);
    assert.deepEqual(app.calls, [['trocarModo', 'm1', 'analise'], ['descartarProposta', 'm1']]);
  } finally {
    await app.close();
  }
});

test('Passar para Livre com o Abrir sessões desligado: 403, nada abre', async () => {
  const app = await setup();
  try {
    const resposta = await app.post('/api/sessions/m1/livre', { pedido: 'Siga.' });
    assert.equal(resposta.status, 403);
    assert.deepEqual(app.calls, []);
  } finally {
    await app.close();
  }
});

test('Passar para Livre: pedido validado; a nova herda a vigia; a falha volta com o motivo e a de leitura fica', async () => {
  const app = await setup({ features: { launch: true } });
  try {
    app.vigia.watch('m1');
    assert.equal((await app.post('/api/sessions/m1/livre', { pedido: ' ' })).status, 400);
    const aberta = await app.post('/api/sessions/m1/livre', { pedido: 'Siga a entrega abaixo.', comEntrega: true });
    assert.equal(aberta.status, 200);
    assert.equal(aberta.body.data.sessionId, 'livre-1');
    assert.deepEqual(app.calls, [['passarParaLivre', 'm1', { pedido: 'Siga a entrega abaixo.', comEntrega: true }]]);
    assert.equal(app.vigia.isWatched('livre-1'), true);
  } finally {
    await app.close();
  }
  const falha = await setup({ features: { launch: true }, falhaDoMotor: { message: 'o claude não abriu: x' } });
  try {
    const resposta = await falha.post('/api/sessions/m1/livre', { pedido: 'Siga.' });
    assert.equal(resposta.status, 502);
    assert.equal(resposta.body.error, 'o claude não abriu: x');
  } finally {
    await falha.close();
  }
});

test('Concluir e Continuar com o motor desligado (sem banco): 409, não erro', async () => {
  const app = await setup({ semBanco: true });
  try {
    assert.equal((await app.post('/api/demandas/d1/concluir')).status, 409);
    assert.equal((await app.post('/api/demandas/d1/continuar')).status, 409);
  } finally {
    await app.close();
  }
});

test('Concluir e Continuar a demanda: 404 sem a demanda; o resultado diz se mudou; mudou avisa o store', async () => {
  const app = await setup();
  try {
    assert.equal((await app.post('/api/demandas/zz/concluir')).status, 404);
    assert.equal((await app.post('/api/demandas/d1/concluir')).body.data.changed, true);
    assert.equal((await app.post('/api/demandas/d1/continuar')).body.data.changed, false);
    // O cartão de uma sessão de fora ligada muda de estado sem evento no store: o aviso manda o snapshot de novo.
    assert.deepEqual(app.calls, [['concluir', 'd1'], ['notify'], ['continuar', 'd1']]);
  } finally {
    await app.close();
  }
});

test('abrirDemanda: a pasta, a máquina e o claude conferidos; o caminho bom grava a Demanda e abre no modo dado', async () => {
  const chamadas = [];
  const demandas = [];
  const vigiadas = [];
  const fazer = ({ existe = true, muda = false, disponivel = true } = {}) => createAbrirDemanda({
    banco: { criarDemanda: (d) => demandas.push(d) },
    motor: {
      disponivel: () => disponivel,
      abrir: async (o) => { chamadas.push(o); return 'sessao-1'; },
    },
    pastaExiste: async () => {
      if (muda) throw new Error('ssh: tempo esgotado');
      return existe;
    },
    vigia: { watch: (id) => { vigiadas.push(id); return true; } },
    log: () => {},
  });
  const pedido = {
    titulo: 'Review #1015 · BETA', pasta: '/home/dev/projects/jaguar-beta', projeto: 'BETA', maquina: 'vps-dev',
    modelo: 'opus', modo: 'revisao', pedido: '/jp:pr-review 1015 --session', vigiar: true,
  };
  const erro = (p) => p.then(() => null, (e) => e);
  const semPasta = await erro(fazer({ existe: false })(pedido));
  assert.equal(semPasta.status, 400);
  assert.equal(semPasta.message, 'a pasta /home/dev/projects/jaguar-beta não existe na vps-dev; clone antes ou escolha outra máquina');
  assert.equal((await erro(fazer({ muda: true })(pedido))).status, 502);
  assert.equal((await erro(fazer({ disponivel: false })(pedido))).status, 502);
  assert.equal(demandas.length, 0, 'nada gravado antes das conferências');
  const aberta = await fazer()(pedido);
  assert.equal(aberta.sessionId, 'sessao-1');
  assert.equal(demandas[0].projeto, 'BETA');
  assert.equal(demandas[0].id, aberta.demandaId);
  assert.deepEqual(chamadas[0].dono, { tipo: 'demanda', ...demandas[0] });
  assert.deepEqual({ ...chamadas[0], dono: undefined }, {
    dono: undefined, modelo: 'opus', pedido: '/jp:pr-review 1015 --session', maquina: 'vps-dev', modo: 'revisao', roteiro: true,
  });
  assert.deepEqual(vigiadas, ['sessao-1']);
});

const CARTAO_DA_FILHA = Object.freeze({ id: 'c1', titulo: 'Sonda', pedido: 'Sonde', repositorio: '.', modo: 'livre', porque: 'Limpar o contexto', ticket: null, desde: 1 });

test('cartão da filha: escolher confere a pasta do projeto naquela Máquina e abre lá; a filha herda a vigia e fica na Família da principal', async () => {
  const app = await setup({ features: { launch: true }, cartao: CARTAO_DA_FILHA });
  try {
    app.vigia.watch('m1');
    const aberta = await app.post('/api/sessions/m1/filha', { cartao: 'c1', maquina: 'vps-dev' });
    assert.deepEqual([aberta.status, aberta.body.data.sessionId], [200, 'filha-1']);
    assert.deepEqual(app.calls, [['abrirFilha', 'm1', { cartao: 'c1', maquina: 'vps-dev', pasta: NA_VPS }]]);
    assert.equal(app.panel.parentOf('filha-1'), 'm1');
    assert.equal(app.vigia.isWatched('filha-1'), true);
    assert.equal((await app.post('/api/sessions/m1/filha', { cartao: 'c0', maquina: 'vps-dev' })).status, 409, 'cartão já respondido');
    assert.equal((await app.post('/api/sessions/m1/filha', { cartao: 'c1', maquina: 'macbook' })).status, 400, 'Máquina fora da escolha');
    assert.equal((await app.post('/api/sessions/s1/filha', { cartao: 'c1', maquina: 'mac' })).status, 409, 'só sessões do motor');
  } finally {
    await app.close();
  }
  const subpasta = await setup({ features: { launch: true }, cartao: { ...CARTAO_DA_FILHA, repositorio: 'api' }, pastasAusentes: [`${NA_VPS}/api`] });
  try {
    const recusada = await subpasta.post('/api/sessions/m1/filha', { cartao: 'c1', maquina: 'vps-dev' });
    assert.deepEqual([recusada.status, recusada.body.error], [400, `a pasta ${NA_VPS}/api não existe na vps-dev; clone antes ou escolha outra máquina`]);
    assert.deepEqual(subpasta.calls, [], 'nada abre');
  } finally {
    await subpasta.close();
  }
  const semPasta = await setup({ features: { launch: true }, cartao: CARTAO_DA_FILHA, cadastro: [{ ...CADASTRO[0], pastas: { mac: PROJECT } }] });
  try {
    const recusada = await semPasta.post('/api/sessions/m1/filha', { cartao: 'c1', maquina: 'vps-dev' });
    assert.deepEqual([recusada.status, recusada.body.error], [400, 'o projeto Projeto não tem pasta na vps-dev']);
  } finally {
    await semPasta.close();
  }
});

test('cartão da filha: recusar leva o motivo à principal, mesmo com o Abrir sessões desligado; escolher, não', async () => {
  const app = await setup({ cartao: CARTAO_DA_FILHA });
  try {
    assert.equal((await app.post('/api/sessions/m1/filha', { cartao: 'c1', maquina: 'vps-dev' })).status, 403);
    assert.equal((await app.post('/api/sessions/m1/filha', { cartao: 'c1', recusar: true, motivo: ' ' })).status, 400);
    assert.equal((await app.post('/api/sessions/m1/filha', { cartao: 'c1', recusar: true, motivo: 'Faça aí mesmo.' })).status, 200);
    assert.deepEqual(app.calls, [['recusarFilha', 'm1', { cartao: 'c1', motivo: 'Faça aí mesmo.' }]]);
  } finally {
    await app.close();
  }
});

const PEDIDO_DO_DONO = Object.freeze({ pedido: 'Sonde se o SDK por ssh liga só os plugins do Perfil.\nSó leia.', repositorio: '.', modo: 'investigacao', maquina: 'vps-dev' });

test('filha pedida pelo dono (#245): abre na Máquina escolhida como filha da principal aberta da Demanda, com o título tirado do pedido', async () => {
  const app = await setup({ features: { launch: true }, daDemanda: [{ id: 'velha', principalId: null, encerradaEm: 3 }, { id: 'm1', principalId: null, encerradaEm: null }, { id: 'f0', principalId: 'm1', encerradaEm: null }] });
  try {
    app.vigia.watch('m1');
    const aberta = await app.post('/api/demandas/d1/filha', PEDIDO_DO_DONO);
    assert.deepEqual([aberta.status, aberta.body.data.sessionId], [200, 'filha-2']);
    assert.deepEqual(app.calls, [['abrirFilhaDoDono', 'm1', {
      titulo: 'Sonde se o SDK por ssh liga só os plugins do Perfil.', pedido: PEDIDO_DO_DONO.pedido, repositorio: '.', modo: 'investigacao', ticket: null, maquina: 'vps-dev', pasta: NA_VPS,
    }]]);
    assert.equal(app.panel.parentOf('filha-2'), 'm1', 'entra na Família da principal');
    assert.equal(app.vigia.isWatched('filha-2'), true, 'e herda a vigia dela');
    const recusa = async (corpo, status, erro) => {
      const r = await app.post('/api/demandas/d1/filha', { ...PEDIDO_DO_DONO, ...corpo });
      assert.deepEqual([r.status, r.body.error], [status, erro], JSON.stringify(corpo));
    };
    await recusa({ pedido: '  ' }, 400, 'escreva o pedido da filha');
    await recusa({ modo: 'revisao' }, 400, 'modo deve ser livre, investigacao, analise');
    await recusa({ repositorio: '../x' }, 400, 'repositorio deve ser "." (a Pasta do projeto)');
    await recusa({ maquina: 'macbook' }, 400, 'escolha uma das Máquinas do cartão');
    assert.equal((await app.post('/api/demandas/d9/filha', PEDIDO_DO_DONO)).status, 404);
    assert.equal(app.calls.length, 1, 'nada mais abriu');
  } finally {
    await app.close();
  }
  const longo = await setup({ features: { launch: true } });
  try {
    await longo.post('/api/demandas/d1/filha', { ...PEDIDO_DO_DONO, pedido: `${'palavra '.repeat(20)}fim` });
    assert.equal(longo.calls[0][2].titulo, `${'palavra '.repeat(7)}pal…`, 'o título corta em 60 caracteres');
  } finally {
    await longo.close();
  }
});

test('filha pedida pelo dono: só com o Abrir sessões ligado, a Demanda aberta e uma principal aberta', async () => {
  const desligado = await setup();
  try {
    assert.equal((await desligado.post('/api/demandas/d1/filha', PEDIDO_DO_DONO)).status, 403);
  } finally {
    await desligado.close();
  }
  for (const [opcoes, erro] of [
    [{ concluida: true }, 'a Demanda já foi concluída'],
    [{ daDemanda: [{ id: 'm1', principalId: null, encerradaEm: 3 }] }, 'a Demanda não tem Sessão principal aberta'],
  ]) {
    const app = await setup({ features: { launch: true }, ...opcoes });
    try {
      const r = await app.post('/api/demandas/d1/filha', PEDIDO_DO_DONO);
      assert.deepEqual([r.status, r.body.error, app.calls], [409, erro, []]);
    } finally {
      await app.close();
    }
  }
});

// ---------- A filha de um Ticket pelo Mapa (#251): banco em memória e o GitHub pelo runner falso ----------

/** O GraphQL da Spec #223 com um livre (#241), um bloqueado (#239) e um feito (#224). */
const MAPA_DO_GITHUB = JSON.stringify({ data: { repository: { issue: {
  number: 223, title: 'Spec', url: 'https://github.com/gflexdev/painel-claude/issues/223',
  subIssues: { nodes: [
    [224, 'Layout do cadastro', 'CLOSED', []], [241, 'Worktree próprio, com push a cada turno', 'OPEN', []], [239, 'As Fichas chegam', 'OPEN', [[236, 'OPEN']]],
  ].map(([number, title, state, bloqueios]) => ({
    number, title, url: `https://github.com/gflexdev/painel-claude/issues/${number}`, state, stateReason: state === 'CLOSED' ? 'COMPLETED' : null,
    repository: { nameWithOwner: 'gflexdev/painel-claude' }, assignees: { nodes: [] },
    blockedBy: { nodes: bloqueios.map(([n, estado]) => ({ number: n, state: estado, repository: { nameWithOwner: 'gflexdev/painel-claude' } })) },
    closedByPullRequestsReferences: { nodes: [] },
  })) },
} } } });

/** A Demanda d1 com a Spec e a principal m1 no banco em memória; o runner responde o `gh` e guarda cada script. */
function comMapa({ assumir = () => '' } = {}) {
  const banco = createBanco({ arquivo: ':memory:' });
  banco.criarDemanda({ id: 'd1', titulo: 'Clientes e Fichas', pasta: PROJECT, projeto: 'Projeto', criadaEm: 1 });
  banco.ligarSpec('d1', 'gflexdev/painel-claude#223');
  banco.criarSessao({ id: 'm1', demandaId: 'd1', modo: 'livre', maquina: 'mac', modelo: 'opus', cwd: PROJECT, abertaEm: 2 });
  const scripts = [];
  const run = async (maquina, script) => {
    scripts.push([maquina.id, script]);
    return script.startsWith('gh issue edit') ? assumir(script) : MAPA_DO_GITHUB;
  };
  return { banco, run, scripts };
}
const DO_TICKET = Object.freeze({ ticket: 'gflexdev/painel-claude#241', pedido: 'Implemente a issue gflexdev/painel-claude#241 e feche-a pelo PR.', repositorio: '.', modo: 'livre', maquina: 'vps-dev' });

test('filha de um Ticket livre pelo Mapa: o painel assume a issue no GitHub e abre a filha "#N · título" na Máquina escolhida', async () => {
  const { banco, run, scripts } = comMapa();
  const app = await setup({ features: { launch: true }, bancoReal: banco, run });
  try {
    app.vigia.watch('m1');
    const aberta = await app.post('/api/demandas/d1/filha', DO_TICKET);
    assert.deepEqual([aberta.status, aberta.body.data?.sessionId], [200, 'filha-2'], JSON.stringify(aberta.body));
    assert.deepEqual(scripts.map(([maquina, script]) => [maquina, script.split(' ').slice(0, 3).join(' ')]), [['mac', 'gh api graphql'], ['mac', 'gh issue edit']], 'lê o Ticket e o assume, pelo Mac');
    assert.equal(scripts[1][1], "gh issue edit 241 --repo 'gflexdev/painel-claude' --add-assignee @me");
    assert.deepEqual(app.calls, [['abrirFilhaDoDono', 'm1', {
      titulo: '#241 · Worktree próprio, com push a cada turno', pedido: DO_TICKET.pedido, repositorio: '.', modo: 'livre', ticket: 'gflexdev/painel-claude#241', maquina: 'vps-dev', pasta: NA_VPS,
    }]]);
    assert.equal(app.panel.parentOf('filha-2'), 'm1', 'na Família da principal');
    assert.equal(app.vigia.isWatched('filha-2'), true);
  } finally {
    await app.close();
  }
});

test('filha de um Ticket pelo Mapa: bloqueado, feito, fora da Spec, já com filha ou sem assumir a issue, nada abre', async () => {
  const { banco, run, scripts } = comMapa({ assumir: () => { throw Object.assign(new Error('gh: To get started with GitHub CLI, please run: gh auth login'), { codigo: 4 }); } });
  const app = await setup({ features: { launch: true }, bancoReal: banco, run });
  const pedir = (extra) => app.post('/api/demandas/d1/filha', { ...DO_TICKET, ...extra });
  try {
    const bloqueado = await pedir({ ticket: 'gflexdev/painel-claude#239' });
    assert.deepEqual([bloqueado.status, bloqueado.body.error], [409, 'o #239 está bloqueado por #236']);
    assert.deepEqual([(await pedir({ ticket: 'gflexdev/painel-claude#224' })).body.error], ['o #224 já está feito']);
    assert.equal((await pedir({ ticket: 'gflexdev/painel-claude#9' })).status, 400, 'fora da Spec');
    assert.equal((await pedir({ modo: 'revisao' })).status, 400, 'modo fora dos da filha');
    assert.equal((await pedir({ maquina: 'macbook' })).status, 400);
    assert.equal((await pedir({ ticket: 241 })).status, 400, 'o Ticket é dono/repo#N');
    const semAssumir = await pedir({});
    assert.deepEqual([semAssumir.status, semAssumir.body.error], [502, 'não consegui assumir a issue gflexdev/painel-claude#241: o gh do Mac está sem login; rode gh auth login no Mac e tente de novo']);
    assert.deepEqual(app.calls, [], 'nada abriu');
    const leitura = await pedir({ modo: 'investigacao' });
    assert.equal(leitura.status, 200, 'a de leitura não assume a issue: abre mesmo sem o gh poder assumir');
    assert.equal(app.calls.at(-1)[2].modo, 'investigacao');
    banco.criarSessao({ id: 'f1', demandaId: 'd1', modo: 'livre', maquina: 'vps-dev', modelo: 'opus', cwd: NA_VPS, abertaEm: 3, principalId: 'm1', titulo: '#241 · Worktree', ticket: 'gflexdev/painel-claude#241' });
    const lidos = scripts.length;
    const repetida = await pedir({});
    assert.deepEqual([repetida.status, repetida.body.error], [409, 'o gflexdev/painel-claude#241 já tem a filha «#241 · Worktree»']);
    assert.equal(scripts.length, lidos, 'sem ler o GitHub');
    banco.encerrarSessao('f1', 4);
    banco.encerrarSessao('m1', 4);
    const encerrada = await pedir({});
    assert.deepEqual([encerrada.status, encerrada.body.error], [409, 'a Demanda não tem Sessão principal aberta']);
  } finally {
    await app.close();
  }
  const desligado = await setup({ bancoReal: comMapa().banco, run });
  try {
    assert.equal((await desligado.post('/api/demandas/d1/filha', DO_TICKET)).status, 403, 'pede o Abrir sessões');
  } finally {
    await desligado.close();
  }
});
