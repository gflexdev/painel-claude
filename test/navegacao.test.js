import { test } from 'node:test';
import assert from 'node:assert/strict';
import { VISOES, menuNoTrilho, ondeFicaAGota, rodapeDoMenu, telaDaVisao, visaoGuardada, visaoPelaTecla } from '../public/navegacao.js';

test('o menu lista Quadros, Agora, Mapa e Famílias, nessa ordem', () => {
  assert.deepEqual(VISOES.map((v) => v.nome), ['Quadros', 'Agora', 'Mapa', 'Famílias']);
});

test('cada visão abre a tela dela; valor estranho cai em Quadros', () => {
  assert.equal(telaDaVisao('quadros'), 'quadros');
  assert.equal(telaDaVisao('mapa'), 'mapa');
  assert.equal(telaDaVisao('agora'), 'agora');
  assert.equal(telaDaVisao('familias'), 'familias');
  assert.equal(telaDaVisao('outra'), 'quadros');
});

test('a visão guardada no aparelho: quem tinha a Grade cai na Agora; valor estranho cai em Quadros', () => {
  assert.equal(visaoGuardada('grade'), 'agora');
  assert.equal(telaDaVisao(visaoGuardada('grade')), 'agora');
  assert.equal(visaoGuardada('mapa'), 'mapa');
  assert.equal(visaoGuardada('familias'), 'familias');
  assert.equal(visaoGuardada('qualquer'), 'quadros');
  assert.equal(visaoGuardada(null), 'quadros');
  assert.equal(visaoGuardada(42), 'quadros');
});

test('teclado no menu: setas andam e dão a volta, Home e End vão às pontas, outra tecla não faz nada', () => {
  assert.equal(visaoPelaTecla('quadros', 'ArrowDown'), 'agora');
  assert.equal(visaoPelaTecla('familias', 'ArrowDown'), 'quadros');
  assert.equal(visaoPelaTecla('quadros', 'ArrowUp'), 'familias');
  assert.equal(visaoPelaTecla('mapa', 'ArrowUp'), 'agora');
  // Menu deitado (tela estreita): as setas de lado também andam.
  assert.equal(visaoPelaTecla('agora', 'ArrowRight'), 'mapa');
  assert.equal(visaoPelaTecla('agora', 'ArrowLeft'), 'quadros');
  assert.equal(visaoPelaTecla('mapa', 'Home'), 'quadros');
  assert.equal(visaoPelaTecla('agora', 'End'), 'familias');
  assert.equal(visaoPelaTecla('agora', 'a'), null);
  assert.equal(visaoPelaTecla('agora', 'Enter'), null);
});

test('a gota escorre até o item sob o ponteiro ou em foco e volta à visão aberta quando ele sai', () => {
  assert.equal(ondeFicaAGota({ atual: 'quadros' }), 'quadros');
  assert.equal(ondeFicaAGota({ atual: 'quadros', apontada: 'mapa' }), 'mapa');
  assert.equal(ondeFicaAGota({ atual: 'quadros', focada: 'agora' }), 'agora');
  // O ponteiro manda mais que o foco: quem mexe o mouse olha para onde ele está.
  assert.equal(ondeFicaAGota({ atual: 'quadros', apontada: 'mapa', focada: 'agora' }), 'mapa');
});

test('rodapé do menu: a conexão com o Mac e a hora', () => {
  const agora = new Date(2026, 11, 4, 14, 32, 50).getTime();
  const lido = (conexao, quando = agora) => {
    const rodape = rodapeDoMenu({ conexao, agora: quando });
    return `${rodape.conexao}, ${rodape.hora}`;
  };
  assert.equal(lido('online'), 'Mac conectado, 14:32');
  assert.equal(lido('offline'), 'Mac sem resposta, 14:32');
  assert.equal(lido('connecting'), 'Conectando ao Mac, 14:32');
  assert.equal(lido('access'), 'Entrada no Access venceu, 14:32');
  assert.equal(lido('token'), 'Token recusado, 14:32');
  assert.equal(lido('sem-token'), 'Falta o token, 14:32');
  assert.equal(lido('online', new Date(2026, 0, 2, 7, 5).getTime()), 'Mac conectado, 07:05');
});

test('com movimento reduzido a gota não escorre: fica parada na visão aberta', () => {
  assert.equal(ondeFicaAGota({ atual: 'mapa', apontada: 'agora', focada: 'familias', movimentoReduzido: true }), 'mapa');
});

test('menuNoTrilho: janela estreita, Mapa ou detalhe aberto põem o menu no trilho; no celular nunca', () => {
  const base = { celular: false, estreita: false, visao: 'quadros', detalheAberto: false };
  assert.equal(menuNoTrilho(base), false);
  assert.equal(menuNoTrilho({ ...base, estreita: true }), true);
  assert.equal(menuNoTrilho({ ...base, visao: 'mapa' }), true);
  assert.equal(menuNoTrilho({ ...base, detalheAberto: true }), true);
  assert.equal(menuNoTrilho({ ...base, celular: true, estreita: true, visao: 'mapa', detalheAberto: true }), false);
});
