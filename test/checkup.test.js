// test/checkup.test.js
// O Checkup (spec-auditoria, 4; #139): ferramentas travadas, gatilhos e a trava de um por vez, saída conferida, o
// Aviso que não repete e o registro de cada rodada. O `query` do SDK é falso: nenhum teste chama o modelo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createBanco } from '../src/banco.js';
import {
  FERRAMENTAS_DO_CHECKUP, INTERVALO_DO_CHECKUP_MS, LEITURAS_DO_CHECKUP, MODELO_DO_CHECKUP, createCheckup, lerSaida, mesmoAchado,
} from '../src/checkup.js';
import { createRegistro } from '../src/registro.js';
import { createAuditoriaRoutes } from '../src/auditoria.js';
import { avisoNotification } from '../public/aviso.js';
import { diagnosticosRecentes, textoDoCheckup } from '../public/auditoria.js';

const MIN = 60_000;
const INICIO = Date.parse('2026-12-13T12:00:00Z');
const NBSP = ' ';

/** O SDK falso: createSdkMcpServer e tool guardam o que receberam; as ferramentas podem ser chamadas pelo nome. */
const ferramentas = {
  createSdkMcpServer: ({ name, tools }) => ({ type: 'sdk', name, tools }),
  tool: (name, descricao, schema, handler) => ({ name, descricao, schema, handler }),
};

const resultado = (saida, extra = {}) => ({
  type: 'result', subtype: 'success', structured_output: saida, total_cost_usd: 0.0021,
  modelUsage: { [MODELO_DO_CHECKUP]: { inputTokens: 3000, outputTokens: 400, cacheReadInputTokens: 1000, cacheCreationInputTokens: 0, costUSD: 0.0021 } },
  ...extra,
});

/**
 * O `query` falso: cada chamada pega a próxima resposta da fila (uma função que recebe as opções e devolve as
 * mensagens, ou uma promessa delas). Guarda as opções e o prompt de cada chamada.
 */
function sdkFalso() {
  const chamadas = [];
  const respostas = [];
  const query = ({ prompt, options }) => {
    const chamada = { prompt, options, fechada: false };
    chamadas.push(chamada);
    const resposta = respostas.shift() ?? (() => [resultado({ situacao: 'ok', achados: [] })]);
    async function* gerar() {
      const mensagens = await resposta(options);
      yield { type: 'system', subtype: 'init', apiKeySource: 'none' };
      for (const m of mensagens) yield m;
    }
    return Object.assign(gerar(), { close: () => { chamada.fechada = true; } });
  };
  return { query, chamadas, respostas };
}

const acao = (id, estado = 'registrada') => ({
  id, projeto: 'BETA', repositorio: '', tipo: 'train', caixa: 'staging', changes: [{ change: 1185 }], titulo: `Train para Staging · BETA (${id})`,
  estado, quem: 'mac', pedidaEm: INICIO - 30 * MIN,
});

function montar({ comAcao = true } = {}) {
  const relogio = { agora: INICIO };
  const banco = createBanco({ arquivo: ':memory:' });
  const dir = mkdtempSync(join(tmpdir(), 'checkup-'));
  const registro = createRegistro({ dir, agora: () => relogio.agora });
  const linhas = [];
  const sdk = sdkFalso();
  const avisos = [];
  if (comAcao) {
    banco.registrarAcao(acao('a1'), 'pedida no Mac');
    banco.transitarAcao('a1', { estado: 'executando' }, { em: INICIO - 20 * MIN, de: 'registrada', para: 'executando', porQue: 'a sessão abriu' });
  }
  const checkup = createCheckup({
    banco, query: sdk.query, ferramentas, claudePath: '/opt/claude/bin/claude', cwd: dir,
    fontes: {
      lerLog: registro.lerLog,
      raias: () => [{ id: 'BETA', auto: true }],
      estadoDaRaia: () => ({ sincronia: { lidaEm: INICIO - 50 * MIN, lendo: false, motivo: 'o Dev-flow não respondeu' }, passosLidosEm: INICIO - 2 * MIN,
        passos: [{ id: 'p245', passo: 'train', ambiente: 'staging', semSinal: true }, { id: 'p1', semSinal: false }] }),
    },
    avisar: (aviso) => avisos.push(aviso),
    registrar: (linha) => {
      linhas.push(linha);
      registro.registrar(linha);
    },
    agora: () => relogio.agora,
    onErro: (c, e) => assert.fail(`${c}: ${e.message}`),
    gerarId: (() => { let n = 0; return () => `checkup-${++n}`; })(),
  });
  const limpar = () => { banco.fechar(); rmSync(dir, { recursive: true, force: true }); };
  return { banco, checkup, sdk, avisos, linhas, relogio, registro, limpar };
}

test('as ferramentas são travadas: só as quatro leituras, nada nativo, sem disco, sem sessão guardada, no Haiku', async () => {
  const m = montar();
  await m.checkup.pedir('intervalo');
  const { options, prompt } = m.sdk.chamadas[0];
  assert.deepEqual(FERRAMENTAS_DO_CHECKUP, ['mcp__checkup__log', 'mcp__checkup__acoes', 'mcp__checkup__sincronia', 'mcp__checkup__alarmes']);
  assert.deepEqual(options.tools, [], 'nenhuma nativa no contexto');
  assert.deepEqual(options.allowedTools, FERRAMENTAS_DO_CHECKUP);
  for (const nativa of ['Bash', 'Read', 'Write', 'Edit', 'WebFetch', 'WebSearch', 'Task', 'Glob', 'Grep']) assert.ok(options.disallowedTools.includes(nativa), nativa);
  assert.equal(options.permissionMode, 'dontAsk', 'nega sem perguntar o que não está em allowedTools');
  assert.deepEqual(Object.keys(options.mcpServers), ['checkup']);
  assert.deepEqual(options.mcpServers.checkup.tools.map((t) => t.name), [...LEITURAS_DO_CHECKUP]);
  assert.equal(options.strictMcpConfig, true);
  assert.deepEqual(options.settingSources, []);
  assert.equal(options.settings.disableAllHooks, true);
  assert.equal(options.persistSession, false);
  assert.equal(options.model, MODELO_DO_CHECKUP);
  assert.equal(options.model, 'claude-haiku-5-5');
  assert.equal(options.outputFormat.type, 'json_schema');
  assert.equal(options.resume, undefined);
  assert.equal(options.env.ANTHROPIC_API_KEY, undefined, 'o ambiente do motor, sem chave');
  // O dontAsk nega o que não está em allowedTools; nenhum canUseTool que abrisse uma porta.
  assert.equal(options.canUseTool, undefined);
  assert.equal(options.allowDangerouslySkipPermissions, undefined);
  assert.match(prompt, /conferência de 15 min/);
  assert.equal(m.sdk.chamadas[0].fechada, true, 'o processo fecha no fim');
  // Invisível: a sessão da rodada é conhecida (a descoberta não a adota) e não há outra marca no banco.
  assert.equal(m.checkup.conhece('checkup-1'), true);
  assert.equal(m.banco.sessao('checkup-1'), null);
  m.limpar();
});

test('as leituras: o log desde a rodada anterior, as Ações com o histórico, a Sincronia e os alarmes abertos', async () => {
  const m = montar();
  m.registro.registrar({ nivel: 'erro', evento: 'leitura.falhou', msg: 'velha', maquina: 'vps-dev' });
  m.relogio.agora += 5 * MIN;
  await m.checkup.pedir('intervalo');
  m.relogio.agora += 10 * MIN;
  m.registro.registrar({ nivel: 'aviso', evento: 'acao.parou', msg: 'nova', acao: 'a1' });
  m.banco.abrirAlarme({ regra: 'passo_sem_sinal', alvo: 'p245', rotulo: 'Train para Staging · BETA', detalhe: 'o passo #245 sem heartbeat', abertoEm: m.relogio.agora, avisado: true });
  let lido = null;
  m.sdk.respostas.push(async (options) => {
    const ler = async (nome) => JSON.parse((await options.mcpServers.checkup.tools.find((t) => t.name === nome).handler({})).content[0].text);
    lido = Object.fromEntries(await Promise.all(LEITURAS_DO_CHECKUP.map(async (n) => [n, await ler(n)])));
    return [resultado({ situacao: 'ok', achados: [] })];
  });
  await m.checkup.pedir('alarme', m.banco.alarmesAbertos()[0]);
  assert.deepEqual(lido.log.linhas.map((l) => l.msg), ['Checkup (intervalo): ok, 0 achado(s)', 'nova'], 'só desde a rodada anterior');
  assert.equal(lido.acoes.length, 1);
  assert.equal(lido.acoes[0].estado, 'executando');
  assert.deepEqual(lido.acoes[0].historico.map((e) => e.para), ['registrada', 'executando']);
  assert.deepEqual(lido.sincronia, [{ raia: 'BETA', automatica: true, lidaEm: new Date(INICIO - 50 * MIN).toISOString(), lendo: false,
    motivo: 'o Dev-flow não respondeu', passosLidosEm: new Date(INICIO - 2 * MIN).toISOString(), passosSemSinal: [{ id: 'p245', passo: 'train', ambiente: 'staging' }] }]);
  assert.deepEqual(lido.alarmes.map((a) => [a.regra, a.alvo]), [['Passo sem sinal', 'Train para Staging · BETA']]);
  assert.match(m.sdk.chamadas[1].prompt, /Um alarme acabou de abrir: Passo sem sinal em Train para Staging · BETA/);
  m.limpar();
});

test('gatilhos: sem Ação em andamento e sem alarme não roda; com ela, a cada 15 min no tique', async () => {
  const parada = montar({ comAcao: false });
  assert.equal(await parada.checkup.pedir('intervalo'), null);
  parada.checkup.tique();
  parada.relogio.agora += 60 * MIN;
  parada.checkup.tique();
  await parada.checkup.ocioso();
  assert.equal(parada.sdk.chamadas.length, 0, 'Mesa parada e sem alarme: nada');
  parada.limpar();

  const m = montar();
  const tiques = async (minutos) => {
    for (let i = 0; i < minutos; i += 1) {
      m.relogio.agora += MIN;
      m.checkup.tique();
      await m.checkup.ocioso();
    }
  };
  m.checkup.tique();
  await tiques(14);
  assert.equal(m.sdk.chamadas.length, 0, 'antes de 15 min desde que ficou em andamento, não');
  await tiques(1);
  assert.equal(m.sdk.chamadas.length, 1);
  await tiques(14);
  assert.equal(m.sdk.chamadas.length, 1);
  await tiques(1);
  assert.equal(m.sdk.chamadas.length, 2, '15 min depois da anterior');
  m.banco.transitarAcao('a1', { estado: 'resolvida' }, { em: m.relogio.agora, de: 'executando', para: 'resolvida', porQue: 'ok' });
  await tiques(30);
  assert.equal(m.sdk.chamadas.length, 2, 'sem Ação em andamento, o tique não pede');
  m.limpar();
});

test('uma Divergência sozinha não mantém o Checkup; com Ação em andamento, ela segue na leitura para dar contexto', async () => {
  const m = montar();
  const tiques = async (minutos) => {
    for (let i = 0; i < minutos; i += 1) {
      m.relogio.agora += MIN;
      m.checkup.tique();
      await m.checkup.ocioso();
    }
  };
  m.banco.transitarAcao('a1', { estado: 'divergencia' }, { em: m.relogio.agora, de: 'executando', para: 'divergencia', porQue: 'parou' });
  m.checkup.tique();
  await tiques(9 * 60);
  assert.equal(m.sdk.chamadas.length, 0, 'a noite de 13/12: 9 h de Divergência parada, nenhum Checkup');
  assert.equal(await m.checkup.pedir('intervalo'), null);

  m.banco.registrarAcao(acao('a2'), 'pedida no Mac');
  m.checkup.tique();
  await tiques(15);
  assert.equal(m.sdk.chamadas.length, 1, 'a Ação em andamento volta a rodar o Checkup');
  const { tools } = m.sdk.chamadas[0].options.mcpServers.checkup;
  const acoes = JSON.parse((await tools.find((t) => t.name === 'acoes').handler()).content[0].text);
  assert.deepEqual(acoes.map((a) => [a.id, a.estado]), [['a1', 'divergencia'], ['a2', 'registrada']]);
  m.limpar();
});

test('nunca dois ao mesmo tempo: os pedidos durante uma rodada viram no máximo uma rodada seguinte', async () => {
  const m = montar();
  let soltar;
  m.sdk.respostas.push(() => new Promise((resolve) => { soltar = () => resolve([resultado({ situacao: 'ok', achados: [] })]); }));
  const primeira = m.checkup.pedir('intervalo');
  await new Promise((r) => setImmediate(r));
  assert.equal(m.sdk.chamadas.length, 1);
  m.checkup.pedir('intervalo');
  m.checkup.pedir('alarme', { regra: 'maquina_muda', rotulo: 'vps-dev', detalhe: 'sem responder' });
  m.checkup.pedir('intervalo');
  assert.equal(m.sdk.chamadas.length, 1, 'enquanto roda, nenhuma outra começa');
  soltar();
  await primeira;
  await m.checkup.ocioso();
  assert.equal(m.sdk.chamadas.length, 2, 'só uma seguinte');
  assert.match(m.sdk.chamadas[1].prompt, /Máquina muda em vps-dev/, 'o alarme passa na frente do intervalo');
  assert.deepEqual(m.banco.checkupsDesde(0, 10).map((c) => c.gatilho), ['alarme', 'intervalo']);
  m.limpar();
});

test('cada rodada vira um registro com gatilho, situação, achados, tokens e custo, e uma linha checkup.rodou', async () => {
  const m = montar();
  m.sdk.respostas.push(() => {
    m.relogio.agora += 4200;
    return [resultado({ situacao: 'alerta', achados: [{ alvo: 'Train para Staging · BETA', diagnostico: 'O passo #245 está sem heartbeat há 20 min.', sugestao: 'Abra o passo no Dev-flow.' }] })];
  });
  const c = await m.checkup.pedir('intervalo');
  assert.deepEqual({ ...c, id: undefined }, {
    id: undefined, em: INICIO, gatilho: 'intervalo', situacao: 'alerta', ms: 4200, entrada: 3000, saida: 400, cacheLido: 1000, cacheGravado: 0,
    custo: 0.0021, erro: null,
    achados: [{ alvo: 'Train para Staging · BETA', diagnostico: 'O passo #245 está sem heartbeat há 20 min.', sugestao: 'Abra o passo no Dev-flow.' }],
  });
  const linha = m.registro.lerLog({ evento: 'checkup.rodou' })[0];
  assert.deepEqual([linha.nivel, linha.gatilho, linha.situacao, linha.achados, linha.tokens, linha.ms], ['aviso', 'intervalo', 'alerta', 1, 4400, 4200]);
  assert.deepEqual(m.checkup.ultimo(), { em: INICIO, gatilho: 'intervalo', situacao: 'alerta', resumo: 'Alerta em Train para Staging · BETA' });
  m.limpar();
});

test('resposta torta vira rodada com erro registrada, sem Aviso; o init com chave de API também para', async () => {
  const m = montar();
  m.sdk.respostas.push(() => [resultado(undefined, { result: 'Acho que está tudo bem!' })]);
  const torta = await m.checkup.pedir('intervalo');
  assert.equal(torta.erro, 'a resposta não é JSON');
  assert.equal(torta.situacao, null);
  assert.equal(torta.entrada, 3000, 'os tokens gastos ficam no registro');
  m.sdk.respostas.push(() => [resultado({ situacao: 'alerta', achados: [{ alvo: '', diagnostico: 'x', sugestao: '' }] })]);
  assert.equal((await m.checkup.pedir('intervalo')).erro, 'um achado veio sem alvo ou sem diagnóstico');
  m.sdk.respostas.push(() => [{ type: 'result', subtype: 'error_max_turns' }]);
  assert.equal((await m.checkup.pedir('intervalo')).erro, 'a rodada parou (error_max_turns)');
  m.sdk.respostas.push(() => [{ type: 'system', subtype: 'init', apiKeySource: 'ANTHROPIC_API_KEY' }, resultado({ situacao: 'ok', achados: [] })]);
  assert.match((await m.checkup.pedir('intervalo')).erro, /chave de API/);
  assert.equal(m.avisos.length, 0);
  assert.deepEqual(m.linhas.map((l) => l.nivel), ['erro', 'erro', 'erro', 'erro']);
  assert.match(m.checkup.ultimo().resumo, /^Não terminou: /);
  m.limpar();
});

test('o Aviso: achado novo em alerta avisa; o mesmo achado na rodada seguinte não repete; com a Mesa parada, só o registro', async () => {
  const m = montar();
  const achado = (diagnostico, alvo = 'Train para Staging · BETA') => ({ alvo, diagnostico, sugestao: 'Abra o passo.' });
  m.sdk.respostas.push(() => [resultado({ situacao: 'alerta', achados: [achado('O passo #245 da Train está sem heartbeat há 16 min.')] })]);
  await m.checkup.pedir('intervalo');
  assert.equal(m.avisos.length, 1);
  assert.deepEqual(m.avisos[0], { status: 'checkup', name: 'Train para Staging · BETA', diagnostico: 'O passo #245 da Train está sem heartbeat há 16 min.', checkupId: 1 });
  // Uma rodada com erro no meio não zera a memória.
  m.sdk.respostas.push(() => [resultado(undefined, { result: 'torto' })]);
  await m.checkup.pedir('intervalo');
  m.sdk.respostas.push(() => [resultado({ situacao: 'alerta', achados: [
    achado('O passo #245 da Train segue sem heartbeat há 31 min.'),
    achado('A vps-dev não responde há 6 min.', 'vps-dev'),
  ] })]);
  await m.checkup.pedir('intervalo');
  assert.deepEqual(m.avisos.map((a) => a.name), ['Train para Staging · BETA', 'vps-dev'], 'só o novo avisa');
  // Um "ok" no meio: o alerta que volta depois é novo.
  m.sdk.respostas.push(() => [resultado({ situacao: 'ok', achados: [] })]);
  await m.checkup.pedir('intervalo');
  m.sdk.respostas.push(() => [resultado({ situacao: 'alerta', achados: [achado('A vps-dev não responde há 9 min.', 'vps-dev')] })]);
  await m.checkup.pedir('intervalo');
  assert.equal(m.avisos.length, 3);
  m.limpar();

  const parada = montar({ comAcao: false });
  parada.banco.abrirAlarme({ regra: 'maquina_muda', alvo: 'vps-dev', rotulo: 'vps-dev', detalhe: 'sem responder', abertoEm: INICIO, avisado: false });
  parada.sdk.respostas.push(() => [resultado({ situacao: 'alerta', achados: [achado('A vps-dev não responde.', 'vps-dev')] })]);
  const c = await parada.checkup.pedir('alarme', parada.banco.alarmesAbertos()[0]);
  assert.equal(c.situacao, 'alerta', 'com alarme aberto roda');
  assert.equal(parada.avisos.length, 0, 'sem Ação em andamento, a trava dos alarmes: sem Aviso');
  parada.limpar();

  const soDivergencia = montar();
  soDivergencia.banco.transitarAcao('a1', { estado: 'divergencia' }, { em: INICIO, de: 'executando', para: 'divergencia', porQue: 'parou' });
  soDivergencia.banco.abrirAlarme({ regra: 'maquina_muda', alvo: 'vps-dev', rotulo: 'vps-dev', detalhe: 'sem responder', abertoEm: INICIO, avisado: false });
  soDivergencia.sdk.respostas.push(() => [resultado({ situacao: 'alerta', achados: [achado('A vps-dev não responde.', 'vps-dev')] })]);
  await soDivergencia.checkup.pedir('alarme', soDivergencia.banco.alarmesAbertos()[0]);
  assert.equal(soDivergencia.avisos.length, 0, 'só uma Divergência: o alerta fica no registro');
  soDivergencia.limpar();
});

test('o Aviso do Checkup abre a Auditoria, com o alvo no título e o diagnóstico no corpo', () => {
  const n = avisoNotification({ status: 'checkup', name: 'vps-dev', diagnostico: 'A vps-dev não responde há 6 min.', checkupId: 7 });
  assert.equal(n.title, 'Checkup: vps-dev');
  assert.equal(n.body, 'A vps-dev não responde há 6 min.');
  assert.equal(n.url, '/#/auditoria');
  assert.equal(n.tag, 'checkup-7-vps-dev');
});

test('lerSaida: o objeto ou o texto com JSON (com cerca), cortado nos limites; o resto lança', () => {
  assert.deepEqual(lerSaida('```json\n{"situacao":"ok","achados":[]}\n```'), { situacao: 'ok', achados: [] });
  const longo = lerSaida({ situacao: 'alerta', achados: [{ alvo: ' a ', diagnostico: 'd'.repeat(900) }] });
  assert.deepEqual([longo.achados[0].alvo, longo.achados[0].diagnostico.length, longo.achados[0].sugestao], ['a', 600, '']);
  assert.equal(lerSaida({ situacao: 'ok', achados: Array.from({ length: 20 }, () => ({ alvo: 'a', diagnostico: 'd' })) }).achados.length, 10);
  assert.throws(() => lerSaida({ situacao: 'talvez', achados: [] }), /situação/);
  assert.throws(() => lerSaida({ situacao: 'ok' }), /lista de achados/);
  assert.throws(() => lerSaida(null), /situação/);
});

test('mesmoAchado: o mesmo alvo (um contém o outro) e metade das palavras do diagnóstico, sem números', () => {
  const a = { alvo: 'Train para Staging · BETA', diagnostico: 'O passo #245 da Train está sem heartbeat há 16 min.' };
  assert.equal(mesmoAchado(a, { alvo: 'a Ação Train para Staging · BETA', diagnostico: 'O passo #245 da Train segue sem heartbeat há 31 min.' }), true);
  assert.equal(mesmoAchado(a, { alvo: 'vps-dev', diagnostico: a.diagnostico }), false);
  assert.equal(mesmoAchado(a, { alvo: a.alvo, diagnostico: 'A sessão da Ação saiu com erro de login.' }), false);
});

test('a tela: o último Checkup e os diagnósticos das 24 h (repetidos juntos) com os alarmes fechados, pela rota', async () => {
  const m = montar();
  const achado = { alvo: 'vps-dev', diagnostico: 'A vps-dev não responde há 6 min.', sugestao: 'Confira a VPN.' };
  m.sdk.respostas.push(() => [resultado({ situacao: 'alerta', achados: [achado] })]);
  await m.checkup.pedir('intervalo');
  m.relogio.agora += 15 * MIN;
  m.sdk.respostas.push(() => [resultado({ situacao: 'alerta', achados: [{ ...achado, diagnostico: 'A vps-dev não responde há 21 min.' }] })]);
  await m.checkup.pedir('intervalo');
  assert.deepEqual(m.checkup.diagnosticos(), [{ ...achado, diagnostico: 'A vps-dev não responde há 21 min.', em: INICIO + 15 * MIN, situacao: 'alerta', vezes: 2 }]);
  m.relogio.agora += 25 * 60 * MIN;
  assert.deepEqual(m.checkup.diagnosticos(), [], 'só as últimas 24 h');
  m.relogio.agora -= 25 * 60 * MIN;

  const rotas = createAuditoriaRoutes({
    alarmes: { lista: () => ({ abertos: [], recentes: [{ regra: 'maquina_muda', alvo: 'vps-dev', rotulo: 'vps-dev', detalhe: 'x', abertoEm: INICIO - 30 * MIN, fechadoEm: INICIO + 20 * MIN }] }) },
    issues: { ler: async () => ({ lista: [], erro: null, lidoEm: 0 }) },
    checkup: () => m.checkup.ultimo(),
    diagnosticos: () => m.checkup.diagnosticos(),
    hasToken: () => true,
  });
  let corpo;
  const res = { writeHead() {}, setHeader() {}, end(texto) { corpo = JSON.parse(texto); } };
  await rotas.handle({ method: 'GET', resume() {}, headers: {} }, res, new URL('http://x/api/auditoria'));
  assert.equal(corpo.data.checkup.gatilho, 'intervalo');
  assert.equal(corpo.data.diagnosticos.length, 1);

  const agora = INICIO + 30 * MIN;
  const c = textoDoCheckup(corpo.data.checkup, agora);
  assert.deepEqual([c.gatilho, c.resumo], [`conferência de 15${NBSP}min`, 'Alerta em vps-dev']);
  const linhas = diagnosticosRecentes(corpo.data, agora);
  assert.deepEqual(linhas.map((l) => [l.nome, l.alvo]), [['Máquina muda', 'vps-dev'], ['vps-dev', 'alerta do Checkup']], 'do mais novo ao mais antigo');
  assert.deepEqual([linhas[1].durou, linhas[1].detalhe, linhas[1].sugestao], [`visto em 2${NBSP}rodadas`, 'A vps-dev não responde há 21 min.', 'Confira a VPN.']);
  m.limpar();
});

test('o intervalo é de 15 min', () => {
  assert.equal(INTERVALO_DO_CHECKUP_MS, 15 * MIN);
});
