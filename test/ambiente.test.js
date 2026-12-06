import { test } from 'node:test';
import assert from 'node:assert/strict';
import { VARIAVEIS_PROIBIDAS, ambienteDoMotor, motivoDaChave, motivoForaDoPlano } from '../src/ambiente.js';

test('tira chaves e provedores, põe as marcas do motor e junta pastas ao PATH, sem mexer no original', () => {
  const env = Object.fromEntries([...VARIAVEIS_PROIBIDAS.map((nome) => [nome, 'x']), ['HOME', '/u'], ['PATH', '/usr/bin'], ['CLAUDE_CODE_DEBUG', '1']]);
  const pronto = ambienteDoMotor(env, { pastas: ['/opt/node/bin', '/u/.local/bin'] });
  VARIAVEIS_PROIBIDAS.forEach((nome) => assert.equal(nome in pronto, false, nome));
  assert.equal(pronto.HOME, '/u');
  assert.equal(pronto.CLAUDE_CODE_DEBUG, '1');
  assert.equal(pronto.PATH, '/opt/node/bin:/u/.local/bin:/usr/bin');
  assert.equal(pronto.CLAUDE_CODE_EMIT_SESSION_STATE_EVENTS, '1');
  assert.equal(pronto.PAINEL_MOTOR, '1');
  assert.equal(env.ANTHROPIC_API_KEY, 'x');
});

test('a lista cobre chave, token, URL e os três provedores de nuvem', () => {
  ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_OAUTH_TOKEN', 'AWS_BEARER_TOKEN_BEDROCK', 'ANTHROPIC_BASE_URL',
    'CLAUDE_CODE_USE_BEDROCK', 'CLAUDE_CODE_USE_VERTEX', 'CLAUDE_CODE_USE_FOUNDRY']
    .forEach((nome) => assert.ok(VARIAVEIS_PROIBIDAS.includes(nome), nome));
});

test('só o plano passa: chave de API ou outro provedor dão o motivo', () => {
  assert.equal(motivoForaDoPlano({ apiKeySource: 'none', apiProvider: 'firstParty' }), null);
  assert.equal(motivoForaDoPlano({ apiProvider: 'firstParty' }), null);
  assert.match(motivoForaDoPlano({ apiKeySource: 'ANTHROPIC_API_KEY', apiProvider: 'firstParty' }), /chave de API/);
  assert.match(motivoForaDoPlano({ apiKeySource: 'none', apiProvider: 'bedrock' }), /bedrock/);
  assert.match(motivoForaDoPlano({ apiKeySource: 'none' }), /desconhecido/);
  assert.equal(motivoDaChave('none'), null);
  assert.equal(motivoDaChave(undefined), null);
  assert.match(motivoDaChave('apiKeyHelper'), /apiKeyHelper/);
});
