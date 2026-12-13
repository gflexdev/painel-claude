import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  acoesDaSessao, atalhoDoPainel, buscarSessoes, diaNoComando, ehAtalhoDoComando, ehMac, itensDoComando, teclaDoComando,
} from '../public/comando.js';

const sessao = (id, extra = {}) => ({ id, name: id, project: 'loja', status: 'idle', ...extra });

test('busca acha a Sessão pelo nome ou pelo projeto, sem ligar para maiúscula nem acento, e marca o trecho achado', () => {
  const sessoes = [
    sessao('a', { name: 'Deploy do site' }),
    sessao('b', { name: 'Revisão do checkout', project: 'Depósito' }),
    sessao('c', { name: 'Testes', project: 'api' }),
  ];
  const achadas = buscarSessoes(sessoes, 'Dep');
  assert.deepEqual(achadas.map((r) => r.sessao.id), ['a', 'b']);
  assert.deepEqual(achadas[0].trechos, { nome: [0, 3], projeto: null });
  assert.deepEqual(achadas[1].trechos, { nome: null, projeto: [0, 3] });
  // "deposi" acha "Depósito" e o trecho cobre o "ó" do original.
  assert.deepEqual(buscarSessoes(sessoes, 'deposi')[0].trechos, { nome: null, projeto: [0, 6] });
  assert.deepEqual(buscarSessoes(sessoes, 'REVISAO').map((r) => r.sessao.id), ['b']);
  assert.deepEqual(buscarSessoes(sessoes, 'nada disso'), []);
});

test('busca vazia lista todas; a mais urgente vem primeiro e as arquivadas por último, até o limite', () => {
  const sessoes = [
    sessao('parada'),
    sessao('arquivada', { status: 'waiting', archived: true }),
    sessao('rodando', { status: 'working' }),
    sessao('pedido', { status: 'working', permission: { id: 'p1', kind: 'permission', toolName: 'Bash' } }),
    sessao('terminou', { unseen: true }),
  ];
  assert.deepEqual(buscarSessoes(sessoes, '  ').map((r) => r.sessao.id), ['pedido', 'terminou', 'rodando', 'parada', 'arquivada']);
  assert.deepEqual(buscarSessoes(sessoes, '', { limite: 2 }).map((r) => r.sessao.id), ['pedido', 'terminou']);
});

/** Só o que importa de cada ação: o texto e o que ela chama. */
const resumo = (acoes) => acoes.map(({ rotulo, acao }) => [rotulo, acao]);

test('ações chamam as mesmas rotas dos botões do detalhe: Permitir, Vigiar e Arquivar', () => {
  const pedindo = sessao('s/1', {
    name: 'Deploy do site', status: 'waiting', permission: { id: 'p-9', kind: 'permission', toolName: 'Bash' },
  });
  assert.deepEqual(resumo(acoesDaSessao(pedindo, {})), [
    ['Permitir o comando', { tipo: 'post', caminho: '/api/permissions/p-9', corpo: { decision: 'allow' }, feito: 'Permitido. A sessão seguiu.' }],
    ['Vigiar', { tipo: 'post', caminho: '/api/sessions/s%2F1/watch', feito: 'Vigiando Deploy do site. Aviso quando terminar.' }],
    ['Arquivar no painel', { tipo: 'post', caminho: '/api/sessions/s%2F1/archive', feito: 'Arquivada. Ela volta sozinha se pedir algo.' }],
  ]);
  const vigiadaArquivada = sessao('v', { watched: true, archived: true });
  assert.deepEqual(resumo(acoesDaSessao(vigiadaArquivada, {})), [
    ['Parar de vigiar', { tipo: 'post', caminho: '/api/sessions/v/unwatch', feito: 'Parou de vigiar. Esta sessão não manda mais Aviso.' }],
    ['Desarquivar', { tipo: 'post', caminho: '/api/sessions/v/unarchive', feito: 'Desarquivada. Volta aos quadros e ao mapa.' }],
  ]);
});

const rotulos = (acoes) => acoes.map((a) => a.rotulo);

test('ações pela Situação: encerrada não se vigia; plano se aprova; pergunta abre o detalhe para escolher', () => {
  assert.deepEqual(rotulos(acoesDaSessao(sessao('e', { status: 'ended' }), {})), ['Arquivar no painel']);
  const plano = sessao('p', { status: 'waiting', permission: { id: 'x', kind: 'plan', toolName: 'ExitPlanMode' } });
  assert.deepEqual(resumo(acoesDaSessao(plano, {}))[0],
    ['Aprovar o plano', { tipo: 'post', caminho: '/api/permissions/x', corpo: { decision: 'allow' }, feito: 'Plano aprovado.' }]);
  const pergunta = sessao('q', { status: 'waiting', permission: { id: 'y', kind: 'question', toolName: 'AskUserQuestion' } });
  assert.deepEqual(resumo(acoesDaSessao(pergunta, {}))[0], ['Responder a pergunta', { tipo: 'abrir', sessaoId: 'q' }]);
  const edicao = sessao('w', { status: 'waiting', permission: { id: 'z', kind: 'permission', toolName: 'Edit' } });
  assert.equal(acoesDaSessao(edicao, {})[0].rotulo, 'Permitir Edit');
});

test('ações pelas chaves dos Ajustes: Nova demanda filha só com "abrir sessões", numa Sessão viva deste Mac ou do motor', () => {
  const viva = sessao('m', { status: 'working' });
  assert.deepEqual(rotulos(acoesDaSessao(viva, {})), ['Vigiar', 'Arquivar no painel']);
  assert.deepEqual(rotulos(acoesDaSessao(viva, { launch: false })), ['Vigiar', 'Arquivar no painel']);
  assert.deepEqual(resumo(acoesDaSessao(viva, { launch: true })).at(-1), ['Nova demanda filha', { tipo: 'nova', paiId: 'm' }]);
  assert.ok(!rotulos(acoesDaSessao({ ...viva, machine: 'vps' }, { launch: true })).includes('Nova demanda filha'));
  assert.ok(!rotulos(acoesDaSessao({ ...viva, status: 'ended' }, { launch: true })).includes('Nova demanda filha'));
  const doMotorNaVps = { ...viva, machine: 'vps-dev', motor: true };
  assert.deepEqual(resumo(acoesDaSessao(doMotorNaVps, { launch: true })).at(-1), ['Nova demanda filha', { tipo: 'nova', paiId: 'm' }]);
});

/** Grupos como o dono lê: título e os textos dos itens. */
const leitura = (grupos) => grupos.map((g) => [g.titulo, g.itens.map((i) => i.rotulo)]);

const QUADRO = [
  sessao('site', { name: 'Deploy do site', status: 'waiting', permission: { id: 'p1', kind: 'permission', toolName: 'Bash' } }),
  sessao('api', { name: 'Deploy da API, ontem', archived: true }),
  sessao('testes', { name: 'Testes', status: 'working' }),
];

test('montagem do quadro: Sessões achadas, ações da primeira e "Ir para" com as outras visões e Nova demanda', () => {
  const { grupos } = itensDoComando({ sessoes: QUADRO, busca: 'depl', features: { launch: true }, visaoAtual: 'quadros' });
  assert.deepEqual(leitura(grupos), [
    ['Sessões', ['Deploy do site', 'Deploy da API, ontem']],
    ['Ações para Deploy do site', ['Permitir o comando', 'Vigiar', 'Arquivar no painel', 'Nova demanda filha']],
    ['Ir para', ['Agora', 'Mapa', 'Famílias', 'Projetos', 'Mesa', 'Finanças', 'Auditoria', 'Nova demanda']],
  ]);
  const [site, api] = grupos[0].itens;
  assert.deepEqual(site.palavra, { texto: 'Aprovar comando', situacao: 'esperando' });
  assert.deepEqual(api.palavra, { texto: 'Arquivada', situacao: null });
  assert.deepEqual(site.acao, { tipo: 'abrir', sessaoId: 'site' });
  assert.deepEqual(grupos[2].itens.map((i) => i.acao), [
    { tipo: 'visao', visao: 'agora' }, { tipo: 'visao', visao: 'mapa' }, { tipo: 'visao', visao: 'familias' }, { tipo: 'visao', visao: 'projetos' }, { tipo: 'visao', visao: 'mesa' }, { tipo: 'visao', visao: 'financas' }, { tipo: 'visao', visao: 'auditoria' }, { tipo: 'nova' },
  ]);
});

test('montagem: as ações seguem a Sessão escolhida; sem "abrir sessões" não há Nova demanda', () => {
  const { grupos } = itensDoComando({ sessoes: QUADRO, busca: 'depl', features: {}, visaoAtual: 'mapa', alvoId: 'api' });
  assert.deepEqual(leitura(grupos).slice(1), [
    ['Ações para Deploy da API, ontem', ['Vigiar', 'Desarquivar']],
    ['Ir para', ['Quadros', 'Agora', 'Famílias', 'Projetos', 'Mesa', 'Finanças', 'Auditoria']],
  ]);
});

test('montagem: alvo que saiu da lista não cede as ações para outra Sessão (⌘↵ não aprova quem você não viu)', () => {
  const { grupos } = itensDoComando({ sessoes: QUADRO, busca: '', features: {}, visaoAtual: 'mapa', alvoId: 'sumiu' });
  assert.equal(grupos.some((g) => g.id === 'acoes'), false);
});

test('montagem: busca que é nome de visão filtra o "Ir para"; busca sem nada achado avisa e deixa o "Ir para" inteiro', () => {
  const mapa = itensDoComando({ sessoes: QUADRO, busca: 'mapa', features: { launch: true }, visaoAtual: 'quadros' });
  assert.deepEqual(leitura(mapa.grupos), [['Ir para', ['Mapa']]]);
  assert.equal(mapa.semSessao, true);
  const nova = itensDoComando({ sessoes: QUADRO, busca: 'nova', features: { launch: true }, visaoAtual: 'quadros' });
  assert.deepEqual(leitura(nova.grupos), [['Ir para', ['Nova demanda']]]);
  const nada = itensDoComando({ sessoes: QUADRO, busca: 'xyz', features: {}, visaoAtual: 'quadros' });
  assert.deepEqual(leitura(nada.grupos), [['Ir para', ['Agora', 'Mapa', 'Famílias', 'Projetos', 'Mesa', 'Finanças', 'Auditoria']]]);
  assert.equal(nada.semSessao, true);
  const tudo = itensDoComando({ sessoes: QUADRO, busca: '', features: {}, visaoAtual: 'quadros' });
  assert.equal(tudo.semSessao, false);
  // A lista plana (para as setas) tem um id único por item, na ordem dos grupos.
  const ids = tudo.itens.map((i) => i.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(ids.slice(0, 3), ['sessao:site', 'sessao:testes', 'sessao:api']);
});

test('atalho: ⌘K no Mac (e no iPad), Ctrl+K fora dele; K sozinho ou com a outra tecla não abre', () => {
  assert.equal(ehMac('MacIntel'), true);
  assert.equal(ehMac('macOS'), true);
  assert.equal(ehMac('iPad'), true);
  assert.equal(ehMac('Win32'), false);
  assert.equal(ehMac('Linux x86_64'), false);
  assert.equal(ehAtalhoDoComando({ key: 'k', metaKey: true }, true), true);
  assert.equal(ehAtalhoDoComando({ key: 'K', metaKey: true }, true), true);
  assert.equal(ehAtalhoDoComando({ key: 'k', ctrlKey: true }, true), false);
  assert.equal(ehAtalhoDoComando({ key: 'k', ctrlKey: true }, false), true);
  assert.equal(ehAtalhoDoComando({ key: 'k', metaKey: true }, false), false);
  assert.equal(ehAtalhoDoComando({ key: 'k' }, true), false);
  assert.equal(ehAtalhoDoComando({ key: 'k', metaKey: true, shiftKey: true }, true), false);
  assert.equal(ehAtalhoDoComando({ key: 'j', metaKey: true }, true), false);
});

test('teclado no quadro: setas escolhem e dão a volta, Enter age, ⌘↵ faz a ação principal, Tab não sai dele', () => {
  assert.deepEqual(teclaDoComando({ key: 'ArrowDown' }, { indice: 0, total: 3 }), { tipo: 'mover', indice: 1 });
  assert.deepEqual(teclaDoComando({ key: 'ArrowDown' }, { indice: 2, total: 3 }), { tipo: 'mover', indice: 0 });
  assert.deepEqual(teclaDoComando({ key: 'ArrowUp' }, { indice: 0, total: 3 }), { tipo: 'mover', indice: 2 });
  assert.deepEqual(teclaDoComando({ key: 'ArrowDown' }, { indice: -1, total: 3 }), { tipo: 'mover', indice: 0 });
  assert.equal(teclaDoComando({ key: 'ArrowDown' }, { indice: 0, total: 0 }), null);
  assert.deepEqual(teclaDoComando({ key: 'Enter' }, { indice: 1, total: 3 }), { tipo: 'agir' });
  assert.deepEqual(teclaDoComando({ key: 'Enter', metaKey: true }, { indice: 1, total: 3, mac: true }), { tipo: 'principal' });
  assert.deepEqual(teclaDoComando({ key: 'Enter', ctrlKey: true }, { indice: 1, total: 3, mac: false }), { tipo: 'principal' });
  assert.deepEqual(teclaDoComando({ key: 'Tab' }, { indice: 1, total: 3 }), { tipo: 'prender' });
  assert.deepEqual(teclaDoComando({ key: 'Tab', shiftKey: true }, { indice: 1, total: 3 }), { tipo: 'prender' });
  assert.equal(teclaDoComando({ key: 'a' }, { indice: 1, total: 3 }), null);
  // Enter numa busca sem nada para escolher não faz nada.
  assert.equal(teclaDoComando({ key: 'Enter' }, { indice: -1, total: 0 }), null);
});

// Sábado, 5 de dezembro de 2026, 15:00 na hora local.
const AGORA = new Date(2026, 11, 5, 15, 0).getTime();

test('dia na linha da Sessão: nada se é de hoje; ontem, o dia da semana até 6 dias, e depois a data', () => {
  assert.equal(diaNoComando(new Date(2026, 11, 5, 0, 10).getTime(), AGORA), '');
  assert.equal(diaNoComando(new Date(2026, 11, 4, 23, 50).getTime(), AGORA), 'ontem');
  assert.equal(diaNoComando(new Date(2026, 11, 2, 9, 0).getTime(), AGORA), 'quarta-feira');
  assert.equal(diaNoComando(new Date(2026, 10, 29, 9, 0).getTime(), AGORA), 'domingo');
  assert.equal(diaNoComando(new Date(2026, 10, 20, 9, 0).getTime(), AGORA), '20/11');
  // Sem hora (Sessão sem evento) ou no futuro (relógio adiantado): nada.
  assert.equal(diaNoComando(undefined, AGORA), '');
  assert.equal(diaNoComando(AGORA + 3_600_000, AGORA), '');
});

test('montagem: a Sessão de outro dia diz o dia depois do nome, como no quadro ("Deploy da API, ontem")', () => {
  const sessoes = [
    sessao('site', { name: 'Deploy do site', status: 'working', lastEventAt: AGORA - 60_000 }),
    sessao('api', { name: 'Deploy da API', archived: true, lastEventAt: new Date(2026, 11, 4, 18, 0).getTime() }),
  ];
  const { grupos } = itensDoComando({ sessoes, busca: 'depl', visaoAtual: 'quadros', agora: AGORA });
  assert.deepEqual(grupos[0].itens.map((i) => [i.rotulo, i.quando]), [['Deploy do site', ''], ['Deploy da API', 'ontem']]);
});

test('montagem: o "Ir para" mostra a tecla de cada visão (G e a letra) e N na Nova demanda; a filha não tem tecla', () => {
  const { grupos } = itensDoComando({ sessoes: QUADRO, busca: 'depl', features: { launch: true }, visaoAtual: 'quadros' });
  assert.deepEqual(grupos[2].itens.map((i) => [i.rotulo, i.tecla]), [
    ['Agora', 'G A'], ['Mapa', 'G M'], ['Famílias', 'G F'], ['Projetos', 'G P'], ['Mesa', undefined], ['Finanças', undefined], ['Auditoria', undefined], ['Nova demanda', 'N'],
  ]);
  assert.equal(grupos[1].itens.find((i) => i.rotulo === 'Nova demanda filha').tecla, undefined);
});

test('atalhos fora do comando: G e a letra trocam a visão, N abre a Nova demanda; com ⌘, Ctrl ou Alt não', () => {
  assert.deepEqual(atalhoDoPainel({ key: 'g' }, { depoisDoG: false }), { tipo: 'g' });
  assert.deepEqual(atalhoDoPainel({ key: 'm' }, { depoisDoG: true }), { tipo: 'visao', visao: 'mapa' });
  assert.deepEqual(atalhoDoPainel({ key: 'p' }, { depoisDoG: true }), { tipo: 'visao', visao: 'projetos' });
  assert.deepEqual(atalhoDoPainel({ key: 'Q' }, { depoisDoG: true }), { tipo: 'visao', visao: 'quadros' });
  assert.deepEqual(atalhoDoPainel({ key: 'a' }, { depoisDoG: true }), { tipo: 'visao', visao: 'agora' });
  assert.deepEqual(atalhoDoPainel({ key: 'f' }, { depoisDoG: true }), { tipo: 'visao', visao: 'familias' });
  // A letra da visão sozinha não faz nada (ninguém troca de tela digitando "m").
  assert.equal(atalhoDoPainel({ key: 'm' }, { depoisDoG: false }), null);
  assert.equal(atalhoDoPainel({ key: 'x' }, { depoisDoG: true }), null);
  assert.deepEqual(atalhoDoPainel({ key: 'n' }, { depoisDoG: false }), { tipo: 'nova' });
  assert.deepEqual(atalhoDoPainel({ key: 'N', shiftKey: true }, { depoisDoG: false }), { tipo: 'nova' });
  assert.equal(atalhoDoPainel({ key: 'n', metaKey: true }, { depoisDoG: false }), null);
  assert.equal(atalhoDoPainel({ key: 'm', ctrlKey: true }, { depoisDoG: true }), null);
  assert.equal(atalhoDoPainel({ key: 'g', altKey: true }, { depoisDoG: false }), null);
  assert.equal(atalhoDoPainel({ key: 'n', repeat: true }, { depoisDoG: false }), null);
});
