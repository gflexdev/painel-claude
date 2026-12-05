import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_LEVELS, CORE_RADIUS, LEVELS, buildTree, estrelasDoCeu, linhaDaSessao, linhaDoSubagente, pedidoNoMapa, radialLayout,
  resumoDoGrupo,
} from '../public/orbit.js';

const s = (id, project, status = 'idle', extra = {}) => ({ id, name: id, project, status, machine: '', unseen: false, ...extra });

test('mapa: árvore projeto → sessão → filhas, com a Situação mais urgente subindo', () => {
  const tree = buildTree([
    s('mae', 'app'),
    s('filha', 'outro', 'working', { parentId: 'mae' }),
    s('neta', 'outro', 'waiting', { parentId: 'filha' }),
    s('solta', 'app', 'idle', { unseen: true }),
    s('x', 'api'),
    s('orfa', 'api', 'idle', { parentId: 'sumiu' }),
    s('pede', 'api', 'working', { permission: { id: 'p1', kind: 'tool' } }),
  ]);
  assert.deepEqual(tree.children.map((p) => [p.label, p.total, p.situacao]), [['app', 4, 'esperando'], ['api', 3, 'esperando']]);
  const app = tree.children[0];
  assert.deepEqual(app.children.map((n) => [n.label, n.children.length, n.situacao]), [['mae', 1, 'esperando'], ['solta', 0, 'terminou']]);
  assert.equal(app.children[0].children[0].children[0].label, 'neta');
  assert.deepEqual(tree.children[1].children.map((n) => n.situacao), ['parada', 'parada', 'esperando']);
});

test('mapa: o resumo de um projeto diz as duas Situações mais urgentes', () => {
  const resumo = (...sessoes) => resumoDoGrupo(buildTree(sessoes).children[0]);
  assert.equal(resumo(s('a', 'p', 'waiting'), s('b', 'p', 'working'), s('c', 'p', 'idle')), '1 esperando, 1 rodando');
  assert.equal(resumo(s('a', 'p', 'waiting'), s('b', 'p', 'idle', { unseen: true })), '1 esperando, 1 para ver');
  assert.equal(resumo(s('a', 'p', 'working'), s('b', 'p', 'working')), '2 rodando');
  assert.equal(resumo(s('a', 'p', 'idle')), '1 parada');
  assert.equal(resumo(s('a', 'p', 'error'), s('b', 'p', 'error'), s('c', 'p', 'ended')), '2 com erro, 1 encerrada');
  assert.equal(resumo(s('a', 'p', 'ended'), s('b', 'p', 'ended')), '2 encerradas');
});

test('mapa: sessões num ciclo de pais não somem', () => {
  const tree = buildTree([s('a', 'p', 'idle', { parentId: 'b' }), s('b', 'p', 'idle', { parentId: 'a' })]);
  assert.equal(tree.total, 2);
  assert.equal(tree.children[0].sessions.length, 2);
});

test('mapa: os níveis (projetos, sessões, filhas) escolhem até onde a hierarquia aparece', () => {
  const tree = buildTree([
    s('mae', 'app'), s('filha', 'app', 'idle', { parentId: 'mae' }), s('neta', 'app', 'idle', { parentId: 'filha' }),
    s('solta', 'app'), s('x', 'api'),
  ]);
  const ids = (levels) => radialLayout(tree, levels).nodes.map((n) => n.node.label).sort().join(',');
  assert.equal(ids(LEVELS.projetos), 'api,app');
  assert.equal(ids(LEVELS.sessoes), 'api,app,mae,solta,x');
  assert.equal(ids(LEVELS.filhas), 'api,app,filha,mae,neta,solta,x');
  assert.equal(ALL_LEVELS, LEVELS.filhas);
});

test('mapa: filhos mais longe do centro que o pai, dentro da fatia dele, sem se encostar; o mapa cresce com muitas', () => {
  const sessions = [];
  ['a', 'b', 'c'].forEach((project) => { for (let i = 0; i < 6; i += 1) sessions.push(s(`${project}${i}`, project)); });
  const { nodes, radius } = radialLayout(buildTree(sessions));
  assert.equal(nodes.length, 3 + 18);
  nodes.filter((n) => n.depth === 2).forEach((n) => {
    assert.ok(n.r > n.parent.r);
    assert.ok(Math.abs(n.angle - n.parent.angle) <= Math.PI / 3 + 1e-9);
  });
  assert.ok(nodes.filter((n) => n.depth === 1).every((n) => n.r >= CORE_RADIUS + 60), 'projetos fora do núcleo');
  const ring = nodes.filter((n) => n.depth === 2);
  const closest = Math.min(...ring.flatMap((a, i) => ring.slice(i + 1).map((b) => Math.hypot(a.x - b.x, a.y - b.y))));
  assert.ok(closest > 80, `círculos a ${Math.round(closest)} px`);
  const many = [];
  for (let i = 0; i < 90; i += 1) many.push(s(`m${i}`, `p${i % 5}`));
  assert.ok(radialLayout(buildTree(many)).radius > radius);
});

test('mapa: a linha da Sessão diz o que ela pede de você, sem contagem, ou o que faz', () => {
  const pedido = (kind, extra = {}) => s('a', 'p', 'waiting', { permission: { id: 'p1', kind, count: 2, ...extra } });
  assert.equal(linhaDaSessao(pedido('permission')), 'Aprovar comando');
  assert.equal(linhaDaSessao(pedido('question')), 'Responder');
  assert.equal(linhaDaSessao(pedido('plan')), 'Aprovar plano');
  assert.equal(linhaDaSessao(pedido('permission', { agentType: 'test-runner' })), 'Aprovar comando do ◇ test-runner');
  assert.equal(linhaDaSessao(s('a', 'p', 'idle', { unseen: true })), 'Terminou, ver');
  assert.equal(linhaDaSessao(s('a', 'p', 'working', { activity: 'delegate' })), 'Delegando');
  assert.equal(linhaDaSessao(s('a', 'p', 'working', { activity: 'web' })), 'Na web');
  assert.equal(linhaDaSessao(s('a', 'p', 'working')), 'Rodando');
  assert.equal(linhaDaSessao(s('a', 'p', 'idle')), 'Parada');
  assert.equal(linhaDaSessao(s('a', 'p', 'waiting')), 'Esperando você');
  assert.equal(linhaDaSessao(s('a', 'p', 'ended')), 'Encerrada');
});

test('mapa: Subagentes entram como folhas da Sessão que os chamou, sem contar como Sessão', () => {
  const tree = buildTree([
    s('mae', 'app', 'working', { subagents: [{ id: 'x1', type: 'Explore', status: 'working', activity: 'read' }] }),
    s('filha', 'app', 'idle', { parentId: 'mae', subagents: [{ id: 'x2', type: 'test-runner', status: 'waiting' }] }),
  ]);
  assert.equal(tree.total, 2);
  const mae = tree.children[0].children[0];
  assert.deepEqual(mae.children.map((n) => [n.kind, n.label, n.situacao]), [['session', 'filha', 'parada'], ['subagente', 'Explore', 'rodando']]);
  assert.deepEqual(mae.children[0].children.map((n) => [n.kind, n.label, n.situacao]), [['subagente', 'test-runner', 'esperando']]);
  assert.equal(mae.children[1].session.id, 'mae', 'o toque abre a Sessão que chamou');
  const ids = (levels) => radialLayout(tree, levels).nodes.map((n) => n.node.label).sort().join(',');
  assert.equal(ids(LEVELS.sessoes), 'app,mae');
  assert.equal(ids(LEVELS.filhas), 'Explore,app,filha,mae,test-runner');
  assert.equal(linhaDoSubagente({ status: 'working', activity: 'read' }), 'Lendo');
  assert.equal(linhaDoSubagente({ status: 'working' }), 'Trabalhando');
  assert.equal(linhaDoSubagente({ status: 'waiting', activity: 'bash' }), 'Esperando você');
});

test('mapa: o cartão de pedido é da Sessão mais urgente com um pedido de um toque (pergunta abre o detalhe)', () => {
  const pergunta = s('q', 'p', 'waiting', { name: 'Refatorar o checkout', permission: { id: 'p1', kind: 'question', tool: 'AskUserQuestion' } });
  const deploy = s('d', 'p', 'waiting', {
    name: 'Deploy do site', permission: { id: 'p2', kind: 'permission', toolName: 'Bash', tool: 'Bash: npm run deploy -- --prod' },
  });
  const plano = s('pl', 'p', 'waiting', { name: 'Plano', permission: { id: 'p3', kind: 'plan' } });
  assert.equal(pedidoNoMapa([pergunta]), null);
  assert.equal(pedidoNoMapa([s('a', 'p', 'working')]), null);
  const cartao = pedidoNoMapa([pergunta, deploy, plano]);
  assert.equal(cartao.sessao, deploy);
  assert.equal(cartao.pedido.id, 'p2');
  assert.equal(cartao.titulo, 'Deploy do site');
  assert.equal(cartao.texto, 'Quer rodar um comando: npm run deploy -- --prod');
  assert.deepEqual([cartao.negar, cartao.permitir], ['Negar', 'Permitir']);
  const doPlano = pedidoNoMapa([plano]);
  assert.equal(doPlano.texto, 'Quer seguir um plano');
  assert.deepEqual([doPlano.negar, doPlano.permitir], ['Recusar', 'Aprovar plano']);
});

test('mapa: o céu tem 80 estrelas fixas pela semente, de 1 px e umas de 2, dentro da tela', () => {
  const ceu = estrelasDoCeu();
  assert.equal(ceu.length, 80);
  assert.deepEqual(estrelasDoCeu(), ceu);
  assert.notDeepEqual(estrelasDoCeu({ semente: 7 }), ceu);
  assert.ok(ceu.every(({ x, y, r, atraso }) => x >= 0 && x <= 100 && y >= 0 && y <= 100 && [1, 2].includes(r) && atraso >= 0 && atraso <= 3));
  const grandes = ceu.filter(({ r }) => r === 2).length;
  assert.ok(grandes > 0 && grandes < 25, `${grandes} estrelas de 2 px`);
});
