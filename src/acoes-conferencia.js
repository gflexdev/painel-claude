// src/acoes-conferencia.js
// A conferência das Ações no Dev-flow (spec da Mesa com Ações, 3.3): transforma as leituras em fatos da máquina de
// estado (src/acoes.js). Lê as Sessões de passo, os rascunhos de cada máquina e o `events <pr>` no Mac. Com uma Ação
// executando, a Raia dela é lida a cada 1 min; confirmando, a cada 30 s. As leituras de uma Raia vão juntas, uma Raia
// por vez, uma só para todas as Ações dela. Sem Ação ativa, nada roda aqui.
import { eventosDaSaida, rascunhosDaSaida } from './mesa-plugin.js';
import { chave } from './projetos.js';
import { relogio } from './acoes.js';

const MIN = 60_000;
export const RITMO = Object.freeze({ executando: MIN, confirmando: 30_000 });

/** O review publicado (aprovado ou pedindo mudança) aparece no Dev-flow como estes eventos, no PR de review. */
export const EVENTOS_DE_REVIEW = Object.freeze(['review', 'approved']);
/** A folga entre o relógio do Dev-flow e o do painel: um evento até 1 min antes do pedido ainda é dele. */
const FOLGA_MS = 60_000;
const reviewDepois = (acao, eventos) => eventos.some((e) => EVENTOS_DE_REVIEW.includes(e.tipo) && e.em >= acao.pedidaEm - FOLGA_MS);
const passoVivo = (passos, pr) => passos.some((p) => p.passo === 'review' && p.pr === pr);
/** A Ação precisa dos eventos do PR dela nesta leitura? O review só depois de o passo sumir. */
export const pedeEventos = (acao, passos) => acao.tipo === 'publicar_review' || (acao.tipo === 'review' && !passoVivo(passos, acao.changes[0].pr));

/**
 * O que a leitura diz de uma Ação, ou null. `eventos` são os do PR da Ação (`events <pr>`).
 * - review (3.2): a Sessão de passo `review` do PR sumiu, com o rascunho na lista da máquina ou um evento de review
 *   depois do pedido (o review publicado direto na sessão). O pedido recusa o review que já tem rascunho, então o
 *   rascunho é desta Ação. Executando, isso fecha a sessão; confirmando, confirma a Change. A sessão encerrada sem
 *   passo, rascunho nem evento é Divergência (`semRascunho`).
 * - publicar_review: o evento de review depois do pedido; pelo ▶, a sessão encerrada sem ele vai a confirmando, onde o
 *   prazo decide.
 * - descartar_rascunho: confirmando, o rascunho saiu da lista da máquina. descartar_registro: o passo saiu do Dev-flow.
 */
export function fatoDaLeitura(acao, { passos, rascunhos, eventos = [], sessaoEncerrada = false }) {
  const [{ change, pr } = {}] = acao.changes;
  const confirma = { tipo: 'leitura', confirmadas: [change], contradiz: null };
  const { estado } = acao;
  if (acao.tipo === 'review') {
    if (passoVivo(passos, pr)) return null;
    if (estado === 'executando') {
      if (rascunhos.some((r) => r.pr === pr) || reviewDepois(acao, eventos)) return { tipo: 'sessaoFim' };
      return sessaoEncerrada ? { tipo: 'semRascunho' } : null;
    }
    return estado === 'confirmando' ? confirma : null;
  }
  if (acao.tipo === 'publicar_review') {
    const publicado = reviewDepois(acao, eventos);
    if (estado === 'executando') return publicado || sessaoEncerrada ? { tipo: 'sessaoFim' } : null;
    return estado === 'confirmando' && publicado ? confirma : null;
  }
  if (estado !== 'confirmando') return null;
  if (acao.tipo === 'descartar_rascunho') return rascunhos.some((r) => r.pr === pr) ? null : confirma;
  if (acao.tipo === 'descartar_registro') return passos.some((p) => p.id === acao.contexto?.id) ? null : confirma;
  return null;
}

/**
 * @param {object} deps banco ({ acoesEmCurso, lerAcao, sessoesDaAcao, ajustarPrazo }), medicao ({ passosAgora, rodar }), raias(), aplicarNaAcao(id,
 *   fato) (src/mesa-acoes.js; null se o fato não mudou nada), agora(), onError(contexto, erro)
 */
export function createConferencia({ banco, medicao, raias, aplicarNaAcao, agora = Date.now, onError = () => {} }) {
  const lidaEm = new Map();
  const pedidas = new Set();
  let rodando = null;
  const raiaDa = (a) => raias().find((r) => chave(r.projeto) === chave(a.projeto) && chave(r.repositorio) === chave(a.repositorio)) ?? null;

  async function conferirRaia(raia, acoes) {
    let passos;
    try {
      passos = await medicao.passosAgora(raia.id);
    } catch (error) {
      // O Dev-flow fora para o relógio do prazo (spec 3.1): o tempo fora não conta. Outra falha só adia a leitura.
      // shortcut: a Raia ainda não aparece como desatualizada nem segura as Ações novas; vem com a Sincronia da Raia (spec 3.4).
      if (error.tipo === 'fora') ajustarRelogios(acoes, true);
      else onError(`a conferência das Ações de ${raia.id} não leu as Sessões de passo`, error);
      return;
    }
    ajustarRelogios(acoes, false);
    const rascunhosDe = new Map();
    const eventosDe = new Map();
    let eventosFora = false;
    /** Os eventos do PR, lidos no Mac uma vez por leitura da raia; null se a leitura falhou (a Ação espera a próxima). */
    const eventosDoPr = async (pr) => {
      if (!eventosDe.has(pr)) {
        try {
          eventosDe.set(pr, eventosDaSaida(await medicao.rodar(raia.id, 'mac', 'eventos', { pr })));
        } catch (error) {
          eventosDe.set(pr, null);
          if (error.tipo === 'fora') eventosFora = true;
          else onError(`a conferência das Ações de ${raia.id} não leu os eventos do #${pr}`, error);
        }
      }
      return eventosDe.get(pr);
    };
    for (const a of acoes.filter((x) => x.maquina)) {
      if (!rascunhosDe.has(a.maquina)) {
        try {
          rascunhosDe.set(a.maquina, rascunhosDaSaida(await medicao.rodar(raia.id, a.maquina, 'rascunhos')));
        } catch (error) {
          rascunhosDe.set(a.maquina, null);
          onError(`a conferência das Ações de ${raia.id} não leu os rascunhos da ${a.maquina}`, error);
        }
      }
      // O descarte do registro não lê rascunhos: a falha deles não o segura.
      const rascunhos = rascunhosDe.get(a.maquina) ?? (a.tipo === 'descartar_registro' ? [] : null);
      if (!rascunhos) continue;
      const eventos = pedeEventos(a, passos) ? await eventosDoPr(a.changes[0].pr) : [];
      if (!eventos) continue;
      // Uma leitura pode levar a Ação dois passos adiante: executando → confirmando → validada.
      const sessoes = banco.sessoesDaAcao(a.id);
      const leitura = { passos, rascunhos, eventos, sessaoEncerrada: sessoes.length > 0 && sessoes.every((s) => s.encerradaEm) };
      for (let atual = a, fato = fatoDaLeitura(atual, leitura); fato; fato = fatoDaLeitura(atual, leitura)) {
        if (!aplicarNaAcao(atual.id, fato)) break;
        atual = banco.lerAcao(atual.id);
      }
    }
    // O events fora também é o Dev-flow fora: o relógio para e nada vence nesta leitura.
    if (eventosFora) {
      ajustarRelogios(acoes, true);
      return;
    }
    // Com o Dev-flow respondendo, a que segue confirmando depois da leitura e passou do prazo vira Divergência.
    for (const a of acoes) {
      if (banco.lerAcao(a.id)?.estado === 'confirmando') aplicarNaAcao(a.id, { tipo: 'prazo' });
    }
  }

  function ajustarRelogios(acoes, fora) {
    for (const a of acoes) {
      const campos = relogio(banco.lerAcao(a.id) ?? a, fora, agora());
      if (campos) banco.ajustarPrazo(a.id, campos);
    }
  }

  /** As raias com Ação executando ou confirmando cujo ritmo venceu (ou pedidas agora), uma por vez. */
  async function rodada() {
    // Pelo id: raias() devolve objetos novos a cada chamada, e a segunda Ação da raia ficaria numa leitura à parte.
    const porRaia = new Map();
    for (const a of banco.acoesEmCurso().filter((x) => RITMO[x.estado])) {
      const raia = raiaDa(a);
      if (raia) porRaia.set(raia.id, { raia, acoes: [...(porRaia.get(raia.id)?.acoes ?? []), a] });
    }
    for (const { raia, acoes } of porRaia.values()) {
      const ritmo = Math.min(...acoes.map((a) => RITMO[a.estado]));
      const pedida = acoes.some((a) => pedidas.has(a.id));
      if (!pedida && agora() - (lidaEm.get(raia.id) ?? -Infinity) < ritmo) continue;
      acoes.forEach((a) => pedidas.delete(a.id));
      lidaEm.set(raia.id, agora());
      await conferirRaia(raia, acoes);
    }
  }

  /** Um tique por vez: quem chega no meio espera o mesmo. */
  function tique() {
    rodando ??= rodada().finally(() => { rodando = null; });
    return rodando;
  }

  return {
    tique,
    /** A sessão da Ação parou: a Raia dela é lida já, fora do ritmo. */
    async pedir(acaoId) {
      pedidas.add(acaoId);
      await rodando;
      return tique();
    },
  };
}
