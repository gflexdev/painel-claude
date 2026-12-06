import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CELULA_DO_NUCLEO, MAX_PONTOS, brilhoDoPonto, deveAnimar, pontosDoNucleo, resumoDoNucleo } from '../public/nucleo.js';
import { OLHOS, PECAS } from '../public/clawd-estrelas.js';
import { mapaEmIlhas } from '../public/ilhas.js';
import { CORE_RADIUS, buildTree } from '../public/orbit.js';

const s = (id, status = 'idle', extra = {}) => ({ id, name: id, project: 'p', status, machine: '', unseen: false, ...extra });
const muitas = (n, status = 'working') => Array.from({ length: n }, (_, i) => s(`s${i}`, status));

test('núcleo: nunca passa de 600 pontos, nem com mil sessões', () => {
  assert.equal(MAX_PONTOS, 600);
  [0, 1, 40, 1000].forEach((n) => {
    const pontos = pontosDoNucleo(muitas(n));
    assert.ok(pontos.length > 200, `${n} sessões: só ${pontos.length} pontos`);
    assert.ok(pontos.length <= 600, `${n} sessões: ${pontos.length} pontos`);
  });
});

const contarCores = (pontos) => pontos.reduce((conta, { cor }) => ({ ...conta, [cor]: (conta[cor] ?? 0) + 1 }), {});
const ESPERANDO = '#FF6B7A';
const RODANDO = '#FFC24D';
const MARCA = '#F0844C';
const POEIRA = '#C8C6E4';

test('núcleo: a poeira do Clawd tem as cores das Sessões, na proporção de cada Situação, e um quarto da marca', () => {
  const sessoes = [s('a', 'waiting'), s('b', 'waiting'), s('c', 'waiting'), s('d', 'working')];
  const cores = contarCores(pontosDoNucleo(sessoes));
  assert.deepEqual(Object.keys(cores).sort(), [MARCA, POEIRA, ESPERANDO, RODANDO].sort());
  const corpo = cores[ESPERANDO] + cores[RODANDO] + cores[MARCA];
  const proporcao = cores[ESPERANDO] / cores[RODANDO];
  assert.ok(proporcao > 2 && proporcao < 4.5, `esperando/rodando = ${proporcao.toFixed(2)}`);
  assert.ok(Math.abs(cores[MARCA] / corpo - 0.25) < 0.08, `marca = ${(cores[MARCA] / corpo).toFixed(2)}`);
});

test('núcleo: sem Sessão, o Clawd fica só na cor da marca', () => {
  assert.deepEqual(Object.keys(contarCores(pontosDoNucleo([]))).sort(), [MARCA, POEIRA].sort());
});

test('núcleo: pedido em aberto conta como esperando você, mesmo com o status atrasado', () => {
  const cores = contarCores(pontosDoNucleo([s('a', 'working', { permission: { id: 'p1', kind: 'tool' } })]));
  assert.ok(cores[ESPERANDO] > 0);
  assert.equal(cores[RODANDO], undefined);
});

test('núcleo: cabe no raio do núcleo do Mapa, e os projetos ficam do lado de fora com folga para a pílula', () => {
  const longe = Math.max(...pontosDoNucleo(muitas(9)).map(({ x, y }) => Math.hypot(x, y)));
  assert.ok(longe <= CORE_RADIUS, `ponto a ${Math.round(longe)} px do centro, núcleo de ${CORE_RADIUS}`);
  const { itens } = mapaEmIlhas(buildTree([s('a'), { ...s('b'), project: 'q' }, { ...s('c'), project: 'r' }]));
  itens.forEach((n) => assert.ok(Math.hypot(n.x, n.y) >= CORE_RADIUS + 60, `${n.node.label} a ${Math.round(Math.hypot(n.x, n.y))} px`));
});

test('núcleo: a poeira desenha o Clawd (corpo, braços e pernas), com os olhos vazados, no meio do mapa', () => {
  const corpo = pontosDoNucleo([s('a', 'working')]).filter(({ cor }) => cor !== POEIRA);
  // Na grade do Clawd (22 × 15 células), com o meio (11, 7.5) no centro do mapa.
  const naGrade = ({ x, y }) => [x / CELULA_DO_NUCLEO + 11, y / CELULA_DO_NUCLEO + 7.5];
  const dentro = (rects) => ([gx, gy]) => rects.some(([x, y, w, h]) => gx >= x && gx < x + w && gy >= y && gy < y + h);
  const doClawd = dentro(Object.values(PECAS).flat());
  const olho = dentro(OLHOS.abertos);
  corpo.map(naGrade).forEach((celula) => {
    assert.ok(doClawd(celula), `grão fora do Clawd em ${celula.map((n) => n.toFixed(1))}`);
    assert.ok(!olho(celula), `grão no olho em ${celula.map((n) => n.toFixed(1))}`);
  });
  // Todas as peças têm poeira: os dois braços e as quatro pernas aparecem.
  [[0, 5, 3, 3], [19, 5, 3, 3], [4, 11, 2, 4], [7, 11, 2, 4], [13, 11, 2, 4], [16, 11, 2, 4]].forEach((peca) => {
    assert.ok(corpo.map(naGrade).some(dentro([peca])), `peça ${peca} sem poeira`);
  });
});

test('núcleo: uma Sessão mudar de Situação só troca cores, nenhum ponto sai do lugar', () => {
  const antes = pontosDoNucleo([s('a', 'working'), s('b', 'idle')]);
  const depois = pontosDoNucleo([s('a', 'waiting'), s('b', 'idle')]);
  assert.deepEqual(depois.map(({ x, y }) => [x, y]), antes.map(({ x, y }) => [x, y]));
  assert.notDeepEqual(depois.map(({ cor }) => cor), antes.map(({ cor }) => cor));
});

test('núcleo: cada ponto cintila entre 25% e 100%, no ritmo dele, e volta ao mesmo brilho a cada período', () => {
  const ponto = { fase: 0.2, periodo: 3000 };
  const amostras = Array.from({ length: 300 }, (_, i) => brilhoDoPonto(ponto, i * 10));
  assert.ok(Math.min(...amostras) >= 0.25 - 1e-9 && Math.min(...amostras) < 0.27);
  assert.ok(Math.max(...amostras) <= 1 + 1e-9 && Math.max(...amostras) > 0.98);
  assert.ok(Math.abs(brilhoDoPonto(ponto, 1234) - brilhoDoPonto(ponto, 1234 + 3000)) < 1e-9);
  assert.notEqual(brilhoDoPonto({ fase: 0.7, periodo: 3000 }, 1234).toFixed(3), brilhoDoPonto(ponto, 1234).toFixed(3));
});

test('núcleo: só anima com o Mapa na tela, a aba à vista e sem pedido de menos movimento', () => {
  assert.equal(deveAnimar({ naTela: true, abaEscondida: false, movimentoReduzido: false }), true);
  assert.equal(deveAnimar({ naTela: true, abaEscondida: true, movimentoReduzido: false }), false);
  assert.equal(deveAnimar({ naTela: true, abaEscondida: false, movimentoReduzido: true }), false);
  assert.equal(deveAnimar({ naTela: false, abaEscondida: false, movimentoReduzido: false }), false);
});

test('núcleo: a legenda conta as Sessões e quantas esperam você', () => {
  assert.equal(resumoDoNucleo([]), 'Nenhuma sessão');
  assert.equal(resumoDoNucleo([s('a', 'working')]), '1 sessão');
  assert.equal(resumoDoNucleo([s('a', 'waiting'), s('b', 'working')]), '2 sessões, 1 espera você');
  const nove = [...muitas(6), s('w1', 'waiting'), s('w2', 'waiting'), s('w3', 'working', { permission: { id: 'p' } })];
  assert.equal(resumoDoNucleo(nove), '9 sessões, 3 esperam você');
});
