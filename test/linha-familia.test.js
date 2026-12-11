import { test } from 'node:test';
import assert from 'node:assert/strict';
import { groupFamilies } from '../public/families.js';
import {
  MODOS, caminhoDoFio, colunasDaLinha, etapasDaArvore, etapasDaFamilia, familiaAberta, familiasDoPainel, listaDaFamilia,
  horaDoPedido, lugaresDaLinha, modoGuardado, modoNaTela, oQuePede, pedidoNaLinha, pedidoNumaLinha, resumoDaFamilia,
  tempoDaEtapa, tempoDoCartao,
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
  assert.equal(pedido.nome, 'Aprovar comando');
  assert.equal(pedido.agora, 'revisao quer rodar: git push');
  assert.equal(pedido.palavra, 'Esperando você');
  const pergunta = etapas.find((e) => e.tipo === 'decisao' && e.sessaoId === 'testes');
  assert.equal(pergunta.nome, 'Responder pergunta');
  assert.equal(pergunta.agora, '◇ test-runner tem uma pergunta');
});

test('etapas: o texto de cada uma (rótulo, nome, o que faz agora e a palavra da Situação ou da atividade)', () => {
  const { etapas } = etapasDaFamilia(membros([
    s('pai', { name: 'Painel de agentes', status: 'working', detail: 'juntando o que as filhas entregaram', since: 1000 }),
    s('f', {
      name: 'Filha: revisão', parentId: 'pai', status: 'idle', unseen: true, detail: 'pronto',
      subagents: [
        agente('Explore', { description: 'Ler public/', detail: 'Read app.js', activity: 'read' }),
        agente('x', { description: 'Roda os testes', status: 'waiting' }),
        agente('y', { status: 'done' }),
      ],
    }),
  ]));
  const [pai, filha, sub, esperando, parado] = etapas;
  // O que faz agora vira frase, com maiúscula; o tempo começa no since da Sessão.
  assert.deepEqual([pai.rotulo, pai.nome, pai.agora, pai.palavra, pai.desde],
    ['Sessão principal', 'Painel de agentes', 'Juntando o que as filhas entregaram', 'Rodando', 1000]);
  assert.deepEqual([filha.rotulo, filha.nome, filha.agora, filha.palavra, filha.situacao], ['Filha', 'Filha: revisão', 'Pronto', 'Terminou', 'terminou']);
  // Subagente: uma frase só (o que faz agora; sem isso, o que pediram), a palavra e a cor de como ele está, sem tempo.
  assert.deepEqual([sub.rotulo, sub.nome, sub.agora, sub.palavra, sub.tom, sub.desde], ['Subagente', 'Explore', 'Read app.js', 'Rodando', 'rodando', null]);
  assert.deepEqual([esperando.agora, esperando.palavra, esperando.tom], ['Roda os testes', 'Esperando você', 'esperando']);
  assert.deepEqual([parado.palavra, parado.tom, parado.emCurso], ['Terminou', 'terminou', false]);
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
    secao: 'Famílias',
    texto: 'Família com 2 filhas e 2 subagentes',
    frase: 'A sessão principal abriu duas filhas; as filhas chamaram dois subagentes. Os fios mostram quem trabalha '
      + 'para quem; os pontos andam nos fios de quem está trabalhando agora.',
    alerta: '1 sessão desta família espera você.',
  });
  const espera = resumoDaFamilia(membros([
    s('a', { status: 'waiting', project: 'painel' }), s('b', { parentId: 'a', status: 'waiting', subagentCount: 1, subagents: [agente('x')] }),
  ]));
  assert.deepEqual([espera.secao, espera.titulo, espera.texto, espera.alerta],
    ['Famílias, painel', 'a', 'Família com 1 filha e 1 subagente', '2 sessões desta família esperam você.']);
  assert.match(espera.frase, /^A sessão principal abriu uma filha; a filha chamou um subagente\. /);
  const sozinha = resumoDaFamilia(membros([s('a'), s('b', { parentId: 'a' })]));
  assert.deepEqual([sozinha.texto, sozinha.alerta], ['Família com 1 filha', '']);
  assert.match(sozinha.frase, /^A sessão principal abriu uma filha\. /);
});

test('frase da família: a principal abre e chama, as filhas abrem netas e chamam mais (números por extenso)', () => {
  const { frase } = resumoDaFamilia(membros([
    s('pai', { subagents: [agente('Plan')] }),
    s('f1', { parentId: 'pai', subagents: [agente('a'), agente('b')] }),
    s('f2', { parentId: 'pai' }),
    s('neta', { parentId: 'f1' }),
  ]));
  assert.match(frase, /^A sessão principal abriu duas filhas, que abriram mais uma e chamou um subagente; as filhas chamaram mais dois\. /);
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

test('celular: a família é sempre a Árvore; na tela larga vale o modo guardado', () => {
  assert.equal(modoNaTela('lista', true), 'arvore');
  assert.equal(modoNaTela('lista', false), 'lista');
  assert.equal(modoNaTela('grade', false), 'linha');
});

test('modo de ver a família: Linha, Árvore e Lista; o guardado vale, valor estranho cai na Linha', () => {
  assert.deepEqual(MODOS.map((m) => m.nome), ['Linha', 'Árvore', 'Lista']);
  assert.equal(modoGuardado('arvore'), 'arvore');
  assert.equal(modoGuardado('lista'), 'lista');
  assert.equal(modoGuardado('grade'), 'linha');
  assert.equal(modoGuardado(null), 'linha');
});

test('linha: cada coluna tem a largura do maior cartão dela (principal 240, filha 220, Subagente e pedido 200)', () => {
  const { etapas } = etapasDaFamilia(familiaDoCanvas());
  const lugares = lugaresDaLinha(etapas, { vao: 70, altura: 160 });
  assert.deepEqual(lugares.get('pai'), { x: 0, y: 200, w: 240 });
  assert.deepEqual(lugares.get('testes'), { x: 310, y: 80, w: 220 });
  assert.deepEqual(lugares.get('testes/Explore'), { x: 600, y: 0, w: 200 });
  assert.deepEqual(lugares.get('revisao/pedido'), { x: 600, y: 320, w: 200 });
});

test('linha: o fio em curva do meio da direita de uma etapa ao meio da esquerda da outra', () => {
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
  assert.deepEqual([pedido.rotulo, pedido.nome, pedido.agora], ['Você', 'Aprovar plano', 'f quer seguir um plano']);
});

test('pedido em palavras: o nome do cartão, a ação e a frase com o alvo sem o nome da ferramenta', () => {
  assert.deepEqual(oQuePede({ kind: 'permission', toolName: 'Bash', tool: 'Bash: Compila o widget' }),
    { nome: 'Aprovar comando', acao: 'Aprovar', frase: 'quer rodar: Compila o widget' });
  assert.deepEqual(oQuePede({ kind: 'permission', toolName: 'Edit', tool: 'Edit' }),
    { nome: 'Aprovar edição', acao: 'Aprovar', frase: 'quer editar' });
  assert.equal(oQuePede({ kind: 'permission', toolName: 'mcp__github__merge', tool: '' }).nome, 'Aprovar conector');
  assert.deepEqual(oQuePede({ kind: 'permission', toolName: 'Grep', tool: 'Grep: TODO' }),
    { nome: 'Aprovar Grep', acao: 'Aprovar', frase: 'quer usar Grep: TODO' });
  assert.deepEqual(oQuePede({ kind: 'question', toolName: 'AskUserQuestion' }),
    { nome: 'Responder pergunta', acao: 'Responder', frase: 'tem uma pergunta' });
});

test('pedido: o tempo dele começa quando a Sessão passou a esperar você', () => {
  const { etapas } = etapasDaFamilia(membros([
    s('pai'),
    s('f', { parentId: 'pai', status: 'waiting', since: 5000, permission: { id: 'p', kind: 'permission', tool: 'ls', toolName: 'Bash', count: 1 } }),
  ]));
  assert.equal(etapas.find((e) => e.tipo === 'decisao').desde, 5000);
});

test('árvore: o pedido fica em quem pede (Sessão ou Subagente), com a ação na palavra e a frase no que faz', () => {
  const arvore = etapasDaArvore(etapasDaFamilia(membros([
    s('pai', { status: 'working' }),
    s('revisao', { parentId: 'pai', status: 'waiting', permission: { id: 'p1', kind: 'permission', tool: 'git push', toolName: 'Bash', count: 1 } }),
    s('testes', {
      parentId: 'pai',
      status: 'waiting',
      subagents: [agente('test-runner', { status: 'waiting' })],
      permission: { id: 'p2', kind: 'question', tool: 'pergunta', toolName: 'AskUserQuestion', count: 1, agentType: 'test-runner' },
    }),
  ])).etapas);
  assert.deepEqual(arvore.map((e) => [e.id, e.palavra, e.agora, Boolean(e.pedindo)]), [
    ['pai', 'Rodando', '', false],
    ['revisao', 'Aprovar', 'Quer rodar: git push', true],
    ['testes', 'Esperando você', '', false],
    ['testes/test-runner', 'Responder', 'Tem uma pergunta', true],
  ]);
});

test('tempo do cartão: segundos e minutos com espaço, horas com os minutos, dias; vazio sem começo', () => {
  const agora = 10_000_000_000;
  assert.equal(tempoDaEtapa(agora - 3_000, agora), 'agora');
  assert.equal(tempoDaEtapa(agora - 40_000, agora), '40 s');
  assert.equal(tempoDaEtapa(agora - 12 * 60_000, agora), '12 min');
  assert.equal(tempoDaEtapa(agora - 65 * 60_000, agora), '1 h 05');
  assert.equal(tempoDaEtapa(agora - 120 * 60_000, agora), '2 h');
  assert.equal(tempoDaEtapa(agora - 72 * 3_600_000, agora), '3 d');
  assert.equal(tempoDaEtapa(null, agora), '');
});

test('tempo do Subagente: desde o início enquanto roda, a duração quando terminou', () => {
  const agora = 10_000_000_000;
  const { etapas } = etapasDaFamilia(membros([
    s('pai', { subagents: [agente('test-runner', { startedAt: agora - 40_000, endedAt: null })] }),
    s('f', { parentId: 'pai', subagents: [agente('Explore', { status: 'done', startedAt: agora - 600_000, endedAt: agora - 480_000 })] }),
  ]));
  const tempo = (id) => tempoDoCartao(etapas.find((e) => e.id === id), agora);
  assert.equal(tempo('pai/test-runner'), '40 s');
  assert.equal(tempo('f/Explore'), '2 min');
  // Duração curta não é "agora": ele já parou.
  const rapido = etapasDaFamilia(membros([
    s('pai'), s('f', { parentId: 'pai', subagents: [agente('Plan', { status: 'done', startedAt: agora - 9000, endedAt: agora - 4000 })] }),
  ])).etapas.find((e) => e.tipo === 'subagente');
  assert.equal(tempoDoCartao(rapido, agora), '5 s');
  // Snapshot antigo, sem início: sem tempo.
  const semInicio = etapasDaFamilia(membros([s('pai'), s('f', { parentId: 'pai', subagents: [agente('Plan')] })]))
    .etapas.find((e) => e.tipo === 'subagente');
  assert.equal(tempoDoCartao(semInicio, agora), '');
});

test('pedido numa linha: quebras e espaços viram um espaço; marcação do app (<...>) não é pedido', () => {
  assert.equal(pedidoNumaLinha('Refazer o painel\n\n  de agentes   com famílias '), 'Refazer o painel de agentes com famílias');
  assert.equal(pedidoNumaLinha('/deploy:flow fila'), '/deploy:flow fila');
  assert.equal(pedidoNumaLinha('<command-name>/clear</command-name>'), '');
  assert.equal(pedidoNumaLinha(null), '');
  assert.equal(pedidoNumaLinha('   '), '');
});

test('hora do pedido: hora e minuto no fuso do aparelho; de outro dia, com o dia e o mês', () => {
  const fuso = 'America/Sao_Paulo';
  // 2026-12-06 14:02 em São Paulo (UTC-3).
  const inicio = Date.UTC(2026, 11, 6, 17, 2);
  assert.equal(horaDoPedido(inicio, inicio + 30 * 60_000, fuso), '14:02');
  assert.equal(horaDoPedido(Date.UTC(2026, 11, 6, 12, 5), inicio, fuso), '09:05');
  assert.equal(horaDoPedido(inicio, Date.UTC(2026, 11, 7, 13, 0), fuso), '06/12 14:02');
  assert.equal(horaDoPedido(null, inicio, fuso), '');
});

test('linha com o Pedido: o nó "Você" na primeira coluna, ligado à principal, e o resto uma coluna adiante', () => {
  const principal = { ...s('pai'), firstPrompt: 'Refazer o painel de agentes com famílias', startedAt: 5000 };
  const { etapas, fios } = pedidoNaLinha(etapasDaFamilia(familiaDoCanvas()), principal);
  const pedido = etapas[0];
  assert.deepEqual(
    [pedido.id, pedido.tipo, pedido.rotulo, pedido.nome, pedido.agora, pedido.palavra, pedido.sessaoId, pedido.desde],
    ['pai/pedido-inicial', 'pedido', 'Você', 'Pedido inicial', 'Refazer o painel de agentes com famílias', 'Enviado', 'pai', 5000],
  );
  const lugar = Object.fromEntries(etapas.map((e) => [e.id, [e.coluna, e.linha]]));
  assert.deepEqual(lugar['pai/pedido-inicial'], [0, 1.25], 'na altura da principal');
  assert.deepEqual(lugar.pai, [1, 1.25]);
  assert.deepEqual(lugar['testes/Explore'], [3, 0]);
  assert.deepEqual(fios[0], { de: 'pai/pedido-inicial', para: 'pai', tipo: 'quieto' });
  assert.equal(fios.length, 6);
  assert.deepEqual(colunasDaLinha(etapas), ['Pedido', 'Principal', 'Filhas', 'Subagentes e decisões']);
  assert.equal(lugaresDaLinha(etapas, { vao: 70, altura: 160 }).get('pai/pedido-inicial').w, 200);
  assert.equal(tempoDoCartao(pedido, 9_999_999, 'America/Sao_Paulo'), '21:00');
});

test('linha sem primeiro pedido conhecido: sem o nó Pedido', () => {
  const familia = etapasDaFamilia(familiaDoCanvas());
  assert.equal(pedidoNaLinha(familia, s('pai')), familia);
  assert.equal(pedidoNaLinha(familia, { ...s('pai'), firstPrompt: '<command-name>/clear</command-name>' }), familia);
  assert.deepEqual(colunasDaLinha(familia.etapas), ['Principal', 'Filhas', 'Subagentes e decisões']);
});
