// src/log-job.js
// Cliente do log-job (gflex/log-job, no Railway): os projetos do usuário e os últimos registros de um projeto.
// A chave vai só no cabeçalho x-api-key: nunca na URL, no log, na resposta da API nem no navegador. Sem LOG_JOB_URL
// e LOG_JOB_API_KEY ele fica desligado e o resto do painel segue igual. Erro vira um motivo curto (a mensagem).
export const TEMPO_LIMITE_MS = 5000;
export const CACHE_MS = 60_000;
/** A lista de projetos do log-job serve à gaveta "Sem projeto": muda pouco, e a gaveta não espera o Railway. */
export const CACHE_DOS_PROJETOS_MS = 10 * 60_000;
export const MOTIVOS = Object.freeze({
  desligado: 'desligado',
  chave: 'chave recusada',
  fora: 'fora do ar',
  invalida: 'resposta inválida',
});

const falha = (motivo) => new Error(motivo);
/** Só os campos que a página mostra: o resto do registro (repo, commit) não sai do servidor. */
const registroDaPagina = ({ description, status, machine, branch, loggedAt }) => ({ description, status, machine, branch, loggedAt });

/**
 * @param {{ url?: string, chave?: string, fetch?: typeof fetch, agora?: () => number }} deps url e chave vêm de
 *   LOG_JOB_URL e LOG_JOB_API_KEY; fetch e agora são trocados nos testes
 */
export function createLogJob({ url, chave, fetch = globalThis.fetch, agora = Date.now }) {
  const ligado = Boolean(url && chave);
  const base = String(url ?? '').replace(/\/+$/, '');
  /** nome em minúsculas → { em, valor }: a página do projeto não espera o Railway a cada visita. */
  const cache = new Map();
  let projetosGuardados = null;

  async function pedir(caminho) {
    if (!ligado) throw falha(MOTIVOS.desligado);
    let resposta;
    try {
      resposta = await fetch(`${base}${caminho}`, { headers: { 'x-api-key': chave, accept: 'application/json' }, signal: AbortSignal.timeout(TEMPO_LIMITE_MS) });
    } catch {
      throw falha(MOTIVOS.fora);
    }
    if (resposta.status === 401) throw falha(MOTIVOS.chave);
    if (resposta.status >= 500) throw falha(MOTIVOS.fora);
    if (!resposta.ok) throw falha(MOTIVOS.invalida);
    try {
      return await resposta.json();
    } catch {
      throw falha(MOTIVOS.invalida);
    }
  }

  return {
    ligado,
    /** Os projetos do usuário da chave: [{ nome, cliente }], com cache de 10 minutos (a falha não fica guardada). */
    async projetos() {
      if (projetosGuardados && agora() - projetosGuardados.em < CACHE_DOS_PROJETOS_MS) return projetosGuardados.valor;
      const lista = await pedir('/projects');
      if (!Array.isArray(lista) || lista.some((p) => typeof p?.name !== 'string')) throw falha(MOTIVOS.invalida);
      const valor = lista.map((p) => ({ nome: p.name, cliente: typeof p.client === 'string' && p.client ? p.client : null }));
      projetosGuardados = { em: agora(), valor };
      return valor;
    },
    /** Os últimos `limite` registros do projeto (o log-job compara o nome em minúsculas), com cache de 60 s. */
    async registros(nome, limite) {
      const chaveDoCache = String(nome).toLowerCase();
      const guardado = cache.get(chaveDoCache);
      if (guardado && agora() - guardado.em < CACHE_MS) return guardado.valor;
      const consulta = new URLSearchParams({ project: chaveDoCache, limit: String(limite) });
      const corpo = await pedir(`/logs?${consulta}`);
      if (!Array.isArray(corpo?.data)) throw falha(MOTIVOS.invalida);
      const valor = corpo.data.map(registroDaPagina);
      cache.set(chaveDoCache, { em: agora(), valor });
      return valor;
    },
  };
}
