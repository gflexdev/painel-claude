// O display é C++ e não roda no node; aqui só se confere que a régua das barras da Carga no display usa o mesmo
// limite de processador de src/carga-nivel.js. A pior Máquina o display já recebe pronta (data.pior).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LIMITES } from '../src/carga-nivel.js';

const fonte = readFileSync(new URL('../firmware/src/app/carga.h', import.meta.url), 'utf8');

test('a barra normal do display cresce até o mesmo limite de processador alto do servidor', () => {
  const achado = fonte.match(/constexpr float kProcAlta = ([\d.]+)f;/);
  assert.ok(achado, 'kProcAlta não encontrado em firmware/src/app/carga.h');
  assert.equal(Number(achado[1]), LIMITES.cpu.alta);
});
