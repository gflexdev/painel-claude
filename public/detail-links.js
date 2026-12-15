// Detalhe da sessão: Subagentes (ativos e os que já terminaram, em pílulas) e sessões ligadas (mãe e filhas).
import { SITUACOES, situacaoDe } from './aparencia.js';
import { el } from './format.js';
import { pilulaDoSubagente } from './detalhe-topo.js';

/** Uma pílula por Subagente, os ativos primeiro (quadro Web-Detalhe); a descrição fica no title. */
function agentPill(agent) {
  const pill = el('li', 'detalhe-pilula', pilulaDoSubagente(agent));
  pill.dataset.status = agent.status;
  pill.title = [agent.description, agent.status === 'done' ? '' : agent.detail].filter(Boolean).join(', ');
  return pill;
}

/** Preenche a linha de Subagentes; some quando a sessão não usou nenhum. */
export function fillAgents(section, list, agents = []) {
  section.hidden = agents.length === 0;
  const ordered = [...agents.filter((a) => a.status !== 'done'), ...agents.filter((a) => a.status === 'done')];
  list.replaceChildren(...ordered.map(agentPill));
}

const wrap = (node) => {
  const item = el('li');
  item.appendChild(node);
  return item;
};

function linkButton(prefix, session, onOpen) {
  const button = el('button', 'link-row');
  button.type = 'button';
  button.dataset.status = session.status;
  button.append(el('span', 'link-prefix', prefix), el('strong', '', session.name), el('small', '', SITUACOES[situacaoDe(session)].nome));
  button.addEventListener('click', () => onOpen(session.id, session));
  return button;
}

/** Mãe e filhas da sessão, a partir do snapshot; cada uma abre o próprio detalhe. */
export function fillLinks(section, list, session, sessions, onOpen) {
  const parent = session.parentId ? sessions.find((s) => s.id === session.parentId) : null;
  const children = sessions.filter((s) => s.parentId === session.id);
  const rows = [
    ...(parent ? [linkButton('↰ aberta por', parent, onOpen)] : []),
    ...(session.parentId && !parent ? [el('li', 'muted', '↰ aberta por outra sessão (fora do painel agora)')] : []),
    ...children.map((child) => linkButton('↳ abriu', child, onOpen)),
  ];
  // Sem nenhuma, o bloco diz que não há (coluna da direita, quadro Web-Sessao); a folha do celular o esconde.
  section.hidden = false;
  section.toggleAttribute('data-vazia', rows.length === 0);
  if (rows.length === 0) rows.push(el('li', 'muted', 'Nenhuma: esta Sessão não abriu filhas nem tem Sessões ligadas.'));
  list.replaceChildren(...rows.map((row) => (row.tagName === 'LI' ? row : wrap(row))));
}
