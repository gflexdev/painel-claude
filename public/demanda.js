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

/** A linha coral da pergunta de uma filha no Espera você: "#237 · Regras do painel, na macbook, pergunta". */
export function cabecaDaPerguntaDaFilha({ nome, ticket, maquina }, nomeLocal) {
  const numero = ticket?.split('#')[1];
  return `${numero ? `#${numero} · ` : ''}${nome}, ${maquina === 'mac' ? 'no' : 'na'} ${maquinaDaSessao(maquina, nomeLocal)}, pergunta`;
}

/** O Abrir sessão filha (#245) aparece na Demanda aberta que tem a principal aberta: a filha é dela. */
export const podePedirFilha = ({ demanda, sessoes }) => !demanda.concluidaEm && sessoes.some((s) => s.papel === 'principal' && s.status !== 'ended');

/** As opções do Repositório da filha: a Pasta do projeto (".") pelo nome dele e os repositórios de dentro. */
export const opcoesDoRepositorio = (projeto, repositorios) => [{ valor: '.', texto: projeto }, ...repositorios.map((r) => ({ valor: r, texto: r }))];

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

// ---------- Branches sem PR mergeado (#247): a pergunta que a conclusão deixa, uma por branch ----------

/** "2 branches no GitHub sem PR mergeado": o título do cartão. */
export const cabecaDasBranches = (n) => `${n} ${n === 1 ? 'branch' : 'branches'} no GitHub sem PR mergeado`;

/** "Ao concluir, esperando há 5 min": desde quando a pergunta espera o dono. */
export function desdeAConclusao(concluidaEm, agora) {
  const quando = quandoFoi(concluidaEm, agora);
  return `Ao concluir, esperando ${quando === 'agora' ? 'desde agora' : quando}`;
}

const POR_QUE_FICOU = Object.freeze({
  OPEN: (pr) => `PR #${pr.numero} aberto`,
  CLOSED: (pr) => `PR #${pr.numero} fechado sem merge`,
  MERGED: (pr) => `commits depois do merge do PR #${pr.numero}`,
});

/** "principal, mac-m4, 4 commits à frente de main, o último há 2 dias, sem PR": quem a criou e por que não saiu. */
export function linhaDaBranch({ papel, maquina, base, pr, aFrente, ultimoEm }, { nomeLocal, agora }) {
  const partes = [papel, maquinaDaSessao(maquina, nomeLocal)];
  if (pr) return [...partes, POR_QUE_FICOU[pr.estado](pr)].join(', ');
  if (aFrente === 0) partes.push(`nada à frente de ${base}`);
  else if (aFrente) partes.push(`${aFrente} ${aFrente === 1 ? 'commit' : 'commits'} à frente de ${base}`, ultimoEm != null && `o último ${quandoFoi(ultimoEm, agora)}`);
  return [...partes, 'sem PR'].filter(Boolean).join(', ');
}

/** A confirmação do Apagar do GitHub (docs/interface.md, Demanda: "Branches sem PR mergeado" e "O que o #247 construiu"). */
export const confirmacaoDeApagar = (branch) => ({
  titulo: `Apagar a branch ${branch} do GitHub?`,
  texto: 'O painel não a traz de volta. O que só está nela sai do GitHub junto.',
  // Cancelar, não Manter: o Manter do cartão grava a escolha; este só fecha a janela.
  manter: 'Cancelar',
  botao: 'Apagar a branch',
});

// ---------- Mapa da demanda (#250): os Tickets da Spec, lidos do GitHub (GET /api/demandas/<id>/mapa) ----------

/** "#1", "#1 e #2", "#1, #2 e #3". */
const comE = (itens) => (itens.length > 1 ? `${itens.slice(0, -1).join(', ')} e ${itens.at(-1)}` : itens[0] ?? '');

/**
 * A linha embaixo do título do Ticket: o estado em texto, sem cor ("feito", "bloqueado por #233 e #237"), o responsável
 * do GitHub e, à parte, o PR (um link). O Ticket com filha mostra a linha dela no lugar (linhaDaFilhaDoTicket).
 * @returns {{ texto: string, pr: { texto: string, url: string } | null }}
 */
export function linhaDoTicket({ estado, bloqueadoPor, responsaveis, pr }) {
  const quem = responsaveis.length ? `${responsaveis.length > 1 ? 'responsáveis' : 'responsável'}: ${comE(responsaveis)}` : null;
  // O estado sempre em texto: o ícone é só desenho (docs/interface.md, "em ícone e texto").
  const estadoEmTexto = estado === 'bloqueado' ? `bloqueado por ${comE(bloqueadoPor)}` : estado;
  const partes = estado === 'feito' ? ['feito'] : [estadoEmTexto, quem ?? (estado === 'livre' && 'sem filha')].filter(Boolean);
  return { texto: partes.join(', '), pr: pr ? { texto: `PR #${pr.numero}`, url: pr.url } : null };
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

// ---------- A filha de cada Ticket (#251): as Sessões da página com o Ticket gravado ----------

/** A filha mais nova do Ticket (o `ticket` dela é o `ref`, `dono/repo#N`) entre as Sessões da página; null sem filha. */
export const filhaDoTicket = ({ ref }, sessoes) => sessoes.filter((s) => s.papel === 'filha' && s.ticket?.toLowerCase() === ref.toLowerCase()).at(-1) ?? null;

/** O Abrir filha: só no Ticket livre sem filha viva (a encerrada não segura o Ticket). */
export const podeAbrirFilha = (ticket, filha) => ticket.estado === 'livre' && (!filha || filha.status === 'ended');

/** "filha na vps-dev, terminou": a Máquina da filha e a Situação dela (o nome da Situação, src aparencia.js). */
export const linhaDaFilhaDoTicket = ({ maquina }, situacao, nomeLocal) => `filha ${maquina === 'mac' ? 'no' : 'na'} ${maquinaDaSessao(maquina, nomeLocal)}, ${situacao}`;

/** O título da janela e da filha: "#241 · Worktree próprio". */
export const tituloDaFilhaDoTicket = ({ rotulo, titulo }) => `${rotulo} · ${titulo}`;

/** O pedido já escrito na janela, com o link da issue (o servidor não o muda). */
export const pedidoDaFilhaDoTicket = ({ ref, url }) => `Implemente a issue ${ref} (${url}) e feche-a pelo PR.`;
