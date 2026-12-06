# PR 1 — Motor de sessões, demandas e banco: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Abrir e conduzir uma sessão do Claude Code pelo painel, de ponta a ponta no Mac, a partir de uma Demanda (modo Livre), com a conversa ao vivo no detalhe e a medição de cada turno no SQLite.

**Architecture:** Um motor (`src/motor.js`) abre cada sessão pelo Agent SDK (`query()` com fila de entrada), apontando para o `claude` instalado e com o ambiente limpo de chaves (só o plano). O stream do SDK vira os mesmos eventos de hook que o store já entende, então grade, Filas, vigia e Avisos seguem iguais. Demandas, sessões e turnos ficam em `node:sqlite` (`src/banco.js`); a conversa não é copiada (vem da memória ao vivo ou do transcript pelo `getSessionMessages`).

**Tech Stack:** Node ≥ 22.13 (ESM, `node:sqlite`, `node:test`), `@anthropic-ai/claude-agent-sdk` 0.3.337, front em JS puro (módulos em `public/`).

**Spec:** `docs/estudos/spec-pr1-motor.md` (aprovada em 06/12/2026). **Layout:** https://claude.ai/artifact/1bHxDxThXmZtfoEkqPCnBy (aprovado).

**Onde:** worktree `.claude/worktrees/motor-sessoes`, branch `feat/motor-sessoes` (saiu da `main` em `f77b122`; a spec já está lá em `docs/estudos/`). Rode todos os comandos de dentro dela. Este plano foi escrito na worktree `vigiar-painel-2faf2d`: antes da Task 1, copie-o para `docs/superpowers/plans/` da `motor-sessoes`.

## Desvios da spec (decididos ao escrever o plano)

1. **Fila depois de Interromper.** O SDK não descarta as mensagens que estavam na fila: elas sobrevivem ao `interrupt()` (listadas em `still_queued`) e rodam no turno seguinte, e a API pública não tem como cancelar uma por uma. O plano mostra um aviso na conversa ("A mensagem que estava na fila vai no próximo turno.") em vez de "não enviada". O critério 4 muda junto (Task 14).
2. **"Desligada" só no detalhe.** A grade e os quadros mostram a sessão como parada (Situação de hoje); o detalhe mostra "Desligada" na linha da situação e o aviso na conversa. Pôr uma Situação nova em todas as Telas (cores, Clawd, relógio, display) fica fora deste PR.
3. **"+ Sessão filha" vira "+ Demanda filha"**: a mesma janela, com a pasta da mãe, e a filha fica ligada à mãe no painel.
4. **Encerrar uma sessão do motor não depende do Ajuste "Fechar e apagar"** (ele é sobre `claude stop`/`rm`). Apagar não existe para ela.

## Mapa de arquivos

| Arquivo | Muda | Responsabilidade |
|---|---|---|
| `package.json`, `package-lock.json` | muda | dependência exata do SDK; `engines.node >=22.13` |
| `instalar.sh` | muda | Node 22.13 e `npm ci --omit=dev --omit=optional` no destino |
| `src/medicao.js` | novo | retrato acumulado do `result` e diferença por turno (puro) |
| `src/banco.js` | novo | SQLite: migrações, demanda, sessão, turno, turno_modelo, medição |
| `src/demandas.js` | novo | validação do pedido de Nova demanda e o registro da demanda (puro) |
| `src/ambiente.js` | novo | ambiente do processo do `claude` sem credenciais e a garantia do plano (puro) |
| `src/permissions.js` | muda | tempo-limite por chamada e `cancelSession` |
| `src/permissao-motor.js` | novo | `canUseTool` do SDK em cima dos pedidos do painel |
| `src/state.js`, `src/store.js` | muda | marca de sessão do motor, Desligada, imune à limpeza das 12 h |
| `src/motor-eventos.js` | novo | stream do SDK → eventos de hook e itens da conversa (puro) |
| `src/motor.js` | novo | o motor: abrir, enviar, interromper, encerrar, retomar, conversa, semear |
| `src/actions.js` | muda | `POST /api/demandas`, `interrupt`, mensagem/fechar da sessão do motor; sai `POST /api/sessions` |
| `src/control.js` | muda | sai o `launch` (`claude --bg`); ficam `stop` e `rm` |
| `src/panel-data.js` | muda | ligar filha à mãe sem id curto |
| `src/server.js` | muda | liga banco e motor, ignora hooks das sessões do motor, detalhe com conversa |
| `hooks/permissao.sh`, `hooks/enviar-evento.sh`, `hooks/esperar-mensagem.sh` | muda | saem na hora com `PAINEL_MOTOR` |
| `public/nova-demanda.js` (era `nova-sessao.js`) | renomeia e muda | o pedido de Nova demanda (puro) |
| `public/index.html`, `public/ajustes.css`, `public/ajustes.js`, `public/session-actions.js`, `public/app.js` | muda | janela Nova demanda; Interromper e Encerrar |
| `public/conversa.js` | novo | linhas da conversa, passos recolhidos, medição em texto (puro) |
| `public/detail-conversa.js` | novo | desenha a conversa e a demanda no detalhe |
| `public/detail.js`, `public/detail.css`, `public/detalhe-topo.js`, `public/acoes.js` | muda | conversa ao vivo, Desligada, caixa de mensagem da sessão do motor |
| `docs/adr/0006-…md`, `docs/tecnico.md`, `GLOSSARY.md`, `README.md` | muda | documentação |

Testes novos: `test/medicao.test.js`, `test/banco.test.js`, `test/demandas.test.js`, `test/ambiente.test.js`, `test/permissao-motor.test.js`, `test/motor-eventos.test.js`, `test/motor.test.js`, `test/hooks-motor.test.js`, `test/conversa.test.js`, `test/nova-demanda.test.js` (era `nova-sessao.test.js`). Mudam: `test/permissions.test.js`, `test/state.test.js`, `test/actions.test.js`, `test/control.test.js`, `test/panel-data.test.js`, `test/detalhe-topo.test.js`.

Comandos de teste: um arquivo com `node --test test/<arquivo>.test.js`; tudo com `npm test`.

---

### Task 1: Dependência do SDK, Node 22.13 e instalador

**Files:**
- Modify: `package.json`
- Create: `package-lock.json` (gerado)
- Modify: `instalar.sh`

- [ ] **Step 1: Instalar o SDK com versão exata, sem os binários opcionais**

```bash
npm install --save-exact --omit=optional @anthropic-ai/claude-agent-sdk@0.3.337
```

Expected: `package.json` ganha `"dependencies": { "@anthropic-ai/claude-agent-sdk": "0.3.337" }` e nasce o `package-lock.json`. As dependências par (`@anthropic-ai/sdk`, `@modelcontextprotocol/sdk`, `zod`) entram sozinhas.

- [ ] **Step 2: Fixar o Node**

Em `package.json`, troque `"node": ">=20"` por `"node": ">=22.13"`.

- [ ] **Step 3: Conferir que o SDK carrega e que o `node:sqlite` existe**

```bash
node -e "Promise.all([import('@anthropic-ai/claude-agent-sdk'), import('node:sqlite')]).then(([s, q]) => console.log(typeof s.query, typeof s.getSessionMessages, typeof q.DatabaseSync))"
```

Expected: `function function function` (e um `ExperimentalWarning` do SQLite no stderr, que é esperado).

- [ ] **Step 4: Instalador: Node 22.13 e `npm ci` no destino**

Em `instalar.sh`, troque o bloco que confere a versão do Node (de `NODE_MAJOR=` até o `say "✔ Node.js $(node -v)"`) por:

```bash
# Node 22.13 ou mais novo: o banco usa o node:sqlite, que existe sem flag a partir dele.
if ! node -e 'const [a, b] = process.versions.node.split(".").map(Number); process.exit(a > 22 || (a === 22 && b >= 13) ? 0 : 1)'; then
  say "O Node.js daqui é a versão $(node -v); o painel precisa da 22.13 ou mais nova. Atualize e rode de novo."
  exit 1
fi
say "✔ Node.js $(node -v)"
```

Troque também a mensagem de instalar o Node (`Instale o Node.js 20 ou mais novo`) por `Instale o Node.js 22.13 ou mais novo`, e o comentário `# 1. Node 20 ou mais novo` por `# 1. Node 22.13 ou mais novo`.

Logo depois do bloco `# 3. Copia o app…` (depois do `fi` dele) e antes de `# 4. Hooks, status line e serviço`, acrescente:

```bash
# 3b. Dependências: só o Agent SDK (o motor de sessões). Sem os binários opcionais (~390 MB): o painel usa o
#     claude instalado.
( cd "$DEST" && npm ci --omit=dev --omit=optional --no-audit --no-fund >/dev/null ) \
  || { say "Não consegui instalar as dependências em $DEST (npm ci). Confira a internet e rode de novo."; exit 1; }
say "✔ dependências instaladas"
```

Confira que a cópia do app (bloco 3) leva o `package-lock.json` para `$DEST`; se ela copia uma lista fixa de arquivos, acrescente-o.

O `scripts/empacotar.sh` não precisa de `npm ci`: ele empacota o código sem `node_modules` (rsync com `--exclude 'node_modules'`), leva o `package-lock.json` junto, e quem recebe o zip roda o `instalar.sh`, que instala. Confira só que o lock entra no zip: `bash scripts/empacotar.sh && unzip -l dist/painel-claude-*.zip | grep package-lock.json`.

- [ ] **Step 5: Conferir a sintaxe do instalador e rodar os testes de hoje**

```bash
bash -n instalar.sh && npm test 2>&1 | tail -5
```

Expected: nenhum erro de sintaxe; os testes de hoje continuam passando (`# fail 0`).

- [ ] **Step 6: Commit**

```bash
git add package.json package-lock.json instalar.sh
git commit -m "chore: Agent SDK como dependência exata e Node 22.13 no instalador"
```

---

### Task 2: Medição do turno (`src/medicao.js`)

**Files:**
- Create: `src/medicao.js`
- Test: `test/medicao.test.js`

- [ ] **Step 1: Escrever o teste que falha**

```js
// test/medicao.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diferenca, retratoDoResult } from '../src/medicao.js';

const uso = (entrada, saida, cacheLido, cacheGravado, costUSD) => ({
  inputTokens: entrada, outputTokens: saida, cacheReadInputTokens: cacheLido, cacheCreationInputTokens: cacheGravado, costUSD,
});

test('retrato soma os modelos e usa o custo acumulado do result', () => {
  const retrato = retratoDoResult({
    total_cost_usd: 0.5,
    modelUsage: { 'claude-opus-5-5': uso(100, 20, 1000, 50, 0.4), 'claude-haiku-5-5': uso(10, 5, 0, 0, 0.1) },
  });
  const { porModelo, ...soma } = retrato;
  assert.deepEqual(soma, { custo: 0.5, entrada: 110, cacheLido: 1000, cacheGravado: 50, saida: 25 });
  assert.deepEqual(porModelo['claude-haiku-5-5'], { custo: 0.1, entrada: 10, cacheLido: 0, cacheGravado: 0, saida: 5 });
});

test('result sem números vira zeros', () => {
  assert.deepEqual(retratoDoResult({}), { custo: 0, entrada: 0, cacheLido: 0, cacheGravado: 0, saida: 0, porModelo: {} });
});

test('o turno é a diferença para o acumulado anterior', () => {
  const antes = { custo: 0.3, entrada: 100, cacheLido: 1000, cacheGravado: 50, saida: 20 };
  const agora = { custo: 0.5, entrada: 150, cacheLido: 2500, cacheGravado: 80, saida: 45 };
  assert.deepEqual(diferenca(agora, antes), { custo: 0.2, entrada: 50, cacheLido: 1500, cacheGravado: 30, saida: 25 });
});

test('sem turno anterior, o turno vale o acumulado (só os campos da medição)', () => {
  const agora = { custo: 0.5, entrada: 150, cacheLido: 0, cacheGravado: 0, saida: 45, porModelo: { x: {} } };
  assert.deepEqual(diferenca(agora, null), { custo: 0.5, entrada: 150, cacheLido: 0, cacheGravado: 0, saida: 45 });
});

test('acumulado menor que antes (um /clear zerou a conta): o turno vale o próprio acumulado', () => {
  const antes = { custo: 0.9, entrada: 900, cacheLido: 9000, cacheGravado: 90, saida: 90 };
  const agora = { custo: 0.1, entrada: 100, cacheLido: 1000, cacheGravado: 10, saida: 10 };
  assert.deepEqual(diferenca(agora, antes), agora);
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `node --test test/medicao.test.js`
Expected: FAIL com `Cannot find module '…/src/medicao.js'`.

- [ ] **Step 3: Implementar**

```js
// src/medicao.js
// Medição de um turno pelo `result` do Agent SDK. O `total_cost_usd` e o `modelUsage` são ACUMULADOS desde o
// começo da sessão (o resume continua do total salvo no transcript; um /clear zera a conta), então o turno é a
// diferença para o acumulado anterior. O custo é a estimativa de API do SDK: a conta de verdade é do plano.
export const CAMPOS = Object.freeze(['custo', 'entrada', 'cacheLido', 'cacheGravado', 'saida']);

const numero = (valor) => (Number.isFinite(valor) ? valor : 0);
// Sem isso, 0,35 − 0,3 vira 0,04999999999999999.
const arredondar = (valor) => Math.round(valor * 1e6) / 1e6;
const zerado = () => Object.fromEntries(CAMPOS.map((campo) => [campo, 0]));

/** Um item do `modelUsage` → os campos do banco. */
function doModelo(uso) {
  return {
    custo: numero(uso?.costUSD),
    entrada: numero(uso?.inputTokens),
    cacheLido: numero(uso?.cacheReadInputTokens),
    cacheGravado: numero(uso?.cacheCreationInputTokens),
    saida: numero(uso?.outputTokens),
  };
}

/** `result` do SDK → { custo, entrada, cacheLido, cacheGravado, saida, porModelo }, tudo acumulado. */
export function retratoDoResult(result) {
  const porModelo = Object.fromEntries(Object.entries(result?.modelUsage ?? {}).map(([modelo, uso]) => [modelo, doModelo(uso)]));
  const tokens = Object.values(porModelo).reduce(
    (soma, item) => Object.fromEntries(CAMPOS.map((campo) => [campo, soma[campo] + item[campo]])),
    zerado(),
  );
  return { ...tokens, custo: numero(result?.total_cost_usd), porModelo };
}

/** O turno: atual − anterior. Sem anterior, ou algum campo menor que antes (zerou): vale o próprio atual. */
export function diferenca(atual, anterior) {
  const zerou = !anterior || CAMPOS.some((campo) => atual[campo] < anterior[campo]);
  return Object.fromEntries(CAMPOS.map((campo) => [campo, arredondar(zerou ? atual[campo] : atual[campo] - anterior[campo])]));
}
```

- [ ] **Step 4: Rodar e ver passar**

Run: `node --test test/medicao.test.js`
Expected: PASS (5 testes).

- [ ] **Step 5: Commit**

```bash
git add src/medicao.js test/medicao.test.js
git commit -m "feat(motor): medição do turno pela diferença do acumulado do SDK"
```

---

### Task 3: Banco (`src/banco.js`)

**Files:**
- Create: `src/banco.js`
- Test: `test/banco.test.js`

- [ ] **Step 1: Escrever o teste que falha**

```js
// test/banco.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createBanco } from '../src/banco.js';

const DEMANDA = { id: 'd1', titulo: 'Filtro de período', pasta: '/u/dev/loja', projeto: 'loja', criadaEm: 1000 };
const SESSAO = { id: 's1', demandaId: 'd1', modo: 'livre', maquina: 'mac', modelo: 'opus', cwd: '/u/dev/loja', abertaEm: 2000 };
const medida = (custo, entrada, saida) => ({ custo, entrada, cacheLido: 0, cacheGravado: 0, saida });
const retrato = (custo, entrada, saida, porModelo = {}) => ({ ...medida(custo, entrada, saida), porModelo });
const turno = (banco, r) => banco.gravarTurno({ sessaoId: 's1', fim: 1, duracaoMs: 900, resultado: 'success', retrato: r });

function novo(arquivo = ':memory:') {
  const banco = createBanco({ arquivo });
  banco.criarDemanda(DEMANDA);
  banco.criarSessao(SESSAO);
  return banco;
}

test('guarda e lê a demanda e a sessão', () => {
  const banco = novo();
  assert.deepEqual(banco.demanda('d1'), { ...DEMANDA, concluidaEm: null });
  assert.deepEqual(banco.sessao('s1'), { ...SESSAO, encerradaEm: null });
  assert.equal(banco.sessao('nao-existe'), null);
});

test('encerrar tira a sessão das abertas, uma vez só', () => {
  const banco = novo();
  assert.deepEqual(banco.sessoesAbertas().map((s) => s.id), ['s1']);
  assert.equal(banco.encerrarSessao('s1', 3000), true);
  assert.equal(banco.encerrarSessao('s1', 4000), false);
  assert.equal(banco.sessao('s1').encerradaEm, 3000);
  assert.deepEqual(banco.sessoesAbertas(), []);
});

test('o turno grava a diferença do acumulado; a soma dos turnos bate com o último acumulado', () => {
  const banco = novo();
  assert.deepEqual(turno(banco, retrato(0.3, 100, 20)), medida(0.3, 100, 20));
  assert.deepEqual(turno(banco, retrato(0.5, 160, 45)), medida(0.2, 60, 25));
  const { turnos, total, ultimo } = banco.medicao('s1');
  assert.equal(turnos, 2);
  assert.deepEqual(total, medida(0.5, 160, 45));
  assert.deepEqual(ultimo, { duracaoMs: 900, ...medida(0.2, 60, 25) });
});

test('sem turno, a medição vem zerada', () => {
  assert.deepEqual(novo().medicao('s1'), { turnos: 0, total: medida(0, 0, 0), ultimo: null, modelos: [] });
});

test('acumulado menor que o anterior (um /clear): o turno vale o próprio acumulado', () => {
  const banco = novo();
  turno(banco, retrato(0.9, 900, 90));
  assert.deepEqual(turno(banco, retrato(0.1, 100, 10)), medida(0.1, 100, 10));
});

test('uso por modelo em linhas próprias, com a diferença de cada modelo', () => {
  const banco = novo();
  turno(banco, retrato(0.3, 100, 20, { opus: medida(0.3, 100, 20) }));
  turno(banco, retrato(0.4, 130, 30, { opus: medida(0.35, 120, 25), haiku: medida(0.05, 10, 5) }));
  assert.deepEqual(banco.medicao('s1').modelos, [
    { modelo: 'haiku', ...medida(0.05, 10, 5) },
    { modelo: 'opus', ...medida(0.35, 120, 25) },
  ]);
});

test('o arquivo sobrevive ao reinício (modo 600) e a base do resume é o último acumulado gravado', () => {
  const arquivo = join(mkdtempSync(join(tmpdir(), 'painel-banco-')), 'painel.db');
  const primeiro = novo(arquivo);
  turno(primeiro, retrato(0.4, 100, 10));
  primeiro.fechar();
  const depois = createBanco({ arquivo });
  assert.equal(turno(depois, retrato(0.7, 180, 30)).entrada, 80);
  assert.equal(depois.medicao('s1').total.entrada, 180);
  assert.equal(statSync(arquivo).mode & 0o777, 0o600);
  depois.fechar();
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `node --test test/banco.test.js`
Expected: FAIL com `Cannot find module '…/src/banco.js'`.

- [ ] **Step 3: Implementar**

```js
// src/banco.js
// Banco do painel (node:sqlite, Node ≥ 22.13, ADR 0006): demandas, sessões abertas pelo motor e a medição de cada
// turno. A conversa não vem para cá: o transcript do Claude Code é a fonte. Arquivo em DATA_DIR/painel.db, modo 600.
import { chmodSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { CAMPOS, diferenca } from './medicao.js';

/** Campo da medição → coluna do acumulado. A coluna do turno é a mesma com `_turno`. */
const COLUNA = Object.freeze({ custo: 'custo_api_usd', entrada: 'entrada', cacheLido: 'cache_lido', cacheGravado: 'cache_gravado', saida: 'saida' });
const TIPO = (campo) => (campo === 'custo' ? 'REAL' : 'INTEGER');
const COLUNAS_DE_MEDICAO = CAMPOS
  .flatMap((campo) => [`${COLUNA[campo]} ${TIPO(campo)} NOT NULL`, `${COLUNA[campo]}_turno ${TIPO(campo)} NOT NULL`])
  .join(', ');

/** Cada item é uma versão do banco (PRAGMA user_version); só se acrescenta no fim. */
const MIGRACOES = Object.freeze([
  `CREATE TABLE demanda (
     id TEXT PRIMARY KEY, titulo TEXT NOT NULL, pasta TEXT NOT NULL, projeto TEXT NOT NULL,
     criada_em INTEGER NOT NULL, concluida_em INTEGER);
   CREATE TABLE sessao (
     id TEXT PRIMARY KEY, demanda_id TEXT NOT NULL REFERENCES demanda(id), modo TEXT NOT NULL,
     maquina TEXT NOT NULL, modelo TEXT NOT NULL, cwd TEXT NOT NULL, aberta_em INTEGER NOT NULL, encerrada_em INTEGER);
   CREATE TABLE turno (
     id INTEGER PRIMARY KEY AUTOINCREMENT, sessao_id TEXT NOT NULL REFERENCES sessao(id), fim INTEGER NOT NULL,
     duracao_ms INTEGER NOT NULL, resultado TEXT NOT NULL, ${COLUNAS_DE_MEDICAO});
   CREATE INDEX turno_por_sessao ON turno(sessao_id, id);
   CREATE TABLE turno_modelo (
     turno_id INTEGER NOT NULL REFERENCES turno(id), modelo TEXT NOT NULL, ${COLUNAS_DE_MEDICAO},
     PRIMARY KEY (turno_id, modelo));`,
]);

/** As linhas do node:sqlite não têm protótipo; viram objetos comuns (e null quando não há linha). */
const plano = (linha) => (linha ? { ...linha } : null);
const soMedicao = (linha) => Object.fromEntries(CAMPOS.map((campo) => [campo, linha[campo]]));
const selecionar = (sufixo) => CAMPOS.map((campo) => `${COLUNA[campo]}${sufixo} AS ${campo}`).join(', ');
const somar = (prefixo = '') => CAMPOS.map((campo) => `COALESCE(SUM(${prefixo}${COLUNA[campo]}_turno), 0) AS ${campo}`).join(', ');
const COLUNAS_GRAVADAS = CAMPOS.flatMap((campo) => [COLUNA[campo], `${COLUNA[campo]}_turno`]);
const valores = (acumulado, turno) => CAMPOS.flatMap((campo) => [acumulado[campo], turno[campo]]);

const SESSAO = 'SELECT id, demanda_id AS demandaId, modo, maquina, modelo, cwd, aberta_em AS abertaEm, encerrada_em AS encerradaEm FROM sessao';
const DEMANDA = 'SELECT id, titulo, pasta, projeto, criada_em AS criadaEm, concluida_em AS concluidaEm FROM demanda';

function transacao(db, fazer) {
  db.exec('BEGIN');
  try {
    const resultado = fazer();
    db.exec('COMMIT');
    return resultado;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

function migrar(db) {
  const { user_version: versao } = db.prepare('PRAGMA user_version').get();
  MIGRACOES.slice(versao).forEach((sql, indice) => transacao(db, () => {
    db.exec(sql);
    db.exec(`PRAGMA user_version = ${versao + indice + 1}`);
  }));
}

/** @param {{ arquivo: string }} options caminho do arquivo, ou ':memory:' nos testes */
export function createBanco({ arquivo }) {
  const db = new DatabaseSync(arquivo);
  if (arquivo !== ':memory:') chmodSync(arquivo, 0o600);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  migrar(db);

  const insereTurno = db.prepare(`INSERT INTO turno (sessao_id, fim, duracao_ms, resultado, ${COLUNAS_GRAVADAS.join(', ')})
    VALUES (?, ?, ?, ?, ${COLUNAS_GRAVADAS.map(() => '?').join(', ')})`);
  const insereModelo = db.prepare(`INSERT INTO turno_modelo (turno_id, modelo, ${COLUNAS_GRAVADAS.join(', ')})
    VALUES (?, ?, ${COLUNAS_GRAVADAS.map(() => '?').join(', ')})`);

  /** O último acumulado gravado da sessão, com o de cada modelo; null se ela ainda não teve turno. */
  function ultimoRetrato(sessaoId) {
    const linha = db.prepare(`SELECT id, ${selecionar('')} FROM turno WHERE sessao_id = ? ORDER BY id DESC LIMIT 1`).get(sessaoId);
    if (!linha) return null;
    const modelos = db.prepare(`SELECT modelo, ${selecionar('')} FROM turno_modelo WHERE turno_id = ?`).all(linha.id);
    return { ...soMedicao(linha), porModelo: Object.fromEntries(modelos.map((m) => [m.modelo, soMedicao(m)])) };
  }

  return {
    criarDemanda({ id, titulo, pasta, projeto, criadaEm }) {
      db.prepare('INSERT INTO demanda (id, titulo, pasta, projeto, criada_em) VALUES (?, ?, ?, ?, ?)').run(id, titulo, pasta, projeto, criadaEm);
    },
    demanda: (id) => plano(db.prepare(`${DEMANDA} WHERE id = ?`).get(id)),
    criarSessao({ id, demandaId, modo, maquina, modelo, cwd, abertaEm }) {
      db.prepare('INSERT INTO sessao (id, demanda_id, modo, maquina, modelo, cwd, aberta_em) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(id, demandaId, modo, maquina, modelo, cwd, abertaEm);
    },
    sessao: (id) => plano(db.prepare(`${SESSAO} WHERE id = ?`).get(id)),
    sessoesAbertas: () => db.prepare(`${SESSAO} WHERE encerrada_em IS NULL ORDER BY aberta_em`).all().map(plano),
    /** true se mudou (a sessão estava aberta). */
    encerrarSessao: (id, quando) => db.prepare('UPDATE sessao SET encerrada_em = ? WHERE id = ? AND encerrada_em IS NULL').run(quando, id).changes > 0,
    /** Grava o acumulado do `result` e a diferença para o turno anterior; devolve a diferença (o turno). */
    gravarTurno({ sessaoId, fim, duracaoMs, resultado, retrato }) {
      const anterior = ultimoRetrato(sessaoId);
      const turno = diferenca(retrato, anterior);
      transacao(db, () => {
        const { lastInsertRowid } = insereTurno.run(sessaoId, fim, duracaoMs, resultado, ...valores(retrato, turno));
        Object.entries(retrato.porModelo ?? {}).forEach(([modelo, acumulado]) => {
          insereModelo.run(lastInsertRowid, modelo, ...valores(acumulado, diferenca(acumulado, anterior?.porModelo?.[modelo] ?? null)));
        });
      });
      return turno;
    },
    /** Soma dos turnos da sessão, o último turno e o total por modelo. */
    medicao(sessaoId) {
      const total = db.prepare(`SELECT COUNT(*) AS turnos, ${somar()} FROM turno WHERE sessao_id = ?`).get(sessaoId);
      const ultimo = db.prepare(`SELECT duracao_ms AS duracaoMs, ${selecionar('_turno')} FROM turno WHERE sessao_id = ? ORDER BY id DESC LIMIT 1`).get(sessaoId);
      const modelos = db.prepare(`SELECT m.modelo AS modelo, ${somar('m.')} FROM turno_modelo m JOIN turno t ON t.id = m.turno_id
        WHERE t.sessao_id = ? GROUP BY m.modelo ORDER BY m.modelo`).all(sessaoId);
      return { turnos: total.turnos, total: soMedicao(total), ultimo: plano(ultimo), modelos: modelos.map(plano) };
    },
    fechar: () => db.close(),
  };
}
```

- [ ] **Step 4: Rodar e ver passar**

Run: `node --test test/banco.test.js`
Expected: PASS (7 testes). Se um total por modelo vier como `0.35000000000000003`, arredonde as somas em `medicao` com o mesmo `Math.round(v * 1e6) / 1e6` de `src/medicao.js` (exporte-o de lá como `arredondar`) e rode de novo.

- [ ] **Step 5: Commit**

```bash
git add src/banco.js test/banco.test.js
git commit -m "feat(motor): banco SQLite com demanda, sessão e medição por turno e por modelo"
```

---

### Task 4: Demandas (`src/demandas.js`)

**Files:**
- Create: `src/demandas.js`
- Test: `test/demandas.test.js`

- [ ] **Step 1: Escrever o teste que falha**

```js
// test/demandas.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MODELOS, novaDemanda, pedidoDeDemanda } from '../src/demandas.js';

const PASTAS = ['/u/dev/loja'];
const BOM = { titulo: '  Filtro   de período ', pasta: '/u/dev/loja', modelo: 'sonnet', pedido: ' Investigue a consulta. ', vigiar: true };

test('pedido válido sai limpo', () => {
  assert.deepEqual(pedidoDeDemanda(BOM, PASTAS), {
    titulo: 'Filtro de período', pasta: '/u/dev/loja', modelo: 'sonnet', pedido: 'Investigue a consulta.', vigiar: true,
  });
});

test('sem modelo vale Opus; vigiar só com true', () => {
  const { modelo, vigiar } = pedidoDeDemanda({ ...BOM, modelo: undefined, vigiar: 'sim' }, PASTAS);
  assert.equal(modelo, 'opus');
  assert.equal(vigiar, false);
});

test('recusa título e pedido vazios ou longos, pasta fora da lista e modelo fora da lista fixa', () => {
  assert.throws(() => pedidoDeDemanda({ ...BOM, titulo: ' ' }, PASTAS), /título/);
  assert.throws(() => pedidoDeDemanda({ ...BOM, titulo: 'x'.repeat(121) }, PASTAS), /120/);
  assert.throws(() => pedidoDeDemanda({ ...BOM, pedido: '' }, PASTAS), /primeiro pedido/);
  assert.throws(() => pedidoDeDemanda({ ...BOM, pedido: 'x'.repeat(4001) }, PASTAS), /4000/);
  assert.throws(() => pedidoDeDemanda({ ...BOM, pasta: '/etc' }, PASTAS), /pasta de projeto da lista/);
  assert.throws(() => pedidoDeDemanda({ ...BOM, modelo: 'gpt' }, PASTAS), /opus, sonnet ou haiku/);
});

test('a demanda nova leva o projeto da pasta (worktree conta como o repositório)', () => {
  assert.deepEqual(novaDemanda({ titulo: 'T', pasta: '/u/dev/loja/.claude/worktrees/x' }, { agora: 5, id: 'd1' }), {
    id: 'd1', titulo: 'T', pasta: '/u/dev/loja/.claude/worktrees/x', projeto: 'loja', criadaEm: 5,
  });
  assert.deepEqual(MODELOS, ['opus', 'sonnet', 'haiku']);
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `node --test test/demandas.test.js`
Expected: FAIL com `Cannot find module '…/src/demandas.js'`.

- [ ] **Step 3: Implementar**

```js
// src/demandas.js
// Demanda: o trabalho que você pede ao painel, com título e projeto; vive além das sessões que trabalham nela.
// Aqui ficam a validação do pedido de Nova demanda e o registro novo. Puro (o banco guarda; src/banco.js).
// O estado calculado (em andamento, sua vez, entregue, concluída) chega com os modos (PR 3) e o log-job (PR 4).
import { randomUUID } from 'node:crypto';
import { projectOf } from './state.js';

/** Lista fixa: o motor passa o apelido ao `claude`, que escolhe a versão mais nova de cada um. */
export const MODELOS = Object.freeze(['opus', 'sonnet', 'haiku']);
export const MAX_TITULO = 120;
export const MAX_PEDIDO = 4000;

const texto = (valor) => (typeof valor === 'string' ? valor.trim() : '');

/**
 * Corpo de POST /api/demandas → campos limpos. Lança Error com a mensagem para a pessoa.
 * @param {object} corpo { titulo, pasta, modelo?, pedido, vigiar? }
 * @param {string[]} pastas pastas de projeto conhecidas (só nelas o painel abre sessão)
 */
export function pedidoDeDemanda(corpo, pastas) {
  const titulo = texto(corpo.titulo).replace(/\s+/g, ' ');
  if (!titulo) throw new Error('dê um título à demanda');
  if (titulo.length > MAX_TITULO) throw new Error(`o título passa de ${MAX_TITULO} caracteres`);
  const pedido = texto(corpo.pedido);
  if (!pedido) throw new Error('escreva o primeiro pedido');
  if (pedido.length > MAX_PEDIDO) throw new Error(`o pedido passa de ${MAX_PEDIDO} caracteres`);
  if (!pastas.includes(corpo.pasta)) throw new Error('escolha uma pasta de projeto da lista');
  const modelo = corpo.modelo ?? 'opus';
  if (!MODELOS.includes(modelo)) throw new Error('o modelo deve ser opus, sonnet ou haiku');
  return { titulo, pasta: corpo.pasta, modelo, pedido, vigiar: corpo.vigiar === true };
}

/** O registro da demanda nova (o modo é da sessão; a demanda só tem título e projeto). */
export function novaDemanda({ titulo, pasta }, { agora = Date.now(), id = randomUUID() } = {}) {
  return { id, titulo, pasta, projeto: projectOf(pasta), criadaEm: agora };
}
```

- [ ] **Step 4: Rodar e ver passar**

Run: `node --test test/demandas.test.js`
Expected: PASS (4 testes). Se `projectOf` de `src/state.js` não tirar o `/.claude/worktrees/x`, use a função que o `knownProjects` usa para o mesmo fim (`grep -n "worktrees" src/*.js`).

- [ ] **Step 5: Commit**

```bash
git add src/demandas.js test/demandas.test.js
git commit -m "feat(motor): validação da Nova demanda e o registro da demanda"
```

---

### Task 5: Ambiente sem credenciais e garantia do plano (`src/ambiente.js`)

**Files:**
- Create: `src/ambiente.js`
- Test: `test/ambiente.test.js`

- [ ] **Step 1: Escrever o teste que falha**

```js
// test/ambiente.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { VARIAVEIS_PROIBIDAS, ambienteDoMotor, motivoDaChave, motivoForaDoPlano } from '../src/ambiente.js';

test('tira chaves e provedores, põe as marcas do motor e junta pastas ao PATH, sem mexer no original', () => {
  const env = Object.fromEntries([...VARIAVEIS_PROIBIDAS.map((nome) => [nome, 'x']), ['HOME', '/u'], ['PATH', '/usr/bin'], ['CLAUDE_CODE_DEBUG', '1']]);
  const pronto = ambienteDoMotor(env, { pastas: ['/opt/node/bin', '/u/.local/bin'] });
  VARIAVEIS_PROIBIDAS.forEach((nome) => assert.equal(nome in pronto, false, nome));
  assert.equal(pronto.HOME, '/u');
  assert.equal(pronto.CLAUDE_CODE_DEBUG, '1');
  assert.equal(pronto.PATH, '/opt/node/bin:/u/.local/bin:/usr/bin');
  assert.equal(pronto.CLAUDE_CODE_EMIT_SESSION_STATE_EVENTS, '1');
  assert.equal(pronto.PAINEL_MOTOR, '1');
  assert.equal(env.ANTHROPIC_API_KEY, 'x');
});

test('a lista cobre chave, token, URL e os três provedores de nuvem', () => {
  ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_OAUTH_TOKEN', 'AWS_BEARER_TOKEN_BEDROCK', 'ANTHROPIC_BASE_URL',
    'CLAUDE_CODE_USE_BEDROCK', 'CLAUDE_CODE_USE_VERTEX', 'CLAUDE_CODE_USE_FOUNDRY']
    .forEach((nome) => assert.ok(VARIAVEIS_PROIBIDAS.includes(nome), nome));
});

test('só o plano passa: chave de API ou outro provedor dão o motivo', () => {
  assert.equal(motivoForaDoPlano({ apiKeySource: 'none', apiProvider: 'firstParty' }), null);
  assert.equal(motivoForaDoPlano({ apiProvider: 'firstParty' }), null);
  assert.match(motivoForaDoPlano({ apiKeySource: 'ANTHROPIC_API_KEY', apiProvider: 'firstParty' }), /chave de API/);
  assert.match(motivoForaDoPlano({ apiKeySource: 'none', apiProvider: 'bedrock' }), /bedrock/);
  assert.match(motivoForaDoPlano({ apiKeySource: 'none' }), /desconhecido/);
  assert.equal(motivoDaChave('none'), null);
  assert.equal(motivoDaChave(undefined), null);
  assert.match(motivoDaChave('apiKeyHelper'), /apiKeyHelper/);
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `node --test test/ambiente.test.js`
Expected: FAIL com `Cannot find module '…/src/ambiente.js'`.

- [ ] **Step 3: Implementar**

```js
// src/ambiente.js
// O processo do `claude` aberto pelo motor roda pelo plano, nunca pela API. O `env` do Agent SDK SUBSTITUI o
// ambiente inteiro, então ele nasce de uma cópia do process.env sem chaves, tokens, URL própria nem provedor de
// nuvem. Como o bloco `env` do settings.json pode recolocar variáveis depois, o motor ainda confere a conta
// (accountInfo) antes do primeiro pedido e o `apiKeySource` do init.
export const VARIAVEIS_PROIBIDAS = Object.freeze([
  'ANTHROPIC_API_KEY',
  'ANTHROPIC_AUTH_TOKEN',
  'CLAUDE_CODE_OAUTH_TOKEN',
  'AWS_BEARER_TOKEN_BEDROCK',
  'ANTHROPIC_BASE_URL',
  'CLAUDE_CODE_USE_BEDROCK',
  'CLAUDE_CODE_USE_VERTEX',
  'CLAUDE_CODE_USE_FOUNDRY',
]);

/**
 * Ambiente do `claude` aberto pelo motor. `pastas` vão na frente do PATH (o launchd não tem o PATH do terminal).
 * PAINEL_MOTOR=1 faz os hooks do painel saírem na hora: o motor já manda os eventos dessa sessão.
 */
export function ambienteDoMotor(env, { pastas = [] } = {}) {
  const limpo = Object.fromEntries(Object.entries(env).filter(([nome, valor]) => valor !== undefined && !VARIAVEIS_PROIBIDAS.includes(nome)));
  return {
    ...limpo,
    PATH: [...pastas, env.PATH ?? '/usr/bin:/bin'].join(':'),
    CLAUDE_CODE_EMIT_SESSION_STATE_EVENTS: '1',
    PAINEL_MOTOR: '1',
  };
}

/** null = sem chave de API; senão o motivo para recusar a sessão. */
export function motivoDaChave(apiKeySource) {
  return apiKeySource && apiKeySource !== 'none'
    ? `a sessão abriu com uma chave de API (${apiKeySource}); o painel só usa o plano`
    : null;
}

/** Conta do `accountInfo()` → null se está no plano; senão o motivo para recusar a sessão. */
export function motivoForaDoPlano({ apiKeySource, apiProvider }) {
  return motivoDaChave(apiKeySource)
    ?? (apiProvider === 'firstParty' ? null : `a sessão abriu pelo provedor ${apiProvider ?? 'desconhecido'}; o painel só usa o plano`);
}
```

- [ ] **Step 4: Rodar e ver passar**

Run: `node --test test/ambiente.test.js`
Expected: PASS (3 testes).

- [ ] **Step 5: Commit**

```bash
git add src/ambiente.js test/ambiente.test.js
git commit -m "feat(motor): ambiente sem credenciais e a garantia do plano"
```

---

### Task 6: Permissões sem tempo-limite e o `canUseTool` do motor

**Files:**
- Modify: `src/permissions.js` (método `wait` e novo `cancelSession`)
- Create: `src/permissao-motor.js`
- Test: `test/permissions.test.js` (acrescentar), `test/permissao-motor.test.js`

- [ ] **Step 1: Escrever os testes que falham**

Acrescente ao fim de `test/permissions.test.js` (o arquivo já importa `test`, `assert` e `createPermissions`; se não importar algum, acrescente):

```js
test('wait com timeoutMs null não expira; cancelSession resolve null só os pedidos daquela sessão', async () => {
  const permissions = createPermissions({ timeoutMs: 5, onChange: () => {} });
  const semLimite = permissions.wait({ session_id: 'a', tool_name: 'Bash', tool_input: { command: 'ls' } }, undefined, { timeoutMs: null });
  const outra = permissions.wait({ session_id: 'b', tool_name: 'Bash', tool_input: {} }, undefined, { timeoutMs: null });
  await new Promise((resolve) => { setTimeout(resolve, 20); });
  assert.equal(permissions.size(), 2);
  assert.equal(permissions.cancelSession('a'), 1);
  assert.equal(await semLimite, null);
  assert.equal(permissions.size(), 1);
  permissions.decide(permissions.forSession('b')[0].id, 'deny');
  assert.equal((await outra).behavior, 'deny');
});
```

Crie `test/permissao-motor.test.js`:

```js
// test/permissao-motor.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPermissions } from '../src/permissions.js';
import { NEGADO, SEM_RESPOSTA, criarCanUseTool } from '../src/permissao-motor.js';

const BASE = { session_id: 's1', cwd: '/u/dev/loja', transcript_path: '/t.jsonl' };
const esperar = (ms = 20) => new Promise((resolve) => { setTimeout(resolve, ms); });

function montar() {
  // timeoutMs pequeno: prova que o pedido do motor não usa o tempo-limite dos hooks.
  const permissions = createPermissions({ timeoutMs: 5, onChange: () => {} });
  const pedidos = [];
  const canUseTool = criarCanUseTool({
    permissions,
    evento: (parcial) => ({ ...BASE, ...parcial }),
    aoPedir: (evento) => pedidos.push(evento),
  });
  return { permissions, pedidos, canUseTool };
}
const sinal = () => new AbortController().signal;

test('o pedido vira PermissionRequest da sessão e espera sem tempo-limite; Permitir devolve o input', async () => {
  const { permissions, pedidos, canUseTool } = montar();
  const decisao = canUseTool('Bash', { command: 'npm test' }, { signal: sinal(), toolUseID: 't1' });
  await esperar();
  assert.deepEqual(pedidos, [{ ...BASE, hook_event_name: 'PermissionRequest', tool_name: 'Bash', tool_input: { command: 'npm test' } }]);
  permissions.decide(permissions.forSession('s1')[0].id, 'allow');
  assert.deepEqual(await decisao, { behavior: 'allow', updatedInput: { command: 'npm test' } });
});

test('Negar volta com a mensagem que o SDK exige', async () => {
  const { permissions, canUseTool } = montar();
  const decisao = canUseTool('Write', { file_path: '/x' }, { signal: sinal() });
  await esperar(1);
  permissions.decide(permissions.forSession('s1')[0].id, 'deny');
  assert.deepEqual(await decisao, { behavior: 'deny', message: NEGADO });
});

test('pergunta respondida no painel chega com as respostas em updatedInput', async () => {
  const { permissions, canUseTool } = montar();
  const input = { questions: [{ question: 'Qual data?', header: 'Data', multiSelect: false, options: [{ label: 'Vencimento', description: '' }, { label: 'Pagamento', description: '' }] }] };
  const decisao = canUseTool('AskUserQuestion', input, { signal: sinal() });
  await esperar(1);
  permissions.decide(permissions.forSession('s1')[0].id, 'allow', { 'Qual data?': 'Vencimento' });
  const { behavior, updatedInput } = await decisao;
  assert.equal(behavior, 'allow');
  assert.deepEqual(updatedInput.answers, { 'Qual data?': 'Vencimento' });
  assert.deepEqual(updatedInput.questions, input.questions);
});

test('sinal abortado ou sessão encerrada: nega com motivo e nada fica travado', async () => {
  const { permissions, canUseTool } = montar();
  const controle = new AbortController();
  const abortada = canUseTool('Edit', { file_path: '/x' }, { signal: controle.signal });
  controle.abort();
  assert.deepEqual(await abortada, { behavior: 'deny', message: SEM_RESPOSTA });
  const encerrada = canUseTool('Edit', { file_path: '/y' }, { signal: sinal() });
  await esperar(1);
  permissions.cancelSession('s1');
  assert.deepEqual(await encerrada, { behavior: 'deny', message: SEM_RESPOSTA });
  assert.equal(permissions.size(), 0);
});

test('pedido de dentro de um subagente leva o agent_id', async () => {
  const { permissions, pedidos, canUseTool } = montar();
  const decisao = canUseTool('Bash', { command: 'ls' }, { signal: sinal(), agentID: 'ag-1' });
  await esperar(1);
  assert.equal(pedidos[0].agent_id, 'ag-1');
  permissions.cancelSession('s1');
  await decisao;
});
```

O teste da pergunta depende de como `decide(id, behavior, picks)` monta o `updatedInput` (`buildAnswers` em `src/permissions.js`): leia-o antes e, se o formato das escolhas for outro (lista de rótulos por pergunta, por exemplo), ajuste o terceiro argumento do teste a ele. A ponte (passo 4) só repassa o `updatedInput`.

- [ ] **Step 2: Rodar e ver falhar**

Run: `node --test test/permissions.test.js test/permissao-motor.test.js`
Expected: FAIL (`permissions.cancelSession is not a function` e `Cannot find module '…/src/permissao-motor.js'`).

- [ ] **Step 3: Tempo-limite por chamada e `cancelSession` em `src/permissions.js`**

No objeto devolvido por `createPermissions`, troque a assinatura do `wait` e a linha do `timer`:

```js
    /**
     * Resolve com { behavior, updatedInput? } ou null (tempo esgotado, respondido no Mac, sinal abortado ou sessão
     * encerrada). `timeoutMs: null` = sem tempo-limite (sessões do motor: não há diálogo do Mac como plano B).
     */
    wait(event, signal, { timeoutMs: limite = timeoutMs } = {}) {
```

e, dentro dele, a criação do timer passa a ser:

```js
        const timer = limite === null ? null : setTimeout(() => settle(id, null), limite);
```

(o resto do `wait` fica igual; `clearTimeout(null)` no `settle` não faz nada. Se o `wait` não confere `signal?.aborted` na entrada, acrescente `if (signal?.aborted) return Promise.resolve(null);` no começo dele.)

Logo depois do `forSession`, acrescente:

```js
    /** A sessão foi encerrada: os pedidos dela saem sem decisão (o motor responde "negado" ao Claude). */
    cancelSession(sessionId) {
      const ids = [...pending.values()].filter((p) => p.sessionId === sessionId).map((p) => p.id);
      ids.forEach((id) => settle(id, null));
      return ids.length;
    },
```

(confira o nome dos campos de cada pedido guardado em `pending` — `sessionId` e `id` — e use os que o `forSession` usa.)

- [ ] **Step 4: Criar `src/permissao-motor.js`**

```js
// src/permissao-motor.js
// Ponte entre o `canUseTool` do Agent SDK e os pedidos do painel (src/permissions.js): o mesmo cartão de Permitir,
// Negar e responder pergunta das sessões de hoje, sem tempo-limite. O SDK exige `message` ao negar, e um pedido sem
// resposta (sinal abortado, sessão encerrada) vira "negado": nenhum pedido fica travado.
export const NEGADO = 'Negado pelo painel de bancada.';
export const SEM_RESPOSTA = 'O pedido foi cancelado antes de uma resposta no painel.';

/**
 * @param {{ permissions: object, evento: (parcial: object) => object, aoPedir: (evento: object) => void }} deps
 *   `evento` completa o evento com session_id, cwd e transcript_path; `aoPedir` o leva ao store (a sessão passa a
 *   "esperando você" e o Aviso nasce, como num PermissionRequest de hook).
 */
export function criarCanUseTool({ permissions, evento, aoPedir }) {
  return async (toolName, input, { signal, agentID } = {}) => {
    const pedido = evento({ hook_event_name: 'PermissionRequest', tool_name: toolName, tool_input: input, ...(agentID && { agent_id: agentID }) });
    aoPedir(pedido);
    const decisao = await permissions.wait(pedido, signal, { timeoutMs: null });
    if (!decisao) return { behavior: 'deny', message: SEM_RESPOSTA };
    if (decisao.behavior === 'deny') return { behavior: 'deny', message: NEGADO };
    return { behavior: 'allow', updatedInput: decisao.updatedInput ?? input };
  };
}
```

- [ ] **Step 5: Rodar e ver passar**

Run: `node --test test/permissions.test.js test/permissao-motor.test.js`
Expected: PASS (os de antes e os 6 novos).

- [ ] **Step 6: Commit**

```bash
git add src/permissions.js src/permissao-motor.js test/permissions.test.js test/permissao-motor.test.js
git commit -m "feat(motor): pedidos sem tempo-limite e o canUseTool do motor em cima dos cartões do painel"
```

---

### Task 7: Sessão do motor e Desligada no estado (`src/state.js`, `src/store.js`)

**Files:**
- Modify: `src/state.js` (`prune`, `toView`, nova `marcarMotor`)
- Modify: `src/store.js` (método `marcarMotor`)
- Test: `test/state.test.js` (acrescentar)

- [ ] **Step 1: Escrever o teste que falha**

Acrescente ao fim de `test/state.test.js` (acrescente `marcarMotor` ao import de `../src/state.js`; `applyEvent`, `prune`, `toView` e `STATUS` já são usados lá):

```js
test('sessão do motor: marca, Desligada para o turno e não é esquecida em 12 h', () => {
  const agora = 1_000_000;
  let sessions = applyEvent({}, { hook_event_name: 'UserPromptSubmit', session_id: 'm1', cwd: '/u/dev/loja', prompt: 'oi' }, agora);
  sessions = marcarMotor(sessions, 'm1', { desligada: false }, agora);
  assert.equal(sessions.m1.motor, true);
  assert.equal(sessions.m1.status, STATUS.WORKING);
  const desligada = marcarMotor(sessions, 'm1', { desligada: true }, agora + 5);
  assert.equal(desligada.m1.status, STATUS.IDLE);
  assert.equal(desligada.m1.detail, 'desligada');
  assert.equal(desligada.m1.statusSince, agora + 5);
  assert.equal(marcarMotor(desligada, 'm1', { desligada: true }, agora + 9), desligada);
  assert.equal(marcarMotor(desligada, 'outra', { desligada: true }, agora), desligada);
  assert.ok(prune(desligada, agora + 13 * 60 * 60_000).m1);
  const [view] = toView(desligada, agora + 5);
  assert.equal(view.motor, true);
  assert.equal(view.desligada, true);
});

test('sessão do motor encerrada sai em 10 min como as outras; sessão comum não leva os campos novos', () => {
  const agora = 1_000_000;
  let sessions = applyEvent({}, { hook_event_name: 'SessionStart', session_id: 'm1', cwd: '/u/dev/loja' }, agora);
  sessions = marcarMotor(sessions, 'm1', { desligada: false }, agora);
  sessions = applyEvent(sessions, { hook_event_name: 'SessionEnd', session_id: 'm1' }, agora);
  assert.equal(prune(sessions, agora + 11 * 60_000).m1, undefined);
  const comum = applyEvent({}, { hook_event_name: 'SessionStart', session_id: 'c1', cwd: '/u/dev/loja' }, agora);
  const [view] = toView(comum, agora);
  assert.equal('motor' in view, false);
  assert.equal('desligada' in view, false);
});
```

Antes de rodar, confira em `test/state.test.js` como os testes de hoje chamam `toView` (a assinatura e se ele devolve lista ou objeto) e ajuste a desestruturação `const [view] = …` se for outra.

- [ ] **Step 2: Rodar e ver falhar**

Run: `node --test test/state.test.js`
Expected: FAIL (`marcarMotor` não é exportado).

- [ ] **Step 3: Implementar em `src/state.js`**

Logo depois da função `markSeen`, acrescente:

```js
/**
 * Sessão aberta pelo motor do painel (src/motor.js). Desligada = sem processo (o painel reiniciou ou o claude
 * caiu): o turno que rodava não volta, e a próxima mensagem a retoma com o mesmo id.
 */
export function marcarMotor(sessions, id, { desligada }, now) {
  const current = sessions[id];
  if (!current) return sessions;
  const parou = desligada && (current.status === STATUS.WORKING || current.status === STATUS.WAITING);
  if (current.motor && current.desligada === desligada && !parou) return sessions;
  return {
    ...sessions,
    [id]: { ...current, motor: true, desligada, ...(parou && { status: STATUS.IDLE, detail: 'desligada', activity: null, statusSince: now }) },
  };
}
```

Em `prune`, troque o filtro por:

```js
  const kept = Object.entries(sessions).filter(([, s]) => {
    if (s.status === STATUS.ENDED) return now - s.statusSince < ENDED_TTL_MS;
    // A sessão do motor só sai quando é encerrada: até lá ela fica (Desligada, se não tiver processo).
    if (s.motor) return true;
    return now - s.lastEventAt < FORGET_AFTER_MS;
  });
```

(mantenha os nomes de constantes e campos que o `prune` de hoje usa; a linha nova é só a do `s.motor`.)

Em `toView`, no objeto de cada sessão, logo depois de `subagents: …`, acrescente (os campos só vêm quando verdadeiros, para o ESP32 seguir igual):

```js
      ...(s.motor && { motor: true }),
      ...(s.desligada && { desligada: true }),
```

- [ ] **Step 4: Método no store (`src/store.js`)**

Acrescente `marcarMotor` ao import de `./state.js`. No objeto devolvido, logo depois de `end(id) { … },`, acrescente:

```js
    /** Sessão do motor (src/motor.js): marca e diz se ela está Desligada (sem processo). */
    marcarMotor(id, opcoes) {
      const next = marcarMotor(sessions, id, opcoes, Date.now());
      if (next !== sessions) commit(next);
    },
```

- [ ] **Step 5: Rodar e ver passar**

Run: `node --test test/state.test.js && npm test 2>&1 | tail -3`
Expected: PASS; `# fail 0`.

- [ ] **Step 6: Commit**

```bash
git add src/state.js src/store.js test/state.test.js
git commit -m "feat(motor): sessão do motor no estado, Desligada e imune à limpeza das 12 h"
```

---

### Task 8: Stream do SDK → eventos e conversa (`src/motor-eventos.js`)

**Files:**
- Create: `src/motor-eventos.js`
- Test: `test/motor-eventos.test.js`

- [ ] **Step 1: Escrever o teste que falha**

```js
// test/motor-eventos.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { erroDoResult, eventosDaMensagem, itensDaMensagem, itensDoHistorico } from '../src/motor-eventos.js';
import { describeTool } from '../src/tools.js';

const assistente = (blocos, pai = null) => ({ type: 'assistant', parent_tool_use_id: pai, message: { content: blocos } });

test('init, ferramenta, resultado de ferramenta e fim de turno viram eventos de hook', () => {
  assert.deepEqual(eventosDaMensagem({ type: 'system', subtype: 'init' }), [{ hook_event_name: 'SessionStart' }]);
  assert.deepEqual(eventosDaMensagem(assistente([{ type: 'text', text: 'oi' }, { type: 'tool_use', name: 'Bash', input: { command: 'ls' } }])),
    [{ hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: 'ls' } }]);
  assert.deepEqual(eventosDaMensagem({ type: 'user', parent_tool_use_id: null, message: { content: [{ type: 'tool_result', content: 'ok' }] } }),
    [{ hook_event_name: 'PostToolUse' }]);
  assert.deepEqual(eventosDaMensagem({ type: 'result', subtype: 'success', is_error: false }), [{ hook_event_name: 'Stop' }]);
  assert.deepEqual(eventosDaMensagem({ type: 'result', subtype: 'error_max_turns', is_error: true }),
    [{ hook_event_name: 'StopFailure', error: 'o turno parou (error_max_turns)' }]);
});

test('o que vem de dentro de um subagente não vira evento nem item', () => {
  const dentro = assistente([{ type: 'tool_use', name: 'Read', input: { file_path: '/x' } }, { type: 'text', text: 'lendo' }], 'tool-1');
  assert.deepEqual(eventosDaMensagem(dentro), []);
  assert.deepEqual(itensDaMensagem(dentro, 5), []);
  assert.deepEqual(eventosDaMensagem({ type: 'rate_limit_event' }), []);
});

test('itens: resposta em texto, passo pela descrição da ferramenta e a falha do turno', () => {
  const itens = itensDaMensagem(assistente([{ type: 'text', text: 'Feito.' }, { type: 'tool_use', name: 'Bash', input: { command: 'npm test' } }]), 7);
  assert.deepEqual(itens, [{ tipo: 'claude', texto: 'Feito.', em: 7 }, { tipo: 'ferramenta', ferramenta: describeTool('Bash', { command: 'npm test' }), em: 7 }]);
  assert.deepEqual(itensDaMensagem({ type: 'result', is_error: true, errors: ['sem cota'] }, 8), [{ tipo: 'aviso', texto: 'sem cota', em: 8 }]);
  assert.deepEqual(itensDaMensagem(assistente([{ type: 'text', text: '  ' }]), 9), []);
});

test('histórico do transcript: seus pedidos de texto e as respostas; lembretes e resultados de ferramenta ficam de fora', () => {
  const itens = itensDoHistorico([
    { type: 'user', parent_tool_use_id: null, message: { role: 'user', content: 'Investigue a consulta' } },
    { type: 'user', parent_tool_use_id: null, message: { role: 'user', content: '<system-reminder>x</system-reminder>' } },
    { type: 'user', parent_tool_use_id: null, message: { role: 'user', content: [{ type: 'tool_result', content: 'ok' }] } },
    assistente([{ type: 'text', text: 'Achei.' }]),
    { type: 'system', parent_tool_use_id: null, message: {} },
  ]);
  assert.deepEqual(itens, [{ tipo: 'voce', texto: 'Investigue a consulta', em: null }, { tipo: 'claude', texto: 'Achei.', em: null }]);
  assert.equal(erroDoResult({ errors: ['a', '', 'b'] }), 'a; b');
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `node --test test/motor-eventos.test.js`
Expected: FAIL com `Cannot find module '…/src/motor-eventos.js'`.

- [ ] **Step 3: Implementar**

```js
// src/motor-eventos.js
// Tradução do stream do Agent SDK (src/motor.js) para o que o painel já entende: eventos de hook para o store
// (src/state.js) e itens da conversa do detalhe. Mensagens de dentro de subagentes (com parent_tool_use_id) ficam
// de fora dos dois. Puro. Cada mensagem `assistant` do stream costuma trazer um bloco só (texto ou tool_use).
import { describeTool } from './tools.js';

const MAX_TEXTO = 20_000;
const blocosDe = (mensagem) => (Array.isArray(mensagem?.content) ? mensagem.content : []);
const doTopo = (msg) => !msg?.parent_tool_use_id;
const cortar = (texto) => (texto.length > MAX_TEXTO ? `${texto.slice(0, MAX_TEXTO - 1)}…` : texto);

/** Texto da falha de um `result` com erro. */
export function erroDoResult(result) {
  const erros = Array.isArray(result?.errors) ? result.errors.filter(Boolean) : [];
  return erros.length ? erros.join('; ') : `o turno parou (${result?.subtype ?? 'erro'})`;
}

/** Mensagem do stream → eventos de hook, sem session_id, cwd e transcript_path (o motor completa). */
export function eventosDaMensagem(msg) {
  if (msg?.type === 'system' && msg.subtype === 'init') return [{ hook_event_name: 'SessionStart' }];
  if (msg?.type === 'result') return [msg.is_error ? { hook_event_name: 'StopFailure', error: erroDoResult(msg) } : { hook_event_name: 'Stop' }];
  if (!doTopo(msg)) return [];
  if (msg.type === 'assistant') {
    return blocosDe(msg.message)
      .filter((bloco) => bloco.type === 'tool_use')
      .map((bloco) => ({ hook_event_name: 'PreToolUse', tool_name: bloco.name, tool_input: bloco.input ?? {} }));
  }
  if (msg.type === 'user' && blocosDe(msg.message).some((bloco) => bloco.type === 'tool_result')) return [{ hook_event_name: 'PostToolUse' }];
  return [];
}

/** Mensagem do stream → itens da conversa: respostas do Claude, passos (ferramentas) e a falha do turno. */
export function itensDaMensagem(msg, em) {
  if (msg?.type === 'result' && msg.is_error) return [{ tipo: 'aviso', texto: erroDoResult(msg), em }];
  if (msg?.type !== 'assistant' || !doTopo(msg)) return [];
  return blocosDe(msg.message).flatMap((bloco) => {
    if (bloco.type === 'text' && bloco.text?.trim()) return [{ tipo: 'claude', texto: cortar(bloco.text), em }];
    if (bloco.type === 'tool_use') return [{ tipo: 'ferramenta', ferramenta: describeTool(bloco.name, bloco.input), em }];
    return [];
  });
}

/** Texto de um pedido seu no transcript; '' se não for pedido (resultado de ferramenta, lembrete, comando). */
function textoDoPedido(mensagem) {
  const conteudo = mensagem?.content;
  const texto = typeof conteudo === 'string'
    ? conteudo
    : blocosDe(mensagem).filter((bloco) => bloco.type === 'text').map((bloco) => bloco.text).join('\n');
  // Lembretes do sistema e comandos chegam como texto que começa com "<".
  return texto.trimStart().startsWith('<') ? '' : texto.trim();
}

/** Conversa guardada no transcript (getSessionMessages) → os mesmos itens, sem hora. */
export function itensDoHistorico(mensagens) {
  return (mensagens ?? []).filter(doTopo).flatMap((msg) => {
    if (msg.type === 'assistant') return itensDaMensagem(msg, null);
    if (msg.type !== 'user') return [];
    const texto = textoDoPedido(msg.message);
    return texto ? [{ tipo: 'voce', texto: cortar(texto), em: null }] : [];
  });
}
```

- [ ] **Step 4: Rodar e ver passar**

Run: `node --test test/motor-eventos.test.js`
Expected: PASS (4 testes). Confira antes que `src/tools.js` exporta `describeTool` (`grep -n "export function describeTool" src/tools.js`); se o nome for outro, use o que a grade usa para descrever a ferramenta da atividade.

- [ ] **Step 5: Commit**

```bash
git add src/motor-eventos.js test/motor-eventos.test.js
git commit -m "feat(motor): stream do SDK vira eventos de hook e itens da conversa"
```

---

### Task 9: O motor (`src/motor.js`)

**Files:**
- Create: `src/motor.js`
- Test: `test/motor.test.js`

- [ ] **Step 1: Escrever o teste que falha**

```js
// test/motor.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBanco } from '../src/banco.js';
import { createMotor, criarFila } from '../src/motor.js';
import { createPermissions } from '../src/permissions.js';
import { SEM_RESPOSTA } from '../src/permissao-motor.js';

const DEMANDA = { id: 'd1', titulo: 'Filtro de período', pasta: '/u/dev/loja', projeto: 'loja', criadaEm: 1 };
const PLANO = { apiKeySource: 'none', apiProvider: 'firstParty' };
const assentar = async () => { for (let i = 0; i < 6; i += 1) await new Promise((resolve) => { setImmediate(resolve); }); };
const nomes = (store) => store.eventos.map((evento) => evento.hook_event_name);
const tipos = (itens) => itens.map((item) => item.tipo);
const fim = (extra = {}) => ({ type: 'result', subtype: 'success', is_error: false, modelUsage: {}, ...extra });

/** query falso: guarda as opções, lê a fila de entrada como o SDK e entrega o que o teste empurra. */
function criarQueryFalso(conta) {
  const abertas = [];
  const query = ({ prompt, options }) => {
    const saida = criarFila();
    const q = {
      options,
      recebidas: [],
      fechada: false,
      interrupcoes: 0,
      naFila: [],
      falha: null,
      empurrar: (msg) => saida.por(msg),
      cair: () => saida.fechar(),
      quebrar: (erro) => { q.falha = erro; saida.fechar(); },
      accountInfo: async () => conta,
      interrupt: async () => { q.interrupcoes += 1; return { still_queued: q.naFila }; },
      close: () => { q.fechada = true; saida.fechar(); },
      async *[Symbol.asyncIterator]() {
        for await (const msg of saida) yield msg;
        if (q.falha) throw q.falha;
      },
    };
    (async () => { for await (const msg of prompt) q.recebidas.push(msg.message.content); })();
    abertas.push(q);
    return q;
  };
  return { query, abertas };
}

function criarStoreFalso() {
  const eventos = [];
  const marcas = [];
  const sessoes = {};
  return {
    eventos,
    marcas,
    ingest: (evento) => { eventos.push(evento); sessoes[evento.session_id] ??= { id: evento.session_id }; },
    marcarMotor: (id, { desligada }) => marcas.push([id, desligada]),
    end: (id) => eventos.push({ hook_event_name: 'SessionEnd', session_id: id }),
    get: (id) => sessoes[id],
    notify: () => {},
  };
}

function montar({ conta = PLANO, banco = null, historico = [] } = {}) {
  const { query, abertas } = criarQueryFalso(conta);
  const store = criarStoreFalso();
  const db = banco ?? createBanco({ arquivo: ':memory:' });
  if (!banco) db.criarDemanda(DEMANDA);
  const permissions = createPermissions({ timeoutMs: 570_000, onChange: () => {} });
  let n = 0;
  const motor = createMotor({
    query,
    getSessionMessages: async () => historico,
    claudePath: '/u/.local/bin/claude',
    permissions,
    store,
    banco: db,
    transcriptOf: () => null,
    agora: () => 1000,
    gerarId: () => { n += 1; return `sessao-${n}`; },
  });
  return { motor, abertas, store, banco: db, permissions };
}
const abrir = (motor, pedido = 'Investigue a consulta') => motor.abrir({ demanda: DEMANDA, modelo: 'haiku', pedido });

test('abrir: modo Livre, o claude instalado, o id escolhido antes, o ambiente limpo e o primeiro pedido na fila', async () => {
  const antes = process.env.ANTHROPIC_API_KEY;
  process.env.ANTHROPIC_API_KEY = 'chave-de-teste';
  try {
    const { motor, abertas, store, banco } = montar();
    const id = await abrir(motor);
    await assentar();
    const { options, recebidas } = abertas[0];
    assert.equal(id, 'sessao-1');
    assert.equal(options.pathToClaudeCodeExecutable, '/u/.local/bin/claude');
    assert.equal(options.cwd, '/u/dev/loja');
    assert.equal(options.model, 'haiku');
    assert.equal(options.sessionId, id);
    assert.equal('resume' in options, false);
    assert.equal('settingSources' in options, false);
    assert.equal('ANTHROPIC_API_KEY' in options.env, false);
    assert.equal(options.env.PAINEL_MOTOR, '1');
    assert.deepEqual(recebidas, ['Investigue a consulta']);
    assert.deepEqual(banco.sessao(id), { id, demandaId: 'd1', modo: 'livre', maquina: 'mac', modelo: 'haiku', cwd: '/u/dev/loja', abertaEm: 1000, encerradaEm: null });
    assert.deepEqual(nomes(store), ['SessionStart', 'UserPromptSubmit']);
    assert.deepEqual(store.marcas, [[id, false]]);
    assert.equal(motor.conhece(id), true);
    assert.equal(motor.conhece('outra'), false);
  } finally {
    if (antes === undefined) delete process.env.ANTHROPIC_API_KEY;
    else process.env.ANTHROPIC_API_KEY = antes;
  }
});

test('conta fora do plano: recusa antes do primeiro pedido, fecha e nada roda pela API', async () => {
  const { motor, abertas, store, banco } = montar({ conta: { apiKeySource: 'none', apiProvider: 'bedrock' } });
  await assert.rejects(abrir(motor), /bedrock/);
  await assentar();
  assert.equal(abertas[0].fechada, true);
  assert.deepEqual(abertas[0].recebidas, []);
  assert.equal(banco.sessao('sessao-1').encerradaEm, 1000);
  assert.deepEqual(nomes(store), ['SessionStart', 'StopFailure', 'SessionEnd']);
});

test('init com chave de API também recusa e fecha a sessão', async () => {
  const { motor, abertas, store, banco } = montar();
  const id = await abrir(motor);
  abertas[0].empurrar({ type: 'system', subtype: 'init', apiKeySource: 'ANTHROPIC_API_KEY' });
  await assentar();
  assert.equal(abertas[0].fechada, true);
  assert.equal(banco.sessao(id).encerradaEm, 1000);
  assert.deepEqual(nomes(store).slice(-2), ['StopFailure', 'SessionEnd']);
  assert.match((await motor.conversa(id)).at(-1).texto, /chave de API/);
});

test('o stream vira eventos de hook, itens da conversa e a medição do turno', async () => {
  const { motor, abertas, store, banco } = montar();
  const id = await abrir(motor, 'Rode os testes');
  const [q] = abertas;
  q.empurrar({ type: 'system', subtype: 'init', apiKeySource: 'none' });
  q.empurrar({ type: 'assistant', parent_tool_use_id: null, message: { content: [{ type: 'tool_use', name: 'Bash', input: { command: 'npm test' } }] } });
  q.empurrar({ type: 'user', parent_tool_use_id: null, message: { content: [{ type: 'tool_result', content: 'ok' }] } });
  q.empurrar({ type: 'assistant', parent_tool_use_id: 'sub', message: { content: [{ type: 'text', text: 'de dentro do subagente' }] } });
  q.empurrar({ type: 'assistant', parent_tool_use_id: null, message: { content: [{ type: 'text', text: 'Passou.' }] } });
  q.empurrar(fim({ duration_ms: 900, total_cost_usd: 0.01, modelUsage: { 'claude-haiku-5-5': { inputTokens: 10, outputTokens: 5, cacheReadInputTokens: 0, cacheCreationInputTokens: 0, costUSD: 0.01 } } }));
  await assentar();
  assert.deepEqual(nomes(store), ['SessionStart', 'UserPromptSubmit', 'SessionStart', 'PreToolUse', 'PostToolUse', 'Stop']);
  assert.equal(store.eventos[3].tool_name, 'Bash');
  assert.equal(store.eventos[3].cwd, '/u/dev/loja');
  assert.deepEqual(tipos(await motor.conversa(id)), ['voce', 'ferramenta', 'claude']);
  assert.equal(motor.seq(id), 3);
  assert.equal(banco.medicao(id).turnos, 1);
  assert.equal(banco.medicao(id).total.saida, 5);
});

test('mensagem no meio do turno entra na fila (queued); com o turno acabado, abre o seguinte (delivered)', async () => {
  const { motor, abertas } = montar();
  const id = await abrir(motor, 'primeiro');
  assert.equal(await motor.enviar(id, 'segundo'), 'queued');
  abertas[0].empurrar(fim());
  await assentar();
  assert.equal(await motor.enviar(id, 'terceiro'), 'delivered');
  await assentar();
  assert.deepEqual(abertas[0].recebidas, ['primeiro', 'segundo', 'terceiro']);
  assert.equal(abertas.length, 1);
});

test('Interromper para o turno sem erro, a sessão segue viva e a fila que sobrou é avisada', async () => {
  const { motor, abertas, store } = montar();
  const id = await abrir(motor, 'longo');
  await motor.enviar(id, 'depois');
  abertas[0].naFila = ['u1'];
  assert.deepEqual(await motor.interromper(id), { interrompida: true, naFila: 1 });
  abertas[0].empurrar(fim({ subtype: 'error_during_execution', is_error: true }));
  await assentar();
  assert.equal(abertas[0].interrupcoes, 1);
  assert.equal(abertas[0].fechada, false);
  assert.equal(nomes(store).at(-1), 'Stop');
  assert.deepEqual((await motor.conversa(id)).filter((item) => item.tipo === 'aviso').map((item) => item.texto),
    ['A mensagem que estava na fila vai no próximo turno.', 'Turno interrompido pelo painel.']);
  assert.deepEqual(await motor.interromper(id), { interrompida: false, naFila: 0 });
});

test('Encerrar com um pedido pendente: o pedido é negado, o processo fecha e a sessão sai das abertas', async () => {
  const { motor, abertas, store, banco, permissions } = montar();
  const id = await abrir(motor);
  const decisao = abertas[0].options.canUseTool('Bash', { command: 'rm -rf build' }, { signal: new AbortController().signal, toolUseID: 't1' });
  await assentar();
  assert.equal(permissions.forSession(id).length, 1);
  assert.equal(nomes(store).at(-1), 'PermissionRequest');
  assert.equal(motor.encerrar(id), true);
  assert.deepEqual(await decisao, { behavior: 'deny', message: SEM_RESPOSTA });
  assert.equal(abertas[0].fechada, true);
  assert.deepEqual(banco.sessoesAbertas(), []);
  assert.equal(nomes(store).at(-1), 'SessionEnd');
});

test('depois de reiniciar: volta Desligada; duas mensagens seguidas retomam um processo só, com o mesmo id', async () => {
  const primeiro = montar();
  const id = await abrir(primeiro.motor, 'primeiro');
  primeiro.motor.fecharTudo();
  const historico = [
    { type: 'user', parent_tool_use_id: null, message: { role: 'user', content: 'primeiro' } },
    { type: 'assistant', parent_tool_use_id: null, message: { content: [{ type: 'text', text: 'Feito.' }] } },
  ];
  const depois = montar({ banco: primeiro.banco, historico });
  depois.motor.semear();
  assert.deepEqual(nomes(depois.store), ['SessionStart']);
  assert.deepEqual(depois.store.marcas, [[id, true]]);
  const respostas = await Promise.all([depois.motor.enviar(id, 'continua'), depois.motor.enviar(id, 'e mais isto')]);
  await assentar();
  assert.equal(depois.abertas.length, 1);
  assert.equal(depois.abertas[0].options.resume, id);
  assert.equal('sessionId' in depois.abertas[0].options, false);
  assert.deepEqual(depois.abertas[0].recebidas, ['continua', 'e mais isto']);
  assert.deepEqual(respostas, ['delivered', 'queued']);
  assert.deepEqual(depois.store.marcas.at(-1), [id, false]);
  assert.deepEqual(tipos(await depois.motor.conversa(id)), ['voce', 'claude', 'voce', 'voce']);
});

test('processo que cai deixa a sessão Desligada; erro no stream vira situação de erro', async () => {
  const caiu = montar();
  const id = await abrir(caiu.motor);
  caiu.abertas[0].cair();
  await assentar();
  assert.deepEqual(caiu.store.marcas.at(-1), [id, true]);
  assert.equal((await caiu.motor.interromper(id)).interrompida, false);
  const quebrou = montar();
  const outro = await abrir(quebrou.motor);
  quebrou.abertas[0].quebrar(new Error('EPIPE'));
  await assentar();
  assert.match(quebrou.store.eventos.at(-1).error, /EPIPE/);
  assert.deepEqual(quebrou.store.marcas.at(-1), [outro, true]);
});

test('sessão encerrada não recebe mensagem', async () => {
  const { motor } = montar();
  const id = await abrir(motor);
  motor.encerrar(id);
  await assert.rejects(motor.enviar(id, 'oi'), /sessão não encontrada/);
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `node --test test/motor.test.js`
Expected: FAIL com `Cannot find module '…/src/motor.js'`.

- [ ] **Step 3: Implementar**

```js
// src/motor.js
// Motor de sessões (ADR 0006): abre e conduz sessões do Claude Code pelo Agent SDK, com o `claude` instalado e o
// login do plano, nunca pela API (src/ambiente.js). Cada sessão viva é uma consulta (`query`) com uma fila de
// entrada: o que você manda entra no turno em andamento ou abre o seguinte. O stream vira eventos de hook no store
// (grade, Filas, vigia e Avisos seguem iguais) e itens da conversa do detalhe (src/motor-eventos.js). A sessão fica
// no banco até ser encerrada; sem processo (o painel reiniciou ou o claude caiu) ela fica Desligada, e a próxima
// mensagem a retoma com o mesmo id.
import { randomUUID } from 'node:crypto';
import { dirname } from 'node:path';
import { ambienteDoMotor, motivoDaChave, motivoForaDoPlano } from './ambiente.js';
import { retratoDoResult } from './medicao.js';
import { eventosDaMensagem, itensDaMensagem, itensDoHistorico } from './motor-eventos.js';
import { criarCanUseTool } from './permissao-motor.js';

/** Itens da conversa guardados em memória por sessão (o resto continua no transcript). */
export const MAX_ITENS = 200;
const INTERROMPIDO = 'Turno interrompido pelo painel.';
const textoDaFila = (n) => (n === 1
  ? 'A mensagem que estava na fila vai no próximo turno.'
  : `As ${n} mensagens que estavam na fila vão no próximo turno.`);

/** Fila de entrada assíncrona: o que entra por `por` sai no for-await do SDK, na ordem; `fechar` encerra. */
export function criarFila() {
  const itens = [];
  let acordar = null;
  let fechada = false;
  const despertar = () => {
    const resolver = acordar;
    acordar = null;
    resolver?.();
  };
  return {
    por(item) {
      if (fechada) return;
      itens.push(item);
      despertar();
    },
    fechar() {
      fechada = true;
      despertar();
    },
    async *[Symbol.asyncIterator]() {
      for (;;) {
        while (itens.length && !fechada) yield itens.shift();
        if (fechada) return;
        await new Promise((resolve) => { acordar = resolve; });
      }
    },
  };
}

/**
 * @param {object} deps query e getSessionMessages (do SDK; falsos nos testes), claudePath, permissions, store,
 *   banco, transcriptOf(cwd, id) e, opcionais, agora(), gerarId() e onErro(contexto, erro)
 */
export function createMotor(deps) {
  const { query, getSessionMessages, claudePath, permissions, store, banco, transcriptOf } = deps;
  const { agora = Date.now, gerarId = randomUUID, onErro = () => {} } = deps;
  /** id → { q, fila, ocupada, interrompendo, encerrando } das sessões com processo. */
  const vivas = new Map();
  /** id → retomada em andamento: duas mensagens seguidas esperam a mesma. */
  const abrindo = new Map();
  /** id → { itens, seq }: seq muda a cada item novo, para o detalhe saber que deve reler. */
  const conversas = new Map();

  const eventoBase = (id) => {
    const sessao = banco.sessao(id);
    const transcript = sessao ? transcriptOf(sessao.cwd, id) : null;
    return { session_id: id, ...(sessao && { cwd: sessao.cwd }), ...(transcript && { transcript_path: transcript }) };
  };
  const emitir = (id, parcial) => store.ingest({ ...eventoBase(id), ...parcial });

  function anotar(id, novos) {
    if (!novos.length) return;
    const atual = conversas.get(id) ?? { itens: [], seq: 0 };
    conversas.set(id, { itens: [...atual.itens, ...novos].slice(-MAX_ITENS), seq: atual.seq + 1 });
    store.notify();
  }

  function fechar(viva) {
    viva.encerrando = true;
    viva.fila.fechar();
    viva.q.close();
  }

  function medir(id, result) {
    try {
      banco.gravarTurno({ sessaoId: id, fim: agora(), duracaoMs: result.duration_ms ?? 0, resultado: result.subtype ?? '', retrato: retratoDoResult(result) });
    } catch (erro) {
      onErro('medição do turno', erro);
    }
  }

  /** Fora do plano: fecha na hora, encerra no banco e mostra o motivo. Nunca roda pela API. */
  function recusar(id, viva, motivo) {
    fechar(viva);
    if (vivas.get(id) === viva) vivas.delete(id);
    permissions.cancelSession(id);
    banco.encerrarSessao(id, agora());
    emitir(id, { hook_event_name: 'StopFailure', error: motivo });
    anotar(id, [{ tipo: 'aviso', texto: motivo, em: agora() }]);
    store.end(id);
  }

  /** Sem processo: o painel continua mostrando a sessão, Desligada; a próxima mensagem a retoma. */
  function desligar(id, viva, erro) {
    if (vivas.get(id) === viva) vivas.delete(id);
    permissions.cancelSession(id);
    if (erro) {
      onErro(`sessão do motor ${id.slice(0, 8)}`, erro);
      emitir(id, { hook_event_name: 'StopFailure', error: `o claude parou: ${erro.message}` });
    }
    store.marcarMotor(id, { desligada: true });
  }

  function aoReceber(id, viva, msg) {
    if (msg.type === 'system' && msg.subtype === 'init') {
      const motivo = motivoDaChave(msg.apiKeySource);
      if (motivo) {
        recusar(id, viva, motivo);
        return;
      }
    }
    if (msg.type === 'result') {
      viva.ocupada = false;
      medir(id, msg);
      if (viva.interrompendo) {
        viva.interrompendo = false;
        emitir(id, { hook_event_name: 'Stop' });
        anotar(id, [{ tipo: 'aviso', texto: INTERROMPIDO, em: agora() }]);
        return;
      }
    }
    eventosDaMensagem(msg).forEach((evento) => emitir(id, evento));
    anotar(id, itensDaMensagem(msg, agora()));
  }

  async function consumir(id, viva) {
    try {
      for await (const msg of viva.q) {
        aoReceber(id, viva, msg);
        if (viva.encerrando) return;
      }
      if (!viva.encerrando) desligar(id, viva, null);
    } catch (erro) {
      if (!viva.encerrando) desligar(id, viva, erro);
    }
  }

  /** Abre o processo (nova ou retomada) e confere a conta antes de qualquer pedido. */
  async function iniciar(id, { cwd, modelo, retomar }) {
    const fila = criarFila();
    const q = query({
      prompt: fila,
      options: {
        pathToClaudeCodeExecutable: claudePath,
        cwd,
        model: modelo,
        // Sem settingSources: valem as configurações do usuário, do projeto e locais, como no terminal.
        env: ambienteDoMotor(process.env, { pastas: [dirname(process.execPath), dirname(claudePath)] }),
        canUseTool: criarCanUseTool({ permissions, evento: (parcial) => ({ ...eventoBase(id), ...parcial }), aoPedir: (evento) => store.ingest(evento) }),
        ...(retomar ? { resume: id } : { sessionId: id }),
      },
    });
    const viva = { q, fila, ocupada: false, interrompendo: false, encerrando: false };
    consumir(id, viva);
    let motivo;
    try {
      motivo = motivoForaDoPlano(await q.accountInfo());
    } catch (erro) {
      motivo = `o claude não abriu: ${erro.message}`;
    }
    if (motivo) {
      fechar(viva);
      throw new Error(motivo);
    }
    vivas.set(id, viva);
    store.marcarMotor(id, { desligada: false });
    return viva;
  }

  function mandar(id, viva, texto) {
    const status = viva.ocupada ? 'queued' : 'delivered';
    viva.ocupada = true;
    viva.fila.por({ type: 'user', message: { role: 'user', content: texto }, parent_tool_use_id: null, session_id: '' });
    emitir(id, { hook_event_name: 'UserPromptSubmit', prompt: texto });
    anotar(id, [{ tipo: 'voce', texto, em: agora() }]);
    return status;
  }

  /** A conversa guardada no transcript entra na memória uma vez (ao reabrir ou ao ler o detalhe). */
  async function carregarHistorico(id) {
    if (conversas.has(id)) return;
    const sessao = banco.sessao(id);
    let itens = [];
    try {
      itens = itensDoHistorico(await getSessionMessages(id, { dir: sessao?.cwd })).slice(-MAX_ITENS);
    } catch (erro) {
      onErro('conversa guardada', erro);
    }
    if (!conversas.has(id)) conversas.set(id, { itens, seq: 0 });
  }

  function retomar(id) {
    if (!abrindo.has(id)) {
      const sessao = banco.sessao(id);
      const pronta = carregarHistorico(id)
        .then(() => iniciar(id, { cwd: sessao.cwd, modelo: sessao.modelo, retomar: true }))
        .catch((erro) => {
          emitir(id, { hook_event_name: 'StopFailure', error: `não consegui retomar a sessão: ${erro.message}` });
          throw erro;
        })
        .finally(() => abrindo.delete(id));
      abrindo.set(id, pronta);
    }
    return abrindo.get(id);
  }

  return {
    disponivel: () => Boolean(claudePath),
    /** A sessão é do motor (aberta pelo painel, viva, Desligada ou encerrada)? */
    conhece: (id) => typeof id === 'string' && Boolean(banco.sessao(id)),
    /** Abre a sessão da demanda no modo Livre e manda o primeiro pedido. Devolve o id; lança com o motivo. */
    async abrir({ demanda, modelo, pedido }) {
      const id = gerarId();
      banco.criarSessao({ id, demandaId: demanda.id, modo: 'livre', maquina: 'mac', modelo, cwd: demanda.pasta, abertaEm: agora() });
      conversas.set(id, { itens: [], seq: 0 });
      emitir(id, { hook_event_name: 'SessionStart' });
      try {
        mandar(id, await iniciar(id, { cwd: demanda.pasta, modelo, retomar: false }), pedido);
      } catch (erro) {
        banco.encerrarSessao(id, agora());
        emitir(id, { hook_event_name: 'StopFailure', error: erro.message });
        store.end(id);
        throw erro;
      }
      return id;
    },
    /** 'delivered' (abre um turno) ou 'queued' (entra no turno em andamento ou no seguinte). Retoma se Desligada. */
    async enviar(id, texto) {
      const sessao = banco.sessao(id);
      if (!sessao || sessao.encerradaEm) throw new Error('sessão não encontrada');
      return mandar(id, vivas.get(id) ?? await retomar(id), texto);
    },
    async interromper(id) {
      const viva = vivas.get(id);
      if (!viva?.ocupada) return { interrompida: false, naFila: 0 };
      viva.interrompendo = true;
      const recibo = await viva.q.interrupt();
      const naFila = recibo?.still_queued?.length ?? 0;
      if (naFila) anotar(id, [{ tipo: 'aviso', texto: textoDaFila(naFila), em: agora() }]);
      return { interrompida: true, naFila };
    },
    /** Fecha o processo, nega o pedido pendente e encerra no banco. true se ela estava aberta. */
    encerrar(id) {
      const viva = vivas.get(id);
      if (viva) {
        fechar(viva);
        vivas.delete(id);
      }
      permissions.cancelSession(id);
      const mudou = banco.encerrarSessao(id, agora());
      store.end(id);
      return mudou;
    },
    async conversa(id) {
      await carregarHistorico(id);
      return conversas.get(id).itens;
    },
    seq: (id) => conversas.get(id)?.seq ?? 0,
    /** Ao subir o servidor: as sessões abertas no banco voltam ao painel como Desligadas. */
    semear() {
      banco.sessoesAbertas().forEach((sessao) => {
        if (!store.get(sessao.id)) emitir(sessao.id, { hook_event_name: 'SessionStart' });
        store.marcarMotor(sessao.id, { desligada: true });
      });
    },
    /** No desligamento do servidor: fecha os processos; no banco elas seguem abertas e voltam Desligadas. */
    fecharTudo() {
      [...vivas.values()].forEach(fechar);
      vivas.clear();
    },
  };
}
```

`ocupada` é uma estimativa pelo que o painel mandou: depois de um Interromper com fila, o SDK abre o turno seguinte sozinho e a próxima mensagem sai como `delivered` em vez de `queued`. Só muda o rótulo; a mensagem entra do mesmo jeito.

- [ ] **Step 4: Rodar e ver passar**

Run: `node --test test/motor.test.js`
Expected: PASS (10 testes). Se algum teste de stream falhar por tempo, aumente o laço de `assentar` (o motor processa em microtarefas encadeadas) antes de mexer no código.

- [ ] **Step 5: Commit**

```bash
git add src/motor.js test/motor.test.js
git commit -m "feat(motor): abrir, conduzir, interromper, encerrar e retomar sessões pelo Agent SDK"
```

---

### Task 10: Rotas (`src/actions.js`), `control` sem `launch` e filha sem id curto

**Files:**
- Modify: `src/actions.js`
- Modify: `src/control.js`
- Modify: `src/panel-data.js` (`adopt`)
- Test: `test/actions.test.js`, `test/control.test.js`, `test/panel-data.test.js`

- [ ] **Step 1: Atualizar os testes das rotas (falham)**

Em `test/actions.test.js`:

1. Troque a função `setup` inteira por:

```js
/** Servidor de verdade com as rotas de ação e dependências falsas; devolve o que cada uma recebeu. */
async function setup({ features = {}, agents = [] } = {}) {
  let current = normalizeFeatures(features);
  const calls = [];
  const ended = [];
  const demandas = [];
  const sessions = {
    s1: { id: 's1', cwd: PROJECT, status: 'idle' },
    bg: { id: 'bg', cwd: PROJECT, status: 'working' },
    m1: { id: 'm1', cwd: PROJECT, status: 'working', motor: true },
    remota: { id: 'remota', cwd: '/srv/x', status: 'idle', machine: 'vps' },
  };
  const store = {
    get: (id) => sessions[id],
    all: () => Object.values(sessions),
    noteChat: () => {},
    end: (id) => ended.push(id),
  };
  const chat = createChat({ enabled: current.chat });
  const panel = createPanelData({ file: join(mkdtempSync(join(tmpdir(), 'painel-acoes-dados-')), 'painel.json') });
  const control = {
    stopJob: async (id) => { calls.push(['stop', id]); },
    removeJob: async (id) => { calls.push(['rm', id]); },
  };
  const doMotor = new Set(['m1']);
  const motor = {
    disponivel: () => true,
    conhece: (id) => doMotor.has(id),
    abrir: async ({ demanda, modelo, pedido }) => {
      calls.push(['abrir', { pasta: demanda.pasta, titulo: demanda.titulo, modelo, pedido }]);
      doMotor.add('nova-1');
      return 'nova-1';
    },
    enviar: async (id, texto) => { calls.push(['enviar', id, texto]); return 'delivered'; },
    interromper: async (id) => { calls.push(['interromper', id]); return { interrompida: true, naFila: 0 }; },
    encerrar: (id) => { calls.push(['encerrar', id]); return true; },
  };
  const banco = { criarDemanda: (demanda) => demandas.push(demanda) };
  const discovery = { latest: () => agents, refresh: async () => agents };
  const vigia = createVigia({ file: join(mkdtempSync(join(tmpdir(), 'painel-acoes-vigia-')), 'vigia.json') });
  const actions = createActionRoutes({
    store,
    chat,
    panel,
    control,
    discovery,
    motor,
    banco,
    features: { get: () => current, set: (next) => { current = normalizeFeatures(next); chat.setEnabled(current.chat); return current; } },
    isLoopback: (req) => isLocalHook(req.socket.remoteAddress ?? '', req.headers),
    hasToken: (req) => req.headers.authorization === `Bearer ${TOKEN}`,
    vigia,
    logError: () => {},
    log: () => {},
  });
  const server = createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    actions.handle(req, res, url).then((handled) => { if (!handled) sendJson(res, 404, { success: false }); });
  });
  await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = async (path, body, headers = {}) => {
    const response = await fetch(base + path, {
      method: 'POST',
      headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body ?? {}),
    });
    return { status: response.status, body: response.status === 204 ? null : await response.json().catch(() => null) };
  };
  const close = () => new Promise((resolve) => { server.closeAllConnections?.(); server.close(resolve); });
  return { post, close, calls, ended, demandas, panel, chat, vigia, base, features: () => current };
}
```

(Compare com o `setup` de hoje antes de trocar: se ele devolve ou monta algo que outros testes do arquivo usam e que não está acima, mantenha.)

2. No teste `'grupo 2 desligado: …'`, troque `['/api/sessions', { cwd: PROJECT, prompt: 'x' }]` por `['/api/demandas', { titulo: 'T', pasta: PROJECT, pedido: 'x' }]`.

3. Troque o teste `'abrir: só em pasta de projeto conhecida; filha abre na pasta da mãe'` por:

```js
test('Nova demanda: só em pasta de projeto conhecida e com modelo da lista; filha abre na pasta da mãe', async () => {
  const app = await setup({ features: { launch: true } });
  try {
    assert.equal((await app.post('/api/demandas', { titulo: 'T', pasta: '/etc', pedido: 'x' })).status, 400);
    assert.equal((await app.post('/api/demandas', { titulo: 'T', pasta: PROJECT, pedido: 'x', modelo: 'gpt' })).status, 400);
    const aberta = await app.post('/api/demandas', { titulo: 'Filtro', pasta: PROJECT, pedido: 'investigue', modelo: 'haiku' });
    assert.equal(aberta.status, 200);
    assert.equal(aberta.body.data.sessionId, 'nova-1');
    assert.equal(aberta.body.data.demandaId, app.demandas[0].id);
    assert.equal(app.demandas[0].titulo, 'Filtro');
    assert.equal((await app.post('/api/demandas', { titulo: 'Filha', parentId: 's1', pedido: 'testes' })).status, 200);
    assert.equal((await app.post('/api/demandas', { titulo: 'X', parentId: 'remota', pedido: 'x' })).status, 404);
    assert.deepEqual(app.calls.map(([, args]) => [args.pasta, args.modelo, args.pedido]), [[PROJECT, 'haiku', 'investigue'], [PROJECT, 'opus', 'testes']]);
    assert.equal(app.panel.parentOf('nova-1'), 's1');
  } finally {
    await app.close();
  }
});
```

4. Apague os testes `'sessão nova com "vigiar" liga a vigia quando o id dela aparece'` e `'sessão nova sem "vigiar" não é vigiada; se o id nunca aparece, nada fica vigiado'` e ponha no lugar:

```js
test('Nova demanda com "vigiar" liga a vigia da sessão na hora; sem "vigiar" não liga', async () => {
  const app = await setup({ features: { launch: true } });
  try {
    await app.post('/api/demandas', { titulo: 'T', pasta: PROJECT, pedido: 'x' });
    assert.equal(app.vigia.isWatched('nova-1'), false);
    const vigiada = await app.post('/api/demandas', { titulo: 'T', pasta: PROJECT, pedido: 'x', vigiar: true });
    assert.equal(vigiada.body.data.vigiar, true);
    assert.equal(app.vigia.isWatched('nova-1'), true);
  } finally {
    await app.close();
  }
});

test('sessão do motor: a mensagem vai ao motor mesmo com o chat desligado; interromper e encerrar só nela', async () => {
  const app = await setup();
  try {
    const mensagem = await app.post('/api/sessions/m1/message', { text: 'continua', vigiar: true });
    assert.equal(mensagem.status, 200);
    assert.equal(mensagem.body.data.status, 'delivered');
    assert.equal(app.vigia.isWatched('m1'), true);
    assert.equal((await app.post('/api/sessions/m1/interrupt')).status, 200);
    assert.equal((await app.post('/api/sessions/s1/interrupt')).status, 409);
    assert.equal((await app.post('/api/sessions/m1/remove')).status, 409);
    assert.equal((await app.post('/api/sessions/m1/close')).status, 200);
    assert.deepEqual(app.calls, [['enviar', 'm1', 'continua'], ['interromper', 'm1'], ['encerrar', 'm1']]);
  } finally {
    await app.close();
  }
});

test('/chat/wait de sessão do motor responde 204 na hora, mesmo com o chat ligado', async () => {
  const app = await setup({ features: { chat: true } });
  try {
    const response = await fetch(`${app.base}/chat/wait`, { method: 'POST', body: JSON.stringify({ session_id: 'm1', hook_event_name: 'Stop' }) });
    assert.equal(response.status, 204);
  } finally {
    await app.close();
  }
});
```

(O campo que liga a vigia na mensagem é o que a rota de hoje lê em `wantsWatch(body)`: confira o nome — `vigiar` ou `watch` — e use o mesmo no teste.)

Em `test/control.test.js`:

1. Troque o import por `import { createControl } from '../src/control.js';`.
2. Em `fakeControl`, apague a linha `if (args[0] === '--bg') …`.
3. Apague os testes `'parseBackgrounded tira o id curto…'`, `'cleanLaunch exige pedido…'`, `'launch roda claude --bg…'` e `'launch recusa pasta…'`.
4. No teste `'sem o claude, nada roda e a mensagem explica'`, troque a linha do `launch` por uma que confira o `stopJob` sem o claude, no mesmo formato (síncrono ou `assert.rejects`) que o `stopJob` de hoje usa:

```js
  await assert.rejects(control.stopJob('7c5dcf5d'), /não achei o comando claude/);
```

(tire do import o que ficar sem uso.)

Em `test/panel-data.test.js`, acrescente:

```js
test('filha aberta pelo motor: guarda só a mãe, sem id curto', () => {
  const panel = createPanelData({ file: join(mkdtempSync(join(tmpdir(), 'painel-dados-')), 'painel.json') });
  assert.equal(panel.adopt('filha-1', { parentId: 'mae-1' }), true);
  assert.equal(panel.parentOf('filha-1'), 'mae-1');
  assert.equal(panel.jobOf('filha-1'), null);
  assert.equal(panel.adopt('filha-2', {}), false);
  assert.equal(panel.adopt('filha-3', { jobId: 'x y' }), false);
});
```

(acrescente ao import do arquivo o que faltar entre `mkdtempSync`, `tmpdir` e `join`; se o leitor do id curto não se chamar `jobOf`, use o nome de hoje.)

- [ ] **Step 2: Rodar e ver falhar**

Run: `node --test test/actions.test.js test/control.test.js test/panel-data.test.js`
Expected: FAIL (`/api/demandas` dá 404, `interrupt` não existe, `adopt` sem `jobId` devolve false).

- [ ] **Step 3: `adopt` sem id curto (`src/panel-data.js`)**

Troque o método `adopt` por:

```js
    /**
     * Sessão aberta pelo painel: guarda o id curto de `claude --bg` (para parar e apagar) e/ou a mãe. A sessão do
     * motor não tem id curto: só a mãe, quando é filha.
     */
    adopt(sessionId, { jobId = null, parentId = null }) {
      if (!isId(sessionId) || (jobId !== null && !isJob(jobId))) return false;
      const hasParent = isId(parentId) && parentId !== sessionId;
      if (!jobId && !hasParent) return false;
      commit({
        ...data,
        jobs: jobId ? { ...data.jobs, [sessionId]: jobId } : data.jobs,
        parents: hasParent ? { ...data.parents, [sessionId]: parentId } : data.parents,
      });
      return true;
    },
```

(use os nomes dos validadores e do `commit` que o `adopt` de hoje usa.)

- [ ] **Step 4: `control.js` sem `launch`**

Em `src/control.js`:

1. Troque o comentário do topo por:

```js
// Fecha e apaga sessões em segundo plano pelo comando oficial do Claude Code:
//   claude stop <id>   para (a conversa fica guardada)
//   claude rm <id>     apaga a sessão e o worktree dela
// Sempre por execFile, sem shell. Nunca manda sinal a processo nenhum: sessões interativas (app, terminal) não
// são fechadas pelo painel. Abrir sessão é do motor (src/motor.js), pelo Agent SDK.
```

2. Apague `MAX_PROMPT`, `MAX_NAME`, `parseBackgrounded`, `cleanLaunch`, `launchArgs`, `isDir` e o método `launch`, e tire dos imports o que ficar sem uso (`statSync`, `isAbsolute`).
3. Confira que nada mais usava o que saiu:

```bash
grep -rn "cleanLaunch\|launchArgs\|parseBackgrounded\|MAX_PROMPT\|MAX_NAME\|control.launch\|\.launch(" src public scripts test
```

Expected: nenhuma linha (o `canLaunch` passa a vir do motor no passo seguinte).

- [ ] **Step 5: Rotas em `src/actions.js`**

1. Comentário do topo: troque `(mensagem, abrir, fechar e apagar)` por `(mensagem, Nova demanda, fechar e apagar)` e acrescente ao fim do comentário: `// As sessões do motor (src/motor.js) recebem mensagem e Encerrar sem depender dos Ajustes de chat e de fechar.`
2. Imports: acrescente `import { novaDemanda, pedidoDeDemanda } from './demandas.js';`.
3. Apague as constantes `LINK_TRIES` e `LINK_EVERY_MS`.
4. Troque `SESSION_ACTION` por:

```js
const SESSION_ACTION = /^\/api\/sessions\/([\w-]{1,80})\/(archive|unarchive|message|interrupt|close|remove)$/;
```

5. Troque o JSDoc e a desestruturação do começo de `createActionRoutes` por:

```js
/**
 * @param {object} deps store, chat, panel, control, discovery, motor (src/motor.js), banco (src/banco.js),
 *   features ({ get, set }), vigia ({ watch, isWatched }), isLoopback(req), hasToken(req, url, opts),
 *   logError(context, error) e log(line)
 */
export function createActionRoutes(deps) {
  const { store, chat, panel, control, discovery, motor, banco, features, vigia, isLoopback, hasToken, logError, log } = deps;
```

(apague a linha `const { tries = LINK_TRIES, … } = deps.link ?? {};`.)

6. Em `handleChatWait`, na condição que responde 204, acrescente `|| motor.conhece(id)` no fim (o motor já manda as mensagens dessa sessão).

7. Logo antes de `async function handleMessage`, acrescente:

```js
  /** Mensagem para a sessão do motor: é a entrada dela, não depende do ajuste de chat. Retoma se Desligada. */
  async function handleMensagemDoMotor(req, res, id) {
    const body = await readJson(req, res);
    if (!body) return undefined;
    const text = cleanMessage(body.text);
    if (!text) return sendJson(res, 400, { success: false, error: 'mensagem vazia ou grande demais (até 4000 caracteres)' });
    if (store.get(id)?.status === 'ended') return sendJson(res, 404, { success: false, error: 'sessão não encontrada' });
    let status;
    try {
      status = await motor.enviar(id, text);
    } catch (error) {
      return sendJson(res, 502, { success: false, error: error.message });
    }
    store.noteChat(id, text);
    if (wantsWatch(body) && vigia.watch(id)) log(`vigia ligada com a mensagem: ${id.slice(0, 8)}`);
    log(`mensagem pelo painel para sessão do motor (${text.length} caracteres): ${status}`);
    return sendJson(res, 200, { success: true, data: { status, watched: vigia.isWatched(id) } });
  }
```

(`readJson`, `cleanMessage`, `wantsWatch` e `sendJson` são os que o `handleMessage` de hoje usa; se algum tiver outro nome, use o de lá.) Na primeira linha de `handleMessage`, antes do `if (!isOn('chat'))`:

```js
    if (motor.conhece(id)) return handleMensagemDoMotor(req, res, id);
```

8. Troque `linkLaunched` e `handleLaunch` (as duas funções inteiras) por:

```js
  /** Nova demanda: cria a demanda (modo Livre) e abre a sessão pelo motor. A vigia liga na hora: o id já existe. */
  async function handleDemanda(req, res) {
    if (!isOn('launch')) return forbidden(res);
    const body = await readJson(req, res);
    if (!body) return undefined;
    const parentId = typeof body.parentId === 'string' && SESSION_ID.test(body.parentId) ? body.parentId : null;
    const parent = parentId ? store.get(parentId) : null;
    if (body.parentId && (!parent || parent.machine)) return sendJson(res, 404, { success: false, error: 'sessão mãe não encontrada' });
    let pedido;
    try {
      const pasta = parent ? projectRoot(parent.cwd) : body.pasta;
      pedido = pedidoDeDemanda({ ...body, pasta }, knownProjects(store.all()).map((project) => project.path));
    } catch (error) {
      return sendJson(res, 400, { success: false, error: error.message });
    }
    if (!motor.disponivel()) {
      return sendJson(res, 502, { success: false, error: 'não achei o comando claude neste Mac; rode o instalador de novo num terminal em que `claude` funcione' });
    }
    const demanda = novaDemanda(pedido);
    try {
      banco.criarDemanda(demanda);
      const sessionId = await motor.abrir({ demanda, modelo: pedido.modelo, pedido: pedido.pedido });
      if (parentId) panel.adopt(sessionId, { parentId });
      if (pedido.vigiar && vigia.watch(sessionId)) log(`vigia ligada na sessão nova: ${sessionId.slice(0, 8)}`);
      log(`demanda aberta pelo painel: ${demanda.id.slice(0, 8)} (sessão ${sessionId.slice(0, 8)}, ${pedido.modelo})`);
      return sendJson(res, 200, { success: true, data: { demandaId: demanda.id, sessionId, vigiar: pedido.vigiar } });
    } catch (error) {
      logError('nova demanda', error);
      return sendJson(res, 502, { success: false, error: error.message });
    }
  }

  /** Interromper o turno de uma sessão do motor: ela segue viva. */
  async function handleInterrupt(req, res, id) {
    req.resume();
    if (!motor.conhece(id)) return sendJson(res, 409, { success: false, error: 'só sessões abertas pelo painel podem ser interrompidas daqui' });
    const resultado = await motor.interromper(id);
    log(`turno ${resultado.interrompida ? 'interrompido' : 'já tinha acabado'} pelo painel: ${id.slice(0, 8)}`);
    return sendJson(res, 200, { success: true, data: resultado });
  }
```

(`projectRoot`, `knownProjects` e `forbidden` são os que o `handleLaunch` de hoje usa; mantenha os imports deles.)

9. Em `handleStop`, logo depois de `req.resume();`, acrescente:

```js
    if (motor.conhece(id)) {
      if (action === 'remove') return sendJson(res, 409, { success: false, error: 'sessões abertas pelo painel não se apagam; encerre a sessão' });
      motor.encerrar(id);
      log(`sessão do motor encerrada pelo painel: ${id.slice(0, 8)}`);
      return sendJson(res, 200, { success: true, data: { id, action } });
    }
```

(se o `handleStop` confere o ajuste `closeRemove` antes do `req.resume()`, ponha este bloco antes dessa conferência: a sessão do motor não depende dele.)

10. Em `handle`:
   - na condição de rotas POST, troque `pathname === '/api/sessions'` por `pathname === '/api/demandas'`;
   - no `/api/projects`, troque `canLaunch: control.available()` por `canLaunch: motor.disponivel()`;
   - troque `else if (pathname === '/api/sessions') await handleLaunch(req, res);` por `else if (pathname === '/api/demandas') await handleDemanda(req, res);`;
   - no bloco das ações da sessão, depois de `if (action === 'message') …`, acrescente `else if (action === 'interrupt') await handleInterrupt(req, res, id);`.

- [ ] **Step 6: Rodar e ver passar**

Run: `node --test test/actions.test.js test/control.test.js test/panel-data.test.js`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/actions.js src/control.js src/panel-data.js test/actions.test.js test/control.test.js test/panel-data.test.js
git commit -m "feat(motor): rota de Nova demanda e mensagem, interromper e encerrar das sessões do motor"
```

---

### Task 11: Servidor e hooks

**Files:**
- Modify: `src/server.js`
- Modify: `hooks/permissao.sh`, `hooks/enviar-evento.sh`, `hooks/esperar-mensagem.sh`
- Test: `test/hooks-motor.test.js`

- [ ] **Step 1: Escrever o teste dos hooks (falha)**

```js
// test/hooks-motor.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';

const HOOKS = ['permissao.sh', 'enviar-evento.sh', 'esperar-mensagem.sh'];
const caminho = (nome) => new URL(`../hooks/${nome}`, import.meta.url).pathname;
// A guarda vem antes de ler o stdin ou chamar o painel: a sessão do motor já manda os próprios eventos.
const GUARDA = '[ -n "$PAINEL_MOTOR" ] && exit 0';

test('os três hooks do painel saem na hora numa sessão do motor', () => {
  HOOKS.forEach((nome) => {
    const linhas = readFileSync(caminho(nome), 'utf8').split('\n');
    const primeiraDeCodigo = linhas.findIndex((linha, i) => i > 0 && linha.trim() && !linha.trimStart().startsWith('#'));
    assert.equal(linhas[primeiraDeCodigo], GUARDA, nome);
  });
});

test('com PAINEL_MOTOR, esperar-mensagem.sh sai na hora mesmo sem painel (sem as tentativas de conexão)', async () => {
  const inicio = Date.now();
  await new Promise((resolve, reject) => {
    const filho = execFile('/bin/sh', [caminho('esperar-mensagem.sh')], { env: { PATH: process.env.PATH, PAINEL_MOTOR: '1', PAINEL_PORT: '1' }, timeout: 4000 },
      (erro) => (erro ? reject(erro) : resolve()));
    filho.stdin.end('{}');
  });
  assert.ok(Date.now() - inicio < 2000);
});
```

Run: `node --test test/hooks-motor.test.js`
Expected: FAIL (a guarda não existe; o segundo teste estoura o tempo ou passa de 2 s).

- [ ] **Step 2: A guarda nos três hooks**

Em cada um dos três arquivos, logo depois do bloco de comentários do topo (antes da primeira linha de código), acrescente:

```sh
# Sessão aberta pelo motor do painel: ele já manda os eventos, os pedidos e as mensagens dela.
[ -n "$PAINEL_MOTOR" ] && exit 0
```

Run: `node --test test/hooks-motor.test.js`
Expected: PASS (2 testes).

- [ ] **Step 3: Ligar banco e motor em `src/server.js`**

1. Imports (junto dos outros):

```js
import { getSessionMessages, query } from '@anthropic-ai/claude-agent-sdk';
import { createBanco } from './banco.js';
import { createMotor } from './motor.js';
```

2. Logo depois de `const permissions = createPermissions({ … });`:

```js
/** Banco do painel (ADR 0006): demandas, sessões do motor e a medição de cada turno. */
const banco = createBanco({ arquivo: join(DATA_DIR, 'painel.db') });
/** Motor de sessões (ADR 0006): abre e conduz sessões pelo Agent SDK, com o claude instalado e o login do plano. */
const motor = createMotor({ query, getSessionMessages, claudePath: claudeBin, permissions, store, banco, transcriptOf, onErro: logError });
// As sessões do motor abertas no banco voltam ao painel como Desligadas.
motor.semear();
```

(`claudeBin` é o caminho do `claude` que o servidor já resolve para o `control`; `transcriptOf` é a função que ele já usa para achar o transcript de uma sessão. Confira os nomes: `grep -n "claudeBin\|transcriptOf\|createControl" src/server.js`; se `transcriptOf` não existir com essa assinatura `(cwd, id)`, crie-a ao lado com o cálculo que o servidor já faz para o `transcript_path`.)

3. Troque a linha do `decorate` por:

```js
/** Sessão do motor: aceita mensagem sempre (é a entrada dela) e leva `conversaSeq`, que o detalhe usa para reler. */
const withMotor = (session) => (session.motor ? { ...session, chat: 'ready', conversaSeq: motor.seq(session.id) } : session);
/** Sessão vigiada leva `watched: true` (só quando verdadeiro), também as de outras máquinas. */
const decorate = (session) => withProjectColor(vigia.decorate(withMotor(withPanelFlags(withPermission(withParent(session))))));
```

(mantenha a ordem dos `with…` de hoje e só acrescente o `withMotor`.)

4. Em `createActionRoutes({ … })`, acrescente `motor,` e `banco,` logo depois de `discovery,`.

4b. A descoberta não adota como "de fora" uma sessão que o motor conhece (spec 3.5). Na `createDiscovery({ … })`, troque o `onList` por:

```js
  // Sessão do motor que o `claude agents` também lista fica com o motor: ele já manda o estado dela.
  onList: (found) => store.adopt(found.filter((f) => !motor.conhece(f.sessionId)), { transcriptFor: (cwd, id) => transcriptOf(cwd, id) }),
```

Se a `createDiscovery` é chamada antes de o `motor` existir, mova a criação do `banco` e do `motor` (passo 2) para antes dela: o `onList` só roda depois, mas o `const motor` precisa estar declarado acima para não cair na zona morta.

5. Em `handleHook`, logo depois do `if (!event) return undefined;`:

```js
  // Sessão do motor: ele mesmo manda os eventos dela; o hook (de uma instalação antiga) não conta de novo.
  if (motor.conhece(event.session_id)) return sendJson(res, 200, { success: true, data: { ignorado: true } });
```

6. Em `handlePermissionHook`, logo depois do `if (!event) return undefined;`:

```js
  // Sessão do motor: o pedido chega pelo canUseTool. 204 = sem decisão por aqui.
  if (motor.conhece(event.session_id)) {
    res.writeHead(204);
    return res.end();
  }
```

7. Antes de `async function handleDetail`, acrescente:

```js
/** Detalhe de uma sessão do motor: a conversa, a demanda, o modo e a medição (src/banco.js). */
async function detalheDoMotor(id) {
  const sessao = banco.sessao(id);
  if (!sessao) return {};
  return {
    conversa: await motor.conversa(id),
    demanda: banco.demanda(sessao.demandaId),
    medicao: banco.medicao(id),
    motorInfo: { modo: sessao.modo, modelo: sessao.modelo, maquina: sessao.maquina },
  };
}
```

e em `handleDetail`, logo antes do `return sendJson(res, 200, {`, acrescente `const doMotor = session.motor ? await detalheDoMotor(id) : {};` e, no fim do objeto `data`, `...doMotor,`. Confira que o `data` do detalhe já leva `motor` e `desligada` (vêm do `toView`/`decorate`); se o detalhe monta o objeto à mão, acrescente `motor: session.motor === true, desligada: session.desligada === true`.

8. Troque `shutdown` por (mantendo o que o de hoje já faz, na ordem):

```js
const shutdown = () => {
  motor.fecharTudo();
  store.flush();
  banco.fechar();
  process.exit(0);
};
```

- [ ] **Step 4: Subir um painel de teste e conferir que liga**

```bash
PAINEL_DIR="$(mktemp -d)" PAINEL_PORT=7788 PAINEL_DESCOBRIR=0 PAINEL_CARGA=0 node src/server.js & sleep 3; curl -s http://127.0.0.1:7788/health; kill %1
```

Expected: a resposta de saúde de hoje (`{"success":true,…}`) e, no stderr, só o `ExperimentalWarning` do SQLite. Confira os nomes das variáveis (`grep -n "PAINEL_" src/server.js src/config*.js`) e use os de lá.

- [ ] **Step 5: Rodar tudo**

Run: `npm test 2>&1 | tail -5`
Expected: `# fail 0`.

- [ ] **Step 6: Commit**

```bash
git add src/server.js hooks/permissao.sh hooks/enviar-evento.sh hooks/esperar-mensagem.sh test/hooks-motor.test.js
git commit -m "feat(motor): servidor liga banco e motor; hooks não contam a sessão do motor duas vezes"
```

---

### Task 12: Tela Nova demanda

**Files:**
- Rename + modify: `public/nova-sessao.js` → `public/nova-demanda.js`; `test/nova-sessao.test.js` → `test/nova-demanda.test.js`
- Modify: `public/index.html` (janela `#launch`), `public/ajustes.css`, `public/ajustes.js`, `public/session-actions.js` (`createLauncher`), `public/app.js`

- [ ] **Step 1: Renomear e reescrever o teste (falha)**

```bash
git mv public/nova-sessao.js public/nova-demanda.js
git mv test/nova-sessao.test.js test/nova-demanda.test.js
```

Conteúdo de `test/nova-demanda.test.js`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MODELOS, MODELO_DE_PARTIDA, VIGIAR_DE_PARTIDA, opcaoDaPasta, pedidoDaNovaDemanda } from '../public/nova-demanda.js';

test('Nova demanda abre com Vigiar ligado e Opus escolhido', () => {
  assert.equal(VIGIAR_DE_PARTIDA, true);
  assert.equal(MODELO_DE_PARTIDA, 'opus');
  assert.deepEqual(MODELOS.map((m) => m.valor), ['opus', 'sonnet', 'haiku']);
  assert.deepEqual(MODELOS.map((m) => m.texto), ['Opus', 'Sonnet', 'Haiku']);
});

test('o pedido leva título, primeiro pedido, modelo e a pasta; vigiar só quando ligado', () => {
  assert.deepEqual(
    pedidoDaNovaDemanda({ titulo: 'Filtro', pedido: 'Investigue', pasta: '/dev/loja', modelo: 'sonnet', vigiar: true }),
    { titulo: 'Filtro', pedido: 'Investigue', modelo: 'sonnet', pasta: '/dev/loja', vigiar: true },
  );
  assert.deepEqual(
    pedidoDaNovaDemanda({ titulo: 'Filtro', pedido: 'Investigue', pasta: '/dev/loja', modelo: 'opus', vigiar: false }),
    { titulo: 'Filtro', pedido: 'Investigue', modelo: 'opus', pasta: '/dev/loja' },
  );
});

test('a demanda filha vai com a mãe (parentId) em vez da pasta', () => {
  assert.deepEqual(
    pedidoDaNovaDemanda({ titulo: 'Testes', pedido: 'Escreva', pasta: '/dev/loja', modelo: 'haiku', pai: 'sessao-1', vigiar: true }),
    { titulo: 'Testes', pedido: 'Escreva', modelo: 'haiku', parentId: 'sessao-1', vigiar: true },
  );
});
```

Mantenha no arquivo, depois desses, o(s) teste(s) de `opcaoDaPasta` que já estavam em `nova-sessao.test.js` (só o import muda).

Run: `node --test test/nova-demanda.test.js`
Expected: FAIL (`MODELOS` e `pedidoDaNovaDemanda` não existem).

- [ ] **Step 2: `public/nova-demanda.js`**

Troque o topo do arquivo (comentário, `VIGIAR_DE_PARTIDA` e `pedidoDaNovaSessao`) por:

```js
// Nova demanda (e a demanda filha de uma sessão): o pedido que vai para POST /api/demandas. Puro, sem DOM.
// A sessão nasce no modo Livre e, com Vigiar ligado, já vigiada (src/actions.js).

/** A chave Vigiar começa ligada a cada vez que a janela abre. */
export const VIGIAR_DE_PARTIDA = true;
export const MODELO_DE_PARTIDA = 'opus';
/** A mesma lista fixa do servidor (src/demandas.js). */
export const MODELOS = Object.freeze([
  Object.freeze({ valor: 'opus', texto: 'Opus' }),
  Object.freeze({ valor: 'sonnet', texto: 'Sonnet' }),
  Object.freeze({ valor: 'haiku', texto: 'Haiku' }),
]);

/**
 * @param {{ titulo: string, pedido: string, pasta?: string, modelo: string, pai?: string|null, vigiar: boolean }} campos
 * @returns {{ titulo: string, pedido: string, modelo: string, pasta?: string, parentId?: string, vigiar?: true }}
 */
export function pedidoDaNovaDemanda({ titulo, pedido, pasta, modelo, pai = null, vigiar }) {
  return {
    titulo,
    pedido,
    modelo,
    ...(pai ? { parentId: pai } : { pasta }),
    ...(vigiar === true && { vigiar: true }),
  };
}
```

(`opcaoDaPasta` e o que ele usa ficam como estão.) Confira se mais alguém importa o nome antigo: `grep -rn "nova-sessao\|pedidoDaNovaSessao" public test scripts` → só `public/session-actions.js` (passo 5).

Run: `node --test test/nova-demanda.test.js`
Expected: PASS.

- [ ] **Step 3: A janela em `public/index.html`**

Troque o `<dialog id="launch" …> … </dialog>` inteiro (e o comentário logo acima dele) por:

```html
  <!-- Nova demanda (PR 1 do motor): abre uma sessão no modo Livre pelo painel. Vigiar e Opus já vêm escolhidos
       (nova-demanda.js). A VPS chega no PR 2. -->
  <dialog id="launch" class="picker launch" aria-labelledby="launch-title">
    <div class="picker-card">
      <header class="picker-head">
        <div>
          <h2 id="launch-title">Nova demanda</h2>
          <p id="launch-sub" class="picker-sub">Abre uma sessão no modo Livre: você conduz pelo painel.</p>
        </div>
      </header>
      <form id="launch-form" class="launch-form">
        <label class="launch-field">Título
          <input id="launch-titulo" class="launch-input" type="text" maxlength="120" autocomplete="off">
        </label>
        <!-- #77: a pasta aparece pelo nome do projeto; o caminho dela (~/dev/loja-web) é a ajuda debaixo, que segue a opção escolhida. -->
        <div id="launch-project-row" class="launch-field">
          <label for="launch-project">Projeto</label>
          <select id="launch-project" class="launch-input" aria-describedby="launch-project-ajuda"></select>
          <span id="launch-project-ajuda" class="launch-ajuda"></span>
        </div>
        <div class="launch-field">
          <span id="launch-maquina-rotulo">Máquina</span>
          <div class="launch-pilulas" role="group" aria-labelledby="launch-maquina-rotulo">
            <button class="launch-pilula" type="button" aria-pressed="true">Mac</button>
            <button class="launch-pilula" type="button" disabled title="A VPS chega na próxima entrega">VPS</button>
          </div>
        </div>
        <div class="launch-field">
          <span id="launch-modelo-rotulo">Modelo</span>
          <div id="launch-modelos" class="launch-pilulas" role="group" aria-labelledby="launch-modelo-rotulo"></div>
        </div>
        <label class="launch-field">Primeiro pedido
          <textarea id="launch-prompt" class="launch-input" rows="4" maxlength="4000"></textarea>
        </label>
        <label class="launch-vigiar"><input id="launch-watch" class="setting-switch" type="checkbox" role="switch" checked> <span>Vigiar (avisar quando precisar de você)</span></label>
        <div class="launch-botoes">
          <button id="launch-cancel" class="launch-cancelar" type="button">Cancelar</button>
          <button id="launch-submit" class="launch-submit" type="submit" disabled>Abrir demanda</button>
        </div>
        <p id="launch-feedback" class="act-note" role="status"></p>
      </form>
    </div>
  </dialog>
```

Antes de trocar, compare com a janela de hoje: mantenha as classes que ela já usa para o campo, a ajuda da pasta, a chave Vigiar e os botões (as acima são as que a janela de hoje tem; se algum nome for outro, fique com o de hoje para o CSS existente valer).

No mesmo arquivo, troque o texto do botão `#act-child` de `+ Sessão filha` para `+ Demanda filha`, e o do botão do topo que abre a janela de "Nova sessão" para "Nova demanda" (`grep -n "Nova sessão\|Sessão filha" public/*.html public/*.js`). Em `public/ajustes.js`, troque a dica do ajuste `launch` para `'Botão Nova demanda e Demanda filha no detalhe.'`.

- [ ] **Step 4: Estilo das pílulas (`public/ajustes.css`)**

Logo depois da regra `#launch select.launch-input { … }`, acrescente:

```css
/* Máquina e Modelo: pílulas de escolha única (Nova demanda). A VPS desativada fica tracejada. */
.launch-pilulas { display: flex; gap: var(--cb-esp-2); }
#launch .launch-pilula {
  flex: 1;
  height: 44px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--cb-vidro-tinta) 20%, transparent);
  background: transparent;
  color: var(--cb-tinta-suave);
  font: 500 var(--cb-letra-m) / 1 var(--cb-fonte-texto);
  cursor: pointer;
  transition: background var(--cb-rapido), color var(--cb-rapido);
}
#launch .launch-pilula:not(:disabled):hover { background: var(--cb-fosco-fundo); color: var(--cb-tinta-forte); }
#launch .launch-pilula[aria-pressed="true"] { border-color: transparent; background: var(--cb-tinta); color: var(--cb-tinta-sobre-claro); font-weight: 600; }
#launch .launch-pilula:disabled { border-style: dashed; opacity: 0.5; cursor: not-allowed; }
#launch .launch-pilula:focus-visible { outline: 2px solid var(--cb-link); outline-offset: 2px; }
```

Confira que cada `var(--cb-…)` existe nos tokens (`grep -ho "\-\-cb-[a-z-]*" public/*.css | sort -u`); troque o que não existir pelo token mais próximo que a janela de hoje já usa.

- [ ] **Step 5: `createLauncher` (`public/session-actions.js`)**

1. Troque o import de `./nova-sessao.js` por:

```js
import { MODELOS, MODELO_DE_PARTIDA, VIGIAR_DE_PARTIDA, opcaoDaPasta, pedidoDaNovaDemanda } from './nova-demanda.js';
```

2. Troque a função `createLauncher` inteira (com o JSDoc) por:

```js
/**
 * Janela "Nova demanda": título, projeto, máquina (só o Mac por enquanto), modelo, primeiro pedido e Vigiar. Com
 * `parent`, abre como filha na pasta da mãe. Aberta, a sessão nova abre no detalhe (`onOpened`).
 */
export function createLauncher({ api, onOpened = () => {} }) {
  const dialog = $('launch');
  const form = $('launch-form');
  const titulo = $('launch-titulo');
  const project = $('launch-project');
  const projectRow = $('launch-project-row');
  const projectHint = $('launch-project-ajuda');
  const modelos = $('launch-modelos');
  const prompt = $('launch-prompt');
  const watch = $('launch-watch');
  const submit = $('launch-submit');
  const feedback = $('launch-feedback');
  let parent = null;
  let busy = false;
  let modelo = MODELO_DE_PARTIDA;

  const sync = () => {
    submit.disabled = busy || !titulo.value.trim() || !prompt.value.trim() || (!parent && !project.value);
  };
  // A ajuda debaixo da pasta segue a opção escolhida (o leitor de tela a lê por aria-describedby).
  const showPath = () => { projectHint.textContent = project.selectedOptions[0]?.dataset.ajuda ?? ''; };
  const pintarModelos = () => {
    modelos.querySelectorAll('button').forEach((botao) => botao.setAttribute('aria-pressed', String(botao.dataset.modelo === modelo)));
  };
  modelos.replaceChildren(...MODELOS.map(({ valor, texto }) => {
    const botao = el('button', 'launch-pilula', texto);
    botao.type = 'button';
    botao.dataset.modelo = valor;
    botao.addEventListener('click', () => {
      modelo = valor;
      pintarModelos();
    });
    return botao;
  }));

  async function open(options = {}) {
    parent = options.parent ?? null;
    $('launch-title').textContent = parent ? 'Nova demanda filha' : 'Nova demanda';
    $('launch-sub').textContent = parent
      ? `Abre no modo Livre na pasta de "${parent.name}" e fica ligada a ela no painel.`
      : 'Abre uma sessão no modo Livre: você conduz pelo painel.';
    projectRow.hidden = Boolean(parent);
    watch.checked = VIGIAR_DE_PARTIDA;
    modelo = MODELO_DE_PARTIDA;
    pintarModelos();
    feedback.textContent = '';
    if (!dialog.open) dialog.showModal();
    sync();
    if (!parent) {
      try {
        const { projects, canLaunch } = await api.get('/api/projects');
        project.replaceChildren(...projects.map((p) => {
          const { texto, valor, ajuda } = opcaoDaPasta(p);
          const option = el('option', '', texto);
          option.value = valor;
          option.title = ajuda;
          option.dataset.ajuda = ajuda;
          return option;
        }));
        showPath();
        if (!canLaunch) feedback.textContent = 'O painel não achou o comando claude no Mac. Rode o instalador de novo.';
        else if (!projects.length) feedback.textContent = 'Ainda não conheço nenhuma pasta de projeto: abra uma sessão no Mac primeiro.';
      } catch (error) {
        feedback.textContent = `Não consegui ler os projetos (${error.message}).`;
      }
    }
    sync();
    titulo.focus();
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (busy) return;
    busy = true;
    feedback.textContent = 'abrindo a demanda…';
    sync();
    try {
      const { sessionId } = await api.post('/api/demandas', pedidoDaNovaDemanda({
        titulo: titulo.value,
        pedido: prompt.value,
        pasta: project.value,
        modelo,
        pai: parent?.id ?? null,
        vigiar: watch.checked,
      }));
      titulo.value = '';
      prompt.value = '';
      feedback.textContent = '';
      dialog.close();
      onOpened(sessionId);
    } catch (error) {
      feedback.textContent = `Não abriu: ${error.message}`;
    }
    busy = false;
    sync();
  });
  [titulo, prompt, project].forEach((node) => node.addEventListener('input', sync));
  project.addEventListener('change', showPath);
  $('launch-cancel').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });

  return { open };
}
```

(Compare com o `createLauncher` de hoje: `$`, `el` e o formato de `api.get`/`api.post` — se devolvem `data` direto ou o corpo inteiro — são os de lá; ajuste a desestruturação se for o caso.)

- [ ] **Step 6: Abrir o detalhe da sessão nova (`public/app.js`)**

Troque `const launcher = createLauncher({ api });` por:

```js
// A sessão da demanda nova abre no detalhe: a conversa começa a aparecer ali.
const launcher = createLauncher({ api, onOpened: (id) => openSession(id) });
```

(`openSession` é a função que o `app.js` já usa para abrir o detalhe de uma sessão; se o nome for outro, use o de lá. Ela só roda depois de tudo montado, então pode estar declarada mais abaixo.)

- [ ] **Step 7: Rodar tudo**

Run: `npm test 2>&1 | tail -5`
Expected: `# fail 0`. Se `test/frontend.test.js` ou `test/assets.test.js` conferirem ids do `index.html` ou a lista de arquivos de `public/`, ajuste-os para `nova-demanda.js` e os ids novos (`launch-titulo`, `launch-modelos`).

- [ ] **Step 8: Commit**

```bash
git add -A public test
git commit -m "feat(telas): janela Nova demanda com título, modelo e máquina"
```

---

### Task 13: Conversa ao vivo, demanda, Interromper e Desligada no detalhe

**Files:**
- Create: `public/conversa.js`, `public/detail-conversa.js`
- Modify: `public/index.html` (detalhe), `public/detail.js`, `public/detail.css`, `public/session-actions.js` (`createDetailActions`), `public/acoes.js`, `public/detalhe-topo.js`
- Test: `test/conversa.test.js`, `test/detalhe-topo.test.js` (acrescentar)

- [ ] **Step 1: Escrever os testes que falham**

```js
// test/conversa.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { horaDoItem, linhaDoModo, linhasDaConversa, resumoDosPassos, textoDaMedicao } from '../public/conversa.js';

test('passos seguidos viram uma linha só; pedidos, respostas e avisos ficam como vieram', () => {
  const linhas = linhasDaConversa([
    { tipo: 'voce', texto: 'Investigue', em: 1 },
    { tipo: 'ferramenta', ferramenta: 'Read: a.js', em: 2 },
    { tipo: 'ferramenta', ferramenta: 'Grep: período', em: 3 },
    { tipo: 'claude', texto: 'Achei.', em: 4 },
    { tipo: 'ferramenta', ferramenta: 'Bash: npm test', em: 5 },
    { tipo: 'aviso', texto: 'Turno interrompido pelo painel.', em: 6 },
  ]);
  assert.deepEqual(linhas.map((l) => l.tipo), ['voce', 'passos', 'claude', 'passos', 'aviso']);
  assert.deepEqual(linhas[1], { tipo: 'passos', passos: ['Read: a.js', 'Grep: período'], em: 2 });
  assert.deepEqual(linhasDaConversa(undefined), []);
});

test('o resumo dos passos diz quantos e os últimos três', () => {
  assert.equal(resumoDosPassos(['Read: a.js']), 'Read: a.js');
  assert.equal(resumoDosPassos(['A', 'B', 'C', 'D']), '4 passos · B · C · D');
});

test('modo, modelo e máquina numa linha', () => {
  assert.equal(linhaDoModo({ modo: 'livre', modelo: 'opus', maquina: 'mac' }), 'Livre · Opus · Mac');
  assert.equal(linhaDoModo(undefined), '');
});

test('medição da sessão e do último turno, com o custo como estimativa de API', () => {
  const medicao = {
    turnos: 3,
    total: { custo: 0.82, entrada: 40000, cacheLido: 1000, cacheGravado: 200, saida: 3100 },
    ultimo: { duracaoMs: 41_000, custo: 0.2, entrada: 900, cacheLido: 100, cacheGravado: 0, saida: 640 },
  };
  assert.deepEqual(textoDaMedicao(medicao), {
    sessao: '3 turnos · 41,2 mil de entrada · 3,1 mil de saída · US$ 0,82 (estimativa de API)',
    turno: 'Último turno: 1 mil de entrada · 640 de saída · 41 s',
  });
  assert.deepEqual(textoDaMedicao({ turnos: 0 }), { sessao: 'Sem turno medido ainda.', turno: '' });
});

test('a hora do item some quando ele veio do transcript', () => {
  assert.equal(horaDoItem({ em: null }), '');
  assert.match(horaDoItem({ em: Date.UTC(2026, 11, 6, 17, 5) }), /^\d{2}:\d{2}$/);
});
```

Acrescente ao fim de `test/detalhe-topo.test.js` (acrescente `linhaDaSituacao` ao import, se faltar; confira como os testes de hoje montam a sessão e o "agora" e siga o mesmo formato):

```js
test('sessão Desligada diz Desligada na linha da situação', () => {
  assert.match(linhaDaSituacao({ status: 'idle', desligada: true, since: 0 }, 120_000), /^Desligada há 2 min$/);
});
```

Run: `node --test test/conversa.test.js test/detalhe-topo.test.js`
Expected: FAIL (`public/conversa.js` não existe; a linha não diz Desligada).

- [ ] **Step 2: `public/conversa.js`**

```js
// A conversa de uma sessão do motor no detalhe: seus pedidos, as respostas do Claude, os passos (com os seguidos
// juntados numa linha só) e os avisos do painel; e a demanda com o modo e a medição. Puro, sem DOM.
const MAX_PASSOS_NO_RESUMO = 3;
const MODO = Object.freeze({ livre: 'Livre' });
const MODELO = Object.freeze({ opus: 'Opus', sonnet: 'Sonnet', haiku: 'Haiku' });
const MAQUINA = Object.freeze({ mac: 'Mac' });

/** Itens do servidor → linhas da tela. Passos seguidos viram { tipo: 'passos', passos: [...] }. */
export function linhasDaConversa(itens) {
  return (itens ?? []).reduce((linhas, item) => {
    const ultima = linhas.at(-1);
    if (item.tipo !== 'ferramenta') return [...linhas, item];
    if (ultima?.tipo === 'passos') return [...linhas.slice(0, -1), { ...ultima, passos: [...ultima.passos, item.ferramenta] }];
    return [...linhas, { tipo: 'passos', passos: [item.ferramenta], em: item.em }];
  }, []);
}

/** "Read: a.js" (um passo) ou "4 passos · B · C · D" (os três últimos). */
export function resumoDosPassos(passos) {
  if (passos.length === 1) return passos[0];
  return [`${passos.length} passos`, ...passos.slice(-MAX_PASSOS_NO_RESUMO)].join(' · ');
}

/** "Livre · Opus · Mac". */
export function linhaDoModo(info) {
  if (!info) return '';
  return [MODO[info.modo] ?? info.modo, MODELO[info.modelo] ?? info.modelo, MAQUINA[info.maquina] ?? info.maquina].filter(Boolean).join(' · ');
}

const milhares = (n) => (n >= 1000 ? `${(n / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} mil` : String(n));
const dolares = (valor) => `US$ ${valor.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const entradaDe = (m) => m.entrada + m.cacheLido + m.cacheGravado;

/** A medição em texto: { sessao, turno }. O custo é a estimativa de API do SDK (a conta é do plano). */
export function textoDaMedicao(medicao) {
  if (!medicao?.turnos) return { sessao: 'Sem turno medido ainda.', turno: '' };
  const { turnos, total, ultimo } = medicao;
  const sessao = `${turnos === 1 ? '1 turno' : `${turnos} turnos`} · ${milhares(entradaDe(total))} de entrada · `
    + `${milhares(total.saida)} de saída · ${dolares(total.custo)} (estimativa de API)`;
  const turno = ultimo
    ? `Último turno: ${milhares(entradaDe(ultimo))} de entrada · ${milhares(ultimo.saida)} de saída · ${Math.round(ultimo.duracaoMs / 1000)} s`
    : '';
  return { sessao, turno };
}

/** "14:05"; '' para o que veio do transcript (sem hora). */
export function horaDoItem(item) {
  return Number.isFinite(item?.em) ? new Date(item.em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '';
}
```

- [ ] **Step 3: Desligada na linha da situação (`public/detalhe-topo.js`)**

Na primeira linha de `linhaDaSituacao`, acrescente (o `haQuanto` é a função que ela já usa para "há 2 min"; se o nome for outro, use o de lá):

```js
  // Sessão do motor sem processo: a próxima mensagem a retoma (src/motor.js).
  if (sessao.desligada) return `Desligada ${haQuanto(sessao.since, agora)}`;
```

Run: `node --test test/conversa.test.js test/detalhe-topo.test.js`
Expected: PASS.

- [ ] **Step 4: Marcação do detalhe (`public/index.html`)**

1. Na `<section class="detalhe-conversa" aria-label="Conversa">`, acrescente `id="detail-resumo"`.
2. Logo antes dela (depois do `</section>` do `#detail-request`), acrescente:

```html
      <!-- Sessão do motor: a conversa inteira (pedidos, respostas e passos recolhidos). O resumo de cima some. -->
      <section id="motor-conversa" class="motor-conversa" aria-label="Conversa" hidden>
        <p id="motor-desligada" class="motor-aviso" hidden>Desligada: o processo desta sessão parou (o painel reiniciou ou o claude caiu). A conversa está guardada; mande uma mensagem para continuar de onde parou. O turno que estava rodando não volta.</p>
        <ol id="motor-lista" class="motor-lista"></ol>
      </section>
      <section id="motor-demanda" class="detail-block motor-demanda" aria-labelledby="motor-demanda-titulo" hidden>
        <h3 id="motor-demanda-titulo" class="detalhe-rotulo">Demanda</h3>
        <p id="motor-demanda-nome" class="motor-demanda-nome"></p>
        <p id="motor-demanda-modo" class="detail-meta"></p>
        <p id="motor-medicao" class="detail-meta"></p>
        <p id="motor-medicao-turno" class="detail-meta"></p>
      </section>
```

3. Na `#act-row`, logo depois do `#act-message`, acrescente:

```html
          <button id="act-interrupt" class="act-btn" type="button" hidden>Interromper</button>
```

(Use as classes de rótulo, bloco e botão que o detalhe de hoje já usa nos irmãos; as acima são essas.)

- [ ] **Step 5: `public/detail-conversa.js`**

```js
// A conversa de uma sessão do motor no detalhe (src/motor.js): pedidos seus, respostas do Claude em markdown, passos
// seguidos recolhidos numa linha e os avisos do painel; embaixo, a demanda com o modo e a medição. Sessão de fora
// (sem `conversa` no detalhe) continua com o resumo de hoje.
import { el } from './format.js';
import { renderMarkdown } from './markdown.js';
import { horaDoItem, linhaDoModo, linhasDaConversa, resumoDosPassos, textoDaMedicao } from './conversa.js';

const $ = (id) => document.getElementById(id);
/** Perto do fim da lista (px): ela acompanha o que chega; mais acima, você está lendo e ela não pula. */
const PERTO_DO_FIM = 80;

function itemDaLinha(linha) {
  const item = el('li', `motor-item motor-${linha.tipo}`);
  if (linha.tipo === 'passos') {
    const detalhes = el('details', 'motor-passos');
    const lista = el('ol', 'tools');
    lista.append(...linha.passos.map((passo) => el('li', 'passo', passo)));
    detalhes.append(el('summary', '', resumoDosPassos(linha.passos)), lista);
    item.append(detalhes);
    return item;
  }
  if (linha.tipo === 'claude') {
    const resposta = el('div', 'answer md');
    resposta.replaceChildren(renderMarkdown(linha.texto));
    item.append(resposta);
  } else if (linha.tipo === 'voce') {
    const pedido = el('p', 'prompt', linha.texto);
    // Na conversa o pedido vai inteiro (o resumo de cima corta em 4 linhas).
    pedido.dataset.open = '';
    item.append(pedido);
  } else {
    item.append(el('p', 'motor-aviso', linha.texto));
  }
  const hora = horaDoItem(linha);
  if (hora) item.append(el('span', 'chat-meta', hora));
  return item;
}

export function createConversa() {
  const secao = $('motor-conversa');
  const lista = $('motor-lista');
  const desligada = $('motor-desligada');
  const demanda = $('motor-demanda');
  const resumo = $('detail-resumo');
  return {
    /** `data`: o detalhe (GET /api/sessions/:id). */
    fill(data) {
      const doMotor = Array.isArray(data.conversa);
      secao.hidden = !doMotor;
      demanda.hidden = !doMotor;
      resumo.hidden = doMotor;
      if (!doMotor) return;
      desligada.hidden = data.desligada !== true;
      const acompanhar = lista.scrollHeight - lista.scrollTop - lista.clientHeight < PERTO_DO_FIM;
      lista.replaceChildren(...linhasDaConversa(data.conversa).map(itemDaLinha));
      if (acompanhar) lista.scrollTop = lista.scrollHeight;
      $('motor-demanda-nome').textContent = data.demanda?.titulo ?? '';
      $('motor-demanda-modo').textContent = linhaDoModo(data.motorInfo);
      const { sessao, turno } = textoDaMedicao(data.medicao);
      $('motor-medicao').textContent = sessao;
      $('motor-medicao-turno').textContent = turno;
    },
    reset() {
      secao.hidden = true;
      demanda.hidden = true;
      resumo.hidden = false;
      lista.replaceChildren();
    },
  };
}
```

Confira de onde o detalhe de hoje importa `el` e o desenho do markdown (`grep -n "^import" public/detail.js`) e use os mesmos módulos e nomes; `renderMarkdown` pode devolver um nó ou um fragmento — use-o como o detalhe de hoje usa na resposta.

- [ ] **Step 6: Ligar no detalhe (`public/detail.js`)**

1. Import: `import { createConversa } from './detail-conversa.js';`
2. Logo depois de `let lastHeader = null;`, acrescente:

```js
  /** Sessão do motor aberta: o pedido não está também no Mac, e a caixa de mensagem vale sempre. */
  let sessaoDoMotor = false;
  /** `conversaSeq` mostrado por último: mudou no snapshot, o detalhe relê a conversa. */
  let shownSeq = null;
  const conversa = createConversa();
```

3. Em `fillControls`, troque `chatBox.fill(data, features()?.chat === true);` por:

```js
    chatBox.fill(data, features()?.chat === true || data.motor === true);
```

4. Troque a linha do `avisoDoMac` por:

```js
  const avisoDoMac = (pedido) => {
    if (sessaoDoMotor) return '';
    return comoFolha.matches ? textosDoPedido(pedido).macNaFolha : textosDoPedido(pedido).mac;
  };
```

5. Em `open(id, session)`:
   - dentro do `if (openId !== id) {`, acrescente `conversa.reset();` e `shownSeq = null;`;
   - logo depois de `openId = id;`, acrescente `if (session) sessaoDoMotor = session.motor === true;`;
   - dentro do `try`, logo depois de `if (openId !== id) return;`, acrescente:

```js
      sessaoDoMotor = data.motor === true;
      conversa.fill(data);
      shownSeq = data.conversaSeq ?? null;
```

6. Em `onSnapshot`, troque `if (current !== (shown?.id ?? null)) open(openId, session);` por:

```js
    if (current !== (shown?.id ?? null)) open(openId, session);
    // Sessão do motor com item novo na conversa: relê.
    else if (session.conversaSeq !== undefined && session.conversaSeq !== shownSeq) {
      shownSeq = session.conversaSeq;
      open(openId);
    }
```

(o `else if (session.status !== shownStatus)` e o `else` seguem depois, como estão.)

Os trechos acima citam a forma do `detail.js` de hoje; se uma linha estiver um pouco diferente, aplique a mesma mudança sobre a linha equivalente.

- [ ] **Step 7: Interromper e Encerrar (`public/session-actions.js` e `public/acoes.js`)**

Em `public/acoes.js`, no objeto `FEITO`, acrescente:

```js
  interrupt: () => 'Turno interrompido. A sessão continua aberta.',
```

Em `createDetailActions`:
1. Junto das outras constantes: `const interrupt = $('act-interrupt');`
2. Junto dos outros listeners: `interrupt.addEventListener('click', () => run('interrupt'));`
3. Em `fill`, troque as linhas de `close.hidden` e `remove.hidden` por:

```js
      // Sessão do motor: Interromper durante o turno e Encerrar sempre (não depende do ajuste de fechar).
      interrupt.hidden = !(current.motor && current.status === 'working');
      close.hidden = !(((flags.closeRemove && current.background) || current.motor) && alive);
      close.textContent = current.motor ? 'Encerrar sessão' : 'Fechar sessão';
      remove.hidden = !(flags.closeRemove && current.background && !current.motor);
```

(`run`, `flags`, `current` e `alive` são os nomes do `createDetailActions` de hoje; se o `close` pede confirmação com um texto, troque "fechar" por "encerrar" no texto quando `current.motor`.)

- [ ] **Step 8: Estilo (`public/detail.css`)**

No fim do arquivo:

```css
/* Sessão do motor: a conversa inteira, rolando sozinha quando você está no fim. */
.motor-conversa { display: flex; flex-direction: column; gap: var(--cb-esp-3); }
.motor-lista {
  display: flex; flex-direction: column; gap: 12px; margin: 0; padding: 0; list-style: none;
  max-height: 60vh; overflow-y: auto; overscroll-behavior: contain;
}
.motor-item { display: flex; flex-direction: column; gap: 4px; }
.motor-voce { align-items: flex-end; }
.motor-passos summary { cursor: pointer; font: 400 var(--cb-letra-p) / 1.4 var(--cb-fonte-codigo); color: var(--cb-tinta-dim); }
.motor-passos .tools { margin-top: var(--cb-esp-2); }
.motor-aviso {
  margin: 0; padding: 10px 12px; border-radius: var(--cb-raio-m);
  border: 1px dashed color-mix(in srgb, var(--cb-vidro-tinta) 32%, transparent);
  color: var(--cb-tinta-suave); font-size: var(--cb-letra-m); line-height: 1.45;
}
.motor-demanda-nome { margin: 0; font-weight: 600; color: var(--cb-tinta-forte); }
```

(mesma conferência dos tokens da Task 12, passo 4.)

- [ ] **Step 9: Rodar tudo**

Run: `npm test 2>&1 | tail -5`
Expected: `# fail 0` (se um teste do front conferir os ids do `index.html` ou os textos do `FEITO`, ajuste-o aos novos).

- [ ] **Step 10: Ver na tela (sem sessão real)**

Suba um painel de teste e abra no navegador do app (`mcp__Claude_Browser__preview_start` com a URL), em 1440 e 390 px:

```bash
PAINEL_DIR="$(mktemp -d)" PAINEL_PORT=7788 PAINEL_DESCOBRIR=0 PAINEL_CARGA=0 node src/server.js
```

Confira a janela Nova demanda (Título, Projeto, Máquina com a VPS tracejada, Modelo com Opus marcado, Primeiro pedido, Vigiar, "Abrir demanda") contra o quadro "Nova demanda" do layout. A conversa e o "Desligada" ficam para o teste de ponta a ponta (Task 15).

- [ ] **Step 11: Commit**

```bash
git add public/conversa.js public/detail-conversa.js public/index.html public/detail.js public/detail.css public/session-actions.js public/acoes.js public/detalhe-topo.js test/conversa.test.js test/detalhe-topo.test.js
git commit -m "feat(telas): conversa ao vivo, demanda e medição, Interromper e Desligada no detalhe"
```

---

### Task 14: Documentação

**Files:**
- Create: `docs/adr/0006-motor-de-sessoes-pelo-agent-sdk-e-dados-em-sqlite.md`
- Modify: `docs/tecnico.md`, `GLOSSARY.md`, `README.md`, `docs/estudos/spec-pr1-motor.md`

- [ ] **Step 1: ADR 0006**

Confira o formato dos ADRs de hoje (`ls docs/adr/ && head -5 docs/adr/0005-*.md`) e siga o mesmo cabeçalho. Conteúdo:

```markdown
---
status: accepted
---

# Motor de sessões pelo Agent SDK e dados em SQLite

O painel passa a abrir e conduzir sessões do Claude Code (06/12/2026), em vez de só observar as que o app e o
terminal abrem. O caminho é o Agent SDK (`@anthropic-ai/claude-agent-sdk`) apontando para o `claude` instalado,
com o login do plano: o `query()` com fila de entrada deixa mandar mensagem a qualquer momento, interromper,
aprovar pelo `canUseTool` e retomar pelo id. O `claude --bg` não dava a conversa nem a aprovação sem o diálogo do
Mac. O motor nunca roda pela API: o ambiente do processo sai sem chaves, tokens, URL própria nem provedor de nuvem,
e a sessão é recusada se a conta não for do plano (`accountInfo().apiProvider === 'firstParty'` e `apiKeySource`
`none`).

Demandas, sessões do motor e a medição de cada turno ficam num SQLite do próprio Node (`node:sqlite`), em
`~/.config/painel-claude/painel.db`. A conversa não é copiada: o transcript é a fonte.

## Consequências

- O painel deixa de ter zero dependências: o SDK (versão exata) e as dependências par dele (`@anthropic-ai/sdk`,
  `@modelcontextprotocol/sdk`, `zod`). O instalador roda `npm ci --omit=dev --omit=optional`; os binários
  opcionais do SDK (~390 MB) ficam de fora porque o motor usa o `claude` instalado.
- Node 22.13 ou mais novo, por causa do `node:sqlite`, que ainda escreve um aviso de experimental no log.
- Cada atualização do SDK ou do `claude` pode mudar eventos: a versão fica fixa e o teste do caminho B
  (`docs/estudos/teste-caminho-b.md`) roda de novo antes de subir.
- Os termos do SDK com o login do plano continuam um risco aceito (`docs/estudos/orca.md`).
```

(Se `docs/estudos/teste-caminho-b.md` ou `orca.md` não existirem nesta branch, cite a seção da spec que fala deles.)

- [ ] **Step 2: `docs/tecnico.md`**

1. Na tabela de Peças, troque a linha de `src/` por:

```markdown
| `src/` | Servidor Node com uma dependência (o Agent SDK, [ADR 0006](adr/0006-motor-de-sessoes-pelo-agent-sdk-e-dados-em-sqlite.md)): recebe os hooks, conduz as sessões do motor, guarda o estado e serve a API e o painel. |
```

troque a linha de `src/chat.js`, `src/control.js` por:

```markdown
| `src/chat.js`, `src/control.js` | Fila das mensagens para as sessões de fora; `claude stop` e `rm`. |
| `src/motor.js`, `src/motor-eventos.js`, `src/permissao-motor.js`, `src/ambiente.js` | O motor de sessões: abre e conduz pelo Agent SDK, traduz o stream em eventos e conversa, aprova pelo `canUseTool` e garante o plano. |
| `src/banco.js`, `src/medicao.js`, `src/demandas.js` | O banco (`painel.db`): demandas, sessões do motor e a medição de cada turno. |
```

e, na linha de `src/actions.js`, troque `abrir` por `Nova demanda`.

2. Na tabela da API, troque a linha de `POST /api/sessions` por:

```markdown
| `POST /api/demandas` | `{ titulo, pasta, modelo?, pedido, vigiar? }` ou `{ titulo, parentId, modelo?, pedido, vigiar? }`. Ajuste `launch`. Modelo de `opus`, `sonnet`, `haiku` (padrão `opus`). Cria a demanda e abre a sessão no modo Livre pelo motor. 200 `{ demandaId, sessionId, vigiar }`; 400 com o motivo; 502 se o `claude` não abriu ou a conta não é do plano |
| `POST /api/sessions/:id/interrupt` | só sessão do motor: para o turno, a sessão segue viva. 200 `{ interrompida, naFila }`; 409 nas outras |
```

e acrescente ao fim da linha de `POST /api/sessions/:id/message`: `Sessão do motor: não depende do ajuste, e uma sessão Desligada é retomada.`; ao fim da de `close`/`remove`: `Sessão do motor: close encerra (sem depender do ajuste); remove dá 409.`; e ao fim da linha de `GET /api/sessions/:id`: `Sessão do motor: também conversa, demanda, motorInfo e medicao.`

3. Troque a seção `## Abrir, fechar e apagar sessões` inteira por:

```markdown
## Motor de sessões (Nova demanda)

- **Abrir:** Nova demanda cria a demanda e abre a sessão pelo Agent SDK (`query()` com fila de entrada), com o
  `claude` instalado (`pathToClaudeCodeExecutable`), na pasta do projeto, sem worktree (modo Livre). O id da
  sessão é escolhido antes (`sessionId`), então ela entra no store e no banco antes do processo. Sem
  `settingSources`: valem hooks, plugins, skills e o modo de permissão do `~/.claude/settings.json`, como no
  terminal.
- **Só pelo plano:** o ambiente do processo nasce de uma cópia do `process.env` sem `ANTHROPIC_API_KEY`,
  `ANTHROPIC_AUTH_TOKEN`, `CLAUDE_CODE_OAUTH_TOKEN`, `AWS_BEARER_TOKEN_BEDROCK`, `ANTHROPIC_BASE_URL` e os
  `CLAUDE_CODE_USE_*`. Antes do primeiro pedido o motor confere `accountInfo()` (`apiProvider` `firstParty`) e,
  no `init`, o `apiKeySource` (`none`); fora disso, fecha e mostra o motivo.
- **Estado:** cada mensagem do stream vira o evento de hook equivalente (`SessionStart`, `UserPromptSubmit`,
  `PreToolUse`, `PostToolUse`, `Stop`, `StopFailure`, `PermissionRequest`), com `cwd` e `transcript_path`. Os
  hooks do painel saem na hora com `PAINEL_MOTOR=1`, e o servidor ignora `/hook`, `/permission` e `/chat/wait`
  dos ids do motor: a sessão conta uma vez.
- **Aprovar e perguntar:** o `canUseTool` cai nos mesmos cartões (`src/permissions.js`), sem tempo-limite. Negar
  manda a mensagem que o SDK exige; pedido sem resposta (sinal abortado, sessão encerrada) vira negado.
- **Mensagem, Interromper, Encerrar:** a mensagem entra na fila (no turno em andamento ou no seguinte).
  Interromper para o turno; o que estava na fila vai no turno seguinte (o SDK não descarta). Encerrar fecha o
  processo, nega o pedido pendente e marca `encerrada_em`.
- **Desligada:** sessão do banco sem `encerrada_em` e sem processo (o painel reiniciou ou o `claude` caiu). Ao
  subir, o servidor põe cada uma no store assim, imune à limpeza das 12 h; a próxima mensagem retoma com `resume`
  e o mesmo id, uma retomada por vez.
- **Medição:** o `total_cost_usd` e o `modelUsage` do `result` são acumulados na sessão; o banco grava o acumulado
  e a diferença por turno, e por modelo em `turno_modelo`. Diferença negativa (um `/clear`) conta como zeragem.

## Fechar e apagar sessões de fora

- `claude stop <id>` e `claude rm <id>`, só para sessões listadas como `kind: "background"` pelo
  `claude agents --json` (ou abertas pelo painel antes do motor). O painel nunca manda sinal a processo nenhum,
  então sessões do app e do terminal não são fechadas por ele. `rm` apaga também o worktree da sessão.
```

(Leve para a seção nova o que a seção de hoje diz de fechar/apagar e não estiver acima.)

4. Em `## Desenvolvimento`, acrescente:

```markdown
- O banco fica em `$PAINEL_DIR/painel.db` (SQLite). Para olhar: `sqlite3 "$PAINEL_DIR/painel.db" '.tables'`.
- `npm ci --omit=dev --omit=optional` instala só o Agent SDK, sem os binários opcionais.
```

- [ ] **Step 3: `GLOSSARY.md`**

Na seção `### Sessões`, depois dos termos de Situação, acrescente:

```markdown
**Demanda**:
O trabalho que o dono pede ao painel, com título e projeto. Vive além das sessões que trabalham nela.
_Evitar_: tarefa, ticket

**Modo**:
Como uma sessão trabalha numa demanda. Hoje só **Livre**; Investigação, Análise e planejamento, Implementação e
Revisão chegam depois.

**Livre**:
O modo em que o dono conduz a sessão pelo painel, na pasta do projeto, sem worktree.

**Sessão do motor**:
Sessão aberta e conduzida pelo próprio painel (pelo Agent SDK), com a conversa no detalhe.
_Evitar_: sessão do SDK

**Desligada**:
Sessão do motor sem processo, porque o painel reiniciou ou o `claude` caiu. A conversa está guardada e a próxima
mensagem a retoma; o turno que rodava não volta.
_Evitar_: parada (é outra Situação), morta
```

- [ ] **Step 4: `README.md` e a spec**

No `README.md`, troque `[Node.js](https://nodejs.org) 20 ou mais novo` por `[Node.js](https://nodejs.org) 22.13 ou mais novo` e, na mesma linha, `O servidor do painel é em Node.` por `O servidor do painel é em Node (o banco usa o SQLite que vem nele).`

Em `docs/estudos/spec-pr1-motor.md`, troque o status para `**aprovada** (06/12/2026)`; no critério 4, troque `e a fila pendente aparece como "não enviada"` por `e a mensagem que estava na fila vai no turno seguinte, com um aviso na conversa (o SDK não descarta a fila)`; em 3.4, no item **Interromper**, troque o trecho sobre descartar a fila e mostrar "não enviada" por `seguem para o turno seguinte (o SDK não descarta), com um aviso na conversa`.

- [ ] **Step 5: Commit**

```bash
git add docs/adr/0006-motor-de-sessoes-pelo-agent-sdk-e-dados-em-sqlite.md docs/tecnico.md GLOSSARY.md README.md docs/estudos/spec-pr1-motor.md docs/superpowers/plans
git commit -m "docs: motor de sessões, banco, glossário e ADR 0006"
```

---

### Task 15: Verificação de ponta a ponta (critérios 2 a 9 da spec)

Roda com o `claude` de verdade, numa pasta de teste, com Haiku (custo de centavos). Nada aqui muda código: o que falhar volta como correção na task certa.

**Files:** nenhum (anote os resultados no PR).

- [ ] **Step 1: Painel de teste com uma pasta conhecida**

```bash
export PAINEL_DIR="$(mktemp -d)" PAINEL_PORT=7788 PAINEL_DESCOBRIR=0 PAINEL_CARGA=0
mkdir -p /tmp/painel-e2e && cd /tmp/painel-e2e && git init -q && echo '# teste' > README.md && cd -
node src/server.js
```

Para a pasta virar projeto conhecido do painel de teste, mande um evento de hook dela para ele (a lista de projetos vem das sessões que o painel já viu):

```bash
curl -s -X POST http://127.0.0.1:7788/hook -H 'Content-Type: application/json' \
  -d '{"hook_event_name":"SessionStart","session_id":"e2e-semente","cwd":"/tmp/painel-e2e"}'
```

Ligue o Ajuste "Abrir sessões" no painel de teste (aberto pelo próprio Mac).

- [ ] **Step 2: Critério 2 — abre pelo plano e aparece uma vez**

Nova demanda → título "E2E", projeto `painel-e2e`, Haiku, pedido "Responda só: ok". Confira:
- no log do servidor, nenhuma recusa; no banco, `sqlite3 "$PAINEL_DIR/painel.db" 'select modo, maquina, modelo from sessao'` → `livre|mac|haiku`;
- a sessão aparece **uma vez** na grade, e o detalhe mostra a conversa com o "ok".

- [ ] **Step 3: Critério 3 — pedido, Permitir, Negar, pergunta**

Mande: "Crie o arquivo a.txt com o texto a (Write). Depois rode `rm a.txt` (Bash)." Permita o Write, negue o Bash. Depois: "Use AskUserQuestion para perguntar se prefiro Azul ou Verde." Responda Verde no painel. Confira: "esperando você" na grade, Aviso se vigiada, `a.txt` criado, o Bash negado e o Claude dizendo Verde.

- [ ] **Step 4: Critério 4 — mensagem no meio do turno e Interromper**

Mande "Rode `for i in $(seq 1 30); do echo $i; sleep 1; done`" e, durante, mande "depois diga fim". Toque Interromper. Confira: o turno para, a sessão segue viva (sem erro), o aviso da fila aparece e a mensagem roda no turno seguinte.

- [ ] **Step 5: Critério 5 — Encerrar com pedido pendente**

Mande "Rode `ls` com Bash" e, com o cartão aberto, toque Encerrar sessão. Confira: o cartão some, a sessão fecha, `select encerrada_em from sessao` preenchido.

- [ ] **Step 6: Critério 6 — reinício e Desligada**

Abra outra demanda, deixe responder, pare o servidor (Ctrl+C) e suba de novo. Confira: a sessão aparece com "Desligada" no detalhe; mande duas mensagens rápidas: um processo só (`pgrep -fl "claude.*resume" | wc -l` → 1), mesmo id, a conversa antiga aparece em cima.

- [ ] **Step 7: Critério 7 — medição**

```bash
sqlite3 "$PAINEL_DIR/painel.db" "select sessao_id, round(sum(custo_api_usd_turno), 6), (select round(custo_api_usd, 6) from turno t2 where t2.sessao_id = t.sessao_id order by id desc limit 1) from turno t group by sessao_id"
```

Expected: as duas colunas de número iguais em cada sessão (inclusive a retomada no Step 6).

- [ ] **Step 8: Critério 8 — sessões de fora seguem iguais**

Com o painel de verdade (não o de teste), abra uma sessão no terminal: aprovação pelo hook e mensagem pelo asyncRewake funcionam como antes.

- [ ] **Step 9: Critério 9 — sem credencial**

Já coberto por `test/ambiente.test.js` e `test/motor.test.js` (recusa de `bedrock` e de chave no `init`). Confira só que `npm test` passa: `npm test 2>&1 | tail -3` → `# fail 0`.

- [ ] **Step 10: Os dois itens "Não verificado" da spec**

Anote no PR: (a) se o `close()` abortou o sinal do `canUseTool` (no Step 5 o cartão sumiu pelo `cancelSession` de qualquer jeito); (b) quais ferramentas o modo `auto` ainda mandou ao `canUseTool` nos Steps 3 a 5.

- [ ] **Step 11: Layout final contra o aprovado**

Com a sessão do Step 6 aberta, compare no navegador do app (1440 e 390 px) com os quadros "Detalhe: conversa ao vivo", "Detalhe no celular: pergunta" e "Celular: sessão desligada e erro" do layout. Diferença que importa vira correção na Task 13.
