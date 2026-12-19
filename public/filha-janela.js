// O Abrir sessão filha da página da Demanda (#245; quadros Web-Demanda-Cartao, estado 3, e Cel-Demanda-Cartao): a
// janela #filha-janela com o Pedido, o Repositório (os da Pasta do projeto), o Modo e o mesmo cartão de Máquina da
// filha que a principal propõe (maquinaNaEscolha, das Máquinas de GET /api/escolha). Abrir vai a
// POST /api/demandas/<id>/filha: a filha é da principal da Demanda, e a principal recebe o Recado do painel.
// Com um Ticket livre do Mapa (#251, estado 4): o título "#N · título", o link da issue e o pedido já escrito.
import { maquinaNaEscolha } from './cartao-maquina-view.js';
import { avisoDaMarcada, marcadaDePartida, textoDoAbrir } from './cartao-maquina.js';
import { opcoesDoRepositorio, pedidoDaFilhaDoTicket, tituloDaFilhaDoTicket } from './demanda.js';
import { fecharAoTocarFora } from './fechar-fora.js';
import { el } from './format.js';
import { FECHAR, icone } from './icone.js';
import { nomeDoModo } from './modos.js';

const MODOS = Object.freeze(['livre', 'investigacao', 'analise']);

/** @param {{ dialog: HTMLDialogElement, api: object }} opcoes */
export function createFilhaJanela({ dialog, api }) {
  let ocupado = false;
  let pedido = null;
  fecharAoTocarFora(dialog, { podeFechar: () => !ocupado && !pedido?.value.trim() });

  /**
   * Abre a janela da Demanda. Resolve com o id da filha aberta ou null (fechou sem abrir).
   * @param {{ demandaId: string, projeto: string, repositorios: string[], ticket?: { ref: string, rotulo: string, titulo: string, url: string } }} demanda
   */
  function abrir({ demandaId, projeto, repositorios, ticket = null }) {
    let escolha = null;
    let falhaDaEscolha = '';
    let marcada = null;
    let modo = 'livre';
    let erro = '';
    ocupado = false;

    pedido = el('textarea', 'livre-input');
    pedido.id = 'filha-janela-pedido';
    pedido.rows = 3;
    pedido.maxLength = 4000;
    if (ticket) pedido.value = pedidoDaFilhaDoTicket(ticket);
    pedido.addEventListener('input', () => { if (erro) { erro = ''; pintar(); } });
    const campoDoPedido = el('div', 'livre-campo');
    const rotuloDoPedido = el('label', '', 'Pedido');
    rotuloDoPedido.htmlFor = pedido.id;
    campoDoPedido.append(rotuloDoPedido, pedido);

    const repositorio = el('select', 'launch-input cartao-filha-codigo');
    repositorio.id = 'filha-janela-repositorio';
    repositorio.setAttribute('aria-describedby', 'filha-janela-repositorio-ajuda');
    repositorio.append(...opcoesDoRepositorio(projeto, repositorios).map(({ valor, texto }) => {
      const opcao = el('option', '', texto);
      opcao.value = valor;
      return opcao;
    }));
    const campoDoRepositorio = el('div', 'livre-campo');
    const rotuloDoRepositorio = el('label', '', 'Repositório');
    rotuloDoRepositorio.htmlFor = repositorio.id;
    const ajuda = el('span', 'demanda-nota', 'Os repositórios da Pasta do projeto.');
    ajuda.id = 'filha-janela-repositorio-ajuda';
    campoDoRepositorio.append(rotuloDoRepositorio, repositorio, ajuda);

    const modos = el('div', 'filha-janela-modos');
    modos.setAttribute('role', 'group');
    modos.setAttribute('aria-labelledby', 'filha-janela-modo');
    const botoesDoModo = MODOS.map((m) => {
      const b = el('button', 'projeto-botao', nomeDoModo(m));
      b.type = 'button';
      b.addEventListener('click', () => { modo = m; pintar(); });
      b.dataset.modo = m;
      return b;
    });
    modos.append(...botoesDoModo);
    const campoDoModo = el('div', 'livre-campo');
    const rotuloDoModo = el('span', '', 'Modo');
    rotuloDoModo.id = 'filha-janela-modo';
    campoDoModo.append(rotuloDoModo, modos);

    const maquinas = el('fieldset', 'mqs');
    const aviso = el('p', 'cartao-filha-aviso');
    aviso.id = 'filha-janela-aviso';
    aviso.setAttribute('role', 'status');
    const falha = el('p', 'livre-erro');
    falha.setAttribute('role', 'alert');

    const cancelar = el('button', 'launch-cancelar', 'Cancelar');
    cancelar.type = 'button';
    cancelar.addEventListener('click', () => { if (!ocupado) dialog.close(); });
    const enviar = el('button', 'launch-submit', '');
    enviar.type = 'submit';
    const botoes = el('div', 'livre-botoes');
    botoes.append(cancelar, enviar);

    let fechar = null;
    const formulario = el('form', 'livre-form');
    formulario.noValidate = true;
    formulario.append(campoDoPedido, campoDoRepositorio, campoDoModo, maquinas, aviso, falha, botoes);
    formulario.addEventListener('submit', async (evento) => {
      evento.preventDefault();
      const escolhida = escolha?.maquinas.find((m) => m.id === marcada);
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
        const { sessionId } = await api.post(`/api/demandas/${encodeURIComponent(demandaId)}/filha`, {
          pedido: pedido.value, repositorio: repositorio.value, modo, maquina: escolhida.id,
          ...(ticket && { ticket: ticket.ref, titulo: tituloDaFilhaDoTicket(ticket) }),
        });
        ocupado = false;
        dialog.resultado = sessionId;
        dialog.close();
      } catch (error) {
        ocupado = false;
        erro = `Não abri a filha: ${error.message}.`;
        pintar();
      }
    });

    function pintar() {
      for (const b of botoesDoModo) {
        b.setAttribute('aria-pressed', String(b.dataset.modo === modo));
        b.classList.toggle('cheio', b.dataset.modo === modo);
      }
      // Marcar outra Máquina com as setas redesenha o grupo: o foco volta ao rádio marcado.
      const foco = maquinas.contains(document.activeElement) ? document.activeElement.dataset.foco : null;
      const legenda = el('legend', 'cartao-filha-rotulo', 'Onde abre a filha');
      if (escolha) {
        maquinas.replaceChildren(legenda, ...escolha.maquinas.map((m) => maquinaNaEscolha(m, escolha, {
          marcada, grupo: 'filha-janela-mq', aoMarcar: () => { marcada = m.id; pintar(); },
        })));
      } else maquinas.replaceChildren(legenda, el('p', 'cartao-filha-nota', falhaDaEscolha || 'Lendo as Máquinas…'));
      if (foco) maquinas.querySelector(`[data-foco="${CSS.escape(foco)}"]`)?.focus();
      const escolhida = escolha?.maquinas.find((m) => m.id === marcada) ?? null;
      const porque = escolha && avisoDaMarcada(escolhida, escolha);
      aviso.textContent = porque ?? '';
      aviso.hidden = !porque;
      falha.textContent = erro;
      falha.hidden = !erro;
      enviar.textContent = textoDoAbrir(escolhida, escolha ?? {});
      // Fora da sugerida, o leitor de tela lê o porquê junto do botão.
      if (porque) enviar.setAttribute('aria-describedby', aviso.id);
      else enviar.removeAttribute('aria-describedby');
      // aria-disabled, não disabled: o foco fica no botão enquanto o pedido vai.
      if (ocupado || !escolhida) enviar.setAttribute('aria-disabled', 'true');
      else enviar.removeAttribute('aria-disabled');
      for (const b of [cancelar, fechar].filter(Boolean)) {
        if (ocupado) b.setAttribute('aria-disabled', 'true');
        else b.removeAttribute('aria-disabled');
      }
    }

    const titulo = el('h2', '', ticket ? tituloDaFilhaDoTicket(ticket) : 'Abrir sessão filha');
    titulo.id = 'filha-janela-titulo';
    const textos = el('div');
    textos.append(titulo, el('p', 'picker-sub', ticket
      ? 'Filha de Ticket: assume a issue e a fecha pelo PR. Relata à principal quando acaba o turno.'
      : 'A filha é da principal desta Demanda e relata a ela quando acaba o turno.'));
    if (ticket) {
      const issue = el('a', 'demanda-link filha-janela-issue', ticket.ref);
      issue.href = ticket.url;
      issue.target = '_blank';
      issue.rel = 'noopener';
      textos.append(issue);
    }
    // O ✕ não fecha com o pedido indo: a resposta ainda vai fechar esta janela (e não a próxima).
    fechar = el('button', 'close');
    fechar.type = 'button';
    fechar.setAttribute('aria-label', 'Fechar');
    fechar.append(icone(FECHAR, 17));
    fechar.addEventListener('click', () => { if (!ocupado) dialog.close(); });
    const cabeca = el('header', 'picker-head');
    cabeca.append(textos, fechar);
    const cartao = el('div', 'picker-card');
    cartao.append(cabeca, formulario);

    api.get(`/api/escolha?projeto=${encodeURIComponent(projeto)}`).then((lida) => {
      escolha = lida;
      marcada = marcadaDePartida(lida);
      pintar();
    }, (error) => {
      falhaDaEscolha = `Não consegui ler as Máquinas (${error.message}). Feche e abra a janela de novo para tentar outra vez.`;
      pintar();
    });
    pintar();

    dialog.resultado = null;
    dialog.replaceChildren(cartao);
    dialog.showModal();
    pedido.focus();
    return new Promise((resolve) => {
      dialog.addEventListener('close', () => resolve(dialog.resultado ?? null), { once: true });
    });
  }

  return { abrir };
}
