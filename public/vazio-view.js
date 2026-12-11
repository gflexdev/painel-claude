// O palco sem sessão (DOM): o loop (ou a arte parada, com movimento reduzido), o título, o texto e a ação.
// O que mostrar vem de vazio.js; aqui só se desenha, sem recomeçar o loop quando só o texto muda.
import { SITUACOES } from './aparencia.js';
import { movimentoReduzido } from './movimento.js';
import { pintarSituacao } from './format.js';
import { midiaDoPalco } from './vazio.js';

const REDUZIDO = '(prefers-reduced-motion: reduce)';

/**
 * @param {{ raiz: HTMLElement, aoAgir: () => void }} opcoes raiz = a seção do palco (index.html, #empty);
 *   aoAgir = o botão da ação (Nova demanda)
 * @returns {{ mostrar: (estado: string | null, texto?: { titulo: string, texto: string, acao: string | null }) => void }}
 */
export function createPalcoVazio({ raiz, aoAgir }) {
  const midia = raiz.querySelector('.vazio-midia');
  const titulo = raiz.querySelector('.vazio-titulo');
  const texto = raiz.querySelector('.vazio-texto');
  const acao = raiz.querySelector('.vazio-acao');
  const movimento = window.matchMedia?.(REDUZIDO);
  let ultimo = null;
  let fonte = '';

  acao.addEventListener('click', () => aoAgir());

  /** Troca o vídeo (ou a imagem) só quando o arquivo muda: o loop segue de onde estava. */
  function pintarMidia(estado) {
    const escolhida = midiaDoPalco(estado, { movimentoReduzido: movimentoReduzido() });
    if (!escolhida) return;
    pintarSituacao(raiz, SITUACOES[escolhida.situacao]);
    const nova = escolhida.video ?? escolhida.imagem;
    if (nova === fonte) return;
    fonte = nova;
    const no = escolhida.video ? document.createElement('video') : document.createElement('img');
    if (escolhida.video) {
      Object.assign(no, { src: escolhida.video, poster: escolhida.imagem, autoplay: true, loop: true, muted: true, playsInline: true });
      // O atributo também: o Safari só deixa tocar sozinho o vídeo que já nasce mudo.
      no.setAttribute('muted', '');
      no.setAttribute('aria-hidden', 'true');
    } else {
      Object.assign(no, { src: escolhida.imagem, alt: '' });
    }
    no.className = 'vazio-loop';
    midia.replaceChildren(no);
  }

  function mostrar(estado, conteudo) {
    ultimo = estado;
    raiz.hidden = !estado;
    const video = midia.querySelector('video');
    if (!estado) {
      // Escondido, o loop não gasta a bateria; volta de onde parou quando o palco esvaziar de novo.
      video?.pause();
      delete document.body.dataset.palco;
      return;
    }
    document.body.dataset.palco = estado;
    raiz.dataset.estado = estado;
    pintarMidia(estado);
    const tocando = midia.querySelector('video');
    if (tocando?.paused) tocando.play().catch(() => { /* o navegador não deixou tocar sozinho: fica o pôster */ });
    titulo.textContent = conteudo.titulo;
    texto.textContent = conteudo.texto;
    acao.hidden = !conteudo.acao;
    acao.textContent = conteudo.acao ?? '';
  }

  // Ligou ou desligou "reduzir movimento" com a página aberta: troca o loop pela arte (ou volta).
  movimento?.addEventListener?.('change', () => { if (ultimo) pintarMidia(ultimo); });
  window.addEventListener('painel-movimento', () => { if (ultimo) pintarMidia(ultimo); });

  return { mostrar };
}
