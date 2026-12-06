// Abrir sessão nova (janela "Nova sessão") e a linha de ações do detalhe: vigiar, + sessão filha, arquivar no
// painel, fechar e apagar. Cada botão aparece só com o ajuste dele ligado; vigiar e arquivar valem sempre.
// Fechar e apagar não têm volta: passam por uma janela de confirmação. Arquivar desfaz com um toque.
import { CONFIRMAR, DESFAZER, rotaDaSessao, textoFeito } from './acoes.js';
import { confirmar } from './confirmacao.js';
import { el } from './format.js';
import { VIGIAR_DE_PARTIDA, opcaoDaPasta, pedidoDaNovaSessao } from './nova-sessao.js';

const $ = (id) => document.getElementById(id);

/**
 * Janela "Nova sessão": pasta, pedido, nome e Vigiar (ligado de partida, #53). Com `parent`, abre como filha na
 * pasta da mãe. A vigia liga quando o painel acha o id da sessão nova (alguns segundos depois).
 */
export function createLauncher({ api }) {
  const dialog = $('launch');
  const form = $('launch-form');
  const project = $('launch-project');
  const projectRow = $('launch-project-row');
  const projectHint = $('launch-project-ajuda');
  const name = $('launch-name');
  const prompt = $('launch-prompt');
  const watch = $('launch-watch');
  const submit = $('launch-submit');
  const feedback = $('launch-feedback');
  let parent = null;
  let busy = false;

  const sync = () => { submit.disabled = busy || !prompt.value.trim() || (!parent && !project.value); };
  // A ajuda debaixo da pasta segue a opção escolhida (o leitor de tela a lê por aria-describedby).
  const showPath = () => { projectHint.textContent = project.selectedOptions[0]?.dataset.ajuda ?? ''; };

  async function open(options = {}) {
    parent = options.parent ?? null;
    $('launch-title').textContent = parent ? 'Nova sessão filha' : 'Nova sessão';
    $('launch-sub').textContent = parent
      ? `Abre em segundo plano na pasta de "${parent.name}" e fica ligada a ela no painel.`
      : 'Abre em segundo plano no Mac. Ela aparece nos quadros assim que começar.';
    projectRow.hidden = Boolean(parent);
    watch.checked = VIGIAR_DE_PARTIDA;
    feedback.textContent = '';
    if (!dialog.open) dialog.showModal();
    sync();
    if (parent) {
      prompt.focus();
      return;
    }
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
    sync();
    prompt.focus();
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (busy) return;
    busy = true;
    feedback.textContent = 'abrindo a sessão…';
    sync();
    try {
      await api.post('/api/sessions', pedidoDaNovaSessao({
        prompt: prompt.value,
        nome: name.value,
        pasta: project.value,
        pai: parent?.id ?? null,
        vigiar: watch.checked,
      }));
      prompt.value = '';
      name.value = '';
      watch.checked = VIGIAR_DE_PARTIDA;
      feedback.textContent = '';
      dialog.close();
    } catch (error) {
      feedback.textContent = `Não abriu: ${error.message}`;
    }
    busy = false;
    sync();
  });
  [prompt, project].forEach((node) => node.addEventListener('input', sync));
  project.addEventListener('change', showPath);
  $('launch-cancel').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });

  return { open };
}

/** Linha de ações do detalhe. `features()` são os Ajustes do último snapshot. */
export function createDetailActions({ api, sessionId, launcher, features, onDone }) {
  const watch = $('act-watch');
  const child = $('act-child');
  const archive = $('act-archive');
  const close = $('act-close');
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
    try {
      await api.post(rotaDaSessao(id, acao));
    } catch (error) {
      showNote(lancar ? '' : `Não deu: ${error.message}`);
      if (lancar) throw error;
      return;
    }
    showNote(textoFeito(acao, sessao), acao === 'archive');
    onDone(acao);
  };

  /** Fechar e apagar: a janela pergunta; só o botão do verbo age. */
  const pedirConfirmacao = (acao) => {
    if (!current) return;
    confirmar(confirmDialog, { ...CONFIRMAR[acao](current.name), perigo: true, agir: () => run(acao, { lancar: true }) });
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
      const local = !current.machine;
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
      close.hidden = !(flags.closeRemove && current.background && alive);
      remove.hidden = !(flags.closeRemove && current.background);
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
