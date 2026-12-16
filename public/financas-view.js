// A visão Finanças (#/financas, quadros Web-Financas, Cel-Financas e Financas-Estados), em sete áreas (gflexdev/financas#32,
// quadros Web-Fin-Resumo e Cel-Fin-Resumo), cada uma na sua rota (#/financas/<área>): no painel largo, uma fileira de
// abas que são links; no celular, o Resumo termina na lista das áreas e cada uma abre como subtela com "‹ Finanças". O
// topo (período, "lido há") é o mesmo em todas. O conteúdo de cada área sai de CONTEUDO, em createFinancasView; a área
// sem conteúdo mostra o `vazio` dela (AREAS, em financas.js). Resumo: Para você, os quatro números do dia e os próximos
// 7 dias (financas-resumo.js); Contas: as contas da Casa e da GFLEX nos próximos 30 dias, as Conexões e as Reservas
// (financas-contas-view.js); Compromissos; e os Gastos do mês (financas-gastos-view.js no painel largo; no celular, só
// leitura, financas-gastos-celular-view.js). Camada de DOM sobre financas.js. As ações são o Enviar extrato de cada
// Conta manual (Financas-Extrato, Cel-Financas-Extrato), que manda o OFX ao painel e relê, e o Corrigir e o Classificar
// dos Gastos (só no painel largo); o resto só mostra.
// Lê GET /api/financas (e os Gastos) ao abrir e a cada minuto com a tela aberta. No celular as contas viram linhas
// compactas que abrem.
// Antes de tudo, a Chave de Finanças (ADR 0009): travada, a visão só mostra o Destravar com o 1Password (ou o cadastro
// da passkey); destravada, a faixa "aberta até" com o Travar agora, e a tela trava sozinha quando os 15 minutos acabam.
import { el } from './format.js';
import { createGastos } from './financas-gastos-view.js';
import { createExtrato } from './financas-extrato-view.js';
import { createCaixa } from './financas-caixa-view.js';
import { createContas } from './financas-contas-view.js';
import { contasDaArea, VER_NO_EXTRATO } from './financas-contas.js';
import { createGastosDoCelular } from './financas-gastos-celular-view.js';
import { createCompromissos } from './financas-compromissos-view.js';
import { createCartoes } from './financas-cartoes-view.js';
import { ritmoSecao } from './financas-ritmo-view.js';
import { createDivergencias } from './financas-divergencias-view.js';
import { novoId } from './financas-pecas.js';
import { contagemDaAba } from './financas-divergencias.js';
import { icone, ICONES_DO_EXTRATO, ICONES_DOS_AVISOS_DE_FINANCAS as ICONES } from './icone.js';
import { MIDIA_DO_CELULAR } from './navegacao.js';
import { readToken } from './api.js';
import { qrSvg } from './pair-settings.js';
import { areasDoCelular, maisNoParaVoce, nadaParaVoce, numerosDoDia, paraVoce, proximos7Dias, TITULO_PARA_VOCE } from './financas-resumo.js';
import {
  AREAS, alvoDoEndereco, areaDoEndereco, mesDeHoje, TEXTOS_DA_CHAVE, abertaAte, codigoDaChave, credencialDaPasskey, erroDaChave, horaDe, opcoesDaPasskey, telaDaTrava,
  avisoDaTrava, ENDERECO_DE_FINANCAS, LADO_VAZIO, LIMITE_DO_EXTRATO, NAO_CONFIGURADO, TEXTOS, dia, foraDoAr, importando, linhaDoAviso, lidoQuando,
  periodo, quebraNoSimbolo, resultadoDoEnvio, rotuloDoEnvio, semConta,
} from './financas.js';

const RELER_MS = 60_000;
/** O leitor de tela só anuncia o que muda num role="status" que já existe: o texto novo entra um instante depois dele. */
const ESPERA_DO_ANUNCIO_MS = 150;
/** O aviso de que Finanças vai travar sai 1 minuto antes (WCAG 2.2.1: dá tempo de salvar a correção). */
const AVISO_DA_TRAVA_MS = 60_000;
const NOME_DO_AVISO = Object.freeze({
  falta_de_saldo: 'Falta de saldo', parcela: 'Parcela de Compromisso', transferencia: 'Transferência', conexao: 'Conexão', divergencia: 'Divergência que não bate',
});


/** Uma seção com título (h2) ligado por aria-labelledby. */
function secao(titulo, ...extra) {
  const no = el('section', 'fin-secao');
  const h2 = el('h2', 'fin-titulo-secao', titulo);
  h2.id = novoId('fin-secao');
  no.setAttribute('aria-labelledby', h2.id);
  no.append(h2, ...extra);
  return { no, h2 };
}

/**
 * Uma caixa de estado do quadro Financas-Estados: título e texto. `erro` borda no erro (não é o coral); `link`
 * ({ href, texto }) é o próximo passo em outra área, um botão neutro.
 */
function caixa(titulo, texto, { erro = false, status = false, link = null } = {}) {
  const no = el('div', `fin-caixa${erro ? ' erro' : ''}`);
  if (status) no.setAttribute('role', 'status');
  no.append(el('p', 'fin-caixa-titulo', titulo), el('p', 'fin-caixa-texto', texto));
  if (link) {
    const a = el('a', 'fin-botao fin-botao-linha', link.texto);
    a.href = link.href;
    no.append(a);
  }
  return no;
}

function celulaDeNumero(texto, classe = '') {
  return el('td', `fin-num ${classe}`.trim(), texto);
}

/** O título de um movimento numa linha de tabela; a fatura de um cartão vira o link para Cartões nele. */
function tituloDoMovimento(m) {
  const th = el('th', 'fin-quem');
  th.scope = 'row';
  if (!m.href) th.append(m.titulo);
  else {
    const link = el('a', 'fin-link fin-link-toque', m.titulo);
    link.href = m.href;
    th.append(link);
  }
  return th;
}

/** Uma tabela real, com th scope: `colunas` = [{ nome, direita? }]; `linhas` = células prontas. A largura das colunas é do CSS. */
function tabela(legenda, classe, colunas, linhas) {
  const t = el('table', `fin-tabela ${classe}`);
  const cabeca = el('tr');
  for (const c of colunas) {
    const th = el('th', c.direita ? 'fin-direita' : '', c.nome);
    th.scope = 'col';
    cabeca.append(th);
  }
  const topo = el('thead');
  topo.append(cabeca);
  const corpo = el('tbody');
  corpo.append(...linhas);
  t.append(el('caption', 'fin-so-leitor', legenda), topo, corpo);
  return t;
}

/** A tabela de movimentos de uma conta: dia, o quê, valor (só o sinal) e saldo (no erro quando fica negativo, com o sinal). */
function tabelaDaConta(conta) {
  const linhas = conta.linhas.map((m) => {
    const tr = el('tr');
    const titulo = tituloDoMovimento(m);
    if (m.nota) titulo.append(' ', el('span', 'fin-nota-curta', m.nota));
    const saldo = celulaDeNumero(m.saldo, `fin-direita${m.negativo ? ' falta' : ''}`);
    tr.append(celulaDeNumero(m.dia, 'fin-dia'), titulo, celulaDeNumero(m.valor, 'fin-direita'), saldo);
    return tr;
  });
  return tabela(`Movimentos de ${conta.nome}`, 'movimentos', [
    { nome: 'Dia' }, { nome: 'O quê' }, { nome: 'Valor', direita: true }, { nome: 'Saldo', direita: true },
  ], linhas);
}

/** O número grande do saldo; apagado quando o saldo é antigo. */
function saldoGrande(conta) {
  if (conta.saldo.semSaldo) return el('span', 'fin-sem-saldo', TEXTOS.semSaldo);
  return el('span', `fin-saldo${conta.saldo.antigo ? ' antigo' : ''}`, conta.saldo.valor);
}

/** A cabeça de uma conta: o nome, o selo de passagem ou de quando é o saldo, e o saldo. */
function cabecaDaConta(conta, tag) {
  const cabeca = el('div', 'fin-conta-cabeca');
  const nome = el(tag, 'fin-conta-nome', conta.nome);
  cabeca.append(nome);
  if (conta.passagem) cabeca.append(el('span', 'fin-selo', TEXTOS.passagem));
  else if (!conta.linhas.length && !conta.saldo.semSaldo) cabeca.append(el('span', 'fin-quando', TEXTOS.nadaNosDias));
  else if (conta.saldo.quando) cabeca.append(el('span', 'fin-quando', conta.saldo.quando));
  cabeca.append(el('span', 'fin-folga'), saldoGrande(conta));
  return cabeca;
}

/** Os movimentos que não cabem no cartão (gflexdev/financas#34): quantos e o link para o Extrato. */
function maisNoExtrato(conta) {
  // No celular, dentro da linha da conta: o alvo de 44 px do toque.
  const link = el('a', 'fin-link fin-link-toque', VER_NO_EXTRATO);
  link.href = conta.noExtrato;
  const no = el('p', 'fin-aviso-conta', `${conta.mais} `);
  no.append(link);
  return no;
}

/** Tela larga: o cartão da conta, com a linha do saldo, a tabela de movimentos e, na Conta manual, o envio do extrato. */
function cartaoDaConta(conta, envio, linha = () => null) {
  const no = el('article', `fin-conta${conta.falta ? ' falta' : ''}`);
  no.dataset.alvo = `conta:${conta.ref}`;
  no.append(cabecaDaConta(conta, 'h3'));
  const saldo = linha(conta);
  if (saldo) no.append(saldo);
  if (conta.linhas.length) no.append(tabelaDaConta(conta));
  if (conta.mais) no.append(maisNoExtrato(conta));
  if (conta.aviso) no.append(el('p', 'fin-aviso-conta', conta.aviso));
  if (conta.extrato) no.append(...envio(conta));
  return no;
}

/** Celular: a linha compacta (nome, saldo e uma frase) que abre os movimentos e, na Conta manual, o envio do extrato. */
function linhaDaConta(conta, abertas, envio, linha = () => null) {
  const no = el('details', `fin-conta-linha${conta.falta ? ' falta' : ''}`);
  no.dataset.ref = conta.ref;
  no.dataset.alvo = `conta:${conta.ref}`;
  no.open = abertas.has(conta.ref);
  no.addEventListener('toggle', () => (no.open ? abertas.add(conta.ref) : abertas.delete(conta.ref)));
  const resumo = el('summary', 'fin-linha-resumo');
  resumo.dataset.foco = `resumo:${conta.ref}`;
  const nome = el('strong', 'fin-conta-nome', conta.nome);
  const sub = el('span', `fin-linha-sub${conta.falta ? ' falta' : ''}`, conta.resumoCelular);
  resumo.append(nome, saldoGrande(conta));
  // A linha do saldo à direita do valor (gflexdev/financas#47).
  const saldo = linha(conta);
  if (saldo) resumo.append(saldo);
  if (conta.linhas.length || conta.aviso || conta.extrato) {
    const seta = el('span', 'fin-linha-seta', '›');
    seta.setAttribute('aria-hidden', 'true');
    resumo.append(seta);
  }
  resumo.append(sub);
  no.append(resumo);
  if (conta.linhas.length) no.append(tabelaDaConta(conta));
  if (conta.mais) no.append(maisNoExtrato(conta));
  if (conta.aviso) no.append(el('p', 'fin-aviso-conta', conta.aviso));
  if (conta.extrato) no.append(...envio(conta));
  return no;
}

/**
 * Um item de Para você (um Aviso ou uma Divergência que não bate): o ícone do tipo, o título, a frase de apoio, o botão
 * de ir até o lugar, o valor e quando. Falta de saldo e a Divergência pintam no erro.
 */
function itemDoAviso(aviso) {
  const li = el('li', `fin-aviso${aviso.falta ? ' falta' : ''}`);
  const marca = el('span', 'fin-aviso-icone');
  marca.setAttribute('role', 'img');
  marca.setAttribute('aria-label', NOME_DO_AVISO[aviso.tipo] ?? 'Aviso');
  marca.append(icone(ICONES[aviso.tipo === 'divergencia' ? 'falta_de_saldo' : aviso.tipo] ?? ICONES.parcela, 22));
  const texto = el('div', 'fin-aviso-texto');
  const titulo = el('strong', 'fin-aviso-titulo', aviso.titulo);
  titulo.id = novoId('fin-aviso');
  texto.append(titulo);
  if (aviso.detalhe) texto.append(el('span', 'fin-aviso-detalhe', aviso.detalhe));
  if (aviso.destino) {
    const ir = el('a', 'fin-botao fin-botao-linha fin-aviso-ir', aviso.destino.texto);
    ir.href = aviso.destino.href;
    ir.dataset.foco = `para-voce:${aviso.id}`;
    // Vários "Abrir Contas" seguidos: o leitor de tela ouve também de qual Aviso é, como nas Divergências.
    ir.setAttribute('aria-describedby', titulo.id);
    texto.append(ir);
  }
  const lado = el('span', 'fin-aviso-lado');
  lado.append(el('span', 'fin-aviso-valor', aviso.valor), el('span', 'fin-aviso-quando', aviso.quando));
  li.append(marca, texto, lado);
  return li;
}

function barraDeParcelas(c) {
  const barra = el('div', 'fin-barra');
  barra.setAttribute('role', 'img');
  barra.setAttribute('aria-label', `${c.pagas} de ${c.total} parcelas pagas`);
  barra.append(...c.segmentos.map((s) => el('span', `fin-segmento ${s}`)));
  return barra;
}

function cartaoDoCompromisso(c) {
  const no = el('article', 'fin-conta');
  // O "ir até lá" da parcela de um Compromisso à mão (?compromisso=, gflexdev/financas#30).
  if (c.id) no.dataset.alvo = `compromisso:${c.id}`;
  const cabeca = el('div', 'fin-conta-cabeca');
  cabeca.append(el('h3', 'fin-conta-nome', c.nome));
  if (c.quem) cabeca.append(el('span', 'fin-quando', c.quem));
  no.append(cabeca);
  const progresso = el('div', 'fin-progresso');
  progresso.append(el('span', 'fin-progresso-texto', c.resumo), el('span', 'fin-num', c.faltam));
  no.append(progresso);
  if (c.total > 1) no.append(barraDeParcelas(c));
  if (!c.parcelas.length) {
    no.append(el('p', 'fin-aviso-conta', TEXTOS.todasPagas));
    return no;
  }
  const linhas = c.parcelas.map((p) => {
    const tr = el('tr', p.proxima ? 'proxima' : '');
    const numero = el('th', 'fin-quem', p.numero);
    numero.scope = 'row';
    const plano = el('td', p.semPlano ? 'fin-sem-plano' : '', p.plano);
    tr.append(numero, celulaDeNumero(p.vence), celulaDeNumero(p.valor, 'fin-direita'), plano);
    return tr;
  });
  no.append(tabela(`Próximas parcelas de ${c.nome}`, 'parcelas', [
    { nome: 'Parcela' }, { nome: 'Vence' }, { nome: 'Valor', direita: true }, { nome: 'Plano' },
  ], linhas));
  if (c.restantes) no.append(el('p', 'fin-aviso-conta', c.restantes));
  return no;
}

/**
 * @param {{ raiz: HTMLElement, api: object, agora: () => number }} opcoes
 */
export function createFinancasView({ raiz, api, agora }) {
  const celular = window.matchMedia(MIDIA_DO_CELULAR);
  const abertas = new Set();
  let aberta = false;
  let dados = null;
  let falha = null;
  let lendo = false;
  let timer = null;
  /** A área aberta (AREAS), pelo endereço. */
  let area = 'resumo';
  /**
   * A série dos Gastos de cada lado até o mês de hoje (gflexdev/financas#48): null (lendo), { serie } ou { erro } (com a
   * série de antes, se havia). Dá o gasto do mês e o ritmo no Resumo e a cor de cada Categoria em todas as áreas.
   */
  let series = { casa: null, gflex: null };
  const serieDo = (lado) => series[lado]?.serie ?? null;
  /** O que a última pintura mostrou: igual, a releitura só troca o "lido há" (o foco e o leitor de tela ficam onde estão). */
  let pintado = null;
  /** O envio do extrato por conta (ref): { arquivo } enquanto envia, { resultado } até o próximo envio; `anunciar` se é novo. */
  const envios = new Map();
  /** Os role="status" que a pintura criou vazios, com o que entra neles depois (o anúncio). */
  let anuncios = [];
  /** O seletor de arquivo, fora da raiz (a pintura troca a raiz inteira) e um só para todas as contas. */
  const seletor = el('input');
  seletor.type = 'file';
  seletor.accept = '.ofx';
  seletor.hidden = true;
  let pedindo = null;
  seletor.addEventListener('change', () => {
    const arquivo = seletor.files?.[0];
    seletor.value = '';
    if (arquivo && pedindo) enviar(pedindo, arquivo);
  });
  raiz.after(seletor);
  const gastos = createGastos({ api, agora, repintar: () => aberta && mostrar(true), preencher, caixa, secao, serie: serieDo });
  const contas = createContas({ api, agora, repintar: () => aberta && mostrar(true), caixa, secao });
  raiz.after(gastos.janela);
  const extrato = createExtrato({ api, celular, repintar: () => aberta && mostrar(true), preencher, caixa, corrigir: gastos.corrigir });
  raiz.after(extrato.folha);
  /** No celular, os Gastos só de leitura (gflexdev/financas#35). */
  const gastosDoCelular = createGastosDoCelular({ api, agora, repintar: () => aberta && mostrar(true), caixa, serie: serieDo });
  const lerGastos = () => (celular.matches ? gastosDoCelular.ler() : gastos.ler());
  const comp = createCompromissos({ api, caixa, secao, tabela, cartaoDoCompromisso });
  const cartoes = createCartoes({ api, caixa, secao, tabela, repintar: () => aberta && mostrar(true), serie: serieDo });
  /** As áreas que leem a sua rota só abertas. */
  const daArea = { compromissos: comp, cartoes };
  /** As Divergências (gflexdev/financas#44): lidas em qualquer área, porque a aba mostra a contagem. */
  const divs = createDivergencias({ api, caixa, secao, preencher, repintar: () => aberta && mostrar(true) });
  raiz.after(divs.janela);
  const caixaProjetado = createCaixa({ api, repintar: () => aberta && mostrar(true), secao, caixa });

  /** O estado da Chave (GET /api/financas/chave); null até a primeira leitura. */
  let chave = null;
  /** O código do link de cadastro (#/financas/chave/<código>), guardado ao abrir e tirado do endereço. */
  let codigo = '';
  let usandoChave = false;
  /** O erro da Chave: { texto, anunciar } até a próxima tentativa (anunciado uma vez, como o resultado do extrato). */
  let erroChave = null;
  /** O QR do Cadastrar no celular: { url, restaMs, em }. */
  let qr = null;
  let fim = null;
  /** O aviso de 1 minuto antes da trava: { texto, anunciar } depois que sai, até a tela travar. */
  let aviso = null;
  let fimDoAviso = null;
  let focarDepois = null;
  /** O endereço cujo item já veio para a vista: a releitura de um minuto não rola a tela de novo. */
  let alvoLevado = null;

  const destravada = () => Boolean(chave?.destravada);

  /** A janela de Finanças aberta por cima (Corrigir, Regras, Filtros, confirmações): a que tem o foco, ou a última. */
  function janelaDeCima() {
    const abertas = [...document.querySelectorAll('dialog[id^="fin-"]')].filter((d) => d.open);
    return abertas.find((d) => d.contains(document.activeElement)) ?? abertas.at(-1) ?? null;
  }

  /** Trava na tela: some com os valores e fecha as janelas de Finanças que estiverem abertas. */
  function travarNaTela() {
    // Estava aberta e o foco estava nela (ou numa janela dela): ele vai ao Destravar, não ao body.
    if (destravada() && (raiz.contains(document.activeElement) || janelaDeCima())) focarDepois = 'chave';
    clearTimeout(fim);
    clearTimeout(fimDoAviso);
    aviso = null;
    chave = chave ? { ...chave, destravada: false, restaMs: 0 } : chave;
    dados = null;
    series = { casa: null, gflex: null };
    qr = null;
    gastos.usar(null);
    extrato.limpar();
    gastosDoCelular.usar(null);
    comp.limpar();
    contas.limpar();
    cartoes.limpar();
    divs.limpar();
    caixaProjetado.limpar();
    if (gastos.janela.open) gastos.janela.close();
    if (divs.janela.open) divs.janela.close();
  }

  /** A sessão acaba em `restaMs`: a tela trava na hora, sem esperar a releitura de um minuto. */
  function vigiarFim(restaMs) {
    clearTimeout(fim);
    fim = setTimeout(() => {
      travarNaTela();
      if (aberta) mostrar(true);
    }, restaMs);
    if (aviso) return;
    const fimEm = agora() + restaMs;
    clearTimeout(fimDoAviso);
    fimDoAviso = setTimeout(() => avisarDaTrava(fimEm), Math.max(0, restaMs - AVISO_DA_TRAVA_MS));
  }

  /**
   * 1 minuto antes: o aviso em role="alert" na faixa e, com uma janela de Finanças aberta, também nela (a modal deixa
   * o resto da tela inerte, e o leitor de tela não anunciaria o da faixa).
   */
  function avisarDaTrava(fimEm) {
    aviso = { texto: avisoDaTrava(fimEm), anunciar: true };
    const janela = janelaDeCima();
    if (janela) {
      const p = avisoNo();
      const status = janela.querySelector('.fin-janela-status, .carga-confirm-status');
      if (status) status.before(p);
      else (janela.querySelector('.picker-card') ?? janela).append(p);
      aviso.anunciar = false;
    }
    if (aberta) mostrar(true);
  }

  /** O parágrafo do aviso: em role="alert" só na primeira vez, para a repintura não anunciar de novo. */
  function avisoNo() {
    const p = el('p', 'fin-aberta fin-aviso-trava', aviso.texto);
    if (aviso.anunciar) p.setAttribute('role', 'alert');
    return p;
  }

  async function ler() {
    try {
      chave = await api.get('/api/financas/chave');
      if (!chave.destravada) {
        travarNaTela();
        falha = null;
        return;
      }
      if (!chave.semChave) vigiarFim(chave.restaMs);
      dados = await api.get('/api/financas');
      falha = null;
      gastos.usar(dados?.projecao ?? null);
      gastosDoCelular.usar(dados?.projecao ?? null);
    } catch (error) {
      if (error.tipo === 'travada') travarNaTela();
      else falha = error;
    }
  }

  /** A série dos Gastos dos dois lados até o mês de hoje, nos dois tamanhos de tela. */
  async function lerSeries() {
    const p = dados?.projecao;
    if (!p) return;
    const lidas = await Promise.all(['casa', 'gflex'].map((lado) => api.get(`/api/financas/gastos/serie?lado=${lado}&mes=${mesDeHoje(p)}`)
      .then((serie) => ({ serie }), (error) => ({ ...series[lado], erro: error.message }))));
    series = { casa: lidas[0], gflex: lidas[1] };
  }

  async function carregar() {
    if (lendo) return;
    lendo = true;
    await ler();
    // Compromissos e Cartões leem a sua rota só abertos.
    if (destravada()) await Promise.all([lerGastos(), lerSeries(), area === 'resumo' ? caixaProjetado.ler() : null, daArea[area]?.ler(), divs.ler()]);
    lendo = false;
    if (aberta) mostrar();
  }

  /** Destravar ou cadastrar: o desafio do Mac, a passkey do 1Password e a conferência no Mac. */
  async function usarChave(para) {
    if (usandoChave) return;
    usandoChave = true;
    erroChave = null;
    mostrar(true);
    try {
      const opcoes = await api.post('/api/financas/chave/desafio', { para, codigo });
      const publicKey = opcoesDaPasskey(para, opcoes);
      const cred = para === 'cadastrar' ? await navigator.credentials.create({ publicKey }) : await navigator.credentials.get({ publicKey });
      await api.post(`/api/financas/chave/${para}`, { codigo, credencial: credencialDaPasskey(cred) });
      codigo = '';
      focarDepois = 'travar';
    } catch (error) {
      erroChave = { texto: erroDaChave(error), anunciar: true };
      focarDepois = 'chave';
    }
    usandoChave = false;
    await carregar();
    // Sem forçar: se o carregar já pintou, outra pintura trocaria o role="status" antes de o erro entrar nele.
    mostrar();
  }

  async function travar() {
    try {
      await api.post('/api/financas/chave/travar');
    } catch { /* o cookie vence sozinho; a tela trava de qualquer jeito */ }
    travarNaTela();
    focarDepois = 'chave';
    mostrar(true);
  }

  async function mostrarQr() {
    erroChave = null;
    try {
      const r = await api.post('/api/financas/chave/codigo');
      qr = { ...r, em: agora() };
      focarDepois = 'qr';
    } catch (error) {
      qr = null;
      erroChave = { texto: erroDaChave(error), anunciar: true };
    }
    mostrar(true);
  }

  function mostrar(forcar = false) {
    const agoraMostra = JSON.stringify([
      chave?.destravada, chave?.chaves, chave?.podeCadastrar, usandoChave, erroChave?.texto, qr?.url,
      dados?.configurado, dados?.projecao, dados?.erro, falha?.message, !destravada() ? null : celular.matches ? gastosDoCelular.retrato() : gastos.retrato(),
      area, series, daArea[area]?.retrato() ?? null, area === 'resumo' ? caixaProjetado.retrato() : null, divs.retrato(),
    ]);
    if (agoraMostra === pintado && !forcar) {
      const lido = raiz.querySelector('.fin-lido');
      if (lido && dados) lido.textContent = lidoQuando(dados.lidoEm, agora());
      levarAoAlvo();
      return;
    }
    pintado = agoraMostra;
    repintar();
    levarAoAlvo();
  }

  /**
   * O "ir até lá" (gflexdev/financas#45): o item que o endereço pede (a conta, a Conexão, o Financiamento, a Conta
   * fixa) fica marcado e, a primeira vez que aparece com aquele endereço, vem para a vista e recebe o foco (aberto, se
   * é a linha da conta no celular). Antes de os dados chegarem, espera a próxima pintura.
   */
  function levarAoAlvo() {
    const pedido = alvoDoEndereco(location.hash);
    if (!pedido) {
      alvoLevado = null;
      return;
    }
    const no = raiz.querySelector(`[data-alvo="${CSS.escape(pedido)}"]`);
    if (!no) return;
    no.classList.add('fin-alvo');
    if (alvoLevado === location.hash) return;
    alvoLevado = location.hash;
    if (no.tagName === 'DETAILS') no.open = true;
    if (!no.matches('a, button, summary, [tabindex]')) no.tabIndex = -1;
    (no.tagName === 'DETAILS' ? no.querySelector('summary') : no).focus({ preventScroll: true });
    // Sem rolagem suave: a pintura seguinte (a área que termina de ler) a interromperia no meio.
    no.scrollIntoView?.({ block: 'center' });
  }

  /** Pinta de novo e devolve o foco ao mesmo controle (o <summary> da conta, o Enviar extrato), pelo data-foco. */
  function repintar() {
    const foco = raiz.contains(document.activeElement) ? document.activeElement.closest('[data-foco]')?.dataset.foco : null;
    pintar();
    const alvo = focarDepois ?? foco;
    focarDepois = null;
    if (alvo) raiz.querySelector(`[data-foco="${CSS.escape(alvo)}"]`)?.focus({ preventScroll: true });
    const prontos = anuncios;
    anuncios = [];
    if (prontos.length) setTimeout(() => prontos.forEach(([no, filhos]) => no.append(...filhos)), ESPERA_DO_ANUNCIO_MS);
  }

  /** Põe `filhos` num role="status": já dentro, ou (estado novo) um instante depois, para o leitor de tela anunciar. */
  function preencher(no, filhos, estado) {
    if (estado?.anunciar) {
      estado.anunciar = false;
      anuncios.push([no, filhos]);
    } else no.append(...filhos);
  }

  /** O envio do extrato de uma Conta manual: o botão (e a dica ou o "Importando"), e o resultado até o próximo envio. */
  function envioDaConta(conta) {
    const estado = envios.get(conta.ref);
    const tamanho = celular.matches ? 18 : 16;
    const linha = el('div', 'fin-envio');
    const botao = el('button', 'fin-botao');
    botao.type = 'button';
    botao.dataset.foco = `envio:${conta.ref}`;
    if (estado?.arquivo) {
      // aria-disabled, não disabled: o foco fica no botão enquanto envia.
      botao.setAttribute('aria-disabled', 'true');
      const giro = icone(ICONES_DO_EXTRATO.giro, tamanho);
      giro.classList.add('fin-giro');
      botao.append(giro, TEXTOS.enviando);
      const dica = el('span', 'fin-dica');
      dica.setAttribute('role', 'status');
      preencher(dica, [importando(estado.arquivo)], estado);
      linha.append(botao, dica);
    } else {
      botao.setAttribute('aria-label', rotuloDoEnvio(conta.nome));
      botao.append(icone(ICONES_DO_EXTRATO.enviar, tamanho), TEXTOS.enviarExtrato);
      linha.append(botao);
      if (!estado?.resultado) linha.append(el('span', 'fin-dica', TEXTOS.dicaDoExtrato));
    }
    botao.addEventListener('click', () => {
      if (envios.get(conta.ref)?.arquivo) return;
      pedindo = conta;
      seletor.click();
    });
    const status = el('div', 'fin-envio-status');
    status.setAttribute('role', 'status');
    if (estado?.resultado) {
      const r = resultadoDoEnvio(estado.resultado, conta);
      const caixaDoResultado = el('div', `fin-resultado${r.erro ? ' erro' : ''}`);
      const marca = el('span', 'fin-resultado-icone');
      if (r.erro) {
        marca.setAttribute('role', 'img');
        marca.setAttribute('aria-label', 'Recusado');
        marca.append(icone(ICONES.falta_de_saldo, 20));
      } else marca.append(icone(ICONES_DO_EXTRATO.visto, 20));
      const texto = el('p');
      texto.append(el('strong', '', r.titulo));
      if (r.texto) texto.append(' ', r.texto);
      caixaDoResultado.append(marca, texto);
      preencher(status, [caixaDoResultado], estado);
    }
    // Até que dia vai o último extrato: a primeira coisa que o dono confere numa conta que não atualiza sozinha.
    return [conta.extratoAte ? el('p', 'fin-quando', conta.extratoAte) : null, linha, status].filter(Boolean);
  }

  async function enviar(conta, arquivo) {
    envios.set(conta.ref, { arquivo: arquivo.name, anunciar: true });
    if (aberta) repintar();
    let resultado;
    if (arquivo.size > LIMITE_DO_EXTRATO) resultado = { tipo: 'grande' };
    else {
      try {
        resultado = { contagens: await api.postArquivo(`/api/financas/contas-manuais/${encodeURIComponent(conta.extrato)}/extrato`, arquivo) };
      } catch (error) {
        resultado = { tipo: error.tipo, mensagem: error.message };
      }
    }
    // Importado: relê já, para a conta mostrar o saldo e a data novos junto do resultado. Se a releitura falha, a data
    // da tela é a de antes do envio: o resultado não a cita.
    if (resultado.contagens) {
      await ler();
      resultado.relido = !falha;
      await Promise.all([lerGastos(), lerSeries()]);
    }
    envios.set(conta.ref, { resultado, anunciar: true });
    if (aberta) mostrar(true);
  }

  function lado(id, titulo, origem, contas, linha) {
    const { no, h2 } = secao(titulo);
    h2.append(' ', el('span', 'fin-origem', origem));
    if (!contas.length) {
      no.append(caixa(LADO_VAZIO[id].titulo, LADO_VAZIO[id].texto));
      return no;
    }
    no.append(...contas.map((c) => (celular.matches ? linhaDaConta(c, abertas, envioDaConta, linha) : cartaoDaConta(c, envioDaConta, linha))));
    return no;
  }

  function semContaSecao(p) {
    const itens = semConta(p);
    if (!itens.length) return null;
    const { no } = secao(TEXTOS.semConta);
    for (const i of itens) {
      const linha = el('div', 'fin-sem-conta');
      const cabeca = el('div', 'fin-conta-cabeca');
      cabeca.append(el('p', 'fin-conta-nome', i.titulo), el('span', 'fin-quando', i.dia), el('span', 'fin-folga'), el('span', 'fin-num', i.valor));
      linha.append(cabeca, el('p', 'fin-caixa-texto', TEXTOS.semContaTexto));
      no.append(linha);
    }
    return no;
  }

  /** Um botão neutro de agir, com o data-foco que a repintura devolve. */
  function botao(texto, foco, acao, ocupado = false) {
    const b = el('button', 'fin-botao', texto);
    b.type = 'button';
    b.dataset.foco = foco;
    if (ocupado) b.setAttribute('aria-disabled', 'true');
    b.addEventListener('click', () => !ocupado && acao());
    return b;
  }

  /** O role="status" do erro da Chave: vazio, ou o erro com ⚠ (como a recusa do extrato). */
  function statusDaChave() {
    const status = el('div', 'fin-envio-status');
    status.setAttribute('role', 'status');
    if (erroChave) {
      const r = el('div', 'fin-resultado erro');
      const marca = el('span', 'fin-resultado-icone');
      marca.setAttribute('role', 'img');
      marca.setAttribute('aria-label', 'Erro');
      marca.append(icone(ICONES.falta_de_saldo, 20));
      r.append(marca, el('p', '', erroChave.texto));
      preencher(status, [r], erroChave);
    }
    return status;
  }

  /** Finanças travada: o porquê e o Destravar (ou o Cadastrar, ou o link para o localhost). */
  function pintarTrava() {
    if (!chave && falha) {
      return raiz.replaceChildren(caixa('Não consegui ler Finanças', `${falha.message}. O painel tenta de novo a cada minuto.`, { erro: true, status: true }));
    }
    if (!chave) {
      const lendoNo = el('div', 'fin-caixa');
      lendoNo.setAttribute('aria-busy', 'true');
      lendoNo.append(el('p', 'fin-caixa-texto', TEXTOS.lendo));
      return raiz.replaceChildren(lendoNo);
    }
    const t = telaDaTrava(chave, { codigo, hostname: location.hostname, porta: location.port, token: readToken() ?? '' });
    const no = caixa(t.titulo, t.texto);
    no.classList.add('fin-trava');
    const acoes = el('div', 'fin-envio');
    if (t.botao) acoes.append(botao(usandoChave ? TEXTOS_DA_CHAVE.abrindo : TEXTOS_DA_CHAVE[t.botao], 'chave', () => usarChave(t.botao), usandoChave));
    if (t.link) {
      const a = el('a', 'fin-botao', t.link.texto);
      a.href = t.link.href;
      a.dataset.foco = 'chave';
      acoes.append(a);
    }
    if (acoes.childElementCount) no.append(acoes);
    no.append(statusDaChave());
    return raiz.replaceChildren(no);
  }

  /** Destravada: "aberta até", o Travar agora e, no Mac, o Cadastrar no celular com o QR. No painel de teste, nada. */
  function faixaDaChave() {
    if (chave.semChave) return [];
    const faixa = el('div', 'fin-envio fin-chave');
    faixa.append(el('span', 'fin-aberta', abertaAte(chave.restaMs, agora())), botao(TEXTOS_DA_CHAVE.travar, 'travar', travar));
    if (chave.doMac) faixa.append(botao(TEXTOS_DA_CHAVE.noCelular, 'celular', mostrarQr));
    const partes = [faixa];
    if (aviso) {
      partes.push(avisoNo());
      aviso.anunciar = false;
    }
    if (qr) {
      const caixaDoQr = el('div', 'fin-caixa fin-qr');
      const titulo = el('p', 'fin-caixa-titulo', 'Cadastrar a chave no celular');
      titulo.tabIndex = -1;
      titulo.dataset.foco = 'qr';
      caixaDoQr.append(
        titulo,
        el('p', 'fin-caixa-texto', `Aponte a câmera do celular e cadastre a chave pelo 1Password de lá. O link vale até ${horaDe(qr.em + qr.restaMs)}, uma vez só.`),
        qrSvg(qr.url, TEXTOS_DA_CHAVE.qr),
      );
      partes.push(caixaDoQr);
    }
    partes.push(statusDaChave());
    return partes;
  }

  function pintar() {
    if (!destravada()) return pintarTrava();
    if (!dados) {
      if (!falha) {
        const lendoNo = el('div', 'fin-caixa');
        lendoNo.setAttribute('aria-busy', 'true');
        lendoNo.append(el('p', 'fin-caixa-texto', TEXTOS.lendo), el('span', 'fin-esqueleto'), el('span', 'fin-esqueleto'), el('span', 'fin-esqueleto'));
        return raiz.replaceChildren(lendoNo);
      }
      const erro = caixa('Não consegui ler Finanças', `${falha.message}. O painel tenta de novo a cada minuto.`, { erro: true, status: true });
      return raiz.replaceChildren(erro);
    }
    if (!dados.configurado) return raiz.replaceChildren(caixa(NAO_CONFIGURADO.titulo, NAO_CONFIGURADO.texto));
    const fora = dados.erro ? foraDoAr(dados) : null;
    const alerta = [];
    if (falha) alerta.push(caixa('Não consegui ler de novo', `${falha.message}. O que se vê é da última leitura.`, { erro: true, status: true }));
    if (fora) alerta.push(caixa(fora.titulo, fora.texto, { erro: true, status: true }));
    const p = dados.projecao;
    if (!p) return raiz.replaceChildren(...alerta);
    const cabeca = el('header', 'fin-cabeca');
    cabeca.append(el('span', 'fin-periodo', celular.matches ? `até ${dia(p.until)}` : periodo(p)), el('span', 'fin-folga'), el('span', 'fin-lido', lidoQuando(dados.lidoEm, agora())));
    const doCelular = celular.matches;
    const naArea = [];
    if (!doCelular) naArea.push(abas());
    else if (area !== 'resumo') naArea.push(...topoDaSubtela());
    const conteudo = (CONTEUDO[area]?.(p) ?? []).filter(Boolean);
    const { vazio } = AREAS.find((a) => a.id === area);
    naArea.push(...(conteudo.length || !vazio ? conteudo : [caixa(vazio.titulo, vazio.texto)]));
    if (doCelular && area === 'resumo') naArea.push(listaDasAreas(p));
    return raiz.replaceChildren(cabeca, ...faixaDaChave(), ...alerta, ...naArea);
  }

  // ---------- As áreas ----------

  /**
   * O conteúdo de cada área: (Projeção) => nós (null e [] viram o `vazio` da área, em AREAS). Área nova pluga aqui,
   * com o seu -view.js; a que não está aqui mostra o vazio.
   */
  const CONTEUDO = {
    resumo: (p) => [paraVoceSecao(p), numerosSecao(p), caixaProjetado.secao(p, celular.matches), ritmoSecao(series, { secao }), celular.matches ? null : proximosDiasSecao(p)],
    contas: (p) => {
      const lados = el('div', 'fin-lados');
      const linha = contas.linhaDoSaldo(p);
      lados.append(lado('casa', TEXTOS.casa, TEXTOS.casaOrigem, contasDaArea(p, 'casa'), linha), lado('gflex', TEXTOS.gflex, TEXTOS.gflexOrigem, contasDaArea(p, 'gflex'), linha));
      return [lados, ...contas.secoes(p), el('p', 'fin-rodape', TEXTOS.rodape)];
    },
    gastos: () => [celular.matches ? gastosDoCelular.secao() : gastos.secao()],
    extrato: (p) => extrato.secao(p),
    compromissos: (p) => [semContaSecao(p), ...comp.secoes(p)],
    cartoes: () => cartoes.secoes(celular.matches),
    divergencias: () => divs.secoes(),
  };

  /** Painel largo: as abas, links com aria-current na área aberta; o data-foco devolve o foco à aba depois da troca. */
  function abas() {
    const nav = el('nav', 'fin-abas');
    nav.setAttribute('aria-label', 'Áreas de Finanças');
    nav.append(...AREAS.map((a) => {
      const link = el('a', 'fin-aba', a.nome);
      link.href = a.rota;
      if (a.id === 'divergencias') contarNa(link, 'fin-aba-contagem', (c) => (c.alerta ? `⚠ ${c.n}` : String(c.n)));
      link.dataset.foco = `aba:${a.id}`;
      if (a.id === area) link.setAttribute('aria-current', 'page');
      return link;
    }));
    return nav;
  }

  /** Celular: a subtela de uma área, com "‹ Finanças" (volta ao Resumo) e o nome da área, que recebe o foco ao abrir. */
  function topoDaSubtela() {
    const voltar = el('a', 'fin-voltar');
    voltar.href = ENDERECO_DE_FINANCAS;
    const seta = el('span', '', '‹');
    seta.setAttribute('aria-hidden', 'true');
    voltar.append(seta, 'Finanças');
    const titulo = el('h2', 'fin-subtela-titulo', AREAS.find((a) => a.id === area).nome);
    titulo.tabIndex = -1;
    titulo.dataset.foco = 'subtela';
    return [voltar, titulo];
  }

  /** Celular: o fim do Resumo, uma linha com › por área (como a Carga). */
  function listaDasAreas(p) {
    const nav = el('nav', 'fin-areas');
    nav.setAttribute('aria-label', 'Áreas de Finanças');
    nav.append(...areasDoCelular(p, divs.lista()).map((a) => {
      const link = el('a', 'fin-area-linha');
      link.href = a.rota;
      link.dataset.foco = `area:${a.id}`;
      const seta = el('span', 'fin-linha-seta', '›');
      seta.setAttribute('aria-hidden', 'true');
      link.append(el('span', 'fin-area-nome', a.nome), a.nota ? el('span', 'fin-area-nota', a.nota) : '', seta);
      if (a.id === 'divergencias') contarNa(link, 'fin-area-alerta', (c) => (c.alerta ? '⚠' : ''), link.firstChild);
      return link;
    }));
    return nav;
  }

  /**
   * A contagem das Divergências no link da área (gflexdev/financas#44), sem o falta classificar; o ⚠ no erro quando
   * alguma não bate. O nome do link diz tudo em palavras: a marca é só reforço.
   */
  function contarNa(link, classe, marca, depoisDe = null) {
    const c = contagemDaAba(divs.lista());
    const texto = c.n ? marca(c) : '';
    if (!texto) return;
    link.setAttribute('aria-label', c.rotulo);
    const no = el('span', `${classe}${c.alerta ? ' alerta' : ''}`, texto);
    no.setAttribute('aria-hidden', 'true');
    if (depoisDe) depoisDe.after(no);
    else link.append(' ', no);
  }

  /** A troca de área pelo endereço. No celular o foco vai ao nome da subtela, e de volta ao Resumo, à linha da área. */
  function trocarArea(nova) {
    const antes = area;
    area = nova;
    // Fora do Extrato ele esquece a lista: de volta, lê de novo (uma correção nos Gastos muda a classificação).
    if (antes === 'extrato') extrato.limpar();
    // No celular o foco vai ao nome da subtela (ou, de volta, à linha da área); no largo, à aba da área nova. Sem isto,
    // o link que trocou de área some na pintura e o foco cai no <body>.
    focarDepois = celular.matches ? (nova === 'resumo' ? `area:${antes}` : 'subtela') : `aba:${nova}`;
    // Antes de pintar: o item que o endereço pede (levarAoAlvo) rola depois, por cima deste.
    if (celular.matches && nova !== 'resumo') raiz.scrollIntoView?.({ block: 'start' });
    mostrar(true);
    // Travou enquanto lia: o que chegou não fica na memória.
    const daNova = daArea[nova];
    if (daNova && destravada()) daNova.ler().then(() => (destravada() ? aberta && mostrar() : daNova.limpar()));
  }

  // ---------- O Resumo ----------

  function paraVoceSecao(p) {
    const itens = paraVoce(p, divs.lista());
    const { no } = secao(TITULO_PARA_VOCE(itens.length));
    if (!itens.length) {
      const nada = nadaParaVoce(p);
      no.append(caixa(nada.titulo, nada.texto));
      return no;
    }
    const lista = el('ul', 'fin-avisos');
    lista.append(...itens.map(itemDoAviso));
    no.append(lista);
    const mais = maisNoParaVoce(p, divs.lista());
    if (mais) {
      const link = el('a', 'fin-botao fin-botao-linha fin-para-voce-mais', mais.texto);
      link.href = mais.href;
      link.dataset.foco = 'para-voce:mais';
      no.append(link);
    }
    return no;
  }

  /**
   * Os quatro números do dia: cada um é um link para a área de onde ele vem; o caixa negativo, no erro e com o sinal, e
   * a variação desde ontem pelos saldos de cada conta (os mesmos da linha do saldo em Contas).
   */
  function numerosSecao(p) {
    const no = el('section', 'fin-numeros');
    no.setAttribute('aria-label', 'Os números do dia');
    no.append(...numerosDoDia(p, series.casa, contas.saldos(p)).map((n) => {
      const link = el('a', 'fin-numero');
      link.href = n.href;
      link.dataset.foco = `numero:${n.id}`;
      const nota = el('span', 'fin-numero-nota');
      if (n.destaque) nota.append(el('strong', '', n.destaque));
      nota.append(n.nota);
      link.append(el('span', 'fin-numero-rotulo', n.rotulo), el('span', `fin-numero-valor${n.negativo ? ' falta' : ''}`, quebraNoSimbolo(n.valor)), nota);
      return link;
    }));
    return no;
  }

  /** Painel largo: o que entra e sai nos próximos 7 dias, de todas as contas, com o total. */
  function proximosDiasSecao(p) {
    const { linhas, total } = proximos7Dias(p);
    const { no, h2 } = secao('Próximos 7 dias');
    if (total) h2.append(' ', el('span', 'fin-origem', total));
    if (!linhas.length) {
      no.append(caixa('Nada entra nem sai nos próximos 7 dias', 'Os movimentos de cada conta nos 30 dias ficam em Contas.'));
      return no;
    }
    const cartao = el('div', 'fin-conta');
    cartao.append(tabela('Próximos 7 dias', 'proximos', [{ nome: 'Dia' }, { nome: 'O quê' }, { nome: 'Conta' }, { nome: 'Valor', direita: true }], linhas.map((m) => {
      const tr = el('tr');
      tr.append(celulaDeNumero(m.dia, 'fin-dia'), tituloDoMovimento(m), el('td', 'fin-dia', m.conta), celulaDeNumero(m.valor, 'fin-direita'));
      return tr;
    })));
    no.append(cartao);
    return no;
  }

  celular.addEventListener('change', () => {
    if (!aberta || !dados) return;
    repintar();
    lerGastos().then(() => aberta && mostrar(true));
  });

  return {
    /** A cada render: na entrada lê; depois só o relógio de um minuto relê. */
    desenhar() {
      // O link de cadastro do celular: o código fica guardado e sai do endereço (e do histórico).
      const doLink = codigoDaChave(location.hash);
      if (doLink) {
        codigo = doLink;
        history.replaceState(null, '', location.pathname + location.search + ENDERECO_DE_FINANCAS);
      }
      if (aberta) {
        // O render do app chama a cada snapshot: só o link novo ou a área nova repintam (a visão só redesenha quando muda, #149).
        if (areaDoEndereco(location.hash) !== area) trocarArea(areaDoEndereco(location.hash));
        else if (doLink) mostrar(true);
        // O mesmo Extrato com outro filtro no endereço (um link de outra área, o voltar do Chrome).
        else if (area === 'extrato') extrato.seguir(location.hash);
        // Os Cartões em outro cartão (o link de uma Divergência com a área já aberta).
        else if (area === 'cartoes' && cartoes.seguir(location.hash)) mostrar(true);
        return;
      }
      aberta = true;
      area = areaDoEndereco(location.hash);
      pintado = null;
      repintar();
      carregar();
      timer = setInterval(carregar, RELER_MS);
    },
    sair() {
      if (!aberta) return;
      aberta = false;
      clearInterval(timer);
      qr = null;
      extrato.limpar();
    },
  };
}
