// Gera os ícones do app (PWA, Apple e favicon) a partir do CB de poeira (public/marca.js), os dos Avisos (o Clawd
// de cada Situação e o CB em branco da barra do Android), o do app do Mac e o do relógio, sem dependências.
// Uso: node scripts/gerar-icones.js (no Mac também grava widget-mac/App/AppIcon.icns, com o iconutil)
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CB_ALTURA, CB_LARGURA, cbSvg, quadradosDoCb } from '../public/marca.js';
import { ARQUIVOS, BADGE_DO_AVISO, SITUACOES } from '../public/aparencia.js';
import { renderIconeDoAviso } from './icones-aviso.js';
import { corDoFundo, pngDe, rgb } from './raster.js';

export { crc32 } from './raster.js';

const PUBLIC_DIR = fileURLToPath(new URL('../public/', import.meta.url));

/**
 * Quantas células da grade do CB cabem no lado do ícone. No maskable o Android recorta o ícone em círculo e só
 * garante os 80% do centro, então o CB fica menor; no favicon e no badge não há recorte e ele ocupa mais.
 */
const ENQUADRAMENTOS = Object.freeze({ maskable: 18, favicon: 12, badge: 12, mac: 16, relogio: 14 });
const RAIO_DO_CANTO = 0.18;
const FUNDO_DO_FAVICON = '#0E1024';
const BRANCO = Object.freeze([255, 255, 255]);

const porCelula = new Map(quadradosDoCb().map((q) => [`${Math.floor(q.x)},${Math.floor(q.y)}`, q]));

/** O ponto (gx, gy), em células, cai dentro do quadradinho de cantos arredondados? */
function dentro(q, gx, gy) {
  const r = q.lado * RAIO_DO_CANTO;
  const dx = Math.max(q.x + r - gx, 0, gx - (q.x + q.lado - r));
  const dy = Math.max(q.y + r - gy, 0, gy - (q.y + q.lado - r));
  const naCaixa = gx >= q.x && gx <= q.x + q.lado && gy >= q.y && gy <= q.y + q.lado;
  return naCaixa && dx * dx + dy * dy <= r * r;
}

/** Cor do CB no ponto (x, y) de um ícone de lado `size`, ou null quando o ponto é fundo. */
export function marcaNoPonto(x, y, size, enquadramento = 'maskable') {
  const vista = ENQUADRAMENTOS[enquadramento];
  const celula = size / vista;
  const gx = x / celula - (vista - CB_LARGURA) / 2;
  const gy = y / celula - (vista - CB_ALTURA) / 2;
  const q = porCelula.get(`${Math.floor(gx)},${Math.floor(gy)}`);
  return q && dentro(q, gx, gy) ? q.cor : null;
}

/** Cor do pixel (x, y): o CB nítido sobre o fundo índigo. */
export function pixelColor(x, y, size, enquadramento = 'maskable') {
  const marca = marcaNoPonto(x, y, size, enquadramento);
  return marca ? rgb(marca) : corDoFundo(x, y, size);
}

/** PNG RGB do ícone do app. */
export const renderPng = (size, enquadramento = 'maskable') => pngDe(size, (x, y) => pixelColor(x, y, size, enquadramento));

/**
 * O badge do Aviso: o CB em branco sobre fundo transparente. O Android pinta a barra só com o alfa do badge, então
 * ele tem uma cor só; o fundo transparente também é branco, para a borda suavizada não escurecer.
 */
export function pixelDoBadge(x, y, size) {
  return [...BRANCO, marcaNoPonto(x, y, size, 'badge') ? 255 : 0];
}

/** PNG RGBA do badge. */
export const renderBadge = (size) => pngDe(size, (x, y) => pixelDoBadge(x, y, size), { alfa: true });

/**
 * Grade de ícones do macOS (a do modelo da Apple, em 1024 px): o corpo é um quadrado arredondado de 824 px no
 * centro, com 100 px de margem transparente em volta para a sombra do sistema.
 */
const MAC = Object.freeze({ margem: 100 / 1024, raio: 185 / 1024 });

function dentroDoCorpoMac(x, y, size) {
  const [ini, fim, r] = [MAC.margem * size, (1 - MAC.margem) * size, MAC.raio * size];
  if (x < ini || x > fim || y < ini || y > fim) return false;
  const dx = Math.max(ini + r - x, 0, x - (fim - r));
  const dy = Math.max(ini + r - y, 0, y - (fim - r));
  return dx * dx + dy * dy <= r * r;
}

/**
 * Cor do pixel (x, y) do ícone do Mac, em RGBA: o CB sobre o índigo dentro do corpo; fora, o mesmo índigo
 * transparente, para a borda suavizada não escurecer.
 */
export function pixelMac(x, y, size) {
  const lado = (1 - 2 * MAC.margem) * size;
  const [cx, cy] = [x - MAC.margem * size, y - MAC.margem * size];
  if (!dentroDoCorpoMac(x, y, size)) return [...corDoFundo(cx, cy, lado), 0];
  return [...pixelColor(cx, cy, lado, 'mac'), 255];
}

/** PNG RGBA do ícone do app do Mac. */
export const renderPngMac = (size) => pngDe(size, (x, y) => pixelMac(x, y, size), { alfa: true });

/**
 * O ícone do app no relógio (Forerunner 165 e 165 Music): 54 px, o launcherIcon do compiler.json dos dois no SDK.
 * O menu do relógio é preto (AMOLED), então o fundo é transparente; 14 células no lado põem as pontas do CB dentro
 * do círculo inscrito, caso o menu recorte o ícone em círculo.
 */
export const LADO_DO_ICONE_DO_RELOGIO = 54;
export const ICONE_DO_RELOGIO = 'relogio/resources/drawables/launcher_icon.png';

/** Cor do pixel (x, y) do ícone do relógio, em RGBA: o CB, e transparente em volta. */
export function pixelRelogio(x, y, size) {
  const marca = marcaNoPonto(x, y, size, 'relogio');
  return marca ? [...rgb(marca), 255] : [0, 0, 0, 0];
}

/** PNG RGBA do ícone do relógio. */
export const renderPngRelogio = (size = LADO_DO_ICONE_DO_RELOGIO) =>
  pngDe(size, (x, y) => pixelRelogio(x, y, size), { alfa: true });

/** Os tamanhos de um .iconset do macOS (cada um em 1x e 2x). */
const ICONSET = Object.freeze([16, 32, 128, 256, 512]);
const ICNS_DO_MAC = fileURLToPath(new URL('../widget-mac/App/AppIcon.icns', import.meta.url));

/** Grava o AppIcon.icns do app do Mac (o iconutil só existe no macOS). */
function gerarIcnsDoMac() {
  const temporaria = mkdtempSync(join(tmpdir(), 'cb-icone-'));
  const pasta = join(temporaria, 'AppIcon.iconset');
  try {
    mkdirSync(pasta);
    ICONSET.forEach((lado) => {
      writeFileSync(join(pasta, `icon_${lado}x${lado}.png`), renderPngMac(lado));
      writeFileSync(join(pasta, `icon_${lado}x${lado}@2x.png`), renderPngMac(lado * 2));
    });
    execFileSync('iconutil', ['-c', 'icns', '-o', ICNS_DO_MAC, pasta]);
  } finally {
    rmSync(temporaria, { recursive: true, force: true });
  }
}

/** Favicon vetorial: o CB parado sobre o fundo índigo (fica nítido em qualquer tamanho). */
export const renderSvg = () => `${cbSvg({ fundo: FUNDO_DO_FAVICON })}\n`;

const OUTPUTS = Object.freeze([
  ['icon-512.png', 512, 'maskable'],
  ['icon-192.png', 192, 'maskable'],
  ['apple-touch-icon.png', 180, 'maskable'],
  ['favicon-32.png', 32, 'favicon'],
]);
/**
 * Os ícones dos Avisos ficam com os pesados (nome versionado e cache do service worker), nos caminhos da tabela de
 * aparencia.js. 96 px de badge: o Android o desenha com 24 dp na barra (72 px numa tela xxhdpi).
 */
const LADO_DO_ICONE_DO_AVISO = 192;
const LADO_DO_BADGE = 96;

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  OUTPUTS.forEach(([name, size, enquadramento]) => writeFileSync(join(PUBLIC_DIR, name), renderPng(size, enquadramento)));
  writeFileSync(join(PUBLIC_DIR, 'icon.svg'), renderSvg());
  const avisos = [
    ...Object.keys(SITUACOES).map((situacao) => [ARQUIVOS[situacao].iconeAviso, renderIconeDoAviso(situacao, LADO_DO_ICONE_DO_AVISO)]),
    [BADGE_DO_AVISO, renderBadge(LADO_DO_BADGE)],
  ];
  avisos.forEach(([caminho, png]) => {
    mkdirSync(dirname(join(PUBLIC_DIR, caminho)), { recursive: true });
    writeFileSync(join(PUBLIC_DIR, caminho), png);
  });
  const nomes = [...OUTPUTS.map(([n]) => n), 'icon.svg', ...avisos.map(([caminho]) => caminho)];
  process.stdout.write(`ícones gerados em ${PUBLIC_DIR}: ${nomes.join(', ')}\n`);
  writeFileSync(fileURLToPath(new URL(`../${ICONE_DO_RELOGIO}`, import.meta.url)), renderPngRelogio());
  process.stdout.write(`ícone do relógio: ${ICONE_DO_RELOGIO}\n`);
  if (process.platform === 'darwin') {
    gerarIcnsDoMac();
    process.stdout.write(`ícone do app do Mac: ${ICNS_DO_MAC}\n`);
  }
}
