// src/remoto.js
// Sessão do motor numa VPS (spec do PR 2, 3.1): o SDK abre o `claude` de lá pelo ssh, com o stream-json no
// stdin/stdout do ssh. Uma conexão por sessão, sem ControlMaster: se o mestre da Carga cair, as conversas seguem.
// Aqui também ficam os scripts que o motor roda pelo runner da Carga (o fim do transcript, o histórico e o pkill).
import { spawn } from 'node:child_process';
import { VARIAVEIS_PROIBIDAS } from './ambiente.js';
import { projectDirOf } from './discover.js';
import { SESSION_ID } from './http.js';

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
 * Mac, não vai). Vão o PAINEL_MOTOR e só os CLAUDE_CODE_* / CLAUDE_AGENT_SDK_* que o motor ou o SDK somaram ou mudaram
 * (valor diferente do de `base`, o process.env do painel): o herdado do processo pai (token, id de sessão, e-mail) não
 * pode aparecer em texto puro na linha de comando do ssh.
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
    const filho = spawnar('ssh', [...OPCOES_SSH, '--', maquina.ssh, comandoRemoto({ pasta, args, env, base })], { stdio: ['pipe', 'pipe', 'pipe'], signal });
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
