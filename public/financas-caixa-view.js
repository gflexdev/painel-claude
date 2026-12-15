// O caixa projetado no Resumo de Finanças (gflexdev/financas#33; quadros Web-Fin-Resumo e Cel-Fin-Resumo): um gráfico em
// degraus por lado, lado a lado no painel largo; no celular, um lado por vez, alternado por botões acima do gráfico.
// Camada de DOM sobre caixaProjetado (financas-resumo.js) e financas-graficos.js; lê só a Projeção que a visão já tem.
import { el } from './format.js';
import { degraus, figura } from './financas-graficos.js';
import { caixaProjetado } from './financas-resumo.js';
import { diasEntre } from './financas.js';

const LADOS = [['casa', 'Casa'], ['gflex', 'GFLEX']];

/** @param {{ repintar: () => void, secao: Function, caixa: Function }} opcoes as peças da visão (financas-view.js) */
export function createCaixa({ repintar, secao, caixa }) {
  /** O lado que o celular mostra; troca pelos botões. */
  let ladoDoCelular = 'casa';

  function doLado(p, lado) {
    const c = caixaProjetado(p, lado);
    const no = el('article', 'fin-conta fin-caixa-lado');
    no.append(el('h3', 'fin-conta-nome', c.nome));
    if (c.vazio) {
      no.append(el('p', 'fin-aviso-conta', c.vazio));
      return no;
    }
    no.append(figura(degraus({
      frase: c.frase,
      legenda: `Caixa projetado da ${c.nome}, por dia`,
      colunas: ['Dia', 'Saldo', 'O quê'],
      pontos: c.pontos,
      fim: c.fim,
      rotuloX: c.rotuloX,
      marcas: c.marcas,
      destaques: c.destaques,
    })));
    return no;
  }

  function alternar() {
    const grupo = el('div', 'fin-alternar');
    grupo.setAttribute('role', 'group');
    grupo.setAttribute('aria-label', 'Lado do caixa');
    grupo.append(...LADOS.map(([id, nome]) => {
      const botao = el('button', '', nome);
      botao.type = 'button';
      botao.dataset.foco = `caixa:${id}`;
      botao.setAttribute('aria-pressed', String(id === ladoDoCelular));
      botao.addEventListener('click', () => {
        if (id === ladoDoCelular) return;
        ladoDoCelular = id;
        repintar();
      });
      return botao;
    }));
    return grupo;
  }

  return {
    /** A seção do Resumo: o título diz que é projeção (o gráfico só tem previsto, então a linha é contínua). */
    secao(p, celular) {
      const { no } = secao(`Caixa projetado, próximos ${diasEntre(p.today, p.until)} dias`);
      if (!p.accounts.length) {
        no.append(caixa('Nenhuma conta ainda', 'As contas entram pelo Meu Pluggy ou conversando com o agente de Finanças.'));
        return no;
      }
      if (celular) {
        no.append(alternar(), doLado(p, ladoDoCelular));
        return no;
      }
      const lados = el('div', 'fin-lados');
      lados.append(...LADOS.map(([id]) => doLado(p, id)));
      no.append(lados);
      return no;
    },
  };
}
