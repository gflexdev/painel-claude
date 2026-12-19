import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TEXTO_DO_ESTADO, corpoDosAjustes, descartadas, linhasDasRedes, textoDoUltimoTeste } from '../public/ajustes-escolha.js';

test('as redes dos Ajustes são as do Teste de rede (#235): nome e host:porta, na ordem gravada', () => {
  assert.deepEqual(linhasDasRedes({ 'oab-vpn': 'db.oab:3306', 'onebeat-vpn': '10.0.0.5:5432' }), [
    { nome: 'oab-vpn', host: 'db.oab:3306' }, { nome: 'onebeat-vpn', host: '10.0.0.5:5432' },
  ]);
});

test('corpoDosAjustes: a linha toda vazia sai; a meio preenchida vai para o servidor recusar; limite vazio sai, o resto vira número', () => {
  const corpo = corpoDosAjustes({
    redes: [{ nome: ' oab-vpn ', host: ' db.oab:3306 ' }, { nome: '', host: ' ' }, { nome: 'onebeat-vpn', host: '' }],
    limites: { mac: '4', 'vps-dev': '' },
  });
  assert.deepEqual(corpo, {
    testesDeRede: { 'oab-vpn': 'db.oab:3306', 'onebeat-vpn': '' },
    limiteDeSessoes: { mac: 4 },
  });
});

test('descartadas: quantas entradas o servidor tirou por inválidas', () => {
  const corpo = { testesDeRede: { a: 'x', b: 'y:1' }, limiteDeSessoes: { mac: 4 } };
  assert.equal(descartadas(corpo, { testesDeRede: { b: 'y:1' }, limiteDeSessoes: {}, canChange: true }), 2);
  assert.equal(descartadas(corpo, corpo), 0);
});

test('o estado de cada rede e a hora do último teste', () => {
  assert.deepEqual(TEXTO_DO_ESTADO, { alcanca: 'alcança', 'nao-alcanca': 'não alcança', 'nao-testada': 'não testada' });
  assert.equal(textoDoUltimoTeste(new Date(2026, 11, 6, 21, 58).getTime()), 'Último teste às 21:58.');
  assert.equal(textoDoUltimoTeste(null), 'Ainda sem teste.');
});
