// src/branch-remota.js
// A branch remota `painel/…` de uma sessão, ao concluir a Demanda (#247, ADR 0015): o `gh` do Mac do painel lê no
// GitHub se ela existe, os PRs dela e quantos commits ela tem à frente da base, e a apaga quando o PR foi mergeado com
// a ponta dela. A sem PR mergeado só sai com o OK do dono (a pergunta da página da Demanda). O repositório vem da URL do
// `origin` que o worktree guardou ao nascer (src/worktree.js).
import { MAC_ID } from './config.js';
import { aspas } from './remoto.js';

const MAC = Object.freeze({ id: MAC_ID, nome: 'Mac', tipo: 'mac' });
const GH_MS = 20_000;
/** A branch que o painel cria (src/worktree.js): só ela vai na URL do DELETE. */
const BRANCH_DO_PAINEL = /^painel\/[a-z0-9][a-z0-9-]*$/;

/** A URL do origin (https, ssh ou um apelido do ~/.ssh/config) → `dono/repo`, ou null. */
export function repoDaOrigem(url) {
  const achado = /[:/]([A-Za-z0-9][A-Za-z0-9-]{0,38})\/([\w.-]{1,100}?)(?:\.git)?\/?$/.exec(String(url ?? '').trim());
  return achado ? `${achado[1]}/${achado[2]}` : null;
}

function partesDa(sessao) {
  const repo = repoDaOrigem(sessao.origem);
  if (!repo) throw new Error(`não sei o repositório do GitHub do origin ${sessao.origem ?? '(sem origin)'}`);
  if (!BRANCH_DO_PAINEL.test(sessao.branch)) throw new Error(`branch fora do padrão do painel: ${sessao.branch}`);
  const [dono, nome] = repo.split('/');
  return { dono, nome };
}

// Os PRs com esta branch como cabeça (5 bastam) e a comparação com a base, numa consulta só.
const CONSULTA = `query($o: String!, $r: String!, $b: String!, $base: String!) { repository(owner: $o, name: $r) {
  ref(qualifiedName: $b) { target { oid ... on Commit { committedDate } }
  associatedPullRequests(first: 5, states: [OPEN, CLOSED, MERGED], orderBy: { field: CREATED_AT, direction: DESC }) {
  nodes { number url state headRefOid } } }
  base: ref(qualifiedName: $base) { compare(headRef: $b) { aheadBy } } } }`;

/** O `gh api graphql` que lê a branch da sessão: a ponta, os PRs dela e os commits à frente da base. */
export function scriptDaBranch(sessao) {
  const { dono, nome } = partesDa(sessao);
  return `gh api graphql -f query=${aspas(CONSULTA)} -f o=${aspas(dono)} -f r=${aspas(nome)} `
    + `-f b=${aspas(`refs/heads/${sessao.branch}`)} -f base=${aspas(`refs/heads/${sessao.base || 'main'}`)}`;
}

/** O `gh api -X DELETE` da ref da branch da sessão (só `painel/…`). */
export function scriptDeApagar(sessao) {
  const { dono, nome } = partesDa(sessao);
  return `gh api -X DELETE ${aspas(`repos/${dono}/${nome}/git/refs/heads/${sessao.branch}`)}`;
}

/**
 * A resposta do GraphQL → o que fazer com a branch: { existe: false }; { existe, mergeada: true } quando um PR foi
 * mergeado com a ponta dela (o commit que foi junto é o último); senão { existe, mergeada: false, info } com o que a
 * pergunta mostra: o PR (aberto, fechado sem merge ou mergeado com commit depois), os commits à frente da base, quando
 * foi o último e a ponta (`oid`), para o Apagar conferir que nada subiu depois da pergunta.
 */
export function situacaoDaBranch(json) {
  const repositorio = json?.data?.repository;
  if (!repositorio) throw new Error('o repositório não existe ou o gh do Mac não tem acesso a ele');
  const { ref } = repositorio;
  if (!ref) return { existe: false };
  const prs = ref.associatedPullRequests.nodes;
  if (prs.some((p) => p.state === 'MERGED' && p.headRefOid === ref.target.oid)) return { existe: true, mergeada: true };
  const pr = prs.find((p) => p.state === 'OPEN') ?? prs.find((p) => p.state === 'MERGED') ?? prs[0];
  return {
    existe: true,
    mergeada: false,
    info: {
      pr: pr ? { numero: pr.number, url: pr.url, estado: pr.state, depoisDoMerge: pr.state === 'MERGED' } : null,
      aFrente: repositorio.base?.compare?.aheadBy ?? null,
      ultimoEm: Date.parse(ref.target.committedDate) || null,
      oid: ref.target.oid,
    },
  };
}

/** O motivo da falha do `gh` em uma linha (o runner já diz "demorou demais" e "o Mac dormiu"). */
function motivoDo(error) {
  const texto = `${error.stderr ?? ''}\n${error.message}`;
  if (error.codigo === 127 || /gh: (command )?not found/.test(texto)) return 'o gh não está instalado no Mac';
  if (/gh auth login|GH_TOKEN/.test(texto)) return 'o gh do Mac está sem login';
  return error.message.replace(/^gh:\s*/, '').replace(/[.\s]+$/, '') || 'o gh falhou';
}

/** As duas operações pelo runner da Carga, sempre no Mac do painel. Lançam Error com o motivo para a pessoa. */
export function createBranchesRemotas({ run }) {
  const gh = async (script) => {
    try {
      return await run(MAC, script, { timeout: GH_MS });
    } catch (error) {
      throw Object.assign(new Error(motivoDo(error)), { gh: error });
    }
  };
  return {
    async ler(sessao) {
      const saida = await gh(scriptDaBranch(sessao));
      let json;
      try {
        json = JSON.parse(saida);
      } catch {
        throw new Error('o gh do Mac respondeu algo que não é JSON');
      }
      return situacaoDaBranch(json);
    },
    /** A branch que já não está no GitHub conta como apagada. */
    async apagar(sessao) {
      try {
        await gh(scriptDeApagar(sessao));
      } catch (error) {
        if (!/Reference does not exist/i.test(`${error.gh?.stderr ?? ''}\n${error.message}`)) throw error;
      }
    },
  };
}
