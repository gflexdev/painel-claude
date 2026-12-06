/**
 * O que você está respondendo numa pergunta do Claude (AskUserQuestion), antes de mandar. Quadro Cel-Pergunta e #75:
 * toda pergunta de escolha tem também "Ou escreva a sua resposta".
 *
 * Estado: `{ [pergunta]: { escolhas: string[], texto: string } }`, sempre um objeto novo a cada passo.
 * - Escolha única: escrever desmarca a opção; escolher limpa o campo (uma coisa ou outra).
 * - Várias escolhas: o texto entra junto com as marcadas.
 * - Pergunta só de texto (kind text/number): só o campo.
 */

const VAZIA = Object.freeze({ escolhas: Object.freeze([]), texto: '' });

const escolhaUnica = (pergunta) => pergunta.kind === 'choice' && !pergunta.multiSelect;

/** A resposta de uma pergunta: `{ escolhas, texto }` (vazia se ainda não mexeu). */
export function respostaDe(respostas, pergunta) {
  return respostas[pergunta.question] ?? VAZIA;
}

const comResposta = (respostas, pergunta, resposta) => ({ ...respostas, [pergunta.question]: resposta });

/** Tocar numa opção: marca (escolha única troca a marcada e limpa o campo) ou, em várias escolhas, marca/desmarca. */
export function escolherOpcao(respostas, pergunta, rotulo) {
  const { escolhas, texto } = respostaDe(respostas, pergunta);
  if (!pergunta.multiSelect) return comResposta(respostas, pergunta, { escolhas: [rotulo], texto: '' });
  const marcadas = escolhas.includes(rotulo) ? escolhas.filter((e) => e !== rotulo) : [...escolhas, rotulo];
  return comResposta(respostas, pergunta, { escolhas: marcadas, texto });
}

/** Escrever no campo: na escolha única, desmarca a opção. */
export function escreverResposta(respostas, pergunta, texto) {
  const { escolhas } = respostaDe(respostas, pergunta);
  return comResposta(respostas, pergunta, { escolhas: escolhaUnica(pergunta) ? [] : escolhas, texto });
}

/** O que vai ao servidor para uma pergunta: string, array (várias escolhas) ou null se ainda não tem resposta. */
function valorDe(pergunta, { escolhas, texto }) {
  const escrito = texto.trim();
  if (pergunta.kind === 'choice' && pergunta.multiSelect) {
    const tudo = escrito ? [...escolhas, escrito] : escolhas;
    return tudo.length ? tudo : null;
  }
  return escolhas[0] ?? (escrito || null);
}

/**
 * As respostas no formato de `POST /api/permissions/:id` (`{ pergunta: opção | [opções e texto] | texto }`), só das
 * perguntas que já têm resposta. O servidor (src/questions.js#buildAnswers) confere de novo.
 */
export function paraEnviar(perguntas, respostas) {
  return Object.fromEntries(perguntas
    .map((p) => [p.question, valorDe(p, respostaDe(respostas, p))])
    .filter(([, valor]) => valor !== null));
}

/** Toda pergunta tem opção marcada ou texto escrito: o botão de responder pode ligar. */
export function todasRespondidas(perguntas, respostas) {
  return perguntas.every((p) => valorDe(p, respostaDe(respostas, p)) !== null);
}
