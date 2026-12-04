// O comum dos ícones gerados em código (app e Avisos): cores, o fundo índigo do canvas, a suavização das bordas e o
// PNG, sem dependências.
import { deflateSync } from 'node:zlib';

/** Amostras por lado de cada pixel: suaviza as bordas dos quadradinhos. */
const AMOSTRAS = 3;

/** Fundo índigo do canvas: gradiente radial do centro para a borda. */
const FUNDO = Object.freeze([
  [0, [0x1e, 0x22, 0x50]],
  [0.6, [0x0e, 0x10, 0x24]],
  [1, [0x08, 0x09, 0x17]],
]);

export const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
export const mix = (from, to, t) => from.map((c, i) => c + (to[i] - c) * t);

/** O fundo índigo no ponto (x, y) de um ícone de lado `size`. */
export function corDoFundo(x, y, size) {
  const d = Math.min(1, Math.hypot(x / size - 0.5, y / size - 0.45) / 0.72);
  const i = FUNDO.findIndex(([parada]) => parada >= d);
  if (i <= 0) return FUNDO[0][1];
  const [[p0, c0], [p1, c1]] = [FUNDO[i - 1], FUNDO[i]];
  return mix(c0, c1, (d - p0) / (p1 - p0));
}

/** Média das amostras dentro do pixel (px, py) de uma função de cor (RGB ou RGBA). */
function pixelSuave(px, py, cor) {
  let soma = null;
  for (let sy = 0; sy < AMOSTRAS; sy += 1) {
    for (let sx = 0; sx < AMOSTRAS; sx += 1) {
      const amostra = cor(px + (sx + 0.5) / AMOSTRAS, py + (sy + 0.5) / AMOSTRAS);
      soma = soma ? soma.map((c, i) => c + amostra[i]) : [...amostra];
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

/**
 * PNG 8 bits, sem filtro por linha, com as bordas suavizadas.
 * @param {number} size lado em pixels
 * @param {(x: number, y: number) => number[]} cor cor no ponto: [r, g, b], ou [r, g, b, a] com `alfa`
 * @param {{ alfa?: boolean }} [opcoes] alfa: RGBA (fundo transparente) em vez de RGB
 */
export function pngDe(size, cor, { alfa = false } = {}) {
  const canais = alfa ? 4 : 3;
  const rowLength = size * canais + 1;
  const raw = Buffer.alloc(rowLength * size);
  for (let y = 0; y < size; y += 1) {
    raw[y * rowLength] = 0;
    for (let x = 0; x < size; x += 1) raw.set(pixelSuave(x, y, cor), y * rowLength + 1 + x * canais);
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, alfa ? 6 : 2, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
