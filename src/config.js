import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { generateVapidKeys, isVapidPair } from './webpush.js';

export const DATA_DIR = process.env.PAINEL_DIR ?? join(homedir(), '.config', 'painel-claude');
export const CONFIG_FILE = join(DATA_DIR, 'config.json');
export const STATE_FILE = join(DATA_DIR, 'state.json');
export const EVENTS_LOG = join(DATA_DIR, 'eventos.log');
export const USAGE_FILE = join(DATA_DIR, 'uso.json');
export const PANEL_FILE = join(DATA_DIR, 'painel.json');
/** Inscrições Web Push dos aparelhos que deram licença para receber Avisos. */
export const DEVICES_FILE = join(DATA_DIR, 'aparelhos.json');

/**
 * Ajustes que deixam o painel agir (grupo 2). Todos começam desligados e só mudam pelo próprio Mac.
 * chat: mandar mensagens às sessões; launch: abrir sessões; closeRemove: fechar e apagar sessões abertas em
 * segundo plano; machines: agir nas Máquinas (limpar disco, encerrar processo no Mac, reiniciar container).
 */
export const FEATURE_KEYS = Object.freeze(['chat', 'launch', 'closeRemove', 'machines']);

/** Nome de uma Máquina no painel e alias do ~/.ssh/config (nunca começa com "-", para o ssh não ler como opção). */
export const MAQUINA_NOME = /^[\w][\w.-]{0,39}$/;
export const SSH_ALIAS = /^[\w][\w.@-]{0,79}$/;
/** O Mac é sempre a primeira Máquina e não entra na lista. */
export const MAC_ID = 'mac';
/** O nome exibido do Mac do painel quando o config.json não diz outro (`nomeLocal`); o id segue `mac`. */
export const NOME_LOCAL_PADRAO = 'Mac';

/** `nomeLocal` do config.json → o nome exibido do Mac do painel (até 40 caracteres, sem controle); vazio é o padrão. */
export function normalizeNomeLocal(raw) {
  const nome = typeof raw === 'string' ? raw.replace(/[\u0000-\u001f\u007f]/g, '').trim() : '';
  return nome && nome.length <= 40 ? nome : NOME_LOCAL_PADRAO;
}

/** A rede de quem não casa com nenhum padrão: não é testada e conta como alcançável. */
export const INTERNET = 'internet';
/** Padrões de partida da rede de cada projeto (spec do PR 2, 3.7). */
export const PADROES_DE_PARTIDA = Object.freeze([
  Object.freeze({ padrao: 'oabrj', rede: 'oab-vpn' }),
  Object.freeze({ padrao: 'onebeat|jaguar|hering', rede: 'onebeat-vpn' }),
]);
const REDE_NOME = /^[\w-]{1,40}$/;
/** Uma palavra do padrão casa com um trecho inteiro do caminho, cortado em / - _ e . (src/redes.js). */
const PALAVRA = /^[a-z0-9]{1,40}$/;
const MAX_PADROES = 20;
const LIMITE_MAX = 50;
// Nome DNS ou IPv4. O host vai para um script de shell (src/redes.js): nada além de letras, números, - e .
const HOST = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/i;

const objeto = (raw) => (raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {});

/** "host:porta" → { host, porta }; null se não for um nome DNS ou IPv4 com porta de 1 a 65535. */
export function hostDeTeste(valor) {
  const partes = typeof valor === 'string' ? valor.trim().match(/^([^:\s]{1,253}):(\d{1,5})$/) : null;
  if (!partes || !HOST.test(partes[1])) return null;
  const porta = Number(partes[2]);
  return porta >= 1 && porta <= 65535 ? { host: partes[1], porta } : null;
}

function normalizePadrao(entrada) {
  if (!entrada || typeof entrada.padrao !== 'string' || !REDE_NOME.test(entrada.rede ?? '')) return null;
  const palavras = entrada.padrao.split('|').map((palavra) => palavra.trim().toLowerCase());
  return palavras.every((palavra) => PALAVRA.test(palavra)) ? Object.freeze({ padrao: palavras.join('|'), rede: entrada.rede }) : null;
}

/** `padroesDeRede` do config.json; sem a chave (nunca gravada), os de partida. */
export function normalizePadroesDeRede(raw) {
  if (raw === undefined) return PADROES_DE_PARTIDA;
  return Object.freeze((Array.isArray(raw) ? raw : []).map(normalizePadrao).filter(Boolean).slice(0, MAX_PADROES));
}

/** `testesDeRede`: { rede: 'host:porta' }, só os válidos; internet nunca é testada. */
export function normalizeTestesDeRede(raw) {
  return Object.freeze(Object.fromEntries(Object.entries(objeto(raw)).flatMap(([rede, valor]) => {
    const alvo = rede !== INTERNET && REDE_NOME.test(rede) ? hostDeTeste(valor) : null;
    return alvo ? [[rede, `${alvo.host}:${alvo.porta}`]] : [];
  })));
}

/** `limiteDeSessoes`: { máquina: 1–50 }; máquina sem valor usa o padrão da escolha (src/escolha-maquina.js). */
export function normalizeLimiteDeSessoes(raw) {
  return Object.freeze(Object.fromEntries(Object.entries(objeto(raw))
    .filter(([maquina, limite]) => MAQUINA_NOME.test(maquina) && Number.isInteger(limite) && limite >= 1 && limite <= LIMITE_MAX)));
}

/** As três chaves da escolha da máquina, validadas (entrada inválida é descartada, como `maquinas`). */
export function normalizeEscolha(raw) {
  const fonte = objeto(raw);
  return Object.freeze({
    padroesDeRede: normalizePadroesDeRede(fonte.padroesDeRede),
    testesDeRede: normalizeTestesDeRede(fonte.testesDeRede),
    limiteDeSessoes: normalizeLimiteDeSessoes(fonte.limiteDeSessoes),
  });
}

/**
 * Lista `maquinas` do config.json → só as entradas válidas, sem repetir nome, na ordem gravada. `so: 'darwin'` marca um
 * Mac remoto (gravado pelo `npm run maquina -- add`, que lê o `uname`); sem ele, a Máquina é Linux.
 */
export function normalizeMaquinas(raw) {
  const seen = new Set([MAC_ID]);
  return Object.freeze((Array.isArray(raw) ? raw : [])
    .filter((m) => m && MAQUINA_NOME.test(m.nome ?? '') && SSH_ALIAS.test(m.ssh ?? ''))
    .filter((m) => !seen.has(m.nome) && seen.add(m.nome))
    .map((m) => Object.freeze({ nome: m.nome, ssh: m.ssh, ...(m.so === 'darwin' && { so: 'darwin' }) })));
}

/** Qualquer coisa → { chat, launch, closeRemove } só com true/false; o que não for `true` vale desligado. */
export function normalizeFeatures(raw) {
  const source = raw && typeof raw === 'object' ? raw : {};
  return Object.freeze(Object.fromEntries(FEATURE_KEYS.map((key) => [key, source[key] === true])));
}

/**
 * Os Ajustes da Auditoria (spec-auditoria, 5): de quantas em quantas horas ela roda e em que modelo. Começa em 3 h no
 * Haiku; sobe para o Sonnet se as issues ficarem rasas.
 */
export const INTERVALOS_DA_AUDITORIA_H = Object.freeze([1, 2, 3, 6, 12, 24]);
export const MODELOS_DA_AUDITORIA = Object.freeze(['claude-haiku-5-5', 'claude-sonnet-5-5']);
export const AUDITORIA_PADRAO = Object.freeze({ intervaloHoras: 3, modelo: MODELOS_DA_AUDITORIA[0] });

/** Qualquer coisa → { intervaloHoras, modelo } das listas acima; o que não estiver nelas volta ao padrão. */
export function normalizeAuditoria(raw) {
  const source = raw && typeof raw === 'object' ? raw : {};
  return Object.freeze({
    intervaloHoras: INTERVALOS_DA_AUDITORIA_H.includes(source.intervaloHoras) ? source.intervaloHoras : AUDITORIA_PADRAO.intervaloHoras,
    modelo: MODELOS_DA_AUDITORIA.includes(source.modelo) ? source.modelo : AUDITORIA_PADRAO.modelo,
  });
}

/**
 * `financas` do config.json (a visão Finanças): o endereço do serviço e as credenciais, todas em texto. Sem uma das
 * quatro (ou com endereço que não seja http/https), vale null e a tela diz como configurar. Nunca vai ao log.
 */
export function normalizeFinancas(raw) {
  const f = objeto(raw);
  const [url, token, accessId, accessSecret] = ['url', 'token', 'accessId', 'accessSecret'].map((k) => (typeof f[k] === 'string' ? f[k].trim() : ''));
  if (!url || !token || !accessId || !accessSecret) return null;
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    return Object.freeze({ url: u.href.replace(/\/+$/, ''), token, accessId, accessSecret });
  } catch {
    return null;
  }
}

// Só o próprio Mac: de fora, só pelo túnel com o Access (ADR 0004). A rede local é opção: `"host": "0.0.0.0"`.
const DEFAULTS = Object.freeze({ port: 7777, host: '127.0.0.1', debug: false });

/** Lê a configuração; na primeira vez gera o token de acesso das telas. */
export function loadConfig() {
  mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
  let stored = {};
  if (existsSync(CONFIG_FILE)) {
    try {
      stored = JSON.parse(readFileSync(CONFIG_FILE, 'utf8'));
    } catch (error) {
      throw new Error(`config inválida em ${CONFIG_FILE}: ${error.message}`);
    }
  }
  const config = { ...DEFAULTS, ...stored, token: stored.token ?? randomBytes(18).toString('base64url') };
  if (!stored.token) writeFileSync(CONFIG_FILE, `${JSON.stringify(config, null, 2)}\n`, { mode: 0o600 });
  return {
    ...config,
    port: Number(process.env.PAINEL_PORT ?? config.port),
    debug: process.env.PAINEL_DEBUG === '1' || config.debug === true,
    features: normalizeFeatures(config.features),
    maquinas: normalizeMaquinas(config.maquinas),
    nomeLocal: normalizeNomeLocal(config.nomeLocal),
    escolha: normalizeEscolha(config),
    auditoria: normalizeAuditoria(config.auditoria),
    financas: normalizeFinancas(config.financas),
  };
}

function readStored() {
  return existsSync(CONFIG_FILE) ? JSON.parse(readFileSync(CONFIG_FILE, 'utf8')) : {};
}

function writeStored(stored) {
  mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
  writeFileSync(`${CONFIG_FILE}.tmp`, `${JSON.stringify(stored, null, 2)}\n`, { mode: 0o600 });
  renameSync(`${CONFIG_FILE}.tmp`, CONFIG_FILE);
}

/**
 * Token da máquina remota (ex.: "vps-dev"), separado do token das telas.
 * Gera um na primeira vez. O `address` da tailnet, de antes do Túnel (ADR 0004), sai na próxima instalação.
 */
export function ensureRemote(name) {
  const stored = readStored();
  const before = stored.remotes?.[name] ?? {};
  const { address: _old, ...current } = before;
  const entry = { ...current, token: current.token ?? randomBytes(32).toString('base64url') };
  if (JSON.stringify(entry) !== JSON.stringify(before)) {
    writeStored({ ...stored, remotes: { ...stored.remotes, [name]: entry } });
  }
  return entry;
}

/**
 * Token do relógio (ADR 0002), separado do token das Telas: só lê a lista do relógio.
 * Gera um na primeira vez. Devolve { token, created }. Vale a partir do próximo início do servidor.
 */
export function ensureWatchToken() {
  const stored = readStored();
  const current = stored.watch?.token;
  if (typeof current === 'string' && current.length >= 32) return { token: current, created: false };
  const token = randomBytes(32).toString('base64url');
  writeStored({ ...stored, watch: { ...stored.watch, token } });
  return { token, created: true };
}

/**
 * Chaves VAPID do Web Push (ADR 0001): geradas na primeira vez e guardadas em `config.json` (0600), como o token
 * das Telas. Trocar as chaves invalida as inscrições dos aparelhos (cada um pede a licença de novo).
 * @returns {{ publicKey: string, privateKey: string }}
 */
export function ensureVapidKeys() {
  const stored = readStored();
  if (isVapidPair(stored.vapid)) return { publicKey: stored.vapid.publicKey, privateKey: stored.vapid.privateKey };
  const keys = generateVapidKeys();
  writeStored({ ...stored, vapid: { ...stored.vapid, ...keys } });
  return keys;
}

/** Apaga o token do relógio: ele deixa de valer no próximo início do servidor. false = não havia. */
export function revokeWatchToken() {
  const stored = readStored();
  if (!stored.watch?.token) return false;
  const { watch: _removed, ...rest } = stored;
  writeStored(rest);
  return true;
}

/** Token do display da bancada (src/bancada.js): gera um na primeira vez, como o do relógio. */
export function ensureBancadaToken() {
  const stored = readStored();
  const current = stored.bancada?.token;
  if (typeof current === 'string' && current.length >= 32) return { token: current, created: false };
  const token = randomBytes(32).toString('base64url');
  writeStored({ ...stored, bancada: { ...stored.bancada, token } });
  return { token, created: true };
}

/** Apaga o token do display: a placa passa a receber 401. false = não havia token. */
export function revokeBancadaToken() {
  const stored = readStored();
  if (!stored.bancada?.token) return false;
  const { bancada: _removed, ...rest } = stored;
  writeStored(rest);
  return true;
}

/** Guarda onde está o `claude` (o serviço do launchd não tem o PATH do terminal). null apaga. */
export function rememberClaudeBin(path) {
  const stored = readStored();
  if ((stored.claudeBin ?? null) === (path ?? null)) return false;
  const { claudeBin: _old, ...rest } = stored;
  writeStored(path ? { ...rest, claudeBin: path } : rest);
  return true;
}

/**
 * Túnel da Cloudflare (ADR 0004): `{ host, team, aud, name, port }` no config.json, sem mexer no resto.
 * O painel abre a porta do túnel no próximo início.
 */
export function saveTunnel(tunnel) {
  const stored = readStored();
  writeStored({ ...stored, tunnel: { ...tunnel } });
}

/** Grava os Ajustes no config.json (sem mexer no resto) e devolve o que ficou valendo. */
export function saveFeatures(features) {
  const next = normalizeFeatures(features);
  const stored = readStored();
  writeStored({ ...stored, features: { ...next } });
  return next;
}

/** Grava os Ajustes da Auditoria no config.json (sem mexer no resto) e devolve o que ficou valendo. */
export function saveAuditoria(auditoria) {
  const next = normalizeAuditoria(auditoria);
  writeStored({ ...readStored(), auditoria: { ...next } });
  return next;
}

/** O Woodpecker da Mesa (src/woodpecker.js): `{ host, token }` em config.json, ou null para tirar. */
export function saveWoodpecker(valor) {
  const { woodpecker: _old, ...rest } = readStored();
  writeStored(valor ? { ...rest, woodpecker: { host: valor.host, token: valor.token } } : rest);
}

/** Substitui as três chaves da escolha da máquina, validadas (chave omitida volta ao padrão), e devolve o que ficou valendo. */
export function saveEscolha(escolha) {
  const next = normalizeEscolha(escolha);
  const stored = readStored();
  writeStored({ ...stored, ...next });
  return next;
}

/** Tira a máquina da lista: o token dela deixa de valer no próximo início do servidor. */
export function removeRemote(name) {
  const stored = readStored();
  if (!stored.remotes?.[name]) return false;
  const { [name]: _removed, ...remotes } = stored.remotes;
  writeStored({ ...stored, remotes });
  return true;
}

/** Põe (ou troca o alias e o sistema de) uma Máquina no fim da lista. Devolve a lista nova. */
export function saveMaquina({ nome, ssh, so }) {
  if (!MAQUINA_NOME.test(nome ?? '') || nome === MAC_ID) throw new Error(`nome de máquina inválido: ${nome}`);
  if (!SSH_ALIAS.test(ssh ?? '')) throw new Error(`alias ssh inválido: ${ssh}`);
  const stored = readStored();
  const current = normalizeMaquinas(stored.maquinas);
  const nova = { nome, ssh, ...(so === 'darwin' && { so }) };
  const maquinas = current.some((m) => m.nome === nome)
    ? current.map((m) => (m.nome === nome ? nova : m))
    : [...current, nova];
  writeStored({ ...stored, maquinas });
  return normalizeMaquinas(maquinas);
}

/** Tira uma Máquina da lista. false = não estava lá. */
export function removeMaquina(nome) {
  const stored = readStored();
  const current = normalizeMaquinas(stored.maquinas);
  if (!current.some((m) => m.nome === nome)) return false;
  writeStored({ ...stored, maquinas: current.filter((m) => m.nome !== nome) });
  return true;
}
