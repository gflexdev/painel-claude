// src/ambiente.js
// O processo do `claude` aberto pelo motor roda pelo plano, nunca pela API. O `env` do Agent SDK SUBSTITUI o
// ambiente inteiro, então ele nasce de uma cópia do process.env sem chaves, tokens, URL própria nem provedor de
// nuvem. Como o bloco `env` do settings.json pode recolocar variáveis depois, o motor ainda confere a conta
// (accountInfo) antes do primeiro pedido e o `apiKeySource` do init.
export const VARIAVEIS_PROIBIDAS = Object.freeze([
  'ANTHROPIC_API_KEY',
  'ANTHROPIC_AUTH_TOKEN',
  'CLAUDE_CODE_OAUTH_TOKEN',
  'AWS_BEARER_TOKEN_BEDROCK',
  'ANTHROPIC_BASE_URL',
  'CLAUDE_CODE_USE_BEDROCK',
  'CLAUDE_CODE_USE_VERTEX',
  'CLAUDE_CODE_USE_FOUNDRY',
]);

/**
 * Ambiente do `claude` aberto pelo motor. `pastas` vão na frente do PATH (o launchd não tem o PATH do terminal).
 * PAINEL_MOTOR=1 faz os hooks do painel saírem na hora: o motor já manda os eventos dessa sessão.
 */
export function ambienteDoMotor(env, { pastas = [] } = {}) {
  const limpo = Object.fromEntries(Object.entries(env).filter(([nome, valor]) => valor !== undefined && !VARIAVEIS_PROIBIDAS.includes(nome)));
  return {
    ...limpo,
    PATH: [...pastas, env.PATH ?? '/usr/bin:/bin'].join(':'),
    CLAUDE_CODE_EMIT_SESSION_STATE_EVENTS: '1',
    PAINEL_MOTOR: '1',
  };
}

/** null = sem chave de API; senão o motivo para recusar a sessão. */
export function motivoDaChave(apiKeySource) {
  return apiKeySource && apiKeySource !== 'none'
    ? `a sessão abriu com uma chave de API (${apiKeySource}); o painel só usa o plano`
    : null;
}

/** Conta do `accountInfo()` → null se está no plano; senão o motivo para recusar a sessão. */
export function motivoForaDoPlano({ apiKeySource, apiProvider }) {
  return motivoDaChave(apiKeySource)
    ?? (apiProvider === 'firstParty' ? null : `a sessão abriu pelo provedor ${apiProvider ?? 'desconhecido'}; o painel só usa o plano`);
}
