// Família no celular (#58, quadro Cel-Familia): a árvore de uma família numa folha de baixo, aberta pela Agora.
// A lista continua à vista em cima; tocar numa etapa abre o detalhe da Sessão por cima da folha, e fechar o
// detalhe volta para ela. A folha redesenha a cada snapshot e fecha sozinha se a família deixar de existir.
import { familiasDoPainel, resumoDaFamilia } from './linha-familia.js';
import { arvoreDaFamilia, etapasComSessao } from './linha-familia-view.js';
import { setupSheetDrag } from './sheet-resize.js';

const $ = (id) => document.getElementById(id);

/**
 * @param {{ onOpen: (sessaoId: string) => void }} opcoes
 * @returns {{ abrir(familiaId: string, sessoes: object[]): void, desenhar(sessoes: object[]): void }}
 */
export function createFamiliaFolha({ onOpen }) {
  const dialog = $('familia');
  const folha = setupSheetDrag({ folha: dialog, alcas: [dialog.querySelector('.sheet-grip'), dialog.querySelector('.ff-cabeca')] });
  let aberta = null;

  function desenhar(sessoes) {
    if (!aberta || !dialog.open) return;
    const familia = familiasDoPainel(sessoes).find((f) => f.id === aberta);
    if (!familia) {
      dialog.close();
      return;
    }
    const focada = document.activeElement?.closest?.('#familia [data-etapa]')?.dataset.etapa;
    const resumo = resumoDaFamilia(familia.members);
    $('familia-titulo').textContent = resumo.titulo;
    $('familia-texto').textContent = resumo.texto;
    $('familia-alerta').textContent = resumo.alerta;
    $('familia-alerta').hidden = !resumo.alerta;
    $('familia-arvore').replaceChildren(arvoreDaFamilia(etapasComSessao(familia.members).etapas, onOpen));
    if (focada) dialog.querySelector(`[data-etapa="${CSS.escape(focada)}"]`)?.focus();
  }

  function abrir(familiaId, sessoes) {
    aberta = familiaId;
    folha.abrir('familia');
    if (!dialog.open) dialog.showModal();
    desenhar(sessoes);
  }

  $('familia-fechar').addEventListener('click', () => dialog.close());
  // Tocar fora da folha (no fundo escurecido) fecha.
  dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });
  dialog.addEventListener('close', () => { aberta = null; });

  return { abrir, desenhar };
}
