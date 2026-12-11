import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  acaoDoCartao, fazendoAgora, fraseDaFamilia, metaDoCartao, vozDaFamilia,
} from '../public/cartao.js';
import { fraseDaLinha } from '../public/linha-sessao.js';

const AGORA = 10_000_000;
const sessao = (extra = {}) => ({ id: 'a', name: 'Deploy do site', status: 'working', detail: 'pensando', activity: 'think', ...extra });

test('metaDoCartao: "opus 5.5, 182 mil tokens" (o servidor já manda o modelo curto); o que falta sai', () => {
  assert.equal(metaDoCartao({ model: 'opus 5.5', contextTokens: 182_400 }), 'opus 5.5, 182 mil tokens');
  assert.equal(metaDoCartao({ model: 'sonnet 5.5' }), 'sonnet 5.5');
  assert.equal(metaDoCartao({ contextTokens: 23_400 }), '23 mil tokens');
  assert.equal(metaDoCartao({}), '');
  assert.equal(metaDoCartao({ modo: 'investigacao', model: 'opus 5.5', contextTokens: 182_400 }), 'Investigação · opus 5.5, 182 mil tokens');
  assert.equal(metaDoCartao({ modo: 'livre' }), 'Livre');
  assert.equal(metaDoCartao({ modo: 'publicacao', model: 'sonnet 5.5' }), 'Publicação · sonnet 5.5');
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
  assert.equal(acaoDoCartao(sessao({ status: 'idle', estadoDemanda: 'sua-vez' })), 'Sua vez, ver');
  assert.equal(acaoDoCartao(sessao({ activity: 'delegate' })), 'Delegando');
  assert.equal(acaoDoCartao(sessao({ activity: 'web' })), 'Na web');
  assert.equal(acaoDoCartao(sessao({ activity: 'write' })), 'Editando');
  assert.equal(acaoDoCartao(sessao({ activity: null })), 'Rodando');
  assert.equal(acaoDoCartao(sessao({ status: 'waiting', detail: 'esperando você' })), 'Esperando você');
});

test('fazendoAgora: quem delegou diz o que o Subagente faz', () => {
  const delegando = sessao({
    activity: 'delegate', subagentCount: 1, subagents: [{ id: 's', type: 'test-runner', status: 'working', activity: 'bash' }],
  });
  assert.equal(fazendoAgora(delegando, AGORA), 'Delegou para test-runner, que está rodando um comando');
  const esperando = { ...delegando, subagents: [{ ...delegando.subagents[0], status: 'waiting' }] };
  assert.equal(fazendoAgora(esperando, AGORA), 'Delegou para test-runner, que espera você');
  const dois = { ...delegando, subagentCount: 2, subagents: [...delegando.subagents, { id: 't', type: 'Explore', status: 'working', activity: 'read' }] };
  assert.equal(fazendoAgora(dois, AGORA), 'Delegou para test-runner e mais 1');
});

test('fazendoAgora: fora a delegação, a mesma frase da linha da Agora', () => {
  const casos = [
    sessao({ status: 'waiting', permission: { id: 'p', kind: 'permission', toolName: 'Bash', tool: 'Bash: npm run deploy' } }),
    sessao({ activity: 'web', detail: 'WebFetch www.postgresql.org' }),
    sessao({ status: 'idle', unseen: true, detail: 'terminou' }),
    sessao({ status: 'idle', detail: 'terminou' }),
    sessao({ stale: true, lastEventAt: AGORA - 20 * 60_000 }),
    sessao({ activity: 'delegate', detail: 'Agente: Revisa o servidor' }),
  ];
  casos.forEach((caso) => assert.equal(fazendoAgora(caso, AGORA), fraseDaLinha(caso, AGORA)));
  assert.equal(fazendoAgora(casos[0], AGORA), 'Quer rodar: npm run deploy');
  assert.equal(fazendoAgora(casos[1], AGORA), 'Lendo www.postgresql.org');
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
