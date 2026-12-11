import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fraseDaLinha, metaDaLinha, modeloETokens, tempoCurto, tokensPorExtenso } from '../public/linha-sessao.js';

const T0 = 1_000_000_000;
const sessao = (status, extra = {}) => ({ id: 'a', name: 'A', status, since: T0, lastEventAt: T0, detail: '', ...extra });

test('tempo curto como no canvas: agora, "45 s", "3 min", "2 h", "3 d"', () => {
  assert.equal(tempoCurto(T0, T0 + 4_000), 'agora');
  assert.equal(tempoCurto(T0, T0 + 45_400), '45 s');
  assert.equal(tempoCurto(T0, T0 + 60_000), '1 min');
  assert.equal(tempoCurto(T0, T0 + 3 * 60_000 + 59_000), '3 min');
  assert.equal(tempoCurto(T0, T0 + 2 * 3_600_000 + 5 * 60_000), '2 h');
  assert.equal(tempoCurto(T0, T0 + 47 * 3_600_000), '47 h');
  assert.equal(tempoCurto(T0, T0 + 3 * 86_400_000), '3 d');
  // Relógio do aparelho atrás do servidor: nunca tempo negativo.
  assert.equal(tempoCurto(T0, T0 - 30_000), 'agora');
});

test('tokens por extenso: "182 mil tokens", milhão no singular e no plural', () => {
  assert.equal(tokensPorExtenso(182_400), '182 mil tokens');
  assert.equal(tokensPorExtenso(800), '800 tokens');
  assert.equal(tokensPorExtenso(1_250_000), '1,3 milhão de tokens');
  assert.equal(tokensPorExtenso(999_700), '1 milhão de tokens');
  assert.equal(tokensPorExtenso(2_000_000), '2 milhões de tokens');
  assert.equal(tokensPorExtenso(undefined), '');
  assert.equal(tokensPorExtenso(0), '');
});

test('meta: "opus 5.5, 182 mil tokens", e na Agora larga a Máquina e o projeto antes', () => {
  assert.equal(modeloETokens({ model: 'opus 5.5', contextTokens: 182_400 }), 'opus 5.5, 182 mil tokens');
  assert.equal(modeloETokens({ model: 'opus 5.5' }), 'opus 5.5');
  assert.equal(modeloETokens({}), '');
  assert.equal(metaDaLinha({ machine: '', project: 'loja-web', model: 'opus 5.5', contextTokens: 182_400 }), 'loja-web, opus 5.5, 182 mil tokens');
  assert.equal(metaDaLinha({ machine: 'vps-dev', project: 'api', model: 'sonnet 5.5', contextTokens: 54_100 }), 'vps-dev, api, sonnet 5.5, 54 mil tokens');
});

test('frase do pedido em aberto: o que quer, com maiúscula; o de um Subagente começa por ele', () => {
  const pede = (permission) => fraseDaLinha(sessao('waiting', { permission }), T0);
  assert.equal(pede({ kind: 'permission', toolName: 'Bash', tool: 'Bash: npm run deploy -- --prod' }), 'Quer rodar: npm run deploy -- --prod');
  assert.equal(pede({ kind: 'permission', toolName: 'Edit', tool: 'Edit Login.tsx' }), 'Quer editar Login.tsx');
  assert.equal(pede({ kind: 'permission', toolName: 'WebFetch', tool: 'WebFetch www.postgresql.org' }), 'Quer abrir www.postgresql.org');
  assert.equal(pede({ kind: 'permission', toolName: 'mcp__chrome__navigate', tool: 'navigate (MCP)' }), 'Quer usar o conector navigate');
  assert.equal(pede({ kind: 'permission', toolName: 'Agent', tool: 'Agente: Revisa o servidor' }), 'Quer chamar um Subagente: Revisa o servidor');
  assert.equal(pede({ kind: 'permission', toolName: 'Foo', tool: 'Foo' }), 'Quer usar Foo');
  assert.equal(pede({ kind: 'question', toolName: 'AskUserQuestion', tool: 'AskUserQuestion' }), 'Tem uma pergunta para você');
  assert.equal(pede({ kind: 'plan', toolName: 'ExitPlanMode', tool: 'ExitPlanMode' }), 'Quer seguir um plano');
  assert.equal(pede({ kind: 'permission', toolName: 'Bash', tool: 'Bash: npm test', agentType: 'test-runner' }), 'test-runner quer rodar: npm test');
});

test('frase de quem espera sem o pedido na lista (só o aviso do Claude): lida do texto do servidor', () => {
  const espera = (detail) => fraseDaLinha(sessao('waiting', { detail }), T0);
  assert.equal(espera('permissão: Bash: Publica o site em produção'), 'Quer rodar: Publica o site em produção');
  assert.equal(espera('permissão: Bash'), 'Quer rodar');
  assert.equal(espera('pergunta para você'), 'Tem uma pergunta para você');
  assert.equal(espera('plano para aprovar'), 'Quer seguir um plano');
  assert.equal(espera('esperando você'), 'Esperando você');
  assert.equal(espera('test-runner pede permissão: Bash: npm test'), 'test-runner quer rodar: npm test');
});

test('frase de quem roda: o verbo no gerúndio e o objeto, como "Lendo www.postgresql.org"', () => {
  const roda = (detail, extra) => fraseDaLinha(sessao('working', { detail, ...extra }), T0);
  assert.equal(roda('WebFetch www.postgresql.org'), 'Lendo www.postgresql.org');
  assert.equal(roda('Read state.js'), 'Lendo state.js');
  assert.equal(roda('Edit Login.tsx'), 'Editando Login.tsx');
  assert.equal(roda('Write novo.md'), 'Editando novo.md');
  assert.equal(roda('Grep TODO'), 'Procurando TODO');
  assert.equal(roda('WebSearch postgres 17'), 'Buscando postgres 17');
  assert.equal(roda('Bash: Roda os testes do carrinho'), 'Roda os testes do carrinho');
  assert.equal(roda('fetch (MCP)'), 'Usando o conector fetch');
  assert.equal(roda('Agente: Acha onde o estado é salvo'), 'Chamando um Subagente: Acha onde o estado é salvo');
  assert.equal(roda('pensando'), 'Pensando');
  assert.equal(roda('compactando a conversa'), 'Compactando a conversa');
  assert.equal(roda(''), '');
});

test('delegando: "Delegou para test-runner", e "e mais 1" com dois Subagentes trabalhando', () => {
  const sub = (type, status = 'working') => ({ id: type, type, status });
  const delega = (subagents) => fraseDaLinha(sessao('working', { activity: 'delegate', detail: 'test-runner: Bash: npm test', subagents }), T0);
  assert.equal(delega([sub('test-runner')]), 'Delegou para test-runner');
  assert.equal(delega([sub('Explore'), sub('code-reviewer')]), 'Delegou para Explore e mais 1');
  assert.equal(delega([sub('Explore', 'done'), sub('code-reviewer')]), 'Delegou para code-reviewer');
  // Todos já acabaram: volta ao texto do servidor.
  assert.equal(fraseDaLinha(sessao('working', { activity: 'delegate', detail: 'delegando para Explore', subagents: [sub('Explore', 'done')] }), T0),
    'Delegando para Explore');
});

test('terminou, parada, erro, encerrada e sem sinal', () => {
  assert.equal(fraseDaLinha(sessao('idle', { unseen: true, detail: 'terminou' }), T0), 'Terminou, falta você ver');
  assert.equal(fraseDaLinha(sessao('idle', { detail: 'terminou' }), T0), 'Terminou e você já viu');
  assert.equal(fraseDaLinha(sessao('idle', { detail: 'esperando novo pedido' }), T0), 'Esperando um novo pedido');
  assert.equal(fraseDaLinha(sessao('idle', { detail: 'sessão aberta' }), T0), 'Aberta, sem pedido ainda');
  assert.equal(fraseDaLinha(sessao('error', { detail: 'limite de uso atingido' }), T0), 'Limite de uso atingido');
  assert.equal(fraseDaLinha(sessao('error'), T0), 'Parou com erro');
  assert.equal(fraseDaLinha(sessao('ended', { detail: 'encerrada' }), T0), 'Encerrada');
  assert.equal(fraseDaLinha(sessao('working', { stale: true, lastEventAt: T0, detail: 'Read a.js' }), T0 + 16 * 60_000), 'Sem sinal há 16 min');
});
