// test/motor-eventos.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { erroDoResult, eventosDaMensagem, itensDaMensagem, itensDoHistorico, juntarItens, paginaDaConversa } from '../src/motor-eventos.js';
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

// O stream como o motor lê: cada mensagem vira itens, e o resultado se junta ao Passo pelo tool_use_id.
const usar = (id, name, input) => assistente([{ type: 'tool_use', id, name, input }]);
const resultado = (id, content, extra = {}) => ({ type: 'user', parent_tool_use_id: null, message: { content: [{ type: 'tool_result', tool_use_id: id, content, ...extra }] } });
function conversaDoStream(mensagens) {
  const passos = new Map();
  return mensagens.reduce((itens, msg) => juntarItens(itens, itensDaMensagem(msg, 1, passos)), []);
}
const resultadoDe = (mensagens) => conversaDoStream(mensagens).find((item) => item.tipo === 'ferramenta').resultado;
const numeradas = (n, f = (i) => `linha ${i}`) => Array.from({ length: n }, (_, i) => f(i + 1)).join('\n');

test('Edit guarda o diff tirado da entrada, cortado em 80 linhas', () => {
  const edit = usar('t1', 'Edit', { file_path: '/p/a.js', old_string: 'velho\nfica', new_string: 'novo' });
  assert.deepEqual(resultadoDe([edit, resultado('t1', 'The file /p/a.js has been updated.')]), { tipo: 'diff', linhas: ['- velho', '- fica', '+ novo'], mais: 0 });
  const grande = usar('t2', 'MultiEdit', { file_path: '/p/b.js', edits: [{ old_string: numeradas(50), new_string: numeradas(50) }] });
  const diff = resultadoDe([grande, resultado('t2', 'ok')]);
  assert.equal(diff.linhas.length, 80);
  assert.equal(diff.mais, 20);
  assert.equal(diff.linhas.at(-1), '+ linha 30');
});

test('Write guarda o começo do arquivo e se é novo ou reescrito', () => {
  const novo = resultadoDe([usar('t1', 'Write', { file_path: '/p/n.md', content: numeradas(45) }), resultado('t1', 'File created successfully at: /p/n.md')]);
  assert.deepEqual({ ...novo, linhas: novo.linhas.length }, { tipo: 'arquivo', titulo: 'arquivo novo', linhas: 40, mais: 5 });
  const velho = resultadoDe([usar('t2', 'Write', { file_path: '/p/v.md', content: 'oi' }), resultado('t2', 'The file /p/v.md has been updated.')]);
  assert.deepEqual(velho, { tipo: 'arquivo', titulo: 'reescrito', linhas: ['oi'], mais: 0 });
});

test('Bash guarda o comando inteiro e o fim da saída: últimas 40 linhas ou 4 KB', () => {
  const comando = 'npm test -- --reporter dot && echo fim';
  const saida = resultadoDe([usar('t1', 'Bash', { command: comando, description: 'testes' }), resultado('t1', numeradas(100))]);
  assert.equal(saida.tipo, 'saida');
  assert.equal(saida.comando, comando);
  assert.deepEqual([saida.linhas[0], saida.linhas.length, saida.antes], ['linha 61', 40, 60]);
  const larga = resultadoDe([usar('t2', 'Bash', { command: 'cat x' }), resultado('t2', numeradas(30, () => 'x'.repeat(200)))]);
  assert.ok(larga.linhas.join('\n').length <= 4096);
  assert.equal(larga.antes + larga.linhas.length, 30);
});

test('Read, Grep, Glob e WebFetch guardam só a contagem', () => {
  const lido = numeradas(120, (i) => `${String(i).padStart(6)}\tconst x = ${i};`);
  assert.deepEqual(resultadoDe([usar('t1', 'Read', { file_path: '/p/a.js' }), resultado('t1', lido)]), { tipo: 'contagem', texto: 'leu 120 linhas' });
  // A linha vazia numerada depois do último \n não é do arquivo.
  assert.deepEqual(resultadoDe([usar('t6', 'Read', { file_path: '/p/b.txt' }), resultado('t6', '     1\tum\n     2\t\n     3\tdois\n     4\t')]), { tipo: 'contagem', texto: 'leu 3 linhas' });
  assert.deepEqual(resultadoDe([usar('t2', 'Grep', { pattern: 'x' }), resultado('t2', 'Found 12 files\na.js\nb.js')]), { tipo: 'contagem', texto: '12 arquivos' });
  assert.deepEqual(resultadoDe([usar('t3', 'Glob', { pattern: '*.js' }), resultado('t3', 'a.js\nb.js\nc.js')]), { tipo: 'contagem', texto: '3 arquivos' });
  assert.deepEqual(resultadoDe([usar('t4', 'Glob', { pattern: '*.rb' }), resultado('t4', 'No files found')]), { tipo: 'contagem', texto: '0 arquivos' });
  assert.deepEqual(resultadoDe([usar('t5', 'WebFetch', { url: 'https://x.dev' }), resultado('t5', [{ type: 'text', text: 'um\ndois' }])]), { tipo: 'contagem', texto: '2 linhas' });
});

test('o Passo com erro guarda a mensagem, marcada como erro e cortada em 4 KB; o do Bash, o comando e o fim', () => {
  const erro = resultadoDe([usar('t1', 'Edit', { file_path: '/p/a.js' }), resultado('t1', `String not found\n${'e'.repeat(5000)}`, { is_error: true })]);
  assert.equal(erro.tipo, 'erro');
  assert.ok(erro.texto.startsWith('String not found'));
  assert.equal(erro.texto.length, 4096);
  const bash = resultadoDe([usar('t2', 'Bash', { command: 'npm test' }), resultado('t2', `Exit code 1\n${'e'.repeat(5000)}\n# fail 2`, { is_error: true })]);
  assert.deepEqual([bash.tipo, bash.comando, bash.texto.length], ['erro', 'npm test', 4096]);
  assert.ok(bash.texto.endsWith('# fail 2'));
});

test('outras ferramentas (MCP, Task) guardam o começo do resultado em 20 linhas', () => {
  const mcp = resultadoDe([usar('t1', 'mcp__painel__acoes', {}), resultado('t1', [{ type: 'text', text: numeradas(25) }])]);
  assert.deepEqual({ ...mcp, linhas: mcp.linhas.length }, { tipo: 'texto', linhas: 20, mais: 5 });
});

test('segredos mascarados no resultado, na resposta do Claude e no rótulo; arquivo de segredo sem conteúdo', () => {
  const itens = conversaDoStream([
    assistente([{ type: 'text', text: 'Use a chave sk-ant-api03-abc.' }]),
    usar('t1', 'Bash', { command: 'GITHUB_TOKEN=ghp_x cat .env' }),
    resultado('t1', 'PORT=3000\nDB_PASSWORD=s3nh4'),
    usar('t2', 'Edit', { file_path: '/p/.env.local', old_string: 'API_KEY=a', new_string: 'API_KEY=b' }),
    resultado('t2', 'ok'),
    usar('t3', 'Write', { file_path: '/p/certs/x.pem', content: 'segredo' }),
    resultado('t3', 'File created successfully'),
  ]);
  assert.equal(itens[0].texto, 'Use a chave ••••.');
  assert.equal(itens[1].ferramenta, 'Bash: GITHUB_TOKEN=•••• cat .env');
  assert.deepEqual(itens[1].resultado, { tipo: 'saida', comando: 'GITHUB_TOKEN=•••• cat .env', linhas: ['PORT=3000', 'DB_PASSWORD=••••'], antes: 0 });
  assert.deepEqual(itens[2].resultado, { tipo: 'segredo', texto: 'arquivo de segredos, conteúdo escondido' });
  assert.deepEqual(itens[3].resultado, { tipo: 'segredo', texto: 'arquivo de segredos, conteúdo escondido' });
});

test('resultado sem o Passo (fora da janela) some; o histórico liga os dois como o stream', () => {
  assert.deepEqual(conversaDoStream([resultado('perdido', 'ok')]), []);
  const itens = itensDoHistorico([usar('t1', 'Read', { file_path: '/p/a.js' }), resultado('t1', 'um\ndois')]);
  assert.deepEqual(itens, [{ tipo: 'ferramenta', ferramenta: 'Read a.js', id: 't1', em: null, resultado: { tipo: 'contagem', texto: 'leu 2 linhas' } }]);
});

test('a conversa vem em páginas de 150: as últimas, e pulando-as, as anteriores', () => {
  const itens = Array.from({ length: 200 }, (_, i) => ({ tipo: 'voce', texto: String(i) }));
  const ultimas = paginaDaConversa(itens);
  assert.deepEqual([ultimas.conversa.length, ultimas.conversa[0].texto, ultimas.anteriores], [150, '50', 50]);
  const antes = paginaDaConversa(itens, 150);
  assert.deepEqual([antes.conversa.length, antes.conversa[0].texto, antes.conversa.at(-1).texto, antes.anteriores], [50, '0', '49', 0]);
  assert.deepEqual(paginaDaConversa(itens, 900), { conversa: [], anteriores: 0 });
  assert.deepEqual(paginaDaConversa(itens.slice(0, 3), 'lixo'), { conversa: itens.slice(0, 3), anteriores: 0 });
});

test('"Mostrar anteriores": duas páginas de uma vez, no máximo as duas que a memória guarda', () => {
  const itens = Array.from({ length: 400 }, (_, i) => ({ tipo: 'voce', texto: String(i) }));
  const duas = paginaDaConversa(itens, 0, 2);
  assert.deepEqual([duas.conversa.length, duas.conversa[0].texto, duas.anteriores], [300, '100', 100]);
  assert.equal(paginaDaConversa(itens, 0, 9).conversa.length, 300);
  assert.equal(paginaDaConversa(itens, 0, 'lixo').conversa.length, 150);
});
