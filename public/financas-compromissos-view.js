// A área Compromissos de Finanças (#/financas/compromissos, gflexdev/financas#36): os números (falta pagar, quanto sai
// por mês, quando acaba o último), os dois gráficos (quanto sai por mês e quanto falta até o fim, gflexdev/financas#39),
// um cartão por Financiamento do banco, os Compromissos à mão, as Contas fixas do mês
// e os Lançamentos previstos.
// Lê GET /api/financas/compromissos só com a área aberta (ao abrir e a cada minuto); travada, esquece o que leu. Só
// mostra: o cadastro é conversando com o agente, e o vazio de cada grupo diz isso. Camada de DOM sobre
// financas-compromissos.js.
import { el } from './format.js';
import { linhaDoCompromisso, quebraNoSimbolo, semPonto } from './financas.js';
import { barras, figura, linhas } from './financas-graficos.js';
import {
  cartaoDoFinanciamento, graficosDosCompromissos, linhaDaContaFixa, linhaDoLancamento, numerosDosCompromissos, origemDoCompromisso, VAZIOS_DOS_COMPROMISSOS as VAZIOS,
} from './financas-compromissos.js';

/**
 * @param {{ api: object, caixa: Function, secao: Function, tabela: Function, cartaoDoCompromisso: Function }} deps
 *   as peças da visão (financas-view.js).
 */
export function createCompromissos({ api, caixa, secao, tabela, cartaoDoCompromisso }) {
  /** null (lendo), { area } ou { erro } (com a área de antes, se havia). */
  let leitura = null;

  function numeros(area) {
    const no = el('section', 'fin-numeros tres');
    no.setAttribute('aria-label', 'Os números dos Compromissos');
    no.append(...numerosDosCompromissos(area).map((n) => {
      const bloco = el('div', 'fin-numero');
      bloco.append(el('span', 'fin-numero-rotulo', n.rotulo), el('span', 'fin-numero-valor', quebraNoSimbolo(n.valor)), el('span', 'fin-numero-nota', n.nota));
      return bloco;
    }));
    return no;
  }

  /** Os dois gráficos lado a lado no painel largo (um embaixo do outro no celular), cada um num cartão com o título. */
  function graficos(area, p) {
    const { porMes, faltaPagar } = graficosDosCompromissos(area, p.today);
    const cartoes = [[porMes, 'Quanto sai por mês, próximos 12 meses', barras], [faltaPagar, 'Falta pagar até o fim', linhas]]
      .filter(([dados]) => dados)
      .map(([dados, titulo, forma]) => {
        const no = el('article', 'fin-conta fin-caixa-lado fin-compromissos-grafico');
        no.append(el('h3', 'fin-conta-nome', titulo), figura(forma(dados)));
        return no;
      });
    if (!cartoes.length) return null;
    const { no } = secao('Por mês e até o fim');
    const lados = el('div', 'fin-lados');
    lados.append(...cartoes);
    no.append(lados);
    return no;
  }

  /** "N de M pagas" numa barra só, na proporção: um contrato de 120 parcelas não cabe em segmentos. */
  function barra(c) {
    const no = el('div', 'fin-barra');
    no.setAttribute('role', 'img');
    no.setAttribute('aria-label', `${c.pagas} de ${c.total} parcelas pagas`);
    for (const [classe, n] of [['paga', c.pagas], ['', c.total - c.pagas]]) {
      if (n <= 0) continue;
      const parte = el('span', `fin-segmento ${classe}`.trim());
      parte.style.flexGrow = String(n);
      no.append(parte);
    }
    return no;
  }

  function cartaoDoContrato(f, p) {
    const c = cartaoDoFinanciamento(f, p);
    const no = el('article', 'fin-conta');
    no.dataset.alvo = `financiamento:${f.id}`;
    const cabeca = el('div', 'fin-conta-cabeca');
    cabeca.append(el('h3', 'fin-conta-nome', c.nome), el('span', 'fin-quando', c.quem));
    const progresso = el('div', 'fin-progresso');
    progresso.append(el('span', 'fin-progresso-texto', c.resumo), el('span', 'fin-num', c.faltam));
    const dados = el('dl', 'fin-contrato-dados');
    for (const [rotulo, valor] of c.dados) dados.append(el('dt', '', rotulo), el('dd', /^Atrasada/.test(rotulo) ? 'falta' : '', valor));
    no.append(cabeca, progresso);
    if (c.total > 0) no.append(barra(c));
    no.append(dados);
    return no;
  }

  /** Um grupo: o título e os cartões numa grade, ou o vazio que diz que o cadastro é pelo agente. */
  function grupo(titulo, itens, vazio, cartao) {
    const { no } = secao(titulo);
    if (!itens.length) {
      no.append(caixa(vazio.titulo, vazio.texto));
      return no;
    }
    const grade = el('div', 'fin-compromissos');
    grade.append(...itens.map(cartao));
    no.append(grade);
    return no;
  }

  function contasFixas(area, p) {
    const { no } = secao('Contas fixas');
    if (!area.contasFixas.length) {
      no.append(caixa(VAZIOS.contasFixas.titulo, VAZIOS.contasFixas.texto));
      return no;
    }
    const linhas = area.contasFixas.map((b) => {
      const l = linhaDaContaFixa(b, p);
      const tr = el('tr');
      tr.dataset.alvo = `contaFixa:${b.id}`;
      const titulo = el('th', 'fin-quem', l.titulo);
      titulo.scope = 'row';
      titulo.append(el('span', 'fin-nota-curta', l.nota));
      if (l.transferencia) titulo.append(el('span', 'fin-nota-curta', l.transferencia));
      tr.append(el('td', 'fin-num fin-dia', l.dia), titulo, el('td', 'fin-num fin-direita', l.valor));
      return tr;
    });
    const cartao = el('div', 'fin-conta');
    cartao.append(tabela('Contas fixas do mês', 'contas-fixas', [{ nome: 'Dia' }, { nome: 'Conta fixa' }, { nome: 'Valor', direita: true }], linhas));
    no.append(cartao);
    return no;
  }

  /** Os Lançamentos previstos (gflexdev/financas#38): de hoje em diante, por data, como o serviço manda. */
  function lancamentos(area, p) {
    const { no } = secao('Lançamentos previstos');
    if (!area.lancamentos.length) {
      no.append(caixa(VAZIOS.lancamentos.titulo, VAZIOS.lancamentos.texto));
      return no;
    }
    const linhas = area.lancamentos.map((lancamento) => {
      const l = linhaDoLancamento(lancamento, p);
      const tr = el('tr');
      const titulo = el('th', 'fin-quem', l.titulo);
      titulo.scope = 'row';
      titulo.append(el('span', 'fin-nota-curta', l.nota));
      tr.append(el('td', 'fin-num fin-dia', l.dia), titulo, el('td', 'fin-num fin-direita', l.valor));
      return tr;
    });
    const cartao = el('div', 'fin-conta');
    cartao.append(tabela('Lançamentos previstos', 'lancamentos', [{ nome: 'Data' }, { nome: 'Lançamento' }, { nome: 'Valor', direita: true }], linhas));
    no.append(cartao);
    return no;
  }

  return {
    async ler() {
      try {
        leitura = { area: await api.get('/api/financas/compromissos') };
      } catch (error) {
        leitura = { area: leitura?.area ?? null, erro: error.message };
      }
    },
    /** Travada: nada do que foi lido fica na memória da tela. */
    limpar() { leitura = null; },
    retrato: () => JSON.stringify(leitura),
    /** As seções da área, na ordem do estudo: os números, os gráficos e os grupos. */
    secoes(p) {
      if (!leitura) {
        const lendo = el('div', 'fin-caixa');
        lendo.setAttribute('aria-busy', 'true');
        lendo.append(el('p', 'fin-caixa-texto', 'Lendo os Compromissos…'));
        return [lendo];
      }
      const { area, erro } = leitura;
      if (!area) return [caixa('Não consegui ler os Compromissos', `A leitura falhou (${semPonto(erro)}). O painel tenta de novo a cada minuto.`, { erro: true, status: true })];
      return [
        erro ? caixa('Não consegui ler os Compromissos de novo', `A leitura falhou (${semPonto(erro)}). O que se vê é da última leitura; o painel tenta de novo a cada minuto.`, { erro: true, status: true }) : null,
        numeros(area),
        graficos(area, p),
        grupo('Financiamentos', area.financiamentos, VAZIOS.financiamentos, (f) => cartaoDoContrato(f, p)),
        grupo('Compromissos à mão', area.compromissos, VAZIOS.compromissos, (c) => {
          const linha = linhaDoCompromisso(c, p);
          return cartaoDoCompromisso({ ...linha, quem: origemDoCompromisso(c, linha.quem) });
        }),
        contasFixas(area, p),
        lancamentos(area, p),
      ];
    },
  };
}
