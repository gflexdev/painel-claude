// Nova demanda (e a demanda filha de uma sessão): o pedido que vai para POST /api/demandas e os textos dos cartões
// de máquina (GET /api/escolha). Puro, sem DOM. A sessão nasce no modo escolhido (Livre de partida, public/modos.js)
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
 * @param {{ titulo: string, pedido: string, pasta?: string, maquina?: string, modelo: string, modo: string, pai?: string|null, vigiar: boolean }} campos
 * @returns {{ titulo, pedido, modelo, modo, pasta?, maquina?, parentId?, vigiar?: true }} a filha vai na máquina e na pasta da mãe
 */
export function pedidoDaNovaDemanda({ titulo, pedido, pasta, maquina, modelo, modo, pai = null, vigiar }) {
  return {
    titulo,
    pedido,
    modelo,
    modo,
    ...(pai ? { parentId: pai } : { pasta, ...(maquina && { maquina }) }),
    ...(vigiar === true && { vigiar: true }),
  };
}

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

/** A linha debaixo do Projeto, com o nome da rede em destaque. */
export const partesDaRedeDoProjeto = ({ rede, padrao }) => [
  { texto: 'Rede do projeto: ' },
  { texto: rede, forte: true },
  ...(padrao ? [{ texto: ` (padrão "${padrao}")` }] : []),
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
