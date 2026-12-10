// Transbordo da Mesa (spec do PR 8, 4.1.3): abre o #/mesa de um painel de teste a 375, 768, 1280 e 1600 px e lista o
// que passa da largura: texto cortado sem reticências, elemento que sai da caixa, da linha, do cartão ou da gaveta que o
// contém, e o que sai da tela (fora do mapa que rola de lado). Confere o mapa e a gaveta da primeira caixa.
// Sai com 1 se achar algum. Precisa do Google Chrome e do pacote playwright-core. Com um painel de teste no ar:
//   D=$(mktemp -d); mkdir -p $D/home $D/dados
//   HOME=$D/home PAINEL_DIR=$D/dados PAINEL_PORT=7790 PAINEL_CARGA=0 PAINEL_DESCOBRIR=0 PAINEL_MESA=0 node src/server.js &
//   (cadastre projetos e ligue "Na Mesa", ou rode com o plugin falso em PAINEL_JP_DIR)
//   PAINEL_DIR=$D/dados PAINEL_PORT=7790 node scripts/mesa-transbordo.mjs
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const LARGURAS = [375, 768, 1280, 1600];
const ALTURA = { 375: 812 };
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const FOLGA = 1;

/**
 * Os transbordos de uma página, a partir das medidas que `medir` tira no navegador.
 * @param {{ nome, scrollWidth, clientWidth, rolagem, reticencias, enfeite, left, right, dentro: {nome, left, right} | null, rolado }[]} medidas
 * @param {number} largura a da tela
 * @returns {string[]}
 */
export function transbordos(medidas, largura) {
  const achados = [];
  for (const m of medidas) {
    const passa = m.scrollWidth - m.clientWidth;
    if (passa > FOLGA && !m.rolagem && !m.reticencias && !m.enfeite) achados.push(`${m.nome}: o conteúdo passa ${passa} px da largura dele`);
    if (m.dentro) {
      const sai = Math.max(m.right - m.dentro.right, m.dentro.left - m.left);
      if (sai > FOLGA) achados.push(`${m.nome}: sai ${Math.round(sai)} px de ${m.dentro.nome}`);
    }
    if (!m.rolado && (m.right - largura > FOLGA || m.left < -FOLGA)) {
      achados.push(`${m.nome}: passa ${Math.round(Math.max(m.right - largura, -m.left))} px da tela (${largura} px)`);
    }
  }
  return achados;
}

/** Roda no navegador: mede cada elemento visível da Mesa. Fica sem nada de fora (o Playwright manda só o texto dela). */
function medir() {
  const CONTEM = '.mesa-caixa, .mesa-linha, .mesa-cartao, .mesa-gaveta, .mesa-estado-aviso, .mesa-raia, .mesa-estado, .mesa-cabeca';
  const nome = (no) => `${no.tagName.toLowerCase()}${no.classList.length ? `.${[...no.classList].join('.')}` : ''}`;
  return [...document.querySelectorAll('#mesa *')].flatMap((no) => {
    const r = no.getBoundingClientRect();
    if (!r.width || !no.checkVisibility()) return [];
    const estilo = getComputedStyle(no);
    // Quem é posto à parte (a ficha da seta anda; a lista da busca flutua) não conta para a caixa de fora.
    const solto = estilo.position === 'absolute' || estilo.position === 'fixed';
    const pai = solto ? null : no.parentElement?.closest(CONTEM);
    const c = pai?.getBoundingClientRect();
    return [{
      nome: nome(no),
      scrollWidth: no.scrollWidth,
      clientWidth: no.clientWidth,
      rolagem: ['auto', 'scroll'].includes(estilo.overflowX),
      reticencias: estilo.textOverflow === 'ellipsis',
      // O anel do Clawd (clawd-estrelas.css) fica 5 px fora dele de propósito.
      enfeite: no.matches('.astro'),
      left: r.left,
      right: r.right,
      dentro: c ? { nome: nome(pai), left: c.left, right: c.right } : null,
      rolado: Boolean(no.closest('.mesa-rolo')),
    }];
  }).filter((m) => m.clientWidth || m.scrollWidth);
}

async function principal() {
  const { chromium } = await import('playwright-core');
  const dados = process.env.PAINEL_DIR;
  if (!dados) throw new Error('Defina PAINEL_DIR com a pasta de dados do painel de teste (veja o comentário no topo).');
  const token = JSON.parse(readFileSync(join(dados, 'config.json'), 'utf8')).token;
  const base = `http://127.0.0.1:${process.env.PAINEL_PORT ?? 7790}`;
  const browser = await chromium.launch({ executablePath: CHROME });
  let total = 0;
  try {
    for (const largura of LARGURAS) {
      const page = await browser.newPage({ viewport: { width: largura, height: ALTURA[largura] ?? 900 } });
      await page.goto(`${base}/?t=${token}#/mesa`);
      await page.waitForSelector('#mesa:not([hidden]) :is(.mesa-raia, .mesa-estado, .mesa-cartao, .mesa-sem)', { timeout: 15_000 });
      const telas = [['mapa', await page.evaluate(medir)]];
      const caixa = await page.$(':is(.mesa-caixa-n, a.mesa-cartao-caixa)');
      if (caixa) {
        await caixa.click();
        await page.waitForSelector('.mesa-gaveta:not([hidden])', { timeout: 5000 });
        telas.push(['gaveta', await page.evaluate(medir)]);
      }
      for (const [tela, medidas] of telas) {
        const achados = transbordos(medidas, largura);
        total += achados.length;
        console.log(`${largura} px, ${tela}: ${achados.length ? `${achados.length} transbordo(s)` : 'nada transborda'}`);
        achados.forEach((a) => console.log(`  ${a}`));
      }
      await page.close();
    }
  } finally {
    await browser.close();
  }
  process.exitCode = total ? 1 : 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await principal();
