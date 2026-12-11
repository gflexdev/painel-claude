// O flow-actions.mjs do jp falso: só os dois pedidos que a Mesa importa (▶ conferir a Espera), com o texto do jp 0.51.0.
const isPr = (n) => Number.isInteger(n) && n > 0;
const prToCheck = (change) => (isPr(change?.prod) ? change.prod : isPr(change?.hml) ? change.hml : null);

export function checkPrompt(change) {
  const n = prToCheck(change);
  return n === null ? null : `/jp:flow check-wait --pr ${n}`;
}

export function batchCheckPrompt(changes) {
  const list = Array.isArray(changes) ? changes : [];
  const prs = list.map(prToCheck).filter((n) => n !== null);
  if (prs.length === 0) return null;
  if (prs.length === 1) return checkPrompt(list.find((c) => prToCheck(c) !== null));
  return `Confira, uma por vez, a linha que segura cada demanda em Espera, com /jp:flow check-wait: ${prs.map((n) => `--pr ${n}`).join(', ')}. `
    + 'De cada uma, diga o veredito (vale, substituída, entregue por outro caminho ou contradição) e siga para a próxima; '
    + 'as que pedem reescrita ficam para o fim, cada uma com o plano à vista, e só com o meu sim.';
}
