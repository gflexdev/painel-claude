// test/conversa-de-fora.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { conversaDoTexto, conversaDoTranscript } from '../src/conversa-de-fora.js';

const linha = (entrada) => `${JSON.stringify(entrada)}\n`;
const pedido = (texto) => linha({ type: 'user', message: { role: 'user', content: texto } });
const resposta = (texto) => linha({ type: 'assistant', message: { content: [{ type: 'text', text: texto }] } });
const usou = (id, name, input) => linha({ type: 'assistant', message: { content: [{ type: 'tool_use', id, name, input }] } });
const voltou = (id, content, extra = {}) => linha({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content, ...extra }] }, toolUseResult: {} });

const EXEMPLO = [
  pedido('Rode os testes'),
  usou('t1', 'Bash', { command: 'cat .env' }),
  voltou('t1', 'PORT=3000\nDB_PASSWORD=s3nh4'),
  usou('t2', 'Edit', { file_path: '/p/a.js', old_string: 'velho', new_string: 'novo' }),
  voltou('t2', 'The file /p/a.js has been updated.'),
  linha({ type: 'assistant', isSidechain: true, message: { content: [{ type: 'text', text: 'do subagente' }] } }),
  resposta('Pronto, a chave era sk-ant-api03-abc.'),
].join('');

function pasta() {
  const raiz = mkdtempSync(join(tmpdir(), 'conversa-de-fora-'));
  return { raiz, arquivo: join(raiz, 'sessao.jsonl') };
}

test('o transcript vira a conversa do motor: pedidos, respostas e Passos com resultado, segredo mascarado', async () => {
  const { raiz, arquivo } = pasta();
  writeFileSync(arquivo, EXEMPLO);
  const { itens, cortada } = await conversaDoTranscript(arquivo, { raiz });
  assert.equal(cortada, false);
  assert.deepEqual(itens.map((item) => item.tipo), ['voce', 'ferramenta', 'ferramenta', 'claude']);
  assert.deepEqual(itens[1].resultado, { tipo: 'saida', comando: 'cat .env', linhas: ['PORT=3000', 'DB_PASSWORD=••••'], antes: 0 });
  assert.deepEqual(itens[2].resultado, { tipo: 'diff', linhas: ['- velho', '+ novo'], mais: 0 });
  assert.equal(itens[3].texto, 'Pronto, a chave era ••••.');
});

test('transcript maior que o limite: lê o fim e diz que o começo ficou de fora', async () => {
  const { raiz, arquivo } = pasta();
  writeFileSync(arquivo, `${pedido('x'.repeat(500))}${EXEMPLO}`);
  const { itens, cortada } = await conversaDoTranscript(arquivo, { raiz, limite: Buffer.byteLength(EXEMPLO) + 10 });
  assert.equal(cortada, true);
  assert.equal(itens[0].texto, 'Rode os testes');
});

test('a compactação também deixa o começo de fora', () => {
  const texto = `${pedido('antes')}${linha({ type: 'system', subtype: 'compact_boundary' })}${pedido('depois')}`;
  assert.deepEqual(conversaDoTexto(texto), { itens: [{ tipo: 'voce', texto: 'depois', em: null }], cortada: true });
});

test('a segunda leitura lê só o que o arquivo ganhou, e liga o resultado ao Passo da leitura anterior', async () => {
  const { raiz, arquivo } = pasta();
  writeFileSync(arquivo, `${pedido('Leia a.js')}${usou('t9', 'Read', { file_path: '/p/a.js' })}`);
  const primeira = await conversaDoTranscript(arquivo, { raiz });
  assert.equal(primeira.itens.at(-1).resultado, undefined);
  // O começo muda sem mudar de tamanho: se a segunda leitura relesse o arquivo inteiro, o pedido viraria "Leia b.js".
  writeFileSync(arquivo, readFileSync(arquivo, 'utf8').replace('Leia a.js', 'Leia b.js'));
  appendFileSync(arquivo, `${voltou('t9', '     1\tum\n     2\tdois')}${resposta('Li.')}`);
  const segunda = await conversaDoTranscript(arquivo, { raiz });
  assert.deepEqual(segunda.itens.map((item) => item.texto ?? item.resultado?.texto), ['Leia a.js', 'leu 2 linhas', 'Li.']);
});

test('a linha que ainda está sendo escrita espera a próxima leitura', async () => {
  const { raiz, arquivo } = pasta();
  const inteira = resposta('Uma resposta longa');
  writeFileSync(arquivo, `${pedido('oi')}${inteira.slice(0, 20)}`);
  assert.deepEqual((await conversaDoTranscript(arquivo, { raiz })).itens.map((item) => item.tipo), ['voce']);
  appendFileSync(arquivo, inteira.slice(20));
  assert.deepEqual((await conversaDoTranscript(arquivo, { raiz })).itens.map((item) => item.texto), ['oi', 'Uma resposta longa']);
});

test('fora da pasta de transcripts do Claude Code não lê', async () => {
  const { arquivo } = pasta();
  writeFileSync(arquivo, EXEMPLO);
  assert.equal(await conversaDoTranscript(arquivo), null);
});

test('o fim do transcript de outra máquina: a primeira linha cortada diz que o começo ficou de fora', () => {
  const inteiro = conversaDoTexto(EXEMPLO);
  assert.equal(inteiro.cortada, false);
  assert.equal(inteiro.itens.length, 4);
  const cortado = conversaDoTexto(`ssage":{"content":"pedaço"}}\n${EXEMPLO}`);
  assert.equal(cortado.cortada, true);
  assert.deepEqual(cortado.itens, inteiro.itens);
});

test('outra máquina com título: as linhas de título vêm na frente, e o corte do fim ainda conta', () => {
  const titulo = linha({ type: 'custom-title', customTitle: 'Deploy' });
  const { cortada, itens } = conversaDoTexto(`${titulo}\nssage":{"content":"pedaço"}}\n${EXEMPLO}`);
  assert.equal(cortada, true);
  assert.equal(itens.length, 4);
  assert.equal(conversaDoTexto(`${titulo}\n${EXEMPLO}`).cortada, false);
  assert.equal(conversaDoTexto(`${EXEMPLO}{"type":"assist`).cortada, false, 'a última linha ainda sendo escrita não é corte');
});

test('o arquivo cresceu mais que o limite desde a última leitura: recomeça do fim, e o começo fica de fora', async () => {
  const { raiz, arquivo } = pasta();
  writeFileSync(arquivo, pedido('primeiro'));
  const limite = Buffer.byteLength(EXEMPLO) + 10;
  assert.equal((await conversaDoTranscript(arquivo, { raiz, limite })).cortada, false);
  appendFileSync(arquivo, `${pedido('x'.repeat(500))}${EXEMPLO}`);
  const depois = await conversaDoTranscript(arquivo, { raiz, limite });
  assert.equal(depois.cortada, true);
  assert.deepEqual(depois.itens.map((item) => item.tipo), ['voce', 'ferramenta', 'ferramenta', 'claude']);
  assert.equal(depois.itens[0].texto, 'Rode os testes');
});

test('cada item leva a hora da linha do transcript (o detalhe mostra a hora embaixo)', () => {
  const em = '2026-12-15T14:02:00.000Z';
  const texto = linha({ type: 'user', timestamp: em, message: { role: 'user', content: 'Oi' } })
    + linha({ type: 'assistant', timestamp: em, message: { content: [{ type: 'text', text: 'Olá' }] } });
  const { itens } = conversaDoTexto(texto);
  assert.deepEqual(itens.map((item) => item.em), [Date.parse(em), Date.parse(em)]);
});
