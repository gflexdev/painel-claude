// O ritmo do mês no Resumo de Finanças (gflexdev/financas#48; estudo financas-areas, seção 3.1): um gráfico por lado, o
// gasto acumulado do mês por dia contra a média acumulada dos 3 meses anteriores, tracejada. Lado a lado no painel
// largo, um embaixo do outro no celular. Camada de DOM sobre ritmoDoMes (financas-gastos-serie.js) e financas-graficos.js.
import { el } from './format.js';
import { degraus, figura } from './financas-graficos.js';
import { ritmoDoMes } from './financas-gastos-serie.js';
import { NOMES_DOS_LADOS } from './financas.js';

/**
 * @param {{ casa: object|null, gflex: object|null }} series a série de cada lado: null (lendo), { serie } ou { erro }
 * @param {{ secao: Function }} pecas as peças da visão (financas-view.js)
 */
export function ritmoSecao(series, { secao }) {
  const { no } = secao('Ritmo do mês');
  const lados = el('div', 'fin-lados');
  lados.append(...['casa', 'gflex'].map((lado) => {
    const cartao = el('article', 'fin-conta fin-caixa-lado');
    cartao.append(el('h3', 'fin-conta-nome', NOMES_DOS_LADOS[lado]));
    const lido = series[lado];
    const r = lido?.serie ? ritmoDoMes(lido.serie) : null;
    if (r && !r.vazio) cartao.append(figura(degraus(r)));
    else cartao.append(el('p', 'fin-aviso-conta', r?.vazio ?? (lido?.erro ? 'Não consegui ler os Gastos. O painel tenta de novo a cada minuto.' : 'Lendo os Gastos…')));
    return cartao;
  }));
  no.append(lados);
  return no;
}
