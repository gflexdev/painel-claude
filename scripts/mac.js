// Peças comuns do instalador e do desinstalador (macOS).
import { execFileSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { homedir, networkInterfaces } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = fileURLToPath(new URL('..', import.meta.url));
export const HOOK_SCRIPT = join(ROOT, 'hooks', 'enviar-evento.sh');
export const PERMISSION_SCRIPT = join(ROOT, 'hooks', 'permissao.sh');
export const CHAT_SCRIPT = join(ROOT, 'hooks', 'esperar-mensagem.sh');
export const SETTINGS_FILE = join(homedir(), '.claude', 'settings.json');
export const LABEL = 'br.com.gflex.painel-claude';
export const PLIST_FILE = join(homedir(), 'Library', 'LaunchAgents', `${LABEL}.plist`);

/** O hook do chat fica pendurado esperando mensagem; o Claude Code o encerra depois deste tempo (12 h). */
export const CHAT_TIMEOUT_S = 43_200;

/**
 * Hooks do painel por evento. O de permissão segura até 10 min esperando o toque na tela
 * (o diálogo do Claude corre junto); os outros têm timeout curto. Com `chatCommand`, SessionStart e Stop
 * ganham também o hook que espera mensagem do painel (asyncRewake: em segundo plano, acorda a sessão ao sair
 * com 2). Ele fica sempre instalado, mas com o ajuste de mensagens desligado o painel o dispensa na hora.
 */
export function hookPlan(eventCommand, permissionCommand, chatCommand = null) {
  const eventHook = Object.freeze({ type: 'command', command: eventCommand, timeout: 3 });
  const permissionHook = Object.freeze({ type: 'command', command: permissionCommand, timeout: 600 });
  const chatHook = chatCommand
    && Object.freeze({ type: 'command', command: chatCommand, asyncRewake: true, timeout: CHAT_TIMEOUT_S });
  const withChat = chatHook ? Object.freeze([eventHook, chatHook]) : eventHook;
  return Object.freeze({
    SessionStart: withChat,
    UserPromptSubmit: eventHook,
    PreToolUse: eventHook,
    PostToolUse: eventHook,
    PermissionRequest: permissionHook,
    Notification: eventHook,
    Stop: withChat,
    StopFailure: eventHook,
    PreCompact: eventHook,
    SessionEnd: eventHook,
    SubagentStart: eventHook,
    SubagentStop: eventHook,
  });
}
export const HOOK_PLAN = hookPlan(HOOK_SCRIPT, PERMISSION_SCRIPT, CHAT_SCRIPT);
export const HOOK_EVENTS = Object.freeze(Object.keys(HOOK_PLAN));
// Do painel em qualquer pasta (um worktree, uma cópia antiga), pelo nome do script, como o vps.js faz: instalar de
// outra pasta troca os hooks em vez de duplicá-los.
const MAC_COMMAND = /\/hooks\/(enviar-evento|permissao|esperar-mensagem)\.sh$/;
const isMacCommand = (command) => typeof command === 'string' && MAC_COMMAND.test(command);

export function readSettings() {
  return existsSync(SETTINGS_FILE) ? JSON.parse(readFileSync(SETTINGS_FILE, 'utf8')) : {};
}

/** Troca o settings.json de uma vez (backup ao lado), mantendo a permissão que ele tinha: pode guardar segredos em `env`. */
export function writeSettings(settings) {
  let mode = 0o600;
  if (existsSync(SETTINGS_FILE)) {
    mode = statSync(SETTINGS_FILE).mode & 0o777;
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    copyFileSync(SETTINGS_FILE, `${SETTINGS_FILE}.bak-painel-${stamp}`);
  }
  writeFileSync(`${SETTINGS_FILE}.tmp`, `${JSON.stringify(settings, null, 2)}\n`, { mode });
  chmodSync(`${SETTINGS_FILE}.tmp`, mode);
  renameSync(`${SETTINGS_FILE}.tmp`, SETTINGS_FILE);
}

const hasOurs = (group, isOursCommand) => (group.hooks ?? []).some((h) => isOursCommand(h.command));

/** Devolve settings novos sem os hooks em que `isOursCommand(command)` é verdadeiro. */
export function stripHooks(settings, isOursCommand) {
  const entries = Object.entries(settings.hooks ?? {})
    .map(([event, groups]) => [event, groups.filter((g) => !hasOurs(g, isOursCommand))])
    .filter(([, groups]) => groups.length > 0);
  return { ...settings, hooks: Object.fromEntries(entries) };
}

/** Devolve settings novos com os hooks do plano (troca versões antigas, sem duplicar nem apagar os outros). */
export function mergeHooks(settings, plan, isOursCommand) {
  const cleaned = stripHooks(settings, isOursCommand).hooks;
  const hooks = { ...cleaned };
  Object.entries(plan).forEach(([event, planned]) => {
    // Um evento pode ter mais de um hook do painel; cada um vai no seu grupo.
    const ours = (Array.isArray(planned) ? planned : [planned]).map((hook) => ({ hooks: [{ ...hook }] }));
    hooks[event] = [...(cleaned[event] ?? []), ...ours];
  });
  return { ...settings, hooks };
}

/** Devolve settings novos com os hooks do painel conforme o plano (troca versões antigas, sem duplicar). */
export const withPainelHooks = (settings) => mergeHooks(settings, HOOK_PLAN, isMacCommand);

/** Devolve settings novos sem o hook do painel. */
export const withoutPainelHooks = (settings) => stripHooks(settings, isMacCommand);

/** As variáveis do log-job que o serviço recebe (src/log-job.js). */
const VARIAVEIS_DO_LOG_JOB = Object.freeze(['LOG_JOB_URL', 'LOG_JOB_API_KEY']);
export const AVISO_SEM_LOG_JOB = 'log-job: sem LOG_JOB_URL/LOG_JOB_API_KEY; a página de projetos fica sem os registros';

/**
 * As variáveis do log-job para o plist: cada uma do ambiente de quem instala, senão do `env` do settings.json (onde o
 * plugin do log-job as guarda). Faltando alguma, nenhuma vai: o servidor só liga o log-job com as duas.
 */
export function variaveisDoLogJob(ambiente, settings) {
  const valores = VARIAVEIS_DO_LOG_JOB.map((nome) => [nome, ambiente[nome] || settings?.env?.[nome] || '']);
  const faltando = valores.filter(([, valor]) => typeof valor !== 'string' || !valor).map(([nome]) => nome);
  return { variaveis: faltando.length ? {} : Object.fromEntries(valores), faltando };
}

const XML = Object.freeze({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' });
export const escaparXml = (texto) => String(texto).replace(/[&<>"']/g, (c) => XML[c]);

const blocoDoAmbiente = (ambiente) => {
  const linhas = Object.entries(ambiente).map(([nome, valor]) => `    <key>${escaparXml(nome)}</key><string>${escaparXml(valor)}</string>`);
  return linhas.length ? `  <key>EnvironmentVariables</key>\n  <dict>\n${linhas.join('\n')}\n  </dict>\n` : '';
};

export function plistXml({ nodePath, serverPath, logDir, ambiente = {} }) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>${LABEL}</string>
  <key>ProgramArguments</key>
  <array>
    <string>${nodePath}</string>
    <string>${serverPath}</string>
  </array>
  <key>WorkingDirectory</key><string>${ROOT}</string>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>StandardOutPath</key><string>${join(logDir, 'servidor.log')}</string>
  <key>StandardErrorPath</key><string>${join(logDir, 'servidor.log')}</string>
${blocoDoAmbiente(ambiente)}</dict>
</plist>
`;
}

/**
 * Grava o plist só se mudou e deixa-o com permissão 600 sempre (também o que já existia com 644): ele pode levar a
 * chave do log-job. Devolve se mudou (o serviço precisa ser recarregado).
 */
export function gravarPlist({ arquivo = PLIST_FILE, xml }) {
  const mudou = !existsSync(arquivo) || readFileSync(arquivo, 'utf8') !== xml;
  if (mudou) {
    mkdirSync(dirname(arquivo), { recursive: true });
    writeFileSync(arquivo, xml, { mode: 0o600 });
  }
  chmodSync(arquivo, 0o600);
  return mudou;
}

const UNLOAD_WAIT_MS = 10_000;
const BOOTSTRAP_TRIES = 5;
const POLL_MS = 250;

const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const launchctl = (...args) => execFileSync('launchctl', args, { stdio: 'pipe' });

function isLoaded(target) {
  try {
    launchctl('print', target);
    return true;
  } catch {
    return false;
  }
}

/**
 * Liga ou reinicia o serviço. O `bootout` volta antes de o launchd terminar de descarregar,
 * e um `bootstrap` logo em seguida falha com "5: Input/output error"; por isso espera e tenta de novo.
 */
export function startService({ uid, plistChanged, label = LABEL, plistFile = PLIST_FILE }) {
  const domain = `gui/${uid}`;
  const target = `${domain}/${label}`;
  if (isLoaded(target) && !plistChanged) {
    launchctl('kickstart', '-k', target);
    return 'reiniciado';
  }
  if (isLoaded(target)) {
    try { launchctl('bootout', target); } catch { /* já saindo */ }
    for (let waited = 0; isLoaded(target) && waited < UNLOAD_WAIT_MS; waited += POLL_MS) pause(POLL_MS);
  }
  for (let attempt = 1; ; attempt += 1) {
    try {
      launchctl('bootstrap', domain, plistFile);
      return 'ligado';
    } catch (error) {
      if (attempt >= BOOTSTRAP_TRIES) {
        throw new Error(`launchctl bootstrap falhou ${attempt}x: ${error.stderr?.toString().trim() || error.message}`);
      }
      pause(POLL_MS * attempt * 2);
    }
  }
}

/** IPs por onde um aparelho na mesma rede acha o Mac. */
export function reachableAddresses() {
  return Object.values(networkInterfaces())
    .flat()
    .filter((a) => a && a.family === 'IPv4' && !a.internal)
    .map((a) => ({
      address: a.address,
      kind: 'rede local',
    }));
}
