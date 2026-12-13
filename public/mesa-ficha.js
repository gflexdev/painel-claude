// A Ficha da Change (spec do PR 8, 3.12; quadro Web-Mesa-Ficha): puro, sem DOM. Recebe a saída de
// `flow.sh --json --pr N` (GET /api/mesa/ficha/<raia>/<pr>: {state, obs, comando, url, github}) e, quando a Change está
// na Mesa, a raia de GET /api/mesa; devolve os textos e as medidas que mesa-ficha-view.js desenha. Os textos do plugin
// em inglês (avisos, `destrava`, nomes dos passos) não aparecem: saem das tabelas daqui, pelo código.
import { maiuscula } from './format.js';
import { CAIXAS, daLinha, gaveta, linhaDeFora, movimentosDeFora, numeroDaChange, reviewDaChange, rotaDaAcao, rotaDaMesa, seloDaAcao } from './mesa.js';

const DIA = 86_400_000;

const contar = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const instante = (texto) => {
  const ms = Date.parse(texto ?? '');
  return Number.isFinite(ms) ? ms : null;
};
const doisDigitos = (n) => String(n).padStart(2, '0');
const diaMes = (ms) => {
  const d = new Date(ms);
  return `${doisDigitos(d.getDate())}/${doisDigitos(d.getMonth() + 1)}`;
};
const horaMin = (ms) => {
  const d = new Date(ms);
  return `${doisDigitos(d.getHours())}:${doisDigitos(d.getMinutes())}`;
};
/** 2.9 → "2,9"; 5.0004 → "5". */
const numero = (n) => (Math.round(n * 10) / 10).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
const umaCasa = (n) => Math.round(n * 10) / 10;
/** "0,3 dia", "1,8 dia", "2,9 dias" (como o canvas). */
const dias = (n) => `${numero(n)} ${n > 0 && n < 2 ? 'dia' : 'dias'}`;
const diasUteisDe = (n) => `${numero(n)} ${n > 0 && n < 2 ? 'dia útil' : 'dias úteis'}`;
const curtoDoRepo = (repo) => String(repo ?? '').split('/').pop();
const inicioDoDia = (ms) => {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
};
const proximoDia = (ms) => {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
};
const diaUtil = (ms) => ![0, 6].includes(new Date(ms).getDay());

/** Quantos dias úteis (segunda a sexta, hora local) vão de `de` a `ate`, com fração. */
export function diasUteis(de, ate) {
  const fim = Number(ate);
  let cursor = Number(de);
  let ms = 0;
  while (cursor < fim) {
    const virada = Math.min(proximoDia(cursor), fim);
    if (diaUtil(cursor)) ms += virada - cursor;
    cursor = virada;
  }
  return ms / DIA;
}

/** Os 8 passos do Track, pelo id do plugin. */
const NOMES = Object.freeze({
  implement: 'Implementar',
  pair: 'Abrir o Par',
  self_review: 'Self-review',
  review: 'Review até a Aprovação',
  release_staging: 'Publicar em Staging',
  validation_staging: 'Validação em Staging',
  release_production: 'Publicar em Production',
  close_cycle: 'Fechar o ciclo',
});
const CURTOS = Object.freeze({ pair: 'Par', self_review: 'Self-review', review: 'Review', release_staging: 'Publicar', validation_staging: 'Validação', release_production: 'Publicar', close_cycle: 'Fechar' });
/** A Change em poucas palavras, pelo passo em que está (a corrente da Espera e o Bundle). */
const SITUACAO_CURTA = Object.freeze({
  implement: 'em implementação', pair: 'sem o Par', self_review: 'self-review pendente', review: 'no passo de review',
  release_staging: 'aprovada', validation_staging: 'em Staging', release_production: 'validada', close_cycle: 'em Production',
});
/** O que destrava o passo atual: o `destrava` do plugin vem em inglês. */
const DESTRAVA = Object.freeze({
  implement: () => 'abrir o Par',
  pair: () => 'abrir o Par',
  self_review: () => 'o self-review PRONTO',
  review: () => 'a Aprovação de um Maintainer',
  release_staging: ({ hml }) => `merge do #${hml} com o Pipeline de HML verde`,
  validation_staging: () => 'a Validação do autor em Staging',
  release_production: ({ prod }) => `merge do #${prod} com o Pipeline de Production verde`,
  close_cycle: () => 'o sync da branch com a linha principal',
});
const AMBIENTE_DO_PASSO = Object.freeze({ release_staging: 'HML', release_production: 'PROD' });
const nomeDoAmbiente = (a) => (/^prod/i.test(a ?? '') ? 'Production' : 'Staging');

const primeiro = (obs, tipo) => {
  const ms = (obs.events ?? []).filter((e) => e.type === tipo).map((e) => instante(e.at)).filter((m) => m != null);
  return ms.length ? Math.min(...ms) : null;
};
const prDaBase = (obs, base) => (obs.prs ?? []).find((p) => p.base === base);
const aberturaDoPar = (obs) => {
  const ms = (obs.prs ?? []).map((p) => instante(p.createdAt)).filter((m) => m != null);
  return ms.length ? Math.min(...ms) : null;
};

/**
 * Que evento abre cada passo do Track (as fatias de tempo): o instante, ou null quando o Dev-flow não o vê.
 * Implementar acontece antes do Par e não tem instante; a Aprovação por merge (sem evento) deixa a Publicação sem início.
 */
export const ABRE_O_PASSO = Object.freeze({
  implement: () => null,
  pair: aberturaDoPar,
  self_review: aberturaDoPar,
  review: (obs) => primeiro(obs, 'selfreview'),
  release_staging: (obs) => primeiro(obs, 'approved'),
  validation_staging: (obs) => instante(prDaBase(obs, obs.staging)?.mergedAt),
  release_production: (obs) => primeiro(obs, 'validated'),
  close_cycle: (obs) => instante(prDaBase(obs, obs.production ?? obs.mainline)?.mergedAt),
});

/** `state.desde.fato` (inglês do plugin) em português; null quando não há tradução. */
const FATOS = [
  [/^approved(?: by (@\S+))?$/, (q) => (q ? `aprovada por ${q}` : 'aprovada')],
  [/^merge of #(\d+) by (@\S+)$/, (n, q) => `merge do #${n} por ${q}`],
  [/^merge of (?:Staging|Production) PR #(\d+)$/, (n) => `merge do #${n}`],
  [/^PR #(\d+) opened$/, (n) => `#${n} aberto`],
  [/^PR #(\d+) left Draft$/, (n) => `#${n} saiu do Draft`],
  [/^selfreview(?: by (@\S+))?$/, (q) => (q ? `self-review PRONTO de ${q}` : 'self-review PRONTO')],
  [/^review(?: by (@\S+))?$/, (q) => (q ? `review de ${q}` : 'review')],
  [/^rejected$/, () => 'rejeitada em Staging'],
  [/^validated$/, () => 'validada em Staging'],
  [/^Pipeline green in (.+)$/, (onde) => `Pipeline verde em ${onde}`],
  [/^Pipeline failed in (.+)$/, (onde) => `Pipeline falhou em ${onde}`],
  [/^commit after the Staging round$/, () => 'commit depois da rodada de Staging'],
];
function fatoEmPortugues(fato) {
  for (const [re, f] of FATOS) {
    const m = re.exec(fato ?? '');
    if (m) return f(...m.slice(1));
  }
  return null;
}

/** Os eventos do Dev-flow na linha do tempo: o texto e a cor (tipo). */
const EVENTOS = Object.freeze({
  selfreview_not_yet: { t: 'self-review AINDA NÃO', tipo: 'self' },
  approved: { t: 'aprovou', tipo: 'ok' },
  validated: { t: 'validou em Staging', tipo: 'ok' },
  rejected: { t: 'rejeitou em Staging', tipo: 'alerta' },
  deploy_staging: { t: 'aplicou em Staging', tipo: 'outro' },
  deploy_production: { t: 'aplicou em Production', tipo: 'outro' },
  dependency_met: { t: 'marcou uma dependência como atendida', tipo: 'dep' },
  qa: { t: 'rodou um QA', tipo: 'outro' },
});

/** Os avisos e bloqueios do Dev-flow pelo `code` (o `msg` do plugin é inglês e não aparece). */
const sha = (s) => String(s ?? '').slice(0, 7);
const AVISOS = Object.freeze({
  approval_outdated: {
    t: 'Aprovação de um head anterior', selo: 'aprovação de um head anterior',
    d: (w) => `A aprovação foi no ${sha(w.medido)}; o PR está no ${sha(w.head)}. Ela vale; olhe o que entrou depois antes do merge.`,
  },
  qa_outdated: { t: 'Sem QA local no head atual', d: (w) => `O último QA local foi no ${sha(w.medido)}. A Validação em Staging vai pedir um QA do ambiente.` },
  qa_missing: { t: 'Sem QA local', d: () => 'Nenhum QA local cobre o head atual: o autor roda o jp:qa local antes de chamar o Maintainer.' },
  validated_without_qa: { t: 'Validada sem QA', d: () => 'A Validação foi gravada sem um QA do ambiente depois do merge da rodada.' },
  stalled_pair: { t: 'Parada além do prazo', d: (w) => `Parada há ${contar(w.dias_uteis, 'dia útil', 'dias úteis')}; o prazo do passo é de ${contar(w.prazo, 'dia útil', 'dias úteis')}.` },
  pipeline_failed: { t: 'Pipeline falhou', d: () => 'O Pipeline do ambiente falhou: a Publicação espera a correção.' },
  pipeline_canceled: { t: 'Pipeline cancelado', d: () => 'O Pipeline do ambiente foi cancelado: a Publicação espera outra execução publicar. Se nenhuma vier, rode o Pipeline na branch no Woodpecker.' },
  pipeline_not_read: { t: 'Pipeline sem leitura', d: () => 'O Dev-flow não conseguiu ler o Pipeline do ambiente.' },
  validation_before_pipeline: { t: 'Validação antes do Pipeline', d: () => 'A Validação veio antes do fim do Pipeline de Staging e não conta.' },
  gh_unavailable: { t: 'gh indisponível', d: () => 'O gh falta ou está sem login: o Dev-flow não leu os PRs nem os eventos.' },
  approved_without_maintainer: { t: 'Aprovação de quem não é Maintainer', d: () => 'O approved foi ignorado: quem aprovou não é Maintainer deste repositório.' },
  merge_without_maintainer: { t: 'Merge de quem não é Maintainer', d: () => 'O merge foi feito por quem não é Maintainer deste repositório.' },
  release_without_maintainer: { t: 'Publicação de quem não é Maintainer', d: () => 'A migração foi aplicada por quem não é Maintainer deste repositório.' },
  skipped_validation: { t: 'Validação pulada', d: () => 'Production subiu sem a Validação em Staging.' },
  skipped_validation_without_maintainer: { t: 'Validação pulada por quem não é Maintainer', d: () => 'Production subiu sem Validação, e quem subiu não é Maintainer.' },
  production_without_validation: { t: 'Production sem Validação', d: () => 'O PR de Production foi merjado sem a Validação em Staging.' },
  validation_before_production: { t: 'Validação antes de Production', d: () => 'Sem Staging, só conta a Validação feita depois do merge em Production.' },
  rejection_walkthrough: { t: 'Validação rejeitada', d: () => 'A Validação rejeitou esta rodada: grave a decisão com o jp:qa reject antes do commit da correção.' },
  rejected_in_production: { t: 'Rejeitada em Production', d: () => 'A Change fechou como rejeitada; a correção vai numa branch nova.' },
  parked_expired: { t: 'Estacionada com a data vencida', d: () => 'A data do estacionamento passou: a Change voltou a contar tempo.' },
  parked_without_date: { t: 'Estacionada sem data', d: () => 'O estacionamento não tem uma data válida e foi ignorado.' },
  parked_ignored: { t: 'Estacionamento ignorado', d: () => 'Quem estacionou a Change não pode estacioná-la.' },
  incomplete_pair: { t: 'Par incompleto', d: () => 'Falta um dos PRs do Par (Staging ou Production).' },
  broken_order: { t: 'Production antes de Staging', d: () => 'O PR de Production foi merjado sem a rodada de Staging correspondente.' },
  draft_pair_mismatch: { t: 'Um PR do Par em Draft', d: () => 'Os dois PRs do Par não estão no mesmo ponto: um ainda está em Draft.' },
  mainline_absorbed: { t: 'A branch andou depois de Staging', d: () => 'A branch mudou depois do merge da rodada de Staging: Staging não tem o head atual.' },
  selfreview_not_yet: { t: 'Self-review AINDA NÃO', d: () => 'O último self-review deu AINDA NÃO: a Vez segue com o autor.' },
  selfreview_not_yet_outdated: { t: 'Self-review AINDA NÃO de um head anterior', d: () => 'O AINDA NÃO foi medido num head anterior: o autor roda o self-review de novo.' },
  selfreview_not_yet_without_head: { t: 'Self-review AINDA NÃO sem head', d: () => 'O AINDA NÃO não diz o head medido: o autor roda o self-review de novo.' },
  invalid_base: { t: 'PR numa base herdada', d: () => 'Um PR do Par aponta para uma base que este repositório não usa.' },
  on_base: { t: 'Branch de base', d: () => 'A branch é uma base ou branch de deploy, não de uma Change.' },
  detached_head: { t: 'HEAD solto', d: () => 'O clone está com o HEAD solto, fora de uma branch.' },
  missing_ref: { t: 'Linha principal ausente', d: () => 'O clone não tem a ref da linha principal: o Dev-flow não mede quantos commits a branch está à frente.' },
  process_artifact: { t: 'Arquivo de processo na branch', d: () => 'A branch leva um arquivo de processo que não devia ir no PR.' },
  invalid_date: { t: 'Data ilegível', d: () => 'O Dev-flow não leu uma das datas e seguiu supondo a ordem certa.' },
  event_with_invalid_date: { t: 'Evento com data ilegível', d: () => 'Um evento tem a data ilegível e ficou de fora da ordem.' },
  invalid_observation: { t: 'Observação incompleta', d: () => 'Faltam campos na observação: o estado não pode ser deduzido.' },
  collection: { t: 'Falha na coleta', d: () => 'Parte da coleta do Dev-flow falhou: a ficha pode estar incompleta.' },
});

/** Um aviso (`tipo` 'aviso') ou bloqueio ('bloqueio') do Dev-flow em português; código desconhecido tem um texto genérico. */
export function textoDoAviso(aviso, tipo = 'aviso') {
  const conhecido = AVISOS[aviso?.code];
  if (conhecido) return { tipo, code: aviso.code, t: conhecido.t, d: conhecido.d(aviso), selo: conhecido.selo ?? null };
  return {
    tipo, code: aviso?.code ?? null, selo: null,
    t: tipo === 'bloqueio' ? 'Bloqueio do Dev-flow' : 'Aviso do Dev-flow',
    d: `O Dev-flow mandou ${tipo === 'bloqueio' ? 'um bloqueio' : 'um aviso'} que a Mesa ainda não traduz (${aviso?.code ?? 'sem código'}).`,
  };
}

const BUNDLE = Object.freeze({
  planned: 'prevista', in_review: 'em review', releasing: 'subindo', awaiting_validation: 'esperando a Validação',
  validated: 'validada', in_production: 'em Production', closed: 'fechada', paused: 'pausada',
});
const BUNDLE_OK = new Set(['validated', 'in_production', 'closed']);

const ERROS = Object.freeze({
  recusa: (pr) => `O Dev-flow não conhece o #${pr} neste repositório.`,
  fora: () => 'O Dev-flow não respondeu.',
  login: () => 'O Dev-flow pediu login no Mac.',
  formato: () => 'A resposta do Dev-flow veio num formato que a Mesa não conhece.',
  'sem-plugin': () => 'O plugin jp não está neste Mac.',
  'sem-clone': () => 'A raia não tem o clone no Mac.',
  'sem-node': () => 'O node não foi encontrado no Mac.',
});

/** O erro de GET /api/mesa/ficha (`tipo` do erroDoPlugin) em português. */
export function erroDaFicha(erro, pr) {
  return ERROS[erro?.tipo]?.(pr) ?? `Não deu para ler a ficha do #${pr} (${erro?.message ?? 'sem resposta'}).`;
}

/** O "← Staging · BETA" e o ✕ da ficha: a gaveta onde a Change está na última leitura, ou a raia. */
export function voltaDaFicha(raia, pr, mesa) {
  const achada = linhaNaMesa(mesa, pr);
  const nome = mesa?.nome ?? raia;
  return achada
    ? { texto: `← ${achada.caixa.nome} · ${nome}`, href: rotaDaMesa(raia, achada.caixa.id) }
    : { texto: `← ${nome}`, href: rotaDaMesa(raia) };
}

/** A linha da Change na última leitura da raia e a caixa dela, ou null. */
function linhaNaMesa(mesa, pr) {
  for (const caixa of CAIXAS) {
    const linha = (mesa?.leitura?.grupos?.[caixa.grupo] ?? []).find((l) => [l.prod, l.hml, l.review].includes(pr));
    if (linha) return { linha, caixa };
  }
  return null;
}
const linhasDaLeitura = (mesa) => Object.values(mesa?.leitura?.grupos ?? {}).flat();

/** Quem segura a Change: na Mesa, a raiz da `espera` da linha; fora dela, a dependência pendente do passo atual. */
function esperaDa(state, achada) {
  const deps = state.dependencias ?? [];
  if (achada) {
    const e = achada.linha.espera;
    if (!e?.em_espera) return null;
    const raiz = e.raizes?.[0] ?? {};
    const l = e.linhas?.[0] ?? {};
    const dep = deps.find((d) => d.ordem === l.ordem) ?? {};
    const semPr = raiz.tipo === 'author';
    return {
      ordem: l.ordem ?? dep.ordem, ambiente: l.ambiente ?? dep.ambiente ?? e.ambiente, oque: l.oque ?? dep.oque, antes: dep.antes ?? null,
      repo: semPr ? null : raiz.repo ?? null, numero: semPr ? null : raiz.numero ?? null, login: e.cobranca?.login ?? raiz.login ?? null,
    };
  }
  const ambiente = AMBIENTE_DO_PASSO[state.trilha?.atual?.passo];
  const dep = ambiente && deps.find((d) => d.situacao !== 'met' && String(d.ambiente).toUpperCase().startsWith(ambiente));
  if (!dep) return null;
  return { ordem: dep.ordem, ambiente: dep.ambiente, oque: dep.oque, antes: dep.antes ?? null, repo: dep.ref?.repo ?? null, numero: dep.ref?.numero ?? null, login: null };
}

/** O PR de quem segura, como o Dev-flow o leu (obs.dependencies[].citados): "Draft", "aberto", "merjado", "fechado" ou null. */
function estadoDoPrCitado(obs, repo, numero) {
  const citado = (obs.dependencies ?? []).flatMap((d) => d.citados ?? []).find((c) => c.repo === repo && c.numero === numero);
  const pr = citado?.prs?.find((p) => p.number === numero);
  if (!pr) return null;
  if (pr.isDraft) return 'Draft';
  return { OPEN: 'aberto', MERGED: 'merjado', CLOSED: 'fechado' }[pr.state] ?? null;
}

/**
 * Tudo o que a ficha mostra.
 * @param {{state: object, obs: object, comando?: string, url?: string, github?: object}} dados  a saída de flow.sh --json
 * @param {{raia: string, pr: number, agora: number, mesa: object | null}} contexto  mesa: a raia de GET /api/mesa, se houver
 */
/** A Mesa sobre a Change, na Ficha: os botões da linha dela na gaveta e as Ações em curso sobre ela, cada uma abrindo. */
function mesaDaChange(mesa, achada, { agora, maquinas, podeAgir }) {
  if (!mesa || !achada) return { acoes: [], emCurso: [], fora: [] };
  const n = numeroDaChange(achada.linha);
  const g = gaveta(mesa, achada.caixa.id, maquinas, agora, { podeAgir });
  const linha = g && [...g.linhas, ...g.espera].find((l) => l.pr === achada.linha.prod);
  return {
    acoes: (linha?.botoes ?? []).map((b) => (b.acao === 'conferir' ? { ...b, t: '▶ conferir a Espera' } : b)),
    emCurso: (mesa.andamento ?? []).filter((a) => a.changes.some((c) => c.change === n)).map((a) => ({
      titulo: a.titulo, estado: seloDaAcao(a).t, resumo: a.motivo ?? null, href: rotaDaAcao(mesa.id, a.id),
    })),
    // O review de fora desta Change, ou a Train de fora viva no repositório (uma por repositório: tira o ▶ das duas esteiras).
    fora: movimentosDeFora(mesa).filter((p) => (p.passo === 'review' ? daLinha(achada.linha, p.pr) : ['staging', 'production'].includes(achada.caixa.id)))
      .map((p) => linhaDeFora(mesa, p, maquinas, agora)).map(({ titulo, frase, quem }) => ({ titulo, frase, quem })),
  };
}

/**
 * `maquinas` e `podeAgir` (do GET /api/mesa) dão os botões da Mesa sobre a Change; sem eles, a Ficha só lê.
 */
export function fichaDaChange(dados, { raia, pr, agora, mesa = null, maquinas = [], podeAgir = false }) {
  const { state, obs } = dados;
  const trilha = state.trilha ?? { passos: [] };
  const atual = trilha.atual ?? null;
  const achada = linhaNaMesa(mesa, pr);
  const nomeDaRaia = mesa?.nome ?? raia;
  // Os links de PR saem do endereço do repositório que o Dev-flow manda (`url`), sem GitHub escrito aqui.
  const origem = URL.canParse(dados.url ?? '') ? new URL(dados.url) : null;
  const repo = origem ? origem.pathname.replace(/^\/|\/$/g, '') : mesa?.leitura?.github ?? '';
  const linkDoPr = (r, n) => (origem && r && n ? `${origem.origin}/${r}/pull/${n}` : null);
  const prodPr = (obs.prs ?? []).find((p) => p.number === pr) ?? prDaBase(obs, obs.production);
  const hmlPr = obs.single_environment ? null : prDaBase(obs, obs.staging);
  const prodNo = prDaBase(obs, obs.production ?? obs.mainline) ?? prodPr;
  const autor = prodPr?.author ?? achada?.linha.autor ?? null;
  const rodadas = (obs.events ?? []).filter((e) => e.type === 'review').length;
  const espera = esperaDa(state, achada);
  const ambienteDaEspera = espera ? nomeDoAmbiente(espera.ambiente) : null;
  const quemSegura = espera && (espera.numero ? `${curtoDoRepo(espera.repo)}#${espera.numero}` : `@${espera.login}`);
  const estadoDoQuem = espera?.numero ? estadoDoPrCitado(obs, espera.repo, espera.numero) : null;
  // O jp chama de pipeline_failed também o cancelado: pelas execuções do PR, a Ficha separa os dois.
  const cancelado = (w) => {
    const soltas = ((obs.prs ?? []).find((p) => p.number === w.pr)?.pipeline?.execucoes ?? []).filter((e) => !e.coberta);
    return w.code === 'pipeline_failed' && soltas.some((e) => e.conclusao === 'cancelled') && !soltas.some((e) => ['failure', 'error', 'timed_out'].includes(e.conclusao));
  };
  const fatoLido = fatoEmPortugues(state.desde?.fato);
  const fato = (state.warnings ?? []).some(cancelado) ? fatoLido?.replace(/^Pipeline falhou/, 'Pipeline cancelado') : fatoLido;
  const desdeMs = instante(state.desde?.at);
  const prazo = state.prazo ?? null;
  const sua = atual?.quem?.sua ?? false;
  const vezDoAtual = sua ? 'sua' : state.next_actor === 'author' ? 'autor' : 'maintainer';
  // O passo de review do plugin vai do self-review à Aprovação: quem diz se alguém revisa agora é a Mesa (a sessão da
  // Mesa, a de fora, o rascunho). Fora da Mesa não há como saber, e a nota fica a da Vez.
  const noReview = atual?.passo === 'review' && achada?.caixa.id === 'revisar';
  const review = noReview ? reviewDaChange(mesa, achada.linha, maquinas) : null;
  const ninguem = noReview && !review && vezDoAtual !== 'autor';

  // ---------- situação ----------
  let vez = null;
  if (state.next_actor) {
    vez = { texto: sua ? 'a Vez é sua' : state.next_actor === 'author' && autor ? `a Vez é de @${autor}` : 'a Vez é de um Maintainer', sua };
  }
  const frases = [];
  if (fato && prazo) frases.push(`${maiuscula(fato)} há ${diasUteisDe(prazo.passados)}.`);
  else if (fato && desdeMs != null) frases.push(`${maiuscula(fato)} em ${diaMes(desdeMs)}.`);
  if (review) frases.push(`${maiuscula(review.texto)}.`);
  else if (ninguem) frases.push('Ninguém está revisando ainda.');
  if (espera) {
    const login = espera.login ? ` com @${espera.login}` : '';
    let que = `que ainda não chegou a ${ambienteDaEspera}`;
    if (estadoDoQuem === 'Draft' || estadoDoQuem === 'aberto') que = `que ainda está ${estadoDoQuem === 'Draft' ? 'em Draft' : 'aberto'}${login}`;
    frases.push(espera.numero
      ? `Não sobe para ${ambienteDaEspera} porque depende do ${quemSegura} (${espera.oque}), ${que}.`
      : `Não sobe para ${ambienteDaEspera} porque depende de @${espera.login} (${espera.oque}), sem PR.`);
  }

  // ---------- Bundle ----------
  const membros = obs.bundle?.situacoes ?? obs.bundle?.membros ?? [];
  const reviewFeito = trilha.passos.find((p) => p.id === 'review')?.marca === 'done';
  const bundle = membros.length < 2 ? null : membros.map((m) => {
    const proprio = m.proprio ?? m.repo === repo;
    let sit = BUNDLE[m.situacao] ?? 'sem leitura';
    let tom = BUNDLE_OK.has(m.situacao) ? 'ok' : 'espera';
    if (proprio) {
      sit = SITUACAO_CURTA[atual?.passo] ?? sit;
      tom = reviewFeito ? 'ok' : 'espera';
    } else if (m.em_preparo) sit = 'em preparo';
    return { repo: m.nome, pr: m.prod, href: linkDoPr(m.repo, m.prod), este: proprio ? '(esta)' : '', sit, tom };
  });

  // ---------- avisos e selos ----------
  const avisos = [
    ...(state.blockers ?? []).map((b) => textoDoAviso(b, 'bloqueio')),
    ...(state.warnings ?? []).map((w) => textoDoAviso(cancelado(w) ? { ...w, code: 'pipeline_canceled' } : w, 'aviso')),
  ];
  const selos = [
    state.estacionada && { tipo: 'estacionada', t: 'estacionada' },
    state.dormente && { tipo: 'dormente', t: 'dormente' },
    espera && { tipo: 'espera', t: '‖ em Espera' },
    prazo && { tipo: 'prazo', t: `${prazo.passados} de ${diasUteisDe(prazo.dias)}${prazo.passados > prazo.dias ? ' · passou do prazo' : ''}` },
    rodadas && { tipo: 'rodadas', t: `${contar(rodadas, 'rodada', 'rodadas')} de review` },
    ...avisos.filter((a) => a.selo).map((a) => ({ tipo: 'aviso', t: a.selo })),
    bundle && { tipo: 'bundle', t: `Bundle com ${membros.filter((m) => !(m.proprio ?? m.repo === repo)).map((m) => m.nome).join(', ')}` },
  ].filter(Boolean);

  // ---------- Track ----------
  const aberturas = trilha.passos.map((p) => (p.marca === 'pending' ? null : ABRE_O_PASSO[p.id]?.(obs) ?? null));
  const fimDe = (i) => aberturas.slice(i + 1).find((m) => m != null) ?? null;
  const passos = trilha.passos.map((p, i) => {
    let nota = '';
    if (p.marca === 'done') {
      const fim = fimDe(i);
      const data = fim != null ? diaMes(fim) : '';
      nota = p.id === 'review' && rodadas ? [`${contar(rodadas, 'rodada', 'rodadas')}`, data].filter(Boolean).join(' · ') : data;
    } else if (p.marca === 'current') {
      const daVez = { sua: 'sua Vez', autor: 'Vez do autor', maintainer: 'Vez de um Maintainer' }[vezDoAtual];
      if (espera) nota = 'parada · ‖ Espera';
      else if (review) nota = review.curto;
      else if (ninguem) nota = `esperando um revisor · ${daVez}`;
      else nota = daVez;
    } else if (p.vez === 'author') nota = 'Vez do autor';
    // Parado: o passo é o atual, mas ninguém está nele (o review que ainda não começou).
    return { id: p.id, nome: NOMES[p.id] ?? p.titulo, marca: p.marca, nota, pausa: p.marca === 'current' && Boolean(espera), parado: p.marca === 'current' && ninguem };
  });
  const pendentes = (state.dependencias ?? []).filter((d) => d.situacao !== 'met');
  const quadro = !atual ? [] : [
    {
      rot: 'ANTES', tipo: 'antes',
      t: pendentes.length
        ? pendentes.map((d) => (d.ref ? `${curtoDoRepo(d.ref.repo)}#${d.ref.numero} em ${nomeDoAmbiente(d.ambiente)} (Pipeline verde lá)` : `${d.oque} (sem PR)`)).join('; ')
        : 'nada pendente',
    },
    {
      rot: 'AGORA', tipo: 'agora',
      t: `${dados.comando ? dados.comando.replace(/^\/jp:/, '') : atual.agora}, ${{ sua: 'na sua Vez', autor: 'na Vez do autor', maintainer: 'na Vez de um Maintainer' }[vezDoAtual]}`,
    },
    { rot: 'DESTRAVA', tipo: 'destrava', t: DESTRAVA[atual.passo]?.({ hml: hmlPr?.number, prod: prodNo?.number }) ?? 'o fim deste passo' },
    {
      rot: 'DEPOIS', tipo: 'depois',
      t: (atual.depois ?? []).map((d) => {
        const id = trilha.passos.find((p) => p.titulo === d.texto)?.id;
        return `${NOMES[id] ?? d.texto}${d.vez === 'author' ? ' (autor)' : ''}`;
      }).join(', depois ') || 'o ciclo fecha',
    },
  ];

  // ---------- tempo e fatias ----------
  const inicioDoPar = aberturaDoPar(obs);
  const total = inicioDoPar != null ? diasUteis(inicioDoPar, agora) : null;
  let tempo = null;
  if (prazo || desdeMs != null) {
    const passados = prazo ? prazo.passados : diasUteis(desdeMs, agora);
    const escala = Math.max(total ?? 0, passados, prazo?.dias ?? 0) || 1;
    tempo = {
      numero: numero(passados),
      de: prazo ? `de ${diasUteisDe(prazo.dias)} de prazo` : `${passados > 0 && passados < 2 ? 'dia útil' : 'dias úteis'} no passo`,
      barra: umaCasa((passados / escala) * 100),
      prazo: prazo ? umaCasa((prazo.dias / escala) * 100) : null,
      listrada: Boolean(espera),
      tom: state.criticidade ?? null,
      inicio: desdeMs != null ? [diaMes(desdeMs), fato].filter(Boolean).join(', ') : '',
      fim: total != null ? diasUteisDe(total) : '',
      nota: espera ? `Listrada porque está em Espera: a idade desta conta para quem segura (${quemSegura}), não para a Mesa.` : null,
    };
  }
  const pedacos = trilha.passos.flatMap((p, i) => {
    const inicio = aberturas[i];
    const fim = p.marca === 'current' ? agora : fimDe(i);
    if (inicio == null || fim == null) return [];
    const d = diasUteis(inicio, fim);
    if (d < 0.05) return [];
    const nome = NOMES[p.id] ?? p.titulo;
    const extra = `${p.id === 'review' && rodadas ? `, ${contar(rodadas, 'rodada', 'rodadas')}` : ''}${p.marca === 'current' ? ', até agora' : ''}`;
    return [{ id: p.id, d, t: `${nome}: ${dias(d)}${extra}`, curto: `${CURTOS[p.id] ?? nome} · ${numero(d)}` }];
  });
  const soma = pedacos.reduce((t, f) => t + f.d, 0);
  const fatias = {
    titulo: total != null ? `Onde foram os ${diasUteisDe(total)} desde a abertura` : 'Onde foi o tempo',
    lista: pedacos.map(({ d, ...f }) => ({ ...f, w: (d / soma) * 100 })),
  };

  // ---------- linha do tempo ----------
  const quem = (actor) => (actor && actor === obs.viewer ? 'você' : actor ? `@${actor}` : 'GitHub');
  const rotuloDoPr = (p) => (p.base === obs.staging && !obs.single_environment ? 'Staging' : 'Production');
  const eventos = [];
  const abertos = new Map();
  for (const p of obs.prs ?? []) {
    if (instante(p.createdAt) == null) continue;
    abertos.set(p.createdAt, [...(abertos.get(p.createdAt) ?? []), p]);
    if (instante(p.mergedAt) != null) {
      eventos.push({ at: instante(p.mergedAt), lado: 'github', tipo: 'github', t: `merge do #${p.number} (${rotuloDoPr(p)})`, quem: quem(p.mergedBy) });
    }
  }
  for (const [at, prs] of abertos) {
    eventos.push({ at: instante(at), lado: 'github', tipo: 'github', t: `abriu o ${prs.map((p) => `#${p.number} (${rotuloDoPr(p)})`).join(' e o ')}`, quem: quem(prs[0].author) });
  }
  let rodada = 0;
  const doDevflow = (obs.events ?? []).filter((e) => instante(e.at) != null).sort((a, b) => instante(a.at) - instante(b.at));
  for (const e of doDevflow) {
    let t;
    let tipo;
    if (e.type === 'selfreview') {
      t = rodada ? `self-review PRONTO, respondeu a rodada ${rodada}` : 'self-review PRONTO';
      tipo = 'self';
    } else if (e.type === 'review') {
      rodada += 1;
      const achados = /(\d+) achados?/.exec(e.note ?? '');
      t = `review, rodada ${rodada}${achados ? `: ${contar(Number(achados[1]), 'achado', 'achados')}` : ''}`;
      tipo = 'review';
    } else ({ t, tipo } = EVENTOS[e.type] ?? { t: `evento ${e.type} do Dev-flow`, tipo: 'outro' });
    eventos.push({ at: instante(e.at), lado: e.actor && e.actor === autor ? 'autor' : 'maint', tipo, t, quem: quem(e.actor) });
  }
  const lido = instante(dados.github?.read_until);
  if (lido != null) eventos.push({ at: lido, lado: 'github', tipo: 'github', t: 'Dev-flow leu o GitHub', quem: 'GitHub', fora: true });
  const linhaDoTempo = eixo(eventos, agora);
  linhaDoTempo.titulo = rodadas ? `Linha do tempo · ${contar(rodadas, 'rodada de review', 'rodadas de review')}` : 'Linha do tempo';

  // ---------- Espera ----------
  let corrente = null;
  if (espera) {
    const outras = espera.numero ? linhasDaLeitura(mesa).filter((l) => l.espera?.em_espera
      && l.espera.raizes?.[0]?.repo === espera.repo && l.espera.raizes?.[0]?.numero === espera.numero && l.prod !== pr) : [];
    corrente = {
      esta: { rot: `esta · ${nomeDaRaia}`, pr: `#${pr}`, sit: `${SITUACAO_CURTA[atual?.passo] ?? 'na Mesa'}, parada` },
      quem: espera.numero
        ? { rot: curtoDoRepo(espera.repo), pr: `#${espera.numero}`, href: linkDoPr(espera.repo, espera.numero), sit: [estadoDoQuem, espera.login && `@${espera.login}`].filter(Boolean).join(' · ') || 'pendente' }
        : { rot: 'sem PR', pr: espera.login ? `@${espera.login}` : '—', href: null, sit: 'dependência sem PR' },
      linha: `Linha ${espera.ordem}, ${ambienteDaEspera}: "${espera.oque}"${espera.antes ? `, antes: ${espera.antes}` : ''}.`,
      segura: outras.length
        ? `Quem segura: o #${espera.numero} segura ${outras.length + 1} Publicações (esta e ${outras.map((l) => `a #${l.prod}`).join(', ')}).`
        : null,
    };
  }

  const github = dados.github ?? {};
  return {
    pr,
    titulo: prodPr?.title ?? achada?.linha.titulo ?? '',
    raia: { nome: nomeDaRaia, cor: mesa?.cor ?? null },
    branch: obs.branch ?? '',
    autor,
    par: [hmlPr && { rot: 'Staging', pr: hmlPr.number }, prodNo && { rot: 'Production', pr: prodNo.number }]
      .filter(Boolean).map((p) => ({ ...p, href: linkDoPr(repo, p.pr) })),
    toca: [obs.touched_services?.length ? `toca ${obs.touched_services.join(', ')}` : null, obs.has_migration ? 'com migração' : 'sem migração'].filter(Boolean).join(' · '),
    github: linkDoPr(repo, pr),
    // A página da Change no Dev-flow (<DEVFLOW_URL>/demandas/<dono>/<nome>/<pr>) precisa do DEVFLOW_URL, que não chega à página.
    devflow: null,
    volta: voltaDaFicha(raia, pr, mesa),
    criticidade: state.criticidade ?? null,
    situacao: { numero: String(state.state ?? ''), frase: maiuscula(state.label ?? ''), vez, texto: frases.join(' ') },
    selos,
    trilha: { passos, quadro },
    tempo,
    fatias,
    linhaDoTempo,
    espera: corrente,
    bundle,
    avisos,
    mesa: mesaDaChange(mesa, achada, { agora, maquinas, podeAgir }),
    rodape: [lido != null ? `GitHub lido pelo Dev-flow até ${horaMin(lido)}${github.partial ? ' (leitura parcial)' : ''}` : null, `fonte: flow.sh --json --pr ${pr}`]
      .filter(Boolean).join(' · '),
  };
}

/** O eixo da linha do tempo: os dias úteis do primeiro evento até agora; cada ponto na raia dele, na posição do instante. */
function eixo(eventos, agora) {
  const ordem = [...eventos].sort((a, b) => a.at - b.at);
  const base = inicioDoDia(ordem[0]?.at ?? agora);
  const dias = [];
  for (let d = base; d <= agora; d = proximoDia(d)) if (diaUtil(d)) dias.push(d);
  const n = Math.max(1, dias.length);
  const x = (ms) => Math.min(100, (diasUteis(base, ms) / n) * 100);
  // shortcut: com muitos dias, só um rótulo a cada `passo` (no máximo ~8); o eixo segue exato.
  const passo = Math.ceil(dias.length / 8) || 1;
  const pontos = (lado) => ordem.filter((e) => e.lado === lado).map((e) => ({ x: x(e.at), tipo: e.tipo, t: `${diaMes(e.at)} · ${e.t}` }));
  return {
    raias: [{ nome: 'Autor', pontos: pontos('autor') }, { nome: 'Maintainer', pontos: pontos('maint') }, { nome: 'GitHub', pontos: pontos('github') }],
    dias: dias.filter((_, i) => i % passo === 0).map((d) => ({ t: diaMes(d), x: x(d) })),
    lista: ordem.filter((e) => !e.fora).reverse().map((e) => ({ quando: `${diaMes(e.at)} ${horaMin(e.at)}`, t: e.t, quem: e.quem, tipo: e.tipo })),
  };
}
