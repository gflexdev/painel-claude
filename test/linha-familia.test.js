import { test } from 'node:test';
import assert from 'node:assert/strict';
import { groupFamilies } from '../public/families.js';
import {
  MODOS, caminhoDoFio, colunasDaLinha, etapasDaFamilia, lugarNaLinha, familiaAberta, familiasDoPainel, listaDaFamilia, modoGuardado, resumoDaFamilia,
} from '../public/linha-familia.js';

const s = (id, extra = {}) => ({ id, name: id, status: 'idle', detail: '', ...extra });
const agente = (id, extra = {}) => ({ id, type: id, description: '', status: 'working', detail: '', activity: 'read', ...extra });
const membros = (sessoes) => groupFamilies(sessoes).find((i) => i.kind === 'family').members;
const resumo = (etapas) => etapas.map((e) => [e.id, e.tipo, e.paiId]);

test('etapas: Subagentes entram como etapas da Sessão que os chamou, nunca como Sessões', () => {
  const { etapas } = etapasDaFamilia(membros([
    s('pai', { status: 'working', subagents: [agente('explore')] }),
    s('filha', { parentId: 'pai', subagents: [agente('test-runner')] }),
  ]));
  assert.deepEqual(resumo(etapas), [
    ['pai', 'principal', null],
    ['filha', 'filha', 'pai'],
    ['filha/test-runner', 'subagente', 'filha'],
    ['pai/explore', 'subagente', 'pai'],
  ]);
  const subagentes = etapas.filter((e) => e.tipo === 'subagente');
  // Subagente não tem Situação nem Clawd; tocar nele abre a Sessão que o chamou.
  assert.ok(subagentes.every((e) => e.situacao === null && e.sessaoId === e.paiId));
});

test('etapas: pedido em aberto vira uma etapa "Você" logo depois de quem pede (Sessão ou Subagente)', () => {
  const { etapas } = etapasDaFamilia(membros([
    s('pai', { status: 'working' }),
    s('revisao', { parentId: 'pai', status: 'waiting', permission: { id: 'p1', kind: 'permission', tool: 'git push', toolName: 'Bash', count: 1 } }),
    s('testes', {
      parentId: 'pai',
      status: 'waiting',
      subagents: [agente('Explore'), agente('test-runner', { status: 'waiting' })],
      permission: { id: 'p2', kind: 'question', tool: 'pergunta', toolName: 'AskUserQuestion', count: 1, agentType: 'test-runner' },
    }),
  ]));
  assert.deepEqual(resumo(etapas), [
    ['pai', 'principal', null],
    ['revisao', 'filha', 'pai'],
    ['revisao/pedido', 'decisao', 'revisao'],
    ['testes', 'filha', 'pai'],
    ['testes/Explore', 'subagente', 'testes'],
    ['testes/test-runner', 'subagente', 'testes'],
    ['testes/test-runner/pedido', 'decisao', 'testes/test-runner'],
  ]);
  const pedido = etapas.find((e) => e.id === 'revisao/pedido');
  assert.equal(pedido.sessaoId, 'revisao');
  assert.equal(pedido.nome, 'Permitir Bash');
  assert.equal(pedido.agora, 'revisao pede: git push');
  assert.equal(pedido.palavra, 'Esperando você');
  const pergunta = etapas.find((e) => e.tipo === 'decisao' && e.sessaoId === 'testes');
  assert.equal(pergunta.nome, 'Responder pergunta');
  assert.equal(pergunta.agora, '◇ test-runner pergunta');
});

test('etapas: o texto de cada uma (rótulo, nome, o que faz agora e a palavra da Situação ou da atividade)', () => {
  const { etapas } = etapasDaFamilia(membros([
    s('pai', { name: 'Painel de agentes', status: 'working', detail: 'Juntando o que as filhas entregaram' }),
    s('f', {
      name: 'Filha: revisão', parentId: 'pai', status: 'idle', unseen: true, detail: 'pronto',
      subagents: [agente('Explore', { description: 'Ler public/', detail: 'Read app.js', activity: 'read' }), agente('x', { activity: null })],
    }),
  ]));
  const [pai, filha, sub, semAtividade] = etapas;
  assert.deepEqual([pai.rotulo, pai.nome, pai.agora, pai.palavra], ['Sessão principal', 'Painel de agentes', 'Juntando o que as filhas entregaram', 'Rodando']);
  assert.deepEqual([filha.rotulo, filha.nome, filha.palavra, filha.situacao], ['Sessão filha', 'Filha: revisão', 'Terminou', 'terminou']);
  assert.deepEqual([sub.rotulo, sub.nome, sub.agora, sub.palavra], ['Subagente', 'Explore', 'Ler public/ · Read app.js', 'Lendo']);
  assert.equal(semAtividade.palavra, 'Trabalhando');
  assert.equal(etapas.find((e) => e.tipo === 'subagente').rotulo, 'Subagente');
});

/** A família do quadro "Web · Família" do canvas: a principal, duas filhas, dois Subagentes e um pedido. */
const familiaDoCanvas = () => membros([
  s('pai', { status: 'working' }),
  s('testes', { parentId: 'pai', status: 'working', subagents: [agente('Explore', { status: 'waiting' }), agente('test-runner')] }),
  s('revisao', { parentId: 'pai', status: 'waiting', permission: { id: 'p', kind: 'permission', tool: 'git push', toolName: 'Bash', count: 1 } }),
]);

test('linha: cada etapa numa coluna pela distância da principal e na altura do meio das que vêm depois dela', () => {
  const { etapas } = etapasDaFamilia(familiaDoCanvas());
  const lugar = Object.fromEntries(etapas.map((e) => [e.id, [e.coluna, e.linha]]));
  assert.deepEqual(lugar, {
    pai: [0, 1.25],
    testes: [1, 0.5],
    'testes/Explore': [2, 0],
    'testes/test-runner': [2, 1],
    revisao: [1, 2],
    'revisao/pedido': [2, 2],
  });
});

test('linha: os fios ligam quem chamou a quem foi chamado; vivo quando a etapa de chegada está rodando', () => {
  const { fios } = etapasDaFamilia(familiaDoCanvas());
  assert.deepEqual(fios, [
    { de: 'pai', para: 'testes', tipo: 'vivo' },
    { de: 'testes', para: 'testes/Explore', tipo: 'quieto' },
    { de: 'testes', para: 'testes/test-runner', tipo: 'vivo' },
    { de: 'pai', para: 'revisao', tipo: 'quieto' },
    { de: 'revisao', para: 'revisao/pedido', tipo: 'pedido' },
  ]);
});

test('linha: o título de cada coluna diz o que há nela', () => {
  assert.deepEqual(colunasDaLinha(etapasDaFamilia(familiaDoCanvas()).etapas), ['Principal', 'Filhas', 'Subagentes e decisões']);
  const comNeta = etapasDaFamilia(membros([
    s('pai', { subagents: [agente('Plan')] }),
    s('f', { parentId: 'pai' }),
    s('neta', { parentId: 'f', subagents: [agente('Explore')] }),
  ])).etapas;
  assert.deepEqual(colunasDaLinha(comNeta), ['Principal', 'Filhas e subagentes', 'Filhas', 'Subagentes']);
});

test('lista: quem precisa de você primeiro (pedidos, Sessões por urgência, Subagentes), cada uma com quem a chamou', () => {
  const lista = listaDaFamilia(etapasDaFamilia(familiaDoCanvas()).etapas);
  assert.deepEqual(lista.map((e) => [e.id, e.de]), [
    ['revisao/pedido', 'revisao'],
    ['revisao', 'pai'],
    ['pai', null],
    ['testes', 'pai'],
    ['testes/Explore', 'testes'],
    ['testes/test-runner', 'testes'],
  ]);
});

test('resumo da família: o nome da principal, quantas filhas e Subagentes, e quem espera você', () => {
  assert.deepEqual(resumoDaFamilia(familiaDoCanvas()), {
    titulo: 'pai',
    texto: 'Família com 2 filhas e 2 subagentes',
    alerta: '1 sessão desta família espera você.',
  });
  assert.deepEqual(resumoDaFamilia(membros([
    s('a', { status: 'waiting' }), s('b', { parentId: 'a', status: 'waiting', subagentCount: 1, subagents: [agente('x')] }),
  ])), { titulo: 'a', texto: 'Família com 1 filha e 1 subagente', alerta: '2 sessões desta família esperam você.' });
  assert.deepEqual(resumoDaFamilia(membros([s('a'), s('b', { parentId: 'a' })])),
    { titulo: 'a', texto: 'Família com 1 filha', alerta: '' });
});

test('família aberta: a guardada no aparelho enquanto ela existir; senão a mais urgente; sem família, nenhuma', () => {
  const familias = familiasDoPainel([
    s('solta', { status: 'waiting' }),
    s('f2', { parentId: 'p2', status: 'waiting' }), s('p2'),
    s('p1'), s('f1', { parentId: 'p1' }),
  ]);
  assert.deepEqual(familias.map((f) => f.id), ['p2', 'p1']);
  assert.equal(familiaAberta(familias, 'p1'), 'p1');
  assert.equal(familiaAberta(familias, 'sumiu'), 'p2');
  assert.equal(familiaAberta(familias, null), 'p2');
  assert.equal(familiaAberta([], 'p1'), null);
});

test('modo de ver a família: Linha, Árvore e Lista; o guardado vale, valor estranho cai na Linha', () => {
  assert.deepEqual(MODOS.map((m) => m.nome), ['Linha', 'Árvore', 'Lista']);
  assert.equal(modoGuardado('arvore'), 'arvore');
  assert.equal(modoGuardado('lista'), 'lista');
  assert.equal(modoGuardado('grade'), 'linha');
  assert.equal(modoGuardado(null), 'linha');
});

test('linha: o lugar em px de cada etapa e o fio em curva do meio da direita de uma ao meio da esquerda da outra', () => {
  const medidas = { largura: 220, vao: 80, altura: 150 };
  assert.deepEqual(lugarNaLinha({ coluna: 0, linha: 1.5 }, medidas), { x: 0, y: 225 });
  assert.deepEqual(lugarNaLinha({ coluna: 2, linha: 0 }, medidas), { x: 600, y: 0 });
  // Do quadro do canvas: a principal (270, 240, 240 de largura) até a filha de cima (580, 70), cartões de 120 de altura.
  assert.equal(caminhoDoFio({ x: 270, y: 240, w: 240, h: 120 }, { x: 580, y: 70, w: 220, h: 120 }),
    'M510 300 C 545 300, 545 130, 574 130');
});

test('etapas: pedido tem o rótulo "Você"', () => {
  const { etapas } = etapasDaFamilia(membros([
    s('pai'),
    s('f', { parentId: 'pai', permission: { id: 'p', kind: 'plan', tool: '', toolName: 'ExitPlanMode', count: 1 } }),
  ]));
  const pedido = etapas.find((e) => e.tipo === 'decisao');
  assert.deepEqual([pedido.rotulo, pedido.nome, pedido.agora], ['Você', 'Aprovar plano', 'f mostrou um plano']);
});
