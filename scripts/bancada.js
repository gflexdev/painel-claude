// Token e acesso do display da bancada (Guition, ADR 0004). Nada aqui imprime segredo.
//   node scripts/bancada.js token                       gera o token do display (se não houver) e reinicia o painel
//   node scripts/bancada.js revogar                     apaga o token: a placa passa a receber 401
//   node scripts/bancada.js acesso <arquivo.h>          grava firmware/include/acesso.h: Endereço do painel por TLS,
//                                                       token do display e a Chave de aparelho "bancada"
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ensureBancadaToken, loadConfig, revokeBancadaToken } from '../src/config.js';
import { readDeviceKey } from './chaves.js';
import { LABEL } from './mac.js';

const out = (line = '') => process.stdout.write(`${line}\n`);
const cString = (text) => JSON.stringify(String(text));

/** Cabeçalho C com o acesso da placa pelo túnel. Fica fora do git (firmware/.gitignore). */
export function acessoSource({ host, token, key }) {
  if (!host) throw new Error('sem Endereço do painel: ligue o túnel antes (config.json → tunnel.host)');
  if (!key) throw new Error('sem a Chave de aparelho da placa: rode scripts/chave-aparelho.sh bancada');
  return [
    '// Gerado por scripts/bancada.js. Fora do git: leva o token do display e a Chave de aparelho do Access.',
    '#pragma once',
    `#define PAINEL_ACESSO_HOST ${cString(host)}`,
    '#define PAINEL_ACESSO_PORT 443',
    '#define PAINEL_ACESSO_TLS 1',
    `#define PAINEL_ACESSO_TOKEN ${cString(token)}`,
    `#define PAINEL_ACESSO_CF_ID ${cString(key.id)}`,
    `#define PAINEL_ACESSO_CF_SECRET ${cString(key.secret)}`,
    '',
  ].join('\n');
}

function restartPanel() {
  try {
    execFileSync('launchctl', ['kickstart', '-k', `gui/${process.getuid()}/${LABEL}`], { stdio: 'pipe' });
    out('Painel reiniciado para ler o token do display.');
  } catch {
    out('O serviço do painel não está instalado: o token vale quando o painel subir.');
  }
}

function main([command, file]) {
  if (command === 'token') {
    const { created } = ensureBancadaToken();
    out(created ? 'Token do display gerado.' : 'O display já tem token; nada mudou.');
    if (created) restartPanel();
    return;
  }
  if (command === 'revogar') {
    out(revokeBancadaToken() ? 'Token do display revogado.' : 'O display não tinha token.');
    restartPanel();
    return;
  }
  if (command === 'acesso' && file) {
    const { token, created } = ensureBancadaToken();
    if (created) restartPanel();
    const host = loadConfig().tunnel?.host ?? '';
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, acessoSource({ host, token, key: readDeviceKey('bancada') }), { mode: 0o600 });
    out(`Acesso da placa gravado em ${file} (https://${host}).`);
    return;
  }
  out('uso: node scripts/bancada.js token | revogar | acesso <arquivo.h>');
  process.exitCode = 2;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    out(`Erro: ${error.message}`);
    process.exitCode = 1;
  }
}
