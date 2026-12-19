// src/projetos-rotas.js
// Rotas dos projetos e das sessões de fora ligadas a uma demanda (specs dos PRs 4 e 6):
//   GET  /api/projetos[?escondidos=1]          a lista agrupada por cliente
//   POST /api/projetos                         cria: { nome, cliente?, pastas, repositorios?, apelidos? }
//   GET  /api/projetos/sem-projeto[?todos=1]   a gaveta: nomes e pastas que não caem em nenhum projeto
//   GET  /api/projetos/<nome>                  a página do projeto
//   GET  /api/projetos/<nome>/registros        os últimos 20 registros do log-job dos nomes do projeto
//   POST /api/projetos/<nome>                  edita: os campos de criar e { escondido }; o que não vem fica
//   POST /api/projetos/<nome>/apagar           tira o projeto; as demandas guardam o nome
//   POST /api/ligacoes/<sessaoId>              { demandaId } ou { nova: { titulo } }
//   POST /api/ligacoes/<sessaoId>/desligar
//   GET  /api/demandas/<id>                    a página da Demanda (#242)
// Todas pedem o token no cabeçalho; as que mudam algo pedem o Ajuste Abrir sessões. Sem banco (motor desligado),
// todas respondem 409. O nome na URL não diferencia maiúsculas.
import { cadastroDoProjeto, SEM_PROJETO } from './cadastro.js';
import { MAC_ID } from './config.js';
import { novaDemanda } from './demandas.js';
import { readBody, sendJson, SESSION_ID } from './http.js';
import {
  chave, gavetaSemProjeto, listaDeProjetos, nomeDaRota, nomesDoProjeto, paginaDaDemanda, paginaDoProjeto, pedidoDeLigar, projetoDe,
} from './projetos.js';
import { projectRoot, sessionName } from './state.js';

const MAX_BODY = 16 * 1024;
const MAX_REGISTROS = 20;
const MAX_ACOES = 20;
const ROTA_PROJETO = /^\/api\/projetos(?:\/([^/]+)(\/registros|\/apagar)?)?$/;
const ROTA_LIGACAO = /^\/api\/ligacoes\/([^/]+)(\/desligar)?$/;
const ROTA_DEMANDA = /^\/api\/demandas\/([\w-]{1,80})$/;
const OFF = 'desligado nos Ajustes';

/**
 * @param {object} deps banco (src/banco.js, ou null com o motor desligado), cadastro() (a cópia em memória de
 *   banco.cadastro()), aoMudarCadastro() (relê a cópia e avisa o store), logJob (src/log-job.js), store, motor,
 *   sessoes() (as do snapshot, decoradas), estadoDe(demandaId), maquinas() (os ids da escolha), isOn(chave),
 *   hasToken(req, url), log(linha) e agora()
 */
export function createProjetosRoutes(deps) {
  const {
    banco, cadastro, aoMudarCadastro, logJob, store, motor, sessoes, estadoDe, maquinas, isOn, hasToken, log = () => {},
    agora = Date.now,
  } = deps;
  const erro = (res, status, texto) => sendJson(res, status, { success: false, error: texto });

  async function lerCorpo(req, res) {
    try {
      const corpo = JSON.parse((await readBody(req, MAX_BODY)) || '{}');
      if (corpo && typeof corpo === 'object' && !Array.isArray(corpo)) return corpo;
    } catch (error) {
      if (error.status) throw error;
    }
    erro(res, 400, 'corpo inválido');
    return null;
  }

  function lista(res, url) {
    return sendJson(res, 200, {
      success: true,
      data: listaDeProjetos({
        projetos: cadastro(),
        abertas: banco.demandasAbertas(),
        estadoDe,
        sessoes: sessoes(),
        atividade: banco.ultimaAtividadePorProjeto(),
        mostrarEscondidos: url.searchParams.get('escondidos') === '1',
      }),
    });
  }

  function pagina(res, projeto) {
    return sendJson(res, 200, {
      success: true,
      data: paginaDoProjeto({
        projeto,
        demandas: banco.demandasDoProjeto(projeto.nome),
        acoes: banco.acoesDoProjeto(projeto.nome, MAX_ACOES),
        estadoDe,
        sessoesDoMotor: banco.sessoesDaDemanda,
        ligacoes: banco.ligacoesDaDemanda,
        entrega: banco.ultimaEntrega,
        contarEntregas: banco.contarEntregas,
        sessoes: sessoes(),
        maquinas: maquinas(),
      }),
    });
  }

  /**
   * Separado da página: ela não espera o Railway. Junta os registros de cada nome do projeto, os mais novos primeiro;
   * um nome que falha não derruba os outros, e o motivo (o primeiro) vai à página. A chave nunca sai daqui.
   */
  async function registros(res, projeto) {
    const respostas = await Promise.allSettled(nomesDoProjeto(projeto).map((nome) => logJob.registros(nome, MAX_REGISTROS)));
    const falha = respostas.find((r) => r.status === 'rejected');
    const juntos = respostas.filter((r) => r.status === 'fulfilled').flatMap((r) => r.value)
      .sort((a, b) => String(b.loggedAt).localeCompare(String(a.loggedAt))).slice(0, MAX_REGISTROS);
    if (falha && respostas.every((r) => r.status === 'rejected')) return sendJson(res, 200, { success: true, data: { erro: falha.reason.message } });
    return sendJson(res, 200, { success: true, data: { registros: juntos, ...(falha ? { aviso: falha.reason.message } : {}) } });
  }

  /** A gaveta só lê: pede o token, não o Ajuste. O log-job fora vira o aviso e a gaveta mostra só as pastas. */
  async function gaveta(res, url) {
    let nomesDoLogJob = null;
    let aviso = null;
    try {
      nomesDoLogJob = await logJob.projetos();
    } catch (error) {
      aviso = error.message;
    }
    const dados = gavetaSemProjeto({
      cadastro: cadastro(), nomesDoLogJob, pastas: banco.pastasVistas(), sessoes: sessoes(), agora: agora(),
      todos: url.searchParams.get('todos') === '1',
    });
    return sendJson(res, 200, { success: true, data: { ...dados, aviso } });
  }

  /** Criar (atual null) e editar: valida contra o cadastro, grava, relê a cópia em memória e devolve o projeto. */
  async function salvar(req, res, atual) {
    const corpo = await lerCorpo(req, res);
    if (!corpo) return undefined;
    let novo;
    try {
      novo = cadastroDoProjeto(corpo, atual, cadastro(), maquinas());
    } catch (error) {
      return erro(res, 400, error.message);
    }
    try {
      banco.salvarProjeto(atual?.nome ?? null, novo, agora());
    } catch (error) {
      // Só um pedido ao mesmo tempo que outro passa da validação e bate na chave do banco.
      log(`projeto não salvo: ${error.message}`);
      return erro(res, 409, 'outro pedido mudou os projetos agora; tente de novo');
    }
    aoMudarCadastro();
    log(atual ? `projeto editado pelo painel: ${atual.nome}${atual.nome === novo.nome ? '' : ` → ${novo.nome}`}` : `projeto criado pelo painel: ${novo.nome}`);
    return sendJson(res, 200, { success: true, data: { projeto: banco.projeto(novo.nome) } });
  }

  function apagar(req, res, projeto) {
    req.resume();
    banco.apagarProjeto(projeto.nome);
    aoMudarCadastro();
    log(`projeto apagado pelo painel: ${projeto.nome}`);
    return sendJson(res, 200, { success: true, data: { apagado: projeto.nome } });
  }

  /** O projeto cadastrado da sessão do store (que não passa pelo decorate). */
  const projetoDaSessao = (session) => projetoDe({ maquina: session.machine, cwd: session.cwd }, cadastro());

  /** A demanda escolhida, ou o motivo da recusa: [status, texto]. */
  function conferirDemanda(demandaId, session) {
    const demanda = banco.demanda(demandaId);
    if (!demanda) return [404, 'demanda não encontrada'];
    if (demanda.concluidaEm) return [409, 'a demanda já foi concluída'];
    const projeto = projetoDaSessao(session);
    if (!projeto || chave(projeto) !== chave(demanda.projeto)) return [409, 'a demanda é de outro projeto'];
    return null;
  }

  async function ligar(req, res, sessaoId) {
    const corpo = await lerCorpo(req, res);
    if (!corpo) return undefined;
    const session = store.get(sessaoId);
    if (!session || session.status === 'ended') return erro(res, 404, 'sessão não encontrada');
    if (motor.conhece(sessaoId)) return erro(res, 409, 'sessões abertas pelo painel já são da demanda delas');
    if (banco.ligacaoDe(sessaoId)) return erro(res, 409, 'a sessão já está ligada a uma demanda; desligue antes');
    let pedido;
    try {
      pedido = pedidoDeLigar(corpo, sessionName(session));
    } catch (error) {
      return erro(res, 400, error.message);
    }
    // O título da ligação é o nome de agora: a demanda continua mostrando a sessão depois que o store a esquecer.
    const ligacao = { sessaoId, maquina: session.machine ?? MAC_ID, titulo: sessionName(session), ligadaEm: agora() };
    let demandaId = pedido.demandaId;
    if (pedido.nova) {
      const projeto = projetoDaSessao(session);
      if (!projeto) return erro(res, 409, 'cadastre o projeto desta pasta antes');
      const demanda = novaDemanda({ titulo: pedido.nova.titulo, pasta: projectRoot(session.cwd), projeto }, { agora: agora() });
      banco.criarDemandaLigada(demanda, { ...ligacao, demandaId: demanda.id });
      demandaId = demanda.id;
    } else {
      const recusa = conferirDemanda(demandaId, session);
      if (recusa) return erro(res, ...recusa);
      banco.ligar({ ...ligacao, demandaId });
    }
    store.notify();
    log(`sessão de fora ligada pelo painel: ${sessaoId.slice(0, 8)} → demanda ${demandaId.slice(0, 8)}`);
    return sendJson(res, 200, { success: true, data: { demandaId } });
  }

  function desligar(req, res, sessaoId) {
    req.resume();
    const changed = banco.desligar(sessaoId);
    if (changed) {
      store.notify();
      log(`sessão de fora desligada pelo painel: ${sessaoId.slice(0, 8)}`);
    }
    return sendJson(res, 200, { success: true, data: { changed } });
  }

  async function projeto(req, res, url, [, trecho, sufixo]) {
    const post = req.method === 'POST';
    if (post && sufixo !== '/registros' && !isOn('launch')) return erro(res, 403, OFF);
    if (!trecho) return post ? salvar(req, res, null) : lista(res, url);
    const nome = nomeDaRota(trecho);
    if (!nome) return erro(res, 400, 'nome de projeto inválido');
    if (nome.toLowerCase() === SEM_PROJETO && !sufixo) return post ? erro(res, 405, 'método não permitido') : gaveta(res, url);
    const achado = cadastro().find((p) => p.nome.toLowerCase() === nome.toLowerCase());
    if (!achado) return erro(res, 404, 'projeto não encontrado');
    if (sufixo === '/registros') return post ? erro(res, 405, 'método não permitido') : registros(res, achado);
    if (sufixo === '/apagar') return post ? apagar(req, res, achado) : erro(res, 405, 'método não permitido');
    return post ? salvar(req, res, achado) : pagina(res, achado);
  }

  async function ligacao(req, res, [, sessaoId, deDesligar]) {
    if (!SESSION_ID.test(sessaoId)) return erro(res, 400, 'sessão inválida');
    if (!isOn('launch')) return erro(res, 403, OFF);
    return deDesligar ? desligar(req, res, sessaoId) : ligar(req, res, sessaoId);
  }

  /** A página da Demanda: só lê, pede o token, não o Ajuste. */
  function demanda(res, id) {
    const achada = banco.demanda(id);
    if (!achada) return erro(res, 404, 'demanda não encontrada');
    return sendJson(res, 200, {
      success: true,
      data: paginaDaDemanda({
        demanda: achada,
        projeto: cadastro().find((p) => chave(p.nome) === chave(achada.projeto)),
        estado: estadoDe(id),
        sessoesDoMotor: banco.sessoesDaDemanda(id),
        ligacoes: banco.ligacoesDaDemanda(id),
        sessoes: sessoes(),
      }),
    });
  }

  return {
    /** Devolve false quando o caminho não é destas rotas. */
    async handle(req, res, url) {
      const rotaProjeto = url.pathname.match(ROTA_PROJETO);
      const rotaLigacao = req.method === 'POST' ? url.pathname.match(ROTA_LIGACAO) : null;
      const rotaDemanda = req.method === 'GET' ? url.pathname.match(ROTA_DEMANDA) : null;
      if (!(rotaProjeto && ['GET', 'POST'].includes(req.method)) && !rotaLigacao && !rotaDemanda) return false;
      // Resposta dada sem ler o corpo (erro antes da leitura): ele é descartado para a conexão seguir.
      const descartar = () => { if (req.method === 'POST') req.resume(); };
      if (!hasToken(req, url)) {
        descartar();
        erro(res, 401, 'token inválido');
        return true;
      }
      if (!banco) {
        descartar();
        erro(res, 409, 'o motor está desligado');
        return true;
      }
      if (rotaProjeto) await projeto(req, res, url, rotaProjeto);
      else if (rotaDemanda) demanda(res, rotaDemanda[1]);
      else await ligacao(req, res, rotaLigacao);
      descartar();
      return true;
    },
  };
}
