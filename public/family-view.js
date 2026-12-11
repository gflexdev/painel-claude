// A família aberta nos Quadros: fechada ela é um cartão só (tiles.js); tocada, abre no lugar um bloco com a
// principal, o fio até as filhas e o cartão de cada filha.
import { el, marcaNova } from './format.js';
import { fraseDaFamilia } from './cartao.js';

/** Bloco da família aberta: cabeçalho (nome, frase, fechar), a principal, o fio e as filhas. */
export function createFamilyBlock(onClose) {
  const section = marcaNova(el('section', 'family-open'));
  const head = el('header', 'family-head');
  const title = el('h3', 'family-title');
  const resumo = el('span', 'family-alert');
  const close = el('button', 'family-close', 'Fechar a família');
  close.type = 'button';
  close.addEventListener('click', onClose);
  head.append(title, resumo, close);
  const body = el('div', 'family-body');
  const rootSlot = el('div', 'family-root');
  const link = el('span', 'family-link');
  link.setAttribute('aria-hidden', 'true');
  const kids = el('div', 'family-kids');
  body.append(rootSlot, link, kids);
  section.append(head, body);

  return {
    section,
    rootSlot,
    kids,
    /** @param {{ session: object }[]} members a principal primeiro, como groupFamilies devolve */
    update(members) {
      const root = members[0].session;
      section.setAttribute('aria-label', `Família de ${root.name}, aberta`);
      title.textContent = root.name;
      resumo.textContent = fraseDaFamilia(members);
      section.toggleAttribute('data-waiting', members.slice(1).some(({ session }) => session.status === 'waiting'));
    },
  };
}
