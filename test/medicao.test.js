import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diferenca, retratoDoResult } from '../src/medicao.js';

const uso = (entrada, saida, cacheLido, cacheGravado, costUSD) => ({
  inputTokens: entrada, outputTokens: saida, cacheReadInputTokens: cacheLido, cacheCreationInputTokens: cacheGravado, costUSD,
});

test('retrato soma os modelos e usa o custo acumulado do result', () => {
  const retrato = retratoDoResult({
    total_cost_usd: 0.5,
    modelUsage: { 'claude-opus-5-5': uso(100, 20, 1000, 50, 0.4), 'claude-haiku-5-5': uso(10, 5, 0, 0, 0.1) },
  });
  const { porModelo, ...soma } = retrato;
  assert.deepEqual(soma, { custo: 0.5, entrada: 110, cacheLido: 1000, cacheGravado: 50, saida: 25 });
  assert.deepEqual(porModelo['claude-haiku-5-5'], { custo: 0.1, entrada: 10, cacheLido: 0, cacheGravado: 0, saida: 5 });
});

test('result sem números vira zeros', () => {
  assert.deepEqual(retratoDoResult({}), { custo: 0, entrada: 0, cacheLido: 0, cacheGravado: 0, saida: 0, porModelo: {} });
});

test('o turno é a diferença para o acumulado anterior', () => {
  const antes = { custo: 0.3, entrada: 100, cacheLido: 1000, cacheGravado: 50, saida: 20 };
  const agora = { custo: 0.5, entrada: 150, cacheLido: 2500, cacheGravado: 80, saida: 45 };
  assert.deepEqual(diferenca(agora, antes), { custo: 0.2, entrada: 50, cacheLido: 1500, cacheGravado: 30, saida: 25 });
});

test('sem turno anterior, o turno vale o acumulado (só os campos da medição)', () => {
  const agora = { custo: 0.5, entrada: 150, cacheLido: 0, cacheGravado: 0, saida: 45, porModelo: { x: {} } };
  assert.deepEqual(diferenca(agora, null), { custo: 0.5, entrada: 150, cacheLido: 0, cacheGravado: 0, saida: 45 });
});

test('acumulado menor que antes (um /clear zerou a conta): o turno vale o próprio acumulado', () => {
  const antes = { custo: 0.9, entrada: 900, cacheLido: 9000, cacheGravado: 90, saida: 90 };
  const agora = { custo: 0.1, entrada: 100, cacheLido: 1000, cacheGravado: 10, saida: 10 };
  assert.deepEqual(diferenca(agora, antes), agora);
});
