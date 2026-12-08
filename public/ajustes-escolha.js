// public/ajustes-escolha.js
// Bloco "Escolha da máquina" dos Ajustes (spec do PR 2, 3.7; layout "Ajustes"): a rede de cada projeto, o teste
// de rede com o estado de cada máquina e o limite de sessões. Só muda no painel aberto no próprio Mac; fora dele
// os campos ficam só para ler (o servidor recusa o POST de lá).
import { el } from './format.js';

/** O mesmo padrão do servidor (src/escolha-maquina.js). */
export const LIMITE_PADRAO = 4;
export const TEXTO_DO_ESTADO = Object.freeze({ alcanca: 'alcança', 'nao-alcanca': 'não alcança', 'nao-testada': 'não testada' });
const NOTA = 'Só muda daqui deste Mac; pelo túnel, estes ajustes ficam só para leitura.';
const SVG = 'http://www.w3.org/2000/svg';

/** As redes do Teste de rede: as dos padrões, sem repetir, na ordem. */
export const redesDosPadroes = (padroes) => [...new Set(padroes.map((p) => p.rede.trim()).filter(Boolean))];

/** Os campos da tela → corpo do POST /api/ajustes/escolha (o servidor valida de novo e descarta o inválido). */
export function corpoDosAjustes({ padroes, testes, limites }) {
  return {
    padroesDeRede: padroes.map((p) => ({ padrao: p.padrao.trim(), rede: p.rede.trim() })).filter((p) => p.padrao || p.rede),
    testesDeRede: Object.fromEntries(redesDosPadroes(padroes).map((rede) => [rede, (testes[rede] ?? '').trim()]).filter(([, valor]) => valor)),
    limiteDeSessoes: Object.fromEntries(Object.entries(limites).filter(([, valor]) => String(valor).trim()).map(([id, valor]) => [id, Number(valor)])),
  };
}

const contar = (a) => a.padroesDeRede.length + Object.keys(a.testesDeRede).length + Object.keys(a.limiteDeSessoes).length;
/** Quantas entradas o servidor tirou por inválidas (o que foi × o que ficou valendo). */
export const descartadas = (corpo, salvo) => contar(corpo) - contar(salvo);

export function textoDoUltimoTeste(testadoEm) {
  if (!testadoEm) return 'Ainda sem teste.';
  return `Último teste às ${new Date(testadoEm).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}.`;
}

/** O ✕ do layout (traço em 16×16). */
function iconeRemover() {
  const svg = document.createElementNS(SVG, 'svg');
  Object.entries({ width: 14, height: 14, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'round', 'aria-hidden': 'true' })
    .forEach(([k, v]) => svg.setAttribute(k, String(v)));
  const traco = document.createElementNS(SVG, 'path');
  traco.setAttribute('d', 'M3 3l10 10M13 3L3 13');
  svg.append(traco);
  return svg;
}

/** O bloco dentro de #escolha-ajustes. carregar() a cada vez que a janela abre. */
export function createAjustesEscolha({ api }) {
  const raiz = document.getElementById('escolha-ajustes');
  const feedback = el('p', 'act-note');
  feedback.setAttribute('role', 'status');
  /** A última leitura do servidor (máquinas, teste, canChange) e os campos como estão na tela. */
  let dados = null;
  let padroes = [];
  let testes = {};
  let limites = {};
  /** Cada leitura e cada gravação ganha um número: a resposta de uma mais velha que a última é ignorada. */
  let seq = 0;
  /** A seção do teste é trocada sozinha quando muda o nome de uma rede: o foco fica no campo que se digita. */
  let teste = null;
  /** Os campos como o servidor os deu: diferente disso é mudança ainda não salva. */
  let salvo = '';
  const atual = () => JSON.stringify(corpoDosAjustes({ padroes, testes, limites }));

  const campo = (classe, valor, rotulo, aoMudar) => {
    const input = el('input', `escolha-campo ${classe}`.trim());
    input.value = valor;
    input.setAttribute('aria-label', rotulo);
    input.readOnly = !dados.canChange;
    input.addEventListener('input', () => aoMudar(input.value));
    return input;
  };
  const secao = (titulo, texto, ...conteudo) => {
    const node = el('section', 'escolha-secao');
    node.setAttribute('aria-label', titulo);
    node.append(el('h4', 'escolha-titulo', titulo), el('p', 'escolha-texto', texto), ...conteudo);
    return node;
  };
  const trocarPadrao = (i, mudanca) => { padroes = padroes.map((p, j) => (j === i ? { ...p, ...mudanca } : p)); };

  function secaoPadroes() {
    // A janela tem 420 px: o padrão e a rede vão um embaixo do outro (lado a lado o padrão longo ficava cortado).
    const grade = el('div', 'escolha-grade escolha-padroes');
    grade.append(el('span', 'escolha-rotulo', 'Padrão e, embaixo, a rede'), el('span'));
    padroes.forEach((p, i) => {
      const remover = el('button', 'escolha-remover');
      remover.type = 'button';
      remover.append(iconeRemover());
      remover.setAttribute('aria-label', `Remover o padrão ${i + 1}`);
      remover.disabled = !dados.canChange;
      remover.addEventListener('click', () => {
        padroes = padroes.filter((_, j) => j !== i);
        pintar();
        // O foco vai ao Padrão da linha vizinha (ou ao "+ Padrão"), não ao body.
        const vizinho = raiz.querySelectorAll('.escolha-padroes input')[2 * Math.min(i, padroes.length - 1)];
        (vizinho ?? raiz.querySelector('.escolha-mais'))?.focus();
      });
      const padrao = campo('escolha-codigo', p.padrao, `Padrão ${i + 1}`, (valor) => trocarPadrao(i, { padrao: valor }));
      padrao.placeholder = 'padrão';
      const rede = campo('escolha-rede-campo', p.rede, `Rede do padrão ${i + 1}`, (valor) => {
        trocarPadrao(i, { rede: valor });
        pintarTeste();
      });
      rede.placeholder = 'rede';
      grade.append(padrao, rede, remover);
    });
    const mais = el('button', 'escolha-mais', '+ Padrão');
    mais.type = 'button';
    mais.hidden = !dados.canChange;
    mais.addEventListener('click', () => {
      padroes = [...padroes, { padrao: '', rede: '' }];
      pintar();
      const campos = raiz.querySelectorAll('.escolha-padroes input');
      campos[campos.length - 2]?.focus();
    });
    return secao('Rede de cada projeto', 'Palavras separadas por "|", comparadas com cada trecho do caminho. O primeiro que casar vale; sem nenhum, internet.', grade, mais);
  }

  // Na janela de 420 px a tabela do layout (uma coluna por máquina) não cabe: cada rede é um cartão, com o nome e o
  // host:porta numa linha e o estado de cada máquina numa grade embaixo, que cresce com o número de máquinas.
  function secaoTeste() {
    const grade = el('div', 'escolha-teste');
    redesDosPadroes(padroes).forEach((rede) => {
      const host = campo('escolha-codigo escolha-host', testes[rede] ?? '', `Host de teste da ${rede}`, (valor) => { testes = { ...testes, [rede]: valor }; });
      host.placeholder = 'host:porta';
      const estados = el('ul', 'escolha-estados');
      estados.setAttribute('aria-label', `Estado da ${rede} em cada máquina`);
      estados.append(...dados.maquinas.map((m) => {
        const estado = dados.teste.redes[rede]?.[m.id] ?? 'nao-testada';
        const node = el('span', 'escolha-estado', TEXTO_DO_ESTADO[estado] ?? TEXTO_DO_ESTADO['nao-testada']);
        node.dataset.estado = estado;
        const item = el('li', 'escolha-maquina');
        item.append(el('span', 'escolha-maquina-nome', m.nome), node);
        return item;
      }));
      const cartao = el('div', 'escolha-rede-cartao');
      cartao.append(el('span', 'escolha-rede', rede), host, estados);
      grade.append(cartao);
    });
    const texto = 'A cada 30 s, cada máquina tenta uma conexão de 2 s com o host da rede. Internet não é testada.';
    return secao('Teste de rede', texto, grade, el('span', 'escolha-quando', textoDoUltimoTeste(dados.teste.testadoEm)));
  }

  function pintarTeste() {
    const nova = secaoTeste();
    teste.replaceWith(nova);
    teste = nova;
  }

  function secaoLimite() {
    const linha = el('div', 'escolha-limites');
    dados.maquinas.forEach((m) => {
      const rotulo = el('label', 'escolha-limite', m.nome);
      const numero = el('input', 'escolha-campo escolha-numero');
      Object.assign(numero, { type: 'number', min: '1', max: '50', placeholder: String(LIMITE_PADRAO), value: String(limites[m.id] ?? ''), readOnly: !dados.canChange });
      numero.setAttribute('aria-label', `Limite de sessões do ${m.nome}`);
      numero.addEventListener('input', () => { limites = { ...limites, [m.id]: numero.value }; });
      rotulo.append(numero);
      linha.append(rotulo);
    });
    return secao('Limite de sessões', `Contam as sessões vivas na máquina, do painel e de fora dele. Máquina sem valor: ${LIMITE_PADRAO}.`, linha);
  }

  function rodape() {
    const node = el('div', 'escolha-rodape');
    const salvar = el('button', 'escolha-salvar', 'Salvar');
    salvar.type = 'button';
    salvar.hidden = !dados.canChange;
    salvar.addEventListener('click', () => gravar(salvar));
    node.append(el('span', 'escolha-texto', NOTA), salvar);
    return node;
  }

  function pintar() {
    teste = secaoTeste();
    raiz.replaceChildren(secaoPadroes(), teste, secaoLimite(), rodape(), feedback);
  }

  function aplicar(lidos) {
    dados = lidos;
    padroes = lidos.padroesDeRede.map((p) => ({ ...p }));
    testes = { ...lidos.testesDeRede };
    limites = { ...lidos.limiteDeSessoes };
    salvo = atual();
    pintar();
  }

  /** Enquanto salva, as seções ficam inertes: o que se digitasse nelas seria trocado pela resposta. */
  const travar = (sim) => [...raiz.children].filter((node) => node !== feedback).forEach((node) => { node.inert = sim; });

  async function gravar(botao) {
    const minha = ++seq;
    const corpo = corpoDosAjustes({ padroes, testes, limites });
    botao.disabled = true;
    travar(true);
    feedback.textContent = 'salvando…';
    try {
      const salvo = await api.post('/api/ajustes/escolha', corpo);
      if (minha !== seq) return;
      aplicar(salvo);
      const fora = descartadas(corpo, salvo);
      feedback.textContent = fora > 0 ? `Salvo. ${fora === 1 ? 'Uma entrada inválida ficou' : `${fora} entradas inválidas ficaram`} de fora.` : 'Salvo.';
    } catch (error) {
      if (minha !== seq) return;
      feedback.textContent = `Não salvou: ${error.message}`;
      travar(false);
      botao.disabled = false;
    }
  }

  return {
    temMudanca: () => dados !== null && atual() !== salvo,
    async carregar() {
      const minha = ++seq;
      feedback.textContent = '';
      try {
        const lidos = await api.get('/api/ajustes/escolha');
        if (minha !== seq) return;
        aplicar(lidos);
      } catch (error) {
        if (minha !== seq) return;
        raiz.replaceChildren(feedback);
        feedback.textContent = `Não consegui ler a escolha da máquina (${error.message}).`;
      }
    },
  };
}
