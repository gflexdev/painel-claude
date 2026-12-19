// test/fixtures/github-falso.js
// O GitHub das branches remotas (#247) respondido pelo runner falso: o `gh` do Mac lê a branch (GraphQL) e a apaga
// (`gh api -X DELETE`). `branches`: nome → { oid, data, aFrente, prs: [{ number, state, headRefOid }] }; a que não está
// nele não existe no GitHub. Nada sai da memória.

/** { run, scripts, apagadas, branches }; `falha` (opcional): (script) => Error para o `gh` falhar. */
export function githubFalso(branches = {}, { falha = () => null } = {}) {
  const scripts = [];
  const apagadas = [];
  const run = async (maquina, script) => {
    scripts.push([maquina.id, script]);
    const erro = falha(script);
    if (erro) throw erro;
    const apagar = /^gh api -X DELETE 'repos\/[^/]+\/[^/]+\/git\/refs\/heads\/([^']+)'$/.exec(script);
    if (apagar) {
      if (!branches[apagar[1]]) throw Object.assign(new Error('gh: Reference does not exist (HTTP 422)'), { codigo: 1 });
      apagadas.push(apagar[1]);
      delete branches[apagar[1]];
      return '';
    }
    const nome = /-f b='refs\/heads\/([^']+)'/.exec(script)?.[1];
    if (!script.startsWith('gh api graphql') || !nome) throw new Error(`script inesperado: ${script}`);
    const b = branches[nome];
    const ref = b && {
      target: { oid: b.oid, committedDate: b.data ?? '2026-12-17T10:00:00Z' },
      associatedPullRequests: { nodes: (b.prs ?? []).map((p) => ({ url: `https://github.com/gflexdev/loja/pull/${p.number}`, ...p })) },
    };
    return JSON.stringify({ data: { repository: { ref, base: b ? { compare: { aheadBy: b.aFrente ?? 1 } } : null } } });
  };
  return { run, scripts, apagadas, branches };
}
