// Leitura da Carga (ADR 0003): os scripts de leitura são fixos, um para os Macs (o do painel e os remotos, ADR 0011) e
// outro para as VPSs (Linux), e cada linha da saída é "chave valores". Aqui ficam só os scripts e os leitores da
// saída, sem rodar nada. Nenhum texto vindo da tela entra nestes scripts.

const KB = 1024;

/** PATH para os scripts: o serviço do launchd não tem /usr/local/bin nem /opt/homebrew/bin (docker, npm). */
export const scriptPath = (nodeDir) => `PATH="${nodeDir}:/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin"`;

/** Números de sempre. Rápido: roda a cada 10 s no Mac. */
export const MAC_BASE = [
  'echo "load $(sysctl -n vm.loadavg)"',
  'echo "cores $(sysctl -n hw.ncpu)"',
  'echo "memtotal $(sysctl -n hw.memsize)"',
  'echo "pressure $(sysctl -n kern.memorystatus_vm_pressure_level)"',
  'echo "swap $(sysctl -n vm.swapusage)"',
  'echo "memfree $(memory_pressure -Q 2>/dev/null | sed -n \'s/.*percentage: \\([0-9]*\\)%.*/\\1/p\')"',
  'echo "disk $(df -kP /System/Volumes/Data | tail -n 1)"',
].join('\n');

/** Números de sempre numa VPS. Rápido: roda a cada 30 s pela conexão SSH que fica aberta. */
export const LINUX_BASE = [
  'echo "load $(cat /proc/loadavg)"',
  'echo "cores $(nproc)"',
  "grep -E '^(MemTotal|MemAvailable|SwapTotal|SwapFree):' /proc/meminfo | awk '{print \"mem\", $1, $2}'",
  'echo "disk $(df -kP / | tail -n 1)"',
  'echo "containers $(docker ps -q 2>/dev/null | wc -l)"',
].join('\n');

/** Sistema e chip do Mac: não mudam com a conexão aberta, então rodam uma vez por conexão, não a cada leitura. */
export const MAC_SISTEMA = [
  'echo "chip $(sysctl -n machdep.cpu.brand_string 2>/dev/null)"',
  'echo "sistema $(sw_vers -productVersion 2>/dev/null)"',
].join('\n');

/** Sistema e chip de uma VPS: o PRETTY_NAME do os-release e o modelo do /proc/cpuinfo (ARM não tem; aí some). */
export const LINUX_SISTEMA = [
  'echo "sistema $(cat /etc/os-release /usr/lib/os-release 2>/dev/null | sed -n \'s/^PRETTY_NAME=//p\' | head -n 1)"',
  'echo "chip $(sed -n \'s/^model name[[:space:]]*:[[:space:]]*//p\' /proc/cpuinfo 2>/dev/null | head -n 1)"',
].join('\n');

/** Processos do Mac (pid uid %cpu rss comando). */
export const MAC_PS = 'ps -Axo pid=,uid=,pcpu=,rss=,comm=';

/** O que pesa: só enquanto o modal está aberto (rápido). */
export const MAC_DETAIL = ['echo "@ps"', MAC_PS].join('\n');

export const LINUX_DETAIL = [
  'echo "@ps"',
  'ps -eo pid=,uid=,pcpu=,rss=,comm= --sort=-pcpu | head -n 60',
  'echo "@containers"',
  // Sem Docker (ou sem acesso a ele) o script não pode sair com erro: o resto da leitura já saiu.
  "docker stats --no-stream --format '{{.Name}}|{{.CPUPerc}}|{{.MemUsage}}' 2>/dev/null || true",
].join('\n');

/**
 * O que dá para limpar. Lento (o `docker system df` passa de um minuto no Mac): roda em segundo plano e vale por
 * alguns minutos.
 */
const NPM_LIMPAR = 'echo "npm $(du -sk "$HOME/.npm/_cacache" 2>/dev/null | cut -f1)"';
/** Num Mac remoto só o npm se limpa (ADR 0011): o Docker de lá não é medido. */
export const MAC_REMOTO_LIMPAR = NPM_LIMPAR;

export const MAC_LIMPAR = [
  NPM_LIMPAR,
  // Docker Desktop fechado: o npm já saiu e não pode ir fora junto com o erro do docker.
  "docker system df --format 'docker {{.Type}}|{{.Reclaimable}}' 2>/dev/null || true",
].join('\n');

export const LINUX_LIMPAR = [
  'if [ "$(id -u)" = 0 ]; then S=""; echo "root sim"; elif sudo -n true 2>/dev/null; then S="sudo -n"; echo "root sudo"; else S=""; echo "root nao"; fi',
  "docker system df --format 'docker {{.Type}}|{{.Reclaimable}}' 2>/dev/null",
  // Só o que o --vacuum-time=7d apaga: os arquivos arquivados (com @ no nome) sem escrita há mais de 7 dias.
  'echo "journal $($S find /var/log/journal -name \'*@*.journal*\' -mtime +7 -printf \'%s\\n\' 2>/dev/null | awk \'{ s += $1 } END { print s + 0 }\')"',
  'echo "apt $(du -sk /var/cache/apt/archives 2>/dev/null | cut -f1)"',
].join('\n');

const num = (value) => {
  const parsed = Number(String(value ?? '').replace(',', '.'));
  return Number.isFinite(parsed) ? parsed : null;
};

/**
 * "4.516GB (34%)", "123.4MiB", "1.2G" → bytes. Com "i" ou sem "B" (journalctl) a conta é em 1024; "GB" do docker
 * é em 1000. null se não der para ler.
 */
export function parseSize(text) {
  const match = /([\d.,]+)\s*([KMGT]?)(i?)(B?)/i.exec(String(text ?? ''));
  const value = match ? num(match[1]) : null;
  if (value === null) return null;
  const power = ' KMGT'.indexOf(match[2].toUpperCase() || ' ');
  const base = match[3] || !match[4] ? KB : 1000;
  return Math.round(value * base ** power);
}

/** Linhas "chave resto" → Map de chave → lista de restos (algumas chaves se repetem). */
function byKey(text) {
  const map = new Map();
  String(text ?? '').split('\n').forEach((line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    const space = trimmed.indexOf(' ');
    const key = space < 0 ? trimmed : trimmed.slice(0, space);
    const rest = space < 0 ? '' : trimmed.slice(space + 1).trim();
    map.set(key, [...(map.get(key) ?? []), rest]);
  });
  return map;
}

const first = (map, key) => map.get(key)?.[0] ?? '';
const loads = (text) => (String(text).match(/[\d.,]+/g) ?? []).slice(0, 3).map(num);

/** Linha do `df -kP`: "<fs> <blocos> <usado> <livre> <uso%> <montagem>" em blocos de 1 KiB. */
function parseDf(line) {
  const parts = String(line).trim().split(/\s+/);
  const total = num(parts[1]);
  const free = num(parts[3]);
  return total && free !== null ? { totalBytes: total * KB, freeBytes: free * KB } : null;
}

/** "total = 11264.00M  used = 10055.12M  free = 1208.88M  (encrypted)" → bytes. */
function parseMacSwap(text) {
  const read = (label) => {
    const match = new RegExp(`${label} = ([\\d.]+)M`).exec(text);
    return match ? Math.round(Number(match[1]) * KB * KB) : null;
  };
  const total = read('total');
  const used = read('used');
  return total === null ? null : { totalBytes: total, usedBytes: used ?? 0 };
}

const PRESSURE = Object.freeze({ 1: 'normal', 2: 'aviso', 4: 'critico' });

/** Saída do MAC_BASE → números da Máquina. Lança erro se faltar o essencial. */
export function parseMacBase(text) {
  const map = byKey(text);
  const [load1, load5, load15] = loads(first(map, 'load'));
  const cores = num(first(map, 'cores'));
  const disk = parseDf(first(map, 'disk'));
  if (load1 === null || load1 === undefined || !cores || !disk) throw new Error('leitura do Mac incompleta');
  const freePct = num(first(map, 'memfree'));
  return {
    cpu: { load: [load1, load5, load15], cores },
    mem: {
      totalBytes: num(first(map, 'memtotal')),
      freePct,
      pressure: PRESSURE[num(first(map, 'pressure'))] ?? null,
      swap: parseMacSwap(first(map, 'swap')),
    },
    disk,
    containers: null,
  };
}

/** Saída do LINUX_BASE → números da Máquina. Lança erro se faltar o essencial. */
export function parseLinuxBase(text) {
  const map = byKey(text);
  const [load1, load5, load15] = loads(first(map, 'load'));
  const cores = num(first(map, 'cores'));
  const disk = parseDf(first(map, 'disk'));
  const mem = Object.fromEntries((map.get('mem') ?? []).map((rest) => {
    const [name, kb] = rest.split(/\s+/);
    return [name.replace(':', ''), num(kb) * KB];
  }));
  if (load1 === null || load1 === undefined || !cores || !disk || !mem.MemTotal) throw new Error('leitura da VPS incompleta');
  const containers = num(first(map, 'containers'));
  return {
    cpu: { load: [load1, load5, load15], cores },
    mem: {
      totalBytes: mem.MemTotal,
      freePct: mem.MemAvailable ? Math.round((mem.MemAvailable / mem.MemTotal) * 100) : null,
      pressure: null,
      swap: mem.SwapTotal ? { totalBytes: mem.SwapTotal, usedBytes: mem.SwapTotal - (mem.SwapFree ?? 0) } : null,
    },
    disk,
    containers,
  };
}

const MAX_NOME = 40;

/** Texto que veio da Máquina: sem caracteres de controle, espaços juntos, cortado. Vazio = null. */
function limpo(text) {
  const texto = String(text ?? '').replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim();
  return texto ? texto.slice(0, MAX_NOME).trim() : null;
}

/** Sem o que está entre parênteses ("(bookworm)", "(Skylake, IBRS)"). */
const semParenteses = (text) => text.replace(/\([^)]*\)/g, ' ');

/** "Intel(R) Core(TM) i9-9880H CPU @ 2.30GHz" → "Intel Core i9-9880H"; "AMD EPYC 7763 64-Core Processor" → "AMD EPYC 7763". */
export function nomeDoChip(text) {
  const nome = String(text ?? '')
    .replace(/\((R|TM)\)/gi, '')
    .replace(/@\s*[\d.]+\s*[GM]Hz/gi, ' ')
    .replace(/\b\d+-Core\b/gi, ' ')
    .replace(/\bprocessor\b/gi, ' ');
  return limpo(semParenteses(nome).replace(/\s+CPU\s*$/i, ''));
}

/** "Ubuntu 24.04.1 LTS" → "Ubuntu 24.04"; "Debian GNU/Linux 12 (bookworm)" → "Debian 12". */
export function nomeDoSistema(prettyName) {
  const nome = String(prettyName ?? '').trim().replace(/^(["'])(.*)\1$/, '$2');
  return limpo(semParenteses(nome)
    .replace(/\bGNU\/Linux\b/g, ' ')
    .replace(/\bLTS\b/g, ' ')
    .replace(/\b(\d+\.\d+)\.\d+\b/, '$1'));
}

const sistemaOuNada = (sistema, chip) => (sistema || chip ? { sistema: sistema ?? null, chip: chip ?? null } : null);

/** Saída do MAC_SISTEMA → { sistema: "macOS 15.2", chip: "Apple M3 Pro" }, ou null se nada veio. */
export function parseMacSistema(text) {
  const map = byKey(text);
  const versao = first(map, 'sistema');
  return sistemaOuNada(/^\d+(\.\d+){0,3}$/.test(versao) ? `macOS ${versao}` : null, nomeDoChip(first(map, 'chip')));
}

/** Saída do LINUX_SISTEMA → { sistema: "Ubuntu 24.04", chip: "AMD EPYC 7763" }, ou null se nada veio. */
export function parseLinuxSistema(text) {
  const map = byKey(text);
  return sistemaOuNada(nomeDoSistema(first(map, 'sistema')), nomeDoChip(first(map, 'chip')));
}

/** Separa a saída do detalhe nas seções marcadas com "@nome". */
export function sections(text) {
  const out = {};
  let current = null;
  String(text ?? '').split('\n').forEach((line) => {
    const marker = /^@(\w+)$/.exec(line.trim());
    if (marker) {
      [, current] = marker;
      out[current] = [];
    } else if (current && line.trim()) out[current].push(line);
  });
  return out;
}

/** Linhas do `ps` (pid uid %cpu rss comm) → processos. O comando pode ter espaços: fica com o resto da linha. */
export function parseProcesses(lines) {
  return lines.map((line) => {
    const match = /^\s*(\d+)\s+(\d+)\s+([\d.,]+)\s+(\d+)\s+(.+)$/.exec(line);
    if (!match) return null;
    return { pid: Number(match[1]), uid: Number(match[2]), cpu: num(match[3]) ?? 0, rssBytes: Number(match[4]) * KB, command: match[5].trim() };
  }).filter(Boolean);
}

/** Linhas do `docker stats` ("nome|12.3%|123MiB / 7.6GiB") → containers. */
export function parseContainers(lines) {
  return lines.map((line) => {
    const [name, cpu, usage] = line.split('|');
    if (!name || !/^[\w][\w.-]*$/.test(name.trim())) return null;
    return { name: name.trim(), cpu: num(String(cpu).replace('%', '')) ?? 0, memBytes: parseSize(String(usage).split('/')[0]) ?? 0 };
  }).filter(Boolean);
}

/**
 * Linhas do MAC_LIMPAR / LINUX_LIMPAR → o que cada limpeza libera (bytes) e se a VPS deixa usar root.
 * Docker conta só imagens e cache de build sem uso: volumes nunca entram. O journal vem em bytes (o que sai em 7 dias).
 */
export function parseCleanup(lines) {
  const map = byKey(lines.join('\n'));
  const docker = (map.get('docker') ?? []).reduce((total, rest) => {
    const [type, reclaimable] = rest.split('|');
    return /^(Images|Build Cache)$/.test(type?.trim()) ? total + (parseSize(reclaimable) ?? 0) : total;
  }, 0);
  const hasDocker = map.has('docker');
  const npmKb = num(first(map, 'npm'));
  const aptKb = num(first(map, 'apt'));
  return {
    root: first(map, 'root') || null,
    sizes: {
      ...(npmKb !== null && first(map, 'npm') !== '' && { npm: npmKb * KB }),
      ...(hasDocker && { docker }),
      ...(first(map, 'journal') && { journal: parseSize(first(map, 'journal')) ?? 0 }),
      ...(aptKb !== null && first(map, 'apt') !== '' && { apt: aptKb * KB }),
    },
  };
}
