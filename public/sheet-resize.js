// As folhas de baixo do celular que se arrastam (#58): a família e a Carga.
import { movimentoReduzido } from './movimento.js';

/*
 * Folhas de baixo do celular (#58): família e Carga. A folha tem duas alturas, a metade
 * (a lista continua à vista em cima) e a inteira; arrastar pela alça e soltar leva à mais perto, e um puxão rápido
 * desce um degrau (da inteira para a metade, da metade fecha) ou abre inteira.
 */

/** Quanto fica de fora em cima com a folha inteira, por tipo (quadro Cel-Maquinas; o resto, 56). */
const TOPO_DA_FOLHA = Object.freeze({ carga: 120, familia: 56 });
/** A Carga abre inteira: é para agir nela. A família abre pela metade. */
const ABRE_INTEIRA = Object.freeze(new Set(['carga']));
const METADE = 0.6;
/** Tela baixa (celular deitado, 320×640): a metade não mostra o corpo da folha, então ela abre inteira. */
const TELA_BAIXA = 700;
/** px/ms: mais rápido que isto o dedo jogou a folha, e ela segue o puxão em vez de ir para a mais perto. */
const PUXAO = 0.5;
/** A metade só vale como parada se a folha inteira for bem maior que ela. */
const FOLGA_DA_METADE = 48;

/** As duas alturas da folha (px) numa tela de `tela` px de altura, e com qual ela abre. */
export function alturasDaFolha({ tipo, tela }) {
  const topo = TOPO_DA_FOLHA[tipo] ?? TOPO_DA_FOLHA.familia;
  return {
    meia: Math.round(tela * METADE),
    cheia: tela - topo,
    inicial: ABRE_INTEIRA.has(tipo) || tela < TELA_BAIXA ? 'cheia' : 'meia',
  };
}

/**
 * Onde a folha para quando o dedo solta.
 * @param {{ visivel: number, meia: number, cheia: number, velocidade: number }} soltura `visivel` é a altura à
 *   vista agora; `cheia` é a altura real da folha inteira (curta, se o conteúdo for curto); velocidade em px/ms,
 *   positiva para baixo.
 * @returns {'fechar' | 'meia' | 'cheia'}
 */
export function soltarFolha({ visivel, meia, cheia, velocidade }) {
  const paradas = [{ nome: 'fechar', altura: 0 }];
  if (meia < cheia - FOLGA_DA_METADE) paradas.push({ nome: 'meia', altura: meia });
  paradas.push({ nome: 'cheia', altura: cheia });
  if (velocidade > PUXAO) return [...paradas].reverse().find((p) => p.altura < visivel - 1)?.nome ?? 'fechar';
  if (velocidade < -PUXAO) return paradas.find((p) => p.altura > visivel + 1)?.nome ?? 'cheia';
  return paradas.reduce((perto, p) => (Math.abs(p.altura - visivel) < Math.abs(perto.altura - visivel) ? p : perto)).nome;
}

/** Abaixo disto o dedo só tocou (na alça, toque troca de metade para inteira). */
const ARRASTE_MINIMO = 6;
/** A velocidade da soltura é medida nos últimos tantos ms do arraste. */
const JANELA_DA_VELOCIDADE = 90;
/** O mesmo tempo do --cb-normal: a folha desliza até a parada e só então fecha. */
const DESLIZE_MS = 300;
/** O que se toca dentro da alça sem arrastar (o fechar do cabeçalho, por exemplo). */
const NAO_ARRASTA = 'a, input, textarea, select, button:not(.sheet-grip)';

/**
 * Folha de baixo que se arrasta (#58). A folha é o próprio <dialog>; as alças são a barrinha (`.sheet-grip`, um
 * botão: tocar troca de metade para inteira) e o cabeçalho. Só arrasta enquanto `midia` vale: no largo o mesmo
 * dialog é painel lateral ou janela. A altura vai em --folha-altura e o arraste em --folha-y (só transform).
 * @param {{ folha: HTMLDialogElement, alcas: HTMLElement[], midia?: string, aoFechar?: () => void }} opcoes
 * @returns {{ abrir(tipo: string): void }}
 */
export function setupSheetDrag({ folha, alcas, midia = 'all', aoFechar = () => folha.close() }) {
  const comoFolha = window.matchMedia(midia);
  const grip = alcas.find((a) => a.classList.contains('sheet-grip'));
  let tipo = 'familia';
  let parada = 'meia';
  let gesto = null;
  let acabouDeArrastar = false;

  const alturas = () => alturasDaFolha({ tipo, tela: window.innerHeight });
  const altura = () => folha.getBoundingClientRect().height;
  const mover = (y) => folha.style.setProperty('--folha-y', `${Math.round(y)}px`);

  function aplicar() {
    const { meia, cheia } = alturas();
    folha.style.setProperty('--folha-altura', `${parada === 'meia' ? meia : cheia}px`);
    folha.dataset.parada = parada;
    grip?.setAttribute('aria-expanded', String(parada === 'cheia'));
    grip?.setAttribute('aria-label', parada === 'cheia' ? 'Diminuir a folha' : 'Aumentar a folha');
  }

  /** Leva a folha à parada deslizando de onde ela está à vista (sem animar a altura: só o transform). */
  function deslizarAte(nova, visivelAntes) {
    folha.dataset.arrastando = '';
    parada = nova;
    aplicar();
    mover(Math.max(0, altura() - visivelAntes));
    void folha.offsetHeight;
    delete folha.dataset.arrastando;
    mover(0);
  }

  function fecharDeslizando(alturaCheia) {
    delete folha.dataset.arrastando;
    mover(alturaCheia);
    setTimeout(() => { if (folha.open) aoFechar(); }, movimentoReduzido() ? 0 : DESLIZE_MS);
  }

  function comecar(event) {
    if (!comoFolha.matches || !folha.open || event.button !== 0 || event.target.closest(NAO_ARRASTA)) return;
    gesto = { id: event.pointerId, alca: event.currentTarget, y0: event.clientY, amostras: [], arrastando: false };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function arrastar(event) {
    if (!gesto || event.pointerId !== gesto.id) return;
    const dy = event.clientY - gesto.y0;
    if (!gesto.arrastando) {
      if (Math.abs(dy) < ARRASTE_MINIMO) return;
      // Começou: a folha cresce até a inteira e desce o que cresceu, para nada pular; daí em diante é só transform.
      const antes = altura();
      folha.dataset.arrastando = '';
      folha.style.setProperty('--folha-altura', `${alturas().cheia}px`);
      gesto.cheia = altura();
      gesto.base = gesto.cheia - antes;
      gesto.arrastando = true;
    }
    gesto.y = Math.min(Math.max(gesto.base + dy, 0), gesto.cheia);
    gesto.amostras = [...gesto.amostras.filter((a) => event.timeStamp - a.t < JANELA_DA_VELOCIDADE), { y: event.clientY, t: event.timeStamp }];
    mover(gesto.y);
  }

  function soltar(event) {
    if (!gesto || event.pointerId !== gesto.id) return;
    const feito = gesto;
    gesto = null;
    if (feito.alca.hasPointerCapture(event.pointerId)) feito.alca.releasePointerCapture(event.pointerId);
    if (!feito.arrastando) return;
    acabouDeArrastar = true;
    setTimeout(() => { acabouDeArrastar = false; }, 0);
    const visivel = feito.cheia - feito.y;
    if (event.type === 'pointercancel') {
      deslizarAte(parada, visivel);
      return;
    }
    const [primeira] = feito.amostras;
    const ultima = feito.amostras.at(-1);
    const velocidade = primeira && ultima.t > primeira.t ? (ultima.y - primeira.y) / (ultima.t - primeira.t) : 0;
    const destino = soltarFolha({ visivel, meia: alturas().meia, cheia: feito.cheia, velocidade });
    if (destino === 'fechar') fecharDeslizando(feito.cheia);
    else deslizarAte(destino, visivel);
  }

  alcas.forEach((alca) => {
    alca.addEventListener('pointerdown', comecar);
    alca.addEventListener('pointermove', arrastar);
    alca.addEventListener('pointerup', soltar);
    alca.addEventListener('pointercancel', soltar);
  });
  grip?.addEventListener('click', () => {
    if (acabouDeArrastar || !folha.open) return;
    deslizarAte(parada === 'cheia' ? 'meia' : 'cheia', altura());
  });
  folha.addEventListener('close', () => {
    delete folha.dataset.arrastando;
    mover(0);
  });
  window.addEventListener('resize', aplicar);

  return {
    /** Abre na altura do tipo (a Carga inteira, a família pela metade). */
    abrir(novo) {
      tipo = novo;
      parada = alturas().inicial;
      mover(0);
      aplicar();
    },
  };
}
