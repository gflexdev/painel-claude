// A conversa da Sessão no Detalhe (spec-detalhe, decisões 3 e 10): a do motor (src/motor.js) e a de fora, lida do
// transcript (src/conversa-de-fora.js). Pedidos seus, respostas do Claude em markdown, Passos seguidos recolhidos numa
// linha e os avisos do painel; as mensagens mandadas pelo painel com "na fila", "entregue" ou "não entregue". Abre no
// fim, acompanha o que chega se você está no fim (senão, "↓ N novas"); item novo entra sozinho, sem redesenhar a
// lista, e os Passos abertos continuam abertos. Sessão de fora sem transcript fica com o resumo. Todo texto vai por
// textContent (o markdown também).
import { linhaDaFilhaNaConversa } from './cartao-maquina.js';
import { enderecoDaDemanda } from './demanda.js';
import { el, marcaNova } from './format.js';
import { enderecoDaSessao } from './sessao-rota.js';
import { passoDaFerramenta } from './detalhe-topo.js';
import { renderMarkdown } from './markdown.js';
import {
  chavesDasLinhas, horaDoItem, linhaDoModo, linhasDaConversa, mensagensDoPainel, resumoDosPassos, textoDaMedicao,
} from './conversa.js';
import { MENSAGENS_DESLIGADAS, PALAVRA_DO_ESTADO, metaDaMensagem, naoChegou } from './detail-chat.js';

const $ = (id) => document.getElementById(id);
/** Perto do fim (px): a conversa acompanha o que chega; mais acima, você está lendo e ela não pula. */
/** Quanto tempo depois de um gesto (roda, toque, tecla) a rolagem ainda é sua. */
const GESTO_MS = 800;
const PERTO_DO_FIM = 80;
const hora = (at) => new Date(at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

/** Linhas de código num bloco que rola de lado; no diff, a linha de − e a de + ganham a cor de reforço. */
function blocoDeCodigo(linhas, classe = '') {
  const bloco = el('pre', `passo-bloco ${classe}`.trim());
  bloco.append(...linhas.map((linha) => {
    const sinal = { '-': 'diff-menos', '+': 'diff-mais' }[classe === 'passo-diff' ? linha[0] : ''];
    return el('span', sinal ? `passo-linha ${sinal}` : 'passo-linha', `${linha}\n`);
  }));
  return bloco;
}

const nota = (texto) => el('p', 'passo-nota', texto);
const nLinhas = (n) => (n === 1 ? '1 linha' : `${n} linhas`);

/** O resultado de um Passo (src/motor-eventos.js#resultadoDoPasso), já cortado e mascarado no servidor. */
function blocoDoResultado(resultado) {
  const corpo = el('div', 'passo-corpo');
  const mais = resultado.mais ? [nota(`e mais ${nLinhas(resultado.mais)}`)] : [];
  if (resultado.tipo === 'diff') corpo.append(blocoDeCodigo(resultado.linhas, 'passo-diff'), ...mais);
  else if (resultado.tipo === 'arquivo') corpo.append(nota(resultado.titulo), blocoDeCodigo(resultado.linhas), ...mais);
  else if (resultado.tipo === 'texto') corpo.append(blocoDeCodigo(resultado.linhas), ...mais);
  else if (resultado.tipo === 'saida') {
    const antes = resultado.antes ? [nota(`${nLinhas(resultado.antes)} antes`)] : [];
    corpo.append(blocoDeCodigo([`$ ${resultado.comando}`], 'passo-comando'), ...antes, blocoDeCodigo(resultado.linhas));
  } else if (resultado.tipo === 'erro') {
    const comando = resultado.comando ? [blocoDeCodigo([`$ ${resultado.comando}`], 'passo-comando')] : [];
    corpo.append(...comando, blocoDeCodigo(resultado.texto.split('\n'), 'passo-erro-texto'));
  }
  else corpo.append(nota(resultado.texto));
  return corpo;
}

/**
 * Um passo ("Read: a.js") como no quadro: ícone, verbo e o alvo em letra de código. Também o resumo do detalhe usa.
 * Com `passo.resultado` (Sessão do motor), o passo abre o resultado; o com erro leva ⚠ e já vem aberto.
 */
export function itemDoPasso(passo) {
  const texto = typeof passo === 'string' ? passo : passo.ferramenta;
  const resultado = typeof passo === 'string' ? null : passo.resultado;
  const { icone, verbo, alvo } = passoDaFerramenta(texto);
  const erro = resultado?.tipo === 'erro';
  const cabeca = [el('span', 'passo-icone', erro ? '⚠' : icone), el('span', 'passo-verbo', verbo), el('span', 'passo-alvo', alvo)];
  const item = el('li', erro ? 'passo passo-com-erro' : 'passo');
  item.title = texto;
  if (!resultado) {
    item.append(...cabeca);
    return item;
  }
  const detalhes = el('details', 'passo-resultado');
  if (passo.id) detalhes.dataset.id = passo.id;
  detalhes.open = erro;
  const resumo = el('summary', 'passo-resumo');
  resumo.append(...cabeca);
  detalhes.append(resumo, blocoDoResultado(resultado));
  item.append(detalhes);
  return item;
}

function itemDaLinha(linha, doPainel) {
  const item = el('li', `motor-item motor-${linha.tipo}`);
  if (linha.tipo === 'passos') {
    const detalhes = el('details', 'motor-passos');
    const lista = el('ul', 'tools');
    lista.append(...linha.passos.map(itemDoPasso));
    detalhes.append(el('summary', '', resumoDosPassos(linha.passos.map((passo) => passo.ferramenta))), lista);
    item.append(detalhes);
    return item;
  }
  // O Passo com erro, fora do grupo recolhido e já aberto.
  if (linha.tipo === 'passo-erro') {
    const lista = el('ul', 'tools');
    lista.append(itemDoPasso(linha.passo));
    item.append(lista);
    return item;
  }
  // A instrução do modo que o painel mandou junto do pedido: recolhida, com o título à vista.
  if (linha.tipo === 'instrucao') {
    const detalhes = el('details', 'motor-instrucao');
    detalhes.append(el('summary', '', linha.titulo), el('p', 'motor-instrucao-texto', linha.texto));
    item.append(detalhes);
    return item;
  }
  if (linha.tipo === 'claude') {
    const resposta = el('div', 'answer md');
    resposta.replaceChildren(renderMarkdown(linha.texto));
    item.append(resposta);
  } else if (linha.tipo === 'voce') {
    const pedido = el('p', 'prompt', linha.texto);
    // Na conversa o pedido vai inteiro (o resumo corta em 4 linhas).
    pedido.dataset.open = '';
    item.append(pedido);
  } else if (linha.tipo === 'filha') {
    // A resposta ao cartão de Máquina (#243): a filha aberta leva ao Detalhe dela; a recusa fica tracejada, com o motivo.
    const partes = linhaDaFilhaNaConversa(linha).map(({ texto, forte }) => (forte ? el('b', '', texto) : document.createTextNode(texto)));
    const linhaDaFilha = el(linha.recusa ? 'p' : 'a', `motor-filha-linha${linha.recusa ? ' recusa' : ''}`);
    if (!linha.recusa) linhaDaFilha.href = enderecoDaSessao(linha.filhaId);
    linhaDaFilha.append(...partes);
    item.append(linhaDaFilha);
  } else if (linha.tipo === 'trava' || linha.tipo === 'nota') {
    // A recusa da trava e as notas do painel (entregou, propôs): uma linha discreta na conversa.
    item.append(el('p', `motor-${linha.tipo}-texto`, linha.texto));
  } else {
    item.append(el('p', 'motor-aviso', linha.texto));
  }
  const quando = doPainel ? metaDaMensagem(hora(doPainel.at), PALAVRA_DO_ESTADO[doPainel.status] ?? doPainel.status) : horaDoItem(linha);
  if (quando) item.append(el('span', 'chat-meta', quando));
  return item;
}

/** A mensagem mandada pelo painel que a conversa ainda não tem: no fim, com o estado; a não entregue diz o que fazer. */
function itemDaMensagem(mensagem, nome, encerrada = false) {
  const item = el('li', 'motor-item motor-voce');
  item.dataset.state = mensagem.status;
  const pedido = el('p', 'prompt', mensagem.text);
  pedido.dataset.open = '';
  item.append(pedido, el('span', 'chat-meta', metaDaMensagem(hora(mensagem.at), PALAVRA_DO_ESTADO[mensagem.status] ?? mensagem.status)));
  // Não chegou porque a Sessão fechou (src/server.js, src/actions.js) ou porque o Ajuste foi desligado (src/chat.js#releaseAll).
  if (mensagem.status === 'dropped') item.append(el('p', 'chat-erro', `⚠ ${encerrada ? naoChegou(nome) : MENSAGENS_DESLIGADAS}`));
  return item;
}

/** O nó redesenhado herda o que você abriu no de antes: o grupo de Passos e cada resultado, pelo id do Passo. */
function herdarAbertos(antes, depois) {
  const grupo = antes.querySelector('.motor-passos');
  if (grupo?.open) depois.querySelector('.motor-passos')?.setAttribute('open', '');
  const abertos = new Map([...antes.querySelectorAll('.passo-resultado[data-id]')].map((d) => [d.dataset.id, d.open]));
  const comFoco = antes.contains(document.activeElement) ? document.activeElement.closest('.passo-resultado[data-id]')?.dataset.id : null;
  depois.querySelectorAll('.passo-resultado[data-id]').forEach((detalhes) => {
    if (abertos.has(detalhes.dataset.id)) detalhes.open = abertos.get(detalhes.dataset.id);
    // O foco fica no mesmo Passo (docs/interface.md, Visão que relê sozinha).
    if (detalhes.dataset.id === comFoco) queueMicrotask(() => detalhes.querySelector('summary').focus({ preventScroll: true }));
  });
}

/** Deixa `pai` com exatamente estes filhos, nesta ordem, mexendo só no que está fora do lugar. */
function colocar(pai, nos) {
  nos.forEach((no, i) => {
    if (pai.children[i] !== no) pai.insertBefore(no, pai.children[i] ?? null);
  });
  while (pai.children.length > nos.length) pai.lastElementChild.remove();
}

/**
 * @param {{ rolavel: () => HTMLElement, aoNovas: (n: number) => void, aoMaisAntigas: () => void }} opcoes
 *   rolavel: quem rola a conversa (a coluna do centro no largo, a lista na folha); aoNovas: chegaram N linhas com
 *   você lendo mais acima; aoMaisAntigas: o "Mostrar anteriores" pediu mais uma página (o Detalhe relê).
 */
export function createConversa({ rolavel, aoNovas = () => {}, aoMaisAntigas = () => {} }) {
  const secao = $('motor-conversa');
  const lista = $('motor-lista');
  const enviadas = $('sessao-enviadas');
  const demanda = $('motor-demanda');
  const resumo = $('detail-resumo');
  const anteriores = $('sessao-anteriores');
  const cortada = $('sessao-cortada');
  /** chave da linha → { no, assinatura }. */
  let nos = new Map();
  /** Nada desenhado ainda: a primeira leitura abre no fim e não conta "novas". */
  let primeira = true;
  /** Páginas pedidas (o "Mostrar anteriores" soma uma; src/motor-eventos.js#paginaDaConversa). */
  let paginas = 1;
  /** Ao trazer as anteriores, a posição de leitura fica onde estava (a distância até o fim). */
  let manterDoFim = null;
  /** Mandadas por aqui e ainda não relidas (a Sessão do motor não tem o histórico do painel). */
  let locais = [];

  const noFim = () => {
    const r = rolavel();
    return r.scrollHeight - r.scrollTop - r.clientHeight < PERTO_DO_FIM;
  };
  const rolarAoFim = () => {
    const r = rolavel();
    r.scrollTop = r.scrollHeight;
  };

  /**
   * Colado no fim: quem está no fim continua nele quando o tamanho muda (a visão que ganha altura ao abrir, o pedido que
   * chega, a letra que carrega). Rolou para cima: fica onde está.
   */
  let colado = true;
  // Só um gesto seu descola: a rolagem que o navegador faz sozinho (a janela que muda de tamanho) não conta.
  let gestoAte = 0;
  const rolos = [$('sessao-rolo'), lista];
  const tamanho = new ResizeObserver(() => { if (colado) rolarAoFim(); });
  for (const r of rolos) {
    for (const tipo of ['wheel', 'touchmove', 'keydown', 'pointerdown']) {
      r.addEventListener(tipo, () => { gestoAte = Date.now() + GESTO_MS; }, { passive: true });
    }
    r.addEventListener('scroll', () => {
      if (r !== rolavel()) return;
      if (Date.now() < gestoAte) colado = noFim();
      else if (noFim()) colado = true;
    }, { passive: true });
    tamanho.observe(r);
  }
  for (const no of [lista, $('detail-request'), resumo]) tamanho.observe(no);

  /** Pediu as anteriores pelo teclado: o foco vai à mais antiga que chegou (o botão some). */
  let focarAntigas = false;

  anteriores.addEventListener('click', () => {
    focarAntigas = anteriores.matches(':focus-visible');
    paginas += 1;
    const r = rolavel();
    manterDoFim = r.scrollHeight - r.scrollTop;
    anteriores.disabled = true;
    aoMaisAntigas();
  });

  function desenhar(data) {
    const linhas = linhasDaConversa(data.conversa);
    const chaves = chavesDasLinhas(linhas);
    const historico = data.chatHistory ?? [];
    const jaNoHistorico = new Set(historico.map((m) => m.text.trim()));
    const { meta, soltas } = mensagensDoPainel(linhas, [...historico, ...locais.filter((m) => !jaNoHistorico.has(m.text))]);
    locais = locais.filter((m) => !meta.has(m.text) && !jaNoHistorico.has(m.text));
    const acompanhar = primeira || noFim();
    let novas = 0;
    const proximos = new Map();
    const filhos = linhas.map((linha, i) => {
      const doPainel = linha.tipo === 'voce' ? meta.get(linha.texto.trim()) : null;
      const assinatura = JSON.stringify([linha, doPainel?.status]);
      const atual = nos.get(chaves[i]);
      let no = atual?.no;
      if (!atual || atual.assinatura !== assinatura) {
        no = itemDaLinha(linha, doPainel);
        if (atual) herdarAbertos(atual.no, no);
        else if (!primeira) {
          marcaNova(no);
          novas += 1;
        }
      }
      proximos.set(chaves[i], { no, assinatura });
      return no;
    });
    nos = proximos;
    colocar(lista, filhos);
    enviadas.replaceChildren(...soltas.map((m) => itemDaMensagem(m, data.name, data.status === 'ended')));
    anteriores.hidden = !(data.anteriores > 0) || paginas >= 2;
    anteriores.disabled = false;
    cortada.hidden = !(data.cortada && (data.anteriores ?? 0) === 0);
    if (manterDoFim !== null) {
      const r = rolavel();
      r.scrollTop = r.scrollHeight - manterDoFim;
      manterDoFim = null;
      if (focarAntigas && lista.firstElementChild) {
        lista.firstElementChild.tabIndex = -1;
        lista.firstElementChild.focus();
      }
      focarAntigas = false;
    } else if (acompanhar) rolarAoFim();
    else if (novas) aoNovas(novas);
    primeira = false;
  }

  return {
    /** `data`: o detalhe (GET /api/sessions/:id). Com `conversa` (motor ou transcript), a conversa; sem, o resumo. */
    fill(data) {
      const temConversa = Array.isArray(data.conversa);
      secao.hidden = !temConversa;
      demanda.hidden = data.motor !== true || !data.demanda; // a sessão de uma Ação não tem Demanda: sem o bloco
      resumo.hidden = temConversa;
      if (!temConversa) {
        anteriores.hidden = true;
        cortada.hidden = true;
        return;
      }
      desenhar(data);
      if (data.motor !== true) return;
      // O nome da Demanda leva à página dela (#242).
      const nome = data.demanda ? el('a', 'motor-demanda-link', data.demanda.titulo) : '';
      if (nome) nome.href = enderecoDaDemanda(data.demanda.id);
      $('motor-demanda-nome').replaceChildren(nome);
      $('motor-demanda-modo').textContent = linhaDoModo(data.motorInfo);
      const { sessao, turno } = textoDaMedicao(data.medicao);
      $('motor-medicao').textContent = sessao;
      $('motor-medicao-turno').textContent = turno;
    },
    /** A mensagem que você acabou de mandar entra na hora, com o estado; a releitura a põe no lugar dela. */
    enviada(mensagem) {
      locais = [...locais, mensagem];
      enviadas.append(itemDaMensagem(mensagem, ''));
      rolarAoFim();
    },
    noFim,
    rolarAoFim,
    paginas: () => paginas,
    reset() {
      secao.hidden = true;
      demanda.hidden = true;
      resumo.hidden = false;
      anteriores.hidden = true;
      cortada.hidden = true;
      lista.replaceChildren();
      enviadas.replaceChildren();
      nos = new Map();
      primeira = true;
      colado = true;
      paginas = 1;
      manterDoFim = null;
      locais = [];
    },
  };
}
