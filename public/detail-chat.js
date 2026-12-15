// A mensagem para a Sessão, no pé do Detalhe (spec-detalhe, decisão 11): cresce até 10 linhas (detail.css), Enter
// manda no teclado físico (no toque, quebra a linha e só o botão manda), o rascunho fica por Sessão neste aparelho até
// mandar, e a mensagem mandada entra na conversa (detail-conversa.js) com "na fila", "entregue" ou "não entregue".
// Sem como mandar, a caixa some e o pé diz o porquê.
import { rotaDaSessao } from './acoes.js';
import { ligarComandos } from './comandos-view.js';

const $ = (id) => document.getElementById(id);
/** O placeholder diz quando ela lê (quadro Web-Sessao). */
const PLACEHOLDER = Object.freeze({
  ready: 'Escreva. Ela lê na hora, mesmo parada.',
  busy: 'Escreva. Ela lê quando terminar o turno.',
});
/** Sem como mandar: o pé diz o porquê no lugar da caixa (Sessao-Estados, "Sem como mandar"). */
const NOTES = Object.freeze({
  ready: '',
  busy: '',
  none: 'Esta sessão ainda não está ouvindo o painel. Ela passa a ouvir no fim do próximo turno (ou ao ser aberta de novo).',
  remote: 'Sessões de outra máquina não recebem mensagens do painel.',
});
/** O servidor responde 404 quando a sessão fechou no Mac entre abrir o detalhe e mandar. */
const SESSAO_FECHOU = 404;
/** "Mensagem não chegou" (quadro Textos): a Sessão fechou, ou o Ajuste das mensagens foi desligado com ela na fila. */
export const naoChegou = (nome) => `${nome || 'A sessão'} fechou no Mac. Abra uma sessão nova ou mande para outra.`;
export const MENSAGENS_DESLIGADAS = 'As mensagens às sessões foram desligadas nos Ajustes. Ligue de novo e mande outra vez.';
/** O que o leitor de tela ouve (e a nota mostra) depois de mandar, até você escrever de novo. */
const DEPOIS_DE_MANDAR = Object.freeze({
  delivered: 'Entregue: ela leu na hora.',
  queued: 'Na fila: ela lê quando terminar o turno.',
});
/** "enviada pelo painel às 14:02, na fila": sem ponto do meio, como pede o quadro Textos. */
export const metaDaMensagem = (hora, estado) => `enviada pelo painel às ${hora}, ${estado}`;
export const PALAVRA_DO_ESTADO = Object.freeze({ delivered: 'entregue', pending: 'na fila', queued: 'na fila', dropped: 'não entregue' });

/** O rascunho de cada Sessão neste aparelho, até mandar. */
const chaveDoRascunho = (id) => `painel-claude-rascunho:${id}`;
function lerRascunho(id) {
  try { return localStorage.getItem(chaveDoRascunho(id)) ?? ''; } catch { return ''; }
}
function guardarRascunho(id, texto) {
  try {
    if (texto.trim()) localStorage.setItem(chaveDoRascunho(id), texto);
    else localStorage.removeItem(chaveDoRascunho(id));
  } catch { /* sem armazenamento: o rascunho vale até recarregar */ }
}

/**
 * @param {{ api: object, sessionId: () => string | null, onSent?: (mensagem: { text: string, status: string, at: number }) => void }} opcoes
 * @returns {{ fill: (data: object, enabled: boolean) => void, reset: () => void, focar: () => void,
 *   disponivel: () => boolean }}
 */
export function createChatBox({ api, sessionId, onSent = () => {} }) {
  const section = $('detail-chat');
  const form = $('chat-form');
  const row = form.querySelector('.chat-row');
  const input = $('chat-text');
  const button = $('chat-send');
  const note = $('chat-note');
  /** No toque (teclado da tela), Enter quebra a linha; só o botão manda. */
  const toque = window.matchMedia('(pointer: coarse)');
  let sending = false;
  let state = 'none';
  let feedback = '';
  let nome = '';
  /** A Sessão cujo rascunho está na caixa. */
  let doRascunho = null;
  /** A máquina da sessão aberta (null no Mac), para a linha "Buscando skills da …". */
  let maquina = null;

  const usavel = () => state === 'ready' || state === 'busy';
  const sync = () => {
    row.hidden = !usavel();
    // Sem caixa, o rótulo dela também sai: fica só a nota dizendo por quê (Sessao-Estados, "Sem como mandar").
    $('chat-label').hidden = !usavel();
    input.disabled = !usavel() || sending;
    button.disabled = !usavel() || sending || !input.value.trim();
    note.textContent = feedback || NOTES[state] || '';
    input.placeholder = PLACEHOLDER[state] ?? '';
  };

  /** Leva à caixa e põe o cursor nela (o botão "Mensagem" com pedido aberto, a tecla M). */
  function focar() {
    section.scrollIntoView({ block: 'nearest' });
    if (!input.disabled) input.focus();
  }

  /** `data`: item do snapshot ou detalhe. */
  function fill(data, enabled) {
    section.hidden = !enabled;
    if (!enabled) return;
    // Sessão de outra máquina vinda pelos hooks não recebe mensagem; a do motor recebe em qualquer máquina.
    state = data.machine && !data.motor ? 'remote' : data.chat ?? 'none';
    if (data.name) nome = data.name;
    maquina = data.machine ?? null;
    const id = sessionId();
    if (id && id !== doRascunho) {
      doRascunho = id;
      feedback = '';
      input.value = lerRascunho(id);
    }
    sync();
  }

  function reset() {
    input.value = '';
    doRascunho = null;
    feedback = '';
    state = 'none';
    nome = '';
    maquina = null;
    sync();
  }

  async function send() {
    const id = sessionId();
    const text = input.value.trim();
    if (!id || !text || sending) return;
    sending = true;
    feedback = 'enviando…';
    sync();
    try {
      const { status } = await api.post(rotaDaSessao(id, 'message'), { text });
      feedback = DEPOIS_DE_MANDAR[status] ?? '';
      guardarRascunho(id, '');
      if (sessionId() === id) {
        input.value = '';
        onSent({ text, status, at: Date.now() });
      }
    } catch (error) {
      feedback = error.status === SESSAO_FECHOU ? naoChegou(nome) : `Não consegui enviar: ${error.message}.`;
    }
    sending = false;
    sync();
  }

  form.addEventListener('submit', (event) => { event.preventDefault(); send(); });
  input.addEventListener('input', () => {
    feedback = '';
    if (doRascunho) guardarRascunho(doRascunho, input.value);
    sync();
  });
  // Enter manda; Shift+Enter quebra a linha. Com a lista de comandos aberta, o Enter completa (ela o marca antes).
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing && !event.defaultPrevented && !toque.matches) {
      event.preventDefault();
      send();
    }
  });

  // Em sessão remota o campo some: a lista nem é pedida.
  ligarComandos(input, {
    api,
    rota: () => (sessionId() ? `/api/comandos?sessao=${encodeURIComponent(sessionId())}` : null),
    maquina: () => maquina,
  });

  return { fill, reset, focar, disponivel: () => !section.hidden && usavel() };
}
