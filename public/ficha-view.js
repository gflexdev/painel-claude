// public/ficha-view.js
// Uma Ficha em Blocos: a do cliente na página do Cliente (#234; quadros Web-Cad-Cliente, Cel-Cad-Cliente e
// Cad-Estados) e a do projeto na subpágina dele (#236; Web-Cad-Ficha-Projeto e Cel-Cad-Ficha-Projeto). O teto no alto,
// os Blocos nos quatro estados (ainda não escrito, nada específico, escrito, editando), os dados que o painel lê
// (Bancos, Rede, #235, Repositórios e Ambientes) e o Bloco a mais. Cada Bloco se abre e se salva sozinho; o rascunho
// dele fica aqui, então o redesenho da página não perde o que se digitou. Camada de DOM sobre blocos.js, que conta os
// caracteres.
import { ambientesDoRascunho, contaDoBlocoAberto, opcoesDaRede, rotuloDoTeto, tetoComRascunhos } from './blocos.js';
import { confirmar } from './confirmacao.js';
import { el } from './format.js';
import { FECHAR, icone } from './icone.js';

/** A chave do Bloco a mais que ainda não foi salvo. */
const NOVO = 'novo';
const MAIS = 'M12 5v14M5 12h14';
const copiar = (lista = []) => lista.map((item) => ({ ...item }));
const seletor = (chave) => `[data-bloco="${chave}"]`;
/** Os nomes do Bloco Bancos com o que ficou digitado sem Enter. */
const bancosDoRascunho = (r) => [...r.bancos, ...(r.pendente.trim() ? [r.pendente.trim()] : [])];
/** A recusa do painel (4xx) já diz o que fazer; sem resposta ou com erro dele, o texto fica e vale tentar de novo. */
const textoDoErro = (error) => (error.status >= 400 && error.status < 500 ? `${error.message}.` : `${error.message}. O texto continua aqui; tente de novo.`);

function botao(texto, classe, aoClicar) {
  const no = el('button', `projeto-botao ${classe}`.trim(), texto);
  no.type = 'button';
  no.addEventListener('click', aoClicar);
  return no;
}

function linkAcao(texto, rotulo, aoClicar) {
  const no = el('button', 'link-acao', texto);
  no.type = 'button';
  no.setAttribute('aria-label', rotulo);
  no.addEventListener('click', aoClicar);
  return no;
}

/** Um campo com o rótulo em cima (o `label` envolve o controle). */
function campo(rotulo, controle) {
  const no = el('label', 'bloco-campo', rotulo);
  no.append(controle);
  return no;
}

function alerta(forte, resto) {
  const no = el('p', 'projeto-form-alerta');
  no.setAttribute('role', 'alert');
  no.append(el('b', '', forte), ` ${resto}`);
  return no;
}

/** O alerta do Bloco aberto: um nó só, que muda o texto só quando a mensagem muda (o leitor de tela não repete). */
function alertaVivo() {
  const no = alerta('', '');
  no.hidden = true;
  let atual = '';
  return {
    no,
    mostrar(forte = '', resto = '') {
      if (`${forte}|${resto}` === atual) return;
      atual = `${forte}|${resto}`;
      no.hidden = !forte;
      no.replaceChildren(el('b', '', forte), ` ${resto}`);
    },
  };
}

/**
 * @param {{ api: object, confirmacao: HTMLDialogElement, aoMudar: (ficha?: object) => void }} opcoes aoMudar pede à
 *   página que pinte de novo, com a Ficha nova quando ela mudou no servidor.
 */
export function createFichaView({ api, confirmacao, aoMudar }) {
  /** chave → { titulo, texto, nada, bancos, rede, repositorios, ambientes, pendente, erro, salvando }: o que está aberto. */
  const rascunhos = new Map();
  /** O que recebe o foco no próximo desenho (um seletor), depois de abrir, salvar, cancelar ou tirar. */
  let foco = null;
  let ficha = null;
  let rota = '';
  /** "Ficha do cliente OAB-RJ" (o "Tirar o Bloco?") e "neste Cliente" (a caixa do Nada específico). */
  let fichaDe = '';
  let nadaNeste = '';
  /** As redes dos Ajustes, que o Bloco Rede e acesso oferece (#235). */
  let redes = [];
  let pode = false;
  let teto = null;

  function abrir(bloco) {
    rascunhos.set(bloco.chave, {
      titulo: bloco.titulo ?? '', texto: bloco.texto ?? '', nada: bloco.nada ?? false, bancos: [...(bloco.bancos ?? [])], rede: bloco.rede ?? null, pendente: '',
      repositorios: copiar(bloco.repositorios), ambientes: copiar(bloco.ambientes),
    });
    foco = `${seletor(bloco.chave)} :is(input, select, textarea)`;
    aoMudar();
  }

  function fechar(chave, focoDepois) {
    rascunhos.delete(chave);
    foco = focoDepois;
    aoMudar();
  }

  /** O corpo de POST …/ficha do rascunho; o nome do banco digitado sem Enter também vai. */
  function corpoDe(chave, r, fixo) {
    if (!fixo) return { ...(chave === NOVO ? {} : { chave }), titulo: r.titulo, texto: r.texto };
    const corpo = { chave, texto: r.texto, nada: r.nada };
    if (chave === 'bancos') return { ...corpo, bancos: bancosDoRascunho(r) };
    if (chave === 'rede') return { ...corpo, rede: r.rede ?? 'internet' };
    if (chave === 'repositorios') return { ...corpo, repositorios: r.repositorios };
    if (chave === 'ambientes') return { ...corpo, ambientes: ambientesDoRascunho(r.ambientes) };
    return corpo;
  }

  async function salvar(chave, corpo, mostrar) {
    const r = rascunhos.get(chave);
    if (r?.salvando) return;
    if (r) {
      r.salvando = true;
      r.erro = '';
      mostrar?.();
    }
    try {
      const { ficha: nova } = await api.post(`${rota}/ficha`, corpo);
      rascunhos.delete(chave);
      // O Bloco a mais novo entra no fim da Ficha: o foco vai ao Editar dele.
      foco = `${seletor(chave === NOVO ? nova.blocos.at(-1).chave : chave)} .link-acao, ${seletor(chave)} .projeto-botao`;
      aoMudar(nova);
    } catch (error) {
      if (!r) return mostrarAvisoSolto(chave, textoDoErro(error));
      r.salvando = false;
      r.erro = textoDoErro(error);
      mostrar();
    }
  }

  /** "Nada específico" do Bloco vazio salva num clique; a falha aparece no próprio Bloco. */
  const avisos = new Map();
  function mostrarAvisoSolto(chave, mensagem) {
    avisos.set(chave, mensagem);
    foco = `${seletor(chave)} .projeto-botao`;
    aoMudar();
  }

  function tirar(bloco) {
    confirmar(confirmacao, {
      titulo: `Tirar o Bloco ${bloco.titulo}?`,
      texto: `O texto dele sai da ${fichaDe}, e o painel não o traz de volta.`,
      manter: 'Manter o Bloco',
      botao: 'Tirar o Bloco',
      agir: async () => {
        const { ficha: nova } = await api.post(`${rota}/ficha/tirar`, { chave: bloco.chave });
        // Fecha antes do redesenho: fechando depois, o dialog devolveria o foco ao Tirar, que já saiu da página.
        confirmacao.close();
        foco = '.bloco-mais';
        aoMudar(nova);
      },
    });
  }

  function cabeca(titulo, aMais, direita) {
    const no = el('div', 'bloco-cabeca');
    const h = el('h3', 'bloco-titulo', titulo);
    if (aMais) h.append(el('small', '', 'Bloco a mais'));
    no.append(h, ...direita);
    return no;
  }

  function blocoLido(bloco) {
    // "nao-escrito", não "vazio": .vazio é a tela vazia do painel (vazio.css) e encolheria o Bloco.
    const no = el('section', `bloco${bloco.estado === 'vazio' ? ' nao-escrito' : ''}`);
    no.dataset.bloco = bloco.chave;
    const acoes = [];
    if (pode && bloco.estado !== 'vazio') acoes.push(linkAcao('Editar', `Editar o Bloco ${bloco.titulo}`, () => abrir(bloco)));
    if (pode && !bloco.fixo) acoes.push(linkAcao('Tirar', `Tirar o Bloco ${bloco.titulo}`, () => tirar(bloco)));
    // Editar e Tirar (só o Bloco a mais) ficam juntos à direita do título.
    const grupo = el('span', 'bloco-acoes');
    grupo.append(...acoes);
    no.append(cabeca(bloco.titulo, !bloco.fixo, acoes.length > 1 ? [grupo] : acoes));
    if (bloco.estado === 'vazio') {
      no.append(el('p', 'bloco-vazio', 'Ainda não escrito.'));
      if (pode) {
        const linha = el('div', 'bloco-acoes');
        linha.append(
          botao('Escrever', '', () => abrir(bloco)),
          botao('Nada específico', '', (e) => {
            e.currentTarget.setAttribute('aria-busy', 'true');
            avisos.delete(bloco.chave);
            salvar(bloco.chave, { chave: bloco.chave, nada: true });
          }),
        );
        no.append(linha);
      }
    } else if (bloco.estado === 'nada') {
      no.append(el('p', 'bloco-nada', 'Nada específico.'));
    } else {
      if (bloco.rede) {
        const dado = el('span', 'bloco-dado', 'rede');
        dado.append(el('code', '', bloco.rede));
        const dados = el('div', 'bloco-dados');
        dados.append(dado);
        no.append(dados);
      }
      if (bloco.bancos?.length) {
        const dados = el('div', 'bloco-dados');
        dados.append(...bloco.bancos.map((nome) => {
          const dado = el('span', 'bloco-dado');
          dado.append(el('code', '', nome));
          return dado;
        }));
        no.append(dados);
      }
      const linhas = [
        ...(bloco.repositorios ?? []).filter((r) => r.papel || r.stack).map((r) => [r.nome, [r.papel, r.stack].filter(Boolean).join(' · ')]),
        ...(bloco.ambientes ?? []).map((a) => [a.nome, a.url]),
      ];
      if (linhas.length) no.append(listaDeLinhas(linhas));
      if (bloco.texto) no.append(el('p', 'bloco-texto', bloco.texto));
    }
    if (avisos.has(bloco.chave)) no.append(alerta('Não salvou:', avisos.get(bloco.chave)));
    return no;
  }

  /** Repositórios e Ambientes lidos: o nome em mono e o resto numa linha (papel · stack, ou a URL). */
  function listaDeLinhas(linhas) {
    const lista = el('ul', 'bloco-linhas');
    lista.append(...linhas.map(([nome, resto]) => {
      const li = el('li');
      li.append(el('span', 'bloco-linha-nome', nome), el('span', '', resto));
      return li;
    }));
    return lista;
  }

  /** Uma entrada de uma linha, com o rótulo em cima, que escreve no rascunho. */
  function entrada(rotulo, valor, aoDigitar, { tipo = 'text', nome } = {}) {
    const input = el('input', 'bloco-entrada');
    input.type = tipo;
    // Várias linhas iguais (Papel, Stack, Nome, URL): o nome acessível diz de qual repositório ou ambiente é.
    if (nome) input.setAttribute('aria-label', nome);
    input.value = valor;
    input.addEventListener('input', () => aoDigitar(input.value));
    return campo(rotulo, input);
  }

  /** Papel e stack de cada repositório cadastrado no projeto (a lista vem do cadastro, não se acrescenta aqui). */
  function camposDosRepositorios(r, aoMudarTexto) {
    const ajuda = r.repositorios.length
      ? 'Os repositórios cadastrados no projeto. Papel e stack numa linha cada: é o que a sessão sabe de um repositório sem CLAUDE.md.'
      : 'Nenhum repositório cadastrado no projeto: cadastre em Editar, na página dele, ou diga no texto o que a sessão precisa saber.';
    return [el('p', 'projeto-ajuda bloco-ajuda', ajuda), ...r.repositorios.map((repo) => {
      const linha = el('div', 'bloco-repo');
      linha.append(
        el('span', 'bloco-linha-nome', repo.nome),
        entrada('Papel', repo.papel, (v) => { repo.papel = v; aoMudarTexto(); }, { nome: `Papel do ${repo.nome}` }),
        entrada('Stack', repo.stack, (v) => { repo.stack = v; aoMudarTexto(); }, { nome: `Stack do ${repo.nome}` }),
      );
      return linha;
    })];
  }

  /** Nome e URL de cada ambiente; "+ Ambiente" acrescenta uma linha e ✕ a tira (a página redesenha o Bloco). */
  function camposDosAmbientes(r, aoMudarTexto) {
    const linhas = r.ambientes.map((ambiente, i) => {
      const linha = el('div', 'bloco-repo bloco-ambiente');
      linha.dataset.ambiente = String(i);
      const tirarLinha = el('button', 'bloco-tirar');
      tirarLinha.append(icone(FECHAR, 20));
      tirarLinha.type = 'button';
      tirarLinha.setAttribute('aria-label', `Tirar o ambiente ${ambiente.nome.trim() || i + 1}`);
      tirarLinha.addEventListener('click', () => {
        r.ambientes.splice(i, 1);
        foco = `${seletor('ambientes')} .bloco-mais-ambiente`;
        aoMudar();
      });
      linha.append(
        entrada('Nome', ambiente.nome, (v) => { ambiente.nome = v; aoMudarTexto(); }, { nome: `Nome do ambiente ${i + 1}` }),
        entrada('URL', ambiente.url, (v) => { ambiente.url = v; aoMudarTexto(); }, { tipo: 'url', nome: `URL do ambiente ${i + 1}` }),
        tirarLinha,
      );
      return linha;
    });
    const mais = botao('Ambiente', 'tracejado bloco-mais-ambiente', () => {
      r.ambientes.push({ nome: '', url: '' });
      foco = `${seletor('ambientes')} [data-ambiente="${r.ambientes.length - 1}"] input`;
      aoMudar();
    });
    mais.prepend(icone(MAIS, 14));
    // O + é só desenho: o nome diz o que o botão faz.
    mais.setAttribute('aria-label', 'Acrescentar ambiente');
    return [...linhas, mais];
  }

  /** O campo das etiquetas do Bloco Bancos: Enter ou vírgula acrescentam, ✕ tira. */
  function campoDosBancos(r, aoMudarTexto) {
    const no = el('div', 'bloco-campo');
    const rotulo = el('span', '', 'Nomes no catálogo db');
    const caixa = el('div', 'projeto-tags');
    const input = el('input', 'projeto-tag-input projeto-mono');
    input.placeholder = '+ banco';
    input.value = r.pendente;
    input.setAttribute('aria-label', 'Acrescentar um banco');
    const pintar = () => caixa.replaceChildren(...r.bancos.map((nome) => {
      const tag = el('span', 'projeto-tag projeto-mono', nome);
      const tirarNome = el('button', '', '✕');
      tirarNome.type = 'button';
      tirarNome.setAttribute('aria-label', `Tirar ${nome}`);
      tirarNome.addEventListener('click', () => { r.bancos = r.bancos.filter((n) => n !== nome); pintar(); aoMudarTexto(); input.focus(); });
      tag.append(tirarNome);
      return tag;
    }), input);
    input.addEventListener('input', () => { r.pendente = input.value; aoMudarTexto(); });
    input.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ',') return;
      event.preventDefault();
      const nome = input.value.trim();
      if (nome && !r.bancos.includes(nome)) r.bancos.push(nome);
      input.value = '';
      r.pendente = '';
      pintar();
      aoMudarTexto();
      input.focus();
    });
    pintar();
    no.append(rotulo, caixa, el('span', 'projeto-ajuda', 'Só os nomes do catálogo (db ls), nunca a senha.'));
    return no;
  }

  /** O campo Rede do Bloco Rede e acesso: as redes dos Ajustes e internet, com o porquê ao lado (quadro Web-Cad-Cliente). */
  function campoDaRede(r, aoMudar) {
    const select = el('select', 'bloco-entrada');
    select.append(...opcoesDaRede(redes, r.rede).map((o) => {
      const opcao = el('option', '', o.texto);
      opcao.value = o.valor;
      opcao.selected = o.marcada;
      return opcao;
    }));
    select.addEventListener('change', () => { r.rede = select.value === 'internet' ? null : select.value; aoMudar(); });
    const linha = el('div', 'bloco-linha');
    linha.append(campo('Rede', select), el('span', 'projeto-ajuda', 'O Teste de rede e a escolha da máquina usam esta rede em todos os projetos do Cliente. As redes vêm dos Ajustes.'));
    return linha;
  }

  function blocoAberto(chave, bloco) {
    const r = rascunhos.get(chave);
    const fixo = bloco?.fixo ?? false;
    const no = el('section', 'bloco editando');
    no.dataset.bloco = chave;
    no.append(cabeca(bloco?.titulo ?? 'Bloco a mais', Boolean(bloco) && !fixo, bloco ? [el('span', 'projeto-resumo', 'editando')] : []));
    const contagem = el('span', 'bloco-contagem');
    contagem.id = `conta-${chave}`;
    const aviso = alertaVivo();
    const salvarBotao = botao('Salvar o Bloco', 'cheio', () => {
      if (salvarBotao.getAttribute('aria-disabled') === 'true') return;
      salvar(chave, corpoDe(chave, r, fixo), mostrar);
    });

    function mostrar() {
      const conta = contaDoBlocoAberto(ficha, chave, { ...r, bancos: bancosDoRascunho(r) });
      contagem.textContent = conta.texto;
      // O número fica na contagem, ligada ao campo; o alerta não muda a cada tecla e só diz uma vez que passou.
      if (conta.passa) aviso.mostrar('Passou do teto da Ficha.', 'Encurte este Bloco ou outro para salvar.');
      else if (r.erro) aviso.mostrar('Não salvou:', r.erro);
      else aviso.mostrar();
      const travado = conta.passa > 0 || Boolean(r.salvando);
      salvarBotao.setAttribute('aria-disabled', String(travado));
      salvarBotao.setAttribute('aria-busy', String(Boolean(r.salvando)));
      pintarTeto();
    }
    const aoDigitar = () => { r.erro = ''; mostrar(); };

    if (!fixo) {
      const titulo = el('input', 'bloco-entrada');
      titulo.value = r.titulo;
      titulo.maxLength = 60;
      titulo.addEventListener('input', () => { r.titulo = titulo.value; aoDigitar(); });
      no.append(campo('Título', titulo));
    }
    if (chave === 'bancos') no.append(campoDosBancos(r, aoDigitar));
    if (chave === 'rede') no.append(campoDaRede(r, aoDigitar));
    if (chave === 'repositorios' && fixo) no.append(...camposDosRepositorios(r, aoDigitar));
    if (chave === 'ambientes' && fixo) no.append(...camposDosAmbientes(r, aoDigitar));
    const texto = el('textarea', 'bloco-entrada');
    texto.value = r.texto;
    texto.addEventListener('input', () => { r.texto = texto.value; aoDigitar(); });
    texto.setAttribute('aria-describedby', contagem.id);
    no.append(campo('Texto', texto), contagem);
    if (fixo) {
      const marca = el('label', 'bloco-marca');
      const caixa = el('input');
      caixa.type = 'checkbox';
      caixa.checked = r.nada;
      caixa.addEventListener('change', () => { r.nada = caixa.checked; aoDigitar(); });
      marca.append(caixa, `Nada específico ${nadaNeste}`);
      no.append(marca);
    }
    const acoes = el('div', 'bloco-acoes');
    acoes.append(el('span', 'empurra'), botao('Cancelar', '', () => fechar(chave, chave === NOVO ? '.bloco-mais' : `${seletor(chave)} :is(.link-acao, .projeto-botao)`)), salvarBotao);
    no.append(aviso.no, acoes);
    mostrar();
    return no;
  }

  function pintarTeto() {
    if (!teto) return;
    const rotulo = rotuloDoTeto(tetoComRascunhos(ficha, rascunhos), ficha.teto);
    teto.no.classList.toggle('passou', rotulo.passou);
    teto.numero.textContent = rotulo.numero;
    teto.resto.textContent = rotulo.resto;
    teto.barra.style.width = rotulo.largura;
  }

  return {
    /**
     * A seção da Ficha. Com `titulo`, o teto fica no alto dela; sem, quem chama o põe onde o quadro pede (teto()).
     * @param {{ ficha: object, rotaNaApi: string, pode: boolean, titulo?: string, sub: string, fichaDe: string,
     *   nadaNeste: string, redes?: string[] }} dados rotaNaApi: /api/clientes/<nome> ou /api/projetos/<nome>; redes: as
     *   dos Ajustes, para o Bloco Rede e acesso da Ficha do cliente
     */
    secao(dados) {
      ({ ficha, rotaNaApi: rota, fichaDe, nadaNeste, pode, redes = [] } = dados);
      const no = el('section', 'projeto-vidro');
      const tetoNo = el('div', 'teto');
      const texto = el('span', 'teto-texto');
      teto = { no: tetoNo, numero: el('b'), resto: document.createTextNode(''), barra: el('i') };
      texto.append(teto.numero, teto.resto);
      const barra = el('span', 'teto-barra');
      barra.setAttribute('aria-hidden', 'true');
      barra.append(teto.barra);
      tetoNo.append(texto, barra);
      if (dados.titulo) {
        const topo = el('div', 'ficha-topo');
        topo.append(el('h2', 'projeto-rotulo', dados.titulo), tetoNo);
        no.append(topo);
      }
      const blocos = el('div', 'blocos');
      blocos.append(...ficha.blocos.map((b) => (rascunhos.has(b.chave) ? blocoAberto(b.chave, b) : blocoLido(b))));
      if (rascunhos.has(NOVO)) blocos.append(blocoAberto(NOVO, null));
      no.append(el('p', 'ficha-sub', dados.sub), blocos);
      if (pode && !rascunhos.has(NOVO)) {
        const mais = botao('Bloco a mais', 'tracejado bloco-mais', () => abrir({ chave: NOVO }));
        mais.prepend(icone(MAIS, 14));
        no.append(mais);
      }
      pintarTeto();
      return no;
    },
    /** O teto da última seção desenhada, para a cabeça da página (a Ficha do projeto o põe ao lado do título). */
    teto: () => teto.no,
    /** Depois de a página pôr a seção no lugar: o foco que abrir, salvar, cancelar ou tirar pediram. */
    focar(raiz) {
      if (!foco) return;
      raiz.querySelector(foco)?.focus();
      foco = null;
    },
    /** Há Bloco aberto: a página não redesenha sozinha (perderia o cursor no meio do texto). */
    aberta: () => rascunhos.size > 0,
    /** Outro Cliente: os rascunhos e avisos do anterior saem. */
    limpar() {
      rascunhos.clear();
      avisos.clear();
      foco = null;
    },
  };
}
