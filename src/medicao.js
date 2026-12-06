// Medição de um turno pelo `result` do Agent SDK. O `total_cost_usd` e o `modelUsage` são ACUMULADOS desde o
// começo da sessão (o resume continua do total salvo no transcript; um /clear zera a conta), então o turno é a
// diferença para o acumulado anterior. O custo é a estimativa de API do SDK: a conta de verdade é do plano.
export const CAMPOS = Object.freeze(['custo', 'entrada', 'cacheLido', 'cacheGravado', 'saida']);

const numero = (valor) => (Number.isFinite(valor) ? valor : 0);
// Sem isso, 0,35 − 0,3 vira 0,04999999999999999.
export const arredondar = (valor) => Math.round(valor * 1e6) / 1e6;
const zerado = () => Object.fromEntries(CAMPOS.map((campo) => [campo, 0]));

/** Um item do `modelUsage` → os campos do banco. */
function doModelo(uso) {
  return {
    custo: numero(uso?.costUSD),
    entrada: numero(uso?.inputTokens),
    cacheLido: numero(uso?.cacheReadInputTokens),
    cacheGravado: numero(uso?.cacheCreationInputTokens),
    saida: numero(uso?.outputTokens),
  };
}

/** `result` do SDK → { custo, entrada, cacheLido, cacheGravado, saida, porModelo }, tudo acumulado. */
export function retratoDoResult(result) {
  const porModelo = Object.fromEntries(Object.entries(result?.modelUsage ?? {}).map(([modelo, uso]) => [modelo, doModelo(uso)]));
  const tokens = Object.values(porModelo).reduce(
    (soma, item) => Object.fromEntries(CAMPOS.map((campo) => [campo, soma[campo] + item[campo]])),
    zerado(),
  );
  return { ...tokens, custo: numero(result?.total_cost_usd), porModelo };
}

/** O turno: atual − anterior. Sem anterior, ou algum campo menor que antes (zerou): vale o próprio atual. */
export function diferenca(atual, anterior) {
  const zerou = !anterior || CAMPOS.some((campo) => atual[campo] < anterior[campo]);
  return Object.fromEntries(CAMPOS.map((campo) => [campo, arredondar(zerou ? atual[campo] : atual[campo] - anterior[campo])]));
}
