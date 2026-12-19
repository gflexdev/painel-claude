// O cartão de Máquina da filha (#243; quadros Web-Demanda-Cartao e Cel-Demanda-Cartao), a peça comum da página da
// Demanda (Espera você) e do fim da conversa da principal no Detalhe. Camada de DOM sobre cartao-maquina.js. Lê as
// Máquinas em GET /api/escolha?projeto=<nome> ao nascer; Abrir e Recusar vão a POST /api/sessions/<principal>/filha.
// Quem usa guarda a mesma peça enquanto o cartão é o mesmo (a Máquina marcada e o motivo digitado não se perdem a cada
// repintura) e põe os botões onde quiser: dentro do cartão na página, no pé no Detalhe.
import { rotaDaSessao } from './acoes.js';
import {
  avisoDaMarcada, cabecaDoCartao, linhasDaMaquina, marcadaDePartida, textoDoAbrir, textoDoModo, textoDoRepositorio,
} from './cartao-maquina.js';
import { el } from './format.js';

/**
 * Uma Máquina por cartão, cada uma um rádio (o grupo nativo anda com as setas) sob o cartão inteiro: a peça comum do
 * cartão da principal e da janela da filha de um Ticket (#251).
 * @param {{ escolha: object, marcada: string | null, nome: string, aoMarcar: (id: string) => void }} opcoes `escolha`: a
 *   GET /api/escolha; `nome`: o do grupo de rádios
 * @returns {HTMLElement[]}
 */
export function cartoesDasMaquinas({ escolha, marcada, nome, aoMarcar }) {
  return escolha.maquinas.map((m) => {
    const { ocupacao, estado, rede } = linhasDaMaquina(m, escolha);
    const rotulo = el('label', 'mq');
    if (m.id === marcada) rotulo.classList.add('marcada');
    if (!m.elegivel) rotulo.classList.add('filtrada');
    const radio = el('input');
    radio.type = 'radio';
    radio.name = nome;
    radio.value = m.id;
    radio.checked = m.id === marcada;
    radio.dataset.foco = `filha-mq:${m.id}`;
    radio.addEventListener('change', () => aoMarcar(m.id));
    const topo = el('span', 'mq-topo');
    topo.append(el('span', 'mq-nome', m.nome));
    if (m.id === escolha.sugerida) topo.append(el('span', 'mq-selo', 'sugerida'));
    const linhaDoEstado = el('span', `mq-linha${estado.alerta ? ' alerta' : ''}`, estado.texto);
    const linhaDaRede = el('span', `mq-rede${rede.alcanca ? '' : ' nao'}`, rede.texto);
    rotulo.append(radio, topo, el('span', 'mq-linha', ocupacao), linhaDoEstado, linhaDaRede);
    return rotulo;
  });
}

/**
 * @param {{ api: object, sessaoId: string, cartao: object, projeto: string, agora: () => number, aoResponder: () => void }} opcoes
 *   `cartao`: o da principal `sessaoId` (GET /api/demandas/<id> ou o Detalhe); `aoResponder`: depois de abrir ou recusar
 * @returns {{ no: HTMLElement, botoes: HTMLElement, atualizar: () => void }} `atualizar` refaz o "esperando há"
 */
export function criarCartaoDaFilha({ api, sessaoId, cartao, projeto, agora, aoResponder }) {
  const no = el('section', 'cartao-filha');
  const botoes = el('div', 'cartao-filha-botoes');
  const tituloId = `cartao-filha-${cartao.id}`;
  no.setAttribute('aria-labelledby', tituloId);
  const cabeca = el('span', 'cartao-filha-cabeca');
  let escolha = null;
  let marcada = null;
  let falhaDaEscolha = '';
  let recusando = false;
  let ocupado = false;
  let erro = '';
  const motivo = el('textarea', 'cartao-filha-motivo');
  motivo.rows = 3;
  motivo.dataset.foco = 'filha-motivo';
  motivo.addEventListener('input', () => { erro = ''; pintar(); });

  const maquinaMarcada = () => escolha?.maquinas.find((m) => m.id === marcada) ?? null;

  function botao(texto, classe, foco, aoClicar) {
    const b = el('button', `cartao-filha-botao ${classe}`, texto);
    b.type = 'button';
    b.dataset.foco = foco;
    // aria-disabled, não disabled: o foco fica no botão enquanto o pedido vai.
    if (ocupado) b.setAttribute('aria-disabled', 'true');
    b.addEventListener('click', () => { if (!ocupado) aoClicar(); });
    return b;
  }

  async function responder(corpo) {
    ocupado = true;
    erro = '';
    pintar();
    try {
      await api.post(rotaDaSessao(sessaoId, 'filha'), { cartao: cartao.id, ...corpo });
      ocupado = false;
      aoResponder();
    } catch (error) {
      ocupado = false;
      erro = error.message;
      pintar();
    }
  }

  function campo(rotulo, valor, classe = '') {
    return [el('dt', '', rotulo), el('dd', classe, valor)];
  }

  function corpoDoCartao() {
    const titulo = el('h2', 'cartao-filha-titulo', cartao.titulo);
    titulo.id = tituloId;
    const topo = el('div', 'cartao-filha-topo');
    topo.append(cabeca, titulo);
    const porque = el('div', 'cartao-filha-porque');
    porque.append(el('span', 'cartao-filha-rotulo', 'Por quê'), el('p', 'cartao-filha-texto', cartao.porque));
    const dados = el('dl', 'cartao-filha-dados');
    dados.append(
      ...campo('Repositório', textoDoRepositorio(cartao.repositorio, projeto), 'cartao-filha-codigo'),
      ...campo('Modo', textoDoModo(cartao.modo)),
      ...(cartao.ticket ? campo('Ticket', cartao.ticket, 'cartao-filha-codigo') : []),
    );
    const maquinas = el('fieldset', 'mqs');
    maquinas.append(el('legend', 'cartao-filha-rotulo', 'Onde abre a filha'));
    if (escolha) maquinas.append(...cartoesDasMaquinas({ escolha, marcada, nome: `mq-${cartao.id}`, aoMarcar: (id) => { marcada = id; erro = ''; pintar(); } }));
    else maquinas.append(el('p', 'cartao-filha-nota', falhaDaEscolha || 'Lendo as Máquinas…'));
    const partes = [topo, el('p', 'cartao-filha-pedido', cartao.pedido), porque, dados, maquinas];
    const aviso = escolha && avisoDaMarcada(maquinaMarcada(), escolha);
    if (aviso && !erro) {
      const linha = el('p', 'cartao-filha-aviso', aviso);
      linha.id = `${tituloId}-aviso`;
      linha.setAttribute('role', 'status');
      partes.push(linha);
    }
    return partes;
  }

  function corpoDaRecusa() {
    const titulo = el('h2', 'cartao-filha-titulo', 'Recusar a filha?');
    titulo.id = tituloId;
    const rotulo = el('label', 'cartao-filha-campo', 'Por que recusa? A principal recebe o motivo e segue sem a filha.');
    rotulo.append(motivo);
    return [cabeca, titulo, rotulo];
  }

  function pintar() {
    cabeca.textContent = cabecaDoCartao(cartao, agora());
    const partes = recusando ? corpoDaRecusa() : corpoDoCartao();
    if (erro) {
      const linha = el('p', 'cartao-filha-aviso', erro);
      linha.setAttribute('role', 'alert');
      partes.push(linha);
    }
    const foco = no.contains(document.activeElement) || botoes.contains(document.activeElement) ? document.activeElement.dataset.foco : null;
    no.replaceChildren(...partes, ...(botoes.parentElement === no ? [botoes] : []));
    if (recusando) {
      botoes.replaceChildren(
        botao('Manter o cartão', 'leve', 'filha-manter', () => { recusando = false; erro = ''; pintar(); focar('filha-recusar'); }),
        botao('Recusar a filha', 'cheio', 'filha-recusar-sim', () => {
          if (!motivo.value.trim()) {
            erro = 'Diga por que recusa: a principal recebe o motivo.';
            pintar();
            return;
          }
          responder({ recusar: true, motivo: motivo.value });
        }),
      );
    } else {
      const escolhida = maquinaMarcada();
      const abrir = botao(textoDoAbrir(escolhida, escolha ?? {}), 'cheio', 'filha-abrir', () => { if (escolhida) responder({ maquina: escolhida.id }); });
      if (!escolhida) abrir.setAttribute('aria-disabled', 'true');
      // Fora da sugerida, o leitor de tela lê o porquê junto do botão.
      if (escolha && avisoDaMarcada(escolhida, escolha)) abrir.setAttribute('aria-describedby', `${tituloId}-aviso`);
      botoes.replaceChildren(botao('Recusar…', 'leve', 'filha-recusar', () => { recusando = true; erro = ''; pintar(); focar('filha-motivo'); }), abrir);
    }
    if (foco) focar(foco);
  }

  function focar(foco) {
    (no.querySelector(`[data-foco="${foco}"]`) ?? botoes.querySelector(`[data-foco="${foco}"]`))?.focus({ preventScroll: true });
  }

  api.get(`/api/escolha?projeto=${encodeURIComponent(projeto)}`).then((lida) => {
    escolha = lida;
    marcada = marcadaDePartida(lida);
    pintar();
  }, (error) => {
    falhaDaEscolha = `Não consegui ler as Máquinas (${error.message}). Abra a página de novo para tentar outra vez, ou recuse a filha.`;
    pintar();
  });
  pintar();

  return { no, botoes, atualizar: () => { cabeca.textContent = cabecaDoCartao(cartao, agora()); } };
}
