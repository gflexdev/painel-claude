import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ligarMotor, MOTOR_DESLIGADO } from '../src/ligar-motor.js';

const sdkFalso = async () => ({ query: () => {}, getSessionMessages: async () => [] });

test('painel.db corrompido desliga só o motor e registra o motivo', async (t) => {
  const pasta = mkdtempSync(join(tmpdir(), 'ligar-motor-'));
  t.after(() => rmSync(pasta, { recursive: true, force: true }));
  const arquivo = join(pasta, 'painel.db');
  writeFileSync(arquivo, 'isto não é um banco SQLite, só texto qualquer para corromper o arquivo');
  const erros = [];
  const { banco, motor } = await ligarMotor({ arquivo, carregarSdk: sdkFalso, onErro: (contexto) => erros.push(contexto) });
  assert.equal(banco, null);
  assert.equal(motor, MOTOR_DESLIGADO);
  assert.equal(motor.disponivel(), false);
  assert.equal(motor.conhece('qualquer'), false);
  assert.equal(await motor.fonteDeComandos('qualquer'), null);
  assert.deepEqual(erros, ['motor desligado']);
});

test('SDK que não carrega desliga só o motor', async () => {
  const erros = [];
  const { banco, motor, query } = await ligarMotor({
    arquivo: ':memory:',
    carregarSdk: async () => { throw new Error('Cannot find package'); },
    onErro: (contexto, erro) => erros.push(`${contexto}: ${erro.message}`),
  });
  assert.equal(banco, null);
  assert.equal(query, null);
  assert.equal(motor, MOTOR_DESLIGADO);
  assert.deepEqual(erros, ['motor desligado: Cannot find package']);
});

test('com banco e SDK bons, liga o motor de verdade', async () => {
  const { banco, motor, query } = await ligarMotor({ arquivo: ':memory:', carregarSdk: sdkFalso, onErro: () => {}, claudePath: '/bin/claude' });
  assert.notEqual(motor, MOTOR_DESLIGADO);
  assert.equal(typeof query, 'function');
  assert.equal(motor.disponivel(), true);
  banco.fechar();
});
