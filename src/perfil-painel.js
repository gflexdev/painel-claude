// src/perfil-painel.js
// O Perfil do painel (ADR 0016): o que a Sessão do motor carrega no lugar da configuração do usuário da Máquina. A
// sonda do #238 (2026-12-19, mac-m4 e vps-dev) achou o caminho: `settingSources: ['project']` deixa de fora o
// settings.json, o CLAUDE.md global e as skills soltas do usuário, e o `enabledPlugins` das settings da linha de
// comando liga, dos plugins instalados na Máquina, só os da lista. O que falta lá fica de fora sem erro. Puro.

/** Os plugins de trabalho, `nome@marketplace` como no installed_plugins.json. O log-job é obrigatório: dele sai a cobrança. */
export const PLUGINS_DO_PERFIL = Object.freeze([
  'mattpocock-skills@claude-plugins-official',
  'ponytail@ponytail',
  'jaguar-plus@onebeat',
  'qa-system@qa-auto-system',
  'log-job@log-job',
]);

/** Dependem da conta ou da Máquina, não do Perfil: os conectores do claude.ai e a memória automática (uma pasta por Máquina). */
export const AMBIENTE_DO_PERFIL = Object.freeze({ ENABLE_CLAUDEAI_MCP_SERVERS: 'false', CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1' });

/** O log-job lê a chave dele do `env` do settings.json do usuário, que o Perfil deixa de fora: só ela vem de lá. */
export const VARIAVEIS_DO_LOG_JOB = Object.freeze(['LOG_JOB_URL', 'LOG_JOB_API_KEY']);

/**
 * O ambiente do `claude`: `base` (ambienteDoMotor) com o do Perfil e o log-job lido do texto do settings.json do Mac
 * (`lerSettings`, que pode lançar). O LOG_JOB_* herdado do processo do painel sai: vale o da Máquina. Numa Máquina
 * remota, `lerSettings` é null: o log-job é lido lá (src/remoto.js, LOG_JOB_DA_MAQUINA).
 * @param {Record<string, string>} base
 * @param {(() => string) | null} lerSettings
 */
export function ambienteDoPerfil(base, lerSettings) {
  let env = {};
  try {
    env = (lerSettings && JSON.parse(lerSettings())?.env) ?? {};
  } catch { /* sem settings.json legível, o log-job fica sem chave, como numa Máquina sem ele */ }
  const doLogJob = VARIAVEIS_DO_LOG_JOB.filter((nome) => typeof env[nome] === 'string').map((nome) => [nome, env[nome]]);
  const semLogJob = Object.fromEntries(Object.entries(base).filter(([nome]) => !VARIAVEIS_DO_LOG_JOB.includes(nome)));
  return { ...semLogJob, ...AMBIENTE_DO_PERFIL, ...Object.fromEntries(doLogJob) };
}

/** As opções do `query` que o Perfil fixa. O modo auto, igual em toda Máquina: as Regras do painel dizem os limites. */
export const opcoesDoPerfil = () => ({
  settingSources: ['project'],
  settings: {
    enabledPlugins: Object.fromEntries(PLUGINS_DO_PERFIL.map((plugin) => [plugin, true])),
    permissions: { defaultMode: 'auto' },
  },
});

/**
 * Os plugins do Perfil que não vieram no init, pelo nome antes do @, na ordem da lista. O init diz a chave instalada em
 * `source`; o `name` é o do plugin.json, que pode ser outro (o jaguar-plus se chama jp). Sem a lista no init não dá
 * para saber: nenhum.
 */
export function pluginsQueFaltam(plugins) {
  if (!Array.isArray(plugins)) return [];
  const carregados = new Set(plugins.map((plugin) => plugin?.source));
  return PLUGINS_DO_PERFIL.filter((plugin) => !carregados.has(plugin)).map((plugin) => plugin.split('@')[0]);
}
