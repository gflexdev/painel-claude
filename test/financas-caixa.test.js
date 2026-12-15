// test/financas-caixa.test.js
// O caixa de 30, 60 e 90 dias no Resumo de Finanças (gflexdev/financas#46): o repasse de GET /api/financas/caixa?dias=
// ao serviço (a Projeção com o horizonte) e o caixa projetado de 90 dias. Valores e nomes de exemplo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Readable } from 'node:stream';
import { createFinancas, createFinancasRoutes } from '../src/financas.js';
import { createScreenTokenCheck } from '../src/tokens.js';
import { caixaProjetado } from '../public/financas-resumo.js';

const AJUSTE = { url: 'https://financas.exemplo.test', token: 'segredo-do-servico-123', accessId: 'id-do-access', accessSecret: 'segredo-do-access-456' };

/** Uma Projeção de 90 dias: uma conta da Casa e uma fatura no fim de fevereiro. */
const PROJECAO_90 = {
  today: '2026-12-14',
  until: '2027-03-14',
  accounts: [{
    account: { ref: 'a', name: 'Banco A', side: 'casa', balance: 1000, balanceAt: '2026-12-14', passThrough: false },
    events: [{ id: 'f1', kind: 'fatura', date: '2027-02-20', accountRef: 'a', amount: -1500, title: 'a fatura do cartão Exemplo', balanceAfter: -500 }],
    lowest: -500,
  }],
  unassigned: [],
  avisos: [],
};

function pedirPelaRota(rotas, { token = 'ok', caminho = '/api/financas/caixa?dias=90', method = 'GET' } = {}) {
  const req = Readable.from([]);
  Object.assign(req, { method, headers: { authorization: token ? `Bearer ${token}` : '', 'content-length': '0' } });
  const res = { status: 0, body: '', writeHead(s) { this.status = s; }, end(b) { this.body = b; } };
  return rotas.handle(req, res, new URL(`http://x${caminho}`))
    .then((tratou) => ({ tratou, status: res.status, corpo: res.body ? JSON.parse(res.body) : null }));
}

function servicoFalso(resposta = { status: 200, corpo: PROJECAO_90 }) {
  const pedidos = [];
  const pedir = async (ajuste, metodo, caminho, corpo) => {
    pedidos.push({ ajuste, metodo, caminho, corpo });
    if (resposta instanceof Error) throw resposta;
    return resposta;
  };
  return { pedidos, financas: createFinancas({ config: () => AJUSTE, ler: async () => assert.fail('o caixa não lê a Projeção de 30 dias'), pedir }) };
}

test('a rota do caixa: só o token das Telas e destravada; só GET; dias só 30, 60 ou 90; nada recusado chega ao serviço', async () => {
  const { pedidos, financas } = servicoFalso();
  const t = 'token-das-telas-1234';
  const rotas = createFinancasRoutes({ financas, hasToken: createScreenTokenCheck(t), destravada: () => true });
  assert.equal((await pedirPelaRota(rotas, { token: 'token-da-bancada-5678' })).status, 401);
  assert.equal((await pedirPelaRota(rotas, { token: '' })).status, 401);
  assert.equal((await pedirPelaRota(rotas, { token: t, method: 'POST' })).status, 405);
  for (const caminho of ['/api/financas/caixa', '/api/financas/caixa?dias=45', '/api/financas/caixa?dias=120', '/api/financas/caixa?dias=abc', '/api/financas/caixa?dias=90.0', '/api/financas/caixa?dias=']) {
    const r = await pedirPelaRota(rotas, { token: t, caminho });
    assert.deepEqual([r.status, r.corpo.error], [400, 'dias (30, 60 ou 90) inválido'], caminho);
  }
  const travada = createFinancasRoutes({ financas, hasToken: () => true, destravada: () => false });
  const r = await pedirPelaRota(travada);
  assert.deepEqual([r.status, r.corpo.tipo], [403, 'travada']);
  assert.equal(pedidos.length, 0);
});

test('a rota do caixa: repassa o horizonte ao serviço com as credenciais e devolve a Projeção, sem segredo', async () => {
  const { pedidos, financas } = servicoFalso();
  const rotas = createFinancasRoutes({ financas, hasToken: () => true, destravada: () => true });
  const r = await pedirPelaRota(rotas);
  assert.deepEqual([r.status, r.corpo], [200, { success: true, data: PROJECAO_90 }]);
  await pedirPelaRota(rotas, { caminho: '/api/financas/caixa?dias=60' });
  assert.deepEqual(pedidos.map((p) => [p.metodo, p.caminho, p.corpo]), [
    ['GET', '/api/proximos-30-dias?days=90', undefined],
    ['GET', '/api/proximos-30-dias?days=60', undefined],
  ]);
  assert.equal(pedidos[0].ajuste, AJUSTE);
  for (const segredo of Object.values(AJUSTE)) assert.ok(!JSON.stringify(r.corpo).includes(segredo));
});

test('a rota do caixa: a recusa do serviço vem com a mensagem dele; fora do ar, credenciais e resposta torta viram 502; sem config, 409', async () => {
  const pedir = async (resposta) => {
    const { financas } = servicoFalso(resposta);
    return pedirPelaRota(createFinancasRoutes({ financas, hasToken: () => true, destravada: () => true }));
  };
  const recusa = await pedir({ status: 400, corpo: { message: 'dias deve ser 30, 60 ou 90' } });
  assert.deepEqual([recusa.status, recusa.corpo.error], [400, 'dias deve ser 30, 60 ou 90']);
  assert.equal((await pedir({ status: 302, corpo: null })).corpo.tipo, 'credenciais');
  const fora = await pedir(new Error(`fetch ${AJUSTE.url} falhou`));
  assert.deepEqual([fora.status, fora.corpo.tipo], [502, 'fora']);
  assert.ok(!fora.corpo.error.includes(AJUSTE.url));
  for (const torto of [[], { accounts: [] }, { accounts: 'x', avisos: [], today: '2026-12-14' }]) {
    assert.equal((await pedir({ status: 200, corpo: torto })).status, 502, JSON.stringify(torto));
  }
  const semConfig = createFinancas({ config: () => null, pedir: async () => assert.fail('sem config não vai à rede') });
  const r = await pedirPelaRota(createFinancasRoutes({ financas: semConfig, hasToken: () => true, destravada: () => true }));
  assert.equal(r.status, 409);
});

test('o caixa não escreve no log', () => {
  const tela = readFileSync(new URL('../public/financas-caixa-view.js', import.meta.url), 'utf8');
  assert.doesNotMatch(tela, /console\./);
});

test('o caixa de 90 dias: o gráfico vai até o fim do horizonte e a frase diz os 90 dias', () => {
  const c = caixaProjetado({ ...PROJECAO_90, avisos: [] }, 'casa');
  assert.equal(c.fim, 90);
  assert.equal(c.rotuloX(c.fim), '14/03');
  assert.match(c.frase, /^O caixa da Casa fica negativo a partir de 20\/02; o menor saldo é /);
  assert.deepEqual(c.marcas, [{ x: 68, nome: 'Fatura cartão' }]);
});
