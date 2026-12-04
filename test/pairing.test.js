import { test } from 'node:test';
import assert from 'node:assert/strict';

const TOKEN = 'token-das-telas-bem-comprido';

async function pairingAt(start = 1_000_000) {
  const { createPairing } = await import('../src/pairing.js');
  let clock = start;
  let n = 0;
  const pairing = createPairing({
    token: TOKEN,
    host: 'painel.gflex.dev',
    now: () => clock,
    random: () => `codigo-${(n += 1)}-xxxxxxxxxxxx`,
  });
  return { pairing, advance: (ms) => { clock += ms; } };
}

test('o código abre o link de pareamento e troca pelo token uma vez só', async () => {
  const { pairing } = await pairingAt();
  const { url, expiresAt } = pairing.start();
  assert.equal(url, 'https://painel.gflex.dev/parear.html#codigo-1-xxxxxxxxxxxx');
  assert.equal(expiresAt, 1_000_000 + 5 * 60_000);
  assert.equal(pairing.redeem('codigo-1-xxxxxxxxxxxx'), TOKEN);
  assert.equal(pairing.redeem('codigo-1-xxxxxxxxxxxx'), null);
  assert.equal(pairing.status().pending, false);
  assert.equal(typeof pairing.status().pairedAt, 'number');
});

test('o código vence em 5 minutos', async () => {
  const { pairing, advance } = await pairingAt();
  pairing.start();
  advance(5 * 60_000 + 1);
  assert.equal(pairing.redeem('codigo-1-xxxxxxxxxxxx'), null);
  assert.equal(pairing.status().pending, false);
});

test('um código novo mata o anterior', async () => {
  const { pairing } = await pairingAt();
  pairing.start();
  pairing.start();
  assert.equal(pairing.redeem('codigo-1-xxxxxxxxxxxx'), null);
  assert.equal(pairing.redeem('codigo-2-xxxxxxxxxxxx'), TOKEN);
});

test('código errado não serve; muitos erros seguram as trocas por um minuto, sem matar o código', async () => {
  const { pairing, advance } = await pairingAt();
  pairing.start();
  for (let i = 0; i < 10; i += 1) assert.equal(pairing.redeem(`chute-${i}`), null);
  assert.equal(pairing.limited(), true);
  advance(61_000);
  assert.equal(pairing.limited(), false);
  assert.equal(pairing.redeem('codigo-1-xxxxxxxxxxxx'), TOKEN, 'quem chutou não derrubou o QR do dono');
});

test('sem código pedido, nada troca; sem endereço do painel, não cria código', async () => {
  const { createPairing } = await import('../src/pairing.js');
  const pairing = createPairing({ token: TOKEN, host: 'painel.gflex.dev' });
  assert.equal(pairing.redeem(''), null);
  assert.equal(pairing.redeem(undefined), null);
  const semHost = createPairing({ token: TOKEN, host: '' });
  assert.throws(() => semHost.start(), /Endereço do painel/);
});

function fakeReq({ method = 'POST', body = '', headers = {} } = {}) {
  const chunks = body ? [Buffer.from(body)] : [];
  return {
    method,
    headers: { 'content-length': String(body.length), ...headers },
    resume() {},
    on(event, fn) {
      if (event === 'data') chunks.forEach((c) => fn(c));
      if (event === 'end') fn();
      return this;
    },
  };
}
function fakeRes() {
  const res = { status: 0, body: null };
  res.writeHead = (status) => { res.status = status; return res; };
  res.end = (text) => { res.body = JSON.parse(text); };
  return res;
}

async function routesWith({ loopback = true, token = true } = {}) {
  const { createPairing, createPairingRoutes } = await import('../src/pairing.js');
  const pairing = createPairing({ token: TOKEN, host: 'painel.gflex.dev', random: () => 'codigo-fixo-xxxxxxxxxxxx' });
  const logs = [];
  const routes = createPairingRoutes({ pairing, isLoopback: () => loopback, hasToken: () => token, log: (l) => logs.push(l) });
  const call = async (method, path, body, headers) => {
    const res = fakeRes();
    const handled = await routes.handle(fakeReq({ method, body, headers }), res, new URL(path, 'http://x'));
    return { handled, ...res };
  };
  return { call, logs };
}

test('só o painel aberto no próprio Mac, com o token, cria o código', async () => {
  const mac = await routesWith();
  const novo = await mac.call('POST', '/api/parear/novo', '{}');
  assert.equal(novo.status, 200);
  assert.match(novo.body.data.url, /^https:\/\/painel\.gflex\.dev\/parear\.html#/);
  const estado = await mac.call('GET', '/api/parear/estado');
  assert.equal(estado.body.data.pending, true);

  const fora = await routesWith({ loopback: false });
  assert.equal((await fora.call('POST', '/api/parear/novo', '{}')).status, 403);
  assert.equal((await fora.call('GET', '/api/parear/estado')).status, 403);
  const semToken = await routesWith({ token: false });
  assert.equal((await semToken.call('POST', '/api/parear/novo', '{}')).status, 401);
});

test('o celular troca o código pelo token sem token nenhum; código ruim dá 410', async () => {
  const { call, logs } = await routesWith({ loopback: false, token: false });
  assert.equal((await call('POST', '/api/parear', JSON.stringify({ code: 'codigo-fixo-xxxxxxxxxxxx' }))).status, 410);
  const mac = await routesWith();
  await mac.call('POST', '/api/parear/novo', '{}');
  const troca = await mac.call('POST', '/api/parear', JSON.stringify({ code: 'codigo-fixo-xxxxxxxxxxxx' }));
  assert.equal(troca.status, 200);
  assert.equal(troca.body.data.token, TOKEN);
  assert.equal((await mac.call('POST', '/api/parear', JSON.stringify({ code: 'codigo-fixo-xxxxxxxxxxxx' }))).status, 410);
  assert.ok(mac.logs.some((l) => /pareado/.test(l)));
  assert.ok(!mac.logs.join('\n').includes('codigo-fixo'), 'o código não vai ao log');
  assert.equal(logs.length, 1);
});

test('muitas trocas erradas: 429, sem dizer se o código existe', async () => {
  const mac = await routesWith();
  await mac.call('POST', '/api/parear/novo', '{}');
  for (let i = 0; i < 10; i += 1) await mac.call('POST', '/api/parear', JSON.stringify({ code: `chute-${i}` }));
  assert.equal((await mac.call('POST', '/api/parear', JSON.stringify({ code: 'codigo-fixo-xxxxxxxxxxxx' }))).status, 429);
});

test('outras rotas não são do pareamento', async () => {
  const { call } = await routesWith();
  assert.equal((await call('GET', '/api/sessions')).handled, false);
});
