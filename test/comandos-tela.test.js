// test/comandos-tela.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { moverNaLista, teclaDoComando } from '../public/comando.js';
import { buscandoDe, completar, contagem, filtrar, MAX_ITENS, tokenNoCursor } from '../public/comandos.js';

const ITENS = [
  { nome: 'code-review', descricao: 'Revisa o diff', dica: '[nível]', origem: 'skill' },
  { nome: 'pr-commit', descricao: 'Faz o commit', dica: '', origem: 'plugin everything-claude-code' },
  { nome: 'codex:rescue', descricao: 'Passa a tarefa ao Codex', dica: '', origem: 'plugin codex' },
  { nome: 'compact', descricao: 'Resume a conversa', dica: '', origem: 'nativo' },
  { nome: 'context', descricao: 'Mostra o contexto usado', dica: '', origem: 'nativo' },
  { nome: 'revisão', descricao: 'Revisa a ortografia', dica: '', origem: 'skill' },
];
const nomes = (lista) => lista.map((item) => item.nome);

test('tokenNoCursor: só com "/" no começo do campo e o cursor no nome', () => {
  assert.deepEqual(tokenNoCursor('/co', 3), { inicio: 0, fim: 3, busca: 'co' });
  assert.deepEqual(tokenNoCursor('/', 1), { inicio: 0, fim: 1, busca: '' });
  assert.deepEqual(tokenNoCursor('/code-review o PR', 4), { inicio: 0, fim: 12, busca: 'code-review' });
  assert.equal(tokenNoCursor('/code-review o PR', 14), null);
  assert.equal(tokenNoCursor('/co', 0), null);
  assert.equal(tokenNoCursor('olha /co', 8), null);
  assert.equal(tokenNoCursor(' /co', 4), null);
  assert.equal(tokenNoCursor('', 0), null);
});

test('filtrar: começo do nome, começo de um trecho, qualquer parte, descrição; sem acento; ordem do servidor no empate', () => {
  assert.deepEqual(nomes(filtrar(ITENS, 'co')), ['code-review', 'codex:rescue', 'compact', 'context', 'pr-commit']);
  assert.deepEqual(nomes(filtrar(ITENS, 'res')), ['codex:rescue', 'compact']);
  assert.deepEqual(nomes(filtrar(ITENS, 'REVISAO')), ['revisão']);
  assert.deepEqual(nomes(filtrar(ITENS, 'revi')), ['revisão', 'code-review']);
  assert.deepEqual(nomes(filtrar(ITENS, '')), nomes(ITENS));
  assert.deepEqual(filtrar(ITENS, 'nada'), []);
});

test('filtrar: o trecho achado no nome (para o negrito) e no máximo 50 itens', () => {
  const [primeiro, , , , ultimo] = filtrar(ITENS, 'co');
  assert.deepEqual(primeiro.trecho, [0, 2]);
  assert.deepEqual(ultimo.trecho, [3, 5]);
  assert.equal(filtrar(ITENS, 'resume')[0].trecho, null);
  assert.equal(filtrar(ITENS, '')[0].trecho, null);
  const muitos = Array.from({ length: 80 }, (_, i) => ({ nome: `skill-${i}`, descricao: '', dica: '', origem: 'skill' }));
  assert.equal(filtrar(muitos, 'skill').length, MAX_ITENS);
});

test('completar: troca o token por "/nome " e põe o cursor depois do espaço, sem dobrar o espaço', () => {
  assert.deepEqual(completar('/co', { fim: 3 }, { nome: 'code-review' }), { texto: '/code-review ', cursor: 13 });
  assert.deepEqual(completar('/co o PR 88', { fim: 3 }, { nome: 'code-review' }), { texto: '/code-review o PR 88', cursor: 13 });
  assert.deepEqual(completar('/co\nlinha 2', { fim: 3 }, { nome: 'code-review' }), { texto: '/code-review \nlinha 2', cursor: 13 });
});

test('textos: de onde busca e a contagem', () => {
  assert.equal(buscandoDe(null), 'Buscando skills do Mac…');
  assert.equal(buscandoDe('mac'), 'Buscando skills do Mac…');
  assert.equal(buscandoDe('vps-dev'), 'Buscando skills da vps-dev…');
  assert.equal(contagem(1), '1 comando');
  assert.equal(contagem(12), '12 comandos');
});

test('moverNaLista: volta nas pontas; sem marcado, ↓ vai ao primeiro e ↑ ao último; o ⌘K usa a mesma conta', () => {
  assert.equal(moverNaLista(-1, 5, 1), 0);
  assert.equal(moverNaLista(-1, 5, -1), 4);
  assert.equal(moverNaLista(4, 5, 1), 0);
  assert.equal(moverNaLista(0, 5, -1), 4);
  assert.deepEqual(teclaDoComando({ key: 'ArrowUp' }, { indice: 0, total: 3 }), { tipo: 'mover', indice: 2 });
});
