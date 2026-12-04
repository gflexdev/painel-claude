// Lista de Máquinas cuja Carga o painel lê (ADR 0003). O Mac entra sempre; aqui só as VPSs.
//   npm run maquina -- list
//   npm run maquina -- add <alias-ssh> [--nome <nome no painel>]
//   npm run maquina -- remove <nome>
// O alias vem do ~/.ssh/config (endereço, usuário, chave e ProxyCommand ficam lá). Ao adicionar, testa o SSH uma vez
// do jeito que o painel vai usar e recusa se não conectar. Vale no próximo início do painel (o comando reinicia).
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { MAQUINA_NOME, SSH_ALIAS, loadConfig, removeMaquina, saveMaquina } from '../src/config.js';
import { LABEL } from './mac.js';

const out = (line = '') => process.stdout.write(`${line}\n`);

export function parseArgs(argv) {
  const [action = 'list', ...rest] = argv;
  const nameAt = rest.indexOf('--nome');
  const nome = nameAt >= 0 ? rest[nameAt + 1] : undefined;
  const target = rest.filter((arg, i) => !arg.startsWith('--') && !(nameAt >= 0 && i === nameAt + 1))[0];
  return { action, target, nome: nome ?? target };
}

/** Um teste do jeito do painel: sem senha, sem os túneis do alias, e lendo algo que a Carga usa. */
function testSsh(alias) {
  return execFileSync('ssh', ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=10', '-o', 'ClearAllForwardings=yes', '--', alias, 'nproc && cat /proc/loadavg'], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout: 30_000,
  }).trim().split('\n');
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
  const { maquinas } = loadConfig();
  out('Mac (sempre)');
  maquinas.forEach((m) => out(`${m.nome}${m.ssh === m.nome ? '' : ` (ssh ${m.ssh})`}`));
  if (!maquinas.length) out('nenhuma VPS: npm run maquina -- add <alias-ssh>');
}

function add({ target, nome }) {
  if (!SSH_ALIAS.test(target ?? '')) throw new Error('diga o alias do ~/.ssh/config: npm run maquina -- add <alias-ssh>');
  if (!MAQUINA_NOME.test(nome ?? '')) throw new Error(`nome inválido: ${nome}`);
  const [cores] = testSsh(target);
  out(`✔ ssh ${target} respondeu (${cores} núcleos)`);
  saveMaquina({ nome, ssh: target });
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
