// Chaves de aparelho (service tokens do Cloudflare Access, ADR 0004), guardadas por scripts/chave-aparelho.sh em
// ~/.config/painel-claude/chaves/<aparelho>.env. Os valores nunca são impressos.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DATA_DIR } from '../src/config.js';

/** Os aparelhos com Chave: o relógio, a bancada e as máquinas remotas cujos hooks falam pelo Túnel. */
export const DEVICES = Object.freeze(['relogio', 'bancada', 'vps-dev', 'macbook']);
export const KEYS_DIR = join(DATA_DIR, 'chaves');

/**
 * @param {string} device um de DEVICES
 * @param {string} [dir]
 * @returns {{ id: string, secret: string } | null} null se a chave ainda não foi guardada
 */
export function readDeviceKey(device, dir = KEYS_DIR) {
  if (!DEVICES.includes(device)) throw new Error(`aparelho desconhecido: ${device}`);
  let text;
  try {
    text = readFileSync(join(dir, `${device}.env`), 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
  const fields = Object.fromEntries(
    text.split('\n').filter((line) => line.includes('=')).map((line) => {
      const at = line.indexOf('=');
      return [line.slice(0, at).trim(), line.slice(at + 1).trim()];
    }),
  );
  const id = fields.CF_ACCESS_CLIENT_ID ?? '';
  const secret = fields.CF_ACCESS_CLIENT_SECRET ?? '';
  return id && secret ? { id, secret } : null;
}
