// Visão Famílias (quadro "Web · Família" do canvas): a família aberta em Linha, Árvore ou Lista.
// A lógica (etapas, lugares, fios, textos) é do linha-familia.js; aqui só se desenha. Família aberta e modo valem
// por aparelho, e trocar de modo não troca de família.
import { el, elapsed, pintarSituacao } from './format.js';
import { aparenciaDe, temClawd } from './aparencia.js';
import { astroDe } from './clawd-estrelas.js';
import { readPref, writePref } from './prefs.js';
import {
  MODOS, caminhoDoFio, colunasDaLinha, etapasDaFamilia, familiaAberta, familiasDoPainel, listaDaFamilia, lugarNaLinha,
  modoGuardado, resumoDaFamilia,
} from './linha-familia.js';

const MODO_KEY = 'painel-claude-familia-modo';
const ABERTA_KEY = 'painel-claude-familia-aberta';
/** Medidas da Linha em px: cartão, vão entre colunas, altura de cada linha (cartão + folga) e a faixa dos títulos. */
const LINHA = Object.freeze({ largura: 220, vao: 84, altura: 164, cartao: 140, topo: 36 });
const SVG = 'http://www.w3.org/2000/svg';

const svgEl = (tag, attrs = {}) => {
  const node = document.createElementNS(SVG, tag);
  Object.entries(attrs).forEach(([k, v]) => node.setAttribute(k, v));
  return node;
};

/** A cor de cada etapa: a da Situação nas Sessões; Subagente e pedido usam as deles (CSS por data-tipo). */
function pintar(node, etapa) {
  node.dataset.etapa = etapa.id;
  node.dataset.tipo = etapa.tipo;
  if (etapa.situacao) {
    node.dataset.situacao = etapa.situacao;
    pintarSituacao(node, aparenciaDe(etapa.sessao));
  }
  node.toggleAttribute('data-em-curso', etapa.emCurso);
}

/** Rótulo com a marca do tipo: bolinha para Sessão e Você, losango para Subagente. */
const rotulo = (etapa) => {
  const node = el('span', 'lf-rotulo');
  node.append(el('span', 'lf-marca'), document.createTextNode(etapa.rotulo));
  return node;
};

/** Tocar numa etapa abre o detalhe da Sessão dela (Subagente e pedido abrem a Sessão deles). */
function botaoDaEtapa(etapa, onOpen) {
  const botao = el('button', 'lf-abrir');
  botao.type = 'button';
  botao.addEventListener('click', () => onOpen(etapa.sessaoId));
  return botao;
}

/** As etapas da família com a Sessão de cada etapa de Sessão, para o Clawd e o tempo. */
export function etapasComSessao(members) {
  const sessaoDe = new Map(members.map((m) => [m.session.id, m.session]));
  const { etapas, fios } = etapasDaFamilia(members);
  return { etapas: etapas.map((e) => (temClawd(e) ? { ...e, sessao: sessaoDe.get(e.sessaoId) } : e)), fios };
}

/**
 * Árvore: as etapas de cima para baixo, com recuo por nível e o fio descendo à esquerda; Sessão com o Clawd.
 * Também é o corpo da folha da família no celular (familia-folha.js).
 */
export function arvoreDaFamilia(etapas, onOpen) {
  const lista = el('ol', 'lf-arvore');
  lista.append(...etapas.map((etapa) => {
    const item = el('li', 'lf-no');
    item.style.setProperty('--recuo', String(etapa.coluna));
    const botao = botaoDaEtapa(etapa, onOpen);
    pintar(botao, etapa);
    const icone = temClawd(etapa) ? astroDe(aparenciaDe(etapa.sessao)) : el('span', 'lf-icone');
    const textos = el('span', 'lf-no-textos');
    textos.append(rotulo(etapa), el('strong', 'lf-nome', etapa.nome), el('span', 'lf-agora', etapa.agora));
    botao.append(icone, textos, el('span', 'lf-palavra', etapa.palavra));
    item.append(botao);
    return item;
  }));
  return lista;
}

/** O tempo da Sessão da etapa ("2 min"); Subagente e pedido não têm. */
const tempoDa = (etapa, agora) => (etapa.sessao?.since ? elapsed(etapa.sessao.since, agora) : '');

/** Cartão da Linha: rótulo, nome, o que faz agora e a palavra da Situação (ou da atividade) com o tempo. */
function cartao(etapa, { onOpen, serverNow }) {
  const node = botaoDaEtapa(etapa, onOpen);
  node.classList.add('lf-cartao');
  pintar(node, etapa);
  const pe = el('span', 'lf-pe');
  pe.append(el('span', 'lf-palavra', etapa.palavra), el('span', 'lf-tempo', tempoDa(etapa, serverNow())));
  node.append(rotulo(etapa), el('strong', 'lf-nome', etapa.nome), el('span', 'lf-agora', etapa.agora), pe);
  if (etapa.agora) node.title = etapa.agora;
  return node;
}

/** A legenda embaixo da Linha: as marcas de cada tipo e o traço de quem está rodando. */
function legendaDaLinha() {
  const legenda = el('ul', 'lf-legenda');
  legenda.setAttribute('aria-label', 'Legenda');
  [['decisao', 'Você'], ['principal', 'Sessão'], ['subagente', 'Subagente']].forEach(([tipo, nome]) => {
    const item = el('li', '', nome);
    item.dataset.tipo = tipo;
    item.prepend(el('span', 'lf-marca'));
    legenda.append(item);
  });
  const vivo = el('li', 'lf-legenda-vivo', 'Rodando agora');
  vivo.prepend(el('span', 'lf-traco'));
  legenda.append(vivo);
  return legenda;
}

/** Linha: as etapas em colunas, ligadas por fios com ponta, com a legenda embaixo. */
function desenharLinha(etapas, fios, contexto) {
  const palco = el('div', 'lf-linha');
  const colunas = colunasDaLinha(etapas);
  const linhas = Math.max(...etapas.map((e) => e.linha)) + 1;
  const largura = colunas.length * (LINHA.largura + LINHA.vao) - LINHA.vao;
  const altura = LINHA.topo + (linhas - 1) * LINHA.altura + LINHA.cartao;
  palco.style.width = `${largura}px`;
  palco.style.height = `${altura}px`;
  colunas.forEach((nome, coluna) => {
    const cab = el('span', 'lf-coluna', nome);
    cab.style.left = `${lugarNaLinha({ coluna, linha: 0 }, LINHA).x}px`;
    palco.append(cab);
  });
  const caixa = (etapa) => {
    const { x, y } = lugarNaLinha(etapa, LINHA);
    return { x, y: y + LINHA.topo, w: LINHA.largura, h: LINHA.cartao };
  };
  const porId = new Map(etapas.map((e) => [e.id, e]));
  const svg = svgEl('svg', { class: 'lf-fios', width: largura, height: altura, viewBox: `0 0 ${largura} ${altura}`, 'aria-hidden': 'true' });
  const defs = svgEl('defs');
  const ponta = svgEl('marker', { id: 'lf-ponta', viewBox: '0 0 10 10', refX: 8, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' });
  ponta.append(svgEl('path', { d: 'M0 0 10 5 0 10z', class: 'lf-ponta' }));
  defs.append(ponta);
  svg.append(defs, ...fios.map((fio) => svgEl('path', {
    d: caminhoDoFio(caixa(porId.get(fio.de)), caixa(porId.get(fio.para))),
    class: 'lf-fio',
    'data-fio': fio.tipo,
    'marker-end': 'url(#lf-ponta)',
  })));
  palco.append(svg, ...etapas.map((etapa) => {
    const node = cartao(etapa, contexto);
    const { x, y } = caixa(etapa);
    node.style.left = `${x}px`;
    node.style.top = `${y}px`;
    return node;
  }));
  const rolagem = el('div', 'lf-rolagem');
  rolagem.append(palco);
  return [rolagem, legendaDaLinha()];
}

/** Lista: quem precisa de você primeiro, cada etapa com quem a chamou. */
function desenharLista(etapas, { onOpen, serverNow }) {
  const lista = el('ul', 'lf-lista');
  lista.append(...listaDaFamilia(etapas).map((etapa) => {
    const item = el('li');
    const botao = botaoDaEtapa(etapa, onOpen);
    pintar(botao, etapa);
    const quem = el('span', 'lf-quem');
    quem.append(rotulo(etapa), el('strong', 'lf-nome', etapa.nome));
    botao.append(
      quem,
      el('span', 'lf-de', etapa.de ? `de ${etapa.de}` : ''),
      el('span', 'lf-agora', etapa.agora),
      el('span', 'lf-palavra', etapa.palavra),
      el('span', 'lf-tempo', tempoDa(etapa, serverNow())),
    );
    item.append(botao);
    return item;
  }));
  return [lista];
}

/**
 * @param {{ raiz: HTMLElement, serverNow: () => number, onOpen: (sessaoId: string) => void }} options
 */
export function createLinhaFamilia({ raiz, serverNow, onOpen }) {
  let modo = modoGuardado(readPref(MODO_KEY, null));
  let guardada = readPref(ABERTA_KEY, null);
  let ultimas = [];

  const cabeca = el('header', 'lf-cabeca');
  const escolha = el('nav', 'lf-escolha');
  escolha.setAttribute('aria-label', 'Famílias');
  const titulo = el('h2', 'lf-titulo');
  const texto = el('p', 'lf-texto');
  const alerta = el('p', 'lf-alerta');
  alerta.setAttribute('role', 'status');
  const modos = el('div', 'lf-modos');
  modos.setAttribute('role', 'group');
  modos.setAttribute('aria-label', 'Ver a família como');
  const botoesModo = MODOS.map(({ id, nome }) => {
    const botao = el('button', 'lf-modo', nome);
    botao.type = 'button';
    botao.dataset.modo = id;
    botao.addEventListener('click', () => {
      modo = id;
      writePref(MODO_KEY, modo);
      render(ultimas);
    });
    return botao;
  });
  modos.append(...botoesModo);
  const textos = el('div', 'lf-textos');
  textos.append(escolha, titulo, texto);
  cabeca.append(textos, el('span', 'lf-espaco'), modos);
  const corpo = el('div', 'lf-corpo');
  const vazio = el('p', 'lf-vazio');
  vazio.append('Nenhuma família agora.', el('br'), el('small', '', 'Quando uma Sessão abrir outra no app do Claude, a família aparece aqui.'));
  raiz.append(cabeca, alerta, corpo, vazio);

  function desenharEscolha(familias, aberta) {
    escolha.hidden = familias.length < 2;
    escolha.replaceChildren(...familias.map((familia) => {
      const botao = el('button', 'lf-familia', familia.members[0].session.name);
      botao.type = 'button';
      botao.setAttribute('aria-pressed', String(familia.id === aberta));
      botao.addEventListener('click', () => {
        guardada = familia.id;
        writePref(ABERTA_KEY, guardada);
        render(ultimas);
      });
      return botao;
    }));
  }

  /** Desenha de novo e devolve o foco à mesma etapa (o snapshot chega a cada mudança). */
  function render(sessoes) {
    ultimas = sessoes;
    const focada = document.activeElement?.closest?.('[data-etapa]')?.dataset.etapa;
    const familias = familiasDoPainel(sessoes);
    const aberta = familiaAberta(familias, guardada);
    const familia = familias.find((f) => f.id === aberta);
    raiz.dataset.modo = modo;
    botoesModo.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.modo === modo)));
    cabeca.hidden = !familia;
    // Sem Sessão nenhuma, quem fala é o vazio geral do painel.
    vazio.hidden = Boolean(familia) || sessoes.length === 0;
    desenharEscolha(familias, aberta);
    if (!familia) {
      alerta.hidden = true;
      corpo.replaceChildren();
      return;
    }
    const resumo = resumoDaFamilia(familia.members);
    titulo.textContent = resumo.titulo;
    texto.textContent = resumo.texto;
    alerta.textContent = resumo.alerta;
    alerta.hidden = !resumo.alerta;
    const { etapas: comSessao, fios } = etapasComSessao(familia.members);
    const contexto = { onOpen, serverNow };
    const DESENHOS = {
      linha: () => desenharLinha(comSessao, fios, contexto),
      arvore: () => [arvoreDaFamilia(comSessao, onOpen)],
      lista: () => desenharLista(comSessao, contexto),
    };
    corpo.replaceChildren(...DESENHOS[modo]());
    if (focada) corpo.querySelector(`[data-etapa="${CSS.escape(focada)}"]`)?.focus();
  }

  return { render };
}
