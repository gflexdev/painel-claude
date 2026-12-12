// Aparência de uma Sessão no painel web: dada a Sessão, a Situação e tudo o que se vê dela.
// Puro (sem DOM): Quadros, detalhe e as próximas visões leem daqui, sem decidir cor ou pose por conta própria.
import { textosDoPedido } from './acoes.js';
import { palavraDaAtividade } from './format.js';

/**
 * As seis Situações, a tabela do plano (docs/redesign/plano.md), a mesma em toda Tela.
 * - cor: anel e cor da Situação; corCorpo: o corpo do Clawd (o mesmo, menos na encerrada, um cinza mais claro);
 * - corTexto: a mesma cor clareada, para letra pequena sobre o céu escuro (os --cb-* de tokens.css batem com estas);
 * - pose: o que o Clawd faz, para quem não distingue a cor;
 * - anel: o anel em volta do Clawd (halo que pulsa, arco que gira, tracejado, cheio ou nenhum).
 */
export const SITUACOES = Object.freeze({
  esperando: Object.freeze({ nome: 'esperando você', cor: '#FF6B7A', corCorpo: '#FF6B7A', corTexto: '#FF8A96', pose: 'acena', anel: 'halo' }),
  rodando: Object.freeze({ nome: 'rodando', cor: '#FFC24D', corCorpo: '#FFC24D', corTexto: '#FFC24D', pose: 'anda', anel: 'gira' }),
  terminou: Object.freeze({ nome: 'terminou', cor: '#7FB2FF', corCorpo: '#7FB2FF', corTexto: '#9FC2FF', pose: 'comemora', anel: 'tracejado' }),
  erro: Object.freeze({ nome: 'erro', cor: '#E070FF', corCorpo: '#E070FF', corTexto: '#E9A0FF', pose: 'treme', anel: 'cheio' }),
  parada: Object.freeze({ nome: 'parada', cor: '#5BD6A0', corCorpo: '#5BD6A0', corTexto: '#7FE0B5', pose: 'dorme', anel: 'cheio' }),
  encerrada: Object.freeze({ nome: 'encerrada', cor: '#5E6280', corCorpo: '#7A7E9E', corTexto: '#9C9FBF', pose: 'apagada', anel: 'nenhum' }),
});

/**
 * Arquivos de cada Situação: loop em vídeo (topo do detalhe, vazio), arte parada e ícone do Aviso.
 * Caminhos literais e inteiros: o painel troca cada um pelo nome versionado ao servir este arquivo (src/pesados.js),
 * e caminho montado por pedaços não seria trocado.
 * O ícone do Aviso é o Clawd da Situação em 192 px (gerado por scripts/gerar-icones.js).
 */
export const ARQUIVOS = Object.freeze({
  esperando: Object.freeze({
    loop: '/pesados/loops/esperando-loop.mp4', arte: '/pesados/situacoes/esperando.jpg', iconeAviso: '/pesados/avisos/esperando.png',
  }),
  rodando: Object.freeze({
    loop: '/pesados/loops/rodando-loop.mp4', arte: '/pesados/situacoes/rodando.jpg', iconeAviso: '/pesados/avisos/rodando.png',
  }),
  terminou: Object.freeze({
    loop: '/pesados/loops/terminou-loop.mp4', arte: '/pesados/situacoes/terminou.jpg', iconeAviso: '/pesados/avisos/terminou.png',
  }),
  erro: Object.freeze({
    loop: '/pesados/loops/erro-loop.mp4', arte: '/pesados/situacoes/erro.jpg', iconeAviso: '/pesados/avisos/erro.png',
  }),
  parada: Object.freeze({
    loop: '/pesados/loops/parada-loop.mp4', arte: '/pesados/situacoes/parada.jpg', iconeAviso: '/pesados/avisos/parada.png',
  }),
  encerrada: Object.freeze({
    loop: '/pesados/loops/encerrada-loop.mp4', arte: '/pesados/situacoes/encerrada.jpg', iconeAviso: '/pesados/avisos/encerrada.png',
  }),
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

/** Quem precisa do dono primeiro: a Agora, e a família no lugar do membro mais urgente seguem esta ordem. */
export const ORDEM_DE_URGENCIA = Object.freeze(['esperando', 'erro', 'terminou', 'rodando', 'parada', 'encerrada']);

const EM_MOVIMENTO = new Set(['esperando', 'erro', 'terminou', 'rodando']);

/** 0 = a mais urgente. */
export const urgenciaDe = (sessao) => ORDEM_DE_URGENCIA.indexOf(situacaoDe(sessao));

/** Para o sort: mais urgente primeiro; empate mantém a ordem de antes. */
export const compararUrgencia = (a, b) => urgenciaDe(a) - urgenciaDe(b);

/** A Sessão que precisa do dono primeiro (no empate, a que veio antes); null sem Sessão. */
export const maisUrgente = (sessoes) =>
  sessoes.reduce((melhor, sessao) => (melhor && compararUrgencia(melhor, sessao) <= 0 ? melhor : sessao), null);

/** Os tipos de etapa (linha-familia.js) que são Sessão; Subagente e decisão (o pedido seu) não são. */
const TIPOS_DE_SESSAO = new Set(['principal', 'filha']);

/**
 * Só Sessão tem Clawd. Um Subagente é um ajudante dentro da Sessão: aparece como texto ou etapa dela, nunca com
 * Clawd próprio. Decide pelo campo explícito `tipo` da etapa, onde Sessões e Subagentes aparecem juntos (a visão
 * Famílias e a folha da família). Quadros, Agora, Mapa e detalhe só recebem Sessões do snapshot.
 * @param {{ tipo?: string } | null} etapa
 */
export const temClawd = (etapa) => TIPOS_DE_SESSAO.has(etapa?.tipo);

/**
 * Tudo o que se vê de uma Sessão.
 * @param {object} sessao a Sessão como vem do snapshot
 */
export function aparenciaDe(sessao) {
  const situacao = situacaoDe(sessao);
  return {
    situacao,
    ...SITUACOES[situacao],
    ...ARQUIVOS[situacao],
    urgencia: ORDEM_DE_URGENCIA.indexOf(situacao),
    // Arquivar tira a Sessão do movimento sem mudar a Situação dela.
    emMovimento: EM_MOVIMENTO.has(situacao) && !sessao.archived,
    // Sem sinal há tempo: a Situação é a última que se soube, mas o anel não gira como se ela estivesse viva.
    semSinal: sessao.stale === true,
  };
}

/**
 * A palavra curta dos Quadros e do Mapa: o que o pedido em aberto pede (com quantos, ou de qual Subagente),
 * "terminou, ver", a atividade de quem está rodando ou a palavra da Situação.
 * @param {object} sessao a Sessão como vem do snapshot
 */
export function palavraCurta(sessao) {
  const pedido = sessao.permission;
  if (pedido) {
    const { verbo } = textosDoPedido(pedido);
    if (pedido.agentType) return `${verbo}, ◇ ${pedido.agentType}`;
    return pedido.count > 1 ? `${verbo} (${pedido.count})` : verbo;
  }
  if (sessao.desligada) return 'desligada';
  if (sessao.stale) return 'sem sinal';
  const situacao = situacaoDe(sessao);
  if (situacao === 'terminou') return 'terminou, ver';
  if (situacao === 'rodando' && sessao.activity) return palavraDaAtividade(sessao) ?? SITUACOES.rodando.nome;
  return SITUACOES[situacao].nome;
}

/** O CB em branco que o Android mostra na barra de notificação: o mesmo em todo Aviso. */
export const BADGE_DO_AVISO = '/pesados/avisos/badge-cb.png';
/** O ícone do app, para o Aviso que não anuncia uma Situação (o de teste). */
const ICONE_DO_APP = '/icon-192.png';

/**
 * A Situação que cada Aviso anuncia, pelo `status` que já vem no payload (ADR 0001, que não muda).
 * Comando em segundo plano: o turno acabou, mas a Sessão continua rodando.
 */
const SITUACAO_DO_AVISO = Object.freeze({ done: 'terminou', error: 'erro', waiting: 'esperando', background: 'rodando', mesa: 'esperando', acao: 'erro' });

/**
 * O que o service worker mostra num Aviso: o Clawd da Situação no ícone, o CB na barra e a arte ao expandir.
 * Status sem Situação (o Aviso de teste, um desconhecido): o ícone do app, sem arte.
 * @param {string | undefined} status o `status` do payload
 */
export function aparenciaDoAviso(status) {
  const situacao = Object.hasOwn(SITUACAO_DO_AVISO, String(status)) ? SITUACAO_DO_AVISO[status] : null;
  if (!situacao) return { situacao: null, icone: ICONE_DO_APP, badge: BADGE_DO_AVISO, imagem: null };
  const { iconeAviso, arte } = ARQUIVOS[situacao];
  return { situacao, icone: iconeAviso, badge: BADGE_DO_AVISO, imagem: arte };
}
