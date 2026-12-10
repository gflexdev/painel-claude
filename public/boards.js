// Um quadro de projeto nos Quadros (quadro "Web · Quadros"): o ponto na cor do projeto, o nome, "2 sessões" (ou
// "1 família, 3 sessões") e, à direita, os contadores na cor de cada Situação; embaixo, os cartões. O nome leva à
// página do projeto (PR 4); tocar no ponto recolhe o quadro (fica só uma barrinha por Sessão); o pino o fixa no começo. Seta e pino só aparecem ao passar o
// ponteiro ou com foco, e sempre quando estão ligados.
import { SITUACOES, situacaoDe } from './aparencia.js';
import { el, pintarSituacao } from './format.js';
import { totalDoQuadro } from './groups.js';
import { rotaDoProjeto } from './projetos.js';

const MAX_BARS = 10;

/**
 * @param {string} key chave do quadro (máquina + projeto)
 * @param {{ onToggle: (key: string) => void, onPin: (key: string) => void }} handlers
 */
export function createBoard(key, { onToggle, onPin }) {
  const section = el('section', 'group');
  const bar = el('div', 'group-bar');
  const title = el('h2', 'group-titulo');
  const head = el('button', 'group-head');
  head.type = 'button';
  const ponto = el('span', 'group-ponto');
  ponto.setAttribute('aria-hidden', 'true');
  const nome = el('a', 'group-name');
  const chevron = el('span', 'group-chevron');
  chevron.setAttribute('aria-hidden', 'true');
  head.append(ponto, chevron);
  title.append(head, nome);
  const machine = el('span', 'machine');
  const total = el('span', 'group-total');
  const bars = el('span', 'group-bars');
  bars.setAttribute('aria-hidden', 'true');
  const counts = el('span', 'group-counts');
  const pin = el('button', 'group-pin');
  pin.type = 'button';
  pin.append(el('span', 'group-pin-mark', '⌖'));
  bar.append(title, machine, total, bars, counts, pin);
  const body = el('div', 'group-grid');
  section.append(bar, body);
  head.addEventListener('click', () => onToggle(key));
  pin.addEventListener('click', () => onPin(key));

  return {
    section,
    body,
    /**
     * @param {{ label, machine, cor, items, sessions, contagens }} group de groupItems (cor: a do projeto, do servidor)
     * @param {{ collapsed: boolean, pinned: boolean, wide: boolean }} state
     */
    update(group, { collapsed, pinned, wide }) {
      section.toggleAttribute('data-collapsed', collapsed);
      section.toggleAttribute('data-wide', wide);
      section.toggleAttribute('data-waiting', group.sessions.some((s) => situacaoDe(s) === 'esperando'));
      section.toggleAttribute('data-pinned', pinned);
      section.dataset.cor = String(group.cor ?? 1);
      section.setAttribute('aria-label', `Quadro ${group.label}${collapsed ? ', recolhido' : ''}`);
      head.setAttribute('aria-expanded', String(!collapsed));
      head.title = collapsed ? 'Mostrar as sessões' : 'Recolher o quadro';
      head.setAttribute('aria-label', collapsed ? `Mostrar as sessões de ${group.label}` : `Recolher ${group.label}`);
      pin.setAttribute('aria-pressed', String(pinned));
      pin.setAttribute('aria-label', pinned ? `Soltar ${group.label} do começo` : `Fixar ${group.label} no começo`);
      pin.title = pinned ? 'Soltar do começo' : 'Fixar no começo';
      nome.textContent = group.label;
      // Sem projeto cadastrado não há página: o <a> sem href é só texto. O grupo segue sendo a pasta.
      const projeto = group.sessions[0]?.projetoCadastrado;
      if (projeto) nome.href = rotaDoProjeto(projeto);
      else nome.removeAttribute('href');
      machine.hidden = !group.machine;
      machine.textContent = group.machine;
      total.textContent = totalDoQuadro({ familias: group.items.filter((i) => i.familia).length, sessoes: group.sessions.length });
      bars.hidden = !collapsed;
      bars.replaceChildren(...(collapsed ? group.sessions.slice(0, MAX_BARS).map((s) => {
        const barra = el('span', 'group-barra');
        pintarSituacao(barra, SITUACOES[situacaoDe(s)]);
        return barra;
      }) : []));
      counts.replaceChildren(...group.contagens.map(({ situacao, texto }) => {
        const chip = el('span', 'group-count', texto);
        chip.dataset.situacao = situacao;
        pintarSituacao(chip, SITUACOES[situacao]);
        return chip;
      }));
      body.hidden = collapsed;
    },
  };
}
