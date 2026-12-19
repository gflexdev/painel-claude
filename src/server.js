import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadConfig, saveAuditoria, saveEscolha, saveFeatures, saveWoodpecker, DATA_DIR, STATE_FILE, EVENTS_LOG, USAGE_FILE, PANEL_FILE } from './config.js';
import { createUsage } from './usage.js';
import { createAppLinks } from './app-links.js';
import { createAppUsage } from './app-usage.js';
import { createUsageProbe, findClaude } from './usage-probe.js';
import { createDiscovery, transcriptOf } from './discover.js';
import { createPanelData } from './panel-data.js';
import { createChat } from './chat.js';
import { createControl } from './control.js';
import { createAbrirDemanda, createAbrirSessaoDaAcao, createActionRoutes, pastaVistaDe } from './actions.js';
import { createCadastroRoutes } from './cadastro-rotas.js';
import { createEscolhaRoutes } from './escolha-rotas.js';
import { createTesteDeRede, redeDoProjeto } from './redes.js';
import { escolhaDoProjeto, maquinasDaEscolha, sessoesPorMaquina } from './escolha-maquina.js';
import { createStore } from './store.js';
import { readSummary } from './transcript.js';
import { STATUS, projectRoot, toView } from './state.js';
import { recentSubagents, subagentView } from './subagents.js';
import { createPermissions } from './permissions.js';
import { assetVersion, textoServido } from './assets.js';
import { createPesadosRoutes, lerPesados } from './pesados.js';
import { fromBrowser, isLocalHook } from './network.js';
import { holdPermission, readBody, readHookEvent, sendJson } from './http.js';
import { createRemoteGate, createRemoteRoutes } from './remote.js';
import { createScreenTokenCheck } from './tokens.js';
import { createWatchRoutes, watchOrScreenToken } from './watch.js';
import { avisoLine, createVigia, createVigiaRoutes } from './vigia.js';
import { ensureVapidKeys, DEVICES_FILE } from './config.js';
import { createPush, createPushRoutes, pushAviso } from './push.js';
import { createAccessVerifier } from './access.js';
import { createTunnelEntry } from './tunnel.js';
import { createPairing, createPairingRoutes } from './pairing.js';
import { createDisplayCheck } from './bancada.js';
import { createCarga, listaDeMaquinas } from './carga.js';
import { createCargaRoutes, createRunner } from './carga-rotas.js';
import { createCoresDeProjeto, projetosAtivos } from './cores-projeto.js';
import { ligarMotor } from './ligar-motor.js';
import { criarEstadoDe } from './demandas.js';
import { createLogJob } from './log-job.js';
import { projetoDe, projetoPelaPasta, projetosDaEscolha } from './projetos.js';
import { createProjetosRoutes } from './projetos-rotas.js';
import { createMedicao } from './mesa-medicao.js';
import { raiasDaMesa } from './mesa-raias.js';
import { createMesaRoutes } from './mesa-rotas.js';
import { createWoodpecker, createWoodpeckerRoutes, hostDoWoodpecker } from './woodpecker.js';
import { createMesaAcoes } from './mesa-acoes.js';
import { paginaDaConversa } from './motor-eventos.js';
import { conversaDoTranscript } from './conversa-de-fora.js';
import { createConferencia, TIQUE_DA_CONFERENCIA_MS } from './acoes-conferencia.js';
import { createAlarmes, createAlarmesRoutes } from './alarmes.js';
import { createAuditoriaRoutes, createIssuesDaAuditoria } from './auditoria.js';
import { createAvisosDeFinancas, createFinancas, createFinancasRoutes, TIQUE_DE_FINANCAS_MS } from './financas.js';
import { chaveDeFinancasLigada, cookieDe, createChaveDeFinancas, createChaveRoutes } from './financas-chave.js';
import { createCheckup } from './checkup.js';
import { createAuditoriaAgente } from './auditoria-agente.js';
import { createComandos } from './comandos.js';
import { createComandosRoutes } from './comandos-rotas.js';
import { createRegistro } from './registro.js';
import { createDespertar } from './sono.js';
import { criarWorktrees } from './worktree.js';
import { createBranchesRemotas } from './branch-remota.js';

const PUBLIC_DIR = fileURLToPath(new URL('../public/', import.meta.url));
const MAX_HOOK_BODY = 8 * 1024 * 1024;
const PRUNE_EVERY_MS = 60_000;
const SSE_PING_MS = 25_000;
const SSE_MAX_BUFFERED = 1_000_000;
const MIME = Object.freeze({
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.mp4': 'video/mp4',
});
/** O service worker não pode ficar em cache velho: senão a página não pega as atualizações. */
const NO_STORE = new Set(['sw.js']);

const MAX_API_BODY = 16 * 1024;
/** O JSON da status line é pequeno (sessão, modelo, custo, rate_limits). */
const MAX_USAGE_BODY = 64 * 1024;
/** Um pouco menos que o timeout do hook no settings.json (600 s), para responder antes de ele ser morto. */
const PERMISSION_WAIT_MS = 570_000;

const config = loadConfig();
/** Ajustes (grupo 2): começam como estão no config.json e mudam só por POST /api/settings vindo do Mac. */
let features = config.features;
/** Os Ajustes da Auditoria (intervalo e modelo): mudam por POST /api/ajustes/auditoria vindo do Mac. */
let ajusteDaAuditoria = config.auditoria;
/** O log para máquina (src/registro.js). Se ele não gravar, o aviso cai no servidor.log, com horário. */
const registro = createRegistro({
  dir: join(DATA_DIR, 'log'),
  falhou: (erro) => process.stderr.write(`[painel] ${new Date().toISOString()} o log não gravou: ${erro.message}\n`),
});
const { registrar } = registro;
/**
 * Erro com contexto vai ao log. O erro do runner da Carga traz a máquina e o tempo (src/carga-rotas.js): é a leitura
 * que falhou, ou a que o Mac dormindo cortou (`mac.dormiu`, só info). `campos` soma o contexto (raia, acao, sessao) ou
 * troca o evento.
 */
const logError = (context, error, campos = {}) => registrar({
  nivel: error?.dormiu ? 'info' : 'erro',
  evento: error?.dormiu ? 'mac.dormiu' : error?.maquina ? 'leitura.falhou' : 'painel.erro',
  msg: context, maquina: error?.maquina, ms: error?.ms, erro: error, ...campos,
});

/** Sessão aberta por outra (no app do Claude, ou pelo "+ sessão filha" do painel): leva a mãe e a profundidade. */
const withParent = (session) => {
  // Sessão de fora de outra máquina: o painel só olha. A do motor numa VPS tem mãe e arquivar como as do Mac.
  if (session.machine && !session.motor) return session;
  const link = appLinks.linkOf(session.id);
  if (link && link.parentId !== session.id) return { ...session, parentId: link.parentId, depth: link.depth };
  const parentId = panel.parentOf(session.id);
  return parentId ? { ...session, parentId, depth: panel.depthOf(session.id) } : session;
};

/**
 * Campos que só o painel sabe (todos opcionais, para o ESP32 seguir igual):
 * scheduled (tarefa agendada do app), archived (arquivada no painel), background (em segundo plano: dá para
 * fechar e apagar) e chat ('ready' | 'busy', com o ajuste de mensagens ligado).
 */
const withPanelFlags = (session) => {
  if (session.machine && !session.motor) return session; // como em withParent
  const chatState = chat.stateOf(session.id);
  const flags = {
    ...(appLinks.isScheduled(session.id) && { scheduled: true }),
    ...(panel.isArchived(session.id) && { archived: true }),
    ...(actions.jobOf(session.id) && { background: true }),
    ...(chatState && { chat: chatState }),
  };
  return Object.keys(flags).length ? { ...session, ...flags } : session;
};

/**
 * Na grade vai só o essencial do pedido de permissão; o comando inteiro fica no detalhe. Com pedido aberto a sessão
 * está esperando você, mesmo que o PostToolUse de um subagente em paralelo tenha voltado o status para trabalhando.
 */
const withPermission = (session) => {
  const [first, ...rest] = permissions.forSession(session.id);
  return first
    ? { ...session, status: STATUS.WAITING, permission: { id: first.id, kind: first.kind, tool: first.tool, toolName: first.toolName, count: rest.length + 1, agentType: first.agentType } }
    : session;
};
/**
 * Cor do projeto (#76): `corDoProjeto` (1 a 6) em toda Sessão, dada e guardada pelo servidor na primeira vez que vê
 * o projeto. Projeto ativo = de uma Sessão no painel que não está encerrada nem arquivada (src/cores-projeto.js).
 */
const coresDosProjetos = createCoresDeProjeto({
  file: join(DATA_DIR, 'cores-dos-projetos.json'),
  ativos: () => projetosAtivos(toView(store.all(), Date.now()).map((s) => ({ ...s, archived: panel.isArchived(s.id) }))),
  onError: logError,
});
const withProjectColor = (session) => ({ ...session, corDoProjeto: coresDosProjetos.corDe(session.project) });
/**
 * O status de agora de uma sessão: esperando se há pedido aberto (a mesma correção do withPermission, sem passar pelo
 * decorate, que chamaria a si mesmo) ou um cartão de Máquina da filha (#243), senão o do store. Vale para as do motor
 * e as de fora ligadas.
 */
const statusAtual = (id) => (permissions.forSession(id).length || motor.cartaoDaFilha(id) ? STATUS.WAITING : store.get(id)?.status);
/** O estado de uma demanda pelo id (src/demandas.js#criarEstadoDe); null sem banco. Ligado depois do ligarMotor. */
let estadoDe = () => null;
/** A demanda a que uma sessão de fora está ligada ({ id, titulo }) ou null. Ligado depois do ligarMotor. */
let demandaLigada = () => null;
/**
 * Os projetos cadastrados (banco.cadastro()), lidos quando o banco liga e de novo só depois de salvar ou apagar um:
 * o decorate roda para cada sessão a cada notificação e não lê o banco. Sem banco, fica vazio.
 */
let cadastroEmMemoria = [];
/** O projeto cadastrado da sessão (src/projetos.js#projetoDe), pela pasta e pela máquina do store; a view não tem o cwd. */
const withProjetoCadastrado = (session) => {
  const doStore = store.get(session.id);
  const maquina = doStore?.machine;
  return {
    ...session,
    projetoCadastrado: projetoDe({ maquina, cwd: doStore?.cwd }, cadastroEmMemoria),
    // A regra da filha no POST /api/demandas: só pela pasta (a raiz do repositório), nunca pelo nome.
    filhaAceita: Boolean(doStore?.cwd && projetoPelaPasta({ maquina, cwd: projectRoot(doStore.cwd) }, cadastroEmMemoria)),
  };
};
/**
 * Sessão do motor: aceita mensagem sempre (é a entrada dela), leva `conversaSeq` (o detalhe relê a conversa quando
 * muda) e tem o título da Demanda como nome.
 */
const withMotor = (session) => (session.motor
  ? {
    ...session,
    name: motor.titulo(session.id) ?? session.name,
    chat: 'ready',
    conversaSeq: motor.seq(session.id),
    // O modo e o estado da demanda (src/demandas.js) vão ao cartão; do banco e do store, a cada snapshot.
    modo: motor.modo(session.id),
    estadoDemanda: estadoDe(banco?.sessao(session.id)?.demandaId)?.estado ?? null,
  }
  : session);
/** Sessão de fora ligada a uma demanda: leva a demanda e o estado dela, como a do motor. */
const withLigacao = (session) => {
  const demanda = session.motor ? null : demandaLigada(session.id);
  return demanda ? { ...session, demanda, estadoDemanda: estadoDe(demanda.id)?.estado ?? null } : session;
};
/** Sessão vigiada leva `watched: true` (só quando verdadeiro), também as de outras máquinas. */
const decorate = (session) => withProjetoCadastrado(withProjectColor(vigia.decorate(withLigacao(withMotor(withPanelFlags(withPermission(withParent(session))))))));
/** Vigia: cada Aviso vai ao log e, por Web Push, a todos os aparelhos inscritos (sem esperar o envio). */
/** As ações da Mesa (src/mesa-acoes.js): montadas mais abaixo, com o banco e a medição. */
let mesaAcoes = null;
const vigia = createVigia({
  file: join(DATA_DIR, 'vigia.json'),
  fimPorFora: (id) => mesaAcoes?.fimPorFora(id) ?? false,
  send: (aviso) => {
    log(avisoLine(aviso));
    push.notify(pushAviso(aviso));
  },
  onChange: () => store.notify(),
  onError: logError,
});
/** Fontes, loops e artes: nome versionado pelo conteúdo, guardados no aparelho pelo service worker. */
const PESADOS = lerPesados(join(PUBLIC_DIR, 'pesados'));
const ASSET_VERSION = assetVersion(PUBLIC_DIR, PESADOS);
const pesadosRoutes = createPesadosRoutes({ pesados: PESADOS });
/**
 * Pastas de projeto vistas (src/actions.js, pastaVistaDe). O store relata as sessões carregadas num microtask,
 * antes de o banco existir (durante o await do ligarMotor): até lá não guarda; depois semeia com store.all().
 */
let guardarPasta = () => {};
/** Quantos alarmes estão abertos: o ponto do item Auditoria no menu. Ligado quando o banco liga (mais abaixo). */
let alarmesAbertos = () => 0;
/** O carimbo da Mesa no snapshot; a medição é montada mais abaixo (depende do banco e do cadastro). */
let resumoDaMesa = () => null;
const store = createStore({
  stateFile: STATE_FILE,
  eventsLog: EVENTS_LOG,
  debug: config.debug,
  onError: logError,
  decorate,
  version: ASSET_VERSION,
  extras: () => ({ usage: usage.view(), features, nomeLocal: config.nomeLocal, mesa: resumoDaMesa(), auditoria: { alarmes: alarmesAbertos() } }),
  onSessionChange: (before, after, event) => {
    guardarPasta(before, after);
    vigia.observe(before, after, event);
    mesaAcoes?.aoMudarSessao(before, after, event);
    // Sessão encerrada ou esquecida (inclusive a que morreu sem SessionEnd): solta o hook do chat e descarta a fila.
    if (!after || after.status === STATUS.ENDED) chat.drop((after ?? before).id);
  },
});
const usage = createUsage({ file: USAGE_FILE, onChange: () => store.notify(), onError: logError });
const appLinks = createAppLinks({ onChange: () => store.notify(), onError: logError });
const appUsage = createAppUsage({ onSample: (sample) => usage.updateFromApp(sample), onError: logError });
/** Uso do plano pelo /usage do próprio `claude` do Mac: a fonte oficial e mais fiel. */
const usageProbe = createUsageProbe({
  claudeBin: config.claudeBin,
  workDir: join(DATA_DIR, 'sonda-uso'),
  isActive: () => store.view().sessions.some((s) => s.status === 'working' || s.status === 'waiting'),
  onReport: (report) => usage.updateFromProbe(report),
  onIssue: (text) => usage.setIssue(text),
  onError: logError,
});
/** O app do Claude grava os vínculos e o uso em arquivos próprios; relê de tempos em tempos (só o que mudou). */
const APP_REFRESH_MS = 20_000;
const claudeBin = findClaude(config.claudeBin);
const panel = createPanelData({ file: PANEL_FILE, onChange: () => store.notify(), onError: logError });
const chat = createChat({ enabled: features.chat, onChange: () => store.notify() });
const control = createControl({ bin: claudeBin });
/** Sessões já abertas, pelo `claude agents --json` (a sonda do /usage roda numa pasta só dela e fica de fora). */
const discovery = createDiscovery({
  bin: claudeBin,
  ignoreCwd: join(DATA_DIR, 'sonda-uso'),
  // Sessão do motor que o `claude agents` também lista fica com o motor: ele já manda o estado dela. O processo que
  // lista os comandos de uma pasta (src/comandos.js) não é sessão: não vira cartão.
  onList: (found) => store.adopt(
    found.filter((f) => !motor.conhece(f.sessionId) && !comandos?.listando(f.sessionId) && !checkup?.conhece(f.sessionId) && !auditoriaAgente?.conhece(f.sessionId)),
    { transcriptFor: (cwd, id) => transcriptOf(cwd, id) },
  ),
  onError: logError,
});
const permissions = createPermissions({ timeoutMs: PERMISSION_WAIT_MS, onChange: () => store.notify() });
/**
 * Carga das Máquinas (ADR 0003): o Mac e as VPSs da lista `maquinas`, lidos por SSH. Sobe antes do motor: o runner
 * também lê o transcript e encerra o claude que sobrou das sessões do motor nas VPSs.
 */
const cargaRun = createRunner({ controlDir: join(DATA_DIR, 'ssh') });
// Cada leitura boa refaz a limpeza das Sobras daquela Máquina (#246); o motor nasce logo abaixo.
const carga = createCarga({
  maquinas: listaDeMaquinas(config.maquinas, config.nomeLocal), run: cargaRun, onError: logError, registrar, aoLer: (id) => motor.limparSobras(id),
});
/**
 * Banco do painel (demandas, sessões do motor e a medição de cada turno) e motor de sessões, que abre e conduz
 * sessões pelo Agent SDK com o claude instalado e o login do plano (ADR 0006). Se falharem, só o motor desliga.
 */
const { banco, motor, query, ferramentas } = await ligarMotor({
  arquivo: join(DATA_DIR, 'painel.db'),
  claudePath: claudeBin,
  permissions,
  store,
  transcriptOf,
  maquinas: carga.maquinas,
  run: cargaRun,
  // O worktree próprio da Livre, na Máquina dela, pelo mesmo runner (ADR 0015).
  worktrees: criarWorktrees({ run: cargaRun }),
  // A branch remota ao concluir a Demanda, pelo gh do Mac (#247).
  branchesRemotas: createBranchesRemotas({ run: cargaRun }),
  // O cwd do query das sessões de VPS: uma pasta do Mac (a de lá vai no comando do ssh).
  pastaLocal: DATA_DIR,
  // A Investigação de uma Divergência lê o log do painel na janela da Ação, filtrado pela Raia dela (src/investigacao.js).
  lerLog: registro.lerLog,
  raiaDe: (acao) => mesaAcoes?.raiaDe(acao) ?? null,
  // E o Dev-flow da Ação pela medição da Mesa, criada mais abaixo: só é chamada depois de o painel subir.
  medicao: { passosAgora: (id) => medicao.passosAgora(id), rodar: (...args) => medicao.rodar(...args) },
  // A recomendação da Investigação (propor_saida) entra no cartão da Divergência: a página relê a Mesa.
  aoRecomendar: () => medicao.mudou(),
  onErro: logError,
});
if (banco) {
  estadoDe = criarEstadoDe({ banco, statusAtual });
  alarmesAbertos = () => banco.alarmesAbertos().length;
  demandaLigada = (id) => {
    const ligacao = banco.ligacaoDe(id);
    const demanda = ligacao && banco.demanda(ligacao.demandaId);
    return demanda ? { id: demanda.id, titulo: demanda.titulo } : null;
  };
  cadastroEmMemoria = banco.cadastro();
  // Um erro do verPasta cai no try/catch do report do store, que o leva ao log. A pasta vista não vira projeto: ela
  // serve às sugestões do formulário e à gaveta "Sem projeto".
  guardarPasta = (antes, depois, quando = Date.now()) => {
    const vista = pastaVistaDe(antes, depois, quando);
    if (vista) banco.verPasta(vista);
  };
  // A semente usa a última atividade de cada sessão: com Date.now() todas empatariam depois de reiniciar.
  try {
    store.all().forEach((sessao) => guardarPasta(undefined, sessao, sessao.lastEventAt ?? 0));
  } catch (erro) {
    logError('pastas vistas', erro);
  }
}
const remoteGate = createRemoteGate(config.remotes);
const remoteRoutes = createRemoteRoutes({
  gate: remoteGate,
  store,
  permissions,
  motor,
  // Pelo Túnel, o JWT do Access (a Chave de aparelho da máquina) já foi conferido: vale o token da máquina.
  isTunnel: (req) => Boolean(tunnel?.entry.isTunnel(req)),
  log: (line) => process.stderr.write(`[painel] ${new Date().toISOString()} ${line}\n`),
});

const log = (line) => process.stdout.write(`[painel] ${new Date().toISOString()} ${line}\n`);

/**
 * Porta do Túnel da Cloudflare (ADR 0004): só sobe com `tunnel: { team, aud }` no config.json. Tudo o que entra por
 * ela passou pelo Access (o JWT é conferido de novo aqui) e nunca conta como "do próprio Mac".
 */
const DEFAULT_TUNNEL_PORT = 7778;
function setupTunnel(settings) {
  if (!settings?.team && !settings?.aud) return null;
  try {
    const verifier = createAccessVerifier({ team: settings.team, aud: settings.aud });
    const port = Number(process.env.PAINEL_TUNEL_PORT ?? settings.port ?? DEFAULT_TUNNEL_PORT);
    return { port, entry: createTunnelEntry({ verifier, route, log }) };
  } catch (error) {
    logError('túnel desligado (config.json → tunnel)', error);
    return null;
  }
}
const tunnel = setupTunnel(config.tunnel);
const isLoopback = (req) => !tunnel?.entry.isTunnel(req) && isLocalHook(req.socket.remoteAddress ?? '', req.headers);
/** As rotas sem token dos hooks (/hook, /permission, /usage, /chat/wait): do Mac, e não de uma página no navegador. */
const isHookCaller = (req) => isLoopback(req) && !fromBrowser(req.headers);

/** Token das Telas, só no cabeçalho. */
const hasToken = createScreenTokenCheck(config.token);
/** Relógio (ADR 0002): token próprio, que só vale na lista dele. Gerar ou revogar: `node scripts/relogio.js`. */
const watchToken = () => config.watch?.token ?? null;
/** Display da bancada: token próprio, só nas rotas que a placa usa (`node scripts/bancada.js token`). */
const hasDisplayToken = createDisplayCheck({ hasScreenToken: hasToken, bancadaToken: () => config.bancada?.token ?? null });
const watchRoutes = createWatchRoutes({ store, watchToken, hasScreenToken: hasToken });
/** Vigiar e parar de vigiar: o token das Telas ou o do relógio, só no cabeçalho (o relógio só vigia). */
const vigiaRoutes = createVigiaRoutes({ vigia, store, allowed: watchOrScreenToken(watchToken, hasDisplayToken), log });

/** Avisos por Web Push (ADR 0001): chaves VAPID no config.json, inscrições dos aparelhos em aparelhos.json. */
const push = createPush({ file: DEVICES_FILE, vapid: ensureVapidKeys(), subject: config.vapid?.subject, log, onError: logError });
const pushRoutes = createPushRoutes({ push, hasToken });
/** Parear um aparelho pelo QR do painel do Mac: código de uso único para o Endereço do painel (tunnel.host). */
const pairingRoutes = createPairingRoutes({
  pairing: createPairing({ token: config.token, host: config.tunnel?.host ?? '' }),
  isLoopback,
  hasToken,
  log,
});

/** Rotas da Carga das Máquinas: agir pede o ajuste "machines". */
const cargaRoutes = createCargaRoutes({
  carga, run: cargaRun, isOn: () => features.machines === true, hasToken: hasDisplayToken, log, sobras: () => banco?.sobras() ?? [],
});
/** Máquinas da escolha (src/escolha-maquina.js): a lista da Carga é fixa até o painel reiniciar. */
const maquinasEscolha = maquinasDaEscolha(carga.maquinas);
/** Os Ajustes da escolha: a cópia em memória muda junto com o config.json (POST /api/ajustes/escolha). */
let ajustesDaEscolha = config.escolha;
/** Os Blocos da Ficha de um Cliente, para a rede dele (src/redes.js); sem banco (motor desligado), nenhum: internet. */
const fichaDoCliente = (nome) => banco?.fichaDoCliente(nome) ?? [];
const redes = createTesteDeRede({ maquinas: maquinasEscolha, run: cargaRun, testes: () => ajustesDaEscolha.testesDeRede, onErro: logError });
const escolhaRoutes = createEscolhaRoutes({
  projetos: () => projetosDaEscolha(cadastroEmMemoria, maquinasEscolha.map((m) => m.id)),
  fichaDoCliente,
  maquinas: () => maquinasEscolha,
  sessoes: () => store.all(),
  niveis: () => Object.fromEntries(carga.view().maquinas.map(({ id, nivel, puxou }) => [id, { nivel, puxou }])),
  redes,
  ajustes: {
    get: () => ajustesDaEscolha,
    set(corpo) {
      ajustesDaEscolha = saveEscolha({ ...ajustesDaEscolha, ...corpo });
      return ajustesDaEscolha;
    },
  },
  isOn: (chave) => features[chave] === true,
  isLoopback,
  hasToken: hasDisplayToken,
  log,
});

/** O Woodpecker da Mesa: a cópia em memória muda junto com o config.json (POST /api/ajustes/woodpecker). */
const hostGravado = hostDoWoodpecker(config.woodpecker?.host);
let ajusteDoWoodpecker = hostGravado && typeof config.woodpecker?.token === 'string' ? { host: hostGravado, token: config.woodpecker.token } : null;
const woodpecker = createWoodpecker({ config: () => ajusteDoWoodpecker });
const woodpeckerRoutes = createWoodpeckerRoutes({
  ler: () => ajusteDoWoodpecker,
  gravar(valor) {
    saveWoodpecker(valor);
    ajusteDoWoodpecker = valor;
  },
  isLoopback,
  hasToken: hasDisplayToken,
  log,
});

const actions = createActionRoutes({
  store,
  chat,
  panel,
  control,
  discovery,
  motor,
  banco,
  cadastro: () => cadastroEmMemoria,
  maquinas: () => maquinasEscolha.map((m) => m.id),
  // As rotas do cadastro sobem depois; a função só é chamada num pedido, com elas já montadas.
  pastaExiste: (maquina, caminho) => cadastroRoutes.pastaExiste(maquina, caminho),
  features: {
    get: () => features,
    set(next) {
      features = saveFeatures(next);
      chat.setEnabled(features.chat);
      store.notify();
      return features;
    },
  },
  vigia,
  isLoopback,
  isHookCaller,
  hasToken: hasDisplayToken,
  // O `gh` do Mac lê o Mapa e assume o Ticket da filha aberta por ele (#251).
  run: cargaRun,
  logError,
  log,
});

/**
 * Lista do autocomplete (src/comandos.js): abre o claude na pasta só para pedir os comandos. Sem o SDK ou sem o
 * claude, `comandos` é null e a rota responde a lista vazia.
 */
const comandos = query && claudeBin ? createComandos({
  query,
  claudePath: claudeBin,
  // Como no motor: o cwd do query das listagens de VPS é uma pasta do Mac.
  pastaLocal: DATA_DIR,
  maquinaPorId(id) {
    const maquina = carga.maquinas.find((m) => m.id === id);
    if (!maquina) throw new Error(`a máquina ${id} não está mais nos Ajustes`);
    return maquina.ssh ? maquina : null;
  },
  log,
}) : null;
const comandosRoutes = createComandosRoutes({
  comandos,
  motor,
  store,
  maquinas: () => maquinasEscolha.map((m) => m.id),
  // A pasta cadastrada que nenhuma sessão abriu ainda também tem a lista; a vista segue valendo para a filha.
  pastas: () => [
    ...cadastroEmMemoria.flatMap((p) => Object.entries(p.pastas).map(([maquina, caminho]) => ({ maquina, caminho }))),
    ...(banco?.pastasVistas() ?? []),
  ],
  hasToken,
  log,
});

/**
 * Log-job (src/log-job.js): LOG_JOB_URL e LOG_JOB_API_KEY vêm do plist (scripts/mac.js). Sem elas, a página de
 * projetos fica sem os registros e a gaveta "Sem projeto" só com as pastas; o resto segue igual.
 */
const logJob = createLogJob({ url: process.env.LOG_JOB_URL, chave: process.env.LOG_JOB_API_KEY });
/** Salvou ou apagou um projeto: relê a cópia e manda o snapshot de novo (o projetoCadastrado das sessões muda). */
const aoMudarCadastro = () => {
  cadastroEmMemoria = banco.cadastro();
  store.notify();
};
const projetosRoutes = createProjetosRoutes({
  banco,
  cadastro: () => cadastroEmMemoria,
  aoMudarCadastro,
  logJob,
  store,
  motor,
  sessoes: () => store.view().sessions,
  estadoDe: (id) => estadoDe(id),
  maquinas: () => maquinasEscolha.map((m) => m.id),
  run: cargaRun,
  // A Análise da ficha (#248) abre uma Demanda como a Nova demanda; o cadastro sobe depois, chamado só num pedido.
  abrirDemanda: createAbrirDemanda({ banco, motor, pastaExiste: (maquina, caminho) => cadastroRoutes.pastaExiste(maquina, caminho), vigia, log }),
  // As redes que um Cliente pode escolher: as que têm Teste de rede nos Ajustes (#235).
  redes: () => Object.keys(ajustesDaEscolha.testesDeRede),
  isOn: (chave) => features[chave] === true,
  hasToken,
  log,
});
/** O formulário de projeto pergunta às máquinas da escolha (com o Mac) pelas pastas e pelos repositórios. */
const cadastroRoutes = createCadastroRoutes({
  banco,
  cadastro: () => cadastroEmMemoria,
  run: cargaRun,
  maquinas: () => maquinasEscolha,
  isOn: (chave) => features[chave] === true,
  hasToken,
  log,
});
/**
 * A Mesa do Dev-flow (spec do PR 8): as raias são os pares (projeto, repositório) com a chave Na Mesa; a medição roda
 * o plugin jp pelo runner da Carga, uma raia por vez. PAINEL_JP_DIR troca o jp do Mac (o plugin falso dos testes).
 * Sem banco (motor desligado), a Mesa fica vazia.
 */
const raiasDaMesaAgora = () => (banco ? raiasDaMesa(cadastroEmMemoria, banco.chavesDaMesa()) : []);
const medicao = createMedicao({
  raias: raiasDaMesaAgora,
  maquinas: () => maquinasEscolha,
  run: cargaRun,
  pastaExiste: (maquina, caminho) => cadastroRoutes.pastaExiste(maquina, caminho),
  dir: join(DATA_DIR, 'mesa'),
  jpDir: process.env.PAINEL_JP_DIR || null,
  onChange: () => store.notify(),
  onAviso: (aviso) => {
    log(`aviso da Mesa: ${aviso.name} (${Object.entries(aviso.contagens).map(([caixa, n]) => `${n} em ${caixa}`).join(', ')})`);
    push.notify(aviso);
  },
  onError: logError,
});
resumoDaMesa = () => {
  const resumo = medicao.resumo();
  // A sua vez no menu: os rascunhos prontos e as sessões da Mesa paradas esperando você.
  return { ...resumo, suaVez: resumo.suaVez + (mesaAcoes?.paradas() ?? 0) };
};
/** PAINEL_MESA_MODELO troca o modelo das sessões da Mesa (a prova com sessões reais usa haiku); o resto é ignorado. */
const modeloDaMesa = (() => {
  const pedido = process.env.PAINEL_MESA_MODELO;
  if (!pedido) return null;
  if (['opus', 'sonnet', 'haiku'].includes(pedido)) return pedido;
  log(`PAINEL_MESA_MODELO ignorado: só opus, sonnet ou haiku (veio "${pedido}")`);
  return null;
})();
/** A Escolha da Mesa: a mesma da Nova demanda, com o clone de cada máquina no lugar da pasta cadastrada. */
const escolherParaMesa = (raia, { recusas }) => escolhaDoProjeto({
  projeto: { nome: raia.projeto, pastas: raia.clones },
  rede: redeDoProjeto(cadastroEmMemoria.find((p) => p.nome.toLowerCase() === String(raia.projeto).toLowerCase())?.cliente, fichaDoCliente),
  maquinas: maquinasEscolha,
  contagem: sessoesPorMaquina(store.all()),
  limites: ajustesDaEscolha.limiteDeSessoes,
  niveis: Object.fromEntries(carga.view().maquinas.map(({ id, nivel, puxou }) => [id, { nivel, puxou }])),
  estadoDaRede: redes.estado,
  recusas,
}).sugerida;
/** A conferência das Ações no Dev-flow (src/acoes-conferencia.js): montada junto com as ações da Mesa. */
let conferencia = null;
/** As regras de alarme (src/alarmes.js): também com o banco, rodadas no tique das ações da Mesa. */
let alarmes = null;
/** O Checkup (src/checkup.js): com o banco e o SDK, roda quando um alarme abre e a cada 15 min com Ação em andamento. */
let checkup = null;
/** A Auditoria (src/auditoria-agente.js): com o banco e o SDK, abre ou comenta issues de melhoria a cada intervalo dos Ajustes. */
let auditoriaAgente = null;
/** O sono do Mac visto pelo tique de 1 min (src/sono.js); criado com o tique, para a partida lenta não parecer sono. */
let sonoDoTique = null;
/** A situação da sessão para a Mesa: o turno acabou e só o segundo plano roda (`awaiting`) é sessão parada. */
const situacaoDaSessao = (id) => {
  const s = store.get(id);
  return s ? (s.status === 'working' && s.awaiting ? 'idle' : s.status) : null;
};
if (banco) {
  const pastaExiste = (maquina, caminho) => cadastroRoutes.pastaExiste(maquina, caminho);
  mesaAcoes = createMesaAcoes({
    banco,
    medicao,
    raias: raiasDaMesaAgora,
    maquinas: () => maquinasEscolha,
    abrirSessaoDaAcao: createAbrirSessaoDaAcao({ motor, pastaExiste, vigia, log }),
    conferir: (id) => conferencia?.pedir(id).catch((e) => logError('a conferência das Ações da Mesa', e)),
    escolher: escolherParaMesa,
    motor,
    store,
    // A Ação que vira Divergência avisa sempre (spec 3.10), sem depender da vigia da sessão.
    avisarDivergencia: (aviso) => {
      log(`aviso da Mesa: Divergência em ${aviso.name}`);
      push.notify(aviso);
    },
    prompts: async () => {
      const jp = await medicao.caminhoDoJp();
      if (!jp) throw Object.assign(new Error('o plugin jp não está no Mac'), { status: 409 });
      return import(pathToFileURL(join(jp, 'skills', 'flow', 'scripts', 'flow-actions.mjs')).href);
    },
    modelo: modeloDaMesa,
    pedidos: (sessionId) => permissions.forSession(sessionId),
    responder: (id, respostas) => permissions.decide(id, 'allow', respostas),
    woodpecker,
    log,
    onError: logError,
    registrar,
    dormidoDesde: (desde) => sonoDoTique?.dormidoDesde(desde) ?? 0,
  });
  conferencia = createConferencia({
    banco, medicao, raias: raiasDaMesaAgora, woodpecker, aplicarNaAcao: (id, fato) => mesaAcoes.aplicar(id, fato), onError: logError,
    situacao: situacaoDaSessao, emFundo: (id) => mesaAcoes.emFundo(id),
  });
  alarmes = createAlarmes({
    banco,
    fontes: () => ({
      // Sem a Medição automática (PAINEL_MESA=0) ou sem a Carga (PAINEL_CARGA=0), nada é lido sozinho: sem leitura velha nem máquina muda.
      raias: raiasDaMesaAgora().map((r) => (process.env.PAINEL_MESA !== '0' ? r : { ...r, auto: false })),
      estadoDaRaia: (id) => medicao.estado(id),
      maquinas: process.env.PAINEL_CARGA !== '0' ? carga.view().maquinas : [],
      situacao: situacaoDaSessao,
    }),
    avisar: (aviso) => {
      log(`aviso de alarme: ${aviso.name}${aviso.fechou ? ' fechou' : ''} (${aviso.alvo})`);
      push.notify(aviso);
    },
    registrar,
    onError: logError,
  });
  if (query && claudeBin) {
    checkup = createCheckup({
      banco,
      query,
      ferramentas,
      claudePath: claudeBin,
      cwd: DATA_DIR,
      fontes: { lerLog: registro.lerLog, raias: raiasDaMesaAgora, estadoDaRaia: (id) => medicao.estado(id) },
      avisar: (aviso) => {
        log(`aviso do Checkup: ${aviso.name}`);
        push.notify(aviso);
      },
      registrar,
      onErro: logError,
    });
    alarmes.aoAbrirAlarme((alarme) => checkup.pedir('alarme', alarme));
    auditoriaAgente = createAuditoriaAgente({
      banco, query, ferramentas, claudePath: claudeBin, cwd: DATA_DIR, lerLog: registro.lerLog, ajustes: () => ajusteDaAuditoria, registrar, onErro: logError,
    });
  }
}
const alarmesRoutes = createAlarmesRoutes({ alarmes, hasToken });
// Finanças: só o token das Telas (o do display da bancada e o do relógio não chegam aqui: não estão na lista do display).
const financas = createFinancas({ config: () => config.financas });
// E a Chave de Finanças (ADR 0009): a passkey do 1Password destrava por 15 minutos; sem ela, as rotas respondem 403.
// Só no painel de verdade (a pasta padrão, ou com o túnel no ar): o painel de teste (PAINEL_DIR próprio) não pede.
const chaveLigada = chaveDeFinancasLigada({ painelDir: process.env.PAINEL_DIR, tunel: Boolean(tunnel) });
if (!chaveLigada) log('Chave de Finanças desligada: painel de teste (PAINEL_DIR próprio e sem túnel)');
const chaveDeFinancas = createChaveDeFinancas({ file: join(DATA_DIR, 'financas-chaves.json') });
const chaveRoutes = createChaveRoutes({
  ligada: chaveLigada,
  chave: chaveDeFinancas,
  hasToken,
  isLoopback,
  pelaPorta: (req) => Boolean(tunnel?.entry.isTunnel(req)),
  hostDoTunel: () => config.tunnel?.host ?? '',
  porta: config.port,
  log,
});
const financasRoutes = createFinancasRoutes({ financas, hasToken, destravada: (req) => !chaveLigada || chaveDeFinancas.sessao(cookieDe(req)) !== null });
const avisosDeFinancas = createAvisosDeFinancas({ financas, push, file: join(DATA_DIR, 'financas-avisos.json'), onError: logError });
const auditoriaRoutes = createAuditoriaRoutes({
  alarmes, issues: createIssuesDaAuditoria(), checkup: () => checkup?.ultimo() ?? null, diagnosticos: () => checkup?.diagnosticos() ?? [],
  agente: () => auditoriaAgente?.estado() ?? null,
  ajustes: {
    get: () => ajusteDaAuditoria,
    set(mudancas) {
      ajusteDaAuditoria = saveAuditoria({ ...ajusteDaAuditoria, ...mudancas });
      log(`Auditoria mudada pelo Mac: a cada ${ajusteDaAuditoria.intervaloHoras} h, ${ajusteDaAuditoria.modelo}`);
      return ajusteDaAuditoria;
    },
  },
  isLoopback,
  hasToken,
});
const mesaRoutes = createMesaRoutes({
  banco,
  cadastro: () => cadastroEmMemoria,
  raias: raiasDaMesaAgora,
  medicao,
  maquinas: () => maquinasEscolha,
  corDe: (projeto) => coresDosProjetos.corDe(projeto),
  aoMudarChaves: () => store.notify(),
  isOn: (chave) => features[chave] === true,
  hasToken,
  mesaAcoes,
  motorDisponivel: () => motor.disponivel(),
  woodpecker,
});

async function readLocalEvent(req, res) {
  if (!isHookCaller(req)) {
    req.resume();
    sendJson(res, 403, { success: false, error: 'só aceita eventos do próprio Mac' });
    return null;
  }
  return readHookEvent(req, res, MAX_HOOK_BODY);
}

/** Status line do Claude Code (só do próprio Mac): traz o uso do plano em `rate_limits`. */
async function handleUsage(req, res) {
  if (!isHookCaller(req)) {
    req.resume();
    return sendJson(res, 403, { success: false, error: 'só aceita o uso do próprio Mac' });
  }
  let payload;
  try {
    payload = JSON.parse(await readBody(req, MAX_USAGE_BODY));
  } catch (error) {
    if (error.status) throw error;
    return sendJson(res, 400, { success: false, error: 'JSON inválido' });
  }
  return sendJson(res, 200, { success: true, data: { changed: usage.update(payload) } });
}

async function handleHook(req, res) {
  const event = await readLocalEvent(req, res);
  if (!event) return undefined;
  // Sessão do motor: ele mesmo manda os eventos dela; o hook (de uma instalação antiga) não conta de novo.
  if (motor.conhece(event.session_id)) return sendJson(res, 200, { success: true, data: { ignorado: true } });
  store.ingest(event);
  if (event.hook_event_name === 'UserPromptSubmit') usageProbe.nudge();
  return sendJson(res, 200, { success: true });
}

/** Hook PermissionRequest do Mac: segura a conexão até alguém decidir no painel (ver holdPermission). */
async function handlePermissionHook(req, res) {
  const event = await readLocalEvent(req, res);
  if (!event) return undefined;
  // Sessão do motor: o pedido chega pelo canUseTool. 204 = sem decisão por aqui.
  if (motor.conhece(event.session_id)) {
    res.writeHead(204);
    return res.end();
  }
  store.ingest(event);
  return holdPermission(res, event, permissions);
}

async function handleDecision(req, res, id) {
  let body;
  try {
    body = JSON.parse(await readBody(req, MAX_API_BODY));
  } catch {
    return sendJson(res, 400, { success: false, error: 'corpo inválido' });
  }
  const { decision, answers } = body ?? {};
  if (decision !== 'allow' && decision !== 'deny') {
    return sendJson(res, 400, { success: false, error: 'decision deve ser allow ou deny' });
  }
  let settled;
  try {
    settled = permissions.decide(id, decision, answers);
  } catch (error) {
    return sendJson(res, 400, { success: false, error: error.message });
  }
  if (!settled) return sendJson(res, 410, { success: false, error: 'esse pedido já foi respondido ou expirou' });
  process.stdout.write(`[painel] ${new Date().toISOString()} decisão pelo painel: ${decision}${answers ? ' (com respostas)' : ''}\n`);
  return sendJson(res, 200, { success: true, data: { id, decision } });
}

function handleStream(req, res) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-store',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  // Cliente que parou de ler (aba suspensa, aparelho travado): fecha em vez de acumular; ele reconecta e recebe o atual.
  const send = (snapshot) => {
    if (res.writableLength > SSE_MAX_BUFFERED) return res.destroy();
    return res.write(`event: snapshot\ndata: ${JSON.stringify(snapshot)}\n\n`);
  };
  send(store.view());
  const unsubscribe = store.subscribe(send);
  const ping = setInterval(() => res.write(': ping\n\n'), SSE_PING_MS);
  req.on('close', () => {
    clearInterval(ping);
    unsubscribe();
  });
}

/**
 * Detalhe de uma sessão do motor: a conversa (uma página: `pular` itens do fim, e quantos há antes), a demanda com o estado e a entrega mais nova, a proposta de modo, o
 * modo e a medição (src/banco.js).
 */
async function detalheDoMotor(id, pular, paginas) {
  const sessao = banco?.sessao(id);
  if (!sessao) return {};
  // A sessão de uma Ação não tem Demanda: o detalhe vem sem demanda, estado e entrega.
  const demanda = sessao.demandaId ? banco.demanda(sessao.demandaId) : null;
  return {
    ...paginaDaConversa(await motor.conversa(id), pular, paginas),
    demanda,
    estado: demanda && estadoDe(demanda.id),
    entrega: demanda && banco.ultimaEntrega(demanda.id),
    entregas: demanda ? banco.contarEntregas(demanda.id) : 0,
    sessoesDaDemanda: demanda ? banco.sessoesDaDemanda(demanda.id).length : 1,
    cartaoFilha: motor.cartaoDaFilha(id),
    proposta: sessao.propostaModo ? { modo: sessao.propostaModo, motivo: sessao.propostaMotivo } : null,
    medicao: banco.medicao(id),
    motorInfo: { modo: sessao.modo, modelo: sessao.modelo, maquina: sessao.maquina, worktree: sessao.worktree, branch: sessao.branch, base: sessao.base },
  };
}

/**
 * A conversa da Sessão de fora (src/conversa-de-fora.js), na mesma página da do motor, com `cortada` quando o começo
 * do transcript ficou de fora. Sem transcript legível, nada (o detalhe segue com o resumo).
 */
async function conversaDeFora(session, pular, paginas) {
  let conversa = null;
  if (session.machine) conversa = store.remoteConversa(session.id);
  else {
    try {
      conversa = await conversaDoTranscript(session.transcriptPath);
    } catch (error) {
      if (error.code !== 'ENOENT') logError('conversa de fora', error);
    }
  }
  return conversa ? { ...paginaDaConversa(conversa.itens, pular, paginas), cortada: conversa.cortada } : {};
}

async function handleDetail(res, id, url) {
  const session = store.get(id);
  if (!session) return sendJson(res, 404, { success: false, error: 'sessão não encontrada' });
  let summary = session.machine ? store.remoteSummary(id) : null;
  try {
    if (!session.machine) summary = await readSummary(session.transcriptPath);
  } catch (error) {
    if (error.code !== 'ENOENT') logError('resumo', error);
  }
  const [view] = toView({ [id]: session }, Date.now()).map(decorate);
  const pular = url.searchParams.get('pular');
  const paginas = url.searchParams.get('paginas');
  const conversa = session.motor ? await detalheDoMotor(id, pular, paginas) : await conversaDeFora(session, pular, paginas);
  return sendJson(res, 200, {
    success: true,
    data: {
      ...view,
      cwd: session.cwd,
      lastPrompt: session.lastPrompt,
      lastPromptAt: session.lastPromptAt ?? null,
      lastChat: session.lastChat ?? null,
      chatHistory: session.machine ? [] : chat.historyOf(id),
      startedAt: session.startedAt,
      permissions: permissions.forSession(id),
      subagentsRecent: recentSubagents(session).map(subagentView),
      summary,
      ...conversa,
    },
  });
}

async function serveStatic(res, pathname) {
  const relative = normalize(pathname === '/' ? '/index.html' : pathname).replace(/^(\.\.[/\\])+/, '');
  const file = join(PUBLIC_DIR, relative);
  if (!file.startsWith(PUBLIC_DIR)) return sendJson(res, 403, { success: false, error: 'caminho inválido' });
  try {
    const raw = await readFile(file);
    const content = textoServido(relative.replace(/^\//, ''), raw, { versao: ASSET_VERSION, pesados: PESADOS });
    res.writeHead(200, {
      'Content-Type': MIME[extname(file)] ?? 'application/octet-stream',
      'Cache-Control': NO_STORE.has(relative.replace(/^\//, '')) ? 'no-store' : 'no-cache',
    });
    return res.end(content);
  } catch {
    return sendJson(res, 404, { success: false, error: 'não encontrado' });
  }
}

async function route(req, res) {
  // "//x" seria lido como outro host; junta as barras do começo antes de interpretar.
  const url = new URL((req.url ?? '/').replace(/^\/{2,}/, '/'), 'http://painel.local');
  const { pathname } = url;
  if (req.method === 'POST' && pathname === '/hook') return handleHook(req, res);
  if (req.method === 'POST' && pathname === '/usage') return handleUsage(req, res);
  if (req.method === 'POST' && pathname === '/permission') return handlePermissionHook(req, res);
  if (await remoteRoutes.handle(req, res, pathname)) return undefined;
  if (watchRoutes.handle(req, res, url)) return undefined;
  if (vigiaRoutes.handle(req, res, url)) return undefined;
  if (await pushRoutes.handle(req, res, url)) return undefined;
  if (await pairingRoutes.handle(req, res, url)) return undefined;
  if (await escolhaRoutes.handle(req, res, url)) return undefined;
  if (await woodpeckerRoutes.handle(req, res, url)) return undefined;
  if (await actions.handle(req, res, url)) return undefined;
  if (await projetosRoutes.handle(req, res, url)) return undefined;
  if (await cadastroRoutes.handle(req, res, url)) return undefined;
  if (await mesaRoutes.handle(req, res, url)) return undefined;
  if (alarmesRoutes.handle(req, res, url)) return undefined;
  if (await auditoriaRoutes.handle(req, res, url)) return undefined;
  if (await chaveRoutes.handle(req, res, url)) return undefined;
  if (await financasRoutes.handle(req, res, url)) return undefined;
  if (await comandosRoutes.handle(req, res, url)) return undefined;
  if (await cargaRoutes.handle(req, res, url)) return undefined;
  const decisionRoute = pathname.match(/^\/api\/permissions\/([\w-]{1,80})$/);
  const seenRoute = pathname.match(/^\/api\/sessions\/([\w-]{1,80})\/seen$/);
  if (req.method === 'POST' && (decisionRoute || seenRoute)) {
    if (!hasDisplayToken(req, url)) return sendJson(res, 401, { success: false, error: 'token inválido' });
    if (seenRoute) return sendJson(res, 200, { success: true, data: { changed: store.markSeen(seenRoute[1]) } });
    return handleDecision(req, res, decisionRoute[1]);
  }
  if (req.method !== 'GET') return sendJson(res, 405, { success: false, error: 'método não permitido' });
  if (pathname === '/health') return sendJson(res, 200, { success: true, data: { sessions: store.view().sessions.length } });
  if (pathname.startsWith('/api/')) {
    if (!hasDisplayToken(req, url)) return sendJson(res, 401, { success: false, error: 'token inválido' });
    if (pathname === '/api/stream') return handleStream(req, res);
    if (pathname === '/api/sessions') return sendJson(res, 200, { success: true, data: store.view() });
    const match = pathname.match(/^\/api\/sessions\/([\w-]{1,80})$/);
    if (match) return handleDetail(res, match[1], url);
    return sendJson(res, 404, { success: false, error: 'rota não existe' });
  }
  if (await pesadosRoutes.handle(req, res, url)) return undefined;
  return serveStatic(res, pathname);
}

/** Erro numa rota: vai ao log com o método e o caminho (sem a query, que pode ter o token). */
const handleWith = (handler) => (req, res) => {
  handler(req, res).catch((error) => {
    logError(`${req.method} ${req.url?.split('?')[0]}`, error);
    if (!res.headersSent) sendJson(res, error.status ?? 500, { success: false, error: error.status ? error.message : 'erro interno' });
  });
};
const server = createServer(handleWith(route));

setInterval(() => store.tick(), PRUNE_EVERY_MS).unref();
// Os Avisos de finanças: a cada 15 min (e logo ao subir) manda uma vez cada Aviso novo; sem config, não faz nada.
const tiqueDeFinancas = () => avisosDeFinancas.tique().catch((e) => logError('os Avisos de finanças', e));
setInterval(tiqueDeFinancas, TIQUE_DE_FINANCAS_MS).unref();
setTimeout(tiqueDeFinancas, 15_000).unref();
const refreshApp = () => Promise.all([appLinks.refresh(), appUsage.refresh()]);
refreshApp();
setInterval(refreshApp, APP_REFRESH_MS).unref();
usageProbe.start();
// PAINEL_CARGA=0 desliga a leitura das Máquinas e o teste de rede, útil em testes.
if (process.env.PAINEL_CARGA !== '0') {
  carga.start();
  redes.start();
}
// PAINEL_MESA=0 desliga a Medição automática da Mesa (o ↻ e a abertura seguem medindo).
if (process.env.PAINEL_MESA !== '0') medicao.iniciar();
// As ações da Mesa: a espera por vaga e o registro das que rodam, a cada minuto (mesmo sem a Medição automática).
// As regras de alarme vão no mesmo tique (spec-auditoria, 2), sem timer próprio, e o Checkup confere ali se já deu 15 min.
if (mesaAcoes) {
  sonoDoTique = createDespertar({ intervaloMs: 60_000 });
  setInterval(() => {
    // Antes das Ações: a espera pela máquina desconta o sono que este tique acabou de ver.
    const dormiuMs = sonoDoTique();
    mesaAcoes.tique().catch((e) => logError('o tique das ações da Mesa', e));
    // O tique atrasado é o do Mac que acabou de despertar (às vezes só ~45 s, na manutenção, e volta a dormir): as
    // máquinas ainda não responderam, e a rodada que começasse agora pararia com o Mac. Alarmes, Checkup e Auditoria
    // esperam o tique seguinte.
    if (dormiuMs) {
      registrar({ evento: 'mac.acordou', msg: `o Mac acordou depois de ${Math.round(dormiuMs / 60_000)} min dormindo`, ms: dormiuMs });
      return;
    }
    try {
      // Abriu ou fechou alarme: o snapshot leva a conta nova (o ponto do item Auditoria).
      const antes = alarmesAbertos();
      alarmes?.tique();
      if (alarmesAbertos() !== antes) store.notify();
    } catch (e) {
      logError('as regras de alarme', e);
    }
    try {
      checkup?.tique();
    } catch (e) {
      logError('o Checkup', e);
    }
    try {
      auditoriaAgente?.tique();
    } catch (e) {
      logError('a Auditoria', e);
    }
  }, 60_000).unref();
}
// A conferência decide pelo ritmo de cada Raia (1 min executando, 30 s confirmando); o tique só olha quem venceu.
if (conferencia) setInterval(() => conferencia.tique().catch((e) => logError('a conferência das Ações da Mesa', e)), TIQUE_DA_CONFERENCIA_MS).unref();
// PAINEL_DESCOBRIR=0 desliga a descoberta (só os hooks contam), útil em testes.
if (process.env.PAINEL_DESCOBRIR !== '0') discovery.start();
// As sessões do motor abertas no banco voltam ao painel como Desligadas.
motor.semear();
// As Ações da Mesa que a queda pegou no meio, depois do motor (spec 3.6): religa, confirma ou volta para a fila.
mesaAcoes?.recuperar().catch((e) => logError('a recuperação das Ações da Mesa', e));
if (!usageProbe.available) process.stderr.write('[painel] não achei o `claude`: o uso do plano vem só da status line e do app do Claude\n');

const shutdown = () => {
  try {
    motor.fecharTudo();
  } catch (error) {
    logError('fechar as sessões do motor', error);
  }
  store.flush();
  banco?.fechar();
  registro.fechar();
  process.exit(0);
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

server.listen(config.port, config.host, () => {
  process.stdout.write(`[painel] ouvindo em http://${config.host}:${config.port}\n`);
  if (remoteGate.names.length) process.stdout.write(`[painel] máquinas remotas: ${remoteGate.names.join(', ')}\n`);
  if (config.maquinas.length) process.stdout.write(`[painel] carga lida de: ${config.nomeLocal}, ${config.maquinas.map((m) => m.nome).join(', ')}\n`);
});
// Só no 127.0.0.1: quem chega aqui é o cloudflared do próprio Mac.
if (tunnel) {
  createServer(handleWith((req, res) => tunnel.entry.handle(req, res))).listen(tunnel.port, '127.0.0.1', () => {
    process.stdout.write(`[painel] porta do túnel em http://127.0.0.1:${tunnel.port} (Access de ${config.tunnel.team})\n`);
  });
}
