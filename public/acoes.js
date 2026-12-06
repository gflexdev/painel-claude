// Ações sobre uma Sessão e sobre o pedido em aberto dela: rotas e textos, os mesmos no detalhe, no comando ⌘K, nos
// Quadros, na Agora e no Mapa. Puro, sem DOM.

/** Rota de uma ação da Sessão: `/api/sessions/:id/<acao>` (archive, watch, seen, message…). */
export const rotaDaSessao = (id, acao) => `/api/sessions/${encodeURIComponent(id)}/${acao}`;

/** Rota da decisão sobre um pedido em aberto (permitir, negar, responder). */
export const rotaDoPedido = (id) => `/api/permissions/${encodeURIComponent(id)}`;

/** A resposta que aparece depois de cada ação da Sessão dar certo. */
export const FEITO = Object.freeze({
  watch: '✓ Vigiada: chega um Aviso quando ela terminar, der erro ou esperar você.',
  unwatch: '✓ Não é mais vigiada: esta sessão não manda Aviso.',
  archive: '✓ Arquivada no painel (o app do Claude não muda). Some dos quadros e do mapa; volta se pedir algo a você.',
  unarchive: '✓ Desarquivada: volta aos quadros e ao mapa.',
  close: '✓ Sessão fechada (claude stop).',
  remove: '✓ Sessão e worktree apagados (claude rm).',
});

/** Depois de negar qualquer pedido. */
export const NEGADO = '✕ Recusado. O Claude foi avisado.';

/**
 * Cada tipo de pedido em aberto (`permission.kind`): o que ele pede de você em cada Tela.
 * - verbo: a palavra curta dos Quadros e do Mapa; naAgora: a da direita na linha da Agora;
 * - emAberto: o texto à direita da Sessão no ⌘K; noComando: a ação do ⌘K;
 * - permitir, negar: os botões do cartão do detalhe; feito: a resposta depois de permitir;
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
    feito: '✓ Permitido. O Claude segue.',
    mac: 'O pedido também está aberto no Mac. Vale a primeira resposta.',
    macNaFolha: 'Também aberto no Mac. Vale a primeira resposta.',
  }),
  plan: Object.freeze({
    verbo: 'aprovar plano',
    naAgora: 'Aprovar plano',
    emAberto: 'Aprovar plano',
    noComando: () => 'Aprovar o plano',
    permitir: 'Aprovar plano',
    negar: 'Recusar',
    feito: '✓ Plano aprovado.',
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
    feito: '✓ Resposta enviada.',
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
export const JA_RESPONDIDO = 'Esse pedido já foi respondido no Mac.';
/** O erro diz que o pedido já foi respondido em outro lugar: os botões dele não servem mais. */
export const jaRespondido = (error) => error?.status === PEDIDO_JA_RESPONDIDO;
/** O texto para o dono quando responder um pedido falhou. */
export const erroAoResponder = (error) => (jaRespondido(error) ? JA_RESPONDIDO : `Não consegui enviar (${error.message}). Tente de novo.`);
