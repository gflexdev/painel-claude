// A visão Finanças (#/financas, quadros Web-Financas, Cel-Financas e Financas-Estados): os Avisos, as contas da Casa e da
// GFLEX nos próximos 30 dias, os Compromissos e, só no painel largo, os Gastos do mês (financas-gastos-view.js). Camada de
// DOM sobre financas.js. As ações são o Enviar extrato de cada Conta manual (Financas-Extrato, Cel-Financas-Extrato),
// que manda o OFX ao painel e relê, e o Corrigir e o Classificar dos Gastos; o resto só mostra.
// Lê GET /api/financas (e os Gastos) ao abrir e a cada minuto com a tela aberta. No celular as contas viram linhas
// compactas que abrem.
import { el } from './format.js';
import { createGastos } from './financas-gastos-view.js';
import { icone, ICONES_DO_EXTRATO, ICONES_DOS_AVISOS_DE_FINANCAS as ICONES } from './icone.js';
import { MIDIA_DO_CELULAR } from './navegacao.js';
import {
  LADO_VAZIO, LIMITE_DO_EXTRATO, NAO_CONFIGURADO, TEXTOS, contasDoLado, dia, foraDoAr, importando, linhaDoAviso, linhaDoCompromisso, lidoQuando,
  periodo, resultadoDoEnvio, rotuloDoEnvio, semAviso, semConta, tituloDosAvisos,
} from './financas.js';

const RELER_MS = 60_000;
/** O leitor de tela só anuncia o que muda num role="status" que já existe: o texto novo entra um instante depois dele. */
const ESPERA_DO_ANUNCIO_MS = 150;
const NOME_DO_AVISO = Object.freeze({ falta_de_saldo: 'Falta de saldo', parcela: 'Parcela de Compromisso', transferencia: 'Transferência' });

let contagem = 0;
const novoId = (prefixo) => `${prefixo}-${++contagem}`;

/** Uma seção com título (h2) ligado por aria-labelledby. */
function secao(titulo, ...extra) {
  const no = el('section', 'fin-secao');
  const h2 = el('h2', 'fin-titulo-secao', titulo);
  h2.id = novoId('fin-secao');
  no.setAttribute('aria-labelledby', h2.id);
  no.append(h2, ...extra);
  return { no, h2 };
}

/** Uma caixa de estado do quadro Financas-Estados: título e texto. `erro` borda no erro (não é o coral). */
function caixa(titulo, texto, { erro = false, status = false } = {}) {
  const no = el('div', `fin-caixa${erro ? ' erro' : ''}`);
  if (status) no.setAttribute('role', 'status');
  no.append(el('p', 'fin-caixa-titulo', titulo), el('p', 'fin-caixa-texto', texto));
  return no;
}

function celulaDeNumero(texto, classe = '') {
  return el('td', `fin-num ${classe}`.trim(), texto);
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
    const titulo = el('th', 'fin-quem', m.titulo);
    titulo.scope = 'row';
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

/** Tela larga: o cartão da conta, com a tabela de movimentos e, na Conta manual, o envio do extrato. */
function cartaoDaConta(conta, envio) {
  const no = el('article', `fin-conta${conta.falta ? ' falta' : ''}`);
  no.append(cabecaDaConta(conta, 'h3'));
  if (conta.linhas.length) no.append(tabelaDaConta(conta));
  if (conta.aviso) no.append(el('p', 'fin-aviso-conta', conta.aviso));
  if (conta.extrato) no.append(...envio(conta));
  return no;
}

/** Celular: a linha compacta (nome, saldo e uma frase) que abre os movimentos e, na Conta manual, o envio do extrato. */
function linhaDaConta(conta, abertas, envio) {
  const no = el('details', `fin-conta-linha${conta.falta ? ' falta' : ''}`);
  no.dataset.ref = conta.ref;
  no.open = abertas.has(conta.ref);
  no.addEventListener('toggle', () => (no.open ? abertas.add(conta.ref) : abertas.delete(conta.ref)));
  const resumo = el('summary', 'fin-linha-resumo');
  resumo.dataset.foco = `resumo:${conta.ref}`;
  const nome = el('strong', 'fin-conta-nome', conta.nome);
  const sub = el('span', `fin-linha-sub${conta.falta ? ' falta' : ''}`, conta.resumoCelular);
  resumo.append(nome, saldoGrande(conta));
  if (conta.linhas.length || conta.aviso || conta.extrato) {
    const seta = el('span', 'fin-linha-seta', '›');
    seta.setAttribute('aria-hidden', 'true');
    resumo.append(seta);
  }
  resumo.append(sub);
  no.append(resumo);
  if (conta.linhas.length) no.append(tabelaDaConta(conta));
  if (conta.aviso) no.append(el('p', 'fin-aviso-conta', conta.aviso));
  if (conta.extrato) no.append(...envio(conta));
  return no;
}

/** Um Aviso: o ícone do tipo, o título, a frase de apoio, o valor e quando chega ao celular. Falta de saldo pinta no erro. */
function itemDoAviso(aviso) {
  const li = el('li', `fin-aviso${aviso.falta ? ' falta' : ''}`);
  const marca = el('span', 'fin-aviso-icone');
  marca.setAttribute('role', 'img');
  marca.setAttribute('aria-label', NOME_DO_AVISO[aviso.tipo] ?? 'Aviso');
  marca.append(icone(ICONES[aviso.tipo] ?? ICONES.parcela, 22));
  const texto = el('div', 'fin-aviso-texto');
  texto.append(el('strong', 'fin-aviso-titulo', aviso.titulo));
  if (aviso.detalhe) texto.append(el('span', 'fin-aviso-detalhe', aviso.detalhe));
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
  const gastos = createGastos({ api, agora, repintar: () => aberta && mostrar(true), preencher, caixa, secao });
  raiz.after(gastos.janela);
  /** Os Gastos só existem no painel largo: no celular nem vão ao serviço. */
  const lerGastos = () => (celular.matches ? Promise.resolve() : gastos.ler());

  async function ler() {
    try {
      dados = await api.get('/api/financas');
      falha = null;
      gastos.usar(dados?.projecao ?? null);
    } catch (error) {
      falha = error;
    }
  }

  async function carregar() {
    if (lendo) return;
    lendo = true;
    await ler();
    await lerGastos();
    lendo = false;
    if (aberta) mostrar();
  }

  function mostrar(forcar = false) {
    const agoraMostra = JSON.stringify([dados?.configurado, dados?.projecao, dados?.erro, falha?.message, celular.matches ? null : gastos.retrato()]);
    if (agoraMostra === pintado && !forcar) {
      const lido = raiz.querySelector('.fin-lido');
      if (lido && dados) lido.textContent = lidoQuando(dados.lidoEm, agora());
      return;
    }
    pintado = agoraMostra;
    repintar();
  }

  /** Pinta de novo e devolve o foco ao mesmo controle (o <summary> da conta, o Enviar extrato), pelo data-foco. */
  function repintar() {
    const foco = raiz.contains(document.activeElement) ? document.activeElement.closest('[data-foco]')?.dataset.foco : null;
    pintar();
    if (foco) raiz.querySelector(`[data-foco="${CSS.escape(foco)}"]`)?.focus({ preventScroll: true });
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
    return [linha, status];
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
      await lerGastos();
    }
    envios.set(conta.ref, { resultado, anunciar: true });
    if (aberta) mostrar(true);
  }

  function lado(id, titulo, origem, contas) {
    const { no, h2 } = secao(titulo);
    h2.append(' ', el('span', 'fin-origem', origem));
    if (!contas.length) {
      no.append(caixa(LADO_VAZIO[id].titulo, LADO_VAZIO[id].texto));
      return no;
    }
    no.append(...contas.map((c) => (celular.matches ? linhaDaConta(c, abertas, envioDaConta) : cartaoDaConta(c, envioDaConta))));
    return no;
  }

  function avisos(p) {
    const linhas = p.avisos.map((a) => linhaDoAviso(a, p));
    const { no } = secao(tituloDosAvisos(linhas.length));
    if (!linhas.length) {
      const vazio = semAviso(p);
      no.append(caixa(vazio.titulo, vazio.texto));
      return no;
    }
    const lista = el('ul', 'fin-avisos');
    lista.append(...linhas.map(itemDoAviso));
    no.append(lista);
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

  function compromissos(p) {
    if (!Array.isArray(p.commitments)) return null;
    const { no } = secao(TEXTOS.compromissos);
    if (!p.commitments.length) {
      no.append(caixa('Nenhum Compromisso ainda', 'Os Compromissos com parcelas entram conversando com o agente de Finanças.'));
      return no;
    }
    const grade = el('div', 'fin-compromissos');
    grade.append(...p.commitments.map((c) => cartaoDoCompromisso(linhaDoCompromisso(c, p))));
    no.append(grade);
    return no;
  }

  function pintar() {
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
    const lados = el('div', 'fin-lados');
    lados.append(lado('casa', TEXTOS.casa, TEXTOS.casaOrigem, contasDoLado(p, 'casa')), lado('gflex', TEXTOS.gflex, TEXTOS.gflexOrigem, contasDoLado(p, 'gflex')));
    return raiz.replaceChildren(...[
      cabeca, ...alerta, avisos(p), lados, semContaSecao(p), compromissos(p), celular.matches ? null : gastos.secao(), el('p', 'fin-rodape', TEXTOS.rodape),
    ].filter(Boolean));
  }

  celular.addEventListener('change', () => {
    if (!aberta || !dados) return;
    repintar();
    if (!celular.matches) lerGastos().then(() => aberta && mostrar(true));
  });

  return {
    /** A cada render: na entrada lê; depois só o relógio de um minuto relê. */
    desenhar() {
      if (aberta) return;
      aberta = true;
      pintado = null;
      repintar();
      carregar();
      timer = setInterval(carregar, RELER_MS);
    },
    sair() {
      if (!aberta) return;
      aberta = false;
      clearInterval(timer);
    },
  };
}
