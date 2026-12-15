// Topo do detalhe da sessão (#51): o loop da Situação, a linha da Sessão, o contexto numa barra e a cabeça do pedido.
// Puro (sem DOM): detail.js põe na tela o que sai daqui.
import { aparenciaDe } from './aparencia.js';
import { ACTIVITY_WORD, elapsed, maiuscula, palavraDaAtividade, placeOf } from './format.js';

/**
 * O que toca no topo do detalhe: o loop em vídeo da Situação (com a arte parada de poster enquanto carrega), ou só
 * a arte parada com movimento reduzido.
 * O src só muda quando a Situação muda; o detalhe compara o src para não recomeçar o vídeo a cada snapshot.
 * @param {object} sessao a Sessão (do snapshot ou do GET do detalhe)
 * @param {{ movimentoReduzido?: boolean }} opcoes
 */
export function midiaDoTopo(sessao, { movimentoReduzido = false } = {}) {
  const { situacao, loop, arte } = aparenciaDe(sessao);
  return movimentoReduzido
    ? { situacao, tipo: 'imagem', src: arte }
    : { situacao, tipo: 'video', src: loop, poster: arte };
}

/**
 * Tempo em fala, como nos quadros do canvas: "32 s", "12 min", "1 h 05", "agora".
 * @param {number} desde quando começou, em ms
 * @param {number} agora relógio do servidor, em ms
 */
export function tempoFalado(desde, agora) {
  return elapsed(desde, agora).replace(/^(\d+)s$/, '$1 s');
}

/** "há 32 s", ou "agora" nos primeiros segundos. */
const haQuanto = (desde, agora) => {
  const tempo = tempoFalado(desde, agora);
  return tempo === 'agora' ? 'agora' : `há ${tempo}`;
};

/**
 * A linha da Situação no cabeçalho ("Esperando você há 1 min", "Rodando, lendo há 2 min", "Terminou agora"): a
 * mesma Situação que o Clawd pinta, com a atividade de quem está rodando (quadro Cel-Pergunta).
 * @param {object} sessao a Sessão (do snapshot ou do GET do detalhe)
 * @param {number} agora relógio do servidor, em ms
 */
export function linhaDaSituacao(sessao, agora) {
  // Sessão do motor sem processo: a próxima mensagem a retoma (src/motor.js).
  if (sessao.desligada) return `Desligada ${haQuanto(sessao.since, agora)}`;
  const { situacao, nome } = aparenciaDe(sessao);
  const fazendo = situacao === 'rodando' && palavraDaAtividade(sessao) ? `, ${palavraDaAtividade(sessao)}` : '';
  return `${maiuscula(nome)}${fazendo} ${haQuanto(sessao.since, agora)}`;
}

/**
 * Linha sob o nome da Sessão ("loja-web, opus 5.5, aberta há 12 min", quadro Web-Detalhe), a curta da folha do
 * celular ("loja-web, aberta há 12 min", Cel-Pedido) e as marcas dos estados raros ao lado.
 * O caminho inteiro (cwd) não entra: o detalhe põe no title. Vigiada é o botão do cabeçalho, não marca.
 * @param {object} sessao a Sessão (sem o GET do detalhe, ainda sem startedAt)
 * @param {number} agora relógio do servidor, em ms
 */
export function linhaDaSessao(sessao, agora) {
  const { machine, model, startedAt } = sessao;
  const onde = [placeOf(sessao), machine ? `na ${machine}` : ''];
  const aberta = Number.isFinite(startedAt) ? `aberta há ${tempoFalado(startedAt, agora)}` : '';
  const juntar = (partes) => partes.filter(Boolean).join(', ');
  const marcas = [
    sessao.scheduled ? '⏱ tarefa agendada' : '',
    sessao.archived ? 'arquivada no painel' : '',
    sessao.background ? 'aberta com claude --bg' : '',
  ];
  return { linha: juntar([...onde, model ?? '', aberta]), curta: juntar([...onde, aberta]), marcas: marcas.filter(Boolean) };
}

/** Janela de contexto: a comum e a longa (modelos [1m]); passou da comum, só pode ser a longa (relógio e display contam igual). */
const JANELA = 200_000;
const JANELA_LONGA = 1_000_000;
/** A partir daqui a barra avisa: âmbar perto de compactar, coral quase cheia. */
const ALTO = 70;
const CRITICO = 90;

/** 156000 → "156 mil"; 1000000 → "1 milhão"; 1250000 → "1,3 milhão". */
function emPalavras(n) {
  if (n < 1_000_000) return `${Math.round(n / 1000)} mil`;
  const milhoes = Math.round(n / 100_000) / 10;
  return `${String(milhoes).replace('.', ',')} milhão`;
}

/**
 * Quanto da janela de contexto a Sessão já usou, para a barra do topo; null sem leitura.
 * @param {{ contextTokens?: number | null }} sessao
 * @returns {{ pct: number, nivel: 'normal' | 'alto' | 'critico', texto: string, usado: string } | null}
 *   usado: "56 mil de 200 mil tokens", embaixo do medidor do bloco Sessão.
 */
export function contextoDe({ contextTokens } = {}) {
  if (!Number.isFinite(contextTokens) || contextTokens <= 0) return null;
  const janela = contextTokens > JANELA ? JANELA_LONGA : JANELA;
  const pct = Math.min(100, Math.round((contextTokens * 100) / janela));
  const nivel = pct >= CRITICO ? 'critico' : pct >= ALTO ? 'alto' : 'normal';
  const total = emPalavras(janela);
  const de = total.endsWith('milhão') ? `${total} de tokens` : `${total} tokens`;
  return { pct, nivel, texto: `Contexto em ${pct}%: ${emPalavras(contextTokens)} de ${de}`, usado: `${emPalavras(contextTokens)} de ${de}` };
}

/** O que o Claude quer fazer, pela ferramenta do pedido. A que não está aqui aparece pelo nome. */
const FRASE_DA_FERRAMENTA = Object.freeze({
  Bash: 'quer rodar um comando',
  Edit: 'quer editar um arquivo',
  MultiEdit: 'quer editar um arquivo',
  Write: 'quer editar um arquivo',
  NotebookEdit: 'quer editar um arquivo',
  Read: 'quer ler um arquivo',
  WebFetch: 'quer usar a web',
  WebSearch: 'quer usar a web',
  Task: 'quer chamar um Subagente',
  Agent: 'quer chamar um Subagente',
});

function fraseDoPedido({ kind, toolName = '' }) {
  if (kind === 'question') return 'tem uma pergunta';
  if (kind === 'plan') return 'quer seguir um plano';
  if (toolName.startsWith('mcp__')) return 'quer usar um conector';
  return FRASE_DA_FERRAMENTA[toolName] ?? `quer usar ${toolName}`;
}

function esperaDoPedido(createdAt, agora) {
  if (!Number.isFinite(createdAt)) return '';
  const passou = tempoFalado(createdAt, agora);
  return passou === 'agora' ? ', pediu agora' : `, esperando há ${passou}`;
}

/** O título grande do cartão: o comando (sem o "Bash: "), a ferramenta, ou nada na pergunta (as perguntas falam). */
function tituloDoPedido({ kind, tool = '' }) {
  if (kind === 'question') return '';
  if (kind === 'plan') return 'Plano para aprovar';
  return tool.replace(/^Bash: /, '');
}

/**
 * O texto da faixa de estado acima do pé (decisão 13): a falha ao ler, Encerrada ou Desligada; vazio sem nada a dizer.
 * A Desligada diverge do quadro (#205): diz que o turno em andamento não volta, para ninguém esperar que a próxima
 * mensagem o continue.
 * @param {{ falha?: string | null, sessao?: object | null, desligada?: boolean, agora?: number }} estado
 */
export function textoDoEstado({ falha = null, sessao = null, desligada = false, agora = Date.now() } = {}) {
  if (falha) return `⚠ Não consegui ler a conversa (${falha}).`;
  if (sessao?.status === 'ended') {
    const quando = new Date(sessao.lastEventAt ?? agora);
    const dia = quando.toLocaleDateString('pt-BR', { day: 'numeric', month: 'numeric' });
    const hora = quando.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    return `Encerrada em ${dia} às ${hora}.`;
  }
  if (desligada) return 'Desligada: o processo parou, e o turno que estava rodando não volta. A conversa está guardada; a próxima mensagem a retoma.';
  return '';
}

/**
 * Cabeça do cartão de pedido: "Quer rodar um comando, esperando há 32 s" (o rótulo do painel), "Quer rodar um
 * comando" (a frase da folha do celular, que já diz a espera no cabeçalho) e o título.
 * Pedido de dentro de um Subagente começa por ele: "◇ test-runner quer rodar um comando…".
 * @param {{ kind: string, toolName?: string, tool?: string, createdAt?: number, agentType?: string | null }} pedido
 * @param {number} agora relógio do servidor, em ms
 */
export function cabecaDoPedido(pedido, agora) {
  const frase = fraseDoPedido(pedido);
  const quem = pedido.agentType ? `◇ ${pedido.agentType} ${frase}` : maiuscula(frase);
  return { rotulo: `${quem}${esperaDoPedido(pedido.createdAt, agora)}`, frase: quem, titulo: tituloDoPedido(pedido) };
}

/**
 * O botão de mandar a resposta (quadro Cel-Pergunta): "Responder com Zod" quando há uma pergunta só, de uma
 * opção, já escolhida; "Responder" quando a resposta é escrita; com mais de uma pergunta, "Enviar respostas".
 */
export function rotuloDoResponder(pedido, escolhas = {}) {
  const perguntas = pedido?.questions ?? [];
  if (perguntas.length > 1) return 'Enviar respostas';
  const [pergunta] = perguntas;
  const escolha = pergunta ? escolhas[pergunta.question] : null;
  // Resposta escrita no lugar da opção (#75): "Responder" puro, o texto não cabe no botão.
  const ehOpcao = pergunta?.kind === 'choice' && (pergunta.options ?? []).some((o) => o.label === escolha);
  return ehOpcao ? `Responder com ${escolha}` : 'Responder';
}

/**
 * Um passo da conversa (quadro Web-Detalhe: "L Leu package.json", "$ Rodou npm run build"), a partir do rótulo
 * curto que o servidor manda em `summary.recentTools` (src/tools.js#describeTool).
 * @param {string} texto ex.: "Read README.md", "Bash: npm test", "Agente: revisa o servidor", "search (MCP)"
 * @returns {{ icone: string, verbo: string, alvo: string }}
 */
export function passoDaFerramenta(texto = '') {
  const mcp = texto.match(/^(.*) \(MCP\)$/);
  if (mcp) return { icone: '⧉', verbo: 'Usou', alvo: mcp[1] };
  const [, nome = texto, resto = ''] = texto.match(/^(\w+):? ?(.*)$/s) ?? [];
  const passo = PASSOS[nome];
  return passo ? { ...passo, alvo: resto } : { icone: '·', verbo: nome, alvo: resto };
}

const PASSOS = Object.freeze({
  Read: { icone: 'L', verbo: 'Leu' },
  Edit: { icone: 'E', verbo: 'Editou' },
  Write: { icone: 'E', verbo: 'Escreveu' },
  NotebookEdit: { icone: 'E', verbo: 'Editou' },
  Bash: { icone: '$', verbo: 'Rodou' },
  Agente: { icone: '◇', verbo: 'Delegou' },
  Grep: { icone: '/', verbo: 'Procurou' },
  Glob: { icone: '/', verbo: 'Procurou' },
  WebFetch: { icone: 'W', verbo: 'Abriu' },
  WebSearch: { icone: 'W', verbo: 'Buscou' },
});

/**
 * A pílula de um Subagente no detalhe ("◇ test-runner terminou", "◇ Explore lendo"), quadro Web-Detalhe.
 * @param {{ type: string, status: string, activity?: string | null }} agente
 */
export function pilulaDoSubagente(agente) {
  const fazendo = agente.status === 'done'
    ? 'terminou'
    : agente.status === 'waiting' ? 'esperando você' : ACTIVITY_WORD[agente.activity] ?? 'rodando';
  return `◇ ${agente.type} ${fazendo}`;
}
