import { test } from 'node:test';
import assert from 'node:assert/strict';
import { elapsed, maiuscula, placeOf, sessionFromHash } from '../public/format.js';

test('elapsed: agora, segundos, minutos, horas e dias', () => {
  const now = 10_000_000;
  assert.equal(elapsed(now - 3_000, now), 'agora');
  assert.equal(elapsed(now - 42_000, now), '42 s', 'segundos com espaço, como "2 min"');
  assert.equal(elapsed(now - 14 * 60_000, now), '14 min');
  assert.equal(elapsed(now - 125 * 60_000, now), '2 h 05');
  assert.equal(elapsed(now - 3 * 24 * 3600_000, now), '3 d');
});

test('maiuscula: só a primeira letra sobe; texto vazio fica vazio', () => {
  assert.equal(maiuscula('esperando você'), 'Esperando você');
  assert.equal(maiuscula('ética'), 'Ética');
  assert.equal(maiuscula(''), '');
});

test('sessionFromHash: lê #sessao=<id> do link de um Aviso e recusa o resto', () => {
  assert.equal(sessionFromHash('#sessao=f664c84e-2faf-4db6-8933-3d25c71c2b29'), 'f664c84e-2faf-4db6-8933-3d25c71c2b29');
  assert.equal(sessionFromHash('#sessao=abc&x=1'), 'abc');
  assert.equal(sessionFromHash(''), null);
  assert.equal(sessionFromHash('#outra=abc'), null);
  assert.equal(sessionFromHash('#sessao='), null);
  assert.equal(sessionFromHash('#sessao=../api'), null);
  assert.equal(sessionFromHash(`#sessao=${'a'.repeat(81)}`), null);
});

test('placeOf: projeto e a pasta só quando ela é outra (worktree), sem o caminho inteiro', () => {
  assert.equal(placeOf({ cwd: '/Users/x/gflex/painel-claude', project: 'painel-claude' }), 'painel-claude');
  assert.equal(placeOf({ cwd: '/Users/x/painel-claude/.claude/worktrees/nifty-3866bb', project: 'painel-claude' }), 'painel-claude · nifty-3866bb');
  assert.equal(placeOf({ cwd: '/Users/x/app/', project: 'app' }), 'app');
  assert.equal(placeOf({ project: 'app' }), 'app');
  assert.equal(placeOf({ cwd: '/srv/api' }), 'api');
  assert.equal(placeOf({}), '');
});

test('o manifesto vai com cookie: atrás do Access, sem ele vem a página de login e o celular não instala', async () => {
  const { readFileSync } = await import('node:fs');
  const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  assert.match(html, /<link rel="manifest" href="manifest\.webmanifest" crossorigin="use-credentials">/);
});

test('entrada do Access vencida: só o redirecionamento opaco conta, não a falta de rede nem um 401', async () => {
  const { isAccessLogin } = await import('../public/api.js');
  assert.equal(isAccessLogin({ type: 'opaqueredirect', status: 0 }), true);
  assert.equal(isAccessLogin({ type: 'basic', status: 200 }), false);
  assert.equal(isAccessLogin({ type: 'basic', status: 401 }), false);
  assert.equal(isAccessLogin(undefined), false);
});

test('link com o token (?t=): o token sai do endereço, os outros parâmetros (?fila=) ficam', async () => {
  const { enderecoSemToken } = await import('../public/api.js');
  assert.equal(enderecoSemToken('?t=abc'), '');
  assert.equal(enderecoSemToken('?t=abc&fila=vigiadas'), '?fila=vigiadas');
  assert.equal(enderecoSemToken('?fila=vigiadas&t=abc'), '?fila=vigiadas');
  assert.equal(enderecoSemToken(''), '');
});

test('parser de SSE: junta pedaços, ignora comentários (ping) e entrega evento e dados', async () => {
  const { createSseParser } = await import('../public/api.js');
  const got = [];
  const feed = createSseParser((event, data) => got.push([event, data]));
  feed('event: snapshot\ndata: {"a":');
  feed('1}\n\n: ping\n\n');
  feed('data: linha 1\r\ndata: linha 2\r\n\r\n');
  assert.deepEqual(got, [['snapshot', '{"a":1}'], ['message', 'linha 1\nlinha 2']]);
});
