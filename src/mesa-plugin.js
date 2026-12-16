// src/mesa-plugin.js
// O plugin `jp` visto pela Mesa (spec do PR 8, 3.3; ADR 0007): onde ele está, os scripts que a Mesa roda no clone de
// cada máquina e a leitura de cada resposta. Puro: quem roda é o runner da Carga (src/mesa-medicao.js). A Mesa lê só
// os campos que conhece, pelo nome; regra de flow nenhuma mora aqui.
import { caminhoValido, normalizar } from './cadastro.js';
import { aspas } from './remoto.js';

/** Da 0.49.0 em diante: a primeira com `mesa` no `--summary`. */
const MINIMA = [0, 49, 0];
export const ARQUIVO_DOS_PLUGINS = '~/.claude/plugins/installed_plugins.json';
/** A lista na VPS, lida pelo ssh; o parse é no Mac, como o ~/.claude.json do PR 6. */
export const SCRIPT_DOS_PLUGINS = 'head -c 1000000 "$HOME/.claude/plugins/installed_plugins.json"';
/** Na VPS o node vem do nvm, que o ssh sem login não carrega. Sem nvm, fica o node do PATH. */
const NVM = '. "$HOME/.nvm/nvm.sh" >/dev/null 2>&1; ';

const SESSAO = 'bash "$CLAUDE_PLUGIN_ROOT/skills/flow/scripts/session.sh"';
const RASCUNHO = 'bash "$CLAUDE_PLUGIN_ROOT/skills/pr-review/scripts/rascunho.sh"';
const DEVFLOW = 'bash "$CLAUDE_PLUGIN_ROOT/scripts/lib/devflow.sh"';
/**
 * O clone buscou o origin há menos de 1 min (a Fila, outra Ficha, uma sessão nele)? A Ficha e o plano da Train gravam a
 * medição no Dev-flow por cima da de quem mediu antes: medida com refs velhas, ela desfaz a mais nova.
 */
const FETCH_RECENTE = '[ -n "$(find "$(git rev-parse --git-path FETCH_HEAD)" -mmin -1 2>/dev/null)" ]';
const CHAMADAS = Object.freeze({
  fila: () => 'node "$CLAUDE_PLUGIN_ROOT/skills/flow/scripts/flow-queue.mjs" --summary',
  passos: () => `${DEVFLOW} step-session list --json`,
  // Os eventos que contam de um PR (o review publicado: `review` ou `approved`), pelo HTTP do Dev-flow, sem git.
  eventos: ({ pr }) => `${DEVFLOW} events ${pr} --json`,
  // Manda o Dev-flow reler o PR no GitHub: o cancelado que outro push já publicou só sai de 5c/7c relido.
  reler: ({ pr }) => `${DEVFLOW} reread ${pr}`,
  rascunhos: () => `${RASCUNHO} list --json`,
  // O texto de cada rascunho, um JSON por linha: os motivos que a Mesa mostra para você decidir sem abrir a sessão.
  relatorios: () => `{ jq -c '{pr, relatorio}' "$(git rev-parse --path-format=absolute --git-common-dir)"/flow/rascunhos/*.json 2>/dev/null || true; }`,
  // O flow.sh faz o fetch dele (e avisa na Ficha se falhar) só quando o do clone passou de 1 min.
  ficha: ({ pr }) => `FLOW_SEM_FETCH=$(${FETCH_RECENTE} && echo 1) bash "$CLAUDE_PLUGIN_ROOT/skills/flow/scripts/flow.sh" --json --pr ${pr}`,
  // A Train de um ambiente (ADR 0010 do jp): o que está em curso, a ordem e o que fica de fora. O plan não faz fetch;
  // o que falha segue com as refs que há, como a Fila do jp.
  train: ({ ambiente }) => `{ ${FETCH_RECENTE} || git fetch origin --quiet || true; } && node "$CLAUDE_PLUGIN_ROOT/skills/flow/scripts/flow-train-collect.mjs" plan --environment ${ambiente} --json`,
  // A Train roda em segundo plano (o `run` do jp) enquanto a sessão espera o aviso: o processo vivo diz que ela anda.
  // O [.] impede o pgrep de achar o próprio comando.
  train_rodando: ({ ambiente }) => `{ pgrep -f 'flow-train-collect[.]mjs run .*--environment ${ambiente}' >/dev/null && echo sim || echo nao; }`,
  // O registro local das Sessões de passo (o fim do passo, spec 3.10) e os descartes que rodam sem sessão (PR 9).
  registros: () => `${SESSAO} list --json`,
  descartar_rascunho: ({ pr }) => `${RASCUNHO} discard ${pr}`,
  descartar_registro: ({ chave }) => `${SESSAO} discard ${chave}`,
  descartar_passo: ({ id }) => `${DEVFLOW} step-session discard ${id}`,
  // A Validação (#124): a nota chega pelo stdin (o runner a passa como `input`) e entra só como "$NOTA", nunca no texto.
  // Reprovar é o `flow reject` do jp: `event.sh <PROD> rejected --note` (skills/flow/SKILL.md, passo 4).
  validar: ({ pr }) => `{ NOTA=$(cat); bash "$CLAUDE_PLUGIN_ROOT/skills/flow/scripts/flow-validated.sh" ${pr} --note "$NOTA"; }`,
  reprovar: ({ pr }) => `{ NOTA=$(cat); bash "$CLAUDE_PLUGIN_ROOT/scripts/lib/event.sh" ${pr} rejected --note "$NOTA"; }`,
  // O whoami responde mesmo com o login vencido: a saída diz o código, e o hostname traduz o `machine` do Dev-flow.
  login: () => 'echo "host $(hostname)"; bash "$CLAUDE_PLUGIN_ROOT/scripts/lib/devflow.sh" whoami 2>&1; echo "saida $?"',
});
export const TEMPOS = Object.freeze({
  fila: 300_000, passos: 30_000, eventos: 30_000, reler: 60_000, rascunhos: 30_000, relatorios: 30_000, ficha: 60_000, train: 120_000, train_rodando: 30_000, login: 30_000,
  registros: 30_000, descartar_rascunho: 30_000, descartar_registro: 30_000, descartar_passo: 30_000, validar: 30_000, reprovar: 30_000,
});
/** A chave do registro local de uma Sessão de passo (session.sh): `review-<PR>` ou `esteira-hml|prod`. */
export const CHAVE_DO_REGISTRO = /^(review-[1-9]\d{0,6}|esteira-(hml|prod))$/;
const ID_DO_PASSO = /^[\w-]{1,80}$/;
const PR = /^\d{1,7}$/;
const PEDEM_PR = new Set(['ficha', 'descartar_rascunho', 'eventos', 'reler', 'validar', 'reprovar']);
const AMBIENTES = new Set(['staging', 'production']);

/** Os campos de uma linha da Fila que a Mesa lê (spec 2). O resto da linha fica de fora da leitura guardada. */
const CAMPOS = Object.freeze([
  'hml', 'prod', 'review', 'titulo', 'autor', 'branch', 'state', 'label', 'acao', 'rotulo', 'rodadas', 'desde', 'parada',
  'urls', 'alerta', 'conjunto', 'espera', 'em_preparo',
]);
/** A caixa de uma linha de alerta, pela ação dela; ação desconhecida não entra no mapa. */
const GRUPO_DA_ACAO = Object.freeze({
  review: 'revisar', release_staging: 'publicarHml', follow_staging: 'publicarHml', release_production: 'publicarProd',
});

const numeros = (versao) => String(versao ?? '').split('.').map((n) => Number.parseInt(n, 10));
function comparar(a, b) {
  for (let i = 0; i < 3; i += 1) {
    const diferenca = (a[i] || 0) - (b[i] || 0);
    if (diferenca) return diferenca;
  }
  return 0;
}

/** A versão do plugin serve à Mesa? */
export function versaoServe(versao) {
  const partes = numeros(versao);
  return partes.length >= 2 && partes.every(Number.isFinite) && comparar(partes, MINIMA) >= 0;
}

const formato = (texto) => Object.assign(new Error(texto), { tipo: 'formato' });
function json(texto) {
  try {
    return JSON.parse(texto);
  } catch {
    throw formato('a resposta não é JSON');
  }
}
const objeto = (valor) => Boolean(valor) && typeof valor === 'object' && !Array.isArray(valor);

/** As entradas do installed_plugins.json, com caminho válido: [{ installPath, version }]. Texto ruim dá []. */
export function candidatosDoInstalled(conteudo) {
  let dados;
  try {
    dados = JSON.parse(conteudo);
  } catch {
    return [];
  }
  if (!objeto(dados?.plugins)) return [];
  const vistos = new Set();
  return Object.values(dados.plugins).flat()
    .filter((e) => objeto(e) && typeof e.installPath === 'string' && caminhoValido(e.installPath))
    .map((e) => ({ installPath: normalizar(e.installPath), version: typeof e.version === 'string' ? e.version : null }))
    .filter((e) => !vistos.has(e.installPath) && vistos.add(e.installPath));
}

/** O script que mostra, numa VPS, o plugin.json de cada caminho: `== <caminho>` e o conteúdo embaixo. */
export function scriptDosNomes(caminhos, aspasDe = aspas) {
  return [
    ...caminhos.filter(caminhoValido).map((c) => `echo ${aspasDe(`== ${c}`)}; head -c 4000 ${aspasDe(`${c}/.claude-plugin/plugin.json`)} 2>/dev/null; echo`),
    'exit 0',
  ].join('\n');
}

/** A saída do scriptDosNomes → Map(caminho → { name, version }); o plugin.json que falta ou não é JSON fica de fora. */
export function nomesDaSaida(saida) {
  const nomes = new Map();
  String(saida).split(/^== /m).slice(1).forEach((bloco) => {
    const [caminho, ...resto] = bloco.split('\n');
    try {
      const { name, version } = JSON.parse(resto.join('\n'));
      if (typeof name === 'string') nomes.set(caminho.trim(), { name, version: typeof version === 'string' ? version : null });
    } catch { /* sem plugin.json */ }
  });
  return nomes;
}

/** O plugin `jp` entre os candidatos (o de versão mais alta, se houver dois): { installPath, versao } ou null. */
export function escolherPlugin(candidatos, nomes) {
  const doJp = candidatos.filter((c) => nomes.get(c.installPath)?.name === 'jp')
    .map((c) => ({ installPath: c.installPath, versao: nomes.get(c.installPath).version ?? c.version }));
  return doJp.sort((a, b) => comparar(numeros(b.versao), numeros(a.versao)))[0] ?? null;
}

/**
 * O script de uma chamada da Mesa: cd no clone, as variáveis do plugin e, na VPS, o nvm antes. O clone e o plugin
 * vêm do cadastro e da medição, nunca de quem pede; mesmo assim só entram válidos e entre aspas. O número do PR, a
 * chave do registro e o id do passo entram no comando sem aspas: só passam depois de conferidos aqui.
 * @param {string} chamada uma de CHAMADAS
 * @param {{ clone?: string, plugin: string, vps?: boolean, pr?: number | string, chave?: string, id?: string, ambiente?: string }} onde o
 *   login não precisa de clone
 */
export function scriptDaMesa(chamada, { clone, plugin, vps = false, pr, chave, id, ambiente }) {
  if (!Object.hasOwn(CHAMADAS, chamada)) throw new Error(`chamada desconhecida: ${chamada}`);
  if (PEDEM_PR.has(chamada) && !PR.test(String(pr))) throw new Error('número do PR inválido');
  if (chamada === 'descartar_registro' && !CHAVE_DO_REGISTRO.test(String(chave ?? ''))) throw new Error('chave inválida');
  if (chamada === 'descartar_passo' && !ID_DO_PASSO.test(String(id ?? ''))) throw new Error('id inválido');
  if ((chamada === 'train' || chamada === 'train_rodando') && !AMBIENTES.has(ambiente)) throw new Error('ambiente inválido');
  const caminhos = chamada === 'login' ? [plugin] : [clone, plugin];
  if (!caminhos.every(caminhoValido)) throw new Error('caminho inválido para o plugin');
  const onde = chamada === 'login'
    ? `cd "$HOME" && export CLAUDE_PLUGIN_ROOT=${aspas(plugin)}`
    : `cd ${aspas(clone)} && export CLAUDE_PROJECT_DIR=${aspas(clone)} CLAUDE_PLUGIN_ROOT=${aspas(plugin)}`;
  if (chamada === 'login') return `${vps ? NVM : ''}${onde} && ${CHAMADAS.login()}`;
  // A saída passa por um arquivo: os scripts do jp saem por process.exit, que num pipe corta o que passa de 64 KB.
  return `${vps ? NVM : ''}${onde} || exit $?; f=$(mktemp) || exit 1; ${CHAMADAS[chamada]({ pr, chave, id, ambiente })} >"$f"; s=$?; cat "$f"; rm -f "$f"; exit $s`;
}

/** `https://github.com/<dono>/<nome>` → `<dono>/<nome>`; outro endereço dá null. */
export function repoDaUrl(url) {
  const achado = /^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/.exec(String(url ?? ''));
  return achado ? `${achado[1]}/${achado[2]}` : null;
}

function linhaDaFila(bruta) {
  const linha = Object.fromEntries(CAMPOS.map((campo) => [campo, bruta?.[campo] ?? null]));
  return { ...linha, vez: bruta?.vez?.sua === true, alerta: bruta?.alerta === true };
}
const lista = (valor) => (Array.isArray(valor) ? valor : []);

/**
 * A saída do `flow-queue.mjs --summary` → a leitura que a Mesa guarda. Só `mesa` é obrigatório; sem ele (ou sem JSON),
 * lança um erro com `tipo: 'formato'`. As linhas de alerta voltam para a caixa da ação delas.
 */
export function leituraDaFila(texto, agora) {
  const dados = json(texto);
  if (!objeto(dados) || !objeto(dados.mesa)) throw formato('a Fila veio sem `mesa`');
  const { mesa } = dados;
  const grupos = {
    revisar: lista(mesa.revisar).map(linhaDaFila),
    publicarHml: lista(mesa.publicarHml).map(linhaDaFila),
    validacao: lista(mesa.comAutores).filter((l) => l?.state === '6').map(linhaDaFila),
    publicarProd: lista(mesa.publicarProd).map(linhaDaFila),
  };
  lista(mesa.alerta).forEach((bruta) => {
    const grupo = GRUPO_DA_ACAO[bruta?.acao];
    if (grupo) grupos[grupo].push({ ...linhaDaFila(bruta), alerta: true });
  });
  return {
    em: agora,
    github: repoDaUrl(dados.urlRepo),
    souRevisor: dados.souRevisor !== false,
    ambienteUnico: dados.topologia?.ambiente_unico === true,
    grupos,
  };
}

/**
 * `step-session list --json` → as Sessões de passo vivas do repositório (o `machine` do Dev-flow é o hostname). Sem o
 * repositório (antes da primeira Fila boa), nenhuma: não há como saber de qual repositório cada uma é.
 */
export function passosDaSaida(texto, github) {
  const dados = json(texto);
  if (!objeto(dados) || !Array.isArray(dados.sessions)) throw formato('as Sessões de passo vieram sem `sessions`');
  return dados.sessions.filter((s) => objeto(s) && github && s.repo === github).map((s) => ({
    id: String(s.id),
    passo: s.step === 'train' ? 'train' : 'review',
    pr: Number.isInteger(s.pr) ? s.pr : null,
    ambiente: s.environment ?? null,
    login: s.login ?? null,
    host: s.machine ?? null,
    desde: s.since ?? null,
    sinal: s.heartbeat_at ?? null,
    // O Dev-flow preenche `without_heartbeat` quando a sessão passou do limite dele sem sinal: a sessão que morreu sem fechar.
    semSinal: s.without_heartbeat != null,
    rascunhoPronto: s.draft_ready === true,
  }));
}

/**
 * `devflow events <pr> --json` → [{ tipo, em (ms), autor }]. O evento sem tipo ou sem data fica de fora; a resposta sem
 * `events` é formato novo.
 */
export function eventosDaSaida(texto) {
  const dados = json(texto);
  if (!objeto(dados) || !Array.isArray(dados.events)) throw formato('os eventos vieram sem `events`');
  return dados.events.filter((e) => objeto(e) && typeof e.type === 'string' && Number.isFinite(Date.parse(e.at)))
    .map((e) => ({ tipo: e.type, em: Date.parse(e.at), autor: e.actor ?? null }));
}

/** `session.sh list --json` → os registros locais da máquina: { chave, tipo, alvo, em, devflowId, rascunhoPronto }. */
export function registrosDaSaida(texto) {
  const dados = json(texto);
  if (!Array.isArray(dados)) throw formato('o registro local não veio como lista');
  return dados.filter((r) => objeto(r) && CHAVE_DO_REGISTRO.test(String(r.chave))).map((r) => ({
    chave: r.chave, tipo: r.tipo ?? null, alvo: r.alvo ?? null, em: r.at ?? null, devflowId: r.devflow_id ?? null, rascunhoPronto: r.rascunho_pronto === true,
  }));
}

/** `rascunho.sh list --json` → os rascunhos da máquina; o que não for lista dá []. */
export function rascunhosDaSaida(texto) {
  const dados = json(texto);
  return lista(dados).filter((r) => Number.isInteger(r?.pr)).map((r) => ({
    pr: r.pr, veredito: r.veredito ?? null, achados: Number.isInteger(r.achados) ? r.achados : 0, em: r.at ?? null,
  }));
}

const MAX_RELATORIO = 30_000;
/** As seções do relatório cujos `###` são motivos; as outras (Verificado e OK, Não verificado, Notas humanas…) não. */
const SECOES_DE_MOTIVO = /^(bloqueador|achado|ressalva)/i;
const limpar = (t) => t.replace(/`/g, '').replace(/\*\*/g, '').trim();

/**
 * O relatório de um rascunho (o texto que vai ao GitHub) → { resumo, motivos: [{ texto, bloqueia }], decidir: [texto] }:
 * a linha do Veredito, os `###` de Bloqueadores, Achados e Ressalvas e o que vem marcado "Para o Revisor decidir".
 */
export function motivosDoRelatorio(relatorio) {
  const motivos = [];
  const decidir = [];
  let resumo = null;
  let secao = '';
  for (const linha of String(relatorio ?? '').split('\n')) {
    const veredito = /^- \*\*Veredito:\*\*\s*(.+)$/.exec(linha);
    if (veredito && resumo === null) resumo = limpar(veredito[1]);
    else if (/^## /.test(linha)) secao = linha.slice(3).trim();
    else if (/^### /.test(linha) && SECOES_DE_MOTIVO.test(secao)) {
      motivos.push({ texto: limpar(linha.slice(4).replace(/^\d+\.\s*/, '')), bloqueia: /^bloqueador/i.test(secao) });
    } else {
      const pede = /^\*\*Para (?:o Revisor|você) decidir[^:]*:\s*(.+?)\*\*\s*$/i.exec(linha);
      if (pede) decidir.push(limpar(pede[1]));
    }
  }
  return { resumo, motivos, decidir };
}

/** A saída das `relatorios` (um JSON por linha) → Map(pr → { resumo, motivos, decidir, relatorio }); linha torta fica de fora. */
export function relatoriosDaSaida(texto) {
  const porPr = new Map();
  for (const linha of String(texto ?? '').split('\n')) {
    try {
      const r = JSON.parse(linha);
      if (Number.isInteger(r?.pr) && typeof r.relatorio === 'string') {
        porPr.set(r.pr, { ...motivosDoRelatorio(r.relatorio), relatorio: r.relatorio.slice(0, MAX_RELATORIO) });
      }
    } catch { /* linha vazia ou torta */ }
  }
  return porPr;
}

/** A saída do script de login → { host, estado, login, validoAte }; estado ok, vencido, fora, sem-node ou falha. */
export function loginDaSaida(saida) {
  const linhas = String(saida).split('\n').map((l) => l.trim());
  const valor = (prefixo) => linhas.find((l) => l.startsWith(prefixo))?.slice(prefixo.length).trim() ?? null;
  const host = valor('host ');
  const codigo = Number(linhas.filter((l) => l.startsWith('saida ')).at(-1)?.slice(6));
  const login = /@([\w.-]+)/.exec(valor('you') ?? '')?.[1] ?? null;
  const ate = /valid until (\S+)/.exec(valor('session:') ?? '')?.[1] ?? null;
  if (codigo === 0 && login) return { host, estado: 'ok', login, validoAte: ate };
  const estado = { 127: 'sem-node', 3: 'fora' }[codigo]
    ?? (codigo === 1 && /devflow login/.test(saida) ? 'vencido' : 'falha');
  return { host, estado, login: null, validoAte: null };
}

const ultimaLinha = (texto) => String(texto ?? '').split('\n').map((l) => l.trim()).filter(Boolean).at(-1)
  ?.replace(/^(🛑|⚠️?)\s*/u, '').slice(0, 200) ?? '';

/** O erro de uma chamada (o do runner, com `codigo` e `stderr`, ou o de formato) → { tipo, texto } para a raia. */
export function erroDoPlugin(erro) {
  if (erro?.tipo === 'formato') return { tipo: 'formato', texto: 'a resposta veio num formato que a Mesa não conhece' };
  if (erro?.codigo === 3) return { tipo: 'fora', texto: ultimaLinha(erro.stderr) || 'o Dev-flow não respondeu' };
  if (erro?.codigo === 1 && /devflow login/.test(erro.stderr ?? '')) return { tipo: 'login', texto: 'o Dev-flow pediu login' };
  if (erro?.codigo === 1) return { tipo: 'recusa', texto: ultimaLinha(erro.stderr) || 'o Dev-flow recusou' };
  if (erro?.codigo === 127) return { tipo: 'sem-node', texto: 'o node não foi encontrado' };
  return { tipo: 'falha', texto: String(erro?.message ?? 'falhou').slice(0, 200) };
}

const passoDaTrain = (b) => ({
  prod: b?.prod ?? null, hml: b?.hml ?? null, titulo: String(b?.titulo ?? ''), autor: String(b?.autor ?? ''), state: b?.state ?? null,
  desde: b?.desde ?? null, migracao: b?.migracao_manual === true, encosta: b?.encosta === true, espera: b?.espera?.em_espera === true,
});

/**
 * A saída do `flow-train-collect.mjs plan --json` → o plano que a gaveta mostra: em curso (mergeadas, esperando o
 * Pipeline ou a migração), a ordem e as de fora, em Espera. Sem `ordem` (ou sem JSON) é "formato novo".
 */
export function planoDaTrain(saida) {
  let bruto = null;
  try {
    bruto = JSON.parse(saida);
  } catch { /* fica null */ }
  if (!bruto || !Array.isArray(bruto.ordem)) throw Object.assign(new Error('formato novo do plano da Train'), { tipo: 'formato' });
  return {
    emCurso: lista(bruto.em_curso).map(passoDaTrain), ordem: bruto.ordem.map(passoDaTrain), espera: lista(bruto.espera).map(passoDaTrain),
    motivo: typeof bruto.motivo === 'string' ? bruto.motivo : null,
  };
}

/** As execuções do Pipeline de um PR, como o Dev-flow leu (`obs.prs[].pipeline`), e os avisos dele na Ficha. */
export function pipelineDaFicha(ficha, pr) {
  const execucoes = lista(ficha?.obs?.prs?.find((p) => p.number === pr)?.pipeline?.execucoes).map((e) => ({
    workflow: String(e.workflow ?? ''), status: e.status ?? null, conclusao: e.conclusao ?? null, url: /^https:\/\//.test(e.url ?? '') ? e.url : null,
    inicio: e.inicio ?? null, fim: e.fim ?? null,
  }));
  const avisos = lista(ficha?.state?.warnings).filter((w) => String(w.code ?? '').startsWith('pipeline')).map((w) => String(w.msg ?? ''));
  return { execucoes, avisos };
}
