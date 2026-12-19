// public/ajustes-escolha.js
// Bloco "Escolha da máquina" dos Ajustes (spec do PR 2, 3.7; layout "Ajustes"): as redes, com o Teste de rede e o
// estado de cada máquina, e o limite de sessões. A rede de cada projeto é a do Cliente dele (#235), escolhida entre
// estas redes na Ficha do cliente. Só muda no painel aberto no próprio Mac; fora dele
// os campos ficam só para ler (o servidor recusa o POST de lá).
import { el } from './format.js';
import { FECHAR, icone } from './icone.js';

/** O mesmo padrão do servidor (src/escolha-maquina.js). */
export const LIMITE_PADRAO = 4;
export const TEXTO_DO_ESTADO = Object.freeze({ alcanca: 'alcança', 'nao-alcanca': 'não alcança', 'nao-testada': 'não testada' });
const NOTA = 'Só muda daqui deste Mac; pelo túnel, estes ajustes ficam só para leitura.';

/** testesDeRede ({ rede: 'host:porta' }) → as linhas da tela, na ordem gravada. */
export const linhasDasRedes = (testesDeRede) => Object.entries(testesDeRede).map(([nome, host]) => ({ nome, host }));

/**
 * Os campos da tela → corpo do POST /api/ajustes/escolha. A linha toda vazia sai; a meio preenchida vai, e o servidor
 * a descarta e avisa (descartadas).
 */
export function corpoDosAjustes({ redes, limites }) {
  return {
    testesDeRede: Object.fromEntries(redes.map((r) => [r.nome.trim(), r.host.trim()]).filter(([nome, host]) => nome || host)),
    limiteDeSessoes: Object.fromEntries(Object.entries(limites).filter(([, valor]) => String(valor).trim()).map(([id, valor]) => [id, Number(valor)])),
  };
}

const contar = (a) => Object.keys(a.testesDeRede).length + Object.keys(a.limiteDeSessoes).length;
/** Quantas entradas o servidor tirou por inválidas (o que foi × o que ficou valendo). */
export const descartadas = (corpo, salvo) => contar(corpo) - contar(salvo);

export function textoDoUltimoTeste(testadoEm) {
  if (!testadoEm) return 'Ainda sem teste.';
  return `Último teste às ${new Date(testadoEm).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}.`;
}

/** O bloco dentro de #escolha-ajustes. carregar() a cada vez que a janela abre. */
export function createAjustesEscolha({ api }) {
  const raiz = document.getElementById('escolha-ajustes');
  const feedback = el('p', 'act-note');
  feedback.setAttribute('role', 'status');
  /** A última leitura do servidor (máquinas, teste, canChange) e os campos como estão na tela. */
  let dados = null;
  /** As redes como estão na tela: [{ nome, host }]. */
  let redes = [];
  let limites = {};
  /** Cada leitura e cada gravação ganha um número: a resposta de uma mais velha que a última é ignorada. */
  let seq = 0;
  /** Os campos como o servidor os deu: diferente disso é mudança ainda não salva. */
  let salvo = '';
  const atual = () => JSON.stringify(corpoDosAjustes({ redes, limites }));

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
  const trocarRede = (i, mudanca) => { redes = redes.map((r, j) => (j === i ? { ...r, ...mudanca } : r)); };

  // Na janela de 420 px a tabela do layout (uma coluna por máquina) não cabe: cada rede é um cartão, com o nome e o ✕
  // numa linha, o host:porta embaixo e o estado de cada máquina numa grade, que cresce com o número de máquinas.
  function secaoRedes() {
    const grade = el('div', 'escolha-teste');
    redes.forEach((r, i) => {
      // O estado é o da rede gravada com este nome; renomear só vale depois de salvar.
      const nome = campo('escolha-codigo escolha-rede', r.nome, `Nome da rede ${i + 1}`, (valor) => trocarRede(i, { nome: valor }));
      nome.placeholder = 'nome da rede';
      const host = campo('escolha-codigo escolha-host', r.host, `Host de teste da rede ${i + 1}`, (valor) => trocarRede(i, { host: valor }));
      host.placeholder = 'host:porta';
      const remover = el('button', 'escolha-remover');
      remover.type = 'button';
      remover.append(icone(FECHAR, 14));
      remover.setAttribute('aria-label', `Remover a rede ${r.nome.trim() || i + 1}`);
      remover.disabled = !dados.canChange;
      remover.addEventListener('click', () => {
        redes = redes.filter((_, j) => j !== i);
        pintar();
        // O foco vai ao nome da rede vizinha (ou ao "+ Rede"), não ao body.
        const vizinho = raiz.querySelectorAll('.escolha-rede')[Math.min(i, redes.length - 1)];
        (vizinho ?? raiz.querySelector('.escolha-mais'))?.focus();
      });
      const estados = el('ul', 'escolha-estados');
      estados.setAttribute('aria-label', `Estado da ${r.nome.trim() || `rede ${i + 1}`} em cada máquina`);
      estados.append(...dados.maquinas.map((m) => {
        const estado = dados.teste.redes[r.nome.trim()]?.[m.id] ?? 'nao-testada';
        const node = el('span', 'escolha-estado', TEXTO_DO_ESTADO[estado] ?? TEXTO_DO_ESTADO['nao-testada']);
        node.dataset.estado = estado;
        const item = el('li', 'escolha-maquina');
        item.append(el('span', 'escolha-maquina-nome', m.nome), node);
        return item;
      }));
      const cartao = el('div', 'escolha-rede-cartao');
      cartao.append(nome, remover, host, estados);
      grade.append(cartao);
    });
    const mais = el('button', 'escolha-mais', '+ Rede');
    mais.type = 'button';
    mais.hidden = !dados.canChange;
    mais.addEventListener('click', () => {
      redes = [...redes, { nome: '', host: '' }];
      pintar();
      [...raiz.querySelectorAll('.escolha-rede')].at(-1)?.focus();
    });
    const texto = 'As redes que um Cliente pode escolher na Ficha dele (Rede e acesso). A cada 30 s, cada máquina tenta uma conexão de 2 s com o host da rede. Internet não é testada. Renomear ou tirar uma rede não muda a Ficha dos Clientes que a usam: escolha a nova lá.';
    return secao('Redes e Teste de rede', texto, grade, mais, el('span', 'escolha-quando', textoDoUltimoTeste(dados.teste.testadoEm)));
  }

  function secaoLimite() {
    const linha = el('div', 'escolha-limites');
    dados.maquinas.forEach((m) => {
      const rotulo = el('label', 'escolha-limite', m.nome);
      const numero = el('input', 'escolha-campo escolha-numero');
      Object.assign(numero, { type: 'number', min: '1', max: '50', placeholder: String(LIMITE_PADRAO), value: String(limites[m.id] ?? ''), readOnly: !dados.canChange });
      numero.setAttribute('aria-label', `Sessões do ${m.nome} que contam como cheia`);
      numero.addEventListener('input', () => { limites = { ...limites, [m.id]: numero.value }; });
      rotulo.append(numero);
      linha.append(rotulo);
    });
    return secao('Sessões por máquina', `Quantas sessões vivas, do painel e de fora dele, contam como máquina cheia na hora de sugerir a menos ocupada. Passar disso não impede abrir. Máquina sem valor: ${LIMITE_PADRAO}.`, linha);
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
    raiz.replaceChildren(secaoRedes(), secaoLimite(), rodape(), feedback);
  }

  function aplicar(lidos) {
    dados = lidos;
    redes = linhasDasRedes(lidos.testesDeRede);
    limites = { ...lidos.limiteDeSessoes };
    salvo = atual();
    pintar();
  }

  /** Enquanto salva, as seções ficam inertes: o que se digitasse nelas seria trocado pela resposta. */
  const travar = (sim) => [...raiz.children].filter((node) => node !== feedback).forEach((node) => { node.inert = sim; });

  async function gravar(botao) {
    const minha = ++seq;
    const corpo = corpoDosAjustes({ redes, limites });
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
