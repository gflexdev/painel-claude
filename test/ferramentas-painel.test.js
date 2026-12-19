// test/ferramentas-painel.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSdkMcpServer, tool } from '@anthropic-ai/claude-agent-sdk';
import { createBanco } from '../src/banco.js';
import { MAX_ENTREGA, MAX_NOTA, MAX_RELATO, PROPOSTA_ENVIADA, RELATO_GUARDADO, SAIDA_PROPOSTA, ENTREGUE, acoesDoPainel, servidorDoPainel } from '../src/ferramentas-painel.js';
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
  assert.deepEqual(Object.keys(registradas[0].esquema), ['tipo', 'texto', 'blocos', 'notou']);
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
  servidorDoPainel(sdk, montar().acoes, { leituras });
  const handler = (nome) => registradas.find((r) => r.nome === nome).handler;
  assert.deepEqual(registradas.slice(0, 4).map((r) => r.nome), ['entregar', 'propor_modo', 'historico_da_acao', 'log']);
  assert.equal(registradas.at(-1).nome, 'propor_saida', 'a recomendação entra depois das leituras');
  assert.deepEqual(registradas[2].esquema, {}, 'sem argumento: não dá para pedir outra Ação');
  assert.deepEqual(await handler('historico_da_acao')({ acaoId: 'outra' }), { content: [{ type: 'text', text: '{"acao":{"id":"a1"}}' }] });
  assert.deepEqual(await handler('log')({}), { content: [{ type: 'text', text: 'não consegui ler: o log não abriu' }], isError: true });
  assert.deepEqual(await handler('sono_do_mac')({}), { content: [{ type: 'text', text: '{"eventos":[]}' }] }, 'a leitura assíncrona chega resolvida');
  assert.deepEqual(await handler('transcript_da_acao')({}), { content: [{ type: 'text', text: 'não consegui ler: a vps-dev não respondeu' }], isError: true });
});

test('toda ferramenta do servidor "painel" passa pela trava de leitura sem cartão', () => {
  const registradas = [];
  const sdk = { createSdkMcpServer: (o) => o, tool: (nome) => registradas.push(nome) };
  servidorDoPainel(sdk, montar().acoes, { leituras: { historico_da_acao: () => ({}), log: () => ({}) }, principal: true, filha: true });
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

function montarInvestigacao(estado = 'divergencia') {
  const banco = createBanco({ arquivo: ':memory:' });
  banco.registrarAcao({ id: 'a1', projeto: 'loja', tipo: 'review', changes: [], titulo: 'Review', estado, quem: 'mac', pedidaEm: 1 }, 'x');
  banco.criarSessao({ id: 's1', acaoId: 'a1', modo: 'investigacao', maquina: 'mac', modelo: 'opus', cwd: '/u/dev/loja', abertaEm: 2 });
  const mudancas = [];
  let relogio = 50;
  const acoes = acoesDoPainel({ id: 's1', banco, agora: () => relogio++, aoMudar: (oQue) => mudancas.push(oQue) });
  return { banco, acoes, mudancas };
}

test('propor_saida guarda a recomendação na Ação; chamada de novo, vale a última', () => {
  const { banco, acoes, mudancas } = montarInvestigacao();
  assert.equal(acoes.proporSaida({ saida: 'refazer', origem: 'maquina', causa: 'a vps-dev caiu', porque: 'o ssh não respondeu' }), SAIDA_PROPOSTA);
  assert.equal(acoes.proporSaida({
    saida: 'resolver', origem: 'painel', causa: ' o Mac dormiu ', nota: 'o review foi publicado; o painel dormiu', porque: 'o rascunho de 09:45 existe',
  }), SAIDA_PROPOSTA);
  assert.deepEqual(banco.recomendacaoDa('a1'), {
    id: 2, acaoId: 'a1', sessaoId: 's1', em: 51, saida: 'resolver', origem: 'painel', causa: 'o Mac dormiu',
    nota: 'o review foi publicado; o painel dormiu', porque: 'o rascunho de 09:45 existe', falta: null,
    regra: null, custo: 0, escolhida: null, notaDoDono: null, saiuEm: null,
  });
  assert.deepEqual(mudancas, [{ saida: 'refazer' }, { saida: 'resolver' }]);
});

test('propor_saida grava o registro da Investigação: a regra da Divergência e o custo da sessão até ali', () => {
  const { banco, acoes } = montarInvestigacao();
  banco.transitarAcao('a1', { regra: 'sem_rascunho' }, { em: 3, de: 'executando', para: 'divergencia', porQue: 'sem rascunho', regra: 'sem_rascunho' });
  const gasto = { custo: 0.42, entrada: 1000, cacheLido: 0, cacheGravado: 0, saida: 200, porModelo: {} };
  banco.gravarTurno({ sessaoId: 's1', fim: 40, duracaoMs: 900, resultado: 'success', modo: 'investigacao', retrato: gasto });
  acoes.proporSaida({ saida: 'refazer', origem: 'painel', causa: 'o Mac dormiu', porque: 'o rascunho de 09:45 existe' });
  const registro = banco.recomendacaoDa('a1');
  assert.equal(registro.regra, 'sem_rascunho');
  assert.equal(registro.custo, 0.42);
  assert.equal(registro.escolhida, null, 'a saída escolhida só vem quando o dono sai da Divergência');
});

test('propor_saida confere os valores como o painel confere o resolver', () => {
  const { banco, acoes } = montarInvestigacao();
  const base = { saida: 'refazer', origem: 'trabalho', causa: 'Pipeline vermelho', porque: 'o teste falhou' };
  assert.throws(() => acoes.proporSaida({ ...base, saida: 'cancelar' }), /saida deve ser/);
  assert.throws(() => acoes.proporSaida({ ...base, origem: 'vps' }), /origem deve ser/);
  assert.throws(() => acoes.proporSaida({ ...base, causa: ' ' }), /causa de 1/);
  assert.throws(() => acoes.proporSaida({ ...base, porque: '' }), /porque de 1/);
  assert.throws(() => acoes.proporSaida({ ...base, saida: 'resolver' }), /nota de 1/, 'o resolver pede a nota');
  assert.throws(() => acoes.proporSaida({ ...base, saida: 'resolver', nota: 'x'.repeat(MAX_NOTA + 1) }), /nota de 1/);
  assert.throws(() => acoes.proporSaida({ ...base, saida: 'inconclusiva' }), /falta de 1/, 'a inconclusiva diz o que faltou');
  assert.equal(banco.recomendacaoDa('a1'), null);
  acoes.proporSaida({ ...base, saida: 'inconclusiva', falta: 'o transcript da vps-dev' });
  assert.equal(banco.recomendacaoDa('a1').falta, 'o transcript da vps-dev');
});

test('propor_saida só vale na Investigação de uma Divergência aberta', () => {
  assert.throws(() => montar().acoes.proporSaida({ saida: 'refazer', origem: 'trabalho', causa: 'x', porque: 'y' }), /só na Investigação de uma Divergência/);
  const { banco, acoes } = montarInvestigacao('resolvida');
  assert.throws(() => acoes.proporSaida({ saida: 'refazer', origem: 'trabalho', causa: 'x', porque: 'y' }), /já saiu da Divergência/);
  assert.equal(banco.recomendacaoDa('a1'), null);
});

test('a propor_saida entra no servidor só com as leituras da Investigação, e passa pela trava', async () => {
  const registradas = [];
  const sdk = { createSdkMcpServer: (o) => o, tool: (nome, descricao, esquema, handler) => registradas.push({ nome, esquema, handler }) };
  const { acoes } = montarInvestigacao();
  servidorDoPainel(sdk, acoes);
  assert.ok(!registradas.some((r) => r.nome === 'propor_saida'), 'sem leituras (sessão de demanda), sem propor_saida');
  servidorDoPainel(sdk, acoes, { leituras: { historico_da_acao: () => ({}), log: () => ({}) } });
  const propor = registradas.find((r) => r.nome === 'propor_saida');
  assert.deepEqual(Object.keys(propor.esquema), ['saida', 'origem', 'causa', 'nota', 'porque', 'falta']);
  assert.ok(FERRAMENTAS_DO_PAINEL.includes('mcp__painel__propor_saida'));
  assert.deepEqual(await propor.handler({ saida: 'resolver', origem: 'painel', causa: 'x', porque: 'y' }), {
    content: [{ type: 'text', text: 'nota de 1 a 1000 caracteres: o resolver leva a nota que o dono confirma' }], isError: true,
  });
});

// A Análise da ficha (#248): o `entregar` do tipo "ficha" recebe os Blocos como dados e recusa o malformado.
const PROPOSTA = [
  { chave: 'o-que-e', texto: 'A loja virtual da GFLEX.' },
  { chave: 'repositorios', texto: 'loja-api: backend, Node 22' },
  { chave: 'ambientes', texto: '' },
  { chave: 'dependencias', texto: 'Nada específico.' },
  { chave: 'como-trabalhamos', texto: 'PR para a main.' },
  { chave: 'atencao', texto: '' },
];

function montarAnalise() {
  const banco = createBanco({ arquivo: ':memory:' });
  banco.criarDemanda({ id: 'd1', titulo: 'Análise da ficha', pasta: '/u/dev/loja', projeto: 'loja', criadaEm: 1, ficha: 'projeto' });
  banco.criarSessao({ id: 's1', demandaId: 'd1', modo: 'analise', maquina: 'mac', modelo: 'opus', cwd: '/u/dev/loja', abertaEm: 2 });
  const mudancas = [];
  const acoes = acoesDoPainel({ id: 's1', banco, agora: () => 50, aoMudar: (oQue) => mudancas.push(oQue) });
  return { banco, acoes, mudancas };
}

test('na Análise da ficha, entregar do tipo ficha guarda a proposta Bloco a Bloco, na ordem dos fixos, e o que ela notou', () => {
  const { banco, acoes, mudancas } = montarAnalise();
  const embaralhados = [PROPOSTA[5], ...PROPOSTA.slice(0, 5)];
  assert.equal(acoes.entregar({ tipo: 'ficha', blocos: embaralhados, notou: [' O loja-web não tem CLAUDE.md. '] }), ENTREGUE);
  const entrega = banco.ultimaEntrega('d1');
  assert.equal(entrega.tipo, 'ficha');
  assert.deepEqual(entrega.ficha, { blocos: PROPOSTA, notou: ['O loja-web não tem CLAUDE.md.'], respostas: {} });
  assert.match(entrega.texto, /^## O que é\n\nA loja virtual da GFLEX\./);
  assert.match(entrega.texto, /## Ambientes\n\n_sem proposta_/);
  assert.match(entrega.texto, /## O que a Análise notou\n\n- O loja-web não tem CLAUDE.md\.$/);
  assert.deepEqual(mudancas, [{ entrega: 'ficha' }]);
});

test('entregar do tipo ficha recusa Bloco desconhecido, faltando ou repetido, e a proposta vazia, sem gravar nada', () => {
  const { banco, acoes } = montarAnalise();
  assert.throws(() => acoes.entregar({ tipo: 'ficha', blocos: [...PROPOSTA, { chave: 'stack', texto: 'Node' }] }), /Bloco desconhecido: "stack"\. Os Blocos são: o-que-e \(O que é\)/);
  assert.throws(() => acoes.entregar({ tipo: 'ficha', blocos: PROPOSTA.slice(1) }), /faltam os Blocos o-que-e \(O que é\)/);
  assert.throws(() => acoes.entregar({ tipo: 'ficha', blocos: [...PROPOSTA, PROPOSTA[0]] }), /"o-que-e" aparece duas vezes/);
  assert.throws(() => acoes.entregar({ tipo: 'ficha', blocos: PROPOSTA.map((b) => ({ ...b, texto: ' ' })) }), /nenhum Bloco tem proposta/);
  assert.throws(() => acoes.entregar({ tipo: 'ficha' }), /mande os Blocos em blocos/);
  assert.throws(() => acoes.entregar({ tipo: 'ficha', blocos: PROPOSTA, notou: [''] }), /cada linha de notou/);
  assert.equal(banco.ultimaEntrega('d1'), null);
});

test('a Análise da ficha só entrega o tipo ficha, e o tipo ficha só serve à Análise da ficha', () => {
  const { acoes } = montarAnalise();
  assert.throws(() => acoes.entregar({ tipo: 'plano', texto: 'Um plano' }), /entregue a proposta com o tipo ficha/);
  assert.throws(() => montar('analise').acoes.entregar({ tipo: 'ficha', blocos: PROPOSTA }), /só da Análise da ficha/);
  assert.throws(() => acoes.proporModo({ modo: 'livre', motivo: 'escrever o CLAUDE.md' }), /a Análise da ficha fica no modo Análise/);
});

test('na Análise da ficha do cliente (#249), entregar do tipo ficha pede os cinco Blocos do Cliente e recusa os do projeto', () => {
  const banco = createBanco({ arquivo: ':memory:' });
  banco.criarDemanda({ id: 'dc', titulo: 'Análise da ficha', pasta: '/u/dev/loja', projeto: '', cliente: 'Gflex', criadaEm: 1, ficha: 'cliente' });
  banco.criarSessao({ id: 'sc', demandaId: 'dc', modo: 'analise', maquina: 'mac', modelo: 'opus', cwd: '/u/dev/loja', abertaEm: 2 });
  const acoes = acoesDoPainel({ id: 'sc', banco, agora: () => 50, aoMudar: () => {} });
  assert.throws(() => acoes.entregar({ tipo: 'ficha', blocos: PROPOSTA }), /Bloco desconhecido: "o-que-e"\. Os Blocos são: quem-e \(Quem é\), pessoas \(Pessoas\), rede \(Rede e acesso\), bancos \(Bancos\), regras \(Regras do cliente\)/);
  const doCliente = [
    { chave: 'quem-e', texto: 'A GFLEX faz sistemas sob medida.' }, { chave: 'pessoas', texto: '' }, { chave: 'rede', texto: 'OpenVPN.' },
    { chave: 'bancos', texto: 'gflex-pg-hml é a HML.' }, { chave: 'regras', texto: 'Nada específico.' },
  ];
  assert.throws(() => acoes.entregar({ tipo: 'ficha', blocos: doCliente.slice(0, 4) }), /faltam os Blocos regras \(Regras do cliente\)/);
  assert.equal(acoes.entregar({ tipo: 'ficha', blocos: doCliente, notou: [] }), ENTREGUE);
  assert.deepEqual(banco.ultimaEntrega('dc').ficha.blocos, doCliente);
  assert.match(banco.ultimaEntrega('dc').texto, /^## Quem é\n\nA GFLEX faz sistemas sob medida\./);
});

test('relatar guarda o relato da filha, limpo, e recusa campo vazio ou longo e a sessão que não é filha', () => {
  const banco = createBanco({ arquivo: ':memory:' });
  banco.criarDemanda({ id: 'd1', titulo: 'Boletos', pasta: '/u/dev/loja', projeto: 'loja', criadaEm: 1 });
  banco.criarSessao({ id: 'p1', demandaId: 'd1', modo: 'livre', maquina: 'mac', modelo: 'opus', cwd: '/u/dev/loja', abertaEm: 2 });
  banco.criarSessao({ id: 'f1', demandaId: 'd1', modo: 'livre', maquina: 'mac', modelo: 'opus', cwd: '/u/dev/loja', abertaEm: 3, principalId: 'p1' });
  const relatos = [];
  const acoesDe = (id) => acoesDoPainel({ id, banco, agora: () => 50, aoMudar: () => {}, aoRelatar: (r) => relatos.push(r) });
  assert.equal(acoesDe('f1').relatar({ feito: ' Fiz o filtro. ', falta: ' nada ' }), RELATO_GUARDADO);
  assert.deepEqual(relatos, [{ feito: 'Fiz o filtro.', falta: 'nada' }]);
  assert.throws(() => acoesDe('f1').relatar({ feito: '  ', falta: 'nada' }), /feito de 1/);
  assert.throws(() => acoesDe('f1').relatar({ feito: 'x', falta: 'x'.repeat(MAX_RELATO + 1) }), /falta de 1/);
  assert.throws(() => acoesDe('p1').relatar({ feito: 'x', falta: 'nada' }), /só uma Sessão filha relata/);
  banco.encerrarSessao('f1', 60);
  assert.throws(() => acoesDe('f1').relatar({ feito: 'x', falta: 'nada' }), /encerrada/);
  assert.equal(relatos.length, 1);
});
