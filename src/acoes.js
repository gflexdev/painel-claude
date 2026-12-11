// src/acoes.js
// A máquina de estado da Ação da Mesa (spec da Mesa com Ações, 3.1 e 3.2; ADR 0008). Pura, sem I/O: recebe a Ação e um
// fato e devolve os campos novos e a linha do histórico, ou null quando o fato não muda nada. Rotas, conferência e
// motor só produzem fatos. O catálogo diz, por tipo, como a Ação executa e qual é o Efeito esperado (o texto do selo).

export const ESTADOS = Object.freeze(['registrada', 'aguardando', 'executando', 'confirmando', 'validada', 'divergencia', 'cancelada', 'resolvida']);
/** Divergência aberta conta como ativa: segura o pedido igual (spec 3.6). */
export const ATIVOS = new Set(['registrada', 'aguardando', 'executando', 'confirmando', 'divergencia']);
const FINAIS = new Set(['validada', 'cancelada', 'resolvida']);

/** Por tipo: como executa e o Efeito esperado. Os outros tipos entram nos próximos tickets (#118 a #127). */
export const CATALOGO = Object.freeze({
  review: Object.freeze({ executa: 'sessao', modo: 'revisao', efeito: () => 'em revisão' }),
});

/** O texto do selo da Ação: o Efeito esperado do tipo, ou null num tipo fora do catálogo. */
export const efeitoDe = (acao) => CATALOGO[acao.tipo]?.efeito(acao) ?? null;

const falha400 = (texto) => Object.assign(new Error(texto), { status: 400 });
const lista = (ns) => (ns.length > 1 ? `${ns.slice(0, -1).join(', ')} e ${ns.at(-1)}` : ns[0]);

/** A leitura com parte das Changes: "#1185 sem confirmação; #1172 e #1170 confirmadas". */
function faltam(acao, confirmadas) {
  const ok = new Set(confirmadas);
  const sem = acao.changes.filter((c) => !ok.has(c.change)).map((c) => `#${c.change}`);
  const com = acao.changes.filter((c) => ok.has(c.change)).map((c) => `#${c.change}`);
  return com.length ? `${lista(sem)} sem confirmação; ${lista(com)} ${com.length > 1 ? 'confirmadas' : 'confirmada'}` : `${lista(sem)} sem confirmação`;
}

/** [estados de origem, fato] → (acao, fato) → { estado, motivo?, ..., porQue } | null. */
const REGRAS = {
  espera: [['registrada', 'aguardando'], (a, f) => ({ estado: 'aguardando', motivo: f.motivo, porQue: f.motivo })],
  abriu: [['registrada', 'aguardando'], (a, f) => ({ estado: 'executando', motivo: null, maquina: f.maquina, porQue: `a sessão abriu na máquina ${f.maquina}` })],
  cancelou: [['aguardando'], () => ({ estado: 'cancelada', motivo: null, porQue: 'cancelada por você' })],
  // O review decidido pela Mesa: publicar segue a confirmar; descartar o rascunho encerra a Ação.
  decidiu: [['executando'], (a, f) => (f.decisao === 'descartar'
    ? { estado: 'cancelada', motivo: null, porQue: 'você descartou o rascunho do review' }
    : { estado: 'confirmando', motivo: null, porQue: `você decidiu: ${f.decisao}; esperando o Dev-flow` })],
  semRascunho: [['executando'], () => {
    const motivo = 'a sessão acabou sem rascunho do review';
    return { estado: 'divergencia', motivo, porQue: motivo };
  }],
  maquinaSumiu: [['aguardando'], () => ({ estado: 'divergencia', motivo: 'a máquina da Ação sumiu', porQue: 'a máquina da Ação sumiu há 15 min' })],
  sessaoFim: [['executando'], () => ({ estado: 'confirmando', motivo: null, porQue: 'a sessão terminou o passo' })],
  saiu: [['executando'], (a, f) => (f.codigo === 0
    ? { estado: 'confirmando', motivo: null, porQue: 'o script saiu com 0' }
    : { estado: 'divergencia', motivo: `o Dev-flow recusou: ${f.texto}`, porQue: `o script saiu com ${f.codigo}` })],
  maquinaNaoResponde: [['executando'], (a) => {
    const motivo = `a máquina ${a.maquina} não responde`;
    return { estado: 'aguardando', motivo, porQue: motivo };
  }],
  falhou: [['registrada', 'aguardando', 'executando'], (a, f) => ({ estado: 'divergencia', motivo: f.texto, porQue: `não abriu: ${f.texto}` })],
  leitura: [['confirmando'], (a, f) => {
    if (f.contradiz) return { estado: 'divergencia', motivo: f.contradiz, porQue: `a leitura contradiz: ${f.contradiz}` };
    if (a.changes.every((c) => f.confirmadas.includes(c.change))) return { estado: 'validada', motivo: null, porQue: 'o Dev-flow mostrou o Efeito esperado' };
    const motivo = faltam(a, f.confirmadas);
    return { estado: 'confirmando', motivo, porQue: motivo };
  }],
  refazer: [['divergencia'], () => ({ estado: 'resolvida', porQue: 'tentar de novo: uma Ação nova foi pedida' })],
  resolver: [['divergencia'], (a, f, agora) => {
    const nota = String(f.nota ?? '').trim();
    if (!nota) throw falha400('dar por resolvida pede uma nota');
    return { estado: 'resolvida', nota, resolvidaEm: agora, porQue: `dada por resolvida: ${nota}` };
  }],
};

/**
 * Um fato muda a Ação: { campos, evento: { em, de, para, porQue } }, ou null (fato sem efeito, repetido ou de um estado
 * final). `campos` vai ao banco junto com o evento, na mesma transação. Lança 400 em "resolver" sem nota.
 */
export function aplicar(acao, fato, agora) {
  if (FINAIS.has(acao.estado)) return null;
  const [de, regra] = REGRAS[fato?.tipo] ?? [];
  if (!de?.includes(acao.estado)) return null;
  const { porQue, ...campos } = regra(acao, fato, agora);
  if (campos.estado === acao.estado && (campos.motivo ?? null) === (acao.motivo ?? null)) return null;
  return { campos, evento: { em: agora, de: acao.estado, para: campos.estado, porQue } };
}
