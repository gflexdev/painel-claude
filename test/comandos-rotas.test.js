// test/comandos-rotas.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { normalizar } from '../src/comandos.js';
import { createComandosRoutes } from '../src/comandos-rotas.js';
import { sendJson } from '../src/http.js';

const TOKEN = 'token-de-teste';
const LISTA = [
  { name: 'compact', description: 'Resume a conversa', argumentHint: '', builtin: true },
  { name: 'revisar', description: 'Revisa o PR', argumentHint: '[PR]' },
];
const nomes = (resposta) => resposta.body.data.itens.map((item) => item.nome);

/** Servidor de verdade com a rota; comandos, motor e store falsos. */
async function montar({ semComandos = false, falha = null, fontes = {} } = {}) {
  const chamadas = [];
  const comandos = {
    normalizar,
    listar: async (alvo) => {
      chamadas.push(alvo);
      if (falha) throw new Error(falha);
      return LISTA;
    },
  };
  const motor = {
    conhece: (id) => Object.hasOwn(fontes, id),
    fonteDeComandos: async (id) => {
      const fonte = fontes[id];
      if (fonte instanceof Error) throw fonte;
      return fonte;
    },
  };
  const sessoes = {
    app: { id: 'app', cwd: '/u/dev/loja/.claude/worktrees/x' },
    remota: { id: 'remota', cwd: '/home/dev/projects/loja', machine: 'vps-dev' },
    motorVps: { id: 'motorVps', cwd: '/home/dev/projects/loja', machine: 'vps-dev', motor: true },
    solta: { id: 'solta', cwd: '/tmp/x' },
  };
  const linhas = [];
  const routes = createComandosRoutes({
    comandos: semComandos ? null : comandos,
    motor,
    store: { get: (id) => sessoes[id] },
    maquinas: () => ['mac', 'vps-dev'],
    pastasVistas: () => [{ maquina: 'mac', caminho: '/u/dev/loja' }, { maquina: 'vps-dev', caminho: '/home/dev/projects/loja' }],
    hasToken: (req) => req.headers.authorization === `Bearer ${TOKEN}`,
    log: (linha) => linhas.push(linha),
  });
  const server = createServer((req, res) => {
    routes.handle(req, res, new URL(req.url, 'http://x')).then((tratou) => { if (!tratou) sendJson(res, 404, { success: false, error: 'rota não existe' }); });
  });
  await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const pedir = async (busca, { token = TOKEN } = {}) => {
    const resposta = await fetch(`${base}/api/comandos${busca}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    return { status: resposta.status, body: await resposta.json() };
  };
  return { pedir, chamadas, linhas, fechar: () => new Promise((resolve) => { server.close(resolve); }) };
}

test('sem token: 401; sem comandos (motor desligado): lista vazia; sem parâmetro: 400', async (t) => {
  const rota = await montar();
  t.after(rota.fechar);
  assert.equal((await rota.pedir('?maquina=mac&pasta=/u/dev/loja', { token: null })).status, 401);
  assert.equal((await rota.pedir('')).status, 400);
  const desligado = await montar({ semComandos: true });
  t.after(desligado.fechar);
  assert.deepEqual((await desligado.pedir('?sessao=app')).body, { success: true, data: { itens: [] } });
});

test('?maquina=&pasta=: só pasta vista naquela máquina e máquina da escolha; senão 400 sem abrir processo', async (t) => {
  const rota = await montar();
  t.after(rota.fechar);
  const boa = await rota.pedir(`?maquina=mac&pasta=${encodeURIComponent('/u/dev/loja')}`);
  assert.deepEqual(nomes(boa), ['revisar', 'compact']);
  assert.equal(boa.body.data.chamaOClaude, undefined);
  assert.equal((await rota.pedir(`?maquina=vps-dev&pasta=${encodeURIComponent('/u/dev/loja')}`)).status, 400);
  assert.equal((await rota.pedir(`?maquina=outra&pasta=${encodeURIComponent('/u/dev/loja')}`)).status, 400);
  assert.equal((await rota.pedir(`?maquina=mac&pasta=${encodeURIComponent('/etc')}`)).status, 400);
  assert.deepEqual(rota.chamadas, [{ maquina: 'mac', pasta: '/u/dev/loja' }]);
});

test('?sessao= do motor: viva pela própria lista, Desligada pela pasta, encerrada vazia, falha 502', async (t) => {
  const rota = await montar({
    fontes: {
      viva: { itens: LISTA },
      desligada: { maquina: 'vps-dev', pasta: '/home/dev/projects/loja' },
      encerrada: null,
      lenta: new Error('a sessão não respondeu a tempo'),
    },
  });
  t.after(rota.fechar);
  assert.deepEqual(nomes(await rota.pedir('?sessao=viva')), ['revisar', 'compact']);
  assert.deepEqual(rota.chamadas, []);
  assert.deepEqual(nomes(await rota.pedir('?sessao=desligada')), ['revisar', 'compact']);
  assert.deepEqual(rota.chamadas, [{ maquina: 'vps-dev', pasta: '/home/dev/projects/loja' }]);
  assert.deepEqual((await rota.pedir('?sessao=encerrada')).body.data, { itens: [] });
  const lenta = await rota.pedir('?sessao=lenta');
  assert.equal(lenta.status, 502);
  assert.equal(lenta.body.error, 'a sessão não respondeu a tempo');
  assert.deepEqual(rota.linhas, ['comandos da sessão lenta: a sessão não respondeu a tempo']);
});

test('?sessao= de fora: no Mac pela pasta, sem nativos e com chamaOClaude; remota vazia; desconhecida 404', async (t) => {
  const rota = await montar();
  t.after(rota.fechar);
  const app = await rota.pedir('?sessao=app');
  assert.deepEqual(nomes(app), ['revisar']);
  assert.equal(app.body.data.chamaOClaude, true);
  assert.deepEqual(rota.chamadas, [{ maquina: 'mac', pasta: '/u/dev/loja/.claude/worktrees/x' }]);
  assert.deepEqual((await rota.pedir('?sessao=remota')).body.data, { itens: [] });
  assert.equal((await rota.pedir('?sessao=sumiu')).status, 404);
  assert.equal((await rota.pedir('?sessao=a%20b')).status, 404);
});

test('?mae=: a raiz do repositório da mãe (de fora numa worktree), com nativos; mãe remota de fora ou sem mãe, 404; raiz fora das pastas vistas, 400', async (t) => {
  const rota = await montar();
  t.after(rota.fechar);
  const filha = await rota.pedir('?mae=app');
  assert.deepEqual(nomes(filha), ['revisar', 'compact']);
  assert.equal(filha.body.data.chamaOClaude, undefined);
  assert.deepEqual(rota.chamadas, [{ maquina: 'mac', pasta: '/u/dev/loja' }]);
  await rota.pedir('?mae=motorVps');
  assert.deepEqual(rota.chamadas.at(-1), { maquina: 'vps-dev', pasta: '/home/dev/projects/loja' });
  const chamadas = rota.chamadas.length;
  assert.equal((await rota.pedir('?mae=solta')).status, 400);
  assert.equal(rota.chamadas.length, chamadas);
  assert.equal((await rota.pedir('?mae=remota')).status, 404);
  assert.equal((await rota.pedir('?mae=sumiu')).status, 404);
});

test('a listagem que falha responde 502 com o motivo', async (t) => {
  const rota = await montar({ falha: 'tempo esgotado' });
  t.after(rota.fechar);
  const resposta = await rota.pedir(`?maquina=mac&pasta=${encodeURIComponent('/u/dev/loja')}`);
  assert.equal(resposta.status, 502);
  assert.deepEqual(resposta.body, { success: false, error: 'tempo esgotado' });
});
