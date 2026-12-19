// Nova demanda (e a demanda filha de uma sessão): o pedido que vai para POST /api/demandas e os textos da janela. A
// Sessão principal abre sempre no Mac do painel (ADR 0014); os textos dos cartões de máquina (GET /api/escolha) ficam
// para o cartão da filha (#243). Puro, sem DOM. A sessão nasce no modo escolhido (Livre de partida, public/modos.js)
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

/** O caminho mostrado debaixo dos cartões: a pasta de casa vira "~". */
export const caminhoCurto = (caminho) => caminho.replace(CASA, '~');

const TEXTO_DA_REDE = Object.freeze({
  alcanca: (rede) => `${rede} alcançável`,
  'nao-alcanca': (rede) => `sem ${rede} agora`,
  'nao-testada': (rede) => `${rede} não testada`,
});

/** A linha da rede no cartão; null para internet (o estado vem null e o cartão não mostra a linha). */
export const textoDaRede = (estado, rede) => TEXTO_DA_REDE[estado]?.(rede) ?? null;

// Os textos com destaque vão em partes ({ texto, forte? }); a tela monta os nós (o texto nunca vira HTML).

/** A linha debaixo do Projeto, com o nome da rede em destaque e de que Ficha ela vem (#235). */
export const partesDaRedeDoProjeto = ({ rede, cliente }) => [
  { texto: 'Rede do projeto: ' },
  { texto: rede, forte: true },
  { texto: cliente ? `, da Ficha do cliente ${cliente}` : ', porque o projeto não tem Cliente' },
];

// "memória alta", "disco alto": a palavra do nível da Carga (src/escolha-maquina.js, textoDaCarga) no fim do resumo.
const NIVEL_ALTO = /^(.* )(alt[ao])$/;

/** A segunda linha do cartão: a ocupação (Carga alta em destaque); o motivo, em alerta, quando o limite ou a Carga tiraram a máquina. */
export function linhaDaCarga({ filtro, motivo, resumo }) {
  if (filtro === 'limite' || filtro === 'carga') return { partes: [{ texto: motivo }], alerta: true };
  const [, antes, nivel] = NIVEL_ALTO.exec(resumo) ?? [];
  return { partes: nivel ? [{ texto: antes }, { texto: nivel, forte: true }] : [{ texto: resumo }], alerta: false };
}

/** A máquina marcada ao abrir: a sugerida; sem sugestão, o Mac (se tem a pasta), senão a primeira. */
export const maquinaDePartida = ({ sugerida, maquinas }) => sugerida ?? maquinas.find((m) => m.id === 'mac')?.id ?? maquinas[0]?.id ?? null;

/** O botão de abrir diz onde: "Abrir no Mac", "Abrir na vps-dev", com "mesmo assim" na filtrada. */
export function textoDoAbrir(maquina) {
  if (!maquina) return 'Abrir demanda';
  return `Abrir ${maquina.id === 'mac' ? 'no' : 'na'} ${maquina.nome}${maquina.elegivel ? '' : ' mesmo assim'}`;
}
