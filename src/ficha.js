// src/ficha.js
// A gravação de um Bloco de uma Ficha (#234): confere o que chega pela rota e devolve os Blocos a gravar. Puro: o
// banco é de quem chama (src/projetos-rotas.js). Os fixos e a conta do teto são os de public/blocos.js.

import { caracteresDoBloco, fichaParaVer, milhar, TETO_DA_FICHA } from '../public/blocos.js';
import { INTERNET } from './config.js';

export const MAX_TITULO_DO_BLOCO = 60;
export const MAX_BANCOS = 30;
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
  const fica = bloco.nada || bloco.texto || bloco.bancos?.length || bloco.rede;
  const achou = gravados.some((b) => b.chave === bloco.chave);
  if (!achou) return fica ? [...gravados, bloco] : gravados;
  return gravados.flatMap((b) => (b.chave !== bloco.chave ? [b] : fica ? [bloco] : []));
}

/** O Bloco a gravar, conferido; o teto é de quem chama. */
function blocoDoCorpo(gravados, corpo, fixos, redes) {
  if (corpo.chave != null && typeof corpo.chave !== 'string') throw new Error('Bloco desconhecido');
  if (corpo.texto != null && typeof corpo.texto !== 'string') throw new Error('o texto do Bloco deve ser um texto');
  if (corpo.nada != null && typeof corpo.nada !== 'boolean') throw new Error('nada deve ser true ou false');
  const fixo = fixos.find((f) => f.chave === corpo.chave);
  const mais = corpo.chave == null || (corpo.chave.startsWith(MAIS) && gravados.some((b) => b.chave === corpo.chave));
  if (!fixo && !mais) throw new Error('Bloco desconhecido');
  if (corpo.bancos != null && corpo.chave !== 'bancos') throw new Error('só o Bloco Bancos guarda nomes do catálogo db');
  if (corpo.rede != null && corpo.chave !== 'rede') throw new Error('só o Bloco Rede e acesso guarda a rede');
  const nada = corpo.nada === true;
  const texto = nada ? '' : textoDoBloco(corpo.texto);
  if (fixo?.chave === 'bancos') return { chave: fixo.chave, texto, nada, bancos: nada ? [] : bancosDoCorpo(corpo.bancos) };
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
 * @param {string[]} [redes] as redes dos Ajustes, que o Bloco Rede e acesso aceita (além de internet)
 */
export function salvarNaFicha(gravados, corpo, fixos, redes = []) {
  const bloco = blocoDoCorpo(gravados, corpo, fixos, redes);
  const novos = trocar(gravados, bloco);
  const total = fichaParaVer(novos, fixos).caracteres;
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
