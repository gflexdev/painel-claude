// test/investigar-divergencia.test.js
// A Investigação de uma Divergência (spec-investigar-divergencia, 2 e 3): as leituras travadas na Ação, o retrato que
// vai no primeiro pedido e a skill, com uma seção por regra. Banco de verdade em memória; o log é uma lista.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { REGRAS_DE_DIVERGENCIA } from '../src/acoes.js';
import { createBanco } from '../src/banco.js';
import { JANELA_ANTES_MS, LEITURAS_DA_INVESTIGACAO, leiturasDaInvestigacao, lerSkill, pedidoDaInvestigacao, secoesDasRegras } from '../src/investigacao.js';

const MIN = 60_000;
const PEDIDA = Date.parse('2026-12-13T22:00:00Z');

function montar() {
  const banco = createBanco({ arquivo: ':memory:' });
  banco.salvarProjeto(null, { nome: 'JAGUAR', cliente: null, pastas: { mac: '/m/jaguar' }, repositorios: [], apelidos: [] }, 1);
  const acao = (id, o = {}) => banco.registrarAcao({
    id, projeto: 'JAGUAR', repositorio: '', tipo: 'train', caixa: 'staging', changes: [{ change: 1185, pr: 1184 }], titulo: 'Train Staging · BETA (1)',
    estado: 'registrada', quem: 'mac', maquina: 'vps-dev', comando: '/jp:flow train staging --session', pedidaEm: PEDIDA, ...o,
  }, 'pedida por você no Mac');
  acao('velha', { pedidaEm: PEDIDA - 60 * MIN });
  acao('a1', { refeitaDe: 'velha' });
  acao('outra', { pedidaEm: PEDIDA + MIN });
  banco.transitarAcao('a1', { estado: 'executando', maquina: 'vps-dev' }, { em: PEDIDA + MIN, de: 'registrada', para: 'executando', porQue: 'a sessão abriu na máquina vps-dev' });
  banco.transitarAcao('a1', { estado: 'divergencia', motivo: 'parou de dar sinal há 20 min', regra: 'prazo_executando' },
    { em: PEDIDA + 36 * MIN, de: 'executando', para: 'divergencia', porQue: 'parou de dar sinal há 20 min', regra: 'prazo_executando' });
  banco.criarSessao({ id: 's1', acaoId: 'a1', modo: 'publicacao', maquina: 'vps-dev', modelo: 'sonnet', cwd: '/home/dev/jaguar', abertaEm: PEDIDA + MIN });
  const em = (min) => new Date(PEDIDA + min * MIN).toISOString();
  const log = [
    { em: em(-40), evento: 'acao.transicao', acao: 'a1', msg: 'antes da janela' },
    { em: em(-20), evento: 'maquina.caiu', maquina: 'vps-dev', msg: 'a vps-dev não respondeu' },
    { em: em(1), evento: 'acao.transicao', acao: 'a1', raia: 'BETA', msg: 'train: registrada → executando' },
    { em: em(2), evento: 'medicao.falhou', raia: 'OUTRA', maquina: 'mac', msg: 'de outra raia e outra máquina' },
    { em: em(3), evento: 'medicao.lida', raia: 'BETA', msg: 'a Fila da raia' },
    { em: em(4), evento: 'acao.transicao', acao: 'outra', raia: 'OUTRA', maquina: 'mac', msg: 'outra Ação' },
    { em: em(30), evento: 'mac.acordou', msg: 'o Mac acordou depois de 13 min dormindo' },
  ];
  const filtros = [];
  const lerLog = (f) => {
    filtros.push(f);
    return log.filter((l) => Date.parse(l.em) >= f.desde && Date.parse(l.em) <= f.ate);
  };
  const leituras = leiturasDaInvestigacao({ acaoId: 'a1', banco, lerLog, raiaDe: (a) => (a.projeto === 'JAGUAR' ? 'BETA' : null), agora: () => PEDIDA + 40 * MIN });
  return { banco, leituras, filtros };
}

test('historico_da_acao: a Ação, as transições com hora e porquê, as sessões e a Ação que ela refez', () => {
  const { leituras } = montar();
  const h = leituras.historico_da_acao();
  assert.equal(h.acao.id, 'a1');
  assert.equal(h.acao.regra, 'prazo_executando');
  assert.equal(h.acao.maquina, 'vps-dev');
  assert.deepEqual(h.historico.map((e) => [e.em, e.para, e.porQue, e.regra]), [
    ['2026-12-13T22:00:00.000Z', 'registrada', 'pedida por você no Mac', null],
    ['2026-12-13T22:01:00.000Z', 'executando', 'a sessão abriu na máquina vps-dev', null],
    ['2026-12-13T22:36:00.000Z', 'divergencia', 'parou de dar sinal há 20 min', 'prazo_executando'],
  ]);
  assert.deepEqual(h.sessoes.map((s) => [s.id, s.modo, s.maquina, s.abertaEm]), [['s1', 'publicacao', 'vps-dev', '2026-12-13T22:01:00.000Z']]);
  assert.equal(h.refeitaDe.id, 'velha');
  assert.deepEqual(h.refeitaDe.historico.map((e) => e.para), ['registrada']);
  assert.equal(h.refeitaPor, null);
});

test('log: do pedido menos 30 min até agora, só as linhas da Ação, da Raia ou da máquina dela, e o sono do Mac', () => {
  const { leituras, filtros } = montar();
  const r = leituras.log();
  assert.deepEqual(filtros, [{ desde: PEDIDA - JANELA_ANTES_MS, ate: PEDIDA + 40 * MIN }]);
  assert.equal(JANELA_ANTES_MS, 30 * MIN);
  assert.deepEqual(r.linhas.map((l) => l.msg), ['a vps-dev não respondeu', 'train: registrada → executando', 'a Fila da raia', 'o Mac acordou depois de 13 min dormindo']);
  assert.deepEqual([r.desde, r.ate, r.total], ['2026-12-13T21:30:00.000Z', '2026-12-13T22:40:00.000Z', 4]);
});

test('as leituras não têm argumento: só leem esta Ação, mesmo pedindo outra', () => {
  const { leituras } = montar();
  assert.deepEqual(LEITURAS_DA_INVESTIGACAO.map((l) => l.nome), ['historico_da_acao', 'log']);
  assert.equal(leituras.historico_da_acao({ acaoId: 'outra' }).acao.id, 'a1');
});

test('a Ação que sumiu do banco: a leitura lança e o servidor devolve o erro como resultado', () => {
  const { banco } = montar();
  const leituras = leiturasDaInvestigacao({ acaoId: 'nada', banco, lerLog: () => [], raiaDe: () => null, agora: () => PEDIDA });
  assert.throws(() => leituras.historico_da_acao(), /a Ação não existe/);
  assert.throws(() => leituras.log(), /a Ação não existe/);
});

test('o primeiro pedido: a skill e o retrato (Ação, regra, motivo, Changes, máquina e o porquê de cada transição)', () => {
  const { leituras } = montar();
  const { acao, historico } = leituras.historico_da_acao();
  const texto = pedidoDaInvestigacao({ acao, historico, skill: '---\nname: investigar-divergencia\n---\n\n# Investigar uma Divergência\nroteiro' });
  assert.match(texto, /^# Investigar uma Divergência\nroteiro/);
  for (const trecho of ['Train Staging · BETA (1)', 'tipo train', 'regra prazo_executando', 'parou de dar sinal há 20 min', '#1185 (PR #1184)',
    'máquina vps-dev', '/jp:flow train staging --session', '22:36Z executando → divergencia: parou de dar sinal há 20 min']) {
    assert.ok(texto.includes(trecho), `falta "${trecho}" no pedido`);
  }
});

test('a Divergência de antes da regra (null) diz que a regra não foi gravada', () => {
  const texto = pedidoDaInvestigacao({ acao: { id: 'x', titulo: 'T', tipo: 'review', regra: null, motivo: 'm', changes: [], maquina: null }, historico: [], skill: 's' });
  assert.match(texto, /regra não gravada/);
});

test('a skill tem uma seção para cada regra que produz Divergência', () => {
  const secoes = secoesDasRegras(lerSkill());
  const faltam = REGRAS_DE_DIVERGENCIA.filter((r) => !secoes.includes(r));
  assert.deepEqual(faltam, [], `a skill skills/investigar-divergencia/SKILL.md não tem a seção "### \`<regra>\`" de: ${faltam.join(', ')}`);
  assert.deepEqual(secoes.filter((s) => !REGRAS_DE_DIVERGENCIA.includes(s)), [], 'seção de uma regra que não existe');
});

test('a skill tem o roteiro, os casos já vistos e as regras de conduta', () => {
  const skill = lerSkill();
  for (const titulo of ['## Roteiro', '## Regras', '## Casos já vistos', '## Conduta']) assert.ok(skill.includes(titulo), `falta ${titulo}`);
  for (const caso of ['12–13/12', 'JAGUAR-BETA', '13/12', '22:40', '#1277', '14/12']) assert.ok(skill.includes(caso), `falta o caso ${caso}`);
  assert.match(skill, /inconclusiva/);
});
