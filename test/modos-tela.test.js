// test/modos-tela.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MODELO_DO_MODO, MODOS_DA_TELA, MODO_DE_PARTIDA, cabecaDaEntrega, ehLeitura, erroDoLivre, fraseDaFaixa, linhaDaDemanda,
  mostraBlocoDoModo, mostraFaixa, nomeDoModo, outroModo, pilulaDoEstado, pilulaDoModo, textoDaProposta, textoDoLivre,
} from '../public/modos.js';
import { MODOS } from '../src/modos.js';

const hora = (ms) => new Date(ms).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const ENTREGA = { tipo: 'achados', modo: 'investigacao', criadaEm: Date.UTC(2026, 11, 7, 12, 41), respondidaEm: null };

test('os mesmos modos do servidor, com a linha de cada um; Livre de partida e Opus nos de leitura', () => {
  const daTela = Object.entries(MODOS).filter(([, m]) => !m.mesa);
  assert.deepEqual(MODOS_DA_TELA.map((m) => m.valor), daTela.map(([valor]) => valor), 'Revisão e Publicação ficam fora da Nova demanda');
  assert.deepEqual(MODOS_DA_TELA.map((m) => m.leitura), daTela.map(([, m]) => m.leitura));
  assert.equal(nomeDoModo('revisao'), 'Revisão');
  assert.equal(nomeDoModo('publicacao'), 'Publicação');
  assert.equal(pilulaDoModo('revisao'), 'Revisão');
  assert.equal(MODO_DE_PARTIDA, 'livre');
  assert.deepEqual(MODELO_DO_MODO, { investigacao: 'opus', analise: 'opus' });
  assert.equal(ehLeitura('analise'), true);
  assert.equal(ehLeitura('livre'), false);
});

test('pílulas: o modo (só leitura no largo) e o estado da demanda', () => {
  assert.equal(pilulaDoModo('investigacao'), 'Investigação · só leitura');
  assert.equal(pilulaDoModo('investigacao', { curta: true }), 'Investigação');
  assert.equal(pilulaDoModo('livre'), 'Livre');
  assert.equal(pilulaDoEstado({ estado: 'sua-vez' }, ENTREGA), 'Sua vez · entrega nova');
  assert.equal(pilulaDoEstado({ estado: 'sua-vez' }, null), 'Sua vez');
  assert.equal(pilulaDoEstado({ estado: 'em-andamento', modo: 'analise' }, null), 'Em andamento · Análise');
  assert.equal(pilulaDoEstado({ estado: 'concluida' }, ENTREGA), 'Concluída');
  assert.equal(pilulaDoEstado(null, null), '');
  assert.equal(pilulaDoEstado({ estado: 'sem-entrega', sessaoId: 's1' }, null), 'Terminou sem entrega');
});

test('bloco Modo e bloco Demanda', () => {
  assert.equal(outroModo('investigacao'), 'analise');
  assert.equal(outroModo('analise'), 'investigacao');
  assert.equal(outroModo('livre'), null);
  assert.equal(linhaDaDemanda({ estado: { estado: 'sua-vez' }, sessoes: 1, entregas: 1 }), 'Sua vez, 1 sessão, 1 entrega');
  assert.equal(linhaDaDemanda({ estado: { estado: 'parada' }, sessoes: 2, entregas: 0 }), 'Parada, 2 sessões, sem entrega ainda');
});

test('o bloco Modo (Trocar e Passar para Livre): só na sessão de leitura viva de uma demanda; a Investigação de uma Divergência fica no modo', () => {
  const sessao = { status: 'idle', motor: true, conversa: [], motorInfo: { modo: 'investigacao' }, demanda: { id: 'd1' } };
  assert.equal(mostraBlocoDoModo(sessao), true);
  assert.equal(mostraBlocoDoModo({ ...sessao, demanda: null }), false, 'a da Ação');
  assert.equal(mostraBlocoDoModo({ ...sessao, demanda: { ...sessao.demanda, ficha: 'projeto' } }), false, 'a Análise da ficha não troca de modo (#248)');
  assert.equal(mostraBlocoDoModo({ ...sessao, status: 'ended' }), false);
  assert.equal(mostraBlocoDoModo({ ...sessao, motorInfo: { modo: 'livre' } }), false);
  assert.equal(mostraBlocoDoModo({ status: 'idle', conversa: [], cortada: false }), false, 'sessão de fora, que também traz a conversa');
});

test('entrega: cabeça do bloco, frase da faixa e quando a faixa aparece', () => {
  assert.deepEqual(cabecaDaEntrega(ENTREGA, 2), { rotulo: 'Achados', titulo: 'Entrega da Investigação', quando: `${hora(ENTREGA.criadaEm)} · a mais nova de 2` });
  assert.equal(fraseDaFaixa(ENTREGA), `A Investigação entregou achados às ${hora(ENTREGA.criadaEm)}.`);
  assert.equal(fraseDaFaixa({ ...ENTREGA, tipo: 'plano', modo: 'analise' }), `A Análise entregou um plano às ${hora(ENTREGA.criadaEm)}.`);
  assert.equal(mostraFaixa({ entrega: ENTREGA, estado: { estado: 'sua-vez' } }), true);
  assert.equal(mostraFaixa({ entrega: { ...ENTREGA, respondidaEm: 5 }, estado: { estado: 'entregue' } }), false);
  assert.equal(mostraFaixa({ entrega: ENTREGA, estado: { estado: 'concluida' } }), false);
  assert.equal(mostraFaixa({ entrega: null, estado: null }), false);
});

test('proposta e Passar para Livre', () => {
  assert.deepEqual(textoDaProposta({ modo: 'livre', motivo: 'precisa editar código' }), {
    partes: [{ texto: 'O Claude propõe passar para ' }, { texto: 'Livre', forte: true }, { texto: ': “precisa editar código”' }],
    aceitar: 'Passar para Livre…',
  });
  assert.equal(textoDaProposta({ modo: 'analise', motivo: 'x' }).aceitar, 'Trocar para Análise');
  assert.equal(textoDoLivre({ modo: 'investigacao', maquina: 'mac', modelo: 'opus' }),
    'Abre uma sessão Livre nesta demanda, no Mac, na mesma pasta e com Opus. A Investigação é encerrada quando a nova abrir.');
  assert.match(textoDoLivre({ modo: 'analise', maquina: 'vps-dev', modelo: 'sonnet' }), /na vps-dev, na mesma pasta e com Sonnet\. A Análise/);
  assert.equal(erroDoLivre('investigacao', 'o claude não abriu'), 'A sessão Livre não abriu: o claude não abriu. A Investigação continua aberta.');
});

test('a proposta da Análise da ficha não abre a faixa de concluir: a entrega leva ao "Responder a proposta" da Ficha', async () => {
  const { mostraFaixa, respondeNaFicha, cabecaDaEntrega } = await import('../public/modos.js');
  const aberta = { estado: { estado: 'sua-vez' }, demanda: { projeto: 'Loja' } };
  const ficha = { id: 1, tipo: 'ficha', modo: 'analise', criadaEm: 0, respondidaEm: null };
  assert.equal(mostraFaixa({ ...aberta, entrega: ficha }), false);
  assert.deepEqual(respondeNaFicha({ ...aberta, entrega: ficha }), { projeto: 'Loja' });
  const doCliente = { projeto: '', cliente: 'Gflex' };
  assert.deepEqual(respondeNaFicha({ ...aberta, demanda: doCliente, entrega: ficha }), doCliente, 'a Análise do Cliente (#249) também');
  assert.equal(respondeNaFicha({ ...aberta, demanda: { projeto: '' }, entrega: ficha }), null);
  assert.equal(respondeNaFicha({ ...aberta, entrega: { ...ficha, respondidaEm: 5 } }), null);
  assert.equal(respondeNaFicha({ ...aberta, entrega: { ...ficha, tipo: 'plano' } }), null);
  assert.equal(mostraFaixa({ ...aberta, entrega: { ...ficha, tipo: 'plano' } }), true);
  assert.equal(cabecaDaEntrega(ficha, 1).rotulo, 'Ficha');
});
