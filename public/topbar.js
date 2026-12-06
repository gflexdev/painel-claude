// Barra do topo: a Nova demanda (só com o ajuste ligado) e a janela das arquivadas, com a lista para desarquivar.
// Na tela larga a janela abre pela fila Arquivadas do menu (filas-menu.js); no celular, sem o menu, pelo botão
// "arq. N" do topo. A troca de visão é do menu (menu.js, navegacao.js); os contadores, do app.js (contadores.js).
// O antigo "⏱ N" (esconder as agendadas) virou a fila Agendadas.
import { rotaDaSessao } from './acoes.js';
import { SITUACOES, situacaoDe } from './aparencia.js';
import { el } from './format.js';

const $ = (id) => document.getElementById(id);

/**
 * @param {{ api: object, openDetail: (id: string) => void, onLaunch: () => void }} options
 */
export function createTopbar({ api, openDetail, onLaunch }) {
  const archivedButton = $('archived-button');
  const launchButton = $('launch-button');
  const archivedDialog = $('archived');
  const archivedList = $('archived-list');
  let latest = { sessions: [] };

  function renderArchived() {
    const archived = latest.sessions.filter((s) => s.archived);
    archivedList.replaceChildren(...archived.map((session) => {
      const item = el('li', 'archived-item');
      const open = el('button', 'archived-open');
      open.type = 'button';
      open.append(
        el('span', 'archived-name', session.name),
        el('span', 'archived-meta', [session.project, SITUACOES[situacaoDe(session)].nome].filter(Boolean).join(', ')),
      );
      open.addEventListener('click', () => { archivedDialog.close(); openDetail(session.id); });
      const back = el('button', 'archived-back', 'desarquivar');
      back.type = 'button';
      back.addEventListener('click', async () => {
        back.disabled = true;
        try {
          await api.post(rotaDaSessao(session.id, 'unarchive'));
        } catch (error) {
          back.disabled = false;
          back.textContent = `não deu (${error.message})`;
        }
      });
      item.append(open, back);
      return item;
    }));
    if (!archived.length) archivedList.append(el('li', 'muted', 'nenhuma sessão arquivada'));
  }

  function abrirArquivadas() {
    renderArchived();
    if (!archivedDialog.open) archivedDialog.showModal();
  }
  archivedButton.addEventListener('click', abrirArquivadas);
  archivedDialog.addEventListener('click', (event) => { if (event.target === archivedDialog) archivedDialog.close(); });
  launchButton.addEventListener('click', onLaunch);

  return {
    abrirArquivadas,
    /** Novo snapshot: o "arq. N" do celular e a Nova demanda conforme o ajuste. */
    update(snapshot) {
      latest = snapshot;
      const archived = snapshot.sessions.filter((s) => s.archived).length;
      archivedButton.hidden = archived === 0;
      // No celular a palavra encurta para "arq." (mobile.css esconde a longa).
      archivedButton.replaceChildren(el('span', 'long', 'arquivadas '), el('span', 'short', 'arq. '), String(archived));
      archivedButton.setAttribute('aria-label', `${archived} ${archived === 1 ? 'sessão arquivada' : 'sessões arquivadas'} no painel`);
      launchButton.hidden = snapshot.features?.launch !== true;
      if (archivedDialog.open) renderArchived();
    },
  };
}
