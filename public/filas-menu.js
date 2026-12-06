// As Filas no menu de vidro (quadro "Web · Quadros"): um ponto na cor da fila, o nome e quantas Sessões há nela.
// Camada fina de DOM sobre filas.js: tocar numa fila de filtro liga ou desliga (aria-pressed); Arquivadas abre a lista.
// Com uma Fila ligada, o chip do topo ("Só vigiadas ✕") diz o que a visão mostra e tocar nele tira a Fila.
import { FILAS, chipDaFila, filaDepoisDoToque } from './filas.js';
import { el } from './format.js';

/**
 * @param {{ lista: HTMLElement, chip: HTMLButtonElement, inicial?: string | null,
 *   aoMudar: (fila: string | null) => void, aoArquivadas: () => void }} opcoes
 *   lista: o <ul> das filas; chip: o botão do topo; inicial: a Fila do endereço (?fila=); aoMudar: a fila ligada
 *   mudou (por toque no menu ou no chip); aoArquivadas: abrir a janela das arquivadas.
 * @returns {{ atual(): string | null, atualizar(contagens: Record<string, number>): void }}
 */
export function createFilas({ lista, chip, inicial = null, aoMudar, aoArquivadas }) {
  let atual = inicial;

  const itens = new Map(FILAS.map((fila) => {
    const botao = el('button', 'menu-item fila');
    botao.type = 'button';
    botao.dataset.fila = fila.id;
    if (fila.tipo === 'filtro') botao.setAttribute('aria-pressed', 'false');
    else botao.setAttribute('aria-haspopup', 'dialog');
    const ponto = el('span', 'fila-ponto');
    ponto.setAttribute('aria-hidden', 'true');
    const nome = el('span', 'menu-item-nome fila-nome', fila.nome);
    const numero = el('span', 'fila-n', '0');
    botao.append(ponto, nome, numero);
    botao.addEventListener('click', () => {
      if (fila.tipo !== 'filtro') return aoArquivadas();
      return ligar(filaDepoisDoToque(atual, fila.id));
    });
    const item = document.createElement('li');
    item.append(botao);
    lista.append(item);
    return [fila.id, { botao, numero, fila }];
  }));

  const chipTexto = chip.querySelector('.topo-fila-texto');
  chip.addEventListener('click', () => {
    // O chip some com o toque: o foco vai para a Fila no menu, quando ela está à vista (no Mapa e com o detalhe
    // aberto as Filas saem do menu).
    const doMenu = itens.get(atual)?.botao;
    ligar(null);
    if (doMenu?.offsetParent) doMenu.focus();
  });

  function ligar(fila) {
    atual = fila;
    marcar();
    aoMudar(atual);
  }

  function marcar() {
    itens.forEach(({ botao, fila }) => {
      if (fila.tipo === 'filtro') botao.setAttribute('aria-pressed', String(atual === fila.id));
    });
    const doChip = chipDaFila(atual);
    chip.hidden = !doChip;
    if (!doChip) return;
    chip.dataset.fila = atual;
    chipTexto.textContent = doChip.texto;
    chip.title = 'Mostrar todas as sessões';
    chip.setAttribute('aria-label', doChip.rotulo);
  }
  marcar();

  return {
    atual: () => atual,
    atualizar(contagens) {
      itens.forEach(({ botao, numero, fila }) => {
        const n = contagens[fila.id] ?? 0;
        numero.textContent = String(n);
        botao.toggleAttribute('data-acesa', fila.acesa && n > 0);
        const ligada = atual === fila.id ? ', mostrando só ela (toque para ver todas)' : '';
        botao.title = `${fila.nome}: ${n}`;
        botao.setAttribute('aria-label', `${fila.nome}, ${n} ${n === 1 ? 'sessão' : 'sessões'}${ligada}`);
      });
    },
  };
}
