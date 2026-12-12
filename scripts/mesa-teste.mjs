// Sobe um painel de teste da Mesa com o plugin jp falso (test/fixtures/jp-falso), para conferir a tela à mão.
//   node scripts/mesa-teste.mjs [--porta 7790] [--home-real]
// Cria uma pasta temporária com home/, dados/ e os clones falsos (clones/<repositório>, com a topologia do Dev-flow),
// sobe `node src/server.js` nela (nunca na 7777, a do painel instalado), liga o Ajuste Abrir sessões, cadastra os
// quatro projetos da spec (3.5) com as chaves Na Mesa e Repositório vigiado, pede a medição e mostra o endereço.
// Ctrl-C para o servidor e apaga a pasta. JP_FALSO_FORA=1 (ou =<arquivo>: fora enquanto ele existir) e
// JP_FALSO_FORMATO=1 no ambiente passam ao jp falso.
// As sessões que a Mesa abre usam o claude do Mac com haiku (PAINEL_MESA_MODELO) e o HOME de teste, sem o jp: o comando
// /jp:* não existe lá, e o fim do passo se simula escrevendo e apagando o registro falso, que o script mostra onde fica.
// Sem login no HOME de teste, a sessão não abre ("outro login"): --home-real usa o HOME de verdade (o login do plano e o
// jp instalado, que recusa o clone falso por não ser git). Os hooks globais mandam essas sessões também ao painel instalado.
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = fileURLToPath(new URL('..', import.meta.url));
const indice = process.argv.indexOf('--porta');
const PORTA = indice > 0 ? Number(process.argv[indice + 1]) : 7790;
if (!Number.isInteger(PORTA) || PORTA < 1024 || PORTA > 65535 || PORTA === 7777) {
  console.error('use uma porta de 1024 a 65535, menos a 7777 (a do painel instalado)');
  process.exit(2);
}
const PROJETOS = [
  ['BETA', 'jaguar-beta'], ['FRONTEND', 'jaguar-plus-frontend'],
  ['HER · BETA', 'hering-jaguar-beta'], ['HER · FRONTEND', 'hering-jaguar-plus-frontend'],
];
const BASE = `http://127.0.0.1:${PORTA}`;
const HOME_REAL = process.argv.includes('--home-real');
// Outro painel na porta responderia ao /health no lugar do nosso.
if (await fetch(`${BASE}/health`).then(() => true, () => false)) {
  console.error(`a porta ${PORTA} já está em uso; escolha outra com --porta`);
  process.exit(2);
}

const pasta = mkdtempSync(join(tmpdir(), 'mesa-teste-'));
const dados = join(pasta, 'dados');
mkdirSync(join(pasta, 'home'));
mkdirSync(dados);
for (const [, repo] of PROJETOS) {
  // A Mesa só confere que a topologia existe no clone do Mac; o conteúdo não é lido.
  mkdirSync(join(pasta, 'clones', repo, '.claude', 'flow'), { recursive: true });
  writeFileSync(join(pasta, 'clones', repo, '.claude', 'flow', 'topology.json'), '{}\n');
  // Com o HOME real a sessão tem o gh e os clones de verdade: sem este aviso, ela vai revisar o PR real.
  writeFileSync(join(pasta, 'clones', repo, 'CLAUDE.md'), 'Este é um clone FALSO do painel de teste da Mesa. Não rode comando nenhum, '
    + 'não leia outros diretórios e não use o gh: responda só "sessão de teste da Mesa" e pare.\n');
  // O texto dos rascunhos a Mesa lê do git do clone (<git common dir>/flow/rascunhos), não do jp: um git vazio basta.
  const comTexto = (JSON.parse(readFileSync(join(RAIZ, 'test', 'fixtures', 'jp-falso', 'dados', `${repo}.json`), 'utf8')).rascunhos ?? [])
    .filter((r) => r.relatorio);
  if (comTexto.length) {
    spawnSync('git', ['init', '-q'], { cwd: join(pasta, 'clones', repo) });
    mkdirSync(join(pasta, 'clones', repo, '.git', 'flow', 'rascunhos'), { recursive: true });
    for (const r of comTexto) writeFileSync(join(pasta, 'clones', repo, '.git', 'flow', 'rascunhos', `${r.pr}.json`), `${JSON.stringify(r)}\n`);
  }
}

// O HOME de teste esconde o claude de ~/.local/bin: o do PATH vai no config.json, para a Mesa poder abrir sessões.
const claude = spawnSync('/bin/sh', ['-c', 'command -v claude'], { encoding: 'utf8' }).stdout.trim();
if (claude) writeFileSync(join(dados, 'config.json'), `${JSON.stringify({ claudeBin: claude })}\n`);

const servidor = spawn(process.execPath, ['src/server.js'], {
  cwd: RAIZ,
  stdio: ['ignore', 'ignore', 'inherit'],
  env: {
    ...process.env, HOME: HOME_REAL ? process.env.HOME : join(pasta, 'home'), PAINEL_DIR: dados, PAINEL_PORT: String(PORTA),
    PAINEL_JP_DIR: join(RAIZ, 'test', 'fixtures', 'jp-falso'), PAINEL_CARGA: '0', PAINEL_DESCOBRIR: '0',
    PAINEL_MESA_MODELO: process.env.PAINEL_MESA_MODELO || 'haiku', LOG_JOB_URL: '',
  },
});
let saindo = false;
function sair(codigo) {
  if (saindo) return;
  saindo = true;
  servidor.kill('SIGTERM');
  const fim = () => {
    rmSync(pasta, { recursive: true, force: true });
    process.exit(codigo);
  };
  if (servidor.exitCode !== null) fim();
  else servidor.once('exit', fim);
}
servidor.once('exit', (codigo) => {
  if (!saindo) console.error(`o servidor saiu (código ${codigo})`);
  sair(1);
});
process.on('SIGINT', () => sair(0));
process.on('SIGTERM', () => sair(0));

async function esperarSaude() {
  for (let i = 0; i < 75; i += 1) {
    try {
      if ((await fetch(`${BASE}/health`)).ok) return;
    } catch { /* ainda subindo */ }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`o painel não respondeu em ${BASE}/health`);
}

try {
  await esperarSaude();
  const { token } = JSON.parse(readFileSync(join(dados, 'config.json'), 'utf8'));
  const post = async (caminho, corpo) => {
    const resposta = await fetch(`${BASE}${caminho}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(corpo),
    });
    if (!resposta.ok) throw new Error(`POST ${caminho}: ${resposta.status} ${await resposta.text()}`);
  };
  await post('/api/settings', { launch: true });
  for (const [nome, repo] of PROJETOS) {
    await post('/api/projetos', { nome, pastas: { mac: join(pasta, 'clones', repo) } });
    await post('/api/mesa/chaves', { projeto: nome, repositorio: '', na_mesa: true, vigiado: true });
  }
  await post('/api/mesa/medir', {});
  console.log(`Painel de teste da Mesa: ${BASE}/?t=${token}#/mesa`);
  console.log(`O registro local falso de cada raia: ${join(pasta, 'clones', '<repositório>', '.jp-falso', 'registros', '<chave>.json')}`);
  console.log('Ctrl-C para parar e apagar a pasta temporária.');
} catch (error) {
  console.error(error.message);
  sair(1);
}
