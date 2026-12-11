// A Ficha da Change na Mesa (spec do PR 8, 3.12; quadro Web-Mesa-Ficha): a folha sobre a Mesa, aberta pelo endereço
// #/mesa/<raia>/ficha/<pr>. Camada de DOM sobre mesa-ficha.js, que diz os textos e as medidas. Os dados vêm de
// GET /api/mesa/ficha/<raia>/<pr> a cada abertura; a linha da Change e a Espera, da última leitura da raia (`leitura`).
// Fechar volta ao endereço da gaveta (ou da raia), e o endereço fecha a ficha (mesa-view.js chama fechar()).
import { el } from './format.js';
import { erroDaFicha, fichaDaChange, voltaDaFicha } from './mesa-ficha.js';
import { FECHAR, icone } from './icone.js';
import { pipelineDaVista } from './mesa.js';
import { pipelineNos } from './mesa-pipeline-view.js';

const SVG = 'http://www.w3.org/2000/svg';

function link(texto, classe, href, fora = false) {
  const no = el('a', classe, texto);
  no.href = href;
  if (fora) {
    no.target = '_blank';
    no.rel = 'noopener';
  }
  return no;
}

/** A pausa da Espera no círculo do passo (SVG, nada de emoji). */
function pausa() {
  const svg = document.createElementNS(SVG, 'svg');
  Object.entries({ width: 12, height: 12, viewBox: '0 0 12 12', 'aria-label': 'em Espera', role: 'img' }).forEach(([k, v]) => svg.setAttribute(k, String(v)));
  for (const x of [2, 7.4]) {
    const barra = document.createElementNS(SVG, 'rect');
    Object.entries({ x, y: 1.5, width: 2.6, height: 9, rx: 1, fill: 'currentColor' }).forEach(([k, v]) => barra.setAttribute(k, String(v)));
    svg.append(barra);
  }
  return svg;
}

function cartao(rotulo, titulo, classe = '') {
  const no = el('section', `ficha-card ${classe}`.trim());
  no.setAttribute('aria-label', rotulo);
  if (titulo) no.append(el('span', 'ficha-rot', titulo));
  return no;
}

/** Os itens com um "·" entre eles. */
function comPontos(itens) {
  return itens.flatMap((no, i) => (i ? [el('span', 'ficha-ponto', '·'), no] : [no]));
}

/**
 * @param {{ api: object, agora: () => number, leitura: (raia: string) => object | null,
 *   agir?: (raia: string, botao: object, no?: HTMLButtonElement) => Promise<string>, daMesa?: () => { maquinas: object[], podeAgir: boolean } }} opcoes
 *   leitura: a raia de GET /api/mesa (a linha da Change, a caixa e a Espera), ou null; agir e daMesa: os botões da
 *   Mesa (os mesmos da gaveta, pela vista da Mesa).
 */
export function createFichaView({ api, agora, leitura, agir = null, daMesa = () => ({ maquinas: [], podeAgir: false }) }) {
  const veu = el('div', 'ficha-veu');
  veu.hidden = true;
  const folha = el('article', 'ficha');
  folha.setAttribute('role', 'dialog');
  folha.hidden = true;
  let alvo = null;
  let pedido = 0;
  let volta = null;
  let erroDaMesa = '';

  const sair = () => { if (volta) location.hash = volta.href; };
  veu.addEventListener('click', sair);
  folha.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    sair();
  });

  /** A linha de cima: ← a gaveta, GitHub ↗ (com a ficha) e o ✕. O link do Dev-flow fica de fora: a página não tem o DEVFLOW_URL. */
  function topo(github) {
    const no = el('div', 'ficha-topo');
    const fechar = link('', 'mesa-fechar', volta.href);
    fechar.setAttribute('aria-label', 'Fechar');
    fechar.append(icone(FECHAR, 16));
    no.append(link(volta.texto, 'ficha-volta', volta.href), el('span', 'mesa-espaco'));
    if (github) no.append(link('GitHub ↗', 'ficha-bt', github, true));
    no.append(fechar);
    return no;
  }

  function mostrar(partes) {
    // O foco vai ao ✕, menos se a pessoa já está em outro lugar da página (a busca, por exemplo).
    const ativo = document.activeElement;
    const longe = ativo && ativo !== document.body && !folha.contains(ativo);
    folha.replaceChildren(...partes);
    if (!longe) folha.querySelector('.mesa-fechar')?.focus();
  }

  function pintarAviso(texto, comBotao) {
    const corpo = el('div', 'ficha-aviso-geral');
    corpo.append(el('p', '', texto));
    if (comBotao) {
      const botao = el('button', 'mesa-botao', '↻ tentar de novo');
      botao.type = 'button';
      botao.addEventListener('click', carregar);
      corpo.append(botao);
    }
    mostrar([topo(null), corpo]);
  }

  function cabeca(f) {
    const no = el('header', 'ficha-cabeca');
    const linha1 = el('div', 'ficha-titulo');
    linha1.append(el('h2', '', `#${f.pr}`), el('span', 'ficha-nome', f.titulo));
    const raia = el('span', 'ficha-raia');
    const cor = el('span', 'ficha-raia-cor');
    if (f.raia.cor != null) cor.style.background = `var(--cb-projeto-${f.raia.cor})`;
    raia.append(cor, f.raia.nome);
    const itens = [raia];
    if (f.branch) itens.push(el('code', 'ficha-branch', f.branch));
    if (f.autor) itens.push(el('span', '', `de @${f.autor}`));
    if (f.par.length) {
      const par = el('span', '', 'Par: ');
      f.par.forEach((p, i) => par.append(...(i ? [' e '] : []), link(`${p.rot} #${p.pr}`, '', p.href, true)));
      itens.push(par);
    }
    if (f.toca) itens.push(el('span', '', f.toca));
    const meta = el('div', 'ficha-meta');
    meta.append(...comPontos(itens));
    no.append(linha1, meta);
    return no;
  }

  function situacao(f) {
    const no = el('section', 'ficha-situacao');
    no.setAttribute('aria-label', 'Situação');
    if (f.criticidade) no.dataset.crit = f.criticidade;
    const linha = el('div', 'ficha-situacao-linha');
    linha.append(el('span', 'ficha-estado', f.situacao.numero), el('strong', '', f.situacao.frase));
    if (f.situacao.vez) {
      const vez = el('span', 'ficha-vez', f.situacao.vez.texto);
      if (f.situacao.vez.sua) vez.dataset.sua = '';
      linha.append(vez);
    }
    no.append(linha);
    if (f.situacao.texto) no.append(el('p', 'ficha-situacao-texto', f.situacao.texto));
    if (f.selos.length) {
      const selos = el('div', 'ficha-selos');
      selos.append(...f.selos.map((s) => {
        const selo = el('span', 'ficha-selo');
        selo.dataset.tipo = s.tipo;
        if (s.tipo === 'prazo' && f.criticidade) selo.dataset.crit = f.criticidade;
        selo.append(el('i'), s.t);
        return selo;
      }));
      no.append(selos);
    }
    return no;
  }

  function trilha(f) {
    const no = cartao('Track', 'Track · o caminho da Change no fluxo', 'ficha-trilha');
    const lista = el('ol', 'ficha-passos');
    lista.append(...f.trilha.passos.map((p) => {
      const item = el('li', 'ficha-passo');
      item.dataset.marca = p.marca;
      if (p.parado) item.dataset.parado = '';
      const marca = el('span', 'ficha-passo-marca');
      if (p.marca === 'done') marca.textContent = '✓';
      if (p.pausa) marca.append(pausa());
      item.append(el('span', 'ficha-passo-linha'), marca, el('span', 'ficha-passo-nome', p.nome), el('span', 'ficha-passo-nota', p.nota));
      return item;
    }));
    no.append(lista);
    if (f.trilha.quadro.length) {
      const quadro = el('div', 'ficha-quadro');
      quadro.append(...f.trilha.quadro.map((q) => {
        const parte = el('div', 'ficha-quadro-parte');
        parte.dataset.tipo = q.tipo;
        parte.append(el('span', 'ficha-quadro-rot', q.rot), el('span', 'ficha-quadro-t', q.t));
        return parte;
      }));
      no.append(quadro);
    }
    return no;
  }

  function tempo(f) {
    const no = cartao('Tempo', null);
    const t = f.tempo;
    if (t) {
      const linha = el('div', 'ficha-tempo-topo');
      const n = el('b', 'ficha-tempo-n', t.numero);
      if (t.tom) n.dataset.tom = t.tom;
      linha.append(el('span', 'ficha-rot', 'Tempo no passo atual'), n, el('span', 'ficha-tempo-de', t.de));
      const barra = el('div', 'ficha-barra');
      const cheia = el('div', 'ficha-barra-cheia');
      cheia.style.width = `${t.barra}%`;
      if (t.listrada) cheia.dataset.listrada = '';
      if (t.tom) cheia.dataset.tom = t.tom;
      barra.append(cheia);
      if (t.prazo != null) {
        const marco = el('div', 'ficha-barra-prazo');
        marco.style.left = `${t.prazo}%`;
        marco.setAttribute('aria-hidden', 'true');
        barra.append(marco);
      }
      const rotulos = el('div', 'ficha-barra-rotulos');
      rotulos.append(el('span', '', t.inicio));
      if (t.prazo != null) rotulos.append(el('span', 'ficha-barra-rot-prazo', 'prazo'));
      rotulos.append(el('span', '', t.fim));
      no.append(linha, barra, rotulos);
      if (t.nota) no.append(el('p', 'ficha-nota', t.nota));
    }
    if (f.fatias.lista.length) {
      const fatias = el('div', 'ficha-fatias');
      const legenda = el('div', 'ficha-legenda');
      for (const fatia of f.fatias.lista) {
        const parte = el('span', 'ficha-fatia', fatia.curto);
        parte.dataset.passo = fatia.id;
        parte.style.width = `${fatia.w}%`;
        parte.title = fatia.t;
        fatias.append(parte);
        const item = el('span', 'ficha-legenda-item');
        const cor = el('i');
        cor.dataset.passo = fatia.id;
        item.append(cor, fatia.t);
        legenda.append(item);
      }
      no.append(el('span', 'ficha-rot ficha-rot-fatias', f.fatias.titulo), fatias, legenda);
    }
    return no;
  }

  function linhaDoTempo(f) {
    const l = f.linhaDoTempo;
    const no = cartao('Linha do tempo', l.titulo);
    const eixo = el('div', 'ficha-eixo');
    eixo.setAttribute('aria-hidden', 'true');
    for (const raia of l.raias) {
      const faixa = el('div', 'ficha-faixa');
      faixa.append(...raia.pontos.map((p) => {
        const ponto = el('span', 'ficha-ev');
        ponto.dataset.tipo = p.tipo;
        ponto.style.left = `${p.x}%`;
        ponto.title = p.t;
        return ponto;
      }));
      eixo.append(el('span', 'ficha-faixa-nome', raia.nome), faixa);
    }
    const dias = el('div', 'ficha-dias');
    dias.append(...l.dias.map((d) => {
      const dia = el('span', '', d.t);
      dia.style.left = `${d.x}%`;
      return dia;
    }));
    eixo.append(el('span'), dias);
    const lista = el('ol', 'ficha-historico');
    lista.append(...l.lista.map((h) => {
      const item = el('li');
      const cor = el('i');
      cor.dataset.tipo = h.tipo;
      const texto = el('span', 'ficha-historico-t', `${h.t} `);
      texto.append(el('span', 'ficha-historico-quem', `· ${h.quem}`));
      item.append(cor, el('span', 'ficha-historico-quando', h.quando), texto);
      return item;
    }));
    no.append(eixo, lista);
    return no;
  }

  function espera(e) {
    const no = cartao('Espera', '‖ Em Espera de uma dependência de Release', 'ficha-espera');
    const elo = (parte, quem) => {
      const caixa = el('div', 'ficha-elo');
      if (quem) caixa.dataset.quem = '';
      const pr = parte.href ? link(`${parte.pr} ↗`, 'ficha-elo-pr', parte.href, true) : el('strong', 'ficha-elo-pr', parte.pr);
      caixa.append(el('span', 'ficha-elo-rot', parte.rot), pr, el('span', 'ficha-elo-sit', parte.sit));
      return caixa;
    };
    const seta = el('div', 'ficha-elo-seta');
    seta.setAttribute('aria-hidden', 'true');
    seta.append(el('i'), el('span', '', 'espera'));
    const corrente = el('div', 'ficha-corrente');
    corrente.append(elo(e.esta, false), seta, elo(e.quem, true));
    no.append(corrente, el('p', 'ficha-espera-linha', e.linha));
    if (e.segura) no.append(el('p', 'ficha-nota', e.segura));
    return no;
  }

  function bundle(membros) {
    const no = cartao('Bundle', 'Bundle · sobem juntas');
    no.append(...membros.map((m) => {
      const linha = el('div', 'ficha-membro');
      linha.dataset.tom = m.tom;
      const nome = el('span', 'ficha-membro-nome', `${m.repo} `);
      nome.append(link(`#${m.pr}`, 'ficha-membro-pr', m.href, true));
      if (m.este) nome.append(' ', el('span', 'ficha-membro-este', m.este));
      linha.append(el('i'), nome, el('span', 'ficha-membro-sit', m.sit));
      return linha;
    }));
    return no;
  }

  function avisos(lista) {
    const no = cartao('Avisos', 'Avisos do Dev-flow');
    no.append(...lista.map((a) => {
      const aviso = el('div', 'ficha-aviso');
      aviso.dataset.tipo = a.tipo;
      if (a.code) aviso.dataset.code = a.code;
      const texto = el('span', 'ficha-aviso-texto');
      texto.append(el('strong', '', a.t), el('span', '', a.d));
      aviso.append(el('i'), texto);
      return aviso;
    }));
    return no;
  }

  /** Um botão da Mesa na ficha: o agir confirma (o ▶ review), desliga o botão e diz "abrindo…" até o pedido voltar. */
  function botaoNo(b) {
    const bt = el('button', `mesa-botao mesa-bt ${b.classe === 'so-hover' ? 'leve' : b.classe ?? ''}`.trim(), b.t);
    bt.type = 'button';
    bt.addEventListener('click', async () => {
      erroDaMesa = await agir(alvo.raia, b, bt);
      carregar();
    });
    return bt;
  }

  /** "Demandas da Mesa sobre esta Change" e os botões da linha dela (Desvio 7). */
  function mesaNo(f) {
    const no = cartao('Mesa', 'Demandas da Mesa sobre esta Change', 'ficha-mesa');
    if (f.mesa.acoes.length && agir) {
      const linha = el('div', 'mesa-botoes');
      linha.append(...f.mesa.acoes.map(botaoNo));
      no.append(linha);
    }
    if (erroDaMesa) no.append(el('p', 'mesa-gaveta-erro', erroDaMesa));
    no.append(...f.mesa.demandas.map((d) => {
      const item = el('div', 'ficha-mesa-demanda');
      item.append(d.href ? Object.assign(el('a', '', d.titulo), { href: d.href }) : el('strong', '', d.titulo), el('span', 'ficha-rot', d.estado));
      if (d.resumo) item.append(el('p', '', d.resumo));
      return item;
    }));
    // O Movimento de fora: tirado da leitura, com a borda tracejada do Andamento.
    no.append(...f.mesa.fora.map((m) => {
      const item = el('div', 'ficha-mesa-demanda ficha-mesa-fora');
      item.append(el('strong', '', m.titulo), el('span', 'ficha-rot', m.quem), el('p', '', m.frase));
      return item;
    }));
    if (!f.mesa.demandas.length && !f.mesa.fora.length) no.append(el('span', 'ficha-rot', 'nenhuma ainda'));
    return no;
  }

  function pintarFicha(f) {
    folha.setAttribute('aria-label', `Ficha da Change #${f.pr}`);
    const esquerda = el('div', 'ficha-coluna');
    if (f.tempo || f.fatias.lista.length) esquerda.append(tempo(f));
    esquerda.append(linhaDoTempo(f));
    const direita = el('div', 'ficha-coluna');
    if (f.espera) direita.append(espera(f.espera));
    if (f.bundle) direita.append(bundle(f.bundle));
    if (f.avisos.length) direita.append(avisos(f.avisos));
    if (f.mesa.acoes.length || f.mesa.demandas.length || f.mesa.fora.length) direita.append(mesaNo(f));
    const colunas = el('div', 'ficha-colunas');
    colunas.append(esquerda, direita);
    mostrar([topo(f.github), cabeca(f), situacao(f), trilha(f), colunas, el('span', 'ficha-rodape', f.rodape)]);
  }

  /** O Pipeline de cada PR da Change (GET /api/mesa/pipeline), depois da ficha: entra no fim da coluna da direita. */
  async function lerPipeline(meu, raia, pr) {
    try {
      const itens = pipelineDaVista(await api.get(`/api/mesa/pipeline/${encodeURIComponent(raia)}/${pr}`));
      if (meu !== pedido || !itens.length) return;
      const no = cartao('Pipeline', 'Pipeline · Woodpecker', 'ficha-pipeline');
      for (const item of itens) {
        const parte = el('div', 'ficha-pipeline-item');
        parte.append(...pipelineNos(item, { comPr: true, botao: agir && daMesa().podeAgir ? botaoNo : null }));
        no.append(parte);
      }
      folha.querySelector('.ficha-colunas > .ficha-coluna:last-child')?.append(no);
    } catch { /* sem o cartão: a ficha fica */ }
  }

  async function carregar() {
    const meu = ++pedido;
    const { raia, pr } = alvo;
    folha.setAttribute('aria-label', `Ficha da Change #${pr}`);
    pintarAviso(`Lendo a ficha do #${pr} no Dev-flow…`, false);
    try {
      const dados = await api.get(`/api/mesa/ficha/${encodeURIComponent(raia)}/${pr}`);
      if (meu !== pedido) return;
      const mesa = leitura(raia);
      volta = voltaDaFicha(raia, pr, mesa);
      pintarFicha(fichaDaChange(dados, { raia, pr, agora: agora(), mesa, ...daMesa() }));
      lerPipeline(meu, raia, pr);
    } catch (error) {
      if (meu === pedido) pintarAviso(erroDaFicha(error, pr), true);
    }
  }

  return {
    /** Abre (ou troca) a ficha do PR sobre a Mesa. */
    abrir(raiz, raia, pr) {
      if (!folha.isConnected) raiz.append(veu, folha);
      if (alvo?.raia === raia && alvo?.pr === pr && !folha.hidden) return;
      alvo = { raia, pr };
      erroDaMesa = '';
      volta = voltaDaFicha(raia, pr, leitura(raia));
      veu.hidden = false;
      folha.hidden = false;
      carregar();
    },
    /** O endereço saiu da ficha: some, e uma resposta atrasada não a reabre. */
    fechar() {
      pedido += 1;
      alvo = null;
      veu.hidden = true;
      folha.hidden = true;
      folha.replaceChildren();
    },
  };
}
