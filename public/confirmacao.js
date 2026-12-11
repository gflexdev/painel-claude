// Janela de confirmação do que não tem volta (quadro Textos): título com a pergunta, o porquê, "Manter" e o botão
// que repete o verbo, e entre o porquê e os botões, um `corpo` opcional (a escolha da máquina da Mesa). Usa o mesmo cartão da confirmação da Carga (carga.css). Manter, Esc ou o fundo fecham sem agir.
import { el } from './format.js';

/**
 * Abre a confirmação em `dialog` e chama `agir` só no botão do verbo. Falhou: mostra o erro e deixa tentar de novo.
 * @param {HTMLDialogElement} dialog
 * @param {{ titulo: string, texto: string, manter: string, botao: string, corpo?: Node,
 *   agir: () => Promise<void> }} opcoes
 */
export function confirmar(dialog, { titulo, texto, manter, botao, corpo = null, agir }) {
  const tituloId = `${dialog.id}-title`;
  const h = el('h2', '', titulo);
  h.id = tituloId;
  const status = el('p', 'carga-confirm-status');
  status.setAttribute('role', 'status');
  const cancel = el('button', 'carga-ghost', manter);
  cancel.type = 'button';
  cancel.addEventListener('click', () => dialog.close());
  const go = el('button', 'carga-go', botao);
  go.type = 'button';
  go.addEventListener('click', async () => {
    go.disabled = true;
    cancel.disabled = true;
    // O pedido pode levar segundos (a decisão espera chegar à sessão): o botão diz que está indo.
    go.textContent = 'Enviando…';
    go.setAttribute('aria-busy', 'true');
    status.textContent = '';
    try {
      await agir();
      dialog.close();
    } catch (error) {
      status.textContent = `Não deu: ${error.message}`;
      go.textContent = botao;
      go.removeAttribute('aria-busy');
      go.disabled = false;
      cancel.disabled = false;
    }
  });
  const row = el('div', 'carga-confirm-botoes');
  row.append(cancel, go);
  const card = el('div', 'carga-confirm-card');
  card.append(h, el('p', 'carga-confirm-texto', texto), ...(corpo ? [corpo] : []), status, row);
  dialog.setAttribute('aria-labelledby', tituloId);
  dialog.replaceChildren(card);
  dialog.showModal();
  cancel.focus();
}
