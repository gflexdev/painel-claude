// Túnel da Cloudflare no Mac (ADR 0004): o `cloudflared` como serviço do launchd, ao lado do painel, entregando o
// Endereço do painel na porta do túnel (127.0.0.1:7778). O túnel e o DNS são criados antes, uma vez:
//   cloudflared tunnel login
//   cloudflared tunnel create --credentials-file ~/.config/painel-claude/cloudflared/painel.json painel
//   cloudflared tunnel route dns painel painel.gflex.dev
// e o app do Access para o host, com o "Application Audience (AUD) Tag" que vai em --aud.
//
//   node scripts/tunel.js ligar --host painel.gflex.dev --equipe <equipe>.cloudflareaccess.com --aud <AUD> [--nome painel]
//   node scripts/tunel.js desligar     tira o serviço (o túnel e o DNS na Cloudflare ficam)
//   node scripts/tunel.js estado
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DATA_DIR, loadConfig, saveTunnel } from '../src/config.js';
import { LABEL, startService } from './mac.js';

export const TUNNEL_LABEL = `${LABEL}.tunel`;
export const TUNNEL_PLIST = join(homedir(), 'Library', 'LaunchAgents', `${TUNNEL_LABEL}.plist`);
export const TUNNEL_DIR = join(DATA_DIR, 'cloudflared');
export const TUNNEL_CONFIG = join(TUNNEL_DIR, 'config.yml');
export const DEFAULT_TUNNEL_PORT = 7778;
const HOST = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/;
const TEAM = /^[a-z0-9-]+\.cloudflareaccess\.com$/;
const NAME = /^[A-Za-z0-9_-]{1,64}$/;
const HOOKS_PORT = 7777;

const out = (line = '') => process.stdout.write(`${line}\n`);

/** Confere host, equipe, aud, nome e porta antes de gravar. */
export function checkTunnelSettings({ host, team, aud, name, port = DEFAULT_TUNNEL_PORT }) {
  if (typeof host !== 'string' || !HOST.test(host)) throw new Error('host inválido: só o nome, ex. painel.exemplo.com');
  if (typeof team !== 'string' || !TEAM.test(team)) throw new Error('equipe inválida: ex. minha-equipe.cloudflareaccess.com');
  if (typeof aud !== 'string' || !/^[A-Za-z0-9]+$/.test(aud)) throw new Error('aud inválido: o "Application Audience (AUD) Tag" do app do Access');
  if (typeof name !== 'string' || !NAME.test(name)) throw new Error('nome do túnel inválido');
  const numeric = Number(port);
  if (!Number.isInteger(numeric) || numeric < 1024 || numeric > 65535 || numeric === HOOKS_PORT) {
    throw new Error(`porta do túnel inválida (precisa ser outra que não a ${HOOKS_PORT})`);
  }
  return { host, team, aud, name, port: numeric };
}

const xmlEscape = (text) => String(text).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

/** Config do cloudflared: só o Endereço do painel vai para a porta do túnel; qualquer outro host dá 404. */
export function cloudflaredConfig({ tunnelId, credentialsFile, host, port }) {
  return [
    '# Gerado por scripts/tunel.js (painel-claude). Rode de novo o "ligar" em vez de editar à mão.',
    `tunnel: ${tunnelId}`,
    `credentials-file: ${JSON.stringify(credentialsFile)}`,
    'ingress:',
    `  - hostname: ${host}`,
    `    service: http://127.0.0.1:${port}`,
    '  - service: http_status:404',
    '',
  ].join('\n');
}

export function tunnelPlistXml({ cloudflaredPath, configFile, name, logDir }) {
  const args = [cloudflaredPath, 'tunnel', '--no-autoupdate', '--config', configFile, 'run', name];
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>${TUNNEL_LABEL}</string>
  <key>ProgramArguments</key>
  <array>
${args.map((arg) => `    <string>${xmlEscape(arg)}</string>`).join('\n')}
  </array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>StandardOutPath</key><string>${xmlEscape(join(logDir, 'tunel.log'))}</string>
  <key>StandardErrorPath</key><string>${xmlEscape(join(logDir, 'tunel.log'))}</string>
</dict>
</plist>
`;
}

function findCloudflared() {
  for (const candidate of ['/opt/homebrew/bin/cloudflared', '/usr/local/bin/cloudflared']) {
    if (existsSync(candidate)) return candidate;
  }
  try {
    return execFileSync('/usr/bin/which', ['cloudflared'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() || null;
  } catch {
    return null;
  }
}

/** O ID do túnel vem do arquivo de credenciais que o `cloudflared tunnel create` gravou (o segredo fica lá dentro). */
function tunnelIdFrom(credentialsFile) {
  const id = JSON.parse(readFileSync(credentialsFile, 'utf8')).TunnelID;
  if (typeof id !== 'string' || !/^[0-9a-f-]{36}$/.test(id)) throw new Error(`sem TunnelID em ${credentialsFile}`);
  return id;
}

/**
 * Escreve o config do cloudflared e o serviço do launchd, e liga (ou reinicia) o túnel.
 * @returns {string} 'ligado' | 'reiniciado'
 */
export function ensureTunnelService(tunnel) {
  const credentialsFile = join(TUNNEL_DIR, `${tunnel.name}.json`);
  if (!existsSync(credentialsFile)) {
    throw new Error(`faltam as credenciais do túnel em ${credentialsFile} (cloudflared tunnel create --credentials-file ${credentialsFile} ${tunnel.name})`);
  }
  const cloudflaredPath = findCloudflared();
  if (!cloudflaredPath) throw new Error('não achei o cloudflared (brew install cloudflared)');
  mkdirSync(TUNNEL_DIR, { recursive: true, mode: 0o700 });
  writeFileSync(TUNNEL_CONFIG, cloudflaredConfig({ tunnelId: tunnelIdFrom(credentialsFile), credentialsFile, host: tunnel.host, port: tunnel.port }), { mode: 0o600 });
  const plist = tunnelPlistXml({ cloudflaredPath, configFile: TUNNEL_CONFIG, name: tunnel.name, logDir: DATA_DIR });
  const plistChanged = !existsSync(TUNNEL_PLIST) || readFileSync(TUNNEL_PLIST, 'utf8') !== plist;
  if (plistChanged) {
    mkdirSync(dirname(TUNNEL_PLIST), { recursive: true });
    writeFileSync(TUNNEL_PLIST, plist);
  }
  return startService({ uid: process.getuid(), plistChanged, label: TUNNEL_LABEL, plistFile: TUNNEL_PLIST });
}

function argAfter(args, flag) {
  const at = args.indexOf(flag);
  return at >= 0 ? args[at + 1] : undefined;
}

function restartPanel() {
  try {
    execFileSync('launchctl', ['kickstart', '-k', `gui/${process.getuid()}/${LABEL}`], { stdio: 'pipe' });
    out('✔ painel reiniciado (abre a porta do túnel)');
  } catch {
    out('• o serviço do painel não está instalado: a porta do túnel abre quando o painel subir');
  }
}

function main([command, ...args]) {
  if (command === 'ligar') {
    const tunnel = checkTunnelSettings({
      host: argAfter(args, '--host'),
      team: argAfter(args, '--equipe'),
      aud: argAfter(args, '--aud'),
      name: argAfter(args, '--nome') ?? 'painel',
      port: argAfter(args, '--porta') ?? DEFAULT_TUNNEL_PORT,
    });
    saveTunnel(tunnel);
    out(`✔ config.json → tunnel (${tunnel.host}, porta ${tunnel.port})`);
    out(`✔ serviço ${TUNNEL_LABEL} ${ensureTunnelService(tunnel)} (log em ${join(DATA_DIR, 'tunel.log')})`);
    restartPanel();
    out(`Endereço do painel: https://${tunnel.host} (pelo Access). Para parear o celular: Ajustes → Parear um aparelho.`);
    return;
  }
  if (command === 'desligar') {
    if (existsSync(TUNNEL_PLIST)) {
      try { execFileSync('launchctl', ['bootout', `gui/${process.getuid()}/${TUNNEL_LABEL}`], { stdio: 'ignore' }); } catch { /* já estava desligado */ }
      rmSync(TUNNEL_PLIST);
      out('✔ serviço do túnel desligado (o túnel e o DNS continuam na Cloudflare)');
    } else {
      out('O serviço do túnel não estava instalado.');
    }
    return;
  }
  if (command === 'estado') {
    const { tunnel } = loadConfig();
    out(tunnel?.host ? `config: https://${tunnel.host} → 127.0.0.1:${tunnel.port ?? DEFAULT_TUNNEL_PORT} (equipe ${tunnel.team})` : 'config: sem túnel');
    out(`serviço: ${existsSync(TUNNEL_PLIST) ? 'instalado' : 'não instalado'}`);
    return;
  }
  out('uso: node scripts/tunel.js ligar --host <host> --equipe <equipe>.cloudflareaccess.com --aud <AUD> [--nome painel] | desligar | estado');
  process.exitCode = 2;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    out(`Erro: ${error.message}`);
    process.exitCode = 1;
  }
}
