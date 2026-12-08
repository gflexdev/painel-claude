import { randomUUID } from 'node:crypto';
import { describeTool } from './tools.js';
import { buildAnswers, questionsOf } from './questions.js';

const MAX_PREVIEW = 600;
const MAX_PLAN = 2500;
/** O comando vai inteiro: só um gigante (um heredoc) perde o meio, nunca o fim, que roda junto quando você aprova. */
const MAX_COMMAND = 20_000;
const MAX_MOTIVO = 300;
const DENY_MESSAGE = 'Negado pelo painel de bancada.';

const truncate = (text, max) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);
/** Corta no meio e diz quanto saiu: o começo e o fim continuam à vista. */
export function cutMiddle(text, max) {
  if (text.length <= max) return text;
  const half = Math.floor(max / 2);
  return `${text.slice(0, half)}\n… (${text.length - 2 * half} caracteres no meio) …\n${text.slice(-half)}`;
}

/** O que a tela mostra para você decidir: o comando inteiro, o plano, o arquivo ou o JSON da chamada. */
export function previewInput(toolName, input) {
  const args = input && typeof input === 'object' ? input : {};
  if (toolName === 'Bash') return cutMiddle(String(args.command ?? '').trim(), MAX_COMMAND);
  if (toolName === 'ExitPlanMode') return truncate(String(args.plan ?? '').trim(), MAX_PLAN);
  if (toolName === 'AskUserQuestion') return '';
  if (typeof args.file_path === 'string') return args.file_path;
  if (typeof args.url === 'string') return args.url;
  try {
    return truncate(JSON.stringify(args), MAX_PREVIEW);
  } catch {
    return '';
  }
}

/** Tipo de cartão na tela: pergunta com opções, plano para aprovar ou permissão comum. */
function kindOf(toolName) {
  if (toolName === 'AskUserQuestion') return 'question';
  if (toolName === 'ExitPlanMode') return 'plan';
  return 'permission';
}

/** Saída que o hook PermissionRequest devolve ao Claude Code. */
export function hookOutput(decision) {
  const body = decision.behavior === 'allow'
    ? { behavior: 'allow', ...(decision.updatedInput && { updatedInput: decision.updatedInput }) }
    : { behavior: 'deny', message: DENY_MESSAGE };
  return { hookSpecificOutput: { hookEventName: 'PermissionRequest', decision: body } };
}

/** O que vai para a tela (sem o tool_input original, que fica só no servidor). */
const publicView = ({ id, kind, tool, toolName, preview, questions, createdAt, agentType, motivo }) => (
  { id, kind, tool, toolName, preview, questions, createdAt, agentType, motivo }
);

/**
 * Pedidos de permissão (e perguntas) segurados à espera de um toque na tela.
 * O Claude Code mostra o diálogo no Mac ao mesmo tempo: quem responder primeiro vale.
 */
export function createPermissions({ timeoutMs, onChange }) {
  const pending = new Map();

  const settle = (id, decision) => {
    const entry = pending.get(id);
    if (!entry) return false;
    pending.delete(id);
    clearTimeout(entry.timer);
    entry.resolve(decision);
    onChange();
    return true;
  };

  return {
    /**
     * Resolve com { behavior, updatedInput? } ou null (tempo esgotado, respondido no Mac, sinal abortado ou sessão
     * encerrada). `timeoutMs: null` = sem tempo-limite (sessões do motor: não há diálogo do Mac como plano B).
     */
    wait(event, signal, { timeoutMs: limite = timeoutMs } = {}) {
      if (signal?.aborted) return Promise.resolve(null);
      const id = randomUUID();
      const toolName = event.tool_name ?? '';
      const kind = kindOf(toolName);
      return new Promise((resolve) => {
        const timer = limite === null ? null : setTimeout(() => settle(id, null), limite);
        pending.set(id, {
          id,
          kind,
          sessionId: event.session_id,
          tool: describeTool(toolName, event.tool_input),
          toolName,
          toolInput: event.tool_input ?? {},
          preview: previewInput(toolName, event.tool_input),
          questions: kind === 'question' ? questionsOf(event.tool_input) : undefined,
          createdAt: Date.now(),
          // Pedido feito de dentro de um subagente: a tela diz qual.
          agentType: event.agent_id ? String(event.agent_type || 'subagente') : null,
          // Por que a sessão do motor pediu (a trava de leitura, src/trava-motor.js); null nos hooks de fora.
          motivo: typeof event.painel_motivo === 'string' ? truncate(event.painel_motivo, MAX_MOTIVO) : null,
          timer,
          resolve,
        });
        signal?.addEventListener('abort', () => settle(id, null), { once: true });
        onChange();
      });
    },
    /**
     * behavior 'allow' | 'deny'. Para pergunta, 'allow' exige `picks` ({ pergunta: opção ou texto | [opções e texto] }).
     * Devolve false se o pedido já não existe; lança erro se a resposta for inválida.
     */
    decide(id, behavior, picks) {
      if (behavior !== 'allow' && behavior !== 'deny') throw new Error('decisão inválida');
      const entry = pending.get(id);
      if (!entry) return false;
      if (behavior === 'deny' || entry.kind !== 'question') return settle(id, { behavior });
      const answers = buildAnswers(entry.questions, picks);
      return settle(id, { behavior, updatedInput: { ...entry.toolInput, answers } });
    },
    forSession(sessionId) {
      return [...pending.values()].filter((p) => p.sessionId === sessionId).map(publicView);
    },
    /** A sessão foi encerrada: os pedidos dela saem sem decisão (o motor responde "negado" ao Claude). */
    cancelSession(sessionId) {
      const ids = [...pending.values()].filter((p) => p.sessionId === sessionId).map((p) => p.id);
      ids.forEach((id) => settle(id, null));
      return ids.length;
    },
    size: () => pending.size,
  };
}
