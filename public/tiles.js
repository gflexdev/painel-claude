// O cartão de uma Sessão nos Quadros (quadro "Web · Quadros"): o Clawd de estrelas no anel da Situação, o nome e
// "opus 5.5, 182 mil tokens", a frase do que ela faz agora e a ação na cor da Situação com o tempo.
// A família fechada é UM cartão (o da principal, com "Com 2 filhas e 1 subagente Explore"); aberta, cada membro tem o seu.
// Os textos vêm de cartao.js; a cor, o anel e a pose, de aparencia.js.
import { aparenciaDe } from './aparencia.js';
import { acaoDoCartao, fazendoAgora, fraseDaFamilia, metaDoCartao, vozDaFamilia } from './cartao.js';
import { astroDe, pintarAstro } from './clawd-estrelas.js';
import { el, marcaNova, pintarSituacao } from './format.js';
import { tempoCurto } from './linha-sessao.js';

/** Uma marca do canto de cima (vigiada, agendada): o texto vai no aria-label do cartão, a dica no title. */
function marca(classe, simbolo, dica) {
  const node = el('span', classe, simbolo);
  node.setAttribute('aria-hidden', 'true');
  node.title = dica;
  return node;
}

/**
 * @param {{ serverNow: () => number, onClick: (tile: object) => void }} options
 */
export function createTiles({ serverNow, onClick }) {
  const tiles = new Map();

  function createTile(session) {
    const button = marcaNova(el('button', 'tile'));
    button.type = 'button';
    const topo = el('div', 'tile-topo');
    const bot = el('div', 'bot');
    const texto = el('div', 'tile-texto');
    const lineage = el('span', 'lineage');
    const name = el('h2', 'name');
    const project = el('span', 'project');
    texto.append(lineage, name, project);
    const marcas = el('span', 'tile-marcas');
    topo.append(bot, texto, marcas);
    const detailLine = el('p', 'detail-line');
    const statusLine = el('div', 'status-line');
    const word = el('span', 'status-word');
    const time = el('span', 'elapsed');
    statusLine.append(word, time);
    button.append(topo, detailLine, statusLine);
    const tile = {
      id: session.id, session, button, bot, lineage, name, project, marcas, detail: detailLine, word, time,
      astro: null, closedFamily: false, voz: session, frase: null,
    };
    button.addEventListener('click', () => onClick(tile));
    return tile;
  }

  /** Cor e ação do cartão: as da `voz` (a própria Sessão, ou o membro mais urgente da família fechada). */
  function pintar(tile, session, voz) {
    const aparencia = aparenciaDe(session);
    if (tile.astro) pintarAstro(tile.astro, aparencia);
    else {
      tile.astro = astroDe(aparencia);
      tile.bot.replaceChildren(tile.astro);
    }
    const daVoz = voz === session ? aparencia : aparenciaDe(voz);
    pintarSituacao(tile.button, daVoz);
    tile.button.dataset.situacao = daVoz.situacao;
    tile.button.dataset.status = voz.status;
    tile.button.toggleAttribute('data-stale', voz.stale === true);
  }

  /** O texto que muda com o relógio: a frase (o "Sem sinal há") e o tempo na Situação. */
  function atualizarTempo(tile) {
    const agora = serverNow();
    tile.detail.textContent = tile.frase ?? fazendoAgora(tile.session, agora);
    tile.time.textContent = tempoCurto(tile.voz.since, agora);
  }

  function rotular(tile) {
    const { session, voz } = tile;
    const extra = `${session.watched ? ', vigiada' : ''}${session.scheduled ? ', tarefa agendada' : ''}`;
    const quem = voz === session ? '' : ` (${voz.name})`;
    tile.button.setAttribute('aria-label', `${session.name}: ${tile.word.textContent}${quem}. ${tile.detail.textContent}${extra}`);
  }

  function updateTile(tile, session) {
    tile.session = session;
    tile.voz = session;
    tile.frase = null;
    pintar(tile, session, session);
    tile.name.textContent = session.name;
    tile.project.textContent = metaDoCartao(session);
    tile.project.hidden = !tile.project.textContent;
    tile.marcas.replaceChildren(
      ...(session.scheduled ? [marca('scheduled-mark', '⏱', 'Sessão de uma tarefa agendada do app do Claude')] : []),
      ...(session.watched ? [marca('watched-mark', '◉', 'Sessão vigiada')] : []),
    );
    tile.button.toggleAttribute('data-watched', session.watched === true);
    tile.button.toggleAttribute('data-remote', Boolean(session.machine));
    tile.lineage.textContent = '';
    tile.lineage.hidden = true;
    tile.button.toggleAttribute('data-child', Boolean(session.parentId));
    tile.word.textContent = acaoDoCartao(session);
    atualizarTempo(tile);
    rotular(tile);
  }

  /** O tile da sessão (cria na primeira vez) já atualizado; `seen` junta quem apareceu neste desenho. */
  function tileFor(session, seen) {
    seen.add(session.id);
    const tile = tiles.get(session.id) ?? createTile(session);
    tiles.set(session.id, tile);
    updateTile(tile, session);
    return tile;
  }

  /**
   * Como o cartão aparece: 'single' (solto), 'closed' (a família fechada num cartão só, com a frase dela e a cor
   * de quem mais precisa de você) ou 'member' (dentro da família aberta: o papel em cima do nome).
   * @param {{ session: object, level: number }[]} members os membros da família (closed e member)
   */
  function setMode(tile, session, mode, members = []) {
    tile.closedFamily = mode === 'closed';
    tile.button.toggleAttribute('data-family', mode === 'closed');
    tile.button.toggleAttribute('data-member', mode === 'member');
    if (mode === 'closed') {
      tile.button.setAttribute('aria-expanded', 'false');
      tile.voz = vozDaFamilia(members);
      tile.frase = fraseDaFamilia(members);
      pintar(tile, session, tile.voz);
      tile.word.textContent = acaoDoCartao(tile.voz);
      atualizarTempo(tile);
      rotular(tile);
      tile.button.setAttribute('aria-label', `${tile.button.getAttribute('aria-label')}. Família com ${members.length} sessões: toque para abrir.`);
    } else tile.button.removeAttribute('aria-expanded');

    if (mode === 'member') {
      tile.lineage.textContent = session.parentId ? 'Sessão filha' : 'Sessão principal';
      tile.lineage.hidden = false;
    }
  }

  return {
    tileFor,
    setMode,
    /** Esquece (e tira da tela) quem não apareceu no último desenho. */
    prune(seen) {
      [...tiles.keys()].filter((id) => !seen.has(id)).forEach((id) => {
        tiles.get(id).button.remove();
        tiles.delete(id);
      });
    },
    /** A cada segundo: o tempo na Situação e o "Sem sinal há". */
    atualizarTempos: () => tiles.forEach(atualizarTempo),
    /** Marca o tile da sessão aberta no painel lateral. */
    select: (id) => tiles.forEach((tile, tileId) => tile.button.toggleAttribute('data-selected', tileId === id)),
  };
}
