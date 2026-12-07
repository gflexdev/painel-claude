import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { chmodSync, mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { VARIAVEIS_PROIBIDAS } from '../src/ambiente.js';
import { OPCOES_SSH, comandoRemoto, criarSpawnRemoto, motivoDaSaida } from '../src/remoto.js';

const rodar = promisify(execFile);
const VPS = Object.freeze({ id: 'vps-dev', nome: 'vps-dev', tipo: 'linux', ssh: 'vps-dev' });
const AMBIENTE = {
  PATH: '/opt/homebrew/bin:/usr/bin',
  HOME: '/Users/eu',
  ANTHROPIC_API_KEY: 'nao-pode-ir',
  CLAUDE_CODE_OAUTH_TOKEN: 'nao-pode-ir',
  CLAUDE_CODE_ENTRYPOINT: 'sdk-ts',
  CLAUDE_CODE_EMIT_SESSION_STATE_EVENTS: '1',
  CLAUDE_AGENT_SDK_VERSION: '0.3.337',
  PAINEL_MOTOR: '1',
  SEM_VALOR: undefined,
};

test('comandoRemoto: cd na pasta de lá, tira cada variável proibida e repassa só as do painel e do SDK', () => {
  const comando = comandoRemoto({ pasta: '/home/dev/projects/loja', args: ['--output-format', 'stream-json'], env: AMBIENTE });
  assert.match(comando, /^cd '\/home\/dev\/projects\/loja' && exec env /);
  VARIAVEIS_PROIBIDAS.forEach((nome) => assert.ok(comando.includes(` -u ${nome} `), nome));
  assert.ok(comando.includes(" CLAUDE_CODE_ENTRYPOINT='sdk-ts' "));
  assert.ok(comando.includes(" CLAUDE_CODE_EMIT_SESSION_STATE_EVENTS='1' "));
  assert.ok(comando.includes(" CLAUDE_AGENT_SDK_VERSION='0.3.337' "));
  assert.ok(comando.includes(" PAINEL_MOTOR='1' "));
  ['PATH=', 'HOME=', 'nao-pode-ir', 'SEM_VALOR'].forEach((trecho) => assert.ok(!comando.includes(trecho), trecho));
  assert.ok(comando.endsWith(" claude '--output-format' 'stream-json'"));
});

test('comandoRemoto: do CLAUDE_CODE_* só vai o que o SDK somou ou mudou no spawn, não o herdado do processo pai', () => {
  const base = { CLAUDE_CODE_MESSAGING_TOKEN: 'segredo', CLAUDE_CODE_ENTRYPOINT: 'claude-desktop' };
  const env = { ...base, CLAUDE_CODE_ENTRYPOINT: 'sdk-ts', CLAUDE_CODE_EMIT_SESSION_STATE_EVENTS: '1', PAINEL_MOTOR: '1' };
  const comando = comandoRemoto({ pasta: '/p', args: [], env, base });
  assert.ok(comando.includes(" CLAUDE_CODE_ENTRYPOINT='sdk-ts' "));
  assert.ok(comando.includes(' CLAUDE_CODE_EMIT_SESSION_STATE_EVENTS='));
  assert.ok(comando.includes(" PAINEL_MOTOR='1' "));
  assert.ok(!comando.includes('segredo'));
  assert.ok(!comando.includes('MESSAGING_TOKEN'));
});

test('comandoRemoto: aspas simples na pasta e nos args não quebram o comando (rodado de verdade num shell)', async () => {
  const raiz = realpathSync(mkdtempSync(join(tmpdir(), 'painel-remoto-')));
  const pasta = join(raiz, "pasta d'água");
  const bin = join(raiz, 'bin');
  mkdirSync(pasta);
  mkdirSync(bin);
  // O "claude" falso diz onde está, os args que recebeu e o que veio do ambiente.
  writeFileSync(join(bin, 'claude'), '#!/bin/sh\npwd\nfor a in "$@"; do echo "arg=$a"; done\nenv | grep -E "^(PAINEL_MOTOR|CLAUDE_CODE_X|ANTHROPIC_API_KEY)=" | sort\n');
  chmodSync(join(bin, 'claude'), 0o755);
  const comando = comandoRemoto({ pasta, args: ['a b', "c'd", '$HOME'], env: { PAINEL_MOTOR: '1', CLAUDE_CODE_X: "v'1" } });
  const { stdout } = await rodar('/bin/sh', ['-c', comando], { env: { PATH: `${bin}:/usr/bin:/bin`, ANTHROPIC_API_KEY: 'vazou' } });
  assert.deepEqual(stdout.trim().split('\n'), [pasta, 'arg=a b', "arg=c'd", 'arg=$HOME', "CLAUDE_CODE_X=v'1", 'PAINEL_MOTOR=1']);
});

test('motivoDaSaida: 127 é o claude fora do PATH do ssh; 255 é o próprio ssh; o resto fica com a mensagem do SDK', () => {
  assert.equal(motivoDaSaida(127, 'vps-dev'), 'o claude não foi encontrado na vps-dev (PATH do ssh sem login)');
  assert.equal(motivoDaSaida(255, 'vps-dev'), 'a conexão ssh com a vps-dev caiu ou não abriu');
  assert.equal(motivoDaSaida(0, 'vps-dev'), null);
  assert.equal(motivoDaSaida(1, 'vps-dev'), null);
  assert.equal(motivoDaSaida(null, 'vps-dev'), null);
});

/** spawn falso: guarda o que recebeu e devolve um processo que o teste faz sair. */
function spawnFalso() {
  const chamadas = [];
  const spawnar = (bin, argv, opcoes) => {
    const filho = new EventEmitter();
    chamadas.push({ bin, argv, opcoes, filho });
    return filho;
  };
  return { spawnar, chamadas };
}

test('criarSpawnRemoto: ssh com as opções fixas, o alias da máquina e o comando; o signal do SDK vai junto', () => {
  const { spawnar, chamadas } = spawnFalso();
  const sinal = new AbortController().signal;
  const base = { CLAUDE_CODE_ENTRYPOINT: 'claude-desktop', CLAUDE_CODE_MESSAGING_TOKEN: 'segredo' };
  const spawnRemoto = criarSpawnRemoto({ maquina: VPS, pasta: '/home/dev/projects/loja', base, spawnar });
  const filho = spawnRemoto({ command: '/Users/eu/.local/bin/claude', args: ['--resume', 'abc'], cwd: '/Users/eu', env: { ...AMBIENTE, ...base, CLAUDE_CODE_ENTRYPOINT: 'sdk-ts' }, signal: sinal });
  const [{ bin, argv, opcoes }] = chamadas;
  assert.equal(filho, chamadas[0].filho);
  assert.equal(bin, 'ssh');
  const esperado = comandoRemoto({ pasta: '/home/dev/projects/loja', args: ['--resume', 'abc'], env: { ...AMBIENTE, ...base, CLAUDE_CODE_ENTRYPOINT: 'sdk-ts' }, base });
  assert.deepEqual(argv, [...OPCOES_SSH, '--', 'vps-dev', esperado]);
  assert.ok(argv[argv.length - 1].includes(" CLAUDE_CODE_ENTRYPOINT='sdk-ts' "), 'a base chegou ao comando');
  assert.ok(!argv.join(' ').includes('segredo'), 'o herdado não vai');
  assert.ok(!argv.join(' ').includes('ControlMaster'), 'conexão própria por sessão');
  assert.deepEqual(opcoes.stdio, ['pipe', 'pipe', 'inherit']);
  assert.equal(opcoes.signal, sinal);
});

test('criarSpawnRemoto: a saída do ssh vira o motivo; o abort do SDK não é falha', () => {
  const { spawnar, chamadas } = spawnFalso();
  const motivos = [];
  const spawnRemoto = criarSpawnRemoto({ maquina: VPS, pasta: '/p', spawnar, aoSair: (motivo) => motivos.push(motivo) });
  spawnRemoto({ command: 'claude', args: [], env: {}, signal: undefined });
  spawnRemoto({ command: 'claude', args: [], env: {}, signal: undefined });
  chamadas[0].filho.emit('exit', 127, null);
  chamadas[1].filho.emit('error', Object.assign(new Error('The operation was aborted'), { name: 'AbortError' }));
  chamadas[1].filho.emit('error', new Error('spawn ssh ENOENT'));
  assert.deepEqual(motivos, ['o claude não foi encontrado na vps-dev (PATH do ssh sem login)', 'o ssh não abriu: spawn ssh ENOENT']);
});
