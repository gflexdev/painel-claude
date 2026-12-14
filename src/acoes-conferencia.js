// src/acoes-conferencia.js
// A conferência das Ações no Dev-flow (spec da Mesa com Ações, 3.3): transforma as leituras em fatos da máquina de
// estado (src/acoes.js). Lê as Sessões de passo, os rascunhos de cada máquina e o `events <pr>` no Mac. Com uma Ação
// executando, a Raia dela é lida a cada 1 min; confirmando, a cada 30 s. As leituras de uma Raia vão juntas, uma Raia
// por vez, uma só para todas as Ações dela. Sem Ação ativa, nada roda aqui.
import { eventosDaSaida, rascunhosDaSaida } from './mesa-plugin.js';
import { chave } from './projetos.js';
import { prazoSemSinal, relogio } from './acoes.js';
import { createDespertar } from './sono.js';

const MIN = 60_000;
const COM_RASCUNHO = new Set(['review', 'publicar_review', 'descartar_rascunho']);
/** A sessão fora do turno: espera você, pede permissão ou deu erro. */
const PARADA = new Set(['idle', 'waiting', 'error']);
export const RITMO = Object.freeze({ executando: MIN, confirmando: 30_000 });
/** O tique da conferência no servidor. */
export const TIQUE_DA_CONFERENCIA_MS = 10_000;
/** A Fila mais velha que isto é pedida de novo enquanto uma publicação espera por ela. */
const FILA_VELHA_MS = 2 * MIN;

/** O review publicado (aprovado ou pedindo mudança) aparece no Dev-flow como estes eventos, no PR de review. */
export const EVENTOS_DE_REVIEW = Object.freeze(['review', 'approved']);
/** A folga entre o relógio do Dev-flow e o do painel: um evento até 1 min antes do pedido ainda é dele. */
const FOLGA_MS = 60_000;
const depois = (acao, e) => e.em >= acao.pedidaEm - FOLGA_MS;
const reviewDepois = (acao, eventos) => eventos.some((e) => EVENTOS_DE_REVIEW.includes(e.tipo) && depois(acao, e));
const passoVivo = (passos, pr) => passos.some((p) => p.passo === 'review' && p.pr === pr);
const PUBLICACAO = new Set(['release', 'train']);
/** O evento do ciclo que confirma a Validação (#124), no PR de PROD. */
const EVENTO_DA_VALIDACAO = Object.freeze({ validar: 'validated', reprovar: 'rejected' });
/**
 * As Changes da release ou da Train que subiram: o `deploy_<ambiente>` no PR dela depois do pedido, ou a Fila lida
 * depois do pedido sem ela na caixa do ambiente. O jp só grava o deploy_* com migração manual; sem ela, o merge já
 * leva a Change adiante na Fila (flow-state.mjs do jp).
 */
const subiram = (acao, eventos, fila = null) => {
  const tipo = acao.caixa === 'production' ? 'deploy_production' : 'deploy_staging';
  const caixa = fila && fila.em > acao.pedidaEm ? fila.grupos?.[acao.caixa === 'production' ? 'publicarProd' : 'publicarHml'] : null;
  const naCaixa = (c) => caixa.some((l) => (l.prod ?? l.hml ?? l.review) === c.change);
  return acao.changes.filter((c) => eventos.some((e) => e.pr === c.pr && e.tipo === tipo && depois(acao, e)) || (Array.isArray(caixa) && !naCaixa(c)))
    .map((c) => c.change);
};
/**
 * A Sessão de passo da Ação no Dev-flow, ou null: a Train do ambiente (release e Train) ou o review do PR (review e a
 * publicação dele). As outras não abrem passo.
 */
export function passoDaAcao(acao, passos = []) {
  if (PUBLICACAO.has(acao.tipo)) {
    const ambiente = acao.caixa === 'production' ? 'production' : 'staging';
    return passos.find((p) => p.passo === 'train' && p.ambiente === ambiente) ?? null;
  }
  if (acao.tipo === 'review' || acao.tipo === 'publicar_review') return passos.find((p) => p.passo === 'review' && p.pr === acao.changes[0]?.pr) ?? null;
  return null;
}

const doisDigitos = (n) => String(n).padStart(2, '0');
/** "00:24", no relógio do Mac. */
export const horaDe = (quando) => {
  const d = new Date(quando);
  return Number.isNaN(d.getTime()) ? null : `${doisDigitos(d.getHours())}:${doisDigitos(d.getMinutes())}`;
};
/** O passo sem sinal, por extenso: "passo da Train sem heartbeat desde 00:24". */
export const passoSemSinal = (p) => {
  const desde = p.sinal ? horaDe(p.sinal) : null;
  return `passo ${p.passo === 'train' ? 'da Train' : 'do review'} sem heartbeat${desde ? ` desde ${desde}` : ''}`;
};
/** A sessão que conta como sinal de vida: trabalhando, ou esperando você (o painel já avisa por ela). */
const VIVA = new Set(['working', 'waiting']);
const SESSAO_PAROU = Object.freeze({ idle: 'sessão parada', error: 'sessão com erro' });

/**
 * Os PRs cujos eventos a Ação precisa nesta leitura: o review só depois de o passo sumir; a release e a Train, o de
 * cada Change (o PR do ambiente).
 */
export function prsDosEventos(acao, passos) {
  if (acao.tipo === 'reexecutar_pipeline') return [acao.changes[0].pr];
  if (PUBLICACAO.has(acao.tipo)) return acao.changes.map((c) => c.pr);
  if (EVENTO_DA_VALIDACAO[acao.tipo]) return [acao.changes[0].pr];
  if (acao.tipo === 'publicar_review' || (acao.tipo === 'review' && !passoVivo(passos, acao.changes[0].pr))) return [acao.changes[0].pr];
  return [];
}

/**
 * O que a leitura diz de uma Ação, ou null. `eventos` são os do PR da Ação (`events <pr>`).
 * - review (3.2): a Sessão de passo `review` do PR sumiu, com o rascunho na lista da máquina ou um evento de review
 *   depois do pedido (o review publicado direto na sessão). O pedido recusa o review que já tem rascunho, então o
 *   rascunho é desta Ação. Executando, isso fecha a sessão; confirmando, confirma a Change. A sessão encerrada sem
 *   passo, rascunho nem evento é Divergência (`semRascunho`).
 * - publicar_review: o evento de review depois do pedido; pelo ▶, a sessão encerrada sem ele vai a confirmando, onde o
 *   prazo decide.
 * - descartar_rascunho: confirmando, o rascunho saiu da lista da máquina. descartar_registro: o passo saiu do Dev-flow.
 * - release e Train: por Change, o `deploy_*` do ambiente depois do pedido. A sessão termina quando o passo da Train
 *   sumiu e uma Change subiu (ou a sessão foi encerrada); confirmando, cada leitura diz quais já subiram.
 * - conferir e conferir_todas: a sessão parou; confirmando, a Fila lida depois disso (a Espera saiu ou segue confirmada).
 * - login: o `whoami` responde na máquina da Ação.
 * - validar e reprovar: confirmando, o evento `validated` / `rejected` no PR de PROD depois do pedido.
 * - reexecutar_pipeline (#126): confirmando, a execução nova (`pipeline`, lida no Woodpecker) com todo workflow verde e
 *   o `deploy_*` do ambiente no PR dela depois do pedido. Um workflow que falhou na execução que a Ação pediu contradiz (a
 *   falha é certa; o verde ainda espera o Dev-flow, ADR 0008); sem leitura, o prazo decide.
 * `eventos` levam o `pr` de onde vieram; `sessaoParada` é a sessão fora do turno (espera você ou acabou).
 */
export function fatoDaLeitura(acao, { passos, rascunhos, eventos = [], sessaoEncerrada = false, sessaoParada = false, fila = null, confirmandoDesde = null, login = null, pipeline = null }) {
  const [{ change, pr } = {}] = acao.changes;
  const confirma = { tipo: 'leitura', confirmadas: [change], contradiz: null };
  const { estado } = acao;
  if (PUBLICACAO.has(acao.tipo)) {
    const ambiente = acao.caixa === 'production' ? 'production' : 'staging';
    // A Train sem sinal (a sessão morreu sem fechar o passo) não segura mais a Ação.
    if (passos.some((p) => p.passo === 'train' && p.ambiente === ambiente && !p.semSinal)) return null;
    const confirmadas = subiram(acao, eventos, fila);
    // Parada não é fim: a Train pede o seu OK antes do primeiro merge, às vezes antes de o passo aparecer.
    if (estado === 'executando') return confirmadas.length || sessaoEncerrada ? { tipo: 'sessaoFim' } : null;
    return estado === 'confirmando' ? { tipo: 'leitura', confirmadas, contradiz: null } : null;
  }
  if (acao.tipo === 'conferir' || acao.tipo === 'conferir_todas') {
    if (estado === 'executando') return sessaoParada || sessaoEncerrada ? { tipo: 'sessaoFim' } : null;
    const lida = estado === 'confirmando' && fila && confirmandoDesde != null && fila.em >= confirmandoDesde;
    return lida ? { tipo: 'leitura', confirmadas: acao.changes.map((c) => c.change), contradiz: null } : null;
  }
  if (acao.tipo === 'login') {
    const ok = login?.estado === 'ok';
    // O login parado espera você entrar (o código no navegador): só o whoami ou a sessão encerrada o tiram daqui.
    if (estado === 'executando') return ok || sessaoEncerrada ? { tipo: 'sessaoFim' } : null;
    return estado === 'confirmando' && ok ? confirma : null;
  }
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
  if (acao.tipo === 'reexecutar_pipeline') {
    const { execucao } = acao.changes[0];
    if (!execucao) return { tipo: 'leitura', confirmadas: [], contradiz: 'a execução nova do Pipeline não foi guardada' };
    const ws = pipeline?.workflows ?? [];
    const caidos = ws.filter((w) => w.situacao === 'falhou').map((w) => w.nome);
    if (caidos.length) return { tipo: 'leitura', confirmadas: [], contradiz: `a execução #${execucao.numero} do Pipeline falhou: ${caidos.join(', ')}` };
    // O workflow pulado (o `when:` do Woodpecker) chega como nao_rodou e não segura a execução. O cancelado por um push
    // mais novo também não: quem confirma é a subida no Dev-flow.
    const verde = ws.some((w) => w.situacao === 'ok' || w.situacao === 'cancelado') && !ws.some((w) => w.situacao === 'rodando');
    return verde && subiram(acao, eventos, fila).length ? confirma : null;
  }
  if (EVENTO_DA_VALIDACAO[acao.tipo]) return eventos.some((e) => e.tipo === EVENTO_DA_VALIDACAO[acao.tipo] && depois(acao, e)) ? confirma : null;
  if (acao.tipo === 'descartar_rascunho') return rascunhos.some((r) => r.pr === pr) ? null : confirma;
  if (acao.tipo === 'descartar_registro') return passos.some((p) => p.id === acao.contexto?.id) ? null : confirma;
  return null;
}

/**
 * @param {object} deps banco ({ acoesEmCurso, lerAcao, sessoesDaAcao, historicoDaAcao, ajustarPrazo }), medicao ({ passosAgora, rodar, pedir,
 *   loginAgora, estado }), raias(), woodpecker ({ pipeline(url) }, src/woodpecker.js), aplicarNaAcao(id, fato) (src/mesa-acoes.js; null se o fato não mudou nada),
 *   situacao(sessionId) (a do store: working, idle, waiting...), agora(), onError(contexto, erro, campos) (campos do log: raia)
 *   e tiqueMs (o intervalo do tique, para ver o Mac que dormiu; Infinity desliga), emFundo(acaoId) (a Train com o `run`
 *   vivo na máquina, src/mesa-acoes.js)
 */
export function createConferencia({ banco, medicao, raias, woodpecker = null, aplicarNaAcao, situacao = () => null, agora = Date.now, onError = () => {}, tiqueMs = TIQUE_DA_CONFERENCIA_MS, emFundo = () => false }) {
  /** Quando o conferir entrou em confirmando, pelo histórico (a Fila tem de ser de depois); null nos outros. */
  const desdeQueConfirma = (a) => (a.estado === 'confirmando' && a.tipo.startsWith('conferir') ? banco.historicoDaAcao(a.id).findLast((e) => e.para === 'confirmando')?.em ?? null : null);
  const lidaEm = new Map();
  const pedidas = new Set();
  /** O último heartbeat visto do passo de cada Ação em executando: um diferente é sinal de vida. */
  const heartbeats = new Map();

  /**
   * A Ação em executando deu sinal de vida nesta leitura? A sessão trabalhando ou esperando você (a Train pedindo o OK,
   * uma pergunta: esperar você não é parar), o heartbeat novo do passo dela, ou o `run` da Train vivo na máquina (o
   * script roda em segundo plano, com a sessão ociosa e sem heartbeat: a de 13/12 virou Divergência 4 min antes de
   * terminar bem). Parada, encerrada ou com erro, não.
   * `parou` diz o que está parado, para o porquê da Divergência.
   */
  function sinalDa(a, sessoes, passos) {
    const abertas = sessoes.filter((s) => !s.encerradaEm).map((s) => situacao(s.id));
    const p = passoDaAcao(a, passos);
    const novo = p?.sinal != null && !p.semSinal && heartbeats.get(a.id) !== p.sinal;
    if (p?.sinal != null) heartbeats.set(a.id, p.sinal);
    const partes = [];
    if (sessoes.length) partes.push(abertas.length ? SESSAO_PAROU[abertas.find((x) => !VIVA.has(x))] ?? 'sessão parada' : 'sessão encerrada');
    if (p) partes.push(passoSemSinal(p));
    return { vivo: abertas.some((x) => VIVA.has(x)) || novo || emFundo(a.id), parou: partes.join(', ') || null };
  }
  let rodando = null;
  const raiaDa = (a) => raias().find((r) => chave(r.projeto) === chave(a.projeto) && chave(r.repositorio) === chave(a.repositorio)) ?? null;

  async function conferirRaia(raia, acoes) {
    let passos;
    try {
      passos = await medicao.passosAgora(raia.id);
    } catch (error) {
      // O Dev-flow fora para o relógio do prazo (spec 3.1): o tempo fora não conta. Outra falha só adia a leitura. A
      // medição marca a Raia como desatualizada, e o pedido deixa as Ações novas dela aguardando (spec 3.4).
      if (error.tipo === 'fora') ajustarRelogios(acoes, true);
      else onError(`a conferência das Ações de ${raia.id} não leu as Sessões de passo`, error, { raia: raia.id });
      return;
    }
    const rascunhosDe = new Map();
    const eventosDe = new Map();
    /** As Ações em executando lidas inteiras nesta leitura e o sinal de cada uma. */
    const sinais = new Map();
    let eventosFora = false;
    /** Os eventos do PR, lidos no Mac uma vez por leitura da raia; null se a leitura falhou (a Ação espera a próxima). */
    const eventosDoPr = async (pr) => {
      if (!eventosDe.has(pr)) {
        try {
          eventosDe.set(pr, eventosDaSaida(await medicao.rodar(raia.id, 'mac', 'eventos', { pr })));
        } catch (error) {
          eventosDe.set(pr, null);
          if (error.tipo === 'fora') eventosFora = true;
          else onError(`a conferência das Ações de ${raia.id} não leu os eventos do #${pr}`, error, { raia: raia.id });
        }
      }
      return eventosDe.get(pr);
    };
    for (const a of acoes.filter((x) => x.maquina)) {
      const precisaRascunhos = COM_RASCUNHO.has(a.tipo);
      if (precisaRascunhos && !rascunhosDe.has(a.maquina)) {
        try {
          rascunhosDe.set(a.maquina, rascunhosDaSaida(await medicao.rodar(raia.id, a.maquina, 'rascunhos')));
        } catch (error) {
          rascunhosDe.set(a.maquina, null);
          onError(`a conferência das Ações de ${raia.id} não leu os rascunhos da ${a.maquina}`, error, { raia: raia.id });
        }
      }
      // Só o review, a publicação dele e o descarte do rascunho leem rascunhos: a falha deles não segura os outros.
      const rascunhos = precisaRascunhos ? rascunhosDe.get(a.maquina) : [];
      if (!rascunhos) continue;
      const prs = prsDosEventos(a, passos);
      const eventos = [];
      for (const pr of prs) eventos.push(...(await eventosDoPr(pr) ?? []).map((e) => ({ ...e, pr })));
      if (prs.some((pr) => !eventosDe.get(pr))) continue;
      let login = null;
      if (a.tipo === 'login') {
        try {
          login = await medicao.loginAgora(raia.id, a.maquina);
        } catch (error) {
          if (error.tipo !== 'fora') onError(`a conferência das Ações de ${raia.id} não leu o login da ${a.maquina}`, error, { raia: raia.id });
        }
      }
      // A execução nova do reexecutar, lida a cada vez: o rodando muda entre leituras.
      const execucao = a.tipo === 'reexecutar_pipeline' ? a.changes[0].execucao : null;
      const pipeline = execucao && woodpecker ? await woodpecker.pipeline(execucao.url) : null;
      // Uma leitura pode levar a Ação dois passos adiante: executando → confirmando → validada.
      const sessoes = banco.sessoesDaAcao(a.id);
      const leitura = {
        passos, rascunhos, eventos, login, pipeline, fila: a.tipo.startsWith('conferir') || PUBLICACAO.has(a.tipo) || a.tipo === 'reexecutar_pipeline' ? medicao.estado(raia.id).leitura : null,
        sessaoEncerrada: sessoes.length > 0 && sessoes.every((s) => s.encerradaEm),
        sessaoParada: sessoes.some((s) => !s.encerradaEm && PARADA.has(situacao(s.id))),
      };
      if (a.estado === 'executando') sinais.set(a.id, sinalDa(a, sessoes, passos));
      for (let atual = a, fato = fatoDaLeitura(atual, { ...leitura, confirmandoDesde: desdeQueConfirma(atual) }); fato;
        fato = fatoDaLeitura(atual, { ...leitura, confirmandoDesde: desdeQueConfirma(atual) })) {
        if (!aplicarNaAcao(atual.id, fato)) break;
        atual = banco.lerAcao(atual.id);
      }
    }
    // A publicação confirma pela Fila (o jp sem migração não grava deploy_*), e a Fila só se relê a cada 20 min, mais que o
    // prazo de 30: confirmando, ela é pedida de novo quando passa de 2 min (o pedido não repete a que já está medindo).
    const filaDaRaia = medicao.estado(raia.id);
    const esperaFila = acoes.some((a) => (PUBLICACAO.has(a.tipo) || a.tipo === 'reexecutar_pipeline') && banco.lerAcao(a.id)?.estado === 'confirmando');
    if (esperaFila && !filaDaRaia.medindo && !filaDaRaia.naFila && agora() - (filaDaRaia.leitura?.em ?? 0) > FILA_VELHA_MS) medicao.pedir(raia.id, 'tudo');
    // O events fora também é o Dev-flow fora: o relógio para e nada vence nesta leitura. O relógio só se ajusta aqui,
    // no fim, para não andar uns segundos a cada leitura em que os passos respondem e o events não.
    ajustarRelogios(acoes, eventosFora);
    if (eventosFora) return;
    // Com o Dev-flow respondendo, a que segue confirmando depois da leitura e passou do prazo vira Divergência. A que
    // segue executando tem o prazo empurrado pelo sinal de vida (ou ganha um, se veio de antes dele); sem sinal, vence.
    for (const a of acoes) {
      const atual = banco.lerAcao(a.id);
      if (atual?.estado !== 'executando') heartbeats.delete(a.id);
      if (atual?.estado === 'confirmando') aplicarNaAcao(a.id, { tipo: 'prazo' });
      const sinal = atual?.estado === 'executando' ? sinais.get(a.id) : null;
      if (!sinal) continue;
      if (sinal.vivo || atual.prazoAte == null) {
        const prazoAte = prazoSemSinal(atual.tipo, agora());
        if (prazoAte != null) banco.ajustarPrazo(a.id, { prazoAte, prazoParadoEm: null });
      } else aplicarNaAcao(a.id, { tipo: 'prazo', parou: sinal.parou });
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

  const sonoDesde = createDespertar({ intervaloMs: tiqueMs, agora });
  /**
   * O Mac dormiu (src/sono.js): ninguém deu sinal porque o painel não olhava, e o prazo não conta esse tempo. Corre antes
   * da rodada, e também com uma em andamento: ela relê a Ação no fim e vê o prazo empurrado.
   */
  function descontarSono() {
    const dormiuMs = sonoDesde();
    if (!dormiuMs) return;
    for (const a of banco.acoesEmCurso()) {
      if (RITMO[a.estado] && a.prazoAte != null && a.prazoParadoEm == null) banco.ajustarPrazo(a.id, { prazoAte: a.prazoAte + dormiuMs });
    }
  }

  /** Um tique por vez: quem chega no meio espera o mesmo. */
  function tique() {
    descontarSono();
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
