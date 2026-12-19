// A página da Demanda (#242, quadros Web-Demanda e Cel-Demanda): o endereço #/demanda/<id> e os textos dela. Puro,
// sem DOM; o demanda-view.js desenha.
import { nomeDoModo } from './modos.js';
import { quandoFoi } from './projetos.js';

const ROTA = /^#\/demanda\/([\w-]{1,80})$/;

/** O id da Demanda em `#/demanda/<id>`, ou null. */
export const demandaDaRota = (hash) => ROTA.exec(hash ?? '')?.[1] ?? null;

export const enderecoDaDemanda = (id) => `#/demanda/${id}`;

/** "painel-claude, GFLEX, aberta há 2 dias": o projeto, o Cliente (se houver) e quando ela abriu. */
export const linhaDaDemandaNaPagina = ({ projeto, cliente, criadaEm }, agora) =>
  [projeto, cliente, `aberta ${quandoFoi(criadaEm, agora)}`].filter(Boolean).join(', ');

/** O papel embaixo do nome: "principal, Livre"; a sessão de fora, ligada à Demanda. */
export const papelDaSessao = ({ papel, modo, deFora }) => (deFora ? 'de fora, ligada à Demanda' : `${papel}, ${nomeDoModo(modo)}`);

/** O id da Máquina → o nome da tela: o Mac do painel é o `nomeLocal`. */
export const maquinaDaSessao = (maquina, nomeLocal) => (maquina === 'mac' ? nomeLocal : maquina);

/** A branch do worktree e de onde ela saiu; a sessão sem worktree lê no clone. */
export const branchDaSessao = ({ branch, base }) => (branch ? { branch, nota: `de ${base}` } : { branch: null, nota: 'no clone, sem branch' });

// ---------- Mapa da demanda (#250): os Tickets da Spec, lidos do GitHub (GET /api/demandas/<id>/mapa) ----------

/** "#1", "#1 e #2", "#1, #2 e #3". */
const comE = (itens) => (itens.length > 1 ? `${itens.slice(0, -1).join(', ')} e ${itens.at(-1)}` : itens[0] ?? '');

/**
 * A linha embaixo do título do Ticket: o estado em texto, sem cor ("feito", "bloqueado por #233 e #237"), o responsável
 * do GitHub e, à parte, o PR (um link). A filha de cada Ticket entra com o #251.
 * @returns {{ texto: string, pr: { texto: string, url: string } | null }}
 */
export function linhaDoTicket({ estado, bloqueadoPor, responsaveis, pr }) {
  const quem = responsaveis.length ? `${responsaveis.length > 1 ? 'responsáveis' : 'responsável'}: ${comE(responsaveis)}` : null;
  const partes = estado === 'feito' ? ['feito'] : [estado === 'bloqueado' && `bloqueado por ${comE(bloqueadoPor)}`, quem].filter(Boolean);
  return { texto: partes.join(', ') || 'livre, sem filha', pr: pr ? { texto: `PR #${pr.numero}`, url: pr.url } : null };
}

const ESTADOS_DO_MAPA = [['feito', 'feitos'], ['livre', 'livres'], ['bloqueado', 'bloqueados']];

/** "2 feitos, 4 livres, 15 bloqueados", no alto do Mapa. */
export function contagemDoMapa(tickets) {
  if (!tickets.length) return 'nenhum Ticket';
  return ESTADOS_DO_MAPA.map(([um, varios]) => {
    const n = tickets.filter((t) => t.estado === um).length;
    return `${n} ${n === 1 ? um : varios}`;
  }).join(', ');
}

export const lidoDoGitHub = (lidoEm, agora) => `lido do GitHub ${quandoFoi(lidoEm, agora)}`;

/** O botão do celular, que mostra só os livres até ele abrir a lista inteira. */
export const textoDoVerTodos = (n) => `Ver os ${n} Tickets, em ordem`;
