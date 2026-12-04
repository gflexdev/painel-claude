// O display é C++ e não roda no node; aqui só se confere que ele fala a mesma língua do painel web: as seis
// cores, a pose, o anel e a ordem de urgência de public/aparencia.js. A regra da Situação é testada no Unity
// (firmware/test/test_aparencia, pio test -e test).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ORDEM_DE_URGENCIA, SITUACOES } from '../public/aparencia.js';

const fonte = readFileSync(new URL('../firmware/src/app/situacao.h', import.meta.url), 'utf8');
const hex = (n) => `#${n.toUpperCase()}`;
const minuscula = (nome) => nome.toLowerCase();

/** As linhas `{"esperando", "esperando você", 0xFF6B7A, 0xFF6B7A, 0xFF8A96, Pose::Acena, Anel::Halo},` de kAparencias. */
function tabelaDoDisplay() {
  const linhas = [
    ...fonte.matchAll(/\{"(\w+)", "([^"]+)", 0x([0-9A-Fa-f]{6}), 0x([0-9A-Fa-f]{6}), 0x([0-9A-Fa-f]{6}), Pose::(\w+), Anel::(\w+)\}/g),
  ];
  return linhas.map(([, sit, nome, cor, corpo, texto, pose, anel]) => ({
    sit, nome, cor: hex(cor), corCorpo: hex(corpo), corTexto: hex(texto), pose: minuscula(pose), anel: minuscula(anel),
  }));
}

test('o display usa as mesmas cores, poses e anéis do painel web', () => {
  const display = Object.fromEntries(tabelaDoDisplay().map(({ sit, ...resto }) => [sit, resto]));
  const web = Object.fromEntries(
    Object.entries(SITUACOES).map(([sit, { nome, cor, corCorpo, corTexto, pose, anel }]) => [
      sit, { nome, cor, corCorpo, corTexto, pose, anel },
    ]),
  );
  assert.deepEqual(display, web);
});

test('o display ordena pela mesma urgência do painel web', () => {
  assert.deepEqual(tabelaDoDisplay().map(({ sit }) => sit), [...ORDEM_DE_URGENCIA]);
  const casos = fonte.match(/enum class Situacao[^{]*\{([\w, ]+)\}/);
  assert.ok(casos, 'enum class Situacao não encontrado em situacao.h');
  assert.deepEqual(casos[1].split(',').map((s) => minuscula(s.trim())), [...ORDEM_DE_URGENCIA]);
});
