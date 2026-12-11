// O padrão visual de docs/interface.md, conferido no CSS e no JS de public/: cor, letra, canto e tempo só por token.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const PUBLIC = new URL('../public/', import.meta.url);
const ler = (nome) => readFileSync(new URL(nome, PUBLIC), 'utf8');
const arquivos = readdirSync(PUBLIC);
const folhas = arquivos.filter((nome) => nome.endsWith('.css') && nome !== 'tokens.css');

// Cada declaração "propriedade: valor" das folhas, sem os comentários, com o arquivo para a mensagem.
const declaracoes = folhas.flatMap((arquivo) =>
  ler(arquivo)
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split(/[;{}]/)
    .map((trecho) => /^\s*(-?-?[a-z-]+)\s*:\s*([\s\S]+?)\s*$/i.exec(trecho))
    .filter(Boolean)
    .map(([, prop, valor]) => ({ arquivo, prop: prop.toLowerCase(), valor })),
);
const onde = (d) => `${d.arquivo}: ${d.prop}: ${d.valor}`;
const fora = (lista) => lista.map(onde).join('\n');

const tokensCss = ler('tokens.css');
const hexDosTokens = new Set([...tokensCss.matchAll(/--cb-[\w-]+:\s*(#[0-9a-f]{3,8})\s*;/gi)].map(([, h]) => h.toUpperCase()));

test('estilo: nenhuma cor solta no CSS, só var(--cb-*) (a máscara pode usar #000, que só vale pelo alfa)', () => {
  const cor = /#[0-9a-f]{3,8}\b|\b(rgba?|hsla?|oklch|oklab|lab|lch)\(\s*[\d.]|\b(white|black|red|blue|green|gray|grey|orange|yellow|purple|pink)\b/i;
  const ruins = declaracoes.filter((d) => cor.test(d.prop.includes('mask') ? d.valor.replace(/#000\b/g, '') : d.valor));
  assert.equal(fora(ruins), '');
});

test('estilo: cor escrita no JS (SVG e canvas) é o valor de um token de tokens.css', () => {
  // sw.js monta a página sem rede, que não carrega tokens.css.
  const scripts = arquivos.filter((nome) => /\.(js|html)$/.test(nome) && nome !== 'sw.js');
  const ruins = scripts.flatMap((nome) =>
    [...ler(nome).matchAll(/['"](#[0-9a-f]{3}|#[0-9a-f]{6})['"]/gi)]
      .map(([, h]) => (h.length === 4 ? `#${[...h.slice(1)].map((c) => c + c).join('')}` : h).toUpperCase())
      .filter((h) => !hexDosTokens.has(h))
      .map((h) => `${nome}: ${h}`),
  );
  assert.deepEqual(ruins, []);
});

test('estilo: tamanho de letra só por --cb-letra-* (em e % seguem o pai)', () => {
  const ruins = declaracoes.filter((d) => /^font(-size)?$/.test(d.prop) && /\d(px|rem)\b/.test(d.valor));
  assert.equal(fora(ruins), '');
});

test('estilo: fonte só por --cb-fonte-*', () => {
  const ruins = declaracoes.filter((d) =>
    (d.prop === 'font-family' && !/^(var\(--cb-fonte-[a-z]+\)|inherit)$/.test(d.valor)) ||
    (d.prop === 'font' && !/var\(--cb-fonte-[a-z]+\)$|^inherit$/.test(d.valor)));
  assert.equal(fora(ruins), '');
});

test('estilo: canto só por --cb-raio-* (até 3 px, fio e ajuste óptico, fica escrito)', () => {
  const ruins = declaracoes.filter((d) => /^border(-[a-z]+)*-radius$/.test(d.prop) &&
    (/--cb-esp-/.test(d.valor) || [...d.valor.matchAll(/(\d*\.?\d+)px/g)].some(([, n]) => Number(n) > 3)));
  assert.equal(fora(ruins), '');
});

test('estilo: transição com tempo de token (--cb-rapido, --cb-normal, --cb-lento, --cb-viagem) e nunca "all"', () => {
  const ruins = declaracoes.filter((d) => /^transition(-duration)?$/.test(d.prop) &&
    (/\d(m?s)\b/.test(d.valor) || /(^|[\s,])all\b/.test(d.valor)));
  assert.equal(fora(ruins), '');
});

test('estilo: animação que não repete usa tempo de token; laço (infinite) e quadro a quadro (steps) têm ritmo próprio', () => {
  const ruins = declaracoes.filter((d) => /^animation(-duration)?$/.test(d.prop) && d.valor !== 'none' &&
    /\d(m?s)\b/.test(d.valor) && !/\binfinite\b|steps\(/.test(d.valor));
  assert.equal(fora(ruins), '');
});

test('estilo: "reduzir movimento" do sistema e a chave Animações desligam toda animação e transição', () => {
  const css = ler('style.css').replace(/\s+/g, ' ');
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{ \*, \*::before, \*::after \{ animation: none !important; transition: none !important; \}/);
  assert.match(css, /html\[data-quieto\] \*, html\[data-quieto\] \*::before, html\[data-quieto\] \*::after \{ animation: none !important; transition: none !important; \}/);
});
