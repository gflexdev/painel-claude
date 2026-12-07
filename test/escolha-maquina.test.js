// test/escolha-maquina.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { maquinasDaEscolha } from '../src/escolha-maquina.js';

test('maquinasDaEscolha: o Mac e as VPSs cujo nome também vale nas sessões remotas ([a-z0-9-])', () => {
  const maquinas = [
    { id: 'mac', nome: 'Mac', tipo: 'mac' },
    { id: 'vps-dev', nome: 'vps-dev', tipo: 'linux', ssh: 'vps-dev' },
    { id: 'VPS_Velha', nome: 'VPS_Velha', tipo: 'linux', ssh: 'velha' },
    { id: 'vps.2', nome: 'vps.2', tipo: 'linux', ssh: 'vps2' },
  ];
  assert.deepEqual(maquinasDaEscolha(maquinas).map((m) => m.id), ['mac', 'vps-dev']);
});
