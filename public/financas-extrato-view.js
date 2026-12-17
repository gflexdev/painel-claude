// O Extrato na visão Finanças (gflexdev/financas#42, #/financas/extrato): todas as Transações da Casa e da GFLEX, a mais
// nova primeiro, em grupos por dia (com o saldo do fim do dia quando o filtro é uma conta), em páginas ("Ver mais
// antigas"). Os filtros vão no endereço (menos a busca, que vai só no corpo do POST); no painel largo, numa fileira
// acima da lista, aplicados ao mudar; no celular, numa folha de baixo aberta por "Filtrar (N)". Corrigir e Classificar
// abrem a janela dos Gastos (financas-gastos-view.js), só no painel largo. No rodapé, o que ficou fora dos Gastos.
// Lê POST /api/financas/extrato ao abrir a área e a cada filtro, e as Categorias dos dois lados para os nomes.
import { fecharAoTocarFora } from './fechar-fora.js';
import { el } from './format.js';
import { FECHAR, icone, ICONES_DO_EXTRATO, ICONES_DOS_AVISOS_DE_FINANCAS } from './icone.js';
import { NOMES_DOS_LADOS, plural } from './financas.js';
import {
  comLado, comPeriodo, corpoDaBusca, diasDoExtrato, enderecoDoExtrato, erroDoExtrato, filtroDoEndereco, NATUREZAS_DO_EXTRATO, opcoesDoPeriodo, PAGINA_DO_EXTRATO,
  quantosFiltros, rodapeDoExtrato, semTransacoes, TEXTOS_DO_EXTRATO as T,
} from './financas-extrato.js';
import { createRegras } from './financas-regras-view.js';

const LADOS = ['casa', 'gflex'];
/** Depois de corrigir, relê o que já estava na tela (até o máximo de uma página do serviço). */
const MAXIMO_DO_SERVICO = 200;

/**
 * @param {{ api: object, celular: MediaQueryList, repintar: () => void, preencher: Function, caixa: Function, corrigir: Function }} deps
 *   corrigir: a janela dos Gastos, (transacao, lado, atual, foco, aoSalvar).
 */
export function createExtrato({ api, celular, repintar, preencher, caixa, corrigir }) {
  let filtro = {};
  /** O filtro que a lista mostra, em JSON; null antes de abrir (e depois de travar). */
  let chave = null;
  let busca = '';
  /** A busca de agora: { transacoes, saldos, cursor, fora }; null enquanto lê a primeira página. */
  let lista = null;
  let erro = null;
  let lendoMais = false;
  let erroMais = null;
  let pedido = 0;
  /** As Categorias dos dois lados ({ id, lado, nome }), lidas uma vez. */
  let categorias = null;
  /** As contas que o serviço devolveu (com os cartões, que a Projeção não traz). */
  let contas = [];
  /** O resultado da última correção feita daqui, até a próxima busca. */
  let resultado = null;
  /** Depois de um filtro escolhido aqui: { anunciar } até o leitor de tela ouvir quantas Transações vieram. */
  let achadas = null;

  // ---------- Leitura ----------

  async function lerCategorias() {
    if (categorias) return;
    try {
      const listas = await Promise.all(LADOS.map((lado) => api.get(`/api/financas/categorias?lado=${lado}`)));
      categorias = listas.flat().map((c) => ({ id: c.id, lado: c.side, nome: c.name })).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
    } catch { /* sem os nomes, a linha diz "Gasto" e o filtro fica sem Categorias */ }
  }

  /** Uma página: a primeira (troca a lista) ou a seguinte (`mais`, junta à lista). */
  async function buscar({ mais = false, limite = PAGINA_DO_EXTRATO } = {}) {
    const meu = mais ? pedido : ++pedido;
    const corpo = corpoDaBusca(filtro, { busca, cursor: mais ? lista.cursor : null, limite });
    try {
      const [pagina] = await Promise.all([api.post('/api/financas/extrato', corpo), lerCategorias()]);
      if (meu !== pedido) return;
      contas = pagina.accounts;
      const antes = mais ? lista : { transacoes: [], saldos: {} };
      lista = {
        transacoes: [...antes.transacoes, ...pagina.transactions],
        saldos: { ...antes.saldos, ...pagina.dayBalances },
        cursor: pagina.nextCursor,
        fora: pagina.outsideSpending,
      };
      erro = null;
      erroMais = null;
    } catch (error) {
      if (meu !== pedido) return;
      if (mais) erroMais = error.message;
      else erro = error.message;
    }
    lendoMais = false;
    repintar();
  }

  function recomecar(pintar) {
    lista = null;
    erro = null;
    erroMais = null;
    lendoMais = false;
    resultado = null;
    buscar();
    if (pintar) repintar();
  }

  /** O endereço mudou (um link de outra área, o voltar do Chrome)? Lê de novo. Devolve se mudou. */
  function seguir(hash, pintar = true) {
    const novo = filtroDoEndereco(hash);
    const nova = JSON.stringify(novo);
    if (nova === chave) return false;
    filtro = novo;
    chave = nova;
    recomecar(pintar);
    return true;
  }

  /** Um filtro escolhido aqui: troca o endereço sem nova entrada no histórico (o voltar sai do Extrato) e lê. */
  function aplicar(novo, novaBusca = busca) {
    busca = String(novaBusca ?? '').trim();
    history.replaceState(null, '', location.pathname + location.search + enderecoDoExtrato(novo));
    filtro = filtroDoEndereco(location.hash);
    chave = JSON.stringify(filtro);
    achadas = { anunciar: true };
    recomecar(true);
  }

  function lerMais() {
    if (lendoMais || !lista?.cursor) return;
    lendoMais = true;
    erroMais = null;
    repintar();
    buscar({ mais: true });
  }

  /** Corrigido daqui: o resultado fica acima da lista e o que já estava na tela é relido (a classificação mudou). */
  function depoisDaCorrecao(r) {
    resultado = r;
    buscar({ limite: Math.min(MAXIMO_DO_SERVICO, Math.max(PAGINA_DO_EXTRATO, lista?.transacoes.length ?? 0)) });
  }

  /** O "Regras (N)" do topo (gflexdev/financas#43): uma Regra mudada muda a classificação, e a lista é relida. */
  const regras = createRegras({ api, repintar, nomes: () => ({ categorias: categorias ?? [], contas }), aoMudar: () => recomecar(false) });

  // ---------- Os filtros ----------

  const folha = el('dialog', 'picker fin-janela');
  folha.id = 'fin-filtros';
  folha.setAttribute('aria-labelledby', 'fin-filtros-titulo');
  fecharAoTocarFora(folha);
  folha.addEventListener('close', () => document.querySelector('[data-foco="ext:filtrar"]')?.focus());

  const nomeDaConta = (ref) => contas.find((c) => c.ref === ref)?.name;

  function campo(rotulo, controle) {
    const no = el('div', 'fin-campo fin-ext-campo');
    const label = el('label', '', rotulo);
    label.htmlFor = controle.id;
    no.append(label, controle);
    return no;
  }

  function seletor(id, nome, opcoes, valor) {
    const s = el('select', 'launch-input');
    s.id = id;
    s.name = nome;
    s.dataset.foco = `ext:${id}`;
    s.append(...opcoes.map((o) => {
      const opcao = el('option', '', o.rotulo);
      opcao.value = o.valor;
      return opcao;
    }));
    s.value = valor ?? '';
    return s;
  }

  /** O que o formulário diz: o filtro (sem a conta e a Categoria do outro lado) e a busca. */
  function lerFormulario(form) {
    const v = (nome) => form.elements[nome]?.value ?? '';
    const lado = v('lado');
    const conta = contas.find((c) => c.ref === v('conta'));
    const categoria = categorias?.find((c) => c.id === v('categoria'));
    const novo = {
      lado,
      conta: lado && conta && conta.side !== lado ? '' : v('conta'),
      natureza: v('natureza'),
      categoria: lado && categoria && categoria.lado !== lado ? '' : v('categoria'),
      aberto: form.elements.aberto.checked,
    };
    return { filtro: comPeriodo(novo, v('periodo'), { de: v('de'), ate: v('ate') }), busca: v('busca') };
  }

  /**
   * O formulário dos filtros. `prefixo` separa os ids do da fileira e o da folha. Na fileira (`aoVivo`), mudar aplica;
   * a busca vai pelo Buscar (ou Enter). Na folha, tudo vai pelo "Mostrar as Transações".
   */
  function formulario(prefixo, hoje, aoVivo) {
    const form = el('form', `fin-ext-filtros${aoVivo ? '' : ' fin-janela-form'}`);
    form.noValidate = true;
    form.setAttribute('aria-label', T.filtros);
    const id = (nome) => `fin-ext-${prefixo}-${nome}`;
    const daConta = contas.filter((c) => !filtro.lado || c.side === filtro.lado);
    const opcoesDeConta = [{ valor: '', rotulo: T.todas }, ...daConta.map((c) => ({ valor: c.ref, rotulo: comLado(c.name, c.side, filtro) }))];
    if (filtro.conta && !opcoesDeConta.some((o) => o.valor === filtro.conta)) opcoesDeConta.push({ valor: filtro.conta, rotulo: nomeDaConta(filtro.conta) ?? 'A conta escolhida' });
    const daCategoria = (categorias ?? []).filter((c) => !filtro.lado || c.lado === filtro.lado);
    const opcoesDeCategoria = [{ valor: '', rotulo: T.todas }, ...daCategoria.map((c) => ({ valor: c.id, rotulo: comLado(c.nome, c.lado, filtro) }))];
    if (filtro.categoria && !opcoesDeCategoria.some((o) => o.valor === filtro.categoria)) opcoesDeCategoria.push({ valor: filtro.categoria, rotulo: 'A Categoria escolhida' });
    const periodo = opcoesDoPeriodo(filtro, hoje);

    const de = el('input', 'launch-input');
    de.type = 'date';
    de.id = id('de');
    de.name = 'de';
    de.dataset.foco = `ext:${id('de')}`;
    de.value = periodo.valor === 'escolher' ? filtro.de ?? '' : '';
    const ate = el('input', 'launch-input');
    ate.type = 'date';
    ate.id = id('ate');
    ate.name = 'ate';
    ate.dataset.foco = `ext:${id('ate')}`;
    ate.value = periodo.valor === 'escolher' ? filtro.ate ?? '' : '';
    const datas = el('div', 'fin-ext-datas');
    datas.append(campo(T.de, de), campo(T.ate, ate));
    datas.hidden = periodo.valor !== 'escolher';

    const marca = el('input');
    marca.type = 'checkbox';
    marca.name = 'aberto';
    marca.checked = Boolean(filtro.aberto);
    marca.dataset.foco = `ext:${id('aberto')}`;
    const aberto = el('label', 'fin-opcao fin-ext-aberto');
    aberto.append(marca, T.soEmAberto);

    const texto = el('input', 'launch-input');
    texto.type = 'search';
    texto.id = id('busca');
    texto.name = 'busca';
    texto.value = busca;
    texto.maxLength = 200;
    texto.autocomplete = 'off';
    texto.dataset.foco = `ext:${id('busca')}`;
    const buscaNo = el('div', 'fin-ext-busca');
    buscaNo.append(campo(T.busca, texto));

    const seletorDoPeriodo = seletor(id('periodo'), 'periodo', periodo.opcoes, periodo.valor);
    form.append(
      campo(T.lado, seletor(id('lado'), 'lado', [{ valor: '', rotulo: T.osDois }, ...LADOS.map((l) => ({ valor: l, rotulo: NOMES_DOS_LADOS[l] }))], filtro.lado)),
      campo(T.conta, seletor(id('conta'), 'conta', opcoesDeConta, filtro.conta)),
      campo(T.periodo, seletorDoPeriodo),
      datas,
      campo(T.natureza, seletor(id('natureza'), 'natureza', [{ valor: '', rotulo: T.todasNaturezas }, ...NATUREZAS_DO_EXTRATO], filtro.natureza)),
      campo(T.categoria, seletor(id('categoria'), 'categoria', opcoesDeCategoria, filtro.categoria)),
      aberto,
      buscaNo,
    );

    const botoes = el('div', 'fin-ext-botoes');
    if (aoVivo) {
      const buscar = el('button', 'fin-botao', T.buscar);
      buscar.type = 'submit';
      buscar.dataset.foco = 'ext:buscar';
      buscaNo.append(buscar);
    } else {
      const mostrar = el('button', 'fin-botao', T.mostrar);
      mostrar.type = 'submit';
      botoes.append(mostrar);
    }
    if (quantosFiltros(filtro, busca)) {
      const limpar = el('button', 'fin-botao', T.limpar);
      limpar.type = 'button';
      limpar.dataset.foco = 'ext:limpar';
      limpar.addEventListener('click', () => {
        if (!aoVivo) folha.close();
        aplicar({}, '');
        if (aoVivo) setTimeout(() => document.querySelector(`[data-foco="ext:${id('lado')}"]`)?.focus());
      });
      botoes.append(limpar);
    }
    if (botoes.childElementCount) form.append(botoes);

    // "Escolher datas" só mostra os campos: o período vale quando uma data chega.
    seletorDoPeriodo.addEventListener('change', () => { datas.hidden = seletorDoPeriodo.value !== 'escolher'; });
    // A data vale quando o foco sai das duas datas (ou no Enter): digitando, o Chrome manda um change a cada dígito do
    // ano (0002, 0020, 0202…), e aplicar ali redesenharia o campo no meio da data.
    let datasMudaram = false;
    form.addEventListener('change', (event) => {
      if (!aoVivo || event.target === texto) return;
      if (event.target === de || event.target === ate) { datasMudaram = true; return; }
      if (event.target === seletorDoPeriodo && seletorDoPeriodo.value === 'escolher') return;
      const lido = lerFormulario(form);
      aplicar(lido.filtro, busca);
    });
    datas.addEventListener('focusout', (event) => {
      if (!aoVivo || !datasMudaram || datas.contains(event.relatedTarget)) return;
      datasMudaram = false;
      // Depois que o foco chega ao campo seguinte: a pintura devolve o foco a ele (pelo data-foco), não ao <body>.
      setTimeout(() => aplicar(lerFormulario(form).filtro, busca));
    });
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      datasMudaram = false;
      const lido = lerFormulario(form);
      if (!aoVivo) folha.close();
      aplicar(lido.filtro, lido.busca);
    });
    return form;
  }

  function abrirFolha(hoje) {
    const card = el('div', 'picker-card');
    const cabeca = el('header', 'picker-head');
    const titulo = el('h2', '', T.filtrar);
    titulo.id = 'fin-filtros-titulo';
    const fechar = el('form');
    fechar.method = 'dialog';
    const x = el('button', 'close');
    x.type = 'submit';
    x.setAttribute('aria-label', 'Fechar');
    x.append(icone(FECHAR, 17));
    fechar.append(x);
    cabeca.append(titulo, fechar);
    card.append(cabeca, formulario('folha', hoje, false));
    folha.replaceChildren(card);
    folha.showModal();
    folha.querySelector('select')?.focus();
  }

  // ---------- A lista ----------

  function botao(texto, foco, acao, { rotulo = '', classe = 'fin-botao', ocupado = false } = {}) {
    const b = el('button', classe, texto);
    b.type = 'button';
    b.dataset.foco = foco;
    if (rotulo) b.setAttribute('aria-label', rotulo);
    if (ocupado) b.setAttribute('aria-disabled', 'true');
    b.addEventListener('click', () => !ocupado && acao());
    return b;
  }

  function linha(t, l) {
    const li = el('li', 'fin-ext-linha');
    const texto = el('div', 'fin-ext-texto');
    texto.append(el('span', 'fin-ext-titulo', l.titulo));
    if (l.onde) texto.append(el('span', 'fin-ext-onde', l.onde));
    const classe = el('div', 'fin-ext-classe');
    classe.append(el('span', `fin-ext-categoria${l.emAberto ? ' aberto' : ''}`, l.classe));
    if (l.decisao) classe.append(el('span', 'fin-ext-decisao', l.decisao));
    li.append(texto, classe, el('span', 'fin-num fin-ext-valor', l.valor));
    // Corrigir e Classificar ficam no painel largo.
    if (!celular.matches) {
      const verbo = l.emAberto ? T.classificar : T.corrigir;
      const foco = `ext:corrigir:${t.ref}`;
      li.append(botao(verbo, foco, () => corrigir(t, t.side, l.atual, { foco, reserva: 'ext:lista' }, depoisDaCorrecao), {
        rotulo: `${verbo} ${l.titulo} de ${l.dia}`, classe: 'fin-botao fin-botao-linha',
      }));
    }
    return li;
  }

  function dias() {
    const nomes = { contas: new Map(contas.map((c) => [c.ref, c])), categorias: new Map((categorias ?? []).map((c) => [c.id, c.nome])) };
    const porId = new Map(lista.transacoes.map((t) => [t.ref, t]));
    const no = el('div', 'fin-ext-dias');
    no.tabIndex = -1;
    no.dataset.foco = 'ext:lista';
    for (const d of diasDoExtrato(lista.transacoes, filtro.conta ? lista.saldos : null, nomes)) {
      const grupo = el('section', 'fin-ext-dia');
      const h3 = el('h3', 'fin-ext-dia-titulo', d.titulo);
      h3.id = `fin-ext-dia-${d.data}`;
      grupo.setAttribute('aria-labelledby', h3.id);
      const cabeca = el('header', 'fin-ext-dia-cabeca');
      cabeca.append(h3);
      if (d.saldo) cabeca.append(el('span', `fin-num fin-ext-saldo${d.negativo ? ' falta' : ''}`, d.saldo));
      const ul = el('ul', 'fin-ext-linhas');
      ul.append(...d.linhas.map((l) => linha(porId.get(l.ref), l)));
      grupo.append(cabeca, ul);
      no.append(grupo);
    }
    return no;
  }

  /** O resultado da última correção: ✓ neutro ou ⚠ no erro, num role="status" que já existe. */
  /** Quantas Transações o filtro achou, só para o leitor de tela (a lista troca sem aviso), uma vez por filtro. */
  function statusDoFiltro() {
    const p = el('p', 'fin-so-leitor');
    p.setAttribute('role', 'status');
    if (!lista || !achadas) return p;
    const n = lista.transacoes.length;
    const texto = n ? `${plural(n, 'Transação', 'Transações')}${lista.cursor ? ' ou mais' : ''}` : semTransacoes(filtro, busca).titulo;
    preencher(p, [texto], achadas);
    return p;
  }

  function statusDaCorrecao() {
    const status = el('div', 'fin-envio-status');
    status.setAttribute('role', 'status');
    if (!resultado) return status;
    const caixaDoResultado = el('div', `fin-resultado${resultado.erro ? ' erro' : ''}`);
    const sinal = el('span', 'fin-resultado-icone');
    if (resultado.erro) {
      sinal.setAttribute('role', 'img');
      sinal.setAttribute('aria-label', 'Atenção');
      sinal.append(icone(ICONES_DOS_AVISOS_DE_FINANCAS.falta_de_saldo, 20));
    } else sinal.append(icone(ICONES_DO_EXTRATO.visto, 20));
    const p = el('p');
    p.append(el('strong', '', resultado.titulo));
    if (resultado.texto) p.append(' ', resultado.texto);
    caixaDoResultado.append(sinal, p);
    preencher(status, [caixaDoResultado], resultado);
    return status;
  }

  function maisAntigas() {
    const no = el('div', 'fin-ext-mais');
    if (lista.cursor) {
      no.append(botao(lendoMais ? T.lendoMais : T.maisAntigas, 'ext:mais', lerMais, { ocupado: lendoMais }));
      const status = el('span', 'fin-dica');
      status.setAttribute('role', 'status');
      if (erroMais) status.append(erroDoExtrato(erroMais));
      no.append(status);
    } else {
      // A última página tirou o botão: o foco fica no fim da lista, não cai no body.
      const fim = el('p', 'fin-rodape', T.fim);
      fim.tabIndex = -1;
      fim.dataset.foco = 'ext:mais';
      no.append(fim);
    }
    return no;
  }

  return {
    /** A folha dos filtros do celular, fora da raiz (a pintura troca a raiz inteira). */
    folha,
    seguir,
    /** Travou: esquece o que leu (valores e descrições não ficam na tela nem na memória da visão). */
    limpar() {
      pedido += 1;
      filtro = {};
      chave = null;
      busca = '';
      lista = null;
      erro = null;
      categorias = null;
      contas = [];
      resultado = null;
      achadas = null;
      regras.limpar();
      if (folha.open) folha.close();
    },
    /** O conteúdo da área: os filtros, o resultado da correção, os dias e o rodapé. */
    secao(p) {
      seguir(location.hash, false);
      const nos = [];
      if (celular.matches) {
        const n = quantosFiltros(filtro, busca);
        const topo = el('div', 'fin-ext-topo');
        topo.append(botao(n ? `${T.filtrar} (${n})` : T.filtrar, 'ext:filtrar', () => abrirFolha(p.today), { rotulo: n ? `${T.filtrar}, ${n} ${n === 1 ? 'filtro ligado' : 'filtros ligados'}` : '' }));
        nos.push(topo);
      } else {
        // As Regras ficam no painel largo, como Corrigir e Classificar.
        const topo = el('div', 'fin-ext-topo');
        topo.append(regras.link());
        nos.push(topo, formulario('fileira', p.today, true));
      }
      nos.push(statusDaCorrecao(), statusDoFiltro());
      if (!lista) {
        if (erro) {
          const falhou = caixa(T.naoLi, erroDoExtrato(erro), { erro: true, status: true });
          falhou.append(botao(T.tentarDeNovo, 'ext:tentar', () => recomecar(true)));
          nos.push(falhou);
        }
        else {
          const lendo = el('div', 'fin-caixa');
          lendo.setAttribute('aria-busy', 'true');
          lendo.append(el('p', 'fin-caixa-texto', T.lendo), el('span', 'fin-esqueleto'), el('span', 'fin-esqueleto'), el('span', 'fin-esqueleto'));
          nos.push(lendo);
        }
        return nos;
      }
      if (erro) {
        const falhou = caixa(T.naoReli, `${erroDoExtrato(erro)} O que se vê é da última leitura.`, { erro: true, status: true });
        falhou.append(botao(T.tentarDeNovo, 'ext:tentar', () => recomecar(true)));
        nos.push(falhou);
      }
      if (!lista.transacoes.length) {
        const vazio = semTransacoes(filtro, busca);
        nos.push(caixa(vazio.titulo, vazio.texto));
      } else nos.push(dias(), maisAntigas());
      const fora = rodapeDoExtrato(filtro, lista.fora);
      if (fora) nos.push(el('p', 'fin-rodape', fora));
      return nos;
    },
  };
}
