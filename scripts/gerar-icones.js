// Gera os ícones do app (PWA, Apple, favicon e o app do Mac) a partir do CB de poeira (public/marca.js), sem
// dependências. Uso: node scripts/gerar-icones.js (no Mac também grava widget-mac/App/AppIcon.icns, com o iconutil).
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';
import { CB_ALTURA, CB_LARGURA, cbSvg, quadradosDoCb } from '../public/marca.js';

const PUBLIC_DIR = fileURLToPath(new URL('../public/', import.meta.url));

/**
 * Quantas células da grade do CB cabem no lado do ícone. No maskable o Android recorta o ícone em círculo e só
 * garante os 80% do centro, então o CB fica menor; no favicon não há recorte e ele ocupa mais da aba.
 */
const ENQUADRAMENTOS = Object.freeze({ maskable: 18, favicon: 12, mac: 16 });
const RAIO_DO_CANTO = 0.18;
/** Fundo índigo do canvas: gradiente radial do centro para a borda. */
const FUNDO = Object.freeze([
  [0, [0x1e, 0x22, 0x50]],
  [0.6, [0x0e, 0x10, 0x24]],
  [1, [0x08, 0x09, 0x17]],
]);
const FUNDO_DO_FAVICON = '#0E1024';
/** Amostras por lado de cada pixel: suaviza as bordas dos quadradinhos. */
const AMOSTRAS = 3;

const porCelula = new Map(quadradosDoCb().map((q) => [`${Math.floor(q.x)},${Math.floor(q.y)}`, q]));
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const mix = (from, to, t) => from.map((c, i) => c + (to[i] - c) * t);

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

function corDoFundo(x, y, size) {
  const d = Math.min(1, Math.hypot(x / size - 0.5, y / size - 0.45) / 0.72);
  const i = FUNDO.findIndex(([parada]) => parada >= d);
  if (i <= 0) return FUNDO[0][1];
  const [[p0, c0], [p1, c1]] = [FUNDO[i - 1], FUNDO[i]];
  return mix(c0, c1, (d - p0) / (p1 - p0));
}

/** Cor do pixel (x, y): o CB nítido sobre o fundo índigo. */
export function pixelColor(x, y, size, enquadramento = 'maskable') {
  const marca = marcaNoPonto(x, y, size, enquadramento);
  return marca ? rgb(marca) : corDoFundo(x, y, size);
}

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

/** Cor do pixel (x, y) do ícone do Mac, em RGBA: o CB sobre o índigo dentro do corpo, transparente fora. */
export function pixelMac(x, y, size) {
  if (!dentroDoCorpoMac(x, y, size)) return [0, 0, 0, 0];
  const lado = (1 - 2 * MAC.margem) * size;
  const [cx, cy] = [x - MAC.margem * size, y - MAC.margem * size];
  return [...pixelColor(cx, cy, lado, 'mac'), 255];
}

/** Média das amostras dentro do pixel (px, py); com alfa, a cor pesa pela cobertura. */
function pixelSuave(px, py, cor) {
  const soma = [0, 0, 0, 0];
  for (let sy = 0; sy < AMOSTRAS; sy += 1) {
    for (let sx = 0; sx < AMOSTRAS; sx += 1) {
      const [r, g, b, a = 255] = cor(px + (sx + 0.5) / AMOSTRAS, py + (sy + 0.5) / AMOSTRAS);
      [r * a, g * a, b * a, a].forEach((c, i) => { soma[i] += c; });
    }
  }
  const alfa = soma[3];
  if (alfa === 0) return [0, 0, 0, 0];
  return [...soma.slice(0, 3).map((c) => Math.round(c / alfa)), Math.round(alfa / (AMOSTRAS * AMOSTRAS))];
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

export function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

/** PNG 8 bits, sem filtro por linha: RGB (3 canais) ou RGBA (4). */
function codificarPng(size, canais, cor) {
  const rowLength = size * canais + 1;
  const raw = Buffer.alloc(rowLength * size);
  for (let y = 0; y < size; y += 1) {
    raw[y * rowLength] = 0;
    for (let x = 0; x < size; x += 1) {
      raw.set(pixelSuave(x, y, cor).slice(0, canais), y * rowLength + 1 + x * canais);
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, canais === 4 ? 6 : 2, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** PNG RGB do ícone do app (PWA, Apple, favicon). */
export const renderPng = (size, enquadramento = 'maskable') => codificarPng(size, 3, (x, y) => pixelColor(x, y, size, enquadramento));

/** PNG RGBA do ícone do app do Mac. */
export const renderPngMac = (size) => codificarPng(size, 4, (x, y) => pixelMac(x, y, size));

/** Os tamanhos de um .iconset do macOS (cada um em 1x e 2x). */
const ICONSET = Object.freeze([16, 32, 128, 256, 512]);
const ICNS_DO_MAC = fileURLToPath(new URL('../widget-mac/App/AppIcon.icns', import.meta.url));

/** Grava o AppIcon.icns do app do Mac (o iconutil só existe no macOS). */
function gerarIcnsDoMac() {
  const pasta = join(mkdtempSync(join(tmpdir(), 'cb-icone-')), 'AppIcon.iconset');
  try {
    mkdirSync(pasta);
    ICONSET.forEach((lado) => {
      writeFileSync(join(pasta, `icon_${lado}x${lado}.png`), renderPngMac(lado));
      writeFileSync(join(pasta, `icon_${lado}x${lado}@2x.png`), renderPngMac(lado * 2));
    });
    execFileSync('iconutil', ['-c', 'icns', '-o', ICNS_DO_MAC, pasta]);
  } finally {
    rmSync(join(pasta, '..'), { recursive: true, force: true });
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

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  OUTPUTS.forEach(([name, size, enquadramento]) => writeFileSync(join(PUBLIC_DIR, name), renderPng(size, enquadramento)));
  writeFileSync(join(PUBLIC_DIR, 'icon.svg'), renderSvg());
  process.stdout.write(`ícones gerados em ${PUBLIC_DIR}: ${OUTPUTS.map(([n]) => n).join(', ')}, icon.svg\n`);
  if (process.platform === 'darwin') {
    gerarIcnsDoMac();
    process.stdout.write(`ícone do app do Mac: ${ICNS_DO_MAC}\n`);
  }
}
