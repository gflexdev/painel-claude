// test/mesa-acoes.test.js
// As ações da Mesa (spec do PR 8, 3.8 a 3.10, critérios 14 a 19): banco de verdade em memória; medição, motor, store,
// Escolha e abertura falsos.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBanco } from '../src/banco.js';
import { acoesDoPedido, aprovado, bloqueio, createMesaAcoes, pedidoDaAcao, textoDaDecisao } from '../src/mesa-acoes.js';

const MAQUINAS = [{ id: 'mac', nome: 'Mac' }, { id: 'vps-dev', nome: 'vps-dev' }];
const RAIA = { id: 'BETA', nome: 'BETA', projeto: 'BETA', repositorio: '', clones: { mac: '/m/jaguar-beta', 'vps-dev': '/home/dev/projects/jaguar-beta' } };
const linha = (prod, o = {}) => ({ hml: prod - 1, prod, review: prod - 1, titulo: `PR ${prod}`, acao: 'review', desde: '2026-12-08T10:00:00Z', espera: { em_espera: false }, ...o });
const LEITURA = {
  grupos: {
    revisar: [1016, 1018, 1020, 1022, 1024, 1026, 1028, 1030, 1032, 1034, 1036, 1038, 1040].map((n) => linha(n)),
    publicarHml: [linha(1172), linha(1170, { espera: { em_espera: true } })],
    validacao: [],
    publicarProd: [linha(1150), linha(1152)],
  },
};

const EXECUCAO = 'https://ci.example.com/repos/5/pipeline/17/1';
/** A Ficha falsa: os PRs de HML e de PROD da Change com a execução do Pipeline (o 1171 e o 1172 da Change 1172). */
const fichaCom = (prs, url = EXECUCAO, state = { state: '6', label: 'validar em HML' }) => ({ state, obs: { prs: prs.map((number) => ({ number, pipeline: { execucoes: [{ workflow: 'staging-web', status: 'completed', conclusao: 'failure', url }] } })) } });

function montar({ passos = [], rascunhos = [], logins = {}, modelo = null, falhaAbrir = null, dormidoDesde, raias = [RAIA] } = {}) {
  const banco = createBanco({ arquivo: ':memory:' });
  banco.salvarProjeto(null, { nome: 'BETA', cliente: null, pastas: { mac: '/m/jaguar-beta' }, repositorios: [], apelidos: [] }, 1);
  const relogio = { agora: 1_000 };
  const abertas = [];
  const divergencias = [];
  const pedidas = [];
  const registradas = [];
  const pedidosDe = {};
  const respondidas = [];
  const rodadas = [];
  const enviadas = [];
  const religadas = [];
  const encerradas = [];
  const estado = { leitura: LEITURA, passos, rascunhos, registros: [] };
  const store = { sessoes: {}, get: (id) => store.sessoes[id] };
  let n = 0;
  const medicao = {
    estado: () => estado,
    logins: () => logins,
    passosAgora: async () => {
      if (medicao.fora) throw Object.assign(new Error('fora'), { tipo: 'fora' });
      return estado.passos;
    },
    rodar: async (raia, maquina, chamada, extra) => {
      rodadas.push([maquina, chamada, extra]);
      if (medicao.falhaDe?.[chamada]) throw medicao.falhaDe[chamada];
      return medicao.saidaDe?.[chamada] ?? 'ok\n';
    },
    pedir: (raia, tipo) => pedidas.push([raia, tipo]),
    mudou: () => { medicao.versao = (medicao.versao ?? 0) + 1; },
    ficha: async (raia, change) => fichaCom([change - 1, change]),
  };
  // O Woodpecker falso: o reexecutar guarda o estado da Ação no instante do POST (ela já tem de estar gravada).
  const reexecutadas = [];
  const woodpecker = {
    configurado: () => woodpecker.token !== false,
    antigo: async () => woodpecker.motivo ?? null,
    reexecutar: async (url) => {
      reexecutadas.push([url, banco.acoesEmCurso().map((a) => [a.tipo, a.estado])]);
      if (woodpecker.falha) throw new Error(woodpecker.falha);
      return { numero: 18, url: 'https://ci.example.com/repos/5/pipeline/18' };
    },
  };
  const abrirSessaoDaAcao = async (o) => {
    if (falhaAbrir) throw new Error(falhaAbrir);
    n += 1;
    const sessionId = `s${n}`;
    banco.criarSessao({ id: sessionId, acaoId: o.acao.id, modo: o.modo, maquina: o.maquina, modelo: o.modelo, cwd: o.pasta, abertaEm: relogio.agora });
    store.sessoes[sessionId] = { id: sessionId, status: 'working', cwd: o.pasta, machine: o.maquina };
    abertas.push({ ...o, titulo: o.acao.titulo, vigiar: true });
    return sessionId;
  };
  const conferidas = [];
  // A Escolha falsa: limite 4 por máquina, a menos ocupada, as recusas tiram a máquina.
  const escolher = (raia, { recusas }) => {
    const conta = (m) => Object.values(store.sessoes).filter((s) => s.machine === m && s.status !== 'ended').length;
    return MAQUINAS.map((m) => m.id).filter((m) => raia.clones[m] && !recusas[m] && conta(m) < 4).sort((a, b) => conta(a) - conta(b))[0] ?? null;
  };
  const motor = {
    conversa: async () => [{ tipo: 'voce', texto: 'oi' }, { tipo: 'claude', texto: 'Review aprovado com 1 achado.' }],
    enviar: async (id, texto) => { enviadas.push([id, texto]); return 'delivered'; },
    encerrar: (id) => {
      encerradas.push(id);
      return banco.encerrarSessao(id, relogio.agora);
    },
    religar: async (id) => {
      if (!banco.sessao(id) || banco.sessao(id).encerradaEm) throw Object.assign(new Error('sessão não encontrada'), { code: 'nao-encontrada' });
      if (motor.semResposta?.has(id)) throw new Error('o claude não abriu: ssh: connect timed out');
      religadas.push(id);
      if (store.sessoes[id]) store.sessoes[id].desligada = false;
    },
  };
  const prompts = async () => ({
    checkPrompt: (c) => `/jp:flow check-wait --pr ${c.prod}`,
    batchCheckPrompt: (cs) => `confira ${cs.map((c) => c.prod).join(', ')}`,
  });
  const acoes = createMesaAcoes({
    banco, medicao, raias: () => raias, maquinas: () => MAQUINAS, abrirSessaoDaAcao, skill: '# Investigar uma Divergência', conferir: (id) => conferidas.push(id), escolher, motor, store,
    avisarDivergencia: (a) => divergencias.push(a), prompts, modelo, agora: () => relogio.agora, onError: () => {},
    pedidos: (sessionId) => pedidosDe[sessionId] ?? [],
    responder: (id, respostas) => {
      respondidas.push([id, respostas]);
      for (const lista of Object.values(pedidosDe)) lista.splice(lista.findIndex((p) => p.id === id) >>> 0, 1);
      return true;
    },
    woodpecker, registrar: (l) => registradas.push(l), dormidoDesde,
  });
  return { registradas, woodpecker, reexecutadas, divergencias, conferidas, banco, acoes, abertas, pedidas, pedidosDe, respondidas, rodadas, enviadas, religadas, encerradas, motor, store, medicao, estado, relogio };
}

const erroDe = (p) => p.then(() => null, (e) => e);
const erroSync = (fn) => {
  try {
    fn();
    return null;
  } catch (e) {
    return e;
  }
};
const stop = (s, nome = 'Stop') => [{ id: s.id, status: 'working' }, { ...s, status: 'idle', unseen: true }, { hook_event_name: nome, session_id: s.id }];

test('pedidoDaAcao: o pedido, o modo e o título de cada ação (spec 3.8)', () => {
  assert.deepEqual(pedidoDaAcao('review', { pr: 1015, raia: 'BETA' }), { modo: 'revisao', pedido: '/jp:pr-review 1015 --session', titulo: 'Review #1015 · BETA' });
  assert.equal(pedidoDaAcao('release', { pr: 1171, caixa: 'staging', raia: 'BETA' }).pedido, '/jp:flow train staging --only 1171 --session');
  assert.equal(pedidoDaAcao('release', { pr: 1150, caixa: 'production', raia: 'BETA' }).titulo, 'Publicar #1150 em Production · BETA');
  assert.deepEqual(pedidoDaAcao('train', { caixa: 'production', n: 2, raia: 'BETA' }), { modo: 'publicacao', pedido: '/jp:flow train production --session', titulo: 'Train Production · BETA (2)' });
  assert.equal(pedidoDaAcao('login', { maquinaNome: 'vps-dev' }).titulo, 'Login do Dev-flow · vps-dev');
  assert.equal(pedidoDaAcao('login', {}).modo, 'livre');
});

test('acoesDoPedido: a Change tem de estar na caixa; os números do comando pela tabela', () => {
  assert.deepEqual(acoesDoPedido(RAIA, { acao: 'review', prs: [1018, 1016] }, LEITURA).map((a) => [a.pr, a.change]), [[1015, 1016], [1017, 1018]], 'na ordem da caixa');
  assert.equal(acoesDoPedido(RAIA, { acao: 'release', caixa: 'staging', prs: [1172] }, LEITURA)[0].pr, 1171);
  assert.equal(acoesDoPedido(RAIA, { acao: 'release', caixa: 'production', prs: [1150] }, LEITURA)[0].pr, 1150);
});

test('acoesDoPedido: as recusas', () => {
  const recusa = (corpo, leitura = LEITURA) => { try { acoesDoPedido(RAIA, corpo, leitura); return null; } catch (e) { return [e.status, e.message]; } };
  assert.deepEqual(recusa({ acao: 'review', prs: [9999] }), [409, 'a Change saiu da caixa; meça de novo']);
  assert.deepEqual(recusa({ acao: 'apagar' }), [400, 'ação desconhecida']);
  assert.deepEqual(recusa({ acao: 'release', caixa: 'revisar', prs: [1016] }), [400, 'caixa inválida para a ação']);
  assert.deepEqual(recusa({ acao: 'release', caixa: 'staging', prs: [1172, 1170] }), [400, 'a ação pede um PR']);
  assert.deepEqual(recusa({ acao: 'conferir', caixa: 'staging', prs: [1172] }), [409, 'a Change não está em Espera']);
  assert.deepEqual(recusa({ acao: 'train', caixa: 'staging' }, null), [409, 'a raia ainda não foi medida']);
  assert.deepEqual(recusa({ acao: 'login', maquina: 'vps-b' }), [409, 'a raia não tem o clone nesta máquina']);
  assert.equal(recusa({ acao: 'train', caixa: 'production' }), null);
});

test('bloqueio: os passos vivos e a Train da Mesa', () => {
  const train = { id: 'p1', passo: 'train', ambiente: 'staging', login: 'outro', maquina: 'vps-dev' };
  const review = { id: 'p2', passo: 'review', pr: 1015, login: 'batista', maquina: 'notebook' };
  const base = { passos: [train, review], ativas: [], maquinas: MAQUINAS };
  assert.equal(bloqueio({ acao: 'release', chave: 'esteira-hml' }, base), 'Train de Staging viva na vps-dev');
  assert.equal(bloqueio({ acao: 'train', chave: 'esteira-prod' }, base), 'Train de Staging viva na vps-dev');
  assert.equal(bloqueio({ acao: 'review', pr: 1015, chave: 'review-1015' }, base), 'em review por @batista na notebook');
  assert.equal(bloqueio({ acao: 'review', pr: 1017, chave: 'review-1017' }, base), null);
  assert.equal(bloqueio({ id: 'b', acao: 'review', pr: 1017, chave: 'review-1017' }, { ...base, ativas: [{ id: 'a', chave: 'review-1017' }] }), 'já pedida pela Mesa');
  assert.equal(bloqueio({ id: 'b', acao: 'train', chave: 'esteira-prod' }, { passos: [], ativas: [{ id: 'a', chave: 'esteira-hml' }], maquinas: MAQUINAS }), 'Train de Staging pedida pela Mesa');
});

test('release como Ação: registrada antes da sessão de Publicação, com o selo "subindo para Staging" desde o clique', async () => {
  const app = montar();
  const r = await app.acoes.pedir({ raia: 'BETA', acao: 'release', caixa: 'staging', prs: [1172] });
  assert.deepEqual(app.abertas.map((o) => [o.titulo, o.modo, o.modelo, o.maquina, o.pasta, o.pedido]),
    [['Publicar #1171 em Staging · BETA', 'publicacao', 'sonnet', 'mac', '/m/jaguar-beta', '/jp:flow train staging --only 1171 --session']]);
  assert.deepEqual(r.acoes.map((a) => [a.tipo, a.estado, a.efeito, a.changes]), [['release', 'executando', 'subindo para Staging', [{ change: 1172, pr: 1171 }]]]);
  assert.deepEqual(app.banco.historicoDaAcao(r.acoes[0].id).map((e) => e.para), ['registrada', 'executando']);
  assert.deepEqual(app.registradas.map((l) => [l.evento, l.raia, l.acao, l.sessao, l.maquina, l.msg]), [
    ['acao.transicao', 'BETA', r.acoes[0].id, undefined, null, 'release: → registrada'], // a máquina sai da Escolha depois,
    ['acao.transicao', 'BETA', r.acoes[0].id, 's1', 'mac', 'release: registrada → executando'],
  ], 'cada transição vai ao log com o contexto');
  assert.ok(app.registradas.every((l) => l.porque), 'e o porquê');
  assert.equal(app.acoes.fimPorFora('s1'), true);
  app.acoes.aoMudarSessao(...stop(app.store.sessoes.s1));
  assert.deepEqual([app.conferidas, app.pedidas], [[r.acoes[0].id], [['BETA', 'passos']]]);
});

test('Train como Ação: uma Change por linha livre da caixa, cada uma com o PR do ambiente; a Train da Mesa segura outra', async () => {
  const app = montar();
  const r = await app.acoes.pedir({ raia: 'BETA', acao: 'train', caixa: 'production' });
  assert.deepEqual(r.acoes.map((a) => [a.titulo, a.efeito, a.changes]), [['Train Production · BETA (2)', 'subindo para Production', [{ change: 1150, pr: 1150 }, { change: 1152, pr: 1152 }]]]);
  assert.equal(app.abertas[0].pedido, '/jp:flow train production --session');
  const e1 = await erroDe(app.acoes.pedir({ raia: 'BETA', acao: 'train', caixa: 'production' }));
  assert.deepEqual([e1.status, e1.message, e1.acao.id], [409, 'esta Ação já está em curso', r.acoes[0].id]);
  const e2 = await erroDe(app.acoes.pedir({ raia: 'BETA', acao: 'release', caixa: 'staging', prs: [1172] }));
  assert.deepEqual([e2.status, e2.message], [409, 'Train de Production pedida pela Mesa'], 'uma Train por repositório');
  // Em Divergência, a Train não segura mais a esteira.
  app.banco.transitarAcao(r.acoes[0].id, { estado: 'divergencia', motivo: 'x' }, { em: 2_000, de: 'executando', para: 'divergencia', porQue: 'x' });
  const staging = await app.acoes.pedir({ raia: 'BETA', acao: 'train', caixa: 'staging', maquina: 'vps-dev' });
  assert.deepEqual(staging.acoes.map((a) => [a.caixa, a.changes]), [['staging', [{ change: 1172, pr: 1171 }]]], 'a em Espera fica de fora');
});

test('a sessão parada da Ação conta no menu e a pergunta dela (o OK da Train) vai no Andamento', async () => {
  const app = montar();
  await app.acoes.pedir({ raia: 'BETA', acao: 'train', caixa: 'staging', maquina: 'vps-dev' });
  assert.equal(app.acoes.paradas(), 0, 'trabalhando não conta');
  app.store.sessoes.s1.status = 'idle';
  assert.equal(app.acoes.paradas(), 1);
  assert.equal(app.acoes.andamentoDaRaia(RAIA)[0].pergunta, null);
  const questions = [{ question: 'Sigo?', options: [{ label: 'Sim' }] }];
  app.pedidosDe.s1 = [{ id: 'p0', kind: 'permission' }, { id: 'p1', kind: 'question', questions }];
  assert.deepEqual(app.acoes.andamentoDaRaia(RAIA)[0].pergunta, { id: 'p1', questions }, 'só a de pergunta, não a permissão de ferramenta');
});

test('reexecutar o Pipeline (#126): grava a Ação antes do POST no Woodpecker e guarda o número novo em changes', async () => {
  const app = montar();
  const r = await app.acoes.pedir({ raia: 'BETA', acao: 'reexecutar_pipeline', caixa: 'staging', prs: [1172] });
  assert.deepEqual(r.acoes.map((a) => [a.tipo, a.estado, a.change, a.pr, a.maquina, a.efeito]), [['reexecutar_pipeline', 'confirmando', 1172, 1171, 'mac', 'Pipeline rodando de novo']]);
  assert.deepEqual(app.reexecutadas, [[EXECUCAO, [['reexecutar_pipeline', 'executando']]]], 'o POST vai com a Ação já gravada');
  assert.deepEqual(r.acoes[0].changes, [{ change: 1172, pr: 1171, execucao: { numero: 18, url: 'https://ci.example.com/repos/5/pipeline/18' } }]);
  assert.deepEqual(app.abertas, [], 'sem sessão');
  const vista = app.acoes.verAcao(r.acoes[0].id);
  assert.deepEqual(vista.historico.map((e) => e.para), ['registrada', 'executando', 'confirmando']);
  assert.match(vista.esperado, /#18 do Pipeline verde e o deploy_staging do #1172/);
});

test('reexecutar o Pipeline (#126): sem token, 409 sem gravar; o Woodpecker que recusa e a Ficha sem execução viram Divergência', async () => {
  const sem = montar();
  sem.woodpecker.token = false;
  const e = await erroDe(sem.acoes.pedir({ raia: 'BETA', acao: 'reexecutar_pipeline', caixa: 'staging', prs: [1172] }));
  assert.deepEqual([e.status, e.message], [409, 'sem o token do Woodpecker nos Ajustes']);
  assert.equal(sem.banco.acoesEmCurso().length, 0);

  const recusa = montar();
  recusa.woodpecker.falha = 'o token do Woodpecker venceu; troque nos Ajustes';
  const e2 = await erroDe(recusa.acoes.pedir({ raia: 'BETA', acao: 'reexecutar_pipeline', caixa: 'production', prs: [1150] }));
  assert.deepEqual([e2.status, e2.message], [502, 'o token do Woodpecker venceu; troque nos Ajustes']);
  const [div] = recusa.banco.acoesEmCurso();
  assert.deepEqual([div.estado, div.changes[0].pr], ['divergencia', 1150], 'em Production, o PR de PROD');
  assert.equal(recusa.divergencias.length, 1);

  const semExecucao = montar();
  semExecucao.medicao.ficha = async () => ({ obs: { prs: [] } });
  const e3 = await erroDe(semExecucao.acoes.pedir({ raia: 'BETA', acao: 'reexecutar_pipeline', caixa: 'staging', prs: [1172] }));
  assert.deepEqual([e3.status, e3.message], [502, 'o #1171 não tem execução do Pipeline na Ficha']);
  assert.equal(semExecucao.reexecutadas.length, 0);
});

test('reexecutar código antigo é recusado antes de gravar: nenhuma Ação, nenhuma Divergência', async () => {
  const app = montar();
  app.woodpecker.motivo = 'a branch staging já tem a execução #19, mais nova';
  const e = await erroDe(app.acoes.pedir({ raia: 'BETA', acao: 'reexecutar_pipeline', caixa: 'staging', prs: [1172] }));
  assert.deepEqual([e.status, e.message], [409, app.woodpecker.motivo]);
  assert.deepEqual([app.banco.acoesEmCurso().length, app.reexecutadas.length, app.divergencias.length], [0, 0, 0]);
});

test('revisar todas (crit. 16): 13 PRs viram 13 Ações; 4 por máquina executam, 5 aguardam; a encerrada puxa a mais antiga', async () => {
  const app = montar();
  const r = await app.acoes.pedir({ raia: 'BETA', acao: 'review', prs: LEITURA.grupos.revisar.map((l) => l.prod) });
  assert.deepEqual([r.abertas.length, r.esperando, r.acoes.length], [8, 5, 13]);
  assert.deepEqual(app.abertas.map((o) => o.maquina).sort(), ['mac', 'mac', 'mac', 'mac', 'vps-dev', 'vps-dev', 'vps-dev', 'vps-dev']);
  const andamento = app.acoes.andamentoDaRaia(RAIA);
  assert.deepEqual(andamento.filter((a) => a.estado === 'aguardando').map((a) => [a.change, a.motivo]),
    [1032, 1034, 1036, 1038, 1040].map((c) => [c, 'aguardando máquina livre']));
  assert.deepEqual([andamento[0].titulo, andamento[0].sessionId, andamento[0].situacao, andamento[0].efeito], ['Review #1015 · BETA', 's1', 'working', 'em revisão']);
  app.store.sessoes.s3.status = 'ended';
  app.acoes.aoMudarSessao({ id: 's3', status: 'idle' }, { id: 's3', status: 'ended' }, { hook_event_name: 'SessionEnd' });
  await app.acoes.ocioso();
  assert.equal(app.abertas.at(-1).titulo, 'Review #1031 · BETA');
  assert.equal(app.acoes.andamentoDaRaia(RAIA).filter((a) => a.estado === 'aguardando').length, 4);
});

test('bloqueio (crit. 17): a Train viva recusa release e train; a mesma chave duas vezes; com vários, as bloqueadas voltam', async () => {
  const app = montar({ passos: [
    { id: 't', passo: 'train', ambiente: 'staging', login: 'outro', maquina: 'vps-dev' },
    { id: 'r', passo: 'review', pr: 1017, login: 'batista', maquina: 'mac' },
  ] });
  const e1 = await erroDe(app.acoes.pedir({ raia: 'BETA', acao: 'release', caixa: 'staging', prs: [1172] }));
  assert.deepEqual([e1.status, e1.message], [409, 'Train de Staging viva na vps-dev']);
  const e2 = await erroDe(app.acoes.pedir({ raia: 'BETA', acao: 'train', caixa: 'production' }));
  assert.equal(e2.message, 'Train de Staging viva na vps-dev');
  const r = await app.acoes.pedir({ raia: 'BETA', acao: 'review', prs: [1016, 1018] });
  assert.deepEqual(r.recusadas, [{ pr: 1018, motivo: 'em review por @batista no Mac' }]);
  const e3 = await erroDe(app.acoes.pedir({ raia: 'BETA', acao: 'review', prs: [1016] }));
  assert.deepEqual([e3.status, e3.message, e3.acao.change, e3.acao.efeito], [409, 'esta Ação já está em curso', 1016, 'em revisão']);
  app.medicao.fora = true;
  const e4 = await erroDe(app.acoes.pedir({ raia: 'BETA', acao: 'descartar_registro', alvo: 'r' }));
  assert.deepEqual([e4.status, e4.message], [409, 'o Dev-flow não respondeu; os ▶ voltam quando ele responder'], 'o descarte do registro precisa ler o passo');
  assert.equal(app.abertas.length, 1);
});

test('Dev-flow fora (crit. 6): a Ação nova fica aguardando com o motivo e só abre quando ele volta, conferindo o bloqueio', async () => {
  const app = montar();
  app.medicao.fora = true;
  const r = await app.acoes.pedir({ raia: 'BETA', acao: 'review', prs: [1016, 1018] });
  assert.deepEqual(r.acoes.map((a) => [a.change, a.estado, a.motivo]), [
    [1016, 'aguardando', 'o Dev-flow não respondeu: a Ação abre quando ele voltar'],
    [1018, 'aguardando', 'o Dev-flow não respondeu: a Ação abre quando ele voltar'],
  ]);
  assert.deepEqual([r.esperando, app.abertas.length], [2, 0]);
  await app.acoes.tentarEspera();
  assert.equal(app.abertas.length, 0, 'segue fora: nada abre');
  // Enquanto estava fora, alguém abriu o review do #1018 por fora da Mesa.
  app.medicao.fora = false;
  app.estado.passos = [{ id: 'p', passo: 'review', pr: 1017, login: 'batista', maquina: 'vps-dev' }];
  await app.acoes.tentarEspera();
  const [a1, a2] = r.acoes.map((a) => app.banco.lerAcao(a.id));
  assert.deepEqual([a1.estado, app.abertas.map((o) => o.pedido)], ['executando', ['/jp:pr-review 1015 --session']]);
  assert.deepEqual([a2.estado, a2.motivo], ['divergencia', 'em review por @batista na vps-dev']);
});

test('Dev-flow fora: o descarte do rascunho espera; o script que sai com 3 volta a aguardando; a que esperava máquina também espera', async () => {
  const app = montar({ rascunhos: [{ pr: 1015, maquina: 'mac' }] });
  app.medicao.fora = true;
  const r = await app.acoes.pedir({ raia: 'BETA', acao: 'descartar_rascunho', prs: [1016] });
  assert.deepEqual(r.acoes.map((a) => [a.estado, a.motivo]), [['aguardando', 'o Dev-flow não respondeu: a Ação abre quando ele voltar']]);
  assert.deepEqual(app.rodadas, [], 'o script não rodou');
  // Os passos voltam, mas o script ainda sai com 3: nada de Divergência, ela espera de novo.
  app.medicao.fora = false;
  app.medicao.falhaDe = { descartar_rascunho: Object.assign(new Error('fora'), { tipo: 'fora' }) };
  await app.acoes.tentarEspera();
  const a = app.banco.lerAcao(r.acoes[0].id);
  assert.deepEqual([a.estado, a.motivo, app.divergencias.length], ['aguardando', 'o Dev-flow não respondeu: a Ação abre quando ele voltar', 0]);
  app.medicao.falhaDe = null;
  await app.acoes.tentarEspera();
  assert.equal(app.banco.lerAcao(a.id).estado, 'confirmando');
  // A que esperava máquina livre não abre com o Dev-flow fora: passa a esperar por ele.
  const cheia = await app.acoes.pedir({ raia: 'BETA', acao: 'review', prs: [1018, 1020, 1022, 1024, 1026, 1028, 1030, 1032, 1034] });
  const esperando = cheia.acoes.find((x) => x.estado === 'aguardando');
  assert.equal(esperando.motivo, 'aguardando máquina livre');
  for (const s of Object.values(app.store.sessoes)) s.status = 'ended';
  app.medicao.fora = true;
  await app.acoes.tentarEspera();
  assert.deepEqual([app.banco.lerAcao(esperando.id).estado, app.banco.lerAcao(esperando.id).motivo], ['aguardando', 'o Dev-flow não respondeu: a Ação abre quando ele voltar']);
});

test('Dev-flow fora: na volta, o review que ganhou rascunho enquanto isso não abre (o rascunho confirmaria sem a Ação)', async () => {
  const app = montar();
  app.medicao.fora = true;
  const r = await app.acoes.pedir({ raia: 'BETA', acao: 'review', prs: [1016] });
  app.medicao.fora = false;
  app.estado.rascunhos = [{ pr: 1015, maquina: 'mac' }];
  await app.acoes.tentarEspera();
  const a = app.banco.lerAcao(r.acoes[0].id);
  assert.deepEqual([a.estado, a.motivo, app.abertas.length], ['divergencia', 'o review já tem rascunho; publique ou descarte antes', 0]);
});

test('login vencido (crit. 18): as ações só vão ao Mac; o login abre uma Livre na vps-dev', async () => {
  const app = montar({ logins: { mac: { estado: 'ok', login: 'eu' }, 'vps-dev': { estado: 'vencido' } } });
  const r = await app.acoes.pedir({ raia: 'BETA', acao: 'review', prs: [1016, 1018, 1020, 1022, 1024, 1026, 1028, 1030] });
  assert.deepEqual([r.abertas.length, r.esperando], [4, 4]);
  assert.ok(app.abertas.every((o) => o.maquina === 'mac'));
  const login = await app.acoes.pedir({ raia: 'BETA', acao: 'login', maquina: 'vps-dev' });
  assert.deepEqual(app.abertas.slice(-1).map((o) => [o.titulo, o.modo, o.modelo, o.maquina, o.pedido, o.pasta]),
    [['Login do Dev-flow · vps-dev', 'livre', 'sonnet', 'vps-dev', '/jp:devflow login', '/home/dev/projects/jaguar-beta']]);
  assert.deepEqual(login.acoes.map((a) => [a.tipo, a.estado, a.efeito, a.maquina]), [['login', 'executando', 'entrando', 'vps-dev']], 'na máquina pedida, mesmo vencida');
  const e = await erroDe(app.acoes.pedir({ raia: 'BETA', acao: 'login', maquina: 'vps-dev' }));
  assert.equal(e.message, 'esta Ação já está em curso');
});

test('descartar_registro vira Ação (crit. 19): o registro seu na máquina, o de outro no Dev-flow pelo Mac; valida quando o passo some', async () => {
  const app = montar({
    logins: { mac: { login: 'eu' }, 'vps-dev': { login: 'eu' } },
    passos: [
      { id: 'meu', passo: 'train', ambiente: 'staging', login: 'eu', maquina: 'vps-dev' },
      { id: 'dele', passo: 'review', pr: 1015, login: 'outro', maquina: 'notebook' },
    ],
  });
  const [meu] = (await app.acoes.pedir({ raia: 'BETA', acao: 'descartar_registro', alvo: 'meu' })).acoes;
  const [dele] = (await app.acoes.pedir({ raia: 'BETA', acao: 'descartar_registro', alvo: 'dele' })).acoes;
  assert.deepEqual(app.rodadas, [
    ['vps-dev', 'descartar_registro', { chave: 'esteira-hml' }],
    ['mac', 'descartar_passo', { id: 'dele' }],
  ]);
  assert.deepEqual([meu.estado, meu.efeito, meu.maquina, meu.titulo], ['confirmando', 'sem registro', 'vps-dev', 'Descartar o registro esteira-hml · BETA']);
  assert.deepEqual([dele.estado, dele.change, dele.maquina], ['confirmando', 1015, 'mac']);
  assert.deepEqual(app.banco.historicoDaAcao(meu.id).map((h) => h.para), ['registrada', 'executando', 'confirmando']);
  assert.deepEqual(app.pedidas.filter(([, t]) => t === 'passos').length, 2, 'a raia relê as Sessões de passo');
  const igual = await erroDe(app.acoes.pedir({ raia: 'BETA', acao: 'descartar_registro', alvo: 'meu' }));
  assert.deepEqual([igual.status, igual.acao.id], [409, meu.id], 'o pedido igual dá 409 com a Ação em curso');
  assert.equal((await erroDe(app.acoes.pedir({ raia: 'BETA', acao: 'descartar_registro', alvo: 'sumiu' }))).status, 409);
  // Descartado o registro da Train, a train nova abre.
  app.estado.passos = [];
  const r = await app.acoes.pedir({ raia: 'BETA', acao: 'train', caixa: 'staging' });
  assert.equal(r.abertas.length, 1);
  assert.equal(app.abertas.at(-1).titulo, 'Train Staging · BETA (1)');
});

test('descartar_rascunho vira Ação: o rascunho na máquina dele, pela Change ou pelo PR do rascunho (as sobras); a recusa vira Divergência', async () => {
  const app = montar({ rascunhos: [{ pr: 1163, maquina: 'vps-dev' }, { pr: 1015, maquina: 'mac' }] });
  const r = await app.acoes.pedir({ raia: 'BETA', acao: 'descartar_rascunho', prs: [1163, 1016] });
  assert.deepEqual(app.rodadas, [['vps-dev', 'descartar_rascunho', { pr: 1163 }], ['mac', 'descartar_rascunho', { pr: 1015 }]]);
  assert.deepEqual(r.acoes.map((a) => [a.tipo, a.estado, a.change, a.pr, a.maquina, a.efeito]), [
    ['descartar_rascunho', 'confirmando', 1163, 1163, 'vps-dev', 'sem rascunho'],
    ['descartar_rascunho', 'confirmando', 1016, 1015, 'mac', 'sem rascunho'],
  ]);
  assert.equal((await erroDe(app.acoes.pedir({ raia: 'BETA', acao: 'descartar_rascunho', prs: [77] }))).message, 'o rascunho não está em nenhuma máquina; meça de novo');

  const recusa = montar({ rascunhos: [{ pr: 1163, maquina: 'vps-dev' }] });
  recusa.medicao.falhaDe = { descartar_rascunho: Object.assign(new Error('o rascunho está travado'), { tipo: 'recusa' }) };
  const e = await erroDe(recusa.acoes.pedir({ raia: 'BETA', acao: 'descartar_rascunho', prs: [1163] }));
  assert.deepEqual([e.status, e.message], [502, 'o Dev-flow recusou: o rascunho está travado']);
  assert.deepEqual(recusa.banco.acoesEmCurso().map((a) => [a.tipo, a.estado]), [['descartar_rascunho', 'divergencia']]);
});

test('cancelar (POST /api/mesa/acao/<id>/cancelar): só a Ação aguardando; 404 e 409 nos outros casos', async () => {
  const app = montar();
  for (let i = 0; i < 8; i += 1) await app.acoes.pedir({ raia: 'BETA', acao: 'review', prs: [1016 + 2 * i] });
  const [aguardando] = (await app.acoes.pedir({ raia: 'BETA', acao: 'review', prs: [1040] })).acoes;
  assert.equal(aguardando.estado, 'aguardando');
  assert.deepEqual([app.acoes.cancelar(aguardando.id).estado], ['cancelada']);
  assert.equal(app.banco.lerAcao(aguardando.id).estado, 'cancelada');
  const executando = app.banco.acoesEmCurso().find((a) => a.estado === 'executando');
  assert.equal(erroSync(() => app.acoes.cancelar(executando.id)).status, 409);
  assert.equal(erroSync(() => app.acoes.cancelar('nao-existe')).status, 404);
});

test('▶ Publicar review (review feito fora da Mesa): a Ação abre a sessão --publish na máquina do rascunho', async () => {
  const app = montar({ rascunhos: [{ pr: 1015, maquina: 'vps-dev', veredito: 'review' }] });
  const [a] = (await app.acoes.pedir({ raia: 'BETA', acao: 'publicar_review', prs: [1016] })).acoes;
  assert.deepEqual([a.tipo, a.estado, a.maquina, a.efeito], ['publicar_review', 'executando', 'vps-dev', 'mudança pedida']);
  assert.deepEqual([app.abertas.at(-1).pedido, app.abertas.at(-1).maquina, app.abertas.at(-1).modo], ['/jp:pr-review 1015 --publish', 'vps-dev', 'revisao']);
});

test('modelo: PAINEL_MESA_MODELO vale para Revisão e Publicação; conferir pede ao jp; a falha ao abrir cancela', async () => {
  const app = montar({ modelo: 'haiku' });
  await app.acoes.pedir({ raia: 'BETA', acao: 'review', prs: [1016] });
  await app.acoes.pedir({ raia: 'BETA', acao: 'conferir', caixa: 'staging', prs: [1170] });
  await app.acoes.pedir({ raia: 'BETA', acao: 'conferir_todas', caixa: 'staging' });
  assert.deepEqual(app.abertas.map((o) => [o.modelo, o.modo, o.pedido, o.titulo]), [
    ['haiku', 'revisao', '/jp:pr-review 1015 --session', 'Review #1015 · BETA'],
    ['haiku', 'publicacao', '/jp:flow check-wait --pr 1170', 'Conferir a Espera #1170 · BETA'],
    ['haiku', 'publicacao', 'confira 1170', 'Conferir a Espera (1) · BETA'],
  ]);
  const falha = montar({ falhaAbrir: 'não achei o comando claude' });
  const e = await erroDe(falha.acoes.pedir({ raia: 'BETA', acao: 'review', prs: [1016] }));
  assert.deepEqual([e.status, e.message], [502, 'não achei o comando claude']);
  assert.deepEqual(falha.banco.acoesEmCurso().map((a) => [a.estado, a.motivo]), [['divergencia', 'não achei o comando claude']], 'gravada antes de abrir');
  assert.deepEqual(app.acoes.andamentoDaRaia(RAIA).filter((a) => a.tipo.startsWith('conferir')).map((a) => [a.efeito, a.changes]),
    [['conferindo a linha', [{ change: 1170, pr: 1170 }]], ['conferindo a linha', [{ change: 1170, pr: 1170 }]]]);
});

test('textoDaDecisao: publicar, trocar e descartar escrevem o que a sessão de review espera (Desvio 16)', () => {
  assert.equal(aprovado('approved'), true);
  assert.equal(aprovado('aprovado'), true);
  assert.equal(aprovado('review'), false);
  assert.equal(textoDaDecisao('publicar', { pr: 1015, veredito: 'approved' }), 'OK pela Mesa: publique o review do #1015 como está no rascunho (aprovado) e feche o passo.');
  assert.match(textoDaDecisao('publicar', { pr: 1015, veredito: 'review' }), /\(pedindo mudanças\)/);
  assert.match(textoDaDecisao('trocar', { pr: 1015, veredito: 'approved' }), /para pedindo mudanças \(os achados voltam ao autor\)/);
  assert.match(textoDaDecisao('trocar', { pr: 1015, veredito: 'review' }), /para aprovado \(os achados ficam como sugestão/);
  assert.match(textoDaDecisao('descartar', { pr: 1015 }), /rascunho\.sh discard 1015.*session\.sh close review-1015/);
});

test('decidirReview: o texto vai à sessão do review da Mesa; sem review, sem rascunho ou sem sessão, 409', async () => {
  const app = montar();
  assert.equal((await erroDe(app.acoes.decidirReview({ raia: 'BETA', pr: 1016, decisao: 'publicar' }))).status, 409, 'nenhum review da Mesa');
  await app.acoes.pedir({ raia: 'BETA', acao: 'review', prs: [1016] });
  assert.equal((await erroDe(app.acoes.decidirReview({ raia: 'BETA', pr: 1016, decisao: 'publicar' }))).message, 'o rascunho ainda não está pronto; meça de novo');
  app.estado.rascunhos = [{ pr: 1015, veredito: 'approved', achados: 0, maquina: 'mac' }];
  assert.equal((await erroDe(app.acoes.decidirReview({ raia: 'BETA', pr: 1016, decisao: 'xingar' }))).status, 400);
  const [review] = app.banco.acoesEmCurso();
  const r = await app.acoes.decidirReview({ raia: 'BETA', pr: 1016, decisao: 'publicar' });
  assert.deepEqual([r.sessionId, r.entrega], ['s1', 'delivered']);
  assert.deepEqual(app.enviadas, [['s1', textoDaDecisao('publicar', { pr: 1015, veredito: 'approved' })]]);
  // A decisão vira a Ação publicar_review, confirmada pelo evento de review; o review, com o rascunho pronto, valida.
  assert.equal(app.banco.lerAcao(review.id).estado, 'validada');
  const [a] = app.banco.acoesEmCurso();
  assert.deepEqual([a.tipo, a.estado, a.maquina, a.changes, a.comando], ['publicar_review', 'confirmando', 'mac', [{ change: 1016, pr: 1015 }], app.enviadas[0][1]]);
  assert.deepEqual(r.acoes.map((x) => [x.id, x.efeito]), [[a.id, 'aprovada']]);
  assert.deepEqual(app.banco.historicoDaAcao(a.id).map((h) => h.porQue), [
    'pedida por você no Mac', 'a decisão foi à sessão do review na máquina mac', 'a sessão do review recebeu a decisão; esperando o Dev-flow',
  ]);
  assert.equal((await erroDe(app.acoes.decidirReview({ raia: 'BETA', pr: 1016, decisao: 'descartar' }))).status, 409, 'já decidido');

  const outro = montar();
  await outro.acoes.pedir({ raia: 'BETA', acao: 'review', prs: [1016] });
  outro.estado.rascunhos = [{ pr: 1015, veredito: 'approved', achados: 0, maquina: 'mac' }];
  outro.banco.encerrarSessao('s1', 2_000);
  assert.match((await erroDe(outro.acoes.decidirReview({ raia: 'BETA', pr: 1016, decisao: 'descartar' }))).message, /Publicar review/);
});

test('decidirReview: com a sessão parada numa pergunta, o OK vai como a resposta dela, não como mensagem na fila', async () => {
  const app = montar();
  await app.acoes.pedir({ raia: 'BETA', acao: 'review', prs: [1016] });
  app.estado.rascunhos = [{ pr: 1015, veredito: 'approved', achados: 0, maquina: 'mac' }];
  // O #1250: o review terminou perguntando "Publico?", e a mensagem da Mesa ficou na fila sem ninguém ler.
  const pergunta = { question: 'Review do #1015 pronta: veredito APROVADO. Publico no #1015?', kind: 'choice', multiSelect: false, options: [{ label: 'Publicar (Recommended)' }, { label: 'Não publicar agora' }] };
  app.pedidosDe.s1 = [{ id: 'q1', kind: 'question', questions: [pergunta] }];
  const r = await app.acoes.decidirReview({ raia: 'BETA', pr: 1016, decisao: 'publicar' });
  const texto = textoDaDecisao('publicar', { pr: 1015, veredito: 'approved' });
  assert.equal(r.entrega, 'respondida');
  assert.deepEqual(app.respondidas, [['q1', { [pergunta.question]: texto }]]);
  assert.deepEqual(app.enviadas, [], 'nada na fila');
  const [a] = app.banco.acoesEmCurso();
  assert.equal(app.banco.historicoDaAcao(a.id).at(-1).porQue, 'a decisão respondeu a pergunta da sessão do review; esperando o Dev-flow');

  // No meio de um turno, a mensagem entra na fila, e a Ação diz isso em vez de "recebeu".
  const ocupada = montar();
  await ocupada.acoes.pedir({ raia: 'BETA', acao: 'review', prs: [1016] });
  ocupada.estado.rascunhos = [{ pr: 1015, veredito: 'approved', achados: 0, maquina: 'mac' }];
  ocupada.motor.enviar = async (id, t) => { ocupada.enviadas.push([id, t]); return 'queued'; };
  await ocupada.acoes.decidirReview({ raia: 'BETA', pr: 1016, decisao: 'publicar' });
  const [b] = ocupada.banco.acoesEmCurso();
  assert.equal(ocupada.banco.historicoDaAcao(b.id).at(-1).porQue, 'a decisão entrou na fila da sessão do review, no meio de um turno; esperando o Dev-flow');
});

test('o review: descartar pela Mesa vira descartar_rascunho e cancela o review; trocar publica com o outro veredito', async () => {
  const app = montar();
  const [review] = (await app.acoes.pedir({ raia: 'BETA', acao: 'review', prs: [1016] })).acoes;
  app.estado.rascunhos = [{ pr: 1015, veredito: 'approved', achados: 0, maquina: 'mac' }];
  await app.acoes.decidirReview({ raia: 'BETA', pr: 1016, decisao: 'descartar' });
  assert.equal(app.banco.lerAcao(review.id).estado, 'cancelada');
  assert.deepEqual(app.banco.acoesEmCurso().map((a) => [a.tipo, a.estado, a.comando]), [['descartar_rascunho', 'confirmando', textoDaDecisao('descartar', { pr: 1015 })]]);
  assert.deepEqual(app.rodadas, [], 'quem descarta é a sessão do review');

  const trocar = montar();
  await trocar.acoes.pedir({ raia: 'BETA', acao: 'review', prs: [1016] });
  trocar.estado.rascunhos = [{ pr: 1015, veredito: 'approved', achados: 0, maquina: 'mac' }];
  const r = await trocar.acoes.decidirReview({ raia: 'BETA', pr: 1016, decisao: 'trocar' });
  assert.deepEqual(r.acoes.map((a) => [a.tipo, a.efeito]), [['publicar_review', 'mudança pedida']]);
});

test('o review: a Divergência não segura o ▶ (refazer); a registrada de uma queda volta', async () => {
  const app = montar();

  const [velha] = (await app.acoes.pedir({ raia: 'BETA', acao: 'review', prs: [1016] })).acoes;
  app.acoes.aplicar(velha.id, { tipo: 'falhou', texto: 'a pasta sumiu' });
  const [nova] = (await app.acoes.pedir({ raia: 'BETA', acao: 'review', prs: [1016] })).acoes;
  assert.deepEqual([app.banco.lerAcao(velha.id).estado, app.banco.lerAcao(nova.id).refeitaDe, nova.estado], ['resolvida', velha.id, 'executando']);
});

test('a Train que roda em segundo plano (o run do jp vivo) não é parada: some da sua vez e o Andamento sabe', async () => {
  const app = montar();
  await app.acoes.pedir({ raia: 'BETA', acao: 'train', caixa: 'staging', maquina: 'vps-dev' });
  app.store.sessoes.s1.status = 'idle';
  app.medicao.saidaDe = { train_rodando: 'sim\n' };
  await app.acoes.tique();
  assert.deepEqual(app.rodadas.filter(([, c]) => c === 'train_rodando'), [['vps-dev', 'train_rodando', { ambiente: 'staging' }]]);
  assert.equal(app.acoes.paradas(), 0);
  assert.equal(app.acoes.andamentoDaRaia(RAIA)[0].emFundo, true);
  // O run terminou e a sessão continua ociosa: agora sim ela espera você.
  app.medicao.saidaDe = { train_rodando: 'nao\n' };
  await app.acoes.tique();
  assert.equal(app.acoes.paradas(), 1);
  assert.equal(app.acoes.andamentoDaRaia(RAIA)[0].emFundo, false);
});

test('review como Ação (crit. 1 e 2): gravada como registrada antes da sessão, com o histórico e o selo na resposta', async () => {
  const app = montar();
  const r = await app.acoes.pedir({ raia: 'BETA', acao: 'review', prs: [1016], aparelho: 'celular' });
  assert.equal(app.banco.demandasAbertas().length, 0, 'sem Demanda');
  const [a] = r.acoes;
  assert.deepEqual([a.estado, a.efeito, a.change, a.pr, a.quem, a.maquina, a.modelo, a.sessionId], ['executando', 'em revisão', 1016, 1015, 'celular', 'mac', 'opus', 's1']);
  assert.deepEqual(app.banco.historicoDaAcao(a.id).map((e) => [e.de, e.para, e.porQue]), [
    [null, 'registrada', 'pedida por você no celular'],
    ['registrada', 'executando', 'a sessão abriu na máquina mac'],
  ]);
  const gravada = app.banco.lerAcao(a.id);
  assert.deepEqual([gravada.comando, gravada.contexto.prod, gravada.caixa], ['/jp:pr-review 1015 --session', 1016, 'revisar']);
  assert.equal(app.acoes.fimPorFora('s1'), true, 'o terminou é da Ação, não da vigia');
  assert.ok(app.medicao.versao >= 2, 'cada mudança sobe a versão da Mesa');
  // O Stop da sessão da Ação pede a conferência já.
  app.acoes.aoMudarSessao(...stop(app.store.sessoes.s1));
  assert.deepEqual(app.conferidas, [a.id]);
});

test('review como Ação: a queda no meio da abertura deixa a Ação registrada; o rascunho de antes recusa o pedido', async () => {
  const app = montar();
  let pendurada;
  const acoes = createMesaAcoes({
    banco: app.banco, medicao: app.medicao, raias: () => [RAIA], maquinas: () => MAQUINAS,
    abrirSessaoDaAcao: () => new Promise((resolve) => { pendurada = resolve; }), escolher: () => 'mac', motor: {}, store: app.store,
    prompts: async () => ({}), agora: () => 1_000,
  });
  acoes.pedir({ raia: 'BETA', acao: 'review', prs: [1016] });
  await new Promise((res) => setImmediate(res));
  assert.ok(pendurada, 'a sessão está abrindo');
  assert.deepEqual(app.banco.acoesEmCurso().map((a) => [a.tipo, a.estado]), [['review', 'registrada']]);
  // O servidor volta (outro createMesaAcoes sobre o mesmo banco): a registrada órfã abre na próxima espera.
  const depois = createMesaAcoes({
    banco: app.banco, medicao: app.medicao, raias: () => [RAIA], maquinas: () => MAQUINAS,
    abrirSessaoDaAcao: async () => 's9', escolher: () => 'mac', motor: {}, store: app.store,
    prompts: async () => ({}), agora: () => 2_000,
  });
  await depois.tentarEspera();
  assert.deepEqual(app.banco.acoesEmCurso().map((a) => [a.estado, a.maquina]), [['executando', 'mac']]);
  const outra = montar({ rascunhos: [{ pr: 1017, maquina: 'mac' }] });
  const e = await erroDe(outra.acoes.pedir({ raia: 'BETA', acao: 'review', prs: [1018] }));
  assert.deepEqual([e.status, e.message], [409, 'o review já tem rascunho; publique ou descarte antes']);
  assert.deepEqual(outra.banco.acoesEmCurso(), []);
});

test('aplicar: a Ação validada pede a Fila da raia na hora; o fato sem efeito não grava', async () => {
  const app = montar();
  const { acoes: [a] } = await app.acoes.pedir({ raia: 'BETA', acao: 'review', prs: [1016] });
  assert.equal(app.acoes.aplicar(a.id, { tipo: 'leitura', confirmadas: [1016] }), null, 'executando não valida por leitura');
  app.acoes.aplicar(a.id, { tipo: 'sessaoFim' });
  app.acoes.aplicar(a.id, { tipo: 'leitura', confirmadas: [1016], contradiz: null });
  assert.equal(app.banco.lerAcao(a.id).estado, 'validada');
  assert.deepEqual(app.pedidas, [['BETA', 'tudo']]);
  assert.deepEqual(app.acoes.andamentoDaRaia(RAIA), [], 'a validada sai do Andamento');
  assert.equal(app.banco.historicoDaAcao(a.id).length, 4);
});

test('a Divergência gera um Aviso que abre a Ação; a validada não gera Aviso', async () => {
  const app = montar();
  const { acoes: [a] } = await app.acoes.pedir({ raia: 'BETA', acao: 'review', prs: [1016] });
  app.acoes.aplicar(a.id, { tipo: 'sessaoFim' });
  app.acoes.aplicar(a.id, { tipo: 'leitura', confirmadas: [1016], contradiz: null });
  assert.deepEqual(app.divergencias, [], 'validada: nenhum Aviso');
  const { acoes: [b] } = await app.acoes.pedir({ raia: 'BETA', acao: 'review', prs: [1018] });
  app.acoes.aplicar(b.id, { tipo: 'semRascunho' });
  assert.deepEqual(app.divergencias, [{ status: 'acao', name: 'Review #1017 · BETA', raia: 'BETA', acaoId: b.id }]);
  app.acoes.aplicar(b.id, { tipo: 'semRascunho' });
  assert.equal(app.divergencias.length, 1, 'o fato repetido não avisa de novo');
});

test('refazer: só da Divergência, com a Ação nova ligada; 404 e 409 nos outros casos', async () => {
  const app = montar();
  const { acoes: [a] } = await app.acoes.pedir({ raia: 'BETA', acao: 'review', prs: [1016] });
  assert.equal((await erroDe(app.acoes.refazer(a.id, 'mac'))).status, 409, 'executando');
  assert.equal((await erroDe(app.acoes.refazer('nada', 'mac'))).status, 404);
  app.acoes.aplicar(a.id, { tipo: 'semRascunho' });
  app.store.sessoes.s1.status = 'ended';
  const r = await app.acoes.refazer(a.id, 'celular');
  const [nova] = r.acoes;
  assert.deepEqual([app.banco.lerAcao(a.id).estado, nova.estado, app.banco.lerAcao(nova.id).refeitaDe, nova.quem], ['resolvida', 'executando', a.id, 'celular']);
  assert.equal(app.acoes.verAcao(a.id).refeitaPor, nova.id);
  assert.equal(app.acoes.verAcao(nova.id).refeitaDe, a.id);
});

test('resolver: só da Divergência e só com nota (400 sem ela, sem mudar nada)', async () => {
  const app = montar();
  const { acoes: [a] } = await app.acoes.pedir({ raia: 'BETA', acao: 'review', prs: [1016] });
  assert.equal(erroSync(() => app.acoes.resolver(a.id, 'subi à mão')).status, 409, 'executando');
  assert.equal(erroSync(() => app.acoes.resolver('nada', 'x')).status, 404);
  app.acoes.aplicar(a.id, { tipo: 'semRascunho' });
  assert.equal(erroSync(() => app.acoes.resolver(a.id, '   ')).status, 400);
  assert.equal(app.banco.lerAcao(a.id).estado, 'divergencia');
  const r = app.acoes.resolver(a.id, ' publiquei o review à mão ');
  assert.deepEqual([r.estado, r.nota], ['resolvida', 'publiquei o review à mão']);
  assert.equal(app.banco.historicoDaAcao(a.id).at(-1).porQue, 'dada por resolvida: publiquei o review à mão');
  assert.deepEqual(app.acoes.andamentoDaRaia(RAIA), []);
});

test('Investigar: só da Divergência; abre no Mac, no Modo Investigação (Opus), da Ação, com a skill e o retrato no pedido', async () => {
  const app = montar();
  const { acoes: [a] } = await app.acoes.pedir({ raia: 'BETA', acao: 'review', prs: [1016], maquina: 'vps-dev' });
  assert.equal((await erroDe(app.acoes.investigar(a.id))).status, 409, 'executando: nada a investigar');
  assert.equal((await erroDe(app.acoes.investigar('nada'))).status, 404);
  app.acoes.aplicar(a.id, { tipo: 'semRascunho' });
  const r = await app.acoes.investigar(a.id);
  const aberta = app.abertas.at(-1);
  assert.deepEqual([aberta.acao.id, aberta.maquina, aberta.pasta, aberta.modo, aberta.modelo], [a.id, 'mac', '/m/jaguar-beta', 'investigacao', 'opus']);
  assert.match(aberta.pedido, /^# Investigar uma Divergência/);
  assert.match(aberta.pedido, /regra sem_rascunho/);
  assert.match(aberta.pedido, /máquina vps-dev/);
  assert.match(aberta.pedido, /executando → divergencia: a sessão acabou sem rascunho do review/);
  assert.equal(r.sessionId, 's2');
  assert.equal(app.banco.lerAcao(a.id).estado, 'divergencia', 'investigar não sai da Divergência');
  // A sessão da Ação continua sendo a do review (o "ver a conversa"); a Investigação vem à parte.
  const v = app.acoes.verAcao(a.id);
  assert.deepEqual([v.sessionId, v.investigacao], ['s1', 's2']);
});

test('verAcao leva a recomendação da Investigação: a última que ela propôs, ou null', async () => {
  const app = montar();
  const { acoes: [a] } = await app.acoes.pedir({ raia: 'BETA', acao: 'review', prs: [1016] });
  app.acoes.aplicar(a.id, { tipo: 'semRascunho' });
  assert.equal(app.acoes.verAcao(a.id).recomendacao, null);
  const { sessionId } = await app.acoes.investigar(a.id);
  app.banco.gravarRecomendacao({ acaoId: a.id, sessaoId: sessionId, em: 10, saida: 'refazer', origem: 'maquina', causa: 'a vps caiu', porque: 'ssh' });
  app.banco.gravarRecomendacao({ acaoId: a.id, sessaoId: sessionId, em: 20, saida: 'resolver', origem: 'painel', causa: 'o Mac dormiu', nota: 'publicado', porque: 'o rascunho existe' });
  assert.deepEqual(app.acoes.verAcao(a.id).recomendacao, {
    saida: 'resolver', origem: 'painel', causa: 'o Mac dormiu', nota: 'publicado', porque: 'o rascunho existe', falta: null, em: 20, id: 2,
  });
});

test('dar por resolvida encerra a Investigação da Divergência, e só ela', async () => {
  const app = montar();
  const { acoes: [a] } = await app.acoes.pedir({ raia: 'BETA', acao: 'review', prs: [1016] });
  app.acoes.aplicar(a.id, { tipo: 'semRascunho' });
  const { sessionId } = await app.acoes.investigar(a.id);
  app.acoes.resolver(a.id, 'publiquei à mão');
  assert.deepEqual(app.encerradas, [sessionId], 'a sessão do review não é encerrada por aqui');
  assert.ok(app.banco.sessao(sessionId).encerradaEm);
  assert.equal(app.acoes.verAcao(a.id).investigacao, null);
});

test('tentar de novo encerra a Investigação, e a sessão nova recebe a causa e a evidência da última recomendação', async () => {
  const app = montar();
  const { acoes: [a] } = await app.acoes.pedir({ raia: 'BETA', acao: 'review', prs: [1016] });
  app.acoes.aplicar(a.id, { tipo: 'semRascunho' });
  app.store.sessoes.s1.status = 'ended';
  const { sessionId } = await app.acoes.investigar(a.id);
  app.banco.gravarRecomendacao({ acaoId: a.id, sessaoId: sessionId, em: 10, saida: 'resolver', origem: 'painel', causa: 'velha', nota: 'x', porque: 'velha' });
  app.banco.gravarRecomendacao({
    acaoId: a.id, sessaoId: sessionId, em: 20, saida: 'refazer', origem: 'maquina', causa: 'a vps-dev caiu no meio do review', porque: 'o rascunho de 09:45 existe na vps-dev',
  });
  const { acoes: [nova] } = await app.acoes.refazer(a.id, 'mac');
  assert.deepEqual(app.encerradas, [sessionId]);
  // O comando segue sendo o do jp (o texto depois dele viraria argumento da skill): o diagnóstico vai à parte.
  assert.equal(app.abertas.at(-1).pedido, '/jp:pr-review 1015 --session');
  const [[para, texto]] = app.enviadas;
  assert.equal(para, app.banco.sessoesDaAcao(nova.id)[0].id);
  assert.match(texto, /a vps-dev caiu no meio do review/);
  assert.match(texto, /o rascunho de 09:45 existe na vps-dev/);
  assert.doesNotMatch(texto, /velha/);
});

test('sem Investigação, as duas saídas são as de antes: nada encerrado, nada a mais no pedido', async () => {
  const app = montar();
  const { acoes: [a] } = await app.acoes.pedir({ raia: 'BETA', acao: 'review', prs: [1016] });
  app.acoes.aplicar(a.id, { tipo: 'semRascunho' });
  app.store.sessoes.s1.status = 'ended';
  const { acoes: [nova] } = await app.acoes.refazer(a.id, 'mac');
  assert.equal(app.abertas.at(-1).pedido, '/jp:pr-review 1015 --session');
  app.acoes.aplicar(nova.id, { tipo: 'semRascunho' });
  app.acoes.resolver(nova.id, 'publiquei à mão');
  assert.deepEqual(app.encerradas, [], 'nada encerrado');
  assert.deepEqual(app.enviadas, [], 'nada a mais na sessão nova');
});

test('sair da Divergência fecha o registro da Investigação e loga divergencia.investigada com as duas saídas', async () => {
  const app = montar();
  const { acoes: [a] } = await app.acoes.pedir({ raia: 'BETA', acao: 'review', prs: [1016] });
  app.acoes.aplicar(a.id, { tipo: 'semRascunho' });
  const { sessionId } = await app.acoes.investigar(a.id);
  app.banco.gravarRecomendacao({ acaoId: a.id, sessaoId: sessionId, em: 10, saida: 'refazer', origem: 'painel', causa: 'o Mac dormiu', porque: 'o rascunho existe' });
  // O turno que chamou a propor_saida só é gravado quando termina: o custo fecha na saída.
  const gasto = { custo: 0.3, entrada: 100, cacheLido: 0, cacheGravado: 0, saida: 20, porModelo: {} };
  app.banco.gravarTurno({ sessaoId: sessionId, fim: 20, duracaoMs: 900, resultado: 'success', modo: 'investigacao', retrato: gasto });
  app.relogio.agora = 9_000;
  app.acoes.resolver(a.id, 'publiquei à mão');
  assert.deepEqual(
    (({ escolhida, notaDoDono, saiuEm, custo }) => ({ escolhida, notaDoDono, saiuEm, custo }))(app.banco.recomendacaoDa(a.id)),
    { escolhida: 'resolver', notaDoDono: 'publiquei à mão', saiuEm: 9_000, custo: 0.3 },
  );
  const linha = app.registradas.find((l) => l.evento === 'divergencia.investigada');
  assert.deepEqual(
    { acao: linha.acao, raia: linha.raia, sessao: linha.sessao, regra: linha.regra, origem: linha.origem, recomendada: linha.recomendada, escolhida: linha.escolhida },
    { acao: a.id, raia: 'BETA', sessao: sessionId, regra: 'sem_rascunho', origem: 'painel', recomendada: 'refazer', escolhida: 'resolver' },
  );
});

test('o Tentar de novo pelo ▶ também fecha o registro, com a nota; sem Investigação, sair da Divergência não loga divergencia.investigada', async () => {
  const app = montar();
  const { acoes: [a, b] } = await app.acoes.pedir({ raia: 'BETA', acao: 'review', prs: [1016, 1018] });
  app.acoes.aplicar(a.id, { tipo: 'semRascunho' });
  app.acoes.aplicar(b.id, { tipo: 'semRascunho' });
  const { sessionId } = await app.acoes.investigar(a.id);
  app.banco.gravarRecomendacao({ acaoId: a.id, sessaoId: sessionId, em: 10, saida: 'refazer', origem: 'maquina', causa: 'a vps caiu', porque: 'ssh' });
  app.store.sessoes.s1.status = 'ended';
  await app.acoes.pedir({ raia: 'BETA', acao: 'review', prs: [1016], nota: ' a vps voltou ' });
  assert.deepEqual([app.banco.recomendacaoDa(a.id).escolhida, app.banco.recomendacaoDa(a.id).notaDoDono], ['refazer', 'a vps voltou']);
  app.acoes.resolver(b.id, 'publiquei à mão');
  assert.deepEqual(app.registradas.filter((l) => l.evento === 'divergencia.investigada').map((l) => [l.acao, l.escolhida]), [[a.id, 'refazer']]);
});

test('Investigar de novo abre a mesma sessão, nunca uma segunda, mesmo com dois cliques juntos', async () => {
  const app = montar();
  const { acoes: [a] } = await app.acoes.pedir({ raia: 'BETA', acao: 'review', prs: [1016] });
  app.acoes.aplicar(a.id, { tipo: 'semRascunho' });
  const [um, dois] = await Promise.all([app.acoes.investigar(a.id), app.acoes.investigar(a.id)]);
  const tres = await app.acoes.investigar(a.id);
  assert.deepEqual([um.sessionId, dois.sessionId, tres.sessionId], ['s2', 's2', 's2']);
  assert.equal(app.abertas.length, 2, 'o review e uma Investigação');
  // Encerrada (pelo dono, no detalhe), o Investigar abre outra.
  app.banco.encerrarSessao('s2', 5_000);
  assert.equal((await app.acoes.investigar(a.id)).sessionId, 's3');
});

test('Investigar: sem clone no Mac, com a raia fora da Mesa ou com a sessão que não abre, dá erro e a Ação fica na Divergência', async () => {
  const raias = [{ ...RAIA, clones: { mac: '/m/jaguar-beta' } }];
  const app = montar({ raias });
  const { acoes: [a] } = await app.acoes.pedir({ raia: 'BETA', acao: 'review', prs: [1016] });
  app.acoes.aplicar(a.id, { tipo: 'semRascunho' });
  raias[0] = { ...RAIA, clones: { 'vps-dev': '/home/dev/projects/jaguar-beta' } };
  assert.deepEqual(await erroDe(app.acoes.investigar(a.id)).then((e) => [e.status, e.message]), [409, 'a raia não tem o clone no Mac: a Investigação roda no Mac']);
  raias.length = 0;
  assert.deepEqual(await erroDe(app.acoes.investigar(a.id)).then((e) => [e.status, e.message]), [409, 'a raia da Ação saiu da Mesa']);
  assert.equal(app.abertas.length, 1);
  const naoAbre = montar({ falhaAbrir: 'outro login' });
  await erroDe(naoAbre.acoes.pedir({ raia: 'BETA', acao: 'review', prs: [1016] }));
  const [b] = naoAbre.banco.acoesEmCurso();
  assert.deepEqual(await erroDe(naoAbre.acoes.investigar(b.id)).then((e) => [e.status, e.message]), [502, 'outro login']);
  assert.equal(naoAbre.banco.lerAcao(b.id).estado, 'divergencia');
});

test('o fim de um turno da Investigação não pede a conferência; o terminou dela avisa pela vigia', async () => {
  const app = montar();
  const { acoes: [a] } = await app.acoes.pedir({ raia: 'BETA', acao: 'review', prs: [1016] });
  app.acoes.aplicar(a.id, { tipo: 'semRascunho' });
  const { sessionId } = await app.acoes.investigar(a.id);
  app.conferidas.length = 0;
  app.acoes.aoMudarSessao(...stop({ id: sessionId, status: 'idle' }));
  assert.deepEqual(app.conferidas, []);
  assert.equal(app.acoes.fimPorFora(sessionId), false);
  assert.equal(app.acoes.fimPorFora('s1'), true);
});

test('verAcao: o esperado ao lado do que o Dev-flow mostra, o comando, o contexto e o histórico', async () => {
  const app = montar();
  const { acoes: [a] } = await app.acoes.pedir({ raia: 'BETA', acao: 'review', prs: [1016] });
  app.acoes.aplicar(a.id, { tipo: 'semRascunho' });
  const v = app.acoes.verAcao(a.id);
  assert.equal(v.esperado, '#1016 com o review pronto: rascunho salvo ou publicado');
  assert.equal(v.mostra, 'a sessão acabou sem rascunho do review');
  assert.equal(v.comando, '/jp:pr-review 1015 --session');
  assert.equal(v.contexto.prod, 1016);
  assert.equal(v.raia, 'BETA');
  assert.deepEqual(v.historico.map((e) => e.para), ['registrada', 'executando', 'divergencia']);
  // A regra que produziu a Divergência (spec-investigar-divergencia, 1): na Ação, no Andamento e no histórico.
  assert.equal(v.regra, 'sem_rascunho');
  assert.equal(app.acoes.andamentoDaRaia(RAIA)[0].regra, 'sem_rascunho');
  assert.deepEqual(v.historico.map((e) => e.regra), [null, null, 'sem_rascunho']);
});

test('refazer: a Ação nova que também não abre volta na resposta, em Divergência, ligada à velha', async () => {
  const app = montar({ falhaAbrir: 'outro login' });
  assert.equal((await erroDe(app.acoes.pedir({ raia: 'BETA', acao: 'review', prs: [1016] }))).status, 502);
  const [velha] = app.banco.acoesEmCurso();
  const r = await app.acoes.refazer(velha.id, 'mac');
  assert.deepEqual([r.acoes[0].estado, app.banco.lerAcao(r.acoes[0].id).refeitaDe, r.falhas[0].erro], ['divergencia', velha.id, 'outro login']);
});

test('nota obrigatória: publicar assim mesmo (a release de uma Change em Espera) sem nota é 400 e não grava nada', async () => {
  const app = montar();
  const e = await erroDe(app.acoes.pedir({ raia: 'BETA', acao: 'release', caixa: 'staging', prs: [1170] }));
  assert.deepEqual([e.status, e.tipo, e.message], [400, 'nota', 'publicar o #1170 em Espera pede uma nota']);
  assert.deepEqual(app.banco.acoesEmCurso(), []);
  assert.equal(app.abertas.length, 0);
  const r = await app.acoes.pedir({ raia: 'BETA', acao: 'release', caixa: 'staging', prs: [1170], nota: '  o autor liberou no Slack ' });
  const a = app.banco.lerAcao(r.acoes[0].id);
  assert.equal(a.nota, 'o autor liberou no Slack');
  assert.equal(app.banco.historicoDaAcao(a.id)[0].porQue, 'pedida por você no Mac: o autor liberou no Slack');
});

test('nota obrigatória: a mesma Ação sobre a mesma Change no mesmo dia; no dia seguinte e no tentar de novo, não', async () => {
  const app = montar();
  app.relogio.agora = new Date(2026, 11, 11, 10).getTime();
  const r = await app.acoes.pedir({ raia: 'BETA', acao: 'release', caixa: 'staging', prs: [1172] });
  const id = r.acoes[0].id;
  app.banco.transitarAcao(id, { estado: 'validada' }, { em: app.relogio.agora, de: 'executando', para: 'validada', porQue: 'x' });
  const e = await erroDe(app.acoes.pedir({ raia: 'BETA', acao: 'release', caixa: 'staging', prs: [1172] }));
  assert.deepEqual([e.status, e.tipo, e.message], [400, 'nota', 'a mesma Ação sobre o #1172 já foi pedida hoje: repetir pede uma nota']);
  const prod = await erroDe(app.acoes.pedir({ raia: 'BETA', acao: 'train', caixa: 'production' }));
  assert.equal(prod, null, 'outro tipo e outra caixa não são repetição');
  app.banco.transitarAcao(app.banco.acoesEmCurso()[0].id, { estado: 'validada' }, { em: app.relogio.agora, de: 'executando', para: 'validada', porQue: 'x' });
  const t = await erroDe(app.acoes.pedir({ raia: 'BETA', acao: 'train', caixa: 'staging' }));
  assert.equal(t, null, 'a Train depois da release da mesma Change: outro tipo');
  const app2 = montar();
  app2.relogio.agora = new Date(2026, 11, 11, 23).getTime();
  const r2 = await app2.acoes.pedir({ raia: 'BETA', acao: 'release', caixa: 'staging', prs: [1172] });
  app2.banco.transitarAcao(r2.acoes[0].id, { estado: 'divergencia', motivo: 'x' }, { em: app2.relogio.agora, de: 'executando', para: 'divergencia', porQue: 'x' });
  const refeita = await app2.acoes.refazer(r2.acoes[0].id);
  assert.equal(refeita.acoes.length, 1, 'tentar de novo não pede nota');
  app2.banco.transitarAcao(refeita.acoes[0].id, { estado: 'validada' }, { em: app2.relogio.agora, de: 'executando', para: 'validada', porQue: 'x' });
  app2.relogio.agora = new Date(2026, 11, 12, 8).getTime();
  assert.equal((await app2.acoes.pedir({ raia: 'BETA', acao: 'release', caixa: 'staging', prs: [1172] })).acoes.length, 1, 'no dia seguinte, sem nota');
});

test('recuperar (crit. 7): a executando com a sessão aberta é religada; a sem sessão vai a confirmando; confirmando segue com o prazo', async () => {
  const app = montar();
  const [viva, morta, confirmando] = (await app.acoes.pedir({ raia: 'BETA', acao: 'review', prs: [1016, 1018, 1020] })).acoes;
  app.banco.encerrarSessao(app.banco.sessoesDaAcao(morta.id)[0].id, 1_500);
  app.acoes.aplicar(confirmando.id, { tipo: 'sessaoFim' });
  const prazo = app.banco.lerAcao(confirmando.id).prazoAte;
  app.relogio.agora = 5_000;

  await app.acoes.recuperar();
  assert.deepEqual(app.religadas, [app.banco.sessoesDaAcao(viva.id)[0].id]);
  assert.deepEqual([viva, morta, confirmando].map((a) => app.banco.lerAcao(a.id).estado), ['executando', 'confirmando', 'confirmando']);
  assert.match(app.banco.historicoDaAcao(morta.id).at(-1).porQue, /reiniciou/);
  assert.equal(app.banco.lerAcao(confirmando.id).prazoAte, prazo);
  assert.equal(app.abertas.length, 3, 'nenhuma sessão nova');
});

test('recuperar: a aguardando volta para a fila e abre', async () => {
  const app = montar();
  app.medicao.fora = true;
  const [a] = (await app.acoes.pedir({ raia: 'BETA', acao: 'review', prs: [1016] })).acoes;
  assert.equal(app.banco.lerAcao(a.id).estado, 'aguardando');
  app.medicao.fora = false;
  await app.acoes.recuperar();
  assert.equal(app.banco.lerAcao(a.id).estado, 'executando');
});

test('a máquina que não responde: aguardando com o motivo; volta religada; 15 min sem ela, Divergência, sem abrir em outra máquina', async () => {
  const app = montar();
  const [a, b] = (await app.acoes.pedir({ raia: 'BETA', acao: 'review', prs: [1016, 1018], maquina: 'vps-dev' })).acoes;
  const abertas = app.abertas.length;
  const [sa, sb] = [a, b].map((x) => app.banco.sessoesDaAcao(x.id)[0].id);
  app.motor.semResposta = new Set([sa, sb]);
  await app.acoes.recuperar();
  assert.deepEqual([a, b].map((x) => [app.banco.lerAcao(x.id).estado, app.banco.lerAcao(x.id).motivo]),
    [['aguardando', 'a máquina vps-dev não responde'], ['aguardando', 'a máquina vps-dev não responde']]);

  // Ela volta antes dos 15 min: a mesma sessão é religada.
  app.relogio.agora += 5 * 60_000;
  app.motor.semResposta.delete(sa);
  await app.acoes.tentarEspera();
  assert.equal(app.banco.lerAcao(a.id).estado, 'executando');
  assert.match(app.banco.historicoDaAcao(a.id).at(-1).porQue, /religada na máquina vps-dev/);
  app.acoes.aplicar(a.id, { tipo: 'sessaoFim' });

  // A outra segue sem máquina: aos 15 min, Divergência.
  app.relogio.agora += 9 * 60_000;
  await app.acoes.tentarEspera();
  assert.equal(app.banco.lerAcao(b.id).estado, 'aguardando');
  app.relogio.agora += 60_000;
  await app.acoes.tentarEspera();
  assert.deepEqual([app.banco.lerAcao(b.id).estado, app.banco.lerAcao(b.id).motivo], ['divergencia', 'a máquina da Ação sumiu']);
  assert.equal(app.abertas.length, abertas, 'abrir nunca é chamado: a Ação não reabre em outra máquina');
});

test('a máquina sumida não conta o Mac dormindo: o review de 14/12 (a conexão caiu, o Mac dormiu 13 min) segue aguardando', async () => {
  let dormido = 0;
  const app = montar({ dormidoDesde: () => dormido });
  const [a] = (await app.acoes.pedir({ raia: 'BETA', acao: 'review', prs: [1016], maquina: 'vps-dev' })).acoes;
  app.motor.semResposta = new Set([app.banco.sessoesDaAcao(a.id)[0].id]);
  await app.acoes.recuperar();
  assert.equal(app.banco.lerAcao(a.id).estado, 'aguardando');
  // 4 min acordado sem a máquina, 13 min dormindo: 17 min no relógio, 4 acordado.
  app.relogio.agora += 17 * 60_000;
  dormido = 13 * 60_000;
  await app.acoes.tentarEspera();
  assert.equal(app.banco.lerAcao(a.id).estado, 'aguardando', 'o sono não conta');
  // Mais 11 min acordado: 15 sem a máquina.
  app.relogio.agora += 11 * 60_000;
  await app.acoes.tentarEspera();
  assert.deepEqual([app.banco.lerAcao(a.id).estado, app.banco.lerAcao(a.id).motivo], ['divergencia', 'a máquina da Ação sumiu']);
});

test('a máquina cai com o servidor no ar: a sessão Desligada da Ação é religada no tique; sem resposta, aguardando', async () => {
  const app = montar();
  const [a] = (await app.acoes.pedir({ raia: 'BETA', acao: 'review', prs: [1016] })).acoes;
  const [s] = app.banco.sessoesDaAcao(a.id);
  await app.acoes.tique();
  assert.deepEqual(app.religadas, [], 'a viva não é religada');
  app.store.sessoes[s.id].desligada = true;
  app.motor.semResposta = new Set([s.id]);
  await app.acoes.tique();
  assert.deepEqual([app.banco.lerAcao(a.id).estado, app.banco.lerAcao(a.id).motivo], ['aguardando', 'a máquina mac não responde']);
  app.motor.semResposta.clear();
  await app.acoes.tique();
  assert.deepEqual([app.banco.lerAcao(a.id).estado, app.religadas], ['executando', [s.id]]);
});

test('religar sem a sessão: a executando passa a confirmando; a que esperava a máquina vira Divergência pela sessão, não pela máquina', async () => {
  const app = montar();
  const [a, b] = (await app.acoes.pedir({ raia: 'BETA', acao: 'review', prs: [1016, 1018] })).acoes;
  const [sa, sb] = [a, b].map((x) => app.banco.sessoesDaAcao(x.id)[0].id);
  app.motor.semResposta = new Set([sb]);
  await app.acoes.recuperar();
  assert.equal(app.banco.lerAcao(b.id).estado, 'aguardando');
  app.banco.encerrarSessao(sb, 2_000);
  await app.acoes.tentarEspera();
  assert.deepEqual([app.banco.lerAcao(b.id).estado, app.banco.lerAcao(b.id).motivo], ['divergencia', 'a sessão foi encerrada enquanto a máquina não respondia']);
  // A executando cuja sessão some entre a leitura e o religar: confirmando, como a sem sessão.
  app.store.sessoes[sa].desligada = true;
  app.motor.religar = async () => { throw Object.assign(new Error('sessão não encontrada'), { code: 'nao-encontrada' }); };
  await app.acoes.tique();
  assert.equal(app.banco.lerAcao(a.id).estado, 'confirmando');
});

/** A Mesa com o #1120 na Validação (state 6), com o PR de PROD 1120. */
function naValidacao(o) {
  const app = montar(o);
  app.estado.leitura = { grupos: { ...LEITURA.grupos, validacao: [linha(1120, { state: '6' })] } };
  return app;
}

test('validar e reprovar (#124) rodam o script do jp no Mac, sem sessão; reprovar sem motivo é 400 e não grava nada', async () => {
  const app = naValidacao();
  const v = await app.acoes.pedir({ raia: 'BETA', acao: 'validar', caixa: 'validacao', prs: [1120] });
  assert.deepEqual(v.acoes.map((a) => [a.tipo, a.estado, a.change, a.pr, a.maquina, a.efeito]), [['validar', 'confirmando', 1120, 1120, 'mac', 'validada']]);
  assert.equal(app.abertas.length, 0, 'nenhuma sessão');
  assert.deepEqual(app.rodadas, [['mac', 'validar', { pr: 1120, nota: 'validado pela Mesa' }]]);
  assert.equal(app.banco.lerAcao(v.acoes[0].id).comando, 'flow-validated.sh 1120 --note');

  const sem = await erroDe(app.acoes.pedir({ raia: 'BETA', acao: 'reprovar', caixa: 'validacao', prs: [1120], nota: '  ' }));
  assert.deepEqual([sem.status, sem.tipo, sem.message], [400, 'nota', 'reprovar pede o motivo']);
  assert.equal(app.banco.acoesEmCurso().filter((a) => a.tipo === 'reprovar').length, 0);

  const motivo = 'o rateio zera a loja 12; "aspas" $(id)';
  const r = await app.acoes.pedir({ raia: 'BETA', acao: 'reprovar', caixa: 'validacao', prs: [1120], nota: motivo });
  assert.deepEqual(r.acoes.map((a) => [a.tipo, a.estado, a.efeito]), [['reprovar', 'confirmando', 'reprovada']]);
  assert.deepEqual(app.rodadas.at(-1), ['mac', 'reprovar', { pr: 1120, nota: motivo }], 'o motivo vai como dado, para o stdin');
  const a = app.banco.lerAcao(r.acoes[0].id);
  assert.deepEqual([a.nota, a.comando], [motivo, 'event.sh 1120 rejected --note']);
  assert.match(app.acoes.verAcao(a.id).esperado, /o evento rejected do #1120 no Dev-flow depois do pedido/);

  const fora = naValidacao();
  assert.equal((await erroDe(fora.acoes.pedir({ raia: 'BETA', acao: 'validar', caixa: 'validacao', prs: [1016] }))).status, 409, 'a Change tem de estar na Validação');
});

test('validar e reprovar (#124): a recusa do Dev-flow (saída 1) vira Divergência com o texto dele; fora (saída 3), aguardando', async () => {
  const app = naValidacao();
  app.medicao.falhaDe = { validar: Object.assign(new Error('the Change is at 5c: the Staging Pipeline is running; validate after it finishes'), { tipo: 'recusa' }) };
  const e = await erroDe(app.acoes.pedir({ raia: 'BETA', acao: 'validar', caixa: 'validacao', prs: [1120] }));
  assert.deepEqual([e.status, e.message], [502, 'o Dev-flow recusou: the Change is at 5c: the Staging Pipeline is running; validate after it finishes']);
  const [div] = app.banco.acoesEmCurso();
  assert.deepEqual([div.tipo, div.estado], ['validar', 'divergencia']);
  assert.equal(app.divergencias.length, 1, 'a Divergência avisa');

  const fora = naValidacao();
  fora.medicao.falhaDe = { reprovar: Object.assign(new Error('o Dev-flow não respondeu'), { tipo: 'fora' }) };
  const r = await fora.acoes.pedir({ raia: 'BETA', acao: 'reprovar', caixa: 'validacao', prs: [1120], nota: 'quebrou' });
  assert.deepEqual(r.acoes.map((a) => a.estado), ['aguardando']);

  // Tentar de novo leva o motivo junto: o reprovar sem ele seria recusado.
  const refeita = naValidacao();
  refeita.medicao.falhaDe = { reprovar: Object.assign(new Error('recusou'), { tipo: 'recusa' }) };
  await erroDe(refeita.acoes.pedir({ raia: 'BETA', acao: 'reprovar', caixa: 'validacao', prs: [1120], nota: 'quebrou' }));
  refeita.medicao.falhaDe = {};
  const nova = await refeita.acoes.refazer(refeita.banco.acoesEmCurso()[0].id);
  assert.deepEqual(nova.acoes.map((a) => [a.tipo, a.estado]), [['reprovar', 'confirmando']]);
  assert.deepEqual(refeita.rodadas.at(-1), ['mac', 'reprovar', { pr: 1120, nota: 'quebrou' }]);
});

test('validar e reprovar conferem o estado na Ficha (o `flow validate` do jp): fora do 6, 409 e nada gravado', async () => {
  const app = naValidacao();
  app.medicao.ficha = async (raia, change) => fichaCom([change], EXECUCAO, { state: '6a', label: 'reabrir a rodada' });
  const e = await erroDe(app.acoes.pedir({ raia: 'BETA', acao: 'validar', caixa: 'validacao', prs: [1120] }));
  assert.deepEqual([e.status, e.message], [409, 'o #1120 está em 6a (reabrir a rodada), fora da Validação: meça de novo']);
  app.medicao.ficha = async (raia, change) => fichaCom([change], EXECUCAO, { state: '5c' });
  const p = await erroDe(app.acoes.pedir({ raia: 'BETA', acao: 'reprovar', caixa: 'validacao', prs: [1120], nota: 'quebrou' }));
  assert.deepEqual([p.status, p.message], [409, 'o Pipeline de Staging do #1120 ainda não terminou: valide ou reprove depois dele']);
  assert.deepEqual([app.banco.acoesEmCurso().length, app.rodadas.length], [0, 0]);

  app.medicao.ficha = async (raia, change) => fichaCom([change], EXECUCAO, { state: '6p' });
  const v = await app.acoes.pedir({ raia: 'BETA', acao: 'validar', caixa: 'validacao', prs: [1120] });
  assert.deepEqual(v.acoes.map((a) => a.estado), ['confirmando'], 'o 6p do ambiente único valida');
});

test('validar: sem a Ficha no pedido, a execução confere o estado e a recusa vira Divergência sem rodar o script', async () => {
  const app = naValidacao();
  let vez = 0;
  app.medicao.ficha = async (raia, change) => {
    vez += 1;
    if (vez === 1) throw Object.assign(new Error('o Dev-flow não respondeu'), { tipo: 'fora' });
    return fichaCom([change], EXECUCAO, { state: '6a' });
  };
  const e = await erroDe(app.acoes.pedir({ raia: 'BETA', acao: 'validar', caixa: 'validacao', prs: [1120] }));
  assert.deepEqual([e.status, e.message], [502, 'o #1120 está em 6a, fora da Validação: meça de novo']);
  assert.deepEqual(app.banco.acoesEmCurso().map((a) => [a.tipo, a.estado]), [['validar', 'divergencia']]);
  assert.equal(app.rodadas.length, 0, 'o flow-validated.sh não rodou');

  const fora = naValidacao();
  fora.medicao.ficha = async () => { throw Object.assign(new Error('o Dev-flow não respondeu'), { tipo: 'fora' }); };
  const r = await fora.acoes.pedir({ raia: 'BETA', acao: 'reprovar', caixa: 'validacao', prs: [1120], nota: 'quebrou' });
  assert.deepEqual(r.acoes.map((a) => a.estado), ['aguardando'], 'o Dev-flow fora espera, como o script fora');
});

test('historicoDaRaia (#127): as Ações encerradas da raia, a mais recente primeiro, com quem e quando; `ate` pagina', async () => {
  const app = montar();
  const { acoes: [a] } = await app.acoes.pedir({ raia: 'BETA', acao: 'review', prs: [1016] });
  const { acoes: [b] } = await app.acoes.pedir({ raia: 'BETA', acao: 'review', prs: [1018], aparelho: 'celular' });
  const { acoes: [ativa] } = await app.acoes.pedir({ raia: 'BETA', acao: 'review', prs: [1020] });
  app.relogio.agora = 5_000;
  app.acoes.aplicar(a.id, { tipo: 'sessaoFim' });
  app.acoes.aplicar(a.id, { tipo: 'leitura', confirmadas: [1016], contradiz: null });
  app.relogio.agora = 9_000;
  app.acoes.aplicar(b.id, { tipo: 'semRascunho' });
  app.acoes.resolver(b.id, 'publiquei à mão');
  const h = app.acoes.historicoDaRaia(RAIA, { ate: 20_000 });
  assert.deepEqual(h.acoes.map((x) => [x.id, x.estado, x.quem, x.encerradaEm]), [[b.id, 'resolvida', 'celular', 9_000], [a.id, 'validada', 'mac', 5_000]]);
  assert.ok(!h.acoes.some((x) => x.id === ativa.id), 'a ativa fica no Andamento');
  assert.equal(h.proximo, null, 'sem mais antigas');
  const pagina = app.acoes.historicoDaRaia(RAIA, { ate: 20_000, limite: 1 });
  assert.deepEqual([pagina.acoes.map((x) => x.id), pagina.proximo], [[b.id], `9000:${b.id}`]);
  assert.deepEqual(app.acoes.historicoDaRaia(RAIA, { ate: pagina.proximo, limite: 1 }).acoes.map((x) => x.id), [a.id]);
  assert.deepEqual(app.acoes.historicoDaRaia({ ...RAIA, projeto: 'OUTRO' }, { ate: 20_000 }).acoes, []);
});

test('recentesDaRaia: só as validadas depois da leitura mais velha da raia (as resolvidas e as de antes ficam de fora)', async () => {
  const app = montar();
  const { acoes: [a] } = await app.acoes.pedir({ raia: 'BETA', acao: 'review', prs: [1016] });
  const { acoes: [b] } = await app.acoes.pedir({ raia: 'BETA', acao: 'review', prs: [1018] });
  const { acoes: [c] } = await app.acoes.pedir({ raia: 'BETA', acao: 'review', prs: [1020] });
  app.relogio.agora = 5_000;
  app.acoes.aplicar(a.id, { tipo: 'sessaoFim' });
  app.acoes.aplicar(a.id, { tipo: 'leitura', confirmadas: [1016], contradiz: null });
  app.relogio.agora = 9_000;
  app.acoes.aplicar(b.id, { tipo: 'sessaoFim' });
  app.acoes.aplicar(b.id, { tipo: 'leitura', confirmadas: [1018], contradiz: null });
  app.acoes.aplicar(c.id, { tipo: 'semRascunho' });
  app.acoes.resolver(c.id, 'publiquei à mão');
  assert.deepEqual(app.acoes.recentesDaRaia(RAIA, 6_000).map((x) => [x.id, x.estado, x.encerradaEm]), [[b.id, 'validada', 9_000]]);
  assert.deepEqual(app.acoes.recentesDaRaia(RAIA, 0).map((x) => x.id), [b.id, a.id]);
  assert.deepEqual(app.acoes.recentesDaRaia(RAIA, 9_000), [], 'a leitura já alcançou');
});

test('historicoDaRaia (#127): duas Ações encerradas no mesmo ms na virada da página aparecem as duas', async () => {
  const app = montar();
  const { acoes: [a] } = await app.acoes.pedir({ raia: 'BETA', acao: 'review', prs: [1016] });
  const { acoes: [b] } = await app.acoes.pedir({ raia: 'BETA', acao: 'review', prs: [1018] });
  app.relogio.agora = 5_000;
  for (const [x, pr] of [[a, 1016], [b, 1018]]) {
    app.acoes.aplicar(x.id, { tipo: 'sessaoFim' });
    app.acoes.aplicar(x.id, { tipo: 'leitura', confirmadas: [pr], contradiz: null });
  }
  const primeira = app.acoes.historicoDaRaia(RAIA, { ate: 20_000, limite: 1 });
  assert.notEqual(primeira.proximo, null);
  const segunda = app.acoes.historicoDaRaia(RAIA, { ate: primeira.proximo, limite: 1 });
  assert.deepEqual([...primeira.acoes, ...segunda.acoes].map((x) => x.id).sort(), [a.id, b.id].sort());
  assert.equal(segunda.proximo, null);
});
