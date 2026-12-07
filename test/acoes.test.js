import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CONFIRMAR, FEITO, JA_RESPONDIDO, PEDIDOS, erroAoResponder, jaRespondido, pedidoDe, textoFeito, textosDoPedido, tipoDoPedido,
} from '../public/acoes.js';
import { metaDaMensagem, naoChegou, retornoDeEnviar } from '../public/detail-chat.js';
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

test('pedido já respondido no Mac: a frase curta do quadro Textos', () => {
  assert.equal(JA_RESPONDIDO, 'Já respondido no Mac.');
});

test('retornos dos pedidos repetem o verbo do botão, sem ✓ (quadro Textos)', () => {
  assert.equal(PEDIDOS.permission.feito, 'Permitido. A sessão seguiu.');
  assert.equal(PEDIDOS.plan.negar, 'Recusar plano');
  assert.equal(PEDIDOS.plan.feito, 'Plano aprovado.');
  assert.equal(PEDIDOS.plan.negado, 'Plano recusado. A sessão foi avisada.');
  Object.values(PEDIDOS).forEach((p) => {
    assert.ok(p.negado, 'cada tipo diz o retorno de negar');
    assert.doesNotMatch(`${p.feito} ${p.negado}`, /[✓✕·]/);
  });
});

test('retornos das ações da Sessão: Vigiar diz o nome; nenhum leva ✓ nem ponto do meio', () => {
  assert.equal(textoFeito('watch', { name: 'Deploy do site' }), 'Vigiando Deploy do site. Aviso quando terminar.');
  assert.equal(textoFeito('watch', {}), 'Vigiando. Aviso quando terminar.');
  assert.equal(textoFeito('archive', { name: 'x' }), 'Arquivada. Ela volta sozinha se pedir algo.');
  Object.keys(FEITO).forEach((acao) => assert.doesNotMatch(textoFeito(acao, { name: 'x' }), /[✓·]/));
});

test('fechar e apagar pedem confirmação com o nome, o porquê e o mesmo verbo no botão', () => {
  assert.deepEqual(CONFIRMAR.close('Deploy do site'), {
    titulo: 'Fechar Deploy do site no Mac?',
    texto: 'Ela para de rodar e a conversa fica no histórico.',
    manter: 'Manter aberta',
    botao: 'Fechar sessão',
  });
  assert.deepEqual(CONFIRMAR.remove('Deploy do site'), {
    titulo: 'Apagar Deploy do site e a worktree dela?',
    texto: 'Isso não tem volta.',
    manter: 'Manter',
    botao: 'Apagar sessão',
  });
  assert.equal(CONFIRMAR.close('').titulo, 'Fechar a sessão no Mac?');
});

test('mensagem: Enviada diz quando ela lê; sessão fechada diz o que fazer; a linha da conversa sem ponto do meio', () => {
  assert.equal(retornoDeEnviar('queued', false), 'Enviada. Ela lê ao terminar o turno.');
  assert.equal(retornoDeEnviar('delivered', true), 'Enviada. Ela leu na hora. Vigiando. Aviso quando terminar.');
  assert.equal(retornoDeEnviar('outro', false), 'Enviada.');
  assert.equal(naoChegou('Deploy do site'), 'Deploy do site fechou no Mac. Abra uma sessão nova ou mande para outra.');
  assert.equal(metaDaMensagem('14:02', 'na fila'), 'enviada pelo painel às 14:02, na fila');
});

test('só segundo plano: a palavra é "em segundo plano" nos Quadros, na Agora e no Mapa (quadro Textos)', () => {
  const fundo = { id: 'f', status: 'working', activity: 'bash', segundoPlano: true };
  assert.equal(palavraDaLinha(fundo), 'Em segundo plano');
  assert.equal(linhaDaSessao(fundo), 'Em segundo plano');
  assert.equal(palavraDaLinha({ ...fundo, segundoPlano: false }), 'Rodando comando');
});

test('sessão do motor: Encerrar pergunta e responde com encerrar; Interromper diz que ela segue aberta', () => {
  assert.deepEqual(CONFIRMAR.encerrar('Deploy do site'), {
    titulo: 'Encerrar Deploy do site?',
    texto: 'O processo dela para; a conversa e a medição ficam guardadas.',
    manter: 'Manter aberta',
    botao: 'Encerrar sessão',
  });
  assert.equal(textoFeito('close', { name: 'x', motor: true }), 'Sessão encerrada. A conversa fica guardada.');
  assert.equal(textoFeito('close', { name: 'x' }), 'Sessão fechada. A conversa fica no histórico.');
  assert.equal(textoFeito('interrupt', { name: 'x', motor: true }), 'Turno interrompido. A sessão continua aberta.');
});

test('Interromper com o turno já acabado não diz que interrompeu', () => {
  assert.equal(textoFeito('interrupt', { motor: true }, { interrompida: false, naFila: 0 }), 'O turno já tinha acabado.');
  assert.equal(textoFeito('interrupt', { motor: true }, { interrompida: true, naFila: 0 }), 'Turno interrompido. A sessão continua aberta.');
});
