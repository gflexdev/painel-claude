// Token próprio do display da bancada (Guition), como o do relógio (ADR 0002/0003): vale só nas rotas que a placa
// usa e só no cabeçalho. Se a placa se perder, revoga-se este token sem trocar o das outras Telas.
//   node scripts/bancada.js token | revogar | acesso <arquivo.h>
import { bearerOf, tokenMatches } from './tokens.js';

const SESSION = '[\\w-]{1,80}';
/** O que a placa faz: ler as sessões (SSE, lista, detalhe) e a Carga, decidir pedidos, marcar como vista, vigiar e arquivar. */
const DISPLAY_ROUTES = Object.freeze([
  ['GET', /^\/api\/stream$/],
  ['GET', /^\/api\/sessions$/],
  ['GET', new RegExp(`^/api/sessions/${SESSION}$`)],
  ['POST', new RegExp(`^/api/permissions/${SESSION}$`)],
  ['POST', new RegExp(`^/api/sessions/${SESSION}/(seen|watch|unwatch|archive)$`)],
  // Só o resumo da Carga (o chip e a página do display); abrir uma Máquina e agir nela continuam só das Telas.
  ['GET', /^\/api\/carga$/],
]);

/** A rota é uma das que o display usa. */
export const isDisplayRoute = (method, pathname) => DISPLAY_ROUTES.some(([m, re]) => m === method && re.test(pathname));

/**
 * Troca o `hasToken` das Telas por um que aceita também o token do display nas rotas dele.
 * @param {{ hasScreenToken: (req: object, url: URL, opts?: object) => boolean, bancadaToken: () => string | null }} deps
 */
export function createDisplayCheck({ hasScreenToken, bancadaToken }) {
  return (req, url, opts = {}) => hasScreenToken(req, url, opts)
    || (isDisplayRoute(req.method, url.pathname) && tokenMatches(bearerOf(req), bancadaToken()));
}
