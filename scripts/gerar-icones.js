// Gera os ícones do app (PWA, Apple e favicon) a partir do CB de poeira (public/marca.js), sem dependências.
// Uso: node scripts/gerar-icones.js
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';
import { CB_ALTURA, CB_LARGURA, cbSvg, quadradosDoCb } from '../public/marca.js';

const PUBLIC_DIR = fileURLToPath(new URL('../public/', import.meta.url));

/**
 * Quantas células da grade do CB cabem no lado do ícone. No maskable o Android recorta o ícone em círculo e só
 * garante os 80% do centro, então o CB fica menor; no favicon não há recorte e ele ocupa mais da aba.
 */
const ENQUADRAMENTOS = Object.freeze({ maskable: 18, favicon: 12 });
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

/** Média das amostras dentro do pixel (px, py). */
function pixelSuave(px, py, size, enquadramento) {
  const soma = [0, 0, 0];
  for (let sy = 0; sy < AMOSTRAS; sy += 1) {
    for (let sx = 0; sx < AMOSTRAS; sx += 1) {
      const cor = pixelColor(px + (sx + 0.5) / AMOSTRAS, py + (sy + 0.5) / AMOSTRAS, size, enquadramento);
      cor.forEach((c, i) => { soma[i] += c; });
    }
  }
  return soma.map((c) => Math.round(c / (AMOSTRAS * AMOSTRAS)));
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

/** PNG RGB 8 bits, sem filtro por linha. */
export function renderPng(size, enquadramento = 'maskable') {
  const rowLength = size * 3 + 1;
  const raw = Buffer.alloc(rowLength * size);
  for (let y = 0; y < size; y += 1) {
    raw[y * rowLength] = 0;
    for (let x = 0; x < size; x += 1) {
      const [r, g, b] = pixelSuave(x, y, size, enquadramento);
      const at = y * rowLength + 1 + x * 3;
      raw[at] = r;
      raw[at + 1] = g;
      raw[at + 2] = b;
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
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
}
