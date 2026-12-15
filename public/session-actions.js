// Abrir demanda nova (janela "Nova demanda") e a linha de ações do detalhe: vigiar, + demanda filha, arquivar no
// painel, fechar e apagar. Cada botão aparece só com o ajuste dele ligado; vigiar e arquivar valem sempre.
// Fechar e apagar não têm volta: passam por uma janela de confirmação. Arquivar desfaz com um toque.
import { ligarComandos } from './comandos-view.js';
import { fecharAoTocarFora } from './fechar-fora.js';
import { CONFIRMAR, DESFAZER, rotaDaSessao, textoFeito, verboDe } from './acoes.js';
import { confirmar } from './confirmacao.js';
import { el } from './format.js';
import { avisoSemPasta, projetoDePartida } from './projetos.js';
import {
  MODELOS, MODELO_DE_PARTIDA, VIGIAR_DE_PARTIDA, caminhoCurto, linhaDaCarga, maquinaDePartida, pedidoDaNovaDemanda,
  partesDaRedeDoProjeto, textoDaRede, textoDoAbrir,
} from './nova-demanda.js';
import { AJUDA_DA_LEITURA, MODELO_DO_MODO, MODOS_DA_TELA, MODO_DE_PARTIDA, ehLeitura } from './modos.js';

const $ = (id) => document.getElementById(id);
/** Texto em partes ({ texto, forte? }, nova-demanda.js) → nós; o forte vira <b>. Sem HTML. */
const pintar = (node, partes) => node.replaceChildren(...partes.map(({ texto, forte }) => (forte ? el('b', '', texto) : texto)));
const SUB_NOVA = Object.freeze([
  { texto: 'Abre uma sessão no modo que você escolher. ' }, { texto: 'Livre', forte: true }, { texto: ', você conduz; ' },
  { texto: 'Investigação', forte: true }, { texto: ' e ' }, { texto: 'Análise', forte: true }, { texto: ' só leem e entregam à demanda.' },
]);

/**
 * Janela "Nova demanda": título, projeto, máquina (um cartão por máquina com a pasta do projeto, a sugerida já
 * marcada; GET /api/escolha), modo (os de leitura marcam Opus), modelo, primeiro pedido e Vigiar. Com `parent`, abre como filha na máquina e na
 * pasta da mãe. Aberta, a sessão nova abre no detalhe (`onOpened`). Sem projeto cadastrado, ou com o pedido sem pasta,
 * `aoCadastrar(nome | null)` abre o formulário de projeto (Novo ou Editar) e resolve com { projeto } quando ele salva.
 */
export function createLauncher({ api, onOpened = () => {}, features = () => ({}), aoCadastrar = async () => null }) {
  const dialog = $('launch');
  const form = $('launch-form');
  const titulo = $('launch-titulo');
  const project = $('launch-project');
  const projectRow = $('launch-project-row');
  const projectRede = $('launch-project-ajuda');
  const primeiro = $('launch-primeiro');
  const primeiroBotao = $('launch-primeiro-botao');
  const semPasta = $('launch-sem-pasta');
  const semPastaTexto = $('launch-sem-pasta-texto');
  const cadastrarPasta = $('launch-cadastrar');
  const maquinaRow = $('launch-maquina-row');
  const cartoes = $('launch-maquinas');
  const porque = $('launch-porque');
  const caminho = $('launch-caminho');
  const modos = $('launch-modos');
  const modelos = $('launch-modelos');
  const prompt = $('launch-prompt');
  const watch = $('launch-watch');
  const submit = $('launch-submit');
  const feedback = $('launch-feedback');
  const cancelar = $('launch-cancel');
  let parent = null;
  let busy = false;
  let modelo = MODELO_DE_PARTIDA;
  let modo = MODO_DE_PARTIDA;
  /** A resposta de GET /api/escolha do projeto escolhido, e o id da máquina marcada. */
  let escolha = null;
  let maquina = null;
  /** Só a última leitura vale: da escolha (trocar de projeto ou reabrir no meio) e dos projetos (reabrir no meio). */
  let leitura = 0;
  let abertura = 0;
  /** O projeto pedido que não tem pasta: o "Cadastrar a pasta" abre o Editar dele. */
  let pedidoSemPasta = null;

  const marcada = () => escolha?.maquinas.find((m) => m.id === maquina) ?? null;
  const sync = () => {
    submit.disabled = busy || !titulo.value.trim() || !prompt.value.trim() || (!parent && !marcada());
    cancelar.disabled = busy;
    // Durante o envio, a máquina e o projeto não mudam: o pedido já saiu com eles.
    project.disabled = busy;
    cartoes.inert = busy;
  };
  const pintarModelos = () => {
    modelos.querySelectorAll('button').forEach((botao) => botao.setAttribute('aria-pressed', String(botao.dataset.modelo === modelo)));
  };

  function cartao(m) {
    const botao = el('button', 'launch-maquina');
    botao.type = 'button';
    botao.dataset.maquina = m.id;
    botao.dataset.filtrada = String(!m.elegivel);
    const topo = el('span', 'launch-maquina-topo');
    topo.append(el('span', 'launch-maquina-nome', m.nome));
    if (m.id === escolha.sugerida) topo.append(el('span', 'launch-maquina-selo', 'Sugerida'));
    const { partes, alerta } = linhaDaCarga(m);
    const carga = el('span', 'launch-maquina-carga');
    pintar(carga, partes);
    carga.dataset.alerta = String(alerta);
    botao.append(topo, carga);
    const rede = textoDaRede(m.estadoRede, escolha.rede.rede);
    if (rede) {
      const linha = el('span', 'launch-maquina-rede', rede);
      linha.dataset.estado = m.estadoRede;
      botao.append(linha);
    }
    botao.addEventListener('click', () => {
      if (busy) return;
      maquina = m.id;
      marcar();
    });
    return botao;
  }

  /** O GET da lista de comandos do pedido: a filha pela mãe, a demanda nova pela máquina e pela pasta marcadas. */
  function rotaDosComandos() {
    if (parent) return `/api/comandos?mae=${encodeURIComponent(parent.id)}`;
    const escolhida = marcada();
    return escolhida ? `/api/comandos?maquina=${encodeURIComponent(escolhida.id)}&pasta=${encodeURIComponent(escolhida.pasta)}` : null;
  }
  const comandos = ligarComandos(prompt, {
    api,
    rota: rotaDosComandos,
    maquina: () => (parent ? parent.machine ?? null : marcada()?.id ?? null),
  });

  /**
   * Só troca a marcação (o foco fica no cartão tocado), o caminho da máquina marcada e o texto do botão. A lista de
   * comandos vem de novo: a máquina ou a pasta mudou.
   */
  function marcar() {
    const escolhida = marcada();
    cartoes.querySelectorAll('.launch-maquina').forEach((botao) => botao.setAttribute('aria-pressed', String(botao.dataset.maquina === maquina)));
    caminho.textContent = escolhida ? caminhoCurto(escolhida.pasta) : '';
    submit.textContent = parent ? 'Abrir demanda' : textoDoAbrir(escolhida);
    // Forçando uma máquina filtrada: o leitor de tela lê, no botão, o porquê (que traz o motivo de cada máquina).
    if (escolhida && !escolhida.elegivel) submit.setAttribute('aria-describedby', 'launch-porque');
    else submit.removeAttribute('aria-describedby');
    sync();
    comandos.atualizar();
  }

  function montarMaquinas() {
    pintar(projectRede, escolha ? partesDaRedeDoProjeto(escolha.rede) : []);
    cartoes.replaceChildren(...(escolha?.maquinas ?? []).map(cartao));
    porque.textContent = escolha?.porque ?? '';
    porque.dataset.alerta = String(Boolean(escolha) && !escolha.sugerida);
    marcar();
  }

  async function carregarEscolha() {
    leitura += 1;
    const vez = leitura;
    escolha = null;
    maquina = null;
    montarMaquinas();
    // Sem projeto escolhido não há cartão de máquina: o campo inteiro some (só a abertura sem mãe chega aqui).
    maquinaRow.hidden = !project.value;
    if (!project.value) return;
    porque.textContent = 'lendo as máquinas…';
    try {
      const lida = await api.get(`/api/escolha?projeto=${encodeURIComponent(project.value)}`);
      if (vez !== leitura) return;
      escolha = lida;
      maquina = maquinaDePartida(lida);
      montarMaquinas();
    } catch (error) {
      if (vez !== leitura) return;
      porque.textContent = `Não consegui ler as máquinas (${error.message}).`;
      porque.dataset.alerta = 'true';
    }
  }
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

  const pintarModos = () => {
    modos.querySelectorAll('input').forEach((radio) => { radio.checked = radio.value === modo; });
    $('launch-modo-ajuda').hidden = !ehLeitura(modo);
    $('launch-modelo-ajuda').hidden = !ehLeitura(modo);
  };
  $('launch-modo-ajuda').textContent = AJUDA_DA_LEITURA;
  // Quadro NovaDemanda: um cartão por modo (rádio de verdade, as setas trocam); o de leitura marca Opus.
  modos.replaceChildren(...MODOS_DA_TELA.map(({ valor, nome, linha }) => {
    const cartao = el('label', `launch-modo modo-${valor}`);
    const radio = el('input');
    radio.type = 'radio';
    radio.name = 'launch-modo';
    radio.value = valor;
    radio.addEventListener('change', () => {
      modo = valor;
      if (MODELO_DO_MODO[valor]) {
        modelo = MODELO_DO_MODO[valor];
        pintarModelos();
      }
      pintarModos();
    });
    cartao.append(radio, el('span', 'launch-modo-nome', nome), el('span', 'launch-modo-linha', linha));
    return cartao;
  }));

  /** Sem projetos, o lugar do <select> é do "Cadastre seu primeiro projeto"; o aviso do pedido sem pasta fica logo abaixo. */
  function mostrarProjeto({ semProjetos = false, nomeSemPasta = null } = {}) {
    const pode = Boolean(features().launch);
    project.hidden = semProjetos;
    primeiro.hidden = !semProjetos;
    primeiroBotao.hidden = !pode;
    pedidoSemPasta = nomeSemPasta;
    semPasta.hidden = !nomeSemPasta;
    semPastaTexto.textContent = nomeSemPasta ? avisoSemPasta(nomeSemPasta) : '';
    cadastrarPasta.hidden = !pode;
  }

  /** A lista de projetos e o marcado (o pedido; sem pedido, o de antes). Só a resposta da abertura de agora vale. */
  async function carregarProjetos(pedido) {
    const vez = abertura;
    try {
      const { projects, canLaunch } = await api.get('/api/projects');
      if (vez !== abertura) return;
      // O projeto já escolhido (a lista da abertura anterior fica no select até a resposta) continua escolhido.
      const antes = project.value;
      const vazio = el('option', '', 'Escolha um projeto');
      vazio.value = '';
      vazio.disabled = true;
      vazio.hidden = true;
      project.replaceChildren(vazio, ...projects.map(({ nome }) => {
        const option = el('option', '', nome);
        option.value = nome;
        return option;
      }));
      const marcado = projetoDePartida(projects, pedido, antes);
      // Nada marcado: a opção vazia "Escolha um projeto", e o Abrir só volta quando você escolher um.
      project.value = marcado ?? '';
      mostrarProjeto({ semProjetos: !projects.length, nomeSemPasta: pedido && !marcado ? pedido : null });
      if (!canLaunch) feedback.textContent = 'O painel não achou o comando claude no Mac. Rode o instalador de novo.';
      carregarEscolha();
    } catch (error) {
      if (vez !== abertura) return;
      feedback.textContent = `Não consegui ler os projetos (${error.message}).`;
    }
    sync();
  }

  /** Cadastrar o primeiro projeto, ou a pasta do pedido: salvo, a lista vem de novo com ele marcado. */
  async function cadastrar(nome) {
    let resultado;
    try {
      resultado = await aoCadastrar(nome);
    } catch (error) {
      feedback.textContent = `Não consegui abrir o projeto (${error.message}).`;
      return;
    }
    // Apagou o projeto pelo Editar: a lista vem de novo sem ele (e sem o aviso da pasta).
    if (resultado?.apagado && dialog.open) carregarProjetos();
    else if (resultado?.projeto && dialog.open) carregarProjetos(resultado.projeto.nome);
  }
  primeiroBotao.addEventListener('click', () => cadastrar(null));
  cadastrarPasta.addEventListener('click', () => cadastrar(pedidoSemPasta));

  async function open(options = {}) {
    parent = options.parent ?? null;
    $('launch-title').textContent = parent ? 'Nova demanda filha' : 'Nova demanda';
    pintar($('launch-sub'), parent
      ? [{ texto: 'Abre na máquina e na pasta de ' }, { texto: `"${parent.name}"`, forte: true }, { texto: ' e fica ligada a ela no painel.' }]
      : SUB_NOVA);
    projectRow.hidden = Boolean(parent);
    maquinaRow.hidden = Boolean(parent);
    watch.checked = VIGIAR_DE_PARTIDA;
    modelo = MODELO_DE_PARTIDA;
    pintarModelos();
    modo = MODO_DE_PARTIDA;
    pintarModos();
    feedback.textContent = '';
    mostrarProjeto();
    abertura += 1;
    leitura += 1;
    escolha = null;
    maquina = null;
    montarMaquinas();
    if (!dialog.open) dialog.showModal();
    sync();
    if (!parent) await carregarProjetos(options.projeto);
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
      const escolhida = marcada();
      const { sessionId } = await api.post('/api/demandas', pedidoDaNovaDemanda({
        titulo: titulo.value,
        pedido: prompt.value,
        pasta: escolhida?.pasta,
        maquina: escolhida?.id,
        modelo,
        modo,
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
  [titulo, prompt].forEach((node) => node.addEventListener('input', sync));
  project.addEventListener('change', () => {
    mostrarProjeto();
    carregarEscolha();
  });
  cancelar.addEventListener('click', () => dialog.close());
  // Durante o envio a janela não fecha (Esc, Cancelar ou o fundo): o retorno, até o erro, aparece nela.
  fecharAoTocarFora(dialog, { podeFechar: () => !busy });

  return { open };
}

/** Linha de ações do detalhe. `features()` são os Ajustes do último snapshot. */
export function createDetailActions({ api, sessionId, launcher, features, onDone }) {
  const watch = $('act-watch');
  const rotuloDoVigiar = watch.querySelector('.act-rotulo');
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
    confirmar(confirmDialog, { ...CONFIRMAR[verboDe(acao, current)](current.name), agir: () => run(acao, { lancar: true }) });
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
  fecharAoTocarFora(confirmDialog);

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
      const local = !current.machine || current.motor;
      const alive = current.status !== 'ended';
      watch.hidden = !alive;
      // Apertado, "Vigiada" (o olho do quadro Web-Sessao fica no lugar do ◉ do Web-Detalhe); tocar de novo para de vigiar.
      rotuloDoVigiar.textContent = current.watched ? 'Vigiada' : 'Vigiar';
      watch.setAttribute('aria-pressed', String(current.watched));
      watch.setAttribute('aria-label', current.watched ? 'Sessão vigiada. Parar de vigiar' : 'Vigiar esta sessão');
      watch.title = current.watched
        ? 'Para de mandar Aviso desta sessão'
        : 'Manda um Aviso quando a sessão terminar, der erro ou esperar você';
      child.hidden = !(flags.launch && local && alive && current.filhaAceita);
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
