// test/auditoria-agente.test.js
// A Auditoria (spec-auditoria, 5; #140): ferramentas travadas, o limite duro de 3 escritas, a recusa de comentar issue
// sem o rótulo, as leituras desde a última rodada, o intervalo dos Ajustes e o registro de cada rodada. O `query` do SDK
// e o `gh` são falsos: nenhum teste chama o modelo nem o GitHub.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createBanco } from '../src/banco.js';
import {
  FERRAMENTAS_DA_AUDITORIA, LEITURAS_DA_AUDITORIA, MAX_ESCRITAS, createAuditoriaAgente, escritasDaAuditoria,
} from '../src/auditoria-agente.js';
import { createAuditoriaRoutes } from '../src/auditoria.js';
import { AUDITORIA_PADRAO, normalizeAuditoria } from '../src/config.js';
import { createRegistro } from '../src/registro.js';
import { nomeDoModelo, textoDoAgente } from '../public/auditoria.js';
import { quandoFoi } from '../public/projetos.js';
import { textoDosAjustesDaAuditoria } from '../public/ajustes-auditoria.js';

const MIN = 60_000;
const HORA = 60 * MIN;
const INICIO = Date.parse('2026-12-13T12:00:00Z');
const NBSP = '\u00a0';
const REPO = 'gflexdev/painel-claude';

const ferramentas = {
  createSdkMcpServer: ({ name, tools }) => ({ type: 'sdk', name, tools }),
  tool: (name, descricao, schema, handler) => ({ name, descricao, schema, handler }),
};

const resultado = (texto = 'Nada se repetiu.') => ({
  type: 'result', subtype: 'success', result: texto, total_cost_usd: 0.004,
  modelUsage: { 'claude-haiku-5-5': { inputTokens: 9000, outputTokens: 700, cacheReadInputTokens: 2000, cacheCreationInputTokens: 0, costUSD: 0.004 } },
});

/** O `gh` falso: guarda os args; issues abertas e as que existem por número. */
function ghFalso({ issues = [] } = {}) {
  const chamadas = [];
  let proxima = 200;
  const gh = async (args) => {
    chamadas.push(args);
    const [cmd, sub] = args;
    if (cmd !== 'issue') throw new Error(`gh inesperado: ${args.join(' ')}`);
    if (sub === 'list') return JSON.stringify(issues.filter((i) => i.state === 'OPEN').map(({ number, title, body, comments }) => ({ number, title, body, comments })));
    if (sub === 'view') {
      const i = issues.find((x) => x.number === Number(args[2]));
      if (!i) throw new Error('issue não encontrada');
      return JSON.stringify({ state: i.state, labels: i.labels.map((name) => ({ name })) });
    }
    if (sub === 'create') return `https://github.com/${REPO}/issues/${proxima++}\n`;
    if (sub === 'comment') return `https://github.com/${REPO}/issues/${args[2]}#issuecomment-1\n`;
    throw new Error(`gh inesperado: ${args.join(' ')}`);
  };
  return { gh, chamadas, escritas: () => chamadas.filter((a) => a[1] === 'create' || a[1] === 'comment') };
}

const ISSUES = [
  { number: 150, title: 'O Woodpecker cai toda madrugada', body: 'Visto 4 vezes.', comments: [{}], state: 'OPEN', labels: ['auditoria', 'needs-triage'] },
  { number: 151, title: 'Uma issue qualquer', body: '', comments: [], state: 'OPEN', labels: ['bug'] },
  { number: 152, title: 'Fechada da Auditoria', body: '', comments: [], state: 'CLOSED', labels: ['auditoria'] },
];

/** O `query` falso: cada chamada pega a próxima resposta (uma função das opções → mensagens). */
function sdkFalso() {
  const chamadas = [];
  const respostas = [];
  const query = ({ prompt, options }) => {
    const chamada = { prompt, options, fechada: false };
    chamadas.push(chamada);
    const resposta = respostas.shift() ?? (() => [resultado()]);
    async function* gerar() {
      const mensagens = await resposta(options);
      yield { type: 'system', subtype: 'init', apiKeySource: 'none' };
      for (const m of mensagens) yield m;
    }
    return Object.assign(gerar(), { close: () => { chamada.fechada = true; } });
  };
  return { query, chamadas, respostas };
}

/** Chama uma ferramenta do servidor MCP passado nas opções, como o modelo faria. */
const chamar = async (options, nome, args = {}) => {
  const r = await options.mcpServers.auditoria.tools.find((t) => t.name === nome).handler(args);
  return { erro: r.isError === true, texto: r.content[0].text };
};

function montar({ ajustes = { ...AUDITORIA_PADRAO } } = {}) {
  const relogio = { agora: INICIO };
  const banco = createBanco({ arquivo: ':memory:' });
  const dir = mkdtempSync(join(tmpdir(), 'auditoria-'));
  const registro = createRegistro({ dir, agora: () => relogio.agora });
  const linhas = [];
  const sdk = sdkFalso();
  const gh = ghFalso({ issues: ISSUES });
  const auditoria = createAuditoriaAgente({
    banco, query: sdk.query, ferramentas, claudePath: '/opt/claude/bin/claude', cwd: dir, lerLog: registro.lerLog, gh: gh.gh,
    ajustes: () => ajustes,
    registrar: (linha) => {
      linhas.push(linha);
      registro.registrar(linha);
    },
    agora: () => relogio.agora,
    onErro: (c, e) => assert.fail(`${c}: ${e.message}`),
    gerarId: (() => { let n = 0; return () => `auditoria-${++n}`; })(),
  });
  const limpar = () => { banco.fechar(); rmSync(dir, { recursive: true, force: true }); };
  return { banco, auditoria, sdk, gh, linhas, relogio, registro, ajustes, limpar };
}

test('as ferramentas são travadas: as seis leituras e as duas escritas, nada nativo, sem disco, sem sessão guardada', async () => {
  const m = montar();
  await m.auditoria.pedir();
  const { options } = m.sdk.chamadas[0];
  assert.deepEqual(FERRAMENTAS_DA_AUDITORIA, ['log', 'checkups', 'alarmes', 'acoes', 'issues', 'investigacoes', 'criar_issue', 'comentar_issue'].map((n) => `mcp__auditoria__${n}`));
  assert.deepEqual(options.tools, []);
  assert.deepEqual(options.allowedTools, FERRAMENTAS_DA_AUDITORIA);
  for (const nativa of ['Bash', 'Read', 'Write', 'Edit', 'WebFetch', 'Task', 'Grep']) assert.ok(options.disallowedTools.includes(nativa), nativa);
  assert.equal(options.permissionMode, 'dontAsk');
  assert.deepEqual(Object.keys(options.mcpServers), ['auditoria']);
  assert.deepEqual(options.mcpServers.auditoria.tools.map((t) => t.name), [...LEITURAS_DA_AUDITORIA, 'criar_issue', 'comentar_issue']);
  assert.deepEqual(options.settingSources, []);
  assert.equal(options.settings.disableAllHooks, true);
  assert.equal(options.strictMcpConfig, true);
  assert.equal(options.persistSession, false);
  assert.equal(options.outputFormat, undefined, 'responde em texto');
  assert.equal(options.model, 'claude-haiku-5-5');
  assert.equal(options.canUseTool, undefined);
  assert.match(options.systemPrompt, /no máximo 3 vezes por rodada/);
  // As regras das Investigações (spec-investigar-divergencia, 6): o que cada Origem vira.
  assert.match(options.systemPrompt, /Origem painel[^.]*repet[^.]*issue/);
  assert.match(options.systemPrompt, /Origem devflow[^.]*resposta final[^.]*mesmo uma vez só/);
  assert.match(options.systemPrompt, /Origem trabalho[^.]*não vira nada/);
  assert.match(options.systemPrompt, /discordou[^.]*skill/);
  assert.match(m.sdk.chamadas[0].prompt, /Leia as seis/);
  assert.equal(m.sdk.chamadas[0].fechada, true);
  assert.equal(m.auditoria.conhece('auditoria-1'), true);
  m.limpar();
});

test('o modelo vem dos Ajustes', async () => {
  const m = montar({ ajustes: { intervaloHoras: 6, modelo: 'claude-sonnet-5-5' } });
  await m.auditoria.pedir();
  assert.equal(m.sdk.chamadas[0].options.model, 'claude-sonnet-5-5');
  m.limpar();
});

test('as leituras: log, Checkups, alarmes e histórico das Ações desde a última Auditoria, e as issues abertas da Auditoria', async () => {
  const m = montar();
  m.registro.registrar({ nivel: 'erro', evento: 'leitura.falhou', msg: 'velha' });
  m.banco.gravarCheckup({ em: INICIO - MIN, gatilho: 'intervalo', situacao: 'ok' });
  m.relogio.agora += 5 * MIN;
  await m.auditoria.pedir();
  m.relogio.agora += 3 * HORA;
  m.registro.registrar({ nivel: 'erro', evento: 'leitura.falhou', msg: 'nova' });
  m.banco.gravarCheckup({ em: m.relogio.agora - MIN, gatilho: 'alarme', situacao: 'alerta', achados: [{ alvo: 'vps-dev', diagnostico: 'muda', sugestao: '' }] });
  m.banco.abrirAlarme({ regra: 'maquina_muda', alvo: 'vps-dev', rotulo: 'vps-dev', detalhe: 'sem resposta', abertoEm: m.relogio.agora - 2 * MIN, avisado: true });
  m.banco.registrarAcao({ id: 'a9', projeto: 'BETA', repositorio: '', tipo: 'train', caixa: 'staging', changes: [], titulo: 'Train BETA', estado: 'registrada',
    quem: 'mac', pedidaEm: m.relogio.agora - 10 * MIN }, 'pedida no Mac');
  let lido = null;
  m.sdk.respostas.push(async (options) => {
    lido = Object.fromEntries(await Promise.all(LEITURAS_DA_AUDITORIA.map(async (n) => [n, JSON.parse((await chamar(options, n)).texto)])));
    return [resultado()];
  });
  await m.auditoria.pedir();
  assert.deepEqual(lido.log.linhas.map((l) => l.msg), ['Auditoria: 0 issue(s) criada(s), 0 comentada(s)', 'nova'], 'só desde a rodada anterior');
  assert.deepEqual(lido.checkups.map((c) => c.gatilho), ['alarme']);
  assert.deepEqual(lido.alarmes.map((a) => [a.regra, a.alvo]), [['Máquina muda', 'vps-dev']]);
  assert.deepEqual(lido.acoes.map((e) => [e.acaoId, e.titulo, e.para]), [['a9', 'Train BETA', 'registrada']]);
  assert.deepEqual(lido.issues.map((i) => i.numero), [150, 151], 'só abertas (o gh filtra o rótulo)');
  assert.deepEqual(m.gh.chamadas.find((a) => a[1] === 'list'),
    ['issue', 'list', '-R', REPO, '--label', 'auditoria', '--state', 'open', '--limit', '50', '--json', 'number,title,body,comments']);
  m.limpar();
});

test('a leitura investigacoes: a última de cada Ação proposta ou encerrada desde a última Auditoria, com a Origem e se o dono discordou', async () => {
  const m = montar();
  const divergencia = (id, em) => {
    m.banco.registrarAcao({ id, projeto: 'BETA', repositorio: '', tipo: 'review', changes: [], titulo: `Review ${id}`, estado: 'divergencia', quem: 'mac', pedidaEm: em }, 'x');
    m.banco.transitarAcao(id, { regra: 'sem_rascunho' }, { em, de: 'divergencia', para: 'divergencia', porQue: 'x', regra: 'sem_rascunho' });
    m.banco.criarSessao({ id: `s-${id}`, acaoId: id, modo: 'investigacao', maquina: 'mac', modelo: 'opus', cwd: '/u/dev/beta', abertaEm: em });
  };
  const propor = (id, em, saida, origem, extra = {}) => m.banco.gravarRecomendacao({
    acaoId: id, sessaoId: `s-${id}`, em, saida, origem, causa: `causa de ${id}`, porque: `evidência de ${id}`, ...extra,
  });
  divergencia('velha', INICIO);
  propor('velha', INICIO + MIN, 'refazer', 'maquina');
  divergencia('saiu-agora', INICIO);
  propor('saiu-agora', INICIO + MIN, 'refazer', 'painel');
  m.relogio.agora += 5 * MIN;
  await m.auditoria.pedir();
  m.relogio.agora += 3 * HORA;
  m.banco.registrarSaidaDoDono('saiu-agora', { escolhida: 'refazer', em: m.relogio.agora - 3 * MIN });
  divergencia('discordou', m.relogio.agora - 20 * MIN);
  propor('discordou', m.relogio.agora - 15 * MIN, 'inconclusiva', 'devflow', { falta: 'o transcript' });
  propor('discordou', m.relogio.agora - 10 * MIN, 'resolver', 'devflow', { nota: 'o jp não mandou o sinal' });
  m.banco.registrarSaidaDoDono('discordou', { escolhida: 'refazer', em: m.relogio.agora - 5 * MIN });
  divergencia('aberta', m.relogio.agora - 20 * MIN);
  propor('aberta', m.relogio.agora - 8 * MIN, 'inconclusiva', 'trabalho', { falta: 'o Pipeline' });
  let lido = null;
  m.sdk.respostas.push(async (options) => {
    lido = JSON.parse((await chamar(options, 'investigacoes')).texto);
    return [resultado()];
  });
  await m.auditoria.pedir();
  assert.deepEqual(lido.map((i) => [i.acaoId, i.origem, i.recomendada, i.escolhida, i.discordou]), [
    ['saiu-agora', 'painel', 'refazer', 'refazer', false],
    ['discordou', 'devflow', 'resolver', 'refazer', true],
    ['aberta', 'trabalho', 'inconclusiva', null, false],
  ], 'a velha ficou na rodada de antes; da que propôs duas vezes, vale a última');
  assert.deepEqual(
    (({ titulo, tipo, regra, causa, evidencia }) => ({ titulo, tipo, regra, causa, evidencia }))(lido[1]),
    { titulo: 'Review discordou', tipo: 'review', regra: 'sem_rascunho', causa: 'causa de discordou', evidencia: 'evidência de discordou' },
  );
  m.limpar();
});

test('criar_issue vai ao gh com args fixos: só no repositório do painel, com os rótulos auditoria e needs-triage', async () => {
  const gh = ghFalso();
  const escritas = escritasDaAuditoria({ gh: gh.gh, rodada: INICIO });
  const r = await escritas.criar_issue({ titulo: '--repo outro/repo', corpo: 'O Woodpecker caiu 4 vezes; proposta: tentar de novo.' });
  assert.equal(r.isError, undefined);
  const [args] = gh.escritas();
  assert.deepEqual(args.slice(0, 4), ['issue', 'create', '-R', REPO]);
  assert.equal(args[4], '--title=--repo outro/repo', 'o título vai colado na opção: nunca vira outra opção');
  assert.match(args[5], /^--body=O Woodpecker caiu 4 vezes; proposta: tentar de novo\.\n\n---\n_Aberta pela Auditoria do painel/);
  assert.deepEqual(args.slice(6), ['--label=auditoria', '--label=needs-triage']);
  assert.deepEqual(escritas.criadas, [200]);
  for (const ruim of [{}, { titulo: 'ok ok', corpo: 'curto' }, { titulo: 'duas\nlinhas', corpo: 'x'.repeat(30) }, { titulo: 'x'.repeat(121), corpo: 'x'.repeat(30) }]) {
    assert.equal((await escritas.criar_issue(ruim)).isError, true, JSON.stringify(ruim));
  }
  assert.equal(gh.escritas().length, 1, 'entrada inválida não vai ao gh');
  assert.equal(escritas.usadas(), 1, 'nem gasta vaga');
});

test('o limite duro: no máximo 3 escritas por rodada (criar e comentar somam), mesmo em paralelo', async () => {
  assert.equal(MAX_ESCRITAS, 3);
  const gh = ghFalso({ issues: ISSUES });
  const escritas = escritasDaAuditoria({ gh: gh.gh, rodada: INICIO });
  const corpo = 'Repetiu de novo às 14h, ver o log.';
  await escritas.comentar_issue({ numero: 150, corpo });
  const juntas = await Promise.all([1, 2, 3, 4].map((n) => escritas.criar_issue({ titulo: `Problema ${n}`, corpo })));
  assert.deepEqual(juntas.map((r) => r.isError === true), [false, false, true, true]);
  assert.match(juntas[3].content[0].text, /limite de 3 escritas/);
  assert.equal((await escritas.comentar_issue({ numero: 150, corpo })).isError, true);
  assert.equal(gh.escritas().length, 3, 'o gh escreveu só 3 vezes');
  assert.deepEqual([escritas.criadas, escritas.comentadas], [[200, 201], [150]]);
});

test('comentar_issue só em issue aberta com o rótulo auditoria: as outras são recusadas sem escrever nem gastar vaga', async () => {
  const gh = ghFalso({ issues: ISSUES });
  const escritas = escritasDaAuditoria({ gh: gh.gh, rodada: INICIO });
  const corpo = 'Nova ocorrência: 3 vezes desde as 9h.';
  for (const numero of [151, 152, 999]) {
    const r = await escritas.comentar_issue({ numero, corpo });
    assert.equal(r.isError, true, `#${numero}`);
  }
  assert.match((await escritas.comentar_issue({ numero: 151, corpo })).content[0].text, /não é uma issue aberta com o rótulo auditoria/);
  for (const numero of [0, -1, 1.5, '150']) assert.equal((await escritas.comentar_issue({ numero, corpo })).isError, true, String(numero));
  assert.equal(gh.escritas().length, 0);
  assert.equal(escritas.usadas(), 0);
  const ok = await escritas.comentar_issue({ numero: 150, corpo });
  assert.equal(ok.isError, undefined);
  assert.deepEqual(gh.escritas()[0].slice(0, 5), ['issue', 'comment', '150', '-R', REPO]);
});

test('cada rodada vira um registro (issues criadas e comentadas, tokens, custo) e uma linha auditoria.rodou', async () => {
  const m = montar();
  m.sdk.respostas.push(async (options) => {
    await chamar(options, 'issues');
    await chamar(options, 'comentar_issue', { numero: 150, corpo: 'Caiu de novo às 03:10 (leitura.falhou).' });
    await chamar(options, 'criar_issue', { titulo: 'A vps-dev fica muda toda noite', corpo: 'Alarme Máquina muda 5 vezes desde as 22h.' });
    for (let n = 0; n < 3; n += 1) await chamar(options, 'criar_issue', { titulo: `Mais um ${n}`, corpo: 'Tentando passar do limite da rodada.' });
    return [resultado('Comentei na #150 e abri uma issue.')];
  });
  const r = await m.auditoria.pedir();
  assert.deepEqual([r.criadas, r.comentadas, r.erro, r.resumo], [[200, 201], [150], null, 'Comentei na #150 e abri uma issue.']);
  assert.equal(m.gh.escritas().length, 3);
  assert.deepEqual([r.entrada, r.saida, r.cacheLido, r.custo], [9000, 700, 2000, 0.004]);
  assert.deepEqual(m.banco.ultimaAuditoria(), r);
  const [linha] = m.linhas;
  assert.equal(linha.evento, 'auditoria.rodou');
  assert.equal(linha.nivel, 'info');
  assert.deepEqual([linha.criadas, linha.comentadas, linha.tokens], [[200, 201], [150], 11700]);
  m.limpar();
});

test('rodada que cai fica registrada com o erro e com o que já escreveu', async () => {
  const m = montar();
  m.sdk.respostas.push(async (options) => {
    await chamar(options, 'criar_issue', { titulo: 'Algo repetido', corpo: 'Repetiu 3 vezes, ver o log de hoje.' });
    return [{ type: 'result', subtype: 'error_max_turns' }];
  });
  const r = await m.auditoria.pedir();
  assert.equal(r.erro, 'a rodada parou (error_max_turns)');
  assert.deepEqual(r.criadas, [200]);
  assert.equal(m.linhas[0].nivel, 'erro');
  m.limpar();
});

test('o intervalo dos Ajustes: a primeira espera um intervalo desde que ligou; depois, desde a anterior; nunca duas juntas', async () => {
  const m = montar();
  m.auditoria.tique();
  assert.equal(m.sdk.chamadas.length, 0, 'não roda ao ligar');
  assert.equal(m.auditoria.estado().proxima, INICIO + 3 * HORA);
  m.relogio.agora += 3 * HORA - MIN;
  m.auditoria.tique();
  assert.equal(m.sdk.chamadas.length, 0);
  m.relogio.agora += MIN;
  let soltar;
  m.sdk.respostas.push(() => new Promise((resolve) => { soltar = () => resolve([resultado()]); }));
  m.auditoria.tique();
  m.auditoria.tique();
  const outra = m.auditoria.pedir();
  await new Promise((r) => setImmediate(r));
  assert.equal(m.sdk.chamadas.length, 1, 'uma só em andamento');
  assert.equal(m.auditoria.estado().rodando, true);
  soltar();
  await outra;
  await m.auditoria.ocioso();
  const em = m.relogio.agora;
  assert.deepEqual(m.auditoria.estado(), { ultima: { em, criadas: [], comentadas: [], resumo: 'Nada se repetiu.', erro: null }, proxima: em + 3 * HORA, rodando: false });
  // Mudou o intervalo nos Ajustes: a próxima segue a conta nova.
  m.ajustes.intervaloHoras = 1;
  m.relogio.agora += HORA;
  m.auditoria.tique();
  await m.auditoria.ocioso();
  assert.equal(m.sdk.chamadas.length, 2);
  m.limpar();
});

/** Um pedido falso para as rotas: o corpo em JSON (POST) e se vem do próprio Mac. */
const pedido = (method, corpo, noMac = true) => Object.assign(Readable.from(corpo ? [Buffer.from(JSON.stringify(corpo))] : []), { method, headers: {}, noMac });
async function rodar(rotas, req, caminho) {
  const res = { status: 0, corpo: null, writeHead(s) { this.status = s; }, setHeader() {}, end(texto) { this.corpo = JSON.parse(texto); } };
  const tratou = await rotas.handle(req, res, new URL(`http://x${caminho}`));
  return { tratou, ...res };
}

test('as rotas: GET /api/auditoria traz a Auditoria; os Ajustes dela leem de qualquer lugar e só mudam no Mac', async () => {
  let ajustes = { ...AUDITORIA_PADRAO };
  const rotas = createAuditoriaRoutes({
    alarmes: null,
    issues: { ler: async () => ({ lista: [], erro: null, lidoEm: 0 }) },
    agente: () => ({ ultima: null, proxima: INICIO, rodando: false }),
    ajustes: { get: () => ajustes, set: (p) => { ajustes = normalizeAuditoria({ ...ajustes, ...p }); return ajustes; } },
    isLoopback: (req) => req.noMac,
    hasToken: () => true,
  });
  assert.deepEqual((await rodar(rotas, pedido('GET'), '/api/auditoria')).corpo.data.agente, { ultima: null, proxima: INICIO, rodando: false });
  const lido = await rodar(rotas, pedido('GET', null, false), '/api/ajustes/auditoria');
  assert.deepEqual(lido.corpo.data, { intervaloHoras: 3, modelo: 'claude-haiku-5-5', intervalos: [1, 2, 3, 6, 12, 24], modelos: ['claude-haiku-5-5', 'claude-sonnet-5-5'], canChange: false });
  assert.equal((await rodar(rotas, pedido('POST', { intervaloHoras: 6 }, false), '/api/ajustes/auditoria')).status, 403);
  for (const ruim of [{ intervaloHoras: 5 }, { intervaloHoras: '3' }, { modelo: 'claude-opus-5-5' }, {}]) {
    assert.equal((await rodar(rotas, pedido('POST', ruim), '/api/ajustes/auditoria')).status, 400, JSON.stringify(ruim));
  }
  const salvo = await rodar(rotas, pedido('POST', { intervaloHoras: 6, modelo: 'claude-sonnet-5-5' }), '/api/ajustes/auditoria');
  assert.equal(salvo.status, 200);
  assert.deepEqual([salvo.corpo.data.intervaloHoras, salvo.corpo.data.modelo, salvo.corpo.data.canChange], [6, 'claude-sonnet-5-5', true]);
  assert.deepEqual(ajustes, { intervaloHoras: 6, modelo: 'claude-sonnet-5-5' });
});

test('os Ajustes guardados: o que não está nas listas volta ao padrão (3 h, Haiku)', () => {
  assert.deepEqual(normalizeAuditoria(undefined), { intervaloHoras: 3, modelo: 'claude-haiku-5-5' });
  assert.deepEqual(normalizeAuditoria({ intervaloHoras: 7, modelo: 'gpt' }), { intervaloHoras: 3, modelo: 'claude-haiku-5-5' });
  assert.deepEqual(normalizeAuditoria({ intervaloHoras: 12, modelo: 'claude-sonnet-5-5' }), { intervaloHoras: 12, modelo: 'claude-sonnet-5-5' });
});

test('a tela: a última Auditoria e a próxima; os Ajustes em uma frase', () => {
  assert.equal(textoDoAgente(null, INICIO), null, 'sem o motor, a caixa não aparece');
  assert.deepEqual(textoDoAgente({ ultima: null, proxima: INICIO + 2 * HORA + 10 * MIN, rodando: false }, INICIO),
    { quando: '', texto: 'Nenhuma Auditoria ainda.', proxima: `Próxima em 2${NBSP}h 10${NBSP}min.` });
  const ultima = { em: INICIO - HORA, criadas: [200], comentadas: [150, 151], resumo: '', erro: null };
  assert.deepEqual(textoDoAgente({ ultima, proxima: INICIO + 2 * HORA, rodando: false }, INICIO),
    { quando: quandoFoi(INICIO - HORA, INICIO), texto: `Abriu 1${NBSP}issue e comentou em 2${NBSP}issues.`, proxima: `Próxima em 2${NBSP}h.` });
  assert.equal(textoDoAgente({ ultima: { ...ultima, criadas: [], comentadas: [] }, proxima: INICIO, rodando: true }, INICIO).proxima, 'Rodando agora.');
  assert.equal(textoDoAgente({ ultima: { ...ultima, criadas: [], comentadas: [] }, proxima: INICIO, rodando: false }, INICIO).texto, 'Nada se repetiu: nenhuma issue.');
  assert.equal(textoDoAgente({ ultima: { ...ultima, erro: 'não respondeu em 300 s', comentadas: [] }, proxima: INICIO, rodando: false }, INICIO).texto,
    `Não terminou: não respondeu em 300 s. Abriu 1${NBSP}issue.`);
  assert.equal(textoDoAgente({ ultima: { ...ultima, erro: 'não respondeu em 300 s', criadas: [], comentadas: [] }, proxima: INICIO, rodando: false }, INICIO).texto,
    'Não terminou: não respondeu em 300 s. Não escreveu nada.');
  assert.deepEqual(['claude-haiku-5-5', 'claude-sonnet-5-5'].map(nomeDoModelo), ['Haiku', 'Sonnet']);
  assert.equal(textoDosAjustesDaAuditoria({ intervaloHoras: 3, modelo: 'claude-haiku-5-5' }), `A cada 3${NBSP}h, no Haiku.`);
});
