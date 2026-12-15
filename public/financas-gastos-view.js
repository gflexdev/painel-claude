// Os Gastos do mês na visão Finanças (#154, quadros Web-Financas-Gastos e Financas-Gastos-Estados): a seção depois dos
// Compromissos, com o mês próprio (‹ ›), só no painel largo. Por lado (Casa e GFLEX): o total, a média dos 3 meses
// anteriores, cada Categoria como uma bala contra a média e a tabela por Categoria com a Diferença, as Transações em
// aberto, o Extraordinário à parte e os 12 meses em barras, onde clicar num mês leva a seção a ele (gflexdev/financas#48,
// sobre a série que a visão lê). Corrigir e
// Classificar abrem a mesma janela (<dialog class="picker">), que manda a correção ao painel e relê.
// Lê GET /api/financas/gastos (por lado e mês) e, quando a linha abre, as Transações da Categoria ou as em aberto. A
// janela lê as Categorias ativas do lado e, com "Criar Regra", a prévia de quantas Transações a Regra pega.
import { fecharAoTocarFora } from './fechar-fora.js';
import { el } from './format.js';
import { bala, barras, figura } from './financas-graficos.js';
import { balasDoMes, coresDasCategorias, dozeMeses } from './financas-gastos-serie.js';
import { FECHAR, icone, ICONES_DO_EXTRATO, ICONES_DOS_AVISOS_DE_FINANCAS } from './icone.js';
import {
  ajudaDoTrecho, alcanceDaRegra, classificacaoDeHoje, foraDosGastos, colunaDoMes, destinoDaCorrecao, dinheiro, emAberto, erroDaCorrecao, erroDaLista, gastosForaDoAr, leituraDoLado, linhaDaTransacao,
  linhasDosGastos, mesDeHoje, mesSemGastos, mudarMes, naturezasDoLado, nomeDoMes, NOMES_DOS_LADOS, pedidoDaCorrecao, resultadoDaCorrecao,
  rotuloDaCategoria, rotuloDaMedia, rotuloDoMesAnterior, rotuloDoProximoMes, semExtraordinario, semGastos, soOMes, TEXTOS_DOS_GASTOS as T,
} from './financas.js';
import { enderecoDoExtrato, TEXTOS_DO_EXTRATO as T_EXTRATO } from './financas-extrato.js';

const SETA_ANTERIOR = 'M15 6l-6 6 6 6';
const SETA_PROXIMA = 'M9 6l6 6-6 6';
const LADOS = ['casa', 'gflex'];
/** A prévia da Regra lê o histórico inteiro no serviço: espera a pessoa parar de digitar. */
const ESPERA_DA_PREVIA_MS = 400;

/**
 * @param {{ api: object, agora: () => number, repintar: () => void, preencher: Function, caixa: Function, secao: Function, serie: Function }} deps
 *   repintar: pinta a visão de novo (devolvendo o foco pelo data-foco); preencher/caixa/secao: as peças da visão;
 *   serie(lado): a série dos Gastos do lado até o mês de hoje, ou null.
 */
export function createGastos({ api, agora, repintar, preencher, caixa, secao, serie }) {
  let mes = null;
  /** O que a última leitura de cada lado deu (leituraDoLado): { mes, relatorio, erro, tentouEm? }. */
  const lados = { casa: null, gflex: null };
  /** As listas abertas (Transações de uma Categoria, em aberto de um lado), pela chave: { itens } | { erro } | { lendo }. */
  const listas = new Map();
  const abertas = new Set();
  /** O resultado da última correção, por lado, até a próxima ou a troca de mês. */
  const resultados = new Map();
  let projecao = null;
  /** As Categorias ativas de cada lado (GET /api/financas/categorias), lidas ao abrir a janela; a leitura do minuto as esquece. */
  const categoriasDoLado = new Map();

  // ---------- Leitura ----------

  const caminhoDaLista = (chave) => {
    const [tipo, lado, id] = chave.split(':');
    return tipo === 'cat'
      ? `/api/financas/gastos/categorias/${encodeURIComponent(id)}/transacoes?mes=${mes}`
      : `/api/financas/gastos/em-aberto?lado=${lado}&mes=${mes}`;
  };

  async function lerLista(chave) {
    try {
      listas.set(chave, { itens: await api.get(caminhoDaLista(chave)) });
    } catch (error) {
      listas.set(chave, { erro: error.message });
    }
  }

  async function lerLado(lado) {
    const pedido = mes;
    try {
      const relatorio = await api.get(`/api/financas/gastos?lado=${lado}&mes=${pedido}`);
      if (pedido === mes) lados[lado] = leituraDoLado(lados[lado], pedido, { relatorio });
    } catch (error) {
      if (pedido === mes) lados[lado] = leituraDoLado(lados[lado], pedido, { erro: error.message, agora: agora() });
    }
  }

  /** Lê os dois lados do mês e relê as listas abertas; as fechadas saem do cache (a próxima abertura vai ao serviço). */
  async function ler() {
    if (!projecao) return;
    mes ??= mesDeHoje(projecao);
    categoriasDoLado.clear();
    for (const chave of [...listas.keys()]) if (!abertas.has(chave)) listas.delete(chave);
    await Promise.all([...LADOS.map(lerLado), ...[...abertas].map(lerLista)]);
  }

  function trocarMes(n) {
    const proximo = mudarMes(mes, n);
    if (n > 0 && proximo > mesDeHoje(projecao)) return;
    irPara(proximo);
  }

  function irPara(proximo) {
    if (proximo === mes) return;
    mes = proximo;
    lados.casa = null;
    lados.gflex = null;
    listas.clear();
    abertas.clear();
    resultados.clear();
    repintar();
    ler().then(repintar);
  }

  async function alternar(chave) {
    if (abertas.delete(chave)) return repintar();
    abertas.add(chave);
    if (!listas.get(chave)?.itens) {
      listas.set(chave, { lendo: true });
      repintar();
      await lerLista(chave);
    }
    repintar();
  }

  // ---------- A janela "Corrigir Transação" ----------

  const janela = el('dialog', 'picker fin-janela');
  janela.id = 'fin-correcao';
  janela.setAttribute('aria-labelledby', 'fin-correcao-titulo');
  let salvando = false;
  let abrindo = false;
  /**
   * O controle que abriu a janela; se ele sumir depois de salvar, o da lista dele; se a lista também sumir (era a última
   * Transação dela), o título do lado. Tudo pelo data-foco.
   */
  let volta = { foco: null, reserva: null, lado: null };
  fecharAoTocarFora(janela, { podeFechar: () => !salvando });
  janela.addEventListener('close', () => devolverFoco());

  function devolverFoco() {
    const achar = (chave) => (chave ? document.querySelector(`[data-foco="${CSS.escape(chave)}"]`) : null);
    (achar(volta.foco) ?? achar(volta.reserva) ?? achar(volta.lado && `lado:${volta.lado}`))?.focus();
  }

  /**
   * As Categorias da janela: as ativas do lado; se o serviço não responder, as dos Gastos do mês. A de agora entra
   * mesmo que já não esteja ativa, para o seletor mostrá-la.
   */
  async function categoriasDaJanela(lado, atual) {
    if (!categoriasDoLado.has(lado)) {
      try {
        const lista = await api.get(`/api/financas/categorias?lado=${lado}`);
        categoriasDoLado.set(lado, lista.map((c) => ({ id: c.id, nome: c.name })));
      } catch { /* fica com as dos Gastos do mês, abaixo */ }
    }
    const doMes = linhasDosGastos(lados[lado]?.relatorio ?? { categories: [] }).filter((l) => l.abre).map((l) => ({ id: l.id, nome: l.nome }));
    const lista = [...(categoriasDoLado.get(lado) ?? doMes)];
    if (atual.categoriaId && !lista.some((c) => c.id === atual.categoriaId)) lista.push({ id: atual.categoriaId, nome: atual.categoria });
    return lista.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  }

  /**
   * Abre a janela para uma Transação. `atual`: { natureza, categoriaId, categoria, source, extraordinario, emAberto }.
   * `aoSalvar(resultado)`, de quem abriu de fora dos Gastos (o Extrato): o resultado vai para ele, não para o lado.
   */
  async function abrir(transacao, lado, atual, foco, aoSalvar = null) {
    if (janela.open || abrindo) return;
    abrindo = true;
    const categorias = await categoriasDaJanela(lado, atual).finally(() => { abrindo = false; });
    volta = { ...foco, lado };
    const linha = linhaDaTransacao(transacao, projecao);
    const card = el('div', 'picker-card');
    const cabeca = el('header', 'picker-head');
    const titulo = el('h2', '', atual.emAberto ? T.janelaClassificar : T.janelaCorrigir);
    titulo.id = 'fin-correcao-titulo';
    const fechar = el('form');
    fechar.method = 'dialog';
    const x = el('button', 'close');
    x.type = 'submit';
    x.setAttribute('aria-label', 'Fechar');
    x.append(icone(FECHAR, 17));
    fechar.append(x);
    cabeca.append(titulo, fechar);

    const resumo = el('div', 'fin-janela-transacao');
    resumo.append(
      el('strong', 'fin-janela-descricao', linha.titulo), el('span', 'fin-num fin-janela-valor', linha.valor),
      el('span', 'fin-janela-onde', [linha.dia, linha.conta, NOMES_DOS_LADOS[lado]].filter(Boolean).join(' · ')),
      el('span', 'fin-janela-hoje', classificacaoDeHoje(atual)),
    );

    const form = el('form', 'fin-janela-form');
    form.noValidate = true;
    const naturezas = el('fieldset', 'fin-campo');
    // radiogroup, não o group do fieldset: só nele o aria-invalid da validação vale (ARIA 1.2). O nome vem da legend, dito
    // com aria-labelledby para não depender de o navegador ainda ler a legend com o papel trocado.
    naturezas.setAttribute('role', 'radiogroup');
    const tituloDasNaturezas = el('legend', '', T.oQueE);
    tituloDasNaturezas.id = 'fin-correcao-natureza-titulo';
    naturezas.setAttribute('aria-labelledby', tituloDasNaturezas.id);
    naturezas.append(tituloDasNaturezas);
    const opcoes = el('div', 'fin-opcoes');
    for (const n of naturezasDoLado(lado)) {
      const rotulo = el('label', 'fin-opcao');
      const radio = el('input');
      radio.type = 'radio';
      radio.name = 'natureza';
      radio.value = n.valor;
      radio.checked = atual.natureza === n.valor;
      rotulo.append(radio, n.rotulo);
      opcoes.append(rotulo);
    }
    naturezas.append(opcoes);

    const campoCategoria = el('div', 'fin-campo');
    const rotuloCategoria = el('label', '', rotuloDaCategoria(lado));
    rotuloCategoria.htmlFor = 'fin-correcao-categoria';
    const select = el('select', 'launch-input');
    select.id = 'fin-correcao-categoria';
    const vazia = el('option', '', T.escolhaCategoria);
    vazia.value = '';
    select.append(vazia, ...categorias.map((c) => {
      const o = el('option', '', c.nome);
      o.value = c.id;
      return o;
    }));
    select.value = atual.categoriaId ?? '';
    campoCategoria.append(rotuloCategoria, select);

    const extra = el('label', 'fin-opcao');
    const marca = el('input');
    marca.type = 'checkbox';
    marca.checked = atual.extraordinario;
    const extraTexto = el('span', '', T.extraordinario);
    extraTexto.append(el('span', 'fin-ajuda', T.extraordinarioAjuda));
    extra.append(marca, extraTexto);

    const blocoRegra = el('div', 'fin-regra');
    const regra = el('label', 'fin-opcao');
    const querRegra = el('input');
    querRegra.type = 'checkbox';
    regra.append(querRegra, el('span', '', T.criarRegra));
    const campoTrecho = el('div', 'fin-campo');
    const rotuloTrecho = el('label', '', T.trecho);
    rotuloTrecho.htmlFor = 'fin-correcao-trecho';
    const trecho = el('input', 'launch-input');
    trecho.id = 'fin-correcao-trecho';
    trecho.autocomplete = 'off';
    trecho.maxLength = 200;
    trecho.value = transacao.suggestedMatch ?? '';
    trecho.setAttribute('aria-describedby', 'fin-correcao-trecho-ajuda');
    const ajuda = el('span', 'fin-ajuda', `${ajudaDoTrecho(lado)} `);
    ajuda.id = 'fin-correcao-trecho-ajuda';
    // O "Hoje casa com N" muda enquanto se digita: anunciado com calma, sem roubar o foco.
    const alcance = el('span');
    alcance.setAttribute('aria-live', 'polite');
    ajuda.append(alcance);
    campoTrecho.append(rotuloTrecho, trecho, ajuda);
    blocoRegra.append(regra, campoTrecho);

    const status = el('div', 'fin-janela-status');
    status.id = 'fin-correcao-status';
    status.setAttribute('role', 'status');
    const botoes = el('footer', 'fin-janela-botoes');
    const cancelar = el('button', 'fin-botao', T.cancelar);
    cancelar.type = 'button';
    cancelar.addEventListener('click', () => !salvando && janela.close());
    const salvar = el('button', 'fin-botao', T.salvar);
    salvar.type = 'submit';
    botoes.append(cancelar, salvar);
    form.append(naturezas, campoCategoria, extra, blocoRegra, status, botoes);

    const natureza = () => form.querySelector('input[name="natureza"]:checked')?.value ?? null;
    const sincronizar = () => {
      campoCategoria.hidden = natureza() !== 'gasto';
      campoTrecho.hidden = !querRegra.checked;
      salvar.textContent = salvando ? T.salvando : querRegra.checked ? T.salvarComRegra : T.salvar;
    };
    // A prévia da Regra (POST /api/financas/regras/previa): só com a decisão escolhida, que o serviço exige.
    let espera = null;
    let pedidoDaPrevia = 0;
    const contar = () => {
      clearTimeout(espera);
      const minha = ++pedidoDaPrevia;
      const match = trecho.value.trim();
      const decisao = natureza() === 'gasto' ? (select.value ? { categoryId: select.value } : null) : natureza() ? { nature: natureza() } : null;
      if (!querRegra.checked || !match || !decisao) {
        alcance.textContent = '';
        return;
      }
      espera = setTimeout(async () => {
        alcance.textContent = T.contando;
        let texto = '';
        try {
          texto = alcanceDaRegra(await api.post('/api/financas/regras/previa', { match, side: lado, ...decisao }));
        } catch { /* sem a conta, a ajuda fica só com o que a Regra vale */ }
        if (minha === pedidoDaPrevia) alcance.textContent = texto;
      }, ESPERA_DA_PREVIA_MS);
    };
    // O campo que a validação recusou aponta para o erro (aria-describedby) até a pessoa mexer nele.
    const ajudaDe = new Map([[trecho, ajuda.id]]);
    let invalido = null;
    /** A caixa do erro de validação no status; a recusa do serviço não entra aqui e fica até o próximo Salvar. */
    let erroDeValidacao = null;
    const marcarInvalido = (campo) => {
      limparInvalido();
      invalido = campo;
      campo.setAttribute('aria-invalid', 'true');
      campo.setAttribute('aria-describedby', [ajudaDe.get(campo), status.id].filter(Boolean).join(' '));
    };
    const limparInvalido = () => {
      if (!invalido) return;
      invalido.removeAttribute('aria-invalid');
      if (ajudaDe.has(invalido)) invalido.setAttribute('aria-describedby', ajudaDe.get(invalido));
      else invalido.removeAttribute('aria-describedby');
      invalido = null;
      if (erroDeValidacao && status.firstChild === erroDeValidacao) status.replaceChildren();
      erroDeValidacao = null;
    };
    form.addEventListener('change', () => { limparInvalido(); sincronizar(); contar(); });
    trecho.addEventListener('input', () => { limparInvalido(); contar(); });
    janela.addEventListener('close', () => { clearTimeout(espera); pedidoDaPrevia += 1; }, { once: true });
    sincronizar();

    const avisar = ({ titulo: t, texto }, foco) => {
      const caixaDoErro = el('div', 'fin-resultado erro');
      const sinal = el('span', 'fin-resultado-icone');
      sinal.setAttribute('role', 'img');
      sinal.setAttribute('aria-label', 'Não salvo');
      sinal.append(icone(ICONES_DOS_AVISOS_DE_FINANCAS.falta_de_saldo, 20));
      const p = el('p');
      p.append(el('strong', '', t));
      if (texto) p.append(' ', texto);
      caixaDoErro.append(sinal, p);
      status.replaceChildren(caixaDoErro);
      foco?.focus();
      return caixaDoErro;
    };

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (salvando) return;
      const pedido = pedidoDaCorrecao({
        inicial: atual, natureza: natureza(), categoriaId: select.value || null, extraordinario: marca.checked,
        regra: querRegra.checked, trecho: trecho.value, lado,
      });
      if (pedido.erro) {
        const campo = { categoria: select, trecho, natureza: naturezas }[pedido.campo];
        if (campo) marcarInvalido(campo);
        erroDeValidacao = avisar({ titulo: pedido.erro, texto: '' }, campo === naturezas ? opcoes.querySelector('input') : campo);
        return;
      }
      if (pedido.nada) return janela.close();
      salvando = true;
      salvar.setAttribute('aria-disabled', 'true');
      sincronizar();
      status.replaceChildren();
      const rota = `/api/financas/transacoes/${encodeURIComponent(transacao.ref)}`;
      const terminar = () => {
        salvando = false;
        salvar.removeAttribute('aria-disabled');
        sincronizar();
      };
      let decididas = null;
      if (pedido.correcao) {
        try {
          decididas = (await api.put(`${rota}/correcao`, pedido.correcao))?.decididas ?? null;
        } catch (error) {
          terminar();
          return avisar(erroDaCorrecao({ tipo: error.tipo, mensagem: error.message }));
        }
      }
      let falhaDaMarca = null;
      if (pedido.extraordinario !== null) {
        try {
          await api.put(`${rota}/extraordinario`, { extraordinary: pedido.extraordinario });
        } catch (error) {
          if (!pedido.correcao) {
            terminar();
            return avisar(erroDaCorrecao({ tipo: error.tipo, mensagem: error.message }));
          }
          falhaDaMarca = error.message;
        }
      }
      terminar();
      const destino = pedido.correcao ? destinoDaCorrecao(pedido.correcao, categorias, lado) : '';
      const resultado = { ...resultadoDaCorrecao({ pedido, destino, transacao: linha, lado, decididas, falhaDaMarca }), anunciar: true };
      if (aoSalvar) aoSalvar(resultado);
      else resultados.set(lado, resultado);
      janela.close();
      // Os totais recalculados: o serviço classifica na leitura (ADR 0005 do financas).
      await ler();
      repintar();
      if (!document.activeElement || document.activeElement === document.body) devolverFoco();
    });

    card.append(cabeca, resumo, form);
    janela.replaceChildren(card);
    janela.showModal();
    (form.querySelector('input[name="natureza"]:checked') ?? opcoes.querySelector('input'))?.focus();
  }

  // ---------- Desenho ----------

  function botaoDeAcao(texto, rotulo, foco, aoClicar) {
    const b = el('button', 'fin-botao fin-botao-linha', texto);
    b.type = 'button';
    b.setAttribute('aria-label', rotulo);
    b.dataset.foco = foco;
    b.addEventListener('click', aoClicar);
    return b;
  }

  /** Uma lista de Transações (role="list"), cada uma com o botão que abre a janela. */
  function listaDeTransacoes(itens, legenda, acao) {
    const lista = el('div', 'fin-transacoes');
    lista.setAttribute('role', 'list');
    lista.setAttribute('aria-label', legenda);
    for (const t of itens) {
      const linha = linhaDaTransacao(t, projecao);
      const item = el('div', 'fin-transacao');
      item.setAttribute('role', 'listitem');
      const quem = el('span', 'fin-transacao-quem', linha.titulo);
      if (linha.nota) quem.append(el('span', 'fin-transacao-nota', linha.nota));
      item.append(el('span', 'fin-num fin-dia', linha.dia), quem, el('span', 'fin-num fin-transacao-valor', linha.valor), acao(t, linha));
      lista.append(item);
    }
    return lista;
  }

  /** O que uma lista aberta mostra enquanto lê, quando falha ou com as Transações. */
  function conteudoDaLista(chave, legenda, acao) {
    const estado = listas.get(chave);
    if (!estado || estado.lendo) return el('p', 'fin-aviso-conta', T.lendoLista);
    if (estado.erro) return el('p', 'fin-aviso-conta', erroDaLista(estado.erro));
    if (!estado.itens.length) return el('p', 'fin-aviso-conta', 'Nenhuma Transação nesta lista agora.');
    return listaDeTransacoes(estado.itens, legenda, acao);
  }

  function tabelaDoLado(lado, relatorio) {
    const t = el('table', 'fin-tabela gastos');
    const cabeca = el('tr');
    for (const [nome, direita] of [[T.categoria, false], [colunaDoMes(mes), true], [T.media, true], [T.diferenca, true]]) {
      const th = el('th', direita ? 'fin-direita' : '', nome);
      th.scope = 'col';
      cabeca.append(th);
    }
    const topo = el('thead');
    topo.append(cabeca);
    const corpo = el('tbody');
    for (const l of linhasDosGastos(relatorio)) {
      const tr = el('tr');
      const nome = el('th', 'fin-quem');
      nome.scope = 'row';
      const chave = `cat:${lado}:${l.id}`;
      const aberta = abertas.has(chave);
      if (l.abre) {
        const b = el('button', 'fin-categoria');
        b.type = 'button';
        b.dataset.foco = chave;
        b.setAttribute('aria-expanded', String(aberta));
        b.append(icone(SETA_PROXIMA, 14), l.nome);
        b.addEventListener('click', () => alternar(chave));
        nome.append(b);
      } else nome.append(el('span', 'fin-categoria fixa', l.nome));
      const dif = el('td', `fin-num fin-direita fin-diferenca${l.diferenca.forte ? ' forte' : ''}`, l.diferenca.texto);
      tr.append(nome, el('td', 'fin-num fin-direita fin-valor', l.valor), el('td', 'fin-num fin-direita fin-media', l.valorDaMedia), dif);
      corpo.append(tr);
      if (aberta) {
        const linhaDaLista = el('tr', 'fin-tabela-lista');
        const td = el('td');
        td.colSpan = 4;
        const id = `fin-lista-${lado}-${l.id}`;
        const caixaDaLista = el('div', 'fin-lista');
        caixaDaLista.id = id;
        nome.querySelector('button').setAttribute('aria-controls', id);
        const noExtrato = el('a', 'fin-botao fin-botao-linha fin-ver-no-extrato', T_EXTRATO.verNoExtrato);
        noExtrato.href = enderecoDoExtrato({ categoria: l.id, mes });
        noExtrato.setAttribute('aria-label', `${T_EXTRATO.verNoExtrato}: ${l.nome} de ${soOMes(mes)}`);
        caixaDaLista.append(conteudoDaLista(chave, `Transações de ${l.nome} em ${soOMes(mes)}`, (t, linha) => botaoDeAcao(T.corrigir, `${T.corrigir} ${linha.titulo} de ${linha.dia}`, `corrigir:${t.ref}`,
          () => abrir(t, lado, { natureza: 'gasto', categoriaId: l.id, categoria: l.nome, source: t.source, extraordinario: false, emAberto: false }, { foco: `corrigir:${t.ref}`, reserva: chave }))));
        caixaDaLista.append(noExtrato);
        td.append(caixaDaLista);
        linhaDaLista.append(td);
        corpo.append(linhaDaLista);
      }
    }
    t.append(el('caption', 'fin-so-leitor', `Gastos da ${NOMES_DOS_LADOS[lado]} por Categoria em ${nomeDoMes(mes)}`), topo, corpo);
    return t;
  }

  function emAbertoDoLado(lado, n) {
    const no = el('div', 'fin-em-aberto');
    if (!n) {
      const linha = el('p', 'fin-em-aberto-linha');
      linha.append(icone(ICONES_DO_EXTRATO.visto, 18), T.tudoClassificado);
      no.append(linha);
      return no;
    }
    const chave = `aberto:${lado}`;
    const aberta = abertas.has(chave);
    const textos = emAberto(n, lado);
    const linha = el('div', 'fin-em-aberto-linha');
    const frase = el('p');
    frase.append(el('strong', '', textos.titulo), T.foraDosTotais);
    if (aberta) frase.append(` ${T.classifiqueAqui}`);
    const b = el('button', 'fin-botao fin-botao-linha', aberta ? T.esconder : textos.ver);
    b.type = 'button';
    b.dataset.foco = chave;
    b.setAttribute('aria-label', aberta ? textos.rotuloEsconder : textos.rotuloVer);
    b.setAttribute('aria-expanded', String(aberta));
    b.addEventListener('click', () => alternar(chave));
    linha.append(frase, b);
    no.append(linha);
    if (aberta) {
      const id = `fin-aberto-${lado}`;
      const lista = el('div', 'fin-lista');
      lista.id = id;
      b.setAttribute('aria-controls', id);
      lista.append(conteudoDaLista(chave, `Transações em aberto da ${NOMES_DOS_LADOS[lado]} em ${soOMes(mes)}`, (t, l) => botaoDeAcao(T.classificar, `${T.classificar} ${l.titulo} de ${l.dia}`, `classificar:${t.ref}`,
        () => abrir(t, lado, { natureza: null, categoriaId: null, categoria: '', source: null, extraordinario: t.extraordinary === true, emAberto: true }, { foco: `classificar:${t.ref}`, reserva: chave }))));
      no.append(lista);
    }
    return no;
  }

  function extraordinarioDoLado(lado, relatorio) {
    const { total, transactions } = relatorio.extraordinary;
    if (!transactions.length) return el('p', 'fin-rodape', semExtraordinario(mes));
    const no = el('section', 'fin-extra');
    const h4 = el('h4', 'fin-extra-titulo', T.extraordinario);
    h4.id = `fin-extra-${lado}`;
    no.setAttribute('aria-labelledby', h4.id);
    const cabeca = el('header', 'fin-conta-cabeca');
    cabeca.append(h4, el('span', 'fin-quando', T.extraordinarioNota), el('span', 'fin-folga'), el('span', 'fin-num fin-extra-total', dinheiro(total)));
    no.append(cabeca, listaDeTransacoes(transactions, `Transações extraordinárias da ${NOMES_DOS_LADOS[lado]} em ${soOMes(mes)}`, (t, linha) => botaoDeAcao(T.corrigir, `${T.corrigir} ${linha.titulo} de ${linha.dia}`, `corrigir:${t.ref}`,
      () => abrir(t, lado, { natureza: null, categoriaId: null, categoria: '', source: t.source, extraordinario: true, emAberto: false }, { foco: `corrigir:${t.ref}`, reserva: null }))));
    return no;
  }

  /** O resultado da última correção no lado: ✓ neutro, ou o erro com ⚠. Fica num role="status" que já existe. */
  function resultadoDoLado(lado) {
    const status = el('div', 'fin-envio-status');
    status.setAttribute('role', 'status');
    const r = resultados.get(lado);
    if (!r) return status;
    const caixaDoResultado = el('div', `fin-resultado${r.erro ? ' erro' : ''}`);
    const sinal = el('span', 'fin-resultado-icone');
    if (r.erro) {
      sinal.setAttribute('role', 'img');
      sinal.setAttribute('aria-label', 'Atenção');
      sinal.append(icone(ICONES_DOS_AVISOS_DE_FINANCAS.falta_de_saldo, 20));
    } else sinal.append(icone(ICONES_DO_EXTRATO.visto, 20));
    const p = el('p');
    p.append(el('strong', '', r.titulo));
    if (r.texto) p.append(' ', r.texto);
    caixaDoResultado.append(sinal, p);
    preencher(status, [caixaDoResultado], r);
    return status;
  }

  function lado(id) {
    const no = el('section', 'fin-conta fin-gastos-lado');
    const h3 = el('h3', 'fin-conta-nome', NOMES_DOS_LADOS[id]);
    h3.id = `fin-gastos-${id}`;
    // Recebe o foco (só por script) quando a Transação salva some e leva a lista dela junto.
    h3.tabIndex = -1;
    h3.dataset.foco = `lado:${id}`;
    no.setAttribute('aria-labelledby', h3.id);
    // Os 12 meses ficam enquanto o mês escolhido lê: o foco continua no mês que a pessoa escolheu.
    const doLado = serie(id);
    const doze = doLado ? [dozeMesesDoLado(id, doLado)] : [];
    const lido = lados[id];
    if (!lido) {
      const lendo = el('div');
      lendo.setAttribute('aria-busy', 'true');
      lendo.append(el('p', 'fin-aviso-conta', T.lendo), el('span', 'fin-esqueleto'), el('span', 'fin-esqueleto'));
      no.append(h3, lendo, ...doze);
      return no;
    }
    const { relatorio } = lido;
    const fora = lido.erro ? gastosForaDoAr(mes, { tentouEm: lido.tentouEm, erro: lido.erro, comDados: Boolean(relatorio) }) : null;
    if (!relatorio) {
      no.append(h3, caixa(fora.titulo, fora.texto, { erro: true, status: true }), ...doze);
      return no;
    }
    const cabeca = el('header', 'fin-conta-cabeca');
    const media = el('span', 'fin-quando', `${rotuloDaMedia(mes)}: `);
    media.append(el('span', 'fin-num', dinheiro(relatorio.average)));
    cabeca.append(h3, media, el('span', 'fin-folga'), el('span', 'fin-num fin-saldo', dinheiro(relatorio.total)));
    no.append(cabeca);
    if (fora) no.append(caixa(fora.titulo, fora.texto, { erro: true, status: true }));
    no.append(resultadoDoLado(id));
    const naoGastos = foraDosGastos(id, relatorio.outsideSpending);
    if (mesSemGastos(relatorio)) {
      const vazio = semGastos(id, mes);
      no.append(caixa(vazio.titulo, vazio.texto, { link: vazio.link }));
    } else {
      no.append(emAbertoDoLado(id, relatorio.openCount));
      if (linhasDosGastos(relatorio).length) no.append(figura(bala(balasDoMes(relatorio, id, mes, coresDasCategorias(serie(id))))), tabelaDoLado(id, relatorio));
      no.append(extraordinarioDoLado(id, relatorio));
    }
    if (naoGastos) no.append(el('p', 'fin-rodape', naoGastos));
    no.append(...doze);
    return no;
  }

  /** Os 12 meses do lado em barras empilhadas; o nome de cada mês (e o clique no gráfico) leva a seção a ele. */
  function dozeMesesDoLado(id, doLado) {
    const no = el('section', 'fin-doze-meses');
    const h4 = el('h4', 'fin-extra-titulo', `Últimos ${doLado.months.length} meses`);
    h4.id = `fin-doze-${id}`;
    no.setAttribute('aria-labelledby', h4.id);
    const d = dozeMeses(doLado, coresDasCategorias(doLado));
    no.append(h4, figura(barras(d), {
      atual: d.meses.indexOf(mes),
      rotulo: d.rotuloDoMes,
      foco: (i) => `doze:${id}:${d.meses[i]}`,
      escolher: (i) => irPara(d.meses[i]),
    }));
    return no;
  }

  function navegacao() {
    const nav = el('nav', 'fin-meses');
    nav.setAttribute('aria-label', T.navegacao);
    const passo = (n, caminho, rotulo, foco) => {
      const b = el('button', 'fin-mes-passo');
      b.type = 'button';
      b.dataset.foco = foco;
      b.setAttribute('aria-label', rotulo);
      b.append(icone(caminho, 16));
      // aria-disabled, não disabled: no mês de hoje o foco fica no › em vez de cair no body.
      if (n > 0 && mes >= mesDeHoje(projecao)) b.setAttribute('aria-disabled', 'true');
      b.addEventListener('click', () => b.getAttribute('aria-disabled') !== 'true' && trocarMes(n));
      return b;
    };
    nav.append(passo(-1, SETA_ANTERIOR, rotuloDoMesAnterior(mes), 'mes:anterior'), el('span', 'fin-mes', nomeDoMes(mes)), passo(1, SETA_PROXIMA, rotuloDoProximoMes(mes), 'mes:proximo'));
    return nav;
  }

  return {
    janela,
    /** A janela de correção, para o Extrato abrir com a mesma: (transacao, lado, atual, foco, aoSalvar). */
    corrigir: abrir,
    /** A Projeção da última leitura: o mês de hoje e os nomes das contas vêm dela. */
    usar(p) { projecao = p; },
    ler,
    /** O que a tela mostra, para a releitura saber se mudou. */
    retrato: () => JSON.stringify([mes, lados, [...listas]]),
    /** A seção inteira (só no painel largo). */
    secao() {
      if (!projecao) return null;
      mes ??= mesDeHoje(projecao);
      const { no, h2 } = secao(T.titulo);
      const topo = el('header', 'fin-gastos-topo');
      no.prepend(topo);
      topo.append(h2, el('span', 'fin-folga'), navegacao());
      const grade = el('div', 'fin-lados');
      grade.append(...LADOS.map(lado));
      no.append(grade, el('p', 'fin-rodape', T.rodape));
      return no;
    },
  };
}
