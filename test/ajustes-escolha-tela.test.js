import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TEXTO_DO_ESTADO, corpoDosAjustes, descartadas, redesDosPadroes, textoDoUltimoTeste } from '../public/ajustes-escolha.js';

test('as redes do Teste de rede são as dos padrões, sem repetir e sem vazio', () => {
  assert.deepEqual(redesDosPadroes([{ padrao: 'a', rede: 'oab-vpn' }, { padrao: 'b', rede: ' oab-vpn ' }, { padrao: 'c', rede: '' }, { padrao: 'd', rede: 'onebeat-vpn' }]), ['oab-vpn', 'onebeat-vpn']);
});

test('corpoDosAjustes: linha vazia sai; teste só das redes dos padrões e preenchido; limite vazio sai, o resto vira número', () => {
  const corpo = corpoDosAjustes({
    padroes: [{ padrao: ' oabrj ', rede: 'oab-vpn' }, { padrao: '', rede: '' }],
    testes: { 'oab-vpn': ' db.oab:3306 ', 'velha-vpn': 'x:1', 'onebeat-vpn': '' },
    limites: { mac: '4', 'vps-dev': '' },
  });
  assert.deepEqual(corpo, {
    padroesDeRede: [{ padrao: 'oabrj', rede: 'oab-vpn' }],
    testesDeRede: { 'oab-vpn': 'db.oab:3306' },
    limiteDeSessoes: { mac: 4 },
  });
});

test('descartadas: quantas entradas o servidor tirou por inválidas', () => {
  const corpo = { padroesDeRede: [{}, {}], testesDeRede: { a: 'x' }, limiteDeSessoes: { mac: 4 } };
  assert.equal(descartadas(corpo, { padroesDeRede: [{}], testesDeRede: {}, limiteDeSessoes: { mac: 4 }, canChange: true }), 2);
  assert.equal(descartadas(corpo, corpo), 0);
});

test('o estado de cada rede e a hora do último teste', () => {
  assert.deepEqual(TEXTO_DO_ESTADO, { alcanca: 'alcança', 'nao-alcanca': 'não alcança', 'nao-testada': 'não testada' });
  assert.equal(textoDoUltimoTeste(new Date(2026, 11, 6, 21, 58).getTime()), 'Último teste às 21:58.');
  assert.equal(textoDoUltimoTeste(null), 'Ainda sem teste.');
});
