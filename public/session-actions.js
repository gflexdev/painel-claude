// Abrir demanda nova (janela "Nova demanda") e a linha de ações do detalhe: vigiar, + demanda filha, arquivar no
// painel, fechar e apagar. Cada botão aparece só com o ajuste dele ligado; vigiar e arquivar valem sempre.
// Fechar e apagar não têm volta: passam por uma janela de confirmação. Arquivar desfaz com um toque.
import { CONFIRMAR, DESFAZER, rotaDaSessao, textoFeito, verboDe } from './acoes.js';
import { confirmar } from './confirmacao.js';
import { el } from './format.js';
import { MODELOS, MODELO_DE_PARTIDA, VIGIAR_DE_PARTIDA, opcaoDaPasta, pedidoDaNovaDemanda } from './nova-demanda.js';

const $ = (id) => document.getElementById(id);

/**
 * Janela "Nova demanda": título, projeto, máquina (só o Mac por enquanto), modelo, primeiro pedido e Vigiar. Com
 * `parent`, abre como filha na pasta da mãe. Aberta, a sessão nova abre no detalhe (`onOpened`).
 */
export function createLauncher({ api, onOpened = () => {} }) {
  const dialog = $('launch');
  const form = $('launch-form');
  const titulo = $('launch-titulo');
  const project = $('launch-project');
  const projectRow = $('launch-project-row');
  const projectHint = $('launch-project-ajuda');
  const modelos = $('launch-modelos');
  const prompt = $('launch-prompt');
  const watch = $('launch-watch');
  const submit = $('launch-submit');
  const feedback = $('launch-feedback');
  const cancelar = $('launch-cancel');
  let parent = null;
  let busy = false;
  let modelo = MODELO_DE_PARTIDA;

  const sync = () => {
    submit.disabled = busy || !titulo.value.trim() || !prompt.value.trim() || (!parent && !project.value);
    cancelar.disabled = busy;
  };
  // A ajuda debaixo da pasta segue a opção escolhida (o leitor de tela a lê por aria-describedby).
  const showPath = () => { projectHint.textContent = project.selectedOptions[0]?.dataset.ajuda ?? ''; };
  const pintarModelos = () => {
    modelos.querySelectorAll('button').forEach((botao) => botao.setAttribute('aria-pressed', String(botao.dataset.modelo === modelo)));
  };
  modelos.replaceChildren(...MODELOS.map(({ valor, texto }) => {
    const botao = el('button', 'launch-pilula', texto);
    botao.type = 'button';
    botao.dataset.modelo = valor;
    botao.addEventListener('click', () => {
      modelo = valor;
      pintarModelos();
    });
    return botao;
  }));

  async function open(options = {}) {
    parent = options.parent ?? null;
    $('launch-title').textContent = parent ? 'Nova demanda filha' : 'Nova demanda';
    $('launch-sub').textContent = parent
      ? `Abre no modo Livre na pasta de "${parent.name}" e fica ligada a ela no painel.`
      : 'Abre uma sessão no modo Livre: você conduz pelo painel.';
    projectRow.hidden = Boolean(parent);
    watch.checked = VIGIAR_DE_PARTIDA;
    modelo = MODELO_DE_PARTIDA;
    pintarModelos();
    feedback.textContent = '';
    if (!dialog.open) dialog.showModal();
    sync();
    if (!parent) {
      try {
        const { projects, canLaunch } = await api.get('/api/projects');
        project.replaceChildren(...projects.map((p) => {
          const { texto, valor, ajuda } = opcaoDaPasta(p);
          const option = el('option', '', texto);
          option.value = valor;
          option.title = ajuda;
          option.dataset.ajuda = ajuda;
          return option;
        }));
        showPath();
        if (!canLaunch) feedback.textContent = 'O painel não achou o comando claude no Mac. Rode o instalador de novo.';
        else if (!projects.length) feedback.textContent = 'Ainda não conheço nenhuma pasta de projeto: abra uma sessão no Mac primeiro.';
      } catch (error) {
        feedback.textContent = `Não consegui ler os projetos (${error.message}).`;
      }
    }
    sync();
    titulo.focus();
  }

  const limpar = () => {
    titulo.value = '';
    prompt.value = '';
  };

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (busy) return;
    busy = true;
    feedback.textContent = 'abrindo a demanda…';
    sync();
    try {
      const { sessionId } = await api.post('/api/demandas', pedidoDaNovaDemanda({
        titulo: titulo.value,
        pedido: prompt.value,
        pasta: project.value,
        modelo,
        pai: parent?.id ?? null,
        vigiar: watch.checked,
      }));
      limpar();
      feedback.textContent = '';
      dialog.close();
      onOpened(sessionId);
    } catch (error) {
      // 409: o próprio dono encerrou a sessão enquanto ela abria (outra Tela). Não é falha: a demanda já existe.
      if (error.status === 409) limpar();
      feedback.textContent = error.status === 409 ? 'A sessão foi encerrada antes de terminar de abrir.' : `Não abriu: ${error.message}`;
    }
    busy = false;
    sync();
  });
  [titulo, prompt, project].forEach((node) => node.addEventListener('input', sync));
  project.addEventListener('change', showPath);
  cancelar.addEventListener('click', () => dialog.close());
  // Durante o envio a janela não fecha (Esc, Cancelar ou o fundo): o retorno, até o erro, aparece nela.
  dialog.addEventListener('cancel', (event) => { if (busy) event.preventDefault(); });
  dialog.addEventListener('click', (event) => { if (event.target === dialog && !busy) dialog.close(); });

  return { open };
}

/** Linha de ações do detalhe. `features()` são os Ajustes do último snapshot. */
export function createDetailActions({ api, sessionId, launcher, features, onDone }) {
  const watch = $('act-watch');
  const child = $('act-child');
  const archive = $('act-archive');
  const close = $('act-close');
  const interrupt = $('act-interrupt');
  const remove = $('act-remove');
  const note = $('act-note');
  const undo = $('act-undo');
  const confirmDialog = $('sessao-confirm');
  let current = null;

  const showNote = (texto, podeDesfazer = false) => {
    note.textContent = texto;
    undo.hidden = !podeDesfazer;
  };

  /** Manda a ação e diz o retorno. `lancar`: o erro sobe para quem chamou (a janela de confirmação o mostra). */
  const run = async (acao, { lancar = false } = {}) => {
    const id = sessionId();
    if (!id) return;
    const sessao = current;
    showNote('enviando…');
    let resposta;
    try {
      resposta = await api.post(rotaDaSessao(id, acao));
    } catch (error) {
      showNote(lancar ? '' : `Não deu: ${error.message}`);
      if (lancar) throw error;
      return;
    }
    showNote(textoFeito(acao, sessao, resposta), acao === 'archive');
    onDone(acao);
  };

  /** Fechar e apagar: a janela pergunta; só o botão do verbo age. */
  const pedirConfirmacao = (acao) => {
    if (!current) return;
    confirmar(confirmDialog, { ...CONFIRMAR[verboDe(acao, current)](current.name), perigo: true, agir: () => run(acao, { lancar: true }) });
  };

  watch.addEventListener('click', () => {
    if (!current) return;
    run(current.watched ? 'unwatch' : 'watch');
  });
  child.addEventListener('click', () => { if (current) launcher.open({ parent: current }); });
  archive.addEventListener('click', () => {
    if (!current) return;
    run(current.archived ? 'unarchive' : 'archive');
  });
  undo.textContent = DESFAZER;
  undo.addEventListener('click', () => run('unarchive'));
  close.addEventListener('click', () => pedirConfirmacao('close'));
  interrupt.addEventListener('click', () => run('interrupt'));
  remove.addEventListener('click', () => pedirConfirmacao('remove'));
  confirmDialog.addEventListener('click', (event) => { if (event.target === confirmDialog) confirmDialog.close(); });

  return {
    /** `data` é o item do snapshot ou o detalhe da sessão. */
    fill(data) {
      if (current?.id !== data.id) {
        showNote('');
        if (confirmDialog.open) confirmDialog.close();
      }
      // `watched` e `archived` só vêm quando verdadeiros: sem eles, a sessão não é vigiada nem arquivada.
      current = { ...current, ...data, watched: data.watched === true, archived: data.archived === true };
      const flags = features() ?? {};
      // A sessão de fora de outra máquina o painel só olha; a do motor ele conduz em qualquer máquina.
      const local = !current.machine || current.motor === true;
      const alive = current.status !== 'ended';
      watch.hidden = !alive;
      // Quadro Web-Detalhe: "◉ Vigiada" apertado; tocar de novo para de vigiar.
      watch.textContent = current.watched ? '◉ Vigiada' : 'Vigiar';
      watch.setAttribute('aria-pressed', String(current.watched));
      watch.setAttribute('aria-label', current.watched ? 'Sessão vigiada. Parar de vigiar' : 'Vigiar esta sessão');
      watch.title = current.watched
        ? 'Para de mandar Aviso desta sessão'
        : 'Manda um Aviso quando a sessão terminar, der erro ou esperar você';
      child.hidden = !(flags.launch && local && alive);
      // Sessão do motor: Interromper durante o turno (também esperando aprovação) e Encerrar sempre (não depende do
      // ajuste de fechar).
      interrupt.hidden = !(current.motor && (current.status === 'working' || current.status === 'waiting'));
      close.hidden = !(((flags.closeRemove && current.background) || current.motor) && alive);
      close.textContent = current.motor ? 'Encerrar sessão' : 'Fechar sessão';
      remove.hidden = !(flags.closeRemove && current.background && !current.motor);
      remove.title = 'Apaga a sessão e a worktree dela (claude rm)';
      archive.textContent = current.archived ? 'Desarquivar' : 'Arquivar';
      archive.title = current.archived ? 'Volta aos quadros e ao mapa' : 'Tira dos quadros e do mapa (o app do Claude não muda)';
      // Desarquivada por outro caminho (ou pediu algo): o Desfazer não serve mais.
      if (!current.archived) undo.hidden = true;
    },
    reset() {
      current = null;
      showNote('');
    },
  };
}
