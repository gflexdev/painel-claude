// test/motor-eventos.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { erroDoResult, eventosDaMensagem, itensDaMensagem, itensDoHistorico } from '../src/motor-eventos.js';
import { instrucaoDoModo, mensagemDeTroca, primeiroPedido } from '../src/modos.js';
import { describeTool } from '../src/tools.js';

const assistente = (blocos, pai = null) => ({ type: 'assistant', parent_tool_use_id: pai, message: { content: blocos } });

test('init, ferramenta, resultado de ferramenta e fim de turno viram eventos de hook', () => {
  assert.deepEqual(eventosDaMensagem({ type: 'system', subtype: 'init' }), [{ hook_event_name: 'SessionStart' }]);
  assert.deepEqual(eventosDaMensagem(assistente([{ type: 'text', text: 'oi' }, { type: 'tool_use', name: 'Bash', input: { command: 'ls' } }])),
    [{ hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: 'ls' } }]);
  assert.deepEqual(eventosDaMensagem({ type: 'user', parent_tool_use_id: null, message: { content: [{ type: 'tool_result', content: 'ok' }] } }),
    [{ hook_event_name: 'PostToolUse' }]);
  assert.deepEqual(eventosDaMensagem({ type: 'result', subtype: 'success', is_error: false }), [{ hook_event_name: 'Stop' }]);
  assert.deepEqual(eventosDaMensagem({ type: 'result', subtype: 'error_max_turns', is_error: true }),
    [{ hook_event_name: 'StopFailure', error: 'o turno parou (error_max_turns)' }]);
});

test('o que vem de dentro de um subagente não vira evento nem item', () => {
  const dentro = assistente([{ type: 'tool_use', name: 'Read', input: { file_path: '/x' } }, { type: 'text', text: 'lendo' }], 'tool-1');
  assert.deepEqual(eventosDaMensagem(dentro), []);
  assert.deepEqual(itensDaMensagem(dentro, 5), []);
  assert.deepEqual(eventosDaMensagem({ type: 'rate_limit_event' }), []);
});

test('itens: resposta em texto, passo pela descrição da ferramenta e a falha do turno', () => {
  const itens = itensDaMensagem(assistente([{ type: 'text', text: 'Feito.' }, { type: 'tool_use', name: 'Bash', input: { command: 'npm test' } }]), 7);
  assert.deepEqual(itens, [{ tipo: 'claude', texto: 'Feito.', em: 7 }, { tipo: 'ferramenta', ferramenta: describeTool('Bash', { command: 'npm test' }), em: 7 }]);
  assert.deepEqual(itensDaMensagem({ type: 'result', is_error: true, errors: ['sem cota'] }, 8), [{ tipo: 'aviso', texto: 'sem cota', em: 8 }]);
  assert.deepEqual(itensDaMensagem(assistente([{ type: 'text', text: '  ' }]), 9), []);
});

test('o assistant sintético de erro da API não vira resposta: o aviso do result já diz o erro', () => {
  const erro = { ...assistente([{ type: 'text', text: 'API Error: 529 overloaded' }]), error: 'overloaded' };
  assert.deepEqual(itensDaMensagem(erro, 7), []);
});

test('histórico do transcript: seus pedidos de texto e as respostas; lembretes e resultados de ferramenta ficam de fora', () => {
  const itens = itensDoHistorico([
    { type: 'user', parent_tool_use_id: null, message: { role: 'user', content: 'Investigue a consulta' } },
    { type: 'user', parent_tool_use_id: null, message: { role: 'user', content: '<system-reminder>x</system-reminder>' } },
    { type: 'user', parent_tool_use_id: null, message: { role: 'user', content: [{ type: 'tool_result', content: 'ok' }] } },
    assistente([{ type: 'text', text: 'Achei.' }]),
    { type: 'system', parent_tool_use_id: null, message: {} },
  ]);
  assert.deepEqual(itens, [{ tipo: 'voce', texto: 'Investigue a consulta', em: null }, { tipo: 'claude', texto: 'Achei.', em: null }]);
  assert.equal(erroDoResult({ errors: ['a', '', 'b'] }), 'a; b');
});

test('histórico: o comando expandido volta a ser /nome args; o corpo da skill (isMeta) fica de fora', () => {
  const usuario = (content, extra = {}) => ({ type: 'user', parent_tool_use_id: null, message: { role: 'user', content }, ...extra });
  const itens = itensDoHistorico([
    usuario('<command-message>revisar</command-message>\n<command-name>/revisar</command-name>\n<command-args>o PR 88</command-args>'),
    usuario([{ type: 'text', text: 'Base directory for this skill: /u/.claude/skills/revisar' }], { isMeta: true }),
    usuario('<command-name>/context</command-name>\n<command-args></command-args>'),
    usuario('<local-command-stdout>Context Usage</local-command-stdout>'),
    usuario('<system-reminder>o dono rodou <command-name>/foo</command-name> antes</system-reminder>'),
  ]);
  assert.deepEqual(itens, [{ tipo: 'voce', texto: '/revisar o PR 88', em: null }, { tipo: 'voce', texto: '/context', em: null }]);
});

test('result "success" com is_error traz o texto do erro em `result`', () => {
  assert.equal(erroDoResult({ subtype: 'success', is_error: true, result: 'API Error: 529 overloaded' }), 'API Error: 529 overloaded');
});

test('o começo da compactação vira PreCompact; o fim e o status sem compactação não viram evento', () => {
  assert.deepEqual(eventosDaMensagem({ type: 'system', subtype: 'status', status: 'compacting' }), [{ hook_event_name: 'PreCompact' }]);
  assert.deepEqual(eventosDaMensagem({ type: 'system', subtype: 'status', status: null }), []);
  assert.deepEqual(eventosDaMensagem({ type: 'system', subtype: 'compact_boundary' }), []);
});

test('recusa do modo automático sem checagem vira o erro, no lugar do texto final do Claude', () => {
  const result = {
    subtype: 'success', is_error: true, result: 'Vou tentar de outro jeito.',
    permission_denials: [
      { tool_name: 'Bash', auto_mode_unchecked: 'no_verdict' },
      { tool_name: 'Write' },
      { tool_name: 'WebFetch', auto_mode_unchecked: 'no_check_in_session' },
    ],
  };
  assert.equal(erroDoResult(result), 'o modo automático recusou sem checar: Bash, WebFetch');
});

test('histórico: a instrução do modo sai do pedido e vira um item próprio, também na troca', () => {
  const pedido = (content) => ({ type: 'user', parent_tool_use_id: null, message: { role: 'user', content } });
  const itens = itensDoHistorico([pedido(primeiroPedido('investigacao', 'Ache a duplicidade')), pedido(mensagemDeTroca('analise'))]);
  assert.deepEqual(itens, [
    { tipo: 'instrucao', titulo: 'Instrução do modo Investigação', texto: instrucaoDoModo('investigacao'), em: null },
    { tipo: 'voce', texto: 'Ache a duplicidade', em: null },
    { tipo: 'instrucao', titulo: 'Modo agora: Análise.', texto: instrucaoDoModo('analise'), em: null },
  ]);
});
