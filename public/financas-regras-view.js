// As Regras pela tela (gflexdev/financas#43, sem quadro): o "Regras (N)" no topo do Extrato abre a lista das Regras numa
// janela (<dialog class="picker">), com o trecho, o que cada uma decide, os filtros e quantas Transações ela decide hoje.
// Editar troca a lista pelo formulário na mesma janela; Apagar pergunta antes, com confirmar(). Só no painel largo, como
// Corrigir e Classificar. Lê GET /api/financas/regras ao abrir o Extrato e depois de cada mudança; edita com PUT e apaga
// com DELETE /api/financas/regras/<id>.
import { confirmar } from './confirmacao.js';
import { fecharAoTocarFora } from './fechar-fora.js';
import { el } from './format.js';
import { FECHAR, icone, ICONES_DO_EXTRATO, ICONES_DOS_AVISOS_DE_FINANCAS } from './icone.js';
import { naturezasDoLado, NOMES_DOS_LADOS } from './financas.js';
import { comLado } from './financas-extrato.js';
import { confirmacaoDeApagar, linhaDaRegra, pedidoDaEdicao, rotuloDasRegras, TEXTOS_DAS_REGRAS as T } from './financas-regras.js';

/**
 * @param {{ api: object, repintar: () => void, nomes: () => { categorias: { id: string, lado: string, nome: string }[], contas: { ref: string, name: string }[] },
 *   aoMudar: () => void }} deps  aoMudar: a classificação mudou (o Extrato relê).
 */
export function createRegras({ api, repintar, nomes, aoMudar }) {
  /** A lista do serviço; null antes de ler (ou depois de travar). */
  let regras = null;
  let erro = null;
  let lendo = false;
  let pedido = 0;
  /** O resultado da última edição ou do apagar, no alto da lista: { titulo, texto, erro }. */
  let resultado = null;
  let salvando = false;
  /** O formulário da edição está na janela: uma leitura que chega não o troca pela lista. */
  let editando = false;

  const janela = el('dialog', 'picker fin-janela');
  janela.id = 'fin-regras';
  janela.setAttribute('aria-labelledby', 'fin-regras-titulo');
  fecharAoTocarFora(janela, { podeFechar: () => !salvando });
  janela.addEventListener('close', () => {
    resultado = null;
    document.querySelector('[data-foco="ext:regras"]')?.focus();
  });
  const confirmacao = el('dialog', 'carga-confirm');
  confirmacao.id = 'fin-regras-confirmar';
  // Apagada, o Apagar sumiu: o foco vai ao status da lista, que diz o que aconteceu.
  confirmacao.addEventListener('close', () => { if (!janela.contains(document.activeElement)) janela.querySelector('[data-foco="regras:status"]')?.focus(); });
  let montada = false;

  async function ler() {
    const meu = ++pedido;
    lendo = true;
    try {
      const lidas = await api.get('/api/financas/regras');
      if (meu !== pedido) return;
      regras = lidas;
      erro = null;
    } catch (error) {
      if (meu !== pedido) return;
      erro = error.message;
    }
    lendo = false;
    repintar();
    if (janela.open && !editando) {
      lista();
      // A lista refeita leva junto o que tinha o foco: ele volta ao ✕, não ao body com a janela aberta.
      if (!janela.contains(document.activeElement)) janela.querySelector('.close')?.focus();
    }
  }

  const mapas = () => {
    const { categorias, contas } = nomes();
    return { categorias: new Map(categorias.map((c) => [c.id, c.nome])), contas: new Map(contas.map((c) => [c.ref, c.name])) };
  };

  function cabeca(texto) {
    const no = el('header', 'picker-head');
    const titulo = el('h2', '', texto);
    titulo.id = 'fin-regras-titulo';
    const fechar = el('form');
    fechar.method = 'dialog';
    const x = el('button', 'close');
    x.type = 'submit';
    x.setAttribute('aria-label', 'Fechar');
    x.append(icone(FECHAR, 17));
    fechar.append(x);
    no.append(titulo, fechar);
    return no;
  }

  function botao(texto, rotulo, foco, acao) {
    const b = el('button', 'fin-botao fin-botao-linha', texto);
    b.type = 'button';
    b.dataset.foco = foco;
    b.setAttribute('aria-label', rotulo);
    b.addEventListener('click', acao);
    return b;
  }

  function caixaDoResultado({ titulo, texto, erro: falhou }) {
    const caixa = el('div', `fin-resultado${falhou ? ' erro' : ''}`);
    const sinal = el('span', 'fin-resultado-icone');
    if (falhou) {
      sinal.setAttribute('role', 'img');
      sinal.setAttribute('aria-label', 'Atenção');
      sinal.append(icone(ICONES_DOS_AVISOS_DE_FINANCAS.falta_de_saldo, 20));
    } else sinal.append(icone(ICONES_DO_EXTRATO.visto, 20));
    const p = el('p');
    p.append(el('strong', '', titulo));
    if (texto) p.append(' ', texto);
    caixa.append(sinal, p);
    return caixa;
  }

  /** A lista na janela: o resultado da última mudança, a ajuda e uma linha por Regra com Editar e Apagar. */
  function lista() {
    editando = false;
    const card = el('div', 'picker-card');
    const status = el('div', 'fin-janela-status');
    status.setAttribute('role', 'status');
    status.tabIndex = -1;
    status.dataset.foco = 'regras:status';
    if (resultado) status.append(caixaDoResultado(resultado));
    const corpo = el('div', 'fin-janela-form');
    corpo.append(status, el('p', 'fin-dica fin-regras-ajuda', T.ajuda));
    if (!regras) {
      if (erro) {
        corpo.append(caixaDoResultado({ titulo: T.naoLi, texto: `(${erro}).`, erro: true }));
        const tentar = el('button', 'fin-botao', T.tentarDeNovo);
        tentar.type = 'button';
        tentar.addEventListener('click', () => {
          erro = null;
          lista();
          janela.querySelector('.close')?.focus();
          ler();
        });
        corpo.append(tentar);
      } else corpo.append(el('p', 'fin-dica', T.lendo));
    } else if (!regras.length) {
      const vazio = el('p', 'fin-dica');
      vazio.append(el('strong', '', T.vazia), '. ', T.vaziaTexto);
      corpo.append(vazio);
    } else {
      const ul = el('ul', 'fin-regras-linhas');
      const nomesDeAgora = mapas();
      for (const r of regras) {
        const l = linhaDaRegra(r, nomesDeAgora);
        const li = el('li', 'fin-regras-linha');
        const texto = el('div', 'fin-regras-texto');
        texto.append(el('span', 'fin-regras-trecho', `“${l.trecho}”`), el('span', 'fin-regras-decide', l.decide), el('span', 'fin-regras-filtros', `${l.filtros} · ${l.alcance}`));
        const acoes = el('div', 'fin-regras-acoes');
        acoes.append(
          botao(T.editar, `${T.editar} a Regra “${l.trecho}”`, `regras:editar:${r.id}`, () => editar(r)),
          botao(T.apagar, `${T.apagar} a Regra “${l.trecho}”`, `regras:apagar:${r.id}`, () => apagar(r, l)),
        );
        li.append(texto, acoes);
        ul.append(li);
      }
      corpo.append(ul);
    }
    card.append(cabeca(T.titulo), corpo);
    janela.replaceChildren(card);
  }

  function apagar(regra, linha) {
    confirmar(confirmacao, {
      ...confirmacaoDeApagar(linha, regra),
      agir: async () => {
        await api.delete(`/api/financas/regras/${encodeURIComponent(regra.id)}`);
        resultado = { titulo: T.apagada, texto: T.valeJa };
        aoMudar();
        await ler();
      },
    });
  }

  function campo(id, rotulo, controle) {
    const no = el('div', 'fin-campo');
    const label = el('label', '', rotulo);
    label.htmlFor = id;
    controle.id = id;
    no.append(label, controle);
    return no;
  }

  function seletor(opcoes, valor) {
    const s = el('select', 'launch-input');
    s.append(...opcoes.map(([v, rotulo]) => {
      const o = el('option', '', rotulo);
      o.value = v;
      return o;
    }));
    s.value = valor ?? '';
    return s;
  }

  /** O formulário da edição, na mesma janela: o trecho, o lado, o sinal e o que a Regra decide. */
  function editar(regra) {
    editando = true;
    const card = el('div', 'picker-card');
    const form = el('form', 'fin-janela-form');
    form.noValidate = true;
    const trecho = el('input', 'launch-input');
    trecho.autocomplete = 'off';
    trecho.maxLength = 200;
    trecho.value = regra.match;
    const lado = seletor([['', T.osDois], ...Object.entries(NOMES_DOS_LADOS)], regra.side);
    const sinal = seletor([['', T.qualquerSinal], ['saida', T.saidas], ['entrada', T.entradas]], regra.sign);

    const naturezas = el('fieldset', 'fin-campo');
    naturezas.setAttribute('role', 'radiogroup');
    const legenda = el('legend', '', T.decide);
    legenda.id = 'fin-regras-decide';
    naturezas.setAttribute('aria-labelledby', legenda.id);
    const opcoes = el('div', 'fin-opcoes');
    naturezas.append(legenda, opcoes);
    const categoria = el('select', 'launch-input');
    const campoCategoria = campo('fin-regras-categoria', T.categoria, categoria);

    let natureza = regra.categoryId ? 'gasto' : regra.nature;
    let categoriaId = regra.categoryId ?? '';
    /** As escolhas seguem o lado: o Repasse à esposa só fora da GFLEX, e as Categorias do lado (dos dois sem lado). */
    function opcoesDoLado() {
      const l = lado.value;
      opcoes.replaceChildren(...naturezasDoLado(l === 'gflex' ? 'gflex' : 'casa').map((n) => {
        const rotulo = el('label', 'fin-opcao');
        const radio = el('input');
        radio.type = 'radio';
        radio.name = 'natureza';
        radio.value = n.valor;
        radio.checked = natureza === n.valor;
        rotulo.append(radio, n.rotulo);
        return rotulo;
      }));
      const doLado = nomes().categorias.filter((c) => !l || c.lado === l);
      const vazia = el('option', '', T.escolhaCategoria);
      vazia.value = '';
      categoria.replaceChildren(vazia, ...doLado.map((c) => {
        const o = el('option', '', comLado(c.nome, c.lado, { lado: l }));
        o.value = c.id;
        return o;
      }));
      categoria.value = doLado.some((c) => c.id === categoriaId) ? categoriaId : '';
      campoCategoria.hidden = natureza !== 'gasto';
    }
    lado.addEventListener('change', opcoesDoLado);
    opcoes.addEventListener('change', (event) => { natureza = event.target.value; campoCategoria.hidden = natureza !== 'gasto'; });
    categoria.addEventListener('change', () => { categoriaId = categoria.value; });
    opcoesDoLado();

    const status = el('div', 'fin-janela-status');
    status.setAttribute('role', 'status');
    const botoes = el('footer', 'fin-janela-botoes');
    const cancelar = el('button', 'fin-botao', T.cancelar);
    cancelar.type = 'button';
    cancelar.addEventListener('click', () => {
      if (salvando) return;
      lista();
      janela.querySelector(`[data-foco="regras:editar:${CSS.escape(regra.id)}"]`)?.focus();
    });
    const salvar = el('button', 'fin-botao', T.salvar);
    salvar.type = 'submit';
    botoes.append(cancelar, salvar);
    form.append(
      campo('fin-regras-trecho', T.trecho, trecho), campo('fin-regras-lado', T.lado, lado), campo('fin-regras-sinal', T.sinal, sinal),
      naturezas, campoCategoria, status, botoes,
    );

    let invalido = null;
    form.addEventListener('input', () => { invalido?.removeAttribute('aria-invalid'); invalido = null; });
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (salvando) return;
      const p = pedidoDaEdicao(regra, { trecho: trecho.value, lado: lado.value, sinal: sinal.value, natureza, categoriaId: categoria.value });
      if (p.erro) {
        invalido?.removeAttribute('aria-invalid');
        invalido = { trecho, categoria, natureza: naturezas }[p.campo];
        invalido.setAttribute('aria-invalid', 'true');
        status.replaceChildren(caixaDoResultado({ titulo: p.erro, erro: true }));
        (p.campo === 'natureza' ? opcoes.querySelector('input') : invalido).focus();
        return;
      }
      if (p.nada) return cancelar.click();
      salvando = true;
      salvar.setAttribute('aria-disabled', 'true');
      salvar.textContent = T.salvando;
      status.replaceChildren();
      try {
        await api.put(`/api/financas/regras/${encodeURIComponent(regra.id)}`, p.corpo);
      } catch (error) {
        salvando = false;
        salvar.removeAttribute('aria-disabled');
        salvar.textContent = T.salvar;
        status.replaceChildren(caixaDoResultado({ titulo: T.naoSalvou, texto: `${String(error.message).trim().replace(/[.\s]+$/, '')}. ${T.confiraESalve}`, erro: true }));
        return;
      }
      resultado = { titulo: T.salva, texto: T.valeJa };
      aoMudar();
      await ler();
      salvando = false;
      lista();
      janela.querySelector('[data-foco="regras:status"]')?.focus();
    });

    card.append(cabeca(T.editarTitulo), form);
    janela.replaceChildren(card);
    trecho.focus();
  }

  return {
    /** O "Regras (N)" do topo do Extrato; a primeira vez, lê a lista. */
    link() {
      if (!montada) {
        document.body.append(janela, confirmacao);
        montada = true;
      }
      if (!regras && !erro && !lendo) ler();
      const b = el('button', 'fin-botao fin-regras-link', rotuloDasRegras(regras));
      b.type = 'button';
      b.dataset.foco = 'ext:regras';
      b.setAttribute('aria-haspopup', 'dialog');
      b.addEventListener('click', () => {
        lista();
        janela.showModal();
        janela.querySelector('.close')?.focus();
        if (erro) ler();
      });
      return b;
    },
    /** Travou: esquece a lista e fecha as janelas. */
    limpar() {
      pedido += 1;
      regras = null;
      erro = null;
      lendo = false;
      resultado = null;
      salvando = false;
      editando = false;
      if (confirmacao.open) confirmacao.close();
      if (janela.open) janela.close();
    },
  };
}
