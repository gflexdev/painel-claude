// Lista de Máquinas cuja Carga o painel lê (ADR 0003). O Mac do painel entra sempre; aqui só as remotas: VPSs (Linux)
// e Macs (ADR 0011).
//   npm run maquina -- list
//   npm run maquina -- add <alias-ssh> [--nome <nome no painel>]
//   npm run maquina -- remove <nome>
// O alias vem do ~/.ssh/config (endereço, usuário, chave e ProxyCommand ficam lá). Ao adicionar, testa o SSH uma vez
// do jeito que o painel vai usar, grava o sistema dela (o `uname`) e recusa se não conectar. Vale no próximo início
// do painel (o comando reinicia).
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { MAQUINA_NOME, SSH_ALIAS, loadConfig, removeMaquina, saveMaquina } from '../src/config.js';
import { aspas } from '../src/remoto.js';
import { LABEL } from './mac.js';

const out = (line = '') => process.stdout.write(`${line}\n`);

export function parseArgs(argv) {
  const [action = 'list', ...rest] = argv;
  const nameAt = rest.indexOf('--nome');
  const nome = nameAt >= 0 ? rest[nameAt + 1] : undefined;
  const target = rest.filter((arg, i) => !arg.startsWith('--') && !(nameAt >= 0 && i === nameAt + 1))[0];
  return { action, target, nome: nome ?? target };
}

/** O teste: o sistema e, com o comando de cada um, os núcleos e a carga que a Carga lê. */
export const SCRIPT_DO_TESTE = 'uname -s; if [ "$(uname -s)" = Darwin ]; then sysctl -n hw.ncpu && sysctl -n vm.loadavg; '
  + 'else nproc && cat /proc/loadavg; fi';

/** Saída do teste → { so: 'darwin' | 'linux', cores }. Lança se não vier o que a Carga precisa. */
export function lerTeste(saida) {
  const [sistema, cores, load] = String(saida).trim().split('\n').map((linha) => linha.trim());
  if (!/^\d+$/.test(cores ?? '') || !/\d/.test(load ?? '')) throw new Error(`a leitura de teste não veio completa: ${String(saida).trim().slice(0, 200)}`);
  return { so: sistema === 'Darwin' ? 'darwin' : 'linux', cores: Number(cores) };
}

/** Um teste do jeito do painel: sem senha, sem os túneis do alias, pelo /bin/sh (num Mac o shell de login é o zsh). */
function testSsh(alias) {
  return lerTeste(execFileSync('ssh', ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=10', '-o', 'ClearAllForwardings=yes', '--', alias, `/bin/sh -c ${aspas(SCRIPT_DO_TESTE)}`], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout: 30_000,
  }));
}

function restartMacService() {
  // Com PAINEL_DIR (testes, outra pasta de dados) a lista não é a do serviço instalado: não mexe nele.
  if (process.env.PAINEL_DIR) {
    out('! PAINEL_DIR definido: vale no próximo início desse painel');
    return;
  }
  try {
    execFileSync('launchctl', ['kickstart', '-k', `gui/${process.getuid()}/${LABEL}`], { stdio: 'pipe' });
    out(`✔ serviço ${LABEL} reiniciado`);
  } catch {
    out('! não reiniciei o painel (o serviço não está instalado?); vale no próximo início');
  }
}

function list() {
  const { maquinas, nomeLocal } = loadConfig();
  out(`${nomeLocal} (sempre)`);
  maquinas.forEach((m) => out(`${m.nome}${m.so === 'darwin' ? ', macOS' : ''}${m.ssh === m.nome ? '' : ` (ssh ${m.ssh})`}`));
  if (!maquinas.length) out('nenhuma Máquina remota: npm run maquina -- add <alias-ssh>');
}

function add({ target, nome }) {
  if (!SSH_ALIAS.test(target ?? '')) throw new Error('diga o alias do ~/.ssh/config: npm run maquina -- add <alias-ssh>');
  if (!MAQUINA_NOME.test(nome ?? '')) throw new Error(`nome inválido: ${nome}`);
  const { so, cores } = testSsh(target);
  out(`✔ ssh ${target} respondeu (${so === 'darwin' ? 'macOS' : 'Linux'}, ${cores} núcleos)`);
  saveMaquina({ nome, ssh: target, so });
  out(`✔ "${nome}" na lista de Máquinas`);
  restartMacService();
}

function remove({ target }) {
  if (!removeMaquina(target)) throw new Error(`"${target}" não está na lista (veja com: npm run maquina -- list)`);
  out(`✔ "${target}" saiu da lista`);
  restartMacService();
}

const ACTIONS = Object.freeze({ list, add, remove });

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    const args = parseArgs(process.argv.slice(2));
    const action = Object.hasOwn(ACTIONS, args.action) ? ACTIONS[args.action] : null;
    if (!action) throw new Error(`ação desconhecida: ${args.action} (use list, add ou remove)`);
    action(args);
  } catch (error) {
    process.stderr.write(`✘ ${error.stderr?.toString().trim() || error.message}\n`);
    process.exit(1);
  }
}
