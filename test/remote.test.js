import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRemoteGate, createRemoteRoutes, summarizeTranscript } from '../src/remote.js';
import { createStore } from '../src/store.js';
import { createPermissions } from '../src/permissions.js';
import { sendJson } from '../src/http.js';

const TOKEN = 'token-da-vps-de-teste-com-32-caracteres';
const OTHER_TOKEN = 'token-de-outra-maquina-com-32-chars';
const remotes = { 'vps-dev': { token: TOKEN, address: '100.101.102.103' }, outra: { token: OTHER_TOKEN } };
const viaTunnel = { viaTunnel: true };
const bearer = (token) => ({ authorization: `Bearer ${token}` });

test('só aceita pelo Túnel: fora dele (tailnet, LAN, loopback) é 403, mesmo com o token certo', () => {
  const gate = createRemoteGate(remotes);
  assert.equal(gate.check(bearer(TOKEN)).status, 403);
  assert.equal(gate.check(bearer(TOKEN), { viaTunnel: false }).status, 403);
});

test('pelo Túnel, o token certo identifica a máquina pelo token (o address antigo da tailnet não conta)', () => {
  const gate = createRemoteGate(remotes);
  assert.deepEqual(gate.check(bearer(TOKEN), viaTunnel), { status: 200, machine: 'vps-dev' });
  assert.deepEqual(gate.check(bearer(OTHER_TOKEN), viaTunnel), { status: 200, machine: 'outra' });
});

test('token errado, ausente ou o das telas é recusado com 401', () => {
  const gate = createRemoteGate(remotes);
  assert.equal(gate.check(bearer('x'.repeat(39)), viaTunnel).status, 401);
  assert.equal(gate.check({}, viaTunnel).status, 401);
  assert.equal(gate.check({ authorization: TOKEN }, viaTunnel).status, 401, 'sem "Bearer " não vale');
  assert.equal(gate.check(bearer(`${TOKEN}x`), viaTunnel).status, 401);
});

test('máquina com token curto ou nome inválido é ignorada', () => {
  const gate = createRemoteGate({ curta: { token: 'abc' }, 'Nome Ruim': { token: TOKEN } });
  assert.deepEqual(gate.names, []);
  assert.equal(gate.check(bearer('abc'), viaTunnel).status, 401);
});

test('summarizeTranscript tira meta e resumo do fim do arquivo', () => {
  const text = [
    '{"type":"custom-title","customTitle":"Deploy na VPS"}',
    '{"type":"assistant", cortada',
    '{"type":"user","entrypoint":"sdk-cli","message":{"role":"user","content":"sobe o build"}}',
    '{"type":"assistant","message":{"id":"m1","model":"claude-opus-5-5","usage":{"input_tokens":10,"output_tokens":5},"content":[{"type":"text","text":"**Pronto.**"}]}}',
  ].join('\n');
  const { meta, summary } = summarizeTranscript(text, 3);
  assert.equal(meta.title, 'Deploy na VPS');
  assert.equal(meta.model, 'opus 5.5');
  assert.equal(meta.contextTokens, 15);
  assert.equal(meta.turns, 3);
  assert.equal(summary.lastPrompt, 'sobe o build');
  assert.equal(summary.answer, '**Pronto.**');
});

/** Servidor de teste com as rotas remotas; `from` faz de conta que o pedido veio daquele IP. */
async function startRemote({ tunnel = true, limits, poll, motor } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'painel-remoto-'));
  const store = createStore({ stateFile: join(dir, 'state.json'), eventsLog: join(dir, 'e.log'), debug: false, onError: () => {} });
  const permissions = createPermissions({ timeoutMs: 5000, onChange: () => {} });
  const real = createRemoteGate(remotes);
  const gate = { check: (headers) => real.check(headers, { viaTunnel: tunnel }) };
  const routes = createRemoteRoutes({ gate, store, permissions, ...(limits && { limits }), ...(poll && { poll }), ...(motor && { motor }) });
  const server = createServer((req, res) => {
    routes.handle(req, res, new URL(req.url, 'http://x').pathname)
      .then((handled) => { if (!handled) sendJson(res, 404, {}); })
      .catch((error) => { if (!res.headersSent) sendJson(res, error.status ?? 500, { success: false, error: error.message }); });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (path, body, headers = bearer(TOKEN)) => fetch(`${base}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
  const get = (path, headers = bearer(TOKEN), signal) => fetch(`${base}${path}`, { headers, signal });
  const close = () => {
    server.closeAllConnections();
    server.close();
    rmSync(dir, { recursive: true, force: true });
  };
  return { store, permissions, post, get, routes, close };
}

const event = (hook_event_name, extra = {}) => ({
  session_id: 'vps-s1',
  cwd: '/home/dev/projects/projeto-b',
  transcript_path: '/home/dev/.claude/projects/p/vps-s1.jsonl',
  hook_event_name,
  ...extra,
});

test('evento da VPS entra com a origem marcada e pede o transcript', async (t) => {
  const remote = await startRemote();
  t.after(remote.close);
  const res = await remote.post('/remote/hook', event('UserPromptSubmit', { prompt: 'roda os testes' }));
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { success: true, data: { transcript: true } });
  const [view] = remote.store.view().sessions;
  assert.equal(view.machine, 'vps-dev');
  assert.equal(view.project, 'projeto-b');
  assert.equal(remote.store.get('vps-s1').transcriptPath, null, 'caminho da VPS não é lido no Mac');
});

test('token errado não altera nada (401)', async (t) => {
  const remote = await startRemote();
  t.after(remote.close);
  const res = await remote.post('/remote/hook', event('SessionStart'), bearer('errado'.repeat(6)));
  assert.equal(res.status, 401);
  assert.equal(remote.store.view().sessions.length, 0);
});

test('pedido que não veio pelo Túnel é recusado (403)', async (t) => {
  const remote = await startRemote({ tunnel: false });
  t.after(remote.close);
  const res = await remote.post('/remote/hook', event('SessionStart'));
  assert.equal(res.status, 403);
  assert.equal(remote.store.view().sessions.length, 0);
});

test('corpo grande demais é recusado (413) sem criar sessão', async (t) => {
  const remote = await startRemote({ limits: { hook: 1024, transcript: 2048 } });
  t.after(remote.close);
  const big = await remote.post('/remote/hook', event('PreToolUse', { tool_name: 'Write', tool_input: { content: 'x'.repeat(4000) } }));
  assert.equal(big.status, 413);
  assert.equal(remote.store.view().sessions.length, 0);
  await remote.post('/remote/hook', event('SessionStart'));
  const bigTranscript = await remote.post('/remote/transcript', 'y'.repeat(5000), { ...bearer(TOKEN), 'x-painel-session': 'vps-s1' });
  assert.equal(bigTranscript.status, 413);
});

test('evento sem session_id válido ou JSON inválido dá 400', async (t) => {
  const remote = await startRemote();
  t.after(remote.close);
  assert.equal((await remote.post('/remote/hook', event('SessionStart', { session_id: '../x' }))).status, 400);
  assert.equal((await remote.post('/remote/hook', '{não é json')).status, 400);
});

test('máquina não mexe em sessão de outra (409) nem em sessão do Mac', async (t) => {
  const remote = await startRemote();
  t.after(remote.close);
  remote.store.ingest(event('SessionStart', { session_id: 'mac-s1' }));
  const res = await remote.post('/remote/hook', event('Stop', { session_id: 'mac-s1' }));
  assert.equal(res.status, 409);
  assert.equal(remote.store.get('mac-s1').machine, undefined);
  const transcript = await remote.post('/remote/transcript', '{}', { ...bearer(TOKEN), 'x-painel-session': 'mac-s1' });
  assert.equal(transcript.status, 404);
});

test('transcript da VPS vira título, modelo, turnos, resumo e a conversa', async (t) => {
  const remote = await startRemote();
  t.after(remote.close);
  await remote.post('/remote/hook', event('Stop'));
  const jsonl = [
    '{"type":"custom-title","customTitle":"Testes do projeto-b"}',
    '{"type":"user","message":{"role":"user","content":"roda os testes"}}',
    '{"type":"assistant","message":{"id":"m1","model":"claude-sonnet-5-5","usage":{"input_tokens":100},"content":[{"type":"text","text":"Todos **passaram**."}]}}',
  ].join('\n');
  const res = await remote.post('/remote/transcript', jsonl, { ...bearer(TOKEN), 'x-painel-session': 'vps-s1', 'x-painel-turns': '4' });
  assert.equal(res.status, 200);
  const [view] = remote.store.view().sessions;
  assert.equal(view.name, 'Testes do projeto-b');
  assert.equal(view.model, 'sonnet 5.5');
  assert.equal(view.turns, 4);
  assert.equal(remote.store.remoteSummary('vps-s1').answer, 'Todos **passaram**.');
  assert.deepEqual(remote.store.remoteConversa('vps-s1').itens.map((item) => item.texto), ['roda os testes', 'Todos **passaram**.']);
  const again = await (await remote.post('/remote/hook', event('PreToolUse', { tool_name: 'Bash', tool_input: {} }))).json();
  assert.equal(again.data.transcript, false, 'com resumo recente não pede de novo a cada ferramenta');
});

test('transcript de outra máquina para sessão da vps é recusado', async (t) => {
  const remote = await startRemote();
  t.after(remote.close);
  remote.store.ingest(event('SessionStart'), { machine: 'vps-dev' });
  const res = await remote.post('/remote/transcript', '{}', { ...bearer(OTHER_TOKEN), 'x-painel-session': 'vps-s1' });
  assert.equal(res.status, 404);
});

test('a rota antiga que segurava a conexão (/remote/permission) não existe mais', async (t) => {
  const remote = await startRemote();
  t.after(remote.close);
  const res = await remote.post('/remote/permission', event('PermissionRequest', { tool_name: 'Bash', tool_input: { command: 'x' } }));
  assert.equal(res.status, 404);
  assert.equal(remote.permissions.forSession('vps-s1').length, 0);
});

const permissionEvent = () => event('PermissionRequest', { tool_name: 'Bash', tool_input: { command: 'touch /tmp/x' } });

test('permissão em fatias: start devolve um id na hora; a fatia espera e devolve 204, depois a saída do hook', async (t) => {
  const remote = await startRemote({ poll: { maxWaitMs: 200 } });
  t.after(remote.close);
  const start = await remote.post('/remote/permission/start', permissionEvent());
  assert.equal(start.status, 200);
  const { data: { id } } = await start.json();
  assert.match(id, /^[\w-]{16,}$/);
  assert.equal(remote.permissions.forSession('vps-s1').length, 1);

  const started = Date.now();
  const waiting = await remote.get(`/remote/permission/${id}?wait=55`);
  assert.equal(waiting.status, 204);
  assert.ok(Date.now() - started >= 150, 'a fatia espera até o máximo do servidor (aqui 200 ms), não os 55 s pedidos');

  const slice = remote.get(`/remote/permission/${id}?wait=55`);
  setTimeout(() => remote.permissions.decide(remote.permissions.forSession('vps-s1')[0].id, 'deny'), 30);
  const decided = await slice;
  assert.equal(decided.status, 200);
  assert.deepEqual(await decided.json(), {
    hookSpecificOutput: { hookEventName: 'PermissionRequest', decision: { behavior: 'deny', message: 'Negado pelo painel de bancada.' } },
  });
  assert.equal((await remote.get(`/remote/permission/${id}?wait=1`)).status, 410, 'decidido uma vez só');
});

test('permissão em fatias: decisão que chega com a conexão da fatia já caída fica para a próxima fatia', async (t) => {
  const remote = await startRemote({ poll: { maxWaitMs: 300 } });
  t.after(remote.close);
  const { data: { id } } = await (await remote.post('/remote/permission/start', permissionEvent())).json();
  const queda = new AbortController();
  const slice = remote.get(`/remote/permission/${id}?wait=55`, bearer(TOKEN), queda.signal).catch(() => null);
  await new Promise((resolve) => setTimeout(resolve, 50));
  queda.abort();
  await slice;
  await new Promise((resolve) => setTimeout(resolve, 50));
  remote.permissions.decide(remote.permissions.forSession('vps-s1')[0].id, 'allow');
  const res = await remote.get(`/remote/permission/${id}?wait=1`);
  assert.equal(res.status, 200);
  assert.equal((await res.json()).hookSpecificOutput.decision.behavior, 'allow');
});

test('permissão em fatias: decisão que chegou entre duas fatias não se perde', async (t) => {
  const remote = await startRemote({ poll: { maxWaitMs: 100 } });
  t.after(remote.close);
  const { data: { id } } = await (await remote.post('/remote/permission/start', permissionEvent())).json();
  remote.permissions.decide(remote.permissions.forSession('vps-s1')[0].id, 'allow');
  const res = await remote.get(`/remote/permission/${id}?wait=5`);
  assert.equal(res.status, 200);
  assert.equal((await res.json()).hookSpecificOutput.decision.behavior, 'allow');
});

test('permissão em fatias: id de outra máquina, id inventado ou sem token não servem', async (t) => {
  const remote = await startRemote({ poll: { maxWaitMs: 50 } });
  t.after(remote.close);
  const { data: { id } } = await (await remote.post('/remote/permission/start', permissionEvent())).json();
  assert.equal((await remote.get(`/remote/permission/${id}?wait=1`, bearer(OTHER_TOKEN))).status, 410);
  assert.equal((await remote.get('/remote/permission/naoexiste1234567890?wait=1')).status, 410);
  assert.equal((await remote.get(`/remote/permission/${id}?wait=1`, {})).status, 401);
  assert.equal(remote.permissions.forSession('vps-s1').length, 1, 'tentativas alheias não derrubam o pedido');
});

test('permissão em fatias: a VPS parou de perguntar (respondeu no diálogo de lá), o pedido sai da tela', async (t) => {
  const remote = await startRemote({ poll: { maxWaitMs: 50, abandonAfterMs: 60, sweepMs: 20 } });
  t.after(remote.close);
  await remote.post('/remote/permission/start', permissionEvent());
  assert.equal(remote.permissions.forSession('vps-s1').length, 1);
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(remote.permissions.forSession('vps-s1').length, 0);
});

test('sessão do motor na VPS: /remote/hook, /remote/permission/start e /remote/transcript não contam de novo', async (t) => {
  const remote = await startRemote({ motor: { conhece: (id) => id === 'vps-s1' } });
  t.after(remote.close);
  // O token vem antes: sem ele, nem a sessão do motor recebe o "ignorado".
  assert.equal((await remote.post('/remote/hook', event('UserPromptSubmit'), bearer('errado'.repeat(6)))).status, 401);
  assert.equal((await remote.post('/remote/hook', event('UserPromptSubmit'), {})).status, 401);
  const hook = await remote.post('/remote/hook', event('UserPromptSubmit', { prompt: 'oi' }));
  assert.equal(hook.status, 200);
  assert.deepEqual((await hook.json()).data, { ignorado: true });
  const pedido = await remote.post('/remote/permission/start', event('PermissionRequest', { tool_name: 'Bash', tool_input: { command: 'ls' } }));
  assert.equal(pedido.status, 200);
  assert.equal((await pedido.json()).data.id, undefined, 'sem id, o permissao.sh sai sem decidir');
  const transcript = await remote.post('/remote/transcript', '{"type":"custom-title","customTitle":"x"}', { ...bearer(TOKEN), 'x-painel-session': 'vps-s1' });
  assert.equal(transcript.status, 200);
  assert.deepEqual(remote.store.view().sessions, []);
  assert.deepEqual(remote.permissions.forSession('vps-s1'), []);
});
