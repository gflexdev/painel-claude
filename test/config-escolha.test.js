// test/config-escolha.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'painel-escolha-'));
process.env.PAINEL_DIR = dir;
const { CONFIG_FILE, hostDeTeste, loadConfig, normalizeEscolha, saveEscolha } = await import('../src/config.js');

test('a rede pelo caminho saiu (#235): o padroesDeRede antigo do config.json é ignorado', () => {
  assert.deepEqual(Object.keys(normalizeEscolha({ padroesDeRede: [{ padrao: 'oabrj', rede: 'oab-vpn' }] })), ['testesDeRede', 'limiteDeSessoes']);
});

test('teste de rede: só nome DNS ou IPv4 com porta de 1 a 65535; internet nunca é testada', () => {
  assert.deepEqual(hostDeTeste('db.hml.exemplo.org:3306'), { host: 'db.hml.exemplo.org', porta: 3306 });
  assert.deepEqual(hostDeTeste(' 10.0.0.5:22 '), { host: '10.0.0.5', porta: 22 });
  for (const ruim of ['db:0', 'db:65536', 'db', ':22', 'db;rm -rf ~:22', '$(id):22', "db'x:22", '-db:22', 'db:22x', 42, null]) {
    assert.equal(hostDeTeste(ruim), null, String(ruim));
  }
  const testes = { 'oab-vpn': ' db.oab:3306 ', internet: 'x.com:443', 'onebeat-vpn': 'nada', 'rede ruim': 'a:1' };
  assert.deepEqual(normalizeEscolha({ testesDeRede: testes }).testesDeRede, { 'oab-vpn': 'db.oab:3306' });
});

test('limite de sessões: inteiro de 1 a 50 por nome de máquina', () => {
  const limites = { mac: 4, 'vps-dev': 6, zero: 0, muito: 51, meio: 2.5, texto: '3', '-x': 3 };
  assert.deepEqual(normalizeEscolha({ limiteDeSessoes: limites }).limiteDeSessoes, { mac: 4, 'vps-dev': 6 });
});

test('saveEscolha grava só as duas chaves, tira o padroesDeRede antigo, não mexe no resto, e o loadConfig as lê de volta', () => {
  const { token } = loadConfig();
  writeFileSync(CONFIG_FILE, JSON.stringify({ ...JSON.parse(readFileSync(CONFIG_FILE, 'utf8')), padroesDeRede: [{ padrao: 'loja', rede: 'loja-vpn' }] }));
  const salvo = saveEscolha({
    padroesDeRede: [{ padrao: 'loja', rede: 'loja-vpn' }],
    testesDeRede: { 'loja-vpn': 'db.loja:5432' },
    limiteDeSessoes: { mac: 3 },
    token: 'nao-pode',
  });
  assert.deepEqual(salvo.limiteDeSessoes, { mac: 3 });
  const gravado = JSON.parse(readFileSync(CONFIG_FILE, 'utf8'));
  assert.equal(gravado.token, token);
  assert.equal('padroesDeRede' in gravado, false);
  assert.deepEqual(loadConfig().escolha.testesDeRede, { 'loja-vpn': 'db.loja:5432' });
});
