// Lista compacta (DOM, quadro Web-Detalhe): a coluna de Sessões ao lado do detalhe aberto em Quadros e Agora.
// As linhas vêm de lista-compacta.js; o Clawd e a cor, do módulo de aparência. Tocar numa linha troca a Sessão do
// detalhe sem fechá-lo. ↑ e ↓ andam entre as linhas (Home e End vão às pontas).
import { aparenciaDe } from './aparencia.js';
import { astroDe, pintarAstro } from './clawd-estrelas.js';
import { el, pintarSituacao } from './format.js';
import { listaCompacta } from './lista-compacta.js';

/** Deixa `pai` com exatamente estes filhos, nesta ordem, mexendo só no que está fora do lugar (o foco não se perde). */
function colocar(pai, nos) {
  nos.forEach((no, i) => {
    if (pai.children[i] !== no) pai.insertBefore(no, pai.children[i] ?? null);
  });
  while (pai.children.length > nos.length) pai.lastElementChild.remove();
}

function criarLinha(id, aoAbrir) {
  const item = el('li', 'compacta-item');
  const botao = el('button', 'compacta-linha');
  botao.type = 'button';
  const astro = el('span', 'compacta-astro');
  const nome = el('span', 'compacta-nome');
  const acao = el('span', 'compacta-acao');
  botao.append(astro, nome, acao);
  item.append(botao);
  botao.addEventListener('click', () => aoAbrir(id));
  return { item, botao, astro, nome, acao, desenho: null };
}

/** A linha para onde a tecla leva o foco, ou null quando a tecla não anda na lista. */
function vizinha(botoes, atual, tecla) {
  const aqui = botoes.indexOf(atual);
  const destino = { ArrowDown: aqui + 1, ArrowUp: aqui - 1, Home: 0, End: botoes.length - 1 }[tecla];
  return destino === undefined ? null : botoes[Math.max(0, Math.min(destino, botoes.length - 1))];
}

/**
 * @param {{ raiz: HTMLElement, aoAbrir: (id: string) => void }} opcoes
 * @returns {{ desenhar(sessoes: object[], aberta: string | null): void, marcar(id: string | null): void }}
 */
export function createListaCompacta({ raiz, aoAbrir }) {
  const lista = el('ul', 'compacta-lista');
  raiz.replaceChildren(lista);
  const linhas = new Map();
  let ordem = null;

  function pintar(linha, sessao, dados) {
    const aparencia = aparenciaDe(sessao);
    if (linha.desenho) pintarAstro(linha.desenho, aparencia);
    else {
      linha.desenho = astroDe(aparencia);
      linha.astro.replaceChildren(linha.desenho);
    }
    const { botao } = linha;
    botao.dataset.situacao = dados.situacao;
    pintarSituacao(botao, aparencia);
    botao.style.setProperty('--nivel', String(Math.min(dados.nivel, 3)));
    botao.toggleAttribute('data-filha', dados.nivel > 0);
    if (dados.aberta) botao.setAttribute('aria-current', 'true');
    else botao.removeAttribute('aria-current');
    linha.nome.textContent = dados.nome;
    linha.nome.title = dados.nome;
    linha.acao.textContent = dados.acao;
    const filha = dados.nivel > 0 ? ', sessão filha' : '';
    botao.setAttribute('aria-label', `${dados.nome}: ${aparencia.nome}, ${dados.acao}${filha}`);
  }

  function marcar(id) {
    linhas.forEach((linha, linhaId) => {
      if (linhaId === id) linha.botao.setAttribute('aria-current', 'true');
      else linha.botao.removeAttribute('aria-current');
    });
  }

  lista.addEventListener('keydown', (event) => {
    const botoes = [...linhas.values()].map((l) => l.botao).filter((b) => b.isConnected);
    const destino = vizinha(botoes, document.activeElement, event.key);
    if (!destino) return;
    event.preventDefault();
    destino.focus();
  });

  return {
    desenhar(sessoes, aberta) {
      const porId = new Map(sessoes.map((s) => [s.id, s]));
      const resultado = listaCompacta(sessoes, { aberta, anterior: ordem });
      ordem = resultado.ordem;
      const vistas = new Set();
      colocar(lista, resultado.linhas.map((dados) => {
        vistas.add(dados.id);
        const linha = linhas.get(dados.id) ?? criarLinha(dados.id, aoAbrir);
        linhas.set(dados.id, linha);
        pintar(linha, porId.get(dados.id), dados);
        return linha.item;
      }));
      [...linhas.keys()].filter((id) => !vistas.has(id)).forEach((id) => linhas.delete(id));
    },
    /** Marca a linha da Sessão aberta no detalhe. */
    marcar,
  };
}
