// O bloco Demanda da sessão de fora ligada a uma demanda (PR 4): o título, o estado, o projeto e Concluir, que
// conclui a demanda toda (como na sessão do motor). Sessão do motor e sessão de fora sem demanda escondem o bloco.
import { el } from './format.js';
import { pilulaDoEstado, rotaDaDemanda } from './modos.js';
import { rotaDoProjeto } from './projetos.js';

const $ = (id) => document.getElementById(id);

export function createLigada({ api, features, onDone }) {
  const bloco = $('ligada');
  const concluir = $('ligada-concluir');
  const retorno = $('ligada-retorno');
  let atual = null;

  concluir.addEventListener('click', async () => {
    if (!atual) return;
    concluir.disabled = true;
    try {
      await api.post(rotaDaDemanda(atual.id, 'concluir'));
      retorno.textContent = 'Demanda concluída.';
      onDone();
    } catch (error) {
      retorno.textContent = `Não deu: ${error.message}.`;
    } finally {
      concluir.disabled = false;
    }
  });

  return {
    /** `data`: o detalhe (GET /api/sessions/:id), com `demanda` e `estadoDemanda` da ligação (src/server.js#withLigacao). */
    fill(data) {
      const ligada = data.motor !== true && Boolean(data.demanda);
      bloco.hidden = !ligada;
      if (!ligada) return;
      atual = data.demanda;
      $('ligada-nome').textContent = data.demanda.titulo;
      const estado = pilulaDoEstado(data.estadoDemanda ? { estado: data.estadoDemanda } : null);
      const linha = $('ligada-linha');
      linha.replaceChildren(estado ? el('span', `motor-pilula estado-${data.estadoDemanda}`, estado) : '');
      if (data.projetoCadastrado) {
        const projeto = el('a', '', data.projetoCadastrado);
        projeto.href = rotaDoProjeto(data.projetoCadastrado);
        linha.append(' ', projeto);
      }
      concluir.hidden = !features().launch || data.estadoDemanda === 'concluida';
    },
    reset() {
      atual = null;
      bloco.hidden = true;
      retorno.textContent = '';
    },
  };
}
