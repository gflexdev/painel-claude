// src/permissao-motor.js
// Ponte entre o `canUseTool` do Agent SDK e os pedidos do painel (src/permissions.js): o mesmo cartão de Permitir,
// Negar e responder pergunta das sessões de hoje, sem tempo-limite. O SDK exige `message` ao negar, e um pedido sem
// resposta (sinal abortado, sessão encerrada) vira "negado": nenhum pedido fica travado.
export const NEGADO = 'Negado pelo painel de bancada.';
export const SEM_RESPOSTA = 'O pedido foi cancelado antes de uma resposta no painel.';

/**
 * @param {{ permissions: object, evento: (parcial: object) => object, aoPedir: (evento: object) => void }} deps
 *   `evento` completa o evento com session_id, cwd e transcript_path; `aoPedir` o leva ao store (a sessão passa a
 *   "esperando você" e o Aviso nasce, como num PermissionRequest de hook).
 */
export function criarCanUseTool({ permissions, evento, aoPedir }) {
  return async (toolName, input, { signal, agentID, decisionReason } = {}) => {
    // Já abortado: o pedido não chega ao store, senão a sessão ficaria "esperando você" sem cartão.
    if (signal?.aborted) return { behavior: 'deny', message: SEM_RESPOSTA };
    // decisionReason: por que pediu (o motivo da trava de leitura, src/trava-motor.js); o cartão mostra.
    const pedido = evento({
      hook_event_name: 'PermissionRequest', tool_name: toolName, tool_input: input,
      ...(agentID && { agent_id: agentID }), ...(decisionReason && { painel_motivo: String(decisionReason) }),
    });
    aoPedir(pedido);
    const decisao = await permissions.wait(pedido, signal, { timeoutMs: null });
    if (!decisao) return { behavior: 'deny', message: SEM_RESPOSTA };
    if (decisao.behavior === 'deny') return { behavior: 'deny', message: NEGADO };
    return { behavior: 'allow', updatedInput: decisao.updatedInput ?? input };
  };
}
