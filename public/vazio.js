// O palco quando não há sessão para mostrar: a abertura enquanto o painel carrega, o vazio sem nenhuma sessão e o
// Clawd cinza dormindo sem conexão com o Mac. Puro (sem DOM): vazio-view.js desenha o que daqui sai.
import { ARQUIVOS } from './aparencia.js';

/**
 * O loop de cada estado do palco, pela Situação (os arquivos vêm da tabela de aparência, com os caminhos literais).
 * Vazio: tudo parado. Abertura: o Clawd rodando enquanto o painel carrega. Sem conexão: o Clawd cinza dormindo,
 * para não se confundir com o vazio (é a conexão, não as sessões).
 */
const SITUACAO_DO_PALCO = Object.freeze({ vazio: 'parada', abertura: 'rodando', 'sem-conexao': 'encerrada' });

/**
 * O loop (ou, com movimento reduzido, só a arte parada) do estado do palco; null quando as visões ocupam o palco.
 * @param {'abertura' | 'vazio' | 'sem-conexao' | null} estado
 */
export function midiaDoPalco(estado, { movimentoReduzido }) {
  const situacao = SITUACAO_DO_PALCO[estado];
  if (!situacao) return null;
  const { loop, arte } = ARQUIVOS[situacao];
  return { situacao, video: movimentoReduzido ? null : loop, imagem: arte };
}

const SEGUNDO = 1000;
const MINUTO = 60 * SEGUNDO;
const HORA = 60 * MINUTO;

/** 5000 → "5 s", 125000 → "2 min", 3 h → "3 h" (como nos Textos do canvas: "Tento de novo em 8 s"). */
function duracao(ms) {
  if (ms < MINUTO) return `${Math.max(1, Math.round(ms / SEGUNDO))} s`;
  if (ms < HORA) return `${Math.floor(ms / MINUTO)} min`;
  return `${Math.floor(ms / HORA)} h`;
}

const CONFERIR = 'Confira se ele está acordado e na rede.';

function textoSemConexao({ agora, jaConectou, semConexaoDesde, proximaTentativaEm }) {
  const desde = jaConectou
    ? `O painel não fala com o Mac há ${duracao(agora - semConexaoDesde)}.`
    : 'O painel ainda não falou com o Mac.';
  const espera = proximaTentativaEm === null ? 0 : proximaTentativaEm - agora;
  const tentativa = espera > 0 ? `Tento de novo em ${Math.ceil(espera / SEGUNDO)} s.` : 'Tentando de novo agora.';
  return { titulo: 'Mac sem resposta', texto: `${desde} ${CONFERIR} ${tentativa}`, acao: null };
}

/**
 * Título, texto e ação do palco (Textos do canvas: o que é o lugar, por que está vazio e como começar).
 * @param {'abertura' | 'vazio' | 'sem-conexao'} estado
 * @param {{ podeAbrir?: boolean, agora?: number, jaConectou?: boolean, semConexaoDesde?: number | null,
 *   proximaTentativaEm?: number | null }} contexto podeAbrir = o Mac deixa abrir sessão por aqui (Nova demanda)
 */
export function textoDoPalco(estado, contexto) {
  if (estado === 'sem-conexao') return textoSemConexao(contexto);
  if (estado === 'abertura') return { titulo: 'Conectando ao Mac', texto: 'As sessões aparecem aqui em seguida.', acao: null };
  return contexto.podeAbrir
    ? { titulo: 'Nenhuma sessão aberta.', texto: 'Abra o Claude Code no Mac ou comece uma por aqui.', acao: 'Nova demanda' }
    : { titulo: 'Nenhuma sessão aberta.', texto: 'Abra o Claude Code no Mac e ela aparece aqui.', acao: null };
}

/** A conexão cai e o painel tenta de novo em 1 s: só depois desta folga o palco troca as sessões pelo sem conexão. */
export const FOLGA_SEM_CONEXAO_MS = 4000;

/**
 * O que ocupa o palco agora.
 * @param {{ pedindoToken: boolean, accessLogin: boolean, jaConectou: boolean, semConexaoDesde: number | null,
 *   agora: number, sessoes: number }} estado sessoes = quantas a visão mostraria
 * @returns {'abertura' | 'vazio' | 'sem-conexao' | null} null = as visões (ou o formulário/faixa que já falam)
 */
export function estadoDoPalco({ pedindoToken, accessLogin, jaConectou, semConexaoDesde, agora, sessoes }) {
  if (pedindoToken || accessLogin) return null;
  if (semConexaoDesde !== null && agora - semConexaoDesde >= FOLGA_SEM_CONEXAO_MS) return 'sem-conexao';
  if (!jaConectou) return 'abertura';
  return sessoes > 0 ? null : 'vazio';
}
