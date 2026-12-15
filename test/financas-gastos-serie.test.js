// test/financas-gastos-serie.test.js
// Os Gastos em série (gflexdev/financas#48): o repasse de GET /api/financas/gastos/serie ao serviço (src/financas.js), a
// cor de cada Categoria, as balas do mês, os 12 meses e o ritmo do mês (public/financas-gastos-serie.js), como funções
// puras. Categorias, valores e datas de exemplo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Readable } from 'node:stream';
import { createFinancas, createFinancasRoutes } from '../src/financas.js';
import { createScreenTokenCheck } from '../src/tokens.js';
import { isDisplayRoute } from '../src/bancada.js';
import { balasDoMes, coresDasCategorias, dozeMeses, ritmoAteHoje, ritmoDoMes } from '../public/financas-gastos-serie.js';
import { barrasDoMes } from '../public/financas-gastos-celular.js';

const NBSP = '\u00a0';
const reais = (texto) => `R$${NBSP}${texto}`;
const AJUSTE = { url: 'https://financas.exemplo.test', token: 'segredo-do-servico-123', accessId: 'id-do-access', accessSecret: 'segredo-do-access-456' };

/** Dezembro até o dia 3: gastou 0, 100 e 155; a média dos 3 meses anteriores acumula 50 por dia. */
const pace = Array.from({ length: 31 }, (_, i) => ({ day: i + 1, total: i < 3 ? [0, 100, 155][i] : null, average: (i + 1) * 50 }));
const SERIE = {
  side: 'casa',
  month: '2026-12',
  categories: [
    { categoryId: 'c1', name: 'Mercado', total: 900 },
    { categoryId: 'c2', name: 'Restaurante', total: 500 },
    { categoryId: 'c3', name: 'Transporte', total: 300 },
    { categoryId: 'c4', name: 'Lazer', total: 200 },
    { categoryId: 'c5', name: 'Saúde', total: 150 },
    { categoryId: 'c6', name: 'Escola', total: 120 },
    { categoryId: 'c7', name: 'Presentes', total: 50 },
  ],
  months: [
    { month: '2026-11', categories: { c1: 400, c2: 200, c7: 50 }, spouseTransfer: 0, total: 650, extraordinary: 0 },
    { month: '2026-12', categories: { c1: 500, c2: 300, c3: 300, c4: 200, c5: 150, c6: 120 }, spouseTransfer: 600, total: 2170, extraordinary: 1000 },
  ],
  pace,
};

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

const ROTA = '/api/financas/gastos/serie?lado=casa&mes=2026-12';

test('a série dos Gastos: só o token das Telas e só GET; o lado e o mês validados antes de ir ao serviço', async () => {
  const { pedidos, financas } = servicoFalso({ status: 200, corpo: SERIE });
  const rotas = createFinancasRoutes({ financas, hasToken: createScreenTokenCheck('token-das-telas-1234'), destravada: () => true });
  assert.equal((await pedirPelaRota(rotas, { caminho: ROTA, token: 'token-da-bancada-5678' })).status, 401);
  assert.equal((await pedirPelaRota(rotas, { caminho: ROTA, token: '' })).status, 401);
  assert.equal((await pedirPelaRota(rotas, { caminho: ROTA, token: 'token-das-telas-1234', method: 'POST' })).status, 405);
  for (const caminho of ['/api/financas/gastos/serie?lado=outro&mes=2026-12', '/api/financas/gastos/serie?lado=casa&mes=2026-13', '/api/financas/gastos/serie?lado=casa']) {
    assert.equal((await pedirPelaRota(rotas, { caminho, token: 'token-das-telas-1234' })).status, 400, caminho);
  }
  const travada = createFinancasRoutes({ financas, hasToken: () => true, destravada: () => false });
  assert.equal((await pedirPelaRota(travada, { caminho: ROTA })).corpo.tipo, 'travada');
  assert.equal(pedidos.length, 0, 'nada recusado chegou ao serviço');
  assert.equal(isDisplayRoute('GET', '/api/financas/gastos/serie'), false);
});

test('a série dos Gastos: o painel repassa ao serviço com as credenciais e devolve o que veio, sem segredo', async () => {
  const { pedidos, financas } = servicoFalso({ status: 200, corpo: SERIE });
  const r = await pedirPelaRota(createFinancasRoutes({ financas, hasToken: () => true, destravada: () => true }), { caminho: '/api/financas/gastos/serie?lado=gflex&mes=2026-12' });
  assert.deepEqual([r.status, r.corpo], [200, { success: true, data: SERIE }]);
  assert.deepEqual(pedidos.map((p) => [p.metodo, p.caminho, p.corpo, p.ajuste]), [['GET', '/api/gastos/serie?side=gflex&month=2026-12', undefined, AJUSTE]]);
  for (const segredo of Object.values(AJUSTE)) assert.ok(!JSON.stringify(r.corpo).includes(segredo));
});

test('a série dos Gastos: a recusa vem com a mensagem do serviço; fora do ar, credenciais e resposta torta viram 502; sem config, 409', async () => {
  const pedir = async (resposta) => {
    const { financas } = servicoFalso(resposta);
    return pedirPelaRota(createFinancasRoutes({ financas, hasToken: () => true, destravada: () => true }), { caminho: ROTA });
  };
  const recusa = await pedir({ status: 400, corpo: { message: 'meses deve ser um número inteiro de 1 a 12' } });
  assert.deepEqual([recusa.status, recusa.corpo.error], [400, 'meses deve ser um número inteiro de 1 a 12']);
  const fora = await pedir(new Error(`fetch ${AJUSTE.url} falhou`));
  assert.deepEqual([fora.status, fora.corpo.tipo], [502, 'fora']);
  assert.ok(!fora.corpo.error.includes(AJUSTE.url));
  assert.equal((await pedir({ status: 302, corpo: null })).corpo.tipo, 'credenciais');
  assert.equal((await pedir({ status: 200, corpo: { ...SERIE, pace: 'não é lista' } })).status, 502);
  const semConfig = createFinancas({ config: () => null, pedir: async () => assert.fail('sem config não vai à rede') });
  assert.equal((await pedirPelaRota(createFinancasRoutes({ financas: semConfig, hasToken: () => true, destravada: () => true }), { caminho: ROTA })).status, 409);
});

test('a cor de cada Categoria: as 6 maiores do período (o Repasse conta como uma) pela ordem, as outras em "Outras"', () => {
  const cor = coresDasCategorias(SERIE);
  assert.deepEqual(['c1', 'repasse_esposa', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7', 'nova'].map(cor), [1, 2, 3, 4, 5, 6, 'outras', 'outras', 'outras']);
  // Não depende do que a tela mostra: a mesma série, a mesma cor (o filtro não muda nada).
  assert.equal(coresDasCategorias({ ...SERIE, months: SERIE.months.slice() })('c3'), 4);
  // Sem a série (lendo, ou o serviço não respondeu), sem cor: a barra fica neutra.
  assert.equal(coresDasCategorias(null)('c1'), null);
});

test('os 12 meses: empilhados pelas 6 maiores e "Outras", o Extraordinário à parte, e a frase do mês mais pesado', () => {
  const d = dozeMeses(SERIE, coresDasCategorias(SERIE));
  assert.deepEqual(d.series.map((s) => [s.nome, s.cor]), [
    ['Mercado', 1], ['Repasse à esposa', 2], ['Restaurante', 3], ['Transporte', 4], ['Lazer', 5], ['Saúde', 6], ['Outras', 'outras'],
  ]);
  assert.deepEqual(d.grupos, [
    { rotulo: 'nov', valores: [400, 0, 200, 0, 0, 0, 50], aparte: 0 },
    { rotulo: 'dez', valores: [500, 600, 300, 300, 200, 150, 120], aparte: 1000 },
  ]);
  assert.deepEqual(d.aparte, { nome: 'Extraordinário' });
  assert.deepEqual(d.meses, ['2026-11', '2026-12']);
  assert.equal(d.frase, `Nos últimos 2 meses, o mês mais pesado da Casa foi dezembro de 2026, com ${reais('2.170,00')}, fora o Extraordinário.`);
  assert.equal(d.rotuloDoMes(0), 'Ver os Gastos de novembro de 2026');
  // Poucas Categorias: sem "Outras"; nada gasto, a frase diz.
  const vazia = { ...SERIE, side: 'gflex', categories: [], months: SERIE.months.map((m) => ({ ...m, categories: {}, spouseTransfer: null, total: 0, extraordinary: 0 })) };
  const v = dozeMeses(vazia, coresDasCategorias(vazia));
  assert.deepEqual(v.series, []);
  assert.equal(v.frase, 'A GFLEX não teve Gastos nos últimos 2 meses.');
});

test('as balas do mês: cada Categoria com a cor dela, o valor e a média; a frase diz quantas passaram da média', () => {
  const relatorio = {
    categories: [{ categoryId: 'c1', name: 'Mercado', total: 500, average: 400 }, { categoryId: 'c7', name: 'Presentes', total: 30, average: 20 }, { categoryId: 'c3', name: 'Transporte', total: 100, average: 300 }],
    spouseTransfer: { total: 0, average: 0 },
  };
  const b = balasDoMes(relatorio, 'casa', '2026-12', coresDasCategorias(SERIE));
  assert.deepEqual(b.linhas, [
    { rotulo: 'Mercado', valor: 500, alvo: 400, cor: 1 },
    { rotulo: 'Transporte', valor: 100, alvo: 300, cor: 4 },
    { rotulo: 'Presentes', valor: 30, alvo: 20, cor: 'outras' },
  ]);
  assert.deepEqual(b.colunas, ['Categoria', 'Dezembro', 'Média dos 3 meses']);
  assert.equal(b.frase, `Em dezembro, 2 de 3 Categorias da Casa passaram da média dos 3 meses; Mercado foi a que mais passou, ${reais('100,00')} acima.`);
  const abaixo = balasDoMes({ ...relatorio, categories: [relatorio.categories[2]] }, 'casa', '2026-12', coresDasCategorias(null));
  assert.equal(abaixo.frase, 'Em dezembro, nenhuma Categoria da Casa passou da média dos 3 meses.');
  assert.equal(abaixo.linhas[0].cor, undefined);
});

test('o ritmo do mês: o acumulado até hoje contra a média acumulada, a média tracejada até o fim do mês', () => {
  assert.deepEqual(ritmoAteHoje(SERIE), { day: 3, total: 155, average: 150 });
  const r = ritmoDoMes(SERIE);
  assert.equal(r.nome, 'Casa');
  assert.equal(r.frase, `A Casa gastou ${reais('155,00')} até o dia 3, no ritmo da média até o mesmo dia (${reais('150,00')}).`);
  assert.deepEqual(r.pontos, [{ x: 1, y: 0, valor: reais('0,00') }, { x: 2, y: 100, valor: reais('100,00') }, { x: 3, y: 155, valor: reais('155,00') }]);
  assert.equal(r.tracejada.nome, 'média');
  assert.equal(r.tracejada.pontos.length, 31);
  assert.deepEqual(r.colunas, ['Dia', 'Este mês', 'Média dos 3 meses']);
  assert.equal(r.rotuloX(3), '03/12');
  assert.deepEqual(r.destaques, [{ ponto: 2, texto: `este mês, ${reais('155,00')}` }]);
  const acima = ritmoDoMes({ ...SERIE, pace: pace.map((d) => (d.day === 3 ? { ...d, total: 300 } : d)) });
  assert.match(acima.frase, /, 100% acima da média até o mesmo dia/);
  const semMedia = ritmoDoMes({ ...SERIE, side: 'gflex', pace: pace.map((d) => ({ ...d, average: 0 })) });
  assert.equal(semMedia.frase, `A GFLEX gastou ${reais('155,00')} até o dia 3; não há média dos 3 meses anteriores.`);
});

test('as barras do celular ganham a cor da Categoria, a mesma dos gráficos do painel largo', () => {
  const relatorio = { categories: [{ categoryId: 'c2', name: 'Restaurante', total: 10, average: 5 }], spouseTransfer: { total: 600, average: 0 } };
  const barras = barrasDoMes(relatorio, '2026-12', coresDasCategorias(SERIE));
  assert.deepEqual(barras.map((b) => [b.nome, b.cor]), [['Repasse à esposa', 2], ['Restaurante', 3]]);
  assert.deepEqual(barrasDoMes(relatorio, '2026-12').map((b) => b.cor), [null, null]);
});

test('os Gastos em série não escrevem no log', () => {
  for (const arquivo of ['../src/financas.js', '../public/financas-gastos-serie.js', '../public/financas-ritmo-view.js']) {
    assert.doesNotMatch(readFileSync(new URL(arquivo, import.meta.url), 'utf8'), /console\./, arquivo);
  }
});
