// A janela da filha de um Ticket livre do Mapa (#251; quadro Web-Demanda-Cartao, caso 4, e Cel-Demanda-Cartao): o
// cartão de Máquina num <dialog>, com o título "#N · título", o link da issue e o pedido já escrito, que o dono pode
// mudar, com o Repositório e o Modo. Lê as Máquinas em GET /api/escolha?projeto=<nome>; Abrir vai a
// POST /api/sessions/<principal>/filha com o Ticket, e o painel assume a issue antes de abrir. Camada de DOM.
import { rotaDaSessao } from './acoes.js';
import { cartoesDasMaquinas } from './cartao-maquina-view.js';
import { avisoDaMarcada, marcadaDePartida, textoDoAbrir, textoDoRepositorio } from './cartao-maquina.js';
import { pedidoDaFilhaDoTicket, tituloDaFilhaDoTicket } from './demanda.js';
import { el } from './format.js';
import { icone } from './icone.js';
import { nomeDoModo } from './modos.js';

const MODOS = Object.freeze(['livre', 'investigacao', 'analise']);
const FECHAR = 'M6 6l12 12M18 6 6 18';
const FORA = 'M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5';

/**
 * Abre a janela; ela some ao fechar.
 * @param {{ api: object, principalId: string, ticket: object, projeto: string, repositorios: string[],
 *   aoAbrir: (sessionId: string) => void }} opcoes `ticket`: o do Mapa (rotulo, ref, titulo, url); `projeto`: o nome do
 *   projeto da Demanda; `aoAbrir`: depois de a filha abrir
 */
export function abrirJanelaDaFilha({ api, principalId, ticket, projeto, repositorios, aoAbrir }) {
  const janela = el('dialog', 'picker janela-filha');
  janela.setAttribute('aria-labelledby', 'janela-filha-titulo');
  let escolha = null;
  let marcada = null;
  let falhaDaEscolha = '';
  let modo = 'livre';
  let ocupado = false;
  let erro = '';

  const form = el('form', 'janela-filha-form');
  form.noValidate = true;
  const cabeca = el('header', 'janela-filha-cabeca');
  const textos = el('div', 'janela-filha-textos');
  const titulo = el('h2', 'janela-filha-titulo', tituloDaFilhaDoTicket(ticket));
  titulo.id = 'janela-filha-titulo';
  textos.append(titulo, el('p', 'janela-filha-sub', 'Filha de Ticket: assume a issue e a fecha pelo PR.'));
  const fechar = el('button', 'janela-filha-fechar');
  fechar.type = 'button';
  fechar.setAttribute('aria-label', 'Fechar');
  fechar.append(icone(FECHAR, 16));
  fechar.addEventListener('click', () => janela.close());
  cabeca.append(textos, fechar);

  const issue = el('a', 'janela-filha-issue', ticket.ref);
  issue.href = ticket.url;
  issue.target = '_blank';
  issue.rel = 'noopener';
  issue.append(icone(FORA, 12));

  const pedido = el('textarea', 'janela-filha-input');
  pedido.rows = 3;
  pedido.maxLength = 4000;
  pedido.value = pedidoDaFilhaDoTicket(ticket);
  const campoDoPedido = el('label', 'janela-filha-campo', 'Pedido');
  campoDoPedido.append(pedido);

  const repositorio = el('select', 'janela-filha-input janela-filha-codigo');
  repositorio.id = 'janela-filha-repo';
  repositorio.setAttribute('aria-describedby', 'janela-filha-repo-ajuda');
  for (const valor of ['.', ...repositorios]) {
    const opcao = el('option', '', textoDoRepositorio(valor, projeto));
    opcao.value = valor;
    repositorio.append(opcao);
  }
  const campoDoRepo = el('div', 'janela-filha-campo');
  const rotuloDoRepo = el('label', '', 'Repositório');
  rotuloDoRepo.htmlFor = repositorio.id;
  const ajuda = el('span', 'janela-filha-ajuda', 'Os repositórios da Pasta do projeto.');
  ajuda.id = 'janela-filha-repo-ajuda';
  campoDoRepo.append(rotuloDoRepo, repositorio, ajuda);

  // O Modo: rádios em pílula (o quadro desenha botões; o grupo de rádios anda com as setas e diz qual está marcado).
  const modos = el('fieldset', 'janela-filha-modos');
  modos.append(el('legend', 'janela-filha-legenda', 'Modo'));
  const pilulas = el('div', 'janela-filha-pilulas');
  for (const m of MODOS) {
    const pilula = el('label', 'janela-filha-pilula');
    const radio = el('input');
    radio.type = 'radio';
    radio.name = 'janela-filha-modo';
    radio.value = m;
    radio.checked = m === modo;
    radio.addEventListener('change', () => { modo = m; });
    pilula.append(radio, el('span', '', nomeDoModo(m)));
    pilulas.append(pilula);
  }
  modos.append(pilulas);

  const maquinas = el('fieldset', 'mqs');
  const aviso = el('p', 'cartao-filha-aviso');
  aviso.id = 'janela-filha-aviso';
  aviso.setAttribute('role', 'status');
  const falha = el('p', 'cartao-filha-aviso');
  falha.setAttribute('role', 'alert');

  const botoes = el('div', 'cartao-filha-botoes');
  const cancelar = el('button', 'cartao-filha-botao leve', 'Cancelar');
  cancelar.type = 'button';
  cancelar.addEventListener('click', () => janela.close());
  const abrir = el('button', 'cartao-filha-botao cheio');
  abrir.type = 'submit';
  botoes.append(cancelar, abrir);

  form.append(cabeca, issue, campoDoPedido, campoDoRepo, modos, maquinas, aviso, falha, botoes);
  janela.append(form);

  const maquinaMarcada = () => escolha?.maquinas.find((m) => m.id === marcada) ?? null;

  /** Só o que muda: as Máquinas, o porquê fora da sugerida, o erro e o botão (o pedido digitado fica onde está). */
  function pintar() {
    const foco = maquinas.contains(document.activeElement) ? document.activeElement.dataset.foco : null;
    const legenda = el('legend', 'janela-filha-legenda', 'Onde abre a filha');
    maquinas.replaceChildren(legenda, ...(escolha
      ? cartoesDasMaquinas({ escolha, marcada, nome: 'janela-filha-mq', aoMarcar: (id) => { marcada = id; erro = ''; pintar(); } })
      : [el('p', 'cartao-filha-nota', falhaDaEscolha || 'Lendo as Máquinas…')]));
    if (foco) maquinas.querySelector(`[data-foco="${foco}"]`)?.focus();
    const escolhida = maquinaMarcada();
    const porque = escolha && avisoDaMarcada(escolhida, escolha);
    aviso.textContent = porque ?? '';
    aviso.hidden = !porque;
    falha.textContent = erro;
    falha.hidden = !erro;
    abrir.textContent = textoDoAbrir(escolhida, escolha ?? {});
    // aria-disabled, não disabled: o foco fica no botão enquanto o pedido vai.
    if (ocupado || !escolhida) abrir.setAttribute('aria-disabled', 'true');
    else abrir.removeAttribute('aria-disabled');
    if (porque) abrir.setAttribute('aria-describedby', aviso.id);
    else abrir.removeAttribute('aria-describedby');
  }

  form.addEventListener('submit', async (evento) => {
    evento.preventDefault();
    const escolhida = maquinaMarcada();
    if (ocupado || !escolhida) return;
    if (!pedido.value.trim()) {
      erro = 'Escreva o pedido da filha.';
      pintar();
      pedido.focus();
      return;
    }
    ocupado = true;
    erro = '';
    pintar();
    try {
      const { sessionId } = await api.post(rotaDaSessao(principalId, 'filha'), {
        ticket: ticket.ref, pedido: pedido.value, repositorio: repositorio.value, modo, maquina: escolhida.id,
      });
      janela.close();
      aoAbrir(sessionId);
    } catch (error) {
      ocupado = false;
      erro = `Não abri a filha: ${error.message}.`;
      pintar();
    }
  });
  janela.addEventListener('close', () => janela.remove());

  api.get(`/api/escolha?projeto=${encodeURIComponent(projeto)}`).then((lida) => {
    escolha = lida;
    marcada = marcadaDePartida(lida);
    pintar();
  }, (error) => {
    falhaDaEscolha = `Não consegui ler as Máquinas (${error.message}). Feche e abra de novo para tentar outra vez.`;
    pintar();
  });
  pintar();
  document.body.append(janela);
  janela.showModal();
  pedido.focus();
}
