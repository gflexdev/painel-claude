// A conversa de uma sessão do motor no detalhe (src/motor.js): pedidos seus, respostas do Claude em markdown, passos
// seguidos recolhidos numa linha e os avisos do painel; embaixo, a demanda com o modo e a medição. Sessão de fora
// (sem `conversa` no detalhe) continua com o resumo de hoje. Todo texto vai por textContent (o markdown também).
import { el } from './format.js';
import { passoDaFerramenta } from './detalhe-topo.js';
import { renderMarkdown } from './markdown.js';
import { horaDoItem, linhaDoModo, linhasDaConversa, resumoDosPassos, textoDaMedicao } from './conversa.js';

const $ = (id) => document.getElementById(id);
/** Perto do fim da lista (px): ela acompanha o que chega; mais acima, você está lendo e ela não pula. */
const PERTO_DO_FIM = 80;

/** Um passo ("Read: a.js") como no quadro: ícone, verbo e o alvo em letra de código. Também o resumo do detalhe usa. */
export function itemDoPasso(texto) {
  const { icone, verbo, alvo } = passoDaFerramenta(texto);
  const item = el('li', 'passo');
  item.title = texto;
  item.append(el('span', 'passo-icone', icone), el('span', 'passo-verbo', verbo), el('span', 'passo-alvo', alvo));
  return item;
}

function itemDaLinha(linha) {
  const item = el('li', `motor-item motor-${linha.tipo}`);
  if (linha.tipo === 'passos') {
    const detalhes = el('details', 'motor-passos');
    const lista = el('ul', 'tools');
    lista.append(...linha.passos.map(itemDoPasso));
    detalhes.append(el('summary', '', resumoDosPassos(linha.passos)), lista);
    item.append(detalhes);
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
    // Na conversa o pedido vai inteiro (o resumo de cima corta em 4 linhas).
    pedido.dataset.open = '';
    item.append(pedido);
  } else if (linha.tipo === 'trava' || linha.tipo === 'nota') {
    // A recusa da trava e as notas do painel (entregou, propôs): uma linha discreta na conversa.
    item.append(el('p', `motor-${linha.tipo}-texto`, linha.texto));
  } else {
    item.append(el('p', 'motor-aviso', linha.texto));
  }
  const hora = horaDoItem(linha);
  if (hora) item.append(el('span', 'chat-meta', hora));
  return item;
}

export function createConversa() {
  const secao = $('motor-conversa');
  const lista = $('motor-lista');
  const desligada = $('motor-desligada');
  const demanda = $('motor-demanda');
  const resumo = $('detail-resumo');
  return {
    /** `data`: o detalhe (GET /api/sessions/:id). */
    fill(data) {
      const doMotor = Array.isArray(data.conversa);
      secao.hidden = !doMotor;
      demanda.hidden = !doMotor || !data.demanda; // a sessão de uma Ação não tem Demanda: sem o bloco
      resumo.hidden = doMotor;
      if (!doMotor) return;
      desligada.hidden = data.desligada !== true;
      const acompanhar = lista.scrollHeight - lista.scrollTop - lista.clientHeight < PERTO_DO_FIM;
      // Os passos que você abriu continuam abertos quando a conversa é redesenhada (chega item novo a cada passo).
      const abertos = [...lista.querySelectorAll('.motor-passos')].map((detalhes) => detalhes.open);
      lista.replaceChildren(...linhasDaConversa(data.conversa).map(itemDaLinha));
      lista.querySelectorAll('.motor-passos').forEach((detalhes, i) => { if (abertos[i]) detalhes.open = true; });
      if (acompanhar) lista.scrollTop = lista.scrollHeight;
      $('motor-demanda-nome').textContent = data.demanda?.titulo ?? '';
      $('motor-demanda-modo').textContent = linhaDoModo(data.motorInfo);
      const { sessao, turno } = textoDaMedicao(data.medicao);
      $('motor-medicao').textContent = sessao;
      $('motor-medicao-turno').textContent = turno;
    },
    /** Falha ao ler o detalhe de uma sessão do motor: o aviso vai no fim da conversa (o resumo de baixo fica escondido). */
    erro(texto) {
      secao.hidden = false;
      resumo.hidden = true;
      lista.append(itemDaLinha({ tipo: 'aviso', texto }));
      lista.scrollTop = lista.scrollHeight;
    },
    reset() {
      secao.hidden = true;
      demanda.hidden = true;
      resumo.hidden = false;
      lista.replaceChildren();
    },
  };
}
