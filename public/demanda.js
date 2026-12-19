// A página da Demanda (#242, quadros Web-Demanda e Cel-Demanda): o endereço #/demanda/<id> e os textos dela. Puro,
// sem DOM; o demanda-view.js desenha.
import { maiuscula } from './format.js';
import { nomeDoModo } from './modos.js';
import { caminhoCurto } from './nova-demanda.js';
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

const NOTA_DA_LIMPEZA = Object.freeze({
  limpa: () => 'limpa: worktree e branch removidos',
  ficou: (motivo) => `worktree ficou: ${motivo}`,
  pendente: () => 'limpeza pendente',
  limpando: () => 'limpando o worktree',
});

/**
 * A branch do worktree e, embaixo, de onde ela saiu ou, na encerrada, o resultado da limpeza (#246; `motivo`: o da
 * Sobra, quando o worktree ficou). A sessão sem worktree lê no clone.
 */
export function branchDaSessao({ branch, base, limpeza }, motivo) {
  if (!branch) return { branch: null, nota: 'no clone, sem branch' };
  return { branch, nota: limpeza ? NOTA_DA_LIMPEZA[limpeza](motivo) : `de ${base}` };
}

/** O que o dono faz com o worktree que ficou, pelo motivo que o script de limpeza deu (src/worktree.js). */
const PASSO_DO_QUE_FICOU = Object.freeze({
  'mudança sem commit': (m) => `Faça o commit e suba, ou descarte na ${m}; a Sobra some na próxima leitura.`,
  'commit sem push': (m) => `Suba a branch na ${m}; a Sobra some na próxima leitura.`,
});

/**
 * Uma Sobra (GLOSSARY) na página da Demanda ou, com `naCarga`, na Máquina aberta da Carga: a Máquina, o caminho
 * curto, o motivo e o próximo passo. Nunca um botão: o painel não apaga trabalho que não subiu.
 */
export function textoDaSobra({ maquina, worktree, limpeza, motivo, em }, { nomeLocal, agora, naCarga = false }) {
  const nome = maquinaDaSessao(maquina, nomeLocal);
  const texto = { maquina: nome, caminho: caminhoCurto(worktree) };
  if (limpeza === 'pendente') {
    return naCarga
      ? { ...texto, motivo: `Limpeza pendente ${quandoFoi(em, agora)}`, passo: `Limpa na primeira leitura boa da ${nome}.` }
      : { ...texto, motivo: `Limpeza pendente: a ${nome} não respondeu ${quandoFoi(em, agora)}`, passo: `Limpa sozinha quando a ${nome} voltar. Aparece também na Carga dela.` };
  }
  if (limpeza === 'ficou') {
    const passo = PASSO_DO_QUE_FICOU[motivo]?.(nome) ?? `Resolva na ${nome}; o painel tenta de novo quando lê a Carga dela.`;
    return { ...texto, motivo: maiuscula(motivo ?? 'ficou'), passo };
  }
  return { ...texto, motivo: 'Limpando agora', passo: 'A Sobra some quando a limpeza acabar.' };
}
