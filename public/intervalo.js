// O cabeçalho Range de um pedido de pesado, lido igual no painel (src/pesados.js) e no service worker (sw.js).
// Puro, sem DOM e sem Node: o servidor importa daqui.

/**
 * Lê o cabeçalho Range (um intervalo só, em bytes). Devolve { inicio, fim }, null (sem Range ou de um jeito que não
 * atendemos: serve inteiro) ou 'fora' (intervalo além do arquivo: 416).
 * @param {string | null | undefined} range
 * @param {number} tamanho o tamanho do arquivo, em bytes
 */
export function intervaloPedido(range, tamanho) {
  const partes = /^bytes=(\d*)-(\d*)$/.exec(String(range ?? '').trim());
  if (!partes || (!partes[1] && !partes[2])) return null;
  if (!partes[1]) {
    const sufixo = Number(partes[2]);
    return sufixo === 0 ? 'fora' : { inicio: Math.max(0, tamanho - sufixo), fim: tamanho - 1 };
  }
  const inicio = Number(partes[1]);
  const fim = partes[2] ? Math.min(Number(partes[2]), tamanho - 1) : tamanho - 1;
  return inicio >= tamanho || inicio > fim ? 'fora' : { inicio, fim };
}
