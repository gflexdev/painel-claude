// Tradução do stream do Agent SDK (src/motor.js) para o que o painel já entende: eventos de hook para o store
// (src/state.js) e itens da conversa do detalhe. Mensagens de dentro de subagentes (com parent_tool_use_id) ficam
// de fora dos dois. Puro. Cada mensagem `assistant` do stream costuma trazer um bloco só (texto ou tool_use).
import { itensDoPedido } from './modos.js';
import { describeTool } from './tools.js';

const MAX_TEXTO = 20_000;
const blocosDe = (mensagem) => (Array.isArray(mensagem?.content) ? mensagem.content : []);
const doTopo = (msg) => !msg?.parent_tool_use_id;
const cortar = (texto) => (texto.length > MAX_TEXTO ? `${texto.slice(0, MAX_TEXTO - 1)}…` : texto);

/** Texto da falha de um `result` com erro. O `success` com is_error (erro da API) traz o texto em `result`. */
export function erroDoResult(result) {
  const erros = Array.isArray(result?.errors) ? result.errors.filter(Boolean) : [];
  if (erros.length) return erros.join('; ');
  // Recusa sem checagem do modo automático: aí `result` traz o texto final do Claude, não o erro.
  const recusas = (result?.permission_denials ?? []).filter((recusa) => recusa?.auto_mode_unchecked);
  if (recusas.length) return `o modo automático recusou sem checar: ${recusas.map((recusa) => recusa.tool_name).join(', ')}`;
  const texto = typeof result?.result === 'string' ? result.result.trim() : '';
  return texto || `o turno parou (${result?.subtype ?? 'erro'})`;
}

/** Mensagem do stream → eventos de hook, sem session_id, cwd e transcript_path (o motor completa). */
export function eventosDaMensagem(msg) {
  if (msg?.type === 'system' && msg.subtype === 'init') return [{ hook_event_name: 'SessionStart' }];
  // O começo da compactação (o `compact_boundary` só chega no fim).
  if (msg?.type === 'system' && msg.subtype === 'status' && msg.status === 'compacting') return [{ hook_event_name: 'PreCompact' }];
  if (msg?.type === 'result') return [msg.is_error ? { hook_event_name: 'StopFailure', error: erroDoResult(msg) } : { hook_event_name: 'Stop' }];
  if (!doTopo(msg)) return [];
  if (msg.type === 'assistant') {
    return blocosDe(msg.message)
      .filter((bloco) => bloco.type === 'tool_use')
      .map((bloco) => ({ hook_event_name: 'PreToolUse', tool_name: bloco.name, tool_input: bloco.input ?? {} }));
  }
  if (msg.type === 'user' && blocosDe(msg.message).some((bloco) => bloco.type === 'tool_result')) return [{ hook_event_name: 'PostToolUse' }];
  return [];
}

/** Mensagem do stream → itens da conversa: respostas do Claude, passos (ferramentas) e a falha do turno. */
export function itensDaMensagem(msg, em) {
  if (msg?.type === 'result' && msg.is_error) return [{ tipo: 'aviso', texto: erroDoResult(msg), em }];
  // Assistant sintético de erro da API (`error`): o `result` com is_error que vem logo depois já vira o aviso.
  if (msg?.type !== 'assistant' || !doTopo(msg) || msg.error) return [];
  return blocosDe(msg.message).flatMap((bloco) => {
    if (bloco.type === 'text' && bloco.text?.trim()) return [{ tipo: 'claude', texto: cortar(bloco.text), em }];
    if (bloco.type === 'tool_use') return [{ tipo: 'ferramenta', ferramenta: describeTool(bloco.name, bloco.input), em }];
    return [];
  });
}

// O CLI grava o comando abrindo o texto com <command-message> ou <command-name>; em outro lugar é só citação.
const ABRE_COMANDO = /^<command-(?:message|name)>/;
const COMANDO = /<command-name>(\/[^<\s]+)<\/command-name>/;
const ARGUMENTOS = /<command-args>([\s\S]*?)<\/command-args>/;

/** `/nome args` de um comando ou skill que o CLI expandiu; '' se o texto não traz <command-name>. */
function textoDoComando(texto) {
  if (!ABRE_COMANDO.test(texto.trimStart())) return '';
  const nome = COMANDO.exec(texto)?.[1];
  if (!nome) return '';
  const args = ARGUMENTOS.exec(texto)?.[1].trim();
  return args ? `${nome} ${args}` : nome;
}

/**
 * Texto de um pedido seu no transcript; '' se não for pedido (resultado de ferramenta, lembrete). Um comando
 * (`/nome args`) o CLI grava como <command-name> e <command-args>: volta a ser o que você digitou.
 */
function textoDoPedido(mensagem) {
  const conteudo = mensagem?.content;
  const texto = typeof conteudo === 'string'
    ? conteudo
    : blocosDe(mensagem).filter((bloco) => bloco.type === 'text').map((bloco) => bloco.text).join('\n');
  // Lembretes do sistema chegam como texto que começa com "<"; o corpo da skill vem numa linha isMeta.
  if (texto.trimStart().startsWith('<')) return textoDoComando(texto);
  return texto.trim();
}

/** Conversa guardada no transcript (getSessionMessages) → os mesmos itens, sem hora. */
export function itensDoHistorico(mensagens) {
  // isMeta: o corpo da skill que o CLI injeta depois do comando. O getSessionMessages e o remoto já tiram; fica por garantia.
  return (mensagens ?? []).filter((msg) => doTopo(msg) && msg.isMeta !== true).flatMap((msg) => {
    if (msg.type === 'assistant') return itensDaMensagem(msg, null);
    if (msg.type !== 'user') return [];
    const texto = textoDoPedido(msg.message);
    // A instrução do modo, na frente do pedido ou na troca, vira um item próprio (src/modos.js).
    return texto ? itensDoPedido(cortar(texto), null).itens : [];
  });
}
