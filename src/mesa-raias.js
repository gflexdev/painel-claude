// src/mesa-raias.js
// As raias da Mesa a partir do cadastro do PR 6 (spec do PR 8, 3.1 e 3.5). Uma raia é um par (projeto, repositório):
// o projeto sem repositórios é uma raia só, cujo clone é a própria pasta; o com repositórios tem uma raia por
// repositório, com o clone em <pasta>/<repositório>. O id é o repositório, ou o projeto quando não há repositórios:
// o PR 6 põe os dois num espaço de nomes só, então o id é único no painel. Puro.
import { chave } from './projetos.js';

/** Todas as raias que o cadastro permite, na ordem dele: [{ id, projeto, repositorio, nome, clones }]. */
export function raiasCandidatas(cadastro) {
  return cadastro.flatMap((p) => (p.repositorios.length
    ? p.repositorios.map((r) => ({
      id: r,
      projeto: p.nome,
      repositorio: r,
      nome: `${p.nome} · ${r}`,
      clones: Object.fromEntries(Object.entries(p.pastas).map(([maquina, caminho]) => [maquina, `${caminho}/${r}`])),
    }))
    : [{ id: p.nome, projeto: p.nome, repositorio: '', nome: p.nome, clones: { ...p.pastas } }]));
}

const doPar = (raia) => (c) => chave(c.projeto) === chave(raia.projeto) && chave(c.repositorio) === chave(raia.repositorio);

/**
 * As raias da Mesa: as candidatas com a chave Na Mesa ligada, com as chaves dela, na ordem gravada (depois o nome).
 * Linha de chaves sem par no cadastro (repositório que saiu, projeto apagado) não vira raia.
 * @param {object[]} chaves banco.chavesDaMesa(): [{ projeto, repositorio, naMesa, vigiado, auto, ordem }]
 */
export function raiasDaMesa(cadastro, chaves) {
  return raiasCandidatas(cadastro)
    .map((raia) => ({ raia, c: chaves.find(doPar(raia)) }))
    .filter(({ c }) => c?.naMesa)
    .map(({ raia, c }) => ({ ...raia, vigiado: c.vigiado, auto: c.auto, ordem: c.ordem }))
    .sort((a, b) => a.ordem - b.ordem || a.nome.localeCompare(b.nome));
}

/** A raia pelo id, sem diferença de maiúsculas; null se não está na lista. */
export const raiaPeloId = (raias, id) => raias.find((r) => chave(r.id) === chave(id)) ?? null;

/** O repositório pedido serve ao projeto? '' no projeto sem repositórios, ou um dos repositórios dele. */
export function repositorioValido(projeto, repositorio) {
  if (typeof repositorio !== 'string') return false;
  return projeto.repositorios.length
    ? projeto.repositorios.some((r) => chave(r) === chave(repositorio))
    : repositorio === '';
}
