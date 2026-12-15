// test/financas-extrato.test.js
// O Extrato (gflexdev/financas#42): o repasse POST /api/financas/extrato (src/financas.js) com o transporte falso, e o
// modelo puro da área (public/financas-extrato.js). Valores, descrições e nomes de exemplo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Readable } from 'node:stream';
import { createFinancas, createFinancasRoutes } from '../src/financas.js';
import { createScreenTokenCheck } from '../src/tokens.js';
import { areaDoEndereco, ehFinancas } from '../public/financas.js';
import {
  comPeriodo, corpoDaBusca, diasDoExtrato, enderecoDoExtrato, erroDoExtrato, filtroDoEndereco, linhaDoExtrato, opcoesDoPeriodo, quantosFiltros,
  rodapeDoExtrato, semTransacoes,
} from '../public/financas-extrato.js';

const NBSP = ' ';
const AJUSTE = { url: 'https://financas.exemplo.test', token: 'segredo-do-servico-123', accessId: 'id-do-access', accessSecret: 'segredo-do-access-456' };
const CATEGORIA = '0b8f3c1e-1111-4a2b-9c3d-000000000001';
const MANUAL = '0b8f3c1e-2222-4a2b-9c3d-000000000002';
const TOKEN = 'token-das-telas-1234';

const transacao = (ref, date, amount, extra = {}) => ({
  ref, date, description: 'Padaria Exemplo', amount, accountRef: 'pluggy:conta-a', source: null, extraordinary: false, pluggyCategory: null,
  suggestedMatch: 'PADARIA EXEMPLO', side: 'casa', nature: null, categoryId: null, origin: 'open_finance', ...extra,
});
const PAGINA = {
  transactions: [transacao('pluggy:t1', '2026-12-14', -42.5)],
  nextCursor: 'cursor-de-exemplo',
  outsideSpending: { internalMovements: 2, withdrawals: 0 },
  dayBalances: null,
  accounts: [{ ref: 'pluggy:conta-a', name: 'Conta A', side: 'casa', kind: 'corrente' }],
};

function pedirPelaRota(rotas, { token = TOKEN, caminho = '/api/financas/extrato', method = 'POST', corpo } = {}) {
  const bytes = Buffer.from(corpo === undefined ? '' : typeof corpo === 'string' ? corpo : JSON.stringify(corpo));
  const req = Readable.from(bytes.length ? [bytes] : []);
  Object.assign(req, { method, headers: { authorization: token ? `Bearer ${token}` : '', 'content-length': String(bytes.length) } });
  const res = { status: 0, body: '', writeHead(s) { this.status = s; }, end(b) { this.body = b; } };
  return rotas.handle(req, res, new URL(`http://x${caminho}`)).then((tratou) => ({ tratou, status: res.status, corpo: res.body ? JSON.parse(res.body) : null }));
}

function servicoFalso(resposta = { status: 200, corpo: PAGINA }) {
  const pedidos = [];
  const pedir = async (ajuste, metodo, caminho, corpo) => {
    pedidos.push({ ajuste, metodo, caminho, corpo });
    if (resposta instanceof Error) throw resposta;
    return resposta;
  };
  const financas = createFinancas({ config: () => AJUSTE, ler: async () => ({}), pedir });
  return { pedidos, rotas: createFinancasRoutes({ financas, hasToken: createScreenTokenCheck(TOKEN), destravada: () => true }) };
}

test('o repasse do Extrato: só o token das Telas, só POST, e o corpo conferido antes de ir ao serviço', async () => {
  const { pedidos, rotas } = servicoFalso();
  const busca = { side: 'casa', search: 'padaria', limit: 50 };
  assert.equal((await pedirPelaRota(rotas, { corpo: busca, token: 'token-da-bancada-5678' })).status, 401);
  assert.equal((await pedirPelaRota(rotas, { corpo: busca, token: '' })).status, 401);
  assert.equal((await pedirPelaRota(rotas, { method: 'GET' })).status, 405, 'não é GET: a busca iria na URL');
  // Os nomes, os tipos e os tamanhos de cada campo, como o serviço aceita.
  for (const corpo of [
    'não é json', '[1]', 'null', { side: 'casa', outro: 1 }, { search: 'x'.repeat(5000) }, { search: 'x'.repeat(201) }, { search: '  ' }, { search: 5 },
    { limit: 0 }, { limit: 201 }, { limit: 2.5 }, { limit: '50' }, { side: 'outro' }, { side: null }, { nature: 'compra' }, { open: 'sim' },
    { from: '2026-12' }, { to: '01/12/2026' }, { categoryId: 'nao-e-uuid' }, { accountRef: 'conta-a' }, { accountRef: 'manual:nao-e-uuid' },
    { cursor: '' }, { cursor: 'c'.repeat(1001) }, { cursor: 3 },
  ]) {
    const r = await pedirPelaRota(rotas, { corpo });
    assert.equal(r.status, 400, JSON.stringify(corpo).slice(0, 30));
  }
  assert.equal(pedidos.length, 0, 'nada recusado chegou ao serviço');
});

test('o repasse do Extrato: o corpo vai como veio para POST /api/extrato, com as credenciais, e a página volta sem segredo', async () => {
  const { pedidos, rotas } = servicoFalso();
  const busca = { side: 'casa', accountRef: 'pluggy:conta-a', from: '2026-12-01', to: '2026-12-31', nature: 'gasto', categoryId: CATEGORIA, open: true, search: 'padaria', cursor: 'c', limit: 50 };
  const r = await pedirPelaRota(rotas, { corpo: busca });
  assert.deepEqual([r.status, r.corpo], [200, { success: true, data: PAGINA }]);
  assert.deepEqual(pedidos.map((p) => [p.metodo, p.caminho, p.corpo]), [['POST', '/api/extrato', busca]]);
  assert.equal(pedidos[0].ajuste, AJUSTE);
  for (const segredo of Object.values(AJUSTE)) assert.ok(!JSON.stringify(r.corpo).includes(segredo));
});

test('o repasse do Extrato: a recusa vem com a mensagem do serviço; fora do ar e resposta torta viram 502; sem config, 409', async () => {
  const recusa = await pedirPelaRota(servicoFalso({ status: 400, corpo: { message: 'cursor inválido: use o nextCursor devolvido pela página anterior' } }).rotas, { corpo: { cursor: 'x' } });
  assert.deepEqual([recusa.status, recusa.corpo.tipo, recusa.corpo.error], [400, 'recusado', 'cursor inválido: use o nextCursor devolvido pela página anterior']);
  const fora = await pedirPelaRota(servicoFalso(new Error(`fetch ${AJUSTE.url} falhou`)).rotas, { corpo: {} });
  assert.deepEqual([fora.status, fora.corpo.tipo], [502, 'fora']);
  assert.ok(!fora.corpo.error.includes(AJUSTE.url));
  const login = await pedirPelaRota(servicoFalso({ status: 302, corpo: null }).rotas, { corpo: {} });
  assert.deepEqual([login.status, login.corpo.tipo], [502, 'credenciais']);
  for (const torta of [{ transactions: 'x', accounts: [], nextCursor: null }, { transactions: [], nextCursor: null }, { transactions: [], accounts: [], nextCursor: 3 }]) {
    const r = await pedirPelaRota(servicoFalso({ status: 200, corpo: torta }).rotas, { corpo: {} });
    assert.deepEqual([r.status, r.corpo.tipo], [502, 'fora']);
  }
  const semConfig = createFinancas({ config: () => null, pedir: async () => assert.fail('sem config não vai à rede') });
  assert.equal((await semConfig.repassar('POST', '/api/extrato', {})).status, 409);
});

test('o Extrato não escreve no log: nem a busca, nem valor, nem descrição', () => {
  for (const arquivo of ['../src/financas.js', '../public/financas-extrato.js', '../public/financas-extrato-view.js']) {
    assert.doesNotMatch(readFileSync(new URL(arquivo, import.meta.url), 'utf8'), /console\.|logError|registrar\(/, arquivo);
  }
});

test('o endereço do Extrato: os filtros vão e voltam, o inválido some, a busca nunca vai, e a área abre com eles', () => {
  const filtro = { lado: 'casa', conta: 'pluggy:conta-a', mes: '2026-11', natureza: 'gasto', categoria: CATEGORIA, aberto: true };
  const endereco = enderecoDoExtrato({ ...filtro, busca: 'padaria' });
  assert.equal(endereco, `#/financas/extrato?lado=casa&conta=pluggy%3Aconta-a&mes=2026-11&natureza=gasto&categoria=${CATEGORIA}&aberto=1`);
  assert.doesNotMatch(endereco, /padaria/);
  assert.deepEqual(filtroDoEndereco(endereco), filtro);
  assert.equal(ehFinancas(endereco), true);
  assert.equal(areaDoEndereco(endereco), 'extrato');
  assert.equal(enderecoDoExtrato(), '#/financas/extrato');
  assert.equal(enderecoDoExtrato({ conta: `manual:${MANUAL}` }), `#/financas/extrato?conta=manual%3A${MANUAL}`);
  // Lixo à mão não chega ao serviço; o mês vale mais que de/até; até antes de de cai.
  assert.deepEqual(filtroDoEndereco('#/financas/extrato?lado=outro&conta=../x&mes=2026-13&natureza=tudo&categoria=1&aberto=sim&search=x'), {});
  assert.deepEqual(filtroDoEndereco('#/financas/extrato?mes=2026-11&de=2026-01-01'), { mes: '2026-11' });
  assert.deepEqual(filtroDoEndereco('#/financas/extrato?de=2026-12-10&ate=2026-12-01'), { de: '2026-12-10' });
});

test('o pedido ao serviço: o mês vira o primeiro e o último dia, a busca só no corpo, e o que não está ligado não vai', () => {
  assert.deepEqual(corpoDaBusca({ mes: '2026-02', aberto: true }, { busca: '  padaria  ' }), { from: '2026-02-01', to: '2026-02-28', open: true, search: 'padaria', limit: 50 });
  assert.deepEqual(corpoDaBusca({ de: '2026-12-01', lado: 'gflex' }, { cursor: 'c', limite: 120 }), { side: 'gflex', from: '2026-12-01', cursor: 'c', limit: 120 });
  assert.deepEqual(corpoDaBusca({}), { limit: 50 });
});

test('o período: as opções, a escolhida (o mês de outra área entra como opção) e o filtro de cada uma', () => {
  const hoje = '2026-12-14';
  const { opcoes, valor } = opcoesDoPeriodo({}, hoje);
  assert.deepEqual(opcoes.map((o) => [o.valor, o.rotulo]), [
    ['', 'Todo o histórico'], ['mes:2026-12', 'Este mês'], ['mes:2026-11', 'Mês passado'], ['de:2026-09-16', 'Últimos 90 dias'], ['escolher', 'Escolher datas'],
  ]);
  assert.equal(valor, '');
  const marco = opcoesDoPeriodo({ mes: '2026-03' }, hoje);
  assert.equal(marco.valor, 'mes:2026-03');
  assert.ok(marco.opcoes.some((o) => o.valor === 'mes:2026-03' && o.rotulo === 'Março de 2026'));
  assert.equal(opcoesDoPeriodo({ de: '2026-09-16' }, hoje).valor, 'de:2026-09-16');
  assert.equal(opcoesDoPeriodo({ de: '2026-10-01', ate: '2026-10-31' }, hoje).valor, 'escolher');
  assert.deepEqual(comPeriodo({ lado: 'casa', mes: '2026-11' }, 'escolher', { de: '2026-10-01', ate: '2026-10-31' }), { lado: 'casa', de: '2026-10-01', ate: '2026-10-31' });
  assert.deepEqual(comPeriodo({ lado: 'casa', de: '2026-10-01' }, 'mes:2026-12'), { lado: 'casa', mes: '2026-12' });
  assert.deepEqual(comPeriodo({ mes: '2026-12' }, ''), {});
  assert.equal(quantosFiltros({ lado: 'casa', de: '2026-10-01', ate: '2026-10-31' }, 'padaria'), 3, 'de e até contam como um período');
  assert.equal(quantosFiltros({}), 0);
});

test('a linha do Extrato: a conta com a origem, a Categoria ou em aberto, de onde veio a decisão e o valor só com o sinal', () => {
  const nomes = { contas: new Map([['pluggy:conta-a', { name: 'Conta A' }], [`manual:${MANUAL}`, { name: 'Cartão B' }]]), categorias: new Map([[CATEGORIA, 'Mercado']]) };
  const gasto = linhaDoExtrato(transacao('pluggy:t1', '2026-12-14', -42.5, { nature: 'gasto', categoryId: CATEGORIA, source: 'regra' }), nomes);
  assert.deepEqual([gasto.titulo, gasto.onde, gasto.classe, gasto.decisao, gasto.valor, gasto.dia, gasto.emAberto], ['Padaria Exemplo', 'Conta A · Open Finance', 'Mercado', 'pela sua Regra', '−42,50', '14/12/2026', false]);
  assert.deepEqual(gasto.atual, { natureza: 'gasto', categoriaId: CATEGORIA, categoria: 'Mercado', source: 'regra', extraordinario: false, emAberto: false });
  const aberta = linhaDoExtrato(transacao(`ofx:${MANUAL}:F1`, '2026-12-13', -10, { accountRef: `manual:${MANUAL}`, origin: 'fatura_pdf', description: ' ' }), nomes);
  assert.deepEqual([aberta.titulo, aberta.onde, aberta.classe, aberta.decisao, aberta.emAberto], ['Transação sem descrição', 'Cartão B · Fatura em PDF', 'em aberto', '', true]);
  const entrada = linhaDoExtrato(transacao('pluggy:t3', '2026-12-13', 1000, { origin: 'extrato_ofx', accountRef: 'pluggy:sumiu' }), nomes);
  assert.deepEqual([entrada.onde, entrada.classe, entrada.valor], ['extrato OFX', 'entrada', '+1.000,00']);
  const interna = linhaDoExtrato(transacao('pluggy:t4', '2026-12-13', -200, { nature: 'movimentacao_interna', source: 'automatico', extraordinary: true }), nomes);
  assert.deepEqual([interna.classe, interna.decisao], ['Movimentação interna', 'automática, no Extraordinário']);
  // Uma Categoria que não está entre as ativas: a linha diz Gasto.
  assert.equal(linhaDoExtrato(transacao('pluggy:t5', '2026-12-13', -1, { nature: 'gasto', categoryId: 'outra' }), nomes).classe, 'Gasto');
});

test('os dias do Extrato: um grupo por dia na ordem do serviço, com o saldo do fim do dia quando há (negativo no erro)', () => {
  const nomes = { contas: new Map(), categorias: new Map() };
  const lista = [transacao('pluggy:a', '2026-12-14', -1), transacao('pluggy:b', '2026-12-14', -2), transacao('pluggy:c', '2026-12-12', 3)];
  const dias = diasDoExtrato(lista, { '2026-12-14': -50.1, '2026-12-12': 1200 }, nomes);
  assert.deepEqual(dias.map((d) => [d.titulo, d.linhas.length, d.saldo, d.negativo]), [
    ['14/12/2026', 2, `saldo no fim do dia −R$${NBSP}50,10`, true],
    ['12/12/2026', 1, `saldo no fim do dia R$${NBSP}1.200,00`, false],
  ]);
  assert.ok(diasDoExtrato(lista, null, nomes).every((d) => d.saldo === ''));
});

test('o rodapé, o vazio e o erro do Extrato', () => {
  assert.equal(rodapeDoExtrato({}, { internalMovements: 2, withdrawals: 1 }), `Fora dos Gastos: 2${NBSP}Movimentações internas e 1${NBSP}Retirada.`);
  assert.match(rodapeDoExtrato({ lado: 'casa' }, { internalMovements: 1, withdrawals: 0 }), /fatura, aplicação/);
  assert.equal(rodapeDoExtrato({}, { internalMovements: 0, withdrawals: 0 }), '');
  assert.equal(semTransacoes({ lado: 'casa' }).titulo, 'Nenhuma Transação com estes filtros');
  assert.equal(semTransacoes({}, 'padaria').titulo, 'Nenhuma Transação com estes filtros');
  assert.equal(semTransacoes({}).titulo, 'Nenhuma Transação ainda');
  assert.equal(erroDoExtrato('o serviço respondeu 500.'), 'Não consegui ler as Transações (o serviço respondeu 500). Tente de novo daqui a pouco.');
});
