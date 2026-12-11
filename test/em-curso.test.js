import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { emCurso } from '../scripts/em-curso.js';

const SCRIPT = new URL('../scripts/em-curso.js', import.meta.url).pathname;

test('em curso: só as sessões do motor com processo e pedido na tela ou turno andando', () => {
  const linhas = emCurso([
    { id: 'a', name: 'Release', machine: 'vps-dev', motor: true, status: 'waiting', permission: { kind: 'question', tool: 'pergunta' } },
    { id: 'b', name: 'Review', motor: true, status: 'working' },
    { id: 'c', name: 'Desligada', motor: true, desligada: true, status: 'idle' },
    { id: 'd', name: 'Parada', motor: true, status: 'idle' },
    { id: 'e', name: 'Do terminal', status: 'waiting', permission: { kind: 'permission', tool: 'Bash' } },
  ]);
  assert.deepEqual(linhas, ['Release (vps-dev): pergunta esperando você: pergunta', 'Review: trabalhando']);
});

test('em curso: pergunta ao painel rodando com o token e lista a pergunta pendente; painel parado não lista nada', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'em-curso-'));
  const server = createServer((req, res) => {
    const ok = req.headers.authorization === 'Bearer segredo' && req.url === '/api/sessions';
    res.writeHead(ok ? 200 : 401, { 'content-type': 'application/json' });
    res.end(JSON.stringify(ok ? { success: true, data: { sessions: [
      { id: 'x', name: 'Release', motor: true, status: 'waiting', permission: { kind: 'question', tool: 'OK do Maintainer' } },
    ] } } : { success: false }));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();
  writeFileSync(join(dir, 'config.json'), JSON.stringify({ token: 'segredo', port }));
  const rodar = () => promisify(execFile)(process.execPath, [SCRIPT], { env: { ...process.env, PAINEL_DIR: dir, PAINEL_PORT: String(port) } });
  try {
    assert.equal((await rodar()).stdout, 'Release: pergunta esperando você: OK do Maintainer\n');
    await new Promise((r) => server.close(r));
    assert.equal((await rodar()).stdout, '');
  } finally {
    server.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
