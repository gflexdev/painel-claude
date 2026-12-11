// Visão Famílias (quadros Web-Familia e Cel-Familia do canvas): a família aberta em Linha, Árvore ou Lista.
// A lógica (etapas, lugares, fios, textos) é do linha-familia.js; aqui só se desenha. Família aberta e modo valem
// por aparelho, e trocar de modo não troca de família. No celular a família é sempre a Árvore.
import { el, pintarSituacao } from './format.js';
import { movimentoReduzido } from './movimento.js';
import { SITUACOES, aparenciaDe, temClawd } from './aparencia.js';
import { midiaDoPalco } from './vazio.js';
import { astroDe } from './clawd-estrelas.js';
import { readPref, writePref } from './prefs.js';
import {
  MODOS, caminhoDoFio, colunasDaLinha, etapasDaArvore, etapasDaFamilia, familiaAberta, familiasDoPainel, listaDaFamilia,
  lugaresDaLinha, modoGuardado, modoNaTela, pedidoNaLinha, resumoDaFamilia, tempoDoCartao,
} from './linha-familia.js';

const MODO_KEY = 'painel-claude-familia-modo';
const ABERTA_KEY = 'painel-claude-familia-aberta';
/** O mesmo corte do celular.css: a barra de baixo no lugar do menu. */
const CELULAR = '(max-width: 720px)';
/**
 * Medidas da Linha em px (quadro Web-Familia): vão entre colunas, altura de cada linha, onde o fio sai e chega
 * (a 60 px do topo do cartão), a maior altura de um cartão e a faixa dos títulos das colunas.
 */
const LINHA = Object.freeze({ vao: 70, altura: 160, meio: 60, cartao: 150, topo: 36 });
const SVG = 'http://www.w3.org/2000/svg';

const svgEl = (tag, attrs = {}) => {
  const node = document.createElementNS(SVG, tag);
  Object.entries(attrs).forEach(([k, v]) => node.setAttribute(k, v));
  return node;
};

/** A cor de cada etapa: a da Situação nas Sessões; Subagente e pedido pelo tom (CSS por data-tipo e data-tom). */
function pintar(node, etapa) {
  node.dataset.etapa = etapa.id;
  node.dataset.tipo = etapa.tipo;
  node.dataset.tom = etapa.tom;
  if (etapa.situacao) {
    node.dataset.situacao = etapa.situacao;
    pintarSituacao(node, aparenciaDe(etapa.sessao));
  }
  node.toggleAttribute('data-em-curso', etapa.emCurso);
  node.toggleAttribute('data-pedindo', Boolean(etapa.pedindo));
}

/** Rótulo com a marca do tipo: bolinha para Sessão e Você, quadradinho para Subagente. */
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
  if (etapa.descricao) botao.title = etapa.descricao;
  return botao;
}

/** As etapas da família com a Sessão de cada etapa de Sessão, para o Clawd. */
export function etapasComSessao(members) {
  const sessaoDe = new Map(members.map((m) => [m.session.id, m.session]));
  const { etapas, fios } = etapasDaFamilia(members);
  return { etapas: etapas.map((e) => (temClawd(e) ? { ...e, sessao: sessaoDe.get(e.sessaoId) } : e)), fios };
}

/**
 * Árvore (quadro Cel-Familia): as etapas de cima para baixo, com recuo por nível e o fio descendo à esquerda;
 * Sessão com o Clawd, Subagente com o losango, e o pedido em quem pede. Também é o corpo da folha da família.
 */
export function arvoreDaFamilia(etapas, onOpen) {
  const lista = el('ol', 'lf-arvore');
  const daArvore = etapasDaArvore(etapas);
  lista.append(...daArvore.map((etapa, i) => {
    const item = el('li', 'lf-no');
    item.style.setProperty('--recuo', String(etapa.coluna));
    if (i < daArvore.length - 1) {
      const fio = el('span', 'lf-no-fio');
      fio.setAttribute('aria-hidden', 'true');
      fio.toggleAttribute('data-vivo', etapa.emCurso);
      item.append(fio);
    }
    const botao = botaoDaEtapa(etapa, onOpen);
    pintar(botao, etapa);
    const icone = temClawd(etapa) ? astroDe(aparenciaDe(etapa.sessao)) : el('span', 'lf-icone');
    const textos = el('span', 'lf-no-textos');
    textos.append(el('span', 'lf-rotulo', etapa.rotulo), el('strong', 'lf-nome', etapa.nome));
    if (etapa.agora) textos.append(el('span', 'lf-agora', etapa.agora));
    botao.append(icone, textos, el('span', 'lf-palavra', etapa.palavra));
    item.append(botao);
    return item;
  }));
  return lista;
}

/** O tempo do cartão, guardado para o relógio da tela o refazer a cada segundo. */
function tempo(etapa, { serverNow, tempos }) {
  const node = el('span', 'lf-tempo', tempoDoCartao(etapa, serverNow()));
  tempos.push([node, etapa]);
  return node;
}

/** Cartão da Linha: rótulo, nome, o que faz agora e a palavra (Situação ou como o Subagente está) com o tempo. */
function cartao(etapa, contexto) {
  const node = botaoDaEtapa(etapa, contexto.onOpen);
  node.classList.add('lf-cartao');
  pintar(node, etapa);
  const pe = el('span', 'lf-pe');
  pe.append(el('span', 'lf-palavra', etapa.palavra), tempo(etapa, contexto));
  node.append(rotulo(etapa), el('strong', 'lf-nome', etapa.nome));
  if (etapa.agora) node.append(el('span', 'lf-agora', etapa.agora));
  node.append(pe);
  if (!node.title && etapa.agora) node.title = etapa.agora;
  return node;
}

/** A legenda no pé da Linha: as marcas de cada tipo e o traço de quem está trabalhando. */
function legendaDaLinha() {
  const legenda = el('ul', 'lf-legenda');
  legenda.setAttribute('aria-label', 'Legenda');
  [['decisao', 'Você'], ['principal', 'Sessão'], ['subagente', 'Subagente']].forEach(([tipo, nome]) => {
    const item = el('li', '', nome);
    item.dataset.tipo = tipo;
    item.prepend(el('span', 'lf-marca'));
    legenda.append(item);
  });
  const vivo = el('li', 'lf-legenda-vivo', 'Trabalhando agora');
  vivo.prepend(el('span', 'lf-traco'));
  legenda.append(vivo);
  return legenda;
}

/** Linha: as etapas em colunas, ligadas por fios com ponta, com a legenda no pé. */
function desenharLinha(etapas, fios, contexto) {
  const palco = el('div', 'lf-linha');
  const lugares = lugaresDaLinha(etapas, LINHA);
  const caixa = (etapa) => {
    const { x, y, w } = lugares.get(etapa.id);
    return { x, y: y + LINHA.topo, w, h: 2 * LINHA.meio };
  };
  const largura = Math.max(...etapas.map((e) => caixa(e).x + caixa(e).w));
  const altura = Math.max(...etapas.map((e) => caixa(e).y)) + LINHA.cartao;
  palco.style.width = `${largura}px`;
  palco.style.height = `${altura}px`;
  colunasDaLinha(etapas).forEach((nome, coluna) => {
    const cab = el('span', 'lf-coluna', nome);
    cab.style.left = `${caixa(etapas.find((e) => e.coluna === coluna)).x}px`;
    palco.append(cab);
  });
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
    const { x, y, w } = caixa(etapa);
    node.style.left = `${x}px`;
    node.style.top = `${y}px`;
    node.style.width = `${w}px`;
    return node;
  }));
  const rolagem = el('div', 'lf-rolagem');
  rolagem.append(palco);
  return [rolagem, legendaDaLinha()];
}

/** Lista: quem precisa de você primeiro, cada etapa com quem a chamou. */
function desenharLista(etapas, contexto) {
  const { onOpen } = contexto;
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
      tempo(etapa, contexto),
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
  /** Os tempos à vista ([nó, etapa]) do último desenho. */
  let tempos = [];
  const celular = window.matchMedia(CELULAR);

  const cabeca = el('header', 'lf-cabeca');
  const escolha = el('nav', 'lf-escolha');
  escolha.setAttribute('aria-label', 'Famílias');
  const secao = el('span', 'lf-secao');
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
  textos.append(escolha, secao, titulo, texto);
  cabeca.append(textos, el('span', 'lf-espaco'), modos);
  const corpo = el('div', 'lf-corpo');
  // O vazio tem a cara do palco vazio (quadro Estados): o loop da parada no cartão de vidro, o título e o texto.
  const vazio = el('section', 'vazio lf-vazio');
  vazio.dataset.estado = 'vazio';
  pintarSituacao(vazio, SITUACOES.parada);
  const midiaVazia = el('div', 'vazio-midia');
  midiaVazia.setAttribute('aria-hidden', 'true');
  const { video: loopVazio, imagem: arteVazia } = midiaDoPalco('vazio', { movimentoReduzido: movimentoReduzido() });
  const quadroVazio = el(loopVazio ? 'video' : 'img', 'vazio-loop');
  if (loopVazio) Object.assign(quadroVazio, { src: loopVazio, poster: arteVazia, loop: true, muted: true, playsInline: true });
  else Object.assign(quadroVazio, { src: arteVazia, alt: '' });
  midiaVazia.append(quadroVazio);
  vazio.append(midiaVazia, el('h2', 'vazio-titulo', 'Nenhuma família agora.'),
    el('p', 'vazio-texto', 'Quando uma sessão abrir outra no app do Claude, a família aparece aqui.'));
  raiz.append(cabeca, alerta, corpo, vazio);
  // Virou celular (ou deixou de ser): a Árvore entra ou o modo guardado volta.
  celular.addEventListener('change', () => { if (!raiz.hidden) render(ultimas); });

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
    const noCelular = celular.matches;
    const naTela = modoNaTela(modo, noCelular);
    raiz.dataset.modo = naTela;
    botoesModo.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.modo === naTela)));
    modos.hidden = noCelular;
    cabeca.hidden = !familia;
    // Sem Sessão nenhuma, quem fala é o vazio geral do painel.
    vazio.hidden = Boolean(familia) || sessoes.length === 0;
    // O loop só toca à vista: escondido, não gasta bateria.
    if (quadroVazio.tagName === 'VIDEO') {
      if (vazio.hidden || raiz.hidden) quadroVazio.pause();
      else quadroVazio.play().catch(() => { /* sem tocar sozinho, fica o pôster */ });
    }
    desenharEscolha(familias, aberta);
    if (!familia) {
      alerta.hidden = true;
      corpo.replaceChildren();
      return;
    }
    const resumo = resumoDaFamilia(familia.members);
    // Tela larga: a seção e a frase, e quem espera você está no cartão "Você". Celular: o tamanho e o aviso.
    secao.textContent = resumo.secao;
    secao.hidden = noCelular;
    titulo.textContent = resumo.titulo;
    texto.textContent = noCelular ? resumo.texto : resumo.frase;
    alerta.textContent = resumo.alerta;
    alerta.hidden = !resumo.alerta || !noCelular;
    const { etapas: comSessao, fios } = etapasComSessao(familia.members);
    tempos = [];
    const contexto = { onOpen, serverNow, tempos };
    const comPedido = pedidoNaLinha({ etapas: comSessao, fios }, familia.members[0].session);
    const DESENHOS = {
      linha: () => desenharLinha(comPedido.etapas, comPedido.fios, contexto),
      arvore: () => [arvoreDaFamilia(comSessao, onOpen)],
      lista: () => desenharLista(comSessao, contexto),
    };
    corpo.replaceChildren(...DESENHOS[naTela]());
    if (focada) corpo.querySelector(`[data-etapa="${CSS.escape(focada)}"]`)?.focus();
  }

  /** O relógio anda: os tempos à vista sem redesenhar a família. */
  function atualizarTempos() {
    if (raiz.hidden) return;
    const agora = serverNow();
    tempos.forEach(([node, etapa]) => { node.textContent = tempoDoCartao(etapa, agora); });
  }

  return { render, atualizarTempos };
}
