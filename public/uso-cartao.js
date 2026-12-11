// Desenha o cartão "Uso do plano" no menu (#55) a partir do que uso-plano.js calcula. Só DOM, sem conta.
import { el } from './format.js';
import { cartaoDoUso } from './uso-plano.js';

/** Barra fina com o quanto já foi e o risco do ritmo ideal (onde estaria para fechar em 100% no reset). */
function barra(usado, ideal) {
  const trilho = el('span', 'uso-barra');
  trilho.setAttribute('aria-hidden', 'true');
  const cheio = el('span', 'uso-cheio');
  cheio.style.setProperty('--fracao', String(Math.min(1, Math.max(0, usado / 100))));
  trilho.append(cheio);
  if (ideal !== null && ideal !== undefined) {
    const ritmo = el('span', 'uso-ritmo');
    ritmo.style.setProperty('--ideal', `${ideal}%`);
    trilho.append(ritmo);
  }
  return trilho;
}

function nomeDaJanela(janela) {
  const nome = el('span', 'uso-nome');
  const longo = el('span', 'uso-nome-longo', janela.nome);
  // As formas curtas (trilho, celular) são só para os olhos: o leitor de tela lê a longa, escondida só da vista.
  const curto = el('span', 'uso-nome-curto', janela.curto);
  const celular = el('span', 'uso-nome-celular', janela.noCelular);
  curto.setAttribute('aria-hidden', 'true');
  celular.setAttribute('aria-hidden', 'true');
  nome.append(longo, curto, celular);
  return nome;
}

function linhaDaJanela(janela) {
  const li = el('li', 'uso-janela');
  li.dataset.tom = janela.tom;
  const topo = el('div', 'uso-linha');
  topo.append(nomeDaJanela(janela), el('b', 'uso-pct', janela.pct));
  li.append(topo, barra(janela.usado, janela.ideal), el('p', 'uso-nota', janela.nota));
  return li;
}

function blocoDosModelos(porModelo) {
  const bloco = el('div', 'uso-modelos');
  const lista = el('ul', 'uso-modelos-lista');
  lista.append(...porModelo.modelos.map((modelo) => {
    const li = el('li', 'uso-modelo');
    li.append(el('span', 'uso-modelo-nome', modelo.nome), el('b', 'uso-pct', modelo.pct), barra(modelo.usado, null));
    return li;
  }));
  bloco.append(el('p', 'uso-subtitulo', 'Limite por modelo'), lista);
  if (porModelo.nota) bloco.append(el('p', 'uso-nota', porModelo.nota));
  return bloco;
}

/** O aviso em âmbar; o que vem entre crases (o comando a rodar no Mac) vira código. */
function aviso(texto) {
  const p = el('p', 'uso-aviso');
  const frase = el('span');
  frase.append(...texto.split('`').map((parte, i) => (i % 2 ? el('code', null, parte) : parte)));
  p.append(frase);
  return p;
}

/** Redesenha o cartão; ele some quando o servidor ainda não recebeu nenhum uso. */
export function renderUso(container, usage, agora) {
  const cartao = cartaoDoUso(usage, agora);
  container.hidden = !cartao.visivel;
  if (!cartao.visivel) return container.replaceChildren();
  const janelas = el('ul', 'uso-janelas');
  janelas.append(...cartao.janelas.map(linhaDaJanela));
  const titulo = el('h2', 'uso-titulo', 'Uso do plano');
  titulo.id = 'uso-titulo';
  container.replaceChildren(
    titulo,
    janelas,
    ...(cartao.porModelo ? [blocoDosModelos(cartao.porModelo)] : []),
    ...(cartao.aviso ? [aviso(cartao.aviso)] : []),
    ...(cartao.atualizado ? [el('p', 'uso-atualizado', cartao.atualizado)] : []),
  );
}
