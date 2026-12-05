// Modo Mapa: a mesma hierarquia dos quadros (projeto → sessão → sessões que ela abriu) em órbita em volta de um
// núcleo. Aqui fica só a conta, pura: a árvore e as posições na tela.
import { ORDEM_DE_URGENCIA, SITUACOES, situacaoDe } from './aparencia.js';
import { pedidoDe } from './acoes.js';
import { cabecaDoPedido } from './detalhe-topo.js';
import { ACTIVITY_WORD, maiuscula } from './format.js';
import { sorteio } from './nucleo.js';

/** Contagem por Situação (aparencia.js) e a mais urgente: é a Situação que o círculo de um pai mostra. */
function summarize(sessions) {
  const counts = Object.fromEntries(ORDEM_DE_URGENCIA.map((situacao) => [situacao, 0]));
  sessions.forEach((session) => { counts[situacaoDe(session)] += 1; });
  return { total: sessions.length, counts, situacao: ORDEM_DE_URGENCIA.find((situacao) => counts[situacao] > 0) ?? 'parada' };
}

/** Como cada Situação aparece no resumo de um projeto (um, vários). */
const PALAVRA_NO_RESUMO = Object.freeze({
  esperando: ['esperando', 'esperando'],
  erro: ['com erro', 'com erro'],
  terminou: ['para ver', 'para ver'],
  rodando: ['rodando', 'rodando'],
  parada: ['parada', 'paradas'],
  encerrada: ['encerrada', 'encerradas'],
});

/** Resumo de um projeto (ou de qualquer nó com `counts`): as duas Situações mais urgentes, com quantas. */
export function resumoDoGrupo({ counts }) {
  return ORDEM_DE_URGENCIA.filter((situacao) => counts[situacao] > 0).slice(0, 2)
    .map((situacao) => `${counts[situacao]} ${PALAVRA_NO_RESUMO[situacao][counts[situacao] === 1 ? 0 : 1]}`)
    .join(', ');
}

/** A mesma chave dos quadros por projeto (groups.js), para o pino valer nas duas visões. */
const groupKey = (session) => `${session.machine ?? ''}\u0000${session.project || ''}`;

/**
 * Um Subagente que a Sessão chamou, como folha do mapa (só aparece em "Filhas e subagentes"). Não é Sessão: não entra
 * nas contas (`sessions` vazio). A Situação dele diz a cor do fio: esperando você ou rodando.
 */
function subagenteNode(session, subagente) {
  const situacao = subagente.status === 'waiting' ? 'esperando' : 'rodando';
  return {
    id: `a:${session.id}/${subagente.id}`, kind: 'subagente', label: subagente.type, session, subagente,
    children: [], sessions: [], ...summarize([]), situacao,
  };
}

/**
 * Sessões (já na ordem de urgência) → árvore: raiz → projetos → sessões → sessões filhas e Subagentes.
 * Cada nó leva `sessions` (ele e tudo que está embaixo), a contagem por Situação e a Situação mais urgente.
 */
export function buildTree(sessions) {
  const byId = new Map(sessions.map((session) => [session.id, session]));
  const kidsOf = new Map();
  const tops = [];
  sessions.forEach((session) => {
    const parent = session.parentId && session.parentId !== session.id && byId.has(session.parentId) ? session.parentId : null;
    if (parent) kidsOf.set(parent, [...(kidsOf.get(parent) ?? []), session]);
    else tops.push(session);
  });

  const seen = new Set();
  const sessionNode = (session) => {
    seen.add(session.id);
    const kids = (kidsOf.get(session.id) ?? []).filter((kid) => !seen.has(kid.id)).map(sessionNode);
    const all = [session, ...kids.flatMap((child) => child.sessions)];
    const children = [...kids, ...(session.subagents ?? []).map((subagente) => subagenteNode(session, subagente))];
    return { id: `s:${session.id}`, kind: 'session', label: session.name, session, children, sessions: all, ...summarize(all) };
  };
  const topNodes = tops.map(sessionNode);
  // Sessões presas num ciclo de "quem abriu quem" não têm topo: entram como topo para não sumirem.
  sessions.forEach((session) => { if (!seen.has(session.id)) topNodes.push(sessionNode(session)); });

  const projects = new Map();
  topNodes.forEach((node) => {
    const key = groupKey(node.session);
    const project = projects.get(key)
      ?? { id: `p:${key}`, kind: 'project', label: node.session.project || 'sem projeto', machine: node.session.machine ?? '', groupKey: key, children: [] };
    projects.set(key, { ...project, children: [...project.children, node] });
  });
  const projectNodes = [...projects.values()].map((project) => {
    const all = project.children.flatMap((child) => child.sessions);
    return { ...project, sessions: all, ...summarize(all) };
  });
  return { id: 'root', kind: 'root', label: 'Tudo', children: projectNodes, sessions, ...summarize(sessions) };
}

/** Raio (em px do mapa) de cada nível: projetos, sessões, filhas, netas; daí em diante, mais um passo fixo. */
const RADII = Object.freeze([0, 240, 410, 530, 650]);
const RADIUS_STEP = 115;
/** Espaço que cada folha pede no anel das sessões; com mais folhas que isso, o mapa todo cresce. */
const LEAF_ARC = 100;
/** Raio do núcleo de partículas no centro (nucleo.js), em px do mapa. */
export const CORE_RADIUS = 180;
/** Fatia mínima de um projeto, em folhas: o nome dele precisa de espaço. */
const PROJECT_MIN = 1.6;
/** Níveis: 1 = projetos, 2 = mais as sessões, 3 = tudo (filhas, netas e Subagentes). */
export const LEVELS = Object.freeze({ projetos: 1, sessoes: 2, filhas: 3 });
export const ALL_LEVELS = LEVELS.filhas;

const radiusOf = (depth) => (depth < RADII.length ? RADII[depth] : RADII[RADII.length - 1] + (depth - RADII.length + 1) * RADIUS_STEP);

/**
 * Árvore → posições de todos os círculos até o nível pedido, em leque em volta do centro (0, 0).
 * Cada nó ganha uma fatia do círculo proporcional ao que tem embaixo, e os filhos ficam dentro da fatia do pai.
 */
export function radialLayout(tree, levels = ALL_LEVELS) {
  const maxDepth = levels >= ALL_LEVELS ? Infinity : Math.max(1, levels);
  const kidsOf = (node, depth) => (depth < maxDepth ? node.children : []);
  const weights = new Map();
  const weigh = (node, depth) => {
    const below = kidsOf(node, depth).reduce((sum, child) => sum + weigh(child, depth + 1), 0);
    const weight = Math.max(depth === 1 ? PROJECT_MIN : 1, below);
    weights.set(node.id, weight);
    return weight;
  };
  const leaves = weigh(tree, 0);
  const grow = Math.max(1, (leaves * LEAF_ARC) / (2 * Math.PI * RADII[2]));

  const placed = [];
  const place = (node, depth, from, to, parent) => {
    const angle = (from + to) / 2;
    const r = radiusOf(depth) * grow;
    const item = { id: node.id, node, depth, angle, r, x: r * Math.cos(angle), y: r * Math.sin(angle), parent };
    if (depth > 0) placed.push(item);
    const kids = kidsOf(node, depth);
    const total = kids.reduce((sum, child) => sum + weights.get(child.id), 0);
    let start = from;
    kids.forEach((child) => {
      const span = ((to - from) * weights.get(child.id)) / total;
      place(child, depth + 1, start, start + span, depth > 0 ? item : null);
      start += span;
    });
  };
  // Começa no alto e dá a volta inteira.
  place(tree, 0, -Math.PI / 2, (3 * Math.PI) / 2, null);
  const radius = placed.reduce((max, item) => Math.max(max, item.r), RADII[1]);
  return { nodes: placed, radius, deepest: placed.reduce((max, item) => Math.max(max, item.depth), 0) };
}

/**
 * A linha colorida embaixo do nome de uma Sessão no Mapa (quadro Web-Mapa): o que ela pede de você ("Aprovar comando",
 * "Responder", "Aprovar plano"), "Terminou, ver", o que faz quem está rodando ("Editando", "Na web") ou a Situação.
 * @param {object} sessao a Sessão como vem do snapshot
 */
export function linhaDaSessao(sessao) {
  const pedido = sessao.permission;
  if (pedido) {
    const textos = pedidoDe(pedido.kind);
    const verbo = pedido.kind === 'question' ? textos.naAgora : textos.emAberto;
    return pedido.agentType ? `${verbo} do ◇ ${pedido.agentType}` : verbo;
  }
  const situacao = situacaoDe(sessao);
  if (situacao === 'terminou') return 'Terminou, ver';
  if (situacao === 'rodando' && ACTIVITY_WORD[sessao.activity]) return maiuscula(ACTIVITY_WORD[sessao.activity]);
  return maiuscula(SITUACOES[situacao].nome);
}

/** A linha embaixo do nome de um Subagente no Mapa: esperando você ou o que ele faz ("Lendo", "Rodando comando"). */
export function linhaDoSubagente(subagente) {
  if (subagente.status === 'waiting') return maiuscula(SITUACOES.esperando.nome);
  return maiuscula(ACTIVITY_WORD[subagente.activity] ?? 'trabalhando');
}

/**
 * O cartão de pedido que o Mapa mostra ao lado de uma Sessão que espera você (quadro Web-Mapa: "Deploy do site",
 * "Quer rodar …", Negar e Permitir). Só um por vez: o da Sessão mais urgente com um pedido que se responde com um
 * toque. Pergunta precisa das escolhas do dono, então abre pelo detalhe e não ganha cartão.
 * @param {object[]} sessoes as Sessões à vista no Mapa, na ordem de urgência
 * @returns {{ sessao: object, pedido: object, titulo: string, texto: string, permitir: string, negar: string } | null}
 */
export function pedidoNoMapa(sessoes) {
  const sessao = sessoes.find((s) => s.permission?.id && !pedidoDe(s.permission.kind).precisaDeEscolha);
  if (!sessao) return null;
  const pedido = sessao.permission;
  const { rotulo, titulo } = cabecaDoPedido(pedido);
  const textos = pedidoDe(pedido.kind);
  // O plano não tem o que mostrar numa linha (o título dele seria "Plano para aprovar", repetindo o botão).
  const texto = titulo && pedido.kind !== 'plan' ? `${rotulo}: ${titulo}` : rotulo;
  return { sessao, pedido, titulo: sessao.name, texto, permitir: textos.permitir, negar: textos.negar };
}

/**
 * O céu do Mapa: estrelas paradas no fundo (em % da tela), a maioria de 1 px e umas de 2, cada uma cintilando no seu
 * tempo. Sempre as mesmas, pela semente.
 * @param {{ quantas?: number, semente?: number }} [opcoes]
 */
export function estrelasDoCeu({ quantas = 80, semente = 11 } = {}) {
  const sorte = sorteio(semente);
  return Array.from({ length: quantas }, () => ({
    x: Number((sorte() * 100).toFixed(2)),
    y: Number((sorte() * 100).toFixed(2)),
    r: sorte() < 0.15 ? 2 : 1,
    atraso: Number((sorte() * 3).toFixed(2)),
  }));
}
