// Janela do comando ⌘K: camada fina de DOM sobre comando.js, que decide a busca, as ações e o teclado.
// Combobox com listbox (aria-activedescendant): o foco fica sempre no campo; as setas escolhem, Enter age, Esc fecha.
import { JA_RESPONDIDO, jaRespondido } from './acoes.js';
import { atalhosLigados } from './preferencias-aparelho.js';
import { ICONES_DAS_VISOES, icone as iconeSvg } from './icone.js';
import { SITUACOES, situacaoDe } from './aparencia.js';
import { atalhoDoPainel, ehAtalhoDoComando, ehMac, itensDoComando, teclaDoComando } from './comando.js';
import { fecharAoTocarFora } from './fechar-fora.js';
import { el, pintarSituacao } from './format.js';

const $ = (id) => document.getElementById(id);
/** Depois de uma ação que deu certo, o quadro mostra a resposta por este tempo e fecha. */
const FECHA_DEPOIS_MS = 1200;
/** Quanto tempo o G espera a letra da visão. */
const ESPERA_DO_G_MS = 1500;

/** O texto com o trecho achado em negrito (só nós de texto, nada de innerHTML). Também na lista de comandos. */
export function comTrecho(texto, trecho) {
  const caixa = el('span', 'comando-texto');
  if (!trecho) {
    caixa.textContent = texto;
    return caixa;
  }
  const [inicio, fim] = trecho;
  caixa.append(texto.slice(0, inicio), el('strong', '', texto.slice(inicio, fim)), texto.slice(fim));
  return caixa;
}

/** A tecla à direita da linha (⌘↵, G M, N): só para quem vê; o leitor de tela já tem o aria-keyshortcuts do botão. */
function tecla(texto) {
  const caixa = el('kbd', 'comando-tecla', texto);
  caixa.setAttribute('aria-hidden', 'true');
  return caixa;
}

/** Ponto da Situação, nome (o trecho achado em negrito), o dia se for de outro dia, e a palavra à direita. */
function linhaDaSessao(item) {
  const { sessao, trechos, palavra, quando } = item;
  // O ponto tem sempre a cor da Situação (a arquivada também); a palavra só se pinta quando não é "Arquivada".
  const cor = SITUACOES[situacaoDe(sessao)];
  const ponto = el('span', 'comando-ponto');
  pintarSituacao(ponto, cor);
  if (palavra.situacao === 'esperando') ponto.dataset.aceso = '';
  const nome = comTrecho(sessao.name, trechos.nome);
  if (quando) nome.append(`, ${quando}`);
  // Achada só pelo projeto: o projeto aparece, para a linha mostrar por que veio.
  if (!trechos.nome && trechos.projeto) nome.append(el('span', 'comando-projeto', ', '), comTrecho(sessao.project, trechos.projeto));
  const situacao = el('span', 'comando-situacao', palavra.texto);
  if (palavra.situacao) situacao.style.color = cor.corTexto;
  return [ponto, nome, situacao];
}

function linhaDeAcao(item, teclaPrincipal) {
  // As visões levam o ícone do menu; as ações, o sinal curto delas.
  const icone = el('span', 'comando-icone', item.iconeDaVisao ? '' : item.icone);
  if (item.iconeDaVisao) icone.append(iconeSvg(ICONES_DAS_VISOES[item.iconeDaVisao], 16));
  icone.setAttribute('aria-hidden', 'true');
  if (item.tom) icone.dataset.tom = item.tom;
  const partes = [icone, el('span', 'comando-texto', item.rotulo)];
  const atalho = item.principal ? teclaPrincipal : item.tecla;
  if (atalho) partes.push(tecla(atalho));
  return partes;
}

/** Um grupo do quadro (Sessões, Ações para…, Ir para): o título e uma opção por item, a ativa marcada. */
function caixaDoGrupo(grupo, { itens, ativoId, teclaPrincipal }) {
  const caixa = el('div', 'comando-grupo');
  caixa.setAttribute('role', 'group');
  const titulo = el('span', 'comando-grupo-titulo', grupo.titulo);
  titulo.id = `comando-grupo-${grupo.id}`;
  caixa.setAttribute('aria-labelledby', titulo.id);
  caixa.append(titulo, ...grupo.itens.map((item) => {
    const linha = el('div', 'comando-item');
    linha.id = `comando-op-${itens.indexOf(item)}`;
    linha.setAttribute('role', 'option');
    linha.dataset.id = item.id;
    linha.setAttribute('aria-selected', String(item.id === ativoId));
    linha.append(...(item.sessao ? linhaDaSessao(item) : linhaDeAcao(item, teclaPrincipal)));
    return linha;
  }));
  return caixa;
}

/**
 * @param {object} opcoes
 *   api; sessoes() e features() do último snapshot; visao(): a visão aberta;
 *   aoAbrirSessao(id), aoIrPara(visao), aoNovaSessao(pai | undefined): o que os botões de hoje fazem.
 */
export function createComando({ api, sessoes, features, visao, aoAbrirSessao, aoIrPara, aoNovaSessao }) {
  const dialog = $('comando');
  const campo = $('comando-busca');
  const lista = $('comando-lista');
  const vazio = $('comando-vazio');
  const nota = $('comando-nota');
  const botao = $('comando-botao');
  const mac = ehMac(navigator.userAgentData?.platform || navigator.platform);
  const teclaPrincipal = mac ? '⌘↵' : 'Ctrl ↵';

  let itens = [];
  let ativoId = null;
  let alvoId = null;
  let ocupado = false;
  let fechaTimer = null;

  const indiceAtivo = () => itens.findIndex((item) => item.id === ativoId);

  function desenhar({ rolar = true } = {}) {
    const busca = campo.value;
    const montagem = itensDoComando({
      sessoes: sessoes(), busca, features: features() ?? {}, visaoAtual: visao(), alvoId, agora: Date.now(),
    });
    itens = montagem.itens;
    // O alvo fica preso à Sessão mostrada: um snapshot que reordena a lista não troca "Ações para" debaixo do ⌘↵.
    alvoId ??= itens.find((item) => item.sessao)?.sessao.id ?? null;
    if (indiceAtivo() < 0) ativoId = itens[0]?.id ?? null;
    vazio.hidden = !(montagem.semSessao && busca.trim());
    lista.replaceChildren(...montagem.grupos.map((grupo) => caixaDoGrupo(grupo, { itens, ativoId, teclaPrincipal })));
    const ativoNo = lista.querySelector('[aria-selected="true"]');
    if (ativoNo) campo.setAttribute('aria-activedescendant', ativoNo.id);
    else campo.removeAttribute('aria-activedescendant');
    if (rolar) ativoNo?.scrollIntoView({ block: 'nearest' });
  }

  /** Escolhe o item; escolher uma Sessão faz das ações dela as do grupo "Ações para". */
  function escolher(id, opcoes) {
    ativoId = id;
    const item = itens.find((i) => i.id === id);
    if (item?.sessao) alvoId = item.sessao.id;
    desenhar(opcoes);
  }

  function fechar() {
    clearTimeout(fechaTimer);
    if (dialog.open) dialog.close();
  }

  async function agir(item) {
    if (!item || ocupado) return;
    const { acao } = item;
    if (acao.tipo === 'abrir') {
      fechar();
      aoAbrirSessao(acao.sessaoId);
      return;
    }
    if (acao.tipo === 'visao') {
      fechar();
      aoIrPara(acao.visao);
      return;
    }
    if (acao.tipo === 'nova') {
      fechar();
      aoNovaSessao(acao.paiId ? sessoes().find((s) => s.id === acao.paiId) : undefined);
      return;
    }
    ocupado = true;
    nota.textContent = 'enviando…';
    try {
      await api.post(acao.caminho, acao.corpo);
      nota.textContent = acao.feito;
      fechaTimer = setTimeout(fechar, FECHA_DEPOIS_MS);
    } catch (error) {
      nota.textContent = jaRespondido(error) ? JA_RESPONDIDO : `Não deu: ${error.message}`;
    }
    ocupado = false;
  }

  function abrir() {
    // Outra janela modal aberta (Nova demanda, Ajustes…): o ⌘K espera ela fechar.
    if (document.querySelector('dialog:modal:not(#detail):not(#comando)')) return;
    clearTimeout(fechaTimer);
    campo.value = '';
    ativoId = null;
    alvoId = null;
    nota.textContent = '';
    if (!dialog.open) dialog.showModal();
    desenhar();
    campo.focus();
  }

  campo.addEventListener('input', () => {
    ativoId = null;
    alvoId = null;
    nota.textContent = '';
    desenhar();
  });
  campo.addEventListener('keydown', (event) => {
    const passo = teclaDoComando(event, { indice: indiceAtivo(), total: itens.length, mac });
    if (!passo) return;
    event.preventDefault();
    if (passo.tipo === 'mover') escolher(itens[passo.indice].id);
    else if (passo.tipo === 'agir') agir(itens[indiceAtivo()]);
    else if (passo.tipo === 'principal') agir(itens.find((i) => i.principal));
  });
  // O ponteiro escolhe sem tirar o foco do campo; o toque age.
  lista.addEventListener('mousedown', (event) => event.preventDefault());
  lista.addEventListener('pointermove', (event) => {
    const linha = event.target.closest('.comando-item');
    if (linha && linha.dataset.id !== ativoId) escolher(linha.dataset.id, { rolar: false });
  });
  lista.addEventListener('click', (event) => {
    const linha = event.target.closest('.comando-item');
    if (linha) agir(itens.find((i) => i.id === linha.dataset.id));
  });
  fecharAoTocarFora(dialog, { fechar });
  dialog.addEventListener('close', () => clearTimeout(fechaTimer));

  document.addEventListener('keydown', (event) => {
    if (!ehAtalhoDoComando(event, mac)) return;
    event.preventDefault();
    if (dialog.open) fechar();
    else abrir();
  });

  // G e a letra da visão, N para a Nova demanda: as teclas que o "Ir para" mostra. Nunca com o foco num campo
  // (mensagem do detalhe, Nova demanda) nem com janela modal aberta.
  let gAte = 0;
  document.addEventListener('keydown', (event) => {
    const alvo = event.target;
    const escrevendo = alvo instanceof Element && (alvo.isContentEditable || alvo.closest('input, textarea, select'));
    if (event.defaultPrevented || event.isComposing || escrevendo || document.querySelector('dialog:modal') || !atalhosLigados()) return;
    const atalho = atalhoDoPainel(event, { depoisDoG: Date.now() < gAte });
    gAte = atalho?.tipo === 'g' ? Date.now() + ESPERA_DO_G_MS : 0;
    if (atalho?.tipo === 'visao' && atalho.visao !== visao()) {
      event.preventDefault();
      aoIrPara(atalho.visao);
    } else if (atalho?.tipo === 'nova' && features()?.launch === true) {
      event.preventDefault();
      aoNovaSessao();
    }
  });
  botao.addEventListener('click', abrir);
  $('comando-botao-tecla').textContent = mac ? '⌘K' : 'Ctrl K';
  botao.setAttribute('aria-keyshortcuts', mac ? 'Meta+K' : 'Control+K');

  return {
    abrir,
    /** Snapshot novo com o quadro aberto: Situações e pedidos mudam na hora. */
    atualizar() {
      if (dialog.open) desenhar({ rolar: false });
    },
  };
}
