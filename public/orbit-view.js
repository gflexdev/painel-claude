// Mapa: o céu de estrelas, o núcleo de partículas no centro (nucleo-view.js) e uma ilha por projeto em volta dele
// (ilhas.js): a elipse tracejada na cor da Situação mais urgente, o rótulo no alto e as Sessões em arco embaixo, cada
// uma com o astro (o Clawd de estrelas e o anel da Situação), as filhas e os Subagentes pendurados em quem os abriu.
// As linhas têm a cor da Situação; as de quem está rodando correm. A Sessão mais urgente com um pedido ganha o cartão Negar/Permitir ao lado
// (mapa-pedido.js). Controles embaixo, no meio: até que nível mostrar, zoom e "Caber na tela".
// Tocar numa sessão abre o detalhe.
import { SITUACOES, aparenciaDe } from './aparencia.js';
import { createApi, readToken } from './api.js';
import { astroDe, pintarAstro } from './clawd-estrelas.js';
import { el, pintarSituacao } from './format.js';
import { mapaEmIlhas, nivelGuardado, ordemDasIlhas } from './ilhas.js';
import { createPedidoDoMapa } from './mapa-pedido.js';
import { createNucleo } from './nucleo-view.js';
import { CORE_RADIUS, estrelasDoCeu, linhaDaSessao, linhaDoProjeto, linhaDoSubagente, pedidoNoMapa } from './orbit.js';
import { readPref, writePref } from './prefs.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const LEVELS_KEY = 'painel-claude-mapa-nivel';
const MIN_ZOOM = 0.15;
const MAX_ZOOM = 3;
/** Caber na tela nunca passa do tamanho do quadro: com poucos círculos o núcleo não incha. */
const FIT_MAX_ZOOM = 1;
/** Folga em volta das ilhas ao caber na tela (os nomes já ficam dentro delas). */
const FIT_MARGIN = 24;
/** Espaço da barra de controle embaixo, para o mapa não ficar por baixo dela. */
const TOOLS_SPACE = 96;
const DRAG_START = 5;
const STEP = 1.25;
const MIN_HEIGHT = 380;
const clamp = (value, min, max) => Math.min(Math.max(value, min), max);
const svg = (tag, attrs = {}) => {
  const node = document.createElementNS(SVG_NS, tag);
  Object.entries(attrs).forEach(([key, value]) => node.setAttribute(key, value));
  return node;
};

function subline(node) {
  if (node.kind === 'session') return linhaDaSessao(node.session);
  if (node.kind === 'subagente') return linhaDoSubagente(node.subagente);
  return linhaDoProjeto(node);
}

/** O que um toque faz, para quem usa leitor de tela. */
const DICA_DO_TOQUE = Object.freeze({
  session: 'Toque para abrir o detalhe.',
  subagente: 'Toque para abrir a sessão que o chamou.',
  project: 'Toque para aproximar.',
});

/** O anel das ilhas deita com a tela, até este tanto (o celular em pé fica com ele em pé). */
const ASPECTO = Object.freeze({ min: 0.75, max: 1.9, fator: 1 });
/** A órbita em volta do núcleo é deitada como a do quadro (250 × 170). */
const ORBITA_DO_NUCLEO = 1.4;
/** De onde sai o fio do núcleo até o rótulo de cada ilha (a borda da nuvem de partículas). */
const SAIDA_DO_NUCLEO = 72;
/** Quanto cada fio curva: do núcleo ao rótulo, do rótulo à Sessão e da Sessão a quem pende dela (quadro Web-Mapa). */
const CURVA = Object.freeze({ projeto: 0.12, principal: 0.18, filho: 0.12 });
/** Fio em curva suave de `de` até `ate`, puxado para o lado como no quadro. */
function fio(de, ate, curva) {
  const mx = (de.x + ate.x) / 2 + (ate.y - de.y) * curva;
  const my = (de.y + ate.y) / 2 - (ate.x - de.x) * curva;
  const fix = (n) => n.toFixed(1);
  return `M${fix(de.x)} ${fix(de.y)} Q${fix(mx)} ${fix(my)} ${fix(ate.x)} ${fix(ate.y)}`;
}
/** O fio de um item: do núcleo ao rótulo da ilha, do rótulo à Sessão principal, da Sessão a quem pende dela. */
function caminhoDo(item) {
  if (!item.parent) {
    const longe = Math.hypot(item.x, item.y) || 1;
    const saida = { x: (item.x / longe) * SAIDA_DO_NUCLEO, y: (item.y / longe) * SAIDA_DO_NUCLEO };
    return fio(saida, item, CURVA.projeto);
  }
  return fio(item.parent, item, item.parent.node.kind === 'project' ? CURVA.principal : CURVA.filho);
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
  const ilhasDoMapa = el('div', 'orbit-ilhas');
  ilhasDoMapa.setAttribute('aria-hidden', 'true');
  world.append(ilhasDoMapa, links, nucleus, orbs);

  const tools = el('div', 'orbit-tools');
  tools.setAttribute('role', 'toolbar');
  tools.setAttribute('aria-label', 'Mapa');
  tools.append(el('span', 'orbit-tools-label', 'Mostrar até'));
  const levelBox = el('div', 'orbit-levels');
  levelBox.setAttribute('role', 'group');
  levelBox.setAttribute('aria-label', 'Até que nível mostrar');
  const levelButtons = [['Projetos', 'projetos'], ['Sessões', 'sessoes'], ['Subagentes', 'subagentes']].map(([label, level]) => {
    const button = el('button', 'orbit-btn', label);
    button.type = 'button';
    button.dataset.level = level;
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
  // O zoom vai junto num grupo: quando a barra quebra, quebra entre os níveis e o zoom, nunca no meio do zoom.
  const zoomBox = el('div', 'orbit-levels orbit-zoom');
  zoomBox.append(zoomOut, zoomIn, zoomFit);
  const separador = el('span', 'orbit-tools-sep');
  tools.append(levelBox, separador, zoomBox);
  // Quebrou em duas linhas: o separador ficaria sobrando no fim da primeira.
  new ResizeObserver(() => {
    separador.hidden = false;
    separador.hidden = zoomBox.offsetTop > levelBox.offsetTop;
  }).observe(tools);
  stage.append(ceuDoMapa(), world, tools);
  const cartaoDoPedido = createPedidoDoMapa({ raiz: stage, api });

  let tree = null;
  // Guardado antes das ilhas como número (1 a 3) ou "filhas": abre no equivalente novo.
  let levels = nivelGuardado(readPref(LEVELS_KEY, 'sessoes'));
  let bounds = { minX: -400, maxX: 400, minY: -400, maxY: 400 };
  const view = { k: 1, x: 0, y: 0 };
  /** Enquanto a pessoa não mexe, o mapa se ajusta sozinho ao tamanho da tela e ao que há para mostrar. */
  let auto = true;
  let selectedId = null;
  const parts = new Map();
  const lines = new Map();
  const ilhas = new Map();
  /** O pedido do cartão e o lugar do astro dele no mapa (null quando não há o que mostrar). */
  let pedido = null;

  // ---------- zoom e arrasto ----------
  /** O cartão de pedido segue o astro da Sessão dele, em px da tela (some quando o detalhe dela está aberto). */
  function placePedido() {
    const lugar = pedido && pedido.escolha.sessao.id !== selectedId ? [pedido.item.x, pedido.item.y] : null;
    // O cartão tenta não cobrir nenhum círculo (nem o nome da própria Sessão), a legenda do núcleo nem a barra de controle.
    const legenda = nucleus.querySelector('.nucleo-legenda');
    const outros = lugar ? [...[...parts.values()].map((orb) => orb.button), ...(legenda ? [legenda] : []), tools] : [];
    cartaoDoPedido.mostrar(pedido?.escolha, lugar && {
      x: view.x + lugar[0] * view.k,
      y: view.y + lugar[1] * view.k,
      raio: pedido.item.raio * view.k,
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
    const boxWidth = bounds.maxX - bounds.minX + 2 * FIT_MARGIN;
    const boxHeight = bounds.maxY - bounds.minY + 2 * FIT_MARGIN;
    view.k = clamp(Math.min(width / boxWidth, height / boxHeight), MIN_ZOOM, FIT_MAX_ZOOM);
    view.x = esquerda + width / 2 - ((bounds.minX + bounds.maxX) / 2) * view.k;
    view.y = cima + height / 2 - ((bounds.minY + bounds.maxY) / 2) * view.k;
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

  function fillOrb(orb, item, pins) {
    const { node } = item;
    orb.item = item;
    // A cor vem da aparência: a Sessão pela dela; o projeto pela Situação mais urgente de dentro. O Subagente tem a
    // cor própria (a mesma da Linha da família), no orbit.css.
    const cores = node.kind === 'session' ? aparenciaDe(node.session) : SITUACOES[node.situacao];
    orb.button.dataset.situacao = node.kind === 'session' ? cores.situacao : node.situacao;
    if (node.kind !== 'subagente') pintarSituacao(orb.button, cores);
    orb.button.dataset.kind = node.kind;
    orb.button.dataset.depth = String(Math.min(item.depth, 4));
    orb.button.style.transform = `translate(${item.x.toFixed(1)}px, ${item.y.toFixed(1)}px)`;
    orb.button.toggleAttribute('data-pinned', node.kind === 'project' && pins.includes(node.groupKey));
    orb.button.toggleAttribute('data-selected', node.kind === 'session' && node.session.id === selectedId);
    orb.button.toggleAttribute('data-mae', node.kind === 'session' && item.mae);
    orb.name.textContent = node.kind === 'project' && node.machine ? `${node.label}, ${node.machine}` : node.label;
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
    view.x = cx - item.x * view.k;
    view.y = cy - item.y * view.k;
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
    const d = caminhoDo(item);
    if (line.d !== d) {
      line.d = d;
      line.path.setAttribute('d', d);
    }
    line.path.setAttribute('data-situacao', item.node.situacao);
    line.path.setAttribute('data-kind', item.node.kind);
    pintarSituacao(line.path, SITUACOES[item.node.situacao]);
    line.path.setAttribute('data-depth', String(Math.min(item.depth, 4)));
  }

  /** Duas órbitas, como no quadro: uma contínua logo fora do halo do núcleo e uma pontilhada passando pelas ilhas. */
  function drawRings(layout) {
    rings.replaceChildren(
      svg('ellipse', { cx: 0, cy: 0, rx: CORE_RADIUS * ORBITA_DO_NUCLEO, ry: CORE_RADIUS }),
      ...(layout.ilhas.length ? [svg('ellipse', { cx: 0, cy: 0, rx: layout.anel.rx.toFixed(1), ry: layout.anel.ry.toFixed(1) })] : []),
    );
  }

  /** A elipse tracejada de cada ilha, na cor da Situação mais urgente do projeto; desliza junto com as Sessões. */
  function drawIlhas(layout) {
    const vistas = new Set(layout.ilhas.map((ilha) => ilha.id));
    layout.ilhas.forEach((ilha) => {
      const forma = ilhas.get(ilha.id) ?? (() => {
        const nova = el('div', 'orbit-ilha');
        ilhasDoMapa.append(nova);
        ilhas.set(ilha.id, nova);
        return nova;
      })();
      pintarSituacao(forma, SITUACOES[ilha.node.situacao]);
      forma.style.width = `${(2 * ilha.rx).toFixed(1)}px`;
      forma.style.height = `${(2 * ilha.ry).toFixed(1)}px`;
      forma.style.transform = `translate(${(ilha.x - ilha.rx).toFixed(1)}px, ${(ilha.y - ilha.ry).toFixed(1)}px)`;
    });
    [...ilhas.keys()].filter((id) => !vistas.has(id)).forEach((id) => { ilhas.get(id).remove(); ilhas.delete(id); });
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
    // O anel das ilhas deita como a tela (o que sobra fora do trilho, das pílulas e da barra de controle).
    const box = stage.getBoundingClientRect();
    const livre = [box.width - folga('--mapa-folga-esquerda'), box.height - folga('--mapa-folga-cima') - TOOLS_SPACE];
    const aspecto = livre[0] > 0 && livre[1] > 0 ? clamp((livre[0] / livre[1]) * ASPECTO.fator, ASPECTO.min, ASPECTO.max) : 1;
    // Projetos fixados (o mesmo pino dos Quadros) vêm primeiro e ficam em destaque.
    const pins = pinned();
    const ordered = { ...tree, children: ordemDasIlhas(tree.children, pins) };
    const layout = mapaEmIlhas(ordered, { nivel: levels, aspecto });
    // A caixa de todas as ilhas e do núcleo: é o que "Caber na tela" enquadra.
    bounds = layout.limites;
    const shown = new Set(layout.itens.map((item) => item.id));
    // No centro, o núcleo de partículas nas cores das Sessões; o brilho em volta, na cor da mais urgente.
    pintarSituacao(nucleus, SITUACOES[tree.situacao]);
    nucleo.mostrar(tree.sessions);
    levelButtons.forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.level === levels)));
    drawRings(layout);
    drawIlhas(layout);
    layout.itens.forEach((item) => {
      fillOrb(parts.get(item.id) ?? createOrb(item.id), item, pins);
      drawLine(item);
    });
    // O cartão de pedido: da Sessão mais urgente que está à vista no nível escolhido.
    const lugares = new Map(layout.itens.filter((item) => item.node.kind === 'session').map((item) => [item.node.session.id, item]));
    const escolha = pedidoNoMapa(tree.sessions.filter((session) => lugares.has(session.id)));
    const lugar = escolha && lugares.get(escolha.sessao.id);
    pedido = lugar ? { escolha, item: lugar } : null;
    [...parts.keys()].filter((id) => !shown.has(id)).forEach((id) => { parts.get(id).button.remove(); parts.delete(id); });
    [...lines.keys()].filter((id) => !shown.has(id)).forEach((id) => { lines.get(id).path.remove(); lines.delete(id); });
    if (auto) fit(); else applyView();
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
