// Conferência do JWT que o Cloudflare Access põe em todo pedido que deixou passar (ADR 0003). O painel confere de
// novo, na porta do Túnel, para não ficar aberto se o Access for desligado ou mal configurado por engano.
// RS256 com as chaves públicas da equipe (https://<equipe>/cdn-cgi/access/certs), só com node:crypto.
import { createPublicKey, verify as verifySignature } from 'node:crypto';

/** Folga para relógios um pouco fora de hora entre o Mac e a Cloudflare. */
const CLOCK_SKEW_S = 60;
/** Busca as chaves de novo no máximo uma vez a cada tanto, mesmo com kid desconhecido a cada pedido. */
const REFETCH_MIN_MS = 60_000;
/** Mesmo sem kid novo, renova as chaves de tempos em tempos (a Cloudflare as gira). */
const CERTS_MAX_AGE_MS = 6 * 60 * 60_000;
const TEAM_HOST = /^[a-z0-9-]+\.cloudflareaccess\.com$/;

const fail = (reason) => ({ ok: false, reason });

function decodePart(part) {
  try {
    return JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
}

/** Busca o JSON das chaves com fetch, sem seguir redirecionamento. */
export async function fetchCertsJson(url) {
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

function keysFrom(json) {
  const keys = new Map();
  for (const jwk of Array.isArray(json?.keys) ? json.keys : []) {
    if (typeof jwk?.kid !== 'string' || jwk.kty !== 'RSA') continue;
    try {
      keys.set(jwk.kid, createPublicKey({ key: jwk, format: 'jwk' }));
    } catch { /* chave estranha: ignora só ela */ }
  }
  return keys;
}

function checkClaims(claims, { issuer, aud, nowS }) {
  const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!audiences.includes(aud)) return 'aud de outro app';
  if (claims.iss !== issuer) return 'iss de outra equipe';
  if (typeof claims.exp !== 'number' || claims.exp + CLOCK_SKEW_S < nowS) return 'JWT vencido';
  if (typeof claims.nbf === 'number' && claims.nbf - CLOCK_SKEW_S > nowS) return 'JWT ainda não vale';
  return null;
}

/**
 * @param {{ team: string, aud: string, fetchCerts?: (url: string) => Promise<unknown>, now?: () => number }} options
 *   team: o domínio da equipe, ex. "minha-equipe.cloudflareaccess.com"; aud: o "Application Audience (AUD) Tag" do app.
 * @returns {{ verify: (token: string) => Promise<{ ok: true, claims: object } | { ok: false, reason: string }> }}
 */
export function createAccessVerifier({ team, aud, fetchCerts = fetchCertsJson, now = Date.now }) {
  if (typeof team !== 'string' || !TEAM_HOST.test(team)) throw new Error('equipe do Access inválida (ex.: minha-equipe.cloudflareaccess.com)');
  if (typeof aud !== 'string' || !aud) throw new Error('aud do app do Access em branco');
  const certsUrl = `https://${team}/cdn-cgi/access/certs`;
  const issuer = `https://${team}`;
  let keys = new Map();
  let fetchedAt = -Infinity;
  let pending = null;

  async function refresh() {
    if (!pending) {
      fetchedAt = now();
      pending = fetchCerts(certsUrl)
        .then((json) => {
          // Lista vazia (resposta estranha da Cloudflare): fica com as chaves de antes em vez de recusar todo mundo.
          const next = keysFrom(json);
          if (next.size) keys = next;
        })
        .finally(() => { pending = null; });
    }
    return pending;
  }

  async function keyFor(kid) {
    // Uma busca em andamento (a primeira, ao abrir o painel com vários pedidos juntos) vale para todos.
    if (pending) await pending.catch(() => {});
    const stale = now() - fetchedAt > CERTS_MAX_AGE_MS;
    const canRefetch = now() - fetchedAt >= REFETCH_MIN_MS;
    if (stale || (!keys.has(kid) && canRefetch)) await refresh();
    return keys.get(kid) ?? null;
  }

  return {
    async verify(token) {
      const parts = typeof token === 'string' ? token.split('.') : [];
      if (parts.length !== 3) return fail('sem JWT do Access');
      const [head, body, signature] = parts;
      const header = decodePart(head);
      const claims = decodePart(body);
      if (!header || !claims) return fail('JWT malformado');
      if (header.alg !== 'RS256' || typeof header.kid !== 'string') return fail('JWT com alg ou kid inesperado');
      let key;
      try {
        key = await keyFor(header.kid);
      } catch (error) {
        return fail(`não consegui buscar as chaves do Access: ${error.message}`);
      }
      if (!key) return fail('kid desconhecido');
      const signed = verifySignature('RSA-SHA256', Buffer.from(`${head}.${body}`), key, Buffer.from(signature, 'base64url'));
      if (!signed) return fail('assinatura não confere');
      const problem = checkClaims(claims, { issuer, aud, nowS: now() / 1000 });
      return problem ? fail(problem) : { ok: true, claims };
    },
  };
}
