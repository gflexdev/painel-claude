// Lista compacta (quadro Web-Detalhe): com o detalhe aberto em Quadros ou Agora, a visão vira uma coluna de linhas
// ao lado dele, uma por Sessão, na ordem da Agora. Puro, sem DOM: decide as linhas e quando a lista aparece; o
// lista-compacta-view.js desenha. A ordem vem de agora.js, a ação do cartão (cartao.js), a Situação de aparencia.js.
import { gruposDaAgora, ordemDaAgora } from './agora.js';
import { situacaoDe } from './aparencia.js';
import { acaoDoCartao } from './cartao.js';

/** As visões que viram a lista ao abrir o detalhe; no Mapa e em Famílias o detalhe fica por cima, como antes. */
const VISOES_COM_LISTA = new Set(['quadros', 'agora']);
/** A partir desta largura a lista cabe ao lado do detalhe de 600 px; abaixo, o detalhe ocupa o espaço dela. */
export const LARGURA_DA_LISTA = 1100;
/** Abaixo disto o detalhe é a folha de baixo (detail.js, WIDE). */
const LARGURA_DO_PAINEL = 900;
/** O menu aberto é 180 px mais largo que o trilho (256 contra 76): a lista precisa desse tanto a mais de janela. */
export const FOLGA_DO_MENU_ABERTO = 180;

/**
 * Onde fica o detalhe aberto: 'lista' (a lista compacta ao lado), 'cheio' (o detalhe toma o lugar da visão) ou
 * null (como antes: detalhe fechado, Mapa, Famílias e a folha do celular).
 * @param {{ visao: string, detalheAberto: boolean, largura: number, menuAberto?: boolean }} estado
 * @returns {'lista' | 'cheio' | null}
 */
export function ladoDoDetalhe({ visao, detalheAberto, largura, menuAberto = false }) {
  if (!detalheAberto || !VISOES_COM_LISTA.has(visao) || largura < LARGURA_DO_PAINEL) return null;
  return largura >= LARGURA_DA_LISTA + (menuAberto ? FOLGA_DO_MENU_ABERTO : 0) ? 'lista' : 'cheio';
}

/**
 * As linhas da lista, na ordem em que a Agora as lê (a família junta, no lugar do membro mais urgente).
 * @param {object[]} sessoes as Sessões que a visão mostra
 * @param {{ aberta?: string | null, anterior?: object | null }} opcoes aberta: o id no detalhe; anterior: a
 *   `ordem` do desenho passado (a lista só reordena quando uma Situação muda, como a Agora).
 * @returns {{ ordem: object, linhas: { id, nome, acao, situacao, nivel, aberta }[] }}
 */
export function listaCompacta(sessoes, { aberta = null, anterior = null } = {}) {
  const ordem = ordemDaAgora(sessoes, anterior);
  const membros = gruposDaAgora(sessoes, ordem).flatMap(({ itens }) => itens.flatMap((item) => (
    item.kind === 'single' ? [{ session: item.session, level: 0 }] : item.members
  )));
  const linhas = membros.map(({ session, level }) => Object.freeze({
    id: session.id,
    nome: session.name,
    acao: acaoDoCartao(session),
    situacao: situacaoDe(session),
    nivel: level,
    aberta: session.id === aberta,
  }));
  return Object.freeze({ ordem, linhas: Object.freeze(linhas) });
}
