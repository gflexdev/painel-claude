// Menos movimento: o "reduzir movimento" do sistema ou as Animações desligadas neste aparelho (Ajustes, Este aparelho:
// preferencias-aparelho.js põe html[data-quieto]). Todo loop, vídeo e deslize pergunta aqui.
const CONSULTA = '(prefers-reduced-motion: reduce)';

export const movimentoReduzido = (win = window) =>
  Boolean(win.matchMedia?.(CONSULTA).matches) || win.document.documentElement.hasAttribute('data-quieto');
