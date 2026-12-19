// src/remoto.js
// Sessão do motor numa Máquina remota (spec do PR 2, 3.1; ADR 0011 para o Mac remoto): o SDK abre o `claude` de lá
// pelo ssh, com o stream-json no stdin/stdout do ssh. Uma conexão por sessão, sem ControlMaster: se o mestre da Carga
// cair, as conversas seguem.
// Aqui também ficam os scripts que o motor roda pelo runner da Carga (o fim do transcript, o histórico e o pkill).
import { spawn } from 'node:child_process';
import { VARIAVEIS_PROIBIDAS } from './ambiente.js';
import { projectDirOf } from './discover.js';
import { SESSION_ID } from './http.js';
import { AMBIENTE_DO_PERFIL, VARIAVEIS_DO_LOG_JOB } from './perfil-painel.js';

/** Só estas vão do ambiente do motor para o `claude` remoto; PATH, HOME e o resto ficam os da VPS. */
const REPASSADAS = /^(?:CLAUDE_CODE_\w+|CLAUDE_AGENT_SDK_\w+)$/;
/** Vão sempre, com o valor que tiverem: não são segredo, e o claude de lá precisa deles mesmo que o painel já os tenha. */
const SEMPRE = new Set(['PAINEL_MOTOR', ...Object.keys(AMBIENTE_DO_PERFIL)]);
export const OPCOES_SSH = Object.freeze([
  '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=8', '-o', 'ServerAliveInterval=15', '-o', 'ServerAliveCountMax=2',
  '-o', 'ClearAllForwardings=yes',
]);

/** Entre aspas simples para o shell da VPS (a aspa de dentro vira '\''). */
export const aspas = (valor) => `'${String(valor).replace(/'/g, "'\\''")}'`;

/** O node do nvm, que o ssh sem login não carrega. Sem nvm, fica o node do PATH (no sh, um `.` que falha encerraria o script). */
export const NVM = '[ -s "$HOME/.nvm/nvm.sh" ] && . "$HOME/.nvm/nvm.sh" >/dev/null 2>&1; ';
/** Num Mac remoto o ssh abre o zsh sem login: o PATH é só o do sistema, sem o ~/.local/bin (o claude) e sem o Homebrew. */
export const PATH_DO_MAC = 'PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"; ';

/**
 * O log-job da Máquina (src/perfil-painel.js): o Perfil deixa de fora o settings.json do usuário, e a chave do log-job
 * mora no `env` dele. Só essas variáveis vêm de lá, lidas na própria Máquina: o valor não passa pela linha do ssh. Usa o
 * jq, que o log-job já exige; sem ele ou sem a chave, o claude abre sem ela, como numa Máquina sem log-job.
 */
export const LOG_JOB_DA_MAQUINA = `for V in ${VARIAVEIS_DO_LOG_JOB.join(' ')}; do X=$(jq -r --arg v "$V" '.env[$v] // empty' "$HOME/.claude/settings.json" 2>/dev/null) && [ -n "$X" ] && export "$V=$X"; done; `;

/** Um script para uma Máquina Linux: pelo /bin/sh também, porque o shell de login dela pode ser o zsh (o da vps-dev). */
export const noSh = (script) => `/bin/sh -c ${aspas(script)}`;

/**
 * Um script da Carga, da Mesa ou do cadastro para um Mac remoto: pelo /bin/sh, como no Mac do painel (o zsh de login
 * de lá leria diferente um glob sem resultado ou um `$(…)` sem aspas), com o PATH acima.
 */
export const noShDoMac = (script) => noSh(`${PATH_DO_MAC}\n${script}`);

/**
 * O comando que o ssh roda na VPS. A pasta é a absoluta vista lá; os args são os do SDK (o `command`, o claude do
 * Mac, não vai). Vão o PAINEL_MOTOR e o ambiente do Perfil (src/perfil-painel.js) e, dos CLAUDE_CODE_* e
 * CLAUDE_AGENT_SDK_*, só os que o motor ou o SDK somaram ou mudaram (valor diferente do de `base`, o process.env do
 * painel): o herdado do processo pai (token, id de sessão, e-mail) não pode aparecer em texto puro na linha do ssh.
 * @param {{ pasta: string, args: string[], env: Record<string, string|undefined>, base?: Record<string, string|undefined>,
 *   mac?: boolean }} entrada `mac`: a Máquina é um Mac remoto (tipo `mac-remoto`)
 */
export function comandoRemoto({ pasta, args, env, base = {}, mac = false }) {
  const tirar = VARIAVEIS_PROIBIDAS.map((nome) => `-u ${nome}`);
  const repassar = Object.entries(env)
    .filter(([nome, valor]) => valor !== undefined && !VARIAVEIS_PROIBIDAS.includes(nome)
      && (SEMPRE.has(nome) || (REPASSADAS.test(nome) && valor !== base[nome])))
    .map(([nome, valor]) => `${nome}=${aspas(valor)}`);
  const comando = ['cd', aspas(pasta), '&&', 'exec', 'env', ...tirar, ...repassar, 'claude', ...args.map(aspas)].join(' ');
  // Num Mac o claude está no ~/.local/bin e o node dos hooks e plugins vem do nvm; o token vem do ~/.zshenv de lá.
  return mac ? `${PATH_DO_MAC}${NVM}${LOG_JOB_DA_MAQUINA}${comando}` : `${LOG_JOB_DA_MAQUINA}${comando}`;
}

const MAX_STDERR = 2000;

/** Saídas do ssh que têm explicação; as outras ficam com a mensagem do SDK. */
export function motivoDaSaida(codigo, nome) {
  if (codigo === 127) return `o claude não foi encontrado na ${nome} (PATH do ssh sem login)`;
  if (codigo === 255) return `a conexão ssh com a ${nome} caiu ou não abriu`;
  return null;
}

/**
 * O `spawnClaudeCodeProcess` do SDK para uma Máquina (src/carga.js, listaDeMaquinas). Devolve o ChildProcess do ssh,
 * que já é um SpawnedProcess. `base` é o process.env do painel; `aoSair(motivo, stderr)` recebe o texto de uma
 * saída conhecida (ou null) e o fim do stderr do ssh (o "Timeout, server … not responding"), que não cai cru no
 * servidor.log: vai no `erro` da linha `sessao.caiu`.
 */
export function criarSpawnRemoto({ maquina, pasta, base = {}, spawnar = spawn, aoSair = () => {} }) {
  return ({ args, env, signal }) => {
    const filho = spawnar('ssh', [...OPCOES_SSH, '--', maquina.ssh, comandoRemoto({ pasta, args, env, base, mac: maquina.tipo === 'mac-remoto' })], { stdio: ['pipe', 'pipe', 'pipe'], signal });
    let stderr = '';
    filho.stderr?.on('data', (parte) => { stderr = (stderr + parte).slice(-MAX_STDERR); });
    filho.on('exit', (codigo) => aoSair(motivoDaSaida(codigo, maquina.nome), stderr.trim()));
    // Sem um ouvinte de 'error', o abort do SDK (depois do fim gracioso) derrubaria o servidor.
    filho.on('error', (erro) => { if (erro.name !== 'AbortError') aoSair(`o ssh não abriu: ${erro.message}`); });
    return filho;
  };
}

/** O fim do transcript que vai para o resumo: o mesmo tamanho do hooks/remoto/transcript.sh. */
const BYTES_DO_RESUMO = 786_432;
/** O histórico do detalhe: 3 MB ficam abaixo do maxBuffer de 4 MiB do runner da Carga. */
export const BYTES_DO_HISTORICO = 3_000_000;

/** O transcript na VPS, onde o claude de lá o grava (a pasta convertida como em src/discover.js). */
function arquivoDoTranscript(cwd, id) {
  if (typeof id !== 'string' || !SESSION_ID.test(id)) throw new Error('id de sessão inválido');
  return `"$HOME/.claude/projects/${projectDirOf(cwd)}/${id}.jsonl"`;
}

/** Para summarizeTranscript (src/remote.js): as linhas de título, que podem estar lá no começo, e o fim do arquivo. */
export function scriptDoTranscript(cwd, id) {
  return [
    `F=${arquivoDoTranscript(cwd, id)}`,
    '[ -f "$F" ] || exit 0',
    `grep -a '"type":"custom-title"' "$F" | tail -n 1 | head -c 4096`,
    `grep -a '"type":"agent-name"' "$F" | tail -n 1 | head -c 4096`,
    "printf '\\n'",
    `tail -c ${BYTES_DO_RESUMO} "$F"`,
  ].join('\n');
}

/** Para a conversa do detalhe (mensagensDoJsonl). Sem arquivo, sai vazio. */
export function scriptDoHistorico(cwd, id) {
  return [`F=${arquivoDoTranscript(cwd, id)}`, '[ -f "$F" ] || exit 0', `tail -c ${BYTES_DO_HISTORICO} "$F"`].join('\n');
}

/** Encerra o claude da sessão que sobrou na VPS. O colchete impede que o shell deste pkill case com o padrão; casa só `claude … --resume|--session-id <id>` (o SDK passa com `=`), não quem lê o transcript. */
export function scriptDoPkill(id) {
  if (typeof id !== 'string' || !SESSION_ID.test(id)) throw new Error('id de sessão inválido');
  return `pkill -f -- '[c]laude .*--(resume|session-id)[= ]${id}' || true`;
}

/**
 * O fim do transcript JSONL → as mensagens no formato do getSessionMessages (o que itensDoHistorico lê): só o que
 * vem depois da última compactação, sem subagentes, sem linhas meta e sem o resumo da compactação.
 */
export function mensagensDoJsonl(texto) {
  return mensagensDasEntradas(String(texto).split('\n').flatMap((linha) => {
    try {
      return linha ? [JSON.parse(linha)] : [];
    } catch {
      return []; // a primeira linha do tail vem cortada
    }
  }));
}

/** A linha da compactação: a conversa recomeça depois dela. */
export const ehCompactacao = (e) => e?.type === 'system' && e.subtype === 'compact_boundary';

/** As linhas do transcript já lidas → as mensagens, como em mensagensDoJsonl (a conversa da Sessão de fora também usa). */
export function mensagensDasEntradas(entradas) {
  const corte = entradas.findLastIndex(ehCompactacao);
  return entradas.slice(corte + 1)
    .filter((e) => (e?.type === 'user' || e?.type === 'assistant') && !e.isSidechain && !e.isCompactSummary && !e.isMeta)
    .map((e) => ({ type: e.type, message: e.message, parent_tool_use_id: null, timestamp: e.timestamp }));
}
