// src/acoes.js
// A máquina de estado da Ação da Mesa (spec da Mesa com Ações, 3.1 e 3.2; ADR 0008). Pura, sem I/O: recebe a Ação e um
// fato e devolve os campos novos e a linha do histórico, ou null quando o fato não muda nada. Rotas, conferência e
// motor só produzem fatos. O catálogo diz, por tipo, como a Ação executa e qual é o Efeito esperado (o texto do selo).

export const ESTADOS = Object.freeze(['registrada', 'aguardando', 'executando', 'confirmando', 'validada', 'divergencia', 'cancelada', 'resolvida']);
/** Divergência aberta conta como ativa: segura o pedido igual (spec 3.6). */
export const ATIVOS = new Set(['registrada', 'aguardando', 'executando', 'confirmando', 'divergencia']);
const FINAIS = new Set(['validada', 'cancelada', 'resolvida']);

const AMBIENTE = (a) => (a.caixa === 'production' ? 'Production' : 'Staging');
const nomesDas = (a) => lista(a.changes.map((c) => `#${c.change}`));
const aprovada = (a) => /^(approved|aprovado)$/i.test(String(a.contexto?.veredito ?? ''));
/** Por tipo: como executa e o Efeito esperado. Os outros tipos entram nos próximos tickets (#121 a #127). */
export const CATALOGO = Object.freeze({
  review: Object.freeze({
    executa: 'sessao', modo: 'revisao', efeito: () => 'em revisão',
    esperado: (a) => `#${a.changes[0].change} com o review pronto: rascunho salvo ou publicado`,
  }),
  // Pela decisão na linha, a Mesa escreve na sessão do review; pelo ▶ Publicar review, abre uma sessão com --publish.
  publicar_review: Object.freeze({
    executa: 'sessao', modo: 'revisao', efeito: (a) => (aprovada(a) ? 'aprovada' : 'mudança pedida'),
    esperado: (a) => `o review do #${a.changes[0].pr} publicado ${aprovada(a) ? 'aprovando' : 'pedindo mudanças'}: um evento de review no Dev-flow depois do pedido`,
  }),
  descartar_rascunho: Object.freeze({
    executa: 'script', efeito: () => 'sem rascunho',
    esperado: (a) => `o rascunho do review do #${a.changes[0].pr} fora da lista da máquina ${a.maquina}`,
  }),
  descartar_registro: Object.freeze({
    executa: 'script', efeito: () => 'sem registro',
    esperado: (a) => `a Sessão de passo de @${a.contexto?.login ?? '?'} fora do Dev-flow`,
  }),
  // A Train confirma por Change: cada uma com o deploy_* do ambiente no PR dela (src/acoes-conferencia.js).
  release: Object.freeze({
    executa: 'sessao', modo: 'publicacao', efeito: (a) => `subindo para ${AMBIENTE(a)}`,
    esperado: (a) => `${nomesDas(a)} com o deploy_${a.caixa === 'production' ? 'production' : 'staging'} no Dev-flow depois do pedido`,
  }),
  train: Object.freeze({
    executa: 'sessao', modo: 'publicacao', efeito: (a) => `subindo para ${AMBIENTE(a)}`,
    esperado: (a) => `cada uma de ${nomesDas(a)} com o deploy_${a.caixa === 'production' ? 'production' : 'staging'} no Dev-flow depois do pedido`,
  }),
  conferir: Object.freeze({
    executa: 'sessao', modo: 'publicacao', efeito: () => 'conferindo a linha',
    esperado: (a) => `a Fila lida depois da conferência, com ${nomesDas(a)} fora da Espera ou com a Espera confirmada`,
  }),
  conferir_todas: Object.freeze({
    executa: 'sessao', modo: 'publicacao', efeito: () => 'conferindo a linha',
    esperado: (a) => `a Fila lida depois da conferência, com ${nomesDas(a)} fora da Espera ou com a Espera confirmada`,
  }),
  // A Validação (#124): scripts no Mac, sem sessão; confirmados pelo evento do ciclo no PR de PROD (acoes-conferencia).
  validar: Object.freeze({
    executa: 'script', efeito: () => 'validada',
    esperado: (a) => `o evento validated do #${a.changes[0].pr} no Dev-flow depois do pedido`,
  }),
  reprovar: Object.freeze({
    executa: 'script', efeito: () => 'reprovada',
    esperado: (a) => `o evento rejected do #${a.changes[0].pr} no Dev-flow depois do pedido`,
  }),
  // Sem sessão nem script: o POST na API do Woodpecker (src/woodpecker.js); a execução nova entra em changes.
  reexecutar_pipeline: Object.freeze({
    executa: 'api', efeito: () => 'Pipeline rodando de novo',
    esperado: (a) => {
      const [c] = a.changes;
      return `a execução ${c.execucao ? `#${c.execucao.numero}` : 'nova'} do Pipeline verde e o deploy_${a.caixa === 'production' ? 'production' : 'staging'} do #${c.change} no Dev-flow depois do pedido`;
    },
  }),
  login: Object.freeze({
    executa: 'sessao', modo: 'livre', efeito: () => 'entrando',
    esperado: (a) => `o whoami do Dev-flow respondendo na máquina ${a.maquina ?? '?'}`,
  }),
});

const MIN = 60_000;
/**
 * O prazo de confirmação por tipo (spec 3.2), contado da entrada em confirmando. São chutes: ficam numa tabela só,
 * para ajustar depois de usar (spec 5).
 */
export const PRAZO_MS = Object.freeze({
  review: 10 * MIN, publicar_review: 10 * MIN, descartar_rascunho: 2 * MIN, descartar_registro: 2 * MIN, release: 30 * MIN, train: 30 * MIN,
  reexecutar_pipeline: 30 * MIN, conferir: 10 * MIN, conferir_todas: 10 * MIN, validar: 2 * MIN, reprovar: 2 * MIN, login: 5 * MIN,
});
/**
 * Quanto a Ação em executando fica sem sinal de vida antes de virar Divergência (spec-auditoria, 2): a sessão
 * trabalhando ou esperando você, o heartbeat novo do passo dela no Dev-flow ou um fato da conferência empurram o prazo.
 * Chutes também.
 */
export const SEM_SINAL_MS = Object.freeze({
  review: 20 * MIN, release: 20 * MIN, train: 20 * MIN, publicar_review: 10 * MIN, descartar_rascunho: 10 * MIN, descartar_registro: 10 * MIN,
  conferir: 10 * MIN, conferir_todas: 10 * MIN, reexecutar_pipeline: 10 * MIN, validar: 10 * MIN, reprovar: 10 * MIN, login: 10 * MIN,
});
const minutosDo = (a) => Math.round((PRAZO_MS[a.tipo] ?? 0) / MIN);
/** O prazo de executando a partir de agora (o último sinal), ou null num tipo fora da tabela. */
export const prazoSemSinal = (tipo, agora) => (SEM_SINAL_MS[tipo] ? agora + SEM_SINAL_MS[tipo] : null);
/** O prazo venceu? Com o relógio parado (Dev-flow fora) ou sem prazo, nunca. */
const vencido = (a, agora) => a.prazoAte != null && a.prazoParadoEm == null && agora >= a.prazoAte;

const COM_PRAZO = new Set(['executando', 'confirmando']);
/**
 * O relógio do prazo com o Dev-flow fora (spec 3.1): o tempo fora não conta. Devolve os campos a gravar (sem evento:
 * não é transição) ou null.
 */
export function relogio(acao, fora, agora) {
  if (fora) return COM_PRAZO.has(acao.estado) && acao.prazoAte != null && acao.prazoParadoEm == null ? { prazoParadoEm: agora } : null;
  if (acao.prazoParadoEm == null) return null;
  return { prazoAte: acao.prazoAte + (agora - acao.prazoParadoEm), prazoParadoEm: null };
}

/** O texto do selo da Ação: o Efeito esperado do tipo, ou null num tipo fora do catálogo. */
export const efeitoDe = (acao) => CATALOGO[acao.tipo]?.efeito(acao) ?? null;
/** O que a Ação espera ver no Dev-flow, por extenso (a Ação aberta), ou null. */
export const esperadoDe = (acao) => CATALOGO[acao.tipo]?.esperado(acao) ?? null;

const falha400 = (texto) => Object.assign(new Error(texto), { status: 400 });
const lista = (ns) => (ns.length > 1 ? `${ns.slice(0, -1).join(', ')} e ${ns.at(-1)}` : ns[0]);

/** A leitura com parte das Changes: "#1185 sem confirmação; #1172 e #1170 confirmadas". */
function faltam(acao, confirmadas) {
  const ok = new Set(confirmadas);
  const sem = acao.changes.filter((c) => !ok.has(c.change)).map((c) => `#${c.change}`);
  const com = acao.changes.filter((c) => ok.has(c.change)).map((c) => `#${c.change}`);
  return com.length ? `${lista(sem)} sem confirmação; ${lista(com)} ${com.length > 1 ? 'confirmadas' : 'confirmada'}` : `${lista(sem)} sem confirmação`;
}

/**
 * O motivo da Ação que espera o Dev-flow voltar (spec 3.4, crit. 6): o pedido e a volta a reconhecem por ele, então
 * mudar o texto faz as já gravadas abrirem sem conferir os passos.
 */
export const ESPERA_FORA = 'o Dev-flow não respondeu: a Ação abre quando ele voltar';

/** O motivo da Ação cuja máquina não respondeu (spec 3.6): só a mesma sessão, na mesma máquina, a tira de aguardando. */
export const semResposta = (a) => `a máquina ${a.maquina} não responde`;
/** Quanto a Ação espera a máquina dela voltar antes de virar Divergência (fato `maquinaSumiu`). */
export const SUMIDA_MS = 15 * MIN;

/**
 * As regras que produzem Divergência, por chave estável (spec-investigar-divergencia, 1): a transição grava a chave na
 * Ação e no evento. Uma regra nova entra aqui, na tabela da spec e na skill da Investigação.
 */
export const REGRAS_DE_DIVERGENCIA = Object.freeze(['prazo_executando', 'prazo_confirmando', 'leitura_contradiz', 'saiu_recusado', 'falhou', 'maquina_sumiu', 'sem_rascunho']);

/** [estados de origem, fato] → (acao, fato) → { estado, motivo?, regra?, ..., porQue } | null. */
const REGRAS = {
  espera: [['registrada', 'aguardando'], (a, f) => ({ estado: 'aguardando', motivo: f.motivo, porQue: f.motivo })],
  abriu: [['registrada', 'aguardando'], (a, f) => ({ estado: 'executando', motivo: null, maquina: f.maquina, porQue: `a sessão abriu na máquina ${f.maquina}` })],
  comecou: [['registrada', 'aguardando'], (a, f) => ({ estado: 'executando', motivo: null, maquina: f.maquina, porQue: f.porQue ?? `o script começou na máquina ${f.maquina}` })],
  cancelou: [['aguardando'], () => ({ estado: 'cancelada', motivo: null, porQue: 'cancelada por você' })],
  // O Dev-flow fora (saída 3) não é Divergência: antes de abrir, ou com o script recusado por ele, a Ação espera.
  devflowFora: [['registrada', 'aguardando', 'executando'], () => ({ estado: 'aguardando', motivo: ESPERA_FORA, porQue: 'o Dev-flow não respondeu (saída 3)' })],
  // O review decidido pela Mesa: o rascunho pronto é o Efeito dele, e a publicação segue como a Ação publicar_review;
  // descartar o rascunho encerra o review (o descarte é a Ação descartar_rascunho).
  decidiu: [['executando'], (a, f) => (f.decisao === 'descartar'
    ? { estado: 'cancelada', motivo: null, porQue: 'você descartou o rascunho do review' }
    : { estado: 'validada', motivo: null, porQue: `o rascunho ficou pronto e você decidiu: ${f.decisao}; a publicação segue como Ação própria` })],
  semRascunho: [['executando'], () => {
    const motivo = 'a sessão acabou sem rascunho do review';
    return { estado: 'divergencia', motivo, regra: 'sem_rascunho', porQue: motivo };
  }],
  // `desde`: quando ela passou a esperar a máquina. Antes dos 15 min, nada muda.
  maquinaSumiu: [['aguardando'], (a, f, agora) => (a.motivo !== semResposta(a) || agora - f.desde < SUMIDA_MS ? { estado: a.estado, motivo: a.motivo }
    : { estado: 'divergencia', motivo: 'a máquina da Ação sumiu', regra: 'maquina_sumiu', porQue: `a máquina da Ação sumiu há ${SUMIDA_MS / MIN} min` })],
  sessaoFim: [['executando'], (a, f) => ({ estado: 'confirmando', motivo: null, porQue: f.porQue ?? 'a sessão terminou o passo' })],
  saiu: [['executando'], (a, f) => (f.codigo === 0
    ? { estado: 'confirmando', motivo: null, porQue: f.porQue ?? 'o script saiu com 0' }
    : { estado: 'divergencia', motivo: `o Dev-flow recusou: ${f.texto}`, regra: 'saiu_recusado', porQue: `o script saiu com ${f.codigo}` })],
  maquinaNaoResponde: [['executando'], (a) => ({ estado: 'aguardando', motivo: semResposta(a), porQue: semResposta(a) })],
  falhou: [['registrada', 'aguardando', 'executando'], (a, f) => ({ estado: 'divergencia', motivo: f.texto, regra: 'falhou', porQue: f.porQue ?? `não abriu: ${f.texto}` })],
  leitura: [['confirmando'], (a, f) => {
    if (f.contradiz) return { estado: 'divergencia', motivo: f.contradiz, regra: 'leitura_contradiz', porQue: `a leitura contradiz: ${f.contradiz}` };
    if (a.changes.every((c) => f.confirmadas.includes(c.change))) return { estado: 'validada', motivo: null, porQue: 'o Dev-flow mostrou o Efeito esperado' };
    const motivo = faltam(a, f.confirmadas);
    return { estado: 'confirmando', motivo, porQue: motivo };
  }],
  // Em executando, `parou` diz o que parou de dar sinal ("sessão parada, passo da Train sem heartbeat desde 00:24").
  prazo: [['executando', 'confirmando'], (a, f, agora) => {
    if (!vencido(a, agora)) return { estado: a.estado, motivo: a.motivo };
    if (a.estado === 'executando') {
      const motivo = `parou de dar sinal há ${Math.round(SEM_SINAL_MS[a.tipo] / MIN)} min${f.parou ? `: ${f.parou}` : ''}`;
      return { estado: 'divergencia', motivo, regra: 'prazo_executando', porQue: motivo };
    }
    const motivo = `${minutosDo(a)} min sem o Dev-flow confirmar${a.motivo ? `: ${a.motivo}` : ''}`;
    return { estado: 'divergencia', motivo, regra: 'prazo_confirmando', porQue: `o prazo de ${minutosDo(a)} min venceu sem o Dev-flow confirmar` };
  }],
  refazer: [['divergencia'], () => ({ estado: 'resolvida', porQue: 'tentar de novo: uma Ação nova foi pedida' })],
  resolver: [['divergencia'], (a, f, agora) => {
    const nota = String(f.nota ?? '').trim();
    if (!nota) throw falha400('dar por resolvida pede uma nota');
    return { estado: 'resolvida', nota, resolvidaEm: agora, porQue: `dada por resolvida: ${nota}` };
  }],
};

/**
 * Um fato muda a Ação: { campos, evento: { em, de, para, porQue, regra? } }, ou null (fato sem efeito, repetido ou de um estado
 * final). `campos` vai ao banco junto com o evento, na mesma transação. Lança 400 em "resolver" sem nota.
 */
export function aplicar(acao, fato, agora) {
  if (FINAIS.has(acao.estado)) return null;
  const [de, regra] = REGRAS[fato?.tipo] ?? [];
  if (!de?.includes(acao.estado)) return null;
  const { porQue, ...campos } = regra(acao, fato, agora);
  if (campos.estado === acao.estado && (campos.motivo ?? null) === (acao.motivo ?? null)) return null;
  // Entrar em confirmando liga o prazo do tipo (spec 3.2); seguir confirmando não o reinicia. Entrar em executando liga
  // o prazo por falta de sinal (spec-auditoria, 2): a conferência o empurra a cada sinal de vida.
  if (campos.estado === 'confirmando' && acao.estado !== 'confirmando') {
    Object.assign(campos, { prazoAte: PRAZO_MS[acao.tipo] ? agora + PRAZO_MS[acao.tipo] : null, prazoParadoEm: null });
  }
  if (campos.estado === 'executando' && acao.estado !== 'executando') Object.assign(campos, { prazoAte: prazoSemSinal(acao.tipo, agora), prazoParadoEm: null });
  const evento = { em: agora, de: acao.estado, para: campos.estado, porQue };
  return { campos, evento: campos.regra ? { ...evento, regra: campos.regra } : evento };
}
