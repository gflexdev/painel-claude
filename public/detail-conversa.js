// A conversa de uma sessão do motor no detalhe (src/motor.js): pedidos seus, respostas do Claude em markdown, passos
// seguidos recolhidos numa linha e os avisos do painel; embaixo, a demanda com o modo e a medição. Sessão de fora
// (sem `motor` no detalhe) continua com o resumo de hoje. Todo texto vai por textContent (o markdown também).
import { el } from './format.js';
import { passoDaFerramenta } from './detalhe-topo.js';
import { renderMarkdown } from './markdown.js';
import { horaDoItem, linhaDoModo, linhasDaConversa, resumoDosPassos, textoDaMedicao } from './conversa.js';

const $ = (id) => document.getElementById(id);
/** Perto do fim da lista (px): ela acompanha o que chega; mais acima, você está lendo e ela não pula. */
const PERTO_DO_FIM = 80;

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

function itemDaLinha(linha) {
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
      // A Sessão de fora também traz `conversa` (#191), mas até o Detalhe novo (#193) ela fica com o resumo de hoje.
      const doMotor = data.motor === true;
      secao.hidden = !doMotor;
      demanda.hidden = !doMotor || !data.demanda; // a sessão de uma Ação não tem Demanda: sem o bloco
      resumo.hidden = doMotor;
      if (!doMotor) return;
      desligada.hidden = data.desligada !== true;
      const acompanhar = lista.scrollHeight - lista.scrollTop - lista.clientHeight < PERTO_DO_FIM;
      // Os passos que você abriu continuam abertos quando a conversa é redesenhada (chega item novo a cada passo).
      const abertos = [...lista.querySelectorAll('.motor-passos')].map((detalhes) => detalhes.open);
      // Cada resultado, pelo id do passo: o que você abriu (ou fechou, o do erro) fica como estava.
      const resultados = new Map([...lista.querySelectorAll('.passo-resultado[data-id]')].map((detalhes) => [detalhes.dataset.id, detalhes.open]));
      const comFoco = lista.contains(document.activeElement) ? document.activeElement.closest('.passo-resultado[data-id]')?.dataset.id : null;
      lista.replaceChildren(...linhasDaConversa(data.conversa).map(itemDaLinha));
      lista.querySelectorAll('.motor-passos').forEach((detalhes, i) => { if (abertos[i]) detalhes.open = true; });
      lista.querySelectorAll('.passo-resultado[data-id]').forEach((detalhes) => {
        if (resultados.has(detalhes.dataset.id)) detalhes.open = resultados.get(detalhes.dataset.id);
        // O foco volta ao mesmo passo depois de redesenhar (docs/interface.md, Visão que relê sozinha).
        if (detalhes.dataset.id === comFoco) detalhes.querySelector('summary').focus({ preventScroll: true });
      });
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
