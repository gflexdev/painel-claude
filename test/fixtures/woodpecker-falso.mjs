#!/usr/bin/env node
// Woodpecker falso para conferir a Mesa à mão (spec da Mesa com Ações, 3.7): https com um certificado próprio, que só
// o processo de teste aceita. Responde o Pipeline 17 do repositório 5 (o da Ficha #1185 do jp falso) e o log do passo
// que falhou; o token aceito é o do argumento, e qualquer outro dá 401 (para ver o "token venceu"). O POST do Reexecutar
// (#126) abre a execução 18, que roda por 20 s e fica verde.
//   node test/fixtures/woodpecker-falso.mjs <token> [--porta 7791]
// Mostra a origem e o arquivo do certificado: suba o painel de teste com
//   NODE_EXTRA_CA_CERTS=<certificado> JP_FALSO_CI=<origem> node scripts/mesa-teste.mjs
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const [token] = process.argv.slice(2);
const indice = process.argv.indexOf('--porta');
const PORTA = indice > 0 ? Number(process.argv[indice + 1]) : 7791;
if (!token) {
  console.error('uso: node test/fixtures/woodpecker-falso.mjs <token> [--porta 7791]');
  process.exit(2);
}
const pasta = mkdtempSync(join(tmpdir(), 'woodpecker-falso-'));
const chave = join(pasta, 'chave.pem');
const cert = join(pasta, 'cert.pem');
execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', chave, '-out', cert, '-days', '1',
  '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost'], { stdio: 'ignore' });

const s = (n) => 1_765_000_000 + n;
const PIPELINE = {
  number: 17, status: 'failure', branch: 'staging', commit: 'd1324014', event: 'push',
  workflows: [{
    id: 10, name: 'staging-web', state: 'failure',
    children: [
      { id: 101, name: 'clone', state: 'success', started: s(0), finished: s(8) },
      { id: 102, name: 'build', state: 'success', started: s(8), finished: s(188) },
      { id: 103, name: 'push-image', state: 'failure', started: s(188), finished: s(200) },
      { id: 104, name: 'deploy-manifests', state: 'skipped', started: 0, finished: 0 },
    ],
  }],
};
const linhas = [...Array.from({ length: 50 }, (_, i) => `#${i + 1} layer ${i + 1}/50 pushed`), 'push-image: denied: requested access to the resource is denied', 'error: exit status 1'];
const LOG = linhas.map((l, i) => ({ id: i, step_id: 103, line: i, time: i, type: 1, data: Buffer.from(`${l}\n`).toString('base64') }));

let reexecutadaEm = null;
const servidor = createServer({ key: readFileSync(chave), cert: readFileSync(cert) }, (req, res) => {
  const json = (status, corpo) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(corpo)); };
  console.log(`${req.method} ${req.url} ${req.headers.authorization === `Bearer ${token}` ? 'token certo' : 'token errado'}`);
  if (req.headers.authorization !== `Bearer ${token}`) return json(401, { message: 'Unauthorized' });
  if (req.method === 'GET' && req.url === '/api/repos/5/pipelines/17') return json(200, PIPELINE);
  if (req.method === 'GET' && req.url.startsWith('/api/repos/5/pipelines?')) return json(200, [PIPELINE]);
  if (req.url === '/api/repos/5/logs/17/103') return json(200, LOG);
  if (req.method === 'POST' && req.url === '/api/repos/5/pipelines/17') {
    reexecutadaEm = Date.now();
    return json(200, { number: 18, status: 'pending' });
  }
  if (req.url === '/api/repos/5/pipelines/18' && reexecutadaEm) {
    const estado = Date.now() - reexecutadaEm < 20_000 ? 'running' : 'success';
    const passos = PIPELINE.workflows[0].children.map((p) => ({ ...p, state: estado, started: s(0), finished: estado === 'success' ? s(30) : 0 }));
    return json(200, { number: 18, status: estado, workflows: [{ ...PIPELINE.workflows[0], state: estado, children: passos }] });
  }
  return json(404, { message: 'not found' });
});
servidor.listen(PORTA, '127.0.0.1', () => {
  console.log(`Woodpecker falso: https://localhost:${PORTA}`);
  console.log(`certificado: ${cert}`);
});
const sair = () => { rmSync(pasta, { recursive: true, force: true }); process.exit(0); };
process.on('SIGINT', sair);
process.on('SIGTERM', sair);
