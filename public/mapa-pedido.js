// O cartão de pedido do Mapa (quadro Web-Mapa): ao lado da Sessão que espera você, o nome, o que ela quer fazer e
// Negar / Permitir, sem abrir o detalhe. Fica em px da tela (não cresce com o zoom) e segue o astro quando o mapa
// anda. Qual pedido aparece e os textos vêm de orbit.js (`pedidoNoMapa`); as rotas, de acoes.js.
import { erroAoResponder, jaRespondido, textosDoPedido, rotaDoPedido } from './acoes.js';
import { el } from './format.js';

/** Do centro do astro ao canto do cartão, como no quadro: à direita do astro e subindo acima dele (px da tela). */
const AFASTAMENTO = Object.freeze({ x: 21, y: 104 });
/** Do pé do astro até embaixo do nome e da linha dele (px da tela). */
const ABAIXO_DO_NOME = 52;
/** Margem mínima até a borda do Mapa. */
const BORDA = 12;
/** Área em que dois retângulos se cobrem. */
const cobre = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left))
  * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));

/**
 * Onde o cartão fica: à direita do astro e subindo acima dele, como no quadro; se ali ele cobre outro círculo ou
 * pílula, tenta à esquerda, descendo, e por fim em cima ou embaixo do astro, e fica no lugar que menos cobre.
 * Sempre dentro do palco, fora das folgas.
 * @param {{ x: number, y: number, raio: number }} astro centro e raio do astro, em px do palco
 * @param {{ width: number, height: number }} cartao tamanho do cartão
 * @param {{ width: number, height: number, esquerda?: number, cima?: number }} palco tamanho do palco e as folgas
 *   que a casca cobre (o trilho à esquerda, as pílulas no alto), em px
 * @param {{ left: number, top: number, right: number, bottom: number }[]} outros os outros círculos, em px do palco
 */
export function lugarDoCartao(astro, cartao, palco, outros = []) {
  const direita = astro.x + astro.raio + AFASTAMENTO.x;
  const esquerda = astro.x - astro.raio - AFASTAMENTO.x - cartao.width;
  const subindo = astro.y - AFASTAMENTO.y;
  const descendo = astro.y - AFASTAMENTO.x;
  const prender = (valor, minimo, maximo) => Math.min(Math.max(valor, minimo + BORDA), maximo - BORDA);
  // O próprio astro também não pode ficar coberto (acontece quando a borda empurra o cartão para cima dele).
  const proprio = { left: astro.x - astro.raio, top: astro.y - astro.raio, right: astro.x + astro.raio, bottom: astro.y + astro.raio };
  const evitar = [proprio, ...outros];
  const meio = astro.x - cartao.width / 2;
  const acima = astro.y - astro.raio - AFASTAMENTO.x - cartao.height;
  const abaixo = astro.y + astro.raio + ABAIXO_DO_NOME;
  const candidatos = [[direita, subindo], [esquerda, subindo], [direita, descendo], [esquerda, descendo], [meio, acima], [meio, abaixo]];
  const lugares = candidatos.map(([left, top]) => {
    const x = prender(left, palco.esquerda ?? 0, palco.width - cartao.width);
    const y = prender(top, palco.cima ?? 0, palco.height - cartao.height);
    const caixa = { left: x, top: y, right: x + cartao.width, bottom: y + cartao.height };
    return { left: x, top: y, cobre: evitar.reduce((soma, outro) => soma + cobre(caixa, outro), 0) };
  });
  return lugares.reduce((melhor, lugar) => (lugar.cobre < melhor.cobre ? lugar : melhor));
}

/** Depois de responder, o cartão some sozinho quando o pedido sai do snapshot; isto é só a folga de segurança. */
const SOME_DEPOIS_MS = 1500;
/** Pedido novo no cartão: os botões esperam isto, para um toque que já vinha não aprovar o pedido que acabou de entrar. */
const PAUSA_NA_TROCA_MS = 600;

/**
 * @param {{ raiz: HTMLElement, api: { post: (caminho: string, corpo: object) => Promise<unknown> } }} options
 *   `raiz` é o palco do Mapa (o cartão é posto dentro dele, por cima do mundo).
 */
export function createPedidoDoMapa({ raiz, api }) {
  const cartao = el('div', 'mapa-pedido');
  cartao.setAttribute('role', 'group');
  cartao.hidden = true;
  const titulo = el('strong', 'mapa-pedido-titulo');
  const texto = el('span', 'mapa-pedido-texto');
  const acoes = el('div', 'mapa-pedido-acoes');
  const negar = el('button', 'mapa-pedido-negar');
  const permitir = el('button', 'mapa-pedido-permitir');
  [negar, permitir].forEach((botao) => { botao.type = 'button'; });
  acoes.append(negar, permitir);
  const aviso = el('p', 'mapa-pedido-aviso');
  aviso.setAttribute('role', 'status');
  cartao.append(titulo, texto, acoes, aviso);
  raiz.append(cartao);
  // Tocar no cartão não arrasta o mapa nem conta como toque no fundo.
  cartao.addEventListener('pointerdown', (event) => event.stopPropagation());

  let atual = null;
  let enviando = false;
  let pausa = null;
  /** Pedidos já respondidos aqui: não voltam enquanto o snapshot não tira o pedido da Sessão. */
  const respondidos = new Set();

  async function decidir(decisao) {
    if (!atual || enviando) return;
    const { pedido } = atual;
    enviando = true;
    negar.disabled = true;
    permitir.disabled = true;
    aviso.textContent = 'Enviando…';
    try {
      await api.post(rotaDoPedido(pedido.id), { decision: decisao });
      respondidos.add(pedido.id);
      aviso.textContent = textosDoPedido(pedido)[decisao === 'allow' ? 'feito' : 'negado'];
      setTimeout(() => { if (atual?.pedido.id === pedido.id) cartao.hidden = true; }, SOME_DEPOIS_MS);
    } catch (error) {
      aviso.textContent = erroAoResponder(error);
      const morto = jaRespondido(error);
      if (morto) respondidos.add(pedido.id);
      negar.disabled = morto;
      permitir.disabled = morto;
    } finally {
      enviando = false;
    }
  }
  negar.addEventListener('click', () => decidir('deny'));
  permitir.addEventListener('click', () => decidir('allow'));

  return {
    /**
     * Mostra (ou atualiza) o cartão do pedido escolhido, junto do astro dele.
     * @param {ReturnType<import('./orbit.js').pedidoNoMapa>} escolha
     * @param {{ x: number, y: number, raio: number } | null} astro centro e raio do astro, em px do palco
     * @param {HTMLElement[]} [outros] os círculos, as pílulas e a barra do mapa, que o cartão tenta não cobrir
     */
    mostrar(escolha, astro, outros = []) {
      if (!escolha || !astro || respondidos.has(escolha.pedido.id)) {
        if (!enviando) cartao.hidden = true;
        return;
      }
      if (atual?.pedido.id !== escolha.pedido.id) {
        aviso.textContent = '';
        negar.disabled = true;
        permitir.disabled = true;
        clearTimeout(pausa);
        const { id } = escolha.pedido;
        pausa = setTimeout(() => {
          if (atual?.pedido.id !== id || enviando) return;
          negar.disabled = false;
          permitir.disabled = false;
        }, PAUSA_NA_TROCA_MS);
      }
      atual = escolha;
      titulo.textContent = escolha.titulo;
      texto.textContent = escolha.texto;
      negar.textContent = escolha.negar;
      permitir.textContent = escolha.permitir;
      cartao.setAttribute('aria-label', `Pedido de ${escolha.titulo}`);
      cartao.hidden = false;
      const palco = raiz.getBoundingClientRect();
      const caixas = outros.map((outro) => {
        const caixa = outro.getBoundingClientRect();
        return { left: caixa.left - palco.left, top: caixa.top - palco.top, right: caixa.right - palco.left, bottom: caixa.bottom - palco.top };
      });
      // As folgas da casca (orbit-view.js#fit lê as mesmas): o cartão não vai para baixo do trilho nem das pílulas.
      const estilo = getComputedStyle(raiz);
      const folga = (nome) => parseFloat(estilo.getPropertyValue(nome)) || 0;
      const area = { width: palco.width, height: palco.height, esquerda: folga('--mapa-folga-esquerda'), cima: folga('--mapa-folga-cima') };
      const { left, top } = lugarDoCartao(astro, cartao.getBoundingClientRect(), area, caixas);
      cartao.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
    },
  };
}
