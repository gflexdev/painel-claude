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

/** Hooks só valem do próprio Mac, e não por um proxy que também fale de 127.0.0.1. */
export function isLocalHook(remoteAddress, headers) {
  return LOOPBACK.has(remoteAddress) && !viaProxy(headers);
}
