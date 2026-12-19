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
 * O da Análise da ficha do projeto (#248): ler o projeto sem mexer nele e propor o texto de cada Bloco pelo `entregar`
 * do tipo "ficha", que recusa o malformado. As chaves são as de BLOCOS_DO_PROJETO (public/blocos.js).
 */
export const ROTEIRO_DA_ANALISE_DA_FICHA = Object.freeze({
  titulo: 'Roteiro da Análise da ficha',
  texto: [
    'Você propõe a Ficha deste projeto: o que o painel sabe dele e o código não diz. O dono aceita, edita ou descarta cada Bloco.',
    'Só leia. Nunca escreva no repositório (nem no CLAUDE.md, nem num commit, nem numa branch): ele é do time.',
    '',
    '1. Leia a pasta do projeto e cada repositório dela: o README, o CLAUDE.md ou AGENTS.md, os arquivos de build (package.json, pom.xml…), o git log recente, a configuração de CI e de deploy.',
    '2. Proponha um texto curto para cada Bloco, só com o que o código não diz:',
    '   - o-que-e (O que é): o negócio e para quem, em duas ou três frases;',
    '   - repositorios (Repositórios): uma linha por repositório, com o papel e a stack;',
    '   - ambientes (Ambientes): o nome e a URL de cada ambiente (HML, produção) que achar;',
    '   - dependencias (Dependências): de que projetos e serviços este depende, e quem depende dele;',
    '   - como-trabalhamos (Como trabalhamos aqui): branch, PR, revisão e publicação;',
    '   - atencao (Pontos de atenção): o que quebra fácil ou pede cuidado.',
    '   Como rodar, testar e a arquitetura interna ficam no repositório, fora da Ficha. A Ficha inteira tem teto de 3.000 caracteres. O que não se aplica, "Nada específico."; o que você não achou ou só o dono sabe, texto vazio (sem proposta).',
    '3. Confira cada repositório: sem CLAUDE.md (nem AGENTS.md), ou com um que parece velho (cita versão, comando ou pasta que o código já não tem), diga em notou, uma linha por caso, com a evidência.',
    '4. Entregue pela mcp__painel__entregar com tipo ficha, os seis Blocos em blocos ({ chave, texto }) e notou. Se ela recusar, corrija o que disser e entregue de novo, no mesmo turno. Depois de entregar, encerre o turno.',
  ].join('\n'),
});

/** O da Sessão filha (#244): fazer o pedido e relatar à principal ao fim de cada turno. */
export const ROTEIRO_DA_FILHA = Object.freeze({
  titulo: 'Roteiro da Sessão filha',
  texto: [
    'A Sessão principal desta Demanda abriu você para um pedaço do trabalho, e o dono escolheu a Máquina. A principal não vê esta conversa.',
    '',
    '1. Faça o pedido como está. O que só o dono decide, pergunte pela AskUserQuestion; o que é da principal (o plano, outro pedaço), diga no relato.',
    '2. Se escreve código, faça os seus commits com boas mensagens: o painel sobe a branch ao fim de cada turno, com o que ficou sem commit.',
    '3. Ao fim de cada turno, relate pela mcp__painel__relatar o que fez e o que falta (ou "nada"). O painel manda o relato à principal, com a branch e o commit, e ela acorda. O turno sem relato chega a ela só como "terminou sem relato", com o fim da sua resposta.',
  ].join('\n'),
});

/**
 * O da filha Livre de um Ticket (#251): o da Sessão filha, com assumir a issue e fechá-la pelo PR da branch dela. Sem
 * Ticket, ou na de leitura (que não entrega PR), é o da Sessão filha. Aberta pelo Mapa ou pela `abrir_filha`.
 * @param {string | null} ticket `dono/repo#N`
 */
export function roteiroDaFilha(ticket, modo) {
  if (!ticket || modo !== 'livre') return ROTEIRO_DA_FILHA;
  const [repo, numero] = ticket.split('#');
  const [intro, , ...passos] = ROTEIRO_DA_FILHA.texto.split('\n');
  return Object.freeze({
    titulo: 'Roteiro da filha de Ticket',
    texto: [
      intro,
      `Ela é do Ticket ${ticket}: um pedaço da Spec que se entrega sozinho, num PR dele.`,
      '',
      `- Assuma a issue no GitHub, se ainda não estiver com você: gh issue edit ${numero} --repo ${repo} --add-assignee @me`,
      `- Leia a issue (gh issue view ${numero} --repo ${repo}), com os critérios de aceite, e a Spec de que ela faz parte.`,
      `- Abra o PR da sua branch com "Closes ${ticket}" no corpo: o merge fecha a issue. Não feche a issue à mão.`,
      '',
      ...passos,
    ].join('\n'),
  });
}

/**
 * O da Análise da ficha do cliente (#249): ler os projetos do Cliente sem mexer neles e propor o texto de cada Bloco da
 * Ficha do cliente pelo mesmo `entregar` do tipo "ficha". As chaves são as de BLOCOS_DO_CLIENTE (public/blocos.js).
 */
export const ROTEIRO_DA_ANALISE_DO_CLIENTE = Object.freeze({
  titulo: 'Roteiro da Análise da ficha do cliente',
  texto: [
    'Você propõe a Ficha deste Cliente: o que vale para todos os projetos dele e o código não diz. O dono aceita, edita ou descarta cada Bloco.',
    'Só leia. Nunca escreva nos repositórios (nem no CLAUDE.md, nem num commit, nem numa branch): eles são do time.',
    '',
    '1. Leia a pasta de cada projeto que o pedido lista e os repositórios dela: o README, o CLAUDE.md ou AGENTS.md, a configuração de CI e de deploy, o git log recente (quem trabalha nele).',
    '2. Proponha um texto curto para cada Bloco, só com o que vale para todos os projetos do Cliente:',
    '   - quem-e (Quem é): o negócio do cliente e para quem ele trabalha, em duas ou três frases;',
    '   - pessoas (Pessoas): quem é quem do lado do cliente (aprova, publica, cuida dos servidores), sem e-mail nem telefone;',
    '   - rede (Rede e acesso): a VPN ou a rede que os servidores e os bancos pedem, ou a skill que já tem o mapa dos servidores;',
    '   - bancos (Bancos): quais nomes do catálogo db (db ls) são do cliente e qual é o de HML e qual o de produção; nunca a senha nem o .env;',
    '   - regras (Regras do cliente): o que vale em todo projeto dele (janela de publicação, aprovação, idioma dos commits).',
    '   O que é de um projeto só fica na Ficha dele, fora desta. A Ficha inteira tem teto de 3.000 caracteres. O que não se aplica, "Nada específico."; o que você não achou ou só o dono sabe, texto vazio (sem proposta).',
    '3. Confira cada repositório: sem CLAUDE.md (nem AGENTS.md), ou com um que parece velho (cita versão, comando ou pasta que o código já não tem), diga em notou, uma linha por caso, com a evidência.',
    '4. Entregue pela mcp__painel__entregar com tipo ficha, os cinco Blocos em blocos ({ chave, texto }) e notou. Se ela recusar, corrija o que disser e entregue de novo, no mesmo turno. Depois de entregar, encerre o turno.',
  ].join('\n'),
});
