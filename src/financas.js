// src/financas.js
// A visão Finanças (#/financas): o painel, no Mac, lê o serviço `financas` (GET /api/proximos-30-dias, atrás do Access
// da Cloudflare) e entrega a Projeção às Telas. Também manda cada Aviso de finanças novo, uma vez, por Web Push.
// O endereço e as credenciais vêm de config.financas (src/config.js) e nunca vão ao log, à resposta ou ao Aviso.
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { sendJson } from './http.js';

export const ROTA_DE_FINANCAS = '/api/financas';
/** O serviço é lido no máximo uma vez por minuto, por mais Telas abertas que haja. */
export const VALIDADE_DE_FINANCAS_MS = 60_000;
/** O tique que manda os Avisos novos. */
export const TIQUE_DE_FINANCAS_MS = 15 * 60_000;
const TEMPO_DO_SERVICO_MS = 15_000;
const MAX_ENVIADOS = 500;

/** A forma mínima da Projeção; o que vier fora dela é erro do serviço, não dado. */
const ehProjecao = (p) => p && typeof p === 'object' && Array.isArray(p.accounts) && Array.isArray(p.avisos) && typeof p.today === 'string';

/** O motivo da falha em uma linha, sem endereço nem credencial. */
function motivoDaFalha(error) {
  if (error?.status === 401 || error?.status === 403 || (error?.status >= 300 && error?.status < 400)) return 'o serviço recusou as credenciais (confira financas no config.json)';
  if (error?.status) return `o serviço respondeu ${error.status}`;
  if (error?.name === 'TimeoutError' || error?.name === 'AbortError') return 'o serviço demorou demais para responder';
  return error?.message === 'resposta inválida' ? 'o serviço devolveu algo que não é a Projeção' : 'sem resposta do serviço';
}

/** Transporte de verdade: GET com fetch, sem seguir redirecionamento (o Access redireciona para o login quando recusa: vira 3xx). */
export async function lerDoServico({ url, token, accessId, accessSecret }) {
  const response = await fetch(`${url}/api/proximos-30-dias`, {
    redirect: 'manual',
    signal: AbortSignal.timeout(TEMPO_DO_SERVICO_MS),
    headers: { Authorization: `Bearer ${token}`, 'CF-Access-Client-Id': accessId, 'CF-Access-Client-Secret': accessSecret, Accept: 'application/json' },
  });
  if (!response.ok) throw Object.assign(new Error('http'), { status: response.status });
  return response.json();
}

/**
 * A Projeção com cache: `ler()` devolve { configurado, projecao, erro, lidoEm, tentouEm }. Sem config, `configurado:
 * false`. Com erro, a Projeção é a última boa (ou null). Pedidos juntos durante a leitura esperam a mesma.
 * @param {{ config: () => (object | null), ler?: Function, agora?: () => number, validade?: number }} deps
 */
export function createFinancas({ config, ler = lerDoServico, agora = Date.now, validade = VALIDADE_DE_FINANCAS_MS }) {
  let ultima = null;
  let lendo = null;
  async function buscar(ajuste) {
    const tentouEm = agora();
    try {
      const projecao = await ler(ajuste);
      if (!ehProjecao(projecao)) throw new Error('resposta inválida');
      ultima = { configurado: true, projecao, erro: null, lidoEm: tentouEm, tentouEm };
    } catch (error) {
      ultima = { configurado: true, projecao: ultima?.projecao ?? null, erro: motivoDaFalha(error), lidoEm: ultima?.lidoEm ?? null, tentouEm };
    }
    return ultima;
  }
  return {
    ler() {
      const ajuste = config();
      if (!ajuste) return Promise.resolve({ configurado: false, projecao: null, erro: null, lidoEm: null, tentouEm: null });
      // A falha também vale o minuto: o serviço fora do ar não leva uma leitura por Tela aberta.
      if (ultima && agora() - ultima.tentouEm < validade) return Promise.resolve(ultima);
      lendo ??= buscar(ajuste).finally(() => { lendo = null; });
      return lendo;
    },
  };
}

/** GET /api/financas → { success, data: { configurado, projecao, erro, lidoEm, tentouEm } }, só com o token das Telas. */
export function createFinancasRoutes({ financas, hasToken }) {
  return {
    async handle(req, res, url) {
      if (url.pathname !== ROTA_DE_FINANCAS) return false;
      req.resume();
      if (req.method !== 'GET') sendJson(res, 405, { success: false, error: 'método não permitido' });
      else if (!hasToken(req, url)) sendJson(res, 401, { success: false, error: 'token inválido' });
      else sendJson(res, 200, { success: true, data: await financas.ler() });
      return true;
    },
  };
}

function lerEnviados(file) {
  try {
    const raw = JSON.parse(readFileSync(file, 'utf8'));
    return new Set((Array.isArray(raw.enviados) ? raw.enviados : []).filter((id) => typeof id === 'string'));
  } catch {
    return new Set();
  }
}

/**
 * Os Avisos de finanças: cada um que passa a `active` sai uma vez por Web Push, só com o texto (sem valor: aparece na
 * tela bloqueada). Os ids enviados ficam em `file`, para o reinício não repetir; os que a Projeção já não traz saem
 * da lista (um Aviso que voltar a existir avisa de novo). Leitura com erro não mexe em nada.
 * @param {{ financas: { ler: Function }, push: { send: Function }, file: string, onError?: Function }} deps
 */
export function createAvisosDeFinancas({ financas, push, file, onError = () => {} }) {
  const enviados = lerEnviados(file);
  const gravar = () => {
    try {
      writeFileSync(`${file}.tmp`, `${JSON.stringify({ enviados: [...enviados].slice(-MAX_ENVIADOS) }, null, 2)}\n`, { mode: 0o600 });
      renameSync(`${file}.tmp`, file);
    } catch (error) {
      onError('falha ao salvar financas-avisos.json', error);
    }
  };
  return {
    async tique() {
      const lida = await financas.ler();
      if (!lida.projecao || lida.erro) return;
      const presentes = new Set(lida.projecao.avisos.map((a) => a.id));
      const novos = lida.projecao.avisos.filter((a) => a.active === true && typeof a.id === 'string' && typeof a.text === 'string' && !enviados.has(a.id));
      let mudou = false;
      for (const id of [...enviados]) if (!presentes.has(id)) mudou = enviados.delete(id) || mudou;
      for (const aviso of novos) {
        const { sent } = await push.send({ status: 'financas', text: aviso.text, avisoId: aviso.id });
        // Sem aparelho que recebeu, tenta de novo no próximo tique (inclusive quando ainda não há aparelho inscrito).
        if (sent > 0) {
          enviados.add(aviso.id);
          mudou = true;
        }
      }
      if (mudou) gravar();
    },
  };
}
