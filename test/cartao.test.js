import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  acaoDoCartao, fazendoAgora, fraseDaFamilia, metaDoCartao, modeloCurto, tokensEmPalavras, vozDaFamilia,
} from '../public/cartao.js';

const AGORA = 10_000_000;
const sessao = (extra = {}) => ({ id: 'a', name: 'Deploy do site', status: 'working', detail: 'pensando', activity: 'think', ...extra });

test('modeloCurto: família e versão em minúscula, sem "claude-" nem data', () => {
  assert.equal(modeloCurto('claude-opus-5-5'), 'opus 5.5');
  assert.equal(modeloCurto('claude-sonnet-4-5-20250929'), 'sonnet 4.5');
  assert.equal(modeloCurto('claude-3-5-haiku-20241022'), 'haiku 3.5');
  assert.equal(modeloCurto('claude-opus-4-6[1m]'), 'opus 4.6');
  assert.equal(modeloCurto('claude-fable-5'), 'fable 5');
  assert.equal(modeloCurto('outro-modelo-x'), 'outro-modelo-x');
  assert.equal(modeloCurto(null), '');
});

test('tokensEmPalavras: "182 mil tokens", milhão no singular e no plural', () => {
  assert.equal(tokensEmPalavras(182_400), '182 mil tokens');
  assert.equal(tokensEmPalavras(54_100), '54 mil tokens');
  assert.equal(tokensEmPalavras(800), '800 tokens');
  assert.equal(tokensEmPalavras(1_250_000), '1,3 milhão de tokens');
  assert.equal(tokensEmPalavras(999_800), '1 milhão de tokens', 'não escreve "1000 mil"');
  assert.equal(tokensEmPalavras(2_500_000), '2,5 milhões de tokens');
  assert.equal(tokensEmPalavras(null), '');
  assert.equal(tokensEmPalavras(0), '');
});

test('metaDoCartao: "opus 5.5, 182 mil tokens"; o que falta sai', () => {
  assert.equal(metaDoCartao({ model: 'claude-opus-5-5', contextTokens: 182_400 }), 'opus 5.5, 182 mil tokens');
  assert.equal(metaDoCartao({ model: 'claude-sonnet-5-5' }), 'sonnet 5.5');
  assert.equal(metaDoCartao({ contextTokens: 23_400 }), '23 mil tokens');
  assert.equal(metaDoCartao({}), '');
});

test('acaoDoCartao: o verbo do pedido e as palavras do quadro Textos, em caixa de frase', () => {
  const pedido = (p) => sessao({ status: 'waiting', permission: { id: 'p', count: 1, ...p } });
  assert.equal(acaoDoCartao(pedido({ kind: 'permission', toolName: 'Bash' })), 'Aprovar comando');
  assert.equal(acaoDoCartao(pedido({ kind: 'permission', toolName: 'Bash', count: 2 })), 'Aprovar comando (2)');
  assert.equal(acaoDoCartao(pedido({ kind: 'permission', toolName: 'Edit' })), 'Aprovar');
  assert.equal(acaoDoCartao(pedido({ kind: 'question', toolName: 'AskUserQuestion' })), 'Responder');
  assert.equal(acaoDoCartao(pedido({ kind: 'plan', toolName: 'ExitPlanMode' })), 'Aprovar plano');
  assert.equal(acaoDoCartao(sessao({ status: 'idle', unseen: true })), 'Terminou, ver');
  assert.equal(acaoDoCartao(sessao({ status: 'idle' })), 'Parada');
  assert.equal(acaoDoCartao(sessao({ status: 'error' })), 'Deu erro');
  assert.equal(acaoDoCartao(sessao({ status: 'ended' })), 'Encerrada');
  assert.equal(acaoDoCartao(sessao({ activity: 'delegate' })), 'Delegando');
  assert.equal(acaoDoCartao(sessao({ activity: 'web' })), 'Na web');
  assert.equal(acaoDoCartao(sessao({ activity: 'write' })), 'Editando');
  assert.equal(acaoDoCartao(sessao({ activity: null })), 'Rodando');
  assert.equal(acaoDoCartao(sessao({ status: 'waiting', detail: 'esperando você' })), 'Esperando você');
});

test('fazendoAgora: o pedido em aberto vira frase', () => {
  const pedido = (p) => fazendoAgora(sessao({ status: 'waiting', permission: { id: 'p', count: 1, ...p } }), AGORA);
  assert.equal(pedido({ kind: 'permission', toolName: 'Bash', tool: 'Bash: npm run deploy -- --prod' }), 'Quer rodar: npm run deploy -- --prod');
  assert.equal(pedido({ kind: 'permission', toolName: 'Edit', tool: 'Edit Login.tsx' }), 'Quer editar Login.tsx');
  assert.equal(pedido({ kind: 'permission', toolName: 'WebFetch', tool: 'WebFetch www.postgresql.org' }), 'Quer abrir www.postgresql.org');
  assert.equal(pedido({ kind: 'permission', toolName: 'Estranha', tool: 'Estranha' }), 'Quer usar Estranha');
  assert.equal(pedido({ kind: 'question', toolName: 'AskUserQuestion' }), 'Tem uma pergunta para você');
  assert.equal(pedido({ kind: 'plan', toolName: 'ExitPlanMode' }), 'Tem um plano para você aprovar');
  assert.equal(pedido({ kind: 'permission', toolName: 'Bash', tool: 'Bash: npm test', agentType: 'test-runner' }), 'test-runner quer rodar: npm test');
});

test('fazendoAgora: rodando, pelo Subagente ou pela ferramenta', () => {
  const delegando = sessao({
    activity: 'delegate', subagentCount: 1, subagents: [{ id: 's', type: 'test-runner', status: 'working', activity: 'bash' }],
  });
  assert.equal(fazendoAgora(delegando, AGORA), 'Delegou para test-runner, que está rodando um comando');
  const esperando = { ...delegando, subagents: [{ ...delegando.subagents[0], status: 'waiting' }] };
  assert.equal(fazendoAgora(esperando, AGORA), 'Delegou para test-runner, que espera você');
  const dois = { ...delegando, subagentCount: 2, subagents: [...delegando.subagents, { id: 't', type: 'Explore', status: 'working', activity: 'read' }] };
  assert.equal(fazendoAgora(dois, AGORA), 'Delegou para test-runner e mais 1');
  assert.equal(fazendoAgora(sessao({ activity: 'web', detail: 'WebFetch www.postgresql.org' }), AGORA), 'Lendo www.postgresql.org');
  assert.equal(fazendoAgora(sessao({ activity: 'write', detail: 'Edit Login.tsx' }), AGORA), 'Editando Login.tsx');
  assert.equal(fazendoAgora(sessao({ activity: 'bash', detail: 'Bash: Roda os testes' }), AGORA), 'Rodando: Roda os testes');
  assert.equal(fazendoAgora(sessao({ activity: 'delegate', detail: 'Agente: Revisa o servidor' }), AGORA), 'Delegando: Revisa o servidor');
  assert.equal(fazendoAgora(sessao({ activity: 'mcp', detail: 'navigate (MCP)' }), AGORA), 'Usando navigate (MCP)');
  assert.equal(fazendoAgora(sessao(), AGORA), 'Pensando');
  assert.equal(fazendoAgora(sessao({ detail: 'compactando a conversa' }), AGORA), 'Compactando a conversa');
});

test('fazendoAgora: terminou, parada, erro, encerrada e sem sinal', () => {
  assert.equal(fazendoAgora(sessao({ status: 'idle', unseen: true, detail: 'terminou' }), AGORA), 'A resposta está pronta');
  assert.equal(fazendoAgora(sessao({ status: 'idle', detail: 'terminou' }), AGORA), 'Terminou e você já viu');
  assert.equal(fazendoAgora(sessao({ status: 'idle', detail: 'esperando novo pedido' }), AGORA), 'Esperando um pedido novo');
  assert.equal(fazendoAgora(sessao({ status: 'idle', detail: 'sessão aberta' }), AGORA), 'Aberta, sem pedido ainda');
  assert.equal(fazendoAgora(sessao({ status: 'error', detail: 'rate limit' }), AGORA), 'Parou com erro: rate limit');
  assert.equal(fazendoAgora(sessao({ status: 'error', detail: 'parou com erro' }), AGORA), 'Parou com erro');
  assert.equal(fazendoAgora(sessao({ status: 'ended', detail: 'encerrada' }), AGORA), 'A sessão fechou');
  assert.equal(fazendoAgora(sessao({ stale: true, lastEventAt: AGORA - 20 * 60_000 }), AGORA), 'Sem sinal há 20 min');
  assert.equal(fazendoAgora(sessao({ status: 'waiting', detail: 'permissão: Bash' }), AGORA), 'Quer usar Bash');
  assert.equal(fazendoAgora(sessao({ status: 'waiting', detail: 'pergunta para você' }), AGORA), 'Tem uma pergunta para você');
});

test('fraseDaFamilia: filhas, subagentes (com o tipo quando é um só) e quem espera você', () => {
  const m = (s) => ({ session: { status: 'working', subagentCount: 0, subagents: [], ...s } });
  const principal = m({ id: 'p', name: 'Painel de agentes', subagentCount: 1, subagents: [{ id: 'x', type: 'Explore' }] });
  assert.equal(fraseDaFamilia([principal, m({ id: 'f1', name: 'Widget' }), m({ id: 'f2', name: 'Login' })]), 'Com 2 filhas e 1 subagente Explore');
  assert.equal(fraseDaFamilia([m({ id: 'p' }), m({ id: 'f' })]), 'Com 1 filha');
  assert.equal(fraseDaFamilia([m({ id: 'p', subagentCount: 3 }), m({ id: 'f' })]), 'Com 1 filha e 3 subagentes');
  const esperando = m({ id: 'f', name: 'Widget do Mac', status: 'waiting', permission: { id: 'q' } });
  assert.equal(fraseDaFamilia([m({ id: 'p' }), esperando]), 'Com 1 filha. Widget do Mac espera você');
});

test('vozDaFamilia: a principal, ou a de dentro que precisa mais de você', () => {
  const m = (s) => ({ session: { status: 'working', ...s } });
  assert.equal(vozDaFamilia([m({ id: 'p' }), m({ id: 'f', status: 'idle' })]).id, 'p');
  assert.equal(vozDaFamilia([m({ id: 'p' }), m({ id: 'f', status: 'waiting' })]).id, 'f');
  assert.equal(vozDaFamilia([m({ id: 'p' }), m({ id: 'f' })]).id, 'p', 'no empate fica a principal');
});
