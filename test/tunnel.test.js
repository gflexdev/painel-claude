import { test } from 'node:test';
import assert from 'node:assert/strict';

function fakeRes() {
  const res = { status: 0, body: '', headersSent: false };
  res.writeHead = (status) => { res.status = status; res.headersSent = true; return res; };
  res.end = (body = '') => { res.body = String(body); };
  return res;
}
const fakeReq = (headers = {}, url = '/api/sessions') => ({ headers, url, method: 'GET', resume() {}, socket: { remoteAddress: '127.0.0.1' } });

test('pedido com JWT válido segue para o roteador, marcado como vindo do túnel', async () => {
  const { createTunnelEntry } = await import('../src/tunnel.js');
  const seen = [];
  const entry = createTunnelEntry({
    verifier: { verify: async (token) => (token === 'bom' ? { ok: true, claims: { email: 'dono@x' } } : { ok: false, reason: 'não' }) },
    route: async (req) => { seen.push(req); },
  });
  const req = fakeReq({ 'cf-access-jwt-assertion': 'bom' });
  await entry.handle(req, fakeRes());
  assert.equal(seen.length, 1);
  assert.equal(entry.isTunnel(req), true);
  assert.equal(entry.isTunnel(fakeReq()), false);
});

test('sem JWT ou com JWT recusado: 403 e o roteador nem vê o pedido', async () => {
  const { createTunnelEntry } = await import('../src/tunnel.js');
  const logs = [];
  let routed = 0;
  const entry = createTunnelEntry({
    verifier: { verify: async () => ({ ok: false, reason: 'assinatura não confere' }) },
    route: async () => { routed += 1; },
    log: (line) => logs.push(line),
  });
  for (const headers of [{}, { 'cf-access-jwt-assertion': 'ruim' }]) {
    const res = fakeRes();
    await entry.handle(fakeReq(headers), res);
    assert.equal(res.status, 403);
    assert.match(res.body, /Access/);
  }
  assert.equal(routed, 0);
  assert.equal(logs.length, 2);
  assert.match(logs[1], /assinatura não confere/);
  assert.doesNotMatch(logs.join('\n'), /ruim/);
});

test('hooks, uso e permissão do Mac nunca valem pelo túnel, mesmo com JWT', async () => {
  const { createTunnelEntry } = await import('../src/tunnel.js');
  let routed = 0;
  const entry = createTunnelEntry({
    verifier: { verify: async () => ({ ok: true, claims: {} }) },
    route: async () => { routed += 1; },
  });
  for (const url of ['/hook', '/usage', '/permission', '/hook?x=1', '/./hook', '/x/../permission', '//usage', '/hook#x']) {
    const res = fakeRes();
    await entry.handle({ ...fakeReq({ 'cf-access-jwt-assertion': 'bom' }, url), method: 'POST' }, res);
    assert.equal(res.status, 403, url);
  }
  assert.equal(routed, 0);
});
