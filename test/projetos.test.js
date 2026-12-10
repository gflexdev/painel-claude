// test/projetos.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBanco } from '../src/banco.js';
import {
  MAX_CLIENTE, gavetaSemProjeto, listaDeProjetos, mudancaDoProjeto, nomeDaRota, nomesDoProjeto, paginaDoProjeto, pedidoDeLigar,
  projetoDe, projetoPelaPasta, projetosDaEscolha, sincronizarProjetos,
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

const CADASTRO = Object.freeze([
  { nome: 'intranet', cliente: 'OAB-RJ', escondido: false, pastas: { mac: '/u/dev/oabrj/intranet', 'vps-dev': '/home/dev/projects/oabrj-intranet' },
    repositorios: ['intranet-backend', 'intranet-frontend'], apelidos: ['oabrj-intranet'] },
  { nome: 'pagamento', cliente: 'OAB-RJ', escondido: false, pastas: { mac: '/u/dev/oabrj/intranet/pagamento' }, repositorios: [], apelidos: [] },
  { nome: 'jaguar', cliente: 'Hering', escondido: true, pastas: { 'vps-dev': '/home/dev/projects/backend' }, repositorios: [], apelidos: [] },
  { nome: 'garmin', cliente: null, escondido: false, pastas: { 'vps-qa': '/home/qa/garmin', 'vps-hml': '/home/hml/backend' }, repositorios: [], apelidos: [] },
  { nome: 'sem-pasta', cliente: null, escondido: false, pastas: {}, repositorios: [], apelidos: [] },
]);

test('projetoDe pela pasta: a própria, subpasta, worktree e repositório na pasta-mãe; vale a mais longa; o Mac é "" ou null', () => {
  const de = (maquina, cwd) => projetoDe({ maquina, cwd }, CADASTRO);
  assert.equal(de('', '/u/dev/oabrj/intranet'), 'intranet');
  assert.equal(de(null, '/u/dev/oabrj/intranet/intranet-backend/.claude/worktrees/x'), 'intranet');
  assert.equal(de('mac', '/u/dev/oabrj/intranet/pagamento/src/'), 'pagamento', 'a pasta mais longa ganha');
  assert.equal(de('vps-dev', '/home/dev/projects/oabrj-intranet/intranet-frontend'), 'intranet');
  assert.equal(de('', '/u/dev/oabrj/intranet-velha'), null, 'prefixo sem a barra não conta');
  assert.equal(de('vps-dev', '/u/dev/oabrj/intranet'), 'intranet', 'em outra máquina, cai pelo nome da pasta');
  assert.equal(projetoPelaPasta({ maquina: 'vps-dev', cwd: '/u/dev/oabrj/intranet' }, CADASTRO), null, 'só a pasta: o nome não conta');
});

test('projetoDe pelo nome: o do projeto, depois repositórios e apelidos, depois o nome de pasta de um projeto só', () => {
  const de = (nome) => projetoDe({ nome }, CADASTRO);
  assert.equal(de('INTRANET'), 'intranet');
  assert.equal(de('intranet-backend'), 'intranet');
  assert.equal(de('oabrj-intranet'), 'intranet');
  assert.equal(de('garmin'), 'garmin');
  assert.equal(de('backend'), null, 'backend é nome de pasta de dois projetos');
  assert.equal(de('nao-existe'), null);
  const convenios = [{ nome: 'Convênios', cliente: null, escondido: false, pastas: {}, repositorios: [], apelidos: [] }];
  assert.equal(projetoDe({ nome: 'conve\u0302nios' }, convenios), 'Convênios', 'NFD (o macOS) e NFC são o mesmo nome');
  assert.equal(de(''), null);
  assert.equal(projetoDe({ maquina: 'vps-qa', cwd: '/srv/outra/intranet-frontend' }, CADASTRO), 'intranet', 'cwd fora: o nome da pasta');
  assert.equal(projetoDe({ cwd: '/u/dev/solto' }, []), null);
});

test('projetosDaEscolha: sem escondidos, só as máquinas da escolha e só quem tem pasta nelas', () => {
  assert.deepEqual(projetosDaEscolha(CADASTRO, ['mac', 'vps-dev']), [
    { nome: 'intranet', pastas: { mac: '/u/dev/oabrj/intranet', 'vps-dev': '/home/dev/projects/oabrj-intranet' } },
    { nome: 'pagamento', pastas: { mac: '/u/dev/oabrj/intranet/pagamento' } },
  ]);
  assert.deepEqual(projetosDaEscolha(CADASTRO, ['vps-qa']).map((p) => p.nome), ['garmin']);
});

test('nomesDoProjeto: o nome, o das pastas, os repositórios e os apelidos, sem repetir, até 10', () => {
  assert.deepEqual(nomesDoProjeto(CADASTRO[0]), ['intranet', 'oabrj-intranet', 'intranet-backend', 'intranet-frontend']);
  const muitos = { nome: 'a', pastas: {}, repositorios: Array.from({ length: 12 }, (_, i) => `r${i}`), apelidos: [] };
  assert.equal(nomesDoProjeto(muitos).length, 10);
});

const DIA = 24 * 60 * 60 * 1000;
const AGORA = 1000 * DIA;

test('gaveta: nomes do log-job e pastas vistas que não caem num projeto, com a pasta mais nova e a última atividade', () => {
  const dados = {
    cadastro: CADASTRO,
    nomesDoLogJob: [{ nome: 'jaguar-beta', cliente: 'Hering' }, { nome: 'Intranet', cliente: 'OAB-RJ' }, { nome: 'velho', cliente: null }],
    pastas: [
      { maquina: 'mac', caminho: '/u/dev/hering/jaguar-beta/.claude/worktrees/x', vistaEm: AGORA - DIA },
      { maquina: 'mac', caminho: '/u/dev/hering/jaguar-beta', vistaEm: AGORA - 2 * DIA },
      { maquina: 'vps-dev', caminho: '/home/dev/projects/jaguar-beta', vistaEm: AGORA - 3 * DIA },
      { maquina: 'mac', caminho: '/u/dev/oabrj/intranet/intranet-backend', vistaEm: AGORA },
      { maquina: 'mac', caminho: '/private/tmp/fumaca', vistaEm: AGORA },
      { maquina: 'mac', caminho: '/u/dev/antigo', vistaEm: AGORA - 200 * DIA },
    ],
    sessoes: [{ project: 'jaguar-beta', lastEventAt: AGORA - 10 }, { project: 'outro', lastEventAt: AGORA }],
    agora: AGORA,
  };
  const { linhas, total } = gavetaSemProjeto(dados);
  assert.deepEqual(linhas, [{
    nome: 'jaguar-beta', cliente: 'Hering', ultimaAtividade: AGORA - 10,
    pastas: [{ maquina: 'mac', caminho: '/u/dev/hering/jaguar-beta' }, { maquina: 'vps-dev', caminho: '/home/dev/projects/jaguar-beta' }],
  }]);
  assert.equal(total, 3);
  assert.deepEqual(gavetaSemProjeto({ ...dados, todos: true }).linhas.map((l) => [l.nome, l.ultimaAtividade]), [
    ['jaguar-beta', AGORA - 10], ['antigo', AGORA - 200 * DIA], ['velho', null],
  ]);
});

test('gaveta com o log-job fora: só as pastas, sem cliente', () => {
  const { linhas } = gavetaSemProjeto({
    cadastro: [], nomesDoLogJob: null, pastas: [{ maquina: 'mac', caminho: '/u/dev/loja', vistaEm: AGORA }], sessoes: [], agora: AGORA,
  });
  assert.deepEqual(linhas, [{ nome: 'loja', cliente: null, pastas: [{ maquina: 'mac', caminho: '/u/dev/loja' }], ultimaAtividade: AGORA }]);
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
