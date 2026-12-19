// A visão Projetos (specs dos PRs 4 e 6; #233): a lista por Cliente, com Novo cliente, Novo projeto e a gaveta "Sem
// projeto", a página do projeto (#/projeto/<nome>), com Editar e a escolha do Cliente, e a do Cliente (#/cliente/<nome>),
// com a Ficha do cliente (#234, ficha-view.js) e a Análise dela (#249), e a subpágina da Ficha do projeto (#/projeto/<nome>/ficha, #236), com a
// proposta da Análise da ficha (#248, proposta-view.js). Camada de DOM sobre projetos.js, que diz os textos; o formulário é o de
// projeto-form.js. Os dados vêm de /api/projetos e chegam de novo a cada snapshot, no máximo um pedido a cada 2 s; os
// registros do log-job vêm à parte, uma vez por abertura da página (ou em "Tentar de novo"), e a gaveta uma vez por
// abertura da lista (ou depois de salvar). O bloco Dev-flow (PR 8) lê GET /api/mesa/repositorios uma vez por abertura
// da página e depois de cada chave, só com o Ajuste Abrir sessões.
import { estadoDaAnalise, quandoNaHora, resumoDasRespostas, textoRodando, tituloDaProposta } from './analise-ficha.js';
import { resumoDaFicha, resumoDaFichaNoGrupo, resumoDoBloco } from './blocos.js';
import { createFichaView } from './ficha-view.js';
import { createPropostaView } from './proposta-view.js';
import { el } from './format.js';
import { icone } from './icone.js';
import { rotaDaAcao } from './mesa.js';
import { rotaDaDemanda } from './modos.js';
import {
  avisoDaGaveta, avisoDosRegistros, botoesDaGaveta, chipDoEstado, chipsDaSessao, clienteDaGaveta, contaDoProjeto, detalheDoEstado,
  linhaCurtaDoProjeto, linhaDaAcao, linhasDoDevflow, metaDaDemanda, metaDaSessao, nomeDoGrupo, opcoesDoCliente, projetoDaGaveta,
  quandoFoi, resumoDaGaveta, resumoDaLista, resumoDasSessoes, resumoDasAcoes, rotaDaFicha, rotaDoCliente, rotaDoClienteNaApi, rotaDoProjeto,
  subtituloDoGrupo,
} from './projetos.js';

const ESPERA_MS = 2000;
const VOLTAR = '#/projetos';
const resumoDasDemandas = (n) => (n ? `${n} ${n === 1 ? 'aberta' : 'abertas'}` : 'nenhuma aberta');
const rotaDoProjetoNaApi = (nome, resto = '') => `/api/projetos/${encodeURIComponent(nome)}${resto}`;
let sequencia = 0;

/** Partes de texto ({texto, forte}, {texto, casou} ou {codigo}) num nó. */
function partes(no, lista) {
  no.append(...lista.map((p) => {
    if (p.codigo) return el('code', '', p.codigo);
    if (p.casou) return el('span', 'casou', p.texto);
    return p.forte ? el('b', '', p.texto) : document.createTextNode(p.texto);
  }));
  return no;
}

function chip({ classe, texto }) {
  const no = el('span', `projeto-chip ${classe}`, texto);
  if (classe === 'vez') no.prepend(el('i'));
  return no;
}

function botao(texto, classe, aoClicar) {
  const no = el('button', `projeto-botao ${classe ?? ''}`.trim(), texto);
  no.type = 'button';
  no.addEventListener('click', aoClicar);
  return no;
}

function link(texto, classe, href) {
  const no = el('a', classe, texto);
  no.href = href;
  return no;
}

function secao(classe, titulo, resumo) {
  const no = el('section', classe);
  const cabeca = el('div', 'projeto-secao-cabeca');
  cabeca.append(el('h2', 'projeto-rotulo', titulo));
  if (resumo) cabeca.append(el('span', 'projeto-resumo', resumo));
  no.append(cabeca);
  return no;
}

/**
 * @param {{ raiz: HTMLElement, api: object, features: () => object, agora: () => number,
 *   aoNova: (projeto: string) => void, aoLigar: (pedido: object) => void, form: object,
 *   confirmacao: HTMLDialogElement }} opcoes
 *   aoNova abre a Nova demanda com o projeto marcado; aoLigar abre a janela Ligar (ligar-janela.js); form é o
 *   formulário de projeto (projeto-form.js); confirmacao, a janela do "Tirar o Bloco?" (confirmacao.js).
 */
export function createProjetosView({ raiz, api, features, agora, aoNova, aoLigar, form, confirmacao }) {
  let nome = null;
  /** A subpágina da Ficha do projeto `nome` (#236), no lugar da página dele. */
  let naFicha = false;
  /** A página do Cliente aberta (#233); null quando é a lista ou a página de um projeto. */
  let cliente = null;
  let dados = null;
  let falha = null;
  let registros = null;
  let mostrarEscondidos = false;
  let editando = false;
  let aviso = '';
  let pedido = 0;
  let ultimo = 0;
  let espera = null;
  /** A gaveta "Sem projeto": a resposta, se está aberta e se mostra todos (ela fica como você deixou). */
  let gaveta = null;
  let gavetaAberta = false;
  let gavetaTodos = false;
  /** O bloco Dev-flow: null até ler; { linhas } ou { falha }. `devflowPedido` vale até a próxima abertura. */
  let devflow = null;
  let devflowPedido = false;
  let avisoDevflow = '';
  const pode = () => Boolean(features().launch);
  // Com um Bloco aberto a página não redesenha sozinha; salvar, cancelar e abrir pedem o desenho.
  const fichaDoCliente = createFichaView({
    api,
    confirmacao,
    aoMudar: (nova) => {
      if (nova && dados?.ficha) dados.ficha = nova;
      if (!editando) pintar();
    },
  });
  const fichaDoProjeto = createFichaView({
    api,
    confirmacao,
    aoMudar: (nova) => {
      if (nova && dados?.ficha) dados.ficha = nova;
      if (!editando) pintar();
    },
  });
  // A proposta da Análise da ficha (#248): responder um Bloco traz a Ficha e a Análise novas.
  const proposta = createPropostaView({
    api,
    aoMudar: (novos) => {
      if (novos && dados?.ficha) Object.assign(dados, { ficha: novos.ficha, analise: novos.analise });
      if (!editando) pintar();
    },
  });
  // O rascunho da Ficha do projeto só segura a subpágina dela: fora, ele espera a volta sem travar a página do projeto.
  const ocupada = () => editando || fichaDoCliente.aberta() || ((naFicha || cliente) && proposta.aberta()) || (naFicha && fichaDoProjeto.aberta());
  // A primeira pintura pode sair antes do snapshot (sem as features): quando o pode muda, pinta de novo.
  let pintadoCom = null;

  async function carregar() {
    espera = null;
    ultimo = Date.now();
    const vez = ++pedido;
    const alvo = nome;
    const caminho = cliente ? rotaDoClienteNaApi(cliente) : alvo ? rotaDoProjetoNaApi(alvo) : `/api/projetos${mostrarEscondidos ? '?escondidos=1' : ''}`;
    try {
      const resposta = await api.get(caminho);
      if (vez !== pedido) return;
      dados = resposta;
      falha = null;
    } catch (error) {
      if (vez !== pedido) return;
      dados = null;
      falha = error;
    }
    if (!ocupada()) pintar();
  }

  /** No máximo um pedido a cada ESPERA_MS: cada snapshot pede, e eles chegam várias vezes por segundo. */
  function pedir() {
    if (espera) return;
    espera = setTimeout(carregar, Math.max(0, ESPERA_MS - (Date.now() - ultimo)));
  }

  async function carregarRegistros() {
    const alvo = nome;
    registros = null;
    try {
      const resposta = await api.get(rotaDoProjetoNaApi(alvo, '/registros'));
      if (alvo === nome) registros = resposta;
    } catch (error) {
      if (alvo === nome) registros = { erro: 'fora do ar', detalhe: error.message };
    }
    if (alvo === nome && !editando) pintar();
  }

  async function carregarGaveta() {
    try {
      gaveta = await api.get(`/api/projetos/sem-projeto${gavetaTodos ? '?todos=1' : ''}`);
    } catch (error) {
      gaveta = { linhas: [], total: 0, aviso: null, falha: error.message };
    }
    if (!nome && !cliente && !editando) pintar();
  }

  async function carregarDevflow() {
    const alvo = nome;
    try {
      const lista = await api.get('/api/mesa/repositorios');
      if (alvo === nome) devflow = { linhas: linhasDoDevflow(lista, alvo) };
    } catch (error) {
      if (alvo === nome) devflow = { falha: error.message };
    }
    if (alvo === nome && !editando) pintar();
  }

  /** Lê o bloco uma vez por abertura; o launch pode chegar depois da primeira pintura (com o snapshot). */
  function pedirDevflow() {
    if (!nome || naFicha || devflowPedido || !pode()) return;
    devflowPedido = true;
    carregarDevflow();
  }

  /** Uma chave do bloco: o erro fica no próprio bloco; depois o bloco lê de novo. */
  async function virarChave(entrada, pedidoDaChave) {
    entrada.disabled = true;
    try {
      await api.post('/api/mesa/chaves', pedidoDaChave);
      avisoDevflow = '';
    } catch (error) {
      avisoDevflow = `Não deu: ${error.message}.`;
    }
    await carregarDevflow();
  }

  /** O formulário salvou ou apagou: a página segue o nome novo (ou volta à lista); a lista e a gaveta vêm de novo. */
  function depoisDoFormulario(resultado) {
    if (!resultado) return;
    if (resultado.apagado) location.hash = VOLTAR;
    else if (nome && resultado.projeto.nome !== nome) location.hash = rotaDoProjeto(resultado.projeto.nome);
    else {
      carregar();
      // Apelidos e repositórios podem ter mudado: o bloco de registros lê de novo.
      if (nome) carregarRegistros();
    }
    carregarGaveta();
  }

  /** A janela do Cliente salvou ou apagou: a página do Cliente segue o nome novo (ou volta à lista). */
  function depoisDoCliente(resultado) {
    if (!resultado) return;
    if (resultado.apagado) location.hash = VOLTAR;
    else if (cliente && resultado.cliente.nome !== cliente) location.hash = rotaDoCliente(resultado.cliente.nome);
    else carregar();
    carregarGaveta();
  }

  /** Uma ação que muda algo: o erro aparece no alto da página; depois os dados vêm de novo. */
  async function agir(botaoUsado, caminho, corpo) {
    botaoUsado.disabled = true;
    try {
      await api.post(caminho, corpo);
      aviso = '';
    } catch (error) {
      aviso = `Não deu: ${error.message}.`;
    }
    await carregar();
  }

  // ---------- lista ----------

  function linhaDoProjeto(p) {
    const linha = link('', 'projeto-linha', rotaDoProjeto(p.nome));
    const conta = contaDoProjeto(p);
    const texto = partes(el('span', 'projeto-conta'), conta.demandas);
    if (conta.rodando) {
      texto.append(' · ');
      const vivo = partes(el('span', p.rodando ? 'projeto-vivo' : ''), conta.rodando);
      if (p.rodando) vivo.prepend(el('i'));
      texto.append(vivo);
    }
    linha.append(
      el('span', 'projeto-nome', p.nome),
      p.suaVez ? chip({ classe: 'vez', texto: 'Sua vez' }) : el('span', 'projeto-sem-vez'),
      texto,
      el('span', 'projeto-curta', linhaCurtaDoProjeto(p, agora())),
      el('span', 'projeto-quando', quandoFoi(p.ultimaAtividade, agora())),
    );
    if (p.suaVez) linha.setAttribute('aria-label', `${p.nome}, sua vez`);
    if (p.escondido) linha.classList.add('escondido');
    return linha;
  }

  function grupoDaLista(grupo, indice) {
    const no = el('section', `projetos-grupo${grupo.cliente ? '' : ' sem-cliente'}`);
    const titulo = el('h2');
    titulo.id = `projetos-grupo-${indice}`;
    if (grupo.cliente) {
      const nomeDoCliente = link(grupo.cliente, 'projetos-grupo-link', rotaDoCliente(grupo.cliente));
      nomeDoCliente.append(el('span', '', '›'));
      nomeDoCliente.lastChild.setAttribute('aria-hidden', 'true');
      titulo.append(nomeDoCliente);
    } else titulo.append(nomeDoGrupo(null));
    titulo.append(el('span', '', subtituloDoGrupo(grupo)));
    if (grupo.cliente) titulo.append(el('span', 'projetos-grupo-ficha', resumoDaFichaNoGrupo(grupo.fichaPensados ?? 0)));
    no.setAttribute('aria-labelledby', titulo.id);
    no.append(titulo, ...grupo.projetos.map(linhaDoProjeto));
    if (grupo.cliente && !grupo.projetos.length) {
      no.append(el('p', 'projetos-grupo-vazio', 'Nenhum projeto deste Cliente ainda. Crie um em Novo projeto ou a partir de um nome da gaveta Sem projeto.'));
    }
    return no;
  }

  /** "Criar o Cliente <nome>" da gaveta: cria só o Cliente; a linha passa a dizer que casou. */
  async function criarClienteDaGaveta(botaoUsado, nomeDoCliente) {
    botaoUsado.disabled = true;
    try {
      await api.post('/api/clientes', { nome: nomeDoCliente });
    } catch (error) {
      // Já existe com outra grafia ou outro motivo: a janela mostra o porquê e deixa corrigir.
      botaoUsado.disabled = false;
      depoisDoCliente(await form.abrirCliente({ nome: nomeDoCliente, erro: error.message }));
      return;
    }
    carregar();
    carregarGaveta();
  }

  function linhaDaGaveta(linha, todos) {
    const no = el('div', 'gaveta-linha');
    const nomes = el('div');
    nomes.append(el('div', 'gaveta-nome', linha.nome), partes(el('div', 'gaveta-cliente'), clienteDaGaveta(linha, gaveta.aviso)));
    const pastas = el('div', 'gaveta-pastas');
    pastas.append(...linha.pastas.map((p) => {
      const pasta = el('div', 'gaveta-pasta');
      pasta.append(el('span', '', p.maquina), el('code', '', p.caminho));
      return pasta;
    }));
    no.append(nomes, pastas, el('div', 'projeto-quando', quandoFoi(linha.ultimaAtividade, agora())));
    if (pode()) {
      const fazer = {
        projeto: async () => depoisDoFormulario(await form.abrir({ inicial: projetoDaGaveta(linha) })),
        cliente: (e) => criarClienteDaGaveta(e.currentTarget, linha.cliente),
        ligar: async () => depoisDoFormulario(await form.ligar({ nome: linha.nome, projetos: todos })),
      };
      const acoes = el('div', 'gaveta-acoes');
      acoes.append(...botoesDaGaveta(linha, gaveta.aviso).map((b) => botao(b.texto, '', fazer[b.acao])));
      no.append(acoes);
    }
    return no;
  }

  /** A gaveta "Sem projeto" no pé da lista. `todos`: os projetos da lista, para o "Ligar a…". */
  function gavetaDaLista(todos) {
    const caixa = el('details', 'gaveta');
    caixa.open = gavetaAberta;
    caixa.addEventListener('toggle', () => { gavetaAberta = caixa.open; });
    const resumo = el('summary');
    resumo.append(el('span', 'gaveta-titulo', 'Sem projeto'));
    if (gaveta) resumo.append(el('span', 'gaveta-resumo', gaveta.falha ? `não consegui ler (${gaveta.falha})` : resumoDaGaveta(gaveta)));
    resumo.append(el('span', 'gaveta-dica', 'o que o painel ou o log-job viu e não cai em nenhum projeto'));
    caixa.append(resumo);
    if (!gaveta) return caixa;
    if (gaveta.aviso) {
      const aviso = el('p', 'gaveta-aviso', avisoDaGaveta(gaveta.aviso));
      aviso.setAttribute('role', 'status');
      caixa.append(aviso);
    }
    caixa.append(...gaveta.linhas.map((linha) => linhaDaGaveta(linha, todos)));
    if (!gavetaTodos && gaveta.total > gaveta.linhas.length) {
      const pe = el('div', 'gaveta-pe');
      pe.append(
        el('span', 'projeto-resumo', 'Os mais antigos e os nomes do log-job sem atividade no painel ficam em “ver todos”.'),
        botao(`Ver todos (${gaveta.total})`, '', () => { gavetaTodos = true; carregarGaveta(); }),
      );
      caixa.append(pe);
    }
    return caixa;
  }

  function pintarLista({ grupos, escondidos }) {
    const cabeca = el('header', 'projetos-cabeca');
    cabeca.append(partes(el('p', 'projetos-resumo'), resumoDaLista(grupos).flatMap((p, i) => (i ? [{ texto: ' · ' }, p] : [p]))));
    const direita = el('div', 'projetos-cabeca-acoes');
    if (escondidos || mostrarEscondidos) {
      const caixa = el('label', 'projetos-escondidos');
      const marca = el('input');
      marca.type = 'checkbox';
      marca.checked = mostrarEscondidos;
      marca.addEventListener('change', () => { mostrarEscondidos = marca.checked; carregar(); });
      caixa.append(marca, 'Mostrar escondidos ', el('span', '', `(${escondidos})`));
      direita.append(caixa);
    }
    if (pode()) {
      direita.append(
        botao('Novo cliente', '', async () => depoisDoCliente(await form.abrirCliente())),
        botao('Novo projeto', 'laranja', async () => depoisDoFormulario(await form.abrir())),
      );
    }
    cabeca.append(direita);
    const corpo = grupos.length
      ? grupos.map(grupoDaLista)
      : [el('p', 'projetos-vazio', pode()
        ? 'Nenhum projeto ainda. Cadastre o primeiro em Novo projeto, ou a partir de um nome da gaveta Sem projeto.'
        : 'Nenhum projeto ainda. Ligue o Ajuste Abrir sessões para cadastrar.')];
    const todos = grupos.flatMap((g) => g.projetos.map(({ nome: n, cliente }) => ({ nome: n, cliente })));
    raiz.replaceChildren(cabeca, ...corpo, gavetaDaLista(todos));
  }

  // ---------- página ----------

  /**
   * A lista de escolha do Cliente (quadro Cad-Estados): os Clientes com a conta, "Sem cliente" e "Novo cliente…". O
   * foco fica na lista; setas andam, Enter ou espaço escolhem, Esc fecha e devolve o foco ao botão.
   */
  async function abrirEscolhaDoCliente(projeto, ancora, gatilho) {
    editando = true;
    gatilho.setAttribute('aria-expanded', 'true');
    const lista = el('ul', 'projeto-sugestoes cliente-lista');
    lista.id = `cliente-lista-${sequencia += 1}`;
    lista.setAttribute('role', 'listbox');
    lista.setAttribute('aria-label', 'Cliente do projeto');
    lista.tabIndex = -1;
    gatilho.setAttribute('aria-controls', lista.id);
    ancora.append(lista);
    let clientes;
    try {
      clientes = (await api.get('/api/clientes')).clientes;
    } catch (error) {
      editando = false;
      aviso = `Não consegui ler os Clientes (${error.message}).`;
      pintar();
      return;
    }
    const opcoes = opcoesDoCliente(clientes, projeto.cliente);
    let marcado = Math.max(0, opcoes.findIndex((o) => o.marcada));
    let fechada = false;
    const fechar = (devolverFoco) => {
      if (fechada) return;
      fechada = true;
      editando = false;
      pintar();
      if (devolverFoco) raiz.querySelector('.cliente-escolha')?.focus();
    };
    async function escolher(o) {
      fechar(o.marcada);
      if (o.marcada) return;
      let valor = o.valor;
      if (o.novo) {
        const criado = await form.abrirCliente();
        if (!criado?.cliente) return;
        valor = criado.cliente.nome;
      }
      agir(raiz.querySelector('.cliente-escolha'), rotaDoProjetoNaApi(projeto.nome), { cliente: valor });
    }
    const itens = opcoes.map((o, i) => {
      const li = el('li', `projeto-sugestao${o.novo ? ' separa' : ''}`, o.texto);
      li.id = `${lista.id}-${i}`;
      li.setAttribute('role', 'option');
      li.setAttribute('aria-selected', String(o.marcada));
      if (o.conta) li.append(el('small', '', o.conta));
      // mousedown: a lista não perde o foco (e não fecha) antes do clique.
      li.addEventListener('mousedown', (event) => { event.preventDefault(); escolher(o); });
      return li;
    });
    const marcar = (i) => {
      marcado = (i + itens.length) % itens.length;
      itens.forEach((li, j) => li.classList.toggle('ativa', j === marcado));
      lista.setAttribute('aria-activedescendant', itens[marcado].id);
      itens[marcado].scrollIntoView({ block: 'nearest' });
    };
    lista.replaceChildren(...itens);
    lista.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') marcar(marcado + (event.key === 'ArrowDown' ? 1 : -1));
      else if (event.key === 'Home' || event.key === 'End') marcar(event.key === 'Home' ? 0 : itens.length - 1);
      else if (event.key === 'Enter' || event.key === ' ') escolher(opcoes[marcado]);
      else if (event.key === 'Escape') fechar(true);
      else return;
      event.preventDefault();
    });
    lista.addEventListener('blur', () => fechar(false));
    marcar(marcado);
    lista.focus();
  }

  function linhaDoCliente(projeto) {
    const linha = el('div', 'projeto-cliente', 'Cliente ');
    if (!pode()) {
      linha.append(el('b', '', projeto.cliente ?? 'sem cliente'));
      return linha;
    }
    const mudar = el('button', 'cliente-escolha', projeto.cliente ?? 'Sem cliente');
    mudar.type = 'button';
    // A lista entra na própria linha, embaixo do botão, no fluxo: no estreito ela nunca passa da borda.
    mudar.addEventListener('click', () => { if (!editando) abrirEscolhaDoCliente(projeto, linha, mudar); });
    mudar.setAttribute('aria-haspopup', 'listbox');
    mudar.setAttribute('aria-expanded', 'false');
    mudar.setAttribute('aria-label', `Cliente do projeto: ${projeto.cliente ?? 'sem cliente'}. Mudar`);
    mudar.append(icone('M7 10l5 5 5-5', 12));
    linha.append(mudar);
    return linha;
  }

  async function editarProjeto(projeto) {
    depoisDoFormulario(await form.abrir({
      projeto: { ...projeto, pastas: Object.fromEntries(dados.pastas.map((p) => [p.maquina, p.caminho])) },
      demandas: dados.demandas.abertas.length + dados.demandas.totalConcluidas,
    }));
  }

  /** O projeto sem pasta no Mac do painel (ADR 0014): avisa, não bloqueia; "Cadastrar a pasta" abre o Editar. */
  function avisoSemPasta(projeto) {
    // Sem role=status: o aviso é parte fixa da página, que se redesenha a cada snapshot; o leitor o repetiria.
    const caixa = el('div', 'aviso-sem-pasta');
    const texto = el('p');
    texto.append(el('b', '', '⚠ Sem pasta no Mac do painel.'), ' A Sessão principal de toda Demanda abre no Mac: cadastre a pasta (a pasta-mãe, se o projeto tem vários repositórios) para abrir Demandas aqui.');
    caixa.append(texto);
    if (pode()) caixa.append(botao('Cadastrar a pasta', '', () => editarProjeto(projeto)));
    return caixa;
  }

  /** Os Blocos fixos de uma Ficha e o estado de cada um ("escrito", "2 ambientes", "falta"). */
  function estadosDosBlocos(ficha) {
    const lista = el('ul', 'estados-blocos');
    lista.append(...ficha.blocos.filter((b) => b.fixo).map((b) => {
      const li = el('li', b.estado === 'vazio' ? 'falta' : '', b.titulo);
      li.append(el('span', '', resumoDoBloco(b)));
      return li;
    }));
    return lista;
  }

  function caixaDaFicha(titulo, resumo) {
    const caixa = el('div', 'ficha-resumo');
    const topo = el('div', 'ficha-resumo-topo');
    topo.append(el('b', '', titulo));
    if (resumo) topo.append(el('span', 'projeto-resumo', resumo));
    caixa.append(topo);
    return caixa;
  }

  const analisar = (rotaNaApi) => (e) => agir(e.currentTarget, rotaNaApi, {});
  const rotaDoDetalhe = (sessaoId) => `#sessao=${encodeURIComponent(sessaoId)}`;

  /**
   * O estado da Análise da ficha no alto do bloco Fichas (Cad-Estados e Web-Cad-Projeto) e no da página do Cliente
   * (#249): rodando, terminou sem entrega, a proposta na sua vez ou respondida. Sem Análise, nada: o botão Analisar a
   * ficha fica com Editar a ficha.
   * @param {{ rotaNaApi: string, responder: string | null, analisando: string }} onde responder: o link do Responder a
   *   proposta (null no Cliente, onde a proposta já está na página)
   */
  function estadoDaAnaliseNoBloco(analise, { rotaNaApi, responder, analisando }) {
    const estado = estadoDaAnalise(analise);
    if (estado === 'nenhuma') return [];
    if (estado === 'proposta') {
      const linha = el('div', 'analise-vez');
      linha.append(chip({ classe: 'vez', texto: 'Sua vez' }), el('p', '', `${tituloDaProposta(analise.proposta)}.`));
      if (responder) linha.append(link('Responder a proposta', 'link-acao', responder));
      return [linha];
    }
    const caixa = el('div', 'analise-caixa');
    if (estado === 'respondida') {
      caixa.append(el('p', 'analise-caixa-titulo', `Proposta respondida ${quandoNaHora(analise.proposta.respondidaEm, agora())}`), el('p', '', resumoDasRespostas(analise.proposta)));
      return [caixa];
    }
    if (estado === 'sem-entrega') {
      const acoes = el('div', 'bloco-acoes');
      acoes.append(link('Abrir o Detalhe', 'projeto-botao', rotaDoDetalhe(analise.estado.sessaoId)));
      if (pode()) acoes.append(botao('Analisar de novo', '', analisar(rotaNaApi)));
      caixa.append(
        el('p', 'analise-caixa-titulo', '↷ A Análise terminou sem entrega'),
        el('p', '', 'A sessão acabou o turno sem propor a Ficha. Veja o fim da conversa no Detalhe; você pode mandar uma mensagem para ela continuar ou analisar de novo.'),
        acoes,
      );
      return [caixa];
    }
    const titulo = el('p', 'analise-caixa-titulo', analisando);
    titulo.prepend(el('span', 'proposta-modo', 'Análise'));
    caixa.append(titulo, el('p', '', textoRodando(analise, agora())));
    if (analise.sessaoId) caixa.append(link('Ver no Detalhe', 'link-acao', rotaDoDetalhe(analise.sessaoId)));
    return [caixa];
  }

  /** O bloco Fichas, o primeiro da lateral: a Análise da ficha, a Ficha do projeto Bloco a Bloco e o link para a do Cliente. */
  function blocoDasFichas(projeto, ficha, fichaDoCliente, analise) {
    const bloco = secao('projeto-lado', 'Fichas');
    const doProjeto = caixaDaFicha('Ficha do projeto', resumoDaFicha(ficha, true));
    const acoes = el('div', 'bloco-acoes');
    acoes.append(link(pode() ? 'Editar a ficha' : 'Ver a ficha', 'projeto-botao', rotaDaFicha(projeto.nome)));
    const rotaNaApi = rotaDoProjetoNaApi(projeto.nome, '/analise');
    if (pode() && ['nenhuma', 'respondida'].includes(estadoDaAnalise(analise))) acoes.append(botao('Analisar a ficha', '', analisar(rotaNaApi)));
    doProjeto.append(estadosDosBlocos(ficha), acoes);
    const doCliente = caixaDaFicha('Ficha do cliente', fichaDoCliente ? resumoDaFicha(fichaDoCliente) : '');
    doCliente.append(projeto.cliente
      ? link(`Abrir a Ficha do cliente ${projeto.cliente}`, 'link-acao', rotaDoCliente(projeto.cliente))
      : el('p', 'projeto-nota', 'Sem cliente: as sessões recebem só a Ficha do projeto.'));
    bloco.append(...estadoDaAnaliseNoBloco(analise, { rotaNaApi, responder: rotaDaFicha(projeto.nome), analisando: 'Analisando o projeto' }), doProjeto, doCliente);
    return bloco;
  }

  function cabecaDaPagina(projeto) {
    const cabeca = el('header', 'projeto-cabeca');
    const voltar = link('', 'projeto-voltar', VOLTAR);
    voltar.setAttribute('aria-label', 'Voltar aos Projetos');
    voltar.textContent = '‹';
    const nomes = el('div', 'projeto-nomes');
    nomes.append(linhaDoCliente(projeto), el('h1', 'projeto-titulo', projeto.nome));
    const esquerda = el('div', 'projeto-cabeca-esquerda');
    esquerda.append(voltar, nomes);
    cabeca.append(esquerda);
    if (pode()) {
      const acoes = el('div', 'projeto-acoes');
      acoes.append(botao('Editar', 'projeto-editar', () => editarProjeto(projeto)));
      const esconder = botao(projeto.escondido ? 'Mostrar na lista' : 'Esconder', '', (e) => agir(e.currentTarget, rotaDoProjetoNaApi(projeto.nome), { escondido: !projeto.escondido }));
      acoes.append(esconder);
      // Escondido não está na escolha da Nova demanda: o botão abriria com outro projeto marcado.
      if (!projeto.escondido) acoes.append(botao('Nova demanda', 'laranja', () => aoNova(projeto.nome)));
      cabeca.append(acoes);
    }
    return cabeca;
  }

  function itemDaSessao(s, projeto, abertas) {
    const item = el('div', 'projeto-item');
    const texto = el('div', 'projeto-item-texto');
    const meta = el('div', 'projeto-meta');
    meta.append(...chipsDaSessao(s).map(chip), metaDaSessao(s));
    if (s.deFora && s.demanda) meta.append(' ', el('b', '', s.demanda.titulo));
    texto.append(link(s.nome, 'projeto-item-titulo', `#sessao=${encodeURIComponent(s.id)}`), meta);
    item.append(texto);
    if (!s.deFora) item.append(link('Abrir', 'projeto-botao', `#sessao=${encodeURIComponent(s.id)}`));
    else if (pode() && s.demanda) item.append(botao('Desligar', '', (e) => agir(e.currentTarget, `/api/ligacoes/${encodeURIComponent(s.id)}/desligar`)));
    else if (pode()) item.append(botao('Ligar a uma demanda', 'laranja', () => aoLigar({ sessao: s, projeto: projeto.nome, demandas: abertas, aoLigar: carregar })));
    return item;
  }

  function itemDaDemanda(d) {
    const item = el('div', `projeto-item${d.estado?.estado === 'sua-vez' ? ' vez' : ''}`);
    const texto = el('div', 'projeto-item-texto');
    const viva = d.sessoes.find((s) => s.viva) ?? d.sessoes[0];
    texto.append(viva ? link(d.titulo, 'projeto-item-titulo', `#sessao=${encodeURIComponent(viva.id)}`) : el('span', 'projeto-item-titulo', d.titulo));
    const meta = el('div', 'projeto-meta');
    meta.append(chip(chipDoEstado(d.estado, d.entregaNova)), metaDaDemanda(d, agora()));
    texto.append(meta);
    item.append(texto);
    const detalhe = detalheDoEstado(d.estado);
    if (detalhe) item.append(link('Ver no Detalhe', 'projeto-botao', detalhe));
    if (pode()) item.append(botao('Concluir', 'verde', (e) => agir(e.currentTarget, rotaDaDemanda(d.id, 'concluir'))));
    return item;
  }

  /** Uma Ação da Mesa: o título abre a Ação na Mesa (a gaveta, ou a folha no celular). */
  function itemDaAcao(a) {
    const v = linhaDaAcao(a, agora());
    const item = el('div', 'projeto-item');
    const texto = el('div', 'projeto-item-texto');
    const meta = el('div', 'projeto-meta');
    meta.append(chip(v.chip), v.meta);
    texto.append(link(v.titulo, 'projeto-item-titulo', rotaDaAcao(a.raia, a.id)), meta);
    item.append(texto);
    return item;
  }

  /** As Ações da Mesa (spec 3.9), no lugar das Demandas que a Mesa abria: só com alguma Ação no projeto. */
  function blocoDasAcoes(acoes = []) {
    if (!acoes.length) return [];
    const bloco = secao('projeto-vidro', 'Ações da Mesa', resumoDasAcoes(acoes));
    bloco.append(...acoes.map(itemDaAcao), el('span', 'projeto-nota', 'Mostra as 20 mais novas, de todas as raias do projeto.'));
    return [bloco];
  }

  function concluidas({ concluidas: lista, totalConcluidas }) {
    if (!totalConcluidas) return [];
    const caixa = el('details', 'projeto-concluidas');
    const resumo = el('summary', '', 'Concluídas ');
    resumo.append(el('span', 'projeto-resumo', `${totalConcluidas} · mostra as 20 mais novas`));
    caixa.append(resumo, ...lista.map((d) => {
      const linha = el('div', 'projeto-concluida', d.titulo);
      linha.append(el('span', 'projeto-resumo', ` · concluída ${quandoFoi(d.concluidaEm, agora())}`));
      return linha;
    }));
    return [caixa];
  }

  function blocoDosRegistros() {
    const bloco = secao('projeto-lado', 'Últimos registros', 'do log-job');
    if (!registros) {
      bloco.append(el('p', 'projeto-resumo', 'Carregando…'));
      return bloco;
    }
    if (registros.erro) {
      const { partes: texto, tentar } = avisoDosRegistros(registros.erro);
      const caixa = partes(el('p', 'projeto-registros-aviso'), texto);
      caixa.setAttribute('role', 'status');
      bloco.append(caixa);
      if (tentar) bloco.append(botao('Tentar de novo', '', () => { carregarRegistros(); pintar(); }));
      return bloco;
    }
    if (!registros.registros.length) bloco.append(el('p', 'projeto-resumo', 'Nenhum registro deste projeto no log-job.'));
    bloco.append(...registros.registros.map((r) => {
      const linha = el('div', 'projeto-registro');
      const meta = el('span', 'projeto-resumo', `${r.machine ?? '?'} · `);
      if (r.branch) meta.append(el('code', '', r.branch), ' · ');
      meta.append(quandoFoi(r.loggedAt, agora()));
      linha.append(el('span', '', r.description), meta);
      return linha;
    }), el('span', 'projeto-nota', 'Mostra os 20 mais novos, de todos os nomes do projeto.'));
    // Um dos nomes não respondeu: os dos outros ficam, e o motivo aparece uma vez.
    if (registros.aviso) bloco.append(el('p', 'projeto-nota', `Faltam os registros de um dos nomes (${registros.aviso}).`));
    return bloco;
  }

  /** As pastas; sem a do Mac do painel, ele vem primeiro, com "sem pasta". */
  function blocoDasPastas(pastas, semPastaNoMac) {
    const bloco = secao('projeto-lado', 'Pastas por máquina');
    if (semPastaNoMac) {
      const falta = el('div', 'projeto-pasta falta');
      falta.append(el('b', '', 'Mac do painel'), el('span', '', 'sem pasta'));
      bloco.append(falta);
    }
    bloco.append(...pastas.map((p) => {
      const linha = el('div', 'projeto-pasta');
      linha.append(el('b', '', p.maquina), el('code', '', p.caminho));
      return linha;
    }), el('p', 'projeto-nota', 'A Sessão principal abre no Mac do painel; as filhas, onde a escolha da máquina sugerir.'));
    return bloco;
  }

  function chaveDoDevflow(c) {
    const rotulo = el('label', 'projeto-chave');
    const entrada = el('input', 'setting-switch');
    entrada.type = 'checkbox';
    entrada.checked = c.ligada;
    entrada.setAttribute('role', 'switch');
    entrada.addEventListener('change', () => virarChave(entrada, c.pedido));
    const texto = el('span', 'projeto-chave-texto');
    texto.append(el('span', '', c.nome), el('span', 'projeto-nota', c.dica));
    rotulo.append(texto, entrada);
    return rotulo;
  }

  /** O bloco Dev-flow: sem o launch, sem ler ainda ou sem raia com topologia, não aparece. */
  function blocoDoDevflow() {
    if (!pode() || !devflow || devflow.linhas?.length === 0) return [];
    const bloco = secao('projeto-lado projeto-devflow', 'Dev-flow');
    if (devflow.falha) {
      bloco.append(el('p', 'projeto-registros-aviso', `Não consegui ler os repositórios do Dev-flow (${devflow.falha}).`));
      return [bloco];
    }
    if (avisoDevflow) {
      const alerta = el('p', 'projeto-alerta', avisoDevflow);
      alerta.setAttribute('role', 'alert');
      bloco.append(alerta);
    }
    bloco.append(...devflow.linhas.map((linha) => {
      const raia = el('div', 'projeto-raia');
      const cabeca = el('div', 'projeto-raia-cabeca');
      cabeca.append(el('b', '', linha.nome), el('span', 'projeto-nota', 'topologia encontrada'));
      raia.append(cabeca, ...linha.chaves.map(chaveDoDevflow));
      return raia;
    }));
    return [bloco];
  }

  function pintarPagina({ projeto, sessoes, demandas, acoes, pastas, ficha, fichaDoCliente, analise, semPastaNoMac }) {
    const principal = el('div', 'projeto-principal');
    const blocoSessoes = secao('projeto-vidro', 'Sessões abertas', resumoDasSessoes(sessoes));
    blocoSessoes.append(...sessoes.map((s) => itemDaSessao(s, projeto, demandas.abertas)));
    if (!sessoes.length) blocoSessoes.append(el('p', 'projeto-resumo', 'Nenhuma sessão aberta neste projeto.'));
    const blocoDemandas = secao('projeto-vidro', 'Demandas', resumoDasDemandas(demandas.abertas.length));
    blocoDemandas.append(...demandas.abertas.map(itemDaDemanda), ...concluidas(demandas));
    principal.append(blocoSessoes, blocoDemandas, ...blocoDasAcoes(acoes));
    const lado = el('aside', 'projeto-aside');
    lado.append(blocoDasFichas(projeto, ficha, fichaDoCliente, analise), ...blocoDoDevflow(), blocoDasPastas(pastas, semPastaNoMac), blocoDosRegistros());
    const corpo = el('div', 'projeto-corpo');
    corpo.append(principal, lado);
    const alerta = el('p', 'projeto-alerta', aviso);
    alerta.setAttribute('role', 'alert');
    alerta.hidden = !aviso;
    raiz.replaceChildren(cabecaDaPagina(projeto), ...(semPastaNoMac ? [avisoSemPasta(projeto)] : []), alerta, corpo);
  }

  /**
   * A subpágina da Ficha do projeto (#236): "‹" para o projeto, o Cliente e o teto na cabeça, a Ficha na coluna larga e
   * a Ficha do cliente só de leitura na lateral, para não se repetir aqui o que já está nela.
   */
  function pintarFicha({ projeto, ficha, fichaDoCliente, analise }) {
    if (estadoDaAnalise(analise) === 'proposta') return pintarProposta(projeto, ficha, analise.proposta);
    const secaoDaFicha = fichaDoProjeto.secao({
      ficha,
      rotaNaApi: rotaDoProjetoNaApi(projeto.nome),
      pode: pode(),
      sub: `O que o código não diz. Vai curta para toda sessão que o painel abre neste projeto${projeto.cliente ? `, junto com a Ficha do cliente ${projeto.cliente}` : ''}. Como rodar, testar e a arquitetura ficam no repositório.`,
      fichaDe: `Ficha do projeto ${projeto.nome}`,
      nadaNeste: 'neste projeto',
    });
    const cabeca = el('header', 'projeto-cabeca');
    const voltar = link('‹', 'projeto-voltar', rotaDoProjeto(projeto.nome));
    voltar.setAttribute('aria-label', `Voltar para ${projeto.nome}`);
    const quem = el('div', 'projeto-cliente', 'Ficha do projeto');
    if (projeto.cliente) quem.append(' · Cliente ', el('b', '', projeto.cliente));
    const nomes = el('div', 'projeto-nomes');
    nomes.append(quem, el('h1', 'projeto-titulo', projeto.nome));
    const esquerda = el('div', 'projeto-cabeca-esquerda');
    esquerda.append(voltar, nomes);
    cabeca.append(esquerda, fichaDoProjeto.teto());
    const principal = el('div', 'projeto-principal');
    principal.append(secaoDaFicha);
    const corpo = el('div', 'projeto-corpo');
    corpo.append(principal);
    if (fichaDoCliente) {
      const lado = el('aside', 'projeto-aside');
      const bloco = secao('projeto-lado', 'Ficha do cliente', projeto.cliente);
      bloco.append(
        estadosDosBlocos(fichaDoCliente),
        el('p', 'projeto-nota', `Vale para todos os projetos do cliente ${projeto.cliente}: não repita aqui.`),
        link(`Abrir a Ficha do cliente ${projeto.cliente}`, 'link-acao', rotaDoCliente(projeto.cliente)),
      );
      lado.append(bloco);
      corpo.append(lado);
    }
    raiz.replaceChildren(cabeca, corpo);
    fichaDoProjeto.focar(raiz);
  }

  /**
   * A proposta da Análise da ficha no lugar da Ficha (Web-Cad-Analise): a cabeça da subpágina, sem o teto (ele vai no
   * pé da proposta) e sem a lateral. Quando todo Bloco proposto tem resposta, a Ficha volta.
   */
  function pintarProposta(projeto, ficha, dela) {
    const cabeca = el('header', 'projeto-cabeca');
    const voltar = link('‹', 'projeto-voltar', rotaDoProjeto(projeto.nome));
    voltar.setAttribute('aria-label', `Voltar para ${projeto.nome}`);
    const quem = el('div', 'projeto-cliente', 'Ficha do projeto');
    if (projeto.cliente) quem.append(' · Cliente ', el('b', '', projeto.cliente));
    const nomes = el('div', 'projeto-nomes');
    nomes.append(quem, el('h1', 'projeto-titulo', projeto.nome));
    const esquerda = el('div', 'projeto-cabeca-esquerda');
    esquerda.append(voltar, nomes);
    cabeca.append(esquerda);
    const ativo = proposta.ativo();
    raiz.replaceChildren(cabeca, ...proposta.nos({ proposta: dela, ficha, rota: rotaDoProjetoNaApi(projeto.nome, '/ficha/proposta'), pode: pode(), agora: agora() }));
    proposta.focar(raiz, ativo);
  }

  /** Um projeto do Cliente na lateral da página dele: o nome, Sua vez e as demandas abertas. */
  function itemDoProjetoDoCliente(p) {
    const item = el('div', `projeto-item${p.suaVez ? ' vez' : ''}`);
    const texto = el('div', 'projeto-item-texto');
    const meta = el('div', 'projeto-meta');
    if (p.suaVez) meta.append(chip({ classe: 'vez', texto: 'Sua vez' }));
    meta.append(partes(el('span'), contaDoProjeto(p).demandas));
    const titulo = link(p.nome, 'projeto-item-titulo', rotaDoProjeto(p.nome));
    if (p.escondido) titulo.classList.add('escondido');
    texto.append(titulo, meta);
    item.append(texto);
    return item;
  }

  /**
   * O bloco Análise da ficha da página do Cliente (#249, Web-Cad-Cliente): o porquê e Analisar a ficha, ou o estado da
   * Análise em curso, como no bloco Fichas do projeto.
   */
  function blocoDaAnaliseDoCliente(dele, analise, comProjetos) {
    const bloco = secao('projeto-lado', 'Análise da ficha');
    const rotaNaApi = rotaDoClienteNaApi(dele.nome, '/analise');
    const estado = estadoDaAnalise(analise);
    bloco.append(...estadoDaAnaliseNoBloco(analise, { rotaNaApi, responder: null, analisando: 'Analisando os projetos' }));
    if (['nenhuma', 'respondida'].includes(estado)) {
      if (!comProjetos) bloco.append(el('p', 'projeto-nota', 'Lê os projetos do Cliente e propõe o texto de cada Bloco. Ponha um projeto neste Cliente para analisar.'));
      else {
        bloco.append(el('p', 'projeto-nota', 'Lê os projetos do Cliente, sem mexer em nada, e propõe o texto de cada Bloco. Nada muda na Ficha até você aceitar, Bloco a Bloco.'));
        if (pode()) bloco.append(botao('Analisar a ficha', '', analisar(rotaNaApi)));
      }
    }
    return bloco;
  }

  /**
   * A página do Cliente (#233): a cabeça com Editar, a Ficha do cliente (#234) e os projetos dele. Com a proposta da
   * Análise da ficha esperando resposta (#249), a proposta fica no lugar da Ficha, como na subpágina do projeto.
   */
  function pintarCliente({ cliente: dele, projetos, ficha, redes = [], analise }) {
    const cabeca = el('header', 'projeto-cabeca');
    const voltar = link('‹', 'projeto-voltar', VOLTAR);
    voltar.setAttribute('aria-label', 'Voltar aos Projetos');
    const nomes = el('div', 'projeto-nomes');
    nomes.append(el('div', 'projeto-cliente', 'Cliente'), el('h1', 'projeto-titulo', dele.nome));
    const esquerda = el('div', 'projeto-cabeca-esquerda');
    esquerda.append(voltar, nomes);
    cabeca.append(esquerda);
    if (pode()) {
      const acoes = el('div', 'projeto-acoes');
      acoes.append(botao('Editar', 'projeto-editar', async () => depoisDoCliente(await form.abrirCliente({ cliente: dele, projetos: projetos.length }))));
      cabeca.append(acoes);
    }
    const bloco = secao('projeto-lado', 'Projetos', String(projetos.length));
    bloco.append(...projetos.map(itemDoProjetoDoCliente));
    if (!projetos.length) bloco.append(el('p', 'projeto-resumo', 'Nenhum projeto deste Cliente ainda. Escolha o Cliente na página de um projeto, ou crie um em Novo projeto, na lista de Projetos.'));
    const lado = el('aside', 'projeto-aside');
    lado.append(blocoDaAnaliseDoCliente(dele, analise, projetos.length > 0), bloco);
    const principal = el('div', 'projeto-principal');
    const naProposta = estadoDaAnalise(analise) === 'proposta';
    const ativo = proposta.ativo();
    if (naProposta) {
      principal.append(...proposta.nos({ proposta: analise.proposta, ficha, rota: rotaDoClienteNaApi(dele.nome, '/ficha/proposta'), pode: pode(), agora: agora() }));
    } else principal.append(fichaDoCliente.secao({
      ficha,
      redes,
      rotaNaApi: rotaDoClienteNaApi(dele.nome),
      pode: pode(),
      titulo: 'Ficha do cliente',
      sub: `Vai no começo de toda sessão que o painel abre nos projetos do cliente ${dele.nome}, em qualquer Máquina. O que é do código fica no CLAUDE.md de cada repositório.`,
      fichaDe: `Ficha do cliente ${dele.nome}`,
      nadaNeste: 'neste Cliente',
    }));
    const corpo = el('div', 'projeto-corpo');
    corpo.append(principal, lado);
    // O erro de Analisar a ficha e de Analisar de novo (o agir) aparece aqui, como na página do projeto.
    const alerta = el('p', 'projeto-alerta', aviso);
    alerta.setAttribute('role', 'alert');
    alerta.hidden = !aviso;
    raiz.replaceChildren(cabeca, alerta, corpo);
    if (!naProposta) fichaDoCliente.focar(raiz);
    else proposta.focar(raiz, ativo);
  }

  function pintarFalha() {
    const texto = falha.status === 404
      ? (cliente ? `O Cliente "${cliente}" não existe (ou mudou de nome).` : `O projeto "${nome}" não existe (ou mudou de nome).`)
      : `Não consegui ler os projetos (${falha.message}).`;
    const caixa = el('div', 'projetos-vazio');
    caixa.append(el('p', '', texto));
    if (nome || cliente) caixa.append(link('Voltar aos Projetos', 'projeto-botao', VOLTAR));
    raiz.replaceChildren(caixa);
  }

  const INTERATIVOS = 'a[href], button, input, select, textarea, summary';
  const rotuloDe = (x) => `${x.tagName}|${x.getAttribute('aria-label') ?? x.textContent.trim()}`;
  const escopoDe = (x) => x.closest('[data-proposta], [data-bloco]');

  /** O controle com o foco, pelo Bloco, rótulo e posição: o redesenho troca os nós, e o foco tem de achar o novo. */
  function guardarFoco() {
    const ativo = document.activeElement;
    if (!ativo || !raiz.contains(ativo) || !ativo.matches(INTERATIVOS)) return null;
    const escopo = escopoDe(ativo);
    const chave = escopo && (escopo.dataset.proposta ? `[data-proposta="${CSS.escape(escopo.dataset.proposta)}"]` : `[data-bloco="${CSS.escape(escopo.dataset.bloco)}"]`);
    const iguais = [...(escopo ?? raiz).querySelectorAll(INTERATIVOS)].filter((x) => rotuloDe(x) === rotuloDe(ativo));
    return { chave, rotulo: rotuloDe(ativo), n: iguais.indexOf(ativo) };
  }

  /** Só se o redesenho largou o foco (no body ou no Bloco): um foco que a tela pediu, num controle, fica onde está. */
  function devolverFoco(antes) {
    const ativo = document.activeElement;
    if (!antes || (ativo && raiz.contains(ativo) && ativo.matches(INTERATIVOS))) return;
    const escopo = antes.chave ? raiz.querySelector(antes.chave) : raiz;
    const iguais = escopo ? [...escopo.querySelectorAll(INTERATIVOS)].filter((x) => rotuloDe(x) === antes.rotulo) : [];
    iguais[antes.n]?.focus({ preventScroll: true });
  }

  function pintar() {
    const antes = guardarFoco();
    pintarSemFoco();
    devolverFoco(antes);
  }

  function pintarSemFoco() {
    pintadoCom = pode();
    raiz.dataset.pagina = cliente ? 'cliente' : naFicha ? 'ficha' : nome ? 'projeto' : 'lista';
    if (falha) return pintarFalha();
    if (!dados) return raiz.replaceChildren(el('p', 'projetos-vazio', 'Carregando…'));
    if (cliente) return pintarCliente(dados);
    if (naFicha) return pintarFicha(dados);
    return nome ? pintarPagina(dados) : pintarLista(dados);
  }

  return {
    /** Cada render (snapshot novo): pede os dados de novo, sem pressa. */
    desenhar() {
      if ((!dados && !falha) || (dados && !ocupada() && pintadoCom !== pode())) pintar();
      pedir();
      pedirDevflow();
    },
    /**
     * null abre a lista; um nome abre a página (e os registros dela); { cliente } abre a página do Cliente;
     * { ficha } abre a Ficha do projeto.
     */
    abrir(novo) {
      const doCliente = novo?.cliente ?? null;
      const daFicha = novo?.ficha ?? null;
      const doProjeto = doCliente ? null : daFicha ?? novo;
      if (doProjeto === nome && doCliente === cliente && Boolean(daFicha) === naFicha && (dados || falha)) return;
      // Da Ficha para a página do mesmo projeto (e de volta) os rascunhos ficam: o "‹" não perde o que se digitou.
      if (doProjeto !== nome) fichaDoProjeto.limpar();
      if (doProjeto !== nome || doCliente !== cliente) proposta.limpar();
      nome = doProjeto;
      naFicha = Boolean(daFicha);
      cliente = doCliente;
      fichaDoCliente.limpar();
      dados = null;
      falha = null;
      aviso = '';
      editando = false;
      devflow = null;
      devflowPedido = false;
      avisoDevflow = '';
      pintar();
      carregar();
      pedirDevflow();
      if (nome && !naFicha) carregarRegistros();
      else if (!nome && !cliente) carregarGaveta();
    },
    aberto: () => nome,
  };
}
