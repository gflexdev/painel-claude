import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { esquecerPreferenciasAntigas } from '../public/prefs.js';

// ADR 0005: um Clawd só, o de estrelas, em toda Tela. Os cinco estilos e o seletor saíram (#44).
const PUBLIC = new URL('../public/', import.meta.url);
const ler = (nome) => readFileSync(new URL(nome, PUBLIC), 'utf8');
const modulos = readdirSync(PUBLIC).filter((nome) => nome.endsWith('.js'));
const SAIRAM = ['agents.js', 'bot.js', 'clawd.js', 'style-picker.js', 'agents.css', 'clawd.css'];

test('nenhuma Tela oferece escolha de estilo do Clawd', () => {
  const html = ler('index.html');
  assert.doesNotMatch(html, /style-picker|style-button|picker-options/);
  assert.doesNotMatch(html, /[Ee]stilo do agente/);
  SAIRAM.forEach((nome) => assert.ok(!existsSync(new URL(nome, PUBLIC)), `${nome} ainda existe`));
  modulos.forEach((nome) => {
    const fonte = ler(nome);
    SAIRAM.forEach((velho) => assert.doesNotMatch(fonte, new RegExp(`from '\\./${velho.replace('.', '\\.')}'`), `${nome} importa ${velho}`));
  });
  SAIRAM.filter((nome) => nome.endsWith('.css')).forEach((css) => assert.doesNotMatch(html, new RegExp(`href="${css}"`)));
});

test('Quadros, Agora, detalhe e Mapa desenham a Sessão com o Clawd de estrelas', () => {
  ['tiles.js', 'agora-view.js', 'lista-compacta-view.js', 'detail.js', 'orbit-view.js'].forEach((nome) => {
    assert.match(ler(nome), /from '\.\/clawd-estrelas\.js'/, `${nome} não usa o Clawd de estrelas`);
    assert.match(ler(nome), /from '\.\/aparencia\.js'/, `${nome} não pega a cor do módulo de aparência`);
  });
});

/** localStorage de mentira: guarda num Map e conta o que foi apagado. */
function guardado(inicial) {
  const dados = new Map(Object.entries(inicial));
  return {
    dados,
    getItem: (chave) => (dados.has(chave) ? dados.get(chave) : null),
    setItem: (chave, valor) => dados.set(chave, String(valor)),
    removeItem: (chave) => dados.delete(chave),
  };
}

test('um aparelho com estilo antigo guardado esquece o estilo e guarda o resto', () => {
  const storage = guardado({ 'painel-claude-agente': 'robo', 'painel-claude-modo': '"mapa"', 'painel-claude-token': 'x' });
  esquecerPreferenciasAntigas(storage);
  assert.equal(storage.getItem('painel-claude-agente'), null);
  assert.equal(storage.getItem('painel-claude-modo'), '"mapa"');
  assert.equal(storage.getItem('painel-claude-token'), 'x');
});

test('sem armazenamento (aba privada, bloqueio) esquecer não dá erro', () => {
  const bloqueado = { removeItem: () => { throw new Error('SecurityError'); } };
  assert.doesNotThrow(() => esquecerPreferenciasAntigas(bloqueado));
  assert.doesNotThrow(() => esquecerPreferenciasAntigas(undefined));
});
