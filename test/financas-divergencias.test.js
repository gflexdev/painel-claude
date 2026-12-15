// test/financas-divergencias.test.js
// A área Divergências de Finanças (gflexdev/financas#44): o repasse de GET /api/financas/divergencias e de
// PUT /api/financas/divergencias/<chave>/conferida ao serviço, e os textos da área (public/financas-divergencias.js),
// como funções puras. Valores, contas e nomes de exemplo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Readable } from 'node:stream';
import { createFinancas, createFinancasRoutes } from '../src/financas.js';
import { createScreenTokenCheck } from '../src/tokens.js';
import { areasDoCelular } from '../public/financas-resumo.js';
import {
  confirmacaoDaConferida, contagemDaAba, destinoDaDivergencia, gruposDasDivergencias, itemDaDivergencia, VAZIO_DAS_DIVERGENCIAS,
} from '../public/financas-divergencias.js';

const NBSP = ' ';
const AJUSTE = { url: 'https://financas.exemplo.test', token: 'segredo-do-servico-123', accessId: 'id-do-access', accessSecret: 'segredo-do-access-456' };

const divergencia = (extra) => ({
  key: 'debito_nao_previsto:pluggy:t1', type: 'nao_bate', kind: 'debito_nao_previsto', side: 'casa', date: '2026-12-10', deadline: null,
  text: 'Débito automático no Banco Exemplo que nenhuma Conta fixa ou Financiamento prevê.',
  action: 'Se ele se repete, cadastre a Conta fixa pelo agente, com o trecho do débito; senão, dê por conferida.',
  goTo: { area: 'extrato', filter: { accountRef: 'pluggy:conta', from: '2026-12-10', to: '2026-12-10' } },
  detail: { ref: 'pluggy:t1', description: 'DEB AUT EXEMPLO', amount: 50 },
  ...extra,
});
const CONEXAO = divergencia({
  key: 'conexao_vencendo:item:2026-12-29', type: 'falta_dado', kind: 'conexao_vencendo', date: '2026-12-29', deadline: '2026-12-29',
  text: 'A Conexão do Banco Exemplo vence em 29/12.', action: 'Renove o consentimento no app do banco, pelo Meu Pluggy.',
  goTo: { area: 'contas', filter: { conexao: 'item' } }, detail: {},
});
const EM_ABERTO = divergencia({
  key: 'em_aberto:gflex', type: 'falta_classificar', kind: 'em_aberto', side: 'gflex', date: '2026-11-02',
  text: '3 Transações em aberto na GFLEX.', action: 'Classifique no Extrato.',
  goTo: { area: 'extrato', filter: { side: 'gflex', open: true } }, detail: { count: 3 },
});
const FILA = { divergencias: [divergencia(), CONEXAO, EM_ABERTO] };

function pedirPelaRota(rotas, { token = 'ok', caminho = '/api/financas/divergencias', method = 'GET', corpo } = {}) {
  const bytes = Buffer.from(corpo === undefined ? '' : typeof corpo === 'string' ? corpo : JSON.stringify(corpo));
  const req = Readable.from(bytes.length ? [bytes] : []);
  Object.assign(req, { method, headers: { authorization: token ? `Bearer ${token}` : '', 'content-length': String(bytes.length) } });
  const res = { status: 0, body: '', writeHead(s) { this.status = s; }, end(b) { this.body = b; } };
  return rotas.handle(req, res, new URL(`http://x${caminho}`))
    .then((tratou) => ({ tratou, status: res.status, corpo: res.body ? JSON.parse(res.body) : null }));
}

function servicoFalso(resposta = (caminho) => ({ status: 200, corpo: caminho === '/api/divergencias' ? FILA : { key: 'x', conferida: true } })) {
  const pedidos = [];
  const pedir = async (ajuste, metodo, caminho, corpo) => {
    pedidos.push({ ajuste, metodo, caminho, corpo });
    if (resposta instanceof Error) throw resposta;
    return typeof resposta === 'function' ? resposta(caminho) : resposta;
  };
  return { pedidos, financas: createFinancas({ config: () => AJUSTE, ler: async () => assert.fail('a área não lê a Projeção'), pedir }) };
}

const conferida = (chave) => `/api/financas/divergencias/${encodeURIComponent(chave)}/conferida`;

test('as rotas das Divergências: só o token das Telas e destravada; a lista só GET, a conferida só PUT; nada recusado chega ao serviço', async () => {
  const { pedidos, financas } = servicoFalso();
  const t = 'token-das-telas-1234';
  const rotas = createFinancasRoutes({ financas, hasToken: createScreenTokenCheck(t), destravada: () => true });
  for (const [caminho, method] of [['/api/financas/divergencias', 'GET'], [conferida(CONEXAO.key), 'PUT']]) {
    assert.equal((await pedirPelaRota(rotas, { caminho, method, corpo: {}, token: 'token-da-bancada-5678' })).status, 401);
    assert.equal((await pedirPelaRota(rotas, { caminho, method, corpo: {}, token: '' })).status, 401);
  }
  assert.equal((await pedirPelaRota(rotas, { token: t, method: 'POST' })).status, 405);
  assert.equal((await pedirPelaRota(rotas, { token: t, caminho: conferida(CONEXAO.key) })).status, 405, 'a conferida é só PUT');
  const travada = createFinancasRoutes({ financas, hasToken: () => true, destravada: () => false });
  const r = await pedirPelaRota(travada, { caminho: conferida(CONEXAO.key), method: 'PUT', corpo: {} });
  assert.deepEqual([r.status, r.corpo.tipo], [403, 'travada']);
  // A chave e a nota conferidas antes de ir ao serviço: a chave como o serviço aceita (de 1 a 300 letras).
  for (const chave of [`conexao_vencendo:${'x'.repeat(284)}`, '%E0%A4%A']) {
    const caminho = chave.startsWith('%') ? `/api/financas/divergencias/${chave}/conferida` : conferida(chave);
    assert.equal((await pedirPelaRota(rotas, { token: t, caminho, method: 'PUT', corpo: {} })).status, 400, chave);
  }
  for (const corpo of ['não é json', '[1]', { note: 5 }, { note: '  ' }, { note: 'x'.repeat(201) }, { note: 'ok', outro: 1 }]) {
    assert.equal((await pedirPelaRota(rotas, { token: t, caminho: conferida(CONEXAO.key), method: 'PUT', corpo })).status, 400, JSON.stringify(corpo));
  }
  assert.equal(pedidos.length, 0);
});

test('as rotas das Divergências: repassam ao serviço com as credenciais e devolvem o que veio, sem segredo', async () => {
  const { pedidos, financas } = servicoFalso();
  const rotas = createFinancasRoutes({ financas, hasToken: () => true, destravada: () => true });
  const lista = await pedirPelaRota(rotas);
  assert.deepEqual([lista.status, lista.corpo], [200, { success: true, data: FILA }]);
  await pedirPelaRota(rotas, { caminho: conferida(divergencia().key), method: 'PUT', corpo: { note: 'Seguro de exemplo, conferido' } });
  await pedirPelaRota(rotas, { caminho: conferida(CONEXAO.key), method: 'PUT', corpo: {} });
  // A chave que o serviço gera de um ref OFX traz o fitid livre (barra, espaço): codificada nos dois lados.
  const OFX = 'debito_nao_previsto:ofx:0b8f3c1e-2222-4a2b-9c3d-000000000002:FIT/2026 12#1?x';
  assert.equal((await pedirPelaRota(rotas, { caminho: conferida(OFX), method: 'PUT', corpo: {} })).status, 200);
  assert.deepEqual(pedidos.map((p) => [p.metodo, p.caminho, p.corpo]), [
    ['GET', '/api/divergencias', undefined],
    ['PUT', `/api/divergencias/${encodeURIComponent('debito_nao_previsto:pluggy:t1')}/conferida`, { note: 'Seguro de exemplo, conferido' }],
    ['PUT', `/api/divergencias/${encodeURIComponent('conexao_vencendo:item:2026-12-29')}/conferida`, {}],
    ['PUT', `/api/divergencias/${encodeURIComponent(OFX)}/conferida`, {}],
  ]);
  assert.ok(pedidos.every((p) => p.ajuste === AJUSTE));
  for (const segredo of Object.values(AJUSTE)) assert.ok(!JSON.stringify(lista.corpo).includes(segredo));
});

test('as rotas das Divergências: a recusa do serviço com a mensagem dele; fora do ar, credenciais e resposta torta viram 502; sem config, 409', async () => {
  const pedir = async (resposta, opcoes = { caminho: conferida(CONEXAO.key), method: 'PUT', corpo: {} }) => {
    const { financas } = servicoFalso(resposta);
    return pedirPelaRota(createFinancasRoutes({ financas, hasToken: () => true, destravada: () => true }), opcoes);
  };
  const sumiu = await pedir({ status: 404, corpo: { message: 'Divergência não encontrada: use a chave (key) da lista de Divergências.' } });
  assert.deepEqual([sumiu.status, sumiu.corpo.tipo, sumiu.corpo.error], [404, 'recusado', 'Divergência não encontrada: use a chave (key) da lista de Divergências.']);
  assert.equal((await pedir({ status: 302, corpo: null })).corpo.tipo, 'credenciais');
  const fora = await pedir(new Error(`fetch ${AJUSTE.url} falhou`));
  assert.deepEqual([fora.status, fora.corpo.tipo], [502, 'fora']);
  assert.ok(!fora.corpo.error.includes(AJUSTE.url));
  assert.equal((await pedir({ status: 200, corpo: { key: 'x' } })).status, 502, 'a conferida sem conferida: true');
  for (const torto of [[], { divergencias: 'x' }, null]) assert.equal((await pedir({ status: 200, corpo: torto }, {})).status, 502, JSON.stringify(torto));
  const semConfig = createFinancas({ config: () => null, pedir: async () => assert.fail('sem config não vai à rede') });
  assert.equal((await pedirPelaRota(createFinancasRoutes({ financas: semConfig, hasToken: () => true, destravada: () => true }))).status, 409);
});

test('a área não escreve no log', () => {
  for (const arquivo of ['../public/financas-divergencias-view.js', '../public/financas-divergencias.js']) {
    assert.doesNotMatch(readFileSync(new URL(arquivo, import.meta.url), 'utf8'), /console\./);
  }
});

test('o ir até lá: o Extrato com o filtro no endereço; Contas, Compromissos e Cartões no item', () => {
  assert.deepEqual(destinoDaDivergencia(divergencia().goTo), {
    href: '#/financas/extrato?conta=pluggy%3Aconta&de=2026-12-10&ate=2026-12-10', texto: 'Ver no Extrato',
  });
  assert.equal(destinoDaDivergencia(EM_ABERTO.goTo).href, '#/financas/extrato?lado=gflex&aberto=1');
  assert.equal(destinoDaDivergencia({ area: 'extrato', filter: { side: 'casa', from: '2026-11-28', to: '2026-12-13' } }).href, '#/financas/extrato?lado=casa&de=2026-11-28&ate=2026-12-13');
  assert.deepEqual(destinoDaDivergencia(CONEXAO.goTo), { href: '#/financas/contas?conexao=item', texto: 'Abrir Contas' });
  assert.equal(destinoDaDivergencia({ area: 'contas', filter: { conta: 'manual:m1' } }).href, '#/financas/contas?conta=manual%3Am1');
  assert.deepEqual(destinoDaDivergencia({ area: 'compromissos', filter: { contaFixa: 'f1' } }), { href: '#/financas/compromissos?contaFixa=f1', texto: 'Abrir Compromissos' });
  assert.equal(destinoDaDivergencia({ area: 'compromissos', filter: { financiamento: 'l1' } }).href, '#/financas/compromissos?financiamento=l1');
  assert.deepEqual(destinoDaDivergencia({ area: 'cartoes', filter: { cartao: 'manual:c1' } }), { href: '#/financas/cartoes?cartao=manual%3Ac1', texto: 'Abrir Cartões' });
  assert.equal(destinoDaDivergencia({ area: 'outra', filter: {} }), null);
  assert.equal(destinoDaDivergencia(undefined), null);
});

test('cada item: o que não bate, os valores, a descrição, o que fazer, o lado com o dia ou o prazo, e se dá por conferida', () => {
  const debito = itemDaDivergencia(divergencia());
  assert.deepEqual(debito, {
    chave: 'debito_nao_previsto:pluggy:t1', naoBate: true, conferivel: true,
    titulo: 'Débito automático no Banco Exemplo que nenhuma Conta fixa ou Financiamento prevê.',
    descricao: 'DEB AUT EXEMPLO', valores: `R$${NBSP}50,00`,
    acao: 'Se ele se repete, cadastre a Conta fixa pelo agente, com o trecho do débito; senão, dê por conferida.',
    quando: 'Casa, 10/12', destino: { href: '#/financas/extrato?conta=pluggy%3Aconta&de=2026-12-10&ate=2026-12-10', texto: 'Ver no Extrato' },
  });
  const acima = itemDaDivergencia(divergencia({ detail: { ref: 'r', description: 'LUZ EXEMPLO', amount: 220, expected: 200 } }));
  assert.equal(acima.valores, `R$${NBSP}220,00, o esperado é R$${NBSP}200,00`);
  assert.equal(itemDaDivergencia(divergencia({ detail: { expected: 900 } })).valores, `o esperado é R$${NBSP}900,00`);
  const conexao = itemDaDivergencia(CONEXAO);
  assert.deepEqual([conexao.naoBate, conexao.valores, conexao.descricao, conexao.quando], [false, '', '', 'Casa, até 29/12']);
  const aberto = itemDaDivergencia(EM_ABERTO);
  assert.deepEqual([aberto.conferivel, aberto.quando, aberto.valores], [false, 'GFLEX, desde 02/11/2026', '']);
});

test('os grupos: não bate, falta dado e falta classificar, só os que têm item, na ordem do serviço', () => {
  const grupos = gruposDasDivergencias([EM_ABERTO, CONEXAO, divergencia(), divergencia({ key: 'b' })]);
  assert.deepEqual(grupos.map((g) => [g.tipo, g.titulo, g.itens.map((i) => i.chave)]), [
    ['nao_bate', 'Não bate', ['debito_nao_previsto:pluggy:t1', 'b']],
    ['falta_dado', 'Falta dado', ['conexao_vencendo:item:2026-12-29']],
    ['falta_classificar', 'Falta classificar', ['em_aberto:gflex']],
  ]);
  assert.deepEqual(gruposDasDivergencias([]), []);
  assert.match(VAZIO_DAS_DIVERGENCIAS.titulo, /Nada para conferir/);
});

test('a contagem da aba: sem o falta classificar, com ⚠ quando alguma não bate', () => {
  assert.deepEqual(contagemDaAba(FILA.divergencias), { n: 2, alerta: true, nota: `2${NBSP}abertas, 1${NBSP}não bate`, rotulo: `Divergências, 2${NBSP}abertas, 1${NBSP}não bate` });
  assert.deepEqual(contagemDaAba([CONEXAO, EM_ABERTO]), { n: 1, alerta: false, nota: `1${NBSP}aberta`, rotulo: `Divergências, 1${NBSP}aberta` });
  assert.deepEqual(contagemDaAba([EM_ABERTO]), { n: 0, alerta: false, nota: '', rotulo: 'Divergências' });
  assert.deepEqual(contagemDaAba(null), { n: 0, alerta: false, nota: '', rotulo: 'Divergências' });
});

test('no celular, a linha da área Divergências leva a contagem', () => {
  const p = { today: '2026-12-14', until: '2027-01-13', accounts: [], avisos: [] };
  assert.equal(areasDoCelular(p, FILA.divergencias).find((a) => a.id === 'divergencias').nota, `2${NBSP}abertas, 1${NBSP}não bate`);
  assert.equal(areasDoCelular(p).find((a) => a.id === 'divergencias').nota, '');
});

test('a confirmação do dar por conferida: a pergunta, o que acontece e a nota opcional', () => {
  const c = confirmacaoDaConferida(itemDaDivergencia(CONEXAO));
  assert.equal(c.titulo, 'Dar esta Divergência por conferida?');
  assert.equal(c.texto, 'A Conexão do Banco Exemplo vence em 29/12. Ela sai da fila e não volta enquanto for a mesma coisa.');
  assert.deepEqual([c.manter, c.botao], ['Manter', 'Dar por conferida']);
  assert.match(c.nota.rotulo, /Nota/);
});
