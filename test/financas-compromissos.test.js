// test/financas-compromissos.test.js
// A área Compromissos de Finanças (gflexdev/financas#36): o repasse de GET /api/financas/compromissos ao serviço e os
// textos da área (public/financas-compromissos.js), como funções puras. Valores, contratos e nomes de exemplo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Readable } from 'node:stream';
import { createFinancas, createFinancasRoutes } from '../src/financas.js';
import { createScreenTokenCheck } from '../src/tokens.js';
import {
  cartaoDoFinanciamento, graficosDosCompromissos, linhaDaContaFixa, linhaDoLancamento, nomeDoTipo, numerosDosCompromissos, origemDoCompromisso, VAZIOS_DOS_COMPROMISSOS,
} from '../public/financas-compromissos.js';

const NBSP = ' ';
const AJUSTE = { url: 'https://financas.exemplo.test', token: 'segredo-do-servico-123', accessId: 'id-do-access', accessSecret: 'segredo-do-access-456' };

const parcela = (number, due, extra = {}) => ({ number, due, amount: 1000, estimated: true, pastDue: false, ...extra });
const FINANCIAMENTO = {
  id: 'l1', origin: 'openFinance', name: null, type: 'AQUISICAO_BENS_OUTROS_BENS', numberEnd: '7654', creditor: 'Banco Exemplo',
  cet: 0.2512, total: 12, paid: 8, pastDue: 1, end: '2027-02-05', installmentAmount: 1000, remainingAmount: 4000,
  installments: [parcela(9, '2026-11-05', { pastDue: true }), parcela(10, '2026-12-20', { estimated: false }), parcela(11, '2027-01-05'), parcela(12, '2027-02-05')],
};
const COMPROMISSO = {
  id: 'c1', origin: 'manual', name: 'Terreno de exemplo', creditor: 'Pessoa de exemplo', note: null, autoDebit: false, total: 3, paid: 1,
  end: '2027-12-31', remainingAmount: 400,
  installments: [
    { id: 'i1', number: 1, due: '2025-12-31', amount: 200, paidAt: '2025-12-30', paidAmount: 200, plan: [], note: null },
    { id: 'i2', number: 2, due: '2026-12-31', amount: 200, paidAt: null, paidAmount: null, plan: [], note: null },
    { id: 'i3', number: 3, due: '2027-12-31', amount: 200, paidAt: null, paidAmount: null, plan: [], note: null },
  ],
};
const conta = (extra) => ({
  id: 'f1', side: 'casa', name: 'Luz de exemplo', kind: 'saida', amount: 150, day: 10, accountRef: 'a', sourceRef: null, match: null,
  due: '2026-12-10', state: 'agendada', transfer: null, ...extra,
});
const AREA = {
  financiamentos: [FINANCIAMENTO],
  compromissos: [COMPROMISSO],
  contasFixas: [conta(), conta({ id: 'f2', kind: 'entrada', amount: 900, name: 'Aluguel de exemplo' })],
  lancamentos: [],
};
/** O pedaço da Projeção que a área usa: hoje e os nomes das contas. */
const PROJECAO = {
  today: '2026-12-14',
  until: '2027-01-13',
  accounts: [
    { account: { ref: 'a', name: 'Banco A', side: 'casa' } },
    { account: { ref: 'p', name: 'Banco de passagem', side: 'gflex' } },
    { account: { ref: 'b', name: 'Banco B', side: 'gflex' } },
  ],
};

function pedirPelaRota(rotas, { token = 'ok', caminho = '/api/financas/compromissos', method = 'GET' } = {}) {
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

test('a rota dos Compromissos: só o token das Telas e destravada; só GET; nada recusado chega ao serviço', async () => {
  const { pedidos, financas } = servicoFalso();
  const t = 'token-das-telas-1234';
  const rotas = createFinancasRoutes({ financas, hasToken: createScreenTokenCheck(t), destravada: () => true });
  assert.equal((await pedirPelaRota(rotas, { token: 'token-da-bancada-5678' })).status, 401);
  assert.equal((await pedirPelaRota(rotas, { token: '' })).status, 401);
  assert.equal((await pedirPelaRota(rotas, { token: t, method: 'POST' })).status, 405);
  const travada = createFinancasRoutes({ financas, hasToken: () => true, destravada: () => false });
  const r = await pedirPelaRota(travada);
  assert.deepEqual([r.status, r.corpo.tipo], [403, 'travada']);
  assert.equal(pedidos.length, 0);
});

test('a rota dos Compromissos: repassa ao serviço com as credenciais e devolve o que veio, sem segredo', async () => {
  const { pedidos, financas } = servicoFalso();
  const r = await pedirPelaRota(createFinancasRoutes({ financas, hasToken: () => true, destravada: () => true }));
  assert.deepEqual([r.status, r.corpo], [200, { success: true, data: AREA }]);
  assert.deepEqual(pedidos.map((p) => [p.metodo, p.caminho, p.corpo]), [['GET', '/api/compromissos', undefined]]);
  assert.equal(pedidos[0].ajuste, AJUSTE);
  for (const segredo of Object.values(AJUSTE)) assert.ok(!JSON.stringify(r.corpo).includes(segredo));
});

test('a rota dos Compromissos: fora do ar, credenciais e resposta torta viram 502; sem config, 409', async () => {
  const pedir = async (resposta) => {
    const { financas } = servicoFalso(resposta);
    return pedirPelaRota(createFinancasRoutes({ financas, hasToken: () => true, destravada: () => true }));
  };
  assert.deepEqual((await pedir({ status: 302, corpo: null })).corpo.tipo, 'credenciais');
  const fora = await pedir(new Error(`fetch ${AJUSTE.url} falhou`));
  assert.deepEqual([fora.status, fora.corpo.tipo], [502, 'fora']);
  assert.ok(!fora.corpo.error.includes(AJUSTE.url));
  for (const torto of [{ financiamentos: [] }, [], { financiamentos: [], compromissos: 'x', contasFixas: [], lancamentos: [] }, { ...AREA, lancamentos: null }]) {
    assert.equal((await pedir({ status: 200, corpo: torto })).status, 502, JSON.stringify(torto));
  }
  const semConfig = createFinancas({ config: () => null, pedir: async () => assert.fail('sem config não vai à rede') });
  const r = await pedirPelaRota(createFinancasRoutes({ financas: semConfig, hasToken: () => true, destravada: () => true }));
  assert.equal(r.status, 409);
});

test('a área não escreve no log', () => {
  const tela = readFileSync(new URL('../public/financas-compromissos-view.js', import.meta.url), 'utf8');
  assert.doesNotMatch(tela, /console\./);
});

test('os números da área: falta pagar, quanto sai por mês e quando acaba o último', () => {
  const [falta, porMes, fim] = numerosDosCompromissos(AREA);
  assert.deepEqual([falta.rotulo, falta.valor, falta.nota], ['Falta pagar', `R$${NBSP}4.400,00`, 'a soma das parcelas restantes, parte estimada']);
  // A parcela do banco, a Conta fixa de saída e o Compromisso à mão (a parcela anual do terreno, dividida pelos 12
  // meses desde a anterior: 200 / 12); a entrada fica fora.
  assert.deepEqual([porMes.rotulo, porMes.valor, porMes.nota], ['Sai por mês', `R$${NBSP}1.166,67`, 'parcelas e Contas fixas; a parcela de vários meses, dividida por eles']);
  // O Compromisso de parcela mensal entra com a parcela inteira; o primeiro mês sem anterior mede até a seguinte.
  const mensal = { ...COMPROMISSO, installments: [
    { id: 'm1', number: 1, due: '2026-12-10', amount: 300, paidAt: null },
    { id: 'm2', number: 2, due: '2027-01-10', amount: 300, paidAt: null },
  ] };
  const [, soMensal] = numerosDosCompromissos({ financiamentos: [], compromissos: [mensal], contasFixas: [] });
  assert.deepEqual([soMensal.valor, soMensal.nota], [`R$${NBSP}300,00`, 'parcelas e Contas fixas']);
  // A última parcela, sozinha, entra inteira; o Compromisso todo pago, não entra.
  const [, ultima] = numerosDosCompromissos({ financiamentos: [], compromissos: [{ ...mensal, installments: mensal.installments.slice(0, 1) }, { ...COMPROMISSO, installments: [COMPROMISSO.installments[0]] }], contasFixas: [] });
  assert.equal(ultima.valor, `R$${NBSP}300,00`);
  assert.deepEqual([fim.rotulo, fim.valor, fim.nota], ['Acaba o último', 'dezembro de 2027', 'Terreno de exemplo']);
  const vazio = numerosDosCompromissos({ financiamentos: [], compromissos: [], contasFixas: [] });
  assert.deepEqual(vazio.map((n) => n.valor), [`R$${NBSP}0,00`, `R$${NBSP}0,00`, '—']);
  assert.equal(vazio[2].nota, 'nenhum contrato em curso');
});

test('o cartão do financiamento: o tipo com o final do número, credor, origem, pagas, falta, CET, próxima e término', () => {
  const c = cartaoDoFinanciamento(FINANCIAMENTO);
  assert.equal(c.nome, 'Financiamento de bens final 7654');
  assert.equal(c.quem, 'Banco Exemplo, Open Finance');
  assert.deepEqual([c.resumo, c.pagas, c.total, c.faltam], ['8 de 12 pagas', 8, 12, `faltam R$${NBSP}4.000,00, estimado`]);
  assert.deepEqual(c.dados, [
    ['Parcela', `R$${NBSP}1.000,00`],
    ['Próxima', `20/12/2026, R$${NBSP}1.000,00`],
    ['Atrasada', `1${NBSP}parcela, desde 05/11/2026`],
    ['CET', '25,12% ao ano'],
    ['Término', '05/02/2027'],
  ]);
  assert.deepEqual(c.atrasada, true);
  const comNome = cartaoDoFinanciamento({ ...FINANCIAMENTO, name: 'Placas de exemplo', cet: null, pastDue: 0, installments: FINANCIAMENTO.installments.slice(2) });
  assert.equal(comNome.nome, 'Placas de exemplo');
  assert.equal(comNome.quem, 'Banco Exemplo, Financiamento de bens, Open Finance');
  assert.deepEqual(comNome.dados.map(([rotulo]) => rotulo), ['Parcela', 'Próxima', 'Término']);
  assert.equal(comNome.dados[1][1], `05/01/2027, R$${NBSP}1.000,00, estimada`);
});

test('o cartão do financiamento ligado ao débito: o nome dado, a parcela paga com o valor do extrato e de onde sai', () => {
  // Como o serviço manda depois de ligar_financiamento (gflexdev/financas#37): a parcela do mês com paidAt e paidAmount.
  const ligado = {
    ...FINANCIAMENTO, name: 'Carro de exemplo', match: 'EXEMPLO', accountRef: 'a', pastDue: 0, paid: 10, remainingAmount: 2000,
    installments: [
      parcela(10, '2026-12-05', { estimated: false, paidAt: '2026-12-04', paidAmount: 1012.5 }),
      parcela(11, '2027-01-05'), parcela(12, '2027-02-05'),
    ],
  };
  const c = cartaoDoFinanciamento(ligado, PROJECAO);
  assert.equal(c.nome, 'Carro de exemplo');
  assert.equal(c.resumo, '10 de 12 pagas');
  assert.deepEqual(c.dados.slice(0, 4), [
    ['Parcela', `R$${NBSP}1.000,00`],
    ['Paga', `04/12/2026, R$${NBSP}1.012,50`],
    ['Próxima', `05/01/2027, R$${NBSP}1.000,00, estimada`],
    ['Sai de', 'Banco A'],
  ]);
  // A conta que o painel não conhece não vira linha; sem accountRef também não.
  assert.ok(!cartaoDoFinanciamento({ ...ligado, accountRef: 'sumiu' }, PROJECAO).dados.some(([r]) => r === 'Sai de'));
  assert.ok(!cartaoDoFinanciamento(FINANCIAMENTO, PROJECAO).dados.some(([r]) => r === 'Paga' || r === 'Sai de'));
});

test('o nome do tipo: os do Open Finance em palavras; o desconhecido vira "Contrato"', () => {
  assert.equal(nomeDoTipo('AQUISICAO_BENS_VEICULOS_AUTOMOTORES'), 'Financiamento de veículo');
  assert.equal(nomeDoTipo('CREDITO_PESSOAL_SEM_CONSIGNACAO'), 'Crédito pessoal');
  assert.equal(nomeDoTipo('CREDITO_PESSOAL_COM_CONSIGNACAO'), 'Crédito consignado');
  assert.equal(nomeDoTipo('FINANCIAMENTO_HABITACIONAL_SFH'), 'Financiamento imobiliário');
  assert.equal(nomeDoTipo('OUTRA_COISA'), 'Contrato');
  assert.equal(nomeDoTipo(null), 'Contrato');
});

test('o Compromisso à mão diz a origem e o débito automático', () => {
  assert.equal(origemDoCompromisso({ ...COMPROMISSO, autoDebit: false }, 'Pessoa de exemplo'), 'Pessoa de exemplo, combinado à mão');
  assert.equal(origemDoCompromisso({ ...COMPROMISSO, autoDebit: true }, ''), 'combinado à mão, débito automático');
});

test('a Conta fixa no mês: o dia, a conta, o estado e a transferência da Conta de passagem', () => {
  const sumida = linhaDaContaFixa(conta({ state: 'nao-achada' }), PROJECAO);
  assert.deepEqual([sumida.dia, sumida.titulo, sumida.valor, sumida.nota], ['10/12', 'Luz de exemplo', '−150,00', 'Casa, Banco A, não achada no extrato']);
  assert.equal(linhaDaContaFixa(conta({ state: 'paga' }), PROJECAO).nota, 'Casa, Banco A, paga');
  assert.equal(linhaDaContaFixa(conta(), PROJECAO).nota, 'Casa, Banco A, agendada');
  const aluguel = linhaDaContaFixa(conta({ kind: 'entrada', amount: 900, state: 'paga' }), PROJECAO);
  assert.deepEqual([aluguel.valor, aluguel.nota], ['+900,00', 'Casa, Banco A, recebida']);
  const passagem = (transfer) => linhaDaContaFixa(conta({ side: 'gflex', accountRef: 'p', sourceRef: 'b', due: '2026-12-20', transfer }), PROJECAO);
  assert.equal(passagem({ fromRef: 'b', done: false }).transferencia, 'Transfira do Banco B até 19/12');
  assert.equal(passagem({ fromRef: 'b', done: true }).transferencia, 'Transferência do Banco B feita');
  assert.equal(linhaDaContaFixa(conta({ transfer: { fromRef: 'b', done: false }, state: 'paga' }), PROJECAO).transferencia, '');
  assert.equal(linhaDaContaFixa(conta({ accountRef: 'sumiu' }), PROJECAO).nota, 'Casa, conta que o painel não conhece, agendada');
});

test('o vazio de cada grupo diz que o cadastro é pelo agente', () => {
  for (const grupo of ['financiamentos', 'compromissos', 'contasFixas', 'lancamentos']) assert.match(VAZIOS_DOS_COMPROMISSOS[grupo].texto, /agente de Finanças/);
});

test('o Lançamento previsto: a data, o nome, o valor só com o sinal, o lado e a conta', () => {
  const lancamento = (extra) => ({ id: 'e1', name: 'Bônus de exemplo', date: '2027-01-10', amount: 1500.5, accountRef: 'b', ...extra });
  const entrada = linhaDoLancamento(lancamento(), PROJECAO);
  assert.deepEqual(entrada, { id: 'e1', dia: '10/01/2027', titulo: 'Bônus de exemplo', valor: '+1.500,50', nota: 'GFLEX, Banco B' });
  assert.equal(linhaDoLancamento(lancamento({ amount: -700 }), PROJECAO).valor, '−700,00');
  assert.equal(linhaDoLancamento(lancamento({ accountRef: 'sumiu' }), PROJECAO).nota, 'conta que o painel não conhece');
});

test('os gráficos: quanto sai por mês nos 12 meses (um contrato por cor, as Contas fixas juntas em cinza) e a barra cortada', () => {
  const { porMes } = graficosDosCompromissos(AREA, PROJECAO.today);
  assert.deepEqual(porMes.series, [
    { nome: 'Financiamento de bens final 7654', cor: 1 }, { nome: 'Terreno de exemplo', cor: 2 }, { nome: 'Contas fixas', cor: 'outras' },
  ]);
  assert.equal(porMes.grupos.length, 12);
  assert.deepEqual(porMes.grupos.slice(0, 4), [
    { rotulo: 'dez', valores: [1000, 200, 150] },
    { rotulo: 'jan', valores: [1000, 0, 150] },
    { rotulo: 'fev', valores: [1000, 0, 150] },
    { rotulo: 'mar', valores: [0, 0, 150] },
  ]);
  assert.equal(porMes.grupos.at(-1).rotulo, 'nov');
  assert.equal(porMes.corte, true);
  assert.equal(porMes.frase, `Sai mais em dezembro de 2026: R$${NBSP}1.350,00; nos outros meses, de R$${NBSP}150,00 a R$${NBSP}1.150,00.`);
  assert.equal(porMes.legenda, 'Quanto sai por mês, de dezembro de 2026 a novembro de 2027');
  const anual = { ...COMPROMISSO, installments: COMPROMISSO.installments.map((i) => ({ ...i, amount: 5000 })), remainingAmount: 10000 };
  const { porMes: so } = graficosDosCompromissos({ ...AREA, financiamentos: [], compromissos: [anual] }, PROJECAO.today);
  assert.equal(so.frase, `Sai mais em dezembro de 2026: R$${NBSP}5.150,00; nos outros meses, R$${NBSP}150,00.`);
});

test('os gráficos: falta pagar até o fim, uma linha por contrato com as mesmas cores, do que ainda não foi pago', () => {
  const { porMes, faltaPagar } = graficosDosCompromissos(AREA, PROJECAO.today);
  assert.deepEqual(faltaPagar.series.map((s) => [s.nome, s.cor, s.fim]), [['Financiamento de bens final 7654', 1, 'fev/27'], ['Terreno de exemplo', 2, 'dez/27']]);
  assert.deepEqual(faltaPagar.series.map((s) => s.cor), porMes.series.slice(0, 2).map((s) => s.cor), 'a mesma cor nos dois gráficos');
  assert.deepEqual(faltaPagar.rotulosX.slice(0, 3), ['hoje', 'jan/27', 'fev/27']);
  assert.equal(faltaPagar.rotulosX.at(-1), 'jan/28');
  assert.deepEqual(faltaPagar.series[0].valores.slice(0, 5), [4000, 2000, 1000, 0, 0]);
  assert.deepEqual(faltaPagar.series[1].valores.slice(0, 3), [400, 200, 200]);
  assert.equal(faltaPagar.series[1].valores.at(-1), 0);
  assert.equal(faltaPagar.frase, `Falta pagar R$${NBSP}4.400,00 em 2${NBSP}contratos; o último acaba em dezembro de 2027 (Terreno de exemplo).`);
});

test('os gráficos: um contrato de 30 anos vira no máximo 25 pontos; sem contrato nem Conta fixa, nada', () => {
  const parcelas = Array.from({ length: 360 }, (_, i) => parcela(i + 1, new Date(Date.UTC(2027, i, 5)).toISOString().slice(0, 10)));
  const longo = { ...FINANCIAMENTO, installments: parcelas, remainingAmount: 360000 };
  const { faltaPagar } = graficosDosCompromissos({ ...AREA, financiamentos: [longo], compromissos: [] }, PROJECAO.today);
  assert.ok(faltaPagar.rotulosX.length <= 26);
  assert.equal(faltaPagar.series[0].valores.at(-1), 0);
  assert.deepEqual(graficosDosCompromissos({ financiamentos: [], compromissos: [], contasFixas: [], lancamentos: [] }, PROJECAO.today), { porMes: null, faltaPagar: null });
  const soContas = graficosDosCompromissos({ ...AREA, financiamentos: [], compromissos: [] }, PROJECAO.today);
  assert.deepEqual([soContas.porMes.series, soContas.faltaPagar], [[{ nome: 'Contas fixas', cor: 'outras' }], null]);
});
