import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  LINUX_SISTEMA, MAC_SISTEMA, parseCleanup, parseContainers, parseLinuxBase, parseLinuxSistema, parseMacBase, parseMacSistema, parseProcesses,
  parseSize, sections,
} from '../src/carga-ler.js';
import { avaliar, cpuNivel, discoNivel, memNivel, pior } from '../src/carga-nivel.js';
import {
  agrupar, encerrarGrupo, limpezasDisponiveis, nomeDoGrupo, scriptDaLimpeza, scriptDoReinicio,
} from '../src/carga-acoes.js';

// O diretório de dados é lido ao importar config.js, e carga.js importa config.js: aponta para uma pasta de teste
// antes e só então importa os dois (import estático rodaria antes desta linha e gravaria no config.json de verdade).
const dir = mkdtempSync(join(tmpdir(), 'painel-carga-'));
process.env.PAINEL_DIR = dir;
const { CONFIG_FILE, normalizeMaquinas, removeMaquina, saveMaquina } = await import('../src/config.js');
const { createCarga, listaDeMaquinas } = await import('../src/carga.js');
assert.ok(CONFIG_FILE.startsWith(dir), 'o teste nunca mexe no config.json de verdade');

const GB = 1e9;
const MAC_OUT = [
  'load { 30.24 17.20 9.52 }',
  'cores 8',
  'memtotal 17179869184',
  'pressure 2',
  'swap total = 11264.00M  used = 10055.12M  free = 1208.88M  (encrypted)',
  'memfree 32',
  'disk /dev/disk3s5 482797652 465355316 17442336 97% /System/Volumes/Data',
].join('\n');
const LINUX_OUT = [
  'load 0.70 0.55 0.40 2/310 12345',
  'cores 2',
  'mem MemTotal: 8126148',
  'mem MemAvailable: 5605012',
  'mem SwapTotal: 4194300',
  'mem SwapFree: 2007000',
  'disk /dev/sda1 100503408 60000000 37000000 62% /',
  'containers 10',
].join('\n');

test('tamanhos: docker em 1000, "MiB" e journalctl ("1.2G") em 1024', () => {
  assert.equal(parseSize('4.516GB (34%)'), 4_516_000_000);
  assert.equal(parseSize('2.629GB'), 2_629_000_000);
  assert.equal(parseSize('123.4MiB'), Math.round(123.4 * 1024 ** 2));
  assert.equal(parseSize('1.2G'), Math.round(1.2 * 1024 ** 3));
  assert.equal(parseSize('0B'), 0);
  assert.equal(parseSize('nada'), null);
});

test('leitura do Mac: carga, núcleos, pressão, swap e disco', () => {
  const r = parseMacBase(MAC_OUT);
  assert.deepEqual(r.cpu, { load: [30.24, 17.2, 9.52], cores: 8 });
  assert.equal(r.mem.pressure, 'aviso');
  assert.equal(r.mem.freePct, 32);
  assert.equal(r.mem.swap.totalBytes, Math.round(11264 * 1024 * 1024));
  assert.equal(r.disk.freeBytes, 17442336 * 1024);
  assert.throws(() => parseMacBase('cores 8'), /incompleta/);
});

test('leitura da VPS: % de memória disponível, swap e containers', () => {
  const r = parseLinuxBase(LINUX_OUT);
  assert.deepEqual(r.cpu.load, [0.7, 0.55, 0.4]);
  assert.equal(r.mem.freePct, 69);
  assert.equal(r.mem.pressure, null);
  assert.equal(r.mem.swap.usedBytes, (4194300 - 2007000) * 1024);
  assert.equal(r.containers, 10);
  assert.throws(() => parseLinuxBase('load 1 1 1'), /incompleta/);
});

test('processos, containers e limpezas', () => {
  const parts = sections('@ps\n  123   501  39.5  37000 /usr/bin/python3\n  9 0 1.0 10 /Applications/Google Chrome.app/Contents/MacOS/Google Chrome\n@containers\nweb|12.5%|120MiB / 7.6GiB\n;echo oi|1%|1MiB / 1GiB');
  assert.deepEqual(parseProcesses(parts.ps)[0], { pid: 123, uid: 501, cpu: 39.5, rssBytes: 37000 * 1024, command: '/usr/bin/python3' });
  assert.equal(parseProcesses(parts.ps)[1].command, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome');
  assert.deepEqual(parseContainers(parts.containers), [{ name: 'web', cpu: 12.5, memBytes: Math.round(120 * 1024 ** 2) }], 'nome estranho fica de fora');
  const cleanup = parseCleanup(['root sudo', 'docker Images|4.5GB (34%)', 'docker Containers|140kB', 'docker Local Volumes|5.4GB (43%)', 'docker Build Cache|2.6GB', 'journal 1288490188', 'apt 120000', 'npm 7400000']);
  assert.equal(cleanup.root, 'sudo');
  assert.equal(cleanup.sizes.docker, 7.1 * GB, 'só imagens e cache de build; volumes nunca');
  assert.equal(cleanup.sizes.journal, 1288490188, 'bytes dos arquivos que o vacuum de 7 dias apaga');
  assert.equal(cleanup.sizes.apt, 120000 * 1024);
  assert.equal(cleanup.sizes.npm, 7400000 * 1024);
});

test('níveis: processador, memória (pressão no Mac, % na VPS) e disco', () => {
  assert.equal(cpuNivel(1.49), 'normal');
  assert.equal(cpuNivel(1.5), 'alta');
  assert.equal(cpuNivel(3), 'critica');
  assert.equal(memNivel({ pressure: 'aviso', freePct: 32 }), 'alta');
  assert.equal(memNivel({ pressure: 'critico', freePct: 32 }), 'critica');
  assert.equal(memNivel({ pressure: 'normal', freePct: 3 }), 'normal', 'no Mac vale a pressão, não a %');
  assert.equal(memNivel({ pressure: null, freePct: 14 }), 'alta');
  assert.equal(memNivel({ pressure: null, freePct: 4 }), 'critica');
  assert.equal(discoNivel({ freeBytes: 38 * GB, totalBytes: 96 * GB }), 'normal');
  assert.equal(discoNivel({ freeBytes: 19 * GB, totalBytes: 96 * GB }), 'alta', 'menos de 20 GB');
  assert.equal(discoNivel({ freeBytes: 60 * GB, totalBytes: 500 * GB }), 'alta', 'menos de 15%');
  assert.equal(discoNivel({ freeBytes: 4 * GB, totalBytes: 20 * GB }), 'critica', 'menos de 5 GB');
  assert.equal(discoNivel({ freeBytes: 18 * GB, totalBytes: 494 * GB }), 'critica', 'menos de 5%');
});

test('a Carga da Máquina é a pior das três; sem leitura pesa como alta, mas perde para uma alta de verdade', () => {
  const mac = avaliar(parseMacBase(MAC_OUT));
  assert.equal(mac.nivel, 'critica');
  assert.equal(mac.medidas.cpu.ratio, 3.78);
  const vps = avaliar(parseLinuxBase(LINUX_OUT));
  assert.equal(vps.nivel, 'normal');
  assert.equal(pior([{ id: 'a', nivel: 'normal' }, { id: 'b', nivel: 'sem-leitura' }, { id: 'c', nivel: 'alta' }]).id, 'c');
  assert.equal(pior([{ id: 'a', nivel: 'sem-leitura' }, { id: 'b', nivel: 'normal' }]).id, 'a');
  assert.equal(pior([{ id: 'a', nivel: 'alta' }, { id: 'b', nivel: 'critica' }]).id, 'b');
});

test('grupos do Mac: app, Claude Code, do sistema e o próprio painel não têm botão', () => {
  assert.equal(nomeDoGrupo('/Users/x/Library/Application Support/Claude/claude-code/2.1.3/abc/claude.app/Contents/MacOS/claude', 'mac'), 'Claude Code');
  assert.equal(nomeDoGrupo('/Applications/Claude.app/Contents/MacOS/Claude', 'mac'), 'Claude (app)');
  assert.equal(nomeDoGrupo('/Applications/Google Chrome.app/Contents/Frameworks/x/Helpers/Google Chrome Helper.app/Contents/MacOS/Google Chrome Helper', 'mac'), 'Google Chrome');
  assert.equal(nomeDoGrupo('2.1.331-ed277cd', 'linux'), 'Claude Code');
  const grupos = agrupar([
    { pid: 900_000_011, uid: 501, cpu: 30, rssBytes: 1, command: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' },
    { pid: 900_000_012, uid: 501, cpu: 20, rssBytes: 1, command: '/Applications/Google Chrome.app/Contents/Frameworks/H.app/Contents/MacOS/H' },
    { pid: 900_000_013, uid: 88, cpu: 40, rssBytes: 1, command: '/System/Library/WindowServer' },
    { pid: 900_000_014, uid: 501, cpu: 10, rssBytes: 1, command: '/opt/node/bin/node' },
    { pid: 900_000_015, uid: 501, cpu: 5, rssBytes: 1, command: '/opt/node/bin/node' },
    { pid: 900_000_016, uid: 501, cpu: 1, rssBytes: 1, command: '/System/Library/CoreServices/Finder.app/Contents/MacOS/Finder' },
    { pid: 900_000_017, uid: 501, cpu: 99, rssBytes: 1, command: 'ps' },
  ], { tipo: 'mac', ownUid: 501, selfPid: 900_000_014 });
  const byId = Object.fromEntries(grupos.map((g) => [g.id, g]));
  assert.equal(grupos[0].id, 'u:Google Chrome', 'do que mais pesa para o que menos; a própria leitura (ps) não entra');
  assert.equal(byId['u:Google Chrome'].n, 2);
  assert.equal(byId['u:Google Chrome'].podeEncerrar, true);
  assert.equal(byId['s:WindowServer'].podeEncerrar, false);
  assert.equal(byId['u:Painel Claude'].protegido, 'painel');
  assert.deepEqual(byId['u:node'].pids, [900_000_015], 'outro node do usuário continua encerrável');
  assert.equal(byId['u:Finder'].podeEncerrar, false);
});

test('limpezas: só as que valem a pena, root só com root ou sudo sem senha', () => {
  const sizes = { docker: 3 * GB, journal: 60e6, apt: 10e6, npm: 7 * GB };
  assert.deepEqual(limpezasDisponiveis('linux', { root: 'nao', sizes }).map((l) => l.id), ['docker']);
  const comSudo = limpezasDisponiveis('linux', { root: 'sudo', sizes });
  assert.deepEqual(comSudo.map((l) => l.id), ['docker', 'journal'], 'apt com 10 MB não aparece');
  assert.deepEqual(comSudo.find((l) => l.id === 'journal').comandos, ['sudo -n journalctl --vacuum-time=7d']);
  assert.deepEqual(limpezasDisponiveis('mac', { root: null, sizes }).map((l) => l.id), ['npm', 'docker']);
  assert.ok(limpezasDisponiveis('linux', { root: 'sim', sizes }).every((l) => l.comandos.every((c) => !c.includes('volume'))));
});

test('scripts das ações: só o que estava na última leitura, nada vindo da tela vira comando', () => {
  const limpeza = { limpezas: limpezasDisponiveis('mac', { root: null, sizes: { docker: 7 * GB } }) };
  assert.equal(scriptDaLimpeza('docker', limpeza), 'docker image prune -af && docker builder prune -af');
  assert.equal(scriptDaLimpeza('docker; echo oi', limpeza), null);
  assert.equal(scriptDaLimpeza('npm', limpeza), null, 'não medida = não roda');
  const detalhe = { containers: [{ name: 'web-1' }] };
  assert.equal(scriptDoReinicio('web-1', detalhe), "docker restart 'web-1'");
  assert.equal(scriptDoReinicio("web-1' && echo oi '", detalhe), null);
  assert.equal(scriptDoReinicio('outro', detalhe), null);
});

test('encerrar: só pede para fechar (SIGTERM), espera e conta quem ficou; nunca força', async () => {
  // PIDs que não existem e um kill falso: o teste nunca manda sinal a processo de verdade.
  const [A, B, C] = [900_000_001, 900_000_002, 900_000_003];
  const sinais = [];
  const vivos = new Set([A, B]);
  const kill = (pid, signal) => {
    sinais.push([pid, signal]);
    if (signal === 0 && !vivos.has(pid)) throw new Error('ESRCH');
    if (signal === 'SIGTERM') vivos.delete(A);
  };
  const lerProcessos = async () => [
    { pid: A, uid: 501, cpu: 30, rssBytes: 1, command: '/usr/bin/python3' },
    { pid: B, uid: 501, cpu: 9, rssBytes: 1, command: '/usr/bin/python3' },
  ];
  const base = { kill, ownUid: 501, selfPid: 1, sleep: async () => {} };
  const r = await encerrarGrupo({ ...base, alvo: 'u:python3', lerProcessos });
  assert.deepEqual(r, { nome: 'python3', pedidos: 2, abertos: 1 });
  assert.ok(sinais.every(([, s]) => s === 'SIGTERM' || s === 0), 'nenhum SIGKILL');
  await assert.rejects(encerrarGrupo({ ...base, alvo: 'u:sumiu', lerProcessos }), /não está rodando/);
  const doSistema = async () => [{ pid: C, uid: 0, cpu: 1, rssBytes: 1, command: 'python3' }];
  await assert.rejects(encerrarGrupo({ ...base, alvo: 's:python3', lerProcessos: doSistema }), /não é encerrado/);
  await assert.rejects(encerrarGrupo({ alvo: 'u:python3', lerProcessos, ownUid: 501, selfPid: 1 }), /kill/, 'sem kill não roda');
});

test('Carga: lê cada Máquina, guarda o histórico e vira "sem leitura" ao falhar ou ficar velha', async () => {
  let now = 1_000_000;
  let falhar = false;
  const run = async (maquina) => {
    if (falhar && maquina.tipo === 'linux') throw new Error('ssh: connect to host vps-dev port 22: Operation timed out');
    return maquina.tipo === 'mac' ? MAC_OUT : LINUX_OUT;
  };
  const erros = [];
  const linhas = [];
  const carga = createCarga({ maquinas: listaDeMaquinas([{ nome: 'vps-dev', ssh: 'vps-dev' }]), run, now: () => now, onError: (c) => erros.push(c), registrar: (l) => linhas.push(l) });
  assert.equal(carga.view().maquinas[1].nivel, 'sem-leitura', 'antes da primeira leitura');
  await carga.lerAgora('mac');
  await carga.lerAgora('vps-dev');
  let view = carga.view();
  assert.deepEqual(view.maquinas.map((m) => [m.id, m.nivel]), [['mac', 'critica'], ['vps-dev', 'normal']]);
  assert.deepEqual(view.pior, { id: 'mac', nivel: 'critica' });
  assert.equal(view.maquinas[0].puxou, 'cpu');

  falhar = true;
  now += 31_000;
  await carga.lerAgora('vps-dev');
  assert.equal(carga.view().maquinas[1].nivel, 'normal', 'uma falha só não basta: a leitura anterior ainda vale');
  now += 70_000;
  await carga.lerAgora('vps-dev');
  view = carga.view();
  assert.equal(view.maquinas[1].nivel, 'sem-leitura');
  assert.match(view.maquinas[1].erro, /timed out/);
  assert.deepEqual(erros, ['carga vps-dev'], 'o mesmo erro vai ao log uma vez');

  falhar = false;
  await carga.lerAgora('vps-dev');
  assert.deepEqual(linhas.map((l) => [l.evento, l.maquina, l.nivel ?? 'info']), [['maquina.muda', 'vps-dev', 'aviso'], ['maquina.voltou', 'vps-dev', 'info']],
    'a Máquina que parou e a que voltou, uma linha cada');
  assert.match(linhas[0].erro.message, /timed out/);
  assert.match(linhas[1].porque, /timed out/, 'a volta diz do que ela voltou');
});

test('Carga: cada leitura boa avisa a Máquina lida (a limpeza pendente das Sobras refaz nela); a que falhou, não', async () => {
  let falhar = true;
  const run = async (maquina) => {
    if (falhar && maquina.tipo === 'linux') throw new Error('ssh: connect to host vps-dev port 22: Operation timed out');
    return maquina.tipo === 'mac' ? MAC_OUT : LINUX_OUT;
  };
  const lidas = [];
  const carga = createCarga({ maquinas: listaDeMaquinas([{ nome: 'vps-dev', ssh: 'vps-dev' }]), run, aoLer: (id) => lidas.push(id) });
  await carga.lerAgora('vps-dev');
  await carga.lerAgora('mac');
  assert.deepEqual(lidas, ['mac']);
  falhar = false;
  await carga.lerAgora('vps-dev');
  assert.deepEqual(lidas, ['mac', 'vps-dev']);
});

test('Carga: a leitura que o Mac dormindo cortou não diz que a máquina parou', async () => {
  const run = async (maquina) => {
    if (maquina.tipo === 'linux') throw Object.assign(new Error('o Mac dormiu durante a leitura'), { maquina: maquina.id, dormiu: true });
    return MAC_OUT;
  };
  const erros = [];
  const linhas = [];
  const carga = createCarga({ maquinas: listaDeMaquinas([{ nome: 'vps-dev', ssh: 'vps-dev' }]), run, onError: (c, e) => erros.push([c, e.dormiu]), registrar: (l) => linhas.push(l) });
  await carga.lerAgora('vps-dev');
  assert.deepEqual(linhas, [], 'sem maquina.muda');
  assert.deepEqual(erros, [['carga vps-dev', true]], 'o log fica com a linha do sono');
  assert.doesNotMatch(String(carga.view().maquinas[1].erro), /dormiu/, 'a tela não mostra o sono como erro da máquina');
});

test('Carga: detalhe com o que pesa; a limpeza é medida à parte, sem fazer o detalhe esperar', async () => {
  let medirLimpeza;
  const run = (maquina, script) => {
    if (script.includes('docker system df')) return new Promise((resolve) => { medirLimpeza = resolve; });
    if (script.startsWith('echo "@ps"')) return Promise.resolve('@ps\n 900000010 501 50.0 1000 /usr/bin/python3\n');
    return Promise.resolve(MAC_OUT);
  };
  const carga = createCarga({ maquinas: listaDeMaquinas([]), run, ownUid: 501, selfPid: 1 });
  await carga.lerAgora('mac');
  const primeiro = await carga.detalhe('mac');
  assert.equal(primeiro.pesa.grupos[0].nome, 'python3');
  assert.equal(primeiro.pesa.grupos[0].pids, undefined, 'os pids não saem do servidor');
  assert.equal(primeiro.limpezas, null, 'ainda medindo');
  medirLimpeza('npm 7400000\ndocker Images|4.5GB (34%)\ndocker Build Cache|2.6GB\n');
  await new Promise((resolve) => { setImmediate(resolve); });
  const depois = await carga.detalhe('mac');
  assert.deepEqual(depois.limpezas.map((l) => l.id), ['npm', 'docker']);
  assert.equal(carga.ultimaLimpeza('mac').limpezas.length, 2);
  assert.equal(await carga.detalhe('nao-existe'), null);
});

test('lista de Máquinas no config.json: nomes válidos, sem repetir, o Mac nunca entra', () => {
  assert.deepEqual(normalizeMaquinas([
    { nome: 'vps-dev', ssh: 'vps-dev' },
    { nome: 'vps-dev', ssh: 'outro' },
    { nome: 'mac', ssh: 'x' },
    { nome: '-o', ssh: 'x' },
    { nome: 'ok', ssh: '-oProxyCommand=sh' },
    { nome: 'openclaw', ssh: 'root@vps-openclaw' },
  ]), [{ nome: 'vps-dev', ssh: 'vps-dev' }, { nome: 'openclaw', ssh: 'root@vps-openclaw' }]);
  assert.deepEqual(normalizeMaquinas('nada'), []);

  writeFileSync(CONFIG_FILE, `${JSON.stringify({ token: 'das-telas' })}\n`, { mode: 0o600 });
  saveMaquina({ nome: 'vps-dev', ssh: 'vps-dev' });
  saveMaquina({ nome: 'vps-qa', ssh: 'vps-qa-auto-system' });
  saveMaquina({ nome: 'vps-dev', ssh: 'vps-dev-root' });
  assert.throws(() => saveMaquina({ nome: 'mac', ssh: 'x' }), /inválido/);
  assert.throws(() => saveMaquina({ nome: 'x', ssh: '-oProxyCommand=sh' }), /inválido/);
  let stored = JSON.parse(readFileSync(CONFIG_FILE, 'utf8'));
  assert.equal(stored.token, 'das-telas');
  assert.deepEqual(stored.maquinas, [{ nome: 'vps-dev', ssh: 'vps-dev-root' }, { nome: 'vps-qa', ssh: 'vps-qa-auto-system' }]);
  assert.equal(removeMaquina('vps-dev'), true);
  assert.equal(removeMaquina('vps-dev'), false);
  stored = JSON.parse(readFileSync(CONFIG_FILE, 'utf8'));
  assert.deepEqual(stored.maquinas, [{ nome: 'vps-qa', ssh: 'vps-qa-auto-system' }]);
});

test('Carga: sistema e chip lidos uma vez por conexão, não a cada leitura', async () => {
  const pedidos = [];
  let baseFalha = false;
  const run = (maquina, script) => {
    const sistema = script === LINUX_SISTEMA;
    pedidos.push(sistema ? 'sistema' : 'base');
    if (sistema) return Promise.resolve('sistema "Ubuntu 24.04.1 LTS"\nchip AMD EPYC 7763 64-Core Processor\n');
    return baseFalha ? Promise.reject(new Error('Connection timed out')) : Promise.resolve(LINUX_OUT);
  };
  let now = 1_000_000;
  const carga = createCarga({ maquinas: listaDeMaquinas([{ nome: 'vps-dev', ssh: 'vps-dev' }]), run, now: () => now });
  const vps = () => carga.view().maquinas[1];
  assert.equal(vps().sistema, null, 'antes de conectar, nada');
  await carga.lerAgora('vps-dev');
  await carga.esperarSistema('vps-dev');
  assert.deepEqual([vps().sistema, vps().chip], ['Ubuntu 24.04', 'AMD EPYC 7763']);
  now += 30_000;
  await carga.lerAgora('vps-dev');
  now += 30_000;
  await carga.lerAgora('vps-dev');
  await carga.esperarSistema('vps-dev');
  assert.deepEqual(pedidos, ['base', 'sistema', 'base', 'base'], 'a cada 30 s só a leitura de sempre');

  baseFalha = true;
  now += 30_000;
  await carga.lerAgora('vps-dev');
  baseFalha = false;
  now += 30_000;
  await carga.lerAgora('vps-dev');
  await carga.esperarSistema('vps-dev');
  assert.deepEqual(pedidos.slice(4), ['base', 'base', 'sistema'], 'a conexão caiu e voltou: lê de novo');
});

test('Carga: falha ao ler o sistema não deixa a Máquina sem leitura e não inventa nome', async () => {
  const erros = [];
  const run = (maquina, script) => (script === MAC_SISTEMA ? Promise.reject(new Error('sw_vers: not found')) : Promise.resolve(MAC_OUT));
  const carga = createCarga({ maquinas: listaDeMaquinas([]), run, onError: (c) => erros.push(c) });
  await carga.lerAgora('mac');
  await carga.esperarSistema('mac');
  const mac = carga.view().maquinas[0];
  assert.equal(mac.nivel, 'critica');
  assert.equal(mac.erro, null);
  assert.equal(mac.sistema, null);
  assert.equal(mac.chip, null);
  assert.deepEqual(erros, ['sistema Mac']);
});

test('sistema e chip do Mac: sw_vers e o brand_string, Apple ou Intel', () => {
  assert.deepEqual(parseMacSistema('chip Apple M3 Pro\nsistema 15.2\n'), { sistema: 'macOS 15.2', chip: 'Apple M3 Pro' });
  assert.deepEqual(
    parseMacSistema('chip Intel(R) Core(TM) i9-9880H CPU @ 2.30GHz\nsistema 14.6.1'),
    { sistema: 'macOS 14.6.1', chip: 'Intel Core i9-9880H' },
  );
});

test('sistema e chip da VPS: PRETTY_NAME do os-release e o modelo do /proc/cpuinfo', () => {
  assert.deepEqual(
    parseLinuxSistema('sistema "Ubuntu 24.04.1 LTS"\nchip AMD EPYC 7763 64-Core Processor'),
    { sistema: 'Ubuntu 24.04', chip: 'AMD EPYC 7763' },
  );
  assert.deepEqual(
    parseLinuxSistema('sistema "Debian GNU/Linux 12 (bookworm)"\nchip Intel Xeon Processor (Skylake, IBRS, no TSX)'),
    { sistema: 'Debian 12', chip: 'Intel Xeon' },
  );
  assert.deepEqual(parseLinuxSistema("sistema 'Rocky Linux 9.3 (Blue Onyx)'\nchip Common KVM processor"), { sistema: 'Rocky Linux 9.3', chip: 'Common KVM' });
});

test('sistema e chip: saída vazia ou estranha não vira "desconhecido", só some', () => {
  assert.equal(parseLinuxSistema(''), null);
  assert.equal(parseMacSistema('chip \nsistema '), null, 'comandos que não responderam');
  assert.equal(parseMacSistema('sistema abc; rm -rf\nchip'), null, 'versão que não é versão');
  assert.deepEqual(parseLinuxSistema('sistema "Ubuntu 22.04.4 LTS"\nchip '), { sistema: 'Ubuntu 22.04', chip: null }, 'ARM: o cpuinfo não tem "model name"');
  assert.deepEqual(parseLinuxSistema('chip AMD EPYC Processor'), { sistema: null, chip: 'AMD EPYC' });
  assert.equal(parseLinuxSistema('sistema ""\nchip ()'), null);
  const longo = parseLinuxSistema(`sistema "${'x'.repeat(200)}"\nchip a\u0007b`);
  assert.ok(longo.sistema.length <= 40, 'texto comprido é cortado');
  assert.equal(longo.chip, 'ab', 'sem caracteres de controle');
});
