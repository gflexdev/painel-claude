// src/projetos.js
// Projetos (specs dos PRs 4 e 6): em que projeto cadastrado uma sessão ou um nome cai, os projetos da Nova demanda, a
// lista agrupada por cliente, a página de um projeto, a gaveta "Sem projeto" e a validação do ligar. Puro: o
// cadastro, o banco, o log-job e as sessões chegam como argumentos. O nome de projeto nunca diferencia maiúsculas.
import { basename } from 'node:path';
import { MAX_NOME, normalizar, pastaUtil } from './cadastro.js';
import { MAC_ID } from './config.js';
import { MAX_TITULO } from './demandas.js';
import { enderecoDaSpec } from './mapa.js';
import { projectOf } from './state.js';
import { limpezaDe } from './worktree.js';

export const MAX_CONCLUIDAS = 20;
/** Quantos nomes do projeto a página pergunta ao log-job (spec do PR 6, 3.8). */
export const MAX_NOMES_DO_REGISTRO = 10;
/** A gaveta, sem "ver todos", mostra os nomes com atividade nestes dias. */
export const DIAS_DA_GAVETA = 90;
/** Rodando = a sessão está trabalhando ou esperando você (o status já decorado, com o pedido aberto). */
const RODANDO = new Set(['working', 'waiting']);
const ACABOU = new Set(['ended', 'error']);
/** A ordem das demandas abertas na página. */
const ORDEM_DO_ESTADO = Object.freeze(['sua-vez', 'sem-entrega', 'em-andamento', 'entregue', 'parada']);

export const chave = (nome) => String(nome ?? '').normalize('NFC').toLowerCase();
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

/**
 * O projeto cadastrado de uma sessão ou de um nome (spec do PR 6, 3.3); null se nenhum. Primeiro pela pasta (o cwd é
 * a pasta cadastrada da máquina ou fica dentro dela; vale a mais longa), depois pelo nome (o dado, ou o da pasta do
 * cwd): o do projeto, depois repositórios e apelidos, depois o nome de pasta que é de um projeto só.
 * @param {{ maquina?: string | null, cwd?: string | null, nome?: string | null }} coisa o Mac vem como '' ou null
 * @param {object[]} cadastro banco.cadastro()
 */
export function projetoDe({ maquina, cwd, nome }, cadastro) {
  const pasta = normalizar(cwd ?? '');
  const pelaPasta = projetoPelaPasta({ maquina, cwd: pasta }, cadastro);
  if (pelaPasta) return pelaPasta;
  const procurado = chave(nome || (pasta ? projectOf(pasta) : ''));
  if (!procurado) return null;
  const porNome = cadastro.find((p) => chave(p.nome) === procurado)
    ?? cadastro.find((p) => [...p.repositorios, ...p.apelidos].some((n) => chave(n) === procurado));
  if (porNome) return porNome.nome;
  const porPasta = cadastro.filter((p) => Object.values(p.pastas).some((c) => chave(basename(c)) === procurado));
  return porPasta.length === 1 ? porPasta[0].nome : null;
}

/** Só a regra da pasta de projetoDe: a filha da Nova demanda é aceita só assim (spec do PR 6, 3.5). */
export function projetoPelaPasta({ maquina, cwd }, cadastro) {
  const id = maquina || MAC_ID;
  const pasta = normalizar(cwd ?? '');
  if (!pasta) return null;
  const dentro = cadastro
    .map((p) => ({ nome: p.nome, caminho: p.pastas[id] }))
    .filter(({ caminho }) => caminho && (pasta === caminho || pasta.startsWith(`${caminho}/`)))
    .sort((a, b) => b.caminho.length - a.caminho.length);
  return dentro[0]?.nome ?? null;
}

/**
 * Os projetos da Nova demanda (GET /api/projects e a escolha): [{ nome, cliente, pastas: { maquina: caminho } }] em ordem de
 * nome, sem os escondidos, só com as máquinas da escolha e só os que têm pasta em alguma delas.
 */
export function projetosDaEscolha(cadastro, maquinas) {
  return cadastro.filter((p) => !p.escondido)
    .map((p) => ({ nome: p.nome, cliente: p.cliente ?? null, pastas: Object.fromEntries(maquinas.filter((m) => p.pastas[m]).map((m) => [m, p.pastas[m]])) }))
    .filter((p) => Object.keys(p.pastas).length)
    .sort((a, b) => a.nome.localeCompare(b.nome));
}

/** Os nomes que a página pergunta ao log-job: o do projeto, o das pastas, os repositórios e os apelidos, sem repetir. */
export function nomesDoProjeto(projeto) {
  const todos = [projeto.nome, ...Object.values(projeto.pastas).map((c) => basename(c)), ...projeto.repositorios, ...projeto.apelidos];
  return todos.filter((n, i) => todos.findIndex((m) => chave(m) === chave(n)) === i).slice(0, MAX_NOMES_DO_REGISTRO);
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

const maisNova = (...marcas) => marcas.filter((m) => typeof m === 'number').reduce((a, b) => Math.max(a, b), -Infinity);
const ouNulo = (n) => (Number.isFinite(n) ? n : null);

/**
 * GET /api/projetos → os projetos agrupados pelo Cliente cadastrado (#233), em ordem de nome, e o "sem cliente" por
 * último; o Cliente sem projeto aparece com o grupo vazio. Em cada grupo: sua vez primeiro, depois a última atividade
 * (a mais nova), depois o nome.
 * @param {object} dados clientes (os nomes cadastrados), projetos (o cadastro), abertas (as demandas não concluídas), estadoDe(id), sessoes (as do
 *   snapshot, já decoradas, com projetoCadastrado), atividade ({ nome em minúsculas: marca }) e mostrarEscondidos
 */
export function listaDeProjetos({ clientes, projetos, abertas, estadoDe, sessoes, atividade, mostrarEscondidos = false }) {
  const linhas = projetos.filter((p) => mostrarEscondidos || !p.escondido).map(({ nome, cliente, escondido }) => {
    const demandas = abertas.filter((d) => doProjeto(nome)(d.projeto));
    const dele = sessoes.filter((s) => doProjeto(nome)(s.projetoCadastrado));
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
  // O projeto guarda a grafia do Cliente (src/cadastro.js); o de um Cliente que não existe mais cai no "sem cliente".
  const doCliente = (cliente) => (p) => (cliente === null ? !clientes.some((c) => chave(c) === chave(p.cliente)) : chave(p.cliente) === chave(cliente));
  const grupos = [...[...clientes].sort((a, b) => a.localeCompare(b)), null]
    .map((cliente) => ({ cliente, projetos: linhas.filter(doCliente(cliente)).sort(ordem) }))
    .filter((g) => g.cliente !== null || g.projetos.length);
  return {
    grupos,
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
 * estado (com as sessões, do motor e ligadas), as 20 concluídas mais novas e as pastas cadastradas (as da escolha
 * primeiro, na ordem dela).
 * @param {object} dados projeto (do cadastro), demandas (do projeto, mais nova primeiro), estadoDe(id),
 *   sessoesDoMotor(id), ligacoes(id), entrega(id) (a mais nova), contarEntregas(id), sessoes (as do snapshot,
 *   decoradas, com projetoCadastrado) e maquinas (os ids da escolha)
 */
export function paginaDoProjeto(dados) {
  const { projeto, demandas, acoes = [], estadoDe, entrega, contarEntregas, sessoes, maquinas } = dados;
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
  const ordemDaMaquina = (m) => (maquinas.includes(m) ? maquinas.indexOf(m) : maquinas.length);
  const pastas = Object.entries(projeto.pastas).map(([maquina, caminho]) => ({ maquina, caminho }))
    .sort((a, b) => ordemDaMaquina(a.maquina) - ordemDaMaquina(b.maquina) || a.maquina.localeCompare(b.maquina));
  return {
    // Os nomes vão junto: o formulário de Editar abre com eles.
    projeto: {
      nome: projeto.nome, cliente: projeto.cliente, escondido: projeto.escondido, repositorios: projeto.repositorios, apelidos: projeto.apelidos,
    },
    sessoes: sessoes.filter((s) => s.status !== 'ended' && doProjeto(projeto.nome)(s.projetoCadastrado)).map((s) => ({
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
    // As Ações da Mesa no lugar da Demanda (spec 3.9): o id da raia é o repositório, ou o projeto sem repositórios.
    acoes: acoes.map((a) => ({
      id: a.id, raia: a.repositorio || a.projeto, titulo: a.titulo, estado: a.estado, quem: a.quem, pedidaEm: a.pedidaEm, encerradaEm: a.encerradaEm ?? null,
    })),
    pastas,
  };
}

/**
 * GET /api/demandas/<id> → a página da Demanda (#242): a Demanda com o projeto e o Cliente dele, o estado, o que
 * espera você (o cartão de Máquina da filha, #243) e as sessões, da mais velha para a mais nova. As do motor são a
 * principal ou filhas dela, com a Máquina, a branch e a limpeza do worktree; as de fora ligadas vêm depois. A Situação
 * é a do snapshot; encerrada ou esquecida, `ended`. As Sobras (#246) são os worktrees das encerradas que não saíram,
 * com a Máquina e o motivo; as branches (#247), as remotas sem PR mergeado que esperam o dono decidir, com o PR e os
 * commits à frente da base.
 * @param {object} dados demanda (do banco), projeto (do cadastro, ou undefined), estado, sessoesDoMotor (do banco),
 *   ligacoes (do banco), sessoes (as do snapshot, decoradas) e cartaoDe(id) (o cartão da principal, ou null)
 */
export function paginaDaDemanda({ demanda, projeto, estado, sessoesDoMotor, ligacoes, sessoes, cartaoDe = () => null }) {
  const doSnapshot = (id) => sessoes.find((s) => s.id === id);
  const situacao = (id) => doSnapshot(id)?.status ?? 'ended';
  const sobras = sessoesDoMotor.filter((s) => limpezaDe(s) && limpezaDe(s) !== 'limpa').map((s) => ({
    sessaoId: s.id, maquina: s.maquina, worktree: s.worktree, limpeza: limpezaDe(s), motivo: s.limpezaMotivo ?? null, em: s.limpezaEm ?? null,
  }));
  return {
    demanda: {
      id: demanda.id, titulo: demanda.titulo, projeto: demanda.projeto, cliente: projeto?.cliente ?? demanda.cliente ?? null, criadaEm: demanda.criadaEm,
      concluidaEm: demanda.concluidaEm ?? null, spec: demanda.spec ?? null, specUrl: demanda.spec ? enderecoDaSpec(demanda.spec) : null,
      // Os do cadastro, para o Repositório do Abrir sessão filha (#245, e a de um Ticket pelo Mapa, #251).
      repositorios: projeto?.repositorios ?? [],
    },
    estado,
    espera: sessoesDoMotor.filter((s) => !s.encerradaEm && cartaoDe(s.id)).map((s) => ({ sessaoId: s.id, cartao: cartaoDe(s.id) })),
    sessoes: [
      ...sessoesDoMotor.map((s) => ({
        id: s.id, nome: doSnapshot(s.id)?.name ?? s.titulo ?? demanda.titulo, papel: s.principalId ? 'filha' : 'principal', modo: s.modo, maquina: s.maquina, branch: s.branch ?? null,
        base: s.base ?? null, ticket: s.ticket ?? null, status: s.encerradaEm ? 'ended' : situacao(s.id), desligada: doSnapshot(s.id)?.desligada === true, deFora: false,
        limpeza: limpezaDe(s),
      })),
      ...ligacoes.map((l) => ({
        id: l.sessaoId, nome: l.titulo, papel: null, modo: null, maquina: l.maquina, branch: null, base: null, ticket: null, status: situacao(l.sessaoId),
        desligada: false, deFora: true, limpeza: null,
      })),
    ],
    sobras,
    // As branches remotas sem PR mergeado que esperam o dono (#247), na ordem das Sessões.
    branches: sessoesDoMotor.filter((s) => s.remota === 'pergunta').map((s) => ({
      sessaoId: s.id, branch: s.branch, base: s.base ?? null, papel: s.principalId ? 'filha' : 'principal', maquina: s.maquina, ...s.remotaInfo,
    })),
  };
}

/**
 * GET /api/projetos/sem-projeto → a gaveta: os nomes do log-job e das pastas vistas que não caem em nenhum projeto
 * cadastrado, com o cliente do log-job, a pasta mais nova de cada máquina e a última atividade (pasta vista ou sessão
 * do store). Sem `todos`, só os com atividade nos últimos 90 dias; o nome do log-job sem atividade só aparece com ele.
 * Cada linha diz o Cliente cadastrado com o nome do cliente do log-job (clienteCadastrado, na grafia do cadastro), ou
 * null: a gaveta sugere ele ou a criação dele (#233).
 * @param {object} dados cadastro, clientes (os nomes cadastrados), nomesDoLogJob ([{ nome, cliente }]; null com o
 *   log-job fora), pastas (pasta_vista, a mais nova primeiro), sessoes (as do snapshot: project, lastEventAt), agora
 *   (ms) e todos
 * @returns {{ linhas: object[], total: number }} total: quantas linhas há com `todos`
 */
export function gavetaSemProjeto({ cadastro, clientes, nomesDoLogJob, pastas, sessoes, agora, todos = false }) {
  const linhas = new Map();
  const linha = (nome) => {
    if (!linhas.has(chave(nome))) linhas.set(chave(nome), { nome, cliente: null, clienteCadastrado: null, pastas: [], ultimaAtividade: null });
    return linhas.get(chave(nome));
  };
  const marcar = (item, quando) => {
    if (typeof quando === 'number' && quando > (item.ultimaAtividade ?? -Infinity)) item.ultimaAtividade = quando;
  };
  pastas.forEach(({ maquina, caminho, vistaEm }) => {
    const util = pastaUtil(caminho);
    if (!util || projetoDe({ maquina, cwd: util }, cadastro)) return;
    const item = linha(projectOf(util));
    // A pasta_vista vem da mais nova para a mais velha: a primeira de cada máquina é a que fica.
    if (!item.pastas.some((p) => p.maquina === maquina)) item.pastas.push({ maquina, caminho: util });
    marcar(item, vistaEm);
  });
  (nomesDoLogJob ?? []).forEach(({ nome, cliente }) => {
    if (projetoDe({ nome }, cadastro)) return;
    const item = linha(nome);
    item.cliente = cliente ?? null;
    item.clienteCadastrado = clientes.find((c) => cliente && chave(c) === chave(cliente)) ?? null;
  });
  sessoes.forEach((s) => { if (linhas.has(chave(s.project))) marcar(linhas.get(chave(s.project)), s.lastEventAt); });
  const limite = agora - DIAS_DA_GAVETA * 24 * 60 * 60 * 1000;
  const ordem = (a, b) => (b.ultimaAtividade ?? -1) - (a.ultimaAtividade ?? -1) || a.nome.localeCompare(b.nome);
  const todas = [...linhas.values()].sort(ordem);
  return { linhas: todos ? todas : todas.filter((l) => l.ultimaAtividade !== null && l.ultimaAtividade >= limite), total: todas.length };
}
