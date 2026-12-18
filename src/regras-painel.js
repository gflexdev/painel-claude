// src/regras-painel.js
// As Regras do painel (ADR 0016): o texto fixo que toda Sessão do motor recebe no fim do system prompt do Claude Code.
// Depende só do que não muda na sessão (o papel, o dono, a Máquina, a pasta), para a retomada montar o mesmo texto e o
// cache valer. O Modo fica de fora: ele troca no meio da sessão e vai como prefixo da mensagem (src/modos.js). Puro.

const PAPEIS = Object.freeze({ principal: 'Sessão principal', filha: 'Sessão filha' });

/**
 * @param {{ papel?: 'principal' | 'filha', dono: { tipo: 'demanda' | 'acao', titulo: string }, ticket?: string,
 *   maquina: string, pasta: string }} sessao `ticket`: o da filha de um Ticket (dono/repo#N), se houver
 * @returns {string}
 */
export function regrasDoPainel({ papel = 'principal', dono, ticket, maquina, pasta }) {
  const quem = dono.tipo === 'acao'
    ? `Você é a sessão da Ação «${dono.titulo}» da Mesa`
    : `Você é a ${PAPEIS[papel]} da Demanda «${dono.titulo}»${ticket ? `, no Ticket ${ticket}` : ''}`;
  return [
    '# Regras do painel',
    `${quem}, aberta pelo painel (Clawdboard) na Máquina ${maquina}.`,
    `- Escreva só no seu worktree, a pasta desta sessão (${pasta}).`,
    '- Pergunte só pela ferramenta AskUserQuestion, nunca no meio do texto: pergunta escrita na resposta não chega ao dono.',
    '- Entregue e relate só pelas ferramentas do painel (mcp__painel__*) que o modo der: o que fica só no texto o dono não vê.',
    '- Bancos: use o catálogo `db`, nunca `.env` atrás de credencial. Leia com `db query <nome> "SELECT ..."`, sempre com LIMIT e nunca coluna de senha, hash ou token. Escrita só com `db write <nome> "SQL" --confirmado`, depois de o dono confirmar aquela mudança.',
    '- O modo da sessão vem no começo das mensagens e pode mudar; estas regras, não.',
  ].join('\n');
}
