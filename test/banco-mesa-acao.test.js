// test/banco-mesa-acao.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBanco } from '../src/banco.js';

const BETA = { nome: 'BETA', cliente: null, pastas: { mac: '/u/dev/jaguar-beta' }, repositorios: [], apelidos: [] };
const acao = (o = {}) => ({
  id: 'a1', projeto: 'BETA', repositorio: '', acao: 'review', caixa: 'revisar', pr: 1015, change: 1016, chave: 'review-1015',
  maquina: null, estado: 'esperando', pedidaEm: 100, ...o,
});

function novo() {
  const banco = createBanco({ arquivo: ':memory:' });
  banco.salvarProjeto(null, BETA, 10);
  return banco;
}

test('mesa_acao: criar, ler, mudar só os campos dados e a vista', () => {
  const banco = novo();
  banco.criarAcao(acao());
  assert.deepEqual(banco.acao('a1'), {
    id: 'a1', projeto: 'BETA', repositorio: '', acao: 'review', caixa: 'revisar', pr: 1015, change: 1016, chave: 'review-1015',
    maquina: null, estado: 'esperando', vista: false, pedidaEm: 100, demandaId: null, terminadaEm: null, resumo: null, dispensadaEm: null,
  });
  banco.criarDemanda({ id: 'd1', titulo: 'Review #1015 · BETA', pasta: '/u/dev/jaguar-beta', projeto: 'BETA', criadaEm: 110 });
  banco.mudarAcao('a1', { estado: 'rodando', demandaId: 'd1', maquina: 'mac' });
  banco.mudarAcao('a1', { vista: true });
  const lida = banco.acao('a1');
  assert.equal(lida.estado, 'rodando');
  assert.equal(lida.demandaId, 'd1');
  assert.equal(lida.maquina, 'mac');
  assert.equal(lida.vista, true);
  assert.equal(lida.pr, 1015, 'o que não veio não muda');
  assert.equal(banco.acaoDaDemanda('d1').id, 'a1');
  assert.equal(banco.acaoDaDemanda('outra'), null);
  assert.equal(banco.acao('nada'), null);
  assert.throws(() => banco.mudarAcao('a1', { estado: 'feita' }), /CHECK/);
});

test('mesa_acao: as ativas da mais antiga para a mais nova, e as da raia com as terminadas recentes', () => {
  const banco = novo();
  banco.criarAcao(acao({ id: 'b', pedidaEm: 300 }));
  banco.criarAcao(acao({ id: 'a', pedidaEm: 200, estado: 'rodando' }));
  banco.criarAcao(acao({ id: 'velha', pedidaEm: 50 }));
  banco.mudarAcao('velha', { estado: 'terminada', terminadaEm: 60 });
  banco.criarAcao(acao({ id: 'nova', pedidaEm: 70 }));
  banco.mudarAcao('nova', { estado: 'cancelada', terminadaEm: 500 });
  assert.deepEqual(banco.acoesAtivas().map((x) => x.id), ['a', 'b']);
  assert.deepEqual(banco.acoesDaRaia('beta', '', 400).map((x) => x.id), ['nova', 'a', 'b'], 'sem diferença de maiúsculas');
  assert.deepEqual(banco.acoesDaRaia('BETA', 'outro', 0), []);
});

test('mesa_acao: renomear o projeto leva as ações; apagá-lo as apaga', () => {
  const banco = novo();
  banco.criarAcao(acao());
  banco.salvarProjeto('BETA', { ...BETA, nome: 'beta' }, 20);
  assert.equal(banco.acao('a1').projeto.toLowerCase(), 'beta');
  banco.salvarProjeto('beta', { ...BETA, nome: 'JAGUAR' }, 30);
  assert.equal(banco.acao('a1').projeto, 'JAGUAR');
  banco.apagarProjeto('JAGUAR');
  assert.equal(banco.acao('a1'), null);
});
