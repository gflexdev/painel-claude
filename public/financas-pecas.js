// As peças de DOM que as áreas de Finanças repetiam: o id novo (para o aria-labelledby) e o grupo de botões de alternar
// (`aria-pressed`, um de cada vez: os lados e os dias do caixa, os cartões, o lado dos Gastos no celular).
import { el } from './format.js';

let contagem = 0;
/** Um id único na página, com o prefixo. */
export const novoId = (prefixo) => `${prefixo}-${++contagem}`;

/**
 * O grupo de botões de alternar: `opcoes` [{ id, nome }], o `atual` com aria-pressed="true", o data-foco
 * `<foco>:<id>` (a repintura devolve o foco ao mesmo botão) e `escolher(id)` só quando muda.
 */
export function grupoDeAlternar({ classe, rotulo, opcoes, atual, foco, escolher }) {
  const grupo = el('div', classe);
  grupo.setAttribute('role', 'group');
  grupo.setAttribute('aria-label', rotulo);
  grupo.append(...opcoes.map(({ id, nome }) => {
    const botao = el('button', '', nome);
    botao.type = 'button';
    botao.dataset.foco = `${foco}:${id}`;
    botao.setAttribute('aria-pressed', String(id === atual));
    botao.addEventListener('click', () => id !== atual && escolher(id));
    return botao;
  }));
  return grupo;
}
