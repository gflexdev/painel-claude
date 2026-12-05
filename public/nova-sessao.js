// Nova sessão (e Nova sessão filha): o pedido que vai para POST /api/sessions. Puro, sem DOM.
// A sessão aberta pelo painel já nasce vigiada: o servidor liga a vigia quando o id dela aparece (src/actions.js).

/** A chave Vigiar começa ligada a cada vez que a janela abre. */
export const VIGIAR_DE_PARTIDA = true;

/**
 * @param {{ prompt: string, nome: string, pasta?: string, pai?: string|null, vigiar: boolean }} campos
 * @returns {{ prompt: string, name: string, cwd?: string, parentId?: string, vigiar?: true }}
 */
export function pedidoDaNovaSessao({ prompt, nome, pasta, pai = null, vigiar }) {
  return {
    prompt,
    name: nome,
    ...(pai ? { parentId: pai } : { cwd: pasta }),
    ...(vigiar === true && { vigiar: true }),
  };
}
