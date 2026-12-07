// test/projetos.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBanco } from '../src/banco.js';
import {
  MAX_CLIENTE, listaDeProjetos, mudancaDoProjeto, nomeDaRota, paginaDoProjeto, pedidoDeLigar, sincronizarProjetos,
} from '../src/projetos.js';

test('nomeDaRota: decodifica o trecho da URL; malformado, vazio ou acima de 200 caracteres dá null', () => {
  assert.equal(nomeDaRota('oabrj-convenios'), 'oabrj-convenios');
  assert.equal(nomeDaRota('meu%20projeto'), 'meu projeto');
  assert.equal(nomeDaRota('%E0%A4%A'), null);
  assert.equal(nomeDaRota(''), null);
  assert.equal(nomeDaRota('a'.repeat(201)), null);
  assert.equal(nomeDaRota('a'.repeat(200)), 'a'.repeat(200));
});

test('mudancaDoProjeto: cliente até 60 caracteres ou null, escondido booleano; o resto é recusado', () => {
  assert.deepEqual(mudancaDoProjeto({ cliente: '  OAB-RJ ' }), { cliente: 'OAB-RJ' });
  assert.deepEqual(mudancaDoProjeto({ cliente: null, escondido: true }), { cliente: null, escondido: true });
  assert.deepEqual(mudancaDoProjeto({ cliente: '   ' }), { cliente: null });
  assert.deepEqual(mudancaDoProjeto({ escondido: false }), { escondido: false });
  assert.throws(() => mudancaDoProjeto({ cliente: 'x'.repeat(MAX_CLIENTE + 1) }), /60 caracteres/);
  assert.throws(() => mudancaDoProjeto({ cliente: 3 }), /cliente/);
  assert.throws(() => mudancaDoProjeto({ escondido: 'sim' }), /escondido/);
  assert.throws(() => mudancaDoProjeto({}), /nada para mudar/);
});

test('pedidoDeLigar: uma demanda existente ou uma nova com título (vazio usa o nome da sessão)', () => {
  assert.deepEqual(pedidoDeLigar({ demandaId: 'd1' }, 'nome da sessão'), { demandaId: 'd1' });
  assert.deepEqual(pedidoDeLigar({ nova: { titulo: '  Relatório  por seccional ' } }, 'x'), { nova: { titulo: 'Relatório por seccional' } });
  assert.deepEqual(pedidoDeLigar({ nova: {} }, 'ajusta o relatório'), { nova: { titulo: 'ajusta o relatório' } });
  assert.throws(() => pedidoDeLigar({ nova: { titulo: 'x'.repeat(121) } }, 'x'), /120 caracteres/);
  assert.throws(() => pedidoDeLigar({ demandaId: 5 }, 'x'), /escolha uma demanda/);
  assert.throws(() => pedidoDeLigar({}, 'x'), /escolha uma demanda/);
});

test('sincronizarProjetos: acrescenta os que faltam e completa o cliente vazio; o que você mudou fica', async () => {
  const banco = createBanco({ arquivo: ':memory:' });
  banco.acrescentarProjeto('Loja', null, 1);
  banco.acrescentarProjeto('site', null, 1);
  banco.mudarProjeto('site', { cliente: 'Meu' }, 2);
  const logJob = { projetos: async () => [{ nome: 'loja', cliente: 'Gflex' }, { nome: 'site', cliente: 'Outro' }, { nome: 'novo', cliente: null }] };
  assert.deepEqual(await sincronizarProjetos({ logJob, banco, agora: () => 10 }), { novos: 1, completados: 1 });
  assert.deepEqual(banco.projetos().map((p) => [p.nome, p.cliente]), [['Loja', 'Gflex'], ['novo', null], ['site', 'Meu']]);
  await assert.rejects(sincronizarProjetos({ logJob: { projetos: async () => { throw new Error('fora do ar'); } }, banco }), /fora do ar/);
});

const PROJETOS = [
  { nome: 'oabrj-convenios', cliente: 'OAB-RJ', escondido: false },
  { nome: 'oabrj-anuidades', cliente: 'OAB-RJ', escondido: false },
  { nome: 'backend', cliente: null, escondido: true },
  { nome: 'garmin', cliente: null, escondido: false },
  { nome: 'painel', cliente: 'gflex', escondido: false },
];

test('lista: grupos por cliente (sem cliente por último), sua vez primeiro, depois a última atividade e o nome', () => {
  const { grupos, escondidos } = listaDeProjetos({
    projetos: PROJETOS,
    abertas: [{ id: 'd1', projeto: 'OABRJ-Anuidades' }, { id: 'd2', projeto: 'oabrj-anuidades' }, { id: 'd3', projeto: 'painel' }],
    estadoDe: (id) => ({ estado: id === 'd2' ? 'sua-vez' : 'parada' }),
    sessoes: [
      { project: 'painel', status: 'working', lastEventAt: 900 },
      { project: 'painel', status: 'waiting', lastEventAt: 800 },
      { project: 'painel', status: 'idle', lastEventAt: 950 },
      { project: 'oabrj-convenios', status: 'ended', lastEventAt: 300 },
    ],
    atividade: { 'oabrj-anuidades': 100, painel: 500 },
  });
  assert.equal(escondidos, 1);
  assert.deepEqual(grupos.map((g) => [g.cliente, g.projetos.map((p) => p.nome)]), [
    ['gflex', ['painel']],
    ['OAB-RJ', ['oabrj-anuidades', 'oabrj-convenios']],
    [null, ['garmin']],
  ]);
  assert.deepEqual(grupos[0].projetos[0], { nome: 'painel', cliente: 'gflex', escondido: false, demandasAbertas: 1, suaVez: false, rodando: 2, ultimaAtividade: 950 });
  assert.deepEqual(grupos[1].projetos.map((p) => [p.suaVez, p.demandasAbertas, p.ultimaAtividade]), [[true, 2, 100], [false, 0, 300]]);
  assert.equal(grupos[2].projetos[0].ultimaAtividade, null);
});

test('lista: com "Mostrar escondidos" o escondido aparece, marcado', () => {
  const { grupos } = listaDeProjetos({ projetos: PROJETOS, abertas: [], estadoDe: () => null, sessoes: [], atividade: {}, mostrarEscondidos: true });
  assert.deepEqual(grupos.at(-1).projetos.map((p) => [p.nome, p.escondido]), [['backend', true], ['garmin', false]]);
});

test('página: sessões abertas do projeto, demandas abertas na ordem do estado com as sessões, concluídas e pastas', () => {
  const demandas = [
    { id: 'd4', titulo: 'Antiga', projeto: 'Loja', criadaEm: 10, concluidaEm: 40 },
    { id: 'd3', titulo: 'Parada', projeto: 'loja', criadaEm: 30, concluidaEm: null },
    { id: 'd2', titulo: 'Esperando', projeto: 'loja', criadaEm: 20, concluidaEm: null },
  ];
  const pagina = paginaDoProjeto({
    projeto: { nome: 'loja', cliente: 'Gflex', escondido: false, criadoEm: 1, mudadoEm: null },
    demandas,
    estadoDe: (id) => ({ estado: id === 'd2' ? 'sua-vez' : 'parada' }),
    sessoesDoMotor: (id) => (id === 'd2' ? [{ id: 'm1', modo: 'investigacao', encerradaEm: null }] : []),
    ligacoes: (id) => (id === 'd2' ? [{ sessaoId: 'fora-1', titulo: 'do app' }, { sessaoId: 'fora-2', titulo: 'esquecida' }] : []),
    entrega: (id) => (id === 'd2' ? { respondidaEm: null } : null),
    contarEntregas: (id) => (id === 'd2' ? 1 : 0),
    sessoes: [
      { id: 'm1', name: 'Esperando', project: 'Loja', status: 'working', machine: '', origin: '', motor: true, modo: 'investigacao' },
      { id: 'fora-1', name: 'do app', project: 'loja', status: 'waiting', machine: 'vps-dev', origin: 'app', demanda: { id: 'd2', titulo: 'Esperando' } },
      { id: 'fora-3', name: 'solta', project: 'loja', status: 'idle', machine: '', origin: 'cli' },
      { id: 'fim', name: 'acabou', project: 'loja', status: 'ended', machine: '' },
      { id: 'outro', name: 'outro', project: 'site', status: 'idle', machine: '' },
    ],
    pastas: [
      { maquina: 'mac', caminho: '/u/dev/Loja', nome: 'Loja', vistaEm: 30 },
      { maquina: 'mac', caminho: '/u/velho/loja', nome: 'loja', vistaEm: 10 },
      { maquina: 'vps-dev', caminho: '/home/dev/projects/loja', nome: 'loja', vistaEm: 20 },
      { maquina: 'vps-antiga', caminho: '/srv/loja', nome: 'loja', vistaEm: 5 },
      { maquina: 'mac', caminho: '/u/dev/site', nome: 'site', vistaEm: 50 },
    ],
    maquinas: ['mac', 'vps-dev'],
  });
  assert.deepEqual(pagina.projeto, { nome: 'loja', cliente: 'Gflex', escondido: false });
  assert.deepEqual(pagina.sessoes.map((s) => [s.id, s.deFora, s.demanda?.id ?? null]), [['m1', false, null], ['fora-1', true, 'd2'], ['fora-3', true, null]]);
  assert.deepEqual(pagina.sessoes[1], {
    id: 'fora-1', nome: 'do app', status: 'waiting', maquina: 'vps-dev', origem: 'app', deFora: true, modo: null, desligada: false,
    demanda: { id: 'd2', titulo: 'Esperando' },
  });
  assert.deepEqual(pagina.demandas.abertas.map((d) => d.id), ['d2', 'd3']);
  assert.deepEqual(pagina.demandas.abertas[0], {
    id: 'd2', titulo: 'Esperando', criadaEm: 20, estado: { estado: 'sua-vez' }, entregaNova: true, entregas: 1,
    sessoes: [
      { id: 'm1', deFora: false, modo: 'investigacao', titulo: null, viva: true },
      { id: 'fora-1', deFora: true, modo: null, titulo: 'do app', viva: true },
      { id: 'fora-2', deFora: true, modo: null, titulo: 'esquecida', viva: false },
    ],
  });
  assert.deepEqual(pagina.demandas.concluidas, [{ id: 'd4', titulo: 'Antiga', concluidaEm: 40 }]);
  assert.equal(pagina.demandas.totalConcluidas, 1);
  assert.deepEqual(pagina.pastas, [{ maquina: 'mac', caminho: '/u/dev/Loja' }, { maquina: 'vps-dev', caminho: '/home/dev/projects/loja' }]);
});
