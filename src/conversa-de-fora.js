// A conversa da Sessão de fora (terminal, app do Claude, outra máquina), spec-detalhe decisão 3: lida do fim do
// transcript, no mesmo formato da Sessão do motor (itensDoHistorico, com os resultados dos Passos cortados e
// mascarados). No Mac, cada leitura lê só o que o arquivo ganhou desde a anterior; de outra máquina, o fim do
// transcript chega inteiro por /remote/transcript.
import { open } from 'node:fs/promises';
import { itensDoHistorico } from './motor-eventos.js';
import { ehCompactacao, mensagensDasEntradas } from './remoto.js';
import { TAIL_BYTES, isAllowedTranscript, parseLines } from './transcript.js';

/** Itens guardados por Sessão: duas páginas do detalhe (src/motor-eventos.js#paginaDaConversa). */
const MAX_ITENS = 300;
/** Transcripts lembrados; o mais antigo sai, e a próxima leitura dele recomeça do fim. */
const MAX_ARQUIVOS = 50;
const NOVA_LINHA = 0x0a;

/** As linhas novas entram na conversa; a compactação recomeça a conversa, e o começo fica de fora. */
function juntar(estado, entradas) {
  const compactou = entradas.some(ehCompactacao);
  const passos = compactou ? new Map() : estado.passos;
  const itens = itensDoHistorico(mensagensDasEntradas(entradas), passos, compactou ? [] : estado.itens);
  return { ...estado, passos, itens: itens.slice(-MAX_ITENS), cortada: estado.cortada || compactou || itens.length > MAX_ITENS };
}

/** Uma linha que não é JSON antes da última: o `tail` cortou o começo. A última pode estar sendo escrita. */
function partida(texto) {
  const linhas = String(texto).split('\n').filter((linha) => linha.trim()).slice(0, -1);
  return linhas.some((linha) => {
    try {
      JSON.parse(linha);
      return false;
    } catch {
      return true;
    }
  });
}

/**
 * O fim do transcript de outra máquina → { itens, cortada }. As linhas de título vêm na frente do fim
 * (hooks/remoto/transcript.sh); a linha partida do `tail`, logo depois delas, diz que o começo ficou de fora.
 * `entradas`: as linhas já lidas, para quem já as tem (o resumo, src/remote.js).
 */
export function conversaDoTexto(texto, entradas = parseLines(String(texto))) {
  const { itens, cortada: depois } = juntar({ itens: [], passos: new Map(), cortada: partida(texto) }, entradas);
  return { itens, cortada: depois };
}

/** caminho → { bytes, itens, passos, cortada }: até onde leu e o que já virou conversa. */
const lidos = new Map();
const filas = new Map();

/** Guarda o estado como o mais novo; passou de MAX_ARQUIVOS, o mais antigo sai. */
function lembrar(caminho, estado) {
  lidos.delete(caminho);
  lidos.set(caminho, estado);
  if (lidos.size > MAX_ARQUIVOS) lidos.delete(lidos.keys().next().value);
  return estado;
}

async function ler(caminho, limite) {
  const arquivo = await open(caminho, 'r');
  try {
    const { size } = await arquivo.stat();
    // shortcut: o transcript só cresce; reescrito menor, lê de novo, mas do mesmo tamanho ou maior não; vale conferir o
    // começo se o Claude Code passar a reescrever o arquivo. Cresceu mais que o limite (o Detalhe ficou fechado muito
    // tempo): recomeça do fim, como na primeira leitura.
    const guardado = lidos.get(caminho);
    const antes = guardado && guardado.bytes <= size && size - guardado.bytes <= limite ? guardado : null;
    if (antes?.bytes === size) return lembrar(caminho, antes);
    const inicio = antes ? antes.bytes : Math.max(0, size - limite);
    const buffer = Buffer.alloc(size - inicio);
    await arquivo.read(buffer, 0, buffer.length, inicio);
    // Do meio do arquivo, a primeira linha vem partida: começa na seguinte. A última, ainda sendo escrita, espera.
    const de = antes || inicio === 0 ? 0 : buffer.indexOf(NOVA_LINHA) + 1 || buffer.length;
    const ate = Math.max(de, buffer.lastIndexOf(NOVA_LINHA) + 1);
    const base = antes ?? { itens: [], passos: new Map(), cortada: inicio > 0 };
    return lembrar(caminho, { ...juntar(base, parseLines(buffer.subarray(de, ate).toString('utf8'))), bytes: inicio + ate });
  } finally {
    await arquivo.close();
  }
}

/**
 * A conversa do transcript do Mac → { itens, cortada }, ou null fora de ~/.claude/projects. Uma leitura por arquivo
 * de cada vez, para duas não juntarem o mesmo trecho em dobro. Lança se o arquivo não abre.
 * @param {{ raiz?: string, limite?: number }} [opcoes] `raiz` e `limite` só para os testes
 */
export function conversaDoTranscript(caminho, { raiz, limite = TAIL_BYTES } = {}) {
  if (!isAllowedTranscript(caminho, raiz)) return Promise.resolve(null);
  const vez = (filas.get(caminho) ?? Promise.resolve()).catch(() => {}).then(() => ler(caminho, limite));
  filas.set(caminho, vez);
  vez.catch(() => {}).finally(() => { if (filas.get(caminho) === vez) filas.delete(caminho); });
  return vez.then(({ itens, cortada }) => ({ itens, cortada }));
}
