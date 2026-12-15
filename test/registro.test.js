// test/registro.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRegistro, lerLog, textoDoErro, JANELA_DA_REPETICAO_MS } from '../src/registro.js';

const pasta = (t) => {
  const dir = join(mkdtempSync(join(tmpdir(), 'registro-')), 'log');
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
};
const linhasDe = (dir) => readdirSync(dir).sort().flatMap((n) => readFileSync(join(dir, n), 'utf8').trim().split('\n').map((l) => JSON.parse(l)));
/** Meio-dia local: o arquivo é do dia local, sem risco de virar o dia no fuso. */
const dia = (d) => new Date(`${d}T12:00:00`).getTime();

test('registro: uma linha JSON por acontecimento, com em, nivel, evento e só o contexto que veio', (t) => {
  const dir = pasta(t);
  let agora = dia('2026-12-13');
  const { registrar } = createRegistro({ dir, agora: () => agora });
  registrar({ evento: 'acao.transicao', raia: 'loja', acao: 'a1', sessao: 's1', maquina: 'vps-dev', msg: 'train: executando → confirmando', porque: 'o PR subiu' });
  agora += 1000;
  registrar({ nivel: 'erro', evento: 'leitura.falhou', maquina: 'vps-dev', ms: 8012, msg: 'os rascunhos de loja não vieram de vps-dev',
    erro: Object.assign(new Error('Timeout, server vps-dev not responding.'), { stderr: 'Timeout, server vps-dev not responding.\n' }) });
  assert.deepEqual(readdirSync(dir), ['2026-12-13.jsonl']);
  assert.deepEqual(linhasDe(dir), [
    { em: new Date(dia('2026-12-13')).toISOString(), nivel: 'info', evento: 'acao.transicao', msg: 'train: executando → confirmando', raia: 'loja', acao: 'a1', sessao: 's1', maquina: 'vps-dev', porque: 'o PR subiu' },
    { em: new Date(dia('2026-12-13') + 1000).toISOString(), nivel: 'erro', evento: 'leitura.falhou', msg: 'os rascunhos de loja não vieram de vps-dev', maquina: 'vps-dev', ms: 8012, erro: 'Timeout, server vps-dev not responding.' },
  ]);
});

test('registro: a divergencia.investigada guarda a regra, a Origem e as duas saídas', (t) => {
  const dir = pasta(t);
  const { registrar } = createRegistro({ dir, agora: () => dia('2026-12-15') });
  registrar({ evento: 'divergencia.investigada', acao: 'a1', regra: 'sem_rascunho', origem: 'painel', recomendada: 'refazer', escolhida: 'resolver', msg: 'x', ruido: 'fora' });
  const [linha] = linhasDe(dir);
  assert.deepEqual([linha.regra, linha.origem, linha.recomendada, linha.escolhida, linha.ruido], ['sem_rascunho', 'painel', 'refazer', 'resolver', undefined]);
});

test('registro: o erro repetido vira uma linha com contagem, não uma por tique', (t) => {
  const dir = pasta(t);
  let agora = dia('2026-12-13');
  const registro = createRegistro({ dir, agora: () => agora });
  const falha = () => registro.registrar({ nivel: 'erro', evento: 'leitura.falhou', maquina: 'vps-dev', msg: 'carga vps-dev', erro: new Error('timed out'), ms: agora % 7 });
  for (let i = 0; i < 6; i += 1, agora += 60_000) falha();
  assert.equal(linhasDe(dir).length, 1, 'os 5 seguintes só contam');
  registro.registrar({ nivel: 'erro', evento: 'leitura.falhou', maquina: 'mac', msg: 'carga mac', erro: new Error('outro') });
  assert.equal(linhasDe(dir).length, 2, 'outra fonte no meio não solta a contagem');
  agora += JANELA_DA_REPETICAO_MS;
  falha();
  let linhas = linhasDe(dir);
  assert.equal(linhas.length, 3, 'passada a janela, a contagem sai');
  assert.equal(linhas[2].vezes, 6);
  assert.equal(linhas[2].msg, 'carga vps-dev');
  falha();
  registro.registrar({ nivel: 'erro', evento: 'leitura.falhou', maquina: 'vps-dev', msg: 'carga vps-dev', erro: new Error('connection refused') });
  linhas = linhasDe(dir);
  assert.deepEqual(linhas.slice(3).map((l) => [l.erro, l.vezes]), [['timed out', 1], ['connection refused', undefined]], 'erro diferente solta a contagem e entra');
  falha();
  falha();
  registro.fechar();
  assert.equal(linhasDe(dir).at(-1).vezes, 1, 'o fechar escreve o que faltava contar');
  falha();
  falha();
  registro.registrar({ evento: 'maquina.voltou', maquina: 'vps-dev', msg: 'vps-dev voltou a responder' });
  assert.deepEqual(linhasDe(dir).slice(-2).map((l) => [l.evento, l.vezes]), [['leitura.falhou', 2], ['maquina.voltou', undefined]], 'a volta solta a contagem antes dela');
  registro.registrar({ evento: 'acao.transicao', acao: 'a1', msg: 'igual' });
  registro.registrar({ evento: 'acao.transicao', acao: 'a1', msg: 'igual' });
  assert.equal(linhasDe(dir).filter((l) => l.evento === 'acao.transicao').length, 2, 'info nunca se junta');
});

test('registro: um arquivo por dia; o de mais de 14 dias sai ao abrir o dia novo', (t) => {
  const dir = pasta(t);
  mkdirSync(dir, { recursive: true });
  for (const nome of ['2026-11-29.jsonl', '2026-11-30.jsonl', 'notas.txt']) writeFileSync(join(dir, nome), '');
  let agora = dia('2026-12-12');
  const { registrar } = createRegistro({ dir, agora: () => agora });
  registrar({ evento: 'x', msg: 'ontem' });
  assert.deepEqual(readdirSync(dir).sort(), ['2026-11-29.jsonl', '2026-11-30.jsonl', '2026-12-12.jsonl', 'notas.txt']);
  agora = dia('2026-12-13');
  registrar({ evento: 'x', msg: 'hoje' });
  assert.deepEqual(readdirSync(dir).sort(), ['2026-11-30.jsonl', '2026-12-12.jsonl', '2026-12-13.jsonl', 'notas.txt'], 'fica hoje e os 13 dias antes');
});

test('registro: sem gravar, avisa e não lança', (t) => {
  const dir = pasta(t);
  mkdirSync(join(dir, '..'), { recursive: true });
  writeFileSync(dir, 'um arquivo no lugar da pasta');
  const falhas = [];
  createRegistro({ dir, falhou: (e) => falhas.push(e.code) }).registrar({ evento: 'x', msg: 'y' });
  assert.equal(falhas.length, 1);
});

test('lerLog: filtra por período, raia, ação, evento e nível', (t) => {
  const dir = pasta(t);
  let agora = dia('2026-12-11');
  const { registrar, lerLog: ler } = createRegistro({ dir, agora: () => agora });
  registrar({ evento: 'acao.transicao', raia: 'loja', acao: 'a1', msg: 'registrada' });
  agora = dia('2026-12-12');
  registrar({ nivel: 'erro', evento: 'leitura.falhou', raia: 'loja', maquina: 'vps-dev', msg: 'rascunhos' });
  registrar({ evento: 'acao.transicao', raia: 'blog', acao: 'b1', msg: 'registrada' });
  agora = dia('2026-12-13');
  registrar({ nivel: 'aviso', evento: 'acao.transicao', raia: 'loja', acao: 'a1', msg: 'divergencia' });
  writeFileSync(join(dir, '2026-12-13.jsonl'), '{"cortado', { flag: 'a' });
  const msgs = (filtros) => ler(filtros).map((l) => l.msg);
  assert.deepEqual(msgs(), ['registrada', 'rascunhos', 'registrada', 'divergencia'], 'tudo, na ordem; a linha cortada fica de fora');
  assert.deepEqual(msgs({ acao: 'a1' }), ['registrada', 'divergencia']);
  assert.deepEqual(msgs({ raia: 'loja', evento: 'acao.transicao' }), ['registrada', 'divergencia']);
  assert.deepEqual(msgs({ nivel: 'erro' }), ['rascunhos']);
  assert.deepEqual(msgs({ desde: new Date(dia('2026-12-12')), ate: new Date(dia('2026-12-12')).toISOString() }), ['rascunhos', 'registrada'], 'desde e até inclusivos, Date ou ISO');
  assert.deepEqual(msgs({ desde: dia('2026-12-12') + 1 }), ['divergencia'], 'ou ms');
  assert.deepEqual(lerLog({ dir: join(dir, 'nao-existe') }), [], 'sem pasta, nada');
});

test('textoDoErro: o stderr do runner, com o "demorou demais" na frente quando não está nele', () => {
  assert.equal(textoDoErro(Object.assign(new Error('dois tres'), { stderr: 'um\ndois\ntres\n' })), 'um\ndois\ntres');
  assert.equal(textoDoErro(Object.assign(new Error('demorou demais para responder'), { stderr: 'Timeout, server x not responding.' })),
    'demorou demais para responder: Timeout, server x not responding.');
  assert.equal(textoDoErro(new Error('só a mensagem')), 'só a mensagem');
  assert.equal(textoDoErro('texto'), 'texto');
  assert.equal(textoDoErro(undefined), undefined);
  assert.equal(textoDoErro(new Error('x'.repeat(5000))).length, 1001, 'o fim de um erro enorme');
});
