// test/escolha-rotas.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { normalizeEscolha } from '../src/config.js';
import { createEscolhaRoutes } from '../src/escolha-rotas.js';
import { sendJson } from '../src/http.js';

const TOKEN = 'token-de-teste';
// O caminho não diz a rede (#235): ela vem do Bloco Rede e acesso da Ficha do cliente.
const PROJETO = Object.freeze({ nome: 'oabrj-convenios', cliente: 'OAB-RJ', pastas: { mac: '/u/convenios', 'vps-dev': '/home/dev/projects/convenios' } });
const SEM_CLIENTE = Object.freeze({ nome: 'oabrj-solto', cliente: null, pastas: { mac: '/u/oabrj-solto' } });

async function montar({ launch = true, loopback = true } = {}) {
  let ajustes = normalizeEscolha({});
  const rodadas = [];
  const fichas = { 'OAB-RJ': [{ chave: 'rede', texto: 'VPN Cisco', nada: false, rede: 'oab-vpn' }] };
  const routes = createEscolhaRoutes({
    projetos: () => [PROJETO, SEM_CLIENTE],
    fichaDoCliente: (nome) => fichas[nome] ?? [],
    maquinas: () => [{ id: 'mac', nome: 'Mac', tipo: 'mac' }, { id: 'vps-dev', nome: 'vps-dev', tipo: 'linux', ssh: 'vps-dev' }],
    // O Mac no limite (4 de 4).
    sessoes: () => [{ status: 'working' }, { status: 'idle' }, { status: 'idle' }, { status: 'waiting' }],
    niveis: () => ({ mac: { nivel: 'normal', puxou: 'cpu' }, 'vps-dev': { nivel: 'normal', puxou: 'cpu' } }),
    redes: { estado: () => 'alcanca', view: () => ({ testadoEm: 5, redes: {} }), rodada: async () => { rodadas.push(1); } },
    ajustes: { get: () => ajustes, set: (corpo) => { ajustes = normalizeEscolha({ ...ajustes, ...corpo }); return ajustes; } },
    isOn: (chave) => chave === 'launch' && launch,
    isLoopback: () => loopback,
    hasToken: (req) => req.headers.authorization === `Bearer ${TOKEN}`,
  });
  const server = createServer((req, res) => {
    routes.handle(req, res, new URL(req.url, 'http://x')).then((tratou) => { if (!tratou) sendJson(res, 404, { success: false }); });
  });
  await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const pedir = async (caminho, { method = 'GET', body, cru, token = TOKEN } = {}) => {
    const resposta = await fetch(base + caminho, {
      method,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      ...(body !== undefined && { body: JSON.stringify(body) }),
      ...(cru !== undefined && { body: cru }),
    });
    return { status: resposta.status, body: await resposta.json().catch(() => null) };
  };
  const close = () => new Promise((resolve) => { server.closeAllConnections(); server.close(resolve); });
  return { pedir, rodadas, fichas, close };
}

test('GET /api/escolha: token, chave "abrir sessões", projeto conhecido; o Mac mais cheio manda para a vps-dev', async () => {
  const app = await montar();
  try {
    assert.equal((await app.pedir('/api/escolha?projeto=oabrj-convenios', { token: 'errado' })).status, 401);
    assert.equal((await app.pedir('/api/escolha?projeto=nao-existe')).status, 404);
    assert.equal((await app.pedir('/api/escolha?projeto=OABRJ-Convenios')).status, 200, 'o nome não diferencia maiúsculas');
    const { status, body } = await app.pedir('/api/escolha?projeto=oabrj-convenios');
    assert.equal(status, 200);
    assert.equal(body.data.sugerida, 'vps-dev');
    assert.deepEqual(body.data.rede, { rede: 'oab-vpn', cliente: 'OAB-RJ' }, 'a rede é a da Ficha do cliente, não a do caminho');
    assert.deepEqual([body.data.maquinas.find((m) => m.id === 'mac').elegivel, body.data.maquinas.find((m) => m.id === 'mac').resumo.split(' · ')[0]], [true, '4 de 4 sessões']);
  } finally {
    await app.close();
  }
  const desligada = await montar({ launch: false });
  try {
    assert.equal((await desligada.pedir('/api/escolha?projeto=oabrj-convenios')).status, 403);
  } finally {
    await desligada.close();
  }
});

test('GET /api/escolha: trocar a rede do Cliente muda a do projeto; projeto sem Cliente fica com internet', async () => {
  const app = await montar();
  try {
    app.fichas['OAB-RJ'] = [{ chave: 'rede', texto: '', nada: false, rede: 'onebeat-vpn' }];
    assert.deepEqual((await app.pedir('/api/escolha?projeto=oabrj-convenios')).body.data.rede, { rede: 'onebeat-vpn', cliente: 'OAB-RJ' });
    app.fichas['OAB-RJ'] = [{ chave: 'rede', texto: '', nada: true }];
    assert.deepEqual((await app.pedir('/api/escolha?projeto=oabrj-convenios')).body.data.rede, { rede: 'internet', cliente: 'OAB-RJ' }, 'nada específico é internet');
    const solto = (await app.pedir('/api/escolha?projeto=oabrj-solto')).body.data;
    assert.deepEqual(solto.rede, { rede: 'internet', cliente: null }, 'sem Cliente, internet, mesmo com oabrj no caminho');
    assert.equal(solto.maquinas[0].estadoRede, null, 'internet não é testada');
  } finally {
    await app.close();
  }
});

test('GET /api/ajustes/escolha: as duas chaves, as máquinas, o último teste e se muda daqui', async () => {
  const app = await montar({ loopback: false });
  try {
    const { status, body } = await app.pedir('/api/ajustes/escolha');
    assert.equal(status, 200);
    assert.equal('padroesDeRede' in body.data, false, 'o padrão do caminho saiu (#235)');
    assert.deepEqual(body.data.maquinas, [{ id: 'mac', nome: 'Mac' }, { id: 'vps-dev', nome: 'vps-dev' }]);
    assert.deepEqual(body.data.teste, { testadoEm: 5, redes: {} });
    assert.equal(body.data.canChange, false);
  } finally {
    await app.close();
  }
});

test('POST /api/ajustes/escolha: só do próprio Mac; grava, testa a rede de novo e devolve o que ficou valendo', async () => {
  const deFora = await montar({ loopback: false });
  try {
    assert.equal((await deFora.pedir('/api/ajustes/escolha', { method: 'POST', body: { limiteDeSessoes: { mac: 2 } } })).status, 403);
    assert.equal(deFora.rodadas.length, 0);
  } finally {
    await deFora.close();
  }
  const app = await montar();
  try {
    assert.equal((await app.pedir('/api/ajustes/escolha', { method: 'POST', body: { outra: 1 } })).status, 400);
    const quebrado = await app.pedir('/api/ajustes/escolha', { method: 'POST', cru: '{"limiteDeSessoes":' });
    assert.deepEqual([quebrado.status, quebrado.body.error], [400, 'JSON inválido']);
    assert.equal((await app.pedir('/api/ajustes/escolha', { method: 'POST', body: { padroesDeRede: [] } })).status, 400, 'padroesDeRede não é mais um Ajuste');
    for (const errado of [{ testesDeRede: [] }, { limiteDeSessoes: 'mac' }, { testesDeRede: null }]) {
      assert.equal((await app.pedir('/api/ajustes/escolha', { method: 'POST', body: errado })).status, 400, JSON.stringify(errado));
    }
    assert.equal(app.rodadas.length, 0);
    const { status, body } = await app.pedir('/api/ajustes/escolha', { method: 'POST', body: { limiteDeSessoes: { mac: 2, 'vps-dev': 0 }, testesDeRede: { 'oab-vpn': 'db.oab:3306' } } });
    assert.equal(status, 200);
    assert.deepEqual(body.data.limiteDeSessoes, { mac: 2 });
    assert.deepEqual(body.data.testesDeRede, { 'oab-vpn': 'db.oab:3306' });
    assert.equal(app.rodadas.length, 1);
  } finally {
    await app.close();
  }
});
