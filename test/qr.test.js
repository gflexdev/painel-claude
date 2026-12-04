import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { gfMultiply, qrMatrix, qrPath, rsDivisor, rsRemainder } from '../public/qr.js';

const rows = (m) => m.map((r) => r.map((d) => (d ? '1' : '0')).join(''));

test('GF(256): elemento neutro, comutatividade e o gerador 0x02', () => {
  assert.equal(gfMultiply(1, 0x53), 0x53);
  assert.equal(gfMultiply(0x53, 0xca), gfMultiply(0xca, 0x53));
  assert.equal(gfMultiply(0x80, 0x02), 0x1d);
});

test('Reed-Solomon: dados mais a correção dividem pelo gerador (resto zero)', () => {
  const divisor = rsDivisor(10);
  const data = [...Buffer.from('painel-claude')];
  const ecc = rsRemainder(data, divisor);
  assert.equal(ecc.length, 10);
  assert.deepEqual(rsRemainder([...data, ...ecc], divisor), new Array(10).fill(0));
});

test('o link de pareamento sai igual ao da biblioteca qrcode de referência (versão 4, correção M)', () => {
  // Matriz conferida módulo a módulo contra a biblioteca `qrcode` do Python (máscara 2) em 04/12/2026.
  const m = qrMatrix('https://painel.gflex.dev/parear.html#AbCdEfGhIjKlMnOpQrStUv');
  assert.equal(m.length, 33);
  const hash = createHash('sha256').update(rows(m).join('\n')).digest('hex');
  assert.equal(hash, 'dc235735e96e247d208a6b49badf4dfda60d7864b1d98bdb18822c2d7eaa6d7a');
});

test('padrões de localização nos três cantos e escolha da menor versão que cabe', () => {
  const m = qrMatrix('oi');
  assert.equal(m.length, 21);
  const finder = ['1111111', '1000001', '1011101', '1011101', '1011101', '1000001', '1111111'];
  const at = (x0, y0) => rows(m).slice(y0, y0 + 7).map((r) => r.slice(x0, x0 + 7));
  assert.deepEqual(at(0, 0), finder);
  assert.deepEqual(at(14, 0), finder);
  assert.deepEqual(at(0, 14), finder);
  assert.equal(m[13][8], true, 'módulo escuro fixo');
});

test('texto grande demais para a versão 10 é recusado', () => {
  assert.throws(() => qrMatrix('x'.repeat(300)), /grande demais/);
});

test('o caminho SVG leva a margem de 4 módulos', () => {
  const { d, size } = qrPath([[true, false], [false, true]]);
  assert.equal(size, 10);
  assert.equal(d, 'M4 4h1v1h-1zM5 5h1v1h-1z');
});
