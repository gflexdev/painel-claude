// test/financas.test.js
// A visão Finanças (#/financas): a rota (token, config, cache), os Avisos por push (uma vez, mesmo reiniciando), a
// configuração e o modelo puro da tela (public/financas.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createAvisosDeFinancas, createFinancas, createFinancasRoutes, LIMITE_DO_EXTRATO, tipoDaRecusa, VALIDADE_DE_FINANCAS_MS } from '../src/financas.js';
import { Readable } from 'node:stream';
import { normalizeFinancas } from '../src/config.js';
import { createScreenTokenCheck } from '../src/tokens.js';
import { createDisplayCheck, isDisplayRoute } from '../src/bancada.js';
import { avisoNotification } from '../public/aviso.js';
import { VISOES } from '../public/navegacao.js';
import {
  dia, diaCompleto, dinheiro, ehFinancas, foraDoAr, horaDe, importando, LIMITE_DO_EXTRATO as LIMITE_NA_TELA, linhaDaConta, linhaDoAviso,
  linhaDoCompromisso, NAO_CONFIGURADO, planoDaParcela, resultadoDoEnvio, rotuloDoEnvio, saldoDaConta, saldoNaTabela, semAviso, TEXTOS, valorComSinal,
  ajudaDoTrecho, classificacaoDeHoje, colunaDoMes, destinoDaCorrecao, diferenca, emAberto, erroDaCorrecao, erroDaLista, gastosForaDoAr, leituraDoLado, linhaDaTransacao, linhasDosGastos,
  mesDeHoje, mesSemGastos, mudarMes, naturezasDoLado, nomeDoMes, pedidoDaCorrecao, resultadoDaCorrecao, rotuloDaCategoria, rotuloDaMedia,
  rotuloDoMesAnterior, rotuloDoProximoMes, semExtraordinario, semGastos, TEXTOS_DOS_GASTOS, alcanceDaRegra, foraDosGastos,
} from '../public/financas.js';

const NBSP = '\u00a0';
const AJUSTE = { url: 'https://financas.exemplo.test', token: 'segredo-do-servico-123', accessId: 'id-do-access', accessSecret: 'segredo-do-access-456' };

const aviso = (id, extra = {}) => ({
  id, kind: 'falta_de_saldo', date: '2026-12-20', from: '2026-12-10', active: true, text: 'Sicredi: falta saldo para o empréstimo. Abra Finanças.',
  accountRef: 'sicredi', detail: { amount: 4712, eventId: 'e1' }, ...extra,
});

/** A Projeção dos quadros (13/12 a 12/01). */
const PROJECAO = {
  today: '2026-12-13',
  until: '2027-01-12',
  accounts: [
    {
      account: { ref: 'sicredi', name: 'Sicredi', side: 'casa', balance: 963, balanceAt: '2026-12-13', passThrough: false },
      events: [
        { id: 'e1', kind: 'conta_fixa', date: '2026-12-20', accountRef: 'sicredi', amount: -5230, title: 'O empréstimo', balanceAfter: -4267 },
        { id: 'e2', kind: 'fatura', date: '2026-12-26', accountRef: 'sicredi', amount: -445, title: 'O crédito do Sicredi', estimated: true, balanceAfter: -4712 },
      ],
      lowest: -4712,
    },
    { account: { ref: 'picpay', name: 'PicPay', side: 'casa', balance: 1021, balanceAt: '2026-12-13', passThrough: false }, events: [], lowest: 1021 },
    {
      account: { ref: 'nubank-pj', name: 'Nubank PJ', side: 'gflex', balance: 18400, balanceAt: '2026-12-01', passThrough: false },
      events: [
        { id: 'p1', kind: 'parcela', date: '2026-12-31', accountRef: 'nubank-pj', amount: -50000, title: 'Sítio: 5ª parcela, metade', groupId: 'sitio-5', balanceAfter: -31600 },
      ],
      lowest: -31600,
    },
    {
      account: { ref: 'sicredi-pj', name: 'Sicredi PJ', side: 'gflex', balance: null, balanceAt: null, passThrough: true },
      events: [{ id: 't1', kind: 'conta_fixa', date: '2027-01-10', accountRef: 'sicredi-pj', amount: -800, title: 'Conta fixa da GFLEX', sourceRef: 'nubank-pj', balanceAfter: null }],
      lowest: null,
    },
  ],
  unassigned: [{ id: 'p2', kind: 'parcela', date: '2026-12-31', accountRef: null, amount: -50000, title: 'Sítio: 5ª parcela, metade', groupId: 'sitio-5' }],
  avisos: [
    aviso('falta_de_saldo:sicredi:e1'),
    aviso('parcela:sitio-5', { kind: 'parcela', date: '2026-12-31', text: 'Sítio: 5ª parcela vence em 31/12. Abra Finanças.', accountRef: null, detail: { amount: 100000 } }),
    aviso('transferencia:t1', {
      kind: 'transferencia', date: '2027-01-10', from: '2027-01-07', active: false, accountRef: 'sicredi-pj',
      text: 'Transfira do Nubank PJ para o Sicredi PJ: Conta fixa da GFLEX. Abra Finanças.', detail: { amount: 800, sourceRef: 'nubank-pj', eventId: 't1' },
    }),
  ],
};

function chamar(rotas, { method = 'GET', token = 'ok', caminho = '/api/financas' } = {}) {
  const res = { status: 0, body: '', writeHead(s) { this.status = s; }, end(b) { this.body = b; } };
  return rotas.handle({ method, headers: { authorization: token ? `Bearer ${token}` : '' }, resume() {} }, res, new URL(`http://x${caminho}`))
    .then((tratou) => ({ tratou, status: res.status, corpo: res.body ? JSON.parse(res.body) : null }));
}

test('a config: as quatro chaves ou nada; o endereço só http(s), sem barra no fim', () => {
  assert.deepEqual({ ...normalizeFinancas({ ...AJUSTE, url: 'https://financas.exemplo.test/' }) }, AJUSTE);
  assert.equal(normalizeFinancas(undefined), null);
  assert.equal(normalizeFinancas({ ...AJUSTE, accessSecret: '' }), null);
  assert.equal(normalizeFinancas({ ...AJUSTE, token: 5 }), null);
  assert.equal(normalizeFinancas({ ...AJUSTE, url: 'file:///etc/passwd' }), null);
  assert.equal(normalizeFinancas({ ...AJUSTE, url: 'não é endereço' }), null);
});

test('sem config: a rota diz que Finanças não está configurada, sem ir à rede', async () => {
  let chamadas = 0;
  const financas = createFinancas({ config: () => null, ler: async () => { chamadas += 1; return PROJECAO; } });
  const rotas = createFinancasRoutes({ financas, hasToken: () => true, destravada: () => true });
  const r = await chamar(rotas);
  assert.equal(r.status, 200);
  assert.deepEqual([r.corpo.data.configurado, r.corpo.data.projecao], [false, null]);
  assert.equal(chamadas, 0);
});

test('a rota: só o token das Telas; o do display da bancada, o do relógio e nenhum são recusados; só GET', async () => {
  const financas = createFinancas({ config: () => AJUSTE, ler: async () => PROJECAO });
  const telas = createScreenTokenCheck('token-das-telas-1234');
  const display = createDisplayCheck({ hasScreenToken: telas, bancadaToken: () => 'token-da-bancada-5678' });
  // O servidor monta a rota com o `hasToken` das Telas, nunca com o do display.
  const rotas = createFinancasRoutes({ financas, hasToken: telas, destravada: () => true });
  assert.equal((await chamar(rotas, { token: 'token-das-telas-1234' })).status, 200);
  assert.equal((await chamar(rotas, { token: 'token-da-bancada-5678' })).status, 401);
  assert.equal((await chamar(rotas, { token: 'token-do-relogio-9012' })).status, 401);
  assert.equal((await chamar(rotas, { token: '' })).status, 401);
  assert.equal((await chamar(rotas, { method: 'POST', token: 'token-das-telas-1234' })).status, 405);
  assert.equal((await chamar(rotas, { caminho: '/api/financas/outra', token: 'token-das-telas-1234' })).tratou, false);
  // E o display, mesmo, não tem Finanças na lista dele.
  assert.equal(isDisplayRoute('GET', '/api/financas'), false);
  assert.equal(display({ method: 'GET', headers: { authorization: 'Bearer token-da-bancada-5678' } }, new URL('http://x/api/financas')), false);
  const servidor = readFileSync(new URL('../src/server.js', import.meta.url), 'utf8');
  assert.match(servidor, /createFinancasRoutes\(\{ financas, hasToken, destravada: /);
});

test('o serviço é chamado com o token e o service token do Access; a resposta não leva segredo', async () => {
  const pedidos = [];
  const financas = createFinancas({ config: () => AJUSTE, ler: async (ajuste) => { pedidos.push(ajuste); return PROJECAO; } });
  const resposta = JSON.stringify(await financas.ler());
  assert.deepEqual(pedidos, [AJUSTE]);
  for (const segredo of [AJUSTE.token, AJUSTE.accessId, AJUSTE.accessSecret, AJUSTE.url]) assert.ok(!resposta.includes(segredo), 'sem segredo na resposta');
});

test('o cache de 60 s: pedidos juntos esperam a mesma leitura, e a falha também vale o minuto', async () => {
  const relogio = { agora: 1000 };
  let vezes = 0;
  const financas = createFinancas({ config: () => AJUSTE, ler: async () => { vezes += 1; return PROJECAO; }, agora: () => relogio.agora });
  await Promise.all([financas.ler(), financas.ler(), financas.ler()]);
  assert.equal(vezes, 1);
  relogio.agora += VALIDADE_DE_FINANCAS_MS - 1;
  await financas.ler();
  assert.equal(vezes, 1);
  relogio.agora += 1;
  await financas.ler();
  assert.equal(vezes, 2);
});

test('serviço fora do ar: o motivo sem segredo, a última Projeção boa fica e a tentativa seguinte é depois do minuto', async () => {
  const relogio = { agora: 0 };
  let falhar = null;
  let vezes = 0;
  const financas = createFinancas({
    config: () => AJUSTE,
    ler: async () => { vezes += 1; if (falhar) throw falhar; return PROJECAO; },
    agora: () => relogio.agora,
  });
  const boa = await financas.ler();
  assert.equal(boa.erro, null);
  relogio.agora += VALIDADE_DE_FINANCAS_MS;
  falhar = Object.assign(new Error('https://financas.exemplo.test segredo-do-servico-123'), { status: 502 });
  const r = await financas.ler();
  assert.equal(r.erro, 'o serviço respondeu 502');
  assert.equal(r.projecao.today, PROJECAO.today);
  assert.deepEqual([r.lidoEm, r.tentouEm], [0, VALIDADE_DE_FINANCAS_MS]);
  await financas.ler();
  assert.equal(vezes, 2, 'a falha não é relida a cada pedido');
  relogio.agora += VALIDADE_DE_FINANCAS_MS;
  falhar = Object.assign(new Error('x'), { status: 401 });
  assert.match((await financas.ler()).erro, /recusou as credenciais/);
  relogio.agora += VALIDADE_DE_FINANCAS_MS;
  falhar = Object.assign(new Error('x'), { status: 302 });
  assert.match((await financas.ler()).erro, /recusou as credenciais/, 'o Access recusa mandando para o login');
  relogio.agora += VALIDADE_DE_FINANCAS_MS;
  falhar = Object.assign(new Error('x'), { name: 'TimeoutError' });
  assert.match((await financas.ler()).erro, /demorou demais/);
  relogio.agora += VALIDADE_DE_FINANCAS_MS;
  falhar = null;
  const semForma = createFinancas({ config: () => AJUSTE, ler: async () => ({ ola: 1 }), agora: () => 0 });
  const invalida = await semForma.ler();
  assert.deepEqual([invalida.projecao, invalida.erro], [null, 'o serviço devolveu algo que não é a Projeção']);
});

test('Avisos por push: cada Aviso ativo sai uma vez, só com o texto; o reinício não repete; o que some da Projeção sai da lista', async () => {
  const pasta = mkdtempSync(join(tmpdir(), 'financas-'));
  const file = join(pasta, 'financas-avisos.json');
  const enviados = [];
  const push = { send: async (a) => { enviados.push(a); return { sent: 1 }; } };
  let projecao = PROJECAO;
  const financas = { ler: async () => ({ configurado: true, projecao, erro: null }) };
  const novo = () => createAvisosDeFinancas({ financas, push, file });

  await novo().tique();
  assert.deepEqual(enviados.map((a) => a.avisoId), ['falta_de_saldo:sicredi:e1', 'parcela:sitio-5'], 'o de transferência ainda não está ativo');
  assert.deepEqual(Object.keys(enviados[0]).sort(), ['avisoId', 'status', 'text']);
  assert.equal(enviados[0].status, 'financas');
  assert.ok(!/\d\.\d{3}|R\$/.test(enviados.map((a) => a.text).join(' ')), 'o texto do serviço não leva valor');

  // Outro tique e um reinício (instância nova, mesmo arquivo): nada se repete.
  await novo().tique();
  const mesmo = novo();
  await mesmo.tique();
  assert.equal(enviados.length, 2);

  // O Aviso de transferência passa a ativo: sai, uma vez.
  projecao = { ...PROJECAO, avisos: PROJECAO.avisos.map((a) => (a.id === 'transferencia:t1' ? { ...a, active: true } : a)) };
  await mesmo.tique();
  await mesmo.tique();
  assert.equal(enviados.length, 3);
  assert.equal(enviados[2].avisoId, 'transferencia:t1');

  // Um Aviso que some da Projeção sai da lista; se voltar, avisa de novo.
  projecao = { ...PROJECAO, avisos: [PROJECAO.avisos[1]] };
  await mesmo.tique();
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')).enviados, ['parcela:sitio-5']);
  projecao = PROJECAO;
  await mesmo.tique();
  assert.equal(enviados.length, 4);
  assert.equal(enviados[3].avisoId, 'falta_de_saldo:sicredi:e1');
});

test('Avisos por push: entrega que falhou (ou sem aparelho) tenta de novo no próximo tique', async () => {
  const file = join(mkdtempSync(join(tmpdir(), 'financas-')), 'financas-avisos.json');
  let sent = 0;
  const tentativas = [];
  const push = { send: async (a) => { tentativas.push(a.avisoId); return { sent }; } };
  const avisos = createAvisosDeFinancas({ financas: { ler: async () => ({ configurado: true, projecao: PROJECAO, erro: null }) }, push, file });
  await avisos.tique();
  assert.equal(existsSync(file), false, 'nada entregue, nada guardado');
  sent = 1;
  await avisos.tique();
  await avisos.tique();
  assert.deepEqual(tentativas, ['falta_de_saldo:sicredi:e1', 'parcela:sitio-5', 'falta_de_saldo:sicredi:e1', 'parcela:sitio-5']);
});

test('Avisos por push: serviço fora do ar ou sem config não manda nem apaga nada', async () => {
  const pasta = mkdtempSync(join(tmpdir(), 'financas-'));
  const file = join(pasta, 'financas-avisos.json');
  const enviados = [];
  const push = { send: async (a) => { enviados.push(a); return { sent: 1 }; } };
  let lida = { configurado: true, projecao: PROJECAO, erro: null };
  const avisos = createAvisosDeFinancas({ financas: { ler: async () => lida }, push, file });
  await avisos.tique();
  const antes = readFileSync(file, 'utf8');
  lida = { configurado: true, projecao: PROJECAO, erro: 'sem resposta do serviço' };
  await avisos.tique();
  lida = { configurado: true, projecao: { ...PROJECAO, avisos: [] }, erro: 'sem resposta do serviço' };
  await avisos.tique();
  assert.equal(readFileSync(file, 'utf8'), antes, 'a leitura com erro não apaga os ids enviados');
  assert.equal(enviados.length, 2);
  const vazio = join(pasta, 'outro.json');
  await createAvisosDeFinancas({ financas: { ler: async () => ({ configurado: false, projecao: null, erro: null }) }, push, file: vazio }).tique();
  assert.equal(existsSync(vazio), false);
  assert.equal(enviados.length, 2);
});

test('o Aviso no aparelho: título Finanças, só o texto (limitado, sem quebra), etiqueta por Aviso e link #/financas', () => {
  const a = avisoNotification({ status: 'financas', text: 'Sicredi: falta saldo para o empréstimo.\n Abra Finanças.', avisoId: 'falta_de_saldo:sicredi:e1' });
  assert.deepEqual([a.title, a.body, a.tag, a.url], ['Finanças', 'Sicredi: falta saldo para o empréstimo. Abra Finanças.', 'financas-falta_de_saldo:sicredi:e1', '/#/financas']);
  const comprido = avisoNotification({ status: 'financas', text: 'x'.repeat(500), avisoId: '../<script>' });
  assert.equal(comprido.body.length, 140);
  assert.equal(comprido.tag, 'financas-.._<script>'.replace('<script>', '_script_'));
  assert.deepEqual([avisoNotification({ status: 'financas' }).body, avisoNotification({ status: 'financas' }).tag], ['', 'financas']);
});

test('Finanças está ligada: o endereço, o menu (seção Pessoal), a raiz e o estilo no index.html, a tela e o toque no Aviso no app.js', () => {
  assert.equal(ehFinancas('#/financas'), true);
  assert.equal(ehFinancas('#/financas/'), true);
  assert.equal(ehFinancas('#/financas-x'), false);
  assert.equal(ehFinancas(undefined), false);
  assert.deepEqual(VISOES.filter((v) => v.secao === 'Pessoal').map((v) => v.id), ['financas']);
  const ler = (nome) => readFileSync(new URL(`../public/${nome}`, import.meta.url), 'utf8');
  assert.match(ler('index.html'), /<section id="financas" class="projetos financas" aria-label="Finanças" hidden><\/section>/);
  assert.match(ler('index.html'), /<link rel="stylesheet" href="financas\.css">/);
  const app = ler('app.js');
  assert.match(app, /financas: \{ raiz: \$\('financas'\)/);
  assert.match(app, /window\.addEventListener\('hashchange', abrirFinancasDoEndereco\)/);
  assert.match(app, /ehFinancas\(event\.data\.hash\)/);
});

test('o dinheiro em pt-BR: R$ com espaço sem quebra, vírgula nos centavos, sinal de menos de verdade; na tabela só o sinal', () => {
  assert.equal(dinheiro(4712), `R$${NBSP}4.712,00`);
  assert.equal(dinheiro(-4712), `−R$${NBSP}4.712,00`);
  assert.equal(dinheiro(100000), `R$${NBSP}100.000,00`);
  assert.equal(dinheiro(0), `R$${NBSP}0,00`);
  assert.equal(dinheiro(-0.001), `R$${NBSP}0,00`);
  assert.deepEqual([valorComSinal(12000), valorComSinal(-5230), valorComSinal(0)], ['+12.000,00', '−5.230,00', '0,00']);
  assert.deepEqual([saldoNaTabela(-4267), saldoNaTabela(12868), saldoNaTabela(null)], ['−4.267,00', '12.868,00', '—']);
});

test('as datas: dd/mm, dd/mm/aaaa, a hora local e o "há N dias"', () => {
  assert.deepEqual([dia('2026-12-20'), dia('2026-12-20T10:00:00Z'), dia(null), diaCompleto('2027-12-31')], ['20/12', '20/12', '', '31/12/2027']);
  assert.equal(horaDe(new Date(2026, 11, 13, 14, 2).getTime()), '14:02');
  const hoje = '2026-12-13';
  assert.deepEqual(saldoDaConta({ balance: 963, balanceAt: '2026-12-13' }, hoje), { semSaldo: false, valor: `R$${NBSP}963,00`, quando: 'hoje', antigo: false, dias: 0 });
  const antigo = saldoDaConta({ balance: 18400, balanceAt: '2026-12-01' }, hoje);
  assert.deepEqual([antigo.quando, antigo.antigo, antigo.dias], [`em 01/12, há 12${NBSP}dias`, true, 12]);
  assert.equal(saldoDaConta({ balance: 1, balanceAt: '2026-12-03' }, hoje).antigo, false, 'dez dias ainda vale');
  assert.equal(saldoDaConta({ balance: 1, balanceAt: '2026-12-02' }, hoje).antigo, true, 'onze dias já não');
  assert.equal(saldoDaConta({ balance: null, balanceAt: null }, hoje).semSaldo, true);
});

test('os Avisos da tela: título do serviço, frase de apoio, valor, quando chega ao celular e o que é falta', () => {
  const [falta, parcela, transferencia] = PROJECAO.avisos.map((a) => linhaDoAviso(a, PROJECAO));
  assert.equal(falta.titulo, 'Sicredi: falta saldo para o empréstimo');
  assert.deepEqual([falta.falta, falta.valor, falta.quando], [true, `R$${NBSP}4.712,00`, 'no celular desde 10/12']);
  assert.match(falta.detalhe, /^A conta fica negativa em 20\/12 e chega a −R\$.4\.712,00\. Transfira até 19\/12\.$/);
  const hojeMesmo = linhaDoAviso({ ...PROJECAO.avisos[0], date: PROJECAO.today }, PROJECAO);
  assert.match(hojeMesmo.detalhe, /Transfira hoje\.$/, 'aperto que começa hoje não pede transferência para ontem');
  assert.equal(parcela.falta, false);
  assert.equal(parcela.valor, `R$${NBSP}100.000,00`);
  assert.equal(parcela.detalhe, `R$${NBSP}50.000,00 do Nubank PJ. Os outros R$${NBSP}50.000,00 ainda não têm conta: combine com o agente de onde saem.`);
  assert.deepEqual([transferencia.falta, transferencia.quando], [false, 'no celular em 07/01']);
  assert.match(transferencia.detalhe, /^Conta fixa da GFLEX, de 10\/01\. Sai do Nubank PJ\. O Aviso some quando você disser ao agente que já fez a transferência\.$/);
  const antigo = linhaDoAviso(aviso('falta_de_saldo:nubank-pj:p1', { accountRef: 'nubank-pj', date: '2026-12-31', detail: { amount: 43600 } }), PROJECAO);
  assert.match(antigo.detalhe, /O saldo tem 12.dias: informe o de hoje ao agente para conferir\.$/);
  assert.equal(semAviso(PROJECAO).titulo, 'Nenhum Aviso até 12/01');
  assert.equal(semAviso(PROJECAO).texto, 'O saldo de cada conta cobre o que sai nos próximos 30 dias.', 'a conta de passagem sem saldo não conta');
  const semSaldo = { ...PROJECAO, accounts: [...PROJECAO.accounts, { account: { ref: 'c6', name: 'C6', side: 'casa', balance: null, passThrough: false }, events: [] }] };
  assert.equal(semAviso(semSaldo).texto, 'As contas com saldo cobrem o que sai nos próximos 30 dias. Sem o saldo do C6, a tela não sabe se falta dinheiro.');
});

test('as contas da tela: saldo, movimentos só com sinal, saldo negativo marcado, passagem, sem movimento e a nota de cada caso', () => {
  const [sicredi, picpay, nubank, passagem] = PROJECAO.accounts.map((l) => linhaDaConta(l, PROJECAO));
  assert.deepEqual([sicredi.saldo.valor, sicredi.falta], [`R$${NBSP}963,00`, true]);
  assert.deepEqual(sicredi.linhas[0], { titulo: 'O empréstimo', nota: '', dia: '20/12', valor: '−5.230,00', saldo: '−4.267,00', negativo: true, href: '' });
  assert.equal(sicredi.linhas[1].nota, 'estimada');
  // A fatura do cartão abre Cartões nele quando o id traz o ref do cartão; a Fatura importada (sem ele), não.
  assert.equal(sicredi.linhas[1].href, '');
  const comCartao = { ...PROJECAO.accounts[0], events: [{ ...PROJECAO.accounts[0].events[1], id: 'fatura:pluggy:cartao-sicredi:2026-12' }] };
  assert.equal(linhaDaConta(comCartao, PROJECAO).linhas[0].href, '#/financas/cartoes?cartao=pluggy%3Acartao-sicredi');
  assert.equal(sicredi.resumo, `chega a −R$${NBSP}4.712,00 em 26/12`);
  assert.equal(sicredi.aviso, '');
  assert.deepEqual([picpay.linhas.length, picpay.resumo], [0, 'nada nos 30 dias']);
  assert.match(nubank.aviso, /^O saldo tem mais de 10 dias\. Envie o extrato/);
  assert.equal(nubank.saldo.antigo, true);
  assert.deepEqual([passagem.passagem, passagem.saldo.semSaldo, passagem.falta], [true, true, false]);
  assert.equal(passagem.resumoCelular, `conta de passagem, 1${NBSP}movimento, saldo não informado`);
  assert.equal(nubank.resumoCelular, `chega a −R$${NBSP}31.600,00 em 31/12, saldo em 01/12, há 12${NBSP}dias`);
  assert.equal(passagem.linhas[0].nota, 'vem do Nubank PJ');
  assert.equal(passagem.linhas[0].saldo, '—');
  assert.match(passagem.aviso, /^Sem o saldo, a tela não sabe se falta dinheiro/);
});

test('os Compromissos: pagas, quanto falta, as próximas parcelas e o plano de cada uma', () => {
  const sitio = {
    id: 'c1', name: 'Sítio', creditor: 'Paulo André', note: 'parcelas anuais em 31/12',
    installments: [
      { id: 'i4', number: 4, due: '2025-12-31', amount: 100000, paidAt: '2025-12-30', paidAmount: 100000, plan: [], note: '' },
      { id: 'i5', number: 5, due: '2026-12-31', amount: 100000, paidAt: null, paidAmount: null, plan: [{ accountRef: 'nubank-pj', amount: 50000 }], note: '' },
      { id: 'i6', number: 6, due: '2027-12-31', amount: 100000, paidAt: null, paidAmount: null, plan: [], note: '' },
    ],
  };
  const c = linhaDoCompromisso(sitio, PROJECAO);
  assert.deepEqual([c.nome, c.quem, c.resumo, c.faltam], ['Sítio', 'Paulo André, parcelas anuais em 31/12', '1 de 3 paga', `faltam R$${NBSP}200.000,00`]);
  assert.deepEqual(c.segmentos, ['paga', 'proxima', 'aberta']);
  assert.deepEqual(c.parcelas.map((p) => [p.numero, p.vence, p.valor, p.plano, p.proxima]), [
    ['5ª', '31/12/2026', '100.000,00', `Nubank PJ: R$${NBSP}50.000,00; sem conta: R$${NBSP}50.000,00`, true],
    ['6ª', '31/12/2027', '100.000,00', 'sem plano', false],
  ]);
  assert.equal(planoDaParcela({ amount: 5230, plan: [{ accountRef: 'sicredi', amount: 5230 }] }, PROJECAO), 'Sicredi');
  const longo = { ...sitio, installments: Array.from({ length: 9 }, (_, k) => ({ number: k + 1, due: '2027-01-01', amount: 10, paidAt: null, plan: [] })) };
  const l = linhaDoCompromisso(longo, PROJECAO);
  assert.deepEqual([l.parcelas.length, l.restantes], [6, `e mais 3${NBSP}parcelas`]);
});

test('os estados: não configurado diz como ligar sem segredo; fora do ar diz a hora e o motivo e se há dados de antes', () => {
  assert.match(NAO_CONFIGURADO.texto, /url, token, accessId e accessSecret/);
  const hora = new Date(2026, 11, 13, 14, 2).getTime();
  const f = foraDoAr({ tentouEm: hora, erro: 'o serviço respondeu 502', projecao: null });
  assert.equal(f.titulo, 'Não consegui ler o serviço de Finanças');
  assert.equal(f.texto, 'A última tentativa falhou às 14:02 (o serviço respondeu 502). O painel tenta de novo a cada minuto e mostra os dados quando ele responder.');
  assert.equal(f.comDados, false);
  const comDados = foraDoAr({ tentouEm: hora, erro: 'x', projecao: PROJECAO });
  assert.equal(comDados.comDados, true);
  assert.equal(comDados.texto, 'A última tentativa falhou às 14:02 (x). O que se vê é da última leitura; o painel tenta de novo a cada minuto.');
});

// ---------- Envio do extrato (#152) ----------

const ID = '0f6d1c2e-3a4b-4c5d-8e9f-a0b1c2d3e4f5';
const ROTA_DO_ENVIO = `/api/financas/contas-manuais/${ID}/extrato`;
/** Um OFX de exemplo, em Windows-1252 (o "ç" é um byte só): o painel não pode mexer nos bytes. */
const OFX = Buffer.from('OFXHEADER:100\nENCODING:USASCII\nCHARSET:1252\n<OFX><MEMO>Servi\xe7o de exemplo</OFX>', 'latin1');
const CONTAGENS = { added: 18, repeated: 6, period: { start: '2026-12-01', end: '2026-12-12' }, balanceUpdated: true };

function enviarPelaRota(rotas, { token = 'ok', caminho = ROTA_DO_ENVIO, method = 'POST', corpo = OFX, tamanho } = {}) {
  const req = Readable.from([corpo]);
  Object.assign(req, { method, headers: { authorization: token ? `Bearer ${token}` : '', 'content-length': String(tamanho ?? corpo.length) } });
  const res = { status: 0, body: '', writeHead(s) { this.status = s; }, end(b) { this.body = b; } };
  return rotas.handle(req, res, new URL(`http://x${caminho}`))
    .then((tratou) => ({ tratou, status: res.status, corpo: res.body ? JSON.parse(res.body) : null }));
}

test('o envio: só POST com o token das Telas; repassa os bytes ao serviço com as credenciais e devolve só as contagens', async () => {
  const pedidos = [];
  const enviar = async (ajuste, id, arquivo) => {
    pedidos.push({ ajuste, id, arquivo });
    return { status: 200, corpo: { ...CONTAGENS, extra: 'não passa' } };
  };
  const financas = createFinancas({ config: () => AJUSTE, ler: async () => PROJECAO, enviar });
  const rotas = createFinancasRoutes({ financas, hasToken: createScreenTokenCheck('token-das-telas-1234'), destravada: () => true });
  assert.equal((await enviarPelaRota(rotas, { token: 'token-da-bancada-5678' })).status, 401);
  assert.equal((await enviarPelaRota(rotas, { method: 'GET', token: 'token-das-telas-1234' })).status, 405);
  assert.equal(pedidos.length, 0, 'recusado antes de ir ao serviço');
  const r = await enviarPelaRota(rotas, { token: 'token-das-telas-1234' });
  assert.deepEqual([r.status, r.corpo], [200, { success: true, data: CONTAGENS }]);
  assert.deepEqual(pedidos.map((p) => [p.ajuste, p.id]), [[AJUSTE, ID]]);
  assert.ok(pedidos[0].arquivo.equals(OFX), 'os bytes como vieram, sem virar texto');
  for (const segredo of [AJUSTE.token, AJUSTE.accessId, AJUSTE.accessSecret, AJUSTE.url]) assert.ok(!JSON.stringify(r.corpo).includes(segredo));
  // O id só passa se for um uuid: nada de caminho montado com outro texto.
  for (const caminho of ['/api/financas/contas-manuais/..%2Fproximos-30-dias/extrato', '/api/financas/contas-manuais/manual:x/extrato']) {
    assert.equal((await enviarPelaRota(rotas, { caminho, token: 'token-das-telas-1234' })).tratou, false);
  }
});

test('o envio: o limite é o do serviço (2 MB), na rota e na tela; maior não chega ao serviço', async () => {
  assert.equal(LIMITE_DO_EXTRATO, 2 * 1024 * 1024);
  assert.equal(LIMITE_NA_TELA, LIMITE_DO_EXTRATO);
  let chamadas = 0;
  const financas = createFinancas({ config: () => AJUSTE, ler: async () => PROJECAO, enviar: async () => { chamadas += 1; return { status: 200, corpo: CONTAGENS }; } });
  const rotas = createFinancasRoutes({ financas, hasToken: () => true, destravada: () => true });
  const r = await enviarPelaRota(rotas, { tamanho: LIMITE_DO_EXTRATO + 1 });
  assert.deepEqual([r.status, r.corpo.tipo], [413, 'grande']);
  const grande = await enviarPelaRota(rotas, { corpo: Buffer.alloc(LIMITE_DO_EXTRATO + 1), tamanho: 0 });
  assert.deepEqual([grande.status, grande.corpo.tipo], [413, 'grande'], 'sem Content-Length, conta os bytes');
  assert.equal(chamadas, 0);
});

test('o envio: a recusa do serviço vira o tipo que a tela sabe dizer, com a mensagem dele; fora do ar e credenciais viram 502', async () => {
  assert.equal(tipoDaRecusa(400, 'O arquivo é de outra conta: esta Conta manual já recebeu o extrato de uma conta diferente.'), 'outra-conta');
  assert.equal(tipoDaRecusa(400, 'O arquivo não é um OFX.'), 'invalido');
  assert.equal(tipoDaRecusa(400, 'O arquivo OFX está incompleto ou quebrado. Baixe o extrato de novo no banco.'), 'invalido');
  assert.equal(tipoDaRecusa(400, 'O arquivo OFX traz mais de uma conta; baixe o extrato de uma conta só.'), 'recusado');
  assert.deepEqual([404, 413, 415, 401, 403, 302, 500, 502].map((s) => tipoDaRecusa(s)),
    ['sem-conta', 'grande', 'recusado', 'credenciais', 'credenciais', 'credenciais', 'fora', 'fora']);
  const resposta = { status: 400, corpo: { statusCode: 400, message: 'O arquivo OFX traz mais de uma conta; baixe o extrato de uma conta só.' } };
  const financas = createFinancas({ config: () => AJUSTE, ler: async () => PROJECAO, enviar: async () => resposta });
  assert.deepEqual(await financas.importar(ID, OFX), { status: 400, tipo: 'recusado', erro: resposta.corpo.message });
  const fora = createFinancas({ config: () => AJUSTE, ler: async () => PROJECAO, enviar: async () => { throw new Error(`fetch ${AJUSTE.url}`); } });
  const f = await fora.importar(ID, OFX);
  assert.deepEqual([f.status, f.tipo], [502, 'fora']);
  assert.ok(!f.erro.includes(AJUSTE.url), 'o motivo não leva o endereço');
  const login = createFinancas({ config: () => AJUSTE, ler: async () => PROJECAO, enviar: async () => ({ status: 302, corpo: null }) });
  assert.deepEqual([(await login.importar(ID, OFX)).tipo], ['credenciais']);
  const torto = createFinancas({ config: () => AJUSTE, ler: async () => PROJECAO, enviar: async () => ({ status: 200, corpo: { ok: true } }) });
  assert.equal((await torto.importar(ID, OFX)).tipo, 'fora', '200 sem as contagens não é importado');
  const semConfig = createFinancas({ config: () => null, enviar: async () => assert.fail('sem config não vai à rede') });
  assert.equal((await semConfig.importar(ID, OFX)).tipo, 'nao-configurado');
});

test('o envio: importado, a próxima leitura vai ao serviço (o saldo novo), mesmo dentro do minuto e com uma leitura em curso', async () => {
  let vezes = 0;
  let soltar;
  const ler = async () => {
    vezes += 1;
    if (vezes === 2) await new Promise((r) => { soltar = r; });
    return { ...PROJECAO, today: `leitura-${vezes}` };
  };
  const financas = createFinancas({ config: () => AJUSTE, ler, enviar: async () => ({ status: 200, corpo: CONTAGENS }), agora: () => 0 });
  await financas.ler();
  assert.equal((await financas.ler()).projecao.today, 'leitura-1', 'dentro do minuto, do cache');
  await financas.importar(ID, OFX);
  const emCurso = financas.ler(); // a 2ª leitura, que fica presa
  await financas.importar(ID, OFX); // outro envio enquanto ela não volta
  assert.equal((await financas.ler()).projecao.today, 'leitura-3');
  soltar();
  await emCurso;
  assert.equal((await financas.ler()).projecao.today, 'leitura-3', 'a leitura de antes do envio não volta a ser a última');
});

test('o envio não escreve no log: nem o arquivo, nem as contagens', () => {
  const codigo = readFileSync(new URL('../src/financas.js', import.meta.url), 'utf8');
  assert.doesNotMatch(codigo, /console\.|registrar\(|onError\([^)]*(arquivo|contagens|corpo)/);
});

const MANUAL = { account: { ref: `manual:${ID}`, name: 'Nubank PJ', side: 'gflex', balance: 9250, balanceAt: '2026-12-12', passThrough: false }, events: [], lowest: 9250 };

test('a Conta manual tem o Enviar extrato; a do Open Finance não', () => {
  assert.equal(linhaDaConta(MANUAL, PROJECAO).extrato, ID);
  assert.equal(linhaDaConta(PROJECAO.accounts[0], PROJECAO).extrato, '');
  assert.equal(rotuloDoEnvio('Nubank PJ'), 'Enviar extrato do Nubank PJ');
  assert.equal(importando('extrato-dezembro.ofx'), 'Importando extrato-dezembro.ofx');
  assert.deepEqual([TEXTOS.enviarExtrato, TEXTOS.enviando, TEXTOS.dicaDoExtrato], ['Enviar extrato', 'Enviando…', 'o arquivo OFX que o banco exporta']);
  assert.match(TEXTOS.rodape, /Aqui só entra o extrato das contas da GFLEX, pelo Enviar extrato de cada conta\.$/);
});

test('os textos do envio (quadro Financas-Extrato): importado neutro com as contagens e o saldo; o resto começa por "Nada foi importado:"', () => {
  const conta = linhaDaConta(MANUAL, PROJECAO);
  assert.deepEqual(resultadoDoEnvio({ contagens: CONTAGENS }, conta), {
    erro: false, titulo: 'Extrato importado.', texto: `18${NBSP}Transações novas e 6 que já estavam aqui, de 01/12 a 12/12. O saldo agora é o de 12/12.`,
  });
  const antigo = { added: 31, repeated: 0, period: { start: '2026-11-01', end: '2026-11-30' }, balanceUpdated: false };
  assert.equal(resultadoDoEnvio({ contagens: antigo }, conta).texto,
    `31${NBSP}Transações novas e nenhuma repetida, de 01/11 a 30/11. O saldo continua o de 12/12, que é mais recente que o arquivo.`);
  assert.equal(resultadoDoEnvio({ contagens: { added: 1, repeated: 1, period: null, balanceUpdated: false } }, conta).texto,
    `1${NBSP}Transação nova e 1 que já estava aqui. O saldo continua o de 12/12.`);
  assert.equal(resultadoDoEnvio({ contagens: CONTAGENS, relido: false }, { ...conta, saldoEm: '2026-12-01' }).texto,
    `18${NBSP}Transações novas e 6 que já estavam aqui, de 01/12 a 12/12. O saldo agora é o do arquivo.`, 'a releitura falhou: a data da tela é a de antes');
  assert.equal(resultadoDoEnvio({ contagens: antigo, relido: false }, conta).texto,
    `31${NBSP}Transações novas e nenhuma repetida, de 01/11 a 30/11. O saldo continua o de 12/12, que é mais recente que o arquivo.`, 'saldo que não mudou: a data de antes vale');
  assert.equal(resultadoDoEnvio({ contagens: { added: 0, repeated: 0, period: null, balanceUpdated: false } }, { ...conta, saldoEm: null }).texto,
    'Nenhuma Transação nova e nenhuma repetida. O arquivo não trouxe o saldo: informe o de hoje ao agente.');

  const erro = (resultado) => {
    const r = resultadoDoEnvio(resultado, conta);
    assert.equal(r.erro, true);
    assert.match(r.titulo, /^Nada foi importado: /);
    return `${r.titulo} ${r.texto}`.trim();
  };
  assert.equal(erro({ tipo: 'outra-conta' }),
    'Nada foi importado: o arquivo é de outra conta. O Nubank PJ só aceita o extrato da conta que entrou na primeira importação. Baixe o OFX do Nubank PJ e envie de novo.');
  assert.equal(erro({ tipo: 'invalido' }),
    'Nada foi importado: o arquivo não é um OFX válido. Ele pode ser de outro formato (CSV, PDF) ou ter vindo quebrado. Baixe de novo no banco, no formato OFX, e envie.');
  assert.equal(erro({ tipo: 'fora' }), 'Nada foi importado: o serviço de Finanças não respondeu. O arquivo não chegou. Envie de novo daqui a alguns minutos.');
  assert.equal(erro({ tipo: 'grande' }), `Nada foi importado: o arquivo passa de 2${NBSP}MB. Baixe no banco um período menor e envie.`);
  assert.match(erro({ tipo: 'credenciais' }), /config\.json/);
  assert.match(erro({ tipo: 'sem-conta' }), /não conhece esta conta/);
  assert.equal(erro({ tipo: 'recusado', mensagem: 'O arquivo é de uma conta que já está ligada a outra Conta manual; importe-o nela. Nada foi importado.' }),
    'Nada foi importado: o serviço recusou o arquivo. O arquivo é de uma conta que já está ligada a outra Conta manual; importe-o nela.');
  assert.equal(erro({ tipo: 'recusado', mensagem: 'O arquivo OFX repete o identificador de uma Transação com dados diferentes; nada foi importado. Baixe o extrato de novo no banco.' }),
    'Nada foi importado: o serviço recusou o arquivo. O arquivo OFX repete o identificador de uma Transação com dados diferentes. Baixe o extrato de novo no banco.');
  assert.equal(erro({ mensagem: 'o Mac não respondeu. Confira a conexão e tente de novo' }), 'Nada foi importado: o Mac não respondeu. Confira a conexão e tente de novo.');
});

// ---------- Gastos do mês (#154) ----------

const CATEGORIA = '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d';
const REF_PLUGGY = 'pluggy:tx-exemplo-1';
const REF_OFX = `ofx:${ID}:FIT/123 45`;
/** Os Gastos de exemplo do quadro Web-Financas-Gastos (Casa, novembro). */
const RELATORIO = {
  side: 'casa', month: '2026-11',
  categories: [
    { categoryId: 'c-mercado', name: 'Mercado', total: 2140, average: 1980 },
    { categoryId: 'c-restaurante', name: 'Restaurante', total: 1310, average: 860 },
    { categoryId: 'c-saude', name: 'Saúde', total: 450, average: 610 },
    { categoryId: 'c-escola', name: 'Escola', total: 1880, average: 1880 },
  ],
  spouseTransfer: { total: 1000, average: 1000 },
  total: 6780, average: 6330,
  extraordinary: { total: 4500, transactions: [{ ref: REF_PLUGGY, date: '2026-11-18', description: 'Loja de Móveis Exemplo', amount: -4500, accountRef: 'sicredi', source: 'pluggy', extraordinary: true, pluggyCategory: null, suggestedMatch: 'LOJA DE MOVEIS' }] },
  openCount: 5,
};

function pedirPelaRota(rotas, { token = 'ok', caminho, method = 'GET', corpo } = {}) {
  const bytes = Buffer.from(corpo === undefined ? '' : typeof corpo === 'string' ? corpo : JSON.stringify(corpo));
  const req = Readable.from(bytes.length ? [bytes] : []);
  Object.assign(req, { method, headers: { authorization: token ? `Bearer ${token}` : '', 'content-length': String(bytes.length) } });
  const res = { status: 0, body: '', writeHead(s) { this.status = s; }, end(b) { this.body = b; } };
  return rotas.handle(req, res, new URL(`http://x${caminho}`))
    .then((tratou) => ({ tratou, status: res.status, corpo: res.body ? JSON.parse(res.body) : null }));
}

function servicoFalso(resposta = { status: 200, corpo: RELATORIO }) {
  const pedidos = [];
  const pedir = async (ajuste, metodo, caminho, corpo) => {
    pedidos.push({ ajuste, metodo, caminho, corpo });
    if (resposta instanceof Error) throw resposta;
    return typeof resposta === 'function' ? resposta(caminho) : resposta;
  };
  return { pedidos, financas: createFinancas({ config: () => AJUSTE, ler: async () => PROJECAO, pedir }) };
}

test('os Gastos: só o token das Telas, antes de ler o corpo; o lado, o mês, o id e o ref validados antes de ir ao serviço', async () => {
  const { pedidos, financas } = servicoFalso();
  const rotas = createFinancasRoutes({ financas, hasToken: createScreenTokenCheck('token-das-telas-1234'), destravada: () => true });
  const t = 'token-das-telas-1234';
  for (const caminho of ['/api/financas/gastos?lado=casa&mes=2026-11', '/api/financas/gastos/em-aberto?lado=casa&mes=2026-11', `/api/financas/gastos/categorias/${CATEGORIA}/transacoes?mes=2026-11`]) {
    assert.equal((await pedirPelaRota(rotas, { caminho, token: 'token-da-bancada-5678' })).status, 401);
    assert.equal((await pedirPelaRota(rotas, { caminho, token: '' })).status, 401);
    assert.equal((await pedirPelaRota(rotas, { caminho, token: t, method: 'POST' })).status, 405);
  }
  const correcao = `/api/financas/transacoes/${encodeURIComponent(REF_PLUGGY)}/correcao`;
  assert.equal((await pedirPelaRota(rotas, { caminho: correcao, method: 'PUT', corpo: { categoryId: CATEGORIA }, token: 'token-da-bancada-5678' })).status, 401);
  assert.equal((await pedirPelaRota(rotas, { caminho: correcao, token: t })).status, 405, 'a correção é só PUT');
  for (const caminho of [
    '/api/financas/gastos?lado=outro&mes=2026-11', '/api/financas/gastos?lado=casa&mes=2026-13', '/api/financas/gastos?lado=casa',
    '/api/financas/gastos/em-aberto?lado=casa&mes=26-11', `/api/financas/gastos/categorias/${CATEGORIA}/transacoes?mes=novembro`,
  ]) assert.equal((await pedirPelaRota(rotas, { caminho, token: t })).status, 400, caminho);
  for (const ref of ['manual:x', 'pluggy:../../proximos-30-dias', 'ofx:nao-e-uuid:1', '%E0%A4%A']) {
    const r = await pedirPelaRota(rotas, { caminho: `/api/financas/transacoes/${ref.startsWith('%') ? ref : encodeURIComponent(ref)}/correcao`, method: 'PUT', corpo: {}, token: t });
    assert.equal(r.status, 400, ref);
  }
  for (const corpo of ['não é json', '[1, 2]', 'null', JSON.stringify({ match: 'x'.repeat(5000) })]) {
    assert.equal((await pedirPelaRota(rotas, { caminho: correcao, method: 'PUT', corpo, token: t })).status, 400, corpo.slice(0, 20));
  }
  assert.equal((await pedirPelaRota(rotas, { caminho: '/api/financas/gastos/categorias/nao-e-uuid/transacoes?mes=2026-11', token: t })).tratou, false);
  assert.equal(pedidos.length, 0, 'nada recusado chegou ao serviço');
  assert.equal(isDisplayRoute('GET', '/api/financas/gastos'), false);
});

test('os Gastos: o painel repassa ao serviço (caminho, método e corpo) e devolve o que veio, sem segredo', async () => {
  const { pedidos, financas } = servicoFalso((caminho) => ({ status: 200, corpo: caminho.startsWith('/api/gastos?') ? RELATORIO : caminho.startsWith('/api/transacoes/') ? { ref: REF_OFX, correcao: null } : [] }));
  const rotas = createFinancasRoutes({ financas, hasToken: () => true, destravada: () => true });
  const gastos = await pedirPelaRota(rotas, { caminho: '/api/financas/gastos?lado=casa&mes=2026-11' });
  assert.deepEqual([gastos.status, gastos.corpo], [200, { success: true, data: RELATORIO }]);
  await pedirPelaRota(rotas, { caminho: '/api/financas/gastos/em-aberto?lado=gflex&mes=2026-12' });
  await pedirPelaRota(rotas, { caminho: `/api/financas/gastos/categorias/${CATEGORIA.toUpperCase()}/transacoes?mes=2026-11` });
  const corpo = { categoryId: CATEGORIA, createRule: { match: 'PADARIA MODELO', side: 'casa' } };
  const r = await pedirPelaRota(rotas, { caminho: `/api/financas/transacoes/${encodeURIComponent(REF_OFX)}/correcao`, method: 'PUT', corpo });
  assert.equal(r.status, 200);
  await pedirPelaRota(rotas, { caminho: `/api/financas/transacoes/${encodeURIComponent(REF_PLUGGY)}/extraordinario`, method: 'PUT', corpo: { extraordinary: true } });
  assert.deepEqual(pedidos.map((p) => [p.metodo, p.caminho, p.corpo]), [
    ['GET', '/api/gastos?side=casa&month=2026-11', undefined],
    ['GET', '/api/gastos/em-aberto?side=gflex&month=2026-12', undefined],
    ['GET', `/api/gastos/categorias/${CATEGORIA}/transacoes?month=2026-11`, undefined],
    ['PUT', `/api/transacoes/${encodeURIComponent(REF_OFX)}/correcao`, corpo],
    ['PUT', `/api/transacoes/${encodeURIComponent(REF_PLUGGY)}/extraordinario`, { extraordinary: true }],
  ]);
  assert.ok(pedidos.every((p) => p.ajuste === AJUSTE), 'com o token e o service token do Access');
  for (const segredo of [AJUSTE.token, AJUSTE.accessId, AJUSTE.accessSecret, AJUSTE.url]) assert.ok(!JSON.stringify(gastos.corpo).includes(segredo));
});

test('os Gastos: a recusa do serviço vem com a mensagem dele; fora do ar, credenciais e resposta torta viram 502; sem config, 409', async () => {
  const caminho = `/api/financas/transacoes/${encodeURIComponent(REF_PLUGGY)}/correcao`;
  const pedir = async (resposta) => {
    const { financas } = servicoFalso(resposta);
    return pedirPelaRota(createFinancasRoutes({ financas, hasToken: () => true, destravada: () => true }), { caminho, method: 'PUT', corpo: { nature: 'retirada' } });
  };
  const recusa = await pedir({ status: 400, corpo: { message: 'O trecho “X” não está na descrição desta Transação.' } });
  assert.deepEqual([recusa.status, recusa.corpo.tipo, recusa.corpo.error], [400, 'recusado', 'O trecho “X” não está na descrição desta Transação.']);
  assert.deepEqual([(await pedir({ status: 404, corpo: { message: 'Transação pluggy:x não existe' } })).corpo.tipo], ['recusado']);
  const login = await pedir({ status: 302, corpo: null });
  assert.deepEqual([login.status, login.corpo.tipo], [502, 'credenciais']);
  const fora = await pedir(new Error(`fetch ${AJUSTE.url} falhou`));
  assert.deepEqual([fora.status, fora.corpo.tipo], [502, 'fora']);
  assert.ok(!fora.corpo.error.includes(AJUSTE.url), 'o motivo não leva o endereço');
  assert.equal((await pedir({ status: 500, corpo: { message: 'erro interno' } })).corpo.tipo, 'fora');
  const { financas } = servicoFalso({ status: 200, corpo: { categories: 'não é lista' } });
  const torto = await pedirPelaRota(createFinancasRoutes({ financas, hasToken: () => true, destravada: () => true }), { caminho: '/api/financas/gastos?lado=casa&mes=2026-11' });
  assert.deepEqual([torto.status, torto.corpo.tipo], [502, 'fora']);
  const semConfig = createFinancas({ config: () => null, pedir: async () => assert.fail('sem config não vai à rede') });
  assert.equal((await semConfig.repassar('GET', '/api/gastos?side=casa&month=2026-11')).status, 409);
});

test('os Gastos não escrevem no log: nem valor, nem descrição, nem o corpo da correção', () => {
  const codigo = readFileSync(new URL('../src/financas.js', import.meta.url), 'utf8');
  assert.doesNotMatch(codigo, /console\.|logError|registrar\(/);
  const tela = readFileSync(new URL('../public/financas-gastos-view.js', import.meta.url), 'utf8');
  assert.doesNotMatch(tela, /console\./);
});

test('os textos dos Gastos (Web-Financas-Gastos): o mês, a média, a Diferença só com o sinal e o negrito de +25%', () => {
  assert.deepEqual([mudarMes('2026-01', -1), mudarMes('2026-12', 1), mudarMes('2026-11', -3)], ['2025-12', '2027-01', '2026-08']);
  assert.equal(mesDeHoje(PROJECAO), '2026-12');
  assert.deepEqual([nomeDoMes('2026-11'), colunaDoMes('2026-11'), rotuloDaMedia('2026-11'), rotuloDaMedia('2026-02')],
    ['novembro de 2026', 'Novembro', 'média de ago a out', 'média de nov a jan']);
  assert.deepEqual([rotuloDoMesAnterior('2026-11'), rotuloDoProximoMes('2026-11')], ['Mês anterior, outubro de 2026', 'Próximo mês, dezembro de 2026']);
  assert.deepEqual(diferenca(2140, 1980), { texto: '+8%', forte: false });
  assert.deepEqual(diferenca(1310, 860), { texto: '+52%', forte: true });
  assert.deepEqual(diferenca(1180, 940), { texto: '+26%', forte: true });
  assert.deepEqual(diferenca(450, 610), { texto: '−26%', forte: false }, 'a queda nunca é negrito');
  assert.deepEqual(diferenca(1880, 1880), { texto: 'igual', forte: false });
  assert.deepEqual(diferenca(300, 0), { texto: 'sem média', forte: false });
  const linhas = linhasDosGastos(RELATORIO);
  assert.deepEqual(linhas.map((l) => [l.nome, l.valor, l.valorDaMedia, l.diferenca.texto, l.abre]), [
    ['Mercado', '2.140,00', '1.980,00', '+8%', true],
    ['Escola', '1.880,00', '1.880,00', 'igual', true],
    ['Restaurante', '1.310,00', '860,00', '+52%', true],
    ['Repasse à esposa', '1.000,00', '1.000,00', 'igual', false],
    ['Saúde', '450,00', '610,00', '−26%', true],
  ]);
  assert.equal(linhasDosGastos({ ...RELATORIO, side: 'gflex', spouseTransfer: null }).some((l) => l.nome === 'Repasse à esposa'), false);
  assert.equal(mesSemGastos(RELATORIO), false);
  const vazio = { ...RELATORIO, categories: [{ categoryId: 'c', name: 'Mercado', total: 0, average: 900 }], spouseTransfer: { total: 0, average: 0 }, extraordinary: { total: 0, transactions: [] }, openCount: 0 };
  assert.equal(mesSemGastos(vazio), true);
  assert.equal(mesSemGastos({ ...vazio, openCount: 2 }), false, 'com Transação em aberto, o mês não está vazio');
  assert.deepEqual(semGastos('gflex', '2026-12'), {
    titulo: 'Nenhum Gasto da GFLEX em dezembro',
    texto: 'Ainda não chegou nenhuma Transação deste mês. Envie o extrato de dezembro de cada conta da GFLEX em Contas.',
    // O Enviar extrato fica em Contas: o vazio leva até lá.
    link: { href: '#/financas/contas', texto: 'Abrir Contas' },
  });
  assert.match(semGastos('casa', '2026-12').texto, /Open Finance/);
  assert.equal(semGastos('casa', '2026-12').link, null);
  assert.deepEqual(emAberto(5, 'casa'), {
    titulo: `5${NBSP}Transações em aberto`, ver: 'Ver as 5',
    rotuloVer: 'Ver as 5 Transações em aberto da Casa', rotuloEsconder: 'Esconder as Transações em aberto da Casa',
  });
  assert.deepEqual(emAberto(1, 'gflex'), {
    titulo: `1${NBSP}Transação em aberto`, ver: 'Ver',
    rotuloVer: 'Ver a Transação em aberto da GFLEX', rotuloEsconder: 'Esconder a Transação em aberto da GFLEX',
  });
  assert.equal(emAberto(1200, 'casa').titulo, `1.200${NBSP}Transações em aberto`, 'a contagem leva o ponto do milhar');
  assert.equal(erroDaLista('o serviço respondeu 502.'), 'Não consegui ler as Transações (o serviço respondeu 502). O painel tenta de novo a cada minuto.');
  for (const vazio of ['', undefined, ' . ']) {
    assert.equal(erroDaLista(vazio), 'Não consegui ler as Transações (o pedido falhou). O painel tenta de novo a cada minuto.', 'sem mensagem, nada de parêntese vazio');
  }
  assert.equal(TEXTOS_DOS_GASTOS.tudoClassificado, 'Tudo classificado: nenhuma Transação em aberto.');
  assert.equal(semExtraordinario('2026-11'), 'Nenhum Extraordinário em novembro.');
  const fora = gastosForaDoAr('2026-11', { tentouEm: new Date(2026, 10, 30, 14, 2).getTime(), erro: 'o serviço respondeu 502', comDados: false });
  assert.deepEqual(fora, {
    titulo: 'Não consegui ler os Gastos de novembro',
    texto: 'A última tentativa falhou às 14:02 (o serviço respondeu 502). O painel tenta de novo a cada minuto e mostra os Gastos quando o serviço responder.',
  });
});

test('as Transações e a janela de correção (Financas-Gastos-Estados): de onde veio, o que é, o pedido e o resultado', () => {
  const t = { ref: REF_PLUGGY, date: '2026-11-17', description: 'Hortifrúti Modelo', amount: -236.7, accountRef: 'sicredi', source: 'regra', extraordinary: false, suggestedMatch: 'HORTIFRUTI MODELO' };
  assert.deepEqual(linhaDaTransacao(t, PROJECAO), { ref: REF_PLUGGY, dia: '17/11', titulo: 'Hortifrúti Modelo', conta: 'Sicredi', nota: 'Sicredi · pela sua Regra', valor: '−236,70' });
  assert.equal(linhaDaTransacao({ ...t, source: 'pluggy', accountRef: 'desconhecida', description: '' }, PROJECAO).nota, '', 'a Pluggy é o comum: não vira nota');
  assert.equal(linhaDaTransacao({ ...t, description: ' ' }, PROJECAO).titulo, 'Transação sem descrição');
  assert.equal(classificacaoDeHoje({ categoria: 'Mercado', source: 'pluggy' }), 'Hoje: Mercado, pela categoria da Pluggy.');
  assert.equal(classificacaoDeHoje({ categoria: 'Mercado', source: 'correcao' }), 'Hoje: Mercado, pela sua correção.');
  assert.equal(classificacaoDeHoje({ emAberto: true }), 'Hoje: em aberto, fora dos totais.');
  assert.equal(classificacaoDeHoje({ extraordinario: true }), 'Hoje: no Extraordinário, fora do total e da média.');
  assert.deepEqual(naturezasDoLado('casa').map((n) => n.rotulo), ['Gasto', 'Movimentação interna', 'Retirada', 'Repasse à esposa']);
  assert.equal(naturezasDoLado('gflex').some((n) => n.valor === 'repasse_esposa'), false, 'o Repasse à esposa é só da Casa');
  assert.deepEqual([rotuloDaCategoria('casa'), ajudaDoTrecho('gflex')], ['Categoria da Casa', 'Vale para a GFLEX, nas Transações antigas e nas novas.']);
  assert.deepEqual([TEXTOS_DOS_GASTOS.janelaCorrigir, TEXTOS_DOS_GASTOS.cancelar, TEXTOS_DOS_GASTOS.salvar, TEXTOS_DOS_GASTOS.salvarComRegra],
    ['Corrigir Transação', 'Cancelar', 'Salvar correção', 'Salvar e criar Regra']);

  const inicial = { natureza: 'gasto', categoriaId: 'c-mercado', extraordinario: false };
  const base = { inicial, natureza: 'gasto', categoriaId: 'c-mercado', extraordinario: false, regra: false, trecho: 'PADARIA MODELO', lado: 'casa' };
  assert.deepEqual(pedidoDaCorrecao(base), { nada: true }, 'nada mudou: não vai ao serviço');
  assert.deepEqual(pedidoDaCorrecao({ ...base, categoriaId: 'c-restaurante' }), { correcao: { categoryId: 'c-restaurante' }, extraordinario: null });
  assert.deepEqual(pedidoDaCorrecao({ ...base, natureza: 'retirada' }), { correcao: { nature: 'retirada' }, extraordinario: null });
  assert.deepEqual(pedidoDaCorrecao({ ...base, extraordinario: true }), { correcao: null, extraordinario: true }, 'só a marca: a correção não vai');
  assert.deepEqual(pedidoDaCorrecao({ ...base, categoriaId: 'c-restaurante', regra: true, trecho: '  PADARIA MODELO ' }),
    { correcao: { categoryId: 'c-restaurante', createRule: { match: 'PADARIA MODELO', side: 'casa' } }, extraordinario: null });
  assert.equal(pedidoDaCorrecao({ ...base, categoriaId: null }).campo, 'categoria');
  assert.equal(pedidoDaCorrecao({ ...base, regra: true, trecho: ' ' }).campo, 'trecho');
  assert.equal(pedidoDaCorrecao({ ...base, inicial: { natureza: null, categoriaId: null, extraordinario: false }, natureza: null, regra: true }).campo, 'natureza');
  assert.deepEqual(pedidoDaCorrecao({ ...base, inicial: { natureza: null, categoriaId: null, extraordinario: false } }), { correcao: { categoryId: 'c-mercado' }, extraordinario: null },
    'em aberto: classificar é corrigir');
  assert.equal(pedidoDaCorrecao({ ...base, inicial: { natureza: null, categoriaId: null, extraordinario: false, emAberto: true }, natureza: null }).campo, 'natureza',
    'classificar sem escolher: pede a escolha, não fecha calado');

  const transacao = { titulo: 'Padaria Modelo', dia: '21/11' };
  const categorias = [{ id: 'c-restaurante', nome: 'Restaurante' }];
  const comRegra = pedidoDaCorrecao({ ...base, categoriaId: 'c-restaurante', regra: true });
  assert.equal(destinoDaCorrecao(comRegra.correcao, categorias, 'casa'), 'Restaurante');
  assert.equal(destinoDaCorrecao({ nature: 'movimentacao_interna' }, categorias, 'casa'), 'Movimentação interna');
  assert.deepEqual(resultadoDaCorrecao({ pedido: comRegra, destino: 'Restaurante', transacao, lado: 'casa' }), {
    erro: false, titulo: 'Correção salva.',
    texto: 'A Regra “PADARIA MODELO” passa para Restaurante as Transações da Casa com esse trecho, as antigas e as novas.',
  });
  assert.equal(resultadoDaCorrecao({ pedido: { correcao: { nature: 'retirada' }, extraordinario: true }, destino: 'Retirada', transacao, lado: 'gflex' }).texto,
    'Padaria Modelo, de 21/11, agora é Retirada. Ela foi para o Extraordinário, fora do total e da média.');
  assert.equal(resultadoDaCorrecao({ pedido: { correcao: null, extraordinario: false }, destino: '', transacao, lado: 'casa' }).texto, 'Padaria Modelo voltou para os Gastos do mês.');
  const parcial = resultadoDaCorrecao({ pedido: { correcao: { nature: 'retirada' }, extraordinario: true }, destino: 'Retirada', transacao, lado: 'casa', falhaDaMarca: 'o serviço de Finanças não respondeu.' });
  assert.deepEqual([parcial.erro, parcial.titulo], [true, 'A correção foi salva, mas o Extraordinário não.']);
  assert.match(parcial.texto, /agora é Retirada\. o serviço de Finanças não respondeu\. Abra o Corrigir de novo para marcar\.$/);

  assert.deepEqual(erroDaCorrecao({ tipo: 'fora' }), {
    titulo: 'Nada foi salvo: o serviço de Finanças não respondeu.',
    texto: 'A janela continua aberta com o que você escolheu. Tente salvar de novo daqui a alguns minutos.',
  });
  assert.deepEqual(erroDaCorrecao({ tipo: 'recusado', mensagem: 'O trecho “X” não está na descrição desta Transação.' }),
    { titulo: 'Nada foi salvo.', texto: 'O trecho “X” não está na descrição desta Transação.' });
  assert.match(erroDaCorrecao({ tipo: 'credenciais' }).texto, /config\.json/);
  assert.equal(erroDaCorrecao({ mensagem: 'o Mac não respondeu. Confira a conexão e tente de novo' }).titulo, 'Nada foi salvo: o Mac não respondeu. Confira a conexão e tente de novo.');
});

test('as Categorias e a prévia da Regra: só o token das Telas; lado e corpo validados; a prévia é POST (o trecho fora da URL)', async () => {
  const { pedidos, financas } = servicoFalso((caminho) => ({
    status: 200,
    corpo: caminho === '/api/regras/previa' ? { matches: 9, decides: 7 } : [{ id: CATEGORIA, side: 'casa', name: 'Mercado', pluggyCategories: ['Groceries'] }],
  }));
  const rotas = createFinancasRoutes({ financas, hasToken: createScreenTokenCheck('token-das-telas-1234'), destravada: () => true });
  const t = 'token-das-telas-1234';
  const previa = { match: 'PADARIA MODELO', side: 'casa', categoryId: CATEGORIA };
  assert.equal((await pedirPelaRota(rotas, { caminho: '/api/financas/categorias?lado=casa', token: 'token-da-bancada-5678' })).status, 401);
  assert.equal((await pedirPelaRota(rotas, { caminho: '/api/financas/regras/previa', method: 'POST', corpo: previa, token: '' })).status, 401);
  assert.equal((await pedirPelaRota(rotas, { caminho: '/api/financas/categorias?lado=outro', token: t })).status, 400);
  assert.equal((await pedirPelaRota(rotas, { caminho: '/api/financas/categorias?lado=casa', method: 'POST', token: t })).status, 405);
  assert.equal((await pedirPelaRota(rotas, { caminho: '/api/financas/regras/previa', token: t })).status, 405, 'a prévia não é GET: o trecho iria na URL');
  for (const corpo of ['não é json', '[1]', JSON.stringify({ match: 'x'.repeat(5000) })]) {
    assert.equal((await pedirPelaRota(rotas, { caminho: '/api/financas/regras/previa', method: 'POST', corpo, token: t })).status, 400);
  }
  assert.equal(pedidos.length, 0, 'nada recusado chegou ao serviço');
  const categorias = await pedirPelaRota(rotas, { caminho: '/api/financas/categorias?lado=gflex', token: t });
  assert.equal(categorias.status, 200);
  const r = await pedirPelaRota(rotas, { caminho: '/api/financas/regras/previa', method: 'POST', corpo: previa, token: t });
  assert.deepEqual([r.status, r.corpo.data], [200, { matches: 9, decides: 7 }]);
  assert.deepEqual(pedidos.map((p) => [p.metodo, p.caminho, p.corpo]), [
    ['GET', '/api/categorias?side=gflex', undefined],
    ['POST', '/api/regras/previa', previa],
  ]);
  const { financas: torta } = servicoFalso({ status: 200, corpo: { matches: 'nove' } });
  const ruim = await pedirPelaRota(createFinancasRoutes({ financas: torta, hasToken: () => true, destravada: () => true }), { caminho: '/api/financas/regras/previa', method: 'POST', corpo: previa });
  assert.deepEqual([ruim.status, ruim.corpo.tipo], [502, 'fora']);
  const { financas: semDecisao } = servicoFalso({ status: 400, corpo: { message: 'Diga a Categoria ou a natureza da Regra' } });
  const recusa = await pedirPelaRota(createFinancasRoutes({ financas: semDecisao, hasToken: () => true, destravada: () => true }), { caminho: '/api/financas/regras/previa', method: 'POST', corpo: { match: 'X' } });
  assert.deepEqual([recusa.status, recusa.corpo.error], [400, 'Diga a Categoria ou a natureza da Regra']);
});

test('os textos dos dados novos: Fora dos Gastos, o "Hoje casa com N" e as Transações que a Regra passou', () => {
  assert.equal(foraDosGastos('casa', { internalMovements: 6, withdrawals: 2 }),
    `Fora dos Gastos: 6${NBSP}Movimentações internas (fatura, aplicação, PIX entre as suas contas) e 2${NBSP}Retiradas.`);
  assert.equal(foraDosGastos('gflex', { internalMovements: 1, withdrawals: 2 }), `Fora dos Gastos: 1${NBSP}Movimentação interna e 2${NBSP}Retiradas.`);
  assert.equal(foraDosGastos('gflex', { internalMovements: 0, withdrawals: 1 }), `Fora dos Gastos: 1${NBSP}Retirada.`);
  assert.equal(foraDosGastos('casa', { internalMovements: 0, withdrawals: 0 }), '');
  assert.equal(foraDosGastos('casa', undefined), '', 'serviço antigo, sem o campo: nada');
  assert.equal(alcanceDaRegra({ matches: 9, decides: 9 }), 'Hoje casa com 9.');
  assert.equal(alcanceDaRegra({ matches: 0, decides: 0 }), 'Hoje não casa com nenhuma Transação: confira o trecho.');
  assert.equal(alcanceDaRegra({ matches: 9, decides: 7 }), 'Hoje casa com 9; 7 passam a seguir esta Regra.');
  assert.equal(alcanceDaRegra({ matches: 2, decides: 1 }), 'Hoje casa com 2; 1 passa a seguir esta Regra.');
  const pedido = { correcao: { categoryId: 'c-restaurante', createRule: { match: 'PADARIA MODELO', side: 'casa' } }, extraordinario: null };
  const transacao = { titulo: 'Padaria Modelo', dia: '21/11' };
  assert.equal(resultadoDaCorrecao({ pedido, destino: 'Restaurante', transacao, lado: 'casa', decididas: 9 }).texto,
    `A Regra “PADARIA MODELO” passou 9${NBSP}Transações para Restaurante e vale também para as novas da Casa.`);
  assert.equal(resultadoDaCorrecao({ pedido, destino: 'Restaurante', transacao, lado: 'casa', decididas: 1 }).texto,
    `A Regra “PADARIA MODELO” passou 1${NBSP}Transação para Restaurante e vale também para as novas da Casa.`);
});

test('Gastos: duas leituras certas e iguais deixam o retrato igual; só o erro leva a hora', () => {
  const relatorio = { ...RELATORIO };
  const primeira = leituraDoLado(null, '2026-11', { relatorio, agora: 1000 });
  const segunda = leituraDoLado(primeira, '2026-11', { relatorio: { ...RELATORIO }, agora: 61_000 });
  assert.equal(JSON.stringify(segunda), JSON.stringify(primeira), 'a leitura do minuto seguinte não repinta a visão');
  const falhou = leituraDoLado(segunda, '2026-11', { erro: 'o serviço respondeu 502', agora: 121_000 });
  assert.deepEqual(falhou, { mes: '2026-11', relatorio, erro: 'o serviço respondeu 502', tentouEm: 121_000 }, 'o erro guarda o que se lia antes e a hora');
  assert.equal(leituraDoLado(segunda, '2026-12', { erro: 'x', agora: 1 }).relatorio, null, 'o erro de outro mês não mostra o relatório deste');
});
