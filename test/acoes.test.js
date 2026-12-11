// test/acoes.test.js
// A máquina de estado da Ação (spec da Mesa com Ações, 3.1 e 3.2): pura, um teste por linha da tabela.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ATIVOS, CATALOGO, ESTADOS, aplicar, efeitoDe } from '../src/acoes.js';

const AGORA = 50_000;
const acao = (estado, o = {}) => ({ id: 'a1', tipo: 'review', estado, motivo: null, changes: [{ change: 1185, pr: 1184 }], ...o });
const para = (a, fato) => aplicar(a, fato, AGORA)?.campos.estado ?? null;

test('os estados e os ativos são os da spec', () => {
  assert.deepEqual(ESTADOS, ['registrada', 'aguardando', 'executando', 'confirmando', 'validada', 'divergencia', 'cancelada', 'resolvida']);
  assert.deepEqual([...ATIVOS], ['registrada', 'aguardando', 'executando', 'confirmando', 'divergencia']);
});

test('o catálogo traz o review, com o Efeito esperado "em revisão"', () => {
  assert.equal(CATALOGO.review.executa, 'sessao');
  assert.equal(CATALOGO.review.modo, 'revisao');
  assert.equal(efeitoDe(acao('executando')), 'em revisão');
  assert.equal(efeitoDe(acao('executando', { tipo: 'desconhecido' })), null);
});

test('registrada sem máquina livre (ou com o Dev-flow fora) vai a aguardando com o motivo', () => {
  const r = aplicar(acao('registrada'), { tipo: 'espera', motivo: 'sem máquina livre' }, AGORA);
  assert.deepEqual(r.campos, { estado: 'aguardando', motivo: 'sem máquina livre' });
  assert.deepEqual(r.evento, { em: AGORA, de: 'registrada', para: 'aguardando', porQue: 'sem máquina livre' });
});

test('registrada e aguardando vão a executando quando a sessão abre, com a máquina', () => {
  for (const de of ['registrada', 'aguardando']) {
    const r = aplicar(acao(de), { tipo: 'abriu', maquina: 'vps-dev' }, AGORA);
    assert.equal(r.campos.estado, 'executando');
    assert.equal(r.campos.maquina, 'vps-dev');
    assert.match(r.evento.porQue, /vps-dev/);
  }
});

test('aguardando: cancelar dá cancelada; a máquina sumida dá divergência', () => {
  assert.equal(para(acao('aguardando'), { tipo: 'cancelou' }), 'cancelada');
  assert.equal(para(acao('aguardando'), { tipo: 'maquinaSumiu' }), 'divergencia');
  assert.equal(para(acao('executando'), { tipo: 'cancelou' }), null);
});

test('executando: o fim da sessão ou o script com 0 dão confirmando; o script com 1 dá divergência com a recusa', () => {
  assert.equal(para(acao('executando'), { tipo: 'sessaoFim' }), 'confirmando');
  assert.equal(para(acao('executando'), { tipo: 'saiu', codigo: 0, texto: '' }), 'confirmando');
  const r = aplicar(acao('executando'), { tipo: 'saiu', codigo: 1, texto: 'o Pipeline ainda roda' }, AGORA);
  assert.equal(r.campos.estado, 'divergencia');
  assert.match(r.campos.motivo, /o Pipeline ainda roda/);
});

test('executando com a máquina sem responder volta a aguardando, dizendo a máquina', () => {
  const r = aplicar(acao('executando', { maquina: 'vps-dev' }), { tipo: 'maquinaNaoResponde' }, AGORA);
  assert.deepEqual(r.campos, { estado: 'aguardando', motivo: 'a máquina vps-dev não responde' });
});

test('confirmando: a leitura com todas as Changes valida; a que contradiz dá divergência', () => {
  assert.equal(para(acao('confirmando'), { tipo: 'leitura', confirmadas: [1185], contradiz: null }), 'validada');
  const r = aplicar(acao('confirmando'), { tipo: 'leitura', confirmadas: [], contradiz: 'o PR foi fechado' }, AGORA);
  assert.deepEqual(r.campos, { estado: 'divergencia', motivo: 'o PR foi fechado' });
});

test('a leitura com parte das Changes segue confirmando e cita as que faltam', () => {
  const train = acao('confirmando', { tipo: 'train', changes: [1185, 1172, 1170].map((change) => ({ change, pr: change })) });
  const r = aplicar(train, { tipo: 'leitura', confirmadas: [1172, 1170], contradiz: null }, AGORA);
  assert.equal(r.campos.estado, 'confirmando');
  assert.match(r.campos.motivo, /#1185 sem confirmação/);
  assert.equal(aplicar({ ...train, motivo: r.campos.motivo }, { tipo: 'leitura', confirmadas: [1172, 1170], contradiz: null }, AGORA), null);
});

test('a falha ao abrir vira divergência com o texto', () => {
  for (const de of ['registrada', 'aguardando', 'executando']) {
    const r = aplicar(acao(de), { tipo: 'falhou', texto: 'a pasta não existe' }, AGORA);
    assert.deepEqual(r.campos, { estado: 'divergencia', motivo: 'a pasta não existe' });
  }
});

test('divergência: tentar de novo e dar por resolvida (só com nota) levam a resolvida', () => {
  assert.equal(para(acao('divergencia'), { tipo: 'refazer' }), 'resolvida');
  const r = aplicar(acao('divergencia'), { tipo: 'resolver', nota: 'subi à mão' }, AGORA);
  assert.deepEqual(r.campos, { estado: 'resolvida', nota: 'subi à mão', resolvidaEm: AGORA });
  assert.throws(() => aplicar(acao('divergencia'), { tipo: 'resolver', nota: '  ' }, AGORA), (e) => e.status === 400);
});

test('nada sai de validada, cancelada ou resolvida, e o fato repetido não muda nada', () => {
  for (const fim of ['validada', 'cancelada', 'resolvida']) {
    for (const fato of [{ tipo: 'abriu', maquina: 'mac' }, { tipo: 'falhou', texto: 'x' }, { tipo: 'resolver', nota: 'x' }, { tipo: 'leitura', confirmadas: [1185] }]) {
      assert.equal(aplicar(acao(fim), fato, AGORA), null);
    }
  }
  assert.equal(aplicar(acao('aguardando', { motivo: 'sem máquina livre' }), { tipo: 'espera', motivo: 'sem máquina livre' }, AGORA), null);
  assert.equal(para(acao('confirmando'), { tipo: 'sessaoFim' }), null);
  assert.equal(para(acao('executando'), { tipo: 'desconhecido' }), null);
});
