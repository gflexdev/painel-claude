import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// #204: Vigiar, Interromper e Mensagem com o ícone dos quadros Web-Sessao. O código troca só o rótulo, nunca o
// textContent do botão inteiro, que apagaria o ícone na primeira atualização (Vigiar ↔ Vigiada).
const ler = (nome) => readFileSync(new URL(`../public/${nome}`, import.meta.url), 'utf8');
const html = ler('index.html');
const botao = (id) => html.match(new RegExp(`<button id="${id}"[^>]*>([\\s\\S]*?)</button>`))?.[1] ?? '';

test('Vigiar, Interromper e Mensagem levam o ícone, fora do nome acessível', () => {
  ['act-watch', 'act-interrupt', 'act-message'].forEach((id) => {
    assert.match(botao(id), /^<svg [^>]*aria-hidden="true"/, `${id} sem o ícone na frente`);
  });
});

test('o Vigiar troca só o rótulo: o ícone fica depois de Vigiar ↔ Vigiada', () => {
  assert.match(botao('act-watch'), /<span class="act-rotulo">Vigiar<\/span>$/);
  const fonte = ler('session-actions.js');
  assert.doesNotMatch(fonte, /\bwatch\.(textContent|innerHTML|replaceChildren)\b/);
  assert.match(fonte, /rotuloDoVigiar\.textContent = /);
  assert.doesNotMatch(fonte, /\binterrupt\.(textContent|innerHTML|replaceChildren)\b/);
  // Interromper e Mensagem só aparecem e somem: ninguém reescreve o texto deles.
  ['act-interrupt', 'act-message'].forEach((id) => {
    ['session-actions.js', 'detail.js'].forEach((nome) => assert.doesNotMatch(ler(nome), new RegExp(`\\$\\('${id}'\\)\\.(textContent|innerHTML)`)));
  });
});
