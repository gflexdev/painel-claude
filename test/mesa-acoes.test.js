// test/mesa-acoes.test.js
// As ações da Mesa (spec do PR 8, 3.8 a 3.10, critérios 14 a 19): banco de verdade em memória; medição, motor, store,
// Escolha e abertura falsos.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBanco } from '../src/banco.js';
import { acoesDoPedido, aprovado, bloqueio, createMesaAcoes, fimPeloRegistro, pedidoDaAcao, textoDaDecisao } from '../src/mesa-acoes.js';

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

function montar({ passos = [], registros = {}, rascunhos = [], logins = {}, modelo = null, falhaAbrir = null } = {}) {
  const banco = createBanco({ arquivo: ':memory:' });
  banco.salvarProjeto(null, { nome: 'BETA', cliente: null, pastas: { mac: '/m/jaguar-beta' }, repositorios: [], apelidos: [] }, 1);
  const relogio = { agora: 1_000 };
  const abertas = [];
  const concluidas = [];
  const avisos = [];
  const pedidas = [];
  const esquecidas = [];
  const pedidosDe = {};
  const rodadas = [];
  const enviadas = [];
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
    registrosAgora: async (raia, maquina) => {
      if (medicao.semSsh) throw new Error('ssh fora');
      return (registros[maquina] ?? []).map((chave) => (typeof chave === 'string' ? { chave } : chave));
    },
    rodar: async (raia, maquina, chamada, extra) => { rodadas.push([maquina, chamada, extra]); return medicao.saidaDe?.[chamada] ?? 'ok\n'; },
    pedir: (raia, tipo) => pedidas.push([raia, tipo]),
    esquecer: (raia, a) => esquecidas.push([raia, a.chave, a.maquina]),
  };
  const abrirDemanda = async (o) => {
    if (falhaAbrir) throw new Error(falhaAbrir);
    n += 1;
    const demandaId = `d${n}`;
    const sessionId = `s${n}`;
    banco.criarDemanda({ id: demandaId, titulo: o.titulo, pasta: o.pasta, projeto: o.projeto, criadaEm: relogio.agora });
    banco.criarSessao({ id: sessionId, demandaId, modo: o.modo, maquina: o.maquina, modelo: o.modelo, cwd: o.pasta, abertaEm: relogio.agora });
    store.sessoes[sessionId] = { id: sessionId, status: 'working', cwd: o.pasta, machine: o.maquina };
    abertas.push(o);
    return { demandaId, sessionId };
  };
  // A Escolha falsa: limite 4 por máquina, a menos ocupada, as recusas tiram a máquina.
  const escolher = (raia, { recusas }) => {
    const conta = (m) => Object.values(store.sessoes).filter((s) => s.machine === m && s.status !== 'ended').length;
    return MAQUINAS.map((m) => m.id).filter((m) => raia.clones[m] && !recusas[m] && conta(m) < 4).sort((a, b) => conta(a) - conta(b))[0] ?? null;
  };
  const motor = {
    concluir: (id) => { concluidas.push(id); banco.concluirDemanda(id, relogio.agora); return true; },
    conversa: async () => [{ tipo: 'voce', texto: 'oi' }, { tipo: 'claude', texto: 'Review aprovado com 1 achado.' }],
    enviar: async (id, texto) => { enviadas.push([id, texto]); return 'delivered'; },
  };
  const prompts = async () => ({
    checkPrompt: (c) => `/jp:flow check-wait --pr ${c.prod}`,
    batchCheckPrompt: (cs) => `confira ${cs.map((c) => c.prod).join(', ')}`,
  });
  const acoes = createMesaAcoes({
    banco, medicao, raias: () => [RAIA], maquinas: () => MAQUINAS, abrirDemanda, escolher, motor, store,
    avisar: (a) => avisos.push(a), prompts, modelo, agora: () => relogio.agora, onError: () => {},
    pedidos: (sessionId) => pedidosDe[sessionId] ?? [],
  });
  return { banco, acoes, abertas, concluidas, avisos, pedidas, esquecidas, pedidosDe, rodadas, enviadas, store, medicao, estado, relogio, registros };
}

const erroDe = (p) => p.then(() => null, (e) => e);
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

test('bloqueio e fimPeloRegistro', () => {
  const train = { id: 'p1', passo: 'train', ambiente: 'staging', login: 'outro', maquina: 'vps-dev' };
  const review = { id: 'p2', passo: 'review', pr: 1015, login: 'batista', maquina: 'notebook' };
  const base = { passos: [train, review], ativas: [], maquinas: MAQUINAS };
  assert.equal(bloqueio({ acao: 'release', chave: 'esteira-hml' }, base), 'Train de Staging viva na vps-dev');
  assert.equal(bloqueio({ acao: 'train', chave: 'esteira-prod' }, base), 'Train de Staging viva na vps-dev');
  assert.equal(bloqueio({ acao: 'review', pr: 1015, chave: 'review-1015' }, base), 'em review por @batista na notebook');
  assert.equal(bloqueio({ acao: 'review', pr: 1017, chave: 'review-1017' }, base), null);
  assert.equal(bloqueio({ id: 'b', acao: 'review', pr: 1017, chave: 'review-1017' }, { ...base, ativas: [{ id: 'a', chave: 'review-1017' }] }), 'já pedida pela Mesa');
  assert.equal(bloqueio({ id: 'b', acao: 'train', chave: 'esteira-prod' }, { passos: [], ativas: [{ id: 'a', chave: 'esteira-hml' }], maquinas: MAQUINAS }), 'Train de Staging pedida pela Mesa');
  assert.equal(fimPeloRegistro({ chave: 'review-1015', vista: false }, ['review-1015']), 'vivo');
  assert.equal(fimPeloRegistro({ chave: 'review-1015', vista: false }, []), 'antes');
  assert.equal(fimPeloRegistro({ chave: 'review-1015', vista: true }, []), 'fim');
});

test('review (crit. 14 e 15): abre na Revisão com opus; o registro visto e sumido conclui, com o resumo, a Fila e o Aviso', async () => {
  const app = montar();
  const r = await app.acoes.pedir({ raia: 'BETA', acao: 'review', prs: [1016] });
  assert.equal(r.abertas.length, 1);
  assert.deepEqual(app.abertas.map((o) => [o.titulo, o.modo, o.modelo, o.maquina, o.pasta, o.pedido, o.vigiar]),
    [['Review #1015 · BETA', 'revisao', 'opus', 'mac', '/m/jaguar-beta', '/jp:pr-review 1015 --session', true]]);
  const acao = app.banco.acao(r.abertas[0]);
  assert.deepEqual([acao.estado, acao.chave, acao.maquina, acao.change], ['rodando', 'review-1015', 'mac', 1016]);
  assert.equal(app.acoes.fimPorFora('s1'), true);
  const s1 = app.store.sessoes.s1;
  // antes (Desvio 1): o pr-review pergunta antes de registrar, o Stop sem a chave não conclui.
  app.acoes.aoMudarSessao(...stop(s1));
  await new Promise((res) => setImmediate(res));
  assert.deepEqual(app.avisos.map((a) => a.situation), ['waiting']);
  assert.equal(app.concluidas.length, 0);
  app.registros.mac = ['review-1015'];
  app.acoes.aoMudarSessao(...stop(s1));
  await new Promise((res) => setImmediate(res));
  assert.equal(app.banco.acao(acao.id).vista, true);
  assert.deepEqual(app.avisos.map((a) => a.situation), ['waiting', 'waiting']);
  app.registros.mac = [];
  app.medicao.fora = true; // o Dev-flow fora não muda o fim: ele não é lido aqui
  app.acoes.aoMudarSessao(...stop(s1, 'StopFailure'));
  await new Promise((res) => setImmediate(res));
  assert.equal(app.concluidas.length, 0, 'o erro deixa a Demanda aberta');
  app.acoes.aoMudarSessao(...stop(s1));
  await new Promise((res) => setImmediate(res));
  await new Promise((res) => setImmediate(res));
  const fim = app.banco.acao(acao.id);
  assert.deepEqual([fim.estado, fim.resumo, fim.terminadaEm], ['terminada', 'Review aprovado com 1 achado.', 1_000]);
  assert.deepEqual(app.concluidas, ['d1']);
  assert.deepEqual(app.pedidas, [['BETA', 'tudo']]);
  assert.deepEqual(app.avisos.map((a) => a.situation), ['waiting', 'waiting', 'done']);
});

test('o fim também pelo tique; o ssh fora não decide; a sessão encerrada sem fim termina com o motivo', async () => {
  const app = montar({ registros: { mac: ['review-1015'] } });
  await app.acoes.pedir({ raia: 'BETA', acao: 'review', prs: [1016] });
  await app.acoes.tique();
  assert.equal(app.banco.acoesAtivas()[0].vista, true);
  app.registros.mac = [];
  app.relogio.agora += 30_000;
  await app.acoes.tique();
  assert.equal(app.banco.acoesAtivas().length, 1, 'trabalhando, lê a cada minuto');
  app.medicao.semSsh = true;
  app.relogio.agora += 60_000;
  await app.acoes.tique();
  assert.equal(app.banco.acoesAtivas().length, 1, 'ssh fora: não decide');
  app.medicao.semSsh = false;
  app.relogio.agora += 60_000;
  await app.acoes.tique();
  assert.equal(app.banco.acoesAtivas().length, 0);
  assert.deepEqual(app.esquecidas, [['BETA', 'review-1015', 'mac']], 'o passo fechado sai já do que foi medido');
  assert.deepEqual(app.avisos, [], 'o tique não manda o Aviso do turno');
  const outra = montar();
  const r = await outra.acoes.pedir({ raia: 'BETA', acao: 'review', prs: [1016] });
  outra.banco.encerrarSessao('s1', 2_000);
  await outra.acoes.tique();
  assert.deepEqual([outra.banco.acao(r.abertas[0]).estado, outra.banco.acao(r.abertas[0]).resumo], ['terminada', 'a sessão foi encerrada antes do fim do passo']);
});

test('o review que saiu de Revisar termina, mesmo com o registro vivo (o publicar que não fechou o passo)', async () => {
  const app = montar({ registros: { 'vps-dev': ['review-1015'] }, rascunhos: [{ pr: 1015, maquina: 'vps-dev' }] });
  const r = await app.acoes.pedir({ raia: 'BETA', acao: 'publicar_review', prs: [1016] });
  app.store.sessoes.s1.status = 'idle';
  await app.acoes.tique();
  assert.equal(app.banco.acao(r.abertas[0]).estado, 'rodando', 'ainda em Revisar: segue');
  app.estado.leitura = { grupos: { ...LEITURA.grupos, revisar: LEITURA.grupos.revisar.filter((l) => l.prod !== 1016) } };
  await app.acoes.tique();
  assert.deepEqual([app.banco.acao(r.abertas[0]).estado, app.concluidas], ['terminada', ['d1']]);
});

test('a sessão parada guarda a última fala (a pergunta) e o menu conta as paradas', async () => {
  const app = montar({ registros: { 'vps-dev': ['esteira-hml'] } });
  const r = await app.acoes.pedir({ raia: 'BETA', acao: 'train', caixa: 'staging', maquina: 'vps-dev' });
  assert.equal(app.acoes.paradas(), 0, 'trabalhando não conta');
  app.store.sessoes.s1.status = 'idle';
  await app.acoes.tique();
  assert.deepEqual([app.banco.acao(r.abertas[0]).estado, app.banco.acao(r.abertas[0]).resumo], ['rodando', 'Review aprovado com 1 achado.']);
  assert.equal(app.acoes.paradas(), 1);
});

test('a pergunta do Claude que a sessão espera vai na ação (só a de pergunta, não a permissão de ferramenta)', async () => {
  const app = montar();
  await app.acoes.pedir({ raia: 'BETA', acao: 'review', prs: [1016] });
  assert.equal(app.acoes.daRaia(RAIA)[0].pergunta, null);
  const questions = [{ question: 'Sigo?', options: [{ label: 'Sim' }] }];
  app.pedidosDe.s1 = [{ id: 'p0', kind: 'permission' }, { id: 'p1', kind: 'question', questions }];
  assert.deepEqual(app.acoes.daRaia(RAIA)[0].pergunta, { id: 'p1', questions });
});

test('dispensar: só a terminada ou cancelada sai da gaveta', async () => {
  const app = montar();
  const r = await app.acoes.pedir({ raia: 'BETA', acao: 'review', prs: [1016] });
  assert.equal(app.acoes.dispensar([r.abertas[0], 'nao-existe']), 0, 'rodando não sai');
  app.banco.encerrarSessao('s1', 2_000);
  await app.acoes.tique();
  assert.equal(app.acoes.daRaia(RAIA).length, 1);
  assert.equal(app.acoes.dispensar([r.abertas[0]]), 1);
  assert.equal(app.acoes.dispensar([r.abertas[0]]), 0, 'de novo, nada');
  assert.deepEqual(app.acoes.daRaia(RAIA), []);
});

test('ação sem chave: o Stop mede a Fila e a Demanda fica; concluída por você, termina com o resumo', async () => {
  const app = montar({ rascunhos: [{ pr: 1015, maquina: 'vps-dev' }] });
  const r = await app.acoes.pedir({ raia: 'BETA', acao: 'publicar_review', prs: [1016] });
  assert.deepEqual(app.abertas.map((o) => [o.maquina, o.pedido]), [['vps-dev', '/jp:pr-review 1015 --publish']], 'na máquina do rascunho (crit. 19)');
  assert.equal(app.acoes.fimPorFora('s1'), false);
  app.acoes.aoMudarSessao(...stop(app.store.sessoes.s1));
  assert.deepEqual(app.pedidas, [['BETA', 'tudo']]);
  assert.equal(app.banco.acao(r.abertas[0]).estado, 'rodando');
  app.banco.concluirDemanda('d1', 5);
  await app.acoes.tique();
  assert.deepEqual([app.banco.acao(r.abertas[0]).estado, app.banco.acao(r.abertas[0]).resumo], ['terminada', 'Review aprovado com 1 achado.']);
});

test('revisar todas (crit. 16): 13 PRs, 4 por máquina, 5 esperam; a encerrada puxa a mais antiga; cancelar só a que espera', async () => {
  const app = montar();
  const r = await app.acoes.pedir({ raia: 'BETA', acao: 'review', prs: LEITURA.grupos.revisar.map((l) => l.prod) });
  assert.deepEqual([r.abertas.length, r.esperando], [8, 5]);
  assert.deepEqual(app.abertas.map((o) => o.maquina).sort(), ['mac', 'mac', 'mac', 'mac', 'vps-dev', 'vps-dev', 'vps-dev', 'vps-dev']);
  const mesa = app.acoes.daRaia(RAIA);
  assert.deepEqual(mesa.filter((a) => a.estado === 'esperando').map((a) => [a.change, a.posicao]), [[1032, 1], [1034, 2], [1036, 3], [1038, 4], [1040, 5]]);
  assert.equal(mesa[0].titulo, 'Review #1015 · BETA');
  assert.equal(mesa[0].sessionId, 's1');
  assert.equal(mesa[0].situacao, 'working');
  app.store.sessoes.s3.status = 'ended';
  app.acoes.aoMudarSessao({ id: 's3', status: 'idle' }, { id: 's3', status: 'ended' }, { hook_event_name: 'SessionEnd' });
  await app.acoes.ocioso();
  assert.equal(app.abertas.at(-1).titulo, 'Review #1031 · BETA');
  const ultima = app.acoes.daRaia(RAIA).find((a) => a.change === 1040);
  app.acoes.cancelar(ultima.id);
  assert.equal(app.banco.acao(ultima.id).estado, 'cancelada');
  assert.equal(app.acoes.daRaia(RAIA).find((a) => a.change === 1040).estado, 'cancelada', 'fica nas de 24 h');
  assert.equal((() => { try { app.acoes.cancelar(r.abertas[0]); } catch (e) { return e.status; } return null; })(), 409);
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
  assert.equal(e3.message, 'já pedida pela Mesa');
  app.medicao.fora = true;
  const e4 = await erroDe(app.acoes.pedir({ raia: 'BETA', acao: 'review', prs: [1020] }));
  assert.deepEqual([e4.status, e4.message], [409, 'o Dev-flow não respondeu; os ▶ voltam quando ele responder']);
  assert.equal(app.abertas.length, 1);
});

test('login vencido (crit. 18): as ações só vão ao Mac; o login abre uma Livre na vps-dev', async () => {
  const app = montar({ logins: { mac: { estado: 'ok', login: 'eu' }, 'vps-dev': { estado: 'vencido' } } });
  const r = await app.acoes.pedir({ raia: 'BETA', acao: 'review', prs: [1016, 1018, 1020, 1022, 1024, 1026, 1028, 1030] });
  assert.deepEqual([r.abertas.length, r.esperando], [4, 4]);
  assert.ok(app.abertas.every((o) => o.maquina === 'mac'));
  await app.acoes.pedir({ raia: 'BETA', acao: 'login', maquina: 'vps-dev' });
  assert.deepEqual(app.abertas.slice(-1).map((o) => [o.titulo, o.modo, o.maquina, o.pedido, o.pasta]),
    [['Login do Dev-flow · vps-dev', 'livre', 'vps-dev', '/jp:devflow login', '/home/dev/projects/jaguar-beta']]);
});

test('scripts (crit. 19): o rascunho na máquina dele; o registro seu na máquina, o de outro no Dev-flow pelo Mac', async () => {
  const app = montar({
    rascunhos: [{ pr: 1163, maquina: 'vps-dev' }],
    logins: { mac: { login: 'eu' }, 'vps-dev': { login: 'eu' } },
    passos: [
      { id: 'meu', passo: 'train', ambiente: 'staging', login: 'eu', maquina: 'vps-dev' },
      { id: 'dele', passo: 'review', pr: 1015, login: 'outro', maquina: 'notebook' },
    ],
  });
  await app.acoes.script({ raia: 'BETA', script: 'descartar_rascunho', alvo: 1163 });
  await app.acoes.script({ raia: 'BETA', script: 'descartar_registro', alvo: 'meu' });
  await app.acoes.script({ raia: 'BETA', script: 'descartar_registro', alvo: 'dele' });
  assert.deepEqual(app.rodadas, [
    ['vps-dev', 'descartar_rascunho', { pr: 1163 }],
    ['vps-dev', 'descartar_registro', { chave: 'esteira-hml' }],
    ['mac', 'descartar_passo', { id: 'dele' }],
  ]);
  assert.deepEqual(app.pedidas, [['BETA', 'passos'], ['BETA', 'passos'], ['BETA', 'passos']]);
  assert.equal((await erroDe(app.acoes.script({ raia: 'BETA', script: 'descartar_rascunho', alvo: 1 }))).status, 409);
  // Descartado o registro da Train, a train nova abre.
  app.estado.passos = [];
  const r = await app.acoes.pedir({ raia: 'BETA', acao: 'train', caixa: 'staging' });
  assert.equal(r.abertas.length, 1);
  assert.equal(app.abertas.at(-1).titulo, 'Train Staging · BETA (1)');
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
  assert.equal(falha.banco.acoesAtivas().length, 0);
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
  const r = await app.acoes.decidirReview({ raia: 'BETA', pr: 1016, decisao: 'publicar' });
  assert.deepEqual(r, { sessionId: 's1', entrega: 'delivered' });
  assert.deepEqual(app.enviadas, [['s1', textoDaDecisao('publicar', { pr: 1015, veredito: 'approved' })]]);
  app.banco.encerrarSessao('s1', 2_000);
  assert.match((await erroDe(app.acoes.decidirReview({ raia: 'BETA', pr: 1016, decisao: 'descartar' }))).message, /Publicar review/);
});

test('a Train que roda em segundo plano (o run do jp vivo) não é parada: some da sua vez e a gaveta sabe', async () => {
  const app = montar({ registros: { 'vps-dev': ['esteira-hml'] } });
  const r = await app.acoes.pedir({ raia: 'BETA', acao: 'train', caixa: 'staging', maquina: 'vps-dev' });
  app.store.sessoes.s1.status = 'idle';
  app.medicao.saidaDe = { train_rodando: 'sim\n' };
  await app.acoes.tique();
  assert.deepEqual(app.rodadas.filter(([, c]) => c === 'train_rodando'), [['vps-dev', 'train_rodando', { ambiente: 'staging' }]]);
  assert.equal(app.acoes.paradas(), 0);
  assert.equal(app.acoes.daRaia(RAIA).find((a) => a.id === r.abertas[0]).emFundo, true);
  // O run terminou e a sessão continua ociosa: agora sim ela espera você.
  app.medicao.saidaDe = { train_rodando: 'nao\n' };
  await app.acoes.tique();
  assert.equal(app.acoes.paradas(), 1);
  assert.equal(app.acoes.daRaia(RAIA).find((a) => a.id === r.abertas[0]).emFundo, false);
});

test('review com o turno acabado e só o segundo plano rodando: parada, e o rascunho pronto no registro relê os rascunhos', async () => {
  const app = montar({ registros: { 'vps-dev': [{ chave: 'review-1015', rascunhoPronto: true }] } });
  const r = await app.acoes.pedir({ raia: 'BETA', acao: 'review', prs: [1016], maquina: 'vps-dev' });
  app.store.sessoes.s1 = { ...app.store.sessoes.s1, status: 'working', awaiting: true };
  assert.equal(app.acoes.daRaia(RAIA).find((a) => a.id === r.abertas[0]).situacao, 'idle');
  assert.equal(app.acoes.paradas(), 1);
  app.pedidas.length = 0;
  await app.acoes.aoMudarSessao({ status: 'working' }, app.store.sessoes.s1, { hook_event_name: 'Stop' });
  await app.acoes.ocioso();
  await new Promise((resolve) => { setImmediate(resolve); });
  assert.ok(app.pedidas.some(([raia, tipo]) => raia === 'BETA' && tipo === 'passos'), JSON.stringify(app.pedidas));
});
