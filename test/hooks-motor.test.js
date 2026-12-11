// test/hooks-motor.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';

const HOOKS = ['permissao.sh', 'enviar-evento.sh', 'esperar-mensagem.sh', 'remoto/evento.sh', 'remoto/permissao.sh', 'remoto/transcript.sh'];
const caminho = (nome) => new URL(`../hooks/${nome}`, import.meta.url).pathname;
// A guarda vem antes de ler o stdin ou chamar o painel: a sessão do motor já manda os próprios eventos.
const GUARDA = '[ -n "$PAINEL_MOTOR" ] && exit 0';

test('os hooks do painel, os do Mac e os das VPSs, saem na hora numa sessão do motor', () => {
  HOOKS.forEach((nome) => {
    const linhas = readFileSync(caminho(nome), 'utf8').split('\n');
    const primeiraDeCodigo = linhas.findIndex((linha, i) => i > 0 && linha.trim() && !linha.trimStart().startsWith('#'));
    assert.equal(linhas[primeiraDeCodigo], GUARDA, nome);
  });
});

test('com PAINEL_MOTOR, esperar-mensagem.sh sai na hora mesmo sem painel (sem as tentativas de conexão)', async () => {
  const inicio = Date.now();
  await new Promise((resolve, reject) => {
    const filho = execFile('/bin/sh', [caminho('esperar-mensagem.sh')], { env: { PATH: process.env.PATH, PAINEL_MOTOR: '1', PAINEL_PORT: '1' }, timeout: 4000 },
      (erro) => (erro ? reject(erro) : resolve()));
    // O hook sai antes de ler o stdin (a guarda vem primeiro): se ele ganhar a corrida, a escrita dá EPIPE, e isso é o esperado.
    filho.stdin.on('error', (e) => { if (e.code !== 'EPIPE') reject(e); });
    filho.stdin.end('{}');
  });
  assert.ok(Date.now() - inicio < 2000);
});
