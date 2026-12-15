// test/mascara.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { arquivoDeSegredo, mascarar } from '../src/mascara.js';

test('formatos conhecidos de segredo viram ••••', () => {
  assert.equal(mascarar('chave sk-ant-api03-AbC_d-123xyz no fim'), 'chave •••• no fim');
  assert.equal(mascarar('ghp_1234567890abcdefghijABCDEFGHIJ0123'), '••••');
  assert.equal(mascarar('github_pat_11ABCDEFG0_abcdefXYZ123'), '••••');
  assert.equal(mascarar('aws AKIAIOSFODNN7EXAMPLE ok'), 'aws •••• ok');
  assert.equal(mascarar('slack xoxb-123-456-abcDEF'), 'slack ••••');
  assert.equal(mascarar('curl -H "Authorization: Bearer eyJhbGc.iOiJ.IUzI1"'), 'curl -H "Authorization: Bearer ••••"');
  assert.equal(mascarar('url postgres://app:s3nh4@db.local:5432/x'), 'url postgres://app:••••@db.local:5432/x');
  assert.equal(mascarar('redis://:pw123@h:6379'), 'redis://:••••@h:6379');
  assert.equal(mascarar('auth: bearer abc.def'), 'auth: bearer ••••');
  const pem = 'antes\n-----BEGIN RSA PRIVATE KEY-----\nMIIEow\nIBAAKC\n-----END RSA PRIVATE KEY-----\ndepois';
  assert.equal(mascarar(pem), 'antes\n••••\ndepois');
  assert.equal(mascarar('-----BEGIN OPENSSH PRIVATE KEY-----\nb3Blbn'), '••••', 'PEM cortado no meio');
});

test('NOME=valor com nome de segredo: o nome fica e o valor some', () => {
  assert.equal(mascarar('GITHUB_TOKEN=abc123'), 'GITHUB_TOKEN=••••');
  assert.equal(mascarar('export AWS_SECRET_ACCESS_KEY="x y z"'), 'export AWS_SECRET_ACCESS_KEY=••••');
  assert.equal(mascarar('PGPASSWORD=s3nh4 psql -h db'), 'PGPASSWORD=•••• psql -h db');
  assert.equal(mascarar('DB_SENHA=abc'), 'DB_SENHA=••••');
  assert.equal(mascarar('db_pass=abc'), 'db_pass=••••');
  assert.equal(mascarar('apiKey=abc'), 'apiKey=••••');
  assert.equal(mascarar('authtoken=abc'), 'authtoken=••••');
  assert.equal(mascarar('spring.datasource.password=s3cr3t'), 'spring.datasource.password=••••');
  assert.equal(mascarar('  PASSWORD = abc'), '  PASSWORD = ••••');
  assert.equal(mascarar('PORT=3000\nNODE_ENV=dev'), 'PORT=3000\nNODE_ENV=dev');
  // Código de um diff: a comparação e a atribuição no meio da linha ficam.
  assert.equal(mascarar('if (a.key === b) { const passos = lista; }'), 'if (a.key === b) { const passos = lista; }');
});

test('falso positivo aceito: KEY= que não era segredo fica escondido', () => {
  assert.equal(mascarar('SORT_KEY=nome'), 'SORT_KEY=••••');
});

test('arquivo de segredo: .env*, *.pem, *.key, credentials*, segredos.json', () => {
  for (const caminho of ['/p/.env', '/p/.env.local', 'certs/a.pem', '/x/server.key', '/u/.aws/credentials', 'credentials.json', '/c/dbs/segredos.json']) {
    assert.equal(arquivoDeSegredo(caminho), true, caminho);
  }
  for (const caminho of ['/p/env.js', '/p/keys.md', '/p/README.md', undefined]) assert.equal(arquivoDeSegredo(caminho), false, caminho);
});
