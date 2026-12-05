// O texto do cartão de uma Sessão nos Quadros (quadro "Web · Quadros"): a linha do modelo, a frase do que ela faz
// agora e a ação na cor da Situação. Puro, sem DOM; as palavras seguem o quadro "Textos" (rótulos de situação).
import { pedidoDe } from './acoes.js';
import { maisUrgente, situacaoDe } from './aparencia.js';
import { ACTIVITY_WORD, elapsed, maiuscula } from './format.js';

const contar = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

/**
 * O modelo, curto e em minúscula: "claude-opus-5-5" → "opus 5.5"; "claude-sonnet-4-5-20250929" → "sonnet 4.5";
 * "claude-3-5-haiku-20241022" → "haiku 3.5". Nome que não segue o padrão passa como veio (sem o "claude-").
 * @param {string | null | undefined} model
 */
export function modeloCurto(model) {
  if (typeof model !== 'string' || !model.trim()) return '';
  const nome = model.trim().toLowerCase().replace(/\[.*?\]$/, '').replace(/^claude-/, '').replace(/-\d{8}$/, '');
  const familiaPrimeiro = nome.match(/^([a-z]+)-(\d+)(?:-(\d+))?$/);
  if (familiaPrimeiro) return `${familiaPrimeiro[1]} ${[familiaPrimeiro[2], familiaPrimeiro[3]].filter(Boolean).join('.')}`;
  const versaoPrimeiro = nome.match(/^(\d+)(?:-(\d+))?-([a-z]+)$/);
  if (versaoPrimeiro) return `${versaoPrimeiro[3]} ${[versaoPrimeiro[1], versaoPrimeiro[2]].filter(Boolean).join('.')}`;
  return nome;
}

/** 182400 → "182 mil tokens"; 1250000 → "1,3 milhão de tokens"; 2500000 → "2,5 milhões de tokens". */
export function tokensEmPalavras(n) {
  if (!Number.isFinite(n) || n <= 0) return '';
  if (n < 1000) return `${Math.round(n)} tokens`;
  if (n < 999_500) return `${Math.round(n / 1000)} mil tokens`;
  const milhoes = Math.round(n / 100_000) / 10;
  return `${String(milhoes).replace('.', ',')} ${milhoes < 2 ? 'milhão' : 'milhões'} de tokens`;
}

/** A linha sob o nome: "opus 5.5, 182 mil tokens" (o que faltar sai). */
export const metaDoCartao = (sessao) => [modeloCurto(sessao.model), tokensEmPalavras(sessao.contextTokens)].filter(Boolean).join(', ');

/**
 * A ação na cor da Situação, em caixa de frase (quadro "Textos"): com pedido em aberto o verbo (Aprovar comando,
 * Responder, Aprovar plano); terminou "Terminou, ver"; erro "Deu erro"; rodando a atividade (Lendo, Na web,
 * Delegando…); senão a Situação.
 */
export function acaoDoCartao(sessao) {
  const pedido = sessao.permission;
  if (pedido) {
    const kind = pedido.agentType ? 'permission' : pedido.kind;
    const textos = pedidoDe(kind);
    const comando = kind === 'permission' && (!pedido.toolName || pedido.toolName === 'Bash');
    // "Aprovar comando" e "Aprovar plano" (emAberto); pergunta e outra ferramenta, a palavra curta (Responder, Aprovar).
    const verbo = comando || kind === 'plan' ? textos.emAberto : textos.naAgora;
    return pedido.count > 1 ? `${verbo} (${pedido.count})` : verbo;
  }
  const situacao = situacaoDe(sessao);
  if (situacao === 'esperando') return 'Esperando você';
  if (situacao === 'terminou') return 'Terminou, ver';
  if (situacao === 'erro') return 'Deu erro';
  if (situacao === 'rodando') return maiuscula(ACTIVITY_WORD[sessao.activity] ?? 'rodando');
  return maiuscula(situacao);
}

/**
 * Uma chamada de ferramenta como o servidor a descreve (src/tools.js#describeTool: "Bash: …", "Edit x.js",
 * "WebFetch host", "Agente: …", "x (MCP)") → { verbo, alvo } para virar frase.
 */
const FERRAMENTAS = Object.freeze([
  [/^Bash: (.+)$/, 'rodar'],
  [/^(?:Read|LS|NotebookRead) (.+)$/, 'ler'],
  [/^(?:Grep|Glob) (.+)$/, 'procurar'],
  [/^(?:Edit|Write|MultiEdit|NotebookEdit) (.+)$/, 'editar'],
  [/^WebFetch (.+)$/, 'abrir'],
  [/^WebSearch (.+)$/, 'buscar'],
  [/^Agente: (.+)$/, 'delegar'],
  [/^(.+ \(MCP\))$/, 'usar'],
]);

/** Cada verbo em duas formas: o pedido ("Quer rodar: …") e o que ela está fazendo ("Rodando: …"). */
const FORMAS = Object.freeze({
  rodar: { quer: (a) => `Quer rodar: ${a}`, fazendo: (a) => `Rodando: ${a}` },
  ler: { quer: (a) => `Quer ler ${a}`, fazendo: (a) => `Lendo ${a}` },
  procurar: { quer: (a) => `Quer procurar ${a}`, fazendo: (a) => `Procurando ${a}` },
  editar: { quer: (a) => `Quer editar ${a}`, fazendo: (a) => `Editando ${a}` },
  abrir: { quer: (a) => `Quer abrir ${a}`, fazendo: (a) => `Lendo ${a}` },
  buscar: { quer: (a) => `Quer buscar na web: ${a}`, fazendo: (a) => `Buscando na web: ${a}` },
  delegar: { quer: (a) => `Quer delegar: ${a}`, fazendo: (a) => `Delegando: ${a}` },
  usar: { quer: (a) => `Quer usar ${a}`, fazendo: (a) => `Usando ${a}` },
});

function fraseDaFerramenta(descricao, forma) {
  const texto = String(descricao ?? '').trim();
  for (const [padrao, verbo] of FERRAMENTAS) {
    const achou = texto.match(padrao);
    if (achou) return FORMAS[verbo][forma](achou[1].trim());
  }
  return null;
}

/** O que um Subagente está fazendo, para "Delegou para X, que está …". */
const GERUNDIO = Object.freeze({
  read: 'lendo', write: 'editando', bash: 'rodando um comando', web: 'na web', delegate: 'delegando',
  plan: 'planejando', ask: 'perguntando', mcp: 'usando um conector', think: 'pensando', compact: 'compactando',
});

function fraseDoSubagente(sessao) {
  const [primeiro] = sessao.subagents ?? [];
  if (!primeiro) return null;
  const total = Math.max(sessao.subagentCount ?? 0, sessao.subagents.length);
  const quem = total > 1 ? `${primeiro.type} e mais ${total - 1}` : primeiro.type;
  if (total > 1) return `Delegou para ${quem}`;
  const fazendo = primeiro.status === 'waiting' ? 'espera você' : `está ${GERUNDIO[primeiro.activity] ?? 'rodando'}`;
  return `Delegou para ${quem}, que ${fazendo}`;
}

/** O pedido em aberto, em frase: "Quer rodar: …", "Tem uma pergunta para você", "Explore quer editar x.js". */
function fraseDoPedido(pedido) {
  if (pedido.kind === 'question') return pedido.agentType ? `${pedido.agentType} tem uma pergunta para você` : 'Tem uma pergunta para você';
  if (pedido.kind === 'plan') return 'Tem um plano para você aprovar';
  const frase = fraseDaFerramenta(pedido.tool, 'quer') ?? `Quer usar ${pedido.toolName || 'uma ferramenta'}`;
  return pedido.agentType ? `${pedido.agentType} ${frase.charAt(0).toLowerCase()}${frase.slice(1)}` : frase;
}

/** Os textos curtos que o servidor põe no `detail` (src/state.js) e a frase de cada um no cartão. */
const DETALHES = Object.freeze({
  'pergunta para você': 'Tem uma pergunta para você',
  'plano para aprovar': 'Tem um plano para você aprovar',
  'esperando você': 'Espera você',
  'esperando novo pedido': 'Esperando um pedido novo',
  'sessão aberta': 'Aberta, sem pedido ainda',
  'compactando a conversa': 'Compactando a conversa',
  'parou com erro': 'Parou com erro',
});

/**
 * A frase do que a Sessão faz agora (a linha do meio do cartão), em sans e caixa de frase, a partir do que o
 * snapshot traz: o pedido em aberto, o Subagente, a ferramenta, a Situação.
 * @param {object} sessao a Sessão como vem do snapshot
 * @param {number} agora relógio do servidor, em ms (para o "Sem sinal há")
 */
export function fazendoAgora(sessao, agora) {
  if (sessao.stale) return `Sem sinal há ${elapsed(sessao.lastEventAt, agora)}`;
  if (sessao.permission) return fraseDoPedido(sessao.permission);
  const detalhe = String(sessao.detail ?? '').trim();
  const situacao = situacaoDe(sessao);
  if (situacao === 'terminou') return 'A resposta está pronta';
  if (situacao === 'encerrada') return 'A sessão fechou';
  if (situacao === 'parada' && detalhe === 'terminou') return 'Terminou e você já viu';
  if (situacao === 'erro') return detalhe && detalhe !== 'parou com erro' ? `Parou com erro: ${detalhe}` : 'Parou com erro';
  if (situacao === 'rodando' && sessao.activity === 'delegate') {
    const subagente = fraseDoSubagente(sessao);
    if (subagente) return subagente;
  }
  if (DETALHES[detalhe]) return DETALHES[detalhe];
  const permissao = detalhe.match(/^permissão: (.+)$/);
  if (permissao) return fraseDaFerramenta(permissao[1], 'quer') ?? `Quer usar ${permissao[1]}`;
  return fraseDaFerramenta(detalhe, 'fazendo') ?? (detalhe ? maiuscula(detalhe) : maiuscula(situacao));
}

/**
 * A frase da família no cartão dela: "Com 2 filhas e 1 subagente Explore". Quando uma Sessão de dentro espera
 * você, ela vem junto: "Com 2 filhas. Widget do Mac espera você".
 * @param {{ session: object }[]} members os membros como groupFamilies devolve (a principal primeiro)
 */
export function fraseDaFamilia(members) {
  const filhas = members.length - 1;
  const sessoes = members.map((m) => m.session);
  const subagentes = sessoes.reduce((soma, s) => soma + (s.subagentCount ?? s.subagents?.length ?? 0), 0);
  const unico = subagentes === 1 ? sessoes.flatMap((s) => s.subagents ?? [])[0]?.type : null;
  const deSubagente = subagentes ? ` e ${contar(subagentes, 'subagente', 'subagentes')}${unico ? ` ${unico}` : ''}` : '';
  const base = `Com ${contar(filhas, 'filha', 'filhas')}${deSubagente}`;
  const esperando = sessoes.slice(1).find((s) => situacaoDe(s) === 'esperando');
  return esperando ? `${base}. ${esperando.name} espera você` : base;
}

/**
 * Quem dá a cor e a ação ao cartão da família: a principal, ou a Sessão de dentro que precisa mais de você
 * (uma filha esperando acende o cartão inteiro).
 */
export const vozDaFamilia = (members) => maisUrgente(members.map((m) => m.session));
