// src/mesa-rotas.js
// Rotas da Mesa (spec do PR 8, 3.6):
//   GET  /api/mesa                     as raias com a última leitura, as máquinas com clone, o login e o plugin do Mac
//   POST /api/mesa/medir               { raia? , velhas? }: põe na fila; sem raia, todas; velhas, as de mais de 2 min
//   GET  /api/mesa/ficha/<raia>/<pr>   flow.sh --json --pr N no clone do Mac, guardado por 60 s
//   GET  /api/mesa/pipeline/<raia>/<pr>  as execuções do Pipeline de cada PR da Ficha e, com o token do Woodpecker, os
//                                      passos e o log do passo que falhou (src/woodpecker.js); a Ação aberta e a Ficha leem
//   GET  /api/mesa/pr/<pr>             a busca fora da Mesa: flow.sh em cada raia, uma por vez
//   GET  /api/mesa/train/<raia>/<caixa>[?desde=ms]  o plano da Train de staging ou production, com o Pipeline em curso
//   GET  /api/mesa/repositorios        as raias candidatas com pasta no Mac, a topologia e as chaves
//   POST /api/mesa/chaves              { projeto, repositorio, na_mesa?, vigiado?, auto?, ordem? }
//   POST /api/mesa/acao                { raia, acao, caixa?, prs?, maquina?, alvo?, aparelho? }: o ▶ (PR 9, src/mesa-acoes.js)
//                                      e os descartes (descartar_rascunho com prs, descartar_registro com o alvo: o id do
//                                      passo); as Ações devolvem `acoes`, com o selo, e o pedido igual dá 409 com `acao`
//   GET  /api/mesa/acoes?raia=&ate=    o Andamento da raia e, com `ate` (ms), o histórico: as Ações encerradas antes
//                                      dele, 20 por vez, e `proximo` (o `ate` da página seguinte, `<ms>:<id>`, ou null) (#127)
//   GET  /api/mesa/acao/<id>           a Ação aberta: o esperado, o que o Dev-flow mostra, o contexto e o histórico
//   POST /api/mesa/acao/<id>/cancelar  a Ação que aguarda
//   POST /api/mesa/acao/<id>/refazer   { aparelho? }: tentar de novo a Divergência (a Ação nova, ligada)
//   POST /api/mesa/acao/<id>/resolver  { nota }: dar a Divergência por resolvida; sem nota, 400
//   POST /api/mesa/acao/<id>/investigar  abre (ou devolve, se já aberta) a sessão de Investigação da Divergência no Mac:
//                                      { sessionId } (spec-investigar-divergencia, 2)
//   POST /api/mesa/decisao             { raia, pr, decisao, aparelho? }: o review pronto, decidido pela linha (vai à sessão
//                                      do review e vira a Ação publicar_review ou descartar_rascunho)
// Todas pedem o token. As que rodam script ou mudam algo pedem também o Ajuste Abrir sessões (launch); o GET /api/mesa
// não pede, e por isso sem o launch não devolve caminho de máquina. <raia> é o id de uma raia da Mesa e <pr> só dígitos:
// o resto é recusado com 400 antes de chegar a qualquer script.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { readBody, sendJson } from './http.js';
import { ACOES, DECISOES, numeroDaChange } from './mesa-acoes.js';
import { pipelineDaFicha } from './mesa-plugin.js';
import { raiaPeloId, raiasCandidatas, repositorioValido } from './mesa-raias.js';
import { chave, nomeDaRota } from './projetos.js';

const MAX_BODY = 4 * 1024;
const ROTA = /^\/api\/mesa(?:\/(medir|repositorios|chaves|acao|acoes|decisao)|\/(ficha|pipeline)\/([^/]+)\/([^/]+)|\/pr\/([^/]+)|\/train\/([^/]+)\/([^/]+)|\/acao\/([^/]+?)(?:\/(cancelar|refazer|resolver|investigar))?)?$/;
const PR = /^\d{1,7}$/;
const POST = new Set(['medir', 'chaves', 'acao', 'decisao']);
const CAIXAS = new Set(['revisar', 'staging', 'validacao', 'production']);
const ID = /^[\w-]{1,80}$/;
const AMBIENTE_DA_CAIXA = { staging: 'staging', production: 'production' };
const MAX_PRS = 100;
const MAX_NOTA = 1000;
const numeroDePr = (n) => Number.isInteger(n) && n > 0 && n <= 9_999_999;
const OFF = 'desligado nos Ajustes';
const STATUS_DO_ERRO = { 'sem-clone': 409, 'sem-plugin': 409, recusa: 404 };
/** A busca no Dev-flow para de começar raias novas depois disto; as que ficaram voltam como falha `tempo`. */
const TETO_DA_BUSCA_MS = 60_000;

/** O clone do Mac tem a topologia do Dev-flow? É o que põe o repositório no bloco Dev-flow e no "+ repositório". */
export const temTopologiaNoMac = (clone) => existsSync(join(clone, '.claude', 'flow', 'topology.json'));

/**
 * @param {object} deps banco, cadastro() (a cópia em memória), raias() (raiasDaMesa), medicao (src/mesa-medicao.js),
 *   maquinas() (as da escolha), corDe(projeto), temTopologia(clone), aoMudarChaves(), isOn(chave), hasToken(req, url),
 *   mesaAcoes (src/mesa-acoes.js; null sem banco), motorDisponivel()
 */
export function createMesaRoutes(deps) {
  const {
    banco, cadastro, raias, medicao, maquinas, corDe, temTopologia = temTopologiaNoMac, aoMudarChaves, isOn, hasToken,
    mesaAcoes = null, motorDisponivel = () => false, woodpecker = null,
  } = deps;
  const erro = (res, status, texto, extra = {}) => sendJson(res, status, { success: false, error: texto, ...extra });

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

  /** O id da raia do trecho da URL, ou null (encoding torto, nome comprido, raia fora da Mesa). */
  const raiaDaRota = (trecho) => {
    const nome = nomeDaRota(trecho);
    return nome ? raiaPeloId(raias(), nome) : null;
  };

  function mesa(res) {
    const launch = isOn('launch');
    const semCaminho = (s) => ({ ...s, caminho: launch ? s.caminho : null });
    const plugin = medicao.plugin();
    return sendJson(res, 200, {
      success: true,
      data: {
        plugin: plugin ?? null,
        pluginProcurado: plugin !== undefined,
        podeMedir: launch,
        podeAgir: launch && Boolean(mesaAcoes) && motorDisponivel(),
        // Com o token do Woodpecker, a gaveta mostra o Reexecutar (#126); o token mesmo nunca sai daqui.
        woodpecker: Boolean(woodpecker?.configurado()),
        maquinas: maquinas().map(({ id, nome }) => ({ id, nome })),
        logins: Object.fromEntries(Object.entries(medicao.logins()).map(([id, l]) => [id, { estado: l.estado, login: l.login }])),
        raias: raias().map((r) => {
          const estado = medicao.estado(r.id);
          return {
            id: r.id, nome: r.nome, projeto: r.projeto, repositorio: r.repositorio, cor: corDe(r.projeto), vigiado: r.vigiado, auto: r.auto, ordem: r.ordem,
            // As máquinas com pasta cadastrada no projeto (só os ids, sem caminho): o ▶ review escolhe entre elas.
            clones: Object.keys(r.clones),
            ...estado, semClone: estado.semClone.map(semCaminho),
            // As Ações ativas (spec da Mesa com Ações, 3.9): o Andamento e o selo no lugar do ▶.
            andamento: mesaAcoes?.andamentoDaRaia(r) ?? [],
            // As validadas que a leitura ainda não alcançou: a linha da Change segue a Ação, não a leitura velha. Os passos
            // ainda não lidos (a leitura veio do disco) não contam: com 0 no corte, vinha o histórico todo da raia.
            recentes: mesaAcoes?.recentesDaRaia(r, Math.min(...[estado.leitura?.em, estado.passosEm].filter(Boolean))) ?? [],
          };
        }),
      },
    });
  }

  async function medir(req, res) {
    const corpo = await lerCorpo(req, res);
    if (!corpo) return undefined;
    if (corpo.velhas === true) {
      medicao.pedirVelhas();
      return sendJson(res, 200, { success: true, data: { pedidas: null } });
    }
    if (corpo.raia !== undefined && (typeof corpo.raia !== 'string' || !raiaPeloId(raias(), corpo.raia))) {
      return erro(res, 400, 'a raia não está na Mesa');
    }
    return sendJson(res, 200, { success: true, data: { pedidas: medicao.pedir(corpo.raia ?? null) } });
  }

  async function ficha(res, raia, pr) {
    try {
      return sendJson(res, 200, { success: true, data: await medicao.ficha(raia.id, Number(pr)) });
    } catch (error) {
      return erro(res, STATUS_DO_ERRO[error.tipo] ?? 502, error.message, { tipo: error.tipo ?? 'falha' });
    }
  }

  /**
   * O Pipeline de cada PR da Ficha que tem execução: o status e o link, e os passos do Woodpecker quando há token. A
   * `caixa` de cada PR é a de publicação onde a Change está, quando ele é o PR do ambiente dela: o Reexecutar (#126).
   */
  async function pipeline(res, raia, pr) {
    try {
      const change = Number(pr);
      const dados = await medicao.ficha(raia.id, change);
      const configurado = Boolean(woodpecker?.configurado());
      const grupos = medicao.estado(raia.id).leitura?.grupos ?? {};
      const naCaixa = (g, campo) => (grupos[g] ?? []).find((l) => numeroDaChange(l) === change)?.[campo];
      const caixaDo = (n) => (naCaixa('publicarHml', 'hml') === n ? 'staging' : naCaixa('publicarProd', 'prod') === n ? 'production' : null);
      const prs = await Promise.all((dados.obs?.prs ?? []).map(async (p) => {
        const { execucoes } = pipelineDaFicha(dados, p.number);
        if (!execucoes.length) return null;
        // As execuções de um PR são workflows do mesmo Pipeline: uma leitura traz todos.
        const url = execucoes.find((e) => e.url)?.url;
        return { pr: p.number, base: p.base ?? null, caixa: caixaDo(p.number), execucoes, detalhe: configurado && url ? await woodpecker.pipeline(url) : null };
      }));
      return sendJson(res, 200, { success: true, data: { configurado, change, prs: prs.filter(Boolean) } });
    } catch (error) {
      return erro(res, STATUS_DO_ERRO[error.tipo] ?? 502, error.message, { tipo: error.tipo ?? 'falha' });
    }
  }

  async function train(res, raiaCrua, caixa, desde) {
    const raia = raiaDaRota(raiaCrua);
    if (!raia) return erro(res, 400, 'a raia não está na Mesa');
    const ambiente = Object.hasOwn(AMBIENTE_DA_CAIXA, caixa) ? AMBIENTE_DA_CAIXA[caixa] : null;
    if (!ambiente) return erro(res, 400, 'a caixa não tem Train');
    if (desde !== null && !/^\d{1,15}$/.test(desde)) return erro(res, 400, 'desde inválido');
    try {
      return sendJson(res, 200, { success: true, data: await medicao.train(raia.id, ambiente, desde === null ? null : Number(desde)) });
    } catch (error) {
      return erro(res, STATUS_DO_ERRO[error.tipo] ?? 502, error.message, { tipo: error.tipo ?? 'falha' });
    }
  }

  /** Uma raia por vez, para não abrir N clientes do Dev-flow juntos. O número se repete entre repositórios. */
  async function porPr(res, pr) {
    const achados = [];
    const falhas = [];
    // shortcut: o teto só impede começar a próxima raia; uma lenta ainda leva o tempo dela (60 s). Se pesar, rodar em paralelo.
    const fim = Date.now() + TETO_DA_BUSCA_MS;
    for (const raia of raias()) {
      if (Date.now() > fim) {
        falhas.push({ raia: raia.id, tipo: 'tempo' });
        continue;
      }
      try {
        achados.push({ raia: raia.id, nome: raia.nome, ficha: await medicao.ficha(raia.id, Number(pr)) });
      } catch (error) {
        falhas.push({ raia: raia.id, tipo: error.tipo ?? 'falha' });
      }
    }
    return sendJson(res, 200, { success: true, data: { achados, falhas } });
  }

  /**
   * O erro das ações: o `status` que elas dão, ou 502; o pedido igual a uma Ação em curso leva a Ação que segura, e o
   * que pede nota leva `tipo: 'nota'` (a tela abre o campo).
   */
  const erroDaAcao = (res, error) => erro(res, error.status ?? 502, error.message, {
    ...(error.acao ? { acao: error.acao } : {}), ...(error.tipo === 'nota' ? { tipo: 'nota' } : {}),
  });

  /** O corpo do ▶, conferido aqui: nada torto chega à medição nem ao motor. */
  function corpoDaAcao(corpo) {
    if (typeof corpo.raia !== 'string' || !raiaPeloId(raias(), corpo.raia)) return 'a raia não está na Mesa';
    if (!ACOES.includes(corpo.acao)) return 'ação desconhecida';
    if (corpo.caixa !== undefined && !CAIXAS.has(corpo.caixa)) return 'caixa inválida';
    if (corpo.prs !== undefined && (!Array.isArray(corpo.prs) || corpo.prs.length > MAX_PRS || !corpo.prs.every(numeroDePr))) return 'números de PR inválidos';
    if (corpo.maquina !== undefined && !maquinas().some((m) => m.id === corpo.maquina)) return 'máquina desconhecida';
    if (corpo.acao === 'login' && corpo.maquina === undefined) return 'o login pede a máquina';
    if (corpo.aparelho !== undefined && !['mac', 'celular'].includes(corpo.aparelho)) return 'aparelho inválido';
    if (corpo.acao === 'descartar_registro' && (typeof corpo.alvo !== 'string' || !ID.test(corpo.alvo))) return 'o descarte do registro pede o id do passo';
    if (corpo.nota !== undefined && (typeof corpo.nota !== 'string' || corpo.nota.length > MAX_NOTA)) return 'a nota é um texto de até 1000 letras';
    if (corpo.acao === 'reprovar' && !corpo.nota?.trim()) return 'reprovar pede o motivo';
    return null;
  }

  async function acao(req, res) {
    const corpo = await lerCorpo(req, res);
    if (!corpo) return undefined;
    if (!mesaAcoes) return erro(res, 409, 'as ações da Mesa pedem o banco do painel');
    const torto = corpoDaAcao(corpo);
    if (torto) return erro(res, 400, torto);
    try {
      const { raia, acao: qual, caixa, prs, maquina, aparelho, nota } = corpo;
      const alvo = qual === 'descartar_registro' ? corpo.alvo : undefined;
      return sendJson(res, 200, { success: true, data: await mesaAcoes.pedir({ raia: raiaPeloId(raias(), raia).id, acao: qual, caixa, prs, maquina, alvo, aparelho, nota }) });
    } catch (error) {
      return erroDaAcao(res, error);
    }
  }

  async function decisao(req, res) {
    const corpo = await lerCorpo(req, res);
    if (!corpo) return undefined;
    if (!mesaAcoes) return erro(res, 409, 'as ações da Mesa pedem o banco do painel');
    const raia = typeof corpo.raia === 'string' ? raiaPeloId(raias(), corpo.raia) : null;
    if (!raia) return erro(res, 400, 'a raia não está na Mesa');
    if (!numeroDePr(corpo.pr)) return erro(res, 400, 'número do PR inválido');
    if (!DECISOES.includes(corpo.decisao)) return erro(res, 400, 'decisão desconhecida');
    if (corpo.aparelho !== undefined && !['mac', 'celular'].includes(corpo.aparelho)) return erro(res, 400, 'aparelho inválido');
    try {
      const data = await mesaAcoes.decidirReview({ raia: raia.id, pr: corpo.pr, decisao: corpo.decisao, aparelho: corpo.aparelho });
      return sendJson(res, 200, { success: true, data });
    } catch (error) {
      return erroDaAcao(res, error);
    }
  }

  /** A Ação com o histórico; o id torto é recusado antes de tocar o banco. */
  function verAcao(res, id) {
    if (!ID.test(id)) return erro(res, 400, 'id inválido');
    if (!mesaAcoes) return erro(res, 409, 'as ações da Mesa pedem o banco do painel');
    const acao = mesaAcoes.verAcao(id);
    return acao ? sendJson(res, 200, { success: true, data: acao }) : erro(res, 404, 'a Ação não existe');
  }

  /** O Andamento da raia e, com `ate`, o histórico das Ações encerradas (spec 3.8). */
  function acoesDaRaia(res, url) {
    const raia = raiaDaRota(url.searchParams.get('raia') ?? '');
    if (!raia) return erro(res, 400, 'a raia não está na Mesa');
    const ate = url.searchParams.get('ate');
    // O cursor é a hora em ms ou, do `proximo`, a hora e o id da última lida (`<ms>:<id>`).
    if (ate !== null && !/^\d{1,15}(:[\w-]{1,80})?$/.test(ate)) return erro(res, 400, 'ate é uma hora em ms');
    if (!mesaAcoes) return erro(res, 409, 'as ações da Mesa pedem o banco do painel');
    const andamento = mesaAcoes.andamentoDaRaia(raia);
    if (ate === null) return sendJson(res, 200, { success: true, data: { andamento } });
    const { acoes: historico, proximo } = mesaAcoes.historicoDaRaia(raia, { ate });
    return sendJson(res, 200, { success: true, data: { andamento, historico, proximo } });
  }

  /**
   * Cancelar a que aguarda, as duas saídas da Divergência (tentar de novo e dar por resolvida, com nota) e o Investigar
   * dela, que não sai da Divergência: abre a sessão que diagnostica.
   */
  async function saidaDaAcao(req, res, id, saida) {
    const corpo = await lerCorpo(req, res);
    if (!corpo) return undefined;
    if (!ID.test(id)) return erro(res, 400, 'id inválido');
    if (!mesaAcoes) return erro(res, 409, 'as ações da Mesa pedem o banco do painel');
    if (saida === 'resolver' && (typeof corpo.nota !== 'string' || corpo.nota.length > MAX_NOTA)) return erro(res, 400, 'a nota é um texto de até 1000 letras');
    if (saida === 'refazer' && corpo.aparelho !== undefined && !['mac', 'celular'].includes(corpo.aparelho)) return erro(res, 400, 'aparelho inválido');
    try {
      let data;
      if (saida === 'cancelar') data = mesaAcoes.cancelar(id);
      else if (saida === 'investigar') data = await mesaAcoes.investigar(id);
      else data = saida === 'resolver' ? mesaAcoes.resolver(id, corpo.nota) : await mesaAcoes.refazer(id, corpo.aparelho);
      return sendJson(res, 200, { success: true, data });
    } catch (error) {
      return erroDaAcao(res, error);
    }
  }

  function repositorios(res) {
    const chaves = banco?.chavesDaMesa() ?? [];
    const doPar = (r) => chaves.find((c) => chave(c.projeto) === chave(r.projeto) && chave(c.repositorio) === chave(r.repositorio));
    const lista = raiasCandidatas(cadastro()).filter((r) => r.clones.mac).map((r) => {
      const c = doPar(r);
      return {
        id: r.id, nome: r.nome, projeto: r.projeto, repositorio: r.repositorio, topologia: temTopologia(r.clones.mac),
        naMesa: c?.naMesa ?? false, vigiado: c?.vigiado ?? false, auto: c?.auto ?? true, ordem: c?.ordem ?? null,
      };
    });
    return sendJson(res, 200, { success: true, data: lista });
  }

  async function chaves(req, res) {
    const corpo = await lerCorpo(req, res);
    if (!corpo) return undefined;
    const projeto = cadastro().find((p) => typeof corpo.projeto === 'string' && chave(p.nome) === chave(corpo.projeto));
    if (!projeto) return erro(res, 400, 'projeto não encontrado');
    if (!repositorioValido(projeto, corpo.repositorio)) return erro(res, 400, 'o repositório não é deste projeto');
    const bool = (v) => v === undefined || typeof v === 'boolean';
    if (![corpo.na_mesa, corpo.vigiado, corpo.auto].every(bool)) return erro(res, 400, 'as chaves são true ou false');
    if (corpo.ordem !== undefined && !Number.isInteger(corpo.ordem)) return erro(res, 400, 'a ordem é um número inteiro');
    const repositorio = projeto.repositorios.find((r) => chave(r) === chave(corpo.repositorio)) ?? '';
    banco.salvarChavesDaMesa({
      projeto: projeto.nome, repositorio, naMesa: corpo.na_mesa, vigiado: corpo.vigiado, auto: corpo.auto, ordem: corpo.ordem,
    });
    banco.limparChavesDaMesa(projeto.nome, projeto.repositorios.length ? projeto.repositorios : ['']);
    aoMudarChaves();
    return sendJson(res, 200, { success: true, data: { chaves: banco.chavesDaMesa() } });
  }

  return {
    async handle(req, res, url) {
      const rota = ROTA.exec(url.pathname);
      if (!rota) return false;
      const [, nome, leituraDoPr, raiaCrua, prDaFicha, prDaBusca, raiaDaTrain, caixaDaTrain, idDaAcao, saida] = rota;
      const post = POST.has(nome) || Boolean(saida);
      if (req.method !== (post ? 'POST' : 'GET')) return false;
      const leitura = !nome && !raiaCrua && !prDaBusca && !raiaDaTrain && !idDaAcao;
      if (!hasToken(req, url) || (!leitura && !isOn('launch'))) {
        req.resume();
        erro(res, hasToken(req, url) ? 403 : 401, hasToken(req, url) ? OFF : 'token inválido');
      } else if (leitura) mesa(res);
      else if (nome === 'medir') await medir(req, res);
      else if (nome === 'chaves') await chaves(req, res);
      else if (nome === 'acao') await acao(req, res);
      else if (nome === 'decisao') await decisao(req, res);
      else if (nome === 'repositorios') repositorios(res);
      else if (nome === 'acoes') acoesDaRaia(res, url);
      else if (saida) await saidaDaAcao(req, res, idDaAcao, saida);
      else if (idDaAcao) verAcao(res, idDaAcao);
      else if (raiaDaTrain) await train(res, raiaDaTrain, caixaDaTrain, url.searchParams.get('desde'));
      else if (prDaBusca) {
        if (!PR.test(prDaBusca)) erro(res, 400, 'número do PR inválido');
        else await porPr(res, prDaBusca);
      } else {
        const raia = raiaDaRota(raiaCrua);
        if (!raia) erro(res, 400, 'a raia não está na Mesa');
        else if (!PR.test(prDaFicha)) erro(res, 400, 'número do PR inválido');
        else if (leituraDoPr === 'pipeline') await pipeline(res, raia, prDaFicha);
        else await ficha(res, raia, prDaFicha);
      }
      return true;
    },
  };
}
