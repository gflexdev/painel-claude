import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { VARIAVEIS_PROIBIDAS } from '../src/ambiente.js';
import { pastaDaSaida, scriptDaPasta } from '../src/cadastro.js';
import { itensDoHistorico } from '../src/motor-eventos.js';
import {
  BYTES_DO_HISTORICO, OPCOES_SSH, comandoRemoto, criarSpawnRemoto, mensagensDoJsonl, motivoDaSaida, scriptDoHistorico,
  aspas, noSh, scriptDoPkill, scriptDoTranscript,
} from '../src/remoto.js';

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
  assert.match(comando, /^for V in LOG_JOB_URL LOG_JOB_API_KEY; do .*; done; cd '\/home\/dev\/projects\/loja' && exec env /);
  VARIAVEIS_PROIBIDAS.forEach((nome) => assert.ok(comando.includes(` -u ${nome} `), nome));
  assert.ok(comando.includes(" CLAUDE_CODE_ENTRYPOINT='sdk-ts' "));
  assert.ok(comando.includes(" CLAUDE_CODE_EMIT_SESSION_STATE_EVENTS='1' "));
  assert.ok(comando.includes(" CLAUDE_AGENT_SDK_VERSION='0.3.337' "));
  assert.ok(comando.includes(" PAINEL_MOTOR='1' "));
  ['PATH=', 'HOME=', 'nao-pode-ir', 'SEM_VALOR'].forEach((trecho) => assert.ok(!comando.includes(trecho), trecho));
  assert.ok(comando.endsWith(" claude '--output-format' 'stream-json'"));
});

test('comandoRemoto: o ambiente do Perfil do painel vai sempre, mesmo que o processo do painel já tenha o mesmo valor', () => {
  const base = { ENABLE_CLAUDEAI_MCP_SERVERS: 'false', CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1' };
  const comando = comandoRemoto({ pasta: '/p', args: [], env: { ...base, PAINEL_MOTOR: '1' }, base });
  assert.ok(comando.includes(" ENABLE_CLAUDEAI_MCP_SERVERS='false' "), comando);
  assert.ok(comando.includes(" CLAUDE_CODE_DISABLE_AUTO_MEMORY='1' "), comando);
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
  assert.deepEqual(opcoes.stdio, ['pipe', 'pipe', 'pipe'], 'o stderr do ssh vai ao log, não cru ao servidor.log');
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

/** Uma "VPS" de mentira: HOME numa pasta de teste, com o transcript onde o claude o grava. */
function casaComTranscript(cwd, id, linhas) {
  const casa = mkdtempSync(join(tmpdir(), 'painel-casa-'));
  const pasta = join(casa, '.claude', 'projects', cwd.replace(/[^a-zA-Z0-9]/g, '-'));
  mkdirSync(pasta, { recursive: true });
  writeFileSync(join(pasta, `${id}.jsonl`), `${linhas.join('\n')}\n`);
  return casa;
}
const rodarNaCasa = async (casa, script) => (await rodar('/bin/sh', ['-c', script], { env: { HOME: casa, PATH: '/usr/bin:/bin' } })).stdout;

test('scriptDoTranscript: o título lá do começo vai na frente do fim do arquivo; sem arquivo, sai vazio', async () => {
  const linhas = ['{"type":"custom-title","customTitle":"Loja"}', ...Array.from({ length: 5 }, (_, i) => `{"type":"user","n":${i}}`)];
  const casa = casaComTranscript('/home/dev/projects/loja', 'sessao-1', linhas);
  const saida = await rodarNaCasa(casa, scriptDoTranscript('/home/dev/projects/loja', 'sessao-1'));
  assert.equal(saida.split('\n')[0], linhas[0]);
  assert.ok(saida.trimEnd().endsWith('{"type":"user","n":4}'));
  assert.equal(await rodarNaCasa(casa, scriptDoTranscript('/home/dev/projects/loja', 'outra')), '');
});

test('scriptDoHistorico: o fim do transcript, até 3 MB (abaixo do maxBuffer de 4 MiB do runner)', async () => {
  assert.equal(BYTES_DO_HISTORICO, 3_000_000);
  const casa = casaComTranscript('/home/dev/projects/loja', 'sessao-1', ['{"a":1}', '{"b":2}']);
  assert.equal(await rodarNaCasa(casa, scriptDoHistorico('/home/dev/projects/loja', 'sessao-1')), '{"a":1}\n{"b":2}\n');
  assert.match(scriptDoHistorico('/x', 'sessao-1'), /tail -c 3000000 /);
});

test('scripts recusam id de sessão que não é [\\w-] (ele vai para o shell)', () => {
  ["a'b", 'a b', '../x', ''].forEach((id) => {
    assert.throws(() => scriptDoTranscript('/x', id), /id de sessão inválido/);
    assert.throws(() => scriptDoHistorico('/x', id), /id de sessão inválido/);
    assert.throws(() => scriptDoPkill(id), /id de sessão inválido/);
  });
});

test('scriptDoPkill encerra o claude daquela sessão, não o próprio shell do pkill nem quem lê o transcript', async () => {
  const id = `prova-${process.pid}-${Date.now()}`;
  const pasta = mkdtempSync(join(tmpdir(), 'painel-pkill-'));
  writeFileSync(join(pasta, 'claude'), '#!/bin/sh\nsleep 30\n');
  chmodSync(join(pasta, 'claude'), 0o755);
  // Como o SDK passa o id: `--session-id=<id>` na abertura e `--resume=<id>` na retomada.
  const orfao = spawn(join(pasta, 'claude'), [`--session-id=${id}`], { stdio: 'ignore', argv0: 'claude' });
  const retomado = spawn(join(pasta, 'claude'), [`--resume=${id}`], { stdio: 'ignore', argv0: 'claude' });
  // O isca tem o transcript da sessão na linha de comando (como o tail dos scripts de leitura).
  const isca = spawn('/bin/sh', ['-c', 'sleep 30', join(pasta, '.claude', 'projects', 'x', `${id}.jsonl`)], { stdio: 'ignore' });
  try {
    const saiu = new Promise((resolve) => { orfao.on('exit', (codigo, sinal) => resolve(sinal)); });
    const saiuRetomado = new Promise((resolve) => { retomado.on('exit', (codigo, sinal) => resolve(sinal)); });
    for (let i = 0; i < 30; i += 1) {
      const achou = await rodar('pgrep', ['-f', `--resume=${id}`]).then(() => true, () => false);
      if (achou) break;
      await new Promise((resolve) => { setTimeout(resolve, 100); });
    }
    await rodar('/bin/sh', ['-c', scriptDoPkill(id)]);
    assert.equal(await saiu, 'SIGTERM');
    assert.equal(await saiuRetomado, 'SIGTERM');
    assert.equal(isca.exitCode, null, 'quem só tem o transcript na linha de comando sobrevive');
    assert.equal(isca.signalCode, null);
    await rodar('/bin/sh', ['-c', scriptDoPkill(id)]); // sem ninguém para encerrar, sai 0
  } finally {
    orfao.kill('SIGKILL');
    retomado.kill('SIGKILL');
    isca.kill('SIGKILL');
  }
});

test('mensagensDoJsonl: depois da última compactação, sem subagente, sem meta e sem o resumo da compactação', () => {
  const texto = [
    'linha cortada pelo tail"}',
    '{"type":"user","message":{"role":"user","content":"antes da compactação"}}',
    '{"type":"system","subtype":"compact_boundary"}',
    '{"type":"user","isCompactSummary":true,"message":{"role":"user","content":"resumo"}}',
    '{"type":"user","isMeta":true,"message":{"role":"user","content":"meta"}}',
    '{"type":"user","message":{"role":"user","content":"depois"}}',
    '{"type":"assistant","isSidechain":true,"message":{"content":[{"type":"text","text":"do subagente"}]}}',
    '{"type":"assistant","message":{"content":[{"type":"text","text":"Feito."}]}}',
    '{"type":"custom-title","customTitle":"x"}',
  ].join('\n');
  const mensagens = mensagensDoJsonl(texto);
  assert.deepEqual(mensagens.map((m) => m.type), ['user', 'assistant']);
  assert.equal(mensagens[0].parent_tool_use_id, null);
  assert.deepEqual(itensDoHistorico(mensagens).map((item) => [item.tipo, item.texto]), [['voce', 'depois'], ['claude', 'Feito.']]);
  assert.deepEqual(mensagensDoJsonl(''), []);
});

test('criarSpawnRemoto: o stderr do ssh vai ao aoSair, não cru ao servidor.log', () => {
  const { spawnar, chamadas } = spawnFalso();
  const saidas = [];
  criarSpawnRemoto({ maquina: VPS, pasta: '/p', spawnar, aoSair: (...args) => saidas.push(args) })({ command: 'claude', args: [], env: {}, signal: undefined });
  const [{ filho }] = chamadas;
  assert.ok(filho.stderr === undefined, 'o falso não tem stderr: o spawn não pode depender dele');
  const comStderr = spawnFalso();
  criarSpawnRemoto({ maquina: VPS, pasta: '/p', spawnar: (...a) => Object.assign(comStderr.spawnar(...a), { stderr: new EventEmitter() }), aoSair: (...args) => saidas.push(args) })({ command: 'claude', args: [], env: {}, signal: undefined });
  const ssh = comStderr.chamadas[0].filho;
  ssh.stderr.emit('data', Buffer.from('Timeout, server vps-dev not responding.\r\n'));
  ssh.emit('exit', 255, null);
  filho.emit('exit', 0, null);
  assert.deepEqual(saidas, [
    ['a conexão ssh com a vps-dev caiu ou não abriu', 'Timeout, server vps-dev not responding.'],
    [null, ''],
  ]);
});

// O shell de login da vps-dev é o zsh: lá, um glob sem resultado é erro e derrubava o script da pasta (validação #252).
test('noSh roda o script da pasta pelo /bin/sh mesmo de um zsh, numa pasta sem subpasta visível', { skip: !existsSync('/bin/zsh') && 'sem zsh' }, async () => {
  const pasta = realpathSync(mkdtempSync(join(tmpdir(), 'nosh-')));
  mkdirSync(join(pasta, '.git'));
  const rodar = (script) => promisify(execFile)('/bin/zsh', ['-c', script]);
  await assert.rejects(rodar(scriptDaPasta(pasta, aspas)), /no matches found/, 'o zsh puro quebra: o teste confere o caso certo');
  const { stdout } = await rodar(noSh(scriptDaPasta(pasta, aspas)));
  assert.deepEqual(pastaDaSaida(stdout), { existe: true, repositorio: true, repositorios: [] });
});
