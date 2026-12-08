// "Mensagem para esta sessão" no pé do detalhe (Ajustes → "Mandar mensagens às sessões") e a conversa pelo
// painel: as últimas mensagens mandadas daqui, com a situação de cada uma (entregue, na fila, descartada). A caixa
// "Vigiar também" liga a vigia junto com a mensagem; some quando a sessão já é vigiada ou não dá para mandar.
import { rotaDaSessao } from './acoes.js';
import { ligarComandos } from './comandos-view.js';
import { el } from './format.js';

const $ = (id) => document.getElementById(id);
/** O placeholder diz quando ela lê (quadro Web-Detalhe); a nota embaixo só aparece quando não dá para mandar. */
const PLACEHOLDER = Object.freeze({
  ready: 'Escreva. Ela lê na hora, mesmo parada.',
  busy: 'Escreva. Ela lê quando terminar o turno.',
  none: 'Escreva uma mensagem.',
  remote: 'Escreva uma mensagem.',
});
const NOTES = Object.freeze({
  ready: '',
  busy: '',
  none: 'Esta sessão ainda não está ouvindo o painel. Ela passa a ouvir no fim do próximo turno (ou ao ser aberta de novo).',
  remote: 'Sessões de outra máquina não recebem mensagens do painel.',
});
/** Retorno de Enviar (quadro Textos): repete o verbo e diz quando ela lê. */
const SENT = Object.freeze({
  delivered: 'Enviada. Ela leu na hora.',
  queued: 'Enviada. Ela lê ao terminar o turno.',
});
/** O servidor responde 404 quando a sessão fechou no Mac entre abrir o detalhe e mandar. */
const SESSAO_FECHOU = 404;
/** "Mensagem não chegou" (quadro Textos). */
export const naoChegou = (nome) => `${nome || 'A sessão'} fechou no Mac. Abra uma sessão nova ou mande para outra.`;
/** O retorno de Enviar, com a vigia quando ela foi ligada junto. */
export const retornoDeEnviar = (status, vigiouAgora) =>
  `${SENT[status] ?? 'Enviada.'}${vigiouAgora ? ' Vigiando. Aviso quando terminar.' : ''}`;
/** "enviada pelo painel às 14:02, na fila": sem ponto do meio, como pede o quadro Textos. */
export const metaDaMensagem = (hora, estado) => `enviada pelo painel às ${hora}, ${estado}`;
const STATE_WORD = Object.freeze({ delivered: 'entregue', pending: 'na fila', dropped: 'não entregue' });

const timeOf = (at) => new Date(at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

/** @returns {{ fill: (data: object, enabled: boolean) => void, reset: () => void, focar: () => void, disponivel: () => boolean,
 *   temTexto: () => boolean }} */
export function createChatBox({ api, sessionId, onSent = () => {} }) {
  const section = $('detail-chat');
  const form = $('chat-form');
  const input = $('chat-text');
  const button = $('chat-send');
  const note = $('chat-note');
  const historyBox = $('chat-history');
  const historyList = $('chat-list');
  const watchRow = $('chat-watch-row');
  const watch = $('chat-watch');
  let sending = false;
  let state = 'none';
  let feedback = '';
  let vigiada = false;
  let nome = '';
  /** A máquina da sessão aberta (null no Mac), para a linha "Buscando skills da …". */
  let maquina = null;

  const sync = () => {
    const usable = state === 'ready' || state === 'busy';
    input.disabled = !usable || sending;
    // "Vigiar também" só faz sentido quando dá para mandar e ela ainda não é vigiada.
    watchRow.hidden = vigiada || !usable;
    watch.disabled = !usable || sending;
    button.disabled = !usable || sending || !input.value.trim();
    note.textContent = feedback || NOTES[state];
    input.placeholder = PLACEHOLDER[state];
  };

  function fillHistory(history) {
    historyBox.hidden = !history?.length;
    historyList.replaceChildren(...(history ?? []).map((message) => {
      const item = el('li', 'chat-item');
      item.dataset.state = message.status;
      item.append(
        el('p', 'chat-bubble', message.text),
        el('span', 'chat-meta', metaDaMensagem(timeOf(message.at), STATE_WORD[message.status] ?? message.status)),
      );
      return item;
    }));
  }

  /** Leva à caixa e põe o cursor nela (botão "Mensagem" da folha do pedido). */
  function focar() {
    section.scrollIntoView({ block: 'nearest' });
    if (!input.disabled) input.focus();
  }

  /** `data`: item do snapshot (sem histórico) ou detalhe (com `chatHistory`). */
  function fill(data, enabled) {
    section.hidden = !enabled;
    if (!enabled) {
      historyBox.hidden = true;
      return;
    }
    // Sessão de outra máquina vinda pelos hooks não recebe mensagem; a do motor recebe em qualquer máquina.
    state = data.machine && !data.motor ? 'remote' : data.chat ?? 'none';
    // `watched` só vem quando verdadeiro.
    vigiada = data.watched === true;
    if (data.name) nome = data.name;
    maquina = data.machine ?? null;
    if (Array.isArray(data.chatHistory)) fillHistory(data.chatHistory);
    sync();
  }

  function reset() {
    input.value = '';
    watch.checked = false;
    feedback = '';
    state = 'none';
    vigiada = false;
    nome = '';
    maquina = null;
    fillHistory([]);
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
      const vigiar = watch.checked;
      const { status, watched } = await api.post(rotaDaSessao(id, 'message'), { text, ...(vigiar && { vigiar }) });
      if (sessionId() === id) {
        input.value = '';
        watch.checked = false;
        feedback = retornoDeEnviar(status, vigiar && watched);
        onSent();
      }
    } catch (error) {
      feedback = error.status === SESSAO_FECHOU ? naoChegou(nome) : `Não consegui enviar: ${error.message}.`;
    }
    sending = false;
    sync();
  }

  form.addEventListener('submit', (event) => { event.preventDefault(); send(); });
  input.addEventListener('input', () => { feedback = ''; sync(); });
  // Enter manda; Shift+Enter quebra a linha. Com a lista de comandos aberta, o Enter completa (ela o marca antes).
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing && !event.defaultPrevented) {
      event.preventDefault();
      send();
    }
  });

  // Em sessão remota o campo fica desabilitado e não recebe foco: a lista nem é pedida.
  ligarComandos(input, {
    api,
    rota: () => (sessionId() ? `/api/comandos?sessao=${encodeURIComponent(sessionId())}` : null),
    maquina: () => maquina,
  });

  return { fill, reset, focar, disponivel: () => !section.hidden, temTexto: () => sending || input.value.trim() !== '' };
}
