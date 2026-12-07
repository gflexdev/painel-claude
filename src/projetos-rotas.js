// src/projetos-rotas.js
// Rotas dos projetos e das sessões de fora ligadas a uma demanda (spec do PR 4):
//   GET  /api/projetos[?escondidos=1]          a lista agrupada por cliente
//   GET  /api/projetos/<nome>                  a página do projeto
//   GET  /api/projetos/<nome>/registros        os últimos 20 registros do log-job, ou { erro: <motivo> }
//   POST /api/projetos/<nome>                  { cliente } e/ou { escondido }
//   POST /api/ligacoes/<sessaoId>              { demandaId } ou { nova: { titulo } }
//   POST /api/ligacoes/<sessaoId>/desligar
// Todas pedem o token no cabeçalho; as que mudam algo pedem o Ajuste Abrir sessões. Sem banco (motor desligado),
// todas respondem 409. O nome na URL não diferencia maiúsculas.
import { MAC_ID } from './config.js';
import { novaDemanda } from './demandas.js';
import { readBody, sendJson, SESSION_ID } from './http.js';
import { listaDeProjetos, mudancaDoProjeto, nomeDaRota, paginaDoProjeto, pedidoDeLigar } from './projetos.js';
import { projectOf, projectRoot, sessionName } from './state.js';

const MAX_BODY = 16 * 1024;
const MAX_REGISTROS = 20;
const ROTA_PROJETO = /^\/api\/projetos(?:\/([^/]+)(\/registros)?)?$/;
const ROTA_LIGACAO = /^\/api\/ligacoes\/([^/]+)(\/desligar)?$/;
const OFF = 'desligado nos Ajustes';

/**
 * @param {object} deps banco (src/banco.js, ou null com o motor desligado), logJob (src/log-job.js), store, motor,
 *   sessoes() (as do snapshot, decoradas), estadoDe(demandaId), maquinas() (os ids da escolha), isOn(chave),
 *   hasToken(req, url), log(linha) e agora()
 */
export function createProjetosRoutes(deps) {
  const { banco, logJob, store, motor, sessoes, estadoDe, maquinas, isOn, hasToken, log = () => {}, agora = Date.now } = deps;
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
        projetos: banco.projetos(),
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
        estadoDe,
        sessoesDoMotor: banco.sessoesDaDemanda,
        ligacoes: banco.ligacoesDaDemanda,
        entrega: banco.ultimaEntrega,
        contarEntregas: banco.contarEntregas,
        sessoes: sessoes(),
        pastas: banco.pastasVistas(),
        maquinas: maquinas(),
      }),
    });
  }

  /** Separado da página: ela não espera o Railway. O motivo vai à página; a chave nunca sai daqui. */
  async function registros(res, projeto) {
    try {
      return sendJson(res, 200, { success: true, data: { registros: await logJob.registros(projeto.nome, MAX_REGISTROS) } });
    } catch (error) {
      return sendJson(res, 200, { success: true, data: { erro: error.message } });
    }
  }

  async function mudar(req, res, projeto) {
    const corpo = await lerCorpo(req, res);
    if (!corpo) return undefined;
    let mudanca;
    try {
      mudanca = mudancaDoProjeto(corpo);
    } catch (error) {
      return erro(res, 400, error.message);
    }
    banco.mudarProjeto(projeto.nome, mudanca, agora());
    log(`projeto mudado pelo painel: ${projeto.nome} (${Object.keys(mudanca).join(', ')})`);
    return sendJson(res, 200, { success: true, data: { projeto: banco.projeto(projeto.nome) } });
  }

  /** A demanda escolhida, ou o motivo da recusa: [status, texto]. */
  function conferirDemanda(demandaId, session) {
    const demanda = banco.demanda(demandaId);
    if (!demanda) return [404, 'demanda não encontrada'];
    if (demanda.concluidaEm) return [409, 'a demanda já foi concluída'];
    if (demanda.projeto.toLowerCase() !== projectOf(session.cwd).toLowerCase()) return [409, 'a demanda é de outro projeto'];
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
      if (!projectOf(session.cwd)) return erro(res, 409, 'a sessão não está numa pasta de projeto');
      const demanda = novaDemanda({ titulo: pedido.nova.titulo, pasta: projectRoot(session.cwd) }, { agora: agora() });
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

  async function projeto(req, res, url, [, trecho, deRegistros]) {
    if (!trecho) return req.method === 'GET' ? lista(res, url) : erro(res, 405, 'método não permitido');
    const nome = nomeDaRota(trecho);
    if (!nome) return erro(res, 400, 'nome de projeto inválido');
    if (req.method === 'POST' && !deRegistros && !isOn('launch')) return erro(res, 403, OFF);
    const achado = banco.projeto(nome);
    if (!achado) return erro(res, 404, 'projeto não encontrado');
    if (req.method === 'POST') return deRegistros ? erro(res, 405, 'método não permitido') : mudar(req, res, achado);
    return deRegistros ? registros(res, achado) : pagina(res, achado);
  }

  async function ligacao(req, res, [, sessaoId, deDesligar]) {
    if (!SESSION_ID.test(sessaoId)) return erro(res, 400, 'sessão inválida');
    if (!isOn('launch')) return erro(res, 403, OFF);
    return deDesligar ? desligar(req, res, sessaoId) : ligar(req, res, sessaoId);
  }

  return {
    /** Devolve false quando o caminho não é destas rotas. */
    async handle(req, res, url) {
      const rotaProjeto = url.pathname.match(ROTA_PROJETO);
      const rotaLigacao = req.method === 'POST' ? url.pathname.match(ROTA_LIGACAO) : null;
      if (!(rotaProjeto && ['GET', 'POST'].includes(req.method)) && !rotaLigacao) return false;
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
      else await ligacao(req, res, rotaLigacao);
      descartar();
      return true;
    },
  };
}
