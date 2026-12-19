// A página da Demanda (#242; quadros Web-Demanda e Cel-Demanda, docs/interface.md "Demanda"), em #/demanda/<id>: o
// cabeçalho (título, a pílula do estado, o projeto com o Cliente) e as Sessões. Camada de DOM sobre demanda.js. Lê
// GET /api/demandas/<id> ao abrir e de novo a cada snapshot, no máximo um pedido a cada 2 s; a Situação de cada Sessão
// vem do snapshot (ao vivo) e, da que saiu dele, da resposta. Os blocos entram em `pintarPagina`, na ordem do quadro:
// Espera você (o cartão de Máquina da filha e as perguntas das filhas, #243, e as branches sem PR mergeado da
// conclusão, #247) antes das Sessões e as Sobras (#246) depois. O Mapa da demanda (#250) fica na lateral: lido do
// GitHub (GET /api/demandas/<id>/mapa) só ao abrir a página, ao ligar a Spec e no Tentar de novo; sem Spec, ele pede a
// issue. Cada Ticket mostra a filha dele (das Sessões da página, ao vivo) e o livre sem filha viva tem o Abrir filha,
// que abre a janela do cartão de Máquina (#251). No estreito, o ⋯ do alto leva o Concluir demanda e o Trocar a Spec.
import { aparenciaDe } from './aparencia.js';
import { criarCartaoDaFilha } from './cartao-maquina-view.js';
import { createFilhaJanela } from './filha-janela.js';
import { astroDe } from './clawd-estrelas.js';
import {
  branchDaSessao, cabecaDaPerguntaDaFilha, cabecaDasBranches, confirmacaoDeApagar, contagemDoMapa, desdeAConclusao, filhaDoTicket,
  lidoDoGitHub, linhaDaBranch, linhaDaDemandaNaPagina, linhaDaFilhaDoTicket, linhaDoTicket, maquinaDaSessao, papelDaSessao,
  podeAbrirFilha, podePedirFilha, textoDaSobra, textoDoVerTodos,
} from './demanda.js';
import { confirmar } from './confirmacao.js';
import { el, pintarSituacao } from './format.js';
import { icone } from './icone.js';
import { fraseDaLinha } from './linha-sessao.js';
import { pilulaDoEstado, rotaDaDemanda } from './modos.js';
import { nomeLocal } from './nome-local.js';
import { detalheDoEstado } from './projetos.js';
import { enderecoDaSessao } from './sessao-rota.js';

const ESPERA_MS = 2000;

/** Os ícones do Mapa (quadro Web-Demanda): o estado de cada Ticket vem em ícone e texto, sem cor de Situação. */
const ICONES_DO_TICKET = Object.freeze({
  feito: [['circle', { cx: 12, cy: 12, r: 9 }], ['path', { d: 'M8 12.5l2.7 2.7L16 9.8' }]],
  livre: [['circle', { cx: 12, cy: 12, r: 9 }]],
  bloqueado: [['rect', { x: 5, y: 11, width: 14, height: 10, rx: 2 }], ['path', { d: 'M8 11V8a4 4 0 0 1 8 0v3' }]],
  // O livre com filha viva (#251): o círculo tracejado com o ponto.
  comFilha: [['circle', { cx: 12, cy: 12, r: 9, 'stroke-dasharray': '3 3' }], ['circle', { cx: 12, cy: 12, r: 3, fill: 'currentColor' }]],
});
const FORA = 'M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5';
/** A bifurcação do Abrir sessão filha (quadros Web-Demanda e Cel-Demanda). */
const FILHA = [['circle', { cx: 6, cy: 6, r: 2.5 }], ['circle', { cx: 18, cy: 18, r: 2.5 }], ['path', { d: 'M6 8.5v3a4 4 0 0 0 4 4h5.5' }]];
const MAIS = [['circle', { cx: 5, cy: 12, r: 1.8, fill: 'currentColor' }], ['circle', { cx: 12, cy: 12, r: 1.8, fill: 'currentColor' }],
  ['circle', { cx: 19, cy: 12, r: 1.8, fill: 'currentColor' }]];

/** Um link para o GitHub, noutra aba. */
function linkDeFora(classe, url, ...filhos) {
  const link = el('a', classe);
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener';
  link.append(...filhos);
  return link;
}

/** Um alerta só, que a página põe a cada pintura e só muda o texto quando a mensagem muda (o leitor de tela não repete). */
function alertaFixo(classe) {
  const no = el('p', classe);
  no.setAttribute('role', 'alert');
  no.hidden = true;
  return {
    no,
    mostrar(texto) {
      if (no.textContent !== texto) no.textContent = texto;
      no.hidden = !texto;
      return no;
    },
  };
}

/**
 * @param {{ raiz: HTMLElement, api: object, agora: () => number, features: () => object, sessoes: () => object[],
 *   nomeDoVoltar: () => string, aoAbrir: (id: string) => void, aoVoltar: () => void, janelaDaFilha: HTMLDialogElement }} opcoes
 *   `sessoes`: as do snapshot; `nomeDoVoltar`: a visão de onde a página abriu ("Agora"), para onde o ‹ volta; `aoAbrir`:
 *   o Detalhe; `janelaDaFilha`: o <dialog> do Abrir sessão filha (#245)
 */
export function createDemandaView({ raiz, api, agora, features, sessoes, nomeDoVoltar, aoAbrir, aoVoltar, janelaDaFilha }) {
  const filhaJanela = createFilhaJanela({ dialog: janelaDaFilha, api });
  let id = null;
  let dados = null;
  let falha = null;
  let aviso = '';
  let pedido = 0;
  let ultimo = 0;
  let espera = null;
  let concluindo = false;
  /** O Mapa (#250): a resposta do GitHub, o motivo da falha e se está lendo. */
  let mapa = null;
  let falhaDoMapa = null;
  let lendoMapa = false;
  let pedidoDoMapa = 0;
  /** No estreito, o Mapa mostra só os livres até o "Ver os N Tickets". */
  let todos = false;
  /** O campo da Spec: aberto pelo Trocar a Spec (sem Spec, ele sempre está); o texto fica fora da assinatura. */
  let trocando = false;
  let textoDaSpec = '';
  let erroDaSpec = '';
  let ligandoSpec = false;
  let maisAberto = false;
  /** O que a última pintura mostrou: igual, a releitura não redesenha (o foco e o leitor de tela ficam onde estão). */
  let pintado = null;
  /** A branch (sessaoId) cujo Manter está indo, e a janela da confirmação do Apagar do GitHub (#247). */
  let mantendo = null;
  let confirmacao = null;
  /** Os cartões de Máquina abertos, pelo id do cartão: a mesma peça entre as repinturas guarda a Máquina e o motivo. */
  const cartoes = new Map();
  const alertaDoAviso = alertaFixo('projeto-alerta');
  const alertaDaSpec = alertaFixo('demanda-erro');
  alertaDaSpec.no.id = 'demanda-spec-erro';
  const alertaDoMapa = alertaFixo('demanda-erro');

  async function carregar() {
    espera = null;
    ultimo = Date.now();
    const vez = ++pedido;
    try {
      const resposta = await api.get(`/api/demandas/${encodeURIComponent(id)}`);
      if (vez !== pedido) return;
      dados = resposta;
      falha = null;
    } catch (error) {
      if (vez !== pedido) return;
      dados = null;
      falha = error;
    }
    pintar();
  }

  async function carregarMapa() {
    const vez = ++pedidoDoMapa;
    lendoMapa = true;
    falhaDoMapa = null;
    pintar();
    try {
      const resposta = await api.get(`/api/demandas/${encodeURIComponent(id)}/mapa`);
      if (vez !== pedidoDoMapa) return;
      mapa = resposta;
    } catch (error) {
      if (vez !== pedidoDoMapa) return;
      mapa = null;
      falhaDoMapa = error.message;
    }
    lendoMapa = false;
    pintar();
  }

  async function ligarSpec(evento) {
    evento.preventDefault();
    if (ligandoSpec) return;
    ligandoSpec = true;
    erroDaSpec = '';
    pintar();
    try {
      await api.post(`/api/demandas/${encodeURIComponent(id)}/spec`, { spec: textoDaSpec });
    } catch (error) {
      erroDaSpec = `Não liguei a Spec: ${error.message}.`;
      ligandoSpec = false;
      pintar();
      return;
    }
    trocando = false;
    textoDaSpec = '';
    todos = false;
    ligandoSpec = false;
    // carregar e carregarMapa guardam a própria falha: a Spec já está ligada.
    await Promise.all([carregar(), carregarMapa()]);
    raiz.querySelector('#demanda-mapa-titulo')?.focus();
  }

  function trocarSpec() {
    trocando = true;
    textoDaSpec = dados?.demanda.spec ?? '';
    erroDaSpec = '';
    pintar();
    raiz.querySelector('[data-foco="spec-campo"]')?.focus();
  }

  function abrirMais(aberto) {
    maisAberto = aberto;
    pintar();
    // O primeiro à vista: no largo, o Concluir do menu está escondido (ele fica no botão ao lado).
    if (aberto) [...raiz.querySelectorAll('.demanda-mais-menu button')].find((b) => b.checkVisibility())?.focus();
  }
  // O ⋯ fecha no clique fora dele.
  document.addEventListener('pointerdown', (e) => { if (maisAberto && !e.target.closest('.demanda-mais')) abrirMais(false); });

  /** No máximo um pedido a cada ESPERA_MS: cada snapshot pede, e eles chegam várias vezes por segundo. */
  function pedir() {
    if (espera) return;
    espera = setTimeout(carregar, Math.max(0, ESPERA_MS - (Date.now() - ultimo)));
  }

  async function concluir() {
    if (concluindo) return;
    concluindo = true;
    pintar();
    try {
      await api.post(rotaDaDemanda(id, 'concluir'));
      aviso = '';
    } catch (error) {
      aviso = `Não concluí a demanda: ${error.message}`;
    }
    concluindo = false;
    await carregar();
  }

  /** Respondida a pergunta, o foco vai à próxima branch ou, sem mais nenhuma, ao ‹ do alto. */
  function focarDepoisDaBranch() {
    (raiz.querySelector('[data-foco^="manter:"]') ?? raiz.querySelector('[data-foco="voltar"]'))?.focus();
  }

  async function manterBranch(sessaoId) {
    if (mantendo) return;
    mantendo = sessaoId;
    pintar();
    try {
      await api.post(`/api/demandas/${encodeURIComponent(id)}/branches/${encodeURIComponent(sessaoId)}/manter`);
      aviso = '';
    } catch (error) {
      aviso = `Não mantive a branch: ${error.message}`;
    }
    mantendo = null;
    await carregar();
    if (!raiz.contains(document.activeElement)) focarDepoisDaBranch();
  }

  function apagarBranch({ sessaoId, branch }) {
    if (!confirmacao) {
      confirmacao = el('dialog', 'carga-confirm');
      confirmacao.id = 'demanda-confirm';
      document.body.append(confirmacao);
    }
    // Cancelar ou Esc: a página pode ter repintado com a janela aberta, e o Apagar de antes já saiu dela.
    confirmacao.addEventListener('close', () => {
      if (raiz.contains(document.activeElement)) return;
      (raiz.querySelector(`[data-foco="apagar:${CSS.escape(sessaoId)}"]`) ?? raiz.querySelector('[data-foco="voltar"]'))?.focus();
    }, { once: true });
    confirmar(confirmacao, {
      ...confirmacaoDeApagar(branch),
      agir: async () => {
        await api.post(`/api/demandas/${encodeURIComponent(id)}/branches/${encodeURIComponent(sessaoId)}/apagar`);
        // Fecha antes do redesenho: depois, o dialog devolveria o foco ao Apagar, que já saiu da página.
        confirmacao.close();
        await carregar();
        focarDepoisDaBranch();
      },
    });
  }

  function botaoVoltar() {
    const voltar = el('button', 'demanda-voltar');
    voltar.type = 'button';
    // O ‹ é só desenho; o nome diz que volta e para onde, com o rótulo visível dentro (#202).
    const glifo = el('span', '', '‹');
    glifo.setAttribute('aria-hidden', 'true');
    voltar.append(glifo, nomeDoVoltar());
    voltar.setAttribute('aria-label', `Voltar: ${nomeDoVoltar()}`);
    voltar.dataset.foco = 'voltar';
    voltar.addEventListener('click', aoVoltar);
    return voltar;
  }

  function cabeca({ demanda, estado }) {
    const no = el('header', 'demanda-cabeca');
    const texto = el('div', 'demanda-cabeca-texto');
    const titulo = el('h1', 'demanda-titulo', demanda.titulo);
    titulo.id = 'demanda-titulo';
    const meta = el('div', 'demanda-meta');
    const pilula = pilulaDoEstado(estado);
    if (pilula) meta.append(el('span', `motor-pilula estado-${estado.estado}`, pilula));
    meta.append(el('span', '', linhaDaDemandaNaPagina(demanda, agora())));
    if (demanda.spec) {
      const spec = el('span', 'demanda-spec', 'Spec ');
      spec.append(linkDeFora('demanda-link demanda-codigo', demanda.specUrl, demanda.spec));
      meta.append(spec);
    }
    // "Terminou sem entrega" (#240): o Detalhe da sessão que acabou sem entregar.
    const detalhe = detalheDoEstado(estado);
    if (detalhe) {
      const link = el('a', 'demanda-link', 'Ver no Detalhe');
      link.href = detalhe;
      link.dataset.foco = 'detalhe';
      meta.append(link);
    }
    texto.append(botaoVoltar(), titulo, meta);
    no.append(texto);
    const podeConcluir = features().launch && !demanda.concluidaEm;
    const itens = [
      podeConcluir && botaoConcluir('demanda-mais-item demanda-so-estreito', 'mais-concluir'),
      features().launch && demanda.spec && itemDoMais('Trocar a Spec', 'mais-trocar', () => { maisAberto = false; trocarSpec(); }),
    ].filter(Boolean);
    const acoes = el('div', 'demanda-acoes');
    if (features().launch && podePedirFilha(dados)) acoes.append(botaoDaFilha());
    if (podeConcluir) acoes.append(botaoConcluir('projeto-botao demanda-so-largo', 'concluir'));
    if (itens.length) acoes.append(menuMais(itens));
    if (acoes.childElementCount) no.append(acoes);
    return no;
  }

  /** O clique abre o Detalhe pelo app (o voltar dele volta aqui); com Cmd ou Ctrl, o link abre noutra aba. */
  function abrirPeloApp(link, sessaoId) {
    link.addEventListener('click', (e) => {
      if (e.button || e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault();
      aoAbrir(sessaoId);
    });
  }

  /** Abrir sessão filha (#245): a janela com o cartão de Máquina; aberta a filha, a página relê e mostra a linha dela. */
  function botaoDaFilha() {
    const botao = el('button', 'projeto-botao demanda-filha');
    botao.type = 'button';
    botao.dataset.foco = 'filha';
    botao.setAttribute('aria-haspopup', 'dialog');
    botao.append(icone(FILHA, 15), 'Abrir sessão filha');
    botao.addEventListener('click', async () => {
      const { demanda } = dados;
      const filha = await filhaJanela.abrir({ demandaId: demanda.id, projeto: demanda.projeto, repositorios: demanda.repositorios ?? [] });
      if (filha) await carregar();
      // A página pode ter repintado com a janela aberta: o foco volta ao botão novo.
      raiz.querySelector('[data-foco="filha"]')?.focus();
    });
    return botao;
  }

  function botaoConcluir(classe, foco) {
    const botao = el('button', classe, 'Concluir demanda');
    botao.type = 'button';
    botao.dataset.foco = foco;
    // aria-disabled, não disabled: o foco fica no botão enquanto conclui.
    if (concluindo) botao.setAttribute('aria-disabled', 'true');
    botao.addEventListener('click', () => { maisAberto = false; concluir(); });
    return botao;
  }

  function itemDoMais(texto, foco, acao) {
    const item = el('button', 'demanda-mais-item', texto);
    item.type = 'button';
    item.dataset.foco = foco;
    item.addEventListener('click', acao);
    return item;
  }

  /** O ⋯ (Cel-Demanda): no estreito, o Concluir demanda e o Trocar a Spec; no largo, só o Trocar a Spec. */
  function menuMais(itens) {
    const caixa = el('div', 'demanda-mais');
    const botao = el('button', 'demanda-mais-botao');
    botao.type = 'button';
    botao.dataset.foco = 'mais';
    botao.setAttribute('aria-label', 'Mais ações');
    botao.setAttribute('aria-expanded', String(maisAberto));
    botao.setAttribute('aria-controls', 'demanda-mais-menu');
    botao.append(icone(MAIS));
    botao.addEventListener('click', () => abrirMais(!maisAberto));
    const menu = el('div', 'demanda-mais-menu');
    menu.id = 'demanda-mais-menu';
    menu.hidden = !maisAberto;
    menu.append(...itens);
    caixa.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || !maisAberto) return;
      abrirMais(false);
      raiz.querySelector('[data-foco="mais"]')?.focus();
    });
    caixa.append(botao, menu);
    return caixa;
  }

  /** Uma Sessão, a linha inteira um link ao Detalhe dela (no celular, um cartão). `motivo`: o da Sobra dela, se ficou. */
  function linhaDaSessao(s, motivo) {
    const viva = sessoes().find((x) => x.id === s.id) ?? { status: s.status, desligada: s.desligada };
    const aparencia = aparenciaDe(viva);
    const linha = el('a', `demanda-sessao${aparencia.situacao === 'esperando' ? ' espera' : ''}`);
    linha.href = enderecoDaSessao(s.id);
    linha.dataset.foco = `sessao:${s.id}`;
    abrirPeloApp(linha, s.id);
    pintarSituacao(linha, aparencia);
    const nome = el('span', 'demanda-sessao-nome');
    nome.append(el('span', 'demanda-sessao-titulo', s.nome), el('span', 'demanda-sessao-nota', papelDaSessao(s)));
    const quem = el('span', 'demanda-sessao-quem');
    quem.append(astroDe(aparencia), nome);
    const { branch, nota } = branchDaSessao(s, motivo);
    const ramo = el('span', 'demanda-sessao-ramo');
    if (branch) ramo.append(el('code', 'demanda-sessao-branch', branch));
    ramo.append(el('span', 'demanda-sessao-nota', nota));
    const situacao = el('span', 'demanda-sessao-situacao', viva.status === 'ended' ? 'Encerrada' : fraseDaLinha(viva, agora()));
    // O cabeçalho das colunas é só desenho: cada célula leva o seu nome ao leitor de tela.
    const coluna = (nomeDaColuna, no) => { no.prepend(el('span', 'demanda-so-leitor', `${nomeDaColuna}: `)); return no; };
    linha.append(quem, coluna('Máquina', el('span', 'demanda-sessao-maquina', maquinaDaSessao(s.maquina, nomeLocal()))), coluna('Branch', ramo), coluna('Situação', situacao));
    return linha;
  }

  /** Uma branch sem PR mergeado: o nome, quem a criou e por que não saiu, e os botões Manter e Apagar do GitHub. */
  function itemDaBranch(b) {
    const texto = el('span', 'demanda-branch-texto');
    texto.append(el('code', 'demanda-branch-nome', b.branch), el('span', 'demanda-branch-nota', linhaDaBranch(b, { nomeLocal: nomeLocal(), agora: agora() })));
    const item = el('li', 'demanda-branch');
    item.append(texto);
    if (!features().launch) return item;
    const manter = el('button', 'projeto-botao', 'Manter');
    manter.type = 'button';
    manter.dataset.foco = `manter:${b.sessaoId}`;
    manter.setAttribute('aria-label', `Manter: ${b.branch}`);
    if (mantendo === b.sessaoId) manter.setAttribute('aria-disabled', 'true');
    manter.addEventListener('click', () => manterBranch(b.sessaoId));
    const apagar = el('button', 'projeto-botao', 'Apagar do GitHub');
    apagar.type = 'button';
    apagar.dataset.foco = `apagar:${b.sessaoId}`;
    apagar.setAttribute('aria-label', `Apagar do GitHub: ${b.branch}`);
    apagar.addEventListener('click', () => apagarBranch(b));
    const botoes = el('span', 'demanda-branch-botoes');
    botoes.append(manter, apagar);
    item.append(botoes);
    return item;
  }

  /** O cartão das branches no GitHub sem PR mergeado que a conclusão deixou (#247): um item do Espera você. */
  function cartaoDasBranches(d) {
    const cartao = el('section', 'demanda-branches');
    const cabecaDoCartao = el('h3', 'demanda-branches-titulo', cabecaDasBranches(d.branches.length));
    cabecaDoCartao.id = 'demanda-branches-titulo';
    cartao.setAttribute('aria-labelledby', cabecaDoCartao.id);
    const topo = el('div', 'demanda-branches-topo');
    topo.append(el('span', 'demanda-branches-quando', desdeAConclusao(d.demanda.concluidaEm, agora())), cabecaDoCartao);
    const lista = el('ul', 'demanda-branches-lista');
    lista.append(...d.branches.map(itemDaBranch));
    cartao.append(topo,
      el('p', 'demanda-branches-texto', 'As branches com PR mergeado já saíram do GitHub. Estas podem ter trabalho que ainda vale: decida uma por uma.'),
      lista,
      el('p', 'demanda-branches-nota', 'Apagar pede confirmação e não tem volta pelo painel. Manter tira a pergunta e deixa a branch no GitHub.'));
    return cartao;
  }

  /** A peça do cartão de cada principal que espera você; a de um cartão que saiu vai embora. */
  function cartoesDe(d) {
    const ids = new Set(d.espera.map((e) => e.cartao.id));
    for (const cartaoId of cartoes.keys()) if (!ids.has(cartaoId)) cartoes.delete(cartaoId);
    return d.espera.map(({ sessaoId, cartao }) => {
      if (!cartoes.has(cartao.id)) {
        const peca = criarCartaoDaFilha({ api, sessaoId, cartao, projeto: d.demanda.projeto, agora, aoResponder: carregar });
        peca.no.append(peca.botoes);
        cartoes.set(cartao.id, peca);
      }
      const peca = cartoes.get(cartao.id);
      peca.atualizar();
      return peca.no;
    });
  }

  /** A pergunta de uma filha que espera você: leva ao Detalhe dela, onde se responde. */
  function perguntaDaFilha(s, viva) {
    const linha = el('a', 'demanda-pergunta');
    linha.href = enderecoDaSessao(s.id);
    linha.dataset.foco = `pergunta:${s.id}`;
    abrirPeloApp(linha, s.id);
    const aparencia = aparenciaDe(viva);
    pintarSituacao(linha, aparencia);
    const texto = el('span', 'demanda-pergunta-texto');
    texto.append(el('span', 'demanda-pergunta-cabeca', cabecaDaPerguntaDaFilha(s, nomeLocal())), el('span', 'demanda-pergunta-frase', fraseDaLinha(viva, agora())));
    linha.append(astroDe(aparencia), texto, el('span', 'demanda-pergunta-botao', 'Responder'));
    return linha;
  }

  /** Espera você: os cartões de Máquina, as perguntas das filhas e o cartão das branches; N conta cada um. */
  function blocoDaEspera(d) {
    const perguntas = d.sessoes.flatMap((s) => {
      const viva = s.papel === 'filha' && sessoes().find((x) => x.id === s.id);
      return viva && aparenciaDe(viva).situacao === 'esperando' ? [perguntaDaFilha(s, viva)] : [];
    });
    const itens = [...cartoesDe(d), ...perguntas, ...(d.branches?.length ? [cartaoDasBranches(d)] : [])];
    if (!itens.length) return null;
    const bloco = el('section', 'demanda-bloco');
    const titulo = el('h2', 'demanda-secao demanda-espera', `Espera você, ${itens.length}`);
    titulo.id = 'demanda-espera';
    bloco.setAttribute('aria-labelledby', titulo.id);
    bloco.append(titulo, ...itens);
    return bloco;
  }

  function blocoDasSessoes(lista, sobras) {
    const bloco = el('section', 'demanda-bloco');
    const titulo = el('h2', 'demanda-secao', `Sessões, ${lista.length}`);
    titulo.id = 'demanda-sessoes';
    bloco.setAttribute('aria-labelledby', titulo.id);
    const cab = el('div', 'demanda-sessoes-cab');
    cab.setAttribute('aria-hidden', 'true');
    cab.append(...['Sessão', 'Máquina', 'Branch', 'Situação'].map((t) => el('span', '', t)));
    bloco.append(titulo, cab, ...lista.map((s) => linhaDaSessao(s, sobras.find((x) => x.sessaoId === s.id)?.motivo)));
    return bloco;
  }

  /** As Sobras (#246): neutras, no tracejado, sem botão; só aparecem quando há alguma. */
  function blocoDasSobras(sobras) {
    const bloco = el('section', 'demanda-bloco demanda-sobras');
    const titulo = el('h2', 'demanda-secao', `Sobras, ${sobras.length}`);
    titulo.id = 'demanda-sobras';
    bloco.setAttribute('aria-labelledby', titulo.id);
    const lista = el('ul', 'demanda-sobras-lista');
    lista.append(...sobras.map((sobra) => {
      const { maquina, caminho, motivo, passo } = textoDaSobra(sobra, { nomeLocal: nomeLocal(), agora: agora() });
      const onde = el('span', 'demanda-sobra-onde');
      onde.append(el('span', 'demanda-sobra-maquina', maquina), el('code', 'demanda-sobra-caminho', caminho));
      const item = el('li', 'demanda-sobra');
      item.append(onde, el('span', 'demanda-sobra-motivo', motivo), el('span', 'demanda-sobra-passo', passo));
      return item;
    }));
    bloco.append(titulo, lista, el('p', 'demanda-sobra-passo', 'O painel só limpa o que ele criou e nunca apaga trabalho que não subiu ao GitHub.'));
    return bloco;
  }

  function pintarPagina(d) {
    const principal = el('section', 'demanda-principal');
    principal.setAttribute('aria-labelledby', 'demanda-titulo');
    const alerta = alertaDoAviso.mostrar(aviso);
    const blocos = el('div', 'demanda-blocos');
    const espera = blocoDaEspera(d);
    if (espera) blocos.append(espera);
    blocos.append(blocoDasSessoes(d.sessoes, d.sobras ?? []));
    if (d.sobras?.length) blocos.append(blocoDasSobras(d.sobras));
    principal.append(cabeca(d), alerta, blocos);
    const corpo = el('div', 'demanda-corpo');
    corpo.append(principal);
    const lado = blocoDoMapa(d.demanda);
    if (lado) corpo.append(lado);
    raiz.replaceChildren(corpo);
  }

  /** O Mapa da demanda, na lateral (no estreito, depois do resto): a Spec, a contagem e os Tickets em ordem. */
  function blocoDoMapa(demanda) {
    const pedeSpec = !demanda.spec || trocando;
    if (pedeSpec && !(features().launch && !demanda.concluidaEm)) return null;
    const bloco = el('aside', 'demanda-mapa');
    const titulo = el('h2', 'demanda-mapa-rotulo', 'Mapa da demanda');
    titulo.id = 'demanda-mapa-titulo';
    titulo.tabIndex = -1;
    bloco.setAttribute('aria-labelledby', titulo.id);
    bloco.append(titulo);
    if (pedeSpec) bloco.append(formularioDaSpec(demanda));
    else if (falhaDoMapa) bloco.append(...falhaAoLerMapa());
    else if (!mapa || lendoMapa) bloco.append(el('p', 'demanda-nota', 'Lendo os Tickets no GitHub…'));
    else bloco.append(...conteudoDoMapa());
    return bloco;
  }

  function formularioDaSpec(demanda) {
    const form = el('form', 'demanda-spec-form');
    form.noValidate = true;
    form.addEventListener('submit', ligarSpec);
    const rotulo = el('label', 'demanda-spec-campo');
    const campo = el('input', 'launch-input demanda-codigo');
    campo.type = 'text';
    campo.id = 'demanda-spec-texto';
    campo.placeholder = 'dono/repo#N';
    campo.autocomplete = 'off';
    campo.spellcheck = false;
    campo.value = textoDaSpec;
    campo.dataset.foco = 'spec-campo';
    campo.setAttribute('aria-describedby', 'demanda-spec-ajuda demanda-spec-erro');
    campo.addEventListener('input', () => { textoDaSpec = campo.value; });
    rotulo.append(el('span', '', 'Spec da demanda'), campo);
    const ajuda = el('p', 'demanda-nota', 'A issue com os Tickets como sub-issues. Com ela, o Mapa mostra o que está feito, livre ou bloqueado.');
    ajuda.id = 'demanda-spec-ajuda';
    const erro = alertaDaSpec.mostrar(erroDaSpec);
    const botoes = el('div', 'demanda-spec-botoes');
    const ligar = el('button', 'projeto-botao', 'Ligar a Spec');
    ligar.type = 'submit';
    ligar.dataset.foco = 'spec-ligar';
    if (ligandoSpec) ligar.setAttribute('aria-disabled', 'true');
    botoes.append(ligar);
    if (demanda.spec) {
      const manter = el('button', 'projeto-botao demanda-leve', 'Cancelar');
      manter.type = 'button';
      manter.dataset.foco = 'spec-cancelar';
      manter.addEventListener('click', () => {
        trocando = false;
        erroDaSpec = '';
        pintar();
        raiz.querySelector('[data-foco="mais"]')?.focus();
      });
      botoes.append(manter);
    }
    form.append(rotulo, ajuda, erro, botoes);
    return form;
  }

  /** A falha ao ler o GitHub fica no bloco, com o motivo e Tentar de novo (como a falha do Detalhe). */
  function falhaAoLerMapa() {
    const aviso = alertaDoMapa.mostrar(`⚠ Não li os Tickets no GitHub: ${falhaDoMapa}.`);
    const tentar = el('button', 'projeto-botao', 'Tentar de novo');
    tentar.type = 'button';
    tentar.dataset.foco = 'mapa-tentar';
    // O botão sai da página enquanto lê: no fim, o foco volta a ele (falhou de novo) ou ao título do Mapa.
    tentar.addEventListener('click', async () => {
      await carregarMapa();
      (raiz.querySelector('[data-foco="mapa-tentar"]') ?? raiz.querySelector('#demanda-mapa-titulo'))?.focus();
    });
    return [aviso, tentar];
  }

  function conteudoDoMapa() {
    const { spec, tickets, lidoEm } = mapa;
    const cabeca = el('div', 'demanda-mapa-cabeca');
    const num = el('span', 'demanda-ticket-num', `#${spec.numero}`);
    const nome = el('span', '');
    nome.append(num, ` ${spec.titulo}`);
    const fora = el('span', 'demanda-mapa-fora');
    fora.append(icone(FORA, 13));
    cabeca.append(linkDeFora('demanda-mapa-spec', spec.url, nome, fora), el('span', 'demanda-mapa-conta', contagemDoMapa(tickets)),
      el('span', 'demanda-nota', lidoDoGitHub(lidoEm, agora())));
    if (!tickets.length) return [cabeca, el('p', 'demanda-nota', 'A Spec não tem Tickets: crie as sub-issues dela no GitHub.')];
    const lista = el('ol', `demanda-tickets${todos ? ' todos' : ''}`);
    lista.append(...tickets.map(itemDoTicket));
    const partes = [cabeca, lista];
    if (!todos && tickets.some((t) => t.estado !== 'livre')) {
      const ver = el('button', 'projeto-botao demanda-leve demanda-ver-todos', textoDoVerTodos(tickets.length));
      ver.type = 'button';
      ver.dataset.foco = 'mapa-todos';
      ver.addEventListener('click', () => {
        todos = true;
        pintar();
        raiz.querySelector('.demanda-ticket a')?.focus();
      });
      partes.push(ver);
    }
    partes.push(el('p', 'demanda-nota', 'A ordem e o estado vêm do GitHub; fechar um Ticket lá libera os que esperavam por ele.'));
    return partes;
  }

  function itemDoTicket(ticket) {
    const filha = filhaDoTicket(ticket, dados.sessoes);
    const viva = filha && filha.status !== 'ended';
    const item = el('li', `demanda-ticket ${ticket.estado}`);
    const ic = el('span', 'demanda-ticket-ic');
    ic.append(icone(ICONES_DO_TICKET[ticket.estado === 'livre' && viva ? 'comFilha' : ticket.estado], 16));
    const titulo = linkDeFora('demanda-ticket-titulo', ticket.url, el('span', 'demanda-ticket-num', ticket.rotulo), ticket.titulo);
    const { texto, pr } = linhaDoTicket(ticket);
    const sub = el('span', 'demanda-ticket-sub');
    // O feito fica "feito" (a filha dele já entregou); o bloqueado com filha diz também por quem; o livre diz "livre".
    if (filha && ticket.estado === 'livre') sub.append(el('span', '', 'livre'));
    if (filha && ticket.estado !== 'feito') sub.append(linhaDaFilha(filha));
    if (!filha || ticket.estado !== 'livre') sub.append(el('span', '', texto));
    if (pr) sub.append(linkDeFora('demanda-link', pr.url, pr.texto));
    if (podeAbrirFilha(ticket, filha) && features().launch && podePedirFilha(dados)) {
      sub.classList.add('com-botao');
      sub.append(botaoAbrirFilha(ticket));
    }
    item.append(ic, titulo, sub);
    return item;
  }

  /** A filha do Ticket: um link ao Detalhe dela, com o Clawd e a cor da Situação (a única cor do Mapa). */
  function linhaDaFilha(filha) {
    const aparencia = aparenciaDe(sessoes().find((x) => x.id === filha.id) ?? { status: filha.status });
    const link = el('a', 'demanda-ticket-filha');
    link.href = enderecoDaSessao(filha.id);
    link.dataset.foco = `filha:${filha.id}`;
    abrirPeloApp(link, filha.id);
    pintarSituacao(link, aparencia);
    link.append(astroDe(aparencia), linhaDaFilhaDoTicket(filha, aparencia.nome, nomeLocal()));
    return link;
  }

  /** A filha do Ticket livre (#251): a janela do Abrir sessão filha com o Ticket; aberta, a página e o Mapa releem. */
  function botaoAbrirFilha(ticket) {
    const botao = el('button', 'demanda-abrir-filha');
    botao.type = 'button';
    botao.dataset.foco = `abrir-filha:${ticket.ref}`;
    botao.setAttribute('aria-haspopup', 'dialog');
    // O rótulo curto do quadro, com o Ticket no nome acessível (o rótulo visível vem primeiro).
    botao.setAttribute('aria-label', `Abrir filha: Ticket ${ticket.rotulo}`);
    botao.append(icone(FILHA, 14), 'Abrir filha');
    botao.addEventListener('click', async () => {
      const { demanda } = dados;
      const filha = await filhaJanela.abrir({ demandaId: demanda.id, projeto: demanda.projeto, repositorios: demanda.repositorios ?? [], ticket });
      // A filha nasce nas Sessões; o Mapa relê o GitHub (o responsável e o PR).
      if (filha) await Promise.all([carregar(), carregarMapa()]);
      raiz.querySelector(`[data-foco="${CSS.escape(botao.dataset.foco)}"], [data-foco="filha:${filha}"]`)?.focus();
    });
    return botao;
  }

  function pintarFalha() {
    const texto = falha.status === 404 ? 'Esta demanda não existe mais.' : `Não consegui ler a demanda (${falha.message}).`;
    const caixa = el('div', 'projetos-vazio');
    caixa.append(el('p', '', texto), botaoVoltar());
    raiz.replaceChildren(caixa);
  }

  /** Tudo o que a página mostra: a Demanda, o aviso, o tempo no cabeçalho e a Situação de cada Sessão no snapshot. */
  function assinatura() {
    const vivas = sessoes().filter((x) => dados?.sessoes.some((s) => s.id === x.id)).map((x) => [x.id, aparenciaDe(x).situacao, fraseDaLinha(x, agora())]);
    const tempo = dados && linhaDaDemandaNaPagina(dados.demanda, agora());
    // O "há 2 h" da Sobra pendente anda sozinho.
    const sobras = (dados?.sobras ?? []).map((s) => textoDaSobra(s, { nomeLocal: nomeLocal(), agora: agora() }).motivo);
    const doMapa = [mapa, mapa && lidoDoGitHub(mapa.lidoEm, agora()), falhaDoMapa, lendoMapa, todos, trocando, erroDaSpec, ligandoSpec, maisAberto];
    // O "esperando há 5 min" das branches anda sozinho.
    const branches = dados?.branches?.length ? [desdeAConclusao(dados.demanda.concluidaEm, agora()), mantendo] : null;
    return JSON.stringify([falha?.status, falha?.message, dados, aviso, concluindo, features().launch, nomeDoVoltar(), tempo, vivas, doMapa, sobras, branches]);
  }

  /** Pinta de novo só o que mudou, e devolve o foco ao mesmo controle pelo data-foco. */
  function pintar() {
    // O "esperando há" de cada cartão anda sem repintar a página.
    for (const peca of cartoes.values()) peca.atualizar();
    const agoraMostra = assinatura();
    if (agoraMostra === pintado) return;
    pintado = agoraMostra;
    const foco = raiz.contains(document.activeElement) ? document.activeElement.closest('[data-foco]')?.dataset.foco : null;
    pintarTudo();
    const alvo = foco && raiz.querySelector(`[data-foco="${CSS.escape(foco)}"]`);
    if (!alvo) return;
    alvo.focus({ preventScroll: true });
    // O campo da Spec redesenhado volta com o cursor no fim do que já estava escrito.
    if (alvo.tagName === 'INPUT') alvo.setSelectionRange(alvo.value.length, alvo.value.length);
  }

  function pintarTudo() {
    if (falha) return pintarFalha();
    if (!dados) return raiz.replaceChildren(el('p', 'projetos-vazio', 'Carregando…'));
    return pintarPagina(dados);
  }

  return {
    /** Cada render (snapshot novo): abre a Demanda pedida ou, a mesma, pede os dados de novo sem pressa. */
    desenhar(novo) {
      if (novo !== id) {
        id = novo;
        dados = null;
        falha = null;
        aviso = '';
        mapa = null;
        falhaDoMapa = null;
        todos = false;
        trocando = false;
        textoDaSpec = '';
        erroDaSpec = '';
        ligandoSpec = false;
        maisAberto = false;
        mantendo = null;
        pintado = null;
        pintar();
        carregar();
        carregarMapa();
        return;
      }
      if (dados) pintar();
      pedir();
    },
  };
}
