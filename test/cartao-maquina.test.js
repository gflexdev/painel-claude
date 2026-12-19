import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  avisoDaMarcada, cabecaDoCartao, linhasDaMaquina, linhaDaFilhaNaConversa, marcadaDePartida, textoDoAbrir, textoDoModo,
} from '../public/cartao-maquina.js';

const VPS = { id: 'vps-dev', nome: 'vps-dev', elegivel: true, motivo: null, sessoes: 1, limite: 4, cargaTexto: 'carga normal', estadoRede: null };
const MAC = { id: 'mac', nome: 'mac-m4', elegivel: true, motivo: null, sessoes: 2, limite: 4, cargaTexto: 'carga normal', estadoRede: null };
const MACBOOK = { id: 'macbook', nome: 'macbook', elegivel: false, motivo: 'sem oab-vpn agora', sessoes: 0, limite: 4, cargaTexto: 'sem leitura da Carga', estadoRede: 'nao-alcanca' };
const ESCOLHA = { sugerida: 'vps-dev', rede: { rede: 'internet' }, maquinas: [VPS, MAC, MACBOOK] };

test('as linhas de cada Máquina, como no quadro: as sessões, a Carga da sugerida ou o porquê das outras, e a rede', () => {
  assert.deepEqual(linhasDaMaquina(VPS, ESCOLHA), {
    sessoes: { texto: 'Sessões: 1 de 4', alerta: false }, estado: { texto: 'Carga normal', alerta: false }, rede: { texto: 'pela internet', alcanca: true },
  });
  assert.deepEqual(linhasDaMaquina(MAC, ESCOLHA).estado, { texto: 'Não sugerida', alerta: false });
  assert.deepEqual(linhasDaMaquina({ ...VPS, sessoes: 7 }, ESCOLHA).sessoes, { texto: 'Sessões: 7 de 4, acima do limite', alerta: true });
  assert.deepEqual(linhasDaMaquina(MACBOOK, { ...ESCOLHA, rede: { rede: 'oab-vpn' } }), {
    sessoes: { texto: 'Sessões: 0 de 4', alerta: false }, estado: { texto: 'Sem oab-vpn agora', alerta: true }, rede: { texto: 'sem oab-vpn agora', alcanca: false },
  });
  assert.deepEqual(linhasDaMaquina({ ...VPS, estadoRede: 'nao-testada' }, { ...ESCOLHA, rede: { rede: 'oab-vpn' } }).rede, { texto: 'rede oab-vpn não testada', alcanca: false });
  assert.deepEqual(linhasDaMaquina({ ...VPS, estadoRede: 'alcanca' }, { ...ESCOLHA, rede: { rede: 'oab-vpn' } }).rede, { texto: 'alcança a rede: oab-vpn', alcanca: true });
});

test('a marcada de partida é a sugerida; sem sugestão, o Mac, senão a primeira', () => {
  assert.equal(marcadaDePartida(ESCOLHA), 'vps-dev');
  assert.equal(marcadaDePartida({ sugerida: null, maquinas: [VPS, MAC] }), 'mac');
  assert.equal(marcadaDePartida({ sugerida: null, maquinas: [VPS] }), 'vps-dev');
  assert.equal(marcadaDePartida({ sugerida: null, maquinas: [] }), null);
});

test('o botão diz onde a filha abre, com "mesmo assim" fora da sugerida; o porquê só aparece fora dela', () => {
  assert.equal(textoDoAbrir(VPS, ESCOLHA), 'Abrir na vps-dev');
  assert.equal(textoDoAbrir(MAC, ESCOLHA), 'Abrir no mac-m4 mesmo assim');
  assert.equal(textoDoAbrir(null, ESCOLHA), 'Abrir filha');
  assert.equal(avisoDaMarcada(VPS, ESCOLHA), null);
  assert.equal(avisoDaMarcada(MAC, ESCOLHA), 'O mac-m4 não é o sugerido. A sugerida é a vps-dev.');
  assert.equal(avisoDaMarcada(MACBOOK, ESCOLHA), 'A macbook não foi sugerida: sem oab-vpn agora. A filha talvez não abra lá. A sugerida é a vps-dev.');
  assert.equal(avisoDaMarcada(MACBOOK, { ...ESCOLHA, sugerida: null }), 'A macbook não foi sugerida: sem oab-vpn agora. A filha talvez não abra lá. Nenhuma Máquina foi sugerida.');
});

test('o alto do cartão diz há quanto a principal espera; o modo diz onde a filha trabalha', () => {
  assert.equal(cabecaDoCartao({ desde: 0 }, 2 * 60_000), 'A principal quer abrir uma filha, esperando há 2\u00a0min', 'o espaço fixo do quandoFoi');
  assert.equal(cabecaDoCartao({ desde: 0 }, 10_000), 'A principal quer abrir uma filha, esperando desde agora');
  assert.equal(textoDoModo('investigacao'), 'Investigação, só lê no clone');
  assert.equal(textoDoModo('livre'), 'Livre, num worktree próprio');
});

test('a linha que a conversa da principal guarda: a filha aberta ou a recusa com o motivo', () => {
  assert.deepEqual(linhaDaFilhaNaConversa({ recusa: false, maquina: 'vps-dev', titulo: 'Sonda' }), [
    { texto: 'Filha aberta na ' }, { texto: 'vps-dev', forte: true }, { texto: ' por você: ' }, { texto: 'Sonda', forte: true },
  ]);
  assert.deepEqual(linhaDaFilhaNaConversa({ recusa: false, maquina: 'mac-m4', titulo: 'Sonda', noMac: true })[0], { texto: 'Filha aberta no ' });
  assert.deepEqual(linhaDaFilhaNaConversa({ recusa: true, motivo: 'Faça aí mesmo.' }), [{ texto: 'Recusada por você: “Faça aí mesmo.”' }]);
});
