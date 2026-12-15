// test/financas-graficos.test.js
// O módulo dos gráficos de Finanças (public/financas-graficos.js, gflexdev/financas#33): as três formas (degraus, barras e
// bala) dizem a conclusão numa frase (o leitor de tela) e trazem a tabela equivalente. Valores e nomes de exemplo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bala, barras, degraus, linhas } from '../public/financas-graficos.js';

const reais = (n) => `R$ ${n}`;
const classes = (f) => f.formas.map(([, a]) => a.class);

test('degraus: a frase, a tabela (dia, valor e o que houve) e o trecho abaixo de zero no erro', () => {
  const f = degraus({
    frase: 'O caixa fica negativo de 03/01 a 04/01.',
    legenda: 'Caixa por dia',
    colunas: ['Dia', 'Saldo', 'O quê'],
    pontos: [
      { x: 0, y: 100, valor: reais(100) },
      { x: 2, y: -50, valor: reais(-50), nota: 'Fatura' },
      { x: 4, y: 20, valor: reais(20), nota: 'Cliente A' },
    ],
    fim: 10,
    rotuloX: (x) => `dia ${x}`,
    marcas: [{ x: 2, nome: 'Fatura' }],
    destaques: [{ ponto: 1, texto: 'menor saldo' }],
  });
  assert.equal(f.frase, 'O caixa fica negativo de 03/01 a 04/01.');
  assert.deepEqual(f.tabela, {
    legenda: 'Caixa por dia',
    colunas: ['Dia', 'Saldo', 'O quê'],
    linhas: [['dia 0', 'R$ 100', ''], ['dia 2', 'R$ -50', 'Fatura'], ['dia 4', 'R$ 20', 'Cliente A']],
  });
  assert.ok(classes(f).includes('fin-grafico-linha abaixo'), 'o trecho negativo vai no erro');
  assert.ok(classes(f).includes('fin-grafico-zero'), 'a linha do zero');
  assert.deepEqual(f.eixo, ['dia 0', 'dia 10']);
  assert.deepEqual(f.nomes.map((n) => n.texto), ['Fatura']);
  assert.deepEqual(f.rotulos.map((r) => r.texto), ['menor saldo']);
  // A dica do dia sob o ponteiro: o valor vale até o próximo ponto; o que houve só no dia do ponto.
  assert.deepEqual(f.dicaEm(0.3).linhas, ['dia 3', 'R$ -50']);
  assert.deepEqual(f.dicaEm(0.2).linhas, ['dia 2', 'R$ -50', 'Fatura']);
});

test('degraus: sem valor negativo, nada no erro', () => {
  const f = degraus({
    frase: 'x', legenda: 'x', colunas: ['Dia', 'Saldo'], rotuloX: String,
    pontos: [{ x: 0, y: 10, valor: '10' }, { x: 1, y: 0, valor: '0' }],
  });
  assert.equal(classes(f).includes('fin-grafico-linha abaixo'), false);
  assert.deepEqual(f.tabela.linhas, [['0', '10'], ['1', '0']]);
});

test('barras empilhadas (de pé ou deitadas): a frase, a tabela com uma coluna por série e o total, e a cor da série', () => {
  for (const horizontal of [false, true]) {
    const f = barras({
      frase: 'Janeiro é o mês mais pesado.',
      legenda: 'Quanto sai por mês',
      rotulo: 'Mês',
      series: [{ nome: 'Contrato A', cor: 3 }, { nome: 'Outras', cor: 'outras' }],
      grupos: [{ rotulo: 'dez', valores: [10, 5] }, { rotulo: 'jan', valores: [30, 0] }],
      formatar: reais,
      horizontal,
    });
    assert.equal(f.frase, 'Janeiro é o mês mais pesado.');
    assert.deepEqual(f.tabela, {
      legenda: 'Quanto sai por mês',
      colunas: ['Mês', 'Contrato A', 'Outras', 'Total'],
      linhas: [['dez', 'R$ 10', 'R$ 5', 'R$ 15'], ['jan', 'R$ 30', 'R$ 0', 'R$ 30']],
    });
    // A cor segue a série (a coisa), não a posição; com mais de uma série, a legenda diz qual é qual.
    assert.deepEqual([...new Set(classes(f))], ['fin-grafico-barra fin-serie-3', 'fin-grafico-barra fin-serie-outras']);
    assert.deepEqual(f.series.map((s) => s.nome), ['Contrato A', 'Outras']);
    assert.deepEqual(f.dicaEm(0.9).linhas, ['jan', 'Contrato A: R$ 30', 'Outras: R$ 0', 'Total: R$ 30']);
  }
});

test('barras de uma série só: sem total nem legenda', () => {
  const f = barras({
    frase: 'x', legenda: 'Reservas', rotulo: 'Tipo', series: [{ nome: 'Valor', cor: 1 }], formatar: reais, horizontal: true,
    grupos: [{ rotulo: 'Renda fixa', valores: [7] }],
  });
  assert.deepEqual(f.tabela.colunas, ['Tipo', 'Valor']);
  assert.deepEqual(f.tabela.linhas, [['Renda fixa', 'R$ 7']]);
  assert.deepEqual(f.series, []);
});

test('barras de uma série: cada grupo pode ter a cor da sua coisa (a Categoria), e sem ela fica neutro', () => {
  const f = barras({
    frase: 'x', legenda: 'Categorias', rotulo: 'Categoria', series: [{ nome: 'Gasto', cor: 'outras' }], formatar: reais, horizontal: true,
    grupos: [{ rotulo: 'Mercado', valores: [9], cor: 2 }, { rotulo: 'Outra', valores: [3], cor: null }, { rotulo: 'Sem', valores: [1] }],
  });
  assert.deepEqual(classes(f), ['fin-grafico-barra fin-serie-2', 'fin-grafico-barra fin-grafico-valor', 'fin-grafico-barra fin-serie-outras']);
  assert.deepEqual(f.series, []);
});

test('barras: a série prevista sai tracejada, na cor da coisa, também na legenda', () => {
  const f = barras({
    frase: 'x', legenda: 'Faturas', rotulo: 'Mês', formatar: reais,
    series: [{ nome: 'Já lançado', cor: 1 }, { nome: 'Estimativa', cor: 1, tracejada: true }],
    grupos: [{ rotulo: 'jan', valores: [10, 5] }],
  });
  assert.deepEqual(classes(f), ['fin-grafico-barra fin-serie-1', 'fin-grafico-barra fin-serie-1 tracejada']);
  assert.deepEqual(f.series.map((s) => s.tracejada ?? false), [false, true]);
});

test('bala: a frase e a tabela (o valor e o alvo de cada linha)', () => {
  const f = bala({
    frase: 'Mercado está acima da média.',
    legenda: 'Este mês contra a média',
    colunas: ['Categoria', 'Este mês', 'Média'],
    linhas: [{ rotulo: 'Mercado', valor: 120, alvo: 100 }, { rotulo: 'Lazer', valor: 10, alvo: 40 }],
    formatar: reais,
  });
  assert.equal(f.frase, 'Mercado está acima da média.');
  assert.deepEqual(f.tabela, {
    legenda: 'Este mês contra a média',
    colunas: ['Categoria', 'Este mês', 'Média'],
    linhas: [['Mercado', 'R$ 120', 'R$ 100'], ['Lazer', 'R$ 10', 'R$ 40']],
  });
  assert.ok(classes(f).includes('fin-grafico-alvo'));
});

test('as cores dos gráficos de Finanças: 6 séries e "Outras", só em tokens (validadas contra o céu, docs/interface.md)', () => {
  const tokens = readFileSync(new URL('../public/tokens.css', import.meta.url), 'utf8');
  const cor = (nome) => new RegExp(`--cb-fin-${nome}:\\s*(#[0-9A-F]{6});`, 'i').exec(tokens)?.[1].toUpperCase();
  assert.deepEqual([1, 2, 3, 4, 5, 6].map((n) => cor(`serie-${n}`)), ['#338CED', '#E76624', '#00A888', '#D28E05', '#E24D8B', '#0AAC23']);
  assert.ok(cor('outras'));
  const css = readFileSync(new URL('../public/financas.css', import.meta.url), 'utf8');
  for (const s of [1, 2, 3, 4, 5, 6, 'outras']) assert.match(css, new RegExp(`\\.fin-serie-${s}\\b[^}]*var\\(--cb-fin-${s === 'outras' ? 'outras' : `serie-${s}`}\\)`));
});

// ---------- Compromissos (gflexdev/financas#39): a barra cortada e as linhas que descem até zero ----------

const alturas = (f) => f.formas.filter(([tag]) => tag === 'rect').map(([, a]) => a.height);

test('barras com corte: a barra mais que o dobro da segunda é cortada, com a marca e o valor escrito; a tabela não muda', () => {
  const f = barras({
    frase: 'Dezembro é o mês mais pesado.', legenda: 'Quanto sai por mês', rotulo: 'Mês',
    series: [{ nome: 'Contrato A', cor: 1 }, { nome: 'Contas fixas', cor: 'outras' }],
    grupos: [{ rotulo: 'nov', valores: [8, 2] }, { rotulo: 'dez', valores: [95, 5] }, { rotulo: 'jan', valores: [6, 2] }],
    formatar: reais, corte: true,
  });
  assert.equal(f.formas.filter(([tag]) => tag === 'polygon').length, 1, 'uma marca de corte, só na barra que não cabe');
  assert.ok(classes(f).includes('fin-grafico-corte'));
  assert.deepEqual(f.rotulos.map((r) => r.texto), ['R$ 100'], 'o valor da barra cortada fica escrito em cima');
  const [a, b, c, d] = alturas(f);
  assert.ok(a + b > 50, 'a segunda maior não vira um traço');
  assert.ok(c + d <= 90, 'a barra cortada não passa do topo');
  assert.deepEqual(f.tabela.linhas[1], ['dez', 'R$ 95', 'R$ 5', 'R$ 100']);
});

test('barras com corte: sem barra fora da escala (ou sem segunda), nada é cortado', () => {
  for (const valores of [[10, 15, 19], [0, 50, 0]]) {
    const f = barras({
      frase: 'x', legenda: 'x', rotulo: 'Mês', series: [{ nome: 'A', cor: 1 }], formatar: reais, corte: true,
      grupos: valores.map((v, i) => ({ rotulo: String(i), valores: [v] })),
    });
    assert.equal(classes(f).includes('fin-grafico-corte'), false);
    assert.deepEqual(f.rotulos, []);
    assert.equal(Math.max(...alturas(f)), 90);
  }
});

const SERIES = [
  { nome: 'Contrato A', cor: 1, valores: [30, 20, 10, 0, 0], fim: 'mar' },
  { nome: 'Contrato B', cor: 2, valores: [80, 60, 40, 20, 0], fim: 'abr' },
];

test('linhas: uma por série, na cor dela e parando no zero, com o nome no fim; a tabela diz quanto falta e quando acaba', () => {
  const f = linhas({
    frase: 'Falta pagar R$ 110; o último acaba em abr.', legenda: 'Falta pagar até o fim',
    colunas: ['Contrato', 'Falta pagar', 'Acaba em'], rotulosX: ['hoje', 'jan', 'fev', 'mar', 'abr'], series: SERIES, formatar: reais,
  });
  assert.equal(f.frase, 'Falta pagar R$ 110; o último acaba em abr.');
  assert.deepEqual(f.tabela, {
    legenda: 'Falta pagar até o fim',
    colunas: ['Contrato', 'Falta pagar', 'Acaba em'],
    linhas: [['Contrato A', 'R$ 30', 'mar'], ['Contrato B', 'R$ 80', 'abr'], ['Total', 'R$ 110', 'abr']],
  });
  const caminhos = f.formas.filter(([tag]) => tag === 'path');
  assert.deepEqual(caminhos.map(([, a]) => a.class), ['fin-grafico-linha fin-serie-1', 'fin-grafico-linha fin-serie-2']);
  assert.equal(caminhos[0][1].d.split('L').length, 4, 'a linha do contrato A para no primeiro zero');
  // Todas acabam no zero: cada nome num andar, na ordem em que acabam.
  assert.deepEqual(f.rotulos.map((r) => [r.texto, r.x, r.andar]), [['Contrato A', 75, 0], ['Contrato B', 100, 1]]);
  assert.deepEqual(f.series.map((s) => s.nome), SERIES.map((s) => s.nome), 'mais de uma linha: a legenda liga a cor ao nome');
  assert.deepEqual(f.eixo, ['hoje', 'abr']);
  assert.deepEqual(f.dicaEm(0.25).linhas, ['jan', 'Contrato A: R$ 20', 'Contrato B: R$ 60']);
});

test('linhas: mais de 4 séries, só a soma numa linha neutra; a tabela continua com todas', () => {
  const cinco = [1, 2, 3, 4, 5].map((n) => ({ nome: `Contrato ${n}`, cor: n, valores: [n, 0], fim: 'jan' }));
  const f = linhas({ frase: 'x', legenda: 'x', colunas: ['Contrato', 'Falta pagar', 'Acaba em'], rotulosX: ['hoje', 'jan'], series: cinco, formatar: reais });
  assert.deepEqual(f.formas.filter(([tag]) => tag === 'path').map(([, a]) => a.class), ['fin-grafico-linha']);
  assert.deepEqual(f.rotulos.map((r) => r.texto), ['Todos os contratos']);
  assert.deepEqual(f.tabela.linhas.map((l) => l[0]), ['Contrato 1', 'Contrato 2', 'Contrato 3', 'Contrato 4', 'Contrato 5', 'Total']);
  assert.deepEqual(f.tabela.linhas.at(-1), ['Total', 'R$ 15', 'jan']);
  assert.deepEqual(f.dicaEm(0).linhas, ['hoje', 'Todos os contratos: R$ 15']);
});

test('bala com a cor de cada linha: a barra segue a coisa (a Categoria); sem cor, a neutra', () => {
  const f = bala({
    frase: 'x', legenda: 'x', colunas: ['Categoria', 'Este mês', 'Média'], formatar: reais,
    linhas: [{ rotulo: 'Mercado', valor: 120, alvo: 100, cor: 2 }, { rotulo: 'Lazer', valor: 10, alvo: 40, cor: 'outras' }, { rotulo: 'Escola', valor: 5, alvo: 0 }],
  });
  assert.deepEqual(classes(f).filter((c) => c.startsWith('fin-grafico-barra')), [
    'fin-grafico-barra fin-serie-2', 'fin-grafico-barra fin-serie-outras', 'fin-grafico-barra fin-grafico-valor',
  ]);
});

test('barras com o que fica à parte (o Extraordinário): fora da pilha, na mesma escala, na legenda e na tabela', () => {
  const f = barras({
    frase: 'x', legenda: 'Gastos por mês', rotulo: 'Mês', formatar: reais,
    series: [{ nome: 'Mercado', cor: 1 }, { nome: 'Outras', cor: 'outras' }],
    aparte: { nome: 'Extraordinário' },
    grupos: [{ rotulo: 'nov', valores: [10, 5], aparte: 0 }, { rotulo: 'dez', valores: [20, 0], aparte: 40 }],
  });
  assert.deepEqual(f.tabela.colunas, ['Mês', 'Mercado', 'Outras', 'Total', 'Extraordinário']);
  assert.deepEqual(f.tabela.linhas[1], ['dez', 'R$ 20', 'R$ 0', 'R$ 20', 'R$ 40']);
  assert.deepEqual(f.series.map((s) => [s.nome, s.cor]), [['Mercado', 1], ['Outras', 'outras'], ['Extraordinário', 'aparte']]);
  const aparte = f.formas.filter(([, a]) => a.class === 'fin-grafico-barra fin-serie-aparte');
  // Zero não desenha nada.
  assert.equal(aparte.length, 1);
  // O maior valor é o que fica à parte: ele enche a altura, e a pilha do mês fica com metade.
  const [dez] = aparte;
  const pilha = f.formas.find(([, a]) => a.class === 'fin-grafico-barra fin-serie-1' && a.height > 30);
  assert.equal(dez[1].height, 90);
  assert.equal(pilha[1].height, 45);
  assert.ok(dez[1].x > pilha[1].x, 'ao lado da pilha');
  assert.deepEqual(f.dicaEm(0.9).linhas, ['dez', 'Mercado: R$ 20', 'Outras: R$ 0', 'Total: R$ 20', 'Extraordinário: R$ 40']);
});

test('degraus com a linha tracejada (a média): na escala, com o nome no fim, e a tabela com as duas', () => {
  const f = degraus({
    frase: 'x', legenda: 'Ritmo', colunas: ['Dia', 'Este mês', 'Média'], rotuloX: (x) => `dia ${x}`,
    pontos: [{ x: 1, y: 0, valor: '0' }, { x: 2, y: 50, valor: '50' }],
    tracejada: { nome: 'média', pontos: [{ x: 1, y: 10, valor: '10' }, { x: 2, y: 20, valor: '20' }, { x: 3, y: 100, valor: '100' }] },
  });
  assert.deepEqual(f.tabela.linhas, [['dia 1', '0', '10'], ['dia 2', '50', '20'], ['dia 3', '—', '100']]);
  assert.ok(classes(f).includes('fin-grafico-linha tracejada'));
  assert.deepEqual(f.eixo, ['dia 1', 'dia 3']);
  // A linha do mês acaba no último ponto dela; a tracejada vai até o fim da escala, com o nome lá.
  const linha = f.formas.find(([, a]) => a.class === 'fin-grafico-linha')[1].d;
  assert.ok(!linha.includes('M100 ') && !/L100 /.test(linha), linha);
  assert.deepEqual(f.rotulos.map((r) => [r.x, r.texto]), [[100, 'média']]);
  assert.deepEqual(f.dicaEm(1).linhas, ['dia 3', 'Este mês: —', 'Média: 100']);
  assert.deepEqual(f.dicaEm(0.5).linhas, ['dia 2', 'Este mês: 50', 'Média: 20']);
});

// ---------- A linha pequena (gflexdev/financas#47) ----------
import { linhaPequena } from '../public/financas-graficos.js';

test('linha pequena: só a forma, sem eixo; o passado contínuo, o futuro tracejado e a marca de hoje, com a frase', () => {
  const f = linhaPequena({
    frase: 'O saldo foi de R$ 10 a R$ 20 hoje; pela projeção, R$ 0 em 2 dias.',
    passado: [{ x: -2, y: 10 }, { x: -1, y: 20 }, { x: 0, y: 20 }],
    futuro: [{ x: 0, y: 20 }, { x: 2, y: 0 }],
  });
  assert.equal(f.frase, 'O saldo foi de R$ 10 a R$ 20 hoje; pela projeção, R$ 0 em 2 dias.');
  // Em degraus, de -2 a 2 dias na largura toda; o mais alto e o mais baixo com o respiro.
  assert.deepEqual(f.formas, [
    ['line', { x1: 50, x2: 50, y1: 0, y2: 100, class: 'fin-grafico-hoje' }],
    ['path', { d: 'M0 50H25V8H50V8', class: 'fin-grafico-linha' }],
    ['path', { d: 'M50 8H100V92', class: 'fin-grafico-linha previsto' }],
  ]);
  assert.equal(f.eixo, undefined, 'sem eixo: os números ficam no cartão');
});

test('linha pequena: saldo que não muda fica no meio; sem futuro, só o passado', () => {
  const f = linhaPequena({ frase: 'x', passado: [{ x: -1, y: 5 }, { x: 0, y: 5 }], futuro: [] });
  assert.deepEqual(f.formas, [
    ['line', { x1: 100, x2: 100, y1: 0, y2: 100, class: 'fin-grafico-hoje' }],
    ['path', { d: 'M0 50H100V50', class: 'fin-grafico-linha' }],
  ]);
});
