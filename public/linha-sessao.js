// O texto de uma linha de Sessão na Agora (quadro "Celular, lista" e os cartões de "Web · Quadros"): o que ela faz
// numa frase com maiúscula, o modelo e o tamanho do contexto, e o tempo na Situação. Puro, sem DOM.
import { situacaoDe } from './aparencia.js';
import { maiuscula } from './format.js';

const SEGUNDO = 1000;
const MINUTO = 60 * SEGUNDO;
const HORA = 60 * MINUTO;
const DIA = 24 * HORA;

/**
 * Há quanto tempo, curto e com espaço, como no canvas: "agora", "45 s", "3 min", "2 h", "3 d".
 * Abaixo de 10 s é "agora" (o segundo a segundo distrai); até 48 h conta em horas.
 */
export function tempoCurto(desde, agora) {
  const ms = Math.max(0, agora - desde);
  if (!Number.isFinite(ms) || ms < 10 * SEGUNDO) return 'agora';
  if (ms < MINUTO) return `${Math.floor(ms / SEGUNDO)} s`;
  if (ms < HORA) return `${Math.floor(ms / MINUTO)} min`;
  if (ms < 2 * DIA) return `${Math.floor(ms / HORA)} h`;
  return `${Math.floor(ms / DIA)} d`;
}

/** 182400 → "182 mil tokens"; 800 → "800 tokens"; 1250000 → "1,3 milhão de tokens"; sem número, "". */
export function tokensPorExtenso(n) {
  if (!Number.isFinite(n) || n <= 0) return '';
  if (n < 1000) return `${Math.round(n)} tokens`;
  const mil = Math.round(n / 1000);
  if (mil < 1000) return `${mil} mil tokens`;
  const milhoes = Math.round(n / 100_000) / 10;
  const numero = String(milhoes).replace('.', ',');
  return `${numero} ${milhoes < 2 ? 'milhão' : 'milhões'} de tokens`;
}

/** "opus 5.5, 182 mil tokens" (o que os cartões dos Quadros mostram embaixo do nome). */
export function modeloETokens({ model, contextTokens } = {}) {
  return [model, tokensPorExtenso(contextTokens)].filter(Boolean).join(', ');
}

/**
 * A linha de baixo do nome na Agora larga: onde a Sessão roda (a Máquina, quando não é o Mac, e o projeto) e o
 * modelo com o contexto. "vps-dev, loja-web, opus 5.5, 182 mil tokens". Sem agrupar por projeto, o projeto entra aqui.
 */
export function metaDaLinha(sessao) {
  return [sessao.machine, sessao.project, modeloETokens(sessao)].filter(Boolean).join(', ');
}

/** O verbo de quem pede para usar uma ferramenta, como na cabeça do cartão de pedido (detalhe-topo.js). */
const PEDE = Object.freeze({
  Bash: 'quer rodar',
  Edit: 'quer editar',
  MultiEdit: 'quer editar',
  Write: 'quer editar',
  NotebookEdit: 'quer editar',
  Read: 'quer ler',
  WebFetch: 'quer abrir',
  WebSearch: 'quer buscar',
  Task: 'quer chamar um Subagente',
  Agent: 'quer chamar um Subagente',
});

/** O que vem depois do nome da ferramenta no rótulo do servidor (src/tools.js#describeTool): "Bash: x" → "x". */
function objetoDaFerramenta(nome, rotulo = '') {
  if (/^Agente:/.test(rotulo)) return rotulo.replace(/^Agente:\s*/, '').trim();
  if (!nome || !rotulo.startsWith(nome)) return '';
  return rotulo.slice(nome.length).replace(/^:?\s*/, '').trim();
}

/** Comando e Subagente levam dois-pontos antes do que vem ("Quer rodar: npm test"); arquivo e endereço, não. */
const COM_DOIS_PONTOS = new Set(['Bash', 'Task', 'Agent']);

/** "quer rodar: Publica o site", "quer editar Login.tsx", "quer usar o conector fetch". Sem maiúscula. */
function fraseDoPedido({ kind, toolName = '', tool = '' }) {
  if (kind === 'question') return 'tem uma pergunta para você';
  if (kind === 'plan') return 'quer seguir um plano';
  if (toolName.startsWith('mcp__')) return `quer usar o conector ${toolName.split('__').at(-1)}`;
  const verbo = PEDE[toolName] ?? `quer usar ${toolName}`;
  const objeto = objetoDaFerramenta(toolName, tool);
  if (!objeto) return verbo;
  return COM_DOIS_PONTOS.has(toolName) ? `${verbo}: ${objeto}` : `${verbo} ${objeto}`;
}

/** O pedido em aberto: o de um Subagente começa pelo nome dele ("test-runner quer rodar: …"). */
function fraseDoPedidoAberto(pedido) {
  const frase = fraseDoPedido(pedido);
  return pedido.agentType ? `${pedido.agentType} ${frase}` : maiuscula(frase);
}

/** Rótulos do servidor que já são frases: só ganham maiúscula ou viram uma frase melhor. */
const FRASES_FEITAS = Object.freeze({
  'pergunta para você': 'Tem uma pergunta para você',
  'plano para aprovar': 'Quer seguir um plano',
  'esperando você': 'Esperando você',
  'esperando novo pedido': 'Esperando um novo pedido',
  'sessão aberta': 'Aberta, sem pedido ainda',
});

/** O que a Sessão está fazendo, a partir do rótulo da ferramenta (src/tools.js#describeTool). */
const FAZENDO = Object.freeze([
  [/^Bash:\s*(.+)$/, (_, o) => maiuscula(o)],
  [/^(?:Read|NotebookRead)\s+(.+)$/, (_, o) => `Lendo ${o}`],
  [/^(?:Edit|MultiEdit|Write|NotebookEdit)\s+(.+)$/, (_, o) => `Editando ${o}`],
  [/^(?:Grep|Glob)\s+(.+)$/, (_, o) => `Procurando ${o}`],
  [/^WebFetch\s+(.+)$/, (_, o) => `Lendo ${o}`],
  [/^WebSearch\s+(.+)$/, (_, o) => `Buscando ${o}`],
  [/^Agente:\s*(.+)$/, (_, o) => `Chamando um Subagente: ${o}`],
  [/^(.+) \(MCP\)$/, (_, o) => `Usando o conector ${o}`],
  [/^(\S+) pede permissão:\s*(\w+)(.*)$/, (_, quem, nome, resto) => `${quem} ${fraseDoPedido({ toolName: nome, tool: `${nome}${resto}` })}`],
  [/^permissão:\s*(\w+)(.*)$/, (_, nome, resto) => maiuscula(fraseDoPedido({ toolName: nome, tool: `${nome}${resto}` }))],
]);

function fraseDoDetalhe(detalhe) {
  const texto = (detalhe ?? '').trim();
  if (FRASES_FEITAS[texto]) return FRASES_FEITAS[texto];
  for (const [padrao, frase] of FAZENDO) {
    const achou = texto.match(padrao);
    if (achou) return frase(...achou);
  }
  return maiuscula(texto);
}

/** "Delegou para test-runner" (e "e mais 1" quando são vários), como no canvas. */
function fraseDosSubagentes(subagentes) {
  const ativos = subagentes.filter((s) => s.status !== 'done');
  if (!ativos.length) return '';
  const mais = ativos.length > 1 ? ` e mais ${ativos.length - 1}` : '';
  return `Delegou para ${ativos[0].type}${mais}`;
}

/**
 * A frase da linha, com maiúscula, do jeito do canvas ("Quer rodar: npm run deploy", "Delegou para test-runner",
 * "Lendo www.postgresql.org", "Terminou e você já viu"). Usa só o que vem na lista de sessões.
 * @param {object} sessao a Sessão como vem do snapshot
 * @param {number} agora relógio do servidor, em ms (para o "sem sinal há")
 */
export function fraseDaLinha(sessao, agora) {
  if (sessao.stale) return `Sem sinal há ${tempoCurto(sessao.lastEventAt, agora)}`;
  if (sessao.permission) return fraseDoPedidoAberto(sessao.permission);
  const situacao = situacaoDe(sessao);
  if (situacao === 'terminou') return 'Terminou, falta você ver';
  if (situacao === 'encerrada') return 'Encerrada';
  if (situacao === 'parada' && (!sessao.detail || sessao.detail === 'terminou')) return 'Terminou e você já viu';
  if (situacao === 'erro') return maiuscula(sessao.detail || 'parou com erro');
  if (situacao !== 'esperando' && sessao.activity === 'delegate' && sessao.subagents?.length) {
    const frase = fraseDosSubagentes(sessao.subagents);
    if (frase) return frase;
  }
  return fraseDoDetalhe(sessao.detail);
}
