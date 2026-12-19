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

/** A linha coral da pergunta de uma filha no Espera você: "#237 · Regras do painel, na macbook, pergunta". */
export function cabecaDaPerguntaDaFilha({ nome, ticket, maquina }, nomeLocal) {
  const numero = ticket?.split('#')[1];
  return `${numero ? `#${numero} · ` : ''}${nome}, ${maquina === 'mac' ? 'no' : 'na'} ${maquinaDaSessao(maquina, nomeLocal)}, pergunta`;
}
