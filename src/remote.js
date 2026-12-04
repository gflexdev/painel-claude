// Entrada das outras máquinas (ex.: vps-dev): os hooks de lá chegam pela tailnet com um token próprio.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { isTailnetDirect, plainAddress } from './network.js';
import { SESSION_ID, holdPermission, readBody, readHookEvent, sendJson } from './http.js';
import { hookOutput } from './permissions.js';
import { extractMeta, extractSummary, parseLines } from './transcript.js';

export const MACHINE_NAME = /^[a-z0-9][a-z0-9-]{0,31}$/;
const MIN_TOKEN_LENGTH = 24;
const MAX_TURNS = 1_000_000;
export const REMOTE_LIMITS = Object.freeze({
  /** Um Write grande vem inteiro no tool_input. */
  hook: 4 * 1024 * 1024,
  /** O fim do transcript (768 KB) mais as linhas de título. */
  transcript: 1024 * 1024,
});

const digest = (text) => createHash('sha256').update(String(text)).digest();

/**
 * Quem pode falar pela entrada remota: `remotes` = { nome: { token, address? } } do config.json.
 * `check` devolve { status: 200, machine } ou { status: 401 | 403, error }.
 */
export function createRemoteGate(remotes = {}) {
  const machines = Object.entries(remotes ?? {})
    .filter(([name, r]) => MACHINE_NAME.test(name) && typeof r?.token === 'string' && r.token.length >= MIN_TOKEN_LENGTH)
    .map(([name, r]) => ({ name, address: r.address ? plainAddress(r.address) : null, hash: digest(r.token) }));

  return {
    names: machines.map((m) => m.name),
    /**
     * viaTunnel: o pedido entrou pela porta do Túnel, que já conferiu o JWT do Access (a Chave de aparelho da máquina).
     * Aí vale só o token da máquina: não há tailnet nem IP para conferir.
     */
    check(remoteAddress, headers, { viaTunnel = false } = {}) {
      if (!viaTunnel && !isTailnetDirect(remoteAddress, headers)) return { status: 403, error: 'só aceita conexão direta pela tailnet' };
      const header = typeof headers.authorization === 'string' ? headers.authorization : '';
      const given = digest(header.startsWith('Bearer ') ? header.slice(7) : `\0${header}`);
      // Compara com todas as máquinas, sem parar na primeira, para o tempo não dizer qual quase bateu.
      const found = machines.reduce((hit, m) => (timingSafeEqual(given, m.hash) && !hit ? m : hit), null);
      if (!found) return { status: 401, error: 'token inválido' };
      if (!viaTunnel && found.address && found.address !== plainAddress(remoteAddress)) {
        return { status: 403, error: 'endereço não confere com o da máquina' };
      }
      return { status: 200, machine: found.name };
    },
  };
}

/** Título, modelo, contexto e resumo a partir do fim do transcript que a máquina mandou. */
export function summarizeTranscript(text, turns) {
  const entries = parseLines(text);
  return {
    meta: { ...extractMeta(entries), turns: Number.isInteger(turns) && turns > 0 ? turns : null },
    summary: extractSummary(entries),
  };
}

function parseTurns(value) {
  if (value === undefined) return null;
  const turns = Number(value);
  return Number.isInteger(turns) && turns >= 0 && turns <= MAX_TURNS ? turns : null;
}

/**
 * Permissão em fatias (ADR 0003): a Cloudflare corta uma resposta que fica ~125 s sem dado, e um pedido de permissão
 * espera até 570 s. Pelo Túnel, a VPS registra o pedido e pergunta em fatias de até 55 s.
 * abandonAfterMs: sem pergunta da VPS por esse tempo (o diálogo de lá foi respondido, o hook morreu), o pedido sai da
 * tela.
 */
export const REMOTE_POLL = Object.freeze({ maxWaitMs: 55_000, abandonAfterMs: 90_000, sweepMs: 15_000 });
const POLL_ID = /^[\w-]{16,64}$/;

/**
 * Rotas /remote/hook, /remote/permission (segura a conexão; tailnet), /remote/permission/start e
 * /remote/permission/:id (em fatias; Túnel) e /remote/transcript. `handle` devolve false quando o caminho não é dela.
 * isTunnel(req): o pedido entrou pela porta do Túnel.
 */
export function createRemoteRoutes({
  gate, store, permissions, limits = REMOTE_LIMITS, log = () => {}, isTunnel = () => false, poll = {},
}) {
  const pollSettings = { ...REMOTE_POLL, ...poll };
  /** id → { machine, controller, settled, result, lastPollAt, done (Promise) } */
  const polls = new Map();
  const sweep = setInterval(() => {
    const now = Date.now();
    for (const [id, entry] of polls) {
      if (now - entry.lastPollAt > pollSettings.abandonAfterMs) {
        entry.controller.abort();
        polls.delete(id);
      }
    }
  }, pollSettings.sweepMs);
  sweep.unref();

  async function startPermission(req, res, machine) {
    const event = await readHookEvent(req, res, limits.hook);
    if (!event) return;
    if (typeof event.session_id !== 'string' || !SESSION_ID.test(event.session_id)) {
      sendJson(res, 400, { success: false, error: 'session_id inválido' });
      return;
    }
    const result = store.ingest(event, { machine });
    if (result?.conflict) {
      sendJson(res, 409, { success: false, error: 'sessão pertence a outra máquina' });
      return;
    }
    const id = randomBytes(18).toString('base64url');
    const controller = new AbortController();
    const entry = { machine, controller, settled: false, result: null, lastPollAt: Date.now() };
    entry.done = permissions.wait(event, controller.signal).then((decision) => {
      entry.settled = true;
      entry.result = decision;
    });
    polls.set(id, entry);
    sendJson(res, 200, { success: true, data: { id } });
  }

  /** 200 = saída do hook (decidido); 204 = ainda esperando; 410 = acabou sem decisão, ou id que não é desta máquina. */
  async function pollPermission(req, res, machine, id, url) {
    const entry = polls.get(id);
    if (!entry || entry.machine !== machine) {
      sendJson(res, 410, { success: false, error: 'pedido não existe mais' });
      return;
    }
    entry.lastPollAt = Date.now();
    const asked = Number(url.searchParams.get('wait'));
    const waitMs = Math.min(Number.isFinite(asked) && asked > 0 ? asked * 1000 : pollSettings.maxWaitMs, pollSettings.maxWaitMs);
    let timer;
    await Promise.race([entry.done, new Promise((resolve) => { timer = setTimeout(resolve, waitMs); })]);
    clearTimeout(timer);
    entry.lastPollAt = Date.now();
    if (!entry.settled) {
      res.writeHead(204, { 'Cache-Control': 'no-store' });
      res.end();
      return;
    }
    polls.delete(id);
    if (!entry.result) {
      sendJson(res, 410, { success: false, error: 'sem decisão pelo painel' });
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(hookOutput(entry.result)));
  }

  async function hook(req, res, machine, { permission }) {
    const event = await readHookEvent(req, res, limits.hook);
    if (!event) return;
    if (typeof event.session_id !== 'string' || !SESSION_ID.test(event.session_id)) {
      sendJson(res, 400, { success: false, error: 'session_id inválido' });
      return;
    }
    const result = store.ingest(event, { machine });
    if (result?.conflict) {
      sendJson(res, 409, { success: false, error: 'sessão pertence a outra máquina' });
      return;
    }
    if (permission) {
      await holdPermission(res, event, permissions);
      return;
    }
    sendJson(res, 200, { success: true, data: { transcript: result?.wantsTranscript === true } });
  }

  async function transcript(req, res, machine) {
    const id = req.headers['x-painel-session'];
    if (typeof id !== 'string' || !SESSION_ID.test(id)) {
      req.resume();
      sendJson(res, 400, { success: false, error: 'X-Painel-Session inválido' });
      return;
    }
    const text = await readBody(req, limits.transcript);
    const applied = store.applyTranscript(id, machine, summarizeTranscript(text, parseTurns(req.headers['x-painel-turns'])));
    if (!applied) {
      sendJson(res, 404, { success: false, error: 'sessão não encontrada nessa máquina' });
      return;
    }
    sendJson(res, 200, { success: true });
  }

  return {
    async handle(req, res, pathname) {
      if (!pathname.startsWith('/remote/')) return false;
      const pollRoute = pathname.match(/^\/remote\/permission\/([^/]+)$/);
      const isPoll = req.method === 'GET' && pollRoute && pollRoute[1] !== 'start';
      if (req.method !== 'POST' && !isPoll) {
        sendJson(res, 405, { success: false, error: 'método não permitido' });
        return true;
      }
      const access = gate.check(req.socket.remoteAddress ?? '', req.headers, { viaTunnel: isTunnel(req) });
      if (access.status !== 200) {
        req.resume();
        log(`entrada remota recusada (${access.status}) de ${req.socket.remoteAddress}`);
        sendJson(res, access.status, { success: false, error: access.error });
        return true;
      }
      if (isPoll) {
        if (POLL_ID.test(pollRoute[1])) await pollPermission(req, res, access.machine, pollRoute[1], new URL(req.url ?? '/', 'http://painel.local'));
        else sendJson(res, 410, { success: false, error: 'pedido não existe mais' });
      } else if (pathname === '/remote/permission/start') await startPermission(req, res, access.machine);
      else if (pathname === '/remote/hook') await hook(req, res, access.machine, { permission: false });
      else if (pathname === '/remote/permission') await hook(req, res, access.machine, { permission: true });
      else if (pathname === '/remote/transcript') await transcript(req, res, access.machine);
      else sendJson(res, 404, { success: false, error: 'rota não existe' });
      return true;
    },
  };
}
