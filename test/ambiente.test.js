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

test('PATH vazio não termina em dois-pontos', () => {
  assert.equal(ambienteDoMotor({ PATH: '' }, { pastas: ['/a'] }).PATH, '/a:/usr/bin:/bin');
});

test('a lista cobre chave, token, URL e os três provedores de nuvem', () => {
  ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_OAUTH_TOKEN', 'AWS_BEARER_TOKEN_BEDROCK', 'ANTHROPIC_BASE_URL',
    'CLAUDE_CODE_USE_BEDROCK', 'CLAUDE_CODE_USE_VERTEX', 'CLAUDE_CODE_USE_FOUNDRY',
    'CLAUDE_CODE_USE_ANTHROPIC_AWS', 'CLAUDE_CODE_USE_ANTHROPIC_GOOGLE_CLOUD', 'CLAUDE_CODE_USE_MANTLE', 'CLAUDE_CODE_USE_GATEWAY',
    'ANTHROPIC_PROFILE', 'ANTHROPIC_IDENTITY_TOKEN', 'ANTHROPIC_IDENTITY_TOKEN_FILE', 'ANTHROPIC_FEDERATION_RULE_ID',
    'CLAUDE_CODE_API_KEY_FILE_DESCRIPTOR', 'CLAUDE_CODE_OAUTH_TOKEN_FILE_DESCRIPTOR', 'ANTHROPIC_UNIX_SOCKET']
    .forEach((nome) => assert.ok(VARIAVEIS_PROIBIDAS.includes(nome), nome));
});

test('só o plano passa: chave de API ou outro provedor dão o motivo', () => {
  const plano = { apiKeySource: 'none', apiProvider: 'firstParty', tokenSource: 'claude.ai' };
  assert.equal(motivoForaDoPlano(plano), null);
  assert.equal(motivoForaDoPlano({ apiProvider: 'firstParty', tokenSource: 'claude.ai' }), null);
  assert.equal(motivoForaDoPlano({ apiProvider: 'firstParty', subscriptionType: 'x' }), null);
  assert.match(motivoForaDoPlano({ apiProvider: 'firstParty', tokenSource: 'CLAUDE_CODE_OAUTH_TOKEN' }), /outro login \(CLAUDE_CODE_OAUTH_TOKEN\)/);
  assert.match(motivoForaDoPlano({ ...plano, apiKeySource: 'ANTHROPIC_API_KEY' }), /chave de API/);
  assert.match(motivoForaDoPlano({ ...plano, apiProvider: 'bedrock' }), /bedrock/);
  assert.match(motivoForaDoPlano({ ...plano, apiProvider: undefined }), /desconhecido/);
  ['ANTHROPIC_AUTH_TOKEN', 'profile', 'apiKeyHelper', 'none']
    .forEach((tokenSource) => assert.match(motivoForaDoPlano({ ...plano, tokenSource }), new RegExp(`outro login \\(${tokenSource}\\)`)));
  assert.equal(motivoDaChave('none'), null);
  assert.equal(motivoDaChave(undefined), null);
  assert.match(motivoDaChave('apiKeyHelper'), /apiKeyHelper/);
});
