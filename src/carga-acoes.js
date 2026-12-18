// O que pesa numa Máquina e o que o painel pode fazer nela (ADR 0003). A lista é fechada: limpar disco (comandos
// fixos), encerrar um grupo de processos do próprio usuário no Mac (só pede para fechar, nunca força) e reiniciar um
// container numa VPS. Num Mac remoto (ADR 0011), só limpar o cache do npm. A `nota` de cada limpeza diz o que fica. O que vem da tela é só o id de um item da última leitura; nada dele vira texto de comando.
import { basename } from 'node:path';
import { NVM } from './remoto.js';

const MB = 1e6;
/** Limpeza que libera menos que isto nem aparece. */
const MIN_LIMPEZA_BYTES = 50 * MB;
export const ESPERA_ENCERRAR_MS = 5_000;
export const CONTAINER = /^[\w][\w.-]{0,127}$/;

/** Do sistema (ou a máquina virtual do Docker, que cairia junto): aparecem na lista, mas sem botão. */
const PROTEGIDOS_MAC = new Set(['Máquina virtual', 'Finder', 'Dock', 'SystemUIServer', 'loginwindow', 'WindowManager', 'ControlCenter', 'NotificationCenter', 'Spotlight']);
const CLAUDE_CODE = /\/claude-code\/|\/claude\/versions\/|\/\.local\/bin\/claude$/;
/** A própria leitura não entra na lista do que pesa. */
const SONDA = new Set(['ps', '/bin/ps']);

export const LIMPEZAS = Object.freeze({
  npm: { titulo: 'Cache do npm', nota: 'o que já está instalado (o npm baixa de novo o que precisar)', comandos: ['npm cache clean --force'], tipos: ['mac', 'mac-remoto'], root: false },
  docker: {
    titulo: 'Docker: imagens e cache de build sem uso',
    nota: 'volumes, containers e as imagens que eles usam',
    // -a: o tamanho mostrado é o "Reclaimable" do `docker system df`, que conta toda imagem sem container (com tag ou
    // não); sem -a o prune só apagaria as sem tag, e o botão liberaria quase nada.
    comandos: ['docker image prune -af', 'docker builder prune -af'],
    tipos: ['mac', 'linux'],
    root: false,
  },
  journal: { titulo: 'Logs antigos do sistema', nota: 'a última semana', comandos: ['journalctl --vacuum-time=7d'], tipos: ['linux'], root: true },
  apt: { titulo: 'Cache do apt', nota: 'os pacotes instalados', comandos: ['apt-get clean'], tipos: ['linux'], root: true },
});

/** Nome do grupo de um processo do Mac (o do painel ou um remoto): o app (.app) ou o nome do programa. */
export function nomeDoGrupo(command, tipo) {
  // No Linux o Claude Code aparece com o nome da versão ("2.1.331-ed277cd").
  if (tipo === 'linux') return /^\d+\.\d+\.\d+(?:-\w+)?$/.test(command) || command === 'claude' ? 'Claude Code' : basename(command);
  if (CLAUDE_CODE.test(command) || basename(command) === 'claude') return 'Claude Code';
  const app = /\/([^/]+)\.app(?:\/|$)/.exec(command)?.[1];
  if (app) return app === 'Claude' ? 'Claude (app)' : app;
  if (basename(command) === 'com.apple.Virtualization.VirtualMachine') return 'Máquina virtual';
  return basename(command);
}

function protecao(nome, sistema, tipo) {
  if (tipo !== 'mac') return 'vps';
  if (sistema || PROTEGIDOS_MAC.has(nome)) return 'sistema';
  if (nome === 'Claude Code' || nome === 'Claude (app)') return 'claude';
  return null;
}

/**
 * Processos → grupos (app ou programa), do que mais usa processador para o que menos.
 * No Mac, cada grupo separa o que é seu do que é do sistema; o processo do próprio painel vira um grupo protegido.
 */
export function agrupar(processos, { tipo, ownUid, selfPid }) {
  const grupos = new Map();
  processos.filter((p) => !SONDA.has(p.command)).forEach((p) => {
    const painel = tipo === 'mac' && p.pid === selfPid;
    const nome = painel ? 'Painel Claude' : nomeDoGrupo(p.command, tipo);
    const sistema = tipo === 'mac' && p.uid !== ownUid;
    const id = `${sistema ? 's' : 'u'}:${nome}`;
    const atual = grupos.get(id) ?? { id, nome, sistema, protegido: painel ? 'painel' : protecao(nome, sistema, tipo), n: 0, cpu: 0, memBytes: 0, pids: [] };
    grupos.set(id, { ...atual, n: atual.n + 1, cpu: atual.cpu + p.cpu, memBytes: atual.memBytes + p.rssBytes, pids: [...atual.pids, p.pid] });
  });
  return [...grupos.values()]
    .map((g) => ({ ...g, cpu: Math.round(g.cpu * 10) / 10, podeEncerrar: tipo === 'mac' && g.protegido === null }))
    .sort((a, b) => b.cpu - a.cpu || b.memBytes - a.memBytes);
}

const podeRoot = (root) => root === 'sim' || root === 'sudo';
const comSudo = (comando, def, root) => (def.root && root === 'sudo' ? `sudo -n ${comando}` : comando);
/** Num Mac remoto o npm é o do nvm, que o ssh sem login não carrega. */
const comNode = (comando, tipo) => (tipo === 'mac-remoto' ? `${NVM}${comando}` : comando);

/** Limpezas que valem a pena nesta Máquina, com o quanto cada uma libera e os comandos que rodam. */
export function limpezasDisponiveis(tipo, { root, sizes }) {
  return Object.entries(LIMPEZAS)
    .filter(([id, def]) => def.tipos.includes(tipo) && (sizes[id] ?? 0) >= MIN_LIMPEZA_BYTES && (!def.root || podeRoot(root)))
    .map(([id, def]) => ({ id, titulo: def.titulo, nota: def.nota, bytes: sizes[id], comandos: def.comandos.map((c) => comNode(comSudo(c, def, root), tipo)) }));
}

/** Script da limpeza `id`, só se ela estava na última leitura do detalhe. */
export function scriptDaLimpeza(id, detalhe) {
  const item = detalhe?.limpezas.find((l) => l.id === id);
  if (!item) return null;
  return item.comandos.join(' && ');
}

/** Script para reiniciar um container que estava na última leitura. */
export function scriptDoReinicio(nome, detalhe) {
  if (!CONTAINER.test(nome ?? '') || !detalhe?.containers.some((c) => c.name === nome)) return null;
  return `docker restart '${nome}'`;
}

/**
 * Encerrar no Mac: relê os processos, confere que o grupo ainda é seu e não é protegido, pede para fechar
 * (SIGTERM) e, depois de `esperaMs`, conta quantos ficaram abertos. Nunca manda SIGKILL. `kill` é obrigatório
 * (o servidor passa process.kill) para um teste nunca cair no de verdade.
 * @returns {Promise<{ nome: string, pedidos: number, abertos: number }>}
 */
export async function encerrarGrupo({ alvo, lerProcessos, kill, ownUid, selfPid, esperaMs = ESPERA_ENCERRAR_MS, sleep }) {
  if (typeof kill !== 'function') throw new Error('encerrarGrupo precisa de kill');
  const grupo = agrupar(await lerProcessos(), { tipo: 'mac', ownUid, selfPid }).find((g) => g.id === alvo);
  if (!grupo) throw Object.assign(new Error('esse processo já não está rodando'), { status: 409 });
  if (!grupo.podeEncerrar) throw Object.assign(new Error('esse processo não é encerrado pelo painel'), { status: 403 });
  const pids = grupo.pids.filter((pid) => pid !== selfPid);
  const pedidos = pids.filter((pid) => {
    try {
      kill(pid, 'SIGTERM');
      return true;
    } catch {
      return false;
    }
  });
  await (sleep ?? ((ms) => new Promise((resolve) => { setTimeout(resolve, ms); })))(esperaMs);
  const abertos = pedidos.filter((pid) => {
    try {
      kill(pid, 0);
      return true;
    } catch {
      return false;
    }
  });
  return { nome: grupo.nome, pedidos: pedidos.length, abertos: abertos.length };
}
