// Contadores do topo: quantas sessões estão em cada Situação. Puro, sem DOM.
// A Situação e a cor vêm do módulo de aparência, a mesma conta que pinta cada Clawd: o contador nunca discorda do quadro.
import { ORDEM_DE_URGENCIA, SITUACOES, situacaoDe } from './aparencia.js';

/**
 * As palavras de cada contador (singular, plural). "para ver" é o rótulo curto de terminou, o de fila (quadro "Textos").
 * Encerrada fica de fora: não está em movimento nem pede nada.
 * `sempre`: aparece mesmo zerado (o zero também informa); erro só aparece quando tem.
 */
const CONTADORES = Object.freeze({
  // No celular os quatro dividem a largura: "esperando você" quebraria em duas linhas (quadro Cel-Lista).
  esperando: Object.freeze({ rotulo: ['esperando você', 'esperando você'], curto: ['esperando', 'esperando'], sempre: true }),
  erro: Object.freeze({ rotulo: ['com erro', 'com erro'], sempre: false }),
  terminou: Object.freeze({ rotulo: ['para ver', 'para ver'], sempre: true }),
  rodando: Object.freeze({ rotulo: ['rodando', 'rodando'], sempre: true }),
  parada: Object.freeze({ rotulo: ['parada', 'paradas'], sempre: true }),
});

/**
 * Os contadores do topo, na ordem de urgência.
 * @param {object[]} sessoes as sessões que a visão mostra (as mesmas da lista)
 * @returns {{ situacao: string, n: number, rotulo: string, rotuloCurto: string, cor: string, corTexto: string, visivel: boolean }[]}
 */
export function contadoresDoTopo(sessoes) {
  const por = new Map();
  sessoes.forEach((sessao) => {
    const situacao = situacaoDe(sessao);
    por.set(situacao, (por.get(situacao) ?? 0) + 1);
  });
  return ORDEM_DE_URGENCIA.filter((situacao) => CONTADORES[situacao]).map((situacao) => {
    const n = por.get(situacao) ?? 0;
    const { rotulo, curto = rotulo, sempre } = CONTADORES[situacao];
    const { cor, corTexto } = SITUACOES[situacao];
    const forma = n === 1 ? 0 : 1;
    return { situacao, n, rotulo: rotulo[forma], rotuloCurto: curto[forma], cor, corTexto, visivel: sempre || n > 0 };
  });
}
