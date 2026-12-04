import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createCargaRoutes } from '../src/carga-rotas.js';

const TOKEN = 'token-de-teste';

/** Servidor de verdade só com as rotas da Carga; a Carga e o runner são falsos e contam o que rodou. */
async function setup({ ligado }) {
  const rodou = [];
  const vps = { id: 'vps-dev', nome: 'vps-dev', tipo: 'linux', ssh: 'vps-dev' };
  const carga = {
    maquinas: [vps],
    view: () => ({ maquinas: [{ ...vps, nivel: 'alta' }], pior: { id: 'vps-dev', nivel: 'alta' } }),
    detalhe: async () => ({ ...vps, pesa: { grupos: [], containers: [{ name: 'api' }] } }),
    ultimoDetalhe: () => ({ containers: [{ name: 'api' }] }),
    ultimaLimpeza: () => null,
    esquecerDetalhe: () => {},
    lerAgora: async () => {},
  };
  const routes = createCargaRoutes({
    carga,
    run: async (maquina, script) => { rodou.push([maquina.id, script]); return ''; },
    isOn: () => ligado,
    hasToken: (req) => req.headers.authorization === `Bearer ${TOKEN}`,
    log: () => {},
  });
  const server = createServer((req, res) => routes.handle(req, res, new URL(req.url, 'http://x')));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const pedir = async (path, body) => {
    const res = await fetch(base + path, {
      method: body ? 'POST' : 'GET',
      headers: { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' },
      body: body && JSON.stringify(body),
    });
    return { status: res.status, body: await res.json() };
  };
  return { pedir, rodou, close: () => server.close() };
}

test('Carga: agir numa Máquina só com "Agir nas máquinas" ligado no Mac; ver é sempre livre', async () => {
  const desligado = await setup({ ligado: false });
  try {
    const resumo = await desligado.pedir('/api/carga');
    assert.equal(resumo.status, 200);
    assert.equal(resumo.body.data.acoes, false, 'o painel web esconde os botões de agir');
    assert.equal((await desligado.pedir('/api/carga/vps-dev')).body.data.acoes, false);
    const acao = await desligado.pedir('/api/carga/vps-dev/acao', { acao: 'reiniciar', alvo: 'api' });
    assert.equal(acao.status, 403);
    assert.deepEqual(desligado.rodou, [], 'nada rodou na Máquina');
  } finally {
    desligado.close();
  }

  const ligado = await setup({ ligado: true });
  try {
    assert.equal((await ligado.pedir('/api/carga')).body.data.acoes, true);
    const acao = await ligado.pedir('/api/carga/vps-dev/acao', { acao: 'reiniciar', alvo: 'api' });
    assert.equal(acao.status, 200);
    assert.equal(ligado.rodou.length, 1);
  } finally {
    ligado.close();
  }
});
