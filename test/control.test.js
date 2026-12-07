import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createControl } from '../src/control.js';

function fakeControl() {
  const calls = [];
  const run = async (bin, args, options) => {
    calls.push({ bin, args, cwd: options.cwd });
    return { stdout: '', stderr: '' };
  };
  return { control: createControl({ bin: '/bin/claude', run }), calls };
}

test('stop e rm usam só o id curto de segundo plano, validado', async () => {
  const { control, calls } = fakeControl();
  await control.stopJob('7c5dcf5d');
  await control.removeJob('7c5dcf5d');
  assert.deepEqual(calls.map((c) => c.args), [['stop', '7c5dcf5d'], ['rm', '7c5dcf5d']]);
  assert.throws(() => control.stopJob('--all'), /inválido/);
  assert.throws(() => control.removeJob('a b'), /inválido/);
  assert.equal(calls.length, 2);
});

test('sem o claude, nada roda e a mensagem explica', async () => {
  const control = createControl({ bin: null, run: async () => { throw new Error('não devia rodar'); } });
  assert.equal(control.available(), false);
  assert.throws(() => control.stopJob('7c5dcf5d'), /não achei o comando claude/);
});

test('control.js não manda sinais a processos nem usa shell', () => {
  const source = readFileSync(new URL('../src/control.js', import.meta.url), 'utf8');
  const code = source.split('\n').filter((line) => !line.trim().startsWith('//')).join('\n');
  assert.doesNotMatch(code, /process\.kill|SIGTERM|SIGKILL|\bspawn\(|[^.\w]exec\(|shell:\s*true/);
});
