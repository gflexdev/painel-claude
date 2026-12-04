// Agora: as Sessões numa lista por urgência, esperando você no topo (no lugar da antiga Grade).
// Puro, sem DOM: decide a ordem e os grupos; o agora-view.js desenha.
import { ORDEM_DE_URGENCIA, SITUACOES, situacaoDe, urgenciaDe } from './aparencia.js';
import { ACTIVITY_WORD } from './format.js';
import { groupFamilies } from './families.js';

/** O título de cada grupo da lista, na ordem de urgência. "Para ver" é o terminou, como nos contadores. */
const TITULOS = Object.freeze({
  esperando: 'Esperando você',
  erro: 'Com erro',
  terminou: 'Para ver',
  rodando: 'Rodando',
  parada: 'Paradas',
  encerrada: 'Encerradas',
});

/** O que decide a ordem: quem está na lista e a Situação de cada um. Nada mais (texto, último evento) conta. */
const chaveDe = (sessoes) => sessoes.map((s) => `${s.id}:${situacaoDe(s)}`).sort().join('|');

/** Mais urgente primeiro; na mesma Situação, quem entrou nela por último; no empate, pelo id (não depende do servidor). */
function comparar(a, b) {
  return urgenciaDe(a) - urgenciaDe(b) || (b.since ?? 0) - (a.since ?? 0) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

/**
 * A ordem da Agora. Para a lista não ficar pulando, ela só muda quando a Situação de alguma Sessão muda (ou uma
 * Sessão chega ou sai): com a mesma chave devolve a `anterior` como está.
 * @param {object[]} sessoes as Sessões que a visão mostra
 * @param {{ chave: string, ids: string[] } | null} anterior o que esta função devolveu no desenho passado
 * @returns {{ chave: string, ids: string[] }}
 */
export function ordemDaAgora(sessoes, anterior = null) {
  const chave = chaveDe(sessoes);
  if (anterior && anterior.chave === chave) return anterior;
  return Object.freeze({ chave, ids: Object.freeze([...sessoes].sort(comparar).map((s) => s.id)) });
}

/**
 * Os grupos da lista, na `ordem` dada. A família fica no lugar do membro mais urgente (a principal na frente, as
 * filhas depois, como em families.js) e entra no grupo da Situação desse membro.
 * @returns {{ situacao: string, titulo: string, itens: object[] }[]} itens de groupFamilies
 */
export function gruposDaAgora(sessoes, ordem) {
  const porId = new Map(sessoes.map((s) => [s.id, s]));
  const ordenadas = ordem.ids.map((id) => porId.get(id)).filter(Boolean);
  const situacaoDoItem = (item) => (item.kind === 'single'
    ? situacaoDe(item.session)
    : ORDEM_DE_URGENCIA[Math.min(...item.members.map((m) => urgenciaDe(m.session)))]);
  const grupos = new Map();
  groupFamilies(ordenadas).forEach((item) => {
    const situacao = situacaoDoItem(item);
    grupos.set(situacao, [...(grupos.get(situacao) ?? []), item]);
  });
  return ORDEM_DE_URGENCIA.filter((situacao) => grupos.has(situacao))
    .map((situacao) => ({ situacao, titulo: TITULOS[situacao], itens: grupos.get(situacao) }));
}

const maiuscula = (texto) => texto.charAt(0).toUpperCase() + texto.slice(1);

/** O verbo do pedido em aberto (o de Subagente também é aprovar). */
const PEDIDO = Object.freeze({ question: 'Responder', plan: 'Aprovar plano' });

/**
 * A palavra da direita na linha: com pedido em aberto, o que fazer (Aprovar, Responder…); terminou, Ver; rodando,
 * a atividade (Na web, Delegando…); senão, a Situação.
 */
export function palavraDaLinha(sessao) {
  const pedido = sessao.permission;
  if (pedido) {
    const verbo = (!pedido.agentType && PEDIDO[pedido.kind]) || 'Aprovar';
    return pedido.count > 1 ? `${verbo} (${pedido.count})` : verbo;
  }
  const situacao = situacaoDe(sessao);
  if (situacao === 'terminou') return 'Ver';
  if (situacao === 'rodando' && ACTIVITY_WORD[sessao.activity]) return maiuscula(ACTIVITY_WORD[sessao.activity]);
  return maiuscula(SITUACOES[situacao].nome);
}
