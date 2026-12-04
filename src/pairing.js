// Parear um aparelho pelo painel do Mac (plano do acesso de fora, parte 2): o painel aberto no próprio Mac pede um
// código de uso único, que vale 5 minutos, e mostra o QR de https://<Endereço do painel>/parear.html#<código>. O
// celular troca o código pelo token das Telas. O código vai depois do #, que não sai do navegador (nem para os logs da
// Cloudflare), e nunca é escrito no log. Uma foto do QR tirada depois não serve para nada.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { readBody, sendJson } from './http.js';

export const PAIRING_TTL_MS = 5 * 60_000;
/**
 * Trocas erradas por minuto antes de segurar as trocas (o código tem 128 bits; isto é só para não deixar chutar à
 * vontade). Errar não mata o código: quem chuta não derruba o QR que o dono acabou de mostrar.
 */
const MAX_FAILURES_PER_WINDOW = 10;
const FAILURE_WINDOW_MS = 60_000;
const MAX_BODY = 1024;

const digest = (text) => createHash('sha256').update(String(text)).digest();

/**
 * @param {{ token: string, host?: string, now?: () => number, random?: () => string }} options
 *   host: o Endereço do painel, sem https:// (config.json → tunnel.host).
 */
export function createPairing({ token, host = '', now = Date.now, random = () => randomBytes(16).toString('base64url') }) {
  let current = null;
  let failures = [];
  let pairedAt = null;
  const recentFailures = () => failures.filter((at) => now() - at < FAILURE_WINDOW_MS);

  const alive = () => current !== null && now() <= current.expiresAt;

  return {
    start() {
      if (!host) throw new Error('sem Endereço do painel (config.json → tunnel.host)');
      const code = random();
      current = { hash: digest(code), expiresAt: now() + PAIRING_TTL_MS };
      pairedAt = null;
      return { url: `https://${host}/parear.html#${code}`, expiresAt: current.expiresAt };
    },

    status: () => (alive() ? { pending: true, expiresAt: current.expiresAt, pairedAt } : { pending: false, pairedAt }),

    /** Erros demais no último minuto: as trocas ficam seguradas até a janela passar. */
    limited: () => recentFailures().length >= MAX_FAILURES_PER_WINDOW,

    /** Devolve o token das Telas, ou null (código errado, vencido, já usado ou nenhum pedido). */
    redeem(code) {
      const ok = alive() && typeof code === 'string' && code !== '' && timingSafeEqual(digest(code), current.hash);
      if (!ok) {
        if (!alive()) current = null;
        failures = [...recentFailures(), now()];
        return null;
      }
      current = null;
      pairedAt = now();
      return token;
    },
  };
}

/**
 * Rotas: POST /api/parear/novo e GET /api/parear/estado (só no próprio Mac, com o token das Telas no cabeçalho) e
 * POST /api/parear (o celular, sem token: o código é a credencial). `handle` devolve false quando a rota não é dela.
 */
export function createPairingRoutes({ pairing, isLoopback, hasToken, log = () => {} }) {
  async function redeem(req, res) {
    let code = '';
    try {
      code = JSON.parse(await readBody(req, MAX_BODY))?.code;
    } catch {
      return sendJson(res, 400, { success: false, error: 'corpo inválido' });
    }
    if (pairing.limited()) {
      log('pareamento segurado: trocas erradas demais no último minuto');
      return sendJson(res, 429, { success: false, error: 'tentativas demais; espere um minuto' });
    }
    const token = pairing.redeem(code);
    if (!token) {
      log('pareamento recusado (código errado, vencido ou já usado)');
      return sendJson(res, 410, { success: false, error: 'esse código venceu ou já foi usado; gere outro no painel do Mac' });
    }
    log('aparelho pareado pelo QR do painel do Mac');
    return sendJson(res, 200, { success: true, data: { token } });
  }

  return {
    async handle(req, res, url) {
      const { pathname } = url;
      if (req.method === 'POST' && pathname === '/api/parear') {
        await redeem(req, res);
        return true;
      }
      const isNew = req.method === 'POST' && pathname === '/api/parear/novo';
      const isStatus = req.method === 'GET' && pathname === '/api/parear/estado';
      if (!isNew && !isStatus) return false;
      req.resume();
      if (!hasToken(req, url, { headerOnly: true })) {
        sendJson(res, 401, { success: false, error: 'token inválido' });
        return true;
      }
      if (!isLoopback(req)) {
        sendJson(res, 403, { success: false, error: 'para parear um aparelho, abra o painel no Mac' });
        return true;
      }
      if (isStatus) {
        sendJson(res, 200, { success: true, data: pairing.status() });
        return true;
      }
      try {
        sendJson(res, 200, { success: true, data: pairing.start() });
      } catch (error) {
        sendJson(res, 409, { success: false, error: error.message });
      }
      return true;
    },
  };
}
