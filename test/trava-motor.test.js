// test/trava-motor.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TEMPO_DO_GANCHO_S, ganchosDaTrava } from '../src/trava-motor.js';

function montar(modoInicial = 'investigacao') {
  let modo = modoInicial;
  const recusas = [];
  const ganchos = ganchosDaTrava({ modoDe: () => modo, aoRecusar: (nome, input) => recusas.push([nome, input]) });
  const ferramenta = (tool_name, tool_input) => ganchos.PreToolUse[0].hooks[0]({ hook_event_name: 'PreToolUse', tool_name, tool_input }, 'tu-1', { signal: new AbortController().signal });
  const skill = (command) => ganchos.PreSkillShellCommand[0].hooks[0]({ hook_event_name: 'PreSkillShellCommand', tool_name: 'Bash', tool_input: { command } }, undefined, { signal: new AbortController().signal });
  return { ganchos, ferramenta, skill, recusas, trocar: (novo) => { modo = novo; } };
}
const permissao = (saida) => saida.hookSpecificOutput?.permissionDecision ?? null;

test('matchers com tempo e onFailure block, nos dois eventos', () => {
  const { ganchos } = montar();
  for (const evento of ['PreToolUse', 'PreSkillShellCommand']) {
    assert.equal(ganchos[evento].length, 1);
    assert.equal(ganchos[evento][0].timeout, TEMPO_DO_GANCHO_S);
    assert.equal(ganchos[evento][0].onFailure, 'block');
    assert.equal('matcher' in ganchos[evento][0], false, 'sem matcher: vale para toda ferramenta');
  }
});

test('passa não decide nada; recusa nega com o motivo e anota; pergunta pede o cartão', async () => {
  const { ferramenta, recusas } = montar();
  assert.deepEqual(await ferramenta('Read', { file_path: '/u/a' }), {});
  assert.deepEqual(await ferramenta('AskUserQuestion', { questions: [] }), {});
  assert.deepEqual(await ferramenta('Bash', { command: 'git log -1' }), {});
  const negada = await ferramenta('Edit', { file_path: '/u/a.js' });
  assert.equal(permissao(negada), 'deny');
  assert.match(negada.hookSpecificOutput.permissionDecisionReason, /^modo Investigação: Edit muda arquivo; só leitura$/);
  assert.deepEqual(recusas, [['Edit', { file_path: '/u/a.js' }]]);
  const perguntada = await ferramenta('Bash', { command: 'rm -rf src' });
  assert.equal(permissao(perguntada), 'ask');
  assert.match(perguntada.hookSpecificOutput.permissionDecisionReason, /rm não está na lista de leitura/);
});

test('as ferramentas do painel passam sem cartão, mesmo com o settings pedindo para MCP', async () => {
  const { ferramenta } = montar();
  assert.equal(permissao(await ferramenta('mcp__painel__entregar', { tipo: 'achados', texto: 'x' })), 'allow');
  assert.equal(permissao(await ferramenta('mcp__painel__propor_modo', { modo: 'livre', motivo: 'x' })), 'allow');
});

test('a troca de modo vale na hora: Análise continua travada; Livre (defensivo) não trava', async () => {
  const { ferramenta, trocar } = montar();
  trocar('analise');
  assert.match((await ferramenta('Write', { file_path: '/u/a' })).hookSpecificOutput.permissionDecisionReason, /^modo Análise:/);
  trocar('livre');
  assert.deepEqual(await ferramenta('Write', { file_path: '/u/a' }), {});
});

test('modo ausente ou desconhecido: a trava fecha (deny), não passa', async () => {
  for (const modo of [null, undefined, 'investigação']) {
    const { ferramenta, skill, trocar } = montar();
    trocar(modo);
    assert.equal(permissao(await ferramenta('Edit', { file_path: '/u/a' })), 'deny');
    assert.equal(permissao(await ferramenta('Read', { file_path: '/u/a' })), 'deny');
    assert.equal((await skill('git status')).hookSpecificOutput.permissionDecision, 'deny');
  }
});

test('comando de skill: o que passa no Bash passa; o resto é recusado (não há cartão)', async () => {
  const { skill } = montar();
  assert.deepEqual(await skill('git status'), {});
  const negado = await skill('npm publish');
  assert.equal(negado.hookSpecificOutput.hookEventName, 'PreSkillShellCommand');
  assert.equal(negado.hookSpecificOutput.permissionDecision, 'deny');
  assert.match(negado.hookSpecificOutput.permissionDecisionReason, /^comando de skill fora da lista de leitura: npm/);
});
