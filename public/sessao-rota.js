// O endereço do Detalhe (spec-detalhe, decisão 2): #/sessao/<id>. O link antigo dos Avisos (#sessao=<id>) segue
// valendo e vira este. Puro, sem DOM.

const ROTA = /^#\/sessao\/([\w-]{1,80})$/;

/** O id da Sessão em `#/sessao/<id>`, ou null. */
export const sessaoDaRota = (hash) => ROTA.exec(hash ?? '')?.[1] ?? null;

export const enderecoDaSessao = (id) => `#/sessao/${id}`;

/**
 * A Sessão ao lado na lista compacta (J e K, decisão 12): `passo` 1 é a de baixo, -1 a de cima; nas pontas, nenhuma.
 * Fora da lista (a aberta saiu dela), J vai à primeira e K à última.
 */
export function vizinhaNaLista(ids, atual, passo) {
  const aqui = ids.indexOf(atual);
  if (aqui < 0) return ids.at(passo > 0 ? 0 : -1) ?? null;
  return ids[aqui + passo] ?? null;
}
