// Visão Agora (DOM): a lista por urgência, um grupo por Situação, uma linha por Sessão (quadro "Celular, lista";
// no largo, no jeito dos cartões de "Web · Quadros"). A ordem e os grupos vêm de agora.js; o texto da linha, de
// linha-sessao.js; a cor, o anel e a pose, do módulo de aparência.
import { aparenciaDe, SITUACOES } from './aparencia.js';
import { gruposDaAgora, ordemDaAgora, palavraDaLinha } from './agora.js';
import { astroDe, pintarAstro } from './clawd-estrelas.js';
import { el, pintarSituacao } from './format.js';
import { fraseDaLinha, metaDaLinha, tempoCurto } from './linha-sessao.js';
import { resumoDaFamilia } from './linha-familia.js';

/** Deixa `pai` com exatamente estes filhos, nesta ordem, mexendo só no que está fora do lugar (o foco não se perde). */
function colocar(pai, nos) {
  nos.forEach((no, i) => {
    if (pai.children[i] !== no) pai.insertBefore(no, pai.children[i] ?? null);
  });
  while (pai.children.length > nos.length) pai.lastElementChild.remove();
}

/** A linha de uma Sessão, ainda vazia: o astro, o nome e a meta (onde, modelo, contexto), o que faz, e a palavra com o tempo. */
function criarLinha(id, aoAbrir) {
  const botao = el('button', 'agora-linha');
  botao.type = 'button';
  const astro = el('span', 'agora-astro');
  const texto = el('span', 'agora-texto');
  const nome = el('strong', 'agora-nome');
  const meta = el('span', 'agora-meta');
  const fazendo = el('span', 'agora-fazendo');
  texto.append(nome, meta);
  const lado = el('span', 'agora-lado');
  const palavra = el('span', 'agora-palavra');
  const tempo = el('span', 'agora-tempo');
  lado.append(palavra, tempo);
  botao.append(astro, texto, fazendo, lado);
  botao.addEventListener('click', () => aoAbrir(id));
  return { botao, astro, nome, meta, fazendo, palavra, tempo, sessao: null, desenho: null };
}

/** O grupo de uma Situação: o título na cor dela e a lista. */
function novoGrupo(situacao, titulo) {
  const secao = el('section', 'agora-grupo');
  secao.dataset.situacao = situacao;
  pintarSituacao(secao, SITUACOES[situacao]);
  const h2 = el('h2', 'agora-titulo', titulo);
  h2.id = `agora-${situacao}`;
  secao.setAttribute('aria-labelledby', h2.id);
  const lista = el('div', 'agora-itens');
  secao.append(h2, lista);
  return { secao, lista };
}

/**
 * @param {{ raiz: HTMLElement, serverNow: () => number, aoAbrir: (id: string) => void,
 *   aoAbrirFamilia?: (familiaId: string) => void }} opcoes aoAbrirFamilia: o "Ver a família" de cada bloco (#58;
 *   só aparece no celular, onde abre a folha da família).
 * @returns {{ desenhar(sessoes: object[]): void, marcar(id: string | null): void, atualizarTempos(): void }}
 */
export function createAgora({ raiz, serverNow, aoAbrir, aoAbrirFamilia = () => {} }) {
  const linhas = new Map();
  const grupos = new Map();
  const familias = new Map();
  const cabecas = new Map();
  let ordem = null;
  let aberta = null;

  function pintarLinha(linha, sessao, nivel) {
    const aparencia = aparenciaDe(sessao);
    if (linha.desenho) pintarAstro(linha.desenho, aparencia);
    else {
      linha.desenho = astroDe(aparencia);
      linha.astro.replaceChildren(linha.desenho);
    }
    linha.sessao = sessao;
    const { botao } = linha;
    botao.dataset.situacao = aparencia.situacao;
    pintarSituacao(botao, aparencia);
    botao.toggleAttribute('data-filha', nivel > 0);
    botao.style.setProperty('--nivel', String(Math.min(nivel, 3)));
    botao.toggleAttribute('data-selected', sessao.id === aberta);
    linha.nome.textContent = sessao.name;
    linha.nome.title = sessao.name;
    linha.meta.textContent = metaDaLinha(sessao);
    linha.fazendo.textContent = fraseDaLinha(sessao, serverNow());
    linha.palavra.textContent = palavraDaLinha(sessao);
    botao.toggleAttribute('data-stale', sessao.stale === true);
    linha.tempo.textContent = tempoCurto(sessao.since, serverNow());
    const marcas = `${nivel > 0 ? ', sessão filha' : ''}${sessao.watched ? ', vigiada' : ''}${sessao.scheduled ? ', tarefa agendada' : ''}`;
    botao.setAttribute('aria-label', `${sessao.name}: ${aparencia.nome}, ${linha.palavra.textContent}. ${linha.fazendo.textContent}${marcas}`);
  }

  function linhaDe(sessao, nivel, vistas) {
    vistas.add(sessao.id);
    const linha = linhas.get(sessao.id) ?? criarLinha(sessao.id, aoAbrir);
    linhas.set(sessao.id, linha);
    pintarLinha(linha, sessao, nivel);
    return linha.botao;
  }

  function grupoDe(situacao, titulo) {
    if (!grupos.has(situacao)) grupos.set(situacao, novoGrupo(situacao, titulo));
    return grupos.get(situacao);
  }

  /** "Família com 2 filhas e 1 subagente ›": abre a árvore da família numa folha (celular). */
  function cabecaDe(item) {
    if (!cabecas.has(item.id)) {
      const botao = el('button', 'agora-familia-ver');
      botao.type = 'button';
      botao.append(el('span', 'agora-familia-texto'), el('span', 'agora-familia-seta', '›'));
      botao.lastChild.setAttribute('aria-hidden', 'true');
      botao.addEventListener('click', () => aoAbrirFamilia(item.id));
      cabecas.set(item.id, botao);
    }
    const botao = cabecas.get(item.id);
    botao.firstChild.textContent = resumoDaFamilia(item.members).texto;
    return botao;
  }

  /** A família: a principal e as filhas juntas, num bloco só, no lugar do membro mais urgente. */
  function familiaDe(item, vistas) {
    const bloco = familias.get(item.id) ?? el('div', 'agora-familia');
    familias.set(item.id, bloco);
    bloco.setAttribute('role', 'group');
    bloco.setAttribute('aria-label', `Família de ${item.members[0].session.name}, ${item.members.length} sessões`);
    colocar(bloco, [cabecaDe(item), ...item.members.map(({ session, level }) => linhaDe(session, level, vistas))]);
    return bloco;
  }

  return {
    desenhar(sessoes) {
      ordem = ordemDaAgora(sessoes, ordem);
      const vistas = new Set();
      const familiasVistas = new Set();
      const secoes = gruposDaAgora(sessoes, ordem).map(({ situacao, titulo, itens }) => {
        const { secao, lista } = grupoDe(situacao, titulo);
        colocar(lista, itens.map((item) => {
          if (item.kind === 'single') return linhaDe(item.session, 0, vistas);
          familiasVistas.add(item.id);
          return familiaDe(item, vistas);
        }));
        return secao;
      });
      colocar(raiz, secoes);
      [...linhas.keys()].filter((id) => !vistas.has(id)).forEach((id) => linhas.delete(id));
      [...familias.keys()].filter((id) => !familiasVistas.has(id)).forEach((id) => {
        familias.delete(id);
        cabecas.delete(id);
      });
    },
    /** Marca a linha da Sessão aberta no detalhe. */
    marcar(id) {
      aberta = id;
      linhas.forEach((linha, linhaId) => linha.botao.toggleAttribute('data-selected', linhaId === id));
    },
    /** A cada segundo: o tempo na Situação e o "sem sinal há". */
    atualizarTempos() {
      linhas.forEach((linha) => {
        if (!linha.sessao) return;
        linha.tempo.textContent = tempoCurto(linha.sessao.since, serverNow());
        if (linha.sessao.stale) linha.fazendo.textContent = fraseDaLinha(linha.sessao, serverNow());
      });
    },
  };
}
