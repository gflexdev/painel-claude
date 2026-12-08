# PR 5 — Autocomplete de skills e comandos: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ao digitar `/` no começo da mensagem do detalhe, do pedido da Nova demanda ou do pedido da Livre, o painel mostra as skills e os comandos daquela sessão ou pasta (nome, selo de origem, descrição), completa com Enter ou Tab sem enviar, e o pedido `/nome args` passa a aparecer na conversa depois de recarregar.

**Architecture:** O servidor ganha `src/comandos.js`, que lista os comandos de uma (máquina, pasta) abrindo um `claude` pelo SDK sem mensagem e sem hooks (`supportedCommands()` e `close()`), com cache de 10 min por chave, uma busca por chave e os ids das listagens escondidos da descoberta. O motor ganha `fonteDeComandos(id)`: a sessão viva responde do próprio processo e a Desligada devolve a máquina e a pasta. A rota `GET /api/comandos` (`src/comandos-rotas.js`) junta as três formas (`?sessao=`, `?mae=`, `?maquina=&pasta=`) e só aceita máquina e pasta conhecidas. O histórico (`src/motor-eventos.js`) devolve o `<command-name>` expandido como `/nome args`. No front, `public/comandos.js` é puro (token no cursor, filtro, troca no campo) e `public/comandos-view.js` liga a lista a cada campo (combobox com listbox, teclado na captura).

**Tech Stack:** Node ≥ 22.13 (ESM, `node:test`), `@anthropic-ai/claude-agent-sdk` 0.3.337 (`query`, `supportedCommands`, `settings.disableAllHooks`), front em JS puro (módulos em `public/`). Nenhuma dependência nova.

**Spec:** `docs/estudos/spec-pr5-autocomplete.md` (aprovada em 08/12/2026). **Layout:** [Layout — Autocomplete de skills e comandos (PR 5)](https://claude.ai/artifact/9augQtHg9pN7zDdUjZK9qK), quadros `Main`, `NovaDemanda` e `Celular` (aprovado em 08/12).

**Onde:** worktree nova `.claude/worktrees/autocomplete-skills`, branch `feat/autocomplete-skills`, saindo da `main` depois que o PR #89 (o estudo, a spec e este plano) entrar; se ele ainda não entrou, copie `docs/estudos/autocomplete-skills.md`, `docs/estudos/spec-pr5-autocomplete.md` e este arquivo da branch `estudo/autocomplete-skills` (`git checkout origin/estudo/autocomplete-skills -- docs/estudos docs/superpowers/plans/2026-12-08-pr5-autocomplete.md`). Rode `npm ci` na worktree e todos os comandos de dentro dela.

**Como os patches entram:** cada mudança vem como um `git apply` com o diff inteiro (arquivo novo inclusive). O plano foi montado aplicando cada passo, na ordem, numa cópia da `main` de 08/12 (com o #90) e rodando os comandos de cada passo: o "Esperado" de cada comando é o que saiu lá. Se a `main` tiver mudado e o `git apply` recusar, use `git apply --3way`; se ainda recusar, aplique à mão: o diff é a referência.

**Regras da execução:** nada de commit ou PR com linha de atribuição. Nunca imprima chaves nem valores de `~/.claude/settings.json`. O painel é conferido só no Chrome, na largura do painel e no celular a 375 px (emulador). As provas com sessões reais usam Haiku e pastas de teste (`/tmp/pr5-fumaca`), num painel de teste na porta 7790 com dados temporários; o painel instalado (7777) não é tocado. Na vps-dev, ler à vontade; criar a pasta de teste lá só depois de perguntar ao dono (Task 8).

## Desvios da spec (decididos ao escrever o plano)

1. **O `keydown` da lista fica na fase de captura do campo** (`{ capture: true }`), e não só "quem envia olha o `defaultPrevented`" (spec 4.5): no Chrome, entre ouvintes do próprio alvo vale a ordem de registro, e o `detail-chat.js` registra o envio antes de a lista existir. Na captura a lista vem sempre primeiro, e o envio do `detail-chat.js` para em `event.defaultPrevented`.
2. **O Esc do detalhe (`public/detail.js`) também para em `event.defaultPrevented`**: sem isso, o Esc que fecha a lista no `#chat-text` fechava o painel inteiro. Na Nova demanda, o `fechar-fora.js` já não fecha um modal com texto, e o `preventDefault` do Esc segura o `cancel` do `<dialog>`.
3. **`ligarComandos(campo, { api, rota, maquina })`** em vez de `{ buscar, nota }`: `rota()` dá o GET daquele campo agora (ou `null`, sem lista), `maquina()` dá o id para a linha "Buscando…", e a nota sai do `chamaOClaude` da resposta. Devolve `{ atualizar }`, que a Nova demanda chama ao trocar de projeto ou de máquina.
4. **`#launch-prompt` e `#livre-pedido` saem de dentro do `<label>`**: cada um vai para um `div.comandos-ancora` (o pai onde a lista abre, `position: relative`), com `<label for>`. Um `<label>` em volta da lista faria o clique num item focar e "clicar" o campo.
5. **A rota responde o erro no envelope da casa** (`{ success: false, error }`, como as outras), não `{ erro }`. Sessão que não casa com `SESSION_ID` dá 404 sem consultar nada. O `projectRoot` vem de `src/state.js` por import, não pelas dependências (spec 4.3): é puro.
6. **`listar` devolve a lista crua do SDK, e a rota normaliza**: o cache é um só por (máquina, pasta), e a mesma lista serve com nativos (motor) e sem (sessão de fora).
7. **`fonteDeComandos` lança `a sessão ainda está abrindo`** quando a retomada passa de 5 s ou falha, e `a sessão não respondeu a tempo` quando a viva não responde. A rota manda o motivo no 502 e no log (`comandos da sessão <8 primeiros>: …`). O limite é `LIMITE_COMANDOS_MS` (5 s), injetável por `limiteComandos` nos testes.
8. **O selo de plugin diz só `plugin`**, e `plugin <x>` inteiro vai no `title` do selo (spec 2 e quadro `Main`: `plugin <x>` no selo). No painel estreito e no celular o nome do plugin espremia o nome do comando até sumir (conferido no Chrome). A descrição que o SDK manda para os plugins já começa por `(<x>)`, então o nome do plugin continua na linha. A `origem` da API segue `plugin <x>`.
9. **No celular (até 720 px) a dica sai da linha do item** e aparece só depois de completar; a lista ocupa a largura do campo (`right: 0`), com itens de 44 px.
10. **Esc também apaga a linha da dica** e fecha a lista até a próxima tecla que muda o texto. As setas, Home e End refazem a lista pelo token novo no `keyup`, sem reabrir uma lista fechada pelo Esc.
11. **`comLimite` passa a ser exportado de `src/motor.js`**, e `src/comandos.js` o usa com o `criarFila` que já era exportado: o tempo-limite de 15 s e o `prompt` que nunca solta mensagem são os do motor.
12. **`ligarMotor` devolve `query: null` também no motor desligado**, e `MOTOR_DESLIGADO.fonteDeComandos` devolve `null`; o servidor cria `comandos` só com `query` e `claudeBin`, depois do `log`.

## O que a base tem e a spec não previa (resolvido no plano)

| Onde | O que é | Como o plano resolve |
|---|---|---|
| `public/detail.js` | o Esc fecha o detalhe em qualquer campo | para em `event.defaultPrevented` (Task 7) |
| `public/index.html` | `#launch-prompt` e `#livre-pedido` dentro de `<label>` | campo num `div.comandos-ancora`, `<label for>` (Task 7) |
| `test/motor.test.js` | o `query` falso não tem `supportedCommands` | ganha `comandos` e `supportedCommands`; `montar` ganha `limiteComandos` (Task 3) |
| `test/motor.test.js` (retomada lenta) | o `iniciar` espera a conta 30 s | o teste passa `limiteConta: 40` e `limiteComandos: 20` (Task 3) |
| `src/server.js` | o `log` é definido depois do motor | `comandos` nasce junto do log-job, depois do `log` (Task 5) |
| painel de teste | herda `LOG_JOB_URL` do terminal e sincroniza os projetos de verdade | sobe com `LOG_JOB_URL=` vazio (Tasks 5 e 8) |
| `public/comando.js`, `public/comando-janela.js` | `dobrar`, `trechoDe` e `comTrecho` não são exportados | passam a ser; `moverNaLista` sai do `teclaDoComando` (Task 6) |

## Mapa de arquivos

| Arquivo | Muda | Responsabilidade |
|---|---|---|
| `src/motor-eventos.js` | muda | `textoDoComando`: `<command-name>/x</command-name>` + `<command-args>` vira `/x args`; `itensDoHistorico` tira `isMeta` |
| `src/comandos.js` | novo | `NATIVOS_LIBERADOS`, `normalizar(lista, { nativos })` (puro), `createComandos(...)` → `{ listar, normalizar, listando }` |
| `src/motor.js` | muda | `comLimite` exportado, `LIMITE_COMANDOS_MS`, `fonteDeComandos(id)` |
| `src/ligar-motor.js` | muda | devolve `query`; `MOTOR_DESLIGADO.fonteDeComandos` |
| `src/comandos-rotas.js` | novo | `GET /api/comandos` (`?sessao=`, `?mae=`, `?maquina=&pasta=`) |
| `src/server.js` | muda | cria `comandos` e a rota; a descoberta não adota as listagens |
| `public/comando.js`, `public/comando-janela.js` | muda | exportam `dobrar`, `trechoDe`, `comTrecho`; `moverNaLista` |
| `public/comandos.js` | novo | puro: `tokenNoCursor`, `filtrar`, `completar`, `buscandoDe`, `contagem`, `NOTA_DE_FORA` |
| `public/comandos-view.js` | novo | `ligarComandos(campo, { api, rota, maquina })`: DOM, teclado, busca |
| `public/comandos.css`, `public/tokens.css` | novo, muda | a lista, os selos, a linha "Buscando…", o celular; `--cb-comandos-fundo` e `--cb-comandos-sombra` |
| `public/detail-chat.js`, `public/detail.js`, `public/session-actions.js`, `public/detail-modo.js`, `public/index.html` | muda | a lista nos três campos; Enter e Esc respeitam a lista |
| `test/comandos.test.js`, `test/comandos-rotas.test.js`, `test/comandos-tela.test.js` | novo | os módulos novos |
| `test/motor-eventos.test.js`, `test/motor.test.js`, `test/ligar-motor.test.js` | muda | histórico, `fonteDeComandos`, `query` devolvido |
| `docs/tecnico.md` | muda | a rota nova |

---

### Task 1: O pedido `/nome args` no histórico (`src/motor-eventos.js`)

**Files:**
- Modify: `src/motor-eventos.js`, `test/motor-eventos.test.js`

- [ ] **Step 1: Teste do histórico**

O transcript guarda o pedido `/revisar o PR 88` como `<command-message>revisar</command-message>\n<command-name>/revisar</command-name>\n<command-args>o PR 88</command-args>` e, logo depois, uma linha `isMeta` com o corpo da skill. O teste espera `/revisar o PR 88` e `/context` (sem argumentos) na conversa, e nada do corpo da skill nem da saída do `/context`.

````bash
git apply <<'PATCH'
--- a/test/motor-eventos.test.js
+++ b/test/motor-eventos.test.js
@@ -49,6 +49,17 @@
   assert.equal(erroDoResult({ errors: ['a', '', 'b'] }), 'a; b');
 });
 
+test('histórico: o comando expandido volta a ser /nome args; o corpo da skill (isMeta) fica de fora', () => {
+  const usuario = (content, extra = {}) => ({ type: 'user', parent_tool_use_id: null, message: { role: 'user', content }, ...extra });
+  const itens = itensDoHistorico([
+    usuario('<command-message>revisar</command-message>\n<command-name>/revisar</command-name>\n<command-args>o PR 88</command-args>'),
+    usuario([{ type: 'text', text: 'Base directory for this skill: /u/.claude/skills/revisar' }], { isMeta: true }),
+    usuario('<command-name>/context</command-name>\n<command-args></command-args>'),
+    usuario('<local-command-stdout>Context Usage</local-command-stdout>'),
+  ]);
+  assert.deepEqual(itens, [{ tipo: 'voce', texto: '/revisar o PR 88', em: null }, { tipo: 'voce', texto: '/context', em: null }]);
+});
+
 test('result "success" com is_error traz o texto do erro em `result`', () => {
   assert.equal(erroDoResult({ subtype: 'success', is_error: true, result: 'API Error: 529 overloaded' }), 'API Error: 529 overloaded');
 });
PATCH
````

- [ ] **Step 2: Rodar e ver falhar**

```bash
node --test test/motor-eventos.test.js
```

Esperado: FALHA (`# fail 1`), com `"histórico: o comando expandido volta a ser /nome args; o corpo da…": Expected values to be strictly deep-equal`.

- [ ] **Step 3: `textoDoComando` e o filtro de `isMeta`**

````bash
git apply <<'PATCH'
--- a/src/motor-eventos.js
+++ b/src/motor-eventos.js
@@ -48,19 +48,35 @@
   });
 }
 
-/** Texto de um pedido seu no transcript; '' se não for pedido (resultado de ferramenta, lembrete, comando). */
+const COMANDO = /<command-name>(\/[^<\s]+)<\/command-name>/;
+const ARGUMENTOS = /<command-args>([\s\S]*?)<\/command-args>/;
+
+/** `/nome args` de um comando ou skill que o CLI expandiu; '' se o texto não traz <command-name>. */
+function textoDoComando(texto) {
+  const nome = COMANDO.exec(texto)?.[1];
+  if (!nome) return '';
+  const args = ARGUMENTOS.exec(texto)?.[1].trim();
+  return args ? `${nome} ${args}` : nome;
+}
+
+/**
+ * Texto de um pedido seu no transcript; '' se não for pedido (resultado de ferramenta, lembrete). Um comando
+ * (`/nome args`) o CLI grava como <command-name> e <command-args>: volta a ser o que você digitou.
+ */
 function textoDoPedido(mensagem) {
   const conteudo = mensagem?.content;
   const texto = typeof conteudo === 'string'
     ? conteudo
     : blocosDe(mensagem).filter((bloco) => bloco.type === 'text').map((bloco) => bloco.text).join('\n');
-  // Lembretes do sistema e comandos chegam como texto que começa com "<".
-  return texto.trimStart().startsWith('<') ? '' : texto.trim();
+  // Lembretes do sistema chegam como texto que começa com "<"; o corpo da skill vem numa linha isMeta.
+  if (texto.trimStart().startsWith('<')) return textoDoComando(texto);
+  return texto.trim();
 }
 
 /** Conversa guardada no transcript (getSessionMessages) → os mesmos itens, sem hora. */
 export function itensDoHistorico(mensagens) {
-  return (mensagens ?? []).filter(doTopo).flatMap((msg) => {
+  // isMeta: o corpo da skill que o CLI injeta depois do comando (o remoto já tira; aqui, se o SDK trouxer).
+  return (mensagens ?? []).filter((msg) => doTopo(msg) && msg.isMeta !== true).flatMap((msg) => {
     if (msg.type === 'assistant') return itensDaMensagem(msg, null);
     if (msg.type !== 'user') return [];
     const texto = textoDoPedido(msg.message);
PATCH
````

- [ ] **Step 4: Rodar e ver passar**

```bash
node --test test/motor-eventos.test.js
```

Esperado: PASSA (`# pass 10`, `# fail 0`).

- [ ] **Step 5: Commit**

```bash
git add src/motor-eventos.js test/motor-eventos.test.js
git commit -m "feat(motor): o pedido de comando volta a aparecer como /nome args no histórico"
```

---

### Task 2: A lista por (máquina, pasta) (`src/comandos.js`)

**Files:**
- Create: `src/comandos.js`, `test/comandos.test.js`
- Modify: `src/motor.js` (só o `export` do `comLimite`)

- [ ] **Step 1: Testes da lista**

Os testes usam um `query` falso que grava as opções e devolve um `supportedCommands` controlado: `normalizar` corta a descrição em 300 com `…`, tira nomes com espaço e nativos fora da lista liberada (todos com `nativos: false`), põe a origem e ordena; `listar` no Mac passa `disableAllHooks`, `PAINEL_MOTOR=1`, um `sessionId` próprio e a pasta, e fecha o processo; na VPS usa o spawn remoto com o `cwd` do Mac; `listando` marca o id até 2 × `DISCOVER_EVERY_MS` depois de fechar; o cache abre um processo para duas chamadas juntas e serve 10 min; falha e tempo esgotado fecham o processo, vão ao log e não ficam no cache.

````bash
git apply <<'PATCH'
--- /dev/null
+++ b/test/comandos.test.js
@@ -0,0 +1,126 @@
+// test/comandos.test.js
+import { test } from 'node:test';
+import assert from 'node:assert/strict';
+import { createComandos, normalizar, NATIVOS_LIBERADOS, VALIDADE_MS } from '../src/comandos.js';
+
+const LISTA = [
+  { name: 'compact', description: 'Resume a conversa', argumentHint: '', builtin: true },
+  { name: 'doctor', description: 'Confere a instalação', argumentHint: '', builtin: true },
+  { name: 'codex:rescue', description: 'Passa a tarefa para o Codex', argumentHint: '[tarefa]' },
+  { name: 'revisar', description: 'x'.repeat(400), argumentHint: '[PR]' },
+  { name: 'exa:web_search_help (MCP)', description: 'prompt do MCP', argumentHint: '' },
+  { name: 'arquitetura', description: '  Desenha a arquitetura  ', argumentHint: ' <tema> ' },
+];
+
+test('normalizar: corta a descrição, tira os nomes com espaço e os nativos fora da lista, põe a origem e ordena', () => {
+  const itens = normalizar(LISTA);
+  assert.deepEqual(itens.map((item) => [item.nome, item.origem]), [
+    ['arquitetura', 'skill'], ['revisar', 'skill'], ['codex:rescue', 'plugin codex'], ['compact', 'nativo'],
+  ]);
+  assert.equal(itens[1].descricao.length, 300);
+  assert.ok(itens[1].descricao.endsWith('…'));
+  assert.deepEqual(itens[0], { nome: 'arquitetura', descricao: 'Desenha a arquitetura', dica: '<tema>', origem: 'skill' });
+  assert.ok(NATIVOS_LIBERADOS.includes('compact') && !NATIVOS_LIBERADOS.includes('doctor'));
+});
+
+test('normalizar: sem nativos (sessão de fora) e com lixo do SDK', () => {
+  assert.deepEqual(normalizar(LISTA, { nativos: false }).map((item) => item.nome), ['arquitetura', 'revisar', 'codex:rescue']);
+  assert.deepEqual(normalizar(null), []);
+  assert.deepEqual(normalizar([{ name: '' }, { description: 'sem nome' }, null]), []);
+});
+
+/** query falso de listagem: guarda as opções; `responder` decide o que supportedCommands devolve. */
+function criarQuery(responder = async () => LISTA) {
+  const abertas = [];
+  const query = ({ prompt, options }) => {
+    const q = { prompt, options, fechada: false, supportedCommands: () => responder(q), close() { q.fechada = true; } };
+    abertas.push(q);
+    return q;
+  };
+  return { query, abertas };
+}
+
+const VPS = { id: 'vps-dev', nome: 'vps-dev', ssh: 'vps-dev' };
+
+function montar({ responder, limiteMs, esperaDescoberta = 50 } = {}) {
+  const { query, abertas } = criarQuery(responder);
+  let hora = 1000;
+  let n = 0;
+  const linhas = [];
+  const comandos = createComandos({
+    query,
+    claudePath: '/u/.local/bin/claude',
+    pastaLocal: '/u/painel',
+    maquinaPorId: (id) => (id === 'vps-dev' ? VPS : null),
+    agora: () => hora,
+    log: (linha) => linhas.push(linha),
+    gerarId: () => { n += 1; return `lista-${n}`; },
+    limiteMs,
+    esperaDescoberta,
+  });
+  return { comandos, abertas, linhas, passar: (ms) => { hora += ms; } };
+}
+
+test('listar no Mac: sem hooks, PAINEL_MOTOR=1, um sessionId próprio, na pasta; fecha o processo depois', async () => {
+  const { comandos, abertas } = montar();
+  assert.deepEqual(await comandos.listar({ maquina: 'mac', pasta: '/u/dev/loja' }), LISTA);
+  const [q] = abertas;
+  assert.deepEqual(q.options.settings, { disableAllHooks: true });
+  assert.equal(q.options.env.PAINEL_MOTOR, '1');
+  assert.equal(q.options.sessionId, 'lista-1');
+  assert.equal(q.options.cwd, '/u/dev/loja');
+  assert.equal(q.options.spawnClaudeCodeProcess, undefined);
+  assert.equal(q.fechada, true);
+});
+
+test('listar na VPS: o spawn remoto, com o cwd do Mac', async () => {
+  const { comandos, abertas } = montar();
+  await comandos.listar({ maquina: 'vps-dev', pasta: '/home/dev/projects/loja' });
+  assert.equal(abertas[0].options.cwd, '/u/painel');
+  assert.equal(typeof abertas[0].options.spawnClaudeCodeProcess, 'function');
+});
+
+test('listando: o id fica marcado enquanto o processo abre e um tempo depois de fechar', async () => {
+  let soltar;
+  const { comandos } = montar({ responder: () => new Promise((resolve) => { soltar = () => resolve(LISTA); }), esperaDescoberta: 30 });
+  const busca = comandos.listar({ maquina: 'mac', pasta: '/u/dev/loja' });
+  assert.equal(comandos.listando('lista-1'), true);
+  soltar();
+  await busca;
+  assert.equal(comandos.listando('lista-1'), true);
+  await new Promise((resolve) => { setTimeout(resolve, 60); });
+  assert.equal(comandos.listando('lista-1'), false);
+  assert.equal(comandos.listando('outra'), false);
+});
+
+test('cache: duas chamadas juntas abrem um processo; dentro de 10 min vem do cache; depois busca de novo', async () => {
+  const { comandos, abertas, passar } = montar();
+  const alvo = { maquina: 'mac', pasta: '/u/dev/loja' };
+  await Promise.all([comandos.listar(alvo), comandos.listar(alvo)]);
+  assert.equal(abertas.length, 1);
+  passar(VALIDADE_MS - 1);
+  await comandos.listar(alvo);
+  assert.equal(abertas.length, 1);
+  await comandos.listar({ maquina: 'vps-dev', pasta: '/u/dev/loja' });
+  assert.equal(abertas.length, 2);
+  passar(1);
+  await comandos.listar(alvo);
+  assert.equal(abertas.length, 3);
+});
+
+test('falha não entra no cache, vai ao log e fecha o processo', async () => {
+  let vez = 0;
+  const { comandos, abertas, linhas } = montar({ responder: async () => { vez += 1; if (vez === 1) throw new Error('claude velho'); return LISTA; } });
+  const alvo = { maquina: 'mac', pasta: '/u/dev/loja' };
+  await assert.rejects(comandos.listar(alvo), /claude velho/);
+  assert.equal(abertas[0].fechada, true);
+  assert.deepEqual(linhas, ['comandos de /u/dev/loja (mac): claude velho']);
+  assert.deepEqual(await comandos.listar(alvo), LISTA);
+  assert.equal(abertas.length, 2);
+});
+
+test('tempo esgotado: falha e fecha o processo', async () => {
+  const { comandos, abertas } = montar({ responder: () => new Promise(() => {}), limiteMs: 20 });
+  await assert.rejects(comandos.listar({ maquina: 'mac', pasta: '/u/dev/loja' }), /tempo esgotado/);
+  assert.equal(abertas[0].fechada, true);
+});
PATCH
````

- [ ] **Step 2: Rodar e ver falhar**

```bash
node --test test/comandos.test.js
```

Esperado: FALHA (`# fail 1`), com `Cannot find module '…/src/comandos.js'`.

- [ ] **Step 3: Exportar o `comLimite` do motor**

````bash
git apply <<'PATCH'
--- a/src/motor.js
+++ b/src/motor.js
@@ -80,7 +80,7 @@
 }
 
 /** A promessa ou null depois de `ms`. */
-function comLimite(promessa, ms) {
+export function comLimite(promessa, ms) {
   let timer;
   const limite = new Promise((resolve) => { timer = setTimeout(resolve, ms, null); });
   return Promise.race([promessa, limite]).finally(() => clearTimeout(timer));
PATCH
````

- [ ] **Step 4: `src/comandos.js`**

````bash
git apply <<'PATCH'
--- /dev/null
+++ b/src/comandos.js
@@ -0,0 +1,105 @@
+// src/comandos.js
+// Os comandos e skills de uma pasta, para o autocomplete (spec do PR 5, 4.1). `listar` abre o claude na máquina e na
+// pasta, pede `supportedCommands()` e fecha, sem mandar mensagem (sem tokens e sem transcript) e sem hooks. A lista
+// fica 10 min em cache por (máquina, pasta), com uma busca por chave de cada vez. `normalizar` é pura.
+import { randomUUID } from 'node:crypto';
+import { dirname } from 'node:path';
+import { spawn } from 'node:child_process';
+import { ambienteDoMotor } from './ambiente.js';
+import { DISCOVER_EVERY_MS } from './discover.js';
+import { comLimite, criarFila } from './motor.js';
+import { criarSpawnRemoto } from './remoto.js';
+
+/** Os nativos do Claude Code que a lista mostra; um nativo novo fica fora até entrar aqui. */
+export const NATIVOS_LIBERADOS = Object.freeze(['compact', 'context', 'usage', 'init', 'security-review', 'recap']);
+export const MAX_DESCRICAO = 300;
+export const LIMITE_LISTAR_MS = 15_000;
+export const VALIDADE_MS = 10 * 60_000;
+const GRUPO = Object.freeze({ skill: 0, plugin: 1, nativo: 2 });
+
+const texto = (valor) => (typeof valor === 'string' ? valor.trim() : '');
+const cortar = (valor) => (valor.length > MAX_DESCRICAO ? `${valor.slice(0, MAX_DESCRICAO - 1)}…` : valor);
+
+function origemDe(comando) {
+  if (comando.builtin === true) return 'nativo';
+  const [plugin, resto] = comando.name.split(':');
+  return resto ? `plugin ${plugin}` : 'skill';
+}
+
+/**
+ * A lista do SDK (SlashCommand[]) → [{ nome, descricao, dica, origem }], na ordem skill, plugin, nativo e por nome.
+ * Tira os nomes com espaço (prompts de MCP) e os nativos fora de NATIVOS_LIBERADOS; com `nativos: false`, todos.
+ */
+export function normalizar(lista, { nativos = true } = {}) {
+  return (Array.isArray(lista) ? lista : [])
+    .filter((comando) => typeof comando?.name === 'string' && comando.name !== '' && !/\s/.test(comando.name))
+    .filter((comando) => comando.builtin !== true || (nativos && NATIVOS_LIBERADOS.includes(comando.name)))
+    .map((comando) => ({ nome: comando.name, descricao: cortar(texto(comando.description)), dica: texto(comando.argumentHint), origem: origemDe(comando) }))
+    .sort((a, b) => GRUPO[a.origem.split(' ')[0]] - GRUPO[b.origem.split(' ')[0]] || a.nome.localeCompare(b.nome));
+}
+
+/**
+ * @param {object} deps query (do SDK), claudePath, pastaLocal (o cwd do query nas VPSs), maquinaPorId(id) (a Máquina
+ *   da Carga, com `ssh`; null no Mac) e, opcionais, spawnar, agora(), log(linha), gerarId(), limiteMs e esperaDescoberta
+ * @returns {{ listar: (alvo: { maquina: string, pasta: string }) => Promise<object[]>, normalizar: typeof normalizar,
+ *   listando: (id: string) => boolean }}
+ */
+export function createComandos(deps) {
+  const { query, claudePath, pastaLocal, maquinaPorId, spawnar = spawn, agora = Date.now, log = () => {} } = deps;
+  const { gerarId = randomUUID, limiteMs = LIMITE_LISTAR_MS, esperaDescoberta = 2 * DISCOVER_EVERY_MS } = deps;
+  /** chave → { lista, ate } e chave → a busca em andamento. */
+  const cache = new Map();
+  const buscando = new Map();
+  /** Os sessionIds das listagens: a descoberta não os adota (um `claude agents` pode ter fotografado o processo). */
+  const ids = new Set();
+
+  async function abrirELer({ maquina, pasta }) {
+    const remota = maquinaPorId(maquina);
+    const id = gerarId();
+    ids.add(id);
+    const fila = criarFila();
+    let q = null;
+    try {
+      q = query({
+        prompt: fila,
+        options: {
+          pathToClaudeCodeExecutable: claudePath,
+          cwd: remota ? pastaLocal : pasta,
+          ...(remota && { spawnClaudeCodeProcess: criarSpawnRemoto({ maquina: remota, pasta, base: process.env, spawnar }) }),
+          env: ambienteDoMotor(process.env, { pastas: [dirname(process.execPath), dirname(claudePath)] }),
+          settings: { disableAllHooks: true },
+          sessionId: id,
+        },
+      });
+      const lista = await comLimite(q.supportedCommands(), limiteMs);
+      if (!lista) throw new Error('tempo esgotado');
+      return lista;
+    } finally {
+      fila.fechar();
+      q?.close();
+      setTimeout(() => ids.delete(id), esperaDescoberta).unref?.();
+    }
+  }
+
+  function listar({ maquina, pasta }) {
+    const chave = `${maquina}\u0000${pasta}`;
+    const guardada = cache.get(chave);
+    if (guardada && guardada.ate > agora()) return Promise.resolve(guardada.lista);
+    if (!buscando.has(chave)) {
+      const busca = abrirELer({ maquina, pasta })
+        .then((lista) => {
+          cache.set(chave, { lista, ate: agora() + VALIDADE_MS });
+          return lista;
+        })
+        .catch((erro) => {
+          log(`comandos de ${pasta} (${maquina}): ${erro.message}`);
+          throw erro;
+        })
+        .finally(() => buscando.delete(chave));
+      buscando.set(chave, busca);
+    }
+    return buscando.get(chave);
+  }
+
+  return { listar, normalizar, listando: (id) => ids.has(id) };
+}
PATCH
````

- [ ] **Step 5: Rodar e ver passar**

```bash
node --test test/comandos.test.js test/motor.test.js
```

Esperado: PASSA (`# pass 70`, `# fail 0`).

- [ ] **Step 6: Commit**

```bash
git add src/comandos.js src/motor.js test/comandos.test.js
git commit -m "feat(comandos): lista de skills e comandos por máquina e pasta, sem hooks, com cache"
```

---

### Task 3: A lista da sessão do motor (`fonteDeComandos`) e o `query` do `ligarMotor`

**Files:**
- Modify: `src/motor.js`, `src/ligar-motor.js`, `test/motor.test.js`, `test/ligar-motor.test.js`

- [ ] **Step 1: Testes**

No motor: a viva responde do próprio `supportedCommands()` (sem abrir processo), a Desligada dá `{ maquina, pasta }`, encerrada e desconhecida dão `null`; a viva que não responde em `limiteComandos` lança; a retomada em curso é esperada (o mesmo processo) e lança se não termina a tempo. No `ligarMotor`: devolve `query` (função) quando liga e `null` quando desliga, e o motor desligado tem `fonteDeComandos` que dá `null`.

````bash
git apply <<'PATCH'
--- a/test/motor.test.js
+++ b/test/motor.test.js
@@ -35,6 +35,9 @@
       // `conta` pode ser uma função: o teste controla quando (e se) a conta responde.
       accountInfo: typeof conta === 'function' ? conta : async () => conta,
       interrupt: async () => { q.interrupcoes += 1; return { still_queued: q.naFila }; },
+      // A lista de comandos do processo; o teste troca por uma função (que não responde, por exemplo).
+      comandos: [{ name: 'revisar', description: 'Revisa', argumentHint: '' }],
+      supportedCommands: () => (typeof q.comandos === 'function' ? q.comandos() : Promise.resolve(q.comandos)),
       close: () => { q.fechada = true; saida.fechar(); },
       async *[Symbol.asyncIterator]() {
         for await (const msg of saida) yield msg;
@@ -121,7 +124,7 @@
   return { spawnar, chamadas };
 }
 
-function montar({ conta = PLANO, banco = null, historico = [], onErro, limiteConta, limiteContaVps, maquinas = [VPS], respostas = [] } = {}) {
+function montar({ conta = PLANO, banco = null, historico = [], onErro, limiteConta, limiteContaVps, limiteComandos, maquinas = [VPS], respostas = [] } = {}) {
   const { query, abertas } = criarQueryFalso(conta);
   const store = criarStoreFalso();
   const db = banco ?? createBanco({ arquivo: ':memory:' });
@@ -142,6 +145,7 @@
     onErro,
     limiteConta,
     limiteContaVps,
+    limiteComandos,
     agora: () => 1000,
     gerarId: () => { n += 1; return `sessao-${n}`; },
     maquinas,
@@ -1023,3 +1027,40 @@
   assert.equal(motor.modo('outra'), undefined);
   assert.equal(instrucaoDoModo('livre'), '');
 });
+
+test('fonteDeComandos: a viva responde do próprio processo; a Desligada dá a máquina e a pasta; encerrada e desconhecida, null', async () => {
+  const { motor, abertas } = montar();
+  const id = await abrir(motor);
+  assert.deepEqual(await motor.fonteDeComandos(id), { itens: [{ name: 'revisar', description: 'Revisa', argumentHint: '' }] });
+  assert.equal(abertas.length, 1);
+  motor.fecharTudo();
+  assert.deepEqual(await motor.fonteDeComandos(id), { maquina: 'mac', pasta: '/u/dev/loja' });
+  assert.equal(abertas.length, 1);
+  motor.encerrar(id);
+  assert.equal(await motor.fonteDeComandos(id), null);
+  assert.equal(await motor.fonteDeComandos('nao-existe'), null);
+});
+
+test('fonteDeComandos: a viva que não responde em 5 s lança', async () => {
+  const { motor, abertas } = montar({ limiteComandos: 20 });
+  const id = await abrir(motor);
+  abertas[0].comandos = () => new Promise(() => {});
+  await assert.rejects(motor.fonteDeComandos(id), /não respondeu a tempo/);
+});
+
+test('fonteDeComandos: com a sessão abrindo, espera o mesmo processo; se ela não termina a tempo, lança', async () => {
+  const { conta, responder } = contaAdiada();
+  const { motor, abertas } = montar({ conta, limiteComandos: 50 });
+  const abrindo = abrir(motor);
+  await assentar();
+  const fonte = motor.fonteDeComandos('sessao-1');
+  responder();
+  assert.deepEqual(await fonte, { itens: [{ name: 'revisar', description: 'Revisa', argumentHint: '' }] });
+  await abrindo;
+  assert.equal(abertas.length, 1);
+
+  const lento = montar({ conta: () => new Promise(() => {}), limiteConta: 40, limiteComandos: 20 });
+  abrir(lento.motor).catch(() => {});
+  await assentar();
+  await assert.rejects(lento.motor.fonteDeComandos('sessao-1'), /ainda está abrindo/);
+});
PATCH
````
````bash
git apply <<'PATCH'
--- a/test/ligar-motor.test.js
+++ b/test/ligar-motor.test.js
@@ -18,24 +18,27 @@
   assert.equal(motor, MOTOR_DESLIGADO);
   assert.equal(motor.disponivel(), false);
   assert.equal(motor.conhece('qualquer'), false);
+  assert.equal(await motor.fonteDeComandos('qualquer'), null);
   assert.deepEqual(erros, ['motor desligado']);
 });
 
 test('SDK que não carrega desliga só o motor', async () => {
   const erros = [];
-  const { banco, motor } = await ligarMotor({
+  const { banco, motor, query } = await ligarMotor({
     arquivo: ':memory:',
     carregarSdk: async () => { throw new Error('Cannot find package'); },
     onErro: (contexto, erro) => erros.push(`${contexto}: ${erro.message}`),
   });
   assert.equal(banco, null);
+  assert.equal(query, null);
   assert.equal(motor, MOTOR_DESLIGADO);
   assert.deepEqual(erros, ['motor desligado: Cannot find package']);
 });
 
 test('com banco e SDK bons, liga o motor de verdade', async () => {
-  const { banco, motor } = await ligarMotor({ arquivo: ':memory:', carregarSdk: sdkFalso, onErro: () => {}, claudePath: '/bin/claude' });
+  const { banco, motor, query } = await ligarMotor({ arquivo: ':memory:', carregarSdk: sdkFalso, onErro: () => {}, claudePath: '/bin/claude' });
   assert.notEqual(motor, MOTOR_DESLIGADO);
+  assert.equal(typeof query, 'function');
   assert.equal(motor.disponivel(), true);
   banco.fechar();
 });
PATCH
````

- [ ] **Step 2: Rodar e ver falhar**

```bash
node --test test/motor.test.js test/ligar-motor.test.js
```

Esperado: FALHA (`# fail 6`), com `"painel.db corrompido desliga só o motor e registra o motivo": motor.fonteDeComandos is not a function`.

- [ ] **Step 3: `fonteDeComandos` e o `query` devolvido**

````bash
git apply <<'PATCH'
--- a/src/motor.js
+++ b/src/motor.js
@@ -30,6 +30,8 @@
 export const LIMITE_CONTA_MS = 30_000;
 /** Na VPS o claude sobe pelo ssh e numa máquina que pode estar carregada: com load 51 em 2 CPUs passou dos 30 s. */
 export const LIMITE_CONTA_VPS_MS = 90_000;
+/** Quanto a lista de comandos espera a sessão viva (ou a retomada em curso) responder. */
+export const LIMITE_COMANDOS_MS = 5_000;
 const TRABALHANDO = new Set(['working', 'waiting']);
 const INTERROMPIDO = 'Turno interrompido pelo painel.';
 const HISTORICO_INDISPONIVEL = 'histórico indisponível';
@@ -90,13 +92,13 @@
  * @param {object} deps query e getSessionMessages (do SDK; falsos nos testes), claudePath, permissions, store,
  *   banco, transcriptOf(cwd, id) e, opcionais, agora(), gerarId(), onErro(contexto, erro), limiteConta e limiteContaVps (ms),
  *   maquinas (as da Carga, src/carga.js), run (o runner da Carga), spawnar (o spawn do ssh), pastaLocal (o cwd do
- *   query das sessões de VPS: uma pasta do Mac) e ferramentas ({ createSdkMcpServer, tool } do SDK, para o servidor
- *   do painel nas sessões de leitura)
+ *   query das sessões de VPS: uma pasta do Mac), ferramentas ({ createSdkMcpServer, tool } do SDK, para o servidor
+ *   do painel nas sessões de leitura) e limiteComandos (ms)
  */
 export function createMotor(deps) {
   const { query, getSessionMessages, claudePath, permissions, store, banco, transcriptOf } = deps;
   const { agora = Date.now, gerarId = randomUUID, onErro = () => {}, limiteConta = LIMITE_CONTA_MS } = deps;
-  const { limiteContaVps = LIMITE_CONTA_VPS_MS } = deps;
+  const { limiteContaVps = LIMITE_CONTA_VPS_MS, limiteComandos = LIMITE_COMANDOS_MS } = deps;
   const { maquinas = [], run = null, spawnar = spawn, pastaLocal = homedir(), ferramentas = null } = deps;
   /** id → { q, fila, ocupada, interrompendo, encerrando } das sessões com processo. */
   const vivas = new Map();
@@ -600,6 +602,24 @@
       return conversas.get(id).itens;
     },
     seq: (id) => conversas.get(id)?.seq ?? 0,
+    /**
+     * De onde vem a lista de comandos da sessão (spec 4.2), sem abrir processo: viva → { itens } (a lista do SDK, do
+     * próprio processo), Desligada → { maquina, pasta } (src/comandos.js lista), encerrada ou desconhecida → null.
+     * Lança se a viva não responde, ou a retomada em curso não termina, em `limiteComandos`.
+     */
+    async fonteDeComandos(id) {
+      const sessao = banco.sessao(id);
+      if (!sessao || sessao.encerradaEm) return null;
+      let viva = vivas.get(id);
+      if (!viva && abrindo.has(id)) {
+        viva = await comLimite(abrindo.get(id).catch(() => null), limiteComandos);
+        if (!viva) throw new Error('a sessão ainda está abrindo');
+      }
+      if (!viva) return { maquina: sessao.maquina, pasta: sessao.cwd };
+      const itens = await comLimite(viva.q.supportedCommands(), limiteComandos);
+      if (!itens) throw new Error('a sessão não respondeu a tempo');
+      return { itens };
+    },
     /** Título da Demanda da sessão (aberta ou semeada por este processo); undefined se não for do motor. */
     titulo: (id) => titulos.get(id),
     /**
PATCH
````
````bash
git apply <<'PATCH'
--- a/src/ligar-motor.js
+++ b/src/ligar-motor.js
@@ -8,6 +8,7 @@
   modo: () => undefined,
   seq: () => 0,
   titulo: () => undefined,
+  fonteDeComandos: async () => null,
   semear() {},
   fecharTudo() {},
 });
@@ -18,7 +19,8 @@
  * de terminal).
  * @param {{ arquivo: string, carregarSdk?: () => Promise<object>, onErro: (contexto: string, erro: Error) => void }} deps
  *   e o resto das dependências do createMotor (claudePath, permissions, store, transcriptOf)
- * @returns {Promise<{ banco: object | null, motor: object }>}
+ * @returns {Promise<{ banco: object | null, motor: object, query: Function | null }>} o `query` do SDK carregado, para
+ *   a lista de comandos (src/comandos.js); null com o motor desligado
  */
 export async function ligarMotor({ arquivo, carregarSdk = () => import('@anthropic-ai/claude-agent-sdk'), onErro, ...deps }) {
   let banco = null;
@@ -26,7 +28,8 @@
     const { query, getSessionMessages, createSdkMcpServer, tool } = await carregarSdk();
     banco = createBanco({ arquivo });
     // createSdkMcpServer e tool: o servidor `painel` das sessões de leitura (src/ferramentas-painel.js).
-    return { banco, motor: createMotor({ ...deps, query, getSessionMessages, ferramentas: { createSdkMcpServer, tool }, banco, onErro }) };
+    const motor = createMotor({ ...deps, query, getSessionMessages, ferramentas: { createSdkMcpServer, tool }, banco, onErro });
+    return { banco, motor, query };
   } catch (erro) {
     onErro('motor desligado', erro);
     try {
@@ -34,6 +37,6 @@
     } catch {
       // Já está desligando: o erro que importa foi registrado acima.
     }
-    return { banco: null, motor: MOTOR_DESLIGADO };
+    return { banco: null, motor: MOTOR_DESLIGADO, query: null };
   }
 }
PATCH
````

- [ ] **Step 4: Rodar e ver passar**

```bash
node --test test/motor.test.js test/ligar-motor.test.js
```

Esperado: PASSA (`# pass 68`, `# fail 0`).

- [ ] **Step 5: Commit**

```bash
git add src/motor.js src/ligar-motor.js test/motor.test.js test/ligar-motor.test.js
git commit -m "feat(motor): fonteDeComandos (sessão viva pelo próprio processo, Desligada pela pasta) e query devolvido pelo ligarMotor"
```

---

### Task 4: A rota `GET /api/comandos` (`src/comandos-rotas.js`)

**Files:**
- Create: `src/comandos-rotas.js`, `test/comandos-rotas.test.js`

- [ ] **Step 1: Testes da rota**

Servidor HTTP de verdade com `comandos`, `motor` e `store` falsos: 401 sem token, lista vazia com o motor desligado, 400 sem parâmetro; `?maquina=&pasta=` só com pasta vista naquela máquina e máquina da escolha (400 sem chamar `listar`); `?sessao=` do motor (viva, Desligada, encerrada, 502 com o motivo e o log); `?sessao=` de fora (Mac sem nativos e com `chamaOClaude`, remota vazia, desconhecida e id inválido 404); `?mae=` (raiz do repositório da mãe, com nativos; mãe remota de fora ou sumida, 404); 502 quando a listagem falha.

````bash
git apply <<'PATCH'
--- /dev/null
+++ b/test/comandos-rotas.test.js
@@ -0,0 +1,136 @@
+// test/comandos-rotas.test.js
+import { test } from 'node:test';
+import assert from 'node:assert/strict';
+import { createServer } from 'node:http';
+import { normalizar } from '../src/comandos.js';
+import { createComandosRoutes } from '../src/comandos-rotas.js';
+import { sendJson } from '../src/http.js';
+
+const TOKEN = 'token-de-teste';
+const LISTA = [
+  { name: 'compact', description: 'Resume a conversa', argumentHint: '', builtin: true },
+  { name: 'revisar', description: 'Revisa o PR', argumentHint: '[PR]' },
+];
+const nomes = (resposta) => resposta.body.data.itens.map((item) => item.nome);
+
+/** Servidor de verdade com a rota; comandos, motor e store falsos. */
+async function montar({ semComandos = false, falha = null, fontes = {} } = {}) {
+  const chamadas = [];
+  const comandos = {
+    normalizar,
+    listar: async (alvo) => {
+      chamadas.push(alvo);
+      if (falha) throw new Error(falha);
+      return LISTA;
+    },
+  };
+  const motor = {
+    conhece: (id) => Object.hasOwn(fontes, id),
+    fonteDeComandos: async (id) => {
+      const fonte = fontes[id];
+      if (fonte instanceof Error) throw fonte;
+      return fonte;
+    },
+  };
+  const sessoes = {
+    app: { id: 'app', cwd: '/u/dev/loja/.claude/worktrees/x' },
+    remota: { id: 'remota', cwd: '/home/dev/projects/loja', machine: 'vps-dev' },
+    motorVps: { id: 'motorVps', cwd: '/home/dev/projects/loja', machine: 'vps-dev', motor: true },
+  };
+  const linhas = [];
+  const routes = createComandosRoutes({
+    comandos: semComandos ? null : comandos,
+    motor,
+    store: { get: (id) => sessoes[id] },
+    maquinas: () => ['mac', 'vps-dev'],
+    pastasVistas: () => [{ maquina: 'mac', caminho: '/u/dev/loja' }, { maquina: 'vps-dev', caminho: '/home/dev/projects/loja' }],
+    hasToken: (req) => req.headers.authorization === `Bearer ${TOKEN}`,
+    log: (linha) => linhas.push(linha),
+  });
+  const server = createServer((req, res) => {
+    routes.handle(req, res, new URL(req.url, 'http://x')).then((tratou) => { if (!tratou) sendJson(res, 404, { success: false, error: 'rota não existe' }); });
+  });
+  await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve); });
+  const base = `http://127.0.0.1:${server.address().port}`;
+  const pedir = async (busca, { token = TOKEN } = {}) => {
+    const resposta = await fetch(`${base}/api/comandos${busca}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
+    return { status: resposta.status, body: await resposta.json() };
+  };
+  return { pedir, chamadas, linhas, fechar: () => new Promise((resolve) => { server.close(resolve); }) };
+}
+
+test('sem token: 401; sem comandos (motor desligado): lista vazia; sem parâmetro: 400', async (t) => {
+  const rota = await montar();
+  t.after(rota.fechar);
+  assert.equal((await rota.pedir('?maquina=mac&pasta=/u/dev/loja', { token: null })).status, 401);
+  assert.equal((await rota.pedir('')).status, 400);
+  const desligado = await montar({ semComandos: true });
+  t.after(desligado.fechar);
+  assert.deepEqual((await desligado.pedir('?sessao=app')).body, { success: true, data: { itens: [] } });
+});
+
+test('?maquina=&pasta=: só pasta vista naquela máquina e máquina da escolha; senão 400 sem abrir processo', async (t) => {
+  const rota = await montar();
+  t.after(rota.fechar);
+  const boa = await rota.pedir(`?maquina=mac&pasta=${encodeURIComponent('/u/dev/loja')}`);
+  assert.deepEqual(nomes(boa), ['revisar', 'compact']);
+  assert.equal(boa.body.data.chamaOClaude, undefined);
+  assert.equal((await rota.pedir(`?maquina=vps-dev&pasta=${encodeURIComponent('/u/dev/loja')}`)).status, 400);
+  assert.equal((await rota.pedir(`?maquina=outra&pasta=${encodeURIComponent('/u/dev/loja')}`)).status, 400);
+  assert.equal((await rota.pedir(`?maquina=mac&pasta=${encodeURIComponent('/etc')}`)).status, 400);
+  assert.deepEqual(rota.chamadas, [{ maquina: 'mac', pasta: '/u/dev/loja' }]);
+});
+
+test('?sessao= do motor: viva pela própria lista, Desligada pela pasta, encerrada vazia, falha 502', async (t) => {
+  const rota = await montar({
+    fontes: {
+      viva: { itens: LISTA },
+      desligada: { maquina: 'vps-dev', pasta: '/home/dev/projects/loja' },
+      encerrada: null,
+      lenta: new Error('a sessão não respondeu a tempo'),
+    },
+  });
+  t.after(rota.fechar);
+  assert.deepEqual(nomes(await rota.pedir('?sessao=viva')), ['revisar', 'compact']);
+  assert.deepEqual(rota.chamadas, []);
+  assert.deepEqual(nomes(await rota.pedir('?sessao=desligada')), ['revisar', 'compact']);
+  assert.deepEqual(rota.chamadas, [{ maquina: 'vps-dev', pasta: '/home/dev/projects/loja' }]);
+  assert.deepEqual((await rota.pedir('?sessao=encerrada')).body.data, { itens: [] });
+  const lenta = await rota.pedir('?sessao=lenta');
+  assert.equal(lenta.status, 502);
+  assert.equal(lenta.body.error, 'a sessão não respondeu a tempo');
+  assert.deepEqual(rota.linhas, ['comandos da sessão lenta: a sessão não respondeu a tempo']);
+});
+
+test('?sessao= de fora: no Mac pela pasta, sem nativos e com chamaOClaude; remota vazia; desconhecida 404', async (t) => {
+  const rota = await montar();
+  t.after(rota.fechar);
+  const app = await rota.pedir('?sessao=app');
+  assert.deepEqual(nomes(app), ['revisar']);
+  assert.equal(app.body.data.chamaOClaude, true);
+  assert.deepEqual(rota.chamadas, [{ maquina: 'mac', pasta: '/u/dev/loja/.claude/worktrees/x' }]);
+  assert.deepEqual((await rota.pedir('?sessao=remota')).body.data, { itens: [] });
+  assert.equal((await rota.pedir('?sessao=sumiu')).status, 404);
+  assert.equal((await rota.pedir('?sessao=a%20b')).status, 404);
+});
+
+test('?mae=: a raiz do repositório da mãe (de fora numa worktree), com nativos; mãe remota de fora ou sem mãe, 404', async (t) => {
+  const rota = await montar();
+  t.after(rota.fechar);
+  const filha = await rota.pedir('?mae=app');
+  assert.deepEqual(nomes(filha), ['revisar', 'compact']);
+  assert.equal(filha.body.data.chamaOClaude, undefined);
+  assert.deepEqual(rota.chamadas, [{ maquina: 'mac', pasta: '/u/dev/loja' }]);
+  await rota.pedir('?mae=motorVps');
+  assert.deepEqual(rota.chamadas.at(-1), { maquina: 'vps-dev', pasta: '/home/dev/projects/loja' });
+  assert.equal((await rota.pedir('?mae=remota')).status, 404);
+  assert.equal((await rota.pedir('?mae=sumiu')).status, 404);
+});
+
+test('a listagem que falha responde 502 com o motivo', async (t) => {
+  const rota = await montar({ falha: 'tempo esgotado' });
+  t.after(rota.fechar);
+  const resposta = await rota.pedir(`?maquina=mac&pasta=${encodeURIComponent('/u/dev/loja')}`);
+  assert.equal(resposta.status, 502);
+  assert.deepEqual(resposta.body, { success: false, error: 'tempo esgotado' });
+});
PATCH
````

- [ ] **Step 2: Rodar e ver falhar**

```bash
node --test test/comandos-rotas.test.js
```

Esperado: FALHA (`# fail 1`), com `Cannot find module '…/src/comandos-rotas.js'`.

- [ ] **Step 3: A rota**

````bash
git apply <<'PATCH'
--- /dev/null
+++ b/src/comandos-rotas.js
@@ -0,0 +1,92 @@
+// src/comandos-rotas.js
+// GET /api/comandos (spec do PR 5, 4.3): a lista do autocomplete, numa de três formas:
+//   ?sessao=<id>             a de uma sessão (do motor: do próprio processo ou da pasta; de fora no Mac: da pasta)
+//   ?mae=<id>                a da filha que a Nova demanda vai abrir (máquina da mãe, raiz do repositório dela)
+//   ?maquina=<id>&pasta=<p>  a de uma pasta vista naquela máquina (a Nova demanda)
+// Resposta: { itens: [{ nome, descricao, dica, origem }], chamaOClaude? }. Pede o token das Telas no cabeçalho. Sem
+// `comandos` (motor desligado), a lista vem vazia.
+import { MAC_ID } from './config.js';
+import { sendJson, SESSION_ID } from './http.js';
+import { projectRoot } from './state.js';
+
+/**
+ * @param {object} deps comandos (src/comandos.js, ou null), motor, store, maquinas() (os ids da escolha),
+ *   pastasVistas() (as linhas { maquina, caminho } do banco), hasToken(req, url) e log(linha)
+ */
+export function createComandosRoutes({ comandos, motor, store, maquinas, pastasVistas, hasToken, log = () => {} }) {
+  const erro = (res, status, texto) => sendJson(res, status, { success: false, error: texto });
+  const responder = (res, itens, chamaOClaude = false) =>
+    sendJson(res, 200, { success: true, data: { itens, ...(chamaOClaude && { chamaOClaude }) } });
+
+  async function listar(res, alvo, { nativos, chamaOClaude = false }) {
+    let lista;
+    try {
+      lista = await comandos.listar(alvo);
+    } catch (error) {
+      return erro(res, 502, error.message);
+    }
+    return responder(res, comandos.normalizar(lista, { nativos }), chamaOClaude);
+  }
+
+  async function daSessao(res, id) {
+    if (motor.conhece(id)) {
+      let fonte;
+      try {
+        fonte = await motor.fonteDeComandos(id);
+      } catch (error) {
+        log(`comandos da sessão ${id.slice(0, 8)}: ${error.message}`);
+        return erro(res, 502, error.message);
+      }
+      if (!fonte) return responder(res, []);
+      if (fonte.itens) return responder(res, comandos.normalizar(fonte.itens));
+      return listar(res, fonte, { nativos: true });
+    }
+    const sessao = store.get(id);
+    if (!sessao) return erro(res, 404, 'sessão não encontrada');
+    // De fora: no Mac lista pela pasta, sem nativos (o Claude chama a skill); de outra máquina o painel não manda.
+    if (sessao.machine) return responder(res, []);
+    return listar(res, { maquina: MAC_ID, pasta: sessao.cwd }, { nativos: false, chamaOClaude: true });
+  }
+
+  /** A mesma conferência do POST /api/demandas: a filha abre na máquina da mãe, na raiz do repositório dela. */
+  function daFilha(res, id) {
+    const mae = store.get(id);
+    if (!mae || (mae.machine && !mae.motor)) return erro(res, 404, 'sessão mãe não encontrada');
+    return listar(res, { maquina: mae.machine ?? MAC_ID, pasta: projectRoot(mae.cwd) }, { nativos: true });
+  }
+
+  function daPasta(res, maquina, pasta) {
+    if (!maquinas().includes(maquina)) return erro(res, 400, 'escolha uma máquina da lista');
+    const pastas = pastasVistas().filter((linha) => linha.maquina === maquina).map((linha) => linha.caminho);
+    if (!pastas.includes(pasta)) return erro(res, 400, 'escolha uma pasta de projeto da lista');
+    return listar(res, { maquina, pasta }, { nativos: true });
+  }
+
+  return {
+    /** Devolve false quando o caminho não é desta rota. */
+    async handle(req, res, url) {
+      if (url.pathname !== '/api/comandos' || req.method !== 'GET') return false;
+      if (!hasToken(req, url)) {
+        erro(res, 401, 'token inválido');
+        return true;
+      }
+      if (!comandos) {
+        responder(res, []);
+        return true;
+      }
+      const busca = url.searchParams;
+      const sessao = busca.get('sessao');
+      const mae = busca.get('mae');
+      if (sessao !== null || mae !== null) {
+        const id = sessao ?? mae;
+        if (!SESSION_ID.test(id)) erro(res, 404, 'sessão não encontrada');
+        else await (sessao !== null ? daSessao(res, id) : daFilha(res, id));
+      } else if (busca.get('maquina') && busca.get('pasta')) {
+        await daPasta(res, busca.get('maquina'), busca.get('pasta'));
+      } else {
+        erro(res, 400, 'diga a sessão, a mãe ou a máquina e a pasta');
+      }
+      return true;
+    },
+  };
+}
PATCH
````

- [ ] **Step 4: Rodar e ver passar**

```bash
node --test test/comandos-rotas.test.js
```

Esperado: PASSA (`# pass 6`, `# fail 0`).

- [ ] **Step 5: Commit**

```bash
git add src/comandos-rotas.js test/comandos-rotas.test.js
git commit -m "feat(comandos): rota GET /api/comandos por sessão, mãe ou máquina e pasta conhecidas"
```

---

### Task 5: O servidor (`src/server.js`)

**Files:**
- Modify: `src/server.js`

- [ ] **Step 1: Criar `comandos` e a rota; a descoberta não adota as listagens**

`comandos` nasce depois do `log` (junto do log-job), só com `query` e `claudeBin`; `maquinaPorId` acha a máquina em `carga.maquinas` (o Mac não tem `ssh` e vira `null`; uma máquina que saiu dos Ajustes falha com o motivo). A rota entra depois das de projetos, e a descoberta filtra também `comandos?.listando(f.sessionId)`.

````bash
git apply <<'PATCH'
--- a/src/server.js
+++ b/src/server.js
@@ -42,6 +42,8 @@
 import { createLogJob } from './log-job.js';
 import { sincronizarProjetos } from './projetos.js';
 import { createProjetosRoutes } from './projetos-rotas.js';
+import { createComandos } from './comandos.js';
+import { createComandosRoutes } from './comandos-rotas.js';
 
 const PUBLIC_DIR = fileURLToPath(new URL('../public/', import.meta.url));
 const MAX_HOOK_BODY = 8 * 1024 * 1024;
@@ -210,8 +212,12 @@
 const discovery = createDiscovery({
   bin: claudeBin,
   ignoreCwd: join(DATA_DIR, 'sonda-uso'),
-  // Sessão do motor que o `claude agents` também lista fica com o motor: ele já manda o estado dela.
-  onList: (found) => store.adopt(found.filter((f) => !motor.conhece(f.sessionId)), { transcriptFor: (cwd, id) => transcriptOf(cwd, id) }),
+  // Sessão do motor que o `claude agents` também lista fica com o motor: ele já manda o estado dela. O processo que
+  // lista os comandos de uma pasta (src/comandos.js) não é sessão: não vira cartão.
+  onList: (found) => store.adopt(
+    found.filter((f) => !motor.conhece(f.sessionId) && !comandos?.listando(f.sessionId)),
+    { transcriptFor: (cwd, id) => transcriptOf(cwd, id) },
+  ),
   onError: logError,
 });
 const permissions = createPermissions({ timeoutMs: PERMISSION_WAIT_MS, onChange: () => store.notify() });
@@ -225,7 +231,7 @@
  * Banco do painel (demandas, sessões do motor e a medição de cada turno) e motor de sessões, que abre e conduz
  * sessões pelo Agent SDK com o claude instalado e o login do plano (ADR 0006). Se falharem, só o motor desliga.
  */
-const { banco, motor } = await ligarMotor({
+const { banco, motor, query } = await ligarMotor({
   arquivo: join(DATA_DIR, 'painel.db'),
   claudePath: claudeBin,
   permissions,
@@ -371,6 +377,32 @@
 });
 
 /**
+ * Lista do autocomplete (src/comandos.js): abre o claude na pasta só para pedir os comandos. Sem o SDK ou sem o
+ * claude, `comandos` é null e a rota responde a lista vazia.
+ */
+const comandos = query && claudeBin ? createComandos({
+  query,
+  claudePath: claudeBin,
+  // Como no motor: o cwd do query das listagens de VPS é uma pasta do Mac.
+  pastaLocal: DATA_DIR,
+  maquinaPorId(id) {
+    const maquina = carga.maquinas.find((m) => m.id === id);
+    if (!maquina) throw new Error(`a máquina ${id} não está mais nos Ajustes`);
+    return maquina.ssh ? maquina : null;
+  },
+  log,
+}) : null;
+const comandosRoutes = createComandosRoutes({
+  comandos,
+  motor,
+  store,
+  maquinas: () => maquinasEscolha.map((m) => m.id),
+  pastasVistas: () => banco?.pastasVistas() ?? [],
+  hasToken,
+  log,
+});
+
+/**
  * Log-job (src/log-job.js): LOG_JOB_URL e LOG_JOB_API_KEY vêm do plist (scripts/mac.js). Sem elas, a página de
  * projetos fica sem os registros e a sincronização não roda; o resto segue igual.
  */
@@ -571,6 +603,7 @@
   if (await escolhaRoutes.handle(req, res, url)) return undefined;
   if (await actions.handle(req, res, url)) return undefined;
   if (await projetosRoutes.handle(req, res, url)) return undefined;
+  if (await comandosRoutes.handle(req, res, url)) return undefined;
   if (await cargaRoutes.handle(req, res, url)) return undefined;
   const decisionRoute = pathname.match(/^\/api\/permissions\/([\w-]{1,80})$/);
   const seenRoute = pathname.match(/^\/api\/sessions\/([\w-]{1,80})\/seen$/);
PATCH
````

- [ ] **Step 2: A suíte inteira**

```bash
npm test
```

Esperado: PASSA (`# pass 1062`, `# fail 0`).

- [ ] **Step 3: Conferir com o `claude` de verdade**

Pasta de teste com a skill `eco-teste` (o mesmo `SKILL.md` serve à Task 8):

```bash
mkdir -p /tmp/pr5-fumaca/proj/.claude/skills/eco-teste && printf -- '---\nname: eco-teste\ndescription: Repete as palavras recebidas e diz a palavra-senha girassol. Skill de teste do PR 5.\nargument-hint: "[palavras]"\n---\nRepita as palavras do pedido e diga a palavra-senha: girassol.\n' > /tmp/pr5-fumaca/proj/.claude/skills/eco-teste/SKILL.md
```

Painel de teste (porta 7790, dados temporários, sem Carga, sem descoberta e sem log-job):

```bash
export PAINEL_DIR=$(mktemp -d) && printf '{"port":7790,"token":"%s","features":{"launch":true,"chat":true}}\n' "tok-$(openssl rand -hex 16)" > "$PAINEL_DIR/config.json" && echo "$PAINEL_DIR" && PAINEL_CARGA=0 PAINEL_DESCOBRIR=0 LOG_JOB_URL= npm start
```

Noutro terminal, com o `PAINEL_DIR` impresso acima, a sessão de fora `fora-1` na pasta (pelo hook, como o app faria) e as chamadas:

```bash
for ev in SessionStart UserPromptSubmit; do curl -s -X POST http://127.0.0.1:7790/hook -H 'content-type: application/json' -d "{\"hook_event_name\":\"$ev\",\"session_id\":\"fora-1\",\"cwd\":\"/tmp/pr5-fumaca/proj\",\"source\":\"startup\",\"prompt\":\"teste\"}"; done; echo
T=$(node -p "require('$PAINEL_DIR/config.json').token") && P=$(node -p "encodeURIComponent('/tmp/pr5-fumaca/proj')")
curl -s -H "Authorization: Bearer $T" "http://127.0.0.1:7790/api/comandos?maquina=mac&pasta=$P" | node -e "const d=JSON.parse(require('fs').readFileSync(0)).data; console.log(d.itens.length, d.itens.find(i=>i.nome==='eco-teste'), [...new Set(d.itens.map(i=>i.origem.split(' ')[0]))], d.itens.filter(i=>i.origem==='nativo').map(i=>i.nome))"
curl -s -H "Authorization: Bearer $T" "http://127.0.0.1:7790/api/comandos?sessao=fora-1" | node -e "const d=JSON.parse(require('fs').readFileSync(0)).data; console.log(d.chamaOClaude, d.itens.some(i=>i.origem==='nativo'))"
curl -s -o /dev/null -w '%{http_code} ' -H "Authorization: Bearer $T" "http://127.0.0.1:7790/api/comandos?maquina=mac&pasta=%2Fetc"; curl -s -o /dev/null -w '%{http_code} ' "http://127.0.0.1:7790/api/comandos?maquina=mac&pasta=$P"; curl -s -o /dev/null -w '%{http_code}\n' -H "Authorization: Bearer $T" "http://127.0.0.1:7790/api/comandos?sessao=sumiu"
```

Esperado: `{"success":true}{"success":true}`; na pasta, algumas centenas de itens (363 no Mac em 08/12, menos de 1 s), com `{ nome: 'eco-teste', descricao: 'Repete as palavras recebidas e diz a palavra-senha girassol. Skill de teste do PR 5.', dica: '[palavras]', origem: 'skill' }`, as origens `skill`, `plugin` e `nativo`, e os nativos só entre `compact`, `context`, `usage`, `init`, `security-review` e `recap`; em `fora-1`, `true false`; e `400 401 404`. A segunda chamada à mesma pasta volta na hora (cache). Deixe o painel de teste no ar para as Tasks 7 e 8.

- [ ] **Step 4: Commit**

```bash
git add src/server.js
git commit -m "feat(servidor): rota de comandos e a descoberta sem os processos de listagem"
```

---

### Task 6: As Telas, parte pura (`public/comandos.js`)

**Files:**
- Create: `public/comandos.js`, `test/comandos-tela.test.js`
- Modify: `public/comando.js`, `public/comando-janela.js`

- [ ] **Step 1: Testes da parte pura**

`tokenNoCursor` só com `/` no começo do campo e o cursor no nome; `filtrar` pela ordem começo do nome, começo de trecho (depois de `:` ou `-`), qualquer parte, descrição, sem acento, com a ordem do servidor no empate, o trecho para o negrito e no máximo 50; `completar` troca o token por `/nome ` sem dobrar o espaço; os textos ("Buscando skills do Mac…", "12 comandos"); `moverNaLista` com volta, e o ⌘K usando a mesma conta.

````bash
git apply <<'PATCH'
--- /dev/null
+++ b/test/comandos-tela.test.js
@@ -0,0 +1,66 @@
+// test/comandos-tela.test.js
+import { test } from 'node:test';
+import assert from 'node:assert/strict';
+import { moverNaLista, teclaDoComando } from '../public/comando.js';
+import { buscandoDe, completar, contagem, filtrar, MAX_ITENS, tokenNoCursor } from '../public/comandos.js';
+
+const ITENS = [
+  { nome: 'code-review', descricao: 'Revisa o diff', dica: '[nível]', origem: 'skill' },
+  { nome: 'pr-commit', descricao: 'Faz o commit', dica: '', origem: 'plugin everything-claude-code' },
+  { nome: 'codex:rescue', descricao: 'Passa a tarefa ao Codex', dica: '', origem: 'plugin codex' },
+  { nome: 'compact', descricao: 'Resume a conversa', dica: '', origem: 'nativo' },
+  { nome: 'context', descricao: 'Mostra o contexto usado', dica: '', origem: 'nativo' },
+  { nome: 'revisão', descricao: 'Revisa a ortografia', dica: '', origem: 'skill' },
+];
+const nomes = (lista) => lista.map((item) => item.nome);
+
+test('tokenNoCursor: só com "/" no começo do campo e o cursor no nome', () => {
+  assert.deepEqual(tokenNoCursor('/co', 3), { inicio: 0, fim: 3, busca: 'co' });
+  assert.deepEqual(tokenNoCursor('/', 1), { inicio: 0, fim: 1, busca: '' });
+  assert.deepEqual(tokenNoCursor('/code-review o PR', 4), { inicio: 0, fim: 12, busca: 'code-review' });
+  assert.equal(tokenNoCursor('/code-review o PR', 14), null);
+  assert.equal(tokenNoCursor('/co', 0), null);
+  assert.equal(tokenNoCursor('olha /co', 8), null);
+  assert.equal(tokenNoCursor(' /co', 4), null);
+  assert.equal(tokenNoCursor('', 0), null);
+});
+
+test('filtrar: começo do nome, começo de um trecho, qualquer parte, descrição; sem acento; ordem do servidor no empate', () => {
+  assert.deepEqual(nomes(filtrar(ITENS, 'co')), ['code-review', 'codex:rescue', 'compact', 'context', 'pr-commit']);
+  assert.deepEqual(nomes(filtrar(ITENS, 'res')), ['codex:rescue', 'compact']);
+  assert.deepEqual(nomes(filtrar(ITENS, 'REVISAO')), ['revisão']);
+  assert.deepEqual(nomes(filtrar(ITENS, 'revi')), ['revisão', 'code-review']);
+  assert.deepEqual(nomes(filtrar(ITENS, '')), nomes(ITENS));
+  assert.deepEqual(filtrar(ITENS, 'nada'), []);
+});
+
+test('filtrar: o trecho achado no nome (para o negrito) e no máximo 50 itens', () => {
+  const [primeiro, , , , ultimo] = filtrar(ITENS, 'co');
+  assert.deepEqual(primeiro.trecho, [0, 2]);
+  assert.deepEqual(ultimo.trecho, [3, 5]);
+  assert.equal(filtrar(ITENS, 'resume')[0].trecho, null);
+  assert.equal(filtrar(ITENS, '')[0].trecho, null);
+  const muitos = Array.from({ length: 80 }, (_, i) => ({ nome: `skill-${i}`, descricao: '', dica: '', origem: 'skill' }));
+  assert.equal(filtrar(muitos, 'skill').length, MAX_ITENS);
+});
+
+test('completar: troca o token por "/nome " e põe o cursor depois do espaço, sem dobrar o espaço', () => {
+  assert.deepEqual(completar('/co', { fim: 3 }, { nome: 'code-review' }), { texto: '/code-review ', cursor: 13 });
+  assert.deepEqual(completar('/co o PR 88', { fim: 3 }, { nome: 'code-review' }), { texto: '/code-review o PR 88', cursor: 13 });
+});
+
+test('textos: de onde busca e a contagem', () => {
+  assert.equal(buscandoDe(null), 'Buscando skills do Mac…');
+  assert.equal(buscandoDe('mac'), 'Buscando skills do Mac…');
+  assert.equal(buscandoDe('vps-dev'), 'Buscando skills da vps-dev…');
+  assert.equal(contagem(1), '1 comando');
+  assert.equal(contagem(12), '12 comandos');
+});
+
+test('moverNaLista: volta nas pontas; sem marcado, ↓ vai ao primeiro e ↑ ao último; o ⌘K usa a mesma conta', () => {
+  assert.equal(moverNaLista(-1, 5, 1), 0);
+  assert.equal(moverNaLista(-1, 5, -1), 4);
+  assert.equal(moverNaLista(4, 5, 1), 0);
+  assert.equal(moverNaLista(0, 5, -1), 4);
+  assert.deepEqual(teclaDoComando({ key: 'ArrowUp' }, { indice: 0, total: 3 }), { tipo: 'mover', indice: 2 });
+});
PATCH
````

- [ ] **Step 2: Rodar e ver falhar**

```bash
node --test test/comandos-tela.test.js
```

Esperado: FALHA (`# fail 1`), com `Cannot find module '…/public/comandos.js'`.

- [ ] **Step 3: `moverNaLista` e os exports do ⌘K**

````bash
git apply <<'PATCH'
--- a/public/comando.js
+++ b/public/comando.js
@@ -7,7 +7,7 @@
 import { VISOES } from './navegacao.js';
 
 /** Texto para comparar: sem acento e em minúsculas, com o índice de cada letra no original (para marcar o trecho). */
-function dobrar(texto) {
+export function dobrar(texto) {
   let dobrado = '';
   const origem = [];
   Array.from(String(texto ?? '')).reduce((indice, letra) => {
@@ -19,8 +19,8 @@
   return { dobrado, origem, tamanho: String(texto ?? '').length };
 }
 
-/** [início, fim) do trecho achado no texto original, ou null. */
-function trechoDe(texto, busca) {
+/** [início, fim) do trecho achado no texto original, ou null. `busca` já dobrada. */
+export function trechoDe(texto, busca) {
   const { dobrado, origem, tamanho } = dobrar(texto);
   const onde = dobrado.indexOf(busca);
   if (onde < 0) return null;
@@ -216,6 +216,12 @@
  * @param {{ indice: number, total: number, mac?: boolean }} lista indice: o item escolhido (-1: nenhum)
  * @returns {{ tipo: 'mover', indice: number } | { tipo: 'agir' | 'principal' | 'prender' } | null}
  */
+/** O índice depois de uma seta (passo 1 ou -1), com volta; sem nenhum marcado, ↓ vai ao primeiro e ↑ ao último. */
+export function moverNaLista(indice, total, passo) {
+  const de = indice < 0 ? (passo > 0 ? -1 : 0) : indice;
+  return (de + passo + total) % total;
+}
+
 export function teclaDoComando(evento, { indice, total, mac = false }) {
   if (evento.key === 'Tab') return { tipo: 'prender' };
   if (evento.key === 'Enter') {
@@ -224,6 +230,5 @@
   }
   const passo = { ArrowDown: 1, ArrowUp: -1 }[evento.key];
   if (!passo || total === 0) return null;
-  const de = indice < 0 ? (passo > 0 ? -1 : 0) : indice;
-  return { tipo: 'mover', indice: (de + passo + total) % total };
+  return { tipo: 'mover', indice: moverNaLista(indice, total, passo) };
 }
PATCH
````
````bash
git apply <<'PATCH'
--- a/public/comando-janela.js
+++ b/public/comando-janela.js
@@ -12,8 +12,8 @@
 /** Quanto tempo o G espera a letra da visão. */
 const ESPERA_DO_G_MS = 1500;
 
-/** O texto com o trecho achado em negrito (só nós de texto, nada de innerHTML). */
-function comTrecho(texto, trecho) {
+/** O texto com o trecho achado em negrito (só nós de texto, nada de innerHTML). Também na lista de comandos. */
+export function comTrecho(texto, trecho) {
   const caixa = el('span', 'comando-texto');
   if (!trecho) {
     caixa.textContent = texto;
PATCH
````

- [ ] **Step 4: `public/comandos.js`**

````bash
git apply <<'PATCH'
--- /dev/null
+++ b/public/comandos.js
@@ -0,0 +1,56 @@
+// Autocomplete de skills e comandos (spec do PR 5, 4.5): o nome em digitação, o filtro, a troca no campo e os textos.
+// Puro, sem DOM: comandos-view.js desenha a lista e liga o teclado. A busca sem acento e o trecho em negrito são os
+// do comando ⌘K (comando.js).
+import { dobrar, trechoDe } from './comando.js';
+
+export const MAX_ITENS = 50;
+
+/**
+ * O nome do comando em digitação: só quando o campo começa por "/" e o cursor está no nome, antes de qualquer espaço
+ * (o CLI só expande uma mensagem que começa pelo comando).
+ * @returns {{ inicio: number, fim: number, busca: string } | null}
+ */
+export function tokenNoCursor(texto, cursor) {
+  if (!String(texto ?? '').startsWith('/')) return null;
+  const espaco = texto.search(/\s/);
+  const fim = espaco < 0 ? texto.length : espaco;
+  if (cursor < 1 || cursor > fim) return null;
+  return { inicio: 0, fim, busca: texto.slice(1, fim) };
+}
+
+/**
+ * Os itens que casam com a busca, sem diferença de acento e de maiúsculas: começo do nome, começo de um trecho
+ * (depois de ":" ou "-"), qualquer parte do nome e, por último, a descrição. No mesmo nível vale a ordem do servidor.
+ * Cada item ganha `trecho` ([início, fim) no nome, para o negrito) ou null.
+ */
+export function filtrar(itens, busca) {
+  const alvo = dobrar(busca).dobrado;
+  const nivel = (item) => {
+    const nome = dobrar(item.nome).dobrado;
+    if (nome.startsWith(alvo)) return 0;
+    if (nome.split(/[:-]/).slice(1).some((trecho) => trecho.startsWith(alvo))) return 1;
+    if (nome.includes(alvo)) return 2;
+    return dobrar(item.descricao).dobrado.includes(alvo) ? 3 : -1;
+  };
+  return itens
+    .map((item, ordem) => ({ item, ordem, nivel: nivel(item) }))
+    .filter(({ nivel: n }) => n >= 0)
+    .sort((a, b) => a.nivel - b.nivel || a.ordem - b.ordem)
+    .slice(0, MAX_ITENS)
+    .map(({ item }) => ({ ...item, trecho: alvo ? trechoDe(item.nome, alvo) : null }));
+}
+
+/** O campo com o token trocado por "/nome " e o cursor logo depois do espaço. */
+export function completar(texto, token, item) {
+  const inicio = `/${item.nome} `;
+  return { texto: inicio + texto.slice(token.fim).trimStart(), cursor: inicio.length };
+}
+
+/** "Buscando skills do Mac…" ou "…da vps-dev…" (o id da máquina; null é o Mac). */
+export const buscandoDe = (maquina) => (!maquina || maquina === 'mac' ? 'Buscando skills do Mac…' : `Buscando skills da ${maquina}…`);
+
+/** O que o aria-live lê quando a lista muda. */
+export const contagem = (total) => (total === 1 ? '1 comando' : `${total} comandos`);
+
+/** O rodapé da lista de uma sessão de fora: lá o comando não expande; quem lê a skill é o Claude. */
+export const NOTA_DE_FORA = 'o Claude chama a skill';
PATCH
````

- [ ] **Step 5: Rodar e ver passar (com os testes do ⌘K)**

```bash
node --test test/comandos-tela.test.js test/comando.test.js
```

Esperado: PASSA (`# pass 21`, `# fail 0`).

- [ ] **Step 6: Commit**

```bash
git add public/comandos.js public/comando.js public/comando-janela.js test/comandos-tela.test.js
git commit -m "feat(telas): token, filtro e troca do autocomplete de comandos; moverNaLista compartilhado com o ⌘K"
```

---

### Task 7: A lista nos três campos

**Files:**
- Create: `public/comandos-view.js`, `public/comandos.css`
- Modify: `public/tokens.css`, `public/index.html`, `public/detail-chat.js`, `public/detail.js`, `public/session-actions.js`, `public/detail-modo.js`

- [ ] **Step 1: O DOM e o teclado (`public/comandos-view.js`)**

Combobox com listbox (`aria-activedescendant`): o foco fica sempre no campo. Modos da caixa (`data-modo`): `lista`, `buscando` (a linha "Buscando skills do Mac…" quando o dono digita `/` antes de a lista chegar), `dica` (depois de completar, o `/nome` e a dica apagada, até a próxima tecla) e escondida. O `keydown` fica na captura (Esc fecha só a lista; ↑/↓ andam com volta; Enter sem Shift e Tab completam), e o `mousedown` na lista não tira o foco. A busca é a cada foco e a cada `atualizar()`; resposta de uma chave que já não é a atual é ignorada; falha não deixa lista nem aviso.

````bash
git apply <<'PATCH'
--- /dev/null
+++ b/public/comandos-view.js
@@ -0,0 +1,198 @@
+// A lista de skills e comandos acima de um campo de texto (spec do PR 5, 4.5; quadros Main, NovaDemanda e Celular do
+// layout). Combobox com listbox (aria-activedescendant): o foco fica sempre no campo. comandos.js decide o token, o
+// filtro e a troca; aqui só o DOM, o teclado e a busca (GET /api/comandos, a cada foco e a cada `atualizar()`).
+import { comTrecho } from './comando-janela.js';
+import { moverNaLista } from './comando.js';
+import { buscandoDe, completar, contagem, filtrar, NOTA_DE_FORA, tokenNoCursor } from './comandos.js';
+import { el } from './format.js';
+
+let serie = 0;
+/** As teclas que só mexem o cursor: a lista se refaz pelo token novo. */
+const DO_CURSOR = new Set(['ArrowLeft', 'ArrowRight', 'Home', 'End']);
+
+/**
+ * Liga a lista a um campo. O pai do campo é a âncora: a lista abre acima dele (classe comandos-ancora no CSS).
+ * @param {HTMLTextAreaElement} campo
+ * @param {{ api: object, rota: () => string | null, maquina: () => string | null }} opcoes rota(): o GET deste campo
+ *   agora (null: sem lista); maquina(): o id da máquina, para a linha "Buscando…" (null é o Mac)
+ * @returns {{ atualizar: () => Promise<void> }} atualizar(): pede a lista de novo (troca de pasta ou de máquina)
+ */
+export function ligarComandos(campo, { api, rota, maquina }) {
+  serie += 1;
+  const idLista = `comandos-${serie}`;
+  const caixa = el('div', 'comandos');
+  const aviso = el('p', 'comandos-aviso');
+  const lista = el('ul', 'comandos-lista');
+  const rodape = el('div', 'comandos-rodape');
+  const conta = el('span', 'comandos-conta');
+  const nota = el('span', 'comandos-nota');
+  lista.id = idLista;
+  lista.setAttribute('role', 'listbox');
+  lista.setAttribute('aria-label', 'Skills e comandos');
+  conta.setAttribute('role', 'status');
+  rodape.append(conta, nota);
+  caixa.append(aviso, lista, rodape);
+  caixa.hidden = true;
+  campo.parentElement.classList.add('comandos-ancora');
+  campo.parentElement.append(caixa);
+  campo.setAttribute('role', 'combobox');
+  campo.setAttribute('aria-autocomplete', 'list');
+  campo.setAttribute('aria-controls', idLista);
+  campo.setAttribute('aria-expanded', 'false');
+
+  /** A última lista que chegou ({ chave, itens, chamaOClaude }) e a chave da busca em andamento. */
+  let resposta = null;
+  let pedida = null;
+  let achados = [];
+  let indice = -1;
+  /** Depois de completar: o nome e a dica, até o dono digitar. Esc fecha a lista até a próxima tecla. */
+  let dica = null;
+  let fechadaPeloEsc = false;
+
+  function mostrar(modo) {
+    caixa.hidden = !modo;
+    caixa.dataset.modo = modo ?? '';
+    aviso.hidden = modo === 'lista';
+    lista.hidden = modo !== 'lista';
+    rodape.hidden = modo !== 'lista';
+    campo.setAttribute('aria-expanded', String(modo === 'lista'));
+    if (modo !== 'lista') campo.removeAttribute('aria-activedescendant');
+  }
+
+  function linha(item, i) {
+    const li = el('li', 'comandos-item');
+    li.id = `${idLista}-${i}`;
+    li.dataset.indice = String(i);
+    li.setAttribute('role', 'option');
+    // O trecho vem no nome sem a barra: no "/nome" ele anda uma letra.
+    const nome = comTrecho(`/${item.nome}`, item.trecho && [item.trecho[0] + 1, item.trecho[1] + 1]);
+    nome.classList.add('comandos-nome');
+    // O selo diz só o tipo: o nome do plugin é longo e já abre a descrição; inteiro, ele fica no title.
+    const tipo = item.origem.split(' ')[0];
+    const selo = el('span', 'comandos-selo', tipo);
+    selo.dataset.origem = tipo;
+    selo.title = item.origem;
+    const topo = el('span', 'comandos-topo');
+    topo.append(nome, selo);
+    if (item.dica) topo.append(el('span', 'comandos-dica', item.dica));
+    li.append(topo);
+    if (item.descricao) li.append(el('span', 'comandos-descricao', item.descricao));
+    return li;
+  }
+
+  function marcar(i) {
+    indice = i;
+    lista.querySelectorAll('.comandos-item').forEach((li) => li.setAttribute('aria-selected', String(Number(li.dataset.indice) === i)));
+    const marcado = lista.querySelector('[aria-selected="true"]');
+    if (!marcado) return;
+    campo.setAttribute('aria-activedescendant', marcado.id);
+    marcado.scrollIntoView({ block: 'nearest' });
+  }
+
+  function pintar() {
+    if (dica) {
+      aviso.replaceChildren(el('span', 'comandos-nome', `/${dica.nome}`), ' ', el('span', 'comandos-dica', dica.dica));
+      mostrar('dica');
+      return;
+    }
+    const token = document.activeElement === campo && !fechadaPeloEsc ? tokenNoCursor(campo.value, campo.selectionStart) : null;
+    if (token && !resposta && pedida) {
+      aviso.textContent = buscandoDe(maquina());
+      mostrar('buscando');
+      return;
+    }
+    achados = token && resposta ? filtrar(resposta.itens, token.busca) : [];
+    if (!achados.length) {
+      mostrar(null);
+      return;
+    }
+    lista.replaceChildren(...achados.map(linha));
+    conta.textContent = contagem(achados.length);
+    nota.textContent = resposta.chamaOClaude ? NOTA_DE_FORA : '';
+    mostrar('lista');
+    marcar(0);
+  }
+
+  async function buscar() {
+    const chave = rota();
+    if (!chave) {
+      resposta = null;
+      pintar();
+      return;
+    }
+    if (pedida === chave) return;
+    if (resposta?.chave !== chave) resposta = null;
+    pedida = chave;
+    pintar();
+    try {
+      const { itens, chamaOClaude } = await api.get(chave);
+      // Pasta, máquina ou sessão trocou no meio: a resposta velha não vale.
+      if (chave === rota()) resposta = { chave, itens, chamaOClaude: chamaOClaude === true };
+    } catch {
+      // Falha (CLI velho, ssh fora, tempo esgotado): sem lista e sem aviso; o motivo fica no log do servidor e o
+      // próximo foco tenta de novo. O campo segue como antes, e um comando digitado à mão vai igual.
+    } finally {
+      if (pedida === chave) pedida = null;
+      pintar();
+    }
+  }
+
+  function escolher(i) {
+    const token = tokenNoCursor(campo.value, campo.selectionStart);
+    const item = achados[i];
+    if (!token || !item) return;
+    const { texto, cursor } = completar(campo.value, token, item);
+    campo.value = texto;
+    campo.setSelectionRange(cursor, cursor);
+    // O input avisa quem ouve o campo (o botão Enviar); depois dele, a dica fica até a próxima tecla.
+    campo.dispatchEvent(new Event('input', { bubbles: true }));
+    dica = item.dica ? { nome: item.nome, dica: item.dica } : null;
+    pintar();
+  }
+
+  // Na captura: o keydown de envio do campo (detail-chat.js) vem depois e vê o defaultPrevented.
+  campo.addEventListener('keydown', (event) => {
+    if (event.isComposing || caixa.hidden) return;
+    if (event.key === 'Escape') {
+      // Fecha só a lista: o preventDefault segura o Esc do modal e do painel.
+      event.preventDefault();
+      dica = null;
+      fechadaPeloEsc = true;
+      mostrar(null);
+      return;
+    }
+    if (caixa.dataset.modo !== 'lista') return;
+    const passo = { ArrowDown: 1, ArrowUp: -1 }[event.key];
+    if (passo) {
+      event.preventDefault();
+      marcar(moverNaLista(indice, achados.length, passo));
+    } else if ((event.key === 'Enter' && !event.shiftKey) || event.key === 'Tab') {
+      event.preventDefault();
+      escolher(indice);
+    }
+  }, { capture: true });
+  campo.addEventListener('keyup', (event) => { if (DO_CURSOR.has(event.key)) pintar(); });
+  campo.addEventListener('input', () => {
+    dica = null;
+    fechadaPeloEsc = false;
+    pintar();
+  });
+  campo.addEventListener('click', pintar);
+  campo.addEventListener('focus', buscar);
+  campo.addEventListener('blur', () => {
+    dica = null;
+    mostrar(null);
+  });
+  // O ponteiro escolhe sem tirar o foco do campo; rolar a lista não escolhe (o click só vem do toque parado).
+  lista.addEventListener('mousedown', (event) => event.preventDefault());
+  lista.addEventListener('pointermove', (event) => {
+    const li = event.target.closest('.comandos-item');
+    if (li && Number(li.dataset.indice) !== indice) marcar(Number(li.dataset.indice));
+  });
+  lista.addEventListener('click', (event) => {
+    const li = event.target.closest('.comandos-item');
+    if (li) escolher(Number(li.dataset.indice));
+  });
+
+  return { atualizar: buscar };
+}
PATCH
````

- [ ] **Step 2: O visual (`public/comandos.css`, `public/tokens.css`)**

A caixa abre acima do campo (`bottom: calc(100% + 8px)`); no chat, até o botão Enviar (`right: 98px`). Item marcado com o fundo e a borda da marca e a descrição em até 3 linhas; selos `skill` (marca), `plugin` (azul) e `nativo` (contorno); o nome com reticências antes do selo; a roda da linha "Buscando…" para com `prefers-reduced-motion`. Até 720 px: itens de 44 px, a lista na largura do campo e sem a dica na linha do item.

````bash
git apply <<'PATCH'
--- /dev/null
+++ b/public/comandos.css
@@ -0,0 +1,64 @@
+/* Lista de skills e comandos acima do campo (comandos-view.js; quadros Main, NovaDemanda e Celular do PR 5). */
+.comandos-ancora { position: relative; }
+.launch-field > .comandos-ancora > textarea, .livre-campo > .comandos-ancora > textarea { display: block; width: 100%; box-sizing: border-box; }
+
+.comandos {
+  position: absolute;
+  left: 0;
+  right: 0;
+  bottom: calc(100% + var(--cb-esp-2));
+  z-index: 5;
+  overflow: hidden;
+  border: var(--cb-vidro-borda);
+  border-radius: var(--cb-raio-g);
+  background: var(--cb-comandos-fundo);
+  box-shadow: var(--cb-comandos-sombra);
+  color: var(--cb-tinta);
+  font: 400 var(--cb-letra) / 1.4 var(--cb-fonte-texto);
+}
+.comandos[hidden], .comandos [hidden] { display: none; }
+/* No detalhe a lista não cobre o botão Enviar, ao lado do campo. */
+.chat-row > .comandos { right: 98px; }
+.comandos[data-modo='buscando'], .comandos[data-modo='dica'] { right: auto; border-radius: var(--cb-raio-m); }
+
+.comandos-aviso { display: flex; align-items: center; gap: var(--cb-esp-2); min-height: 40px; margin: 0; padding: 0 var(--cb-esp-4); color: var(--cb-tinta-suave); white-space: nowrap; }
+.comandos[data-modo='buscando'] .comandos-aviso::before {
+  content: '';
+  width: 12px;
+  height: 12px;
+  border: 2px solid var(--cb-linha-forte);
+  border-top-color: var(--cb-marca-claro);
+  border-radius: var(--cb-raio-pilula);
+  animation: comandos-gira 0.9s linear infinite;
+}
+@keyframes comandos-gira { to { transform: rotate(360deg); } }
+
+.comandos-lista { max-height: min(340px, 45vh); margin: 0; padding: 6px; overflow-y: auto; list-style: none; display: flex; flex-direction: column; gap: 2px; }
+.comandos-item { flex: none; display: flex; flex-direction: column; justify-content: center; gap: var(--cb-esp-1); min-height: 40px; box-sizing: border-box; padding: 6px var(--cb-esp-3); border: 1px solid transparent; border-radius: var(--cb-raio-item); cursor: pointer; }
+.comandos-item[aria-selected='true'] { border-color: color-mix(in srgb, var(--cb-marca) 45%, transparent); background: color-mix(in srgb, var(--cb-marca) 14%, transparent); }
+.comandos-topo { display: flex; align-items: center; gap: var(--cb-esp-2); min-width: 0; }
+.comandos-nome, .comandos-nome.comando-texto { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font: 400 var(--cb-letra-m) / 1.4 var(--cb-fonte-codigo); color: var(--cb-tinta-item); }
+.comandos-nome strong { font-weight: 400; color: var(--cb-marca-claro); }
+.comandos-item[aria-selected='true'] .comandos-nome { color: var(--cb-tinta-forte); }
+.comandos-selo { flex: none; padding: 1px var(--cb-esp-2); border-radius: var(--cb-raio-pilula); font-size: var(--cb-letra-mini); font-weight: 600; white-space: nowrap; }
+.comandos-selo[data-origem='skill'] { background: color-mix(in srgb, var(--cb-marca) 18%, transparent); color: var(--cb-marca-claro); }
+.comandos-selo[data-origem='plugin'] { background: color-mix(in srgb, var(--cb-terminou) 16%, transparent); color: var(--cb-link); }
+.comandos-selo[data-origem='nativo'] { border: 1px solid var(--cb-linha-forte); color: var(--cb-tinta-dim); }
+.comandos-dica { margin-left: auto; flex: 0 10 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font: 400 var(--cb-letra-p) / 1.4 var(--cb-fonte-codigo); color: var(--cb-tinta-apagada); }
+.comandos-aviso .comandos-dica { margin-left: 0; }
+/* A descrição numa linha com reticências; a do item marcado, inteira até 3 linhas. */
+.comandos-descricao { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; color: var(--cb-tinta-apagada); }
+.comandos-item[aria-selected='true'] .comandos-descricao { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 3; white-space: normal; color: var(--cb-tinta-suave); }
+
+.comandos-rodape { display: flex; gap: var(--cb-esp-4); padding: var(--cb-esp-2) 18px; border-top: 1px solid var(--cb-linha); font-size: var(--cb-letra-p); color: var(--cb-tinta-apagada); }
+.comandos-conta { color: var(--cb-tinta-suave); }
+.comandos-nota { margin-left: auto; }
+
+@media (max-width: 720px) {
+  .chat-row > .comandos { right: 0; }
+  .comandos-item { min-height: 44px; }
+  .comandos-topo .comandos-dica { display: none; }
+}
+@media (prefers-reduced-motion: reduce) {
+  .comandos[data-modo='buscando'] .comandos-aviso::before { animation: none; }
+}
PATCH
````
````bash
git apply <<'PATCH'
--- a/public/tokens.css
+++ b/public/tokens.css
@@ -254,4 +254,10 @@
   --cb-compacta-aberta: rgba(237, 235, 250, 0.7);
   /* A lista fica apagada enquanto o detalhe é o foco; volta inteira sob o ponteiro ou com o foco do teclado dentro. */
   --cb-compacta-apagada: 0.55;
+}
+
+/* Lista de skills e comandos (quadros do PR 5): o vidro quase opaco por cima da conversa e a sombra que a solta dela. */
+:root {
+  --cb-comandos-fundo: linear-gradient(170deg, rgba(42, 45, 92, 0.97), rgba(20, 22, 52, 0.98));
+  --cb-comandos-sombra: inset 0 1px 0 rgba(255, 255, 255, 0.14), 0 24px 60px rgba(0, 0, 0, 0.5);
 }
PATCH
````

- [ ] **Step 3: Os campos (`public/index.html`)**

`#launch-prompt` e `#livre-pedido` saem do `<label>` para um `div.comandos-ancora`, com `<label for>`; a folha `comandos.css` entra depois de `comando.css`.

````bash
git apply <<'PATCH'
--- a/public/index.html
+++ b/public/index.html
@@ -31,6 +31,7 @@
   <link rel="stylesheet" href="ajustes.css">
   <link rel="stylesheet" href="vazio.css">
   <link rel="stylesheet" href="comando.css">
+  <link rel="stylesheet" href="comandos.css">
   <link rel="stylesheet" href="detail.css">
   <link rel="stylesheet" href="modos.css">
   <link rel="stylesheet" href="projetos.css">
@@ -340,9 +341,11 @@
           <div id="launch-modelos" class="launch-pilulas" role="group" aria-labelledby="launch-modelo-rotulo"></div>
           <p id="launch-modelo-ajuda" class="launch-modo-ajuda" hidden>Investigação e Análise começam com Opus; você pode trocar.</p>
         </div>
-        <label class="launch-field">Primeiro pedido
-          <textarea id="launch-prompt" class="launch-input" rows="4" maxlength="4000"></textarea>
-        </label>
+        <!-- A lista de comandos (comandos-view.js) abre acima do campo, fora do <label>: o nome do campo fica só o rótulo. -->
+        <div class="launch-field">
+          <label for="launch-prompt">Primeiro pedido</label>
+          <div class="comandos-ancora"><textarea id="launch-prompt" class="launch-input" rows="4" maxlength="4000"></textarea></div>
+        </div>
         <label class="launch-vigiar"><input id="launch-watch" class="setting-switch" type="checkbox" role="switch" checked> <span>Vigiar (avisar quando precisar de você)</span></label>
         <div class="launch-botoes">
           <button id="launch-cancel" class="launch-cancelar" type="button">Cancelar</button>
@@ -363,9 +366,10 @@
         </div>
       </header>
       <form id="livre-form" class="livre-form">
-        <label class="livre-campo">Pedido da sessão Livre
-          <textarea id="livre-pedido" class="livre-input" rows="4" maxlength="4000" aria-describedby="livre-dica"></textarea>
-        </label>
+        <div class="livre-campo">
+          <label for="livre-pedido">Pedido da sessão Livre</label>
+          <div class="comandos-ancora"><textarea id="livre-pedido" class="livre-input" rows="4" maxlength="4000" aria-describedby="livre-dica"></textarea></div>
+        </div>
         <span id="livre-dica" class="livre-dica"></span>
         <label id="livre-anexar-linha" class="livre-anexar"><input id="livre-anexar" type="checkbox" checked> <span id="livre-anexar-texto"></span></label>
         <details id="livre-previa" class="motor-entrega livre-previa">
PATCH
````

- [ ] **Step 4: Ligar a lista em cada campo**

O chat do detalhe (`?sessao=`, a máquina da sessão; o Enter de envio para em `defaultPrevented`), o Esc do detalhe (para em `defaultPrevented`), a Nova demanda (`?mae=` na filha, senão `?maquina=&pasta=` do cartão marcado; `marcar()` chama `atualizar()`) e o pedido da Livre (`?sessao=` da sessão de leitura).

````bash
git apply <<'PATCH'
--- a/public/detail-chat.js
+++ b/public/detail-chat.js
@@ -2,6 +2,7 @@
 // painel: as últimas mensagens mandadas daqui, com a situação de cada uma (entregue, na fila, descartada). A caixa
 // "Vigiar também" liga a vigia junto com a mensagem; some quando a sessão já é vigiada ou não dá para mandar.
 import { rotaDaSessao } from './acoes.js';
+import { ligarComandos } from './comandos-view.js';
 import { el } from './format.js';
 
 const $ = (id) => document.getElementById(id);
@@ -53,6 +54,8 @@
   let feedback = '';
   let vigiada = false;
   let nome = '';
+  /** A máquina da sessão aberta (null no Mac), para a linha "Buscando skills da …". */
+  let maquina = null;
 
   const sync = () => {
     const usable = state === 'ready' || state === 'busy';
@@ -96,6 +99,7 @@
     // `watched` só vem quando verdadeiro.
     vigiada = data.watched === true;
     if (data.name) nome = data.name;
+    maquina = data.machine ?? null;
     if (Array.isArray(data.chatHistory)) fillHistory(data.chatHistory);
     sync();
   }
@@ -107,6 +111,7 @@
     state = 'none';
     vigiada = false;
     nome = '';
+    maquina = null;
     fillHistory([]);
     sync();
   }
@@ -136,13 +141,20 @@
 
   form.addEventListener('submit', (event) => { event.preventDefault(); send(); });
   input.addEventListener('input', () => { feedback = ''; sync(); });
-  // Enter manda; Shift+Enter quebra a linha.
+  // Enter manda; Shift+Enter quebra a linha. Com a lista de comandos aberta, o Enter completa (ela o marca antes).
   input.addEventListener('keydown', (event) => {
-    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
+    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing && !event.defaultPrevented) {
       event.preventDefault();
       send();
     }
   });
 
+  // Em sessão remota o campo fica desabilitado e não recebe foco: a lista nem é pedida.
+  ligarComandos(input, {
+    api,
+    rota: () => (sessionId() ? `/api/comandos?sessao=${encodeURIComponent(sessionId())}` : null),
+    maquina: () => maquina,
+  });
+
   return { fill, reset, focar, disponivel: () => !section.hidden, temTexto: () => sending || input.value.trim() !== '' };
 }
PATCH
````
````bash
git apply <<'PATCH'
--- a/public/detail.js
+++ b/public/detail.js
@@ -514,7 +514,8 @@
   });
   // Painel lateral (não modal): Esc fecha, a não ser que haja uma janela por cima (ela trata o próprio Esc).
   document.addEventListener('keydown', (event) => {
-    if (event.key !== 'Escape' || !dialog.open || dialog.matches(':modal') || !podeFechar()) return;
+    // defaultPrevented: o Esc já fechou a lista de comandos do campo (comandos-view.js).
+    if (event.key !== 'Escape' || event.defaultPrevented || !dialog.open || dialog.matches(':modal') || !podeFechar()) return;
     if (document.querySelector('dialog:modal:not(#detail)')) return;
     event.preventDefault();
     close();
PATCH
````
````bash
git apply <<'PATCH'
--- a/public/session-actions.js
+++ b/public/session-actions.js
@@ -1,6 +1,7 @@
 // Abrir demanda nova (janela "Nova demanda") e a linha de ações do detalhe: vigiar, + demanda filha, arquivar no
 // painel, fechar e apagar. Cada botão aparece só com o ajuste dele ligado; vigiar e arquivar valem sempre.
 // Fechar e apagar não têm volta: passam por uma janela de confirmação. Arquivar desfaz com um toque.
+import { ligarComandos } from './comandos-view.js';
 import { fecharAoTocarFora } from './fechar-fora.js';
 import { CONFIRMAR, DESFAZER, rotaDaSessao, textoFeito, verboDe } from './acoes.js';
 import { confirmar } from './confirmacao.js';
@@ -93,7 +94,22 @@
     return botao;
   }
 
-  /** Só troca a marcação (o foco fica no cartão tocado), o caminho da máquina marcada e o texto do botão. */
+  /** O GET da lista de comandos do pedido: a filha pela mãe, a demanda nova pela máquina e pela pasta marcadas. */
+  function rotaDosComandos() {
+    if (parent) return `/api/comandos?mae=${encodeURIComponent(parent.id)}`;
+    const escolhida = marcada();
+    return escolhida ? `/api/comandos?maquina=${encodeURIComponent(escolhida.id)}&pasta=${encodeURIComponent(escolhida.pasta)}` : null;
+  }
+  const comandos = ligarComandos(prompt, {
+    api,
+    rota: rotaDosComandos,
+    maquina: () => (parent ? parent.machine ?? null : marcada()?.id ?? null),
+  });
+
+  /**
+   * Só troca a marcação (o foco fica no cartão tocado), o caminho da máquina marcada e o texto do botão. A lista de
+   * comandos vem de novo: a máquina ou a pasta mudou.
+   */
   function marcar() {
     const escolhida = marcada();
     cartoes.querySelectorAll('.launch-maquina').forEach((botao) => botao.setAttribute('aria-pressed', String(botao.dataset.maquina === maquina)));
@@ -103,6 +119,7 @@
     if (escolhida && !escolhida.elegivel) submit.setAttribute('aria-describedby', 'launch-porque');
     else submit.removeAttribute('aria-describedby');
     sync();
+    comandos.atualizar();
   }
 
   function montarMaquinas() {
PATCH
````
````bash
git apply <<'PATCH'
--- a/public/detail-modo.js
+++ b/public/detail-modo.js
@@ -1,6 +1,7 @@
 // O modo e a demanda no detalhe de uma sessão do motor (spec 3.9; quadros Investigacao, Entrega, Livre e Celular):
 // as pílulas, o bloco Modo, a faixa de concluir, a entrega mais nova, a proposta do Claude e a janela Passar para
 // Livre. Os textos vêm de modos.js; aqui só o DOM e as rotas. Todo texto vai por textContent (o markdown também).
+import { ligarComandos } from './comandos-view.js';
 import { fecharAoTocarFora } from './fechar-fora.js';
 import { el } from './format.js';
 import { rotaDaSessao } from './acoes.js';
@@ -99,6 +100,12 @@
     }
   });
   pedido.addEventListener('input', syncLivre);
+  // A sessão Livre nasce na máquina e na pasta da de leitura: a lista vem dela.
+  ligarComandos(pedido, {
+    api,
+    rota: () => (idDoLivre ? `/api/comandos?sessao=${encodeURIComponent(idDoLivre)}` : null),
+    maquina: () => atual?.motorInfo?.maquina ?? null,
+  });
   anexar.addEventListener('change', syncLivre);
   $('livre-cancelar').addEventListener('click', () => livre.close());
   // Durante o envio a janela não fecha: o erro, se vier, aparece nela.
PATCH
````

- [ ] **Step 5: A suíte inteira**

```bash
npm test
```

Esperado: PASSA (`# pass 1068`, `# fail 0`).

- [ ] **Step 6: Commit**

```bash
git add public/comandos-view.js public/comandos.css public/tokens.css public/index.html public/detail-chat.js public/detail.js public/session-actions.js public/detail-modo.js
git commit -m "feat(telas): autocomplete de skills e comandos na mensagem, na Nova demanda e no pedido da Livre"
```

---

### Task 8: Prova no Chrome (spec, critério 8)

**Files:** nenhum (só conferência; o que falhar volta para a task do assunto).

- [ ] **Step 1: Painel de teste**

O painel de teste da Task 5 (7790, `LOG_JOB_URL=` vazio) com a pasta `/tmp/pr5-fumaca/proj` e a sessão `fora-1`. Abra `http://127.0.0.1:7790/` no Chrome e entre o token do `config.json`. Anote cada item (passou, ou o que viu).

- [ ] **Step 2: Nova demanda no Mac**

1. Nova demanda → projeto `proj`, máquina Mac. Foque o "Primeiro pedido" e digite `/ec`: a lista abre acima do campo com `/eco-teste` marcado, o selo `skill`, `[palavras]` e a descrição inteira; o rodapé diz "N comandos".
2. ↓ marca o item seguinte; Esc fecha só a lista (o modal fica aberto e o texto `/ec` também); digite `o`: a lista volta.
3. Enter: o campo fica `/eco-teste ` com o cursor no fim e a linha `/eco-teste [palavras]` acima; ao digitar `banana` a linha some. Nada foi enviado.
4. Título `teste eco`, modelo Haiku, Abrir no Mac. A conversa mostra `/eco-teste banana` e a resposta traz `banana` e `girassol` (a palavra que só existe no corpo da skill).

- [ ] **Step 3: Chat do detalhe, histórico e sessão de fora**

1. Na sessão aberta, foque a mensagem e digite `/ec`: a lista vem da própria sessão (rodando ou parada), Enter completa e não envia.
2. Recarregue a página e abra `teste eco`: a conversa mostra `/eco-teste banana` e não mostra o corpo da skill ("Repita as palavras…").
3. Em `fora-1` (sessão de fora), digite `/`: a lista não tem nativos e o rodapé diz "o Claude chama a skill".
4. Nova demanda filha a partir de `fora-1`: a lista do pedido vem da raiz do repositório da mãe, com nativos.
5. Uma sessão de Investigação em `proj` (Haiku): no detalhe, "Passar para Livre…" abre a janela; no "Pedido da sessão Livre", `/ec` mostra a lista, Enter completa e Esc fecha só a lista (a janela fica).

- [ ] **Step 4: VPS**

Pergunte ao dono antes de criar a pasta de teste na vps-dev (`mkdir -p ~/pr5-fumaca/proj/.claude/skills/eco-teste` com o mesmo `SKILL.md`). Com o painel de teste lendo a vps-dev (a Carga ligada só para ela, ou o painel instalado se o dono preferir), Nova demanda na vps-dev: a linha "Buscando skills da vps-dev…" aparece enquanto a lista não chega (até uns 4 s); `/eco-teste banana` numa sessão Haiku volta com `girassol`. Apague a pasta de teste da VPS no fim, com o ok do dono.

- [ ] **Step 5: Celular e painel estreito**

DevTools → largura 375 (iPhone SE ou 375 × 812), detalhe de `teste eco`: digite `/conf` na mensagem. A lista abre acima do campo na largura dele, com itens de 44 px; os nomes longos de plugin terminam em reticências e o selo `plugin` fica inteiro; sem rolagem lateral (`document.documentElement.scrollWidth` igual a 375). Volte à largura normal com o detalhe aberto ao lado da lista de sessões: o mesmo vale no painel estreito.

- [ ] **Step 6: Limpeza**

Encerre as sessões de teste no painel, pare o painel de teste e apague `/tmp/pr5-fumaca` e o `PAINEL_DIR` temporário.

---

### Task 9: Documentação e o PR

**Files:**
- Modify: `docs/tecnico.md`

- [ ] **Step 1: A rota em `docs/tecnico.md`**

````bash
git apply <<'PATCH'
--- a/docs/tecnico.md
+++ b/docs/tecnico.md
@@ -178,6 +178,7 @@
 | `POST /api/settings` | `{ chat?, launch?, closeRemove?, machines? }` (booleanos). Token no cabeçalho **e** do próprio Mac; senão 403 |
 | `POST /api/sessions/:id/message` | `{ text, vigiar? }` (até 4000). Ajuste `chat`. 200 `{ status: delivered \| queued, watched }`; 409 se a sessão ainda não ouve o painel. `vigiar: true` liga a vigia quando a mensagem é aceita. Sessão do motor: não depende do ajuste, e uma sessão Desligada é retomada; 409 se foi encerrada, 404 se não existe |
 | `GET /api/projects` | `{ projects: [{ path, name }], canLaunch }`: pastas de projeto vistas nas sessões. Ajuste `launch` |
+| `GET /api/comandos` | a lista do autocomplete: `?sessao=<id>` (do motor: da própria sessão viva ou, Desligada, da pasta; de fora no Mac: da pasta, sem nativos e com `chamaOClaude: true`), `?mae=<id>` (a filha da Nova demanda: máquina da mãe, raiz do repositório) ou `?maquina=<id>&pasta=<caminho>` (só máquina da escolha e pasta vista nela). `{ itens: [{ nome, descricao, dica, origem }], chamaOClaude? }`; origem `skill`, `plugin <x>` ou `nativo` (só `compact`, `context`, `usage`, `init`, `security-review`, `recap`). Sem processo novo para sessão viva; para pasta, um `claude` sem hooks e sem mensagem, com cache de 10 min por máquina e pasta. 400 máquina ou pasta fora da lista; 404 sem a sessão; 502 com o motivo se a lista não veio (15 s; 5 s na sessão viva); `{ itens: [] }` com o motor desligado, sessão encerrada ou de fora em outra máquina. Token **só no cabeçalho** |
 | `POST /api/demandas` | `{ titulo, pasta, modelo?, modo?, pedido, vigiar? }` ou `{ titulo, parentId, modelo?, modo?, pedido, vigiar? }`. Ajuste `launch`. Modelo `opus`, `sonnet` ou `haiku` (padrão `opus`); modo `livre`, `investigacao` ou `analise` (padrão `livre`). Cria a demanda e abre a sessão no modo pedido pelo motor. 200 `{ demandaId, sessionId, vigiar }`; 400 com o motivo; 409 se a sessão foi encerrada ao abrir; 502 se o `claude` não abriu, a conta não é do plano ou o motor está desligado |
 | `POST /api/sessions/:id/modo` | `{ modo }`: troca Investigação ↔ Análise na mesma sessão. 200 `{ status }`; 400 se não for de leitura para leitura; 409 nas sessões de fora |
 | `POST /api/sessions/:id/livre` | `{ pedido, comEntrega? }` (pedido até 4000): abre uma sessão Livre na mesma demanda, máquina, pasta e modelo, com a entrega mais nova anexada (que fica respondida), e encerra a de leitura. 200 `{ sessionId }`; 400 com o motivo; 403 com o Ajuste "Abrir sessões" (`launch`) desligado; 409 se já há um Passar para Livre dessa sessão em andamento; a de leitura continua se a nova falhar |
PATCH
````

- [ ] **Step 2: A suíte inteira**

```bash
npm test
```

Esperado: PASSA (`# pass 1068`, `# fail 0`).

- [ ] **Step 3: Commit e PR**

```bash
git add docs/tecnico.md
git commit -m "docs: rota GET /api/comandos"
git push -u origin feat/autocomplete-skills
```

Abra o PR com `gh pr create` (título `feat: autocomplete de skills e comandos (PR 5)`), o resumo das tasks, os desvios da spec e o roteiro da Task 8 como plano de teste, sem linha de atribuição.

---

## Revisão do plano

- **Cobertura da spec:** 4.1 (Task 2; o servidor na Task 5), 4.2 (Task 3), 4.3 (Task 4; ligada na Task 5), 4.4 (Task 1), 4.5 (Tasks 6 e 7), 4.6 (Task 7: falha calada, o motivo no log das Tasks 2 e 4), 4.7 (Task 7, com o desvio 8), critérios 1 a 3 (Task 2), 4 (Tasks 3 e 4), 5 (Task 1), 6 (Task 6), 7 (Tasks 7 e 8), 8 (Task 8).
- **Sem lacunas:** cada passo de código é um `git apply` conferido aplicando o plano numa cópia da `main`; os "Esperado" saíram de lá. Os passos de tela foram conferidos no Chrome num painel de teste com sessões Haiku reais no Mac: Nova demanda (lista, ↓, Esc sem fechar o modal, Enter com a dica, envio com `girassol`), chat da sessão viva e parada, histórico depois de recarregar, rota da sessão de fora, celular a 375 px e painel estreito. Não foram conferidos ao escrever o plano: a VPS na tela e o pedido da Livre (Task 8, Steps 3.5 e 4).
- **Nomes consistentes:** `createComandos`, `normalizar`, `listar`, `listando`, `NATIVOS_LIBERADOS`, `comLimite`, `LIMITE_COMANDOS_MS`, `fonteDeComandos`, `createComandosRoutes`, `tokenNoCursor`, `filtrar`, `completar`, `moverNaLista`, `buscandoDe`, `contagem`, `NOTA_DE_FORA` e `ligarComandos` são os mesmos em todas as tasks.
- **Segurança:** a rota pede o token das Telas só no cabeçalho; máquina e pasta só da escolha e das pastas vistas (nada de caminho livre abrindo processo); id de sessão validado por `SESSION_ID`; a listagem roda sem hooks, sem mensagem e sem transcript; o log leva só o motivo curto, sem o ambiente; o DOM só com `textContent`.
