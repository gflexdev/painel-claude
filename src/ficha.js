// src/ficha.js
// A gravação de um Bloco de uma Ficha (#234; a do projeto, #236): confere o que chega pela rota e devolve os Blocos a gravar. Puro: o
// banco é de quem chama (src/projetos-rotas.js). Os fixos e a conta do teto são os de public/blocos.js.

import { BLOCOS_DO_CLIENTE, BLOCOS_DO_PROJETO, caracteresDoBloco, fichaParaVer, milhar, TETO_DA_FICHA } from '../public/blocos.js';
import { INTERNET } from './config.js';

export const MAX_TITULO_DO_BLOCO = 60;
export const MAX_BANCOS = 30;
/** Papel e stack de um repositório, nome e URL de um ambiente: uma linha cada (#236). */
export const MAX_LINHA_DO_DADO = 80;
export const MAX_AMBIENTES = 20;
export const MAX_URL = 200;
const MAIS = 'mais-';
/** Um nome do catálogo `db` (oab-mysql-hml): sem espaço, `:`, `/`, `@` nem `=`, então nunca uma URL nem uma senha. */
const NOME_DO_CATALOGO = /^[A-Za-z0-9][A-Za-z0-9._-]{0,59}$/;

/** Texto livre do Bloco: NFC, quebras de linha do Unix e sem espaço nas pontas (as linhas de dentro ficam). */
const textoDoBloco = (valor) => (typeof valor === 'string' ? valor.normalize('NFC').replace(/\r\n?/g, '\n').trim() : '');
const linha = (valor) => (typeof valor === 'string' ? valor.normalize('NFC').trim().replace(/\s+/g, ' ') : '');
const semCaixa = (titulo) => titulo.toLowerCase();

/** A chave do próximo Bloco a mais: nunca a de um que ainda existe. */
function chaveNova(gravados) {
  const numeros = gravados.filter((b) => b.chave.startsWith(MAIS)).map((b) => Number(b.chave.slice(MAIS.length)) || 0);
  return `${MAIS}${Math.max(0, ...numeros) + 1}`;
}

/** O título do Bloco a mais: obrigatório, curto e diferente do de todo outro Bloco da Ficha. */
function tituloDoMais(corpo, gravados, fixos) {
  const titulo = linha(corpo.titulo);
  if (!titulo) throw new Error('dê um título ao Bloco a mais');
  if (titulo.length > MAX_TITULO_DO_BLOCO) throw new Error(`o título passa de ${MAX_TITULO_DO_BLOCO} caracteres`);
  const outro = [...fixos, ...gravados.filter((b) => !fixos.some((f) => f.chave === b.chave))]
    .find((b) => b.chave !== corpo.chave && semCaixa(b.titulo) === semCaixa(titulo));
  if (outro) throw new Error(`já existe o Bloco "${outro.titulo}"`);
  return titulo;
}

/** Os nomes do catálogo do Bloco Bancos, sem repetir, na ordem dada. */
function bancosDoCorpo(valor) {
  if (valor == null) return [];
  if (!Array.isArray(valor)) throw new Error('os bancos devem vir numa lista');
  if (valor.length > MAX_BANCOS) throw new Error(`no máximo ${MAX_BANCOS} bancos`);
  const nomes = valor.map((item) => {
    const nome = typeof item === 'string' ? item.trim() : '';
    if (!nome) throw new Error('há nomes de banco vazios');
    if (!NOME_DO_CATALOGO.test(nome)) throw new Error(`"${nome}" não é um nome do catálogo db: só o nome (db ls), sem senha nem URL de conexão`);
    return nome;
  });
  return [...new Set(nomes)];
}

/** Uma linha de dado: texto, curta, sem quebra (o que vier quebrado vira espaço). */
function linhaDoDado(valor, rotulo, max = MAX_LINHA_DO_DADO) {
  if (valor != null && typeof valor !== 'string') throw new Error(`${rotulo} deve ser um texto`);
  const texto = linha(valor);
  if (texto.length > max) throw new Error(`${rotulo} passa de ${max} caracteres`);
  return texto;
}

/** A URL de um ambiente: inteira, http ou https, como foi escrita (sem espaço nas pontas). */
function urlDoAmbiente(valor, nome) {
  const url = typeof valor === 'string' ? valor.trim() : '';
  if (!url) throw new Error(`dê a URL do ambiente "${nome}"`);
  if (url.length > MAX_URL) throw new Error(`a URL do ambiente "${nome}" passa de ${MAX_URL} caracteres`);
  let lida = null;
  try {
    lida = new URL(url);
  } catch {
    // cai na recusa de baixo
  }
  if (/\s/.test(url) || !['http:', 'https:'].includes(lida?.protocol) || !lida.hostname) {
    throw new Error(`a URL do ambiente "${nome}" não vale: escreva o endereço inteiro, com https:// (${url})`);
  }
  return url;
}

/** Nome e URL de cada ambiente do Bloco Ambientes, na ordem dada. */
function ambientesDoCorpo(valor) {
  if (!Array.isArray(valor)) throw new Error('os ambientes devem vir numa lista');
  if (valor.length > MAX_AMBIENTES) throw new Error(`no máximo ${MAX_AMBIENTES} ambientes`);
  const vistos = new Set();
  return valor.map((item) => {
    const nome = linhaDoDado(item?.nome, 'o nome do ambiente');
    if (!nome) throw new Error('dê um nome a cada ambiente');
    if (vistos.has(semCaixa(nome))) throw new Error(`o ambiente "${nome}" aparece duas vezes: dê outro nome a um deles`);
    vistos.add(semCaixa(nome));
    return { nome, url: urlDoAmbiente(item.url, nome) };
  });
}

/**
 * Papel e stack de cada repositório do Bloco Repositórios, só dos cadastrados no projeto (o nome fica na grafia do
 * cadastro). Os sem papel nem stack não se guardam: a página os mostra a partir do cadastro.
 */
function repositoriosDoCorpo(valor, cadastrados) {
  if (!Array.isArray(valor)) throw new Error('os repositórios devem vir numa lista');
  const vistos = new Set();
  return valor.flatMap((item) => {
    const pedido = typeof item?.nome === 'string' ? item.nome.trim() : '';
    const nome = cadastrados.find((n) => semCaixa(n) === semCaixa(pedido));
    if (!nome) throw new Error(`o repositório "${pedido}" não está cadastrado no projeto`);
    if (vistos.has(semCaixa(nome))) throw new Error(`o repositório "${pedido}" aparece duas vezes: deixe uma linha só para ele`);
    vistos.add(semCaixa(nome));
    const papel = linhaDoDado(item.papel, `o papel do ${nome}`);
    const stack = linhaDoDado(item.stack, `a stack do ${nome}`);
    return papel || stack ? [{ nome, papel, stack }] : [];
  });
}

/**
 * A rede do Bloco Rede e acesso (#235): uma das redes dos Ajustes, ou a já gravada (que pode ter saído dos Ajustes
 * depois); internet, ou nada, é a falta de rede e não se guarda.
 */
function redeDoCorpo(valor, redes, gravada) {
  if (valor == null || valor === INTERNET) return null;
  if (typeof valor !== 'string' || !(redes.includes(valor) || valor === gravada)) {
    throw new Error(`"${valor}" não é uma rede dos Ajustes: escolha uma delas ou internet`);
  }
  return valor;
}

/** Troca o Bloco no lugar dele (ou põe no fim); o que ficou vazio sai. */
function trocar(gravados, bloco) {
  const fica = bloco.nada || bloco.texto || bloco.bancos?.length || bloco.rede || bloco.repositorios?.length || bloco.ambientes?.length;
  const achou = gravados.some((b) => b.chave === bloco.chave);
  if (!achou) return fica ? [...gravados, bloco] : gravados;
  return gravados.flatMap((b) => (b.chave !== bloco.chave ? [b] : fica ? [bloco] : []));
}

/**
 * O Bloco a gravar, conferido; o teto é de quem chama.
 * @param {{ repositorios?: string[], redes?: string[] }} dados os repositórios cadastrados no projeto (Ficha do
 *   projeto) e as redes dos Ajustes (o Bloco Rede e acesso da Ficha do cliente)
 */
function blocoDoCorpo(gravados, corpo, fixos, { repositorios = [], redes = [] }) {
  if (corpo.chave != null && typeof corpo.chave !== 'string') throw new Error('Bloco desconhecido');
  if (corpo.texto != null && typeof corpo.texto !== 'string') throw new Error('o texto do Bloco deve ser um texto');
  if (corpo.nada != null && typeof corpo.nada !== 'boolean') throw new Error('nada deve ser true ou false');
  const fixo = fixos.find((f) => f.chave === corpo.chave);
  const mais = corpo.chave == null || (corpo.chave.startsWith(MAIS) && gravados.some((b) => b.chave === corpo.chave));
  if (!fixo && !mais) throw new Error('Bloco desconhecido');
  if (corpo.bancos != null && corpo.chave !== 'bancos') throw new Error('só o Bloco Bancos guarda nomes do catálogo db');
  if (corpo.rede != null && corpo.chave !== 'rede') throw new Error('só o Bloco Rede e acesso guarda a rede');
  if (corpo.repositorios != null && fixo?.chave !== 'repositorios') throw new Error('só o Bloco Repositórios guarda papel e stack');
  if (corpo.ambientes != null && fixo?.chave !== 'ambientes') throw new Error('só o Bloco Ambientes guarda nome e URL');
  const nada = corpo.nada === true;
  const texto = nada ? '' : textoDoBloco(corpo.texto);
  if (fixo?.chave === 'bancos') return { chave: fixo.chave, texto, nada, bancos: nada ? [] : bancosDoCorpo(corpo.bancos) };
  if (fixo?.chave === 'repositorios') {
    return { chave: fixo.chave, texto, nada, repositorios: nada || corpo.repositorios == null ? [] : repositoriosDoCorpo(corpo.repositorios, repositorios) };
  }
  if (fixo?.chave === 'ambientes') return { chave: fixo.chave, texto, nada, ambientes: nada || corpo.ambientes == null ? [] : ambientesDoCorpo(corpo.ambientes) };
  if (fixo?.chave === 'rede') {
    const rede = nada ? null : redeDoCorpo(corpo.rede, redes, gravados.find((b) => b.chave === 'rede')?.rede);
    return { chave: fixo.chave, texto, nada, ...(rede && { rede }) };
  }
  if (fixo) return { chave: fixo.chave, texto, nada };

  const titulo = tituloDoMais(corpo, gravados, fixos);
  if (!texto) throw new Error('escreva o texto do Bloco a mais; o que não serve, tire');
  return { chave: corpo.chave ?? chaveNova(gravados), titulo, texto, nada: false };
}

/**
 * Corpo de POST …/ficha → os Blocos gravados com este trocado. Sem chave, cria um Bloco a mais. Passar do teto é
 * recusado com quanto cabe neste Bloco. Lança Error com a mensagem para a pessoa.
 * @param {object[]} gravados os Blocos de hoje
 * @param {{ chave?: string, titulo?: string, texto?: string, nada?: boolean, bancos?: string[], rede?: string }} corpo
 * @param {{ chave: string, titulo: string }[]} fixos
 * @param {{ repositorios?: string[], redes?: string[] }} [dados] os repositórios cadastrados no projeto (Ficha do
 *   projeto) e as redes dos Ajustes, que o Bloco Rede e acesso aceita além de internet (Ficha do cliente)
 */
export function salvarNaFicha(gravados, corpo, fixos, dados = {}) {
  const bloco = blocoDoCorpo(gravados, corpo, fixos, dados);
  const novos = trocar(gravados, bloco);
  const total = fichaParaVer(novos, fixos, dados.repositorios).caracteres;
  if (total > TETO_DA_FICHA) {
    const cabem = TETO_DA_FICHA - (total - caracteresDoBloco(bloco, fixos.some((f) => f.chave === bloco.chave)));
    throw new Error(`a Ficha passa do teto de ${milhar(TETO_DA_FICHA)} caracteres em ${milhar(total - TETO_DA_FICHA)}; neste Bloco cabem ${milhar(cabem)}`);
  }
  return novos;
}

/** Corpo de POST …/ficha/tirar → os Blocos sem o Bloco a mais. Os fixos não saem. */
export function tirarDaFicha(gravados, corpo, fixos) {
  if (fixos.some((f) => f.chave === corpo.chave)) throw new Error('só um Bloco a mais pode ser tirado');
  if (!gravados.some((b) => b.chave === corpo.chave)) throw new Error('Bloco desconhecido');
  return gravados.filter((b) => b.chave !== corpo.chave);
}

// ---------- A proposta da Análise da ficha (#248) ----------

/** O que a Análise notou (repositório sem CLAUDE.md, ou com um que parece velho): poucas linhas curtas. */
export const MAX_NOTOU = 10;
export const MAX_LINHA_NOTADA = 500;
/** Os fixos de cada Ficha que uma Análise propõe (a do cliente é o #249). */
export const FIXOS_DA_FICHA = Object.freeze({ projeto: BLOCOS_DO_PROJETO, cliente: BLOCOS_DO_CLIENTE });
/** Os dados que um Bloco guarda além do texto (bancos, rede, repositórios e ambientes): aceitar a proposta os mantém. */
const DADOS_DO_BLOCO = Object.freeze(['bancos', 'rede', 'repositorios', 'ambientes']);

const listaDosFixos = (fixos) => fixos.map((f) => `${f.chave} (${f.titulo})`).join(', ');

/**
 * Os argumentos do `entregar` do tipo "ficha" → a proposta a guardar: um Bloco por fixo, na ordem deles, com o texto
 * proposto ('' é "sem proposta"), e o que a Análise notou. Bloco desconhecido, faltando ou repetido é recusado com o
 * que corrigir: a mensagem volta ao agente no mesmo turno, nunca chega ao dono. Lança Error.
 * @param {{ blocos?: { chave: string, texto: string }[], notou?: string[] }} args
 * @param {{ chave: string, titulo: string }[]} fixos
 */
export function propostaDaFicha({ blocos, notou = [] }, fixos) {
  if (!Array.isArray(blocos)) throw new Error(`mande os Blocos em blocos: [{ chave, texto }], um para cada fixo: ${listaDosFixos(fixos)}`);
  const vistos = new Map();
  blocos.forEach((bloco) => {
    const chaveDoBloco = typeof bloco?.chave === 'string' ? bloco.chave : '';
    if (!fixos.some((f) => f.chave === chaveDoBloco)) throw new Error(`Bloco desconhecido: "${chaveDoBloco}". Os Blocos são: ${listaDosFixos(fixos)}`);
    if (vistos.has(chaveDoBloco)) throw new Error(`o Bloco "${chaveDoBloco}" aparece duas vezes: mande um só`);
    if (typeof bloco.texto !== 'string') throw new Error(`o texto do Bloco "${chaveDoBloco}" deve ser um texto ('' quando não há proposta)`);
    const texto = textoDoBloco(bloco.texto);
    if (texto.length > TETO_DA_FICHA) throw new Error(`o Bloco "${chaveDoBloco}" passa do teto da Ficha (${milhar(TETO_DA_FICHA)} caracteres): encurte`);
    vistos.set(chaveDoBloco, texto);
  });
  const faltam = fixos.filter((f) => !vistos.has(f.chave));
  if (faltam.length) throw new Error(`faltam os Blocos ${listaDosFixos(faltam)}: mande todos os fixos, com texto '' no que não tiver proposta`);
  if (![...vistos.values()].some(Boolean)) throw new Error('nenhum Bloco tem proposta: proponha o texto de ao menos um');
  if (!Array.isArray(notou) || notou.length > MAX_NOTOU) throw new Error(`notou é uma lista de até ${MAX_NOTOU} linhas`);
  const notadas = notou.map((linhaNotada) => (typeof linhaNotada === 'string' ? linhaNotada.trim() : ''));
  if (notadas.some((n) => !n || n.length > MAX_LINHA_NOTADA)) throw new Error(`cada linha de notou tem de 1 a ${MAX_LINHA_NOTADA} caracteres`);
  return { blocos: fixos.map((f) => ({ chave: f.chave, texto: vistos.get(f.chave) })), notou: notadas, respostas: {} };
}

/** A proposta em markdown: o texto da entrega, que o Detalhe mostra. */
export function textoDaProposta({ blocos, notou }, fixos) {
  const partes = blocos.map((b) => `## ${fixos.find((f) => f.chave === b.chave).titulo}\n\n${b.texto || '_sem proposta_'}`);
  if (notou.length) partes.push(`## O que a Análise notou\n\n${notou.map((n) => `- ${n}`).join('\n')}`);
  return partes.join('\n\n');
}

/** Os Blocos com proposta: os únicos que pedem resposta. */
export const blocosPropostos = (proposta) => proposta.blocos.filter((b) => b.texto);

/**
 * Corpo de POST …/ficha/proposta → a resposta ao Bloco e, se aceito, o corpo a gravar na Ficha (por salvarNaFicha). O
 * aceito leva só o texto: os dados do Bloco (repositórios, ambientes, bancos, rede) ficam os de hoje. Lança Error com
 * `status` (409: já respondido).
 * @param {{ blocos: object[], respostas: object }} proposta
 * @param {{ chave: string, resposta: 'aceitar' | 'descartar', texto?: string }} corpo `texto`: a edição do Editar e aceitar
 * @param {object | undefined} hoje o Bloco gravado hoje
 */
export function respostaAoBloco(proposta, corpo, hoje = {}) {
  const proposto = proposta.blocos.find((b) => b.chave === corpo.chave);
  if (!proposto?.texto) throw new Error('este Bloco não tem proposta');
  if (proposta.respostas[proposto.chave]) throw Object.assign(new Error('este Bloco já teve resposta'), { status: 409 });
  if (corpo.resposta === 'descartar') return { resposta: 'descartado', bloco: null };
  if (corpo.resposta !== 'aceitar') throw new Error('a resposta deve ser aceitar ou descartar');
  if (corpo.texto != null && typeof corpo.texto !== 'string') throw new Error('o texto editado deve ser um texto');
  const texto = corpo.texto == null ? proposto.texto : textoDoBloco(corpo.texto);
  if (!texto) throw new Error('escreva o texto do Bloco, ou descarte a proposta');
  // Só os dados que o painel lê vão junto (a lista, não "tudo menos os campos da tela"): um campo novo da tela não vaza.
  const dados = Object.fromEntries(DADOS_DO_BLOCO.filter((campo) => campo in hoje).map((campo) => [campo, hoje[campo]]));
  return { resposta: texto === proposto.texto ? 'aceito' : 'editado', bloco: { ...dados, chave: proposto.chave, texto, nada: false } };
}
