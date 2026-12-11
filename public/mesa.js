// O modelo da tela da Mesa: puro, sem DOM. Recebe as raias como o GET /api/mesa as entrega e devolve o que cada caixa,
// gaveta, estado e busca mostram. A vista (mesa-view.js) só desenha.
import { quandoFoi, rotaDoProjeto } from './projetos.js';

const PREFIXO = '#/mesa';

/** As quatro caixas, na ordem do mapa, e o grupo da Fila que cada uma lê. */
export const CAIXAS = [
  { id: 'revisar', nome: 'Revisar', grupo: 'revisar', vazia: 'nada esperando review', frase: 'self-review feito, esperando você', coluna: 'self-review feito, esperando você' },
  { id: 'staging', nome: 'Staging', grupo: 'publicarHml', vazia: 'nada aprovado', frase: 'aprovadas, esperando subir para Staging', coluna: 'aprovadas, falta o merge' },
  { id: 'validacao', nome: 'Validação', grupo: 'validacao', vazia: 'ninguém validando', frase: 'com os autores, validando em Staging', coluna: 'validar ou reprovar' },
  { id: 'production', nome: 'Production', grupo: 'publicarProd', vazia: 'nada para subir', frase: 'validadas, esperando subir para Production', coluna: 'validadas em Staging' },
];
const AMBIENTE = { staging: 'Staging', production: 'Production' };

const contar = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const nomeDa = (maquinas, id) => maquinas.find((m) => m.id === id)?.nome ?? id;
const noNa = (maquinas, id) => `${id === 'mac' ? 'no' : 'na'} ${nomeDa(maquinas, id)}`;
const artigo = (maquinas, id) => `${id === 'mac' ? 'O' : 'A'} ${nomeDa(maquinas, id)}`;
const emEspera = (l) => Boolean(l.espera?.em_espera);
const linhasDe = (raia, caixa) => raia.leitura?.grupos?.[caixa.grupo] ?? [];
export const daLinha = (l, pr) => pr != null && (l.review === pr || l.hml === pr || l.prod === pr);
const rascunhoDe = (raia, l) => (raia.rascunhos ?? []).find((r) => r.pr === l.review || r.pr === l.hml);
const passoDe = (raia, l) => (raia.passos ?? []).find((p) => p.passo === 'review' && daLinha(l, p.pr));
const maisAntiga = (linhas) => [...linhas].sort((a, b) => Date.parse(a.desde) - Date.parse(b.desde));
/** O número da Change, o que a Mesa mostra e o POST /api/mesa/acao recebe em `prs`. */
export const numeroDaChange = (l) => l.prod ?? l.hml ?? l.review;
const numero = numeroDaChange;
const MODO_DA_ACAO = { review: 'revisao', publicar_review: 'revisao', login: 'livre' };
const modoDa = (a) => MODO_DA_ACAO[a.acao] ?? 'publicacao';
const NOME_DO_MODO = { revisao: 'Revisão', publicacao: 'Publicação', livre: 'Livre' };
const ativa = (a) => a.estado === 'esperando' || a.estado === 'rodando';
/** A chave de `abrindo` (o ▶ pedido, à espera da resposta do POST): a raia e a Change. */
export const chaveDeAbrindo = (raiaId, change) => `${raiaId}#${change}`;
const abrindoDe = (raia, l, abrindo) => abrindo?.has(chaveDeAbrindo(raia.id, numero(l))) ?? false;
/** O status de um ▶ que acabou de ir: a máquina escolhida, ou a da Escolha (null). */
const abrindoEm = (maquinas, m, review) => `abrindo a sessão${review ? ' de review' : ''} ${m ? noNa(maquinas, m) : 'onde a Escolha sugerir'}…`;
/** A sessão de uma ação da Mesa em palavras: o que o Clawd dela mostra (trabalhando, pede você, o turno acabou). */
const SITUACAO_DA_SESSAO = { working: 'trabalhando', waiting: 'pede você', error: 'deu erro', idle: 'espera você', ended: 'sessão encerrada' };
/** A sessão da ação da Mesa parou e espera você (o OK da Train, uma pergunta, um erro): a linha mostra a última fala dela. */
const parada = (a) => a.estado === 'rodando' && !a.emFundo && ['idle', 'waiting', 'error'].includes(a.situacao);
/** A última fala termina numa pergunta? Senão a sessão parou no meio do trabalho, sem pedir nada. */
const perguntou = (a) => /\?\s*$/.test(String(a.resumo ?? '').trim());
const CORTE = 240;
/** Um texto longo em leitura rápida: o começo e, se ele foi cortado, o inteiro. */
const cortado = (t) => (t ? { curto: t.length > CORTE ? `${t.slice(0, CORTE - 1)}…` : t, inteiro: t.length > CORTE ? t : null } : null);
/**
 * As máquinas onde a raia tem o clone (as pastas cadastradas no projeto, menos as que faltam no disco). Sem a lista
 * `clones` (servidor velho), todas.
 */
export function maquinasDaRaia(raia, maquinas) {
  const semClone = new Set((raia.semClone ?? []).map((s) => s.maquina));
  return maquinas.filter((m) => (raia.clones ? raia.clones.includes(m.id) : true) && !semClone.has(m.id));
}
const acoesDa = (raia, caixaId) => (raia.acoes ?? []).filter((a) => a.caixa === caixaId);
/** A ação da Mesa em curso sobre a Change (esperando ou rodando), ou undefined. */
/** A Ação ativa (tabela acao, o Andamento) da Change, ou null: no lugar do ▶ vem o selo dela. */
const novaDe = (raia, l) => (raia.andamento ?? []).find((a) => a.changes.some((c) => c.change === numero(l))) ?? null;
const acaoDe = (raia, l) => (raia.acoes ?? []).find((a) => ativa(a) && a.change != null && a.change === numero(l));
const chaveDoPasso = (p) => (p.passo === 'review' ? `review-${p.pr}` : `esteira-${p.ambiente === 'production' ? 'prod' : 'hml'}`);
/** O passo do Dev-flow é de uma ação da Mesa (mesma chave e mesma máquina)? Ele não aparece de novo como "fora". */
const daMesa = (raia, p) => (raia.acoes ?? []).some((a) => a.estado === 'rodando' && a.chave === chaveDoPasso(p) && a.maquina === p.maquina)
  // A aguardando e a Divergência não têm sessão viva: o passo vivo na máquina delas é de fora (é ele que segura a aguardando).
  || (raia.andamento ?? []).some((a) => !['aguardando', 'divergencia'].includes(a.estado) && a.maquina === p.maquina && (p.passo === 'review' ? a.tipo === 'review' && a.pr === p.pr
    : p.passo === 'train' && (a.tipo === 'train' || a.tipo === 'release') && a.caixa === p.ambiente));
/**
 * O Movimento de fora: as Sessões de passo vivas da leitura que não são de uma Ação nossa com a mesma chave. Sai só da
 * leitura e não é gravado; tira o ▶ da Change pelo passoDe (review) e pela trainViva (esteira).
 */
export const movimentosDeFora = (raia) => (raia.passos ?? []).filter((p) => !daMesa(raia, p));
/** A release ou a Train da Mesa em curso (a Divergência não segura a esteira), ou undefined. */
const publicacaoDa = (raia, caixaId = null) => (raia.andamento ?? []).find((a) => (a.tipo === 'release' || a.tipo === 'train')
  && a.estado !== 'divergencia' && (!caixaId || a.caixa === caixaId));
/** A Train viva no repositório, de fora ou da Mesa: o nome do ambiente, ou null. Uma por repositório (regra do jp). */
function trainViva(raia) {
  const fora = (raia.passos ?? []).find((p) => p.passo === 'train');
  if (fora) return AMBIENTE[fora.ambiente] ?? fora.ambiente;
  const mesa = publicacaoDa(raia);
  return mesa ? AMBIENTE[mesa.caixa] : null;
}
/** Quando começou a Train viva da caixa (ms), para a gaveta contar as que subiram desde então; null sem Train. */
export function inicioDaTrain(raia, caixaId) {
  if (!AMBIENTE[caixaId]) return null;
  const fora = (raia.passos ?? []).find((p) => p.passo === 'train' && p.ambiente === caixaId);
  const desde = fora ? (typeof fora.desde === 'string' ? Date.parse(fora.desde) : fora.desde) : null;
  if (Number.isFinite(desde)) return desde;
  return publicacaoDa(raia, caixaId)?.pedidaEm ?? null;
}

const ESTADO_DO_WORKFLOW = { success: 'ok', failure: 'falhou', cancelled: 'falhou', timed_out: 'falhou' };
/** As execuções do Pipeline de uma Change em curso: verde, falhou ou rodando, com o endereço no Woodpecker. */
function workflowsDe(p) {
  return (p.pipeline?.execucoes ?? []).map((e) => ({
    nome: e.workflow, url: e.url,
    estado: ESTADO_DO_WORKFLOW[e.conclusao] ?? (e.status === 'completed' ? 'ok' : 'rodando'),
  }));
}
/** O botão Reexecutar (#126): a Ação reexecutar_pipeline da Change, no PR do ambiente da caixa, com a confirmação. */
const reexecutarDe = (change, pr, caixa, t = 'Reexecutar') => ({
  t, acao: 'reexecutar_pipeline', caixa, prs: [change], classe: 'aceso', titulo: `Reexecutar o Pipeline do #${pr}?`, botao: 'Reexecutar',
  confirma: `O Woodpecker abre uma execução nova do Pipeline do #${pr}. A Ação valida quando ela ficar verde e o Dev-flow registrar a subida para ${caixa === 'production' ? 'Production' : 'Staging'}.`,
});
const segundosEmTexto = (s) => (s == null ? '' : s < 60 ? `${s} s` : `${Math.round(s / 60)} min`);
/**
 * O Pipeline da Ação aberta e da Ficha (GET /api/mesa/pipeline/<raia>/<pr>), de um PR (ou de todos, se ele não tiver).
 * Sem token, o status e o link de cada workflow; com token, os passos (com o workflow no nome quando há mais de um) e
 * o fim do log do passo que falhou. O erro do Woodpecker (token vencido, fora do ar) fica, com o status no lugar.
 * Com token e o PR no ambiente da caixa da Change (`caixa` da rota), o botão Reexecutar.
 */
export function pipelineDaVista(dados, pr = null) {
  const todos = dados?.prs ?? [];
  const doPr = todos.filter((p) => p.pr === pr);
  return (doPr.length ? doPr : todos).map((p) => {
    const ws = p.detalhe?.workflows;
    const passos = ws?.length
      ? ws.flatMap((w) => w.passos.map((s) => ({ nome: ws.length > 1 ? `${w.nome} · ${s.nome}` : s.nome, estado: s.situacao, tempo: segundosEmTexto(s.duracao) })))
      : workflowsDe({ pipeline: p }).map((w) => ({ nome: w.nome, estado: w.estado, tempo: '' }));
    const log = p.detalhe?.log;
    // Rodando, não há o que reexecutar.
    const pode = Boolean(p.detalhe && !p.detalhe.erro && p.caixa && dados.change && !ws?.some((w) => w.situacao === 'rodando'));
    return {
      pr: p.pr, link: p.execucoes.find((e) => e.url)?.url ?? null, erro: p.detalhe?.erro ?? null, passos,
      botao: pode ? reexecutarDe(dados.change, p.pr, p.caixa) : null,
      log: log?.linhas?.length ? { passo: log.passo, texto: log.linhas.join('\n') } : null,
    };
  });
}
const falhou = (p) => workflowsDe(p).some((w) => w.estado === 'falhou');
const nomesQueFalharam = (p) => workflowsDe(p).filter((w) => w.estado === 'falhou').map((w) => w.nome).join(', ');
function textoDoCurso(p, ambiente) {
  if (falhou(p)) return `merge feito · o Pipeline de ${ambiente} falhou: ${nomesQueFalharam(p)}`;
  if (p.migracao) return 'merge feito · falta a migração manual';
  if (!workflowsDe(p).length) return 'merge feito · o Pipeline ainda não foi lido';
  return `merge feito · Pipeline de ${ambiente} rodando`;
}
const abrirNoCi = (p) => {
  const w = workflowsDe(p).find((x) => x.estado === 'falhou' && x.url);
  return w ? { t: 'Abrir no Woodpecker', href: w.url, classe: 'leve', fora: true } : null;
};
/** Por que nada da ordem sobe: a Change em curso cujo Pipeline falhou segura a Train inteira (regra do jp). */
function porqueDaTrain(plano, ambiente) {
  const presa = plano.emCurso.find(falhou);
  if (presa) return `Nada da ordem sobe enquanto o #${presa.prod} não terminar o Pipeline: o ${nomesQueFalharam(presa)} de ${ambiente} falhou. Rode de novo no Woodpecker ou corrija na branch.`;
  return plano.motivo;
}

/**
 * A Esteira de uma Train (Por vez + Esteira): as que subiram, a em curso com o Pipeline de cada workflow, a ordem que
 * falta e as de fora, em Espera. O plano vem de GET /api/mesa/train; `subiram` só existe com a Train viva.
 */
export function esteiraDaTrain(plano, caixaId, github = null) {
  const ambiente = AMBIENTE[caixaId];
  const passo = (p, estado, texto, extra = {}) => ({ pr: p.prod, titulo: p.titulo, autor: p.autor, estado, texto, ...extra });
  const passos = [
    ...(plano.subiram ?? []).map((p) => passo(p, 'feito', 'subiu · saiu da Train')),
    ...plano.emCurso.map((p) => passo(p, falhou(p) ? 'falhou' : 'agora', textoDoCurso(p, ambiente), {
      workflows: workflowsDe(p), botoes: [abrirNoCi(p)].filter(Boolean),
    })),
    ...plano.ordem.map((p) => passo(p, 'fila', p.encosta ? 'na fila · por último: mexe nos arquivos de outra' : 'na fila')),
  ];
  const feitas = (plano.subiram ?? []).length;
  return {
    progresso: { feitas, total: passos.length, texto: `${feitas} de ${passos.length} subiram · ${contar(passos.length - feitas, 'falta', 'faltam')}${plano.espera.length ? ` · ${plano.espera.length} fora, em Espera` : ''}` },
    porque: porqueDaTrain(plano, ambiente),
    passos,
    fora: plano.espera.map((p) => ({ pr: p.prod, titulo: p.titulo })),
    github,
  };
}

/**
 * A raia aceita ▶ que abrem sessão? Pede o podeAgir (o launch, o claude e o jp do Mac), uma leitura sem erro (o Dev-flow
 * fora some com eles, spec Desvio 14) e você revisor. Medindo mantém.
 */
const podeAbrir = (raia, podeAgir) => Boolean(podeAgir && raia.leitura && !raia.erro && raia.leitura.souRevisor);
/** A Change não tem nada andando: fora da Espera, sem Sessão de passo, sem ação da Mesa (nem pedida agora) e, em Revisar, sem rascunho. */
const livre = (raia, caixa, l, abrindo) => !emEspera(l) && !acaoDe(raia, l) && !novaDe(raia, l) && !abrindoDe(raia, l, abrindo)
  && !(caixa.id === 'revisar' && (passoDe(raia, l) || rascunhoDe(raia, l)));

/** O veredito do rascunho: o jp grava `approved` (antes `aprovado`) ou `review`, que é pedir mudanças. */
const aprovadoDe = (r) => /^(approved|aprovado)$/i.test(String(r?.veredito ?? ''));
/**
 * O rascunho em leitura rápida (Desvio 16): o veredito em palavras, o resumo da linha do Veredito, os motivos (os `###`
 * de Bloqueadores, Achados e Ressalvas), o que o review pede você decidir e o texto todo.
 */
export function leituraDoRascunho(r) {
  const aprovado = aprovadoDe(r);
  const resumo = String(r.resumo ?? '').replace(/^(approved|aprovado|review)\b[.:]?\s*/i, '').replace(/^\((.*)\)$/, '$1').trim();
  return {
    aprovado, veredito: aprovado ? 'aprovado' : 'pedindo mudanças', resumo: resumo || contar(r.achados, 'achado', 'achados'),
    motivos: r.motivos ?? [], decidir: r.decidir ?? [], relatorio: r.relatorio ?? null,
  };
}
/** O review da Mesa (uma Ação) terminou a análise e espera você: executando, com o rascunho salvo e a sessão parada. */
const prontoParaDecidir = (raia, l, a) => a.tipo === 'review' && a.estado === 'executando' && Boolean(a.situacao) && a.situacao !== 'working'
  && Boolean(rascunhoDe(raia, l));

/**
 * Em que pé está o review de uma Change de Revisar, ou null quando ninguém está revisando: abrindo (o ▶ acabou de ir),
 * esperando vaga, pela Mesa, fora da Mesa ou com o rascunho pronto. `curto` é o da trilha da Ficha.
 */
export function reviewDaChange(raia, l, maquinas, abrindo = null) {
  if (abrindoDe(raia, l, abrindo)) {
    return { tipo: 'abrindo', curto: 'abrindo o review', texto: abrindoEm(maquinas, abrindo.get(chaveDeAbrindo(raia.id, numero(l))), true) };
  }
  const nova = novaDe(raia, l);
  if (nova && prontoParaDecidir(raia, l, nova)) {
    return { tipo: 'wait', curto: 'review feito, esperando a sua decisão', texto: `review pronto pela Mesa ${noNa(maquinas, nova.maquina)} · esperando a sua decisão` };
  }
  if (nova) {
    const selo = seloDaAcao(nova);
    return { tipo: 'acao', curto: selo.t, texto: `${selo.t}${nova.maquina ? ` ${noNa(maquinas, nova.maquina)}` : ''}` };
  }
  const a = acaoDe(raia, l);
  if (a?.estado === 'esperando') return { tipo: 'vaga', curto: 'review esperando vaga', texto: 'review esperando vaga' };
  if (a && parada(a)) {
    return { tipo: 'wait', curto: `em review pela Mesa · espera você`, texto: `em review pela Mesa ${noNa(maquinas, a.maquina)} · a sessão espera você` };
  }
  if (a) {
    const como = SITUACAO_DA_SESSAO[a.situacao];
    return { tipo: 'mesa', curto: `em review pela Mesa · ${nomeDa(maquinas, a.maquina)}`, texto: `em review pela Mesa ${noNa(maquinas, a.maquina)}${como ? ` · ${como}` : ''}` };
  }
  const r = rascunhoDe(raia, l);
  if (r) return { tipo: 'wait', curto: 'review feito, rascunho pronto', texto: 'rascunho pronto para o seu OK' };
  const p = passoDe(raia, l);
  if (p) return { tipo: 'fora', curto: `em review por @${p.login}`, texto: `em review por @${p.login} ${noNa(maquinas, p.maquina)}` };
  return null;
}

/** O ▶ da caixa (Desvio 5): review / revisar N, release / Train (N), Train (N); nenhum na Validação. */
function botaoDaCaixa(raia, caixa, podeAgir, maquinas, abrindo) {
  if (!podeAbrir(raia, podeAgir) || caixa.id === 'validacao') return null;
  const livres = maisAntiga(linhasDe(raia, caixa).filter((l) => livre(raia, caixa, l, abrindo))).map(numero);
  if (!livres.length) return null;
  if (caixa.id === 'revisar') {
    return { t: livres.length === 1 ? 'review' : `revisar ${livres.length}`, acao: 'review', prs: livres, maquinas: maquinasDaRaia(raia, maquinas).map((m) => m.id) };
  }
  if (trainViva(raia)) return null;
  if (caixa.id === 'staging' && livres.length === 1) return { t: 'release', acao: 'release', caixa: 'staging', prs: livres, ...confirmaRelease(livres[0], caixa.id) };
  return { t: `Train (${livres.length})`, acao: 'train', caixa: caixa.id, ...confirmaTrain(livres.length, caixa.id) };
}

/** O que a Train faz, dito antes de abrir: quantas sobem, uma por vez, e o seu OK antes do primeiro merge. */
const confirmaTrain = (n, caixaId) => ({
  titulo: `Subir ${contar(n, 'Change aprovada', 'Changes aprovadas')} para ${AMBIENTE[caixaId]}?`, botao: `Subir ${contar(n, 'Change', 'Changes')}`,
  confirma: n === 1
    ? 'A Train sobe a Change desta caixa, com o seu Pipeline; as em Espera ficam de fora. A sessão confere e espera o seu OK antes do merge.'
    : `A Train sobe as ${n} Changes desta caixa, uma por vez, cada uma com o seu Pipeline; as em Espera ficam de fora. `
      + 'A sessão monta a ordem, confere todas e espera o seu OK antes do primeiro merge. Para subir uma só, use o ▶ release da linha.',
});
/** O release de uma linha: só essa Change, com o mesmo OK antes do merge. */
const confirmaRelease = (pr, caixaId) => ({
  titulo: `Subir só o #${pr} para ${AMBIENTE[caixaId]}?`, botao: 'Subir este',
  confirma: `Sobe só esta Change, depois das que já estão subindo. A sessão confere e espera o seu OK antes do merge.`,
});

/** A duração de uma ação, de pedida a terminada. */
function duracao(ms) {
  const min = Math.max(1, Math.round(ms / 60_000));
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}`;
}

/** As sessões da Mesa rodando numa caixa, como o Clawd da caixa as desenha (borda do modo, cor da situação). */
const sessoesDaMesa = (raia, caixa, maquinas) => acoesDa(raia, caixa.id).filter((a) => a.estado === 'rodando').map((a) => ({
  tipo: 'mesa', modo: modoDa(a), situacao: a.situacao, sessionId: a.sessionId,
  titulo: `${a.titulo ?? a.acao} · ${nomeDa(maquinas, a.maquina)}`,
}));

/** O endereço da Mesa: #/mesa, a raia aberta, a gaveta de uma caixa ou a Ficha de um PR. */
export function rotaDaMesa(raia, caixa, pr) {
  if (!raia) return PREFIXO;
  const base = `${PREFIXO}/${encodeURIComponent(raia)}`;
  if (pr) return `${base}/ficha/${pr}`;
  return caixa ? `${base}/${caixa}` : base;
}

const ID_DA_ACAO = /^[\w-]{1,80}$/;
/** O endereço da Ação aberta (a gaveta no painel largo, a folha no celular), sobre a raia dela. */
export const rotaDaAcao = (raia, id) => `${rotaDaMesa(raia)}/acao/${id}`;
/** O endereço do histórico das Ações da raia (a gaveta no painel largo, a folha no celular). */
export const rotaDoHistorico = (raia) => `${rotaDaMesa(raia)}/historico`;

/** O que o endereço abre na Mesa, ou null se ele não é da Mesa. Caixa desconhecida abre só a raia. */
export function mesaDoEndereco(hash) {
  const h = String(hash ?? '');
  if (h !== PREFIXO && !h.startsWith(`${PREFIXO}/`)) return null;
  const [raiaCrua, caixa, pr] = h.slice(PREFIXO.length + 1).split('/');
  let raia = null;
  try {
    raia = raiaCrua ? decodeURIComponent(raiaCrua) : null;
  } catch {
    return null;
  }
  if (caixa === 'ficha' && /^\d+$/.test(pr ?? '')) return { raia, caixa: null, pr: Number(pr) };
  if (caixa === 'historico' && raia && !pr) return { raia, caixa: null, pr: null, historico: true };
  if (caixa === 'acao' && raia && ID_DA_ACAO.test(pr ?? '') && h.split('/').length === 5) return { raia, caixa: null, pr: null, acao: pr };
  return { raia, caixa: CAIXAS.some((c) => c.id === caixa) ? caixa : null, pr: null };
}

/** Rascunhos de review prontos que têm linha em Revisar: é a sua vez de dar o OK. */
function prontos(raia) {
  return linhasDe(raia, CAIXAS[0]).filter((l) => rascunhoDe(raia, l));
}

/** Rascunhos sem linha em Revisar: sobraram de PRs que já andaram. */
function sobras(raia) {
  const revisar = linhasDe(raia, CAIXAS[0]);
  return (raia.rascunhos ?? [])
    .filter((r) => !revisar.some((l) => r.pr === l.review || r.pr === l.hml));
}

/** As Sessões de passo que rodam fora da Mesa, na caixa de cada uma. */
function sessoesDa(raia, caixa, maquinas) {
  return movimentosDeFora(raia).flatMap((p) => {
    const onde = nomeDa(maquinas, p.maquina);
    if (caixa.id === 'revisar' && p.passo === 'review') {
      return [{ tipo: 'fora', modo: 'revisao', titulo: `Review #${p.pr} · @${p.login} · ${onde} · fora da Mesa`, passo: p }];
    }
    if (p.passo === 'train' && p.ambiente === caixa.id) {
      return [{ tipo: 'fora', modo: 'publicacao', titulo: `Train de ${AMBIENTE[p.ambiente]} · @${p.login} · ${onde} · fora da Mesa`, passo: p }];
    }
    return [];
  });
}

/**
 * As quatro caixas de uma raia: número (sem as em Espera), tipo da caixa, selos, sessões, a linha de baixo e o ▶.
 * `podeAgir` vem do GET /api/mesa (com o jp do Mac servindo): sem ele, nenhum ▶.
 */
export function caixasDaRaia(raia, maquinas, agora, { podeAgir = false, abrindo = null } = {}) {
  return CAIXAS.map((caixa, i) => {
    const todas = linhasDe(raia, caixa);
    const ativas = todas.filter((l) => !emEspera(l));
    const n = raia.leitura ? ativas.length : null;
    // As paradas esperando você; o review com rascunho já conta em prontos.
    const parados = paradasDa(raia).filter((a) => a.caixa === caixa.id).length;
    const vez = (caixa.id === 'revisar' ? prontos(raia).length : 0) + parados;
    const espera = todas.length - ativas.length;
    const sobrou = caixa.id === 'revisar' ? sobras(raia).length : 0;
    const alerta = todas.filter((l) => l.alerta).length;
    const comPasso = sessoesDa(raia, caixa, maquinas);
    const daMesaAqui = sessoesDaMesa(raia, caixa, maquinas);
    const sessoes = [...daMesaAqui, ...comPasso.map(({ tipo, modo, titulo }) => ({ tipo, modo, titulo }))];
    const esperandoVaga = acoesDa(raia, caixa.id).filter((a) => a.estado === 'esperando').length;
    const selos = [
      vez && { tipo: 'vez', t: `${vez} sua vez` },
      esperandoVaga && { tipo: 'vaga', t: `⧗ ${esperandoVaga} esperando vaga` },
      espera && { tipo: 'espera', t: `‖ ${espera}` },
      sobrou && { tipo: 'sobras', t: contar(sobrou, 'rascunho sem uso', 'rascunhos sem uso') },
      alerta && { tipo: 'alerta', t: `${alerta} em alerta` },
    ].filter(Boolean);
    const acoesDaCaixa = ordemDoAndamento((raia.andamento ?? []).filter((a) => a.caixa === caixa.id));
    let tipo = 'vazia';
    if (caixa.id === 'validacao' && n) tipo = 'autor';
    else if (vez) tipo = 'wait';
    else if (sessoes.length || acoesDaCaixa.length) tipo = 'run';
    else if (n) tipo = 'livre';
    const maquinasFora = [...new Set(comPasso.map((s) => nomeDa(maquinas, s.passo.maquina)))];
    return {
      id: caixa.id, nome: caixa.nome, n, tipo, selos, sessoes,
      href: rotaDaMesa(raia.id, caixa.id), rotulo: `Abrir ${caixa.nome} de ${raia.nome}`,
      linha: raia.leitura ? linhaDaCaixa(caixa, ativas, comPasso, vez, maquinas, {
        mesa: daMesaAqui.length, parados, train: podeAbrir(raia, podeAgir) && trainViva(raia), abrindo: ativas.filter((l) => abrindoDe(raia, l, abrindo)).length,
      }) : '',
      // A Ação em curso no pé da caixa, no lugar do ▶ (Web-Mesa-Acoes): a mais urgente, e quantas mais.
      estado: acoesDaCaixa.length ? seloDaCaixa(acoesDaCaixa, raia.id, caixa.id) : null,
      botao: acoesDaCaixa.length ? null : botaoDaCaixa(raia, caixa, podeAgir, maquinas, abrindo),
      quem: maquinasFora.length ? `fora da Mesa · ${maquinasFora.join(', ')}` : null,
      seta: Boolean(raia.leitura?.setas?.[i]),
    };
  });
}

function linhaDaCaixa(caixa, ativas, comPasso, vezTotal, maquinas, { mesa, parados, train: viva, abrindo }) {
  const vez = vezTotal - parados;
  const train = comPasso.find((s) => s.passo.passo === 'train')?.passo;
  if (train) return `Train de ${AMBIENTE[train.ambiente]} de @${train.login} ${noNa(maquinas, train.maquina)}`;
  if (viva && AMBIENTE[caixa.id] && ativas.length && !mesa) return `${caixa.coluna} · o ▶ volta quando a Train de ${viva} acabar`;
  const partes = [];
  if (abrindo) partes.push(`${abrindo} abrindo…`);
  if (comPasso.length + mesa) partes.push(caixa.id === 'revisar' ? `${comPasso.length + mesa} em review` : `${mesa} pela Mesa`);
  if (parados) partes.push(`${parados} esperando você`);
  if (vez) partes.push(contar(vez, 'rascunho pronto para o seu OK', 'rascunhos prontos para o seu OK'));
  if (partes.length) return partes.join(' · ');
  if (!ativas.length) return caixa.vazia;
  const antiga = `a mais antiga parada há ${maisAntiga(ativas)[0].parada}`;
  return caixa.id === 'validacao' ? `com os autores · ${antiga}` : antiga;
}

/** O pulso do topo: quantas esperam review, Staging e Production, somadas as raias. */
export function pulso(raias, maquinas, agora) {
  const soma = (i) => raias.reduce((t, r) => t + (caixasDaRaia(r, maquinas, agora)[i].n ?? 0), 0);
  return [{ n: soma(0), nome: 'para revisar' }, { n: soma(1), nome: 'para Staging' }, { n: soma(3), nome: 'para Production' }];
}

/**
 * As sessões da Mesa paradas esperando você: as antigas (o pipeline) e as Ações com uma pergunta (o OK da Train). O
 * review com rascunho já conta como pronto.
 */
const paradasDa = (r) => [
  ...(r.acoes ?? []).filter(parada).filter((a) => !(a.acao === 'review' && (r.rascunhos ?? []).some((x) => x.pr === a.pr))),
  ...(r.andamento ?? []).filter((a) => a.estado === 'executando' && a.pergunta && !a.emFundo),
];
/** Quantos rascunhos prontos e sessões paradas esperam o seu OK, em todas as raias. */
export function suaVez(raias) {
  return raias.reduce((t, r) => t + prontos(r).length + paradasDa(r).length, 0);
}

/**
 * O estado que troca o mapa da raia por uma linha de aviso, ou null para o mapa.
 * Ordem: sem clone, medindo, erro da última medição, login vencido, só ler, tudo em dia.
 */
export function estadoDaRaia(raia, logins, maquinas, agora) {
  const { leitura, erro } = raia;
  const idade = leitura ? quandoFoi(leitura.em, agora) : null;
  const ficam = idade ? ` Ficam os números de ${idade}.` : '';
  const estado = (tipo, caso, texto, botao = null) => ({ tipo, caso, texto, botao });
  const falta = raia.semClone?.[0];
  if (falta) {
    const onde = falta.caminho ? ` em ${falta.caminho}.` : ' deste repositório.';
    return estado('sem-clone', `SEM O CLONE ${noNa(maquinas, falta.maquina).toUpperCase()}`,
      `${artigo(maquinas, falta.maquina)} não tem o clone${onde}`, { t: 'Cadastrar a pasta', acao: 'projeto' });
  }
  if (raia.medindo) {
    const s = Math.round((agora - raia.medindo.desde) / 1000);
    return estado('medindo', 'MEDINDO', leitura
      ? `Medindo a Fila, ${s} s. Os números são da leitura de ${idade}.`
      : `Medindo a Fila pela primeira vez, ${s} s.`);
  }
  const medir = (t) => ({ t, acao: 'medir' });
  if (erro?.tipo === 'formato') {
    const boa = leitura ? ` Ficam os números da última leitura boa (${leitura.versao}, ${idade}).` : '';
    return estado('formato', 'FORMATO NOVO DO PLUGIN', `O jp ${erro.versao} mudou a Fila e a Mesa não entendeu a resposta.${boa}`, medir('↻ medir de novo'));
  }
  // Com a leitura guardada, o Dev-flow fora deixa o mapa: a Sincronia diz desatualizada (spec 3.4, Web-Mesa-Acoes).
  if (erro?.tipo === 'fora' && !leitura) {
    return estado('fora', 'DEV-FLOW FORA DO AR', 'O Dev-flow não respondeu.', medir('↻ tentar de novo'));
  }
  if (erro?.tipo === 'login') {
    const onde = noNa(maquinas, erro.maquina ?? 'mac');
    return estado('login', `LOGIN VENCIDO ${onde.toUpperCase()}`, `O Dev-flow pediu login ${onde}.${ficam}`);
  }
  if (erro && erro.tipo !== 'fora') return estado('falha', 'A MEDIÇÃO FALHOU', `A medição falhou: ${erro.texto}.${ficam}`, medir('↻ medir de novo'));
  const vencido = Object.entries(logins ?? {}).find(([, l]) => l?.estado === 'vencido')?.[0];
  if (vencido) {
    const onde = noNa(maquinas, vencido);
    const entrar = vencido === 'mac' ? null : { t: 'Entrar na VPS', acao: 'login', maquina: vencido };
    return estado('login', `LOGIN VENCIDO ${onde.toUpperCase()}`, `O Dev-flow pediu login ${onde}.`, entrar);
  }
  if (!leitura) return null;
  if (!leitura.souRevisor) return estado('so-ler', 'SÓ PARA LER', 'Você não é Maintainer aqui: dá para ver a Fila.');
  const g = leitura.grupos;
  if (!g.revisar.length && !g.publicarHml.length && !g.publicarProd.length && !(raia.passos ?? []).length) {
    return estado('em-dia', 'TUDO EM DIA', g.validacao.length ? 'Nada esperando você. A Validação é a vez do autor.' : 'Nada esperando você.');
  }
  return null;
}

/** Por que uma Change está em Espera: o PR de outro repositório que a segura, ou a dependência sem PR. */
export function porqueDaEspera(espera, github) {
  const raiz = espera?.raizes?.[0];
  if (!raiz) return 'espera uma dependência de Release';
  if (raiz.repo && raiz.repo !== github && raiz.numero) return `espera ${raiz.repo.split('/').pop()}#${raiz.numero}`;
  return `espera uma dependência sem PR, a cargo de @${raiz.login}`;
}

/** A situação de uma Change na busca e o tom dela: sua vez, em review fora da Mesa, em Espera ou calmo (null). */
function situacao(raia, l, maquinas) {
  if (emEspera(l)) return { texto: `‖ em Espera: ${porqueDaEspera(l.espera, raia.leitura.github)}`, tom: 'espera' };
  const r = rascunhoDe(raia, l);
  if (r) return { texto: `rascunho pronto para o seu OK · ${nomeDa(maquinas, r.maquina)}`, tom: 'vez' };
  const p = passoDe(raia, l);
  if (p) return { texto: `em review por @${p.login} ${noNa(maquinas, p.maquina)}`, tom: 'fora' };
  return { texto: `${l.label}, parada há ${l.parada}`, tom: null };
}

/**
 * A busca do topo: número de um dos PRs (o da review ou o de Staging), título ou autor.
 * @returns {null | {resultados: object[], acesas: Set<string>, resumo: string, devflow: number | null}}
 */
export function buscar(raias, termo, maquinas, agora) {
  const t = String(termo ?? '').trim();
  if (!t) return null;
  const numero = t.match(/\d+/)?.[0] ?? null;
  const texto = t.toLowerCase();
  const resultados = [];
  for (const raia of raias) {
    for (const caixa of CAIXAS) {
      for (const l of linhasDe(raia, caixa)) {
        const peloNumero = numero && [l.prod, l.review, l.hml].some((n) => n != null && String(n).includes(numero));
        const peloTexto = [l.titulo, l.autor].some((s) => String(s ?? '').toLowerCase().includes(texto));
        if (!peloNumero && !peloTexto) continue;
        const { texto: sit, tom } = situacao(raia, l, maquinas);
        resultados.push({
          pr: l.prod, raia: raia.id, caixa: caixa.id, raiaNome: raia.nome, caixaNome: caixa.nome,
          titulo: l.titulo, autor: l.autor, situacao: sit, tom, href: rotaDaMesa(raia.id, caixa.id),
        });
      }
    }
  }
  const seis = resultados.slice(0, 6);
  const acesas = new Set(seis.map((r) => `${r.raia}/${r.caixa}`));
  if (!seis.length) {
    return {
      resultados: [], acesas, devflow: numero ? Number(numero) : null,
      resumo: `Nenhum PR com “${t}” na Mesa.${numero ? ' Enter procura no Dev-flow.' : ''}`,
    };
  }
  const repos = new Set(seis.map((r) => r.raia)).size;
  const resumo = seis.length === 1
    ? `1 PR em 1 repositório · a caixa dele está acesa na Mesa`
    : `${seis.length} PRs em ${contar(repos, 'repositório', 'repositórios')} · a caixa de cada um está acesa na Mesa`;
  return { resultados: seis, acesas, resumo, devflow: null };
}

const abrirSessao = (a) => (a?.sessionId ? { t: 'Abrir a sessão', href: `#sessao=${a.sessionId}`, classe: 'leve' } : null);
const ordinal = (n) => `${n}ª`;
// Os descartes são Ações (descartar_registro e descartar_rascunho): o selo mostra o efeito até o Dev-flow confirmar.
const descartarRegistro = (p, maquinas) => ({
  t: 'Descartar o registro', acao: 'descartar_registro', alvo: p.id, classe: 'leve',
  confirma: `Descartar o registro da Sessão de passo de @${p.login} ${noNa(maquinas, p.maquina)}? Só se a sessão não existe mais.`,
});
/** `n` é a Change da linha (ou, na sobra que saiu de Revisar, o próprio PR); `pr`, o PR do rascunho. */
const descartarRascunho = (n, pr, maquina, maquinas) => ({
  t: 'Descartar', acao: 'descartar_rascunho', prs: [n], classe: 'leve',
  confirma: `Descartar o rascunho do review do #${pr} ${noNa(maquinas, maquina)}? Ele não volta.`,
});

/**
 * Uma Ação (o Andamento) numa linha da gaveta: o selo com o Efeito esperado e Abrir a sessão. A sessão parada com uma
 * pergunta (o OK da Train antes do primeiro merge) vira sua vez, com uma resposta por botão.
 */
function daNova(raia, nova, maquinas, agir) {
  const onde = nova.maquina ? ` · ${nomeDa(maquinas, nova.maquina)}` : '';
  const selo = { ...seloDaAcao(nova), href: hrefDoSelo(raia.id, nova) };
  const opcoes = agir && !nova.emFundo && ['idle', 'waiting'].includes(nova.situacao) ? botoesDaPergunta(nova.pergunta) : [];
  const abrir = abrirSessao(nova);
  if (opcoes.length) {
    return {
      status: `${nova.titulo}${onde} · pergunta a você`, statusTipo: 'wait', situacao: nova.situacao, selo, pergunta: cortado(nova.pergunta.questions[0].question),
      botoes: [...opcoes, abrir && { ...abrir, t: 'Outra resposta' }].filter(Boolean),
    };
  }
  return { status: `${nova.titulo}${onde}`, statusTipo: 'acao', selo, botoes: [abrir].filter(Boolean) };
}

/** O status e os botões de uma ação da Mesa numa linha da gaveta: rodando (Abrir a sessão) ou esperando vaga (Cancelar). */
function daAcao(a, maquinas, agir) {
  if (a.estado === 'esperando') {
    return {
      status: `⧗ esperando vaga, ${ordinal(a.posicao ?? 1)} da fila · abre na primeira máquina que liberar`, statusTipo: 'vaga',
      botoes: agir ? [{ t: 'Cancelar', cancelar: a.id, classe: 'leve' }] : [],
    };
  }
  let como = SITUACAO_DA_SESSAO[a.situacao];
  if (a.emFundo) como = 'a Train roda em segundo plano';
  else if (a.situacao === 'idle' && parada(a)) como = perguntou(a) ? 'pergunta a você' : 'parou no meio, sem perguntar';
  const onde = `pela Mesa · ${nomeDa(maquinas, a.maquina)}${como ? ` · ${como}` : ''}`;
  const status = `${a.titulo ?? a.acao} · ${onde}`;
  if (parada(a)) {
    const abrir = abrirSessao(a);
    const opcoes = agir ? botoesDaPergunta(a.pergunta) : [];
    const texto = opcoes.length ? a.pergunta.questions[0].question : a.resumo;
    const responder = abrir && { ...abrir, t: opcoes.length ? 'Outra resposta' : 'Responder na sessão', classe: opcoes.length ? 'leve' : 'cheio' };
    return {
      status: opcoes.length ? `${a.titulo ?? a.acao} · pela Mesa · ${nomeDa(maquinas, a.maquina)} · pergunta a você` : status,
      onde, statusTipo: 'wait', situacao: a.situacao, pergunta: cortado(texto), botoes: [...opcoes, responder].filter(Boolean),
    };
  }
  return { status, onde, statusTipo: 'mesa', situacao: a.situacao ?? null, botoes: [abrirSessao(a)].filter(Boolean) };
}

/**
 * A pergunta do Claude que a sessão parada espera (a Train pede o OK do Maintainer): uma pergunta de escolha única vira
 * um botão por opção, a primeira cheia; cada um confirma e responde como o cartão de pergunta do painel. Outras formas
 * (várias perguntas, várias escolhas, texto) ficam para a sessão: nenhum botão.
 */
export function botoesDaPergunta(pergunta) {
  const [q, ...resto] = pergunta?.questions ?? [];
  if (!q || resto.length || q.kind !== 'choice' || q.multiSelect || !q.options.length) return [];
  return q.options.map((o, i) => ({
    t: o.label, classe: i === 0 ? 'cheio' : 'leve', responder: { id: pergunta.id, pergunta: q.question, opcao: o.label },
    titulo: `${o.label}?`, botao: 'Responder', confirma: o.description ? `${o.description} — responde à sessão: “${q.question}”` : `Responde à sessão: “${q.question}”`,
  }));
}

/**
 * O review da Mesa pronto (Desvio 16): os motivos na linha e a decisão em um clique. Os botões escrevem na sessão de
 * review, que espera o seu OK; ela publica, põe as dependências no corpo e fecha o passo.
 */
function decisaoDoReview(raia, l, a, maquinas, agir) {
  const d = leituraDoRascunho(rascunhoDe(raia, l));
  const n = numero(l);
  const outro = d.aprovado ? 'pedindo mudanças' : 'aprovado';
  return {
    status: `review pronto: ${d.veredito} · pela Mesa · ${nomeDa(maquinas, a.maquina)} · esperando a sua decisão`, statusTipo: 'wait',
    situacao: a.situacao ?? null, rascunho: d,
    botoes: [
      agir && {
        t: d.aprovado ? 'Publicar aprovado' : 'Publicar pedindo mudanças', decisao: 'publicar', pr: n, classe: 'cheio', titulo: `Publicar o review do #${a.pr}?`, botao: 'Publicar',
        confirma: `Vai ao GitHub ${d.aprovado ? 'aprovando o PR' : 'pedindo mudanças ao autor'}. A sessão de review publica, põe as dependências no corpo e fecha o passo.`,
      },
      agir && {
        t: d.aprovado ? 'Pedir mudanças' : 'Aprovar', decisao: 'trocar', pr: n, classe: 'leve', titulo: `Publicar o #${a.pr} ${outro}?`, botao: 'Trocar e publicar',
        confirma: `O review diz ${d.veredito}; a sessão troca o veredito para ${outro}, salva o rascunho de novo e publica. Se o GitHub recusar, ela para e diz por quê.`,
      },
      agir && {
        t: 'Descartar', decisao: 'descartar', pr: n, classe: 'leve', titulo: `Descartar o review do #${a.pr}?`, botao: 'Descartar',
        confirma: 'A sessão apaga o rascunho e fecha o registro sem publicar nada. O review não volta.',
      },
      abrirSessao(a),
    ].filter(Boolean),
  };
}

/** Reprovar e Validar na linha da Validação (Web-Mesa-Acao-Estados): sem sessão; o Reprovar pede o motivo. */
const botoesDaValidacao = (n) => [
  {
    t: 'Reprovar', acao: 'reprovar', caixa: 'validacao', prs: [n], classe: 'leve', titulo: `Reprovar o #${n}?`, botao: `Reprovar #${n}`, manter: 'Manter',
    confirma: 'Grava o rejected no Dev-flow e abre uma rodada nova de Staging para o autor.',
    nota: { rotulo: 'Por que reprova?', dica: 'O motivo volta para o autor.', exemplo: 'Ex.: o rateio ainda zera a loja 12 com estoque mínimo', vazia: 'escreva o motivo' },
  },
  {
    t: 'Validar', acao: 'validar', caixa: 'validacao', prs: [n], classe: 'cheio', titulo: `Validar o #${n}?`, botao: `Validar #${n}`, manter: 'Manter',
    confirma: `Grava a Validação do #${n} no Dev-flow: a Change fica pronta para subir para Production. O Dev-flow recusa se o Pipeline não acabou ou se falta o QA.`,
  },
];

/** Os botões de uma Change da gaveta, como no canvas (Task 11 do plano do PR 9). */
function botoesDaLinha(raia, caixa, l, maquinas, { abre, agir, abrindo, woodpecker }) {
  const n = numero(l);
  if (abrindoDe(raia, l, abrindo)) return { status: abrindoEm(maquinas, abrindo.get(chaveDeAbrindo(raia.id, n)), caixa.id === 'revisar'), statusTipo: 'abrindo', botoes: [] };
  const nova = novaDe(raia, l);
  // O review da Ação terminou a análise e a sessão espera o seu OK: a decisão pela linha, como antes.
  if (nova && caixa.id === 'revisar' && prontoParaDecidir(raia, l, nova)) return decisaoDoReview(raia, l, nova, maquinas, agir);
  if (nova) return daNova(raia, nova, maquinas, agir);
  const a = acaoDe(raia, l);
  if (a) return daAcao(a, maquinas, agir);
  if (caixa.id === 'revisar') {
    const r = rascunhoDe(raia, l);
    const p = passoDe(raia, l);
    if (r) {
      const d = leituraDoRascunho(r);
      return {
        status: `rascunho pronto: ${d.veredito} · ${contar(r.achados, 'achado', 'achados')} · ${nomeDa(maquinas, r.maquina)}`, statusTipo: 'wait', rascunho: d,
        botoes: [
          abre && { t: 'Publicar review', acao: 'publicar_review', prs: [n], classe: 'cheio' },
          agir && descartarRascunho(n, r.pr, r.maquina, maquinas),
        ].filter(Boolean),
      };
    }
    if (p) return { status: null, passo: p, botoes: agir && !daMesa(raia, p) ? [descartarRegistro(p, maquinas)] : [] };
    // Um ▶ só: a máquina se escolhe na confirmação, entre as do projeto (Desvio 15).
    const onde = maquinasDaRaia(raia, maquinas).map((m) => m.id);
    return { status: '', statusTipo: null, botoes: abre ? [{ t: '▶ review', acao: 'review', prs: [n], classe: 'cheio', maquinas: onde }] : [] };
  }
  if (caixa.id === 'validacao') return { status: '', statusTipo: null, botoes: abre ? botoesDaValidacao(n) : [] };
  if (!abre) return { status: '', statusTipo: null, botoes: [] };
  // O Pipeline a acompanhar: sem o token do Woodpecker, o Reexecutar não aparece.
  if (String(l.acao ?? '').startsWith('follow_')) {
    return { status: '', statusTipo: null, botoes: woodpecker ? [reexecutarDe(n, caixa.id === 'staging' ? l.hml : l.prod, caixa.id, '▶ reexecutar')] : [] };
  }
  return { status: '', statusTipo: null, botoes: trainViva(raia) ? [] : [{ t: '▶ release', acao: 'release', caixa: caixa.id, prs: [n], classe: 'aceso', ...confirmaRelease(n, caixa.id) }] };
}

/**
 * O fim do passo (Desvio 7): as ações terminadas nas últimas 24 h, com título, onde, o começo do resumo e, se ele foi
 * cortado, o resumo inteiro. Sem "Abrir a sessão": a Demanda concluída tira a sessão do painel.
 * Desde o #126 nenhuma linha nova entra na mesa_acao: aqui só aparecem as antigas, por 24 h.
 */
function finsDa(raia, caixaId, maquinas) {
  return acoesDa(raia, caixaId).filter((a) => a.estado === 'terminada').map((a) => {
    const texto = cortado(a.resumo);
    return {
      id: a.id,
      titulo: a.titulo ?? a.acao,
      onde: `${NOME_DO_MODO[modoDa(a)]} · ${nomeDa(maquinas, a.maquina)} · ${duracao((a.terminadaEm ?? a.pedidaEm) - a.pedidaEm)}`,
      agora: ondeEsta(raia, a.change),
      resumo: texto?.curto ?? null,
      inteiro: texto?.inteiro ?? null,
      situacao: a.situacao === 'error' ? 'erro' : 'terminou',
      botoes: [],
    };
  }).reverse();
}

const ONDE_ESTA = { revisar: 'em Revisar', publicarHml: 'em Staging', validacao: 'com os autores, na Validação', publicarProd: 'em Production' };
/** Onde a Change está agora, pela última leitura: o que o feito mudou na Fila. */
function ondeEsta(raia, change) {
  if (change == null || !raia.leitura) return null;
  const grupos = raia.leitura.grupos ?? {};
  const grupo = Object.keys(ONDE_ESTA).find((g) => (grupos[g] ?? []).some((l) => numero(l) === change));
  return grupo ? `o #${change} está agora ${ONDE_ESTA[grupo]}` : `o #${change} saiu da Fila`;
}

/**
 * A gaveta de uma caixa: as Changes mais antigas primeiro, com a sessão de fora, o rascunho, a ação da Mesa e os botões
 * de cada uma; no topo, os fins das últimas 24 h. `podeAgir` como em caixasDaRaia.
 */
const GRUPO_DO_STATUS = { wait: 'vez', acao: 'anda', mesa: 'anda', vaga: 'anda', abrindo: 'anda', fora: 'anda' };
/** Os blocos da gaveta Por vez, na ordem em que aparecem. */
export const GRUPOS_DA_GAVETA = Object.freeze([
  { id: 'vez', nome: 'Sua vez', nota: 'decida pela linha' },
  { id: 'anda', nome: 'Andando', nota: 'ninguém precisa de você' },
  { id: 'livre', nome: { revisar: 'Para revisar', validacao: 'Para validar', outra: 'Para subir' }, nota: 'mais antigas primeiro' },
  { id: 'nao', nome: 'Ainda não dá', nota: 'rascunho no GitHub ou em Espera' },
]);

/** O nome do bloco na caixa: o das livres muda com ela (para revisar, validar ou subir). */
const nomeDoGrupo = (g, caixaId) => (typeof g.nome === 'string' ? g.nome : g.nome[caixaId] ?? g.nome.outra);

/**
 * O Pipeline da Change em curso na linha da caixa de publicação, pelo plano da Train: falhou é sua vez (rodar de novo
 * no Woodpecker), rodando está andando.
 */
function comPipeline(linha, l, plano, caixaId) {
  const p = plano?.emCurso.find((c) => c.prod === l.prod);
  if (!p || linha.statusTipo) return linha;
  const ambiente = AMBIENTE[caixaId];
  return {
    ...linha, status: textoDoCurso(p, ambiente), statusTipo: falhou(p) ? 'wait' : 'pipeline', workflows: workflowsDe(p),
    // Rodando, não há o que reexecutar.
    botoes: [abrirNoCi(p), ...linha.botoes.filter((b) => falhou(p) || b.acao !== 'reexecutar_pipeline')].filter(Boolean),
  };
}

/**
 * A gaveta de uma caixa, Por vez: as Changes em quatro blocos (sua vez, andando, livres, ainda não dá), com a sessão de
 * fora, o rascunho, a ação da Mesa e os botões de cada uma. Na caixa de publicação, o `plano` da Train (opcional) põe
 * as livres na ordem dela, diz o Pipeline de quem está em curso e, com a Train viva, monta a Esteira.
 */
export function gaveta(raia, caixaId, maquinas, agora, { podeAgir = false, abrindo = null, plano = null, woodpecker = false } = {}) {
  const caixa = CAIXAS.find((c) => c.id === caixaId);
  if (!caixa || !raia.leitura) return null;
  const abre = podeAbrir(raia, podeAgir);
  const agir = Boolean(podeAgir);
  const todas = linhasDe(raia, caixa);
  const ativas = maisAntiga(todas.filter((l) => !emEspera(l)));
  const esperando = todas.filter(emEspera);
  // Em Revisar, as em review (abrindo, na espera, rodando, de fora ou com rascunho) vêm antes das livres.
  const emReview = (l) => caixa.id === 'revisar' && Boolean(reviewDaChange(raia, l, maquinas, abrindo));
  const ordem = [...ativas.filter(emReview), ...ativas.filter((l) => !emReview(l))];
  // Com o plano da Train, as livres da caixa de publicação seguem a ordem dela; as de fora do plano vão para o fim.
  const naOrdem = (l) => {
    const i = plano ? plano.ordem.findIndex((p) => p.prod === l.prod) : -1;
    return i < 0 ? Infinity : i;
  };
  if (plano && AMBIENTE[caixa.id]) ordem.sort((a, b) => naOrdem(a) - naOrdem(b));
  const linhas = ordem.map((l) => {
    const { status, statusTipo, situacao: sit = null, botoes, passo, rascunho = null, pergunta = null, selo = null } = botoesDaLinha(raia, caixa, l, maquinas, { abre, agir, abrindo, woodpecker });
    const fora = passo ? { status: `em review por @${passo.login} · ${nomeDa(maquinas, passo.maquina)} · ${quandoFoi(passo.desde, agora)}`, statusTipo: 'fora' } : {};
    const encosta = plano?.ordem.find((p) => p.prod === l.prod)?.encosta;
    const linha = comPipeline({
      pr: l.prod, titulo: l.titulo, autor: l.autor, idade: l.parada, alerta: l.alerta, status, statusTipo, situacao: sit, ...fora, botoes, rascunho, pergunta, selo,
      workflows: null, botoesAoFim: caixa.id === 'validacao',
      sub: [{ revisar: `review em #${l.review} · @${l.autor} · ${l.rotulo}`, validacao: `subiu em Staging ${quandoFoi(l.desde, agora)} · @${l.autor}` }[caixa.id]
        ?? `review em #${l.review} · @${l.autor}`,
        encosta && 'por último na Train: mexe nos arquivos de outra'].filter(Boolean).join(' · '),
      bundle: l.conjunto ? `Bundle de ${l.conjunto.membros}` : null,
    }, l, plano, caixa.id);
    if (l.em_preparo && !linha.statusTipo) Object.assign(linha, { status: 'PR em rascunho no GitHub: o autor ainda não liberou', statusTipo: 'preparo' });
    return { ...linha, grupo: l.em_preparo ? 'nao' : GRUPO_DO_STATUS[linha.statusTipo] ?? (linha.statusTipo === 'pipeline' ? 'anda' : 'livre') };
  });
  const train = movimentosDeFora(raia).find((p) => p.passo === 'train' && p.ambiente === caixa.id);
  const botao = botaoDaCaixa(raia, caixa, podeAgir, maquinas, abrindo);
  const mesaSemChange = acoesDa(raia, caixa.id).filter((a) => ativa(a) && a.change == null);
  const fins = finsDa(raia, caixa.id, maquinas);
  const mesa = mesaSemChange.map((a) => ({ titulo: a.titulo ?? `${a.acao} · ${caixa.nome}`, ...daAcao(a, maquinas, agir) }));
  const contarGrupo = (id) => linhas.filter((l) => l.grupo === id).length
    + (id === 'nao' ? esperando.length : 0)
    + (id === 'vez' ? mesa.filter((m) => m.statusTipo === 'wait').length : 0)
    + (id === 'anda' ? mesa.filter((m) => m.statusTipo !== 'wait').length : 0);
  const viva = AMBIENTE[caixa.id] && trainViva(raia) === AMBIENTE[caixa.id];
  const esteira = viva && plano ? esteiraDaTrain(plano, caixa.id) : null;
  // Com a Esteira, as Changes da Train aparecem só nas estações dela.
  const naEsteira = new Set(esteira?.passos.map((p) => p.pr) ?? []);
  // A release e a Train da Mesa andam a Esteira: o cartão da Ação vira a cabeça dela.
  const publicando = esteira ? publicacaoDa(raia, caixa.id) : null;
  return {
    titulo: `${caixa.nome} · ${raia.nome}`,
    n: ativas.length,
    frase: caixa.frase,
    linhas,
    sobras: caixa.id === 'revisar'
      ? sobras(raia).map((r) => ({
        pr: r.pr, texto: `rascunho: ${leituraDoRascunho(r).veredito} · ${contar(r.achados, 'achado', 'achados')} · ${nomeDa(maquinas, r.maquina)}`,
        botoes: agir ? [descartarRascunho(r.pr, r.pr, r.maquina, maquinas)] : [],
      }))
      : [],
    descartarSobras: caixa.id === 'revisar' && agir && sobras(raia).length > 1
      ? {
        t: 'Descartar todos', acao: 'descartar_rascunho', prs: sobras(raia).map((r) => r.pr), classe: 'leve', botao: 'Descartar todos',
        confirma: `Descartar os ${sobras(raia).length} rascunhos de review sem uso? Os PRs já saíram de Revisar; os rascunhos não voltam.`,
      }
      : null,
    train: train
      ? {
        titulo: `Train de ${AMBIENTE[train.ambiente]} · ${nomeDa(maquinas, train.maquina)}`, sub: `de @${train.login} · fora da Mesa · ${quandoFoi(train.desde, agora)}`,
        botoes: agir ? [descartarRegistro(train, maquinas)] : [],
      }
      : null,
    cabeca: botao && (caixa.id !== 'revisar' || botao.prs.length > 1)
      ? { botao: { ...botao, t: `▶ ${botao.t}`, classe: 'cheio' }, nota: caixa.id === 'revisar' ? 'uma Demanda por Change; a máquina se escolhe antes de abrir'
        : botao.acao === 'train' ? 'sobe todas, uma por vez; a ordem espera o seu OK antes do primeiro merge' : null }
      : null,
    mesa,
    resumo: GRUPOS_DA_GAVETA.map((g) => ({ id: g.id, n: contarGrupo(g.id), nome: nomeDoGrupo(g, caixa.id).toLowerCase() })),
    grupos: GRUPOS_DA_GAVETA.map((g) => ({
      id: g.id, nome: nomeDoGrupo(g, caixa.id),
      nota: g.id === 'livre' && plano && AMBIENTE[caixa.id] ? 'na ordem da Train' : g.nota,
      linhas: linhas.filter((l) => l.grupo === g.id && !naEsteira.has(l.pr)),
    })),
    // A Esteira entra no lugar das livres quando a Train da caixa está viva; parada, o porquê vai na nota do ▶ Train.
    esteira,
    daEsteira: publicando ? { titulo: publicando.titulo, ...daNova(raia, publicando, maquinas, agir) } : null,
    porqueDaTrain: !viva && plano && AMBIENTE[caixa.id] ? porqueDaTrain(plano, AMBIENTE[caixa.id]) : null,
    fins,
    emEspera: esperando.length ? `+ ${esperando.length} em Espera` : null,
    espera: esperando.map((l) => {
      const a = acaoDe(raia, l);
      const nova = novaDe(raia, l);
      const extra = nova ? daNova(raia, nova, maquinas, agir) : a ? daAcao(a, maquinas, agir) : {
        status: null,
        botoes: abre ? [
          { t: '▶ conferir a linha', acao: 'conferir', caixa: caixa.id, prs: [numero(l)], classe: 'aceso' },
          AMBIENTE[caixa.id] && !trainViva(raia) && {
            t: 'publicar assim mesmo', acao: 'release', caixa: caixa.id, prs: [numero(l)], classe: 'so-hover', nota: true, botao: 'Publicar',
            titulo: `Publicar o #${numero(l)} mesmo em Espera?`,
            confirma: `Publicar o #${numero(l)} em ${caixa.nome} mesmo em Espera? Ele ${porqueDaEspera(l.espera, raia.leitura.github)}.`,
          },
        ].filter(Boolean) : [],
      };
      return { pr: l.prod, titulo: l.titulo, idade: l.parada, porque: porqueDaEspera(l.espera, raia.leitura.github), ...extra };
    }),
    conferirTodas: abre && esperando.length > 1 && !esperando.some((l) => acaoDe(raia, l) || novaDe(raia, l))
      ? { t: `▶ conferir todas ${esperando.length}`, acao: 'conferir_todas', caixa: caixa.id, classe: 'aceso' }
      : null,
  };
}

/** A leitura mais velha que isto deixa a Raia desatualizada (spec 3.4). */
const SINCRONIA_VELHA_MS = 25 * 60_000;
/**
 * A Sincronia da Raia (spec 3.4), pelo `sincronia` que o servidor manda ({ lidaEm, lendo, motivo }): sincronizando…,
 * sincronizado há X (leitura com até 25 min) ou desatualizada · motivo (a última leitura falhou, ou é velha). `curto`
 * é o texto do cartão do celular, que não cabe o motivo.
 */
export function sincroniaDaRaia(raia, agora) {
  const { lidaEm = null, lendo = false, motivo = null } = raia.sincronia ?? {};
  if (lendo) return { tipo: 'lendo', t: 'sincronizando…', curto: 'sincronizando…' };
  const velha = (porque) => ({ tipo: 'velha', t: `desatualizada · ${porque}`, curto: 'desatualizada' });
  if (motivo) return velha(motivo);
  if (!lidaEm) return velha('ainda não lida');
  if (agora - lidaEm > SINCRONIA_VELHA_MS) return velha(`lida ${ha(lidaEm, agora)}`);
  const t = `sincronizado ${ha(lidaEm, agora)}`;
  return { tipo: 'ok', t, curto: t };
}

/**
 * O mapa ou a linha de estado de uma raia. Medindo com leitura fica no mapa (os números seguem valendo), com a frase
 * na coluna do nome: senão a medição automática esconderia o mapa a cada 20 min. Só a primeira medição vira linha.
 * @returns {{ estado: object | null, nota: string | null }}
 */
export function mapaOuEstado(raia, estado) {
  if (estado?.tipo === 'medindo' && raia.leitura) return { estado: null, nota: estado.texto };
  return { estado: estado ?? null, nota: null };
}

/** Os selos da coluna do nome: Repositório vigiado e a Sincronia da Raia (no lugar do "auto 20 min", spec 3.9). */
export function selosDaRaia(raia, agora) {
  const { tipo, t } = sincroniaDaRaia(raia, agora);
  return [
    raia.vigiado && { tipo: 'vigiado', t: 'vigiado', dica: 'Repositório vigiado: Aviso quando entra Change nova' },
    { tipo: 'sync', estado: tipo, t, dica: 'Sincronia da Raia: quando ela leu o Dev-flow' },
  ].filter(Boolean);
}

/** A pílula "sua vez" do topo: quantos rascunhos esperam o seu OK, levando à Revisar da primeira raia com um. */
export function pilulaDaVez(raias) {
  const n = suaVez(raias);
  if (!n) return null;
  // O rascunho pronto leva ao Revisar; sem ele, a caixa da primeira sessão parada (a Train de Staging, por exemplo).
  const pronta = raias.find((r) => prontos(r).length);
  if (pronta) return { n, texto: 'sua vez', href: rotaDaMesa(pronta.id, 'revisar') };
  const raia = raias.find((r) => paradasDa(r).length);
  return { n, texto: 'sua vez', href: rotaDaMesa(raia.id, paradasDa(raia)[0].caixa ?? null) };
}

/**
 * A ordem depois de arrastar a raia `de` para o lugar da `para`: o corpo de cada POST /api/mesa/chaves, só das que
 * mudam de lugar (a ordem guardada conta de 1).
 */
export function ordemNova(raias, de, para) {
  const i = raias.findIndex((r) => r.id === de);
  const j = raias.findIndex((r) => r.id === para);
  if (i < 0 || j < 0 || i === j) return [];
  const lista = [...raias];
  lista.splice(j, 0, ...lista.splice(i, 1));
  return lista
    .map((r, k) => ({ r, ordem: k + 1 }))
    .filter(({ r, ordem }) => r.ordem !== ordem)
    .map(({ r, ordem }) => ({ projeto: r.projeto, repositorio: r.repositorio ?? '', ordem }));
}

/** O bloco que toma o lugar das raias: o plugin jp ausente (ou velho) neste Mac, ou a Mesa sem raia nenhuma. */
export function avisoDaMesa({ plugin, pluginProcurado, raias }) {
  if (pluginProcurado && !plugin?.serve) {
    return {
      tipo: 'sem-plugin',
      titulo: plugin ? `O jp ${plugin.versao} deste Mac é velho para a Mesa` : 'O plugin jp não está neste Mac',
      texto: 'A Mesa lê a Fila pelos scripts do jp, da versão 0.49 em diante. Instale ou atualize o plugin no Claude Code e procure de novo. As raias voltam com a última leitura de cada repositório.',
      nota: 'procurado em ~/.claude/plugins/installed_plugins.json',
      botao: '↻ procurar de novo',
    };
  }
  if (!raias.length) {
    return {
      tipo: 'vazia',
      titulo: 'Nenhum repositório na Mesa',
      texto: 'Ligue “Na Mesa” no bloco Dev-flow da página do projeto, ou escolha um repositório em “+ repositório”. A raia aparece com a primeira medição.',
      nota: null,
      botao: null,
    };
  }
  return null;
}

/** O "+ repositório": as raias candidatas com a topologia do Dev-flow que estão fora da Mesa, cada uma com a página do projeto. */
export function foraDaMesa(repositorios) {
  const linhas = repositorios.filter((r) => r.topologia && !r.naMesa).map((r) => ({ id: r.id, nome: r.nome, href: rotaDoProjeto(r.projeto) }));
  return { linhas, vazio: linhas.length ? null : 'Nenhum repositório com a topologia do Dev-flow fora da Mesa.' };
}

/** A resposta de GET /api/mesa/pr/<pr>: uma linha por raia que conhece o PR, com o endereço da ficha, e o resumo. */
export function achadosDoDevflow(pr, { achados, falhas }) {
  const linhas = achados.map((a) => ({ raia: a.raia, nome: a.nome, href: rotaDaMesa(a.raia, null, pr), situacao: a.ficha?.state?.label ?? '' }));
  const base = linhas.length
    ? `#${pr} em ${contar(linhas.length, 'repositório', 'repositórios')}`
    : `Nenhum repositório da Mesa conhece o #${pr}`;
  const falhou = falhas.length ? ` · ${falhas.length} ${falhas.length === 1 ? 'não respondeu' : 'não responderam'}` : '';
  return { linhas, resumo: falhou || linhas.length ? `${base}${falhou}` : `${base}.` };
}

/**
 * O cartão de uma raia no celular (Cel-Mesa): a nota ao lado do nome e as quatro caixas pequenas, cada uma com o
 * número e o que sobra (as em Espera). A nota é o caso do estado ou, sem ele, a Sincronia (Cel-Mesa-Acoes): a sua
 * vez fica na cor da caixa e na pílula do topo.
 */
export function raiaNoCelular(raia, caixas, estado, agora) {
  const sync = sincroniaDaRaia(raia, agora);
  const nota = estado ? { t: estado.caso, tipo: estado.tipo } : { t: sync.curto, tipo: `sync-${sync.tipo}`, dica: sync.t };
  return {
    nota,
    caixas: caixas.map((c) => ({
      id: c.id, nome: c.nome, n: c.n, tipo: c.tipo, href: c.href,
      extra: c.selos.find((s) => s.tipo === 'espera')?.t.replace(' ', '') ?? '',
      rotulo: `${c.nome}: ${c.n ?? 'sem leitura'}`,
    })),
  };
}

/** A linha de baixo do título no celular: quantos repositórios a Mesa tem (a idade da leitura vai na Sincronia de cada um). */
export function resumoNoCelular(raias) {
  return contar(raias.length, 'repositório', 'repositórios');
}

// ---------- as Ações (spec da Mesa com Ações, 3.9; quadros Web-Mesa-Acoes e Cel-Mesa-Acoes) ----------

/** A ordem do Andamento: Divergência, aguardando (com a registrada), executando, confirmando; a mais antiga primeiro. */
const ORDEM_DO_ESTADO = { divergencia: 0, registrada: 1, aguardando: 1, executando: 2, confirmando: 3 };
const ROTULO_DO_ESTADO = {
  divergencia: 'Divergência', registrada: 'Registrada', aguardando: 'Aguardando', executando: 'Executando', confirmando: 'Confirmando',
  validada: 'Validada', cancelada: 'Cancelada', resolvida: 'Resolvida',
};
const ordemDoAndamento = (acoes) => [...acoes].sort((a, b) => (ORDEM_DO_ESTADO[a.estado] ?? 9) - (ORDEM_DO_ESTADO[b.estado] ?? 9) || a.pedidaEm - b.pedidaEm);
const NOME_DO_MODELO = { opus: 'Opus', sonnet: 'Sonnet', haiku: 'Haiku' };
const QUEM_PEDIU = { mac: 'Mac', celular: 'celular' };

/**
 * O selo de uma Ação: o Efeito esperado (o texto, nunca só a cor), o estado (a cor), o ⚠ da Divergência e os três
 * pontos de quem confirma.
 */
export function seloDaAcao(a) {
  return {
    t: a.estado === 'divergencia' ? 'Divergência' : a.efeito ?? ROTULO_DO_ESTADO[a.estado] ?? a.estado,
    estado: a.estado, rotulo: ROTULO_DO_ESTADO[a.estado] ?? a.estado, alerta: a.estado === 'divergencia', pontos: a.estado === 'confirmando',
  };
}

/** O selo no pé da caixa: a Ação mais urgente dela, com quantas mais há, e o link para a gaveta. */
function seloDaCaixa(acoes, raiaId, caixaId) {
  const selo = seloDaAcao(acoes[0]);
  return { ...selo, t: acoes.length > 1 ? `${selo.t} · mais ${acoes.length - 1}` : selo.t, href: acoes[0].estado === 'divergencia' ? rotaDaAcao(raiaId, acoes[0].id) : rotaDaMesa(raiaId, caixaId) };
}
/** O selo da Divergência leva à Ação (o ⚠ e o link, spec 3.9); o das outras não é link. */
const hrefDoSelo = (raiaId, a) => (a.estado === 'divergencia' ? rotaDaAcao(raiaId, a.id) : null);

const ha = (ms, agora) => (agora - ms < 60_000 ? `há ${Math.max(1, Math.round((agora - ms) / 1000))} s` : quandoFoi(ms, agora));
const hora = (ms) => new Date(ms).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

/** O que a Ação diz agora, na linha do Andamento. */
function fraseDa(a, maquinas) {
  if (a.estado === 'divergencia' || a.estado === 'aguardando') return a.motivo ?? ROTULO_DO_ESTADO[a.estado];
  if (a.estado === 'registrada') return 'registrada; abrindo a sessão';
  const efeito = a.efeito ?? ROTULO_DO_ESTADO[a.estado];
  if (a.estado === 'confirmando') return `${efeito}; esperando o Dev-flow`;
  const onde = a.maquina ? ` ${noNa(maquinas, a.maquina)}` : '';
  const modelo = NOME_DO_MODELO[a.modelo] ? ` · ${NOME_DO_MODELO[a.modelo]}` : '';
  return `${efeito}${onde}${modelo}`;
}

/** As Changes da Ação na segunda linha: o título da Change, ou os números ("#1185, #1172 e mais 2"). */
function changesDa(a) {
  // O login e o descarte do registro de uma Train não têm Change: só o título diz o que é.
  if (a.changes.length === 1) return a.assunto ?? (a.change == null ? '' : `#${a.change}`);
  const ns = a.changes.map((c) => `#${c.change}`);
  return ns.length > 2 ? `${ns.slice(0, 2).join(', ')} e mais ${ns.length - 2}` : ns.join(' e ');
}

/**
 * O Andamento (entre o topo e as raias): as Ações ativas de todas as raias, na ordem do quadro, com o selo, o título,
 * as Changes, a frase de agora, quem pediu e há quanto tempo. A linha abre a gaveta da caixa da Ação. Os Movimentos de
 * fora vêm por último.
 */
export function andamento(raias, maquinas, agora) {
  const comRaia = raias.flatMap((r) => (r.andamento ?? []).map((a) => ({ a, raia: r })));
  const ordem = ordemDoAndamento(comRaia.map((x) => x.a));
  return ordem.map((a) => {
    const { raia } = comRaia.find((x) => x.a === a);
    return {
      id: a.id, selo: { ...seloDaAcao(a), t: ROTULO_DO_ESTADO[a.estado] ?? a.estado }, titulo: a.titulo, changes: changesDa(a), frase: fraseDa(a, maquinas),
      quem: a.quem === 'auto' ? `automática, pedida às ${hora(a.pedidaEm)}` : `você · ${QUEM_PEDIU[a.quem] ?? a.quem} · ${hora(a.pedidaEm)}`,
      tempo: ha(a.pedidaEm, agora), href: hrefDoSelo(raia.id, a) ?? rotaDaMesa(raia.id, a.caixa),
    };
  }).concat(raias.flatMap((r) => movimentosDeFora(r).map((p) => linhaDeFora(r, p, maquinas, agora))));
}

/** Um Movimento de fora como linha do Andamento e da Ficha: borda tracejada, "movimento de fora · HH:MM" e o selo neutro "De fora". */
export function linhaDeFora(raia, p, maquinas, agora) {
  const desde = typeof p.desde === 'string' ? Date.parse(p.desde) : p.desde;
  const review = p.passo === 'review';
  const l = review ? linhasDe(raia, CAIXAS[0]).find((x) => daLinha(x, p.pr)) : null;
  return {
    id: `fora-${p.id}`, fora: true, selo: { t: 'De fora', estado: 'fora', rotulo: 'De fora', alerta: false, pontos: false },
    titulo: review ? `Review #${p.pr} · ${raia.nome}` : `Train ${AMBIENTE[p.ambiente] ?? p.ambiente} · ${raia.nome}`,
    changes: review ? `#${l ? numero(l) : p.pr}` : '',
    frase: `aberta fora da Mesa por @${p.login} ${noNa(maquinas, p.maquina)}; o ▶ volta quando ela terminar`,
    quem: Number.isFinite(desde) ? `movimento de fora · ${hora(desde)}` : 'movimento de fora',
    tempo: Number.isFinite(desde) ? ha(desde, agora) : '', href: rotaDaMesa(raia.id, review ? 'revisar' : p.ambiente),
  };
}

/** No celular, as 3 primeiras linhas do Andamento e quantas ficaram ("mais N Ações"). */
export const LINHAS_DO_ANDAMENTO_NO_CELULAR = 3;
export const resumoDoAndamento = (n) => contar(n, 'Ação', 'Ações');
/** O resumo do Andamento no celular ("5 Ações · 1 de fora"): o Movimento de fora não é uma Ação e conta à parte. */
export function resumoDasLinhas(linhas) {
  const fora = linhas.filter((a) => a.fora).length;
  const acoes = linhas.length - fora;
  return [acoes && resumoDoAndamento(acoes), fora && `${fora} de fora`].filter(Boolean).join(' · ');
}

/** A pílula ⚠ N do topo, ao lado de "sua vez": as Ações em Divergência de todas as raias, levando à mais antiga. */
export function pilulaDaDivergencia(raias) {
  const todas = raias.flatMap((r) => (r.andamento ?? []).filter((a) => a.estado === 'divergencia').map((a) => ({ a, raia: r.id })));
  if (!todas.length) return null;
  const { a, raia } = todas.reduce((x, y) => (y.a.pedidaEm < x.a.pedidaEm ? y : x));
  return { n: todas.length, rotulo: `${resumoDoAndamento(todas.length)} em Divergência`, href: rotaDaAcao(raia, a.id) };
}

/**
 * O histórico das Ações da raia (GET /api/mesa/acoes?ate=): cada encerrada com o estado final no selo, as Changes,
 * quem pediu e há quanto terminou. A linha abre a Ação.
 */
export function historicoDaRaia(raiaId, acoes, agora) {
  return acoes.map((a) => ({
    id: a.id, selo: { ...seloDaAcao(a), t: ROTULO_DO_ESTADO[a.estado] ?? a.estado }, titulo: a.titulo, changes: changesDa(a),
    quem: a.quem === 'auto' ? 'automática' : `você · ${QUEM_PEDIU[a.quem] ?? a.quem}`,
    quando: ha(a.encerradaEm ?? a.pedidaEm, agora), href: rotaDaAcao(raiaId, a.id),
  }));
}

/** "hoje, 14:02", ou a data quando não foi hoje. */
function quandoFoiPedida(ms, agora) {
  const dia = (x) => new Date(x).toDateString();
  return dia(ms) === dia(agora) ? `hoje, ${hora(ms)}` : `${new Date(ms).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}, ${hora(ms)}`;
}

/** A linha da Change na leitura do clique, numa frase: "#1016 título · @autor, em Revisar". */
function contextoDa(a) {
  const c = a.contexto;
  if (!c) return null;
  const caixa = CAIXAS.find((x) => x.id === a.caixa)?.nome;
  return `#${numero(c)}${c.titulo ? ` ${c.titulo}` : ''}${c.autor ? ` · @${c.autor}` : ''}${caixa ? `, em ${caixa}` : ''}`;
}

/**
 * A Ação aberta (Web-Mesa-Acao, Cel-Mesa-Acao), da resposta de GET /api/mesa/acao/<id>: o selo e a frase do estado, o
 * esperado ao lado do que o Dev-flow mostra, quem, quando, como, por quê e o contexto, o histórico e as saídas (só da
 * Divergência). Os links ligam a Ação à que ela refez e à que a refez.
 */
export function acaoAberta(a, maquinas, agora) {
  const final = ['validada', 'cancelada', 'resolvida'].includes(a.estado);
  const onde = [a.maquina && noNa(maquinas, a.maquina), NOME_DO_MODELO[a.modelo]].filter(Boolean).join(' · ');
  return {
    titulo: a.titulo,
    selo: { ...seloDaAcao(a), ...(final && { t: ROTULO_DO_ESTADO[a.estado] }) },
    frase: a.motivo ?? (final ? null : fraseDa(a, maquinas)),
    esperado: a.esperado ?? a.efeito,
    mostra: a.mostra,
    lido: a.lidaEm ? `lido às ${hora(a.lidaEm)} · ${ha(a.lidaEm, agora)}` : null,
    ficha: [
      { rotulo: 'Quem', texto: a.quem === 'auto' ? 'automática' : `você, pelo ${QUEM_PEDIU[a.quem] ?? a.quem}` },
      { rotulo: 'Quando', texto: quandoFoiPedida(a.pedidaEm, agora) },
      { rotulo: 'Como', texto: onde, comando: a.comando ?? null, sessao: a.sessionId ? `#sessao=${a.sessionId}` : null },
      a.porQue && { rotulo: 'Por quê', texto: a.porQue },
      contextoDa(a) && { rotulo: 'Contexto', texto: contextoDa(a) },
    ].filter(Boolean),
    historico: (a.historico ?? []).map((h) => ({ hora: hora(h.em), estado: h.para, rotulo: ROTULO_DO_ESTADO[h.para] ?? h.para, porQue: h.porQue })),
    saidas: a.estado === 'divergencia',
    nota: a.nota ?? null,
    refeitaDe: a.refeitaDe && a.raia ? rotaDaAcao(a.raia, a.refeitaDe) : null,
    refeitaPor: a.refeitaPor && a.raia ? rotaDaAcao(a.raia, a.refeitaPor) : null,
  };
}
