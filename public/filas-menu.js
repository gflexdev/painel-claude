// As Filas no menu de vidro (quadro "Web · Quadros"): um ponto na cor da fila, o nome e quantas Sessões há nela.
// Camada fina de DOM sobre filas.js: tocar numa fila de filtro liga ou desliga (aria-pressed); Arquivadas abre a lista.
import { FILAS, filaDepoisDoToque } from './filas.js';
import { el } from './format.js';

/**
 * @param {{ lista: HTMLElement, aoMudar: (fila: string | null) => void, aoArquivadas: () => void }} opcoes
 *   lista: o <ul> das filas; aoMudar: a fila ligada mudou; aoArquivadas: abrir a janela das arquivadas.
 * @returns {{ atual(): string | null, atualizar(contagens: Record<string, number>): void }}
 */
export function createFilas({ lista, aoMudar, aoArquivadas }) {
  let atual = null;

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
      atual = filaDepoisDoToque(atual, fila.id);
      marcar();
      return aoMudar(atual);
    });
    const item = document.createElement('li');
    item.append(botao);
    lista.append(item);
    return [fila.id, { botao, numero, fila }];
  }));

  function marcar() {
    itens.forEach(({ botao, fila }) => {
      if (fila.tipo === 'filtro') botao.setAttribute('aria-pressed', String(atual === fila.id));
    });
  }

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
