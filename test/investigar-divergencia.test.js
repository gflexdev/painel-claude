// test/investigar-divergencia.test.js
// A Investigação de uma Divergência (spec-investigar-divergencia, 2 e 3): as leituras travadas na Ação, o retrato que
// vai no primeiro pedido e a skill, com uma seção por regra. Banco de verdade em memória; o log é uma lista.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { REGRAS_DE_DIVERGENCIA } from '../src/acoes.js';
import { createBanco } from '../src/banco.js';
import { JANELA_ANTES_MS, LEITURAS_DA_INVESTIGACAO, MAX_ITENS_DO_TRANSCRIPT, MAX_TEXTO_DO_TRANSCRIPT, leiturasDaInvestigacao, lerSkill, pedidoDaInvestigacao, secoesDasRegras } from '../src/investigacao.js';

const MIN = 60_000;
const PEDIDA = Date.parse('2026-12-13T22:00:00Z');

function montar(fontes = {}) {
  const banco = createBanco({ arquivo: ':memory:' });
  banco.salvarProjeto(null, { nome: 'JAGUAR', cliente: null, pastas: { mac: '/m/jaguar' }, repositorios: [], apelidos: [] }, 1);
  const acao = (id, o = {}) => banco.registrarAcao({
    id, projeto: 'JAGUAR', repositorio: '', tipo: 'train', caixa: 'staging', changes: [{ change: 1185, pr: 1184 }], titulo: 'Train Staging · BETA (1)',
    estado: 'registrada', quem: 'mac', maquina: 'vps-dev', comando: '/jp:flow train staging --session', pedidaEm: PEDIDA, ...o,
  }, 'pedida por você no Mac');
  acao('velha', { pedidaEm: PEDIDA - 60 * MIN });
  acao('a1', { refeitaDe: 'velha' });
  acao('outra', { pedidaEm: PEDIDA + MIN });
  banco.transitarAcao('a1', { estado: 'executando', maquina: 'vps-dev' }, { em: PEDIDA + MIN, de: 'registrada', para: 'executando', porQue: 'a sessão abriu na máquina vps-dev' });
  banco.transitarAcao('a1', { estado: 'divergencia', motivo: 'parou de dar sinal há 20 min', regra: 'prazo_executando' },
    { em: PEDIDA + 36 * MIN, de: 'executando', para: 'divergencia', porQue: 'parou de dar sinal há 20 min', regra: 'prazo_executando' });
  banco.criarSessao({ id: 's1', acaoId: 'a1', modo: 'publicacao', maquina: 'vps-dev', modelo: 'sonnet', cwd: '/home/dev/jaguar', abertaEm: PEDIDA + MIN });
  const em = (min) => new Date(PEDIDA + min * MIN).toISOString();
  const log = [
    { em: em(-40), evento: 'acao.transicao', acao: 'a1', msg: 'antes da janela' },
    { em: em(-20), evento: 'maquina.caiu', maquina: 'vps-dev', msg: 'a vps-dev não respondeu' },
    { em: em(1), evento: 'acao.transicao', acao: 'a1', raia: 'BETA', msg: 'train: registrada → executando' },
    { em: em(2), evento: 'medicao.falhou', raia: 'OUTRA', maquina: 'mac', msg: 'de outra raia e outra máquina' },
    { em: em(3), evento: 'medicao.lida', raia: 'BETA', msg: 'a Fila da raia' },
    { em: em(4), evento: 'acao.transicao', acao: 'outra', raia: 'OUTRA', maquina: 'mac', msg: 'outra Ação' },
    { em: em(30), evento: 'mac.acordou', msg: 'o Mac acordou depois de 13 min dormindo' },
  ];
  const filtros = [];
  const lerLog = (f) => {
    filtros.push(f);
    return log.filter((l) => Date.parse(l.em) >= f.desde && Date.parse(l.em) <= f.ate);
  };
  const leituras = leiturasDaInvestigacao({ acaoId: 'a1', banco, lerLog, raiaDe: (a) => (a.projeto === 'JAGUAR' ? 'BETA' : null), agora: () => PEDIDA + 40 * MIN, ...fontes });
  return { banco, leituras, filtros };
}

test('historico_da_acao: a Ação, as transições com hora e porquê, as sessões e a Ação que ela refez', () => {
  const { leituras } = montar();
  const h = leituras.historico_da_acao();
  assert.equal(h.acao.id, 'a1');
  assert.equal(h.acao.regra, 'prazo_executando');
  assert.equal(h.acao.maquina, 'vps-dev');
  assert.deepEqual(h.historico.map((e) => [e.em, e.para, e.porQue, e.regra]), [
    ['2026-12-13T22:00:00.000Z', 'registrada', 'pedida por você no Mac', null],
    ['2026-12-13T22:01:00.000Z', 'executando', 'a sessão abriu na máquina vps-dev', null],
    ['2026-12-13T22:36:00.000Z', 'divergencia', 'parou de dar sinal há 20 min', 'prazo_executando'],
  ]);
  assert.deepEqual(h.sessoes.map((s) => [s.id, s.modo, s.maquina, s.abertaEm]), [['s1', 'publicacao', 'vps-dev', '2026-12-13T22:01:00.000Z']]);
  assert.equal(h.refeitaDe.id, 'velha');
  assert.deepEqual(h.refeitaDe.historico.map((e) => e.para), ['registrada']);
  assert.equal(h.refeitaPor, null);
});

test('log: do pedido menos 30 min até agora, só as linhas da Ação, da Raia ou da máquina dela, e o sono do Mac', () => {
  const { leituras, filtros } = montar();
  const r = leituras.log();
  assert.deepEqual(filtros, [{ desde: PEDIDA - JANELA_ANTES_MS, ate: PEDIDA + 40 * MIN }]);
  assert.equal(JANELA_ANTES_MS, 30 * MIN);
  assert.deepEqual(r.linhas.map((l) => l.msg), ['a vps-dev não respondeu', 'train: registrada → executando', 'a Fila da raia', 'o Mac acordou depois de 13 min dormindo']);
  assert.deepEqual([r.desde, r.ate, r.total], ['2026-12-13T21:30:00.000Z', '2026-12-13T22:40:00.000Z', 4]);
});

test('as leituras não têm argumento: só leem esta Ação, mesmo pedindo outra', () => {
  const { leituras } = montar();
  assert.deepEqual(LEITURAS_DA_INVESTIGACAO.map((l) => l.nome), ['historico_da_acao', 'log', 'transcript_da_acao', 'devflow', 'sono_do_mac', 'alarmes_e_checkups']);
  assert.equal(leituras.historico_da_acao({ acaoId: 'outra' }).acao.id, 'a1');
});

test('a Ação que sumiu do banco: a leitura lança e o servidor devolve o erro como resultado', () => {
  const { banco } = montar();
  const leituras = leiturasDaInvestigacao({ acaoId: 'nada', banco, lerLog: () => [], raiaDe: () => null, agora: () => PEDIDA });
  assert.throws(() => leituras.historico_da_acao(), /a Ação não existe/);
  assert.throws(() => leituras.log(), /a Ação não existe/);
});

test('o primeiro pedido: a skill e o retrato (Ação, regra, motivo, Changes, máquina e o porquê de cada transição)', () => {
  const { leituras } = montar();
  const { acao, historico } = leituras.historico_da_acao();
  const texto = pedidoDaInvestigacao({ acao, historico, skill: '---\nname: investigar-divergencia\n---\n\n# Investigar uma Divergência\nroteiro' });
  assert.match(texto, /^# Investigar uma Divergência\nroteiro/);
  for (const trecho of ['Train Staging · BETA (1)', 'tipo train', 'regra prazo_executando', 'parou de dar sinal há 20 min', '#1185 (PR #1184)',
    'máquina vps-dev', '/jp:flow train staging --session', '22:36Z executando → divergencia: parou de dar sinal há 20 min']) {
    assert.ok(texto.includes(trecho), `falta "${trecho}" no pedido`);
  }
});

test('a Divergência de antes da regra (null) diz que a regra não foi gravada', () => {
  const texto = pedidoDaInvestigacao({ acao: { id: 'x', titulo: 'T', tipo: 'review', regra: null, motivo: 'm', changes: [], maquina: null }, historico: [], skill: 's' });
  assert.match(texto, /regra não gravada/);
});

test('a skill tem uma seção para cada regra que produz Divergência', () => {
  const secoes = secoesDasRegras(lerSkill());
  const faltam = REGRAS_DE_DIVERGENCIA.filter((r) => !secoes.includes(r));
  assert.deepEqual(faltam, [], `a skill skills/investigar-divergencia/SKILL.md não tem a seção "### \`<regra>\`" de: ${faltam.join(', ')}`);
  assert.deepEqual(secoes.filter((s) => !REGRAS_DE_DIVERGENCIA.includes(s)), [], 'seção de uma regra que não existe');
});

test('a skill tem o roteiro, os casos já vistos e as regras de conduta', () => {
  const skill = lerSkill();
  for (const titulo of ['## Roteiro', '## Regras', '## Casos já vistos', '## Conduta']) assert.ok(skill.includes(titulo), `falta ${titulo}`);
  for (const caso of ['12–13/12', 'JAGUAR-BETA', '13/12', '22:40', '#1277', '14/12']) assert.ok(skill.includes(caso), `falta o caso ${caso}`);
  assert.match(skill, /inconclusiva/);
});

test('alarmes_e_checkups: os alarmes desta Ação e as rodadas do Checkup na janela dela, em ordem de hora', async () => {
  const { banco, leituras } = montar();
  const antes = banco.abrirAlarme({ regra: 'maquina_muda', alvo: 'vps-dev', rotulo: 'vps-dev', detalhe: 'fechado antes da janela', abertoEm: PEDIDA - 3 * 60 * MIN, avisado: false });
  banco.fecharAlarme(antes.id, PEDIDA - 2 * 60 * MIN);
  banco.abrirAlarme({ regra: 'maquina_muda', alvo: 'vps-x', rotulo: 'vps-x', detalhe: 'de outra máquina', abertoEm: PEDIDA + 5 * MIN, avisado: false });
  banco.abrirAlarme({ regra: 'leitura_velha', alvo: 'BETA', rotulo: 'BETA', detalhe: 'BETA: os passos lidos há 16 min', abertoEm: PEDIDA + 10 * MIN, avisado: true });
  banco.abrirAlarme({ regra: 'passo_sem_sinal', alvo: 'p1', rotulo: 'Train Staging · BETA (1)', detalhe: 'o passo da Train sem heartbeat desde 22:15', abertoEm: PEDIDA + 20 * MIN, avisado: true });
  banco.gravarCheckup({ em: PEDIDA - 60 * MIN, gatilho: 'intervalo', situacao: 'ok' });
  banco.gravarCheckup({ em: PEDIDA + 25 * MIN, gatilho: 'alarme', situacao: 'alerta', achados: [{ alvo: 'Train', diagnostico: 'sem heartbeat', sugestao: 'olhar a vps-dev' }] });
  const r = await leituras.alarmes_e_checkups();
  assert.deepEqual([r.desde, r.ate], ['2026-12-13T21:30:00.000Z', '2026-12-13T22:40:00.000Z']);
  assert.deepEqual(r.alarmes, [
    { regra: 'Leitura velha', alvo: 'BETA', detalhe: 'BETA: os passos lidos há 16 min', abertoEm: '2026-12-13T22:10:00.000Z', fechadoEm: null },
    { regra: 'Passo sem sinal', alvo: 'Train Staging · BETA (1)', detalhe: 'o passo da Train sem heartbeat desde 22:15', abertoEm: '2026-12-13T22:20:00.000Z', fechadoEm: null },
  ]);
  assert.deepEqual(r.checkups, [{ em: '2026-12-13T22:25:00.000Z', gatilho: 'alarme', situacao: 'alerta', erro: null, achados: [{ alvo: 'Train', diagnostico: 'sem heartbeat', sugestao: 'olhar a vps-dev' }] }]);
});

const PMSET = [
  '2026-12-13 18:10:00 -0300 Sleep               \tEntering Sleep state due to \'Idle Sleep\' Using Batt (Charge:80%) 40 secs',
  '2026-12-13 19:05:12 -0300 Sleep               \tEntering Sleep state due to \'Maintenance Sleep\':TCPKeepAlive=active Using Batt (Charge:78%) 94 secs',
  '2026-12-13 19:05:14 -0300 Wake Requests       \t[process=dasd request=SleepService deltaSecs=1034]',
  '2026-12-13 19:12:40 -0300 Assertions          \tPID 87659(Caffeine) Created PreventUserIdleDisplaySleep',
  '2026-12-13 19:20:01 -0300 DarkWake            \tDarkWake from Deep Idle [CDNPB] : due to rtc/Maintenance Using AC (Charge:98%)',
  '2026-12-13 19:18:00 -0300 Wake                \tWake from Deep Idle [CDNVA] : due to UserActivity Assertion Using BATT',
  '2026-12-13 19:50:00 -0300 Sleep               \tdepois de agora',
].join('\n');

test('sono_do_mac: o pmset do Mac na janela da Ação, só Sleep, Wake e DarkWake, em ordem e em UTC', async () => {
  const scripts = [];
  const { leituras } = montar({ rodarNoMac: async (script) => { scripts.push(script); return PMSET; } });
  const r = await leituras.sono_do_mac();
  assert.match(scripts[0], /pmset -g log/);
  assert.deepEqual([r.desde, r.ate], ['2026-12-13T21:30:00.000Z', '2026-12-13T22:40:00.000Z']);
  assert.deepEqual(r.eventos.map((e) => [e.em, e.tipo]), [
    ['2026-12-13T22:05:12.000Z', 'Sleep'],
    ['2026-12-13T22:18:00.000Z', 'Wake'],
    ['2026-12-13T22:20:01.000Z', 'DarkWake'],
  ]);
  assert.match(r.eventos[0].detalhe, /^Entering Sleep state due to 'Maintenance Sleep'/);
});

test('sono_do_mac: o pmset que falha lança, e o servidor devolve o erro como resultado', async () => {
  const { leituras } = montar({ rodarNoMac: async () => { throw new Error('demorou demais para responder'); } });
  await assert.rejects(leituras.sono_do_mac(), /demorou demais/);
});

const assistente = (...blocos) => ({ type: 'assistant', message: { role: 'assistant', content: blocos } });
const usuario = (conteudo) => ({ type: 'user', message: { role: 'user', content: conteudo } });

test('transcript_da_acao: o fim de cada sessão da Ação, com o texto, as ferramentas e os resultados, cortados', async () => {
  const saidaLonga = `${'x'.repeat(5000)}\nrun terminou: saída 0`;
  const conversa = [
    usuario('/jp:flow train staging --session'),
    ...Array.from({ length: 60 }, (_, i) => assistente({ type: 'text', text: `passo ${i}` })),
    assistente({ type: 'tool_use', id: 't1', name: 'Bash', input: { command: 'jp train run --background' } }),
    usuario([{ type: 'tool_result', tool_use_id: 't1', content: [{ type: 'text', text: saidaLonga }] }]),
    usuario([{ type: 'tool_result', tool_use_id: 't2', content: 'permissão negada', is_error: true }]),
    { ...assistente({ type: 'text', text: 'de um subagente' }), parent_tool_use_id: 't9' },
    { ...usuario('o corpo da skill'), isMeta: true },
    assistente({ type: 'text', text: `A Train terminou. ${'y'.repeat(3000)}` }),
  ];
  const lidas = [];
  const { banco, leituras } = montar({
    lerMensagens: async (s) => {
      lidas.push(s.id);
      if (s.maquina === 'vps-x') throw new Error('a vps-x não respondeu');
      return conversa;
    },
  });
  banco.criarSessao({ id: 's2', acaoId: 'a1', modo: 'publicacao', maquina: 'vps-x', modelo: 'sonnet', cwd: '/home/dev/jaguar', abertaEm: PEDIDA + 2 * MIN });
  banco.criarSessao({ id: 'inv', acaoId: 'a1', modo: 'investigacao', maquina: 'mac', modelo: 'opus', cwd: '/m/jaguar', abertaEm: PEDIDA + 40 * MIN });
  banco.criarSessao({ id: 'de-outra', acaoId: 'outra', modo: 'publicacao', maquina: 'mac', modelo: 'sonnet', cwd: '/m/jaguar', abertaEm: PEDIDA });
  const r = await leituras.transcript_da_acao();
  assert.deepEqual(lidas, ['s1', 's2'], 'nem a própria Investigação nem a sessão de outra Ação');
  const [s1, s2] = r.sessoes;
  assert.deepEqual([s1.sessao, s1.maquina, s1.modo, s1.total], ['s1', 'vps-dev', 'publicacao', 65]);
  assert.equal(s1.itens.length, MAX_ITENS_DO_TRANSCRIPT);
  assert.deepEqual(s1.itens.slice(-4).map((i) => i.tipo), ['ferramenta', 'resultado', 'resultado', 'claude']);
  const [ferramenta, resultado, erro, fim] = s1.itens.slice(-4);
  assert.match(ferramenta.texto, /jp train run --background/);
  assert.ok(resultado.texto.endsWith('run terminou: saída 0'), 'do resultado fica o fim: a saída do script');
  assert.ok(resultado.texto.length <= MAX_TEXTO_DO_TRANSCRIPT);
  assert.deepEqual([erro.texto, erro.erro], ['permissão negada', true]);
  assert.ok(fim.texto.startsWith('A Train terminou.') && fim.texto.length <= MAX_TEXTO_DO_TRANSCRIPT);
  assert.ok(JSON.stringify(r).length < 40_000, 'o transcript chega cortado');
  assert.deepEqual(s2, { sessao: 's2', maquina: 'vps-x', modo: 'publicacao', erro: 'a vps-x não respondeu' });
});

test('devflow: os passos da Raia, o passo da Ação, os eventos dos PRs dela e os rascunhos da máquina dela', async () => {
  const chamadas = [];
  const medicao = {
    passosAgora: async (raia) => {
      chamadas.push(['passos', raia]);
      return [{ id: 'p1', passo: 'train', ambiente: 'staging', pr: null, sinal: '2026-12-13T22:15:00Z', semSinal: false }, { id: 'p2', passo: 'review', pr: 99 }];
    },
    rodar: async (raia, maquina, chamada, extra = {}) => {
      chamadas.push([chamada, raia, maquina, extra.pr ?? null]);
      if (chamada === 'eventos') return JSON.stringify({ events: [{ type: 'deploy_staging', at: '2026-12-13T22:40:00Z', actor: 'jp' }] });
      return JSON.stringify([{ pr: 1277, veredito: 'aprovar', achados: 0, at: '2026-12-13T22:30:00Z' }]);
    },
  };
  const { leituras } = montar({ medicao });
  const r = await leituras.devflow();
  assert.deepEqual(chamadas, [['passos', 'BETA'], ['eventos', 'BETA', 'mac', 1184], ['rascunhos', 'BETA', 'vps-dev', null]]);
  assert.equal(r.raia, 'BETA');
  assert.deepEqual(r.passoDaAcao, { id: 'p1', passo: 'train', ambiente: 'staging', pr: null, sinal: '2026-12-13T22:15:00Z', semSinal: false });
  assert.equal(r.passos.length, 2);
  assert.deepEqual(r.eventos, { 1184: [{ tipo: 'deploy_staging', em: '2026-12-13T22:40:00.000Z', autor: 'jp' }] });
  assert.deepEqual(r.rascunhos, [{ pr: 1277, veredito: 'aprovar', achados: 0, em: '2026-12-13T22:30:00Z' }]);
});

test('devflow: cada parte que falha traz o erro dela, e as outras chegam', async () => {
  const falha = (texto) => async () => { throw new Error(texto); };
  const medicao = {
    passosAgora: falha('o Dev-flow não respondeu'),
    rodar: async (raia, maquina, chamada) => {
      if (chamada === 'rascunhos') throw new Error('a vps-dev não respondeu');
      return JSON.stringify({ events: [] });
    },
  };
  const { leituras } = montar({ medicao });
  const r = await leituras.devflow();
  assert.deepEqual(r.passos, { erro: 'o Dev-flow não respondeu' });
  assert.equal(r.passoDaAcao, null);
  assert.deepEqual(r.eventos, { 1184: [] });
  assert.deepEqual(r.rascunhos, { erro: 'a vps-dev não respondeu' });
});

test('devflow: a Ação sem Raia na Mesa lança, e o servidor devolve o erro', async () => {
  const { banco } = montar();
  const leituras = leiturasDaInvestigacao({ acaoId: 'a1', banco, lerLog: () => [], raiaDe: () => null, agora: () => PEDIDA, medicao: {} });
  await assert.rejects(leituras.devflow(), /sem Raia/);
});
