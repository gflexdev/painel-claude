import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cartaoDoUso } from '../public/uso-plano.js';

const MIN = 60_000;
const HORA = 60 * MIN;
/** Horas na hora local (o cartão fala na hora do Mac), para o teste valer em qualquer fuso. */
const as = (dia, hora, minuto) => new Date(2026, 11, dia, hora, minuto).getTime();
// Sexta, 4 de dezembro de 2026, 14:32.
const agora = as(4, 14, 32);

test('cartaoDoUso: com dado novo mostra as duas janelas e o limite por modelo, sem aviso', () => {
  const cartao = cartaoDoUso({
    // 5 h: 38% com 3 h 54 passadas (78% da janela) → nesse ritmo fecha perto de 49%, dá para usar mais.
    fiveHour: { usedPercentage: 38, resetsAt: as(4, 15, 38) },
    // Semana: 72% com ~72% da janela passada → no ritmo.
    sevenDay: { usedPercentage: 72, resetsAt: as(6, 14, 26) },
    scoped: [{ label: 'Fable', usedPercentage: 41, resetsAt: as(6, 14, 26) }],
    scopedAt: agora - 5 * MIN,
    updatedAt: agora - 5 * MIN,
    source: 'cli',
  }, agora);

  assert.equal(cartao.visivel, true);
  assert.deepEqual(cartao.janelas.map((j) => [j.nome, j.pct]), [['Janela de 5 h', '38%'], ['Semana', '72%']]);
  // Os nomes do trilho e do celular (quadro Cel-Lista).
  assert.deepEqual(cartao.janelas.map((j) => [j.curto, j.noCelular]), [['5 h', '5 h'], ['Sem.', 'Semana']]);
  const [cinco, semana] = cartao.janelas;
  assert.equal(cinco.nota, 'Dá para usar mais. Nesse ritmo fecha em 49%. Zera às 15:38.');
  assert.equal(semana.nota, 'No ritmo. Zera domingo às 14:26.');
  assert.deepEqual(cartao.porModelo.modelos.map((m) => [m.nome, m.pct]), [['Fable', '41%']]);
  assert.equal(cartao.porModelo.nota, null);
  assert.equal(cartao.aviso, null);
});

test('cartaoDoUso: limite por modelo sem dado novo diz desde quando e o motivo, e o número velho some', () => {
  // Como src/usage.js#view manda quando a consulta ao /usage parou há mais de 2 h: scoped vazio e scopedStale.
  const cartao = cartaoDoUso({
    sevenDay: { usedPercentage: 72, resetsAt: as(6, 14, 26) },
    scoped: [],
    scopedStale: true,
    scopedAt: as(4, 9, 5),
    probeIssue: 'o claude do terminal está deslogado; rode `claude auth login` no Mac',
    updatedAt: agora - 2 * MIN,
    source: 'app',
  }, agora);

  assert.equal(cartao.visivel, true);
  assert.equal(cartao.porModelo, null, 'nenhum número velho de limite por modelo');
  assert.equal(cartao.aviso, 'Limite por modelo sem dado novo desde as 09:05. O claude do terminal está deslogado; rode `claude auth login` no Mac.');
  assert.deepEqual(cartao.janelas.map((j) => j.pct), ['72%'], 'a semana do app continua');
});

test('cartaoDoUso: sem o motivo, o aviso diz só desde quando; parado desde outro dia diz o dia', () => {
  const base = { sevenDay: { usedPercentage: 72, resetsAt: as(6, 14, 26) }, scoped: [], scopedStale: true };
  assert.equal(cartaoDoUso({ ...base, scopedAt: as(4, 9, 5) }, agora).aviso, 'Limite por modelo sem dado novo desde as 09:05.');
  assert.equal(cartaoDoUso({ ...base, scopedAt: as(3, 22, 40) }, agora).aviso, 'Limite por modelo sem dado novo desde ontem às 22:40.');
  assert.equal(cartaoDoUso({ ...base, scopedAt: as(1, 8, 0) }, agora).aviso, 'Limite por modelo sem dado novo desde terça-feira às 08:00.');
  assert.equal(cartaoDoUso(base, agora).aviso, 'Limite por modelo sem dado novo.');
});

test('cartaoDoUso: nota de cada ritmo da janela de 5 h, em frases curtas e sem ponto do meio', () => {
  const nota = (fiveHour) => cartaoDoUso({ fiveHour }, agora).janelas[0];
  // 80% com 3 h passadas: acaba às 15:17 (≈ 3 h 45 de janela), antes do reset das 16:32.
  const apertado = nota({ usedPercentage: 80, resetsAt: as(4, 16, 32) });
  assert.equal(apertado.nota, 'Vai acabar antes do reset, perto das 15:17.');
  assert.equal(apertado.tom, 'apertado');
  const limite = nota({ usedPercentage: 100, resetsAt: as(4, 16, 32) });
  assert.equal(limite.nota, 'Limite atingido. Volta às 16:32.');
  // 10 min de janela: cedo para projetar.
  assert.equal(nota({ usedPercentage: 4, resetsAt: as(4, 19, 22) }).nota, 'Começo da janela. Zera às 19:22.');
  assert.equal(nota({ usedPercentage: 4, resetsAt: as(4, 19, 22) }).tom, 'quieto');
  assert.equal(nota({ usedPercentage: 30, resetsAt: null }).nota, 'Sem o dia do reset ainda. Abra uma sessão no terminal uma vez para o painel aprender.');
  assert.equal(nota({ usedPercentage: 30, resetsAt: as(4, 14, 0) }).nota, 'Já zerou. Esperando o próximo dado.');
  for (const j of [apertado, limite]) assert.doesNotMatch(j.nota, /·/);
});

test('cartaoDoUso: semana que acaba noutro dia diz o dia', () => {
  // 90% com ~72% da semana passada: acaba amanhã, antes do reset de domingo.
  const [semana] = cartaoDoUso({ sevenDay: { usedPercentage: 90, resetsAt: as(6, 14, 26) } }, agora).janelas;
  assert.match(semana.nota, /^Vai acabar antes do reset, amanhã perto das \d\d:\d\d\.$/);
});

test('cartaoDoUso: limite por modelo ainda valendo mas de mais de 45 min diz de quando é; reset passado some', () => {
  const sevenDay = { usedPercentage: 72, resetsAt: as(6, 14, 26) };
  const scoped = [
    { label: 'Fable', usedPercentage: 41, resetsAt: as(6, 14, 26) },
    { label: 'Opus', usedPercentage: 90, resetsAt: as(4, 12, 0) },
  ];
  const velho = cartaoDoUso({ sevenDay, scoped, scopedAt: as(4, 13, 20) }, agora);
  assert.deepEqual(velho.porModelo.modelos.map((m) => m.nome), ['Fable'], 'o Opus já zerou');
  assert.equal(velho.porModelo.nota, 'Consultado às 13:20.');
  assert.equal(cartaoDoUso({ sevenDay, scoped, scopedAt: as(4, 14, 0) }, agora).porModelo.nota, null);
});

test('cartaoDoUso: uso velho para a origem diz há quanto e de onde veio; recente não diz nada', () => {
  const sevenDay = { usedPercentage: 72, resetsAt: as(6, 14, 26) };
  // A status line só roda com sessão aberta: passou de 30 min, avisa.
  assert.equal(cartaoDoUso({ sevenDay, updatedAt: agora - 40 * MIN, source: 'statusline' }, agora).atualizado,
    'Atualizado há 40 min, pela status line de uma sessão aberta.');
  assert.equal(cartaoDoUso({ sevenDay, updatedAt: agora - 20 * MIN, source: 'statusline' }, agora).atualizado, null);
  // O app do Claude atualiza devagar: só depois de 3 h.
  assert.equal(cartaoDoUso({ sevenDay, updatedAt: agora - 2 * HORA, source: 'app' }, agora).atualizado, null);
  assert.equal(cartaoDoUso({ sevenDay, updatedAt: agora - 4 * HORA, source: 'app' }, agora).atualizado,
    'Atualizado há 4 h 00, pelo app do Claude.');
});

test('cartaoDoUso: sem nenhuma janela o cartão some', () => {
  assert.equal(cartaoDoUso(null, agora).visivel, false);
  assert.equal(cartaoDoUso({ probeIssue: 'o claude do terminal está deslogado' }, agora).visivel, false);
});
