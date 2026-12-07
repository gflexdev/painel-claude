// test/redes.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createServer } from 'node:net';
import { promisify } from 'node:util';
import { PADROES_DE_PARTIDA } from '../src/config.js';
import { createTesteDeRede, lerTeste, redeDoProjeto, scriptDoTeste } from '../src/redes.js';

const MAC = Object.freeze({ id: 'mac', nome: 'Mac', tipo: 'mac' });
const VPS = Object.freeze({ id: 'vps-dev', nome: 'vps-dev', tipo: 'linux', ssh: 'vps-dev' });

test('redeDoProjeto: a palavra casa com um trecho inteiro de qualquer pasta do projeto; sem padrão, internet', () => {
  const oab = ['/u/dev/gflex/oabrj/oabrj-convenios', '/home/dev/projects/oabrj-convenios'];
  assert.deepEqual(redeDoProjeto(oab, PADROES_DE_PARTIDA), { rede: 'oab-vpn', padrao: 'oabrj' });
  // Plano na VPS, herda a rede do caminho do Mac.
  const onebeat = ['/home/dev/projects/system-view-api', '/u/dev/gflex/onebeat/system-view-api'];
  assert.deepEqual(redeDoProjeto(onebeat, PADROES_DE_PARTIDA), { rede: 'onebeat-vpn', padrao: 'onebeat|jaguar|hering' });
  assert.equal(redeDoProjeto(['/u/dev/Hering_Jaguar.plus'], PADROES_DE_PARTIDA).rede, 'onebeat-vpn');
  assert.deepEqual(redeDoProjeto(['/u/dev/smithering'], PADROES_DE_PARTIDA), { rede: 'internet', padrao: null });
  assert.deepEqual(redeDoProjeto(['/u/dev/oabrj'], []), { rede: 'internet', padrao: null });
});

test('scriptDoTeste: nc -G no Mac, /dev/tcp no Linux, todas as redes ao mesmo tempo; lerTeste lê o que ele imprime', () => {
  const testes = { 'oab-vpn': 'db.oab:3306', 'onebeat-vpn': '10.0.0.5:5432' };
  const doMac = scriptDoTeste('mac', testes);
  assert.match(doMac, /^\( nc -z -G 2 -w 2 db\.oab 3306 >\/dev\/null 2>&1 && echo 'oab-vpn ok' \|\| echo 'oab-vpn falha' \) &$/m);
  assert.match(scriptDoTeste('linux', testes), /^\( timeout 2 bash -c '<\/dev\/tcp\/10\.0\.0\.5\/5432' >\/dev\/null 2>&1 && echo 'onebeat-vpn ok'/m);
  assert.equal(doMac.split('\n').at(-1), 'wait');
  assert.equal(scriptDoTeste('mac', { ruim: '$(id):22' }), 'wait', 'host inválido não chega ao shell');
  assert.deepEqual(lerTeste('oab-vpn ok\nlixo\nonebeat-vpn falha\n'), { 'oab-vpn': 'alcanca', 'onebeat-vpn': 'nao-alcanca' });
});

test('o script do Mac roda de verdade: porta aberta alcança, porta fechada não', { skip: process.platform !== 'darwin' }, async () => {
  const aberto = createServer().listen(0, '127.0.0.1');
  const fechado = createServer().listen(0, '127.0.0.1');
  await Promise.all([aberto, fechado].map((s) => new Promise((resolve) => { s.once('listening', resolve); })));
  const portaFechada = fechado.address().port;
  await new Promise((resolve) => { fechado.close(resolve); });
  try {
    const script = scriptDoTeste('mac', { aberta: `127.0.0.1:${aberto.address().port}`, fechada: `127.0.0.1:${portaFechada}` });
    const { stdout } = await promisify(execFile)('/bin/sh', ['-c', script]);
    assert.deepEqual(lerTeste(stdout), { aberta: 'alcanca', fechada: 'nao-alcanca' });
  } finally {
    aberto.close();
  }
});

test('createTesteDeRede: estado por máquina e rede; internet alcança; sem host, não testada; runner caído vira não testada, com um erro por queda', async () => {
  const erros = [];
  const scripts = [];
  let vpsCaiu = false;
  const run = async (maquina, script) => {
    scripts.push([maquina.id, script]);
    if (maquina.id === 'vps-dev' && vpsCaiu) throw new Error('ssh: connect timed out');
    return maquina.id === 'mac' ? 'oab-vpn falha\n' : 'oab-vpn ok\n';
  };
  const testes = { 'oab-vpn': 'db.oab:3306' };
  const redes = createTesteDeRede({ maquinas: [MAC, VPS], run, testes: () => testes, agora: () => 99, onErro: (contexto, erro) => erros.push(`${contexto}: ${erro.message}`) });
  assert.equal(redes.estado('mac', 'oab-vpn'), 'nao-testada');
  await redes.rodada();
  assert.match(scripts.find(([id]) => id === 'mac')[1], /nc -z -G 2 -w 2 db\.oab 3306/);
  assert.match(scripts.find(([id]) => id === 'vps-dev')[1], /\/dev\/tcp\/db\.oab\/3306/);
  assert.equal(redes.estado('mac', 'oab-vpn'), 'nao-alcanca');
  assert.equal(redes.estado('vps-dev', 'oab-vpn'), 'alcanca');
  assert.equal(redes.estado('mac', 'internet'), 'alcanca');
  assert.equal(redes.estado('mac', 'onebeat-vpn'), 'nao-testada');
  assert.deepEqual(redes.view(), { testadoEm: 99, redes: { 'oab-vpn': { mac: 'nao-alcanca', 'vps-dev': 'alcanca' } } });
  vpsCaiu = true;
  await redes.rodada();
  await redes.rodada();
  assert.equal(redes.estado('vps-dev', 'oab-vpn'), 'nao-testada');
  assert.deepEqual(erros, ['teste de rede da vps-dev: ssh: connect timed out']);
});

test('createTesteDeRede: sem nenhum host, não roda nada', async () => {
  let rodou = false;
  const redes = createTesteDeRede({ maquinas: [MAC], run: async () => { rodou = true; return ''; }, testes: () => ({}) });
  await redes.rodada();
  assert.equal(rodou, false);
  assert.deepEqual(redes.view().redes, {});
});

test('start: rodada que lança vai ao onErro, sem rejeição solta, e start repetido não cria outro ciclo', async () => {
  const erros = [];
  let chamadas = 0;
  const redes = createTesteDeRede({
    maquinas: [MAC], run: async () => '', intervaloMs: 3_600_000,
    testes: () => { chamadas += 1; throw new Error('config quebrada'); },
    onErro: (contexto, erro) => erros.push(`${contexto}: ${erro.message}`),
  });
  redes.start();
  redes.start();
  await new Promise((resolve) => { setImmediate(resolve); });
  assert.deepEqual(erros, ['teste de rede: config quebrada']);
  assert.equal(chamadas, 1);
});

test('rodada pedida durante outra: roda mais uma depois dela, com os testes de agora; vários pedidos viram uma só', async () => {
  const scripts = [];
  const respostas = [];
  const run = (maquina, script) => {
    scripts.push(script);
    return new Promise((resolve) => { respostas.push(resolve); });
  };
  let testes = { 'oab-vpn': 'db.velho:3306' };
  const redes = createTesteDeRede({ maquinas: [MAC], run, testes: () => testes });
  const primeira = redes.rodada();
  testes = { 'oab-vpn': 'db.novo:3306' };
  const segunda = redes.rodada();
  assert.equal(redes.rodada(), segunda);
  assert.equal(scripts.length, 1);
  respostas[0]('oab-vpn falha');
  await primeira;
  await new Promise((resolve) => { setImmediate(resolve); });
  assert.equal(scripts.length, 2);
  assert.match(scripts[1], /db\.novo/);
  respostas[1]('oab-vpn ok');
  await segunda;
  assert.equal(scripts.length, 2);
  assert.equal(redes.estado('mac', 'oab-vpn'), 'alcanca');
});
