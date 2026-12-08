// A lista de skills e comandos acima de um campo de texto (spec do PR 5, 4.5; quadros Main, NovaDemanda e Celular do
// layout). Combobox com listbox (aria-activedescendant): o foco fica sempre no campo. comandos.js decide o token, o
// filtro e a troca; aqui só o DOM, o teclado e a busca (GET /api/comandos, a cada foco e a cada `atualizar()`).
import { comTrecho } from './comando-janela.js';
import { moverNaLista } from './comando.js';
import { buscandoDe, completar, contagem, filtrar, NOTA_DE_FORA, tokenNoCursor } from './comandos.js';
import { el } from './format.js';

let serie = 0;
/** As teclas que só mexem o cursor: a lista se refaz pelo token novo. */
const DO_CURSOR = new Set(['ArrowLeft', 'ArrowRight', 'Home', 'End']);

/**
 * Liga a lista a um campo. O pai do campo é a âncora: a lista abre acima dele (classe comandos-ancora no CSS).
 * @param {HTMLTextAreaElement} campo
 * @param {{ api: object, rota: () => string | null, maquina: () => string | null }} opcoes rota(): o GET deste campo
 *   agora (null: sem lista); maquina(): o id da máquina, para a linha "Buscando…" (null é o Mac)
 * @returns {{ atualizar: () => Promise<void> }} atualizar(): pede a lista de novo (troca de pasta ou de máquina)
 */
export function ligarComandos(campo, { api, rota, maquina }) {
  serie += 1;
  const idLista = `comandos-${serie}`;
  const caixa = el('div', 'comandos');
  const aviso = el('p', 'comandos-aviso');
  const lista = el('ul', 'comandos-lista');
  const rodape = el('div', 'comandos-rodape');
  const conta = el('span', 'comandos-conta');
  const nota = el('span', 'comandos-nota');
  lista.id = idLista;
  lista.setAttribute('role', 'listbox');
  lista.setAttribute('aria-label', 'Skills e comandos');
  conta.setAttribute('role', 'status');
  rodape.append(conta, nota);
  caixa.append(aviso, lista, rodape);
  caixa.hidden = true;
  campo.parentElement.classList.add('comandos-ancora');
  campo.parentElement.append(caixa);
  campo.setAttribute('role', 'combobox');
  campo.setAttribute('aria-autocomplete', 'list');
  campo.setAttribute('aria-controls', idLista);
  campo.setAttribute('aria-expanded', 'false');

  /** A última lista que chegou ({ chave, itens, chamaOClaude }) e a chave da busca em andamento. */
  let resposta = null;
  let pedida = null;
  let achados = [];
  let indice = -1;
  /** Depois de completar: o nome e a dica, até o dono digitar. Esc fecha a lista até a próxima tecla. */
  let dica = null;
  let fechadaPeloEsc = false;

  function mostrar(modo) {
    caixa.hidden = !modo;
    caixa.dataset.modo = modo ?? '';
    aviso.hidden = modo === 'lista';
    lista.hidden = modo !== 'lista';
    rodape.hidden = modo !== 'lista';
    campo.setAttribute('aria-expanded', String(modo === 'lista'));
    if (modo !== 'lista') campo.removeAttribute('aria-activedescendant');
  }

  /** A lista abre acima do campo: não passa do topo da tela nem da janela (<dialog>) em que ele está; o resto rola. */
  function caber() {
    lista.style.maxHeight = '';
    const teto = Math.max(campo.closest('dialog')?.getBoundingClientRect().top ?? 0, 0);
    const sobra = caixa.getBoundingClientRect().top - teto - 8;
    if (sobra < 0) lista.style.maxHeight = `${Math.max(96, lista.offsetHeight + sobra)}px`;
  }

  function linha(item, i) {
    const li = el('li', 'comandos-item');
    li.id = `${idLista}-${i}`;
    li.dataset.indice = String(i);
    li.setAttribute('role', 'option');
    // O trecho vem no nome sem a barra: no "/nome" ele anda uma letra.
    const nome = comTrecho(`/${item.nome}`, item.trecho && [item.trecho[0] + 1, item.trecho[1] + 1]);
    nome.classList.add('comandos-nome');
    // O selo diz só o tipo: o nome do plugin é longo e já abre a descrição; inteiro, ele fica no title.
    const tipo = item.origem.split(' ')[0];
    const selo = el('span', 'comandos-selo', tipo);
    selo.dataset.origem = tipo;
    selo.title = item.origem;
    const topo = el('span', 'comandos-topo');
    topo.append(nome, selo);
    if (item.dica) topo.append(el('span', 'comandos-dica', item.dica));
    li.append(topo);
    if (item.descricao) li.append(el('span', 'comandos-descricao', item.descricao));
    return li;
  }

  function marcar(i) {
    indice = i;
    lista.querySelectorAll('.comandos-item').forEach((li) => li.setAttribute('aria-selected', String(Number(li.dataset.indice) === i)));
    const marcado = lista.querySelector('[aria-selected="true"]');
    if (!marcado) return;
    campo.setAttribute('aria-activedescendant', marcado.id);
    marcado.scrollIntoView({ block: 'nearest' });
  }

  function pintar() {
    if (dica) {
      aviso.replaceChildren(el('span', 'comandos-nome', `/${dica.nome}`), ' ', el('span', 'comandos-dica', dica.dica));
      mostrar('dica');
      return;
    }
    const token = document.activeElement === campo && !fechadaPeloEsc ? tokenNoCursor(campo.value, campo.selectionStart) : null;
    if (token && !resposta && pedida) {
      aviso.textContent = buscandoDe(maquina());
      mostrar('buscando');
      return;
    }
    achados = token && resposta ? filtrar(resposta.itens, token.busca) : [];
    if (!achados.length) {
      mostrar(null);
      return;
    }
    lista.replaceChildren(...achados.map(linha));
    conta.textContent = contagem(achados.length);
    nota.textContent = resposta.chamaOClaude ? NOTA_DE_FORA : '';
    mostrar('lista');
    caber();
    marcar(0);
  }

  async function buscar() {
    const chave = rota();
    if (!chave) {
      resposta = null;
      pintar();
      return;
    }
    if (pedida === chave) return;
    if (resposta?.chave !== chave) resposta = null;
    pedida = chave;
    pintar();
    try {
      const { itens, chamaOClaude } = await api.get(chave);
      // Pasta, máquina ou sessão trocou no meio: a resposta velha não vale.
      if (chave === rota()) resposta = { chave, itens, chamaOClaude: chamaOClaude === true };
    } catch {
      // Falha (CLI velho, ssh fora, tempo esgotado): sem lista e sem aviso; o motivo fica no log do servidor e o
      // próximo foco tenta de novo. O campo segue como antes, e um comando digitado à mão vai igual.
    } finally {
      if (pedida === chave) pedida = null;
      pintar();
    }
  }

  function escolher(i) {
    const token = tokenNoCursor(campo.value, campo.selectionStart);
    const item = achados[i];
    if (!token || !item) return;
    const { texto, cursor } = completar(campo.value, token, item);
    campo.value = texto;
    campo.setSelectionRange(cursor, cursor);
    // O input avisa quem ouve o campo (o botão Enviar); depois dele, a dica fica até a próxima tecla.
    campo.dispatchEvent(new Event('input', { bubbles: true }));
    dica = item.dica ? { nome: item.nome, dica: item.dica } : null;
    pintar();
  }

  // Na captura: o keydown de envio do campo (detail-chat.js) vem depois e vê o defaultPrevented.
  campo.addEventListener('keydown', (event) => {
    if (event.isComposing || caixa.hidden) return;
    if (event.key === 'Escape') {
      // Fecha só a lista: o preventDefault segura o Esc do modal e do painel.
      event.preventDefault();
      dica = null;
      fechadaPeloEsc = true;
      mostrar(null);
      return;
    }
    if (caixa.dataset.modo !== 'lista') return;
    const passo = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (passo) {
      event.preventDefault();
      marcar(moverNaLista(indice, achados.length, passo));
    } else if ((event.key === 'Enter' || event.key === 'Tab') && !event.shiftKey) {
      event.preventDefault();
      escolher(indice);
    }
  }, { capture: true });
  campo.addEventListener('keyup', (event) => { if (DO_CURSOR.has(event.key)) pintar(); });
  campo.addEventListener('input', () => {
    dica = null;
    fechadaPeloEsc = false;
    pintar();
  });
  campo.addEventListener('click', pintar);
  campo.addEventListener('focus', buscar);
  campo.addEventListener('blur', () => {
    dica = null;
    fechadaPeloEsc = false;
    mostrar(null);
  });
  // O ponteiro escolhe sem tirar o foco do campo; rolar a lista não escolhe (o click só vem do toque parado).
  lista.addEventListener('mousedown', (event) => event.preventDefault());
  lista.addEventListener('pointermove', (event) => {
    const li = event.target.closest('.comandos-item');
    if (li && Number(li.dataset.indice) !== indice) marcar(Number(li.dataset.indice));
  });
  lista.addEventListener('click', (event) => {
    const li = event.target.closest('.comandos-item');
    if (li) escolher(Number(li.dataset.indice));
  });

  return { atualizar: buscar };
}
