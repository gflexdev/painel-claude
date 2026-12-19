// src/projetos-rotas.js
// Rotas dos projetos e das sessões de fora ligadas a uma demanda (specs dos PRs 4 e 6):
//   GET  /api/projetos[?escondidos=1]          a lista agrupada por cliente
//   POST /api/projetos                         cria: { nome, cliente?, pastas, repositorios?, apelidos? }
//   GET  /api/projetos/sem-projeto[?todos=1]   a gaveta: nomes e pastas que não caem em nenhum projeto
//   GET  /api/projetos/<nome>                  a página do projeto
//   GET  /api/projetos/<nome>/registros        os últimos 20 registros do log-job dos nomes do projeto
//   POST /api/projetos/<nome>                  edita: os campos de criar e { escondido }; o que não vem fica
//   POST /api/projetos/<nome>/apagar           tira o projeto; as demandas guardam o nome
//   POST /api/projetos/<nome>/ficha            salva um Bloco da Ficha do projeto (#236): os campos da do cliente e, no
//                                              Repositórios, { repositorios: [{ nome, papel, stack }] }; no Ambientes,
//                                              { ambientes: [{ nome, url }] }
//   POST /api/projetos/<nome>/ficha/tirar      tira um Bloco a mais da Ficha do projeto: { chave }
//   POST /api/projetos/<nome>/analise          abre a Análise da ficha (#248): uma Demanda no modo Análise, no Mac
//   POST /api/projetos/<nome>/ficha/proposta   responde um Bloco da proposta da Análise: { entrega, chave,
//                                              resposta: 'aceitar' | 'descartar', texto? } (texto: Editar e aceitar)
//   POST /api/ligacoes/<sessaoId>              { demandaId } ou { nova: { titulo } }
//   POST /api/ligacoes/<sessaoId>/desligar
//   GET  /api/clientes                         os Clientes (#233), com quantos projetos cada um tem
//   POST /api/clientes                         cria: { nome }
//   GET  /api/clientes/<nome>                  a página do Cliente: ele e os projetos dele
//   POST /api/clientes/<nome>                  renomeia: { nome }; os projetos vão junto
//   POST /api/clientes/<nome>/apagar           tira o Cliente; o que ainda tem projeto é recusado (409)
//   POST /api/clientes/<nome>/ficha            salva um Bloco da Ficha do cliente (#234): { chave?, titulo?, texto?,
//                                              nada?, bancos?, rede? }; sem chave, cria um Bloco a mais
//   POST /api/clientes/<nome>/ficha/tirar      tira um Bloco a mais: { chave }
//   POST /api/clientes/<nome>/analise          abre a Análise da ficha do cliente (#249), que olha os projetos dele
//   POST /api/clientes/<nome>/ficha/proposta   responde um Bloco da proposta, como a do projeto
//   GET  /api/demandas/<id>                    a página da Demanda (#242)
//   GET  /api/demandas/<id>/mapa               o Mapa da demanda (#250), lido do GitHub pelo Mac a cada pedido
//   POST /api/demandas/<id>/spec               liga ou troca a Spec: { spec: 'dono/repo#N' }
//   POST /api/demandas/<id>/branches/<sessaoId>/manter   a branch sem PR mergeado fica no GitHub; a pergunta sai (#247)
//   POST /api/demandas/<id>/branches/<sessaoId>/apagar   a apaga do GitHub pelo `gh` do Mac (a tela confirma antes)
// Todas pedem o token no cabeçalho; as que mudam algo pedem o Ajuste Abrir sessões. Sem banco (motor desligado),
// todas respondem 409. O nome na URL não diferencia maiúsculas.
import { BLOCOS_DO_CLIENTE, BLOCOS_DO_PROJETO, fichaParaVer, pensadosDaFicha } from '../public/blocos.js';
import { cadastroDoCliente, cadastroDoProjeto, SEM_PROJETO } from './cadastro.js';
import { blocosPropostos, respostaAoBloco, salvarNaFicha, tirarDaFicha } from './ficha.js';
import { ROTEIRO_DA_ANALISE_DA_FICHA, ROTEIRO_DA_ANALISE_DO_CLIENTE } from './roteiros.js';
import { MAC_ID } from './config.js';
import { branchesDasFilhas, lerMapa, specDe } from './mapa.js';
import { createBranchesRemotas } from './branch-remota.js';
import { redeDaFicha } from './redes.js';
import { novaDemanda } from './demandas.js';
import { readBody, sendJson, SESSION_ID } from './http.js';
import {
  chave, gavetaSemProjeto, listaDeProjetos, nomeDaRota, nomesDoProjeto, paginaDaDemanda, paginaDoProjeto, pedidoDeLigar, projetoDe,
} from './projetos.js';
import { projectRoot, sessionName } from './state.js';

const MAX_BODY = 16 * 1024;
const MAX_REGISTROS = 20;
const MAX_ACOES = 20;
const ROTA_PROJETO = /^\/api\/projetos(?:\/([^/]+)(\/registros|\/apagar|\/ficha|\/ficha\/tirar|\/ficha\/proposta|\/analise)?)?$/;
const ROTA_LIGACAO = /^\/api\/ligacoes\/([^/]+)(\/desligar)?$/;
const ROTA_CLIENTE = /^\/api\/clientes(?:\/([^/]+)(\/apagar|\/ficha|\/ficha\/tirar|\/ficha\/proposta|\/analise)?)?$/;
const ROTA_DEMANDA = /^\/api\/demandas\/([\w-]{1,80})(\/mapa|\/spec|\/branches\/([\w-]{1,80})\/(manter|apagar))?$/;
const OFF = 'desligado nos Ajustes';

/**
 * @param {object} deps banco (src/banco.js, ou null com o motor desligado), cadastro() (a cópia em memória de
 *   banco.cadastro()), aoMudarCadastro() (relê a cópia e avisa o store), logJob (src/log-job.js), store, motor,
 *   sessoes() (as do snapshot, decoradas), estadoDe(demandaId), maquinas() (os ids da escolha), redes() (os nomes das
 *   redes dos Ajustes, que o Bloco Rede e acesso oferece), run (o runner da Carga: o `gh` do Mac lê o Mapa),
 *   abrirDemanda (src/actions.js, a Análise da ficha), isOn(chave), hasToken(req, url), log(linha) e agora()
 */
export function createProjetosRoutes(deps) {
  const {
    banco, cadastro, aoMudarCadastro, logJob, store, motor, sessoes, estadoDe, maquinas, redes = () => [], run, abrirDemanda, isOn, hasToken,
    log = () => {}, agora = Date.now,
  } = deps;
  const branchesRemotas = createBranchesRemotas({ run });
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

  const nomesDosClientes = () => banco.clientes().map((c) => c.nome);

  function lista(res, url) {
    const dados = listaDeProjetos({
      clientes: nomesDosClientes(),
      projetos: cadastro(),
      abertas: banco.demandasAbertas(),
      estadoDe,
      sessoes: sessoes(),
      atividade: banco.ultimaAtividadePorProjeto(),
      mostrarEscondidos: url.searchParams.get('escondidos') === '1',
    });
    const grupos = dados.grupos.map((g) => {
      if (!g.cliente) return g;
      const blocos = banco.fichaDoCliente(g.cliente);
      return { ...g, fichaPensados: pensadosDaFicha(blocos, BLOCOS_DO_CLIENTE), rede: redeDaFicha(blocos) };
    });
    return sendJson(res, 200, { success: true, data: { ...dados, grupos } });
  }

  const fichaDoProjeto = (projeto, blocos = banco.fichaDoProjeto(projeto.nome)) => fichaParaVer(blocos, BLOCOS_DO_PROJETO, projeto.repositorios);

  /**
   * A página, com a Ficha do projeto, a do Cliente dele (só de leitura aqui; null sem Cliente) e o aviso de projeto sem
   * pasta no Mac do painel, onde a Sessão principal abre (ADR 0014): aviso, não bloqueio.
   */
  function pagina(res, projeto) {
    return sendJson(res, 200, {
      success: true,
      data: {
        ...paginaDoProjeto({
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
        ficha: fichaDoProjeto(projeto),
        analise: analiseDoProjeto(projeto),
        fichaDoCliente: projeto.cliente ? fichaParaVer(banco.fichaDoCliente(projeto.cliente), BLOCOS_DO_CLIENTE) : null,
        semPastaNoMac: !projeto.pastas[MAC_ID],
      },
    });
  }

  // ---------- A Análise da ficha (#248) ----------

  /**
   * A Análise da ficha (a mais nova do projeto ou do Cliente), para o bloco Fichas e a subpágina: o estado da Demanda, a
   * sessão (o "Ver no Detalhe") e a proposta, se ela já entregou. null sem Análise.
   */
  function analiseDaFicha(demanda) {
    if (!demanda) return null;
    const entrega = banco.ultimaEntrega(demanda.id);
    const sessao = banco.sessoesDaDemanda(demanda.id).at(-1);
    return {
      demandaId: demanda.id,
      concluida: Boolean(demanda.concluidaEm),
      estado: estadoDe(demanda.id),
      sessaoId: sessao?.id ?? null,
      abertaEm: sessao?.abertaEm ?? demanda.criadaEm,
      proposta: entrega?.ficha ? { id: entrega.id, criadaEm: entrega.criadaEm, respondidaEm: entrega.respondidaEm, ...entrega.ficha } : null,
    };
  }

  const analiseDoProjeto = (projeto) => analiseDaFicha(banco.demandasDoProjeto(projeto.nome).find((d) => d.ficha === 'projeto'));
  const analiseDoCliente = (cliente) => analiseDaFicha(banco.analisesDoCliente(cliente.nome)[0]);
  const repositoriosDe = (projeto) => (projeto.repositorios.length ? projeto.repositorios.join(', ') : 'nenhum (a própria pasta é o repositório)');

  /** O primeiro pedido da Análise: o que o painel sabe e a sessão não acharia sozinha (o Roteiro diz o resto). */
  const pedidoDaAnalise = (projeto) => [
    `Analise o projeto ${projeto.nome}${projeto.cliente ? ` (Cliente ${projeto.cliente})` : ''} e proponha a Ficha do projeto, Bloco a Bloco.`,
    `Repositórios cadastrados: ${repositoriosDe(projeto)}.`,
  ].join(' ');
  /** O do Cliente (#249): os projetos dele, cada um com a pasta no Mac, onde a sessão os lê. */
  const pedidoDaAnaliseDoCliente = (cliente, projetos) => [
    `Analise o Cliente ${cliente.nome} e proponha a Ficha do cliente, Bloco a Bloco, olhando os projetos dele:`,
    ...projetos.map((p) => `- ${p.nome}: ${p.pastas[MAC_ID] ? `${p.pastas[MAC_ID]} (repositórios: ${repositoriosDe(p)})` : 'sem pasta no Mac, não dá para ler'}`),
  ].join('\n');

  /** A Análise da Ficha do projeto (#248), na pasta dele no Mac. */
  function analisar(req, res, projeto) {
    req.resume();
    const pasta = projeto.pastas[MAC_ID];
    if (!pasta) return erro(res, 409, 'o projeto não tem pasta no Mac do painel, onde a Análise roda: cadastre a pasta antes');
    return abrirAnalise(res, {
      pasta, projeto: projeto.nome, ficha: 'projeto', pedido: pedidoDaAnalise(projeto), roteiro: ROTEIRO_DA_ANALISE_DA_FICHA,
    }, () => banco.demandasDoProjeto(projeto.nome).filter((d) => d.ficha === 'projeto'), projeto.nome);
  }

  /**
   * A do Cliente (#249): a Demanda é do Cliente, não de um projeto, e abre na pasta do primeiro projeto dele com pasta
   * no Mac; o pedido lista as pastas de todos.
   * shortcut: a sessão vira "aberta" no projeto da pasta em que abre; abrir numa pasta-mãe dos projetos se isso confundir.
   */
  function analisarCliente(req, res, cliente) {
    req.resume();
    const projetos = projetosDoCliente(cliente.nome);
    const pasta = projetos.map((p) => p.pastas[MAC_ID]).find(Boolean);
    if (!pasta) return erro(res, 409, 'nenhum projeto deste Cliente tem pasta no Mac do painel, onde a Análise roda: cadastre a pasta de um deles antes');
    return abrirAnalise(res, {
      pasta, projeto: '', cliente: cliente.nome, ficha: 'cliente', pedido: pedidoDaAnaliseDoCliente(cliente, projetos), roteiro: ROTEIRO_DA_ANALISE_DO_CLIENTE,
    }, () => banco.analisesDoCliente(cliente.nome), `Cliente ${cliente.nome}`);
  }

  /**
   * Abre a Análise da ficha no Mac do painel, onde a Sessão principal roda (ADR 0014), e conclui a anterior ainda
   * aberta (`anteriores()`, as Análises da mesma Ficha): a página mostra uma só, a mais nova. A sessão só lê (a trava do
   * modo Análise) e entrega pelo tipo ficha. `daDemanda`: a pasta, de quem ela é, o pedido e o Roteiro; `de`, para o log.
   */
  async function abrirAnalise(res, daDemanda, anteriores, de) {
    let aberta;
    try {
      aberta = await abrirDemanda({ titulo: 'Análise da ficha', ...daDemanda, maquina: MAC_ID, modelo: 'opus', modo: 'analise' });
    } catch (error) {
      return erro(res, error.status ?? 502, error.message);
    }
    anteriores().filter((d) => !d.concluidaEm && d.id !== aberta.demandaId).forEach((d) => motor.concluir(d.id));
    log(`Análise da ficha aberta pelo painel: ${de} (demanda ${aberta.demandaId.slice(0, 8)})`);
    return sendJson(res, 200, { success: true, data: aberta });
  }

  /**
   * Um Bloco da proposta: aceito (com o texto proposto ou o editado) grava na Ficha pelas regras de sempre, teto
   * incluído; descartado não grava nada. Quando todo Bloco proposto teve resposta, a entrega fica respondida e a
   * Demanda sai da sua vez.
   */
  async function responderProposta(req, res, { daqui, ficha: { blocos: gravados, fixos, dados, gravar }, de, depois }) {
    const corpo = await lerCorpo(req, res);
    if (!corpo) return undefined;
    const entrega = Number.isInteger(corpo.entrega) ? banco.entrega(corpo.entrega) : null;
    const demanda = entrega && banco.demanda(entrega.demandaId);
    if (!entrega?.ficha || !demanda || !daqui(demanda)) return erro(res, 404, 'proposta não encontrada');
    if (entrega.respondidaEm) return erro(res, 409, 'a proposta já foi respondida');
    let resposta;
    let blocos = null;
    try {
      resposta = respostaAoBloco(entrega.ficha, corpo, gravados.find((b) => b.chave === corpo.chave));
      if (resposta.bloco) blocos = salvarNaFicha(gravados, resposta.bloco, fixos, dados);
    } catch (error) {
      return erro(res, error.status ?? 400, error.message);
    }
    if (blocos) gravar(blocos);
    const proposta = { ...entrega.ficha, respostas: { ...entrega.ficha.respostas, [corpo.chave]: { resposta: resposta.resposta, em: agora() } } };
    banco.gravarProposta(entrega.id, proposta);
    if (blocosPropostos(proposta).every((b) => proposta.respostas[b.chave])) banco.responderEntregaPorId(entrega.id, agora());
    store.notify();
    log(`proposta da Análise da ficha: ${de}, ${corpo.chave} ${resposta.resposta}`);
    return sendJson(res, 200, { success: true, data: depois() });
  }
  const responderDoProjeto = (req, res, projeto) => responderProposta(req, res, {
    daqui: (d) => d.ficha === 'projeto' && chave(d.projeto) === chave(projeto.nome),
    ficha: fichaDoProjetoParaMudar(projeto),
    de: projeto.nome,
    depois: () => ({ ficha: fichaDoProjeto(projeto), analise: analiseDoProjeto(projeto) }),
  });
  const responderDoCliente = (req, res, cliente) => responderProposta(req, res, {
    daqui: (d) => d.ficha === 'cliente' && chave(d.cliente) === chave(cliente.nome),
    ficha: fichaDoClienteParaMudar(cliente),
    de: `Cliente ${cliente.nome}`,
    depois: () => ({ ficha: fichaParaVer(banco.fichaDoCliente(cliente.nome), BLOCOS_DO_CLIENTE), analise: analiseDoCliente(cliente) }),
  });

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
      cadastro: cadastro(), clientes: nomesDosClientes(), nomesDoLogJob, pastas: banco.pastasVistas(), sessoes: sessoes(), agora: agora(),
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
      novo = cadastroDoProjeto(corpo, atual, cadastro(), maquinas(), banco.clientes());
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

  // ---------- Clientes (#233) ----------

  const projetosDoCliente = (nome) => cadastro().filter((p) => chave(p.cliente) === chave(nome));

  function listaDeClientes(res) {
    const clientes = banco.clientes().map(({ nome }) => ({ nome, projetos: projetosDoCliente(nome).length }));
    return sendJson(res, 200, { success: true, data: { clientes } });
  }

  /** A página: o Cliente e as linhas dos projetos dele (os escondidos também, marcados), como na lista. */
  function paginaDoCliente(res, cliente) {
    const { grupos } = listaDeProjetos({
      clientes: [cliente.nome], projetos: projetosDoCliente(cliente.nome), abertas: banco.demandasAbertas(), estadoDe,
      sessoes: sessoes(), atividade: banco.ultimaAtividadePorProjeto(), mostrarEscondidos: true,
    });
    const ficha = fichaParaVer(banco.fichaDoCliente(cliente.nome), BLOCOS_DO_CLIENTE);
    return sendJson(res, 200, { success: true, data: { cliente, projetos: grupos[0].projetos, ficha, redes: redes(), analise: analiseDoCliente(cliente) } });
  }

  /** Criar (atual null) e renomear; renomear muda o cliente dos projetos, e a cópia em memória é relida. */
  async function salvarCliente(req, res, atual) {
    const corpo = await lerCorpo(req, res);
    if (!corpo) return undefined;
    let nome;
    try {
      nome = cadastroDoCliente(corpo, atual, banco.clientes());
    } catch (error) {
      return erro(res, 400, error.message);
    }
    try {
      banco.salvarCliente(atual?.nome ?? null, nome, agora());
    } catch (error) {
      log(`cliente não salvo: ${error.message}`);
      return erro(res, 409, 'outro pedido mudou os Clientes agora; tente de novo');
    }
    if (atual) aoMudarCadastro();
    log(atual ? `cliente renomeado pelo painel: ${atual.nome} → ${nome}` : `cliente criado pelo painel: ${nome}`);
    return sendJson(res, 200, { success: true, data: { cliente: banco.cliente(nome) } });
  }

  function apagarCliente(req, res, cliente) {
    req.resume();
    const dele = projetosDoCliente(cliente.nome);
    if (dele.length) {
      return erro(res, 409, `o Cliente "${cliente.nome}" ainda tem projetos (${dele.map((p) => p.nome).join(', ')}): troque o Cliente deles antes de apagar`);
    }
    // A conta acima vem da cópia em memória; o banco confere de novo e não apaga quem ganhou projeto no meio.
    if (!banco.apagarCliente(cliente.nome)) return erro(res, 409, 'outro pedido mudou os Clientes agora; tente de novo');
    // A Análise aberta dele (#249) acaba junto: senão voltaria num Cliente novo de mesmo nome.
    banco.analisesDoCliente(cliente.nome).filter((d) => !d.concluidaEm).forEach((d) => motor.concluir(d.id));
    log(`cliente apagado pelo painel: ${cliente.nome}`);
    return sendJson(res, 200, { success: true, data: { apagado: cliente.nome } });
  }

  /**
   * Um Bloco de uma Ficha (do cliente, #234, ou do projeto, #236): a resposta traz a Ficha inteira de novo, para a
   * página e o teto.
   * @param {{ blocos: object[], fixos: object[], dados?: { repositorios?: string[], redes?: string[] },
   *   gravar: (blocos: object[]) => void }} ficha dados: o que salvarNaFicha confere (os repositórios do projeto, as
   *   redes dos Ajustes)
   */
  async function mudarFicha(req, res, { blocos: gravados, fixos, dados = {}, gravar }, mudar) {
    const corpo = await lerCorpo(req, res);
    if (!corpo) return undefined;
    let blocos;
    try {
      blocos = mudar(gravados, corpo, fixos, dados);
    } catch (error) {
      return erro(res, 400, error.message);
    }
    gravar(blocos);
    return sendJson(res, 200, { success: true, data: { ficha: fichaParaVer(blocos, fixos, dados.repositorios) } });
  }

  const fichaDoClienteParaMudar = (cliente) => ({
    blocos: banco.fichaDoCliente(cliente.nome), fixos: BLOCOS_DO_CLIENTE, dados: { redes: redes() },
    gravar: (blocos) => banco.salvarFichaDoCliente(cliente.nome, blocos, agora()),
  });
  const fichaDoProjetoParaMudar = (projeto) => ({
    blocos: banco.fichaDoProjeto(projeto.nome), fixos: BLOCOS_DO_PROJETO, dados: { repositorios: projeto.repositorios },
    gravar: (blocos) => banco.salvarFichaDoProjeto(projeto.nome, blocos, agora()),
  });

  async function rotaDoCliente(req, res, [, trecho, sufixo]) {
    const post = req.method === 'POST';
    if (post && !isOn('launch')) return erro(res, 403, OFF);
    if (!trecho) return post ? salvarCliente(req, res, null) : listaDeClientes(res);
    const nome = nomeDaRota(trecho);
    if (!nome) return erro(res, 400, 'nome de Cliente inválido');
    const achado = banco.clientes().find((c) => chave(c.nome) === chave(nome));
    if (!achado) return erro(res, 404, 'Cliente não encontrado');
    if (sufixo && !post) return erro(res, 405, 'método não permitido');
    if (sufixo === '/ficha') return mudarFicha(req, res, fichaDoClienteParaMudar(achado), salvarNaFicha);
    if (sufixo === '/ficha/tirar') return mudarFicha(req, res, fichaDoClienteParaMudar(achado), tirarDaFicha);
    if (sufixo === '/ficha/proposta') return responderDoCliente(req, res, achado);
    if (sufixo === '/analise') return analisarCliente(req, res, achado);
    if (sufixo) return apagarCliente(req, res, achado);
    return post ? salvarCliente(req, res, achado) : paginaDoCliente(res, achado);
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
    if (sufixo === '/ficha') return post ? mudarFicha(req, res, fichaDoProjetoParaMudar(achado), salvarNaFicha) : erro(res, 405, 'método não permitido');
    if (sufixo === '/ficha/tirar') return post ? mudarFicha(req, res, fichaDoProjetoParaMudar(achado), tirarDaFicha) : erro(res, 405, 'método não permitido');
    if (sufixo === '/ficha/proposta') return post ? responderDoProjeto(req, res, achado) : erro(res, 405, 'método não permitido');
    if (sufixo === '/analise') return post ? analisar(req, res, achado) : erro(res, 405, 'método não permitido');
    return post ? salvar(req, res, achado) : pagina(res, achado);
  }

  async function ligacao(req, res, [, sessaoId, deDesligar]) {
    if (!SESSION_ID.test(sessaoId)) return erro(res, 400, 'sessão inválida');
    if (!isOn('launch')) return erro(res, 403, OFF);
    return deDesligar ? desligar(req, res, sessaoId) : ligar(req, res, sessaoId);
  }

  /** A página da Demanda: só lê, pede o token, não o Ajuste. */
  function demanda(res, achada) {
    const { id } = achada;
    return sendJson(res, 200, {
      success: true,
      data: paginaDaDemanda({
        demanda: achada,
        projeto: cadastro().find((p) => chave(p.nome) === chave(achada.projeto)),
        estado: estadoDe(id),
        sessoesDoMotor: banco.sessoesDaDemanda(id),
        ligacoes: banco.ligacoesDaDemanda(id),
        sessoes: sessoes(),
        cartaoDe: (sessaoId) => motor.cartaoDaFilha(sessaoId),
      }),
    });
  }

  /**
   * O Mapa da demanda: lido do GitHub a cada pedido, nunca guardado, com o PR da branch da filha de cada Ticket (#251).
   * A falha (Spec inacessível, gh sem login) é 502 com o motivo.
   */
  async function mapa(res, achada) {
    if (!achada.spec) return sendJson(res, 200, { success: true, data: { spec: null, tickets: [], lidoEm: null } });
    try {
      const branches = branchesDasFilhas(banco.sessoesDaDemanda(achada.id));
      return sendJson(res, 200, { success: true, data: { ...(await lerMapa({ run, spec: achada.spec, branches })), lidoEm: agora() } });
    } catch (error) {
      return erro(res, 502, error.message);
    }
  }

  async function ligarSpec(req, res, achada) {
    if (!isOn('launch')) return erro(res, 403, OFF);
    const corpo = await lerCorpo(req, res);
    if (!corpo) return undefined;
    let spec;
    try {
      spec = specDe(corpo.spec);
      if (!spec) throw new Error('escreva a issue da Spec, no formato dono/repo#N');
    } catch (error) {
      return erro(res, 400, error.message);
    }
    banco.ligarSpec(achada.id, spec);
    log(`Spec ${spec} ligada à demanda ${achada.id.slice(0, 8)}`);
    return sendJson(res, 200, { success: true, data: { spec } });
  }

  /** O que cada resposta grava na branch remota (#247). */
  const RESPOSTA_DA_BRANCH = Object.freeze({ manter: 'mantida', apagar: 'apagada' });

  /**
   * A resposta à pergunta da branch sem PR mergeado: Manter só grava. Apagar relê a branch no GitHub antes: mergeada
   * nesse meio tempo, sai; sumida, fica 'fora'; com a ponta mudada desde a pergunta (outra Máquina subiu), não apaga, e
   * a pergunta passa a mostrar o que há agora.
   */
  async function responderBranch(res, achada, sessaoId, acao) {
    if (!isOn('launch')) return erro(res, 403, OFF);
    const sessao = banco.sessao(sessaoId);
    if (sessao?.demandaId !== achada.id) return erro(res, 404, 'sessão não encontrada nesta demanda');
    if (sessao.remota !== 'pergunta') return erro(res, 409, 'esta branch não espera a sua resposta');
    let remota = RESPOSTA_DA_BRANCH[acao];
    if (acao === 'apagar') {
      try {
        const lida = await branchesRemotas.ler(sessao);
        if (!lida.existe) remota = 'fora';
        else if (!lida.mergeada && lida.info.oid !== sessao.remotaInfo?.oid) {
          banco.gravarRemota(sessaoId, 'pergunta', lida.info);
          return erro(res, 409, 'a branch mudou no GitHub depois da pergunta; confira de novo antes de apagar');
        } else await branchesRemotas.apagar(sessao);
      } catch (error) {
        return erro(res, 502, error.message);
      }
    }
    banco.gravarRemota(sessaoId, remota, sessao.remotaInfo);
    log(`branch ${sessao.branch} ${remota === 'mantida' ? 'mantida no GitHub' : 'apagada do GitHub'} pelo dono (demanda ${achada.id.slice(0, 8)})`);
    return sendJson(res, 200, { success: true, data: { remota } });
  }

  /**
   * As rotas da Demanda: a página e o Mapa só leem (pedem o token, não o Ajuste); ligar a Spec e responder a pergunta
   * de uma branch pedem o Abrir sessões.
   */
  async function rotaDaDemanda(req, res, [, id, sufixo, sessaoId, acao]) {
    const post = req.method === 'POST';
    if (post !== (sufixo === '/spec' || Boolean(acao))) return erro(res, 405, 'método não permitido');
    const achada = banco.demanda(id);
    if (!achada) return erro(res, 404, 'demanda não encontrada');
    if (acao) return responderBranch(res, achada, sessaoId, acao);
    if (sufixo === '/spec') return ligarSpec(req, res, achada);
    if (sufixo === '/mapa') return mapa(res, achada);
    return demanda(res, achada);
  }

  return {
    /** Devolve false quando o caminho não é destas rotas. */
    async handle(req, res, url) {
      const metodoAceito = ['GET', 'POST'].includes(req.method);
      const rotaProjeto = metodoAceito ? url.pathname.match(ROTA_PROJETO) : null;
      const rotaCliente = metodoAceito ? url.pathname.match(ROTA_CLIENTE) : null;
      const rotaLigacao = req.method === 'POST' ? url.pathname.match(ROTA_LIGACAO) : null;
      const rotaDemanda = metodoAceito ? url.pathname.match(ROTA_DEMANDA) : null;
      if (!rotaProjeto && !rotaCliente && !rotaLigacao && !rotaDemanda) return false;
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
      else if (rotaCliente) await rotaDoCliente(req, res, rotaCliente);
      else if (rotaDemanda) await rotaDaDemanda(req, res, rotaDemanda);
      else await ligacao(req, res, rotaLigacao);
      descartar();
      return true;
    },
  };
}
