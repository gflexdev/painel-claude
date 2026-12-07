// Nova demanda (e a demanda filha de uma sessão): o pedido que vai para POST /api/demandas. Puro, sem DOM.
// A sessão nasce no modo Livre e, com Vigiar ligado, já vigiada (src/actions.js).

/** A chave Vigiar começa ligada a cada vez que a janela abre. */
export const VIGIAR_DE_PARTIDA = true;
export const MODELO_DE_PARTIDA = 'opus';
/** A mesma lista fixa do servidor (src/demandas.js). */
export const MODELOS = Object.freeze([
  Object.freeze({ valor: 'opus', texto: 'Opus' }),
  Object.freeze({ valor: 'sonnet', texto: 'Sonnet' }),
  Object.freeze({ valor: 'haiku', texto: 'Haiku' }),
]);

/**
 * @param {{ titulo: string, pedido: string, pasta?: string, modelo: string, pai?: string|null, vigiar: boolean }} campos
 * @returns {{ titulo: string, pedido: string, modelo: string, pasta?: string, parentId?: string, vigiar?: true }}
 */
export function pedidoDaNovaDemanda({ titulo, pedido, pasta, modelo, pai = null, vigiar }) {
  return {
    titulo,
    pedido,
    modelo,
    ...(pai ? { parentId: pai } : { pasta }),
    ...(vigiar === true && { vigiar: true }),
  };
}

// A pasta de casa (macOS ou Linux) vira "~"; /Users/Shared não é casa de ninguém.
const CASA = /^\/(?:Users\/(?!Shared\/)|home\/)[^/]+(?=\/|$)/;

/**
 * Uma opção de "Pasta do projeto": aparece pelo nome do projeto, com o caminho curto (~/dev/loja-web) como ajuda.
 * O valor é o caminho inteiro, que é o que vai ao servidor como `pasta`.
 * @param {{ path: string, name: string }} projeto um item de GET /api/projects
 * @returns {{ texto: string, valor: string, ajuda: string }}
 */
export function opcaoDaPasta({ path, name }) {
  return { texto: name, valor: path, ajuda: path.replace(CASA, '~') };
}
