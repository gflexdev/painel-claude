// public/blocos.js
// Os Blocos das Fichas (#234, GLOSSARY: Bloco, Ficha do cliente; ADR 0013): os fixos, o teto e a conta dos caracteres.
// Puro e dos dois lados: o servidor (src/ficha.js) confere a gravação com a mesma conta que a tela mostra.

/** Cerca de 3 mil caracteres por Ficha: ela vai no começo de toda sessão e encarece cada uma. */
export const TETO_DA_FICHA = 3000;

/** Os Blocos fixos da Ficha do cliente, na ordem em que aparecem. A chave é estável: é ela que o banco guarda. */
export const BLOCOS_DO_CLIENTE = Object.freeze([
  { chave: 'quem-e', titulo: 'Quem é' },
  { chave: 'pessoas', titulo: 'Pessoas' },
  { chave: 'rede', titulo: 'Rede e acesso' },
  { chave: 'bancos', titulo: 'Bancos' },
  { chave: 'regras', titulo: 'Regras do cliente' },
]);

/**
 * As opções do campo Rede do Bloco Rede e acesso (#235): as redes dos Ajustes e internet. A gravada que saiu dos
 * Ajustes continua, marcada, para o campo não mentir (o painel ainda a usa, sem teste).
 * @param {string[]} redes as dos Ajustes
 * @param {string | null} atual a do rascunho; null é internet
 */
export function opcoesDaRede(redes, atual) {
  const marcada = atual ?? 'internet';
  const fora = atual && !redes.includes(atual) ? [atual] : [];
  return [...redes, ...fora, 'internet'].map((valor) => ({
    valor, texto: fora.includes(valor) ? `${valor} (fora dos Ajustes)` : valor, marcada: valor === marcada,
  }));
}

/** 3000 → "3.000". */
export const milhar = (n) => n.toLocaleString('pt-BR');

/** O texto que o Bloco põe na sessão: o texto, o título do Bloco a mais, os nomes do catálogo `db` e a rede. */
export function caracteresDoBloco({ texto = '', titulo = '', bancos = [], rede = null }, fixo) {
  return texto.length + (fixo ? 0 : titulo.length) + bancos.reduce((soma, nome) => soma + nome.length, 0) + (rede?.length ?? 0);
}

/** 'nada' (pensado, não se aplica), 'escrito' ou 'vazio' (ainda não pensado). Internet não é escolha: é a falta dela. */
export function estadoDoBloco({ nada = false, texto = '', bancos = [], rede = null }) {
  if (nada) return 'nada';
  return texto || bancos.length || rede ? 'escrito' : 'vazio';
}

/**
 * Os Blocos gravados → a Ficha que a página mostra: os fixos na ordem (o que falta, vazio), depois os a mais, cada um
 * com o estado e os caracteres, e o total.
 * @param {{ chave: string, titulo?: string, texto?: string, nada?: boolean, bancos?: string[], rede?: string }[]} gravados
 *   a rede do Bloco Rede e acesso vem null quando é internet
 * @param {{ chave: string, titulo: string }[]} fixos
 */
export function fichaParaVer(gravados, fixos) {
  const doFixo = (chave) => gravados.find((b) => b.chave === chave) ?? {};
  const bloco = (gravado, fixo, titulo) => {
    const completo = { texto: '', nada: false, ...gravado, titulo };
    if (completo.chave === 'bancos' || gravado.bancos) completo.bancos = gravado.bancos ?? [];
    if (completo.chave === 'rede') completo.rede = gravado.rede ?? null;
    return { ...completo, fixo, estado: estadoDoBloco(completo), caracteres: caracteresDoBloco(completo, fixo) };
  };
  const blocos = [
    ...fixos.map((f) => bloco({ ...doFixo(f.chave), chave: f.chave }, true, f.titulo)),
    ...gravados.filter((b) => !fixos.some((f) => f.chave === b.chave)).map((b) => bloco(b, false, b.titulo)),
  ];
  return { blocos, caracteres: blocos.reduce((soma, b) => soma + b.caracteres, 0), teto: TETO_DA_FICHA };
}

/** O alto da Ficha: "2.252 de 3.000 caracteres", a barra fina e se passou do teto. */
export function rotuloDoTeto(caracteres, teto = TETO_DA_FICHA) {
  return {
    numero: milhar(caracteres),
    resto: ` de ${milhar(teto)} caracteres`,
    largura: `${Math.min(100, Math.round((caracteres / teto) * 100))}%`,
    passou: caracteres > teto,
  };
}

/** Os caracteres de um rascunho aberto, contados como o servidor contará ("nada específico" não guarda texto). */
function caracteresDoRascunho({ texto = '', titulo = '', bancos = [], rede = null, nada = false }, fixo) {
  return nada ? 0 : caracteresDoBloco({ texto: texto.trim(), titulo: titulo.trim(), bancos, rede }, fixo);
}

/** O que o rascunho muda no total: entra no lugar do que o Bloco tem gravado. */
function diferenca(ficha, chave, rascunho) {
  const gravado = ficha.blocos.find((b) => b.chave === chave);
  return caracteresDoRascunho(rascunho, gravado?.fixo ?? false) - (gravado?.caracteres ?? 0);
}

/**
 * A conta embaixo do Bloco aberto: "Este Bloco: N caracteres · cabem mais M na Ficha", ou quanto passa do teto. Cada
 * Bloco se salva sozinho, então conta só o rascunho dele contra o resto gravado.
 * @param {{ blocos: object[], caracteres: number, teto: number }} ficha a de fichaParaVer
 * @param {string} chave a do Bloco ('novo' é o Bloco a mais que ainda não existe)
 */
export function contaDoBlocoAberto(ficha, chave, rascunho) {
  const gravado = ficha.blocos.find((b) => b.chave === chave);
  const total = ficha.caracteres + diferenca(ficha, chave, rascunho);
  if (total > ficha.teto) return { passa: total - ficha.teto, texto: `Passa do teto em ${milhar(total - ficha.teto)} caracteres.` };
  const doBloco = caracteresDoRascunho(rascunho, gravado?.fixo ?? false);
  return { passa: 0, texto: `Este Bloco: ${milhar(doBloco)} caracteres · cabem mais ${milhar(ficha.teto - total)} na Ficha` };
}

/** O número do alto com o que está aberto, no lugar do gravado. */
export function tetoComRascunhos(ficha, rascunhos) {
  return [...rascunhos].reduce((total, [chave, rascunho]) => total + diferenca(ficha, chave, rascunho), ficha.caracteres);
}

/** Quantos Blocos fixos já foram pensados (escritos ou "nada específico"): o resumo do grupo na lista. */
export function pensadosDaFicha(gravados, fixos) {
  return fichaParaVer(gravados, fixos).blocos.filter((b) => b.fixo && b.estado !== 'vazio').length;
}

/** A cabeça do grupo do Cliente na lista: quantos Blocos fixos já foram pensados. */
export function resumoDaFichaNoGrupo(pensados, fixos = BLOCOS_DO_CLIENTE) {
  return pensados ? `Ficha com ${pensados} de ${fixos.length} Blocos` : 'Ficha ainda vazia';
}
