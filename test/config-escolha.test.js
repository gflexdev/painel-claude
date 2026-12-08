// test/config-escolha.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'painel-escolha-'));
process.env.PAINEL_DIR = dir;
const { CONFIG_FILE, PADROES_DE_PARTIDA, hostDeTeste, loadConfig, normalizeEscolha, saveEscolha } = await import('../src/config.js');

test('padrões de rede: sem a chave, os de partida; lista vazia fica vazia; entrada inválida sai; palavras em minúsculas', () => {
  assert.deepEqual(normalizeEscolha({}).padroesDeRede, PADROES_DE_PARTIDA);
  assert.deepEqual(PADROES_DE_PARTIDA, [{ padrao: 'oabrj', rede: 'oab-vpn' }, { padrao: 'onebeat|jaguar|hering', rede: 'onebeat-vpn' }]);
  assert.deepEqual(normalizeEscolha({ padroesDeRede: [] }).padroesDeRede, []);
  assert.deepEqual(normalizeEscolha({ padroesDeRede: [
    { padrao: ' OABRJ | Convenios ', rede: 'oab-vpn' },
    { padrao: 'oab.*', rede: 'x' },
    { padrao: 'a||b', rede: 'x' },
    { padrao: 'loja', rede: 'rede com espaço' },
    'nada',
  ] }).padroesDeRede, [{ padrao: 'oabrj|convenios', rede: 'oab-vpn' }]);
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

test('saveEscolha grava só as três chaves, sem mexer no resto, e o loadConfig as lê de volta', () => {
  const { token } = loadConfig();
  const salvo = saveEscolha({
    padroesDeRede: [{ padrao: 'loja', rede: 'loja-vpn' }],
    testesDeRede: { 'loja-vpn': 'db.loja:5432' },
    limiteDeSessoes: { mac: 3 },
    token: 'nao-pode',
  });
  assert.deepEqual(salvo.limiteDeSessoes, { mac: 3 });
  const gravado = JSON.parse(readFileSync(CONFIG_FILE, 'utf8'));
  assert.equal(gravado.token, token);
  assert.deepEqual(gravado.padroesDeRede, [{ padrao: 'loja', rede: 'loja-vpn' }]);
  assert.deepEqual(loadConfig().escolha.testesDeRede, { 'loja-vpn': 'db.loja:5432' });
});
