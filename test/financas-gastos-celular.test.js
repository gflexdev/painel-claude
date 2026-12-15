// test/financas-gastos-celular.test.js
// Os Gastos no celular, só leitura (gflexdev/financas#35, quadro Cel-Fin-Gastos): os textos e as barras de cada
// Categoria contra a média dos 3 meses (public/financas-gastos-celular.js), como funções puras. Valores e nomes de exemplo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { barrasDoMes, emAbertoNoCelular, gastoDoLado, rodapeDoCelular } from '../public/financas-gastos-celular.js';

const NBSP = ' ';

const relatorio = (extra = {}) => ({
  total: 0, average: 0, categories: [], spouseTransfer: null, extraordinary: { total: 0, transactions: [] }, openCount: 0, outsideSpending: null, ...extra,
});

test('cada Categoria vira uma barra do mês com o tique na média, na escala do maior valor (mês ou média)', () => {
  const barras = barrasDoMes(relatorio({
    categories: [
      { categoryId: 'c1', name: 'Mercado', total: 400, average: 500 },
      { categoryId: 'c2', name: 'Restaurante', total: 250, average: 100 },
    ],
  }), '2026-11');
  assert.deepEqual(barras.map((b) => [b.nome, b.valor, b.diferenca, b.forte, b.cheio, b.tique]), [
    ['Mercado', '400,00', '−20%', false, 80, 100],
    ['Restaurante', '250,00', '+150%', true, 50, 20],
  ]);
  assert.equal(barras[0].rotulo, 'Mercado: 400,00 em novembro; a média dos 3 meses é 500,00.');
});

test('sem média, a barra fica sem tique e o nome acessível diz que não há média', () => {
  const [barra] = barrasDoMes(relatorio({ categories: [{ categoryId: 'c1', name: 'Escola', total: 300, average: 0 }] }), '2026-11');
  assert.equal(barra.tique, null);
  assert.equal(barra.cheio, 100);
  assert.equal(barra.diferenca, 'sem média');
  assert.equal(barra.rotulo, 'Escola: 300,00 em novembro; sem média dos 3 meses.');
});

test('o Repasse à esposa entra como as Categorias; tudo zero não divide por zero', () => {
  const barras = barrasDoMes(relatorio({
    categories: [{ categoryId: 'c1', name: 'Saúde', total: 0, average: 0 }],
    spouseTransfer: { total: 1000, average: 1000 },
  }), '2026-11');
  assert.deepEqual(barras.map((b) => [b.nome, b.cheio, b.tique, b.diferenca]), [['Repasse à esposa', 100, 100, 'igual'], ['Saúde', 0, null, 'igual']]);
  assert.deepEqual(barrasDoMes(relatorio({ categories: [{ categoryId: 'c1', name: 'Saúde', total: 0, average: 0 }] }), '2026-11').map((b) => b.cheio), [0]);
});


test('o gasto do lado no mês, com a diferença para a média em destaque e o valor da média', () => {
  assert.deepEqual(gastoDoLado(relatorio({ total: 9870, average: 9480 }), 'casa', '2026-11'), {
    rotulo: 'Gasto da Casa em novembro', valor: `R$${NBSP}9.870,00`, destaque: '+4%', nota: ` sobre a média de ago a out, R$${NBSP}9.480,00`,
  });
  assert.deepEqual(gastoDoLado(relatorio({ total: 800, average: 1000 }), 'gflex', '2026-01'), {
    rotulo: 'Gasto da GFLEX em janeiro', valor: `R$${NBSP}800,00`, destaque: '20%', nota: ` abaixo da média de out a dez, R$${NBSP}1.000,00`,
  });
  assert.equal(gastoDoLado(relatorio({ total: 1000, average: 1000 }), 'casa', '2026-11').nota, `igual à média de ago a out, R$${NBSP}1.000,00`);
  assert.deepEqual(gastoDoLado(relatorio({ total: 50, average: 0 }), 'casa', '2026-11'), {
    rotulo: 'Gasto da Casa em novembro', valor: `R$${NBSP}50,00`, destaque: '', nota: 'sem média dos 3 meses anteriores',
  });
});

test('as Transações em aberto ficam fora do total até a classificação no painel largo', () => {
  assert.equal(emAbertoNoCelular(0), '');
  assert.equal(emAbertoNoCelular(1), `1${NBSP}Transação em aberto fica fora do total até você classificá-la no painel largo.`);
  assert.equal(emAbertoNoCelular(5), `5${NBSP}Transações em aberto ficam fora do total até você classificá-las no painel largo.`);
});

test('o rodapé diz o que ficou fora dos Gastos e que Corrigir e Classificar ficam no painel largo', () => {
  assert.equal(rodapeDoCelular('gflex', { internalMovements: 0, withdrawals: 2 }), `Fora dos Gastos: 2${NBSP}Retiradas. Corrigir e Classificar ficam no painel largo.`);
  assert.equal(rodapeDoCelular('casa', null), 'Corrigir e Classificar ficam no painel largo.');
});
