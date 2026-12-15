// test/financas-contas.test.js
// A área Contas (gflexdev/financas#34): o repasse das Conexões e das Reservas ao serviço (src/financas.js) e os textos da
// área (public/financas-contas.js), como funções puras. Bancos, valores e datas de exemplo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Readable } from 'node:stream';
import { createFinancas, createFinancasRoutes } from '../src/financas.js';
import { createScreenTokenCheck } from '../src/tokens.js';
import { isDisplayRoute } from '../src/bancada.js';
import { contasDaArea, linhasDasConexoes, MOVIMENTOS_NA_CONTA, reservasPorTipo, VER_NO_EXTRATO } from '../public/financas-contas.js';

const NBSP = ' ';
const AJUSTE = { url: 'https://financas.exemplo.test', token: 'segredo-do-servico-123', accessId: 'id-do-access', accessSecret: 'segredo-do-access-456' };
const CONEXOES = {
  limit: 5, available: 2,
  connections: [
    { id: 'item-1', bank: 'Banco Alfa', status: 'UPDATED', lastUpdatedAt: '2026-12-14T09:00:00.000Z', consentExpiresAt: '2026-12-11', consentDaysLeft: -3 },
    { id: 'item-2', bank: 'Banco Beta', status: 'UPDATED', lastUpdatedAt: '2026-12-13T10:00:00.000Z', consentExpiresAt: '2026-12-24', consentDaysLeft: 10 },
    { id: 'item-3', bank: 'Banco Gama', status: 'UPDATED', lastUpdatedAt: '2026-12-14T11:30:00.000Z', consentExpiresAt: '2027-03-01', consentDaysLeft: 77 },
    { id: 'item-4', bank: null, status: 'LOGIN_ERROR', lastUpdatedAt: null, consentExpiresAt: null, consentDaysLeft: null },
  ],
};
const RESERVAS = {
  total: 2050.3, readAt: '2026-12-12T12:00:00.000Z',
  groups: [
    { group: 'renda-fixa', total: 1500.3, count: 2 },
    { group: 'fundos', total: 300, count: 1 },
    { group: 'previdencia', total: 200, count: 1 },
    { group: 'outros', total: 50, count: 1 },
  ],
};
const AGORA = Date.parse('2026-12-14T12:00:00.000Z');

function pedirPelaRota(rotas, { token = 'ok', caminho, method = 'GET' } = {}) {
  const req = Readable.from([]);
  Object.assign(req, { method, headers: { authorization: token ? `Bearer ${token}` : '', 'content-length': '0' } });
  const res = { status: 0, body: '', writeHead(s) { this.status = s; }, end(b) { this.body = b; } };
  return rotas.handle(req, res, new URL(`http://x${caminho}`))
    .then((tratou) => ({ tratou, status: res.status, corpo: res.body ? JSON.parse(res.body) : null }));
}

function servicoFalso(resposta) {
  const pedidos = [];
  const pedir = async (ajuste, metodo, caminho, corpo) => {
    pedidos.push({ ajuste, metodo, caminho, corpo });
    if (resposta instanceof Error) throw resposta;
    return typeof resposta === 'function' ? resposta(caminho) : resposta;
  };
  return { pedidos, financas: createFinancas({ config: () => AJUSTE, ler: async () => null, pedir }) };
}

const ROTAS = ['/api/financas/conexoes', '/api/financas/investimentos'];
const doServico = (caminho) => ({ status: 200, corpo: caminho === '/api/conexoes' ? CONEXOES : RESERVAS });

test('as Conexões e as Reservas: só o token das Telas e só GET; nada recusado chega ao serviço', async () => {
  const { pedidos, financas } = servicoFalso(doServico);
  const rotas = createFinancasRoutes({ financas, hasToken: createScreenTokenCheck('token-das-telas-1234'), destravada: () => true });
  for (const caminho of ROTAS) {
    assert.equal((await pedirPelaRota(rotas, { caminho, token: 'token-da-bancada-5678' })).status, 401);
    assert.equal((await pedirPelaRota(rotas, { caminho, token: '' })).status, 401);
    assert.equal((await pedirPelaRota(rotas, { caminho, token: 'token-das-telas-1234', method: 'POST' })).status, 405);
    assert.equal(isDisplayRoute('GET', caminho), false);
  }
  const travada = createFinancasRoutes({ financas, hasToken: () => true, destravada: () => false });
  assert.deepEqual((await pedirPelaRota(travada, { caminho: ROTAS[0] })).corpo.tipo, 'travada');
  assert.equal(pedidos.length, 0);
});

test('as Conexões e as Reservas: o painel repassa ao serviço com as credenciais e devolve o que veio, sem segredo', async () => {
  const { pedidos, financas } = servicoFalso(doServico);
  const rotas = createFinancasRoutes({ financas, hasToken: () => true, destravada: () => true });
  const conexoes = await pedirPelaRota(rotas, { caminho: ROTAS[0] });
  const reservas = await pedirPelaRota(rotas, { caminho: ROTAS[1] });
  assert.deepEqual([conexoes.status, conexoes.corpo], [200, { success: true, data: CONEXOES }]);
  assert.deepEqual([reservas.status, reservas.corpo], [200, { success: true, data: RESERVAS }]);
  assert.deepEqual(pedidos.map((p) => [p.metodo, p.caminho, p.corpo]), [['GET', '/api/conexoes', undefined], ['GET', '/api/investimentos', undefined]]);
  assert.ok(pedidos.every((p) => p.ajuste === AJUSTE));
  for (const segredo of Object.values(AJUSTE)) assert.ok(!JSON.stringify([conexoes.corpo, reservas.corpo]).includes(segredo));
});

test('as Conexões e as Reservas: fora do ar, credenciais e resposta torta viram 502; sem config, 409', async () => {
  const pedir = async (resposta, caminho = ROTAS[0]) => {
    const { financas } = servicoFalso(resposta);
    return pedirPelaRota(createFinancasRoutes({ financas, hasToken: () => true, destravada: () => true }), { caminho });
  };
  const fora = await pedir(new Error(`fetch ${AJUSTE.url} falhou`));
  assert.deepEqual([fora.status, fora.corpo.tipo], [502, 'fora']);
  assert.ok(!fora.corpo.error.includes(AJUSTE.url));
  assert.deepEqual((await pedir({ status: 302, corpo: null })).corpo.tipo, 'credenciais');
  assert.equal((await pedir({ status: 200, corpo: { connections: 'não é lista' } })).status, 502);
  assert.equal((await pedir({ status: 200, corpo: { total: '10', groups: [] } }, ROTAS[1])).status, 502);
  const semConfig = createFinancas({ config: () => null, pedir: async () => assert.fail('sem config não vai à rede') });
  const r = await pedirPelaRota(createFinancasRoutes({ financas: semConfig, hasToken: () => true, destravada: () => true }), { caminho: ROTAS[1] });
  assert.equal(r.status, 409);
});

test('a área Contas não escreve no log', () => {
  for (const arquivo of ['../src/financas.js', '../public/financas-contas.js', '../public/financas-contas-view.js']) {
    assert.doesNotMatch(readFileSync(new URL(arquivo, import.meta.url), 'utf8'), /console\./, arquivo);
  }
});

test('as Conexões: o banco, a última atualização e o consentimento; vencido ou a 15 dias, o que fazer', () => {
  const linhas = linhasDasConexoes(CONEXOES, AGORA);
  assert.deepEqual(linhas.map((l) => [l.banco, l.atualizada, l.consentimento, l.renovar, l.falha]), [
    ['Banco Alfa', `atualizada há 3${NBSP}h`, 'consentimento venceu em 11/12/2026. Renove no app do banco', true, ''],
    ['Banco Beta', 'atualizada ontem', `consentimento vence em 24/12/2026, em 10${NBSP}dias. Renove no app do banco`, true, ''],
    ['Banco Gama', `atualizada há 30${NBSP}min`, 'consentimento até 01/03/2027', false, ''],
    ['Banco sem nome', 'ainda não atualizou', 'o banco não diz quando o consentimento vence', false, 'a última atualização falhou. Reconecte o banco no Meu Pluggy'],
  ]);
  const hoje = linhasDasConexoes({ connections: [{ ...CONEXOES.connections[1], consentDaysLeft: 0 }] }, AGORA)[0];
  assert.equal(hoje.consentimento, 'consentimento vence hoje. Renove no app do banco');
  assert.deepEqual(linhasDasConexoes({ connections: [] }, AGORA), []);
});

test('as Reservas: por tipo, na ordem do serviço, com o total de cada grupo, o geral e a barra do maior', () => {
  const r = reservasPorTipo(RESERVAS, AGORA);
  assert.equal(r.total, `R$${NBSP}2.050,30`);
  assert.equal(r.lidas, 'saldos lidos há 2 dias');
  assert.deepEqual(r.grupos.map((g) => [g.nome, g.valor, g.quantas, g.fracao]), [
    ['Renda fixa', `R$${NBSP}1.500,30`, `2${NBSP}aplicações`, 1],
    ['Fundos', `R$${NBSP}300,00`, `1${NBSP}aplicação`, 300 / 1500.3],
    ['Previdência', `R$${NBSP}200,00`, `1${NBSP}aplicação`, 200 / 1500.3],
    ['Outros', `R$${NBSP}50,00`, `1${NBSP}aplicação`, 50 / 1500.3],
  ]);
  assert.equal(reservasPorTipo({ total: 0, readAt: null, groups: [] }, AGORA), null);
});

const evento = (n) => ({ id: `e${n}`, kind: 'conta_fixa', date: `2026-12-${String(14 + n).padStart(2, '0')}`, accountRef: 'a', amount: -10, title: `Conta ${n}`, balanceAfter: 1000 - 10 * n });
const PROJECAO = {
  today: '2026-12-14', until: '2027-01-13', unassigned: [], avisos: [],
  accounts: [
    { account: { ref: 'pluggy:a', name: 'Conta A', side: 'casa', balance: 1000, balanceAt: '2026-12-14', passThrough: false }, events: [1, 2, 3, 4, 5, 6, 7].map(evento), lowest: 930 },
    { account: { ref: 'manual:3f2a0c1e-5b7d-4c8a-9e1f-0a1b2c3d4e5f', name: 'Conta PJ', side: 'gflex', balance: 500, balanceAt: '2026-12-10', passThrough: false, statementUntil: '2026-12-10' }, events: [], lowest: 500 },
    { account: { ref: 'manual:4f2a0c1e-5b7d-4c8a-9e1f-0a1b2c3d4e5f', name: 'Conta PJ 2', side: 'gflex', balance: null, balanceAt: null, passThrough: false, statementUntil: null }, events: [], lowest: null },
  ],
};

test('o cartão da conta: até 5 movimentos e o resto no Extrato; na Conta manual, até que dia vai o extrato', () => {
  const [a] = contasDaArea(PROJECAO, 'casa');
  assert.equal(MOVIMENTOS_NA_CONTA, 5);
  assert.deepEqual(a.linhas.map((l) => l.titulo), ['Conta 1', 'Conta 2', 'Conta 3', 'Conta 4', 'Conta 5']);
  assert.equal(a.mais, `e mais 2${NBSP}movimentos previstos nos 30 dias.`);
  assert.match(a.resumo, /^7 movimentos/, 'o resumo do celular conta todos');
  assert.equal(a.extratoAte, '', 'a do Open Finance não tem extrato');
  assert.equal(VER_NO_EXTRATO, 'Ver as Transações da conta no Extrato');
  assert.equal(a.noExtrato, '#/financas/extrato?conta=pluggy%3Aa', 'o Extrato filtrado pela conta');
  const [pj, pj2] = contasDaArea(PROJECAO, 'gflex');
  assert.deepEqual([pj.mais, pj.extratoAte, pj2.extratoAte], ['', 'extrato até 10/12', 'nenhum extrato enviado ainda']);
  const semCampo = { ...PROJECAO, accounts: [{ ...PROJECAO.accounts[1], account: { ...PROJECAO.accounts[1].account, statementUntil: undefined } }] };
  assert.equal(contasDaArea(semCampo, 'gflex')[0].extratoAte, '', 'serviço sem o campo: a tela não afirma nada');
});

// ---------- A linha do saldo de cada conta (gflexdev/financas#47) ----------
import { linhaDoSaldo } from '../public/financas-contas.js';

const REF_MANUAL = 'manual:3f2a0c1e-5b7d-4c8a-9e1f-0a1b2c3d4e5f';
const rotaDosSaldos = (ref) => `/api/financas/contas/${encodeURIComponent(ref)}/saldos`;
const SALDOS = { accountRef: 'pluggy:a', balanceAt: '2026-12-14', balances: [{ date: '2026-12-12', balance: 900 }, { date: '2026-12-13', balance: 900 }, { date: '2026-12-14', balance: 1000 }] };

test('os saldos de uma conta: só o token das Telas e só GET; a conta validada antes de ir ao serviço', async () => {
  const { pedidos, financas } = servicoFalso({ status: 200, corpo: SALDOS });
  const rotas = createFinancasRoutes({ financas, hasToken: createScreenTokenCheck('token-das-telas-1234'), destravada: () => true });
  const caminho = rotaDosSaldos('pluggy:a');
  assert.equal((await pedirPelaRota(rotas, { caminho, token: 'token-da-bancada-5678' })).status, 401);
  assert.equal((await pedirPelaRota(rotas, { caminho, token: 'token-das-telas-1234', method: 'POST' })).status, 405);
  assert.equal(isDisplayRoute('GET', caminho), false);
  for (const ref of ['banco', 'pluggy:../../proximos-30-dias', 'manual:nao-e-uuid', 'Pluggy:a', 'ofx:x:y', '%E0%A4%A']) {
    const r = await pedirPelaRota(rotas, { caminho: ref.startsWith('%') ? `/api/financas/contas/${ref}/saldos` : rotaDosSaldos(ref), token: 'token-das-telas-1234' });
    assert.equal(r.status, 400, ref);
  }
  assert.equal(pedidos.length, 0, 'nada recusado chegou ao serviço');
});

test('os saldos de uma conta: o painel repassa ao serviço e devolve o que veio; recusa com a mensagem; torto e fora do ar, 502; sem config, 409', async () => {
  const { pedidos, financas } = servicoFalso({ status: 200, corpo: SALDOS });
  const rotas = createFinancasRoutes({ financas, hasToken: () => true, destravada: () => true });
  const r = await pedirPelaRota(rotas, { caminho: rotaDosSaldos(REF_MANUAL) });
  assert.deepEqual([r.status, r.corpo], [200, { success: true, data: SALDOS }]);
  await pedirPelaRota(rotas, { caminho: rotaDosSaldos('pluggy:a-1_b') });
  assert.deepEqual(pedidos.map((p) => [p.metodo, p.caminho]), [
    ['GET', `/api/contas/${encodeURIComponent(REF_MANUAL)}/saldos`],
    ['GET', `/api/contas/${encodeURIComponent('pluggy:a-1_b')}/saldos`],
  ]);
  assert.ok(pedidos.every((p) => p.ajuste === AJUSTE));
  const pedir = async (resposta) => {
    const { financas: f } = servicoFalso(resposta);
    return pedirPelaRota(createFinancasRoutes({ financas: f, hasToken: () => true, destravada: () => true }), { caminho: rotaDosSaldos('pluggy:a') });
  };
  const recusa = await pedir({ status: 400, corpo: { message: 'Um cartão não tem saldo por dia: veja a fatura na área Cartões.' } });
  assert.deepEqual([recusa.status, recusa.corpo.tipo], [400, 'recusado']);
  assert.equal((await pedir({ status: 200, corpo: { balances: 'não é lista' } })).status, 502);
  assert.equal((await pedir(new Error(`fetch ${AJUSTE.url} falhou`))).corpo.tipo, 'fora');
  const semConfig = createFinancas({ config: () => null, pedir: async () => assert.fail('sem config não vai à rede') });
  assert.equal((await pedirPelaRota(createFinancasRoutes({ financas: semConfig, hasToken: () => true, destravada: () => true }), { caminho: rotaDosSaldos('pluggy:a') })).status, 409);
});

test('a linha do saldo: os dias para trás e a projeção para a frente, em dias desde hoje, e a frase do leitor de tela', () => {
  const linha = PROJECAO.accounts[0];
  const l = linhaDoSaldo(SALDOS, linha, PROJECAO);
  assert.deepEqual(l.passado, [{ x: -2, y: 900 }, { x: -1, y: 900 }, { x: 0, y: 1000 }]);
  // Do saldo de hoje, cada movimento da projeção e o último saldo até o fim dos 30 dias.
  assert.deepEqual(l.futuro, [{ x: 0, y: 1000 }, ...[1, 2, 3, 4, 5, 6, 7].map((n) => ({ x: n, y: 1000 - 10 * n })), { x: 30, y: 930 }]);
  assert.equal(l.frase, `Saldo de R$${NBSP}900,00 em 12/12 a R$${NBSP}1.000,00 hoje; pela projeção, R$${NBSP}930,00 em 13/01.`);
  // Sem movimento à frente, o saldo segue igual até o fim.
  const parada = linhaDoSaldo(SALDOS, { ...linha, events: [] }, PROJECAO);
  assert.deepEqual(parada.futuro, [{ x: 0, y: 1000 }, { x: 30, y: 1000 }]);
  assert.match(parada.frase, /pela projeção, R\$.1\.000,00 em 13\/01\.$/);
  // Sem saldo (a conta sem saldo informado), nada de linha.
  assert.equal(linhaDoSaldo({ ...SALDOS, balanceAt: null, balances: [] }, PROJECAO.accounts[2], PROJECAO), null);
});
