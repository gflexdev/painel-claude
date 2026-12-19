// test/motor.test.js
import { EventEmitter } from 'node:events';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBanco } from '../src/banco.js';
import { criarEstadoDe } from '../src/demandas.js';
import { createMotor, criarFila, LIMITE_CONTA_MS, LIMITE_CONTA_VPS_MS } from '../src/motor.js';
import { createPermissions } from '../src/permissions.js';
import { SEM_RESPOSTA } from '../src/permissao-motor.js';
import { scriptDoPkill } from '../src/remoto.js';
import { instrucaoDoModo, mensagemDeTroca, primeiroPedido } from '../src/modos.js';
import { regrasDoPainel } from '../src/regras-painel.js';
import { ROTEIRO_DA_ANALISE_DA_FICHA, ROTEIRO_DA_ANALISE_DO_CLIENTE, ROTEIRO_DA_FILHA, ROTEIRO_DA_PRINCIPAL, roteiroDaFilha } from '../src/roteiros.js';
import { BLOCOS_DO_PROJETO } from '../public/blocos.js';
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createRunner } from '../src/carga-rotas.js';
import { criarWorktrees } from '../src/worktree.js';
import { createBranchesRemotas } from '../src/branch-remota.js';
import { githubFalso } from './fixtures/github-falso.js';
import { git, repositorioDeTeste } from './fixtures/git-real.js';

const DEMANDA = { id: 'd1', titulo: 'Filtro de período', pasta: '/u/dev/loja', projeto: 'loja', criadaEm: 1 };
const PLANO = { apiKeySource: 'none', apiProvider: 'firstParty' };
const assentar = async () => { for (let i = 0; i < 6; i += 1) await new Promise((resolve) => { setImmediate(resolve); }); };
const nomes = (store) => store.eventos.map((evento) => evento.hook_event_name);
const tipos = (itens) => itens.map((item) => item.tipo);
/** O primeiro pedido da principal de uma Demanda: o Roteiro na frente (src/roteiros.js). */
const comRoteiro = (pedido, modo = 'livre') => primeiroPedido(modo, pedido, { roteiro: ROTEIRO_DA_PRINCIPAL });
const fim = (extra = {}) => ({ type: 'result', subtype: 'success', is_error: false, modelUsage: {}, ...extra });

/** query falso: guarda as opções, lê a fila de entrada como o SDK e entrega o que o teste empurra. */
function criarQueryFalso(conta) {
  const abertas = [];
  const query = ({ prompt, options }) => {
    const saida = criarFila();
    const q = {
      options,
      recebidas: [],
      uuids: [],
      fechada: false,
      interrupcoes: 0,
      naFila: [],
      falha: null,
      empurrar: (msg) => saida.por(msg),
      cair: () => saida.fechar(),
      quebrar: (erro) => { q.falha = erro; saida.fechar(); },
      // `conta` pode ser uma função: o teste controla quando (e se) a conta responde.
      accountInfo: typeof conta === 'function' ? conta : async () => conta,
      interrupt: async () => { q.interrupcoes += 1; return { still_queued: q.naFila }; },
      // A lista de comandos do processo; o teste troca por uma função (que não responde, por exemplo).
      comandos: [{ name: 'revisar', description: 'Revisa', argumentHint: '' }],
      supportedCommands: () => (typeof q.comandos === 'function' ? q.comandos() : Promise.resolve(q.comandos)),
      close: () => { q.fechada = true; saida.fechar(); },
      async *[Symbol.asyncIterator]() {
        for await (const msg of saida) yield msg;
        if (q.falha) throw q.falha;
      },
    };
    (async () => { for await (const msg of prompt) { q.recebidas.push(msg.message.content); q.uuids.push(msg.uuid); } })();
    abertas.push(q);
    return q;
  };
  return { query, abertas };
}

/** O pedaço do state.js que o motor consulta: trabalhando ou não. */
const SITUACAO = { UserPromptSubmit: 'working', PreToolUse: 'working', PostToolUse: 'working', Stop: 'idle', StopFailure: 'error' };

function criarStoreFalso() {
  const eventos = [];
  const origens = [];
  const marcas = [];
  const aplicados = [];
  const sessoes = {};
  return {
    eventos,
    origens,
    marcas,
    aplicados,
    ingest: (evento, { machine = null } = {}) => {
      eventos.push(evento);
      origens.push(machine);
      sessoes[evento.session_id] ??= { id: evento.session_id };
      const status = SITUACAO[evento.hook_event_name];
      if (status) sessoes[evento.session_id].status = status;
      // Como o store de verdade: a sessão de outra máquina pede o fim do transcript no começo e no fim do turno.
      return { wantsTranscript: Boolean(machine) && ['SessionStart', 'UserPromptSubmit', 'Stop'].includes(evento.hook_event_name) };
    },
    applyTranscript: (id, machine, resumo) => {
      aplicados.push({ id, machine, resumo });
      return true;
    },
    sessoes,
    marcarMotor: (id, { desligada }) => { marcas.push([id, desligada]); if (sessoes[id]) sessoes[id].motor = true; },
    end: (id) => eventos.push({ hook_event_name: 'SessionEnd', session_id: id }),
    get: (id) => sessoes[id],
    all: () => Object.values(sessoes),
    notify: () => {},
  };
}

const VPS = Object.freeze({ id: 'vps-dev', nome: 'vps-dev', tipo: 'linux', ssh: 'vps-dev' });
const DEMANDA_VPS = { ...DEMANDA, pasta: '/home/dev/projects/loja' };

/** Runner falso da Carga: responde pelo trecho do script (texto, Error ou função que devolve um deles ou uma promessa) e guarda o que rodou. */
function criarRunFalso(respostas) {
  const chamadas = [];
  const run = async (maquina, script) => {
    chamadas.push({ maquina: maquina.id, script });
    const [, resposta] = respostas.find(([trecho]) => script.includes(trecho)) ?? [];
    const valor = typeof resposta === 'function' ? await resposta() : resposta;
    if (valor instanceof Error) throw valor;
    return valor ?? '';
  };
  return { run, chamadas };
}

/** As duas funções do SDK para o servidor do painel: guardam as ferramentas registradas. */
function criarFerramentasFalsas() {
  const registradas = {};
  return {
    registradas,
    createSdkMcpServer: ({ name, tools }) => ({ type: 'sdk', name, tools }),
    tool: (nome, descricao, esquema, handler) => { registradas[nome] = handler; return { nome }; },
  };
}

/** spawn falso do ssh: guarda o comando e devolve um processo que o teste faz sair. */
function criarSpawnFalso() {
  const chamadas = [];
  const spawnar = (bin, argv, opcoes) => {
    const filho = Object.assign(new EventEmitter(), { stderr: new EventEmitter() });
    chamadas.push({ bin, argv, opcoes, filho });
    return filho;
  };
  return { spawnar, chamadas };
}

function montar({ conta = PLANO, banco = null, historico = [], onErro, limiteConta, limiteContaVps, limiteComandos, maquinas = [VPS], respostas = [], lerLog, raiaDe, medicao, aoRecomendar, worktrees, branchesRemotas, settingsDoMac = () => '{}', agora = () => 1000 } = {}) {
  const { query, abertas } = criarQueryFalso(conta);
  const store = criarStoreFalso();
  const db = banco ?? createBanco({ arquivo: ':memory:' });
  if (!banco) db.criarDemanda(DEMANDA);
  const permissions = createPermissions({ timeoutMs: 570_000, onChange: () => {} });
  const run = criarRunFalso(respostas);
  const spawn = criarSpawnFalso();
  const ferramentas = criarFerramentasFalsas();
  let n = 0;
  const motor = createMotor({
    query,
    getSessionMessages: async () => historico,
    claudePath: '/u/.local/bin/claude',
    permissions,
    store,
    banco: db,
    transcriptOf: () => null,
    onErro,
    limiteConta,
    limiteContaVps,
    limiteComandos,
    agora,
    gerarId: () => { n += 1; return `sessao-${n}`; },
    maquinas,
    settingsDoMac,
    run: run.run,
    spawnar: spawn.spawnar,
    pastaLocal: '/u/painel',
    ferramentas,
    lerLog,
    raiaDe,
    medicao,
    aoRecomendar,
    worktrees,
    branchesRemotas,
  });
  return { motor, abertas, store, banco: db, permissions, run, spawn, ferramentas };
}
const daDemanda = (demanda) => ({ tipo: 'demanda', ...demanda });
const DA_ACAO = Object.freeze({ tipo: 'acao', id: 'a1', titulo: 'Review #1015', pasta: '/u/dev/loja', projeto: 'loja' });
/** A linha da Ação no banco: a sessão do dono Ação aponta para ela (chave estrangeira). */
const registrarAcao = (banco) => banco.registrarAcao({
  id: 'a1', projeto: 'loja', tipo: 'review', changes: [{ change: 1016, pr: 1015 }], titulo: 'Review #1015', estado: 'registrada', quem: 'mac', pedidaEm: 1,
}, 'pedida por você no Mac');
const abrir = (motor, pedido = 'Investigue a consulta') => motor.abrir({ dono: daDemanda(DEMANDA), modelo: 'haiku', pedido });
const abrirLeitura = (motor, modo = 'investigacao', pedido = 'Ache a duplicidade') => motor.abrir({ dono: daDemanda(DEMANDA), modelo: 'opus', pedido, modo });
const abrirNaVps = (motor, pedido = 'Investigue a consulta') => motor.abrir({ dono: daDemanda(DEMANDA_VPS), modelo: 'haiku', pedido, maquina: 'vps-dev' });

test('abrir: modo Livre, o claude instalado, o id escolhido antes, o ambiente limpo e o primeiro pedido na fila', async () => {
  const antes = process.env.ANTHROPIC_API_KEY;
  process.env.ANTHROPIC_API_KEY = 'chave-de-teste';
  try {
    const { motor, abertas, store, banco } = montar();
    const id = await abrir(motor);
    await assentar();
    const { options, recebidas } = abertas[0];
    assert.equal(id, 'sessao-1');
    assert.equal(options.pathToClaudeCodeExecutable, '/u/.local/bin/claude');
    assert.equal(options.cwd, '/u/dev/loja');
    assert.equal(options.model, 'haiku');
    assert.equal(options.sessionId, id);
    assert.equal('resume' in options, false);
    assert.deepEqual(options.settingSources, ['project'], 'o Perfil do painel no lugar da configuração do usuário');
    assert.equal('ANTHROPIC_API_KEY' in options.env, false);
    assert.equal(options.env.PAINEL_MOTOR, '1');
    assert.equal('spawnClaudeCodeProcess' in options, false);
    assert.ok(store.origens.every((origem) => origem === null), 'no Mac, os eventos vão sem máquina');
    assert.deepEqual(recebidas, [comRoteiro('Investigue a consulta')]);
    assert.deepEqual(banco.sessao(id), {
      id, demandaId: 'd1', modo: 'livre', maquina: 'mac', modelo: 'haiku', cwd: '/u/dev/loja', abertaEm: 1000, encerradaEm: null,
      propostaModo: null, propostaMotivo: null, acaoId: null, worktree: null, branch: null, base: null, limpeza: null, limpezaMotivo: null, limpezaEm: null, principalId: null, titulo: null, ticket: null, origem: null, remota: null, remotaInfo: null,
    });
    assert.equal('hooks' in options, false, 'Livre abre como antes, sem a trava');
    assert.deepEqual(options.mcpServers.painel.tools.map((t) => t.nome), ['abrir_filha'], 'e, sendo a principal, só com a abrir_filha');
    assert.deepEqual(nomes(store), ['SessionStart', 'UserPromptSubmit']);
    assert.deepEqual(store.marcas, [[id, false]]);
    assert.equal(motor.conhece(id), true);
    assert.equal(motor.conhece('outra'), false);
  } finally {
    if (antes === undefined) delete process.env.ANTHROPIC_API_KEY;
    else process.env.ANTHROPIC_API_KEY = antes;
  }
});

test('a principal de uma Demanda abre no Mac do painel, com o Roteiro dela no primeiro pedido e à parte na conversa', async () => {
  const { motor, abertas, store, banco, run } = montar();
  const id = await abrir(motor, 'Levante a Spec #223');
  await assentar();
  const [q] = abertas;
  assert.equal(banco.sessao(id).maquina, 'mac');
  assert.equal(q.options.cwd, '/u/dev/loja');
  assert.deepEqual(run.chamadas, [], 'no Mac, nada vai por ssh');
  assert.equal(q.recebidas.length, 1, 'o Roteiro e o pedido numa mensagem só');
  assert.ok(q.recebidas[0].startsWith('[Roteiro da Sessão principal]\n'), 'não pode começar com "<": o histórico descartaria');
  assert.ok(q.recebidas[0].endsWith('\n[Fim do roteiro]\n\nLevante a Spec #223'));
  for (const quando of ['limpar o contexto', 'separar um Ticket', 'rodar em paralelo', 'rede de outra Máquina']) {
    assert.match(q.recebidas[0], new RegExp(quando), `o Roteiro diz quando propor uma filha: ${quando}`);
  }
  assert.equal(store.eventos.find((e) => e.hook_event_name === 'UserPromptSubmit').prompt, 'Levante a Spec #223');
  const conversa = await motor.conversa(id);
  assert.deepEqual(tipos(conversa), ['instrucao', 'voce']);
  assert.equal(conversa[0].titulo, 'Roteiro da Sessão principal');
  assert.equal(conversa[1].texto, 'Levante a Spec #223');
});

test('a principal de leitura leva a instrução do modo e o Roteiro, cada um num item; a sessão da Ação e a filha antiga, sem Roteiro', async () => {
  const banco = createBanco({ arquivo: ':memory:' });
  banco.criarDemanda(DEMANDA);
  registrarAcao(banco);
  const { motor, abertas } = montar({ banco });
  const id = await abrirLeitura(motor, 'analise', 'Planeje');
  await motor.abrir({ dono: DA_ACAO, modelo: 'opus', pedido: '/jp:pr-review 1015 --session', modo: 'revisao' });
  await assentar();
  assert.deepEqual(tipos(await motor.conversa(id)), ['instrucao', 'instrucao', 'voce']);
  assert.deepEqual((await motor.conversa(id)).slice(0, 2).map((i) => i.titulo), ['Instrução do modo Análise', 'Roteiro da Sessão principal']);
  assert.deepEqual(abertas[1].recebidas, ['/jp:pr-review 1015 --session']);
  // A filha antiga (Nova demanda filha) é de uma Demanda, mas não a conduz: sem o Roteiro.
  await motor.abrir({ dono: { tipo: 'demanda', ...DEMANDA }, modelo: 'opus', pedido: 'Revise o texto', roteiro: false });
  await assentar();
  assert.deepEqual(abertas[2].recebidas, ['Revise o texto']);
});

test('conta fora do plano: recusa antes do primeiro pedido, fecha e nada roda pela API', async () => {
  const { motor, abertas, store, banco } = montar({ conta: { apiKeySource: 'none', apiProvider: 'bedrock' } });
  await assert.rejects(abrir(motor), /bedrock/);
  await assentar();
  assert.equal(abertas[0].fechada, true);
  assert.deepEqual(abertas[0].recebidas, []);
  assert.equal(banco.sessao('sessao-1').encerradaEm, 1000);
  assert.deepEqual(nomes(store), ['SessionStart', 'StopFailure', 'SessionEnd']);
});

test('init com chave de API também recusa e fecha a sessão', async () => {
  const { motor, abertas, store, banco } = montar();
  const id = await abrir(motor);
  abertas[0].empurrar({ type: 'system', subtype: 'init', apiKeySource: 'ANTHROPIC_API_KEY' });
  await assentar();
  assert.equal(abertas[0].fechada, true);
  assert.equal(banco.sessao(id).encerradaEm, 1000);
  assert.deepEqual(nomes(store).slice(-2), ['StopFailure', 'SessionEnd']);
  assert.match((await motor.conversa(id)).at(-1).texto, /chave de API/);
});

test('o stream vira eventos de hook, itens da conversa e a medição do turno', async () => {
  const { motor, abertas, store, banco } = montar();
  const id = await abrir(motor, 'Rode os testes');
  const [q] = abertas;
  q.empurrar({ type: 'system', subtype: 'init', apiKeySource: 'none' });
  q.empurrar({ type: 'assistant', parent_tool_use_id: null, message: { content: [{ type: 'tool_use', name: 'Bash', input: { command: 'npm test' } }] } });
  q.empurrar({ type: 'user', parent_tool_use_id: null, message: { content: [{ type: 'tool_result', content: 'ok' }] } });
  q.empurrar({ type: 'assistant', parent_tool_use_id: 'sub', message: { content: [{ type: 'text', text: 'de dentro do subagente' }] } });
  q.empurrar({ type: 'assistant', parent_tool_use_id: null, message: { content: [{ type: 'text', text: 'Passou.' }] } });
  q.empurrar(fim({ duration_ms: 900, total_cost_usd: 0.01, modelUsage: { 'claude-haiku-5-5': { inputTokens: 10, outputTokens: 5, cacheReadInputTokens: 0, cacheCreationInputTokens: 0, costUSD: 0.01 } } }));
  await assentar();
  assert.deepEqual(nomes(store), ['SessionStart', 'UserPromptSubmit', 'SessionStart', 'PreToolUse', 'PostToolUse', 'Stop']);
  assert.equal(store.eventos[3].tool_name, 'Bash');
  assert.equal(store.eventos[3].cwd, '/u/dev/loja');
  assert.deepEqual(tipos(await motor.conversa(id)), ['instrucao', 'voce', 'ferramenta', 'claude']);
  assert.equal(motor.seq(id), 3);
  assert.equal(banco.medicao(id).turnos, 1);
  assert.equal(banco.medicao(id).total.saida, 5);
});

test('mensagem no meio do turno entra na fila (queued); com o turno acabado, abre o seguinte (delivered)', async () => {
  const { motor, abertas } = montar();
  const id = await abrir(motor, 'primeiro');
  assert.equal(await motor.enviar(id, 'segundo'), 'queued');
  abertas[0].empurrar(fim());
  await assentar();
  assert.equal(await motor.enviar(id, 'terceiro'), 'delivered');
  await assentar();
  assert.deepEqual(abertas[0].recebidas, [comRoteiro('primeiro'), 'segundo', 'terceiro']);
  assert.equal(abertas.length, 1);
});

test('Interromper para o turno sem erro, a sessão segue viva e a fila que sobrou é avisada', async () => {
  const { motor, abertas, store } = montar();
  const id = await abrir(motor, 'longo');
  await motor.enviar(id, 'depois');
  await assentar();
  // O SDK só lista em still_queued as mensagens que têm uuid: o falso devolve as que chegaram depois da primeira.
  abertas[0].naFila = abertas[0].uuids.slice(1).filter(Boolean);
  assert.deepEqual(await motor.interromper(id), { interrompida: true, naFila: 1 });
  abertas[0].empurrar(fim({ subtype: 'error_during_execution', is_error: true }));
  await assentar();
  assert.equal(abertas[0].interrupcoes, 1);
  assert.equal(abertas[0].fechada, false);
  assert.equal(nomes(store).at(-1), 'Stop');
  assert.deepEqual((await motor.conversa(id)).filter((item) => item.tipo === 'aviso').map((item) => item.texto),
    ['A mensagem que estava na fila vai no próximo turno.', 'Turno interrompido pelo painel.']);
  assert.deepEqual(await motor.interromper(id), { interrompida: false, naFila: 0 });
});

test('Encerrar com um pedido pendente: o pedido é negado, o processo fecha e a sessão sai das abertas', async () => {
  const { motor, abertas, store, banco, permissions } = montar();
  const id = await abrir(motor);
  const decisao = abertas[0].options.canUseTool('Bash', { command: 'rm -rf build' }, { signal: new AbortController().signal, toolUseID: 't1' });
  await assentar();
  assert.equal(permissions.forSession(id).length, 1);
  assert.equal(nomes(store).at(-1), 'PermissionRequest');
  assert.equal(motor.encerrar(id), true);
  assert.deepEqual(await decisao, { behavior: 'deny', message: SEM_RESPOSTA });
  assert.equal(abertas[0].fechada, true);
  assert.deepEqual(banco.sessoesAbertas(), []);
  assert.equal(nomes(store).at(-1), 'SessionEnd');
});

test('depois de reiniciar: volta Desligada; duas mensagens seguidas retomam um processo só, com o mesmo id', async () => {
  const primeiro = montar();
  const id = await abrir(primeiro.motor, 'primeiro');
  primeiro.motor.fecharTudo();
  const historico = [
    { type: 'user', parent_tool_use_id: null, message: { role: 'user', content: 'primeiro' } },
    { type: 'assistant', parent_tool_use_id: null, message: { content: [{ type: 'text', text: 'Feito.' }] } },
  ];
  const depois = montar({ banco: primeiro.banco, historico });
  depois.motor.semear();
  assert.deepEqual(nomes(depois.store), ['SessionStart']);
  assert.deepEqual(depois.store.marcas, [[id, true]]);
  const respostas = await Promise.all([depois.motor.enviar(id, 'continua'), depois.motor.enviar(id, 'e mais isto')]);
  await assentar();
  assert.equal(depois.abertas.length, 1);
  assert.equal(depois.abertas[0].options.resume, id);
  assert.equal('sessionId' in depois.abertas[0].options, false);
  assert.deepEqual(depois.abertas[0].recebidas, ['continua', 'e mais isto']);
  assert.deepEqual(respostas, ['delivered', 'queued']);
  assert.deepEqual(depois.store.marcas.at(-1), [id, false]);
  assert.deepEqual(tipos(await depois.motor.conversa(id)), ['voce', 'claude', 'voce', 'voce']);
});

test('religar (a recuperação da Mesa): retoma a Desligada sem mandar nada; a viva fica; a encerrada recusa', async () => {
  const primeiro = montar();
  const id = await abrir(primeiro.motor, 'primeiro');
  primeiro.motor.fecharTudo();
  const depois = montar({ banco: primeiro.banco });
  depois.motor.semear();
  await Promise.all([depois.motor.religar(id), depois.motor.religar(id)]);
  await depois.motor.religar(id);
  assert.equal(depois.abertas.length, 1);
  assert.equal(depois.abertas[0].options.resume, id);
  assert.deepEqual(depois.abertas[0].recebidas, []);
  assert.deepEqual(depois.store.marcas.at(-1), [id, false]);
  depois.motor.encerrar(id);
  await assert.rejects(depois.motor.religar(id), /sessão não encontrada/);
});

test('processo que cai deixa a sessão Desligada; erro no stream vira situação de erro', async () => {
  const caiu = montar();
  const id = await abrir(caiu.motor);
  caiu.abertas[0].cair();
  await assentar();
  assert.deepEqual(caiu.store.marcas.at(-1), [id, true]);
  assert.equal(caiu.abertas[0].fechada, true);
  assert.equal((await caiu.motor.interromper(id)).interrompida, false);
  const quebrou = montar();
  const outro = await abrir(quebrou.motor);
  quebrou.abertas[0].quebrar(new Error('EPIPE'));
  await assentar();
  assert.match(quebrou.store.eventos.at(-1).error, /EPIPE/);
  assert.deepEqual(quebrou.store.marcas.at(-1), [outro, true]);
  assert.equal(quebrou.abertas[0].fechada, true);
});

test('sessão encerrada não recebe mensagem', async () => {
  const { motor } = montar();
  const id = await abrir(motor);
  motor.encerrar(id);
  await assert.rejects(motor.enviar(id, 'oi'), { code: 'nao-encontrada', message: /sessão não encontrada/ });
});

test('Interromper também solta o pedido pendente: o Claude recebe "negado" e nada fica esperando', async () => {
  const { motor, abertas, permissions } = montar();
  const id = await abrir(motor);
  const decisao = abertas[0].options.canUseTool('Bash', { command: 'ls' }, { signal: new AbortController().signal, toolUseID: 't1' });
  await assentar();
  assert.equal(permissions.forSession(id).length, 1);
  await motor.interromper(id);
  assert.deepEqual(await decisao, { behavior: 'deny', message: SEM_RESPOSTA });
  assert.equal(permissions.forSession(id).length, 0);
});

test('result zerado (o claude quebrou na partida) não vira o acumulado anterior: o turno seguinte não conta em dobro', async () => {
  const { motor, abertas, banco } = montar();
  const id = await abrir(motor);
  const uso = (saida, custo) => ({ total_cost_usd: custo, modelUsage: { 'claude-haiku-5-5': { inputTokens: 0, outputTokens: saida, cacheReadInputTokens: 0, cacheCreationInputTokens: 0, costUSD: custo } } });
  abertas[0].empurrar(fim(uso(100, 0.1)));
  await assentar();
  await motor.enviar(id, 'de novo');
  abertas[0].empurrar(fim({ subtype: 'error_during_execution', is_error: true, total_cost_usd: 0 }));
  await assentar();
  await motor.enviar(id, 'mais uma');
  abertas[0].empurrar(fim(uso(130, 0.13)));
  await assentar();
  assert.equal(banco.medicao(id).total.saida, 130);
  assert.equal(banco.medicao(id).ultimo.saida, 30);
});

test('semear fecha no painel a sessão do motor que o banco já tem encerrada (o painel caiu antes de salvar o fim)', async () => {
  const primeiro = montar();
  const id = await abrir(primeiro.motor);
  primeiro.banco.encerrarSessao(id, 2000);
  const depois = montar({ banco: primeiro.banco });
  depois.store.sessoes[id] = { id, motor: true };
  depois.store.sessoes.outra = { id: 'outra' };
  depois.motor.semear();
  assert.deepEqual(depois.store.eventos, [{ hook_event_name: 'SessionEnd', session_id: id }]);
});

test('Encerrar durante a retomada: o processo novo fecha, nada é enviado e a sessão não volta como erro', async () => {
  const primeiro = montar();
  const id = await abrir(primeiro.motor, 'primeiro');
  primeiro.motor.fecharTudo();
  const depois = montar({ banco: primeiro.banco });
  depois.motor.semear();
  const envio = depois.motor.enviar(id, 'continua');
  await Promise.resolve();
  assert.equal(depois.motor.encerrar(id), true);
  await assert.rejects(envio, { code: 'encerrada', message: /sessão encerrada/ });
  await assentar();
  assert.equal(depois.abertas[0].fechada, true);
  assert.deepEqual(depois.abertas[0].recebidas, []);
  assert.deepEqual(nomes(depois.store), ['SessionStart', 'SessionEnd']);
  assert.deepEqual(depois.store.marcas, [[id, true]]);
});

test('Encerrar durante o abrir: o abrir recusa, o processo fecha e a sessão sai uma vez só', async () => {
  const { motor, abertas, store } = montar();
  const aberta = abrir(motor);
  assert.equal(motor.encerrar('sessao-1'), true);
  await assert.rejects(aberta, { code: 'encerrada', message: /sessão encerrada/ });
  await assentar();
  assert.equal(abertas[0].fechada, true);
  assert.deepEqual(abertas[0].recebidas, []);
  assert.deepEqual(nomes(store), ['SessionStart', 'SessionEnd']);
});

test('erro fora do stream ao desligar a sessão vai para onErro, sem rejeição solta', async () => {
  const erros = [];
  const { motor, abertas, store } = montar({ onErro: (contexto, erro) => erros.push([contexto, erro.message]) });
  await abrir(motor);
  store.marcarMotor = () => { throw new Error('disco cheio'); };
  abertas[0].cair();
  await assentar();
  assert.deepEqual(erros, [['sessão do motor sessao-1', 'disco cheio']]);
});

test('o título da demanda fica guardado por sessão: ao abrir e ao semear depois de reiniciar', async () => {
  const primeiro = montar();
  const id = await abrir(primeiro.motor);
  assert.equal(primeiro.motor.titulo(id), 'Filtro de período');
  assert.equal(primeiro.motor.titulo('outra'), undefined);
  primeiro.motor.fecharTudo();
  const depois = montar({ banco: primeiro.banco });
  assert.equal(depois.motor.titulo(id), undefined);
  depois.motor.semear();
  assert.equal(depois.motor.titulo(id), 'Filtro de período');
});

test('a sessão da Ação volta com o título da Ação ao semear depois de reiniciar', async () => {
  const primeiro = montar();
  registrarAcao(primeiro.banco);
  const id = await primeiro.motor.abrir({ dono: DA_ACAO, modelo: 'opus', pedido: '/jp:pr-review 1015 --session', modo: 'revisao' });
  primeiro.motor.fecharTudo();
  const depois = montar({ banco: primeiro.banco });
  depois.motor.semear();
  assert.equal(depois.motor.titulo(id), 'Review #1015');
});

const estado = (state) => ({ type: 'system', subtype: 'session_state_changed', state });
/** accountInfo que só responde quando o teste manda. */
function contaAdiada() {
  let responder;
  const conta = () => new Promise((resolve) => { responder = () => resolve(PLANO); });
  return { conta, responder: () => responder() };
}

test('mensagem na fila vira o segundo turno: ele conta como ocupado, volta a trabalhando e Interromper o para', async () => {
  const { motor, abertas, store } = montar();
  const id = await abrir(motor, 'primeiro');
  const [q] = abertas;
  q.empurrar(estado('running'));
  await assentar();
  assert.equal(await motor.enviar(id, 'segundo'), 'queued');
  q.empurrar(fim());
  q.empurrar(estado('running'));
  await assentar();
  assert.deepEqual(nomes(store).slice(-2), ['Stop', 'UserPromptSubmit']);
  assert.equal(store.eventos.at(-1).prompt, 'segundo');
  assert.equal(store.get(id).status, 'working');
  assert.equal(await motor.enviar(id, 'terceiro'), 'queued');
  assert.equal((await motor.interromper(id)).interrompida, true);
  assert.equal(q.interrupcoes, 1);
});

test('ordem real do CLI: o turno da fila começa no init, sem um segundo running', async () => {
  const { motor, abertas, store } = montar();
  const id = await abrir(motor, 'primeiro');
  const [q] = abertas;
  q.empurrar(estado('running'));
  q.empurrar({ type: 'system', subtype: 'init', apiKeySource: 'none' });
  await assentar();
  assert.deepEqual(nomes(store), ['SessionStart', 'UserPromptSubmit', 'SessionStart']);
  assert.equal(await motor.enviar(id, 'segundo'), 'queued');
  q.empurrar(fim());
  q.empurrar({ type: 'system', subtype: 'init', apiKeySource: 'none' });
  await assentar();
  assert.equal(store.get(id).status, 'working');
  assert.deepEqual(nomes(store).slice(-3), ['Stop', 'UserPromptSubmit', 'SessionStart']);
  assert.equal(store.eventos.at(-2).prompt, 'segundo');
  assert.equal((await motor.interromper(id)).interrompida, true);
  q.empurrar(fim());
  q.empurrar(estado('idle'));
  await assentar();
  assert.equal(await motor.enviar(id, 'terceiro'), 'delivered');
});

test('running com a sessão já trabalhando não repete o começo de turno; idle libera a sessão', async () => {
  const { motor, abertas, store } = montar();
  const id = await abrir(motor, 'primeiro');
  abertas[0].empurrar(estado('running'));
  await assentar();
  assert.deepEqual(nomes(store), ['SessionStart', 'UserPromptSubmit']);
  abertas[0].empurrar(estado('idle'));
  await assentar();
  assert.equal(await motor.enviar(id, 'segundo'), 'delivered');
});

test('mensagem de outra tela durante o abrir espera o mesmo processo: nada de segundo processo', async () => {
  const { conta, responder } = contaAdiada();
  const { motor, abertas } = montar({ conta });
  const aberta = abrir(motor, 'primeiro');
  const envio = motor.enviar('sessao-1', 'da outra tela');
  await assentar();
  responder();
  assert.equal(await aberta, 'sessao-1');
  assert.equal(await envio, 'queued');
  await assentar();
  assert.equal(abertas.length, 1);
  assert.deepEqual(abertas[0].recebidas, [comRoteiro('primeiro'), 'da outra tela']);
});

test('processo que cai enquanto a conta é conferida: o abrir recusa e não fica sessão viva', async () => {
  const { conta, responder } = contaAdiada();
  const { motor, abertas, banco } = montar({ conta });
  const aberta = abrir(motor);
  await assentar();
  abertas[0].cair();
  await assentar();
  responder();
  await assert.rejects(aberta, /parou/);
  assert.equal(banco.sessao('sessao-1').encerradaEm, 1000);
  assert.deepEqual(await motor.interromper('sessao-1'), { interrompida: false, naFila: 0 });
});

test('o claude que não responde no prazo não abre, e o motivo é a demora', async () => {
  const { motor, abertas, banco } = montar({ conta: () => new Promise(() => {}), limiteConta: 5 });
  await assert.rejects(abrir(motor), /^Error: o claude demorou demais para abrir \(mais de 0 s\); tente de novo$/);
  assert.equal(abertas[0].fechada, true);
  assert.deepEqual(abertas[0].recebidas, []);
  assert.equal(banco.sessao('sessao-1').encerradaEm, 1000);
});

test('na VPS o prazo para abrir é o dela, maior que o do Mac', async () => {
  const { motor } = montar({ conta: () => new Promise((resolve) => { setTimeout(resolve, 20, PLANO); }), limiteConta: 5, limiteContaVps: 500 });
  assert.equal(await abrirNaVps(motor), 'sessao-1');
});

test('na VPS que não responde no prazo, o motivo diz a máquina e que ela pode estar carregada', async () => {
  const { motor, abertas } = montar({ conta: () => new Promise(() => {}), limiteContaVps: 5 });
  await assert.rejects(abrirNaVps(motor), /^Error: o claude da vps-dev demorou demais para abrir \(mais de 0 s\); a máquina pode estar carregada, tente de novo$/);
  assert.equal(abertas[0].fechada, true);
});

test('o prazo da VPS é maior que o do Mac', () => {
  assert.ok(LIMITE_CONTA_VPS_MS > LIMITE_CONTA_MS);
});

test('retomada recusada pela garantia do plano encerra a sessão em vez de deixá-la Desligada', async () => {
  const primeiro = montar();
  const id = await abrir(primeiro.motor);
  primeiro.motor.fecharTudo();
  const depois = montar({ banco: primeiro.banco, conta: { apiKeySource: 'none', apiProvider: 'bedrock' } });
  depois.motor.semear();
  await assert.rejects(depois.motor.enviar(id, 'continua'), /bedrock/);
  await assentar();
  assert.equal(depois.abertas[0].fechada, true);
  assert.deepEqual(depois.abertas[0].recebidas, []);
  assert.equal(depois.banco.sessao(id).encerradaEm, 1000);
  assert.deepEqual(nomes(depois.store), ['SessionStart', 'StopFailure', 'SessionEnd']);
  assert.match((await depois.motor.conversa(id)).at(-1).texto, /bedrock/);
});

test('retomada que passa do prazo não encerra: a sessão fica Desligada para a próxima mensagem', async () => {
  const primeiro = montar();
  const id = await abrir(primeiro.motor);
  primeiro.motor.fecharTudo();
  const depois = montar({ banco: primeiro.banco, conta: () => new Promise(() => {}), limiteConta: 5 });
  depois.motor.semear();
  await assert.rejects(depois.motor.enviar(id, 'continua'), /demorou demais para abrir/);
  await assentar();
  assert.equal(depois.abertas[0].fechada, true);
  assert.equal(depois.banco.sessao(id).encerradaEm, null);
  assert.equal(nomes(depois.store).includes('SessionEnd'), false);
});

const USO = { duration_ms: 900, total_cost_usd: 0.01, modelUsage: { 'claude-haiku-5-5': { inputTokens: 10, outputTokens: 5, cacheReadInputTokens: 0, cacheCreationInputTokens: 0, costUSD: 0.01 } } };

test('abrir na VPS: o claude do Mac como executável, uma pasta do Mac no cwd e o ssh com a pasta de lá', async () => {
  const { motor, abertas, banco, spawn } = montar();
  const id = await abrirNaVps(motor);
  const { options } = abertas[0];
  assert.equal(options.pathToClaudeCodeExecutable, '/u/.local/bin/claude');
  assert.equal(options.cwd, '/u/painel');
  assert.equal(options.sessionId, id);
  assert.equal(banco.sessao(id).maquina, 'vps-dev');
  assert.equal(banco.sessao(id).cwd, '/home/dev/projects/loja');
  const sinal = new AbortController().signal;
  options.spawnClaudeCodeProcess({ command: '/u/.local/bin/claude', args: ['--output-format', 'stream-json'], cwd: '/u/painel', env: options.env, signal: sinal });
  const [{ bin, argv, opcoes }] = spawn.chamadas;
  assert.equal(bin, 'ssh');
  assert.deepEqual(argv.slice(-3, -1), ['--', 'vps-dev']);
  assert.match(argv.at(-1), /^for V in LOG_JOB_URL LOG_JOB_API_KEY; do .*; done; cd '\/home\/dev\/projects\/loja' && exec env /);
  assert.match(argv.at(-1), / PAINEL_MOTOR='1' /);
  assert.match(argv.at(-1), / claude '--output-format' 'stream-json'$/);
  assert.equal(opcoes.signal, sinal);
});

test('Perfil do painel: no Mac e na VPS, só o CLAUDE.md do projeto, os plugins da lista, o modo auto, sem conectores do claude.ai nem memória automática', async () => {
  const { motor, abertas, spawn } = montar();
  await abrir(motor);
  await abrirNaVps(motor);
  for (const { options } of abertas) {
    assert.deepEqual(options.settingSources, ['project']);
    assert.deepEqual(options.settings.enabledPlugins, {
      'mattpocock-skills@claude-plugins-official': true, 'ponytail@ponytail': true, 'jaguar-plus@onebeat': true,
      'qa-system@qa-auto-system': true, 'log-job@log-job': true,
    });
    assert.equal(options.settings.permissions.defaultMode, 'auto');
    assert.equal(options.env.ENABLE_CLAUDEAI_MCP_SERVERS, 'false');
    assert.equal(options.env.CLAUDE_CODE_DISABLE_AUTO_MEMORY, '1');
  }
  abertas[1].options.spawnClaudeCodeProcess({ command: 'claude', args: [], env: abertas[1].options.env, signal: undefined });
  const comando = spawn.chamadas[0].argv.at(-1);
  assert.match(comando, / ENABLE_CLAUDEAI_MCP_SERVERS='false' /, 'o desligamento dos conectores chega ao claude de lá');
  assert.match(comando, / CLAUDE_CODE_DISABLE_AUTO_MEMORY='1' /);
});

test('Perfil do painel: o log-job recebe a chave do settings.json da própria Máquina, e só ela; na VPS o valor não passa pelo ssh', async () => {
  const settings = JSON.stringify({ env: { LOG_JOB_URL: 'https://log.exemplo', LOG_JOB_API_KEY: 'chave-do-mac', OUTRA: 'fica' }, model: 'opus' });
  const { motor, abertas, spawn } = montar({ settingsDoMac: () => settings });
  await abrir(motor);
  await abrirNaVps(motor);
  const [mac, vps] = abertas.map((q) => q.options.env);
  assert.equal(mac.LOG_JOB_URL, 'https://log.exemplo');
  assert.equal(mac.LOG_JOB_API_KEY, 'chave-do-mac');
  assert.equal('OUTRA' in mac, false, 'do settings.json do usuário só vem o log-job');
  abertas[1].options.spawnClaudeCodeProcess({ command: 'claude', args: [], env: vps, signal: undefined });
  const comando = spawn.chamadas[0].argv.at(-1);
  assert.equal(comando.includes('chave-do-mac'), false, 'a chave do Mac não vai para a VPS');
  assert.match(comando, /LOG_JOB_URL LOG_JOB_API_KEY; do .*"\$HOME\/\.claude\/settings\.json".*cd '\/home\/dev\/projects\/loja' && exec env /, 'a VPS lê a dela, antes de abrir o claude');
});

test('Perfil do painel: sem settings.json ou sem o log-job nele, a sessão abre assim mesmo', async () => {
  for (const settingsDoMac of [() => { throw new Error('ENOENT'); }, () => 'não é json', () => '{"env":{"LOG_JOB_URL":3}}']) {
    const { motor, abertas } = montar({ settingsDoMac });
    await abrir(motor);
    assert.equal('LOG_JOB_URL' in abertas[0].options.env, false);
  }
});

test('Perfil do painel: o plugin da lista que falta na Máquina aparece no Detalhe, e a sessão segue', async () => {
  // Como o init do claude real: `name` é o do plugin.json (o jaguar-plus se chama jp), `source` é a chave instalada.
  const instalado = (source) => ({ name: source === 'jaguar-plus@onebeat' ? 'jp' : source.split('@')[0], path: '/home/dev/.claude/plugins/cache/x/1.0.0', source });
  const { motor, abertas, store } = montar();
  const id = await abrirNaVps(motor);
  abertas[0].empurrar({ type: 'system', subtype: 'init', apiKeySource: 'none',
    plugins: ['mattpocock-skills@claude-plugins-official', 'jaguar-plus@onebeat', 'qa-system@qa-auto-system', 'cc-plugin-telemetry@builtin'].map(instalado) });
  await assentar();
  assert.deepEqual((await motor.conversa(id)).filter((item) => item.tipo === 'aviso').map((item) => item.texto),
    ['Plugins do Perfil do painel que faltam na vps-dev: ponytail, log-job. A sessão segue sem eles.']);
  assert.equal(store.marcas.some(([, desligada]) => desligada), false);
  const completo = await abrir(motor);
  abertas[1].empurrar({ type: 'system', subtype: 'init', apiKeySource: 'none',
    plugins: ['mattpocock-skills@claude-plugins-official', 'ponytail@ponytail', 'jaguar-plus@onebeat', 'qa-system@qa-auto-system', 'log-job@log-job'].map(instalado) });
  await assentar();
  assert.equal((await motor.conversa(completo)).some((item) => item.tipo === 'aviso'), false);
});

test('ssh da VPS: o CLAUDE_CODE_* herdado do processo do painel fica fora da linha de comando; o que o motor e o SDK somam vai', async () => {
  const antes = process.env.CLAUDE_CODE_TESTE_HERDADO;
  process.env.CLAUDE_CODE_TESTE_HERDADO = 'segredo-herdado';
  try {
    const { motor, abertas, spawn } = montar();
    await abrirNaVps(motor);
    const { options } = abertas[0];
    assert.equal(options.env.CLAUDE_CODE_TESTE_HERDADO, 'segredo-herdado');
    options.spawnClaudeCodeProcess({ command: 'claude', args: [], env: { ...options.env, CLAUDE_CODE_ENTRYPOINT: 'sdk-teste' }, signal: undefined });
    const comando = spawn.chamadas[0].argv.at(-1);
    assert.equal(comando.includes('segredo-herdado'), false);
    assert.match(comando, / CLAUDE_CODE_EMIT_SESSION_STATE_EVENTS='1' /);
    assert.match(comando, / CLAUDE_CODE_ENTRYPOINT='sdk-teste' /);
  } finally {
    if (antes === undefined) delete process.env.CLAUDE_CODE_TESTE_HERDADO;
    else process.env.CLAUDE_CODE_TESTE_HERDADO = antes;
  }
});

test('sessão da VPS: todo evento vai ao store com a máquina, e o fim do turno lê o transcript de lá com os turnos do banco', async () => {
  const { motor, abertas, store, run } = montar({ respostas: [['custom-title', '{"type":"custom-title","customTitle":"Loja na VPS"}\n']] });
  const id = await abrirNaVps(motor);
  abertas[0].empurrar(fim(USO));
  await assentar();
  assert.deepEqual(nomes(store), ['SessionStart', 'UserPromptSubmit', 'Stop']);
  assert.ok(store.origens.every((origem) => origem === 'vps-dev'));
  assert.ok(run.chamadas.length > 0 && run.chamadas.every((c) => c.maquina === 'vps-dev'));
  assert.match(run.chamadas[0].script, /"\$HOME\/\.claude\/projects\/-home-dev-projects-loja\/sessao-1\.jsonl"/);
  const ultimo = store.aplicados.at(-1);
  assert.equal(ultimo.id, id);
  assert.equal(ultimo.machine, 'vps-dev');
  assert.equal(ultimo.resumo.meta.title, 'Loja na VPS');
  assert.equal(ultimo.resumo.meta.turns, 1);
});

test('pedido de permissão da sessão da VPS entra no store com a máquina', async () => {
  const { motor, abertas, store } = montar();
  await abrirNaVps(motor);
  const parar = new AbortController();
  const decisao = abertas[0].options.canUseTool('Bash', { command: 'ls' }, { signal: parar.signal });
  await assentar();
  assert.equal(store.eventos.at(-1).hook_event_name, 'PermissionRequest');
  assert.equal(store.origens.at(-1), 'vps-dev');
  parar.abort();
  await decisao;
});

/** Promessa que o teste resolve quando quer. */
function adiada() {
  let resolver;
  const promessa = new Promise((resolve) => { resolver = resolve; });
  return { promessa, resolver };
}

test('retomar na VPS: lê o histórico de lá e encerra o claude que sobrou, juntos, antes de retomar na máquina do banco', async () => {
  const primeiro = montar();
  const id = await abrirNaVps(primeiro.motor, 'primeiro');
  primeiro.motor.fecharTudo();
  const historico = [
    '{"type":"user","message":{"role":"user","content":"primeiro"}}',
    '{"type":"assistant","message":{"content":[{"type":"text","text":"Feito."}]}}',
  ].join('\n');
  const leitura = adiada();
  const pkill = adiada();
  const depois = montar({ banco: primeiro.banco, respostas: [['tail -c 3000000', () => leitura.promessa], ['pkill', () => pkill.promessa]] });
  depois.motor.semear();
  const enviada = depois.motor.enviar(id, 'continua');
  await assentar();
  const scripts = () => depois.run.chamadas.map((c) => c.script);
  assert.ok(scripts().some((s) => s.includes('tail -c 3000000')), 'leu o histórico');
  assert.ok(scripts().includes(scriptDoPkill(id)), 'mandou o pkill sem esperar o histórico');
  pkill.resolver('');
  await assentar();
  assert.equal(depois.abertas.length, 0, 'o processo novo espera o histórico');
  leitura.resolver(historico);
  assert.equal(await enviada, 'delivered');
  await assentar();
  assert.equal(depois.abertas.length, 1);
  assert.equal(depois.abertas[0].options.resume, id);
  assert.equal(typeof depois.abertas[0].options.spawnClaudeCodeProcess, 'function');
  assert.ok(depois.store.origens.every((origem) => origem === 'vps-dev'));
  assert.deepEqual(tipos(await depois.motor.conversa(id)), ['voce', 'claude', 'voce']);
});

test('retomar na VPS: o processo novo também espera o pkill', async () => {
  const primeiro = montar();
  const id = await abrirNaVps(primeiro.motor);
  primeiro.motor.fecharTudo();
  const pkill = adiada();
  const depois = montar({ banco: primeiro.banco, respostas: [['pkill', () => pkill.promessa]] });
  depois.motor.semear();
  const enviada = depois.motor.enviar(id, 'continua');
  await assentar();
  assert.equal(depois.abertas.length, 0);
  pkill.resolver('');
  assert.equal(await enviada, 'delivered');
  assert.equal(depois.abertas.length, 1);
});

test('máquina que saiu dos Ajustes: a retomada falha com o motivo e nenhum processo abre', async () => {
  const primeiro = montar();
  const id = await abrirNaVps(primeiro.motor);
  primeiro.motor.fecharTudo();
  const depois = montar({ banco: primeiro.banco, maquinas: [] });
  depois.motor.semear();
  await assert.rejects(depois.motor.enviar(id, 'continua'), /a máquina vps-dev não está mais nos Ajustes/);
  assert.equal(depois.abertas.length, 0);
  assert.match(depois.store.eventos.at(-1).error, /não consegui retomar a sessão: a máquina vps-dev não está mais nos Ajustes/);
});

test('histórico da VPS que não vem: a conversa mostra o aviso e a sessão segue', async () => {
  const primeiro = montar();
  const id = await abrirNaVps(primeiro.motor);
  primeiro.motor.fecharTudo();
  const depois = montar({ banco: primeiro.banco, respostas: [['tail -c 3000000', new Error('demorou demais para responder')]] });
  depois.motor.semear();
  assert.equal(await depois.motor.enviar(id, 'continua'), 'delivered');
  const [primeiroItem] = await depois.motor.conversa(id);
  assert.deepEqual([primeiroItem.tipo, primeiroItem.texto], ['aviso', 'histórico indisponível']);
});

test('histórico que falhou: o aviso fica até a próxima leitura dar certo, e aí a conversa de lá o substitui', async () => {
  const primeiro = montar();
  const id = await abrirNaVps(primeiro.motor);
  primeiro.motor.fecharTudo();
  const historico = [
    '{"type":"user","message":{"role":"user","content":"primeiro"}}',
    '{"type":"assistant","message":{"content":[{"type":"text","text":"Feito."}]}}',
  ].join('\n');
  let falhar = true;
  const depois = montar({ banco: primeiro.banco, respostas: [['tail -c 3000000', () => (falhar ? new Error('demorou demais para responder') : historico)]] });
  depois.motor.semear();
  await depois.motor.enviar(id, 'continua');
  assert.deepEqual(tipos(await depois.motor.conversa(id)), ['aviso', 'voce']);
  const seqAntes = depois.motor.seq(id);
  falhar = false;
  assert.deepEqual(tipos(await depois.motor.conversa(id)), ['voce', 'claude']);
  assert.ok(depois.motor.seq(id) > seqAntes, 'o detalhe relê');
  const leituras = () => depois.run.chamadas.filter((c) => c.script.includes('tail -c 3000000')).length;
  const feitas = leituras();
  await depois.motor.conversa(id);
  assert.equal(leituras(), feitas, 'depois de dar certo, não lê de novo');
});

test('ssh que sai com 127: a sessão fica Desligada com o motivo dito na tela', async () => {
  const { motor, abertas, store, spawn } = montar();
  const id = await abrirNaVps(motor);
  const { options } = abertas[0];
  options.spawnClaudeCodeProcess({ command: 'claude', args: [], env: options.env, signal: undefined });
  spawn.chamadas[0].filho.emit('exit', 127, null);
  abertas[0].quebrar(new Error('Claude Code process exited with code 127'));
  await assentar();
  assert.equal(store.eventos.find((e) => e.hook_event_name === 'StopFailure').error, 'o claude parou: o claude não foi encontrado na vps-dev (PATH do ssh sem login)');
  assert.deepEqual(store.marcas.at(-1), [id, true]);
});

test('sessão da VPS que cai: uma linha sessao.caiu com a sessão, a máquina, o motivo e o stderr do ssh', async () => {
  const linhas = [];
  const { motor, abertas, spawn } = montar({ onErro: (contexto, erro, campos) => linhas.push({ contexto, ...campos }) });
  const id = await abrirNaVps(motor);
  const { options } = abertas[0];
  options.spawnClaudeCodeProcess({ command: 'claude', args: [], env: options.env, signal: undefined });
  spawn.chamadas[0].filho.stderr.emit('data', 'Timeout, server vps-dev not responding.\n');
  spawn.chamadas[0].filho.emit('exit', 255, null);
  abertas[0].quebrar(new Error('Claude Code process exited with code 255'));
  await assentar();
  assert.deepEqual(linhas, [{
    contexto: `sessão do motor ${id.slice(0, 8)}`, evento: 'sessao.caiu', sessao: id, maquina: 'vps-dev',
    porque: 'a conexão ssh com a vps-dev caiu ou não abriu', erro: 'Timeout, server vps-dev not responding.',
  }]);
});

for (const [como, fecharSessao] of [['Encerrar', (motor, id) => motor.encerrar(id)], ['desligar o painel', (motor) => motor.fecharTudo()]]) {
  test(`${como} numa sessão da VPS: o ssh que sai com 255 depois do close não vira erro na tela`, async () => {
    const erros = [];
    const { motor, abertas, store, spawn } = montar({ onErro: (contexto, erro) => erros.push(`${contexto}: ${erro.message}`) });
    const id = await abrirNaVps(motor);
    const { options } = abertas[0];
    options.spawnClaudeCodeProcess({ command: 'claude', args: [], env: options.env, signal: undefined });
    fecharSessao(motor, id);
    spawn.chamadas[0].filho.emit('exit', 255, null);
    abertas[0].quebrar(new Error('Claude Code process exited with code 255'));
    await assentar();
    assert.equal(store.eventos.some((e) => e.hook_event_name === 'StopFailure'), false);
    assert.deepEqual(erros, []);
    assert.equal(store.marcas.some(([, desligada]) => desligada), false);
  });
}

test('claude da VPS com versão diferente da do Mac vai ao log', async () => {
  const erros = [];
  const { motor, abertas } = montar({ onErro: (contexto, erro) => erros.push(`${contexto}: ${erro.message}`) });
  await abrir(motor);
  abertas[0].empurrar({ type: 'system', subtype: 'init', apiKeySource: 'none', claude_code_version: '2.1.340' });
  await abrirNaVps(motor);
  abertas[1].empurrar({ type: 'system', subtype: 'init', apiKeySource: 'none', claude_code_version: '2.1.300' });
  await assentar();
  assert.deepEqual(erros, ['claude da vps-dev: versão 2.1.300, diferente da do Mac (2.1.340)']);
});

test('transcript da VPS: pedidos durante uma leitura viram uma releitura só, e a leitura que falha vai ao log sem travar as seguintes', async () => {
  const pendentes = [];
  const erros = [];
  const { motor, abertas, store, run } = montar({
    onErro: (contexto, erro) => erros.push(`${contexto}: ${erro.message}`),
    respostas: [['custom-title', () => new Promise((resolve, reject) => { pendentes.push({ resolve, reject }); })]],
  });
  const id = await abrirNaVps(motor); // SessionStart abre a leitura; o UserPromptSubmit chega no meio dela
  abertas[0].empurrar(fim(USO)); // o Stop também
  await assentar();
  const leituras = () => run.chamadas.filter((c) => c.script.includes('custom-title')).length;
  assert.equal(leituras(), 1);
  pendentes[0].reject(new Error('a conexão caiu'));
  await assentar();
  assert.deepEqual(erros, ['transcript da vps-dev: a conexão caiu']);
  assert.equal(leituras(), 2, 'uma releitura só pelos dois pedidos');
  pendentes[1].resolve('{"type":"custom-title","customTitle":"Loja na VPS"}\n');
  await assentar();
  assert.equal(leituras(), 2);
  assert.equal(store.aplicados.at(-1).resumo.meta.title, 'Loja na VPS');
  await motor.enviar(id, 'mais uma');
  await assentar();
  assert.equal(leituras(), 3, 'a leitura seguinte abre normalmente');
  pendentes[2].resolve('{"type":"custom-title","customTitle":"Outro"}\n');
  await assentar();
  assert.equal(store.aplicados.at(-1).resumo.meta.title, 'Outro');
});

const gancho = (q, evento = 'PreToolUse') => q.options.hooks[evento][0].hooks[0];
const sinal = () => ({ signal: new AbortController().signal });
const usou = { modelUsage: { 'claude-opus-5-5': { inputTokens: 10, outputTokens: 5, cacheReadInputTokens: 0, cacheCreationInputTokens: 0, costUSD: 0.01 } } };

test('Investigação: a trava e o servidor do painel no query; a instrução na frente do primeiro pedido, num turno só', async () => {
  const { motor, abertas, store, banco } = montar();
  const id = await abrirLeitura(motor);
  await assentar();
  const [q] = abertas;
  assert.equal(banco.sessao(id).modo, 'investigacao');
  assert.equal(q.options.hooks.PreToolUse[0].onFailure, 'block');
  assert.equal(q.options.hooks.PreSkillShellCommand.length, 1);
  assert.equal(q.options.mcpServers.painel.name, 'painel');
  assert.deepEqual(q.recebidas, [comRoteiro('Ache a duplicidade', 'investigacao')]);
  assert.equal(store.eventos.find((e) => e.hook_event_name === 'UserPromptSubmit').prompt, 'Ache a duplicidade');
  const conversa = await motor.conversa(id);
  assert.deepEqual(tipos(conversa), ['instrucao', 'instrucao', 'voce']);
  assert.equal(conversa[0].titulo, 'Instrução do modo Investigação');
});

test('a Investigação de uma Ação (a Divergência) lê o histórico e o log dela pelo servidor do painel; a de uma demanda, não', async () => {
  const banco = createBanco({ arquivo: ':memory:' });
  banco.criarDemanda(DEMANDA);
  registrarAcao(banco);
  const filtros = [];
  const linhas = [{ em: new Date(1).toISOString(), evento: 'acao.transicao', acao: 'a1', msg: 'review: → registrada' }, { em: new Date(1).toISOString(), evento: 'x', acao: 'outra', msg: 'outra' }];
  const { motor, abertas, ferramentas } = montar({ banco, lerLog: (f) => { filtros.push(f); return linhas; }, raiaDe: () => 'LOJA' });
  await abrirLeitura(motor);
  await assentar();
  assert.deepEqual(abertas[0].options.mcpServers.painel.tools.map((t) => t.nome), ['abrir_filha', 'entregar', 'propor_modo'], 'a da demanda (a principal): sem as leituras');
  await motor.abrir({ dono: DA_ACAO, modelo: 'opus', pedido: 'Investigue', modo: 'investigacao' });
  await assentar();
  assert.deepEqual(abertas[1].options.mcpServers.painel.tools.map((t) => t.nome),
    ['entregar', 'propor_modo', 'historico_da_acao', 'log', 'transcript_da_acao', 'devflow', 'sono_do_mac', 'alarmes_e_checkups', 'propor_saida']);
  const historico = JSON.parse((await ferramentas.registradas.historico_da_acao({})).content[0].text);
  assert.equal(historico.acao.titulo, 'Review #1015');
  const log = JSON.parse((await ferramentas.registradas.log({})).content[0].text);
  assert.deepEqual(log.linhas.map((l) => l.msg), ['review: → registrada']);
  assert.equal(filtros[0].ate, 1000);
});

test('propor_saida na Investigação vira uma linha na conversa e avisa a Mesa, que relê o cartão', async () => {
  const banco = createBanco({ arquivo: ':memory:' });
  banco.criarDemanda(DEMANDA);
  registrarAcao(banco);
  banco.transitarAcao('a1', { estado: 'divergencia', motivo: 'parou de dar sinal' }, { em: 2, de: 'registrada', para: 'divergencia', porQue: 'x' });
  const avisos = [];
  const { motor, ferramentas } = montar({ banco, aoRecomendar: () => avisos.push('relê') });
  const id = await motor.abrir({ dono: DA_ACAO, modelo: 'opus', pedido: 'Investigue', modo: 'investigacao' });
  await assentar();
  await ferramentas.registradas.propor_saida({ saida: 'resolver', origem: 'painel', causa: 'o Mac dormiu', nota: 'publicado', porque: 'o rascunho existe' });
  assert.equal(banco.recomendacaoDa('a1').saida, 'resolver');
  assert.equal((await motor.conversa(id)).at(-1).texto, 'Recomendou dar por resolvida');
  assert.deepEqual(avisos, ['relê']);
});

test('a Investigação de uma Ação lê o transcript na máquina da sessão, o pmset no Mac e o Dev-flow pela medição', async () => {
  const banco = createBanco({ arquivo: ':memory:' });
  banco.criarDemanda(DEMANDA);
  registrarAcao(banco);
  banco.criarSessao({ id: 'rev', acaoId: 'a1', modo: 'revisao', maquina: 'vps-dev', modelo: 'opus', cwd: '/home/dev/loja', abertaEm: 1 });
  const jsonl = JSON.stringify({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text: 'rascunho salvo' }] } });
  const pmset = '1970-01-01 00:00:00 +0000 Sleep               \tEntering Sleep state';
  const medicao = { passosAgora: async () => [], rodar: async () => '[]' };
  const { motor, run, ferramentas } = montar({ banco, raiaDe: () => 'LOJA', medicao, respostas: [['rev.jsonl', jsonl], ['pmset -g log', pmset]] });
  await motor.abrir({ dono: DA_ACAO, modelo: 'opus', pedido: 'Investigue', modo: 'investigacao' });
  await assentar();
  const ler = async (nome) => JSON.parse((await ferramentas.registradas[nome]({})).content[0].text);
  const { sessoes } = await ler('transcript_da_acao');
  assert.deepEqual(sessoes.map((s) => [s.sessao, s.itens]), [['rev', [{ tipo: 'claude', texto: 'rascunho salvo' }]]]);
  assert.deepEqual((await ler('sono_do_mac')).eventos.map((e) => e.tipo), ['Sleep']);
  assert.deepEqual(run.chamadas.map((c) => c.maquina), ['vps-dev', 'mac']);
  assert.equal((await ler('devflow')).raia, 'LOJA');
});

test('a Investigação de uma Ação fica nela: a instrução da Divergência, e nem troca de modo nem passa para Livre', async () => {
  const banco = createBanco({ arquivo: ':memory:' });
  banco.criarDemanda(DEMANDA);
  registrarAcao(banco);
  const { motor, abertas } = montar({ banco });
  const id = await motor.abrir({ dono: DA_ACAO, modelo: 'opus', pedido: 'o retrato', modo: 'investigacao' });
  await assentar();
  assert.deepEqual(abertas[0].recebidas, [primeiroPedido('investigacao', 'o retrato', { divergencia: true })]);
  await assert.rejects(motor.trocarModo(id, 'analise'), { code: 'modo-invalido', message: 'a Investigação de uma Divergência fica no modo Investigação' });
  await assert.rejects(motor.passarParaLivre(id, { pedido: 'corrija' }), { code: 'modo-invalido', message: 'a Investigação de uma Divergência fica no modo Investigação' });
  assert.equal(banco.sessao(id).modo, 'investigacao');
  assert.equal(abertas.length, 1, 'nenhuma Livre aberta');
});

test('a trava recusa Edit e anota a linha na conversa; Bash fora da lista pergunta', async () => {
  const { motor, abertas } = montar();
  const id = await abrirLeitura(motor);
  const negada = await gancho(abertas[0])({ hook_event_name: 'PreToolUse', tool_name: 'Edit', tool_input: { file_path: '/u/dev/loja/a.js' } }, 't1', sinal());
  assert.equal(negada.hookSpecificOutput.permissionDecision, 'deny');
  const ultima = (await motor.conversa(id)).at(-1);
  assert.equal(ultima.tipo, 'trava');
  assert.match(ultima.texto, /^Recusado pela trava: Edit.*\(modo Investigação, só leitura\)$/);
  const perguntada = await gancho(abertas[0])({ hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: 'git commit -m x' } }, 't2', sinal());
  assert.equal(perguntada.hookSpecificOutput.permissionDecision, 'ask');
});

test('a trava nega quando a linha da sessão some do banco (não vira Livre)', async () => {
  const { motor, abertas, banco } = montar();
  await abrirLeitura(motor);
  banco.sessao = () => undefined;
  const negada = await gancho(abertas[0])({ hook_event_name: 'PreToolUse', tool_name: 'Edit', tool_input: { file_path: '/u/a' } }, 't', sinal());
  assert.equal(negada.hookSpecificOutput.permissionDecision, 'deny');
});

test('entregar pelo servidor do painel grava a entrega e vira uma linha na conversa; propor_modo também', async () => {
  const { motor, banco, ferramentas } = montar();
  const id = await abrirLeitura(motor);
  await ferramentas.registradas.entregar({ tipo: 'achados', texto: '## Causa' });
  assert.equal(banco.ultimaEntrega('d1').tipo, 'achados');
  assert.equal((await motor.conversa(id)).at(-1).texto, 'Entregou achados à demanda');
  await ferramentas.registradas.propor_modo({ modo: 'livre', motivo: 'precisa editar' });
  assert.equal(banco.sessao(id).propostaModo, 'livre');
  assert.equal((await motor.conversa(id)).at(-1).texto, 'Propôs passar para Livre');
});

test('cada turno grava o modo da sessão', async () => {
  const { motor, abertas, banco } = montar();
  const id = await abrirLeitura(motor);
  abertas[0].empurrar(fim(usou));
  await assentar();
  assert.equal(banco.medicao(id).ultimo.modo, 'investigacao');
});

test('Investigação → Análise: mesmo id, a trava muda na hora e a instrução nova vai como uma mensagem', async () => {
  const { motor, abertas, banco } = montar();
  const id = await abrirLeitura(motor);
  banco.proporModo(id, { modo: 'analise', motivo: 'virou plano' });
  abertas[0].empurrar(fim());
  await assentar();
  assert.equal(await motor.trocarModo(id, 'analise'), 'delivered');
  await assentar();
  assert.equal(banco.sessao(id).modo, 'analise');
  assert.equal(banco.sessao(id).propostaModo, null);
  assert.equal(abertas.length, 1, 'a mesma sessão, o mesmo processo');
  assert.equal(abertas[0].recebidas.at(-1), mensagemDeTroca('analise'));
  const negada = await gancho(abertas[0])({ hook_event_name: 'PreToolUse', tool_name: 'Write', tool_input: { file_path: '/u/a' } }, 't', sinal());
  assert.match(negada.hookSpecificOutput.permissionDecisionReason, /^modo Análise:/);
  await assert.rejects(motor.trocarModo(id, 'analise'), { code: 'modo-invalido' });
  await assert.rejects(motor.trocarModo(id, 'livre'), { code: 'modo-invalido' });
});

test('trocar de modo numa sessão Desligada retoma no modo novo', async () => {
  const { motor, abertas, banco } = montar();
  const id = await abrirLeitura(motor);
  abertas[0].cair();
  await assentar();
  await motor.trocarModo(id, 'analise');
  await assentar();
  assert.equal(abertas.length, 2);
  assert.equal(abertas[1].options.resume, id);
  assert.ok(abertas[1].options.hooks, 'a retomada de uma sessão de leitura leva a trava');
  assert.equal(abertas[1].recebidas[0], mensagemDeTroca('analise'));
  assert.equal(banco.sessao(id).modo, 'analise');
});

test('trocar de modo numa sessão Desligada cuja retomada falha mantém o modo antigo', async () => {
  let chamadas = 0;
  const { motor, abertas, banco } = montar({ conta: async () => { chamadas += 1; return chamadas === 1 ? PLANO : { apiKeySource: 'none', apiProvider: 'bedrock' }; } });
  const id = await abrirLeitura(motor);
  abertas[0].cair();
  await assentar();
  await assert.rejects(motor.trocarModo(id, 'analise'), /bedrock/);
  assert.equal(banco.sessao(id).modo, 'investigacao');
});

test('trocar de modo duas vezes ao mesmo tempo numa Desligada manda uma só instrução; a segunda recebe em-andamento', async () => {
  const { motor, abertas, banco } = montar();
  const id = await abrirLeitura(motor);
  abertas[0].cair();
  await assentar();
  const primeira = motor.trocarModo(id, 'analise');
  await assert.rejects(motor.trocarModo(id, 'analise'), { code: 'em-andamento' });
  await primeira;
  await assentar();
  assert.equal(abertas.length, 2);
  assert.deepEqual(abertas[1].recebidas, [mensagemDeTroca('analise')]);
  assert.equal(banco.sessao(id).modo, 'analise');
});

test('trocar de modo com modo que não é texto é inválido, sem retomar nada', async () => {
  const { motor, abertas, banco } = montar();
  const id = await abrirLeitura(motor);
  abertas[0].cair();
  await assentar();
  await assert.rejects(motor.trocarModo(id, ['analise']), { code: 'modo-invalido' });
  assert.equal(abertas.length, 1);
  assert.equal(banco.sessao(id).modo, 'investigacao');
});

test('passar para Livre com a demanda concluída durante a abertura encerra a Livre nova e devolve encerrada', async () => {
  const { motor, banco } = montar();
  const id = await abrirLeitura(motor);
  const passando = motor.passarParaLivre(id, { pedido: 'Siga.', comEntrega: false });
  motor.concluir('d1');
  await assert.rejects(passando, { code: 'encerrada' });
  assert.ok(banco.sessoesDaDemanda('d1').every((s) => s.encerradaEm));
});

test('passar para Livre duas vezes ao mesmo tempo abre uma só sessão; a segunda recebe em-andamento', async () => {
  const { motor, abertas, banco } = montar();
  const id = await abrirLeitura(motor);
  const primeira = motor.passarParaLivre(id, { pedido: 'Siga.', comEntrega: false });
  await assert.rejects(motor.passarParaLivre(id, { pedido: 'Siga.', comEntrega: false }), { code: 'em-andamento' });
  await primeira;
  assert.equal(abertas.length, 2);
  assert.equal(banco.sessoesDaDemanda('d1').length, 2);
});

test('passar para Livre: sessão nova na mesma demanda, máquina e modelo, com o pedido e a entrega; a de leitura encerra', async () => {
  const { motor, abertas, banco, store } = montar();
  const id = await abrirLeitura(motor);
  banco.gravarEntrega({ demandaId: 'd1', sessaoId: id, modo: 'investigacao', tipo: 'achados', texto: '## Causa', criadaEm: 5 });
  banco.proporModo(id, { modo: 'livre', motivo: 'precisa editar' });
  const nova = await motor.passarParaLivre(id, { pedido: 'Siga a entrega abaixo.', comEntrega: true });
  await assentar();
  assert.equal(nova, 'sessao-2');
  assert.deepEqual([banco.sessao(nova).modo, banco.sessao(nova).demandaId, banco.sessao(nova).modelo, banco.sessao(nova).maquina], ['livre', 'd1', 'opus', 'mac']);
  assert.deepEqual(abertas[1].recebidas, [comRoteiro('Siga a entrega abaixo.\n\nEntrega da Investigação:\n\n## Causa')]);
  assert.equal('hooks' in abertas[1].options, false, 'na Livre, Edit passa como hoje');
  assert.equal(banco.sessao(id).encerradaEm, 1000);
  assert.equal(banco.sessao(id).propostaModo, null);
  assert.ok(store.eventos.some((e) => e.hook_event_name === 'SessionEnd' && e.session_id === id));
  assert.equal(banco.ultimaEntrega('d1').respondidaEm, 1000, 'a entrega anexada fica respondida');
});

test('passar para Livre sem anexar a entrega a deixa sem resposta', async () => {
  const { motor, banco } = montar();
  const id = await abrirLeitura(motor);
  banco.gravarEntrega({ demandaId: 'd1', sessaoId: id, modo: 'investigacao', tipo: 'achados', texto: '## Causa', criadaEm: 5 });
  await motor.passarParaLivre(id, { pedido: 'Siga.', comEntrega: false });
  assert.equal(banco.ultimaEntrega('d1').respondidaEm, null);
});

test('passar para Livre responde só a entrega anexada, não uma que chegou durante a abertura', async () => {
  const { motor, banco } = montar();
  const id = await abrirLeitura(motor);
  const anexada = banco.gravarEntrega({ demandaId: 'd1', sessaoId: id, modo: 'investigacao', tipo: 'achados', texto: 'a', criadaEm: 5 });
  const passando = motor.passarParaLivre(id, { pedido: 'Siga.', comEntrega: true });
  banco.gravarEntrega({ demandaId: 'd1', sessaoId: id, modo: 'investigacao', tipo: 'plano', texto: 'b', criadaEm: 6 });
  await passando;
  assert.equal(banco.ultimaEntrega('d1').respondidaEm, null, 'a mais nova não foi anexada');
  assert.equal(banco.contarEntregas('d1'), 2);
  assert.notEqual(anexada, banco.ultimaEntrega('d1').id);
});

test('passar para Livre que falha deixa a de leitura aberta, com a proposta, e devolve o motivo', async () => {
  let chamadas = 0;
  const { motor, banco } = montar({ conta: async () => { chamadas += 1; return chamadas === 1 ? PLANO : { apiKeySource: 'none', apiProvider: 'bedrock' }; } });
  const id = await abrirLeitura(motor);
  banco.proporModo(id, { modo: 'livre', motivo: 'precisa editar' });
  banco.gravarEntrega({ demandaId: 'd1', sessaoId: id, modo: 'investigacao', tipo: 'achados', texto: 'x', criadaEm: 5 });
  await assert.rejects(motor.passarParaLivre(id, { pedido: 'Siga.', comEntrega: true }), /bedrock/);
  assert.equal(banco.ultimaEntrega('d1').respondidaEm, null, 'a entrega só fica respondida se a Livre abrir');
  assert.equal(banco.sessao(id).encerradaEm, null);
  assert.equal(banco.sessao(id).propostaModo, 'livre');
  await assert.rejects(motor.passarParaLivre('sessao-2', { pedido: 'x' }), { code: 'nao-encontrada' });
});

test('Agora não limpa a proposta sem mandar nada; o detalhe relê', async () => {
  const { motor, abertas, banco } = montar();
  const id = await abrirLeitura(motor);
  await assentar();
  banco.proporModo(id, { modo: 'livre', motivo: 'x' });
  const antes = motor.seq(id);
  motor.descartarProposta(id);
  assert.equal(banco.sessao(id).propostaModo, null);
  assert.equal(abertas[0].recebidas.length, 1);
  assert.ok(motor.seq(id) > antes);
});

test('concluir encerra as sessões vivas e responde a entrega, uma vez; continuar só responde a entrega', async () => {
  const { motor, banco } = montar();
  const id = await abrirLeitura(motor);
  banco.gravarEntrega({ demandaId: 'd1', sessaoId: id, modo: 'investigacao', tipo: 'achados', texto: 'x', criadaEm: 5 });
  assert.equal(motor.continuar('d1'), true);
  assert.equal(banco.ultimaEntrega('d1').respondidaEm, 1000);
  assert.equal(banco.sessao(id).encerradaEm, null);
  banco.gravarEntrega({ demandaId: 'd1', sessaoId: id, modo: 'investigacao', tipo: 'proposta', texto: 'y', criadaEm: 6 });
  assert.equal(motor.concluir('d1'), true);
  assert.equal(banco.demanda('d1').concluidaEm, 1000);
  assert.equal(banco.ultimaEntrega('d1').respondidaEm, 1000);
  assert.equal(banco.sessao(id).encerradaEm, 1000);
  assert.equal(motor.concluir('d1'), false);
});

test('concluir encerra as outras sessões mesmo se encerrar uma delas falhar', async () => {
  const { motor, abertas, banco } = montar();
  const a = await abrirLeitura(motor);
  const b = await abrirLeitura(motor);
  abertas[0].close = () => { throw new Error('boom'); };
  assert.equal(motor.concluir('d1'), true);
  assert.equal(banco.sessao(b).encerradaEm, 1000);
  assert.ok(a);
});

test('Livre não tem trava nem as ferramentas de leitura do painel; o modo da sessão sai por motor.modo', async () => {
  const { motor, abertas } = montar();
  const id = await abrir(motor);
  assert.equal(abertas[0].options.hooks, undefined);
  assert.deepEqual(ferramentasDe(abertas[0]), ['abrir_filha'], 'só a da principal');
  assert.equal(motor.modo(id), 'livre');
  assert.equal(motor.modo('outra'), undefined);
  assert.equal(instrucaoDoModo('livre'), '');
});

test('fonteDeComandos: a viva responde do próprio processo; a Desligada dá a máquina e a pasta; encerrada e desconhecida, null', async () => {
  const { motor, abertas } = montar();
  const id = await abrir(motor);
  assert.deepEqual(await motor.fonteDeComandos(id), { itens: [{ name: 'revisar', description: 'Revisa', argumentHint: '' }] });
  assert.equal(abertas.length, 1);
  motor.fecharTudo();
  assert.deepEqual(await motor.fonteDeComandos(id), { maquina: 'mac', pasta: '/u/dev/loja' });
  assert.equal(abertas.length, 1);
  motor.encerrar(id);
  assert.equal(await motor.fonteDeComandos(id), null);
  assert.equal(await motor.fonteDeComandos('nao-existe'), null);
});

test('fonteDeComandos: a viva que não responde em 5 s lança', async () => {
  const { motor, abertas } = montar({ limiteComandos: 20 });
  const id = await abrir(motor);
  abertas[0].comandos = () => new Promise(() => {});
  await assert.rejects(motor.fonteDeComandos(id), /não respondeu a tempo/);
});

test('fonteDeComandos: com a sessão abrindo, espera o mesmo processo; se ela não termina a tempo, lança', async () => {
  const { conta, responder } = contaAdiada();
  const { motor, abertas } = montar({ conta, limiteComandos: 50 });
  const abrindo = abrir(motor);
  await assentar();
  const fonte = motor.fonteDeComandos('sessao-1');
  responder();
  assert.deepEqual(await fonte, { itens: [{ name: 'revisar', description: 'Revisa', argumentHint: '' }] });
  await abrindo;
  assert.equal(abertas.length, 1);

  const lento = montar({ conta: () => new Promise(() => {}), limiteConta: 40, limiteComandos: 20 });
  abrir(lento.motor).catch(() => {});
  await assentar();
  await assert.rejects(lento.motor.fonteDeComandos('sessao-1'), /ainda está abrindo/);
});

test('abrir com dono Ação: a sessão grava a Ação, nenhuma Demanda, e leva o título da Ação', async () => {
  const { motor, abertas, banco } = montar();
  registrarAcao(banco);
  const id = await motor.abrir({ dono: DA_ACAO, modelo: 'opus', pedido: '/jp:pr-review 1015 --session', modo: 'revisao' });
  await assentar();
  assert.equal(abertas[0].options.cwd, '/u/dev/loja');
  assert.deepEqual(abertas[0].recebidas.length, 1);
  assert.equal(banco.sessao(id).acaoId, 'a1');
  assert.equal(banco.sessao(id).demandaId, null);
  assert.equal(banco.demanda('a1'), null);
  assert.equal(motor.titulo(id), 'Review #1015');
});


// Regras do painel (Ticket #237, ADR 0016): o texto fixo que chega ao SDK no fim do system prompt do Claude Code.
const regrasQueChegaram = (q) => {
  assert.equal(q.options.systemPrompt.type, 'preset');
  assert.equal(q.options.systemPrompt.preset, 'claude_code');
  return q.options.systemPrompt.append;
};

test('Regras do painel: a sessão nova da Demanda no Mac recebe o papel, a Demanda, a Máquina e a pasta', async () => {
  const { motor, abertas } = montar({ maquinas: [{ id: 'mac', nome: 'mac-m4', tipo: 'mac' }, VPS] });
  await abrir(motor);
  await assentar();
  assert.equal(regrasQueChegaram(abertas[0]), regrasDoPainel({ dono: { tipo: 'demanda', titulo: 'Filtro de período' }, maquina: 'mac-m4', pasta: '/u/dev/loja' }));
  assert.match(abertas[0].options.systemPrompt.append, /Sessão principal da Demanda «Filtro de período».*na Máquina mac-m4\./);
  assert.deepEqual(abertas[0].recebidas, [comRoteiro('Investigue a consulta')], 'as Regras não entram no pedido');
});

test('Regras do painel: sem o Mac na lista, a Máquina é "Mac"; na VPS, a pasta de lá e o nome dela', async () => {
  const { motor, abertas } = montar();
  await abrir(motor);
  await abrirNaVps(motor);
  assert.match(regrasQueChegaram(abertas[0]), /na Máquina Mac\.\n- Escreva só no seu worktree, a pasta desta sessão \(\/u\/dev\/loja\)/);
  assert.match(regrasQueChegaram(abertas[1]), /na Máquina vps-dev\.\n- Escreva só no seu worktree, a pasta desta sessão \(\/home\/dev\/projects\/loja\)/);
});

test('Regras do painel: a sessão de uma Ação diz a Ação, não uma Demanda', async () => {
  const { motor, abertas, banco } = montar();
  registrarAcao(banco);
  await motor.abrir({ dono: DA_ACAO, modelo: 'opus', pedido: '/jp:pr-review 1015 --session', modo: 'revisao' });
  assert.match(regrasQueChegaram(abertas[0]), /^# Regras do painel\nVocê é a sessão da Ação «Review #1015» da Mesa, aberta pelo painel/);
});

test('Regras do painel: trocar de modo não as muda, nem com a sessão viva nem na retomada da Desligada', async () => {
  const { motor, abertas } = montar();
  const id = await abrirLeitura(motor);
  const regras = regrasQueChegaram(abertas[0]);
  abertas[0].empurrar(fim());
  await assentar();
  await motor.trocarModo(id, 'analise');
  await assentar();
  assert.equal(abertas.length, 1, 'a troca vai como mensagem no mesmo processo');
  assert.equal(abertas[0].recebidas.at(-1), mensagemDeTroca('analise'), 'o modo segue como prefixo da mensagem');
  abertas[0].cair();
  await assentar();
  await motor.trocarModo(id, 'investigacao');
  await assentar();
  assert.equal(abertas[1].options.resume, id);
  assert.equal(regrasQueChegaram(abertas[1]), regras);
  assert.doesNotMatch(regras, /Investigação|Análise/, 'o nome do modo fica fora das Regras');
});

test('Regras do painel: a sessão retomada depois de reiniciar o painel recebe o mesmo texto', async () => {
  const primeiro = montar();
  const id = await abrir(primeiro.motor);
  const regras = regrasQueChegaram(primeiro.abertas[0]);
  primeiro.motor.fecharTudo();
  const depois = montar({ banco: primeiro.banco });
  depois.motor.semear();
  await depois.motor.enviar(id, 'continue');
  assert.equal(regrasQueChegaram(depois.abertas[0]), regras);
});

// As Fichas na sessão (Ticket #239, ADR 0013): somadas às Regras do painel, no mesmo texto que chega ao SDK.

const FICHA_DO_CLIENTE = Object.freeze([
  { chave: 'quem-e', texto: 'Ordem dos Advogados, seccional do Rio.', nada: false },
  { chave: 'pessoas', texto: '', nada: true },
  { chave: 'rede', texto: 'Servidores: ver a skill oab-servidores.', nada: false, rede: 'oab-vpn' },
  { chave: 'bancos', texto: '', nada: false, bancos: ['oab-mysql-hml', 'oab-mysql-prod'] },
]);
const FICHA_DO_PROJETO = Object.freeze([
  { chave: 'o-que-e', texto: 'Loja virtual da seccional.', nada: false },
  { chave: 'repositorios', texto: '', nada: false, repositorios: [{ nome: 'loja-api', papel: 'backend', stack: 'Java 17' }] },
  { chave: 'ambientes', texto: '', nada: false, ambientes: [{ nome: 'HML', url: 'https://hml.loja.example' }] },
  { chave: 'dependencias', texto: '', nada: true },
  { chave: 'mais-1', titulo: 'Glossário', texto: 'Anuidade é a taxa do ano.', nada: false },
]);
const FICHAS_ESPERADAS = [
  '# Ficha do cliente «OAB-RJ»',
  'O que o dono sabe do cliente e vale para todo projeto dele. Vem do painel: não há arquivo dela.',
  '',
  '## Quem é',
  'Ordem dos Advogados, seccional do Rio.',
  '',
  '## Pessoas: nada específico',
  '',
  '## Rede e acesso',
  'Rede: oab-vpn',
  'Servidores: ver a skill oab-servidores.',
  '',
  '## Bancos',
  'Bancos do catálogo db: oab-mysql-hml, oab-mysql-prod',
  '',
  '# Ficha do projeto «loja»',
  'O que o dono sabe do projeto e o código não diz; o do código está no CLAUDE.md do repositório. Vem do painel: não há arquivo dela.',
  '',
  '## O que é',
  'Loja virtual da seccional.',
  '',
  '## Repositórios',
  '- loja-api: backend · Java 17',
  '',
  '## Ambientes',
  '- HML: https://hml.loja.example',
  '',
  '## Dependências: nada específico',
  '',
  '## Glossário',
  'Anuidade é a taxa do ano.',
].join('\n');

/** O banco com o projeto loja (dois repositórios), a Ficha dele, o Cliente (se houver) com a dele e a Demanda. */
function bancoComFichas({ cliente = 'OAB-RJ', fichaDoCliente = FICHA_DO_CLIENTE, demanda = DEMANDA } = {}) {
  const banco = createBanco({ arquivo: ':memory:' });
  if (cliente) {
    banco.salvarCliente(null, cliente);
    banco.salvarFichaDoCliente(cliente, fichaDoCliente);
  }
  banco.salvarProjeto(null, { nome: 'loja', cliente, pastas: { mac: demanda.pasta }, repositorios: ['loja-api', 'loja-web'], apelidos: [] });
  banco.salvarFichaDoProjeto('loja', FICHA_DO_PROJETO);
  banco.criarDemanda(demanda);
  return banco;
}
const regrasDaLoja = (pasta = '/u/dev/loja') => regrasDoPainel({ dono: { tipo: 'demanda', titulo: 'Filtro de período' }, maquina: 'Mac', pasta });

test('Fichas: a Demanda de um projeto com Cliente recebe as duas Fichas depois das Regras, e o pedido fica sem elas', async () => {
  const { motor, abertas } = montar({ banco: bancoComFichas() });
  await abrir(motor);
  await assentar();
  assert.equal(regrasQueChegaram(abertas[0]), `${regrasDaLoja()}\n\n${FICHAS_ESPERADAS}`);
  assert.deepEqual(abertas[0].recebidas, [comRoteiro('Investigue a consulta')]);
});

test('Fichas: o projeto sem Cliente, ou com a Ficha do cliente vazia, recebe só a Ficha do projeto', async () => {
  const soDoProjeto = FICHAS_ESPERADAS.slice(FICHAS_ESPERADAS.indexOf('# Ficha do projeto'));
  for (const banco of [bancoComFichas({ cliente: null }), bancoComFichas({ fichaDoCliente: [] })]) {
    const { motor, abertas } = montar({ banco });
    await abrir(motor);
    assert.equal(regrasQueChegaram(abertas[0]), `${regrasDaLoja()}\n\n${soDoProjeto}`);
  }
});

test('Fichas: a Análise da ficha do cliente (#249) recebe a Ficha do cliente de hoje, sem a de um projeto, e o Roteiro dela no pedido', async () => {
  const demanda = { ...DEMANDA, projeto: '', cliente: 'OAB-RJ', ficha: 'cliente' };
  const { motor, abertas } = montar({ banco: bancoComFichas({ demanda }) });
  await motor.abrir({ dono: daDemanda(demanda), modelo: 'opus', pedido: 'Analise o Cliente OAB-RJ', modo: 'analise', roteiro: ROTEIRO_DA_ANALISE_DO_CLIENTE });
  await assentar();
  const soDoCliente = FICHAS_ESPERADAS.slice(0, FICHAS_ESPERADAS.indexOf('\n\n# Ficha do projeto'));
  assert.equal(regrasQueChegaram(abertas[0]), `${regrasDaLoja()}\n\n${soDoCliente}`);
  assert.match(abertas[0].recebidas[0], /\[Roteiro da Análise da ficha do cliente\]/);
});

test('Fichas: editada no meio da sessão, a retomada segue com o texto da abertura e a sessão seguinte leva a nova', async () => {
  const { motor, abertas, banco } = montar({ banco: bancoComFichas() });
  const id = await abrir(motor);
  const doComeco = regrasQueChegaram(abertas[0]);
  banco.salvarFichaDoProjeto('loja', [{ chave: 'o-que-e', texto: 'Loja nova.', nada: false }]);
  abertas[0].cair();
  await assentar();
  await motor.enviar(id, 'continue');
  assert.equal(abertas[1].options.resume, id);
  assert.equal(regrasQueChegaram(abertas[1]), doComeco, 'o texto não muda na sessão: o cache vale');
  await abrir(motor);
  assert.match(regrasQueChegaram(abertas[2]), /## O que é\nLoja nova\.$/);
});

test('Fichas: a Livre num projeto com Fichas não deixa arquivo no git status do clone nem do worktree', async (t) => {
  const repo = repositorioDeTeste(t);
  const demanda = { ...DEMANDA, pasta: repo.a };
  const banco = bancoComFichas({ demanda });
  const run = createRunner({ controlDir: join(repo.raiz, 'ssh') });
  const { motor, abertas } = montar({ banco, worktrees: criarWorktrees({ run, pasta: repo.pastaA }) });
  const id = await motor.abrir({ dono: daDemanda(demanda), modelo: 'haiku', pedido: 'Faça o filtro' });
  assert.match(regrasQueChegaram(abertas[0]), /# Ficha do projeto «loja»/);
  assert.equal(git(repo.a, 'status', '--porcelain', '--ignored'), '');
  assert.equal(git(banco.sessao(id).worktree, 'status', '--porcelain', '--ignored'), '');
});

// Worktree próprio da Livre (#241, ADR 0015): o motor com git de verdade (test/fixtures/git-real.js) e o runner da Carga.

/** O motor sobre o clone A, com a Demanda apontando para ele e os worktrees na pasta temporária. */
function montarComGit(t, extra = {}) {
  const repo = repositorioDeTeste(t);
  const banco = createBanco({ arquivo: ':memory:' });
  banco.criarDemanda({ ...DEMANDA, pasta: repo.a });
  const run = createRunner({ controlDir: join(repo.raiz, 'ssh') });
  const montado = montar({ banco, worktrees: criarWorktrees({ run, pasta: repo.pastaA }), ...extra });
  const abrirLivre = () => montado.motor.abrir({ dono: daDemanda({ ...DEMANDA, pasta: repo.a }), modelo: 'haiku', pedido: 'Faça o filtro' });
  return { ...repo, ...montado, abrirLivre };
}

test('worktree: duas Livres no mesmo projeto e na mesma máquina abrem em worktrees próprios, e o projeto segue o clone', async (t) => {
  const { motor, abertas, banco, store, a, pastaA, abrirLivre } = montarComGit(t);
  const um = await abrirLivre();
  const dois = await abrirLivre();
  const [s1, s2] = [banco.sessao(um), banco.sessao(dois)];
  assert.notEqual(s1.worktree, s2.worktree);
  assert.ok(s1.worktree.startsWith(`${pastaA}/`) && s2.worktree.startsWith(`${pastaA}/`));
  assert.deepEqual([abertas[0].options.cwd, abertas[1].options.cwd], [s1.worktree, s2.worktree], 'o claude roda no worktree');
  assert.equal(s1.branch, 'painel/filtro-de-periodo-sessao-1');
  assert.equal(s1.base, 'main');
  assert.equal(s1.cwd, a, 'a pasta do projeto continua o clone');
  assert.ok(store.eventos.filter((e) => e.session_id === um && e.cwd).every((e) => e.cwd === a), 'e o projeto na grade sai dela');
  writeFileSync(join(s1.worktree, 'filtro.js'), 'um\n');
  assert.equal(git(s2.worktree, 'status', '--porcelain'), '', 'o que uma escreve não aparece na outra');
  assert.equal(git(a, 'status', '--porcelain'), '', 'nem no clone');
  motor.fecharTudo();
});

test('worktree: o fim do turno sobe a branch com o trabalho, e encerrar com tudo no remoto remove o worktree', async (t) => {
  const { motor, abertas, banco, remoto, b, abrirLivre } = montarComGit(t);
  const id = await abrirLivre();
  const { worktree, branch } = banco.sessao(id);
  writeFileSync(join(worktree, 'filtro.js'), 'export const filtro = 1;\n');
  abertas[0].empurrar(fim());
  await assentar();
  await motor.gitDaSessao(id);
  assert.equal(git(remoto, 'show', `refs/heads/${branch}:filtro.js`), 'export const filtro = 1;');
  // A outra máquina continua do commit que subiu.
  git(b, 'fetch', '--quiet', 'origin');
  assert.equal(git(b, 'rev-parse', `origin/${branch}`), git(worktree, 'rev-parse', 'HEAD'));

  motor.encerrar(id);
  await motor.gitDaSessao(id);
  assert.equal(existsSync(worktree), false);
});

test('worktree: encerrar com mudança sem commit deixa o worktree e diz por quê', async (t) => {
  const { motor, banco, abrirLivre } = montarComGit(t);
  const id = await abrirLivre();
  const { worktree } = banco.sessao(id);
  await assentar();
  writeFileSync(join(worktree, 'rascunho.txt'), 'não salvo\n');
  motor.encerrar(id);
  await motor.gitDaSessao(id);
  await assentar();
  assert.equal(existsSync(join(worktree, 'rascunho.txt')), true);
  const avisos = (await motor.conversa(id)).filter((item) => item.tipo === 'aviso').map((item) => item.texto);
  assert.ok(avisos.some((texto) => texto.startsWith('O worktree ficou (mudança sem commit)')), avisos.join(' | '));
});

test('worktree: push que falha aparece na conversa e a sessão segue aberta', async (t) => {
  const erros = [];
  const { motor, abertas, banco, a, raiz, abrirLivre } = montarComGit(t, { onErro: (contexto) => erros.push(contexto) });
  const id = await abrirLivre();
  git(a, 'remote', 'set-url', 'origin', join(raiz, 'nao-existe.git'));
  abertas[0].empurrar(fim());
  await assentar();
  await motor.gitDaSessao(id);
  await assentar();
  const avisos = (await motor.conversa(id)).filter((item) => item.tipo === 'aviso').map((item) => item.texto);
  assert.ok(avisos.some((texto) => texto.startsWith(`O push da branch ${banco.sessao(id).branch} falhou`)), avisos.join(' | '));
  assert.equal(banco.sessao(id).encerradaEm, null);
  assert.equal(abertas[0].fechada, false);
  assert.ok(erros.some((contexto) => contexto.startsWith('push da sessão')));
  motor.fecharTudo();
});

test('worktree: a de leitura fica no clone, e a pasta sem git abre nela com o aviso', async (t) => {
  const { motor, abertas, banco, a, raiz } = montarComGit(t);
  const leitura = await motor.abrir({ dono: daDemanda({ ...DEMANDA, pasta: a }), modelo: 'opus', pedido: 'Ache', modo: 'investigacao' });
  assert.equal(banco.sessao(leitura).worktree, null);
  assert.equal(abertas[0].options.cwd, a);

  const livre = await motor.abrir({ dono: daDemanda({ ...DEMANDA, pasta: raiz }), modelo: 'haiku', pedido: 'Faça' });
  assert.equal(banco.sessao(livre).worktree, null);
  assert.equal(abertas[1].options.cwd, raiz);
  const avisos = (await motor.conversa(livre)).filter((item) => item.tipo === 'aviso').map((item) => item.texto);
  assert.ok(avisos.some((texto) => texto.startsWith('Sem worktree')));
  motor.fecharTudo();
});

test('worktree: o git que falha ao criar recusa a abertura com o motivo', async (t) => {
  const { motor, abertas, banco, a, raiz } = montarComGit(t);
  git(a, 'remote', 'set-url', 'origin', join(raiz, 'nao-existe.git'));
  await assert.rejects(motor.abrir({ dono: daDemanda({ ...DEMANDA, pasta: a }), modelo: 'haiku', pedido: 'Faça' }), /não consegui criar o worktree/);
  assert.equal(abertas.length, 0, 'o claude nem abre');
  assert.ok(banco.sessao('sessao-1').encerradaEm);
});

test('Análise que acaba o turno sem entregar deixa a Demanda em "terminou sem entrega"; a entrega tira o estado', async () => {
  const { motor, abertas, store, banco, ferramentas } = montar();
  const estadoDe = criarEstadoDe({ banco, statusAtual: (id) => store.get(id)?.status });
  const id = await abrirLeitura(motor, 'analise', 'Planeje o filtro');
  await assentar();
  const [q] = abertas;
  q.empurrar({ type: 'system', subtype: 'init', apiKeySource: 'none' });
  await assentar();
  assert.deepEqual(estadoDe(DEMANDA.id), { estado: 'em-andamento', modo: 'analise' });
  q.empurrar({ type: 'assistant', parent_tool_use_id: null, message: { content: [{ type: 'text', text: 'Li tudo; o plano fica para depois.' }] } });
  q.empurrar(fim({ duration_ms: 900, total_cost_usd: 0.01, modelUsage: { 'claude-opus-5-5': { inputTokens: 10, outputTokens: 5, cacheReadInputTokens: 0, cacheCreationInputTokens: 0, costUSD: 0.01 } } }));
  await assentar();
  assert.deepEqual(estadoDe(DEMANDA.id), { estado: 'sem-entrega', sessaoId: id });
  await ferramentas.registradas.entregar({ tipo: 'plano', texto: 'O plano do filtro.' });
  assert.deepEqual(estadoDe(DEMANDA.id), { estado: 'sua-vez' });
});

// ---------- Sessão filha pelo cartão de Máquina (#243) ----------

const LOJA = Object.freeze({ nome: 'loja', cliente: null, pastas: { mac: '/u/dev/loja', 'vps-dev': '/home/dev/loja' }, repositorios: ['api', 'web'], apelidos: [] });
const PEDIDO_DA_FILHA = Object.freeze({
  titulo: 'Sonda do Perfil', pedido: 'Sonde se o SDK liga só os plugins do Perfil.', repositorio: '.', modo: 'livre',
  porque: 'Limpar o contexto: a sonda é curta.',
});
/** O motor com o projeto da Demanda cadastrado (a abrir_filha confere o repositório nele). */
function montarComProjeto(extra = {}) {
  const banco = createBanco({ arquivo: ':memory:' });
  banco.criarDemanda(DEMANDA);
  banco.salvarProjeto(null, LOJA, 1);
  return montar({ banco, ...extra });
}
const ferramentasDe = (q) => q.options.mcpServers?.painel?.tools.map((t) => t.nome) ?? [];

test('abrir_filha: a principal da Demanda a recebe em todo modo, sem cartão de permissão; a sessão da Ação, não', async () => {
  const banco = createBanco({ arquivo: ':memory:' });
  banco.criarDemanda(DEMANDA);
  registrarAcao(banco);
  const { motor, abertas } = montar({ banco });
  await abrir(motor);
  await abrirLeitura(motor);
  await motor.abrir({ dono: DA_ACAO, modelo: 'opus', pedido: '/jp:pr-review 1015 --session', modo: 'revisao' });
  assert.deepEqual(ferramentasDe(abertas[0]), ['abrir_filha'], 'a Livre só ganha a abrir_filha');
  assert.deepEqual(abertas[0].options.allowedTools, ['mcp__painel__abrir_filha'], 'o modo auto não a barra');
  assert.equal(abertas[0].options.hooks, undefined, 'e segue sem a trava');
  assert.ok(ferramentasDe(abertas[1]).includes('abrir_filha') && ferramentasDe(abertas[1]).includes('entregar'));
  assert.equal(ferramentasDe(abertas[2]).includes('abrir_filha'), false);
});

test('abrir_filha põe o cartão de Máquina e espera o dono: nada abre sem a escolha, e a escolha abre a filha na Máquina e responde com o id', async () => {
  const { motor, abertas, banco, ferramentas } = montarComProjeto();
  const principal = await abrir(motor);
  const resposta = ferramentas.registradas.abrir_filha({ ...PEDIDO_DA_FILHA, ticket: 'gflexdev/loja#241' });
  await assentar();
  const cartao = motor.cartaoDaFilha(principal);
  assert.deepEqual({ ...cartao, id: typeof cartao.id }, { ...PEDIDO_DA_FILHA, ticket: 'gflexdev/loja#241', id: 'string', desde: 1000 });
  assert.equal(abertas.length, 1, 'nenhuma filha abre sem o clique do dono');
  assert.equal(banco.sessoesDaDemanda('d1').length, 1);

  const filha = await motor.abrirFilha(principal, { cartao: cartao.id, maquina: 'vps-dev', pasta: '/home/dev/loja' });
  const { content, isError } = await resposta;
  assert.equal(isError, undefined);
  assert.match(content[0].text, new RegExp(`escolheu a vps-dev: a filha ${filha} .*abriu lá`));
  assert.equal(motor.cartaoDaFilha(principal), null, 'o cartão sai');
  const s = banco.sessao(filha);
  assert.deepEqual([s.demandaId, s.principalId, s.maquina, s.cwd, s.modo, s.modelo, s.titulo, s.ticket], ['d1', principal, 'vps-dev', '/home/dev/loja', 'livre', 'haiku', 'Sonda do Perfil', 'gflexdev/loja#241']);
  assert.equal(motor.titulo(filha), 'Sonda do Perfil', 'o nome da filha no painel é o título que a principal deu');
  const q = abertas[1];
  assert.ok(q.options.spawnClaudeCodeProcess, 'na vps-dev, pelo ssh');
  assert.deepEqual(q.recebidas, [primeiroPedido('livre', PEDIDO_DA_FILHA.pedido, { roteiro: roteiroDaFilha('gflexdev/loja#241', 'livre') })], 'a filha de Ticket leva o Roteiro dela, não o da principal');
  assert.match(q.options.systemPrompt.append, /Você é a Sessão filha da Demanda «Filtro de período», no Ticket gflexdev\/loja#241, aberta pelo painel \(Clawdboard\) na Máquina vps-dev/);
  assert.deepEqual(ferramentasDe(q), ['relatar'], 'uma filha não recebe a abrir_filha');
  assert.deepEqual(q.options.allowedTools, ['mcp__painel__relatar']);
  const linha = (await motor.conversa(principal)).at(-1);
  assert.deepEqual([linha.tipo, linha.filhaId, linha.maquina, linha.titulo, linha.recusa], ['filha', filha, 'vps-dev', 'Sonda do Perfil', false]);
  motor.fecharTudo();
});

test('a filha pedida pelo dono (#245) abre na Máquina escolhida como filha da principal, e a principal recebe o recado', async () => {
  const { motor, abertas, banco } = montarComProjeto();
  const principal = await abrir(motor);
  const filha = await motor.abrirFilhaDoDono(principal, {
    titulo: 'Sonda do Perfil', pedido: 'Sonde o Perfil.', modo: 'investigacao', ticket: null, maquina: 'vps-dev', pasta: '/home/dev/loja',
  });
  await assentar();
  const s = banco.sessao(filha);
  assert.deepEqual([s.demandaId, s.principalId, s.maquina, s.cwd, s.modo, s.modelo, s.titulo], ['d1', principal, 'vps-dev', '/home/dev/loja', 'investigacao', 'haiku', 'Sonda do Perfil']);
  assert.equal(abertas[1].recebidas.length, 1, 'a filha recebe o pedido');
  assert.ok(abertas[1].recebidas[0].endsWith('Sonde o Perfil.'));
  const recado = abertas[0].recebidas.at(-1);
  assert.ok(recado.startsWith('[Recado do painel]\n'), 'o recado vai à principal num bloco próprio');
  assert.match(recado, new RegExp(`O dono abriu pela página da Demanda uma filha na vps-dev: ${filha} \\(«Sonda do Perfil», Investigação\\)`));
  assert.match(recado, /Pedido: «Sonde o Perfil\.»/);
  const conversa = await motor.conversa(principal);
  assert.deepEqual(conversa.slice(-2).map((i) => [i.tipo, i.titulo]), [['filha', 'Sonda do Perfil'], ['instrucao', 'Recado do painel']]);
  assert.equal(conversa.at(-2).filhaId, filha);
  motor.fecharTudo();
});

test('a filha pedida pelo dono com o cartão da principal esperando: o recado diz que o cartão segue esperando', async () => {
  const { motor, abertas, ferramentas } = montarComProjeto();
  const principal = await abrir(motor);
  ferramentas.registradas.abrir_filha(PEDIDO_DA_FILHA);
  await assentar();
  await motor.abrirFilhaDoDono(principal, { titulo: 'Outra', pedido: 'Faça outra coisa.', modo: 'livre', ticket: null, maquina: 'vps-dev', pasta: '/home/dev/loja' });
  await assentar();
  assert.match(abertas[0].recebidas.at(-1), /Ela não responde ao seu cartão de Máquina, que segue esperando o dono\./);
  assert.ok(motor.cartaoDaFilha(principal), 'o cartão da principal continua');
  motor.fecharTudo();
});

test('a filha de um Ticket pedida pelo Mapa: o recado diz que veio do Mapa e para qual Ticket', async () => {
  const { motor, abertas } = montarComProjeto();
  const principal = await abrir(motor);
  await motor.abrirFilhaDoDono(principal, { titulo: 'Regras', pedido: 'Faça o #237.', modo: 'livre', ticket: '#237', maquina: 'vps-dev', pasta: '/home/dev/loja' });
  await assentar();
  assert.match(abertas[0].recebidas.at(-1), /O dono abriu pelo Mapa, para o Ticket #237, uma filha na vps-dev:/);
  motor.fecharTudo();
});

test('o recado que não chega à principal não desfaz a filha nem segura a resposta: a conversa da principal guarda a falha', async () => {
  const erros = [];
  let contas = 0;
  // A terceira conferência da conta é a da principal religando para o recado: ela falha.
  const conta = async () => { contas += 1; if (contas === 3) throw new Error('sem rede'); return PLANO; };
  const { motor, banco, abertas } = montarComProjeto({ conta, onErro: (contexto) => erros.push(contexto) });
  const principal = await abrir(motor);
  abertas[0].cair();
  await assentar();
  const filha = await motor.abrirFilhaDoDono(principal, { titulo: 'Sonda', pedido: 'Sonde.', modo: 'livre', ticket: null, maquina: 'vps-dev', pasta: '/home/dev/loja' });
  assert.equal(banco.sessao(filha).principalId, principal, 'a filha abriu');
  await assentar();
  assert.ok(erros.some((e) => /recado/.test(e)), 'a falha vai ao log');
  assert.ok((await motor.conversa(principal)).some((i) => /Não consegui passar à principal o recado da filha Sonda/.test(i.texto ?? '')));
  motor.fecharTudo();
});

test('a filha pedida pelo dono não abre sem principal aberta', async () => {
  const { motor } = montarComProjeto();
  const principal = await abrir(motor);
  motor.encerrar(principal);
  await assert.rejects(motor.abrirFilhaDoDono(principal, { titulo: 'x', pedido: 'y', modo: 'livre', ticket: null, maquina: 'vps-dev', pasta: '/home/dev/loja' }), (erro) => erro.code === 'nao-encontrada');
});

test('a filha de um Ticket pelo Mapa: o dono a abre sem cartão, com o Roteiro de assumir a issue e fechá-la pelo PR', async () => {
  const { motor, abertas, banco } = montarComProjeto();
  const principal = await abrir(motor);
  const pedido = 'Implemente a issue gflexdev/loja#241 e feche-a pelo PR.';
  const filha = await motor.abrirFilhaDoDono(principal, {
    titulo: '#241 · Worktree próprio', pedido, modo: 'livre', ticket: 'gflexdev/loja#241', maquina: 'vps-dev', pasta: '/home/dev/loja',
  });
  const s = banco.sessao(filha);
  assert.deepEqual([s.principalId, s.maquina, s.cwd, s.titulo, s.ticket, s.modelo], [principal, 'vps-dev', '/home/dev/loja', '#241 · Worktree próprio', 'gflexdev/loja#241', 'haiku']);
  const [primeiro] = abertas[1].recebidas;
  assert.ok(primeiro.startsWith('[Roteiro da filha de Ticket]\n'), 'o Roteiro vem antes do pedido');
  assert.match(primeiro, /gh issue edit 241 --repo gflexdev\/loja --add-assignee @me/, 'assumir a issue');
  assert.match(primeiro, /"Closes gflexdev\/loja#241"/, 'e fechá-la pelo PR');
  assert.ok(primeiro.endsWith(pedido));
  assert.deepEqual((await motor.conversa(filha)).slice(0, 2).map((i) => i.titulo ?? i.tipo), ['Roteiro da filha de Ticket', 'voce'], 'à parte na conversa');
  assert.match(primeiro, /mcp__painel__relatar/, 'e relata como toda filha (#244)');
  assert.deepEqual(ferramentasDe(abertas[1]), ['relatar'], 'a filha não abre filhas');
  const linha = (await motor.conversa(principal)).find((i) => i.tipo === 'filha');
  assert.deepEqual([linha.filhaId, linha.maquina, linha.texto], [filha, 'vps-dev', 'Filha aberta na vps-dev por você: #241 · Worktree próprio']);
  assert.equal(motor.cartaoDaFilha(principal), null, 'nenhum cartão: a principal não espera nada');
  const leitura = await motor.abrirFilhaDoDono(principal, { titulo: '#242', pedido: 'Leia', modo: 'investigacao', ticket: 'gflexdev/loja#242', maquina: 'mac', pasta: '/u/dev/loja' });
  await assentar();
  const daLeitura = abertas.find((a) => a.recebidas[0]?.endsWith('Leia')).recebidas[0];
  assert.ok(daLeitura.includes('[Roteiro da Sessão filha]\n') && !daLeitura.includes('Roteiro da filha de Ticket'), 'a de leitura não entrega PR: o Roteiro da filha, sem o do Ticket');
  assert.equal(banco.sessao(leitura).ticket, 'gflexdev/loja#242');
  motor.encerrar(principal);
  await assert.rejects(motor.abrirFilhaDoDono(principal, { titulo: 'x', pedido: 'x', modo: 'livre', ticket: null, maquina: 'mac', pasta: '/u/dev/loja' }), (e) => e.code === 'encerrada' || e.code === 'nao-encontrada');
  motor.fecharTudo();
});

test('a filha Livre numa Máquina remota abre num worktree próprio criado lá, com a branch da Demanda e do Ticket', async () => {
  const criados = [];
  const worktrees = {
    criar: async (maquina, pedido) => { criados.push({ maquina: maquina.id, ...pedido }); return { worktree: `/home/dev/wt/${pedido.branch.slice(7)}`, branch: pedido.branch, base: 'main' }; },
    subir: async () => 'abc', limpar: async () => ({ removido: true }),
  };
  const { motor, abertas, banco, ferramentas } = montarComProjeto({ worktrees });
  const principal = await abrir(motor);
  ferramentas.registradas.abrir_filha({ ...PEDIDO_DA_FILHA, repositorio: 'api', ticket: 'gflexdev/loja#241' });
  await assentar();
  const filha = await motor.abrirFilha(principal, { cartao: motor.cartaoDaFilha(principal).id, maquina: 'vps-dev', pasta: '/home/dev/loja/api' });
  assert.deepEqual(criados.at(-1), { maquina: 'vps-dev', repo: '/home/dev/loja/api', branch: `painel/filtro-de-periodo-241-${filha.slice(0, 8)}` });
  assert.equal(banco.sessao(filha).worktree, `/home/dev/wt/filtro-de-periodo-241-${filha.slice(0, 8)}`);
  assert.equal(abertas[1].options.cwd, '/u/painel', 'na vps-dev o claude roda pelo ssh, no worktree de lá');
  motor.fecharTudo();
});

test('recusar devolve o motivo à principal, o cartão sai e a conversa guarda a recusa', async () => {
  const { motor, abertas, ferramentas } = montarComProjeto();
  const principal = await abrir(motor);
  const resposta = ferramentas.registradas.abrir_filha(PEDIDO_DA_FILHA);
  await assentar();
  assert.throws(() => motor.recusarFilha(principal, { cartao: motor.cartaoDaFilha(principal).id, motivo: '  ' }), /por que recusa/);
  motor.recusarFilha(principal, { cartao: motor.cartaoDaFilha(principal).id, motivo: 'Faça a sonda aí mesmo.' });
  const { content } = await resposta;
  assert.match(content[0].text, /recusou a filha: «Faça a sonda aí mesmo\.»/);
  assert.equal(motor.cartaoDaFilha(principal), null);
  assert.equal(abertas.length, 1);
  const linha = (await motor.conversa(principal)).at(-1);
  assert.deepEqual([linha.tipo, linha.recusa, linha.motivo], ['filha', true, 'Faça a sonda aí mesmo.']);
  assert.throws(() => motor.recusarFilha(principal, { cartao: 'outro', motivo: 'x' }), (erro) => erro.code === 'sem-cartao');
});

test('abrir_filha malformada, de repositório fora do projeto ou com um cartão já aberto volta como erro ao agente', async () => {
  const { motor, ferramentas } = montarComProjeto();
  const principal = await abrir(motor);
  const erro = async (pedido) => {
    const r = await ferramentas.registradas.abrir_filha({ ...PEDIDO_DA_FILHA, ...pedido });
    assert.equal(r.isError, true, JSON.stringify(pedido));
    return r.content[0].text;
  };
  assert.match(await erro({ repositorio: 'outro' }), /repositorio/);
  assert.match(await erro({ repositorio: '../loja' }), /repositorio/);
  assert.match(await erro({ modo: 'revisao' }), /modo/);
  assert.match(await erro({ porque: '' }), /porque/);
  assert.match(await erro({ ticket: '241' }), /ticket/);
  assert.equal(motor.cartaoDaFilha(principal), null, 'nada vai ao dono');
  ferramentas.registradas.abrir_filha(PEDIDO_DA_FILHA);
  await assentar();
  assert.match(await erro({}), /já há um cartão/);
});

test('encerrar a principal com o cartão aberto responde a chamada sem filha e tira o cartão', async () => {
  const { motor, ferramentas } = montarComProjeto();
  const principal = await abrir(motor);
  const resposta = ferramentas.registradas.abrir_filha(PEDIDO_DA_FILHA);
  await assentar();
  motor.encerrar(principal);
  assert.match((await resposta).content[0].text, /nenhuma filha abriu/);
  assert.equal(motor.cartaoDaFilha(principal), null);
});

test('a filha de leitura que passa para Livre continua filha, na pasta e na Máquina dela; reiniciado, o painel a chama pelo título dela', async () => {
  const { motor, banco, ferramentas, abertas } = montarComProjeto();
  const principal = await abrir(motor);
  ferramentas.registradas.abrir_filha({ ...PEDIDO_DA_FILHA, modo: 'investigacao' });
  await assentar();
  const filha = await motor.abrirFilha(principal, { cartao: motor.cartaoDaFilha(principal).id, maquina: 'vps-dev', pasta: '/home/dev/loja' });
  assert.deepEqual(ferramentasDe(abertas[1]), ['relatar'], 'a filha de leitura não entrega à Demanda nem propõe modo: relata');
  await assentar();
  assert.match(abertas[1].recebidas[0], /Roteiro da Sessão filha/);
  assert.ok(abertas[1].options.hooks, 'e tem a trava');
  const livre = await motor.passarParaLivre(filha, { pedido: 'Corrija', comEntrega: false });
  const s = banco.sessao(livre);
  assert.deepEqual([s.principalId, s.maquina, s.cwd, s.titulo, s.modo], [principal, 'vps-dev', '/home/dev/loja', 'Sonda do Perfil', 'livre']);
  motor.fecharTudo();
  const depois = montar({ banco }).motor;
  depois.semear();
  assert.equal(depois.titulo(livre), 'Sonda do Perfil');
  assert.equal(depois.titulo(principal), 'Filtro de período');
});

// Concluir a Demanda limpa as Sobras (#246, ADR 0015): as sessões dela no Mac e na vps-dev, com git de verdade. A
// vps-dev é o clone B rodando aqui mesmo pelo runner da Carga; "desligada", o runner dela falha como o ssh falharia.

/** O motor sobre o clone A (o Mac) e uma sessão aberta na vps-dev, com o worktree dela criado no clone B. */
async function comSessaoNaVps(t, extra = {}) {
  const estado = { vpsDesligada: false, agora: 1000 };
  const repo = repositorioDeTeste(t);
  const runDeVerdade = createRunner({ controlDir: join(repo.raiz, 'ssh') });
  const run = (maquina, script, opcoes) => {
    if (maquina.id === VPS.id && estado.vpsDesligada) return Promise.reject(new Error('ssh: connect to host vps-dev: Operation timed out'));
    return runDeVerdade({ id: 'mac', nome: 'Mac', tipo: 'mac' }, script, opcoes);
  };
  const banco = createBanco({ arquivo: ':memory:' });
  banco.criarDemanda({ ...DEMANDA, pasta: repo.a });
  const montado = montar({ banco, worktrees: criarWorktrees({ run, pasta: repo.pastaA }), agora: () => estado.agora, ...extra });
  const abrirLivre = () => montado.motor.abrir({ dono: daDemanda({ ...DEMANDA, pasta: repo.a }), modelo: 'haiku', pedido: 'Faça o filtro' });
  // A sessão da vps-dev: o banco como o motor deixaria depois de abrir lá (o claude por ssh fica fora deste teste).
  const naVps = await criarWorktrees({ run, pasta: repo.pastaB }).criar(VPS, { repo: repo.b, branch: 'painel/filtro-de-periodo-vps00001' });
  banco.criarSessao({ id: 'vps00001', demandaId: DEMANDA.id, modo: 'livre', maquina: VPS.id, modelo: 'haiku', cwd: repo.b, abertaEm: 1 });
  banco.gravarWorktree('vps00001', naVps);
  return { ...repo, ...montado, estado, abrirLivre, naVps };
}

const branchesLocais = (clone) => git(clone, 'branch', '--list', 'painel/*', '--format=%(refname:short)').split('\n').filter(Boolean);

test('concluir: as sessões no Mac e na vps-dev não deixam worktree nem branch local, e o worktree de fora fica', async (t) => {
  const { motor, banco, a, b, raiz, abrirLivre, naVps } = await comSessaoNaVps(t);
  const id = await abrirLivre();
  const noMac = banco.sessao(id);
  // Um worktree que o painel não criou, no mesmo clone: a limpeza não pode tocar nele.
  const deFora = join(raiz, 'meu-worktree');
  git(a, 'worktree', 'add', '--quiet', '-b', 'minha-branch', deFora, 'origin/main');
  await assentar();

  assert.equal(motor.concluir(DEMANDA.id), true);
  await Promise.all([motor.gitDaSessao(id), motor.gitDaSessao('vps00001')]);

  assert.equal(existsSync(noMac.worktree), false);
  assert.equal(existsSync(naVps.worktree), false);
  assert.deepEqual(branchesLocais(a), []);
  assert.deepEqual(branchesLocais(b), []);
  assert.equal(existsSync(deFora), true);
  assert.match(git(a, 'branch', '--list', 'minha-branch'), /minha-branch/);
  assert.deepEqual(banco.sobras(), []);
  assert.equal(banco.sessao(id).limpeza, 'limpa');
});

test('concluir: o worktree com mudança sem commit fica e vira Sobra; feito o commit e o push, a próxima leitura limpa', async (t) => {
  const { motor, banco, estado, abrirLivre } = await comSessaoNaVps(t);
  const id = await abrirLivre();
  const { worktree, branch } = banco.sessao(id);
  await assentar();
  writeFileSync(join(worktree, 'rascunho.txt'), 'não salvo\n');

  motor.concluir(DEMANDA.id);
  await Promise.all([motor.gitDaSessao(id), motor.gitDaSessao('vps00001')]);

  assert.equal(existsSync(join(worktree, 'rascunho.txt')), true);
  assert.deepEqual(banco.sobras().map(({ sessaoId, maquina, worktree: pasta, limpeza, limpezaMotivo, titulo }) => ({ sessaoId, maquina, pasta, limpeza, limpezaMotivo, titulo })), [
    { sessaoId: id, maquina: 'mac', pasta: worktree, limpeza: 'ficou', limpezaMotivo: 'mudança sem commit', titulo: DEMANDA.titulo },
  ]);

  git(worktree, 'add', '-A');
  git(worktree, 'commit', '--quiet', '-m', 'rascunho');
  git(worktree, 'push', '--quiet', 'origin', branch);
  await motor.limparSobras('mac');
  assert.equal(existsSync(worktree), true, 'a leitura logo depois ainda não tenta de novo');
  estado.agora += 10 * 60_000;
  await motor.limparSobras('mac');
  assert.equal(existsSync(worktree), false);
  assert.deepEqual(banco.sobras(), []);
});

test('concluir: a vps-dev desligada fica com a limpeza pendente, e a primeira leitura boa dela limpa', async (t) => {
  const { motor, banco, b, estado, naVps } = await comSessaoNaVps(t);
  estado.vpsDesligada = true;

  motor.concluir(DEMANDA.id);
  await motor.gitDaSessao('vps00001');
  assert.deepEqual(banco.sobras().map((s) => [s.maquina, s.limpeza]), [['vps-dev', 'pendente']]);
  assert.match(banco.sobras()[0].limpezaMotivo, /Operation timed out/);
  assert.equal(existsSync(naVps.worktree), true);

  await motor.limparSobras('mac');
  assert.equal(existsSync(naVps.worktree), true, 'a leitura de outra Máquina não mexe nesta');

  estado.vpsDesligada = false;
  await motor.limparSobras('vps-dev');
  assert.equal(existsSync(naVps.worktree), false);
  assert.deepEqual(branchesLocais(b), []);
  assert.deepEqual(banco.sobras(), []);
});

test('concluir: a sessão numa Máquina que saiu dos Ajustes vira Sobra com o motivo, não "pendente"', async (t) => {
  const { motor, banco, naVps } = await comSessaoNaVps(t);
  banco.criarSessao({ id: 'sumida01', demandaId: DEMANDA.id, modo: 'livre', maquina: 'macbook', modelo: 'haiku', cwd: '/Users/x/loja', abertaEm: 1 });
  banco.gravarWorktree('sumida01', { worktree: '/Users/x/w', branch: 'painel/filtro-sumida01', base: 'main' });
  motor.concluir(DEMANDA.id);
  await Promise.all([motor.gitDaSessao('sumida01'), motor.gitDaSessao('vps00001')]);
  assert.deepEqual(banco.sobras().map((s) => [s.sessaoId, s.limpeza, s.limpezaMotivo]), [['sumida01', 'ficou', 'a máquina macbook não está mais nos Ajustes']]);
  assert.equal(existsSync(naVps.worktree), false);
});

// Branches remotas ao concluir (#247, ADR 0015): o git local de verdade, e o GitHub respondido pelo runner falso do
// `gh` do Mac (test/fixtures/github-falso.js). A branch com PR mergeado sai; a sem PR vira uma pergunta ao dono.

const DO_MAC = 'painel/filtro-de-periodo-sessao-1';
const DA_VPS = 'painel/filtro-de-periodo-vps00001';

/** comSessaoNaVps com o GitHub falso; `branches` é o estado do GitHub (veja a fixture). */
async function comGitHub(t, branches, opcoes) {
  const github = githubFalso(branches, opcoes);
  const montado = await comSessaoNaVps(t, { branchesRemotas: createBranchesRemotas({ run: github.run }) });
  const id = await montado.abrirLivre();
  await assentar();
  const concluir = async () => {
    montado.motor.concluir(DEMANDA.id);
    await Promise.all([montado.motor.gitDaSessao(id), montado.motor.gitDaSessao('vps00001')]);
  };
  return { ...montado, github, id, concluir };
}

test('branches remotas: concluir apaga do GitHub a branch com PR mergeado e pergunta pela sem PR', async (t) => {
  const { banco, github, id, concluir } = await comGitHub(t, {
    [DO_MAC]: { oid: 'a1', prs: [{ number: 7, state: 'MERGED', headRefOid: 'a1' }] },
    [DA_VPS]: { oid: 'b2', aFrente: 4, data: '2026-12-17T10:00:00Z', prs: [] },
  });
  await concluir();
  assert.deepEqual(github.apagadas, [DO_MAC]);
  assert.ok(github.scripts.every(([maquina]) => maquina === 'mac'), 'o gh roda no Mac do painel');
  assert.equal(banco.sessao(id).remota, 'apagada');
  assert.equal(banco.sessao('vps00001').remota, 'pergunta');
  assert.deepEqual(banco.sessao('vps00001').remotaInfo, { pr: null, aFrente: 4, ultimoEm: Date.parse('2026-12-17T10:00:00Z'), oid: 'b2' });
});

test('branches remotas: o PR fechado sem merge e o commit depois do merge viram pergunta; a branch que não está no GitHub, nada', async (t) => {
  const { banco, github, id, concluir } = await comGitHub(t, {
    [DO_MAC]: { oid: 'a2', prs: [{ number: 7, state: 'MERGED', headRefOid: 'a1' }] },
  });
  await concluir();
  assert.deepEqual(github.apagadas, []);
  assert.equal(banco.sessao(id).remota, 'pergunta');
  assert.deepEqual(banco.sessao(id).remotaInfo.pr, { numero: 7, url: 'https://github.com/gflexdev/loja/pull/7', estado: 'MERGED', depoisDoMerge: true });
  assert.equal(banco.sessao('vps00001').remota, 'fora');

  const fechado = await comGitHub(t, { [DA_VPS]: { oid: 'b1', prs: [{ number: 9, state: 'CLOSED', headRefOid: 'b1' }] } });
  await fechado.concluir();
  assert.deepEqual(fechado.banco.sessao('vps00001').remotaInfo.pr, { numero: 9, url: 'https://github.com/gflexdev/loja/pull/9', estado: 'CLOSED', depoisDoMerge: false });
  assert.deepEqual(fechado.github.apagadas, []);
});

test('branches remotas: o worktree que ficou segura a branch remota até ele sair', async (t) => {
  const { motor, banco, github, id, estado, concluir } = await comGitHub(t, {
    [DO_MAC]: { oid: 'a1', prs: [{ number: 7, state: 'MERGED', headRefOid: 'a1' }] },
  });
  const { worktree } = banco.sessao(id);
  writeFileSync(join(worktree, 'rascunho.txt'), 'não salvo\n');
  await concluir();
  assert.deepEqual(github.apagadas, []);
  assert.equal(banco.sessao(id).remota, null);
  assert.equal(github.scripts.some(([, script]) => script.includes(DO_MAC)), false, 'nem pergunta ao GitHub');

  git(worktree, 'clean', '--quiet', '-f');
  estado.agora += 10 * 60_000;
  await motor.limparSobras('mac');
  assert.equal(banco.sessao(id).limpeza, 'limpa');
  assert.deepEqual(github.apagadas, [DO_MAC]);
});

test('branches remotas: o gh que falha deixa pendente, e a leitura da Carga do Mac tenta de novo depois de 10 min', async (t) => {
  const quebrado = { gh: true };
  const { motor, banco, github, id, estado, concluir } = await comGitHub(t, {
    [DO_MAC]: { oid: 'a1', prs: [{ number: 7, state: 'MERGED', headRefOid: 'a1' }] },
  }, { falha: () => (quebrado.gh ? new Error('gh: error connecting to api.github.com') : null) });
  await concluir();
  assert.equal(banco.sessao(id).remota, 'pendente');
  assert.match(banco.sessao(id).remotaInfo.motivo, /error connecting/);

  quebrado.gh = false;
  await motor.limparSobras('mac');
  assert.deepEqual(github.apagadas, [], 'logo depois, ainda não');
  await motor.limparSobras('vps-dev');
  estado.agora += 10 * 60_000;
  await motor.limparSobras('vps-dev');
  assert.deepEqual(github.apagadas, [], 'a leitura de outra Máquina não, que o gh é do Mac');
  await motor.limparSobras('mac');
  assert.deepEqual(github.apagadas, [DO_MAC]);
  assert.equal(banco.sessao(id).remota, 'apagada');
});

// A Análise da ficha (#248): a Demanda no modo Análise com o Roteiro dela, a trava de leitura e o `entregar` do tipo
// "ficha" que devolve o malformado à sessão, no mesmo turno, sem nada chegar ao dono.
test('Análise da ficha: Roteiro no primeiro pedido, só leitura, e a entrega malformada volta à sessão sem chegar ao dono', async () => {
  const banco = createBanco({ arquivo: ':memory:' });
  const ANALISE = { ...DEMANDA, titulo: 'Análise da ficha', ficha: 'projeto' };
  banco.criarDemanda(ANALISE);
  const { motor, abertas, store, ferramentas } = montar({ banco });
  const estadoDe = criarEstadoDe({ banco, statusAtual: (id) => store.get(id)?.status });
  const id = await motor.abrir({ dono: daDemanda(ANALISE), modelo: 'opus', pedido: 'Analise o projeto loja', modo: 'analise', roteiro: ROTEIRO_DA_ANALISE_DA_FICHA });
  await assentar();
  const [q] = abertas;
  assert.equal(q.recebidas[0], primeiroPedido('analise', 'Analise o projeto loja', { roteiro: ROTEIRO_DA_ANALISE_DA_FICHA, ficha: true }));
  assert.match(q.recebidas[0], /\[Roteiro da Análise da ficha\]\n/);
  assert.match(q.recebidas[0], /\(tipo ficha, Bloco a Bloco/, 'a instrução do modo pede o mesmo tipo do Roteiro');
  assert.doesNotMatch(q.recebidas[0], /tipo plano|propor_modo/);
  await assert.rejects(motor.passarParaLivre(id, { pedido: 'Escreva o CLAUDE.md', comEntrega: false }), /a Análise da ficha fica no modo Análise/);
  await assert.rejects(motor.trocarModo(id, 'investigacao'), /a Análise da ficha fica no modo Análise/);
  assert.equal(ferramentas.registradas.abrir_filha, undefined, 'a Análise da ficha não abre filhas: uma Livre escreveria no repositório');
  assert.equal(banco.sessao(id).worktree, null, 'sem worktree: lê no clone');
  const editar = await gancho(q)({ hook_event_name: 'PreToolUse', tool_name: 'Write', tool_input: { file_path: '/u/dev/loja/CLAUDE.md' } }, 't1', sinal());
  assert.equal(editar.hookSpecificOutput.permissionDecision, 'deny', 'a Análise nunca escreve no repositório');

  const blocos = BLOCOS_DO_PROJETO.map(({ chave }) => ({ chave, texto: chave === 'o-que-e' ? 'A loja virtual.' : '' }));
  const recusada = await ferramentas.registradas.entregar({ tipo: 'ficha', blocos: [...blocos, { chave: 'stack', texto: 'Node' }] });
  assert.equal(recusada.isError, true);
  assert.match(recusada.content[0].text, /Bloco desconhecido: "stack"/);
  const faltando = await ferramentas.registradas.entregar({ tipo: 'ficha', blocos: blocos.slice(1) });
  assert.match(faltando.content[0].text, /faltam os Blocos o-que-e/);
  const repetida = await ferramentas.registradas.entregar({ tipo: 'ficha', blocos: [...blocos, blocos[0]] });
  assert.match(repetida.content[0].text, /aparece duas vezes/);
  assert.equal(banco.ultimaEntrega(ANALISE.id), null, 'nada chegou ao dono');
  assert.notEqual(estadoDe(ANALISE.id).estado, 'sua-vez');

  assert.equal((await ferramentas.registradas.entregar({ tipo: 'ficha', blocos })).isError, undefined);
  assert.equal(banco.ultimaEntrega(ANALISE.id).ficha.blocos[0].texto, 'A loja virtual.');
  assert.deepEqual(estadoDe(ANALISE.id), { estado: 'sua-vez' });
  assert.equal((await motor.conversa(id)).at(-1).texto, 'Entregou a proposta da Ficha à demanda');
});

// ---------- A filha relata e a principal acorda (#244) ----------

/** Worktrees de mentira: a filha remota ganha um worktree lá, e o fim do turno devolve o commit que subiu (ou falha). */
const worktreesFalsos = (subir = async () => '4f2c9e1') => ({
  criar: async (maquina, pedido) => ({ worktree: `/home/dev/wt/${pedido.branch.slice(7)}`, branch: pedido.branch, base: 'main' }),
  subir,
  limpar: async () => ({ removido: true }),
});

/** A principal aberta no Mac e uma filha aberta na vps-dev pelo cartão. */
async function comFilha(extra = {}, pedido = {}) {
  const montado = montarComProjeto(extra);
  const { motor, ferramentas, abertas } = montado;
  const principal = await abrir(motor);
  ferramentas.registradas.abrir_filha({ ...PEDIDO_DA_FILHA, ...pedido });
  await assentar();
  const filha = await motor.abrirFilha(principal, { cartao: motor.cartaoDaFilha(principal).id, maquina: 'vps-dev', pasta: '/home/dev/loja' });
  return { ...montado, principal, filha, qPrincipal: abertas[0], qFilha: abertas[1] };
}

/** Fim do turno da filha: o result, o git do fim do turno e o recado à principal. */
async function acabarTurno(motor, q, id, result = 'Pronto.') {
  q.empurrar(fim({ result }));
  await assentar();
  await motor.gitDaSessao(id);
  await assentar();
}

test('a filha relata pela relatar e, no fim do turno, a principal acorda com o título, o que fez, o que falta, a branch e o commit', async () => {
  const { motor, banco, ferramentas, filha, qPrincipal, qFilha } = await comFilha({ worktrees: worktreesFalsos() });
  assert.deepEqual(ferramentasDe(qFilha), ['relatar'], 'a filha ganha a relatar, e só ela');
  assert.deepEqual(qFilha.options.allowedTools, ['mcp__painel__relatar'], 'o modo auto não a barra');
  const r = await ferramentas.registradas.relatar({ feito: 'Sondei: settingSources project basta.', falta: 'Nada.' });
  assert.equal(r.isError, undefined, r.content[0].text);
  assert.equal(qPrincipal.recebidas.length, 1, 'relatar não acorda a principal antes do fim do turno');

  await acabarTurno(motor, qFilha, filha);
  const { branch } = banco.sessao(filha);
  assert.deepEqual(qPrincipal.recebidas.slice(1), [[
    'A filha «Sonda do Perfil», na vps-dev, acabou o turno e relatou.',
    'Feito: Sondei: settingSources project basta.',
    'Falta: Nada.',
    `Branch ${branch}, no commit 4f2c9e1, já no origin: \`git fetch\` para ver.`,
  ].join('\n')]);
  motor.fecharTudo();
});

test('turno da filha sem relatar acorda a principal com "terminou sem relato" e o fim da resposta; o relato vale só para o turno dele', async () => {
  const { motor, banco, ferramentas, filha, qPrincipal, qFilha } = await comFilha({ worktrees: worktreesFalsos() });
  await ferramentas.registradas.relatar({ feito: 'Li o motor.', falta: 'Escrever a sonda.' });
  await acabarTurno(motor, qFilha, filha);
  await motor.enviar(filha, 'Continue');
  await acabarTurno(motor, qFilha, filha, `${'x'.repeat(700)}Parei aqui: o ssh caiu.`);
  const { branch } = banco.sessao(filha);
  assert.equal(qPrincipal.recebidas.length, 3, 'um recado por turno da filha');
  assert.equal(qPrincipal.recebidas.at(-1), [
    'A filha «Sonda do Perfil», na vps-dev, terminou sem relato.',
    `O fim da resposta dela: «…${'x'.repeat(577)}Parei aqui: o ssh caiu.»`,
    `Branch ${branch}, no commit 4f2c9e1, já no origin: \`git fetch\` para ver.`,
  ].join('\n'));
  motor.fecharTudo();
});

test('o recado diz quando o push da filha falhou; a filha de leitura, sem branch, também acorda a principal', async () => {
  const subir = async () => { throw new Error('remote: Permission denied'); };
  const comPush = await comFilha({ worktrees: worktreesFalsos(subir), onErro: () => {} });
  await acabarTurno(comPush.motor, comPush.qFilha, comPush.filha);
  const { branch } = comPush.banco.sessao(comPush.filha);
  assert.equal(comPush.qPrincipal.recebidas.at(-1).split('\n').at(-1), `Branch ${branch}: o push falhou (remote: Permission denied), e o que ela fez ficou só na Máquina dela.`);
  comPush.motor.fecharTudo();

  const leitura = await comFilha({}, { modo: 'investigacao' });
  await leitura.ferramentas.registradas.relatar({ feito: 'Achei a causa.', falta: 'Corrigir.' });
  await acabarTurno(leitura.motor, leitura.qFilha, leitura.filha);
  assert.equal(leitura.qPrincipal.recebidas.at(-1), [
    'A filha «Sonda do Perfil», na vps-dev, acabou o turno e relatou.', 'Feito: Achei a causa.', 'Falta: Corrigir.', 'Sem branch: a filha não tem worktree.',
  ].join('\n'));
  leitura.motor.fecharTudo();
});

test('com a principal encerrada, o fim do turno da filha não manda nada nem a reabre', async () => {
  const { motor, abertas, principal, filha, qPrincipal, qFilha } = await comFilha({ worktrees: worktreesFalsos() });
  motor.encerrar(principal);
  await acabarTurno(motor, qFilha, filha);
  assert.equal(qPrincipal.recebidas.length, 1);
  assert.equal(abertas.length, 2, 'nenhum processo novo para a principal');
  motor.fecharTudo();
});

test('a principal Desligada acorda com o recado da filha: o painel a retoma e entrega o relato', async () => {
  const { motor, abertas, ferramentas, principal, filha, qPrincipal, qFilha } = await comFilha({ worktrees: worktreesFalsos() });
  qPrincipal.cair();
  await assentar();
  await ferramentas.registradas.relatar({ feito: 'Fiz a sonda.', falta: 'nada' });
  await acabarTurno(motor, qFilha, filha);
  assert.equal(abertas.length, 3, 'um processo novo para a principal');
  assert.equal(abertas[2].options.resume, principal);
  assert.match(abertas[2].recebidas.at(-1), /^A filha «Sonda do Perfil», na vps-dev, acabou o turno e relatou\./);
  motor.fecharTudo();
});

test('Interromper a filha não acorda a principal e descarta o relato do turno cortado; o turno seguinte acorda', async () => {
  const { motor, ferramentas, filha, qPrincipal, qFilha } = await comFilha({ worktrees: worktreesFalsos() });
  await ferramentas.registradas.relatar({ feito: 'Comecei a sonda.', falta: 'Terminar.' });
  await motor.interromper(filha);
  await acabarTurno(motor, qFilha, filha, undefined);
  assert.equal(qPrincipal.recebidas.length, 1, 'o dono cortou o turno: a principal segue dormindo');
  await motor.enviar(filha, 'Faça só a parte do Mac');
  await acabarTurno(motor, qFilha, filha, 'Feito no Mac.');
  assert.match(qPrincipal.recebidas.at(-1), /terminou sem relato\.\nO fim da resposta dela: «Feito no Mac\.»/);
  motor.fecharTudo();
});

test('o relato de um turno que caiu antes do fim não vale para o turno da retomada', async () => {
  const { motor, abertas, ferramentas, filha, qPrincipal, qFilha } = await comFilha({ worktrees: worktreesFalsos() });
  await ferramentas.registradas.relatar({ feito: 'Comecei.', falta: 'Tudo.' });
  qFilha.cair();
  await assentar();
  await motor.enviar(filha, 'Continue');
  await acabarTurno(motor, abertas[2], filha, 'Continuei.');
  assert.match(qPrincipal.recebidas.at(-1), /terminou sem relato/);
  motor.fecharTudo();
});

test('turno da filha que acaba em erro, sem result, leva o último texto dela no "terminou sem relato"', async () => {
  const { motor, filha, qPrincipal, qFilha } = await comFilha({ worktrees: worktreesFalsos() });
  qFilha.empurrar({ type: 'assistant', parent_tool_use_id: null, message: { content: [{ type: 'text', text: 'Fiquei sem turnos no meio da sonda.' }] } });
  qFilha.empurrar(fim({ subtype: 'error_max_turns', is_error: true }));
  await assentar();
  await motor.gitDaSessao(filha);
  await assentar();
  assert.match(qPrincipal.recebidas.at(-1), /O fim da resposta dela: «Fiquei sem turnos no meio da sonda\.»/);
  motor.fecharTudo();
});
