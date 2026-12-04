// Nível da Carga (GLOSSARY: Carga, Sem leitura). Contas puras, sem ler nada.
//   processador: carga de 1 min ÷ núcleos   ≥ 1,5× alta   ≥ 3× crítica
//   memória:     Mac pela pressão do macOS (aviso = alta, crítico = crítica); VPS pela % livre  < 15% alta  < 5% crítica
//   disco:       livre < 15% ou < 20 GB alta;  < 5% ou < 5 GB crítica
// A Carga da Máquina é a pior das três. Swap aparece, mas não muda o nível.

export const NIVEIS = Object.freeze(['normal', 'alta', 'critica']);
export const SEM_LEITURA = 'sem-leitura';

const GB = 1e9;
const RANK = Object.freeze({ normal: 0, alta: 2, [SEM_LEITURA]: 2, critica: 3 });

export const LIMITES = Object.freeze({
  cpu: { alta: 1.5, critica: 3 },
  memLivrePct: { alta: 15, critica: 5 },
  discoPct: { alta: 15, critica: 5 },
  discoBytes: { alta: 20 * GB, critica: 5 * GB },
});

const worse = (a, b) => (RANK[b] > RANK[a] ? b : a);

export function cpuNivel(ratio) {
  if (ratio >= LIMITES.cpu.critica) return 'critica';
  if (ratio >= LIMITES.cpu.alta) return 'alta';
  return 'normal';
}

export function memNivel({ pressure, freePct }) {
  if (pressure === 'critico') return 'critica';
  if (pressure === 'aviso') return 'alta';
  if (pressure || freePct === null || freePct === undefined) return 'normal';
  if (freePct < LIMITES.memLivrePct.critica) return 'critica';
  if (freePct < LIMITES.memLivrePct.alta) return 'alta';
  return 'normal';
}

export function discoNivel({ freeBytes, totalBytes }) {
  const pct = (freeBytes / totalBytes) * 100;
  if (pct < LIMITES.discoPct.critica || freeBytes < LIMITES.discoBytes.critica) return 'critica';
  if (pct < LIMITES.discoPct.alta || freeBytes < LIMITES.discoBytes.alta) return 'alta';
  return 'normal';
}

/** Números lidos → as três medidas com nível, e o nível da Máquina (a pior). */
export function avaliar(leitura) {
  const ratio = leitura.cpu.load[0] / leitura.cpu.cores;
  const medidas = {
    cpu: { ...leitura.cpu, ratio: Math.round(ratio * 100) / 100, nivel: cpuNivel(ratio) },
    mem: { ...leitura.mem, nivel: memNivel(leitura.mem) },
    disco: { ...leitura.disk, nivel: discoNivel(leitura.disk) },
    model: leitura.model ?? null,
    containers: leitura.containers ?? null,
  };
  const nivel = [medidas.cpu.nivel, medidas.mem.nivel, medidas.disco.nivel].reduce(worse, 'normal');
  return { nivel, medidas };
}

/** Qual medida puxou o nível da Máquina (a primeira pior, na ordem processador, memória, disco). */
export function medidaPior(medidas) {
  return ['cpu', 'mem', 'disco'].reduce((best, key) => (RANK[medidas[key].nivel] > RANK[medidas[best].nivel] ? key : best), 'cpu');
}

/**
 * A pior Máquina, para o medidor do topo. Sem leitura pesa como alta, mas uma alta de verdade ganha dela
 * no empate (tem número para mostrar). Em empate de nível, fica a primeira da lista (o Mac vem primeiro).
 */
export function pior(maquinas) {
  return maquinas.reduce((best, m) => {
    if (!best) return m;
    if (RANK[m.nivel] > RANK[best.nivel]) return m;
    if (RANK[m.nivel] === RANK[best.nivel] && best.nivel === SEM_LEITURA && m.nivel === 'alta') return m;
    return best;
  }, null);
}
