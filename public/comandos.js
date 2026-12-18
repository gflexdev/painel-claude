// Autocomplete de skills e comandos (spec do PR 5, 4.5): o nome em digitação, o filtro, a troca no campo e os textos.
// Puro, sem DOM: comandos-view.js desenha a lista e liga o teclado. A busca sem acento e o trecho em negrito são os
// do comando ⌘K (comando.js).
import { dobrar, trechoDe } from './comando.js';
import { nomeLocal } from './nome-local.js';

export const MAX_ITENS = 50;

/**
 * O nome do comando em digitação: só quando o campo começa por "/" e o cursor está no nome, antes de qualquer espaço
 * (o CLI só expande uma mensagem que começa pelo comando).
 * @returns {{ inicio: number, fim: number, busca: string } | null}
 */
export function tokenNoCursor(texto, cursor) {
  if (!String(texto ?? '').startsWith('/')) return null;
  const espaco = texto.search(/\s/);
  const fim = espaco < 0 ? texto.length : espaco;
  if (cursor < 1 || cursor > fim) return null;
  return { inicio: 0, fim, busca: texto.slice(1, fim) };
}

/**
 * Os itens que casam com a busca, sem diferença de acento e de maiúsculas: começo do nome, começo de um trecho
 * (depois de ":" ou "-"), qualquer parte do nome e, por último, a descrição. No mesmo nível vale a ordem do servidor.
 * Cada item ganha `trecho` ([início, fim) no nome, para o negrito) ou null.
 */
export function filtrar(itens, busca) {
  const alvo = dobrar(busca).dobrado;
  const nivel = (item) => {
    const nome = dobrar(item.nome).dobrado;
    if (nome.startsWith(alvo)) return 0;
    if (nome.split(/[:-]/).slice(1).some((trecho) => trecho.startsWith(alvo))) return 1;
    if (nome.includes(alvo)) return 2;
    return dobrar(item.descricao).dobrado.includes(alvo) ? 3 : -1;
  };
  return itens
    .map((item, ordem) => ({ item, ordem, nivel: nivel(item) }))
    .filter(({ nivel: n }) => n >= 0)
    .sort((a, b) => a.nivel - b.nivel || a.ordem - b.ordem)
    .slice(0, MAX_ITENS)
    .map(({ item }) => ({ ...item, trecho: alvo ? trechoDe(item.nome, alvo) : null }));
}

/** O campo com o token trocado por "/nome " e o cursor logo depois do espaço. */
export function completar(texto, token, item) {
  const inicio = `/${item.nome} `;
  return { texto: inicio + texto.slice(token.fim).replace(/^[ \t]+/, ''), cursor: inicio.length };
}

/** "Buscando skills do Mac…" ou "…da vps-dev…" (o id da máquina; null é o Mac). */
export const buscandoDe = (maquina) => (!maquina || maquina === 'mac' ? `Buscando skills do ${nomeLocal()}…` : `Buscando skills da ${maquina}…`);

/** O que o aria-live lê quando a lista muda. */
export const contagem = (total) => (total === 1 ? '1 comando' : `${total} comandos`);

/** O rodapé da lista de uma sessão de fora: lá o comando não expande; quem lê a skill é o Claude. */
export const NOTA_DE_FORA = 'o Claude chama a skill';
