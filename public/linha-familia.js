// Linha da família (visão Famílias): a Sessão principal, as Sessões filhas, os Subagentes de cada uma e os pedidos
// que esperam você, em etapas ligadas por fios. Puro, sem DOM: o familia-view.js desenha.
// Usa só o que o snapshot já traz (parentId, subagents, permission); nenhuma rota nova.
import { ORDEM_DE_URGENCIA, aparenciaDe, situacaoDe } from './aparencia.js';
import { groupFamilies } from './families.js';
import { ACTIVITY_WORD } from './format.js';

const maiuscula = (texto) => texto.charAt(0).toUpperCase() + texto.slice(1);

/** O que o pedido em aberto pede de você, pelo tipo do cartão (o mesmo do detalhe). */
const PEDIDOS = Object.freeze({
  permission: (p, quem) => ({ nome: `Permitir ${p.toolName || 'ferramenta'}`, agora: p.tool ? `${quem} pede: ${p.tool}` : `${quem} pede permissão` }),
  question: (p, quem) => ({ nome: 'Responder pergunta', agora: `${quem} pergunta` }),
  plan: (p, quem) => ({ nome: 'Aprovar plano', agora: `${quem} mostrou um plano` }),
});

/** O pai de cada membro: o último antes dele um nível acima (a ordem de groupFamilies é a da árvore). */
function paisDosMembros(members) {
  const pilha = [];
  return members.map(({ session, level }) => {
    pilha.length = level;
    const pai = level > 0 ? pilha[level - 1] ?? null : null;
    pilha[level] = session.id;
    return pai;
  });
}

/**
 * Etapas da família, em profundidade: cada Sessão, o pedido dela, as filhas e os Subagentes que ela chamou
 * (com o pedido do Subagente logo depois dele).
 * @param {Array<{ session: object, level: number }>} members os membros de groupFamilies (a principal primeiro)
 */
export function etapasDaFamilia(members) {
  const pais = paisDosMembros(members);
  const filhasDe = (id) => members.filter((_, i) => pais[i] === id).map((m) => m.session);
  const etapas = [];

  const pedido = (sessao, paiId, quem) => {
    const p = sessao.permission;
    etapas.push({
      id: `${paiId}/pedido`,
      tipo: 'decisao',
      rotulo: 'Você',
      paiId,
      sessaoId: sessao.id,
      situacao: null,
      ...(PEDIDOS[p.kind] ?? PEDIDOS.permission)(p, quem),
      palavra: 'Esperando você',
      emCurso: false,
    });
  };

  const daSessao = (sessao, paiId) => {
    const { situacao, nome } = aparenciaDe(sessao);
    etapas.push({
      id: sessao.id,
      tipo: paiId ? 'filha' : 'principal',
      rotulo: paiId ? 'Sessão filha' : 'Sessão principal',
      paiId,
      sessaoId: sessao.id,
      situacao,
      nome: sessao.name,
      agora: sessao.detail ?? '',
      palavra: maiuscula(nome),
      emCurso: situacao === 'rodando',
    });
    const agentes = sessao.subagents ?? [];
    const doAgente = sessao.permission?.agentType
      ? agentes.find((a) => a.type === sessao.permission.agentType && a.status === 'waiting')
        ?? agentes.find((a) => a.type === sessao.permission.agentType)
      : null;
    if (sessao.permission && !doAgente) pedido(sessao, sessao.id, sessao.name);
    filhasDe(sessao.id).forEach((filha) => daSessao(filha, sessao.id));
    agentes.forEach((agente) => {
      const id = `${sessao.id}/${agente.id}`;
      etapas.push({
        id,
        tipo: 'subagente',
        rotulo: 'Subagente',
        paiId: sessao.id,
        sessaoId: sessao.id,
        situacao: null,
        nome: agente.type,
        agora: [agente.description, agente.detail].filter(Boolean).join(' · '),
        // Subagente não tem Situação: a palavra é a atividade dele.
        palavra: agente.status === 'waiting' ? 'Esperando você' : maiuscula(ACTIVITY_WORD[agente.activity] ?? 'trabalhando'),
        emCurso: agente.status === 'working',
      });
      if (agente === doAgente) pedido(sessao, id, `◇ ${agente.type}`);
    });
  };
  daSessao(members[0].session, null);
  return arrumar(etapas);
}

/** Tipo do fio pela etapa onde ele chega: anda quando ela está rodando; coral quando é um pedido seu. */
const tipoDoFio = (etapa) => {
  if (etapa.tipo === 'decisao') return 'pedido';
  return etapa.emCurso ? 'vivo' : 'quieto';
};

/**
 * Lugar de cada etapa na Linha: coluna = distância da principal; linha = as folhas uma embaixo da outra, na
 * ordem da árvore, e cada etapa na altura do meio entre a primeira e a última que vêm depois dela.
 */
function arrumar(etapas) {
  const porId = new Map(etapas.map((e) => [e.id, e]));
  const filhos = (id) => etapas.filter((e) => e.paiId === id);
  const colunas = new Map();
  const linhas = new Map();
  let folhas = 0;
  const visitar = (etapa, coluna) => {
    colunas.set(etapa.id, coluna);
    const depois = filhos(etapa.id);
    depois.forEach((f) => visitar(f, coluna + 1));
    linhas.set(etapa.id, depois.length
      ? (linhas.get(depois[0].id) + linhas.get(depois[depois.length - 1].id)) / 2
      : folhas++);
  };
  visitar(etapas[0], 0);
  const arrumadas = etapas.map((e) => ({ ...e, coluna: colunas.get(e.id), linha: linhas.get(e.id) }));
  const fios = arrumadas.filter((e) => e.paiId && porId.has(e.paiId))
    .map((e) => ({ de: e.paiId, para: e.id, tipo: tipoDoFio(e) }));
  return { etapas: arrumadas, fios };
}

/** Peso de cada etapa na Lista: pedidos seus, depois as Sessões na ordem de urgência, por fim os Subagentes. */
const pesoNaLista = (etapa) => {
  if (etapa.tipo === 'decisao') return -1;
  if (etapa.tipo === 'subagente') return ORDEM_DE_URGENCIA.length;
  return ORDEM_DE_URGENCIA.indexOf(etapa.situacao);
};

/** A Lista: as etapas por quem precisa de você primeiro (empate: a ordem da árvore), com o nome de quem a chamou. */
export function listaDaFamilia(etapas) {
  const nomes = new Map(etapas.map((e) => [e.id, e.nome]));
  return etapas
    .map((e) => ({ ...e, de: e.paiId ? nomes.get(e.paiId) ?? null : null }))
    .sort((a, b) => pesoNaLista(a) - pesoNaLista(b));
}

const contar = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

/** Cabeçalho da família aberta: o nome da principal, o tamanho dela e quem espera você. */
export function resumoDaFamilia(members) {
  const filhas = members.length - 1;
  const subagentes = members.reduce((soma, m) => soma + (m.session.subagentCount ?? m.session.subagents?.length ?? 0), 0);
  const esperando = members.filter((m) => situacaoDe(m.session) === 'esperando').length;
  return {
    titulo: members[0].session.name,
    texto: `Família com ${contar(filhas, 'filha', 'filhas')}${subagentes ? ` e ${contar(subagentes, 'subagente', 'subagentes')}` : ''}`,
    alerta: esperando
      ? `${contar(esperando, 'sessão', 'sessões')} desta família ${esperando === 1 ? 'espera' : 'esperam'} você.`
      : '',
  };
}

/** As famílias do painel, na ordem do membro mais urgente de cada uma (Sessões soltas ficam de fora). */
export const familiasDoPainel = (sessoes) => groupFamilies(sessoes).filter((item) => item.kind === 'family');

/** A família que fica aberta: a guardada enquanto existir; senão a primeira (a mais urgente); null sem família. */
export function familiaAberta(familias, guardada) {
  return familias.find((f) => f.id === guardada)?.id ?? familias[0]?.id ?? null;
}

/** Os jeitos de ver a família aberta; trocar de jeito não troca de família. */
export const MODOS = Object.freeze([
  Object.freeze({ id: 'linha', nome: 'Linha' }),
  Object.freeze({ id: 'arvore', nome: 'Árvore' }),
  Object.freeze({ id: 'lista', nome: 'Lista' }),
]);

/** O modo guardado no aparelho; valor estranho cai na Linha. */
export const modoGuardado = (valor) => (MODOS.some((m) => m.id === valor) ? valor : MODOS[0].id);

/** Canto de cima à esquerda da etapa na Linha, em px: colunas de `largura` + `vao`, linhas de `altura`. */
export const lugarNaLinha = ({ coluna, linha }, { largura, vao, altura }) => ({ x: coluna * (largura + vao), y: linha * altura });

/** Folga para a ponta da seta não entrar no cartão. */
const PONTA = 6;

/**
 * O fio de uma etapa a outra: curva do meio da direita de `de` ao meio da esquerda de `para`, deitada nas pontas.
 * @param {{ x: number, y: number, w: number, h: number }} de
 * @param {{ x: number, y: number, w: number, h: number }} para
 */
export function caminhoDoFio(de, para) {
  const ax = de.x + de.w;
  const ay = de.y + de.h / 2;
  const bx = para.x;
  const by = para.y + para.h / 2;
  const meio = (bx - ax) / 2;
  return `M${ax} ${ay} C ${ax + meio} ${ay}, ${bx - meio} ${by}, ${bx - PONTA} ${by}`;
}

/** "a", "a e b", "a, b e c". */
const juntar = (partes) => (partes.length < 2 ? partes.join('') : `${partes.slice(0, -1).join(', ')} e ${partes.at(-1)}`);

/** O que cada tipo de etapa põe no título da coluna, nesta ordem. */
const NA_COLUNA = Object.freeze([['filha', 'filhas'], ['subagente', 'subagentes'], ['decisao', 'decisões']]);

/** Títulos das colunas da Linha: a principal e, depois, o que há em cada coluna ("Subagentes e decisões"). */
export function colunasDaLinha(etapas) {
  const total = Math.max(0, ...etapas.map((e) => e.coluna)) + 1;
  return Array.from({ length: total }, (_, coluna) => {
    if (coluna === 0) return 'Principal';
    const tipos = new Set(etapas.filter((e) => e.coluna === coluna).map((e) => e.tipo));
    return maiuscula(juntar(NA_COLUNA.filter(([tipo]) => tipos.has(tipo)).map(([, nome]) => nome)));
  });
}
