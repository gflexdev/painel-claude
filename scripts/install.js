// Instala o painel no Mac: hooks do Claude Code + serviço launchd sempre ligado.
import { chmodSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { loadConfig, DATA_DIR, rememberClaudeBin } from '../src/config.js';
import { findClaude } from '../src/usage-probe.js';
import {
  AVISO_SEM_LOG_JOB, HOOK_SCRIPT, PERMISSION_SCRIPT, CHAT_SCRIPT, LABEL, ROOT, SETTINGS_FILE,
  gravarPlist, plistXml, reachableAddresses, readSettings, startService, variaveisDoLogJob, withPainelHooks, writeSettings,
} from './mac.js';
import { STATUSLINE_SCRIPT, saveOriginal, withPainelStatusLine } from './statusline.js';
import { TUNNEL_LABEL, ensureTunnelService } from './tunel.js';

const out = (line = '') => process.stdout.write(`${line}\n`);
const uid = process.getuid();

const config = loadConfig();

/** O `claude` do PATH de quem está instalando; o serviço usa esse caminho para ler o /usage. */
function claudeOnPath() {
  try {
    const path = execFileSync('/usr/bin/which', ['claude'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    return path || null;
  } catch {
    return null;
  }
}
const claudeBin = findClaude(claudeOnPath());
rememberClaudeBin(claudeBin);
out(claudeBin
  ? `✔ uso do plano pelo /usage do claude (${claudeBin})`
  : '• não achei o comando claude: o uso do plano vem só da status line e do app do Claude. Instale o Claude Code no terminal e rode este instalador de novo.');
chmodSync(HOOK_SCRIPT, 0o755);
chmodSync(PERMISSION_SCRIPT, 0o755);
chmodSync(CHAT_SCRIPT, 0o755);

chmodSync(STATUSLINE_SCRIPT, 0o755);
chmodSync(join(ROOT, 'hooks', 'enviar-uso.sh'), 0o755);

const withStatusLine = !process.argv.includes('--sem-statusline');
const settings = readSettings();
const hooked = withPainelHooks(settings);
const wrapped = withStatusLine ? withPainelStatusLine(hooked) : { settings: hooked };
if (wrapped.original !== undefined) saveOriginal(wrapped.original);
if (JSON.stringify(wrapped.settings) !== JSON.stringify(settings)) {
  writeSettings(wrapped.settings);
  out(`✔ hooks adicionados em ${SETTINGS_FILE} (backup ao lado: settings.json.bak-painel-*)`);
} else {
  out('✔ hooks já estavam instalados');
}
if (wrapped.original !== undefined) {
  out(wrapped.original
    ? '✔ status line: a sua continua igual; o painel só lê dela o uso do plano'
    : '✔ status line ligada (mostra o modelo e manda o uso do plano ao painel)');
}

if (process.argv.includes('--sem-servico')) {
  out('• serviço não instalado (--sem-servico); para subir na mão: npm start');
} else {
  // O log-job da página de projetos: a chave vai só para o plist (600); daqui sai o aviso, nunca o valor.
  const logJob = variaveisDoLogJob(process.env, settings);
  const plist = plistXml({ nodePath: process.execPath, serverPath: join(ROOT, 'src', 'server.js'), logDir: DATA_DIR, ambiente: logJob.variaveis });
  const plistChanged = gravarPlist({ xml: plist });
  out(logJob.faltando.length ? `• ${AVISO_SEM_LOG_JOB}` : '✔ log-job: LOG_JOB_URL e LOG_JOB_API_KEY passados ao serviço');
  const action = startService({ uid, plistChanged });
  out(`✔ serviço ${LABEL} ${action} (log em ${join(DATA_DIR, 'servidor.log')})`);
  // Túnel da Cloudflare (ADR 0004): só se já foi ligado uma vez com `node scripts/tunel.js ligar`.
  if (config.tunnel?.host) {
    try {
      out(`✔ serviço ${TUNNEL_LABEL} ${ensureTunnelService(config.tunnel)} (https://${config.tunnel.host})`);
    } catch (error) {
      out(`• túnel da Cloudflare não subiu: ${error.message}`);
    }
  }
}

out();
out('Abra no navegador do Mac (uma vez; depois ele lembra o token):');
out(`  http://127.0.0.1:${config.port}/?t=${config.token}`);
// A rede local só vale se o dono abriu o painel para ela no config.json (sem o Access e sem TLS).
if (config.host !== '127.0.0.1') {
  reachableAddresses().forEach(({ address, kind }) => {
    out(`  ${kind.padEnd(10)} http://${address}:${config.port}/?t=${config.token}`);
  });
}
out();
out('Sessões já abertas aparecem em até 1 min (pelo `claude agents`) ou no próximo evento delas.');
out('Mensagens, abrir e fechar sessões pelo painel ficam desligados: ligue em Ajustes (⚙), no painel aberto no Mac.');
