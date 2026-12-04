// Detalhe de uma sessão: resumo, números, o cartão de pedido (permissão, plano ou pergunta), as ações e a
// mensagem para a sessão. Em tela larga (≥ 900 px) abre como painel lateral, com a grade visível ao lado;
// no celular, como folha de baixo.
import { aparenciaDe } from './aparencia.js';
import { astroDe, pintarAstro } from './clawd-estrelas.js';
import { ACTIVITY_WORD, STATUS_WORD, el, elapsed } from './format.js';
import { cabecaDoPedido, contextoDe, linhaDaSessao, midiaDoTopo, rotuloDoResponder, tipoDaFolha } from './detalhe-topo.js';
import { renderMarkdown } from './markdown.js';
import { fillAgents, fillLinks } from './detail-links.js';
import { createChatBox } from './detail-chat.js';
import { setupSheetDrag, setupSheetResize } from './sheet-resize.js';
import { createDetailActions } from './session-actions.js';

const REFRESH_AFTER_DECISION_MS = 1500;
const REQUEST_COPY = Object.freeze({
  permission: { allow: 'Permitir', deny: 'Negar', done: '✓ Permitido. O Claude segue.', mac: 'O pedido também está aberto no Mac. Vale a primeira resposta.' },
  plan: { allow: 'Aprovar plano', deny: 'Recusar', done: '✓ Plano aprovado.', mac: 'O plano também está aberto no Mac. Vale a primeira resposta.' },
  question: { allow: 'Responder', deny: 'Dispensar', done: '✓ Resposta enviada.', mac: 'A pergunta também está aberta no Mac. Vale a primeira resposta.' },
});

const $ = (id) => document.getElementById(id);
const WIDE = '(min-width: 900px)';
/** Abaixo da tela larga o detalhe é folha de baixo, que se arrasta (#58). */
const FOLHA = '(max-width: 899px)';

/**
 * @param {object} options api, serverNow, sessions (lista do snapshot), features (Ajustes do snapshot),
 *   launcher (janela "Nova sessão") e onOpenChange(id | null), avisado quando abre ou fecha.
 */
export function createDetail({
  api, serverNow, sessions = () => [], features = () => ({}), launcher, onOpenChange = () => {},
}) {
  const dialog = $('detail');
  setupSheetResize($('detail-resize'));
  const folha = setupSheetDrag({ folha: dialog, alcas: [dialog.querySelector('.sheet-grip'), dialog.querySelector('.detail-head')], midia: FOLHA });
  const comoFolha = window.matchMedia(FOLHA);
  let openId = null;
  let shown = null;
  let deciding = false;
  let picks = {};
  /** Situação mostrada por último: quando muda (ex.: terminou o turno), o detalhe relê a resposta. */
  let shownStatus = null;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  /** Sessão do último loop pintado: ligar ou desligar o movimento reduzido repinta o topo dela. */
  let lastLoopSession = null;
  /** Relógio da cabeça do pedido ("esperando há 32s"), ligado só enquanto há pedido na tela. */
  let requestClock = null;
  const chatBox = createChatBox({ api, sessionId: () => openId, onSent: () => open(openId) });
  const actions = createDetailActions({
    api,
    launcher,
    features,
    sessionId: () => openId,
    // Fechada ou apagada, a sessão sai da tela: o detalhe fecha junto. Arquivar só relê.
    onDone: (action) => { if (action === 'close' || action === 'remove') setTimeout(close, 900); else open(openId); },
  });
  const fillControls = (data) => {
    chatBox.fill(data, features()?.chat === true);
    actions.fill(data);
  };

  const statusLine = (data) => {
    const word = STATUS_WORD[data.status] ?? data.status;
    const doing = data.status === 'working' && data.activity ? ` · ${ACTIVITY_WORD[data.activity] ?? ''}` : '';
    const since = elapsed(data.since, serverNow());
    return `${word}${doing} ${since === 'agora' ? 'agora' : `há ${since}`} — ${data.detail}`;
  };

  /** O Clawd de estrelas no topo: desenhado uma vez, depois só muda de Situação. */
  function paintClawd(aparencia) {
    const slot = $('detail-bot');
    const astro = slot.querySelector('.astro');
    if (astro) pintarAstro(astro, aparencia);
    else slot.replaceChildren(astroDe(aparencia));
    dialog.style.setProperty('--sit', aparencia.cor);
    dialog.style.setProperty('--sit-texto', aparencia.corTexto);
    dialog.dataset.situacao = aparencia.situacao;
  }

  /**
   * O loop da Situação no topo. Só troca de arquivo quando a Situação muda (o src muda): outro snapshot da mesma
   * Situação não recomeça o vídeo. Movimento reduzido mostra a arte parada.
   */
  function paintLoop(sessao) {
    lastLoopSession = sessao;
    const midia = midiaDoTopo(sessao, { movimentoReduzido: reducedMotion.matches });
    const slot = $('detail-loop');
    if (slot.dataset.src === midia.src) return;
    slot.dataset.src = midia.src;
    if (midia.tipo === 'imagem') {
      const img = el('img');
      img.alt = '';
      img.decoding = 'async';
      img.src = midia.src;
      slot.replaceChildren(img);
      return;
    }
    const video = el('video');
    // Mudo e inline: assim o navegador deixa tocar sozinho, também no iPhone.
    video.muted = true;
    video.defaultMuted = true;
    video.loop = true;
    video.autoplay = true;
    video.playsInline = true;
    video.setAttribute('playsinline', '');
    video.disablePictureInPicture = true;
    video.preload = 'auto';
    video.poster = midia.poster;
    video.src = midia.src;
    slot.replaceChildren(video);
    if (dialog.open) video.play().catch(() => {});
  }

  function fillContext(data) {
    const contexto = contextoDe(data);
    const box = $('detail-contexto');
    box.hidden = !contexto;
    if (!contexto) return;
    box.dataset.nivel = contexto.nivel;
    box.style.setProperty('--pct', `${contexto.pct}%`);
    $('detail-contexto-texto').textContent = contexto.texto;
  }

  function fillHeader(data) {
    dialog.dataset.status = data.status;
    paintClawd(aparenciaDe(data));
    paintLoop(data);
    $('detail-name').textContent = data.name;
    $('chat-label').textContent = `Mensagem para ${data.name}`;
    const { linha, marcas } = linhaDaSessao(data, serverNow());
    const meta = $('detail-meta');
    meta.textContent = linha;
    // O caminho inteiro fica no title: na tela, só o projeto e a pasta onde a sessão roda.
    if (data.cwd) meta.title = data.cwd;
    else meta.removeAttribute('title');
    $('detail-marcas').replaceChildren(...marcas.map((marca) => el('span', 'detalhe-marca', marca)));
    $('detail-status').textContent = statusLine(data);
    fillContext(data);
  }

  function fillSummary(data, { loading = false } = {}) {
    const summary = data.summary ?? {};
    // Vale o pedido mais recente, venha de onde vier: digitado no Mac ou mandado pelo painel.
    const typedAt = Math.max(summary.lastPromptAt ?? 0, data.lastPromptAt ?? 0);
    const fromPanel = data.lastChat && data.lastChat.at > typedAt ? data.lastChat : null;
    const promptText = fromPanel ? fromPanel.text : summary.lastPrompt || data.lastPrompt;
    $('detail-prompt-title').textContent = fromPanel ? 'Último pedido · pelo painel' : 'Último pedido';
    const prompt = $('detail-prompt');
    if (prompt.textContent !== (promptText || 'sem pedido registrado')) collapsePrompt();
    prompt.textContent = promptText || 'sem pedido registrado';
    prompt.classList.toggle('muted', !promptText);
    syncPromptMore();
    const answer = $('detail-answer');
    if (summary.answer) answer.replaceChildren(renderMarkdown(summary.answer));
    else answer.textContent = loading ? 'carregando…' : 'ainda sem resposta em texto';
    answer.classList.toggle('muted', !summary.answer);
    answer.classList.toggle('md', Boolean(summary.answer));
    const tools = $('detail-tools');
    const recent = summary.recentTools ?? [];
    tools.replaceChildren(...recent.map((t) => el('li', '', t)));
    if (!tools.children.length) tools.append(el('li', 'muted', 'nenhuma'));
    $('detail-tools-title').textContent = recent.length ? `Ferramentas recentes · ${recent.length}` : 'Ferramentas recentes';
  }

  /** Pedido longo fica em poucas linhas; "ver tudo" só aparece quando há o que mostrar. */
  function collapsePrompt() {
    $('detail-prompt').removeAttribute('data-open');
    $('detail-prompt-more').setAttribute('aria-expanded', 'false');
    $('detail-prompt-more').textContent = 'ver tudo';
  }

  function syncPromptMore() {
    requestAnimationFrame(() => {
      const prompt = $('detail-prompt');
      const isOpen = prompt.hasAttribute('data-open');
      $('detail-prompt-more').hidden = !isOpen && prompt.scrollHeight <= prompt.clientHeight + 1;
    });
  }

  function togglePrompt() {
    const prompt = $('detail-prompt');
    const isOpen = !prompt.hasAttribute('data-open');
    prompt.toggleAttribute('data-open', isOpen);
    $('detail-prompt-more').setAttribute('aria-expanded', String(isOpen));
    $('detail-prompt-more').textContent = isOpen ? 'mostrar menos' : 'ver tudo';
  }

  const allAnswered = () => (shown?.questions ?? []).every((q) => {
    const pick = picks[q.question];
    return Array.isArray(pick) ? pick.length > 0 : typeof pick === 'string' && pick.trim() !== '';
  });

  const syncAllowButton = () => {
    $('req-allow').disabled = deciding || (shown?.kind === 'question' && !allAnswered());
    if (shown?.kind === 'question') $('req-allow').textContent = rotuloDoResponder(shown, picks);
  };

  /**
   * Na folha de baixo os botões do pedido (e o aviso de "também aberto no Mac") ficam presos no pé da folha, como nos
   * quadros Cel-Pedido e Cel-Pergunta; no painel lateral, dentro do cartão.
   */
  function colocarBotoes() {
    const pe = $('detail-pe');
    const destino = comoFolha.matches ? pe : $('detail-request');
    if (!destino.contains($('req-actions'))) destino.append($('req-actions'), $('req-feedback'));
    pe.hidden = !comoFolha.matches || $('detail-request').hidden;
  }

  function renderQuestion(q) {
    const box = el('fieldset', 'question');
    const legend = el('legend');
    if (q.header) legend.append(el('span', 'q-header', q.header));
    legend.append(el('span', 'q-text', q.question));
    box.append(legend);
    if (q.kind !== 'choice') {
      const input = el('input', 'q-input');
      input.type = q.kind === 'number' ? 'number' : 'text';
      input.placeholder = 'sua resposta';
      input.addEventListener('input', () => { picks = { ...picks, [q.question]: input.value }; syncAllowButton(); });
      box.append(input);
      return box;
    }
    const options = el('div', 'q-options');
    q.options.forEach((option) => {
      const button = el('button', 'q-option');
      button.type = 'button';
      button.setAttribute('aria-pressed', 'false');
      button.append(el('span', 'q-label', option.label));
      if (option.description) button.append(el('span', 'q-desc', option.description));
      button.addEventListener('click', () => {
        const current = picks[q.question];
        const next = q.multiSelect
          ? ((current ?? []).includes(option.label) ? current.filter((l) => l !== option.label) : [...(current ?? []), option.label])
          : option.label;
        picks = { ...picks, [q.question]: next };
        options.querySelectorAll('.q-option').forEach((b) => {
          const label = b.querySelector('.q-label').textContent;
          b.setAttribute('aria-pressed', String(Array.isArray(next) ? next.includes(label) : next === label));
        });
        syncAllowButton();
      });
      options.append(button);
    });
    if (q.multiSelect) box.append(el('p', 'q-hint', 'pode marcar mais de uma'));
    box.append(options);
    return box;
  }

  /** "Quer rodar um comando, esperando há 32s": o tempo anda a cada segundo enquanto o pedido está na tela. */
  function paintRequestHead() {
    if (shown) $('req-title').textContent = cabecaDoPedido(shown, serverNow()).rotulo;
  }

  function syncRequestClock() {
    const running = Boolean(shown) && dialog.open;
    if (running && !requestClock) requestClock = setInterval(paintRequestHead, 1000);
    if (!running && requestClock) {
      clearInterval(requestClock);
      requestClock = null;
    }
  }

  function fillRequest(request) {
    const section = $('detail-request');
    const sameRequest = shown?.id === request?.id;
    shown = request ?? null;
    section.hidden = !request;
    const tipo = tipoDaFolha(shown);
    dialog.dataset.folha = tipo;
    folha.trocarTipo(tipo);
    colocarBotoes();
    syncRequestClock();
    if (!request || sameRequest) return;
    picks = {};
    const copy = REQUEST_COPY[request.kind] ?? REQUEST_COPY.permission;
    section.dataset.kind = request.kind;
    const { titulo } = cabecaDoPedido(request, serverNow());
    $('req-tool').textContent = titulo;
    paintRequestHead();
    const preview = $('req-preview');
    preview.hidden = !request.preview;
    preview.textContent = request.preview;
    $('req-questions').replaceChildren(...(request.questions ?? []).map(renderQuestion));
    $('req-allow').textContent = copy.allow;
    $('req-deny').textContent = copy.deny;
    $('req-feedback').textContent = copy.mac;
    $('req-deny').disabled = false;
    syncAllowButton();
  }

  /** Tela larga: painel lateral sem bloquear a grade. Celular: folha de baixo, por cima de tudo. */
  function show(tipo) {
    if (dialog.open) {
      folha.trocarTipo(tipo);
      return;
    }
    dialog.dataset.folha = tipo;
    folha.abrir(tipo);
    if (window.matchMedia(WIDE).matches) dialog.show();
    else dialog.showModal();
    document.body.setAttribute('data-sheet', '');
    $('detail-loop').querySelector('video')?.play().catch(() => {});
    syncRequestClock();
  }

  async function open(id, session) {
    if (openId !== id) {
      chatBox.reset();
      actions.reset();
    }
    openId = id;
    if (session) {
      shownStatus = session.status;
      fillControls(session);
      fillHeader(session);
      fillSummary({ ...session, summary: null }, { loading: true });
    }
    // O pedido do snapshot já diz a folha (pedido e pergunta abrem inteiros); o GET logo abaixo confirma.
    show(tipoDaFolha(session?.permission ?? shown));
    onOpenChange(id);
    if (session?.unseen) api.post(`/api/sessions/${encodeURIComponent(id)}/seen`).catch(() => {});
    try {
      const data = await api.get(`/api/sessions/${encodeURIComponent(id)}`);
      if (openId !== id) return;
      fillHeader(data);
      fillSummary(data);
      fillRequest(data.permissions?.[0] ?? null);
      fillAgents($('detail-agents'), $('detail-agents-list'), data.subagentsRecent);
      fillLinks($('detail-links'), $('detail-links-list'), data, sessions(), open);
      shownStatus = data.status;
      fillControls(data);
    } catch (error) {
      $('detail-answer').textContent = `não consegui ler o resumo (${error.message})`;
      $('detail-answer').classList.remove('md');
    }
  }

  async function decide(behavior) {
    const request = shown;
    if (!request || deciding) return;
    deciding = true;
    $('req-deny').disabled = true;
    syncAllowButton();
    const feedback = $('req-feedback');
    feedback.textContent = 'enviando…';
    try {
      const answers = behavior === 'allow' && request.kind === 'question' ? picks : undefined;
      await api.post(`/api/permissions/${encodeURIComponent(request.id)}`, { decision: behavior, answers });
      feedback.textContent = behavior === 'allow'
        ? (REQUEST_COPY[request.kind] ?? REQUEST_COPY.permission).done
        : '✕ Recusado. O Claude foi avisado.';
      setTimeout(() => {
        deciding = false;
        if (openId) open(openId);
      }, REFRESH_AFTER_DECISION_MS);
    } catch (error) {
      deciding = false;
      feedback.textContent = error.status === 410
        ? 'Esse pedido já foi respondido no Mac.'
        : `Não consegui enviar (${error.message}). Tente de novo.`;
      $('req-deny').disabled = error.status === 410;
      syncAllowButton();
    }
  }

  /** Pedido novo chegou (ou foi respondido no Mac) para a sessão aberta: recarrega o detalhe. */
  function onSnapshot(snapshot) {
    if (!openId || deciding) return;
    const session = snapshot.sessions.find((s) => s.id === openId);
    if (!session) return;
    const current = session.permission?.id ?? null;
    if (current !== (shown?.id ?? null)) open(openId, session);
    // Mudou de situação (ex.: terminou o turno depois da sua mensagem): relê a resposta.
    else if (session.status !== shownStatus) {
      shownStatus = session.status;
      fillHeader(session);
      open(openId);
    } else {
      // Mesmo status, mas a Situação pode mudar (terminou → parada quando alguém vê): o Clawd e o loop acompanham.
      paintClawd(aparenciaDe(session));
      paintLoop(session);
      fillContext(session);
      $('detail-status').textContent = statusLine(session);
      fillControls(session);
    }
  }

  function close() {
    if (dialog.open) dialog.close();
  }

  $('detail-close').addEventListener('click', close);
  comoFolha.addEventListener('change', colocarBotoes);
  colocarBotoes();
  // Ligou ou desligou o movimento reduzido com o detalhe aberto: troca vídeo por arte (ou o contrário).
  reducedMotion.addEventListener('change', () => { if (lastLoopSession) paintLoop(lastLoopSession); });
  $('detail-prompt-more').addEventListener('click', togglePrompt);
  $('req-allow').addEventListener('click', () => decide('allow'));
  $('req-deny').addEventListener('click', () => decide('deny'));
  // Folha de baixo (modal): tocar fora fecha.
  dialog.addEventListener('click', (event) => { if (event.target === dialog) close(); });
  dialog.addEventListener('close', () => {
    openId = null;
    // Fechado, o loop para e o relógio do pedido também.
    $('detail-loop').querySelector('video')?.pause();
    syncRequestClock();
    document.body.removeAttribute('data-sheet');
    onOpenChange(null);
  });
  // Painel lateral (não modal): Esc fecha, a não ser que haja uma janela por cima (ela trata o próprio Esc).
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !dialog.open || document.querySelector('dialog:modal:not(#detail)')) return;
    event.preventDefault();
    close();
  });

  return { open, onSnapshot, close, openId: () => openId };
}
