// Peças do modal da Carga: a Máquina aberta (três medidas, o que pesa, limpar disco) e as linhas fechadas.
// Só monta DOM a partir dos dados; quem pede ações é o carga.js (pelos callbacks).
import { el } from './format.js';
import { NIVEL_PALAVRA, bytes, ha, memNota, pct, pontos, subtitulo, vezes } from './carga-format.js';

const SVG = 'http://www.w3.org/2000/svg';
const svgEl = (tag, attrs) => {
  const node = document.createElementNS(SVG, tag);
  Object.entries(attrs).forEach(([k, v]) => node.setAttribute(k, String(v)));
  return node;
};

function sparkline(historico, campo, { now, label, nivel }) {
  const { linha, limite } = pontos(historico, campo, { now });
  const svg = svgEl('svg', { viewBox: '0 0 160 28', width: '100%', height: 28, role: 'img', 'aria-label': label, class: 'carga-spark' });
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

function medida({ titulo, nivel, valor, unidade, nota, extra }) {
  const card = el('div', 'carga-medida');
  card.dataset.nivel = nivel;
  const top = el('div', 'carga-medida-top');
  top.append(el('span', '', titulo), el('span', 'carga-medida-nivel', NIVEL_PALAVRA[nivel]));
  const big = el('div', 'carga-medida-valor', valor);
  if (unidade) big.append(' ', el('span', 'carga-medida-unidade', unidade));
  card.append(top, big, el('div', 'carga-medida-nota', nota), extra);
  return card;
}

function medidas(maquina, now) {
  const { cpu, mem, disco } = maquina.medidas;
  const usado = Math.round((1 - disco.freeBytes / disco.totalBytes) * 100);
  const barra = el('div', 'carga-disco');
  barra.setAttribute('aria-hidden', 'true');
  const fill = el('div', 'carga-disco-fill');
  fill.style.width = `${usado}%`;
  barra.append(fill);
  barra.dataset.nivel = disco.nivel;
  const grid = el('div', 'carga-medidas');
  grid.append(
    medida({
      titulo: 'Processador',
      nivel: cpu.nivel,
      valor: vezes(cpu.ratio),
      nota: `carga ${cpu.load.map((v) => v.toLocaleString('pt-BR', { maximumFractionDigits: 1 })).join(' · ')}`,
      extra: sparkline(maquina.historico, 1, { now, nivel: cpu.nivel, label: 'Processador na última hora (a linha tracejada é o limite de alta)' }),
    }),
    medida({
      titulo: 'Memória',
      nivel: mem.nivel,
      valor: mem.freePct === null ? '?' : `${mem.freePct}%`,
      unidade: 'livre',
      nota: memNota(mem),
      extra: sparkline(maquina.historico, 2, { now, nivel: mem.nivel, label: 'Memória livre na última hora' }),
    }),
    medida({ titulo: 'Disco', nivel: disco.nivel, valor: bytes(disco.freeBytes), unidade: 'livres', nota: `de ${bytes(disco.totalBytes)}`, extra: barra }),
  );
  return grid;
}

function linhaPesa({ nome, sub, cpu, mem, acao }) {
  const li = el('li', 'carga-pesa-item');
  const name = el('span', 'carga-pesa-nome', nome);
  if (sub) name.append(el('span', 'carga-dim', ` · ${sub}`));
  li.append(name, el('span', 'carga-num', cpu), el('span', 'carga-num carga-dim', mem), acao ?? el('span'));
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

/** Uma seção da Máquina aberta (o que pesa, containers, limpar disco); no desktop elas ficam duas a duas. */
function secao(titulo, conteudo) {
  const section = el('section', 'carga-secao');
  section.append(el('h4', 'carga-sec', titulo), conteudo);
  return section;
}

function listaPesa(itens) {
  const ol = el('ol', 'carga-pesa');
  ol.append(...itens);
  if (!itens.length) ol.append(el('li', 'carga-faint', 'nada pesando agora'));
  return ol;
}

function limpar(maquina, { acoes, on }) {
  if (!maquina.limpezas) return el('p', 'carga-faint carga-nada', 'medindo o que dá para limpar… (a primeira medida do Docker leva até um minuto)');
  const itens = maquina.limpezas;
  if (!itens.length) return el('p', 'carga-faint carga-nada', 'Nada que valha limpar agora.');
  if (!acoes) {
    const total = itens.reduce((sum, l) => sum + l.bytes, 0);
    const p = el('p', 'carga-off', `Daria para liberar ${bytes(total)} (${itens.map((l) => l.titulo.split(':')[0].toLowerCase()).join(' e ')}). As ações estão desligadas: ligue `);
    p.append(el('b', '', 'Agir nas máquinas'), ' nos Ajustes, no próprio Mac.');
    return p;
  }
  const row = el('div', 'carga-limpar');
  row.append(...itens.map((l) => {
    const b = botao(l.titulo, 'carga-limpar-btn', () => on.limpar(l));
    b.append(el('span', 'carga-libera', `libera ${bytes(l.bytes)}`));
    return b;
  }), el('p', 'carga-nota', 'Cada ação pede confirmação e só aparece com "Agir nas máquinas" ligado nos Ajustes do Mac.'));
  return row;
}

/** A Máquina aberta. `on` = { encerrar(g), reiniciar(c), limpar(l), verSessoes() }. */
export function maquinaAberta(maquina, { now, on }) {
  const art = el('article', 'carga-aberta');
  art.dataset.nivel = maquina.nivel;
  const head = el('div', 'carga-aberta-head');
  head.append(swatch(maquina.nivel), el('h3', '', maquina.nome), el('span', 'carga-dim', subtitulo(maquina)), el('span', 'carga-badge', NIVEL_PALAVRA[maquina.nivel]));
  head.lastChild.dataset.nivel = maquina.nivel;
  art.append(head);
  if (maquina.nivel === 'sem-leitura') {
    art.append(el('p', 'carga-off', `Sem leitura (${maquina.erro ?? 'sem resposta'}). Última leitura: ${ha(maquina.lidoEm, now)}.`));
  }
  if (maquina.medidas) art.append(medidas(maquina, now));
  if (maquina.erroDetalhe) {
    art.append(el('p', 'carga-off', `Não consegui ler o que pesa: ${maquina.erroDetalhe}`));
    return art;
  }
  if (!maquina.pesa) {
    art.append(el('p', 'carga-faint carga-nada', 'lendo o que pesa…'));
    return art;
  }
  const acoes = maquina.acoes === true;
  if (maquina.tipo === 'mac') {
    art.append(secao('O que pesa agora', listaPesa(pesaMac(maquina.pesa.grupos, { acoes, on }))));
  } else {
    const containers = maquina.pesa.containers.map((c) => linhaPesa({
      nome: c.name,
      cpu: pct(c.cpu),
      mem: bytes(c.memBytes),
      acao: acoes ? botao('Reiniciar', 'carga-act', () => on.reiniciar(c)) : el('span'),
    }));
    if (maquina.pesa.totalContainers) art.append(secao(`Containers · ${maquina.pesa.totalContainers}`, listaPesa(containers)));
    const procs = maquina.pesa.grupos.map((g) => linhaPesa({ nome: g.nome, sub: g.n > 1 ? `${g.n} processos` : '', cpu: pct(g.cpu), mem: bytes(g.memBytes) }));
    art.append(secao('Processos', listaPesa(procs)));
  }
  art.append(secao('Limpar disco', limpar(maquina, { acoes, on })));
  return art;
}

/** Linha fechada de uma Máquina: um toque abre. */
export function maquinaFechada(maquina, onOpen) {
  const b = el('button', 'carga-linha');
  b.type = 'button';
  b.setAttribute('aria-expanded', 'false');
  b.dataset.nivel = maquina.nivel;
  const name = el('span', 'carga-linha-nome');
  name.append(el('b', '', maquina.nome), el('span', 'carga-dim', maquina.nivel === 'sem-leitura' ? `sem leitura · ${maquina.erro ?? ''}` : subtitulo(maquina)));
  b.append(swatch(maquina.nivel), name);
  const m = maquina.medidas;
  const stat = (rotulo, valor, nivel) => {
    const s = el('span', 'carga-linha-stat');
    if (nivel && nivel !== 'normal') s.dataset.nivel = nivel;
    s.append(el('span', 'carga-dim', `${rotulo} `), valor);
    return s;
  };
  if (m && maquina.nivel !== 'sem-leitura') {
    b.append(
      stat('proc.', vezes(m.cpu.ratio), m.cpu.nivel),
      stat('mem.', m.mem.freePct === null ? '?' : `${m.mem.freePct}% livre`, m.mem.nivel),
      stat('disco', bytes(m.disco.freeBytes), m.disco.nivel),
    );
  } else b.append(el('span', 'carga-linha-stat'), el('span', 'carga-linha-stat'), el('span', 'carga-linha-stat'));
  b.append(el('span', 'carga-chevron', '›'));
  b.lastChild.setAttribute('aria-hidden', 'true');
  b.addEventListener('click', () => onOpen(maquina.id));
  return b;
}
