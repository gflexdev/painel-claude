// test/ferramentas-painel.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSdkMcpServer, tool } from '@anthropic-ai/claude-agent-sdk';
import { createBanco } from '../src/banco.js';
import { MAX_ENTREGA, PROPOSTA_ENVIADA, ENTREGUE, acoesDoPainel, servidorDoPainel } from '../src/ferramentas-painel.js';
import { FERRAMENTAS_DO_PAINEL } from '../src/trava-leitura.js';

function montar(modo = 'investigacao') {
  const banco = createBanco({ arquivo: ':memory:' });
  banco.criarDemanda({ id: 'd1', titulo: 'Boletos', pasta: '/u/dev/loja', projeto: 'loja', criadaEm: 1 });
  banco.criarSessao({ id: 's1', demandaId: 'd1', modo, maquina: 'mac', modelo: 'opus', cwd: '/u/dev/loja', abertaEm: 2 });
  const mudancas = [];
  const acoes = acoesDoPainel({ id: 's1', banco, agora: () => 50, aoMudar: (oQue) => mudancas.push(oQue) });
  return { banco, acoes, mudancas };
}

test('entregar grava na demanda com o modo da sessão e avisa o motor', () => {
  const { banco, acoes, mudancas } = montar();
  assert.equal(acoes.entregar({ tipo: 'achados', texto: '## Causa\nA trava.' }), ENTREGUE);
  assert.deepEqual(banco.ultimaEntrega('d1'), {
    id: 1, demandaId: 'd1', sessaoId: 's1', modo: 'investigacao', tipo: 'achados', texto: '## Causa\nA trava.', criadaEm: 50, respondidaEm: null,
  });
  assert.deepEqual(mudancas, [{ entrega: 'achados' }]);
});

test('entregar recusa tipo fora da lista, texto vazio ou longo e sessão encerrada', () => {
  const { banco, acoes } = montar();
  assert.throws(() => acoes.entregar({ tipo: 'pr', texto: 'x' }), /tipo deve ser/);
  assert.throws(() => acoes.entregar({ tipo: 'achados', texto: '  ' }), /texto de 1/);
  assert.throws(() => acoes.entregar({ tipo: 'achados', texto: 'x'.repeat(MAX_ENTREGA + 1) }), /texto de 1/);
  banco.encerrarSessao('s1', 60);
  assert.throws(() => acoes.entregar({ tipo: 'achados', texto: 'x' }), /encerrada/);
  assert.equal(banco.ultimaEntrega('d1'), null);
});

test('propor_modo guarda a proposta (a nova substitui) e recusa o modo atual', () => {
  const { banco, acoes, mudancas } = montar();
  assert.throws(() => acoes.proporModo({ modo: 'investigacao', motivo: 'x' }), /já está no modo Investigação/);
  assert.throws(() => acoes.proporModo({ modo: 'implementacao', motivo: 'x' }), /modo deve ser/);
  assert.throws(() => acoes.proporModo({ modo: 'livre', motivo: '' }), /motivo de 1/);
  assert.equal(acoes.proporModo({ modo: 'analise', motivo: 'virou plano' }), PROPOSTA_ENVIADA);
  assert.equal(acoes.proporModo({ modo: 'livre', motivo: ' precisa editar ' }), PROPOSTA_ENVIADA);
  assert.deepEqual([banco.sessao('s1').propostaModo, banco.sessao('s1').propostaMotivo], ['livre', 'precisa editar']);
  assert.deepEqual(mudancas, [{ proposta: 'analise' }, { proposta: 'livre' }]);
});

test('o servidor "painel" tem as duas ferramentas; erro da ação volta como resultado de erro', async () => {
  const registradas = [];
  const sdk = {
    createSdkMcpServer: (opcoes) => ({ type: 'sdk', name: opcoes.name, opcoes }),
    tool: (nome, descricao, esquema, handler) => { registradas.push({ nome, esquema, handler }); return { nome }; },
  };
  const { acoes } = montar();
  const servidor = servidorDoPainel(sdk, acoes);
  assert.equal(servidor.name, 'painel');
  assert.deepEqual(registradas.map((r) => r.nome), ['entregar', 'propor_modo']);
  assert.deepEqual(Object.keys(registradas[0].esquema), ['tipo', 'texto']);
  assert.deepEqual(await registradas[1].handler({ modo: 'investigacao', motivo: 'x' }), {
    content: [{ type: 'text', text: 'a sessão já está no modo Investigação' }], isError: true,
  });
  assert.deepEqual(await registradas[0].handler({ tipo: 'spec', texto: 'x' }), { content: [{ type: 'text', text: ENTREGUE }] });
});

test('com o SDK de verdade o servidor monta (o zod do esquema é o que o SDK espera)', () => {
  const servidor = servidorDoPainel({ createSdkMcpServer, tool }, montar().acoes);
  assert.equal(servidor.type, 'sdk');
  assert.equal(servidor.name, 'painel');
});

test('entregar numa sessão sem Demanda (a de uma Ação) recusa e não grava', () => {
  const banco = createBanco({ arquivo: ':memory:' });
  banco.registrarAcao({ id: 'a1', projeto: 'loja', tipo: 'review', changes: [], titulo: 'Review', estado: 'registrada', quem: 'mac', pedidaEm: 1 }, 'x');
  banco.criarSessao({ id: 's1', acaoId: 'a1', modo: 'investigacao', maquina: 'mac', modelo: 'opus', cwd: '/u/dev/loja', abertaEm: 2 });
  const acoes = acoesDoPainel({ id: 's1', banco, agora: () => 50, aoMudar: () => assert.fail('não avisa') });
  assert.throws(() => acoes.entregar({ tipo: 'achados', texto: 'x' }), /sem Demanda/);
});

test('na Investigação de uma Divergência, o servidor ganha as leituras sem argumento; a que falha volta como resultado de erro', async () => {
  const registradas = [];
  const sdk = {
    createSdkMcpServer: (opcoes) => ({ type: 'sdk', name: opcoes.name, opcoes }),
    tool: (nome, descricao, esquema, handler) => { registradas.push({ nome, descricao, esquema, handler }); return { nome }; },
  };
  const leituras = {
    historico_da_acao: () => ({ acao: { id: 'a1' } }),
    log: () => { throw new Error('o log não abriu'); },
    sono_do_mac: async () => ({ eventos: [] }),
    transcript_da_acao: async () => { throw new Error('a vps-dev não respondeu'); },
  };
  servidorDoPainel(sdk, montar().acoes, leituras);
  const handler = (nome) => registradas.find((r) => r.nome === nome).handler;
  assert.deepEqual(registradas.slice(0, 4).map((r) => r.nome), ['entregar', 'propor_modo', 'historico_da_acao', 'log']);
  assert.deepEqual(registradas[2].esquema, {}, 'sem argumento: não dá para pedir outra Ação');
  assert.deepEqual(await handler('historico_da_acao')({ acaoId: 'outra' }), { content: [{ type: 'text', text: '{"acao":{"id":"a1"}}' }] });
  assert.deepEqual(await handler('log')({}), { content: [{ type: 'text', text: 'não consegui ler: o log não abriu' }], isError: true });
  assert.deepEqual(await handler('sono_do_mac')({}), { content: [{ type: 'text', text: '{"eventos":[]}' }] }, 'a leitura assíncrona chega resolvida');
  assert.deepEqual(await handler('transcript_da_acao')({}), { content: [{ type: 'text', text: 'não consegui ler: a vps-dev não respondeu' }], isError: true });
});

test('toda ferramenta do servidor "painel" passa pela trava de leitura sem cartão', () => {
  const registradas = [];
  const sdk = { createSdkMcpServer: (o) => o, tool: (nome) => registradas.push(nome) };
  servidorDoPainel(sdk, montar().acoes, { historico_da_acao: () => ({}), log: () => ({}) });
  const fora = registradas.map((n) => `mcp__painel__${n}`).filter((n) => !FERRAMENTAS_DO_PAINEL.includes(n));
  assert.deepEqual(fora, [], 'ponha a ferramenta nova em FERRAMENTAS_DO_PAINEL (src/trava-leitura.js)');
});

test('propor_modo na Investigação de uma Divergência recusa: quem sai dela é o dono', () => {
  const banco = createBanco({ arquivo: ':memory:' });
  banco.registrarAcao({ id: 'a1', projeto: 'loja', tipo: 'review', changes: [], titulo: 'Review', estado: 'divergencia', quem: 'mac', pedidaEm: 1 }, 'x');
  banco.criarSessao({ id: 's1', acaoId: 'a1', modo: 'investigacao', maquina: 'mac', modelo: 'opus', cwd: '/u/dev/loja', abertaEm: 2 });
  const acoes = acoesDoPainel({ id: 's1', banco, agora: () => 50, aoMudar: () => assert.fail('não avisa') });
  assert.throws(() => acoes.proporModo({ modo: 'livre', motivo: 'corrigir' }), /fica no modo Investigação/);
  assert.equal(banco.sessao('s1').propostaModo, null);
});
