// Os Gastos no celular, só leitura (gflexdev/financas#35, quadro Cel-Fin-Gastos): a subtela da área Gastos, com o mês
// próprio (‹ ›), um lado por vez (Casa ou GFLEX), o gasto do mês contra a média dos 3 meses, cada Categoria como uma
// barra com o tique na média (e a tabela equivalente) e o Extraordinário à parte. Corrigir e Classificar ficam no painel
// largo (financas-gastos-view.js). Camada de DOM sobre financas-gastos-celular.js.
// Lê GET /api/financas/gastos (os dois lados do mês), como o painel largo.
import { el } from './format.js';
import { icone } from './icone.js';
import {
  dinheiro, gastosForaDoAr, leituraDoLado, linhaDaTransacao, mesDeHoje, mesSemGastos, mudarMes, nomeDoMes, NOMES_DOS_LADOS, rotuloDoMesAnterior,
  rotuloDoProximoMes, semExtraordinario, semGastos, soOMes, colunaDoMes, TEXTOS_DOS_GASTOS as T,
} from './financas.js';
import { barrasDoMes, emAbertoNoCelular, gastoDoLado, rodapeDoCelular } from './financas-gastos-celular.js';
import { coresDasCategorias } from './financas-gastos-serie.js';

const SETA_ANTERIOR = 'M15 6l-6 6 6 6';
const SETA_PROXIMA = 'M9 6l6 6-6 6';
const LADOS = ['casa', 'gflex'];

/**
 * @param {{ api: object, agora: () => number, repintar: () => void, caixa: Function, serie: Function }} deps
 *   repintar: pinta a visão de novo (devolvendo o foco pelo data-foco); caixa: a caixa de estado da visão; serie(lado):
 *   a série dos Gastos do lado (a cor de cada Categoria, gflexdev/financas#48), ou null.
 */
export function createGastosDoCelular({ api, agora, repintar, caixa, serie }) {
  let projecao = null;
  let mes = null;
  let lado = 'casa';
  /** O que a última leitura de cada lado deu (leituraDoLado). */
  const lados = { casa: null, gflex: null };
  /** O "Ver como tabela" aberto sobrevive à repintura. */
  let tabelaAberta = false;

  async function lerLado(id) {
    const pedido = mes;
    try {
      const relatorio = await api.get(`/api/financas/gastos?lado=${id}&mes=${pedido}`);
      if (pedido === mes) lados[id] = leituraDoLado(lados[id], pedido, { relatorio });
    } catch (error) {
      if (pedido === mes) lados[id] = leituraDoLado(lados[id], pedido, { erro: error.message, agora: agora() });
    }
  }

  async function ler() {
    if (!projecao) return;
    mes ??= mesDeHoje(projecao);
    await Promise.all(LADOS.map(lerLado));
  }

  function trocarMes(n) {
    const proximo = mudarMes(mes, n);
    if (n > 0 && proximo > mesDeHoje(projecao)) return;
    mes = proximo;
    lados.casa = null;
    lados.gflex = null;
    repintar();
    ler().then(repintar);
  }

  function navegacao() {
    const nav = el('nav', 'fin-meses');
    nav.setAttribute('aria-label', T.navegacao);
    const passo = (n, caminho, rotulo, foco) => {
      const b = el('button', 'fin-mes-passo');
      b.type = 'button';
      b.dataset.foco = foco;
      b.setAttribute('aria-label', rotulo);
      b.append(icone(caminho, 18));
      // aria-disabled, não disabled: no mês de hoje o foco fica no › em vez de cair no body.
      if (n > 0 && mes >= mesDeHoje(projecao)) b.setAttribute('aria-disabled', 'true');
      b.addEventListener('click', () => b.getAttribute('aria-disabled') !== 'true' && trocarMes(n));
      return b;
    };
    nav.append(passo(-1, SETA_ANTERIOR, rotuloDoMesAnterior(mes), 'mes:anterior'), el('span', 'fin-mes', nomeDoMes(mes)), passo(1, SETA_PROXIMA, rotuloDoProximoMes(mes), 'mes:proximo'));
    return nav;
  }

  /** Casa ou GFLEX, um de cada vez: botões de alternar (aria-pressed). */
  function seletorDoLado() {
    const grupo = el('div', 'fin-seg');
    grupo.setAttribute('role', 'group');
    grupo.setAttribute('aria-label', 'Lado');
    grupo.append(...LADOS.map((id) => {
      const b = el('button', '', NOMES_DOS_LADOS[id]);
      b.type = 'button';
      b.dataset.foco = `lado:${id}`;
      b.setAttribute('aria-pressed', String(id === lado));
      b.addEventListener('click', () => {
        if (id === lado) return;
        lado = id;
        repintar();
      });
      return b;
    }));
    return grupo;
  }

  function gastoDoMes(relatorio) {
    const g = gastoDoLado(relatorio, lado, mes);
    const no = el('div', 'fin-conta fin-gasto-cel');
    const nota = el('span', 'fin-numero-nota');
    if (g.destaque) nota.append(el('strong', '', g.destaque));
    nota.append(g.nota);
    no.append(el('span', 'fin-numero-rotulo', g.rotulo), el('span', 'fin-saldo', g.valor), nota);
    return no;
  }

  /** Por Categoria: a barra do mês com o tique na média; a tabela equivalente abre embaixo. */
  function categorias(relatorio) {
    const barras = barrasDoMes(relatorio, mes, coresDasCategorias(serie(lado)));
    const no = el('section', 'fin-conta fin-barras');
    const h3 = el('h3', 'fin-extra-titulo', 'Por Categoria');
    h3.id = 'fin-barras-titulo';
    no.setAttribute('aria-labelledby', h3.id);
    const legenda = el('span', 'fin-barras-legenda');
    legenda.setAttribute('aria-hidden', 'true');
    const doMes = el('span', 'fin-legenda');
    doMes.append(el('span', 'fin-legenda-barra'), soOMes(mes));
    const daMedia = el('span', 'fin-legenda');
    daMedia.append(el('span', 'fin-legenda-tique'), 'média dos 3 meses');
    legenda.append(doMes, daMedia);

    const lista = el('ul', 'fin-barras-lista');
    lista.append(...barras.map((b) => {
      const li = el('li', 'fin-barra-cat');
      const topo = el('div', 'fin-barra-topo');
      const dif = el('span', 'fin-num fin-direita fin-barra-dif');
      dif.append(b.forte ? el('strong', '', b.diferenca) : b.diferenca);
      topo.append(el('span', 'fin-barra-nome', b.nome), el('span', 'fin-num fin-barra-valor', b.valor), dif);
      const trilho = el('div', 'fin-trilho');
      trilho.setAttribute('role', 'img');
      trilho.setAttribute('aria-label', b.rotulo);
      const cheio = el('span', `fin-trilho-cheio${b.cor ? ` fin-serie-${b.cor}` : ''}`);
      cheio.style.width = `${b.cheio}%`;
      trilho.append(cheio);
      if (b.tique !== null) {
        const tique = el('span', 'fin-trilho-tique');
        tique.style.left = `calc(${b.tique}% - 1px)`;
        trilho.append(tique);
      }
      li.append(topo, trilho);
      return li;
    }));

    const comoTabela = el('details', 'fin-como-tabela');
    comoTabela.open = tabelaAberta;
    comoTabela.addEventListener('toggle', () => { tabelaAberta = comoTabela.open; });
    const resumo = el('summary', '', 'Ver como tabela');
    resumo.dataset.foco = 'como-tabela';
    const t = el('table', 'fin-tabela gastos');
    const cabeca = el('tr');
    for (const [nome, direita] of [[T.categoria, false], [colunaDoMes(mes), true], [T.media, true], [T.diferenca, true]]) {
      const th = el('th', direita ? 'fin-direita' : '', nome);
      th.scope = 'col';
      cabeca.append(th);
    }
    const thead = el('thead');
    thead.append(cabeca);
    const corpo = el('tbody');
    corpo.append(...barras.map((b) => {
      const tr = el('tr');
      const nome = el('th', 'fin-quem', b.nome);
      nome.scope = 'row';
      tr.append(nome, el('td', 'fin-num fin-direita fin-valor', b.valor), el('td', 'fin-num fin-direita fin-media', b.valorDaMedia),
        el('td', `fin-num fin-direita fin-diferenca${b.forte ? ' forte' : ''}`, b.diferenca));
      return tr;
    }));
    t.append(el('caption', 'fin-so-leitor', `Gastos da ${NOMES_DOS_LADOS[lado]} por Categoria em ${nomeDoMes(mes)}`), thead, corpo);
    comoTabela.append(resumo, t);

    no.append(h3, legenda, lista, comoTabela);
    return no;
  }

  function extraordinario(relatorio) {
    const { total, transactions } = relatorio.extraordinary;
    if (!transactions.length) return el('p', 'fin-rodape', semExtraordinario(mes));
    const no = el('section', 'fin-extra');
    const h3 = el('h3', 'fin-extra-titulo', T.extraordinario);
    h3.id = 'fin-extra-cel';
    no.setAttribute('aria-labelledby', h3.id);
    const cabeca = el('header', 'fin-conta-cabeca');
    cabeca.append(h3, el('span', 'fin-folga'), el('span', 'fin-num fin-extra-total', dinheiro(total)));
    const lista = el('div', 'fin-transacoes');
    lista.setAttribute('role', 'list');
    lista.setAttribute('aria-label', `Transações extraordinárias da ${NOMES_DOS_LADOS[lado]} em ${soOMes(mes)}`);
    lista.append(...transactions.map((t) => {
      const linha = linhaDaTransacao(t, projecao);
      const item = el('div', 'fin-transacao');
      item.setAttribute('role', 'listitem');
      item.append(el('span', 'fin-num fin-dia', linha.dia), el('span', 'fin-transacao-quem', linha.titulo), el('span', 'fin-num fin-transacao-valor', linha.valor));
      return item;
    }));
    no.append(cabeca, el('span', 'fin-quando', T.extraordinarioNota), lista);
    return no;
  }

  function doLado() {
    const lido = lados[lado];
    if (!lido) {
      const lendo = el('div', 'fin-caixa');
      lendo.setAttribute('aria-busy', 'true');
      lendo.append(el('p', 'fin-caixa-texto', T.lendo), el('span', 'fin-esqueleto'), el('span', 'fin-esqueleto'));
      return [lendo];
    }
    const { relatorio } = lido;
    const fora = lido.erro ? gastosForaDoAr(mes, { tentouEm: lido.tentouEm, erro: lido.erro, comDados: Boolean(relatorio) }) : null;
    if (!relatorio) return [caixa(fora.titulo, fora.texto, { erro: true, status: true })];
    const nos = fora ? [caixa(fora.titulo, fora.texto, { erro: true, status: true })] : [];
    if (mesSemGastos(relatorio)) {
      const vazio = semGastos(lado, mes);
      nos.push(caixa(vazio.titulo, vazio.texto, { link: vazio.link }));
    } else {
      nos.push(gastoDoMes(relatorio));
      const aberto = emAbertoNoCelular(relatorio.openCount);
      if (aberto) nos.push(el('p', 'fin-caixa-texto', aberto));
      if (barrasDoMes(relatorio, mes).length) nos.push(categorias(relatorio));
      nos.push(extraordinario(relatorio));
    }
    nos.push(el('p', 'fin-rodape', rodapeDoCelular(lado, relatorio.outsideSpending)));
    return nos;
  }

  return {
    /** A Projeção da última leitura: o mês de hoje e os nomes das contas vêm dela. */
    usar(p) { projecao = p; },
    ler,
    /** O que a subtela mostra, para a releitura saber se mudou. */
    retrato: () => JSON.stringify([mes, lado, lados]),
    /** O conteúdo da subtela (abaixo do "‹ Finanças" e do título da área). */
    secao() {
      if (!projecao) return null;
      mes ??= mesDeHoje(projecao);
      const no = el('div', 'fin-gastos-cel');
      no.append(navegacao(), seletorDoLado(), ...doLado());
      return no;
    },
  };
}
