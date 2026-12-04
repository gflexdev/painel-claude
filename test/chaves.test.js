import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('lê a Chave de aparelho guardada pelo chave-aparelho.sh', async () => {
  const { readDeviceKey } = await import('../scripts/chaves.js');
  const dir = mkdtempSync(join(tmpdir(), 'chaves-'));
  writeFileSync(join(dir, 'relogio.env'), 'CF_ACCESS_CLIENT_ID=abc.access\nCF_ACCESS_CLIENT_SECRET=segredo-com-=-no-meio\n');
  assert.deepEqual(readDeviceKey('relogio', dir), { id: 'abc.access', secret: 'segredo-com-=-no-meio' });
});

test('sem arquivo, ou com campo faltando, não há chave', async () => {
  const { readDeviceKey } = await import('../scripts/chaves.js');
  const dir = mkdtempSync(join(tmpdir(), 'chaves-'));
  assert.equal(readDeviceKey('bancada', dir), null);
  writeFileSync(join(dir, 'vps-dev.env'), 'CF_ACCESS_CLIENT_ID=abc.access\n');
  assert.equal(readDeviceKey('vps-dev', dir), null);
});

test('recusa nome de aparelho desconhecido', async () => {
  const { readDeviceKey } = await import('../scripts/chaves.js');
  assert.throws(() => readDeviceKey('../config'), /aparelho/);
});

test('as constantes do relógio levam a Chave de aparelho, ou vazias sem ela', async () => {
  const { secretsSource } = await import('../scripts/relogio.js');
  const com = secretsSource({ url: 'https://x', token: 't', key: { id: 'abc.access', secret: 's"1' } });
  assert.match(com, /const CF_ID as String = "abc\.access";/);
  assert.match(com, /const CF_SECRET as String = "s\\"1";/);
  const sem = secretsSource({ url: 'https://x', token: 't' });
  assert.match(sem, /const CF_ID as String = "";/);
  assert.match(sem, /const CF_SECRET as String = "";/);
});
