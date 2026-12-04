import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { reescreverPesados } from './pesados.js';

export const VERSION_PLACEHOLDER = '__ASSET_VERSION__';

/**
 * Impressão digital da interface (arquivos de public/ e os pesados). Vai no HTML e em cada snapshot:
 * se a página aberta no celular for de outra versão, ela se recarrega sozinha.
 * Os pesados (src/pesados.js) entram pelo hash do conteúdo, que é o mesmo do nome versionado.
 */
export function assetVersion(dir, pesados = { itens: [] }) {
  const hash = createHash('sha1');
  readdirSync(dir, { withFileTypes: true })
    .filter((item) => item.isFile())
    .map((item) => item.name)
    .sort()
    .forEach((name) => {
      hash.update(name);
      hash.update(readFileSync(join(dir, name)));
    });
  pesados.itens.forEach((item) => hash.update(item.url));
  return hash.digest('hex').slice(0, 12);
}

/** Textos que o painel ajusta antes de servir: os nomes dos pesados viram os versionados. */
const TEXTOS = new Set(['.html', '.css', '.js', '.webmanifest']);
/** Só no HTML e no sw.js a versão é trocada (o sw.js muda de bytes a cada versão e o navegador instala o novo). */
const LEVA_VERSAO = (nome) => nome.endsWith('.html') || nome === 'sw.js';

/** O que o navegador recebe de um arquivo de public/: o texto ajustado, ou os bytes como estão. */
export function textoServido(nome, conteudo, { versao, pesados }) {
  if (!TEXTOS.has(extname(nome))) return conteudo;
  const texto = reescreverPesados(conteudo.toString('utf8'), pesados);
  return LEVA_VERSAO(nome) ? texto.replaceAll(VERSION_PLACEHOLDER, versao) : texto;
}
