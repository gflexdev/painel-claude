// test/carga-runner.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRunner } from '../src/carga-rotas.js';

const MAC = { id: 'mac', tipo: 'mac' };

test('runner: a falha leva o código de saída e o stderr inteiro, e a mensagem segue a de sempre', async (t) => {
  const pasta = mkdtempSync(join(tmpdir(), 'runner-'));
  t.after(() => rmSync(pasta, { recursive: true, force: true }));
  const run = createRunner({ controlDir: join(pasta, 'ssh') });
  assert.equal(await run(MAC, 'echo ok', { timeout: 5000 }), 'ok\n');
  const erro = await run(MAC, 'echo um >&2; echo dois >&2; echo tres >&2; exit 3', { timeout: 5000 }).catch((e) => e);
  assert.equal(erro.message, 'dois tres', 'a Carga segue mostrando as 2 últimas linhas');
  assert.equal(erro.codigo, 3);
  assert.equal(erro.stderr, 'um\ndois\ntres\n');
  assert.equal(erro.maquina, 'mac', 'o log sabe de qual máquina foi a leitura');
  assert.ok(Number.isInteger(erro.ms) && erro.ms >= 0, 'e quanto demorou');
  const lento = await run(MAC, 'sleep 2', { timeout: 100 }).catch((e) => e);
  assert.equal(lento.message, 'demorou demais para responder');
  assert.equal(lento.codigo, null, 'quem foi morto pelo tempo não tem código');
});

test('runner: a leitura que levou bem mais que o próprio limite pegou o Mac dormindo', async (t) => {
  const pasta = mkdtempSync(join(tmpdir(), 'runner-'));
  t.after(() => rmSync(pasta, { recursive: true, force: true }));
  // O relógio pula 15 min entre o começo e o fim, como no despertar do Mac.
  const marcas = [0, 900_000];
  const run = createRunner({ controlDir: join(pasta, 'ssh'), agora: () => marcas.shift() ?? 900_000 });
  const erro = await run(MAC, 'exit 1', { timeout: 20_000 }).catch((e) => e);
  assert.equal(erro.dormiu, true);
  assert.equal(erro.message, 'o Mac dormiu durante a leitura');
  assert.equal(erro.ms, 900_000);
});
