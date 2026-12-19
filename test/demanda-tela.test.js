// test/demanda-tela.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  cabecaDaPerguntaDaFilha, demandaDaRota, enderecoDaDemanda, linhaDaDemandaNaPagina, branchDaSessao, maquinaDaSessao, papelDaSessao, textoDaSobra, contagemDoMapa,
  lidoDoGitHub, linhaDoTicket, textoDoVerTodos, opcoesDoRepositorio, podePedirFilha, cabecaDasBranches, linhaDaBranch, desdeAConclusao, confirmacaoDeApagar,
  filhaDoTicket, podeAbrirFilha, linhaDaFilhaDoTicket, tituloDaFilhaDoTicket, pedidoDaFilhaDoTicket,
} from '../public/demanda.js';

const DIA = 24 * 60 * 60 * 1000;

test('o endereço da página da Demanda: #/demanda/<id>, ida e volta; outro endereço não é dela', () => {
  assert.equal(enderecoDaDemanda('d-1'), '#/demanda/d-1');
  assert.equal(demandaDaRota('#/demanda/d-1'), 'd-1');
  assert.equal(demandaDaRota('#/sessao/d-1'), null);
  assert.equal(demandaDaRota('#/demanda/'), null);
  assert.equal(demandaDaRota(undefined), null);
});

test('a linha do cabeçalho: o projeto, o Cliente (se houver) e quando abriu', () => {
  assert.equal(linhaDaDemandaNaPagina({ projeto: 'painel-claude', cliente: 'GFLEX', criadaEm: 0 }, 2 * DIA), 'painel-claude, GFLEX, aberta há 2 dias');
  assert.equal(linhaDaDemandaNaPagina({ projeto: 'loja', cliente: null, criadaEm: 0 }, 3 * 60 * 1000), 'loja, aberta há 3\u00a0min', 'o número e a unidade não se separam');
});

test('o papel embaixo do nome: principal com o modo; a de fora, ligada', () => {
  assert.equal(papelDaSessao({ papel: 'principal', modo: 'livre', deFora: false }), 'principal, Livre');
  assert.equal(papelDaSessao({ papel: 'principal', modo: 'investigacao', deFora: false }), 'principal, Investigação');
  assert.equal(papelDaSessao({ papel: null, modo: null, deFora: true }), 'de fora, ligada à Demanda');
});

test('a Máquina pelo nome da tela: o Mac do painel vira o nomeLocal', () => {
  assert.equal(maquinaDaSessao('mac', 'mac-m4'), 'mac-m4');
  assert.equal(maquinaDaSessao('vps-dev', 'mac-m4'), 'vps-dev');
});

test('a branch e a base embaixo; sem worktree, "no clone, sem branch"', () => {
  assert.deepEqual(branchDaSessao({ branch: 'painel/clientes-fichas', base: 'main' }), { branch: 'painel/clientes-fichas', nota: 'de main' });
  assert.deepEqual(branchDaSessao({ branch: null, base: null }), { branch: null, nota: 'no clone, sem branch' });
});

test('a pergunta de uma filha no Espera você: o Ticket, o título e a Máquina', () => {
  assert.equal(cabecaDaPerguntaDaFilha({ nome: 'Regras do painel', ticket: 'gflexdev/painel-claude#237', maquina: 'macbook' }, 'mac-m4'), '#237 · Regras do painel, na macbook, pergunta');
  assert.equal(cabecaDaPerguntaDaFilha({ nome: 'Sonda', ticket: null, maquina: 'mac' }, 'mac-m4'), 'Sonda, no mac-m4, pergunta');
});

test('a branch da encerrada diz o resultado da limpeza (#246)', () => {
  const branch = 'painel/pix-no-checkout';
  assert.deepEqual(branchDaSessao({ branch, base: 'main', limpeza: 'limpa' }), { branch, nota: 'limpa: worktree e branch removidos' });
  assert.deepEqual(branchDaSessao({ branch, base: 'main', limpeza: 'ficou' }, 'mudança sem commit'), { branch, nota: 'worktree ficou: mudança sem commit' });
  assert.deepEqual(branchDaSessao({ branch, base: 'main', limpeza: 'pendente' }), { branch, nota: 'limpeza pendente' });
  assert.deepEqual(branchDaSessao({ branch, base: 'main', limpeza: 'limpando' }), { branch, nota: 'limpando o worktree' });
  assert.deepEqual(branchDaSessao({ branch, base: 'main', limpeza: null }), { branch, nota: 'de main' }, 'a aberta segue com a base');
});

test('a Sobra: a Máquina, o caminho curto, o motivo e o próximo passo; na Carga, a pendente fala da leitura', () => {
  const HORA = 60 * 60 * 1000;
  const opcoes = { nomeLocal: 'mac-m4', agora: 2 * HORA };
  const caminho = '/Users/dono/.local/share/painel-claude/worktrees/pix-no-checkout';
  assert.deepEqual(textoDaSobra({ maquina: 'mac', worktree: caminho, limpeza: 'ficou', motivo: 'mudança sem commit', em: 0 }, opcoes), {
    maquina: 'mac-m4', caminho: '~/.local/share/painel-claude/worktrees/pix-no-checkout', motivo: 'Mudança sem commit',
    passo: 'Faça o commit e suba, ou descarte na mac-m4; a Sobra some na próxima leitura.',
  });
  const semPush = textoDaSobra({ maquina: 'vps-dev', worktree: '/home/dev/w', limpeza: 'ficou', motivo: 'commit sem push', em: 0 }, opcoes);
  assert.deepEqual([semPush.caminho, semPush.motivo, semPush.passo], ['~/w', 'Commit sem push', 'Suba a branch na vps-dev; a Sobra some na próxima leitura.']);
  const outro = textoDaSobra({ maquina: 'vps-dev', worktree: '/home/dev/w', limpeza: 'ficou', motivo: 'não consegui conferir o remoto', em: 0 }, opcoes);
  assert.deepEqual([outro.motivo, outro.passo], ['Não consegui conferir o remoto', 'Resolva na vps-dev; o painel tenta de novo quando lê a Carga dela.']);
  const pendente = { maquina: 'macbook', worktree: '/Users/dono/w', limpeza: 'pendente', motivo: 'ssh: timed out', em: 0 };
  assert.deepEqual([textoDaSobra(pendente, opcoes).motivo, textoDaSobra(pendente, opcoes).passo],
    ['Limpeza pendente: a macbook não respondeu há 2\u00a0h', 'Limpa sozinha quando a macbook voltar. Aparece também na Carga dela.']);
  assert.deepEqual([textoDaSobra(pendente, { ...opcoes, naCarga: true }).motivo, textoDaSobra(pendente, { ...opcoes, naCarga: true }).passo],
    ['Limpeza pendente há 2\u00a0h', 'Limpa na primeira leitura boa da macbook.']);
  const limpando = textoDaSobra({ maquina: 'mac', worktree: '/Users/dono/w', limpeza: 'limpando', motivo: null, em: null }, opcoes);
  assert.deepEqual([limpando.motivo, limpando.passo], ['Limpando agora', 'A Sobra some quando a limpeza acabar.']);
});

const T = (estado, extra = {}) => ({ rotulo: '#1', titulo: 'T', url: 'u', estado, bloqueadoPor: [], responsaveis: [], pr: null, ...extra });

test('Mapa: a linha de cada Ticket diz o estado em texto (feito, livre, bloqueado e por quem) e o PR à parte', () => {
  const pr = { numero: 253, url: 'https://github.com/o/r/pull/253' };
  assert.deepEqual(linhaDoTicket(T('feito', { pr })), { texto: 'feito', pr: { texto: 'PR #253', url: pr.url } });
  assert.deepEqual(linhaDoTicket(T('feito')), { texto: 'feito', pr: null });
  assert.equal(linhaDoTicket(T('bloqueado', { bloqueadoPor: ['#233'] })).texto, 'bloqueado por #233');
  assert.equal(linhaDoTicket(T('bloqueado', { bloqueadoPor: ['#236', '#238'] })).texto, 'bloqueado por #236 e #238');
  assert.equal(linhaDoTicket(T('bloqueado', { bloqueadoPor: ['#1', '#2', 'o/r#3'] })).texto, 'bloqueado por #1, #2 e o/r#3');
  assert.equal(linhaDoTicket(T('livre')).texto, 'livre, sem filha');
  assert.equal(linhaDoTicket(T('livre', { responsaveis: ['guisjlender'] })).texto, 'livre, responsável: guisjlender');
  assert.equal(linhaDoTicket(T('livre', { responsaveis: ['a', 'b'] })).texto, 'livre, responsáveis: a e b');
  assert.equal(linhaDoTicket(T('bloqueado', { bloqueadoPor: ['#9'], responsaveis: ['a'] })).texto, 'bloqueado por #9, responsável: a');
});

test('Mapa: a contagem no alto, no singular e no plural, e quando foi lido', () => {
  const tickets = [T('feito'), T('feito'), T('livre'), T('bloqueado')];
  assert.equal(contagemDoMapa(tickets), '2 feitos, 1 livre, 1 bloqueado');
  assert.equal(contagemDoMapa([T('livre'), T('livre')]), '0 feitos, 2 livres, 0 bloqueados');
  assert.equal(contagemDoMapa([]), 'nenhum Ticket');
  assert.equal(lidoDoGitHub(1000, 21_000), 'lido do GitHub agora');
  assert.equal(lidoDoGitHub(0, 5 * 60 * 1000), 'lido do GitHub há 5\u00a0min');
  assert.equal(textoDoVerTodos(21), 'Ver os 21 Tickets, em ordem');
});

test('branches sem PR mergeado (#247): o título no singular e no plural, e desde quando esperam', () => {
  assert.equal(cabecaDasBranches(1), '1 branch no GitHub sem PR mergeado');
  assert.equal(cabecaDasBranches(2), '2 branches no GitHub sem PR mergeado');
  assert.equal(desdeAConclusao(0, 2 * DIA), 'Ao concluir, esperando há 2 dias');
  assert.equal(desdeAConclusao(0, 10), 'Ao concluir, esperando desde agora');
});

test('branches sem PR mergeado (#247): a linha diz quem a criou e por que não saiu, como no quadro', () => {
  const branch = { papel: 'principal', maquina: 'mac', base: 'main', pr: null, aFrente: 4, ultimoEm: 0 };
  const opcoes = { nomeLocal: 'mac-m4', agora: 2 * DIA };
  assert.equal(linhaDaBranch(branch, opcoes), 'principal, mac-m4, 4 commits à frente de main, o último há 2 dias, sem PR');
  assert.equal(linhaDaBranch({ ...branch, aFrente: 1 }, opcoes), 'principal, mac-m4, 1 commit à frente de main, o último há 2 dias, sem PR');
  assert.equal(linhaDaBranch({ ...branch, aFrente: 0 }, opcoes), 'principal, mac-m4, nada à frente de main, sem PR');
  assert.equal(linhaDaBranch({ ...branch, aFrente: null, ultimoEm: null }, opcoes), 'principal, mac-m4, sem PR');
  const pr = (estado, depoisDoMerge = false) => ({ ...branch, maquina: 'macbook', pr: { numero: 214, url: 'u', estado, depoisDoMerge } });
  assert.equal(linhaDaBranch(pr('CLOSED'), opcoes), 'principal, macbook, PR #214 fechado sem merge');
  assert.equal(linhaDaBranch(pr('OPEN'), opcoes), 'principal, macbook, PR #214 aberto');
  assert.equal(linhaDaBranch(pr('MERGED', true), opcoes), 'principal, macbook, commits depois do merge do PR #214');
});

test('branches sem PR mergeado (#247): Apagar confirma com a branch no título e o verbo no botão', () => {
  assert.deepEqual(confirmacaoDeApagar('painel/pix-1234abcd'), {
    titulo: 'Apagar a branch painel/pix-1234abcd do GitHub?',
    texto: 'O painel não a traz de volta. O que só está nela sai do GitHub junto.',
    manter: 'Cancelar',
    botao: 'Apagar a branch',
  });
});

test('Mapa: a filha de cada Ticket vem das Sessões da página; o Abrir filha só no livre sem filha viva (#251)', () => {
  const ticket = T('livre', { rotulo: '#241', ref: 'gflexdev/painel-claude#241', titulo: 'Worktree próprio', url: 'https://github.com/gflexdev/painel-claude/issues/241' });
  const sessoes = [
    { id: 'p', papel: 'principal', status: 'ended', ticket: null },
    { id: 'p2', papel: 'principal', status: 'idle', ticket: null },
    { id: 'f1', papel: 'filha', status: 'ended', maquina: 'vps-dev', ticket: 'gflexdev/painel-claude#241' },
    { id: 'f2', papel: 'filha', status: 'working', maquina: 'mac', ticket: 'GflexDev/Painel-Claude#241' },
    { id: 'f3', papel: 'filha', status: 'idle', maquina: 'mac', ticket: 'gflexdev/painel-claude#240' },
  ];
  assert.equal(filhaDoTicket(ticket, sessoes).id, 'f2', 'a mais nova, sem diferença de maiúsculas');
  assert.equal(filhaDoTicket(T('livre', { ref: 'o/r#9' }), sessoes), null);
  assert.equal(podeAbrirFilha(ticket, null), true);
  assert.equal(podeAbrirFilha(ticket, sessoes[3]), false, 'filha viva segura o Ticket');
  assert.equal(podeAbrirFilha(ticket, sessoes[2]), true, 'a encerrada, não');
  assert.equal(podeAbrirFilha(T('bloqueado', { ref: 'o/r#1' }), null), false, 'bloqueado não oferece o botão');
  assert.equal(podeAbrirFilha(T('feito', { ref: 'o/r#1' }), null), false);
  assert.equal(linhaDaFilhaDoTicket(sessoes[2], 'terminou', 'mac-m4'), 'filha na vps-dev, terminou');
  assert.equal(linhaDaFilhaDoTicket(sessoes[3], 'rodando', 'mac-m4'), 'filha no mac-m4, rodando');
  assert.equal(tituloDaFilhaDoTicket(ticket), '#241 · Worktree próprio');
  assert.equal(pedidoDaFilhaDoTicket(ticket), 'Implemente a issue gflexdev/painel-claude#241 (https://github.com/gflexdev/painel-claude/issues/241) e feche-a pelo PR.');
});

test('Abrir sessão filha (#245): só na Demanda aberta que tem a principal aberta', () => {
  const principal = { papel: 'principal', status: 'idle' };
  assert.equal(podePedirFilha({ demanda: { concluidaEm: null }, sessoes: [principal] }), true);
  assert.equal(podePedirFilha({ demanda: { concluidaEm: 9 }, sessoes: [principal] }), false, 'concluída');
  assert.equal(podePedirFilha({ demanda: { concluidaEm: null }, sessoes: [{ ...principal, status: 'ended' }, { papel: 'filha', status: 'idle' }] }), false, 'sem principal aberta');
  assert.equal(podePedirFilha({ demanda: { concluidaEm: null }, sessoes: [{ papel: null, status: 'idle', deFora: true }] }), false, 'a de fora não conta');
});

test('o Repositório da filha: a Pasta do projeto pelo nome dele e os repositórios de dentro', () => {
  assert.deepEqual(opcoesDoRepositorio('loja', ['api', 'web']), [{ valor: '.', texto: 'loja' }, { valor: 'api', texto: 'api' }, { valor: 'web', texto: 'web' }]);
  assert.deepEqual(opcoesDoRepositorio('painel-claude', []), [{ valor: '.', texto: 'painel-claude' }]);
});
