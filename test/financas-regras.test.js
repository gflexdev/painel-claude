// test/financas-regras.test.js
// As Regras pela tela (gflexdev/financas#43): o repasse de GET /api/financas/regras, PUT e DELETE
// /api/financas/regras/<id> (src/financas.js) com o transporte falso, e o modelo puro da lista (public/financas-regras.js).
// Trechos, nomes e contagens de exemplo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Readable } from 'node:stream';
import { createFinancas, createFinancasRoutes } from '../src/financas.js';
import { createScreenTokenCheck } from '../src/tokens.js';
import { confirmacaoDeApagar, erroAoSalvarRegra, linhaDaRegra, pedidoDaEdicao, rotuloDasRegras } from '../public/financas-regras.js';

const NBSP = '\u00a0';
const AJUSTE = { url: 'https://financas.exemplo.test', token: 'segredo-do-servico-123', accessId: 'id-do-access', accessSecret: 'segredo-do-access-456' };
const ID = '0b8f3c1e-3333-4a2b-9c3d-000000000003';
const CATEGORIA = '0b8f3c1e-1111-4a2b-9c3d-000000000001';
const TOKEN = 'token-das-telas-1234';

const regra = (extra = {}) => ({
  id: ID, match: 'PADARIA EXEMPLO', side: null, accountRef: null, sign: null, categoryId: CATEGORIA, categorySide: 'casa',
  nature: null, createdAt: '2026-12-01T10:00:00.000000Z', decides: 3, ...extra,
});

function pedirPelaRota(rotas, { token = TOKEN, caminho = '/api/financas/regras', method = 'GET', corpo } = {}) {
  const bytes = Buffer.from(corpo === undefined ? '' : typeof corpo === 'string' ? corpo : JSON.stringify(corpo));
  const req = Readable.from(bytes.length ? [bytes] : []);
  Object.assign(req, { method, headers: { authorization: token ? `Bearer ${token}` : '', 'content-length': String(bytes.length) } });
  const res = { status: 0, body: '', writeHead(s) { this.status = s; }, end(b) { this.body = b; } };
  return rotas.handle(req, res, new URL(`http://x${caminho}`)).then((tratou) => ({ tratou, status: res.status, corpo: res.body ? JSON.parse(res.body) : null }));
}

function servicoFalso(resposta) {
  const pedidos = [];
  const pedir = async (ajuste, metodo, caminho, corpo) => {
    pedidos.push({ ajuste, metodo, caminho, corpo });
    if (resposta instanceof Error) throw resposta;
    return resposta ?? (metodo === 'GET' ? { status: 200, corpo: [regra()] } : metodo === 'PUT' ? { status: 200, corpo: regra() } : { status: 200, corpo: { id: ID, apagada: true } });
  };
  const financas = createFinancas({ config: () => AJUSTE, ler: async () => ({}), pedir });
  return { pedidos, rotas: createFinancasRoutes({ financas, hasToken: createScreenTokenCheck(TOKEN), destravada: () => true }) };
}

test('o repasse das Regras: só o token das Telas, só os métodos de cada rota, e o pedido conferido antes de ir ao serviço', async () => {
  const { pedidos, rotas } = servicoFalso();
  const daRegra = `/api/financas/regras/${ID}`;
  for (const [method, caminho] of [['GET', '/api/financas/regras'], ['PUT', daRegra], ['DELETE', daRegra]]) {
    assert.equal((await pedirPelaRota(rotas, { method, caminho, corpo: method === 'PUT' ? { match: 'x' } : undefined, token: 'token-da-bancada-5678' })).status, 401);
    assert.equal((await pedirPelaRota(rotas, { method, caminho, token: '' })).status, 401);
  }
  assert.equal((await pedirPelaRota(rotas, { method: 'POST' })).status, 405);
  assert.equal((await pedirPelaRota(rotas, { method: 'GET', caminho: daRegra })).status, 405);
  assert.equal((await pedirPelaRota(rotas, { method: 'DELETE', caminho: '/api/financas/regras/nao-e-id' })).status, 400);
  for (const corpo of [
    'não é json', '[1]', 'null', { match: 'x', outro: 1 }, { match: 'x'.repeat(5000) }, { match: 'x'.repeat(201) }, { match: ' ' }, { match: null },
    { side: 'outro' }, { sign: 'debito' }, { nature: 'gasto' }, { categoryId: 'nao-e-uuid' }, { accountRef: 'conta-a' }, { side: 3 },
  ]) {
    assert.equal((await pedirPelaRota(rotas, { method: 'PUT', caminho: daRegra, corpo })).status, 400, JSON.stringify(corpo).slice(0, 30));
  }
  assert.equal(pedidos.length, 0, 'nada recusado chegou ao serviço');
});

test('o repasse das Regras: cada rota vai ao serviço com as credenciais, o corpo da edição como veio, e volta sem segredo', async () => {
  const { pedidos, rotas } = servicoFalso();
  const lista = await pedirPelaRota(rotas);
  assert.deepEqual([lista.status, lista.corpo], [200, { success: true, data: [regra()] }]);
  const edicao = { match: 'PADARIA', side: 'casa', sign: null, nature: 'retirada', accountRef: null, categoryId: null };
  const editada = await pedirPelaRota(rotas, { method: 'PUT', caminho: `/api/financas/regras/${ID.toUpperCase()}`, corpo: edicao });
  assert.deepEqual([editada.status, editada.corpo], [200, { success: true, data: regra() }]);
  const apagada = await pedirPelaRota(rotas, { method: 'DELETE', caminho: `/api/financas/regras/${ID}` });
  assert.deepEqual([apagada.status, apagada.corpo], [200, { success: true, data: { id: ID, apagada: true } }]);
  assert.deepEqual(pedidos.map((p) => [p.metodo, p.caminho, p.corpo]), [
    ['GET', '/api/regras', undefined],
    ['PUT', `/api/regras/${ID}`, edicao],
    ['DELETE', `/api/regras/${ID}`, undefined],
  ]);
  assert.ok(pedidos.every((p) => p.ajuste === AJUSTE));
  for (const r of [lista, editada, apagada]) for (const segredo of Object.values(AJUSTE)) assert.ok(!JSON.stringify(r.corpo).includes(segredo));
});

test('o repasse das Regras: a recusa vem com a mensagem do serviço; fora do ar e resposta torta viram 502; sem config, 409', async () => {
  const daRegra = `/api/financas/regras/${ID}`;
  const recusa = await pedirPelaRota(servicoFalso({ status: 400, corpo: { message: 'A Regra decide uma Categoria (Gasto) ou uma natureza' } }).rotas, { method: 'PUT', caminho: daRegra, corpo: { nature: null } });
  assert.deepEqual([recusa.status, recusa.corpo.tipo, recusa.corpo.error], [400, 'recusado', 'A Regra decide uma Categoria (Gasto) ou uma natureza']);
  const sumiu = await pedirPelaRota(servicoFalso({ status: 404, corpo: { message: `Regra ${ID} não existe` } }).rotas, { method: 'DELETE', caminho: daRegra });
  assert.deepEqual([sumiu.status, sumiu.corpo.tipo], [404, 'recusado']);
  const fora = await pedirPelaRota(servicoFalso(new Error(`fetch ${AJUSTE.url} falhou`)).rotas);
  assert.deepEqual([fora.status, fora.corpo.tipo], [502, 'fora']);
  assert.ok(!fora.corpo.error.includes(AJUSTE.url));
  const login = await pedirPelaRota(servicoFalso({ status: 302, corpo: null }).rotas, { method: 'DELETE', caminho: daRegra });
  assert.deepEqual([login.status, login.corpo.tipo], [502, 'credenciais']);
  for (const [method, torta] of [['GET', { regras: [] }], ['GET', [{ id: ID, match: 'x' }]], ['PUT', { id: ID }], ['DELETE', { id: ID }]]) {
    const r = await pedirPelaRota(servicoFalso({ status: 200, corpo: torta }).rotas, { method, caminho: method === 'GET' ? '/api/financas/regras' : daRegra, corpo: method === 'PUT' ? {} : undefined });
    assert.deepEqual([r.status, r.corpo.tipo], [502, 'fora'], `${method} ${JSON.stringify(torta)}`);
  }
  const semConfig = createFinancas({ config: () => null, pedir: async () => assert.fail('sem config não vai à rede') });
  assert.equal((await semConfig.repassar('GET', '/api/regras')).status, 409);
});

test('as Regras não escrevem no log: nem trecho, nem valor, nem descrição', () => {
  for (const arquivo of ['../src/financas.js', '../public/financas-regras.js', '../public/financas-regras-view.js']) {
    assert.doesNotMatch(readFileSync(new URL(arquivo, import.meta.url), 'utf8'), /console\.|logError|registrar\(/, arquivo);
  }
});

test('o link das Regras diz quantas há quando já leu', () => {
  assert.equal(rotuloDasRegras(null), 'Regras');
  assert.equal(rotuloDasRegras([]), 'Regras (0)');
  assert.equal(rotuloDasRegras([regra(), regra()]), 'Regras (2)');
});

test('a linha de uma Regra: o trecho, o que decide, os filtros e quantas Transações ela decide hoje', () => {
  const nomes = { categorias: new Map([[CATEGORIA, 'Mercado']]), contas: new Map([['pluggy:conta-a', 'Conta A']]) };
  assert.deepEqual(linhaDaRegra(regra(), nomes), {
    id: ID, trecho: 'PADARIA EXEMPLO', decide: 'Gasto: Mercado', filtros: 'Casa', alcance: `decide 3${NBSP}Transações hoje`,
  });
  const retirada = regra({ categoryId: null, categorySide: null, nature: 'retirada', side: 'gflex', sign: 'saida', accountRef: 'pluggy:conta-a', decides: 1 });
  assert.deepEqual(linhaDaRegra(retirada, nomes), {
    id: ID, trecho: 'PADARIA EXEMPLO', decide: 'Retirada', filtros: 'GFLEX · só saídas · Conta A', alcance: `decide 1${NBSP}Transação hoje`,
  });
  const solta = regra({ categoryId: null, categorySide: null, nature: 'movimentacao_interna', sign: 'entrada', accountRef: 'manual:x', decides: 0 });
  assert.deepEqual(linhaDaRegra(solta, { categorias: new Map(), contas: new Map() }), {
    id: ID, trecho: 'PADARIA EXEMPLO', decide: 'Movimentação interna', filtros: 'Casa e GFLEX · só entradas · uma conta', alcance: 'não decide nenhuma Transação hoje',
  });
  assert.equal(linhaDaRegra(regra(), { categorias: new Map(), contas: new Map() }).decide, 'Gasto de uma Categoria');
});

test('editar uma Regra manda só o que mudou; o trecho, a decisão e a Categoria do Gasto são pedidos antes', () => {
  const atual = regra();
  const igual = { trecho: 'PADARIA EXEMPLO', lado: '', sinal: '', natureza: 'gasto', categoriaId: CATEGORIA };
  assert.deepEqual(pedidoDaEdicao(atual, igual), { nada: true });
  assert.deepEqual(pedidoDaEdicao(atual, { ...igual, trecho: '  padaria  ' }), { corpo: { match: 'padaria' } });
  assert.deepEqual(pedidoDaEdicao(atual, { ...igual, lado: 'casa', sinal: 'saida' }), { corpo: { side: 'casa', sign: 'saida' } });
  assert.deepEqual(pedidoDaEdicao(atual, { ...igual, natureza: 'retirada', categoriaId: '' }), { corpo: { nature: 'retirada' } });
  const retirada = regra({ categoryId: null, nature: 'retirada', side: 'casa', sign: 'saida' });
  assert.deepEqual(pedidoDaEdicao(retirada, { ...igual, lado: '', sinal: '' }), { corpo: { side: null, sign: null, categoryId: CATEGORIA } });
  assert.deepEqual(pedidoDaEdicao(atual, { ...igual, trecho: ' ' }), { erro: 'Escreva o trecho da descrição.', campo: 'trecho' });
  assert.deepEqual(pedidoDaEdicao(atual, { ...igual, natureza: '' }), { erro: 'Escolha o que a Regra decide.', campo: 'natureza' });
  assert.deepEqual(pedidoDaEdicao(atual, { ...igual, categoriaId: '' }), { erro: 'Escolha a Categoria do Gasto.', campo: 'categoria' });
});

test('apagar uma Regra pergunta antes, com o que acontece com as Transações dela', () => {
  const nomes = { categorias: new Map([[CATEGORIA, 'Mercado']]), contas: new Map() };
  const c = confirmacaoDeApagar(linhaDaRegra(regra(), nomes), regra());
  assert.deepEqual(c, {
    titulo: 'Apagar a Regra “PADARIA EXEMPLO”?',
    texto: `As 3${NBSP}Transações que ela decide voltam a ser classificadas sem ela: por outra Regra, pelo automático, pela Pluggy ou em aberto. A Regra apagada não volta.`,
    manter: 'Manter',
    botao: 'Apagar a Regra',
  });
  assert.match(confirmacaoDeApagar(linhaDaRegra(regra({ decides: 0 }), nomes), regra({ decides: 0 })).texto, /^Ela não decide nenhuma Transação hoje\./);
});

test('salvar a Regra que não deu: conferir os campos só quando o serviço recusou; fora do ar, tentar de novo', () => {
  const fora = erroAoSalvarRegra({ tipo: 'fora', mensagem: 'o serviço de Finanças não respondeu' });
  assert.equal(fora.titulo, 'Nada foi salvo: o serviço de Finanças não respondeu.');
  assert.doesNotMatch(fora.texto, /Confira os campos/);
  const recusado = erroAoSalvarRegra({ tipo: 'recusado', mensagem: 'O trecho é curto demais.' });
  assert.equal(recusado.titulo, 'Nada foi salvo.');
  assert.equal(recusado.texto, 'O trecho é curto demais. Confira os campos e salve de novo.');
  assert.match(erroAoSalvarRegra({ tipo: 'credenciais', mensagem: '' }).texto, /config\.json/);
});
