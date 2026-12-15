// Tradução do stream do Agent SDK (src/motor.js) para o que o painel já entende: eventos de hook para o store
// (src/state.js) e itens da conversa do detalhe, com o resultado de cada Passo cortado e mascarado, e a página da
// conversa que o detalhe devolve. Mensagens de dentro de subagentes (com parent_tool_use_id) ficam
// de fora dos dois. Puro. Cada mensagem `assistant` do stream costuma trazer um bloco só (texto ou tool_use).
import { arquivoDeSegredo, mascarar } from './mascara.js';
import { itensDoPedido } from './modos.js';
import { describeTool } from './tools.js';

const MAX_TEXTO = 20_000;
const blocosDe = (mensagem) => (Array.isArray(mensagem?.content) ? mensagem.content : []);
const doTopo = (msg) => !msg?.parent_tool_use_id;
const cortar = (texto) => (texto.length > MAX_TEXTO ? `${texto.slice(0, MAX_TEXTO - 1)}…` : texto);

/** Texto da falha de um `result` com erro. O `success` com is_error (erro da API) traz o texto em `result`. */
export function erroDoResult(result) {
  const erros = Array.isArray(result?.errors) ? result.errors.filter(Boolean) : [];
  if (erros.length) return erros.join('; ');
  // Recusa sem checagem do modo automático: aí `result` traz o texto final do Claude, não o erro.
  const recusas = (result?.permission_denials ?? []).filter((recusa) => recusa?.auto_mode_unchecked);
  if (recusas.length) return `o modo automático recusou sem checar: ${recusas.map((recusa) => recusa.tool_name).join(', ')}`;
  const texto = typeof result?.result === 'string' ? result.result.trim() : '';
  return texto || `o turno parou (${result?.subtype ?? 'erro'})`;
}

/** Mensagem do stream → eventos de hook, sem session_id, cwd e transcript_path (o motor completa). */
export function eventosDaMensagem(msg) {
  if (msg?.type === 'system' && msg.subtype === 'init') return [{ hook_event_name: 'SessionStart' }];
  // O começo da compactação (o `compact_boundary` só chega no fim).
  if (msg?.type === 'system' && msg.subtype === 'status' && msg.status === 'compacting') return [{ hook_event_name: 'PreCompact' }];
  if (msg?.type === 'result') return [msg.is_error ? { hook_event_name: 'StopFailure', error: erroDoResult(msg) } : { hook_event_name: 'Stop' }];
  if (!doTopo(msg)) return [];
  if (msg.type === 'assistant') {
    return blocosDe(msg.message)
      .filter((bloco) => bloco.type === 'tool_use')
      .map((bloco) => ({ hook_event_name: 'PreToolUse', tool_name: bloco.name, tool_input: bloco.input ?? {} }));
  }
  if (msg.type === 'user' && blocosDe(msg.message).some((bloco) => bloco.type === 'tool_result')) return [{ hook_event_name: 'PostToolUse' }];
  return [];
}

// Os cortes do resultado de um Passo (spec-detalhe, decisão 8).
const MAX_DIFF = 80;
const MAX_ARQUIVO = 40;
const MAX_SAIDA = 40;
const MAX_TEXTO_DO_PASSO = 20;
const MAX_BYTES = 4096;
const CONTAGEM = new Set(['Read', 'Grep', 'Glob', 'WebFetch']);
const SEGREDO = Object.freeze({ tipo: 'segredo', texto: 'arquivo de segredos, conteúdo escondido' });

const textoDoResultado = (conteudo) => (typeof conteudo === 'string'
  ? conteudo
  : (Array.isArray(conteudo) ? conteudo : []).filter((bloco) => bloco?.type === 'text').map((bloco) => bloco.text).join('\n'));
const linhasDe = (texto) => (texto.trim() ? texto.replace(/\n+$/, '').split('\n') : []);
const doComeco = (linhas, max) => ({ linhas: linhas.slice(0, max), mais: Math.max(0, linhas.length - max) });
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

/** O fim da saída do Bash: as últimas 40 linhas, e menos se elas passam de 4 KB. */
function doFim(linhas) {
  const fim = linhas.slice(-MAX_SAIDA);
  while (fim.length > 1 && fim.join('\n').length > MAX_BYTES) fim.shift();
  if (fim.length === 1 && fim[0].length > MAX_BYTES) fim[0] = fim[0].slice(-MAX_BYTES);
  return { linhas: fim, antes: linhas.length - fim.length };
}

function contagem(nome, texto) {
  const linhas = linhasDe(texto);
  if (nome === 'Read') {
    // O Read numera as linhas ("    12\t…") e numera também a vazia depois do último \n; o que vem sem número não conta.
    const numeradas = linhas.filter((linha) => /^\s*\d+[\t→]/.test(linha));
    if (/^\s*\d+[\t→]$/.test(numeradas.at(-1) ?? '')) numeradas.pop();
    return `leu ${plural(numeradas.length || linhas.length, 'linha', 'linhas')}`;
  }
  const achou = /^Found (\d+) files?/.exec(texto);
  if (achou) return plural(Number(achou[1]), 'arquivo', 'arquivos');
  if (/^No (?:files|matches) found/.test(texto)) return nome === 'Glob' ? '0 arquivos' : 'nada encontrado';
  return nome === 'Glob' ? plural(linhas.length, 'arquivo', 'arquivos') : plural(linhas.length, 'linha', 'linhas');
}

// Cada lado mascarado antes do sinal: com o "- " na frente, a linha `API_KEY = x` já não começa pelo nome.
const diffDe = (edicoes) => edicoes.flatMap((edicao) => [
  ...linhasDe(mascarar(edicao?.old_string)).map((linha) => `- ${linha}`),
  ...linhasDe(mascarar(edicao?.new_string)).map((linha) => `+ ${linha}`),
]);

/**
 * O resultado de um Passo, cortado e mascarado, para abrir na conversa: `passo` é o tool_use ({ name, input }) e
 * `bloco` o tool_result dele. A #191 reusa para a Sessão de fora.
 */
export function resultadoDoPasso({ name, input }, bloco) {
  const args = input && typeof input === 'object' ? input : {};
  if (['Edit', 'MultiEdit', 'Write'].includes(name) && arquivoDeSegredo(args.file_path)) return SEGREDO;
  const texto = mascarar(textoDoResultado(bloco?.content));
  // O erro do Bash é o fim da saída (o resumo do teste que falhou), com o comando; o das outras, o começo.
  if (bloco?.is_error && name === 'Bash') return { tipo: 'erro', comando: mascarar(String(args.command ?? '')), texto: texto.slice(-MAX_BYTES) };
  if (bloco?.is_error) return { tipo: 'erro', texto: texto.slice(0, MAX_BYTES) };
  if (name === 'Edit' || name === 'MultiEdit') {
    return { tipo: 'diff', ...doComeco(diffDe(name === 'Edit' ? [args] : args.edits ?? []), MAX_DIFF) };
  }
  if (name === 'Write') {
    const titulo = /created/i.test(texto) ? 'arquivo novo' : 'reescrito';
    return { tipo: 'arquivo', titulo, ...doComeco(linhasDe(mascarar(String(args.content ?? ''))), MAX_ARQUIVO) };
  }
  if (name === 'Bash') return { tipo: 'saida', comando: mascarar(String(args.command ?? '')), ...doFim(linhasDe(texto)) };
  if (CONTAGEM.has(name)) return { tipo: 'contagem', texto: contagem(name, texto) };
  return { tipo: 'texto', ...doComeco(linhasDe(texto), MAX_TEXTO_DO_PASSO) };
}

/**
 * Mensagem do stream → itens da conversa: respostas do Claude, passos (ferramentas), o resultado de um passo e a falha
 * do turno. `passos` (tool_use_id → tool_use) liga o resultado ao passo, entre uma mensagem e outra; o resultado sai
 * como { tipo: 'resultado', de, resultado }, que o juntarItens põe dentro do passo.
 */
export function itensDaMensagem(msg, em, passos = new Map()) {
  if (msg?.type === 'result' && msg.is_error) return [{ tipo: 'aviso', texto: erroDoResult(msg), em }];
  if (msg?.type === 'user' && doTopo(msg)) {
    return blocosDe(msg.message).flatMap((bloco) => {
      const passo = bloco.type === 'tool_result' && passos.get(bloco.tool_use_id);
      if (!passo) return [];
      passos.delete(bloco.tool_use_id);
      return [{ tipo: 'resultado', de: bloco.tool_use_id, resultado: resultadoDoPasso(passo, bloco) }];
    });
  }
  // Assistant sintético de erro da API (`error`): o `result` com is_error que vem logo depois já vira o aviso.
  if (msg?.type !== 'assistant' || !doTopo(msg) || msg.error) return [];
  return blocosDe(msg.message).flatMap((bloco) => {
    if (bloco.type === 'text' && bloco.text?.trim()) return [{ tipo: 'claude', texto: cortar(mascarar(bloco.text)), em }];
    if (bloco.type !== 'tool_use') return [];
    if (bloco.id) passos.set(bloco.id, bloco);
    return [{ tipo: 'ferramenta', ferramenta: mascarar(describeTool(bloco.name, bloco.input)), ...(bloco.id && { id: bloco.id }), em }];
  });
}

/** `novos` no fim de `itens`; cada resultado entra no passo dele, e o que não acha o passo (fora da janela) some. */
export function juntarItens(itens, novos) {
  return novos.reduce((lista, item) => {
    if (item.tipo !== 'resultado') return [...lista, item];
    const i = lista.findLastIndex((outro) => outro.tipo === 'ferramenta' && outro.id === item.de);
    return i < 0 ? lista : lista.with(i, { ...lista[i], resultado: item.resultado });
  }, itens);
}

/** Itens por página do detalhe (spec-detalhe, decisão 10). */
const PAGINA_DA_CONVERSA = 150;

/** Páginas que o detalhe pode pedir de uma vez: a memória guarda duas (src/motor.js e src/conversa-de-fora.js, MAX_ITENS). */
const MAX_PAGINAS = 2;

/**
 * As últimas `paginas` páginas da conversa (`PAGINA_DA_CONVERSA` itens cada), antes das últimas `pular` (0: as mais
 * novas), e quantas ainda há antes delas. O "Mostrar anteriores" pede uma página a mais, e a próxima leitura volta com
 * as duas: assim o item que chega não abre buraco entre elas. Número que não é inteiro conta como 0 (ou 1 página).
 */
export function paginaDaConversa(itens, pular = 0, paginas = 1) {
  const inteiro = (valor, padrao) => (Number.isSafeInteger(Number(valor)) && Number(valor) > 0 ? Number(valor) : padrao);
  const fim = Math.max(0, itens.length - inteiro(pular, 0));
  const inicio = Math.max(0, fim - PAGINA_DA_CONVERSA * Math.min(inteiro(paginas, 1), MAX_PAGINAS));
  return { conversa: itens.slice(inicio, fim), anteriores: inicio };
}

// O CLI grava o comando abrindo o texto com <command-message> ou <command-name>; em outro lugar é só citação.
const ABRE_COMANDO = /^<command-(?:message|name)>/;
const COMANDO = /<command-name>(\/[^<\s]+)<\/command-name>/;
const ARGUMENTOS = /<command-args>([\s\S]*?)<\/command-args>/;

/** `/nome args` de um comando ou skill que o CLI expandiu; '' se o texto não traz <command-name>. */
function textoDoComando(texto) {
  if (!ABRE_COMANDO.test(texto.trimStart())) return '';
  const nome = COMANDO.exec(texto)?.[1];
  if (!nome) return '';
  const args = ARGUMENTOS.exec(texto)?.[1].trim();
  return args ? `${nome} ${args}` : nome;
}

/**
 * Texto de um pedido seu no transcript; '' se não for pedido (resultado de ferramenta, lembrete). Um comando
 * (`/nome args`) o CLI grava como <command-name> e <command-args>: volta a ser o que você digitou.
 */
function textoDoPedido(mensagem) {
  const conteudo = mensagem?.content;
  const texto = typeof conteudo === 'string'
    ? conteudo
    : blocosDe(mensagem).filter((bloco) => bloco.type === 'text').map((bloco) => bloco.text).join('\n');
  // Lembretes do sistema chegam como texto que começa com "<"; o corpo da skill vem numa linha isMeta.
  if (texto.trimStart().startsWith('<')) return textoDoComando(texto);
  return texto.trim();
}

/**
 * Conversa guardada no transcript (getSessionMessages) → os mesmos itens, sem hora. A leitura aos poucos (a Sessão de
 * fora, src/conversa-de-fora.js) continua dos `jaLidos` com os `passos` que esperam resultado.
 */
export function itensDoHistorico(mensagens, passos = new Map(), jaLidos = []) {
  // isMeta: o corpo da skill que o CLI injeta depois do comando. O getSessionMessages e o remoto já tiram; fica por garantia.
  return (mensagens ?? []).filter((msg) => doTopo(msg) && msg.isMeta !== true).reduce((itens, msg) => {
    // A hora da linha do transcript (`timestamp`); o getSessionMessages do SDK não a traz.
    const em = Number.isFinite(Date.parse(msg.timestamp)) ? Date.parse(msg.timestamp) : null;
    if (msg.type === 'assistant') return juntarItens(itens, itensDaMensagem(msg, em, passos));
    if (msg.type !== 'user') return itens;
    const resultados = itensDaMensagem(msg, em, passos);
    if (resultados.length) return juntarItens(itens, resultados);
    const texto = textoDoPedido(msg.message);
    // A instrução do modo, na frente do pedido ou na troca, vira um item próprio (src/modos.js).
    return texto ? [...itens, ...itensDoPedido(cortar(texto), em).itens] : itens;
  }, jaLidos);
}
