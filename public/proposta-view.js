// public/proposta-view.js
// A proposta da Análise da ficha na subpágina da Ficha do projeto (#248; quadros Web-Cad-Analise e Cel-Cad-Analise): a
// faixa lilás com os respondidos, "O que a Análise notou", cada Bloco com Hoje e Proposto lado a lado (um embaixo do
// outro no celular) e Aceitar, Editar e aceitar e Descartar, e o teto no pé. Cada Bloco responde sozinho; o texto da
// edição fica aqui, então o redesenho da página não o perde. Camada de DOM sobre analise-ficha.js.
import { peDaProposta, progressoDaProposta, quandoNaHora, textoDeHoje, tituloDaProposta } from './analise-ficha.js';
import { el } from './format.js';

const seletor = (chave) => `[data-proposta="${chave}"]`;
const textoDoErro = (error) => (error.status >= 400 && error.status < 500 ? `${error.message}.` : `${error.message}. Tente de novo.`);

function botao(texto, classe, aoClicar) {
  const no = el('button', `projeto-botao ${classe}`.trim(), texto);
  no.type = 'button';
  no.addEventListener('click', aoClicar);
  return no;
}

function versao(titulo, conteudo, proposto = false) {
  const no = el('div', `proposta-versao${proposto ? ' proposto' : ''}`);
  no.append(el('h4', '', titulo), conteudo);
  return no;
}

/**
 * @param {{ api: object, aoMudar: (dados?: { ficha: object, analise: object }) => void }} opcoes aoMudar pede à página
 *   que pinte de novo, com a Ficha e a Análise novas quando um Bloco teve resposta.
 */
export function createPropostaView({ api, aoMudar }) {
  /** chave → o texto do Editar e aceitar aberto. */
  const edicoes = new Map();
  const erros = new Map();
  const enviando = new Set();
  let foco = null;

  async function responder(rota, proposta, chave, corpo) {
    if (enviando.has(chave)) return;
    enviando.add(chave);
    erros.delete(chave);
    try {
      const dados = await api.post(rota, { entrega: proposta.id, chave, ...corpo });
      edicoes.delete(chave);
      foco = `${seletor(chave)}`;
      aoMudar(dados);
    } catch (error) {
      erros.set(chave, textoDoErro(error));
      aoMudar();
    } finally {
      enviando.delete(chave);
    }
  }

  function bloco({ fixo, hoje, proposto, resposta, rota, proposta, pode }) {
    const no = el('section', 'bloco');
    no.dataset.proposta = fixo.chave;
    no.tabIndex = -1;
    const cabeca = el('div', 'bloco-cabeca');
    cabeca.append(el('h3', 'bloco-titulo', fixo.titulo));
    no.append(cabeca);
    if (!proposto.texto || resposta) {
      no.classList.add('respondido');
      if (!proposto.texto) {
        cabeca.append(el('span', 'proposta-resposta', 'sem proposta'));
        no.append(el('p', 'bloco-nada', `A Análise não achou o que propor para este Bloco: ele fica como está${hoje.estado === 'vazio' ? ', ainda não escrito' : ''}.`));
      } else {
        const aceito = resposta.resposta !== 'descartado';
        cabeca.append(el('span', `proposta-resposta${aceito ? ' aceito' : ''}`, aceito ? '✓ Aceito' : 'Descartado: fica o de hoje'));
        no.append(el('p', 'bloco-texto', textoDeHoje(hoje)));
      }
      return no;
    }
    const editando = edicoes.has(fixo.chave);
    if (editando) no.classList.add('editando');
    let conteudoProposto = el('p', 'bloco-texto', proposto.texto);
    if (editando) {
      conteudoProposto = el('textarea', 'bloco-entrada');
      conteudoProposto.value = edicoes.get(fixo.chave);
      conteudoProposto.setAttribute('aria-label', `Texto proposto para ${fixo.titulo}`);
      conteudoProposto.addEventListener('input', (e) => edicoes.set(fixo.chave, e.target.value));
    }
    const lados = el('div', 'proposta-lados');
    lados.append(versao('Hoje', el('p', 'bloco-texto', textoDeHoje(hoje))), versao(editando ? 'Proposto, editando' : 'Proposto', conteudoProposto, true));
    no.append(lados);
    if (erros.has(fixo.chave)) {
      const alerta = el('p', 'projeto-form-alerta');
      alerta.setAttribute('role', 'alert');
      alerta.append(el('b', '', 'Não salvou:'), ` ${erros.get(fixo.chave)}`);
      no.append(alerta);
    }
    if (!pode) return no;
    const acoes = el('div', 'bloco-acoes');
    const ocupado = enviando.has(fixo.chave);
    const responderCom = (corpo) => () => responder(rota, proposta, fixo.chave, corpo);
    if (editando) {
      acoes.append(
        botao('Aceitar com a edição', 'cheio', () => responder(rota, proposta, fixo.chave, { resposta: 'aceitar', texto: edicoes.get(fixo.chave) })),
        botao('Cancelar', '', () => {
          edicoes.delete(fixo.chave);
          erros.delete(fixo.chave);
          foco = `${seletor(fixo.chave)} .projeto-botao`;
          aoMudar();
        }),
      );
    } else {
      acoes.append(
        botao('Aceitar', 'cheio', responderCom({ resposta: 'aceitar' })),
        botao('Editar e aceitar', '', () => {
          edicoes.set(fixo.chave, proposto.texto);
          erros.delete(fixo.chave);
          foco = `${seletor(fixo.chave)} textarea`;
          aoMudar();
        }),
        botao('Descartar', '', responderCom({ resposta: 'descartar' })),
      );
    }
    if (ocupado) acoes.querySelectorAll('button').forEach((b) => b.setAttribute('aria-busy', 'true'));
    no.append(acoes);
    return no;
  }

  return {
    /**
     * Os nós da proposta, para a coluna da subpágina.
     * @param {{ proposta: object, ficha: object, rota: string, pode: boolean, agora: number }} dados rota: POST
     *   …/ficha/proposta; ficha: a de hoje (fichaParaVer), com o título e o "Hoje" de cada Bloco
     */
    nos({ proposta, ficha, rota, pode, agora }) {
      const faixa = el('section', 'proposta-faixa');
      const texto = el('div', 'proposta-faixa-texto');
      const titulo = el('h2', '', tituloDaProposta(proposta));
      titulo.prepend(el('span', 'proposta-modo', 'Análise'));
      const quando = quandoNaHora(proposta.criadaEm, agora);
      texto.append(titulo, el('p', '', `${quando.charAt(0).toUpperCase()}${quando.slice(1)}. Aceite, edite ou descarte cada um; só o que você aceitar entra na Ficha. Quando todos tiverem resposta, a proposta sai da sua vez.`));
      const { numero, resto, largura } = progressoDaProposta(proposta);
      const progresso = el('div', 'proposta-progresso');
      const contagem = el('span', 'teto-texto');
      contagem.append(el('b', '', numero), resto);
      const barra = el('span', 'teto-barra');
      barra.setAttribute('aria-hidden', 'true');
      const cheio = el('i');
      cheio.style.width = largura;
      barra.append(cheio);
      progresso.append(contagem, barra);
      faixa.append(texto, progresso);

      const nos = [faixa];
      if (proposta.notou.length) {
        const achados = el('section', 'proposta-achados');
        const lista = el('ul');
        lista.append(...proposta.notou.map((linha) => el('li', '', linha)));
        achados.append(el('h3', '', 'O que a Análise notou'), lista, el('p', 'projeto-nota', 'A Análise não mexe no repositório: se valer, proponha ao time.'));
        nos.push(achados);
      }
      const blocos = el('div', 'blocos');
      blocos.append(...proposta.blocos.map((proposto) => {
        const hoje = ficha.blocos.find((b) => b.chave === proposto.chave);
        return bloco({ fixo: hoje, hoje, proposto, resposta: proposta.respostas[proposto.chave], rota, proposta, pode });
      }));
      nos.push(blocos, el('p', 'projeto-nota', peDaProposta(ficha)));
      return nos;
    },
    /** O Bloco da proposta com o foco, antes de a página redesenhar (o `ativo` do focar); null fora da proposta. */
    ativo: () => document.activeElement?.closest?.('[data-proposta]')?.dataset.proposta ?? null,
    /**
     * Depois de a página pôr a proposta no lugar: o foco que responder, editar ou cancelar pediram; sem pedido, de volta
     * ao Bloco `ativo`, para o redesenho que vem depois de cada resposta não tirar o foco de onde ele estava.
     */
    focar(raiz, ativo = null) {
      if (foco) raiz.querySelector(foco)?.focus();
      else if (ativo) raiz.querySelector(seletor(ativo))?.focus();
      foco = null;
    },
    /** Há uma edição aberta: a página não redesenha sozinha. */
    aberta: () => edicoes.size > 0,
    limpar() {
      edicoes.clear();
      erros.clear();
      foco = null;
    },
  };
}
