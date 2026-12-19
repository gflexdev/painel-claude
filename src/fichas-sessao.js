// src/fichas-sessao.js
// As Fichas na sessão (#239, ADR 0013): a Ficha do cliente e a do projeto viram o texto que o motor soma às Regras do
// painel no fim do system prompt. Nada vira arquivo na Máquina nem no repositório. O Bloco ainda não pensado fica de
// fora; o "nada específico" vai numa linha. Puro: o banco é de quem chama (src/motor.js).

import { BLOCOS_DO_CLIENTE, BLOCOS_DO_PROJETO, fichaParaVer } from '../public/blocos.js';

const EXPLICA_O_CLIENTE = 'O que o dono sabe do cliente e vale para todo projeto dele. Vem do painel: não há arquivo dela.';
const EXPLICA_O_PROJETO = 'O que o dono sabe do projeto e o código não diz; o do código está no CLAUDE.md do repositório. Vem do painel: não há arquivo dela.';

/** As linhas de dado do Bloco (a rede, os bancos, os repositórios, os ambientes), antes do texto dele. */
function dadosDoBloco(bloco) {
  if (bloco.chave === 'rede' && bloco.fixo) return [`Rede: ${bloco.rede ?? 'internet'}`];
  if (bloco.bancos?.length) return [`Bancos do catálogo db: ${bloco.bancos.join(', ')}`];
  if (bloco.repositorios) {
    return bloco.repositorios.filter((r) => r.papel || r.stack).map((r) => `- ${r.nome}: ${[r.papel, r.stack].filter(Boolean).join(' · ')}`);
  }
  return (bloco.ambientes ?? []).map((a) => `- ${a.nome}: ${a.url}`);
}

function textoDoBloco(bloco) {
  if (bloco.estado === 'nada') return `## ${bloco.titulo}: nada específico`;
  return [`## ${bloco.titulo}`, ...dadosDoBloco(bloco), bloco.texto].filter(Boolean).join('\n');
}

/** Uma Ficha → o texto dela; '' se nenhum Bloco foi pensado. */
function textoDaFicha(titulo, explica, gravados, fixos, repositorios) {
  const pensados = fichaParaVer(gravados, fixos, repositorios).blocos.filter((b) => b.estado !== 'vazio');
  if (!pensados.length) return '';
  return [`# ${titulo}\n${explica}`, ...pensados.map(textoDoBloco)].join('\n\n');
}

/** Só a Ficha do cliente: a da Análise da ficha do cliente (#249), que não é de um projeto. '' sem Bloco pensado. */
export const fichaDoClienteNaSessao = (cliente, gravados) => textoDaFicha(`Ficha do cliente «${cliente}»`, EXPLICA_O_CLIENTE, gravados, BLOCOS_DO_CLIENTE);

/**
 * @param {{ nome: string, cliente: string | null, repositorios: string[] }} projeto o do cadastro
 * @param {object[]} fichaDoProjeto os Blocos gravados
 * @param {object[]} fichaDoCliente os Blocos gravados (sem Cliente, não se usa)
 * @returns {string} '' quando nenhuma das duas tem Bloco pensado
 */
export function fichasDaSessao(projeto, fichaDoProjeto, fichaDoCliente) {
  return [
    projeto.cliente ? fichaDoClienteNaSessao(projeto.cliente, fichaDoCliente) : '',
    textoDaFicha(`Ficha do projeto «${projeto.nome}»`, EXPLICA_O_PROJETO, fichaDoProjeto, BLOCOS_DO_PROJETO, projeto.repositorios),
  ].filter(Boolean).join('\n\n');
}
