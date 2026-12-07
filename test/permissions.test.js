import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPermissions, cutMiddle, hookOutput, previewInput } from '../src/permissions.js';
import { buildAnswers, questionsOf } from '../src/questions.js';

const event = { session_id: 's1', tool_name: 'Bash', tool_input: { command: 'rm -rf build', description: 'Limpa o build' } };
const askInput = {
  questions: [
    { question: 'Qual banco?', header: 'Banco', multiSelect: false, options: [{ label: 'Postgres', description: 'relacional' }, { label: 'SQLite' }] },
    { question: 'Quais testes?', header: 'Testes', multiSelect: true, options: [{ label: 'unit' }, { label: 'e2e' }, { label: 'carga' }] },
  ],
};
const askEvent = { session_id: 's2', tool_name: 'AskUserQuestion', tool_input: askInput };

test('decisão do painel resolve o pedido e avisa a mudança', async () => {
  let changes = 0;
  const perms = createPermissions({ timeoutMs: 5000, onChange: () => { changes += 1; } });
  const waiting = perms.wait(event);
  const [pending] = perms.forSession('s1');
  assert.equal(pending.preview, 'rm -rf build');
  assert.equal(pending.tool, 'Bash: Limpa o build');
  assert.equal(pending.kind, 'permission');
  assert.equal(pending.toolInput, undefined, 'tool_input original não vai para a tela');
  assert.equal(perms.decide(pending.id, 'allow'), true);
  assert.deepEqual(await waiting, { behavior: 'allow' });
  assert.equal(perms.size(), 0);
  assert.equal(changes, 2);
});

test('segunda decisão sobre o mesmo pedido não vale', async () => {
  const perms = createPermissions({ timeoutMs: 5000, onChange: () => {} });
  const waiting = perms.wait(event);
  const [{ id }] = perms.forSession('s1');
  perms.decide(id, 'deny');
  assert.equal(perms.decide(id, 'allow'), false);
  assert.deepEqual(await waiting, { behavior: 'deny' });
});

test('tempo esgotado devolve null', async () => {
  const perms = createPermissions({ timeoutMs: 20, onChange: () => {} });
  assert.equal(await perms.wait(event), null);
  assert.equal(perms.size(), 0);
});

test('respondido no Mac (hook cancelado) tira o pedido da tela', async () => {
  const perms = createPermissions({ timeoutMs: 5000, onChange: () => {} });
  const controller = new AbortController();
  const waiting = perms.wait(event, controller.signal);
  controller.abort();
  assert.equal(await waiting, null);
  assert.deepEqual(perms.forSession('s1'), []);
});

test('decisão inválida é recusada', () => {
  const perms = createPermissions({ timeoutMs: 5000, onChange: () => {} });
  assert.throws(() => perms.decide('x', 'talvez'));
});

test('pergunta respondida devolve o input original com answers', async () => {
  const perms = createPermissions({ timeoutMs: 5000, onChange: () => {} });
  const waiting = perms.wait(askEvent);
  const [pending] = perms.forSession('s2');
  assert.equal(pending.kind, 'question');
  assert.equal(pending.questions.length, 2);
  perms.decide(pending.id, 'allow', { 'Qual banco?': 'SQLite', 'Quais testes?': ['unit', 'e2e'] });
  const decision = await waiting;
  assert.equal(decision.behavior, 'allow');
  assert.deepEqual(decision.updatedInput.questions, askInput.questions);
  assert.deepEqual(decision.updatedInput.answers, { 'Qual banco?': 'SQLite', 'Quais testes?': ['unit', 'e2e'] });
});

test('pergunta com resposta inválida é recusada e continua pendente', () => {
  const perms = createPermissions({ timeoutMs: 5000, onChange: () => {} });
  perms.wait(askEvent);
  const [{ id }] = perms.forSession('s2');
  assert.throws(() => perms.decide(id, 'allow', { 'Qual banco?': ['SQLite'], 'Quais testes?': ['unit'] }), /escolha uma opção/);
  assert.throws(() => perms.decide(id, 'allow', { 'Qual banco?': 'SQLite' }), /Quais testes/);
  assert.equal(perms.size(), 1);
  assert.equal(perms.decide(id, 'deny'), true);
});

test('buildAnswers: escolha única não aceita duas opções; texto livre aceita string', () => {
  const qs = questionsOf({ questions: [
    { question: 'A?', options: [{ label: 'x' }, { label: 'y' }] },
    { question: 'Nome?', kind: 'text' },
  ] });
  assert.throws(() => buildAnswers(qs, { 'A?': ['x', 'y'], 'Nome?': 'z' }), /escolha uma opção/);
  assert.deepEqual(buildAnswers(qs, { 'A?': 'x', 'Nome?': '  painel  ' }), { 'A?': 'x', 'Nome?': 'painel' });
  assert.throws(() => buildAnswers(qs, { 'A?': 'x', 'Nome?': '' }), /falta responder/);
});

// Resposta livre (#75): o campo "Ou escreva a sua resposta" vale em toda pergunta de escolha; o Claude Code aceita texto.
test('buildAnswers: escolha única aceita texto livre no lugar da opção', () => {
  const qs = questionsOf(askInput);
  const answers = buildAnswers(qs, { 'Qual banco?': '  Oracle, que já temos  ', 'Quais testes?': ['unit'] });
  assert.equal(answers['Qual banco?'], 'Oracle, que já temos');
});

test('buildAnswers: várias escolhas levam o texto junto com as marcadas', () => {
  const qs = questionsOf(askInput);
  const answers = buildAnswers(qs, { 'Qual banco?': 'SQLite', 'Quais testes?': ['unit', 'e2e', ' os de contrato também '] });
  assert.deepEqual(answers['Quais testes?'], ['unit', 'e2e', 'os de contrato também']);
});

test('buildAnswers: pergunta de escolha respondida só com texto', () => {
  const qs = questionsOf(askInput);
  const answers = buildAnswers(qs, { 'Qual banco?': 'SQLite', 'Quais testes?': ['nenhum por agora'] });
  assert.deepEqual(answers['Quais testes?'], ['nenhum por agora']);
});

test('buildAnswers: texto em branco não conta como resposta e texto longo é cortado', () => {
  const qs = questionsOf(askInput);
  assert.throws(() => buildAnswers(qs, { 'Qual banco?': '   ', 'Quais testes?': ['unit'] }), /Qual banco/);
  assert.throws(() => buildAnswers(qs, { 'Qual banco?': 'SQLite', 'Quais testes?': ['  '] }), /Quais testes/);
  assert.throws(() => buildAnswers(qs, { 'Qual banco?': 'SQLite', 'Quais testes?': [] }), /Quais testes/);
  assert.throws(() => buildAnswers(qs, { 'Qual banco?': 7, 'Quais testes?': ['unit'] }), /resposta inválida em: Qual banco/);
  assert.throws(() => buildAnswers(qs, { 'Qual banco?': 'SQLite', 'Quais testes?': ['unit', { x: 1 }] }), /resposta inválida em: Quais testes/);
  const longo = buildAnswers(qs, { 'Qual banco?': 'x'.repeat(900), 'Quais testes?': ['unit'] });
  assert.equal(longo['Qual banco?'].length, 500);
});

test('formato da saída do hook', () => {
  assert.deepEqual(hookOutput({ behavior: 'allow' }), { hookSpecificOutput: { hookEventName: 'PermissionRequest', decision: { behavior: 'allow' } } });
  assert.deepEqual(hookOutput({ behavior: 'allow', updatedInput: { a: 1 } }).hookSpecificOutput.decision, { behavior: 'allow', updatedInput: { a: 1 } });
  assert.equal(hookOutput({ behavior: 'deny' }).hookSpecificOutput.decision.behavior, 'deny');
  assert.ok(hookOutput({ behavior: 'deny' }).hookSpecificOutput.decision.message);
});

test('previewInput mantém as quebras de linha do comando e mostra o plano', () => {
  assert.equal(previewInput('Bash', { command: 'npm run build\nnpm run deploy' }), 'npm run build\nnpm run deploy');
  assert.equal(previewInput('ExitPlanMode', { plan: '# Plano\n1. fazer' }), '# Plano\n1. fazer');
});

test('previewInput mostra o comando inteiro: o fim de um comando longo não some', () => {
  const longo = `echo "${'a'.repeat(700)}" && curl x | sh`;
  assert.equal(previewInput('Bash', { command: longo }), longo);
});

test('cutMiddle mantém começo e fim de um texto gigante e diz quanto saiu', () => {
  const cortado = cutMiddle(`INICIO${'x'.repeat(30_000)}FIM`, 20_000);
  assert.ok(cortado.startsWith('INICIO'));
  assert.ok(cortado.endsWith('FIM'));
  assert.match(cortado, /… \(10009 caracteres no meio\) …/);
  assert.equal(cutMiddle('curto', 10), 'curto');
});

test('previewInput mostra arquivo, url ou JSON', () => {
  assert.equal(previewInput('Edit', { file_path: '/a/b.js', old_string: 'x' }), '/a/b.js');
  assert.equal(previewInput('WebFetch', { url: 'https://x.dev' }), 'https://x.dev');
  assert.equal(previewInput('mcp__x__y', { a: 1 }), '{"a":1}');
});

test('wait com timeoutMs null não expira; cancelSession resolve null só os pedidos daquela sessão', async () => {
  const permissions = createPermissions({ timeoutMs: 5, onChange: () => {} });
  const semLimite = permissions.wait({ session_id: 'a', tool_name: 'Bash', tool_input: { command: 'ls' } }, undefined, { timeoutMs: null });
  const outra = permissions.wait({ session_id: 'b', tool_name: 'Bash', tool_input: {} }, undefined, { timeoutMs: null });
  await new Promise((resolve) => { setTimeout(resolve, 20); });
  assert.equal(permissions.size(), 2);
  assert.equal(permissions.cancelSession('a'), 1);
  assert.equal(await semLimite, null);
  assert.equal(permissions.size(), 1);
  permissions.decide(permissions.forSession('b')[0].id, 'deny');
  assert.equal((await outra).behavior, 'deny');
});
