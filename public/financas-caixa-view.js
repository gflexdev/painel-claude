// O caixa projetado no Resumo de Finanças (gflexdev/financas#33; quadros Web-Fin-Resumo e Cel-Fin-Resumo): um gráfico em
// degraus por lado, lado a lado no painel largo; no celular, um lado por vez, alternado por botões acima do gráfico.
// Camada de DOM sobre caixaProjetado (financas-resumo.js) e financas-graficos.js. Com 30 dias usa a Projeção que a visão
// já tem; com 60 ou 90 (gflexdev/financas#46, o seletor acima) lê GET /api/financas/caixa?dias= ao escolher e a cada
// minuto, só para o gráfico: os Avisos e o resto da visão ficam nos 30 dias. Travada, esquece o que leu.
import { el } from './format.js';
import { degraus, figura } from './financas-graficos.js';
import { caixaProjetado } from './financas-resumo.js';

const LADOS = [['casa', 'Casa'], ['gflex', 'GFLEX']];
const HORIZONTES = [30, 60, 90];
const semPonto = (texto) => String(texto ?? '').replace(/\.$/, '');

/** @param {{ api: object, repintar: () => void, secao: Function, caixa: Function }} opcoes as peças da visão (financas-view.js) */
export function createCaixa({ api, repintar, secao, caixa }) {
  /** O lado que o celular mostra; troca pelos botões. */
  let ladoDoCelular = 'casa';
  /** O horizonte do gráfico; troca pelo seletor. */
  let dias = 30;
  /** A Projeção de 60 ou 90 dias: null (lendo), { dias, p } ou { dias, p, erro } (p é a de antes, ou null). */
  let leitura = null;

  async function ler() {
    const pedido = dias;
    if (pedido === 30) return;
    const antes = leitura?.dias === pedido ? leitura.p : null;
    let lida;
    try {
      lida = { dias: pedido, p: await api.get(`/api/financas/caixa?dias=${pedido}`) };
    } catch (error) {
      lida = { dias: pedido, p: antes, erro: error.message };
    }
    // Trocou de horizonte durante a leitura: esta já não vale.
    if (pedido === dias) leitura = lida;
  }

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

  /** O seletor de 30, 60 e 90 dias, acima do gráfico (os mesmos botões de alternar dos lados). */
  function horizonte() {
    const grupo = el('div', 'fin-alternar');
    grupo.setAttribute('role', 'group');
    grupo.setAttribute('aria-label', 'Dias do caixa');
    grupo.append(...HORIZONTES.map((n) => {
      const botao = el('button', '', `${n} dias`);
      botao.type = 'button';
      botao.dataset.foco = `caixa:${n}`;
      botao.setAttribute('aria-pressed', String(n === dias));
      botao.addEventListener('click', async () => {
        if (n === dias) return;
        dias = n;
        if (leitura?.dias !== n) leitura = null;
        repintar();
        if (n === 30) return;
        await ler();
        repintar();
      });
      return botao;
    }));
    return grupo;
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
    ler,
    /** Travada: nada do que foi lido fica na memória da tela. */
    limpar() { leitura = null; },
    retrato: () => JSON.stringify([dias, leitura]),
    /** A seção do Resumo: o título diz que é projeção (o gráfico só tem previsto, então a linha é contínua). */
    secao(projecao30, celular) {
      const { no } = secao(`Caixa projetado, próximos ${dias} dias`);
      if (!projecao30.accounts.length) {
        no.append(caixa('Nenhuma conta ainda', 'As contas entram pelo Meu Pluggy ou conversando com o agente de Finanças.'));
        return no;
      }
      no.append(horizonte());
      const p = dias === 30 ? projecao30 : leitura?.p;
      if (dias !== 30 && leitura?.erro) {
        const titulo = p ? `Não consegui ler o caixa de ${dias} dias de novo` : `Não consegui ler o caixa de ${dias} dias`;
        const resto = p ? 'O que se vê é da última leitura.' : 'O painel tenta de novo a cada minuto.';
        no.append(caixa(titulo, `A leitura falhou (${semPonto(leitura.erro)}). ${resto}`, { erro: true, status: true }));
      }
      if (!p) {
        if (leitura?.erro) return no;
        const lendo = el('div', 'fin-caixa');
        lendo.setAttribute('aria-busy', 'true');
        lendo.append(el('p', 'fin-caixa-texto', `Lendo o caixa de ${dias} dias…`));
        no.append(lendo);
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
