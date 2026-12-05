// Quadros por projeto (proposta 4): agrupa os itens da grade (sessões soltas e famílias) por projeto e máquina,
// conta as Situações de cada quadro, escolhe a cor do projeto e põe os fixados primeiro. Puro, para os testes e
// para outras telas usarem.
import { ORDEM_DE_URGENCIA, SITUACOES, situacaoDe } from './aparencia.js';

const NO_PROJECT = 'sem projeto';

export const groupKeyOf = (session) => `${session.machine ?? ''}\u0000${session.project || ''}`;

/** As palavras do contador do quadro por Situação (singular, plural): as dos contadores do topo, mais curtas. */
const PALAVRAS_DO_QUADRO = Object.freeze({
  esperando: ['esperando', 'esperando'],
  erro: ['com erro', 'com erro'],
  terminou: ['para ver', 'para ver'],
  rodando: ['rodando', 'rodando'],
  parada: ['parada', 'paradas'],
});

/**
 * Contadores do quadro, na ordem de urgência e só os que não são zero: "1 esperando", "1 para ver", "2 rodando"…
 * Contam pela Situação (aparencia.js), a mesma conta dos contadores do topo e da cor de cada Clawd.
 * @returns {{ situacao: string, n: number, texto: string, corTexto: string }[]}
 */
export function contagensDoQuadro(sessions) {
  const por = new Map();
  sessions.forEach((s) => por.set(situacaoDe(s), (por.get(situacaoDe(s)) ?? 0) + 1));
  return ORDEM_DE_URGENCIA.filter((situacao) => PALAVRAS_DO_QUADRO[situacao] && por.get(situacao))
    .map((situacao) => {
      const n = por.get(situacao);
      const [um, varios] = PALAVRAS_DO_QUADRO[situacao];
      return { situacao, n, texto: `${n} ${n === 1 ? um : varios}`, corTexto: SITUACOES[situacao].corTexto };
    });
}

const contar = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

/** Ao lado do nome do quadro: "2 sessões"; com família, "1 família, 3 sessões" (a família é um cartão só). */
export function totalDoQuadro({ familias = 0, sessoes = 0 }) {
  const total = contar(sessoes, 'sessão', 'sessões');
  return familias ? `${contar(familias, 'família', 'famílias')}, ${total}` : total;
}

/** Quantas cores de projeto há em tokens.css (--cb-projeto-1 a 6). */
export const CORES_DE_PROJETO = 6;

/**
 * A cor do ponto do quadro (1 a 6): a mesma para o mesmo projeto em toda Tela e em todo aparelho, pelo nome.
 * @param {string} nome o projeto
 */
export function corDoProjeto(nome) {
  let soma = 0;
  for (const letra of String(nome ?? '')) soma = (soma * 31 + letra.codePointAt(0)) % 9973;
  return (soma % CORES_DE_PROJETO) + 1;
}

/**
 * Itens da grade (já na ordem de urgência) → quadros por projeto e máquina. Cada item leva `session` (a principal,
 * que decide o projeto) e `sessions` (todas as dele, para a conta). O quadro fica na posição do item mais urgente.
 */
export function groupItems(items) {
  const groups = new Map();
  items.forEach((item) => {
    const key = groupKeyOf(item.session);
    const group = groups.get(key)
      ?? { key, label: item.session.project || NO_PROJECT, machine: item.session.machine ?? '', items: [], sessions: [] };
    groups.set(key, { ...group, items: [...group.items, item], sessions: [...group.sessions, ...item.sessions] });
  });
  return [...groups.values()].map((group) => ({ ...group, contagens: contagensDoQuadro(group.sessions) }));
}

/** Quadros fixados vão para o começo, na ordem em que foram fixados; os outros seguem na ordem de urgência. */
export function pinnedFirst(groups, pinned) {
  const rank = (group) => {
    const index = pinned.indexOf(group.key);
    return index === -1 ? pinned.length : index;
  };
  return groups.map((group, order) => ({ group, order }))
    .sort((a, b) => rank(a.group) - rank(b.group) || a.order - b.order)
    .map(({ group }) => group);
}

/** O que aparece nas visões: as arquivadas no painel ficam de fora, menos quem espera você. */
export function visibleSessions(sessions) {
  return sessions.filter((s) => situacaoDe(s) === 'esperando' || !s.archived);
}
