import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createDisplayCheck } from '../src/bancada.js';
import { createBanco } from '../src/banco.js';
import { createCargaRoutes } from '../src/carga-rotas.js';

const TOKEN = 'token-de-teste';
const DISPLAY = 'token-do-display-bem-comprido-123456';

/** Servidor de verdade só com as rotas da Carga; a Carga e o runner são falsos e contam o que rodou. */
async function setup({ ligado, token = TOKEN, banco = null }) {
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
    // Como no server.js: o token das Telas em tudo, o do display só nas rotas dele.
    hasToken: createDisplayCheck({
      hasScreenToken: (req) => req.headers.authorization === `Bearer ${TOKEN}`,
      bancadaToken: () => DISPLAY,
    }),
    log: () => {},
    sobras: banco ? () => banco.sobras() : undefined,
  });
  const server = createServer((req, res) => routes.handle(req, res, new URL(req.url, 'http://x')));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const pedir = async (path, body) => {
    const res = await fetch(base + path, {
      method: body ? 'POST' : 'GET',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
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

test('Carga pelo token do display: lê o resumo, mas não abre Máquina nem age, nem com "Agir nas máquinas" ligado', async () => {
  const display = await setup({ ligado: true, token: DISPLAY });
  try {
    const resumo = await display.pedir('/api/carga');
    assert.equal(resumo.status, 200);
    assert.equal(resumo.body.data.pior.id, 'vps-dev');
    assert.equal((await display.pedir('/api/carga/vps-dev')).status, 401);
    const acao = await display.pedir('/api/carga/vps-dev/acao', { acao: 'reiniciar', alvo: 'api' });
    assert.equal(acao.status, 401);
    assert.deepEqual(display.rodou, [], 'nada rodou na Máquina');
  } finally {
    display.close();
  }
});

test('Carga: cada Máquina traz as Sobras de Demandas dela (#246), com a Demanda, o caminho e o motivo', async () => {
  const banco = createBanco({ arquivo: ':memory:' });
  banco.criarDemanda({ id: 'd1', titulo: 'Pix no checkout', pasta: '/u/dev/loja', projeto: 'loja', criadaEm: 1 });
  const sessao = (id, maquina, limpeza) => {
    banco.criarSessao({ id, demandaId: 'd1', modo: 'livre', maquina, modelo: 'opus', cwd: '/home/dev/loja', abertaEm: 2 });
    banco.gravarWorktree(id, { worktree: `/home/dev/.local/share/painel-claude/worktrees/pix-${id}`, branch: `painel/pix-${id}`, base: 'main' });
    banco.encerrarSessao(id, 3);
    if (limpeza) banco.gravarLimpeza(id, limpeza, 4);
  };
  sessao('s1', 'vps-dev', { limpeza: 'pendente', motivo: 'ssh: Operation timed out' });
  sessao('s2', 'vps-dev', { limpeza: 'limpa' });
  sessao('s3', 'mac', { limpeza: 'ficou', motivo: 'commit sem push' });
  const app = await setup({ ligado: false, banco });
  try {
    const { body } = await app.pedir('/api/carga');
    assert.deepEqual(body.data.maquinas[0].sobras, [{
      sessaoId: 's1', demandaId: 'd1', titulo: 'Pix no checkout', worktree: '/home/dev/.local/share/painel-claude/worktrees/pix-s1',
      limpeza: 'pendente', motivo: 'ssh: Operation timed out', em: 4,
    }], 'a limpa e a da outra Máquina ficam fora');
  } finally {
    app.close();
  }
});
