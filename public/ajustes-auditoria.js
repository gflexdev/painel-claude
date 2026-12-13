// public/ajustes-auditoria.js
// Bloco "Auditoria" dos Ajustes (spec-auditoria, 5; #140): de quantas em quantas horas a Auditoria olha o painel e em
// que modelo. GET/POST /api/ajustes/auditoria; só muda no painel aberto no Mac, fora dele o bloco só diz o que vale.
import { el } from './format.js';
import { nomeDoModelo } from './auditoria.js';

const NBSP = '\u00a0';

/** "A cada 3 h, no Haiku." */
export const textoDosAjustesDaAuditoria = ({ intervaloHoras, modelo }) => `A cada ${intervaloHoras}${NBSP}h, no ${nomeDoModelo(modelo)}.`;

/** O bloco dentro de #auditoria-ajustes. carregar() a cada vez que a janela abre. */
export function createAjustesAuditoria({ api }) {
  const raiz = document.getElementById('auditoria-ajustes');
  const feedback = el('p', 'act-note');
  feedback.setAttribute('role', 'status');
  raiz.after(feedback);
  let seq = 0;

  function seletor(nome, rotulo, opcoes, atual) {
    const campo = el('select', 'escolha-campo');
    campo.name = nome;
    campo.append(...opcoes.map(([valor, texto]) => {
      const opcao = el('option', '', texto);
      opcao.value = String(valor);
      opcao.selected = valor === atual;
      return opcao;
    }));
    const label = el('label', 'escolha-rotulo', rotulo);
    label.append(campo);
    return [label, campo];
  }

  function pintar(dados) {
    if (!dados.canChange) {
      raiz.replaceChildren(el('p', 'escolha-texto', textoDosAjustesDaAuditoria(dados)), el('span', 'escolha-texto', 'Só muda no painel aberto no Mac.'));
      return;
    }
    const form = el('form', 'escolha-grade auditoria-form');
    // Só "24 h": o rótulo diz que é o intervalo, e a 320 px "A cada 24 h" não cabe no select ao lado do Modelo.
    const [rotuloIntervalo, intervalo] = seletor('intervaloHoras', 'Intervalo', dados.intervalos.map((h) => [h, `${h}${NBSP}h`]), dados.intervaloHoras);
    const [rotuloModelo, modelo] = seletor('modelo', 'Modelo', dados.modelos.map((m) => [m, nomeDoModelo(m)]), dados.modelo);
    const salvar = el('button', 'escolha-salvar', 'Salvar');
    salvar.type = 'submit';
    const rodape = el('div', 'escolha-rodape');
    rodape.append(el('span', 'escolha-texto', 'Abre no máximo 3 issues por rodada.'), salvar);
    form.append(rotuloIntervalo, rotuloModelo, rodape);
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      gravar({ intervaloHoras: Number(intervalo.value), modelo: modelo.value }, salvar);
    });
    raiz.replaceChildren(form);
  }

  async function gravar(corpo, botao) {
    const minha = ++seq;
    botao.disabled = true;
    feedback.textContent = 'salvando…';
    try {
      const lidos = await api.post('/api/ajustes/auditoria', corpo);
      if (minha !== seq) return;
      pintar(lidos);
      feedback.textContent = `Salvo. ${textoDosAjustesDaAuditoria(lidos)}`;
      raiz.querySelector('select')?.focus();
    } catch (error) {
      if (minha !== seq) return;
      botao.disabled = false;
      feedback.textContent = `Não salvou: ${error.message}. Salve de novo.`;
    }
  }

  return {
    async carregar() {
      const minha = ++seq;
      feedback.textContent = '';
      try {
        const lidos = await api.get('/api/ajustes/auditoria');
        if (minha === seq) pintar(lidos);
      } catch (error) {
        if (minha !== seq) return;
        raiz.replaceChildren();
        feedback.textContent = `Não deu para ler a Auditoria: ${error.message}. Feche e abra os Ajustes para tentar de novo.`;
      }
    },
  };
}
