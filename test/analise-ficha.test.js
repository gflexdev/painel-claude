// test/analise-ficha.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  estadoDaAnalise, peDaProposta, progressoDaProposta, quandoNaHora, resumoDasRespostas, textoDeHoje, textoRodando, tituloDaProposta,
} from '../public/analise-ficha.js';

const proposta = (respostas = {}, extra = {}) => ({
  id: 1, criadaEm: 0, respondidaEm: null, notou: [], respostas,
  blocos: [
    { chave: 'o-que-e', texto: 'A loja.' }, { chave: 'repositorios', texto: 'api: backend' }, { chave: 'ambientes', texto: '' },
    { chave: 'dependencias', texto: 'Nada específico.' }, { chave: 'como-trabalhamos', texto: 'PR' }, { chave: 'atencao', texto: '' },
  ],
  ...extra,
});

test('o estado da Análise no bloco Fichas: nenhuma, rodando, terminou sem entrega, proposta e respondida', () => {
  assert.equal(estadoDaAnalise(null), 'nenhuma');
  assert.equal(estadoDaAnalise({ estado: { estado: 'em-andamento' }, proposta: null }), 'rodando');
  assert.equal(estadoDaAnalise({ estado: { estado: 'parada' }, proposta: null }), 'rodando', 'acabou de abrir');
  assert.equal(estadoDaAnalise({ estado: { estado: 'sem-entrega', sessaoId: 's' }, proposta: null }), 'sem-entrega');
  assert.equal(estadoDaAnalise({ estado: { estado: 'sua-vez' }, proposta: proposta() }), 'proposta');
  const respondidas = { 'o-que-e': { resposta: 'aceito' }, repositorios: { resposta: 'aceito' }, dependencias: { resposta: 'aceito' }, 'como-trabalhamos': { resposta: 'aceito' } };
  assert.equal(estadoDaAnalise({ estado: { estado: 'entregue' }, proposta: proposta(respondidas, { respondidaEm: 9 }) }), 'respondida');
  assert.equal(estadoDaAnalise({ concluida: true, estado: { estado: 'concluida' }, proposta: null }), 'nenhuma', 'concluída sem proposta');
  assert.equal(estadoDaAnalise({ concluida: true, estado: { estado: 'concluida' }, proposta: proposta() }), 'nenhuma', 'concluída sem responder');
  // Concluir a Demanda marca a entrega respondida (respondidaEm) sem os Blocos terem resposta: não é "respondida".
  assert.equal(estadoDaAnalise({ concluida: true, estado: { estado: 'concluida' }, proposta: proposta({}, { respondidaEm: 9 }) }), 'nenhuma');
  const todas = { 'o-que-e': { resposta: 'aceito' }, repositorios: { resposta: 'aceito' }, dependencias: { resposta: 'aceito' }, 'como-trabalhamos': { resposta: 'descartado' } };
  assert.equal(estadoDaAnalise({ concluida: true, estado: { estado: 'concluida' }, proposta: proposta(todas, { respondidaEm: 9 }) }), 'respondida');
});

test('a faixa da proposta: quantos Blocos, quantos respondidos e a barra', () => {
  assert.equal(tituloDaProposta(proposta()), 'A Análise propôs 4 Blocos');
  assert.deepEqual(progressoDaProposta(proposta({ 'o-que-e': { resposta: 'aceito' } })), { numero: '1', resto: ' de 4 respondidos', largura: '25%' });
});

test('o resumo das respostas diz aceitos (com edição), descartados e os sem proposta', () => {
  const respostas = { 'o-que-e': { resposta: 'aceito' }, repositorios: { resposta: 'editado' }, dependencias: { resposta: 'aceito' }, 'como-trabalhamos': { resposta: 'descartado' } };
  assert.equal(resumoDasRespostas(proposta(respostas)), '3 Blocos aceitos (1 com edição), 1 descartado; 2 Blocos ficaram sem proposta.');
  const soDescartados = { 'o-que-e': { resposta: 'descartado' } };
  assert.equal(resumoDasRespostas({ ...proposta(soDescartados), blocos: [{ chave: 'o-que-e', texto: 'x' }] }), '1 Bloco descartado.');
});

test('o Hoje de um Bloco: as linhas dos dados e o texto; nada específico e ainda não escrito', () => {
  assert.equal(textoDeHoje({ estado: 'escrito', texto: 'Do time.', repositorios: [{ nome: 'api', papel: 'backend', stack: 'Java 8' }, { nome: 'web', papel: '', stack: '' }] }), 'api: backend, Java 8\nDo time.');
  assert.equal(textoDeHoje({ estado: 'escrito', texto: '', ambientes: [{ nome: 'HML', url: 'https://h.exemplo' }] }), 'HML: https://h.exemplo');
  // Os do Cliente (#249): a rede e os nomes do catálogo db, como o Bloco lido os mostra.
  assert.equal(textoDeHoje({ estado: 'escrito', texto: 'Pela VPN.', rede: 'oab-vpn' }), 'rede oab-vpn\nPela VPN.');
  assert.equal(textoDeHoje({ estado: 'escrito', texto: '', bancos: ['oab-mysql-hml', 'oab-mysql-prod'] }), 'oab-mysql-hml, oab-mysql-prod');
  assert.equal(textoDeHoje({ estado: 'nada' }), 'Nada específico.');
  assert.equal(textoDeHoje({ estado: 'vazio' }), 'Ainda não escrito.');
});

test('as horas e o pé da proposta', () => {
  const agora = new Date(2026, 11, 19, 15, 10).getTime();
  assert.equal(quandoNaHora(new Date(2026, 11, 19, 14, 32).getTime(), agora), 'hoje às 14:32');
  assert.equal(quandoNaHora(new Date(2026, 11, 18, 9, 5).getTime(), agora), 'ontem às 09:05');
  assert.equal(quandoNaHora(new Date(2026, 11, 2, 9, 5).getTime(), agora), '02/12 às 09:05');
  assert.equal(textoRodando({ abertaEm: agora - 3 * 60_000 }, agora), 'A sessão roda no Mac do painel há 3\u00a0min. A proposta aparece aqui quando ela entregar.');
  assert.equal(textoRodando({ abertaEm: agora }, agora), 'A sessão roda no Mac do painel. A proposta aparece aqui quando ela entregar.');
  assert.equal(peDaProposta({ caracteres: 1596, teto: 3000 }), 'Com o que você já aceitou, a Ficha fica com 1.596 de 3.000 caracteres. O que passar do teto não salva: o Bloco diz quanto sobra.');
});
