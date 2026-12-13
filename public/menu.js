// Menu de vidro (quadro "Web · Quadros"): as visões, com a gota clara na visão aberta, que escorre até a nova
// quando o dono troca. Camada fina de DOM sobre navegacao.js, que decide a visão e o teclado.
import { VISOES, visaoPelaTecla } from './navegacao.js';
import { ICONES_DAS_VISOES as ICONES, icone } from './icone.js';

/**
 * @param {{ lista: HTMLElement, liquido: HTMLElement, inicial: string, aoEscolher: (id: string) => void }} opcoes
 *   lista: o <ul> das visões; liquido: a camada da gota (mesmo pai posicionado da lista).
 */
export function createMenu({ lista, liquido, inicial, aoEscolher }) {
  let atual = inicial;

  const botoes = new Map(VISOES.map((visao, i) => {
    // Uma seção nova (Trabalho) ganha o seu título dentro da mesma lista: a gota escorre por todas as visões.
    if (visao.secao && visao.secao !== VISOES[i - 1]?.secao) {
      const titulo = document.createElement('li');
      titulo.className = 'menu-rotulo menu-rotulo-dentro';
      titulo.setAttribute('role', 'presentation');
      titulo.textContent = visao.secao;
      lista.append(titulo);
    }
    const botao = document.createElement('button');
    botao.type = 'button';
    botao.className = 'menu-item';
    botao.dataset.visao = visao.id;
    // Nome sempre no DOM: no menu estreito (trilho) ele some da vista, mas segue como nome acessível e dica.
    const nome = document.createElement('span');
    nome.className = 'menu-item-nome';
    nome.textContent = visao.nome;
    botao.title = visao.nome;
    // A pílula de contagem (a Mesa: "sua vez"), escondida em zero; contar() a acende.
    const conta = document.createElement('span');
    conta.className = 'menu-item-conta';
    conta.hidden = true;
    botao.append(icone(ICONES[visao.icone]), nome, conta);
    const item = document.createElement('li');
    item.append(botao);
    lista.append(item);
    return [visao.id, botao];
  }));

  /**
   * Leva a gota (e a cor escura do texto) à visão aberta. Ela não segue o ponteiro: passar o mouse só clareia o
   * fundo do item (casca.css), e o foco do teclado aparece pelo contorno.
   */
  function pintarGota() {
    const alvo = botoes.get(atual);
    botoes.forEach((botao) => botao.toggleAttribute('data-gota', botao === alvo));
    if (!alvo) return;
    // As medidas vão para o pai posicionado, que a gota e o rastro leem.
    const caixa = liquido.parentElement.style;
    caixa.setProperty('--gota-x', `${alvo.offsetLeft}px`);
    caixa.setProperty('--gota-y', `${alvo.offsetTop}px`);
    caixa.setProperty('--gota-w', `${alvo.offsetWidth}px`);
    caixa.setProperty('--gota-h', `${alvo.offsetHeight}px`);
  }

  function marcar(id) {
    atual = id;
    botoes.forEach((botao, visao) => {
      const aberta = visao === id;
      if (aberta) botao.setAttribute('aria-current', 'page');
      else botao.removeAttribute('aria-current');
      // Um ponto de parada só no Tab: as setas andam dentro do menu.
      botao.tabIndex = aberta ? 0 : -1;
    });
    pintarGota();
  }

  lista.addEventListener('click', (event) => {
    const botao = event.target.closest('.menu-item');
    // A visão já aberta também chama: na página de um projeto, "Projetos" volta à lista.
    if (!botao) return;
    marcar(botao.dataset.visao);
    aoEscolher(atual);
  });
  lista.addEventListener('keydown', (event) => {
    const botao = event.target.closest('.menu-item');
    const destino = botao && visaoPelaTecla(botao.dataset.visao, event.key);
    if (!destino) return;
    event.preventDefault();
    botoes.get(destino).focus();
  });
  // O menu muda de forma (trilho, deitado no celular): a gota mede o item de novo.
  new ResizeObserver(pintarGota).observe(lista);

  marcar(atual);
  // A gota nasce no lugar; só depois de posta ela escorre (sem isso ela entraria deslizando do canto).
  requestAnimationFrame(() => liquido.parentElement.toggleAttribute('data-pronta', true));
  /** A pílula vermelha ao lado de uma visão (a Mesa: rascunhos esperando o seu OK); some em zero. */
  function contar(id, n) {
    const botao = botoes.get(id);
    const conta = botao?.querySelector('.menu-item-conta');
    if (!conta) return;
    conta.hidden = !(n > 0);
    conta.textContent = n > 0 ? String(n) : '';
    conta.title = `${n} sua vez`;
  }

  /** O ponto de alarme ao lado de uma visão (a Auditoria: há alarme aberto); o texto vai ao leitor de tela e à dica. */
  function alarmar(id, n) {
    const botao = botoes.get(id);
    if (!botao) return;
    let ponto = botao.querySelector('.menu-item-ponto');
    if (!(n > 0)) {
      ponto?.remove();
      botao.title = botao.querySelector('.menu-item-nome').textContent;
      return;
    }
    if (!ponto) {
      ponto = document.createElement('span');
      ponto.className = 'menu-item-ponto';
      botao.append(ponto);
    }
    const texto = n === 1 ? '1 alarme aberto' : `${n} alarmes abertos`;
    ponto.textContent = texto;
    botao.title = `${botao.querySelector('.menu-item-nome').textContent}: ${texto}`;
  }

  return { atual: () => atual, marcar, contar, alarmar };
}
