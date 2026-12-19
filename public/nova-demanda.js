// Nova demanda (e a demanda filha de uma sessão): o pedido que vai para POST /api/demandas e os textos da janela. A
// Sessão principal abre sempre no Mac do painel (ADR 0014); o cartão de Máquina é o da filha (public/cartao-maquina.js).
// Puro, sem DOM. A sessão nasce no modo escolhido (Livre de partida, public/modos.js)
// e, com Vigiar ligado, já vigiada.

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
 * @param {{ titulo: string, pedido: string, pasta?: string, modelo: string, modo: string, pai?: string|null, vigiar: boolean, spec?: string }} campos
 *   `pasta`: a do projeto no Mac do painel; `spec`: a issue `dono/repo#N` (#250), o servidor confere
 * @returns {{ titulo, pedido, modelo, modo, pasta?, parentId?, vigiar?: true, spec?: string }} a filha vai na máquina e na pasta da mãe
 */
export function pedidoDaNovaDemanda({ titulo, pedido, pasta, modelo, modo, pai = null, vigiar, spec = '' }) {
  return {
    titulo,
    pedido,
    modelo,
    modo,
    ...(pai ? { parentId: pai } : { pasta }),
    ...(vigiar === true && { vigiar: true }),
    ...(spec.trim() && { spec: spec.trim() }),
  };
}

const FILHAS = ' As filhas abrem onde você escolher, quando a principal propuser ou você pedir.';

/** A linha neutra no lugar da Máquina: onde a principal abre (`mac`, o nomeLocal) e, pelo modo, em worktree ou no clone. */
export const partesDeOnde = ({ mac, modo }) => [
  { texto: 'A Sessão principal abre no ' },
  { texto: mac, forte: true },
  { texto: `, o Mac do painel, ${modo === 'livre' ? 'num worktree novo a partir da branch padrão do GitHub' : 'lendo no clone, sem worktree'}.${FILHAS}` },
];

/** O projeto sem pasta no Mac do painel: a principal não tem onde abrir. */
export const avisoSemPastaNoMac = (nome, mac) => `O ${nome} não tem pasta no ${mac}, e a Sessão principal abre lá. Cadastre a pasta para abrir a demanda.`;

// A pasta de casa (macOS ou Linux) vira "~"; /Users/Shared não é casa de ninguém.
const CASA = /^\/(?:Users\/(?!Shared\/)|home\/)[^/]+(?=\/|$)/;

/** O caminho curto (as Sobras, #246): a pasta de casa vira "~". */
export const caminhoCurto = (caminho) => caminho.replace(CASA, '~');

// Os textos com destaque vão em partes ({ texto, forte? }); a tela monta os nós (o texto nunca vira HTML).

/** A linha debaixo do Projeto, com o nome da rede em destaque e de que Ficha ela vem (#235). */
export const partesDaRedeDoProjeto = ({ rede, cliente }) => [
  { texto: 'Rede do projeto: ' },
  { texto: rede, forte: true },
  { texto: cliente ? `, da Ficha do cliente ${cliente}` : ', porque o projeto não tem Cliente' },
];
