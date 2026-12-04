import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crc32, marcaNoPonto, renderPng, renderSvg } from '../scripts/gerar-icones.js';
import { quadradosDoCb } from '../public/marca.js';

const SIZE = 256;

/** Os pontos do ícone onde aparece o CB, com a cor de cada um. */
function pontosDaMarca(size, enquadramento) {
  const pontos = [];
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const cor = marcaNoPonto(x + 0.5, y + 0.5, size, enquadramento);
      if (cor) pontos.push({ x, y, cor });
    }
  }
  return pontos;
}

test('crc32 bate com o valor conhecido', () => {
  assert.equal(crc32(Buffer.from('IEND')), 0xae426082);
});

test('PNG tem assinatura, tamanho certo e termina em IEND', () => {
  const png = renderPng(48);
  assert.deepEqual([...png.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  assert.equal(png.readUInt32BE(16), 48);
  assert.equal(png.readUInt32BE(20), 48);
  assert.equal(png.subarray(-8, -4).toString('ascii'), 'IEND');
});

test('o ícone do app mostra o CB, com as cores dele', () => {
  const cores = new Set(pontosDaMarca(SIZE, 'maskable').map((p) => p.cor));
  assert.deepEqual([...cores].sort(), [...new Set(quadradosDoCb().map((q) => q.cor))].sort());
});

test('o CB fica no centro do ícone, mais largo que alto como no desenho (10×9)', () => {
  const pontos = pontosDaMarca(SIZE, 'maskable');
  const xs = pontos.map((p) => p.x);
  const ys = pontos.map((p) => p.y);
  const [esq, dir, topo, base] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  assert.ok(Math.abs(esq - (SIZE - 1 - dir)) <= 2, `fora do centro na horizontal: ${esq} e ${SIZE - 1 - dir}`);
  assert.ok(Math.abs(topo - (SIZE - 1 - base)) <= 2, `fora do centro na vertical: ${topo} e ${SIZE - 1 - base}`);
  assert.ok(dir - esq > base - topo, 'o CB devia ser mais largo que alto');
});

test('o CB cabe na área segura dos ícones maskable (raio de 40%) sem ficar miúdo', () => {
  const longe = Math.max(...pontosDaMarca(SIZE, 'maskable').map((p) => Math.hypot(p.x + 0.5 - SIZE / 2, p.y + 0.5 - SIZE / 2)));
  assert.ok(longe < SIZE * 0.4, `o CB chega a ${longe.toFixed(0)}px do centro`);
  assert.ok(longe > SIZE * 0.3, `o CB ficou pequeno: ${longe.toFixed(0)}px do centro`);
});

test('no favicon o CB ocupa mais da aba, já que ali não há recorte', () => {
  const largura = (enquadramento) => {
    const xs = pontosDaMarca(64, enquadramento).map((p) => p.x);
    return Math.max(...xs) - Math.min(...xs);
  };
  assert.ok(largura('favicon') > largura('maskable'));
});

test('o favicon vetorial é o CB parado, um quadradinho por célula', () => {
  const svg = renderSvg();
  assert.equal((svg.match(/<rect class="cb-q"/g) ?? []).length, quadradosDoCb().length);
  assert.doesNotMatch(svg, /animation/);
});
