// Preferências deste aparelho (localStorage). Sem armazenamento (aba privada, bloqueio), valem só até recarregar.

/** Lê um valor JSON guardado; `fallback` quando não há ou não dá para ler. */
export function readPref(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export function writePref(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* vale só até recarregar */ }
}

/** Lista de textos guardada (ex.: quadros fixados); qualquer outra coisa vira lista vazia. */
export function readList(key) {
  const value = readPref(key, []);
  return Array.isArray(value) ? value.filter((item) => typeof item === 'string') : [];
}

/** Chaves que nenhuma versão lê mais: o estilo do personagem (saiu no #44, ADR 0005: um Clawd só). */
const CHAVES_ANTIGAS = Object.freeze(['painel-claude-agente']);

/** Apaga deste aparelho as preferências que saíram; sem armazenamento, não faz nada. */
export function esquecerPreferenciasAntigas(storage = globalThis.localStorage) {
  CHAVES_ANTIGAS.forEach((chave) => {
    try { storage?.removeItem(chave); } catch { /* sem armazenamento: nada a esquecer */ }
  });
}
