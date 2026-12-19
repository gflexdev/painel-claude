// Peças do modal da Carga (quadros Web-Maquinas e Cel-Maquinas): a Máquina aberta (três medidas, o que pesa, limpar
// disco) e as linhas fechadas. Só monta DOM a partir dos dados; quem pede ações é o carga.js (pelos callbacks).
// Onde o celular diz outra coisa, as duas versões vão no DOM e o carga.css mostra uma (.carga-so-largo / .carga-so-celular).
import { enderecoDaDemanda, textoDaSobra } from './demanda.js';
import { el } from './format.js';
import {
  NIVEL_PALAVRA, bytes, linhaFechada, memNota, notaCurta, notaDaCarga, pct, pontos, resumoCurto, rotuloDeLimpar, selo,
  subtitulo, textoAcoesDesligadas, textoSemLeitura, tituloDaLista, vezes,
} from './carga-format.js';

const SVG = 'http://www.w3.org/2000/svg';
const svgEl = (tag, attrs) => {
  const node = document.createElementNS(SVG, tag);
  Object.entries(attrs).forEach(([k, v]) => node.setAttribute(k, String(v)));
  return node;
};

/** Um texto no largo e outro no celular (o CSS mostra um dos dois). */
const largoECelular = (largo, celular) => [el('span', 'carga-so-largo', largo), el('span', 'carga-so-celular', celular)];

function sparkline(historico, campo, { now, label, nivel }) {
  const { linha, limite } = pontos(historico, campo, { now });
  const svg = svgEl('svg', { viewBox: '0 0 160 30', width: '100%', height: 30, role: 'img', 'aria-label': label, class: 'carga-spark' });
  svg.dataset.nivel = nivel;
  if (limite !== null) svg.append(svgEl('line', { x1: 0, y1: limite, x2: 160, y2: limite, class: 'carga-spark-limite' }));
  if (linha) svg.append(svgEl('polyline', { points: linha, class: 'carga-spark-linha' }));
  return svg;
}

const swatch = (nivel) => {
  const node = el('span', 'carga-swatch');
  node.dataset.nivel = nivel;
  node.setAttribute('aria-hidden', 'true');
  return node;
};

/** Uma medida: no largo o nível no canto, o valor com a unidade, a nota e o gráfico; no celular o valor e a nota curta. */
function medida({ titulo, nivel, valor, unidade = '', nota, extra }) {
  const card = el('div', 'carga-medida');
  card.dataset.nivel = nivel;
  const top = el('div', 'carga-medida-top');
  top.append(el('span', '', titulo), el('span', 'carga-medida-nivel carga-so-largo', NIVEL_PALAVRA[nivel]));
  const big = el('div', 'carga-medida-valor', valor);
  if (valor.length > 5) big.dataset.longo = '';
  if (unidade) big.append(' ', el('span', 'carga-medida-unidade carga-so-largo', unidade));
  card.append(top, big, el('div', 'carga-medida-nota carga-so-largo', nota), el('div', 'carga-medida-nota carga-so-celular', notaCurta({ unidade, nivel })), extra);
  return card;
}

function medidas(maquina, now) {
  const { cpu, mem, disco } = maquina.medidas;
  const usado = Math.round((1 - disco.freeBytes / disco.totalBytes) * 100);
  const barra = el('div', 'carga-disco carga-so-largo');
  barra.setAttribute('aria-hidden', 'true');
  const fill = el('div', 'carga-disco-fill');
  fill.style.width = `${usado}%`;
  barra.append(fill);
  barra.dataset.nivel = disco.nivel;
  const grafico = (campo, nivel, label) => {
    const svg = sparkline(maquina.historico, campo, { now, nivel, label });
    svg.classList.add('carga-so-largo');
    return svg;
  };
  const grid = el('div', 'carga-medidas');
  grid.append(
    medida({
      titulo: 'Processador',
      nivel: cpu.nivel,
      valor: vezes(cpu.ratio),
      nota: notaDaCarga(cpu),
      extra: grafico(1, cpu.nivel, 'Processador na última hora; a linha tracejada é o limite de alta'),
    }),
    medida({
      titulo: 'Memória',
      nivel: mem.nivel,
      valor: mem.freePct === null ? '?' : `${mem.freePct}%`,
      unidade: 'livre',
      nota: memNota(mem, maquina.tipo),
      extra: grafico(2, mem.nivel, 'Memória livre na última hora'),
    }),
    medida({ titulo: 'Disco', nivel: disco.nivel, valor: bytes(disco.freeBytes), unidade: 'livres', nota: `de ${bytes(disco.totalBytes)}`, extra: barra }),
  );
  return grid;
}

function linhaPesa({ nome, sub, cpu, mem, acao }) {
  const li = el('li', 'carga-pesa-item');
  const name = el('span', 'carga-pesa-nome', nome);
  if (sub) name.append(el('span', 'carga-dim', `, ${sub}`));
  li.append(name, el('span', 'carga-num carga-pesa-cpu', cpu), el('span', 'carga-num carga-pesa-mem', mem), acao ?? el('span'));
  return li;
}

function botao(texto, className, onClick) {
  const b = el('button', className, texto);
  b.type = 'button';
  b.addEventListener('click', onClick);
  return b;
}

const PROTEGIDO = Object.freeze({ sistema: 'do sistema', painel: 'o painel', vps: '' });

function pesaMac(grupos, { acoes, on }) {
  return grupos.map((g) => {
    let acao;
    if (g.protegido === 'claude') {
      acao = g.nome === 'Claude Code' ? botao('sessões →', 'carga-link', on.verSessoes) : el('span', 'carga-faint', 'app do Claude');
    } else if (g.podeEncerrar && acoes) acao = botao('Encerrar', 'carga-act', () => on.encerrar(g));
    else acao = el('span', 'carga-faint', PROTEGIDO[g.protegido] ?? '');
    return linhaPesa({ nome: g.nome, sub: g.sistema ? 'sistema' : `${g.n} ${g.n === 1 ? 'processo' : 'processos'}`, cpu: pct(g.cpu), mem: bytes(g.memBytes), acao });
  });
}

function pesaVps(maquina, { acoes, on }) {
  if (maquina.pesa.totalContainers) {
    return maquina.pesa.containers.map((c) => linhaPesa({
      nome: c.name,
      cpu: pct(c.cpu),
      mem: bytes(c.memBytes),
      acao: acoes ? botao('Reiniciar', 'carga-act', () => on.reiniciar(c)) : el('span'),
    }));
  }
  return maquina.pesa.grupos.map((g) => linhaPesa({ nome: g.nome, sub: g.n > 1 ? `${g.n} processos` : '', cpu: pct(g.cpu), mem: bytes(g.memBytes) }));
}

/** Uma seção da Máquina aberta (o que pesa, limpar disco); no largo elas ficam lado a lado. */
function secao(titulo, conteudo, className = '') {
  const section = el('section', 'carga-secao');
  const h = el('h4', `carga-sec ${className}`.trim());
  h.append(...(Array.isArray(titulo) ? titulo : [titulo]));
  section.append(h, conteudo);
  return section;
}

function listaPesa(itens) {
  const ol = el('ol', 'carga-pesa');
  ol.append(...itens);
  if (!itens.length) ol.append(el('li', 'carga-faint carga-pesa-vazio', 'nada pesando agora'));
  return ol;
}

function limpar(maquina, { acoes, on }) {
  if (!maquina.limpezas) return el('p', 'carga-faint carga-nada', 'medindo o que dá para limpar… (a primeira medida do Docker leva até um minuto)');
  const itens = maquina.limpezas;
  if (!itens.length) return el('p', 'carga-faint carga-nada', 'Nada que valha limpar agora.');
  if (!acoes) {
    const [antes, forte, depois] = textoAcoesDesligadas(itens);
    const p = el('p', 'carga-off', antes);
    p.append(el('b', '', forte), depois);
    return p;
  }
  const row = el('div', 'carga-limpar');
  row.append(...itens.map((l) => {
    const b = botao(rotuloDeLimpar(l), 'carga-limpar-btn', () => on.limpar(l));
    b.append(el('span', 'carga-libera', `libera ${bytes(l.bytes)}`));
    return b;
  }));
  const nota = el('p', 'carga-nota');
  nota.append(...largoECelular(
    'Cada ação pede confirmação e só aparece com "Agir nas máquinas" ligado nos Ajustes do Mac.',
    'Limpar, encerrar e reiniciar pedem confirmação e só aparecem com "Agir nas máquinas" ligado no Mac.',
  ));
  row.append(nota);
  return row;
}

/**
 * As Sobras de Demandas que a Máquina guarda (#246, quadros Web e Cel-Carga-Sobras): cada uma com o link à Demanda,
 * o caminho, o motivo e o próximo passo. Sem leitura, a nota diz que a limpeza pendente refaz quando ela voltar.
 */
function sobrasDaMaquina(maquina, { now, on }) {
  const section = el('section', 'carga-sobras');
  const titulo = el('h4', 'carga-sec', `Sobras de Demandas, ${maquina.sobras.length}`);
  titulo.id = `carga-sobras-${maquina.id}`;
  section.setAttribute('aria-labelledby', titulo.id);
  const lista = el('ul', 'carga-sobras-lista');
  lista.append(...maquina.sobras.map((sobra) => {
    const { caminho, motivo, passo } = textoDaSobra({ ...sobra, maquina: maquina.id }, { nomeLocal: maquina.nome, agora: now, naCarga: true });
    const link = el('a', 'carga-sobra-demanda', `${sobra.titulo ?? 'Demanda'} ›`);
    link.href = enderecoDaDemanda(sobra.demandaId);
    link.addEventListener('click', () => on.verDemanda());
    const li = el('li', 'carga-sobra');
    li.append(link, el('code', 'carga-sobra-caminho', caminho), el('span', 'carga-sobra-motivo', motivo), el('span', 'carga-sobra-passo', passo));
    return li;
  }));
  section.append(titulo, lista);
  return section;
}

/** A Máquina aberta. `on` = { encerrar(g), reiniciar(c), limpar(l), verSessoes(), verDemanda() }. */
export function maquinaAberta(maquina, { now, on }) {
  const art = el('article', 'carga-aberta');
  art.dataset.nivel = maquina.nivel;
  const head = el('div', 'carga-aberta-head');
  const badge = el('span', 'carga-badge', selo(maquina));
  badge.dataset.nivel = maquina.nivel;
  head.append(swatch(maquina.nivel), el('h3', '', maquina.nome), el('span', 'carga-dim carga-so-largo', subtitulo(maquina)), badge);
  art.append(head);
  if (maquina.nivel === 'sem-leitura') art.append(el('p', 'carga-off', `${textoSemLeitura(maquina, now)}.`));
  if (maquina.medidas) art.append(medidas(maquina, now));
  if (maquina.sobras?.length) {
    art.append(sobrasDaMaquina(maquina, { now, on }));
    if (maquina.nivel === 'sem-leitura' && maquina.sobras.some((s) => s.limpeza === 'pendente')) {
      art.append(el('p', 'carga-nota carga-sobras-nota', `A ${maquina.nome} pode estar dormindo. Quando ela voltar, o painel lê a Carga e refaz a limpeza pendente.`));
    }
  }
  // Sem leitura o motivo já está dito; o que pesa não chega (o mesmo SSH) e não ganha outro aviso.
  if (maquina.nivel === 'sem-leitura' && !maquina.pesa) return art;
  if (maquina.erroDetalhe) {
    art.append(el('p', 'carga-off', `Não consegui ler o que pesa: ${maquina.erroDetalhe}`));
    return art;
  }
  if (!maquina.pesa) {
    art.append(el('p', 'carga-faint carga-nada', 'lendo o que pesa…'));
    return art;
  }
  const acoes = maquina.acoes === true;
  const linhas = maquina.tipo === 'mac' ? pesaMac(maquina.pesa.grupos, { acoes, on }) : pesaVps(maquina, { acoes, on });
  art.append(
    secao(largoECelular(tituloDaLista(maquina), 'O que mais pesa'), listaPesa(linhas)),
    secao('Limpar disco', limpar(maquina, { acoes, on }), 'carga-so-largo'),
  );
  return art;
}

/** Linha fechada de uma Máquina: um toque abre. No largo, o subtítulo e os três números; no celular, o resumo curto. */
export function maquinaFechada(maquina, onOpen, now = Date.now()) {
  const b = el('button', 'carga-linha');
  b.type = 'button';
  b.setAttribute('aria-expanded', 'false');
  b.dataset.nivel = maquina.nivel;
  const { sub, numeros, sobras } = linhaFechada(maquina, now);
  const name = el('span', 'carga-linha-nome');
  name.append(el('b', '', maquina.nome), ...largoECelular(sub, resumoCurto(maquina, now)).map((span) => {
    span.classList.add('carga-linha-sub');
    span.title = span.textContent; // um chip comprido corta com reticências
    return span;
  }));
  // No celular o resumo curto já conta as Sobras (#246).
  if (sobras) name.append(el('span', 'carga-linha-sub carga-so-largo', sobras));
  b.append(swatch(maquina.nivel), name);
  b.append(...numeros.map(({ texto, nivel }) => {
    const s = el('span', 'carga-linha-stat', texto);
    if (nivel && nivel !== 'normal') s.dataset.nivel = nivel;
    return s;
  }));
  const chevron = el('span', 'carga-chevron', '›');
  chevron.setAttribute('aria-hidden', 'true');
  b.append(chevron);
  b.addEventListener('click', () => onOpen(maquina.id));
  return b;
}
