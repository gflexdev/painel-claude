/**
 * Cabeçalhos que um proxy (o Túnel da Cloudflare, o `tailscale serve` de antes) acrescenta: com eles, o pedido não
 * veio direto da máquina.
 */
export const PROXY_HEADERS = Object.freeze([
  'x-forwarded-for', 'forwarded', 'tailscale-user-login', 'x-forwarded-proto',
  'cf-connecting-ip', 'cf-ray', 'cf-access-jwt-assertion',
]);
const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const viaProxy = (headers) => PROXY_HEADERS.some((name) => headers[name] !== undefined);

/**
 * O navegador sempre manda `Origin` ou `Sec-Fetch-Site`; o curl dos hooks nunca. Uma página aberta no Mac (qualquer
 * site) também fala de 127.0.0.1: com isto ela não se passa por hook.
 */
export const fromBrowser = (headers) => headers.origin !== undefined || headers['sec-fetch-site'] !== undefined;

/** Hooks só valem do próprio Mac, e não por um proxy que também fale de 127.0.0.1. */
export function isLocalHook(remoteAddress, headers) {
  return LOOPBACK.has(remoteAddress) && !viaProxy(headers);
}
