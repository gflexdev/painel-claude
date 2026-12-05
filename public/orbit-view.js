// Mapa: o céu de estrelas, o núcleo de partículas no centro (nucleo-view.js), os projetos em volta e as Sessões em
// órbita em volta do projeto, cada uma com o astro (o Clawd de estrelas e o anel da Situação). As linhas têm a cor da
// Situação; as de quem está rodando correm. A Sessão mais urgente com um pedido ganha o cartão Negar/Permitir ao lado
// (mapa-pedido.js). Controles embaixo, no meio: até que nível mostrar, zoom e "Caber na tela".
// Tocar numa sessão abre o detalhe.
import { SITUACOES, aparenciaDe } from './aparencia.js';
import { createApi, readToken } from './api.js';
import { astroDe, pintarAstro } from './clawd-estrelas.js';
import { el, pintarSituacao } from './format.js';
import { createPedidoDoMapa } from './mapa-pedido.js';
import { createNucleo } from './nucleo-view.js';
import { ALL_LEVELS, CORE_RADIUS, LEVELS, estrelasDoCeu, linhaDaSessao, linhaDoSubagente, pedidoNoMapa, radialLayout, resumoDoGrupo } from './orbit.js';
import { readPref, writePref } from './prefs.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const LEVELS_KEY = 'painel-claude-mapa-nivel';
const MIN_ZOOM = 0.15;
const MAX_ZOOM = 3;
/** Caber na tela nunca passa do tamanho do quadro: com poucos círculos o núcleo não incha. */
const FIT_MAX_ZOOM = 1;
/** Folga em volta do que existe ao caber na tela: dos lados, o meio do nome (150 px); embaixo, o nome e a linha. */
const FIT_MARGIN = Object.freeze({ lado: 90, cima: 50, baixo: 90 });
/** Espaço da barra de controle embaixo, para o mapa não ficar por baixo dela. */
const TOOLS_SPACE = 96;
const DRAG_START = 5;
const STEP = 1.25;
const MIN_HEIGHT = 380;
/** Raio do astro de uma Sessão no Mapa (58 px; 46 nas filhas e netas; 66 em quem tem filhas à vista), em px do mapa. */
const RAIO_DO_ASTRO = Object.freeze({ sessao: 29, filha: 23, mae: 33 });
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const clamp = (value, min, max) => Math.min(Math.max(value, min), max);
const svg = (tag, attrs = {}) => {
  const node = document.createElementNS(SVG_NS, tag);
  Object.entries(attrs).forEach(([key, value]) => node.setAttribute(key, value));
  return node;
};

function subline(node) {
  if (node.kind === 'session') return linhaDaSessao(node.session);
  if (node.kind === 'subagente') return linhaDoSubagente(node.subagente);
  // Projeto: as duas Situações mais urgentes.
  return resumoDoGrupo(node) || plural(node.total, 'sessão', 'sessões');
}

/** O que um toque faz, para quem usa leitor de tela. */
const DICA_DO_TOQUE = Object.freeze({
  session: 'Toque para abrir o detalhe.',
  subagente: 'Toque para abrir a sessão que o chamou.',
  project: 'Toque para aproximar.',
});

/**
 * Em tela larga o leque vira uma elipse deitada, como as órbitas do quadro: `wide` estica na largura e `tall`
 * achata na altura (os dois 1 = círculo, no celular em pé).
 */
let wide = 1;
let tall = 1;
/** Elipse mais deitada que isso não ajuda: os projetos dos lados ficam longe demais. */
const MAX_DEITADA = 1.9;
/** Quanto a altura encolhe quando a tela é larga (o núcleo e a legenda embaixo dele ainda cabem por dentro). */
const ACHATADA = 0.8;
/** A órbita em volta do núcleo é deitada como a do quadro (250 × 170). */
const ORBITA_DO_NUCLEO = 1.4;
/** O anel dos projetos achata só metade: a pílula de baixo não encosta na legenda do núcleo. */
const altura = (depth) => (depth === 1 ? (1 + tall) / 2 : tall);
const polar = (angle, r, depth) => [r * Math.cos(angle) * wide, r * Math.sin(angle) * altura(depth)];
/** Onde um círculo fica no mundo do Mapa (px do mapa, já na elipse). */
const lugarDe = (item) => [item.x * wide, item.y * altura(item.depth)];
/** Curva do pai (ou do núcleo) até o filho, que sai e chega "em pé" em relação ao centro, como galhos. */
function branchPath(item) {
  const from = item.parent ?? { angle: item.angle, r: 0, depth: 0 };
  const mid = (from.r + item.r) / 2;
  const [x1, y1] = item.parent ? lugarDe(item.parent) : polar(from.angle, 72, 0);
  const [c1x, c1y] = polar(from.angle, mid, item.depth);
  const [c2x, c2y] = polar(item.angle, mid, item.depth);
  const [x2, y2] = lugarDe(item);
  const fix = (n) => n.toFixed(1);
  return `M${fix(x1)} ${fix(y1)} C${fix(c1x)} ${fix(c1y)} ${fix(c2x)} ${fix(c2y)} ${fix(x2)} ${fix(y2)}`;
}

/** Põe no lugar o astro na aparência dada: desenha uma vez e depois só repinta (anel, cor e pose). */
function mostrarAstro(lugar, aparencia) {
  const atual = lugar.querySelector('.astro');
  if (atual) pintarAstro(atual, aparencia);
  else lugar.replaceChildren(astroDe(aparencia));
}

/** O céu parado atrás do mapa: estrelas que cintilam (só opacidade), sempre as mesmas. */
function ceuDoMapa() {
  const ceu = el('div', 'orbit-ceu');
  ceu.setAttribute('aria-hidden', 'true');
  ceu.append(...estrelasDoCeu().map(({ x, y, r, atraso }) => {
    const estrela = el('span', 'orbit-estrela');
    estrela.style.cssText = `left:${x}%;top:${y}%;width:${r}px;height:${r}px;animation-delay:${atraso}s`;
    return estrela;
  }));
  return ceu;
}

/**
 * @param {{ stage: HTMLElement, onOpenSession: (session: object) => void, pinned: () => string[],
 *   api?: { post: (caminho: string, corpo: object) => Promise<unknown> } }} options
 *   `api` responde o cartão de pedido; sem ela, usa o mesmo token guardado pelo app.
 */
export function createOrbit({ stage, onOpenSession, pinned = () => [], api = createApi(readToken) }) {
  const world = el('div', 'orbit-world');
  const links = svg('svg', { class: 'orbit-links', 'aria-hidden': 'true' });
  const rings = svg('g', { class: 'orbit-orbitas' });
  links.append(rings);
  const nucleus = el('div', 'orbit-core');
  nucleus.setAttribute('role', 'img');
  const nucleo = createNucleo({ raiz: nucleus });
  const orbs = el('div', 'orbit-orbs');
  world.append(links, nucleus, orbs);

  const tools = el('div', 'orbit-tools');
  tools.setAttribute('role', 'toolbar');
  tools.setAttribute('aria-label', 'Mapa');
  tools.append(el('span', 'orbit-tools-label', 'Mostrar até'));
  const levelBox = el('div', 'orbit-levels');
  levelBox.setAttribute('role', 'group');
  levelBox.setAttribute('aria-label', 'Até que nível mostrar');
  // No celular o último nível fica só "Filhas" (o resto do nome continua para o leitor de tela).
  const levelButtons = [['Projetos', LEVELS.projetos], ['Sessões', LEVELS.sessoes], ['Filhas', LEVELS.filhas, ' e subagentes']].map(([label, level, mais]) => {
    const button = el('button', 'orbit-btn', label);
    if (mais) button.append(el('span', 'orbit-btn-mais', mais));
    button.type = 'button';
    button.dataset.level = String(level);
    button.addEventListener('click', () => setLevels(level));
    levelBox.append(button);
    return button;
  });
  const zoomOut = el('button', 'orbit-btn', '−');
  const zoomIn = el('button', 'orbit-btn', '+');
  const zoomFit = el('button', 'orbit-btn', 'Caber na tela');
  [zoomOut, zoomIn, zoomFit].forEach((button) => { button.type = 'button'; });
  zoomOut.setAttribute('aria-label', 'Diminuir o zoom');
  zoomIn.setAttribute('aria-label', 'Aumentar o zoom');
  tools.append(levelBox, el('span', 'orbit-tools-sep'), zoomOut, zoomIn, zoomFit);
  stage.append(ceuDoMapa(), world, tools);
  const cartaoDoPedido = createPedidoDoMapa({ raiz: stage, api });

  let tree = null;
  const storedLevel = Number(readPref(LEVELS_KEY, LEVELS.sessoes));
  let levels = storedLevel >= 1 && storedLevel <= ALL_LEVELS ? storedLevel : LEVELS.sessoes;
  let bounds = { minX: -400, maxX: 400, minY: -400, maxY: 400 };
  const view = { k: 1, x: 0, y: 0 };
  /** Enquanto a pessoa não mexe, o mapa se ajusta sozinho ao tamanho da tela e ao que há para mostrar. */
  let auto = true;
  let selectedId = null;
  const parts = new Map();
  const lines = new Map();
  /** O pedido do cartão e o lugar do astro dele no mapa (null quando não há o que mostrar). */
  let pedido = null;

  // ---------- zoom e arrasto ----------
  /** O cartão de pedido segue o astro da Sessão dele, em px da tela (some quando o detalhe dela está aberto). */
  function placePedido() {
    const lugar = pedido && pedido.escolha.sessao.id !== selectedId ? lugarDe(pedido.item) : null;
    // O cartão tenta não cobrir nenhum círculo (nem o nome da própria Sessão) nem a barra de controle.
    const outros = lugar ? [...[...parts.values()].map((orb) => orb.button), tools] : [];
    cartaoDoPedido.mostrar(pedido?.escolha, lugar && {
      x: view.x + lugar[0] * view.k,
      y: view.y + lugar[1] * view.k,
      raio: pedido.raio * view.k,
    }, outros);
  }
  const applyView = () => {
    world.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.k})`;
    placePedido();
  };
  /** Folgas que a casca reserva no palco (o trilho à esquerda, as pílulas no alto), em px; sem elas, 0. */
  const folga = (nome) => parseFloat(getComputedStyle(stage).getPropertyValue(nome)) || 0;
  function fit() {
    const box = stage.getBoundingClientRect();
    if (!box.width || !box.height) return;
    const esquerda = folga('--mapa-folga-esquerda');
    const cima = folga('--mapa-folga-cima');
    const width = box.width - esquerda;
    const height = box.height - cima - TOOLS_SPACE;
    const boxWidth = bounds.maxX - bounds.minX + 2 * FIT_MARGIN.lado;
    const boxHeight = bounds.maxY - bounds.minY + FIT_MARGIN.cima + FIT_MARGIN.baixo;
    view.k = clamp(Math.min(width / boxWidth, height / boxHeight), MIN_ZOOM, FIT_MAX_ZOOM);
    view.x = esquerda + width / 2 - ((bounds.minX + bounds.maxX) / 2) * view.k;
    view.y = cima + height / 2 - ((bounds.minY + bounds.maxY) / 2 + (FIT_MARGIN.baixo - FIT_MARGIN.cima) / 2) * view.k;
    auto = true;
    applyView();
  }
  function zoomAt(cx, cy, factor) {
    const next = clamp(view.k * factor, MIN_ZOOM, MAX_ZOOM);
    view.x = cx - (cx - view.x) * (next / view.k);
    view.y = cy - (cy - view.y) * (next / view.k);
    view.k = next;
    auto = false;
    applyView();
  }
  const middle = () => { const box = stage.getBoundingClientRect(); return [box.width / 2, box.height / 2]; };
  const local = (event) => { const box = stage.getBoundingClientRect(); return [event.clientX - box.left, event.clientY - box.top]; };

  stage.addEventListener('wheel', (event) => {
    event.preventDefault();
    const [cx, cy] = local(event);
    // Pinça do trackpad chega como roda + ctrl; dois dedos arrastando, como rolagem miúda (move o mapa).
    if (event.ctrlKey || event.metaKey || event.deltaMode !== 0) {
      zoomAt(cx, cy, Math.exp(-(event.deltaMode !== 0 ? event.deltaY * 16 : event.deltaY) * 0.01));
      return;
    }
    view.x -= event.deltaX;
    view.y -= event.deltaY;
    auto = false;
    applyView();
  }, { passive: false });

  const pointers = new Map();
  let drag = null;
  let pinch = null;
  let dragged = false;
  stage.addEventListener('pointerdown', (event) => {
    if (event.target.closest('.orbit-tools')) return;
    pointers.set(event.pointerId, local(event));
    if (pointers.size === 1) { drag = { at: local(event), moved: false }; dragged = false; }
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      pinch = { distance: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1 };
      drag = null;
    }
  });
  stage.addEventListener('pointermove', (event) => {
    if (!pointers.has(event.pointerId)) return;
    const now = local(event);
    pointers.set(event.pointerId, now);
    if (pinch && pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const distance = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1;
      zoomAt((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, distance / pinch.distance);
      pinch.distance = distance;
      dragged = true;
      return;
    }
    if (!drag) return;
    const dx = now[0] - drag.at[0];
    const dy = now[1] - drag.at[1];
    if (!drag.moved && Math.hypot(dx, dy) < DRAG_START) return;
    if (!drag.moved) {
      drag.moved = true;
      dragged = true;
      stage.setPointerCapture(event.pointerId);
      stage.setAttribute('data-dragging', '');
    }
    view.x += dx;
    view.y += dy;
    drag.at = now;
    auto = false;
    applyView();
  });
  const release = (event) => {
    pointers.delete(event.pointerId);
    if (pointers.size < 2) pinch = null;
    if (!pointers.size) { drag = null; stage.removeAttribute('data-dragging'); }
  };
  stage.addEventListener('pointerup', release);
  stage.addEventListener('pointercancel', release);
  // Soltar depois de arrastar não conta como toque num círculo.
  stage.addEventListener('click', (event) => {
    if (!dragged) return;
    dragged = false;
    event.stopPropagation();
    event.preventDefault();
  }, true);

  // Os círculos deslizam até o lugar novo (600 ms): quando chegam, o cartão de pedido confere de novo o que cobre.
  orbs.addEventListener('transitionend', (event) => { if (event.propertyName === 'transform') placePedido(); });
  zoomIn.addEventListener('click', () => zoomAt(...middle(), STEP));
  zoomOut.addEventListener('click', () => zoomAt(...middle(), 1 / STEP));
  zoomFit.addEventListener('click', fit);
  new ResizeObserver(() => { if (tree && !stage.hidden) render(tree); }).observe(stage);
  window.addEventListener('resize', () => { if (tree && !stage.hidden) render(tree); });

  // ---------- círculos ----------
  function setLevels(next) {
    levels = next;
    writePref(LEVELS_KEY, next);
    auto = true;
    if (tree) render(tree);
  }

  function createOrb(id) {
    const button = el('button', 'orb');
    button.type = 'button';
    const disc = el('span', 'orb-disc');
    const face = el('span', 'orb-face');
    disc.append(face);
    const label = el('span', 'orb-label');
    const name = el('b', 'orb-name');
    const sub = el('span', 'orb-sub');
    label.append(name, sub);
    button.append(disc, label);
    const orb = { button, face, name, sub, item: null };
    button.addEventListener('click', () => activate(orb.item));
    parts.set(id, orb);
    orbs.append(button);
    return orb;
  }

  function fillOrb(orb, item, pins, mothers) {
    const { node } = item;
    orb.item = item;
    // A cor vem da aparência: a Sessão pela dela; o projeto pela Situação mais urgente de dentro. O Subagente tem a
    // cor própria (a mesma da Linha da família), no orbit.css.
    const cores = node.kind === 'session' ? aparenciaDe(node.session) : SITUACOES[node.situacao];
    orb.button.dataset.situacao = node.kind === 'session' ? cores.situacao : node.situacao;
    if (node.kind !== 'subagente') pintarSituacao(orb.button, cores);
    orb.button.dataset.kind = node.kind;
    orb.button.dataset.depth = String(Math.min(item.depth, 4));
    const [x, y] = lugarDe(item);
    orb.button.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    orb.button.toggleAttribute('data-pinned', node.kind === 'project' && pins.includes(node.groupKey));
    orb.button.toggleAttribute('data-selected', node.kind === 'session' && node.session.id === selectedId);
    orb.button.toggleAttribute('data-mae', node.kind === 'session' && mothers.has(item.id));
    orb.name.textContent = node.kind === 'project' && node.machine ? `${node.label} · ${node.machine}` : node.label;
    orb.sub.textContent = subline(node);
    const quem = node.kind === 'subagente' ? `Subagente ${node.label}` : node.label;
    orb.button.setAttribute('aria-label', `${quem}: ${orb.sub.textContent}. ${DICA_DO_TOQUE[node.kind]}`);
    if (node.kind === 'session') mostrarAstro(orb.face, cores);
    else orb.face.replaceChildren();
  }

  /** Sessão: abre o detalhe (o Subagente abre o da Sessão que o chamou). Projeto: aproxima o mapa nele. */
  function activate(item) {
    if (!item) return;
    if (item.node.kind !== 'project') { onOpenSession(item.node.session); return; }
    const [cx, cy] = middle();
    view.k = clamp(Math.max(view.k, 1.1), MIN_ZOOM, MAX_ZOOM);
    const [x, y] = lugarDe(item);
    view.x = cx - x * view.k;
    view.y = cy - y * view.k;
    auto = false;
    applyView();
  }

  function drawLine(item) {
    const line = lines.get(item.id) ?? (() => {
      const path = svg('path');
      links.append(path);
      const created = { path, d: '' };
      lines.set(item.id, created);
      return created;
    })();
    const d = branchPath(item);
    if (line.d !== d) {
      line.d = d;
      line.path.setAttribute('d', d);
    }
    line.path.setAttribute('data-situacao', item.node.situacao);
    line.path.setAttribute('data-kind', item.node.kind);
    pintarSituacao(line.path, SITUACOES[item.node.situacao]);
    line.path.setAttribute('data-depth', String(Math.min(item.depth, 4)));
  }

  /**
   * Duas órbitas, como no quadro: uma contínua logo fora do halo do núcleo (que não achata, como o núcleo) e uma
   * pontilhada no anel dos projetos.
   */
  function drawRings(layout) {
    const projetos = [...new Set(layout.nodes.filter((n) => n.depth === 1).map((n) => Math.round(n.r)))];
    rings.replaceChildren(
      svg('ellipse', { cx: 0, cy: 0, rx: CORE_RADIUS * ORBITA_DO_NUCLEO, ry: CORE_RADIUS }),
      ...projetos.map((r) => svg('ellipse', { cx: 0, cy: 0, rx: (r * wide).toFixed(1), ry: (r * altura(1)).toFixed(1) })),
    );
  }

  /** O mapa ocupa o que sobra da tela abaixo dele (a barra de uso muda de altura). */
  function fitHeight() {
    const top = stage.getBoundingClientRect().top;
    const height = `${Math.max(MIN_HEIGHT, Math.round(window.innerHeight - top - 20))}px`;
    if (stage.style.height !== height) stage.style.height = height;
  }

  function render(nextTree) {
    tree = nextTree;
    fitHeight();
    const box = stage.getBoundingClientRect();
    const deitada = box.height > TOOLS_SPACE ? clamp(box.width / (box.height - TOOLS_SPACE), 1, MAX_DEITADA) : 1;
    tall = deitada > 1.2 ? ACHATADA : 1;
    wide = deitada * tall;
    // Projetos fixados (o mesmo pino dos quadros) vêm primeiro, a partir do alto, e ficam em destaque.
    const pins = pinned();
    const rank = (node) => { const at = pins.indexOf(node.groupKey); return at === -1 ? pins.length : at; };
    const ordered = {
      ...tree,
      children: tree.children.map((node, order) => ({ node, order }))
        .sort((a, b) => rank(a.node) - rank(b.node) || a.order - b.order).map(({ node }) => node),
    };
    const layout = radialLayout(ordered, levels);
    // Caixa do que existe, já na elipse, com o núcleo (que não achata) no meio: é o que "Caber na tela" enquadra.
    bounds = layout.nodes.reduce((box, item) => {
      const [x, y] = lugarDe(item);
      return { minX: Math.min(box.minX, x), maxX: Math.max(box.maxX, x), minY: Math.min(box.minY, y), maxY: Math.max(box.maxY, y) };
    }, { minX: -CORE_RADIUS, maxX: CORE_RADIUS, minY: -CORE_RADIUS, maxY: CORE_RADIUS });
    const shown = new Set(layout.nodes.map((item) => item.id));
    // Sessões com filhas à vista: o astro delas é maior.
    const mothers = new Set(layout.nodes.filter((item) => item.depth > 2).map((item) => item.parent.id));
    // No centro, o núcleo de partículas nas cores das Sessões; o brilho em volta, na cor da mais urgente.
    pintarSituacao(nucleus, SITUACOES[tree.situacao]);
    nucleo.mostrar(tree.sessions);
    levelButtons.forEach((button) => button.setAttribute('aria-pressed', String(Number(button.dataset.level) === levels)));
    drawRings(layout);
    layout.nodes.forEach((item) => {
      fillOrb(parts.get(item.id) ?? createOrb(item.id), item, pins, mothers);
      drawLine(item);
    });
    // O cartão de pedido: da Sessão mais urgente que está à vista no nível escolhido.
    const lugares = new Map(layout.nodes.filter((item) => item.node.kind === 'session').map((item) => [item.node.session.id, item]));
    const escolha = pedidoNoMapa(tree.sessions.filter((session) => lugares.has(session.id)));
    const lugar = escolha && lugares.get(escolha.sessao.id);
    pedido = lugar ? { escolha, item: lugar, raio: raioDoAstro(lugar, mothers) } : null;
    [...parts.keys()].filter((id) => !shown.has(id)).forEach((id) => { parts.get(id).button.remove(); parts.delete(id); });
    [...lines.keys()].filter((id) => !shown.has(id)).forEach((id) => { lines.get(id).path.remove(); lines.delete(id); });
    if (auto) fit(); else applyView();
  }

  function raioDoAstro(item, mothers) {
    if (mothers.has(item.id)) return RAIO_DO_ASTRO.mae;
    return item.depth >= 3 ? RAIO_DO_ASTRO.filha : RAIO_DO_ASTRO.sessao;
  }

  return {
    render,
    /** Marca a sessão aberta no painel lateral. */
    select(id) {
      selectedId = id;
      parts.forEach((orb) => orb.button.toggleAttribute('data-selected', orb.item?.node.kind === 'session' && orb.item.node.session.id === id));
      placePedido();
    },
    /** O mapa saiu da tela: o núcleo para de animar (as outras animações são de CSS e param com o display none). */
    pause() { nucleo.pausar(); },
  };
}
