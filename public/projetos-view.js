// A visão Projetos (specs dos PRs 4 e 6): a lista por cliente, com Novo projeto e a gaveta "Sem projeto", e a página
// do projeto (#/projeto/<nome>), com Editar. Camada de DOM sobre projetos.js, que diz os textos; o formulário é o de
// projeto-form.js. Os dados vêm de /api/projetos e chegam de novo a cada snapshot, no máximo um pedido a cada 2 s; os
// registros do log-job vêm à parte, uma vez por abertura da página (ou em "Tentar de novo"), e a gaveta uma vez por
// abertura da lista (ou depois de salvar). O bloco Dev-flow (PR 8) lê GET /api/mesa/repositorios uma vez por abertura
// da página e depois de cada chave, só com o Ajuste Abrir sessões.
import { el } from './format.js';
import { rotaDaAcao } from './mesa.js';
import { rotaDaDemanda } from './modos.js';
import {
  avisoDaGaveta, avisoDosRegistros, chipDoEstado, chipsDaSessao, clienteDaGaveta, contaDoProjeto, detalheDoEstado, linhaCurtaDoProjeto,
  linhaDaAcao, linhasDoDevflow, metaDaDemanda, metaDaSessao, nomeDoGrupo, projetoDaGaveta, quandoFoi, resumoDaGaveta, resumoDaLista, resumoDasSessoes,
  resumoDasAcoes, rotaDoProjeto, subtituloDoGrupo,
} from './projetos.js';

const ESPERA_MS = 2000;
const VOLTAR = '#/projetos';
const resumoDasDemandas = (n) => (n ? `${n} ${n === 1 ? 'aberta' : 'abertas'}` : 'nenhuma aberta');
const rotaDoProjetoNaApi = (nome, resto = '') => `/api/projetos/${encodeURIComponent(nome)}${resto}`;

/** Partes de texto ({texto, forte} ou {codigo}) num nó. */
function partes(no, lista) {
  no.append(...lista.map((p) => {
    if (p.codigo) return el('code', '', p.codigo);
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
 *   aoNova: (projeto: string) => void, aoLigar: (pedido: object) => void, form: object }} opcoes
 *   aoNova abre a Nova demanda com o projeto marcado; aoLigar abre a janela Ligar (ligar-janela.js); form é o
 *   formulário de projeto (projeto-form.js).
 */
export function createProjetosView({ raiz, api, features, agora, aoNova, aoLigar, form }) {
  let nome = null;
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
  // A primeira pintura pode sair antes do snapshot (sem as features): quando o pode muda, pinta de novo.
  let pintadoCom = null;

  async function carregar() {
    espera = null;
    ultimo = Date.now();
    const vez = ++pedido;
    const alvo = nome;
    try {
      const resposta = await api.get(alvo ? rotaDoProjetoNaApi(alvo) : `/api/projetos${mostrarEscondidos ? '?escondidos=1' : ''}`);
      if (vez !== pedido) return;
      dados = resposta;
      falha = null;
    } catch (error) {
      if (vez !== pedido) return;
      dados = null;
      falha = error;
    }
    if (!editando) pintar();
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
    if (!nome && !editando) pintar();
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
    if (!nome || devflowPedido || !pode()) return;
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
    const titulo = el('h2', '', nomeDoGrupo(grupo.cliente));
    titulo.id = `projetos-grupo-${indice}`;
    titulo.append(el('span', '', subtituloDoGrupo(grupo)));
    no.setAttribute('aria-labelledby', titulo.id);
    no.append(titulo, ...grupo.projetos.map(linhaDoProjeto));
    return no;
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
      const acoes = el('div', 'gaveta-acoes');
      acoes.append(
        botao('Criar projeto', '', async () => depoisDoFormulario(await form.abrir({ inicial: projetoDaGaveta(linha) }))),
        botao('Ligar a…', '', async () => depoisDoFormulario(await form.ligar({ nome: linha.nome, projetos: todos }))),
      );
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
    if (pode()) direita.append(botao('Novo projeto', 'laranja', async () => depoisDoFormulario(await form.abrir())));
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

  function campoDoCliente(projeto) {
    const forma = el('form', 'projeto-cliente-forma');
    const campo = el('input', 'projeto-cliente-campo');
    campo.value = projeto.cliente ?? '';
    campo.maxLength = 60;
    campo.setAttribute('aria-label', 'Cliente do projeto (vazio tira o cliente)');
    const fechar = () => { editando = false; pintar(); };
    forma.addEventListener('submit', (event) => {
      event.preventDefault();
      editando = false;
      agir(campo, rotaDoProjetoNaApi(projeto.nome), { cliente: campo.value.trim() || null });
    });
    campo.addEventListener('keydown', (event) => { if (event.key === 'Escape') { event.preventDefault(); fechar(); } });
    campo.addEventListener('blur', () => { if (editando) fechar(); });
    forma.append(campo);
    queueMicrotask(() => campo.focus());
    return forma;
  }

  function linhaDoCliente(projeto) {
    const linha = el('div', 'projeto-cliente', 'Cliente ');
    if (editando) linha.append(campoDoCliente(projeto));
    else if (!pode()) linha.append(el('b', '', projeto.cliente ?? 'sem cliente'));
    else {
      const mudar = botao(projeto.cliente ?? 'escolher', 'projeto-cliente-botao', () => { editando = true; pintar(); });
      mudar.setAttribute('aria-label', `Mudar o cliente (agora: ${projeto.cliente ?? 'sem cliente'})`);
      linha.append(mudar);
    }
    return linha;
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
      acoes.append(botao('Editar', 'projeto-editar', async () => depoisDoFormulario(await form.abrir({
        projeto: { ...projeto, pastas: Object.fromEntries(dados.pastas.map((p) => [p.maquina, p.caminho])) },
        demandas: dados.demandas.abertas.length + dados.demandas.totalConcluidas,
      }))));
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

  function blocoDasPastas(pastas) {
    const bloco = secao('projeto-lado', 'Pastas por máquina');
    if (!pastas.length) bloco.append(el('p', 'projeto-resumo', pode() ? 'Nenhuma pasta cadastrada: cadastre em Editar.' : 'Nenhuma pasta cadastrada.'));
    bloco.append(...pastas.map((p) => {
      const linha = el('div', 'projeto-pasta');
      linha.append(el('b', '', p.maquina), el('code', '', p.caminho));
      return linha;
    }), el('p', 'projeto-nota', 'A Nova demanda abre numa destas pastas; a máquina sugerida sai da escolha.'));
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

  function pintarPagina({ projeto, sessoes, demandas, acoes, pastas }) {
    const principal = el('div', 'projeto-principal');
    const blocoSessoes = secao('projeto-vidro', 'Sessões abertas', resumoDasSessoes(sessoes));
    blocoSessoes.append(...sessoes.map((s) => itemDaSessao(s, projeto, demandas.abertas)));
    if (!sessoes.length) blocoSessoes.append(el('p', 'projeto-resumo', 'Nenhuma sessão aberta neste projeto.'));
    const blocoDemandas = secao('projeto-vidro', 'Demandas', resumoDasDemandas(demandas.abertas.length));
    blocoDemandas.append(...demandas.abertas.map(itemDaDemanda), ...concluidas(demandas));
    principal.append(blocoSessoes, blocoDemandas, ...blocoDasAcoes(acoes));
    const lado = el('aside', 'projeto-aside');
    lado.append(...blocoDoDevflow(), blocoDasPastas(pastas), blocoDosRegistros());
    const corpo = el('div', 'projeto-corpo');
    corpo.append(principal, lado);
    const alerta = el('p', 'projeto-alerta', aviso);
    alerta.setAttribute('role', 'alert');
    alerta.hidden = !aviso;
    raiz.replaceChildren(cabecaDaPagina(projeto), alerta, corpo);
  }

  function pintarFalha() {
    const texto = falha.status === 404 ? `O projeto "${nome}" não existe (ou mudou de nome).` : `Não consegui ler os projetos (${falha.message}).`;
    const caixa = el('div', 'projetos-vazio');
    caixa.append(el('p', '', texto));
    if (nome) caixa.append(link('Voltar aos Projetos', 'projeto-botao', VOLTAR));
    raiz.replaceChildren(caixa);
  }

  function pintar() {
    pintadoCom = pode();
    raiz.dataset.pagina = nome ? 'projeto' : 'lista';
    if (falha) return pintarFalha();
    if (!dados) return raiz.replaceChildren(el('p', 'projetos-vazio', 'Carregando…'));
    return nome ? pintarPagina(dados) : pintarLista(dados);
  }

  return {
    /** Cada render (snapshot novo): pede os dados de novo, sem pressa. */
    desenhar() {
      if ((!dados && !falha) || (dados && !editando && pintadoCom !== pode())) pintar();
      pedir();
      pedirDevflow();
    },
    /** null abre a lista; um nome abre a página (e os registros dela). */
    abrir(novo) {
      if (novo === nome && (dados || falha)) return;
      nome = novo;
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
      if (nome) carregarRegistros();
      else carregarGaveta();
    },
    aberto: () => nome,
  };
}
