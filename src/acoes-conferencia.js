// src/acoes-conferencia.js
// A conferência das Ações no Dev-flow (spec da Mesa com Ações, 3.3): transforma as leituras em fatos da máquina de
// estado (src/acoes.js). Com uma Ação executando, a Raia dela é lida a cada 1 min; confirmando, a cada 30 s. As
// leituras de uma Raia vão juntas, uma Raia por vez, uma só para todas as Ações dela. Sem Ação ativa, nada roda aqui.
import { rascunhosDaSaida } from './mesa-plugin.js';
import { chave } from './projetos.js';
import { relogio } from './acoes.js';

const MIN = 60_000;
export const RITMO = Object.freeze({ executando: MIN, confirmando: 30_000 });

/**
 * O que a leitura diz de uma Ação, ou null. O review (3.2): a Sessão de passo `review` do PR sumiu e o rascunho está na
 * lista da máquina. O pedido recusa o review que já tem rascunho, então o rascunho é desta Ação, e o passo dela, que
 * aparece antes do rascunho, já sumiu: executando, isso fecha a sessão. Confirmando (o passo acabou com o rascunho, ou
 * você decidiu publicar pela Mesa), o passo sumido confirma a Change, com o rascunho guardado ou já publicado.
 * Executando, a sessão encerrada sem passo nem rascunho é Divergência (`sessaoEncerrada`).
 */
export function fatoDaLeitura(acao, { passos, rascunhos, sessaoEncerrada = false }) {
  if (acao.tipo !== 'review') return null;
  const [{ change, pr }] = acao.changes;
  if (passos.some((p) => p.passo === 'review' && p.pr === pr)) return null;
  const rascunho = rascunhos.some((r) => r.pr === pr);
  if (acao.estado === 'executando') return rascunho ? { tipo: 'sessaoFim' } : sessaoEncerrada ? { tipo: 'semRascunho' } : null;
  if (acao.estado === 'confirmando') return { tipo: 'leitura', confirmadas: [change], contradiz: null };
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
    for (const a of acoes.filter((x) => x.maquina)) {
      if (!rascunhosDe.has(a.maquina)) {
        try {
          rascunhosDe.set(a.maquina, rascunhosDaSaida(await medicao.rodar(raia.id, a.maquina, 'rascunhos')));
        } catch (error) {
          rascunhosDe.set(a.maquina, null);
          onError(`a conferência das Ações de ${raia.id} não leu os rascunhos da ${a.maquina}`, error);
        }
      }
      const rascunhos = rascunhosDe.get(a.maquina);
      if (!rascunhos) continue;
      // Uma leitura pode levar a Ação dois passos adiante: executando → confirmando → validada.
      const sessoes = banco.sessoesDaAcao(a.id);
      const leitura = { passos, rascunhos, sessaoEncerrada: sessoes.length > 0 && sessoes.every((s) => s.encerradaEm) };
      for (let atual = a, fato = fatoDaLeitura(atual, leitura); fato; fato = fatoDaLeitura(atual, leitura)) {
        if (!aplicarNaAcao(atual.id, fato)) break;
        atual = banco.lerAcao(atual.id);
      }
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
    const porRaia = new Map();
    for (const a of banco.acoesEmCurso().filter((x) => RITMO[x.estado])) {
      const raia = raiaDa(a);
      if (raia) porRaia.set(raia, [...(porRaia.get(raia) ?? []), a]);
    }
    for (const [raia, acoes] of porRaia) {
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
