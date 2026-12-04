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
  assert.equal(janela.chavesMudam, true);
  assert.deepEqual(janela.blocos, ['chaves', 'parear', 'aparelho', 'sobre']);
});

test('pelo Endereço do painel: a aba Este aparelho, com os Avisos dele primeiro e as chaves só para ler', () => {
  const janela = janelaDosAjustes({ noMac: false });
  assert.equal(janela.titulo, 'Este aparelho');
  assert.equal(janela.chavesMudam, false);
  assert.deepEqual(janela.blocos, ['aparelho', 'chaves', 'sobre']);
  assert.match(janela.notaDasChaves, /só mudam no painel aberto no próprio Mac/i);
});

test('enquanto o servidor não diz onde o painel está aberto, nada muda e nada de Parear', () => {
  const janela = janelaDosAjustes({ noMac: undefined });
  assert.equal(janela.chavesMudam, false);
  assert.ok(!janela.blocos.includes('parear'));
});
