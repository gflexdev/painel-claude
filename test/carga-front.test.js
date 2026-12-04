import { test } from 'node:test';
import assert from 'node:assert/strict';
import { alturaDaBarra, bytes, ha, medidorDe, memNota, ordemFixa, pontos, subtitulo, textoDoMedidor, vezes } from '../public/carga-format.js';

const medidas = {
  cpu: { ratio: 3.78, cores: 8, load: [30.2, 17.2, 9.5], nivel: 'critica' },
  mem: { freePct: 32, pressure: 'aviso', totalBytes: 17179869184, swap: null, nivel: 'alta' },
  disco: { freeBytes: 13e9, totalBytes: 494e9, nivel: 'critica' },
  model: 'MacBookPro18,3',
  containers: null,
};

test('números em pt-BR: bytes, vezes e há quanto tempo', () => {
  assert.equal(bytes(13e9), '13 GB');
  assert.equal(bytes(7.4e9), '7,4 GB');
  assert.equal(bytes(37e6), '37 MB');
  assert.equal(bytes(null), '?');
  assert.equal(vezes(3.78), '3,8×');
  assert.equal(vezes(0.35), '0,4×');
  assert.equal(ha(10_000, 14_000), 'há 4 s');
  assert.equal(ha(0, 1), 'nunca');
  assert.equal(ha(1_000, 181_000), 'há 3 min');
});

test('medidor: texto do que puxou a pior Máquina e altura de cada barra', () => {
  assert.equal(textoDoMedidor({ nivel: 'critica', puxou: 'cpu', medidas }), '3,8×');
  assert.equal(textoDoMedidor({ nivel: 'alta', puxou: 'disco', medidas }), 'disco 13 GB');
  assert.equal(textoDoMedidor({ nivel: 'alta', puxou: 'mem', medidas }), 'memória');
  assert.equal(textoDoMedidor({ nivel: 'sem-leitura', puxou: null, medidas: null }), '?');
  assert.equal(alturaDaBarra({ nivel: 'critica' }), 16);
  assert.equal(alturaDaBarra({ nivel: 'sem-leitura' }), 16);
  assert.equal(alturaDaBarra({ nivel: 'alta' }), 11);
  assert.equal(alturaDaBarra({ nivel: 'normal', medidas: { cpu: { ratio: 0 } } }), 4);
  assert.equal(alturaDaBarra({ nivel: 'normal', medidas: { cpu: { ratio: 1.4 } } }), 8);
});

test('subtítulo e nota da memória', () => {
  assert.equal(subtitulo({ tipo: 'mac', medidas }), 'MacBookPro18,3 · 8 núcleos · 16 GB');
  assert.equal(subtitulo({ tipo: 'linux', medidas: { ...medidas, cpu: { ...medidas.cpu, cores: 2 }, containers: 10 } }), '2 núcleos · 10 containers');
  assert.equal(memNota(medidas.mem), 'pressão do macOS: aviso');
  assert.equal(memNota({ pressure: null, swap: null }), 'sem swap');
  assert.equal(memNota({ pressure: null, swap: { usedBytes: 2.1e9, totalBytes: 4.3e9 } }), 'swap 2,1 GB de 4,3 GB');
});

test('ordem fixa: o que já estava fica no lugar, as vagas vão para quem mais pesa', () => {
  const chave = (x) => x.id;
  const primeira = ordemFixa([{ id: 'a' }, { id: 'b' }, { id: 'c' }], chave, [], 2);
  assert.deepEqual(primeira.ordem, ['a', 'b']);
  const segunda = ordemFixa([{ id: 'c' }, { id: 'b' }, { id: 'd' }], chave, primeira.ordem, 2);
  assert.deepEqual(segunda.ordem, ['b', 'c'], 'b continua no topo; a saiu e c entrou no fim');
});

test('gráfico da última hora: pontos dentro do quadro e a linha do limite de alta', () => {
  const now = 3_600_000;
  const { linha, limite } = pontos([[0, 1, 50], [1_800_000, 2, 40], [now, 4, 30]], 1, { now });
  const xs = linha.split(' ').map((p) => Number(p.split(',')[0]));
  assert.deepEqual(xs, [0, 80, 160]);
  assert.ok(limite > 0 && limite < 28);
  assert.deepEqual(pontos([[0, 1, 50]], 1, { now }), { linha: '', limite: null }, 'um ponto só não vira linha');
});

const mac = { id: 'mac', nome: 'Mac', tipo: 'mac', nivel: 'normal', puxou: 'cpu', medidas: { ...medidas, cpu: { ...medidas.cpu, ratio: 0.6, nivel: 'normal' } } };
const semLeitura = { id: 'vps-openclaw', nome: 'vps-openclaw', tipo: 'linux', nivel: 'sem-leitura', puxou: null, medidas: null };

test('medidor: sem leitura pesa como alta, não passa por tranquila', () => {
  const m = medidorDe({ maquinas: [mac, semLeitura], pior: { id: 'vps-openclaw', nivel: 'sem-leitura' } });
  assert.equal(m.nivel, 'sem-leitura');
  assert.equal(m.quieto, false, 'aparece o nome e o "?" ao lado das barras');
  assert.deepEqual([m.nome, m.texto], ['vps-openclaw', '?']);
  assert.equal(m.rotulo, 'Carga das máquinas: vps-openclaw sem leitura');
  assert.equal(m.titulo, 'Mac: normal\nvps-openclaw: sem leitura');
  assert.deepEqual(m.barras.map((b) => [b.nivel, b.altura]), [['normal', 6], ['sem-leitura', 16]]);
});

test('medidor: tudo normal fica quieto, só as barras', () => {
  const m = medidorDe({ maquinas: [mac], pior: { id: 'mac', nivel: 'normal' } });
  assert.equal(m.quieto, true);
  assert.equal(m.rotulo, 'Carga das máquinas: tudo normal');
  assert.equal(medidorDe({ maquinas: [] }), null, 'sem Máquina não há medidor');
});

test('medidor: mostra a pior que o servidor escolheu (a alta de verdade ganha da sem leitura)', () => {
  const vps = { id: 'vps-dev', nome: 'vps-dev', tipo: 'linux', nivel: 'alta', puxou: 'disco', medidas };
  const m = medidorDe({ maquinas: [mac, semLeitura, vps], pior: { id: 'vps-dev', nivel: 'alta' } });
  assert.deepEqual([m.nivel, m.nome, m.texto], ['alta', 'vps-dev', 'disco 13 GB']);
});
