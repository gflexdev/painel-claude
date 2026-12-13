// public/mesa-pipeline-view.js
// O bloco "Pipeline · Woodpecker" (quadros Web-Mesa-Acao e Cel-Mesa-Acao), o mesmo na Ação aberta e na Ficha: os
// passos (ou, sem token, o status de cada workflow), o link para o Woodpecker, o erro dele e o fim do log do passo que
// falhou, e o Reexecutar (#126) com o token. Os itens vêm de pipelineDaVista (mesa.js).
import { el } from './format.js';

const MARCA = { ok: ['✓', 'verde'], falhou: ['✕', 'falhou'], rodando: ['●', 'rodando'], nao_rodou: ['·', 'não rodou'], cancelado: ['↷', 'cancelado'] };

/**
 * Os nós de um Pipeline, para o bloco de quem chama. `comPr` põe o número quando há mais de um; `botao(b)` desenha o
 * Reexecutar do item (o botão da Mesa de quem chama), ou null quando você não pode agir.
 */
export function pipelineNos(item, { comPr = false, botao = null } = {}) {
  const cabeca = el('div', 'mesa-pipeline-cabeca');
  cabeca.append(el('p', 'mesa-acao-rotulo', comPr ? `Pipeline · #${item.pr}` : 'Pipeline · Woodpecker'));
  if (item.link) {
    const a = el('a', 'mesa-pipeline-link', 'abrir no Woodpecker');
    // De fora: outra aba, sem levar a página do painel junto.
    Object.assign(a, { href: item.link, target: '_blank', rel: 'noopener noreferrer' });
    cabeca.append(a);
  }
  const reexecutar = item.botao && botao ? botao(item.botao) : null;
  if (reexecutar) cabeca.append(reexecutar);
  const lista = el('ul', 'mesa-workflows mesa-pipeline-passos');
  lista.append(...item.passos.map((p) => {
    const li = el('li');
    li.dataset.estado = p.estado;
    const [marca, palavra] = MARCA[p.estado] ?? MARCA.nao_rodou;
    const sinal = el('span', 'mesa-wf-marca', marca);
    sinal.setAttribute('aria-hidden', 'true');
    li.append(sinal, el('b', '', p.nome), el('span', 'mesa-nota', palavra), el('span', 'mesa-pipeline-tempo', p.tempo));
    return li;
  }));
  const nos = [cabeca, lista];
  if (item.aviso) nos.push(el('p', 'mesa-nota', item.aviso));
  if (item.erro) nos.push(el('p', 'mesa-gaveta-erro', item.erro));
  if (item.log) {
    const log = el('pre', 'mesa-pipeline-log', item.log.texto);
    log.setAttribute('aria-label', `Fim do log de ${item.log.passo}`);
    // Rola por dentro, pelo teclado também, e abre no fim: o erro está nas últimas linhas.
    log.tabIndex = 0;
    requestAnimationFrame(() => { log.scrollTop = log.scrollHeight; });
    nos.push(log);
  }
  return nos;
}
