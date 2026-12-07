# PR 4 — Página de projetos: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Dar ao painel a visão Projetos: os projetos por cliente (carga inicial do log-job, gestão no painel), a página de cada projeto com as sessões abertas, as demandas, as pastas por máquina e os últimos registros do log-job, e "Ligar a uma demanda" para as sessões abertas fora do painel, que passam a contar no estado da demanda e podem ser concluídas junto com ela.

**Architecture:** O servidor ganha um cliente do log-job (`src/log-job.js`: `fetch` com 5 s de tempo-limite, a chave só no cabeçalho `x-api-key`, cache de 60 s dos registros) e duas tabelas na migração 4 (`projeto`, com o nome `COLLATE NOCASE`, e `ligacao`). Ao subir e a cada hora, `sincronizarProjetos` traz os projetos de lá; pasta vista nova cria o projeto. As regras ficam em módulos puros (`src/projetos.js`: lista por cliente, página, validação; `src/demandas.js`: `criarEstadoDe`, que junta as sessões do motor e as ligadas, com o status corrigido pelo pedido aberto) e as rotas num arquivo com dependências injetadas (`src/projetos-rotas.js`). O instalador do Mac passa `LOG_JOB_URL` e `LOG_JOB_API_KEY` ao serviço pelo `EnvironmentVariables` do plist (600). O front ganha a visão Projetos no menu e na barra do celular (seis itens), a página `#/projeto/<nome>`, a janela Ligar, o bloco Demanda no detalhe da sessão ligada e o link do nome no cabeçalho do Quadro; textos e regras em `public/projetos.js` (puro), o DOM em `public/projetos-view.js` e `public/ligar-janela.js`.

**Tech Stack:** Node ≥ 22.13 (ESM, `node:sqlite`, `node:test`, `fetch` e `AbortSignal.timeout` nativos), front em JS puro (módulos em `public/`), launchd no Mac. Nenhuma dependência nova.

**Spec:** `docs/estudos/spec-pr4-projetos.md` (aprovada em 07/12/2026). **Layout:** quadros `Projetos`, `Projeto`, `Ligar`, `Registros`, `CelularLista` e `CelularProjeto` do projeto `layout-pr4` no Claude Design (aprovado em 07/12), com as duas notas do canvas: a barra de seis itens e as ações de mudar só com Abrir sessões ligado.

**Onde:** worktree nova `.claude/worktrees/pagina-projetos`, branch `feat/pagina-projetos`, saindo da `main` depois que o PR 2 (#85) e o PR 3 (#87) entrarem (`git log main --oneline | grep -cE '#85|#87'` dá 2). A spec, a arquitetura e este plano foram escritos na worktree `vigiar-painel-2faf2d` e ainda não estão commitados: antes da Task 1, copie `docs/estudos/spec-pr4-projetos.md` e `docs/estudos/arquitetura-ferramenta-central.md` para `docs/estudos/` e este arquivo para `docs/superpowers/plans/` da worktree nova, e rode `npm ci` nela. Rode todos os comandos de dentro dela.

**Como os patches entram:** cada mudança vem como um `git apply` com o diff inteiro (arquivo novo inclusive). O plano foi montado aplicando cada passo, na ordem, numa cópia do PR 3 (#87, que já traz o #85 e o #86) e rodando os comandos de cada passo: o "Esperado" de cada comando é o que saiu lá. Se a `main` tiver mudado depois do #87 e o `git apply` recusar, use `git apply --3way`; se ainda recusar, aplique à mão: o diff é a referência.

**Regras da execução:** nada de commit com linha de atribuição. A chave do log-job nunca vai a um arquivo do repositório, a um log, a uma resposta da API, à URL ou à saída do instalador; nos testes de tela o log-job é um servidor falso local com uma chave de teste. Os testes de tela usam um painel de teste na porta 7790 com dados temporários; o painel instalado (7777) não é tocado até a Task 13, e lá só pelo instalador. O painel é conferido só no Chrome, na largura do painel e no celular a 375 px.

## Desvios da spec (decididos ao escrever o plano)

1. **Ligar com sessão ou demanda que não existe responde 404**, não 400/409 (spec 3.6): é a convenção das rotas da casa (`sessão não encontrada`, `demanda não encontrada`). Sessão encerrada também dá 404. Os outros motivos seguem a spec: 409 para sessão do motor, sessão já ligada, demanda concluída e demanda de outro projeto; 400 para o pedido inválido.
2. **`estadoDe` mora em `src/demandas.js` como `criarEstadoDe({ banco, statusAtual })`**, com as dependências injetadas e testado sozinho, e não dentro do servidor (spec 3.7). Ele substitui `motor.estadoDaSessao`, que sai do motor e do `MOTOR_DESLIGADO`: o servidor passa a ter uma fonte só para o estado da demanda (cartão, detalhe e página).
3. **A sincronização é `sincronizarProjetos({ logJob, banco, agora })` em `src/projetos.js`**, testada com um log-job falso; o servidor só agenda (ao subir e a cada hora, `unref`).
4. **A escolha da Nova demanda (`src/escolha-rotas.js`) acha o projeto sem diferença de maiúsculas**, como a tabela `projeto`; antes comparava o nome exato.
5. **Concluir, continuar, ligar e desligar avisam o store (`store.notify()`)**: a página e os cartões mudam na hora, sem esperar o próximo evento de sessão.
6. **As rotas de projetos usam o token das Telas (`hasToken`)**, não o de exibição: a bancada e o relógio não leem projetos.
7. **O banco ganha também `demandasAbertas`, `ultimaAtividadePorProjeto`, `completarCliente` e `criarDemandaLigada`** (a spec só lista as tabelas): a lista pede uma consulta por tela, e criar a demanda com a ligação é uma transação só.
8. **A barra do celular tem seis itens com nomes curtos** ("Nova" e "Aparelho"; o nome inteiro vai em `titulo`, para o leitor de tela e a dica), e a Nova perde o botão redondo (`.barra-nova` sai do CSS), como no quadro `CelularLista`. O comando ⌘K ganha Projetos no "Ir para", com a tecla `G P`.
9. **Os registros vêm de `GET /logs?project=<nome em minúsculas>&limit=20`** e o motivo do erro vai à página como texto (`desligado`, `chave recusada`, `fora do ar`, `resposta inválida`); a página escolhe o aviso do quadro `Registros` por ele. Se a própria chamada ao painel falhar, a página mostra o aviso de "fora do ar".
10. **No celular a página do projeto não tem o menu "⋯"** do quadro `CelularProjeto`: Cliente e Esconder continuam no cabeçalho e quebram de linha. Um menu a mais para duas ações não paga o código.
11. **No cabeçalho do Quadro o nome vira link para a página do projeto** e recolher passa para o botão do ponto e da seta (alvo de 24 px, com `aria-label` "Recolher …"/"Mostrar as sessões de …"). Quadro "sem projeto" não tem link.
12. **O detalhe da sessão ligada ganha um bloco próprio (`#ligada`, `public/detail-ligada.js`)** com a demanda, o estado, o projeto e Concluir, em vez de reusar o `#motor-demanda`, que é preso à conversa do motor.
13. **A lista estreita (linha curta do `CelularLista`) vale por largura do contêiner** (`@container`, até 640 px), não só no celular: ao lado do detalhe aberto a lista também fica estreita.
14. **"Última atividade" de um projeto conta demanda, entrega e ligação** (`ultimaAtividadePorProjeto`); pasta vista não conta. Projeto só com pasta aparece como "sem atividade".
15. **`rotaDaDemanda` passa de `public/detail-modo.js` para `public/modos.js`**, para a página do projeto e o bloco da sessão ligada usarem a mesma.

## O que a base tem e a spec não previa (resolvido no plano)

| Onde | O que é | Como o plano resolve |
|---|---|---|
| `test/banco.test.js` (teste da migração 3) | espera `versao() === 3` | passa a esperar 4 (Task 3) |
| `src/motor.js`, `src/ligar-motor.js`, `test/motor.test.js` | `estadoDaSessao` no motor e no motor desligado | sai; o servidor usa `criarEstadoDe` (Task 5) |
| `test/comando.test.js` | o "Ir para" lista as visões de `VISOES` | ganha Projetos e `G P` (Task 9) |
| `public/barra.js`, `public/celular.css` | Nova é um botão redondo especial | vira item como os outros (Task 10) |
| `public/session-actions.js` | a Nova demanda guarda o projeto da abertura anterior | `open({ projeto })` marca o projeto pedido (Task 10) |
| banco novo (sem migração de 3 para 4) | o semeio da migração 4 só roda na atualização | `guardarPasta` também cria o projeto (Task 8); o painel de teste semeia com `acrescentarProjeto` (Task 13) |
| `docs/estudos/` | a `main` não tem a pasta | copiada para a worktree nova antes da Task 1 (a arquitetura muda na Task 12) |

## Mapa de arquivos

| Arquivo | Muda | Responsabilidade |
|---|---|---|
| `src/log-job.js` | novo | `createLogJob({ url, chave, fetch, agora })` → `{ ligado, projetos(), registros(nome, limite) }`, com os motivos de erro |
| `src/projetos.js` | novo | puro: `nomeDaRota`, `mudancaDoProjeto`, `pedidoDeLigar`, `sincronizarProjetos`, `listaDeProjetos`, `paginaDoProjeto` |
| `src/projetos-rotas.js` | novo | `GET /api/projetos`, `GET /api/projetos/:nome`, `GET /api/projetos/:nome/registros`, `POST /api/projetos/:nome`, `POST /api/ligacoes/:id`, `POST /api/ligacoes/:id/desligar` |
| `src/banco.js` | muda | migração 4 (`projeto`, `ligacao` e o semeio); métodos de projeto e de ligação |
| `src/demandas.js` | muda | `criarEstadoDe({ banco, statusAtual })` |
| `src/actions.js` | muda | `knownProjects` agrupa sem diferença de maiúsculas e tira os escondidos; concluir avisa o store |
| `src/escolha-rotas.js` | muda | projeto achado sem diferença de maiúsculas |
| `src/motor.js`, `src/ligar-motor.js` | muda | sai `estadoDaSessao` |
| `src/server.js` | muda | `statusAtual`, `estadoDe`, `withLigacao`, log-job, sincronização, projeto da pasta vista, rotas novas |
| `scripts/mac.js`, `scripts/install.js` | muda | `variaveisDoLogJob`, `EnvironmentVariables` escapado no plist, `gravarPlist` sempre em 600, aviso sem as variáveis |
| `public/projetos.js` | novo | puro: endereço da página, textos da lista, das sessões, das demandas, dos registros e da janela Ligar, projeto de partida |
| `public/projetos-view.js` | novo | DOM da lista e da página (pedidos com no máximo um a cada 2 s, registros à parte) |
| `public/ligar-janela.js` | novo | DOM da janela Ligar |
| `public/detail-ligada.js` | novo | bloco Demanda no detalhe da sessão de fora ligada |
| `public/projetos.css` | novo | lista, página, janela Ligar e celular |
| `public/navegacao.js` | muda | visão `projetos`; barra de seis itens com `titulo` |
| `public/app.js` | muda | tela `projetos`, `#/projeto/<nome>`, janela Ligar |
| `public/barra.js`, `public/menu.js`, `public/celular.css` | muda | ícone de pasta; Nova como item comum; seis itens a 375 px |
| `public/comando.js` | muda | Projetos no "Ir para" (`G P`) |
| `public/boards.js`, `public/boards.css` | muda | nome do Quadro leva à página do projeto |
| `public/detail.js`, `public/detail-modo.js`, `public/modos.js` | muda | bloco da sessão ligada; `rotaDaDemanda` compartilhada |
| `public/session-actions.js` | muda | `open({ projeto })` |
| `public/index.html` | muda | `<section id="projetos">`, janela `#ligar`, bloco `#ligada`, `projetos.css` |
| `test/log-job.test.js`, `test/projetos.test.js`, `test/projetos-rotas.test.js`, `test/projetos-tela.test.js` | novo | os módulos novos |
| `test/banco.test.js`, `test/demandas.test.js`, `test/actions.test.js`, `test/escolha-rotas.test.js`, `test/mac.test.js`, `test/motor.test.js`, `test/navegacao.test.js`, `test/barra.test.js`, `test/comando.test.js` | muda | o que mudou em cada um |
| `docs/tecnico.md`, `docs/estudos/arquitetura-ferramenta-central.md` | muda | rotas, tabelas, variáveis; o que ficou para depois |

---

### Task 1: O cliente do log-job (`src/log-job.js`)

**Files:**
- Create: `src/log-job.js`, `test/log-job.test.js`

- [ ] **Step 1: Testes do cliente**

Os testes usam um `fetch` falso que grava cada chamada: a chave só no cabeçalho `x-api-key` (nunca na URL), a barra final do endereço sai, `projetos()` devolve `{ nome, cliente }`, `registros()` pede o nome em minúsculas e guarda 60 s (erro não fica guardado), e cada falha vira o seu motivo (`chave recusada` no 401, `fora do ar` no 5xx, na rede e no tempo-limite, `resposta inválida` no resto). Sem `url` ou sem `chave`, `ligado` é falso e tudo lança `desligado`.

````bash
git apply <<'PATCH'
diff --git a/test/log-job.test.js b/test/log-job.test.js
new file mode 100644
index 0000000..a5df8f7
--- /dev/null
+++ b/test/log-job.test.js
@@ -0,0 +1,84 @@
+// test/log-job.test.js
+import { test } from 'node:test';
+import assert from 'node:assert/strict';
+import { createLogJob } from '../src/log-job.js';
+
+const URL_BASE = 'https://log-job.exemplo/';
+const CHAVE = 'chave-secreta-de-teste';
+const resposta = (status, corpo) => ({ ok: status >= 200 && status < 300, status, json: async () => corpo });
+
+/** fetch falso: grava cada chamada e devolve a próxima resposta da fila (ou lança o erro dela). */
+function fetchFalso(respostas) {
+  const chamadas = [];
+  const fila = [...respostas];
+  const fetch = async (url, opcoes) => {
+    chamadas.push({ url: String(url), opcoes });
+    const proxima = fila.shift();
+    if (proxima instanceof Error) throw proxima;
+    return proxima;
+  };
+  return { fetch, chamadas };
+}
+
+test('sem as duas variáveis o log-job fica desligado e nem chama a rede', async () => {
+  const { fetch, chamadas } = fetchFalso([]);
+  const semChave = createLogJob({ url: URL_BASE, chave: '', fetch });
+  assert.equal(semChave.ligado, false);
+  await assert.rejects(semChave.projetos(), { message: 'desligado' });
+  await assert.rejects(createLogJob({ url: undefined, chave: CHAVE, fetch }).registros('loja'), { message: 'desligado' });
+  assert.equal(chamadas.length, 0);
+});
+
+test('projetos: a chave só no cabeçalho x-api-key, com tempo-limite; devolve nome e cliente', async () => {
+  const { fetch, chamadas } = fetchFalso([resposta(200, [
+    { id: '1', name: 'loja', client: 'Gflex', userId: 'u' },
+    { id: '2', name: 'site', client: null, userId: 'u' },
+  ])]);
+  const logJob = createLogJob({ url: URL_BASE, chave: CHAVE, fetch });
+  assert.deepEqual(await logJob.projetos(), [{ nome: 'loja', cliente: 'Gflex' }, { nome: 'site', cliente: null }]);
+  const [{ url, opcoes }] = chamadas;
+  assert.equal(url, 'https://log-job.exemplo/projects');
+  assert.equal(opcoes.headers['x-api-key'], CHAVE);
+  assert.ok(opcoes.signal instanceof AbortSignal, 'o pedido leva o tempo-limite');
+  assert.ok(!url.includes(CHAVE), 'a chave nunca vai na URL');
+});
+
+test('registros: o nome em minúsculas no filtro, o limite, só os campos da página; cache de 60 s por projeto', async () => {
+  let agora = 1000;
+  const registro = { id: 'r1', description: 'Fez X', status: 'done', machine: 'mac', branch: 'main', loggedAt: '2026-12-07T10:00:00Z', repo: 'git@x', tags: [] };
+  const { fetch, chamadas } = fetchFalso([resposta(200, { data: [registro], total: 1, page: 1, limit: 20 }), resposta(200, { data: [], total: 0 })]);
+  const logJob = createLogJob({ url: 'https://log-job.exemplo', chave: CHAVE, fetch, agora: () => agora });
+  const esperado = [{ description: 'Fez X', status: 'done', machine: 'mac', branch: 'main', loggedAt: '2026-12-07T10:00:00Z' }];
+  assert.deepEqual(await logJob.registros('Loja', 20), esperado);
+  assert.equal(chamadas[0].url, 'https://log-job.exemplo/logs?project=loja&limit=20');
+  agora += 59_000;
+  assert.deepEqual(await logJob.registros('LOJA', 20), esperado, 'dentro de 60 s vem do cache');
+  assert.equal(chamadas.length, 1);
+  agora += 2_000;
+  assert.deepEqual(await logJob.registros('loja', 20), []);
+  assert.equal(chamadas.length, 2);
+});
+
+test('motivos curtos: 401 é chave recusada; rede, tempo-limite e 5xx são fora do ar; corpo estranho é resposta inválida', async () => {
+  const motivo = async (resp) => {
+    const { fetch } = fetchFalso([resp]);
+    const erro = await createLogJob({ url: URL_BASE, chave: CHAVE, fetch }).projetos().catch((e) => e);
+    assert.ok(!String(erro.message).includes(CHAVE));
+    return erro.message;
+  };
+  assert.equal(await motivo(resposta(401, { message: 'Invalid API key' })), 'chave recusada');
+  assert.equal(await motivo(resposta(503, {})), 'fora do ar');
+  assert.equal(await motivo(new TypeError('fetch failed')), 'fora do ar');
+  assert.equal(await motivo(Object.assign(new Error('timeout'), { name: 'TimeoutError' })), 'fora do ar');
+  assert.equal(await motivo(resposta(200, { nada: 1 })), 'resposta inválida');
+  assert.equal(await motivo(resposta(404, {})), 'resposta inválida');
+  assert.equal(await motivo({ ok: true, status: 200, json: async () => { throw new SyntaxError('x'); } }), 'resposta inválida');
+});
+
+test('erro não fica no cache: a próxima leitura tenta de novo', async () => {
+  const { fetch, chamadas } = fetchFalso([resposta(503, {}), resposta(200, { data: [] })]);
+  const logJob = createLogJob({ url: URL_BASE, chave: CHAVE, fetch });
+  await assert.rejects(logJob.registros('loja', 20), { message: 'fora do ar' });
+  assert.deepEqual(await logJob.registros('loja', 20), []);
+  assert.equal(chamadas.length, 2);
+});
PATCH
````

```bash
node --test test/log-job.test.js
```

Esperado: FALHA (`# fail 1`), porque o módulo ainda não existe (`ERR_MODULE_NOT_FOUND`), a começar por "test/log-job.test.js".

- [ ] **Step 2: O cliente**

````bash
git apply <<'PATCH'
diff --git a/src/log-job.js b/src/log-job.js
new file mode 100644
index 0000000..916edf6
--- /dev/null
+++ b/src/log-job.js
@@ -0,0 +1,67 @@
+// src/log-job.js
+// Cliente do log-job (gflex/log-job, no Railway): os projetos do usuário e os últimos registros de um projeto.
+// A chave vai só no cabeçalho x-api-key: nunca na URL, no log, na resposta da API nem no navegador. Sem LOG_JOB_URL
+// e LOG_JOB_API_KEY ele fica desligado e o resto do painel segue igual. Erro vira um motivo curto (a mensagem).
+export const TEMPO_LIMITE_MS = 5000;
+export const CACHE_MS = 60_000;
+export const MOTIVOS = Object.freeze({
+  desligado: 'desligado',
+  chave: 'chave recusada',
+  fora: 'fora do ar',
+  invalida: 'resposta inválida',
+});
+
+const falha = (motivo) => new Error(motivo);
+/** Só os campos que a página mostra: o resto do registro (repo, commit) não sai do servidor. */
+const registroDaPagina = ({ description, status, machine, branch, loggedAt }) => ({ description, status, machine, branch, loggedAt });
+
+/**
+ * @param {{ url?: string, chave?: string, fetch?: typeof fetch, agora?: () => number }} deps url e chave vêm de
+ *   LOG_JOB_URL e LOG_JOB_API_KEY; fetch e agora são trocados nos testes
+ */
+export function createLogJob({ url, chave, fetch = globalThis.fetch, agora = Date.now }) {
+  const ligado = Boolean(url && chave);
+  const base = String(url ?? '').replace(/\/+$/, '');
+  /** nome em minúsculas → { em, valor }: a página do projeto não espera o Railway a cada visita. */
+  const cache = new Map();
+
+  async function pedir(caminho) {
+    if (!ligado) throw falha(MOTIVOS.desligado);
+    let resposta;
+    try {
+      resposta = await fetch(`${base}${caminho}`, { headers: { 'x-api-key': chave, accept: 'application/json' }, signal: AbortSignal.timeout(TEMPO_LIMITE_MS) });
+    } catch {
+      throw falha(MOTIVOS.fora);
+    }
+    if (resposta.status === 401) throw falha(MOTIVOS.chave);
+    if (resposta.status >= 500) throw falha(MOTIVOS.fora);
+    if (!resposta.ok) throw falha(MOTIVOS.invalida);
+    try {
+      return await resposta.json();
+    } catch {
+      throw falha(MOTIVOS.invalida);
+    }
+  }
+
+  return {
+    ligado,
+    /** Os projetos do usuário da chave: [{ nome, cliente }]. */
+    async projetos() {
+      const lista = await pedir('/projects');
+      if (!Array.isArray(lista) || lista.some((p) => typeof p?.name !== 'string')) throw falha(MOTIVOS.invalida);
+      return lista.map((p) => ({ nome: p.name, cliente: typeof p.client === 'string' && p.client ? p.client : null }));
+    },
+    /** Os últimos `limite` registros do projeto (o log-job compara o nome em minúsculas), com cache de 60 s. */
+    async registros(nome, limite) {
+      const chaveDoCache = String(nome).toLowerCase();
+      const guardado = cache.get(chaveDoCache);
+      if (guardado && agora() - guardado.em < CACHE_MS) return guardado.valor;
+      const consulta = new URLSearchParams({ project: chaveDoCache, limit: String(limite) });
+      const corpo = await pedir(`/logs?${consulta}`);
+      if (!Array.isArray(corpo?.data)) throw falha(MOTIVOS.invalida);
+      const valor = corpo.data.map(registroDaPagina);
+      cache.set(chaveDoCache, { em: agora(), valor });
+      return valor;
+    },
+  };
+}
PATCH
````

```bash
node --test test/log-job.test.js
```

Esperado: PASSA (`# pass 5`, `# fail 0`).

- [ ] **Step 3: Commit**

```bash
git add src/log-job.js test/log-job.test.js
git commit -m "feat(log-job): cliente com tempo-limite de 5 s, cache de 60 s dos registros e motivos de erro"
```

---

### Task 2: O instalador passa as variáveis ao serviço (`scripts/mac.js`)

**Files:**
- Modify: `scripts/mac.js`, `scripts/install.js`, `test/mac.test.js`

- [ ] **Step 1: Testes do plist**

`variaveisDoLogJob(ambiente, settings)` pega cada variável do ambiente e, sem ela, do `env` do `~/.claude/settings.json`; faltando uma das duas, não passa nenhuma e diz quais faltam. `plistXml` põe `EnvironmentVariables` escapado (um `&` ou `<` no valor não quebra o XML) e `gravarPlist` deixa o arquivo em 600 mesmo quando o conteúdo não muda.

````bash
git apply <<'PATCH'
diff --git a/test/mac.test.js b/test/mac.test.js
index 57b1cd2..dc8dcec 100644
--- a/test/mac.test.js
+++ b/test/mac.test.js
@@ -1,10 +1,13 @@
 import { test } from 'node:test';
 import assert from 'node:assert/strict';
 import { execFileSync } from 'node:child_process';
-import { mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
+import { chmodSync, mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
 import { tmpdir } from 'node:os';
 import { join } from 'node:path';
-import { CHAT_SCRIPT, HOOK_EVENTS, HOOK_SCRIPT, PERMISSION_SCRIPT, withPainelHooks, withoutPainelHooks } from '../scripts/mac.js';
+import {
+  AVISO_SEM_LOG_JOB, CHAT_SCRIPT, HOOK_EVENTS, HOOK_SCRIPT, PERMISSION_SCRIPT, gravarPlist, plistXml, variaveisDoLogJob, withPainelHooks,
+  withoutPainelHooks,
+} from '../scripts/mac.js';
 
 const other = { hooks: [{ type: 'command', command: '/outro/hook' }] };
 
@@ -75,3 +78,37 @@ test('writeSettings mantém a permissão do settings.json, e o backup também',
   const backup = readdirSync(claudeDir).find((name) => name.startsWith('settings.json.bak-painel-'));
   assert.equal(statSync(join(claudeDir, backup)).mode & 0o777, 0o600);
 });
+
+const PLIST = Object.freeze({ nodePath: '/opt/node', serverPath: '/u/painel/src/server.js', logDir: '/u/.config/painel-claude' });
+
+test('plist: as variáveis do log-job vão em EnvironmentVariables, escapadas para o XML; sem elas, nada', () => {
+  const xml = plistXml({ ...PLIST, ambiente: { LOG_JOB_URL: 'https://x.exemplo/?a=1&b=<2>', LOG_JOB_API_KEY: 'k"\'1' } });
+  assert.match(xml, /<key>EnvironmentVariables<\/key>\n  <dict>\n    <key>LOG_JOB_URL<\/key><string>https:\/\/x\.exemplo\/\?a=1&amp;b=&lt;2&gt;<\/string>/);
+  assert.match(xml, /<key>LOG_JOB_API_KEY<\/key><string>k&quot;&apos;1<\/string>/);
+  assert.doesNotMatch(plistXml(PLIST), /EnvironmentVariables/);
+  assert.doesNotMatch(plistXml({ ...PLIST, ambiente: {} }), /EnvironmentVariables/);
+});
+
+test('variaveisDoLogJob: do ambiente de quem instala, senão do env do settings.json; faltando uma, nenhuma vai', () => {
+  const settings = { env: { LOG_JOB_URL: 'https://do-settings', LOG_JOB_API_KEY: 'chave-do-settings' } };
+  assert.deepEqual(variaveisDoLogJob({ LOG_JOB_URL: 'https://do-ambiente' }, settings), {
+    variaveis: { LOG_JOB_URL: 'https://do-ambiente', LOG_JOB_API_KEY: 'chave-do-settings' }, faltando: [],
+  });
+  assert.deepEqual(variaveisDoLogJob({}, { env: { LOG_JOB_URL: 'https://so-url' } }), { variaveis: {}, faltando: ['LOG_JOB_API_KEY'] });
+  assert.deepEqual(variaveisDoLogJob({}, {}), { variaveis: {}, faltando: ['LOG_JOB_URL', 'LOG_JOB_API_KEY'] });
+  assert.doesNotMatch(AVISO_SEM_LOG_JOB, /chave-do-settings/);
+  assert.match(AVISO_SEM_LOG_JOB, /log-job: sem LOG_JOB_URL\/LOG_JOB_API_KEY/);
+});
+
+test('gravarPlist: grava com permissão 600, também quando o plist já existia com 644, e diz se mudou', (t) => {
+  const pasta = mkdtempSync(join(tmpdir(), 'painel-plist-'));
+  t.after(() => rmSync(pasta, { recursive: true, force: true }));
+  const arquivo = join(pasta, 'LaunchAgents', 'x.plist');
+  assert.equal(gravarPlist({ arquivo, xml: '<a/>' }), true);
+  assert.equal(statSync(arquivo).mode & 0o777, 0o600);
+  writeFileSync(arquivo, '<a/>', { mode: 0o644 });
+  chmodSync(arquivo, 0o644);
+  assert.equal(gravarPlist({ arquivo, xml: '<a/>' }), false);
+  assert.equal(statSync(arquivo).mode & 0o777, 0o600);
+  assert.equal(gravarPlist({ arquivo, xml: '<b/>' }), true);
+});
PATCH
````

```bash
node --test test/mac.test.js
```

Esperado: FALHA (`# fail 1`), porque `AVISO_SEM_LOG_JOB` ainda não existe (`SyntaxError: … does not provide an export named`), a começar por "test/mac.test.js".

- [ ] **Step 2: O plist e o instalador**

O instalador lê o `settings.json` que já lia (para o hook e a statusline) e não imprime valor nenhum: só "passados ao serviço" ou o aviso.

````bash
git apply <<'PATCH'
diff --git a/scripts/install.js b/scripts/install.js
index 76eb99b..849d571 100644
--- a/scripts/install.js
+++ b/scripts/install.js
@@ -1,12 +1,12 @@
 // Instala o painel no Mac: hooks do Claude Code + serviço launchd sempre ligado.
-import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
-import { dirname, join } from 'node:path';
+import { chmodSync } from 'node:fs';
+import { join } from 'node:path';
 import { execFileSync } from 'node:child_process';
 import { loadConfig, DATA_DIR, rememberClaudeBin } from '../src/config.js';
 import { findClaude } from '../src/usage-probe.js';
 import {
-  HOOK_SCRIPT, PERMISSION_SCRIPT, CHAT_SCRIPT, LABEL, PLIST_FILE, ROOT, SETTINGS_FILE,
-  plistXml, reachableAddresses, readSettings, startService, withPainelHooks, writeSettings,
+  AVISO_SEM_LOG_JOB, HOOK_SCRIPT, PERMISSION_SCRIPT, CHAT_SCRIPT, LABEL, ROOT, SETTINGS_FILE,
+  gravarPlist, plistXml, reachableAddresses, readSettings, startService, variaveisDoLogJob, withPainelHooks, writeSettings,
 } from './mac.js';
 import { STATUSLINE_SCRIPT, saveOriginal, withPainelStatusLine } from './statusline.js';
 import { TUNNEL_LABEL, ensureTunnelService } from './tunel.js';
@@ -57,12 +57,11 @@ if (wrapped.original !== undefined) {
 if (process.argv.includes('--sem-servico')) {
   out('• serviço não instalado (--sem-servico); para subir na mão: npm start');
 } else {
-  const plist = plistXml({ nodePath: process.execPath, serverPath: join(ROOT, 'src', 'server.js'), logDir: DATA_DIR });
-  const plistChanged = !existsSync(PLIST_FILE) || readFileSync(PLIST_FILE, 'utf8') !== plist;
-  if (plistChanged) {
-    mkdirSync(dirname(PLIST_FILE), { recursive: true });
-    writeFileSync(PLIST_FILE, plist);
-  }
+  // O log-job da página de projetos: a chave vai só para o plist (600); daqui sai o aviso, nunca o valor.
+  const logJob = variaveisDoLogJob(process.env, settings);
+  const plist = plistXml({ nodePath: process.execPath, serverPath: join(ROOT, 'src', 'server.js'), logDir: DATA_DIR, ambiente: logJob.variaveis });
+  const plistChanged = gravarPlist({ xml: plist });
+  out(logJob.faltando.length ? `• ${AVISO_SEM_LOG_JOB}` : '✔ log-job: LOG_JOB_URL e LOG_JOB_API_KEY passados ao serviço');
   const action = startService({ uid, plistChanged });
   out(`✔ serviço ${LABEL} ${action} (log em ${join(DATA_DIR, 'servidor.log')})`);
   // Túnel da Cloudflare (ADR 0004): só se já foi ligado uma vez com `node scripts/tunel.js ligar`.
diff --git a/scripts/mac.js b/scripts/mac.js
index 18e0dd9..585d6bf 100644
--- a/scripts/mac.js
+++ b/scripts/mac.js
@@ -1,8 +1,8 @@
 // Peças comuns do instalador e do desinstalador (macOS).
 import { execFileSync } from 'node:child_process';
-import { chmodSync, copyFileSync, existsSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
+import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
 import { homedir, networkInterfaces } from 'node:os';
-import { join } from 'node:path';
+import { dirname, join } from 'node:path';
 import { fileURLToPath } from 'node:url';
 
 export const ROOT = fileURLToPath(new URL('..', import.meta.url));
@@ -95,7 +95,29 @@ export const withPainelHooks = (settings) => mergeHooks(settings, HOOK_PLAN, isM
 /** Devolve settings novos sem o hook do painel. */
 export const withoutPainelHooks = (settings) => stripHooks(settings, isMacCommand);
 
-export function plistXml({ nodePath, serverPath, logDir }) {
+/** As variáveis do log-job que o serviço recebe (src/log-job.js). */
+const VARIAVEIS_DO_LOG_JOB = Object.freeze(['LOG_JOB_URL', 'LOG_JOB_API_KEY']);
+export const AVISO_SEM_LOG_JOB = 'log-job: sem LOG_JOB_URL/LOG_JOB_API_KEY; a página de projetos fica sem os registros';
+
+/**
+ * As variáveis do log-job para o plist: cada uma do ambiente de quem instala, senão do `env` do settings.json (onde o
+ * plugin do log-job as guarda). Faltando alguma, nenhuma vai: o servidor só liga o log-job com as duas.
+ */
+export function variaveisDoLogJob(ambiente, settings) {
+  const valores = VARIAVEIS_DO_LOG_JOB.map((nome) => [nome, ambiente[nome] || settings?.env?.[nome] || '']);
+  const faltando = valores.filter(([, valor]) => typeof valor !== 'string' || !valor).map(([nome]) => nome);
+  return { variaveis: faltando.length ? {} : Object.fromEntries(valores), faltando };
+}
+
+const XML = Object.freeze({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' });
+export const escaparXml = (texto) => String(texto).replace(/[&<>"']/g, (c) => XML[c]);
+
+const blocoDoAmbiente = (ambiente) => {
+  const linhas = Object.entries(ambiente).map(([nome, valor]) => `    <key>${escaparXml(nome)}</key><string>${escaparXml(valor)}</string>`);
+  return linhas.length ? `  <key>EnvironmentVariables</key>\n  <dict>\n${linhas.join('\n')}\n  </dict>\n` : '';
+};
+
+export function plistXml({ nodePath, serverPath, logDir, ambiente = {} }) {
   return `<?xml version="1.0" encoding="UTF-8"?>
 <!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
 <plist version="1.0">
@@ -111,11 +133,25 @@ export function plistXml({ nodePath, serverPath, logDir }) {
   <key>KeepAlive</key><true/>
   <key>StandardOutPath</key><string>${join(logDir, 'servidor.log')}</string>
   <key>StandardErrorPath</key><string>${join(logDir, 'servidor.log')}</string>
-</dict>
+${blocoDoAmbiente(ambiente)}</dict>
 </plist>
 `;
 }
 
+/**
+ * Grava o plist só se mudou e deixa-o com permissão 600 sempre (também o que já existia com 644): ele pode levar a
+ * chave do log-job. Devolve se mudou (o serviço precisa ser recarregado).
+ */
+export function gravarPlist({ arquivo = PLIST_FILE, xml }) {
+  const mudou = !existsSync(arquivo) || readFileSync(arquivo, 'utf8') !== xml;
+  if (mudou) {
+    mkdirSync(dirname(arquivo), { recursive: true });
+    writeFileSync(arquivo, xml, { mode: 0o600 });
+  }
+  chmodSync(arquivo, 0o600);
+  return mudou;
+}
+
 const UNLOAD_WAIT_MS = 10_000;
 const BOOTSTRAP_TRIES = 5;
 const POLL_MS = 250;
PATCH
````

```bash
node --test test/mac.test.js
```

Esperado: PASSA (`# pass 10`, `# fail 0`).

- [ ] **Step 3: O plist gerado é válido**

```bash
node --input-type=module -e "import { plistXml } from './scripts/mac.js'; process.stdout.write(plistXml({ nodePath: '/usr/local/bin/node', serverPath: '/x/src/server.js', logDir: '/tmp', ambiente: { LOG_JOB_URL: 'https://a.b/?x=1&y=<2>', LOG_JOB_API_KEY: 'teste' } }))" > /tmp/painel-plist-teste.plist && plutil -lint /tmp/painel-plist-teste.plist && rm /tmp/painel-plist-teste.plist
```

Esperado: `/tmp/painel-plist-teste.plist: OK`.

- [ ] **Step 4: Commit**

```bash
git add scripts/install.js scripts/mac.js test/mac.test.js
git commit -m "feat(instalador): variáveis do log-job no plist do serviço, escapadas, com o plist sempre em 600"
```

---

### Task 3: Banco, migração 4 (`projeto` e `ligacao`)

**Files:**
- Modify: `src/banco.js`, `test/banco.test.js`

- [ ] **Step 1: Testes do banco**

Os testes novos: a migração de 3 para 4 semeia `projeto` com as pastas vistas e os projetos das demandas, sem repetir por maiúsculas; `acrescentarProjeto` não duplica (`Loja` e `loja` são um só); `completarCliente` só preenche o cliente vazio que você não mexeu; `mudarProjeto` grava `mudado_em` quando muda o cliente; demandas por projeto sem diferença de maiúsculas; ligar, desligar, ligações da demanda e `criarDemandaLigada` numa transação; a última atividade por projeto.

````bash
git apply <<'PATCH'
diff --git a/test/banco.test.js b/test/banco.test.js
index 3b8f3f1..afc4a0a 100644
--- a/test/banco.test.js
+++ b/test/banco.test.js
@@ -194,10 +194,90 @@ test('a migração 3 sobre um banco do PR 2 guarda os dados e dá modo livre ao
       return v;
     };
     createBanco({ arquivo });
-    assert.equal(versao(), 3);
+    assert.equal(versao(), 4);
     verifica(createBanco({ arquivo }));
-    assert.equal(versao(), 3);
+    assert.equal(versao(), 4);
   } finally {
     rmSync(dir, { recursive: true, force: true });
   }
 });
+
+test('a migração 4 semeia um projeto por nome visto (pasta ou demanda), sem diferença de maiúsculas e sem cliente', () => {
+  const dir = mkdtempSync(join(tmpdir(), 'painel-banco-v4-'));
+  const arquivo = join(dir, 'painel.db');
+  try {
+    const antigo = new DatabaseSync(arquivo);
+    antigo.exec(BANCO_DO_PR2);
+    const vePasta = antigo.prepare('INSERT INTO pasta_vista (maquina, caminho, nome, vista_em) VALUES (?, ?, ?, ?)');
+    vePasta.run('mac', '/u/dev/Loja', 'Loja', 10);
+    vePasta.run('vps-dev', '/home/dev/projects/loja', 'loja', 20);
+    antigo.prepare('INSERT INTO demanda (id, titulo, pasta, projeto, criada_em) VALUES (?, ?, ?, ?, ?)').run('d9', 'x', '/u/dev/api', 'api', 30);
+    antigo.close();
+    const banco = createBanco({ arquivo });
+    assert.deepEqual(banco.projetos().map((p) => [p.nome.toLowerCase(), p.cliente, p.escondido, p.mudadoEm]), [
+      ['api', null, false, null],
+      ['loja', null, false, null],
+    ]);
+    banco.fechar();
+  } finally {
+    rmSync(dir, { recursive: true, force: true });
+  }
+});
+
+test('projeto: o nome não diferencia maiúsculas; acrescentar não sobrescreve; completar só o cliente vazio e não mudado', () => {
+  const banco = createBanco({ arquivo: ':memory:' });
+  assert.equal(banco.acrescentarProjeto('Loja', null, 10), true);
+  assert.equal(banco.acrescentarProjeto('loja', 'Gflex', 20), false, 'loja e Loja são o mesmo projeto');
+  assert.deepEqual(banco.projeto('LOJA'), { nome: 'Loja', cliente: null, escondido: false, criadoEm: 10, mudadoEm: null });
+  assert.equal(banco.completarCliente('loja', 'Gflex'), true);
+  assert.equal(banco.completarCliente('loja', 'Outro'), false, 'já tem cliente');
+  assert.equal(banco.projeto('loja').cliente, 'Gflex');
+  assert.equal(banco.projeto('nao-existe'), null);
+});
+
+test('mudarProjeto: mudar o cliente grava mudado_em (e a sincronização não o completa mais); esconder não grava', () => {
+  const banco = createBanco({ arquivo: ':memory:' });
+  banco.acrescentarProjeto('site', null, 10);
+  assert.equal(banco.mudarProjeto('SITE', { escondido: true }, 50), true);
+  assert.deepEqual([banco.projeto('site').escondido, banco.projeto('site').mudadoEm], [true, null]);
+  assert.equal(banco.mudarProjeto('site', { cliente: null }, 60), true);
+  assert.equal(banco.projeto('site').mudadoEm, 60);
+  assert.equal(banco.completarCliente('site', 'Gflex'), false, 'você escolheu "sem cliente"');
+  assert.equal(banco.mudarProjeto('site', { cliente: 'OAB-RJ', escondido: false }, 70), true);
+  assert.deepEqual(banco.projeto('site'), { nome: 'site', cliente: 'OAB-RJ', escondido: false, criadoEm: 10, mudadoEm: 70 });
+  assert.equal(banco.mudarProjeto('nao-existe', { escondido: true }, 80), false);
+  assert.deepEqual(banco.projetos().map((p) => p.nome), ['site']);
+});
+
+test('demandas do projeto sem diferença de maiúsculas; abertas de todos; a última atividade por projeto', () => {
+  const banco = novo();
+  banco.criarDemanda({ id: 'd2', titulo: 'Outra', pasta: '/u/dev/Loja', projeto: 'Loja', criadaEm: 1500 });
+  banco.criarDemanda({ id: 'd3', titulo: 'Site', pasta: '/u/dev/site', projeto: 'site', criadaEm: 1200 });
+  banco.concluirDemanda('d3', 1300);
+  assert.deepEqual(banco.demandasDoProjeto('LOJA').map((d) => d.id), ['d2', 'd1'], 'da mais nova para a mais velha');
+  assert.deepEqual(banco.demandasAbertas().map((d) => d.id).sort(), ['d1', 'd2']);
+  banco.gravarEntrega({ demandaId: 'd1', sessaoId: 's1', modo: 'investigacao', tipo: 'achados', texto: 'x', criadaEm: 4000 });
+  banco.ligar({ sessaoId: 'fora-1', demandaId: 'd3', maquina: 'mac', titulo: 'Sessão do app', ligadaEm: 5000 });
+  assert.deepEqual(banco.ultimaAtividadePorProjeto(), { loja: 4000, site: 5000 });
+});
+
+test('ligação: ligar, ler, listar da demanda, desligar; a demanda nova com a ligação numa transação só', () => {
+  const banco = novo();
+  const ligacao = { sessaoId: 'fora-1', demandaId: 'd1', maquina: 'mac', titulo: 'ajusta o relatório', ligadaEm: 3000 };
+  banco.ligar(ligacao);
+  assert.deepEqual(banco.ligacaoDe('fora-1'), ligacao);
+  assert.throws(() => banco.ligar({ ...ligacao, ligadaEm: 3100 }), /UNIQUE|PRIMARY/);
+  assert.throws(() => banco.ligar({ ...ligacao, sessaoId: 'fora-2', demandaId: 'nao-existe' }), /FOREIGN KEY/);
+  assert.deepEqual(banco.ligacoesDaDemanda('d1'), [ligacao]);
+  assert.equal(banco.desligar('fora-1'), true);
+  assert.equal(banco.desligar('fora-1'), false);
+  assert.equal(banco.ligacaoDe('fora-1'), null);
+
+  const demanda = { id: 'd2', titulo: 'Da sessão', pasta: '/u/dev/loja', projeto: 'loja', criadaEm: 3500 };
+  banco.criarDemandaLigada(demanda, { ...ligacao, demandaId: 'd2', ligadaEm: 3500 });
+  assert.equal(banco.demanda('d2').titulo, 'Da sessão');
+  assert.equal(banco.ligacaoDe('fora-1').demandaId, 'd2');
+  banco.ligar({ ...ligacao, sessaoId: 'fora-2', demandaId: 'd2' });
+  assert.throws(() => banco.criarDemandaLigada({ ...demanda, id: 'd3' }, { ...ligacao, sessaoId: 'fora-2', demandaId: 'd3' }), /UNIQUE|PRIMARY/);
+  assert.equal(banco.demanda('d3'), null, 'a ligação falhou: a demanda não fica');
+});
PATCH
````

```bash
node --test test/banco.test.js
```

Esperado: FALHA (`# fail 6`), a começar por "a migração 3 sobre um banco do PR 2 guarda os dados e dá modo livre ao turno antigo; reab…", "a migração 4 semeia um projeto por nome visto (pasta ou demanda), sem diferença de maiúsc…".

- [ ] **Step 2: A migração e os métodos**

`criarDemanda` e `ligar` viram funções internas para `criarDemandaLigada` chamá-las sem `this` (o servidor desestrutura métodos do banco).

````bash
git apply <<'PATCH'
diff --git a/src/banco.js b/src/banco.js
index 507fa66..a2c8b6a 100644
--- a/src/banco.js
+++ b/src/banco.js
@@ -40,6 +40,18 @@ const MIGRACOES = Object.freeze([
    ALTER TABLE sessao ADD COLUMN proposta_modo TEXT;
    ALTER TABLE sessao ADD COLUMN proposta_motivo TEXT;
    ALTER TABLE turno ADD COLUMN modo TEXT NOT NULL DEFAULT 'livre';`,
+  // 4: os projetos (PR 4), sem diferença de maiúsculas (a pasta Loja e o loja do log-job são um só), e as sessões de
+  // fora ligadas a uma demanda. A semente usa OR IGNORE: Loja e loja na pasta_vista não podem derrubar a migração.
+  `CREATE TABLE projeto (
+     nome TEXT PRIMARY KEY COLLATE NOCASE, cliente TEXT, escondido INTEGER NOT NULL DEFAULT 0,
+     criado_em INTEGER NOT NULL, mudado_em INTEGER);
+   CREATE TABLE ligacao (
+     sessao_id TEXT PRIMARY KEY, demanda_id TEXT NOT NULL REFERENCES demanda(id),
+     maquina TEXT NOT NULL, titulo TEXT NOT NULL, ligada_em INTEGER NOT NULL);
+   CREATE INDEX ligacao_por_demanda ON ligacao(demanda_id);
+   INSERT OR IGNORE INTO projeto (nome, criado_em)
+     SELECT nome, MIN(vista_em) FROM pasta_vista WHERE nome <> '' GROUP BY nome
+     UNION ALL SELECT projeto, MIN(criada_em) FROM demanda WHERE projeto <> '' GROUP BY projeto;`,
 ]);
 
 /** As linhas do node:sqlite não têm protótipo; viram objetos comuns (e null quando não há linha). */
@@ -55,6 +67,9 @@ const SESSAO = `SELECT id, demanda_id AS demandaId, modo, maquina, modelo, cwd,
 const ENTREGA = `SELECT id, demanda_id AS demandaId, sessao_id AS sessaoId, modo, tipo, texto, criada_em AS criadaEm,
   respondida_em AS respondidaEm FROM entrega`;
 const DEMANDA = 'SELECT id, titulo, pasta, projeto, criada_em AS criadaEm, concluida_em AS concluidaEm FROM demanda';
+const PROJETO = 'SELECT nome, cliente, escondido, criado_em AS criadoEm, mudado_em AS mudadoEm FROM projeto';
+const LIGACAO = 'SELECT sessao_id AS sessaoId, demanda_id AS demandaId, maquina, titulo, ligada_em AS ligadaEm FROM ligacao';
+const projetoDaLinha = (linha) => (linha ? { ...linha, escondido: linha.escondido === 1 } : null);
 
 function transacao(db, fazer) {
   db.exec('BEGIN');
@@ -99,10 +114,16 @@ export function createBanco({ arquivo }) {
     return { ...soMedicao(linha), porModelo: Object.fromEntries(modelos.map((m) => [m.modelo, soMedicao(m)])) };
   }
 
+  function criarDemanda({ id, titulo, pasta, projeto, criadaEm }) {
+    db.prepare('INSERT INTO demanda (id, titulo, pasta, projeto, criada_em) VALUES (?, ?, ?, ?, ?)').run(id, titulo, pasta, projeto, criadaEm);
+  }
+  function ligar({ sessaoId, demandaId, maquina, titulo, ligadaEm }) {
+    db.prepare('INSERT INTO ligacao (sessao_id, demanda_id, maquina, titulo, ligada_em) VALUES (?, ?, ?, ?, ?)')
+      .run(sessaoId, demandaId, maquina, titulo, ligadaEm);
+  }
+
   return {
-    criarDemanda({ id, titulo, pasta, projeto, criadaEm }) {
-      db.prepare('INSERT INTO demanda (id, titulo, pasta, projeto, criada_em) VALUES (?, ?, ?, ?, ?)').run(id, titulo, pasta, projeto, criadaEm);
-    },
+    criarDemanda,
     demanda: (id) => plano(db.prepare(`${DEMANDA} WHERE id = ?`).get(id)),
     criarSessao({ id, demandaId, modo, maquina, modelo, cwd, abertaEm }) {
       db.prepare('INSERT INTO sessao (id, demanda_id, modo, maquina, modelo, cwd, aberta_em) VALUES (?, ?, ?, ?, ?, ?, ?)')
@@ -169,6 +190,50 @@ export function createBanco({ arquivo }) {
     },
     /** As pastas vistas, da mais nova para a mais velha. */
     pastasVistas: () => listaPastas.all().map(plano),
+    projetos: () => db.prepare(`${PROJETO} ORDER BY nome`).all().map(projetoDaLinha),
+    /** O projeto pelo nome, sem diferença de maiúsculas; null se não existe. */
+    projeto: (nome) => projetoDaLinha(db.prepare(`${PROJETO} WHERE nome = ?`).get(nome)),
+    /** true se entrou; um nome que já existe (em qualquer grafia) fica como está. */
+    acrescentarProjeto: (nome, cliente, criadoEm = Date.now()) => db.prepare(`INSERT INTO projeto (nome, cliente, criado_em) VALUES (?, ?, ?)
+      ON CONFLICT (nome) DO NOTHING`).run(nome, cliente, criadoEm).changes > 0,
+    /** O cliente do log-job só entra onde está vazio e você não escolheu (mudado_em). true se mudou. */
+    completarCliente: (nome, cliente) => db.prepare('UPDATE projeto SET cliente = ? WHERE nome = ? AND cliente IS NULL AND mudado_em IS NULL')
+      .run(cliente, nome).changes > 0,
+    /** { cliente } e/ou { escondido }: mudado_em só quando o cliente veio. true se o projeto existe. */
+    mudarProjeto(nome, mudanca, agora = Date.now()) {
+      const temCliente = Object.hasOwn(mudanca, 'cliente');
+      const temEscondido = Object.hasOwn(mudanca, 'escondido');
+      return db.prepare(`UPDATE projeto SET
+        cliente = CASE WHEN ? THEN ? ELSE cliente END,
+        mudado_em = CASE WHEN ? THEN ? ELSE mudado_em END,
+        escondido = CASE WHEN ? THEN ? ELSE escondido END WHERE nome = ?`)
+        .run(temCliente ? 1 : 0, temCliente ? mudanca.cliente : null, temCliente ? 1 : 0, agora, temEscondido ? 1 : 0,
+          mudanca.escondido ? 1 : 0, nome).changes > 0;
+    },
+    /** As demandas do projeto, da mais nova para a mais velha (demanda.projeto guarda o nome como a pasta o tinha). */
+    demandasDoProjeto: (nome) => db.prepare(`${DEMANDA} WHERE lower(projeto) = lower(?) ORDER BY criada_em DESC, id`).all(nome).map(plano),
+    demandasAbertas: () => db.prepare(`${DEMANDA} WHERE concluida_em IS NULL ORDER BY criada_em DESC, id`).all().map(plano),
+    /** { projeto em minúsculas: a marca mais nova entre a criação das demandas, as entregas e as ligações }. */
+    ultimaAtividadePorProjeto() {
+      const linhas = db.prepare(`SELECT lower(d.projeto) AS chave, MAX(x.em) AS em FROM (
+          SELECT id, criada_em AS em FROM demanda
+          UNION ALL SELECT demanda_id, criada_em FROM entrega
+          UNION ALL SELECT demanda_id, ligada_em FROM ligacao) x
+        JOIN demanda d ON d.id = x.id GROUP BY chave`).all();
+      return Object.fromEntries(linhas.map(({ chave, em }) => [chave, em]));
+    },
+    ligar,
+    /** true se a sessão estava ligada. */
+    desligar: (sessaoId) => db.prepare('DELETE FROM ligacao WHERE sessao_id = ?').run(sessaoId).changes > 0,
+    ligacaoDe: (sessaoId) => plano(db.prepare(`${LIGACAO} WHERE sessao_id = ?`).get(sessaoId)),
+    ligacoesDaDemanda: (demandaId) => db.prepare(`${LIGACAO} WHERE demanda_id = ? ORDER BY ligada_em, sessao_id`).all(demandaId).map(plano),
+    /** "Nova demanda com esta sessão": a demanda e a ligação entram juntas, ou nenhuma. */
+    criarDemandaLigada(demanda, ligacao) {
+      transacao(db, () => {
+        criarDemanda(demanda);
+        ligar(ligacao);
+      });
+    },
     fechar: () => db.close(),
   };
 }
PATCH
````

```bash
node --test test/banco.test.js
```

Esperado: PASSA (`# pass 19`, `# fail 0`).

- [ ] **Step 3: Tudo**

```bash
npm test
```

Esperado: PASSA (`# pass 1008`, `# fail 0`).

- [ ] **Step 4: Commit**

```bash
git add src/banco.js test/banco.test.js
git commit -m "feat(banco): migração 4 com projeto (sem diferença de maiúsculas) e ligação de sessão de fora"
```

---

### Task 4: Nova demanda e escolha sem diferença de maiúsculas e sem os escondidos

**Files:**
- Modify: `src/actions.js`, `src/escolha-rotas.js`, `src/server.js`, `test/actions.test.js`, `test/escolha-rotas.test.js`

- [ ] **Step 1: Testes**

`knownProjects(linhas, maquinas, escondidos)` agrupa `Loja` e `loja` (fica a grafia vista por último) e tira os escondidos; `/api/projects` não traz o escondido; a escolha acha `LOJA`.

````bash
git apply <<'PATCH'
diff --git a/test/actions.test.js b/test/actions.test.js
index e674747..dd16a36 100644
--- a/test/actions.test.js
+++ b/test/actions.test.js
@@ -22,7 +22,7 @@ const VISTAS = Object.freeze([
 ]);
 
 /** Servidor de verdade com as rotas de ação e dependências falsas; devolve o que cada uma recebeu. */
-async function setup({ semBanco = false, features = {}, agents = [], falhaDoMotor = null, semClaude = false, vistas = VISTAS } = {}) {
+async function setup({ semBanco = false, features = {}, agents = [], falhaDoMotor = null, semClaude = false, vistas = VISTAS, escondidos = [] } = {}) {
   let current = normalizeFeatures(features);
   const calls = [];
   const ended = [];
@@ -92,6 +92,7 @@ async function setup({ semBanco = false, features = {}, agents = [], falhaDoMoto
     banco: semBanco ? null : banco,
     pastasVistas: () => vistas,
     maquinas: () => ['mac', 'vps-dev'],
+    escondidos: () => escondidos,
     features: { get: () => current, set: (next) => { current = normalizeFeatures(next); chat.setEnabled(current.chat); return current; } },
     isLoopback: (req) => isLocalHook(req.socket.remoteAddress ?? '', req.headers),
     isHookCaller: (req) => isLocalHook(req.socket.remoteAddress ?? '', req.headers) && !fromBrowser(req.headers),
@@ -270,6 +271,19 @@ test('knownProjects: casa as máquinas pelo nome da pasta; vale a vista mais nov
   ]);
 });
 
+test('knownProjects: Loja e loja são um projeto só, com a grafia vista por último; os escondidos saem, em qualquer grafia', () => {
+  const linhas = [
+    { maquina: 'vps-dev', caminho: '/home/dev/projects/loja', nome: 'loja', vistaEm: 40 },
+    { maquina: 'mac', caminho: '/u/dev/Loja', nome: 'Loja', vistaEm: 30 },
+    { maquina: 'mac', caminho: '/u/dev/backend', nome: 'backend', vistaEm: 20 },
+  ];
+  assert.deepEqual(knownProjects(linhas, ['mac', 'vps-dev']), [
+    { nome: 'backend', pastas: { mac: '/u/dev/backend' } },
+    { nome: 'loja', pastas: { 'vps-dev': '/home/dev/projects/loja', mac: '/u/dev/Loja' } },
+  ]);
+  assert.deepEqual(knownProjects(linhas, ['mac', 'vps-dev'], ['BACKEND']).map((p) => p.nome), ['loja']);
+});
+
 test('pastaVistaDe: a sessão que ganhou pasta agora vira a raiz do projeto naquela máquina', () => {
   assert.deepEqual(pastaVistaDe(undefined, { cwd: '/u/dev/site/.claude/worktrees/x' }, 7), { maquina: 'mac', caminho: '/u/dev/site', nome: 'site', vistaEm: 7 });
   assert.equal(pastaVistaDe(undefined, { cwd: '/home/dev/projects/site', machine: 'vps-dev' }, 7).maquina, 'vps-dev');
@@ -287,6 +301,12 @@ test('GET /api/projects: os projetos por nome, com a pasta de cada máquina', as
   } finally {
     await app.close();
   }
+  const escondido = await setup({ features: { launch: true }, escondidos: [NOME.toUpperCase()] });
+  try {
+    assert.deepEqual((await escondido.get('/api/projects')).body.data.projects, [], 'projeto escondido sai da Nova demanda');
+  } finally {
+    await escondido.close();
+  }
 });
 
 test('Nova demanda numa VPS: a pasta tem de ser uma das vistas naquela máquina; a filha abre na máquina da mãe', async () => {
diff --git a/test/escolha-rotas.test.js b/test/escolha-rotas.test.js
index eb9473d..8087f18 100644
--- a/test/escolha-rotas.test.js
+++ b/test/escolha-rotas.test.js
@@ -47,6 +47,7 @@ test('GET /api/escolha: token, chave "abrir sessões", projeto conhecido; o Mac
   try {
     assert.equal((await app.pedir('/api/escolha?projeto=oabrj-convenios', { token: 'errado' })).status, 401);
     assert.equal((await app.pedir('/api/escolha?projeto=nao-existe')).status, 404);
+    assert.equal((await app.pedir('/api/escolha?projeto=OABRJ-Convenios')).status, 200, 'o nome não diferencia maiúsculas');
     const { status, body } = await app.pedir('/api/escolha?projeto=oabrj-convenios');
     assert.equal(status, 200);
     assert.equal(body.data.sugerida, 'vps-dev');
PATCH
````

```bash
node --test test/actions.test.js test/escolha-rotas.test.js
```

Esperado: FALHA (`# fail 3`), a começar por "knownProjects: Loja e loja são um projeto só, com a grafia vista por último; os escondido…", "GET /api/projects: os projetos por nome, com a pasta de cada máquina".

- [ ] **Step 2: Implementação**

````bash
git apply <<'PATCH'
diff --git a/src/actions.js b/src/actions.js
index d8a4653..acfdec1 100644
--- a/src/actions.js
+++ b/src/actions.js
@@ -34,18 +34,21 @@ const SESSION_ACTION = /^\/api\/sessions\/([\w-]{1,80})\/(archive|unarchive|mess
 const DEMANDA_ACTION = /^\/api\/demandas\/([\w-]{1,80})\/(concluir|continuar)$/;
 
 /**
- * Pastas vistas (tabela pasta_vista, da mais nova para a mais velha) → projetos casados pelo nome da pasta:
+ * Pastas vistas (tabela pasta_vista, da mais nova para a mais velha) → projetos casados pelo nome da pasta, sem
+ * diferença de maiúsculas (Loja e loja são um só, com a grafia vista por último):
  * [{ nome, pastas: { mac: '/u/dev/loja', 'vps-dev': '/home/dev/projects/loja' } }]. Vale a pasta vista por último
- * em cada máquina; máquina fora de `maquinas` (saiu dos Ajustes) não entra.
+ * em cada máquina; máquina fora de `maquinas` (saiu dos Ajustes) e projeto escondido (tabela projeto) não entram.
  */
-export function knownProjects(linhas, maquinas) {
+export function knownProjects(linhas, maquinas, escondidos = []) {
+  const fora = new Set(escondidos.map((nome) => nome.toLowerCase()));
   const projetos = new Map();
-  linhas.filter((linha) => maquinas.includes(linha.maquina)).forEach(({ maquina, caminho, nome }) => {
-    const pastas = projetos.get(nome) ?? {};
+  linhas.filter((linha) => maquinas.includes(linha.maquina) && !fora.has(linha.nome.toLowerCase())).forEach(({ maquina, caminho, nome }) => {
+    const chave = nome.toLowerCase();
+    const projeto = projetos.get(chave) ?? { nome, pastas: {} };
     // Duas pastas de mesmo nome na mesma máquina: só a vista por último é oferecida.
-    if (!pastas[maquina]) projetos.set(nome, { ...pastas, [maquina]: caminho });
+    if (!projeto.pastas[maquina]) projetos.set(chave, { ...projeto, pastas: { ...projeto.pastas, [maquina]: caminho } });
   });
-  return [...projetos].map(([nome, pastas]) => ({ nome, pastas })).sort((a, b) => a.nome.localeCompare(b.nome));
+  return [...projetos.values()].sort((a, b) => a.nome.localeCompare(b.nome));
 }
 
 /** Sessão que ganhou pasta agora (nova, ou o cwd mudou) → a raiz do projeto naquela máquina; senão null. */
@@ -72,14 +75,15 @@ const wantsWatch = (body) => body.vigiar === true;
 /**
  * @param {object} deps store, chat, panel, control, discovery, motor (src/motor.js), banco (src/banco.js),
  *   pastasVistas() (as linhas de pasta_vista), maquinas() (os ids da escolha, src/escolha-maquina.js),
+ *   escondidos() (os nomes dos projetos escondidos, que saem da Nova demanda),
  *   features ({ get, set }), vigia ({ watch, isWatched }), isLoopback(req), isHookCaller(req) (loopback e sem
  *   cabeçalho de navegador), hasToken(req, url, opts), logError(context, error) e log(line)
  */
 export function createActionRoutes(deps) {
-  const { store, chat, panel, control, discovery, motor, banco, pastasVistas, maquinas, features, vigia, isLoopback, isHookCaller, hasToken, logError, log } = deps;
+  const { store, chat, panel, control, discovery, motor, banco, pastasVistas, maquinas, escondidos, features, vigia, isLoopback, isHookCaller, hasToken, logError, log } = deps;
   const isOn = (key) => features.get()[key] === true;
   const forbidden = (res) => sendJson(res, 403, { success: false, error: OFF });
-  const projetos = () => knownProjects(pastasVistas(), maquinas());
+  const projetos = () => knownProjects(pastasVistas(), maquinas(), escondidos());
 
   /** Id curto de uma sessão de segundo plano: aberta pelo painel ou listada como "background" pelo `claude agents`. */
   const jobOf = (id) => panel.jobOf(id)
diff --git a/src/escolha-rotas.js b/src/escolha-rotas.js
index b392697..b735350 100644
--- a/src/escolha-rotas.js
+++ b/src/escolha-rotas.js
@@ -18,7 +18,7 @@ export function createEscolhaRoutes(deps) {
   const { projetos, maquinas, sessoes, niveis, redes, ajustes, isOn, isLoopback, hasToken, log = () => {} } = deps;
 
   function escolha(res, nome) {
-    const projeto = projetos().find((p) => p.nome === nome);
+    const projeto = projetos().find((p) => p.nome.toLowerCase() === nome.toLowerCase());
     if (!projeto) return sendJson(res, 404, { success: false, error: 'projeto não encontrado' });
     const { padroesDeRede, limiteDeSessoes } = ajustes.get();
     return sendJson(res, 200, {
diff --git a/src/server.js b/src/server.js
index c76969b..d50c652 100644
--- a/src/server.js
+++ b/src/server.js
@@ -294,8 +294,10 @@ const maquinasEscolha = maquinasDaEscolha(carga.maquinas);
 /** Os Ajustes da escolha: a cópia em memória muda junto com o config.json (POST /api/ajustes/escolha). */
 let ajustesDaEscolha = config.escolha;
 const redes = createTesteDeRede({ maquinas: maquinasEscolha, run: cargaRun, testes: () => ajustesDaEscolha.testesDeRede, onErro: logError });
+/** Projetos escondidos (tabela projeto) saem da Nova demanda e da escolha da máquina. */
+const escondidos = () => banco?.projetos().filter((p) => p.escondido).map((p) => p.nome) ?? [];
 const escolhaRoutes = createEscolhaRoutes({
-  projetos: () => knownProjects(banco?.pastasVistas() ?? [], maquinasEscolha.map((m) => m.id)),
+  projetos: () => knownProjects(banco?.pastasVistas() ?? [], maquinasEscolha.map((m) => m.id), escondidos()),
   maquinas: () => maquinasEscolha,
   sessoes: () => store.all(),
   niveis: () => Object.fromEntries(carga.view().maquinas.map(({ id, nivel, puxou }) => [id, { nivel, puxou }])),
@@ -323,6 +325,7 @@ const actions = createActionRoutes({
   banco,
   pastasVistas: () => banco?.pastasVistas() ?? [],
   maquinas: () => maquinasEscolha.map((m) => m.id),
+  escondidos,
   features: {
     get: () => features,
     set(next) {
PATCH
````

```bash
node --test test/actions.test.js test/escolha-rotas.test.js
```

Esperado: PASSA (`# pass 30`, `# fail 0`).

- [ ] **Step 3: Commit**

```bash
git add src/actions.js src/escolha-rotas.js src/server.js test/actions.test.js test/escolha-rotas.test.js
git commit -m "feat(projetos): Nova demanda e escolha sem diferença de maiúsculas e sem os projetos escondidos"
```

---

### Task 5: O estado da demanda com as sessões ligadas (`criarEstadoDe`)

**Files:**
- Modify: `src/demandas.js`, `src/motor.js`, `src/ligar-motor.js`, `src/server.js`, `test/demandas.test.js`, `test/motor.test.js`

- [ ] **Step 1: Testes**

`criarEstadoDe({ banco, statusAtual })(demandaId)`: as sessões do motor levam o status de `statusAtual` (que já diz `waiting` quando há pedido aberto); a sessão ligada em `working` deixa a demanda em andamento e em `waiting`, na sua vez; a ligada que encerrou ou sumiu do store (`statusAtual` dá `undefined`) não conta; demanda que não existe dá `null`. O teste do motor perde as duas linhas de `estadoDaSessao`.

````bash
git apply <<'PATCH'
diff --git a/test/demandas.test.js b/test/demandas.test.js
index 4ccfb38..4aeeac5 100644
--- a/test/demandas.test.js
+++ b/test/demandas.test.js
@@ -1,6 +1,7 @@
 import { test } from 'node:test';
 import assert from 'node:assert/strict';
-import { MODELOS, estadoDaDemanda, novaDemanda, pedidoDeDemanda, pedidoDeLivre } from '../src/demandas.js';
+import { MODELOS, criarEstadoDe, estadoDaDemanda, novaDemanda, pedidoDeDemanda, pedidoDeLivre } from '../src/demandas.js';
+import { createBanco } from '../src/banco.js';
 
 const PASTAS = ['/u/dev/loja'];
 const BOM = { titulo: '  Filtro   de período ', pasta: '/u/dev/loja', modelo: 'sonnet', pedido: ' Investigue a consulta. ', vigiar: true };
@@ -67,3 +68,32 @@ test('sessão encerrada não conta: nem a proposta, nem a espera, nem o trabalho
   assert.deepEqual(estado({ sessoes: [encerrada] }), { estado: 'parada' });
   assert.deepEqual(estado({ sessoes: [viva({ encerradaEm: 3, status: 'working' })] }), { estado: 'parada' });
 });
+
+/** Banco em memória com a demanda d1, uma sessão do motor parada e o status de cada sessão vindo de `status`. */
+function comLigadas(status) {
+  const banco = createBanco({ arquivo: ':memory:' });
+  banco.criarDemanda({ id: 'd1', titulo: 'Relatório', pasta: '/u/dev/loja', projeto: 'loja', criadaEm: 1 });
+  banco.criarSessao({ id: 'm1', demandaId: 'd1', modo: 'livre', maquina: 'mac', modelo: 'opus', cwd: '/u/dev/loja', abertaEm: 2 });
+  banco.ligar({ sessaoId: 'fora-1', demandaId: 'd1', maquina: 'mac', titulo: 'do app', ligadaEm: 3 });
+  return { banco, estadoDe: criarEstadoDe({ banco, statusAtual: (id) => status[id] }) };
+}
+
+test('estadoDe: a ligada esperando você é sua vez; trabalhando é em andamento, sem modo', () => {
+  assert.deepEqual(comLigadas({ m1: 'idle', 'fora-1': 'waiting' }).estadoDe('d1'), { estado: 'sua-vez' });
+  assert.deepEqual(comLigadas({ m1: 'idle', 'fora-1': 'working' }).estadoDe('d1'), { estado: 'em-andamento', modo: undefined });
+  assert.deepEqual(comLigadas({ m1: 'working', 'fora-1': 'idle' }).estadoDe('d1'), { estado: 'em-andamento', modo: 'livre' });
+});
+
+test('estadoDe: a ligada que o store esqueceu, encerrada ou com erro não conta; demanda que não existe dá null', () => {
+  assert.deepEqual(comLigadas({ m1: 'idle' }).estadoDe('d1'), { estado: 'parada' });
+  assert.deepEqual(comLigadas({ m1: 'idle', 'fora-1': 'ended' }).estadoDe('d1'), { estado: 'parada' });
+  assert.deepEqual(comLigadas({ m1: 'idle', 'fora-1': 'error' }).estadoDe('d1'), { estado: 'parada' });
+  assert.equal(comLigadas({}).estadoDe('nao-existe'), null);
+});
+
+test('estadoDe: a sessão do motor com pedido aberto vem como esperando (o statusAtual), não como trabalhando', () => {
+  const { banco, estadoDe } = comLigadas({ m1: 'waiting', 'fora-1': 'working' });
+  assert.deepEqual(estadoDe('d1'), { estado: 'sua-vez' });
+  banco.concluirDemanda('d1', 9);
+  assert.deepEqual(estadoDe('d1'), { estado: 'concluida' });
+});
diff --git a/test/motor.test.js b/test/motor.test.js
index 61a131e..2639e6a 100644
--- a/test/motor.test.js
+++ b/test/motor.test.js
@@ -832,7 +832,6 @@ test('entregar pelo servidor do painel grava a entrega e vira uma linha na conve
   await ferramentas.registradas.propor_modo({ modo: 'livre', motivo: 'precisa editar' });
   assert.equal(banco.sessao(id).propostaModo, 'livre');
   assert.equal((await motor.conversa(id)).at(-1).texto, 'Propôs passar para Livre');
-  assert.equal(motor.estadoDaSessao(id).estado, 'sua-vez');
 });
 
 test('cada turno grava o modo da sessão', async () => {
@@ -1003,7 +1002,6 @@ test('concluir encerra as sessões vivas e responde a entrega, uma vez; continua
   assert.equal(banco.ultimaEntrega('d1').respondidaEm, 1000);
   assert.equal(banco.sessao(id).encerradaEm, 1000);
   assert.equal(motor.concluir('d1'), false);
-  assert.equal(motor.estadoDaSessao(id).estado, 'concluida');
 });
 
 test('concluir encerra as outras sessões mesmo se encerrar uma delas falhar', async () => {
PATCH
````

```bash
node --test test/demandas.test.js test/motor.test.js
```

Esperado: FALHA (`# fail 1`), porque `criarEstadoDe` ainda não existe (`SyntaxError: … does not provide an export named`), a começar por "test/demandas.test.js".

- [ ] **Step 2: Implementação**

No servidor, `statusAtual(id)` é `waiting` se há pedido aberto e senão o status do store; `estadoDe` começa como `() => null` (o banco só existe depois de `ligarMotor`) e é trocado logo depois.

````bash
git apply <<'PATCH'
diff --git a/src/demandas.js b/src/demandas.js
index 38f02d9..350711a 100644
--- a/src/demandas.js
+++ b/src/demandas.js
@@ -2,6 +2,7 @@
 // Demanda: o trabalho que você pede ao painel, com título e projeto; vive além das sessões que trabalham nela.
 // Aqui ficam a validação do pedido de Nova demanda e o registro novo. Puro (o banco guarda; src/banco.js).
 // O estado calculado (spec 3.8) vem do banco e do store, nunca marcado à mão: sobrevive ao painel reiniciar.
+// criarEstadoDe recebe o banco e o status de cada sessão por injeção; não faz I/O próprio.
 import { randomUUID } from 'node:crypto';
 import { MODOS } from './modos.js';
 import { projectOf } from './state.js';
@@ -59,6 +60,28 @@ export function estadoDaDemanda({ demanda, sessoes, entregas }) {
   return { estado: entregas.length ? 'entregue' : 'parada' };
 }
 
+/** Status de sessão ligada que não conta para o estado: ela já acabou. */
+const ACABOU = new Set(['ended', 'error']);
+
+/**
+ * O estado de uma demanda pelo id (spec 3.7 do PR 4): junta as sessões do motor (do banco) e as de fora ligadas,
+ * cada uma com `statusAtual(id)` (o pedido aberto conta como esperando). Ligada que o store esqueceu, encerrada ou com
+ * erro entra como encerrada e não conta. Devolve null para demanda que não existe.
+ * @param {{ banco: object, statusAtual: (sessaoId: string) => string | undefined }} deps
+ */
+export function criarEstadoDe({ banco, statusAtual }) {
+  return (demandaId) => {
+    const demanda = demandaId ? banco.demanda(demandaId) : null;
+    if (!demanda) return null;
+    const doMotor = banco.sessoesDaDemanda(demandaId).map((sessao) => ({ ...sessao, status: statusAtual(sessao.id) }));
+    const ligadas = banco.ligacoesDaDemanda(demandaId).map(({ sessaoId }) => {
+      const status = statusAtual(sessaoId);
+      return { id: sessaoId, status, encerradaEm: !status || ACABOU.has(status) ? 1 : null };
+    });
+    return estadoDaDemanda({ demanda, sessoes: [...doMotor, ...ligadas], entregas: [banco.ultimaEntrega(demandaId)].filter(Boolean) });
+  };
+}
+
 /** O registro da demanda nova (o modo é da sessão; a demanda só tem título e projeto). */
 export function novaDemanda({ titulo, pasta }, { agora = Date.now(), id = randomUUID() } = {}) {
   return { id, titulo, pasta, projeto: projectOf(pasta), criadaEm: agora };
diff --git a/src/ligar-motor.js b/src/ligar-motor.js
index 2c16fa8..9589a02 100644
--- a/src/ligar-motor.js
+++ b/src/ligar-motor.js
@@ -6,7 +6,6 @@ export const MOTOR_DESLIGADO = Object.freeze({
   disponivel: () => false,
   conhece: () => false,
   modo: () => undefined,
-  estadoDaSessao: () => null,
   seq: () => 0,
   titulo: () => undefined,
   semear() {},
diff --git a/src/motor.js b/src/motor.js
index 4c613a8..b9fda14 100644
--- a/src/motor.js
+++ b/src/motor.js
@@ -14,7 +14,6 @@ import { homedir } from 'node:os';
 import { dirname } from 'node:path';
 import { ambienteDoMotor, motivoDaChave, motivoForaDoPlano } from './ambiente.js';
 import { MAC_ID } from './config.js';
-import { estadoDaDemanda } from './demandas.js';
 import { acoesDoPainel, servidorDoPainel } from './ferramentas-painel.js';
 import { CAMPOS, retratoDoResult } from './medicao.js';
 import { ehLeitura, itensDoPedido, mensagemDeTroca, nomeDoModo, pedidoComEntrega, primeiroPedido } from './modos.js';
@@ -504,15 +503,6 @@ export function createMotor(deps) {
   }
   const modoInvalido = (texto) => Object.assign(new Error(texto), { code: 'modo-invalido' });
 
-  /** O estado da demanda da sessão (src/demandas.js), com o status de cada sessão no store. */
-  function estadoDaSessao(id) {
-    const sessao = banco.sessao(id);
-    const demanda = sessao && banco.demanda(sessao.demandaId);
-    if (!demanda) return null;
-    const sessoes = banco.sessoesDaDemanda(demanda.id).map((s) => ({ ...s, status: store.get(s.id)?.status }));
-    return estadoDaDemanda({ demanda, sessoes, entregas: [banco.ultimaEntrega(demanda.id)].filter(Boolean) });
-  }
-
   return {
     disponivel: () => Boolean(claudePath),
     /** A sessão é do motor (aberta pelo painel, viva, Desligada ou encerrada)? */
@@ -521,7 +511,6 @@ export function createMotor(deps) {
     enviar,
     /** O modo da sessão do motor; undefined se não for do motor. */
     modo: (id) => banco.sessao(id)?.modo,
-    estadoDaSessao,
     /**
      * Investigação ↔ Análise na mesma sessão: grava o modo, limpa a proposta (a trava muda na hora) e manda a
      * instrução do modo novo (entra na fila se houver turno; retoma se Desligada). Devolve o status do enviar.
diff --git a/src/server.js b/src/server.js
index d50c652..1d9f61e 100644
--- a/src/server.js
+++ b/src/server.js
@@ -38,6 +38,7 @@ import { createCarga, listaDeMaquinas } from './carga.js';
 import { createCargaRoutes, createRunner } from './carga-rotas.js';
 import { createCoresDeProjeto, projetosAtivos } from './cores-projeto.js';
 import { ligarMotor } from './ligar-motor.js';
+import { criarEstadoDe } from './demandas.js';
 
 const PUBLIC_DIR = fileURLToPath(new URL('../public/', import.meta.url));
 const MAX_HOOK_BODY = 8 * 1024 * 1024;
@@ -119,6 +120,13 @@ const coresDosProjetos = createCoresDeProjeto({
   onError: logError,
 });
 const withProjectColor = (session) => ({ ...session, corDoProjeto: coresDosProjetos.corDe(session.project) });
+/**
+ * O status de agora de uma sessão: esperando se há pedido aberto (a mesma correção do withPermission, sem passar pelo
+ * decorate, que chamaria a si mesmo), senão o do store. Vale para as do motor e as de fora ligadas.
+ */
+const statusAtual = (id) => (permissions.forSession(id).length ? STATUS.WAITING : store.get(id)?.status);
+/** O estado de uma demanda pelo id (src/demandas.js#criarEstadoDe); null sem banco. Ligado depois do ligarMotor. */
+let estadoDe = () => null;
 /**
  * Sessão do motor: aceita mensagem sempre (é a entrada dela), leva `conversaSeq` (o detalhe relê a conversa quando
  * muda) e tem o título da Demanda como nome.
@@ -131,7 +139,7 @@ const withMotor = (session) => (session.motor
     conversaSeq: motor.seq(session.id),
     // O modo e o estado da demanda (src/demandas.js) vão ao cartão; do banco e do store, a cada snapshot.
     modo: motor.modo(session.id),
-    estadoDemanda: motor.estadoDaSessao(session.id)?.estado ?? null,
+    estadoDemanda: estadoDe(banco?.sessao(session.id)?.demandaId)?.estado ?? null,
   }
   : session);
 /** Sessão vigiada leva `watched: true` (só quando verdadeiro), também as de outras máquinas. */
@@ -220,6 +228,7 @@ const { banco, motor } = await ligarMotor({
   onErro: logError,
 });
 if (banco) {
+  estadoDe = criarEstadoDe({ banco, statusAtual });
   // Um erro do verPasta cai no try/catch do report do store, que o leva ao log.
   guardarPasta = (antes, depois, quando = Date.now()) => {
     const vista = pastaVistaDe(antes, depois, quando);
@@ -445,7 +454,7 @@ async function detalheDoMotor(id) {
   return {
     conversa: await motor.conversa(id),
     demanda,
-    estado: motor.estadoDaSessao(id),
+    estado: estadoDe(demanda.id),
     entrega: banco.ultimaEntrega(demanda.id),
     entregas: banco.contarEntregas(demanda.id),
     sessoesDaDemanda: banco.sessoesDaDemanda(demanda.id).length,
PATCH
````

```bash
node --test test/demandas.test.js test/motor.test.js
```

Esperado: PASSA (`# pass 73`, `# fail 0`).

- [ ] **Step 3: Tudo**

```bash
npm test
```

Esperado: PASSA (`# pass 1012`, `# fail 0`).

- [ ] **Step 4: Commit**

```bash
git add src/demandas.js src/ligar-motor.js src/motor.js src/server.js test/demandas.test.js test/motor.test.js
git commit -m "feat(demandas): estado da demanda com as sessões ligadas e o status corrigido pelo pedido aberto"
```

---

### Task 6: As regras dos projetos (`src/projetos.js`, puro)

**Files:**
- Create: `src/projetos.js`, `test/projetos.test.js`

- [ ] **Step 1: Testes**

Validação do nome na URL (`decodeURIComponent` em `try`, até 200 caracteres, sem barra nem controle), da mudança (cliente texto até 60 ou `null`, `escondido` booleano, algo para mudar) e do pedido de ligar; a sincronização (projeto novo entra com o cliente; o que já existia só ganha cliente vazio e não mexido; erro do log-job é lançado); a lista (grupos por cliente com "sem cliente" no fim, sua vez primeiro, rodando = `working` ou `waiting`, escondidos fora salvo `mostrarEscondidos`); a página (sessões abertas do projeto, demandas abertas na ordem sua vez, em andamento, entregue, parada, as 20 concluídas mais novas, as ligadas encerradas pelo título e sem contar, a pasta mais nova de cada máquina ligada).

````bash
git apply <<'PATCH'
diff --git a/test/projetos.test.js b/test/projetos.test.js
new file mode 100644
index 0000000..90df88e
--- /dev/null
+++ b/test/projetos.test.js
@@ -0,0 +1,134 @@
+// test/projetos.test.js
+import { test } from 'node:test';
+import assert from 'node:assert/strict';
+import { createBanco } from '../src/banco.js';
+import {
+  MAX_CLIENTE, listaDeProjetos, mudancaDoProjeto, nomeDaRota, paginaDoProjeto, pedidoDeLigar, sincronizarProjetos,
+} from '../src/projetos.js';
+
+test('nomeDaRota: decodifica o trecho da URL; malformado, vazio ou acima de 200 caracteres dá null', () => {
+  assert.equal(nomeDaRota('oabrj-convenios'), 'oabrj-convenios');
+  assert.equal(nomeDaRota('meu%20projeto'), 'meu projeto');
+  assert.equal(nomeDaRota('%E0%A4%A'), null);
+  assert.equal(nomeDaRota(''), null);
+  assert.equal(nomeDaRota('a'.repeat(201)), null);
+  assert.equal(nomeDaRota('a'.repeat(200)), 'a'.repeat(200));
+});
+
+test('mudancaDoProjeto: cliente até 60 caracteres ou null, escondido booleano; o resto é recusado', () => {
+  assert.deepEqual(mudancaDoProjeto({ cliente: '  OAB-RJ ' }), { cliente: 'OAB-RJ' });
+  assert.deepEqual(mudancaDoProjeto({ cliente: null, escondido: true }), { cliente: null, escondido: true });
+  assert.deepEqual(mudancaDoProjeto({ cliente: '   ' }), { cliente: null });
+  assert.deepEqual(mudancaDoProjeto({ escondido: false }), { escondido: false });
+  assert.throws(() => mudancaDoProjeto({ cliente: 'x'.repeat(MAX_CLIENTE + 1) }), /60 caracteres/);
+  assert.throws(() => mudancaDoProjeto({ cliente: 3 }), /cliente/);
+  assert.throws(() => mudancaDoProjeto({ escondido: 'sim' }), /escondido/);
+  assert.throws(() => mudancaDoProjeto({}), /nada para mudar/);
+});
+
+test('pedidoDeLigar: uma demanda existente ou uma nova com título (vazio usa o nome da sessão)', () => {
+  assert.deepEqual(pedidoDeLigar({ demandaId: 'd1' }, 'nome da sessão'), { demandaId: 'd1' });
+  assert.deepEqual(pedidoDeLigar({ nova: { titulo: '  Relatório  por seccional ' } }, 'x'), { nova: { titulo: 'Relatório por seccional' } });
+  assert.deepEqual(pedidoDeLigar({ nova: {} }, 'ajusta o relatório'), { nova: { titulo: 'ajusta o relatório' } });
+  assert.throws(() => pedidoDeLigar({ nova: { titulo: 'x'.repeat(121) } }, 'x'), /120 caracteres/);
+  assert.throws(() => pedidoDeLigar({ demandaId: 5 }, 'x'), /escolha uma demanda/);
+  assert.throws(() => pedidoDeLigar({}, 'x'), /escolha uma demanda/);
+});
+
+test('sincronizarProjetos: acrescenta os que faltam e completa o cliente vazio; o que você mudou fica', async () => {
+  const banco = createBanco({ arquivo: ':memory:' });
+  banco.acrescentarProjeto('Loja', null, 1);
+  banco.acrescentarProjeto('site', null, 1);
+  banco.mudarProjeto('site', { cliente: 'Meu' }, 2);
+  const logJob = { projetos: async () => [{ nome: 'loja', cliente: 'Gflex' }, { nome: 'site', cliente: 'Outro' }, { nome: 'novo', cliente: null }] };
+  assert.deepEqual(await sincronizarProjetos({ logJob, banco, agora: () => 10 }), { novos: 1, completados: 1 });
+  assert.deepEqual(banco.projetos().map((p) => [p.nome, p.cliente]), [['Loja', 'Gflex'], ['novo', null], ['site', 'Meu']]);
+  await assert.rejects(sincronizarProjetos({ logJob: { projetos: async () => { throw new Error('fora do ar'); } }, banco }), /fora do ar/);
+});
+
+const PROJETOS = [
+  { nome: 'oabrj-convenios', cliente: 'OAB-RJ', escondido: false },
+  { nome: 'oabrj-anuidades', cliente: 'OAB-RJ', escondido: false },
+  { nome: 'backend', cliente: null, escondido: true },
+  { nome: 'garmin', cliente: null, escondido: false },
+  { nome: 'painel', cliente: 'gflex', escondido: false },
+];
+
+test('lista: grupos por cliente (sem cliente por último), sua vez primeiro, depois a última atividade e o nome', () => {
+  const { grupos, escondidos } = listaDeProjetos({
+    projetos: PROJETOS,
+    abertas: [{ id: 'd1', projeto: 'OABRJ-Anuidades' }, { id: 'd2', projeto: 'oabrj-anuidades' }, { id: 'd3', projeto: 'painel' }],
+    estadoDe: (id) => ({ estado: id === 'd2' ? 'sua-vez' : 'parada' }),
+    sessoes: [
+      { project: 'painel', status: 'working', lastEventAt: 900 },
+      { project: 'painel', status: 'waiting', lastEventAt: 800 },
+      { project: 'painel', status: 'idle', lastEventAt: 950 },
+      { project: 'oabrj-convenios', status: 'ended', lastEventAt: 300 },
+    ],
+    atividade: { 'oabrj-anuidades': 100, painel: 500 },
+  });
+  assert.equal(escondidos, 1);
+  assert.deepEqual(grupos.map((g) => [g.cliente, g.projetos.map((p) => p.nome)]), [
+    ['gflex', ['painel']],
+    ['OAB-RJ', ['oabrj-anuidades', 'oabrj-convenios']],
+    [null, ['garmin']],
+  ]);
+  assert.deepEqual(grupos[0].projetos[0], { nome: 'painel', cliente: 'gflex', escondido: false, demandasAbertas: 1, suaVez: false, rodando: 2, ultimaAtividade: 950 });
+  assert.deepEqual(grupos[1].projetos.map((p) => [p.suaVez, p.demandasAbertas, p.ultimaAtividade]), [[true, 2, 100], [false, 0, 300]]);
+  assert.equal(grupos[2].projetos[0].ultimaAtividade, null);
+});
+
+test('lista: com "Mostrar escondidos" o escondido aparece, marcado', () => {
+  const { grupos } = listaDeProjetos({ projetos: PROJETOS, abertas: [], estadoDe: () => null, sessoes: [], atividade: {}, mostrarEscondidos: true });
+  assert.deepEqual(grupos.at(-1).projetos.map((p) => [p.nome, p.escondido]), [['backend', true], ['garmin', false]]);
+});
+
+test('página: sessões abertas do projeto, demandas abertas na ordem do estado com as sessões, concluídas e pastas', () => {
+  const demandas = [
+    { id: 'd4', titulo: 'Antiga', projeto: 'Loja', criadaEm: 10, concluidaEm: 40 },
+    { id: 'd3', titulo: 'Parada', projeto: 'loja', criadaEm: 30, concluidaEm: null },
+    { id: 'd2', titulo: 'Esperando', projeto: 'loja', criadaEm: 20, concluidaEm: null },
+  ];
+  const pagina = paginaDoProjeto({
+    projeto: { nome: 'loja', cliente: 'Gflex', escondido: false, criadoEm: 1, mudadoEm: null },
+    demandas,
+    estadoDe: (id) => ({ estado: id === 'd2' ? 'sua-vez' : 'parada' }),
+    sessoesDoMotor: (id) => (id === 'd2' ? [{ id: 'm1', modo: 'investigacao', encerradaEm: null }] : []),
+    ligacoes: (id) => (id === 'd2' ? [{ sessaoId: 'fora-1', titulo: 'do app' }, { sessaoId: 'fora-2', titulo: 'esquecida' }] : []),
+    entrega: (id) => (id === 'd2' ? { respondidaEm: null } : null),
+    contarEntregas: (id) => (id === 'd2' ? 1 : 0),
+    sessoes: [
+      { id: 'm1', name: 'Esperando', project: 'Loja', status: 'working', machine: '', origin: '', motor: true, modo: 'investigacao' },
+      { id: 'fora-1', name: 'do app', project: 'loja', status: 'waiting', machine: 'vps-dev', origin: 'app', demanda: { id: 'd2', titulo: 'Esperando' } },
+      { id: 'fora-3', name: 'solta', project: 'loja', status: 'idle', machine: '', origin: 'cli' },
+      { id: 'fim', name: 'acabou', project: 'loja', status: 'ended', machine: '' },
+      { id: 'outro', name: 'outro', project: 'site', status: 'idle', machine: '' },
+    ],
+    pastas: [
+      { maquina: 'mac', caminho: '/u/dev/Loja', nome: 'Loja', vistaEm: 30 },
+      { maquina: 'mac', caminho: '/u/velho/loja', nome: 'loja', vistaEm: 10 },
+      { maquina: 'vps-dev', caminho: '/home/dev/projects/loja', nome: 'loja', vistaEm: 20 },
+      { maquina: 'vps-antiga', caminho: '/srv/loja', nome: 'loja', vistaEm: 5 },
+      { maquina: 'mac', caminho: '/u/dev/site', nome: 'site', vistaEm: 50 },
+    ],
+    maquinas: ['mac', 'vps-dev'],
+  });
+  assert.deepEqual(pagina.projeto, { nome: 'loja', cliente: 'Gflex', escondido: false });
+  assert.deepEqual(pagina.sessoes.map((s) => [s.id, s.deFora, s.demanda?.id ?? null]), [['m1', false, null], ['fora-1', true, 'd2'], ['fora-3', true, null]]);
+  assert.deepEqual(pagina.sessoes[1], {
+    id: 'fora-1', nome: 'do app', status: 'waiting', maquina: 'vps-dev', origem: 'app', deFora: true, modo: null, desligada: false,
+    demanda: { id: 'd2', titulo: 'Esperando' },
+  });
+  assert.deepEqual(pagina.demandas.abertas.map((d) => d.id), ['d2', 'd3']);
+  assert.deepEqual(pagina.demandas.abertas[0], {
+    id: 'd2', titulo: 'Esperando', criadaEm: 20, estado: { estado: 'sua-vez' }, entregaNova: true, entregas: 1,
+    sessoes: [
+      { id: 'm1', deFora: false, modo: 'investigacao', titulo: null, viva: true },
+      { id: 'fora-1', deFora: true, modo: null, titulo: 'do app', viva: true },
+      { id: 'fora-2', deFora: true, modo: null, titulo: 'esquecida', viva: false },
+    ],
+  });
+  assert.deepEqual(pagina.demandas.concluidas, [{ id: 'd4', titulo: 'Antiga', concluidaEm: 40 }]);
+  assert.equal(pagina.demandas.totalConcluidas, 1);
+  assert.deepEqual(pagina.pastas, [{ maquina: 'mac', caminho: '/u/dev/Loja' }, { maquina: 'vps-dev', caminho: '/home/dev/projects/loja' }]);
+});
PATCH
````

```bash
node --test test/projetos.test.js
```

Esperado: FALHA (`# fail 1`), porque o módulo ainda não existe (`ERR_MODULE_NOT_FOUND`), a começar por "test/projetos.test.js".

- [ ] **Step 2: O módulo**

````bash
git apply <<'PATCH'
diff --git a/src/projetos.js b/src/projetos.js
new file mode 100644
index 0000000..fd2c1ba
--- /dev/null
+++ b/src/projetos.js
@@ -0,0 +1,157 @@
+// src/projetos.js
+// Projetos (spec do PR 4): a sincronização com o log-job, a lista agrupada por cliente, a página de um projeto e a
+// validação do que chega pelas rotas (src/projetos-rotas.js). Puro: o banco, o log-job e as sessões chegam como
+// argumentos. O nome de projeto nunca diferencia maiúsculas (a pasta Loja e o loja do log-job são um só).
+import { MAX_TITULO } from './demandas.js';
+
+export const MAX_NOME = 200;
+export const MAX_CLIENTE = 60;
+export const MAX_CONCLUIDAS = 20;
+/** Rodando = a sessão está trabalhando ou esperando você (o status já decorado, com o pedido aberto). */
+const RODANDO = new Set(['working', 'waiting']);
+const ACABOU = new Set(['ended', 'error']);
+/** A ordem das demandas abertas na página. */
+const ORDEM_DO_ESTADO = Object.freeze(['sua-vez', 'em-andamento', 'entregue', 'parada']);
+
+const chave = (nome) => String(nome ?? '').toLowerCase();
+const doProjeto = (nome) => (item) => chave(item) === chave(nome);
+const texto = (valor) => (typeof valor === 'string' ? valor.trim().replace(/\s+/g, ' ') : '');
+
+/** O trecho da URL → o nome do projeto; null se malformado, vazio ou comprido demais (a rota responde 400). */
+export function nomeDaRota(trecho) {
+  try {
+    const nome = decodeURIComponent(trecho);
+    return nome && nome.length <= MAX_NOME ? nome : null;
+  } catch {
+    return null;
+  }
+}
+
+/** Corpo de POST /api/projetos/<nome> → { cliente?, escondido? }. Lança Error com a mensagem para a pessoa. */
+export function mudancaDoProjeto(corpo) {
+  const mudanca = {};
+  if (Object.hasOwn(corpo, 'cliente')) {
+    if (corpo.cliente !== null && typeof corpo.cliente !== 'string') throw new Error('o cliente deve ser um texto ou null');
+    const cliente = texto(corpo.cliente);
+    if (cliente.length > MAX_CLIENTE) throw new Error(`o cliente passa de ${MAX_CLIENTE} caracteres`);
+    mudanca.cliente = cliente || null;
+  }
+  if (Object.hasOwn(corpo, 'escondido')) {
+    if (typeof corpo.escondido !== 'boolean') throw new Error('escondido deve ser true ou false');
+    mudanca.escondido = corpo.escondido;
+  }
+  if (!Object.keys(mudanca).length) throw new Error('nada para mudar');
+  return mudanca;
+}
+
+/**
+ * Corpo de POST /api/ligacoes/<sessaoId> → { demandaId } ou { nova: { titulo } }. O título vazio usa o nome da sessão.
+ * Lança Error com a mensagem para a pessoa.
+ */
+export function pedidoDeLigar(corpo, nomeDaSessao) {
+  if (corpo.nova && typeof corpo.nova === 'object') {
+    const titulo = texto(corpo.nova.titulo) || texto(nomeDaSessao);
+    if (titulo.length > MAX_TITULO) throw new Error(`o título passa de ${MAX_TITULO} caracteres`);
+    return { nova: { titulo } };
+  }
+  if (typeof corpo.demandaId !== 'string' || !corpo.demandaId) throw new Error('escolha uma demanda ou "Nova demanda com esta sessão"');
+  return { demandaId: corpo.demandaId };
+}
+
+/**
+ * Traz do log-job o que falta: projeto novo entra com o cliente de lá; projeto que já existia ganha o cliente só se
+ * está vazio e você não o escolheu. Lança o motivo do log-job (quem chama o leva ao log).
+ */
+export async function sincronizarProjetos({ logJob, banco, agora = Date.now }) {
+  const lista = await logJob.projetos();
+  return lista.reduce((conta, { nome, cliente }) => {
+    if (banco.acrescentarProjeto(nome, cliente, agora())) return { ...conta, novos: conta.novos + 1 };
+    return cliente && banco.completarCliente(nome, cliente) ? { ...conta, completados: conta.completados + 1 } : conta;
+  }, { novos: 0, completados: 0 });
+}
+
+const maisNova = (...marcas) => marcas.filter((m) => typeof m === 'number').reduce((a, b) => Math.max(a, b), -Infinity);
+const ouNulo = (n) => (Number.isFinite(n) ? n : null);
+
+/**
+ * GET /api/projetos → os projetos agrupados por cliente (sem cliente por último). Em cada grupo: sua vez primeiro,
+ * depois a última atividade (a mais nova), depois o nome.
+ * @param {object} dados projetos (banco), abertas (as demandas não concluídas), estadoDe(id), sessoes (as do
+ *   snapshot, já decoradas), atividade ({ nome em minúsculas: marca }) e mostrarEscondidos
+ */
+export function listaDeProjetos({ projetos, abertas, estadoDe, sessoes, atividade, mostrarEscondidos = false }) {
+  const linhas = projetos.filter((p) => mostrarEscondidos || !p.escondido).map(({ nome, cliente, escondido }) => {
+    const demandas = abertas.filter((d) => doProjeto(nome)(d.projeto));
+    const dele = sessoes.filter((s) => doProjeto(nome)(s.project));
+    return {
+      nome,
+      cliente,
+      escondido,
+      demandasAbertas: demandas.length,
+      suaVez: demandas.some((d) => estadoDe(d.id)?.estado === 'sua-vez'),
+      rodando: dele.filter((s) => RODANDO.has(s.status)).length,
+      ultimaAtividade: ouNulo(maisNova(atividade[chave(nome)], ...dele.map((s) => s.lastEventAt))),
+    };
+  });
+  const ordem = (a, b) => Number(b.suaVez) - Number(a.suaVez) || (b.ultimaAtividade ?? -1) - (a.ultimaAtividade ?? -1) || a.nome.localeCompare(b.nome);
+  const clientes = [...new Set(linhas.map((p) => p.cliente))]
+    .sort((a, b) => (a === null) - (b === null) || String(a).localeCompare(String(b)));
+  return {
+    grupos: clientes.map((cliente) => ({ cliente, projetos: linhas.filter((p) => p.cliente === cliente).sort(ordem) })),
+    escondidos: projetos.filter((p) => p.escondido).length,
+  };
+}
+
+/** As sessões de uma demanda na página: as do motor (do banco) e as ligadas (pelo título, mesmo esquecidas). */
+function sessoesDaDemanda(demanda, { sessoesDoMotor, ligacoes, sessoes }) {
+  const viva = (id) => sessoes.some((s) => s.id === id && !ACABOU.has(s.status));
+  return [
+    ...sessoesDoMotor(demanda.id).map((s) => ({ id: s.id, deFora: false, modo: s.modo, titulo: null, viva: !s.encerradaEm })),
+    ...ligacoes(demanda.id).map((l) => ({ id: l.sessaoId, deFora: true, modo: null, titulo: l.titulo, viva: viva(l.sessaoId) })),
+  ];
+}
+
+/**
+ * GET /api/projetos/<nome> → a página: o projeto, as sessões abertas dele (do store), as demandas abertas na ordem do
+ * estado (com as sessões, do motor e ligadas), as 20 concluídas mais novas e a pasta mais nova de cada máquina da escolha.
+ * @param {object} dados projeto, demandas (do projeto, mais nova primeiro), estadoDe(id), sessoesDoMotor(id),
+ *   ligacoes(id), entrega(id) (a mais nova), contarEntregas(id), sessoes (as do snapshot, decoradas), pastas
+ *   (pasta_vista, a mais nova primeiro) e maquinas (os ids da escolha)
+ */
+export function paginaDoProjeto(dados) {
+  const { projeto, demandas, estadoDe, entrega, contarEntregas, sessoes, pastas, maquinas } = dados;
+  const abertas = demandas.filter((d) => !d.concluidaEm).map((d) => ({
+    id: d.id,
+    titulo: d.titulo,
+    criadaEm: d.criadaEm,
+    estado: estadoDe(d.id),
+    entregaNova: Boolean(entrega(d.id) && !entrega(d.id).respondidaEm),
+    entregas: contarEntregas(d.id),
+    sessoes: sessoesDaDemanda(d, dados),
+  }));
+  const posicao = (d) => ORDEM_DO_ESTADO.indexOf(d.estado?.estado);
+  const concluidas = demandas.filter((d) => d.concluidaEm).sort((a, b) => b.concluidaEm - a.concluidaEm);
+  const porMaquina = new Map();
+  pastas.filter((p) => doProjeto(projeto.nome)(p.nome) && maquinas.includes(p.maquina))
+    .forEach((p) => { if (!porMaquina.has(p.maquina)) porMaquina.set(p.maquina, { maquina: p.maquina, caminho: p.caminho }); });
+  return {
+    projeto: { nome: projeto.nome, cliente: projeto.cliente, escondido: projeto.escondido },
+    sessoes: sessoes.filter((s) => s.status !== 'ended' && doProjeto(projeto.nome)(s.project)).map((s) => ({
+      id: s.id,
+      nome: s.name,
+      status: s.status,
+      maquina: s.machine || null,
+      origem: s.origin || null,
+      deFora: !s.motor,
+      modo: s.modo ?? null,
+      desligada: s.desligada === true,
+      demanda: s.demanda ?? null,
+    })),
+    demandas: {
+      abertas: abertas.sort((a, b) => posicao(a) - posicao(b) || b.criadaEm - a.criadaEm),
+      concluidas: concluidas.slice(0, MAX_CONCLUIDAS).map(({ id, titulo, concluidaEm }) => ({ id, titulo, concluidaEm })),
+      totalConcluidas: concluidas.length,
+    },
+    pastas: [...porMaquina.values()],
+  };
+}
PATCH
````

```bash
node --test test/projetos.test.js
```

Esperado: PASSA (`# pass 7`, `# fail 0`).

- [ ] **Step 3: Commit**

```bash
git add src/projetos.js test/projetos.test.js
git commit -m "feat(projetos): sincronização com o log-job, lista por cliente, página do projeto e validação das rotas"
```

---

### Task 7: As rotas (`src/projetos-rotas.js`)

**Files:**
- Create: `src/projetos-rotas.js`, `test/projetos-rotas.test.js`

- [ ] **Step 1: Testes**

Servidor de verdade com o banco em memória e store, motor e log-job falsos. A ordem das recusas: 401 sem o token no cabeçalho (na URL não vale), 409 com o banco desligado, 400 com o nome malformado, 403 com Abrir sessões desligado (só nos `POST`), 404 sem o projeto. Registros sempre 200, com `{ registros }` ou `{ erro }`, e a chave nunca na resposta. Ligar: a uma demanda do projeto (grava o nome da sessão e a máquina, avisa o store), "Nova demanda" (cria a demanda na pasta do projeto da sessão, sem sessão do motor) e as recusas com o motivo.

````bash
git apply <<'PATCH'
diff --git a/test/projetos-rotas.test.js b/test/projetos-rotas.test.js
new file mode 100644
index 0000000..54fe816
--- /dev/null
+++ b/test/projetos-rotas.test.js
@@ -0,0 +1,250 @@
+// test/projetos-rotas.test.js
+import { test } from 'node:test';
+import assert from 'node:assert/strict';
+import { createServer } from 'node:http';
+import { createBanco } from '../src/banco.js';
+import { criarEstadoDe } from '../src/demandas.js';
+import { sendJson } from '../src/http.js';
+import { createProjetosRoutes } from '../src/projetos-rotas.js';
+import { projectOf } from '../src/state.js';
+
+const TOKEN = 'token-de-teste';
+const CHAVE = 'chave-do-log-job';
+
+/** Servidor de verdade com as rotas, banco em memória e store, motor e log-job falsos. */
+async function montar({ launch = true, semBanco = false, logJob: falhaDoLogJob = null } = {}) {
+  const banco = createBanco({ arquivo: ':memory:' });
+  banco.acrescentarProjeto('Loja', 'Gflex', 1);
+  banco.acrescentarProjeto('site', null, 1);
+  banco.criarDemanda({ id: 'd1', titulo: 'Relatório', pasta: '/u/dev/Loja', projeto: 'Loja', criadaEm: 10 });
+  banco.criarDemanda({ id: 'd2', titulo: 'Do site', pasta: '/u/dev/site', projeto: 'site', criadaEm: 20 });
+  banco.criarDemanda({ id: 'd3', titulo: 'Velha', pasta: '/u/dev/loja', projeto: 'loja', criadaEm: 5 });
+  banco.concluirDemanda('d3', 30);
+  banco.criarSessao({ id: 'm1', demandaId: 'd1', modo: 'livre', maquina: 'mac', modelo: 'opus', cwd: '/u/dev/Loja', abertaEm: 11 });
+  const sessoes = {
+    m1: { id: 'm1', cwd: '/u/dev/Loja', status: 'idle', motor: true },
+    app: { id: 'app', cwd: '/u/dev/loja/.claude/worktrees/x', status: 'waiting', title: 'ajusta o relatório' },
+    vps: { id: 'vps', cwd: '/home/dev/projects/loja', status: 'working', machine: 'vps-dev', firstPrompt: 'confere a trava' },
+    outra: { id: 'outra', cwd: '/u/dev/site', status: 'idle', title: 'do site' },
+    fim: { id: 'fim', cwd: '/u/dev/loja', status: 'ended', title: 'acabou' },
+  };
+  const avisos = [];
+  const store = { get: (id) => sessoes[id], notify: () => avisos.push('notify') };
+  const statusAtual = (id) => sessoes[id]?.status;
+  const estadoDe = criarEstadoDe({ banco, statusAtual });
+  const chamadas = [];
+  const logJob = {
+    ligado: falhaDoLogJob !== 'desligado',
+    registros: async (nome, limite) => {
+      chamadas.push([nome, limite]);
+      if (falhaDoLogJob) throw new Error(falhaDoLogJob);
+      return [{ description: 'Fez X', status: 'done', machine: 'mac', branch: 'main', loggedAt: '2026-12-07T10:00:00Z' }];
+    },
+  };
+  const linhas = [];
+  const routes = createProjetosRoutes({
+    banco: semBanco ? null : banco,
+    logJob,
+    store,
+    motor: { conhece: (id) => id === 'm1' },
+    sessoes: () => Object.values(sessoes).map((s) => ({ ...s, project: projectOf(s.cwd), name: s.title ?? s.id, lastEventAt: 50 })),
+    estadoDe,
+    maquinas: () => ['mac', 'vps-dev'],
+    isOn: (chave) => chave === 'launch' && launch,
+    hasToken: (req) => req.headers.authorization === `Bearer ${TOKEN}`,
+    log: (linha) => linhas.push(linha),
+    agora: () => 100,
+  });
+  const server = createServer((req, res) => {
+    routes.handle(req, res, new URL(req.url, 'http://x')).then((tratou) => { if (!tratou) sendJson(res, 404, { success: false, error: 'rota não existe' }); });
+  });
+  await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve); });
+  const base = `http://127.0.0.1:${server.address().port}`;
+  const pedir = async (caminho, { method = 'GET', body, token = TOKEN, query } = {}) => {
+    const resposta = await fetch(base + caminho + (query ?? ''), {
+      method,
+      headers: { ...(token && { Authorization: `Bearer ${token}` }), 'Content-Type': 'application/json' },
+      ...(body !== undefined && { body: JSON.stringify(body) }),
+    });
+    return { status: resposta.status, body: await resposta.json().catch(() => null) };
+  };
+  const close = () => new Promise((resolve) => { server.closeAllConnections(); server.close(resolve); });
+  return { pedir, close, banco, avisos, chamadas, linhas };
+}
+
+const ROTAS = [
+  ['GET', '/api/projetos'], ['GET', '/api/projetos/loja'], ['GET', '/api/projetos/loja/registros'], ['POST', '/api/projetos/loja'],
+  ['POST', '/api/ligacoes/app'], ['POST', '/api/ligacoes/app/desligar'],
+];
+
+test('todas as rotas novas: token só no cabeçalho (na URL é recusado); banco desligado dá 409', async () => {
+  const app = await montar();
+  try {
+    for (const [method, caminho] of ROTAS) {
+      assert.equal((await app.pedir(caminho, { method, token: null, query: `?t=${TOKEN}`, body: method === 'POST' ? {} : undefined })).status, 401, caminho);
+    }
+  } finally {
+    await app.close();
+  }
+  const semBanco = await montar({ semBanco: true });
+  try {
+    for (const [method, caminho] of ROTAS) {
+      const { status, body } = await semBanco.pedir(caminho, { method, body: method === 'POST' ? {} : undefined });
+      assert.equal(status, 409, caminho);
+      assert.equal(body.error, 'o motor está desligado');
+    }
+  } finally {
+    await semBanco.close();
+  }
+});
+
+test('nome malformado na URL dá 400; nome que não existe dá 404; o nome não diferencia maiúsculas', async () => {
+  const app = await montar();
+  try {
+    assert.equal((await app.pedir('/api/projetos/%E0%A4%A')).status, 400);
+    assert.equal((await app.pedir(`/api/projetos/${'a'.repeat(201)}`)).status, 400);
+    assert.equal((await app.pedir('/api/projetos/%E0%A4%A/registros')).status, 400);
+    assert.equal((await app.pedir('/api/projetos/%E0%A4%A', { method: 'POST', body: { escondido: true } })).status, 400);
+    assert.equal((await app.pedir('/api/projetos/nao-existe')).status, 404);
+    assert.equal((await app.pedir('/api/projetos/nao-existe/registros')).status, 404);
+    assert.equal((await app.pedir('/api/projetos/LOJA')).body.data.projeto.nome, 'Loja');
+  } finally {
+    await app.close();
+  }
+});
+
+test('GET /api/projetos: grupos por cliente; ?escondidos=1 traz os escondidos', async () => {
+  const app = await montar();
+  try {
+    const { body } = await app.pedir('/api/projetos');
+    assert.deepEqual(body.data.grupos.map((g) => [g.cliente, g.projetos.map((p) => [p.nome, p.demandasAbertas, p.rodando])]), [
+      ['Gflex', [['Loja', 1, 2]]],
+      [null, [['site', 1, 0]]],
+    ]);
+    app.banco.mudarProjeto('site', { escondido: true });
+    assert.deepEqual((await app.pedir('/api/projetos')).body.data.grupos.map((g) => g.cliente), ['Gflex']);
+    const todos = await app.pedir('/api/projetos', { query: '?escondidos=1' });
+    assert.equal(todos.body.data.escondidos, 1);
+    assert.deepEqual(todos.body.data.grupos.at(-1).projetos.map((p) => [p.nome, p.escondido]), [['site', true]]);
+  } finally {
+    await app.close();
+  }
+});
+
+test('GET /api/projetos/<nome>: sessões abertas (do motor e de fora), demandas abertas e concluídas', async () => {
+  const app = await montar();
+  try {
+    const { status, body } = await app.pedir('/api/projetos/loja');
+    assert.equal(status, 200);
+    assert.deepEqual(body.data.sessoes.map((s) => [s.id, s.deFora]), [['m1', false], ['app', true], ['vps', true]]);
+    assert.deepEqual(body.data.demandas.abertas.map((d) => [d.id, d.estado.estado]), [['d1', 'parada']]);
+    assert.deepEqual(body.data.demandas.concluidas.map((d) => d.id), ['d3']);
+  } finally {
+    await app.close();
+  }
+});
+
+test('registros: os 20 mais novos pelo nome do projeto; falha vira { erro } com o motivo, sem a chave', async () => {
+  const app = await montar();
+  try {
+    const { status, body } = await app.pedir('/api/projetos/LOJA/registros');
+    assert.equal(status, 200);
+    assert.equal(body.data.registros[0].description, 'Fez X');
+    assert.deepEqual(app.chamadas, [['Loja', 20]]);
+  } finally {
+    await app.close();
+  }
+  for (const motivo of ['fora do ar', 'chave recusada', 'desligado']) {
+    const falha = await montar({ logJob: motivo });
+    try {
+      const { status, body } = await falha.pedir('/api/projetos/loja/registros');
+      assert.equal(status, 200);
+      assert.deepEqual(body.data, { erro: motivo });
+      assert.ok(!JSON.stringify(body).includes(CHAVE));
+    } finally {
+      await falha.close();
+    }
+  }
+});
+
+test('POST /api/projetos/<nome>: só com Abrir sessões; muda o cliente e esconde; corpo inválido dá 400', async () => {
+  const desligado = await montar({ launch: false });
+  try {
+    assert.equal((await desligado.pedir('/api/projetos/site', { method: 'POST', body: { cliente: 'X' } })).status, 403);
+  } finally {
+    await desligado.close();
+  }
+  const app = await montar();
+  try {
+    const { status, body } = await app.pedir('/api/projetos/SITE', { method: 'POST', body: { cliente: 'OAB-RJ' } });
+    assert.equal(status, 200);
+    assert.deepEqual(body.data.projeto, { nome: 'site', cliente: 'OAB-RJ', escondido: false, criadoEm: 1, mudadoEm: 100 });
+    assert.equal((await app.pedir('/api/projetos/site', { method: 'POST', body: { escondido: true } })).body.data.projeto.escondido, true);
+    assert.equal((await app.pedir('/api/projetos/site', { method: 'POST', body: { cliente: 'x'.repeat(61) } })).status, 400);
+    assert.equal((await app.pedir('/api/projetos/site', { method: 'POST', body: {} })).status, 400);
+    assert.equal((await app.pedir('/api/projetos/nao-existe', { method: 'POST', body: { escondido: true } })).status, 404);
+  } finally {
+    await app.close();
+  }
+});
+
+test('ligar a uma demanda existente do mesmo projeto: grava a ligação com o nome da sessão e avisa o store; desligar desfaz', async () => {
+  const app = await montar();
+  try {
+    const { status, body } = await app.pedir('/api/ligacoes/vps', { method: 'POST', body: { demandaId: 'd1' } });
+    assert.equal(status, 200);
+    assert.equal(body.data.demandaId, 'd1');
+    assert.deepEqual(app.banco.ligacaoDe('vps'), { sessaoId: 'vps', demandaId: 'd1', maquina: 'vps-dev', titulo: 'confere a trava', ligadaEm: 100 });
+    assert.deepEqual(app.avisos, ['notify']);
+    const deNovo = await app.pedir('/api/ligacoes/vps', { method: 'POST', body: { demandaId: 'd1' } });
+    assert.equal(deNovo.status, 409);
+    assert.match(deNovo.body.error, /desligue/);
+    assert.deepEqual((await app.pedir('/api/ligacoes/vps/desligar', { method: 'POST' })).body.data, { changed: true });
+    assert.equal(app.banco.ligacaoDe('vps'), null);
+    assert.deepEqual((await app.pedir('/api/ligacoes/vps/desligar', { method: 'POST' })).body.data, { changed: false });
+  } finally {
+    await app.close();
+  }
+});
+
+test('ligar com "Nova demanda": cria a demanda do projeto e da pasta da sessão, sem sessão do motor, e liga', async () => {
+  const app = await montar();
+  try {
+    const { status, body } = await app.pedir('/api/ligacoes/app', { method: 'POST', body: { nova: { titulo: '' } } });
+    assert.equal(status, 200);
+    const demanda = app.banco.demanda(body.data.demandaId);
+    assert.deepEqual([demanda.titulo, demanda.projeto, demanda.pasta], ['ajusta o relatório', 'loja', '/u/dev/loja']);
+    assert.equal(app.banco.ligacaoDe('app').demandaId, demanda.id);
+    assert.deepEqual(app.banco.sessoesDaDemanda(demanda.id), []);
+  } finally {
+    await app.close();
+  }
+});
+
+test('ligar é recusado com o motivo: Ajuste desligado, sessão do motor, demanda concluída, de outro projeto, inexistente', async () => {
+  const desligado = await montar({ launch: false });
+  try {
+    assert.equal((await desligado.pedir('/api/ligacoes/app', { method: 'POST', body: { demandaId: 'd1' } })).status, 403);
+    assert.equal((await desligado.pedir('/api/ligacoes/app/desligar', { method: 'POST' })).status, 403);
+  } finally {
+    await desligado.close();
+  }
+  const app = await montar();
+  try {
+    const recusa = async (sessao, body) => {
+      const { status, body: resposta } = await app.pedir(`/api/ligacoes/${sessao}`, { method: 'POST', body });
+      return [status, resposta.error];
+    };
+    assert.deepEqual(await recusa('m1', { demandaId: 'd1' }), [409, 'sessões abertas pelo painel já são da demanda delas']);
+    assert.deepEqual(await recusa('app', { demandaId: 'd3' }), [409, 'a demanda já foi concluída']);
+    assert.deepEqual(await recusa('app', { demandaId: 'd2' }), [409, 'a demanda é de outro projeto']);
+    assert.deepEqual(await recusa('app', { demandaId: 'nao-existe' }), [404, 'demanda não encontrada']);
+    assert.deepEqual(await recusa('nao-existe', { demandaId: 'd1' }), [404, 'sessão não encontrada']);
+    assert.deepEqual(await recusa('fim', { demandaId: 'd1' }), [404, 'sessão não encontrada']);
+    assert.equal((await recusa('app', {}))[0], 400);
+    assert.equal((await app.pedir('/api/ligacoes/app', { method: 'POST', body: [] })).status, 400);
+    assert.equal(app.banco.ligacaoDe('app'), null);
+  } finally {
+    await app.close();
+  }
+});
PATCH
````

```bash
node --test test/projetos-rotas.test.js
```

Esperado: FALHA (`# fail 1`), porque o módulo ainda não existe (`ERR_MODULE_NOT_FOUND`), a começar por "test/projetos-rotas.test.js".

- [ ] **Step 2: As rotas**

````bash
git apply <<'PATCH'
diff --git a/src/projetos-rotas.js b/src/projetos-rotas.js
new file mode 100644
index 0000000..1530b4b
--- /dev/null
+++ b/src/projetos-rotas.js
@@ -0,0 +1,189 @@
+// src/projetos-rotas.js
+// Rotas dos projetos e das sessões de fora ligadas a uma demanda (spec do PR 4):
+//   GET  /api/projetos[?escondidos=1]          a lista agrupada por cliente
+//   GET  /api/projetos/<nome>                  a página do projeto
+//   GET  /api/projetos/<nome>/registros        os últimos 20 registros do log-job, ou { erro: <motivo> }
+//   POST /api/projetos/<nome>                  { cliente } e/ou { escondido }
+//   POST /api/ligacoes/<sessaoId>              { demandaId } ou { nova: { titulo } }
+//   POST /api/ligacoes/<sessaoId>/desligar
+// Todas pedem o token no cabeçalho; as que mudam algo pedem o Ajuste Abrir sessões. Sem banco (motor desligado),
+// todas respondem 409. O nome na URL não diferencia maiúsculas.
+import { MAC_ID } from './config.js';
+import { novaDemanda } from './demandas.js';
+import { readBody, sendJson, SESSION_ID } from './http.js';
+import { listaDeProjetos, mudancaDoProjeto, nomeDaRota, paginaDoProjeto, pedidoDeLigar } from './projetos.js';
+import { projectOf, projectRoot, sessionName } from './state.js';
+
+const MAX_BODY = 16 * 1024;
+const MAX_REGISTROS = 20;
+const ROTA_PROJETO = /^\/api\/projetos(?:\/([^/]+)(\/registros)?)?$/;
+const ROTA_LIGACAO = /^\/api\/ligacoes\/([^/]+)(\/desligar)?$/;
+const OFF = 'desligado nos Ajustes';
+
+/**
+ * @param {object} deps banco (src/banco.js, ou null com o motor desligado), logJob (src/log-job.js), store, motor,
+ *   sessoes() (as do snapshot, decoradas), estadoDe(demandaId), maquinas() (os ids da escolha), isOn(chave),
+ *   hasToken(req, url), log(linha) e agora()
+ */
+export function createProjetosRoutes(deps) {
+  const { banco, logJob, store, motor, sessoes, estadoDe, maquinas, isOn, hasToken, log = () => {}, agora = Date.now } = deps;
+  const erro = (res, status, texto) => sendJson(res, status, { success: false, error: texto });
+
+  async function lerCorpo(req, res) {
+    try {
+      const corpo = JSON.parse((await readBody(req, MAX_BODY)) || '{}');
+      if (corpo && typeof corpo === 'object' && !Array.isArray(corpo)) return corpo;
+    } catch (error) {
+      if (error.status) throw error;
+    }
+    erro(res, 400, 'corpo inválido');
+    return null;
+  }
+
+  function lista(res, url) {
+    return sendJson(res, 200, {
+      success: true,
+      data: listaDeProjetos({
+        projetos: banco.projetos(),
+        abertas: banco.demandasAbertas(),
+        estadoDe,
+        sessoes: sessoes(),
+        atividade: banco.ultimaAtividadePorProjeto(),
+        mostrarEscondidos: url.searchParams.get('escondidos') === '1',
+      }),
+    });
+  }
+
+  function pagina(res, projeto) {
+    return sendJson(res, 200, {
+      success: true,
+      data: paginaDoProjeto({
+        projeto,
+        demandas: banco.demandasDoProjeto(projeto.nome),
+        estadoDe,
+        sessoesDoMotor: banco.sessoesDaDemanda,
+        ligacoes: banco.ligacoesDaDemanda,
+        entrega: banco.ultimaEntrega,
+        contarEntregas: banco.contarEntregas,
+        sessoes: sessoes(),
+        pastas: banco.pastasVistas(),
+        maquinas: maquinas(),
+      }),
+    });
+  }
+
+  /** Separado da página: ela não espera o Railway. O motivo vai à página; a chave nunca sai daqui. */
+  async function registros(res, projeto) {
+    try {
+      return sendJson(res, 200, { success: true, data: { registros: await logJob.registros(projeto.nome, MAX_REGISTROS) } });
+    } catch (error) {
+      return sendJson(res, 200, { success: true, data: { erro: error.message } });
+    }
+  }
+
+  async function mudar(req, res, projeto) {
+    const corpo = await lerCorpo(req, res);
+    if (!corpo) return undefined;
+    let mudanca;
+    try {
+      mudanca = mudancaDoProjeto(corpo);
+    } catch (error) {
+      return erro(res, 400, error.message);
+    }
+    banco.mudarProjeto(projeto.nome, mudanca, agora());
+    log(`projeto mudado pelo painel: ${projeto.nome} (${Object.keys(mudanca).join(', ')})`);
+    return sendJson(res, 200, { success: true, data: { projeto: banco.projeto(projeto.nome) } });
+  }
+
+  /** A demanda escolhida, ou o motivo da recusa: [status, texto]. */
+  function conferirDemanda(demandaId, session) {
+    const demanda = banco.demanda(demandaId);
+    if (!demanda) return [404, 'demanda não encontrada'];
+    if (demanda.concluidaEm) return [409, 'a demanda já foi concluída'];
+    if (demanda.projeto.toLowerCase() !== projectOf(session.cwd).toLowerCase()) return [409, 'a demanda é de outro projeto'];
+    return null;
+  }
+
+  async function ligar(req, res, sessaoId) {
+    const corpo = await lerCorpo(req, res);
+    if (!corpo) return undefined;
+    const session = store.get(sessaoId);
+    if (!session || session.status === 'ended') return erro(res, 404, 'sessão não encontrada');
+    if (motor.conhece(sessaoId)) return erro(res, 409, 'sessões abertas pelo painel já são da demanda delas');
+    if (banco.ligacaoDe(sessaoId)) return erro(res, 409, 'a sessão já está ligada a uma demanda; desligue antes');
+    let pedido;
+    try {
+      pedido = pedidoDeLigar(corpo, sessionName(session));
+    } catch (error) {
+      return erro(res, 400, error.message);
+    }
+    // O título da ligação é o nome de agora: a demanda continua mostrando a sessão depois que o store a esquecer.
+    const ligacao = { sessaoId, maquina: session.machine ?? MAC_ID, titulo: sessionName(session), ligadaEm: agora() };
+    let demandaId = pedido.demandaId;
+    if (pedido.nova) {
+      if (!projectOf(session.cwd)) return erro(res, 409, 'a sessão não está numa pasta de projeto');
+      const demanda = novaDemanda({ titulo: pedido.nova.titulo, pasta: projectRoot(session.cwd) }, { agora: agora() });
+      banco.criarDemandaLigada(demanda, { ...ligacao, demandaId: demanda.id });
+      demandaId = demanda.id;
+    } else {
+      const recusa = conferirDemanda(demandaId, session);
+      if (recusa) return erro(res, ...recusa);
+      banco.ligar({ ...ligacao, demandaId });
+    }
+    store.notify();
+    log(`sessão de fora ligada pelo painel: ${sessaoId.slice(0, 8)} → demanda ${demandaId.slice(0, 8)}`);
+    return sendJson(res, 200, { success: true, data: { demandaId } });
+  }
+
+  function desligar(req, res, sessaoId) {
+    req.resume();
+    const changed = banco.desligar(sessaoId);
+    if (changed) {
+      store.notify();
+      log(`sessão de fora desligada pelo painel: ${sessaoId.slice(0, 8)}`);
+    }
+    return sendJson(res, 200, { success: true, data: { changed } });
+  }
+
+  async function projeto(req, res, url, [, trecho, deRegistros]) {
+    if (!trecho) return req.method === 'GET' ? lista(res, url) : erro(res, 405, 'método não permitido');
+    const nome = nomeDaRota(trecho);
+    if (!nome) return erro(res, 400, 'nome de projeto inválido');
+    if (req.method === 'POST' && !deRegistros && !isOn('launch')) return erro(res, 403, OFF);
+    const achado = banco.projeto(nome);
+    if (!achado) return erro(res, 404, 'projeto não encontrado');
+    if (req.method === 'POST') return deRegistros ? erro(res, 405, 'método não permitido') : mudar(req, res, achado);
+    return deRegistros ? registros(res, achado) : pagina(res, achado);
+  }
+
+  async function ligacao(req, res, [, sessaoId, deDesligar]) {
+    if (!SESSION_ID.test(sessaoId)) return erro(res, 400, 'sessão inválida');
+    if (!isOn('launch')) return erro(res, 403, OFF);
+    return deDesligar ? desligar(req, res, sessaoId) : ligar(req, res, sessaoId);
+  }
+
+  return {
+    /** Devolve false quando o caminho não é destas rotas. */
+    async handle(req, res, url) {
+      const rotaProjeto = url.pathname.match(ROTA_PROJETO);
+      const rotaLigacao = req.method === 'POST' ? url.pathname.match(ROTA_LIGACAO) : null;
+      if (!(rotaProjeto && ['GET', 'POST'].includes(req.method)) && !rotaLigacao) return false;
+      // Resposta dada sem ler o corpo (erro antes da leitura): ele é descartado para a conexão seguir.
+      const descartar = () => { if (req.method === 'POST') req.resume(); };
+      if (!hasToken(req, url)) {
+        descartar();
+        erro(res, 401, 'token inválido');
+        return true;
+      }
+      if (!banco) {
+        descartar();
+        erro(res, 409, 'o motor está desligado');
+        return true;
+      }
+      if (rotaProjeto) await projeto(req, res, url, rotaProjeto);
+      else await ligacao(req, res, rotaLigacao);
+      descartar();
+      return true;
+    },
+  };
+}
PATCH
````

```bash
node --test test/projetos-rotas.test.js
```

Esperado: PASSA (`# pass 9`, `# fail 0`).

- [ ] **Step 3: Commit**

```bash
git add src/projetos-rotas.js test/projetos-rotas.test.js
git commit -m "feat(projetos): rotas da lista, da página, dos registros, da gestão e de ligar e desligar sessões de fora"
```

---

### Task 8: O servidor (log-job, sincronização, rotas, sessão ligada no snapshot)

**Files:**
- Modify: `src/server.js`, `src/actions.js`, `test/actions.test.js`

- [ ] **Step 1: Teste do concluir avisando o store**

````bash
git apply <<'PATCH'
diff --git a/test/actions.test.js b/test/actions.test.js
index dd16a36..3988d91 100644
--- a/test/actions.test.js
+++ b/test/actions.test.js
@@ -39,6 +39,7 @@ async function setup({ semBanco = false, features = {}, agents = [], falhaDoMoto
     all: () => Object.values(sessions),
     noteChat: () => {},
     end: (id) => ended.push(id),
+    notify: () => calls.push(['notify']),
   };
   const chat = createChat({ enabled: current.chat });
   const panel = createPanelData({ file: join(mkdtempSync(join(tmpdir(), 'painel-acoes-dados-')), 'painel.json') });
@@ -520,13 +521,14 @@ test('Concluir e Continuar com o motor desligado (sem banco): 409, não erro', a
   }
 });
 
-test('Concluir e Continuar a demanda: 404 sem a demanda; o resultado diz se mudou', async () => {
+test('Concluir e Continuar a demanda: 404 sem a demanda; o resultado diz se mudou; mudou avisa o store', async () => {
   const app = await setup();
   try {
     assert.equal((await app.post('/api/demandas/zz/concluir')).status, 404);
     assert.equal((await app.post('/api/demandas/d1/concluir')).body.data.changed, true);
     assert.equal((await app.post('/api/demandas/d1/continuar')).body.data.changed, false);
-    assert.deepEqual(app.calls, [['concluir', 'd1'], ['continuar', 'd1']]);
+    // O cartão de uma sessão de fora ligada muda de estado sem evento no store: o aviso manda o snapshot de novo.
+    assert.deepEqual(app.calls, [['concluir', 'd1'], ['notify'], ['continuar', 'd1']]);
   } finally {
     await app.close();
   }
PATCH
````

```bash
node --test test/actions.test.js
```

Esperado: FALHA (`# fail 1`), a começar por "Concluir e Continuar a demanda: 404 sem a demanda; o resultado diz se mudou; mudou avisa …".

- [ ] **Step 2: Servidor e actions**

O servidor cria o log-job com `LOG_JOB_URL` e `LOG_JOB_API_KEY` do ambiente, liga as rotas novas depois das de `actions`, põe `demanda` e `estadoDemanda` na sessão de fora ligada (`withLigacao`, que usa o `demandaLigada` trocado depois de `ligarMotor`, pelo mesmo motivo do `estadoDe`), cria o projeto de cada pasta vista e sincroniza ao subir e a cada hora (só com o banco e o log-job ligados). O log diz quantos projetos entraram, nunca a chave.

````bash
git apply <<'PATCH'
diff --git a/src/actions.js b/src/actions.js
index acfdec1..d419416 100644
--- a/src/actions.js
+++ b/src/actions.js
@@ -271,6 +271,8 @@ export function createActionRoutes(deps) {
     if (!banco.demanda(demandaId)) return sendJson(res, 404, { success: false, error: 'demanda não encontrada' });
     const changed = action === 'concluir' ? motor.concluir(demandaId) : motor.continuar(demandaId);
     if (changed) log(`demanda ${action === 'concluir' ? 'concluída' : 'continuada'} pelo painel: ${demandaId.slice(0, 8)}`);
+    // Demanda só com sessões de fora ligadas: nada muda no store, mas o estado dela no cartão muda.
+    if (changed) store.notify();
     return sendJson(res, 200, { success: true, data: { changed } });
   }
 
diff --git a/src/server.js b/src/server.js
index 1d9f61e..fe952d5 100644
--- a/src/server.js
+++ b/src/server.js
@@ -39,6 +39,9 @@ import { createCargaRoutes, createRunner } from './carga-rotas.js';
 import { createCoresDeProjeto, projetosAtivos } from './cores-projeto.js';
 import { ligarMotor } from './ligar-motor.js';
 import { criarEstadoDe } from './demandas.js';
+import { createLogJob } from './log-job.js';
+import { sincronizarProjetos } from './projetos.js';
+import { createProjetosRoutes } from './projetos-rotas.js';
 
 const PUBLIC_DIR = fileURLToPath(new URL('../public/', import.meta.url));
 const MAX_HOOK_BODY = 8 * 1024 * 1024;
@@ -127,6 +130,8 @@ const withProjectColor = (session) => ({ ...session, corDoProjeto: coresDosProje
 const statusAtual = (id) => (permissions.forSession(id).length ? STATUS.WAITING : store.get(id)?.status);
 /** O estado de uma demanda pelo id (src/demandas.js#criarEstadoDe); null sem banco. Ligado depois do ligarMotor. */
 let estadoDe = () => null;
+/** A demanda a que uma sessão de fora está ligada ({ id, titulo }) ou null. Ligado depois do ligarMotor. */
+let demandaLigada = () => null;
 /**
  * Sessão do motor: aceita mensagem sempre (é a entrada dela), leva `conversaSeq` (o detalhe relê a conversa quando
  * muda) e tem o título da Demanda como nome.
@@ -142,8 +147,13 @@ const withMotor = (session) => (session.motor
     estadoDemanda: estadoDe(banco?.sessao(session.id)?.demandaId)?.estado ?? null,
   }
   : session);
+/** Sessão de fora ligada a uma demanda: leva a demanda e o estado dela, como a do motor. */
+const withLigacao = (session) => {
+  const demanda = session.motor ? null : demandaLigada(session.id);
+  return demanda ? { ...session, demanda, estadoDemanda: estadoDe(demanda.id)?.estado ?? null } : session;
+};
 /** Sessão vigiada leva `watched: true` (só quando verdadeiro), também as de outras máquinas. */
-const decorate = (session) => withProjectColor(vigia.decorate(withMotor(withPanelFlags(withPermission(withParent(session))))));
+const decorate = (session) => withProjectColor(vigia.decorate(withLigacao(withMotor(withPanelFlags(withPermission(withParent(session)))))));
 /** Vigia: cada Aviso vai ao log e, por Web Push, a todos os aparelhos inscritos (sem esperar o envio). */
 const vigia = createVigia({
   file: join(DATA_DIR, 'vigia.json'),
@@ -229,10 +239,18 @@ const { banco, motor } = await ligarMotor({
 });
 if (banco) {
   estadoDe = criarEstadoDe({ banco, statusAtual });
+  demandaLigada = (id) => {
+    const ligacao = banco.ligacaoDe(id);
+    const demanda = ligacao && banco.demanda(ligacao.demandaId);
+    return demanda ? { id: demanda.id, titulo: demanda.titulo } : null;
+  };
   // Um erro do verPasta cai no try/catch do report do store, que o leva ao log.
   guardarPasta = (antes, depois, quando = Date.now()) => {
     const vista = pastaVistaDe(antes, depois, quando);
-    if (vista) banco.verPasta(vista);
+    if (!vista) return;
+    banco.verPasta(vista);
+    // A pasta vista vira projeto (sem cliente) se ainda não é um.
+    banco.acrescentarProjeto(vista.nome, null, vista.vistaEm);
   };
   // A semente usa a última atividade de cada sessão: com Date.now() todas empatariam depois de reiniciar.
   try {
@@ -352,6 +370,34 @@ const actions = createActionRoutes({
   log,
 });
 
+/**
+ * Log-job (src/log-job.js): LOG_JOB_URL e LOG_JOB_API_KEY vêm do plist (scripts/mac.js). Sem elas, a página de
+ * projetos fica sem os registros e a sincronização não roda; o resto segue igual.
+ */
+const logJob = createLogJob({ url: process.env.LOG_JOB_URL, chave: process.env.LOG_JOB_API_KEY });
+const projetosRoutes = createProjetosRoutes({
+  banco,
+  logJob,
+  store,
+  motor,
+  sessoes: () => store.view().sessions,
+  estadoDe: (id) => estadoDe(id),
+  maquinas: () => maquinasEscolha.map((m) => m.id),
+  isOn: (chave) => features[chave] === true,
+  hasToken,
+  log,
+});
+/** Traz do log-job os projetos que faltam (e o cliente vazio); falha vai ao log só com o motivo e tenta na próxima hora. */
+const SINCRONIZAR_MS = 60 * 60_000;
+async function sincronizarComLogJob() {
+  try {
+    const { novos, completados } = await sincronizarProjetos({ logJob, banco });
+    if (novos || completados) log(`projetos do log-job: ${novos} novos, ${completados} com o cliente completado`);
+  } catch (erro) {
+    logError('projetos do log-job', erro);
+  }
+}
+
 async function readLocalEvent(req, res) {
   if (!isHookCaller(req)) {
     req.resume();
@@ -524,6 +570,7 @@ async function route(req, res) {
   if (await pairingRoutes.handle(req, res, url)) return undefined;
   if (await escolhaRoutes.handle(req, res, url)) return undefined;
   if (await actions.handle(req, res, url)) return undefined;
+  if (await projetosRoutes.handle(req, res, url)) return undefined;
   if (await cargaRoutes.handle(req, res, url)) return undefined;
   const decisionRoute = pathname.match(/^\/api\/permissions\/([\w-]{1,80})$/);
   const seenRoute = pathname.match(/^\/api\/sessions\/([\w-]{1,80})\/seen$/);
@@ -569,6 +616,10 @@ if (process.env.PAINEL_CARGA !== '0') {
 if (process.env.PAINEL_DESCOBRIR !== '0') discovery.start();
 // As sessões do motor abertas no banco voltam ao painel como Desligadas.
 motor.semear();
+if (banco && logJob.ligado) {
+  sincronizarComLogJob();
+  setInterval(sincronizarComLogJob, SINCRONIZAR_MS).unref();
+}
 if (!usageProbe.available) process.stderr.write('[painel] não achei o `claude`: o uso do plano vem só da status line e do app do Claude\n');
 
 const shutdown = () => {
PATCH
````

```bash
node --test test/actions.test.js
```

Esperado: PASSA (`# pass 27`, `# fail 0`).

- [ ] **Step 3: Tudo**

```bash
npm test
```

Esperado: PASSA (`# pass 1028`, `# fail 0`).

- [ ] **Step 4: Fumaça com um log-job falso**

Fora do repositório (não commitar), crie o log-job falso:

```bash
mkdir -p /tmp/pr4-fumaca && cat > /tmp/pr4-fumaca/logjob-falso.mjs <<'EOF'
// Log-job falso para o teste do painel: confere a chave e responde projetos e registros.
import { createServer } from 'node:http';
const CHAVE = process.env.LOG_JOB_API_KEY;
createServer((req, res) => {
  if (req.headers['x-api-key'] !== CHAVE) { res.writeHead(401); return res.end('{}'); }
  const url = new URL(req.url, 'http://x');
  res.writeHead(200, { 'content-type': 'application/json' });
  if (url.pathname === '/projects') return res.end(JSON.stringify([{ name: 'loja', client: 'Gflex' }, { name: 'backend', client: null }]));
  if (url.pathname === '/logs') return res.end(JSON.stringify({ data: [{ description: `registro de ${url.searchParams.get('project')}`, status: 'done', machine: 'mac', branch: 'main', loggedAt: new Date().toISOString(), repo: 'x' }], total: 1 }));
  res.writeHead(404); res.end('{}');
}).listen(Number(process.env.PORTA), '127.0.0.1');
EOF
```

Suba o falso e um painel de teste, cada um num terminal (Ctrl+C para parar depois):

```bash
PORTA=7792 LOG_JOB_API_KEY=chave-de-teste node /tmp/pr4-fumaca/logjob-falso.mjs
```

```bash
export PAINEL_DIR=$(mktemp -d) && printf '{"port":7790,"token":"%s","features":{"launch":true}}\n' "tok-$(openssl rand -hex 16)" > "$PAINEL_DIR/config.json" && echo "$PAINEL_DIR" && PAINEL_CARGA=0 PAINEL_DESCOBRIR=0 LOG_JOB_URL=http://127.0.0.1:7792 LOG_JOB_API_KEY=chave-de-teste npm start
```

Esperado no log do painel: `projetos do log-job: 2 novos, 0 com o cliente completado`. Noutro terminal, com o `PAINEL_DIR` impresso acima:

```bash
T=$(node -p "require('$PAINEL_DIR/config.json').token") && curl -s -H "Authorization: Bearer $T" http://127.0.0.1:7790/api/projetos && echo && curl -s -H "Authorization: Bearer $T" http://127.0.0.1:7790/api/projetos/LOJA/registros && echo && curl -s -o /dev/null -w '%{http_code}\n' -H "Authorization: Bearer $T" 'http://127.0.0.1:7790/api/projetos/%E0%A4%A' && curl -s -o /dev/null -w '%{http_code}\n' "http://127.0.0.1:7790/api/projetos?t=$T" && grep -c chave-de-teste "$PAINEL_DIR"/*.json || true
```

Esperado: a lista com o grupo `Gflex` (`loja`) e o grupo `null` (`backend`); os registros com `registro de loja`; `400`; `401`; e `0` ocorrências da chave nos arquivos do painel. Pare o painel e o falso.

- [ ] **Step 5: Commit**

```bash
git add src/actions.js src/server.js test/actions.test.js
git commit -m "feat(servidor): log-job, sincronização dos projetos ao subir e a cada hora, rotas de projetos e a demanda das sessões ligadas"
```

---

### Task 9: As Telas, parte pura (`public/projetos.js`), a visão no menu, na barra e no ⌘K

**Files:**
- Create: `public/projetos.js`, `test/projetos-tela.test.js`
- Modify: `public/navegacao.js`, `public/comando.js`, `test/navegacao.test.js`, `test/barra.test.js`, `test/comando.test.js`

- [ ] **Step 1: Testes**

`test/projetos-tela.test.js` cobre o endereço `#/projeto/<nome>` (ida e volta, malformado dá `null`), "há quanto tempo", o resumo da lista e dos grupos, a conta e a linha curta de cada projeto, os chips e a linha de cada sessão (do motor e de fora), o chip do estado e a linha de cada demanda, o aviso dos registros por motivo (o botão "Tentar de novo" só em `fora do ar` e `resposta inválida`), o topo da janela Ligar e o projeto de partida da Nova demanda. Navegação e barra: a visão Projetos e os seis itens; o ⌘K ganha Projetos e `G P`.

````bash
git apply <<'PATCH'
diff --git a/test/barra.test.js b/test/barra.test.js
index 7d65cda..4ecd213 100644
--- a/test/barra.test.js
+++ b/test/barra.test.js
@@ -2,8 +2,9 @@ import { test } from 'node:test';
 import assert from 'node:assert/strict';
 import { ITENS_DA_BARRA, itensDaBarra, visaoInicial, visaoNoCelular } from '../public/navegacao.js';
 
-test('a barra de baixo do celular tem Agora, Mapa, Nova demanda, Famílias e Este aparelho, nessa ordem', () => {
-  assert.deepEqual(ITENS_DA_BARRA.map((item) => item.nome), ['Agora', 'Mapa', 'Nova demanda', 'Famílias', 'Este aparelho']);
+test('a barra de baixo do celular tem seis itens com rótulos curtos; Nova e Aparelho dizem o nome inteiro no leitor de tela', () => {
+  assert.deepEqual(ITENS_DA_BARRA.map((item) => item.nome), ['Agora', 'Mapa', 'Nova', 'Famílias', 'Projetos', 'Aparelho']);
+  assert.deepEqual(ITENS_DA_BARRA.filter((item) => item.titulo).map((item) => item.titulo), ['Nova demanda', 'Este aparelho']);
 });
 
 test('no celular o painel abre na Agora, seja qual for a visão guardada; na tela larga abre a guardada', () => {
@@ -19,6 +20,7 @@ test('a tela estreita vira celular: a visão aberta fica se está na barra; os Q
   assert.equal(visaoNoCelular('agora'), 'agora');
   assert.equal(visaoNoCelular('mapa'), 'mapa');
   assert.equal(visaoNoCelular('familias'), 'familias');
+  assert.equal(visaoNoCelular('projetos'), 'projetos');
   assert.equal(visaoNoCelular('quadros'), 'agora');
   // Ações da barra não são visões: nunca viram a visão aberta.
   assert.equal(visaoNoCelular('nova'), 'agora');
@@ -27,8 +29,8 @@ test('a tela estreita vira celular: a visão aberta fica se está na barra; os Q
 
 test('Nova demanda só fica na barra com o ajuste de abrir sessões ligado; o resto fica sempre', () => {
   const nomes = (features) => itensDaBarra(features).map((item) => item.nome);
-  assert.deepEqual(nomes({ launch: true }), ['Agora', 'Mapa', 'Nova demanda', 'Famílias', 'Este aparelho']);
-  assert.deepEqual(nomes({ launch: false }), ['Agora', 'Mapa', 'Famílias', 'Este aparelho']);
-  assert.deepEqual(nomes({}), ['Agora', 'Mapa', 'Famílias', 'Este aparelho']);
-  assert.deepEqual(nomes(undefined), ['Agora', 'Mapa', 'Famílias', 'Este aparelho']);
+  assert.deepEqual(nomes({ launch: true }), ['Agora', 'Mapa', 'Nova', 'Famílias', 'Projetos', 'Aparelho']);
+  assert.deepEqual(nomes({ launch: false }), ['Agora', 'Mapa', 'Famílias', 'Projetos', 'Aparelho']);
+  assert.deepEqual(nomes({}), ['Agora', 'Mapa', 'Famílias', 'Projetos', 'Aparelho']);
+  assert.deepEqual(nomes(undefined), ['Agora', 'Mapa', 'Famílias', 'Projetos', 'Aparelho']);
 });
diff --git a/test/comando.test.js b/test/comando.test.js
index b51535e..db48030 100644
--- a/test/comando.test.js
+++ b/test/comando.test.js
@@ -91,14 +91,14 @@ test('montagem do quadro: Sessões achadas, ações da primeira e "Ir para" com
   assert.deepEqual(leitura(grupos), [
     ['Sessões', ['Deploy do site', 'Deploy da API, ontem']],
     ['Ações para Deploy do site', ['Permitir o comando', 'Vigiar', 'Arquivar no painel', 'Nova demanda filha']],
-    ['Ir para', ['Agora', 'Mapa', 'Famílias', 'Nova demanda']],
+    ['Ir para', ['Agora', 'Mapa', 'Famílias', 'Projetos', 'Nova demanda']],
   ]);
   const [site, api] = grupos[0].itens;
   assert.deepEqual(site.palavra, { texto: 'Aprovar comando', situacao: 'esperando' });
   assert.deepEqual(api.palavra, { texto: 'Arquivada', situacao: null });
   assert.deepEqual(site.acao, { tipo: 'abrir', sessaoId: 'site' });
   assert.deepEqual(grupos[2].itens.map((i) => i.acao), [
-    { tipo: 'visao', visao: 'agora' }, { tipo: 'visao', visao: 'mapa' }, { tipo: 'visao', visao: 'familias' }, { tipo: 'nova' },
+    { tipo: 'visao', visao: 'agora' }, { tipo: 'visao', visao: 'mapa' }, { tipo: 'visao', visao: 'familias' }, { tipo: 'visao', visao: 'projetos' }, { tipo: 'nova' },
   ]);
 });
 
@@ -106,7 +106,7 @@ test('montagem: as ações seguem a Sessão escolhida; sem "abrir sessões" não
   const { grupos } = itensDoComando({ sessoes: QUADRO, busca: 'depl', features: {}, visaoAtual: 'mapa', alvoId: 'api' });
   assert.deepEqual(leitura(grupos).slice(1), [
     ['Ações para Deploy da API, ontem', ['Vigiar', 'Desarquivar']],
-    ['Ir para', ['Quadros', 'Agora', 'Famílias']],
+    ['Ir para', ['Quadros', 'Agora', 'Famílias', 'Projetos']],
   ]);
 });
 
@@ -122,7 +122,7 @@ test('montagem: busca que é nome de visão filtra o "Ir para"; busca sem nada a
   const nova = itensDoComando({ sessoes: QUADRO, busca: 'nova', features: { launch: true }, visaoAtual: 'quadros' });
   assert.deepEqual(leitura(nova.grupos), [['Ir para', ['Nova demanda']]]);
   const nada = itensDoComando({ sessoes: QUADRO, busca: 'xyz', features: {}, visaoAtual: 'quadros' });
-  assert.deepEqual(leitura(nada.grupos), [['Ir para', ['Agora', 'Mapa', 'Famílias']]]);
+  assert.deepEqual(leitura(nada.grupos), [['Ir para', ['Agora', 'Mapa', 'Famílias', 'Projetos']]]);
   assert.equal(nada.semSessao, true);
   const tudo = itensDoComando({ sessoes: QUADRO, busca: '', features: {}, visaoAtual: 'quadros' });
   assert.equal(tudo.semSessao, false);
@@ -190,7 +190,7 @@ test('montagem: a Sessão de outro dia diz o dia depois do nome, como no quadro
 test('montagem: o "Ir para" mostra a tecla de cada visão (G e a letra) e N na Nova demanda; a filha não tem tecla', () => {
   const { grupos } = itensDoComando({ sessoes: QUADRO, busca: 'depl', features: { launch: true }, visaoAtual: 'quadros' });
   assert.deepEqual(grupos[2].itens.map((i) => [i.rotulo, i.tecla]), [
-    ['Agora', 'G A'], ['Mapa', 'G M'], ['Famílias', 'G F'], ['Nova demanda', 'N'],
+    ['Agora', 'G A'], ['Mapa', 'G M'], ['Famílias', 'G F'], ['Projetos', 'G P'], ['Nova demanda', 'N'],
   ]);
   assert.equal(grupos[1].itens.find((i) => i.rotulo === 'Nova demanda filha').tecla, undefined);
 });
@@ -198,6 +198,7 @@ test('montagem: o "Ir para" mostra a tecla de cada visão (G e a letra) e N na N
 test('atalhos fora do comando: G e a letra trocam a visão, N abre a Nova demanda; com ⌘, Ctrl ou Alt não', () => {
   assert.deepEqual(atalhoDoPainel({ key: 'g' }, { depoisDoG: false }), { tipo: 'g' });
   assert.deepEqual(atalhoDoPainel({ key: 'm' }, { depoisDoG: true }), { tipo: 'visao', visao: 'mapa' });
+  assert.deepEqual(atalhoDoPainel({ key: 'p' }, { depoisDoG: true }), { tipo: 'visao', visao: 'projetos' });
   assert.deepEqual(atalhoDoPainel({ key: 'Q' }, { depoisDoG: true }), { tipo: 'visao', visao: 'quadros' });
   assert.deepEqual(atalhoDoPainel({ key: 'a' }, { depoisDoG: true }), { tipo: 'visao', visao: 'agora' });
   assert.deepEqual(atalhoDoPainel({ key: 'f' }, { depoisDoG: true }), { tipo: 'visao', visao: 'familias' });
diff --git a/test/navegacao.test.js b/test/navegacao.test.js
index 9591341..626fd07 100644
--- a/test/navegacao.test.js
+++ b/test/navegacao.test.js
@@ -2,8 +2,8 @@ import { test } from 'node:test';
 import assert from 'node:assert/strict';
 import { VISOES, menuGuardado, menuNoTrilho, rodapeDoMenu, telaDaVisao, visaoGuardada, visaoPelaTecla } from '../public/navegacao.js';
 
-test('o menu lista Quadros, Agora, Mapa e Famílias, nessa ordem', () => {
-  assert.deepEqual(VISOES.map((v) => v.nome), ['Quadros', 'Agora', 'Mapa', 'Famílias']);
+test('o menu lista Quadros, Agora, Mapa, Famílias e Projetos, nessa ordem', () => {
+  assert.deepEqual(VISOES.map((v) => v.nome), ['Quadros', 'Agora', 'Mapa', 'Famílias', 'Projetos']);
 });
 
 test('cada visão abre a tela dela; valor estranho cai em Quadros', () => {
@@ -11,6 +11,7 @@ test('cada visão abre a tela dela; valor estranho cai em Quadros', () => {
   assert.equal(telaDaVisao('mapa'), 'mapa');
   assert.equal(telaDaVisao('agora'), 'agora');
   assert.equal(telaDaVisao('familias'), 'familias');
+  assert.equal(telaDaVisao('projetos'), 'projetos');
   assert.equal(telaDaVisao('outra'), 'quadros');
 });
 
@@ -26,14 +27,15 @@ test('a visão guardada no aparelho: quem tinha a Grade cai na Agora; valor estr
 
 test('teclado no menu: setas andam e dão a volta, Home e End vão às pontas, outra tecla não faz nada', () => {
   assert.equal(visaoPelaTecla('quadros', 'ArrowDown'), 'agora');
-  assert.equal(visaoPelaTecla('familias', 'ArrowDown'), 'quadros');
-  assert.equal(visaoPelaTecla('quadros', 'ArrowUp'), 'familias');
+  assert.equal(visaoPelaTecla('familias', 'ArrowDown'), 'projetos');
+  assert.equal(visaoPelaTecla('projetos', 'ArrowDown'), 'quadros');
+  assert.equal(visaoPelaTecla('quadros', 'ArrowUp'), 'projetos');
   assert.equal(visaoPelaTecla('mapa', 'ArrowUp'), 'agora');
   // Menu deitado (tela estreita): as setas de lado também andam.
   assert.equal(visaoPelaTecla('agora', 'ArrowRight'), 'mapa');
   assert.equal(visaoPelaTecla('agora', 'ArrowLeft'), 'quadros');
   assert.equal(visaoPelaTecla('mapa', 'Home'), 'quadros');
-  assert.equal(visaoPelaTecla('agora', 'End'), 'familias');
+  assert.equal(visaoPelaTecla('agora', 'End'), 'projetos');
   assert.equal(visaoPelaTecla('agora', 'a'), null);
   assert.equal(visaoPelaTecla('agora', 'Enter'), null);
 });
diff --git a/test/projetos-tela.test.js b/test/projetos-tela.test.js
new file mode 100644
index 0000000..33d07bc
--- /dev/null
+++ b/test/projetos-tela.test.js
@@ -0,0 +1,106 @@
+// test/projetos-tela.test.js
+import { test } from 'node:test';
+import assert from 'node:assert/strict';
+import {
+  avisoDosRegistros, cabecaDeLigar, chipDoEstado, chipsDaSessao, contaDoProjeto, linhaCurtaDoProjeto, metaDaDemanda,
+  metaDaSessao, nomeDoGrupo, projetoDoEndereco, projetoDePartida, quandoFoi, resumoDaLista, resumoDasSessoes, rotaDoProjeto,
+  subtituloDoGrupo,
+} from '../public/projetos.js';
+
+const MIN = 60_000;
+const AGORA = Date.UTC(2026, 11, 7, 15, 0);
+
+test('o endereço da página: #/projeto/<nome> codificado, e de volta; outro endereço dá null', () => {
+  assert.equal(rotaDoProjeto('meu projeto'), '#/projeto/meu%20projeto');
+  assert.equal(projetoDoEndereco('#/projeto/meu%20projeto'), 'meu projeto');
+  assert.equal(projetoDoEndereco('#/projeto/%E0%A4%A'), null);
+  assert.equal(projetoDoEndereco('#/projeto/'), null);
+  assert.equal(projetoDoEndereco('#sessao=abc'), null);
+  assert.equal(projetoDoEndereco(''), null);
+});
+
+test('quandoFoi: agora, minutos, horas, ontem, dias e semanas; sem marca, nada', () => {
+  assert.equal(quandoFoi(AGORA - 20_000, AGORA), 'agora');
+  assert.equal(quandoFoi(AGORA - 4 * MIN, AGORA), 'há 4 min');
+  assert.equal(quandoFoi(AGORA - 60 * MIN, AGORA), 'há 1 h');
+  assert.equal(quandoFoi(AGORA - 30 * 60 * MIN, AGORA), 'ontem');
+  assert.equal(quandoFoi(AGORA - 3 * 24 * 60 * MIN, AGORA), 'há 3 dias');
+  assert.equal(quandoFoi(AGORA - 21 * 24 * 60 * MIN, AGORA), 'há 3 semanas');
+  assert.equal(quandoFoi('2026-12-07T14:20:00Z', AGORA), 'há 40 min');
+  assert.equal(quandoFoi(null, AGORA), '');
+});
+
+test('lista: o resumo do topo, o nome e o subtítulo do grupo', () => {
+  const grupos = [
+    { cliente: 'OAB-RJ', projetos: [{ suaVez: true, rodando: 1 }, { suaVez: false, rodando: 2 }] },
+    { cliente: null, projetos: [{ suaVez: true, rodando: 1 }] },
+  ];
+  assert.deepEqual(resumoDaLista(grupos), [{ texto: '3 projetos' }, { texto: '2 esperando você', forte: true }, { texto: '4 sessões rodando' }]);
+  assert.deepEqual(resumoDaLista([{ cliente: null, projetos: [{ suaVez: false, rodando: 0 }] }]), [{ texto: '1 projeto' }]);
+  assert.equal(nomeDoGrupo('OAB-RJ'), 'OAB-RJ');
+  assert.equal(nomeDoGrupo(null), 'Sem cliente');
+  assert.equal(subtituloDoGrupo(grupos[0]), '2 projetos');
+  assert.equal(subtituloDoGrupo(grupos[1]), '1 projeto · o cliente se escolhe na página do projeto');
+});
+
+test('a conta de cada projeto, larga e curta (celular)', () => {
+  assert.deepEqual(contaDoProjeto({ demandasAbertas: 2, rodando: 1 }), {
+    demandas: [{ texto: '2', forte: true }, { texto: ' demandas abertas' }], rodando: [{ texto: '1', forte: true }, { texto: ' rodando' }],
+  });
+  assert.deepEqual(contaDoProjeto({ demandasAbertas: 1, rodando: 0 }), {
+    demandas: [{ texto: '1', forte: true }, { texto: ' demanda aberta' }], rodando: [{ texto: 'nenhuma rodando' }],
+  });
+  assert.deepEqual(contaDoProjeto({ demandasAbertas: 0, rodando: 0 }), { demandas: [{ texto: 'nenhuma demanda aberta' }], rodando: null });
+  assert.equal(linhaCurtaDoProjeto({ demandasAbertas: 2, rodando: 1, ultimaAtividade: AGORA - 4 * MIN }, AGORA), '2 demandas · 1 rodando · há 4 min');
+  assert.equal(linhaCurtaDoProjeto({ demandasAbertas: 1, rodando: 0, ultimaAtividade: AGORA - 60 * MIN }, AGORA), '1 demanda · há 1 h');
+  assert.equal(linhaCurtaDoProjeto({ demandasAbertas: 0, rodando: 0, ultimaAtividade: null }, AGORA), 'sem atividade');
+});
+
+test('página: os chips e a linha de cada sessão aberta', () => {
+  const doMotor = { deFora: false, modo: 'investigacao', status: 'working', maquina: null, desligada: false, demanda: null };
+  assert.deepEqual(chipsDaSessao(doMotor), [{ classe: 'anda', texto: 'Investigação · rodando' }]);
+  assert.deepEqual(chipsDaSessao({ ...doMotor, desligada: true, status: 'idle' }), [{ classe: 'parada', texto: 'Investigação · desligada' }]);
+  assert.equal(metaDaSessao(doMotor), 'Mac · pelo painel');
+  const deFora = { deFora: true, modo: null, status: 'waiting', maquina: null, origem: 'app', demanda: null };
+  assert.deepEqual(chipsDaSessao(deFora), [{ classe: 'fora', texto: 'fora do painel · app' }, { classe: 'vez', texto: 'esperando você' }]);
+  assert.deepEqual(chipsDaSessao({ ...deFora, origem: 'cli', status: 'idle' }), [{ classe: 'fora', texto: 'fora do painel · terminal' }]);
+  assert.deepEqual(chipsDaSessao({ ...deFora, origem: null, status: 'working' }), [{ classe: 'fora', texto: 'fora do painel' }, { classe: 'anda', texto: 'rodando' }]);
+  assert.equal(metaDaSessao(deFora), 'Mac · sem demanda');
+  assert.equal(metaDaSessao({ ...deFora, maquina: 'vps-dev', demanda: { id: 'd1', titulo: 'Boletos' } }), 'vps-dev · ligada a');
+  assert.equal(resumoDasSessoes([{ status: 'working' }, { status: 'waiting' }, { status: 'idle' }]), '3 · 2 rodando');
+  assert.equal(resumoDasSessoes([]), 'nenhuma');
+});
+
+test('página: o chip do estado da demanda e a linha dela', () => {
+  assert.deepEqual(chipDoEstado({ estado: 'sua-vez' }, true), { classe: 'vez', texto: 'Sua vez · entrega nova' });
+  assert.deepEqual(chipDoEstado({ estado: 'em-andamento' }, false), { classe: 'anda', texto: 'Em andamento' });
+  assert.deepEqual(chipDoEstado({ estado: 'entregue' }, false), { classe: 'entregue', texto: 'Entregue' });
+  assert.deepEqual(chipDoEstado({ estado: 'parada' }, false), { classe: 'parada', texto: 'Parada' });
+  const sessoes = [{ deFora: false, viva: true }, { deFora: true, viva: true }];
+  assert.equal(metaDaDemanda({ sessoes, entregas: 1, criadaEm: AGORA - 120 * MIN }, AGORA), '2 sessões (1 de fora) · 1 entrega · aberta há 2 h');
+  assert.equal(metaDaDemanda({ sessoes: [{ deFora: false, viva: false }], entregas: 0, criadaEm: AGORA - 30 * 60 * MIN }, AGORA), '1 sessão · encerrada · aberta ontem');
+  assert.equal(metaDaDemanda({ sessoes: [], entregas: 0, criadaEm: AGORA }, AGORA), 'sem sessão · aberta agora');
+});
+
+test('os avisos do bloco de registros, por motivo', () => {
+  assert.deepEqual(avisoDosRegistros('fora do ar'), { partes: [{ texto: 'O log-job não respondeu. O resto da página não depende dele.' }], tentar: true });
+  assert.deepEqual(avisoDosRegistros('chave recusada'), {
+    partes: [{ texto: 'O log-job recusou a chave. Confira ' }, { codigo: 'LOG_JOB_API_KEY' }, { texto: ' e reinstale o painel.' }], tentar: false,
+  });
+  assert.deepEqual(avisoDosRegistros('desligado').partes.filter((p) => p.codigo).map((p) => p.codigo), ['LOG_JOB_URL', 'LOG_JOB_API_KEY']);
+  assert.match(avisoDosRegistros('desligado').partes[0].texto, /^Log-job não configurado\./);
+  assert.deepEqual(avisoDosRegistros('resposta inválida'), { partes: [{ texto: 'O log-job respondeu algo que o painel não entende.' }], tentar: true });
+});
+
+test('Ligar: a linha da sessão no topo da janela', () => {
+  assert.equal(cabecaDeLigar({ origem: 'app', maquina: null }, 'oabrj'), 'Sessão de fora · app · Mac · oabrj');
+  assert.equal(cabecaDeLigar({ origem: 'cli', maquina: 'vps-dev' }, 'loja'), 'Sessão de fora · terminal · vps-dev · loja');
+});
+
+test('Nova demanda pela página: o projeto pedido, sem diferença de maiúsculas; senão o que já estava', () => {
+  const projetos = [{ nome: 'Loja' }, { nome: 'site' }];
+  assert.equal(projetoDePartida(projetos, 'loja', 'site'), 'Loja');
+  assert.equal(projetoDePartida(projetos, null, 'site'), 'site');
+  assert.equal(projetoDePartida(projetos, 'nao-existe', 'site'), 'site');
+  assert.equal(projetoDePartida(projetos, null, 'sumiu'), null);
+});
PATCH
````

```bash
node --test test/projetos-tela.test.js test/navegacao.test.js test/barra.test.js test/comando.test.js
```

Esperado: FALHA (`# fail 12`), porque o módulo ainda não existe (`ERR_MODULE_NOT_FOUND`), a começar por "a barra de baixo do celular tem seis itens com rótulos curtos; Nova e Aparelho dizem o no…", "a tela estreita vira celular: a visão aberta fica se está na barra; os Quadros, que não e…".

- [ ] **Step 2: Implementação**

````bash
git apply <<'PATCH'
diff --git a/public/comando.js b/public/comando.js
index 3671321..043c20b 100644
--- a/public/comando.js
+++ b/public/comando.js
@@ -107,10 +107,10 @@ function palavraNoComando(sessao) {
 }
 
 /** Ícones de texto das visões no "Ir para" (o desenho do menu fica no menu.js). */
-const ICONE_DA_VISAO = Object.freeze({ quadros: '▦', agora: '≡', mapa: '○', familias: '⑂' });
+const ICONE_DA_VISAO = Object.freeze({ quadros: '▦', agora: '≡', mapa: '○', familias: '⑂', projetos: '▤' });
 
 /** Fora do comando, G e esta letra levam à visão (o "Ir para" mostra "G M"); N abre a Nova demanda. */
-const LETRA_DA_VISAO = Object.freeze({ quadros: 'q', agora: 'a', mapa: 'm', familias: 'f' });
+const LETRA_DA_VISAO = Object.freeze({ quadros: 'q', agora: 'a', mapa: 'm', familias: 'f', projetos: 'p' });
 const VISAO_DA_LETRA = Object.freeze(Object.fromEntries(Object.entries(LETRA_DA_VISAO).map(([visao, letra]) => [letra, visao])));
 const TECLA_DA_NOVA = 'n';
 const teclaDaVisao = (visao) => (LETRA_DA_VISAO[visao] ? `G ${LETRA_DA_VISAO[visao].toUpperCase()}` : undefined);
diff --git a/public/navegacao.js b/public/navegacao.js
index aaa27df..9e69638 100644
--- a/public/navegacao.js
+++ b/public/navegacao.js
@@ -13,22 +13,25 @@ export const VISOES = Object.freeze([
   Object.freeze({ id: 'agora', nome: 'Agora', icone: 'agora', tela: 'agora' }),
   Object.freeze({ id: 'mapa', nome: 'Mapa', icone: 'mapa', tela: 'mapa' }),
   Object.freeze({ id: 'familias', nome: 'Famílias', icone: 'familias', tela: 'familias' }),
+  Object.freeze({ id: 'projetos', nome: 'Projetos', icone: 'projetos', tela: 'projetos' }),
 ]);
 
 export const VISAO_INICIAL = 'quadros';
 
 /**
- * A barra de baixo do celular (quadro "Celular, lista"), na ordem em que aparece. Os Quadros não cabem no celular;
- * no lugar deles a barra leva as duas ações que no painel largo moram no topo e no rodapé do menu.
+ * A barra de baixo do celular (quadros "Celular, lista" e CelularLista do PR 4), na ordem em que aparece. Os Quadros
+ * não cabem no celular; no lugar deles a barra leva as duas ações que no painel largo moram no topo e no rodapé do menu.
+ * Seis itens a 375 px pedem rótulos curtos: `titulo` é o nome inteiro (leitor de tela e dica).
  * - tipo 'visao': troca a visão (o id é o de VISOES);
  * - tipo 'acao': abre uma janela (Nova demanda, Este aparelho) sem trocar a visão.
  */
 export const ITENS_DA_BARRA = Object.freeze([
   Object.freeze({ id: 'agora', nome: 'Agora', tipo: 'visao' }),
   Object.freeze({ id: 'mapa', nome: 'Mapa', tipo: 'visao' }),
-  Object.freeze({ id: 'nova', nome: 'Nova demanda', tipo: 'acao' }),
+  Object.freeze({ id: 'nova', nome: 'Nova', titulo: 'Nova demanda', tipo: 'acao' }),
   Object.freeze({ id: 'familias', nome: 'Famílias', tipo: 'visao' }),
-  Object.freeze({ id: 'aparelho', nome: 'Este aparelho', tipo: 'acao' }),
+  Object.freeze({ id: 'projetos', nome: 'Projetos', tipo: 'visao' }),
+  Object.freeze({ id: 'aparelho', nome: 'Aparelho', titulo: 'Este aparelho', tipo: 'acao' }),
 ]);
 
 /** Valores antigos da preferência que viraram outra visão (a Grade saiu; quem a tinha cai na Agora). */
diff --git a/public/projetos.js b/public/projetos.js
new file mode 100644
index 0000000..53ffde5
--- /dev/null
+++ b/public/projetos.js
@@ -0,0 +1,149 @@
+// A visão Projetos (spec do PR 4; quadros Projetos, Projeto, Ligar, Registros, CelularLista e CelularProjeto): o
+// endereço da página, os textos da lista, das sessões e demandas da página, os avisos dos registros e a janela Ligar.
+// Puro, sem DOM: projetos-view.js desenha. Nome de projeto nunca diferencia maiúsculas.
+import { nomeDoModo, pilulaDoEstado } from './modos.js';
+
+const PREFIXO = '#/projeto/';
+const MINUTO = 60_000;
+const HORA = 60 * MINUTO;
+const DIA = 24 * HORA;
+
+/** O endereço da página do projeto. */
+export const rotaDoProjeto = (nome) => `${PREFIXO}${encodeURIComponent(nome)}`;
+
+/** "#/projeto/<nome>" → o nome; outro endereço, ou malformado, → null. */
+export function projetoDoEndereco(hash) {
+  if (!String(hash ?? '').startsWith(PREFIXO)) return null;
+  try {
+    return decodeURIComponent(hash.slice(PREFIXO.length)) || null;
+  } catch {
+    return null;
+  }
+}
+
+const contar = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
+
+/** "agora", "há 4 min", "há 1 h", "ontem", "há 3 dias", "há 3 semanas"; sem marca, "". Aceita ms ou texto ISO. */
+export function quandoFoi(marca, agora) {
+  const em = typeof marca === 'string' ? Date.parse(marca) : marca;
+  if (typeof em !== 'number' || !Number.isFinite(em)) return '';
+  const ms = Math.max(0, agora - em);
+  if (ms < MINUTO) return 'agora';
+  if (ms < HORA) return `há ${Math.floor(ms / MINUTO)} min`;
+  if (ms < DIA) return `há ${Math.floor(ms / HORA)} h`;
+  if (ms < 2 * DIA) return 'ontem';
+  if (ms < 14 * DIA) return `há ${Math.floor(ms / DIA)} dias`;
+  return `há ${Math.floor(ms / (7 * DIA))} semanas`;
+}
+
+const todos = (grupos) => grupos.flatMap((g) => g.projetos);
+
+/** O topo da lista: "11 projetos · 2 esperando você · 4 sessões rodando" (o que é zero não aparece). */
+export function resumoDaLista(grupos) {
+  const projetos = todos(grupos);
+  const esperando = projetos.filter((p) => p.suaVez).length;
+  const rodando = projetos.reduce((soma, p) => soma + p.rodando, 0);
+  return [
+    { texto: contar(projetos.length, 'projeto', 'projetos') },
+    esperando && { texto: `${esperando} esperando você`, forte: true },
+    rodando && { texto: contar(rodando, 'sessão rodando', 'sessões rodando') },
+  ].filter(Boolean);
+}
+
+export const nomeDoGrupo = (cliente) => cliente ?? 'Sem cliente';
+
+export function subtituloDoGrupo({ cliente, projetos }) {
+  const quantos = contar(projetos.length, 'projeto', 'projetos');
+  return cliente ? quantos : `${quantos} · o cliente se escolhe na página do projeto`;
+}
+
+/** A conta de um projeto na lista larga, com os números em destaque. */
+export function contaDoProjeto({ demandasAbertas, rodando }) {
+  const demandas = demandasAbertas
+    ? [{ texto: String(demandasAbertas), forte: true }, { texto: demandasAbertas === 1 ? ' demanda aberta' : ' demandas abertas' }]
+    : [{ texto: 'nenhuma demanda aberta' }];
+  if (!demandasAbertas && !rodando) return { demandas, rodando: null };
+  return { demandas, rodando: rodando ? [{ texto: String(rodando), forte: true }, { texto: ' rodando' }] : [{ texto: 'nenhuma rodando' }] };
+}
+
+/** A linha do projeto no celular: "2 demandas · 1 rodando · há 4 min" (o que é zero não aparece). */
+export function linhaCurtaDoProjeto({ demandasAbertas, rodando, ultimaAtividade }, agora) {
+  const partes = [
+    demandasAbertas && contar(demandasAbertas, 'demanda', 'demandas'),
+    rodando && `${rodando} rodando`,
+    quandoFoi(ultimaAtividade, agora),
+  ].filter(Boolean);
+  return partes.length ? partes.join(' · ') : 'sem atividade';
+}
+
+const PALAVRA_DO_STATUS = Object.freeze({ working: 'rodando', waiting: 'esperando você', idle: 'parada', error: 'com erro' });
+const CLASSE_DO_STATUS = Object.freeze({ working: 'anda', waiting: 'vez' });
+const ORIGEM = Object.freeze({ app: 'app', cli: 'terminal' });
+const maquinaDe = (maquina) => maquina ?? 'Mac';
+const daOrigem = (origem) => (ORIGEM[origem] ? `fora do painel · ${ORIGEM[origem]}` : 'fora do painel');
+
+/** Os chips de uma sessão aberta: a do motor diz o modo e o status; a de fora diz de onde veio e se roda ou espera. */
+export function chipsDaSessao({ deFora, modo, status, desligada, origem }) {
+  if (!deFora) {
+    const palavra = desligada ? 'desligada' : PALAVRA_DO_STATUS[status] ?? status;
+    return [{ classe: (!desligada && CLASSE_DO_STATUS[status]) || 'parada', texto: `${nomeDoModo(modo)} · ${palavra}` }];
+  }
+  const fora = { classe: 'fora', texto: daOrigem(origem) };
+  return CLASSE_DO_STATUS[status] ? [fora, { classe: CLASSE_DO_STATUS[status], texto: PALAVRA_DO_STATUS[status] }] : [fora];
+}
+
+/** O resto da linha da sessão; "ligada a" é seguido do link da demanda (na view). */
+export function metaDaSessao({ deFora, maquina, demanda }) {
+  if (!deFora) return `${maquinaDe(maquina)} · pelo painel`;
+  return `${maquinaDe(maquina)} · ${demanda ? 'ligada a' : 'sem demanda'}`;
+}
+
+/** Ao lado do título "Sessões abertas": "3 · 2 rodando". */
+export function resumoDasSessoes(sessoes) {
+  if (!sessoes.length) return 'nenhuma';
+  const rodando = sessoes.filter((s) => s.status === 'working' || s.status === 'waiting').length;
+  return rodando ? `${sessoes.length} · ${rodando} rodando` : String(sessoes.length);
+}
+
+const CLASSE_DO_ESTADO = Object.freeze({ 'sua-vez': 'vez', 'em-andamento': 'anda', entregue: 'entregue', parada: 'parada' });
+
+/** O chip do estado da demanda: "Sua vez · entrega nova" quando a vez é pela entrega sem resposta. */
+export function chipDoEstado(estado, entregaNova) {
+  return { classe: CLASSE_DO_ESTADO[estado?.estado] ?? 'parada', texto: pilulaDoEstado(estado, entregaNova ? { respondidaEm: null } : null) };
+}
+
+/** A linha da demanda: "2 sessões (1 de fora) · 1 entrega · aberta há 2 h". */
+export function metaDaDemanda({ sessoes, entregas, criadaEm }, agora) {
+  const deFora = sessoes.filter((s) => s.deFora).length;
+  const quantas = sessoes.length ? `${contar(sessoes.length, 'sessão', 'sessões')}${deFora ? ` (${deFora} de fora)` : ''}` : 'sem sessão';
+  const encerrada = sessoes.length && !sessoes.some((s) => s.viva) ? 'encerrada' : '';
+  const aberta = quandoFoi(criadaEm, agora);
+  return [quantas, encerrada, entregas ? contar(entregas, 'entrega', 'entregas') : '', `aberta ${aberta}`].filter(Boolean).join(' · ');
+}
+
+/** O aviso do bloco de registros por motivo do servidor (src/log-job.js); `tentar` mostra "Tentar de novo". */
+export function avisoDosRegistros(motivo) {
+  if (motivo === 'desligado') {
+    return {
+      partes: [
+        { texto: 'Log-job não configurado. Os projetos funcionam com o que o painel vê; os registros aparecem quando o instalador encontrar ' },
+        { codigo: 'LOG_JOB_URL' }, { texto: ' e ' }, { codigo: 'LOG_JOB_API_KEY' }, { texto: '.' },
+      ],
+      tentar: false,
+    };
+  }
+  if (motivo === 'chave recusada') {
+    return { partes: [{ texto: 'O log-job recusou a chave. Confira ' }, { codigo: 'LOG_JOB_API_KEY' }, { texto: ' e reinstale o painel.' }], tentar: false };
+  }
+  if (motivo === 'fora do ar') return { partes: [{ texto: 'O log-job não respondeu. O resto da página não depende dele.' }], tentar: true };
+  return { partes: [{ texto: 'O log-job respondeu algo que o painel não entende.' }], tentar: true };
+}
+
+/** O topo da janela Ligar: "Sessão de fora · app · Mac · oabrj-convenios". */
+export const cabecaDeLigar = ({ origem, maquina }, projeto) => ['Sessão de fora', ORIGEM[origem], maquinaDe(maquina), projeto].filter(Boolean).join(' · ');
+
+/** O projeto a marcar na Nova demanda: o pedido (sem diferença de maiúsculas), senão o que já estava, se ainda existe. */
+export function projetoDePartida(projetos, pedido, antes) {
+  const achar = (nome) => (nome ? projetos.find((p) => p.nome.toLowerCase() === nome.toLowerCase())?.nome : undefined);
+  return achar(pedido) ?? achar(antes) ?? null;
+}
PATCH
````

```bash
node --test test/projetos-tela.test.js test/navegacao.test.js test/barra.test.js test/comando.test.js
```

Esperado: PASSA (`# pass 35`, `# fail 0`).

- [ ] **Step 3: Tudo**

```bash
npm test
```

Esperado: PASSA (`# pass 1037`, `# fail 0`).

- [ ] **Step 4: Commit**

```bash
git add public/comando.js public/navegacao.js public/projetos.js test/barra.test.js test/comando.test.js test/navegacao.test.js test/projetos-tela.test.js
git commit -m "feat(projetos): textos e regras da visão Projetos, a visão no menu, na barra de seis itens e no comando (G P)"
```

---

### Task 10: A visão Projetos nas Telas (lista, página, janela Ligar, barra de seis itens)

**Files:**
- Create: `public/projetos-view.js`, `public/ligar-janela.js`, `public/projetos.css`
- Modify: `public/index.html`, `public/app.js`, `public/barra.js`, `public/menu.js`, `public/celular.css`, `public/modos.js`, `public/detail-modo.js`, `public/session-actions.js`

O DOM não tem teste de unidade (a casa testa as regras puras, que estão na Task 9); a prova é o painel de teste no Chrome (Step 4).

- [ ] **Step 1: A página e a janela no HTML**

A `<section id="projetos">` entra com as outras telas, a janela `#ligar` antes dos Ajustes (reusa `.picker`, `.livre-input`, `.livre-erro` e os botões da casa) e o `projetos.css` depois do `modos.css`.

````bash
git apply <<'PATCH'
diff --git a/public/index.html b/public/index.html
index 78800dd..baf0da8 100644
--- a/public/index.html
+++ b/public/index.html
@@ -33,6 +33,7 @@
   <link rel="stylesheet" href="comando.css">
   <link rel="stylesheet" href="detail.css">
   <link rel="stylesheet" href="modos.css">
+  <link rel="stylesheet" href="projetos.css">
   <link rel="stylesheet" href="celular.css">
   <link rel="stylesheet" href="folhas.css">
   <link rel="stylesheet" href="mobile.css">
@@ -122,6 +123,7 @@
         <section id="agora" class="agora" aria-label="Sessões por urgência" hidden></section>
         <section id="lista-compacta" class="lista-compacta" aria-label="Sessões, com o detalhe aberto ao lado" hidden></section>
         <section id="familias" class="linha-familia" aria-label="Famílias" hidden></section>
+        <section id="projetos" class="projetos" aria-label="Projetos" hidden></section>
         <!-- Palco sem sessão (#56): abertura, vazio e sem conexão, com o loop da Situação (vazio-view.js). -->
         <section id="empty" class="vazio" data-estado="abertura" aria-labelledby="vazio-titulo">
           <div class="vazio-midia" aria-hidden="true"></div>
@@ -371,6 +373,38 @@
     </div>
   </dialog>
 
+  <!-- Ligar (PR 4): sessão de fora do painel numa demanda do projeto; ligar-janela.js preenche. -->
+  <dialog id="ligar" class="picker ligar" aria-labelledby="ligar-title">
+    <div class="picker-card">
+      <header class="picker-head">
+        <div>
+          <h2 id="ligar-title">Ligar a uma demanda</h2>
+        </div>
+      </header>
+      <form id="ligar-form" class="ligar-form">
+        <div class="ligar-sessao"><span id="ligar-cabeca" class="projeto-resumo"></span><b id="ligar-nome"></b></div>
+        <p class="picker-sub">Ela continua sendo conduzida onde está. Ligada, entra no estado da demanda: rodando conta como em andamento, esperando você conta como sua vez.</p>
+        <fieldset class="ligar-opcoes">
+          <legend class="projeto-rotulo">Demandas abertas do projeto</legend>
+          <div id="ligar-lista" class="ligar-lista"></div>
+          <label class="ligar-opcao">
+            <input id="ligar-nova" type="radio" name="ligar-demanda" value="">
+            <span class="ligar-opcao-texto">
+              <span class="ligar-opcao-titulo">Nova demanda com esta sessão</span>
+              <input id="ligar-titulo" class="livre-input" maxlength="120" aria-label="Título da nova demanda" aria-describedby="ligar-dica">
+              <span id="ligar-dica" class="projeto-resumo">Não abre sessão nova; só cria a demanda e liga esta.</span>
+            </span>
+          </label>
+        </fieldset>
+        <p id="ligar-erro" class="livre-erro" role="alert" hidden></p>
+        <div class="livre-botoes">
+          <button id="ligar-cancelar" class="launch-cancelar" type="button">Cancelar</button>
+          <button id="ligar-ok" class="launch-submit" type="submit">Ligar</button>
+        </div>
+      </form>
+    </div>
+  </dialog>
+
   <!-- Ajustes no Mac / Este aparelho fora dele (#53): ajustes.js diz o título, a ordem dos blocos e se as chaves mudam. -->
   <dialog id="settings" class="picker settings" aria-labelledby="settings-title">
     <div class="picker-card">
PATCH
````

- [ ] **Step 2: Os módulos novos e o CSS**

`projetos-view.js` pede `/api/projetos` (ou a página) a cada render, no máximo um pedido a cada 2 s, e pede os registros uma vez por abertura da página (e em "Tentar de novo"). Tudo vai por `textContent`; nome e ids na URL passam por `encodeURIComponent`. As ações de mudar (Cliente, Esconder, Nova demanda, Concluir, Ligar, Desligar) só aparecem com Abrir sessões ligado; o servidor recusa do mesmo jeito. Enquanto você edita o cliente a página não é redesenhada.

````bash
git apply <<'PATCH'
diff --git a/public/ligar-janela.js b/public/ligar-janela.js
new file mode 100644
index 0000000..911e774
--- /dev/null
+++ b/public/ligar-janela.js
@@ -0,0 +1,66 @@
+// A janela Ligar (quadro Ligar do PR 4): liga uma sessão aberta fora do painel a uma demanda aberta do projeto, ou
+// cria a demanda com ela (sem abrir sessão nova). O servidor confere tudo de novo (src/projetos-rotas.js).
+import { el } from './format.js';
+import { cabecaDeLigar, chipDoEstado } from './projetos.js';
+
+const $ = (id) => document.getElementById(id);
+const NOME = 'ligar-demanda';
+
+function opcaoDaDemanda(d) {
+  const rotulo = el('label', 'ligar-opcao');
+  const radio = el('input');
+  radio.type = 'radio';
+  radio.name = NOME;
+  radio.value = d.id;
+  const texto = el('span', 'ligar-opcao-texto');
+  const { classe, texto: estado } = chipDoEstado(d.estado, d.entregaNova);
+  texto.append(el('span', 'ligar-opcao-titulo', d.titulo), el('span', `projeto-chip ${classe}`, estado));
+  rotulo.append(radio, texto);
+  return rotulo;
+}
+
+export function createLigar({ api }) {
+  const dialog = $('ligar');
+  const form = $('ligar-form');
+  const lista = $('ligar-lista');
+  const nova = $('ligar-nova');
+  const titulo = $('ligar-titulo');
+  const erro = $('ligar-erro');
+  const ok = $('ligar-ok');
+  let atual = null;
+
+  const mostrarErro = (texto) => { erro.textContent = texto; erro.hidden = !texto; };
+  titulo.addEventListener('input', () => { nova.checked = true; });
+  $('ligar-cancelar').addEventListener('click', () => dialog.close());
+
+  form.addEventListener('submit', async (event) => {
+    event.preventDefault();
+    if (!atual) return;
+    const escolhida = form.querySelector(`input[name="${NOME}"]:checked`);
+    const corpo = escolhida === nova ? { nova: { titulo: titulo.value.trim() } } : { demandaId: escolhida?.value };
+    ok.disabled = true;
+    try {
+      await api.post(`/api/ligacoes/${encodeURIComponent(atual.sessao.id)}`, corpo);
+      dialog.close();
+      atual.aoLigar();
+    } catch (error) {
+      mostrarErro(`Não deu para ligar: ${error.message}.`);
+    } finally {
+      ok.disabled = false;
+    }
+  });
+
+  return {
+    /** sessao: a da página do projeto; demandas: as abertas do projeto; aoLigar: recarrega a página. */
+    open({ sessao, projeto, demandas, aoLigar }) {
+      atual = { sessao, aoLigar };
+      $('ligar-cabeca').textContent = cabecaDeLigar(sessao, projeto);
+      $('ligar-nome').textContent = sessao.nome;
+      lista.replaceChildren(...demandas.map(opcaoDaDemanda));
+      titulo.value = sessao.nome;
+      (lista.querySelector('input') ?? nova).checked = true;
+      mostrarErro('');
+      if (!dialog.open) dialog.showModal();
+    },
+  };
+}
diff --git a/public/projetos-view.js b/public/projetos-view.js
new file mode 100644
index 0000000..83c0bf5
--- /dev/null
+++ b/public/projetos-view.js
@@ -0,0 +1,353 @@
+// A visão Projetos (spec do PR 4): a lista por cliente e a página do projeto (#/projeto/<nome>). Camada de DOM sobre
+// projetos.js, que diz os textos. Os dados vêm de /api/projetos e chegam de novo a cada snapshot, no máximo um
+// pedido a cada 2 s; os registros do log-job vêm à parte, uma vez por abertura da página (ou em "Tentar de novo").
+import { el } from './format.js';
+import { rotaDaDemanda } from './modos.js';
+import {
+  avisoDosRegistros, chipDoEstado, chipsDaSessao, contaDoProjeto, linhaCurtaDoProjeto, metaDaDemanda, metaDaSessao,
+  nomeDoGrupo, quandoFoi, resumoDaLista, resumoDasSessoes, rotaDoProjeto, subtituloDoGrupo,
+} from './projetos.js';
+
+const ESPERA_MS = 2000;
+const VOLTAR = '#/projetos';
+const resumoDasDemandas = (n) => (n ? `${n} ${n === 1 ? 'aberta' : 'abertas'}` : 'nenhuma aberta');
+const rotaDoProjetoNaApi = (nome, resto = '') => `/api/projetos/${encodeURIComponent(nome)}${resto}`;
+
+/** Partes de texto ({texto, forte} ou {codigo}) num nó. */
+function partes(no, lista) {
+  no.append(...lista.map((p) => {
+    if (p.codigo) return el('code', '', p.codigo);
+    return p.forte ? el('b', '', p.texto) : document.createTextNode(p.texto);
+  }));
+  return no;
+}
+
+function chip({ classe, texto }) {
+  const no = el('span', `projeto-chip ${classe}`, texto);
+  if (classe === 'vez') no.prepend(el('i'));
+  return no;
+}
+
+function botao(texto, classe, aoClicar) {
+  const no = el('button', `projeto-botao ${classe ?? ''}`.trim(), texto);
+  no.type = 'button';
+  no.addEventListener('click', aoClicar);
+  return no;
+}
+
+function link(texto, classe, href) {
+  const no = el('a', classe, texto);
+  no.href = href;
+  return no;
+}
+
+function secao(classe, titulo, resumo) {
+  const no = el('section', classe);
+  const cabeca = el('div', 'projeto-secao-cabeca');
+  cabeca.append(el('h2', 'projeto-rotulo', titulo));
+  if (resumo) cabeca.append(el('span', 'projeto-resumo', resumo));
+  no.append(cabeca);
+  return no;
+}
+
+/**
+ * @param {{ raiz: HTMLElement, api: object, features: () => object, agora: () => number,
+ *   aoNova: (projeto: string) => void, aoLigar: (pedido: object) => void }} opcoes
+ *   aoNova abre a Nova demanda com o projeto marcado; aoLigar abre a janela Ligar (ligar-janela.js).
+ */
+export function createProjetosView({ raiz, api, features, agora, aoNova, aoLigar }) {
+  let nome = null;
+  let dados = null;
+  let falha = null;
+  let registros = null;
+  let mostrarEscondidos = false;
+  let editando = false;
+  let aviso = '';
+  let pedido = 0;
+  let ultimo = 0;
+  let espera = null;
+  const pode = () => Boolean(features().launch);
+
+  async function carregar() {
+    espera = null;
+    ultimo = Date.now();
+    const vez = ++pedido;
+    const alvo = nome;
+    try {
+      const resposta = await api.get(alvo ? rotaDoProjetoNaApi(alvo) : `/api/projetos${mostrarEscondidos ? '?escondidos=1' : ''}`);
+      if (vez !== pedido) return;
+      dados = resposta;
+      falha = null;
+    } catch (error) {
+      if (vez !== pedido) return;
+      dados = null;
+      falha = error;
+    }
+    if (!editando) pintar();
+  }
+
+  /** No máximo um pedido a cada ESPERA_MS: cada snapshot pede, e eles chegam várias vezes por segundo. */
+  function pedir() {
+    if (espera) return;
+    espera = setTimeout(carregar, Math.max(0, ESPERA_MS - (Date.now() - ultimo)));
+  }
+
+  async function carregarRegistros() {
+    const alvo = nome;
+    registros = null;
+    try {
+      const resposta = await api.get(rotaDoProjetoNaApi(alvo, '/registros'));
+      if (alvo === nome) registros = resposta;
+    } catch (error) {
+      if (alvo === nome) registros = { erro: 'fora do ar', detalhe: error.message };
+    }
+    if (alvo === nome && !editando) pintar();
+  }
+
+  /** Uma ação que muda algo: o erro aparece no alto da página; depois os dados vêm de novo. */
+  async function agir(botaoUsado, caminho, corpo) {
+    botaoUsado.disabled = true;
+    try {
+      await api.post(caminho, corpo);
+      aviso = '';
+    } catch (error) {
+      aviso = `Não deu: ${error.message}.`;
+    }
+    await carregar();
+  }
+
+  // ---------- lista ----------
+
+  function linhaDoProjeto(p) {
+    const linha = link('', 'projeto-linha', rotaDoProjeto(p.nome));
+    const conta = contaDoProjeto(p);
+    const texto = partes(el('span', 'projeto-conta'), conta.demandas);
+    if (conta.rodando) {
+      texto.append(' · ');
+      const vivo = partes(el('span', p.rodando ? 'projeto-vivo' : ''), conta.rodando);
+      if (p.rodando) vivo.prepend(el('i'));
+      texto.append(vivo);
+    }
+    linha.append(
+      el('span', 'projeto-nome', p.nome),
+      p.suaVez ? chip({ classe: 'vez', texto: 'Sua vez' }) : el('span', 'projeto-sem-vez'),
+      texto,
+      el('span', 'projeto-curta', linhaCurtaDoProjeto(p, agora())),
+      el('span', 'projeto-quando', quandoFoi(p.ultimaAtividade, agora())),
+    );
+    if (p.suaVez) linha.setAttribute('aria-label', `${p.nome}, sua vez`);
+    if (p.escondido) linha.classList.add('escondido');
+    return linha;
+  }
+
+  function grupoDaLista(grupo, indice) {
+    const no = el('section', `projetos-grupo${grupo.cliente ? '' : ' sem-cliente'}`);
+    const titulo = el('h2', '', nomeDoGrupo(grupo.cliente));
+    titulo.id = `projetos-grupo-${indice}`;
+    titulo.append(el('span', '', subtituloDoGrupo(grupo)));
+    no.setAttribute('aria-labelledby', titulo.id);
+    no.append(titulo, ...grupo.projetos.map(linhaDoProjeto));
+    return no;
+  }
+
+  function pintarLista({ grupos, escondidos }) {
+    const cabeca = el('header', 'projetos-cabeca');
+    cabeca.append(partes(el('p', 'projetos-resumo'), resumoDaLista(grupos).flatMap((p, i) => (i ? [{ texto: ' · ' }, p] : [p]))));
+    if (escondidos || mostrarEscondidos) {
+      const caixa = el('label', 'projetos-escondidos');
+      const marca = el('input');
+      marca.type = 'checkbox';
+      marca.checked = mostrarEscondidos;
+      marca.addEventListener('change', () => { mostrarEscondidos = marca.checked; carregar(); });
+      caixa.append(marca, 'Mostrar escondidos ', el('span', '', `(${escondidos})`));
+      cabeca.append(caixa);
+    }
+    const corpo = grupos.length
+      ? grupos.map(grupoDaLista)
+      : [el('p', 'projetos-vazio', 'Nenhum projeto ainda. Eles aparecem quando uma sessão abre numa pasta de projeto.')];
+    raiz.replaceChildren(cabeca, ...corpo);
+  }
+
+  // ---------- página ----------
+
+  function campoDoCliente(projeto) {
+    const forma = el('form', 'projeto-cliente-forma');
+    const campo = el('input', 'projeto-cliente-campo');
+    campo.value = projeto.cliente ?? '';
+    campo.maxLength = 60;
+    campo.setAttribute('aria-label', 'Cliente do projeto (vazio tira o cliente)');
+    const fechar = () => { editando = false; pintar(); };
+    forma.addEventListener('submit', (event) => {
+      event.preventDefault();
+      editando = false;
+      agir(campo, rotaDoProjetoNaApi(projeto.nome), { cliente: campo.value.trim() || null });
+    });
+    campo.addEventListener('keydown', (event) => { if (event.key === 'Escape') { event.preventDefault(); fechar(); } });
+    campo.addEventListener('blur', () => { if (editando) fechar(); });
+    forma.append(campo);
+    queueMicrotask(() => campo.focus());
+    return forma;
+  }
+
+  function linhaDoCliente(projeto) {
+    const linha = el('div', 'projeto-cliente', 'Cliente ');
+    if (editando) linha.append(campoDoCliente(projeto));
+    else if (!pode()) linha.append(el('b', '', projeto.cliente ?? 'sem cliente'));
+    else {
+      const mudar = botao(projeto.cliente ?? 'escolher', 'projeto-cliente-botao', () => { editando = true; pintar(); });
+      mudar.setAttribute('aria-label', `Mudar o cliente (agora: ${projeto.cliente ?? 'sem cliente'})`);
+      linha.append(mudar);
+    }
+    return linha;
+  }
+
+  function cabecaDaPagina(projeto) {
+    const cabeca = el('header', 'projeto-cabeca');
+    const voltar = link('', 'projeto-voltar', VOLTAR);
+    voltar.setAttribute('aria-label', 'Voltar aos Projetos');
+    voltar.textContent = '‹';
+    const nomes = el('div', 'projeto-nomes');
+    nomes.append(linhaDoCliente(projeto), el('h1', 'projeto-titulo', projeto.nome));
+    const esquerda = el('div', 'projeto-cabeca-esquerda');
+    esquerda.append(voltar, nomes);
+    cabeca.append(esquerda);
+    if (pode()) {
+      const acoes = el('div', 'projeto-acoes');
+      const esconder = botao(projeto.escondido ? 'Mostrar na lista' : 'Esconder', '', (e) => agir(e.currentTarget, rotaDoProjetoNaApi(projeto.nome), { escondido: !projeto.escondido }));
+      acoes.append(esconder, botao('Nova demanda', 'laranja', () => aoNova(projeto.nome)));
+      cabeca.append(acoes);
+    }
+    return cabeca;
+  }
+
+  function itemDaSessao(s, projeto, abertas) {
+    const item = el('div', 'projeto-item');
+    const texto = el('div', 'projeto-item-texto');
+    const meta = el('div', 'projeto-meta');
+    meta.append(...chipsDaSessao(s).map(chip), metaDaSessao(s));
+    if (s.deFora && s.demanda) meta.append(' ', el('b', '', s.demanda.titulo));
+    texto.append(link(s.nome, 'projeto-item-titulo', `#sessao=${encodeURIComponent(s.id)}`), meta);
+    item.append(texto);
+    if (!s.deFora) item.append(link('Abrir', 'projeto-botao', `#sessao=${encodeURIComponent(s.id)}`));
+    else if (pode() && s.demanda) item.append(botao('Desligar', '', (e) => agir(e.currentTarget, `/api/ligacoes/${encodeURIComponent(s.id)}/desligar`)));
+    else if (pode()) item.append(botao('Ligar a uma demanda', 'laranja', () => aoLigar({ sessao: s, projeto: projeto.nome, demandas: abertas, aoLigar: carregar })));
+    return item;
+  }
+
+  function itemDaDemanda(d) {
+    const item = el('div', `projeto-item${d.estado?.estado === 'sua-vez' ? ' vez' : ''}`);
+    const texto = el('div', 'projeto-item-texto');
+    const viva = d.sessoes.find((s) => s.viva) ?? d.sessoes[0];
+    texto.append(viva ? link(d.titulo, 'projeto-item-titulo', `#sessao=${encodeURIComponent(viva.id)}`) : el('span', 'projeto-item-titulo', d.titulo));
+    const meta = el('div', 'projeto-meta');
+    meta.append(chip(chipDoEstado(d.estado, d.entregaNova)), metaDaDemanda(d, agora()));
+    texto.append(meta);
+    item.append(texto);
+    if (pode()) item.append(botao('Concluir', 'verde', (e) => agir(e.currentTarget, rotaDaDemanda(d.id, 'concluir'))));
+    return item;
+  }
+
+  function concluidas({ concluidas: lista, totalConcluidas }) {
+    if (!totalConcluidas) return [];
+    const caixa = el('details', 'projeto-concluidas');
+    const resumo = el('summary', '', 'Concluídas ');
+    resumo.append(el('span', 'projeto-resumo', `${totalConcluidas} · mostra as 20 mais novas`));
+    caixa.append(resumo, ...lista.map((d) => {
+      const linha = el('div', 'projeto-concluida', d.titulo);
+      linha.append(el('span', 'projeto-resumo', ` · concluída ${quandoFoi(d.concluidaEm, agora())}`));
+      return linha;
+    }));
+    return [caixa];
+  }
+
+  function blocoDosRegistros() {
+    const bloco = secao('projeto-lado', 'Últimos registros', 'do log-job');
+    if (!registros) {
+      bloco.append(el('p', 'projeto-resumo', 'Carregando…'));
+      return bloco;
+    }
+    if (registros.erro) {
+      const { partes: texto, tentar } = avisoDosRegistros(registros.erro);
+      const caixa = partes(el('p', 'projeto-registros-aviso'), texto);
+      caixa.setAttribute('role', 'status');
+      bloco.append(caixa);
+      if (tentar) bloco.append(botao('Tentar de novo', '', () => { carregarRegistros(); pintar(); }));
+      return bloco;
+    }
+    if (!registros.registros.length) bloco.append(el('p', 'projeto-resumo', 'Nenhum registro deste projeto no log-job.'));
+    bloco.append(...registros.registros.map((r) => {
+      const linha = el('div', 'projeto-registro');
+      const meta = el('span', 'projeto-resumo', `${r.machine ?? '?'} · `);
+      if (r.branch) meta.append(el('code', '', r.branch), ' · ');
+      meta.append(quandoFoi(r.loggedAt, agora()));
+      linha.append(el('span', '', r.description), meta);
+      return linha;
+    }), el('span', 'projeto-nota', 'Mostra os 20 mais novos.'));
+    return bloco;
+  }
+
+  function blocoDasPastas(pastas) {
+    const bloco = secao('projeto-lado', 'Pastas por máquina');
+    if (!pastas.length) bloco.append(el('p', 'projeto-resumo', 'Nenhuma pasta deste projeto numa máquina ligada.'));
+    bloco.append(...pastas.map((p) => {
+      const linha = el('div', 'projeto-pasta');
+      linha.append(el('b', '', p.maquina), el('code', '', p.caminho));
+      return linha;
+    }), el('p', 'projeto-nota', 'A Nova demanda abre numa destas pastas; a máquina sugerida sai da escolha.'));
+    return bloco;
+  }
+
+  function pintarPagina({ projeto, sessoes, demandas, pastas }) {
+    const principal = el('div', 'projeto-principal');
+    const blocoSessoes = secao('projeto-vidro', 'Sessões abertas', resumoDasSessoes(sessoes));
+    blocoSessoes.append(...sessoes.map((s) => itemDaSessao(s, projeto, demandas.abertas)));
+    if (!sessoes.length) blocoSessoes.append(el('p', 'projeto-resumo', 'Nenhuma sessão aberta neste projeto.'));
+    const blocoDemandas = secao('projeto-vidro', 'Demandas', resumoDasDemandas(demandas.abertas.length));
+    blocoDemandas.append(...demandas.abertas.map(itemDaDemanda), ...concluidas(demandas));
+    principal.append(blocoSessoes, blocoDemandas);
+    const lado = el('aside', 'projeto-aside');
+    lado.append(blocoDasPastas(pastas), blocoDosRegistros());
+    const corpo = el('div', 'projeto-corpo');
+    corpo.append(principal, lado);
+    const alerta = el('p', 'projeto-alerta', aviso);
+    alerta.setAttribute('role', 'alert');
+    alerta.hidden = !aviso;
+    raiz.replaceChildren(cabecaDaPagina(projeto), alerta, corpo);
+  }
+
+  function pintarFalha() {
+    const texto = falha.status === 404 ? `O projeto "${nome}" não existe (ou mudou de nome).` : `Não consegui ler os projetos (${falha.message}).`;
+    const caixa = el('div', 'projetos-vazio');
+    caixa.append(el('p', '', texto));
+    if (nome) caixa.append(link('Voltar aos Projetos', 'projeto-botao', VOLTAR));
+    raiz.replaceChildren(caixa);
+  }
+
+  function pintar() {
+    raiz.dataset.pagina = nome ? 'projeto' : 'lista';
+    if (falha) return pintarFalha();
+    if (!dados) return raiz.replaceChildren(el('p', 'projetos-vazio', 'Carregando…'));
+    return nome ? pintarPagina(dados) : pintarLista(dados);
+  }
+
+  return {
+    /** Cada render (snapshot novo): pede os dados de novo, sem pressa. */
+    desenhar() {
+      if (!dados && !falha) pintar();
+      pedir();
+    },
+    /** null abre a lista; um nome abre a página (e os registros dela). */
+    abrir(novo) {
+      if (novo === nome && (dados || falha)) return;
+      nome = novo;
+      dados = null;
+      falha = null;
+      aviso = '';
+      editando = false;
+      pintar();
+      carregar();
+      if (nome) carregarRegistros();
+    },
+    aberto: () => nome,
+  };
+}
diff --git a/public/projetos.css b/public/projetos.css
new file mode 100644
index 0000000..63bf818
--- /dev/null
+++ b/public/projetos.css
@@ -0,0 +1,159 @@
+/*
+ * Visão Projetos (PR 4, quadros Projetos, Projeto, Ligar, CelularLista e CelularProjeto): a lista por cliente, a página
+ * do projeto e a janela Ligar. Cores de estado da casa: vez = esperando, anda = rodando, entregue = terminou.
+ */
+.projetos {
+  display: flex; flex-direction: column; gap: var(--cb-esp-6); width: 100%; max-width: 1180px; margin: 0 auto;
+  color: var(--cb-tinta); font-family: var(--cb-fonte-texto);
+  /* A lista estreita (celular, ou ao lado do detalhe) vira a linha curta do CelularLista. */
+  container-type: inline-size;
+}
+.projetos[hidden] { display: none; }
+.projetos[data-pagina='lista'] { max-width: 1040px; }
+
+/* ---------- chips ---------- */
+.projeto-chip {
+  display: inline-flex; align-items: center; gap: 6px; height: 24px; padding: 0 10px;
+  border: 1px solid var(--cb-linha-forte); border-radius: var(--cb-raio-pilula);
+  color: var(--cb-tinta-suave); font-size: var(--cb-letra-p); font-weight: 600; white-space: nowrap;
+}
+.projeto-chip i { width: 7px; height: 7px; border-radius: var(--cb-raio-pilula); background: var(--cb-esperando); }
+.projeto-chip.vez { border-color: var(--cb-esperando); color: var(--cb-esperando-texto); background: color-mix(in srgb, var(--cb-esperando) 16%, transparent); }
+.projeto-chip.anda { border-color: var(--cb-rodando); color: var(--cb-rodando-texto); }
+.projeto-chip.entregue { border-color: var(--cb-terminou); color: var(--cb-terminou-texto); }
+.projeto-chip.fora { border-style: dashed; font-weight: 500; }
+
+/* ---------- lista ---------- */
+.projetos-cabeca { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--cb-esp-4); }
+.projetos-resumo { margin: 0; color: var(--cb-tinta-suave); font-size: var(--cb-letra-m); }
+.projetos-resumo b { color: var(--cb-esperando-texto); font-weight: 600; }
+.projetos-escondidos {
+  display: flex; align-items: center; gap: var(--cb-esp-2); min-height: 44px; padding: 0 var(--cb-esp-4);
+  border: var(--cb-vidro-borda); border-radius: var(--cb-raio-pilula); color: var(--cb-tinta-suave); cursor: pointer;
+}
+.projetos-escondidos input { accent-color: var(--cb-marca); }
+.projetos-escondidos span { color: var(--cb-tinta-rotulo); }
+.projetos-grupo {
+  padding: var(--cb-esp-4) var(--cb-esp-2) var(--cb-esp-2); border: var(--cb-vidro-borda); border-radius: var(--cb-raio-xg);
+  background: var(--cb-vidro-fundo); box-shadow: var(--cb-vidro-brilho);
+}
+.projetos-grupo.sem-cliente { border-style: dashed; background: transparent; box-shadow: none; }
+.projetos-grupo h2 {
+  display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px var(--cb-esp-2); margin: 0 0 var(--cb-esp-1); padding: 0 var(--cb-esp-5);
+  color: var(--cb-tinta-rotulo); font-size: var(--cb-letra-p); font-weight: 600; letter-spacing: 0.05em; text-transform: uppercase;
+}
+.projetos-grupo h2 span { color: var(--cb-tinta-apagada); font-weight: 400; letter-spacing: 0; text-transform: none; }
+.projeto-linha {
+  display: grid; grid-template-columns: minmax(0, 1fr) auto auto 112px; align-items: center; gap: var(--cb-esp-4);
+  min-height: 64px; padding: var(--cb-esp-3) var(--cb-esp-5); border: 1px solid transparent; border-radius: var(--cb-raio-g);
+  color: var(--cb-tinta); text-decoration: none;
+}
+.projeto-linha:hover { border-color: var(--cb-linha-forte); background: color-mix(in srgb, var(--cb-tinta) 7%, transparent); }
+.projeto-linha:focus-visible { outline: 2px solid var(--cb-marca); outline-offset: 2px; }
+.projeto-linha.escondido .projeto-nome { color: var(--cb-tinta-apagada); }
+.projeto-nome { overflow: hidden; color: var(--cb-tinta-forte); font-size: var(--cb-letra-g); font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
+.projeto-conta { color: var(--cb-tinta-suave); font-size: var(--cb-letra); white-space: nowrap; }
+.projeto-conta b { color: var(--cb-tinta); font-weight: 600; }
+.projeto-vivo { display: inline-flex; align-items: center; gap: 6px; }
+.projeto-vivo i { width: 7px; height: 7px; border-radius: var(--cb-raio-pilula); background: var(--cb-rodando); }
+.projeto-quando { color: var(--cb-tinta-dim); font-size: var(--cb-letra-p); text-align: right; white-space: nowrap; }
+.projeto-curta { display: none; }
+.projetos-vazio { margin: var(--cb-esp-8) auto; color: var(--cb-tinta-suave); text-align: center; }
+
+/* ---------- página ---------- */
+.projeto-cabeca { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--cb-esp-4); }
+.projeto-cabeca-esquerda { display: flex; align-items: center; gap: var(--cb-esp-3); min-width: 0; }
+.projeto-voltar {
+  display: grid; flex: none; place-items: center; width: 44px; height: 44px; border: var(--cb-vidro-borda);
+  border-radius: var(--cb-raio-pilula); color: var(--cb-tinta-suave); font-size: 22px; text-decoration: none;
+}
+.projeto-nomes { min-width: 0; }
+.projeto-cliente { display: flex; align-items: center; gap: var(--cb-esp-2); color: var(--cb-tinta-dim); font-size: var(--cb-letra); }
+.projeto-cliente b { color: var(--cb-tinta); }
+.projeto-cliente-botao {
+  min-height: 28px; padding: 0 var(--cb-esp-2); border: 1px dashed var(--cb-linha-forte); border-radius: var(--cb-raio-item);
+  background: transparent; color: var(--cb-tinta); font: 600 var(--cb-letra) var(--cb-fonte-texto); cursor: text;
+}
+.projeto-cliente-campo {
+  min-height: 32px; padding: 0 var(--cb-esp-2); border: 1px solid var(--cb-linha-forte); border-radius: var(--cb-raio-item);
+  background: var(--cb-codigo-fundo); color: var(--cb-tinta-forte); font: inherit;
+}
+.projeto-titulo { margin: 4px 0 0; overflow-wrap: anywhere; color: var(--cb-tinta-forte); font: 600 var(--cb-letra-titulo) var(--cb-fonte-titulo); }
+.projeto-acoes { display: flex; flex-wrap: wrap; gap: var(--cb-esp-2); }
+.projeto-botao {
+  display: inline-flex; align-items: center; min-height: 44px; padding: 0 var(--cb-esp-4); border: 1px solid var(--cb-linha-forte);
+  border-radius: var(--cb-raio-pilula); background: transparent; color: var(--cb-tinta); font: 400 var(--cb-letra) var(--cb-fonte-texto);
+  text-decoration: none; white-space: nowrap; cursor: pointer;
+}
+.projeto-botao:hover { background: color-mix(in srgb, var(--cb-tinta) 8%, transparent); }
+.projeto-botao:focus-visible, .projeto-cliente-botao:focus-visible { outline: 2px solid var(--cb-marca); outline-offset: 2px; }
+.projeto-botao:disabled { opacity: 0.5; cursor: progress; }
+.projeto-botao.verde { border-color: var(--cb-parada); color: var(--cb-parada-texto); }
+.projeto-botao.laranja { border: 0; background: var(--cb-marca); color: var(--cb-tinta-sobre-claro); font-weight: 700; }
+.projeto-alerta {
+  margin: 0; padding: var(--cb-esp-3) var(--cb-esp-4); border: 1px solid var(--cb-erro); border-radius: var(--cb-raio-g);
+  color: var(--cb-erro-texto); font-size: var(--cb-letra);
+}
+.projeto-corpo { display: flex; flex-wrap: wrap; align-items: flex-start; gap: var(--cb-esp-5); }
+.projeto-principal { display: flex; flex: 999 1 600px; flex-direction: column; gap: var(--cb-esp-5); min-width: 0; }
+.projeto-aside { display: flex; flex: 1 1 320px; flex-direction: column; gap: var(--cb-esp-5); min-width: 0; }
+.projeto-vidro, .projeto-lado { display: flex; flex-direction: column; gap: var(--cb-esp-2); padding: var(--cb-esp-5); }
+.projeto-vidro { border: var(--cb-vidro-borda); border-radius: var(--cb-raio-xg); background: var(--cb-vidro-fundo); box-shadow: var(--cb-vidro-brilho); }
+.projeto-lado { border: 1px solid var(--cb-linha); border-radius: var(--cb-raio-g); background: color-mix(in srgb, var(--cb-tinta) 5%, transparent); }
+.projeto-secao-cabeca { display: flex; align-items: baseline; justify-content: space-between; gap: var(--cb-esp-2); }
+.projeto-rotulo { margin: 0; padding: 0; color: var(--cb-tinta-rotulo); font-size: var(--cb-letra-p); font-weight: 600; letter-spacing: 0.05em; text-transform: uppercase; }
+.projeto-resumo { color: var(--cb-tinta-dim); font-size: var(--cb-letra-p); }
+.projeto-nota { margin: 0; color: var(--cb-tinta-apagada); font-size: var(--cb-letra-p); }
+.projeto-item {
+  display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: var(--cb-esp-3);
+  padding: var(--cb-esp-3) var(--cb-esp-4); border: 1px solid var(--cb-linha); border-radius: var(--cb-raio-g);
+  background: color-mix(in srgb, var(--cb-codigo-fundo) 35%, transparent);
+}
+.projeto-item.vez { border-color: color-mix(in srgb, var(--cb-esperando) 35%, transparent); }
+.projeto-item-texto { min-width: 0; }
+.projeto-item-titulo { color: var(--cb-tinta-forte); font-size: var(--cb-letra-nome); font-weight: 600; text-decoration: none; overflow-wrap: anywhere; }
+a.projeto-item-titulo:hover { text-decoration: underline; }
+.projeto-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 6px var(--cb-esp-2); margin-top: 4px; color: var(--cb-tinta-dim); font-size: var(--cb-letra-p); }
+.projeto-meta b { color: var(--cb-tinta); font-weight: 500; }
+.projeto-concluidas { border: 1px solid var(--cb-linha); border-radius: var(--cb-raio-g); }
+.projeto-concluidas summary { display: flex; align-items: center; justify-content: space-between; min-height: 48px; padding: 0 var(--cb-esp-4); color: var(--cb-tinta-suave); cursor: pointer; }
+.projeto-concluida { padding: var(--cb-esp-2) var(--cb-esp-4); border-top: 1px solid var(--cb-linha); }
+.projeto-pasta { display: flex; flex-direction: column; gap: 2px; }
+.projeto-pasta code, .projeto-registro code { color: var(--cb-tinta-suave); font: var(--cb-letra-p) var(--cb-fonte-codigo); word-break: break-all; }
+.projeto-registro { display: flex; flex-direction: column; gap: 3px; padding: var(--cb-esp-2) 0; border-top: 1px solid var(--cb-linha); }
+.projeto-registros-aviso { margin: 0; color: var(--cb-tinta-suave); font-size: var(--cb-letra); line-height: 1.45; }
+
+/* ---------- janela Ligar ---------- */
+.ligar-form { display: flex; flex-direction: column; gap: var(--cb-esp-4); font-family: var(--cb-fonte-texto); }
+.ligar-sessao { display: flex; flex-direction: column; gap: 2px; padding: var(--cb-esp-3) var(--cb-esp-4); border: 1px dashed var(--cb-linha-forte); border-radius: var(--cb-raio-g); }
+.ligar-opcoes { display: flex; flex-direction: column; gap: var(--cb-esp-2); margin: 0; padding: 0; border: 0; }
+.ligar-lista { display: contents; }
+.ligar-opcao {
+  display: flex; align-items: flex-start; gap: var(--cb-esp-3); min-height: 56px; padding: var(--cb-esp-3) var(--cb-esp-4);
+  border: 1px solid var(--cb-linha-forte); border-radius: var(--cb-raio-g); cursor: pointer;
+}
+.ligar-opcao:has(input[type='radio']:checked) { border-color: var(--cb-marca); background: color-mix(in srgb, var(--cb-marca) 8%, transparent); }
+.ligar-opcao input[type='radio'] { flex: none; margin-top: 3px; accent-color: var(--cb-marca); }
+.ligar-opcao-texto { display: flex; flex: 1; flex-direction: column; align-items: flex-start; gap: 6px; }
+.ligar-opcao-texto .livre-input { width: 100%; min-height: 44px; box-sizing: border-box; font: inherit; }
+.ligar-opcao-titulo { font-size: var(--cb-letra-nome); font-weight: 600; }
+
+/* ---------- lista estreita (CelularLista) ---------- */
+@container (max-width: 640px) {
+  .projeto-linha { grid-template-columns: minmax(0, 1fr) auto; grid-template-areas: 'nome vez' 'curta vez'; gap: 2px var(--cb-esp-3); min-height: 56px; padding: var(--cb-esp-2) var(--cb-esp-3); }
+  .projeto-linha .projeto-nome { grid-area: nome; font-size: var(--cb-letra-nome); }
+  .projeto-linha .projeto-curta { display: block; grid-area: curta; color: var(--cb-tinta-dim); font-size: var(--cb-letra-p); }
+  .projeto-linha > .projeto-chip { grid-area: vez; width: 10px; height: 10px; padding: 0; border: 0; overflow: hidden; background: var(--cb-esperando); font-size: 0; }
+  .projeto-linha > .projeto-chip i { display: none; }
+  .projeto-linha :is(.projeto-conta, .projeto-quando, .projeto-sem-vez) { display: none; }
+}
+
+/* ---------- celular (CelularProjeto) ---------- */
+@media (max-width: 720px) {
+  .projetos { gap: var(--cb-esp-4); }
+  .projeto-titulo { font-size: var(--cb-letra-g); }
+  .projeto-acoes { width: 100%; }
+  .projeto-acoes .laranja { flex: 1; justify-content: center; }
+  .projeto-item { grid-template-columns: minmax(0, 1fr); }
+  .projeto-vidro, .projeto-lado { padding: var(--cb-esp-4); }
+}
PATCH
````

- [ ] **Step 3: Menu, barra, app e Nova demanda**

O `app.js` liga a tela `projetos`, abre a página por `#/projeto/<nome>` (no `hashchange` e ao carregar), tira o endereço ao trocar de visão e manda a Nova demanda da página com o projeto (`launcher.open({ projeto })`, que marca o projeto com `projetoDePartida`). A barra perde o botão redondo: Nova vira item comum, e o `titulo` vai em `aria-label` e `title`.

````bash
git apply <<'PATCH'
diff --git a/public/app.js b/public/app.js
index 793f986..eb38d5a 100644
--- a/public/app.js
+++ b/public/app.js
@@ -22,6 +22,9 @@ import { buildTree } from './orbit.js';
 import { createOrbit } from './orbit-view.js';
 import { createLinhaFamilia } from './linha-familia-view.js';
 import { createFamiliaFolha } from './familia-folha.js';
+import { createProjetosView } from './projetos-view.js';
+import { createLigar } from './ligar-janela.js';
+import { projetoDoEndereco } from './projetos.js';
 import { pintarSituacao, sessionFromHash } from './format.js';
 import { esquecerPreferenciasAntigas, readPref, writePref } from './prefs.js';
 import { MIDIA_DO_CELULAR, VISOES, VISAO_INICIAL, menuGuardado, menuNoTrilho, rodapeDoMenu, telaDaVisao, visaoInicial, visaoNoCelular } from './navegacao.js';
@@ -153,6 +156,9 @@ function escolherVisao(visao) {
   writePref(VISAO_KEY, visao);
   menu.marcar(visao);
   barra.marcar(visao);
+  // A página de um projeto é endereço (#/projeto/<nome>): sair da visão tira o endereço; entrar abre o que ele diz.
+  if (visao === 'projetos') projetos.abrir(projetoDoEndereco(location.hash));
+  else if (projetoDoEndereco(location.hash)) history.replaceState(null, '', location.pathname + location.search);
   render();
 }
 const menu = createMenu({
@@ -279,11 +285,22 @@ function renderAgora() {
  * (opcional) roda quando outra tela entra. Para ligar uma visão nova: ponha a raiz no
  * index.html, a entrada aqui com o mesmo nome e troque o `tela` da visão em navegacao.js.
  */
+const ligar = createLigar({ api });
+const projetos = createProjetosView({
+  raiz: $('projetos'),
+  api,
+  features: () => snapshot.features ?? {},
+  agora: serverNow,
+  aoNova: (projeto) => launcher.open({ projeto }),
+  aoLigar: (pedido) => ligar.open(pedido),
+});
+
 const TELAS = {
   quadros: { raiz: ui.grid, desenhar: renderGrid },
   agora: { raiz: ui.agora, desenhar: renderAgora },
   mapa: { raiz: ui.orbit, desenhar: renderMap, sair: () => orbit?.pause() },
   familias: { raiz: $('familias'), desenhar: () => linhaFamilia.render(shown) },
+  projetos: { raiz: $('projetos'), desenhar: () => projetos.desenhar() },
 };
 
 function render() {
@@ -421,6 +438,13 @@ function openFromHash() {
   detail.open(id, session);
 }
 
+/** #/projeto/<nome> (link do Quadro ou da lista) abre a página; outro endereço com a visão Projetos aberta, a lista. */
+function abrirProjetoDoEndereco() {
+  const nome = projetoDoEndereco(location.hash);
+  if (nome && menu.atual() !== 'projetos') escolherVisao('projetos');
+  else if (menu.atual() === 'projetos') projetos.abrir(nome);
+}
+
 /** Reconexão do SSE: começa em 1 s e dobra até 30 s; volta ao começo quando chega um snapshot. */
 const RETRY_START_MS = 1000;
 const RETRY_MAX_MS = 30_000;
@@ -519,6 +543,8 @@ observaTopo.observe(topbarEl);
 observaTopo.observe(document.documentElement);
 
 window.addEventListener('hashchange', openFromHash);
+window.addEventListener('hashchange', abrirProjetoDoEndereco);
+abrirProjetoDoEndereco();
 setInterval(tick, TICK_MS);
 tick();
 if (token) {
diff --git a/public/barra.js b/public/barra.js
index 6c7d751..1cf1d9b 100644
--- a/public/barra.js
+++ b/public/barra.js
@@ -1,4 +1,4 @@
-// Barra de baixo do celular (quadro "Celular, lista"): Agora, Mapa, Nova demanda, Famílias e Este aparelho.
+// Barra de baixo do celular (quadros "Celular, lista" e CelularLista): Agora, Mapa, Nova, Famílias, Projetos e Aparelho.
 // Camada fina de DOM sobre navegacao.js, que diz os itens e quais aparecem. No celular ela substitui o menu de vidro.
 import { ITENS_DA_BARRA, itensDaBarra } from './navegacao.js';
 
@@ -11,15 +11,14 @@ const ICONES = Object.freeze({
   nova: [['path', { d: 'M12 5v14M5 12h14' }]],
   familias: [['circle', { cx: 5, cy: 12, r: 2.5 }], ['circle', { cx: 19, cy: 6, r: 2.5 }], ['circle', { cx: 19, cy: 18, r: 2.5 }],
     ['path', { d: 'M7.5 12h4l5-5M11.5 12l5 5' }]],
+  projetos: [['path', { d: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z' }]],
   aparelho: [['circle', { cx: 12, cy: 12, r: 3 }],
     ['path', { d: 'M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1' }]],
 });
 
 function icone(nome) {
   const svg = document.createElementNS(SVG, 'svg');
-  const traco = nome === 'nova' ? 2.6 : 2;
-  const lado = nome === 'nova' ? 20 : 19;
-  Object.entries({ width: lado, height: lado, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': traco, 'aria-hidden': 'true' })
+  Object.entries({ width: 19, height: 19, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'aria-hidden': 'true' })
     .forEach(([k, v]) => svg.setAttribute(k, String(v)));
   ICONES[nome].forEach(([tag, attrs]) => {
     const forma = document.createElementNS(SVG, tag);
@@ -29,18 +28,15 @@ function icone(nome) {
   return svg;
 }
 
-/** Um botão da barra: a visão (ícone na pílula e nome embaixo) ou a ação (Nova demanda só com o +). */
+/** Um botão da barra: ícone na pílula e nome curto embaixo; o nome inteiro (titulo) vai ao leitor de tela e à dica. */
 function botaoDoItem(item) {
   const botao = document.createElement('button');
   botao.type = 'button';
   botao.className = 'barra-item';
   botao.dataset.item = item.id;
-  if (item.id === 'nova') {
-    botao.classList.add('barra-nova');
-    botao.setAttribute('aria-label', item.nome);
-    botao.title = item.nome;
-    botao.append(icone(item.id));
-    return botao;
+  if (item.titulo) {
+    botao.setAttribute('aria-label', item.titulo);
+    botao.title = item.titulo;
   }
   if (item.tipo === 'acao') botao.setAttribute('aria-haspopup', 'dialog');
   const pilula = document.createElement('span');
diff --git a/public/celular.css b/public/celular.css
index 6472d75..662cbf1 100644
--- a/public/celular.css
+++ b/public/celular.css
@@ -1,6 +1,6 @@
 /*
- * Celular (#57, quadro "Celular, lista"): até 720 px o menu de vidro sai e a barra de baixo entra, com Agora, Mapa,
- * Nova demanda, Famílias e Este aparelho. O topo vira o cabeçalho da lista (marca, nome da visão, Carga) com os
+ * Celular (#57, quadro "Celular, lista"; PR 4, CelularLista): até 720 px o menu de vidro sai e a barra de baixo entra,
+ * com Agora, Mapa, Nova, Famílias, Projetos e Aparelho. O topo vira o cabeçalho da lista (marca, nome da visão, Carga) com os
  * contadores em quatro colunas embaixo, e o cartão Uso do plano (#55) desce do menu para logo depois dele.
  * O corte de 720 px é o de navegacao.js#MIDIA_DO_CELULAR. Só tokens de tokens.css; alvos de toque de 44 px ou mais.
  */
@@ -152,8 +152,8 @@
     padding: 0 6px;
     list-style: none;
   }
-  /* Os itens têm a largura do nome; em tela muito estreita encolhem e o nome quebra em duas linhas. */
-  .barra-lista > li { flex: 0 1 auto; min-width: 0; }
+  /* Seis itens dividem a barra por igual; o nome curto (navegacao.js#ITENS_DA_BARRA) cabe em 10 px a 375 px. */
+  .barra-lista > li { flex: 1 1 0; min-width: 0; }
   .barra-lista > li[hidden] { display: none; }
 
   .barra-item {
@@ -176,7 +176,6 @@
     -webkit-tap-highlight-color: transparent;
     transition: color var(--cb-rapido) ease;
   }
-  .barra-item:not(.barra-nova) { min-width: 60px; }
   .barra-pilula {
     display: grid;
     place-items: center;
@@ -185,32 +184,16 @@
     border-radius: var(--cb-raio-m);
     transition: background-color var(--cb-rapido) ease, transform var(--cb-rapido) var(--cb-ease-saida);
   }
-  .barra-nome { overflow-wrap: anywhere; }
+  .barra-nome { overflow-wrap: anywhere; font-size: var(--cb-letra-mini); }
   .barra-item[aria-current='page'] { color: var(--cb-tinta-forte); font-weight: 600; }
   .barra-item[aria-current='page'] .barra-pilula { background: color-mix(in srgb, var(--cb-tinta) 90%, transparent); color: var(--cb-ceu); }
   .barra-item:hover { color: var(--cb-tinta-forte); }
   .barra-item:active .barra-pilula { transform: scale(0.92); }
   .barra-item:focus-visible { outline: 2px solid var(--cb-link); outline-offset: 2px; }
 
-  /* Nova demanda: o botão claro no meio, só com o +. */
-  .barra-nova {
-    display: grid;
-    place-items: center;
-    width: 52px;
-    min-height: 0;
-    height: 52px;
-    padding: 0;
-    border-radius: var(--cb-raio-g);
-    background: var(--cb-tinta);
-    color: var(--cb-ceu);
-    box-shadow: 0 8px 20px color-mix(in srgb, var(--cb-tinta) 25%, transparent);
-    transition: transform var(--cb-rapido) var(--cb-ease-saida), background-color var(--cb-rapido) ease;
-  }
-  .barra-nova:hover { background: var(--cb-tinta-forte); color: var(--cb-ceu); }
-  .barra-nova:active { transform: scale(0.94); }
 }
 
 @media (max-width: 720px) and (prefers-reduced-motion: reduce) {
-  .barra-item, .barra-pilula, .barra-nova { transition: none; }
-  .barra-item:active .barra-pilula, .barra-nova:active { transform: none; }
+  .barra-item, .barra-pilula { transition: none; }
+  .barra-item:active .barra-pilula { transform: none; }
 }
diff --git a/public/detail-modo.js b/public/detail-modo.js
index 16f1bff..1889956 100644
--- a/public/detail-modo.js
+++ b/public/detail-modo.js
@@ -6,13 +6,12 @@ import { rotaDaSessao } from './acoes.js';
 import { renderMarkdown } from './markdown.js';
 import {
   DESCRICAO_DO_MODO, PEDIDO_DE_PARTIDA, cabecaDaEntrega, ehLeitura, erroDoLivre, fraseDaFaixa, linhaDaDemanda, mostraFaixa,
-  nomeDoModo, outroModo, pilulaDoEstado, pilulaDoModo, textoDaProposta, textoDoLivre,
+  nomeDoModo, outroModo, pilulaDoEstado, pilulaDoModo, rotaDaDemanda, textoDaProposta, textoDoLivre,
 } from './modos.js';
 
 const $ = (id) => document.getElementById(id);
 /** A mesma largura do detail.js: daqui para baixo o detalhe é a folha do celular (pílula curta, entrega fechada). */
 const LARGA = '(min-width: 900px)';
-const rotaDaDemanda = (id, acao) => `/api/demandas/${encodeURIComponent(id)}/${acao}`;
 const partesEmNos = (partes) => partes.map(({ texto, forte }) => (forte ? el('strong', '', texto) : document.createTextNode(texto)));
 
 /**
diff --git a/public/menu.js b/public/menu.js
index 136b531..06b8771 100644
--- a/public/menu.js
+++ b/public/menu.js
@@ -12,6 +12,7 @@ const ICONES = Object.freeze({
   mapa: [['circle', { cx: 12, cy: 12, r: 3 }], ['ellipse', { cx: 12, cy: 12, rx: 10, ry: 5 }]],
   familias: [['circle', { cx: 5, cy: 12, r: 2.5 }], ['circle', { cx: 19, cy: 6, r: 2.5 }], ['circle', { cx: 19, cy: 18, r: 2.5 }],
     ['path', { d: 'M7.5 12h4l5-5M11.5 12l5 5' }]],
+  projetos: [['path', { d: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z' }]],
 });
 
 function icone(nome) {
diff --git a/public/modos.js b/public/modos.js
index 0890679..3ac64f1 100644
--- a/public/modos.js
+++ b/public/modos.js
@@ -27,6 +27,9 @@ export const DESCRICAO_DO_MODO = Object.freeze({
 });
 
 /** O outro modo de leitura (o botão "Trocar para …" do bloco Modo); null no Livre. */
+/** POST de uma ação na demanda (concluir, continuar). */
+export const rotaDaDemanda = (id, acao) => `/api/demandas/${encodeURIComponent(id)}/${acao}`;
+
 export const outroModo = (modo) => ({ investigacao: 'analise', analise: 'investigacao' })[modo] ?? null;
 
 const PALAVRA_DO_ESTADO = Object.freeze({
diff --git a/public/session-actions.js b/public/session-actions.js
index ced55b7..925335c 100644
--- a/public/session-actions.js
+++ b/public/session-actions.js
@@ -4,6 +4,7 @@
 import { CONFIRMAR, DESFAZER, rotaDaSessao, textoFeito, verboDe } from './acoes.js';
 import { confirmar } from './confirmacao.js';
 import { el } from './format.js';
+import { projetoDePartida } from './projetos.js';
 import {
   MODELOS, MODELO_DE_PARTIDA, VIGIAR_DE_PARTIDA, caminhoCurto, linhaDaCarga, maquinaDePartida, pedidoDaNovaDemanda,
   partesDaRedeDoProjeto, textoDaRede, textoDoAbrir,
@@ -200,7 +201,8 @@ export function createLauncher({ api, onOpened = () => {} }) {
           option.value = nome;
           return option;
         }));
-        if (projects.some(({ nome }) => nome === antes)) project.value = antes;
+        const marcado = projetoDePartida(projects, options.projeto, antes);
+        if (marcado) project.value = marcado;
         if (!canLaunch) feedback.textContent = 'O painel não achou o comando claude no Mac. Rode o instalador de novo.';
         else if (!projects.length) feedback.textContent = 'Ainda não conheço nenhuma pasta de projeto: abra uma sessão numa máquina primeiro.';
         carregarEscolha();
PATCH
````

```bash
npm test
```

Esperado: PASSA (`# pass 1037`, `# fail 0`).

- [ ] **Step 4: Conferir no Chrome**

Suba o log-job falso e o painel de teste da Task 8 (Step 4) e, antes de subir o painel, semeie duas pastas de projeto com uma demanda (troque `<PAINEL_DIR>` pelo impresso):

```bash
mkdir -p /tmp/pr4-fumaca/proj/loja/.git /tmp/pr4-fumaca/proj/backend/.git && node --input-type=module -e "
import { createBanco } from './src/banco.js';
const banco = createBanco({ arquivo: '<PAINEL_DIR>/painel.db' });
const agora = Date.now();
for (const nome of ['loja', 'backend']) {
  banco.verPasta({ maquina: 'mac', caminho: '/tmp/pr4-fumaca/proj/' + nome, nome, vistaEm: agora - 3600000 });
  banco.acrescentarProjeto(nome, null, agora - 3600000);
}
banco.criarDemanda({ id: 'd-aberta', titulo: 'Boletos duplicados', pasta: '/tmp/pr4-fumaca/proj/loja', projeto: 'loja', criadaEm: agora - 7200000 });
banco.criarDemanda({ id: 'd-velha', titulo: 'Relatório antigo', pasta: '/tmp/pr4-fumaca/proj/loja', projeto: 'loja', criadaEm: agora - 90000000 });"
```

Com o painel no ar, crie uma sessão "de fora" pelo hook:

```bash
for ev in SessionStart UserPromptSubmit; do curl -s -X POST http://127.0.0.1:7790/hook -H 'content-type: application/json' -d "{\"hook_event_name\":\"$ev\",\"session_id\":\"fora-1\",\"cwd\":\"/tmp/pr4-fumaca/proj/loja\",\"source\":\"startup\",\"prompt\":\"ajusta o relatório de inadimplentes\"}"; done
```

Esperado: `{"success":true}{"success":true}`. Abra `http://127.0.0.1:7790/` no Chrome, entre o token do `config.json` e confira:

1. Menu e barra têm Projetos; a lista mostra `Gflex` com `loja` ("2 demandas abertas · 1 rodando") e "Sem cliente" com `backend`; o topo diz "2 projetos · 1 sessão rodando".
2. `loja` abre `#/projeto/loja`: sessão `ajusta o relatório…` com "fora do painel", "rodando", "Mac · sem demanda" e "Ligar a uma demanda"; as duas demandas com Concluir; a pasta do Mac; "registro de loja" nos registros. O "‹" volta para a lista.
3. Ligar → janela com "Sessão de fora · Mac · loja", as duas demandas e "Nova demanda com esta sessão" (o título vem com o nome da sessão). Ligar a "Boletos duplicados": a sessão diz "ligada a Boletos duplicados" com Desligar, e a demanda fica "Em andamento" com "1 sessão (1 de fora)". Desligar desfaz. Concluir "Relatório antigo": vai para "Concluídas 1".
4. Cliente: editar para `Gflex` e Enter; Esc cancela. Esconder: o projeto some da lista; "Mostrar escondidos (1)" o traz; "Mostrar na lista" devolve.
5. Nova demanda na página de `backend` abre a janela com `backend` marcado.
6. Ajustes → desligue Abrir sessões: somem Cliente (vira texto), Esconder, Nova demanda, Concluir, Ligar e Desligar. Ligue de novo.
7. DevTools → largura 375 (Toggle device toolbar, iPhone SE ou 375 × 812): a barra tem seis itens (Agora, Mapa, Nova, Famílias, Projetos, Aparelho) sem rolagem lateral (`document.documentElement.scrollWidth` igual a 375); a lista vira linha curta ("2 demandas · 1 rodando · há 1 h"); a página empilha as seções e "Nova demanda" ocupa a linha.

- [ ] **Step 5: Commit**

```bash
git add public/app.js public/barra.js public/celular.css public/detail-modo.js public/index.html public/ligar-janela.js public/menu.js public/modos.js public/projetos-view.js public/projetos.css public/session-actions.js
git commit -m "feat(projetos): a lista e a página do projeto nas Telas, a janela Ligar e a barra de seis itens no celular"
```

---

### Task 11: Concluir no detalhe da sessão ligada e o nome do Quadro levando ao projeto

**Files:**
- Create: `public/detail-ligada.js`
- Modify: `public/detail.js`, `public/index.html`, `public/boards.js`, `public/boards.css`

- [ ] **Step 1: O bloco da sessão ligada**

O detalhe de uma sessão de fora ligada mostra "Demanda", o título, o estado, o link do projeto e "Concluir demanda" (com Abrir sessões ligado e a demanda não concluída). Concluir conclui a demanda toda; a sessão de fora continua viva.

````bash
git apply <<'PATCH'
diff --git a/public/detail-ligada.js b/public/detail-ligada.js
new file mode 100644
index 0000000..79b4293
--- /dev/null
+++ b/public/detail-ligada.js
@@ -0,0 +1,53 @@
+// O bloco Demanda da sessão de fora ligada a uma demanda (PR 4): o título, o estado, o projeto e Concluir, que
+// conclui a demanda toda (como na sessão do motor). Sessão do motor e sessão de fora sem demanda escondem o bloco.
+import { el } from './format.js';
+import { pilulaDoEstado, rotaDaDemanda } from './modos.js';
+import { rotaDoProjeto } from './projetos.js';
+
+const $ = (id) => document.getElementById(id);
+
+export function createLigada({ api, features, onDone }) {
+  const bloco = $('ligada');
+  const concluir = $('ligada-concluir');
+  const retorno = $('ligada-retorno');
+  let atual = null;
+
+  concluir.addEventListener('click', async () => {
+    if (!atual) return;
+    concluir.disabled = true;
+    try {
+      await api.post(rotaDaDemanda(atual.id, 'concluir'));
+      retorno.textContent = 'Demanda concluída.';
+      onDone();
+    } catch (error) {
+      retorno.textContent = `Não deu: ${error.message}.`;
+    } finally {
+      concluir.disabled = false;
+    }
+  });
+
+  return {
+    /** `data`: o detalhe (GET /api/sessions/:id), com `demanda` e `estadoDemanda` da ligação (src/server.js#withLigacao). */
+    fill(data) {
+      const ligada = data.motor !== true && Boolean(data.demanda);
+      bloco.hidden = !ligada;
+      if (!ligada) return;
+      atual = data.demanda;
+      $('ligada-nome').textContent = data.demanda.titulo;
+      const estado = pilulaDoEstado(data.estadoDemanda ? { estado: data.estadoDemanda } : null);
+      const linha = $('ligada-linha');
+      linha.replaceChildren(estado ? el('span', `motor-pilula estado-${data.estadoDemanda}`, estado) : '');
+      if (data.project) {
+        const projeto = el('a', '', data.project);
+        projeto.href = rotaDoProjeto(data.project);
+        linha.append(' ', projeto);
+      }
+      concluir.hidden = !features().launch || data.estadoDemanda === 'concluida';
+    },
+    reset() {
+      atual = null;
+      bloco.hidden = true;
+      retorno.textContent = '';
+    },
+  };
+}
diff --git a/public/detail.js b/public/detail.js
index 7b61824..21ca8a0 100644
--- a/public/detail.js
+++ b/public/detail.js
@@ -14,6 +14,7 @@ import { fillAgents, fillLinks } from './detail-links.js';
 import { createChatBox } from './detail-chat.js';
 import { createConversa, itemDoPasso } from './detail-conversa.js';
 import { createModo } from './detail-modo.js';
+import { createLigada } from './detail-ligada.js';
 import { setupSheetDrag, setupSheetResize } from './sheet-resize.js';
 import { createDetailActions } from './session-actions.js';
 
@@ -57,6 +58,7 @@ export function createDetail({
   let ultimoGet = 0;
   const conversa = createConversa();
   const modo = createModo({ api, sessionId: () => openId, onDone: () => open(openId), onOpened: (id) => open(id) });
+  const ligada = createLigada({ api, features, onDone: () => open(openId) });
   const chatBox = createChatBox({ api, sessionId: () => openId, onSent: () => open(openId) });
   const actions = createDetailActions({
     api,
@@ -381,6 +383,7 @@ export function createDetail({
       actions.reset();
       conversa.reset();
       modo.reset();
+      ligada.reset();
       shownSeq = null;
       delete dialog.dataset.escrevendo;
       // O pedido da Sessão anterior sai já: até o GET responder, Permitir não pode aprovar o dela.
@@ -405,6 +408,7 @@ export function createDetail({
       sessaoDoMotor = data.motor === true;
       conversa.fill(data);
       modo.fill(data);
+      ligada.fill(data);
       shownSeq = data.conversaSeq ?? null;
       fillHeader(data);
       fillSummary(data);
diff --git a/public/index.html b/public/index.html
index baf0da8..981a90c 100644
--- a/public/index.html
+++ b/public/index.html
@@ -234,6 +234,14 @@
       </section>
       <!-- A conversa: o seu último pedido (à direita), os passos que ela deu e a última resposta (à esquerda).
            No painel os rótulos são só para leitor de tela; na folha do pedido aparecem (Cel-Pedido). -->
+      <!-- Sessão de fora ligada a uma demanda (PR 4): detail-ligada.js. -->
+      <section id="ligada" class="detail-block motor-demanda" aria-labelledby="ligada-titulo" hidden>
+        <h3 id="ligada-titulo" class="detalhe-rotulo">Demanda</h3>
+        <p id="ligada-nome" class="motor-demanda-nome"></p>
+        <p id="ligada-linha" class="detail-meta"></p>
+        <button id="ligada-concluir" class="act-btn" type="button">Concluir demanda</button>
+        <p id="ligada-retorno" class="act-note" role="status"></p>
+      </section>
       <section id="detail-resumo" class="detalhe-conversa" aria-label="Conversa">
         <div class="detail-block detalhe-pedido">
           <h3 id="detail-prompt-title" class="detalhe-rotulo">Último pedido seu</h3>
PATCH
````

- [ ] **Step 2: O nome do Quadro**

````bash
git apply <<'PATCH'
diff --git a/public/boards.css b/public/boards.css
index a13b738..155530d 100644
--- a/public/boards.css
+++ b/public/boards.css
@@ -38,11 +38,14 @@
 /* Cabeçalho numa linha: ponto, nome, máquina e "2 sessões"; os contadores à direita; o pino no fim. */
 .group-bar { display: flex; flex-wrap: wrap; align-items: center; gap: var(--cb-esp-2) var(--cb-esp-3); min-width: 0; }
 /* Sem espaço, os contadores descem para a linha de baixo (à direita) antes de cortar o nome ou o total. */
-.group-titulo { display: flex; flex: 0 1 auto; min-width: 0; max-width: 100%; margin: 0; font: inherit; }
+.group-titulo { display: flex; flex: 0 1 auto; align-items: center; gap: var(--cb-esp-3); min-width: 0; max-width: 100%; margin: 0; font: inherit; }
 .group-head {
   position: relative;
   display: flex;
   align-items: center;
+  justify-content: center;
+  min-width: 24px;
+  min-height: 24px;
   gap: var(--cb-esp-3);
   min-width: 0;
   padding: 0;
@@ -56,7 +59,12 @@
 }
 .group-head:focus-visible { outline: 2px solid var(--cb-link); outline-offset: 4px; }
 .group-ponto { flex: none; width: 12px; height: 12px; border-radius: 4px; background: var(--projeto); }
-.group-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
+.group-name {
+  min-width: 0; overflow: hidden; color: var(--cb-tinta-forte); font: 600 18px / 1.25 var(--cb-fonte-texto);
+  text-decoration: none; text-overflow: ellipsis; white-space: nowrap;
+}
+.group-name[href]:hover { text-decoration: underline; }
+.group-name:focus-visible { outline: 2px solid var(--cb-link); outline-offset: 4px; border-radius: var(--cb-raio-p); }
 /* A seta de recolher só aparece ao passar o ponteiro, com foco ou com o quadro recolhido. */
 /* Fora do fluxo, à esquerda do ponto: escondida, não abre espaço entre o nome e "2 sessões". */
 .group-chevron {
diff --git a/public/boards.js b/public/boards.js
index f0e2bee..3e39f2f 100644
--- a/public/boards.js
+++ b/public/boards.js
@@ -1,10 +1,11 @@
 // Um quadro de projeto nos Quadros (quadro "Web · Quadros"): o ponto na cor do projeto, o nome, "2 sessões" (ou
-// "1 família, 3 sessões") e, à direita, os contadores na cor de cada Situação; embaixo, os cartões. Tocar no nome
-// recolhe o quadro (fica só uma barrinha por Sessão); o pino o fixa no começo. Seta e pino só aparecem ao passar o
+// "1 família, 3 sessões") e, à direita, os contadores na cor de cada Situação; embaixo, os cartões. O nome leva à
+// página do projeto (PR 4); tocar no ponto recolhe o quadro (fica só uma barrinha por Sessão); o pino o fixa no começo. Seta e pino só aparecem ao passar o
 // ponteiro ou com foco, e sempre quando estão ligados.
 import { SITUACOES, situacaoDe } from './aparencia.js';
 import { el, pintarSituacao } from './format.js';
 import { totalDoQuadro } from './groups.js';
+import { rotaDoProjeto } from './projetos.js';
 
 const MAX_BARS = 10;
 
@@ -20,11 +21,11 @@ export function createBoard(key, { onToggle, onPin }) {
   head.type = 'button';
   const ponto = el('span', 'group-ponto');
   ponto.setAttribute('aria-hidden', 'true');
-  const nome = el('span', 'group-name');
+  const nome = el('a', 'group-name');
   const chevron = el('span', 'group-chevron');
   chevron.setAttribute('aria-hidden', 'true');
-  head.append(ponto, nome, chevron);
-  title.append(head);
+  head.append(ponto, chevron);
+  title.append(head, nome);
   const machine = el('span', 'machine');
   const total = el('span', 'group-total');
   const bars = el('span', 'group-bars');
@@ -55,10 +56,15 @@ export function createBoard(key, { onToggle, onPin }) {
       section.setAttribute('aria-label', `Quadro ${group.label}${collapsed ? ', recolhido' : ''}`);
       head.setAttribute('aria-expanded', String(!collapsed));
       head.title = collapsed ? 'Mostrar as sessões' : 'Recolher o quadro';
+      head.setAttribute('aria-label', collapsed ? `Mostrar as sessões de ${group.label}` : `Recolher ${group.label}`);
       pin.setAttribute('aria-pressed', String(pinned));
       pin.setAttribute('aria-label', pinned ? `Soltar ${group.label} do começo` : `Fixar ${group.label} no começo`);
       pin.title = pinned ? 'Soltar do começo' : 'Fixar no começo';
       nome.textContent = group.label;
+      // Sem projeto não há página: o <a> sem href é só texto.
+      const projeto = group.sessions[0]?.project;
+      if (projeto) nome.href = rotaDoProjeto(projeto);
+      else nome.removeAttribute('href');
       machine.hidden = !group.machine;
       machine.textContent = group.machine;
       total.textContent = totalDoQuadro({ familias: group.items.filter((i) => i.familia).length, sessoes: group.sessions.length });
PATCH
````

```bash
npm test
```

Esperado: PASSA (`# pass 1037`, `# fail 0`).

- [ ] **Step 3: Conferir no Chrome**

Com o painel de teste da Task 10 e `fora-1` ligada a "Boletos duplicados" (pela página ou por `curl -s -X POST -H "Authorization: Bearer $T" -H 'content-type: application/json' -d '{"demandaId":"d-aberta"}' http://127.0.0.1:7790/api/ligacoes/fora-1`):

1. `http://127.0.0.1:7790/#sessao=fora-1` abre o detalhe com o bloco "Demanda": "Boletos duplicados", "Em andamento", o link `loja` (leva à página) e "Concluir demanda".
2. Quadros: o nome `loja` no cabeçalho do quadro é um link para `#/projeto/loja`; o ponto (e a seta, ao passar o ponteiro) recolhe o quadro; o leitor de tela diz "Recolher loja".
3. Com o detalhe aberto ao lado, a lista de Projetos fica na linha curta (o nome continua visível).
4. "Concluir demanda" no detalhe: o bloco diz "Demanda concluída." e a página do projeto passa a mostrar a demanda em "Concluídas".

- [ ] **Step 4: Commit**

```bash
git add public/boards.css public/boards.js public/detail-ligada.js public/detail.js public/index.html
git commit -m "feat(projetos): Concluir no detalhe da sessão ligada e o nome do Quadro levando ao projeto"
```

---

### Task 12: Documentação (spec 3.11)

**Files:**
- Modify: `docs/tecnico.md`, `docs/estudos/arquitetura-ferramenta-central.md`

- [ ] **Step 1: O técnico**

As seis rotas novas na tabela da API (depois de concluir/continuar) e a seção "Projetos e log-job" antes de "Ajustes (grupo 2)": tabelas, log-job, de onde vêm as variáveis, sessão ligada e escondidos.

````bash
git apply <<'PATCH'
diff --git a/docs/tecnico.md b/docs/tecnico.md
index f8c9663..a839e9a 100644
--- a/docs/tecnico.md
+++ b/docs/tecnico.md
@@ -183,6 +183,12 @@ na API: ele só serve no link que abre o app, que o guarda e o tira do endereço
 | `POST /api/sessions/:id/livre` | `{ pedido, comEntrega? }` (pedido até 4000): abre uma sessão Livre na mesma demanda, máquina, pasta e modelo, com a entrega mais nova anexada (que fica respondida), e encerra a de leitura. 200 `{ sessionId }`; 400 com o motivo; 403 com o Ajuste "Abrir sessões" (`launch`) desligado; 409 se já há um Passar para Livre dessa sessão em andamento; a de leitura continua se a nova falhar |
 | `POST /api/sessions/:id/proposta` | `{ aceitar: false }`: descarta a proposta de modo (aceitar é `/modo` ou `/livre`) |
 | `POST /api/demandas/:id/concluir`, `/continuar` | concluir grava `concluida_em`, responde a entrega mais nova e encerra as sessões vivas; continuar só responde a entrega. 200 `{ changed }`; 404 sem a demanda; 409 "o motor está desligado" se o motor está desligado |
+| `GET /api/projetos` | `?escondidos=1` traz os escondidos. `{ grupos: [{ cliente, projetos: [{ nome, cliente, escondido, demandasAbertas, suaVez, rodando, ultimaAtividade }] }], escondidos }`: por cliente (sem cliente por último), sua vez primeiro. 409 "o motor está desligado" sem o banco |
+| `GET /api/projetos/:nome` | nome sem diferença de maiúsculas. `{ projeto, sessoes, demandas: { abertas, concluidas, totalConcluidas }, pastas }`; 400 nome inválido; 404 sem o projeto |
+| `GET /api/projetos/:nome/registros` | os 20 registros mais novos do projeto no log-job: `{ registros: [{ description, status, machine, branch, loggedAt }] }` ou `{ erro }` (`desligado`, `chave recusada`, `fora do ar`, `resposta inválida`), sempre 200 |
+| `POST /api/projetos/:nome` | `{ cliente?: texto até 60 \| null, escondido?: bool }`. Ajuste `launch`. 200 `{ projeto }`; 400 com o motivo; 404 sem o projeto |
+| `POST /api/ligacoes/:sessaoId` | `{ demandaId }` ou `{ nova: { titulo? } }`: liga uma sessão aberta fora do painel a uma demanda aberta do mesmo projeto, ou cria a demanda com ela (sem abrir sessão). Ajuste `launch`. 200 `{ demandaId }`; 400 pedido inválido; 404 sem a sessão ou a demanda; 409 sessão do motor, já ligada, demanda concluída ou de outro projeto |
+| `POST /api/ligacoes/:sessaoId/desligar` | Ajuste `launch`. 200 `{ changed }` |
 | `POST /api/sessions/:id/interrupt` | só sessão do motor: para o turno, a sessão segue viva. 200 `{ interrompida, naFila }`; 409 nas outras |
 | `POST /api/sessions/:id/close`, `/remove` | `claude stop` / `claude rm`, só sessões em segundo plano. Ajuste `closeRemove`. Sessão do motor: `close` encerra (sem depender do ajuste); `remove` dá 409 |
 | `GET /api/carga` | `{ maquinas: [resumo], pior: { id, nivel }, acoes }`: a Carga de cada Máquina (veja "Carga das Máquinas") |
@@ -241,6 +247,27 @@ Item de `sessions` (enxuto de propósito, para caber num ESP32):
 O HTML leva a versão dos arquivos de `public/` (um hash), e cada snapshot também. Quando as duas diferem, a página
 recarrega sozinha, uma vez por versão.
 
+## Projetos e log-job
+
+A visão Projetos (menu e barra do celular) lista os projetos por cliente; `#/projeto/<nome>` abre a página de um
+projeto: sessões abertas nele (do painel e de fora), demandas abertas e as 20 concluídas mais novas, pastas por
+máquina e os últimos registros do log-job. O nome do quadro nos Quadros leva à página.
+
+- **Tabelas** (migração 4): `projeto (nome COLLATE NOCASE, cliente, escondido, criado_em, mudado_em)` e
+  `ligacao (sessao_id, demanda_id, maquina, titulo, ligada_em)`. A migração semeia `projeto` com as pastas vistas e
+  os projetos das demandas. Pasta vista nova também cria o projeto.
+- **log-job** (`src/log-job.js`): `GET /projects` e `GET /logs?project=<nome em minúsculas>&limit=20` com a chave no
+  cabeçalho `x-api-key`, tempo-limite de 5 s e cache de 60 s dos registros. Ao subir e a cada hora o painel traz os
+  projetos de lá: projeto novo entra com o cliente; projeto que já existia só ganha o cliente se está vazio e você não
+  o escolheu (`mudado_em` nulo).
+- **Configuração**: `LOG_JOB_URL` e `LOG_JOB_API_KEY` vêm do ambiente do serviço. O instalador do Mac as lê do
+  ambiente ou de `env` em `~/.claude/settings.json` e as grava no plist do launchd (`EnvironmentVariables`, arquivo
+  em 600). Sem as duas, o instalador avisa e o painel funciona sem os registros. A chave nunca vai ao navegador, ao
+  log nem à saída do instalador.
+- **Sessão de fora ligada**: entra no estado da demanda (rodando conta como em andamento; esperando você ou com
+  pedido aberto, como sua vez) e o detalhe dela mostra a demanda com Concluir. Concluir não encerra a sessão de fora.
+- **Escondidos** saem da lista, da escolha da Nova demanda e de `/api/projects`.
+
 ## Ajustes (grupo 2)
 
 `config.json` ganha `features: { chat, launch, closeRemove, machines }`, todos `false` por padrão. O servidor lê na partida
PATCH
````

- [ ] **Step 2: A arquitetura**

Em `docs/estudos/arquitetura-ferramenta-central.md`:

- na seção 9, no item 4, troque `4. **Página de projetos**:` por `4. **Página de projetos** (feito no PR 4):` e, no mesmo item, `O painel usa uma chave própria do log-job.` por `O painel usa a mesma chave do plugin (decisão de 07/12: o log-job tem uma chave por usuário).`;
- na seção 4.3, logo depois do item "Página de cada projeto: …", acrescente:

```markdown
- **Feito no PR 4**: a carga do log-job (ao subir e a cada hora), mudar o cliente, esconder, a página com as sessões abertas, as demandas, as pastas por máquina e os últimos registros, e ligar sessões de fora a uma demanda. **Ficou para depois**: criar projeto à mão, renomear, juntar repositórios num projeto, histórico, configuração, receitas e decisões. A chave é a `LOG_JOB_API_KEY` do `settings.json` (a mesma do plugin), passada ao serviço pelo instalador.
```

- [ ] **Step 3: Commit**

```bash
git add docs/tecnico.md docs/estudos/arquitetura-ferramenta-central.md docs/estudos/spec-pr4-projetos.md docs/superpowers/plans/2026-12-07-pr4-projetos.md
git commit -m "docs: projetos, log-job e as rotas novas no técnico e na arquitetura"
```

---

### Task 13: Verificação final (critérios de aceite da spec, seção 4) e o PR

**Files:** nenhum (só conferência; o que falhar volta para a task do assunto).

- [ ] **Step 1: Testes**

```bash
npm test
```

Esperado: PASSA (`# pass 1037`, `# fail 0`).

- [ ] **Step 2: Painel de teste**

Suba o log-job falso e o painel de teste da Task 10 (porta 7790, `PAINEL_DIR` temporário, pastas e demandas semeadas, a sessão `fora-1` pelo hook). O instalado (7777) continua como está até o Step 4. Anote cada critério (passou, ou o que viu).

- [ ] **Step 3: Roteiro dos critérios 2 a 12 no painel de teste**

1. **Critério 2**: mude o cliente de `backend` para `Teste` na página; pare e suba o painel com o mesmo `PAINEL_DIR`: continua `Teste` (o falso diz `null`). Acrescente `{ name: 'novo', client: 'Gflex' }` no `/projects` do falso, reinicie o falso e o painel: `novo` aparece em `Gflex`.
2. **Critério 3**: semeie uma pasta `Loja` (`banco.verPasta({ maquina: 'mac', caminho: '/tmp/pr4-fumaca/proj/Loja', nome: 'Loja', vistaEm: Date.now() })` e `banco.acrescentarProjeto('Loja', null)` com o painel parado): a lista continua com um `loja` só, e `/api/projetos/LOJA` abre a mesma página.
3. **Critério 4**: Esconder `backend`: some da lista e da Nova demanda (o select da janela não o tem, e `curl -s -H "Authorization: Bearer $T" http://127.0.0.1:7790/api/projects` não o traz); "Mostrar escondidos" o traz; "Mostrar na lista" devolve.
4. **Critério 5**: com uma demanda em sua vez (ligue `fora-1` e mande `curl -s -X POST http://127.0.0.1:7790/hook -H 'content-type: application/json' -d '{"hook_event_name":"Notification","session_id":"fora-1","cwd":"/tmp/pr4-fumaca/proj/loja","notification_type":"permission_prompt","message":"Claude needs your permission to use Bash"}'`), a lista põe `loja` primeiro no grupo com "Sua vez", e o topo conta "1 esperando você"; "rodando" conta `working` e `waiting`.
5. **Critério 6**: a página mostra sessões abertas, demandas abertas e concluídas, pastas e registros. Pare o falso (Ctrl+C) e reabra a página: só o bloco de registros diz "O log-job não respondeu. O resto da página não depende dele." com "Tentar de novo"; suba o falso e "Tentar de novo" traz os registros. Suba o painel sem `LOG_JOB_URL`/`LOG_JOB_API_KEY`: o bloco diz "Log-job não configurado…" sem botão. Suba com `LOG_JOB_API_KEY=errada`: "O log-job recusou a chave. Confira LOG_JOB_API_KEY e reinstale o painel."
6. **Critério 7**: ligue `fora-1` a "Boletos duplicados": a demanda lista a sessão ("1 sessão (1 de fora)") e fica "Em andamento" com ela `working`; com o `Notification` de permissão do item 4, "Sua vez".
7. **Critério 8**: desligue `fora-1`, Ligar → "Nova demanda com esta sessão" com o título `Teste ligada`: a demanda nova aparece em andamento, nenhuma sessão do motor abre (o log não tem "motor: abriu"), e Concluir na página a leva para "Concluídas".
8. **Critério 9**: as recusas, por `curl` com o token: ligar a sessão do motor (se houver uma; senão o teste da Task 7 cobre), a demanda concluída (`{"demandaId":"d-velha"}` depois de concluí-la) e uma demanda de `backend` dão 409 com o motivo; `/desligar` desfaz.
9. **Critério 10**: com `fora-1` ligada, mande `curl -s -X POST http://127.0.0.1:7790/hook -H 'content-type: application/json' -d '{"hook_event_name":"SessionEnd","session_id":"fora-1","cwd":"/tmp/pr4-fumaca/proj/loja"}'`: a sessão sai de "Sessões abertas", a demanda continua com "1 sessão (1 de fora) · encerrada" e o estado não conta mais a sessão (fica "Parada").
10. **Critério 11**: `grep -rc chave-de-teste "$PAINEL_DIR"` dá 0 em todos os arquivos; no Chrome, DevTools → Network, nenhuma resposta tem `chave-de-teste` (procure com Ctrl+F no painel de rede); o log do painel não a tem.
11. **Critério 12**: `curl -s -o /dev/null -w '%{http_code}\n' "http://127.0.0.1:7790/api/projetos?t=$T"` dá 401 (e o mesmo nas outras cinco rotas); `/api/projetos/%E0%A4%A` dá 400.

- [ ] **Step 4: Critério 1 e 11 no instalador (o painel de verdade)**

Confirme com o usuário antes: o instalador reinicia o serviço do painel. Depois:

```bash
npm run install-mac 2>&1 | tee /tmp/pr4-instalar.log
node -e "const fs = require('fs'); const k = JSON.parse(fs.readFileSync(require('os').homedir() + '/.claude/settings.json', 'utf8')).env?.LOG_JOB_API_KEY ?? process.env.LOG_JOB_API_KEY; console.log(k && fs.readFileSync('/tmp/pr4-instalar.log', 'utf8').includes(k) ? 'A CHAVE APARECEU' : 'chave fora da saída')"; rm /tmp/pr4-instalar.log
```

Esperado: a linha `✔ log-job: LOG_JOB_URL e LOG_JOB_API_KEY passados ao serviço` e `chave fora da saída` (a conferência lê a chave dentro do processo e não a imprime). `stat -f %Lp ~/Library/LaunchAgents/br.com.gflex.painel-claude.plist` dá `600`. Em `~/.config/painel-claude/servidor.log` aparece `projetos do log-job: N novos, M com o cliente completado`, e `sqlite3 ~/.config/painel-claude/painel.db 'SELECT nome, cliente FROM projeto LIMIT 20'` mostra os projetos com cliente, inclusive os que o painel já conhecia. Sem as variáveis (rode com `env -u LOG_JOB_URL -u LOG_JOB_API_KEY` só se o `settings.json` não as tiver; não mexa no `settings.json`), o instalador avisa `log-job: sem LOG_JOB_URL/LOG_JOB_API_KEY; …` e o painel sobe igual.

- [ ] **Step 5: O PR**

Pare o painel de teste e o falso, apague `/tmp/pr4-fumaca` e o `PAINEL_DIR` temporário, e abra o PR com `gh pr create` (título `feat: página de projetos com o log-job e sessões de fora ligadas a demandas (PR 4)`), o resumo das tasks, os desvios da spec e o roteiro acima como plano de teste.

---

## Revisão do plano

- **Cobertura da spec:** 3.1 (Task 1), 3.2 (Task 3), 3.3 (Tasks 6 e 8; pasta vista nova na Task 8), 3.4 (Tasks 6, 7 e 10), 3.5 (Tasks 6, 7, 9 e 10), 3.6 (Tasks 6, 7 e 10), 3.7 (Tasks 5 e 8), 3.8 (Tasks 8, 10 e 11), 3.9 (Task 7: 409 sem o banco), 3.10 (Tasks 9 a 11), 3.11 (Task 12), instalador (Task 2), critérios (Task 13).
- **Sem lacunas:** cada passo de código é um `git apply` conferido aplicando o plano numa cópia do PR 3; os "Esperado" saíram de lá. Os passos de tela (Tasks 10, 11 e 13) foram conferidos no Chrome num painel de teste, na largura do painel e a 375 px.
- **Nomes consistentes:** `criarEstadoDe`, `statusAtual`, `withLigacao`, `demandaLigada`, `sincronizarProjetos`, `listaDeProjetos`, `paginaDoProjeto`, `createProjetosRoutes`, `createProjetosView`, `createLigar`, `createLigada`, `projetoDePartida` e `rotaDoProjeto` são os mesmos em todas as tasks.
- **Segurança:** a chave só no cabeçalho `x-api-key` do servidor para o log-job; nunca na resposta (teste da Task 7), no log, na URL, no navegador ou na saída do instalador (Task 13); todas as rotas novas com `hasToken` (token só no cabeçalho); nome na URL validado (`decodeURIComponent` em `try` → 400); DOM só com `textContent`.
