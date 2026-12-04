// Barra do topo: "⏱ N" para mostrar ou esconder as sessões de tarefas agendadas, "arquivadas N" com a lista para
// desarquivar e a Nova sessão (só com o ajuste ligado). Agendadas vale por aparelho. A troca de visão saiu para o
// menu de vidro (menu.js, navegacao.js); os contadores são do app.js (contadores.js).
import { SITUACOES, situacaoDe } from './aparencia.js';
import { el } from './format.js';
import { readPref, writePref } from './prefs.js';

const SCHEDULED_KEY = 'painel-claude-mostrar-agendadas';
const $ = (id) => document.getElementById(id);

/**
 * @param {{ api: object, onChange: () => void, openDetail: (id: string, session: object) => void, onLaunch: () => void }} options
 */
export function createTopbar({ api, onChange, openDetail, onLaunch }) {
  const scheduledButton = $('scheduled-button');
  const archivedButton = $('archived-button');
  const launchButton = $('launch-button');
  const archivedDialog = $('archived');
  const archivedList = $('archived-list');
  let showScheduled = readPref(SCHEDULED_KEY, true) !== false;
  let latest = { sessions: [] };

  function renderArchived() {
    const archived = latest.sessions.filter((s) => s.archived);
    archivedList.replaceChildren(...archived.map((session) => {
      const item = el('li', 'archived-item');
      const open = el('button', 'archived-open');
      open.type = 'button';
      open.append(
        el('span', 'archived-name', session.name),
        el('span', 'archived-meta', [session.project, SITUACOES[situacaoDe(session)].nome].filter(Boolean).join(' · ')),
      );
      open.addEventListener('click', () => { archivedDialog.close(); openDetail(session.id, session); });
      const back = el('button', 'archived-back', 'desarquivar');
      back.type = 'button';
      back.addEventListener('click', async () => {
        back.disabled = true;
        try {
          await api.post(`/api/sessions/${encodeURIComponent(session.id)}/unarchive`);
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

  scheduledButton.addEventListener('click', () => {
    showScheduled = !showScheduled;
    writePref(SCHEDULED_KEY, showScheduled);
    onChange();
  });
  archivedButton.addEventListener('click', () => {
    renderArchived();
    if (!archivedDialog.open) archivedDialog.showModal();
  });
  archivedDialog.addEventListener('click', (event) => { if (event.target === archivedDialog) archivedDialog.close(); });
  launchButton.addEventListener('click', onLaunch);

  return {
    showScheduled: () => showScheduled,
    /** Novo snapshot: contadores dos botões e o "+" conforme o ajuste. */
    update(snapshot) {
      latest = snapshot;
      const scheduled = snapshot.sessions.filter((s) => s.scheduled).length;
      scheduledButton.hidden = scheduled === 0;
      scheduledButton.textContent = `⏱ ${scheduled}`;
      scheduledButton.setAttribute('aria-pressed', String(showScheduled));
      scheduledButton.setAttribute('aria-label', `${scheduled} ${scheduled === 1 ? 'sessão' : 'sessões'} de tarefa agendada: ${showScheduled ? 'mostrando (toque para esconder)' : 'escondidas (toque para mostrar)'}`);
      scheduledButton.title = showScheduled ? 'Esconder as sessões de tarefas agendadas' : 'Mostrar as sessões de tarefas agendadas';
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
