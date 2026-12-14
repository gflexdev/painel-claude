// src/financas.js
// A visão Finanças (#/financas): o painel, no Mac, lê o serviço `financas` (GET /api/proximos-30-dias, atrás do Access
// da Cloudflare) e entrega a Projeção às Telas. Também manda cada Aviso de finanças novo, uma vez, por Web Push.
// E repassa ao serviço o extrato OFX que o dono envia numa Conta manual (POST /api/contas-manuais/<id>/extrato).
// O endereço e as credenciais vêm de config.financas (src/config.js) e nunca vão ao log, à resposta ou ao Aviso; o
// arquivo e os valores do extrato não vão ao log nem ficam no painel.
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { readBody, sendJson } from './http.js';

export const ROTA_DE_FINANCAS = '/api/financas';
/** O envio do extrato de uma Conta manual: o id é o uuid que vem depois de `manual:` (outro texto não chega ao serviço). */
const ROTA_DO_EXTRATO = /^\/api\/financas\/contas-manuais\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/extrato$/i;
/** O mesmo limite do serviço (2 MB): o painel não carrega o que ele recusaria. */
export const LIMITE_DO_EXTRATO = 2 * 1024 * 1024;
const TEMPO_DO_ENVIO_MS = 60_000;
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

/** Transporte de verdade do envio: o OFX como veio, sem seguir redirecionamento. Devolve o status e o JSON (ou null). */
export async function enviarAoServico({ url, token, accessId, accessSecret }, id, arquivo) {
  const response = await fetch(`${url}/api/contas-manuais/${id}/extrato`, {
    method: 'POST',
    redirect: 'manual',
    signal: AbortSignal.timeout(TEMPO_DO_ENVIO_MS),
    headers: {
      Authorization: `Bearer ${token}`, 'CF-Access-Client-Id': accessId, 'CF-Access-Client-Secret': accessSecret,
      'Content-Type': 'application/octet-stream', Accept: 'application/json',
    },
    body: arquivo,
  });
  let corpo = null;
  try { corpo = await response.json(); } catch { /* sem corpo (o login do Access, um 502 do túnel) */ }
  return { status: response.status, corpo };
}

const ehContagem = (c) => c && Number.isInteger(c.added) && Number.isInteger(c.repeated) && typeof c.balanceUpdated === 'boolean';
const ehPeriodo = (p) => p && typeof p.start === 'string' && typeof p.end === 'string';

/**
 * A recusa do serviço em um tipo que a tela sabe dizer (quadro Financas-Extrato). Os 400 vêm pela mensagem do serviço
 * (gflexdev/financas, statement/); mensagem que o painel não conhece vira `recusado`, e a tela mostra a do serviço.
 */
export function tipoDaRecusa(status, mensagem = '') {
  if (status === 400) {
    if (/^O arquivo é de outra conta/.test(mensagem)) return 'outra-conta';
    if (/^O arquivo não é um OFX|incompleto ou quebrado/.test(mensagem)) return 'invalido';
    return 'recusado';
  }
  if (status === 404) return 'sem-conta';
  if (status === 413) return 'grande';
  if (status === 415) return 'recusado';
  if (status === 401 || status === 403 || (status >= 300 && status < 400)) return 'credenciais';
  return 'fora';
}

/**
 * A Projeção com cache: `ler()` devolve { configurado, projecao, erro, lidoEm, tentouEm }. Sem config, `configurado:
 * false`. Com erro, a Projeção é a última boa (ou null). Pedidos juntos durante a leitura esperam a mesma.
 * @param {{ config: () => (object | null), ler?: Function, agora?: () => number, validade?: number }} deps
 */
export function createFinancas({ config, ler = lerDoServico, enviar = enviarAoServico, agora = Date.now, validade = VALIDADE_DE_FINANCAS_MS }) {
  let ultima = null;
  let lendo = null;
  // Sobe a cada extrato importado: a leitura que começou antes dele não volta a ser a última.
  let geracao = 0;
  async function buscar(ajuste) {
    const tentouEm = agora();
    const minha = geracao;
    let lida;
    try {
      const projecao = await ler(ajuste);
      if (!ehProjecao(projecao)) throw new Error('resposta inválida');
      lida = { configurado: true, projecao, erro: null, lidoEm: tentouEm, tentouEm };
    } catch (error) {
      lida = { configurado: true, projecao: ultima?.projecao ?? null, erro: motivoDaFalha(error), lidoEm: ultima?.lidoEm ?? null, tentouEm };
    }
    if (minha === geracao) ultima = lida;
    return lida;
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
    /**
     * Repassa o OFX de uma Conta manual ao serviço. Devolve { status, contagens } ou { status, tipo, erro }: `erro` é a
     * mensagem do serviço (sem valores) ou o motivo da falha, nunca o arquivo. Importado, a próxima leitura vai ao serviço.
     */
    async importar(id, arquivo) {
      const ajuste = config();
      if (!ajuste) return { status: 409, tipo: 'nao-configurado', erro: 'Finanças não está ligada neste painel' };
      let resposta;
      try {
        resposta = await enviar(ajuste, id, arquivo);
      } catch {
        return { status: 502, tipo: 'fora', erro: 'o serviço de Finanças não respondeu' };
      }
      const { status, corpo } = resposta;
      if (status >= 200 && status < 300 && ehContagem(corpo)) {
        geracao += 1;
        ultima = null;
        lendo = null;
        const { added, repeated, balanceUpdated, period } = corpo;
        return { status: 200, contagens: { added, repeated, balanceUpdated, period: ehPeriodo(period) ? { start: period.start, end: period.end } : null } };
      }
      const mensagem = typeof corpo?.message === 'string' ? corpo.message.slice(0, 300) : '';
      const tipo = status >= 200 && status < 300 ? 'fora' : tipoDaRecusa(status, mensagem);
      if (tipo === 'fora' || tipo === 'credenciais') return { status: 502, tipo, erro: tipo === 'fora' ? 'o serviço de Finanças não respondeu' : motivoDaFalha({ status }) };
      return { status, tipo, erro: mensagem || `o serviço respondeu ${status}` };
    },
  };
}

/**
 * GET /api/financas → { success, data: { configurado, projecao, erro, lidoEm, tentouEm } } e
 * POST /api/financas/contas-manuais/<id>/extrato (o OFX no corpo, até 2 MB) → { success, data: contagens } ou
 * { success: false, tipo, error }. As duas só com o token das Telas.
 */
export function createFinancasRoutes({ financas, hasToken }) {
  return {
    async handle(req, res, url) {
      const envio = url.pathname.match(ROTA_DO_EXTRATO);
      if (envio) {
        if (req.method !== 'POST' || !hasToken(req, url)) {
          req.resume();
          if (req.method !== 'POST') sendJson(res, 405, { success: false, error: 'método não permitido' });
          else sendJson(res, 401, { success: false, error: 'token inválido' });
          return true;
        }
        let arquivo;
        try {
          arquivo = await readBody(req, LIMITE_DO_EXTRATO, null);
        } catch (error) {
          if (error?.status === 413) sendJson(res, 413, { success: false, tipo: 'grande', error: 'o arquivo passa de 2 MB' });
          else sendJson(res, 400, { success: false, tipo: 'incompleto', error: 'o arquivo não chegou inteiro. Envie de novo' });
          return true;
        }
        const r = await financas.importar(envio[1].toLowerCase(), arquivo);
        sendJson(res, r.status, r.contagens ? { success: true, data: r.contagens } : { success: false, tipo: r.tipo, error: r.erro });
        return true;
      }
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
