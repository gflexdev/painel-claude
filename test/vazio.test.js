import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { estadoDoPalco, midiaDoPalco, textoDoPalco } from '../public/vazio.js';

const AGORA = 1_000_000;
const base = { pedindoToken: false, accessLogin: false, jaConectou: true, semConexaoDesde: null, agora: AGORA, sessoes: 2 };

test('palco: antes do primeiro snapshot é a abertura', () => {
  assert.equal(estadoDoPalco({ ...base, jaConectou: false, sessoes: 0 }), 'abertura');
});

test('palco: conectado e sem sessão à vista é o vazio; com sessão, as visões', () => {
  assert.equal(estadoDoPalco({ ...base, sessoes: 0 }), 'vazio');
  assert.equal(estadoDoPalco(base), null);
});

test('palco: a conexão caiu há pouco (o painel tenta de novo em 1 s) e nada muda; passou da folga, o Clawd cinza dorme', () => {
  assert.equal(estadoDoPalco({ ...base, semConexaoDesde: AGORA - 2000 }), null);
  assert.equal(estadoDoPalco({ ...base, sessoes: 0, semConexaoDesde: AGORA - 2000 }), 'vazio');
  assert.equal(estadoDoPalco({ ...base, semConexaoDesde: AGORA - 5000 }), 'sem-conexao');
  assert.equal(estadoDoPalco({ ...base, sessoes: 0, semConexaoDesde: AGORA - 60_000 }), 'sem-conexao');
});

test('palco: a abertura que não consegue falar com o Mac vira sem conexão depois da mesma folga', () => {
  assert.equal(estadoDoPalco({ ...base, jaConectou: false, semConexaoDesde: AGORA - 1000 }), 'abertura');
  assert.equal(estadoDoPalco({ ...base, jaConectou: false, semConexaoDesde: AGORA - 5000 }), 'sem-conexao');
});

test('palco: pedindo o token ou a entrada no Access, o formulário e a faixa falam; o palco fica quieto', () => {
  assert.equal(estadoDoPalco({ ...base, pedindoToken: true, jaConectou: false }), null);
  assert.equal(estadoDoPalco({ ...base, accessLogin: true, semConexaoDesde: AGORA - 60_000 }), null);
});

test('mídia: vazio é o loop da parada, abertura o da rodando e sem conexão o Clawd cinza dormindo (encerrada)', () => {
  assert.deepEqual(midiaDoPalco('vazio', { movimentoReduzido: false }), {
    situacao: 'parada', video: '/pesados/loops/parada-loop.mp4', imagem: '/pesados/situacoes/parada.jpg',
  });
  assert.equal(midiaDoPalco('abertura', { movimentoReduzido: false }).video, '/pesados/loops/rodando-loop.mp4');
  assert.deepEqual(midiaDoPalco('sem-conexao', { movimentoReduzido: false }), {
    situacao: 'encerrada', video: '/pesados/loops/encerrada-loop.mp4', imagem: '/pesados/situacoes/encerrada.jpg',
  });
});

test('mídia: com movimento reduzido fica só a arte parada, sem vídeo', () => {
  assert.deepEqual(midiaDoPalco('vazio', { movimentoReduzido: true }), {
    situacao: 'parada', video: null, imagem: '/pesados/situacoes/parada.jpg',
  });
  assert.equal(midiaDoPalco('abertura', { movimentoReduzido: true }).video, null);
  assert.equal(midiaDoPalco('sem-conexao', { movimentoReduzido: true }).video, null);
});

test('texto do vazio: diz o que é, por que está vazio e como começar; sem Nova demanda no painel, só o Mac', () => {
  assert.deepEqual(textoDoPalco('vazio', { podeAbrir: true }), {
    titulo: 'Nenhuma sessão aberta.', texto: 'Abra o Claude Code no Mac ou comece uma por aqui.', acao: 'Nova demanda',
  });
  assert.deepEqual(textoDoPalco('vazio', { podeAbrir: false }), {
    titulo: 'Nenhuma sessão aberta.', texto: 'Abra o Claude Code no Mac e ela aparece aqui.', acao: null,
  });
});

test('texto da abertura: conectando ao Mac, sem ação', () => {
  assert.deepEqual(textoDoPalco('abertura', {}), {
    titulo: 'Conectando ao Mac', texto: 'As sessões aparecem aqui em seguida.', acao: null,
  });
});

test('texto sem conexão: há quanto tempo, o que conferir e quando tenta de novo', () => {
  const minutos = textoDoPalco('sem-conexao', {
    agora: AGORA, jaConectou: true, semConexaoDesde: AGORA - 125_000, proximaTentativaEm: AGORA + 7200,
  });
  assert.deepEqual(minutos, {
    titulo: 'Mac sem resposta',
    texto: 'O painel não fala com o Mac há 2 min. Confira se ele está acordado e na rede. Tento de novo em 8 s.',
    acao: null,
  });
  const segundos = textoDoPalco('sem-conexao', {
    agora: AGORA, jaConectou: true, semConexaoDesde: AGORA - 5000, proximaTentativaEm: null,
  });
  assert.equal(segundos.texto, 'O painel não fala com o Mac há 5 s. Confira se ele está acordado e na rede. Tentando de novo agora.');
  const nunca = textoDoPalco('sem-conexao', {
    agora: AGORA, jaConectou: false, semConexaoDesde: AGORA - 9000, proximaTentativaEm: AGORA + 1000,
  });
  assert.equal(nunca.texto, 'O painel ainda não falou com o Mac. Confira se ele está acordado e na rede. Tento de novo em 1 s.');
});

test('a página sem conexão do service worker (o Mac não responde ao abrir o app) mostra o Clawd cinza dormindo', () => {
  const sw = readFileSync(join(import.meta.dirname, '..', 'public', 'sw.js'), 'utf8');
  const pagina = /const OFFLINE_PAGE = `([\s\S]*?)`;/.exec(sw)[1];
  assert.ok(pagina.includes('"/pesados/loops/encerrada-loop.mp4"'), 'o loop cinza dormindo');
  assert.ok(pagina.includes('"/pesados/situacoes/encerrada.jpg"'), 'a arte parada, para movimento reduzido');
  assert.match(pagina, /prefers-reduced-motion/);
  assert.match(pagina, /Mac sem resposta/);
});

test('mídia: palco ocupado pelas visões não tem mídia', () => {
  assert.equal(midiaDoPalco(null, { movimentoReduzido: false }), null);
});
