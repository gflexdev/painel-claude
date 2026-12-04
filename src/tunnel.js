// Porta do Túnel (ADR 0003): o `cloudflared` entrega aqui os pedidos feitos ao Endereço do painel. Tudo o que chega
// por ela é "de fora", sem depender de cabeçalho: os hooks, o uso e o pedido de permissão do Mac nunca valem, e os
// Ajustes não mudam (quem pergunta `isTunnel` é o `isLoopback` do servidor). Antes de qualquer rota, o JWT do Access
// é conferido; sem ele, 403.
import { sendJson } from './http.js';

/** O mesmo caminho que o roteador do servidor enxerga (com `.` e `..` resolvidos, sem query nem #). */
export const pathOf = (rawUrl) => new URL(String(rawUrl ?? '/').replace(/^\/{2,}/, '/'), 'http://painel.local').pathname;

/** Rotas que só o próprio Mac usa (hooks e status line). */
const MAC_ONLY = new Set(['/hook', '/usage', '/permission']);

/**
 * @param {{ verifier: { verify: (token: string) => Promise<{ ok: boolean, reason?: string }> },
 *   route: (req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse) => Promise<unknown>,
 *   log?: (line: string) => void }} deps
 */
export function createTunnelEntry({ verifier, route, log = () => {} }) {
  const fromTunnel = new WeakSet();

  return {
    /** O pedido entrou pela porta do Túnel (e passou pelo Access). */
    isTunnel: (req) => fromTunnel.has(req),

    async handle(req, res) {
      const token = req.headers['cf-access-jwt-assertion'];
      const result = await verifier.verify(typeof token === 'string' ? token : '');
      if (!result.ok) {
        req.resume();
        log(`túnel recusou ${req.method} ${String(req.url ?? '').split('?')[0]}: ${result.reason}`);
        return sendJson(res, 403, { success: false, error: 'pedido sem o carimbo do Access' });
      }
      const pathname = pathOf(req.url);
      if (MAC_ONLY.has(pathname)) {
        req.resume();
        return sendJson(res, 403, { success: false, error: 'só aceita isso do próprio Mac' });
      }
      fromTunnel.add(req);
      return route(req, res);
    },
  };
}
