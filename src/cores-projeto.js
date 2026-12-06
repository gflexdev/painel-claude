// Cor do projeto (#76): o servidor dá a cor de cada projeto (1 a 6, as --cb-projeto-N de public/tokens.css) na
// primeira vez que o vê, a menos usada entre os projetos ativos, e a guarda no diretório de dados. Depois ela nunca
// muda, e todas as Telas usam a mesma. Só repete com mais de 6 projetos ativos.
//
// Projeto ativo: o projeto de pelo menos uma Sessão que está no painel e não está encerrada nem arquivada. É o que
// o dono tem à vista; um projeto que só tem Sessões encerradas ou arquivadas não ocupa cor.
import { readFileSync, renameSync, writeFileSync } from 'node:fs';

/** Quantas cores de projeto há em tokens.css (--cb-projeto-1 a 6). */
export const CORES_DE_PROJETO = 6;

/**
 * Dá cor aos projetos que ainda não têm. Cada um fica com a cor menos usada entre os projetos ativos (contando os
 * que acabaram de ganhar cor); no empate, a de número menor. As cores já dadas não mudam.
 * @param {Record<string, number>} guardadas projeto → cor, as já dadas
 * @param {string[]} ativos os projetos ativos; os sem cor ganham uma, na ordem da lista
 * @param {string[]} [outros] projetos que não estão ativos mas precisam de cor agora (não contam no uso)
 * @returns {Record<string, number>} as guardadas mais as novas (o mesmo objeto, se nada mudou)
 */
export function darCores(guardadas, ativos, outros = []) {
  // Só as chaves do próprio objeto: um projeto pode se chamar "constructor" ou "__proto__".
  const temCor = (projeto) => Object.hasOwn(guardadas, projeto) || novas.has(projeto);
  const novas = new Map();
  const uso = new Array(CORES_DE_PROJETO).fill(0);
  const contar = (cor) => { uso[cor - 1] += 1; };
  const menosUsada = () => uso.indexOf(Math.min(...uso)) + 1;
  const ativosUnicos = [...new Set(ativos)];
  ativosUnicos.filter((projeto) => Object.hasOwn(guardadas, projeto)).forEach((projeto) => contar(guardadas[projeto]));
  ativosUnicos.filter((projeto) => !temCor(projeto)).forEach((projeto) => {
    novas.set(projeto, menosUsada());
    contar(novas.get(projeto));
  });
  outros.filter((projeto) => !temCor(projeto)).forEach((projeto) => novas.set(projeto, menosUsada()));
  return novas.size ? Object.fromEntries([...Object.entries(guardadas), ...novas]) : guardadas;
}

const corValida = (cor) => Number.isInteger(cor) && cor >= 1 && cor <= CORES_DE_PROJETO;

/** Lê o arquivo; o que não for projeto → cor de 1 a 6 fica de fora. Sem arquivo ou estragado: nenhuma cor. */
function lerCores(file) {
  try {
    const raw = JSON.parse(readFileSync(file, 'utf8'));
    return Object.fromEntries(Object.entries(raw ?? {}).filter(([, cor]) => corValida(cor)));
  } catch {
    return {};
  }
}

/** Os projetos ativos (veja o começo do arquivo), sem repetir, na ordem das Sessões. */
export function projetosAtivos(sessoes) {
  return [...new Set(sessoes.filter((s) => s.status !== 'ended' && !s.archived).map((s) => s.project ?? ''))];
}

/**
 * As cores guardadas no diretório de dados (0600, gravadas por um .tmp, como o painel.json).
 * @param {{ file: string, ativos: () => string[], onError?: Function }} opcoes `ativos` lista os projetos ativos;
 *   só é chamado quando aparece um projeto sem cor
 */
export function createCoresDeProjeto({ file, ativos, onError = () => {} }) {
  let cores = lerCores(file);

  const guardar = () => {
    try {
      writeFileSync(`${file}.tmp`, `${JSON.stringify(cores, null, 2)}\n`, { mode: 0o600 });
      renameSync(`${file}.tmp`, file);
    } catch (error) {
      onError('falha ao salvar as cores dos projetos', error);
    }
  };

  return {
    /** A cor do projeto (1 a 6); na primeira vez que o vê, dá cor a ele e aos outros ativos que ainda não têm. */
    corDe(projeto) {
      const nome = projeto ?? '';
      if (Object.hasOwn(cores, nome)) return cores[nome];
      cores = darCores(cores, ativos(), [nome]);
      guardar();
      return cores[nome];
    },
  };
}
