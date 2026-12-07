// src/remoto.js
// Sessão do motor numa VPS (spec do PR 2, 3.1): o SDK abre o `claude` de lá pelo ssh, com o stream-json no
// stdin/stdout do ssh. Uma conexão por sessão, sem ControlMaster: se o mestre da Carga cair, as conversas seguem.
// Aqui também ficam os scripts que o motor roda pelo runner da Carga (o fim do transcript, o histórico e o pkill).
import { spawn } from 'node:child_process';
import { VARIAVEIS_PROIBIDAS } from './ambiente.js';

/** Só estas vão do ambiente do motor para o `claude` remoto; PATH, HOME e o resto ficam os da VPS. */
const REPASSADAS = /^(?:PAINEL_MOTOR|CLAUDE_CODE_\w+|CLAUDE_AGENT_SDK_\w+)$/;
export const OPCOES_SSH = Object.freeze([
  '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=8', '-o', 'ServerAliveInterval=15', '-o', 'ServerAliveCountMax=2',
  '-o', 'ClearAllForwardings=yes',
]);

/** Entre aspas simples para o shell da VPS (a aspa de dentro vira '\''). */
export const aspas = (valor) => `'${String(valor).replace(/'/g, "'\\''")}'`;

/**
 * O comando que o ssh roda na VPS. A pasta é a absoluta vista lá; os args são os do SDK (o `command`, o claude do
 * Mac, não vai). Vão o PAINEL_MOTOR e só os CLAUDE_CODE_* / CLAUDE_AGENT_SDK_* que o SDK somou ou mudou no spawn
 * (valor diferente do de `base`, o env que o motor passou ao `query`): o herdado do processo pai (token, id de sessão,
 * e-mail) não pode aparecer em texto puro na linha de comando do ssh.
 * @param {{ pasta: string, args: string[], env: Record<string, string|undefined>, base?: Record<string, string|undefined> }} entrada
 */
export function comandoRemoto({ pasta, args, env, base = {} }) {
  const tirar = VARIAVEIS_PROIBIDAS.map((nome) => `-u ${nome}`);
  const repassar = Object.entries(env)
    .filter(([nome, valor]) => valor !== undefined && REPASSADAS.test(nome) && !VARIAVEIS_PROIBIDAS.includes(nome)
      && (nome === 'PAINEL_MOTOR' || valor !== base[nome]))
    .map(([nome, valor]) => `${nome}=${aspas(valor)}`);
  return ['cd', aspas(pasta), '&&', 'exec', 'env', ...tirar, ...repassar, 'claude', ...args.map(aspas)].join(' ');
}

/** Saídas do ssh que têm explicação; as outras ficam com a mensagem do SDK. */
export function motivoDaSaida(codigo, nome) {
  if (codigo === 127) return `o claude não foi encontrado na ${nome} (PATH do ssh sem login)`;
  if (codigo === 255) return `a conexão ssh com a ${nome} caiu ou não abriu`;
  return null;
}

/**
 * O `spawnClaudeCodeProcess` do SDK para uma Máquina (src/carga.js, listaDeMaquinas). Devolve o ChildProcess do ssh,
 * que já é um SpawnedProcess. `base` é o env que o motor passou ao `query`; `aoSair(motivo)` recebe o texto de uma
 * saída conhecida (ou null).
 */
export function criarSpawnRemoto({ maquina, pasta, base = {}, spawnar = spawn, aoSair = () => {} }) {
  return ({ args, env, signal }) => {
    const filho = spawnar('ssh', [...OPCOES_SSH, '--', maquina.ssh, comandoRemoto({ pasta, args, env, base })], { stdio: ['pipe', 'pipe', 'inherit'], signal });
    filho.on('exit', (codigo) => aoSair(motivoDaSaida(codigo, maquina.nome)));
    // Sem um ouvinte de 'error', o abort do SDK (depois do fim gracioso) derrubaria o servidor.
    filho.on('error', (erro) => { if (erro.name !== 'AbortError') aoSair(`o ssh não abriu: ${erro.message}`); });
    return filho;
  };
}
