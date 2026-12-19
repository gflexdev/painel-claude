// Um Mac como Máquina remota (ADR 0011): a Carga lida pelo ssh com os scripts do Mac, as Ações que valem para ele, o
// comando do motor, o Teste de rede, o nome do Mac do painel, o teste do `maquina add` e a Chave de aparelho macbook.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = mkdtempSync(join(tmpdir(), 'painel-mac-remoto-'));
process.env.PAINEL_DIR = dir;
const { CONFIG_FILE, loadConfig, normalizeMaquinas, normalizeNomeLocal, saveMaquina } = await import('../src/config.js');
const { createCarga, listaDeMaquinas } = await import('../src/carga.js');
const { MAC_BASE, MAC_DETAIL, MAC_REMOTO_LIMPAR, MAC_SISTEMA, parseMacBase } = await import('../src/carga-ler.js');
const { agrupar, limpezasDisponiveis, nomeDoGrupo } = await import('../src/carga-acoes.js');
const { LOG_JOB_DA_MAQUINA, comandoRemoto, noShDoMac } = await import('../src/remoto.js');
const { scriptDoTeste } = await import('../src/redes.js');
const { lerTeste } = await import('../scripts/maquina.js');
const { scriptDoSettings } = await import('../scripts/vps.js');
const { DEVICES, readDeviceKey } = await import('../scripts/chaves.js');
assert.ok(CONFIG_FILE.startsWith(dir), 'o teste nunca mexe no config.json de verdade');

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const GIB = 2 ** 30;

// Saída real do MAC_BASE no mac-m4 (Apple M4, macOS 27.3), lida pelo ssh com o noShDoMac.
const M4_BASE = [
  'load { 2.64 3.20 3.01 }',
  'cores 10',
  'memtotal 17179869184',
  'pressure 1',
  'swap total = 0.00M  used = 0.00M  free = 0.00M  (encrypted)',
  'memfree 81',
  'disk /dev/disk3s5   482797652 34177104 423689672     8%    /System/Volumes/Data',
].join('\n');
const M4_SISTEMA = 'chip Apple M4\nsistema 27.3\n';

test('config: `so: darwin` marca um Mac remoto; o resto da lista segue Linux', () => {
  assert.deepEqual(normalizeMaquinas([
    { nome: 'vps-dev', ssh: 'vps-dev' },
    { nome: 'macbook', ssh: 'macbook', so: 'darwin' },
    { nome: 'outra', ssh: 'outra', so: 'windows' },
  ]), [{ nome: 'vps-dev', ssh: 'vps-dev' }, { nome: 'macbook', ssh: 'macbook', so: 'darwin' }, { nome: 'outra', ssh: 'outra' }]);
  saveMaquina({ nome: 'macbook', ssh: 'macbook-ssh', so: 'darwin' });
  saveMaquina({ nome: 'vps-dev', ssh: 'vps-dev', so: 'linux' });
  assert.deepEqual(JSON.parse(readFileSync(CONFIG_FILE, 'utf8')).maquinas, [
    { nome: 'macbook', ssh: 'macbook-ssh', so: 'darwin' },
    { nome: 'vps-dev', ssh: 'vps-dev' },
  ]);
  assert.deepEqual(listaDeMaquinas(loadConfig().maquinas).map((m) => [m.id, m.nome, m.tipo]), [
    ['mac', 'Mac', 'mac'], ['macbook', 'macbook', 'mac-remoto'], ['vps-dev', 'vps-dev', 'linux'],
  ]);
});

test('nomeLocal: o nome exibido do Mac do painel, "Mac" sem ele; o id segue mac', () => {
  assert.equal(normalizeNomeLocal(undefined), 'Mac');
  assert.equal(normalizeNomeLocal('  '), 'Mac');
  assert.equal(normalizeNomeLocal(42), 'Mac');
  assert.equal(normalizeNomeLocal('x'.repeat(41)), 'Mac');
  assert.equal(normalizeNomeLocal(' mac-m4\n'), 'mac-m4');
  assert.deepEqual(listaDeMaquinas([], 'mac-m4')[0], { id: 'mac', nome: 'mac-m4', tipo: 'mac' });
  writeFileSync(CONFIG_FILE, JSON.stringify({ ...JSON.parse(readFileSync(CONFIG_FILE, 'utf8')), nomeLocal: 'mac-m4' }));
  assert.equal(loadConfig().nomeLocal, 'mac-m4');
});

test('Carga de um Mac remoto: os scripts do Mac pelo ssh, lidos como os do Mac do painel', async () => {
  const pedidos = [];
  const run = async (maquina, script) => {
    pedidos.push([maquina.id, script]);
    if (script === MAC_BASE) return M4_BASE;
    if (script === MAC_SISTEMA) return M4_SISTEMA;
    throw new Error(`script inesperado para ${maquina.id}`);
  };
  const carga = createCarga({ maquinas: listaDeMaquinas([{ nome: 'macbook', ssh: 'macbook', so: 'darwin' }]).slice(1), run });
  await carga.lerAgora('macbook');
  await carga.esperarSistema('macbook');
  const [m] = carga.view().maquinas;
  assert.equal(m.tipo, 'mac-remoto');
  assert.equal(m.nivel, 'normal');
  assert.equal(m.intervaloMs, 30_000, 'pelo ssh, como uma VPS');
  assert.deepEqual([m.sistema, m.chip], ['macOS 27.3', 'Apple M4']);
  assert.deepEqual(m.medidas.cpu.cores, 10);
  assert.ok(pedidos.every(([, script]) => script === MAC_BASE || script === MAC_SISTEMA), 'nada de /proc nem nproc');

  const lido = parseMacBase(M4_BASE);
  assert.deepEqual(lido.cpu, { load: [2.64, 3.2, 3.01], cores: 10 });
  assert.deepEqual(lido.mem, { totalBytes: 16 * GIB, freePct: 81, pressure: 'normal', swap: { totalBytes: 0, usedBytes: 0 } });
  assert.deepEqual(lido.disk, { totalBytes: 482797652 * 1024, freeBytes: 423689672 * 1024 });
});

test('Ações num Mac remoto: só limpar o cache do npm (com o node do nvm); nada de Docker, apt, journal nem encerrar', () => {
  const sizes = { npm: 900e6, docker: 9e9, journal: 9e9, apt: 9e9 };
  const limpezas = limpezasDisponiveis('mac-remoto', { root: 'sim', sizes });
  assert.deepEqual(limpezas.map((l) => l.id), ['npm']);
  assert.deepEqual(limpezas[0].comandos, ['[ -s "$HOME/.nvm/nvm.sh" ] && . "$HOME/.nvm/nvm.sh" >/dev/null 2>&1; npm cache clean --force']);
  assert.deepEqual(limpezasDisponiveis('mac', { root: null, sizes }).find((l) => l.id === 'npm').comandos, ['npm cache clean --force'], 'o Mac do painel segue igual');
  assert.ok(!MAC_REMOTO_LIMPAR.includes('docker'), 'o Docker de lá nem é medido');

  assert.equal(nomeDoGrupo('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', 'mac-remoto'), 'Google Chrome');
  assert.equal(nomeDoGrupo('/Users/guisjl/.local/bin/claude', 'mac-remoto'), 'Claude Code');
  const grupos = agrupar([{ pid: 10, uid: 501, cpu: 5, rssBytes: 1, command: '/usr/bin/python3' }], { tipo: 'mac-remoto', ownUid: 502, selfPid: 10 });
  assert.deepEqual(grupos.map((g) => [g.nome, g.sistema, g.podeEncerrar]), [['python3', false, false]], 'o pid e o uid são de outra máquina');
});

test('noShDoMac: o script roda pelo /bin/sh com o PATH do Homebrew e do ~/.local/bin, e o stdin passa', () => {
  const home = mkdtempSync(join(tmpdir(), 'home-mac-'));
  const comando = noShDoMac('echo "$PATH"\nfor d in /nao/existe/*/; do echo "glob $d"; done\ncat');
  const saida = execFileSync('sh', ['-c', comando], { encoding: 'utf8', input: 'do stdin\n', env: { HOME: home, PATH: '/usr/bin:/bin' } });
  const [path, glob, stdin] = saida.trim().split('\n');
  assert.equal(path, `${home}/.local/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin`);
  assert.equal(glob, 'glob /nao/existe/*/', 'glob sem resultado fica como está, como no sh');
  assert.equal(stdin, 'do stdin');
  assert.ok(MAC_DETAIL.startsWith('echo "@ps"'));
});

test('motor num Mac remoto: PATH e nvm antes do claude; na VPS o comando não muda', () => {
  const entrada = { pasta: '/Users/guisjl/dev/loja', args: ['--resume', 'abc'], env: { PAINEL_MOTOR: '1' } };
  const vps = comandoRemoto(entrada);
  assert.ok(vps.startsWith(`${LOG_JOB_DA_MAQUINA}cd '/Users/guisjl/dev/loja' && exec env`), vps);
  const mac = comandoRemoto({ ...entrada, mac: true });
  assert.equal(mac, `PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"; [ -s "$HOME/.nvm/nvm.sh" ] && . "$HOME/.nvm/nvm.sh" >/dev/null 2>&1; ${vps}`, 'o PATH vem antes, para o jq do Homebrew');

  // Rodado de verdade: sem nvm, o claude do ~/.local/bin abre na pasta, com os args e o PAINEL_MOTOR.
  const home = mkdtempSync(join(tmpdir(), 'home-motor-'));
  mkdirSync(join(home, '.local', 'bin'), { recursive: true });
  writeFileSync(join(home, '.local', 'bin', 'claude'), '#!/bin/sh\necho "$PWD|$PAINEL_MOTOR|$*"\n');
  chmodSync(join(home, '.local', 'bin', 'claude'), 0o755);
  const saida = execFileSync('sh', ['-c', comandoRemoto({ pasta: home, args: ['--x', "a'b"], env: { PAINEL_MOTOR: '1' }, mac: true })], {
    encoding: 'utf8', env: { HOME: home, PATH: '/usr/bin:/bin' },
  });
  assert.equal(saida.trim(), `${home}|1|--x a'b`);
});

test('motor numa Máquina remota: o claude recebe só o log-job do settings.json de lá; sem o arquivo, abre sem ele', (t) => {
  if (spawnSync('sh', ['-c', 'command -v jq'], { env: { PATH: '/usr/bin:/bin:/opt/homebrew/bin' } }).status !== 0) return t.skip('sem jq');
  const home = mkdtempSync(join(tmpdir(), 'home-logjob-'));
  mkdirSync(join(home, '.local', 'bin'), { recursive: true });
  writeFileSync(join(home, '.local', 'bin', 'claude'), '#!/bin/sh\necho "$LOG_JOB_URL|$LOG_JOB_API_KEY|$OUTRA"\n');
  chmodSync(join(home, '.local', 'bin', 'claude'), 0o755);
  const rodar = () => execFileSync('sh', ['-c', comandoRemoto({ pasta: home, args: [], env: {}, mac: true })], {
    encoding: 'utf8', env: { HOME: home, PATH: '/usr/bin:/bin' },
  }).trim();
  assert.equal(rodar(), '||', 'sem settings.json');
  mkdirSync(join(home, '.claude'));
  writeFileSync(join(home, '.claude', 'settings.json'), JSON.stringify({ env: { LOG_JOB_URL: 'https://log.exemplo', LOG_JOB_API_KEY: "ch'ave $x", OUTRA: 'fica' } }));
  assert.equal(rodar(), "https://log.exemplo|ch'ave $x|");
});

test('Teste de rede num Mac remoto: o nc do macOS (-G 2), não o /dev/tcp do bash', () => {
  const testes = { 'oab-vpn': '10.0.0.1:443' };
  assert.match(scriptDoTeste('mac-remoto', testes), /nc -z -G 2 -w 2 10\.0\.0\.1 443/);
  assert.match(scriptDoTeste('linux', testes), /timeout 2 bash -c/);
});

test('maquina add: o teste lê o sistema pelo uname e os núcleos de cada jeito', () => {
  assert.deepEqual(lerTeste('Darwin\n10\n{ 3.43 3.29 3.07 }\n'), { so: 'darwin', cores: 10 });
  assert.deepEqual(lerTeste('Linux\n4\n0.50 0.40 0.30 1/200 999\n'), { so: 'linux', cores: 4 });
  assert.throws(() => lerTeste('Darwin\n'), /não veio completa/);
});

test('vps.js grava o settings.json sem o chmod --reference do GNU: o modo e o backup ficam', { skip: !spawnSync('jq', ['--version']).stdout?.length && 'sem jq' }, () => {
  const home = mkdtempSync(join(tmpdir(), 'home-settings-'));
  const arquivo = join(home, '.claude', 'settings.json');
  mkdirSync(dirname(arquivo));
  writeFileSync(arquivo, '{"antes":true}\n', { mode: 0o600 });
  execFileSync('sh', ['-c', scriptDoSettings('T1')], { input: '{"depois":true}\n', env: { HOME: home, PATH: process.env.PATH } });
  assert.equal(readFileSync(arquivo, 'utf8'), '{"depois":true}\n');
  assert.equal(statSync(arquivo).mode & 0o777, 0o600);
  assert.equal(readFileSync(`${arquivo}.bak-painel-T1`, 'utf8'), '{"antes":true}\n');
  assert.throws(() => execFileSync('sh', ['-c', scriptDoSettings('T2')], { input: 'não é json', env: { HOME: home, PATH: process.env.PATH }, stdio: 'pipe' }));
  assert.equal(readFileSync(arquivo, 'utf8'), '{"depois":true}\n', 'JSON inválido não troca o arquivo');

  const novo = mkdtempSync(join(tmpdir(), 'home-settings-'));
  execFileSync('sh', ['-c', scriptDoSettings('T3')], { input: '{}\n', env: { HOME: novo, PATH: process.env.PATH } });
  assert.equal(readFileSync(join(novo, '.claude', 'settings.json'), 'utf8'), '{}\n', 'sem settings.json, cria');
});

test('Chave de aparelho macbook: aceita pelo chave-aparelho.sh e lida pelo chaves.js', () => {
  assert.ok(DEVICES.includes('macbook'));
  const segredo = 's'.repeat(40);
  execFileSync('sh', [join(RAIZ, 'scripts', 'chave-aparelho.sh'), 'macbook'], {
    input: `abc.access\n${segredo}\n`, env: { ...process.env, PAINEL_DIR: dir }, stdio: ['pipe', 'pipe', 'pipe'],
  });
  const arquivo = join(dir, 'chaves', 'macbook.env');
  assert.equal(statSync(arquivo).mode & 0o777, 0o600);
  assert.deepEqual(readDeviceKey('macbook', join(dir, 'chaves')), { id: 'abc.access', secret: segredo });
  const outro = spawnSync('sh', [join(RAIZ, 'scripts', 'chave-aparelho.sh'), 'macmini'], { input: '', env: { ...process.env, PAINEL_DIR: dir } });
  assert.equal(outro.status, 2, 'aparelho fora da lista é recusado');
});
