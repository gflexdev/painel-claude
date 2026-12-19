// test/regras-painel.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { regrasDoPainel } from '../src/regras-painel.js';

const DEMANDA = Object.freeze({ tipo: 'demanda', titulo: 'Filtro de período' });

test('a principal: papel, Demanda, Máquina e as regras de perguntar, entregar, escrever e do db', () => {
  const regras = regrasDoPainel({ dono: DEMANDA, maquina: 'mac-m4', pasta: '/u/dev/loja' });
  assert.match(regras, /^# Regras do painel\nVocê é a Sessão principal da Demanda «Filtro de período», aberta pelo painel \(Clawdboard\) na Máquina mac-m4\./);
  assert.match(regras, /Escreva só no seu worktree, a pasta desta sessão \(\/u\/dev\/loja\)/);
  assert.match(regras, /Pergunte só pela ferramenta AskUserQuestion, nunca no meio do texto/);
  assert.match(regras, /Entregue e relate só pelas ferramentas do painel/);
  assert.match(regras, /`db query <nome>/);
  assert.match(regras, /nunca coluna de senha/);
  assert.match(regras, /Escrita só com `db write <nome> "SQL" --confirmado`, depois de o dono confirmar/);
});

test('a filha de um Ticket diz o papel e o Ticket', () => {
  const regras = regrasDoPainel({ papel: 'filha', dono: DEMANDA, ticket: 'gflexdev/painel-claude#237', maquina: 'vps-dev', pasta: '/home/dev/loja' });
  assert.match(regras, /Você é a Sessão filha da Demanda «Filtro de período», no Ticket gflexdev\/painel-claude#237, aberta pelo painel \(Clawdboard\) na Máquina vps-dev\./);
});

test('o mesmo pedido dá o mesmo texto (o cache do system prompt vale na retomada)', () => {
  const sessao = { dono: DEMANDA, maquina: 'mac-m4', pasta: '/u/dev/loja' };
  assert.equal(regrasDoPainel(sessao), regrasDoPainel({ ...sessao }));
});
