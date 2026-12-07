// A visão Projetos (spec do PR 4): a lista por cliente e a página do projeto (#/projeto/<nome>). Camada de DOM sobre
// projetos.js, que diz os textos. Os dados vêm de /api/projetos e chegam de novo a cada snapshot, no máximo um
// pedido a cada 2 s; os registros do log-job vêm à parte, uma vez por abertura da página (ou em "Tentar de novo").
import { el } from './format.js';
import { rotaDaDemanda } from './modos.js';
import {
  avisoDosRegistros, chipDoEstado, chipsDaSessao, contaDoProjeto, linhaCurtaDoProjeto, metaDaDemanda, metaDaSessao,
  nomeDoGrupo, quandoFoi, resumoDaLista, resumoDasSessoes, rotaDoProjeto, subtituloDoGrupo,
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
 *   aoNova: (projeto: string) => void, aoLigar: (pedido: object) => void }} opcoes
 *   aoNova abre a Nova demanda com o projeto marcado; aoLigar abre a janela Ligar (ligar-janela.js).
 */
export function createProjetosView({ raiz, api, features, agora, aoNova, aoLigar }) {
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

  function pintarLista({ grupos, escondidos }) {
    const cabeca = el('header', 'projetos-cabeca');
    cabeca.append(partes(el('p', 'projetos-resumo'), resumoDaLista(grupos).flatMap((p, i) => (i ? [{ texto: ' · ' }, p] : [p]))));
    if (escondidos || mostrarEscondidos) {
      const caixa = el('label', 'projetos-escondidos');
      const marca = el('input');
      marca.type = 'checkbox';
      marca.checked = mostrarEscondidos;
      marca.addEventListener('change', () => { mostrarEscondidos = marca.checked; carregar(); });
      caixa.append(marca, 'Mostrar escondidos ', el('span', '', `(${escondidos})`));
      cabeca.append(caixa);
    }
    const corpo = grupos.length
      ? grupos.map(grupoDaLista)
      : [el('p', 'projetos-vazio', 'Nenhum projeto ainda. Eles aparecem quando uma sessão abre numa pasta de projeto.')];
    raiz.replaceChildren(cabeca, ...corpo);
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
    if (pode()) item.append(botao('Concluir', 'verde', (e) => agir(e.currentTarget, rotaDaDemanda(d.id, 'concluir'))));
    return item;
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
    }), el('span', 'projeto-nota', 'Mostra os 20 mais novos.'));
    return bloco;
  }

  function blocoDasPastas(pastas) {
    const bloco = secao('projeto-lado', 'Pastas por máquina');
    if (!pastas.length) bloco.append(el('p', 'projeto-resumo', 'Nenhuma pasta deste projeto numa máquina ligada.'));
    bloco.append(...pastas.map((p) => {
      const linha = el('div', 'projeto-pasta');
      linha.append(el('b', '', p.maquina), el('code', '', p.caminho));
      return linha;
    }), el('p', 'projeto-nota', 'A Nova demanda abre numa destas pastas; a máquina sugerida sai da escolha.'));
    return bloco;
  }

  function pintarPagina({ projeto, sessoes, demandas, pastas }) {
    const principal = el('div', 'projeto-principal');
    const blocoSessoes = secao('projeto-vidro', 'Sessões abertas', resumoDasSessoes(sessoes));
    blocoSessoes.append(...sessoes.map((s) => itemDaSessao(s, projeto, demandas.abertas)));
    if (!sessoes.length) blocoSessoes.append(el('p', 'projeto-resumo', 'Nenhuma sessão aberta neste projeto.'));
    const blocoDemandas = secao('projeto-vidro', 'Demandas', resumoDasDemandas(demandas.abertas.length));
    blocoDemandas.append(...demandas.abertas.map(itemDaDemanda), ...concluidas(demandas));
    principal.append(blocoSessoes, blocoDemandas);
    const lado = el('aside', 'projeto-aside');
    lado.append(blocoDasPastas(pastas), blocoDosRegistros());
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
    },
    /** null abre a lista; um nome abre a página (e os registros dela). */
    abrir(novo) {
      if (novo === nome && (dados || falha)) return;
      nome = novo;
      dados = null;
      falha = null;
      aviso = '';
      editando = false;
      pintar();
      carregar();
      if (nome) carregarRegistros();
    },
    aberto: () => nome,
  };
}
