// Ações sobre uma Sessão e sobre o pedido em aberto dela: rotas e textos, os mesmos no detalhe, no comando ⌘K, nos
// Quadros, na Agora e no Mapa. Puro, sem DOM.

/** Rota de uma ação da Sessão: `/api/sessions/:id/<acao>` (archive, watch, seen, message…). */
export const rotaDaSessao = (id, acao) => `/api/sessions/${encodeURIComponent(id)}/${acao}`;

/** Rota da decisão sobre um pedido em aberto (permitir, negar, responder). */
export const rotaDoPedido = (id) => `/api/permissions/${encodeURIComponent(id)}`;

/**
 * A resposta que aparece depois de cada ação da Sessão dar certo (quadro Textos: o retorno repete o verbo, sem ✓).
 * Cada uma recebe o nome da Sessão; só Vigiar o usa.
 */
export const FEITO = Object.freeze({
  watch: (nome) => (nome ? `Vigiando ${nome}. Aviso quando terminar.` : 'Vigiando. Aviso quando terminar.'),
  unwatch: () => 'Parou de vigiar. Esta sessão não manda mais Aviso.',
  archive: () => 'Arquivada. Ela volta sozinha se pedir algo.',
  unarchive: () => 'Desarquivada. Volta aos quadros e ao mapa.',
  close: () => 'Sessão fechada. A conversa fica no histórico.',
  // A resposta da rota diz se havia turno rodando (src/motor.js `interromper`).
  interrupt: (_nome, resposta) => (resposta?.interrompida === false ? 'O turno já tinha acabado.' : 'Turno interrompido. A sessão continua aberta.'),
  encerrar: () => 'Sessão encerrada. A conversa fica guardada.',
  remove: () => 'Sessão e worktree apagados.',
});

/** O retorno de uma ação da Sessão, já com o nome dela; `resposta` é o `data` da rota. */
export const textoFeito = (acao, sessao, resposta) => FEITO[verboDe(acao, sessao)](sessao?.name, resposta);

/** Na sessão do motor, fechar é Encerrar (o motor para o processo; não é `claude stop`). */
export const verboDe = (acao, sessao) => (sessao?.motor && acao === 'close' ? 'encerrar' : acao);

/**
 * Confirmação do que não tem volta (quadro Textos): a pergunta repete o verbo do botão; o primeiro botão mantém.
 * Arquivar não pede confirmação: desfaz com um toque.
 */
export const CONFIRMAR = Object.freeze({
  close: (nome) => ({
    titulo: `Fechar ${nome || 'a sessão'} no Mac?`,
    texto: 'Ela para de rodar e a conversa fica no histórico.',
    manter: 'Manter aberta',
    botao: 'Fechar sessão',
  }),
  encerrar: (nome) => ({
    titulo: `Encerrar ${nome || 'a sessão'}?`,
    texto: 'O processo dela para; a conversa e a medição ficam guardadas.',
    manter: 'Manter aberta',
    botao: 'Encerrar sessão',
  }),
  remove: (nome) => ({
    titulo: `Apagar ${nome || 'a sessão'} e a worktree dela?`,
    texto: 'Isso não tem volta.',
    manter: 'Manter',
    botao: 'Apagar sessão',
  }),
});

/** O botão que desfaz o retorno de Arquivar. */
export const DESFAZER = 'Desfazer';

/**
 * Cada tipo de pedido em aberto (`permission.kind`): o que ele pede de você em cada Tela.
 * - verbo: a palavra curta dos Quadros e do Mapa; naAgora: a da direita na linha da Agora;
 * - emAberto: o texto à direita da Sessão no ⌘K; noComando: a ação do ⌘K;
 * - permitir, negar: os botões do cartão do detalhe; feito, negado: a resposta depois de permitir e de negar;
 * - mac: o aviso de que o mesmo pedido também está aberto no Mac; macNaFolha: o mesmo, curto, na folha do celular
 *   (quadros Cel-Pedido e Cel-Pergunta).
 */
export const PEDIDOS = Object.freeze({
  permission: Object.freeze({
    verbo: 'aprovar?',
    naAgora: 'Aprovar',
    emAberto: 'Aprovar comando',
    noComando: (pedido) => `Permitir ${pedido.toolName === 'Bash' || !pedido.toolName ? 'o comando' : pedido.toolName}`,
    permitir: 'Permitir',
    negar: 'Negar',
    feito: 'Permitido. A sessão seguiu.',
    negado: 'Negado. A sessão foi avisada.',
    mac: 'O pedido também está aberto no Mac. Vale a primeira resposta.',
    macNaFolha: 'Também aberto no Mac. Vale a primeira resposta.',
  }),
  plan: Object.freeze({
    verbo: 'aprovar plano',
    naAgora: 'Aprovar plano',
    emAberto: 'Aprovar plano',
    noComando: () => 'Aprovar o plano',
    permitir: 'Aprovar plano',
    negar: 'Recusar plano',
    feito: 'Plano aprovado.',
    negado: 'Plano recusado. A sessão foi avisada.',
    mac: 'O plano também está aberto no Mac. Vale a primeira resposta.',
    macNaFolha: 'Também aberto no Mac. Vale a primeira resposta.',
  }),
  question: Object.freeze({
    verbo: 'responder',
    naAgora: 'Responder',
    emAberto: 'Responder pergunta',
    noComando: () => 'Responder a pergunta',
    // A pergunta precisa das escolhas do dono: fora do detalhe, abrir o detalhe é a ação.
    precisaDeEscolha: true,
    permitir: 'Responder',
    negar: 'Dispensar',
    feito: 'Resposta enviada.',
    negado: 'Pergunta dispensada. A sessão foi avisada.',
    mac: 'A pergunta também está aberta no Mac. Vale a primeira resposta.',
    macNaFolha: 'A pergunta também está aberta no Mac.',
  }),
});

/** Os textos do pedido pelo tipo; tipo desconhecido é tratado como permissão. */
export const pedidoDe = (kind) => (Object.hasOwn(PEDIDOS, String(kind)) ? PEDIDOS[kind] : PEDIDOS.permission);

/** O tipo de um pedido em aberto: o de um Subagente é sempre aprovar (permissão), seja qual for o kind. */
export const tipoDoPedido = (pedido) => (pedido?.agentType ? 'permission' : pedido?.kind);

/** Os textos de um pedido em aberto (o objeto `permission` da Sessão), pelo tipo de tipoDoPedido. */
export const textosDoPedido = (pedido) => pedidoDe(tipoDoPedido(pedido));

/** O servidor responde 410 (Gone) quando o pedido já foi respondido no Mac (ou em outra Tela). */
const PEDIDO_JA_RESPONDIDO = 410;
export const JA_RESPONDIDO = 'Já respondido no Mac.';
/** O erro diz que o pedido já foi respondido em outro lugar: os botões dele não servem mais. */
export const jaRespondido = (error) => error?.status === PEDIDO_JA_RESPONDIDO;
/** O texto para o dono quando responder um pedido falhou. */
export const erroAoResponder = (error) => (jaRespondido(error) ? JA_RESPONDIDO : `Não consegui enviar (${error.message}). Tente de novo.`);
