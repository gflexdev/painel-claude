import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';

/**
 * Arquivos pesados da interface (fontes, loops, artes das Situações), em public/pesados/.
 * Cada um é servido com o nome versionado pelo conteúdo (`/pesados/loops/rodando-loop.<hash>.mp4`), então o service
 * worker pode guardá-lo para sempre pelo nome: mudar o arquivo muda o nome, e o nome velho deixa de existir.
 */
export const PREFIXO = '/pesados/';
const TAMANHO_HASH = 10;
/** Só estes tipos são pesados; o resto da pasta (as licenças OFL das fontes) fica no repositório e não é servido. */
const TIPOS = Object.freeze({
  '.woff2': 'font/woff2',
  '.mp4': 'video/mp4',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
});

function listar(dir, base = '') {
  return readdirSync(join(dir, base), { withFileTypes: true })
    .filter((item) => !item.name.startsWith('.'))
    .flatMap((item) => {
      const nome = base ? `${base}/${item.name}` : item.name;
      if (item.isDirectory()) return listar(dir, nome);
      return TIPOS[extname(item.name)] ? [nome] : [];
    });
}

const versionado = (nome, hash) => {
  const ext = extname(nome);
  return `${PREFIXO}${nome.slice(0, nome.length - ext.length)}.${hash}${ext}`;
};

/** Lê a pasta dos pesados uma vez (na subida do painel) e devolve o mapa nome lógico → nome versionado. */
export function lerPesados(dir) {
  const itens = listar(dir).sort().map((nome) => {
    const hash = createHash('sha1').update(readFileSync(join(dir, nome))).digest('hex').slice(0, TAMANHO_HASH);
    return Object.freeze({ nome, hash, url: versionado(nome, hash), arquivo: join(dir, nome) });
  });
  const porNome = new Map(itens.map((item) => [item.nome, item]));
  const porUrl = new Map(itens.map((item) => [item.url, item]));
  return Object.freeze({
    itens,
    /** `fontes/unbounded.woff2` → `/pesados/fontes/unbounded.<hash>.woff2` (ou null, se não existe). */
    urlDe: (nome) => porNome.get(nome)?.url ?? null,
    /** O item de um caminho versionado pedido ao painel (ou null: nome velho ou desconhecido). */
    doCaminho: (pathname) => porUrl.get(pathname) ?? null,
  });
}

/** Marcador do sw.js trocado pela lista dos nomes versionados (é JS válido mesmo sem a troca). */
export const MARCADOR_LISTA = '/*__PESADOS__*/[]';
const NOME_LOGICO = /\/pesados\/([\w./-]+?\.[a-z0-9]+)(?=['")\s?#]|$)/g;

/**
 * Troca, num texto servido (HTML, CSS, JS), cada `/pesados/<nome lógico>` conhecido pelo nome versionado e o marcador
 * do sw.js pela lista. Nome desconhecido fica como está (e dá 404, para o erro aparecer logo).
 */
export function reescreverPesados(texto, pesados) {
  return texto
    .replaceAll(MARCADOR_LISTA, JSON.stringify(pesados.itens.map((item) => item.url)))
    .replace(NOME_LOGICO, (inteiro, nome) => pesados.urlDe(nome) ?? inteiro);
}


/** O nome muda com o conteúdo, então o arquivo de um nome nunca muda. */
const CACHE_LONGO = 'private, max-age=31536000, immutable';

/**
 * Lê o cabeçalho Range (um intervalo só, em bytes). Devolve { inicio, fim }, null (sem Range ou de um jeito que não
 * atendemos: serve inteiro) ou 'fora' (intervalo além do arquivo: 416).
 */
export function intervaloPedido(range, tamanho) {
  const partes = /^bytes=(\d*)-(\d*)$/.exec(String(range ?? '').trim());
  if (!partes || (!partes[1] && !partes[2])) return null;
  if (!partes[1]) {
    const sufixo = Number(partes[2]);
    return sufixo === 0 ? 'fora' : { inicio: Math.max(0, tamanho - sufixo), fim: tamanho - 1 };
  }
  const inicio = Number(partes[1]);
  const fim = partes[2] ? Math.min(Number(partes[2]), tamanho - 1) : tamanho - 1;
  return inicio >= tamanho || inicio > fim ? 'fora' : { inicio, fim };
}

/** GET /pesados/<nome versionado>: o arquivo, com cache longo e intervalos (o <video> do Safari só toca com 206). */
export function createPesadosRoutes({ pesados }) {
  async function handle(req, res, url) {
    if (!url.pathname.startsWith(PREFIXO)) return false;
    const item = req.method === 'GET' ? pesados.doCaminho(url.pathname) : null;
    if (!item) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end('não encontrado');
      return true;
    }
    const conteudo = await readFile(item.arquivo);
    const cabecalhos = {
      'Content-Type': TIPOS[extname(item.arquivo)] ?? 'application/octet-stream',
      'Cache-Control': CACHE_LONGO,
      'Accept-Ranges': 'bytes',
    };
    const intervalo = intervaloPedido(req.headers.range, conteudo.length);
    if (intervalo === 'fora') {
      res.writeHead(416, { ...cabecalhos, 'Content-Range': `bytes */${conteudo.length}` });
      res.end();
      return true;
    }
    if (intervalo) {
      res.writeHead(206, { ...cabecalhos, 'Content-Range': `bytes ${intervalo.inicio}-${intervalo.fim}/${conteudo.length}` });
      res.end(conteudo.subarray(intervalo.inicio, intervalo.fim + 1));
      return true;
    }
    res.writeHead(200, cabecalhos);
    res.end(conteudo);
    return true;
  }
  return { handle };
}
