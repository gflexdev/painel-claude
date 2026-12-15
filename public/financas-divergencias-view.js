// A área Divergências de Finanças (#/financas/divergencias, gflexdev/financas#44): a fila agrupada em não bate (o erro,
// com ⚠), falta dado e falta classificar; cada item com o que não bate, os valores, o que fazer, o link até o lugar de
// resolver e, menos no falta classificar, o Dar por conferida, que confirma com a nota opcional (também no celular).
// Lê GET /api/financas/divergencias ao abrir Finanças e a cada minuto, em qualquer área: a aba mostra a contagem.
// Travada, esquece o que leu. Camada de DOM sobre financas-divergencias.js.
import { el } from './format.js';
import { confirmar } from './confirmacao.js';
import { novoId } from './financas-pecas.js';
import {
  confirmacaoDaConferida, erroDaFila, gruposDasDivergencias, VAZIO_DAS_DIVERGENCIAS as VAZIO,
} from './financas-divergencias.js';

const ROTA = '/api/financas/divergencias';

/**
 * @param {{ api: object, caixa: Function, secao: Function, preencher: Function, repintar: Function }} deps
 *   as peças da visão (financas-view.js).
 */
export function createDivergencias({ api, caixa, secao, preencher, repintar }) {
  /** null (lendo), { fila } ou { fila, erro } (a fila de antes, se havia). */
  let leitura = null;
  /** A última dada por conferida, até a próxima: { texto, anunciar }. */
  let feito = null;
  const janela = el('dialog', 'carga-confirm');
  janela.id = 'fin-div-confirma';

  async function ler() {
    try {
      leitura = { fila: await api.get(ROTA) };
    } catch (error) {
      leitura = { fila: leitura?.fila ?? null, erro: error.message };
    }
  }

  /** A nota opcional da confirmação, no campo da nota da Mesa. */
  function campoDaNota({ rotulo, dica, exemplo }) {
    const no = el('div', 'mesa-confirma-nota');
    const area = el('textarea', 'mesa-acao-nota');
    area.id = 'fin-div-nota';
    area.rows = 2;
    area.maxLength = 200;
    area.placeholder = exemplo;
    const label = el('label', '', `${rotulo} `);
    label.htmlFor = area.id;
    label.append(el('span', '', dica));
    no.append(label, area);
    return { no, ler: () => area.value.trim() };
  }

  function conferir(item) {
    const c = confirmacaoDaConferida(item);
    const nota = campoDaNota(c.nota);
    let deu = false;
    // Depois de fechar: o item saiu da fila, e o foco vai ao "Dada por conferida", não ao body.
    janela.addEventListener('close', () => {
      if (deu) document.querySelector('[data-foco="div-feito"]')?.focus({ preventScroll: true });
    }, { once: true });
    confirmar(janela, {
      ...c,
      corpo: nota.no,
      agir: async () => {
        const texto = nota.ler();
        await api.put(`${ROTA}/${encodeURIComponent(item.chave)}/conferida`, texto ? { note: texto } : {});
        deu = true;
        // Sem o atraso do anúncio: o foco vai a ele ao fechar, e o leitor de tela o lê ali.
        feito = { texto: `Dada por conferida: ${item.titulo}`, anunciar: false };
        await ler();
        repintar();
      },
    });
  }

  function itemNo(item) {
    const li = el('li', `fin-div${item.naoBate ? ' nao-bate' : ''}`);
    const texto = el('div', 'fin-div-texto');
    const titulo = el('strong', 'fin-div-titulo');
    titulo.id = novoId('fin-div');
    if (item.naoBate) {
      const marca = el('span', 'fin-div-marca', '⚠');
      marca.setAttribute('aria-hidden', 'true');
      titulo.append(marca, ' ');
    }
    titulo.append(item.titulo);
    texto.append(titulo);
    const detalhe = [item.descricao, item.valores].filter(Boolean).join(': ');
    if (detalhe) texto.append(el('span', 'fin-div-detalhe', detalhe));
    texto.append(el('span', 'fin-div-acao', item.acao), el('span', 'fin-div-quando', item.quando));
    const botoes = el('div', 'fin-div-botoes');
    if (item.destino) {
      const ir = el('a', 'fin-botao', item.destino.texto);
      ir.href = item.destino.href;
      ir.dataset.foco = `div-ir:${item.chave}`;
      ir.setAttribute('aria-describedby', titulo.id);
      botoes.append(ir);
    }
    if (item.conferivel) {
      const botao = el('button', 'fin-botao', 'Dar por conferida');
      botao.type = 'button';
      botao.dataset.foco = `div-conferir:${item.chave}`;
      botao.setAttribute('aria-describedby', titulo.id);
      botao.addEventListener('click', () => conferir(item));
      botoes.append(botao);
    }
    li.append(texto, botoes);
    return li;
  }

  return {
    janela,
    ler,
    /** Travada: nada do que foi lido fica na memória da tela. */
    limpar() {
      leitura = null;
      feito = null;
    },
    retrato: () => JSON.stringify([leitura, feito?.texto]),
    /** A fila lida (para a contagem da aba), ou null antes da primeira leitura. */
    lista: () => leitura?.fila?.divergencias ?? null,
    secoes() {
      if (!leitura) {
        const lendo = el('div', 'fin-caixa');
        lendo.setAttribute('aria-busy', 'true');
        lendo.append(el('p', 'fin-caixa-texto', 'Lendo as Divergências…'));
        return [lendo];
      }
      const { fila, erro } = leitura;
      if (!fila) return [caixa('Não consegui ler as Divergências', erroDaFila(erro), { erro: true, status: true })];
      const status = el('p', 'fin-div-feito');
      status.setAttribute('role', 'status');
      status.tabIndex = -1;
      status.dataset.foco = 'div-feito';
      if (feito) preencher(status, [feito.texto], feito);
      const grupos = gruposDasDivergencias(fila.divergencias);
      return [
        erro ? caixa('Não consegui ler as Divergências de novo', `${erroDaFila(erro)} O que se vê é da última leitura; o painel tenta de novo a cada minuto.`, { erro: true, status: true }) : null,
        status,
        ...(grupos.length
          ? grupos.map((g) => {
            const { no, h2 } = secao(g.titulo);
            h2.append(' ', el('span', 'fin-origem', String(g.itens.length)));
            const lista = el('ul', 'fin-divs');
            lista.append(...g.itens.map(itemNo));
            no.append(lista);
            return no;
          })
          : [caixa(VAZIO.titulo, VAZIO.texto)]),
      ];
    },
  };
}
