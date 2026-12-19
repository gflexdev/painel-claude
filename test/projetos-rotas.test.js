// test/projetos-rotas.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createBanco } from '../src/banco.js';
import { criarEstadoDe, novaDemanda } from '../src/demandas.js';
import { propostaDaFicha, textoDaProposta } from '../src/ficha.js';
import { ROTEIRO_DA_ANALISE_DA_FICHA, ROTEIRO_DA_ANALISE_DO_CLIENTE } from '../src/roteiros.js';
import { BLOCOS_DO_CLIENTE, BLOCOS_DO_PROJETO } from '../public/blocos.js';
import { sendJson } from '../src/http.js';
import { projetoDe } from '../src/projetos.js';
import { createProjetosRoutes } from '../src/projetos-rotas.js';
import { projectOf } from '../src/state.js';
import { githubFalso } from './fixtures/github-falso.js';

const CARTAO = Object.freeze({ id: 'c1', titulo: 'Sonda', pedido: 'Sonde', repositorio: '.', modo: 'analise', porque: 'Limpar', ticket: null, desde: 12 });
const TOKEN = 'token-de-teste';
const CHAVE = 'chave-do-log-job';

/** Servidor de verdade com as rotas, banco em memória e store, motor e log-job falsos. */
async function montar({ launch = true, semBanco = false, logJob: falhaDoLogJob = null, falhaNoNome = null, semRegistros = false, gh = () => JSON.stringify(GITHUB) } = {}) {
  const banco = createBanco({ arquivo: ':memory:' });
  banco.salvarCliente(null, 'Gflex', 1);
  banco.salvarProjeto(null, { nome: 'Loja', cliente: 'Gflex', pastas: { mac: '/u/dev/Loja', 'vps-dev': '/home/dev/projects/loja' }, repositorios: [], apelidos: ['loja-velha'] }, 1);
  banco.salvarProjeto(null, { nome: 'site', cliente: null, pastas: { mac: '/u/dev/site' }, repositorios: [], apelidos: [] }, 1);
  banco.verPasta({ maquina: 'mac', caminho: '/u/dev/hering/jaguar-beta', nome: 'jaguar-beta', vistaEm: 90 });
  banco.verPasta({ maquina: 'mac', caminho: '/u/dev/Loja', nome: 'Loja', vistaEm: 95 });
  banco.criarDemanda({ id: 'd1', titulo: 'Relatório', pasta: '/u/dev/Loja', projeto: 'Loja', criadaEm: 10 });
  banco.criarDemanda({ id: 'd2', titulo: 'Do site', pasta: '/u/dev/site', projeto: 'site', criadaEm: 20 });
  banco.criarDemanda({ id: 'd3', titulo: 'Velha', pasta: '/u/dev/loja', projeto: 'loja', criadaEm: 5 });
  banco.concluirDemanda('d3', 30);
  banco.criarSessao({ id: 'm1', demandaId: 'd1', modo: 'livre', maquina: 'mac', modelo: 'opus', cwd: '/u/dev/Loja', abertaEm: 11 });
  const sessoes = {
    m1: { id: 'm1', cwd: '/u/dev/Loja', status: 'idle', motor: true },
    app: { id: 'app', cwd: '/u/dev/loja/.claude/worktrees/x', status: 'waiting', title: 'ajusta o relatório' },
    vps: { id: 'vps', cwd: '/home/dev/projects/loja', status: 'working', machine: 'vps-dev', firstPrompt: 'confere a trava' },
    outra: { id: 'outra', cwd: '/u/dev/site', status: 'idle', title: 'do site' },
    fim: { id: 'fim', cwd: '/u/dev/loja', status: 'ended', title: 'acabou' },
    solta: { id: 'solta', cwd: '/u/dev/hering/jaguar-beta', status: 'idle', title: 'sem projeto' },
  };
  let memoria = banco.cadastro();
  const mudancas = [];
  const avisos = [];
  const store = { get: (id) => sessoes[id], notify: () => avisos.push('notify') };
  const statusAtual = (id) => sessoes[id]?.status;
  const estadoDe = criarEstadoDe({ banco, statusAtual });
  const chamadas = [];
  const logJob = {
    ligado: falhaDoLogJob !== 'desligado',
    registros: async (nome, limite) => {
      chamadas.push([nome, limite]);
      if (falhaDoLogJob || nome === falhaNoNome) throw new Error(falhaDoLogJob ?? 'fora do ar');
      if (semRegistros) return [];
      return [{ description: `Fez ${nome}`, status: 'done', machine: 'mac', branch: 'main', loggedAt: `2026-12-0${chamadas.length}T10:00:00Z` }];
    },
    projetos: async () => {
      if (falhaDoLogJob) throw new Error(falhaDoLogJob);
      return [{ nome: 'jaguar-beta', cliente: 'Hering' }, { nome: 'LOJA', cliente: 'Gflex' }];
    },
  };
  const linhas = [];
  const scripts = [];
  /** O runner falso: o Mac responde o `gh` pelo `gh`, que devolve o JSON ou lança. */
  const run = async (maquina, script) => {
    scripts.push([maquina.id, script]);
    return gh(script);
  };
  /** O abrirDemanda falso: grava a Demanda e a sessão como o de verdade, sem o motor; `falhaAoAbrir` faz ele lançar. */
  const aberturas = [];
  const concluidas = [];
  const abrirDemanda = async (pedido) => {
    aberturas.push(pedido);
    const demanda = novaDemanda(pedido, { agora: 100 + aberturas.length, id: `analise-${aberturas.length}` });
    banco.criarDemanda(demanda);
    banco.criarSessao({ id: `s-${demanda.id}`, demandaId: demanda.id, modo: pedido.modo, maquina: pedido.maquina, modelo: pedido.modelo, cwd: pedido.pasta, abertaEm: 100 });
    return { demandaId: demanda.id, sessionId: `s-${demanda.id}` };
  };
  const routes = createProjetosRoutes({
    banco: semBanco ? null : banco,
    abrirDemanda,
    cadastro: () => memoria,
    aoMudarCadastro: () => { memoria = banco.cadastro(); mudancas.push('cadastro'); },
    logJob,
    store,
    motor: { conhece: (id) => id === 'm1', cartaoDaFilha: (id) => (id === 'm1' ? CARTAO : null), concluir: (id) => { concluidas.push(id); return banco.concluirDemanda(id, 100); } },
    sessoes: () => Object.values(sessoes).map((s) => ({
      ...s, project: projectOf(s.cwd), projetoCadastrado: projetoDe({ maquina: s.machine, cwd: s.cwd }, memoria), name: s.title ?? s.id, lastEventAt: 50,
    })),
    estadoDe,
    maquinas: () => ['mac', 'vps-dev'],
    run,
    redes: () => ['oab-vpn', 'onebeat-vpn'],
    isOn: (chave) => chave === 'launch' && launch,
    hasToken: (req) => req.headers.authorization === `Bearer ${TOKEN}`,
    log: (linha) => linhas.push(linha),
    agora: () => 100,
  });
  const server = createServer((req, res) => {
    routes.handle(req, res, new URL(req.url, 'http://x')).then((tratou) => { if (!tratou) sendJson(res, 404, { success: false, error: 'rota não existe' }); });
  });
  await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const pedir = async (caminho, { method = 'GET', body, token = TOKEN, query } = {}) => {
    const resposta = await fetch(base + caminho + (query ?? ''), {
      method,
      headers: { ...(token && { Authorization: `Bearer ${token}` }), 'Content-Type': 'application/json' },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
    return { status: resposta.status, body: await resposta.json().catch(() => null) };
  };
  const close = () => new Promise((resolve) => { server.closeAllConnections(); server.close(resolve); });
  return { pedir, close, banco, avisos, chamadas, linhas, mudancas, scripts, aberturas, concluidas };
}

/** Um Ticket como o GraphQL do GitHub o devolve (só os campos que o Mapa pede). */
const ticket = (number, title, { state = 'OPEN', stateReason = null, logins = [], bloqueios = [], prs = [], repo = 'gflexdev/painel-claude' } = {}) => ({
  number, title, url: `https://github.com/${repo}/issues/${number}`, state, stateReason, repository: { nameWithOwner: repo },
  assignees: { nodes: logins.map((login) => ({ login })) },
  blockedBy: { nodes: bloqueios.map(([n, estado, dele = 'gflexdev/painel-claude']) => ({ number: n, state: estado, repository: { nameWithOwner: dele } })) },
  closedByPullRequestsReferences: { nodes: prs.map(([n, estado]) => ({ number: n, state: estado, url: `https://github.com/gflexdev/painel-claude/pull/${n}` })) },
});
/** A Spec #223 resumida: um feito (com o PR mergeado), um tirado (não planejado), um livre com responsável, um livre
 * cujo bloqueio já fechou e um bloqueado por dois abertos, um deles de outro repositório. */
const GITHUB = {
  data: {
    repository: {
      issue: {
        number: 223, title: 'Spec: Clientes, Fichas e o trabalho pelo painel', url: 'https://github.com/gflexdev/painel-claude/issues/223',
        subIssues: {
          nodes: [
            ticket(224, 'Layout das telas do cadastro', { state: 'CLOSED', stateReason: 'COMPLETED', prs: [[250, 'CLOSED'], [253, 'MERGED']] }),
            ticket(226, 'Cliente e Fichas em Blocos', { state: 'CLOSED', stateReason: 'NOT_PLANNED' }),
            ticket(240, '“Terminou sem entrega” na Demanda', { logins: ['guisjlender'] }),
            ticket(241, 'Worktree próprio', { bloqueios: [[224, 'CLOSED']], prs: [[260, 'OPEN']] }),
            ticket(239, 'As Fichas chegam à sessão', { bloqueios: [[236, 'OPEN'], [241, 'OPEN'], [9, 'OPEN', 'gflexdev/log-job'], [224, 'CLOSED']] }),
          ],
        },
      },
    },
  },
};

const ROTAS = [
  ['GET', '/api/projetos'], ['POST', '/api/projetos'], ['GET', '/api/projetos/sem-projeto'], ['GET', '/api/projetos/loja'],
  ['GET', '/api/projetos/loja/registros'], ['POST', '/api/projetos/loja'], ['POST', '/api/projetos/loja/apagar'],
  ['POST', '/api/projetos/loja/ficha'], ['POST', '/api/projetos/loja/ficha/tirar'],
  ['POST', '/api/projetos/loja/analise'], ['POST', '/api/projetos/loja/ficha/proposta'],
  ['POST', '/api/ligacoes/app'], ['POST', '/api/ligacoes/app/desligar'],
  ['GET', '/api/clientes'], ['POST', '/api/clientes'], ['GET', '/api/clientes/gflex'], ['POST', '/api/clientes/gflex'],
  ['POST', '/api/clientes/gflex/apagar'], ['POST', '/api/clientes/gflex/ficha'], ['POST', '/api/clientes/gflex/ficha/tirar'],
  ['POST', '/api/clientes/gflex/analise'], ['POST', '/api/clientes/gflex/ficha/proposta'],
  ['GET', '/api/demandas/d1'], ['GET', '/api/demandas/d1/mapa'], ['POST', '/api/demandas/d1/spec'],
  ['POST', '/api/demandas/d1/branches/b1/manter'], ['POST', '/api/demandas/d1/branches/b1/apagar'],
];

test('todas as rotas novas: token só no cabeçalho (na URL é recusado); banco desligado dá 409', async () => {
  const app = await montar();
  try {
    for (const [method, caminho] of ROTAS) {
      assert.equal((await app.pedir(caminho, { method, token: null, query: `?t=${TOKEN}`, body: method === 'POST' ? {} : undefined })).status, 401, caminho);
    }
  } finally {
    await app.close();
  }
  const semBanco = await montar({ semBanco: true });
  try {
    for (const [method, caminho] of ROTAS) {
      const { status, body } = await semBanco.pedir(caminho, { method, body: method === 'POST' ? {} : undefined });
      assert.equal(status, 409, caminho);
      assert.equal(body.error, 'o motor está desligado');
    }
  } finally {
    await semBanco.close();
  }
});

test('nome malformado na URL dá 400; nome que não existe dá 404; o nome não diferencia maiúsculas', async () => {
  const app = await montar();
  try {
    assert.equal((await app.pedir('/api/projetos/%E0%A4%A')).status, 400);
    assert.equal((await app.pedir(`/api/projetos/${'a'.repeat(201)}`)).status, 400);
    assert.equal((await app.pedir('/api/projetos/%E0%A4%A/registros')).status, 400);
    assert.equal((await app.pedir('/api/projetos/%E0%A4%A', { method: 'POST', body: { escondido: true } })).status, 400);
    assert.equal((await app.pedir('/api/projetos/nao-existe')).status, 404);
    assert.equal((await app.pedir('/api/projetos/nao-existe/registros')).status, 404);
    assert.equal((await app.pedir('/api/projetos/LOJA')).body.data.projeto.nome, 'Loja');
  } finally {
    await app.close();
  }
});

test('GET /api/projetos: grupos por cliente; ?escondidos=1 traz os escondidos', async () => {
  const app = await montar();
  try {
    const { body } = await app.pedir('/api/projetos');
    assert.deepEqual(body.data.grupos.map((g) => [g.cliente, g.projetos.map((p) => [p.nome, p.demandasAbertas, p.rodando])]), [
      ['Gflex', [['Loja', 1, 2]]],
      [null, [['site', 1, 0]]],
    ]);
    await app.pedir('/api/projetos/site', { method: 'POST', body: { escondido: true } });
    assert.deepEqual((await app.pedir('/api/projetos')).body.data.grupos.map((g) => g.cliente), ['Gflex']);
    const todos = await app.pedir('/api/projetos', { query: '?escondidos=1' });
    assert.equal(todos.body.data.escondidos, 1);
    assert.deepEqual(todos.body.data.grupos.at(-1).projetos.map((p) => [p.nome, p.escondido]), [['site', true]]);
  } finally {
    await app.close();
  }
});

test('GET /api/projetos/<nome>: sessões abertas (do motor e de fora), demandas abertas e concluídas', async () => {
  const app = await montar();
  try {
    const { status, body } = await app.pedir('/api/projetos/loja');
    assert.equal(status, 200);
    assert.deepEqual(body.data.sessoes.map((s) => [s.id, s.deFora]), [['m1', false], ['app', true], ['vps', true]]);
    assert.deepEqual(body.data.demandas.abertas.map((d) => [d.id, d.estado.estado]), [['d1', 'parada']]);
    assert.deepEqual(body.data.demandas.concluidas.map((d) => d.id), ['d3']);
  } finally {
    await app.close();
  }
});

test('GET /api/demandas/<id>: a página da Demanda, com o projeto, o Cliente, o estado e as sessões em ordem', async () => {
  const app = await montar();
  try {
    app.banco.gravarWorktree('m1', { worktree: '/u/painel/worktrees/relatorio-m1', branch: 'painel/relatorio-m1', base: 'main' });
    app.banco.criarSessao({ id: 'm0', demandaId: 'd1', modo: 'investigacao', maquina: 'mac', modelo: 'opus', cwd: '/u/dev/Loja', abertaEm: 10 });
    app.banco.encerrarSessao('m0', 11);
    app.banco.ligar({ sessaoId: 'app', demandaId: 'd1', maquina: 'mac', titulo: 'ajusta o relatório', ligadaEm: 12 });
    app.banco.criarSessao({ id: 'f1', demandaId: 'd1', modo: 'analise', maquina: 'vps-dev', modelo: 'opus', cwd: '/home/dev/loja', abertaEm: 13, principalId: 'm1', titulo: 'Sonda', ticket: 'gflexdev/loja#237' });
    app.banco.encerrarSessao('f1', 14);
    const { status, body } = await app.pedir('/api/demandas/d1');
    assert.equal(status, 200);
    assert.deepEqual(body.data.demanda, { id: 'd1', titulo: 'Relatório', projeto: 'Loja', cliente: 'Gflex', criadaEm: 10, concluidaEm: null, spec: null, specUrl: null, repositorios: [] });
    assert.equal(body.data.estado.estado, 'sua-vez', 'a sessão ligada espera você');
    assert.deepEqual(body.data.sessoes, [
      { id: 'm0', nome: 'Relatório', papel: 'principal', modo: 'investigacao', maquina: 'mac', branch: null, base: null, ticket: null, status: 'ended', desligada: false, deFora: false, limpeza: null },
      { id: 'm1', nome: 'm1', papel: 'principal', modo: 'livre', maquina: 'mac', branch: 'painel/relatorio-m1', base: 'main', ticket: null, status: 'idle', desligada: false, deFora: false, limpeza: null },
      { id: 'f1', nome: 'Sonda', papel: 'filha', modo: 'analise', maquina: 'vps-dev', branch: null, base: null, ticket: 'gflexdev/loja#237', status: 'ended', desligada: false, deFora: false, limpeza: null },
      { id: 'app', nome: 'ajusta o relatório', papel: null, modo: null, maquina: 'mac', branch: null, base: null, ticket: null, status: 'waiting', desligada: false, deFora: true, limpeza: null },
    ]);
    assert.deepEqual(body.data.espera, [{ sessaoId: 'm1', cartao: CARTAO }], 'o cartão de Máquina que a principal pôs espera você');
    assert.deepEqual(body.data.sobras, []);
    assert.equal((await app.pedir('/api/demandas/d2')).body.data.demanda.cliente, null, 'projeto sem Cliente');
    const sumida = await app.pedir('/api/demandas/nao-existe');
    assert.deepEqual([sumida.status, sumida.body.error], [404, 'demanda não encontrada']);
  } finally {
    await app.close();
  }
});

test('GET /api/demandas/<id>: as Sobras (#246): o worktree que ficou ou ficou pendente, com a Máquina e o motivo; o limpo, só na Sessão', async () => {
  const app = await montar();
  try {
    const sessao = (id, maquina, abertaEm) => {
      app.banco.criarSessao({ id, demandaId: 'd1', modo: 'livre', maquina, modelo: 'opus', cwd: '/u/dev/Loja', abertaEm });
      app.banco.gravarWorktree(id, { worktree: `/u/painel/worktrees/relatorio-${id}`, branch: `painel/relatorio-${id}`, base: 'main' });
      app.banco.encerrarSessao(id, abertaEm + 1);
    };
    sessao('w1', 'mac', 20);
    sessao('w2', 'vps-dev', 21);
    sessao('w3', 'macbook', 22);
    sessao('w4', 'mac', 23);
    app.banco.gravarLimpeza('w1', { limpeza: 'limpa' }, 30);
    app.banco.gravarLimpeza('w2', { limpeza: 'ficou', motivo: 'mudança sem commit' }, 31);
    app.banco.gravarLimpeza('w3', { limpeza: 'pendente', motivo: 'ssh: Operation timed out' }, 32);
    const { body } = await app.pedir('/api/demandas/d1');
    assert.deepEqual(body.data.sessoes.filter((s) => s.id.startsWith('w')).map((s) => [s.id, s.limpeza]),
      [['w1', 'limpa'], ['w2', 'ficou'], ['w3', 'pendente'], ['w4', 'limpando']]);
    assert.equal(body.data.sessoes.find((s) => s.id === 'm1').limpeza, null, 'a viva não tem limpeza');
    assert.deepEqual(body.data.sobras, [
      { sessaoId: 'w2', maquina: 'vps-dev', worktree: '/u/painel/worktrees/relatorio-w2', limpeza: 'ficou', motivo: 'mudança sem commit', em: 31 },
      { sessaoId: 'w3', maquina: 'macbook', worktree: '/u/painel/worktrees/relatorio-w3', limpeza: 'pendente', motivo: 'ssh: Operation timed out', em: 32 },
      { sessaoId: 'w4', maquina: 'mac', worktree: '/u/painel/worktrees/relatorio-w4', limpeza: 'limpando', motivo: null, em: null },
    ]);
  } finally {
    await app.close();
  }
});

// Branches remotas ao concluir (#247): a pergunta das sem PR mergeado, com o GitHub respondido pelo runner falso. A
// conclusão que apaga a com PR mergeado e grava a pergunta está em test/motor.test.js.

/** A Demanda d1 concluída, com duas branches que esperam o dono e uma que já saiu do GitHub. */
function comBranches(app) {
  const sessao = (id, maquina, remota, info) => {
    app.banco.criarSessao({ id, demandaId: 'd1', modo: 'livre', maquina, modelo: 'opus', cwd: '/u/dev/Loja', abertaEm: 20 });
    app.banco.gravarWorktree(id, { worktree: `/u/painel/worktrees/relatorio-${id}`, branch: `painel/relatorio-${id}`, base: 'main', origem: 'git@github.com:gflexdev/loja.git' });
    app.banco.encerrarSessao(id, 40);
    app.banco.gravarLimpeza(id, { limpeza: 'limpa' }, 50);
    app.banco.gravarRemota(id, remota, info);
  };
  sessao('b1', 'mac', 'pergunta', { pr: null, aFrente: 4, ultimoEm: 33, oid: 'a1' });
  sessao('b2', 'vps-dev', 'pergunta', { pr: { numero: 214, url: 'https://github.com/gflexdev/loja/pull/214', estado: 'CLOSED', depoisDoMerge: false }, aFrente: 1, ultimoEm: 34, oid: 'b1' });
  sessao('b3', 'mac', 'apagada', null);
  app.banco.concluirDemanda('d1', 60);
}

test('Branches sem PR mergeado (#247): a página pergunta por elas; Manter tira a pergunta e deixa a branch, Apagar a tira do GitHub', async () => {
  const github = githubFalso({ 'painel/relatorio-b1': { oid: 'a1' }, 'painel/relatorio-b2': { oid: 'b1' } });
  const app = await montar({ gh: (script) => github.run({ id: 'mac' }, script) });
  try {
    comBranches(app);
    const pagina = await app.pedir('/api/demandas/d1');
    assert.deepEqual(pagina.body.data.branches, [
      { sessaoId: 'b1', branch: 'painel/relatorio-b1', base: 'main', papel: 'principal', maquina: 'mac', pr: null, aFrente: 4, ultimoEm: 33, oid: 'a1' },
      { sessaoId: 'b2', branch: 'painel/relatorio-b2', base: 'main', papel: 'principal', maquina: 'vps-dev',
        pr: { numero: 214, url: 'https://github.com/gflexdev/loja/pull/214', estado: 'CLOSED', depoisDoMerge: false }, aFrente: 1, ultimoEm: 34, oid: 'b1' },
    ]);

    const manteve = await app.pedir('/api/demandas/d1/branches/b1/manter', { method: 'POST' });
    assert.deepEqual([manteve.status, manteve.body.data], [200, { remota: 'mantida' }]);
    assert.deepEqual(github.scripts, [], 'Manter não fala com o GitHub');

    const apagou = await app.pedir('/api/demandas/d1/branches/b2/apagar', { method: 'POST' });
    assert.deepEqual([apagou.status, apagou.body.data], [200, { remota: 'apagada' }]);
    assert.deepEqual(github.apagadas, ['painel/relatorio-b2']);
    assert.deepEqual(github.scripts.map(([maquina, script]) => [maquina, script.split(' ').slice(0, 3).join(' ')]),
      [['mac', 'gh api graphql'], ['mac', 'gh api -X']], 'pelo gh do Mac, relendo a branch antes de apagar');
    assert.deepEqual((await app.pedir('/api/demandas/d1')).body.data.branches, []);
    assert.ok(app.linhas.some((l) => l.includes('painel/relatorio-b2') && l.includes('apagada do GitHub')));

    const deNovo = await app.pedir('/api/demandas/d1/branches/b2/apagar', { method: 'POST' });
    assert.deepEqual([deNovo.status, deNovo.body.error], [409, 'esta branch não espera a sua resposta']);
    assert.equal((await app.pedir('/api/demandas/d1/branches/b3/manter', { method: 'POST' })).status, 409, 'a que já saiu, também');
    assert.equal((await app.pedir('/api/demandas/d2/branches/b1/apagar', { method: 'POST' })).status, 404, 'a sessão é de outra demanda');
    assert.equal((await app.pedir('/api/demandas/d1/branches/zz/apagar', { method: 'POST' })).status, 404);
    assert.equal((await app.pedir('/api/demandas/d1/branches/b1/apagar')).status, 405);
  } finally {
    await app.close();
  }
});

test('Branches sem PR mergeado (#247): Apagar relê a branch: com commit novo desde a pergunta, não apaga; mergeada ou sumida, sai', async () => {
  const github = githubFalso({
    'painel/relatorio-b1': { oid: 'a9', aFrente: 5 },
    'painel/relatorio-b2': { oid: 'b9', prs: [{ number: 214, state: 'MERGED', headRefOid: 'b9' }] },
  });
  const app = await montar({ gh: (script) => github.run({ id: 'mac' }, script) });
  try {
    comBranches(app);
    const mudou = await app.pedir('/api/demandas/d1/branches/b1/apagar', { method: 'POST' });
    assert.deepEqual([mudou.status, mudou.body.error], [409, 'a branch mudou no GitHub depois da pergunta; confira de novo antes de apagar']);
    assert.deepEqual(github.apagadas, []);
    const pergunta = (await app.pedir('/api/demandas/d1')).body.data.branches.find((b) => b.sessaoId === 'b1');
    assert.deepEqual([pergunta.oid, pergunta.aFrente], ['a9', 5], 'a pergunta mostra o que há agora');
    assert.equal((await app.pedir('/api/demandas/d1/branches/b1/apagar', { method: 'POST' })).status, 200, 'conferida, apaga');

    assert.equal((await app.pedir('/api/demandas/d1/branches/b2/apagar', { method: 'POST' })).status, 200);
    assert.deepEqual(github.apagadas, ['painel/relatorio-b1', 'painel/relatorio-b2']);
    delete github.branches['painel/relatorio-b1'];
    app.banco.gravarRemota('b1', 'pergunta', { oid: 'a9' });
    const sumida = await app.pedir('/api/demandas/d1/branches/b1/apagar', { method: 'POST' });
    assert.deepEqual([sumida.status, sumida.body.data], [200, { remota: 'fora' }]);
  } finally {
    await app.close();
  }
});

test('Branches sem PR mergeado (#247): o gh que falha ao apagar devolve o motivo e a pergunta fica; sem o Ajuste, nada', async () => {
  const github = githubFalso({ 'painel/relatorio-b1': { oid: 'a1' } }, { falha: () => Object.assign(new Error('gh: HTTP 403: Resource not accessible'), { codigo: 1 }) });
  const app = await montar({ gh: (script) => github.run({ id: 'mac' }, script) });
  const desligado = await montar({ launch: false, gh: (script) => github.run({ id: 'mac' }, script) });
  try {
    comBranches(app);
    const falhou = await app.pedir('/api/demandas/d1/branches/b1/apagar', { method: 'POST' });
    assert.deepEqual([falhou.status, falhou.body.error], [502, 'HTTP 403: Resource not accessible']);
    assert.equal((await app.pedir('/api/demandas/d1')).body.data.branches.length, 2);

    comBranches(desligado);
    assert.equal((await desligado.pedir('/api/demandas/d1/branches/b1/manter', { method: 'POST' })).status, 403);
    assert.equal((await desligado.pedir('/api/demandas/d1')).body.data.branches.length, 2);
  } finally {
    await Promise.all([app.close(), desligado.close()]);
  }
});

test('Mapa da demanda: liga a Spec e lê os Tickets do GitHub pelo Mac, feitos, livres e bloqueados (e por quem)', async () => {
  const app = await montar();
  try {
    const ligou = await app.pedir('/api/demandas/d1/spec', { method: 'POST', body: { spec: ' gflexdev/painel-claude#223 ' } });
    assert.deepEqual([ligou.status, ligou.body.data], [200, { spec: 'gflexdev/painel-claude#223' }]);
    const pagina = (await app.pedir('/api/demandas/d1')).body.data.demanda;
    assert.deepEqual([pagina.spec, pagina.specUrl], ['gflexdev/painel-claude#223', 'https://github.com/gflexdev/painel-claude/issues/223']);
    const { status, body } = await app.pedir('/api/demandas/d1/mapa');
    assert.equal(status, 200);
    assert.deepEqual(app.scripts.map(([maquina]) => maquina), ['mac'], 'lido pelo Mac do painel, uma leitura por abertura');
    assert.match(app.scripts[0][1], /gh api graphql/);
    assert.deepEqual(body.data.spec, { texto: 'gflexdev/painel-claude#223', numero: 223, titulo: 'Spec: Clientes, Fichas e o trabalho pelo painel', url: 'https://github.com/gflexdev/painel-claude/issues/223' });
    assert.equal(body.data.lidoEm, 100);
    assert.deepEqual(body.data.tickets, [
      { rotulo: '#224', ref: 'gflexdev/painel-claude#224', titulo: 'Layout das telas do cadastro', url: 'https://github.com/gflexdev/painel-claude/issues/224', estado: 'feito', bloqueadoPor: [], responsaveis: [], pr: { numero: 253, url: 'https://github.com/gflexdev/painel-claude/pull/253' } },
      { rotulo: '#240', ref: 'gflexdev/painel-claude#240', titulo: '“Terminou sem entrega” na Demanda', url: 'https://github.com/gflexdev/painel-claude/issues/240', estado: 'livre', bloqueadoPor: [], responsaveis: ['guisjlender'], pr: null },
      { rotulo: '#241', ref: 'gflexdev/painel-claude#241', titulo: 'Worktree próprio', url: 'https://github.com/gflexdev/painel-claude/issues/241', estado: 'livre', bloqueadoPor: [], responsaveis: [], pr: { numero: 260, url: 'https://github.com/gflexdev/painel-claude/pull/260' } },
      { rotulo: '#239', ref: 'gflexdev/painel-claude#239', titulo: 'As Fichas chegam à sessão', url: 'https://github.com/gflexdev/painel-claude/issues/239', estado: 'bloqueado', bloqueadoPor: ['#236', '#241', 'gflexdev/log-job#9'], responsaveis: [], pr: null },
    ], 'na ordem do GitHub; o fechado como não planejado sai');
  } finally {
    await app.close();
  }
});

test('Mapa da demanda: o PR do Ticket é o da branch da filha dele, lido junto; sem PR na branch, o que fecha o Ticket', async () => {
  const gh = (script) => {
    const json = structuredClone(GITHUB);
    // A filha do #241 tem PR na branch dela (#270); a do #240 ainda não.
    if (script.includes("b0='painel/relatorio-241-f2'")) json.data.p0 = { pullRequests: { nodes: [{ number: 270, url: 'https://github.com/gflexdev/painel-claude/pull/270', state: 'OPEN' }] } };
    if (script.includes("b1='painel/relatorio-240-f3'")) json.data.p1 = { pullRequests: { nodes: [] } };
    return JSON.stringify(json);
  };
  const app = await montar({ gh });
  try {
    app.banco.ligarSpec('d1', 'gflexdev/painel-claude#223');
    const filha = (id, ticket, branch, abertaEm) => {
      app.banco.criarSessao({ id, demandaId: 'd1', modo: 'livre', maquina: 'vps-dev', modelo: 'opus', cwd: '/home/dev/projects/loja', abertaEm, principalId: 'm1', titulo: ticket, ticket });
      app.banco.gravarWorktree(id, { worktree: `/w/${id}`, branch, base: 'main' });
    };
    filha('f1', 'gflexdev/painel-claude#241', 'painel/relatorio-241-velha', 12);
    filha('f2', 'gflexdev/painel-claude#241', 'painel/relatorio-241-f2', 13);
    filha('f3', 'gflexdev/painel-claude#240', 'painel/relatorio-240-f3', 14);
    const { body } = await app.pedir('/api/demandas/d1/mapa');
    assert.doesNotMatch(app.scripts[0][1], /relatorio-241-velha/, 'só a branch da filha mais nova de cada Ticket');
    const pr = Object.fromEntries(body.data.tickets.map((t) => [t.rotulo, t.pr?.numero ?? null]));
    assert.deepEqual(pr, { '#224': 253, '#240': null, '#241': 270, '#239': null }, 'o #241 troca o PR que fecha (#260) pelo da branch da filha');
  } finally {
    await app.close();
  }
});

test('Mapa da demanda: fechar um Ticket no GitHub libera, na próxima abertura, os que dependiam dele (nada fica guardado)', async () => {
  let fechado = false;
  const gh = () => JSON.stringify({ data: { repository: { issue: { ...GITHUB.data.repository.issue, subIssues: { nodes: [
    ticket(237, 'Regras do painel', fechado ? { state: 'CLOSED', stateReason: 'COMPLETED' } : {}),
    ticket(238, 'Perfil do painel', { bloqueios: [[237, fechado ? 'CLOSED' : 'OPEN']] }),
  ] } } } } });
  const app = await montar({ gh });
  try {
    app.banco.ligarSpec('d1', 'gflexdev/painel-claude#223');
    const estados = async () => (await app.pedir('/api/demandas/d1/mapa')).body.data.tickets.map((t) => [t.rotulo, t.estado, t.bloqueadoPor]);
    assert.deepEqual(await estados(), [['#237', 'livre', []], ['#238', 'bloqueado', ['#237']]]);
    fechado = true;
    assert.deepEqual(await estados(), [['#237', 'feito', []], ['#238', 'livre', []]]);
    assert.equal(app.scripts.length, 2, 'cada abertura lê o GitHub de novo');
  } finally {
    await app.close();
  }
});

test('Mapa da demanda: sem Spec, inválida ou inacessível, a resposta diz o motivo sem quebrar a página', async () => {
  const app = await montar({
    gh: (script) => {
      if (script.includes("'torto'")) return 'aviso do gh, não JSON';
      if (script.includes("'nada'")) throw Object.assign(new Error('gh: Could not resolve to a Repository with the name nada.'), { codigo: 1 });
      throw Object.assign(new Error('gh: Could not resolve to an Issue with the number of 99999.'), { codigo: 1 });
    },
  });
  try {
    const semSpec = await app.pedir('/api/demandas/d1/mapa');
    assert.deepEqual([semSpec.status, semSpec.body.data], [200, { spec: null, tickets: [], lidoEm: null }]);
    for (const spec of ['223', 'gflexdev/painel-claude', 'gflexdev painel#2', 'a/b#0', '']) {
      const recusa = await app.pedir('/api/demandas/d1/spec', { method: 'POST', body: { spec } });
      assert.equal(recusa.status, 400, spec);
      assert.match(recusa.body.error, /dono\/repo#N/);
    }
    assert.equal(app.banco.demanda('d1').spec, null, 'a recusa não grava');
    await app.pedir('/api/demandas/d1/spec', { method: 'POST', body: { spec: 'gflexdev/painel-claude#99999' } });
    const sumida = await app.pedir('/api/demandas/d1/mapa');
    assert.deepEqual([sumida.status, sumida.body.error], [502, 'a issue gflexdev/painel-claude#99999 não existe; troque a Spec no ⋯ da Demanda']);
    await app.pedir('/api/demandas/d1/spec', { method: 'POST', body: { spec: 'gflexdev/nada#1' } });
    const semRepo = await app.pedir('/api/demandas/d1/mapa');
    assert.deepEqual([semRepo.status, semRepo.body.error], [502, 'o repositório de gflexdev/nada#1 não existe ou o gh do Mac não tem acesso a ele; confira a Spec no ⋯ da Demanda ou o acesso do gh']);
    await app.pedir('/api/demandas/d1/spec', { method: 'POST', body: { spec: 'gflexdev/torto#1' } });
    assert.equal((await app.pedir('/api/demandas/d1/mapa')).body.error, 'o gh do Mac respondeu algo que não é JSON');
    assert.equal((await app.pedir('/api/demandas/d1')).status, 200, 'a página segue de pé');
    assert.equal((await app.pedir('/api/demandas/nao-existe/mapa')).status, 404);
    assert.equal((await app.pedir('/api/demandas/d1/spec')).status, 405);
  } finally {
    await app.close();
  }
  const desligado = await montar({ launch: false });
  try {
    assert.equal((await desligado.pedir('/api/demandas/d1/spec', { method: 'POST', body: { spec: 'a/b#1' } })).status, 403, 'ligar pede o Abrir sessões');
    assert.equal((await desligado.pedir('/api/demandas/d1/mapa')).status, 200, 'ler o Mapa, não');
  } finally {
    await desligado.close();
  }
});

test('GET /api/projetos/<nome>: as Ações da Mesa do projeto (#127), a mais nova primeiro, com a raia, o estado, quem e quando', async () => {
  const app = await montar();
  try {
    const acao = (id, projeto, repositorio, pedidaEm, quem = 'mac') => app.banco.registrarAcao({
      id, projeto, repositorio, tipo: 'review', caixa: 'revisar', changes: [{ change: 1016, pr: 1015 }], titulo: `Review ${id}`, estado: 'registrada', quem, pedidaEm,
    }, 'pedida por você');
    acao('a1', 'Loja', '', 10);
    acao('a2', 'loja', 'loja-api', 20, 'celular');
    acao('a3', 'site', '', 30);
    app.banco.transitarAcao('a1', { estado: 'validada' }, { em: 15, de: 'registrada', para: 'validada', porQue: 'o Dev-flow confirmou' });
    const { body } = await app.pedir('/api/projetos/loja');
    assert.deepEqual(body.data.acoes, [
      { id: 'a2', raia: 'loja-api', titulo: 'Review a2', estado: 'registrada', quem: 'celular', pedidaEm: 20, encerradaEm: null },
      { id: 'a1', raia: 'Loja', titulo: 'Review a1', estado: 'validada', quem: 'mac', pedidaEm: 10, encerradaEm: 15 },
    ]);
  } finally {
    await app.close();
  }
});

test('registros: junta os nomes do projeto, os mais novos primeiro; um nome que falha vira aviso; todos falhando, { erro }', async () => {
  const app = await montar();
  try {
    const { status, body } = await app.pedir('/api/projetos/LOJA/registros');
    assert.equal(status, 200);
    assert.deepEqual(app.chamadas, [['Loja', 20], ['loja-velha', 20]], 'o nome das pastas é o do projeto: vai uma vez');
    assert.deepEqual(body.data.registros.map((r) => r.description), ['Fez loja-velha', 'Fez Loja']);
    assert.equal(body.data.aviso, undefined);
  } finally {
    await app.close();
  }
  const umFalha = await montar({ falhaNoNome: 'loja-velha' });
  try {
    const { body } = await umFalha.pedir('/api/projetos/loja/registros');
    assert.deepEqual([body.data.registros.map((r) => r.description), body.data.aviso], [['Fez Loja'], 'fora do ar']);
  } finally {
    await umFalha.close();
  }
  const soUmFalha = await montar({ falhaNoNome: 'loja-velha', semRegistros: true });
  try {
    const { body } = await soUmFalha.pedir('/api/projetos/loja/registros');
    assert.deepEqual(body.data, { registros: [], aviso: 'fora do ar' }, 'um nome falhou e os outros vieram vazios: não é { erro }');
  } finally {
    await soUmFalha.close();
  }
  for (const motivo of ['fora do ar', 'chave recusada', 'desligado']) {
    const falha = await montar({ logJob: motivo });
    try {
      const { status, body } = await falha.pedir('/api/projetos/loja/registros');
      assert.equal(status, 200);
      assert.deepEqual(body.data, { erro: motivo });
      assert.ok(!JSON.stringify(body).includes(CHAVE));
    } finally {
      await falha.close();
    }
  }
});

test('POST /api/projetos cria e relê o cadastro; recusas dão 400 com o motivo; sem Abrir sessões, 403', async () => {
  const desligado = await montar({ launch: false });
  try {
    assert.equal((await desligado.pedir('/api/projetos', { method: 'POST', body: { nome: 'x', pastas: { mac: '/u/dev/x' } } })).status, 403);
    assert.equal((await desligado.pedir('/api/projetos/site', { method: 'POST', body: { cliente: 'X' } })).status, 403);
    assert.equal((await desligado.pedir('/api/projetos/site/apagar', { method: 'POST' })).status, 403);
  } finally {
    await desligado.close();
  }
  const app = await montar();
  try {
    assert.equal((await app.pedir('/api/clientes', { method: 'POST', body: { nome: 'Hering' } })).status, 200);
    const corpo = { nome: 'jaguar-beta', cliente: 'Hering', pastas: { mac: '/u/dev/hering/jaguar-beta/' }, repositorios: [], apelidos: [] };
    const { status, body } = await app.pedir('/api/projetos', { method: 'POST', body: corpo });
    assert.equal(status, 200);
    assert.deepEqual(body.data.projeto.pastas, { mac: '/u/dev/hering/jaguar-beta' });
    assert.deepEqual(app.mudancas, ['cadastro']);
    assert.deepEqual((await app.pedir('/api/projetos')).body.data.grupos.map((g) => g.cliente), ['Gflex', 'Hering', null]);
    assert.deepEqual(await (async () => {
      const r = await app.pedir('/api/projetos', { method: 'POST', body: { ...corpo, nome: 'outro', cliente: 'Renner', pastas: { mac: '/u/dev/outro' } } });
      return [r.status, r.body.error];
    })(), [400, 'o Cliente "Renner" não está cadastrado; crie-o antes']);
    const recusa = async (extra) => {
      const resposta = await app.pedir('/api/projetos', { method: 'POST', body: { ...corpo, nome: 'outro', pastas: { mac: '/u/dev/outro' }, ...extra } });
      return [resposta.status, resposta.body.error];
    };
    assert.deepEqual(await recusa({ nome: 'LOJA' }), [400, 'já existe um projeto "LOJA"']);
    assert.deepEqual(await recusa({ apelidos: ['loja-velha'] }), [400, '"loja-velha" já é do projeto "Loja"']);
    assert.deepEqual(await recusa({ pastas: { mac: '/u/dev/Loja' } }), [400, 'a pasta /u/dev/Loja da mac já é do projeto "Loja"']);
    assert.deepEqual(await recusa({ pastas: { mac: "/u/dev/x'; rm -rf ~" } }), [400, 'a pasta da mac não é um caminho válido (absoluto, sem .. e sem caracteres especiais)']);
    assert.deepEqual(await recusa({ pastas: { 'vps-qa': '/home/qa/x' } }), [400, 'a máquina vps-qa não está nos Ajustes']);
    assert.deepEqual(await recusa({ nome: 'sem-projeto' }), [400, '"sem-projeto" é reservado; escolha outro nome']);
    assert.equal((await app.pedir('/api/projetos', { method: 'POST', body: [] })).status, 400);
    assert.equal(app.mudancas.length, 1, 'recusa não relê o cadastro');
  } finally {
    await app.close();
  }
});

test('POST /api/projetos/<nome> edita só o que vem; renomear leva as demandas e a página muda de nome', async () => {
  const app = await montar();
  try {
    await app.pedir('/api/clientes', { method: 'POST', body: { nome: 'OAB-RJ' } });
    // A grafia que vale é a do Cliente cadastrado.
    const cliente = await app.pedir('/api/projetos/SITE', { method: 'POST', body: { cliente: 'oab-rj' } });
    assert.equal(cliente.status, 200);
    assert.deepEqual(cliente.body.data.projeto, {
      nome: 'site', cliente: 'OAB-RJ', escondido: false, criadoEm: 1, mudadoEm: 100, pastas: { mac: '/u/dev/site' }, repositorios: [], apelidos: [],
    });
    assert.equal((await app.pedir('/api/projetos/site', { method: 'POST', body: { escondido: true } })).body.data.projeto.escondido, true);
    assert.equal((await app.pedir('/api/projetos/site', { method: 'POST', body: { cliente: 'x'.repeat(61) } })).status, 400);
    assert.equal((await app.pedir('/api/projetos/nao-existe', { method: 'POST', body: { escondido: true } })).status, 404);
    const renomear = await app.pedir('/api/projetos/loja', { method: 'POST', body: { nome: 'mercado' } });
    assert.equal(renomear.body.data.projeto.nome, 'mercado');
    assert.deepEqual(['d1', 'd3'].map((id) => app.banco.demanda(id).projeto), ['mercado', 'mercado']);
    assert.equal((await app.pedir('/api/projetos/loja')).status, 404);
    assert.deepEqual((await app.pedir('/api/projetos/mercado')).body.data.demandas.abertas.map((d) => d.id), ['d1']);
  } finally {
    await app.close();
  }
});

test('POST /api/projetos/<nome>/apagar: o projeto sai, as demandas guardam o nome e voltam com ele', async () => {
  const app = await montar();
  try {
    assert.deepEqual((await app.pedir('/api/projetos/LOJA/apagar', { method: 'POST' })).body.data, { apagado: 'Loja' });
    assert.equal((await app.pedir('/api/projetos/loja')).status, 404);
    assert.equal(app.banco.demanda('d1').projeto, 'Loja');
    assert.equal((await app.pedir('/api/projetos/loja/apagar')).status, 404);
    await app.pedir('/api/projetos', { method: 'POST', body: { nome: 'loja', pastas: { mac: '/u/dev/Loja' } } });
    assert.deepEqual((await app.pedir('/api/projetos/loja')).body.data.demandas.abertas.map((d) => d.id), ['d1']);
  } finally {
    await app.close();
  }
});

test('GET /api/projetos/sem-projeto: só o token basta; o log-job fora vira aviso e ficam as pastas', async () => {
  const app = await montar({ launch: false });
  try {
    const { status, body } = await app.pedir('/api/projetos/sem-projeto');
    assert.equal(status, 200);
    assert.deepEqual(body.data, {
      linhas: [{
        nome: 'jaguar-beta', cliente: 'Hering', clienteCadastrado: null, pastas: [{ maquina: 'mac', caminho: '/u/dev/hering/jaguar-beta' }], ultimaAtividade: 90,
      }],
      total: 1,
      aviso: null,
    });
    assert.equal((await app.pedir('/api/projetos/sem-projeto', { method: 'POST', body: {} })).status, 403);
  } finally {
    await app.close();
  }
  const fora = await montar({ logJob: 'fora do ar' });
  try {
    const { body } = await fora.pedir('/api/projetos/SEM-PROJETO', { query: '?todos=1' });
    assert.deepEqual([body.data.linhas.map((l) => [l.nome, l.cliente]), body.data.aviso], [[['jaguar-beta', null]], 'fora do ar']);
  } finally {
    await fora.close();
  }
});

test('ligar a uma demanda existente do mesmo projeto: grava a ligação com o nome da sessão e avisa o store; desligar desfaz', async () => {
  const app = await montar();
  try {
    const { status, body } = await app.pedir('/api/ligacoes/vps', { method: 'POST', body: { demandaId: 'd1' } });
    assert.equal(status, 200);
    assert.equal(body.data.demandaId, 'd1');
    assert.deepEqual(app.banco.ligacaoDe('vps'), { sessaoId: 'vps', demandaId: 'd1', maquina: 'vps-dev', titulo: 'confere a trava', ligadaEm: 100 });
    assert.deepEqual(app.avisos, ['notify']);
    const deNovo = await app.pedir('/api/ligacoes/vps', { method: 'POST', body: { demandaId: 'd1' } });
    assert.equal(deNovo.status, 409);
    assert.match(deNovo.body.error, /desligue/);
    assert.deepEqual((await app.pedir('/api/ligacoes/vps/desligar', { method: 'POST' })).body.data, { changed: true });
    assert.equal(app.banco.ligacaoDe('vps'), null);
    assert.deepEqual((await app.pedir('/api/ligacoes/vps/desligar', { method: 'POST' })).body.data, { changed: false });
  } finally {
    await app.close();
  }
});

test('ligar com "Nova demanda": cria a demanda do projeto e da pasta da sessão, sem sessão do motor, e liga', async () => {
  const app = await montar();
  try {
    const { status, body } = await app.pedir('/api/ligacoes/app', { method: 'POST', body: { nova: { titulo: '' } } });
    assert.equal(status, 200);
    const demanda = app.banco.demanda(body.data.demandaId);
    assert.deepEqual([demanda.titulo, demanda.projeto, demanda.pasta], ['ajusta o relatório', 'Loja', '/u/dev/loja']);
    assert.equal(app.banco.ligacaoDe('app').demandaId, demanda.id);
    assert.deepEqual(app.banco.sessoesDaDemanda(demanda.id), []);
    const semProjeto = await app.pedir('/api/ligacoes/solta', { method: 'POST', body: { nova: { titulo: 'x' } } });
    assert.deepEqual([semProjeto.status, semProjeto.body.error], [409, 'cadastre o projeto desta pasta antes']);
  } finally {
    await app.close();
  }
});

test('ligar é recusado com o motivo: Ajuste desligado, sessão do motor, demanda concluída, de outro projeto, inexistente', async () => {
  const desligado = await montar({ launch: false });
  try {
    assert.equal((await desligado.pedir('/api/ligacoes/app', { method: 'POST', body: { demandaId: 'd1' } })).status, 403);
    assert.equal((await desligado.pedir('/api/ligacoes/app/desligar', { method: 'POST' })).status, 403);
  } finally {
    await desligado.close();
  }
  const app = await montar();
  try {
    const recusa = async (sessao, body) => {
      const { status, body: resposta } = await app.pedir(`/api/ligacoes/${sessao}`, { method: 'POST', body });
      return [status, resposta.error];
    };
    assert.deepEqual(await recusa('m1', { demandaId: 'd1' }), [409, 'sessões abertas pelo painel já são da demanda delas']);
    assert.deepEqual(await recusa('app', { demandaId: 'd3' }), [409, 'a demanda já foi concluída']);
    assert.deepEqual(await recusa('app', { demandaId: 'd2' }), [409, 'a demanda é de outro projeto']);
    assert.deepEqual(await recusa('app', { demandaId: 'nao-existe' }), [404, 'demanda não encontrada']);
    app.banco.criarDemanda({ id: 'dn', titulo: 'De null', pasta: '/u/dev/null', projeto: 'null', criadaEm: 40 });
    assert.deepEqual(await recusa('solta', { demandaId: 'dn' }), [409, 'a demanda é de outro projeto'], 'sessão sem projeto não vira "null"');
    assert.deepEqual(await recusa('nao-existe', { demandaId: 'd1' }), [404, 'sessão não encontrada']);
    assert.deepEqual(await recusa('fim', { demandaId: 'd1' }), [404, 'sessão não encontrada']);
    assert.equal((await recusa('app', {}))[0], 400);
    assert.equal((await app.pedir('/api/ligacoes/app', { method: 'POST', body: [] })).status, 400);
    assert.equal(app.banco.ligacaoDe('app'), null);
  } finally {
    await app.close();
  }
});

test('Clientes: criar e listar com a conta de projetos; repetido (sem diferença de maiúsculas) e vazio dão 400; sem Abrir sessões, 403', async () => {
  const desligado = await montar({ launch: false });
  try {
    assert.equal((await desligado.pedir('/api/clientes', { method: 'POST', body: { nome: 'Hering' } })).status, 403);
    assert.equal((await desligado.pedir('/api/clientes/gflex', { method: 'POST', body: { nome: 'G' } })).status, 403);
    assert.equal((await desligado.pedir('/api/clientes/gflex/apagar', { method: 'POST' })).status, 403);
    assert.deepEqual((await desligado.pedir('/api/clientes')).body.data.clientes, [{ nome: 'Gflex', projetos: 1 }]);
  } finally {
    await desligado.close();
  }
  const app = await montar();
  try {
    const criado = await app.pedir('/api/clientes', { method: 'POST', body: { nome: '  Reserva   Aquático ' } });
    assert.deepEqual([criado.status, criado.body.data.cliente.nome], [200, 'Reserva Aquático']);
    assert.deepEqual((await app.pedir('/api/clientes')).body.data.clientes, [{ nome: 'Gflex', projetos: 1 }, { nome: 'Reserva Aquático', projetos: 0 }]);
    const recusa = async (nome) => {
      const r = await app.pedir('/api/clientes', { method: 'POST', body: { nome } });
      return [r.status, r.body.error];
    };
    assert.deepEqual(await recusa('GFLEX'), [400, 'já existe o Cliente "Gflex"']);
    assert.deepEqual(await recusa('  '), [400, 'dê um nome ao Cliente']);
    assert.deepEqual(await recusa('x'.repeat(61)), [400, 'o nome passa de 60 caracteres']);
    assert.equal((await app.pedir('/api/clientes', { method: 'POST', body: [] })).status, 400);
    // O Cliente sem projeto aparece na lista, com o grupo vazio, antes do "sem cliente".
    assert.deepEqual((await app.pedir('/api/projetos')).body.data.grupos.map((g) => [g.cliente, g.projetos.length]), [['Gflex', 1], ['Reserva Aquático', 0], [null, 1]]);
  } finally {
    await app.close();
  }
});

test('Clientes: a página traz os projetos do Cliente; renomear leva os projetos e relê o cadastro', async () => {
  const app = await montar();
  try {
    assert.equal((await app.pedir('/api/clientes/nao-existe')).status, 404);
    assert.equal((await app.pedir('/api/clientes/%E0%A4%A')).status, 400);
    const pagina = (await app.pedir('/api/clientes/GFLEX')).body.data;
    assert.deepEqual(pagina.cliente, { nome: 'Gflex', criadoEm: 1, mudadoEm: 1 });
    assert.deepEqual(pagina.projetos.map((p) => [p.nome, p.demandasAbertas, p.rodando]), [['Loja', 1, 2]]);
    const renomear = await app.pedir('/api/clientes/gflex', { method: 'POST', body: { nome: 'GFLEX Dev' } });
    assert.deepEqual([renomear.status, renomear.body.data.cliente.nome], [200, 'GFLEX Dev']);
    assert.deepEqual(app.mudancas, ['cadastro']);
    assert.equal((await app.pedir('/api/projetos/loja')).body.data.projeto.cliente, 'GFLEX Dev');
    assert.equal((await app.pedir('/api/clientes/gflex')).status, 404);
    // Trocar só a grafia não esbarra nele mesmo.
    assert.equal((await app.pedir('/api/clientes/gflex%20dev', { method: 'POST', body: { nome: 'gflex dev' } })).status, 200);
    await app.pedir('/api/clientes', { method: 'POST', body: { nome: 'Hering' } });
    assert.equal((await app.pedir('/api/clientes/hering', { method: 'POST', body: { nome: 'GFLEX DEV' } })).body.error, 'já existe o Cliente "gflex dev"');
  } finally {
    await app.close();
  }
});

test('Clientes: apagar o que tem projetos é recusado com o motivo; o sem projetos sai', async () => {
  const app = await montar();
  try {
    const recusa = await app.pedir('/api/clientes/gflex/apagar', { method: 'POST' });
    assert.deepEqual([recusa.status, recusa.body.error], [409, 'o Cliente "Gflex" ainda tem projetos (Loja): troque o Cliente deles antes de apagar']);
    assert.equal(app.banco.cliente('Gflex').nome, 'Gflex');
    await app.pedir('/api/projetos/loja', { method: 'POST', body: { cliente: null } });
    assert.deepEqual((await app.pedir('/api/clientes/GFLEX/apagar', { method: 'POST' })).body.data, { apagado: 'Gflex' });
    assert.equal((await app.pedir('/api/clientes/gflex/apagar', { method: 'POST' })).status, 404);
    assert.deepEqual((await app.pedir('/api/clientes')).body.data.clientes, []);
  } finally {
    await app.close();
  }
});

test('Sem projeto: a linha diz o Cliente cadastrado do nome do log-job (sem diferença de maiúsculas), ou null', async () => {
  const app = await montar();
  try {
    const linha = async () => (await app.pedir('/api/projetos/sem-projeto')).body.data.linhas[0];
    assert.deepEqual([(await linha()).cliente, (await linha()).clienteCadastrado], ['Hering', null]);
    await app.pedir('/api/clientes', { method: 'POST', body: { nome: 'HERING' } });
    assert.deepEqual([(await linha()).cliente, (await linha()).clienteCadastrado], ['Hering', 'HERING']);
  } finally {
    await app.close();
  }
});

// ---------- Ficha do cliente (#234) ----------

const salvarBloco = (app, cliente, corpo) => app.pedir(`/api/clientes/${cliente}/ficha`, { method: 'POST', body: corpo });
const resumoDosBlocos = (ficha) => ficha.blocos.map((b) => [b.chave, b.titulo, b.estado]);

test('Ficha do cliente: a página traz os cinco Blocos fixos na ordem, todos ainda não escritos, e o teto', async () => {
  const app = await montar();
  try {
    const { ficha } = (await app.pedir('/api/clientes/gflex')).body.data;
    assert.deepEqual(resumoDosBlocos(ficha), [
      ['quem-e', 'Quem é', 'vazio'], ['pessoas', 'Pessoas', 'vazio'], ['rede', 'Rede e acesso', 'vazio'],
      ['bancos', 'Bancos', 'vazio'], ['regras', 'Regras do cliente', 'vazio'],
    ]);
    assert.deepEqual([ficha.caracteres, ficha.teto], [0, 3000]);
  } finally {
    await app.close();
  }
});

test('Ficha do cliente: cada Bloco fixo se salva sozinho; "nada específico" é diferente de vazio; sem Abrir sessões, 403', async () => {
  const desligado = await montar({ launch: false });
  try {
    assert.equal((await salvarBloco(desligado, 'gflex', { chave: 'pessoas', texto: 'Eu' })).status, 403);
  } finally {
    await desligado.close();
  }
  const app = await montar();
  try {
    const salvo = await salvarBloco(app, 'GFLEX', { chave: 'quem-e', texto: '  A própria GFLEX.\r\nSistemas internos.  ' });
    assert.equal(salvo.status, 200);
    assert.deepEqual(salvo.body.data.ficha.blocos[0], {
      chave: 'quem-e', titulo: 'Quem é', texto: 'A própria GFLEX.\nSistemas internos.', nada: false, fixo: true, estado: 'escrito', caracteres: 35,
    });
    await salvarBloco(app, 'gflex', { chave: 'regras', texto: 'sobra', nada: true });
    const { ficha } = (await app.pedir('/api/clientes/gflex')).body.data;
    assert.deepEqual(resumoDosBlocos(ficha).map(([chave, , estado]) => [chave, estado]), [
      ['quem-e', 'escrito'], ['pessoas', 'vazio'], ['rede', 'vazio'], ['bancos', 'vazio'], ['regras', 'nada'],
    ]);
    // "Nada específico" não guarda texto; apagar o texto volta o Bloco a vazio.
    assert.equal(ficha.blocos[4].texto, '');
    assert.equal(ficha.caracteres, 35);
    await salvarBloco(app, 'gflex', { chave: 'quem-e', texto: '   ' });
    assert.equal((await app.pedir('/api/clientes/gflex')).body.data.ficha.blocos[0].estado, 'vazio');
    // A Ficha vai junto quando o Cliente muda de nome.
    await app.pedir('/api/clientes/gflex', { method: 'POST', body: { nome: 'GFLEX Dev' } });
    assert.equal((await app.pedir('/api/clientes/gflex%20dev')).body.data.ficha.blocos[4].estado, 'nada');
  } finally {
    await app.close();
  }
});

test('Ficha do cliente: Blocos a mais entram depois dos fixos, com o título dado, e podem ser renomeados e tirados', async () => {
  const app = await montar();
  try {
    const recusa = async (corpo, rota = 'ficha') => {
      const r = await app.pedir(`/api/clientes/gflex/${rota}`, { method: 'POST', body: corpo });
      return [r.status, r.body.error];
    };
    const novo = await salvarBloco(app, 'gflex', { titulo: ' Janela de publicação ', texto: 'Terça a quinta, até as 16 h.' });
    assert.equal(novo.status, 200);
    await salvarBloco(app, 'gflex', { titulo: 'Contratos', texto: 'Mensal.' });
    let { blocos } = (await app.pedir('/api/clientes/gflex')).body.data.ficha;
    assert.deepEqual(blocos.slice(5).map((b) => [b.chave, b.titulo, b.fixo, b.estado, b.caracteres]), [
      ['mais-1', 'Janela de publicação', false, 'escrito', 48], ['mais-2', 'Contratos', false, 'escrito', 16],
    ]);
    assert.equal(blocos.length, 7);
    // Renomear e trocar o texto.
    await salvarBloco(app, 'gflex', { chave: 'mais-1', titulo: 'Publicação', texto: 'Só terça.' });
    ({ blocos } = (await app.pedir('/api/clientes/gflex')).body.data.ficha);
    assert.deepEqual([blocos[5].titulo, blocos[5].texto], ['Publicação', 'Só terça.']);
    // O Bloco a mais precisa de título único e de texto; os fixos não saem.
    assert.deepEqual(await recusa({ titulo: '  ', texto: 'x' }), [400, 'dê um título ao Bloco a mais']);
    assert.deepEqual(await recusa({ titulo: 'pessoas', texto: 'x' }), [400, 'já existe o Bloco "Pessoas"']);
    assert.deepEqual(await recusa({ chave: 'mais-2', titulo: 'PUBLICAÇÃO', texto: 'x' }), [400, 'já existe o Bloco "Publicação"']);
    assert.deepEqual(await recusa({ titulo: 'x'.repeat(61), texto: 'x' }), [400, 'o título passa de 60 caracteres']);
    assert.deepEqual(await recusa({ titulo: 'Vazio', texto: ' ' }), [400, 'escreva o texto do Bloco a mais; o que não serve, tire']);
    assert.deepEqual(await recusa({ titulo: 'Nada', nada: true }), [400, 'escreva o texto do Bloco a mais; o que não serve, tire']);
    assert.deepEqual(await recusa({ chave: 'mais-9', texto: 'x' }), [400, 'Bloco desconhecido']);
    assert.deepEqual(await recusa({ chave: 'pessoas' }, 'ficha/tirar'), [400, 'só um Bloco a mais pode ser tirado']);
    assert.deepEqual(await recusa({ chave: 'mais-9' }, 'ficha/tirar'), [400, 'Bloco desconhecido']);
    // Tirar: o outro fica, e o Bloco novo não reusa a chave de um que ainda existe.
    const tirado = await app.pedir('/api/clientes/gflex/ficha/tirar', { method: 'POST', body: { chave: 'mais-1' } });
    assert.deepEqual(tirado.body.data.ficha.blocos.slice(5).map((b) => b.chave), ['mais-2']);
    await salvarBloco(app, 'gflex', { titulo: 'Outro', texto: 'y' });
    assert.deepEqual((await app.pedir('/api/clientes/gflex')).body.data.ficha.blocos.slice(5).map((b) => b.chave), ['mais-2', 'mais-3']);
  } finally {
    await app.close();
  }
});

test('Ficha do cliente: os Bancos guardam só nomes do catálogo db, sem senha nem URL de conexão', async () => {
  const app = await montar();
  try {
    const recusa = async (corpo) => {
      const r = await salvarBloco(app, 'gflex', corpo);
      return [r.status, r.body.error];
    };
    const salvo = await salvarBloco(app, 'gflex', { chave: 'bancos', bancos: [' oab-mysql-hml ', 'oab-mysql-prod', 'oab-mysql-hml'], texto: '' });
    assert.deepEqual(salvo.body.data.ficha.blocos[3], {
      chave: 'bancos', titulo: 'Bancos', texto: '', nada: false, bancos: ['oab-mysql-hml', 'oab-mysql-prod'], fixo: true, estado: 'escrito', caracteres: 27,
    });
    const nomeRuim = (nome) => [400, `"${nome}" não é um nome do catálogo db: só o nome (db ls), sem senha nem URL de conexão`];
    assert.deepEqual(await recusa({ chave: 'bancos', bancos: ['mysql://root:segredo@10.0.0.1/oab'] }), nomeRuim('mysql://root:segredo@10.0.0.1/oab'));
    assert.deepEqual(await recusa({ chave: 'bancos', bancos: ['oab senha=123'] }), nomeRuim('oab senha=123'));
    assert.deepEqual(await recusa({ chave: 'bancos', bancos: ['host:5432'] }), nomeRuim('host:5432'));
    assert.deepEqual(await recusa({ chave: 'bancos', bancos: [''] }), [400, 'há nomes de banco vazios']);
    assert.deepEqual(await recusa({ chave: 'bancos', bancos: 'oab-mysql-hml' }), [400, 'os bancos devem vir numa lista']);
    assert.deepEqual(await recusa({ chave: 'pessoas', bancos: ['oab-mysql-hml'] }), [400, 'só o Bloco Bancos guarda nomes do catálogo db']);
    // "Nada específico" tira os nomes também.
    await salvarBloco(app, 'gflex', { chave: 'bancos', nada: true, bancos: ['oab-mysql-hml'] });
    const { blocos } = (await app.pedir('/api/clientes/gflex')).body.data.ficha;
    assert.deepEqual([blocos[3].estado, blocos[3].bancos], ['nada', []]);
  } finally {
    await app.close();
  }
});

test('Ficha do cliente: a Rede e acesso guarda uma das redes dos Ajustes (ou internet), que vale para a lista do Cliente', async () => {
  const app = await montar();
  try {
    const recusa = async (corpo) => {
      const r = await salvarBloco(app, 'gflex', corpo);
      return [r.status, r.body.error];
    };
    assert.deepEqual((await app.pedir('/api/clientes/gflex')).body.data.redes, ['oab-vpn', 'onebeat-vpn'], 'as redes que o Bloco oferece');
    const salvo = await salvarBloco(app, 'gflex', { chave: 'rede', rede: 'oab-vpn', texto: '' });
    assert.deepEqual(salvo.body.data.ficha.blocos[2], {
      chave: 'rede', titulo: 'Rede e acesso', texto: '', nada: false, rede: 'oab-vpn', fixo: true, estado: 'escrito', caracteres: 7,
    });
    const grupoDa = async () => (await app.pedir('/api/projetos')).body.data.grupos.find((g) => g.cliente === 'Gflex');
    assert.equal((await grupoDa()).rede, 'oab-vpn');
    assert.deepEqual(await recusa({ chave: 'rede', rede: 'vpn-x' }), [400, '"vpn-x" não é uma rede dos Ajustes: escolha uma delas ou internet']);
    assert.deepEqual(await recusa({ chave: 'pessoas', rede: 'oab-vpn' }), [400, 'só o Bloco Rede e acesso guarda a rede']);
    // Internet é a rede de quem não escolheu: não se guarda, e o Bloco só fica escrito com texto.
    const internet = await salvarBloco(app, 'gflex', { chave: 'rede', rede: 'internet', texto: '' });
    assert.deepEqual([internet.body.data.ficha.blocos[2].rede, internet.body.data.ficha.blocos[2].estado], [null, 'vazio']);
    assert.equal((await grupoDa()).rede, 'internet');
    await salvarBloco(app, 'gflex', { chave: 'rede', rede: 'onebeat-vpn', nada: true });
    const { blocos } = (await app.pedir('/api/clientes/gflex')).body.data.ficha;
    assert.deepEqual([blocos[2].estado, blocos[2].rede], ['nada', null], '"nada específico" tira a rede também');
  } finally {
    await app.close();
  }
});

test('Ficha do cliente: passar do teto de 3.000 caracteres é recusado com quanto ainda cabe; encurtar sempre salva', async () => {
  const app = await montar();
  try {
    await salvarBloco(app, 'gflex', { chave: 'quem-e', texto: 'q'.repeat(2000) });
    await salvarBloco(app, 'gflex', { titulo: 'Extra', texto: 'e'.repeat(495) }); // 5 do título + 495
    const passou = await salvarBloco(app, 'gflex', { chave: 'pessoas', texto: 'p'.repeat(640) });
    assert.deepEqual([passou.status, passou.body.error], [400, 'a Ficha passa do teto de 3.000 caracteres em 140; neste Bloco cabem 500']);
    // Trocar o texto de um Bloco conta só o novo: o mesmo Bloco, mais longo, também esbarra com a conta dele.
    const longo = await salvarBloco(app, 'gflex', { chave: 'quem-e', texto: 'q'.repeat(2600) });
    assert.equal(longo.body.error, 'a Ficha passa do teto de 3.000 caracteres em 100; neste Bloco cabem 2.500');
    assert.equal((await salvarBloco(app, 'gflex', { chave: 'pessoas', texto: 'p'.repeat(500) })).status, 200);
    const { ficha } = (await app.pedir('/api/clientes/gflex')).body.data;
    assert.deepEqual([ficha.caracteres, ficha.blocos[1].caracteres], [3000, 500]);
    assert.equal((await salvarBloco(app, 'gflex', { chave: 'quem-e', texto: 'curto' })).body.data.ficha.caracteres, 1005);
  } finally {
    await app.close();
  }
});

test('Ficha do cliente: a lista diz em cada grupo quantos Blocos fixos já foram pensados (escritos ou "nada específico")', async () => {
  const app = await montar();
  try {
    const fichas = async () => (await app.pedir('/api/projetos')).body.data.grupos.map((g) => [g.cliente, g.fichaPensados]);
    assert.deepEqual(await fichas(), [['Gflex', 0], [null, undefined]]);
    await salvarBloco(app, 'gflex', { chave: 'quem-e', texto: 'A GFLEX.' });
    await salvarBloco(app, 'gflex', { chave: 'regras', nada: true });
    await salvarBloco(app, 'gflex', { titulo: 'Extra', texto: 'não conta' });
    assert.deepEqual(await fichas(), [['Gflex', 2], [null, undefined]]);
  } finally {
    await app.close();
  }
});

// ---------- Ficha do projeto (#236) ----------

const salvarNoProjeto = (app, projeto, corpo, rota = 'ficha') => app.pedir(`/api/projetos/${projeto}/${rota}`, { method: 'POST', body: corpo });
const repositoriosDaLoja = (app) => app.pedir('/api/projetos/loja', { method: 'POST', body: { repositorios: ['loja-api', 'Loja-Web'] } });

test('Ficha do projeto: a página traz os seis Blocos fixos, cada repositório cadastrado no Bloco Repositórios e a Ficha do cliente', async () => {
  const app = await montar();
  try {
    await repositoriosDaLoja(app);
    await salvarBloco(app, 'gflex', { chave: 'quem-e', texto: 'A GFLEX.' });
    const { ficha, fichaDoCliente } = (await app.pedir('/api/projetos/loja')).body.data;
    assert.deepEqual(resumoDosBlocos(ficha), [
      ['o-que-e', 'O que é', 'vazio'], ['repositorios', 'Repositórios', 'vazio'], ['ambientes', 'Ambientes', 'vazio'],
      ['dependencias', 'Dependências', 'vazio'], ['como-trabalhamos', 'Como trabalhamos aqui', 'vazio'], ['atencao', 'Pontos de atenção', 'vazio'],
    ]);
    assert.deepEqual(ficha.blocos[1].repositorios, [{ nome: 'loja-api', papel: '', stack: '' }, { nome: 'Loja-Web', papel: '', stack: '' }]);
    assert.deepEqual(ficha.blocos[2].ambientes, []);
    assert.deepEqual([ficha.caracteres, ficha.teto], [0, 3000]);
    assert.deepEqual(fichaDoCliente.blocos.map((b) => b.estado), ['escrito', 'vazio', 'vazio', 'vazio', 'vazio']);
    // Projeto sem Cliente: sem Ficha do cliente.
    assert.equal((await app.pedir('/api/projetos/site')).body.data.fichaDoCliente, null);
  } finally {
    await app.close();
  }
});

test('Ficha do projeto: sem pasta no Mac do painel a página avisa, e o projeto grava assim mesmo', async () => {
  const app = await montar();
  try {
    assert.equal((await app.pedir('/api/projetos/loja')).body.data.semPastaNoMac, false);
    const salvo = await app.pedir('/api/projetos/loja', { method: 'POST', body: { pastas: { 'vps-dev': '/home/dev/projects/loja' } } });
    assert.equal(salvo.status, 200);
    const pagina = (await app.pedir('/api/projetos/loja')).body.data;
    assert.equal(pagina.semPastaNoMac, true);
    assert.deepEqual(pagina.pastas, [{ maquina: 'vps-dev', caminho: '/home/dev/projects/loja' }]);
    const criado = await app.pedir('/api/projetos', { method: 'POST', body: { nome: 'Fora', pastas: { 'vps-dev': '/home/dev/fora' } } });
    assert.equal(criado.status, 200);
    assert.equal((await app.pedir('/api/projetos/fora')).body.data.semPastaNoMac, true);
  } finally {
    await app.close();
  }
});

test('Ficha do projeto: cada Bloco se salva sozinho, com as regras da Ficha do cliente; sem Abrir sessões, 403; vai junto ao renomear', async () => {
  const desligado = await montar({ launch: false });
  try {
    assert.equal((await salvarNoProjeto(desligado, 'loja', { chave: 'o-que-e', texto: 'x' })).status, 403);
  } finally {
    await desligado.close();
  }
  const app = await montar();
  try {
    const salvo = await salvarNoProjeto(app, 'LOJA', { chave: 'o-que-e', texto: ' A loja virtual. ' });
    assert.equal(salvo.status, 200);
    assert.deepEqual(salvo.body.data.ficha.blocos[0], {
      chave: 'o-que-e', titulo: 'O que é', texto: 'A loja virtual.', nada: false, fixo: true, estado: 'escrito', caracteres: 15,
    });
    await salvarNoProjeto(app, 'loja', { chave: 'atencao', nada: true });
    await salvarNoProjeto(app, 'loja', { titulo: 'Contratos', texto: 'Mensal.' });
    const recusa = async (corpo, rota) => {
      const r = await salvarNoProjeto(app, 'loja', corpo, rota);
      return [r.status, r.body.error];
    };
    assert.deepEqual(await recusa({ chave: 'quem-e', texto: 'x' }), [400, 'Bloco desconhecido']);
    assert.deepEqual(await recusa({ chave: 'o-que-e', bancos: ['oab-mysql-hml'] }), [400, 'só o Bloco Bancos guarda nomes do catálogo db']);
    assert.deepEqual(await recusa({ chave: 'atencao' }, 'ficha/tirar'), [400, 'só um Bloco a mais pode ser tirado']);
    assert.equal((await salvarNoProjeto(app, 'loja', { chave: 'mais-1' }, 'ficha/tirar')).status, 200);
    await app.pedir('/api/projetos/loja', { method: 'POST', body: { nome: 'Loja Nova' } });
    const { ficha } = (await app.pedir('/api/projetos/loja%20nova')).body.data;
    assert.deepEqual(ficha.blocos.map((b) => b.estado), ['escrito', 'vazio', 'vazio', 'vazio', 'vazio', 'nada']);
    // A Ficha do cliente não muda com a do projeto.
    assert.equal((await app.pedir('/api/clientes/gflex')).body.data.ficha.caracteres, 0);
  } finally {
    await app.close();
  }
});

test('Ficha do projeto: o Bloco Repositórios dá papel e stack numa linha a cada repositório cadastrado, e só a eles', async () => {
  const app = await montar();
  try {
    await repositoriosDaLoja(app);
    const recusa = async (corpo) => {
      const r = await salvarNoProjeto(app, 'loja', corpo);
      return [r.status, r.body.error];
    };
    const salvo = await salvarNoProjeto(app, 'loja', {
      chave: 'repositorios',
      texto: 'O loja-api é do time do cliente.',
      repositorios: [{ nome: 'LOJA-API', papel: ' backend ', stack: 'Node  20,\nFastify' }, { nome: 'loja-web', papel: '', stack: '' }],
    });
    assert.equal(salvo.status, 200);
    assert.deepEqual(salvo.body.data.ficha.blocos[1], {
      chave: 'repositorios', titulo: 'Repositórios', texto: 'O loja-api é do time do cliente.', nada: false, fixo: true, estado: 'escrito',
      repositorios: [{ nome: 'loja-api', papel: 'backend', stack: 'Node 20, Fastify' }, { nome: 'Loja-Web', papel: '', stack: '' }],
      caracteres: 32 + 7 + 16,
    });
    // Só o papel de um repositório já escreve o Bloco.
    await salvarNoProjeto(app, 'loja', { chave: 'repositorios', repositorios: [{ nome: 'loja-web', papel: 'frontend', stack: '' }] });
    let bloco = (await app.pedir('/api/projetos/loja')).body.data.ficha.blocos[1];
    assert.deepEqual([bloco.estado, bloco.repositorios.map((r) => r.papel)], ['escrito', ['', 'frontend']]);
    assert.deepEqual(await recusa({ chave: 'repositorios', repositorios: [{ nome: 'outro', papel: 'x' }] }), [400, 'o repositório "outro" não está cadastrado no projeto']);
    assert.deepEqual(await recusa({ chave: 'repositorios', repositorios: [{ nome: 'loja-api', papel: 'x' }, { nome: 'Loja-Api', papel: 'y' }] }), [400, 'o repositório "Loja-Api" aparece duas vezes: deixe uma linha só para ele']);
    assert.deepEqual(await recusa({ chave: 'repositorios', repositorios: [{ nome: 'loja-api', papel: 'x'.repeat(81) }] }), [400, 'o papel do loja-api passa de 80 caracteres']);
    assert.deepEqual(await recusa({ chave: 'repositorios', repositorios: 'loja-api' }), [400, 'os repositórios devem vir numa lista']);
    assert.deepEqual(await recusa({ chave: 'o-que-e', repositorios: [] }), [400, 'só o Bloco Repositórios guarda papel e stack']);
    // O repositório que sai do cadastro sai do Bloco; o que entra aparece para receber papel e stack.
    await app.pedir('/api/projetos/loja', { method: 'POST', body: { repositorios: ['loja-api', 'loja-admin'] } });
    bloco = (await app.pedir('/api/projetos/loja')).body.data.ficha.blocos[1];
    assert.deepEqual([bloco.estado, bloco.repositorios], ['vazio', [{ nome: 'loja-admin', papel: '', stack: '' }, { nome: 'loja-api', papel: '', stack: '' }]]);
  } finally {
    await app.close();
  }
});

test('Ficha do projeto: os Ambientes guardam nome e URL e recusam URL inválida', async () => {
  const app = await montar();
  try {
    const recusa = async (corpo) => {
      const r = await salvarNoProjeto(app, 'loja', corpo);
      return [r.status, r.body.error];
    };
    const salvo = await salvarNoProjeto(app, 'loja', {
      chave: 'ambientes', texto: '', ambientes: [{ nome: ' HML ', url: ' https://loja-hml.exemplo ' }, { nome: 'Produção', url: 'https://loja.exemplo/app' }],
    });
    assert.equal(salvo.status, 200);
    assert.deepEqual(salvo.body.data.ficha.blocos[2], {
      chave: 'ambientes', titulo: 'Ambientes', texto: '', nada: false, fixo: true, estado: 'escrito',
      ambientes: [{ nome: 'HML', url: 'https://loja-hml.exemplo' }, { nome: 'Produção', url: 'https://loja.exemplo/app' }],
      caracteres: 3 + 24 + 8 + 24,
    });
    const urlRuim = (url) => [400, `a URL do ambiente "HML" não vale: escreva o endereço inteiro, com https:// (${url})`];
    assert.deepEqual(await recusa({ chave: 'ambientes', ambientes: [{ nome: 'HML', url: 'loja-hml.exemplo' }] }), urlRuim('loja-hml.exemplo'));
    assert.deepEqual(await recusa({ chave: 'ambientes', ambientes: [{ nome: 'HML', url: 'ftp://loja.exemplo' }] }), urlRuim('ftp://loja.exemplo'));
    assert.deepEqual(await recusa({ chave: 'ambientes', ambientes: [{ nome: 'HML', url: 'javascript:alert(1)' }] }), urlRuim('javascript:alert(1)'));
    assert.deepEqual(await recusa({ chave: 'ambientes', ambientes: [{ nome: 'HML', url: '' }] }), [400, 'dê a URL do ambiente "HML"']);
    assert.deepEqual(await recusa({ chave: 'ambientes', ambientes: [{ nome: ' ', url: 'https://x.exemplo' }] }), [400, 'dê um nome a cada ambiente']);
    assert.deepEqual(await recusa({ chave: 'ambientes', ambientes: [{ nome: 'n'.repeat(81), url: 'https://x.exemplo' }] }), [400, 'o nome do ambiente passa de 80 caracteres']);
    assert.deepEqual(await recusa({ chave: 'ambientes', ambientes: [{ nome: 'HML', url: 'https://a.exemplo' }, { nome: 'hml', url: 'https://b.exemplo' }] }), [400, 'o ambiente "hml" aparece duas vezes: dê outro nome a um deles']);
    assert.deepEqual(await recusa({ chave: 'ambientes', ambientes: 'https://x.exemplo' }), [400, 'os ambientes devem vir numa lista']);
    assert.deepEqual(await recusa({ chave: 'ambientes', ambientes: Array.from({ length: 21 }, (_, i) => ({ nome: `a${i}`, url: 'https://x.exemplo' })) }), [400, 'no máximo 20 ambientes']);
    assert.deepEqual(await recusa({ chave: 'o-que-e', ambientes: [] }), [400, 'só o Bloco Ambientes guarda nome e URL']);
    // A recusa não muda o que estava gravado; "nada específico" tira os ambientes.
    assert.equal((await app.pedir('/api/projetos/loja')).body.data.ficha.blocos[2].ambientes.length, 2);
    await salvarNoProjeto(app, 'loja', { chave: 'ambientes', nada: true, ambientes: [{ nome: 'HML', url: 'https://x.exemplo' }] });
    const { blocos } = (await app.pedir('/api/projetos/loja')).body.data.ficha;
    assert.deepEqual([blocos[2].estado, blocos[2].ambientes], ['nada', []]);
  } finally {
    await app.close();
  }
});

test('Ficha do projeto: o teto de 3.000 caracteres conta os textos, o papel e a stack e os ambientes', async () => {
  const app = await montar();
  try {
    await repositoriosDaLoja(app);
    await salvarNoProjeto(app, 'loja', { chave: 'o-que-e', texto: 'o'.repeat(2900) });
    await salvarNoProjeto(app, 'loja', { chave: 'repositorios', repositorios: [{ nome: 'loja-api', papel: 'p'.repeat(40), stack: 's'.repeat(40) }] });
    const passou = await salvarNoProjeto(app, 'loja', { chave: 'ambientes', ambientes: [{ nome: 'HML', url: 'https://loja-hml.exemplo' }] });
    assert.deepEqual([passou.status, passou.body.error], [400, 'a Ficha passa do teto de 3.000 caracteres em 7; neste Bloco cabem 20']);
    const { ficha } = (await app.pedir('/api/projetos/loja')).body.data;
    assert.deepEqual([ficha.caracteres, ficha.blocos[1].caracteres], [2980, 80]);
  } finally {
    await app.close();
  }
});

// ---------- A Análise da ficha do projeto (#248) ----------

test('Análise da ficha: o botão abre uma Demanda no modo Análise, no Mac, com o Roteiro dela; a Análise anterior ainda aberta é concluída', async () => {
  const app = await montar();
  try {
    await app.pedir('/api/projetos/loja', { method: 'POST', body: { repositorios: ['loja-api', 'loja-web'] } });
    const aberta = await app.pedir('/api/projetos/loja/analise', { method: 'POST', body: {} });
    assert.equal(aberta.status, 200);
    assert.deepEqual(aberta.body.data, { demandaId: 'analise-1', sessionId: 's-analise-1' });
    const [pedido] = app.aberturas;
    assert.deepEqual({ ...pedido, pedido: undefined }, {
      titulo: 'Análise da ficha', pasta: '/u/dev/Loja', projeto: 'Loja', ficha: 'projeto', maquina: 'mac', modelo: 'opus', modo: 'analise',
      roteiro: ROTEIRO_DA_ANALISE_DA_FICHA, pedido: undefined,
    });
    assert.match(pedido.pedido, /^Analise o projeto Loja \(Cliente Gflex\) e proponha a Ficha do projeto, Bloco a Bloco\./);
    assert.match(pedido.pedido, /Repositórios cadastrados: loja-api, loja-web\./);
    let { analise } = (await app.pedir('/api/projetos/loja')).body.data;
    assert.deepEqual(analise, { demandaId: 'analise-1', concluida: false, estado: { estado: 'parada' }, sessaoId: 's-analise-1', abertaEm: 100, proposta: null });
    // Analisar de novo: abre outra e conclui a anterior (a página mostra a mais nova).
    await app.pedir('/api/projetos/loja/analise', { method: 'POST', body: {} });
    assert.deepEqual(app.concluidas, ['analise-1']);
    ({ analise } = (await app.pedir('/api/projetos/loja')).body.data);
    assert.equal(analise.demandaId, 'analise-2');
    assert.equal((await app.pedir('/api/projetos/site')).body.data.analise, null, 'outro projeto, sem Análise');
  } finally {
    await app.close();
  }
});

test('Análise da ficha: sem pasta no Mac do painel, ou sem Abrir sessões, não abre', async () => {
  const app = await montar();
  try {
    await app.pedir('/api/projetos', { method: 'POST', body: { nome: 'remoto2', pastas: { 'vps-dev': '/home/dev/remoto2' } } });
    const recusada = await app.pedir('/api/projetos/remoto2/analise', { method: 'POST', body: {} });
    assert.deepEqual([recusada.status, recusada.body.error], [409, 'o projeto não tem pasta no Mac do painel, onde a Análise roda: cadastre a pasta antes']);
    assert.equal(app.aberturas.length, 0);
  } finally {
    await app.close();
  }
  const desligado = await montar({ launch: false });
  try {
    assert.equal((await desligado.pedir('/api/projetos/loja/analise', { method: 'POST', body: {} })).status, 403);
    assert.equal(desligado.aberturas.length, 0);
  } finally {
    await desligado.close();
  }
});

/** A Análise da Loja já entregue: a Demanda, a sessão e a proposta como o `entregar` do tipo ficha as grava. */
function comProposta(app, textos) {
  const { banco } = app;
  banco.criarDemanda({ id: 'a1', titulo: 'Análise da ficha', pasta: '/u/dev/Loja', projeto: 'Loja', criadaEm: 40, ficha: 'projeto' });
  banco.criarSessao({ id: 'sa', demandaId: 'a1', modo: 'analise', maquina: 'mac', modelo: 'opus', cwd: '/u/dev/Loja', abertaEm: 40 });
  const ficha = propostaDaFicha({ blocos: BLOCOS_DO_PROJETO.map(({ chave }) => ({ chave, texto: textos[chave] ?? '' })), notou: ['O loja-web não tem CLAUDE.md.'] }, BLOCOS_DO_PROJETO);
  return banco.gravarEntrega({ demandaId: 'a1', sessaoId: 'sa', modo: 'analise', tipo: 'ficha', texto: textoDaProposta(ficha, BLOCOS_DO_PROJETO), criadaEm: 45, ficha });
}
const responder = (app, corpo, projeto = 'loja') => app.pedir(`/api/projetos/${projeto}/ficha/proposta`, { method: 'POST', body: corpo });

test('Análise da ficha: a resposta Bloco a Bloco grava só o aceito, sem mexer nos outros; a Demanda fica em sua vez até todo Bloco proposto ter resposta', async () => {
  const app = await montar();
  try {
    await app.pedir('/api/projetos/loja', { method: 'POST', body: { repositorios: ['loja-api'] } });
    await salvarNoProjeto(app, 'loja', { chave: 'repositorios', texto: 'Hoje.', repositorios: [{ nome: 'loja-api', papel: 'backend', stack: 'Node 20' }] });
    await salvarNoProjeto(app, 'loja', { chave: 'como-trabalhamos', texto: 'PR para a develop.' });
    const entrega = comProposta(app, {
      'o-que-e': 'A loja virtual da GFLEX.', repositorios: 'O loja-api é do time do cliente.', 'como-trabalhamos': 'PR para a main, revisão do time.',
    });
    const pagina = async () => (await app.pedir('/api/projetos/loja')).body.data;
    let { analise, ficha } = await pagina();
    assert.deepEqual(analise.estado, { estado: 'sua-vez' });
    assert.deepEqual(analise.proposta.notou, ['O loja-web não tem CLAUDE.md.']);
    assert.deepEqual(analise.proposta.respostas, {});

    // Aceitar o O que é: só ele muda.
    let r = await responder(app, { entrega, chave: 'o-que-e', resposta: 'aceitar' });
    assert.equal(r.status, 200);
    assert.deepEqual(r.body.data.ficha.blocos.map((b) => [b.chave, b.texto]), [
      ['o-que-e', 'A loja virtual da GFLEX.'], ['repositorios', 'Hoje.'], ['ambientes', ''], ['dependencias', ''],
      ['como-trabalhamos', 'PR para a develop.'], ['atencao', ''],
    ]);
    assert.deepEqual(r.body.data.analise.proposta.respostas, { 'o-que-e': { resposta: 'aceito', em: 100 } });
    assert.deepEqual(r.body.data.analise.estado, { estado: 'sua-vez' }, 'ainda faltam Blocos');

    // Editar e aceitar o Repositórios: o texto editado entra e o papel e a stack de hoje ficam.
    r = await responder(app, { entrega, chave: 'repositorios', resposta: 'aceitar', texto: ' O loja-api é do time da GFLEX. ' });
    assert.deepEqual(r.body.data.ficha.blocos[1].texto, 'O loja-api é do time da GFLEX.');
    assert.deepEqual(r.body.data.ficha.blocos[1].repositorios, [{ nome: 'loja-api', papel: 'backend', stack: 'Node 20' }]);
    assert.equal(r.body.data.analise.proposta.respostas.repositorios.resposta, 'editado');

    const recusa = async (corpo, projeto) => {
      const resposta = await responder(app, corpo, projeto);
      return [resposta.status, resposta.body.error];
    };
    assert.deepEqual(await recusa({ entrega, chave: 'o-que-e', resposta: 'aceitar' }), [409, 'este Bloco já teve resposta']);
    assert.deepEqual(await recusa({ entrega, chave: 'atencao', resposta: 'aceitar' }), [400, 'este Bloco não tem proposta']);
    assert.deepEqual(await recusa({ entrega, chave: 'como-trabalhamos', resposta: 'talvez' }), [400, 'a resposta deve ser aceitar ou descartar']);
    assert.deepEqual(await recusa({ entrega, chave: 'como-trabalhamos', resposta: 'aceitar', texto: '  ' }), [400, 'escreva o texto do Bloco, ou descarte a proposta']);
    assert.deepEqual(await recusa({ entrega, chave: 'como-trabalhamos', resposta: 'aceitar', texto: 'x'.repeat(3001) }),
      [400, 'a Ficha passa do teto de 3.000 caracteres em 69; neste Bloco cabem 2.932']);
    assert.deepEqual(await recusa({ entrega: 999, chave: 'como-trabalhamos', resposta: 'aceitar' }), [404, 'proposta não encontrada']);
    assert.deepEqual(await recusa({ entrega, chave: 'como-trabalhamos', resposta: 'aceitar' }, 'site'), [404, 'proposta não encontrada'], 'a proposta é de outro projeto');
    ({ ficha } = await pagina());
    assert.equal(ficha.blocos[4].texto, 'PR para a develop.', 'as recusas não gravaram nada');

    // Descartar o último proposto: a Ficha fica a de hoje e a proposta sai da sua vez.
    r = await responder(app, { entrega, chave: 'como-trabalhamos', resposta: 'descartar' });
    assert.equal(r.body.data.ficha.blocos[4].texto, 'PR para a develop.');
    ({ analise } = await pagina());
    assert.equal(analise.proposta.respondidaEm, 100);
    assert.notEqual(analise.estado.estado, 'sua-vez');
    assert.deepEqual(Object.values(analise.proposta.respostas).map((x) => x.resposta), ['aceito', 'editado', 'descartado']);
    assert.deepEqual(await recusa({ entrega, chave: 'como-trabalhamos', resposta: 'aceitar' }), [409, 'a proposta já foi respondida']);
    assert.ok(app.avisos.includes('notify'), 'o snapshot sai de novo: a sua vez muda nas outras telas');
  } finally {
    await app.close();
  }
});

// ---------- A Análise da ficha do cliente (#249) ----------

test('Análise da ficha do cliente: o botão abre uma Demanda no modo Análise, no Mac, que olha os projetos do Cliente; a anterior ainda aberta é concluída', async () => {
  const app = await montar();
  try {
    await app.pedir('/api/projetos', { method: 'POST', body: { nome: 'Agenda', cliente: 'Gflex', pastas: { mac: '/u/dev/agenda' }, repositorios: ['agenda-api'] } });
    await app.pedir('/api/projetos', { method: 'POST', body: { nome: 'Remoto', cliente: 'Gflex', pastas: { 'vps-dev': '/home/dev/remoto' } } });
    const aberta = await app.pedir('/api/clientes/gflex/analise', { method: 'POST', body: {} });
    assert.equal(aberta.status, 200);
    assert.deepEqual(aberta.body.data, { demandaId: 'analise-1', sessionId: 's-analise-1' });
    const [pedido] = app.aberturas;
    // Abre na pasta do primeiro projeto com pasta no Mac; a Demanda é do Cliente, não de um projeto.
    assert.deepEqual({ ...pedido, pedido: undefined }, {
      titulo: 'Análise da ficha', pasta: '/u/dev/agenda', projeto: '', cliente: 'Gflex', ficha: 'cliente', maquina: 'mac', modelo: 'opus', modo: 'analise',
      roteiro: ROTEIRO_DA_ANALISE_DO_CLIENTE, pedido: undefined,
    });
    assert.match(pedido.pedido, /^Analise o Cliente Gflex e proponha a Ficha do cliente, Bloco a Bloco, olhando os projetos dele:/);
    assert.match(pedido.pedido, /- Agenda: \/u\/dev\/agenda \(repositórios: agenda-api\)/);
    assert.match(pedido.pedido, /- Loja: \/u\/dev\/Loja/);
    assert.match(pedido.pedido, /- Remoto: sem pasta no Mac/);
    let { analise } = (await app.pedir('/api/clientes/gflex')).body.data;
    assert.deepEqual(analise, { demandaId: 'analise-1', concluida: false, estado: { estado: 'parada' }, sessaoId: 's-analise-1', abertaEm: 100, proposta: null });
    assert.equal((await app.pedir('/api/projetos/loja')).body.data.analise, null, 'a Análise do Cliente não é a do projeto');

    await app.pedir('/api/clientes/gflex/analise', { method: 'POST', body: {} });
    assert.deepEqual(app.concluidas, ['analise-1']);
    ({ analise } = (await app.pedir('/api/clientes/gflex')).body.data);
    assert.equal(analise.demandaId, 'analise-2');
  } finally {
    await app.close();
  }
});

/** A Análise do Cliente Gflex já entregue: a Demanda é do Cliente e a proposta traz os cinco Blocos dele. */
function comPropostaDoCliente(app, textos) {
  const { banco } = app;
  banco.criarDemanda({ id: 'ac', titulo: 'Análise da ficha', pasta: '/u/dev/Loja', projeto: '', cliente: 'Gflex', criadaEm: 40, ficha: 'cliente' });
  banco.criarSessao({ id: 'sc', demandaId: 'ac', modo: 'analise', maquina: 'mac', modelo: 'opus', cwd: '/u/dev/Loja', abertaEm: 40 });
  const ficha = propostaDaFicha({ blocos: BLOCOS_DO_CLIENTE.map(({ chave }) => ({ chave, texto: textos[chave] ?? '' })), notou: [] }, BLOCOS_DO_CLIENTE);
  return banco.gravarEntrega({ demandaId: 'ac', sessaoId: 'sc', modo: 'analise', tipo: 'ficha', texto: textoDaProposta(ficha, BLOCOS_DO_CLIENTE), criadaEm: 45, ficha });
}

test('Análise da ficha do cliente: a resposta Bloco a Bloco grava só o aceito na Ficha do cliente, com a rede e os bancos de hoje; a proposta vale só no Cliente dela', async () => {
  const app = await montar();
  try {
    await salvarBloco(app, 'gflex', { chave: 'rede', texto: 'VPN da casa.', rede: 'oab-vpn' });
    await salvarBloco(app, 'gflex', { chave: 'bancos', texto: 'Hoje.', bancos: ['gflex-pg-hml'] });
    const entrega = comPropostaDoCliente(app, {
      'quem-e': 'A GFLEX faz sistemas sob medida.', rede: 'OpenVPN para os servidores.', bancos: 'gflex-pg-hml é a HML.', regras: 'Publica só de dia.',
    });
    const pagina = async () => (await app.pedir('/api/clientes/gflex')).body.data;
    let { analise } = await pagina();
    assert.deepEqual(analise.estado, { estado: 'sua-vez' });
    assert.deepEqual(analise.proposta.blocos.map((b) => b.chave), ['quem-e', 'pessoas', 'rede', 'bancos', 'regras']);
    const responderNoCliente = (corpo, cliente = 'gflex') => app.pedir(`/api/clientes/${cliente}/ficha/proposta`, { method: 'POST', body: corpo });

    let r = await responderNoCliente({ entrega, chave: 'quem-e', resposta: 'aceitar' });
    assert.equal(r.status, 200);
    assert.deepEqual(r.body.data.ficha.blocos.map((b) => [b.chave, b.texto]), [
      ['quem-e', 'A GFLEX faz sistemas sob medida.'], ['pessoas', ''], ['rede', 'VPN da casa.'], ['bancos', 'Hoje.'], ['regras', ''],
    ]);
    assert.deepEqual(r.body.data.analise.estado, { estado: 'sua-vez' }, 'ainda faltam Blocos');

    // Editar e aceitar a Rede e aceitar os Bancos: o texto muda, a rede e os nomes do catálogo ficam os de hoje.
    r = await responderNoCliente({ entrega, chave: 'rede', resposta: 'aceitar', texto: 'OpenVPN da GFLEX.' });
    assert.deepEqual([r.body.data.ficha.blocos[2].texto, r.body.data.ficha.blocos[2].rede], ['OpenVPN da GFLEX.', 'oab-vpn']);
    r = await responderNoCliente({ entrega, chave: 'bancos', resposta: 'aceitar' });
    assert.deepEqual([r.body.data.ficha.blocos[3].texto, r.body.data.ficha.blocos[3].bancos], ['gflex-pg-hml é a HML.', ['gflex-pg-hml']]);

    // A proposta do Cliente não se responde por outro Cliente nem pelo projeto dele.
    await app.pedir('/api/clientes', { method: 'POST', body: { nome: 'Onebeat' } });
    assert.deepEqual((await responderNoCliente({ entrega, chave: 'regras', resposta: 'aceitar' }, 'onebeat')).status, 404);
    assert.deepEqual((await responder(app, { entrega, chave: 'regras', resposta: 'aceitar' })).status, 404);
    assert.equal((await pagina()).ficha.blocos[4].texto, '', 'as recusas não gravaram nada');

    // Descartar o último proposto: as Regras ficam como estão e a proposta sai da sua vez.
    r = await responderNoCliente({ entrega, chave: 'regras', resposta: 'descartar' });
    assert.equal(r.body.data.ficha.blocos[4].texto, '');
    ({ analise } = await pagina());
    assert.equal(analise.proposta.respondidaEm, 100);
    assert.notEqual(analise.estado.estado, 'sua-vez');
    assert.deepEqual(Object.values(analise.proposta.respostas).map((x) => x.resposta), ['aceito', 'editado', 'aceito', 'descartado']);
    assert.deepEqual((await responderNoCliente({ entrega, chave: 'regras', resposta: 'aceitar' })).status, 409);
  } finally {
    await app.close();
  }
});

test('Análise da ficha do cliente: sem projeto com pasta no Mac não abre; renomear o Cliente leva a Análise junto; apagar o Cliente a conclui', async () => {
  const app = await montar();
  try {
    await app.pedir('/api/clientes', { method: 'POST', body: { nome: 'Onebeat' } });
    const recusada = await app.pedir('/api/clientes/onebeat/analise', { method: 'POST', body: {} });
    assert.deepEqual([recusada.status, recusada.body.error],
      [409, 'nenhum projeto deste Cliente tem pasta no Mac do painel, onde a Análise roda: cadastre a pasta de um deles antes']);
    assert.equal(app.aberturas.length, 0);

    await app.pedir('/api/clientes/gflex/analise', { method: 'POST', body: {} });
    await app.pedir('/api/clientes/gflex', { method: 'POST', body: { nome: 'GFLEX Dev' } });
    assert.equal((await app.pedir('/api/clientes/gflex%20dev')).body.data.analise.demandaId, 'analise-1');
    // A página da Demanda diz de que Cliente ela é, mesmo sem projeto.
    const demanda = (await app.pedir('/api/demandas/analise-1')).body.data.demanda;
    assert.deepEqual([demanda.projeto, demanda.cliente], ['', 'GFLEX Dev']);

    // Apagar o Cliente (já sem projetos) conclui a Análise aberta dele: ela não volta num Cliente novo de mesmo nome.
    await app.pedir('/api/clientes/onebeat/analise', { method: 'POST', body: {} });
    app.banco.criarDemanda({ id: 'ob', titulo: 'Análise da ficha', pasta: '/u/dev/x', projeto: '', cliente: 'Onebeat', criadaEm: 50, ficha: 'cliente' });
    assert.equal((await app.pedir('/api/clientes/onebeat/apagar', { method: 'POST', body: {} })).status, 200);
    assert.deepEqual(app.concluidas, ['ob']);
  } finally {
    await app.close();
  }
});
