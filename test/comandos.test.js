// test/comandos.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createComandos, normalizar, NATIVOS_LIBERADOS, VALIDADE_MS } from '../src/comandos.js';

const LISTA = [
  { name: 'compact', description: 'Resume a conversa', argumentHint: '', builtin: true },
  { name: 'doctor', description: 'Confere a instalação', argumentHint: '', builtin: true },
  { name: 'codex:rescue', description: 'Passa a tarefa para o Codex', argumentHint: '[tarefa]' },
  { name: 'revisar', description: 'x'.repeat(400), argumentHint: '[PR]' },
  { name: 'exa:web_search_help (MCP)', description: 'prompt do MCP', argumentHint: '' },
  { name: 'arquitetura', description: '  Desenha a arquitetura  ', argumentHint: ' <tema> ' },
];

test('normalizar: corta a descrição, tira os nomes com espaço e os nativos fora da lista, põe a origem e ordena', () => {
  const itens = normalizar(LISTA);
  assert.deepEqual(itens.map((item) => [item.nome, item.origem]), [
    ['arquitetura', 'skill'], ['revisar', 'skill'], ['codex:rescue', 'plugin codex'], ['compact', 'nativo'],
  ]);
  assert.equal(itens[1].descricao.length, 300);
  assert.ok(itens[1].descricao.endsWith('…'));
  assert.deepEqual(itens[0], { nome: 'arquitetura', descricao: 'Desenha a arquitetura', dica: '<tema>', origem: 'skill' });
  assert.ok(NATIVOS_LIBERADOS.includes('compact') && !NATIVOS_LIBERADOS.includes('doctor'));
});

test('normalizar: sem nativos (sessão de fora) e com lixo do SDK', () => {
  assert.deepEqual(normalizar(LISTA, { nativos: false }).map((item) => item.nome), ['arquitetura', 'revisar', 'codex:rescue']);
  assert.deepEqual(normalizar(null), []);
  assert.deepEqual(normalizar([{ name: '' }, { description: 'sem nome' }, null]), []);
});

/** query falso de listagem: guarda as opções; `responder` decide o que supportedCommands devolve. */
function criarQuery(responder = async () => LISTA) {
  const abertas = [];
  const query = ({ prompt, options }) => {
    const q = { prompt, options, fechada: false, supportedCommands: () => responder(q), close() { q.fechada = true; } };
    abertas.push(q);
    return q;
  };
  return { query, abertas };
}

const VPS = { id: 'vps-dev', nome: 'vps-dev', ssh: 'vps-dev' };

function montar({ responder, limiteMs, esperaDescoberta = 50 } = {}) {
  const { query, abertas } = criarQuery(responder);
  let hora = 1000;
  let n = 0;
  const linhas = [];
  const comandos = createComandos({
    query,
    claudePath: '/u/.local/bin/claude',
    pastaLocal: '/u/painel',
    maquinaPorId: (id) => (id === 'vps-dev' ? VPS : null),
    agora: () => hora,
    log: (linha) => linhas.push(linha),
    gerarId: () => { n += 1; return `lista-${n}`; },
    limiteMs,
    esperaDescoberta,
  });
  return { comandos, abertas, linhas, passar: (ms) => { hora += ms; } };
}

test('listar no Mac: sem hooks, PAINEL_MOTOR=1, um sessionId próprio, na pasta; fecha o processo depois', async () => {
  const { comandos, abertas } = montar();
  assert.deepEqual(await comandos.listar({ maquina: 'mac', pasta: '/u/dev/loja' }), LISTA);
  const [q] = abertas;
  assert.deepEqual(q.options.settings, { disableAllHooks: true });
  assert.equal(q.options.env.PAINEL_MOTOR, '1');
  assert.equal(q.options.sessionId, 'lista-1');
  assert.equal(q.options.cwd, '/u/dev/loja');
  assert.equal(q.options.spawnClaudeCodeProcess, undefined);
  assert.equal(q.fechada, true);
});

test('listar na VPS: o spawn remoto, com o cwd do Mac', async () => {
  const { comandos, abertas } = montar();
  await comandos.listar({ maquina: 'vps-dev', pasta: '/home/dev/projects/loja' });
  assert.equal(abertas[0].options.cwd, '/u/painel');
  assert.equal(typeof abertas[0].options.spawnClaudeCodeProcess, 'function');
});

test('listando: o id fica marcado enquanto o processo abre e um tempo depois de fechar', async () => {
  let soltar;
  const { comandos } = montar({ responder: () => new Promise((resolve) => { soltar = () => resolve(LISTA); }), esperaDescoberta: 30 });
  const busca = comandos.listar({ maquina: 'mac', pasta: '/u/dev/loja' });
  assert.equal(comandos.listando('lista-1'), true);
  soltar();
  await busca;
  assert.equal(comandos.listando('lista-1'), true);
  await new Promise((resolve) => { setTimeout(resolve, 60); });
  assert.equal(comandos.listando('lista-1'), false);
  assert.equal(comandos.listando('outra'), false);
});

test('cache: duas chamadas juntas abrem um processo; dentro de 10 min vem do cache; depois busca de novo', async () => {
  const { comandos, abertas, passar } = montar();
  const alvo = { maquina: 'mac', pasta: '/u/dev/loja' };
  await Promise.all([comandos.listar(alvo), comandos.listar(alvo)]);
  assert.equal(abertas.length, 1);
  passar(VALIDADE_MS - 1);
  await comandos.listar(alvo);
  assert.equal(abertas.length, 1);
  await comandos.listar({ maquina: 'vps-dev', pasta: '/u/dev/loja' });
  assert.equal(abertas.length, 2);
  passar(1);
  await comandos.listar(alvo);
  assert.equal(abertas.length, 3);
});

test('falha não entra no cache, vai ao log e fecha o processo', async () => {
  let vez = 0;
  const { comandos, abertas, linhas } = montar({ responder: async () => { vez += 1; if (vez === 1) throw new Error('claude velho'); return LISTA; } });
  const alvo = { maquina: 'mac', pasta: '/u/dev/loja' };
  await assert.rejects(comandos.listar(alvo), /claude velho/);
  assert.equal(abertas[0].fechada, true);
  assert.deepEqual(linhas, ['comandos de /u/dev/loja (mac): claude velho']);
  assert.deepEqual(await comandos.listar(alvo), LISTA);
  assert.equal(abertas.length, 2);
});

test('tempo esgotado: falha e fecha o processo', async () => {
  const { comandos, abertas } = montar({ responder: () => new Promise(() => {}), limiteMs: 20 });
  await assert.rejects(comandos.listar({ maquina: 'mac', pasta: '/u/dev/loja' }), /tempo esgotado/);
  assert.equal(abertas[0].fechada, true);
});
