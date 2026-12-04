// O núcleo do Mapa desenhado num canvas 2D: os pontos de nucleo.js, cada um um grão com brilho, cintilando.
// Para de animar quando o Mapa sai da tela, quando a aba fica escondida e com movimento reduzido (aí fica num
// quadro parado). O brilho de cada cor é desenhado uma vez numa folhinha e carimbado, para o celular aguentar.
import { CORE_RADIUS } from './orbit.js';
import { brilhoDoPonto, deveAnimar, pontosDoNucleo, resumoDoNucleo } from './nucleo.js';
import { el } from './format.js';

/** Margem em volta do raio do núcleo para o brilho dos grãos da borda não ser cortado (px do mapa). */
const MARGEM = 8;
const LADO = 2 * (CORE_RADIUS + MARGEM);
/** O cintilar é lento (períodos de 2 a 6 s): 30 quadros por segundo bastam e poupam a bateria. */
const INTERVALO_MS = 1000 / 30;
/** Folga para um quadro de 60 Hz que chega um tico antes não pular a vez (senão cai para 20 por segundo). */
const FOLGA_MS = 4;
/** Densidade máxima do canvas: acima disso o celular paga sem ganho visível. */
const DENSIDADE_MAX = 2;
/** Folhinha de cada cor: o grão sólido no meio e o brilho em volta, `RAIO_DA_FOLHA` vezes o raio do grão. */
const RAIO_DA_FOLHA = 4;
const GRAO_NA_FOLHA = 8;

/** Desenha (uma vez por cor) o grão com o brilho em volta, para carimbar com drawImage. */
function folhaDaCor(cor, doc) {
  const lado = 2 * GRAO_NA_FOLHA * RAIO_DA_FOLHA;
  const folha = doc.createElement('canvas');
  folha.width = lado;
  folha.height = lado;
  const ctx = folha.getContext('2d');
  const meio = lado / 2;
  const brilho = ctx.createRadialGradient(meio, meio, 0, meio, meio, meio);
  brilho.addColorStop(0, cor);
  brilho.addColorStop(1 / RAIO_DA_FOLHA, cor);
  brilho.addColorStop(1.6 / RAIO_DA_FOLHA, `${cor}55`);
  brilho.addColorStop(1, `${cor}00`);
  ctx.fillStyle = brilho;
  ctx.fillRect(0, 0, lado, lado);
  return folha;
}

/**
 * @param {{ raiz: HTMLElement }} options o elemento do núcleo dentro do mundo do Mapa (centro em 0, 0)
 */
export function createNucleo({ raiz, doc = document, win = window }) {
  const brilho = el('div', 'nucleo-brilho');
  const canvas = doc.createElement('canvas');
  canvas.className = 'nucleo-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.width = `${LADO}px`;
  canvas.style.height = `${LADO}px`;
  const legenda = el('span', 'nucleo-legenda');
  raiz.append(brilho, canvas, legenda);
  const ctx = canvas.getContext('2d');
  const reduzido = win.matchMedia('(prefers-reduced-motion: reduce)');
  const folhas = new Map();
  let pontos = [];
  let assinatura = null;
  let naTela = false;
  let pedido = 0;
  let ultimo = -Infinity;

  const folha = (cor) => {
    if (!folhas.has(cor)) folhas.set(cor, folhaDaCor(cor, doc));
    return folhas.get(cor);
  };

  function ajustarDensidade() {
    const densidade = Math.min(win.devicePixelRatio || 1, DENSIDADE_MAX);
    const lado = Math.round(LADO * densidade);
    if (canvas.width !== lado) {
      canvas.width = lado;
      canvas.height = lado;
    }
    ctx.setTransform(densidade, 0, 0, densidade, LADO * densidade / 2, LADO * densidade / 2);
  }

  /** Um quadro: `t` em ms; sem `t`, o quadro parado (cada grão no brilho do instante zero). */
  function desenhar(t = 0) {
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.restore();
    ctx.globalCompositeOperation = 'lighter';
    for (const ponto of pontos) {
      const tamanho = 2 * ponto.r * RAIO_DA_FOLHA * 1.6;
      ctx.globalAlpha = brilhoDoPonto(ponto, t);
      ctx.drawImage(folha(ponto.cor), ponto.x - tamanho / 2, ponto.y - tamanho / 2, tamanho, tamanho);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  function quadro(agora) {
    pedido = win.requestAnimationFrame(quadro);
    if (agora - ultimo < INTERVALO_MS - FOLGA_MS) return;
    ultimo = agora;
    desenhar(agora);
  }

  /** Liga ou desliga o laço conforme dá para ver; parado, deixa um quadro fixo na tela. */
  function atualizar() {
    const anima = deveAnimar({ naTela, abaEscondida: doc.hidden, movimentoReduzido: reduzido.matches });
    if (anima && !pedido) {
      ultimo = -Infinity;
      pedido = win.requestAnimationFrame(quadro);
    }
    if (!anima && pedido) {
      win.cancelAnimationFrame(pedido);
      pedido = 0;
    }
    if (!anima && naTela) desenhar();
  }
  doc.addEventListener('visibilitychange', atualizar);
  reduzido.addEventListener('change', atualizar);

  return {
    /** Põe o núcleo na tela com as Sessões que o Mapa mostra (só refaz os pontos quando as cores mudam). */
    mostrar(sessoes) {
      const novos = pontosDoNucleo(sessoes);
      const nova = novos.map((p) => p.cor).join();
      if (nova !== assinatura) {
        pontos = novos;
        assinatura = nova;
      }
      legenda.textContent = resumoDoNucleo(sessoes);
      raiz.setAttribute('aria-label', `Núcleo: ${legenda.textContent}`);
      naTela = true;
      ajustarDensidade();
      atualizar();
      if (!pedido) desenhar();
    },
    /** O Mapa saiu da tela: para o laço. */
    pausar() {
      naTela = false;
      atualizar();
    },
  };
}
