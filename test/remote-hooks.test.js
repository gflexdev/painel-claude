import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { remotePlan, withRemoteHooks, withoutRemoteHooks } from '../scripts/vps.js';
import { HOOK_EVENTS, withPainelHooks } from '../scripts/mac.js';

const HOOKS = fileURLToPath(new URL('../hooks/remoto/', import.meta.url));
const TOKEN = 'token-de-teste-dos-hooks-remotos-32c';

function run(script, input, env) {
  return new Promise((resolve) => {
    const started = Date.now();
    const child = spawn('sh', [join(HOOKS, script)], { env: { ...process.env, ...env } });
    let stdout = '';
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.on('close', (code) => resolve({ code, stdout, ms: Date.now() - started }));
    child.stdin.end(input);
  });
}

/** Pasta de configuração como a da VPS, apontando para `url`. `extra` = linhas a mais no remoto.conf. */
function confDir(url, extra = '') {
  const dir = mkdtempSync(join(tmpdir(), 'painel-hooks-'));
  writeFileSync(join(dir, 'remoto.conf'), `PAINEL_URL=${url}\n${extra}`);
  writeFileSync(join(dir, 'remoto.header'), `Authorization: Bearer ${TOKEN}\n`);
  return dir;
}

async function fakePainel(reply, { delayMs = 0 } = {}) {
  const requests = [];
  const server = createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const request = { path: req.url, headers: req.headers, body: Buffer.concat(chunks).toString('utf8') };
      requests.push(request);
      const [status, body] = reply(request);
      setTimeout(() => {
        res.writeHead(status, { 'content-type': 'application/json' });
        res.end(body);
      }, delayMs);
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { requests, url: `http://127.0.0.1:${server.address().port}`, close: () => server.close() };
}

const waitFor = async (check) => {
  for (let i = 0; i < 100 && !check(); i += 1) await new Promise((r) => setTimeout(r, 30));
};

test('evento.sh manda o evento com o token e, quando pedido, o fim do transcript', async (t) => {
  const painel = await fakePainel((r) => (r.path === '/remote/hook' ? [200, '{"success":true,"data":{"transcript":true}}'] : [200, '{}']));
  const dir = confDir(painel.url);
  const projects = join(dir, 'projects');
  mkdirSync(join(projects, 'p'), { recursive: true });
  const transcript = join(projects, 'p', 's1.jsonl');
  writeFileSync(transcript, '{"type":"custom-title","customTitle":"T"}\n{"turnOrigin":"human"}\n{"turnOrigin":"human"}\n');
  t.after(() => { painel.close(); rmSync(dir, { recursive: true, force: true }); });

  const event = JSON.stringify({ session_id: 's1', transcript_path: transcript, hook_event_name: 'Stop' });
  const result = await run('evento.sh', event, { PAINEL_REMOTO_DIR: dir, PAINEL_PROJETOS_DIR: projects });
  assert.equal(result.code, 0);
  assert.equal(result.stdout, '', 'hook de evento não imprime nada para o Claude');
  await waitFor(() => painel.requests.length >= 2);
  const [hook, push] = painel.requests;
  assert.equal(hook.headers.authorization, `Bearer ${TOKEN}`);
  assert.equal(JSON.parse(hook.body).session_id, 's1');
  assert.equal(push.path, '/remote/transcript');
  assert.equal(push.headers['x-painel-session'], 's1');
  assert.equal(push.headers['x-painel-turns'], '2');
  assert.match(push.body, /"customTitle":"T"/);
});

test('evento.sh sai na hora mesmo com o painel lento, e os eventos chegam na ordem em que aconteceram', async (t) => {
  const painel = await fakePainel(() => [200, '{"success":true,"data":{}}'], { delayMs: 250 });
  const dir = confDir(painel.url);
  t.after(() => { painel.close(); rmSync(dir, { recursive: true, force: true }); });
  for (let i = 0; i < 5; i += 1) {
    const result = await run('evento.sh', JSON.stringify({ session_id: 's1', hook_event_name: `E${i}` }), { PAINEL_REMOTO_DIR: dir });
    assert.equal(result.code, 0);
    assert.equal(result.stdout, '');
    assert.ok(result.ms < 200, `evento ${i} segurou o Claude por ${result.ms} ms`);
  }
  await waitFor(() => painel.requests.length >= 5);
  assert.deepEqual(painel.requests.map((r) => JSON.parse(r.body).hook_event_name), ['E0', 'E1', 'E2', 'E3', 'E4']);
  assert.ok(painel.requests.every((r) => r.path === '/remote/hook' && r.headers.authorization === `Bearer ${TOKEN}`));
});

test('permissao.sh espera a fila de eventos esvaziar antes de registrar o pedido', async (t) => {
  const painel = await fakePainel(({ path }) => {
    if (path === '/remote/permission/start') return [200, '{"success":true,"data":{"id":"abcdefghijklmnopqrstuvwx"}}'];
    if (path.startsWith('/remote/permission/')) return [410, '{}'];
    return [200, '{"success":true,"data":{}}'];
  }, { delayMs: 200 });
  const dir = confDir(painel.url, '');
  t.after(() => { painel.close(); rmSync(dir, { recursive: true, force: true }); });
  await run('evento.sh', '{"session_id":"s1","hook_event_name":"PreToolUse"}', { PAINEL_REMOTO_DIR: dir });
  await run('permissao.sh', '{"session_id":"s1","hook_event_name":"PermissionRequest"}', { PAINEL_REMOTO_DIR: dir });
  assert.deepEqual(painel.requests.slice(0, 2).map((r) => r.path), ['/remote/hook', '/remote/permission/start']);
});

test('transcript.sh não lê arquivo fora de ~/.claude/projects', async (t) => {
  const painel = await fakePainel(() => [200, '{}']);
  const dir = confDir(painel.url);
  t.after(() => { painel.close(); rmSync(dir, { recursive: true, force: true }); });
  const projects = join(dir, 'projects');
  const result = await run('transcript.sh', '', { PAINEL_REMOTO_DIR: dir, PAINEL_PROJETOS_DIR: projects });
  assert.equal(result.code, 0);
  const outside = spawn('sh', [join(HOOKS, 'transcript.sh'), 's1', join(dir, 'remoto.header')], {
    env: { ...process.env, PAINEL_REMOTO_DIR: dir, PAINEL_PROJETOS_DIR: projects },
  });
  await new Promise((r) => outside.on('close', r));
  const traversal = spawn('sh', [join(HOOKS, 'transcript.sh'), 's1', `${projects}/../remoto.jsonl`], {
    env: { ...process.env, PAINEL_REMOTO_DIR: dir, PAINEL_PROJETOS_DIR: projects },
  });
  await new Promise((r) => traversal.on('close', r));
  assert.equal(painel.requests.length, 0);
});

test('Mac fora do ar: evento.sh e permissao.sh saem com 0 logo, sem saída', async (t) => {
  // Porta fechada (recusa na hora) e endereço que não responde (espera o connect-timeout de 2 s).
  for (const url of ['http://127.0.0.1:9', 'http://10.255.255.1:7777']) {
    const dir = confDir(url);
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    for (const script of ['evento.sh', 'permissao.sh']) {
      const result = await run(script, '{"session_id":"s1","hook_event_name":"PermissionRequest"}', { PAINEL_REMOTO_DIR: dir });
      assert.equal(result.code, 0, `${script} em ${url}`);
      assert.equal(result.stdout, '', `${script} em ${url}`);
      // Sem rede, o permissao.sh tenta antes esvaziar a fila (o evento acima, 2 s) e depois registrar (2 s).
      assert.ok(result.ms < 6000, `${script} em ${url} levou ${result.ms} ms`);
    }
  }
});

test('sem configuração, os hooks remotos não fazem nada', async () => {
  const result = await run('evento.sh', '{}', { PAINEL_REMOTO_DIR: join(tmpdir(), 'nao-existe-painel') });
  assert.equal(result.code, 0);
  assert.ok(result.ms < 1000);
});

test('permissao.sh: painel que recusa o pedido (401) não vira saída', async (t) => {
  const refused = await fakePainel(() => [401, '{"success":false,"error":"token inválido"}']);
  const dir = confDir(refused.url);
  t.after(() => { refused.close(); rmSync(dir, { recursive: true, force: true }); });
  const denied = await run('permissao.sh', '{"session_id":"s1","hook_event_name":"PermissionRequest"}', { PAINEL_REMOTO_DIR: dir });
  assert.deepEqual([denied.code, denied.stdout], [0, '']);
  assert.equal(refused.requests[0].path, '/remote/permission/start');
});

test('permissao.sh em fatias (pelo Túnel): registra, pergunta até a decisão e repassa só a saída do hook', async (t) => {
  const decision = '{"hookSpecificOutput":{"hookEventName":"PermissionRequest","decision":{"behavior":"allow"}}}';
  let polls = 0;
  const painel = await fakePainel(({ path }) => {
    if (path === '/remote/permission/start') return [200, '{"success":true,"data":{"id":"abcdefghijklmnopqrstuvwx"}}'];
    if (path.startsWith('/remote/permission/abcdefghijklmnopqrstuvwx?wait=')) {
      polls += 1;
      return polls < 3 ? [204, ''] : [200, decision];
    }
    return [404, '{}'];
  });
  const dir = confDir(painel.url, '');
  t.after(() => { painel.close(); rmSync(dir, { recursive: true, force: true }); });
  const result = await run('permissao.sh', '{"session_id":"s1","hook_event_name":"PermissionRequest"}', { PAINEL_REMOTO_DIR: dir });
  assert.equal(result.code, 0);
  assert.equal(result.stdout, decision);
  assert.equal(polls, 3);
  assert.equal(painel.requests[0].headers.authorization, `Bearer ${TOKEN}`);
  assert.equal(painel.requests[0].body, '{"session_id":"s1","hook_event_name":"PermissionRequest"}');
  assert.ok(painel.requests.slice(1).every((r) => r.headers.authorization === `Bearer ${TOKEN}`));
});

test('permissao.sh em fatias: sem decisão (410) ou painel fora do ar, sai com 0 e sem saída', async (t) => {
  const gone = await fakePainel(({ path }) => (path === '/remote/permission/start'
    ? [200, '{"success":true,"data":{"id":"abcdefghijklmnopqrstuvwx"}}']
    : [410, '{"success":false}']));
  const goneDir = confDir(gone.url, '');
  const downDir = confDir('http://127.0.0.1:9', '');
  t.after(() => { gone.close(); rmSync(goneDir, { recursive: true, force: true }); rmSync(downDir, { recursive: true, force: true }); });
  const input = '{"session_id":"s1","hook_event_name":"PermissionRequest"}';
  const a = await run('permissao.sh', input, { PAINEL_REMOTO_DIR: goneDir });
  assert.deepEqual([a.code, a.stdout], [0, '']);
  const b = await run('permissao.sh', input, { PAINEL_REMOTO_DIR: downDir });
  assert.deepEqual([b.code, b.stdout], [0, '']);
  assert.ok(b.ms < 4000, `desistiu em ${b.ms} ms`);
});

const other = { hooks: [{ type: 'command', command: 'bash "$HOME/.claude/hooks/outro.sh"' }] };

test('instalação na VPS usa os caminhos de lá e mantém os hooks existentes', () => {
  const before = { model: 'x', hooks: { SessionStart: [other], UserPromptSubmit: [{ hooks: [] }] } };
  const after = withRemoteHooks(before, '/home/dev');
  assert.deepEqual(Object.keys(after.hooks).sort(), [...HOOK_EVENTS].sort());
  assert.equal(after.hooks.SessionStart[0], other);
  assert.equal(after.hooks.SessionStart[1].hooks[0].command, '/home/dev/.local/share/painel-claude/hooks/evento.sh');
  assert.equal(after.hooks.PermissionRequest[0].hooks[0].command, remotePlan('/home/dev').PermissionRequest.command);
  assert.equal(after.hooks.PermissionRequest[0].hooks[0].timeout, 600);
  assert.deepEqual(withRemoteHooks(after, '/home/dev'), after, 'idempotente');
  assert.equal(before.hooks.SessionStart.length, 1, 'não altera o original');
});

test('desinstalar na VPS tira só os hooks remotos do painel', () => {
  const installed = withRemoteHooks({ hooks: { SessionStart: [other] } }, '/home/dev');
  assert.deepEqual(withoutRemoteHooks(installed).hooks, { SessionStart: [other] });
  const withMac = withPainelHooks({});
  assert.deepEqual(withoutRemoteHooks(withMac), withMac, 'não mexe nos hooks do Mac');
});

test('acesso da VPS: o Endereço do painel e a Chave do Access; sem túnel ou sem chave, não instala', async () => {
  const { remoteAccess } = await import('../scripts/vps.js');
  const access = remoteAccess({ token: 'tok', tunnelHost: 'painel.gflex.dev', key: { id: 'abc.access', secret: 's' } });
  assert.equal(access.url, 'https://painel.gflex.dev');
  assert.equal(access.conf, 'PAINEL_URL=https://painel.gflex.dev\n');
  assert.equal(access.header, 'Authorization: Bearer tok\nCF-Access-Client-Id: abc.access\nCF-Access-Client-Secret: s\n');
  assert.throws(() => remoteAccess({ token: 'tok', tunnelHost: '', key: { id: 'a', secret: 'b' } }), /túnel/);
  assert.throws(() => remoteAccess({ token: 'tok', tunnelHost: 'painel.gflex.dev', key: null }), /chave-aparelho/);
  assert.throws(() => remoteAccess({ token: 'tok', tunnelHost: 'painel.gflex.dev', key: { id: 'a\nX: 1', secret: 's' } }), /Chave/);
});
