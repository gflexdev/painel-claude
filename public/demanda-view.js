// A página da Demanda (#242; quadros Web-Demanda e Cel-Demanda, docs/interface.md "Demanda"), em #/demanda/<id>: o
// cabeçalho (título, a pílula do estado, o projeto com o Cliente) e as Sessões. Camada de DOM sobre demanda.js. Lê
// GET /api/demandas/<id> ao abrir e de novo a cada snapshot, no máximo um pedido a cada 2 s; a Situação de cada Sessão
// vem do snapshot (ao vivo) e, da que saiu dele, da resposta. Os blocos que faltam entram em `pintarPagina`, na ordem
// do quadro: Espera você (o cartão de Máquina, #243) antes das Sessões, as Sobras (#246) depois, e o Mapa da demanda
// (#250) na lateral `demanda-lado`.
import { aparenciaDe } from './aparencia.js';
import { astroDe } from './clawd-estrelas.js';
import { branchDaSessao, linhaDaDemandaNaPagina, maquinaDaSessao, papelDaSessao, textoDaSobra } from './demanda.js';
import { el, pintarSituacao } from './format.js';
import { fraseDaLinha } from './linha-sessao.js';
import { pilulaDoEstado, rotaDaDemanda } from './modos.js';
import { nomeLocal } from './nome-local.js';
import { detalheDoEstado } from './projetos.js';
import { enderecoDaSessao } from './sessao-rota.js';

const ESPERA_MS = 2000;

/**
 * @param {{ raiz: HTMLElement, api: object, agora: () => number, features: () => object, sessoes: () => object[],
 *   nomeDoVoltar: () => string, aoAbrir: (id: string) => void, aoVoltar: () => void }} opcoes `sessoes`: as do
 *   snapshot; `nomeDoVoltar`: a visão de onde a página abriu ("Agora"), para onde o ‹ volta; `aoAbrir`: o Detalhe
 */
export function createDemandaView({ raiz, api, agora, features, sessoes, nomeDoVoltar, aoAbrir, aoVoltar }) {
  let id = null;
  let dados = null;
  let falha = null;
  let aviso = '';
  let pedido = 0;
  let ultimo = 0;
  let espera = null;
  let concluindo = false;
  /** O que a última pintura mostrou: igual, a releitura não redesenha (o foco e o leitor de tela ficam onde estão). */
  let pintado = null;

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

  function botaoVoltar() {
    const voltar = el('button', 'demanda-voltar', `‹ ${nomeDoVoltar()}`);
    voltar.type = 'button';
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
    if (features().launch && !demanda.concluidaEm) {
      const acoes = el('div', 'demanda-acoes');
      const botao = el('button', 'projeto-botao', 'Concluir demanda');
      botao.type = 'button';
      botao.dataset.foco = 'concluir';
      // aria-disabled, não disabled: o foco fica no botão enquanto conclui.
      if (concluindo) botao.setAttribute('aria-disabled', 'true');
      botao.addEventListener('click', concluir);
      acoes.append(botao);
      no.append(acoes);
    }
    return no;
  }

  /** Uma Sessão, a linha inteira um link ao Detalhe dela (no celular, um cartão). `motivo`: o da Sobra dela, se ficou. */
  function linhaDaSessao(s, motivo) {
    const viva = sessoes().find((x) => x.id === s.id) ?? { status: s.status, desligada: s.desligada };
    const aparencia = aparenciaDe(viva);
    const linha = el('a', `demanda-sessao${aparencia.situacao === 'esperando' ? ' espera' : ''}`);
    linha.href = enderecoDaSessao(s.id);
    linha.dataset.foco = `sessao:${s.id}`;
    // O clique abre o Detalhe pelo app (o voltar dele volta aqui); com Cmd ou Ctrl, o link abre noutra aba.
    linha.addEventListener('click', (e) => {
      if (e.button || e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault();
      aoAbrir(s.id);
    });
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
    linha.append(quem, el('span', 'demanda-sessao-maquina', maquinaDaSessao(s.maquina, nomeLocal())), ramo, situacao);
    return linha;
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
    const alerta = el('p', 'projeto-alerta', aviso);
    alerta.setAttribute('role', 'alert');
    alerta.hidden = !aviso;
    const blocos = el('div', 'demanda-blocos');
    blocos.append(blocoDasSessoes(d.sessoes, d.sobras ?? []));
    if (d.sobras?.length) blocos.append(blocoDasSobras(d.sobras));
    principal.append(cabeca(d), alerta, blocos);
    const corpo = el('div', 'demanda-corpo');
    corpo.append(principal);
    raiz.replaceChildren(corpo);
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
    return JSON.stringify([falha?.status, falha?.message, dados, aviso, concluindo, features().launch, nomeDoVoltar(), tempo, vivas, sobras]);
  }

  /** Pinta de novo só o que mudou, e devolve o foco ao mesmo controle pelo data-foco. */
  function pintar() {
    const agoraMostra = assinatura();
    if (agoraMostra === pintado) return;
    pintado = agoraMostra;
    const foco = raiz.contains(document.activeElement) ? document.activeElement.closest('[data-foco]')?.dataset.foco : null;
    pintarTudo();
    if (foco) raiz.querySelector(`[data-foco="${CSS.escape(foco)}"]`)?.focus({ preventScroll: true });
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
        pintado = null;
        pintar();
        carregar();
        return;
      }
      if (dados) pintar();
      pedir();
    },
  };
}
