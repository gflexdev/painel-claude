import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JA_RESPONDIDO, erroAoResponder, jaRespondido, pedidoDe, textosDoPedido, tipoDoPedido } from '../public/acoes.js';
import { palavraDaLinha } from '../public/agora.js';
import { acaoDoCartao } from '../public/cartao.js';
import { linhaDaSessao } from '../public/orbit.js';

test('tipo do pedido: o de um Subagente é sempre aprovar, seja qual for o kind', () => {
  assert.equal(tipoDoPedido({ kind: 'plan', agentType: 'Explore' }), 'permission');
  assert.equal(tipoDoPedido({ kind: 'plan' }), 'plan');
  assert.equal(tipoDoPedido(undefined), undefined);
  assert.equal(textosDoPedido({ kind: 'question', agentType: 'Explore' }), pedidoDe('permission'));
});

test('o pedido de um Subagente lê como aprovar na Agora, no cartão e no Mapa', () => {
  const sessao = { id: 'a', status: 'idle', permission: { id: 'p', kind: 'question', agentType: 'Explore' } };
  const aprovar = pedidoDe('permission');
  assert.equal(palavraDaLinha(sessao), aprovar.naAgora);
  assert.equal(acaoDoCartao(sessao), aprovar.emAberto);
  assert.equal(linhaDaSessao(sessao), `${aprovar.emAberto} do ◇ Explore`);
});

test('pedido já respondido: o 410 do servidor vira o aviso do Mac; outro erro pede para tentar de novo', () => {
  const gone = Object.assign(new Error('gone'), { status: 410 });
  assert.equal(jaRespondido(gone), true);
  assert.equal(erroAoResponder(gone), JA_RESPONDIDO);
  const caiu = Object.assign(new Error('rede caiu'), { status: 502 });
  assert.equal(jaRespondido(caiu), false);
  assert.equal(erroAoResponder(caiu), 'Não consegui enviar (rede caiu). Tente de novo.');
});
