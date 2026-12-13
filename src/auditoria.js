// src/auditoria.js
// A tela de Auditoria (spec-auditoria, 3; #138) lê tudo por um pedido só: os alarmes (src/alarmes.js), o último Checkup
// (#139, src/checkup.js), os achados dele nas últimas 24 h e as issues abertas com o rótulo `auditoria`, lidas pelo `gh` do Mac com cache curto.
import { execFile } from 'node:child_process';
import { sendJson } from './http.js';
import { REGRAS_DE_ALARME } from './alarmes.js';

export const ROTA_DA_AUDITORIA = '/api/auditoria';
/** As issues valem 3 min: a tela relê a cada minuto aberta, e o `gh` vai à rede. */
export const VALIDADE_DAS_ISSUES_MS = 3 * 60_000;
const REPOSITORIO = 'gflexdev/painel-claude';
/** As abertas no GitHub, para avaliar e fechar lá (vai na resposta: a interface não guarda endereço de fora). */
export const ISSUES_NO_GITHUB = `https://github.com/${REPOSITORIO}/issues?q=is%3Aissue+is%3Aopen+label%3Aauditoria`;
const ARGS_DO_GH = ['issue', 'list', '-R', REPOSITORIO, '--label', 'auditoria', '--state', 'open', '--limit', '50',
  '--json', 'number,title,createdAt,url,comments'];
/** O serviço do launchd não tem o PATH do terminal: o `gh` do Homebrew mora fora dele. */
const PATH_DO_GH = ['/opt/homebrew/bin', '/usr/local/bin', process.env.PATH ?? '/usr/bin:/bin'].join(':');

/** O motivo da falha do `gh`, em uma linha e sem ponto final (a tela continua a frase). */
export function motivoDoGh(error, stderr) {
  if (error.code === 'ENOENT') return 'o gh não está instalado no Mac';
  if (error.killed) return 'o gh demorou demais para responder';
  const texto = String(stderr || error.message).trim();
  if (/gh auth login|GH_TOKEN/.test(texto)) return 'o gh do Mac está sem login';
  return texto.split('\n')[0].replace(/[.\s]+$/, '').slice(0, 200) || 'o gh falhou';
}

/** Roda o `gh` e devolve o stdout; o erro diz o motivo em uma linha (sem `gh`, sem login, sem rede). */
function rodarGh(args) {
  return new Promise((resolve, reject) => {
    execFile('gh', args, { timeout: 20_000, maxBuffer: 2 * 1024 * 1024, env: { ...process.env, PATH: PATH_DO_GH } }, (error, stdout, stderr) => {
      if (!error) return resolve(stdout);
      return reject(new Error(motivoDoGh(error, stderr)));
    });
  });
}

/** Uma issue do `gh` no que a tela usa: ocorrências = a issue mais os comentários (a Auditoria comenta em vez de duplicar). */
const issueDaTela = (i) => ({
  numero: i.number,
  titulo: String(i.title ?? ''),
  abertaEm: i.createdAt,
  url: i.url,
  ocorrencias: 1 + (Array.isArray(i.comments) ? i.comments.length : 0),
});

/**
 * As issues da Auditoria com cache: `ler()` devolve { lista, erro, lidoEm }. Com erro, a lista é a última boa (ou []).
 * Pedidos juntos durante a leitura esperam a mesma.
 */
export function createIssuesDaAuditoria({ executar = rodarGh, agora = Date.now, validade = VALIDADE_DAS_ISSUES_MS } = {}) {
  let ultima = null;
  let lendo = null;
  async function buscar() {
    try {
      const lista = JSON.parse(await executar(ARGS_DO_GH)).map(issueDaTela);
      ultima = { lista, erro: null, lidoEm: agora() };
    } catch (error) {
      ultima = { lista: ultima?.lista ?? [], erro: error.message, lidoEm: agora() };
    }
    return ultima;
  }
  return {
    ler() {
      if (ultima && agora() - ultima.lidoEm < validade) return Promise.resolve(ultima);
      lendo ??= buscar().finally(() => { lendo = null; });
      return lendo;
    },
  };
}

/**
 * GET /api/auditoria → { success, data: { abertos, recentes, checkup, diagnosticos, issues: { lista, erro, lidoEm, github } } },
 * com o token. Cada alarme ganha `nome` (o da regra). `checkup()` dá o último ({ em, gatilho, situacao, resumo }) ou
 * null; `diagnosticos()`, os achados das últimas 24 h ({ em, alvo, diagnostico, sugestao, situacao, vezes }).
 */
export function createAuditoriaRoutes({ alarmes, issues, checkup = () => null, diagnosticos = () => [], hasToken }) {
  const comNome = (a) => ({ ...a, nome: REGRAS_DE_ALARME[a.regra] ?? a.regra });
  return {
    async handle(req, res, url) {
      if (url.pathname !== ROTA_DA_AUDITORIA) return false;
      req.resume();
      if (req.method !== 'GET') sendJson(res, 405, { success: false, error: 'método não permitido' });
      else if (!hasToken(req, url)) sendJson(res, 401, { success: false, error: 'token inválido' });
      else {
        const { abertos, recentes } = alarmes?.lista() ?? { abertos: [], recentes: [] };
        const issuesLidas = { ...await issues.ler(), github: ISSUES_NO_GITHUB };
        sendJson(res, 200, { success: true, data: { abertos: abertos.map(comNome), recentes: recentes.map(comNome), checkup: checkup(), diagnosticos: diagnosticos(), issues: issuesLidas } });
      }
      return true;
    },
  };
}
