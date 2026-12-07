// src/projetos.js
// Projetos (spec do PR 4): a sincronização com o log-job, a lista agrupada por cliente, a página de um projeto e a
// validação do que chega pelas rotas (src/projetos-rotas.js). Puro: o banco, o log-job e as sessões chegam como
// argumentos. O nome de projeto nunca diferencia maiúsculas (a pasta Loja e o loja do log-job são um só).
import { MAX_TITULO } from './demandas.js';

export const MAX_NOME = 200;
export const MAX_CLIENTE = 60;
export const MAX_CONCLUIDAS = 20;
/** Rodando = a sessão está trabalhando ou esperando você (o status já decorado, com o pedido aberto). */
const RODANDO = new Set(['working', 'waiting']);
const ACABOU = new Set(['ended', 'error']);
/** A ordem das demandas abertas na página. */
const ORDEM_DO_ESTADO = Object.freeze(['sua-vez', 'em-andamento', 'entregue', 'parada']);

const chave = (nome) => String(nome ?? '').toLowerCase();
const doProjeto = (nome) => (item) => chave(item) === chave(nome);
const texto = (valor) => (typeof valor === 'string' ? valor.trim().replace(/\s+/g, ' ') : '');

/** O trecho da URL → o nome do projeto; null se malformado, vazio ou comprido demais (a rota responde 400). */
export function nomeDaRota(trecho) {
  try {
    const nome = decodeURIComponent(trecho);
    return nome && nome.length <= MAX_NOME ? nome : null;
  } catch {
    return null;
  }
}

/** Corpo de POST /api/projetos/<nome> → { cliente?, escondido? }. Lança Error com a mensagem para a pessoa. */
export function mudancaDoProjeto(corpo) {
  const mudanca = {};
  if (Object.hasOwn(corpo, 'cliente')) {
    if (corpo.cliente !== null && typeof corpo.cliente !== 'string') throw new Error('o cliente deve ser um texto ou null');
    const cliente = texto(corpo.cliente);
    if (cliente.length > MAX_CLIENTE) throw new Error(`o cliente passa de ${MAX_CLIENTE} caracteres`);
    mudanca.cliente = cliente || null;
  }
  if (Object.hasOwn(corpo, 'escondido')) {
    if (typeof corpo.escondido !== 'boolean') throw new Error('escondido deve ser true ou false');
    mudanca.escondido = corpo.escondido;
  }
  if (!Object.keys(mudanca).length) throw new Error('nada para mudar');
  return mudanca;
}

/**
 * Corpo de POST /api/ligacoes/<sessaoId> → { demandaId } ou { nova: { titulo } }. O título vazio usa o nome da sessão.
 * Lança Error com a mensagem para a pessoa.
 */
export function pedidoDeLigar(corpo, nomeDaSessao) {
  if (corpo.nova && typeof corpo.nova === 'object') {
    const titulo = texto(corpo.nova.titulo) || texto(nomeDaSessao);
    if (titulo.length > MAX_TITULO) throw new Error(`o título passa de ${MAX_TITULO} caracteres`);
    return { nova: { titulo } };
  }
  if (typeof corpo.demandaId !== 'string' || !corpo.demandaId) throw new Error('escolha uma demanda ou "Nova demanda com esta sessão"');
  return { demandaId: corpo.demandaId };
}

/**
 * Traz do log-job o que falta: projeto novo entra com o cliente de lá; projeto que já existia ganha o cliente só se
 * está vazio e você não o escolheu. Lança o motivo do log-job (quem chama o leva ao log).
 */
export async function sincronizarProjetos({ logJob, banco, agora = Date.now }) {
  const lista = await logJob.projetos();
  return lista.reduce((conta, { nome, cliente }) => {
    if (banco.acrescentarProjeto(nome, cliente, agora())) return { ...conta, novos: conta.novos + 1 };
    return cliente && banco.completarCliente(nome, cliente) ? { ...conta, completados: conta.completados + 1 } : conta;
  }, { novos: 0, completados: 0 });
}

const maisNova = (...marcas) => marcas.filter((m) => typeof m === 'number').reduce((a, b) => Math.max(a, b), -Infinity);
const ouNulo = (n) => (Number.isFinite(n) ? n : null);

/**
 * GET /api/projetos → os projetos agrupados por cliente (sem cliente por último). Em cada grupo: sua vez primeiro,
 * depois a última atividade (a mais nova), depois o nome.
 * @param {object} dados projetos (banco), abertas (as demandas não concluídas), estadoDe(id), sessoes (as do
 *   snapshot, já decoradas), atividade ({ nome em minúsculas: marca }) e mostrarEscondidos
 */
export function listaDeProjetos({ projetos, abertas, estadoDe, sessoes, atividade, mostrarEscondidos = false }) {
  const linhas = projetos.filter((p) => mostrarEscondidos || !p.escondido).map(({ nome, cliente, escondido }) => {
    const demandas = abertas.filter((d) => doProjeto(nome)(d.projeto));
    const dele = sessoes.filter((s) => doProjeto(nome)(s.project));
    return {
      nome,
      cliente,
      escondido,
      demandasAbertas: demandas.length,
      suaVez: demandas.some((d) => estadoDe(d.id)?.estado === 'sua-vez'),
      rodando: dele.filter((s) => RODANDO.has(s.status)).length,
      ultimaAtividade: ouNulo(maisNova(atividade[chave(nome)], ...dele.map((s) => s.lastEventAt))),
    };
  });
  const ordem = (a, b) => Number(b.suaVez) - Number(a.suaVez) || (b.ultimaAtividade ?? -1) - (a.ultimaAtividade ?? -1) || a.nome.localeCompare(b.nome);
  const clientes = [...new Set(linhas.map((p) => p.cliente))]
    .sort((a, b) => (a === null) - (b === null) || String(a).localeCompare(String(b)));
  return {
    grupos: clientes.map((cliente) => ({ cliente, projetos: linhas.filter((p) => p.cliente === cliente).sort(ordem) })),
    escondidos: projetos.filter((p) => p.escondido).length,
  };
}

/** As sessões de uma demanda na página: as do motor (do banco) e as ligadas (pelo título, mesmo esquecidas). */
function sessoesDaDemanda(demanda, { sessoesDoMotor, ligacoes, sessoes }) {
  const viva = (id) => sessoes.some((s) => s.id === id && !ACABOU.has(s.status));
  return [
    ...sessoesDoMotor(demanda.id).map((s) => ({ id: s.id, deFora: false, modo: s.modo, titulo: null, viva: !s.encerradaEm })),
    ...ligacoes(demanda.id).map((l) => ({ id: l.sessaoId, deFora: true, modo: null, titulo: l.titulo, viva: viva(l.sessaoId) })),
  ];
}

/**
 * GET /api/projetos/<nome> → a página: o projeto, as sessões abertas dele (do store), as demandas abertas na ordem do
 * estado (com as sessões, do motor e ligadas), as 20 concluídas mais novas e a pasta mais nova de cada máquina da escolha.
 * @param {object} dados projeto, demandas (do projeto, mais nova primeiro), estadoDe(id), sessoesDoMotor(id),
 *   ligacoes(id), entrega(id) (a mais nova), contarEntregas(id), sessoes (as do snapshot, decoradas), pastas
 *   (pasta_vista, a mais nova primeiro) e maquinas (os ids da escolha)
 */
export function paginaDoProjeto(dados) {
  const { projeto, demandas, estadoDe, entrega, contarEntregas, sessoes, pastas, maquinas } = dados;
  const abertas = demandas.filter((d) => !d.concluidaEm).map((d) => ({
    id: d.id,
    titulo: d.titulo,
    criadaEm: d.criadaEm,
    estado: estadoDe(d.id),
    entregaNova: Boolean(entrega(d.id) && !entrega(d.id).respondidaEm),
    entregas: contarEntregas(d.id),
    sessoes: sessoesDaDemanda(d, dados),
  }));
  const posicao = (d) => ORDEM_DO_ESTADO.indexOf(d.estado?.estado);
  const concluidas = demandas.filter((d) => d.concluidaEm).sort((a, b) => b.concluidaEm - a.concluidaEm);
  const porMaquina = new Map();
  pastas.filter((p) => doProjeto(projeto.nome)(p.nome) && maquinas.includes(p.maquina))
    .forEach((p) => { if (!porMaquina.has(p.maquina)) porMaquina.set(p.maquina, { maquina: p.maquina, caminho: p.caminho }); });
  return {
    projeto: { nome: projeto.nome, cliente: projeto.cliente, escondido: projeto.escondido },
    sessoes: sessoes.filter((s) => s.status !== 'ended' && doProjeto(projeto.nome)(s.project)).map((s) => ({
      id: s.id,
      nome: s.name,
      status: s.status,
      maquina: s.machine || null,
      origem: s.origin || null,
      deFora: !s.motor,
      modo: s.modo ?? null,
      desligada: s.desligada === true,
      demanda: s.demanda ?? null,
    })),
    demandas: {
      abertas: abertas.sort((a, b) => posicao(a) - posicao(b) || b.criadaEm - a.criadaEm),
      concluidas: concluidas.slice(0, MAX_CONCLUIDAS).map(({ id, titulo, concluidaEm }) => ({ id, titulo, concluidaEm })),
      totalConcluidas: concluidas.length,
    },
    pastas: [...porMaquina.values()],
  };
}
