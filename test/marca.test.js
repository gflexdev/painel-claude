import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { cbSvg, quadradosDoCb, tituloDaPagina } from '../public/marca.js';

const PUBLIC = new URL('../public/', import.meta.url);
const ler = (nome) => readFileSync(new URL(nome, PUBLIC), 'utf8');

// O CB do quadro "Logo" do canvas: C em 4×9 células e B em 5×9, com uma coluna vazia entre eles.
const C = ['.XXX', 'XX..', 'X...', 'X...', 'X...', 'X...', 'X...', 'XX..', '.XXX'];
const B = ['XXXX.', 'X..XX', 'X...X', 'X..XX', 'XXXX.', 'X..XX', 'X...X', 'X..XX', 'XXXX.'];
const CELULAS_DO_CB = [...C.join(''), ...B.join('')].filter((ch) => ch === 'X').length; // 43

const contar = (svg, re) => (svg.match(re) ?? []).length;

test('o CB parado desenha um quadradinho por célula do C e do B, sem animação', () => {
  const svg = cbSvg();
  assert.equal(contar(svg, /<rect class="cb-q"/g), CELULAS_DO_CB);
  assert.doesNotMatch(svg, /animation|@keyframes|cb-solto/);
  assert.match(svg, /^<svg [^>]*viewBox="0 0 12 11"/);
  assert.match(svg, /role="img" aria-label="Clawdboard"/);
});

test('o CB animado cintila, solta alguns quadradinhos e para com movimento reduzido', () => {
  const svg = cbSvg({ animado: true });
  assert.equal(contar(svg, /<rect class="cb-q"/g), CELULAS_DO_CB);
  assert.ok(contar(svg, /<rect class="cb-solto"/g) > 0, 'sem quadradinhos soltos');
  assert.match(svg, /@keyframes/);
  assert.match(svg, /@media \(prefers-reduced-motion: reduce\)\{[^}]*animation:none/);
});

test('a animação de um CB não vaza para o CB parado da mesma página', () => {
  // O <style> de um SVG embutido vale para a página toda: cada regra tem de ficar presa ao CB animado.
  const estilo = cbSvg({ animado: true }).match(/<style>([\s\S]*?)<\/style>/)[1];
  const regras = estilo.replace(/@keyframes [\w-]+\{(?:[^{}]*\{[^}]*\})*\}/g, '').replace(/@media[^{]*\{|\}\}/g, '}');
  const seletores = [...regras.matchAll(/([^{}]+)\{/g)].flatMap((m) => m[1].split(','));
  assert.ok(seletores.length > 0);
  seletores.forEach((sel) => assert.match(sel.trim(), /^\.cb-animado /, `regra solta: ${sel}`));
});

test('o CB é sempre o mesmo desenho, em toda Tela e a cada carga', () => {
  assert.equal(cbSvg(), cbSvg());
  assert.equal(cbSvg({ animado: true }), cbSvg({ animado: true }));
});

test('o laranja do Clawd domina o CB; as cores das situações só aparecem de leve', () => {
  const cores = quadradosDoCb().map((q) => q.cor);
  const laranja = cores.filter((cor) => cor === '#F0844C').length;
  assert.equal(cores.length, CELULAS_DO_CB);
  assert.ok(laranja > cores.length / 3, `só ${laranja} quadradinhos laranja`);
});

test('cada quadradinho fica dentro da sua célula da grade de 10×9', () => {
  quadradosDoCb().forEach(({ x, y, lado }) => {
    assert.ok(lado > 0.5 && lado < 1, `lado ${lado}`);
    assert.ok(x >= 0 && x + lado <= 10 && y >= 0 && y + lado <= 9, `quadradinho em ${x},${y}`);
  });
});

test('a aba, o app instalado e o atalho do iPhone se chamam Clawdboard', () => {
  const manifest = JSON.parse(ler('manifest.webmanifest'));
  assert.equal(manifest.name, 'Clawdboard');
  assert.equal(manifest.short_name, 'Clawdboard');
  const html = ler('index.html');
  assert.match(html, /<title>Clawdboard<\/title>/);
  assert.match(html, /<meta name="apple-mobile-web-app-title" content="Clawdboard">/);
});

test('o título da aba conta as sessões esperando você', () => {
  assert.equal(tituloDaPagina(0), 'Clawdboard');
  assert.equal(tituloDaPagina(3), '(3) Clawdboard');
  assert.equal(tituloDaPagina(0, 'Deploy do site'), 'Deploy do site · Clawdboard');
  assert.equal(tituloDaPagina(2, 'Deploy do site'), '(2) Deploy do site · Clawdboard');
});

test('o Sobre diz Clawdboard e que o projeto é independente da Anthropic', () => {
  const sobre = ler('index.html').match(/<section id="sobre"[\s\S]*?<\/section>/)?.[0];
  assert.ok(sobre, 'sem a seção Sobre');
  assert.match(sobre, /Clawdboard/);
  assert.match(sobre, /Projeto independente, sem ligação com a Anthropic\./);
  assert.doesNotMatch(sobre, /<img/, 'o Sobre não leva imagem de fora (nada de logo da Anthropic)');
});

test('nenhuma fonte da Anthropic na interface', () => {
  const arquivos = readdirSync(PUBLIC).filter((nome) => /\.(css|html)$/.test(nome));
  arquivos.forEach((nome) => assert.doesNotMatch(ler(nome), /Styrene|Tiempos|Copernicus|Anthropic Sans|Anthropic Serif/i, nome));
});

test('o CB nunca aparece no lugar de uma Sessão: só a marca do topo e o Sobre o usam', () => {
  // Quem desenha Sessões (quadros, mapa, detalhe, famílias) usa o Clawd; o CB entra só pela casca da página.
  const usam = readdirSync(PUBLIC)
    .filter((nome) => nome.endsWith('.js') && nome !== 'marca.js')
    .filter((nome) => /from '\.\/marca\.js'/.test(ler(nome)));
  assert.deepEqual(usam, ['app.js']);
});
