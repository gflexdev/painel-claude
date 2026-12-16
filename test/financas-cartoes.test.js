// test/financas-cartoes.test.js
// A área Cartões de Finanças (gflexdev/financas#40): o repasse de GET /api/financas/cartoes ao serviço e os textos da
// área (public/financas-cartoes.js), como funções puras. Valores, cartões e compras de exemplo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Readable } from 'node:stream';
import { createFinancas, createFinancasRoutes } from '../src/financas.js';
import { createScreenTokenCheck } from '../src/tokens.js';
import {
  abasDosCartoes, cartaoDoEndereco, enderecoDoCartao, EXPLICACAO_DA_FATURA, graficoDasFaturas, mesCurto, TODOS, VAZIOS_DOS_CARTOES,
  vistaDosCartoes,
} from '../public/financas-cartoes.js';
import { destinoDaDivergencia } from '../public/financas-divergencias.js';

const NBSP = ' ';
const reais = (texto) => `R$${NBSP}${texto}`;

const AJUSTE = { url: 'https://financas.exemplo.test', token: 'segredo-do-servico-123', accessId: 'id-do-access', accessSecret: 'segredo-do-access-456' };

const proximas = (dues, lancadas, estimadas) => dues.map((due, i) => ({ due, installments: lancadas[i], estimate: estimadas[i] }));
const NUBANK = {
  ref: 'pluggy:a', name: 'cartão Exemplo A', origin: 'openFinance', limit: 5000, available: 3800,
  open: { closes: '2026-12-20', due: '2026-12-27', total: 200 },
  closed: [{ due: '2026-10-27', total: 400 }, { due: '2026-11-27', total: 500 }],
  upcoming: proximas(['2027-01-27', '2027-02-27'], [100, 0], [350, 450]),
  installments: [
    { description: 'LOJA EXEMPLO', amount: 100, number: 3, total: 10, lastDue: '2027-07-27' },
    { description: 'CURSO EXEMPLO', amount: 40, number: 2, total: 2, lastDue: '2026-12-27' },
  ],
  analysis: {
    month: '2026-12',
    categories: [{ categoryId: 'c-mercado', name: 'Mercado', total: 50 }, { categoryId: 'c-lazer', name: 'Lazer', total: 30 }],
    open: 140,
    largest: [
      { date: '2026-12-05', description: 'LOJA EXEMPLO', amount: 100 },
      { date: '2026-12-01', description: 'MERCADO EXEMPLO', amount: 50 },
    ],
    subscriptions: [{ description: 'STREAMING EXEMPLO', amount: 30, annual: 360 }],
    subscriptionsAnnual: 360,
    split: { earlierInstallments: 140, newInstallments: 0, upfront: 60 },
  },
};
const ESPOSA = {
  ref: 'manual:e', name: 'Cartão da esposa', origin: 'fatura', limit: null, available: null, open: null,
  closed: [{ due: '2026-11-10', total: 100 }, { due: '2026-12-10', total: 360 }],
  upcoming: proximas(['2027-01-10', '2027-02-10'], [60, 0], [170, 230]),
  installments: [{ description: 'LOJA EXEMPLO B', amount: 60, number: 3, total: 5, lastDue: '2027-02-10' }],
  analysis: {
    month: '2026-12',
    categories: [{ categoryId: 'c-mercado', name: 'Mercado', total: 20 }],
    open: 0,
    largest: [{ date: '2026-12-05', description: 'LOJA EXEMPLO B', amount: 60 }],
    subscriptions: [],
    subscriptionsAnnual: 0,
    split: { earlierInstallments: 60, newInstallments: 0, upfront: 0 },
  },
};
const AREA = { cartoes: [NUBANK, ESPOSA] };

function pedirPelaRota(rotas, { token = 'ok', caminho = '/api/financas/cartoes', method = 'GET' } = {}) {
  const req = Readable.from([]);
  Object.assign(req, { method, headers: { authorization: token ? `Bearer ${token}` : '', 'content-length': '0' } });
  const res = { status: 0, body: '', writeHead(s) { this.status = s; }, end(b) { this.body = b; } };
  return rotas.handle(req, res, new URL(`http://x${caminho}`))
    .then((tratou) => ({ tratou, status: res.status, corpo: res.body ? JSON.parse(res.body) : null }));
}

function servicoFalso(resposta = { status: 200, corpo: AREA }) {
  const pedidos = [];
  const pedir = async (ajuste, metodo, caminho, corpo) => {
    pedidos.push({ ajuste, metodo, caminho, corpo });
    if (resposta instanceof Error) throw resposta;
    return resposta;
  };
  return { pedidos, financas: createFinancas({ config: () => AJUSTE, ler: async () => assert.fail('a área não lê a Projeção'), pedir }) };
}

const abertas = (financas) => createFinancasRoutes({ financas, hasToken: () => true, destravada: () => true });

test('a rota dos Cartões: só o token das Telas e destravada; só GET; mês torto é 400; nada recusado chega ao serviço', async () => {
  const { pedidos, financas } = servicoFalso();
  const t = 'token-das-telas-1234';
  const rotas = createFinancasRoutes({ financas, hasToken: createScreenTokenCheck(t), destravada: () => true });
  assert.equal((await pedirPelaRota(rotas, { token: 'token-da-bancada-5678' })).status, 401);
  assert.equal((await pedirPelaRota(rotas, { token: '' })).status, 401);
  assert.equal((await pedirPelaRota(rotas, { token: t, method: 'POST' })).status, 405);
  for (const mes of ['2026-13', '2026-1', 'x', '2026-12&side=casa']) {
    const r = await pedirPelaRota(rotas, { token: t, caminho: `/api/financas/cartoes?mes=${encodeURIComponent(mes)}` });
    assert.equal(r.status, 400, mes);
  }
  const travada = createFinancasRoutes({ financas, hasToken: () => true, destravada: () => false });
  const r = await pedirPelaRota(travada);
  assert.deepEqual([r.status, r.corpo.tipo], [403, 'travada']);
  assert.equal(pedidos.length, 0);
});

test('a rota dos Cartões: repassa ao serviço, com o mês quando vem, e devolve o que veio, sem segredo', async () => {
  const { pedidos, financas } = servicoFalso();
  const r = await pedirPelaRota(abertas(financas));
  assert.deepEqual([r.status, r.corpo], [200, { success: true, data: AREA }]);
  await pedirPelaRota(abertas(financas), { caminho: '/api/financas/cartoes?mes=2026-11' });
  assert.deepEqual(pedidos.map((p) => [p.metodo, p.caminho, p.corpo]), [
    ['GET', '/api/cartoes', undefined],
    ['GET', '/api/cartoes?month=2026-11', undefined],
  ]);
  assert.equal(pedidos[0].ajuste, AJUSTE);
  for (const segredo of Object.values(AJUSTE)) assert.ok(!JSON.stringify(r.corpo).includes(segredo));
});

test('a rota dos Cartões: fora do ar, credenciais e resposta torta viram 502; sem config, 409', async () => {
  const pedir = async (resposta) => pedirPelaRota(abertas(servicoFalso(resposta).financas));
  assert.deepEqual((await pedir({ status: 302, corpo: null })).corpo.tipo, 'credenciais');
  const fora = await pedir(new Error(`fetch ${AJUSTE.url} falhou`));
  assert.deepEqual([fora.status, fora.corpo.tipo], [502, 'fora']);
  assert.ok(!fora.corpo.error.includes(AJUSTE.url));
  for (const torto of [{}, [], { cartoes: 'x' }]) assert.equal((await pedir({ status: 200, corpo: torto })).status, 502, JSON.stringify(torto));
  const semConfig = createFinancas({ config: () => null, pedir: async () => assert.fail('sem config não vai à rede') });
  assert.equal((await pedirPelaRota(abertas(semConfig))).status, 409);
});

test('a área não escreve no log', () => {
  for (const arquivo of ['financas-cartoes-view.js', 'financas-cartoes.js']) {
    assert.doesNotMatch(readFileSync(new URL(`../public/${arquivo}`, import.meta.url), 'utf8'), /console\./, arquivo);
  }
});

test('as abas: Todos só com mais de um cartão, e o nome do cartão do banco sem o "cartão" do começo', () => {
  assert.deepEqual(abasDosCartoes(AREA.cartoes), [
    { id: TODOS, nome: 'Todos' }, { id: 'pluggy:a', nome: 'Exemplo A' }, { id: 'manual:e', nome: 'Cartão da esposa' },
  ]);
  assert.deepEqual(abasDosCartoes([NUBANK]), [{ id: 'pluggy:a', nome: 'Exemplo A' }]);
  assert.equal(mesCurto('2027-07-27'), 'jul/27');
});

test('um cartão do banco: a fatura aberta, o limite, as faturas por mês e as parcelas', () => {
  const v = vistaDosCartoes(AREA.cartoes, 'pluggy:a');
  assert.equal(v.id, 'pluggy:a');
  assert.equal(v.fonte, 'do Open Finance, todo dia');
  assert.deepEqual(v.aberta, { rotulo: 'Fatura aberta', valor: reais('200,00'), nota: 'fecha 20/12 e vence 27/12' });
  assert.deepEqual(v.limite, {
    rotulo: 'Limite disponível', valor: reais('3.800,00'), nota: `${reais('1.200,00')} de ${reais('5.000,00')} usados`, fracao: 0.24,
    rotuloDaBarra: '24% do limite usado', aviso: '',
  });
  assert.equal(v.explicacao, null);
  assert.deepEqual(v.parcelas, [
    { compra: 'LOJA EXEMPLO', cartao: '', parcela: '3 de 10', numero: 3, total: 10, valor: reais('100,00'), acaba: 'jul/27' },
    { compra: 'CURSO EXEMPLO', cartao: '', parcela: '2 de 2', numero: 2, total: 2, valor: reais('40,00'), acaba: 'dez/26' },
  ]);
  const g = graficoDasFaturas(v, false);
  assert.equal(g.frase, `Faturas de Exemplo A: as fechadas ficaram entre ${reais('400,00')} e ${reais('500,00')}; a aberta tem ${reais('200,00')} até agora; janeiro já tem ${reais('100,00')} lançados, e a média põe mais ${reais('350,00')}.`);
  assert.deepEqual(g.series.map((s) => [s.nome, s.cor, s.tracejada ?? false]), [
    ['Fechada', 'fechada', false], ['Já lançado', 'lancada', false], ['Estimativa pela média', 'lancada', true],
  ]);
  // As fechadas, a aberta e as próximas, na mesma escala; o ano só no começo e em janeiro.
  assert.deepEqual(g.grupos, [
    { rotulo: 'out/26', valores: [400, 0, 0] }, { rotulo: 'nov', valores: [500, 0, 0] }, { rotulo: 'dez', valores: [0, 200, 0] },
    { rotulo: 'jan/27', valores: [0, 100, 350] }, { rotulo: 'fev', valores: [0, 0, 450] },
  ]);
  // No celular, só da aberta em diante.
  assert.deepEqual(graficoDasFaturas(v, true).grupos.map((x) => x.rotulo), ['dez/26', 'jan/27', 'fev']);
});

test('o limite quase todo usado: a partir de 90%, com a palavra', () => {
  const v = vistaDosCartoes([{ ...NUBANK, available: 500 }], 'pluggy:a');
  assert.deepEqual([v.limite.fracao, v.limite.aviso], [0.9, 'limite quase todo usado']);
  assert.equal(vistaDosCartoes([{ ...NUBANK, available: 501 }], 'pluggy:a').limite.aviso, '');
  assert.equal(vistaDosCartoes([{ ...NUBANK, limit: null, available: null }], 'pluggy:a').limite, null);
});

test('o cartão do banco sem fechamento informado', () => {
  const v = vistaDosCartoes([{ ...NUBANK, open: null, upcoming: [], installments: [] }], 'pluggy:a');
  assert.deepEqual(v.aberta, { rotulo: 'Fatura aberta', valor: '—', nota: 'o banco ainda não informou o fechamento' });
  assert.deepEqual(v.parcelas, []);
});

test('o cartão da esposa: a última Fatura importada e que a próxima entra pelo agente, em PDF', () => {
  const v = vistaDosCartoes(AREA.cartoes, 'manual:e');
  assert.equal(v.fonte, 'da Fatura em PDF');
  assert.deepEqual(v.aberta, { rotulo: 'Última Fatura', valor: reais('360,00'), nota: 'vencimento 10/12, importada em PDF' });
  assert.equal(v.limite, null);
  assert.equal(v.explicacao, EXPLICACAO_DA_FATURA);
  assert.match(EXPLICACAO_DA_FATURA, /agente de Finanças, em PDF/);
  const g = graficoDasFaturas(v, false);
  assert.equal(g.frase, `Faturas de Cartão da esposa: as fechadas ficaram entre ${reais('100,00')} e ${reais('360,00')}; janeiro já tem ${reais('60,00')} lançados, e a média põe mais ${reais('170,00')}.`);
  assert.deepEqual(graficoDasFaturas(v, true).grupos.map((x) => x.rotulo), ['jan/27', 'fev']);
  const nenhuma = vistaDosCartoes([{ ...ESPOSA, closed: [], upcoming: [], installments: [] }], 'manual:e');
  assert.deepEqual(nenhuma.aberta, { rotulo: 'Última Fatura', valor: '—', nota: 'nenhuma Fatura importada ainda' });
});

test('Todos: soma as faturas por mês e lista as parcelas de todos, com o cartão', () => {
  const v = vistaDosCartoes(AREA.cartoes, TODOS);
  assert.equal(v.fonte, 'soma dos 2 cartões');
  assert.deepEqual(v.aberta, { rotulo: 'Faturas abertas', valor: reais('200,00'), nota: `de 1${NBSP}cartão do Open Finance` });
  assert.equal(v.limite.valor, reais('3.800,00'));
  assert.equal(v.explicacao, null);
  assert.deepEqual(graficoDasFaturas(v, false).grupos, [
    { rotulo: 'out/26', valores: [400, 0, 0] }, { rotulo: 'nov', valores: [600, 0, 0] }, { rotulo: 'dez', valores: [360, 200, 0] },
    { rotulo: 'jan/27', valores: [0, 160, 520] }, { rotulo: 'fev', valores: [0, 0, 680] },
  ]);
  assert.match(graficoDasFaturas(v, false).frase, /^Faturas de todos os cartões: /);
  // No celular, da aberta em diante e sem a coluna da fechada (entra no já lançado): a tabela cabe em 320 px.
  const celular = graficoDasFaturas(v, true);
  assert.deepEqual(celular.series.map((s) => s.nome), ['Já lançado', 'Estimativa pela média']);
  assert.deepEqual(celular.grupos.map((g) => g.valores), [[560, 0], [160, 520], [0, 680]]);
  assert.deepEqual(v.parcelas.map((p) => [p.compra, p.cartao, p.acaba]), [
    ['LOJA EXEMPLO', 'Exemplo A', 'jul/27'], ['LOJA EXEMPLO B', 'Cartão da esposa', 'fev/27'], ['CURSO EXEMPLO', 'Exemplo A', 'dez/26'],
  ]);
  // A aba que sumiu (o cartão saiu) cai na primeira.
  assert.equal(vistaDosCartoes(AREA.cartoes, 'pluggy:sumiu').id, TODOS);
});

test('os vazios dizem por que e o próximo passo', () => {
  assert.match(VAZIOS_DOS_CARTOES.cartoes.texto, /Open Finance/);
  assert.match(VAZIOS_DOS_CARTOES.cartoes.texto, /agente de Finanças/);
  assert.ok(VAZIOS_DOS_CARTOES.parcelas.titulo);
  assert.ok(VAZIOS_DOS_CARTOES.faturas.titulo);
});

test('o endereço leva a um cartão: o link das Divergências abre a aba dele, e Todos é a área sem o parâmetro', () => {
  const { href } = destinoDaDivergencia({ area: 'cartoes', filter: { cartao: 'pluggy:a' } });
  assert.equal(cartaoDoEndereco(href), 'pluggy:a');
  assert.equal(vistaDosCartoes(AREA.cartoes, cartaoDoEndereco(href)).id, 'pluggy:a');
  assert.equal(cartaoDoEndereco('#/financas/cartoes'), '');
  assert.equal(enderecoDoCartao('pluggy:a'), href);
  assert.equal(enderecoDoCartao(TODOS), '#/financas/cartoes');
});

// A cor de cada Categoria vem da série dos Gastos (coresDasCategorias): a mesma em toda a visão.
const cor = (id) => ({ 'c-mercado': 2 })[id] ?? 'outras';

test('a análise do mês de um cartão: as Categorias nas cores dos Gastos, as maiores compras, as Assinaturas e o parcelado', () => {
  const { analise: a } = vistaDosCartoes(AREA.cartoes, 'pluggy:a', cor);
  assert.equal(a.titulo, 'Análise de dezembro');
  assert.equal(a.vazia, false);
  assert.equal(a.categorias.frase, `Em dezembro, Mercado foi a maior Categoria de Exemplo A, com ${reais('50,00')} de ${reais('80,00')} classificados.`);
  assert.equal(a.categorias.legenda, 'Gastos de Exemplo A por Categoria em dezembro de 2026');
  assert.equal(a.categorias.horizontal, true);
  assert.deepEqual(a.categorias.grupos, [
    { rotulo: 'Mercado', valores: [50], cor: 2 }, { rotulo: 'Lazer', valores: [30], cor: 'outras' },
  ]);
  assert.equal(a.emAberto, `Mais ${reais('140,00')} em aberto, sem Categoria.`);
  assert.deepEqual(a.maiores, [
    { dia: '05/12', compra: 'LOJA EXEMPLO', cartao: '', valor: reais('100,00') },
    { dia: '01/12', compra: 'MERCADO EXEMPLO', cartao: '', valor: reais('50,00') },
  ]);
  assert.deepEqual(a.assinaturas, [{ nome: 'STREAMING EXEMPLO', cartao: '', mensal: reais('30,00'), anual: reais('360,00') }]);
  assert.equal(a.totalAnual, `${reais('360,00')} por ano em 1${NBSP}assinatura`);
  assert.deepEqual(a.divisao, [
    { rotulo: 'Parcelas de meses anteriores', valor: reais('140,00'), nota: '70% do mês' },
    { rotulo: 'Primeiras parcelas', valor: reais('0,00'), nota: '0% do mês' },
    { rotulo: 'À vista', valor: reais('60,00'), nota: '30% do mês' },
  ]);
  // Sem a série dos Gastos (lendo, ou o serviço fora), a barra fica neutra.
  assert.deepEqual(vistaDosCartoes(AREA.cartoes, 'pluggy:a').analise.categorias.grupos.map((g) => g.cor), [null, null]);
});

test('a análise de Todos soma as Categorias e o parcelado e junta as compras e as Assinaturas, com o cartão', () => {
  const { analise: a } = vistaDosCartoes(AREA.cartoes, TODOS, cor);
  assert.deepEqual(a.categorias.grupos.map((g) => [g.rotulo, g.valores[0]]), [['Mercado', 70], ['Lazer', 30]]);
  assert.deepEqual(a.maiores.map((m) => [m.compra, m.cartao]), [
    ['LOJA EXEMPLO', 'Exemplo A'], ['LOJA EXEMPLO B', 'Cartão da esposa'], ['MERCADO EXEMPLO', 'Exemplo A'],
  ]);
  assert.deepEqual(a.assinaturas.map((x) => x.cartao), ['Exemplo A']);
  assert.deepEqual(a.divisao.map((d) => d.valor), [reais('200,00'), reais('0,00'), reais('60,00')]);
});

test('a análise vazia (o cartão da Fatura antes da Fatura do mês) e o serviço sem a análise', () => {
  const vazio = {
    month: '2026-12', categories: [], open: 0, largest: [], subscriptions: [], subscriptionsAnnual: 0,
    split: { earlierInstallments: 0, newInstallments: 0, upfront: 0 },
  };
  const { analise: a } = vistaDosCartoes([{ ...ESPOSA, analysis: vazio }], 'manual:e', cor);
  assert.equal(a.vazia, true);
  assert.equal(a.categorias, null);
  assert.equal(a.emAberto, '');
  assert.equal(a.totalAnual, '');
  assert.deepEqual(a.divisao.map((d) => d.nota), ['', '', '']);
  assert.match(VAZIOS_DOS_CARTOES.analise.texto, /Fatura em PDF/);
  const { analysis: _, ...semAnalise } = NUBANK;
  assert.equal(vistaDosCartoes([semAnalise], 'pluggy:a', cor).analise, null);
});
