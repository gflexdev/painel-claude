// src/sono.js
// O Mac que dorme (na bateria, com despertares de manutenção de ~45 s a cada 15 min): o timer atrasado dispara no
// despertar com o relógio pulado. Sem isso, o sono parece falha: a leitura que "demorou" 900 s, a máquina que "parou
// de responder", a rodada da Auditoria que "não respondeu em 300 s" (as três de 13/12 foram isso).

/** Folga além do esperado: passou disso, o relógio pulou, o Mac dormiu. */
export const FOLGA_DO_SONO_MS = 60_000;

/** Se o que devia durar no máximo `esperadoMs` levou bem mais, o Mac dormiu no meio. */
export const dormiu = (ms, esperadoMs) => esperadoMs > 0 && ms > esperadoMs + FOLGA_DO_SONO_MS;

/**
 * Para um tique de `intervaloMs`: cada chamada devolve quantos ms o Mac dormiu desde a anterior (0 se não dormiu).
 * @param {{ intervaloMs: number, agora?: () => number }} deps
 */
export function createDespertar({ intervaloMs, agora = Date.now }) {
  let anterior = agora();
  return () => {
    const t = agora();
    const passou = t - anterior;
    anterior = t;
    return dormiu(passou, intervaloMs) ? passou - intervaloMs : 0;
  };
}
