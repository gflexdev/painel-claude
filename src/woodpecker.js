// src/woodpecker.js
// O Woodpecker da Mesa (spec da Mesa com Ações, 3.7): o cliente que lê os passos e o log de um Pipeline, e as rotas
// GET/POST /api/ajustes/woodpecker do bloco nos Ajustes. O token fica em config.json (0600), só o Mac grava, e ele
// nunca sai daqui: o GET devolve só { host, configurado }, e a autorização só vai ao host gravado com ele.
import { readBody, sendJson } from './http.js';

const PRAZO_MS = 10_000;
const LINHAS_DO_LOG = 40;
const MAX_BODY = 8 * 1024;
// Só caracteres visíveis: o token vai num cabeçalho.
const TOKEN = /^[\x21-\x7e]{1,4096}$/;
const EXECUCAO = /^\/repos\/(\d{1,9})\/pipeline\/(\d{1,9})(?:\/\d{1,4})?\/?$/;
const VENCEU = 'o token do Woodpecker venceu; troque nos Ajustes';
const FORA = 'o Woodpecker não respondeu';
// O mesmo vocabulário dos workflows na tela (public/mesa.js): ok, falhou, rodando e nao_rodou.
// `killed` é o cancelado (por um push mais novo ou à mão): não é falha.
const SITUACAO = { success: 'ok', failure: 'falhou', error: 'falhou', killed: 'cancelado', canceled: 'cancelado', running: 'rodando', pending: 'rodando', created: 'rodando', started: 'rodando', blocked: 'rodando' };

/** "https://ci.x" (só https, sem caminho, consulta nem usuário) → a origem; o resto → null. */
export function hostDoWoodpecker(valor) {
  if (typeof valor !== 'string' || !URL.canParse(valor.trim())) return null;
  const u = new URL(valor.trim());
  const limpo = u.protocol === 'https:' && !u.username && !u.password && u.pathname === '/' && !u.search && !u.hash;
  return limpo ? u.origin : null;
}

/** De `https://ci.x/repos/5/pipeline/17/1` → { origem, repoId: 5, numero: 17 }; de outra origem que não `host`, null. */
export function alvoDaExecucao(url, host) {
  if (typeof url !== 'string' || !URL.canParse(url)) return null;
  const u = new URL(url);
  const m = EXECUCAO.exec(u.pathname);
  if (!m || !host || u.origin !== host) return null;
  return { origem: u.origin, repoId: Number(m[1]), numero: Number(m[2]) };
}

const falha = (erro) => Object.assign(new Error(erro), { erro });
const segundos = (p) => (p.started > 0 && p.finished >= p.started ? p.finished - p.started : null);
const situacaoDe = (estado) => SITUACAO[estado] ?? 'nao_rodou';

/** O log da API (v2+: `data` em base64) → as últimas linhas, sem as vazias do fim. */
function ultimasLinhas(entradas) {
  const texto = (Array.isArray(entradas) ? entradas : []).map((e) => Buffer.from(String(e?.data ?? ''), 'base64').toString('utf8')).join('');
  return texto.replace(/\n+$/, '').split('\n').slice(-LINHAS_DO_LOG);
}

/**
 * @param {{ config: () => ({ host: string, token: string } | null), fetch?: typeof fetch, prazoMs?: number }} deps
 */
export function createWoodpecker({ config, fetch = globalThis.fetch, prazoMs = PRAZO_MS }) {
  const configurado = () => Boolean(config()?.token && config()?.host);

  async function ler(host, token, caminho, method = 'GET') {
    const corte = new AbortController();
    const relogio = setTimeout(() => corte.abort(), prazoMs);
    try {
      let resposta;
      try {
        // Sem seguir redirecionamento: o cabeçalho com o token não sai do host dos Ajustes.
        resposta = await fetch(`${host}${caminho}`, { method, headers: { Authorization: `Bearer ${token}` }, signal: corte.signal, redirect: 'error' });
      } catch {
        throw falha(FORA);
      }
      if (resposta.status === 401) throw falha(VENCEU);
      if (!resposta.ok) throw falha(`o Woodpecker respondeu ${resposta.status}`);
      try {
        return await resposta.json();
      } catch {
        throw falha(corte.signal.aborted ? FORA : 'o Woodpecker mandou uma resposta que não é JSON');
      }
    } finally {
      clearTimeout(relogio);
    }
  }

  /**
   * Por que não reexecutar esta execução: há push ou execução manual mais nova na branch dela, de outro commit, e o
   * reexecutar publicaria o código antigo. Sem isso, null.
   */
  async function codigoAntigo(c, alvo, bruto) {
    if (!bruto?.branch || !bruto.commit) throw falha('o Woodpecker não disse a branch desta execução');
    const lista = await ler(c.host, c.token, `/api/repos/${alvo.repoId}/pipelines?branch=${encodeURIComponent(bruto.branch)}&perPage=50`);
    if (!Array.isArray(lista)) throw falha('o Woodpecker não listou as execuções da branch');
    const nova = lista.find((p) => p.number > alvo.numero && p.branch === bruto.branch && ['push', 'manual'].includes(p.event) && p.commit !== bruto.commit);
    return nova
      ? `a branch ${bruto.branch} já tem a execução #${nova.number}, mais nova: reexecutar a #${alvo.numero} publicaria código antigo. No Woodpecker, rode o Pipeline na branch ${bruto.branch}`
      : null;
  }

  return {
    configurado,
    /** O motivo para não reexecutar a execução do `url` (codigoAntigo), ou null. Lança se o Woodpecker não responder. */
    async antigo(url) {
      const c = config();
      const alvo = configurado() ? alvoDaExecucao(url, c.host) : null;
      if (!alvo) return null;
      return codigoAntigo(c, alvo, await ler(c.host, c.token, `/api/repos/${alvo.repoId}/pipelines/${alvo.numero}`));
    },
    /**
     * Os workflows e passos do Pipeline da execução, e as últimas 40 linhas do primeiro passo que falhou. Sem token,
     * null; com erro, { erro } (o 401, o tempo-limite, a origem que não é a dos Ajustes).
     */
    async pipeline(url) {
      if (!configurado()) return null;
      const c = config();
      const alvo = alvoDaExecucao(url, c.host);
      if (!alvo) return { erro: 'a execução não é do Woodpecker dos Ajustes' };
      try {
        const bruto = await ler(c.host, c.token, `/api/repos/${alvo.repoId}/pipelines/${alvo.numero}`);
        const workflows = (Array.isArray(bruto?.workflows) ? bruto.workflows : []).map((w) => ({
          nome: String(w.name ?? ''), situacao: situacaoDe(w.state),
          passos: (Array.isArray(w.children) ? w.children : []).map((p) => ({ id: Number(p.id), nome: String(p.name ?? ''), situacao: situacaoDe(p.state), duracao: segundos(p) })),
        }));
        const caiu = workflows.flatMap((w) => w.passos).find((p) => p.situacao === 'falhou' && Number.isInteger(p.id));
        let log = null;
        if (caiu) {
          // O log é um extra: se ele falhar, os passos ficam.
          log = await ler(c.host, c.token, `/api/repos/${alvo.repoId}/logs/${alvo.numero}/${caiu.id}`)
            .then((entradas) => ({ passo: caiu.nome, linhas: ultimasLinhas(entradas) }), () => null);
        }
        // Sem resposta da lista, o botão fica: o reexecutar confere de novo antes do POST.
        const antigo = await codigoAntigo(c, alvo, bruto).then(Boolean, () => false);
        return { workflows, log, ...(antigo && { antigo }) };
      } catch (error) {
        return { erro: error.erro ?? FORA };
      }
    },
    /**
     * Reexecuta o Pipeline da execução (POST na API): { numero, url } da execução nova. Lança com a mensagem para a
     * Divergência: sem token, de outra origem, o 401, o tempo-limite e a resposta sem número.
     */
    async reexecutar(url) {
      if (!configurado()) throw falha('sem o token do Woodpecker nos Ajustes');
      const c = config();
      const alvo = alvoDaExecucao(url, c.host);
      if (!alvo) throw falha('a execução não é do Woodpecker dos Ajustes');
      const motivo = await codigoAntigo(c, alvo, await ler(c.host, c.token, `/api/repos/${alvo.repoId}/pipelines/${alvo.numero}`));
      if (motivo) throw falha(motivo);
      const nova = await ler(c.host, c.token, `/api/repos/${alvo.repoId}/pipelines/${alvo.numero}`, 'POST');
      const numero = Number(nova?.number);
      if (!Number.isInteger(numero) || numero <= 0) throw falha('o Woodpecker não devolveu o número da execução nova');
      return { numero, url: `${c.host}/repos/${alvo.repoId}/pipeline/${numero}` };
    },
  };
}

/**
 * GET/POST /api/ajustes/woodpecker. O POST ({ host, token } ou { tirar: true }) só pelo Mac.
 * @param {{ ler: () => ({host, token}|null), gravar: (valor) => void, isLoopback, hasToken, log? }} deps
 */
export function createWoodpeckerRoutes({ ler, gravar, isLoopback, hasToken, log = () => {} }) {
  const leitura = (req) => ({ host: ler()?.host ?? null, configurado: Boolean(ler()?.token), canChange: isLoopback(req) });
  const erro = (res, status, texto) => sendJson(res, status, { success: false, error: texto });

  async function mudar(req, res) {
    if (!isLoopback(req)) {
      req.resume();
      return erro(res, 403, 'para mudar os Ajustes, abra o painel no Mac');
    }
    let corpo;
    try {
      corpo = JSON.parse((await readBody(req, MAX_BODY)) || '{}');
    } catch (error) {
      if (error.status) throw error;
      return erro(res, 400, 'JSON inválido');
    }
    if (corpo?.tirar === true) {
      gravar(null);
      log('token do Woodpecker tirado pelo Mac');
      return sendJson(res, 200, { success: true, data: leitura(req) });
    }
    const host = hostDoWoodpecker(corpo?.host);
    if (!host) return erro(res, 400, 'o endereço é https:// e sem caminho, como https://ci.exemplo.com');
    if (typeof corpo.token !== 'string' || !TOKEN.test(corpo.token)) return erro(res, 400, 'cole o token inteiro, sem espaços');
    gravar({ host, token: corpo.token });
    log(`token do Woodpecker trocado pelo Mac (${host})`);
    return sendJson(res, 200, { success: true, data: leitura(req) });
  }

  return {
    /** Devolve false quando o caminho não é destas rotas. */
    async handle(req, res, url) {
      if (url.pathname !== '/api/ajustes/woodpecker' || !['GET', 'POST'].includes(req.method)) return false;
      if (!hasToken(req, url)) {
        req.resume();
        erro(res, 401, 'token inválido');
      } else if (req.method === 'GET') sendJson(res, 200, { success: true, data: leitura(req) });
      else await mudar(req, res);
      return true;
    },
  };
}
