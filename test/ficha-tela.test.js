// test/ficha-tela.test.js
// As funções puras da Ficha do cliente na tela (#234): o teto, a conta do Bloco aberto e o resumo do grupo na lista.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BLOCOS_DO_CLIENTE, contaDoBlocoAberto, fichaParaVer, opcoesDaRede, resumoDaFichaNoGrupo, rotuloDoTeto, tetoComRascunhos,
} from '../public/blocos.js';

const ficha = fichaParaVer([
  { chave: 'quem-e', texto: 'q'.repeat(1940), nada: false },
  { chave: 'bancos', texto: '', nada: false, bancos: ['oab-mysql-hml'] }, // 13
  { chave: 'mais-1', titulo: 'Janela', texto: 'x'.repeat(293), nada: false }, // 6 + 293
], BLOCOS_DO_CLIENTE);

test('rotuloDoTeto: "N de 3.000 caracteres", a barra na proporção e passou quando o número passa do teto', () => {
  assert.deepEqual(rotuloDoTeto(2252), { numero: '2.252', resto: ' de 3.000 caracteres', largura: '75%', passou: false });
  assert.deepEqual(rotuloDoTeto(0), { numero: '0', resto: ' de 3.000 caracteres', largura: '0%', passou: false });
  assert.deepEqual(rotuloDoTeto(3000), { numero: '3.000', resto: ' de 3.000 caracteres', largura: '100%', passou: false });
  assert.deepEqual(rotuloDoTeto(3140), { numero: '3.140', resto: ' de 3.000 caracteres', largura: '100%', passou: true });
});

test('contaDoBlocoAberto: o Bloco aberto conta o rascunho no lugar do gravado e diz quanto cabe, ou quanto passa', () => {
  assert.equal(ficha.caracteres, 2252);
  // Pessoas, ainda vazio: 312 caracteres no rascunho, sobram 3.000 − 2.252 − 312.
  assert.deepEqual(contaDoBlocoAberto(ficha, 'pessoas', { texto: ` ${'p'.repeat(312)}\n` }), {
    passa: 0, texto: 'Este Bloco: 312 caracteres · cabem mais 436 na Ficha',
  });
  // Quem é já gravado: o rascunho troca os 1.940 dele.
  assert.deepEqual(contaDoBlocoAberto(ficha, 'quem-e', { texto: 'q'.repeat(2828) }), {
    passa: 140, texto: 'Passa do teto em 140 caracteres.',
  });
  // O Bloco a mais conta o título; o novo não tem gravado; os Bancos contam os nomes.
  assert.equal(contaDoBlocoAberto(ficha, 'novo', { titulo: 'Contratos', texto: 'Mensal.' }).texto, 'Este Bloco: 16 caracteres · cabem mais 732 na Ficha');
  assert.equal(contaDoBlocoAberto(ficha, 'bancos', { texto: 'Só db query.', bancos: ['oab-mysql-hml', 'oab-mysql-prod'] }).texto, 'Este Bloco: 39 caracteres · cabem mais 722 na Ficha');
  // "Nada específico" não guarda texto: o Bloco fica com 0.
  assert.equal(contaDoBlocoAberto(ficha, 'quem-e', { texto: 'q'.repeat(2828), nada: true }).texto, 'Este Bloco: 0 caracteres · cabem mais 2.688 na Ficha');
});

test('tetoComRascunhos: o número do alto soma o que está aberto, no lugar do gravado', () => {
  assert.equal(tetoComRascunhos(ficha, new Map()), 2252);
  assert.equal(tetoComRascunhos(ficha, new Map([['quem-e', { texto: 'curto' }], ['novo', { titulo: 'A', texto: 'bc' }]])), 2252 - 1940 + 5 + 3);
});

test('resumoDaFichaNoGrupo: quantos dos cinco Blocos fixos foram pensados, ou "Ficha ainda vazia"', () => {
  assert.equal(resumoDaFichaNoGrupo(0), 'Ficha ainda vazia');
  assert.equal(resumoDaFichaNoGrupo(2), 'Ficha com 2 de 5 Blocos');
  assert.equal(resumoDaFichaNoGrupo(5), 'Ficha com 5 de 5 Blocos');
});

test('Bloco Rede e acesso: as redes dos Ajustes e internet; a gravada que saiu dos Ajustes continua na lista', () => {
  assert.deepEqual(opcoesDaRede(['oab-vpn', 'onebeat-vpn'], 'oab-vpn'), [
    { valor: 'oab-vpn', texto: 'oab-vpn', marcada: true },
    { valor: 'onebeat-vpn', texto: 'onebeat-vpn', marcada: false },
    { valor: 'internet', texto: 'internet', marcada: false },
  ]);
  assert.deepEqual(opcoesDaRede([], null), [{ valor: 'internet', texto: 'internet', marcada: true }]);
  assert.deepEqual(opcoesDaRede(['oab-vpn'], 'vpn-velha').map((o) => [o.texto, o.marcada]), [
    ['oab-vpn', false], ['vpn-velha (fora dos Ajustes)', true], ['internet', false],
  ]);
  const comRede = fichaParaVer([{ chave: 'rede', texto: '', nada: false, rede: 'oab-vpn' }], BLOCOS_DO_CLIENTE);
  assert.deepEqual([comRede.blocos[2].estado, comRede.caracteres], ['escrito', 7]);
  assert.equal(contaDoBlocoAberto(comRede, 'rede', { texto: 'VPN', rede: 'onebeat-vpn' }).texto, 'Este Bloco: 14 caracteres · cabem mais 2.986 na Ficha');
});
