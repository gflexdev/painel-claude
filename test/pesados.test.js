import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { assetVersion } from '../src/assets.js';
import { createServer } from 'node:http';
import { createPesadosRoutes, lerPesados, reescreverPesados } from '../src/pesados.js';
import { intervaloPedido } from '../public/intervalo.js';

/** Uma pasta public/ de mentira, com um arquivo leve, três pesados em subpastas e uma licença (que não é pesado). */
function publicFalso() {
  const dir = mkdtempSync(join(tmpdir(), 'painel-pesados-'));
  writeFileSync(join(dir, 'index.html'), '<html>');
  mkdirSync(join(dir, 'pesados', 'fontes'), { recursive: true });
  mkdirSync(join(dir, 'pesados', 'loops'), { recursive: true });
  writeFileSync(join(dir, 'pesados', 'fontes', 'unbounded.woff2'), 'fonte-1');
  writeFileSync(join(dir, 'pesados', 'fontes', 'OFL-unbounded.txt'), 'licença');
  writeFileSync(join(dir, 'pesados', 'loops', 'rodando-loop.mp4'), 'loop-1');
  mkdirSync(join(dir, 'pesados', 'situacoes'), { recursive: true });
  writeFileSync(join(dir, 'pesados', 'situacoes', 'erro.jpg'), 'arte-1');
  return dir;
}

test('cada arquivo pesado ganha um nome versionado pelo conteúdo', () => {
  const dir = publicFalso();
  const pesados = lerPesados(join(dir, 'pesados'));
  assert.match(pesados.urlDe('fontes/unbounded.woff2'), /^\/pesados\/fontes\/unbounded\.[0-9a-f]{10}\.woff2$/);
  assert.match(pesados.urlDe('loops/rodando-loop.mp4'), /^\/pesados\/loops\/rodando-loop\.[0-9a-f]{10}\.mp4$/);
  assert.equal(pesados.urlDe('loops/nao-existe.mp4'), null);
});

test('mudar um arquivo pesado muda o nome servido e a versão da interface (subpasta em public/ não quebra a versão)', () => {
  const dir = publicFalso();
  const antes = lerPesados(join(dir, 'pesados'));
  const versaoAntes = assetVersion(dir, antes);
  assert.equal(assetVersion(dir, lerPesados(join(dir, 'pesados'))), versaoAntes);

  writeFileSync(join(dir, 'pesados', 'loops', 'rodando-loop.mp4'), 'loop-2');
  const depois = lerPesados(join(dir, 'pesados'));
  assert.notEqual(depois.urlDe('loops/rodando-loop.mp4'), antes.urlDe('loops/rodando-loop.mp4'));
  assert.equal(depois.urlDe('fontes/unbounded.woff2'), antes.urlDe('fontes/unbounded.woff2'));
  assert.notEqual(assetVersion(dir, depois), versaoAntes);
});

test('CSS e JS escritos com o nome lógico saem com o nome versionado', () => {
  const pesados = lerPesados(join(publicFalso(), 'pesados'));
  const fonte = pesados.urlDe('fontes/unbounded.woff2');
  const loop = pesados.urlDe('loops/rodando-loop.mp4');
  const css = "src: url('/pesados/fontes/unbounded.woff2') format('woff2');";
  assert.equal(reescreverPesados(css, pesados), `src: url('${fonte}') format('woff2');`);
  const js = "const LOOP = { working: '/pesados/loops/rodando-loop.mp4', x: '/pesados/loops/outro.mp4' };";
  assert.equal(reescreverPesados(js, pesados), `const LOOP = { working: '${loop}', x: '/pesados/loops/outro.mp4' };`);
});

test('o service worker recebe a lista dos nomes versionados no lugar do marcador', () => {
  const pesados = lerPesados(join(publicFalso(), 'pesados'));
  const sw = 'const PESADOS = /*__PESADOS__*/[];';
  const lista = JSON.parse(reescreverPesados(sw, pesados).replace(/^const PESADOS = (.*);$/, '$1'));
  assert.deepEqual(lista.sort(), ['fontes/unbounded.woff2', 'loops/rodando-loop.mp4', 'situacoes/erro.jpg'].map(pesados.urlDe).sort());
});

async function servidor(pesados) {
  const rotas = createPesadosRoutes({ pesados });
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://painel.local');
    if (!(await rotas.handle(req, res, url))) res.writeHead(418).end();
  });
  await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  const base = `http://127.0.0.1:${server.address().port}`;
  return { get: (path, headers = {}) => fetch(base + path, { headers }), fechar: () => server.close() };
}

test('o painel serve o nome versionado com cache longo e recusa o nome lógico', async (t) => {
  const pesados = lerPesados(join(publicFalso(), 'pesados'));
  const { get, fechar } = await servidor(pesados);
  t.after(fechar);

  const fonte = await get(pesados.urlDe('fontes/unbounded.woff2'));
  assert.equal(fonte.status, 200);
  assert.equal(fonte.headers.get('content-type'), 'font/woff2');
  assert.match(fonte.headers.get('cache-control'), /max-age=31536000.*immutable/);
  assert.equal(await fonte.text(), 'fonte-1');
  assert.equal((await get(pesados.urlDe('situacoes/erro.jpg'))).headers.get('content-type'), 'image/jpeg');

  assert.equal((await get('/pesados/fontes/unbounded.woff2')).status, 404);
  assert.equal((await get('/pesados/fontes/unbounded.0000000000.woff2')).status, 404);
  assert.equal((await get('/index.html')).status, 418, 'fora de /pesados/ não é com ele');
});

test('o loop sai em pedaços quando o vídeo pede um intervalo (Safari exige 206)', async (t) => {
  const pesados = lerPesados(join(publicFalso(), 'pesados'));
  const { get, fechar } = await servidor(pesados);
  t.after(fechar);
  const url = pesados.urlDe('loops/rodando-loop.mp4');

  const parte = await get(url, { Range: 'bytes=0-1' });
  assert.equal(parte.status, 206);
  assert.equal(parte.headers.get('content-range'), 'bytes 0-1/6');
  assert.equal(parte.headers.get('content-type'), 'video/mp4');
  assert.equal(await parte.text(), 'lo');

  const fim = await get(url, { Range: 'bytes=-2' });
  assert.equal(fim.status, 206);
  assert.equal(await fim.text(), '-1');

  const resto = await get(url, { Range: 'bytes=4-' });
  assert.equal(await resto.text(), '-1');

  const fora = await get(url, { Range: 'bytes=10-20' });
  assert.equal(fora.status, 416);
  assert.equal(fora.headers.get('content-range'), 'bytes */6');

  const inteiro = await get(url);
  assert.equal(inteiro.status, 200);
  assert.equal(inteiro.headers.get('accept-ranges'), 'bytes');
});

test('o intervalo pedido é lido igual no painel e no service worker (um módulo só)', () => {
  assert.deepEqual(intervaloPedido('bytes=0-99', 1000), { inicio: 0, fim: 99 });
  assert.deepEqual(intervaloPedido('bytes=900-', 1000), { inicio: 900, fim: 999 });
  assert.deepEqual(intervaloPedido('bytes=-100', 1000), { inicio: 900, fim: 999 });
  assert.deepEqual(intervaloPedido('bytes=500-5000', 1000), { inicio: 500, fim: 999 });
  assert.equal(intervaloPedido('bytes=1000-', 1000), 'fora');
  assert.equal(intervaloPedido('bytes=-0', 1000), 'fora');
  // Sem Range, ou de um jeito que não atendemos (vários intervalos, outra unidade): vai o arquivo inteiro.
  assert.equal(intervaloPedido(undefined, 1000), null);
  assert.equal(intervaloPedido('bytes=0-1,5-9', 1000), null);
  assert.equal(intervaloPedido('itens=0-1', 1000), null);
});
