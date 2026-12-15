// A área Cartões de Finanças (#/financas/cartoes, gflexdev/financas#40, quadro Web-Fin-Cartoes): um cartão por vez,
// escolhido nos botões de alternar (Todos soma), com a fatura aberta e a barra do limite, as faturas fechadas e as
// próximas num gráfico de barras (o previsto tracejado; no celular, só da aberta em diante) e as compras parceladas
// em curso com a barra dos Compromissos, e a análise do mês (gflexdev/financas#41): as Categorias em barras deitadas nas
// cores dos Gastos, as maiores compras, as Assinaturas com o total anual e o parcelado contra à vista. O endereço diz o cartão (`?cartao=<ref>`, o link das Divergências). Lê GET /api/financas/cartoes só com a área aberta (ao abrir e a cada minuto);
// travada, esquece o que leu. Só mostra. Camada de DOM sobre financas-cartoes.js.
import { el } from './format.js';
import { barras, figura } from './financas-graficos.js';
import { coresDasCategorias } from './financas-gastos-serie.js';
import {
  abasDosCartoes, cartaoDoEndereco, enderecoDoCartao, graficoDasFaturas, VAZIOS_DOS_CARTOES as VAZIOS, vistaDosCartoes,
} from './financas-cartoes.js';

/**
 * @param {{ api: object, caixa: Function, secao: Function, tabela: Function, repintar: () => void, serie: Function }} deps
 *   as peças da visão (financas-view.js); repintar pinta de novo, devolvendo o foco pelo data-foco; serie(lado) é a
 *   série dos Gastos do lado (a cor de cada Categoria), ou null.
 */
export function createCartoes({ api, caixa, secao, tabela, repintar, serie }) {
  const semPonto = (texto) => String(texto ?? '').replace(/\.$/, '');
  /** null (lendo), { area } ou { erro } (com a área de antes, se havia). */
  let leitura = null;
  /** A aba escolhida: sobrevive à releitura; a que sumiu cai na primeira. */
  let escolhida = null;
  /** O `?cartao=` do endereço já seguido: só um endereço novo (o link das Divergências, o voltar) troca a aba. */
  let doEndereco = null;

  /** Segue o cartão do endereço, se ele mudou; devolve se mudou. */
  function seguir(hash) {
    const pedido = cartaoDoEndereco(hash);
    if (pedido === doEndereco) return false;
    doEndereco = pedido;
    escolhida = pedido || null;
    return true;
  }

  /** Um cartão por vez: botões de alternar (aria-pressed), como os lados do caixa. */
  function alternar(cartoes, id) {
    const grupo = el('div', 'fin-alternar fin-cartoes-abas');
    grupo.setAttribute('role', 'group');
    grupo.setAttribute('aria-label', 'Cartão');
    grupo.append(...abasDosCartoes(cartoes).map((a) => {
      const botao = el('button', '', a.nome);
      botao.type = 'button';
      botao.dataset.foco = `cartao:${a.id}`;
      botao.setAttribute('aria-pressed', String(a.id === id));
      botao.addEventListener('click', () => {
        if (a.id === escolhida) return;
        escolhida = a.id;
        // O endereço diz o cartão, sem nova entrada no histórico (o voltar sai da área), como os filtros do Extrato.
        history.replaceState(null, '', location.pathname + location.search + enderecoDoCartao(a.id));
        doEndereco = cartaoDoEndereco(location.hash);
        repintar();
      });
      return botao;
    }));
    return grupo;
  }

  function numero(n, extra = []) {
    const bloco = el('div', 'fin-numero');
    bloco.append(el('span', 'fin-numero-rotulo', n.rotulo), el('span', 'fin-numero-valor', n.valor), ...extra, el('span', 'fin-numero-nota', n.nota));
    return bloco;
  }

  /** A barra do limite: o usado sobre o limite; no erro, e com a palavra, a partir de 90%. */
  function limite(l) {
    const barra = el('div', `fin-limite${l.aviso ? ' falta' : ''}`);
    barra.setAttribute('role', 'img');
    barra.setAttribute('aria-label', l.rotuloDaBarra);
    const usado = el('span');
    usado.style.setProperty('--fracao', String(l.fracao));
    barra.append(usado);
    const extra = [barra];
    if (l.aviso) extra.push(el('span', 'fin-numero-nota falta', l.aviso));
    return numero(l, extra);
  }

  /** "N de M" numa barra só, na proporção, como a dos Compromissos. */
  function progresso(p) {
    const no = el('div', 'fin-barra');
    no.setAttribute('role', 'img');
    no.setAttribute('aria-label', `${p.numero} de ${p.total} parcelas`);
    for (const [classe, n] of [['paga', p.numero], ['', p.total - p.numero]]) {
      if (n <= 0) continue;
      const parte = el('span', `fin-segmento ${classe}`.trim());
      parte.style.flexGrow = String(n);
      no.append(parte);
    }
    return no;
  }

  function faturas(v, celular) {
    const { no } = secao('Faturas: as fechadas, a aberta e as próximas');
    const dados = graficoDasFaturas(v, celular);
    no.append(dados.grupos.length ? figura(barras(dados)) : caixa(VAZIOS.faturas.titulo, VAZIOS.faturas.texto));
    return no;
  }

  function parcelas(v) {
    const { no } = secao(`Compras parceladas, ${v.parcelas.length}`);
    if (!v.parcelas.length) {
      no.append(caixa(VAZIOS.parcelas.titulo, VAZIOS.parcelas.texto));
      return no;
    }
    const linhas = v.parcelas.map((p) => {
      const tr = el('tr');
      const compra = el('th', 'fin-quem', p.compra);
      compra.scope = 'row';
      if (p.cartao) compra.append(el('span', 'fin-nota-curta', p.cartao));
      const parcela = el('div', 'fin-parcela');
      parcela.append(el('span', 'fin-num', p.parcela), progresso(p));
      const celula = el('td');
      celula.append(parcela);
      tr.append(compra, celula, el('td', 'fin-num fin-direita', p.valor), el('td', 'fin-num fin-direita', p.acaba));
      return tr;
    });
    const cartao = el('div', 'fin-conta');
    cartao.append(tabela('Compras parceladas em curso', 'parcelas-do-cartao', [
      { nome: 'Compra' }, { nome: 'Parcela' }, { nome: 'Valor', direita: true }, { nome: 'Acaba', direita: true },
    ], linhas));
    no.append(cartao);
    return no;
  }

  /** Uma tabela de 3 colunas (cabe em 320 px); a primeira é o th da linha, com o cartão em Todos. */
  function lista(legenda, classe, colunas, itens, celulas) {
    const linhas = itens.map((item) => {
      const [primeira, ...resto] = celulas(item);
      const tr = el('tr');
      const th = el('th', 'fin-quem', primeira);
      th.scope = 'row';
      if (item.cartao) th.append(el('span', 'fin-nota-curta', item.cartao));
      tr.append(th, ...resto.map((texto) => el('td', 'fin-num fin-direita', texto)));
      return tr;
    });
    return tabela(legenda, classe, colunas.map((nome, i) => ({ nome, direita: i > 0 })), linhas);
  }

  /** A análise do mês: as Categorias, as maiores compras, as Assinaturas e o parcelado contra à vista. */
  function analise(a) {
    const { no } = secao(a.titulo);
    if (a.vazia) {
      no.append(caixa(VAZIOS.analise.titulo, VAZIOS.analise.texto));
      return no;
    }
    const bloco = (titulo, ...filhos) => {
      const cartao = el('div', 'fin-conta');
      cartao.append(el('h3', 'fin-conta-nome', titulo), ...filhos.filter(Boolean));
      return cartao;
    };
    no.append(
      bloco(
        'Por Categoria',
        a.categorias ? figura(barras(a.categorias)) : null,
        a.emAberto ? el('p', 'fin-quando', a.emAberto) : null,
      ),
      bloco(
        'Maiores compras',
        a.maiores.length
          ? lista('Maiores compras do mês', 'maiores-compras', ['Compra', 'Dia', 'Valor'], a.maiores, (m) => [m.compra, m.dia, m.valor])
          : el('p', 'fin-quando', 'Nenhuma compra no mês.'),
      ),
      bloco(
        'Assinaturas',
        a.assinaturas.length
          ? lista('Assinaturas', 'assinaturas', ['Assinatura', 'Por mês', 'Por ano'], a.assinaturas, (x) => [x.nome, x.mensal, x.anual])
          : el('p', 'fin-quando', 'Nenhuma compra repetida todo mês com o mesmo valor, nos últimos 3 meses.'),
        a.totalAnual ? el('p', 'fin-quando', a.totalAnual) : null,
      ),
    );
    const numeros = el('section', 'fin-numeros tres');
    numeros.setAttribute('aria-label', 'Parcelado contra à vista');
    numeros.append(...a.divisao.map((d) => numero(d)));
    no.append(bloco('Parcelado contra à vista', numeros));
    return no;
  }

  return {
    async ler() {
      try {
        leitura = { area: await api.get('/api/financas/cartoes') };
      } catch (error) {
        leitura = { area: leitura?.area ?? null, erro: error.message };
      }
    },
    /** Travada: nada do que foi lido fica na memória da tela. */
    limpar() { leitura = null; },
    retrato: () => JSON.stringify([leitura, escolhida]),
    seguir,
    /** As seções da área; a análise do mês (gflexdev/financas#41) vem depois das parcelas. */
    secoes(celular) {
      seguir(location.hash);
      if (!leitura) {
        const lendo = el('div', 'fin-caixa');
        lendo.setAttribute('aria-busy', 'true');
        lendo.append(el('p', 'fin-caixa-texto', 'Lendo os Cartões…'));
        return [lendo];
      }
      const { area, erro } = leitura;
      if (!area) return [caixa('Não consegui ler os Cartões', `A leitura falhou (${semPonto(erro)}). O painel tenta de novo a cada minuto.`, { erro: true, status: true })];
      const falha = erro ? caixa('Não consegui ler os Cartões de novo', `A leitura falhou (${semPonto(erro)}). O que se vê é da última leitura.`, { erro: true, status: true }) : null;
      if (!area.cartoes.length) return [falha, caixa(VAZIOS.cartoes.titulo, VAZIOS.cartoes.texto)];
      const v = vistaDosCartoes(area.cartoes, escolhida, coresDasCategorias(serie('casa')));
      escolhida = v.id;
      const { no: topo } = secao('Cartão');
      topo.classList.add('fin-cartoes-topo');
      if (area.cartoes.length > 1) topo.append(alternar(area.cartoes, v.id));
      topo.append(el('span', 'fin-quando', v.fonte));
      const numeros = el('section', 'fin-numeros fin-cartoes-numeros');
      numeros.setAttribute('aria-label', 'Fatura e limite');
      numeros.append(numero(v.aberta));
      if (v.limite) numeros.append(limite(v.limite));
      return [
        falha,
        topo,
        numeros,
        v.explicacao ? el('p', 'fin-aviso-conta', v.explicacao) : null,
        faturas(v, celular),
        parcelas(v),
        v.analise ? analise(v.analise) : null,
      ];
    },
  };
}
