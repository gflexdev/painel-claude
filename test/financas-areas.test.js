// test/financas-areas.test.js
// A visão Finanças em áreas (gflexdev/financas#32): as rotas das sete áreas e os textos do Resumo (public/financas.js e
// public/financas-resumo.js), como funções puras. Valores e nomes de exemplo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AREAS, alvoDoEndereco, areaDoEndereco, codigoDaChave, ehFinancas } from '../public/financas.js';
import {
  areasDoCelular, caixaProjetado, maisNoParaVoce, nadaParaVoce, numerosDoDia, paraVoce, proximos7Dias, ritmoDoGasto, TITULO_PARA_VOCE,
} from '../public/financas-resumo.js';

const NBSP = ' ';

const evento = (id, date, accountRef, amount, title, extra = {}) => ({ id, kind: 'conta_fixa', date, accountRef, amount, title, balanceAfter: 0, ...extra });
const aviso = (id, date, from, extra = {}) => ({
  id, kind: 'falta_de_saldo', date, from, active: from <= '2026-12-14', text: 'Conta A: falta saldo para a conta de luz. Abra Finanças.',
  accountRef: 'a', detail: { amount: 100, eventId: 'e1' }, ...extra,
});

/** Uma Projeção de exemplo: hoje é 14/12. */
const PROJECAO = {
  today: '2026-12-14',
  until: '2027-01-13',
  accounts: [
    {
      account: { ref: 'a', name: 'Conta A', side: 'casa', balance: 1000, balanceAt: '2026-12-14', passThrough: false },
      events: [
        evento('e1', '2026-12-15', 'a', -59.9, 'Assinatura'),
        // O id da fatura do cartão do Open Finance traz o ref do cartão (fatura:<ref>:<mês>).
        evento('fatura:pluggy:cartao-a:2026-12', '2026-12-19', 'a', -680, 'Fatura do cartão A', { kind: 'fatura' }),
        evento('fatura:pluggy:cartao-a:2027-01', '2027-01-08', 'a', -320, 'Fatura do cartão A', { kind: 'fatura', estimated: true }),
      ],
      lowest: 260,
    },
    { account: { ref: 'b', name: 'Conta B', side: 'casa', balance: 250.5, balanceAt: '2026-12-10', passThrough: false }, events: [], lowest: 250.5 },
    {
      account: { ref: 'c', name: 'Conta C', side: 'gflex', balance: 5000, balanceAt: '2026-12-14', passThrough: false },
      events: [evento('e2', '2026-12-16', 'c', 500, 'Cliente A, nota 1'), evento('e3', '2026-12-22', 'c', -100, 'Contador')],
      lowest: 4900,
    },
    // A Conta de passagem não entra no caixa (o dinheiro só passa por ela).
    { account: { ref: 'd', name: 'Conta D', side: 'gflex', balance: 999, balanceAt: '2026-12-14', passThrough: true }, events: [], lowest: null },
  ],
  unassigned: [{ id: 'p1', kind: 'parcela', date: '2026-12-20', accountRef: null, amount: -200, title: 'Compromisso X: 2ª parcela' }],
  avisos: [],
  commitments: [{ id: 'x', name: 'Compromisso X', installments: [] }],
};

test('as sete áreas, cada uma com a sua rota; o endereço diz a área e o resto não é Finanças', () => {
  assert.deepEqual(AREAS.map((a) => [a.id, a.nome, a.rota]), [
    ['resumo', 'Resumo', '#/financas'],
    ['contas', 'Contas', '#/financas/contas'],
    ['extrato', 'Extrato', '#/financas/extrato'],
    ['gastos', 'Gastos', '#/financas/gastos'],
    ['cartoes', 'Cartões', '#/financas/cartoes'],
    ['compromissos', 'Compromissos', '#/financas/compromissos'],
    ['divergencias', 'Divergências', '#/financas/divergencias'],
  ]);
  for (const a of AREAS) {
    assert.equal(ehFinancas(a.rota), true, a.rota);
    assert.equal(ehFinancas(`${a.rota}/`), true, a.rota);
    assert.equal(areaDoEndereco(a.rota), a.id);
  }
  assert.equal(areaDoEndereco('#/financas/chave/abc'), 'resumo');
  assert.equal(areaDoEndereco('#/agora'), 'resumo');
  assert.equal(ehFinancas('#/financas/outra'), false);
  assert.equal(ehFinancas('#/financas/contas/x'), false);
  assert.equal(codigoDaChave('#/financas/contas'), '');
  // Extrato, Cartões e Divergências desenham o vazio delas (sem Transação, sem cartão, nada na fila): nada de "ainda não chegou".
  for (const id of ['extrato', 'cartoes', 'divergencias']) assert.equal(AREAS.find((a) => a.id === id).vazio, undefined, id);
  assert.ok(!JSON.stringify(AREAS).includes('Por enquanto'));
});

test('o app troca de área pelo endereço sem sair de Finanças (o voltar do Chrome volta de área)', () => {
  const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  assert.match(app, /else if \(ehFinancas\(location\.hash\)\) financas\.desenhar\(\)/);
});

test('Para você: os Avisos de hoje, até 5, pelo prazo; sem nenhum, "Nada precisa de você hoje"', () => {
  const avisos = [
    aviso('falta_de_saldo:a:7', '2026-12-30', '2026-12-14'),
    aviso('falta_de_saldo:a:1', '2026-12-16', '2026-12-10'),
    aviso('falta_de_saldo:a:9', '2027-01-10', '2027-01-03'), // ainda não é de hoje
    ...[2, 3, 4, 5, 6].map((n) => aviso(`falta_de_saldo:a:${n}`, `2026-12-2${n}`, '2026-12-12')),
  ];
  const itens = paraVoce({ ...PROJECAO, avisos });
  assert.deepEqual(itens.map((i) => i.id), ['falta_de_saldo:a:1', 'falta_de_saldo:a:2', 'falta_de_saldo:a:3', 'falta_de_saldo:a:4', 'falta_de_saldo:a:5']);
  assert.equal(itens[0].titulo, 'Conta A: falta saldo para a conta de luz');
  assert.equal(TITULO_PARA_VOCE(itens.length), 'Para você, 5');
  assert.equal(TITULO_PARA_VOCE(0), 'Para você');

  assert.deepEqual(paraVoce(PROJECAO), []);
  assert.deepEqual(nadaParaVoce(PROJECAO), { titulo: 'Nada precisa de você hoje', texto: 'O saldo de cada conta cobre o que sai nos próximos 30 dias.' });
  // Um Aviso que só chega depois: o vazio diz quando, em vez de dizer que está tudo coberto.
  assert.deepEqual(nadaParaVoce({ ...PROJECAO, avisos: [avisos[2]] }), { titulo: 'Nada precisa de você hoje', texto: 'O próximo Aviso chega em 03/01.' });
});

test('o ritmo do gasto: o mês até hoje contra a média acumulada até o mesmo dia', () => {
  assert.deepEqual(ritmoDoGasto(1652, 1400, 14), { destaque: '+18%', texto: ' sobre a média até o dia 14' });
  assert.deepEqual(ritmoDoGasto(1232, 1400, 14), { destaque: '12%', texto: ' abaixo da média até o dia 14' });
  assert.deepEqual(ritmoDoGasto(1420, 1400, 14), { destaque: '', texto: 'no ritmo da média até o dia 14' });
  assert.deepEqual(ritmoDoGasto(500, 0, 14), { destaque: '', texto: 'sem média dos 3 meses anteriores' });
});

test('os quatro números do dia: o caixa de cada lado, as faturas dos 30 dias e o gasto da Casa no mês', () => {
  // A série dos Gastos da Casa: até o dia 14 (hoje), 1.652 contra 1.400 da média acumulada.
  const pace = Array.from({ length: 31 }, (_, i) => ({ day: i + 1, total: i < 14 ? (i === 13 ? 1652 : 100) : null, average: (i + 1) * 100 }));
  const serie = { side: 'casa', month: '2026-12', categories: [], months: [], pace };
  const [casa, gflex, faturas, gasto] = numerosDoDia(PROJECAO, { serie });
  assert.deepEqual(casa, { id: 'casa', rotulo: 'Caixa da Casa hoje', valor: `R$${NBSP}1.250,50`, destaque: '', nota: `2${NBSP}contas`, negativo: false, href: '#/financas/contas' });
  // A Conta de passagem fica fora do caixa.
  assert.equal(gflex.valor, `R$${NBSP}5.000,00`);
  assert.equal(gflex.nota, `1${NBSP}conta`);
  // As faturas são de um cartão só: o número abre Cartões nele.
  assert.deepEqual([faturas.rotulo, faturas.valor, faturas.nota, faturas.href], ['Faturas nos próximos 30 dias', `R$${NBSP}1.000,00`, `2${NBSP}Faturas, vencem 19/12 e 08/01`, '#/financas/cartoes?cartao=pluggy%3Acartao-a']);
  assert.deepEqual([gasto.rotulo, gasto.valor, gasto.destaque, gasto.nota, gasto.href], ['Gasto da Casa em dezembro', `R$${NBSP}1.652,00`, '+18%', ' sobre a média até o dia 14', '#/financas/gastos']);

  // Sem o saldo de uma conta, o caixa diz qual falta; negativo, o sinal (e a tela pinta no erro).
  const semSaldo = { ...PROJECAO, accounts: [
    { account: { ref: 'a', name: 'Conta A', side: 'casa', balance: -300, balanceAt: '2026-12-14', passThrough: false }, events: [], lowest: -300 },
    { account: { ref: 'b', name: 'Conta B', side: 'casa', balance: null, balanceAt: null, passThrough: false }, events: [], lowest: null },
  ] };
  const [casa2, gflex2, faturas2] = numerosDoDia(semSaldo, null);
  assert.deepEqual([casa2.valor, casa2.nota, casa2.negativo], [`−R$${NBSP}300,00`, 'sem o saldo da Conta B', true]);
  assert.deepEqual([gflex2.valor, gflex2.nota], ['—', 'nenhuma conta da GFLEX']);
  assert.deepEqual([faturas2.valor, faturas2.nota], [`R$${NBSP}0,00`, 'nenhuma Fatura até 13/01']);
  assert.equal(faturas2.href, '#/financas/cartoes');
  // De dois cartões, ou com a Fatura importada (o id não traz o cartão): a área, em Todos.
  const comFatura = (...ids) => ({ ...PROJECAO, accounts: [{ ...PROJECAO.accounts[0], events: ids.map((id) => evento(id, '2026-12-19', 'a', -10, 'Fatura', { kind: 'fatura' })) }] });
  assert.equal(numerosDoDia(comFatura('fatura:pluggy:cartao-a:2026-12', 'fatura:pluggy:cartao-b:2026-12'), null)[2].href, '#/financas/cartoes');
  assert.equal(numerosDoDia(comFatura('fatura:pluggy:cartao-a:2026-12', 'fatura:0b8f3c1e-2222-4a2b-9c3d-000000000002'), null)[2].href, '#/financas/cartoes');
  // O gasto: lendo, e sem resposta do serviço.
  assert.deepEqual([numerosDoDia(PROJECAO, null)[3].valor, numerosDoDia(PROJECAO, null)[3].nota], ['—', 'lendo os Gastos…']);
  assert.deepEqual([numerosDoDia(PROJECAO, { erro: 'x' })[3].valor, numerosDoDia(PROJECAO, { erro: 'x' })[3].nota], ['—', 'não consegui ler os Gastos']);
});

test('o caixa de cada lado com a variação desde ontem, dos saldos para trás de cada conta corrente', () => {
  const saldos = (ontem, hoje) => ({ balanceAt: '2026-12-14', balances: [{ date: '2026-12-12', balance: 1 }, { date: '2026-12-13', balance: ontem }, { date: '2026-12-14', balance: hoje }] });
  // A Conta de passagem (d) fica fora: não precisa dos saldos dela.
  const lidos = new Map([['a', saldos(900, 1000)], ['b', saldos(250.5, 250.5)], ['c', saldos(5200, 5000)]]);
  const [casa, gflex] = numerosDoDia(PROJECAO, null, lidos);
  assert.deepEqual([casa.valor, casa.nota], [`R$${NBSP}1.250,50`, `+R$${NBSP}100,00 desde ontem`]);
  assert.deepEqual([gflex.valor, gflex.nota], [`R$${NBSP}5.000,00`, `−R$${NBSP}200,00 desde ontem`]);
  assert.equal(numerosDoDia(PROJECAO, null, new Map([['c', saldos(5000, 5000)]]))[1].nota, 'igual a ontem');
  // Lendo, ou sem os saldos de uma das contas: sem a variação (uma parte dela enganaria).
  assert.equal(numerosDoDia(PROJECAO, null, new Map([['a', saldos(900, 1000)]]))[0].nota, `2${NBSP}contas`);
  assert.equal(numerosDoDia(PROJECAO, null, null)[0].nota, `2${NBSP}contas`);
  assert.equal(numerosDoDia(PROJECAO, null, new Map([['c', { balanceAt: null, balances: [] }]]))[1].nota, `1${NBSP}conta`);
});

test('os próximos 7 dias: o que entra e sai em todas as contas, pela data, e o total', () => {
  const { linhas, total } = proximos7Dias(PROJECAO);
  assert.deepEqual(linhas, [
    { dia: '15/12', titulo: 'Assinatura', conta: 'Conta A', valor: '−59,90', href: '' },
    { dia: '16/12', titulo: 'Cliente A, nota 1', conta: 'Conta C', valor: '+500,00', href: '' },
    // A fatura abre Cartões no cartão dela.
    { dia: '19/12', titulo: 'Fatura do cartão A', conta: 'Conta A', valor: '−680,00', href: '#/financas/cartoes?cartao=pluggy%3Acartao-a' },
    { dia: '20/12', titulo: 'Compromisso X: 2ª parcela', conta: 'sem conta', valor: '−200,00', href: '' },
  ]);
  assert.equal(total, `−R$${NBSP}439,90 no total`);
  assert.deepEqual(proximos7Dias({ ...PROJECAO, accounts: [], unassigned: [] }), { linhas: [], total: '' });
});

test('no celular, o Resumo termina na lista das outras áreas', () => {
  const lista = areasDoCelular(PROJECAO);
  assert.deepEqual(lista.map((a) => a.id), ['contas', 'extrato', 'gastos', 'cartoes', 'compromissos', 'divergencias']);
  assert.deepEqual(lista.map((a) => a.nota), [`4${NBSP}contas`, '', 'dezembro', '', `1${NBSP}Compromisso`, '']);
  assert.equal(lista[0].rota, '#/financas/contas');
});

test('o caixa projetado da Casa: a soma das contas correntes em degraus, as faturas com marca e a frase sem aperto', () => {
  const c = caixaProjetado(PROJECAO, 'casa');
  assert.equal(c.frase, `O caixa da Casa não fica negativo nos próximos 30 dias; o menor saldo é R$${NBSP}190,60, em 08/01.`);
  assert.deepEqual(c.pontos.map((p) => [p.x, p.y, p.valor, p.nota]), [
    [0, 1250.5, `R$${NBSP}1.250,50`, ''],
    [1, 1190.6, `R$${NBSP}1.190,60`, 'Assinatura'],
    [5, 510.6, `R$${NBSP}510,60`, 'Fatura do cartão A'],
    [25, 190.6, `R$${NBSP}190,60`, 'Fatura do cartão A'],
  ]);
  assert.equal(c.fim, 30);
  assert.equal(c.rotuloX(30), '13/01');
  assert.deepEqual(c.marcas, [{ x: 5, nome: 'Fatura do cartão' }, { x: 25, nome: 'Fatura do cartão' }]);
  assert.deepEqual(c.destaques, [{ ponto: 0, texto: `hoje, R$${NBSP}1.250,50` }, { ponto: 3, texto: `menor saldo: 08/01, R$${NBSP}190,60` }]);
});

test('o caixa projetado da GFLEX: os trechos negativos e o menor saldo na frase; a Conta de passagem só com as saídas', () => {
  const ev = (id, date, accountRef, amount, title, kind = 'conta_fixa') => ({ id, kind, date, accountRef, amount, title, balanceAfter: 0 });
  const p = {
    ...PROJECAO,
    accounts: [
      {
        account: { ref: 'c', name: 'Conta C', side: 'gflex', balance: 100, balanceAt: '2026-12-14', passThrough: false },
        events: [ev('p1', '2026-12-16', 'c', -300, 'Sítio: 5ª parcela', 'parcela'), ev('e1', '2026-12-18', 'c', 250, 'Cliente A'), ev('f1', '2026-12-20', 'c', -100, 'a fatura do Cartão B', 'fatura')],
      },
      { account: { ref: 'd', name: 'Conta D', side: 'gflex', balance: 999, balanceAt: '2026-12-14', passThrough: true }, events: [ev('t1', '2026-12-17', 'd', -30, 'Contador')] },
    ],
  };
  const c = caixaProjetado(p, 'gflex');
  assert.equal(c.frase, `O caixa da GFLEX fica negativo de 16/12 a 17/12 e a partir de 20/12; o menor saldo é −R$${NBSP}230,00, em 17/12.`);
  assert.deepEqual(c.pontos.map((q) => q.y), [100, -200, -230, 20, -80]);
  assert.deepEqual(c.marcas, [{ x: 2, nome: 'Sítio' }, { x: 6, nome: 'Fatura Cartão B' }]);
  assert.deepEqual(c.destaques.map((d) => d.texto), [`hoje, R$${NBSP}100,00`, `menor saldo: 17/12, −R$${NBSP}230,00`]);
  // Sem conta corrente com saldo, nada para projetar: diz o próximo passo.
  const semSaldo = caixaProjetado({ ...p, accounts: [{ ...p.accounts[0], account: { ...p.accounts[0].account, balance: null } }] }, 'gflex');
  assert.equal(semSaldo.vazio, 'Nenhuma conta da GFLEX tem saldo ainda: informe o saldo ao agente para ver o caixa.');
});

const divergencia = (key, type, date, extra = {}) => ({
  key, type, kind: 'debito_nao_previsto', side: 'casa', date, deadline: null, text: 'Débito automático no Banco Exemplo que nenhuma Conta fixa prevê.',
  action: 'Cadastre a Conta fixa pelo agente ou dê por conferida.',
  goTo: { area: 'extrato', filter: { accountRef: 'pluggy:a', from: date, to: date } }, detail: { ref: 'pluggy:t', description: 'DEB AUT EXEMPLO', amount: 50 }, ...extra,
});

test('Para você junta os Avisos de hoje e as Divergências que não batem, pelo prazo, até 5, cada um com o lugar onde se resolve', () => {
  const conexao = aviso('conexao_vencendo:item1:2026-12-29', '2026-12-29', '2026-12-14', {
    kind: 'conexao', text: 'A Conexão do Banco Exemplo vence em 29/12. Abra Finanças.', accountRef: null, detail: {},
    goTo: { area: 'contas', filter: { conexao: 'item1' } },
  });
  const avisos = [
    aviso('falta_de_saldo:a:1', '2026-12-16', '2026-12-10'),
    aviso('transferencia:e9', '2026-12-18', '2026-12-14', { kind: 'transferencia', text: 'Transfira para a Conta A: aluguel. Abra Finanças.' }),
    aviso('parcela:c1', '2026-12-20', '2026-12-13', { kind: 'parcela', accountRef: null, text: 'Terreno de exemplo vence em 20/12. Abra Finanças.' }),
    conexao,
  ];
  const divs = [
    divergencia('debito_nao_previsto:pluggy:t', 'nao_bate', '2026-12-10'),
    divergencia('conta_fixa_acima:f1:pluggy:t2', 'nao_bate', '2026-12-17', { kind: 'conta_fixa_acima', detail: { amount: 220, expected: 200 } }),
    divergencia('conexao_vencendo:item1:2026-12-29', 'falta_dado', '2026-12-29', { deadline: '2026-12-29' }), // já está nos Avisos
    divergencia('em_aberto:casa', 'falta_classificar', '2026-11-02'),
  ];
  const itens = paraVoce({ ...PROJECAO, avisos }, divs);
  assert.deepEqual(itens.map((i) => [i.id, i.tipo, i.destino.href]), [
    ['debito_nao_previsto:pluggy:t', 'divergencia', '#/financas/extrato?conta=pluggy%3Aa&de=2026-12-10&ate=2026-12-10'],
    ['falta_de_saldo:a:1', 'falta_de_saldo', '#/financas/contas?conta=a'],
    ['conta_fixa_acima:f1:pluggy:t2', 'divergencia', '#/financas/extrato?conta=pluggy%3Aa&de=2026-12-17&ate=2026-12-17'],
    ['transferencia:e9', 'transferencia', '#/financas/contas?conta=a'],
    ['parcela:c1', 'parcela', '#/financas/compromissos'],
  ]);
  const debito = itens[0];
  assert.deepEqual(
    [debito.falta, debito.titulo, debito.detalhe, debito.valor, debito.quando, debito.destino.texto],
    [true, 'Débito automático no Banco Exemplo que nenhuma Conta fixa prevê', 'DEB AUT EXEMPLO. Cadastre a Conta fixa pelo agente ou dê por conferida.', `R$${NBSP}50,00`, 'Casa, 10/12', 'Ver no Extrato'],
  );
  assert.equal(itens[2].valor, `R$${NBSP}220,00`);
  // A Conexão: sem valor, e o lugar é a Conexão nas Contas.
  const soConexao = paraVoce({ ...PROJECAO, avisos: [conexao] }, []);
  assert.deepEqual(
    [soConexao[0].tipo, soConexao[0].titulo, soConexao[0].valor, soConexao[0].destino],
    ['conexao', 'A Conexão do Banco Exemplo vence em 29/12', '', { href: '#/financas/contas?conexao=item1', texto: 'Abrir Contas' }],
  );
  // A frase segue a causa, igual às Conexões em Contas: o consentimento vencendo renova no banco; a falha reconecta.
  assert.equal(soConexao[0].detalhe, 'Renove o consentimento no app do banco.');
  const falhando = paraVoce({ ...PROJECAO, avisos: [{ ...conexao, id: 'conexao_falhando:item1' }] }, []);
  assert.equal(falhando[0].detalhe, 'Reconecte o banco no Meu Pluggy.');
  // Sem as Divergências ainda lidas, só os Avisos.
  assert.equal(paraVoce({ ...PROJECAO, avisos }).length, 4);
});

test('Para você: a parcela leva ao Financiamento (o id traz o contrato) ou ao Compromisso à mão (pela parcela)', () => {
  const parcela = (id) => aviso(id, '2026-12-20', '2026-12-13', { kind: 'parcela', accountRef: null, text: 'Contrato de exemplo: 7ª parcela vence em 20/12. Abra Finanças.' });
  const p = { ...PROJECAO, commitments: [{ id: 'c1', name: 'Terreno de exemplo', installments: [{ id: 'i1' }, { id: 'i2' }] }] };
  const destinos = (ids) => paraVoce({ ...p, avisos: ids.map(parcela) }).map((i) => i.destino);
  assert.deepEqual(destinos(['parcela:l1:7:0', 'parcela:l2:8', 'parcela:i2', 'parcela:outra']), [
    { href: '#/financas/compromissos?financiamento=l1', texto: 'Abrir Compromissos' },
    { href: '#/financas/compromissos?financiamento=l2', texto: 'Abrir Compromissos' },
    { href: '#/financas/compromissos?compromisso=c1', texto: 'Abrir Compromissos' },
    { href: '#/financas/compromissos', texto: 'Abrir Compromissos' },
  ]);
});

test('Para você: "Ver as N" abre Divergências quando há mais do que cabe', () => {
  const avisos = [1, 2, 3, 4].map((n) => aviso(`falta_de_saldo:a:${n}`, `2026-12-2${n}`, '2026-12-12'));
  const divs = [
    divergencia('debito_nao_previsto:pluggy:t', 'nao_bate', '2026-12-10'),
    divergencia('debito_nao_previsto:pluggy:u', 'nao_bate', '2026-12-11'),
    divergencia('conexao_falhando:item2:2026-12-01', 'falta_dado', '2026-12-01'),
    divergencia('em_aberto:casa', 'falta_classificar', '2026-11-02'),
  ];
  assert.deepEqual(maisNoParaVoce({ ...PROJECAO, avisos }, divs), { href: '#/financas/divergencias', texto: `Ver as 3${NBSP}Divergências` });
  assert.equal(maisNoParaVoce({ ...PROJECAO, avisos: avisos.slice(0, 3) }, divs), null, 'cabe tudo');
  assert.equal(maisNoParaVoce({ ...PROJECAO, avisos: [...avisos, ...avisos.map((a) => ({ ...a, id: `${a.id}x` }))] }, []), null, 'sem Divergência, nada a abrir');
});

test('o item que o endereço pede: a conta ou a Conexão nas Contas, o Financiamento ou a Conta fixa nos Compromissos', () => {
  assert.equal(alvoDoEndereco('#/financas/contas?conta=pluggy%3Aa'), 'conta:pluggy:a');
  assert.equal(alvoDoEndereco('#/financas/contas?conexao=item1'), 'conexao:item1');
  assert.equal(alvoDoEndereco('#/financas/compromissos?financiamento=l1'), 'financiamento:l1');
  assert.equal(alvoDoEndereco('#/financas/compromissos?contaFixa=f1'), 'contaFixa:f1');
  assert.equal(alvoDoEndereco('#/financas/compromissos?compromisso=c1'), 'compromisso:c1');
  assert.equal(alvoDoEndereco('#/financas/compromissos?conta=a'), null, 'a conta é das Contas');
  assert.equal(alvoDoEndereco('#/financas/contas'), null);
  assert.equal(alvoDoEndereco('#/financas/extrato?conta=a'), null, 'o Extrato filtra, não leva a um item');
  assert.equal(alvoDoEndereco(`#/financas/contas?conta=${'x'.repeat(300)}`), null, 'nada comprido demais');
});
