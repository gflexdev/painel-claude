// src/financas.js
// A visão Finanças (#/financas): o painel, no Mac, lê o serviço `financas` (GET /api/proximos-30-dias, atrás do Access
// da Cloudflare) e entrega a Projeção às Telas. Também manda cada Aviso de finanças novo, uma vez, por Web Push.
// E repassa ao serviço o extrato OFX que o dono envia numa Conta manual (POST /api/contas-manuais/<id>/extrato) e os
// Gastos do mês (#154): a leitura dos Gastos e das Transações e a correção e o Extraordinário de uma Transação.
// O endereço e as credenciais vêm de config.financas (src/config.js) e nunca vão ao log, à resposta ou ao Aviso; o
// arquivo e os valores do extrato não vão ao log nem ficam no painel.
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { readBody, sendJson } from './http.js';

export const ROTA_DE_FINANCAS = '/api/financas';
/** Um uuid (o id de uma Conta manual, de uma Categoria, de uma Regra), para montar as expressões abaixo. */
const UUID_TEXTO = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
/** O envio do extrato de uma Conta manual: o id é o uuid que vem depois de `manual:` (outro texto não chega ao serviço). */
const ROTA_DO_EXTRATO = new RegExp(`^/api/financas/contas-manuais/(${UUID_TEXTO})/extrato$`, 'i');
/** O mesmo limite do serviço (2 MB): o painel não carrega o que ele recusaria. */
export const LIMITE_DO_EXTRATO = 2 * 1024 * 1024;
const TEMPO_DO_ENVIO_MS = 60_000;
/** Os Gastos do mês: o painel repassa ao serviço, sem guardar. O caminho só leva o que passou por estes formatos. */
const ROTA_DOS_GASTOS = '/api/financas/gastos';
const ROTA_DO_EM_ABERTO = '/api/financas/gastos/em-aberto';
/** Os Gastos em série (gflexdev/financas#48): os meses por Categoria até o mês e o ritmo dele. */
const ROTA_DA_SERIE = '/api/financas/gastos/serie';
const ROTA_DAS_CATEGORIAS = '/api/financas/categorias';
/** POST, para o trecho da descrição não ir na URL (nem no log de acesso de quem estiver no caminho). */
const ROTA_DA_PREVIA = '/api/financas/regras/previa';
/** O Extrato (gflexdev/financas#42): POST, para a busca pela descrição não ir na URL. Só estes campos chegam ao serviço. */
const ROTA_DA_BUSCA = '/api/financas/extrato';

/** As Regras pela tela (gflexdev/financas#43): a lista (GET) e cada Regra pelo id (PUT edita, DELETE apaga). */
const ROTA_DAS_REGRAS = '/api/financas/regras';
const ROTA_DA_REGRA = /^\/api\/financas\/regras\/([^/]+)$/;
const UUID = new RegExp(`^${UUID_TEXTO}$`, 'i');
const ROTA_DA_CATEGORIA = new RegExp(`^/api/financas/gastos/categorias/(${UUID_TEXTO})/transacoes$`, 'i');
/** A área Compromissos (gflexdev/financas#36): os Financiamentos, os Compromissos à mão, as Contas fixas do mês e os Lançamentos previstos (#38). */
const ROTA_DOS_COMPROMISSOS = '/api/financas/compromissos';
/** A área Cartões (gflexdev/financas#40): `mes` é opcional e vai como `month` (a análise do mês, #41). */
const ROTA_DOS_CARTOES = '/api/financas/cartoes';
/** O caixa do Resumo com outro horizonte (gflexdev/financas#46): a Projeção de 30, 60 ou 90 dias, só para o gráfico. */
const ROTA_DO_CAIXA = '/api/financas/caixa';
const HORIZONTES = new Set(['30', '60', '90']);
const ROTA_DA_TRANSACAO = /^\/api\/financas\/transacoes\/([^/]{1,600})\/(correcao|extraordinario)$/;
/** A área Divergências (gflexdev/financas#44): a fila (GET) e o dar por conferida de uma (PUT, com a nota opcional). */
const ROTA_DAS_DIVERGENCIAS = '/api/financas/divergencias';
const ROTA_DA_CONFERIDA = /^\/api\/financas\/divergencias\/([^/]{1,3600})\/conferida$/;
/**
 * A chave estável do serviço (divergences/divergences.ts), como o PUT dele aceita: de 1 a 300 letras. A de um ref OFX
 * traz o fitid livre (barra, espaço), por isso vai codificada no caminho, daqui e da tela.
 */
const ehChaveDaDivergencia = (chave) => chave.length >= 1 && chave.length <= 300;
const NOTA_INVALIDA = 'o pedido não é { note } com a nota de até 200 letras';
/** A área Contas (gflexdev/financas#34): as Conexões e as Reservas, sem parâmetro. */
const ROTAS_DAS_CONTAS = {
  '/api/financas/conexoes': ['/api/conexoes', (r) => ehObjeto(r) && Array.isArray(r.connections)],
  '/api/financas/investimentos': ['/api/investimentos', (r) => ehObjeto(r) && typeof r.total === 'number' && Array.isArray(r.groups)],
};
/** A linha do saldo de uma conta (gflexdev/financas#47): o `ref` da conta, como na Projeção, que o serviço valida de novo. */
const ROTA_DOS_SALDOS = /^\/api\/financas\/contas\/([^/]{1,200})\/saldos$/;
const REF_DA_CONTA = new RegExp(`^(?:pluggy:[\\w-]{1,100}|manual:${UUID_TEXTO})$`);
/** O `ref` das listas do serviço (spending/overrides.service.ts): `pluggy:<id>` ou `ofx:<conta>:<fitid>`. */
export const REF_DA_TRANSACAO = new RegExp(`^(?:pluggy:[\\w-]+|ofx:${UUID_TEXTO}:.+)$`, 'i');
const LADOS = new Set(['casa', 'gflex']);
const MES = /^\d{4}-(0[1-9]|1[0-2])$/;

// Cada campo da busca do Extrato e da edição da Regra, com o tipo e o tamanho que o serviço aceita (painel.controller.ts e
// mcp/schemas.ts de gflexdev/financas): o que não passa é 400 aqui e não chega ao serviço.
const umDe = (...valores) => (v) => valores.includes(v);
const texto = (max) => (v) => typeof v === 'string' && v.trim() !== '' && v.length <= max;
const ehUuid = (v) => typeof v === 'string' && UUID.test(v);
const ehRefDaConta = (v) => typeof v === 'string' && REF_DA_CONTA.test(v);
const ehData = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
const ouNulo = (ehValido) => (v) => v === null || ehValido(v);
const LADO = umDe('casa', 'gflex');
const CAMPOS_DA_BUSCA = {
  side: LADO, accountRef: ehRefDaConta, from: ehData, to: ehData,
  nature: umDe('gasto', 'movimentacao_interna', 'retirada', 'repasse_esposa', 'entrada'),
  categoryId: ehUuid, open: (v) => typeof v === 'boolean', search: texto(200),
  // O nextCursor do serviço (a data e o ref da última linha, em base64url): curto, mas o fitid do OFX é livre.
  cursor: texto(1000), limit: (v) => Number.isInteger(v) && v >= 1 && v <= 200,
};
const CAMPOS_DA_REGRA = {
  match: texto(200), side: ouNulo(LADO), accountRef: ouNulo(ehRefDaConta), sign: ouNulo(umDe('saida', 'entrada')),
  categoryId: ouNulo(ehUuid), nature: ouNulo(umDe('movimentacao_interna', 'retirada', 'repasse_esposa')),
};
/** O corpo só com campos conhecidos, cada um no formato dele. */
const conforme = (corpo, campos) => Boolean(corpo) && Object.entries(corpo).every(([k, v]) => Object.hasOwn(campos, k) && campos[k](v));
/** A correção é um objeto pequeno (Categoria, natureza, Regra com o trecho). */
const LIMITE_DA_CORRECAO = 4096;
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

/**
 * Transporte de verdade dos Gastos: GET, ou PUT com o JSON, sem seguir redirecionamento. `caminho` já vem validado.
 * Devolve o status e o JSON (ou null).
 */
export async function pedirAoServico({ url, token, accessId, accessSecret }, metodo, caminho, corpo) {
  const response = await fetch(`${url}${caminho}`, {
    method: metodo,
    redirect: 'manual',
    signal: AbortSignal.timeout(TEMPO_DO_SERVICO_MS),
    headers: {
      Authorization: `Bearer ${token}`, 'CF-Access-Client-Id': accessId, 'CF-Access-Client-Secret': accessSecret, Accept: 'application/json',
      ...(corpo === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    body: corpo === undefined ? undefined : JSON.stringify(corpo),
  });
  let json = null;
  try { json = await response.json(); } catch { /* sem corpo */ }
  return { status: response.status, corpo: json };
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
export function createFinancas({ config, ler = lerDoServico, enviar = enviarAoServico, pedir = pedirAoServico, agora = Date.now, validade = VALIDADE_DE_FINANCAS_MS }) {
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
    /**
     * Repassa um pedido dos Gastos ao serviço. Devolve { status: 200, data } ou { status, tipo, erro }: a recusa do
     * serviço (400, 404) vem com a mensagem dele, para o dono; fora do ar e credenciais viram 502. `ehValido` confere a
     * forma do que voltou: fora dela é o serviço que falhou, não dado.
     */
    async repassar(metodo, caminho, corpo, ehValido = () => true) {
      const ajuste = config();
      if (!ajuste) return { status: 409, tipo: 'nao-configurado', erro: 'Finanças não está ligada neste painel' };
      let resposta;
      try {
        resposta = await pedir(ajuste, metodo, caminho, corpo);
      } catch (error) {
        return { status: 502, tipo: 'fora', erro: motivoDaFalha(error) };
      }
      const { status, corpo: json } = resposta;
      if (status >= 200 && status < 300) {
        return json !== null && ehValido(json) ? { status: 200, data: json } : { status: 502, tipo: 'fora', erro: 'o serviço devolveu algo que o painel não esperava' };
      }
      if (status === 400 || status === 404) {
        const mensagem = typeof json?.message === 'string' ? json.message.slice(0, 300) : '';
        return { status, tipo: 'recusado', erro: mensagem || `o serviço respondeu ${status}` };
      }
      const tipo = tipoDaRecusa(status) === 'credenciais' ? 'credenciais' : 'fora';
      return { status: 502, tipo, erro: motivoDaFalha({ status }) };
    },
  };
}

const ehRelatorio = (r) => r && typeof r === 'object' && Array.isArray(r.categories) && Array.isArray(r.extraordinary?.transactions) && Number.isInteger(r.openCount);
const ehObjeto = (r) => r && typeof r === 'object' && !Array.isArray(r);
const ehAreaDosCompromissos = (r) => ehObjeto(r) && ['financiamentos', 'compromissos', 'contasFixas', 'lancamentos'].every((k) => Array.isArray(r[k]));
const ehSerie = (r) => ehObjeto(r) && ['categories', 'months', 'pace'].every((k) => Array.isArray(r[k]));
const ehAreaDosCartoes = (r) => ehObjeto(r) && Array.isArray(r.cartoes);
const ehPrevia = (r) => ehObjeto(r) && Number.isInteger(r.matches) && Number.isInteger(r.decides);
const ehFila = (r) => ehObjeto(r) && Array.isArray(r.divergencias);
const ehConferida = (r) => ehObjeto(r) && r.conferida === true;
/** Só `note`, vazia (null ou ausente) ou um texto de até 200 letras, como o serviço aceita. */
const ehPedidoDaConferida = (c) =>
  ehObjeto(c) && Object.keys(c).every((k) => k === 'note') &&
  (c.note === undefined || c.note === null || (typeof c.note === 'string' && c.note.trim() !== '' && c.note.length <= 200));
const ehRegra = (r) => ehObjeto(r) && typeof r.id === 'string' && typeof r.match === 'string' && Number.isInteger(r.decides);
const ehListaDeRegras = (r) => Array.isArray(r) && r.every(ehRegra);
const ehPagina = (r) => ehObjeto(r) && Array.isArray(r.transactions) && Array.isArray(r.accounts) && (r.nextCursor === null || typeof r.nextCursor === 'string');

/** O corpo JSON de um pedido do navegador: só objeto, até 4 KB; senão null. */
async function lerObjeto(req) {
  try {
    const corpo = JSON.parse(await readBody(req, LIMITE_DA_CORRECAO));
    return ehObjeto(corpo) ? corpo : null;
  } catch {
    return null;
  }
}
const CORPO_INVALIDO = 'o pedido não é um objeto JSON de até 4 KB';

/**
 * O pedido de Finanças que o navegador fez (os Gastos, o Extrato, as Regras, as áreas), como o serviço o recebe:
 * { metodo, caminho, corpo?, ehValido } ou { erro } (400). O que vai no caminho passou pelos formatos acima; o corpo é
 * relido (só JSON, só objeto) e conferido campo a campo onde o serviço tem campos.
 * @returns {Promise<object | null>} null quando o caminho não é repassado ao serviço
 */
async function pedidoDoRepasse(req, url) {
  const lado = url.searchParams.get('lado');
  const mes = url.searchParams.get('mes');
  const daLista = (caminho, ehValido) => (req.method !== 'GET' ? { metodo: 405 } : { metodo: 'GET', caminho, ehValido });
  if (url.pathname === ROTA_DOS_GASTOS || url.pathname === ROTA_DO_EM_ABERTO) {
    if (!LADOS.has(lado) || !MES.test(mes ?? '')) return { erro: 'lado (casa ou gflex) e mês (AAAA-MM) inválidos' };
    const consulta = `side=${lado}&month=${mes}`;
    return url.pathname === ROTA_DOS_GASTOS ? daLista(`/api/gastos?${consulta}`, ehRelatorio) : daLista(`/api/gastos/em-aberto?${consulta}`, Array.isArray);
  }
  if (url.pathname === ROTA_DA_SERIE) {
    if (!LADOS.has(lado) || !MES.test(mes ?? '')) return { erro: 'lado (casa ou gflex) e mês (AAAA-MM) inválidos' };
    return daLista(`/api/gastos/serie?side=${lado}&month=${mes}`, ehSerie);
  }
  if (ROTAS_DAS_CONTAS[url.pathname]) return daLista(...ROTAS_DAS_CONTAS[url.pathname]);
  if (url.pathname === ROTA_DAS_CATEGORIAS) {
    if (!LADOS.has(lado)) return { erro: 'lado (casa ou gflex) inválido' };
    return daLista(`/api/categorias?side=${lado}`, Array.isArray);
  }
  if (url.pathname === ROTA_DOS_COMPROMISSOS) return daLista('/api/compromissos', ehAreaDosCompromissos);
  if (url.pathname === ROTA_DOS_CARTOES) {
    if (mes !== null && !MES.test(mes)) return { erro: 'mês (AAAA-MM) inválido' };
    return daLista(`/api/cartoes${mes ? `?month=${mes}` : ''}`, ehAreaDosCartoes);
  }
  if (url.pathname === ROTA_DAS_DIVERGENCIAS) return daLista('/api/divergencias', ehFila);
  const conferida = url.pathname.match(ROTA_DA_CONFERIDA);
  if (conferida) {
    if (req.method !== 'PUT') return { metodo: 405 };
    let chave;
    try { chave = decodeURIComponent(conferida[1]); } catch { chave = ''; }
    if (!ehChaveDaDivergencia(chave)) return { erro: 'Divergência inválida' };
    const corpo = await lerObjeto(req);
    if (!ehPedidoDaConferida(corpo)) return { erro: NOTA_INVALIDA };
    return { metodo: 'PUT', caminho: `/api/divergencias/${encodeURIComponent(chave)}/conferida`, corpo, ehValido: ehConferida };
  }
  const saldos = url.pathname.match(ROTA_DOS_SALDOS);
  if (saldos) {
    let ref;
    try { ref = decodeURIComponent(saldos[1]); } catch { ref = ''; }
    if (!REF_DA_CONTA.test(ref)) return { erro: 'conta inválida: use o ref da conta (pluggy:<id> ou manual:<id>)' };
    return daLista(`/api/contas/${encodeURIComponent(ref)}/saldos`, (r) => ehObjeto(r) && Array.isArray(r.balances));
  }
  if (url.pathname === ROTA_DO_CAIXA) {
    const dias = url.searchParams.get('dias');
    if (!HORIZONTES.has(dias)) return { erro: 'dias (30, 60 ou 90) inválido' };
    return daLista(`/api/proximos-30-dias?days=${dias}`, ehProjecao);
  }
  if (url.pathname === ROTA_DA_PREVIA) {
    if (req.method !== 'POST') return { metodo: 405 };
    const corpo = await lerObjeto(req);
    return corpo ? { metodo: 'POST', caminho: '/api/regras/previa', corpo, ehValido: ehPrevia } : { erro: CORPO_INVALIDO };
  }
  if (url.pathname === ROTA_DA_BUSCA) {
    if (req.method !== 'POST') return { metodo: 405 };
    const corpo = await lerObjeto(req);
    return conforme(corpo, CAMPOS_DA_BUSCA) ? { metodo: 'POST', caminho: '/api/extrato', corpo, ehValido: ehPagina } : { erro: 'o pedido do Extrato não é um objeto JSON de até 4 KB com os campos da busca, cada um no formato certo' };
  }
  if (url.pathname === ROTA_DAS_REGRAS) return daLista('/api/regras', ehListaDeRegras);
  const regra = url.pathname.match(ROTA_DA_REGRA);
  if (regra) {
    if (req.method !== 'PUT' && req.method !== 'DELETE') return { metodo: 405 };
    if (!UUID.test(regra[1])) return { erro: 'Regra inválida' };
    const caminho = `/api/regras/${regra[1].toLowerCase()}`;
    if (req.method === 'DELETE') return { metodo: 'DELETE', caminho, ehValido: (r) => ehObjeto(r) && r.apagada === true };
    const corpo = await lerObjeto(req);
    return conforme(corpo, CAMPOS_DA_REGRA) ? { metodo: 'PUT', caminho, corpo, ehValido: ehRegra } : { erro: 'a edição da Regra não é um objeto JSON de até 4 KB com os campos da Regra, cada um no formato certo' };
  }
  const categoria = url.pathname.match(ROTA_DA_CATEGORIA);
  if (categoria) {
    if (!MES.test(mes ?? '')) return { erro: 'mês (AAAA-MM) inválido' };
    return daLista(`/api/gastos/categorias/${categoria[1].toLowerCase()}/transacoes?month=${mes}`, Array.isArray);
  }
  const transacao = url.pathname.match(ROTA_DA_TRANSACAO);
  if (!transacao) return null;
  if (req.method !== 'PUT') return { metodo: 405 };
  let ref;
  try { ref = decodeURIComponent(transacao[1]); } catch { ref = ''; }
  if (!REF_DA_TRANSACAO.test(ref)) return { erro: 'Transação inválida' };
  const corpo = await lerObjeto(req);
  if (!corpo) return { erro: CORPO_INVALIDO };
  return { metodo: 'PUT', caminho: `/api/transacoes/${encodeURIComponent(ref)}/${transacao[2]}`, corpo, ehValido: ehObjeto };
}

/**
 * GET /api/financas → { success, data: { configurado, projecao, erro, lidoEm, tentouEm } } e
 * POST /api/financas/contas-manuais/<id>/extrato (o OFX no corpo, até 2 MB) → { success, data: contagens } ou
 * { success: false, tipo, error }. E os Gastos do mês, repassados ao serviço (README de gflexdev/financas):
 * GET /api/financas/gastos?lado=&mes=, GET /api/financas/gastos/em-aberto?lado=&mes=,
 * GET /api/financas/gastos/categorias/<id>/transacoes?mes=, GET /api/financas/gastos/serie?lado=&mes=, PUT /api/financas/transacoes/<ref>/correcao e
 * PUT /api/financas/transacoes/<ref>/extraordinario, GET /api/financas/categorias?lado= e
 * POST /api/financas/regras/previa (o "Hoje casa com N" da Regra), da área Contas GET /api/financas/conexoes e
 * GET /api/financas/investimentos (as Reservas), GET /api/financas/compromissos (a área Compromissos),
 * POST /api/financas/extrato (uma página do Extrato, com os filtros e a busca no corpo),
 * GET /api/financas/caixa?dias=30|60|90 (a Projeção com o horizonte, para o caixa do Resumo),
 * GET /api/financas/contas/<ref>/saldos (a linha do saldo de cada conta), GET /api/financas/divergencias (a fila) e
 * PUT /api/financas/divergencias/<chave>/conferida (`{ note? }`), e as Regras: GET /api/financas/regras, PUT e
 * DELETE /api/financas/regras/<id>, e GET /api/financas/cartoes?mes= (a área Cartões; o mês é
 * opcional). Todas só com o token das Telas.
 */
export function createFinancasRoutes({ financas, hasToken, destravada }) {
  /** Sem o token: 401. Com o token e Finanças travada (ADR 0009): 403 `travada`, e a tela pede a passkey. */
  const recusa = (req, res, url) => {
    if (!hasToken(req, url)) sendJson(res, 401, { success: false, error: 'token inválido' });
    else if (!destravada(req)) sendJson(res, 403, { success: false, tipo: 'travada', error: 'Finanças está travada' });
    else return false;
    req.resume();
    return true;
  };
  return {
    async handle(req, res, url) {
      if (/^\/api\/financas\/(gastos(\/|$)|transacoes\/|categorias$|regras(\/[^/]+)?$|conexoes$|investimentos$|compromissos$|cartoes$|extrato$|caixa$|divergencias(\/|$))/.test(url.pathname) || ROTA_DOS_SALDOS.test(url.pathname)) {
        // O token e a Chave antes de tudo: sem eles, nem o corpo é lido.
        if (recusa(req, res, url)) return true;
        const pedido = await pedidoDoRepasse(req, url);
        if (!pedido) return false;
        if (pedido.metodo === 405 || pedido.erro) {
          req.resume();
          sendJson(res, pedido.erro ? 400 : 405, { success: false, error: pedido.erro ?? 'método não permitido' });
          return true;
        }
        const r = await financas.repassar(pedido.metodo, pedido.caminho, pedido.corpo, pedido.ehValido);
        sendJson(res, r.status, r.data ? { success: true, data: r.data } : { success: false, tipo: r.tipo, error: r.erro });
        return true;
      }
      const envio = url.pathname.match(ROTA_DO_EXTRATO);
      if (envio) {
        if (req.method !== 'POST') {
          req.resume();
          sendJson(res, 405, { success: false, error: 'método não permitido' });
          return true;
        }
        if (recusa(req, res, url)) return true;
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
      else if (!recusa(req, res, url)) sendJson(res, 200, { success: true, data: await financas.ler() });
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
