// test/permissao-motor.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPermissions } from '../src/permissions.js';
import { NEGADO, SEM_RESPOSTA, criarCanUseTool } from '../src/permissao-motor.js';

const BASE = { session_id: 's1', cwd: '/u/dev/loja', transcript_path: '/t.jsonl' };
const esperar = (ms = 20) => new Promise((resolve) => { setTimeout(resolve, ms); });

function montar() {
  // timeoutMs pequeno: prova que o pedido do motor não usa o tempo-limite dos hooks.
  const permissions = createPermissions({ timeoutMs: 5, onChange: () => {} });
  const pedidos = [];
  const canUseTool = criarCanUseTool({
    permissions,
    evento: (parcial) => ({ ...BASE, ...parcial }),
    aoPedir: (evento) => pedidos.push(evento),
  });
  return { permissions, pedidos, canUseTool };
}
const sinal = () => new AbortController().signal;

test('o pedido vira PermissionRequest da sessão e espera sem tempo-limite; Permitir devolve o input', async () => {
  const { permissions, pedidos, canUseTool } = montar();
  const decisao = canUseTool('Bash', { command: 'npm test' }, { signal: sinal(), toolUseID: 't1' });
  await esperar();
  assert.deepEqual(pedidos, [{ ...BASE, hook_event_name: 'PermissionRequest', tool_name: 'Bash', tool_input: { command: 'npm test' } }]);
  permissions.decide(permissions.forSession('s1')[0].id, 'allow');
  assert.deepEqual(await decisao, { behavior: 'allow', updatedInput: { command: 'npm test' } });
});

test('Negar volta com a mensagem que o SDK exige', async () => {
  const { permissions, canUseTool } = montar();
  const decisao = canUseTool('Write', { file_path: '/x' }, { signal: sinal() });
  await esperar(1);
  permissions.decide(permissions.forSession('s1')[0].id, 'deny');
  assert.deepEqual(await decisao, { behavior: 'deny', message: NEGADO });
});

test('pergunta respondida no painel chega com as respostas em updatedInput', async () => {
  const { permissions, canUseTool } = montar();
  const input = { questions: [{ question: 'Qual data?', header: 'Data', multiSelect: false, options: [{ label: 'Vencimento', description: '' }, { label: 'Pagamento', description: '' }] }] };
  const decisao = canUseTool('AskUserQuestion', input, { signal: sinal() });
  await esperar(1);
  permissions.decide(permissions.forSession('s1')[0].id, 'allow', { 'Qual data?': 'Vencimento' });
  const { behavior, updatedInput } = await decisao;
  assert.equal(behavior, 'allow');
  assert.deepEqual(updatedInput.answers, { 'Qual data?': 'Vencimento' });
  assert.deepEqual(updatedInput.questions, input.questions);
});

test('sinal abortado ou sessão encerrada: nega com motivo e nada fica travado', async () => {
  const { permissions, canUseTool } = montar();
  const controle = new AbortController();
  const abortada = canUseTool('Edit', { file_path: '/x' }, { signal: controle.signal });
  controle.abort();
  assert.deepEqual(await abortada, { behavior: 'deny', message: SEM_RESPOSTA });
  const encerrada = canUseTool('Edit', { file_path: '/y' }, { signal: sinal() });
  await esperar(1);
  permissions.cancelSession('s1');
  assert.deepEqual(await encerrada, { behavior: 'deny', message: SEM_RESPOSTA });
  assert.equal(permissions.size(), 0);
});

test('pedido de dentro de um subagente leva o agent_id', async () => {
  const { permissions, pedidos, canUseTool } = montar();
  const decisao = canUseTool('Bash', { command: 'ls' }, { signal: sinal(), agentID: 'ag-1' });
  await esperar(1);
  assert.equal(pedidos[0].agent_id, 'ag-1');
  permissions.cancelSession('s1');
  await decisao;
});

test('sinal já abortado: nega na hora, sem PermissionRequest no store nem pedido pendurado', async () => {
  const { permissions, pedidos, canUseTool } = montar();
  const controle = new AbortController();
  controle.abort();
  assert.deepEqual(await canUseTool('Bash', { command: 'ls' }, { signal: controle.signal }), { behavior: 'deny', message: SEM_RESPOSTA });
  assert.deepEqual(pedidos, []);
  assert.equal(permissions.size(), 0);
});

test('o motivo do pedido (decisionReason, a trava de leitura) vai ao evento e ao cartão', async () => {
  const { permissions, pedidos, canUseTool } = montar();
  const decisao = canUseTool('Bash', { command: 'docker ps' }, { signal: sinal(), decisionReason: 'docker não está na lista de leitura' });
  await esperar();
  assert.equal(pedidos[0].painel_motivo, 'docker não está na lista de leitura');
  const [cartao] = permissions.forSession('s1');
  assert.equal(cartao.motivo, 'docker não está na lista de leitura');
  permissions.decide(cartao.id, 'deny');
  await decisao;
});

test('sem decisionReason o cartão vem sem motivo', async () => {
  const { permissions, pedidos, canUseTool } = montar();
  const decisao = canUseTool('Bash', { command: 'ls' }, { signal: sinal() });
  await esperar();
  assert.equal('painel_motivo' in pedidos[0], false);
  assert.equal(permissions.forSession('s1')[0].motivo, null);
  permissions.decide(permissions.forSession('s1')[0].id, 'deny');
  await decisao;
});
