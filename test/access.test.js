import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';

const TEAM = 'equipe-teste.cloudflareaccess.com';
const AUD = 'aud-do-app-painel';
const NOW = 1_800_000_000_000;
const b64url = (value) => Buffer.from(typeof value === 'string' ? value : JSON.stringify(value)).toString('base64url');

function keyPair(kid) {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  return { kid, privateKey, jwk: { ...publicKey.export({ format: 'jwk' }), kid, alg: 'RS256', use: 'sig' } };
}

function jwt(key, claims = {}, header = {}) {
  const head = b64url({ alg: 'RS256', kid: key.kid, typ: 'JWT', ...header });
  const body = b64url({
    aud: [AUD], iss: `https://${TEAM}`, exp: NOW / 1000 + 300, nbf: NOW / 1000 - 5, iat: NOW / 1000 - 5,
    type: 'app', email: 'dono@exemplo.com', ...claims,
  });
  const signature = sign('RSA-SHA256', Buffer.from(`${head}.${body}`), key.privateKey).toString('base64url');
  return `${head}.${body}.${signature}`;
}

async function verifierWith(keys, { onFetch = () => {} } = {}) {
  const { createAccessVerifier } = await import('../src/access.js');
  let current = keys;
  let clock = NOW;
  const verifier = createAccessVerifier({
    team: TEAM,
    aud: AUD,
    now: () => clock,
    fetchCerts: async (url) => {
      onFetch(url);
      return { keys: current.map((k) => k.jwk) };
    },
  });
  return { verifier, rotate: (next) => { current = next; }, advance: (ms) => { clock += ms; } };
}

test('aceita o JWT do Access assinado pela equipe, para o app certo', async () => {
  const key = keyPair('k1');
  const fetched = [];
  const { verifier } = await verifierWith([key], { onFetch: (url) => fetched.push(url) });
  const result = await verifier.verify(jwt(key));
  assert.equal(result.ok, true);
  assert.equal(result.claims.email, 'dono@exemplo.com');
  assert.deepEqual(fetched, [`https://${TEAM}/cdn-cgi/access/certs`]);
});

test('aceita o JWT de uma Chave de aparelho (sem e-mail, com common_name)', async () => {
  const key = keyPair('k1');
  const { verifier } = await verifierWith([key]);
  const result = await verifier.verify(jwt(key, { email: undefined, common_name: 'abc.access', sub: '' }));
  assert.equal(result.ok, true);
  assert.equal(result.claims.common_name, 'abc.access');
});

test('recusa sem JWT, com JWT malformado ou com alg diferente de RS256', async () => {
  const key = keyPair('k1');
  const { verifier } = await verifierWith([key]);
  assert.equal((await verifier.verify('')).ok, false);
  assert.equal((await verifier.verify('a.b')).ok, false);
  assert.equal((await verifier.verify('###.###.###')).ok, false);
  const [, body] = jwt(key).split('.');
  assert.equal((await verifier.verify(`${b64url({ alg: 'none', kid: 'k1' })}.${body}.`)).ok, false);
  assert.equal((await verifier.verify(jwt(key, {}, { alg: 'HS256' }))).ok, false);
});

test('recusa assinatura de outra chave com o mesmo kid', async () => {
  const real = keyPair('k1');
  const impostor = { ...keyPair('k1') };
  const { verifier } = await verifierWith([real]);
  const result = await verifier.verify(jwt(impostor));
  assert.equal(result.ok, false);
  assert.match(result.reason, /assinatura/);
});

test('recusa outro app, outra equipe, vencido ou ainda não válido', async () => {
  const key = keyPair('k1');
  const { verifier } = await verifierWith([key]);
  assert.match((await verifier.verify(jwt(key, { aud: ['outro-app'] }))).reason, /aud/);
  assert.match((await verifier.verify(jwt(key, { iss: 'https://outra.cloudflareaccess.com' }))).reason, /iss/);
  assert.match((await verifier.verify(jwt(key, { exp: NOW / 1000 - 120 }))).reason, /venc/);
  assert.match((await verifier.verify(jwt(key, { nbf: NOW / 1000 + 600 }))).reason, /ainda/);
});

test('aceita aud como texto simples', async () => {
  const key = keyPair('k1');
  const { verifier } = await verifierWith([key]);
  assert.equal((await verifier.verify(jwt(key, { aud: AUD }))).ok, true);
});

test('kid novo (chave girada pela Cloudflare) busca as chaves de novo, uma vez', async () => {
  const old = keyPair('k1');
  const fresh = keyPair('k2');
  let fetches = 0;
  const { verifier, rotate, advance } = await verifierWith([old], { onFetch: () => { fetches += 1; } });
  assert.equal((await verifier.verify(jwt(old))).ok, true);
  rotate([old, fresh]);
  advance(61_000);
  assert.equal((await verifier.verify(jwt(fresh))).ok, true);
  assert.equal(fetches, 2);
  assert.equal((await verifier.verify(jwt(fresh))).ok, true);
  assert.equal(fetches, 2);
});

test('kid desconhecido não faz uma busca por pedido (quem manda lixo não derruba a Cloudflare por nós)', async () => {
  const key = keyPair('k1');
  const stranger = keyPair('zz');
  let fetches = 0;
  const { verifier } = await verifierWith([key], { onFetch: () => { fetches += 1; } });
  for (let i = 0; i < 5; i += 1) assert.equal((await verifier.verify(jwt(stranger))).ok, false);
  assert.ok(fetches <= 2, `buscou ${fetches} vezes`);
});

test('falha ao buscar as chaves recusa o pedido, sem derrubar o servidor', async () => {
  const { createAccessVerifier } = await import('../src/access.js');
  const key = keyPair('k1');
  const verifier = createAccessVerifier({ team: TEAM, aud: AUD, now: () => NOW, fetchCerts: async () => { throw new Error('sem rede'); } });
  const result = await verifier.verify(jwt(key));
  assert.equal(result.ok, false);
  assert.match(result.reason, /chaves/);
});

test('sem equipe ou sem aud não cria o conferente', async () => {
  const { createAccessVerifier } = await import('../src/access.js');
  assert.throws(() => createAccessVerifier({ team: '', aud: AUD }), /equipe/);
  assert.throws(() => createAccessVerifier({ team: TEAM, aud: '' }), /aud/);
  assert.throws(() => createAccessVerifier({ team: 'https://x/y', aud: AUD }), /equipe/);
});

test('resposta de chaves vazia não apaga as que já estavam no cache', async () => {
  const key = keyPair('k1');
  const { verifier, rotate, advance } = await verifierWith([key]);
  assert.equal((await verifier.verify(jwt(key))).ok, true);
  rotate([]);
  advance(7 * 60 * 60_000);
  assert.equal((await verifier.verify(jwt(key, { exp: (1_800_000_000_000 + 8 * 60 * 60_000) / 1000 }))).ok, true);
});

test('pedidos ao mesmo tempo esperam a primeira busca das chaves (sem 403 ao abrir o painel)', async () => {
  const { createAccessVerifier } = await import('../src/access.js');
  const key = keyPair('k1');
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  let fetches = 0;
  const verifier = createAccessVerifier({
    team: TEAM, aud: AUD, now: () => NOW,
    fetchCerts: async () => { fetches += 1; await gate; return { keys: [key.jwk] }; },
  });
  const all = Promise.all([verifier.verify(jwt(key)), verifier.verify(jwt(key)), verifier.verify(jwt(key))]);
  release();
  assert.deepEqual((await all).map((r) => r.ok), [true, true, true]);
  assert.equal(fetches, 1);
});
