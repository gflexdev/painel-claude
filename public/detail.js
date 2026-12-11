// Detalhe de uma sessão: resumo, números, o cartão de pedido (permissão, plano ou pergunta), as ações e a
// mensagem para a sessão. Em tela larga (≥ 900 px) abre como painel lateral, com a grade visível ao lado;
// no celular, como folha de baixo.
import { fecharAoTocarFora, fecharPainelAoClicarFora } from './fechar-fora.js';
import { movimentoReduzido } from './movimento.js';
import { erroAoResponder, jaRespondido, textosDoPedido, rotaDaSessao, rotaDoPedido } from './acoes.js';
import { aparenciaDe } from './aparencia.js';
import { astroDe, pintarAstro } from './clawd-estrelas.js';
import { el, pintarSituacao } from './format.js';
import {
  cabecaDoPedido, contextoDe, linhaDaSessao, linhaDaSituacao, midiaDoTopo, rotuloDoResponder, tipoDaFolha,
} from './detalhe-topo.js';
import { renderMarkdown } from './markdown.js';
import { escolherOpcao, escreverResposta, paraEnviar, respostaDe, todasRespondidas } from './pergunta.js';
import { fillAgents, fillLinks } from './detail-links.js';
import { createChatBox } from './detail-chat.js';
import { createConversa, itemDoPasso } from './detail-conversa.js';
import { createModo } from './detail-modo.js';
import { createLigada } from './detail-ligada.js';
import { setupSheetDrag, setupSheetResize } from './sheet-resize.js';
import { createDetailActions } from './session-actions.js';

const REFRESH_AFTER_DECISION_MS = 1500;

const $ = (id) => document.getElementById(id);
const WIDE = '(min-width: 900px)';
/** Abaixo da tela larga o detalhe é folha de baixo, que se arrasta (#58). */
const FOLHA = '(max-width: 899px)';

/**
 * @param {object} options api, serverNow, sessions (lista do snapshot), features (Ajustes do snapshot),
 *   launcher (janela "Nova demanda") e onOpenChange(id | null), avisado quando abre ou fecha.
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
  /** O que você marcou e escreveu na pergunta aberta (public/pergunta.js). */
  let respostas = {};
  /** Situação mostrada por último: quando muda (ex.: terminou o turno), o detalhe relê a resposta. */
  let shownStatus = null;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  /** Sessão do último loop pintado: ligar ou desligar o movimento reduzido repinta o topo dela. */
  let lastLoopSession = null;
  /** Relógio da cabeça do pedido ("esperando há 32s"), ligado só enquanto há pedido na tela. */
  let requestClock = null;
  /** A Sessão pintada por último no cabeçalho: virar folha (ou painel) repinta a linha curta (ou a longa). */
  let lastHeader = null;
  /** Sessão do motor aberta: o pedido não está também no Mac, e a caixa de mensagem vale sempre. */
  let sessaoDoMotor = false;
  /** `conversaSeq` mostrado por último: mudou no snapshot, o detalhe relê a conversa. */
  let shownSeq = null;
  /** Conta os GET do detalhe: a resposta de um pedido que já tem outro mais novo é descartada. */
  let ultimoGet = 0;
  const conversa = createConversa();
  const modo = createModo({ api, sessionId: () => openId, onDone: () => open(openId), onOpened: (id) => open(id) });
  const ligada = createLigada({ api, features, onDone: () => open(openId) });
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
    chatBox.fill(data, features()?.chat === true || data.motor === true);
    actions.fill(data);
    syncMensagem();
  };

  /** O Clawd de estrelas no topo: desenhado uma vez, depois só muda de Situação. */
  function paintClawd(aparencia) {
    const slot = $('detail-bot');
    const astro = slot.querySelector('.astro');
    if (astro) pintarAstro(astro, aparencia);
    else slot.replaceChildren(astroDe(aparencia));
    pintarSituacao(dialog, aparencia);
    dialog.dataset.situacao = aparencia.situacao;
  }

  /**
   * O loop da Situação no topo. Só troca de arquivo quando a Situação muda (o src muda): outro snapshot da mesma
   * Situação não recomeça o vídeo. Movimento reduzido mostra a arte parada.
   */
  function paintLoop(sessao) {
    lastLoopSession = sessao;
    const midia = midiaDoTopo(sessao, { movimentoReduzido: movimentoReduzido() });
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

  /** O loop só toca com o detalhe aberto e sem pedido em aberto (com pedido o cabeçalho é o do quadro, sem loop). */
  function syncLoopPlay() {
    const video = $('detail-loop').querySelector('video');
    if (!video) return;
    if (dialog.open && !shown) video.play().catch(() => {});
    else video.pause();
  }

  /**
   * O contexto: o texto na cor do nível e, no painel largo, o anel do Clawd vira o medidor (quadro Web-Detalhe:
   * arco até a porcentagem). Sem leitura, o anel volta a ser o da Situação.
   */
  function fillContext(data) {
    const contexto = contextoDe(data);
    const box = $('detail-contexto');
    box.hidden = !contexto;
    if (!contexto) {
      delete dialog.dataset.contexto;
      return;
    }
    dialog.dataset.contexto = contexto.nivel;
    dialog.style.setProperty('--ctx-pct', `${contexto.pct}%`);
    box.textContent = contexto.texto;
  }

  /** Linha da Sessão: a do quadro Web-Detalhe no painel, a curta (sem o modelo) na folha do celular. */
  function fillMeta(data) {
    const { linha, curta, marcas } = linhaDaSessao(data, serverNow());
    const meta = $('detail-meta');
    meta.textContent = comoFolha.matches ? curta : linha;
    // O caminho inteiro fica no title: na tela, só o projeto e a pasta onde a sessão roda.
    if (data.cwd) meta.title = data.cwd;
    else meta.removeAttribute('title');
    $('detail-marcas').replaceChildren(...marcas.map((marca) => el('span', 'detalhe-marca', marca)));
  }

  function fillHeader(data) {
    dialog.dataset.status = data.status;
    paintClawd(aparenciaDe(data));
    paintLoop(data);
    $('detail-name').textContent = data.name;
    $('chat-label').textContent = `Mensagem para ${data.name}`;
    lastHeader = data;
    fillMeta(data);
    $('detail-status').textContent = linhaDaSituacao(data, serverNow());
    fillContext(data);
  }

  function fillSummary(data, { loading = false } = {}) {
    const summary = data.summary ?? {};
    // Vale o pedido mais recente, venha de onde vier: digitado no Mac ou mandado pelo painel.
    const typedAt = Math.max(summary.lastPromptAt ?? 0, data.lastPromptAt ?? 0);
    const fromPanel = data.lastChat && data.lastChat.at > typedAt ? data.lastChat : null;
    const promptText = fromPanel ? fromPanel.text : summary.lastPrompt || data.lastPrompt;
    $('detail-prompt-title').textContent = fromPanel ? 'Último pedido seu, pelo painel' : 'Último pedido seu';
    const prompt = $('detail-prompt');
    if (prompt.textContent !== (promptText ?? '')) collapsePrompt();
    prompt.textContent = promptText ?? '';
    // Sem pedido, o bloco some: um texto de marcador no balão parecia uma mensagem mandada por você.
    prompt.closest('.detalhe-pedido').hidden = !promptText;
    syncPromptMore();
    const answer = $('detail-answer');
    if (summary.answer) answer.replaceChildren(renderMarkdown(summary.answer));
    else answer.textContent = loading ? 'Lendo a conversa…' : 'Ainda sem resposta em texto';
    answer.classList.toggle('muted', !summary.answer);
    answer.classList.toggle('md', Boolean(summary.answer));
    // Passos como no quadro: ícone, verbo e o alvo em letra de código. Sem passo, o bloco some.
    const recent = summary.recentTools ?? [];
    $('detail-tools').replaceChildren(...recent.map(itemDoPasso));
    $('detail-tools').closest('.detalhe-passos').hidden = recent.length === 0;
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

  const syncAllowButton = () => {
    const perguntas = shown?.questions ?? [];
    $('req-allow').disabled = deciding || (shown?.kind === 'question' && !todasRespondidas(perguntas, respostas));
    if (shown?.kind === 'question') $('req-allow').textContent = rotuloDoResponder(shown, paraEnviar(perguntas, respostas));
  };

  /**
   * Na folha de baixo os botões do pedido (e o aviso de "também aberto no Mac") ficam presos no pé da folha, como nos
   * quadros Cel-Pedido e Cel-Pergunta; no painel lateral, dentro do cartão.
   */
  function colocarBotoes() {
    const pe = $('detail-pe');
    const cartao = $('detail-request');
    const naFolha = comoFolha.matches;
    if (!(naFolha ? pe : cartao).contains($('req-actions'))) (naFolha ? pe : cartao).append($('req-actions'));
    // O aviso do Mac: no Cel-Pergunta fica embaixo do botão; no Cel-Pedido e no painel, dentro do cartão.
    const avisoNoPe = naFolha && shown?.kind === 'question';
    if (!(avisoNoPe ? pe : cartao).contains($('req-feedback'))) (avisoNoPe ? pe : cartao).append($('req-feedback'));
    pe.hidden = !naFolha || cartao.hidden;
    // Vigiar: botão do cabeçalho no painel (quadro Web-Detalhe), primeiro da linha de ações na folha (Cel-Pedido).
    const vigiar = $('act-watch');
    if (naFolha && vigiar.parentElement !== $('act-row')) $('act-row').prepend(vigiar);
    if (!naFolha && vigiar.parentElement !== $('detail-botoes')) $('detail-botoes').append(vigiar);
    syncMensagem();
  }

  /** Folha do pedido (Cel-Pedido): a caixa de mensagem fica guardada atrás do botão "Mensagem". */
  function syncMensagem() {
    const guardada = comoFolha.matches && Boolean(shown) && !('escrevendo' in dialog.dataset);
    $('act-message').hidden = !(guardada && chatBox.disponivel());
    dialog.toggleAttribute('data-mensagem-guardada', guardada);
  }

  /** O que muda de texto entre o painel e a folha: a linha da Sessão, a cabeça do pedido e o aviso do Mac. */
  function repintarPorTela() {
    colocarBotoes();
    if (lastHeader) fillMeta(lastHeader);
    paintRequestHead();
    if (shown && !deciding) $('req-feedback').textContent = avisoDoMac(shown);
  }

  const avisoDoMac = (pedido) => {
    if (sessaoDoMotor) return '';
    return comoFolha.matches ? textosDoPedido(pedido).macNaFolha : textosDoPedido(pedido).mac;
  };

  /**
   * Uma pergunta: as opções (rádio ou quadradinho) e, embaixo, o campo "Ou escreva a sua resposta" (#75). Na escolha
   * única, escrever desmarca a opção e escolher limpa o campo; em várias escolhas o texto vai junto com as marcadas.
   */
  function renderQuestion(q) {
    const box = el('fieldset', 'question');
    const legend = el('legend');
    if (q.header) legend.append(el('span', 'q-header', q.header));
    legend.append(el('span', 'q-text', q.question));
    box.append(legend);
    const options = el('div', 'q-options');
    const campo = q.kind === 'number' ? el('input', 'q-input') : el('textarea', 'q-input');
    if (q.kind === 'number') campo.type = 'number';
    else campo.rows = 2;
    // Pinta a pergunta a partir do estado: opções marcadas e o texto (só reescreve o campo quando escolher o limpou).
    const pintar = () => {
      const { escolhas, texto } = respostaDe(respostas, q);
      options.querySelectorAll('.q-option').forEach((b) => b.setAttribute('aria-pressed', String(escolhas.includes(b.dataset.rotulo))));
      if (campo.value !== texto) campo.value = texto;
      syncAllowButton();
    };
    q.options.forEach((option) => {
      const button = el('button', 'q-option');
      button.type = 'button';
      button.dataset.rotulo = option.label;
      button.setAttribute('aria-pressed', 'false');
      // A marca à esquerda, como no Cel-Pergunta: bolinha de rádio (uma escolha) ou quadradinho (várias).
      const textos = el('span', 'q-textos');
      textos.append(el('span', 'q-label', option.label));
      if (option.description) textos.append(el('span', 'q-desc', option.description));
      button.append(el('span', q.multiSelect ? 'q-marca q-marca-varias' : 'q-marca'), textos);
      button.addEventListener('click', () => {
        respostas = escolherOpcao(respostas, q, option.label);
        pintar();
      });
      options.append(button);
    });
    campo.addEventListener('input', () => {
      respostas = escreverResposta(respostas, q, campo.value);
      pintar();
    });
    if (q.options.length) {
      if (q.multiSelect) box.append(el('p', 'q-hint', 'pode marcar mais de uma'));
      box.append(options);
    }
    const rotulo = el('label', 'q-livre', q.options.length ? 'Ou escreva a sua resposta' : 'Sua resposta');
    rotulo.append(campo);
    box.append(rotulo);
    return box;
  }

  /**
   * "Quer rodar um comando, esperando há 32 s": o tempo anda a cada segundo enquanto o pedido está na tela. Na
   * folha do celular só a frase (Cel-Pedido): a espera já está no cabeçalho.
   */
  function paintRequestHead() {
    if (!shown) return;
    const { rotulo, frase } = cabecaDoPedido(shown, serverNow());
    $('req-title').textContent = comoFolha.matches ? frase : rotulo;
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
    // Com pedido, a resposta de antes vira "Antes de pedir" (Cel-Pedido).
    $('detail-answer-title').textContent = request ? 'Antes de pedir' : 'Última resposta';
    colocarBotoes();
    syncRequestClock();
    syncLoopPlay();
    if (!request || sameRequest) return;
    respostas = {};
    const copy = textosDoPedido(request);
    section.dataset.kind = request.kind;
    const { titulo } = cabecaDoPedido(request, serverNow());
    $('req-tool').textContent = titulo;
    // Sessão de leitura: o porquê de a trava pedir o cartão ("rm não está na lista de leitura").
    $('req-motivo').hidden = !request.motivo;
    $('req-motivo').textContent = request.motivo ?? '';
    paintRequestHead();
    const preview = $('req-preview');
    preview.hidden = !request.preview;
    preview.textContent = request.preview;
    $('req-questions').replaceChildren(...(request.questions ?? []).map(renderQuestion));
    $('req-allow').textContent = copy.permitir;
    $('req-deny').textContent = copy.negar;
    $('req-feedback').textContent = avisoDoMac(request);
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
    syncLoopPlay();
    syncRequestClock();
  }

  async function open(id, session) {
    if (openId !== id) {
      chatBox.reset();
      actions.reset();
      conversa.reset();
      modo.reset();
      ligada.reset();
      shownSeq = null;
      delete dialog.dataset.escrevendo;
      // O pedido da Sessão anterior sai já: até o GET responder, Permitir não pode aprovar o dela.
      fillRequest(null);
    }
    openId = id;
    if (session) sessaoDoMotor = session.motor === true;
    if (session) {
      shownStatus = session.status;
      fillControls(session);
      fillHeader(session);
      fillSummary({ ...session, summary: null }, { loading: true });
    }
    // O pedido do snapshot já diz a folha (pedido e pergunta abrem inteiros); o GET logo abaixo confirma.
    show(tipoDaFolha(session?.permission ?? shown));
    onOpenChange(id);
    if (session?.unseen) api.post(rotaDaSessao(id, 'seen')).catch(() => {});
    const esteGet = ++ultimoGet;
    try {
      const data = await api.get(`/api/sessions/${encodeURIComponent(id)}`);
      if (openId !== id || esteGet !== ultimoGet) return;
      sessaoDoMotor = data.motor === true;
      conversa.fill(data);
      modo.fill(data);
      ligada.fill(data);
      shownSeq = data.conversaSeq ?? null;
      fillHeader(data);
      fillSummary(data);
      fillRequest(data.permissions?.[0] ?? null);
      fillAgents($('detail-agents'), $('detail-agents-list'), data.subagentsRecent);
      fillLinks($('detail-links'), $('detail-links-list'), data, sessions(), open);
      shownStatus = data.status;
      fillControls(data);
    } catch (error) {
      if (openId !== id || esteGet !== ultimoGet) return;
      // Sessão do motor: o resumo está escondido; o aviso vai na conversa.
      if (sessaoDoMotor) {
        conversa.erro(`Não consegui ler a conversa (${error.message}).`);
        return;
      }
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
      const answers = behavior === 'allow' && request.kind === 'question' ? paraEnviar(request.questions ?? [], respostas) : undefined;
      await api.post(rotaDoPedido(request.id), { decision: behavior, answers });
      feedback.textContent = textosDoPedido(request)[behavior === 'allow' ? 'feito' : 'negado'];
      setTimeout(() => {
        deciding = false;
        if (openId) open(openId);
      }, REFRESH_AFTER_DECISION_MS);
    } catch (error) {
      deciding = false;
      feedback.textContent = erroAoResponder(error);
      $('req-deny').disabled = jaRespondido(error);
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
    // Sessão do motor com item novo na conversa: relê.
    else if (session.conversaSeq !== undefined && session.conversaSeq !== shownSeq) {
      shownSeq = session.conversaSeq;
      open(openId);
    }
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
      $('detail-status').textContent = linhaDaSituacao(session, serverNow());
      fillControls(session);
    }
  }

  function close() {
    if (dialog.open) dialog.close();
  }

  $('detail-close').addEventListener('click', close);
  comoFolha.addEventListener('change', repintarPorTela);
  $('act-message').addEventListener('click', () => {
    dialog.dataset.escrevendo = '';
    syncMensagem();
    chatBox.focar();
  });
  colocarBotoes();
  // Ligou ou desligou o movimento reduzido com o detalhe aberto: troca vídeo por arte (ou o contrário).
  reducedMotion.addEventListener('change', () => { if (lastLoopSession) paintLoop(lastLoopSession); });
  window.addEventListener('painel-movimento', () => { if (lastLoopSession) paintLoop(lastLoopSession); });
  $('detail-prompt-more').addEventListener('click', togglePrompt);
  $('req-allow').addEventListener('click', () => decide('allow'));
  $('req-deny').addEventListener('click', () => decide('deny'));
  // Tocar fora fecha: no fundo da folha (celular) e na página ao lado do painel (largo). Com mensagem escrita, não:
  // ela se perderia ao abrir de novo. O ✕ continua fechando.
  const podeFechar = () => !chatBox.temTexto();
  fecharAoTocarFora(dialog, { podeFechar, fechar: close });
  fecharPainelAoClicarFora(dialog, { podeFechar, fechar: close });
  dialog.addEventListener('close', () => {
    openId = null;
    delete dialog.dataset.escrevendo;
    // Fechado, o loop para e o relógio do pedido também.
    syncLoopPlay();
    syncRequestClock();
    document.body.removeAttribute('data-sheet');
    onOpenChange(null);
  });
  // Painel lateral (não modal): Esc fecha, a não ser que haja uma janela por cima (ela trata o próprio Esc).
  document.addEventListener('keydown', (event) => {
    // defaultPrevented: o Esc já fechou a lista de comandos do campo (comandos-view.js).
    if (event.key !== 'Escape' || event.defaultPrevented || !dialog.open || dialog.matches(':modal') || !podeFechar()) return;
    if (document.querySelector('dialog:modal:not(#detail)')) return;
    event.preventDefault();
    close();
  });

  return { open, onSnapshot, close, openId: () => openId };
}
