// Os tokens de cor que se repetem fora de tokens.css: os canais -rgb e as cores das Situações em aparencia.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { SITUACOES } from '../public/aparencia.js';

const css = readFileSync(new URL('../public/tokens.css', import.meta.url), 'utf8');
const tokens = Object.fromEntries([...css.matchAll(/(--cb-[\w-]+):\s*([^;]+);/g)].map(([, nome, valor]) => [nome, valor.trim()]));
const hex = (nome) => {
  const valor = tokens[nome];
  const ref = /^var\((--cb-[\w-]+)\)$/.exec(valor);
  return ref ? hex(ref[1]) : valor.toUpperCase();
};
const canais = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)).join(' ');

test('tokens: cada canal -rgb bate com o hex da sua cor', () => {
  const base = { '--cb-vidro-rgb': '--cb-vidro-tinta', '--cb-folha-rgb': null, '--cb-folha-fundo-rgb': null };
  for (const [nome, valor] of Object.entries(tokens).filter(([n]) => n.endsWith('-rgb'))) {
    const cor = nome in base ? base[nome] : nome.replace(/-rgb$/, '');
    if (cor) assert.equal(valor, canais(hex(cor)), nome);
  }
});

test('tokens: as cores das Situações de aparencia.js são as de tokens.css', () => {
  for (const [situacao, s] of Object.entries(SITUACOES)) {
    assert.equal(s.cor, hex(`--cb-${situacao}`), situacao);
    assert.equal(s.corTexto, hex(`--cb-${situacao}-texto`), `${situacao} texto`);
  }
  assert.equal(SITUACOES.encerrada.corCorpo, hex('--cb-encerrada-corpo'));
});

test('tokens: toda var(--cb-*) usada no CSS existe', () => {
  const pasta = new URL('../public/', import.meta.url);
  const arquivos = readdirSync(pasta).filter((f) => f.endsWith('.css')).map((f) => f.slice(0, -4));
  for (const nome of arquivos) {
    const texto = readFileSync(new URL(`${nome}.css`, pasta), 'utf8');
    for (const [, usado] of texto.matchAll(/var\((--cb-[\w-]+)/g)) assert.ok(usado in tokens, `${nome}.css usa ${usado}, que não existe`);
  }
});
