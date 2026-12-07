// test/motor.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBanco } from '../src/banco.js';
import { createMotor, criarFila } from '../src/motor.js';
import { createPermissions } from '../src/permissions.js';
import { SEM_RESPOSTA } from '../src/permissao-motor.js';

const DEMANDA = { id: 'd1', titulo: 'Filtro de período', pasta: '/u/dev/loja', projeto: 'loja', criadaEm: 1 };
const PLANO = { apiKeySource: 'none', apiProvider: 'firstParty' };
const assentar = async () => { for (let i = 0; i < 6; i += 1) await new Promise((resolve) => { setImmediate(resolve); }); };
const nomes = (store) => store.eventos.map((evento) => evento.hook_event_name);
const tipos = (itens) => itens.map((item) => item.tipo);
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
  const marcas = [];
  const sessoes = {};
  return {
    eventos,
    marcas,
    ingest: (evento) => {
      eventos.push(evento);
      sessoes[evento.session_id] ??= { id: evento.session_id };
      const status = SITUACAO[evento.hook_event_name];
      if (status) sessoes[evento.session_id].status = status;
    },
    sessoes,
    marcarMotor: (id, { desligada }) => { marcas.push([id, desligada]); if (sessoes[id]) sessoes[id].motor = true; },
    end: (id) => eventos.push({ hook_event_name: 'SessionEnd', session_id: id }),
    get: (id) => sessoes[id],
    all: () => Object.values(sessoes),
    notify: () => {},
  };
}

function montar({ conta = PLANO, banco = null, historico = [], onErro, limiteConta } = {}) {
  const { query, abertas } = criarQueryFalso(conta);
  const store = criarStoreFalso();
  const db = banco ?? createBanco({ arquivo: ':memory:' });
  if (!banco) db.criarDemanda(DEMANDA);
  const permissions = createPermissions({ timeoutMs: 570_000, onChange: () => {} });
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
    agora: () => 1000,
    gerarId: () => { n += 1; return `sessao-${n}`; },
  });
  return { motor, abertas, store, banco: db, permissions };
}
const abrir = (motor, pedido = 'Investigue a consulta') => motor.abrir({ demanda: DEMANDA, modelo: 'haiku', pedido });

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
    assert.equal('settingSources' in options, false);
    assert.equal('ANTHROPIC_API_KEY' in options.env, false);
    assert.equal(options.env.PAINEL_MOTOR, '1');
    assert.deepEqual(recebidas, ['Investigue a consulta']);
    assert.deepEqual(banco.sessao(id), { id, demandaId: 'd1', modo: 'livre', maquina: 'mac', modelo: 'haiku', cwd: '/u/dev/loja', abertaEm: 1000, encerradaEm: null });
    assert.deepEqual(nomes(store), ['SessionStart', 'UserPromptSubmit']);
    assert.deepEqual(store.marcas, [[id, false]]);
    assert.equal(motor.conhece(id), true);
    assert.equal(motor.conhece('outra'), false);
  } finally {
    if (antes === undefined) delete process.env.ANTHROPIC_API_KEY;
    else process.env.ANTHROPIC_API_KEY = antes;
  }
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
  assert.deepEqual(tipos(await motor.conversa(id)), ['voce', 'ferramenta', 'claude']);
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
  assert.deepEqual(abertas[0].recebidas, ['primeiro', 'segundo', 'terceiro']);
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
  assert.deepEqual(abertas[0].recebidas, ['primeiro', 'da outra tela']);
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

test('a conta que não responde conta como recusa', async () => {
  const { motor, abertas, banco } = montar({ conta: () => new Promise(() => {}), limiteConta: 5 });
  await assert.rejects(abrir(motor), /a conta não respondeu/);
  assert.equal(abertas[0].fechada, true);
  assert.deepEqual(abertas[0].recebidas, []);
  assert.equal(banco.sessao('sessao-1').encerradaEm, 1000);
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
