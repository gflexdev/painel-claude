// test/modos.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MODOS, daMesa, ehLeitura, instrucaoDoModo, itensDoPedido, mensagemDeTroca, nomeDoModo, pedidoComEntrega, primeiroPedido,
} from '../src/modos.js';

test('três modos: Livre sem trava; Investigação e Análise de leitura, com Opus de partida', () => {
  assert.deepEqual(Object.keys(MODOS), ['livre', 'investigacao', 'analise', 'revisao', 'publicacao']);
  assert.equal(ehLeitura('livre'), false);
  assert.equal(ehLeitura('investigacao'), true);
  assert.equal(ehLeitura('analise'), true);
  assert.equal(ehLeitura('inventado'), false);
  assert.equal(MODOS.investigacao.modelo, 'opus');
  assert.equal(nomeDoModo('analise'), 'Análise');
});

test('Revisão e Publicação: só pela Mesa, sem trava nem instrução, Opus e Sonnet de partida', () => {
  assert.equal(nomeDoModo('revisao'), 'Revisão');
  assert.equal(nomeDoModo('publicacao'), 'Publicação');
  assert.equal(MODOS.revisao.modelo, 'opus');
  assert.equal(MODOS.publicacao.modelo, 'sonnet');
  for (const modo of ['revisao', 'publicacao']) {
    assert.equal(ehLeitura(modo), false);
    assert.equal(daMesa(modo), true);
    assert.equal(primeiroPedido(modo, '/jp:pr-review 1015 --session'), '/jp:pr-review 1015 --session');
  }
  assert.equal(daMesa('livre'), false);
});

test('a instrução diz o que entregar, por qual ferramenta, e que propor encerra o turno', () => {
  const texto = instrucaoDoModo('investigacao');
  assert.match(texto, /modo Investigação do painel: só leitura/);
  assert.match(texto, /achados e uma proposta de correção ou de receita/);
  assert.match(texto, /mcp__painel__entregar \(tipo achados, proposta\)/);
  assert.match(texto, /mcp__painel__propor_modo com modo livre/);
  assert.match(texto, /com modo analise/);
  assert.match(texto, /encerre o turno/);
  assert.match(instrucaoDoModo('analise'), /tipo plano, spec, decisoes/);
  assert.equal(instrucaoDoModo('livre'), '');
});

test('primeiro pedido: na leitura, a instrução na frente, numa mensagem só; no Livre, o pedido como veio', () => {
  assert.equal(primeiroPedido('livre', 'Investigue'), 'Investigue');
  const texto = primeiroPedido('investigacao', 'Investigue');
  assert.ok(texto.startsWith('[Instrução do modo Investigação]\n'), 'não pode começar com "<": o histórico descartaria');
  assert.ok(texto.endsWith('[Fim da instrução]\n\nInvestigue'));
});

test('a conversa separa a instrução do pedido; o último pedido visível é só o seu', () => {
  const { itens, visivel } = itensDoPedido(primeiroPedido('investigacao', 'Ache a duplicidade\n\ncom calma'), 5);
  assert.deepEqual(itens.map((i) => i.tipo), ['instrucao', 'voce']);
  assert.equal(itens[0].titulo, 'Instrução do modo Investigação');
  assert.equal(itens[0].texto, instrucaoDoModo('investigacao'));
  assert.equal(itens[1].texto, 'Ache a duplicidade\n\ncom calma');
  assert.equal(itens[1].em, 5);
  assert.equal(visivel, 'Ache a duplicidade\n\ncom calma');
});

test('a troca vira um item "Modo agora" com a instrução dentro', () => {
  const texto = mensagemDeTroca('analise');
  assert.ok(texto.startsWith('Modo agora: Análise.\n\n[Instrução do modo Análise]'));
  const { itens, visivel } = itensDoPedido(texto, null);
  assert.deepEqual(itens, [{ tipo: 'instrucao', titulo: 'Modo agora: Análise.', texto: instrucaoDoModo('analise'), em: null }]);
  assert.equal(visivel, 'Modo agora: Análise.');
});

test('mensagem comum fica como está', () => {
  assert.deepEqual(itensDoPedido('[nota] olha isso', 1), { itens: [{ tipo: 'voce', texto: '[nota] olha isso', em: 1 }], visivel: '[nota] olha isso' });
});

test('passar para Livre: o pedido e, se pedida, a entrega anexada ao fim', () => {
  assert.equal(pedidoComEntrega('Siga a entrega abaixo.', null), 'Siga a entrega abaixo.');
  assert.equal(
    pedidoComEntrega('Siga a entrega abaixo.', { modo: 'investigacao', texto: '## Causa\nA trava.' }),
    'Siga a entrega abaixo.\n\nEntrega da Investigação:\n\n## Causa\nA trava.',
  );
});

test('a Investigação de uma Divergência: a instrução própria, sem entregar, sem propor modo e sem ssh solto', () => {
  const texto = instrucaoDoModo('investigacao', { divergencia: true });
  assert.match(texto, /investigando uma Divergência da Mesa/);
  assert.match(texto, /achados na conversa/);
  assert.match(texto, /mcp__painel__propor_saida/, 'a recomendação vai pela ferramenta, para o cartão');
  assert.match(texto, /quem sai da Divergência é o dono/);
  assert.doesNotMatch(texto, /mcp__painel__entregar|propor_modo|ssh com/);
  const pedido = primeiroPedido('investigacao', 'o retrato', { divergencia: true });
  // O detalhe a separa do pedido como a instrução de sempre.
  assert.deepEqual(itensDoPedido(pedido, 1).itens.map((i) => i.tipo), ['instrucao', 'voce']);
  assert.equal(itensDoPedido(pedido, 1).visivel, 'o retrato');
});

test('o Roteiro vai depois da instrução do modo e antes do pedido; a conversa (e o histórico) o separa num item', () => {
  const roteiro = { titulo: 'Roteiro da Sessão principal', texto: '1. Levante.\n2. Planeje.' };
  assert.equal(primeiroPedido('livre', 'Faça', { roteiro }), '[Roteiro da Sessão principal]\n1. Levante.\n2. Planeje.\n[Fim do roteiro]\n\nFaça');
  const leitura = primeiroPedido('analise', 'Planeje a Spec', { roteiro });
  const { itens, visivel } = itensDoPedido(leitura, 3);
  assert.deepEqual(itens, [
    { tipo: 'instrucao', titulo: 'Instrução do modo Análise', texto: instrucaoDoModo('analise'), em: 3 },
    { tipo: 'instrucao', titulo: 'Roteiro da Sessão principal', texto: '1. Levante.\n2. Planeje.', em: 3 },
    { tipo: 'voce', texto: 'Planeje a Spec', em: 3 },
  ]);
  assert.equal(visivel, 'Planeje a Spec');
  assert.deepEqual(itensDoPedido('[Roteiro da Sessão principal]\nsem o fim', 1).itens, [{ tipo: 'voce', texto: '[Roteiro da Sessão principal]\nsem o fim', em: 1 }]);
});
