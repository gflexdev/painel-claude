# PR 2 — Sessões na VPS e escolha da máquina: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Abrir e conduzir uma sessão do motor numa VPS (vps-dev) igual ao Mac, e a Nova demanda já vir com a máquina sugerida por regras (pasta, rede, limite de sessões, Carga), com três Ajustes novos editáveis.

**Architecture:** O motor continua um só, no Mac. Numa VPS ele passa ao `query` do Agent SDK a opção `spawnClaudeCodeProcess`, que abre `ssh <alias> 'cd <pasta> && exec env -u … claude <args>'` com o stream-json pelo stdin/stdout do ssh (`src/remoto.js`). Tudo que o motor leva ao store sai com a máquina; título, contexto, histórico e o `claude` que sobrou de uma queda são lidos pelo runner da Carga. As pastas de projeto vistas em cada máquina ficam numa tabela nova do `painel.db`; a escolha (`src/escolha-maquina.js`) é uma função pura sobre essas pastas, a rede do projeto (`src/redes.js`, padrão do caminho + teste TCP), as sessões vivas e o nível da Carga.

**Tech Stack:** Node ≥ 22.13 (ESM, `node:sqlite`, `node:test`), `@anthropic-ai/claude-agent-sdk` 0.3.337, `ssh` do sistema, front em JS puro (módulos em `public/`).

**Spec:** `docs/estudos/spec-pr2-vps.md` (aprovada em 06/12/2026). **Layout:** https://claude.ai/artifact/Qe1TrNpraGBZdXRaCPbdSb (aprovado: `Main` = com sugestão, `Forcar` = sem sugestão, `Ajustes`).

**Onde:** worktree nova `.claude/worktrees/vps-escolha`, branch `feat/vps-e-escolha`, saindo da `main` atual (o PR 1, #84, já está nela). A spec e este plano foram escritos na worktree `vigiar-painel-2faf2d` e ainda não estão commitados: antes da Task 1, copie `docs/estudos/spec-pr2-vps.md` e `docs/estudos/arquitetura-ferramenta-central.md` para `docs/estudos/` e este arquivo para `docs/superpowers/plans/` da worktree nova, e rode `npm ci` nela. Rode todos os comandos de dentro dela.

**Regras da execução:** nada de commit com linha de atribuição. A Task 1 e a Task 15 usam o ssh da vps-dev: só leitura e sessões de teste numa pasta de projeto que já existe lá; não mexa em config nem em serviço da VPS.

## Desvios da spec (decididos ao escrever o plano)

1. **`POST /api/ajustes/escolha` em vez de `PUT`** (spec 3.8): o cliente do front (`public/api.js:83-84`) só tem `get` e `post`, e todas as rotas que mudam algo no painel são POST. A regra fica a mesma: só do próprio Mac (`isLoopback`).
2. **O teste de rede tem ciclo próprio de 30 s** (`src/redes.js`), com o mesmo runner da Carga, em vez de entrar no ciclo de `src/carga.js` (que tem um timer por máquina e scripts fixos de leitura). O texto do Ajuste diz "a cada 30 s".
3. **A sessão da VPS lê o transcript quando o store pede** (`wantsTranscript`: começo e fim de turno, e a cada 15 s de eventos), igual aos hooks remotos de hoje, e não só no `Stop` e na retomada. Uma leitura por sessão de cada vez; pedido no meio vira uma releitura.
4. **"histórico indisponível" vale para o Mac também**: hoje uma falha do `getSessionMessages` deixa a conversa vazia sem dizer nada.
5. **O aviso de versão do `claude` da VPS** compara com a última versão vista no `init` de uma sessão do Mac (o painel não roda `claude --version` à parte).
6. **`escolherMaquina` devolve, por máquina, `{ elegivel, filtro, motivo, resumo }`** em vez de `{ elegivel, texto }`: o cartão do layout mostra a ocupação ("2 de 4 sessões · carga normal") e, na linha da rede, o motivo ("sem oab-vpn agora") ao mesmo tempo.
7. **O aviso sem sugestão lista o motivo de cada máquina** ("Nenhuma máquina sugerida. O Mac: sem oab-vpn agora. A vps-dev: 6 de 6 sessões. Dá para abrir mesmo assim…") em vez da frase do layout com "ligue o Cisco": o painel não sabe qual VPN é de qual cliente.
8. **A demanda filha abre na máquina e na pasta da mãe**, sem cartões de máquina (a spec não fala da filha). A mãe pode ser uma sessão do motor numa VPS; uma sessão de fora vinda pelos hooks remotos continua sem filha.
9. **`escolherMaquina` recebe a Carga como `{ nivel, puxou }`** (campo `carga`) em vez de só `nivel`: o resumo do cartão diz o que puxou ("memória alta"), como no layout.

## O que a main tem e a spec não previa (resolvido no plano)

| Onde | O que é | Como o plano resolve |
|---|---|---|
| `src/server.js:73` e `:86` | `withParent` e `withPanelFlags` saem cedo com `session.machine`: a sessão do motor na VPS perderia a mãe (filha) e o arquivar | as duas passam a sair só com `machine && !motor` (Task 6) |
| `src/server.js:178` × `:234` | o motor é ligado antes de existir o runner da Carga (`cargaRun`), que ele passa a usar | `cargaRun` e `carga` sobem antes do `ligarMotor` (Task 6) |
| `src/server.js:145` e `src/store.js:56` | o store relata as sessões carregadas num microtask, durante o `await ligarMotor`: o `banco` ainda não existe | `let guardarPasta = () => {}`, trocado depois do `ligarMotor`, que então semeia com `store.all()` (Task 7) |
| `src/remote.js:76` | `createRemoteRoutes` não recebe o motor | ganha `motor` nas deps (Task 5) |
| `test/motor.test.js:56` | o store falso ignora o segundo argumento do `ingest` | passa a guardar a máquina de cada evento e a responder `wantsTranscript` (Task 4) |
| `test/actions.test.js:232` | o teste de `knownProjects` é do formato antigo (`[{ path, name }]`) | reescrito para o formato novo (Task 7) |
| `src/actions.js:33` | `knownProjects(sessions)` lê o store | passa a `knownProjects(linhas, maquinas)`, das linhas de `pasta_vista` (Task 7) |
| `public/index.html:277-282` | as pílulas Mac/VPS são fixas no HTML | viram cartões montados pela resposta de `/api/escolha` (Task 12) |
| `src/actions.js:159` | a Nova demanda filha recusa (404) toda mãe com `machine`, inclusive a do motor na VPS | recusa só `machine && !motor` (Task 7) |
| `public/nova-demanda.js:37` (a spec diz `:34`) | `opcaoDaPasta` monta a opção pelo caminho, no formato antigo de `/api/projects` | vira `caminhoCurto`; a opção passa a ser o nome do projeto (Task 12) |
| `docs/estudos/` | a `main` não tem a pasta: a arquitetura e a spec estão só na worktree `vigiar-painel-2faf2d` | copiadas para a worktree nova antes da Task 1 (e a arquitetura muda na Task 14) |

## Mapa de arquivos

| Arquivo | Muda | Responsabilidade |
|---|---|---|
| `src/remoto.js` | novo | comando remoto, spawn pelo ssh, scripts de leitura (transcript, histórico, pkill), JSONL → mensagens |
| `src/motor.js` | muda | máquina na sessão, spawn remoto, máquina em todo evento, meta e histórico da VPS, pkill antes de retomar |
| `src/remote.js` | muda | `/remote/*` ignoram ids do motor |
| `hooks/remoto/evento.sh`, `permissao.sh`, `transcript.sh` | muda | saem na hora com `PAINEL_MOTOR` |
| `src/server.js` | muda | runner antes do motor, deps novas, `machine && !motor`, pastas vistas, teste de rede, rotas da escolha |
| `public/detail-chat.js`, `public/session-actions.js`, `public/comando.js` | muda | caixa de mensagem e "+ Demanda filha" valem para sessão do motor na VPS |
| `src/banco.js` | muda | migração 2: `pasta_vista`; `verPasta`, `pastasVistas` |
| `src/actions.js` | muda | `knownProjects` por máquina, `pastaVistaDe`, `/api/projects` novo, `/api/demandas` com `maquina` |
| `src/config.js` | muda | `padroesDeRede`, `testesDeRede`, `limiteDeSessoes`: normalização e `saveEscolha` |
| `src/redes.js` | novo | `redeDoProjeto`, script e leitura do teste TCP, `createTesteDeRede` |
| `src/escolha-maquina.js` | novo | `maquinasDaEscolha`, `sessoesPorMaquina`, `escolherMaquina`, `linhaDoPorque`, `escolhaDoProjeto` (puro) |
| `src/escolha-rotas.js` | novo | `GET /api/escolha`, `GET/POST /api/ajustes/escolha` |
| `public/nova-demanda.js` | muda | pedido com `maquina`; textos do cartão, da rede e do botão (puro) |
| `public/index.html`, `public/ajustes.css`, `public/session-actions.js` | muda | cartões de máquina, porquê, aviso, caminho da máquina marcada |
| `public/ajustes-escolha.js` | novo | bloco "Escolha da máquina" dos Ajustes |
| `public/ajustes.js`, `public/settings-dialog.js` | muda | o bloco novo na ordem da janela |
| `GLOSSARY.md`, `docs/estudos/arquitetura-ferramenta-central.md` | muda | documentação |

Testes novos: `test/remoto.test.js`, `test/config-escolha.test.js`, `test/redes.test.js`, `test/escolha-maquina.test.js`, `test/escolha-rotas.test.js`, `test/ajustes-escolha-tela.test.js`. Mudam: `test/motor.test.js`, `test/hooks-motor.test.js`, `test/remote.test.js`, `test/comando.test.js`, `test/banco.test.js`, `test/actions.test.js`, `test/nova-demanda.test.js`, `test/ajustes.test.js`.

Comandos de teste: um arquivo com `node --test test/<arquivo>.test.js`; tudo com `npm test`.

---

### Task 1: Prova manual do `spawnClaudeCodeProcess` pelo ssh (e do teste TCP nas duas pontas)

A spec deixou isto como "Não verificado": o teste do caminho B (06/12) usou um script como `pathToClaudeCodeExecutable`, não o `spawnClaudeCodeProcess`. Nada do resto do plano é escrito antes de esta prova passar.

**Files:**
- Create: `<scratchpad>/prova-ssh.mjs` (fora do repositório; não vai para o commit)

- [ ] **Step 1: Escolher a pasta da prova na vps-dev (só leitura)**

```bash
ssh vps-dev 'ls -d /home/dev/projects/*/ | head -20'
ssh vps-dev 'command -v claude; claude --version'
```

Anote uma pasta que exista (ex.: `/home/dev/projects/hering-jaguar-plus`). Se `command -v claude` vier vazio no ssh sem login, isso já é o caso da saída 127 da spec (3.1): pare e conte ao dono, a prova não segue.

- [ ] **Step 2: Escrever o script da prova**

Crie `<scratchpad>/prova-ssh.mjs` (o scratchpad da sua sessão, nunca dentro do repositório):

```js
// Prova do spawnClaudeCodeProcess pelo ssh (Task 1 do plano do PR 2). Rode da raiz da worktree:
//   node <scratchpad>/prova-ssh.mjs vps-dev /home/dev/projects/<pasta>
// Abre uma sessão na VPS, faz um turno com uma ferramenta, interrompe um segundo turno e fecha.
import { execFileSync, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { homedir } from 'node:os';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const [alias = 'vps-dev', pasta] = process.argv.slice(2);
if (!pasta?.startsWith('/')) throw new Error('uso: node prova-ssh.mjs <alias> <pasta absoluta na VPS>');
const daWorktree = (caminho) => import(pathToFileURL(resolve(caminho)).href);
const { query } = await daWorktree('node_modules/@anthropic-ai/claude-agent-sdk/sdk.mjs');
const { ambienteDoMotor, VARIAVEIS_PROIBIDAS } = await daWorktree('src/ambiente.js');
const { criarFila } = await daWorktree('src/motor.js');
const claude = process.env.CLAUDE_BIN ?? execFileSync('/bin/sh', ['-lc', 'command -v claude'], { encoding: 'utf8' }).trim();

const aspas = (valor) => `'${String(valor).replace(/'/g, "'\\''")}'`;
const REPASSADAS = /^(?:PAINEL_MOTOR|CLAUDE_CODE_\w+|CLAUDE_AGENT_SDK_\w+)$/;
const comando = ({ args, env }, programa = 'claude') => {
  const repassar = Object.entries(env)
    .filter(([nome, valor]) => valor !== undefined && REPASSADAS.test(nome) && !VARIAVEIS_PROIBIDAS.includes(nome))
    .map(([nome, valor]) => `${nome}=${aspas(valor)}`);
  return ['cd', aspas(pasta), '&&', 'exec', 'env', ...VARIAVEIS_PROIBIDAS.map((n) => `-u ${n}`), ...repassar, programa, ...args.map(aspas)].join(' ');
};
const SSH = ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=8', '-o', 'ServerAliveInterval=15', '-o', 'ServerAliveCountMax=2', '-o', 'ClearAllForwardings=yes'];

let visto = null;
const spawnClaudeCodeProcess = ({ command, args, env, signal }) => {
  visto = { command, args, env };
  const filho = spawn('ssh', [...SSH, '--', alias, comando({ args, env })], { stdio: ['pipe', 'pipe', 'inherit'], signal });
  filho.on('exit', (codigo, sinal) => console.log(`[prova] ssh saiu: código ${codigo} sinal ${sinal ?? '-'}`));
  filho.on('error', (erro) => console.log(`[prova] ssh erro: ${erro.name} ${erro.message}`));
  return filho;
};

const id = randomUUID();
const fila = criarFila();
const pedir = (texto) => fila.por({ type: 'user', message: { role: 'user', content: texto }, parent_tool_use_id: null, session_id: '', uuid: randomUUID() });
const marcos = [];
const q = query({
  prompt: fila,
  options: {
    pathToClaudeCodeExecutable: claude,
    cwd: homedir(),
    model: 'haiku',
    sessionId: id,
    env: ambienteDoMotor(process.env, { pastas: [] }),
    canUseTool: async (ferramenta, entrada) => {
      marcos.push(`pediu ${ferramenta}`);
      return { behavior: 'allow', updatedInput: entrada };
    },
    spawnClaudeCodeProcess,
  },
});
const resultados = () => marcos.filter((m) => m.startsWith('result')).length;
const esperar = async (condicao, ms) => {
  const limite = Date.now() + ms;
  while (!condicao()) {
    if (Date.now() > limite) throw new Error(`esperei ${ms} ms; marcos: ${marcos.join(' | ')}`);
    await new Promise((r) => { setTimeout(r, 200); });
  }
};
const lendo = (async () => {
  for await (const msg of q) {
    if (msg.type === 'system' && msg.subtype === 'init') marcos.push(`init apiKeySource=${msg.apiKeySource} versão=${msg.claude_code_version} cwd=${msg.cwd}`);
    if (msg.type === 'result') marcos.push(`result ${msg.subtype}`);
  }
})();

console.log('[prova] conta:', JSON.stringify(await q.accountInfo()));
pedir('Rode `pwd` com a ferramenta Bash e responda só com a saída.');
await esperar(() => resultados() >= 1, 180_000);
pedir('Rode `sleep 60` com a ferramenta Bash.');
await esperar(() => marcos.includes('pediu Bash') && marcos.filter((m) => m === 'pediu Bash').length >= 2, 120_000);
await new Promise((r) => { setTimeout(r, 3000); });
console.log('[prova] interrompendo…');
await q.interrupt();
await esperar(() => resultados() >= 2, 60_000);
fila.fechar();
q.close();
await lendo.catch((erro) => console.log(`[prova] stream terminou com erro: ${erro.message}`));

console.log('[prova] marcos:\n  ' + marcos.join('\n  '));
console.log(`[prova] command=${visto.command}`);
console.log(`[prova] args começam com: ${visto.args.slice(0, 4).join(' ')}`);
console.log(`[prova] repassadas: ${Object.keys(visto.env).filter((n) => REPASSADAS.test(n)).sort().join(', ')}`);
// O ambiente remoto, pelo mesmo comando, só com os nomes (nunca os valores).
const nomes = execFileSync('ssh', [...SSH, '--', alias, `${comando({ args: [], env: visto.env }, 'env')} | cut -d= -f1`], { encoding: 'utf8' }).split('\n');
console.log(`[prova] PAINEL_MOTOR no remoto: ${nomes.includes('PAINEL_MOTOR')}`);
console.log(`[prova] proibidas no remoto: ${nomes.filter((n) => VARIAVEIS_PROIBIDAS.includes(n)).join(', ') || 'nenhuma'}`);
await new Promise((r) => { setTimeout(r, 4000); });
console.log(`[prova] claude que sobrou: ${execFileSync('ssh', [...SSH, '--', alias, `pgrep -fa '[c]laude.*${id}' || true`], { encoding: 'utf8' }).trim() || 'nenhum'}`);
console.log(`[prova] sessão ${id}`);
```

- [ ] **Step 3: Rodar a prova**

```bash
node <scratchpad>/prova-ssh.mjs vps-dev /home/dev/projects/<pasta>
```

**Passa** se tudo isto aparecer na saída:
1. `conta:` com `"apiProvider":"firstParty"` e sem `apiKeySource` diferente de `none`;
2. `init apiKeySource=none … cwd=/home/dev/projects/<pasta>` (a pasta da VPS, não a do Mac);
3. `pediu Bash` duas vezes (as aprovações passam pelo stream) e dois `result` (o segundo depois do "interrompendo…", sem travar);
4. `command=` igual ao `claude` do Mac e `args` **sem** o caminho do executável (o binário nativo não ganha prefixo);
5. `repassadas:` com `CLAUDE_AGENT_SDK_VERSION`, `CLAUDE_CODE_ENTRYPOINT`, `CLAUDE_CODE_EMIT_SESSION_STATE_EVENTS` e `PAINEL_MOTOR`;
6. `PAINEL_MOTOR no remoto: true` e `proibidas no remoto: nenhuma`;
7. `ssh saiu: código 0` (ou pelo sinal, depois do `close`) e `claude que sobrou: nenhum`.

**Falha** em qualquer outro caso. Guarde a saída inteira para o relato do PR (ela não tem segredo: só nomes de variáveis).

- [ ] **Step 4: Plano B, só se o Step 3 falhar**

Se o SDK não chamar o `spawnClaudeCodeProcess`, ou o stream não passar por ele, volte ao caminho já provado em 06/12: um script `bin/claude-remoto.sh` como `pathToClaudeCodeExecutable` das sessões de VPS, que lê `PAINEL_SSH_ALIAS` e `PAINEL_PASTA` do ambiente (o motor os põe no `env` da sessão) e repassa as `CLAUDE_CODE_*`, `CLAUDE_AGENT_SDK_*` e `PAINEL_MOTOR` que recebe na hora do spawn, com o mesmo `env -u` de cada `VARIAVEIS_PROIBIDAS`. O `comandoRemoto` da Task 2 continua o mesmo (o script chama `node` com ele); muda só a Task 4 (o `iniciar` troca `spawnClaudeCodeProcess` pelo executável e pelas duas variáveis). **Pare e mostre ao dono a saída da prova antes de seguir pelo plano B.**

- [ ] **Step 5: Conferir o teste TCP nas duas pontas**

No Mac (`nc` do macOS tem `-G`, o tempo-limite da conexão):

```bash
time nc -z -G 2 1.1.1.1 443; echo "saída $?"
time nc -z -G 2 10.255.255.1 9; echo "saída $?"
```

Esperado: a primeira sai 0 rápido; a segunda sai diferente de 0 em cerca de 2 s.

Na vps-dev:

```bash
ssh vps-dev "time timeout 2 bash -c '</dev/tcp/1.1.1.1/443'; echo saída \$?"
ssh vps-dev "time timeout 2 bash -c '</dev/tcp/10.255.255.1/9'; echo saída \$?"
```

Esperado: 0 e depois 124 em cerca de 2 s. Se o `nc` do Mac não tiver `-G` ou a VPS não tiver `bash`/`timeout`, pare: o script da Task 9 depende deles.

- [ ] **Step 6: Registrar o resultado**

Acrescente ao fim de `docs/estudos/spec-pr2-vps.md`, na seção "Não verificado", uma linha com a data e "conferido na Task 1 do plano: passou" (ou o que falhou e o plano B escolhido). Commit:

```bash
git add docs/estudos/spec-pr2-vps.md docs/superpowers/plans/2026-12-07-pr2-vps-e-escolha.md
git commit -m "docs: spec e plano do PR 2 (VPS e escolha da máquina), com a prova do spawn pelo ssh"
```

---

### Task 2: O `claude` pelo ssh (`src/remoto.js`, parte 1)

**Files:**
- Create: `src/remoto.js`
- Test: `test/remoto.test.js`

- [ ] **Step 1: Escrever os testes que falham**

```js
// test/remoto.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { chmodSync, mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { VARIAVEIS_PROIBIDAS } from '../src/ambiente.js';
import { OPCOES_SSH, comandoRemoto, criarSpawnRemoto, motivoDaSaida } from '../src/remoto.js';

const rodar = promisify(execFile);
const VPS = Object.freeze({ id: 'vps-dev', nome: 'vps-dev', tipo: 'linux', ssh: 'vps-dev' });
const AMBIENTE = {
  PATH: '/opt/homebrew/bin:/usr/bin',
  HOME: '/Users/eu',
  ANTHROPIC_API_KEY: 'nao-pode-ir',
  CLAUDE_CODE_OAUTH_TOKEN: 'nao-pode-ir',
  CLAUDE_CODE_ENTRYPOINT: 'sdk-ts',
  CLAUDE_CODE_EMIT_SESSION_STATE_EVENTS: '1',
  CLAUDE_AGENT_SDK_VERSION: '0.3.337',
  PAINEL_MOTOR: '1',
  SEM_VALOR: undefined,
};

test('comandoRemoto: cd na pasta de lá, tira cada variável proibida e repassa só as do painel e do SDK', () => {
  const comando = comandoRemoto({ pasta: '/home/dev/projects/loja', args: ['--output-format', 'stream-json'], env: AMBIENTE });
  assert.match(comando, /^cd '\/home\/dev\/projects\/loja' && exec env /);
  VARIAVEIS_PROIBIDAS.forEach((nome) => assert.ok(comando.includes(` -u ${nome} `), nome));
  assert.ok(comando.includes(" CLAUDE_CODE_ENTRYPOINT='sdk-ts' "));
  assert.ok(comando.includes(" CLAUDE_CODE_EMIT_SESSION_STATE_EVENTS='1' "));
  assert.ok(comando.includes(" CLAUDE_AGENT_SDK_VERSION='0.3.337' "));
  assert.ok(comando.includes(" PAINEL_MOTOR='1' "));
  ['PATH=', 'HOME=', 'nao-pode-ir', 'SEM_VALOR'].forEach((trecho) => assert.ok(!comando.includes(trecho), trecho));
  assert.ok(comando.endsWith(" claude '--output-format' 'stream-json'"));
});

test('comandoRemoto: aspas simples na pasta e nos args não quebram o comando (rodado de verdade num shell)', async () => {
  const raiz = realpathSync(mkdtempSync(join(tmpdir(), 'painel-remoto-')));
  const pasta = join(raiz, "pasta d'água");
  const bin = join(raiz, 'bin');
  mkdirSync(pasta);
  mkdirSync(bin);
  // O "claude" falso diz onde está, os args que recebeu e o que veio do ambiente.
  writeFileSync(join(bin, 'claude'), '#!/bin/sh\npwd\nfor a in "$@"; do echo "arg=$a"; done\nenv | grep -E "^(PAINEL_MOTOR|CLAUDE_CODE_X|ANTHROPIC_API_KEY)=" | sort\n');
  chmodSync(join(bin, 'claude'), 0o755);
  const comando = comandoRemoto({ pasta, args: ['a b', "c'd", '$HOME'], env: { PAINEL_MOTOR: '1', CLAUDE_CODE_X: "v'1" } });
  const { stdout } = await rodar('/bin/sh', ['-c', comando], { env: { PATH: `${bin}:/usr/bin:/bin`, ANTHROPIC_API_KEY: 'vazou' } });
  assert.deepEqual(stdout.trim().split('\n'), [pasta, 'arg=a b', "arg=c'd", 'arg=$HOME', "CLAUDE_CODE_X=v'1", 'PAINEL_MOTOR=1']);
});

test('motivoDaSaida: 127 é o claude fora do PATH do ssh; 255 é o próprio ssh; o resto fica com a mensagem do SDK', () => {
  assert.equal(motivoDaSaida(127, 'vps-dev'), 'o claude não foi encontrado na vps-dev (PATH do ssh sem login)');
  assert.equal(motivoDaSaida(255, 'vps-dev'), 'a conexão ssh com a vps-dev caiu ou não abriu');
  assert.equal(motivoDaSaida(0, 'vps-dev'), null);
  assert.equal(motivoDaSaida(1, 'vps-dev'), null);
  assert.equal(motivoDaSaida(null, 'vps-dev'), null);
});

/** spawn falso: guarda o que recebeu e devolve um processo que o teste faz sair. */
function spawnFalso() {
  const chamadas = [];
  const spawnar = (bin, argv, opcoes) => {
    const filho = new EventEmitter();
    chamadas.push({ bin, argv, opcoes, filho });
    return filho;
  };
  return { spawnar, chamadas };
}

test('criarSpawnRemoto: ssh com as opções fixas, o alias da máquina e o comando; o signal do SDK vai junto', () => {
  const { spawnar, chamadas } = spawnFalso();
  const sinal = new AbortController().signal;
  const spawnRemoto = criarSpawnRemoto({ maquina: VPS, pasta: '/home/dev/projects/loja', spawnar });
  const filho = spawnRemoto({ command: '/Users/eu/.local/bin/claude', args: ['--resume', 'abc'], cwd: '/Users/eu', env: AMBIENTE, signal: sinal });
  const [{ bin, argv, opcoes }] = chamadas;
  assert.equal(filho, chamadas[0].filho);
  assert.equal(bin, 'ssh');
  assert.deepEqual(argv, [...OPCOES_SSH, '--', 'vps-dev', comandoRemoto({ pasta: '/home/dev/projects/loja', args: ['--resume', 'abc'], env: AMBIENTE })]);
  assert.ok(!argv.join(' ').includes('ControlMaster'), 'conexão própria por sessão');
  assert.deepEqual(opcoes.stdio, ['pipe', 'pipe', 'inherit']);
  assert.equal(opcoes.signal, sinal);
});

test('criarSpawnRemoto: a saída do ssh vira o motivo; o abort do SDK não é falha', () => {
  const { spawnar, chamadas } = spawnFalso();
  const motivos = [];
  const spawnRemoto = criarSpawnRemoto({ maquina: VPS, pasta: '/p', spawnar, aoSair: (motivo) => motivos.push(motivo) });
  spawnRemoto({ command: 'claude', args: [], env: {}, signal: undefined });
  spawnRemoto({ command: 'claude', args: [], env: {}, signal: undefined });
  chamadas[0].filho.emit('exit', 127, null);
  chamadas[1].filho.emit('error', Object.assign(new Error('The operation was aborted'), { name: 'AbortError' }));
  chamadas[1].filho.emit('error', new Error('spawn ssh ENOENT'));
  assert.deepEqual(motivos, ['o claude não foi encontrado na vps-dev (PATH do ssh sem login)', 'o ssh não abriu: spawn ssh ENOENT']);
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `node --test test/remoto.test.js`
Expected: FAIL com `Cannot find module '…/src/remoto.js'`.

- [ ] **Step 3: Implementar**

```js
// src/remoto.js
// Sessão do motor numa VPS (spec do PR 2, 3.1): o SDK abre o `claude` de lá pelo ssh, com o stream-json no
// stdin/stdout do ssh. Uma conexão por sessão, sem ControlMaster: se o mestre da Carga cair, as conversas seguem.
// Aqui também ficam os scripts que o motor roda pelo runner da Carga (o fim do transcript, o histórico e o pkill).
import { spawn } from 'node:child_process';
import { VARIAVEIS_PROIBIDAS } from './ambiente.js';

/** Só estas vão do ambiente do motor para o `claude` remoto; PATH, HOME e o resto ficam os da VPS. */
const REPASSADAS = /^(?:PAINEL_MOTOR|CLAUDE_CODE_\w+|CLAUDE_AGENT_SDK_\w+)$/;
export const OPCOES_SSH = Object.freeze([
  '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=8', '-o', 'ServerAliveInterval=15', '-o', 'ServerAliveCountMax=2',
  '-o', 'ClearAllForwardings=yes',
]);

/** Entre aspas simples para o shell da VPS (a aspa de dentro vira '\''). */
export const aspas = (valor) => `'${String(valor).replace(/'/g, "'\\''")}'`;

/**
 * O comando que o ssh roda na VPS. A pasta é a absoluta vista lá; os args são os do SDK (o `command`, o claude do
 * Mac, não vai). As variáveis repassadas são as que o SDK põe na hora do spawn.
 * @param {{ pasta: string, args: string[], env: Record<string, string|undefined> }} entrada
 */
export function comandoRemoto({ pasta, args, env }) {
  const tirar = VARIAVEIS_PROIBIDAS.map((nome) => `-u ${nome}`);
  const repassar = Object.entries(env)
    .filter(([nome, valor]) => valor !== undefined && REPASSADAS.test(nome) && !VARIAVEIS_PROIBIDAS.includes(nome))
    .map(([nome, valor]) => `${nome}=${aspas(valor)}`);
  return ['cd', aspas(pasta), '&&', 'exec', 'env', ...tirar, ...repassar, 'claude', ...args.map(aspas)].join(' ');
}

/** Saídas do ssh que têm explicação; as outras ficam com a mensagem do SDK. */
export function motivoDaSaida(codigo, nome) {
  if (codigo === 127) return `o claude não foi encontrado na ${nome} (PATH do ssh sem login)`;
  if (codigo === 255) return `a conexão ssh com a ${nome} caiu ou não abriu`;
  return null;
}

/**
 * O `spawnClaudeCodeProcess` do SDK para uma Máquina (src/carga.js, listaDeMaquinas). Devolve o ChildProcess do ssh,
 * que já é um SpawnedProcess. `aoSair(motivo)` recebe o texto de uma saída conhecida (ou null).
 */
export function criarSpawnRemoto({ maquina, pasta, spawnar = spawn, aoSair = () => {} }) {
  return ({ args, env, signal }) => {
    const filho = spawnar('ssh', [...OPCOES_SSH, '--', maquina.ssh, comandoRemoto({ pasta, args, env })], { stdio: ['pipe', 'pipe', 'inherit'], signal });
    filho.on('exit', (codigo) => aoSair(motivoDaSaida(codigo, maquina.nome)));
    // Sem um ouvinte de 'error', o abort do SDK (depois do fim gracioso) derrubaria o servidor.
    filho.on('error', (erro) => { if (erro.name !== 'AbortError') aoSair(`o ssh não abriu: ${erro.message}`); });
    return filho;
  };
}
```

- [ ] **Step 4: Rodar e ver passar**

Run: `node --test test/remoto.test.js`
Expected: PASS (6 testes).

- [ ] **Step 5: Commit**

```bash
git add src/remoto.js test/remoto.test.js
git commit -m "feat(motor): comando remoto e spawn do claude pelo ssh"
```

---

### Task 3: Leituras da VPS pelo runner (`src/remoto.js`, parte 2)

**Files:**
- Modify: `src/remoto.js`
- Test: `test/remoto.test.js`

- [ ] **Step 1: Escrever os testes que falham**

Acrescente ao topo de `test/remoto.test.js` os imports:

```js
import { spawn } from 'node:child_process';
import { itensDoHistorico } from '../src/motor-eventos.js';
```

e troque o import de `../src/remoto.js` por:

```js
import {
  BYTES_DO_HISTORICO, OPCOES_SSH, comandoRemoto, criarSpawnRemoto, mensagensDoJsonl, motivoDaSaida, scriptDoHistorico,
  scriptDoPkill, scriptDoTranscript,
} from '../src/remoto.js';
```

No fim do arquivo:

```js
/** Uma "VPS" de mentira: HOME numa pasta de teste, com o transcript onde o claude o grava. */
function casaComTranscript(cwd, id, linhas) {
  const casa = mkdtempSync(join(tmpdir(), 'painel-casa-'));
  const pasta = join(casa, '.claude', 'projects', cwd.replace(/[^a-zA-Z0-9]/g, '-'));
  mkdirSync(pasta, { recursive: true });
  writeFileSync(join(pasta, `${id}.jsonl`), `${linhas.join('\n')}\n`);
  return casa;
}
const rodarNaCasa = async (casa, script) => (await rodar('/bin/sh', ['-c', script], { env: { HOME: casa, PATH: '/usr/bin:/bin' } })).stdout;

test('scriptDoTranscript: o título lá do começo vai na frente do fim do arquivo; sem arquivo, sai vazio', async () => {
  const linhas = ['{"type":"custom-title","customTitle":"Loja"}', ...Array.from({ length: 5 }, (_, i) => `{"type":"user","n":${i}}`)];
  const casa = casaComTranscript('/home/dev/projects/loja', 'sessao-1', linhas);
  const saida = await rodarNaCasa(casa, scriptDoTranscript('/home/dev/projects/loja', 'sessao-1'));
  assert.equal(saida.split('\n')[0], linhas[0]);
  assert.ok(saida.trimEnd().endsWith('{"type":"user","n":4}'));
  assert.equal(await rodarNaCasa(casa, scriptDoTranscript('/home/dev/projects/loja', 'outra')), '');
});

test('scriptDoHistorico: o fim do transcript, até 3 MB (abaixo do maxBuffer de 4 MiB do runner)', async () => {
  assert.equal(BYTES_DO_HISTORICO, 3_000_000);
  const casa = casaComTranscript('/home/dev/projects/loja', 'sessao-1', ['{"a":1}', '{"b":2}']);
  assert.equal(await rodarNaCasa(casa, scriptDoHistorico('/home/dev/projects/loja', 'sessao-1')), '{"a":1}\n{"b":2}\n');
  assert.match(scriptDoHistorico('/x', 'sessao-1'), /tail -c 3000000 /);
});

test('scripts recusam id de sessão que não é [\\w-] (ele vai para o shell)', () => {
  ["a'b", 'a b', '../x', ''].forEach((id) => {
    assert.throws(() => scriptDoTranscript('/x', id), /id de sessão inválido/);
    assert.throws(() => scriptDoHistorico('/x', id), /id de sessão inválido/);
    assert.throws(() => scriptDoPkill(id), /id de sessão inválido/);
  });
});

test('scriptDoPkill encerra o claude daquela sessão e não o próprio shell do pkill', async () => {
  const id = `prova-${process.pid}-${Date.now()}`;
  const pasta = mkdtempSync(join(tmpdir(), 'painel-pkill-'));
  writeFileSync(join(pasta, 'claude'), '#!/bin/sh\nsleep 30\n');
  chmodSync(join(pasta, 'claude'), 0o755);
  const orfao = spawn(join(pasta, 'claude'), ['--resume', id], { stdio: 'ignore' });
  const saiu = new Promise((resolve) => { orfao.on('exit', (codigo, sinal) => resolve(sinal)); });
  await new Promise((resolve) => { setTimeout(resolve, 200); });
  assert.equal(scriptDoPkill(id), `pkill -f '[c]laude.*${id}' || true`);
  await rodar('/bin/sh', ['-c', scriptDoPkill(id)]);
  assert.equal(await saiu, 'SIGTERM');
  await rodar('/bin/sh', ['-c', scriptDoPkill(id)]); // sem ninguém para encerrar, sai 0
});

test('mensagensDoJsonl: depois da última compactação, sem subagente, sem meta e sem o resumo da compactação', () => {
  const texto = [
    'linha cortada pelo tail"}',
    '{"type":"user","message":{"role":"user","content":"antes da compactação"}}',
    '{"type":"system","subtype":"compact_boundary"}',
    '{"type":"user","isCompactSummary":true,"message":{"role":"user","content":"resumo"}}',
    '{"type":"user","isMeta":true,"message":{"role":"user","content":"meta"}}',
    '{"type":"user","message":{"role":"user","content":"depois"}}',
    '{"type":"assistant","isSidechain":true,"message":{"content":[{"type":"text","text":"do subagente"}]}}',
    '{"type":"assistant","message":{"content":[{"type":"text","text":"Feito."}]}}',
    '{"type":"custom-title","customTitle":"x"}',
  ].join('\n');
  const mensagens = mensagensDoJsonl(texto);
  assert.deepEqual(mensagens.map((m) => m.type), ['user', 'assistant']);
  assert.equal(mensagens[0].parent_tool_use_id, null);
  assert.deepEqual(itensDoHistorico(mensagens).map((item) => [item.tipo, item.texto]), [['voce', 'depois'], ['claude', 'Feito.']]);
  assert.deepEqual(mensagensDoJsonl(''), []);
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `node --test test/remoto.test.js`
Expected: FAIL com `does not provide an export named 'BYTES_DO_HISTORICO'`.

- [ ] **Step 3: Implementar**

Em `src/remoto.js`, acrescente aos imports:

```js
import { projectDirOf } from './discover.js';
import { SESSION_ID } from './http.js';
```

e no fim do arquivo:

```js
/** O fim do transcript que vai para o resumo: o mesmo tamanho do hooks/remoto/transcript.sh. */
const BYTES_DO_RESUMO = 786_432;
/** O histórico do detalhe: 3 MB ficam abaixo do maxBuffer de 4 MiB do runner da Carga. */
export const BYTES_DO_HISTORICO = 3_000_000;

/** O transcript na VPS, onde o claude de lá o grava (a pasta convertida como em src/discover.js). */
function arquivoDoTranscript(cwd, id) {
  if (typeof id !== 'string' || !SESSION_ID.test(id)) throw new Error('id de sessão inválido');
  return `"$HOME/.claude/projects/${projectDirOf(cwd)}/${id}.jsonl"`;
}

/** Para summarizeTranscript (src/remote.js): as linhas de título, que podem estar lá no começo, e o fim do arquivo. */
export function scriptDoTranscript(cwd, id) {
  return [
    `F=${arquivoDoTranscript(cwd, id)}`,
    '[ -f "$F" ] || exit 0',
    `grep -a '"type":"custom-title"' "$F" | tail -n 1 | head -c 4096`,
    `grep -a '"type":"agent-name"' "$F" | tail -n 1 | head -c 4096`,
    "printf '\\n'",
    `tail -c ${BYTES_DO_RESUMO} "$F"`,
  ].join('\n');
}

/** Para a conversa do detalhe (mensagensDoJsonl). Sem arquivo, sai vazio. */
export function scriptDoHistorico(cwd, id) {
  return [`F=${arquivoDoTranscript(cwd, id)}`, '[ -f "$F" ] || exit 0', `tail -c ${BYTES_DO_HISTORICO} "$F"`].join('\n');
}

/** Encerra o claude da sessão que sobrou na VPS. O colchete impede que o shell deste pkill case com o padrão. */
export function scriptDoPkill(id) {
  if (typeof id !== 'string' || !SESSION_ID.test(id)) throw new Error('id de sessão inválido');
  return `pkill -f '[c]laude.*${id}' || true`;
}

/**
 * O fim do transcript JSONL → as mensagens no formato do getSessionMessages (o que itensDoHistorico lê): só o que
 * vem depois da última compactação, sem subagentes, sem linhas meta e sem o resumo da compactação.
 */
export function mensagensDoJsonl(texto) {
  const entradas = String(texto).split('\n').flatMap((linha) => {
    try {
      return linha ? [JSON.parse(linha)] : [];
    } catch {
      return []; // a primeira linha do tail vem cortada
    }
  });
  const corte = entradas.findLastIndex((e) => e?.type === 'system' && e.subtype === 'compact_boundary');
  return entradas.slice(corte + 1)
    .filter((e) => (e?.type === 'user' || e?.type === 'assistant') && !e.isSidechain && !e.isCompactSummary && !e.isMeta)
    .map((e) => ({ type: e.type, message: e.message, parent_tool_use_id: null }));
}
```

- [ ] **Step 4: Rodar e ver passar**

Run: `node --test test/remoto.test.js`
Expected: PASS (11 testes).

- [ ] **Step 5: Commit**

```bash
git add src/remoto.js test/remoto.test.js
git commit -m "feat(motor): leituras da VPS pelo runner (transcript, histórico, pkill)"
```

---

### Task 4: O motor numa VPS (`src/motor.js`)

**Files:**
- Modify: `src/motor.js`
- Test: `test/motor.test.js`

- [ ] **Step 1: Ajustar os falsos do teste**

Em `test/motor.test.js`, acrescente aos imports:

```js
import { EventEmitter } from 'node:events';
```

Troque `criarStoreFalso` inteira por:

```js
function criarStoreFalso() {
  const eventos = [];
  const origens = [];
  const marcas = [];
  const aplicados = [];
  const sessoes = {};
  return {
    eventos,
    origens,
    marcas,
    aplicados,
    ingest: (evento, { machine = null } = {}) => {
      eventos.push(evento);
      origens.push(machine);
      sessoes[evento.session_id] ??= { id: evento.session_id };
      const status = SITUACAO[evento.hook_event_name];
      if (status) sessoes[evento.session_id].status = status;
      // Como o store de verdade: a sessão de outra máquina pede o fim do transcript no começo e no fim do turno.
      return { wantsTranscript: Boolean(machine) && ['SessionStart', 'UserPromptSubmit', 'Stop'].includes(evento.hook_event_name) };
    },
    applyTranscript: (id, machine, resumo) => {
      aplicados.push({ id, machine, resumo });
      return true;
    },
    sessoes,
    marcarMotor: (id, { desligada }) => { marcas.push([id, desligada]); if (sessoes[id]) sessoes[id].motor = true; },
    end: (id) => eventos.push({ hook_event_name: 'SessionEnd', session_id: id }),
    get: (id) => sessoes[id],
    all: () => Object.values(sessoes),
    notify: () => {},
  };
}
```

Troque `montar` e o `abrir` logo abaixo dela por:

```js
const VPS = Object.freeze({ id: 'vps-dev', nome: 'vps-dev', tipo: 'linux', ssh: 'vps-dev' });
const DEMANDA_VPS = { ...DEMANDA, pasta: '/home/dev/projects/loja' };

/** Runner falso da Carga: responde pelo trecho do script (texto ou Error) e guarda o que rodou. */
function criarRunFalso(respostas) {
  const chamadas = [];
  const run = async (maquina, script) => {
    chamadas.push({ maquina: maquina.id, script });
    const [, resposta] = respostas.find(([trecho]) => script.includes(trecho)) ?? [];
    if (resposta instanceof Error) throw resposta;
    return resposta ?? '';
  };
  return { run, chamadas };
}

/** spawn falso do ssh: guarda o comando e devolve um processo que o teste faz sair. */
function criarSpawnFalso() {
  const chamadas = [];
  const spawnar = (bin, argv, opcoes) => {
    const filho = new EventEmitter();
    chamadas.push({ bin, argv, opcoes, filho });
    return filho;
  };
  return { spawnar, chamadas };
}

function montar({ conta = PLANO, banco = null, historico = [], onErro, limiteConta, maquinas = [VPS], respostas = [] } = {}) {
  const { query, abertas } = criarQueryFalso(conta);
  const store = criarStoreFalso();
  const db = banco ?? createBanco({ arquivo: ':memory:' });
  if (!banco) db.criarDemanda(DEMANDA);
  const permissions = createPermissions({ timeoutMs: 570_000, onChange: () => {} });
  const run = criarRunFalso(respostas);
  const spawn = criarSpawnFalso();
  let n = 0;
  const motor = createMotor({
    query,
    getSessionMessages: async () => historico,
    claudePath: '/u/.local/bin/claude',
    permissions,
    store,
    banco: db,
    transcriptOf: () => null,
    onErro,
    limiteConta,
    agora: () => 1000,
    gerarId: () => { n += 1; return `sessao-${n}`; },
    maquinas,
    run: run.run,
    spawnar: spawn.spawnar,
    pastaLocal: '/u/painel',
  });
  return { motor, abertas, store, banco: db, permissions, run, spawn };
}
const abrir = (motor, pedido = 'Investigue a consulta') => motor.abrir({ demanda: DEMANDA, modelo: 'haiku', pedido });
const abrirNaVps = (motor, pedido = 'Investigue a consulta') => motor.abrir({ demanda: DEMANDA_VPS, modelo: 'haiku', pedido, maquina: 'vps-dev' });
```

No primeiro teste (`abrir: modo Livre, …`), depois de `assert.equal(options.env.PAINEL_MOTOR, '1');`, acrescente:

```js
    assert.equal('spawnClaudeCodeProcess' in options, false);
    assert.ok(store.origens.every((origem) => origem === null), 'no Mac, os eventos vão sem máquina');
```

Run: `node --test test/motor.test.js`
Expected: PASS (os 24 testes de hoje seguem passando com os falsos novos; `maquinas`, `run`, `spawnar` e `pastaLocal` ainda são ignorados pelo motor).

- [ ] **Step 2: Escrever os testes novos que falham**

No fim de `test/motor.test.js`:

```js
const USO = { duration_ms: 900, total_cost_usd: 0.01, modelUsage: { 'claude-haiku-5-5': { inputTokens: 10, outputTokens: 5, cacheReadInputTokens: 0, cacheCreationInputTokens: 0, costUSD: 0.01 } } };

test('abrir na VPS: o claude do Mac como executável, uma pasta do Mac no cwd e o ssh com a pasta de lá', async () => {
  const { motor, abertas, banco, spawn } = montar();
  const id = await abrirNaVps(motor);
  const { options } = abertas[0];
  assert.equal(options.pathToClaudeCodeExecutable, '/u/.local/bin/claude');
  assert.equal(options.cwd, '/u/painel');
  assert.equal(options.sessionId, id);
  assert.equal(banco.sessao(id).maquina, 'vps-dev');
  assert.equal(banco.sessao(id).cwd, '/home/dev/projects/loja');
  const sinal = new AbortController().signal;
  options.spawnClaudeCodeProcess({ command: '/u/.local/bin/claude', args: ['--output-format', 'stream-json'], cwd: '/u/painel', env: options.env, signal: sinal });
  const [{ bin, argv, opcoes }] = spawn.chamadas;
  assert.equal(bin, 'ssh');
  assert.deepEqual(argv.slice(-3, -1), ['--', 'vps-dev']);
  assert.match(argv.at(-1), /^cd '\/home\/dev\/projects\/loja' && exec env /);
  assert.match(argv.at(-1), / PAINEL_MOTOR='1' /);
  assert.match(argv.at(-1), / claude '--output-format' 'stream-json'$/);
  assert.equal(opcoes.signal, sinal);
});

test('sessão da VPS: todo evento vai ao store com a máquina, e o fim do turno lê o transcript de lá com os turnos do banco', async () => {
  const { motor, abertas, store, run } = montar({ respostas: [['custom-title', '{"type":"custom-title","customTitle":"Loja na VPS"}\n']] });
  const id = await abrirNaVps(motor);
  abertas[0].empurrar(fim(USO));
  await assentar();
  assert.deepEqual(nomes(store), ['SessionStart', 'UserPromptSubmit', 'Stop']);
  assert.ok(store.origens.every((origem) => origem === 'vps-dev'));
  assert.ok(run.chamadas.length > 0 && run.chamadas.every((c) => c.maquina === 'vps-dev'));
  assert.match(run.chamadas[0].script, /"\$HOME\/\.claude\/projects\/-home-dev-projects-loja\/sessao-1\.jsonl"/);
  const ultimo = store.aplicados.at(-1);
  assert.equal(ultimo.id, id);
  assert.equal(ultimo.machine, 'vps-dev');
  assert.equal(ultimo.resumo.meta.title, 'Loja na VPS');
  assert.equal(ultimo.resumo.meta.turns, 1);
});

test('pedido de permissão da sessão da VPS entra no store com a máquina', async () => {
  const { motor, abertas, store } = montar();
  await abrirNaVps(motor);
  const parar = new AbortController();
  const decisao = abertas[0].options.canUseTool('Bash', { command: 'ls' }, { signal: parar.signal });
  await assentar();
  assert.equal(store.eventos.at(-1).hook_event_name, 'PermissionRequest');
  assert.equal(store.origens.at(-1), 'vps-dev');
  parar.abort();
  await decisao;
});

test('retomar na VPS: lê o histórico de lá, encerra o claude que sobrou e retoma na máquina do banco', async () => {
  const primeiro = montar();
  const id = await abrirNaVps(primeiro.motor, 'primeiro');
  primeiro.motor.fecharTudo();
  const historico = [
    '{"type":"user","message":{"role":"user","content":"primeiro"}}',
    '{"type":"assistant","message":{"content":[{"type":"text","text":"Feito."}]}}',
  ].join('\n');
  const depois = montar({ banco: primeiro.banco, respostas: [['tail -c 3000000', historico]] });
  depois.motor.semear();
  assert.equal(await depois.motor.enviar(id, 'continua'), 'delivered');
  await assentar();
  const scripts = depois.run.chamadas.map((c) => c.script);
  const leuHistorico = scripts.findIndex((s) => s.includes('tail -c 3000000'));
  const encerrou = scripts.findIndex((s) => s === `pkill -f '[c]laude.*${id}' || true`);
  assert.ok(leuHistorico >= 0 && encerrou > leuHistorico, 'histórico, depois o pkill, depois o processo novo');
  assert.equal(depois.abertas[0].options.resume, id);
  assert.equal(typeof depois.abertas[0].options.spawnClaudeCodeProcess, 'function');
  assert.ok(depois.store.origens.every((origem) => origem === 'vps-dev'));
  assert.deepEqual(tipos(await depois.motor.conversa(id)), ['voce', 'claude', 'voce']);
});

test('máquina que saiu dos Ajustes: a retomada falha com o motivo e nenhum processo abre', async () => {
  const primeiro = montar();
  const id = await abrirNaVps(primeiro.motor);
  primeiro.motor.fecharTudo();
  const depois = montar({ banco: primeiro.banco, maquinas: [] });
  depois.motor.semear();
  await assert.rejects(depois.motor.enviar(id, 'continua'), /a máquina vps-dev não está mais nos Ajustes/);
  assert.equal(depois.abertas.length, 0);
  assert.match(depois.store.eventos.at(-1).error, /não consegui retomar a sessão: a máquina vps-dev não está mais nos Ajustes/);
});

test('histórico da VPS que não vem: a conversa mostra o aviso e a sessão segue', async () => {
  const primeiro = montar();
  const id = await abrirNaVps(primeiro.motor);
  primeiro.motor.fecharTudo();
  const depois = montar({ banco: primeiro.banco, respostas: [['tail -c 3000000', new Error('demorou demais para responder')]] });
  depois.motor.semear();
  assert.equal(await depois.motor.enviar(id, 'continua'), 'delivered');
  const [primeiroItem] = await depois.motor.conversa(id);
  assert.deepEqual([primeiroItem.tipo, primeiroItem.texto], ['aviso', 'histórico indisponível']);
});

test('ssh que sai com 127: a sessão fica Desligada com o motivo dito na tela', async () => {
  const { motor, abertas, store, spawn } = montar();
  const id = await abrirNaVps(motor);
  const { options } = abertas[0];
  options.spawnClaudeCodeProcess({ command: 'claude', args: [], env: options.env, signal: undefined });
  spawn.chamadas[0].filho.emit('exit', 127, null);
  abertas[0].quebrar(new Error('Claude Code process exited with code 127'));
  await assentar();
  assert.equal(store.eventos.find((e) => e.hook_event_name === 'StopFailure').error, 'o claude parou: o claude não foi encontrado na vps-dev (PATH do ssh sem login)');
  assert.deepEqual(store.marcas.at(-1), [id, true]);
});

test('claude da VPS com versão diferente da do Mac vai ao log', async () => {
  const erros = [];
  const { motor, abertas } = montar({ onErro: (contexto, erro) => erros.push(`${contexto}: ${erro.message}`) });
  await abrir(motor);
  abertas[0].empurrar({ type: 'system', subtype: 'init', apiKeySource: 'none', claude_code_version: '2.1.340' });
  await abrirNaVps(motor);
  abertas[1].empurrar({ type: 'system', subtype: 'init', apiKeySource: 'none', claude_code_version: '2.1.300' });
  await assentar();
  assert.deepEqual(erros, ['claude da vps-dev: versão 2.1.300, diferente da do Mac (2.1.340)']);
});
```

- [ ] **Step 3: Rodar e ver falhar**

Run: `node --test test/motor.test.js`
Expected: FAIL nos 8 testes novos (o motor ainda grava `maquina: 'mac'` e não conhece `spawnClaudeCodeProcess`).

- [ ] **Step 4: Implementar no motor**

Em `src/motor.js`, troque o comentário de cabeçalho (linhas 1-7) e os imports por:

```js
// src/motor.js
// Motor de sessões (ADR 0006): abre e conduz sessões do Claude Code pelo Agent SDK, com o `claude` instalado e o
// login do plano, nunca pela API (src/ambiente.js). Cada sessão viva é uma consulta (`query`) com uma fila de
// entrada: o que você manda entra no turno em andamento ou abre o seguinte. O stream vira eventos de hook no store
// (grade, Filas, vigia e Avisos seguem iguais) e itens da conversa do detalhe (src/motor-eventos.js). A sessão fica
// no banco até ser encerrada; sem processo (o painel reiniciou, o claude caiu ou o ssh caiu) ela fica Desligada, e a
// próxima mensagem a retoma com o mesmo id, na mesma máquina. Numa VPS o claude roda pelo ssh (src/remoto.js) e o
// título, o contexto e o histórico vêm do transcript de lá, lido pelo runner da Carga.
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { homedir } from 'node:os';
import { dirname } from 'node:path';
import { ambienteDoMotor, motivoDaChave, motivoForaDoPlano } from './ambiente.js';
import { MAC_ID } from './config.js';
import { CAMPOS, retratoDoResult } from './medicao.js';
import { eventosDaMensagem, itensDaMensagem, itensDoHistorico } from './motor-eventos.js';
import { criarCanUseTool } from './permissao-motor.js';
import { summarizeTranscript } from './remote.js';
import { criarSpawnRemoto, mensagensDoJsonl, scriptDoHistorico, scriptDoPkill, scriptDoTranscript } from './remoto.js';
```

Depois de `const INTERROMPIDO = 'Turno interrompido pelo painel.';`, acrescente:

```js
const HISTORICO_INDISPONIVEL = 'histórico indisponível';
/** Leituras pelo runner da Carga (ssh com ControlMaster): o fim do transcript, o histórico e o pkill. */
const LEITURA_MS = 20_000;
```

Troque o JSDoc e as duas primeiras linhas de `createMotor` por:

```js
/**
 * @param {object} deps query e getSessionMessages (do SDK; falsos nos testes), claudePath, permissions, store,
 *   banco, transcriptOf(cwd, id) e, opcionais, agora(), gerarId(), onErro(contexto, erro), limiteConta (ms),
 *   maquinas (as da Carga, src/carga.js), run (o runner da Carga), spawnar (o spawn do ssh) e pastaLocal (o cwd do
 *   query das sessões de VPS: uma pasta do Mac)
 */
export function createMotor(deps) {
  const { query, getSessionMessages, claudePath, permissions, store, banco, transcriptOf } = deps;
  const { agora = Date.now, gerarId = randomUUID, onErro = () => {}, limiteConta = LIMITE_CONTA_MS } = deps;
  const { maquinas = [], run = null, spawnar = spawn, pastaLocal = homedir() } = deps;
```

Troque a linha `const emitir = (id, parcial) => store.ingest({ ...eventoBase(id), ...parcial });` por:

```js
  /** Nome da máquina da sessão no store: null no Mac (como os hooks locais), o nome dela numa VPS. */
  const machineDe = (id) => {
    const maquina = banco.sessao(id)?.maquina;
    return maquina && maquina !== MAC_ID ? maquina : null;
  };

  /** A Máquina da sessão (src/carga.js, listaDeMaquinas); null no Mac. Lança se ela saiu dos Ajustes. */
  function maquinaDe(id) {
    const nome = machineDe(id);
    if (!nome) return null;
    const maquina = maquinas.find((m) => m.id === nome);
    if (!maquina) throw Object.assign(new Error(`a máquina ${nome} não está mais nos Ajustes`), { code: 'sem-maquina' });
    return maquina;
  }

  /** O evento vai ao store com a máquina (sem ela o store o recusa como conflito); na VPS, lê o transcript quando ele pede. */
  function ingerir(id, evento) {
    const machine = machineDe(id);
    const resultado = store.ingest(evento, { machine });
    if (machine && resultado?.wantsTranscript) lerMetaRemota(id);
    return resultado;
  }
  const emitir = (id, parcial) => ingerir(id, { ...eventoBase(id), ...parcial });

  /** id → pediram de novo durante a leitura: uma leitura por sessão de cada vez, e a última vale. */
  const lendoMeta = new Map();
  /** Título, modelo, contexto e resumo da sessão da VPS, do fim do transcript de lá (como /remote/transcript). */
  function lerMetaRemota(id) {
    if (lendoMeta.has(id)) {
      lendoMeta.set(id, true);
      return;
    }
    let maquina;
    try {
      maquina = maquinaDe(id);
    } catch {
      return; // saiu dos Ajustes: a retomada é que diz por quê
    }
    const sessao = banco.sessao(id);
    if (!maquina || !sessao) return;
    lendoMeta.set(id, false);
    run(maquina, scriptDoTranscript(sessao.cwd, id), { timeout: LEITURA_MS })
      .then((texto) => store.applyTranscript(id, maquina.id, summarizeTranscript(texto, banco.medicao(id).turnos)))
      .catch((erro) => onErro(`transcript da ${maquina.nome}`, erro))
      .finally(() => {
        const deNovo = lendoMeta.get(id);
        lendoMeta.delete(id);
        if (deNovo) lerMetaRemota(id);
      });
  }

  /** Versão do claude vista no init de cada máquina: a da VPS diferente da do Mac vai ao log (o stream-json muda). */
  const versoes = new Map();
  function conferirVersao(id, versao) {
    if (!versao) return;
    const onde = machineDe(id) ?? MAC_ID;
    versoes.set(onde, versao);
    const doMac = versoes.get(MAC_ID);
    if (onde !== MAC_ID && doMac && doMac !== versao) onErro(`claude da ${onde}`, new Error(`versão ${versao}, diferente da do Mac (${doMac})`));
  }
```

Em `desligar`, troque o bloco `if (erro) { … }` por:

```js
    if (erro) {
      onErro(`sessão do motor ${id.slice(0, 8)}`, erro);
      // Saída conhecida do ssh (127, 255) no lugar do "exited with code" do SDK.
      emitir(id, { hook_event_name: 'StopFailure', error: `o claude parou: ${viva.remoto?.motivo ?? erro.message}` });
    }
```

Em `aoReceber`, no ramo do `init`, troque `comecarTurno(id, viva);` por:

```js
      conferirVersao(id, msg.claude_code_version);
      comecarTurno(id, viva);
```

Troque a função `iniciar` inteira por:

```js
  /** Abre o processo (nova ou retomada) e confere a conta antes de qualquer pedido. Numa VPS, pelo ssh. */
  async function iniciar(id, { cwd, modelo, retomar }) {
    const maquina = maquinaDe(id);
    // A saída conhecida do ssh vira o motivo na tela (src/remoto.js, motivoDaSaida).
    const remoto = { motivo: null };
    const fila = criarFila();
    const q = query({
      prompt: fila,
      options: {
        pathToClaudeCodeExecutable: claudePath,
        // Na VPS o cwd só serve ao spawn local (uma pasta de lá daria ENOENT no Mac); a pasta de lá vai no comando.
        cwd: maquina ? pastaLocal : cwd,
        ...(maquina && {
          spawnClaudeCodeProcess: criarSpawnRemoto({ maquina, pasta: cwd, spawnar, aoSair: (motivo) => { remoto.motivo = motivo; } }),
        }),
        model: modelo,
        // Sem settingSources: valem as configurações do usuário, do projeto e locais, como no terminal.
        env: ambienteDoMotor(process.env, { pastas: [dirname(process.execPath), dirname(claudePath)] }),
        canUseTool: criarCanUseTool({ permissions, evento: (parcial) => ({ ...eventoBase(id), ...parcial }), aoPedir: (evento) => ingerir(id, evento) }),
        ...(retomar ? { resume: id } : { sessionId: id }),
      },
    });
    const viva = { q, fila, ocupada: false, interrompendo: false, encerrando: false, ultimoPedido: '', remoto };
    consumir(id, viva).catch((erro) => onErro(`sessão do motor ${id.slice(0, 8)}`, erro));
    let motivo;
    let recusa = false;
    try {
      const conta = await comLimite(q.accountInfo(), limiteConta);
      motivo = conta ? motivoForaDoPlano(conta) : 'a conta não respondeu; o painel só usa o plano';
      recusa = Boolean(motivo);
    } catch (erro) {
      motivo = `o claude não abriu: ${remoto.motivo ?? erro.message}`;
    }
    // O processo caiu enquanto a conta era conferida (o consumir já o desligou).
    if (!motivo && viva.encerrando) motivo = remoto.motivo ?? 'o claude parou ao abrir';
    if (motivo) {
      fechar(viva);
      throw Object.assign(new Error(motivo), recusa && { code: 'fora-do-plano' });
    }
    // Encerrada enquanto o processo abria (Encerrar durante o abrir ou a retomada): não fica um processo órfão.
    if (banco.sessao(id)?.encerradaEm) {
      fechar(viva);
      throw Object.assign(new Error('sessão encerrada'), { code: 'encerrada' });
    }
    vivas.set(id, viva);
    store.marcarMotor(id, { desligada: false });
    return viva;
  }
```

Troque `carregarHistorico` e `retomar` inteiras por:

```js
  /** A conversa guardada → itens: no Mac pelo SDK; na VPS, o fim do transcript de lá pelo runner. Lança se falhar. */
  async function lerHistorico(id, sessao) {
    const maquina = maquinaDe(id);
    if (!maquina) return itensDoHistorico(await getSessionMessages(id, { dir: sessao?.cwd }));
    return itensDoHistorico(mensagensDoJsonl(await run(maquina, scriptDoHistorico(sessao.cwd, id), { timeout: LEITURA_MS })));
  }

  /** A conversa guardada entra na memória uma vez (ao reabrir ou ao ler o detalhe). Se falhar, a sessão segue. */
  async function carregarHistorico(id) {
    if (conversas.has(id)) return;
    let itens;
    try {
      itens = (await lerHistorico(id, banco.sessao(id))).slice(-MAX_ITENS);
    } catch (erro) {
      onErro('conversa guardada', erro);
      itens = [{ tipo: 'aviso', texto: HISTORICO_INDISPONIVEL, em: agora() }];
    }
    if (!conversas.has(id)) conversas.set(id, { itens, seq: 0 });
  }

  /**
   * Sem tty, o claude da VPS pode seguir vivo depois de o ssh cair (no meio de uma ferramenta). Antes de retomar,
   * encerra o que sobrou dessa sessão, para não haver dois processos no mesmo transcript.
   */
  async function encerrarOrfao(id) {
    const maquina = maquinaDe(id);
    if (!maquina) return;
    await run(maquina, scriptDoPkill(id), { timeout: LEITURA_MS }).catch((erro) => onErro(`claude antigo na ${maquina.nome}`, erro));
  }

  function retomar(id) {
    if (!abrindo.has(id)) {
      const sessao = banco.sessao(id);
      const pronta = carregarHistorico(id)
        .then(() => encerrarOrfao(id))
        .then(() => iniciar(id, { cwd: sessao.cwd, modelo: sessao.modelo, retomar: true }))
        .catch((erro) => {
          // A garantia do plano recusou: a sessão encerra, não fica Desligada tentando de novo.
          if (erro.code === 'fora-do-plano') encerrarRecusada(id, erro.message);
          // Encerrada no meio da retomada: um StopFailure agora a traria de volta ao painel como erro.
          else if (!banco.sessao(id)?.encerradaEm) emitir(id, { hook_event_name: 'StopFailure', error: `não consegui retomar a sessão: ${erro.message}` });
          throw erro;
        })
        .finally(() => abrindo.delete(id));
      abrindo.set(id, pronta);
    }
    return abrindo.get(id);
  }
```

No `abrir`, troque a assinatura e o `criarSessao`:

```js
    /** Abre a sessão da demanda no modo Livre, na máquina pedida, e manda o primeiro pedido. Devolve o id; lança com o motivo. */
    async abrir({ demanda, modelo, pedido, maquina = MAC_ID }) {
      const id = gerarId();
      banco.criarSessao({ id, demandaId: demanda.id, modo: 'livre', maquina, modelo, cwd: demanda.pasta, abertaEm: agora() });
```

(O resto do `abrir` fica igual: o `SessionStart` já sai pelo `emitir`, agora com a máquina; o `semear` também.)

- [ ] **Step 5: Rodar e ver passar**

Run: `node --test test/motor.test.js`
Expected: PASS (32 testes).

- [ ] **Step 6: Commit**

```bash
git add src/motor.js test/motor.test.js
git commit -m "feat(motor): sessão na VPS pelo ssh, com a máquina em todo evento e a leitura do transcript de lá"
```

---

### Task 5: Não contar duas vezes na VPS (hooks remotos e `/remote/*`)

**Files:**
- Modify: `hooks/remoto/evento.sh`, `hooks/remoto/permissao.sh`, `hooks/remoto/transcript.sh`
- Modify: `src/remote.js`
- Test: `test/hooks-motor.test.js`, `test/remote.test.js`

- [ ] **Step 1: Escrever os testes que falham**

Em `test/hooks-motor.test.js`, troque a constante `HOOKS` e o primeiro teste por:

```js
const HOOKS = ['permissao.sh', 'enviar-evento.sh', 'esperar-mensagem.sh', 'remoto/evento.sh', 'remoto/permissao.sh', 'remoto/transcript.sh'];
```

```js
test('os hooks do painel, os do Mac e os das VPSs, saem na hora numa sessão do motor', () => {
  HOOKS.forEach((nome) => {
    const linhas = readFileSync(caminho(nome), 'utf8').split('\n');
    const primeiraDeCodigo = linhas.findIndex((linha, i) => i > 0 && linha.trim() && !linha.trimStart().startsWith('#'));
    assert.equal(linhas[primeiraDeCodigo], GUARDA, nome);
  });
});
```

No fim de `test/remote.test.js`:

```js
test('sessão do motor na VPS: /remote/hook, /remote/permission/start e /remote/transcript não contam de novo', async (t) => {
  const remote = await startRemote({ motor: { conhece: (id) => id === 'vps-s1' } });
  t.after(remote.close);
  const hook = await remote.post('/remote/hook', event('UserPromptSubmit', { prompt: 'oi' }));
  assert.equal(hook.status, 200);
  assert.deepEqual((await hook.json()).data, { ignorado: true });
  const pedido = await remote.post('/remote/permission/start', event('PermissionRequest', { tool_name: 'Bash', tool_input: { command: 'ls' } }));
  assert.equal(pedido.status, 200);
  assert.equal((await pedido.json()).data.id, undefined, 'sem id, o permissao.sh sai sem decidir');
  const transcript = await remote.post('/remote/transcript', '{"type":"custom-title","customTitle":"x"}', { ...bearer(TOKEN), 'x-painel-session': 'vps-s1' });
  assert.equal(transcript.status, 200);
  assert.deepEqual(remote.store.view().sessions, []);
  assert.deepEqual(remote.permissions.forSession('vps-s1'), []);
});
```

E em `startRemote`, troque a assinatura e a criação das rotas por:

```js
async function startRemote({ tunnel = true, limits, poll, motor } = {}) {
```

```js
  const routes = createRemoteRoutes({ gate, store, permissions, ...(limits && { limits }), ...(poll && { poll }), ...(motor && { motor }) });
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `node --test test/hooks-motor.test.js test/remote.test.js`
Expected: FAIL: `remoto/evento.sh` sem a guarda, e o `/remote/hook` cria a sessão.

- [ ] **Step 3: Implementar a guarda nos três hooks remotos**

Em cada um de `hooks/remoto/evento.sh`, `hooks/remoto/permissao.sh` e `hooks/remoto/transcript.sh`, acrescente, como primeira linha de código (logo depois do bloco de comentários do topo, antes de qualquer `CONF=`/`SID=`):

```sh
[ -n "$PAINEL_MOTOR" ] && exit 0
```

e uma linha no fim do comentário do topo de cada um:

```sh
# Sessão aberta pelo motor do painel (pelo ssh): ele já manda os eventos e os pedidos dela; aqui sai na hora.
```

- [ ] **Step 4: Implementar em `src/remote.js`**

Na assinatura de `createRemoteRoutes`, acrescente `motor`:

```js
export function createRemoteRoutes({
  gate, store, permissions, limits = REMOTE_LIMITS, log = () => {}, isTunnel = () => false, poll = {}, motor = { conhece: () => false },
}) {
```

Logo depois de `const POLL_ID = …` (fora da função) nada muda. Dentro de `createRemoteRoutes`, antes de `async function startPermission`, acrescente:

```js
  /** Sessão do motor (src/motor.js): ele manda os eventos dela; um hook antigo na VPS não conta de novo (como /hook). */
  const ignorar = (res) => sendJson(res, 200, { success: true, data: { ignorado: true } });
```

Em `startPermission` e em `hook`, logo depois da validação do `session_id` (antes do `store.ingest`), acrescente:

```js
    if (motor.conhece(event.session_id)) return ignorar(res);
```

Em `transcript`, logo depois da validação do `X-Painel-Session` (antes do `readBody`), acrescente:

```js
    if (motor.conhece(id)) {
      req.resume();
      return ignorar(res);
    }
```

E atualize o JSDoc logo acima de `createRemoteRoutes`:

```js
/**
 * Rotas /remote/hook, /remote/permission/start e /remote/permission/:id (a permissão em fatias) e /remote/transcript.
 * `handle` devolve false quando o caminho não é dela.
 * isTunnel(req): o pedido entrou pela porta do Túnel. motor.conhece(id): a sessão é do motor (ignorada aqui).
 */
```

- [ ] **Step 5: Rodar e ver passar**

Run: `node --test test/hooks-motor.test.js test/remote.test.js test/remote-hooks.test.js`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add hooks/remoto/evento.sh hooks/remoto/permissao.sh hooks/remoto/transcript.sh src/remote.js test/hooks-motor.test.js test/remote.test.js
git commit -m "feat(remoto): hooks e rotas da VPS ignoram as sessões do motor"
```

---

### Task 6: Ligar no servidor e `machine && !motor` no resto do painel

**Files:**
- Modify: `src/server.js`
- Modify: `public/detail-chat.js`, `public/session-actions.js`, `public/comando.js`
- Test: `test/comando.test.js`

- [ ] **Step 1: Escrever o teste que falha**

Em `test/comando.test.js`, no teste `ações pelas chaves dos Ajustes: …`, troque o título por `'ações pelas chaves dos Ajustes: Nova demanda filha só com "abrir sessões", numa Sessão viva deste Mac ou do motor'` e acrescente antes do fim:

```js
  const doMotorNaVps = { ...viva, machine: 'vps-dev', motor: true };
  assert.deepEqual(resumo(acoesDaSessao(doMotorNaVps, { launch: true })).at(-1), ['Nova demanda filha', { tipo: 'nova', paiId: 'm' }]);
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `node --test test/comando.test.js`
Expected: FAIL (a sessão com `machine` não oferece a filha).

- [ ] **Step 3: Front: a sessão do motor conversa e tem filha em qualquer máquina**

`public/comando.js:93-94`:

```js
    // Como o "+ Demanda filha" do detalhe: chave "abrir sessões", Sessão viva, deste Mac ou do motor (em qualquer máquina).
    features.launch === true && viva && (!sessao.machine || sessao.motor) && {
```

`public/session-actions.js:197`:

```js
      // A sessão de fora de outra máquina o painel só olha; a do motor ele conduz em qualquer máquina.
      const local = !current.machine || current.motor === true;
```

`public/detail-chat.js:93`:

```js
    // Sessão de outra máquina vinda pelos hooks não recebe mensagem; a do motor recebe em qualquer máquina.
    state = data.machine && !data.motor ? 'remote' : data.chat ?? 'none';
```

- [ ] **Step 4: Servidor: o runner da Carga antes do motor e as deps novas**

Em `src/server.js`, **mova** as duas linhas da Carga (hoje logo abaixo do comentário `/** Carga das Máquinas (ADR 0003)… */`, por volta da linha 235):

```js
const cargaRun = createRunner({ controlDir: join(DATA_DIR, 'ssh') });
const carga = createCarga({ maquinas: listaDeMaquinas(config.maquinas), run: cargaRun, onError: logError });
```

para logo **antes** do comentário `/** Banco do painel (demandas, …) */` do `ligarMotor`, com o comentário:

```js
/**
 * Carga das Máquinas (ADR 0003): o Mac e as VPSs da lista `maquinas`, lidos por SSH. Sobe antes do motor: o runner
 * também lê o transcript e encerra o claude que sobrou das sessões do motor nas VPSs.
 */
```

(O `cargaRoutes` fica onde está, com o comentário antigo.)

Troque a chamada do `ligarMotor` por:

```js
const { banco, motor } = await ligarMotor({
  arquivo: join(DATA_DIR, 'painel.db'),
  claudePath: claudeBin,
  permissions,
  store,
  transcriptOf,
  maquinas: carga.maquinas,
  run: cargaRun,
  // O cwd do query das sessões de VPS: uma pasta do Mac (a de lá vai no comando do ssh).
  pastaLocal: DATA_DIR,
  onErro: logError,
});
```

No `createRemoteRoutes`, acrescente `motor,` logo depois de `permissions,`.

Em `withParent` e `withPanelFlags`, troque a primeira linha de cada uma (`if (session.machine) return session;`) por:

```js
  // Sessão de fora de outra máquina: o painel só olha. A do motor numa VPS tem mãe e arquivar como as do Mac.
  if (session.machine && !session.motor) return session;
```

- [ ] **Step 5: Rodar os testes**

Run: `npm test`
Expected: PASS.

- [ ] **Step 6: Conferir que o servidor sobe**

```bash
PAINEL_DIR="$(mktemp -d)" PAINEL_PORT=7790 PAINEL_CARGA=0 PAINEL_DESCOBRIR=0 node src/server.js &
sleep 2; curl -s http://127.0.0.1:7790/health; kill %1
```

Expected: a linha `ouvindo em http://127.0.0.1:7790` e o `/health` respondendo, sem erro de `ReferenceError`.

- [ ] **Step 7: Commit**

```bash
git add src/server.js public/detail-chat.js public/session-actions.js public/comando.js test/comando.test.js
git commit -m "feat(motor): servidor liga as VPSs no motor; a sessão do motor conversa e tem filha em qualquer máquina"
```

---

### Task 7: Pastas vistas por máquina (`pasta_vista`, `/api/projects`, `/api/demandas` com `maquina`)

**Files:**
- Modify: `src/banco.js`, `src/actions.js`, `src/server.js`
- Create: `src/escolha-maquina.js` (só `maquinasDaEscolha` nesta task)
- Test: `test/banco.test.js`, `test/actions.test.js`, `test/escolha-maquina.test.js`

A janela Nova demanda lê `/api/projects` no formato antigo até a Task 12: entre a 7 e a 12 ela fica sem projetos. Não publique o branch nesse meio.

- [ ] **Step 1: Escrever os testes que falham**

No fim de `test/banco.test.js`:

```js
test('pastas vistas: uma linha por máquina e caminho, a vista mais nova primeiro (uma vista velha não volta a data)', () => {
  const banco = createBanco({ arquivo: ':memory:' });
  banco.verPasta({ maquina: 'mac', caminho: '/u/dev/loja', nome: 'loja', vistaEm: 10 });
  banco.verPasta({ maquina: 'vps-dev', caminho: '/home/dev/projects/loja', nome: 'loja', vistaEm: 20 });
  banco.verPasta({ maquina: 'mac', caminho: '/u/dev/loja', nome: 'loja', vistaEm: 30 });
  banco.verPasta({ maquina: 'mac', caminho: '/u/dev/loja', nome: 'loja', vistaEm: 5 });
  assert.deepEqual(banco.pastasVistas(), [
    { maquina: 'mac', caminho: '/u/dev/loja', nome: 'loja', vistaEm: 30 },
    { maquina: 'vps-dev', caminho: '/home/dev/projects/loja', nome: 'loja', vistaEm: 20 },
  ]);
});
```

Crie `test/escolha-maquina.test.js`:

```js
// test/escolha-maquina.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { maquinasDaEscolha } from '../src/escolha-maquina.js';

test('maquinasDaEscolha: o Mac e as VPSs cujo nome também vale nas sessões remotas ([a-z0-9-])', () => {
  const maquinas = [
    { id: 'mac', nome: 'Mac', tipo: 'mac' },
    { id: 'vps-dev', nome: 'vps-dev', tipo: 'linux', ssh: 'vps-dev' },
    { id: 'VPS_Velha', nome: 'VPS_Velha', tipo: 'linux', ssh: 'velha' },
    { id: 'vps.2', nome: 'vps.2', tipo: 'linux', ssh: 'vps2' },
  ];
  assert.deepEqual(maquinasDaEscolha(maquinas).map((m) => m.id), ['mac', 'vps-dev']);
});
```

Em `test/actions.test.js`, troque o import de `knownProjects` por:

```js
import { basename, join } from 'node:path';
import { createActionRoutes, knownProjects, pastaVistaDe } from '../src/actions.js';
```

(e tire `join` do `import { join } from 'node:path';` de antes). Logo abaixo de `const PROJECT = …`:

```js
const NOME = basename(PROJECT);
const NA_VPS = `/home/dev/projects/${NOME}`;
const VISTAS = Object.freeze([
  { maquina: 'mac', caminho: PROJECT, nome: NOME, vistaEm: 2 },
  { maquina: 'vps-dev', caminho: NA_VPS, nome: NOME, vistaEm: 1 },
]);
```

No `setup`: a assinatura ganha `vistas = VISTAS`; `sessions` ganha a sessão do motor na VPS:

```js
    mv: { id: 'mv', cwd: NA_VPS, status: 'idle', machine: 'vps-dev', motor: true },
```

o `abrir` falso guarda a máquina:

```js
    abrir: async ({ demanda, modelo, pedido, maquina }) => {
      if (falhaDoMotor) throw Object.assign(new Error(falhaDoMotor.message), { code: falhaDoMotor.code });
      calls.push(['abrir', { pasta: demanda.pasta, titulo: demanda.titulo, modelo, pedido, maquina }]);
```

e o `createActionRoutes` recebe:

```js
    pastasVistas: () => vistas,
    maquinas: () => ['mac', 'vps-dev'],
```

O `return` do `setup` ganha um `get`:

```js
  const get = async (path) => {
    const response = await fetch(base + path, { headers: { Authorization: `Bearer ${TOKEN}` } });
    return { status: response.status, body: await response.json().catch(() => null) };
  };
  return { post, get, close, calls, ended, demandas, errors, panel, chat, vigia, base, features: () => current };
```

Troque o teste `knownProjects: pastas das sessões deste Mac, worktree vira o repositório` por:

```js
test('knownProjects: casa as máquinas pelo nome da pasta; vale a vista mais nova de cada máquina; máquina fora da escolha sai', () => {
  const projects = knownProjects([
    { maquina: 'vps-dev', caminho: '/home/dev/projects/site', nome: 'site', vistaEm: 40 },
    { maquina: 'mac', caminho: '/u/dev/site', nome: 'site', vistaEm: 30 },
    { maquina: 'mac', caminho: '/u/velho/site', nome: 'site', vistaEm: 20 },
    { maquina: 'mac', caminho: '/u/dev/api', nome: 'api', vistaEm: 10 },
    { maquina: 'vps-antiga', caminho: '/srv/x', nome: 'x', vistaEm: 5 },
  ], ['mac', 'vps-dev']);
  assert.deepEqual(projects, [
    { nome: 'api', pastas: { mac: '/u/dev/api' } },
    { nome: 'site', pastas: { mac: '/u/dev/site', 'vps-dev': '/home/dev/projects/site' } },
  ]);
});

test('pastaVistaDe: a sessão que ganhou pasta agora vira a raiz do projeto naquela máquina', () => {
  assert.deepEqual(pastaVistaDe(undefined, { cwd: '/u/dev/site/.claude/worktrees/x' }, 7), { maquina: 'mac', caminho: '/u/dev/site', nome: 'site', vistaEm: 7 });
  assert.equal(pastaVistaDe(undefined, { cwd: '/home/dev/projects/site', machine: 'vps-dev' }, 7).maquina, 'vps-dev');
  assert.equal(pastaVistaDe({ cwd: '/u/dev/site' }, { cwd: '/u/dev/site', status: 'idle' }, 7), null);
  assert.equal(pastaVistaDe({ cwd: '/u/dev/site' }, undefined, 7), null);
  assert.equal(pastaVistaDe(undefined, { id: 'sem-pasta' }, 7), null);
});

test('GET /api/projects: os projetos por nome, com a pasta de cada máquina', async () => {
  const app = await setup({ features: { launch: true } });
  try {
    const { status, body } = await app.get('/api/projects');
    assert.equal(status, 200);
    assert.deepEqual(body.data.projects, [{ nome: NOME, pastas: { mac: PROJECT, 'vps-dev': NA_VPS } }]);
  } finally {
    await app.close();
  }
});

test('Nova demanda numa VPS: a pasta tem de ser uma das vistas naquela máquina; a filha abre na máquina da mãe', async () => {
  const app = await setup({ features: { launch: true } });
  try {
    assert.equal((await app.post('/api/demandas', { titulo: 'T', pasta: PROJECT, pedido: 'x', maquina: 'vps-dev' })).status, 400);
    const semMaquina = await app.post('/api/demandas', { titulo: 'T', pasta: NA_VPS, pedido: 'x', maquina: 'vps-x' });
    assert.deepEqual([semMaquina.status, semMaquina.body.error], [400, 'escolha uma máquina da lista']);
    assert.equal((await app.post('/api/demandas', { titulo: 'T', pasta: NA_VPS, pedido: 'x', maquina: 'vps-dev' })).status, 200);
    assert.equal((await app.post('/api/demandas', { titulo: 'Filha', parentId: 'mv', pedido: 'x' })).status, 200);
    assert.equal((await app.post('/api/demandas', { titulo: 'Filha', parentId: 's1', pedido: 'x', maquina: 'vps-dev' })).status, 200);
    assert.deepEqual(app.calls.map(([, a]) => [a.maquina, a.pasta]), [['vps-dev', NA_VPS], ['vps-dev', NA_VPS], ['mac', PROJECT]]);
  } finally {
    await app.close();
  }
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `node --test test/banco.test.js test/escolha-maquina.test.js test/actions.test.js`
Expected: FAIL (`verPasta`, `maquinasDaEscolha` e `pastaVistaDe` não existem).

- [ ] **Step 3: Banco: migração 2 e as duas funções**

Em `src/banco.js`, acrescente o segundo item no fim de `MIGRACOES` (depois do template string que já existe):

```js
  // 2: pastas de projeto que o painel viu em cada máquina (Nova demanda; o store esquece as sessões encerradas).
  `CREATE TABLE pasta_vista (
     maquina TEXT NOT NULL, caminho TEXT NOT NULL, nome TEXT NOT NULL, vista_em INTEGER NOT NULL,
     PRIMARY KEY (maquina, caminho));`,
```

Logo depois de `const insereModelo = …`:

```js
  const vePasta = db.prepare(`INSERT INTO pasta_vista (maquina, caminho, nome, vista_em) VALUES (?, ?, ?, ?)
    ON CONFLICT (maquina, caminho) DO UPDATE SET nome = excluded.nome, vista_em = MAX(vista_em, excluded.vista_em)`);
  const listaPastas = db.prepare('SELECT maquina, caminho, nome, vista_em AS vistaEm FROM pasta_vista ORDER BY vista_em DESC, caminho');
```

No objeto devolvido, antes de `fechar`:

```js
    /** Uma pasta de projeto vista numa máquina; a vista mais nova vale. */
    verPasta({ maquina, caminho, nome, vistaEm }) {
      vePasta.run(maquina, caminho, nome, vistaEm);
    },
    /** As pastas vistas, da mais nova para a mais velha. */
    pastasVistas: () => listaPastas.all().map(plano),
```

- [ ] **Step 4: `src/escolha-maquina.js` com `maquinasDaEscolha`**

```js
// src/escolha-maquina.js
// Escolha da máquina da Nova demanda (spec do PR 2, 3.6). Funções puras sobre as pastas vistas, a rede do projeto,
// as sessões vivas e o nível da Carga; a rota (src/escolha-rotas.js) junta os dados.
import { MAC_ID } from './config.js';
import { MACHINE_NAME } from './remote.js';

/**
 * As Máquinas da Carga (src/carga.js, listaDeMaquinas) que entram na escolha: o Mac e as VPSs cujo nome também
 * vale nas sessões remotas. MAQUINA_NOME (Carga) e MACHINE_NAME (hooks remotos) só coincidem por convenção.
 */
export const maquinasDaEscolha = (maquinas) => maquinas.filter((m) => m.id === MAC_ID || MACHINE_NAME.test(m.id));
```

- [ ] **Step 5: `src/actions.js`**

Imports:

```js
import { FEATURE_KEYS, MAC_ID } from './config.js';
```

Troque `knownProjects` inteira por:

```js
/**
 * Pastas vistas (tabela pasta_vista, da mais nova para a mais velha) → projetos casados pelo nome da pasta:
 * [{ nome, pastas: { mac: '/u/dev/loja', 'vps-dev': '/home/dev/projects/loja' } }]. Vale a pasta vista por último
 * em cada máquina; máquina fora de `maquinas` (saiu dos Ajustes) não entra.
 */
export function knownProjects(linhas, maquinas) {
  const projetos = new Map();
  linhas.filter((linha) => maquinas.includes(linha.maquina)).forEach(({ maquina, caminho, nome }) => {
    const pastas = projetos.get(nome) ?? {};
    if (!pastas[maquina]) projetos.set(nome, { ...pastas, [maquina]: caminho });
  });
  return [...projetos].map(([nome, pastas]) => ({ nome, pastas })).sort((a, b) => a.nome.localeCompare(b.nome));
}

/** Sessão que ganhou pasta agora (nova, ou o cwd mudou) → a raiz do projeto naquela máquina; senão null. */
export function pastaVistaDe(antes, depois, agora) {
  if (!depois?.cwd || antes?.cwd === depois.cwd) return null;
  const caminho = projectRoot(depois.cwd);
  return caminho ? { maquina: depois.machine ?? MAC_ID, caminho, nome: projectOf(caminho), vistaEm: agora } : null;
}
```

Em `createActionRoutes`, acrescente às deps desestruturadas `pastasVistas, maquinas` e, logo abaixo de `forbidden`:

```js
  /** pastasVistas(): as linhas de pasta_vista; maquinas(): os ids da escolha (src/escolha-maquina.js). */
  const projetos = () => knownProjects(pastasVistas(), maquinas());
```

Troque o começo de `handleDemanda` até o fim do `try/catch` do `pedidoDeDemanda` por:

```js
  /**
   * Nova demanda: cria a demanda (modo Livre) e abre a sessão pelo motor, na máquina pedida (sem `maquina`, o Mac).
   * A pasta tem de ser uma das vistas naquela máquina. A filha abre na máquina e na pasta da mãe.
   * A vigia liga na hora: o id já existe.
   */
  async function handleDemanda(req, res) {
    if (!isOn('launch')) return forbidden(res);
    const body = await readJson(req, res);
    if (!body) return undefined;
    const parentId = typeof body.parentId === 'string' && SESSION_ID.test(body.parentId) ? body.parentId : null;
    const parent = parentId ? store.get(parentId) : null;
    // Mãe de outra máquina vinda pelos hooks o painel só olha; a do motor numa VPS pode ter filha.
    if (body.parentId && (!parent || (parent.machine && !parent.motor))) return sendJson(res, 404, { success: false, error: 'sessão mãe não encontrada' });
    const maquina = parent ? (parent.machine ?? MAC_ID) : (body.maquina ?? MAC_ID);
    if (!maquinas().includes(maquina)) return sendJson(res, 400, { success: false, error: 'escolha uma máquina da lista' });
    let pedido;
    try {
      const pasta = parent ? projectRoot(parent.cwd) : body.pasta;
      const pastas = pastasVistas().filter((linha) => linha.maquina === maquina).map((linha) => linha.caminho);
      pedido = pedidoDeDemanda({ ...body, pasta }, pastas);
    } catch (error) {
      return sendJson(res, 400, { success: false, error: error.message });
    }
```

(`maquinas().includes` recusa qualquer coisa que não seja um dos ids, inclusive o que não for texto.) Mais abaixo, troque a abertura e o log:

```js
      const sessionId = await motor.abrir({ demanda, modelo: pedido.modelo, pedido: pedido.pedido, maquina });
```

```js
      log(`demanda aberta pelo painel: ${demanda.id.slice(0, 8)} (sessão ${sessionId.slice(0, 8)}, ${pedido.modelo}, ${maquina})`);
```

No `handle`, troque a resposta de `/api/projects`:

```js
        else sendJson(res, 200, { success: true, data: { projects: projetos(), canLaunch: motor.disponivel() } });
```

- [ ] **Step 6: Servidor: guardar as pastas vistas**

Em `src/server.js`, imports:

```js
import { createActionRoutes, pastaVistaDe } from './actions.js';
import { maquinasDaEscolha } from './escolha-maquina.js';
```

Logo antes de `const store = createStore({`:

```js
/**
 * Pastas de projeto vistas (src/actions.js, pastaVistaDe). O store relata as sessões carregadas num microtask,
 * antes de o banco existir (durante o await do ligarMotor): até lá não guarda; depois semeia com store.all().
 */
let guardarPasta = () => {};
```

e o `onSessionChange` do store passa a:

```js
  onSessionChange: (before, after, event) => {
    vigia.observe(before, after, event);
    guardarPasta(before, after);
  },
```

Logo depois do `ligarMotor` (o que a Task 6 deixou):

```js
if (banco) {
  guardarPasta = (antes, depois) => {
    const vista = pastaVistaDe(antes, depois, Date.now());
    if (vista) banco.verPasta(vista);
  };
  store.all().forEach((sessao) => guardarPasta(undefined, sessao));
}
```

(Um erro do `verPasta` cai no `try/catch` do `report` do store, que o leva ao log.) No `createActionRoutes`, acrescente:

```js
  pastasVistas: () => banco?.pastasVistas() ?? [],
  maquinas: () => maquinasDaEscolha(carga.maquinas).map((m) => m.id),
```

- [ ] **Step 7: Rodar e ver passar**

Run: `node --test test/banco.test.js test/escolha-maquina.test.js test/actions.test.js && npm test`
Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add src/banco.js src/actions.js src/server.js src/escolha-maquina.js test/banco.test.js test/actions.test.js test/escolha-maquina.test.js
git commit -m "feat(projetos): pastas vistas por máquina no banco; /api/projects e /api/demandas com a máquina"
```

---

### Task 8: Os três Ajustes da escolha (`src/config.js`)

**Files:**
- Modify: `src/config.js`
- Test: `test/config-escolha.test.js` (novo)

- [ ] **Step 1: Escrever os testes que falham**

```js
// test/config-escolha.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'painel-escolha-'));
process.env.PAINEL_DIR = dir;
const { CONFIG_FILE, PADROES_DE_PARTIDA, hostDeTeste, loadConfig, normalizeEscolha, saveEscolha } = await import('../src/config.js');

test('padrões de rede: sem a chave, os de partida; lista vazia fica vazia; entrada inválida sai; palavras em minúsculas', () => {
  assert.deepEqual(normalizeEscolha({}).padroesDeRede, PADROES_DE_PARTIDA);
  assert.deepEqual(PADROES_DE_PARTIDA, [{ padrao: 'oabrj', rede: 'oab-vpn' }, { padrao: 'onebeat|jaguar|hering', rede: 'onebeat-vpn' }]);
  assert.deepEqual(normalizeEscolha({ padroesDeRede: [] }).padroesDeRede, []);
  assert.deepEqual(normalizeEscolha({ padroesDeRede: [
    { padrao: ' OABRJ | Convenios ', rede: 'oab-vpn' },
    { padrao: 'oab.*', rede: 'x' },
    { padrao: 'a||b', rede: 'x' },
    { padrao: 'loja', rede: 'rede com espaço' },
    'nada',
  ] }).padroesDeRede, [{ padrao: 'oabrj|convenios', rede: 'oab-vpn' }]);
});

test('teste de rede: só nome DNS ou IPv4 com porta de 1 a 65535; internet nunca é testada', () => {
  assert.deepEqual(hostDeTeste('db.hml.exemplo.org:3306'), { host: 'db.hml.exemplo.org', porta: 3306 });
  assert.deepEqual(hostDeTeste(' 10.0.0.5:22 '), { host: '10.0.0.5', porta: 22 });
  for (const ruim of ['db:0', 'db:65536', 'db', ':22', 'db;rm -rf ~:22', '$(id):22', "db'x:22", '-db:22', 'db:22x', 42, null]) {
    assert.equal(hostDeTeste(ruim), null, String(ruim));
  }
  const testes = { 'oab-vpn': ' db.oab:3306 ', internet: 'x.com:443', 'onebeat-vpn': 'nada', 'rede ruim': 'a:1' };
  assert.deepEqual(normalizeEscolha({ testesDeRede: testes }).testesDeRede, { 'oab-vpn': 'db.oab:3306' });
});

test('limite de sessões: inteiro de 1 a 50 por nome de máquina', () => {
  const limites = { mac: 4, 'vps-dev': 6, zero: 0, muito: 51, meio: 2.5, texto: '3', '-x': 3 };
  assert.deepEqual(normalizeEscolha({ limiteDeSessoes: limites }).limiteDeSessoes, { mac: 4, 'vps-dev': 6 });
});

test('saveEscolha grava só as três chaves, sem mexer no resto, e o loadConfig as lê de volta', () => {
  const { token } = loadConfig();
  const salvo = saveEscolha({
    padroesDeRede: [{ padrao: 'loja', rede: 'loja-vpn' }],
    testesDeRede: { 'loja-vpn': 'db.loja:5432' },
    limiteDeSessoes: { mac: 3 },
    token: 'nao-pode',
  });
  assert.deepEqual(salvo.limiteDeSessoes, { mac: 3 });
  const gravado = JSON.parse(readFileSync(CONFIG_FILE, 'utf8'));
  assert.equal(gravado.token, token);
  assert.deepEqual(gravado.padroesDeRede, [{ padrao: 'loja', rede: 'loja-vpn' }]);
  assert.deepEqual(loadConfig().escolha.testesDeRede, { 'loja-vpn': 'db.loja:5432' });
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `node --test test/config-escolha.test.js`
Expected: FAIL (`normalizeEscolha` não existe).

- [ ] **Step 3: Implementar em `src/config.js`**

Logo depois de `export const MAC_ID = 'mac';`:

```js
/** A rede de quem não casa com nenhum padrão: não é testada e conta como alcançável. */
export const INTERNET = 'internet';
/** Padrões de partida da rede de cada projeto (spec do PR 2, 3.7). */
export const PADROES_DE_PARTIDA = Object.freeze([
  Object.freeze({ padrao: 'oabrj', rede: 'oab-vpn' }),
  Object.freeze({ padrao: 'onebeat|jaguar|hering', rede: 'onebeat-vpn' }),
]);
const REDE_NOME = /^[\w-]{1,40}$/;
/** Uma palavra do padrão casa com um trecho inteiro do caminho, cortado em / - _ e . (src/redes.js). */
const PALAVRA = /^[a-z0-9]{1,40}$/;
const MAX_PADROES = 20;
const LIMITE_MAX = 50;
// Nome DNS ou IPv4. O host vai para um script de shell (src/redes.js): nada além de letras, números, - e .
const HOST = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/i;

const objeto = (raw) => (raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {});

/** "host:porta" → { host, porta }; null se não for um nome DNS ou IPv4 com porta de 1 a 65535. */
export function hostDeTeste(valor) {
  const partes = typeof valor === 'string' ? valor.trim().match(/^([^:\s]{1,253}):(\d{1,5})$/) : null;
  if (!partes || !HOST.test(partes[1])) return null;
  const porta = Number(partes[2]);
  return porta >= 1 && porta <= 65535 ? { host: partes[1], porta } : null;
}

function normalizePadrao(entrada) {
  if (!entrada || typeof entrada.padrao !== 'string' || !REDE_NOME.test(entrada.rede ?? '')) return null;
  const palavras = entrada.padrao.split('|').map((palavra) => palavra.trim().toLowerCase());
  return palavras.every((palavra) => PALAVRA.test(palavra)) ? Object.freeze({ padrao: palavras.join('|'), rede: entrada.rede }) : null;
}

/** `padroesDeRede` do config.json; sem a chave (nunca gravada), os de partida. */
export function normalizePadroesDeRede(raw) {
  if (raw === undefined) return PADROES_DE_PARTIDA;
  return Object.freeze((Array.isArray(raw) ? raw : []).map(normalizePadrao).filter(Boolean).slice(0, MAX_PADROES));
}

/** `testesDeRede`: { rede: 'host:porta' }, só os válidos; internet nunca é testada. */
export function normalizeTestesDeRede(raw) {
  return Object.freeze(Object.fromEntries(Object.entries(objeto(raw)).flatMap(([rede, valor]) => {
    const alvo = rede !== INTERNET && REDE_NOME.test(rede) ? hostDeTeste(valor) : null;
    return alvo ? [[rede, `${alvo.host}:${alvo.porta}`]] : [];
  })));
}

/** `limiteDeSessoes`: { máquina: 1–50 }; máquina sem valor usa o padrão da escolha (src/escolha-maquina.js). */
export function normalizeLimiteDeSessoes(raw) {
  return Object.freeze(Object.fromEntries(Object.entries(objeto(raw))
    .filter(([maquina, limite]) => MAQUINA_NOME.test(maquina) && Number.isInteger(limite) && limite >= 1 && limite <= LIMITE_MAX)));
}

/** As três chaves da escolha da máquina, validadas (entrada inválida é descartada, como `maquinas`). */
export function normalizeEscolha(raw) {
  const fonte = objeto(raw);
  return Object.freeze({
    padroesDeRede: normalizePadroesDeRede(fonte.padroesDeRede),
    testesDeRede: normalizeTestesDeRede(fonte.testesDeRede),
    limiteDeSessoes: normalizeLimiteDeSessoes(fonte.limiteDeSessoes),
  });
}
```

No `return` do `loadConfig`, depois de `maquinas: …`:

```js
    escolha: normalizeEscolha(config),
```

Depois de `saveFeatures`:

```js
/** Grava os Ajustes da escolha da máquina (só as três chaves, validadas) e devolve o que ficou valendo. */
export function saveEscolha(escolha) {
  const next = normalizeEscolha(escolha);
  const stored = readStored();
  writeStored({ ...stored, ...next });
  return next;
}
```

- [ ] **Step 4: Rodar e ver passar**

Run: `node --test test/config-escolha.test.js test/carga.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/config.js test/config-escolha.test.js
git commit -m "feat(config): padrões de rede, testes de rede e limite de sessões, validados na leitura"
```

---

### Task 9: Rede do projeto e teste TCP (`src/redes.js`)

**Files:**
- Create: `src/redes.js`
- Test: `test/redes.test.js` (novo)

- [ ] **Step 1: Escrever os testes que falham**

```js
// test/redes.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createServer } from 'node:net';
import { promisify } from 'node:util';
import { PADROES_DE_PARTIDA } from '../src/config.js';
import { createTesteDeRede, lerTeste, redeDoProjeto, scriptDoTeste } from '../src/redes.js';

const MAC = Object.freeze({ id: 'mac', nome: 'Mac', tipo: 'mac' });
const VPS = Object.freeze({ id: 'vps-dev', nome: 'vps-dev', tipo: 'linux', ssh: 'vps-dev' });

test('redeDoProjeto: a palavra casa com um trecho inteiro de qualquer pasta do projeto; sem padrão, internet', () => {
  const oab = ['/u/dev/gflex/oabrj/oabrj-convenios', '/home/dev/projects/oabrj-convenios'];
  assert.deepEqual(redeDoProjeto(oab, PADROES_DE_PARTIDA), { rede: 'oab-vpn', padrao: 'oabrj' });
  // Plano na VPS, herda a rede do caminho do Mac.
  const onebeat = ['/home/dev/projects/system-view-api', '/u/dev/gflex/onebeat/system-view-api'];
  assert.deepEqual(redeDoProjeto(onebeat, PADROES_DE_PARTIDA), { rede: 'onebeat-vpn', padrao: 'onebeat|jaguar|hering' });
  assert.equal(redeDoProjeto(['/u/dev/Hering_Jaguar.plus'], PADROES_DE_PARTIDA).rede, 'onebeat-vpn');
  assert.deepEqual(redeDoProjeto(['/u/dev/smithering'], PADROES_DE_PARTIDA), { rede: 'internet', padrao: null });
  assert.deepEqual(redeDoProjeto(['/u/dev/oabrj'], []), { rede: 'internet', padrao: null });
});

test('scriptDoTeste: nc -G no Mac, /dev/tcp no Linux, todas as redes ao mesmo tempo; lerTeste lê o que ele imprime', () => {
  const testes = { 'oab-vpn': 'db.oab:3306', 'onebeat-vpn': '10.0.0.5:5432' };
  const doMac = scriptDoTeste('mac', testes);
  assert.match(doMac, /^\( nc -z -G 2 db\.oab 3306 >\/dev\/null 2>&1 && echo 'oab-vpn ok' \|\| echo 'oab-vpn falha' \) &$/m);
  assert.match(scriptDoTeste('linux', testes), /^\( timeout 2 bash -c '<\/dev\/tcp\/10\.0\.0\.5\/5432' >\/dev\/null 2>&1 && echo 'onebeat-vpn ok'/m);
  assert.equal(doMac.split('\n').at(-1), 'wait');
  assert.equal(scriptDoTeste('mac', { ruim: '$(id):22' }), 'wait', 'host inválido não chega ao shell');
  assert.deepEqual(lerTeste('oab-vpn ok\nlixo\nonebeat-vpn falha\n'), { 'oab-vpn': 'alcanca', 'onebeat-vpn': 'nao-alcanca' });
});

test('o script do Mac roda de verdade: porta aberta alcança, porta fechada não', { skip: process.platform !== 'darwin' }, async () => {
  const aberto = createServer().listen(0, '127.0.0.1');
  const fechado = createServer().listen(0, '127.0.0.1');
  await Promise.all([aberto, fechado].map((s) => new Promise((resolve) => { s.once('listening', resolve); })));
  const portaFechada = fechado.address().port;
  await new Promise((resolve) => { fechado.close(resolve); });
  try {
    const script = scriptDoTeste('mac', { aberta: `127.0.0.1:${aberto.address().port}`, fechada: `127.0.0.1:${portaFechada}` });
    const { stdout } = await promisify(execFile)('/bin/sh', ['-c', script]);
    assert.deepEqual(lerTeste(stdout), { aberta: 'alcanca', fechada: 'nao-alcanca' });
  } finally {
    aberto.close();
  }
});

test('createTesteDeRede: estado por máquina e rede; internet alcança; sem host, não testada; runner caído vira não testada, com um erro por queda', async () => {
  const erros = [];
  const scripts = [];
  let vpsCaiu = false;
  const run = async (maquina, script) => {
    scripts.push([maquina.id, script]);
    if (maquina.id === 'vps-dev' && vpsCaiu) throw new Error('ssh: connect timed out');
    return maquina.id === 'mac' ? 'oab-vpn falha\n' : 'oab-vpn ok\n';
  };
  const testes = { 'oab-vpn': 'db.oab:3306' };
  const redes = createTesteDeRede({ maquinas: [MAC, VPS], run, testes: () => testes, agora: () => 99, onErro: (contexto, erro) => erros.push(`${contexto}: ${erro.message}`) });
  assert.equal(redes.estado('mac', 'oab-vpn'), 'nao-testada');
  await redes.rodada();
  assert.match(scripts.find(([id]) => id === 'mac')[1], /nc -z -G 2 db\.oab 3306/);
  assert.match(scripts.find(([id]) => id === 'vps-dev')[1], /\/dev\/tcp\/db\.oab\/3306/);
  assert.equal(redes.estado('mac', 'oab-vpn'), 'nao-alcanca');
  assert.equal(redes.estado('vps-dev', 'oab-vpn'), 'alcanca');
  assert.equal(redes.estado('mac', 'internet'), 'alcanca');
  assert.equal(redes.estado('mac', 'onebeat-vpn'), 'nao-testada');
  assert.deepEqual(redes.view(), { testadoEm: 99, redes: { 'oab-vpn': { mac: 'nao-alcanca', 'vps-dev': 'alcanca' } } });
  vpsCaiu = true;
  await redes.rodada();
  await redes.rodada();
  assert.equal(redes.estado('vps-dev', 'oab-vpn'), 'nao-testada');
  assert.deepEqual(erros, ['teste de rede da vps-dev: ssh: connect timed out']);
});

test('createTesteDeRede: sem nenhum host, não roda nada', async () => {
  let rodou = false;
  const redes = createTesteDeRede({ maquinas: [MAC], run: async () => { rodou = true; return ''; }, testes: () => ({}) });
  await redes.rodada();
  assert.equal(rodou, false);
  assert.deepEqual(redes.view().redes, {});
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `node --test test/redes.test.js`
Expected: FAIL (`src/redes.js` não existe).

- [ ] **Step 3: Implementar `src/redes.js`**

```js
// src/redes.js
// Rede de cada projeto (spec do PR 2, 3.5): um padrão do caminho diz a rede, e um teste TCP de 2 s, rodado em cada
// máquina pelo runner da Carga a cada 30 s, diz se ela alcança essa rede agora. Internet não é testada.
import { INTERNET, hostDeTeste } from './config.js';

const INTERVALO_MS = 30_000;
/** ssh com ControlMaster + 2 s do teste; folga para a primeira conexão. */
const TIMEOUT_MS = 15_000;
const LINHA = /^([\w-]{1,40}) (ok|falha)$/;

const trechos = (caminho) => caminho.toLowerCase().split(/[/\-_.]+/).filter(Boolean);

/** Pastas do projeto (todas as máquinas) e os padrões → { rede, padrao }; o primeiro padrão que casa vale. */
export function redeDoProjeto(caminhos, padroes) {
  const todos = new Set(caminhos.flatMap(trechos));
  const casou = padroes.find(({ padrao }) => padrao.split('|').some((palavra) => todos.has(palavra)));
  return casou ? { rede: casou.rede, padrao: casou.padrao } : { rede: INTERNET, padrao: null };
}

/** Script fixo: uma conexão TCP de 2 s por rede, todas ao mesmo tempo; imprime "<rede> ok" ou "<rede> falha". */
export function scriptDoTeste(tipo, testes) {
  const linhas = Object.entries(testes).flatMap(([rede, valor]) => {
    // Os Ajustes já vêm validados; a validação se repete aqui porque o valor vai para o shell.
    const alvo = LINHA.test(`${rede} ok`) ? hostDeTeste(valor) : null;
    if (!alvo) return [];
    const tentar = tipo === 'mac' ? `nc -z -G 2 ${alvo.host} ${alvo.porta}` : `timeout 2 bash -c '</dev/tcp/${alvo.host}/${alvo.porta}'`;
    return [`( ${tentar} >/dev/null 2>&1 && echo '${rede} ok' || echo '${rede} falha' ) &`];
  });
  return [...linhas, 'wait'].join('\n');
}

/** Saída do script → { rede: 'alcanca' | 'nao-alcanca' }. */
export function lerTeste(saida) {
  return Object.fromEntries(String(saida).split('\n').map((linha) => linha.trim().match(LINHA)).filter(Boolean)
    .map(([, rede, resultado]) => [rede, resultado === 'ok' ? 'alcanca' : 'nao-alcanca']));
}

/**
 * Teste de rede de todas as máquinas da escolha. testes() são os Ajustes de agora ({ rede: 'host:porta' }).
 * Runner que falha deixa a máquina "não testada" e vai ao log uma vez por queda.
 */
export function createTesteDeRede({ maquinas, run, testes, agora = Date.now, onErro = () => {}, intervaloMs = INTERVALO_MS }) {
  let resultados = new Map();
  const caidas = new Set();
  let testadoEm = null;
  let rodando = null;

  function estado(maquinaId, rede) {
    if (rede === INTERNET) return 'alcanca';
    if (!testes()[rede]) return 'nao-testada';
    return resultados.get(maquinaId)?.[rede] ?? 'nao-testada';
  }

  async function testar(maquina, alvos) {
    try {
      const lido = lerTeste(await run(maquina, scriptDoTeste(maquina.tipo, alvos), { timeout: TIMEOUT_MS }));
      resultados = new Map(resultados).set(maquina.id, lido);
      caidas.delete(maquina.id);
    } catch (erro) {
      const semEla = new Map(resultados);
      semEla.delete(maquina.id);
      resultados = semEla;
      if (!caidas.has(maquina.id)) onErro(`teste de rede da ${maquina.nome}`, erro);
      caidas.add(maquina.id);
    }
  }

  function rodada() {
    rodando ??= (async () => {
      const alvos = testes();
      if (Object.keys(alvos).length) await Promise.all(maquinas.map((maquina) => testar(maquina, alvos)));
      else resultados = new Map();
      testadoEm = agora();
    })().finally(() => { rodando = null; });
    return rodando;
  }

  return {
    estado,
    rodada,
    view: () => ({
      testadoEm,
      redes: Object.fromEntries(Object.keys(testes()).map((rede) => [rede, Object.fromEntries(maquinas.map((m) => [m.id, estado(m.id, rede)]))])),
    }),
    start() {
      rodada();
      setInterval(rodada, intervaloMs).unref();
    },
  };
}
```

- [ ] **Step 4: Rodar e ver passar**

Run: `node --test test/redes.test.js`
Expected: PASS (no Mac, os 5 testes; noutro sistema, o teste do script real fica como skip).

- [ ] **Step 5: Commit**

```bash
git add src/redes.js test/redes.test.js
git commit -m "feat(redes): rede do projeto pelo padrão do caminho e teste TCP de 2 s em cada máquina"
```

---

### Task 10: A escolha (`src/escolha-maquina.js`, puro)

**Files:**
- Modify: `src/escolha-maquina.js`
- Test: `test/escolha-maquina.test.js`

- [ ] **Step 1: Escrever os testes que falham**

Troque o import de `test/escolha-maquina.test.js` e acrescente no fim:

```js
import { PADROES_DE_PARTIDA } from '../src/config.js';
import {
  escolhaDoProjeto, escolherMaquina, linhaDoPorque, maquinasDaEscolha, sessoesPorMaquina, textoDaCarga,
} from '../src/escolha-maquina.js';
```

```js
const NORMAL = Object.freeze({ nivel: 'normal', puxou: 'cpu' });
const maquina = (id, extra = {}) => ({ id, nome: id === 'mac' ? 'Mac' : id, pasta: `/p/${id}`, rede: 'alcanca', sessoes: 0, limite: 4, carga: NORMAL, ...extra });
const OAB = Object.freeze({ rede: 'oab-vpn' });
const resumoDos = (motivos) => Object.fromEntries(Object.entries(motivos).map(([id, m]) => [id, [m.elegivel, m.filtro, m.motivo]]));

test('escolherMaquina: cada filtro tira a máquina e diz o motivo, na ordem pasta, rede, limite, Carga', () => {
  const { sugerida, motivos } = escolherMaquina({ projeto: OAB, maquinas: [
    maquina('mac', { rede: 'nao-alcanca' }),
    maquina('vps-a', { pasta: null, rede: 'nao-alcanca' }),
    maquina('vps-b', { sessoes: 6, limite: 6 }),
    maquina('vps-c', { carga: { nivel: 'critica', puxou: 'mem' } }),
    maquina('vps-d', { sessoes: 1 }),
  ] });
  assert.equal(sugerida, 'vps-d');
  assert.deepEqual(resumoDos(motivos), {
    mac: [false, 'rede', 'sem oab-vpn agora'],
    'vps-a': [false, 'pasta', 'a pasta não existe aqui'],
    'vps-b': [false, 'limite', '6 de 6 sessões'],
    'vps-c': [false, 'carga', 'memória crítica'],
    'vps-d': [true, null, null],
  });
  assert.equal(motivos['vps-d'].resumo, '1 de 4 sessões · carga normal');
});

test('escolherMaquina: sugere a menos ocupada (o maior entre sessões/limite e o peso da Carga)', () => {
  // Mac: max(3/4, alta 0,5) = 0,75; vps-dev: max(1/6, normal 0) ≈ 0,17.
  const alta = escolherMaquina({ projeto: OAB, maquinas: [maquina('mac', { sessoes: 3, carga: { nivel: 'alta', puxou: 'mem' } }), maquina('vps-dev', { sessoes: 1, limite: 6 })] });
  assert.equal(alta.sugerida, 'vps-dev');
  // Mac: max(0, sem leitura 0,5) = 0,5; vps-dev: max(2/6, 0) ≈ 0,33.
  const semLeitura = escolherMaquina({ projeto: OAB, maquinas: [maquina('mac', { carga: { nivel: 'sem-leitura', puxou: null } }), maquina('vps-dev', { sessoes: 2, limite: 6 })] });
  assert.equal(semLeitura.sugerida, 'vps-dev');
});

test('escolherMaquina: no empate, o Mac', () => {
  // 2/8 = 1/4.
  assert.equal(escolherMaquina({ projeto: OAB, maquinas: [maquina('vps-dev', { sessoes: 2, limite: 8 }), maquina('mac', { sessoes: 1 })] }).sugerida, 'mac');
});

test('escolherMaquina: nenhuma passa → sugerida null e o motivo de todas; rede não testada não tira', () => {
  const nenhuma = escolherMaquina({ projeto: OAB, maquinas: [maquina('mac', { rede: 'nao-alcanca' }), maquina('vps-dev', { sessoes: 4 })] });
  assert.equal(nenhuma.sugerida, null);
  assert.deepEqual(Object.values(nenhuma.motivos).map((m) => m.motivo), ['sem oab-vpn agora', '4 de 4 sessões']);
  assert.equal(escolherMaquina({ projeto: OAB, maquinas: [maquina('mac', { rede: 'nao-testada' })] }).sugerida, 'mac');
});

test('textoDaCarga: a medida que puxou, com o nível', () => {
  assert.equal(textoDaCarga({ nivel: 'normal', puxou: 'cpu' }), 'carga normal');
  assert.equal(textoDaCarga({ nivel: 'alta', puxou: 'mem' }), 'memória alta');
  assert.equal(textoDaCarga({ nivel: 'critica', puxou: 'cpu' }), 'CPU crítica');
  assert.equal(textoDaCarga({ nivel: 'alta', puxou: 'disco' }), 'disco alto');
  assert.equal(textoDaCarga({ nivel: 'sem-leitura', puxou: null }), 'sem leitura da Carga');
  assert.equal(textoDaCarga(undefined), 'sem leitura da Carga');
});

test('sessoesPorMaquina: só as vivas (nem encerradas, nem Desligadas), pela máquina de cada uma', () => {
  assert.deepEqual(sessoesPorMaquina([
    { status: 'working' }, { status: 'idle' }, { status: 'ended' }, { status: 'idle', desligada: true },
    { status: 'waiting', machine: 'vps-dev' }, { status: 'ended', machine: 'vps-dev' },
  ]), { mac: 2, 'vps-dev': 1 });
});

test('linhaDoPorque: a sugerida e como estão as outras; sem sugestão, o motivo de cada uma; uma máquina só, nada', () => {
  const mac = { id: 'mac', nome: 'Mac', elegivel: true, motivo: null, resumo: '3 de 4 sessões · memória alta' };
  const vps = { id: 'vps-dev', nome: 'vps-dev', elegivel: true, motivo: null, resumo: '1 de 6 sessões · carga normal' };
  assert.equal(linhaDoPorque([mac, vps], 'vps-dev'), 'Sugerida a vps-dev: é a menos ocupada. O Mac está com 3 de 4 sessões e memória alta.');
  assert.equal(linhaDoPorque([mac, { ...vps, elegivel: false, motivo: 'sem oab-vpn agora' }], 'mac'), 'Sugerido o Mac. A vps-dev: sem oab-vpn agora.');
  assert.equal(
    linhaDoPorque([{ ...mac, elegivel: false, motivo: 'sem oab-vpn agora' }, { ...vps, elegivel: false, motivo: '6 de 6 sessões' }], null),
    'Nenhuma máquina sugerida. O Mac: sem oab-vpn agora. A vps-dev: 6 de 6 sessões. Dá para abrir mesmo assim; o que depender da rede ou da máquina pode falhar.',
  );
  assert.equal(linhaDoPorque([mac], 'mac'), null);
});

test('escolhaDoProjeto: rede pelas pastas de todas as máquinas, só as máquinas com a pasta, limite 4 sem Ajuste', () => {
  const escolha = escolhaDoProjeto({
    projeto: { nome: 'oabrj-convenios', pastas: { mac: '/u/dev/gflex/oabrj/oabrj-convenios', 'vps-dev': '/home/dev/projects/oabrj-convenios' } },
    padroes: PADROES_DE_PARTIDA,
    maquinas: [{ id: 'mac', nome: 'Mac', tipo: 'mac' }, { id: 'vps-dev', nome: 'vps-dev', tipo: 'linux' }, { id: 'vps-b', nome: 'vps-b', tipo: 'linux' }],
    contagem: { mac: 3, 'vps-dev': 1 },
    limites: { 'vps-dev': 6 },
    niveis: { mac: { nivel: 'alta', puxou: 'mem' }, 'vps-dev': NORMAL },
    estadoDaRede: () => 'alcanca',
  });
  assert.deepEqual(escolha.rede, { rede: 'oab-vpn', padrao: 'oabrj' });
  assert.equal(escolha.sugerida, 'vps-dev');
  assert.deepEqual(escolha.maquinas.map((m) => [m.id, m.pasta, m.resumo, m.estadoRede]), [
    ['mac', '/u/dev/gflex/oabrj/oabrj-convenios', '3 de 4 sessões · memória alta', 'alcanca'],
    ['vps-dev', '/home/dev/projects/oabrj-convenios', '1 de 6 sessões · carga normal', 'alcanca'],
  ]);
  assert.equal(escolha.porque, 'Sugerida a vps-dev: é a menos ocupada. O Mac está com 3 de 4 sessões e memória alta.');
  const loja = escolhaDoProjeto({
    projeto: { nome: 'loja', pastas: { mac: '/u/dev/loja' } }, padroes: PADROES_DE_PARTIDA, maquinas: [{ id: 'mac', nome: 'Mac', tipo: 'mac' }],
    contagem: {}, limites: {}, niveis: {}, estadoDaRede: () => 'alcanca',
  });
  assert.deepEqual([loja.rede.rede, loja.sugerida, loja.maquinas[0].estadoRede, loja.maquinas[0].resumo, loja.porque], ['internet', 'mac', null, '0 de 4 sessões · sem leitura da Carga', null]);
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `node --test test/escolha-maquina.test.js`
Expected: FAIL (`escolherMaquina` não existe).

- [ ] **Step 3: Implementar**

Em `src/escolha-maquina.js`, acrescente aos imports:

```js
import { INTERNET } from './config.js';
import { redeDoProjeto } from './redes.js';
```

(junte `INTERNET` ao import de `MAC_ID` que já está lá) e, depois de `maquinasDaEscolha`:

```js
/** Máquina sem valor nos Ajustes (limiteDeSessoes). */
export const LIMITE_PADRAO = 4;
/** Peso da Carga na ocupação; crítica tira a máquina antes. */
const PESO = Object.freeze({ normal: 0, alta: 0.5, 'sem-leitura': 0.5 });
const MEDIDA = Object.freeze({ cpu: ['CPU', 'a'], mem: ['memória', 'a'], disco: ['disco', 'o'] });
const SEM_LEITURA = Object.freeze({ nivel: 'sem-leitura', puxou: null });

/** { nivel, puxou } da Carga → "carga normal", "memória alta", "CPU crítica", "sem leitura da Carga". */
export function textoDaCarga({ nivel, puxou } = SEM_LEITURA) {
  if (nivel === 'normal') return 'carga normal';
  if (nivel !== 'alta' && nivel !== 'critica') return 'sem leitura da Carga';
  const [nome, genero] = MEDIDA[puxou] ?? ['carga', 'a'];
  return `${nome} ${nivel === 'alta' ? 'alt' : 'crític'}${genero}`;
}

/** Sessões vivas (nem encerradas, nem Desligadas) por máquina: as do motor e as de fora. */
export function sessoesPorMaquina(sessoes) {
  return sessoes.filter((s) => s.status !== 'ended' && !s.desligada)
    .reduce((contagem, s) => ({ ...contagem, [s.machine ?? MAC_ID]: (contagem[s.machine ?? MAC_ID] ?? 0) + 1 }), {});
}

/** O primeiro filtro que tira a máquina: [filtro, motivo], ou [null, null]. */
function filtroDe(m, rede) {
  if (!m.pasta) return ['pasta', 'a pasta não existe aqui'];
  if (m.rede === 'nao-alcanca') return ['rede', `sem ${rede} agora`];
  if (m.sessoes >= m.limite) return ['limite', `${m.sessoes} de ${m.limite} sessões`];
  if (m.carga.nivel === 'critica') return ['carga', textoDaCarga(m.carga)];
  return [null, null];
}

const ocupacao = (m) => Math.max(m.sessoes / m.limite, PESO[m.carga.nivel] ?? PESO['sem-leitura']);

/**
 * @param {{ projeto: { rede: string }, maquinas: Array<{ id, nome, pasta, rede, sessoes, limite, carga }> }} entrada
 *   rede = estado do teste da rede do projeto naquela máquina; carga = { nivel, puxou }
 * @returns {{ sugerida: string | null, motivos: Record<string, { elegivel, filtro, motivo, resumo }> }}
 */
export function escolherMaquina({ projeto, maquinas }) {
  const motivos = Object.fromEntries(maquinas.map((m) => {
    const [filtro, motivo] = filtroDe(m, projeto.rede);
    return [m.id, { elegivel: !filtro, filtro, motivo, resumo: `${m.sessoes} de ${m.limite} sessões · ${textoDaCarga(m.carga)}` }];
  }));
  const [melhor] = maquinas.filter((m) => motivos[m.id].elegivel)
    .toSorted((a, b) => ocupacao(a) - ocupacao(b) || Number(b.id === MAC_ID) - Number(a.id === MAC_ID));
  return { sugerida: melhor?.id ?? null, motivos };
}

// O Mac é "o"; as VPSs, "a" (a máquina).
const genero = (m) => (m.id === MAC_ID ? { o: 'o', O: 'O', sugerida: 'Sugerido', menos: 'o menos ocupado' } : { o: 'a', O: 'A', sugerida: 'Sugerida', menos: 'a menos ocupada' });
const comoEsta = (m) => (m.elegivel
  ? `${genero(m).O} ${m.nome} está com ${m.resumo.replace(' · ', ' e ')}.`
  : `${genero(m).O} ${m.nome}: ${m.motivo}.`);

/** A linha do porquê embaixo dos cartões; null quando só há uma máquina e ela é a sugerida. */
export function linhaDoPorque(lista, sugerida) {
  const outras = lista.filter((m) => m.id !== sugerida).map(comoEsta);
  if (!sugerida) return ['Nenhuma máquina sugerida.', ...outras, 'Dá para abrir mesmo assim; o que depender da rede ou da máquina pode falhar.'].join(' ');
  if (lista.length === 1) return null;
  const escolhida = lista.find((m) => m.id === sugerida);
  const { o, sugerida: verbo, menos } = genero(escolhida);
  const porque = lista.filter((m) => m.elegivel).length > 1 ? `${verbo} ${o} ${escolhida.nome}: é ${menos}.` : `${verbo} ${o} ${escolhida.nome}.`;
  return [porque, ...outras].join(' ');
}

/**
 * A escolha de um projeto para a Nova demanda (GET /api/escolha): só as máquinas que têm a pasta, cada uma com o
 * motivo, a ocupação e o estado da rede (null para internet), a sugerida e a linha do porquê.
 */
export function escolhaDoProjeto({ projeto, padroes, maquinas, contagem, limites, niveis, estadoDaRede }) {
  const rede = redeDoProjeto(Object.values(projeto.pastas), padroes);
  const dados = maquinas.map((m) => ({
    id: m.id,
    nome: m.nome,
    pasta: projeto.pastas[m.id] ?? null,
    rede: estadoDaRede(m.id, rede.rede),
    sessoes: contagem[m.id] ?? 0,
    limite: limites[m.id] ?? LIMITE_PADRAO,
    carga: niveis[m.id] ?? SEM_LEITURA,
  }));
  const { sugerida, motivos } = escolherMaquina({ projeto: { rede: rede.rede }, maquinas: dados });
  const lista = dados.filter((m) => m.pasta).map((m) => ({
    id: m.id, nome: m.nome, pasta: m.pasta, ...motivos[m.id], estadoRede: rede.rede === INTERNET ? null : m.rede,
  }));
  return { projeto: projeto.nome, rede, sugerida, maquinas: lista, porque: linhaDoPorque(lista, sugerida) };
}
```

- [ ] **Step 4: Rodar e ver passar**

Run: `node --test test/escolha-maquina.test.js`
Expected: PASS (9 testes).

- [ ] **Step 5: Commit**

```bash
git add src/escolha-maquina.js test/escolha-maquina.test.js
git commit -m "feat(escolha): filtros, ocupação e a linha do porquê da máquina sugerida"
```

---

### Task 11: Rotas da escolha (`src/escolha-rotas.js`) e o servidor

**Files:**
- Create: `src/escolha-rotas.js`
- Modify: `src/server.js`
- Test: `test/escolha-rotas.test.js` (novo), `test/bancada.test.js`

- [ ] **Step 1: Escrever os testes que falham**

```js
// test/escolha-rotas.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { PADROES_DE_PARTIDA, normalizeEscolha } from '../src/config.js';
import { createEscolhaRoutes } from '../src/escolha-rotas.js';
import { sendJson } from '../src/http.js';

const TOKEN = 'token-de-teste';
const PROJETO = Object.freeze({ nome: 'oabrj-convenios', pastas: { mac: '/u/oabrj-convenios', 'vps-dev': '/home/dev/projects/oabrj-convenios' } });

async function montar({ launch = true, loopback = true } = {}) {
  let ajustes = normalizeEscolha({});
  const rodadas = [];
  const routes = createEscolhaRoutes({
    projetos: () => [PROJETO],
    maquinas: () => [{ id: 'mac', nome: 'Mac', tipo: 'mac' }, { id: 'vps-dev', nome: 'vps-dev', tipo: 'linux', ssh: 'vps-dev' }],
    // O Mac no limite (4 de 4).
    sessoes: () => [{ status: 'working' }, { status: 'idle' }, { status: 'idle' }, { status: 'waiting' }],
    niveis: () => ({ mac: { nivel: 'normal', puxou: 'cpu' }, 'vps-dev': { nivel: 'normal', puxou: 'cpu' } }),
    redes: { estado: () => 'alcanca', view: () => ({ testadoEm: 5, redes: {} }), rodada: async () => { rodadas.push(1); } },
    ajustes: { get: () => ajustes, set: (corpo) => { ajustes = normalizeEscolha({ ...ajustes, ...corpo }); return ajustes; } },
    isOn: (chave) => chave === 'launch' && launch,
    isLoopback: () => loopback,
    hasToken: (req) => req.headers.authorization === `Bearer ${TOKEN}`,
  });
  const server = createServer((req, res) => {
    routes.handle(req, res, new URL(req.url, 'http://x')).then((tratou) => { if (!tratou) sendJson(res, 404, { success: false }); });
  });
  await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const pedir = async (caminho, { method = 'GET', body, token = TOKEN } = {}) => {
    const resposta = await fetch(base + caminho, {
      method,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
    return { status: resposta.status, body: await resposta.json().catch(() => null) };
  };
  const close = () => new Promise((resolve) => { server.closeAllConnections(); server.close(resolve); });
  return { pedir, rodadas, close };
}

test('GET /api/escolha: token, chave "abrir sessões", projeto conhecido; o Mac no limite manda para a vps-dev', async () => {
  const app = await montar();
  try {
    assert.equal((await app.pedir('/api/escolha?projeto=oabrj-convenios', { token: 'errado' })).status, 401);
    assert.equal((await app.pedir('/api/escolha?projeto=nao-existe')).status, 404);
    const { status, body } = await app.pedir('/api/escolha?projeto=oabrj-convenios');
    assert.equal(status, 200);
    assert.equal(body.data.sugerida, 'vps-dev');
    assert.deepEqual(body.data.rede, { rede: 'oab-vpn', padrao: 'oabrj' });
    assert.equal(body.data.maquinas.find((m) => m.id === 'mac').motivo, '4 de 4 sessões');
  } finally {
    await app.close();
  }
  const desligada = await montar({ launch: false });
  try {
    assert.equal((await desligada.pedir('/api/escolha?projeto=oabrj-convenios')).status, 403);
  } finally {
    await desligada.close();
  }
});

test('GET /api/ajustes/escolha: as três chaves, as máquinas, o último teste e se muda daqui', async () => {
  const app = await montar({ loopback: false });
  try {
    const { status, body } = await app.pedir('/api/ajustes/escolha');
    assert.equal(status, 200);
    assert.deepEqual(body.data.padroesDeRede, PADROES_DE_PARTIDA);
    assert.deepEqual(body.data.maquinas, [{ id: 'mac', nome: 'Mac' }, { id: 'vps-dev', nome: 'vps-dev' }]);
    assert.deepEqual(body.data.teste, { testadoEm: 5, redes: {} });
    assert.equal(body.data.canChange, false);
  } finally {
    await app.close();
  }
});

test('POST /api/ajustes/escolha: só do próprio Mac; grava, testa a rede de novo e devolve o que ficou valendo', async () => {
  const deFora = await montar({ loopback: false });
  try {
    assert.equal((await deFora.pedir('/api/ajustes/escolha', { method: 'POST', body: { limiteDeSessoes: { mac: 2 } } })).status, 403);
  } finally {
    await deFora.close();
  }
  const app = await montar();
  try {
    assert.equal((await app.pedir('/api/ajustes/escolha', { method: 'POST', body: { outra: 1 } })).status, 400);
    const { status, body } = await app.pedir('/api/ajustes/escolha', { method: 'POST', body: { limiteDeSessoes: { mac: 2, 'vps-dev': 0 }, testesDeRede: { 'oab-vpn': 'db.oab:3306' } } });
    assert.equal(status, 200);
    assert.deepEqual(body.data.limiteDeSessoes, { mac: 2 });
    assert.deepEqual(body.data.testesDeRede, { 'oab-vpn': 'db.oab:3306' });
    assert.deepEqual(body.data.padroesDeRede, PADROES_DE_PARTIDA);
    assert.equal(app.rodadas.length, 1);
  } finally {
    await app.close();
  }
});
```

Em `test/bancada.test.js`, no teste `fora delas, o token do display não vale …`, acrescente à lista (guarda: o token do display não lê nem muda a escolha):

```js
    ['GET', '/api/escolha'], ['GET', '/api/ajustes/escolha'], ['POST', '/api/ajustes/escolha'],
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `node --test test/escolha-rotas.test.js`
Expected: FAIL (`src/escolha-rotas.js` não existe).

- [ ] **Step 3: Implementar `src/escolha-rotas.js`**

```js
// src/escolha-rotas.js
// Rotas da escolha da máquina: GET /api/escolha?projeto=<nome> (a sugestão para a Nova demanda, calculada na hora)
// e GET/POST /api/ajustes/escolha (os três Ajustes da escolha). Todas pedem o token no cabeçalho; mudar os Ajustes
// pede também o próprio Mac: o host:porta vira um teste TCP disparado das VPSs, e o túnel não pode mudá-lo.
import { escolhaDoProjeto, sessoesPorMaquina } from './escolha-maquina.js';
import { readBody, sendJson } from './http.js';

const MAX_BODY = 16 * 1024;
const CHAVES = Object.freeze(['padroesDeRede', 'testesDeRede', 'limiteDeSessoes']);

/**
 * @param {object} deps projetos() (src/actions.js, knownProjects), maquinas() (maquinasDaEscolha), sessoes()
 *   (store.all()), niveis() ({ id: { nivel, puxou } } da Carga), redes (src/redes.js), ajustes ({ get, set }),
 *   isOn(chave), isLoopback(req), hasToken(req, url, opts) e log(linha)
 */
export function createEscolhaRoutes(deps) {
  const { projetos, maquinas, sessoes, niveis, redes, ajustes, isOn, isLoopback, hasToken, log = () => {} } = deps;

  function escolha(res, nome) {
    const projeto = projetos().find((p) => p.nome === nome);
    if (!projeto) return sendJson(res, 404, { success: false, error: 'projeto não encontrado' });
    const { padroesDeRede, limiteDeSessoes } = ajustes.get();
    return sendJson(res, 200, {
      success: true,
      data: escolhaDoProjeto({
        projeto,
        padroes: padroesDeRede,
        maquinas: maquinas(),
        contagem: sessoesPorMaquina(sessoes()),
        limites: limiteDeSessoes,
        niveis: niveis(),
        estadoDaRede: redes.estado,
      }),
    });
  }

  const leitura = (req) => ({
    ...ajustes.get(),
    maquinas: maquinas().map(({ id, nome }) => ({ id, nome })),
    teste: redes.view(),
    canChange: isLoopback(req),
  });

  async function gravar(req, res) {
    if (!isLoopback(req)) {
      req.resume();
      return sendJson(res, 403, { success: false, error: 'para mudar os Ajustes, abra o painel no Mac' });
    }
    let corpo = null;
    try {
      corpo = JSON.parse((await readBody(req, MAX_BODY)) || '{}');
    } catch (error) {
      if (error.status) throw error;
    }
    const valido = corpo && typeof corpo === 'object' && !Array.isArray(corpo);
    const mudancas = valido ? Object.fromEntries(CHAVES.filter((chave) => chave in corpo).map((chave) => [chave, corpo[chave]])) : {};
    if (!Object.keys(mudancas).length) return sendJson(res, 400, { success: false, error: 'nada para mudar' });
    const salvo = ajustes.set(mudancas);
    redes.rodada();
    log(`escolha da máquina mudada pelo Mac: ${salvo.padroesDeRede.length} padrões, ${Object.keys(salvo.testesDeRede).length} testes de rede`);
    return sendJson(res, 200, { success: true, data: leitura(req) });
  }

  return {
    /** Devolve false quando o caminho não é destas rotas. */
    async handle(req, res, url) {
      const { pathname } = url;
      const ehEscolha = req.method === 'GET' && pathname === '/api/escolha';
      const ehAjustes = pathname === '/api/ajustes/escolha' && (req.method === 'GET' || req.method === 'POST');
      if (!ehEscolha && !ehAjustes) return false;
      if (!hasToken(req, url, { headerOnly: true })) {
        req.resume();
        sendJson(res, 401, { success: false, error: 'token inválido' });
        return true;
      }
      if (ehEscolha) {
        if (isOn('launch')) escolha(res, url.searchParams.get('projeto') ?? '');
        else sendJson(res, 403, { success: false, error: 'desligado nos Ajustes' });
      } else if (req.method === 'GET') {
        sendJson(res, 200, { success: true, data: leitura(req) });
      } else {
        await gravar(req, res);
      }
      return true;
    },
  };
}
```

- [ ] **Step 4: Ligar no servidor**

Em `src/server.js`, imports:

```js
import { loadConfig, saveEscolha, saveFeatures, DATA_DIR, STATE_FILE, EVENTS_LOG, USAGE_FILE, PANEL_FILE } from './config.js';
import { createActionRoutes, knownProjects, pastaVistaDe } from './actions.js';
import { createEscolhaRoutes } from './escolha-rotas.js';
import { createTesteDeRede } from './redes.js';
```

Logo depois do bloco do `cargaRoutes`:

```js
/** Máquinas da escolha (src/escolha-maquina.js): a lista da Carga é fixa até o painel reiniciar. */
const maquinasEscolha = maquinasDaEscolha(carga.maquinas);
/** Os Ajustes da escolha: a cópia em memória muda junto com o config.json (POST /api/ajustes/escolha). */
let ajustesDaEscolha = config.escolha;
const redes = createTesteDeRede({ maquinas: maquinasEscolha, run: cargaRun, testes: () => ajustesDaEscolha.testesDeRede, onErro: logError });
const escolhaRoutes = createEscolhaRoutes({
  projetos: () => knownProjects(banco?.pastasVistas() ?? [], maquinasEscolha.map((m) => m.id)),
  maquinas: () => maquinasEscolha,
  sessoes: () => store.all(),
  niveis: () => Object.fromEntries(carga.view().maquinas.map(({ id, nivel, puxou }) => [id, { nivel, puxou }])),
  redes,
  ajustes: {
    get: () => ajustesDaEscolha,
    set(corpo) {
      ajustesDaEscolha = saveEscolha({ ...ajustesDaEscolha, ...corpo });
      return ajustesDaEscolha;
    },
  },
  isOn: (chave) => features[chave] === true,
  isLoopback,
  hasToken: hasDisplayToken,
  log,
});
```

e troque o `maquinas` das deps do `createActionRoutes` (Task 7) por `maquinas: () => maquinasEscolha.map((m) => m.id),`.

No roteador, antes de `if (await actions.handle(req, res, url)) return undefined;`:

```js
  if (await escolhaRoutes.handle(req, res, url)) return undefined;
```

E onde a Carga começa:

```js
// PAINEL_CARGA=0 desliga a leitura das Máquinas e o teste de rede, útil em testes.
if (process.env.PAINEL_CARGA !== '0') {
  carga.start();
  redes.start();
}
```

- [ ] **Step 5: Rodar e ver passar**

Run: `node --test test/escolha-rotas.test.js && npm test`
Expected: PASS.

- [ ] **Step 6: Conferir que o servidor sobe e responde**

```bash
D="$(mktemp -d)"; PAINEL_DIR="$D" PAINEL_PORT=7790 PAINEL_CARGA=0 PAINEL_DESCOBRIR=0 node src/server.js & sleep 2
T="$(node -p "JSON.parse(require('fs').readFileSync('$D/config.json')).token")"
curl -s -H "Authorization: Bearer $T" http://127.0.0.1:7790/api/ajustes/escolha; echo; kill %1
```

Expected: `{"success":true,"data":{"padroesDeRede":[{"padrao":"oabrj",…}],…,"canChange":true}}`.

- [ ] **Step 7: Commit**

```bash
git add src/escolha-rotas.js src/server.js test/escolha-rotas.test.js test/bancada.test.js
git commit -m "feat(escolha): GET /api/escolha e GET/POST /api/ajustes/escolha, com o teste de rede no servidor"
```

---

### Task 12: Nova demanda com os cartões de máquina (layout `Main` e `Forcar`)

**Files:**
- Modify: `public/nova-demanda.js`, `public/session-actions.js`, `public/index.html`, `public/ajustes.css`
- Test: `test/nova-demanda.test.js`

- [ ] **Step 1: Escrever os testes que falham**

Em `test/nova-demanda.test.js`, troque o import por:

```js
import {
  MODELOS, MODELO_DE_PARTIDA, VIGIAR_DE_PARTIDA, caminhoCurto, linhaDaCarga, maquinaDePartida, pedidoDaNovaDemanda,
  textoDaRede, textoDaRedeDoProjeto, textoDoAbrir,
} from '../public/nova-demanda.js';
```

troque o teste `o pedido leva título, primeiro pedido, modelo e a pasta; …` por:

```js
test('o pedido leva título, primeiro pedido, modelo, a pasta e a máquina; vigiar só quando ligado', () => {
  assert.deepEqual(
    pedidoDaNovaDemanda({ titulo: 'Filtro', pedido: 'Investigue', pasta: '/home/dev/projects/loja', maquina: 'vps-dev', modelo: 'sonnet', vigiar: true }),
    { titulo: 'Filtro', pedido: 'Investigue', modelo: 'sonnet', pasta: '/home/dev/projects/loja', maquina: 'vps-dev', vigiar: true },
  );
  assert.deepEqual(
    pedidoDaNovaDemanda({ titulo: 'Filtro', pedido: 'Investigue', pasta: '/dev/loja', modelo: 'opus', vigiar: false }),
    { titulo: 'Filtro', pedido: 'Investigue', modelo: 'opus', pasta: '/dev/loja' },
  );
});
```

no teste da filha, acrescente `maquina: 'vps-dev'` à entrada (a saída continua sem ela: a filha vai na máquina da mãe). Troque os dois testes de `opcaoDaPasta` por:

```js
test('caminhoCurto: a pasta de casa (macOS ou Linux) vira "~"; fora de casa fica como está', () => {
  assert.equal(caminhoCurto('/Users/gui/dev/loja-web'), '~/dev/loja-web');
  assert.equal(caminhoCurto('/home/gui/api'), '~/api');
  assert.equal(caminhoCurto('/Users/Shared/infra'), '/Users/Shared/infra');
  assert.equal(caminhoCurto('/opt/sites/blog'), '/opt/sites/blog');
});

test('a rede no cartão e debaixo do Projeto', () => {
  assert.equal(textoDaRede('alcanca', 'oab-vpn'), 'oab-vpn alcançável');
  assert.equal(textoDaRede('nao-alcanca', 'oab-vpn'), 'sem oab-vpn agora');
  assert.equal(textoDaRede('nao-testada', 'oab-vpn'), 'oab-vpn não testada');
  assert.equal(textoDaRede(null, 'internet'), null);
  assert.equal(textoDaRedeDoProjeto({ rede: 'oab-vpn', padrao: 'oabrj' }), 'Rede do projeto: oab-vpn (padrão "oabrj")');
  assert.equal(textoDaRedeDoProjeto({ rede: 'internet', padrao: null }), 'Rede do projeto: internet');
});

test('a linha da Carga no cartão: a ocupação, ou o motivo em alerta quando o filtro é o limite ou a Carga', () => {
  const resumo = '6 de 6 sessões · carga normal';
  assert.deepEqual(linhaDaCarga({ elegivel: false, filtro: 'limite', motivo: '6 de 6 sessões', resumo }), { texto: '6 de 6 sessões', alerta: true });
  assert.deepEqual(linhaDaCarga({ elegivel: false, filtro: 'rede', motivo: 'sem oab-vpn agora', resumo }), { texto: resumo, alerta: false });
  assert.deepEqual(linhaDaCarga({ elegivel: true, filtro: null, motivo: null, resumo }), { texto: resumo, alerta: false });
});

test('a máquina que abre marcada: a sugerida; sem sugestão, o Mac, senão a primeira', () => {
  const mac = { id: 'mac' };
  const vps = { id: 'vps-dev' };
  assert.equal(maquinaDePartida({ sugerida: 'vps-dev', maquinas: [mac, vps] }), 'vps-dev');
  assert.equal(maquinaDePartida({ sugerida: null, maquinas: [vps, mac] }), 'mac');
  assert.equal(maquinaDePartida({ sugerida: null, maquinas: [vps] }), 'vps-dev');
  assert.equal(maquinaDePartida({ sugerida: null, maquinas: [] }), null);
});

test('o botão diz onde abre, e "mesmo assim" na máquina filtrada', () => {
  assert.equal(textoDoAbrir({ id: 'mac', nome: 'Mac', elegivel: true }), 'Abrir no Mac');
  assert.equal(textoDoAbrir({ id: 'vps-dev', nome: 'vps-dev', elegivel: true }), 'Abrir na vps-dev');
  assert.equal(textoDoAbrir({ id: 'mac', nome: 'Mac', elegivel: false }), 'Abrir no Mac mesmo assim');
  assert.equal(textoDoAbrir(null), 'Abrir demanda');
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `node --test test/nova-demanda.test.js`
Expected: FAIL (`caminhoCurto` e os textos não existem).

- [ ] **Step 3: `public/nova-demanda.js`**

Troque o comentário do topo e `pedidoDaNovaDemanda`:

```js
// Nova demanda (e a demanda filha de uma sessão): o pedido que vai para POST /api/demandas e os textos dos cartões
// de máquina (GET /api/escolha). Puro, sem DOM. A sessão nasce no modo Livre e, com Vigiar ligado, já vigiada.
```

```js
/**
 * @param {{ titulo: string, pedido: string, pasta?: string, maquina?: string, modelo: string, pai?: string|null, vigiar: boolean }} campos
 * @returns {{ titulo, pedido, modelo, pasta?, maquina?, parentId?, vigiar?: true }} a filha vai na máquina e na pasta da mãe
 */
export function pedidoDaNovaDemanda({ titulo, pedido, pasta, maquina, modelo, pai = null, vigiar }) {
  return {
    titulo,
    pedido,
    modelo,
    ...(pai ? { parentId: pai } : { pasta, ...(maquina && { maquina }) }),
    ...(vigiar === true && { vigiar: true }),
  };
}
```

Troque `opcaoDaPasta` (e o JSDoc dela) por:

```js
/** O caminho mostrado debaixo dos cartões: a pasta de casa vira "~". */
export const caminhoCurto = (caminho) => caminho.replace(CASA, '~');

const TEXTO_DA_REDE = Object.freeze({
  alcanca: (rede) => `${rede} alcançável`,
  'nao-alcanca': (rede) => `sem ${rede} agora`,
  'nao-testada': (rede) => `${rede} não testada`,
});

/** A linha da rede no cartão; null para internet (o estado vem null e o cartão não mostra a linha). */
export const textoDaRede = (estado, rede) => TEXTO_DA_REDE[estado]?.(rede) ?? null;

/** A linha debaixo do Projeto. */
export const textoDaRedeDoProjeto = ({ rede, padrao }) => (padrao ? `Rede do projeto: ${rede} (padrão "${padrao}")` : `Rede do projeto: ${rede}`);

/** A segunda linha do cartão: a ocupação; o motivo, em alerta, quando o limite ou a Carga tiraram a máquina. */
export function linhaDaCarga({ filtro, motivo, resumo }) {
  return filtro === 'limite' || filtro === 'carga' ? { texto: motivo, alerta: true } : { texto: resumo, alerta: false };
}

/** A máquina marcada ao abrir: a sugerida; sem sugestão, o Mac (se tem a pasta), senão a primeira. */
export const maquinaDePartida = ({ sugerida, maquinas }) => sugerida ?? maquinas.find((m) => m.id === 'mac')?.id ?? maquinas[0]?.id ?? null;

/** O botão de abrir diz onde: "Abrir no Mac", "Abrir na vps-dev", com "mesmo assim" na filtrada. */
export function textoDoAbrir(maquina) {
  if (!maquina) return 'Abrir demanda';
  return `Abrir ${maquina.id === 'mac' ? 'no' : 'na'} ${maquina.nome}${maquina.elegivel ? '' : ' mesmo assim'}`;
}
```

- [ ] **Step 4: Rodar os testes puros**

Run: `node --test test/nova-demanda.test.js`
Expected: PASS.

- [ ] **Step 5: `public/index.html`: o bloco Máquina vira cartões**

Troque a linha da ajuda do projeto (`index.html:275`) por:

```html
          <span id="launch-project-ajuda" class="launch-rede"></span>
```

e o `<div class="launch-field">` da Máquina (`index.html:277-283`, o das pílulas fixas Mac/VPS) por:

```html
        <fieldset id="launch-maquina-row" class="launch-field launch-maquinas-campo">
          <legend>Máquina</legend>
          <div id="launch-maquinas" class="launch-maquinas"></div>
          <p id="launch-porque" class="launch-porque" aria-live="polite"></p>
          <span id="launch-caminho" class="launch-ajuda"></span>
        </fieldset>
```

- [ ] **Step 6: `public/session-actions.js`: `createLauncher`**

Import:

```js
import {
  MODELOS, MODELO_DE_PARTIDA, VIGIAR_DE_PARTIDA, caminhoCurto, linhaDaCarga, maquinaDePartida, pedidoDaNovaDemanda,
  textoDaRede, textoDaRedeDoProjeto, textoDoAbrir,
} from './nova-demanda.js';
```

Troque o JSDoc de `createLauncher` e o começo da função até `pintarModelos` (inclusive) por:

```js
/**
 * Janela "Nova demanda": título, projeto, máquina (um cartão por máquina com a pasta do projeto, a sugerida já
 * marcada; GET /api/escolha), modelo, primeiro pedido e Vigiar. Com `parent`, abre como filha na máquina e na
 * pasta da mãe. Aberta, a sessão nova abre no detalhe (`onOpened`).
 */
export function createLauncher({ api, onOpened = () => {} }) {
  const dialog = $('launch');
  const form = $('launch-form');
  const titulo = $('launch-titulo');
  const project = $('launch-project');
  const projectRow = $('launch-project-row');
  const projectRede = $('launch-project-ajuda');
  const maquinaRow = $('launch-maquina-row');
  const cartoes = $('launch-maquinas');
  const porque = $('launch-porque');
  const caminho = $('launch-caminho');
  const modelos = $('launch-modelos');
  const prompt = $('launch-prompt');
  const watch = $('launch-watch');
  const submit = $('launch-submit');
  const feedback = $('launch-feedback');
  const cancelar = $('launch-cancel');
  let parent = null;
  let busy = false;
  let modelo = MODELO_DE_PARTIDA;
  /** A resposta de GET /api/escolha do projeto escolhido, e o id da máquina marcada. */
  let escolha = null;
  let maquina = null;
  /** Só a última leitura da escolha vale (trocar de projeto no meio de uma leitura). */
  let leitura = 0;

  const marcada = () => escolha?.maquinas.find((m) => m.id === maquina) ?? null;
  const sync = () => {
    submit.disabled = busy || !titulo.value.trim() || !prompt.value.trim() || (!parent && !marcada());
    cancelar.disabled = busy;
  };
  const pintarModelos = () => {
    modelos.querySelectorAll('button').forEach((botao) => botao.setAttribute('aria-pressed', String(botao.dataset.modelo === modelo)));
  };

  function cartao(m) {
    const botao = el('button', 'launch-maquina');
    botao.type = 'button';
    botao.dataset.maquina = m.id;
    botao.dataset.filtrada = String(!m.elegivel);
    const topo = el('span', 'launch-maquina-topo');
    topo.append(el('span', 'launch-maquina-nome', m.nome));
    if (m.id === escolha.sugerida) topo.append(el('span', 'launch-maquina-selo', 'Sugerida'));
    const { texto, alerta } = linhaDaCarga(m);
    const carga = el('span', 'launch-maquina-carga', texto);
    carga.dataset.alerta = String(alerta);
    botao.append(topo, carga);
    const rede = textoDaRede(m.estadoRede, escolha.rede.rede);
    if (rede) {
      const linha = el('span', 'launch-maquina-rede', rede);
      linha.dataset.estado = m.estadoRede;
      botao.append(linha);
    }
    botao.addEventListener('click', () => {
      maquina = m.id;
      marcar();
    });
    return botao;
  }

  /** Só troca a marcação (o foco fica no cartão tocado), o caminho da máquina marcada e o texto do botão. */
  function marcar() {
    const escolhida = marcada();
    cartoes.querySelectorAll('.launch-maquina').forEach((botao) => botao.setAttribute('aria-pressed', String(botao.dataset.maquina === maquina)));
    caminho.textContent = escolhida ? caminhoCurto(escolhida.pasta) : '';
    submit.textContent = parent ? 'Abrir demanda' : textoDoAbrir(escolhida);
    sync();
  }

  function montarMaquinas() {
    projectRede.textContent = escolha ? textoDaRedeDoProjeto(escolha.rede) : '';
    cartoes.replaceChildren(...(escolha?.maquinas ?? []).map(cartao));
    porque.textContent = escolha?.porque ?? '';
    porque.dataset.alerta = String(Boolean(escolha) && !escolha.sugerida);
    marcar();
  }

  async function carregarEscolha() {
    leitura += 1;
    const vez = leitura;
    escolha = null;
    maquina = null;
    montarMaquinas();
    if (!project.value) return;
    porque.textContent = 'lendo as máquinas…';
    try {
      const lida = await api.get(`/api/escolha?projeto=${encodeURIComponent(project.value)}`);
      if (vez !== leitura) return;
      escolha = lida;
      maquina = maquinaDePartida(lida);
      montarMaquinas();
    } catch (error) {
      if (vez === leitura) porque.textContent = `Não consegui ler as máquinas (${error.message}).`;
    }
  }
```

(o bloco `modelos.replaceChildren(…)` que vem logo depois fica igual). Em `open`, troque o texto da filha e as linhas escondidas:

```js
    $('launch-sub').textContent = parent
      ? `Abre no modo Livre na máquina e na pasta de "${parent.name}" e fica ligada a ela no painel.`
      : 'Abre uma sessão no modo Livre: você conduz pelo painel.';
    projectRow.hidden = Boolean(parent);
    maquinaRow.hidden = Boolean(parent);
```

e troque o trecho de `if (!dialog.open) dialog.showModal();` até o fim do `if (!parent) { … }` (o `sync()` e o `titulo.focus()` de depois ficam) por:

```js
    escolha = null;
    maquina = null;
    montarMaquinas();
    if (!dialog.open) dialog.showModal();
    sync();
    if (!parent) {
      try {
        const { projects, canLaunch } = await api.get('/api/projects');
        project.replaceChildren(...projects.map(({ nome }) => {
          const option = el('option', '', nome);
          option.value = nome;
          return option;
        }));
        if (!canLaunch) feedback.textContent = 'O painel não achou o comando claude no Mac. Rode o instalador de novo.';
        else if (!projects.length) feedback.textContent = 'Ainda não conheço nenhuma pasta de projeto: abra uma sessão numa máquina primeiro.';
        carregarEscolha();
      } catch (error) {
        feedback.textContent = `Não consegui ler os projetos (${error.message}).`;
      }
    }
```

(apague o `showPath` e a chamada dele). No `submit`, o pedido vai com a pasta e a máquina marcadas:

```js
      const escolhida = marcada();
      const { sessionId } = await api.post('/api/demandas', pedidoDaNovaDemanda({
        titulo: titulo.value,
        pedido: prompt.value,
        pasta: escolhida?.pasta,
        maquina: escolhida?.id,
        modelo,
        pai: parent?.id ?? null,
        vigiar: watch.checked,
      }));
```

E os ouvintes do fim:

```js
  [titulo, prompt].forEach((node) => node.addEventListener('input', sync));
  project.addEventListener('change', carregarEscolha);
```

- [ ] **Step 7: CSS dos cartões (`public/ajustes.css`)**

Apague a regra `#launch .launch-pilula:disabled { … }` (era da pílula VPS fixa) e acrescente depois de `#launch .launch-ajuda:empty`:

```css
/* PR 2, Máquina: um cartão por máquina que tem a pasta. Laranja = marcada; tracejado = filtrada; rosa = forçada. */
#launch .launch-maquinas-campo { min-width: 0; margin: 0; padding: 0; border: 0; }
#launch .launch-maquinas-campo legend { padding: 0; margin-bottom: var(--cb-esp-2); }
#launch .launch-maquinas { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 10px; }
#launch .launch-maquina {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-height: 96px;
  padding: 12px 14px;
  border: 1px solid color-mix(in srgb, var(--cb-vidro-tinta) 20%, transparent);
  border-radius: var(--cb-raio-g);
  background: transparent;
  color: var(--cb-tinta-suave);
  font: inherit;
  text-align: left;
  cursor: pointer;
  transition: background var(--cb-rapido), border-color var(--cb-rapido);
}
#launch .launch-maquina:hover { background: var(--cb-fosco-fundo); }
#launch .launch-maquina:focus-visible { outline: 2px solid var(--cb-link); outline-offset: 2px; }
#launch .launch-maquina[data-filtrada="true"] { border-style: dashed; }
#launch .launch-maquina[aria-pressed="true"] { border: 2px solid var(--cb-marca); background: color-mix(in srgb, var(--cb-marca) 12%, transparent); color: var(--cb-tinta-forte); }
#launch .launch-maquina[aria-pressed="true"][data-filtrada="true"] { border-style: dashed; border-color: var(--cb-erro); background: color-mix(in srgb, var(--cb-erro) 8%, transparent); }
#launch .launch-maquina-topo { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
#launch .launch-maquina-nome { font-size: var(--cb-letra-nome); font-weight: 600; }
#launch .launch-maquina-selo { padding: 3px 9px; border-radius: var(--cb-raio-pilula); background: var(--cb-marca); color: var(--cb-tinta-sobre-claro); font-size: var(--cb-letra-mini); font-weight: 700; }
#launch .launch-maquina-carga { font-size: var(--cb-letra-p); }
#launch .launch-maquina-carga[data-alerta="true"] { color: var(--cb-erro); }
#launch .launch-maquina-rede { display: flex; align-items: center; gap: 6px; font-size: var(--cb-letra-mini); color: var(--cb-tinta-dim); }
#launch .launch-maquina-rede::before { content: ''; width: 7px; height: 7px; box-sizing: border-box; border: 1.5px dashed currentColor; border-radius: 999px; }
#launch .launch-maquina-rede[data-estado="alcanca"]::before { border: 0; background: var(--cb-parada); }
#launch .launch-maquina-rede[data-estado="nao-alcanca"] { color: var(--cb-erro); }
#launch .launch-maquina-rede[data-estado="nao-alcanca"]::before { border-style: solid; }
#launch .launch-porque { margin: 0; font-size: var(--cb-letra-p); line-height: 1.45; color: var(--cb-tinta-suave); }
#launch .launch-porque:empty { display: none; }
#launch .launch-porque[data-alerta="true"] {
  padding: 12px 14px;
  border: 1px solid color-mix(in srgb, var(--cb-erro) 45%, transparent);
  border-radius: var(--cb-raio-m);
  background: color-mix(in srgb, var(--cb-erro) 10%, transparent);
  color: var(--cb-tinta-forte);
}
#launch .launch-rede { font-size: var(--cb-letra-p); color: var(--cb-tinta-dim); }
#launch .launch-rede:empty { display: none; }
```

- [ ] **Step 8: Rodar tudo e olhar a tela no Chrome**

Run: `npm test`
Expected: PASS.

Suba o painel numa pasta de teste com a chave "abrir sessões" ligada e confira no Chrome (o painel só é testado no Chrome), em 1440 e em 375 de largura:

```bash
D="$(mktemp -d)"; printf '{"features":{"launch":true}}\n' > "$D/config.json"
PAINEL_DIR="$D" PAINEL_PORT=7790 PAINEL_DESCOBRIR=0 node src/server.js
```

Abra `http://127.0.0.1:7790` e uma sessão de terminal qualquer no Mac, para o projeto entrar nas pastas vistas. Na Nova demanda: o cartão do Mac marcado com "Sugerida" e laranja, a linha "Rede do projeto: internet" debaixo do Projeto, o caminho curto debaixo dos cartões e o botão "Abrir no Mac". Com a vps-dev na lista `maquinas` e uma sessão de lá vista, os dois cartões aparecem como no `Main` do layout. Pare o servidor no fim.

- [ ] **Step 9: Commit**

```bash
git add public/nova-demanda.js public/session-actions.js public/index.html public/ajustes.css test/nova-demanda.test.js
git commit -m "feat(nova-demanda): cartões de máquina com a sugerida, o porquê, a rede do projeto e o caminho da marcada"
```

---

### Task 13: Bloco "Escolha da máquina" nos Ajustes (layout `Ajustes`)

**Files:**
- Create: `public/ajustes-escolha.js`
- Modify: `public/ajustes.js`, `public/settings-dialog.js`, `public/index.html`, `public/ajustes.css`
- Test: `test/ajustes-escolha-tela.test.js` (novo), `test/ajustes.test.js`

- [ ] **Step 1: Escrever os testes que falham**

```js
// test/ajustes-escolha-tela.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TEXTO_DO_ESTADO, corpoDosAjustes, descartadas, redesDosPadroes, textoDoUltimoTeste } from '../public/ajustes-escolha.js';

test('as redes do Teste de rede são as dos padrões, sem repetir e sem vazio', () => {
  assert.deepEqual(redesDosPadroes([{ padrao: 'a', rede: 'oab-vpn' }, { padrao: 'b', rede: ' oab-vpn ' }, { padrao: 'c', rede: '' }, { padrao: 'd', rede: 'onebeat-vpn' }]), ['oab-vpn', 'onebeat-vpn']);
});

test('corpoDosAjustes: linha vazia sai; teste só das redes dos padrões e preenchido; limite vazio sai, o resto vira número', () => {
  const corpo = corpoDosAjustes({
    padroes: [{ padrao: ' oabrj ', rede: 'oab-vpn' }, { padrao: '', rede: '' }],
    testes: { 'oab-vpn': ' db.oab:3306 ', 'velha-vpn': 'x:1', 'onebeat-vpn': '' },
    limites: { mac: '4', 'vps-dev': '' },
  });
  assert.deepEqual(corpo, {
    padroesDeRede: [{ padrao: 'oabrj', rede: 'oab-vpn' }],
    testesDeRede: { 'oab-vpn': 'db.oab:3306' },
    limiteDeSessoes: { mac: 4 },
  });
});

test('descartadas: quantas entradas o servidor tirou por inválidas', () => {
  const corpo = { padroesDeRede: [{}, {}], testesDeRede: { a: 'x' }, limiteDeSessoes: { mac: 4 } };
  assert.equal(descartadas(corpo, { padroesDeRede: [{}], testesDeRede: {}, limiteDeSessoes: { mac: 4 }, canChange: true }), 2);
  assert.equal(descartadas(corpo, corpo), 0);
});

test('o estado de cada rede e a hora do último teste', () => {
  assert.deepEqual(TEXTO_DO_ESTADO, { alcanca: 'alcança', 'nao-alcanca': 'não alcança', 'nao-testada': 'não testada' });
  assert.equal(textoDoUltimoTeste(new Date(2026, 11, 6, 21, 58).getTime()), 'Último teste às 21:58.');
  assert.equal(textoDoUltimoTeste(null), 'Ainda sem teste.');
});
```

Em `test/ajustes.test.js`, as duas listas de blocos ganham `escolha` depois de `aviso`:

```js
  assert.deepEqual(janela.blocos, ['chaves', 'aparelho', 'aviso', 'escolha', 'parear', 'sobre']);
```

```js
  assert.deepEqual(janela.blocos, ['aparelho', 'chaves', 'aviso', 'escolha', 'sobre']);
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `node --test test/ajustes-escolha-tela.test.js test/ajustes.test.js`
Expected: FAIL.

- [ ] **Step 3: `public/ajustes.js`**

```js
  blocos: Object.freeze(['chaves', 'aparelho', 'aviso', 'escolha', 'parear', 'sobre']),
```

```js
  blocos: Object.freeze(['aparelho', 'chaves', 'aviso', 'escolha', 'sobre']),
```

- [ ] **Step 4: Criar `public/ajustes-escolha.js`**

```js
// public/ajustes-escolha.js
// Bloco "Escolha da máquina" dos Ajustes (spec do PR 2, 3.7; layout "Ajustes"): a rede de cada projeto, o teste
// de rede com o estado de cada máquina e o limite de sessões. Só muda no painel aberto no próprio Mac; fora dele
// os campos ficam só para ler (o servidor recusa o POST de lá).
import { el } from './format.js';

/** O mesmo padrão do servidor (src/escolha-maquina.js). */
export const LIMITE_PADRAO = 4;
export const TEXTO_DO_ESTADO = Object.freeze({ alcanca: 'alcança', 'nao-alcanca': 'não alcança', 'nao-testada': 'não testada' });
const NOTA = 'Só muda daqui deste Mac; pelo túnel, estes ajustes ficam só para leitura.';

/** As redes do Teste de rede: as dos padrões, sem repetir, na ordem. */
export const redesDosPadroes = (padroes) => [...new Set(padroes.map((p) => p.rede.trim()).filter(Boolean))];

/** Os campos da tela → corpo do POST /api/ajustes/escolha (o servidor valida de novo e descarta o inválido). */
export function corpoDosAjustes({ padroes, testes, limites }) {
  return {
    padroesDeRede: padroes.map((p) => ({ padrao: p.padrao.trim(), rede: p.rede.trim() })).filter((p) => p.padrao || p.rede),
    testesDeRede: Object.fromEntries(redesDosPadroes(padroes).map((rede) => [rede, (testes[rede] ?? '').trim()]).filter(([, valor]) => valor)),
    limiteDeSessoes: Object.fromEntries(Object.entries(limites).filter(([, valor]) => String(valor).trim()).map(([id, valor]) => [id, Number(valor)])),
  };
}

const contar = (a) => a.padroesDeRede.length + Object.keys(a.testesDeRede).length + Object.keys(a.limiteDeSessoes).length;
/** Quantas entradas o servidor tirou por inválidas (o que foi × o que ficou valendo). */
export const descartadas = (corpo, salvo) => contar(corpo) - contar(salvo);

export function textoDoUltimoTeste(testadoEm) {
  if (!testadoEm) return 'Ainda sem teste.';
  return `Último teste às ${new Date(testadoEm).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}.`;
}

/** O bloco dentro de #escolha-ajustes. carregar() a cada vez que a janela abre. */
export function createAjustesEscolha({ api }) {
  const raiz = document.getElementById('escolha-ajustes');
  const feedback = el('p', 'act-note');
  feedback.setAttribute('role', 'status');
  /** A última leitura do servidor (máquinas, teste, canChange) e os campos como estão na tela. */
  let dados = null;
  let padroes = [];
  let testes = {};
  let limites = {};
  /** A seção do teste é trocada sozinha quando muda o nome de uma rede: o foco fica no campo que se digita. */
  let teste = null;

  const campo = (classe, valor, rotulo, aoMudar) => {
    const input = el('input', `escolha-campo ${classe}`.trim());
    input.value = valor;
    input.setAttribute('aria-label', rotulo);
    input.disabled = !dados.canChange;
    input.addEventListener('input', () => aoMudar(input.value));
    return input;
  };
  const secao = (titulo, texto, ...conteudo) => {
    const node = el('section', 'escolha-secao');
    node.append(el('h4', 'escolha-titulo', titulo), el('p', 'escolha-texto', texto), ...conteudo);
    return node;
  };
  const trocarPadrao = (i, mudanca) => { padroes = padroes.map((p, j) => (j === i ? { ...p, ...mudanca } : p)); };

  function secaoPadroes() {
    const grade = el('div', 'escolha-grade escolha-padroes');
    grade.append(el('span', 'escolha-rotulo', 'Padrão'), el('span', 'escolha-rotulo', 'Rede'), el('span'));
    padroes.forEach((p, i) => {
      const remover = el('button', 'escolha-remover', '✕');
      remover.type = 'button';
      remover.setAttribute('aria-label', `Remover o padrão ${p.padrao || i + 1}`);
      remover.disabled = !dados.canChange;
      remover.addEventListener('click', () => {
        padroes = padroes.filter((_, j) => j !== i);
        pintar();
      });
      grade.append(
        campo('escolha-codigo', p.padrao, `Padrão ${i + 1}`, (valor) => trocarPadrao(i, { padrao: valor })),
        campo('', p.rede, `Rede do padrão ${i + 1}`, (valor) => {
          trocarPadrao(i, { rede: valor });
          pintarTeste();
        }),
        remover,
      );
    });
    const mais = el('button', 'escolha-mais', '+ Padrão');
    mais.type = 'button';
    mais.hidden = !dados.canChange;
    mais.addEventListener('click', () => {
      padroes = [...padroes, { padrao: '', rede: '' }];
      pintar();
      const campos = raiz.querySelectorAll('.escolha-padroes input');
      campos[campos.length - 2]?.focus();
    });
    return secao('Rede de cada projeto', 'Palavras separadas por "|", comparadas com cada trecho do caminho. O primeiro que casar vale; sem nenhum, internet.', grade, mais);
  }

  function secaoTeste() {
    const grade = el('div', 'escolha-grade escolha-teste');
    grade.style.setProperty('--colunas', String(dados.maquinas.length));
    grade.append(el('span', 'escolha-rotulo', 'Rede'), el('span', 'escolha-rotulo', 'Host:porta'), ...dados.maquinas.map((m) => el('span', 'escolha-rotulo', m.nome)));
    redesDosPadroes(padroes).forEach((rede) => {
      const host = campo('escolha-codigo', testes[rede] ?? '', `Host de teste da ${rede}`, (valor) => { testes = { ...testes, [rede]: valor }; });
      host.placeholder = 'host:porta';
      grade.append(el('span', 'escolha-rede', rede), host, ...dados.maquinas.map((m) => {
        const estado = dados.teste.redes[rede]?.[m.id] ?? 'nao-testada';
        const node = el('span', 'escolha-estado', TEXTO_DO_ESTADO[estado]);
        node.dataset.estado = estado;
        return node;
      }));
    });
    const texto = 'A cada 30 s, cada máquina tenta uma conexão de 2 s com o host da rede. Internet não é testada.';
    return secao('Teste de rede', texto, grade, el('span', 'escolha-texto', textoDoUltimoTeste(dados.teste.testadoEm)));
  }

  function pintarTeste() {
    const nova = secaoTeste();
    teste.replaceWith(nova);
    teste = nova;
  }

  function secaoLimite() {
    const linha = el('div', 'escolha-limites');
    dados.maquinas.forEach((m) => {
      const rotulo = el('label', 'escolha-limite', m.nome);
      const numero = el('input', 'escolha-campo escolha-numero');
      Object.assign(numero, { type: 'number', min: '1', max: '50', placeholder: String(LIMITE_PADRAO), value: String(limites[m.id] ?? ''), disabled: !dados.canChange });
      numero.addEventListener('input', () => { limites = { ...limites, [m.id]: numero.value }; });
      rotulo.append(numero);
      linha.append(rotulo);
    });
    return secao('Limite de sessões', `Contam as sessões vivas na máquina, do painel e de fora dele. Máquina sem valor: ${LIMITE_PADRAO}.`, linha);
  }

  function rodape() {
    const node = el('div', 'escolha-rodape');
    const salvar = el('button', 'escolha-salvar', 'Salvar');
    salvar.type = 'button';
    salvar.hidden = !dados.canChange;
    salvar.addEventListener('click', () => gravar(salvar));
    node.append(el('span', 'escolha-texto', NOTA), salvar);
    return node;
  }

  function pintar() {
    teste = secaoTeste();
    raiz.replaceChildren(secaoPadroes(), teste, secaoLimite(), rodape(), feedback);
  }

  function aplicar(lidos) {
    dados = lidos;
    padroes = lidos.padroesDeRede.map((p) => ({ ...p }));
    testes = { ...lidos.testesDeRede };
    limites = { ...lidos.limiteDeSessoes };
    pintar();
  }

  async function gravar(botao) {
    const corpo = corpoDosAjustes({ padroes, testes, limites });
    botao.disabled = true;
    feedback.textContent = 'salvando…';
    try {
      const salvo = await api.post('/api/ajustes/escolha', corpo);
      aplicar(salvo);
      const fora = descartadas(corpo, salvo);
      feedback.textContent = fora > 0 ? `Salvo. ${fora === 1 ? 'Uma entrada inválida ficou' : `${fora} entradas inválidas ficaram`} de fora.` : 'Salvo.';
    } catch (error) {
      feedback.textContent = `Não salvou: ${error.message}`;
      botao.disabled = false;
    }
  }

  return {
    async carregar() {
      feedback.textContent = '';
      try {
        aplicar(await api.get('/api/ajustes/escolha'));
      } catch (error) {
        raiz.replaceChildren(feedback);
        feedback.textContent = `Não consegui ler a escolha da máquina (${error.message}).`;
      }
    },
  };
}
```

- [ ] **Step 5: HTML, a janela e o CSS**

Em `public/index.html`, dentro de `#settings-blocos`, logo depois do `<div class="ajustes-bloco" data-bloco="aviso">…</div>` (a ordem na tela vem de `ajustes.js`):

```html
        <section class="ajustes-bloco" data-bloco="escolha" aria-labelledby="escolha-titulo">
          <h3 id="escolha-titulo" class="settings-section">Escolha da máquina</h3>
          <p class="escolha-intro">Na Nova demanda o painel sugere a máquina menos ocupada entre as que têm a pasta, alcançam a rede do projeto e não estão no limite.</p>
          <div id="escolha-ajustes" class="escolha"></div>
        </section>
```

Em `public/settings-dialog.js`:

```js
import { createAjustesEscolha } from './ajustes-escolha.js';
```

logo depois de `const feedback = $('settings-feedback');`:

```js
  const escolha = createAjustesEscolha({ api });
```

e em `open`, logo depois de `if (!dialog.open) dialog.showModal();`:

```js
    escolha.carregar();
```

No fim de `public/ajustes.css`:

```css
/* PR 2: Escolha da máquina. Três seções em vidro, campos de 40px, o estado da rede com o ponto da Nova demanda. */
#settings .escolha { display: flex; flex-direction: column; gap: 14px; }
#settings :is(.escolha-intro, .escolha-texto) { margin: 0; font-size: var(--cb-letra-p); line-height: 1.45; color: var(--cb-tinta-dim); }
#settings .escolha-secao { display: flex; flex-direction: column; gap: 10px; padding: 16px 18px; border: 1px solid var(--cb-fosco-borda); border-radius: var(--cb-raio-g); background: var(--cb-fosco-fundo); }
#settings .escolha-titulo { margin: 0; font-size: var(--cb-letra-m); font-weight: 600; color: var(--cb-tinta-forte); }
#settings .escolha-grade { display: grid; gap: 8px 12px; align-items: center; }
#settings .escolha-padroes { grid-template-columns: minmax(0, 2fr) minmax(0, 1fr) 44px; }
#settings .escolha-teste { grid-template-columns: 120px minmax(0, 1fr) repeat(var(--colunas), minmax(0, 110px)); }
#settings .escolha-rotulo { font-size: var(--cb-letra-mini); color: var(--cb-tinta-rotulo); }
#settings .escolha-campo {
  height: 40px;
  box-sizing: border-box;
  padding: 0 12px;
  border: 1px solid var(--cb-linha-forte);
  border-radius: var(--cb-raio-m);
  background: color-mix(in srgb, var(--cb-ceu-fundo) 50%, transparent);
  color: var(--cb-tinta);
  font: 400 var(--cb-letra-m) / 1 var(--cb-fonte-texto);
}
#settings .escolha-campo:focus-visible { outline: 2px solid var(--cb-link); outline-offset: 1px; border-color: transparent; }
#settings .escolha-campo:disabled { opacity: 0.6; }
#settings .escolha-codigo { font-family: var(--cb-fonte-codigo); }
#settings .escolha-numero { width: 72px; }
#settings .escolha-rede { font-weight: 600; }
#settings .escolha-remover { width: 44px; height: 40px; border: 1px solid var(--cb-linha-forte); border-radius: var(--cb-raio-m); background: transparent; color: var(--cb-tinta-suave); cursor: pointer; }
#settings .escolha-mais { align-self: flex-start; height: 40px; padding: 0 14px; border: 1px dashed var(--cb-linha-forte); border-radius: var(--cb-raio-pilula); background: transparent; color: var(--cb-tinta-suave); cursor: pointer; }
#settings .escolha-estado { display: flex; align-items: center; gap: 6px; font-size: var(--cb-letra-p); color: var(--cb-tinta-dim); }
#settings .escolha-estado::before { content: ''; width: 7px; height: 7px; box-sizing: border-box; border: 1.5px dashed currentColor; border-radius: 999px; }
#settings .escolha-estado[data-estado="alcanca"] { color: var(--cb-tinta-suave); }
#settings .escolha-estado[data-estado="alcanca"]::before { border: 0; background: var(--cb-parada); }
#settings .escolha-estado[data-estado="nao-alcanca"] { color: var(--cb-erro); }
#settings .escolha-estado[data-estado="nao-alcanca"]::before { border-style: solid; }
#settings .escolha-limites { display: flex; flex-wrap: wrap; gap: 20px; }
#settings .escolha-limite { display: flex; align-items: center; gap: 10px; font-size: var(--cb-letra-m); }
#settings .escolha-rodape { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
#settings .escolha-salvar { height: 44px; padding: 0 22px; border: 0; border-radius: var(--cb-raio-pilula); background: var(--cb-marca); color: var(--cb-tinta-sobre-claro); font-weight: 700; cursor: pointer; }
#settings .escolha-salvar:disabled { opacity: 0.5; cursor: default; }
#settings :is(.escolha-remover, .escolha-mais, .escolha-salvar):focus-visible { outline: 2px solid var(--cb-link); outline-offset: 2px; }
@media (max-width: 560px) {
  #settings .escolha-teste { grid-template-columns: minmax(0, 1fr) repeat(var(--colunas), minmax(0, 90px)); }
  #settings .escolha-teste .escolha-campo { grid-column: 1 / -1; }
}
```

- [ ] **Step 6: Rodar tudo e olhar a tela no Chrome**

Run: `npm test`
Expected: PASS.

Suba o painel como na Task 12 e abra ⚙ no Chrome, em 1440 e em 375: as três seções como no layout `Ajustes`, o estado de cada rede por máquina, a nota e Salvar. Mude um limite, Salvar, e confira o `config.json` da pasta de teste. Pelo túnel (ou com `X-Forwarded-For`), os campos aparecem desligados e sem Salvar.

- [ ] **Step 7: Commit**

```bash
git add public/ajustes-escolha.js public/ajustes.js public/settings-dialog.js public/index.html public/ajustes.css test/ajustes-escolha-tela.test.js test/ajustes.test.js
git commit -m "feat(ajustes): bloco Escolha da máquina com a rede de cada projeto, o teste de rede e o limite de sessões"
```

---

### Task 14: Documentação (spec 3.10)

**Files:**
- Modify: `GLOSSARY.md`
- Modify: `docs/estudos/arquitetura-ferramenta-central.md` (se ela não estiver na `main`, copie-a da worktree `vigiar-painel-2faf2d` junto com a spec, como no começo do plano)

- [ ] **Step 1: `GLOSSARY.md`**

Em `### Máquinas`, depois do termo **Sem leitura**:

```markdown
**Escolha da máquina**:
A sugestão de onde abrir uma demanda nova: entre as **Máquinas** que têm a pasta do projeto, alcançam a rede dele
e não estão no limite de sessões nem com **Carga** crítica, a de menor **Ocupação**; no empate, o Mac. Dá para abrir
em outra; o painel diz por que não a sugeriu.
_Evitar_: balanceamento, roteamento

**Ocupação**:
O quanto uma **Máquina** está tomada, para a **Escolha da máquina**: o maior entre as sessões vivas sobre o limite
dela e o peso da **Carga** (normal 0; alta e sem leitura, meio).
_Evitar_: uso, lotação

**Teste de rede**:
Uma conexão TCP de 2 s, a cada 30 s, de cada **Máquina** ao host de uma rede (a VPN de um cliente): alcança, não
alcança ou não testada. A rede de um projeto vem de um padrão do caminho dele; internet não é testada.
_Evitar_: ping, health check
```

Em `## Relações`, depois da linha sobre agir nas Máquinas:

```markdown
- Uma **Máquina** sem a rede do projeto, no limite ou com **Carga** crítica não é sugerida na **Escolha da
  máquina**, mas pode ser escolhida assim mesmo
```

- [ ] **Step 2: `arquitetura-ferramenta-central.md`, seção 4.9**

Troque o parágrafo `**Como a sessão roda na VPS (Testado em 06/12/2026, …)**` por:

```markdown
**Como a sessão roda na VPS (Feito no PR 2)**: o servidor continua um só, no Mac. Para a VPS, o motor passa ao `query` do Agent SDK a opção `spawnClaudeCodeProcess`, que abre `ssh vps-dev 'cd <pasta> && exec env -u … claude …'` com o `claude` do Mac como executável e uma pasta do Mac como `cwd` local (`src/remoto.js`). A conversa (stream-json), as aprovações e as perguntas passam pelo mesmo cano do ssh. Título, contexto e histórico vêm do transcript de lá, lido pelo runner da Carga. Nada novo é instalado ou aberto na VPS; o `claude` de lá já está logado no plano, e os hooks remotos saem na hora numa sessão do motor (`PAINEL_MOTOR`). Se o ssh cair, a sessão fica Desligada e volta com `resume` na mesma máquina, depois de encerrar o `claude` que sobrou lá.
```

e a tabela "Onde rodar cada coisa" e a frase de baixo por:

```markdown
| Sinal | De onde vem |
|---|---|
| Onde o repositório existe | as pastas que o painel já viu em cada máquina (tabela `pasta_vista`), casadas pelo nome da pasta |
| Que rede a tarefa precisa (VPN da OAB, da Onebeat, internet) | um padrão de palavras do caminho do projeto (`padroesDeRede`) e o teste TCP de 2 s em cada máquina (`testesDeRede`) |
| Quanto cada máquina aguenta agora | Carga das Máquinas (processador, memória, disco) |
| Quantas sessões já rodam em cada uma | as sessões vivas que o painel vê, do motor e de fora; limite por máquina nos Ajustes (`limiteDeSessoes`, 4 sem valor) |
| Dependências entre etapas | a esteira (depois): o que depende do resultado de outro vai para onde o outro rodou |

A escolha aparece na Nova demanda: a máquina sugerida vem marcada, com a linha do porquê ("Sugerida a vps-dev: é a menos ocupada. O Mac está com 3 de 4 sessões e memória alta."), e você pode trocar antes de abrir.
```

- [ ] **Step 3: Commit**

```bash
git add GLOSSARY.md docs/estudos/arquitetura-ferramenta-central.md
git commit -m "docs: escolha da máquina, ocupação e teste de rede no glossário e na arquitetura"
```

---

### Task 15: Verificação final (critérios de aceite da spec, seção 4)

**Files:** nenhum (só conferência; o que falhar volta para a task do assunto).

- [ ] **Step 1: Testes**

Run: `npm test`
Expected: PASS, sem nenhum teste pulado além do script real do Mac fora do macOS (critério 8).

- [ ] **Step 2: Reinstalar os hooks da vps-dev (pede o OK do dono)**

Os três hooks remotos ganharam a guarda do `PAINEL_MOTOR` (Task 5) e só valem depois de reinstalados. Isso muda `~/.claude/settings.json` e `~/.config/painel-claude` na vps-dev e reinicia o painel do Mac: peça o OK do dono antes, dizendo isso.

```bash
npm run install-vps -- vps-dev
ssh vps-dev 'grep -c PAINEL_MOTOR ~/.local/share/painel-claude/hooks/*.sh'
```

Expected: `evento.sh`, `permissao.sh` e `transcript.sh` com `1` cada (a guarda); os outros, `0`.

- [ ] **Step 3: Subir o painel da branch e configurar a escolha**

Rode o painel do branch no lugar do instalado (o dono diz como prefere: `launchctl` do serviço apontando para a worktree, ou `npm start` com o serviço parado). Nos Ajustes (⚙, no Mac): chave "abrir sessões" ligada; em Teste de rede, o `host:porta` de um servidor de HML da OAB que só responde com o Cisco ligado (o dono escolhe qual; pegue no catálogo com `db show oab-mysql-hml`, sem senha); limite do Mac 4 e da vps-dev 6. Abra antes uma sessão de terminal no Mac e outra na vps-dev num projeto `oabrj-*` que exista nas duas, para as pastas entrarem em `pasta_vista`.

- [ ] **Step 4: Roteiro manual dos critérios 1 a 7**

Anote o resultado de cada um (passou, ou o que viu).

1. `ssh vps-dev "pgrep -fa claude"` e guarde a lista. Nova demanda nesse projeto com a vps-dev marcada. Converse um turno; peça algo que use Bash (aprove uma vez e negue outra); peça uma pergunta de múltipla escolha e responda; mande um pedido longo e Interrompa; Encerrar. Rode o `pgrep` de novo: a lista é igual à de antes.
2. Durante o item 1: a sessão aparece **uma** vez na grade e nas Filas, e cada aprovação aparece **uma** vez (no painel e no celular, se houver aparelho pareado).
3. Abra outra demanda na vps-dev e, no meio de um turno, mate o `ssh` dela no Mac (`pkill -f "ssh .* vps-dev .*cd '/home/dev/projects/"`, conferindo antes com `pgrep -fa` que pega só ele). A sessão fica Desligada com o motivo. Mande uma mensagem: ela retoma na vps-dev com a conversa anterior, e `ssh vps-dev "pgrep -f '[c]laude.*<id>'"` mostra um processo só.
4. Reinicie o painel e abra o detalhe dessa sessão: o histórico aparece (lido de lá); cartão e detalhe mostram título, modelo e contexto; a caixa de mensagem funciona.
5. Desligue o Cisco, espere um ciclo (30 s) e abra a Nova demanda no projeto `oabrj-*`: o Mac não é sugerido e o cartão dele diz "sem oab-vpn agora"; no ⚙, Teste de rede mostra o Mac "não alcança".
6. Ligue o Cisco. Com 4 sessões vivas no Mac (abra de terminal), a Nova demanda sugere a vps-dev e o cartão do Mac diz "4 de 4 sessões".
7. Na vps-dev, pelo mesmo comando do motor, confira o ambiente: abra uma demanda lá com o pedido "rode `env | sort` e me mostre só os nomes das variáveis, sem os valores". Nenhuma das `VARIAVEIS_PROIBIDAS` (`src/ambiente.js`) aparece, e `PAINEL_MOTOR` aparece. Não cole valores de variáveis em lugar nenhum.

- [ ] **Step 5: Fechar**

Volte o painel instalado ao que era (o dono diz se fica o do branch). Se algum critério falhou, abra a task do assunto de novo; nada de commit "de conferência". Com tudo passando, siga para o PR (o dono pede).
