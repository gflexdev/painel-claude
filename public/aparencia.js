// Aparência de uma Sessão no painel web: dada a Sessão, a Situação e tudo o que se vê dela.
// Puro (sem DOM): Quadros, detalhe e as próximas visões leem daqui, sem decidir cor ou pose por conta própria.

/** Onde o painel serve a arte das Situações (loops, artes paradas e ícones dos Avisos). */
const ARTE = '/arte';

/**
 * As seis Situações, a tabela do plano (docs/redesign/plano.md), a mesma em toda Tela.
 * - cor: corpo do Clawd e anel; corTexto: a mesma cor clareada, para texto sobre o céu escuro;
 * - pose: o que o Clawd faz, para quem não distingue a cor;
 * - anel: o anel em volta do Clawd (halo que pulsa, arco que gira, tracejado, cheio ou nenhum).
 */
export const SITUACOES = Object.freeze({
  esperando: Object.freeze({ nome: 'esperando você', cor: '#FF6B7A', corTexto: '#FF8A96', pose: 'acena', anel: 'halo' }),
  rodando: Object.freeze({ nome: 'rodando', cor: '#FFC24D', corTexto: '#FFC24D', pose: 'anda', anel: 'gira' }),
  terminou: Object.freeze({ nome: 'terminou', cor: '#7FB2FF', corTexto: '#9FC2FF', pose: 'comemora', anel: 'tracejado' }),
  erro: Object.freeze({ nome: 'erro', cor: '#E070FF', corTexto: '#E9A0FF', pose: 'treme', anel: 'cheio' }),
  parada: Object.freeze({ nome: 'parada', cor: '#5BD6A0', corTexto: '#7FE0B5', pose: 'dorme', anel: 'cheio' }),
  encerrada: Object.freeze({ nome: 'encerrada', cor: '#5E6280', corTexto: '#9C9FBF', pose: 'apagada', anel: 'nenhum' }),
});

/** Arquivos da Situação: loop em vídeo (topo do detalhe, vazio), arte parada e ícone do Aviso. */
const arquivosDe = (situacao) => ({
  loop: `${ARTE}/loops/${situacao}-loop.mp4`,
  arte: `${ARTE}/situacoes/${situacao}.jpg`,
  iconeAviso: `${ARTE}/avisos/clawd-${situacao}-192.png`,
});

/** status da Sessão → Situação. */
const POR_STATUS = Object.freeze({
  working: 'rodando',
  waiting: 'esperando',
  error: 'erro',
  ended: 'encerrada',
});

/**
 * A Situação da Sessão.
 * @param {{ status?: string, unseen?: boolean }} sessao
 */
export function situacaoDe(sessao) {
  // Um pedido em aberto (permissão, pergunta, plano, também o de um Subagente) é sempre esperando você.
  if (sessao.permission) return 'esperando';
  if (sessao.status === 'idle') return sessao.unseen ? 'terminou' : 'parada';
  return POR_STATUS[sessao.status] ?? 'parada';
}

/** Quem precisa do dono primeiro: a Agora, a família no lugar do membro mais urgente e o widget seguem esta ordem. */
export const ORDEM_DE_URGENCIA = Object.freeze(['esperando', 'erro', 'terminou', 'rodando', 'parada', 'encerrada']);

const EM_MOVIMENTO = new Set(['esperando', 'erro', 'terminou', 'rodando']);

/** 0 = a mais urgente. */
export const urgenciaDe = (sessao) => ORDEM_DE_URGENCIA.indexOf(situacaoDe(sessao));

/** Para o sort: mais urgente primeiro; empate mantém a ordem de antes. */
export const compararUrgencia = (a, b) => urgenciaDe(a) - urgenciaDe(b);

/**
 * Só Sessão tem Clawd. Um Subagente (os itens de `session.subagents`, que trazem o `type` do agente) é um
 * ajudante dentro da Sessão: aparece como texto ou etapa dela, nunca com Clawd próprio.
 */
export const temClawd = (item) => Boolean(item) && !('type' in item);

/**
 * Tudo o que se vê de uma Sessão.
 * @param {object} sessao a Sessão como vem do snapshot
 */
export function aparenciaDe(sessao) {
  const situacao = situacaoDe(sessao);
  return {
    situacao,
    ...SITUACOES[situacao],
    ...arquivosDe(situacao),
    urgencia: ORDEM_DE_URGENCIA.indexOf(situacao),
    // Arquivar tira a Sessão do movimento sem mudar a Situação dela.
    emMovimento: EM_MOVIMENTO.has(situacao) && !sessao.archived,
  };
}
