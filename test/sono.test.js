// test/sono.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDespertar, dormiu, FOLGA_DO_SONO_MS } from '../src/sono.js';

test('sono: só conta como sono o que passou do esperado mais a folga', () => {
  assert.equal(dormiu(20_000, 20_000), false);
  assert.equal(dormiu(20_000 + FOLGA_DO_SONO_MS + 1, 20_000), true);
  assert.equal(dormiu(900_000, 0), false, 'sem limite, não há o que comparar');
});

test('despertar: o tique atrasado diz quanto o Mac dormiu, e o seguinte volta a 0', () => {
  let t = 0;
  const sonoDesde = createDespertar({ intervaloMs: 60_000, agora: () => t });
  t = 61_000;
  assert.equal(sonoDesde(), 0, 'tique no ritmo');
  t += 904_000;
  assert.equal(sonoDesde(), 844_000, 'o despertar de 13/12, depois de 904 s');
  t += 60_000;
  assert.equal(sonoDesde(), 0);
});
