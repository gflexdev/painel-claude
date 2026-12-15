import { test } from 'node:test';
import assert from 'node:assert/strict';
import { VISOES, menuGuardado, menuNoTrilho, rodapeDoMenu, telaDaVisao, visaoGuardada, visaoPelaTecla, voltarPara } from '../public/navegacao.js';

test('o menu lista Quadros, Agora, Mapa, Famílias, Projetos, Mesa, Finanças e Auditoria, nessa ordem', () => {
  assert.deepEqual(VISOES.map((v) => v.nome), ['Quadros', 'Agora', 'Mapa', 'Famílias', 'Projetos', 'Mesa', 'Finanças', 'Auditoria']);
  assert.equal(VISOES.find((v) => v.id === 'auditoria').secao, 'Sistema');
  assert.equal(VISOES.find((v) => v.id === 'financas').secao, 'Pessoal');
});

test('cada visão abre a tela dela; valor estranho cai em Quadros', () => {
  assert.equal(telaDaVisao('quadros'), 'quadros');
  assert.equal(telaDaVisao('mapa'), 'mapa');
  assert.equal(telaDaVisao('agora'), 'agora');
  assert.equal(telaDaVisao('familias'), 'familias');
  assert.equal(telaDaVisao('projetos'), 'projetos');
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
  assert.equal(visaoPelaTecla('familias', 'ArrowDown'), 'projetos');
  assert.equal(visaoPelaTecla('projetos', 'ArrowDown'), 'mesa');
  assert.equal(visaoPelaTecla('mesa', 'ArrowDown'), 'financas');
  assert.equal(visaoPelaTecla('financas', 'ArrowDown'), 'auditoria');
  assert.equal(visaoPelaTecla('auditoria', 'ArrowDown'), 'quadros');
  assert.equal(visaoPelaTecla('quadros', 'ArrowUp'), 'auditoria');
  assert.equal(visaoPelaTecla('mapa', 'ArrowUp'), 'agora');
  // Menu deitado (tela estreita): as setas de lado também andam.
  assert.equal(visaoPelaTecla('agora', 'ArrowRight'), 'mapa');
  assert.equal(visaoPelaTecla('agora', 'ArrowLeft'), 'quadros');
  assert.equal(visaoPelaTecla('mapa', 'Home'), 'quadros');
  assert.equal(visaoPelaTecla('agora', 'End'), 'auditoria');
  assert.equal(visaoPelaTecla('agora', 'a'), null);
  assert.equal(visaoPelaTecla('agora', 'Enter'), null);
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

test('menuNoTrilho: o menu vira trilho só quando o dono o fecha; no celular nunca', () => {
  assert.equal(menuNoTrilho({ celular: false, menu: 'aberto' }), false);
  assert.equal(menuNoTrilho({ celular: false, menu: 'fechado' }), true);
  assert.equal(menuNoTrilho({ celular: true, menu: 'fechado' }), false);
});

test('menuGuardado: aberto ou fechado como o dono deixou; valor estranho abre o menu', () => {
  assert.equal(menuGuardado('fechado'), 'fechado');
  assert.equal(menuGuardado('aberto'), 'aberto');
  assert.equal(menuGuardado(undefined), 'aberto');
  assert.equal(menuGuardado('trilho'), 'aberto');
});

test('voltarPara: os três voltar do Detalhe dizem para qual visão voltam, com o artigo; sem visão, a Agora (#202)', () => {
  assert.equal(voltarPara('quadros'), 'Voltar para os Quadros');
  assert.equal(voltarPara('agora'), 'Voltar para a Agora');
  assert.equal(voltarPara('familias'), 'Voltar para as Famílias');
  assert.equal(voltarPara('financas'), 'Voltar para Finanças');
  assert.equal(voltarPara('?'), 'Voltar para a Agora');
  // Toda visão do menu tem o nome com o artigo.
  VISOES.forEach((v) => assert.match(voltarPara(v.id), new RegExp(`${v.nome}$`)));
});
