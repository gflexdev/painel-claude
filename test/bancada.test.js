import { test } from 'node:test';
import assert from 'node:assert/strict';

const BANCADA = 'token-da-bancada-bem-comprido-123456';
const req = (method, token) => ({ method, headers: token ? { authorization: `Bearer ${token}` } : {} });
const url = (path) => new URL(path, 'http://painel.local');

async function check({ screen = false } = {}) {
  const { createDisplayCheck } = await import('../src/bancada.js');
  return createDisplayCheck({ hasScreenToken: () => screen, bancadaToken: () => BANCADA });
}

test('o token do display vale nas rotas que a Guition usa', async () => {
  const allowed = await check();
  for (const [method, path] of [
    ['GET', '/api/stream'], ['GET', '/api/sessions'], ['GET', '/api/sessions/abc-123'],
    ['POST', '/api/permissions/req-1'], ['POST', '/api/sessions/abc/seen'], ['POST', '/api/sessions/abc/watch'],
    ['POST', '/api/sessions/abc/unwatch'], ['POST', '/api/sessions/abc/archive'],
  ]) assert.equal(allowed(req(method, BANCADA), url(path), { headerOnly: true }), true, `${method} ${path}`);
});

test('fora delas, o token do display não vale (nem mandar mensagem, nem Ajustes, nem parear)', async () => {
  const allowed = await check();
  for (const [method, path] of [
    ['POST', '/api/sessions/abc/message'], ['POST', '/api/sessions/abc/close'], ['POST', '/api/sessions/abc/remove'],
    ['POST', '/api/sessions/abc/unarchive'], ['POST', '/api/sessions'], ['POST', '/api/settings'], ['GET', '/api/settings'],
    ['GET', '/api/projects'], ['POST', '/api/parear/novo'], ['GET', '/api/push/key'], ['POST', '/api/sessions/abc'],
    ['GET', '/api/sessions/abc/seen'],
    ['GET', '/api/escolha'], ['GET', '/api/ajustes/escolha'], ['POST', '/api/ajustes/escolha'],
  ]) assert.equal(allowed(req(method, BANCADA), url(path), { headerOnly: true }), false, `${method} ${path}`);
});

test('o token do display lê a Carga e continua recusado nas rotas de agir nas Máquinas', async () => {
  const allowed = await check();
  assert.equal(allowed(req('GET', BANCADA), url('/api/carga'), {}), true, 'GET /api/carga');
  for (const [method, path] of [
    ['POST', '/api/carga/mac/acao'], ['POST', '/api/carga/vps-dev/acao'], ['GET', '/api/carga/mac'],
    ['POST', '/api/carga'], ['GET', '/api/carga/mac/acao'],
  ]) assert.equal(allowed(req(method, BANCADA), url(path), { headerOnly: true }), false, `${method} ${path}`);
});

test('o token do display só vale no cabeçalho, e o das Telas continua valendo em tudo', async () => {
  const allowed = await check();
  assert.equal(allowed({ method: 'GET', headers: {} }, url(`/api/stream?t=${BANCADA}`), {}), false);
  assert.equal(allowed(req('GET', 'outro-token-qualquer-123456'), url('/api/stream'), {}), false);
  const screen = await check({ screen: true });
  assert.equal(screen(req('POST', 'qualquer'), url('/api/settings'), { headerOnly: true }), true);
});

test('sem token do display configurado, nada passa por ele', async () => {
  const { createDisplayCheck } = await import('../src/bancada.js');
  const allowed = createDisplayCheck({ hasScreenToken: () => false, bancadaToken: () => null });
  assert.equal(allowed(req('GET', ''), url('/api/stream'), {}), false);
});

test('acesso.h da placa: endereço do túnel por TLS, token do display e Chave de aparelho', async () => {
  const { acessoSource } = await import('../scripts/bancada.js');
  const h = acessoSource({ host: 'painel.gflex.dev', token: 'tok"en', key: { id: 'abc.access', secret: 's3' } });
  assert.match(h, /#define PAINEL_ACESSO_HOST "painel\.gflex\.dev"/);
  assert.match(h, /#define PAINEL_ACESSO_PORT 443/);
  assert.match(h, /#define PAINEL_ACESSO_TLS 1/);
  assert.match(h, /#define PAINEL_ACESSO_TOKEN "tok\\"en"/);
  assert.match(h, /#define PAINEL_ACESSO_CF_ID "abc\.access"/);
  assert.match(h, /#define PAINEL_ACESSO_CF_SECRET "s3"/);
  assert.throws(() => acessoSource({ host: '', token: 't', key: { id: 'a', secret: 'b' } }), /tunnel\.host/);
  assert.throws(() => acessoSource({ host: 'painel.gflex.dev', token: 't', key: null }), /chave-aparelho\.sh bancada/);
});
