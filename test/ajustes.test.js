import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHAVES, janelaDosAjustes } from '../public/ajustes.js';

test('os Ajustes são as quatro chaves: mensagens, abrir, fechar e apagar, agir nas máquinas', () => {
  assert.deepEqual(CHAVES.map((c) => c.key), ['chat', 'launch', 'closeRemove', 'machines']);
  assert.deepEqual(CHAVES.map((c) => c.titulo), [
    'Mandar mensagens às sessões',
    'Abrir sessões pelo painel',
    'Fechar e apagar sessões',
    'Agir nas máquinas',
  ]);
});

test('no painel aberto no próprio Mac: Ajustes completos, chaves que mudam e Parear um aparelho', () => {
  const janela = janelaDosAjustes({ noMac: true });
  assert.equal(janela.titulo, 'Ajustes');
  assert.equal(janela.subtitulo, 'Valem para todas as Telas e só mudam aqui no Mac. Desligado, o botão some das Telas.');
  assert.equal(janela.chavesMudam, true);
  assert.deepEqual(janela.blocos, ['chaves', 'aparelho', 'aviso', 'escolha', 'woodpecker', 'auditoria', 'parear', 'sobre']);
});

test('no Mac, como no quadro: chaves e Avisos deste aparelho numa lista só, sem título de seção entre elas', () => {
  const janela = janelaDosAjustes({ noMac: true });
  assert.equal(janela.tituloDasChaves, '');
  assert.equal(janela.tituloDoAparelho, '');
  assert.deepEqual(janela.blocos.slice(0, 3), ['chaves', 'aparelho', 'aviso']);
});

test('pelo Endereço do painel: a aba Este aparelho, com os Avisos dele primeiro e as chaves só para ler', () => {
  const janela = janelaDosAjustes({ noMac: false });
  assert.equal(janela.titulo, 'Este aparelho');
  assert.equal(janela.subtitulo, 'Os Avisos valem só para este aparelho.');
  assert.equal(janela.chavesMudam, false);
  assert.deepEqual(janela.blocos, ['aparelho', 'chaves', 'aviso', 'escolha', 'woodpecker', 'auditoria', 'sobre']);
  assert.equal(janela.tituloDasChaves, 'Ajustes do Mac');
  assert.equal(janela.tituloDoAparelho, 'Avisos');
  assert.match(janela.notaDasChaves, /só mudam no painel aberto no próprio Mac/i);
});

test('enquanto o servidor não diz onde o painel está aberto, nada muda e nada de Parear', () => {
  const janela = janelaDosAjustes({ noMac: undefined });
  assert.equal(janela.chavesMudam, false);
  assert.ok(!janela.blocos.includes('parear'));
});
