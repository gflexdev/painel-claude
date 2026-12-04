// O widget do Mac é SwiftUI e não roda no node; aqui só se confere que ele fala a mesma língua do painel web:
// as seis cores e a ordem de urgência de public/aparencia.js. A regra da Situação é testada em Swift
// (widget-mac/testar.sh).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ORDEM_DE_URGENCIA, SITUACOES } from '../public/aparencia.js';

const fonte = readFileSync(new URL('../widget-mac/Shared/Aparencia.swift', import.meta.url), 'utf8');
const hex = (n) => `#${n.toUpperCase()}`;

/** As linhas `.esperando: Cores(cor: 0xFF6B7A, corpo: 0xFF6B7A, texto: 0xFF8A96),` da tabela em Swift. */
function coresDoWidget() {
  const linhas = [...fonte.matchAll(/\.(\w+): Cores\(cor: 0x([0-9A-Fa-f]{6}), corpo: 0x([0-9A-Fa-f]{6}), texto: 0x([0-9A-Fa-f]{6})\)/g)];
  return Object.fromEntries(linhas.map(([, sit, cor, corpo, texto]) => [sit, { cor: hex(cor), corCorpo: hex(corpo), corTexto: hex(texto) }]));
}

test('o widget usa as mesmas seis cores do painel web (anel, corpo do Clawd e letra pequena)', () => {
  const web = Object.fromEntries(Object.entries(SITUACOES).map(([sit, { cor, corCorpo, corTexto }]) => [sit, { cor, corCorpo, corTexto }]));
  assert.deepEqual(coresDoWidget(), web);
});

test('o widget ordena pela mesma urgência do painel web', () => {
  const casos = fonte.match(/enum Situacao[^{]*\{\s*case ([\w, ]+)/);
  assert.ok(casos, 'enum Situacao não encontrado em Aparencia.swift');
  assert.deepEqual(casos[1].split(',').map((s) => s.trim()), [...ORDEM_DE_URGENCIA]);
});
