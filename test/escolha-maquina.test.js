// test/escolha-maquina.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  escolhaDoProjeto, escolherMaquina, linhaDoPorque, maquinasDaEscolha, sessoesPorMaquina, textoDaCarga,
} from '../src/escolha-maquina.js';

test('maquinasDaEscolha: o Mac e as VPSs cujo nome também vale nas sessões remotas ([a-z0-9-])', () => {
  const maquinas = [
    { id: 'mac', nome: 'Mac', tipo: 'mac' },
    { id: 'vps-dev', nome: 'vps-dev', tipo: 'linux', ssh: 'vps-dev' },
    { id: 'VPS_Velha', nome: 'VPS_Velha', tipo: 'linux', ssh: 'velha' },
    { id: 'vps.2', nome: 'vps.2', tipo: 'linux', ssh: 'vps2' },
  ];
  assert.deepEqual(maquinasDaEscolha(maquinas).map((m) => m.id), ['mac', 'vps-dev']);
});

const NORMAL = Object.freeze({ nivel: 'normal', puxou: 'cpu' });
const maquina = (id, extra = {}) => ({ id, nome: id === 'mac' ? 'Mac' : id, pasta: `/p/${id}`, rede: 'alcanca', sessoes: 0, limite: 4, carga: NORMAL, ...extra });
const OAB = Object.freeze({ rede: 'oab-vpn' });
const resumoDos = (motivos) => Object.fromEntries(Object.entries(motivos).map(([id, m]) => [id, [m.elegivel, m.filtro, m.motivo]]));

test('escolherMaquina: cada filtro tira a máquina e diz o motivo, na ordem pasta, rede, Carga; sessões demais não tiram', () => {
  const { sugerida, motivos } = escolherMaquina({ projeto: OAB, maquinas: [
    maquina('mac', { rede: 'nao-alcanca' }),
    maquina('vps-a', { pasta: null, rede: 'nao-alcanca' }),
    maquina('vps-b', { sessoes: 6, limite: 6 }),
    maquina('vps-c', { carga: { nivel: 'critica', puxou: 'mem' } }),
    maquina('vps-d', { sessoes: 1 }),
  ] });
  assert.equal(sugerida, 'vps-d', 'a menos ocupada');
  assert.deepEqual(resumoDos(motivos), {
    mac: [false, 'rede', 'sem oab-vpn agora'],
    'vps-a': [false, 'pasta', 'a pasta não existe aqui'],
    'vps-b': [true, null, null],
    'vps-c': [false, 'carga', 'memória crítica'],
    'vps-d': [true, null, null],
  });
  assert.equal(motivos['vps-d'].resumo, '1 de 4 sessões · carga normal');
});

test('escolherMaquina: sugere a menos ocupada (o maior entre sessões/limite e o peso da Carga)', () => {
  // Mac: max(3/4, alta 0,5) = 0,75; vps-dev: max(1/6, normal 0) ≈ 0,17.
  const alta = escolherMaquina({ projeto: OAB, maquinas: [maquina('mac', { sessoes: 3, carga: { nivel: 'alta', puxou: 'mem' } }), maquina('vps-dev', { sessoes: 1, limite: 6 })] });
  assert.equal(alta.sugerida, 'vps-dev');
  // Mac: max(0, sem leitura 0,5) = 0,5; vps-dev: max(2/6, 0) ≈ 0,33.
  const semLeitura = escolherMaquina({ projeto: OAB, maquinas: [maquina('mac', { carga: { nivel: 'sem-leitura', puxou: null } }), maquina('vps-dev', { sessoes: 2, limite: 6 })] });
  assert.equal(semLeitura.sugerida, 'vps-dev');
});

test('escolherMaquina: no empate, o Mac', () => {
  // 2/8 = 1/4.
  assert.equal(escolherMaquina({ projeto: OAB, maquinas: [maquina('vps-dev', { sessoes: 2, limite: 8 }), maquina('mac', { sessoes: 1 })] }).sugerida, 'mac');
});

test('escolherMaquina: nenhuma passa → sugerida null e o motivo de todas; rede não testada não tira', () => {
  const nenhuma = escolherMaquina({ projeto: OAB, maquinas: [maquina('mac', { rede: 'nao-alcanca' }), maquina('vps-dev', { carga: { nivel: 'critica', puxou: 'cpu' } })] });
  assert.equal(nenhuma.sugerida, null);
  assert.deepEqual(Object.values(nenhuma.motivos).map((m) => m.motivo), ['sem oab-vpn agora', 'CPU crítica']);
  // Acima do limite ainda abre: o Mac com 10 de 4 e a vps-dev com 5 de 4 → a vps-dev (5/4 < 10/4).
  assert.equal(escolherMaquina({ projeto: OAB, maquinas: [maquina('mac', { sessoes: 10 }), maquina('vps-dev', { sessoes: 5 })] }).sugerida, 'vps-dev');
  assert.equal(escolherMaquina({ projeto: OAB, maquinas: [maquina('mac', { rede: 'nao-testada' })] }).sugerida, 'mac');
});

test('textoDaCarga: a medida que puxou, com o nível', () => {
  assert.equal(textoDaCarga({ nivel: 'normal', puxou: 'cpu' }), 'carga normal');
  assert.equal(textoDaCarga({ nivel: 'alta', puxou: 'mem' }), 'memória alta');
  assert.equal(textoDaCarga({ nivel: 'critica', puxou: 'cpu' }), 'CPU crítica');
  assert.equal(textoDaCarga({ nivel: 'alta', puxou: 'disco' }), 'disco alto');
  assert.equal(textoDaCarga({ nivel: 'sem-leitura', puxou: null }), 'sem leitura da Carga');
  assert.equal(textoDaCarga(undefined), 'sem leitura da Carga');
});

test('sessoesPorMaquina: só as vivas (nem encerradas, nem Desligadas), pela máquina de cada uma', () => {
  assert.deepEqual(sessoesPorMaquina([
    { status: 'working' }, { status: 'idle' }, { status: 'ended' }, { status: 'idle', desligada: true },
    { status: 'waiting', machine: 'vps-dev' }, { status: 'ended', machine: 'vps-dev' },
  ]), { mac: 2, 'vps-dev': 1 });
});

test('linhaDoPorque: a sugerida e como estão as outras; sem sugestão, o motivo de cada uma; uma máquina só, nada', () => {
  const mac = { id: 'mac', nome: 'Mac', elegivel: true, motivo: null, resumo: '3 de 4 sessões · memória alta' };
  const vps = { id: 'vps-dev', nome: 'vps-dev', elegivel: true, motivo: null, resumo: '1 de 6 sessões · carga normal' };
  assert.equal(linhaDoPorque([mac, vps], 'vps-dev'), 'Sugerida a vps-dev: é a menos ocupada. O Mac está com 3 de 4 sessões e memória alta.');
  assert.equal(linhaDoPorque([mac, { ...vps, elegivel: false, motivo: 'sem oab-vpn agora' }], 'mac'), 'Sugerido o Mac. A vps-dev: sem oab-vpn agora.');
  assert.equal(
    linhaDoPorque([{ ...mac, elegivel: false, motivo: 'sem oab-vpn agora' }, { ...vps, elegivel: false, motivo: '6 de 6 sessões' }], null),
    'Nenhuma máquina sugerida. O Mac: sem oab-vpn agora. A vps-dev: 6 de 6 sessões. Dá para abrir mesmo assim; o que depender da rede ou da máquina pode falhar.',
  );
  assert.equal(linhaDoPorque([mac], 'mac'), null);
});

test('escolhaDoProjeto: a rede do Cliente filtra as máquinas, só as máquinas com a pasta, limite 4 sem Ajuste', () => {
  const escolha = escolhaDoProjeto({
    projeto: { nome: 'oabrj-convenios', pastas: { mac: '/u/dev/gflex/oabrj/oabrj-convenios', 'vps-dev': '/home/dev/projects/oabrj-convenios' } },
    rede: { rede: 'oab-vpn', cliente: 'OAB-RJ' },
    maquinas: [{ id: 'mac', nome: 'Mac', tipo: 'mac' }, { id: 'vps-dev', nome: 'vps-dev', tipo: 'linux' }, { id: 'vps-b', nome: 'vps-b', tipo: 'linux' }],
    contagem: { mac: 3, 'vps-dev': 1 },
    limites: { 'vps-dev': 6 },
    niveis: { mac: { nivel: 'alta', puxou: 'mem' }, 'vps-dev': NORMAL },
    estadoDaRede: (maquina, rede) => (rede === 'oab-vpn' ? 'alcanca' : assert.fail(`testou ${rede}`)),
  });
  assert.deepEqual(escolha.rede, { rede: 'oab-vpn', cliente: 'OAB-RJ' });
  assert.equal(escolha.sugerida, 'vps-dev');
  assert.deepEqual(escolha.maquinas.map((m) => [m.id, m.pasta, m.resumo, m.estadoRede]), [
    ['mac', '/u/dev/gflex/oabrj/oabrj-convenios', '3 de 4 sessões · memória alta', 'alcanca'],
    ['vps-dev', '/home/dev/projects/oabrj-convenios', '1 de 6 sessões · carga normal', 'alcanca'],
  ]);
  assert.equal(escolha.porque, 'Sugerida a vps-dev: é a menos ocupada. O Mac está com 3 de 4 sessões e memória alta.');
  const loja = escolhaDoProjeto({
    projeto: { nome: 'loja', pastas: { mac: '/u/dev/loja' } }, rede: { rede: 'internet', cliente: null }, maquinas: [{ id: 'mac', nome: 'Mac', tipo: 'mac' }],
    contagem: {}, limites: {}, niveis: {}, estadoDaRede: () => 'alcanca',
  });
  assert.deepEqual([loja.rede.rede, loja.sugerida, loja.maquinas[0].estadoRede, loja.maquinas[0].resumo, loja.porque], ['internet', 'mac', null, '0 de 4 sessões · sem leitura da Carga', null]);
});

test('escolhaDoProjeto: a recusa por máquina (o login do Dev-flow vencido) tira a máquina com o motivo', () => {
  const base = {
    projeto: { nome: 'BETA', pastas: { mac: '/u/dev/jaguar-beta', 'vps-dev': '/home/dev/projects/jaguar-beta' } },
    rede: { rede: 'onebeat-vpn', cliente: 'Onebeat' },
    maquinas: [{ id: 'mac', nome: 'Mac', tipo: 'mac' }, { id: 'vps-dev', nome: 'vps-dev', tipo: 'linux' }],
    contagem: { mac: 3 }, limites: {}, niveis: { mac: NORMAL, 'vps-dev': NORMAL }, estadoDaRede: () => 'alcanca',
  };
  assert.equal(escolhaDoProjeto(base).sugerida, 'vps-dev', 'sem recusa, a menos ocupada');
  const escolha = escolhaDoProjeto({ ...base, recusas: { 'vps-dev': 'o login do Dev-flow venceu' } });
  assert.equal(escolha.sugerida, 'mac');
  const vps = escolha.maquinas.find((m) => m.id === 'vps-dev');
  assert.deepEqual([vps.elegivel, vps.filtro, vps.motivo], [false, 'recusa', 'o login do Dev-flow venceu']);
});
