import { clip } from './tools.js';

const MAX_ANSWER = 500;

/**
 * Perguntas do AskUserQuestion no formato que a tela precisa.
 * kind: "choice" (opções) ou "text"/"number" (você digita).
 */
export function questionsOf(input) {
  const list = Array.isArray(input?.questions) ? input.questions : [];
  return list
    .filter((q) => q && typeof q.question === 'string')
    .map((q) => ({
      question: q.question,
      header: clip(q.header ?? '', 40),
      kind: q.kind === 'text' || q.kind === 'number' ? q.kind : 'choice',
      multiSelect: q.multiSelect === true,
      options: (Array.isArray(q.options) ? q.options : [])
        .filter((o) => o && typeof o.label === 'string')
        .map((o) => ({ label: o.label, description: clip(o.description ?? '', 160) })),
    }));
}

/** Uma resposta escrita ou escolhida: sem os espaços das pontas e no máximo MAX_ANSWER caracteres; vazia = null. */
function answerText(value) {
  if (typeof value !== 'string') return null;
  const text = value.trim().slice(0, MAX_ANSWER);
  return text || null;
}

/**
 * Converte o que você escolheu na tela em `answers` para o Claude Code.
 * Toda pergunta aceita texto livre (#75): na de escolha única, o texto vai no lugar da opção; na de várias escolhas,
 * entra no array junto com as marcadas (o Claude Code junta o array com ", "). O Claude Code aceita qualquer texto,
 * como no "Other" do terminal, então opção e texto viajam iguais: uma string que não é rótulo é texto livre.
 * Lança erro com mensagem legível se faltar resposta.
 */
export function buildAnswers(questions, picks) {
  if (!picks || typeof picks !== 'object' || Array.isArray(picks)) throw new Error('respostas ausentes');
  return Object.fromEntries(questions.map((q) => {
    const pick = picks[q.question];
    if (q.kind === 'choice' && q.multiSelect) {
      const list = Array.isArray(pick) ? pick : [pick];
      if (list.some((item) => item !== undefined && typeof item !== 'string')) throw new Error(`resposta inválida em: ${q.question}`);
      const chosen = list.map(answerText).filter(Boolean);
      if (!chosen.length) throw new Error(`falta responder: ${q.question}`);
      return [q.question, chosen];
    }
    if (Array.isArray(pick)) throw new Error(`escolha uma opção em: ${q.question}`);
    if (pick !== undefined && typeof pick !== 'string') throw new Error(`resposta inválida em: ${q.question}`);
    const text = answerText(pick);
    if (!text) throw new Error(`falta responder: ${q.question}`);
    return [q.question, text];
  }));
}
