import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cabecaDoPedido, contextoDe, linhaDaSessao, linhaDaSituacao, midiaDoTopo } from '../public/detalhe-topo.js';
import { DEFAULT_WIDTH, KEEP_FOR_GRID, clampWidth } from '../public/sheet-resize.js';

// Detalhe da sessão (#51): o loop da Situação no topo, o contexto numa barra e a cabeça do pedido.

test('o topo do detalhe toca o loop da Situação da Sessão', () => {
  // Enquanto o vídeo carrega, a arte parada da mesma Situação fica no lugar (poster).
  assert.deepEqual(midiaDoTopo({ status: 'working' }), {
    situacao: 'rodando', tipo: 'video', src: '/pesados/loops/rodando-loop.mp4', poster: '/pesados/situacoes/rodando.jpg',
  });
  assert.equal(midiaDoTopo({ status: 'waiting' }).src, '/pesados/loops/esperando-loop.mp4');
  assert.equal(midiaDoTopo({ status: 'idle', unseen: true }).src, '/pesados/loops/terminou-loop.mp4');
  assert.equal(midiaDoTopo({ status: 'ended' }).src, '/pesados/loops/encerrada-loop.mp4');
});

test('o loop troca quando a Situação muda, e só então', () => {
  const rodando = midiaDoTopo({ status: 'working', activity: 'read' });
  // Outra atividade, mesma Situação: o vídeo segue sem recomeçar.
  assert.equal(midiaDoTopo({ status: 'working', activity: 'bash' }).src, rodando.src);
  // Chegou um pedido: a Sessão passa a esperar você e o loop é outro.
  assert.notEqual(midiaDoTopo({ status: 'working', permission: { id: 'p1' } }).src, rodando.src);
  assert.notEqual(midiaDoTopo({ status: 'idle', unseen: true }).src, rodando.src);
});

test('com movimento reduzido o topo mostra a arte parada da Situação', () => {
  assert.deepEqual(
    midiaDoTopo({ status: 'error' }, { movimentoReduzido: true }),
    { situacao: 'erro', tipo: 'imagem', src: '/pesados/situacoes/erro.jpg' },
  );
});

test('o contexto vira uma barra: quanto da janela de 200 mil tokens já foi usado', () => {
  assert.deepEqual(contextoDe({ contextTokens: 156_000 }), {
    pct: 78, nivel: 'alto', texto: 'Contexto em 78%: 156 mil de 200 mil tokens',
  });
  assert.equal(contextoDe({ contextTokens: 40_000 }).nivel, 'normal');
  assert.equal(contextoDe({ contextTokens: 190_000 }).nivel, 'critico');
});

test('passou de 200 mil tokens, a Sessão usa a janela longa de 1 milhão (como o relógio e o display)', () => {
  assert.deepEqual(contextoDe({ contextTokens: 450_000 }), {
    pct: 45, nivel: 'normal', texto: 'Contexto em 45%: 450 mil de 1 milhão de tokens',
  });
  assert.equal(contextoDe({ contextTokens: 1_250_000 }).pct, 100, 'a barra não passa de cheia');
});

test('sem leitura de contexto, não há barra', () => {
  assert.equal(contextoDe({}), null);
  assert.equal(contextoDe({ contextTokens: 0 }), null);
  assert.equal(contextoDe({ contextTokens: null }), null);
});

test('em 1440 px, com o menu da casca ao lado, o detalhe aberto ainda deixa a visão utilizável', () => {
  // Menu inteiro (256) e as margens da casca (20 de cada lado e 20 entre menu, visão e detalhe).
  const menuEMargens = 20 + 256 + 20 + 20 + 20;
  const visao = (largura) => 1440 - menuEMargens - clampWidth(largura, 1440, menuEMargens);
  assert.ok(visao(DEFAULT_WIDTH) >= 560, `a visão ficou com ${visao(DEFAULT_WIDTH)} px`);
  // Arrastar a borda até o fim não espreme a visão abaixo do mínimo dela.
  assert.equal(visao(5000), KEEP_FOR_GRID);
  // Sem nada ao lado (o padrão de antes), a conta é a mesma de sempre.
  assert.equal(clampWidth(5000, 1440), 1440 - KEEP_FOR_GRID);
});

const AGORA = 1_800_000_000_000;

test('a linha da Sessão diz onde roda, o modelo, os pedidos e há quanto tempo foi aberta', () => {
  const sessao = { project: 'loja-web', cwd: '/Users/x/loja-web', machine: '', model: 'opus 5.5', turns: 3, startedAt: AGORA - 12 * 60_000 };
  assert.deepEqual(linhaDaSessao(sessao, AGORA), { linha: 'loja-web, opus 5.5, 3 pedidos seus, aberta há 12 min', marcas: [] });
  assert.equal(linhaDaSessao({ ...sessao, turns: 1 }, AGORA).linha, 'loja-web, opus 5.5, 1 pedido seu, aberta há 12 min');
  // Outra Máquina, outra pasta, sem modelo nem início ainda (antes do GET do detalhe).
  assert.equal(
    linhaDaSessao({ project: 'api', cwd: '/srv/api/worker', machine: 'vps', turns: 0 }, AGORA).linha,
    'api · worker, na vps',
  );
});

test('vigiada, agendada, arquivada, segundo plano e de onde veio viram marcas ao lado da linha', () => {
  const sessao = { project: 'p', watched: true, scheduled: true, archived: true, background: true, origin: 'app' };
  assert.deepEqual(linhaDaSessao(sessao, AGORA).marcas, ['◉ vigiada', '⏱ tarefa agendada', 'arquivada no painel', 'segundo plano', 'pelo app']);
  assert.deepEqual(linhaDaSessao({ project: 'p', origin: 'cli' }, AGORA).marcas, ['pelo terminal']);
});

test('a cabeça do pedido diz o que o Claude quer e há quanto tempo espera', () => {
  const pedido = { kind: 'permission', toolName: 'Bash', tool: 'Bash: Publicar o site em produção', createdAt: AGORA - 32_000 };
  assert.deepEqual(cabecaDoPedido(pedido, AGORA), {
    rotulo: 'Quer rodar um comando, esperando há 32 s',
    titulo: 'Publicar o site em produção',
  });
  assert.equal(cabecaDoPedido({ ...pedido, createdAt: AGORA - 3_000 }, AGORA).rotulo, 'Quer rodar um comando, pediu agora');
  assert.equal(cabecaDoPedido({ ...pedido, createdAt: undefined }, AGORA).rotulo, 'Quer rodar um comando');
});

test('cada ferramenta tem a sua frase; a desconhecida aparece pelo nome', () => {
  const rotulo = (toolName, tool = toolName) => cabecaDoPedido({ kind: 'permission', toolName, tool }, AGORA).rotulo;
  assert.equal(rotulo('Edit', 'Edit app.js'), 'Quer editar um arquivo');
  assert.equal(rotulo('Write', 'Write novo.md'), 'Quer editar um arquivo');
  assert.equal(rotulo('WebFetch', 'WebFetch exemplo.com'), 'Quer usar a web');
  assert.equal(rotulo('mcp__github__create_issue', 'create_issue (MCP)'), 'Quer usar um conector');
  assert.equal(rotulo('Skill'), 'Quer usar Skill');
  assert.equal(cabecaDoPedido({ kind: 'permission', toolName: 'Edit', tool: 'Edit app.js' }, AGORA).titulo, 'Edit app.js');
});

test('plano e pergunta têm cabeça própria; o pedido de um Subagente diz qual', () => {
  assert.deepEqual(cabecaDoPedido({ kind: 'plan', toolName: 'ExitPlanMode', tool: 'ExitPlanMode' }, AGORA),
    { rotulo: 'Quer seguir um plano', titulo: 'Plano para aprovar' });
  assert.deepEqual(cabecaDoPedido({ kind: 'question', toolName: 'AskUserQuestion', tool: 'AskUserQuestion' }, AGORA),
    { rotulo: 'Tem uma pergunta', titulo: '' });
  assert.equal(
    cabecaDoPedido({ kind: 'permission', toolName: 'Bash', tool: 'Bash: npm test', agentType: 'test-runner', createdAt: AGORA - 90_000 }, AGORA).rotulo,
    '◇ test-runner quer rodar um comando, esperando há 1 min',
  );
});

test('a linha da Situação no detalhe diz a mesma Situação que o Clawd pinta', () => {
  const desde = AGORA - 2 * 60_000;
  // Terminou e você ainda não viu: o Clawd é o de terminou, e a linha também (não "parada").
  assert.equal(linhaDaSituacao({ status: 'idle', unseen: true, since: desde, detail: 'pronto' }, AGORA), 'terminou há 2 min — pronto');
  assert.equal(linhaDaSituacao({ status: 'idle', since: desde, detail: 'pronto' }, AGORA), 'parada há 2 min — pronto');
  // Rodando leva a atividade; um pedido em aberto é esperando você, mesmo com o status working.
  assert.equal(linhaDaSituacao({ status: 'working', activity: 'read', since: AGORA, detail: 'Read app.js' }, AGORA), 'rodando · lendo agora — Read app.js');
  assert.equal(
    linhaDaSituacao({ status: 'working', permission: { kind: 'permission' }, since: desde, detail: 'Bash' }, AGORA),
    'esperando você há 2 min — Bash',
  );
});
