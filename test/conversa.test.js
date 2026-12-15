import { test } from 'node:test';
import assert from 'node:assert/strict';
import { horaDoItem, linhaDoModo, linhasDaConversa, resumoDosPassos, textoDaMedicao } from '../public/conversa.js';

test('passos seguidos viram uma linha só; pedidos, respostas e avisos ficam como vieram', () => {
  const linhas = linhasDaConversa([
    { tipo: 'voce', texto: 'Investigue', em: 1 },
    { tipo: 'ferramenta', ferramenta: 'Read: a.js', em: 2 },
    { tipo: 'ferramenta', ferramenta: 'Grep: período', em: 3 },
    { tipo: 'claude', texto: 'Achei.', em: 4 },
    { tipo: 'ferramenta', ferramenta: 'Bash: npm test', em: 5 },
    { tipo: 'aviso', texto: 'Turno interrompido pelo painel.', em: 6 },
  ]);
  assert.deepEqual(linhas.map((l) => l.tipo), ['voce', 'passos', 'claude', 'passos', 'aviso']);
  assert.deepEqual(linhas[1].passos.map((passo) => passo.ferramenta), ['Read: a.js', 'Grep: período']);
  assert.equal(linhas[1].em, 2);
  assert.deepEqual(linhasDaConversa(undefined), []);
});

test('o Passo com erro sai do grupo recolhido, numa linha própria; o resultado vai junto do passo', () => {
  const lido = { tipo: 'contagem', texto: 'leu 3 linhas' };
  const erro = { tipo: 'erro', texto: 'Exit code 1' };
  const linhas = linhasDaConversa([
    { tipo: 'ferramenta', ferramenta: 'Read a.js', resultado: lido, em: 1 },
    { tipo: 'ferramenta', ferramenta: 'Bash: npm test', resultado: erro, em: 2 },
    { tipo: 'ferramenta', ferramenta: 'Edit a.js', em: 3 },
  ]);
  assert.deepEqual(linhas.map((l) => l.tipo), ['passos', 'passo-erro', 'passos']);
  assert.equal(linhas[0].passos[0].resultado, lido);
  assert.deepEqual([linhas[1].passo.ferramenta, linhas[1].passo.resultado, linhas[1].em], ['Bash: npm test', erro, 2]);
});

test('o resumo dos passos diz quantos e os últimos três', () => {
  assert.equal(resumoDosPassos(['Read: a.js']), 'Read: a.js');
  assert.equal(resumoDosPassos(['A', 'B', 'C', 'D']), '4 passos, B, C, D');
});

test('modo, modelo e máquina numa linha', () => {
  assert.equal(linhaDoModo({ modo: 'livre', modelo: 'opus', maquina: 'mac' }), 'Livre, Opus, Mac');
  assert.equal(linhaDoModo(undefined), '');
  assert.equal(linhaDoModo({ modo: 'investigacao', modelo: 'opus', maquina: 'vps-dev' }), 'Investigação, Opus, vps-dev');
});

test('medição da sessão e do último turno, com o custo como estimativa de API', () => {
  const medicao = {
    turnos: 3,
    total: { custo: 0.82, entrada: 40000, cacheLido: 1000, cacheGravado: 200, saida: 3100 },
    ultimo: { duracaoMs: 41_000, custo: 0.2, entrada: 900, cacheLido: 100, cacheGravado: 0, saida: 640 },
  };
  assert.deepEqual(textoDaMedicao(medicao), {
    sessao: '3 turnos: 41,2\u00a0mil de entrada e 3,1\u00a0mil de saída. US$ 0,82 (estimativa de API)',
    turno: 'Último turno: 1\u00a0mil de entrada e 640 de saída, em 41\u00a0s',
  });
  assert.deepEqual(textoDaMedicao({ turnos: 0 }), { sessao: 'Sem turno medido ainda.', turno: '' });
});

test('a hora do item some quando ele veio do transcript', () => {
  assert.equal(horaDoItem({ em: null }), '');
  assert.match(horaDoItem({ em: Date.UTC(2026, 11, 6, 17, 5) }), /^\d{2}:\d{2}$/);
});
