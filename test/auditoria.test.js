// test/auditoria.test.js
// A tela de Auditoria (spec-auditoria, 3; #138): a rota que junta alarmes, Checkup e issues, o cache das issues do gh
// e o modelo puro da tela (public/auditoria.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAuditoriaRoutes, createIssuesDaAuditoria, motivoDoGh, VALIDADE_DAS_ISSUES_MS } from '../src/auditoria.js';
import {
  avisoDasIssues, duracao, ehAuditoria, linhaDaIssue, linhaDoAlarme, linhaDoFechado, resumoDaAuditoria, textoDoCheckup, VAZIOS,
} from '../public/auditoria.js';

const MIN = 60_000;
const NBSP = ' ';
const GH = JSON.stringify([
  { number: 12, title: 'Leitura velha se repete na BETA', createdAt: '2026-12-11T10:00:00Z', url: 'https://github.com/x/12', comments: [{}, {}] },
  { number: 15, title: 'Máquina muda à noite', createdAt: '2026-12-13T09:00:00Z', url: 'https://github.com/x/15', comments: [] },
]);

function chamar(rotas, { method = 'GET', token = 'ok', caminho = '/api/auditoria' } = {}) {
  const res = { status: 0, body: '', writeHead(s) { this.status = s; }, end(b) { this.body = b; } };
  return rotas.handle({ method, headers: { token }, resume() {} }, res, new URL(`http://x${caminho}`))
    .then((tratou) => ({ tratou, status: res.status, body: res.body ? JSON.parse(res.body).data ?? JSON.parse(res.body) : null }));
}

test('as issues do gh: o que a tela usa (ocorrências = a issue e os comentários), com o rótulo auditoria', async () => {
  const chamadas = [];
  const issues = createIssuesDaAuditoria({ executar: async (args) => { chamadas.push(args); return GH; }, agora: () => 0 });
  const r = await issues.ler();
  assert.equal(r.erro, null);
  assert.deepEqual(r.lista.map((i) => [i.numero, i.ocorrencias]), [[12, 3], [15, 1]]);
  assert.equal(r.lista[0].url, 'https://github.com/x/12');
  assert.ok(chamadas[0].join(' ').includes('--label auditoria --state open'));
});

test('as issues têm cache curto; pedidos juntos esperam a mesma leitura', async () => {
  const relogio = { agora: 0 };
  let vezes = 0;
  const issues = createIssuesDaAuditoria({ executar: async () => { vezes += 1; return GH; }, agora: () => relogio.agora });
  await Promise.all([issues.ler(), issues.ler()]);
  assert.equal(vezes, 1);
  relogio.agora += VALIDADE_DAS_ISSUES_MS - 1;
  await issues.ler();
  assert.equal(vezes, 1);
  relogio.agora += 1;
  await issues.ler();
  assert.equal(vezes, 2);
});

test('sem gh ou sem rede: o motivo vem no erro, a lista é a última boa e a rota não quebra', async () => {
  const relogio = { agora: 0 };
  let falhar = false;
  const issues = createIssuesDaAuditoria({
    executar: async () => { if (falhar) throw new Error('o gh não está instalado no Mac'); return GH; },
    agora: () => relogio.agora,
  });
  await issues.ler();
  falhar = true;
  relogio.agora += VALIDADE_DAS_ISSUES_MS;
  const r = await issues.ler();
  assert.equal(r.erro, 'o gh não está instalado no Mac');
  assert.equal(r.lista.length, 2);
  const vazia = await createIssuesDaAuditoria({ executar: async () => 'não é json', agora: () => 0 }).ler();
  assert.deepEqual(vazia.lista, []);
  assert.ok(vazia.erro);
});

test('GET /api/auditoria: alarmes com o nome da regra, checkup null até o #139 e as issues; token e método', async () => {
  const alarmes = { lista: () => ({
    abertos: [{ id: 1, regra: 'maquina_muda', alvo: 'vps', rotulo: 'vps-dev', detalhe: 'vps-dev sem responder há 6 min', abertoEm: 0 }],
    recentes: [],
  }) };
  const issues = createIssuesDaAuditoria({ executar: async () => GH, agora: () => 0 });
  const rotas = createAuditoriaRoutes({ alarmes, issues, hasToken: (req) => req.headers.token === 'ok' });
  const ok = await chamar(rotas);
  assert.equal(ok.status, 200);
  assert.equal(ok.body.abertos[0].nome, 'Máquina muda');
  assert.equal(ok.body.checkup, null);
  assert.equal(ok.body.issues.lista.length, 2);
  assert.equal((await chamar(rotas, { token: 'x' })).status, 401);
  assert.equal((await chamar(rotas, { method: 'POST' })).status, 405);
  assert.equal((await chamar(rotas, { caminho: '/api/auditoria/alarmes' })).tratou, false);
  // Sem banco (sem alarmes), a tela ainda abre.
  const semBanco = createAuditoriaRoutes({ alarmes: null, issues, checkup: () => ({ em: 5, gatilho: 'alarme', resumo: 'ok' }), hasToken: () => true });
  const r = await chamar(semBanco);
  assert.deepEqual([r.body.abertos, r.body.recentes, r.body.checkup.gatilho], [[], [], 'alarme']);
});

test('o motivo da falha do gh: sem gh, demora, sem login e a primeira linha do erro, sem ponto final', () => {
  assert.equal(motivoDoGh({ code: 'ENOENT' }, ''), 'o gh não está instalado no Mac');
  assert.equal(motivoDoGh({ killed: true }, ''), 'o gh demorou demais para responder');
  assert.equal(motivoDoGh({ code: 4 }, 'To get started with GitHub CLI, please run:  gh auth login\nAlternatively, populate the GH_TOKEN environment variable.'), 'o gh do Mac está sem login');
  assert.equal(motivoDoGh({ code: 1 }, 'error connecting to api.github.com.\ncheck your internet connection'), 'error connecting to api.github.com');
  assert.equal(motivoDoGh({ code: 1, message: '' }, ''), 'o gh falhou');
});

test('o endereço #/auditoria', () => {
  assert.equal(ehAuditoria('#/auditoria'), true);
  assert.equal(ehAuditoria('#/auditoria/'), true);
  assert.equal(ehAuditoria('#/auditorias'), false);
  assert.equal(ehAuditoria('#/mesa'), false);
  assert.equal(ehAuditoria(undefined), false);
});

test('o modelo da tela: resumo, alarme aberto e fechado, Checkup vazio e preenchido, issue, aviso e vazios', () => {
  const agora = 100 * MIN;
  assert.equal(resumoDaAuditoria({ abertos: [], issues: { lista: [] } }), 'nenhum alarme aberto · nenhuma issue');
  assert.equal(resumoDaAuditoria({ abertos: [{}], issues: { lista: [{}, {}] } }), `1${NBSP}alarme aberto · 2${NBSP}issues`);
  assert.equal(resumoDaAuditoria({ abertos: [{}, {}], issues: null }), `2${NBSP}alarmes abertos · nenhuma issue`);

  const aberto = { regra: 'leitura_velha', nome: 'Leitura velha', alvo: 'BETA', rotulo: 'BETA', detalhe: 'BETA: a Fila lida há 50 min', abertoEm: agora - 5 * MIN };
  assert.deepEqual(linhaDoAlarme(aberto, agora), { nome: 'Leitura velha', alvo: 'BETA', quando: `aberto há 5${NBSP}min`, detalhe: 'BETA: a Fila lida há 50 min' });
  // Sem nome (rota antiga), a regra.
  assert.equal(linhaDoAlarme({ ...aberto, nome: undefined }, agora).nome, 'leitura_velha');

  const fechado = { ...aberto, abertoEm: agora - 90 * MIN, fechadoEm: agora - 3 * MIN };
  const f = linhaDoFechado(fechado, agora);
  assert.deepEqual([f.quando, f.durou], [`fechou há 3${NBSP}min`, `durou 1${NBSP}h 27${NBSP}min`]);

  assert.deepEqual([duracao(30_000), duracao(12 * MIN), duracao(120 * MIN)], [`menos de 1${NBSP}min`, `12${NBSP}min`, `2${NBSP}h`]);

  const vazio = textoDoCheckup(null, agora);
  assert.equal(vazio.vazio, true);
  assert.equal(vazio.texto, 'Nenhum Checkup ainda.');
  assert.deepEqual(textoDoCheckup({ em: agora - 2 * MIN, gatilho: 'alarme aberto', resumo: 'tudo certo' }, agora),
    { vazio: false, quando: `há 2${NBSP}min`, gatilho: 'alarme aberto', resumo: 'tudo certo' });

  const issue = linhaDaIssue({ numero: 12, titulo: 'Leitura velha se repete', abertaEm: agora - 3 * 24 * 60 * MIN, url: 'u', ocorrencias: 3 }, agora);
  assert.deepEqual(issue, { titulo: 'Leitura velha se repete', numero: '#12', quando: 'aberta há 3 dias', ocorrencias: `3${NBSP}ocorrências`, url: 'u' });
  assert.equal(linhaDaIssue({ numero: 1, titulo: 't', abertaEm: agora, url: 'u', ocorrencias: 1 }, agora).ocorrencias, `1${NBSP}ocorrência`);

  assert.equal(avisoDasIssues({ lista: [], erro: null }), null);
  assert.match(avisoDasIssues({ lista: [], erro: 'sem rede' }), /^Não consegui ler as issues: sem rede\. Confira com gh auth status no Mac/);
  assert.match(VAZIOS.issues, /^Nenhuma issue da Auditoria\./);
});
