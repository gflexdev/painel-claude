// A janela Ligar (quadro Ligar do PR 4): liga uma sessão aberta fora do painel a uma demanda aberta do projeto, ou
// cria a demanda com ela (sem abrir sessão nova). O servidor confere tudo de novo (src/projetos-rotas.js).
import { fecharAoTocarFora } from './fechar-fora.js';
import { el } from './format.js';
import { cabecaDeLigar, chipDoEstado } from './projetos.js';

const $ = (id) => document.getElementById(id);
const NOME = 'ligar-demanda';

function opcaoDaDemanda(d) {
  const rotulo = el('label', 'ligar-opcao');
  const radio = el('input');
  radio.type = 'radio';
  radio.name = NOME;
  radio.value = d.id;
  const texto = el('span', 'ligar-opcao-texto');
  const { classe, texto: estado } = chipDoEstado(d.estado, d.entregaNova);
  texto.append(el('span', 'ligar-opcao-titulo', d.titulo), el('span', `projeto-chip ${classe}`, estado));
  rotulo.append(radio, texto);
  return rotulo;
}

export function createLigar({ api }) {
  const dialog = $('ligar');
  const form = $('ligar-form');
  const lista = $('ligar-lista');
  const nova = $('ligar-nova');
  const titulo = $('ligar-titulo');
  const erro = $('ligar-erro');
  const ok = $('ligar-ok');
  let atual = null;

  const mostrarErro = (texto) => { erro.textContent = texto; erro.hidden = !texto; };
  titulo.addEventListener('input', () => { nova.checked = true; });
  $('ligar-cancelar').addEventListener('click', () => dialog.close());
  // O título da demanda nova mexido (ou ligando): o fundo e o Esc não fecham; abrir de novo voltaria ao nome da sessão.
  fecharAoTocarFora(dialog, { podeFechar: () => !ok.disabled && titulo.value === (atual?.sessao.nome ?? titulo.value) });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!atual) return;
    const escolhida = form.querySelector(`input[name="${NOME}"]:checked`);
    const corpo = escolhida === nova ? { nova: { titulo: titulo.value.trim() } } : { demandaId: escolhida?.value };
    ok.disabled = true;
    try {
      await api.post(`/api/ligacoes/${encodeURIComponent(atual.sessao.id)}`, corpo);
      dialog.close();
      atual.aoLigar();
    } catch (error) {
      mostrarErro(`Não deu para ligar: ${error.message}.`);
    } finally {
      ok.disabled = false;
    }
  });

  return {
    /** sessao: a da página do projeto; demandas: as abertas do projeto; aoLigar: recarrega a página. */
    open({ sessao, projeto, demandas, aoLigar }) {
      atual = { sessao, aoLigar };
      $('ligar-cabeca').textContent = cabecaDeLigar(sessao, projeto);
      $('ligar-nome').textContent = sessao.nome;
      lista.replaceChildren(...demandas.map(opcaoDaDemanda));
      titulo.value = sessao.nome;
      (lista.querySelector('input') ?? nova).checked = true;
      mostrarErro('');
      if (!dialog.open) dialog.showModal();
    },
  };
}
