import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MODELOS, MODELO_DE_PARTIDA, VIGIAR_DE_PARTIDA, avisoSemPastaNoMac, caminhoCurto, linhaDaCarga, maquinaDePartida, partesDeOnde,
  pedidoDaNovaDemanda, partesDaRedeDoProjeto, textoDaRede, textoDoAbrir,
} from '../public/nova-demanda.js';

test('Nova demanda abre com Vigiar ligado e Opus escolhido', () => {
  assert.equal(VIGIAR_DE_PARTIDA, true);
  assert.equal(MODELO_DE_PARTIDA, 'opus');
  assert.deepEqual(MODELOS.map((m) => m.valor), ['opus', 'sonnet', 'haiku']);
  assert.deepEqual(MODELOS.map((m) => m.texto), ['Opus', 'Sonnet', 'Haiku']);
});

test('o pedido leva título, primeiro pedido, modelo, modo e a pasta do Mac, sem Máquina; vigiar só quando ligado', () => {
  assert.deepEqual(
    pedidoDaNovaDemanda({ titulo: 'Filtro', pedido: 'Investigue', pasta: '/u/dev/loja', modelo: 'sonnet', modo: 'investigacao', vigiar: true }),
    { titulo: 'Filtro', pedido: 'Investigue', modelo: 'sonnet', modo: 'investigacao', pasta: '/u/dev/loja', vigiar: true },
  );
  assert.deepEqual(
    pedidoDaNovaDemanda({ titulo: 'Filtro', pedido: 'Investigue', pasta: '/dev/loja', modelo: 'opus', modo: 'livre', vigiar: false }),
    { titulo: 'Filtro', pedido: 'Investigue', modelo: 'opus', modo: 'livre', pasta: '/dev/loja' },
  );
});

test('a Spec da demanda vai no pedido só quando foi escrita', () => {
  const base = { titulo: 'T', pedido: 'P', pasta: '/dev/loja', modelo: 'opus', modo: 'livre', vigiar: false };
  assert.equal(pedidoDaNovaDemanda({ ...base, spec: ' gflexdev/painel-claude#223 ' }).spec, 'gflexdev/painel-claude#223');
  assert.equal('spec' in pedidoDaNovaDemanda({ ...base, spec: '  ' }), false);
  assert.equal('spec' in pedidoDaNovaDemanda(base), false);
});

test('onde a principal abre: no Mac do painel, num worktree novo no Livre e no clone nos de leitura', () => {
  assert.deepEqual(partesDeOnde({ mac: 'mac-m4', modo: 'livre' }), [
    { texto: 'A Sessão principal abre no ' }, { texto: 'mac-m4', forte: true },
    { texto: ', o Mac do painel, num worktree novo a partir da branch padrão do GitHub. As filhas abrem onde você escolher, quando a principal propuser ou você pedir.' },
  ]);
  assert.deepEqual(partesDeOnde({ mac: 'Mac', modo: 'analise' })[2], {
    texto: ', o Mac do painel, lendo no clone, sem worktree. As filhas abrem onde você escolher, quando a principal propuser ou você pedir.',
  });
});

test('o aviso do projeto sem pasta no Mac do painel diz que a principal abre lá', () => {
  assert.equal(avisoSemPastaNoMac('loja-web', 'mac-m4'), 'O loja-web não tem pasta no mac-m4, e a Sessão principal abre lá. Cadastre a pasta para abrir a demanda.');
});

test('a demanda filha vai com a mãe (parentId) em vez da pasta', () => {
  assert.deepEqual(
    pedidoDaNovaDemanda({ titulo: 'Testes', pedido: 'Escreva', pasta: '/dev/loja', maquina: 'vps-dev', modelo: 'haiku', modo: 'analise', pai: 'sessao-1', vigiar: true }),
    { titulo: 'Testes', pedido: 'Escreva', modelo: 'haiku', modo: 'analise', parentId: 'sessao-1', vigiar: true },
  );
});

test('caminhoCurto: a pasta de casa (macOS ou Linux) vira "~"; fora de casa fica como está', () => {
  assert.equal(caminhoCurto('/Users/gui/dev/loja-web'), '~/dev/loja-web');
  assert.equal(caminhoCurto('/home/gui/api'), '~/api');
  assert.equal(caminhoCurto('/Users/Shared/infra'), '/Users/Shared/infra');
  assert.equal(caminhoCurto('/opt/sites/blog'), '/opt/sites/blog');
});

test('a rede no cartão e debaixo do Projeto', () => {
  assert.equal(textoDaRede('alcanca', 'oab-vpn'), 'oab-vpn alcançável');
  assert.equal(textoDaRede('nao-alcanca', 'oab-vpn'), 'sem oab-vpn agora');
  assert.equal(textoDaRede('nao-testada', 'oab-vpn'), 'oab-vpn não testada');
  assert.equal(textoDaRede(null, 'internet'), null);
  assert.deepEqual(partesDaRedeDoProjeto({ rede: 'oab-vpn', cliente: 'OAB-RJ' }), [
    { texto: 'Rede do projeto: ' }, { texto: 'oab-vpn', forte: true }, { texto: ', da Ficha do cliente OAB-RJ' },
  ]);
  assert.deepEqual(partesDaRedeDoProjeto({ rede: 'internet', cliente: null }), [
    { texto: 'Rede do projeto: ' }, { texto: 'internet', forte: true }, { texto: ', porque o projeto não tem Cliente' },
  ]);
});

test('a linha da Carga no cartão: a ocupação, ou o motivo em alerta quando o filtro é o limite ou a Carga', () => {
  const resumo = '6 de 6 sessões · carga normal';
  assert.deepEqual(linhaDaCarga({ elegivel: false, filtro: 'limite', motivo: '6 de 6 sessões', resumo }), { partes: [{ texto: '6 de 6 sessões' }], alerta: true });
  assert.deepEqual(linhaDaCarga({ elegivel: false, filtro: 'rede', motivo: 'sem oab-vpn agora', resumo }), { partes: [{ texto: resumo }], alerta: false });
  assert.deepEqual(linhaDaCarga({ elegivel: true, filtro: null, motivo: null, resumo }), { partes: [{ texto: resumo }], alerta: false });
});

test('a Carga alta fica em destaque na ocupação (a palavra do nível, como no layout)', () => {
  assert.deepEqual(linhaDaCarga({ filtro: null, motivo: null, resumo: '3 de 4 sessões · memória alta' }), {
    partes: [{ texto: '3 de 4 sessões · memória ' }, { texto: 'alta', forte: true }], alerta: false,
  });
  assert.deepEqual(linhaDaCarga({ filtro: null, motivo: null, resumo: '1 de 4 sessões · disco alto' }).partes.at(-1), { texto: 'alto', forte: true });
  assert.deepEqual(linhaDaCarga({ filtro: 'carga', motivo: 'CPU crítica', resumo: '1 de 4 sessões · CPU crítica' }).partes, [{ texto: 'CPU crítica' }]);
});

test('a máquina que abre marcada: a sugerida; sem sugestão, o Mac, senão a primeira', () => {
  const mac = { id: 'mac' };
  const vps = { id: 'vps-dev' };
  assert.equal(maquinaDePartida({ sugerida: 'vps-dev', maquinas: [mac, vps] }), 'vps-dev');
  assert.equal(maquinaDePartida({ sugerida: null, maquinas: [vps, mac] }), 'mac');
  assert.equal(maquinaDePartida({ sugerida: null, maquinas: [vps] }), 'vps-dev');
  assert.equal(maquinaDePartida({ sugerida: null, maquinas: [] }), null);
});

test('o botão diz onde abre, e "mesmo assim" na máquina filtrada', () => {
  assert.equal(textoDoAbrir({ id: 'mac', nome: 'Mac', elegivel: true }), 'Abrir no Mac');
  assert.equal(textoDoAbrir({ id: 'vps-dev', nome: 'vps-dev', elegivel: true }), 'Abrir na vps-dev');
  assert.equal(textoDoAbrir({ id: 'mac', nome: 'Mac', elegivel: false }), 'Abrir no Mac mesmo assim');
  assert.equal(textoDoAbrir(null), 'Abrir demanda');
});
