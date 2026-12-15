// O Detalhe de uma Sessão (ADR 0010, spec-detalhe). No painel largo (≥ 900 px) é a visão #/sessao/<id> (o endereço é
// do app.js): a coluna do centro com o cabeçalho (Clawd, nome, Situação, Vigiar, Interromper e o ⋯), a conversa num
// scroll só com o que pede decisão no fim, a faixa de estado e o pé (a mensagem, ou os botões do pedido); a coluna da
// direita, só de leitura (o loop, Sessão, Demanda, Modo, Família, Subagentes). No celular, até a #194, a folha de
// baixo de hoje. Os nós que mudam de lugar entre os dois estão em LUGARES.
import { fecharAoTocarFora } from './fechar-fora.js';
import { movimentoReduzido } from './movimento.js';
import { erroAoResponder, jaRespondido, textosDoPedido, rotaDaSessao, rotaDoPedido } from './acoes.js';
import { aparenciaDe } from './aparencia.js';
import { astroDe, pintarAstro } from './clawd-estrelas.js';
import { el, pintarSituacao, placeOf } from './format.js';
import { atalhosLigados } from './preferencias-aparelho.js';
import { vizinhaNaLista } from './sessao-rota.js';
import {
  cabecaDoPedido, contextoDe, linhaDaSessao, linhaDaSituacao, midiaDoTopo, rotuloDoResponder, tempoFalado, tipoDaFolha,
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
/** Depois de mandar, a conversa relê para a mensagem entrar no lugar dela (com a resposta, se veio). */
const RELER_DEPOIS_DE_MANDAR_MS = 600;

const $ = (id) => document.getElementById(id);
const WIDE = '(min-width: 900px)';
/** Quando reler a conversa: o `conversaSeq` do motor; na Sessão de fora, cada evento dos hooks muda o `lastEventAt`. */
const seqDe = (sessao) => sessao.conversaSeq ?? sessao.lastEventAt ?? null;
/** Abaixo da tela larga o detalhe é folha de baixo, que se arrasta (#58). */
const FOLHA = '(max-width: 899px)';

/**
 * Onde cada nó mora: no painel largo (o pé, o cabeçalho, a coluna da direita) e na folha do celular (onde estava). Só
 * muda de pai quando o pai é outro (mexer no nó com foco o tiraria dele); `antes`: entra antes deste irmão, se ele
 * estiver lá. Na mudança de largura, os nós entram na ordem desta lista.
 */
const LUGARES = Object.freeze([
  { id: 'detail-loop', largo: 'sessao-loop', folha: '.detail-head', antes: { folha: 'detail-bot' } },
  { id: 'act-watch', largo: 'detail-botoes', folha: 'act-row', antes: { largo: '.sessao-mais' } },
  { id: 'act-child', largo: 'sessao-mais-menu', folha: 'act-row' },
  { id: 'act-archive', largo: 'sessao-mais-menu', folha: 'act-row' },
  { id: 'act-message', largo: 'sessao-pe-botoes', folha: 'act-row' },
  { id: 'act-interrupt', largo: 'detail-botoes', folha: 'act-row', antes: { largo: '.sessao-mais' } },
  { id: 'act-close', largo: 'sessao-mais-menu', folha: 'act-row' },
  { id: 'act-remove', largo: 'sessao-mais-menu', folha: 'act-row' },
  { id: 'act-retorno', largo: 'sessao-pe', folha: 'detail-actions', antes: { largo: 'sessao-pe-botoes' } },
  { id: 'detail-chat', largo: 'sessao-pe', folha: '.sessao-corpo', antes: { largo: 'sessao-pe-botoes' } },
  { id: 'motor-faixa-botoes', largo: 'sessao-pe-botoes', folha: 'motor-faixa' },
  { id: 'motor-proposta-botoes', largo: 'sessao-pe-botoes', folha: 'motor-proposta' },
  { id: 'req-actions', largo: 'sessao-pe-botoes', folha: 'detail-pe', antes: { folha: 'req-feedback' } },
  { id: 'req-feedback', largo: 'sessao-pe', folha: 'detail-pe' },
  // A folha do celular lê na ordem de antes (o pedido no alto; o resumo, a faixa, os Subagentes e a Família depois dos
  // blocos da demanda): os nós mudam de pai, e não só de lugar na tela, para o Tab e o leitor de tela irem na mesma ordem.
  { id: 'detail-request', largo: 'sessao-rolo', folha: '.sessao-centro', antes: { folha: 'sessao-rolo' } },
  { id: 'detail-agents', largo: 'sessao-coluna', folha: '.sessao-corpo', antes: { folha: 'detail-actions' } },
  { id: 'detail-links', largo: 'sessao-coluna', folha: '.sessao-corpo', antes: { largo: 'detail-agents', folha: 'detail-actions' } },
  { id: 'detail-resumo', largo: 'sessao-rolo', folha: '.sessao-corpo', antes: { largo: 'detail-request', folha: 'detail-agents' } },
  { id: 'sessao-estado', largo: '.sessao-centro', folha: '.sessao-corpo', antes: { largo: 'sessao-pe', folha: 'detail-agents' } },
  // O Modo é uma linha da Demanda no largo, com o Trocar… (divergência 2 do #192); na folha, o bloco Modo de antes.
  { id: 'motor-modo-trocar', largo: 'motor-demanda', folha: 'motor-modo', antes: { largo: 'motor-medicao' } },
]);

/**
 * @param {object} options api, serverNow, sessions (lista do snapshot), features (Ajustes do snapshot),
 *   launcher (janela "Nova demanda"), onOpenChange(id | null), avisado quando abre ou fecha; aoAbrir(id), o abrir de
 *   outra Sessão pelo endereço (o link da Família, J e K); aoFechar(), o voltar à visão (✕, Esc, "Voltar para");
 *   idsDaLista(), a ordem da lista compacta (J e K); origem(), o nome da visão de onde veio ("Voltar para a Agora").
 */
export function createDetail({
  api, serverNow, sessions = () => [], features = () => ({}), launcher, onOpenChange = () => {},
  aoAbrir = null, aoFechar = null, idsDaLista = () => [], origem = () => 'a Agora',
}) {
  const irPara = (id) => (aoAbrir ? aoAbrir(id) : open(id));
  const dialog = $('detail');
  setupSheetResize($('detail-resize'));
  const folha = setupSheetDrag({ folha: dialog, alcas: [dialog.querySelector('.sheet-grip'), dialog.querySelector('.detail-head')], midia: FOLHA });
  const comoFolha = window.matchMedia(FOLHA);
  const largo = window.matchMedia(WIDE);
  /** O último detalhe lido (GET), para a faixa de estado. */
  let lido = null;
  /** A leitura do detalhe falhou: a faixa diz por quê, com Tentar de novo; o que havia fica. */
  let falhaAoLer = null;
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
  const conversa = createConversa({
    rolavel: () => (largo.matches ? $('sessao-rolo') : $('motor-lista')),
    aoNovas: (n) => mostrarNovas(n),
    aoMaisAntigas: () => open(openId),
  });
  const modo = createModo({ api, sessionId: () => openId, onDone: () => open(openId), onOpened: (id) => open(id) });
  const ligada = createLigada({ api, features, onDone: () => open(openId) });
  const chatBox = createChatBox({
    api,
    sessionId: () => openId,
    onSent: (mensagem) => {
      conversa.enviada(mensagem);
      delete dialog.dataset.escrevendo;
      syncMensagem();
      const id = openId;
      setTimeout(() => { if (openId === id) open(id); }, RELER_DEPOIS_DE_MANDAR_MS);
    },
  });
  const actions = createDetailActions({
    api,
    launcher,
    features,
    sessionId: () => openId,
    // Fechada ou apagada por você, a sessão sai da tela: o Detalhe volta à visão. Arquivar só relê.
    onDone: (action) => { if (action === 'close' || action === 'remove') setTimeout(fechar, 900); else open(openId); },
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

  /**
   * O loop só toca com o Detalhe aberto. Na folha, também sem pedido em aberto (com pedido o cabeçalho é o do quadro,
   * sem loop); no largo ele fica na coluna da direita e toca sempre.
   */
  function syncLoopPlay() {
    const video = $('detail-loop').querySelector('video');
    if (!video) return;
    if (dialog.open && (largo.matches || !shown)) video.play().catch(() => {});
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
    $('sessao-contexto').hidden = !contexto;
    if (!contexto) {
      delete dialog.dataset.contexto;
      return;
    }
    dialog.dataset.contexto = contexto.nivel;
    dialog.style.setProperty('--ctx-pct', `${contexto.pct}%`);
    box.textContent = contexto.texto;
    // O bloco Sessão da coluna da direita (decisão 5): o medidor, a porcentagem e quanto foi usado.
    $('sessao-contexto-pct').textContent = `${contexto.pct}%`;
    $('sessao-contexto-texto').textContent = contexto.usado;
  }

  /** O bloco Sessão da coluna da direita: máquina, modelo, pasta e há quanto tempo está aberta. */
  function fillInfo(data) {
    const dados = [
      // A Sessão do próprio Mac vem com a máquina vazia.
      ['Máquina', data.machine || 'Mac'],
      ['Modelo', data.model],
      ['Pasta', placeOf(data)],
      ['Aberta há', Number.isFinite(data.startedAt) ? tempoFalado(data.startedAt, serverNow()) : ''],
    ].filter(([, valor]) => valor);
    $('sessao-info-lista').replaceChildren(...dados.flatMap(([nome, valor]) => {
      const dd = el('dd', '', valor);
      // O valor corta numa linha (a coluna estreita tem 232 px): o inteiro fica no title; na Pasta, o caminho todo.
      dd.title = nome === 'Pasta' && data.cwd ? data.cwd : valor;
      dd.classList.toggle('sessao-pasta', nome === 'Pasta');
      return [el('dt', '', nome), dd];
    }));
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
    // No largo o nome corta numa linha: o inteiro fica no title.
    $('detail-name').title = data.name ?? '';
    $('chat-label').textContent = `Mensagem para ${data.name}`;
    lastHeader = data;
    fillMeta(data);
    fillInfo(data);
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

  /** O pai de um lugar: um id ou, começando por ".", um seletor dentro do Detalhe. */
  const lugar = (ref) => (ref.startsWith('.') ? dialog.querySelector(ref) : $(ref));

  /**
   * Põe cada nó de LUGARES no pai do largo ou no da folha. Na folha, o pé de baixo (Cel-Pedido) só aparece com pedido;
   * o aviso do Mac fica dentro do cartão, menos na pergunta (Cel-Pergunta: embaixo do botão).
   */
  function colocarBotoes() {
    const modo = largo.matches ? 'largo' : 'folha';
    LUGARES.forEach(({ id, antes, ...pais }) => {
      let pai = lugar(pais[modo]);
      if (id === 'req-feedback' && modo === 'folha' && shown?.kind !== 'question') pai = $('detail-request');
      const no = $(id);
      if (no.parentElement === pai) return;
      const irmao = antes?.[modo] ? lugar(antes[modo]) : null;
      pai.insertBefore(no, irmao?.parentElement === pai ? irmao : null);
      // No largo, o Trocar… guarda as duas saídas, fechado; na folha elas ficam à vista, como antes.
      if (id === 'motor-modo-trocar') no.open = modo === 'folha';
    });
    $('detail-pe').hidden = largo.matches || $('detail-request').hidden;
    syncMensagem();
  }

  /**
   * O que pede decisão (decisão 5): o pedido, a faixa "Concluir a demanda?" ou a Proposta do Claude, nesta ordem. Os
   * botões do primeiro ficam no pé; a mensagem fica atrás do botão "Mensagem" (Web-Sessao-Pedido, Cel-Pedido).
   */
  function decisaoAberta() {
    if (shown) return 'pedido';
    if (!largo.matches) return null;
    if (!$('motor-faixa').hidden) return 'faixa';
    if (!$('motor-proposta').hidden) return 'proposta';
    return null;
  }

  function syncMensagem() {
    const decisao = decisaoAberta();
    $('req-actions').hidden = decisao !== 'pedido' && largo.matches;
    $('motor-faixa-botoes').hidden = largo.matches && decisao !== 'faixa';
    $('motor-proposta-botoes').hidden = largo.matches && decisao !== 'proposta';
    $('sessao-pe-botoes').hidden = !decisao;
    const guardada = Boolean(decisao) && !('escrevendo' in dialog.dataset);
    $('act-message').hidden = !(guardada && chatBox.disponivel());
    dialog.toggleAttribute('data-mensagem-guardada', guardada);
    syncPilula();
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

  /**
   * A faixa de estado acima do pé (decisão 13): a falha ao ler (com Tentar de novo), Encerrada ou Desligada. A Sessão
   * que sumiu do painel toma a conversa inteira e nunca fecha sozinha; enquanto lê, linhas-fantasma no centro.
   */
  function syncEstado(sessao) {
    const sumiu = 'sumiu' in dialog.dataset;
    let texto = '';
    if (falhaAoLer) texto = `⚠ Não consegui ler a conversa (${falhaAoLer}).`;
    else if (sessao?.status === 'ended') {
      const quando = new Date(sessao.lastEventAt ?? serverNow());
      const dia = quando.toLocaleDateString('pt-BR', { day: 'numeric', month: 'numeric' });
      const hora = quando.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
      texto = `Encerrada em ${dia} às ${hora}.`;
    } else if (lido?.desligada === true) {
      texto = 'Desligada: o processo parou. A conversa está guardada; a próxima mensagem a retoma.';
    }
    // A faixa fica sempre desenhada (vazia, sem tamanho): o role=status só anuncia o texto que muda numa região que já existe.
    const faixa = $('sessao-estado');
    const mostrar = !sumiu && Boolean(texto);
    faixa.toggleAttribute('data-vazia', !mostrar);
    faixa.toggleAttribute('data-erro', mostrar && Boolean(falhaAoLer));
    $('sessao-estado-texto').textContent = mostrar ? texto : '';
    $('sessao-tentar').hidden = !falhaAoLer;
    $('sessao-sumiu').hidden = !sumiu;
    $('sessao-sumiu-voltar').textContent = `‹ Voltar para ${origem()}`;
    $('sessao-fantasma').hidden = !('lendo' in dialog.dataset) || sumiu;
  }

  /** "↓ pedido aberto" (decisão 4) quando o pedido está fora da vista; senão "↓ N novas" (decisão 10). */
  let novas = 0;
  let pedidoVisivel = true;
  function mostrarNovas(n) {
    novas += n;
    syncPilula();
  }
  function syncPilula() {
    const pilula = $('sessao-novas');
    const pedido = largo.matches && Boolean(shown) && !pedidoVisivel;
    pilula.hidden = !largo.matches || !(pedido || novas > 0);
    pilula.textContent = pedido ? '↓ pedido aberto' : `↓ ${novas === 1 ? '1 nova' : `${novas} novas`}`;
    pilula.dataset.alvo = pedido ? 'pedido' : 'fim';
  }
  const vigiaDoPedido = new IntersectionObserver(([entrada]) => {
    pedidoVisivel = entrada.isIntersecting;
    syncPilula();
  }, { root: $('sessao-rolo') });
  vigiaDoPedido.observe($('detail-request'));
  $('sessao-rolo').addEventListener('scroll', () => {
    if (novas && conversa.noFim()) {
      novas = 0;
      syncPilula();
    }
  }, { passive: true });
  $('sessao-novas').addEventListener('click', () => {
    if ($('sessao-novas').dataset.alvo === 'pedido') $('detail-request').scrollIntoView({ block: 'end', behavior: movimentoReduzido() ? 'auto' : 'smooth' });
    else conversa.rolarAoFim();
    novas = 0;
    syncPilula();
    $('detail-name').focus({ preventScroll: true });
  });

  /** O ⋯ do cabeçalho: Demanda filha, Arquivar, Fechar e Apagar. Fecha no Esc, no clique fora e ao escolher. */
  const mais = $('sessao-mais');
  const menuMais = $('sessao-mais-menu');
  function abrirMais(aberto) {
    menuMais.hidden = !aberto;
    mais.setAttribute('aria-expanded', String(aberto));
    if (aberto) menuMais.querySelector('button:not([hidden])')?.focus();
  }
  mais.addEventListener('click', () => abrirMais(menuMais.hidden));
  // Na captura, antes da ação: o foco volta ao ⋯ já; a confirmação de Fechar e Apagar, ao fechar, o devolve a ele.
  menuMais.addEventListener('click', (event) => {
    if (!event.target.closest('button')) return;
    abrirMais(false);
    mais.focus();
  }, { capture: true });
  document.addEventListener('pointerdown', (event) => {
    if (!menuMais.hidden && !event.target.closest('.sessao-mais')) abrirMais(false);
  });

  /** Tela larga: a visão ao lado da lista (o app.js põe o endereço). Celular: folha de baixo, por cima de tudo. */
  function show(tipo) {
    if (dialog.open) {
      folha.trocarTipo(tipo);
      return;
    }
    dialog.dataset.folha = tipo;
    folha.abrir(tipo);
    if (largo.matches) dialog.show();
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
      abrirMais(false);
      shownSeq = null;
      lido = null;
      falhaAoLer = null;
      novas = 0;
      delete dialog.dataset.escrevendo;
      delete dialog.dataset.sumiu;
      dialog.dataset.lendo = '';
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
    syncEstado(session);
    // O pedido do snapshot já diz a folha (pedido e pergunta abrem inteiros); o GET logo abaixo confirma.
    show(tipoDaFolha(session?.permission ?? shown));
    onOpenChange(id);
    if (session?.unseen) api.post(rotaDaSessao(id, 'seen')).catch(() => {});
    const esteGet = ++ultimoGet;
    const paginas = conversa.paginas();
    try {
      const data = await api.get(`/api/sessions/${encodeURIComponent(id)}${paginas > 1 ? `?paginas=${paginas}` : ''}`);
      if (openId !== id || esteGet !== ultimoGet) return;
      lido = data;
      falhaAoLer = null;
      delete dialog.dataset.lendo;
      sessaoDoMotor = data.motor === true;
      shownSeq = seqDe(data);
      fillHeader(data);
      fillSummary(data);
      fillRequest(data.permissions?.[0] ?? null);
      modo.fill(data);
      ligada.fill(data);
      conversa.fill(data);
      fillAgents($('detail-agents'), $('detail-agents-list'), data.subagentsRecent);
      fillLinks($('detail-links'), $('detail-links-list'), data, sessions(), irPara);
      shownStatus = data.status;
      fillControls(data);
      syncEstado(data);
    } catch (error) {
      if (openId !== id || esteGet !== ultimoGet) return;
      delete dialog.dataset.lendo;
      falhaAoLer = error.message;
      syncEstado(session ?? lido);
      if (!sessaoDoMotor) {
        $('detail-answer').textContent = `não consegui ler o resumo (${error.message})`;
        $('detail-answer').classList.remove('md');
      }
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
    // Fechada, apagada ou o link é antigo: a tela diz, e só você sai dela (decisão 13).
    if (!session) {
      if (!('sumiu' in dialog.dataset)) {
        dialog.dataset.sumiu = '';
        fillRequest(null);
        syncEstado(null);
      }
      return;
    }
    if ('sumiu' in dialog.dataset) {
      delete dialog.dataset.sumiu;
      open(openId, session);
      return;
    }
    const current = session.permission?.id ?? null;
    if (current !== (shown?.id ?? null)) open(openId, session);
    // Item novo na conversa (o `conversaSeq` do motor; na de fora, cada evento dos hooks): relê.
    else if (seqDe(session) !== shownSeq) {
      shownSeq = seqDe(session);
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

  /** Voltar à visão: o ✕, o Esc, o "Voltar para" (no largo, o app.js tira o endereço; no celular, só fecha). */
  function fechar() {
    if (largo.matches && aoFechar) aoFechar();
    else close();
  }

  $('detail-close').addEventListener('click', fechar);
  $('sessao-sumiu-voltar').addEventListener('click', fechar);
  $('sessao-tentar').addEventListener('click', () => { if (openId) open(openId); });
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
  // Na folha do celular, tocar no fundo fecha. O rascunho fica guardado (detail-chat.js), então fechar não perde texto.
  fecharAoTocarFora(dialog, { fechar: close });
  dialog.addEventListener('close', () => {
    // O evento chega depois: se outra Sessão abriu nesse meio-tempo (o endereço mudou logo após fechar), ela fica.
    if (dialog.open) return;
    openId = null;
    delete dialog.dataset.escrevendo;
    delete dialog.dataset.sumiu;
    abrirMais(false);
    // Fechado, o loop para e o relógio do pedido também.
    syncLoopPlay();
    syncRequestClock();
    document.body.removeAttribute('data-sheet');
    onOpenChange(null);
  });

  /**
   * O teclado no largo (decisão 12). Esc: fecha o ⋯, sai do campo e, fora dele, volta à visão. Com os atalhos ligados e
   * fora de campo: J e K trocam de Sessão na ordem da lista, M vai à mensagem. Nada para Permitir ou Negar.
   */
  let gAte = 0;
  document.addEventListener('keydown', (event) => {
    // defaultPrevented: o Esc já fechou a lista de comandos do campo (comandos-view.js).
    if (!dialog.open || dialog.matches(':modal') || event.defaultPrevented || event.isComposing) return;
    if (document.querySelector('dialog:modal')) return;
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const campo = event.target instanceof Element ? event.target.closest('input, textarea, select, [contenteditable="true"]') : null;
    if (event.key === 'Escape') {
      event.preventDefault();
      if (!menuMais.hidden) {
        abrirMais(false);
        mais.focus();
      } else if (campo) $('detail-name').focus();
      else fechar();
      return;
    }
    if (campo || event.repeat || !atalhosLigados() || !largo.matches) return;
    const letra = event.key.toLowerCase();
    // G e a letra de uma visão é do "Ir para" (comando-janela.js): o M depois do G é a Mesa, não a mensagem.
    const depoisDoG = Date.now() < gAte;
    gAte = letra === 'g' ? Date.now() + 1500 : 0;
    if (depoisDoG) return;
    if (letra === 'j' || letra === 'k') {
      const vizinha = vizinhaNaLista(idsDaLista(), openId, letra === 'j' ? 1 : -1);
      if (!vizinha) return;
      event.preventDefault();
      irPara(vizinha);
      // O nome da outra Sessão já está no h2: o leitor de tela o lê de novo ao receber o foco.
      $('detail-name').blur();
      $('detail-name').focus({ preventScroll: true });
    } else if (letra === 'm' && chatBox.disponivel()) {
      event.preventDefault();
      dialog.dataset.escrevendo = '';
      syncMensagem();
      chatBox.focar();
    }
  });

  return { open, onSnapshot, close, openId: () => openId };
}
