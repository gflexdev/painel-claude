// test/financas-chave.test.js
// A Chave de Finanças (ADR 0009): um autenticador simulado (P-256, como o do 1Password) cadastra e destrava; a sessão
// vale 15 minutos; desafio, endereço, assinatura e cadastro fora de hora são recusados.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { mkdtempSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { chaveDeFinancasLigada, cookieDe, createChaveDeFinancas, createChaveRoutes, lerCbor, origemDoPedido, SESSAO_MS } from '../src/financas-chave.js';

const MAC = 'http://localhost:7777';
const FORA = 'https://painel.gflex.dev';
const sha256 = (d) => createHash('sha256').update(d).digest();

/** CBOR só do que o teste monta: inteiros, bytes, texto e mapas. */
function cbor(valor) {
  const cabeca = (tipo, n) => {
    if (n < 24) return Buffer.from([(tipo << 5) | n]);
    if (n < 256) return Buffer.from([(tipo << 5) | 24, n]);
    const b = Buffer.alloc(3);
    b[0] = (tipo << 5) | 25;
    b.writeUInt16BE(n, 1);
    return b;
  };
  if (typeof valor === 'number') return valor >= 0 ? cabeca(0, valor) : cabeca(1, -1 - valor);
  if (Buffer.isBuffer(valor)) return Buffer.concat([cabeca(2, valor.length), valor]);
  if (typeof valor === 'string') return Buffer.concat([cabeca(3, Buffer.byteLength(valor)), Buffer.from(valor)]);
  const entradas = [...valor.entries()];
  return Buffer.concat([cabeca(5, entradas.length), ...entradas.flatMap(([k, v]) => [cbor(k), cbor(v)])]);
}

/** Um autenticador: uma passkey P-256 para um rpId, com o contador do jeito do 1Password (sempre 0). */
function autenticador(rpId, { contador = () => 0, flags = 0x05 } = {}) {
  const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const jwk = publicKey.export({ format: 'jwk' });
  const id = Buffer.from(`credencial-${rpId}-${Math.random()}`);
  const auth = (extra = Buffer.alloc(0), f = flags) => {
    const c = Buffer.alloc(4);
    c.writeUInt32BE(contador());
    return Buffer.concat([sha256(rpId), Buffer.from([f]), c, extra]);
  };
  const cliente = (tipo, challenge, origin) => Buffer.from(JSON.stringify({ type: tipo, challenge, origin })).toString('base64url');
  return {
    id: id.toString('base64url'),
    criar(opcoes, origin) {
      const cose = new Map([[1, 2], [3, -7], [-1, 1], [-2, Buffer.from(jwk.x, 'base64url')], [-3, Buffer.from(jwk.y, 'base64url')]]);
      const tam = Buffer.alloc(2);
      tam.writeUInt16BE(id.length);
      const authData = auth(Buffer.concat([Buffer.alloc(16), tam, id, cbor(cose)]), flags | 0x40);
      const att = cbor(new Map([['fmt', 'none'], ['attStmt', new Map()], ['authData', authData]]));
      return { id: this.id, clientDataJSON: cliente('webauthn.create', opcoes.challenge, origin), attestationObject: att.toString('base64url') };
    },
    assinar(opcoes, origin) {
      const clientDataJSON = cliente('webauthn.get', opcoes.challenge, origin);
      const authData = auth();
      const signature = sign('sha256', Buffer.concat([authData, sha256(Buffer.from(clientDataJSON, 'base64url'))]), privateKey);
      return { id: this.id, clientDataJSON, authenticatorData: authData.toString('base64url'), signature: signature.toString('base64url') };
    },
  };
}

function montar() {
  const file = join(mkdtempSync(join(tmpdir(), 'chave-')), 'financas-chaves.json');
  let relogio = 1_000_000;
  const chave = createChaveDeFinancas({ file, now: () => relogio });
  return { chave, file, passar: (ms) => { relogio += ms; } };
}

/** Cadastra a primeira chave no Mac e devolve o cookie da sessão. */
function cadastrarNoMac(chave, a) {
  const { opcoes } = chave.desafio({ para: 'cadastrar', origem: MAC, doMac: true, cookie: '' });
  const sessao = chave.cadastrar({ origem: MAC, doMac: true, cookie: '', credencial: a.criar(opcoes, MAC) });
  assert.ok(sessao, 'o cadastro no Mac devia passar');
  return sessao.token;
}

function destravar(chave, a, origem = MAC, mexer = (c) => c) {
  const r = chave.desafio({ para: 'destravar', origem, doMac: origem === MAC, cookie: '' });
  if (r.erro) return null;
  return chave.destravar({ origem, credencial: mexer(a.assinar(r.opcoes, origem)) });
}

test('o CBOR lê o que o autenticador manda', () => {
  const { valor } = lerCbor(cbor(new Map([['fmt', 'none'], [-2, Buffer.from([1, 2])], [3, -7]])));
  assert.deepEqual([valor.get('fmt'), valor.get(-2), valor.get(3)], ['none', Buffer.from([1, 2]), -7]);
});

test('a primeira chave só se cadastra no Mac, e o cadastro já destrava por 15 minutos', () => {
  const { chave, file, passar } = montar();
  const a = autenticador('localhost');
  assert.equal(chave.desafio({ para: 'cadastrar', origem: FORA, doMac: false, cookie: '' }).status, 403);
  assert.equal(chave.estado({ origem: MAC, doMac: true, cookie: '' }).podeCadastrar, true);
  const cookie = cadastrarNoMac(chave, a);
  const gravadas = JSON.parse(readFileSync(file, 'utf8'));
  assert.deepEqual([gravadas.length, gravadas[0].rpId, gravadas[0].alg], [1, 'localhost', -7]);
  assert.equal(statSync(file).mode & 0o777, 0o600);
  assert.equal(chave.estado({ origem: MAC, doMac: true, cookie }).destravada, true);
  passar(SESSAO_MS - 1);
  assert.notEqual(chave.sessao(cookie), null);
  passar(1);
  assert.equal(chave.sessao(cookie), null);
  // Com uma chave cadastrada, o Mac sem destravar não cadastra outra.
  assert.equal(chave.estado({ origem: MAC, doMac: true, cookie }).podeCadastrar, false);
});

test('destravar: a assinatura da passkey abre a sessão; as chaves continuam depois de reiniciar', () => {
  const { chave, file } = montar();
  const a = autenticador('localhost');
  cadastrarNoMac(chave, a);
  const depois = createChaveDeFinancas({ file });
  const sessao = destravar(depois, a);
  assert.ok(sessao);
  assert.notEqual(depois.sessao(sessao.token), null);
  depois.travar(sessao.token);
  assert.equal(depois.sessao(sessao.token), null);
});

test('destravar recusa assinatura de outra chave, desafio repetido, outro endereço e sem verificação do dono', () => {
  const { chave } = montar();
  const a = autenticador('localhost');
  cadastrarNoMac(chave, a);
  const intrusa = autenticador('localhost');
  // Outra chave com o id da cadastrada: a assinatura não bate.
  assert.equal(destravar(chave, a, MAC, (c) => ({ ...intrusa.assinar({ challenge: JSON.parse(Buffer.from(c.clientDataJSON, 'base64url')).challenge }, MAC), id: a.id })), null);
  // O mesmo desafio duas vezes: o segundo não vale.
  const { opcoes } = chave.desafio({ para: 'destravar', origem: MAC, doMac: true, cookie: '' });
  const assinada = a.assinar(opcoes, MAC);
  assert.ok(chave.destravar({ origem: MAC, credencial: assinada }));
  assert.equal(chave.destravar({ origem: MAC, credencial: assinada }), null);
  // Assinada para outro endereço (um site que se passa pelo painel).
  assert.equal(destravar(chave, a, MAC, (c) => ({ ...c, clientDataJSON: Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(c.clientDataJSON, 'base64url')), origin: 'https://outro.site' })).toString('base64url') })), null);
  // A chave do Mac não destrava pelo túnel.
  assert.equal(destravar(chave, a, FORA), null);
  // Sem a biometria do 1Password (flag UV): recusada.
  const semUv = autenticador('localhost', { flags: 0x01 });
  const { chave: outra } = montar();
  const { opcoes: o } = outra.desafio({ para: 'cadastrar', origem: MAC, doMac: true, cookie: '' });
  assert.equal(outra.cadastrar({ origem: MAC, doMac: true, cookie: '', credencial: semUv.criar(o, MAC) }), null);
});

test('o contador que não sobe é recusado (cópia clonada); o 0 do 1Password passa', () => {
  const { chave } = montar();
  let n = 5;
  const a = autenticador('localhost', { contador: () => n });
  cadastrarNoMac(chave, a);
  n = 6;
  assert.ok(destravar(chave, a));
  assert.equal(destravar(chave, a), null);
});

test('o celular cadastra pelo link de uso único gerado com Finanças destravada', () => {
  const { chave, passar } = montar();
  const cookie = cadastrarNoMac(chave, autenticador('localhost'));
  assert.equal(chave.codigoDeCadastro({ cookie: '', hostDoTunel: 'painel.gflex.dev' }).status, 403);
  const { url, restaMs } = chave.codigoDeCadastro({ cookie, hostDoTunel: 'painel.gflex.dev' });
  const codigo = url.split('/').pop();
  assert.match(url, /^https:\/\/painel\.gflex\.dev\/#\/financas\/chave\/[\w-]{22}$/);
  assert.equal(restaMs, 10 * 60_000);
  const celular = autenticador('painel.gflex.dev');
  assert.equal(chave.desafio({ para: 'cadastrar', origem: FORA, doMac: false, cookie: '', codigoDado: 'errado' }).status, 403);
  const { opcoes } = chave.desafio({ para: 'cadastrar', origem: FORA, doMac: false, cookie: '', codigoDado: codigo });
  assert.ok(chave.cadastrar({ origem: FORA, doMac: false, cookie: '', codigoDado: codigo, credencial: celular.criar(opcoes, FORA) }));
  // Uso único.
  assert.equal(chave.desafio({ para: 'cadastrar', origem: FORA, doMac: false, cookie: '', codigoDado: codigo }).status, 403);
  assert.ok(destravar(chave, celular, FORA));
  // O link vence em 10 minutos.
  const outro = chave.codigoDeCadastro({ cookie: destravar(chave, celular, FORA).token, hostDoTunel: 'painel.gflex.dev' }).url.split('/').pop();
  passar(10 * 60_000);
  assert.equal(chave.desafio({ para: 'cadastrar', origem: FORA, doMac: false, cookie: '', codigoDado: outro }).status, 403);
});

test('a passkey só vale no localhost e no Endereço do painel', () => {
  const opcoes = { hostDoTunel: 'painel.gflex.dev', porta: 7777 };
  assert.equal(origemDoPedido({ headers: { host: 'localhost:7777' } }, { ...opcoes, pelaPorta: false }), MAC);
  assert.equal(origemDoPedido({ headers: { host: '127.0.0.1:7777' } }, { ...opcoes, pelaPorta: false }), null);
  assert.equal(origemDoPedido({ headers: { host: '192.168.0.10:7777' } }, { ...opcoes, pelaPorta: false }), null);
  assert.equal(origemDoPedido({ headers: { host: 'localhost:7777' } }, { ...opcoes, pelaPorta: true }), FORA);
  assert.equal(cookieDe({ headers: { cookie: 'a=1; financas=abc=; b=2' } }), 'abc=');
});

async function pedir(rotas, { caminho, method = 'POST', corpo, token = 'ok', host = 'localhost:7777', cookie = '' }) {
  const req = Readable.from(corpo === undefined ? [] : [Buffer.from(JSON.stringify(corpo))]);
  Object.assign(req, { method, headers: { host, cookie, authorization: `Bearer ${token}` } });
  const cabecalhos = {};
  let status = 0;
  let texto = '';
  const res = { setHeader: (k, v) => { cabecalhos[k] = v; }, writeHead: (s) => { status = s; }, end: (t) => { texto = t; } };
  const tratou = await rotas.handle(req, res, new URL(`http://x${caminho}`));
  return { tratou, status, corpo: texto ? JSON.parse(texto) : null, cabecalhos };
}

test('as rotas: token das Telas, o cookie HttpOnly de 15 minutos só em /api/financas, e travar apaga', async () => {
  const { chave } = montar();
  const rotas = createChaveRoutes({
    chave, hasToken: (req) => req.headers.authorization === 'Bearer ok', isLoopback: () => true, pelaPorta: () => false, hostDoTunel: () => 'painel.gflex.dev', porta: 7777,
  });
  assert.equal((await pedir(rotas, { caminho: '/api/financas/chave', method: 'GET', token: 'outro' })).status, 401);
  assert.equal((await pedir(rotas, { caminho: '/api/financas/chave/outra' })).tratou, false);
  const estado = await pedir(rotas, { caminho: '/api/financas/chave', method: 'GET' });
  assert.deepEqual([estado.corpo.data.destravada, estado.corpo.data.primeira, estado.corpo.data.podeCadastrar], [false, true, true]);
  const em127 = await pedir(rotas, { caminho: '/api/financas/chave/desafio', corpo: { para: 'cadastrar' }, host: '127.0.0.1:7777' });
  assert.equal(em127.status, 409);
  const a = autenticador('localhost');
  const desafio = await pedir(rotas, { caminho: '/api/financas/chave/desafio', corpo: { para: 'cadastrar' } });
  assert.equal(desafio.corpo.data.rp.id, 'localhost');
  const feito = await pedir(rotas, { caminho: '/api/financas/chave/cadastrar', corpo: { credencial: a.criar(desafio.corpo.data, MAC) } });
  assert.equal(feito.status, 200);
  const cookie = feito.cabecalhos['Set-Cookie'];
  assert.match(cookie, /^financas=[\w-]+; Path=\/api\/financas; HttpOnly; SameSite=Strict; Max-Age=900$/);
  const valor = cookie.split(';')[0];
  assert.equal((await pedir(rotas, { caminho: '/api/financas/chave', method: 'GET', cookie: valor })).corpo.data.destravada, true);
  const travou = await pedir(rotas, { caminho: '/api/financas/chave/travar', cookie: valor });
  assert.match(travou.cabecalhos['Set-Cookie'], /Max-Age=0/);
  assert.equal((await pedir(rotas, { caminho: '/api/financas/chave', method: 'GET', cookie: valor })).corpo.data.destravada, false);
  assert.equal((await pedir(rotas, { caminho: '/api/financas/chave/destravar', corpo: { credencial: {} } })).status, 403);
});

test('as rotas de Finanças respondem 403 travada sem a sessão, mesmo com o token das Telas', async () => {
  const { createFinancas, createFinancasRoutes } = await import('../src/financas.js');
  const financas = createFinancas({ config: () => null });
  const rotas = createFinancasRoutes({ financas, hasToken: () => true, destravada: () => false });
  for (const [caminho, method] of [['/api/financas', 'GET'], ['/api/financas/gastos?lado=casa&mes=2026-12', 'GET'],
    ['/api/financas/contas-manuais/0b6f0e4c-1c1a-4b55-9d50-6a4f1f3f8a11/extrato', 'POST']]) {
    const r = await pedir(rotas, { caminho, method });
    assert.deepEqual([r.status, r.corpo.tipo], [403, 'travada'], caminho);
  }
});

test('painel de teste (PAINEL_DIR próprio, sem túnel): a Chave fica desligada e não pede nada', async () => {
  assert.equal(chaveDeFinancasLigada({ painelDir: undefined, tunel: false }), true);
  assert.equal(chaveDeFinancasLigada({ painelDir: '/tmp/painel-teste', tunel: false }), false);
  assert.equal(chaveDeFinancasLigada({ painelDir: '/tmp/painel-teste', tunel: true }), true, 'aberto para fora, tranca');
  const { chave } = montar();
  const rotas = createChaveRoutes({ ligada: false, chave, hasToken: () => true, isLoopback: () => true, pelaPorta: () => false, hostDoTunel: () => '', porta: 7790 });
  const estado = await pedir(rotas, { caminho: '/api/financas/chave', method: 'GET', host: '127.0.0.1:7790' });
  assert.deepEqual(estado.corpo.data, { destravada: true, semChave: true });
  assert.equal((await pedir(rotas, { caminho: '/api/financas/chave/desafio', corpo: { para: 'destravar' } })).status, 409);
  const servidor = readFileSync(new URL('../src/server.js', import.meta.url), 'utf8');
  assert.match(servidor, /destravada: \(req\) => !chaveLigada \|\| chaveDeFinancas\.sessao/);
});

test('a tela: o link de cadastro, o que a trava mostra e a passkey em base64url de ida e volta', async () => {
  const { abertaAte, avisoDaTrava, codigoDaChave, credencialDaPasskey, ehFinancas, erroDaChave, opcoesDaPasskey, telaDaTrava } = await import('../public/financas.js');
  assert.equal(ehFinancas('#/financas/chave/abc_DEF-1'), true);
  assert.equal(ehFinancas('#/financas/chave/'), false);
  assert.equal(codigoDaChave('#/financas/chave/abc_DEF-1'), 'abc_DEF-1');
  assert.equal(codigoDaChave('#/financas'), '');
  const base = { endereco: true, chaves: 1, primeira: false, podeCadastrar: false, doMac: true };
  const local = { hostname: 'localhost', porta: '7777' };
  assert.equal(telaDaTrava(base, local).botao, 'destravar');
  assert.equal(telaDaTrava({ ...base, chaves: 0, primeira: true, podeCadastrar: true }, local).botao, 'cadastrar');
  assert.equal(telaDaTrava({ ...base, chaves: 0 }, { ...local, codigo: 'x' }).botao, 'cadastrar');
  assert.equal(telaDaTrava({ ...base, chaves: 0 }, local).botao, undefined);
  const em127 = telaDaTrava({ ...base, endereco: false }, { hostname: '127.0.0.1', porta: '7777', token: 'tok en' });
  assert.equal(em127.link.href, 'http://localhost:7777/?t=tok%20en#/financas');
  assert.equal(telaDaTrava({ ...base, endereco: false }, { hostname: '192.168.0.9', porta: '7777' }).link, undefined);
  assert.match(abertaAte(15 * 60_000, new Date(2026, 11, 14, 14, 17).getTime()), /^aberta até 14:32$/);
  assert.match(avisoDaTrava(new Date(2026, 11, 14, 14, 32).getTime()), /^Finanças trava às 14:32\. Se estiver corrigindo uma Transação, salve antes disso\.$/);
  assert.match(erroDaChave(Object.assign(new Error('x'), { name: 'NotAllowedError' })), /1Password não confirmou/);
  assert.equal(erroDaChave(new Error('a chave não foi aceita. Tente de novo')), 'Não deu: a chave não foi aceita. Tente de novo.');
  // As opções do servidor viram bytes e a resposta volta em base64url, igual ao que o servidor lê.
  const { chave } = montar();
  const { opcoes } = chave.desafio({ para: 'cadastrar', origem: MAC, doMac: true, cookie: '' });
  const doNavegador = opcoesDaPasskey('cadastrar', opcoes);
  assert.ok(doNavegador.challenge instanceof Uint8Array);
  assert.equal(Buffer.from(doNavegador.challenge).toString('base64url'), opcoes.challenge);
  assert.equal(Buffer.from(doNavegador.user.id).toString('base64url'), opcoes.user.id);
  const a = autenticador('localhost');
  const criada = a.criar(opcoes, MAC);
  const buf = (b64) => Uint8Array.from(Buffer.from(b64, 'base64url')).buffer;
  const cred = { id: a.id, response: { clientDataJSON: buf(criada.clientDataJSON), attestationObject: buf(criada.attestationObject) } };
  assert.deepEqual(credencialDaPasskey(cred), criada);
  assert.ok(chave.cadastrar({ origem: MAC, doMac: true, cookie: '', credencial: credencialDaPasskey(cred) }));
});

test('a visão: o snapshot do app não repinta Finanças, e a falha da leitura da Chave aparece (revisão do #164)', () => {
  const visao = readFileSync(new URL('../public/financas-view.js', import.meta.url), 'utf8');
  // desenhar() roda a cada snapshot: aberta, só a área nova (gflexdev/financas#32), o link de cadastro ou outro filtro do
  // Extrato no endereço (gflexdev/financas#42, que não repinta quando o filtro é o mesmo) repintam (#149).
  assert.doesNotMatch(visao, /if \(aberta\) return mostrar\(true\)/);
  assert.match(visao, /if \(aberta\) \{\s*\/\/[^\n]*\n\s*if \(areaDoEndereco\(location\.hash\) !== area\) trocarArea\([^\n]*\n\s*else if \(doLink\) mostrar\(true\);\s*\/\/[^\n]*\n\s*else if \(area === 'extrato'\) extrato\.seguir\(location\.hash\);\s*\/\/[^\n]*\n\s*else if \(area === 'cartoes' && cartoes\.seguir\(location\.hash\)\) mostrar\(true\);\s*return;/);
  // Sem estado da Chave e com falha: a caixa de erro, não o "Lendo" para sempre.
  assert.match(visao, /if \(!chave && falha\) \{\s*return raiz\.replaceChildren\(caixa\('Não consegui ler Finanças'/);
  // O erro da Chave entra no role="status" depois de ele existir.
  assert.match(visao, /preencher\(status, \[r\], erroChave\)/);
  assert.match(visao, /await carregar\(\);\s*\/\/[^\n]*\n\s*mostrar\(\);/, 'depois do carregar, sem pintura forçada');
});
