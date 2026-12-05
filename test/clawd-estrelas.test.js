import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EFEITOS, OLHOS, PECAS, caraDaPose, corpoComOlhos, olharPara, retangulosDoDesenho } from '../public/clawd-estrelas.js';
import { SITUACOES } from '../public/aparencia.js';

/** Retângulos [x, y, w, h] → células "x,y"; e o espelho delas no meio do Clawd (a grade vai de 0 a 21). */
const celulas = (rects) => rects.flatMap(([x, y, w, h]) => Array.from({ length: w * h }, (_, i) => `${x + (i % w)},${y + Math.floor(i / w)}`));
const espelho = (rects) => celulas(rects).map((c) => { const [x, y] = c.split(',').map(Number); return `${21 - x},${y}`; });
const ordenadas = (lista) => [...lista].sort();

test('corpo de olhos abertos é o desenho do canvas: retângulo com dois furos 2×2', () => {
  assert.equal(corpoComOlhos('abertos'), 'M3 2h16v9H3zM6 4h2v2H6zM14 4h2v2H14z');
});

test('os olhos abertos seguem o ponteiro, um pixel por eixo', () => {
  assert.equal(corpoComOlhos('abertos', { lx: 1, ly: -1 }), 'M3 2h16v9H3zM7 3h2v2H7zM15 3h2v2H15z');
  assert.equal(corpoComOlhos('abertos', { lx: 0, ly: 0 }), corpoComOlhos('abertos'));
});

test('as quatro caras (abertos, fechados, felizes, x) são simétricas', () => {
  assert.deepEqual(Object.keys(OLHOS).sort(), ['abertos', 'fechados', 'felizes', 'x']);
  Object.entries(OLHOS).forEach(([cara, rects]) => {
    assert.deepEqual(ordenadas(espelho(rects)), ordenadas(celulas(rects)), cara);
  });
});

test('os furos dos olhos ficam dentro do corpo e não se cruzam, olhando para qualquer lado', () => {
  const [[bx, by, bw, bh]] = PECAS.corpo;
  Object.entries(OLHOS).forEach(([cara, rects]) => {
    const furos = celulas(rects);
    assert.equal(new Set(furos).size, furos.length, `${cara}: furo repetido some no evenodd`);
    [-1, 0, 1].forEach((dx) => [-1, 0, 1].forEach((dy) => furos.forEach((c) => {
      const [x, y] = c.split(',').map(Number);
      assert.ok(x + dx > bx && x + dx < bx + bw - 1, `${cara} encosta na borda do corpo na horizontal`);
      assert.ok(y + dy > by && y + dy < by + bh - 1, `${cara} encosta na borda do corpo na vertical`);
    })));
  });
});

const CAIXA = { left: 0, top: 0, width: 240, height: 180 }; // 10 px por célula; a tela começa em -1
const MEIO = { x: 120, y: 75 }; // meio do corpo: coluna 11, linha 6,5

test('olharPara: olha para o lado do ponteiro, um pixel por eixo', () => {
  assert.deepEqual(olharPara(CAIXA, { x: MEIO.x + 150, y: MEIO.y }), { lx: 1, ly: 0 });
  assert.deepEqual(olharPara(CAIXA, { x: MEIO.x - 150, y: MEIO.y - 150 }), { lx: -1, ly: -1 });
  assert.deepEqual(olharPara(CAIXA, { x: MEIO.x, y: MEIO.y + 90 }), { lx: 0, ly: 1 });
});

test('olharPara: olha para a frente com o ponteiro em cima dele, longe ou fora da janela', () => {
  assert.deepEqual(olharPara(CAIXA, { x: MEIO.x + 5, y: MEIO.y - 5 }), { lx: 0, ly: 0 });
  assert.deepEqual(olharPara(CAIXA, { x: MEIO.x + 1000, y: MEIO.y }), { lx: 0, ly: 0 });
  assert.deepEqual(olharPara(CAIXA, null), { lx: 0, ly: 0 });
  assert.deepEqual(olharPara({ left: 0, top: 0, width: 0, height: 0 }, { x: 10, y: 10 }), { lx: 0, ly: 0 });
});

test('a cara segue a pose: dorme de olho fechado, comemora feliz, erro de olhos em x', () => {
  const caras = Object.fromEntries(Object.values(SITUACOES).map(({ pose }) => [pose, caraDaPose(pose)]));
  assert.deepEqual(caras, { acena: 'abertos', anda: 'abertos', comemora: 'felizes', treme: 'x', dorme: 'fechados', apagada: 'fechados' });
});

test('efeitos são desenhos de pixel retangulares', () => {
  Object.entries(EFEITOS).forEach(([nome, { desenho }]) => {
    desenho.forEach((linha) => assert.match(linha, /^[.#]+$/, nome));
    assert.equal(new Set(desenho.map((linha) => linha.length)).size, 1, nome);
  });
  assert.deepEqual(retangulosDoDesenho(['#.', '.#'], [2, 3]), [[2, 3, 1, 1], [3, 4, 1, 1]]);
});

test('braços e pernas são simétricos e não sobrepõem o corpo', () => {
  assert.deepEqual(ordenadas(espelho(PECAS['braco-e'])), ordenadas(celulas(PECAS['braco-d'])));
  assert.deepEqual(ordenadas(espelho(PECAS['pernas-a'])), ordenadas(celulas(PECAS['pernas-a'])));
  assert.deepEqual(ordenadas(espelho(PECAS['pernas-b'])), ordenadas(celulas(PECAS['pernas-b'])));
  const corpo = new Set(celulas(PECAS.corpo));
  ['braco-e', 'braco-d', 'pernas-a', 'pernas-b'].forEach((peca) => {
    celulas(PECAS[peca]).forEach((c) => assert.ok(!corpo.has(c), `${peca} sobrepõe o corpo`));
  });
});
