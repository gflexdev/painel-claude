import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { textoServido } from '../src/assets.js';
import { lerPesados } from '../src/pesados.js';

const PUBLIC = fileURLToPath(new URL('../public/', import.meta.url));
const TEXTOS = readdirSync(PUBLIC).filter((nome) => ['.html', '.css', '.js', '.webmanifest'].includes(extname(nome)));
const pesados = lerPesados(join(PUBLIC, 'pesados'));
const servido = (nome) => textoServido(nome, readFileSync(join(PUBLIC, nome)), { versao: 'abc123', pesados });

test('a interface não busca nada fora do painel (nem fonts.googleapis.com)', () => {
  // O xmlns do SVG é um nome, não um pedido.
  const externo = /(?:https?:)?\/\/(?!www\.w3\.org\/)[a-z0-9-]+(?:\.[a-z0-9-]+)+/gi;
  for (const nome of TEXTOS) {
    const achados = readFileSync(join(PUBLIC, nome), 'utf8').match(externo) ?? [];
    assert.deepEqual(achados, [], `${nome} aponta para fora`);
  }
});

test('as fontes Unbounded, Instrument Sans e JetBrains Mono vêm do próprio painel', () => {
  const tokens = servido('tokens.css');
  for (const familia of ['Unbounded', 'Instrument Sans', 'JetBrains Mono']) {
    assert.match(tokens, new RegExp(`font-family: '${familia}'`), familia);
  }
  const fontes = tokens.match(/url\('[^']+'\)/g) ?? [];
  assert.equal(fontes.length, 3);
  fontes.forEach((url) => assert.match(url, /^url\('\/pesados\/fontes\/[\w-]+\.[0-9a-f]{10}\.woff2'\)$/));
  assert.match(servido('index.html'), /<link rel="stylesheet" href="tokens.css">/);
});

test('toda referência a /pesados/ nos textos da interface existe', () => {
  for (const nome of TEXTOS) {
    const refs = servido(nome).match(/\/pesados\/[\w./-]+\.[a-z0-9]+/g) ?? [];
    refs.forEach((ref) => assert.ok(pesados.doCaminho(ref), `${nome}: ${ref} não existe`));
  }
});

test('o sw.js servido leva a versão e a lista dos pesados', () => {
  const sw = servido('sw.js');
  assert.match(sw, /abc123/);
  assert.ok(pesados.itens.length >= 15, 'fontes, seis loops e seis artes');
  pesados.itens.forEach((item) => assert.ok(sw.includes(`"${item.url}"`), item.nome));
  assert.equal(sw.includes('__PESADOS__'), false);
  assert.equal(sw.includes('__ASSET_VERSION__'), false);
});

test('index.html servido leva a versão; imagem sai como está', () => {
  const html = textoServido('index.html', Buffer.from('<meta content="__ASSET_VERSION__">'), { versao: 'abc123', pesados });
  assert.equal(html, '<meta content="abc123">');
  const png = Buffer.from([0x89, 0x50]);
  assert.equal(textoServido('icon-192.png', png, { versao: 'abc123', pesados }), png);
});
