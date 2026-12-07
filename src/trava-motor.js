// src/trava-motor.js
// Os hooks da trava de leitura no `query` do Agent SDK (spec 3.4), só nas sessões de leitura. O `PreToolUse` é
// chamado a cada ferramenta, também dentro dos subagentes, antes das regras do settings e do modo auto: passa → {}
// (nada decidido, o resto segue como hoje), recusa → deny com o motivo, pergunta → o cartão Permitir/Negar. O
// `PreSkillShellCommand` (os comandos !`…` das skills) não tem cartão: o que não passa é recusado. Com
// `onFailure: 'block'`, um hook que falha recusa a ação em vez de deixá-la passar.
import { classificar } from './trava-leitura.js';
import { ehLeitura, nomeDoModo } from './modos.js';

/** Tempo do hook (s): o cartão pode esperar o dono; conferido na Task 1 do plano. */
export const TEMPO_DO_GANCHO_S = 86_400;
/** As ferramentas do próprio painel: nunca pedem cartão (o settings poderia pedir para todo MCP). */
const DO_PAINEL = new Set(['mcp__painel__entregar', 'mcp__painel__propor_modo']);

const decisao = (permissionDecision, permissionDecisionReason) => ({
  hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision, permissionDecisionReason },
});

/**
 * @param {{ modoDe: () => string, aoRecusar: (toolName: string, toolInput: object) => void }} deps
 *   `modoDe` lê o modo atual da sessão (a troca vale na hora); `aoRecusar` anota a recusa na conversa
 * @returns {{ PreToolUse: object[], PreSkillShellCommand: object[] }} para `options.hooks`
 */
export function ganchosDaTrava({ modoDe, aoRecusar }) {
  async function antesDaFerramenta(entrada) {
    const modo = modoDe();
    if (!ehLeitura(modo)) return {};
    const { tool_name: nome, tool_input: input } = entrada;
    if (DO_PAINEL.has(nome)) return decisao('allow', 'ferramenta do painel');
    const { decisao: qual, motivo } = classificar(nome, input);
    if (qual === 'passa') return {};
    if (qual === 'recusa') {
      aoRecusar(nome, input);
      return decisao('deny', `modo ${nomeDoModo(modo)}: ${motivo}`);
    }
    return decisao('ask', motivo);
  }

  async function antesDoComandoDeSkill(entrada) {
    if (!ehLeitura(modoDe())) return {};
    const { decisao: qual, motivo } = classificar('Bash', entrada.tool_input);
    if (qual === 'passa') return {};
    return {
      hookSpecificOutput: {
        hookEventName: 'PreSkillShellCommand',
        permissionDecision: 'deny',
        permissionDecisionReason: `comando de skill fora da lista de leitura: ${motivo}`,
      },
    };
  }

  const matcher = (gancho) => [{ hooks: [gancho], timeout: TEMPO_DO_GANCHO_S, onFailure: 'block' }];
  return { PreToolUse: matcher(antesDaFerramenta), PreSkillShellCommand: matcher(antesDoComandoDeSkill) };
}
