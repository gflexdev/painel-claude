// Fechar janelas tocando fora delas, sem perder o que se digitou. Um modal recebe o toque no fundo (::backdrop) como
// clique no próprio <dialog>; o painel do detalhe no largo não é modal e não tem fundo: lá conta o clique na página.

/** O ponto do clique ficou fora do retângulo do diálogo? */
export const foraDoRetangulo = (rect, { clientX, clientY }) =>
  clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom;

const noFundo = (dialog, event) => event.target === dialog && foraDoRetangulo(dialog.getBoundingClientRect(), event);

/**
 * Modal: tocar no fundo fecha. O toque tem de começar e terminar no fundo (selecionar texto e soltar fora não fecha).
 * `podeFechar()` falso (texto em edição, envio em curso): nem o fundo nem o Esc fecham; o botão de fechar continua.
 * @param {HTMLDialogElement} dialog
 * @param {{ podeFechar?: () => boolean, fechar?: () => void }} [opcoes]
 */
export function fecharAoTocarFora(dialog, { podeFechar = () => true, fechar = () => dialog.close() } = {}) {
  let comecouNoFundo = false;
  dialog.addEventListener('pointerdown', (event) => { comecouNoFundo = noFundo(dialog, event); });
  dialog.addEventListener('click', (event) => {
    const fundo = comecouNoFundo && noFundo(dialog, event);
    comecouNoFundo = false;
    if (fundo && podeFechar()) fechar();
  });
  dialog.addEventListener('cancel', (event) => { if (!podeFechar()) event.preventDefault(); });
}

/** O que, clicado fora do painel, tem ação própria (abrir outra sessão, trocar de visão): não fecha o painel. */
const COM_ACAO = 'a, button, input, select, textarea, label, summary, [role="button"], [tabindex], dialog';

/**
 * Painel não modal (o detalhe no largo): clicar na página fora dele, num lugar sem ação própria, fecha.
 * @param {HTMLDialogElement} dialog
 * @param {{ podeFechar?: () => boolean, fechar?: () => void, raiz?: Document }} [opcoes]
 */
export function fecharPainelAoClicarFora(dialog, { podeFechar = () => true, fechar = () => dialog.close(), raiz = document } = {}) {
  raiz.addEventListener('click', (event) => {
    const alvo = event.target;
    // Alvo já fora da página: o clique redesenhou o que tocou (talvez dentro do painel); na dúvida, fica aberto.
    if (!dialog.open || dialog.matches(':modal') || !alvo.isConnected || dialog.contains(alvo)) return;
    if (alvo.closest?.(COM_ACAO) || !podeFechar()) return;
    fechar();
  });
}
