import { test } from 'node:test';
import assert from 'node:assert/strict';
import { escolherOpcao, escreverResposta, paraEnviar, respostaDe, todasRespondidas } from '../public/pergunta.js';

// Resposta livre (#75, quadro Cel-Pergunta): toda pergunta de escolha ganha "Ou escreva a sua resposta".

const unica = { question: 'Qual biblioteca?', kind: 'choice', multiSelect: false, options: [{ label: 'Zod' }, { label: 'Valibot' }] };
const varias = { question: 'Quais testes?', kind: 'choice', multiSelect: true, options: [{ label: 'unit' }, { label: 'e2e' }] };
const texto = { question: 'Nome do projeto?', kind: 'text', multiSelect: false, options: [] };

test('escolher uma opção na pergunta de escolha única', () => {
  const respostas = escolherOpcao({}, unica, 'Zod');
  assert.deepEqual(respostaDe(respostas, unica), { escolhas: ['Zod'], texto: '' });
  assert.deepEqual(paraEnviar([unica], respostas), { 'Qual biblioteca?': 'Zod' });
  // Outra opção troca a escolhida.
  assert.deepEqual(paraEnviar([unica], escolherOpcao(respostas, unica, 'Valibot')), { 'Qual biblioteca?': 'Valibot' });
});

test('escrever desmarca a opção escolhida; escolher limpa o campo', () => {
  const escrita = escreverResposta(escolherOpcao({}, unica, 'Zod'), unica, 'Yup');
  assert.deepEqual(respostaDe(escrita, unica), { escolhas: [], texto: 'Yup' });
  assert.deepEqual(paraEnviar([unica], escrita), { 'Qual biblioteca?': 'Yup' });
  const escolhida = escolherOpcao(escrita, unica, 'Valibot');
  assert.deepEqual(respostaDe(escolhida, unica), { escolhas: ['Valibot'], texto: '' });
});

test('em várias escolhas o texto entra junto com as marcadas', () => {
  let respostas = escolherOpcao({}, varias, 'unit');
  respostas = escreverResposta(respostas, varias, ' os de contrato ');
  respostas = escolherOpcao(respostas, varias, 'e2e');
  assert.deepEqual(respostaDe(respostas, varias), { escolhas: ['unit', 'e2e'], texto: ' os de contrato ' });
  assert.deepEqual(paraEnviar([varias], respostas), { 'Quais testes?': ['unit', 'e2e', 'os de contrato'] });
  // Marcar de novo desmarca.
  assert.deepEqual(paraEnviar([varias], escolherOpcao(respostas, varias, 'unit')), { 'Quais testes?': ['e2e', 'os de contrato'] });
});

test('pergunta de escolha respondida só com texto', () => {
  assert.deepEqual(paraEnviar([varias], escreverResposta({}, varias, 'nenhum')), { 'Quais testes?': ['nenhum'] });
  assert.deepEqual(paraEnviar([unica], escreverResposta({}, unica, 'Yup')), { 'Qual biblioteca?': 'Yup' });
  assert.deepEqual(paraEnviar([texto], escreverResposta({}, texto, ' painel ')), { 'Nome do projeto?': 'painel' });
});

test('sem opção nem texto a pergunta não está respondida', () => {
  assert.equal(todasRespondidas([unica], {}), false);
  assert.equal(todasRespondidas([unica], escreverResposta({}, unica, '   ')), false);
  assert.equal(todasRespondidas([varias], escolherOpcao(escolherOpcao({}, varias, 'unit'), varias, 'unit')), false);
  assert.equal(todasRespondidas([unica, texto], escolherOpcao({}, unica, 'Zod')), false);
  assert.equal(todasRespondidas([unica, texto], escreverResposta(escolherOpcao({}, unica, 'Zod'), texto, 'x')), true);
  // O que ainda não tem resposta não vai.
  assert.deepEqual(paraEnviar([unica, texto], escolherOpcao({}, unica, 'Zod')), { 'Qual biblioteca?': 'Zod' });
});

test('as respostas de antes não mudam (estado novo a cada passo)', () => {
  const antes = escolherOpcao({}, unica, 'Zod');
  escreverResposta(antes, unica, 'Yup');
  assert.deepEqual(respostaDe(antes, unica), { escolhas: ['Zod'], texto: '' });
});
