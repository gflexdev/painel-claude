import { test } from 'node:test';
import assert from 'node:assert/strict';
import { alturasDaFolha, soltarFolha } from '../public/sheet-resize.js';
import { rotuloDoResponder, tipoDaFolha } from '../public/detalhe-topo.js';

// Celular (#58): detalhe, pedido, pergunta, família e Carga abrem em folhas de baixo que se arrastam.

test('a folha do pedido e a da pergunta abrem quase inteiras; o detalhe e a família pela metade', () => {
  // Quadros Cel-Pedido (folha a 92 px do alto) e Cel-Maquinas (a 120 px), num celular de 844 px.
  assert.deepEqual(alturasDaFolha({ tipo: 'pedido', tela: 844 }), { meia: 506, cheia: 752, inicial: 'cheia' });
  assert.deepEqual(alturasDaFolha({ tipo: 'pergunta', tela: 844 }), { meia: 506, cheia: 752, inicial: 'cheia' });
  assert.deepEqual(alturasDaFolha({ tipo: 'carga', tela: 844 }), { meia: 506, cheia: 724, inicial: 'cheia' });
  // A lista fica à vista em cima: o detalhe e a família começam em 60% da tela.
  assert.deepEqual(alturasDaFolha({ tipo: 'detalhe', tela: 844 }), { meia: 506, cheia: 788, inicial: 'meia' });
  assert.deepEqual(alturasDaFolha({ tipo: 'familia', tela: 844 }), { meia: 506, cheia: 788, inicial: 'meia' });  // Tela baixa (320×640): pela metade o corpo da folha não aparece, então ela abre inteira.
  assert.equal(alturasDaFolha({ tipo: 'detalhe', tela: 640 }).inicial, 'cheia');
});

test('folha de tipo desconhecido abre como o detalhe', () => {
  assert.deepEqual(alturasDaFolha({ tipo: 'outra', tela: 700 }), alturasDaFolha({ tipo: 'detalhe', tela: 700 }));
});

test('soltar a folha devagar: vai para a altura mais perto (fechada, metade ou inteira)', () => {
  const alturas = { meia: 506, cheia: 788 };
  assert.equal(soltarFolha({ ...alturas, visivel: 700, velocidade: 0 }), 'cheia');
  assert.equal(soltarFolha({ ...alturas, visivel: 560, velocidade: 0 }), 'meia');
  assert.equal(soltarFolha({ ...alturas, visivel: 300, velocidade: 0 }), 'meia');
  assert.equal(soltarFolha({ ...alturas, visivel: 200, velocidade: 0 }), 'fechar');
});

test('jogar a folha para baixo desce um degrau; para cima, abre inteira', () => {
  const alturas = { meia: 506, cheia: 788 };
  // Da inteira, um puxão rápido para baixo para na metade, não fecha de uma vez.
  assert.equal(soltarFolha({ ...alturas, visivel: 760, velocidade: 1.2 }), 'meia');
  // Da metade (ou abaixo dela), o puxão fecha.
  assert.equal(soltarFolha({ ...alturas, visivel: 480, velocidade: 1.2 }), 'fechar');
  assert.equal(soltarFolha({ ...alturas, visivel: 520, velocidade: -1.2 }), 'cheia');
  // Um tremor do dedo não conta como puxão.
  assert.equal(soltarFolha({ ...alturas, visivel: 700, velocidade: 0.2 }), 'cheia');
});

test('folha curta (o conteúdo cabe na metade): só abre ou fecha', () => {
  // A folha inteira tem 420 px: não há metade separada dela.
  assert.equal(soltarFolha({ meia: 506, cheia: 420, visivel: 380, velocidade: 0 }), 'cheia');
  assert.equal(soltarFolha({ meia: 506, cheia: 420, visivel: 400, velocidade: 1.2 }), 'fechar');
  assert.equal(soltarFolha({ meia: 506, cheia: 420, visivel: 150, velocidade: 0 }), 'fechar');
});

test('o pedido em aberto diz que folha o detalhe abre no celular', () => {
  assert.equal(tipoDaFolha(null), 'detalhe');
  assert.equal(tipoDaFolha({ kind: 'permission' }), 'pedido');
  assert.equal(tipoDaFolha({ kind: 'plan' }), 'pedido');
  assert.equal(tipoDaFolha({ kind: 'question' }), 'pergunta');
});

test('o botão da pergunta diz com o que vai responder (quadro Cel-Pergunta)', () => {
  const pergunta = {
    kind: 'question',
    questions: [{ question: 'Qual biblioteca?', kind: 'choice', options: [{ label: 'Zod' }, { label: 'Valibot' }] }],
  };
  assert.equal(rotuloDoResponder(pergunta, {}), 'Responder');
  assert.equal(rotuloDoResponder(pergunta, { 'Qual biblioteca?': 'Zod' }), 'Responder com Zod');
  // Mais de uma pergunta, ou várias marcadas: não cabe num botão.
  const duas = { ...pergunta, questions: [...pergunta.questions, { question: 'E o teste?', kind: 'text' }] };
  assert.equal(rotuloDoResponder(duas, { 'Qual biblioteca?': 'Zod', 'E o teste?': 'sim' }), 'Enviar respostas');
  const varias = { ...pergunta, questions: [{ ...pergunta.questions[0], multiSelect: true }] };
  assert.equal(rotuloDoResponder(varias, { 'Qual biblioteca?': ['Zod', 'Valibot'] }), 'Responder');
});

test('com a resposta escrita no lugar da opção, o botão só diz Responder (#75)', () => {
  const pergunta = {
    kind: 'question',
    questions: [{ question: 'Qual biblioteca?', kind: 'choice', options: [{ label: 'Zod' }, { label: 'Valibot' }] }],
  };
  assert.equal(rotuloDoResponder(pergunta, { 'Qual biblioteca?': 'Yup, que o time já conhece' }), 'Responder');
});
