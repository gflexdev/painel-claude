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

// A pasta de casa (macOS ou Linux) vira "~"; /Users/Shared não é casa de ninguém.
const CASA = /^\/(?:Users\/(?!Shared\/)|home\/)[^/]+(?=\/|$)/;

/**
 * Uma opção de "Pasta do projeto": aparece pelo nome do projeto, com o caminho curto (~/dev/loja-web) como ajuda.
 * O valor é o caminho inteiro, que é o que vai ao servidor como `cwd`.
 * @param {{ path: string, name: string }} projeto um item de GET /api/projects
 * @returns {{ texto: string, valor: string, ajuda: string }}
 */
export function opcaoDaPasta({ path, name }) {
  return { texto: name, valor: path, ajuda: path.replace(CASA, '~') };
}
