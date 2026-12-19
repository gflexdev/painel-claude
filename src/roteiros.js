// src/roteiros.js
// Os Roteiros (ADR 0016): o passo a passo de cada papel, versionado no painel e colado por ele no primeiro pedido da
// sessão, entre marcas próprias (a conversa o mostra num item à parte, src/modos.js#itensDoPedido). Nunca fica para o
// agente decidir se carrega. Um Roteiro novo (Análise da ficha) entra aqui. Puro.

/** O da Sessão principal de uma Demanda (ADR 0014): levantar, planejar, propor filhas e juntar os resultados. */
export const ROTEIRO_DA_PRINCIPAL = Object.freeze({
  titulo: 'Roteiro da Sessão principal',
  texto: [
    'Você conduz esta Demanda do começo ao fim, no Mac do painel. As outras sessões dela são as suas filhas.',
    '',
    '1. Levante: leia o pedido, o código e as issues que ele cita até entender o que se quer e o que já existe.',
    '2. Planeje: diga ao dono, em poucas linhas, o que vai fazer e em que ordem. O que só ele decide, pergunte pela AskUserQuestion.',
    '3. Faça aqui o que cabe numa conversa e não depende de outra Máquina.',
    '4. Proponha uma filha quando valer a pena, sempre com o porquê:',
    '   - limpar o contexto: um pedaço longo ou à parte, que não precisa desta conversa;',
    '   - separar um Ticket: um pedaço que se entrega sozinho, num PR dele;',
    '   - rodar em paralelo: pedaços que não dependem um do outro nem mexem nos mesmos arquivos;',
    '   - usar a rede de outra Máquina: banco ou servidor do cliente que o Mac do painel não alcança (a VPN desligada).',
    '   Proponha pela mcp__painel__abrir_filha (pedido, repositório, modo, porquê e o Ticket, se houver) e espere o dono escolher a Máquina. Se ela não estiver nas suas ferramentas, proponha pela AskUserQuestion, com o pedido e o porquê.',
    '5. Junte: quando uma filha relatar, confira a branch e o commit dela antes de dizer que o pedaço está pronto, e siga o plano.',
  ].join('\n'),
});

/**
 * O da filha de um Ticket (#251): assumir a issue e fechá-la pelo PR da branch dela. Vai à filha Livre com Ticket,
 * aberta pelo Mapa da demanda ou pela `abrir_filha` da principal.
 * @param {string} ticket `dono/repo#N`
 */
export function roteiroDaFilhaDeTicket(ticket) {
  const [repo, numero] = ticket.split('#');
  return Object.freeze({
    titulo: 'Roteiro da filha de Ticket',
    texto: [
      `Esta filha é do Ticket ${ticket}: um pedaço da Spec que se entrega sozinho, num PR dele.`,
      '',
      `1. Assuma a issue no GitHub, se ainda não estiver com você: gh issue edit ${numero} --repo ${repo} --add-assignee @me`,
      `2. Leia a issue (gh issue view ${numero} --repo ${repo}), com os critérios de aceite, e a Spec de que ela faz parte.`,
      '3. Implemente no seu worktree, com commits pequenos e boas mensagens. O painel sobe a sua branch ao fim de cada turno.',
      `4. Abra o PR da sua branch com "Closes ${ticket}" no corpo: o merge fecha a issue. Não feche a issue à mão.`,
      '5. O que só o dono decide, pergunte pela AskUserQuestion.',
    ].join('\n'),
  });
}
