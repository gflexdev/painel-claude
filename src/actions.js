// Rotas que agem nas sessões: arquivar no painel (sempre), Ajustes e as ações do grupo 2 (mensagem, Nova demanda,
// fechar e apagar), cada uma atrás do seu ajuste, desligado por padrão. Mandar mensagem e Nova demanda aceitam
// `vigiar: true`: a vigia liga junto, sem um segundo toque. Todas pedem o token no cabeçalho;
// mudar os Ajustes pede também que o pedido venha do próprio Mac. /chat/wait é a entrada do hook do chat:
// só do próprio Mac e sem token, como /hook e /permission.
// As sessões do motor (src/motor.js) recebem mensagem e Encerrar sem depender dos Ajustes de chat e de fechar, e
// também a troca de modo, Passar para Livre, a resposta à proposta, o cartão de Máquina da filha (#243), a filha de
// um Ticket livre pelo Mapa (#251) e Concluir ou Continuar a demanda.
import { projectOf, projectRoot } from './state.js';
import { cleanMessage, wrapMessage } from './chat.js';
import { FEATURE_KEYS, MAC_ID } from './config.js';
import { MAX_TITULO, novaDemanda, pedidoDeDemanda, pedidoDeLivre } from './demandas.js';
import { motivoDaRecusa, pastaDaFilha, pedidoDoDono } from './filha.js';
import { assumirTicket, lerMapa } from './mapa.js';
import { readBody, readHookEvent, sendJson, SESSION_ID } from './http.js';
import { chave, projetoPelaPasta, projetosDaEscolha } from './projetos.js';

const MAX_API_BODY = 16 * 1024;
const MAX_WAIT_BODY = 1024 * 1024;
const OFF = 'desligado nos Ajustes';
const CHAT_ERRORS = Object.freeze({
  off: OFF,
  unavailable: 'esta sessão ainda não está ouvindo o painel; ela passa a ouvir no fim do próximo turno (ou ao abrir de novo)',
  full: 'já há mensagens demais na fila desta sessão; espere ela terminar o turno',
});

const MAX_ERROR = 300;
/** Erro do motor para o navegador: Encerrar durante a abertura ou a retomada é do próprio dono, não falha do claude. */
const sendMotorError = (res, error) => {
  if (error.code === 'encerrada') return sendJson(res, 409, { success: false, error: 'a sessão foi encerrada antes de terminar de abrir' });
  if (error.code === 'em-andamento') return sendJson(res, 409, { success: false, error: error.message });
  if (error.code === 'nao-encontrada') return sendJson(res, 404, { success: false, error: 'sessão não encontrada' });
  if (error.code === 'modo-invalido') return sendJson(res, 400, { success: false, error: error.message });
  if (error.code === 'sem-cartao') return sendJson(res, 409, { success: false, error: error.message });
  return sendJson(res, 502, { success: false, error: String(error.message).slice(0, MAX_ERROR) });
};

const SESSION_ACTION = /^\/api\/sessions\/([\w-]{1,80})\/(archive|unarchive|message|interrupt|close|remove|modo|livre|proposta|filha)$/;
const DEMANDA_ACTION = /^\/api\/demandas\/([\w-]{1,80})\/(concluir|continuar|filha)$/;

/** Sessão que ganhou pasta agora (nova, ou o cwd mudou) → a raiz do projeto naquela máquina; senão null. */
export function pastaVistaDe(antes, depois, agora) {
  if (!depois?.cwd || antes?.cwd === depois.cwd) return null;
  const caminho = projectRoot(depois.cwd);
  return caminho ? { maquina: depois.machine ?? MAC_ID, caminho, nome: projectOf(caminho), vistaEm: agora } : null;
}

async function readJson(req, res) {
  try {
    const body = JSON.parse((await readBody(req, MAX_API_BODY)) || '{}');
    if (body && typeof body === 'object' && !Array.isArray(body)) return body;
  } catch (error) {
    if (error.status) throw error;
  }
  sendJson(res, 400, { success: false, error: 'corpo inválido' });
  return null;
}

/**
 * A conferência antes de abrir uma sessão: a pasta existe na máquina (o cadastro aceita a pasta antes do clone) e o
 * claude está no Mac, nessa ordem. Lança Error com `status` (400 pasta que não existe, 502 máquina ou claude fora).
 */
async function conferirAbertura({ motor, pastaExiste, log }, maquina, pasta, conferirPasta = true) {
  const onde = maquina === MAC_ID ? 'no Mac' : `na ${maquina}`;
  let existe = true;
  try {
    if (conferirPasta) existe = await pastaExiste(maquina, pasta);
  } catch (error) {
    log(`pasta da sessão não conferida na ${maquina}: ${error.message}`);
    throw falha(502, `não consegui falar com a máquina para conferir a pasta ${onde}`);
  }
  if (!existe) throw falha(400, `a pasta ${pasta} não existe ${onde}; clone antes${maquina === MAC_ID ? '' : ' ou escolha outra máquina'}`);
  if (!motor.disponivel()) {
    throw falha(502, 'não achei o comando claude neste Mac; rode o instalador de novo num terminal em que `claude` funcione');
  }
}
const falha = (status, texto) => Object.assign(new Error(texto), { status });

/**
 * Abre a Demanda e a sessão dela, com a pasta, o projeto e a máquina já resolvidos: a Nova demanda e a Mesa validam
 * cada uma o seu lado (spec do PR 8, 3.8). Confere a pasta (a filha não precisa, abre na pasta da mãe, viva) e o
 * claude. Lança Error com `status` ou o erro do motor. Devolve { demandaId, sessionId }.
 * @param {object} deps banco, motor, pastaExiste(maquina, caminho), vigia ({ watch }), log(linha)
 */
export function createAbrirDemanda({ banco, motor, pastaExiste, vigia, log }) {
  return async function abrirDemanda({ titulo, pasta, projeto, spec, ficha, cliente, maquina, modelo, modo, pedido, vigiar = false, conferirPasta = true, roteiro = true, aoAbrir }) {
    await conferirAbertura({ motor, pastaExiste, log }, maquina, pasta, conferirPasta);
    const demanda = novaDemanda({ titulo, pasta, projeto, spec, ficha, cliente });
    banco.criarDemanda(demanda);
    const sessionId = await motor.abrir({ dono: { tipo: 'demanda', ...demanda }, modelo, pedido, maquina, modo, roteiro });
    aoAbrir?.(sessionId);
    if (vigiar && vigia.watch(sessionId)) log(`vigia ligada na sessão nova: ${sessionId.slice(0, 8)}`);
    log(`demanda aberta pelo painel: ${demanda.id.slice(0, 8)} (sessão ${sessionId.slice(0, 8)}, ${modo}, ${modelo}, ${maquina})`);
    return { demandaId: demanda.id, sessionId };
  };
}

/**
 * A sessão de uma Ação da Mesa (spec da Mesa com Ações, 3.6): a mesma conferência de pasta e de motor, sem Demanda.
 * A Ação já está gravada; a sessão aponta para ela e nasce vigiada (o "esperando você" avisa; o "terminou" é da Ação).
 * Devolve o sessionId.
 * @param {object} deps motor, pastaExiste(maquina, caminho), vigia ({ watch }), log(linha)
 */
export function createAbrirSessaoDaAcao({ motor, pastaExiste, vigia, log }) {
  return async function abrirSessaoDaAcao({ acao, pasta, maquina, modelo, modo, pedido }) {
    await conferirAbertura({ motor, pastaExiste, log }, maquina, pasta);
    const dono = { tipo: 'acao', id: acao.id, titulo: acao.titulo, pasta, projeto: acao.projeto };
    const sessionId = await motor.abrir({ dono, modelo, pedido, maquina, modo });
    vigia.watch(sessionId);
    log(`ação aberta pela Mesa: ${acao.id.slice(0, 8)} (sessão ${sessionId.slice(0, 8)}, ${modo}, ${modelo}, ${maquina})`);
    return sessionId;
  };
}

/** O dono marcou "vigiar" no formulário: só o booleano verdadeiro conta. */
const wantsWatch = (body) => body.vigiar === true;

/**
 * @param {object} deps store, chat, panel, control, discovery, motor (src/motor.js), banco (src/banco.js),
 *   cadastro() (os projetos cadastrados, src/banco.js), maquinas() (os ids da escolha, src/escolha-maquina.js),
 *   pastaExiste(maquina, caminho) (src/cadastro-rotas.js; lança se a máquina não respondeu),
 *   features ({ get, set }), vigia ({ watch, isWatched }), isLoopback(req), isHookCaller(req) (loopback e sem
 *   cabeçalho de navegador), hasToken(req, url, opts), run (o runner da Carga: o `gh` do Mac lê o Mapa e assume o
 *   Ticket, #251), logError(context, error) e log(line)
 */
export function createActionRoutes(deps) {
  const { store, chat, panel, control, discovery, motor, banco, cadastro, maquinas, pastaExiste, features, vigia, isLoopback, isHookCaller, hasToken, run, logError, log } = deps;
  const isOn = (key) => features.get()[key] === true;
  const forbidden = (res) => sendJson(res, 403, { success: false, error: OFF });
  const projetos = () => projetosDaEscolha(cadastro(), maquinas());
  const abrirDemanda = createAbrirDemanda({ banco, motor, pastaExiste, vigia, log });

  /** Id curto de uma sessão de segundo plano: aberta pelo painel ou listada como "background" pelo `claude agents`. */
  const jobOf = (id) => panel.jobOf(id)
    ?? discovery.latest().find((a) => a.sessionId === id && a.kind === 'background')?.jobId
    ?? null;

  /** Hook do chat: segura a conexão até chegar mensagem. 200 = texto; 204 = nada (ou ajuste desligado). */
  async function handleChatWait(req, res) {
    if (!isHookCaller(req)) {
      req.resume();
      return sendJson(res, 403, { success: false, error: 'só aceita pedidos do próprio Mac' });
    }
    const event = await readHookEvent(req, res, MAX_WAIT_BODY);
    if (!event) return undefined;
    const id = event.session_id;
    const session = store.get(id);
    // O hook de SessionStart pode chegar antes do evento que cria a sessão no painel: id válido basta.
    if (!isOn('chat') || typeof id !== 'string' || !SESSION_ID.test(id) || session?.machine || session?.status === 'ended' || motor.conhece(id)) {
      res.writeHead(204);
      return res.end();
    }
    const controller = new AbortController();
    res.on('close', () => {
      if (!res.writableFinished) controller.abort();
    });
    const texts = await chat.wait(id, controller.signal);
    if (res.destroyed) return undefined;
    if (!texts?.length) {
      res.writeHead(204);
      return res.end();
    }
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end(wrapMessage(texts));
  }

  /** Ajustes: só pelo próprio Mac (loopback sem proxy) e com o token. Do celular, só leitura. */
  async function handleSettings(req, res) {
    if (!isLoopback(req)) {
      req.resume();
      return sendJson(res, 403, { success: false, error: 'para mudar os Ajustes, abra o painel no Mac' });
    }
    const body = await readJson(req, res);
    if (!body) return undefined;
    const patch = Object.fromEntries(FEATURE_KEYS.filter((key) => typeof body[key] === 'boolean').map((key) => [key, body[key]]));
    if (!Object.keys(patch).length) return sendJson(res, 400, { success: false, error: 'nada para mudar' });
    const next = features.set({ ...features.get(), ...patch });
    log(`ajustes mudados pelo Mac: ${FEATURE_KEYS.map((key) => `${key}=${next[key] ? 'on' : 'off'}`).join(' ')}`);
    return sendJson(res, 200, { success: true, data: { features: next } });
  }

  /** Mensagem para a sessão do motor: é a entrada dela, não depende do ajuste de chat. Retoma se Desligada. */
  async function handleMensagemDoMotor(req, res, id) {
    const body = await readJson(req, res);
    if (!body) return undefined;
    const text = cleanMessage(body.text);
    if (!text) return sendJson(res, 400, { success: false, error: 'mensagem vazia ou grande demais (até 4000 caracteres)' });
    if (store.get(id)?.status === 'ended') return sendJson(res, 404, { success: false, error: 'sessão não encontrada' });
    let status;
    try {
      status = await motor.enviar(id, text);
    } catch (error) {
      return sendMotorError(res, error);
    }
    store.noteChat(id, text);
    if (wantsWatch(body) && vigia.watch(id)) log(`vigia ligada com a mensagem: ${id.slice(0, 8)}`);
    log(`mensagem pelo painel para sessão do motor (${text.length} caracteres): ${status}`);
    return sendJson(res, 200, { success: true, data: { status, watched: vigia.isWatched(id) } });
  }

  async function handleMessage(req, res, id) {
    if (motor.conhece(id)) return handleMensagemDoMotor(req, res, id);
    if (!isOn('chat')) return forbidden(res);
    const body = await readJson(req, res);
    if (!body) return undefined;
    const text = cleanMessage(body.text);
    if (!text) return sendJson(res, 400, { success: false, error: 'mensagem vazia ou grande demais (até 4000 caracteres)' });
    const session = store.get(id);
    if (!session || session.status === 'ended') return sendJson(res, 404, { success: false, error: 'sessão não encontrada' });
    if (session.machine) return sendJson(res, 409, { success: false, error: 'sessões de outra máquina não recebem mensagens' });
    const status = chat.send(id, text);
    if (CHAT_ERRORS[status]) return sendJson(res, status === 'off' ? 403 : 409, { success: false, error: CHAT_ERRORS[status] });
    store.noteChat(id, text);
    log(`mensagem pelo painel (${text.length} caracteres): ${status}`);
    if (wantsWatch(body) && vigia.watch(id)) log(`vigia ligada com a mensagem: ${id.slice(0, 8)}`);
    return sendJson(res, 200, { success: true, data: { status, watched: vigia.isWatched(id) } });
  }

  /**
   * Nova demanda: cria a demanda e abre a Sessão principal dela pelo motor, sempre no Mac do painel (ADR 0014; o
   * `maquina` do corpo não conta). A pasta tem de ser a cadastrada de um projeto no Mac. A filha abre na máquina e na
   * pasta da mãe, que tem de estar dentro da pasta de um projeto. A demanda grava o nome do projeto cadastrado.
   * A vigia liga na hora: o id já existe.
   */
  async function handleDemanda(req, res) {
    if (!isOn('launch')) return forbidden(res);
    const body = await readJson(req, res);
    if (!body) return undefined;
    const parentId = typeof body.parentId === 'string' && SESSION_ID.test(body.parentId) ? body.parentId : null;
    const parent = parentId ? store.get(parentId) : null;
    // Mãe de outra máquina vinda pelos hooks o painel só olha; a do motor numa VPS pode ter filha.
    if (body.parentId && (!parent || (parent.machine && !parent.motor))) return sendJson(res, 404, { success: false, error: 'sessão mãe não encontrada' });
    const maquina = parent ? (parent.machine ?? MAC_ID) : MAC_ID;
    let pedido;
    let projeto;
    try {
      if (parent) {
        const pasta = projectRoot(parent.cwd);
        projeto = projetoPelaPasta({ maquina, cwd: pasta }, cadastro());
        if (!projeto) throw new Error('a pasta da sessão mãe não é de nenhum projeto cadastrado');
        pedido = pedidoDeDemanda({ ...body, pasta }, [pasta]);
      } else {
        const daMaquina = projetos().filter((p) => p.pastas[maquina]);
        pedido = pedidoDeDemanda(body, daMaquina.map((p) => p.pastas[maquina]));
        projeto = daMaquina.find((p) => p.pastas[maquina] === pedido.pasta).nome;
      }
    } catch (error) {
      return sendJson(res, 400, { success: false, error: error.message });
    }
    try {
      const aberta = await abrirDemanda({
        // A filha antiga (Nova demanda filha) não é a principal: sem o Roteiro dela.
        ...pedido, projeto, maquina, conferirPasta: !parent, roteiro: !parent, aoAbrir: parentId ? (id) => panel.adopt(id, { parentId }) : null,
      });
      return sendJson(res, 200, { success: true, data: { ...aberta, vigiar: pedido.vigiar } });
    } catch (error) {
      if (error.status) return sendJson(res, error.status, { success: false, error: error.message });
      if (error.code !== 'encerrada') logError('nova demanda', error);
      return sendMotorError(res, error);
    }
  }

  /** Trocar Investigação ↔ Análise na mesma sessão (o cartão da proposta ou o bloco Modo do detalhe). */
  async function handleModo(req, res, id) {
    const body = await readJson(req, res);
    if (!body) return undefined;
    try {
      const status = await motor.trocarModo(id, body.modo);
      log(`modo trocado pelo painel: ${id.slice(0, 8)} → ${body.modo}`);
      return sendJson(res, 200, { success: true, data: { status } });
    } catch (error) {
      return sendMotorError(res, error);
    }
  }

  /** Passar para Livre: abre a sessão Livre da demanda e só então encerra a de leitura. Devolve o id novo. */
  async function handleLivre(req, res, id) {
    // Abre uma sessão nova (com escrita): o mesmo Ajuste da Nova demanda.
    if (!isOn('launch')) return forbidden(res);
    const body = await readJson(req, res);
    if (!body) return undefined;
    let pedido;
    try {
      pedido = pedidoDeLivre(body);
    } catch (error) {
      return sendJson(res, 400, { success: false, error: error.message });
    }
    try {
      const sessionId = await motor.passarParaLivre(id, pedido);
      // A Livre herda a mãe no painel e a vigia da de leitura.
      const pai = panel.parentOf(id);
      if (pai) panel.adopt(sessionId, { parentId: pai });
      if (vigia.isWatched(id)) vigia.watch(sessionId);
      log(`passou para Livre pelo painel: ${id.slice(0, 8)} → ${sessionId.slice(0, 8)}`);
      return sendJson(res, 200, { success: true, data: { sessionId } });
    } catch (error) {
      if (!['encerrada', 'em-andamento', 'nao-encontrada', 'modo-invalido'].includes(error.code)) logError('passar para Livre', error);
      return sendMotorError(res, error);
    }
  }

  /** "Agora não" na proposta de modo. Aceitar é a troca de modo ou o Passar para Livre. */
  async function handleProposta(req, res, id) {
    const body = await readJson(req, res);
    if (!body) return undefined;
    if (body.aceitar !== false) return sendJson(res, 400, { success: false, error: 'para aceitar, troque o modo ou passe para Livre' });
    try {
      motor.descartarProposta(id);
    } catch (error) {
      return sendMotorError(res, error);
    }
    return sendJson(res, 200, { success: true, data: { id } });
  }

  /**
   * O cartão de Máquina da filha (#243): { cartao, maquina } abre a filha na Máquina escolhida, na pasta do projeto de
   * lá (ou no repositório dentro dela), conferida como na Nova demanda; { cartao, recusar: true, motivo } recusa. Abrir
   * pede o Ajuste da Nova demanda; recusar, não. A filha entra na Família da principal e herda a vigia dela.
   */
  async function handleFilha(req, res, id) {
    const body = await readJson(req, res);
    if (!body) return undefined;
    if (body.recusar === true) {
      try {
        motor.recusarFilha(id, { cartao: body.cartao, motivo: motivoDaRecusa(body.motivo) });
      } catch (error) {
        return error.code ? sendMotorError(res, error) : sendJson(res, 400, { success: false, error: error.message });
      }
      log(`filha recusada pelo painel: ${id.slice(0, 8)}`);
      return sendJson(res, 200, { success: true, data: { id } });
    }
    if (!isOn('launch')) return forbidden(res);
    const cartao = motor.cartaoDaFilha(id);
    if (!cartao || cartao.id !== body.cartao) return sendJson(res, 409, { success: false, error: 'o cartão já foi respondido' });
    if (!maquinas().includes(body.maquina)) return sendJson(res, 400, { success: false, error: 'escolha uma das Máquinas do cartão' });
    const demanda = banco.demanda(banco.sessao(id)?.demandaId);
    return abrirAFilha(res, id, demanda, body.maquina, cartao.repositorio, cartao.modo, (pasta) => motor.abrirFilha(id, { cartao: cartao.id, maquina: body.maquina, pasta }));
  }

  /**
   * A filha numa Máquina (do cartão ou do Abrir sessão filha): a pasta do projeto de lá (ou o repositório dentro dela),
   * conferida como na Nova demanda; `abrirNoMotor(pasta)` a abre. A filha entra na Família da principal e herda a vigia.
   */
  async function abrirAFilha(res, principalId, demanda, maquina, repositorio, modo, abrirNoMotor) {
    const projeto = demanda && cadastro().find((p) => chave(p.nome) === chave(demanda.projeto));
    const raiz = projeto?.pastas[maquina];
    if (!raiz) return sendJson(res, 400, { success: false, error: `o projeto ${demanda?.projeto ?? ''} não tem pasta na ${maquina}` });
    const pasta = pastaDaFilha(raiz, repositorio);
    try {
      await conferirAbertura({ motor, pastaExiste, log }, maquina, pasta);
      const sessionId = await abrirNoMotor(pasta);
      panel.adopt(sessionId, { parentId: principalId });
      if (vigia.isWatched(principalId)) vigia.watch(sessionId);
      log(`filha aberta pelo painel: ${principalId.slice(0, 8)} → ${sessionId.slice(0, 8)} (${modo}, ${maquina})`);
      return sendJson(res, 200, { success: true, data: { sessionId } });
    } catch (error) {
      if (error.status) return sendJson(res, error.status, { success: false, error: error.message });
      if (!['encerrada', 'em-andamento', 'nao-encontrada', 'sem-cartao'].includes(error.code)) logError('abrir filha', error);
      return sendMotorError(res, error);
    }
  }

  /** Os Tickets com uma filha abrindo agora: dois cliques (duas abas) não abrem duas filhas nem assumem duas vezes. */
  const ticketsAbrindo = new Set();

  /**
   * Abrir sessão filha (#245): o dono pede, na página da Demanda, uma filha da principal aberta dela, na Máquina que
   * escolheu ({ pedido, repositorio, modo, maquina, titulo? }). O mesmo Ajuste da Nova demanda. A principal recebe o
   * Recado do painel (src/motor.js, abrirFilhaDoDono). Com `ticket`, a filha de um Ticket livre pelo Mapa (#251).
   */
  async function handleFilhaDoDono(req, res, demandaId) {
    if (!isOn('launch')) {
      req.resume();
      return forbidden(res);
    }
    const body = await readJson(req, res);
    if (!body) return undefined;
    if (!banco) return sendJson(res, 409, { success: false, error: 'o motor está desligado' });
    const demanda = banco.demanda(demandaId);
    if (!demanda) return sendJson(res, 404, { success: false, error: 'demanda não encontrada' });
    if (demanda.concluidaEm) return sendJson(res, 409, { success: false, error: 'a Demanda já foi concluída' });
    // A principal é a aberta sem mãe; a de leitura que passou para Livre deu lugar à nova, a mais recente.
    const principal = banco.sessoesDaDemanda(demandaId).filter((s) => !s.principalId && !s.encerradaEm).at(-1);
    if (!principal) return sendJson(res, 409, { success: false, error: 'a Demanda não tem Sessão principal aberta' });
    if (!maquinas().includes(body.maquina)) return sendJson(res, 400, { success: false, error: 'escolha uma das Máquinas do cartão' });
    const projeto = cadastro().find((p) => chave(p.nome) === chave(demanda.projeto)) ?? null;
    if (body.ticket !== undefined) return filhaDoTicket(res, demanda, principal, projeto, body);
    let pedido;
    try {
      pedido = pedidoDoDono(body, projeto);
    } catch (error) {
      return sendJson(res, 400, { success: false, error: error.message });
    }
    return abrirAFilha(res, principal.id, demanda, body.maquina, pedido.repositorio, pedido.modo, (pasta) => motor.abrirFilhaDoDono(principal.id, { ...pedido, maquina: body.maquina, pasta }));
  }

  /**
   * A filha de um Ticket livre, pedida pelo dono no Mapa (#251). O Ticket tem de ser da Spec da Demanda e estar livre
   * no GitHub agora, e não ter filha viva. O título é "#N · título"; na Livre, o painel assume a issue pelo `gh` do Mac
   * depois de conferir a pasta e antes de abrir.
   */
  async function filhaDoTicket(res, demanda, principal, projeto, body) {
    if (!demanda.spec) return sendJson(res, 409, { success: false, error: 'a demanda não tem Spec ligada' });
    if (typeof body.ticket !== 'string' || !body.ticket) return sendJson(res, 400, { success: false, error: 'diga o Ticket, no formato dono/repo#N' });
    const marca = body.ticket.toLowerCase();
    if (ticketsAbrindo.has(marca)) return sendJson(res, 409, { success: false, error: 'a filha deste Ticket já está abrindo' });
    const viva = banco.sessoesDaDemanda(demanda.id).find((s) => !s.encerradaEm && s.ticket?.toLowerCase() === marca);
    if (viva) return sendJson(res, 409, { success: false, error: `o ${body.ticket} já tem a filha «${viva.titulo}»` });
    ticketsAbrindo.add(marca);
    try {
      let mapa;
      try {
        mapa = await lerMapa({ run, spec: demanda.spec });
      } catch (error) {
        return sendJson(res, 502, { success: false, error: `não li o Ticket no GitHub: ${error.message}` });
      }
      const ticket = mapa.tickets.find((t) => t.ref.toLowerCase() === marca);
      if (!ticket) return sendJson(res, 400, { success: false, error: `o ${body.ticket} não é Ticket da Spec ${demanda.spec}` });
      if (ticket.estado !== 'livre') {
        const porque = ticket.estado === 'feito' ? 'já está feito' : `está bloqueado por ${ticket.bloqueadoPor.join(', ')}`;
        return sendJson(res, 409, { success: false, error: `o ${ticket.rotulo} ${porque}` });
      }
      let pedido;
      try {
        pedido = pedidoDoDono({ ...body, titulo: `${ticket.rotulo} · ${ticket.titulo}`.slice(0, MAX_TITULO), ticket: ticket.ref }, projeto);
      } catch (error) {
        return sendJson(res, 400, { success: false, error: error.message });
      }
      return await abrirAFilha(res, principal.id, demanda, body.maquina, pedido.repositorio, pedido.modo, async (pasta) => {
        // Só a Livre entrega o PR que fecha a issue; a de leitura só lê o Ticket e não o toma de ninguém.
        if (pedido.modo === 'livre') await assumirTicket({ run, ticket: ticket.ref }).catch((error) => { throw Object.assign(error, { status: 502 }); });
        return motor.abrirFilhaDoDono(principal.id, { ...pedido, maquina: body.maquina, pasta });
      });
    } finally {
      ticketsAbrindo.delete(marca);
    }
  }

  /** Concluir (encerra as sessões vivas) ou Continuar (a entrega fica respondida) a demanda. */
  async function handleDemandaAcao(req, res, demandaId, action) {
    req.resume();
    if (!banco) return sendJson(res, 409, { success: false, error: 'o motor está desligado' });
    if (!banco.demanda(demandaId)) return sendJson(res, 404, { success: false, error: 'demanda não encontrada' });
    const changed = action === 'concluir' ? motor.concluir(demandaId) : motor.continuar(demandaId);
    if (changed) log(`demanda ${action === 'concluir' ? 'concluída' : 'continuada'} pelo painel: ${demandaId.slice(0, 8)}`);
    // Demanda só com sessões de fora ligadas: nada muda no store, mas o estado dela no cartão muda.
    if (changed) store.notify();
    return sendJson(res, 200, { success: true, data: { changed } });
  }

  /** As ações de modo só valem para sessões do motor. */
  const SO_DO_MOTOR = { modo: handleModo, livre: handleLivre, proposta: handleProposta, filha: handleFilha };

  /** Interromper o turno de uma sessão do motor: ela segue viva. */
  async function handleInterrupt(req, res, id) {
    req.resume();
    if (!motor.conhece(id)) return sendJson(res, 409, { success: false, error: 'só sessões abertas pelo painel podem ser interrompidas daqui' });
    const resultado = await motor.interromper(id);
    log(`turno ${resultado.interrompida ? 'interrompido' : 'já tinha acabado'} pelo painel: ${id.slice(0, 8)}`);
    return sendJson(res, 200, { success: true, data: resultado });
  }

  async function handleArchive(req, res, id, archived) {
    req.resume();
    if (!store.get(id)) return sendJson(res, 404, { success: false, error: 'sessão não encontrada' });
    return sendJson(res, 200, { success: true, data: { changed: panel.setArchived(id, archived), archived } });
  }

  /**
   * Fechar (claude stop) e apagar (claude rm, leva o worktree junto): só sessões de segundo plano. Fechar uma sessão
   * do motor a encerra pelo motor, sem depender do ajuste; apagá-la não existe.
   */
  async function handleStop(req, res, id, action) {
    req.resume();
    if (motor.conhece(id)) {
      if (action === 'remove') return sendJson(res, 409, { success: false, error: 'sessões abertas pelo painel não se apagam; encerre a sessão' });
      motor.encerrar(id);
      log(`sessão do motor encerrada pelo painel: ${id.slice(0, 8)}`);
      return sendJson(res, 200, { success: true, data: { id, action } });
    }
    if (!isOn('closeRemove')) return forbidden(res);
    const session = store.get(id);
    if (!session) return sendJson(res, 404, { success: false, error: 'sessão não encontrada' });
    if (session.machine) return sendJson(res, 409, { success: false, error: 'sessões de outra máquina não são controladas daqui' });
    const jobId = jobOf(id);
    if (!jobId) return sendJson(res, 409, { success: false, error: 'só dá para fechar ou apagar sessões em segundo plano (abertas pelo painel ou com claude --bg)' });
    try {
      if (action === 'remove') await control.removeJob(jobId);
      else await control.stopJob(jobId);
    } catch (error) {
      return sendJson(res, 502, { success: false, error: error.message });
    }
    store.end(id);
    chat.drop(id);
    if (action === 'remove') panel.forget(id);
    log(`sessão ${action === 'remove' ? 'apagada' : 'fechada'} pelo painel (${jobId})`);
    return sendJson(res, 200, { success: true, data: { id, action } });
  }

  return {
    jobOf,
    /** true = a rota era daqui (já respondida). */
    async handle(req, res, url) {
      const { pathname } = url;
      if (req.method === 'POST' && pathname === '/chat/wait') {
        await handleChatWait(req, res);
        return true;
      }
      const sessionRoute = pathname.match(SESSION_ACTION);
      const demandaRoute = pathname.match(DEMANDA_ACTION);
      const isPost = req.method === 'POST' && (sessionRoute || demandaRoute || pathname === '/api/demandas' || pathname === '/api/settings');
      const isProjects = req.method === 'GET' && pathname === '/api/projects';
      const isSettingsRead = req.method === 'GET' && pathname === '/api/settings';
      if (!isPost && !isProjects && !isSettingsRead) return false;
      if (!hasToken(req, url)) {
        req.resume();
        sendJson(res, 401, { success: false, error: 'token inválido' });
        return true;
      }
      if (isSettingsRead) {
        // canChange: este aparelho é o próprio Mac (loopback sem proxy); do celular os Ajustes são só leitura.
        sendJson(res, 200, { success: true, data: { features: features.get(), canChange: isLoopback(req) } });
        return true;
      }
      if (isProjects) {
        if (!isOn('launch')) forbidden(res);
        else sendJson(res, 200, { success: true, data: { projects: projetos(), canLaunch: motor.disponivel() } });
        return true;
      }
      if (pathname === '/api/settings') await handleSettings(req, res);
      else if (pathname === '/api/demandas') await handleDemanda(req, res);
      else if (demandaRoute?.[2] === 'filha') await handleFilhaDoDono(req, res, demandaRoute[1]);
      else if (demandaRoute) await handleDemandaAcao(req, res, demandaRoute[1], demandaRoute[2]);
      else {
        const [, id, action] = sessionRoute;
        if (SO_DO_MOTOR[action] && !motor.conhece(id)) {
          req.resume();
          sendJson(res, 409, { success: false, error: 'só sessões abertas pelo painel têm modo' });
        } else if (SO_DO_MOTOR[action]) await SO_DO_MOTOR[action](req, res, id);
        else if (action === 'message') await handleMessage(req, res, id);
        else if (action === 'interrupt') await handleInterrupt(req, res, id);
        else if (action === 'archive' || action === 'unarchive') await handleArchive(req, res, id, action === 'archive');
        else await handleStop(req, res, id, action);
      }
      return true;
    },
  };
}
