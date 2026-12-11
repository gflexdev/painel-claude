// Preferências que valem só neste aparelho (Ajustes, Este aparelho): os atalhos de uma tecla e as animações.
// WCAG 2.1.4 (atalho de uma tecla que dá para desligar) e 2.2.2 (parar o que se mexe sozinho).
import { el } from './format.js';
import { readPref, writePref } from './prefs.js';

const ATALHOS = 'painel-claude-atalhos';
const ANIMACOES = 'painel-claude-animacoes';

/** G e a letra da visão, N para a Nova demanda e / na busca da Mesa (⌘K fica sempre: tem modificador). */
export const atalhosLigados = () => readPref(ATALHOS, true) !== false;

/** Com as Animações desligadas, o painel fica como no "reduzir movimento" do sistema (style.css, movimento.js). */
export function aplicarAnimacoes(doc = document) {
  doc.documentElement.toggleAttribute('data-quieto', readPref(ANIMACOES, true) === false);
  // Quem já desenhou um loop ou anima por conta própria (Mapa, vazio, detalhe) troca na hora.
  doc.defaultView?.dispatchEvent(new Event('painel-movimento'));
}

const LINHAS = Object.freeze([
  { chave: ATALHOS, titulo: 'Atalhos de uma tecla', dica: 'G e a letra da visão, N para a Nova demanda e / na busca da Mesa. O ⌘K fica sempre.' },
  { chave: ANIMACOES, titulo: 'Animações', dica: 'Desligadas, o Clawd, os loops e as entradas ficam parados, como no "reduzir movimento" do sistema.' },
]);

/** As duas chaves, dentro do bloco Este aparelho dos Ajustes. */
export function montarPreferencias(raiz) {
  raiz.replaceChildren(...LINHAS.map(({ chave, titulo, dica }) => {
    const linha = el('label', 'setting');
    const texto = el('span', 'setting-text');
    texto.append(el('strong', '', titulo), el('small', '', dica));
    const chaveNo = el('input', 'setting-switch');
    chaveNo.type = 'checkbox';
    chaveNo.setAttribute('role', 'switch');
    chaveNo.checked = readPref(chave, true) !== false;
    chaveNo.addEventListener('change', () => {
      writePref(chave, chaveNo.checked);
      if (chave === ANIMACOES) aplicarAnimacoes();
    });
    linha.append(texto, chaveNo);
    return linha;
  }));
}
