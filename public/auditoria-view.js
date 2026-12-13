// A visão Auditoria (#138, #/auditoria): a situação agora, os diagnósticos recentes e as issues da Auditoria. Camada
// de DOM sobre auditoria.js, com as peças da página do Projeto (projetos.css), a Tela vizinha mais parecida. Lê
// GET /api/auditoria ao abrir, quando a conta de alarmes abertos do snapshot muda e a cada minuto com a tela aberta.
import { el } from './format.js';
import {
  VAZIOS, avisoDasIssues, diagnosticosRecentes, linhaDaIssue, linhaDoAlarme, resumoDaAuditoria, textoDoAgente, textoDoCheckup,
} from './auditoria.js';

const RELER_MS = 60_000;

/** Uma parte da tela: o vidro com o título e o resumo à direita. */
function parte(id, titulo, resumo) {
  const no = el('section', 'projeto-vidro');
  const cabeca = el('div', 'projeto-secao-cabeca');
  const h2 = el('h2', 'projeto-rotulo', titulo);
  h2.id = `auditoria-${id}`;
  no.setAttribute('aria-labelledby', h2.id);
  cabeca.append(h2);
  if (resumo) cabeca.append(resumo);
  no.append(cabeca);
  return no;
}

/**
 * A linha de um alarme (aberto ou fechado) ou de um achado do Checkup: o nome em destaque, o alvo e quando, o detalhe
 * inteiro e, no achado, a sugestão.
 */
function itemDoAlarme(linha, aberto) {
  const item = el('div', `projeto-item auditoria-item${aberto ? ' aberto' : ''}`);
  const texto = el('div', 'projeto-item-texto');
  // Um span só: a linha toda corre como texto (o .projeto-meta é flex e poria folga antes de cada pedaço).
  const meta = el('div', 'projeto-meta');
  const onde = el('span');
  onde.append(el('b', '', linha.alvo), ` · ${linha.quando}`, linha.durou ? ` · ${linha.durou}` : '');
  meta.append(onde);
  texto.append(el('div', 'projeto-item-titulo', linha.nome), meta, el('p', 'auditoria-detalhe', linha.detalhe));
  if (linha.sugestao) texto.append(el('p', 'projeto-nota', linha.sugestao));
  item.append(texto);
  if (aberto) item.append(el('span', 'projeto-chip erro', '⚠ aberto'));
  return item;
}

function itemDaIssue(linha) {
  const item = el('div', 'projeto-item auditoria-item');
  const texto = el('div', 'projeto-item-texto');
  const titulo = el('a', 'projeto-item-titulo', linha.titulo);
  titulo.href = linha.url;
  titulo.target = '_blank';
  titulo.rel = 'noopener';
  texto.append(titulo, el('div', 'projeto-meta', `${linha.numero} · ${linha.quando} · ${linha.ocorrencias}`));
  item.append(texto);
  return item;
}

const vazio = (texto) => el('p', 'projeto-nota auditoria-vazio', texto);

/**
 * @param {{ raiz: HTMLElement, api: object, agora: () => number, versao: () => unknown }} opcoes
 *   versao: a conta de alarmes abertos do snapshot; quando muda, a tela lê de novo.
 */
export function createAuditoriaView({ raiz, api, agora, versao }) {
  let aberta = false;
  let dados = null;
  let falha = null;
  let lendo = false;
  let ultimo = 0;
  let lidaCom;

  async function carregar() {
    lendo = true;
    ultimo = Date.now();
    lidaCom = versao();
    try {
      dados = await api.get('/api/auditoria');
      falha = null;
    } catch (error) {
      falha = error;
    }
    lendo = false;
    if (aberta) pintar();
  }

  function situacao() {
    const { abertos, checkup } = dados;
    const secao = parte('situacao', 'Situação agora');
    const caixa = el('div', 'projeto-lado auditoria-checkup');
    caixa.append(el('h3', 'auditoria-subtitulo', 'Último Checkup'));
    const c = textoDoCheckup(checkup, agora());
    if (c.vazio) caixa.append(el('p', 'auditoria-checkup-texto', c.texto), el('p', 'projeto-nota', c.dica));
    else {
      caixa.append(el('div', 'projeto-meta', [c.quando, c.gatilho].filter(Boolean).join(' · ')), el('p', 'auditoria-detalhe', c.resumo));
    }
    const titulo = el('h3', 'auditoria-subtitulo', 'Alarmes abertos');
    secao.append(caixa, titulo);
    if (!abertos.length) secao.append(vazio(VAZIOS.alarmes));
    else secao.append(...abertos.map((a) => itemDoAlarme(linhaDoAlarme(a, agora()), true)));
    return secao;
  }

  function diagnosticos() {
    const secao = parte('diagnosticos', 'Diagnósticos recentes', el('span', 'projeto-resumo', 'últimas 24 h'));
    const linhas = diagnosticosRecentes(dados, agora());
    if (!linhas.length) secao.append(vazio(VAZIOS.diagnosticos));
    else secao.append(...linhas.map((linha) => itemDoAlarme(linha, false)));
    return secao;
  }

  function issues() {
    // O endereço vem do Mac (src/auditoria.js): avaliar e fechar fica no GitHub.
    let github = null;
    if (dados.issues?.github) {
      github = el('a', 'auditoria-github', 'Abrir no GitHub');
      github.href = dados.issues.github;
      github.target = '_blank';
      github.rel = 'noopener';
    }
    const secao = parte('issues', 'Issues da Auditoria', github);
    // A última rodada da Auditoria e a próxima (sem o motor no Mac, a Auditoria não roda e a caixa não aparece).
    const agente = textoDoAgente(dados.agente, agora());
    if (agente) {
      const caixa = el('div', 'projeto-lado auditoria-checkup');
      caixa.append(el('h3', 'auditoria-subtitulo', 'Última Auditoria'));
      if (agente.quando) caixa.append(el('div', 'projeto-meta', agente.quando));
      caixa.append(el('p', 'auditoria-detalhe', agente.texto), el('p', 'projeto-nota', agente.proxima));
      secao.append(caixa);
    }
    const aviso = avisoDasIssues(dados.issues);
    if (aviso) secao.append(el('p', 'projeto-alerta', aviso));
    const lista = dados.issues?.lista ?? [];
    if (lista.length) secao.append(...lista.map((i) => itemDaIssue(linhaDaIssue(i, agora()))));
    else if (!aviso) secao.append(vazio(VAZIOS.issues));
    return secao;
  }

  function pintar() {
    if (!dados) {
      if (!falha) return raiz.replaceChildren(vazio('Lendo a Auditoria…'));
      // A falha de rede já diz o que conferir (api.js); o caminho de volta é o "Tentar de novo" logo abaixo.
      const alerta = el('p', 'projeto-alerta', `Não consegui ler a Auditoria: ${falha.message}.`);
      const tentar = el('button', 'projeto-botao', 'Tentar de novo');
      tentar.type = 'button';
      tentar.addEventListener('click', async () => {
        tentar.disabled = true;
        await carregar();
        // A tela foi trocada e o botão com ela: o foco vai ao novo "Tentar de novo" ou ao título da primeira parte.
        const alvo = falha ? raiz.querySelector('.projeto-botao') : raiz.querySelector('h2');
        if (alvo?.tagName === 'H2') alvo.tabIndex = -1;
        alvo?.focus();
      });
      return raiz.replaceChildren(alerta, tentar);
    }
    const cabeca = el('header', 'projetos-cabeca');
    cabeca.append(el('p', 'projetos-resumo', resumoDaAuditoria(dados)));
    const principal = el('div', 'projeto-principal');
    principal.append(situacao(), diagnosticos());
    const lado = el('div', 'projeto-aside');
    lado.append(issues());
    const corpo = el('div', 'projeto-corpo');
    corpo.append(principal, lado);
    // Uma falha ao reler com a tela já pintada: os dados de antes ficam, com o aviso no alto.
    const alerta = falha ? [el('p', 'projeto-alerta', `Não consegui ler de novo: ${falha.message}. O que se vê é da última leitura.`)] : [];
    return raiz.replaceChildren(cabeca, ...alerta, corpo);
  }

  return {
    /** A cada render: na entrada lê; depois relê quando a conta de alarmes muda ou passou um minuto. */
    desenhar() {
      if (!aberta) {
        aberta = true;
        pintar();
      }
      if (!lendo && (!ultimo || versao() !== lidaCom || Date.now() - ultimo > RELER_MS)) carregar();
    },
    sair() {
      aberta = false;
      // Voltar à tela lê de novo.
      ultimo = 0;
    },
  };
}
