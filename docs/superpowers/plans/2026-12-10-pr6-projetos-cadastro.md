# PR 6 — Projetos cadastrados à mão: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** O painel deixa de deduzir os projetos: você cadastra cada um (nome, cliente, uma pasta por máquina, os repositórios de dentro e apelidos) num formulário com sugestões de pasta, a Nova demanda só oferece os cadastrados e abre na pasta cadastrada, e a página de Projetos ganha Novo projeto, Editar (renomear e apagar) e a gaveta "Sem projeto" com "Criar projeto" e "Ligar a…".

**Architecture:** A migração 5 cria `projeto_pasta` e `projeto_nome` e começa o cadastro do zero. `src/cadastro.js` (puro) valida o formulário e os caminhos e monta o script que lê uma pasta numa VPS; `src/projetos.js` ganha `projetoDe` (em que projeto uma sessão ou um nome cai), `projetosDaEscolha`, `nomesDoProjeto` e `gavetaSemProjeto`. O servidor guarda o cadastro em memória, relê ao salvar e decora cada sessão com `projetoCadastrado`; a Nova demanda, a filha, o "Nova demanda com esta sessão", a lista, a página e os comandos passam a partir dele, e a sincronização com o log-job sai. `src/cadastro-rotas.js` responde ao formulário (máquinas, sugestões de pasta, repositórios de uma pasta). No front, `public/projeto-form.js` é o formulário (Novo, Editar, Apagar, Ligar a…), `public/projetos-view.js` ganha a gaveta e os botões, e `public/session-actions.js` os estados da Nova demanda sem projeto.

**Tech Stack:** Node ≥ 22.13 (ESM, `node:test`, `node:sqlite`), front em JS puro (módulos em `public/`). Nenhuma dependência nova.

**Spec:** `docs/estudos/spec-pr6-projetos.md` (aprovada na rodada 3, 08/12/2026). **Layout:** [Layout — Cadastro de projetos (PR 6)](https://claude.ai/artifact/DFByCVL1sYdfUh77R6qLnu), quadros `ProjetosNovo`, `NovoProjeto`, `EditarProjeto`, `GavetaEditar` e `NovaDemandaProjeto` (aprovado em 10/12); cópia em `docs/redesign/projetos/`.

**Onde:** worktree nova `.claude/worktrees/cadastro-projetos`, branch `feat/cadastro-projetos`, saindo da `main` depois que entrar o PR com a spec revisada, os quadros e este plano; se ele ainda não entrou, copie `docs/estudos/spec-pr6-projetos.md`, `docs/redesign/projetos/` e este arquivo de onde estiverem. Rode `npm ci` na worktree e todos os comandos de dentro dela.

**Como os patches entram:** cada mudança vem como um `git apply` com o diff inteiro (arquivo novo inclusive). O plano foi montado aplicando cada passo, na ordem, numa cópia da `main` de 10/12 (`7024dec`, com o #93) e rodando os comandos de cada passo: o "Esperado" de cada comando é o que saiu lá, e o último passo chega exatamente ao código que foi conferido no Chrome. Se a `main` tiver mudado e o `git apply` recusar, use `git apply --3way`; se ainda recusar, aplique à mão: o diff é a referência.

**Regras da execução:** nada de commit ou PR com linha de atribuição. Nunca imprima chaves nem valores de `~/.claude/settings.json`; a chave do log-job nunca vai a arquivo, log, URL ou saída. O painel é conferido só no Chrome, na largura do painel e no celular a 375 px (emulador). As provas usam um painel de teste na porta 7790 com dados temporários e `LOG_JOB_URL=` vazio (a não ser no passo que diz o contrário, só leitura); o painel instalado (7777) não é tocado. As pastas reais do Mac (`~/development/workspace/gflex/oabrj/...`) são só lidas; a sessão de prova abre em modo Análise, que só lê.

## Desvios da spec (decididos ao escrever o plano)

1. **O script da pasta na VPS responde uma coisa por linha**, não JSON (spec 3.4): `sim`/`nao` (a pasta existe), `repo`/`pasta` (ela mesma é repositório) e, depois, uma subpasta com `.git` por linha. É `sh` puro, sem `node` nem `jq` na VPS; `pastaDaSaida` lê.
2. **`GET /api/cadastro/maquinas`** (a lista de máquinas da escolha, `{ id, nome }`) entra em `src/cadastro-rotas.js`: o formulário precisa do nome de cada máquina e o `GET /api/escolha` pede um projeto.
3. **A página de um projeto devolve `repositorios` e `apelidos` no `projeto`**, para o Editar abrir preenchido sem outra rota.
4. **`projetoPelaPasta` é exportado de `src/projetos.js`**: a filha da Nova demanda (`src/actions.js`) é aceita só pela pasta da mãe (spec 3.5), sem a regra do nome.
5. **Os comandos (`/api/comandos`) aceitam as pastas cadastradas além das vistas**: a pasta de um projeto recém-cadastrado, que ainda não teve sessão, também mostra a lista do autocomplete.
6. **Sem o selo "worktree"** na lista de repositórios: o `.git` arquivo entra como repositório comum (spec 3.4 pede só que ele entre).
7. **Caminhos inteiros, sem trocar a home por `~`**, na gaveta, nas sugestões e nos cartões; os longos quebram a linha em vez de cortar com reticências (a parte que distingue uma pasta da outra é o fim).
8. **O Apagar usa o `confirmar()` de `public/confirmacao.js`** numa janela própria (`#projeto-confirm`), como as outras confirmações do painel.
9. **Os registros respondem `{ registros, aviso? }` quando só parte dos nomes falhou**: o que veio aparece e a página diz que faltam os de um nome; `{ erro }` só com todos falhando.
10. **Uma gravação que bate na unicidade do banco** (dois pedidos ao mesmo tempo) dá 409 "outro pedido mudou os projetos agora; tente de novo", em vez de 500.
11. **Com nenhum projeto escolhido, o campo Máquina some** na Nova demanda (quadro `NovaDemandaProjeto`, estados 1 a 3, sem cartões de máquina).

## O que a base tem e a spec não previa (resolvido no plano)

| Onde | O que é | Como o plano resolve |
|---|---|---|
| `test/projetos-rotas.test.js` | compara a resposta inteira de `POST /api/projetos/<nome>` | na Task 2 a resposta ganha `pastas`, `repositorios` e `apelidos` (o teste também); a Task 5 troca o arquivo |
| `test/comandos-rotas.test.js` | com o teste novo e a rota antiga, um teste espera para sempre | o "teste antes" da Task 5 roda com `--test-timeout=5000` |
| `src/server.js` | a sincronização com o log-job ao subir e de hora em hora | sai na Task 5 (spec 3.10, "a saída da sincronização") |
| `src/banco.js` | `projetos`, `acrescentarProjeto`, `completarCliente` e `mudarProjeto` | ficam até a Task 5, para cada task fechar com a suíte verde |
| `public/session-actions.js` | o aviso de projeto sem pasta no rodapé (`feedback.dataset.semPasta`) | vira o bloco `#launch-sem-pasta` logo abaixo do Projeto (Task 10) |
| painel de teste | herda `LOG_JOB_URL` do terminal | sobe com `LOG_JOB_URL=` vazio; a gaveta mostra o aviso "desligado" (Tasks 6 e 11) |
| `public/app.js` | o palco "Nenhuma sessão aberta" aparece embaixo de qualquer visão sem sessão, Projetos inclusive | fica como está: não é do PR 6 |

## Mapa de arquivos

| Arquivo | Muda | Responsabilidade |
|---|---|---|
| `src/cadastro.js` | novo | puro: limites, `normalizar`, `caminhoValido`, `pastaUtil`, `pastasDoClaudeJson`, `scriptDaPasta`, `pastaDaSaida`, `cadastroDoProjeto` |
| `src/banco.js` | muda | migração 5; `cadastro()`, `projeto(nome)` com pastas e nomes, `salvarProjeto`, `apagarProjeto`; saem `projetos`, `acrescentarProjeto`, `completarCliente`, `mudarProjeto` |
| `src/projetos.js` | muda | `projetoDe`, `projetoPelaPasta`, `projetosDaEscolha`, `nomesDoProjeto`, `gavetaSemProjeto`; lista e página por `projetoCadastrado`; saem `mudancaDoProjeto` e `sincronizarProjetos` |
| `src/log-job.js` | muda | cache de 10 min de `projetos()` |
| `src/demandas.js` | muda | `novaDemanda` recebe o projeto de quem chama |
| `src/projetos-rotas.js` | muda | criar, editar, apagar, gaveta, registros de todos os nomes, ligar pelo projeto cadastrado |
| `src/actions.js` | muda | Nova demanda e filha pelo cadastro; `knownProjects` sai |
| `src/comandos-rotas.js`, `src/escolha-rotas.js` | muda | `pastas` no lugar de `pastasVistas`; comentário |
| `src/cadastro-rotas.js` | novo | `GET /api/cadastro/maquinas`, `/pastas`, `/repositorios`; `lerDoMac` |
| `src/server.js` | muda | cadastro em memória, `projetoCadastrado` no snapshot, as rotas novas; a sincronização sai |
| `public/projetos.js` | muda | puro: `estadoDaPasta`, `clientesConhecidos`, `comApelido`, `resumoDaGaveta`, `avisoDaGaveta`, `clienteDaGaveta`, `projetoDaGaveta`, `avisoSemPasta` |
| `public/projeto-form.js` | novo | o formulário: Novo, Editar, Apagar e Ligar a… |
| `public/projetos-view.js` | muda | Novo projeto, a gaveta, Editar; segue o nome novo |
| `public/session-actions.js` | muda | "Escolha um projeto", "Cadastre seu primeiro projeto", "Cadastrar a pasta" |
| `public/boards.js`, `public/detail-ligada.js` | muda | o link do projeto por `projetoCadastrado` |
| `public/index.html`, `public/app.js`, `public/ajustes.css`, `public/projetos.css` | muda | as janelas, a ligação e o visual |
| `test/cadastro.test.js`, `test/cadastro-rotas.test.js` | novo | os módulos novos |
| `test/banco.test.js`, `test/projetos.test.js`, `test/projetos-rotas.test.js`, `test/log-job.test.js`, `test/demandas.test.js`, `test/actions.test.js`, `test/comandos-rotas.test.js`, `test/projetos-tela.test.js` | muda | o que mudou em cada um |
| `GLOSSARY.md`, `docs/tecnico.md`, `docs/estudos/arquitetura-ferramenta-central.md` | muda | spec 3.10 |

---

### Task 1: O cadastro, parte pura (`src/cadastro.js`)

**Files:**
- Create: `src/cadastro.js`, `test/cadastro.test.js`

- [ ] **Step 1: Os testes**

Cobrem a normalização (NFC, barras, a barra do fim), o caminho válido (absoluto, sem `..` antes de normalizar, sem caractere de shell, até 300), `pastaUtil` (worktree vira o repositório; `node_modules`, `/tmp`, `/private/tmp` e `/private/var/folders` saem), as chaves de `~/.claude.json`, o script da pasta rodado de verdade no `sh` (pasta-mãe com repositório e worktree, pasta que não existe) e as recusas do `cadastroDoProjeto`, cada uma com a mensagem para a pessoa.

````bash
git apply <<'PATCH'
diff --git a/test/cadastro.test.js b/test/cadastro.test.js
new file mode 100644
--- /dev/null
+++ b/test/cadastro.test.js
@@ -0,0 +1,133 @@
+// test/cadastro.test.js
+import { test } from 'node:test';
+import assert from 'node:assert/strict';
+import { execFileSync } from 'node:child_process';
+import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
+import { tmpdir } from 'node:os';
+import { join } from 'node:path';
+import {
+  MAX_CLIENTE, SEM_PROJETO, cadastroDoProjeto, caminhoValido, normalizar, pastaDaSaida, pastaUtil, pastasDoClaudeJson,
+  scriptDaPasta,
+} from '../src/cadastro.js';
+import { aspas } from '../src/remoto.js';
+
+test('normalizar: NFC, barras juntadas, sem o ponto e sem a barra do fim', () => {
+  assert.equal(normalizar('/u/dev/Conve\u0301nios/'), '/u/dev/Conv\u00e9nios', 'o macOS grava em NFD');
+  assert.equal(normalizar('/u//dev/./loja//'), '/u/dev/loja');
+  assert.equal(normalizar('/'), '/');
+  assert.equal(normalizar(''), '');
+  assert.equal(normalizar(3), '');
+});
+
+test('caminhoValido: absoluto, sem .., sem caracteres de shell e até 300 caracteres', () => {
+  assert.equal(caminhoValido('/Users/eu/development/workspace/gflex/oabrj/pagamento'), true);
+  assert.equal(caminhoValido('/home/dev/projects/convênios @2+x'), true);
+  for (const ruim of ['relativo/pasta', '/', '/u/dev/../etc', '/u/dev/a;rm -rf', '/u/dev/$(id)', "/u/dev/it's", '/u/dev/a`b`', '/u/dev/a\nb', `/${'a'.repeat(300)}`]) {
+    assert.equal(caminhoValido(ruim), false, ruim);
+  }
+});
+
+test('pastaUtil: worktree vira o repositório; node_modules e pastas temporárias ficam de fora', () => {
+  assert.equal(pastaUtil('/u/dev/loja/.claude/worktrees/x'), '/u/dev/loja');
+  assert.equal(pastaUtil('/u/dev/loja/'), '/u/dev/loja');
+  assert.equal(pastaUtil('/u/dev/loja/node_modules/pacote'), '');
+  assert.equal(pastaUtil('/tmp/pr5-fumaca'), '');
+  assert.equal(pastaUtil('/private/tmp/claude-501/s/1/scratchpad'), '');
+  assert.equal(pastaUtil('/private/var/folders/xy/T/abc'), '');
+  assert.equal(pastaUtil('/tmpx/loja'), '/tmpx/loja');
+});
+
+test('pastasDoClaudeJson: só as chaves de projects, úteis e válidas, sem repetir; texto quebrado dá []', () => {
+  const conteudo = JSON.stringify({
+    oauthAccount: { emailAddress: 'nao@aparece' },
+    projects: {
+      '/u/dev/loja': { allowedTools: [] },
+      '/u/dev/loja/.claude/worktrees/a': {},
+      '/u/dev/loja/node_modules/x': {},
+      '/tmp/teste': {},
+      '/u/dev/$(id)': {},
+    },
+  });
+  assert.deepEqual(pastasDoClaudeJson(conteudo), ['/u/dev/loja']);
+  assert.deepEqual(pastasDoClaudeJson('{"projects": {"/u/dev/a"'), []);
+  assert.deepEqual(pastasDoClaudeJson('{}'), []);
+});
+
+test('scriptDaPasta no shell: pasta-mãe com repositórios e worktree (.git arquivo); pasta que não existe', () => {
+  const dir = mkdtempSync(join(tmpdir(), 'painel-cadastro-'));
+  try {
+    const mae = join(dir, 'intranet');
+    mkdirSync(join(mae, 'intranet-frontend', '.git'), { recursive: true });
+    mkdirSync(join(mae, 'intranet-backend', '.git'), { recursive: true });
+    mkdirSync(join(mae, 'intranet-backend-wellhub-key'), { recursive: true });
+    writeFileSync(join(mae, 'intranet-backend-wellhub-key', '.git'), 'gitdir: ../intranet-backend/.git/worktrees/w\n');
+    mkdirSync(join(mae, 'docs'));
+    const rodar = (caminho) => pastaDaSaida(execFileSync('/bin/sh', ['-c', scriptDaPasta(caminho, aspas)], { encoding: 'utf8' }));
+    assert.deepEqual(rodar(mae), {
+      existe: true, repositorio: false, repositorios: ['intranet-backend', 'intranet-backend-wellhub-key', 'intranet-frontend'],
+    });
+    assert.deepEqual(rodar(join(mae, 'intranet-backend')), { existe: true, repositorio: true, repositorios: [] });
+    assert.deepEqual(rodar(join(dir, 'nao-existe')), { existe: false, repositorio: false, repositorios: [] });
+  } finally {
+    rmSync(dir, { recursive: true, force: true });
+  }
+});
+
+const INTRANET = Object.freeze({
+  nome: 'intranet', cliente: 'OAB-RJ', escondido: false, pastas: { mac: '/u/dev/oabrj/intranet', 'vps-dev': '/home/dev/oabrj-intranet' },
+  repositorios: ['intranet-backend', 'intranet-frontend'], apelidos: ['oabrj-intranet'],
+});
+const MAQUINAS = ['mac', 'vps-dev'];
+
+test('cadastroDoProjeto: criar limpa os textos e normaliza as pastas; máquina sem pasta sai', () => {
+  const corpo = {
+    nome: '  pagamento ', cliente: ' OAB-RJ ', pastas: { mac: '/u/dev/oabrj/pagamento/', 'vps-dev': '' },
+    repositorios: [' java-oabrj-pagamento '], apelidos: [],
+  };
+  assert.deepEqual(cadastroDoProjeto(corpo, null, [INTRANET], MAQUINAS), {
+    nome: 'pagamento', cliente: 'OAB-RJ', escondido: false, pastas: { mac: '/u/dev/oabrj/pagamento' },
+    repositorios: ['java-oabrj-pagamento'], apelidos: [],
+  });
+});
+
+test('cadastroDoProjeto: as recusas, cada uma com a mensagem para a pessoa', () => {
+  const base = { nome: 'pagamento', cliente: null, pastas: { mac: '/u/dev/oabrj/pagamento' }, repositorios: [], apelidos: [] };
+  const recusa = (corpo, mensagem) => assert.throws(() => cadastroDoProjeto({ ...base, ...corpo }, null, [INTRANET], MAQUINAS), mensagem);
+  recusa({ nome: '  ' }, /dê um nome/);
+  recusa({ nome: 'SEM-PROJETO' }, new RegExp(`"${SEM_PROJETO}" é reservado`));
+  recusa({ nome: 'a/b' }, /barra/);
+  recusa({ nome: 'Intranet' }, /já existe um projeto "Intranet"/);
+  recusa({ nome: 'oabrj-intranet' }, /"oabrj-intranet" já é do projeto "intranet"/);
+  recusa({ cliente: 'x'.repeat(MAX_CLIENTE + 1) }, /60 caracteres/);
+  recusa({ pastas: {} }, /ao menos uma máquina/);
+  recusa({ pastas: { mac: '' } }, /ao menos uma máquina/);
+  recusa({ pastas: { 'vps-qa': '/home/dev/x' } }, /vps-qa não está nos Ajustes/);
+  recusa({ pastas: { mac: '/u/dev/a;b' } }, /não é um caminho válido/);
+  recusa({ pastas: { mac: '/u/dev/oabrj/intranet/' } }, /da mac já é do projeto "intranet"/);
+  recusa({ repositorios: ['INTRANET-BACKEND'] }, /"INTRANET-BACKEND" já é do projeto "intranet"/);
+  recusa({ apelidos: ['intranet'] }, /"intranet" já é do projeto "intranet"/);
+  recusa({ repositorios: ['api'], apelidos: ['API'] }, /"API" aparece duas vezes/);
+  recusa({ repositorios: ['a/b'] }, /tem barra/);
+  recusa({ repositorios: 'api' }, /numa lista/);
+  recusa({ escondido: 'sim' }, /escondido/);
+});
+
+test('cadastroDoProjeto: a mesma pasta em outra máquina e o mesmo nome de pasta em outro cliente passam', () => {
+  const backendA = { ...INTRANET, nome: 'a', pastas: { mac: '/u/dev/clienteA/backend' }, repositorios: [], apelidos: [] };
+  const corpo = { nome: 'b', cliente: null, pastas: { mac: '/u/dev/clienteB/backend', 'vps-dev': '/u/dev/clienteA/backend' }, repositorios: [], apelidos: [] };
+  assert.deepEqual(cadastroDoProjeto(corpo, null, [backendA], MAQUINAS).pastas, corpo.pastas);
+});
+
+test('cadastroDoProjeto: editar com corpo parcial mantém o resto; renomear só a grafia passa', () => {
+  assert.deepEqual(cadastroDoProjeto({ cliente: null }, INTRANET, [INTRANET], MAQUINAS), { ...INTRANET, cliente: null });
+  assert.deepEqual(cadastroDoProjeto({ escondido: true }, INTRANET, [INTRANET], MAQUINAS), { ...INTRANET, escondido: true });
+  assert.equal(cadastroDoProjeto({ nome: 'Intranet' }, INTRANET, [INTRANET], MAQUINAS).nome, 'Intranet');
+  const comApelido = cadastroDoProjeto({ apelidos: ['oabrj-intranet', 'intranet-legado'] }, INTRANET, [INTRANET], MAQUINAS);
+  assert.deepEqual(comApelido.apelidos, ['oabrj-intranet', 'intranet-legado']);
+});
+
+test('cadastroDoProjeto: a pasta gravada de uma máquina que saiu dos Ajustes não trava a edição; trocá-la, sim', () => {
+  const comQa = { ...INTRANET, pastas: { ...INTRANET.pastas, 'vps-qa': '/home/qa/intranet' } };
+  assert.deepEqual(cadastroDoProjeto({ pastas: comQa.pastas, cliente: 'OAB' }, comQa, [comQa], MAQUINAS).pastas, comQa.pastas);
+  assert.throws(() => cadastroDoProjeto({ pastas: { ...comQa.pastas, 'vps-qa': '/home/qa/outra' } }, comQa, [comQa], MAQUINAS), /vps-qa não está nos Ajustes/);
+});
PATCH
````

- [ ] **Step 2: Rodar e ver falhar**

```bash
node --test test/cadastro.test.js
```

Esperado: FALHA (`# fail 1`), com `Cannot find module '…/src/cadastro.js' imported from …/test/cadastro.test.js`.

- [ ] **Step 3: O módulo**

````bash
git apply <<'PATCH'
diff --git a/src/cadastro.js b/src/cadastro.js
new file mode 100644
--- /dev/null
+++ b/src/cadastro.js
@@ -0,0 +1,158 @@
+// src/cadastro.js
+// O cadastro de projetos à mão (spec do PR 6, 3.4 e 3.6): os caminhos (normalizar, validar e filtrar), a validação do
+// que chega pelo formulário e o que se lê de uma pasta numa máquina. Puro: o banco, o runner e o disco são de quem
+// chama (src/cadastro-rotas.js, src/projetos-rotas.js). Nome de projeto, repositório e apelido não diferenciam maiúsculas.
+import { posix } from 'node:path';
+import { projectRoot } from './state.js';
+
+export const MAX_NOME = 200;
+export const MAX_CLIENTE = 60;
+export const MAX_CAMINHO = 300;
+export const MAX_NOME_DE_DENTRO = 100;
+/** O nome da gaveta na URL (GET /api/projetos/sem-projeto): nenhum projeto pode ter. */
+export const SEM_PROJETO = 'sem-projeto';
+/** A leitura do ~/.claude.json numa VPS: sem node (o do nvm não está no PATH do ssh); o Mac faz o parse. */
+export const SCRIPT_DO_CLAUDE_JSON = 'head -c 2000000 ~/.claude.json';
+
+const CARACTERES = /^[\p{L}\p{N}_ .\/@+-]+$/u;
+const TEMPORARIAS = ['/tmp/', '/private/tmp/', '/private/var/folders/'];
+const chave = (nome) => String(nome ?? '').toLowerCase();
+const texto = (valor) => (typeof valor === 'string' ? valor.trim().replace(/\s+/g, ' ') : '');
+
+/** NFC (o macOS grava em NFD), `//` e `.` juntados e sem a barra do fim. Vale para tudo que é comparado ou gravado. */
+export function normalizar(caminho) {
+  if (typeof caminho !== 'string' || !caminho) return '';
+  const limpo = posix.normalize(caminho.normalize('NFC'));
+  return limpo.length > 1 ? limpo.replace(/\/+$/, '') : limpo;
+}
+
+/**
+ * Absoluto, até 300 caracteres, sem `..` e só com letras, números e `_ . / @ + -`: o que entra num script. O `..` é
+ * olhado antes de normalizar, que o resolveria (/u/dev/../etc viraria /u/etc).
+ */
+export function caminhoValido(caminho) {
+  const normal = normalizar(caminho);
+  return normal.startsWith('/') && normal.length > 1 && normal.length <= MAX_CAMINHO
+    && !String(caminho).split('/').includes('..') && CARACTERES.test(normal);
+}
+
+/** A raiz do projeto (worktree conta como o repositório), sem node_modules nem pastas temporárias; '' se não serve. */
+export function pastaUtil(caminho) {
+  const raiz = normalizar(projectRoot(normalizar(caminho)));
+  if (!raiz || raiz.split('/').includes('node_modules')) return '';
+  return TEMPORARIAS.some((prefixo) => `${raiz}/`.startsWith(prefixo)) ? '' : raiz;
+}
+
+/** As chaves de `projects` do ~/.claude.json (nunca os valores), válidas e úteis; texto malformado dá []. */
+export function pastasDoClaudeJson(conteudo) {
+  let projetos;
+  try {
+    projetos = JSON.parse(conteudo)?.projects;
+  } catch {
+    return [];
+  }
+  if (!projetos || typeof projetos !== 'object') return [];
+  return [...new Set(Object.keys(projetos).map(pastaUtil).filter((caminho) => caminho && caminhoValido(caminho)))];
+}
+
+/**
+ * O script que diz, numa VPS, se a pasta existe, se ela mesma é repositório e quais subpastas de um nível são
+ * (`-e .git`: o worktree tem um arquivo .git). Uma resposta por linha: o nome das subpastas pode ter aspas.
+ * @param {string} caminho já validado (caminhoValido)
+ * @param {(valor: string) => string} aspas a de src/remoto.js
+ */
+export function scriptDaPasta(caminho, aspas) {
+  return [
+    `p=${aspas(caminho)}`,
+    '[ -d "$p" ] || { echo nao; exit 0; }',
+    'echo sim',
+    'if [ -e "$p/.git" ]; then echo repo; else echo pasta; fi',
+    'for d in "$p"/*/; do [ -e "$d.git" ] && basename "$d"; done',
+    'exit 0',
+  ].join('\n');
+}
+
+/** A saída do scriptDaPasta → { existe, repositorio, repositorios } (em ordem de nome). */
+export function pastaDaSaida(saida) {
+  const [existe, tipo, ...nomes] = String(saida).split('\n').map((linha) => linha.trim());
+  if (existe !== 'sim') return { existe: false, repositorio: false, repositorios: [] };
+  return { existe: true, repositorio: tipo === 'repo', repositorios: nomes.filter(Boolean).sort((a, b) => a.localeCompare(b)) };
+}
+
+const ehDeOutro = (atual) => (projeto) => !atual || chave(projeto.nome) !== chave(atual.nome);
+const nomesDe = (projeto) => [projeto.nome, ...projeto.repositorios, ...projeto.apelidos];
+
+function listaDeNomes(valor, rotulo) {
+  if (!Array.isArray(valor)) throw new Error(`${rotulo} devem vir numa lista`);
+  return valor.map((item) => {
+    const nome = texto(item);
+    if (!nome) throw new Error(`há ${rotulo} vazios`);
+    if (nome.includes('/')) throw new Error(`"${nome}" tem barra: ${rotulo} são nomes, não caminhos`);
+    if (nome.length > MAX_NOME_DE_DENTRO) throw new Error(`"${nome.slice(0, 20)}…" passa de ${MAX_NOME_DE_DENTRO} caracteres`);
+    return nome;
+  });
+}
+
+function pastasDoCorpo(corpoPastas, atual, maquinas) {
+  if (!corpoPastas || typeof corpoPastas !== 'object' || Array.isArray(corpoPastas)) throw new Error('as pastas devem vir por máquina');
+  const pastas = {};
+  Object.entries(corpoPastas).forEach(([maquina, valor]) => {
+    if (valor === null || valor === '') return;
+    if (typeof valor !== 'string') throw new Error(`a pasta da ${maquina} deve ser um texto`);
+    const caminho = normalizar(valor.trim());
+    // A pasta já gravada de uma máquina que saiu dos Ajustes fica como está; pasta nova, só nas máquinas da escolha.
+    if (!maquinas.includes(maquina) && atual?.pastas[maquina] !== caminho) throw new Error(`a máquina ${maquina} não está nos Ajustes`);
+    if (!caminhoValido(caminho)) throw new Error(`a pasta da ${maquina} não é um caminho válido (absoluto, sem .. e sem caracteres especiais)`);
+    pastas[maquina] = caminho;
+  });
+  if (!Object.keys(pastas).length) throw new Error('cadastre a pasta de ao menos uma máquina');
+  return pastas;
+}
+
+/**
+ * Corpo de POST /api/projetos (criar, inteiro) ou /api/projetos/<nome> (editar: o campo ausente fica como está) →
+ * o projeto a gravar. Confere o resultado da junção com o atual contra os outros projetos do cadastro. Lança Error
+ * com a mensagem para a pessoa.
+ * @param {object} corpo { nome?, cliente?, escondido?, pastas?, repositorios?, apelidos? }
+ * @param {object | null} atual o projeto gravado (editar) ou null (criar)
+ * @param {object[]} cadastro todos os projetos (banco.cadastro())
+ * @param {string[]} maquinas os ids da escolha
+ */
+export function cadastroDoProjeto(corpo, atual, cadastro, maquinas) {
+  const tem = (campo) => Object.hasOwn(corpo, campo) || !atual;
+  const nome = tem('nome') ? texto(corpo.nome) : atual.nome;
+  if (!nome) throw new Error('dê um nome ao projeto');
+  if (nome.length > MAX_NOME) throw new Error(`o nome passa de ${MAX_NOME} caracteres`);
+  if (nome.includes('/')) throw new Error('o nome do projeto não pode ter barra');
+  if (chave(nome) === SEM_PROJETO) throw new Error(`"${SEM_PROJETO}" é reservado; escolha outro nome`);
+
+  let cliente = atual?.cliente ?? null;
+  if (tem('cliente')) {
+    if (corpo.cliente != null && typeof corpo.cliente !== 'string') throw new Error('o cliente deve ser um texto ou null');
+    cliente = texto(corpo.cliente) || null;
+    if (cliente && cliente.length > MAX_CLIENTE) throw new Error(`o cliente passa de ${MAX_CLIENTE} caracteres`);
+  }
+  let escondido = atual?.escondido ?? false;
+  if (Object.hasOwn(corpo, 'escondido')) {
+    if (typeof corpo.escondido !== 'boolean') throw new Error('escondido deve ser true ou false');
+    escondido = corpo.escondido;
+  }
+  const pastas = tem('pastas') ? pastasDoCorpo(corpo.pastas, atual, maquinas) : atual.pastas;
+  const repositorios = tem('repositorios') ? listaDeNomes(corpo.repositorios ?? [], 'os repositórios') : atual.repositorios;
+  const apelidos = tem('apelidos') ? listaDeNomes(corpo.apelidos ?? [], 'os apelidos') : atual.apelidos;
+  const repetido = [...repositorios, ...apelidos].find((n, i, todos) => todos.findIndex((m) => chave(m) === chave(n)) !== i);
+  if (repetido) throw new Error(`"${repetido}" aparece duas vezes`);
+
+  const outros = cadastro.filter(ehDeOutro(atual));
+  const donoDoNome = (n) => outros.find((p) => nomesDe(p).some((m) => chave(m) === chave(n)));
+  if (outros.some((p) => chave(p.nome) === chave(nome))) throw new Error(`já existe um projeto "${nome}"`);
+  [nome, ...repositorios, ...apelidos].forEach((n) => {
+    const dono = donoDoNome(n);
+    if (dono) throw new Error(`"${n}" já é do projeto "${dono.nome}"`);
+  });
+  Object.entries(pastas).forEach(([maquina, caminho]) => {
+    const dono = outros.find((p) => p.pastas[maquina] === caminho);
+    if (dono) throw new Error(`a pasta ${caminho} da ${maquina} já é do projeto "${dono.nome}"`);
+  });
+  return { nome, cliente, escondido, pastas, repositorios, apelidos };
+}
PATCH
````

- [ ] **Step 4: Rodar e ver passar**

```bash
node --test test/cadastro.test.js
```

Esperado: PASSA (`# pass 10`, `# fail 0`).

- [ ] **Step 5: Commit**

```bash
git add src/cadastro.js test/cadastro.test.js
git commit -m "feat(projetos): validação do cadastro e dos caminhos, e o script que lê uma pasta"
```

---

### Task 2: As tabelas do cadastro (`src/banco.js`, migração 5)

**Files:**
- Modify: `src/banco.js`, `test/banco.test.js`, `test/projetos-rotas.test.js`

As funções antigas de projeto (`projetos`, `acrescentarProjeto`, `completarCliente`, `mudarProjeto`) ficam até a Task 5: quem as usa ainda não mudou. O filho `projeto` é `COLLATE NOCASE` como o pai: sem isso, renomear só a grafia (`loja` → `Loja`) não dispara o `ON UPDATE CASCADE` e bate na chave.

- [ ] **Step 1: Os testes**

A migração 5 apaga os projetos da semente e guarda as demandas; `salvarProjeto` cria, troca, renomeia (as demandas vão junto, só a grafia também) e é recusado pelo banco com a mesma pasta ou o mesmo nome em dois projetos, sem gravar nada; `apagarProjeto` tira as pastas e os nomes e as demandas voltam com o mesmo nome. Em `test/projetos-rotas.test.js`, a resposta de `POST /api/projetos/<nome>` passa a trazer `pastas`, `repositorios` e `apelidos`.

````bash
git apply <<'PATCH'
diff --git a/test/banco.test.js b/test/banco.test.js
--- a/test/banco.test.js
+++ b/test/banco.test.js
@@ -194,59 +194,88 @@ test('a migração 3 sobre um banco do PR 2 guarda os dados e dá modo livre ao
       return v;
     };
     createBanco({ arquivo });
-    assert.equal(versao(), 4);
+    assert.equal(versao(), 5);
     verifica(createBanco({ arquivo }));
-    assert.equal(versao(), 4);
+    assert.equal(versao(), 5);
   } finally {
     rmSync(dir, { recursive: true, force: true });
   }
 });
 
-test('a migração 4 semeia um projeto por nome visto (pasta ou demanda), sem diferença de maiúsculas e sem cliente', () => {
-  const dir = mkdtempSync(join(tmpdir(), 'painel-banco-v4-'));
+test('a migração 5 começa o cadastro do zero: os projetos da semente saem, as demandas ficam', () => {
+  const dir = mkdtempSync(join(tmpdir(), 'painel-banco-v5-'));
   const arquivo = join(dir, 'painel.db');
   try {
     const antigo = new DatabaseSync(arquivo);
     antigo.exec(BANCO_DO_PR2);
-    const vePasta = antigo.prepare('INSERT INTO pasta_vista (maquina, caminho, nome, vista_em) VALUES (?, ?, ?, ?)');
-    vePasta.run('mac', '/u/dev/Loja', 'Loja', 10);
-    vePasta.run('vps-dev', '/home/dev/projects/loja', 'loja', 20);
+    antigo.prepare('INSERT INTO pasta_vista (maquina, caminho, nome, vista_em) VALUES (?, ?, ?, ?)').run('mac', '/u/dev/Loja', 'Loja', 10);
     antigo.prepare('INSERT INTO demanda (id, titulo, pasta, projeto, criada_em) VALUES (?, ?, ?, ?, ?)').run('d9', 'x', '/u/dev/api', 'api', 30);
     antigo.close();
     const banco = createBanco({ arquivo });
-    assert.deepEqual(banco.projetos().map((p) => [p.nome.toLowerCase(), p.cliente, p.escondido, p.mudadoEm]), [
-      ['api', null, false, null],
-      ['loja', null, false, null],
-    ]);
+    assert.deepEqual(banco.cadastro(), []);
+    assert.equal(banco.demanda('d9').projeto, 'api');
+    assert.equal(banco.pastasVistas().length, 1);
     banco.fechar();
   } finally {
     rmSync(dir, { recursive: true, force: true });
   }
 });
 
-test('projeto: o nome não diferencia maiúsculas; acrescentar não sobrescreve; completar só o cliente vazio e não mudado', () => {
+const LOJA = Object.freeze({
+  nome: 'Loja', cliente: 'Gflex', pastas: { mac: '/u/dev/Loja', 'vps-dev': '/home/dev/projects/loja' },
+  repositorios: ['loja-api', 'loja-web'], apelidos: ['loja-hml'],
+});
+
+test('salvarProjeto cria com as pastas e os nomes; projeto(nome) não diferencia maiúsculas', () => {
   const banco = createBanco({ arquivo: ':memory:' });
-  assert.equal(banco.acrescentarProjeto('Loja', null, 10), true);
-  assert.equal(banco.acrescentarProjeto('loja', 'Gflex', 20), false, 'loja e Loja são o mesmo projeto');
-  assert.deepEqual(banco.projeto('LOJA'), { nome: 'Loja', cliente: null, escondido: false, criadoEm: 10, mudadoEm: null });
-  assert.equal(banco.completarCliente('loja', 'Gflex'), true);
-  assert.equal(banco.completarCliente('loja', 'Outro'), false, 'já tem cliente');
-  assert.equal(banco.projeto('loja').cliente, 'Gflex');
+  banco.salvarProjeto(null, LOJA, 10);
+  assert.deepEqual(banco.projeto('LOJA'), {
+    nome: 'Loja', cliente: 'Gflex', escondido: false, criadoEm: 10, mudadoEm: 10,
+    pastas: { mac: '/u/dev/Loja', 'vps-dev': '/home/dev/projects/loja' },
+    repositorios: ['loja-api', 'loja-web'], apelidos: ['loja-hml'],
+  });
   assert.equal(banco.projeto('nao-existe'), null);
+  assert.deepEqual(banco.cadastro().map((p) => p.nome), ['Loja']);
+});
+
+test('salvarProjeto troca as pastas e os nomes, e renomear leva as demandas (só a grafia também)', () => {
+  const banco = createBanco({ arquivo: ':memory:' });
+  banco.salvarProjeto(null, LOJA, 10);
+  banco.criarDemanda({ id: 'd1', titulo: 'Velha', pasta: '/u/dev/Loja', projeto: 'loja', criadaEm: 5 });
+  banco.salvarProjeto('loja', { ...LOJA, nome: 'loja', escondido: true, pastas: { mac: '/u/dev/Loja' }, apelidos: [] }, 20);
+  assert.deepEqual(banco.projeto('Loja'), {
+    nome: 'loja', cliente: 'Gflex', escondido: true, criadoEm: 10, mudadoEm: 20,
+    pastas: { mac: '/u/dev/Loja' }, repositorios: ['loja-api', 'loja-web'], apelidos: [],
+  });
+  banco.salvarProjeto('loja', { ...LOJA, nome: 'mercado', pastas: { mac: '/u/dev/Loja' } }, 30);
+  assert.equal(banco.projeto('loja'), null);
+  assert.deepEqual(banco.projeto('mercado').pastas, { mac: '/u/dev/Loja' });
+  assert.deepEqual(banco.projeto('mercado').repositorios, ['loja-api', 'loja-web']);
+  assert.equal(banco.demanda('d1').projeto, 'mercado');
+  assert.deepEqual(banco.demandasDoProjeto('MERCADO').map((d) => d.id), ['d1']);
+});
+
+test('salvarProjeto: o banco recusa a mesma pasta e o mesmo nome em dois projetos, e não grava nada', () => {
+  const banco = createBanco({ arquivo: ':memory:' });
+  banco.salvarProjeto(null, LOJA, 10);
+  const site = { nome: 'site', cliente: null, pastas: { mac: '/u/dev/site' }, repositorios: [], apelidos: [] };
+  assert.throws(() => banco.salvarProjeto(null, { ...site, pastas: { mac: '/u/dev/Loja' } }, 20), /UNIQUE/);
+  assert.throws(() => banco.salvarProjeto(null, { ...site, apelidos: ['LOJA-API'] }, 20), /UNIQUE/);
+  assert.deepEqual(banco.cadastro().map((p) => p.nome), ['Loja']);
+  banco.salvarProjeto(null, { ...site, pastas: { 'vps-dev': '/u/dev/Loja' } }, 20);
+  assert.deepEqual(banco.cadastro().map((p) => p.nome), ['Loja', 'site'], 'a mesma pasta em outra máquina pode');
 });
 
-test('mudarProjeto: mudar o cliente grava mudado_em (e a sincronização não o completa mais); esconder não grava', () => {
+test('apagarProjeto tira as pastas e os nomes; as demandas guardam o texto e voltam com o mesmo nome', () => {
   const banco = createBanco({ arquivo: ':memory:' });
-  banco.acrescentarProjeto('site', null, 10);
-  assert.equal(banco.mudarProjeto('SITE', { escondido: true }, 50), true);
-  assert.deepEqual([banco.projeto('site').escondido, banco.projeto('site').mudadoEm], [true, null]);
-  assert.equal(banco.mudarProjeto('site', { cliente: null }, 60), true);
-  assert.equal(banco.projeto('site').mudadoEm, 60);
-  assert.equal(banco.completarCliente('site', 'Gflex'), false, 'você escolheu "sem cliente"');
-  assert.equal(banco.mudarProjeto('site', { cliente: 'OAB-RJ', escondido: false }, 70), true);
-  assert.deepEqual(banco.projeto('site'), { nome: 'site', cliente: 'OAB-RJ', escondido: false, criadoEm: 10, mudadoEm: 70 });
-  assert.equal(banco.mudarProjeto('nao-existe', { escondido: true }, 80), false);
-  assert.deepEqual(banco.projetos().map((p) => p.nome), ['site']);
+  banco.salvarProjeto(null, LOJA, 10);
+  banco.criarDemanda({ id: 'd1', titulo: 'Velha', pasta: '/u/dev/Loja', projeto: 'Loja', criadaEm: 5 });
+  assert.equal(banco.apagarProjeto('LOJA'), true);
+  assert.equal(banco.apagarProjeto('loja'), false);
+  assert.deepEqual(banco.cadastro(), []);
+  banco.salvarProjeto(null, { ...LOJA, apelidos: [] }, 30);
+  assert.deepEqual(banco.projeto('loja').apelidos, [], 'os nomes de antes não sobraram');
+  assert.deepEqual(banco.demandasDoProjeto('loja').map((d) => d.id), ['d1']);
 });
 
 test('demandas do projeto sem diferença de maiúsculas; abertas de todos; a última atividade por projeto', () => {
diff --git a/test/projetos-rotas.test.js b/test/projetos-rotas.test.js
--- a/test/projetos-rotas.test.js
+++ b/test/projetos-rotas.test.js
@@ -178,7 +178,9 @@ test('POST /api/projetos/<nome>: só com Abrir sessões; muda o cliente e escond
   try {
     const { status, body } = await app.pedir('/api/projetos/SITE', { method: 'POST', body: { cliente: 'OAB-RJ' } });
     assert.equal(status, 200);
-    assert.deepEqual(body.data.projeto, { nome: 'site', cliente: 'OAB-RJ', escondido: false, criadoEm: 1, mudadoEm: 100 });
+    assert.deepEqual(body.data.projeto, {
+      nome: 'site', cliente: 'OAB-RJ', escondido: false, criadoEm: 1, mudadoEm: 100, pastas: {}, repositorios: [], apelidos: [],
+    });
     assert.equal((await app.pedir('/api/projetos/site', { method: 'POST', body: { escondido: true } })).body.data.projeto.escondido, true);
     assert.equal((await app.pedir('/api/projetos/site', { method: 'POST', body: { cliente: 'x'.repeat(61) } })).status, 400);
     assert.equal((await app.pedir('/api/projetos/site', { method: 'POST', body: {} })).status, 400);
PATCH
````

- [ ] **Step 2: Rodar e ver falhar**

```bash
node --test test/banco.test.js test/projetos-rotas.test.js
```

Esperado: FALHA (`# pass 23`, `# fail 7`), com `banco.cadastro is not a function` e `banco.salvarProjeto is not a function`.

- [ ] **Step 3: A migração e as funções**

````bash
git apply <<'PATCH'
diff --git a/src/banco.js b/src/banco.js
--- a/src/banco.js
+++ b/src/banco.js
@@ -52,6 +52,19 @@ const MIGRACOES = Object.freeze([
    INSERT OR IGNORE INTO projeto (nome, criado_em)
      SELECT nome, MIN(vista_em) FROM pasta_vista WHERE nome <> '' GROUP BY nome
      UNION ALL SELECT projeto, MIN(criada_em) FROM demanda WHERE projeto <> '' GROUP BY projeto;`,
+  // 5: o cadastro à mão (PR 6): a pasta de cada máquina e os nomes (repositórios e apelidos) de cada projeto. Começa do
+  // zero: os projetos criados sozinhos (semente da 4, pasta vista e log-job) saem. As demandas guardam o nome em texto.
+  // O projeto das filhas é NOCASE como o do pai: trocar só a grafia não dispara o CASCADE (para o SQLite a chave é a mesma).
+  `CREATE TABLE projeto_pasta (
+     projeto TEXT NOT NULL COLLATE NOCASE REFERENCES projeto(nome) ON UPDATE CASCADE ON DELETE CASCADE,
+     maquina TEXT NOT NULL, caminho TEXT NOT NULL,
+     PRIMARY KEY (projeto, maquina));
+   CREATE UNIQUE INDEX projeto_pasta_unica ON projeto_pasta(maquina, caminho);
+   CREATE TABLE projeto_nome (
+     nome TEXT PRIMARY KEY COLLATE NOCASE,
+     projeto TEXT NOT NULL COLLATE NOCASE REFERENCES projeto(nome) ON UPDATE CASCADE ON DELETE CASCADE,
+     tipo TEXT NOT NULL CHECK (tipo IN ('repositorio', 'apelido')));
+   DELETE FROM projeto;`,
 ]);
 
 /** As linhas do node:sqlite não têm protótipo; viram objetos comuns (e null quando não há linha). */
@@ -70,6 +83,8 @@ const DEMANDA = 'SELECT id, titulo, pasta, projeto, criada_em AS criadaEm, concl
 const PROJETO = 'SELECT nome, cliente, escondido, criado_em AS criadoEm, mudado_em AS mudadoEm FROM projeto';
 const LIGACAO = 'SELECT sessao_id AS sessaoId, demanda_id AS demandaId, maquina, titulo, ligada_em AS ligadaEm FROM ligacao';
 const projetoDaLinha = (linha) => (linha ? { ...linha, escondido: linha.escondido === 1 } : null);
+const PASTAS = 'SELECT projeto, maquina, caminho FROM projeto_pasta';
+const NOMES = 'SELECT nome, projeto, tipo FROM projeto_nome ORDER BY nome';
 
 function transacao(db, fazer) {
   db.exec('BEGIN');
@@ -114,6 +129,24 @@ export function createBanco({ arquivo }) {
     return { ...soMedicao(linha), porModelo: Object.fromEntries(modelos.map((m) => [m.modelo, soMedicao(m)])) };
   }
 
+  /**
+   * Os projetos cadastrados, por nome, com as pastas ({ maquina: caminho }) e os nomes de dentro (repositórios e
+   * apelidos, em ordem de nome): três leituras, sem uma por projeto.
+   */
+  function cadastro() {
+    const pastas = db.prepare(PASTAS).all();
+    const nomes = db.prepare(NOMES).all();
+    return db.prepare(`${PROJETO} ORDER BY nome`).all().map((linha) => {
+      const dele = (item) => item.projeto.toLowerCase() === linha.nome.toLowerCase();
+      return {
+        ...projetoDaLinha(linha),
+        pastas: Object.fromEntries(pastas.filter(dele).map((p) => [p.maquina, p.caminho])),
+        repositorios: nomes.filter((n) => dele(n) && n.tipo === 'repositorio').map((n) => n.nome),
+        apelidos: nomes.filter((n) => dele(n) && n.tipo === 'apelido').map((n) => n.nome),
+      };
+    });
+  }
+
   function criarDemanda({ id, titulo, pasta, projeto, criadaEm }) {
     db.prepare('INSERT INTO demanda (id, titulo, pasta, projeto, criada_em) VALUES (?, ?, ?, ?, ?)').run(id, titulo, pasta, projeto, criadaEm);
   }
@@ -190,9 +223,8 @@ export function createBanco({ arquivo }) {
     },
     /** As pastas vistas, da mais nova para a mais velha. */
     pastasVistas: () => listaPastas.all().map(plano),
+    cadastro,
     projetos: () => db.prepare(`${PROJETO} ORDER BY nome`).all().map(projetoDaLinha),
-    /** O projeto pelo nome, sem diferença de maiúsculas; null se não existe. */
-    projeto: (nome) => projetoDaLinha(db.prepare(`${PROJETO} WHERE nome = ?`).get(nome)),
     /** true se entrou; um nome que já existe (em qualquer grafia) fica como está. */
     acrescentarProjeto: (nome, cliente, criadoEm = Date.now()) => db.prepare(`INSERT INTO projeto (nome, cliente, criado_em) VALUES (?, ?, ?)
       ON CONFLICT (nome) DO NOTHING`).run(nome, cliente, criadoEm).changes > 0,
@@ -210,6 +242,35 @@ export function createBanco({ arquivo }) {
         .run(temCliente ? 1 : 0, temCliente ? mudanca.cliente : null, temCliente ? 1 : 0, agora, temEscondido ? 1 : 0,
           mudanca.escondido ? 1 : 0, nome).changes > 0;
     },
+    /** O projeto pelo nome, sem diferença de maiúsculas, com as pastas e os nomes; null se não existe. */
+    projeto: (nome) => cadastro().find((p) => p.nome.toLowerCase() === String(nome).toLowerCase()) ?? null,
+    /**
+     * Cria (nomeAtual null) ou troca o projeto inteiro: a linha, as pastas e os nomes, numa transação. O nome novo
+     * diferente do atual renomeia: as pastas e os nomes vão junto (ON UPDATE CASCADE) e as demandas trocam o texto.
+     * A validação é de quem chama (src/cadastro.js); aqui só as chaves do banco seguram o que escapar.
+     */
+    salvarProjeto(nomeAtual, { nome, cliente, escondido = false, pastas, repositorios, apelidos }, agora = Date.now()) {
+      transacao(db, () => {
+        if (nomeAtual === null) {
+          db.prepare('INSERT INTO projeto (nome, cliente, escondido, criado_em, mudado_em) VALUES (?, ?, ?, ?, ?)')
+            .run(nome, cliente, escondido ? 1 : 0, agora, agora);
+        } else {
+          const { nome: antes } = db.prepare('SELECT nome FROM projeto WHERE nome = ?').get(nomeAtual);
+          db.prepare('UPDATE projeto SET nome = ?, cliente = ?, escondido = ?, mudado_em = ? WHERE nome = ?')
+            .run(nome, cliente, escondido ? 1 : 0, agora, antes);
+          if (antes !== nome) db.prepare('UPDATE demanda SET projeto = ? WHERE lower(projeto) = lower(?)').run(nome, antes);
+        }
+        db.prepare('DELETE FROM projeto_pasta WHERE projeto = ?').run(nome);
+        db.prepare('DELETE FROM projeto_nome WHERE projeto = ?').run(nome);
+        const pasta = db.prepare('INSERT INTO projeto_pasta (projeto, maquina, caminho) VALUES (?, ?, ?)');
+        Object.entries(pastas).forEach(([maquina, caminho]) => pasta.run(nome, maquina, caminho));
+        const nomeDoProjeto = db.prepare('INSERT INTO projeto_nome (nome, projeto, tipo) VALUES (?, ?, ?)');
+        repositorios.forEach((repositorio) => nomeDoProjeto.run(repositorio, nome, 'repositorio'));
+        apelidos.forEach((apelido) => nomeDoProjeto.run(apelido, nome, 'apelido'));
+      });
+    },
+    /** Tira o projeto, as pastas e os nomes; as demandas guardam o texto. true se existia. */
+    apagarProjeto: (nome) => db.prepare('DELETE FROM projeto WHERE nome = ?').run(nome).changes > 0,
     /** As demandas do projeto, da mais nova para a mais velha (demanda.projeto guarda o nome como a pasta o tinha). */
     demandasDoProjeto: (nome) => db.prepare(`${DEMANDA} WHERE lower(projeto) = lower(?) ORDER BY criada_em DESC, id`).all(nome).map(plano),
     demandasAbertas: () => db.prepare(`${DEMANDA} WHERE concluida_em IS NULL ORDER BY criada_em DESC, id`).all().map(plano),
PATCH
````

- [ ] **Step 4: A suíte inteira**

```bash
npm test
```

Esperado: PASSA (`# pass 1080`, `# fail 0`).

- [ ] **Step 5: Commit**

```bash
git add src/banco.js test/banco.test.js test/projetos-rotas.test.js
git commit -m "feat(banco): migração 5 com as pastas e os nomes de cada projeto, começando do zero"
```

---

### Task 3: Em que projeto uma coisa cai, e a gaveta (`src/projetos.js`)

**Files:**
- Modify: `src/projetos.js`, `test/projetos.test.js`

Só acréscimo: a lista, a página e as funções antigas mudam na Task 5.

- [ ] **Step 1: Os testes**

`projetoDe` pela pasta (a própria, subpasta, worktree e repositório na pasta-mãe; vale a mais longa; o Mac vem como `''` ou `null`) e pelo nome (o do projeto, depois repositórios e apelidos, depois o nome de pasta que é de um projeto só); `projetosDaEscolha`; `nomesDoProjeto` (até 10, sem repetir); e a gaveta com a pasta mais nova de cada máquina, a última atividade, o corte de 90 dias, `todos` e o log-job fora.

````bash
git apply <<'PATCH'
diff --git a/test/projetos.test.js b/test/projetos.test.js
--- a/test/projetos.test.js
+++ b/test/projetos.test.js
@@ -3,7 +3,8 @@ import { test } from 'node:test';
 import assert from 'node:assert/strict';
 import { createBanco } from '../src/banco.js';
 import {
-  MAX_CLIENTE, listaDeProjetos, mudancaDoProjeto, nomeDaRota, paginaDoProjeto, pedidoDeLigar, sincronizarProjetos,
+  MAX_CLIENTE, gavetaSemProjeto, listaDeProjetos, mudancaDoProjeto, nomeDaRota, nomesDoProjeto, paginaDoProjeto, pedidoDeLigar,
+  projetoDe, projetoPelaPasta, projetosDaEscolha, sincronizarProjetos,
 } from '../src/projetos.js';
 
 test('nomeDaRota: decodifica o trecho da URL; malformado, vazio ou acima de 200 caracteres dá null', () => {
@@ -35,6 +36,89 @@ test('pedidoDeLigar: uma demanda existente ou uma nova com título (vazio usa o
   assert.throws(() => pedidoDeLigar({}, 'x'), /escolha uma demanda/);
 });
 
+const CADASTRO = Object.freeze([
+  { nome: 'intranet', cliente: 'OAB-RJ', escondido: false, pastas: { mac: '/u/dev/oabrj/intranet', 'vps-dev': '/home/dev/projects/oabrj-intranet' },
+    repositorios: ['intranet-backend', 'intranet-frontend'], apelidos: ['oabrj-intranet'] },
+  { nome: 'pagamento', cliente: 'OAB-RJ', escondido: false, pastas: { mac: '/u/dev/oabrj/intranet/pagamento' }, repositorios: [], apelidos: [] },
+  { nome: 'jaguar', cliente: 'Hering', escondido: true, pastas: { 'vps-dev': '/home/dev/projects/backend' }, repositorios: [], apelidos: [] },
+  { nome: 'garmin', cliente: null, escondido: false, pastas: { 'vps-qa': '/home/qa/garmin', 'vps-hml': '/home/hml/backend' }, repositorios: [], apelidos: [] },
+  { nome: 'sem-pasta', cliente: null, escondido: false, pastas: {}, repositorios: [], apelidos: [] },
+]);
+
+test('projetoDe pela pasta: a própria, subpasta, worktree e repositório na pasta-mãe; vale a mais longa; o Mac é "" ou null', () => {
+  const de = (maquina, cwd) => projetoDe({ maquina, cwd }, CADASTRO);
+  assert.equal(de('', '/u/dev/oabrj/intranet'), 'intranet');
+  assert.equal(de(null, '/u/dev/oabrj/intranet/intranet-backend/.claude/worktrees/x'), 'intranet');
+  assert.equal(de('mac', '/u/dev/oabrj/intranet/pagamento/src/'), 'pagamento', 'a pasta mais longa ganha');
+  assert.equal(de('vps-dev', '/home/dev/projects/oabrj-intranet/intranet-frontend'), 'intranet');
+  assert.equal(de('', '/u/dev/oabrj/intranet-velha'), null, 'prefixo sem a barra não conta');
+  assert.equal(de('vps-dev', '/u/dev/oabrj/intranet'), 'intranet', 'em outra máquina, cai pelo nome da pasta');
+  assert.equal(projetoPelaPasta({ maquina: 'vps-dev', cwd: '/u/dev/oabrj/intranet' }, CADASTRO), null, 'só a pasta: o nome não conta');
+});
+
+test('projetoDe pelo nome: o do projeto, depois repositórios e apelidos, depois o nome de pasta de um projeto só', () => {
+  const de = (nome) => projetoDe({ nome }, CADASTRO);
+  assert.equal(de('INTRANET'), 'intranet');
+  assert.equal(de('intranet-backend'), 'intranet');
+  assert.equal(de('oabrj-intranet'), 'intranet');
+  assert.equal(de('garmin'), 'garmin');
+  assert.equal(de('backend'), null, 'backend é nome de pasta de dois projetos');
+  assert.equal(de('nao-existe'), null);
+  assert.equal(de(''), null);
+  assert.equal(projetoDe({ maquina: 'vps-qa', cwd: '/srv/outra/intranet-frontend' }, CADASTRO), 'intranet', 'cwd fora: o nome da pasta');
+  assert.equal(projetoDe({ cwd: '/u/dev/solto' }, []), null);
+});
+
+test('projetosDaEscolha: sem escondidos, só as máquinas da escolha e só quem tem pasta nelas', () => {
+  assert.deepEqual(projetosDaEscolha(CADASTRO, ['mac', 'vps-dev']), [
+    { nome: 'intranet', pastas: { mac: '/u/dev/oabrj/intranet', 'vps-dev': '/home/dev/projects/oabrj-intranet' } },
+    { nome: 'pagamento', pastas: { mac: '/u/dev/oabrj/intranet/pagamento' } },
+  ]);
+  assert.deepEqual(projetosDaEscolha(CADASTRO, ['vps-qa']).map((p) => p.nome), ['garmin']);
+});
+
+test('nomesDoProjeto: o nome, o das pastas, os repositórios e os apelidos, sem repetir, até 10', () => {
+  assert.deepEqual(nomesDoProjeto(CADASTRO[0]), ['intranet', 'oabrj-intranet', 'intranet-backend', 'intranet-frontend']);
+  const muitos = { nome: 'a', pastas: {}, repositorios: Array.from({ length: 12 }, (_, i) => `r${i}`), apelidos: [] };
+  assert.equal(nomesDoProjeto(muitos).length, 10);
+});
+
+const DIA = 24 * 60 * 60 * 1000;
+const AGORA = 1000 * DIA;
+
+test('gaveta: nomes do log-job e pastas vistas que não caem num projeto, com a pasta mais nova e a última atividade', () => {
+  const dados = {
+    cadastro: CADASTRO,
+    nomesDoLogJob: [{ nome: 'jaguar-beta', cliente: 'Hering' }, { nome: 'Intranet', cliente: 'OAB-RJ' }, { nome: 'velho', cliente: null }],
+    pastas: [
+      { maquina: 'mac', caminho: '/u/dev/hering/jaguar-beta/.claude/worktrees/x', vistaEm: AGORA - DIA },
+      { maquina: 'mac', caminho: '/u/dev/hering/jaguar-beta', vistaEm: AGORA - 2 * DIA },
+      { maquina: 'vps-dev', caminho: '/home/dev/projects/jaguar-beta', vistaEm: AGORA - 3 * DIA },
+      { maquina: 'mac', caminho: '/u/dev/oabrj/intranet/intranet-backend', vistaEm: AGORA },
+      { maquina: 'mac', caminho: '/private/tmp/fumaca', vistaEm: AGORA },
+      { maquina: 'mac', caminho: '/u/dev/antigo', vistaEm: AGORA - 200 * DIA },
+    ],
+    sessoes: [{ project: 'jaguar-beta', lastEventAt: AGORA - 10 }, { project: 'outro', lastEventAt: AGORA }],
+    agora: AGORA,
+  };
+  const { linhas, total } = gavetaSemProjeto(dados);
+  assert.deepEqual(linhas, [{
+    nome: 'jaguar-beta', cliente: 'Hering', ultimaAtividade: AGORA - 10,
+    pastas: [{ maquina: 'mac', caminho: '/u/dev/hering/jaguar-beta' }, { maquina: 'vps-dev', caminho: '/home/dev/projects/jaguar-beta' }],
+  }]);
+  assert.equal(total, 3);
+  assert.deepEqual(gavetaSemProjeto({ ...dados, todos: true }).linhas.map((l) => [l.nome, l.ultimaAtividade]), [
+    ['jaguar-beta', AGORA - 10], ['antigo', AGORA - 200 * DIA], ['velho', null],
+  ]);
+});
+
+test('gaveta com o log-job fora: só as pastas, sem cliente', () => {
+  const { linhas } = gavetaSemProjeto({
+    cadastro: [], nomesDoLogJob: null, pastas: [{ maquina: 'mac', caminho: '/u/dev/loja', vistaEm: AGORA }], sessoes: [], agora: AGORA,
+  });
+  assert.deepEqual(linhas, [{ nome: 'loja', cliente: null, pastas: [{ maquina: 'mac', caminho: '/u/dev/loja' }], ultimaAtividade: AGORA }]);
+});
+
 test('sincronizarProjetos: acrescenta os que faltam e completa o cliente vazio; o que você mudou fica', async () => {
   const banco = createBanco({ arquivo: ':memory:' });
   banco.acrescentarProjeto('Loja', null, 1);
PATCH
````

- [ ] **Step 2: Rodar e ver falhar**

```bash
node --test test/projetos.test.js
```

Esperado: FALHA (`# fail 1`), com `The requested module '../src/projetos.js' does not provide an export named 'gavetaSemProjeto'`.

- [ ] **Step 3: As funções**

````bash
git apply <<'PATCH'
diff --git a/src/projetos.js b/src/projetos.js
--- a/src/projetos.js
+++ b/src/projetos.js
@@ -2,11 +2,19 @@
 // Projetos (spec do PR 4): a sincronização com o log-job, a lista agrupada por cliente, a página de um projeto e a
 // validação do que chega pelas rotas (src/projetos-rotas.js). Puro: o banco, o log-job e as sessões chegam como
 // argumentos. O nome de projeto nunca diferencia maiúsculas (a pasta Loja e o loja do log-job são um só).
+import { basename } from 'node:path';
+import { normalizar, pastaUtil } from './cadastro.js';
+import { MAC_ID } from './config.js';
 import { MAX_TITULO } from './demandas.js';
+import { projectOf } from './state.js';
 
 export const MAX_NOME = 200;
 export const MAX_CLIENTE = 60;
 export const MAX_CONCLUIDAS = 20;
+/** Quantos nomes do projeto a página pergunta ao log-job (spec do PR 6, 3.8). */
+export const MAX_NOMES_DO_REGISTRO = 10;
+/** A gaveta, sem "ver todos", mostra os nomes com atividade nestes dias. */
+export const DIAS_DA_GAVETA = 90;
 /** Rodando = a sessão está trabalhando ou esperando você (o status já decorado, com o pedido aberto). */
 const RODANDO = new Set(['working', 'waiting']);
 const ACABOU = new Set(['ended', 'error']);
@@ -44,6 +52,55 @@ export function mudancaDoProjeto(corpo) {
   return mudanca;
 }
 
+/**
+ * O projeto cadastrado de uma sessão ou de um nome (spec do PR 6, 3.3); null se nenhum. Primeiro pela pasta (o cwd é
+ * a pasta cadastrada da máquina ou fica dentro dela; vale a mais longa), depois pelo nome (o dado, ou o da pasta do
+ * cwd): o do projeto, depois repositórios e apelidos, depois o nome de pasta que é de um projeto só.
+ * @param {{ maquina?: string | null, cwd?: string | null, nome?: string | null }} coisa o Mac vem como '' ou null
+ * @param {object[]} cadastro banco.cadastro()
+ */
+export function projetoDe({ maquina, cwd, nome }, cadastro) {
+  const pasta = normalizar(cwd ?? '');
+  const pelaPasta = projetoPelaPasta({ maquina, cwd: pasta }, cadastro);
+  if (pelaPasta) return pelaPasta;
+  const procurado = chave(nome || (pasta ? projectOf(pasta) : ''));
+  if (!procurado) return null;
+  const porNome = cadastro.find((p) => chave(p.nome) === procurado)
+    ?? cadastro.find((p) => [...p.repositorios, ...p.apelidos].some((n) => chave(n) === procurado));
+  if (porNome) return porNome.nome;
+  const porPasta = cadastro.filter((p) => Object.values(p.pastas).some((c) => chave(basename(c)) === procurado));
+  return porPasta.length === 1 ? porPasta[0].nome : null;
+}
+
+/** Só a regra da pasta de projetoDe: a filha da Nova demanda é aceita só assim (spec do PR 6, 3.5). */
+export function projetoPelaPasta({ maquina, cwd }, cadastro) {
+  const id = maquina || MAC_ID;
+  const pasta = normalizar(cwd ?? '');
+  if (!pasta) return null;
+  const dentro = cadastro
+    .map((p) => ({ nome: p.nome, caminho: p.pastas[id] }))
+    .filter(({ caminho }) => caminho && (pasta === caminho || pasta.startsWith(`${caminho}/`)))
+    .sort((a, b) => b.caminho.length - a.caminho.length);
+  return dentro[0]?.nome ?? null;
+}
+
+/**
+ * Os projetos da Nova demanda (GET /api/projects e a escolha): [{ nome, pastas: { maquina: caminho } }] em ordem de
+ * nome, sem os escondidos, só com as máquinas da escolha e só os que têm pasta em alguma delas.
+ */
+export function projetosDaEscolha(cadastro, maquinas) {
+  return cadastro.filter((p) => !p.escondido)
+    .map((p) => ({ nome: p.nome, pastas: Object.fromEntries(maquinas.filter((m) => p.pastas[m]).map((m) => [m, p.pastas[m]])) }))
+    .filter((p) => Object.keys(p.pastas).length)
+    .sort((a, b) => a.nome.localeCompare(b.nome));
+}
+
+/** Os nomes que a página pergunta ao log-job: o do projeto, o das pastas, os repositórios e os apelidos, sem repetir. */
+export function nomesDoProjeto(projeto) {
+  const todos = [projeto.nome, ...Object.values(projeto.pastas).map((c) => basename(c)), ...projeto.repositorios, ...projeto.apelidos];
+  return todos.filter((n, i) => todos.findIndex((m) => chave(m) === chave(n)) === i).slice(0, MAX_NOMES_DO_REGISTRO);
+}
+
 /**
  * Corpo de POST /api/ligacoes/<sessaoId> → { demandaId } ou { nova: { titulo } }. O título vazio usa o nome da sessão.
  * Lança Error com a mensagem para a pessoa.
@@ -155,3 +212,39 @@ export function paginaDoProjeto(dados) {
     pastas: [...porMaquina.values()],
   };
 }
+
+/**
+ * GET /api/projetos/sem-projeto → a gaveta: os nomes do log-job e das pastas vistas que não caem em nenhum projeto
+ * cadastrado, com o cliente do log-job, a pasta mais nova de cada máquina e a última atividade (pasta vista ou sessão
+ * do store). Sem `todos`, só os com atividade nos últimos 90 dias; o nome do log-job sem atividade só aparece com ele.
+ * @param {object} dados cadastro, nomesDoLogJob ([{ nome, cliente }]; null com o log-job fora), pastas (pasta_vista,
+ *   a mais nova primeiro), sessoes (as do snapshot: project, lastEventAt), agora (ms) e todos
+ * @returns {{ linhas: object[], total: number }} total: quantas linhas há com `todos`
+ */
+export function gavetaSemProjeto({ cadastro, nomesDoLogJob, pastas, sessoes, agora, todos = false }) {
+  const linhas = new Map();
+  const linha = (nome) => {
+    if (!linhas.has(chave(nome))) linhas.set(chave(nome), { nome, cliente: null, pastas: [], ultimaAtividade: null });
+    return linhas.get(chave(nome));
+  };
+  const marcar = (item, quando) => {
+    if (typeof quando === 'number' && quando > (item.ultimaAtividade ?? -Infinity)) item.ultimaAtividade = quando;
+  };
+  pastas.forEach(({ maquina, caminho, vistaEm }) => {
+    const util = pastaUtil(caminho);
+    if (!util || projetoDe({ maquina, cwd: util }, cadastro)) return;
+    const item = linha(projectOf(util));
+    // A pasta_vista vem da mais nova para a mais velha: a primeira de cada máquina é a que fica.
+    if (!item.pastas.some((p) => p.maquina === maquina)) item.pastas.push({ maquina, caminho: util });
+    marcar(item, vistaEm);
+  });
+  (nomesDoLogJob ?? []).forEach(({ nome, cliente }) => {
+    if (projetoDe({ nome }, cadastro)) return;
+    linha(nome).cliente = cliente ?? null;
+  });
+  sessoes.forEach((s) => { if (linhas.has(chave(s.project))) marcar(linhas.get(chave(s.project)), s.lastEventAt); });
+  const limite = agora - DIAS_DA_GAVETA * 24 * 60 * 60 * 1000;
+  const ordem = (a, b) => (b.ultimaAtividade ?? -1) - (a.ultimaAtividade ?? -1) || a.nome.localeCompare(b.nome);
+  const todas = [...linhas.values()].sort(ordem);
+  return { linhas: todos ? todas : todas.filter((l) => l.ultimaAtividade !== null && l.ultimaAtividade >= limite), total: todas.length };
+}
PATCH
````

- [ ] **Step 4: Rodar e ver passar**

```bash
node --test test/projetos.test.js
```

Esperado: PASSA (`# pass 13`, `# fail 0`).

- [ ] **Step 5: Commit**

```bash
git add src/projetos.js test/projetos.test.js
git commit -m "feat(projetos): projetoDe, projetos da escolha, nomes do projeto e a gaveta Sem projeto"
```

---

### Task 4: A lista do log-job guardada por 10 minutos (`src/log-job.js`)

**Files:**
- Modify: `src/log-job.js`, `test/log-job.test.js`

A gaveta e os clientes do Novo projeto pedem `GET /projects` a cada abertura; sem a sincronização de hora em hora (Task 5), o cache segura o log-job. A falha não fica guardada.

- [ ] **Step 1: O teste**

````bash
git apply <<'PATCH'
diff --git a/test/log-job.test.js b/test/log-job.test.js
--- a/test/log-job.test.js
+++ b/test/log-job.test.js
@@ -43,6 +43,21 @@ test('projetos: a chave só no cabeçalho x-api-key, com tempo-limite; devolve n
   assert.ok(!url.includes(CHAVE), 'a chave nunca vai na URL');
 });
 
+test('projetos: guardados por 10 minutos; a falha não fica guardada', async () => {
+  let relogio = 0;
+  const lista = [{ id: '1', name: 'loja', client: null, userId: 'u' }];
+  const { fetch, chamadas } = fetchFalso([new Error('rede'), resposta(200, lista), resposta(200, lista)]);
+  const logJob = createLogJob({ url: URL_BASE, chave: CHAVE, fetch, agora: () => relogio });
+  await assert.rejects(logJob.projetos(), { message: 'fora do ar' });
+  await logJob.projetos();
+  relogio = 10 * 60_000 - 1;
+  await logJob.projetos();
+  assert.equal(chamadas.length, 2);
+  relogio = 10 * 60_000;
+  await logJob.projetos();
+  assert.equal(chamadas.length, 3);
+});
+
 test('registros: o nome em minúsculas no filtro, o limite, só os campos da página; cache de 60 s por projeto', async () => {
   let agora = 1000;
   const registro = { id: 'r1', description: 'Fez X', status: 'done', machine: 'mac', branch: 'main', loggedAt: '2026-12-07T10:00:00Z', repo: 'git@x', tags: [] };
PATCH
````

- [ ] **Step 2: Rodar e ver falhar**

```bash
node --test test/log-job.test.js
```

Esperado: FALHA (`# pass 5`, `# fail 1`), em `projetos: guardados por 10 minutos; a falha não fica guardada` (`Expected values to be strictly equal`).

- [ ] **Step 3: O cache**

````bash
git apply <<'PATCH'
diff --git a/src/log-job.js b/src/log-job.js
--- a/src/log-job.js
+++ b/src/log-job.js
@@ -4,6 +4,8 @@
 // e LOG_JOB_API_KEY ele fica desligado e o resto do painel segue igual. Erro vira um motivo curto (a mensagem).
 export const TEMPO_LIMITE_MS = 5000;
 export const CACHE_MS = 60_000;
+/** A lista de projetos do log-job serve à gaveta "Sem projeto": muda pouco, e a gaveta não espera o Railway. */
+export const CACHE_DOS_PROJETOS_MS = 10 * 60_000;
 export const MOTIVOS = Object.freeze({
   desligado: 'desligado',
   chave: 'chave recusada',
@@ -24,6 +26,7 @@ export function createLogJob({ url, chave, fetch = globalThis.fetch, agora = Dat
   const base = String(url ?? '').replace(/\/+$/, '');
   /** nome em minúsculas → { em, valor }: a página do projeto não espera o Railway a cada visita. */
   const cache = new Map();
+  let projetosGuardados = null;
 
   async function pedir(caminho) {
     if (!ligado) throw falha(MOTIVOS.desligado);
@@ -45,11 +48,14 @@ export function createLogJob({ url, chave, fetch = globalThis.fetch, agora = Dat
 
   return {
     ligado,
-    /** Os projetos do usuário da chave: [{ nome, cliente }]. */
+    /** Os projetos do usuário da chave: [{ nome, cliente }], com cache de 10 minutos (a falha não fica guardada). */
     async projetos() {
+      if (projetosGuardados && agora() - projetosGuardados.em < CACHE_DOS_PROJETOS_MS) return projetosGuardados.valor;
       const lista = await pedir('/projects');
       if (!Array.isArray(lista) || lista.some((p) => typeof p?.name !== 'string')) throw falha(MOTIVOS.invalida);
-      return lista.map((p) => ({ nome: p.name, cliente: typeof p.client === 'string' && p.client ? p.client : null }));
+      const valor = lista.map((p) => ({ nome: p.name, cliente: typeof p.client === 'string' && p.client ? p.client : null }));
+      projetosGuardados = { em: agora(), valor };
+      return valor;
     },
     /** Os últimos `limite` registros do projeto (o log-job compara o nome em minúsculas), com cache de 60 s. */
     async registros(nome, limite) {
PATCH
````

- [ ] **Step 4: A suíte inteira**

```bash
npm test
```

Esperado: PASSA (`# pass 1087`, `# fail 0`).

- [ ] **Step 5: Commit**

```bash
git add src/log-job.js test/log-job.test.js
git commit -m "feat(log-job): a lista de projetos guardada por 10 minutos"
```

---

### Task 5: Os projetos pelo cadastro (rotas, ações, servidor)

**Files:**
- Modify: `src/banco.js`, `src/projetos.js`, `src/demandas.js`, `src/projetos-rotas.js`, `src/actions.js`, `src/comandos-rotas.js`, `src/escolha-rotas.js`, `src/server.js`
- Test: `test/projetos.test.js`, `test/projetos-rotas.test.js`, `test/actions.test.js`, `test/demandas.test.js`, `test/comandos-rotas.test.js`

A virada: a Nova demanda, a filha, o ligar, a lista, a página e os comandos passam a partir do cadastro; as funções antigas e a sincronização saem.

- `src/server.js` guarda `banco.cadastro()` em memória depois de ligar o banco e o relê em `aoMudarCadastro` (com `store.notify`); `withProjetoCadastrado` põe `projetoCadastrado` em cada sessão do snapshot pelo `machine` e `cwd` do store.
- `src/projetos-rotas.js`: `POST /api/projetos` cria, `POST /api/projetos/<nome>` edita com corpo parcial, `POST …/apagar` apaga, `GET /api/projetos/sem-projeto` é a gaveta (só o token), `…/registros` junta todos os nomes; o ligar com "Nova demanda" grava o projeto cadastrado da sessão e recusa a sessão sem projeto.
- `src/actions.js`: a Nova demanda só na pasta cadastrada da máquina; a filha só se a pasta da mãe é de um projeto (`projetoPelaPasta`).
- `src/demandas.js`: `novaDemanda` recebe o `projeto` de quem chama.

- [ ] **Step 1: Os testes**

````bash
git apply <<'PATCH'
diff --git a/test/actions.test.js b/test/actions.test.js
--- a/test/actions.test.js
+++ b/test/actions.test.js
@@ -4,7 +4,7 @@ import { createServer } from 'node:http';
 import { mkdtempSync } from 'node:fs';
 import { tmpdir } from 'node:os';
 import { basename, join } from 'node:path';
-import { createActionRoutes, knownProjects, pastaVistaDe } from '../src/actions.js';
+import { createActionRoutes, pastaVistaDe } from '../src/actions.js';
 import { createChat } from '../src/chat.js';
 import { createPanelData } from '../src/panel-data.js';
 import { normalizeFeatures } from '../src/config.js';
@@ -16,13 +16,12 @@ const TOKEN = 'token-de-teste';
 const PROJECT = mkdtempSync(join(tmpdir(), 'painel-acoes-'));
 const NOME = basename(PROJECT);
 const NA_VPS = `/home/dev/projects/${NOME}`;
-const VISTAS = Object.freeze([
-  { maquina: 'mac', caminho: PROJECT, nome: NOME, vistaEm: 2 },
-  { maquina: 'vps-dev', caminho: NA_VPS, nome: NOME, vistaEm: 1 },
+const CADASTRO = Object.freeze([
+  { nome: 'Projeto', cliente: null, escondido: false, pastas: { mac: PROJECT, 'vps-dev': NA_VPS }, repositorios: [], apelidos: [] },
 ]);
 
 /** Servidor de verdade com as rotas de ação e dependências falsas; devolve o que cada uma recebeu. */
-async function setup({ semBanco = false, features = {}, agents = [], falhaDoMotor = null, semClaude = false, vistas = VISTAS, escondidos = [] } = {}) {
+async function setup({ semBanco = false, features = {}, agents = [], falhaDoMotor = null, semClaude = false, cadastro = CADASTRO } = {}) {
   let current = normalizeFeatures(features);
   const calls = [];
   const ended = [];
@@ -91,9 +90,8 @@ async function setup({ semBanco = false, features = {}, agents = [], falhaDoMoto
     discovery,
     motor,
     banco: semBanco ? null : banco,
-    pastasVistas: () => vistas,
+    cadastro: () => cadastro,
     maquinas: () => ['mac', 'vps-dev'],
-    escondidos: () => escondidos,
     features: { get: () => current, set: (next) => { current = normalizeFeatures(next); chat.setEnabled(current.chat); return current; } },
     isLoopback: (req) => isLocalHook(req.socket.remoteAddress ?? '', req.headers),
     isHookCaller: (req) => isLocalHook(req.socket.remoteAddress ?? '', req.headers) && !fromBrowser(req.headers),
@@ -233,7 +231,7 @@ test('Nova demanda: só em pasta de projeto conhecida e com modelo da lista; fil
     assert.equal(aberta.status, 200);
     assert.equal(aberta.body.data.sessionId, 'nova-1');
     assert.equal(aberta.body.data.demandaId, app.demandas[0].id);
-    assert.equal(app.demandas[0].titulo, 'Filtro');
+    assert.deepEqual([app.demandas[0].titulo, app.demandas[0].projeto], ['Filtro', 'Projeto'], 'o nome é o do cadastro, não o da pasta');
     assert.equal((await app.post('/api/demandas', { titulo: 'Filha', parentId: 's1', pedido: 'testes' })).status, 200);
     assert.equal((await app.post('/api/demandas', { titulo: 'X', parentId: 'remota', pedido: 'x' })).status, 404);
     assert.deepEqual(app.calls.map(([, args]) => [args.pasta, args.modelo, args.pedido, args.modo]), [[PROJECT, 'haiku', 'investigue', 'livre'], [PROJECT, 'opus', 'testes', 'livre']]);
@@ -258,33 +256,6 @@ test('fechar e apagar: só sessões de segundo plano, pelo id curto; interativa
   }
 });
 
-test('knownProjects: casa as máquinas pelo nome da pasta; vale a vista mais nova de cada máquina; máquina fora da escolha sai', () => {
-  const projects = knownProjects([
-    { maquina: 'vps-dev', caminho: '/home/dev/projects/site', nome: 'site', vistaEm: 40 },
-    { maquina: 'mac', caminho: '/u/dev/site', nome: 'site', vistaEm: 30 },
-    { maquina: 'mac', caminho: '/u/velho/site', nome: 'site', vistaEm: 20 },
-    { maquina: 'mac', caminho: '/u/dev/api', nome: 'api', vistaEm: 10 },
-    { maquina: 'vps-antiga', caminho: '/srv/x', nome: 'x', vistaEm: 5 },
-  ], ['mac', 'vps-dev']);
-  assert.deepEqual(projects, [
-    { nome: 'api', pastas: { mac: '/u/dev/api' } },
-    { nome: 'site', pastas: { mac: '/u/dev/site', 'vps-dev': '/home/dev/projects/site' } },
-  ]);
-});
-
-test('knownProjects: Loja e loja são um projeto só, com a grafia vista por último; os escondidos saem, em qualquer grafia', () => {
-  const linhas = [
-    { maquina: 'vps-dev', caminho: '/home/dev/projects/loja', nome: 'loja', vistaEm: 40 },
-    { maquina: 'mac', caminho: '/u/dev/Loja', nome: 'Loja', vistaEm: 30 },
-    { maquina: 'mac', caminho: '/u/dev/backend', nome: 'backend', vistaEm: 20 },
-  ];
-  assert.deepEqual(knownProjects(linhas, ['mac', 'vps-dev']), [
-    { nome: 'backend', pastas: { mac: '/u/dev/backend' } },
-    { nome: 'loja', pastas: { 'vps-dev': '/home/dev/projects/loja', mac: '/u/dev/Loja' } },
-  ]);
-  assert.deepEqual(knownProjects(linhas, ['mac', 'vps-dev'], ['BACKEND']).map((p) => p.nome), ['loja']);
-});
-
 test('pastaVistaDe: a sessão que ganhou pasta agora vira a raiz do projeto naquela máquina', () => {
   assert.deepEqual(pastaVistaDe(undefined, { cwd: '/u/dev/site/.claude/worktrees/x' }, 7), { maquina: 'mac', caminho: '/u/dev/site', nome: 'site', vistaEm: 7 });
   assert.equal(pastaVistaDe(undefined, { cwd: '/home/dev/projects/site', machine: 'vps-dev' }, 7).maquina, 'vps-dev');
@@ -293,16 +264,16 @@ test('pastaVistaDe: a sessão que ganhou pasta agora vira a raiz do projeto naqu
   assert.equal(pastaVistaDe(undefined, { id: 'sem-pasta' }, 7), null);
 });
 
-test('GET /api/projects: os projetos por nome, com a pasta de cada máquina', async () => {
+test('GET /api/projects: os projetos cadastrados, com a pasta de cada máquina', async () => {
   const app = await setup({ features: { launch: true } });
   try {
     const { status, body } = await app.get('/api/projects');
     assert.equal(status, 200);
-    assert.deepEqual(body.data.projects, [{ nome: NOME, pastas: { mac: PROJECT, 'vps-dev': NA_VPS } }]);
+    assert.deepEqual(body.data.projects, [{ nome: 'Projeto', pastas: { mac: PROJECT, 'vps-dev': NA_VPS } }]);
   } finally {
     await app.close();
   }
-  const escondido = await setup({ features: { launch: true }, escondidos: [NOME.toUpperCase()] });
+  const escondido = await setup({ features: { launch: true }, cadastro: [{ ...CADASTRO[0], escondido: true }] });
   try {
     assert.deepEqual((await escondido.get('/api/projects')).body.data.projects, [], 'projeto escondido sai da Nova demanda');
   } finally {
@@ -310,7 +281,7 @@ test('GET /api/projects: os projetos por nome, com a pasta de cada máquina', as
   }
 });
 
-test('Nova demanda numa VPS: a pasta tem de ser uma das vistas naquela máquina; a filha abre na máquina da mãe', async () => {
+test('Nova demanda numa VPS: a pasta tem de ser a cadastrada naquela máquina; a filha abre na máquina da mãe', async () => {
   const app = await setup({ features: { launch: true } });
   try {
     assert.equal((await app.post('/api/demandas', { titulo: 'T', pasta: PROJECT, pedido: 'x', maquina: 'vps-dev' })).status, 400);
@@ -323,6 +294,14 @@ test('Nova demanda numa VPS: a pasta tem de ser uma das vistas naquela máquina;
   } finally {
     await app.close();
   }
+  const semPasta = await setup({ features: { launch: true }, cadastro: [{ ...CADASTRO[0], pastas: { 'vps-dev': NA_VPS } }] });
+  try {
+    const filha = await semPasta.post('/api/demandas', { titulo: 'Filha', parentId: 's1', pedido: 'x' });
+    assert.deepEqual([filha.status, filha.body.error], [400, 'a pasta da sessão mãe não é de nenhum projeto cadastrado']);
+    assert.equal((await semPasta.post('/api/demandas', { titulo: 'T', pasta: PROJECT, pedido: 'x' })).status, 400);
+  } finally {
+    await semPasta.close();
+  }
 });
 
 /** Deixa o hook do chat de s1 esperando, para a próxima mensagem ser entregue. */
diff --git a/test/comandos-rotas.test.js b/test/comandos-rotas.test.js
--- a/test/comandos-rotas.test.js
+++ b/test/comandos-rotas.test.js
@@ -44,7 +44,7 @@ async function montar({ semComandos = false, falha = null, fontes = {} } = {}) {
     motor,
     store: { get: (id) => sessoes[id] },
     maquinas: () => ['mac', 'vps-dev'],
-    pastasVistas: () => [{ maquina: 'mac', caminho: '/u/dev/loja' }, { maquina: 'vps-dev', caminho: '/home/dev/projects/loja' }],
+    pastas: () => [{ maquina: 'mac', caminho: '/u/dev/loja' }, { maquina: 'vps-dev', caminho: '/home/dev/projects/loja' }],
     hasToken: (req) => req.headers.authorization === `Bearer ${TOKEN}`,
     log: (linha) => linhas.push(linha),
   });
diff --git a/test/demandas.test.js b/test/demandas.test.js
--- a/test/demandas.test.js
+++ b/test/demandas.test.js
@@ -28,9 +28,9 @@ test('recusa título e pedido vazios ou longos, pasta fora da lista e modelo for
   assert.throws(() => pedidoDeDemanda({ ...BOM, modelo: 'gpt' }, PASTAS), /opus, sonnet ou haiku/);
 });
 
-test('a demanda nova leva o projeto da pasta (worktree conta como o repositório)', () => {
-  assert.deepEqual(novaDemanda({ titulo: 'T', pasta: '/u/dev/loja/.claude/worktrees/x' }, { agora: 5, id: 'd1' }), {
-    id: 'd1', titulo: 'T', pasta: '/u/dev/loja/.claude/worktrees/x', projeto: 'loja', criadaEm: 5,
+test('a demanda nova leva o projeto cadastrado que vem de quem chama, não o nome da pasta', () => {
+  assert.deepEqual(novaDemanda({ titulo: 'T', pasta: '/u/dev/oabrj/intranet/intranet-backend', projeto: 'intranet' }, { agora: 5, id: 'd1' }), {
+    id: 'd1', titulo: 'T', pasta: '/u/dev/oabrj/intranet/intranet-backend', projeto: 'intranet', criadaEm: 5,
   });
   assert.deepEqual(MODELOS, ['opus', 'sonnet', 'haiku']);
 });
diff --git a/test/projetos-rotas.test.js b/test/projetos-rotas.test.js
--- a/test/projetos-rotas.test.js
+++ b/test/projetos-rotas.test.js
@@ -5,6 +5,7 @@ import { createServer } from 'node:http';
 import { createBanco } from '../src/banco.js';
 import { criarEstadoDe } from '../src/demandas.js';
 import { sendJson } from '../src/http.js';
+import { projetoDe } from '../src/projetos.js';
 import { createProjetosRoutes } from '../src/projetos-rotas.js';
 import { projectOf } from '../src/state.js';
 
@@ -12,10 +13,12 @@ const TOKEN = 'token-de-teste';
 const CHAVE = 'chave-do-log-job';
 
 /** Servidor de verdade com as rotas, banco em memória e store, motor e log-job falsos. */
-async function montar({ launch = true, semBanco = false, logJob: falhaDoLogJob = null } = {}) {
+async function montar({ launch = true, semBanco = false, logJob: falhaDoLogJob = null, falhaNoNome = null } = {}) {
   const banco = createBanco({ arquivo: ':memory:' });
-  banco.acrescentarProjeto('Loja', 'Gflex', 1);
-  banco.acrescentarProjeto('site', null, 1);
+  banco.salvarProjeto(null, { nome: 'Loja', cliente: 'Gflex', pastas: { mac: '/u/dev/Loja', 'vps-dev': '/home/dev/projects/loja' }, repositorios: [], apelidos: ['loja-velha'] }, 1);
+  banco.salvarProjeto(null, { nome: 'site', cliente: null, pastas: { mac: '/u/dev/site' }, repositorios: [], apelidos: [] }, 1);
+  banco.verPasta({ maquina: 'mac', caminho: '/u/dev/hering/jaguar-beta', nome: 'jaguar-beta', vistaEm: 90 });
+  banco.verPasta({ maquina: 'mac', caminho: '/u/dev/Loja', nome: 'Loja', vistaEm: 95 });
   banco.criarDemanda({ id: 'd1', titulo: 'Relatório', pasta: '/u/dev/Loja', projeto: 'Loja', criadaEm: 10 });
   banco.criarDemanda({ id: 'd2', titulo: 'Do site', pasta: '/u/dev/site', projeto: 'site', criadaEm: 20 });
   banco.criarDemanda({ id: 'd3', titulo: 'Velha', pasta: '/u/dev/loja', projeto: 'loja', criadaEm: 5 });
@@ -27,7 +30,10 @@ async function montar({ launch = true, semBanco = false, logJob: falhaDoLogJob =
     vps: { id: 'vps', cwd: '/home/dev/projects/loja', status: 'working', machine: 'vps-dev', firstPrompt: 'confere a trava' },
     outra: { id: 'outra', cwd: '/u/dev/site', status: 'idle', title: 'do site' },
     fim: { id: 'fim', cwd: '/u/dev/loja', status: 'ended', title: 'acabou' },
+    solta: { id: 'solta', cwd: '/u/dev/hering/jaguar-beta', status: 'idle', title: 'sem projeto' },
   };
+  let memoria = banco.cadastro();
+  const mudancas = [];
   const avisos = [];
   const store = { get: (id) => sessoes[id], notify: () => avisos.push('notify') };
   const statusAtual = (id) => sessoes[id]?.status;
@@ -37,17 +43,25 @@ async function montar({ launch = true, semBanco = false, logJob: falhaDoLogJob =
     ligado: falhaDoLogJob !== 'desligado',
     registros: async (nome, limite) => {
       chamadas.push([nome, limite]);
+      if (falhaDoLogJob || nome === falhaNoNome) throw new Error(falhaDoLogJob ?? 'fora do ar');
+      return [{ description: `Fez ${nome}`, status: 'done', machine: 'mac', branch: 'main', loggedAt: `2026-12-0${chamadas.length}T10:00:00Z` }];
+    },
+    projetos: async () => {
       if (falhaDoLogJob) throw new Error(falhaDoLogJob);
-      return [{ description: 'Fez X', status: 'done', machine: 'mac', branch: 'main', loggedAt: '2026-12-07T10:00:00Z' }];
+      return [{ nome: 'jaguar-beta', cliente: 'Hering' }, { nome: 'LOJA', cliente: 'Gflex' }];
     },
   };
   const linhas = [];
   const routes = createProjetosRoutes({
     banco: semBanco ? null : banco,
+    cadastro: () => memoria,
+    aoMudarCadastro: () => { memoria = banco.cadastro(); mudancas.push('cadastro'); },
     logJob,
     store,
     motor: { conhece: (id) => id === 'm1' },
-    sessoes: () => Object.values(sessoes).map((s) => ({ ...s, project: projectOf(s.cwd), name: s.title ?? s.id, lastEventAt: 50 })),
+    sessoes: () => Object.values(sessoes).map((s) => ({
+      ...s, project: projectOf(s.cwd), projetoCadastrado: projetoDe({ maquina: s.machine, cwd: s.cwd }, memoria), name: s.title ?? s.id, lastEventAt: 50,
+    })),
     estadoDe,
     maquinas: () => ['mac', 'vps-dev'],
     isOn: (chave) => chave === 'launch' && launch,
@@ -69,11 +83,12 @@ async function montar({ launch = true, semBanco = false, logJob: falhaDoLogJob =
     return { status: resposta.status, body: await resposta.json().catch(() => null) };
   };
   const close = () => new Promise((resolve) => { server.closeAllConnections(); server.close(resolve); });
-  return { pedir, close, banco, avisos, chamadas, linhas };
+  return { pedir, close, banco, avisos, chamadas, linhas, mudancas };
 }
 
 const ROTAS = [
-  ['GET', '/api/projetos'], ['GET', '/api/projetos/loja'], ['GET', '/api/projetos/loja/registros'], ['POST', '/api/projetos/loja'],
+  ['GET', '/api/projetos'], ['POST', '/api/projetos'], ['GET', '/api/projetos/sem-projeto'], ['GET', '/api/projetos/loja'],
+  ['GET', '/api/projetos/loja/registros'], ['POST', '/api/projetos/loja'], ['POST', '/api/projetos/loja/apagar'],
   ['POST', '/api/ligacoes/app'], ['POST', '/api/ligacoes/app/desligar'],
 ];
 
@@ -121,7 +136,7 @@ test('GET /api/projetos: grupos por cliente; ?escondidos=1 traz os escondidos',
       ['Gflex', [['Loja', 1, 2]]],
       [null, [['site', 1, 0]]],
     ]);
-    app.banco.mudarProjeto('site', { escondido: true });
+    await app.pedir('/api/projetos/site', { method: 'POST', body: { escondido: true } });
     assert.deepEqual((await app.pedir('/api/projetos')).body.data.grupos.map((g) => g.cliente), ['Gflex']);
     const todos = await app.pedir('/api/projetos', { query: '?escondidos=1' });
     assert.equal(todos.body.data.escondidos, 1);
@@ -144,16 +159,24 @@ test('GET /api/projetos/<nome>: sessões abertas (do motor e de fora), demandas
   }
 });
 
-test('registros: os 20 mais novos pelo nome do projeto; falha vira { erro } com o motivo, sem a chave', async () => {
+test('registros: junta os nomes do projeto, os mais novos primeiro; um nome que falha vira aviso; todos falhando, { erro }', async () => {
   const app = await montar();
   try {
     const { status, body } = await app.pedir('/api/projetos/LOJA/registros');
     assert.equal(status, 200);
-    assert.equal(body.data.registros[0].description, 'Fez X');
-    assert.deepEqual(app.chamadas, [['Loja', 20]]);
+    assert.deepEqual(app.chamadas, [['Loja', 20], ['loja-velha', 20]], 'o nome das pastas é o do projeto: vai uma vez');
+    assert.deepEqual(body.data.registros.map((r) => r.description), ['Fez loja-velha', 'Fez Loja']);
+    assert.equal(body.data.aviso, undefined);
   } finally {
     await app.close();
   }
+  const umFalha = await montar({ falhaNoNome: 'loja-velha' });
+  try {
+    const { body } = await umFalha.pedir('/api/projetos/loja/registros');
+    assert.deepEqual([body.data.registros.map((r) => r.description), body.data.aviso], [['Fez Loja'], 'fora do ar']);
+  } finally {
+    await umFalha.close();
+  }
   for (const motivo of ['fora do ar', 'chave recusada', 'desligado']) {
     const falha = await montar({ logJob: motivo });
     try {
@@ -167,29 +190,98 @@ test('registros: os 20 mais novos pelo nome do projeto; falha vira { erro } com
   }
 });
 
-test('POST /api/projetos/<nome>: só com Abrir sessões; muda o cliente e esconde; corpo inválido dá 400', async () => {
+test('POST /api/projetos cria e relê o cadastro; recusas dão 400 com o motivo; sem Abrir sessões, 403', async () => {
   const desligado = await montar({ launch: false });
   try {
+    assert.equal((await desligado.pedir('/api/projetos', { method: 'POST', body: { nome: 'x', pastas: { mac: '/u/dev/x' } } })).status, 403);
     assert.equal((await desligado.pedir('/api/projetos/site', { method: 'POST', body: { cliente: 'X' } })).status, 403);
+    assert.equal((await desligado.pedir('/api/projetos/site/apagar', { method: 'POST' })).status, 403);
   } finally {
     await desligado.close();
   }
   const app = await montar();
   try {
-    const { status, body } = await app.pedir('/api/projetos/SITE', { method: 'POST', body: { cliente: 'OAB-RJ' } });
+    const corpo = { nome: 'jaguar-beta', cliente: 'Hering', pastas: { mac: '/u/dev/hering/jaguar-beta/' }, repositorios: [], apelidos: [] };
+    const { status, body } = await app.pedir('/api/projetos', { method: 'POST', body: corpo });
     assert.equal(status, 200);
-    assert.deepEqual(body.data.projeto, {
-      nome: 'site', cliente: 'OAB-RJ', escondido: false, criadoEm: 1, mudadoEm: 100, pastas: {}, repositorios: [], apelidos: [],
+    assert.deepEqual(body.data.projeto.pastas, { mac: '/u/dev/hering/jaguar-beta' });
+    assert.deepEqual(app.mudancas, ['cadastro']);
+    assert.deepEqual((await app.pedir('/api/projetos')).body.data.grupos.map((g) => g.cliente), ['Gflex', 'Hering', null]);
+    const recusa = async (extra) => {
+      const resposta = await app.pedir('/api/projetos', { method: 'POST', body: { ...corpo, nome: 'outro', pastas: { mac: '/u/dev/outro' }, ...extra } });
+      return [resposta.status, resposta.body.error];
+    };
+    assert.deepEqual(await recusa({ nome: 'LOJA' }), [400, 'já existe um projeto "LOJA"']);
+    assert.deepEqual(await recusa({ apelidos: ['loja-velha'] }), [400, '"loja-velha" já é do projeto "Loja"']);
+    assert.deepEqual(await recusa({ pastas: { mac: '/u/dev/Loja' } }), [400, 'a pasta /u/dev/Loja da mac já é do projeto "Loja"']);
+    assert.deepEqual(await recusa({ pastas: { mac: "/u/dev/x'; rm -rf ~" } }), [400, 'a pasta da mac não é um caminho válido (absoluto, sem .. e sem caracteres especiais)']);
+    assert.deepEqual(await recusa({ pastas: { 'vps-qa': '/home/qa/x' } }), [400, 'a máquina vps-qa não está nos Ajustes']);
+    assert.deepEqual(await recusa({ nome: 'sem-projeto' }), [400, '"sem-projeto" é reservado; escolha outro nome']);
+    assert.equal((await app.pedir('/api/projetos', { method: 'POST', body: [] })).status, 400);
+    assert.equal(app.mudancas.length, 1, 'recusa não relê o cadastro');
+  } finally {
+    await app.close();
+  }
+});
+
+test('POST /api/projetos/<nome> edita só o que vem; renomear leva as demandas e a página muda de nome', async () => {
+  const app = await montar();
+  try {
+    const cliente = await app.pedir('/api/projetos/SITE', { method: 'POST', body: { cliente: 'OAB-RJ' } });
+    assert.equal(cliente.status, 200);
+    assert.deepEqual(cliente.body.data.projeto, {
+      nome: 'site', cliente: 'OAB-RJ', escondido: false, criadoEm: 1, mudadoEm: 100, pastas: { mac: '/u/dev/site' }, repositorios: [], apelidos: [],
     });
     assert.equal((await app.pedir('/api/projetos/site', { method: 'POST', body: { escondido: true } })).body.data.projeto.escondido, true);
     assert.equal((await app.pedir('/api/projetos/site', { method: 'POST', body: { cliente: 'x'.repeat(61) } })).status, 400);
-    assert.equal((await app.pedir('/api/projetos/site', { method: 'POST', body: {} })).status, 400);
     assert.equal((await app.pedir('/api/projetos/nao-existe', { method: 'POST', body: { escondido: true } })).status, 404);
+    const renomear = await app.pedir('/api/projetos/loja', { method: 'POST', body: { nome: 'mercado' } });
+    assert.equal(renomear.body.data.projeto.nome, 'mercado');
+    assert.deepEqual(['d1', 'd3'].map((id) => app.banco.demanda(id).projeto), ['mercado', 'mercado']);
+    assert.equal((await app.pedir('/api/projetos/loja')).status, 404);
+    assert.deepEqual((await app.pedir('/api/projetos/mercado')).body.data.demandas.abertas.map((d) => d.id), ['d1']);
+  } finally {
+    await app.close();
+  }
+});
+
+test('POST /api/projetos/<nome>/apagar: o projeto sai, as demandas guardam o nome e voltam com ele', async () => {
+  const app = await montar();
+  try {
+    assert.deepEqual((await app.pedir('/api/projetos/LOJA/apagar', { method: 'POST' })).body.data, { apagado: 'Loja' });
+    assert.equal((await app.pedir('/api/projetos/loja')).status, 404);
+    assert.equal(app.banco.demanda('d1').projeto, 'Loja');
+    assert.equal((await app.pedir('/api/projetos/loja/apagar')).status, 404);
+    await app.pedir('/api/projetos', { method: 'POST', body: { nome: 'loja', pastas: { mac: '/u/dev/Loja' } } });
+    assert.deepEqual((await app.pedir('/api/projetos/loja')).body.data.demandas.abertas.map((d) => d.id), ['d1']);
   } finally {
     await app.close();
   }
 });
 
+test('GET /api/projetos/sem-projeto: só o token basta; o log-job fora vira aviso e ficam as pastas', async () => {
+  const app = await montar({ launch: false });
+  try {
+    const { status, body } = await app.pedir('/api/projetos/sem-projeto');
+    assert.equal(status, 200);
+    assert.deepEqual(body.data, {
+      linhas: [{ nome: 'jaguar-beta', cliente: 'Hering', pastas: [{ maquina: 'mac', caminho: '/u/dev/hering/jaguar-beta' }], ultimaAtividade: 90 }],
+      total: 1,
+      aviso: null,
+    });
+    assert.equal((await app.pedir('/api/projetos/sem-projeto', { method: 'POST', body: {} })).status, 403);
+  } finally {
+    await app.close();
+  }
+  const fora = await montar({ logJob: 'fora do ar' });
+  try {
+    const { body } = await fora.pedir('/api/projetos/SEM-PROJETO', { query: '?todos=1' });
+    assert.deepEqual([body.data.linhas.map((l) => [l.nome, l.cliente]), body.data.aviso], [[['jaguar-beta', null]], 'fora do ar']);
+  } finally {
+    await fora.close();
+  }
+});
+
 test('ligar a uma demanda existente do mesmo projeto: grava a ligação com o nome da sessão e avisa o store; desligar desfaz', async () => {
   const app = await montar();
   try {
@@ -215,9 +307,11 @@ test('ligar com "Nova demanda": cria a demanda do projeto e da pasta da sessão,
     const { status, body } = await app.pedir('/api/ligacoes/app', { method: 'POST', body: { nova: { titulo: '' } } });
     assert.equal(status, 200);
     const demanda = app.banco.demanda(body.data.demandaId);
-    assert.deepEqual([demanda.titulo, demanda.projeto, demanda.pasta], ['ajusta o relatório', 'loja', '/u/dev/loja']);
+    assert.deepEqual([demanda.titulo, demanda.projeto, demanda.pasta], ['ajusta o relatório', 'Loja', '/u/dev/loja']);
     assert.equal(app.banco.ligacaoDe('app').demandaId, demanda.id);
     assert.deepEqual(app.banco.sessoesDaDemanda(demanda.id), []);
+    const semProjeto = await app.pedir('/api/ligacoes/solta', { method: 'POST', body: { nova: { titulo: 'x' } } });
+    assert.deepEqual([semProjeto.status, semProjeto.body.error], [409, 'cadastre o projeto desta pasta antes']);
   } finally {
     await app.close();
   }
diff --git a/test/projetos.test.js b/test/projetos.test.js
--- a/test/projetos.test.js
+++ b/test/projetos.test.js
@@ -1,10 +1,9 @@
 // test/projetos.test.js
 import { test } from 'node:test';
 import assert from 'node:assert/strict';
-import { createBanco } from '../src/banco.js';
 import {
-  MAX_CLIENTE, gavetaSemProjeto, listaDeProjetos, mudancaDoProjeto, nomeDaRota, nomesDoProjeto, paginaDoProjeto, pedidoDeLigar,
-  projetoDe, projetoPelaPasta, projetosDaEscolha, sincronizarProjetos,
+  gavetaSemProjeto, listaDeProjetos, nomeDaRota, nomesDoProjeto, paginaDoProjeto, pedidoDeLigar, projetoDe, projetoPelaPasta,
+  projetosDaEscolha,
 } from '../src/projetos.js';
 
 test('nomeDaRota: decodifica o trecho da URL; malformado, vazio ou acima de 200 caracteres dá null', () => {
@@ -16,17 +15,6 @@ test('nomeDaRota: decodifica o trecho da URL; malformado, vazio ou acima de 200
   assert.equal(nomeDaRota('a'.repeat(200)), 'a'.repeat(200));
 });
 
-test('mudancaDoProjeto: cliente até 60 caracteres ou null, escondido booleano; o resto é recusado', () => {
-  assert.deepEqual(mudancaDoProjeto({ cliente: '  OAB-RJ ' }), { cliente: 'OAB-RJ' });
-  assert.deepEqual(mudancaDoProjeto({ cliente: null, escondido: true }), { cliente: null, escondido: true });
-  assert.deepEqual(mudancaDoProjeto({ cliente: '   ' }), { cliente: null });
-  assert.deepEqual(mudancaDoProjeto({ escondido: false }), { escondido: false });
-  assert.throws(() => mudancaDoProjeto({ cliente: 'x'.repeat(MAX_CLIENTE + 1) }), /60 caracteres/);
-  assert.throws(() => mudancaDoProjeto({ cliente: 3 }), /cliente/);
-  assert.throws(() => mudancaDoProjeto({ escondido: 'sim' }), /escondido/);
-  assert.throws(() => mudancaDoProjeto({}), /nada para mudar/);
-});
-
 test('pedidoDeLigar: uma demanda existente ou uma nova com título (vazio usa o nome da sessão)', () => {
   assert.deepEqual(pedidoDeLigar({ demandaId: 'd1' }, 'nome da sessão'), { demandaId: 'd1' });
   assert.deepEqual(pedidoDeLigar({ nova: { titulo: '  Relatório  por seccional ' } }, 'x'), { nova: { titulo: 'Relatório por seccional' } });
@@ -119,17 +107,6 @@ test('gaveta com o log-job fora: só as pastas, sem cliente', () => {
   assert.deepEqual(linhas, [{ nome: 'loja', cliente: null, pastas: [{ maquina: 'mac', caminho: '/u/dev/loja' }], ultimaAtividade: AGORA }]);
 });
 
-test('sincronizarProjetos: acrescenta os que faltam e completa o cliente vazio; o que você mudou fica', async () => {
-  const banco = createBanco({ arquivo: ':memory:' });
-  banco.acrescentarProjeto('Loja', null, 1);
-  banco.acrescentarProjeto('site', null, 1);
-  banco.mudarProjeto('site', { cliente: 'Meu' }, 2);
-  const logJob = { projetos: async () => [{ nome: 'loja', cliente: 'Gflex' }, { nome: 'site', cliente: 'Outro' }, { nome: 'novo', cliente: null }] };
-  assert.deepEqual(await sincronizarProjetos({ logJob, banco, agora: () => 10 }), { novos: 1, completados: 1 });
-  assert.deepEqual(banco.projetos().map((p) => [p.nome, p.cliente]), [['Loja', 'Gflex'], ['novo', null], ['site', 'Meu']]);
-  await assert.rejects(sincronizarProjetos({ logJob: { projetos: async () => { throw new Error('fora do ar'); } }, banco }), /fora do ar/);
-});
-
 const PROJETOS = [
   { nome: 'oabrj-convenios', cliente: 'OAB-RJ', escondido: false },
   { nome: 'oabrj-anuidades', cliente: 'OAB-RJ', escondido: false },
@@ -144,10 +121,11 @@ test('lista: grupos por cliente (sem cliente por último), sua vez primeiro, dep
     abertas: [{ id: 'd1', projeto: 'OABRJ-Anuidades' }, { id: 'd2', projeto: 'oabrj-anuidades' }, { id: 'd3', projeto: 'painel' }],
     estadoDe: (id) => ({ estado: id === 'd2' ? 'sua-vez' : 'parada' }),
     sessoes: [
-      { project: 'painel', status: 'working', lastEventAt: 900 },
-      { project: 'painel', status: 'waiting', lastEventAt: 800 },
-      { project: 'painel', status: 'idle', lastEventAt: 950 },
-      { project: 'oabrj-convenios', status: 'ended', lastEventAt: 300 },
+      { projetoCadastrado: 'painel', status: 'working', lastEventAt: 900 },
+      { projetoCadastrado: 'painel', status: 'waiting', lastEventAt: 800 },
+      { projetoCadastrado: 'painel', status: 'idle', lastEventAt: 950 },
+      { projetoCadastrado: 'oabrj-convenios', status: 'ended', lastEventAt: 300 },
+      { project: 'garmin', projetoCadastrado: null, status: 'working', lastEventAt: 999 },
     ],
     atividade: { 'oabrj-anuidades': 100, painel: 500 },
   });
@@ -167,14 +145,17 @@ test('lista: com "Mostrar escondidos" o escondido aparece, marcado', () => {
   assert.deepEqual(grupos.at(-1).projetos.map((p) => [p.nome, p.escondido]), [['backend', true], ['garmin', false]]);
 });
 
-test('página: sessões abertas do projeto, demandas abertas na ordem do estado com as sessões, concluídas e pastas', () => {
+test('página: sessões abertas do projeto, demandas abertas na ordem do estado com as sessões, concluídas e pastas cadastradas', () => {
   const demandas = [
     { id: 'd4', titulo: 'Antiga', projeto: 'Loja', criadaEm: 10, concluidaEm: 40 },
     { id: 'd3', titulo: 'Parada', projeto: 'loja', criadaEm: 30, concluidaEm: null },
     { id: 'd2', titulo: 'Esperando', projeto: 'loja', criadaEm: 20, concluidaEm: null },
   ];
   const pagina = paginaDoProjeto({
-    projeto: { nome: 'loja', cliente: 'Gflex', escondido: false, criadoEm: 1, mudadoEm: null },
+    projeto: {
+      nome: 'loja', cliente: 'Gflex', escondido: false, criadoEm: 1, mudadoEm: null, repositorios: [], apelidos: [],
+      pastas: { 'vps-antiga': '/srv/loja', 'vps-dev': '/home/dev/projects/loja', mac: '/u/dev/Loja' },
+    },
     demandas,
     estadoDe: (id) => ({ estado: id === 'd2' ? 'sua-vez' : 'parada' }),
     sessoesDoMotor: (id) => (id === 'd2' ? [{ id: 'm1', modo: 'investigacao', encerradaEm: null }] : []),
@@ -182,22 +163,15 @@ test('página: sessões abertas do projeto, demandas abertas na ordem do estado
     entrega: (id) => (id === 'd2' ? { respondidaEm: null } : null),
     contarEntregas: (id) => (id === 'd2' ? 1 : 0),
     sessoes: [
-      { id: 'm1', name: 'Esperando', project: 'Loja', status: 'working', machine: '', origin: '', motor: true, modo: 'investigacao' },
-      { id: 'fora-1', name: 'do app', project: 'loja', status: 'waiting', machine: 'vps-dev', origin: 'app', demanda: { id: 'd2', titulo: 'Esperando' } },
-      { id: 'fora-3', name: 'solta', project: 'loja', status: 'idle', machine: '', origin: 'cli' },
-      { id: 'fim', name: 'acabou', project: 'loja', status: 'ended', machine: '' },
-      { id: 'outro', name: 'outro', project: 'site', status: 'idle', machine: '' },
-    ],
-    pastas: [
-      { maquina: 'mac', caminho: '/u/dev/Loja', nome: 'Loja', vistaEm: 30 },
-      { maquina: 'mac', caminho: '/u/velho/loja', nome: 'loja', vistaEm: 10 },
-      { maquina: 'vps-dev', caminho: '/home/dev/projects/loja', nome: 'loja', vistaEm: 20 },
-      { maquina: 'vps-antiga', caminho: '/srv/loja', nome: 'loja', vistaEm: 5 },
-      { maquina: 'mac', caminho: '/u/dev/site', nome: 'site', vistaEm: 50 },
+      { id: 'm1', name: 'Esperando', projetoCadastrado: 'Loja', status: 'working', machine: '', origin: '', motor: true, modo: 'investigacao' },
+      { id: 'fora-1', name: 'do app', projetoCadastrado: 'loja', status: 'waiting', machine: 'vps-dev', origin: 'app', demanda: { id: 'd2', titulo: 'Esperando' } },
+      { id: 'fora-3', name: 'solta', projetoCadastrado: 'loja', status: 'idle', machine: '', origin: 'cli' },
+      { id: 'fim', name: 'acabou', projetoCadastrado: 'loja', status: 'ended', machine: '' },
+      { id: 'outro', name: 'outro', project: 'loja', projetoCadastrado: null, status: 'idle', machine: '' },
     ],
     maquinas: ['mac', 'vps-dev'],
   });
-  assert.deepEqual(pagina.projeto, { nome: 'loja', cliente: 'Gflex', escondido: false });
+  assert.deepEqual(pagina.projeto, { nome: 'loja', cliente: 'Gflex', escondido: false, repositorios: [], apelidos: [] });
   assert.deepEqual(pagina.sessoes.map((s) => [s.id, s.deFora, s.demanda?.id ?? null]), [['m1', false, null], ['fora-1', true, 'd2'], ['fora-3', true, null]]);
   assert.deepEqual(pagina.sessoes[1], {
     id: 'fora-1', nome: 'do app', status: 'waiting', maquina: 'vps-dev', origem: 'app', deFora: true, modo: null, desligada: false,
@@ -214,5 +188,7 @@ test('página: sessões abertas do projeto, demandas abertas na ordem do estado
   });
   assert.deepEqual(pagina.demandas.concluidas, [{ id: 'd4', titulo: 'Antiga', concluidaEm: 40 }]);
   assert.equal(pagina.demandas.totalConcluidas, 1);
-  assert.deepEqual(pagina.pastas, [{ maquina: 'mac', caminho: '/u/dev/Loja' }, { maquina: 'vps-dev', caminho: '/home/dev/projects/loja' }]);
+  assert.deepEqual(pagina.pastas, [
+    { maquina: 'mac', caminho: '/u/dev/Loja' }, { maquina: 'vps-dev', caminho: '/home/dev/projects/loja' }, { maquina: 'vps-antiga', caminho: '/srv/loja' },
+  ]);
 });
PATCH
````

- [ ] **Step 2: Rodar e ver falhar**

```bash
node --test --test-timeout=5000 test/projetos.test.js test/projetos-rotas.test.js test/actions.test.js test/demandas.test.js test/comandos-rotas.test.js
```

Esperado: FALHA (`# pass 43`, `# fail 17`), com `pastasVistas is not a function` e `test timed out after 5000ms` em `test/comandos-rotas.test.js`. Sem o `--test-timeout`, esse arquivo espera para sempre.

- [ ] **Step 3: A virada**

````bash
git apply <<'PATCH'
diff --git a/src/actions.js b/src/actions.js
--- a/src/actions.js
+++ b/src/actions.js
@@ -10,6 +10,7 @@ import { cleanMessage, wrapMessage } from './chat.js';
 import { FEATURE_KEYS, MAC_ID } from './config.js';
 import { novaDemanda, pedidoDeDemanda, pedidoDeLivre } from './demandas.js';
 import { readBody, readHookEvent, sendJson, SESSION_ID } from './http.js';
+import { projetoPelaPasta, projetosDaEscolha } from './projetos.js';
 
 const MAX_API_BODY = 16 * 1024;
 const MAX_WAIT_BODY = 1024 * 1024;
@@ -33,24 +34,6 @@ const sendMotorError = (res, error) => {
 const SESSION_ACTION = /^\/api\/sessions\/([\w-]{1,80})\/(archive|unarchive|message|interrupt|close|remove|modo|livre|proposta)$/;
 const DEMANDA_ACTION = /^\/api\/demandas\/([\w-]{1,80})\/(concluir|continuar)$/;
 
-/**
- * Pastas vistas (tabela pasta_vista, da mais nova para a mais velha) → projetos casados pelo nome da pasta, sem
- * diferença de maiúsculas (Loja e loja são um só, com a grafia vista por último):
- * [{ nome, pastas: { mac: '/u/dev/loja', 'vps-dev': '/home/dev/projects/loja' } }]. Vale a pasta vista por último
- * em cada máquina; máquina fora de `maquinas` (saiu dos Ajustes) e projeto escondido (tabela projeto) não entram.
- */
-export function knownProjects(linhas, maquinas, escondidos = []) {
-  const fora = new Set(escondidos.map((nome) => nome.toLowerCase()));
-  const projetos = new Map();
-  linhas.filter((linha) => maquinas.includes(linha.maquina) && !fora.has(linha.nome.toLowerCase())).forEach(({ maquina, caminho, nome }) => {
-    const chave = nome.toLowerCase();
-    const projeto = projetos.get(chave) ?? { nome, pastas: {} };
-    // Duas pastas de mesmo nome na mesma máquina: só a vista por último é oferecida.
-    if (!projeto.pastas[maquina]) projetos.set(chave, { ...projeto, pastas: { ...projeto.pastas, [maquina]: caminho } });
-  });
-  return [...projetos.values()].sort((a, b) => a.nome.localeCompare(b.nome));
-}
-
 /** Sessão que ganhou pasta agora (nova, ou o cwd mudou) → a raiz do projeto naquela máquina; senão null. */
 export function pastaVistaDe(antes, depois, agora) {
   if (!depois?.cwd || antes?.cwd === depois.cwd) return null;
@@ -74,16 +57,15 @@ const wantsWatch = (body) => body.vigiar === true;
 
 /**
  * @param {object} deps store, chat, panel, control, discovery, motor (src/motor.js), banco (src/banco.js),
- *   pastasVistas() (as linhas de pasta_vista), maquinas() (os ids da escolha, src/escolha-maquina.js),
- *   escondidos() (os nomes dos projetos escondidos, que saem da Nova demanda),
+ *   cadastro() (os projetos cadastrados, src/banco.js), maquinas() (os ids da escolha, src/escolha-maquina.js),
  *   features ({ get, set }), vigia ({ watch, isWatched }), isLoopback(req), isHookCaller(req) (loopback e sem
  *   cabeçalho de navegador), hasToken(req, url, opts), logError(context, error) e log(line)
  */
 export function createActionRoutes(deps) {
-  const { store, chat, panel, control, discovery, motor, banco, pastasVistas, maquinas, escondidos, features, vigia, isLoopback, isHookCaller, hasToken, logError, log } = deps;
+  const { store, chat, panel, control, discovery, motor, banco, cadastro, maquinas, features, vigia, isLoopback, isHookCaller, hasToken, logError, log } = deps;
   const isOn = (key) => features.get()[key] === true;
   const forbidden = (res) => sendJson(res, 403, { success: false, error: OFF });
-  const projetos = () => knownProjects(pastasVistas(), maquinas(), escondidos());
+  const projetos = () => projetosDaEscolha(cadastro(), maquinas());
 
   /** Id curto de uma sessão de segundo plano: aberta pelo painel ou listada como "background" pelo `claude agents`. */
   const jobOf = (id) => panel.jobOf(id)
@@ -173,7 +155,8 @@ export function createActionRoutes(deps) {
 
   /**
    * Nova demanda: cria a demanda (modo Livre) e abre a sessão pelo motor, na máquina pedida (sem `maquina`, o Mac).
-   * A pasta tem de ser uma das vistas naquela máquina. A filha abre na máquina e na pasta da mãe.
+   * A pasta tem de ser a cadastrada de um projeto naquela máquina. A filha abre na máquina e na pasta da mãe, que tem
+   * de estar dentro da pasta de um projeto. A demanda grava o nome do projeto cadastrado.
    * A vigia liga na hora: o id já existe.
    */
   async function handleDemanda(req, res) {
@@ -188,17 +171,25 @@ export function createActionRoutes(deps) {
     // includes recusa também o que não for texto.
     if (!maquinas().includes(maquina)) return sendJson(res, 400, { success: false, error: 'escolha uma máquina da lista' });
     let pedido;
+    let projeto;
     try {
-      const pasta = parent ? projectRoot(parent.cwd) : body.pasta;
-      const pastas = pastasVistas().filter((linha) => linha.maquina === maquina).map((linha) => linha.caminho);
-      pedido = pedidoDeDemanda({ ...body, pasta }, pastas);
+      if (parent) {
+        const pasta = projectRoot(parent.cwd);
+        projeto = projetoPelaPasta({ maquina, cwd: pasta }, cadastro());
+        if (!projeto) throw new Error('a pasta da sessão mãe não é de nenhum projeto cadastrado');
+        pedido = pedidoDeDemanda({ ...body, pasta }, [pasta]);
+      } else {
+        const daMaquina = projetos().filter((p) => p.pastas[maquina]);
+        pedido = pedidoDeDemanda(body, daMaquina.map((p) => p.pastas[maquina]));
+        projeto = daMaquina.find((p) => p.pastas[maquina] === pedido.pasta).nome;
+      }
     } catch (error) {
       return sendJson(res, 400, { success: false, error: error.message });
     }
     if (!motor.disponivel()) {
       return sendJson(res, 502, { success: false, error: 'não achei o comando claude neste Mac; rode o instalador de novo num terminal em que `claude` funcione' });
     }
-    const demanda = novaDemanda(pedido);
+    const demanda = novaDemanda({ ...pedido, projeto });
     try {
       banco.criarDemanda(demanda);
       const sessionId = await motor.abrir({ demanda, modelo: pedido.modelo, pedido: pedido.pedido, maquina, modo: pedido.modo });
diff --git a/src/banco.js b/src/banco.js
--- a/src/banco.js
+++ b/src/banco.js
@@ -224,24 +224,6 @@ export function createBanco({ arquivo }) {
     /** As pastas vistas, da mais nova para a mais velha. */
     pastasVistas: () => listaPastas.all().map(plano),
     cadastro,
-    projetos: () => db.prepare(`${PROJETO} ORDER BY nome`).all().map(projetoDaLinha),
-    /** true se entrou; um nome que já existe (em qualquer grafia) fica como está. */
-    acrescentarProjeto: (nome, cliente, criadoEm = Date.now()) => db.prepare(`INSERT INTO projeto (nome, cliente, criado_em) VALUES (?, ?, ?)
-      ON CONFLICT (nome) DO NOTHING`).run(nome, cliente, criadoEm).changes > 0,
-    /** O cliente do log-job só entra onde está vazio e você não escolheu (mudado_em). true se mudou. */
-    completarCliente: (nome, cliente) => db.prepare('UPDATE projeto SET cliente = ? WHERE nome = ? AND cliente IS NULL AND mudado_em IS NULL')
-      .run(cliente, nome).changes > 0,
-    /** { cliente } e/ou { escondido }: mudado_em só quando o cliente veio. true se o projeto existe. */
-    mudarProjeto(nome, mudanca, agora = Date.now()) {
-      const temCliente = Object.hasOwn(mudanca, 'cliente');
-      const temEscondido = Object.hasOwn(mudanca, 'escondido');
-      return db.prepare(`UPDATE projeto SET
-        cliente = CASE WHEN ? THEN ? ELSE cliente END,
-        mudado_em = CASE WHEN ? THEN ? ELSE mudado_em END,
-        escondido = CASE WHEN ? THEN ? ELSE escondido END WHERE nome = ?`)
-        .run(temCliente ? 1 : 0, temCliente ? mudanca.cliente : null, temCliente ? 1 : 0, agora, temEscondido ? 1 : 0,
-          mudanca.escondido ? 1 : 0, nome).changes > 0;
-    },
     /** O projeto pelo nome, sem diferença de maiúsculas, com as pastas e os nomes; null se não existe. */
     projeto: (nome) => cadastro().find((p) => p.nome.toLowerCase() === String(nome).toLowerCase()) ?? null,
     /**
diff --git a/src/comandos-rotas.js b/src/comandos-rotas.js
--- a/src/comandos-rotas.js
+++ b/src/comandos-rotas.js
@@ -11,9 +11,9 @@ import { projectRoot } from './state.js';
 
 /**
  * @param {object} deps comandos (src/comandos.js, ou null), motor, store, maquinas() (os ids da escolha),
- *   pastasVistas() (as linhas { maquina, caminho } do banco), hasToken(req, url) e log(linha)
+ *   pastas() (as linhas { maquina, caminho } das pastas cadastradas e das vistas), hasToken(req, url) e log(linha)
  */
-export function createComandosRoutes({ comandos, motor, store, maquinas, pastasVistas, hasToken, log = () => {} }) {
+export function createComandosRoutes({ comandos, motor, store, maquinas, pastas: pastasConhecidas, hasToken, log = () => {} }) {
   const erro = (res, status, texto) => sendJson(res, status, { success: false, error: texto });
   const responder = (res, itens, chamaOClaude = false) =>
     sendJson(res, 200, { success: true, data: { itens, ...(chamaOClaude && { chamaOClaude }) } });
@@ -57,7 +57,7 @@ export function createComandosRoutes({ comandos, motor, store, maquinas, pastasV
 
   function daPasta(res, maquina, pasta) {
     if (!maquinas().includes(maquina)) return erro(res, 400, 'escolha uma máquina da lista');
-    const pastas = pastasVistas().filter((linha) => linha.maquina === maquina).map((linha) => linha.caminho);
+    const pastas = pastasConhecidas().filter((linha) => linha.maquina === maquina).map((linha) => linha.caminho);
     if (!pastas.includes(pasta)) return erro(res, 400, 'escolha uma pasta de projeto da lista');
     return listar(res, { maquina, pasta }, { nativos: true });
   }
diff --git a/src/demandas.js b/src/demandas.js
--- a/src/demandas.js
+++ b/src/demandas.js
@@ -5,7 +5,6 @@
 // criarEstadoDe recebe o banco e o status de cada sessão por injeção; não faz I/O próprio.
 import { randomUUID } from 'node:crypto';
 import { MODOS } from './modos.js';
-import { projectOf } from './state.js';
 
 /** Lista fixa: o motor passa o apelido ao `claude`, que escolhe a versão mais nova de cada um. */
 export const MODELOS = Object.freeze(['opus', 'sonnet', 'haiku']);
@@ -82,7 +81,7 @@ export function criarEstadoDe({ banco, statusAtual }) {
   };
 }
 
-/** O registro da demanda nova (o modo é da sessão; a demanda só tem título e projeto). */
-export function novaDemanda({ titulo, pasta }, { agora = Date.now(), id = randomUUID() } = {}) {
-  return { id, titulo, pasta, projeto: projectOf(pasta), criadaEm: agora };
+/** O registro da demanda nova (o modo é da sessão; a demanda só tem título e projeto, o cadastrado, de quem chama). */
+export function novaDemanda({ titulo, pasta, projeto }, { agora = Date.now(), id = randomUUID() } = {}) {
+  return { id, titulo, pasta, projeto, criadaEm: agora };
 }
diff --git a/src/escolha-rotas.js b/src/escolha-rotas.js
--- a/src/escolha-rotas.js
+++ b/src/escolha-rotas.js
@@ -10,7 +10,7 @@ const CHAVES = Object.freeze(['padroesDeRede', 'testesDeRede', 'limiteDeSessoes'
 const ehObjeto = (valor) => Boolean(valor) && typeof valor === 'object' && !Array.isArray(valor);
 
 /**
- * @param {object} deps projetos() (src/actions.js, knownProjects), maquinas() (maquinasDaEscolha), sessoes()
+ * @param {object} deps projetos() (src/projetos.js#projetosDaEscolha), maquinas() (maquinasDaEscolha), sessoes()
  *   (store.all()), niveis() ({ id: { nivel, puxou } } da Carga), redes (src/redes.js), ajustes ({ get, set }),
  *   isOn(chave), isLoopback(req), hasToken(req, url) e log(linha)
  */
diff --git a/src/projetos-rotas.js b/src/projetos-rotas.js
--- a/src/projetos-rotas.js
+++ b/src/projetos-rotas.js
@@ -1,32 +1,42 @@
 // src/projetos-rotas.js
-// Rotas dos projetos e das sessões de fora ligadas a uma demanda (spec do PR 4):
+// Rotas dos projetos e das sessões de fora ligadas a uma demanda (specs dos PRs 4 e 6):
 //   GET  /api/projetos[?escondidos=1]          a lista agrupada por cliente
+//   POST /api/projetos                         cria: { nome, cliente?, pastas, repositorios?, apelidos? }
+//   GET  /api/projetos/sem-projeto[?todos=1]   a gaveta: nomes e pastas que não caem em nenhum projeto
 //   GET  /api/projetos/<nome>                  a página do projeto
-//   GET  /api/projetos/<nome>/registros        os últimos 20 registros do log-job, ou { erro: <motivo> }
-//   POST /api/projetos/<nome>                  { cliente } e/ou { escondido }
+//   GET  /api/projetos/<nome>/registros        os últimos 20 registros do log-job dos nomes do projeto
+//   POST /api/projetos/<nome>                  edita: os campos de criar e { escondido }; o que não vem fica
+//   POST /api/projetos/<nome>/apagar           tira o projeto; as demandas guardam o nome
 //   POST /api/ligacoes/<sessaoId>              { demandaId } ou { nova: { titulo } }
 //   POST /api/ligacoes/<sessaoId>/desligar
 // Todas pedem o token no cabeçalho; as que mudam algo pedem o Ajuste Abrir sessões. Sem banco (motor desligado),
 // todas respondem 409. O nome na URL não diferencia maiúsculas.
+import { cadastroDoProjeto, SEM_PROJETO } from './cadastro.js';
 import { MAC_ID } from './config.js';
 import { novaDemanda } from './demandas.js';
 import { readBody, sendJson, SESSION_ID } from './http.js';
-import { listaDeProjetos, mudancaDoProjeto, nomeDaRota, paginaDoProjeto, pedidoDeLigar } from './projetos.js';
-import { projectOf, projectRoot, sessionName } from './state.js';
+import {
+  gavetaSemProjeto, listaDeProjetos, nomeDaRota, nomesDoProjeto, paginaDoProjeto, pedidoDeLigar, projetoDe,
+} from './projetos.js';
+import { projectRoot, sessionName } from './state.js';
 
 const MAX_BODY = 16 * 1024;
 const MAX_REGISTROS = 20;
-const ROTA_PROJETO = /^\/api\/projetos(?:\/([^/]+)(\/registros)?)?$/;
+const ROTA_PROJETO = /^\/api\/projetos(?:\/([^/]+)(\/registros|\/apagar)?)?$/;
 const ROTA_LIGACAO = /^\/api\/ligacoes\/([^/]+)(\/desligar)?$/;
 const OFF = 'desligado nos Ajustes';
 
 /**
- * @param {object} deps banco (src/banco.js, ou null com o motor desligado), logJob (src/log-job.js), store, motor,
+ * @param {object} deps banco (src/banco.js, ou null com o motor desligado), cadastro() (a cópia em memória de
+ *   banco.cadastro()), aoMudarCadastro() (relê a cópia e avisa o store), logJob (src/log-job.js), store, motor,
  *   sessoes() (as do snapshot, decoradas), estadoDe(demandaId), maquinas() (os ids da escolha), isOn(chave),
  *   hasToken(req, url), log(linha) e agora()
  */
 export function createProjetosRoutes(deps) {
-  const { banco, logJob, store, motor, sessoes, estadoDe, maquinas, isOn, hasToken, log = () => {}, agora = Date.now } = deps;
+  const {
+    banco, cadastro, aoMudarCadastro, logJob, store, motor, sessoes, estadoDe, maquinas, isOn, hasToken, log = () => {},
+    agora = Date.now,
+  } = deps;
   const erro = (res, status, texto) => sendJson(res, status, { success: false, error: texto });
 
   async function lerCorpo(req, res) {
@@ -44,7 +54,7 @@ export function createProjetosRoutes(deps) {
     return sendJson(res, 200, {
       success: true,
       data: listaDeProjetos({
-        projetos: banco.projetos(),
+        projetos: cadastro(),
         abertas: banco.demandasAbertas(),
         estadoDe,
         sessoes: sessoes(),
@@ -66,41 +76,79 @@ export function createProjetosRoutes(deps) {
         entrega: banco.ultimaEntrega,
         contarEntregas: banco.contarEntregas,
         sessoes: sessoes(),
-        pastas: banco.pastasVistas(),
         maquinas: maquinas(),
       }),
     });
   }
 
-  /** Separado da página: ela não espera o Railway. O motivo vai à página; a chave nunca sai daqui. */
+  /**
+   * Separado da página: ela não espera o Railway. Junta os registros de cada nome do projeto, os mais novos primeiro;
+   * um nome que falha não derruba os outros, e o motivo (o primeiro) vai à página. A chave nunca sai daqui.
+   */
   async function registros(res, projeto) {
+    const respostas = await Promise.allSettled(nomesDoProjeto(projeto).map((nome) => logJob.registros(nome, MAX_REGISTROS)));
+    const falha = respostas.find((r) => r.status === 'rejected');
+    const juntos = respostas.filter((r) => r.status === 'fulfilled').flatMap((r) => r.value)
+      .sort((a, b) => String(b.loggedAt).localeCompare(String(a.loggedAt))).slice(0, MAX_REGISTROS);
+    if (falha && !juntos.length) return sendJson(res, 200, { success: true, data: { erro: falha.reason.message } });
+    return sendJson(res, 200, { success: true, data: { registros: juntos, ...(falha ? { aviso: falha.reason.message } : {}) } });
+  }
+
+  /** A gaveta só lê: pede o token, não o Ajuste. O log-job fora vira o aviso e a gaveta mostra só as pastas. */
+  async function gaveta(res, url) {
+    let nomesDoLogJob = null;
+    let aviso = null;
     try {
-      return sendJson(res, 200, { success: true, data: { registros: await logJob.registros(projeto.nome, MAX_REGISTROS) } });
+      nomesDoLogJob = await logJob.projetos();
     } catch (error) {
-      return sendJson(res, 200, { success: true, data: { erro: error.message } });
+      aviso = error.message;
     }
+    const dados = gavetaSemProjeto({
+      cadastro: cadastro(), nomesDoLogJob, pastas: banco.pastasVistas(), sessoes: sessoes(), agora: agora(),
+      todos: url.searchParams.get('todos') === '1',
+    });
+    return sendJson(res, 200, { success: true, data: { ...dados, aviso } });
   }
 
-  async function mudar(req, res, projeto) {
+  /** Criar (atual null) e editar: valida contra o cadastro, grava, relê a cópia em memória e devolve o projeto. */
+  async function salvar(req, res, atual) {
     const corpo = await lerCorpo(req, res);
     if (!corpo) return undefined;
-    let mudanca;
+    let novo;
     try {
-      mudanca = mudancaDoProjeto(corpo);
+      novo = cadastroDoProjeto(corpo, atual, cadastro(), maquinas());
     } catch (error) {
       return erro(res, 400, error.message);
     }
-    banco.mudarProjeto(projeto.nome, mudanca, agora());
-    log(`projeto mudado pelo painel: ${projeto.nome} (${Object.keys(mudanca).join(', ')})`);
-    return sendJson(res, 200, { success: true, data: { projeto: banco.projeto(projeto.nome) } });
+    try {
+      banco.salvarProjeto(atual?.nome ?? null, novo, agora());
+    } catch (error) {
+      // Só um pedido ao mesmo tempo que outro passa da validação e bate na chave do banco.
+      log(`projeto não salvo: ${error.message}`);
+      return erro(res, 409, 'outro pedido mudou os projetos agora; tente de novo');
+    }
+    aoMudarCadastro();
+    log(atual ? `projeto editado pelo painel: ${atual.nome}${atual.nome === novo.nome ? '' : ` → ${novo.nome}`}` : `projeto criado pelo painel: ${novo.nome}`);
+    return sendJson(res, 200, { success: true, data: { projeto: banco.projeto(novo.nome) } });
   }
 
+  function apagar(req, res, projeto) {
+    req.resume();
+    banco.apagarProjeto(projeto.nome);
+    aoMudarCadastro();
+    log(`projeto apagado pelo painel: ${projeto.nome}`);
+    return sendJson(res, 200, { success: true, data: { apagado: projeto.nome } });
+  }
+
+  /** O projeto cadastrado da sessão do store (que não passa pelo decorate). */
+  const projetoDaSessao = (session) => projetoDe({ maquina: session.machine, cwd: session.cwd }, cadastro());
+
   /** A demanda escolhida, ou o motivo da recusa: [status, texto]. */
   function conferirDemanda(demandaId, session) {
     const demanda = banco.demanda(demandaId);
     if (!demanda) return [404, 'demanda não encontrada'];
     if (demanda.concluidaEm) return [409, 'a demanda já foi concluída'];
-    if (demanda.projeto.toLowerCase() !== projectOf(session.cwd).toLowerCase()) return [409, 'a demanda é de outro projeto'];
+    if (demanda.projeto.toLowerCase() !== String(projetoDaSessao(session)).toLowerCase()) return [409, 'a demanda é de outro projeto'];
     return null;
   }
 
@@ -121,8 +169,9 @@ export function createProjetosRoutes(deps) {
     const ligacao = { sessaoId, maquina: session.machine ?? MAC_ID, titulo: sessionName(session), ligadaEm: agora() };
     let demandaId = pedido.demandaId;
     if (pedido.nova) {
-      if (!projectOf(session.cwd)) return erro(res, 409, 'a sessão não está numa pasta de projeto');
-      const demanda = novaDemanda({ titulo: pedido.nova.titulo, pasta: projectRoot(session.cwd) }, { agora: agora() });
+      const projeto = projetoDaSessao(session);
+      if (!projeto) return erro(res, 409, 'cadastre o projeto desta pasta antes');
+      const demanda = novaDemanda({ titulo: pedido.nova.titulo, pasta: projectRoot(session.cwd), projeto }, { agora: agora() });
       banco.criarDemandaLigada(demanda, { ...ligacao, demandaId: demanda.id });
       demandaId = demanda.id;
     } else {
@@ -145,15 +194,18 @@ export function createProjetosRoutes(deps) {
     return sendJson(res, 200, { success: true, data: { changed } });
   }
 
-  async function projeto(req, res, url, [, trecho, deRegistros]) {
-    if (!trecho) return req.method === 'GET' ? lista(res, url) : erro(res, 405, 'método não permitido');
+  async function projeto(req, res, url, [, trecho, sufixo]) {
+    const post = req.method === 'POST';
+    if (post && sufixo !== '/registros' && !isOn('launch')) return erro(res, 403, OFF);
+    if (!trecho) return post ? salvar(req, res, null) : lista(res, url);
     const nome = nomeDaRota(trecho);
     if (!nome) return erro(res, 400, 'nome de projeto inválido');
-    if (req.method === 'POST' && !deRegistros && !isOn('launch')) return erro(res, 403, OFF);
-    const achado = banco.projeto(nome);
+    if (nome.toLowerCase() === SEM_PROJETO && !sufixo) return post ? erro(res, 405, 'método não permitido') : gaveta(res, url);
+    const achado = cadastro().find((p) => p.nome.toLowerCase() === nome.toLowerCase());
     if (!achado) return erro(res, 404, 'projeto não encontrado');
-    if (req.method === 'POST') return deRegistros ? erro(res, 405, 'método não permitido') : mudar(req, res, achado);
-    return deRegistros ? registros(res, achado) : pagina(res, achado);
+    if (sufixo === '/registros') return post ? erro(res, 405, 'método não permitido') : registros(res, achado);
+    if (sufixo === '/apagar') return post ? apagar(req, res, achado) : erro(res, 405, 'método não permitido');
+    return post ? salvar(req, res, achado) : pagina(res, achado);
   }
 
   async function ligacao(req, res, [, sessaoId, deDesligar]) {
diff --git a/src/projetos.js b/src/projetos.js
--- a/src/projetos.js
+++ b/src/projetos.js
@@ -1,15 +1,13 @@
 // src/projetos.js
-// Projetos (spec do PR 4): a sincronização com o log-job, a lista agrupada por cliente, a página de um projeto e a
-// validação do que chega pelas rotas (src/projetos-rotas.js). Puro: o banco, o log-job e as sessões chegam como
-// argumentos. O nome de projeto nunca diferencia maiúsculas (a pasta Loja e o loja do log-job são um só).
+// Projetos (specs dos PRs 4 e 6): em que projeto cadastrado uma sessão ou um nome cai, os projetos da Nova demanda, a
+// lista agrupada por cliente, a página de um projeto, a gaveta "Sem projeto" e a validação do ligar. Puro: o
+// cadastro, o banco, o log-job e as sessões chegam como argumentos. O nome de projeto nunca diferencia maiúsculas.
 import { basename } from 'node:path';
-import { normalizar, pastaUtil } from './cadastro.js';
+import { MAX_NOME, normalizar, pastaUtil } from './cadastro.js';
 import { MAC_ID } from './config.js';
 import { MAX_TITULO } from './demandas.js';
 import { projectOf } from './state.js';
 
-export const MAX_NOME = 200;
-export const MAX_CLIENTE = 60;
 export const MAX_CONCLUIDAS = 20;
 /** Quantos nomes do projeto a página pergunta ao log-job (spec do PR 6, 3.8). */
 export const MAX_NOMES_DO_REGISTRO = 10;
@@ -35,23 +33,6 @@ export function nomeDaRota(trecho) {
   }
 }
 
-/** Corpo de POST /api/projetos/<nome> → { cliente?, escondido? }. Lança Error com a mensagem para a pessoa. */
-export function mudancaDoProjeto(corpo) {
-  const mudanca = {};
-  if (Object.hasOwn(corpo, 'cliente')) {
-    if (corpo.cliente !== null && typeof corpo.cliente !== 'string') throw new Error('o cliente deve ser um texto ou null');
-    const cliente = texto(corpo.cliente);
-    if (cliente.length > MAX_CLIENTE) throw new Error(`o cliente passa de ${MAX_CLIENTE} caracteres`);
-    mudanca.cliente = cliente || null;
-  }
-  if (Object.hasOwn(corpo, 'escondido')) {
-    if (typeof corpo.escondido !== 'boolean') throw new Error('escondido deve ser true ou false');
-    mudanca.escondido = corpo.escondido;
-  }
-  if (!Object.keys(mudanca).length) throw new Error('nada para mudar');
-  return mudanca;
-}
-
 /**
  * O projeto cadastrado de uma sessão ou de um nome (spec do PR 6, 3.3); null se nenhum. Primeiro pela pasta (o cwd é
  * a pasta cadastrada da máquina ou fica dentro dela; vale a mais longa), depois pelo nome (o dado, ou o da pasta do
@@ -115,31 +96,19 @@ export function pedidoDeLigar(corpo, nomeDaSessao) {
   return { demandaId: corpo.demandaId };
 }
 
-/**
- * Traz do log-job o que falta: projeto novo entra com o cliente de lá; projeto que já existia ganha o cliente só se
- * está vazio e você não o escolheu. Lança o motivo do log-job (quem chama o leva ao log).
- */
-export async function sincronizarProjetos({ logJob, banco, agora = Date.now }) {
-  const lista = await logJob.projetos();
-  return lista.reduce((conta, { nome, cliente }) => {
-    if (banco.acrescentarProjeto(nome, cliente, agora())) return { ...conta, novos: conta.novos + 1 };
-    return cliente && banco.completarCliente(nome, cliente) ? { ...conta, completados: conta.completados + 1 } : conta;
-  }, { novos: 0, completados: 0 });
-}
-
 const maisNova = (...marcas) => marcas.filter((m) => typeof m === 'number').reduce((a, b) => Math.max(a, b), -Infinity);
 const ouNulo = (n) => (Number.isFinite(n) ? n : null);
 
 /**
  * GET /api/projetos → os projetos agrupados por cliente (sem cliente por último). Em cada grupo: sua vez primeiro,
  * depois a última atividade (a mais nova), depois o nome.
- * @param {object} dados projetos (banco), abertas (as demandas não concluídas), estadoDe(id), sessoes (as do
- *   snapshot, já decoradas), atividade ({ nome em minúsculas: marca }) e mostrarEscondidos
+ * @param {object} dados projetos (o cadastro), abertas (as demandas não concluídas), estadoDe(id), sessoes (as do
+ *   snapshot, já decoradas, com projetoCadastrado), atividade ({ nome em minúsculas: marca }) e mostrarEscondidos
  */
 export function listaDeProjetos({ projetos, abertas, estadoDe, sessoes, atividade, mostrarEscondidos = false }) {
   const linhas = projetos.filter((p) => mostrarEscondidos || !p.escondido).map(({ nome, cliente, escondido }) => {
     const demandas = abertas.filter((d) => doProjeto(nome)(d.projeto));
-    const dele = sessoes.filter((s) => doProjeto(nome)(s.project));
+    const dele = sessoes.filter((s) => doProjeto(nome)(s.projetoCadastrado));
     return {
       nome,
       cliente,
@@ -170,13 +139,14 @@ function sessoesDaDemanda(demanda, { sessoesDoMotor, ligacoes, sessoes }) {
 
 /**
  * GET /api/projetos/<nome> → a página: o projeto, as sessões abertas dele (do store), as demandas abertas na ordem do
- * estado (com as sessões, do motor e ligadas), as 20 concluídas mais novas e a pasta mais nova de cada máquina da escolha.
- * @param {object} dados projeto, demandas (do projeto, mais nova primeiro), estadoDe(id), sessoesDoMotor(id),
- *   ligacoes(id), entrega(id) (a mais nova), contarEntregas(id), sessoes (as do snapshot, decoradas), pastas
- *   (pasta_vista, a mais nova primeiro) e maquinas (os ids da escolha)
+ * estado (com as sessões, do motor e ligadas), as 20 concluídas mais novas e as pastas cadastradas (as da escolha
+ * primeiro, na ordem dela).
+ * @param {object} dados projeto (do cadastro), demandas (do projeto, mais nova primeiro), estadoDe(id),
+ *   sessoesDoMotor(id), ligacoes(id), entrega(id) (a mais nova), contarEntregas(id), sessoes (as do snapshot,
+ *   decoradas, com projetoCadastrado) e maquinas (os ids da escolha)
  */
 export function paginaDoProjeto(dados) {
-  const { projeto, demandas, estadoDe, entrega, contarEntregas, sessoes, pastas, maquinas } = dados;
+  const { projeto, demandas, estadoDe, entrega, contarEntregas, sessoes, maquinas } = dados;
   const abertas = demandas.filter((d) => !d.concluidaEm).map((d) => ({
     id: d.id,
     titulo: d.titulo,
@@ -188,12 +158,15 @@ export function paginaDoProjeto(dados) {
   }));
   const posicao = (d) => ORDEM_DO_ESTADO.indexOf(d.estado?.estado);
   const concluidas = demandas.filter((d) => d.concluidaEm).sort((a, b) => b.concluidaEm - a.concluidaEm);
-  const porMaquina = new Map();
-  pastas.filter((p) => doProjeto(projeto.nome)(p.nome) && maquinas.includes(p.maquina))
-    .forEach((p) => { if (!porMaquina.has(p.maquina)) porMaquina.set(p.maquina, { maquina: p.maquina, caminho: p.caminho }); });
+  const ordemDaMaquina = (m) => (maquinas.includes(m) ? maquinas.indexOf(m) : maquinas.length);
+  const pastas = Object.entries(projeto.pastas).map(([maquina, caminho]) => ({ maquina, caminho }))
+    .sort((a, b) => ordemDaMaquina(a.maquina) - ordemDaMaquina(b.maquina) || a.maquina.localeCompare(b.maquina));
   return {
-    projeto: { nome: projeto.nome, cliente: projeto.cliente, escondido: projeto.escondido },
-    sessoes: sessoes.filter((s) => s.status !== 'ended' && doProjeto(projeto.nome)(s.project)).map((s) => ({
+    // Os nomes vão junto: o formulário de Editar abre com eles.
+    projeto: {
+      nome: projeto.nome, cliente: projeto.cliente, escondido: projeto.escondido, repositorios: projeto.repositorios, apelidos: projeto.apelidos,
+    },
+    sessoes: sessoes.filter((s) => s.status !== 'ended' && doProjeto(projeto.nome)(s.projetoCadastrado)).map((s) => ({
       id: s.id,
       nome: s.name,
       status: s.status,
@@ -209,7 +182,7 @@ export function paginaDoProjeto(dados) {
       concluidas: concluidas.slice(0, MAX_CONCLUIDAS).map(({ id, titulo, concluidaEm }) => ({ id, titulo, concluidaEm })),
       totalConcluidas: concluidas.length,
     },
-    pastas: [...porMaquina.values()],
+    pastas,
   };
 }
 
diff --git a/src/server.js b/src/server.js
--- a/src/server.js
+++ b/src/server.js
@@ -11,7 +11,7 @@ import { createDiscovery, transcriptOf } from './discover.js';
 import { createPanelData } from './panel-data.js';
 import { createChat } from './chat.js';
 import { createControl } from './control.js';
-import { createActionRoutes, knownProjects, pastaVistaDe } from './actions.js';
+import { createActionRoutes, pastaVistaDe } from './actions.js';
 import { createEscolhaRoutes } from './escolha-rotas.js';
 import { createTesteDeRede } from './redes.js';
 import { maquinasDaEscolha } from './escolha-maquina.js';
@@ -40,7 +40,7 @@ import { createCoresDeProjeto, projetosAtivos } from './cores-projeto.js';
 import { ligarMotor } from './ligar-motor.js';
 import { criarEstadoDe } from './demandas.js';
 import { createLogJob } from './log-job.js';
-import { sincronizarProjetos } from './projetos.js';
+import { projetoDe, projetosDaEscolha } from './projetos.js';
 import { createProjetosRoutes } from './projetos-rotas.js';
 import { createComandos } from './comandos.js';
 import { createComandosRoutes } from './comandos-rotas.js';
@@ -134,6 +134,16 @@ const statusAtual = (id) => (permissions.forSession(id).length ? STATUS.WAITING
 let estadoDe = () => null;
 /** A demanda a que uma sessão de fora está ligada ({ id, titulo }) ou null. Ligado depois do ligarMotor. */
 let demandaLigada = () => null;
+/**
+ * Os projetos cadastrados (banco.cadastro()), lidos quando o banco liga e de novo só depois de salvar ou apagar um:
+ * o decorate roda para cada sessão a cada notificação e não lê o banco. Sem banco, fica vazio.
+ */
+let cadastroEmMemoria = [];
+/** O projeto cadastrado da sessão (src/projetos.js#projetoDe), pela pasta e pela máquina do store; a view não tem o cwd. */
+const withProjetoCadastrado = (session) => {
+  const doStore = store.get(session.id);
+  return { ...session, projetoCadastrado: projetoDe({ maquina: doStore?.machine, cwd: doStore?.cwd }, cadastroEmMemoria) };
+};
 /**
  * Sessão do motor: aceita mensagem sempre (é a entrada dela), leva `conversaSeq` (o detalhe relê a conversa quando
  * muda) e tem o título da Demanda como nome.
@@ -155,7 +165,7 @@ const withLigacao = (session) => {
   return demanda ? { ...session, demanda, estadoDemanda: estadoDe(demanda.id)?.estado ?? null } : session;
 };
 /** Sessão vigiada leva `watched: true` (só quando verdadeiro), também as de outras máquinas. */
-const decorate = (session) => withProjectColor(vigia.decorate(withLigacao(withMotor(withPanelFlags(withPermission(withParent(session)))))));
+const decorate = (session) => withProjetoCadastrado(withProjectColor(vigia.decorate(withLigacao(withMotor(withPanelFlags(withPermission(withParent(session))))))));
 /** Vigia: cada Aviso vai ao log e, por Web Push, a todos os aparelhos inscritos (sem esperar o envio). */
 const vigia = createVigia({
   file: join(DATA_DIR, 'vigia.json'),
@@ -250,13 +260,12 @@ if (banco) {
     const demanda = ligacao && banco.demanda(ligacao.demandaId);
     return demanda ? { id: demanda.id, titulo: demanda.titulo } : null;
   };
-  // Um erro do verPasta cai no try/catch do report do store, que o leva ao log.
+  cadastroEmMemoria = banco.cadastro();
+  // Um erro do verPasta cai no try/catch do report do store, que o leva ao log. A pasta vista não vira projeto: ela
+  // serve às sugestões do formulário e à gaveta "Sem projeto".
   guardarPasta = (antes, depois, quando = Date.now()) => {
     const vista = pastaVistaDe(antes, depois, quando);
-    if (!vista) return;
-    banco.verPasta(vista);
-    // A pasta vista vira projeto (sem cliente) se ainda não é um.
-    banco.acrescentarProjeto(vista.nome, null, vista.vistaEm);
+    if (vista) banco.verPasta(vista);
   };
   // A semente usa a última atividade de cada sessão: com Date.now() todas empatariam depois de reiniciar.
   try {
@@ -327,10 +336,8 @@ const maquinasEscolha = maquinasDaEscolha(carga.maquinas);
 /** Os Ajustes da escolha: a cópia em memória muda junto com o config.json (POST /api/ajustes/escolha). */
 let ajustesDaEscolha = config.escolha;
 const redes = createTesteDeRede({ maquinas: maquinasEscolha, run: cargaRun, testes: () => ajustesDaEscolha.testesDeRede, onErro: logError });
-/** Projetos escondidos (tabela projeto) saem da Nova demanda e da escolha da máquina. */
-const escondidos = () => banco?.projetos().filter((p) => p.escondido).map((p) => p.nome) ?? [];
 const escolhaRoutes = createEscolhaRoutes({
-  projetos: () => knownProjects(banco?.pastasVistas() ?? [], maquinasEscolha.map((m) => m.id), escondidos()),
+  projetos: () => projetosDaEscolha(cadastroEmMemoria, maquinasEscolha.map((m) => m.id)),
   maquinas: () => maquinasEscolha,
   sessoes: () => store.all(),
   niveis: () => Object.fromEntries(carga.view().maquinas.map(({ id, nivel, puxou }) => [id, { nivel, puxou }])),
@@ -356,9 +363,8 @@ const actions = createActionRoutes({
   discovery,
   motor,
   banco,
-  pastasVistas: () => banco?.pastasVistas() ?? [],
+  cadastro: () => cadastroEmMemoria,
   maquinas: () => maquinasEscolha.map((m) => m.id),
-  escondidos,
   features: {
     get: () => features,
     set(next) {
@@ -397,18 +403,29 @@ const comandosRoutes = createComandosRoutes({
   motor,
   store,
   maquinas: () => maquinasEscolha.map((m) => m.id),
-  pastasVistas: () => banco?.pastasVistas() ?? [],
+  // A pasta cadastrada que nenhuma sessão abriu ainda também tem a lista; a vista segue valendo para a filha.
+  pastas: () => [
+    ...cadastroEmMemoria.flatMap((p) => Object.entries(p.pastas).map(([maquina, caminho]) => ({ maquina, caminho }))),
+    ...(banco?.pastasVistas() ?? []),
+  ],
   hasToken,
   log,
 });
 
 /**
  * Log-job (src/log-job.js): LOG_JOB_URL e LOG_JOB_API_KEY vêm do plist (scripts/mac.js). Sem elas, a página de
- * projetos fica sem os registros e a sincronização não roda; o resto segue igual.
+ * projetos fica sem os registros e a gaveta "Sem projeto" só com as pastas; o resto segue igual.
  */
 const logJob = createLogJob({ url: process.env.LOG_JOB_URL, chave: process.env.LOG_JOB_API_KEY });
+/** Salvou ou apagou um projeto: relê a cópia e manda o snapshot de novo (o projetoCadastrado das sessões muda). */
+const aoMudarCadastro = () => {
+  cadastroEmMemoria = banco.cadastro();
+  store.notify();
+};
 const projetosRoutes = createProjetosRoutes({
   banco,
+  cadastro: () => cadastroEmMemoria,
+  aoMudarCadastro,
   logJob,
   store,
   motor,
@@ -419,16 +436,6 @@ const projetosRoutes = createProjetosRoutes({
   hasToken,
   log,
 });
-/** Traz do log-job os projetos que faltam (e o cliente vazio); falha vai ao log só com o motivo e tenta na próxima hora. */
-const SINCRONIZAR_MS = 60 * 60_000;
-async function sincronizarComLogJob() {
-  try {
-    const { novos, completados } = await sincronizarProjetos({ logJob, banco });
-    if (novos || completados) log(`projetos do log-job: ${novos} novos, ${completados} com o cliente completado`);
-  } catch (erro) {
-    logError('projetos do log-job', erro);
-  }
-}
 
 async function readLocalEvent(req, res) {
   if (!isHookCaller(req)) {
@@ -649,10 +656,6 @@ if (process.env.PAINEL_CARGA !== '0') {
 if (process.env.PAINEL_DESCOBRIR !== '0') discovery.start();
 // As sessões do motor abertas no banco voltam ao painel como Desligadas.
 motor.semear();
-if (banco && logJob.ligado) {
-  sincronizarComLogJob();
-  setInterval(sincronizarComLogJob, SINCRONIZAR_MS).unref();
-}
 if (!usageProbe.available) process.stderr.write('[painel] não achei o `claude`: o uso do plano vem só da status line e do app do Claude\n');
 
 const shutdown = () => {
PATCH
````

- [ ] **Step 4: A suíte inteira**

```bash
npm test
```

Esperado: PASSA (`# pass 1086`, `# fail 0`).

- [ ] **Step 5: Commit**

```bash
git add src/banco.js src/projetos.js src/demandas.js src/projetos-rotas.js src/actions.js src/comandos-rotas.js src/escolha-rotas.js src/server.js test/projetos.test.js test/projetos-rotas.test.js test/actions.test.js test/demandas.test.js test/comandos-rotas.test.js
git commit -m "feat(projetos): Nova demanda, lista, página e ligar pelo cadastro; a sincronização com o log-job sai"
```

---

### Task 6: O que o formulário pergunta às máquinas (`src/cadastro-rotas.js`)

**Files:**
- Create: `src/cadastro-rotas.js`, `test/cadastro-rotas.test.js`
- Modify: `src/server.js`

`GET /api/cadastro/maquinas`, `/pastas?maquina=&q=` e `/repositorios?maquina=&caminho=`, com o token no cabeçalho, o Ajuste Abrir sessões e uma máquina da escolha. No Mac, tudo pelo `fs` (`lerDoMac`), sem shell; na VPS, o caminho entra validado e entre aspas no script, e o `q` nunca entra num script. O `~/.claude.json` de cada máquina fica 5 minutos guardado; a VPS fora vira `{ erro }` e o motivo vai ao log.

- [ ] **Step 1: Os testes**

````bash
git apply <<'PATCH'
diff --git a/test/cadastro-rotas.test.js b/test/cadastro-rotas.test.js
new file mode 100644
--- /dev/null
+++ b/test/cadastro-rotas.test.js
@@ -0,0 +1,148 @@
+// test/cadastro-rotas.test.js
+import { test } from 'node:test';
+import assert from 'node:assert/strict';
+import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
+import { createServer } from 'node:http';
+import { tmpdir } from 'node:os';
+import { join } from 'node:path';
+import { createBanco } from '../src/banco.js';
+import { createCadastroRoutes, lerDoMac } from '../src/cadastro-rotas.js';
+import { sendJson } from '../src/http.js';
+
+const TOKEN = 'token-de-teste';
+const MAQUINAS = [{ id: 'mac', nome: 'Mac', tipo: 'mac' }, { id: 'vps-dev', nome: 'vps-dev', tipo: 'linux', ssh: 'dev' }];
+const CLAUDE_JSON_DA_VPS = JSON.stringify({ projects: { '/home/dev/projects/jaguar-beta': {}, '/home/dev/projects/loja': {}, '/tmp/x': {} } });
+
+/** Servidor de verdade com as rotas, banco em memória, runner e leitura do Mac falsos. */
+async function montar({ launch = true, run: runFalso, lerLocal } = {}) {
+  const banco = createBanco({ arquivo: ':memory:' });
+  banco.salvarProjeto(null, { nome: 'loja', cliente: null, pastas: { 'vps-dev': '/home/dev/projects/loja' }, repositorios: [], apelidos: [] }, 1);
+  banco.verPasta({ maquina: 'vps-dev', caminho: '/home/dev/projects/site/.claude/worktrees/a', nome: 'site', vistaEm: 5 });
+  banco.verPasta({ maquina: 'mac', caminho: '/u/dev/mac-so', nome: 'mac-so', vistaEm: 5 });
+  const scripts = [];
+  let relogio = 0;
+  const run = runFalso ?? (async (maquina, script, opcoes) => {
+    scripts.push([maquina.id, script, opcoes.timeout]);
+    if (script.startsWith('head -c')) return CLAUDE_JSON_DA_VPS;
+    return 'sim\npasta\nintranet-backend\nintranet-frontend\n';
+  });
+  const linhas = [];
+  const routes = createCadastroRoutes({
+    banco,
+    cadastro: () => banco.cadastro(),
+    run,
+    maquinas: () => MAQUINAS,
+    lerLocal: lerLocal ?? { claudeJson: async () => '{}', pasta: async () => ({ existe: false, repositorio: false, repositorios: [] }) },
+    isOn: (chave) => chave === 'launch' && launch,
+    hasToken: (req) => req.headers.authorization === `Bearer ${TOKEN}`,
+    log: (linha) => linhas.push(linha),
+    agora: () => relogio,
+  });
+  const server = createServer((req, res) => {
+    routes.handle(req, res, new URL(req.url, 'http://x')).then((tratou) => { if (!tratou) sendJson(res, 404, { success: false, error: 'rota não existe' }); });
+  });
+  await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve); });
+  const base = `http://127.0.0.1:${server.address().port}`;
+  const pedir = async (caminho, { token = TOKEN } = {}) => {
+    const resposta = await fetch(base + caminho, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
+    return { status: resposta.status, body: await resposta.json() };
+  };
+  const close = () => new Promise((resolve) => { server.closeAllConnections(); server.close(resolve); });
+  return { pedir, close, scripts, linhas, avancar: (ms) => { relogio += ms; } };
+}
+
+test('as rotas do cadastro: token, Ajuste Abrir sessões e máquina da lista', async () => {
+  const desligado = await montar({ launch: false });
+  try {
+    assert.equal((await desligado.pedir('/api/cadastro/pastas?maquina=mac', { token: null })).status, 401);
+    assert.equal((await desligado.pedir('/api/cadastro/pastas?maquina=mac')).status, 403);
+  } finally {
+    await desligado.close();
+  }
+  const app = await montar();
+  try {
+    assert.deepEqual((await app.pedir('/api/cadastro/maquinas')).body.data.maquinas, [{ id: 'mac', nome: 'Mac' }, { id: 'vps-dev', nome: 'vps-dev' }]);
+    assert.deepEqual((await app.pedir('/api/cadastro/repositorios?maquina=vps-qa&caminho=/x')).body.error, 'escolha uma máquina da lista');
+  } finally {
+    await app.close();
+  }
+});
+
+test('pastas na VPS: pasta vista e ~/.claude.json, úteis, filtradas pelo texto no Node, com o dono; o ssh fica 5 minutos guardado', async () => {
+  const app = await montar();
+  try {
+    const { body } = await app.pedir('/api/cadastro/pastas?maquina=vps-dev&q=');
+    assert.deepEqual(body.data.sugestoes, [
+      { caminho: '/home/dev/projects/site', projeto: null },
+      { caminho: '/home/dev/projects/jaguar-beta', projeto: null },
+      { caminho: '/home/dev/projects/loja', projeto: 'loja' },
+    ]);
+    const filtrada = await app.pedir(`/api/cadastro/pastas?maquina=vps-dev&q=${encodeURIComponent("JAGUAR'; rm -rf ~")}`);
+    assert.deepEqual(filtrada.body.data.sugestoes, []);
+    assert.deepEqual((await app.pedir('/api/cadastro/pastas?maquina=vps-dev&q=jaguar')).body.data.sugestoes.map((s) => s.caminho), ['/home/dev/projects/jaguar-beta']);
+    assert.deepEqual(app.scripts, [['vps-dev', 'head -c 2000000 ~/.claude.json', 8000]], 'o q nunca entra no script; um ssh só');
+    app.avancar(5 * 60_000);
+    await app.pedir('/api/cadastro/pastas?maquina=vps-dev');
+    assert.equal(app.scripts.length, 2);
+  } finally {
+    await app.close();
+  }
+});
+
+test('pastas com a VPS fora: só a pasta vista, e o motivo vai ao log', async () => {
+  const app = await montar({ run: async () => { throw new Error('demorou demais para responder'); } });
+  try {
+    const { body } = await app.pedir('/api/cadastro/pastas?maquina=vps-dev');
+    assert.deepEqual(body.data.sugestoes, [{ caminho: '/home/dev/projects/site', projeto: null }]);
+    assert.deepEqual(app.linhas, ['pastas do ~/.claude.json da vps-dev não lidas: demorou demais para responder']);
+  } finally {
+    await app.close();
+  }
+});
+
+test('repositorios na VPS: o caminho validado entre aspas no script; caminho ruim dá 400; VPS fora dá { erro }', async () => {
+  const app = await montar();
+  try {
+    const { body } = await app.pedir(`/api/cadastro/repositorios?maquina=vps-dev&caminho=${encodeURIComponent('/home/dev/oabrj intranet/')}`);
+    assert.deepEqual(body.data, { existe: true, repositorio: false, repositorios: ['intranet-backend', 'intranet-frontend'] });
+    assert.match(app.scripts[0][1], /^p='\/home\/dev\/oabrj intranet'\n/);
+    for (const ruim of ["/home/dev/x'; id; '", '/home/dev/$(id)', '../etc', '/home/dev/../../etc']) {
+      const recusa = await app.pedir(`/api/cadastro/repositorios?maquina=vps-dev&caminho=${encodeURIComponent(ruim)}`);
+      assert.equal(recusa.status, 400, ruim);
+    }
+    assert.equal(app.scripts.length, 1, 'caminho recusado não chega ao ssh');
+  } finally {
+    await app.close();
+  }
+  const fora = await montar({ run: async () => { throw new Error('Connection timed out'); } });
+  try {
+    const { body } = await fora.pedir('/api/cadastro/repositorios?maquina=vps-dev&caminho=/home/dev/x');
+    assert.deepEqual(body.data, { erro: 'não consegui falar com a vps-dev agora' });
+  } finally {
+    await fora.close();
+  }
+});
+
+test('no Mac, sem shell: lerDoMac acha a pasta-mãe, o repositório e o worktree (arquivo .git)', async () => {
+  const dir = mkdtempSync(join(tmpdir(), 'painel-cadastro-mac-'));
+  try {
+    mkdirSync(join(dir, 'intranet-backend', '.git'), { recursive: true });
+    mkdirSync(join(dir, 'wellhub-key'));
+    writeFileSync(join(dir, 'wellhub-key', '.git'), 'gitdir: ../intranet-backend/.git/worktrees/w\n');
+    mkdirSync(join(dir, '.escondida', '.git'), { recursive: true });
+    mkdirSync(join(dir, 'docs'));
+    assert.deepEqual(await lerDoMac.pasta(dir), { existe: true, repositorio: false, repositorios: ['intranet-backend', 'wellhub-key'] });
+    assert.deepEqual(await lerDoMac.pasta(join(dir, 'wellhub-key')), { existe: true, repositorio: true, repositorios: [] });
+    assert.deepEqual(await lerDoMac.pasta(join(dir, 'nao-existe')), { existe: false, repositorio: false, repositorios: [] });
+    const app = await montar({ lerLocal: { claudeJson: async () => JSON.stringify({ projects: { '/u/dev/oabrj/intranet': {} } }), pasta: lerDoMac.pasta } });
+    try {
+      assert.deepEqual((await app.pedir('/api/cadastro/pastas?maquina=mac')).body.data.sugestoes.map((s) => s.caminho), ['/u/dev/mac-so', '/u/dev/oabrj/intranet']);
+      assert.equal((await app.pedir(`/api/cadastro/repositorios?maquina=mac&caminho=${encodeURIComponent(dir)}`)).body.data.repositorios.length, 2);
+      assert.deepEqual(app.scripts, [], 'o Mac não usa o runner');
+    } finally {
+      await app.close();
+    }
+  } finally {
+    rmSync(dir, { recursive: true, force: true });
+  }
+});
PATCH
````

- [ ] **Step 2: Rodar e ver falhar**

```bash
node --test test/cadastro-rotas.test.js
```

Esperado: FALHA (`# fail 1`), com `Cannot find module '…/src/cadastro-rotas.js' imported from …/test/cadastro-rotas.test.js`.

- [ ] **Step 3: As rotas e o servidor**

````bash
git apply <<'PATCH'
diff --git a/src/cadastro-rotas.js b/src/cadastro-rotas.js
new file mode 100644
--- /dev/null
+++ b/src/cadastro-rotas.js
@@ -0,0 +1,111 @@
+// src/cadastro-rotas.js
+// O que o formulário de projeto pergunta às máquinas (spec do PR 6, 3.4):
+//   GET /api/cadastro/maquinas                                     as máquinas da escolha: [{ id, nome }]
+//   GET /api/cadastro/pastas?maquina=<id>&q=<texto>               até 20 sugestões de pasta, com o projeto dono
+//   GET /api/cadastro/repositorios?maquina=<id>&caminho=<caminho>  { existe, repositorio, repositorios } ou { erro }
+// Pedem o token no cabeçalho e o Ajuste Abrir sessões: devolvem caminhos das máquinas. O `q` nunca entra num script;
+// o caminho só entra validado (caminhoValido) e entre aspas. No Mac, tudo pelo fs, sem shell.
+import { existsSync } from 'node:fs';
+import { readdir, readFile, stat } from 'node:fs/promises';
+import { homedir } from 'node:os';
+import { join } from 'node:path';
+import {
+  SCRIPT_DO_CLAUDE_JSON, caminhoValido, normalizar, pastaDaSaida, pastaUtil, pastasDoClaudeJson, scriptDaPasta,
+} from './cadastro.js';
+import { sendJson } from './http.js';
+import { aspas } from './remoto.js';
+
+export const MAX_SUGESTOES = 20;
+export const TEMPO_LIMITE_MS = 8000;
+/** As chaves do ~/.claude.json de cada máquina: a rota não roda um ssh a cada tecla. */
+export const CACHE_DO_CLAUDE_JSON_MS = 5 * 60_000;
+const OFF = 'desligado nos Ajustes';
+const SEM_PASTA = Object.freeze({ existe: false, repositorio: false, repositorios: [] });
+
+/** As leituras do Mac, pelo fs. As subpastas escondidas ficam de fora, como no glob do script das VPS. */
+export const lerDoMac = Object.freeze({
+  claudeJson: () => readFile(join(homedir(), '.claude.json'), 'utf8'),
+  async pasta(caminho) {
+    const info = await stat(caminho).catch(() => null);
+    if (!info?.isDirectory()) return SEM_PASTA;
+    const filhas = await readdir(caminho, { withFileTypes: true });
+    return {
+      existe: true,
+      repositorio: existsSync(join(caminho, '.git')),
+      repositorios: filhas.filter((d) => d.isDirectory() && !d.name.startsWith('.') && existsSync(join(caminho, d.name, '.git')))
+        .map((d) => d.name).sort((a, b) => a.localeCompare(b)),
+    };
+  },
+});
+
+/**
+ * @param {object} deps banco (src/banco.js, ou null), cadastro() (a cópia em memória), run (o runner da Carga),
+ *   maquinas() (as da escolha, com o Mac: { id, nome, tipo, ssh? }), lerLocal (lerDoMac; trocado nos testes), isOn(chave),
+ *   hasToken(req, url), log(linha) e agora()
+ */
+export function createCadastroRoutes({ banco, cadastro, run, maquinas, lerLocal = lerDoMac, isOn, hasToken, log = () => {}, agora = Date.now }) {
+  const erro = (res, status, texto) => sendJson(res, status, { success: false, error: texto });
+  /** id da máquina → { em, pastas } */
+  const doClaudeJson = new Map();
+
+  /** As pastas do ~/.claude.json da máquina; falha (ssh, leitura ou parse) dá [] e vai ao log só com o motivo. */
+  async function pastasDoClaude(maquina) {
+    const guardado = doClaudeJson.get(maquina.id);
+    if (guardado && agora() - guardado.em < CACHE_DO_CLAUDE_JSON_MS) return guardado.pastas;
+    let pastas = [];
+    try {
+      const conteudo = maquina.tipo === 'mac'
+        ? await lerLocal.claudeJson()
+        : await run(maquina, SCRIPT_DO_CLAUDE_JSON, { timeout: TEMPO_LIMITE_MS });
+      pastas = pastasDoClaudeJson(conteudo);
+    } catch (error) {
+      log(`pastas do ~/.claude.json da ${maquina.id} não lidas: ${error.message}`);
+    }
+    doClaudeJson.set(maquina.id, { em: agora(), pastas });
+    return pastas;
+  }
+
+  async function sugestoes(res, maquina, url) {
+    const q = (url.searchParams.get('q') ?? '').trim().normalize('NFC').toLowerCase();
+    const vistas = (banco?.pastasVistas() ?? []).filter((p) => p.maquina === maquina.id).map((p) => pastaUtil(p.caminho));
+    const todas = [...new Set([...vistas, ...(await pastasDoClaude(maquina))])].filter((c) => c && c.toLowerCase().includes(q));
+    const dono = (caminho) => cadastro().find((p) => p.pastas[maquina.id] === caminho)?.nome ?? null;
+    return sendJson(res, 200, {
+      success: true,
+      data: { sugestoes: todas.slice(0, MAX_SUGESTOES).map((caminho) => ({ caminho, projeto: dono(caminho) })) },
+    });
+  }
+
+  async function repositorios(res, maquina, url) {
+    const bruto = url.searchParams.get('caminho') ?? '';
+    if (!caminhoValido(bruto)) return erro(res, 400, 'caminho inválido (absoluto, sem .. e sem caracteres especiais)');
+    const caminho = normalizar(bruto);
+    try {
+      const data = maquina.tipo === 'mac'
+        ? await lerLocal.pasta(caminho)
+        : pastaDaSaida(await run(maquina, scriptDaPasta(caminho, aspas), { timeout: TEMPO_LIMITE_MS }));
+      return sendJson(res, 200, { success: true, data });
+    } catch (error) {
+      log(`pasta não lida na ${maquina.id}: ${error.message}`);
+      return sendJson(res, 200, { success: true, data: { erro: `não consegui falar com a ${maquina.id} agora` } });
+    }
+  }
+
+  const lista = (res) => sendJson(res, 200, { success: true, data: { maquinas: maquinas().map(({ id, nome }) => ({ id, nome })) } });
+
+  return {
+    /** Devolve false quando o caminho não é destas rotas. */
+    async handle(req, res, url) {
+      const rota = { '/api/cadastro/pastas': sugestoes, '/api/cadastro/repositorios': repositorios }[url.pathname];
+      const daLista = url.pathname === '/api/cadastro/maquinas';
+      if ((!rota && !daLista) || req.method !== 'GET') return false;
+      const maquina = maquinas().find((m) => m.id === url.searchParams.get('maquina'));
+      if (!hasToken(req, url)) erro(res, 401, 'token inválido');
+      else if (!isOn('launch')) erro(res, 403, OFF);
+      else if (daLista) lista(res);
+      else if (!maquina) erro(res, 400, 'escolha uma máquina da lista');
+      else await rota(res, maquina, url);
+      return true;
+    },
+  };
+}
diff --git a/src/server.js b/src/server.js
--- a/src/server.js
+++ b/src/server.js
@@ -12,6 +12,7 @@ import { createPanelData } from './panel-data.js';
 import { createChat } from './chat.js';
 import { createControl } from './control.js';
 import { createActionRoutes, pastaVistaDe } from './actions.js';
+import { createCadastroRoutes } from './cadastro-rotas.js';
 import { createEscolhaRoutes } from './escolha-rotas.js';
 import { createTesteDeRede } from './redes.js';
 import { maquinasDaEscolha } from './escolha-maquina.js';
@@ -436,6 +437,16 @@ const projetosRoutes = createProjetosRoutes({
   hasToken,
   log,
 });
+/** O formulário de projeto pergunta às máquinas da escolha (com o Mac) pelas pastas e pelos repositórios. */
+const cadastroRoutes = createCadastroRoutes({
+  banco,
+  cadastro: () => cadastroEmMemoria,
+  run: cargaRun,
+  maquinas: () => maquinasEscolha,
+  isOn: (chave) => features[chave] === true,
+  hasToken,
+  log,
+});
 
 async function readLocalEvent(req, res) {
   if (!isHookCaller(req)) {
@@ -610,6 +621,7 @@ async function route(req, res) {
   if (await escolhaRoutes.handle(req, res, url)) return undefined;
   if (await actions.handle(req, res, url)) return undefined;
   if (await projetosRoutes.handle(req, res, url)) return undefined;
+  if (await cadastroRoutes.handle(req, res, url)) return undefined;
   if (await comandosRoutes.handle(req, res, url)) return undefined;
   if (await cargaRoutes.handle(req, res, url)) return undefined;
   const decisionRoute = pathname.match(/^\/api\/permissions\/([\w-]{1,80})$/);
PATCH
````

- [ ] **Step 4: A suíte inteira**

```bash
npm test
```

Esperado: PASSA (`# pass 1091`, `# fail 0`).

- [ ] **Step 5: Fumaça no servidor**

Painel de teste na 7790 com dados temporários, o log-job desligado e o Ajuste Abrir sessões ligado (o primeiro arranque cria o `config.json`; o segundo lê o Ajuste):

```bash
export D="$(mktemp -d)"
PAINEL_DIR="$D" PAINEL_PORT=7790 PAINEL_CARGA=0 PAINEL_DESCOBRIR=0 LOG_JOB_URL= node src/server.js & sleep 2; kill $!
node -e "const f=process.env.D+'/config.json',c=JSON.parse(require('fs').readFileSync(f));c.features={...c.features,launch:true};require('fs').writeFileSync(f,JSON.stringify(c))"
PAINEL_DIR="$D" PAINEL_PORT=7790 PAINEL_CARGA=0 PAINEL_DESCOBRIR=0 LOG_JOB_URL= node src/server.js > "$D/log" 2>&1 &
sleep 2; T=$(node -p "require(process.env.D+'/config.json').token"); H="Authorization: Bearer $T"; U=http://127.0.0.1:7790
curl -s -H "$H" $U/api/projects; echo
curl -s -H "$H" -H 'Content-Type: application/json' -d "{\"nome\":\"painel\",\"cliente\":\"gflex\",\"pastas\":{\"mac\":\"$PWD\"}}" $U/api/projetos | cut -c1-120; echo
curl -s -H "$H" $U/api/projects; echo
curl -s -H "$H" -H 'Content-Type: application/json' -d '{"nome":"sem-projeto","pastas":{"mac":"/u/x"}}' $U/api/projetos; echo
curl -s -H "$H" "$U/api/cadastro/repositorios?maquina=mac&caminho=$PWD"; echo
curl -s -o /dev/null -w "%{http_code} " -H "$H" "$U/api/cadastro/repositorios?maquina=mac&caminho=%2Fu%2F%24(id)"
curl -s -o /dev/null -w "%{http_code} " "$U/api/cadastro/maquinas?t=$T"
curl -s -o /dev/null -w "%{http_code}\n" -H "$H" "$U/api/cadastro/repositorios?maquina=vps-x&caminho=/u"
curl -s -H "$H" "$U/api/projetos/sem-projeto"; echo
grep "projeto criado" "$D/log"
```

Esperado, na ordem: `{"success":true,"data":{"projects":[],"canLaunch":true}}`; `{"success":true,"data":{"projeto":{"nome":"painel","cliente":"gflex",…`; `projects` com `{"nome":"painel","pastas":{"mac":"<a worktree>"}}`; `{"success":false,"error":"\"sem-projeto\" é reservado; escolha outro nome"}`; `{"success":true,"data":{"existe":true,"repositorio":true,"repositorios":[]}}`; `400 401 400`; `{"success":true,"data":{"linhas":[],"total":0,"aviso":"desligado"}}`; e no log `projeto criado pelo painel: painel`. Pare o painel (`kill %1` ou pelo pid) e apague `$D`.

- [ ] **Step 6: Commit**

```bash
git add src/cadastro-rotas.js src/server.js test/cadastro-rotas.test.js
git commit -m "feat(projetos): rotas do formulário: máquinas, sugestões de pasta e repositórios de uma pasta"
```

---

### Task 7: As Telas, parte pura (`public/projetos.js`)

**Files:**
- Modify: `public/projetos.js`, `test/projetos-tela.test.js`

Os textos do formulário e da gaveta: o estado do cartão de cada máquina (vazia, conferindo, caminho inválido, sem resposta, não encontrada, encontrada com N repositórios), os clientes conhecidos e os apelidos sem repetir, o resumo e o aviso da gaveta, a linha do cliente e o aviso de projeto sem pasta.

- [ ] **Step 1: Os testes**

````bash
git apply <<'PATCH'
diff --git a/test/projetos-tela.test.js b/test/projetos-tela.test.js
--- a/test/projetos-tela.test.js
+++ b/test/projetos-tela.test.js
@@ -2,9 +2,9 @@
 import { test } from 'node:test';
 import assert from 'node:assert/strict';
 import {
-  avisoDosRegistros, cabecaDeLigar, chipDoEstado, chipsDaSessao, contaDoProjeto, linhaCurtaDoProjeto, metaDaDemanda,
-  metaDaSessao, nomeDoGrupo, projetoDoEndereco, projetoDePartida, quandoFoi, resumoDaLista, resumoDasSessoes, rotaDoProjeto,
-  subtituloDoGrupo,
+  avisoDaGaveta, avisoDosRegistros, avisoSemPasta, cabecaDeLigar, chipDoEstado, chipsDaSessao, clienteDaGaveta, clientesConhecidos,
+  comApelido, contaDoProjeto, estadoDaPasta, linhaCurtaDoProjeto, metaDaDemanda, metaDaSessao, nomeDoGrupo, projetoDaGaveta,
+  projetoDoEndereco, projetoDePartida, quandoFoi, resumoDaGaveta, resumoDaLista, resumoDasSessoes, rotaDoProjeto, subtituloDoGrupo,
 } from '../public/projetos.js';
 
 const MIN = 60_000;
@@ -105,3 +105,40 @@ test('Nova demanda pela página: o projeto pedido, sem diferença de maiúsculas
   assert.equal(projetoDePartida(projetos, 'nao-existe', 'site'), null);
   assert.equal(projetoDePartida(projetos, null, 'sumiu'), null);
 });
+
+test('estadoDaPasta: vazia, lendo, inválida, sem resposta, não encontrada e encontrada com os repositórios', () => {
+  assert.deepEqual(estadoDaPasta(null), { estado: 'vazia', texto: 'sem pasta' });
+  assert.equal(estadoDaPasta({ lendo: true }).texto, 'conferindo a pasta…');
+  assert.deepEqual(estadoDaPasta({ invalido: 'caminho inválido (absoluto, sem .. e sem caracteres especiais)' }), {
+    estado: 'erro', texto: 'caminho inválido', ajuda: 'Caminho inválido (absoluto, sem .. e sem caracteres especiais).',
+  });
+  assert.deepEqual(estadoDaPasta({ erro: 'não consegui falar com a vps-qa agora' }), {
+    estado: 'erro', texto: 'sem resposta', ajuda: 'Não consegui falar com a vps-qa agora. Dá para salvar mesmo assim.', tentar: true,
+  });
+  assert.equal(estadoDaPasta({ existe: false, repositorio: false, repositorios: [] }).estado, 'falta');
+  assert.deepEqual(estadoDaPasta({ existe: true, repositorio: true, repositorios: [] }), { estado: 'achou', texto: 'pasta encontrada', proprio: true });
+  assert.equal(estadoDaPasta({ existe: true, repositorio: false, repositorios: ['a', 'b', 'c'] }).texto, 'pasta encontrada · 3 repositórios');
+  assert.equal(estadoDaPasta({ existe: true, repositorio: false, repositorios: ['a'] }).texto, 'pasta encontrada · 1 repositório');
+});
+
+test('clientesConhecidos e comApelido: sem repetir, sem diferença de maiúsculas', () => {
+  assert.deepEqual(clientesConhecidos([{ cliente: 'OAB-RJ' }, { cliente: null }], [{ cliente: 'oab-rj' }, { cliente: 'Hering' }, { cliente: null }]), ['OAB-RJ', 'Hering']);
+  assert.deepEqual(comApelido(['loja-hml'], ' loja-velha, '), ['loja-hml', 'loja-velha']);
+  assert.deepEqual(comApelido(['loja-hml'], 'LOJA-HML'), ['loja-hml']);
+  assert.deepEqual(comApelido(['loja-hml'], ' , '), ['loja-hml']);
+});
+
+test('gaveta: o resumo, o aviso do log-job e a linha do cliente', () => {
+  assert.equal(resumoDaGaveta({ linhas: [{}, {}, {}, {}], aviso: null }), '4 nomes com atividade nos últimos 90 dias');
+  assert.equal(resumoDaGaveta({ linhas: [{}], aviso: 'fora do ar' }), '1 pasta com atividade nos últimos 90 dias');
+  assert.equal(resumoDaGaveta({ linhas: [], aviso: null }), 'nada com atividade nos últimos 90 dias');
+  assert.equal(avisoDaGaveta('fora do ar'), 'Só as pastas: o log-job não respondeu (fora do ar). Os nomes dele voltam quando ele responder.');
+  assert.equal(avisoDaGaveta('desligado'), 'Só as pastas: o log-job não está ligado neste painel.');
+  assert.deepEqual(clienteDaGaveta({ cliente: 'Onebeat' }, null), [{ texto: 'log-job: ' }, { texto: 'Onebeat', forte: true }]);
+  assert.deepEqual(clienteDaGaveta({ cliente: null }, null), [{ texto: 'sem cliente no log-job' }]);
+  assert.deepEqual(clienteDaGaveta({ cliente: 'Onebeat' }, 'fora do ar'), [{ texto: 'cliente do log-job indisponível' }]);
+  assert.deepEqual(projetoDaGaveta({ nome: 'jaguar-beta', cliente: 'Hering', pastas: [{ maquina: 'mac', caminho: '/u/dev/jaguar-beta' }] }), {
+    nome: 'jaguar-beta', cliente: 'Hering', pastas: { mac: '/u/dev/jaguar-beta' }, repositorios: [], apelidos: [],
+  });
+  assert.equal(avisoSemPasta('jaguar-beta'), 'O projeto "jaguar-beta" ainda não tem pasta em nenhuma máquina.');
+});
PATCH
````

- [ ] **Step 2: Rodar e ver falhar**

```bash
node --test test/projetos-tela.test.js
```

Esperado: FALHA (`# fail 1`), com `The requested module '../public/projetos.js' does not provide an export named 'avisoDaGaveta'`.

- [ ] **Step 3: As funções**

````bash
git apply <<'PATCH'
diff --git a/public/projetos.js b/public/projetos.js
--- a/public/projetos.js
+++ b/public/projetos.js
@@ -151,3 +151,62 @@ export function projetoDePartida(projetos, pedido, antes) {
   if (pedido) return achar(pedido) ?? null;
   return achar(antes) ?? null;
 }
+
+// ---------- cadastro (PR 6) ----------
+
+const maiuscula = (texto) => texto.charAt(0).toUpperCase() + texto.slice(1);
+
+/**
+ * O estado do cartão de uma máquina no formulário de projeto, a partir da leitura da pasta (GET
+ * /api/cadastro/repositorios): { estado, texto, ajuda?, proprio?, tentar? }. `leitura` null = campo vazio; { lendo }
+ * = esperando; { invalido: motivo } = o 400 da rota.
+ */
+export function estadoDaPasta(leitura) {
+  if (!leitura) return { estado: 'vazia', texto: 'sem pasta' };
+  if (leitura.lendo) return { estado: 'lendo', texto: 'conferindo a pasta…' };
+  if (leitura.invalido) return { estado: 'erro', texto: 'caminho inválido', ajuda: `${maiuscula(leitura.invalido)}.` };
+  if (leitura.erro) return { estado: 'erro', texto: 'sem resposta', ajuda: `${maiuscula(leitura.erro)}. Dá para salvar mesmo assim.`, tentar: true };
+  if (!leitura.existe) {
+    return { estado: 'falta', texto: 'pasta não encontrada', ajuda: 'Dá para salvar assim e clonar depois. A Nova demanda só abre nela quando a pasta existir.' };
+  }
+  const n = leitura.repositorios.length;
+  return { estado: 'achou', texto: n ? `pasta encontrada · ${contar(n, 'repositório', 'repositórios')}` : 'pasta encontrada', proprio: leitura.repositorio };
+}
+
+/** Os clientes para os chips do Novo projeto: os da lista e os do log-job na gaveta, sem repetir (a grafia que veio primeiro). */
+export function clientesConhecidos(grupos, linhasDaGaveta) {
+  const todos = [...grupos.map((g) => g.cliente), ...linhasDaGaveta.map((l) => l.cliente)].filter(Boolean);
+  return todos.filter((c, i) => todos.findIndex((d) => d.toLowerCase() === c.toLowerCase()) === i);
+}
+
+/** Um apelido a mais: o texto limpo (sem a vírgula de quem digitou), sem repetir sem diferença de maiúsculas. */
+export function comApelido(apelidos, texto) {
+  const novo = String(texto).trim().replace(/,+$/, '').trim();
+  if (!novo || apelidos.some((a) => a.toLowerCase() === novo.toLowerCase())) return apelidos;
+  return [...apelidos, novo];
+}
+
+/** O resumo da gaveta "Sem projeto": nomes, ou só pastas quando o log-job não respondeu. */
+export function resumoDaGaveta({ linhas, aviso }) {
+  if (!linhas.length) return 'nada com atividade nos últimos 90 dias';
+  return `${contar(linhas.length, aviso ? 'pasta' : 'nome', aviso ? 'pastas' : 'nomes')} com atividade nos últimos 90 dias`;
+}
+
+/** O aviso da gaveta com o log-job fora ou desligado. */
+export const avisoDaGaveta = (aviso) => (aviso === 'desligado'
+  ? 'Só as pastas: o log-job não está ligado neste painel.'
+  : `Só as pastas: o log-job não respondeu (${aviso}). Os nomes dele voltam quando ele responder.`);
+
+/** A linha de baixo do nome na gaveta, em partes ({ texto, forte? }). */
+export function clienteDaGaveta(linha, aviso) {
+  if (aviso) return [{ texto: 'cliente do log-job indisponível' }];
+  return linha.cliente ? [{ texto: 'log-job: ' }, { texto: linha.cliente, forte: true }] : [{ texto: 'sem cliente no log-job' }];
+}
+
+/** O Novo projeto que "Criar projeto" abre, a partir de uma linha da gaveta. */
+export const projetoDaGaveta = (linha) => ({
+  nome: linha.nome, cliente: linha.cliente, pastas: Object.fromEntries(linha.pastas.map((p) => [p.maquina, p.caminho])), repositorios: [], apelidos: [],
+});
+
+/** O aviso da Nova demanda para o projeto pedido que não tem pasta em nenhuma máquina da escolha. */
+export const avisoSemPasta = (nome) => `O projeto "${nome}" ainda não tem pasta em nenhuma máquina.`;
PATCH
````

- [ ] **Step 4: Rodar e ver passar**

```bash
node --test test/projetos-tela.test.js
```

Esperado: PASSA (`# pass 12`, `# fail 0`).

- [ ] **Step 5: Commit**

```bash
git add public/projetos.js test/projetos-tela.test.js
git commit -m "feat(telas): textos do formulário de projeto e da gaveta Sem projeto"
```

---

### Task 8: O formulário de projeto (`public/projeto-form.js`)

**Files:**
- Create: `public/projeto-form.js`
- Modify: `public/index.html`, `public/app.js`, `public/ajustes.css`, `public/projetos.css`

A janela `#projeto-janela` usa a moldura, os campos e os botões da Nova demanda (`ajustes.css` passa a valer para ela também) e fica com 560 px. Cada máquina da escolha tem um cartão com o campo da pasta (combobox com a lista de sugestões; as que já são de outro projeto vêm travadas, "já é de X"), o estado lido e os repositórios de dentro para marcar (no Novo, os achados vêm marcados). A pasta gravada de uma máquina que saiu dos Ajustes aparece só para ler. Os apelidos são etiquetas (Enter ou vírgula). O Apagar pede confirmação em `#projeto-confirm`. "Ligar a um projeto" (da gaveta) lê o projeto escolhido e grava o nome como apelido. Quem valida é o servidor: a recusa aparece no alerta da janela. Nesta task o formulário só nasce no `app.js`; quem o abre vem nas Tasks 9 e 10.

- [ ] **Step 1: O formulário, as janelas e o visual**

````bash
git apply <<'PATCH'
diff --git a/public/ajustes.css b/public/ajustes.css
--- a/public/ajustes.css
+++ b/public/ajustes.css
@@ -1,10 +1,11 @@
 /*
  * Nova demanda, Ajustes e Este aparelho (#53, quadro "Web · Comando"): cartões de vidro de 420 sobre o céu, chaves
- * de 46×28, linhas em vidro fosco. Só tokens de tokens.css. Vale só para #launch e #settings; a janela de
- * Arquivadas segue com a moldura de panel.css até o ticket dela.
+ * de 46×28, linhas em vidro fosco. Só tokens de tokens.css. Vale para #launch, #settings e a janela de projeto do
+ * PR 6 (#projeto-janela, que usa os campos e os botões da Nova demanda); a de Arquivadas segue com a moldura de
+ * panel.css até o ticket dela.
  */
 
-:is(#launch, #settings).picker {
+:is(#launch, #settings, #projeto-janela).picker {
   width: min(420px, calc(100vw - 32px));
   max-height: calc(100dvh - 48px);
   border: var(--cb-vidro-borda);
@@ -17,28 +18,28 @@
   scrollbar-width: thin;
   scrollbar-color: var(--cb-linha-forte) transparent;
 }
-:is(#launch, #settings).picker::backdrop {
+:is(#launch, #settings, #projeto-janela).picker::backdrop {
   background: color-mix(in srgb, var(--cb-ceu-fundo) 70%, transparent);
   backdrop-filter: blur(6px);
   -webkit-backdrop-filter: blur(6px);
 }
-:is(#launch, #settings) .picker-card { padding: 26px; }
+:is(#launch, #settings, #projeto-janela) .picker-card { padding: 26px; }
 /* O quadro empilha tudo com um passo só: 18 na Nova demanda, 14 nos Ajustes (título, subtítulo e cada linha). */
-#launch { --passo: 18px; }
+:is(#launch, #projeto-janela) { --passo: 18px; }
 #settings { --passo: 14px; }
-:is(#launch, #settings) .picker-head { margin-bottom: var(--passo); }
-:is(#launch, #settings) .picker-head h2 {
+:is(#launch, #settings, #projeto-janela) .picker-head { margin-bottom: var(--passo); }
+:is(#launch, #settings, #projeto-janela) .picker-head h2 {
   font: 500 var(--cb-letra-titulo) / 1.2 var(--cb-fonte-titulo);
   color: var(--cb-tinta-forte);
 }
-:is(#launch, #settings) .picker-sub { margin-top: var(--passo); font-size: var(--cb-letra-m); line-height: 1.45; color: var(--cb-tinta-dim); }
+:is(#launch, #settings, #projeto-janela) .picker-sub { margin-top: var(--passo); font-size: var(--cb-letra-m); line-height: 1.45; color: var(--cb-tinta-dim); }
 /* O quadro não tem ✕: aqui ele fica (no toque é o jeito de fechar), pequeno ao lado do título, e o subtítulo
    corre a largura toda embaixo dos dois. */
 #settings .picker-head { display: grid; grid-template-columns: 1fr auto; align-items: center; gap: 0 var(--cb-esp-3); }
 #settings .picker-head > div { display: contents; }
 #settings .picker-head .picker-sub { grid-column: 1 / -1; }
 #settings .picker-head form { grid-row: 1; grid-column: 2; margin: -6px -6px -6px 0; }
-:is(#launch, #settings) .close {
+:is(#launch, #settings, #projeto-janela) .close {
   flex: none;
   width: 36px;
   height: 36px;
@@ -49,11 +50,11 @@
   font-size: var(--cb-letra-m);
   transition: background var(--cb-rapido), color var(--cb-rapido);
 }
-:is(#launch, #settings) .close:hover { background: var(--cb-linha-forte); color: var(--cb-tinta-forte); }
-:is(#launch, #settings) .close:focus-visible { outline: 2px solid var(--cb-link); outline-offset: 2px; }
+:is(#launch, #settings, #projeto-janela) .close:hover { background: var(--cb-linha-forte); color: var(--cb-tinta-forte); }
+:is(#launch, #settings, #projeto-janela) .close:focus-visible { outline: 2px solid var(--cb-link); outline-offset: 2px; }
 
 /* Chave liga/desliga (checkbox com role="switch"): 46×28, bolinha branca de 22. */
-:is(#launch, #settings) .setting-switch {
+:is(#launch, #settings, #projeto-janela) .setting-switch {
   flex: none;
   width: 46px;
   height: 28px;
@@ -62,7 +63,7 @@
   background: var(--cb-chave-desligada);
   transition: background var(--cb-rapido);
 }
-:is(#launch, #settings) .setting-switch::after {
+:is(#launch, #settings, #projeto-janela) .setting-switch::after {
   top: 3px;
   left: 3px;
   width: 22px;
@@ -71,14 +72,14 @@
   box-shadow: 0 1px 3px rgba(0, 0, 0, 0.3);
   transition: transform var(--cb-normal) var(--cb-ease-saida);
 }
-:is(#launch, #settings) .setting-switch:checked { background: var(--cb-parada); }
-:is(#launch, #settings) .setting-switch:checked::after { transform: translateX(18px); }
-:is(#launch, #settings) .setting-switch:focus-visible { outline: 2px solid var(--cb-link); outline-offset: 2px; }
+:is(#launch, #settings, #projeto-janela) .setting-switch:checked { background: var(--cb-parada); }
+:is(#launch, #settings, #projeto-janela) .setting-switch:checked::after { transform: translateX(18px); }
+:is(#launch, #settings, #projeto-janela) .setting-switch:focus-visible { outline: 2px solid var(--cb-link); outline-offset: 2px; }
 
 /* ---------- Nova demanda ---------- */
-#launch .launch-form { gap: var(--passo); }
-#launch .launch-field { gap: var(--cb-esp-2); font-size: var(--cb-letra-m); color: var(--cb-tinta-suave); }
-#launch .launch-input {
+:is(#launch, #projeto-janela) .launch-form { gap: var(--passo); }
+:is(#launch, #projeto-janela) .launch-field { gap: var(--cb-esp-2); font-size: var(--cb-letra-m); color: var(--cb-tinta-suave); }
+:is(#launch, #projeto-janela) .launch-input {
   min-height: 46px;
   padding: 11px 12px;
   border: 1px solid var(--cb-linha-forte);
@@ -88,8 +89,8 @@
   font: 400 var(--cb-letra-nome) / 1.45 var(--cb-fonte-texto);
   transition: border-color var(--cb-rapido);
 }
-#launch .launch-input:hover { border-color: color-mix(in srgb, var(--cb-tinta) 30%, transparent); }
-#launch .launch-input:focus-visible { outline: 2px solid var(--cb-link); outline-offset: 1px; border-color: transparent; }
+:is(#launch, #projeto-janela) .launch-input:hover { border-color: color-mix(in srgb, var(--cb-tinta) 30%, transparent); }
+:is(#launch, #projeto-janela) .launch-input:focus-visible { outline: 2px solid var(--cb-link); outline-offset: 1px; border-color: transparent; }
 /* Quatro linhas, como o rows="4" do quadro: 4 × 15 × 1.45 + 24 de respiro + 2 de borda. */
 #launch textarea.launch-input { resize: none; min-height: 113px; padding: 12px; }
 #launch select.launch-input { height: 46px; padding-block: 0; }
@@ -170,7 +171,7 @@
 
 .launch-botoes { display: flex; gap: 10px; margin-top: 6px; }
 .launch-cancelar,
-#launch .launch-submit {
+:is(#launch, #projeto-janela) .launch-submit {
   height: 48px;
   border-radius: var(--cb-raio-m);
   font: 600 var(--cb-letra-nome) / 1 var(--cb-fonte-texto);
@@ -180,17 +181,17 @@
 .launch-cancelar { flex: 1; border: 1px solid color-mix(in srgb, var(--cb-vidro-tinta) 20%, transparent); background: transparent; color: var(--cb-tinta-suave); }
 .launch-cancelar:not(:disabled):hover { background: var(--cb-fosco-fundo); color: var(--cb-tinta-forte); }
 .launch-cancelar:disabled { opacity: 0.4; cursor: default; }
-#launch .launch-submit {
+:is(#launch, #projeto-janela) .launch-submit {
   flex: 2;
   min-height: 0;
   border: 0;
   background: var(--cb-tinta);
   color: var(--cb-tinta-sobre-claro);
 }
-#launch .launch-submit:not(:disabled):hover { background: var(--cb-tinta-forte); transform: translateY(-1px); }
-#launch .launch-submit:disabled { opacity: 0.4; }
-.launch-cancelar:not(:disabled):active, #launch .launch-submit:not(:disabled):active { transform: translateY(0) scale(0.98); }
-.launch-cancelar:focus-visible, #launch .launch-submit:focus-visible { outline: 2px solid var(--cb-link); outline-offset: 2px; }
+:is(#launch, #projeto-janela) .launch-submit:not(:disabled):hover { background: var(--cb-tinta-forte); transform: translateY(-1px); }
+:is(#launch, #projeto-janela) .launch-submit:disabled { opacity: 0.4; }
+.launch-cancelar:not(:disabled):active, :is(#launch, #projeto-janela) .launch-submit:not(:disabled):active { transform: translateY(0) scale(0.98); }
+.launch-cancelar:focus-visible, :is(#launch, #projeto-janela) .launch-submit:focus-visible { outline: 2px solid var(--cb-link); outline-offset: 2px; }
 
 /* ---------- Ajustes / Este aparelho ---------- */
 /* No Mac, chaves e Avisos são uma lista só (sem título entre elas): blocos e linhas no mesmo passo. */
@@ -286,15 +287,15 @@
 #settings .sobre-texto .sobre-aviso { color: var(--cb-tinta-apagada); }
 
 @media (prefers-reduced-motion: reduce) {
-  :is(#launch, #settings) * { transition: none !important; }
+  :is(#launch, #settings, #projeto-janela) * { transition: none !important; }
 }
 
 /* Celular: a janela ocupa quase a tela toda e o texto do campo fica em 16 px (sem zoom do iOS). */
 @media (max-width: 520px) {
-  :is(#launch, #settings).picker { width: calc(100vw - 20px); max-height: calc(100dvh - 20px); border-radius: 22px; }
-  :is(#launch, #settings) .picker-card { padding: 20px 18px calc(20px + env(safe-area-inset-bottom)); }
-  #launch .launch-input { font-size: 16px; }
-  :is(#launch, #settings) .close { width: 44px; height: 44px; }
+  :is(#launch, #settings, #projeto-janela).picker { width: calc(100vw - 20px); max-height: calc(100dvh - 20px); border-radius: 22px; }
+  :is(#launch, #settings, #projeto-janela) .picker-card { padding: 20px 18px calc(20px + env(safe-area-inset-bottom)); }
+  :is(#launch, #projeto-janela) .launch-input { font-size: 16px; }
+  :is(#launch, #settings, #projeto-janela) .close { width: 44px; height: 44px; }
   #settings .push-btn { height: 44px; }
   #settings .picker-head form { margin-block: -10px; }
 }
diff --git a/public/app.js b/public/app.js
--- a/public/app.js
+++ b/public/app.js
@@ -23,6 +23,7 @@ import { createOrbit } from './orbit-view.js';
 import { createLinhaFamilia } from './linha-familia-view.js';
 import { createFamiliaFolha } from './familia-folha.js';
 import { createProjetosView } from './projetos-view.js';
+import { createProjetoForm } from './projeto-form.js';
 import { createLigar } from './ligar-janela.js';
 import { projetoDoEndereco } from './projetos.js';
 import { pintarSituacao, sessionFromHash } from './format.js';
@@ -89,6 +90,8 @@ ligarClawd();
 document.querySelectorAll('.brand-mark').forEach((marca) => { marca.innerHTML = cbSvg({ animado: true }); });
 $('sobre-marca').innerHTML = cbSvg();
 const api = createApi(() => token);
+/** O formulário de projeto (PR 6): a lista, a página e a Nova demanda abrem o mesmo. */
+const projetoForm = createProjetoForm({ api, dialog: $('projeto-janela'), confirmacao: $('projeto-confirm') });
 // A sessão da demanda nova abre no detalhe: a conversa começa a aparecer ali.
 const launcher = createLauncher({ api, onOpened: (id) => openSession(id) });
 const settings = createSettingsDialog({ api });
diff --git a/public/index.html b/public/index.html
--- a/public/index.html
+++ b/public/index.html
@@ -512,6 +512,9 @@
   <dialog id="carga-confirm" class="carga-confirm" aria-labelledby="carga-confirm-title"></dialog>
   <!-- Fechar e apagar uma sessão (detalhe): o mesmo cartão da confirmação da Carga. -->
   <dialog id="sessao-confirm" class="carga-confirm" aria-labelledby="sessao-confirm-title"></dialog>
+  <!-- PR 6: o formulário de projeto (Novo, Editar, Ligar a…) e a confirmação do Apagar; projeto-form.js preenche. -->
+  <dialog id="projeto-janela" class="picker projeto-janela"></dialog>
+  <dialog id="projeto-confirm" class="carga-confirm" aria-labelledby="projeto-confirm-title"></dialog>
 
   <!-- Comando ⌘K (#52): busca de sessões, ações nelas, visões e Nova demanda. -->
   <dialog id="comando" class="comando" aria-label="Comando">
diff --git a/public/projeto-form.js b/public/projeto-form.js
new file mode 100644
--- /dev/null
+++ b/public/projeto-form.js
@@ -0,0 +1,421 @@
+// O formulário de projeto (spec do PR 6, quadros NovoProjeto, EditarProjeto e GavetaEditar): Novo, Editar, Apagar e
+// "Ligar a um projeto" da gaveta, todos na janela #projeto-janela. Cada máquina da escolha tem um cartão com a pasta:
+// as sugestões vêm de GET /api/cadastro/pastas e o estado da pasta (e os repositórios dentro dela) de
+// GET /api/cadastro/repositorios. Quem salva valida é o servidor (src/cadastro.js); a recusa aparece no alerta.
+import { confirmar } from './confirmacao.js';
+import { fecharAoTocarFora } from './fechar-fora.js';
+import { el } from './format.js';
+import { clientesConhecidos, comApelido, estadoDaPasta } from './projetos.js';
+
+const ESPERA_SUGESTAO_MS = 250;
+const rotaNaApi = (nome, resto = '') => `/api/projetos/${encodeURIComponent(nome)}${resto}`;
+/** "no Mac", "na vps-dev". */
+const naMaquina = (m) => `${m.id === 'mac' ? 'no' : 'na'} ${m.nome}`;
+let sequencia = 0;
+
+function campoDeTexto(rotulo, valor, { maximo, mono = false } = {}) {
+  const campo = el('label', 'launch-field', rotulo);
+  const input = el('input', `launch-input${mono ? ' projeto-mono' : ''}`);
+  input.value = valor ?? '';
+  input.autocomplete = 'off';
+  if (maximo) input.maxLength = maximo;
+  campo.append(input);
+  return { campo, input };
+}
+
+function botao(texto, classe, aoClicar) {
+  const no = el('button', classe, texto);
+  no.type = 'button';
+  if (aoClicar) no.addEventListener('click', aoClicar);
+  return no;
+}
+
+function cabeca(titulo, sub) {
+  const topo = el('header', 'picker-head');
+  const textos = el('div');
+  const h2 = el('h2', '', titulo);
+  h2.id = 'projeto-janela-titulo';
+  textos.append(h2);
+  if (sub) textos.append(sub instanceof Node ? sub : el('p', 'picker-sub', sub));
+  topo.append(textos);
+  return topo;
+}
+
+/**
+ * @param {{ api: object, dialog: HTMLDialogElement, confirmacao: HTMLDialogElement }} opcoes confirmacao: a janela do
+ *   "Apagar projeto?" (confirmacao.js)
+ */
+export function createProjetoForm({ api, dialog, confirmacao }) {
+  let ocupado = false;
+  fecharAoTocarFora(dialog, { podeFechar: () => !ocupado });
+
+  /** Mostra o cartão e devolve uma Promise com o que a janela deixou (null se fechou sem salvar). */
+  function mostrar(card, foco) {
+    dialog.setAttribute('aria-labelledby', 'projeto-janela-titulo');
+    dialog.replaceChildren(card);
+    if (!dialog.open) dialog.showModal();
+    foco?.focus();
+    return new Promise((resolve) => {
+      dialog.addEventListener('close', () => resolve(dialog.resultado ?? null), { once: true });
+      dialog.resultado = null;
+    });
+  }
+
+  const fechar = (resultado) => {
+    dialog.resultado = resultado;
+    dialog.close();
+  };
+
+  /**
+   * O cartão de uma máquina: o campo da pasta (com as sugestões), o estado lido e os repositórios de dentro.
+   * @param {object} contexto repositorios (Set dos marcados), novo (marca de cara os repositórios achados), dono (o nome
+   *   do projeto em edição: a pasta dele não vem como "já é de")
+   */
+  function cartaoDaMaquina(m, caminho, contexto) {
+    const cartao = el('div', 'projeto-maquina');
+    const estado = el('span', 'projeto-maquina-estado');
+    const topo = el('div', 'projeto-maquina-topo');
+    topo.append(el('span', 'projeto-maquina-nome', m.nome), estado);
+    const ancora = el('div', 'projeto-ancora');
+    const campo = el('input', 'launch-input projeto-mono');
+    campo.value = caminho ?? '';
+    campo.autocomplete = 'off';
+    campo.spellcheck = false;
+    campo.placeholder = 'pasta nesta máquina, se houver';
+    campo.setAttribute('aria-label', `Pasta ${naMaquina(m)}`);
+    const lista = el('ul', 'projeto-sugestoes');
+    lista.id = `projeto-sugestoes-${sequencia += 1}`;
+    lista.setAttribute('role', 'listbox');
+    lista.hidden = true;
+    campo.setAttribute('role', 'combobox');
+    campo.setAttribute('aria-autocomplete', 'list');
+    campo.setAttribute('aria-controls', lista.id);
+    campo.setAttribute('aria-expanded', 'false');
+    ancora.append(campo, lista);
+    const detalhe = el('div', 'projeto-maquina-detalhe');
+    cartao.append(topo, ancora, detalhe);
+
+    if (m.fora) {
+      campo.readOnly = true;
+      estado.textContent = 'fora dos Ajustes';
+      estado.dataset.estado = 'vazia';
+      detalhe.append(el('span', 'projeto-ajuda', 'A máquina saiu dos Ajustes; a pasta fica gravada como está.'));
+      return { cartao, maquina: m.id, valor: () => campo.value };
+    }
+
+    let leitura = 0;
+    let espera = null;
+    let marcado = -1;
+    let itens = [];
+
+    function pintarEstado(lido) {
+      const { estado: tipo, texto, ajuda, proprio, tentar } = estadoDaPasta(lido);
+      estado.textContent = texto;
+      estado.dataset.estado = tipo;
+      cartao.dataset.estado = tipo;
+      detalhe.replaceChildren();
+      if (proprio) detalhe.append(el('span', 'projeto-repo-unico', 'A própria pasta é um repositório'));
+      if (lido?.repositorios?.length) {
+        const caixas = el('fieldset', 'projeto-caixas');
+        caixas.append(el('legend', '', 'Repositórios que fazem parte do projeto'));
+        lido.repositorios.forEach((nome) => {
+          if (contexto.novo && !contexto.vistos.has(nome)) contexto.repositorios.add(nome);
+          contexto.vistos.add(nome);
+          const caixa = el('label', 'projeto-caixa');
+          const marca = el('input');
+          marca.type = 'checkbox';
+          marca.checked = contexto.repositorios.has(nome);
+          marca.addEventListener('change', () => (marca.checked ? contexto.repositorios.add(nome) : contexto.repositorios.delete(nome)));
+          caixa.append(marca, el('span', '', nome));
+          caixas.append(caixa);
+        });
+        detalhe.append(caixas);
+      }
+      if (ajuda) detalhe.append(el('span', 'projeto-ajuda', ajuda));
+      if (tentar) detalhe.append(botao('↻ tentar de novo', 'projeto-chip-botao', conferir));
+    }
+
+    async function conferir() {
+      const vez = leitura += 1;
+      const caminhoAgora = campo.value.trim();
+      if (!caminhoAgora) return pintarEstado(null);
+      pintarEstado({ lendo: true });
+      let lido;
+      try {
+        lido = await api.get(`/api/cadastro/repositorios?maquina=${encodeURIComponent(m.id)}&caminho=${encodeURIComponent(caminhoAgora)}`);
+      } catch (error) {
+        lido = error.status === 400 ? { invalido: error.message } : { erro: `não consegui falar com a ${m.nome} agora` };
+      }
+      if (vez === leitura) pintarEstado(lido);
+      return undefined;
+    }
+
+    function fecharLista() {
+      lista.hidden = true;
+      campo.setAttribute('aria-expanded', 'false');
+      campo.removeAttribute('aria-activedescendant');
+      marcado = -1;
+    }
+
+    function escolher(item) {
+      campo.value = item.caminho;
+      fecharLista();
+      conferir();
+    }
+
+    function marcar(indice) {
+      const livres = itens.filter((i) => !i.travado);
+      if (!livres.length) return;
+      marcado = (indice + livres.length) % livres.length;
+      lista.querySelectorAll('li').forEach((li) => li.setAttribute('aria-selected', String(li.id === livres[marcado].id)));
+      campo.setAttribute('aria-activedescendant', livres[marcado].id);
+    }
+
+    async function sugerir() {
+      espera = null;
+      const vez = leitura;
+      let resposta;
+      try {
+        resposta = await api.get(`/api/cadastro/pastas?maquina=${encodeURIComponent(m.id)}&q=${encodeURIComponent(campo.value.trim())}`);
+      } catch {
+        return fecharLista();
+      }
+      if (vez !== leitura || document.activeElement !== campo) return undefined;
+      itens = resposta.sugestoes.map((s, i) => ({
+        ...s, id: `${lista.id}-${i}`, travado: Boolean(s.projeto) && s.projeto.toLowerCase() !== String(contexto.dono).toLowerCase(),
+      }));
+      lista.replaceChildren(...itens.map((item) => {
+        const li = el('li', 'projeto-sugestao');
+        li.id = item.id;
+        li.setAttribute('role', 'option');
+        li.setAttribute('aria-selected', 'false');
+        li.append(el('span', 'projeto-sugestao-caminho', item.caminho));
+        if (item.travado) {
+          li.setAttribute('aria-disabled', 'true');
+          li.append(el('small', '', `já é de ${item.projeto}`));
+        } else {
+          // mousedown: o campo não perde o foco antes do clique.
+          li.addEventListener('mousedown', (event) => { event.preventDefault(); escolher(item); });
+        }
+        return li;
+      }));
+      lista.hidden = !itens.length;
+      campo.setAttribute('aria-expanded', String(!lista.hidden));
+      marcado = -1;
+      return undefined;
+    }
+
+    campo.addEventListener('input', () => {
+      leitura += 1;
+      clearTimeout(espera);
+      espera = setTimeout(sugerir, ESPERA_SUGESTAO_MS);
+    });
+    campo.addEventListener('focus', () => { if (!campo.value.trim()) sugerir(); });
+    campo.addEventListener('keydown', (event) => {
+      if (lista.hidden) return;
+      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
+        event.preventDefault();
+        marcar(marcado + (event.key === 'ArrowDown' ? 1 : -1));
+      } else if (event.key === 'Enter' && marcado >= 0) {
+        event.preventDefault();
+        escolher(itens.filter((i) => !i.travado)[marcado]);
+      } else if (event.key === 'Escape') {
+        // Fecha só a lista: a janela fica.
+        event.preventDefault();
+        fecharLista();
+      }
+    });
+    campo.addEventListener('blur', fecharLista);
+    campo.addEventListener('change', conferir);
+    conferir();
+    return { cartao, maquina: m.id, valor: () => campo.value.trim() };
+  }
+
+  function campoDosApelidos(iniciais) {
+    let apelidos = [...iniciais];
+    const campo = el('div', 'launch-field');
+    const rotulo = el('span', '', 'Apelidos ');
+    rotulo.append(el('span', 'projeto-dica', '· outros nomes do projeto no log-job e nas pastas'));
+    const caixa = el('div', 'projeto-tags');
+    const input = el('input', 'projeto-tag-input projeto-mono');
+    input.placeholder = '+ apelido';
+    input.setAttribute('aria-label', 'Novo apelido');
+    const pintar = () => caixa.replaceChildren(...apelidos.map((apelido) => {
+      const tag = el('span', 'projeto-tag projeto-mono', apelido);
+      const tirar = botao('×', '', () => { apelidos = apelidos.filter((a) => a !== apelido); pintar(); input.focus(); });
+      tirar.setAttribute('aria-label', `Tirar ${apelido}`);
+      tag.append(tirar);
+      return tag;
+    }), input);
+    input.addEventListener('keydown', (event) => {
+      if (event.key !== 'Enter' && event.key !== ',') return;
+      event.preventDefault();
+      apelidos = comApelido(apelidos, input.value);
+      input.value = '';
+      pintar();
+      input.focus();
+    });
+    pintar();
+    campo.append(rotulo, caixa);
+    // O que ficou digitado sem Enter também entra.
+    return { campo, valor: () => comApelido(apelidos, input.value) };
+  }
+
+  /**
+   * Novo (projeto null; `inicial` pré-preenche, da gaveta) ou Editar (projeto: { nome, cliente, pastas, repositorios,
+   * apelidos }). `demandas` é quantas o projeto tem (o texto do Apagar). Resolve com { projeto } (salvo), { apagado }
+   * ou null.
+   */
+  function abrir({ projeto = null, inicial = null, demandas = null } = {}) {
+    const base = projeto ?? { nome: '', cliente: null, pastas: {}, repositorios: [], apelidos: [], ...inicial };
+    const contexto = { repositorios: new Set(base.repositorios), vistos: new Set(), novo: !projeto, dono: projeto?.nome ?? null };
+    const forma = el('form', 'launch-form projeto-form');
+    const nome = campoDeTexto('Nome', base.nome, { maximo: 200 });
+    nome.input.required = true;
+    const cliente = campoDeTexto('Cliente', base.cliente, { maximo: 60 });
+    const chips = el('div', 'projeto-chips');
+    chips.setAttribute('aria-label', 'Clientes já usados');
+    if (!projeto) cliente.campo.append(chips);
+    const maquinas = el('fieldset', 'projeto-maquinas');
+    const legenda = el('legend', '', 'Pasta em cada máquina ');
+    legenda.append(el('span', 'projeto-dica', '· ao menos uma'));
+    maquinas.append(legenda, el('p', 'projeto-dica', 'lendo as máquinas…'));
+    const apelidos = campoDosApelidos(base.apelidos);
+    const alerta = el('p', 'projeto-form-alerta');
+    alerta.setAttribute('role', 'alert');
+    alerta.hidden = true;
+    const salvar = el('button', 'launch-submit', 'Salvar');
+    salvar.type = 'submit';
+    const cancelar = botao('Cancelar', 'launch-cancelar', () => fechar(null));
+    const botoes = el('div', 'launch-botoes');
+    if (projeto) botoes.append(botao('Apagar projeto', 'projeto-apagar', () => pedirApagar(projeto, demandas)));
+    botoes.append(cancelar, salvar);
+    forma.append(nome.campo, cliente.campo, maquinas, apelidos.campo, alerta, botoes);
+    let cartoes = [];
+
+    (async () => {
+      let lidas;
+      try {
+        lidas = (await api.get('/api/cadastro/maquinas')).maquinas;
+      } catch (error) {
+        maquinas.lastChild.textContent = `Não consegui ler as máquinas (${error.message}).`;
+        return;
+      }
+      // A pasta gravada de uma máquina que saiu dos Ajustes aparece, só para ler: o servidor a mantém.
+      const fora = Object.keys(base.pastas).filter((id) => !lidas.some((m) => m.id === id)).map((id) => ({ id, nome: id, fora: true }));
+      cartoes = [...lidas, ...fora].map((m) => cartaoDaMaquina(m, base.pastas[m.id], contexto));
+      maquinas.replaceChildren(legenda, ...cartoes.map((c) => c.cartao));
+    })();
+    if (!projeto) {
+      Promise.all([api.get('/api/projetos?escondidos=1'), api.get('/api/projetos/sem-projeto?todos=1')]).then(([lista, gaveta]) => {
+        chips.replaceChildren(...clientesConhecidos(lista.grupos, gaveta.linhas).map((c) => botao(c, 'projeto-chip-botao', () => { cliente.input.value = c; })));
+      }).catch(() => {});
+    }
+
+    const sync = () => {
+      salvar.disabled = ocupado;
+      cancelar.disabled = ocupado;
+      forma.inert = ocupado;
+    };
+    forma.addEventListener('submit', async (event) => {
+      event.preventDefault();
+      if (ocupado) return;
+      ocupado = true;
+      alerta.hidden = true;
+      sync();
+      const corpo = {
+        nome: nome.input.value,
+        cliente: cliente.input.value.trim() || null,
+        pastas: Object.fromEntries(cartoes.map((c) => [c.maquina, c.valor()])),
+        repositorios: [...contexto.repositorios],
+        apelidos: apelidos.valor(),
+      };
+      try {
+        const salvo = await api.post(projeto ? rotaNaApi(projeto.nome) : '/api/projetos', corpo);
+        ocupado = false;
+        fechar({ projeto: salvo.projeto });
+      } catch (error) {
+        ocupado = false;
+        alerta.textContent = `Não salvou: ${error.message}.`;
+        alerta.hidden = false;
+      }
+      sync();
+    });
+
+    const card = el('div', 'picker-card');
+    card.append(cabeca(projeto ? 'Editar projeto' : 'Novo projeto', projeto
+      ? 'Mudar o nome leva junto as pastas e as demandas do projeto.'
+      : 'Diga onde o projeto mora em cada máquina. A Nova demanda abre só nas pastas cadastradas aqui.'), forma);
+    sync();
+    return mostrar(card, nome.input);
+  }
+
+  function pedirApagar(projeto, demandas) {
+    const quantas = demandas ? `As ${demandas} demandas guardam o nome` : 'As demandas guardam o nome';
+    confirmar(confirmacao, {
+      titulo: `Apagar ${projeto.nome}?`,
+      texto: `O projeto sai do painel e os nomes dele voltam para a gaveta Sem projeto. ${quantas}: cadastrando de novo como ${projeto.nome}, elas voltam. Nada muda nas pastas das máquinas.`,
+      manter: 'Cancelar',
+      botao: 'Apagar',
+      perigo: true,
+      agir: async () => {
+        await api.post(rotaNaApi(projeto.nome, '/apagar'));
+        fechar({ apagado: projeto.nome });
+      },
+    });
+  }
+
+  /**
+   * "Ligar a…" da gaveta: o nome vira apelido do projeto escolhido. projetos: [{ nome, cliente }]. Resolve com
+   * { projeto } (salvo) ou null.
+   */
+  function ligar({ nome, projetos }) {
+    const forma = el('form', 'launch-form projeto-form');
+    const sub = el('p', 'picker-sub');
+    sub.append(el('code', '', nome), ' vira apelido do projeto escolhido. Os registros do log-job com esse nome passam a aparecer na página dele.');
+    const opcoes = el('fieldset', 'ligar-opcoes');
+    opcoes.append(el('legend', 'projeto-rotulo', 'Projeto'), ...projetos.map((p, i) => {
+      const opcao = el('label', 'ligar-opcao projeto-ligar-opcao');
+      const radio = el('input');
+      radio.type = 'radio';
+      radio.name = 'projeto-ligar';
+      radio.value = p.nome;
+      radio.checked = i === 0;
+      opcao.append(radio, el('span', 'ligar-opcao-titulo', p.nome), el('small', 'projeto-dica', p.cliente ?? 'sem cliente'));
+      return opcao;
+    }));
+    if (!projetos.length) opcoes.append(el('p', 'projeto-dica', 'Nenhum projeto cadastrado ainda.'));
+    const alerta = el('p', 'projeto-form-alerta');
+    alerta.setAttribute('role', 'alert');
+    alerta.hidden = true;
+    const ok = el('button', 'launch-submit', 'Ligar');
+    ok.type = 'submit';
+    ok.disabled = !projetos.length;
+    const botoes = el('div', 'launch-botoes');
+    botoes.append(botao('Cancelar', 'launch-cancelar', () => fechar(null)), ok);
+    forma.append(opcoes, alerta, botoes);
+    forma.addEventListener('submit', async (event) => {
+      event.preventDefault();
+      const escolhido = forma.querySelector('input[name="projeto-ligar"]:checked')?.value;
+      if (!escolhido || ocupado) return;
+      ocupado = true;
+      ok.disabled = true;
+      try {
+        const { projeto } = await api.get(rotaNaApi(escolhido));
+        const salvo = await api.post(rotaNaApi(escolhido), { apelidos: comApelido(projeto.apelidos, nome) });
+        ocupado = false;
+        fechar({ projeto: salvo.projeto });
+      } catch (error) {
+        ocupado = false;
+        ok.disabled = false;
+        alerta.textContent = `Não ligou: ${error.message}.`;
+        alerta.hidden = false;
+      }
+    });
+    const card = el('div', 'picker-card');
+    card.append(cabeca('Ligar a um projeto', sub), forma);
+    return mostrar(card, forma.querySelector('input[type="radio"]'));
+  }
+
+  return { abrir, ligar };
+}
diff --git a/public/projetos.css b/public/projetos.css
--- a/public/projetos.css
+++ b/public/projetos.css
@@ -159,3 +159,87 @@ a.projeto-item-titulo { display: inline-block; padding-block: 13px; margin-block
   .projeto-item { grid-template-columns: minmax(0, 1fr); }
   .projeto-vidro, .projeto-lado { padding: var(--cb-esp-4); }
 }
+
+/* ---------- cadastro (PR 6, quadros ProjetosNovo, NovoProjeto, EditarProjeto, GavetaEditar e NovaDemandaProjeto) ---------- */
+/* A janela de projeto: a moldura e os campos da Nova demanda (ajustes.css), mais larga. No celular, 100vw − 20. */
+#projeto-janela.picker { width: min(560px, calc(100vw - 20px)); }
+.projeto-form { display: flex; flex-direction: column; }
+/* Mais forte que o .launch-input da moldura (ajustes.css): caminho e nome em mono. */
+#projeto-janela .projeto-mono { font-family: var(--cb-fonte-codigo); font-size: var(--cb-letra); }
+.projeto-dica { color: var(--cb-tinta-dim); font-size: var(--cb-letra-p); }
+.projeto-chips { display: flex; flex-wrap: wrap; gap: 6px; }
+.projeto-chips:empty { display: none; }
+.projeto-chip-botao {
+  height: 30px; padding: 0 12px; border: 1px solid var(--cb-linha-forte); border-radius: var(--cb-raio-pilula);
+  background: transparent; color: var(--cb-tinta-suave); font: inherit; font-size: var(--cb-letra); white-space: nowrap; cursor: pointer;
+}
+.projeto-chip-botao:hover { background: var(--cb-fosco-fundo); color: var(--cb-tinta-forte); }
+.projeto-chip-botao:focus-visible { outline: 2px solid var(--cb-link); outline-offset: 2px; }
+.projeto-maquinas { display: flex; flex-direction: column; gap: 10px; min-width: 0; margin: 0; padding: 0; border: 0; font-size: var(--cb-letra-m); color: var(--cb-tinta-suave); }
+.projeto-maquinas legend { padding: 0; margin-bottom: var(--cb-esp-2); }
+.projeto-maquina {
+  display: flex; flex-direction: column; gap: 10px; min-width: 0; padding: 12px 14px;
+  border: 1px solid var(--cb-linha-forte); border-radius: var(--cb-raio-g); background: color-mix(in srgb, var(--cb-ceu-fundo) 35%, transparent);
+}
+.projeto-maquina[data-estado='vazia'] { border-style: dashed; background: transparent; }
+.projeto-maquina-topo { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px 10px; }
+.projeto-maquina-nome { font-size: var(--cb-letra-nome); font-weight: 600; color: var(--cb-tinta-forte); }
+.projeto-maquina-estado { display: inline-flex; align-items: center; gap: 6px; font-size: var(--cb-letra-p); color: var(--cb-tinta-dim); white-space: nowrap; }
+.projeto-maquina-estado::before { content: ''; width: 7px; height: 7px; border-radius: var(--cb-raio-pilula); background: currentColor; }
+.projeto-maquina-estado:is([data-estado='vazia'], [data-estado='lendo'])::before { display: none; }
+.projeto-maquina-estado[data-estado='achou'] { color: var(--cb-parada-texto); }
+.projeto-maquina-estado[data-estado='falta'] { color: var(--cb-rodando); }
+.projeto-maquina-estado[data-estado='erro'] { color: var(--cb-erro-texto); }
+.projeto-maquina-detalhe { display: flex; flex-direction: column; gap: 8px; }
+.projeto-maquina-detalhe:empty { display: none; }
+.projeto-ajuda { font-size: var(--cb-letra-p); line-height: 1.4; color: var(--cb-tinta-dim); }
+.projeto-maquina-detalhe .projeto-chip-botao { align-self: flex-start; }
+.projeto-repo-unico { font-size: var(--cb-letra); color: var(--cb-parada-texto); }
+.projeto-repo-unico::before { content: '✓ '; }
+.projeto-caixas { display: flex; flex-direction: column; gap: 2px; min-width: 0; margin: 0; padding: 0; border: 0; }
+.projeto-caixas legend { padding: 0 4px; margin-bottom: 2px; font-size: var(--cb-letra-p); color: var(--cb-tinta-dim); }
+.projeto-caixa {
+  display: flex; align-items: center; gap: 10px; min-height: 36px; min-width: 0; padding: 0 4px;
+  font: var(--cb-letra) var(--cb-fonte-codigo); color: var(--cb-tinta-item); cursor: pointer;
+}
+.projeto-caixa span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
+.projeto-caixa input { accent-color: var(--cb-marca); }
+.projeto-ancora { position: relative; display: grid; }
+.projeto-sugestoes {
+  position: absolute; z-index: 5; top: calc(100% + 6px); left: 0; right: 0; display: flex; flex-direction: column; gap: 2px;
+  max-height: 260px; margin: 0; padding: 6px; overflow-y: auto; list-style: none;
+  border: var(--cb-vidro-borda); border-radius: var(--cb-raio-m); background: var(--cb-comandos-fundo); box-shadow: var(--cb-comandos-sombra);
+}
+.projeto-sugestoes[hidden] { display: none; }
+.projeto-sugestao {
+  display: flex; align-items: center; gap: 10px; min-width: 0; min-height: 40px; padding: 0 10px;
+  border-radius: var(--cb-raio-p); font: var(--cb-letra) / 1.3 var(--cb-fonte-codigo); color: var(--cb-tinta-item); cursor: pointer;
+}
+.projeto-sugestao:hover, .projeto-sugestao[aria-selected='true'] { background: color-mix(in srgb, var(--cb-marca) 12%, transparent); outline: 1px solid color-mix(in srgb, var(--cb-marca) 50%, transparent); }
+.projeto-sugestao[aria-disabled='true'] { color: var(--cb-tinta-apagada); cursor: default; background: none; outline: 0; }
+/* O caminho inteiro, quebrando onde precisar: o fim (o nome da pasta) é o que diferencia uma sugestão da outra. */
+.projeto-sugestao-caminho { flex: 1; min-width: 0; padding: 8px 0; overflow-wrap: anywhere; }
+.projeto-sugestao small { flex: none; font: 500 var(--cb-letra-p) var(--cb-fonte-texto); color: var(--cb-tinta-dim); white-space: nowrap; }
+.projeto-tags {
+  display: flex; flex-wrap: wrap; align-items: center; gap: 6px; min-height: 46px; box-sizing: border-box; padding: 7px 8px;
+  border: 1px solid var(--cb-linha-forte); border-radius: var(--cb-raio-m); background: color-mix(in srgb, var(--cb-ceu-fundo) 50%, transparent);
+}
+.projeto-tag {
+  display: inline-flex; align-items: center; gap: 4px; height: 30px; box-sizing: border-box; padding: 0 4px 0 12px;
+  border: 1px solid var(--cb-linha-forte); border-radius: var(--cb-raio-pilula); color: var(--cb-tinta); white-space: nowrap;
+}
+.projeto-tag button { width: 24px; height: 24px; border: 0; border-radius: var(--cb-raio-pilula); background: transparent; color: var(--cb-tinta-dim); cursor: pointer; }
+.projeto-tag button:hover { background: var(--cb-fosco-fundo); color: var(--cb-tinta-forte); }
+.projeto-tag-input { flex: 1; min-width: 120px; height: 30px; border: 0; background: transparent; color: var(--cb-tinta); outline: none; }
+.projeto-form-alerta {
+  margin: 0; padding: 10px 12px; border: 1px solid color-mix(in srgb, var(--cb-erro) 45%, transparent); border-radius: var(--cb-raio-p);
+  background: color-mix(in srgb, var(--cb-erro) 10%, transparent); color: var(--cb-tinta-forte); font-size: var(--cb-letra); line-height: 1.45;
+}
+.projeto-form-alerta[hidden] { display: none; }
+.projeto-apagar {
+  height: 48px; padding: 0 4px; border: 0; background: transparent; color: var(--cb-erro-texto);
+  font: 600 var(--cb-letra-m) var(--cb-fonte-texto); text-decoration: underline; text-underline-offset: 3px; cursor: pointer;
+}
+.projeto-apagar:focus-visible { outline: 2px solid var(--cb-link); outline-offset: 2px; }
+.projeto-ligar-opcao { align-items: center; }
+.projeto-ligar-opcao small { margin-left: auto; }
PATCH
````

- [ ] **Step 2: Sintaxe e suíte**

```bash
for f in public/*.js; do node --check "$f" || exit 1; done && npm test
```

Esperado: nenhum erro de sintaxe; PASSA (`# pass 1094`, `# fail 0`).

- [ ] **Step 3: Commit**

```bash
git add public/projeto-form.js public/index.html public/app.js public/ajustes.css public/projetos.css
git commit -m "feat(telas): formulário de projeto (Novo, Editar, Apagar e Ligar a…)"
```

---

### Task 9: A lista, a gaveta, o Editar e os links

**Files:**
- Modify: `public/projetos-view.js`, `public/projetos.css`, `public/app.js`, `public/boards.js`, `public/detail-ligada.js`

A lista ganha "Novo projeto" (laranja, só com o Ajuste Abrir sessões), o texto novo de lista vazia e, no pé, a gaveta "Sem projeto": fechada até você abrir (e fica como você deixou), lida uma vez por abertura da lista e depois de salvar, com "Ver todos (N)" e, com o log-job fora, o aviso e "cliente do log-job indisponível" em cada linha. "Criar projeto" abre o Novo preenchido com o nome, o cliente do log-job e as pastas; "Ligar a…" abre a escolha do projeto. A página ganha "Editar" antes de Esconder; depois de renomear, a rota segue o nome novo, e depois de apagar volta à lista. O cabeçalho do Quadro e o detalhe da sessão ligada levam à página por `projetoCadastrado`.

- [ ] **Step 1: A lista e a página**

````bash
git apply <<'PATCH'
diff --git a/public/app.js b/public/app.js
--- a/public/app.js
+++ b/public/app.js
@@ -296,6 +296,7 @@ const projetos = createProjetosView({
   agora: serverNow,
   aoNova: (projeto) => launcher.open({ projeto }),
   aoLigar: (pedido) => ligar.open(pedido),
+  form: projetoForm,
 });
 
 const TELAS = {
diff --git a/public/boards.js b/public/boards.js
--- a/public/boards.js
+++ b/public/boards.js
@@ -61,8 +61,8 @@ export function createBoard(key, { onToggle, onPin }) {
       pin.setAttribute('aria-label', pinned ? `Soltar ${group.label} do começo` : `Fixar ${group.label} no começo`);
       pin.title = pinned ? 'Soltar do começo' : 'Fixar no começo';
       nome.textContent = group.label;
-      // Sem projeto não há página: o <a> sem href é só texto.
-      const projeto = group.sessions[0]?.project;
+      // Sem projeto cadastrado não há página: o <a> sem href é só texto. O grupo segue sendo a pasta.
+      const projeto = group.sessions[0]?.projetoCadastrado;
       if (projeto) nome.href = rotaDoProjeto(projeto);
       else nome.removeAttribute('href');
       machine.hidden = !group.machine;
diff --git a/public/detail-ligada.js b/public/detail-ligada.js
--- a/public/detail-ligada.js
+++ b/public/detail-ligada.js
@@ -37,9 +37,9 @@ export function createLigada({ api, features, onDone }) {
       const estado = pilulaDoEstado(data.estadoDemanda ? { estado: data.estadoDemanda } : null);
       const linha = $('ligada-linha');
       linha.replaceChildren(estado ? el('span', `motor-pilula estado-${data.estadoDemanda}`, estado) : '');
-      if (data.project) {
-        const projeto = el('a', '', data.project);
-        projeto.href = rotaDoProjeto(data.project);
+      if (data.projetoCadastrado) {
+        const projeto = el('a', '', data.projetoCadastrado);
+        projeto.href = rotaDoProjeto(data.projetoCadastrado);
         linha.append(' ', projeto);
       }
       concluir.hidden = !features().launch || data.estadoDemanda === 'concluida';
diff --git a/public/projetos-view.js b/public/projetos-view.js
--- a/public/projetos-view.js
+++ b/public/projetos-view.js
@@ -1,11 +1,14 @@
-// A visão Projetos (spec do PR 4): a lista por cliente e a página do projeto (#/projeto/<nome>). Camada de DOM sobre
-// projetos.js, que diz os textos. Os dados vêm de /api/projetos e chegam de novo a cada snapshot, no máximo um
-// pedido a cada 2 s; os registros do log-job vêm à parte, uma vez por abertura da página (ou em "Tentar de novo").
+// A visão Projetos (specs dos PRs 4 e 6): a lista por cliente, com Novo projeto e a gaveta "Sem projeto", e a página
+// do projeto (#/projeto/<nome>), com Editar. Camada de DOM sobre projetos.js, que diz os textos; o formulário é o de
+// projeto-form.js. Os dados vêm de /api/projetos e chegam de novo a cada snapshot, no máximo um pedido a cada 2 s; os
+// registros do log-job vêm à parte, uma vez por abertura da página (ou em "Tentar de novo"), e a gaveta uma vez por
+// abertura da lista (ou depois de salvar).
 import { el } from './format.js';
 import { rotaDaDemanda } from './modos.js';
 import {
-  avisoDosRegistros, chipDoEstado, chipsDaSessao, contaDoProjeto, linhaCurtaDoProjeto, metaDaDemanda, metaDaSessao,
-  nomeDoGrupo, quandoFoi, resumoDaLista, resumoDasSessoes, rotaDoProjeto, subtituloDoGrupo,
+  avisoDaGaveta, avisoDosRegistros, chipDoEstado, chipsDaSessao, clienteDaGaveta, contaDoProjeto, linhaCurtaDoProjeto,
+  metaDaDemanda, metaDaSessao, nomeDoGrupo, projetoDaGaveta, quandoFoi, resumoDaGaveta, resumoDaLista, resumoDasSessoes,
+  rotaDoProjeto, subtituloDoGrupo,
 } from './projetos.js';
 
 const ESPERA_MS = 2000;
@@ -52,10 +55,11 @@ function secao(classe, titulo, resumo) {
 
 /**
  * @param {{ raiz: HTMLElement, api: object, features: () => object, agora: () => number,
- *   aoNova: (projeto: string) => void, aoLigar: (pedido: object) => void }} opcoes
- *   aoNova abre a Nova demanda com o projeto marcado; aoLigar abre a janela Ligar (ligar-janela.js).
+ *   aoNova: (projeto: string) => void, aoLigar: (pedido: object) => void, form: object }} opcoes
+ *   aoNova abre a Nova demanda com o projeto marcado; aoLigar abre a janela Ligar (ligar-janela.js); form é o
+ *   formulário de projeto (projeto-form.js).
  */
-export function createProjetosView({ raiz, api, features, agora, aoNova, aoLigar }) {
+export function createProjetosView({ raiz, api, features, agora, aoNova, aoLigar, form }) {
   let nome = null;
   let dados = null;
   let falha = null;
@@ -66,6 +70,10 @@ export function createProjetosView({ raiz, api, features, agora, aoNova, aoLigar
   let pedido = 0;
   let ultimo = 0;
   let espera = null;
+  /** A gaveta "Sem projeto": a resposta, se está aberta e se mostra todos (ela fica como você deixou). */
+  let gaveta = null;
+  let gavetaAberta = false;
+  let gavetaTodos = false;
   const pode = () => Boolean(features().launch);
   // A primeira pintura pode sair antes do snapshot (sem as features): quando o pode muda, pinta de novo.
   let pintadoCom = null;
@@ -106,6 +114,24 @@ export function createProjetosView({ raiz, api, features, agora, aoNova, aoLigar
     if (alvo === nome && !editando) pintar();
   }
 
+  async function carregarGaveta() {
+    try {
+      gaveta = await api.get(`/api/projetos/sem-projeto${gavetaTodos ? '?todos=1' : ''}`);
+    } catch (error) {
+      gaveta = { linhas: [], total: 0, aviso: null, falha: error.message };
+    }
+    if (!nome && !editando) pintar();
+  }
+
+  /** O formulário salvou ou apagou: a página segue o nome novo (ou volta à lista); a lista e a gaveta vêm de novo. */
+  function depoisDoFormulario(resultado) {
+    if (!resultado) return;
+    if (resultado.apagado) location.hash = VOLTAR;
+    else if (nome && resultado.projeto.nome !== nome) location.hash = rotaDoProjeto(resultado.projeto.nome);
+    else carregar();
+    carregarGaveta();
+  }
+
   /** Uma ação que muda algo: o erro aparece no alto da página; depois os dados vêm de novo. */
   async function agir(botaoUsado, caminho, corpo) {
     botaoUsado.disabled = true;
@@ -152,9 +178,60 @@ export function createProjetosView({ raiz, api, features, agora, aoNova, aoLigar
     return no;
   }
 
+  function linhaDaGaveta(linha, todos) {
+    const no = el('div', 'gaveta-linha');
+    const nomes = el('div');
+    nomes.append(el('div', 'gaveta-nome', linha.nome), partes(el('div', 'gaveta-cliente'), clienteDaGaveta(linha, gaveta.aviso)));
+    const pastas = el('div', 'gaveta-pastas');
+    pastas.append(...linha.pastas.map((p) => {
+      const pasta = el('div', 'gaveta-pasta');
+      pasta.append(el('span', '', p.maquina), el('code', '', p.caminho));
+      return pasta;
+    }));
+    no.append(nomes, pastas, el('div', 'projeto-quando', quandoFoi(linha.ultimaAtividade, agora())));
+    if (pode()) {
+      const acoes = el('div', 'gaveta-acoes');
+      acoes.append(
+        botao('Criar projeto', '', async () => depoisDoFormulario(await form.abrir({ inicial: projetoDaGaveta(linha) }))),
+        botao('Ligar a…', '', async () => depoisDoFormulario(await form.ligar({ nome: linha.nome, projetos: todos }))),
+      );
+      no.append(acoes);
+    }
+    return no;
+  }
+
+  /** A gaveta "Sem projeto" no pé da lista. `todos`: os projetos da lista, para o "Ligar a…". */
+  function gavetaDaLista(todos) {
+    const caixa = el('details', 'gaveta');
+    caixa.open = gavetaAberta;
+    caixa.addEventListener('toggle', () => { gavetaAberta = caixa.open; });
+    const resumo = el('summary');
+    resumo.append(el('span', 'gaveta-titulo', 'Sem projeto'));
+    if (gaveta) resumo.append(el('span', 'gaveta-resumo', gaveta.falha ? `não consegui ler (${gaveta.falha})` : resumoDaGaveta(gaveta)));
+    resumo.append(el('span', 'gaveta-dica', 'o que o painel ou o log-job viu e não cai em nenhum projeto'));
+    caixa.append(resumo);
+    if (!gaveta) return caixa;
+    if (gaveta.aviso) {
+      const aviso = el('p', 'gaveta-aviso', avisoDaGaveta(gaveta.aviso));
+      aviso.setAttribute('role', 'status');
+      caixa.append(aviso);
+    }
+    caixa.append(...gaveta.linhas.map((linha) => linhaDaGaveta(linha, todos)));
+    if (!gavetaTodos && gaveta.total > gaveta.linhas.length) {
+      const pe = el('div', 'gaveta-pe');
+      pe.append(
+        el('span', 'projeto-resumo', 'Os mais antigos e os nomes do log-job sem atividade no painel ficam em “ver todos”.'),
+        botao(`Ver todos (${gaveta.total})`, '', () => { gavetaTodos = true; carregarGaveta(); }),
+      );
+      caixa.append(pe);
+    }
+    return caixa;
+  }
+
   function pintarLista({ grupos, escondidos }) {
     const cabeca = el('header', 'projetos-cabeca');
     cabeca.append(partes(el('p', 'projetos-resumo'), resumoDaLista(grupos).flatMap((p, i) => (i ? [{ texto: ' · ' }, p] : [p]))));
+    const direita = el('div', 'projetos-cabeca-acoes');
     if (escondidos || mostrarEscondidos) {
       const caixa = el('label', 'projetos-escondidos');
       const marca = el('input');
@@ -162,12 +239,17 @@ export function createProjetosView({ raiz, api, features, agora, aoNova, aoLigar
       marca.checked = mostrarEscondidos;
       marca.addEventListener('change', () => { mostrarEscondidos = marca.checked; carregar(); });
       caixa.append(marca, 'Mostrar escondidos ', el('span', '', `(${escondidos})`));
-      cabeca.append(caixa);
+      direita.append(caixa);
     }
+    if (pode()) direita.append(botao('Novo projeto', 'laranja', async () => depoisDoFormulario(await form.abrir())));
+    cabeca.append(direita);
     const corpo = grupos.length
       ? grupos.map(grupoDaLista)
-      : [el('p', 'projetos-vazio', 'Nenhum projeto ainda. Eles aparecem quando uma sessão abre numa pasta de projeto.')];
-    raiz.replaceChildren(cabeca, ...corpo);
+      : [el('p', 'projetos-vazio', pode()
+        ? 'Nenhum projeto ainda. Cadastre o primeiro em Novo projeto, ou a partir de um nome da gaveta Sem projeto.'
+        : 'Nenhum projeto ainda. Ligue o Ajuste Abrir sessões para cadastrar.')];
+    const todos = grupos.flatMap((g) => g.projetos.map(({ nome: n, cliente }) => ({ nome: n, cliente })));
+    raiz.replaceChildren(cabeca, ...corpo, gavetaDaLista(todos));
   }
 
   // ---------- página ----------
@@ -215,6 +297,10 @@ export function createProjetosView({ raiz, api, features, agora, aoNova, aoLigar
     cabeca.append(esquerda);
     if (pode()) {
       const acoes = el('div', 'projeto-acoes');
+      acoes.append(botao('Editar', 'projeto-editar', async () => depoisDoFormulario(await form.abrir({
+        projeto: { ...projeto, pastas: Object.fromEntries(dados.pastas.map((p) => [p.maquina, p.caminho])) },
+        demandas: dados.demandas.abertas.length + dados.demandas.totalConcluidas,
+      }))));
       const esconder = botao(projeto.escondido ? 'Mostrar na lista' : 'Esconder', '', (e) => agir(e.currentTarget, rotaDoProjetoNaApi(projeto.nome), { escondido: !projeto.escondido }));
       acoes.append(esconder);
       // Escondido não está na escolha da Nova demanda: o botão abriria com outro projeto marcado.
@@ -286,13 +372,15 @@ export function createProjetosView({ raiz, api, features, agora, aoNova, aoLigar
       meta.append(quandoFoi(r.loggedAt, agora()));
       linha.append(el('span', '', r.description), meta);
       return linha;
-    }), el('span', 'projeto-nota', 'Mostra os 20 mais novos.'));
+    }), el('span', 'projeto-nota', 'Mostra os 20 mais novos, de todos os nomes do projeto.'));
+    // Um dos nomes não respondeu: os dos outros ficam, e o motivo aparece uma vez.
+    if (registros.aviso) bloco.append(el('p', 'projeto-nota', `Faltam os registros de um dos nomes (${registros.aviso}).`));
     return bloco;
   }
 
   function blocoDasPastas(pastas) {
     const bloco = secao('projeto-lado', 'Pastas por máquina');
-    if (!pastas.length) bloco.append(el('p', 'projeto-resumo', 'Nenhuma pasta deste projeto numa máquina ligada.'));
+    if (!pastas.length) bloco.append(el('p', 'projeto-resumo', pode() ? 'Nenhuma pasta cadastrada: cadastre em Editar.' : 'Nenhuma pasta cadastrada.'));
     bloco.append(...pastas.map((p) => {
       const linha = el('div', 'projeto-pasta');
       linha.append(el('b', '', p.maquina), el('code', '', p.caminho));
@@ -352,6 +440,7 @@ export function createProjetosView({ raiz, api, features, agora, aoNova, aoLigar
       pintar();
       carregar();
       if (nome) carregarRegistros();
+      else carregarGaveta();
     },
     aberto: () => nome,
   };
diff --git a/public/projetos.css b/public/projetos.css
--- a/public/projetos.css
+++ b/public/projetos.css
@@ -161,6 +161,48 @@ a.projeto-item-titulo { display: inline-block; padding-block: 13px; margin-block
 }
 
 /* ---------- cadastro (PR 6, quadros ProjetosNovo, NovoProjeto, EditarProjeto, GavetaEditar e NovaDemandaProjeto) ---------- */
+.projetos-cabeca-acoes { display: flex; flex-wrap: wrap; align-items: center; gap: var(--cb-esp-2); }
+
+/* A gaveta "Sem projeto": tracejada, no pé da lista; fechada até você abrir. */
+.gaveta { border: 1px dashed var(--cb-linha-forte); border-radius: var(--cb-raio-xg); }
+.gaveta summary {
+  display: flex; flex-wrap: wrap; align-items: center; gap: 6px var(--cb-esp-3); min-height: 56px; padding: 0 20px;
+  border-radius: var(--cb-raio-xg); cursor: pointer; list-style: none;
+}
+.gaveta summary::-webkit-details-marker { display: none; }
+.gaveta summary::before { content: '›'; color: var(--cb-tinta-suave); transition: transform var(--cb-rapido); }
+.gaveta[open] summary::before { transform: rotate(90deg); }
+.gaveta summary:focus-visible { outline: 2px solid var(--cb-marca); outline-offset: 2px; }
+.gaveta-titulo { font-size: var(--cb-letra-p); font-weight: 600; letter-spacing: 0.05em; text-transform: uppercase; color: var(--cb-tinta-rotulo); }
+.gaveta-resumo { font-size: var(--cb-letra); color: var(--cb-tinta-suave); }
+.gaveta-dica { margin-left: auto; font-size: var(--cb-letra-p); color: var(--cb-tinta-dim); }
+.gaveta-aviso {
+  margin: 0 20px 12px; padding: 10px 12px; border: 1px solid color-mix(in srgb, var(--cb-rodando) 45%, transparent);
+  border-radius: var(--cb-raio-p); background: color-mix(in srgb, var(--cb-rodando) 10%, transparent); font-size: var(--cb-letra); line-height: 1.45;
+}
+.gaveta-linha {
+  display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.3fr) 96px auto; align-items: center; gap: var(--cb-esp-4);
+  padding: 14px 20px; border-top: 1px solid var(--cb-linha);
+}
+.gaveta-nome { font: 600 var(--cb-letra-nome) var(--cb-fonte-codigo); color: var(--cb-tinta-forte); overflow-wrap: anywhere; }
+.gaveta-cliente { margin-top: 3px; font-size: var(--cb-letra-p); color: var(--cb-tinta-dim); }
+.gaveta-cliente b { color: var(--cb-tinta-suave); font-weight: 600; }
+.gaveta-pastas { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
+.gaveta-pasta { display: flex; flex-direction: column; gap: 1px; min-width: 0; font-size: var(--cb-letra-p); color: var(--cb-tinta-dim); }
+.gaveta-pasta span { color: var(--cb-tinta-suave); }
+.gaveta-pasta code { font: var(--cb-letra-p) / 1.4 var(--cb-fonte-codigo); color: var(--cb-tinta-suave); overflow-wrap: anywhere; }
+.gaveta-acoes { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: var(--cb-esp-2); }
+.gaveta-pe {
+  display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--cb-esp-2);
+  padding: 12px 20px 14px; border-top: 1px solid var(--cb-linha);
+}
+@container (max-width: 640px) {
+  .gaveta-linha { grid-template-columns: minmax(0, 1fr) auto; }
+  .gaveta-pastas, .gaveta-acoes { grid-column: 1 / -1; }
+  .gaveta-acoes { justify-content: flex-start; }
+  .gaveta-dica { margin-left: 0; }
+}
+
 /* A janela de projeto: a moldura e os campos da Nova demanda (ajustes.css), mais larga. No celular, 100vw − 20. */
 #projeto-janela.picker { width: min(560px, calc(100vw - 20px)); }
 .projeto-form { display: flex; flex-direction: column; }
PATCH
````

- [ ] **Step 2: Sintaxe e suíte**

```bash
for f in public/*.js; do node --check "$f" || exit 1; done && npm test
```

Esperado: nenhum erro de sintaxe; PASSA (`# pass 1094`, `# fail 0`).

- [ ] **Step 3: Commit**

```bash
git add public/projetos-view.js public/projetos.css public/app.js public/boards.js public/detail-ligada.js
git commit -m "feat(telas): Novo projeto, gaveta Sem projeto, Editar e o link do projeto cadastrado"
```

---

### Task 10: A Nova demanda com o cadastro

**Files:**
- Modify: `public/session-actions.js`, `public/index.html`, `public/projetos.css`, `public/app.js`

O `<select>` ganha a opção vazia "Escolha um projeto" (escondida e desligada) e sempre fica com o marcado ou com ela; o Abrir só liga com um projeto escolhido, e o campo Máquina some sem projeto. Sem nenhum projeto cadastrado, o lugar do `<select>` é do bloco "Cadastre seu primeiro projeto". Aberta para um projeto sem pasta nas máquinas da escolha, o aviso fica logo abaixo do Projeto, com "Cadastrar a pasta" (só com o Ajuste), que abre o Editar dele; salvo, a lista vem de novo com ele marcado. O rodapé fica só com o resultado do Abrir.

- [ ] **Step 1: Os estados da Nova demanda**

````bash
git apply <<'PATCH'
diff --git a/public/app.js b/public/app.js
--- a/public/app.js
+++ b/public/app.js
@@ -92,8 +92,18 @@ $('sobre-marca').innerHTML = cbSvg();
 const api = createApi(() => token);
 /** O formulário de projeto (PR 6): a lista, a página e a Nova demanda abrem o mesmo. */
 const projetoForm = createProjetoForm({ api, dialog: $('projeto-janela'), confirmacao: $('projeto-confirm') });
+/** O Editar de um projeto pelo nome (a Nova demanda só tem o nome): as pastas e os nomes vêm da página dele. */
+async function editarProjeto(nome) {
+  const { projeto, pastas } = await api.get(`/api/projetos/${encodeURIComponent(nome)}`);
+  return projetoForm.abrir({ projeto: { ...projeto, pastas: Object.fromEntries(pastas.map((p) => [p.maquina, p.caminho])) } });
+}
 // A sessão da demanda nova abre no detalhe: a conversa começa a aparecer ali.
-const launcher = createLauncher({ api, onOpened: (id) => openSession(id) });
+const launcher = createLauncher({
+  api,
+  onOpened: (id) => openSession(id),
+  features: () => snapshot.features ?? {},
+  aoCadastrar: (nome) => (nome ? editarProjeto(nome) : projetoForm.abrir()),
+});
 const settings = createSettingsDialog({ api });
 /** Palco sem sessão (#56): abertura, vazio (com Nova demanda) e sem conexão, com os loops. */
 const palco = createPalcoVazio({ raiz: ui.empty, aoAgir: () => launcher.open() });
diff --git a/public/index.html b/public/index.html
--- a/public/index.html
+++ b/public/index.html
@@ -322,6 +322,15 @@
         <div id="launch-project-row" class="launch-field">
           <label for="launch-project">Projeto</label>
           <select id="launch-project" class="launch-input" aria-describedby="launch-project-ajuda"></select>
+          <!-- PR 6: sem projeto cadastrado, o lugar do select; o pedido sem pasta, logo abaixo dele (session-actions.js). -->
+          <div id="launch-primeiro" class="launch-primeiro" hidden>
+            <span>A Nova demanda abre na pasta de um projeto. Cadastre o primeiro: nome, cliente e a pasta em cada máquina.</span>
+            <button id="launch-primeiro-botao" class="projeto-botao laranja" type="button">Cadastre seu primeiro projeto</button>
+          </div>
+          <div id="launch-sem-pasta" class="launch-sem-pasta" role="status" hidden>
+            <span id="launch-sem-pasta-texto"></span>
+            <button id="launch-cadastrar" class="projeto-botao" type="button">Cadastrar a pasta</button>
+          </div>
           <span id="launch-project-ajuda" class="launch-rede"></span>
         </div>
         <fieldset id="launch-maquina-row" class="launch-field launch-maquinas-campo">
diff --git a/public/projetos.css b/public/projetos.css
--- a/public/projetos.css
+++ b/public/projetos.css
@@ -285,3 +285,13 @@ a.projeto-item-titulo { display: inline-block; padding-block: 13px; margin-block
 .projeto-apagar:focus-visible { outline: 2px solid var(--cb-link); outline-offset: 2px; }
 .projeto-ligar-opcao { align-items: center; }
 .projeto-ligar-opcao small { margin-left: auto; }
+
+/* Nova demanda sem projeto cadastrado, e o aviso do projeto pedido sem pasta (logo abaixo do campo Projeto). */
+.launch-primeiro, .launch-sem-pasta {
+  display: flex; flex-direction: column; gap: 10px; padding: 12px 14px; border-radius: var(--cb-raio-m);
+  font-size: var(--cb-letra); line-height: 1.45; color: var(--cb-tinta-suave);
+}
+.launch-primeiro { border: 1px dashed var(--cb-linha-forte); }
+.launch-sem-pasta { border: 1px solid color-mix(in srgb, var(--cb-erro) 45%, transparent); background: color-mix(in srgb, var(--cb-erro) 10%, transparent); color: var(--cb-tinta-forte); }
+:is(.launch-primeiro, .launch-sem-pasta)[hidden] { display: none; }
+:is(.launch-primeiro, .launch-sem-pasta) .projeto-botao { align-self: flex-start; }
diff --git a/public/session-actions.js b/public/session-actions.js
--- a/public/session-actions.js
+++ b/public/session-actions.js
@@ -6,7 +6,7 @@ import { fecharAoTocarFora } from './fechar-fora.js';
 import { CONFIRMAR, DESFAZER, rotaDaSessao, textoFeito, verboDe } from './acoes.js';
 import { confirmar } from './confirmacao.js';
 import { el } from './format.js';
-import { projetoDePartida } from './projetos.js';
+import { avisoSemPasta, projetoDePartida } from './projetos.js';
 import {
   MODELOS, MODELO_DE_PARTIDA, VIGIAR_DE_PARTIDA, caminhoCurto, linhaDaCarga, maquinaDePartida, pedidoDaNovaDemanda,
   partesDaRedeDoProjeto, textoDaRede, textoDoAbrir,
@@ -24,15 +24,21 @@ const SUB_NOVA = Object.freeze([
 /**
  * Janela "Nova demanda": título, projeto, máquina (um cartão por máquina com a pasta do projeto, a sugerida já
  * marcada; GET /api/escolha), modo (os de leitura marcam Opus), modelo, primeiro pedido e Vigiar. Com `parent`, abre como filha na máquina e na
- * pasta da mãe. Aberta, a sessão nova abre no detalhe (`onOpened`).
+ * pasta da mãe. Aberta, a sessão nova abre no detalhe (`onOpened`). Sem projeto cadastrado, ou com o pedido sem pasta,
+ * `aoCadastrar(nome | null)` abre o formulário de projeto (Novo ou Editar) e resolve com { projeto } quando ele salva.
  */
-export function createLauncher({ api, onOpened = () => {} }) {
+export function createLauncher({ api, onOpened = () => {}, features = () => ({}), aoCadastrar = async () => null }) {
   const dialog = $('launch');
   const form = $('launch-form');
   const titulo = $('launch-titulo');
   const project = $('launch-project');
   const projectRow = $('launch-project-row');
   const projectRede = $('launch-project-ajuda');
+  const primeiro = $('launch-primeiro');
+  const primeiroBotao = $('launch-primeiro-botao');
+  const semPasta = $('launch-sem-pasta');
+  const semPastaTexto = $('launch-sem-pasta-texto');
+  const cadastrarPasta = $('launch-cadastrar');
   const maquinaRow = $('launch-maquina-row');
   const cartoes = $('launch-maquinas');
   const porque = $('launch-porque');
@@ -54,6 +60,8 @@ export function createLauncher({ api, onOpened = () => {} }) {
   /** Só a última leitura vale: da escolha (trocar de projeto ou reabrir no meio) e dos projetos (reabrir no meio). */
   let leitura = 0;
   let abertura = 0;
+  /** O projeto pedido que não tem pasta: o "Cadastrar a pasta" abre o Editar dele. */
+  let pedidoSemPasta = null;
 
   const marcada = () => escolha?.maquinas.find((m) => m.id === maquina) ?? null;
   const sync = () => {
@@ -136,6 +144,8 @@ export function createLauncher({ api, onOpened = () => {} }) {
     escolha = null;
     maquina = null;
     montarMaquinas();
+    // Sem projeto escolhido não há cartão de máquina: o campo inteiro some (só a abertura sem mãe chega aqui).
+    maquinaRow.hidden = !project.value;
     if (!project.value) return;
     porque.textContent = 'lendo as máquinas…';
     try {
@@ -186,6 +196,62 @@ export function createLauncher({ api, onOpened = () => {} }) {
     return cartao;
   }));
 
+  /** Sem projetos, o lugar do <select> é do "Cadastre seu primeiro projeto"; o aviso do pedido sem pasta fica logo abaixo. */
+  function mostrarProjeto({ semProjetos = false, nomeSemPasta = null } = {}) {
+    const pode = Boolean(features().launch);
+    project.hidden = semProjetos;
+    primeiro.hidden = !semProjetos;
+    primeiroBotao.hidden = !pode;
+    pedidoSemPasta = nomeSemPasta;
+    semPasta.hidden = !nomeSemPasta;
+    semPastaTexto.textContent = nomeSemPasta ? avisoSemPasta(nomeSemPasta) : '';
+    cadastrarPasta.hidden = !pode;
+  }
+
+  /** A lista de projetos e o marcado (o pedido; sem pedido, o de antes). Só a resposta da abertura de agora vale. */
+  async function carregarProjetos(pedido) {
+    const vez = abertura;
+    try {
+      const { projects, canLaunch } = await api.get('/api/projects');
+      if (vez !== abertura) return;
+      // O projeto já escolhido (a lista da abertura anterior fica no select até a resposta) continua escolhido.
+      const antes = project.value;
+      const vazio = el('option', '', 'Escolha um projeto');
+      vazio.value = '';
+      vazio.disabled = true;
+      vazio.hidden = true;
+      project.replaceChildren(vazio, ...projects.map(({ nome }) => {
+        const option = el('option', '', nome);
+        option.value = nome;
+        return option;
+      }));
+      const marcado = projetoDePartida(projects, pedido, antes);
+      // Nada marcado: a opção vazia "Escolha um projeto", e o Abrir só volta quando você escolher um.
+      project.value = marcado ?? '';
+      mostrarProjeto({ semProjetos: !projects.length, nomeSemPasta: pedido && !marcado ? pedido : null });
+      if (!canLaunch) feedback.textContent = 'O painel não achou o comando claude no Mac. Rode o instalador de novo.';
+      carregarEscolha();
+    } catch (error) {
+      if (vez !== abertura) return;
+      feedback.textContent = `Não consegui ler os projetos (${error.message}).`;
+    }
+    sync();
+  }
+
+  /** Cadastrar o primeiro projeto, ou a pasta do pedido: salvo, a lista vem de novo com ele marcado. */
+  async function cadastrar(nome) {
+    let resultado;
+    try {
+      resultado = await aoCadastrar(nome);
+    } catch (error) {
+      feedback.textContent = `Não consegui abrir o projeto (${error.message}).`;
+      return;
+    }
+    if (resultado?.projeto && dialog.open) carregarProjetos(resultado.projeto.nome);
+  }
+  primeiroBotao.addEventListener('click', () => cadastrar(null));
+  cadastrarPasta.addEventListener('click', () => cadastrar(pedidoSemPasta));
+
   async function open(options = {}) {
     parent = options.parent ?? null;
     $('launch-title').textContent = parent ? 'Nova demanda filha' : 'Nova demanda';
@@ -200,41 +266,15 @@ export function createLauncher({ api, onOpened = () => {} }) {
     modo = MODO_DE_PARTIDA;
     pintarModos();
     feedback.textContent = '';
-    delete feedback.dataset.semPasta;
+    mostrarProjeto();
     abertura += 1;
-    const vez = abertura;
     leitura += 1;
     escolha = null;
     maquina = null;
     montarMaquinas();
     if (!dialog.open) dialog.showModal();
     sync();
-    if (!parent) {
-      try {
-        const { projects, canLaunch } = await api.get('/api/projects');
-        if (vez !== abertura) return;
-        // O projeto já escolhido (a lista da abertura anterior fica no select até a resposta) continua escolhido.
-        const antes = project.value;
-        project.replaceChildren(...projects.map(({ nome }) => {
-          const option = el('option', '', nome);
-          option.value = nome;
-          return option;
-        }));
-        const marcado = projetoDePartida(projects, options.projeto, antes);
-        // Sem o projeto pedido na lista, nenhum fica marcado: Abrir só volta quando você escolher um.
-        if (marcado || options.projeto) project.value = marcado ?? '';
-        if (!canLaunch) feedback.textContent = 'O painel não achou o comando claude no Mac. Rode o instalador de novo.';
-        else if (!projects.length) feedback.textContent = 'Ainda não conheço nenhuma pasta de projeto: abra uma sessão numa máquina primeiro.';
-        else if (options.projeto && !marcado) {
-          feedback.dataset.semPasta = 'true';
-          feedback.textContent = `O projeto "${options.projeto}" ainda não tem pasta conhecida em nenhuma máquina. Escolha outro na lista ou abra uma sessão na pasta dele primeiro.`;
-        }
-        carregarEscolha();
-      } catch (error) {
-        if (vez !== abertura) return;
-        feedback.textContent = `Não consegui ler os projetos (${error.message}).`;
-      }
-    }
+    if (!parent) await carregarProjetos(options.projeto);
     sync();
     titulo.focus();
   }
@@ -276,8 +316,7 @@ export function createLauncher({ api, onOpened = () => {} }) {
   });
   [titulo, prompt].forEach((node) => node.addEventListener('input', sync));
   project.addEventListener('change', () => {
-    if (feedback.dataset.semPasta) feedback.textContent = '';
-    delete feedback.dataset.semPasta;
+    mostrarProjeto();
     carregarEscolha();
   });
   cancelar.addEventListener('click', () => dialog.close());
PATCH
````

- [ ] **Step 2: Sintaxe e suíte**

```bash
for f in public/*.js; do node --check "$f" || exit 1; done && npm test
```

Esperado: nenhum erro de sintaxe; PASSA (`# pass 1094`, `# fail 0`).

- [ ] **Step 3: Commit**

```bash
git add public/session-actions.js public/index.html public/projetos.css public/app.js
git commit -m "feat(telas): Nova demanda só com projetos cadastrados, com o primeiro cadastro e a pasta que falta"
```

---

### Task 11: Prova no Chrome (spec, critérios 1 a 11)

**Files:** nenhum (só conferência; o que falhar volta para a task do assunto).

- [ ] **Step 1: Painel de teste**

Dados temporários, o Ajuste Abrir sessões ligado, uma VPS de mentira (para ver o "sem resposta") e três pastas vistas de exemplo, uma delas com dois repositórios dentro:

```bash
export D="$(mktemp -d)"
PAINEL_DIR="$D" PAINEL_PORT=7790 PAINEL_CARGA=0 PAINEL_DESCOBRIR=0 LOG_JOB_URL= node src/server.js & sleep 2; kill $!
node --input-type=module -e "
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createBanco } from './src/banco.js';
const D = process.env.D, f = D + '/config.json', c = JSON.parse(readFileSync(f));
c.features = { ...c.features, launch: true }; c.maquinas = [{ nome: 'vps-teste', ssh: 'pr6-teste.invalid' }];
writeFileSync(f, JSON.stringify(c));
const b = createBanco({ arquivo: D + '/painel.db' }), agora = Date.now();
b.verPasta({ maquina: 'mac', caminho: '/Users/teste/dev/hering/jaguar-beta', nome: 'jaguar-beta', vistaEm: agora - 2 * 3600e3 });
b.verPasta({ maquina: 'vps-teste', caminho: '/home/dev/projects/jaguar-beta', nome: 'jaguar-beta', vistaEm: agora - 26 * 3600e3 });
b.verPasta({ maquina: 'mac', caminho: '/Users/teste/dev/oabrj/site', nome: 'site', vistaEm: agora - 3 * 86400e3 });
mkdirSync(D + '/repos/loja/loja-api/.git', { recursive: true }); mkdirSync(D + '/repos/loja/loja-web/.git', { recursive: true });
b.fechar();"
PAINEL_DIR="$D" PAINEL_PORT=7790 PAINEL_CARGA=0 PAINEL_DESCOBRIR=0 LOG_JOB_URL= node src/server.js > "$D/log" 2>&1 &
```

Abra `http://127.0.0.1:7790/` no Chrome e entre o token do `$D/config.json`. Anote cada item (passou, ou o que viu).

- [ ] **Step 2: Lista vazia e gaveta (critérios 1 e 2)**

1. Projetos: "0 projetos", o texto de lista vazia que manda para Novo projeto ou a gaveta, o botão laranja "Novo projeto" e, no pé, a gaveta fechada "Sem projeto · 2 pastas com atividade nos últimos 90 dias" (sem o log-job, a gaveta conta pastas).
2. Abra a gaveta: o aviso "Só as pastas: o log-job não está ligado neste painel.", `jaguar-beta` com as pastas do Mac e da `vps-teste` (caminho inteiro, quebrando a linha se precisar), "há 2 h", e `site` com "há 3 dias"; cada linha com "cliente do log-job indisponível", "Criar projeto" e "Ligar a…".
3. Nova demanda (cabeçalho): no lugar do Projeto, "Cadastre seu primeiro projeto"; sem o campo Máquina; o Abrir desligado.

- [ ] **Step 3: Novo projeto pela gaveta (critérios 3, 4 e 9)**

1. "Criar projeto" em `jaguar-beta`: o Novo abre com o nome e as duas pastas. O Mac diz "pasta não encontrada" (amarelo) com a ajuda "Dá para salvar assim e clonar depois…"; a `vps-teste` diz "sem resposta" (lilás) com "Não consegui falar com a vps-teste agora. Dá para salvar mesmo assim." e "↻ tentar de novo".
2. Troque a pasta do Mac por `$D/repos/loja` (o caminho inteiro): "pasta encontrada · 2 repositórios", com `loja-api` e `loja-web` marcados.
3. Troque por `/Users/<você>/development/workspace/gflex/oabrj/pagamento`: os 4 repositórios `java-oabrj-…` para marcar (critério 3). Troque por `…/oabrj/intranet`: entre os repositórios, `intranet-backend-wellhub-key` e `intranet-backend-status-getnet`, que são worktrees (`.git` arquivo) (critério 4).
4. Apague o campo do Mac e foque nele: a lista de sugestões abre (pastas vistas e as do `~/.claude.json`), com o caminho inteiro; digite `pagam`: só as que contêm "pagam". ↓ marca, Enter escolhe e a pasta é lida; Esc fecha só a lista.
5. Escreva `/u/dev/$(id)` na pasta do Mac e saia do campo: "caminho inválido" com o motivo (critério 9).
6. Volte a pasta do Mac para `…/oabrj/pagamento`, apague o campo da `vps-teste` (o cartão fica tracejado, "sem pasta"), dê o nome `pagamento`, o cliente `OAB-RJ` (sem o log-job não há chips de cliente ainda), um apelido `oabrj-pagamento` (Enter) e Salvar. A lista mostra `pagamento` em `OAB-RJ`; `jaguar-beta` continua na gaveta.

- [ ] **Step 4: Nova demanda no projeto (critérios 3 e 10)**

1. Página de `pagamento` → Nova demanda: o projeto marcado e só o cartão do Mac. Título `prova pr6`, modo Análise, modelo Haiku, pedido `responda só com a saída de pwd e pare`, Abrir. A sessão abre em `…/oabrj/pagamento` (critério 3).
2. Na página de `pagamento`, a sessão aparece em "Sessões abertas"; no Quadro, o nome do quadro leva à página; no detalhe, idem (critério 5).
3. Encerre a sessão de prova.

- [ ] **Step 5: Projeto sem pasta e Cadastrar a pasta (critério 10)**

1. Novo projeto `jaguar-alpha`, cliente `Hering` (agora o chip `OAB-RJ` aparece, de `pagamento`), só com a pasta da `vps-teste` (`/home/dev/projects/jaguar-alpha`): a linha dela diz "sem resposta" e Salvar grava assim mesmo (critério 9).
2. Página de `jaguar-alpha` → Nova demanda: o select em "Escolha um projeto", sem o campo Máquina, e logo abaixo do Projeto o aviso "O projeto "jaguar-alpha" ainda não tem pasta em nenhuma máquina." com "Cadastrar a pasta".
3. "Cadastrar a pasta": o Editar de `jaguar-alpha` abre por cima da Nova demanda. Escolha uma pasta do Mac pela lista (↓ e Enter) e Salvar: a Nova demanda volta com `jaguar-alpha` marcado e o cartão do Mac; o Abrir liga quando houver título.

- [ ] **Step 6: Renomear, apagar e ligar (critérios 6, 7 e 8)**

1. Editar `jaguar-alpha` → nome `Jaguar-Alpha` (só a grafia) → Salvar: a página e a rota passam a `#/projeto/Jaguar-Alpha`.
2. Editar `Jaguar-Alpha` → apelido `java-oabrj-pagamento` (um repositório de `pagamento`) → Salvar: o alerta diz `Não salvou: "java-oabrj-pagamento" já é do projeto "pagamento".` e nada muda (critério 7). Cancelar.
3. Gaveta → "Criar projeto" em `jaguar-beta` → Salvar sem mudar nada (as duas pastas, não encontrada e sem resposta): `jaguar-beta` sai da gaveta e entra na lista. Página dele → Editar → "Apagar projeto": a confirmação diz que os nomes voltam para a gaveta Sem projeto e que nada muda nas pastas das máquinas; Apagar volta para a lista e `jaguar-beta` volta para a gaveta (critério 8).
4. Gaveta → "Ligar a…" em `site` → escolha `pagamento` → Ligar: `site` sai da gaveta e aparece nos apelidos do Editar de `pagamento` (critério 6, sem o log-job).

- [ ] **Step 7: Os registros de um apelido com o log-job de verdade (critério 6)**

Só leitura no log-job. Pare o painel e suba de novo **sem** `LOG_JOB_URL=`, no mesmo terminal onde as variáveis do log-job já existem (sem imprimi-las). Antes de cadastrar, abra a gaveta com "Ver todos" e veja se `oabrj-intranet` está lá (com o cliente do log-job). Cadastre `intranet` com a pasta `…/oabrj/intranet` e o apelido `oabrj-intranet`: a página mostra os registros desse nome com os de `intranet` ("Mostra os 20 mais novos, de todos os nomes do projeto."), e `oabrj-intranet` não está mais na gaveta. Se o log-job não tiver esse nome, use outro que a gaveta mostre.

- [ ] **Step 8: Demanda antiga (critério 11)**

Este passo usa uma cópia do banco do painel instalado, nunca o original: com o painel instalado no ar, `sqlite3 ~/.config/painel-claude/painel.db ".backup '$D2/painel.db'"` num `D2="$(mktemp -d)"` novo (o banco fica no `PAINEL_DIR` do serviço; o padrão, em `src/config.js`, é `~/.config/painel-claude`), suba o painel de teste com `PAINEL_DIR="$D2"` (os dois arranques do Step 1, para o Ajuste) e cadastre `painel-claude` com a pasta do repositório: a demanda antiga dele volta à página.

- [ ] **Step 9: Celular e painel estreito**

DevTools → largura 375 (iPhone SE ou 375 × 812): a lista com a gaveta (as linhas em duas colunas, os botões embaixo), o Novo projeto (janela na largura da tela menos 20 px, sem rolagem lateral: `document.documentElement.scrollWidth` igual a 375) e a Nova demanda com "Cadastrar a pasta". Volte à largura normal.

- [ ] **Step 10: Limpeza**

Pare o painel de teste e apague `$D` e `$D2`.

---

### Task 12: Documentação e o PR

**Files:**
- Modify: `GLOSSARY.md`, `docs/tecnico.md`, `docs/estudos/arquitetura-ferramenta-central.md`

- [ ] **Step 1: Os termos, as rotas, as tabelas e a seção 4.3**

````bash
git apply <<'PATCH'
diff --git a/GLOSSARY.md b/GLOSSARY.md
--- a/GLOSSARY.md
+++ b/GLOSSARY.md
@@ -170,6 +170,22 @@ Uma conexão TCP de 2 s, a cada 30 s, de cada **Máquina** ao host de uma rede (
 alcança ou não testada. A rede de um projeto vem de um padrão do caminho dele; internet não é testada.
 _Evitar_: ping, health check
 
+### Projetos
+
+**Projeto**:
+Um trabalho que você cadastrou no painel, com nome, cliente, uma pasta em cada máquina onde existe e os repositórios
+de dentro que fazem parte dele. A demanda abre na pasta dele.
+_Evitar_: repositório (um projeto pode ter vários).
+
+**Pasta do projeto**:
+Onde o Claude abre numa máquina. Pode ser um repositório ou uma pasta-mãe com vários.
+
+**Apelido**:
+Um nome do log-job que pertence a um projeto sem ser repositório dele. Exemplo: `oabrj-intranet`.
+
+**Sem projeto**:
+O que o painel ou o log-job viu e não cai em nenhum projeto cadastrado.
+
 ## Relações
 
 - Um **Aviso** sai sempre de uma **Sessão vigiada**; sessão que não é vigiada nunca gera **Aviso**
diff --git a/docs/estudos/arquitetura-ferramenta-central.md b/docs/estudos/arquitetura-ferramenta-central.md
--- a/docs/estudos/arquitetura-ferramenta-central.md
+++ b/docs/estudos/arquitetura-ferramenta-central.md
@@ -79,9 +79,10 @@ flowchart LR
 
 ### 4.3 Projetos e clientes (Decidido)
 
-- **O log-job dá a carga inicial** (projetos e clientes que ele já conhece); daí em diante **a gestão é no painel**: criar, renomear, juntar repositórios num projeto, mudar o cliente.
+- **A gestão é no painel, à mão** (PR 6): criar, renomear, juntar repositórios num projeto, mudar o cliente. O log-job só sugere: os nomes dele que não caem em nenhum projeto vão para a gaveta "Sem projeto".
 - Página de cada projeto: sessões abertas e "nova sessão", histórico, configuração, receitas e decisões.
 - **Feito no PR 4**: a carga do log-job (ao subir e a cada hora), mudar o cliente, esconder, a página com as sessões abertas, as demandas, as pastas por máquina e os últimos registros, e ligar sessões de fora a uma demanda. **Ficou para depois**: criar projeto à mão, renomear, juntar repositórios num projeto, histórico, configuração, receitas e decisões. A chave é a `LOG_JOB_API_KEY` do `settings.json` (a mesma do plugin), passada ao serviço pelo instalador.
+- **Feito no PR 6**: o cadastro à mão (nome, cliente, uma pasta por máquina, repositórios de dentro e apelidos), renomear e apagar, a gaveta "Sem projeto" com "Criar projeto" e "Ligar a…", e a Nova demanda só com os cadastrados. A carga do log-job saiu: a migração 5 começa do zero. **Juntar repositórios** num projeto ficou resolvido pelos repositórios e apelidos de cada projeto. **Ficou para depois**: histórico, configuração, receitas e decisões; a lista com busca e as máquinas na linha (PR 7).
 
 ### 4.4 Histórico (Decidido)
 
diff --git a/docs/tecnico.md b/docs/tecnico.md
--- a/docs/tecnico.md
+++ b/docs/tecnico.md
@@ -177,7 +177,7 @@ na API: ele só serve no link que abre o app, que o guarda e o tira do endereço
 | `GET /api/settings` | `{ features, canChange }`: `canChange` é `true` só no próprio Mac (loopback sem proxy) |
 | `POST /api/settings` | `{ chat?, launch?, closeRemove?, machines? }` (booleanos). Token no cabeçalho **e** do próprio Mac; senão 403 |
 | `POST /api/sessions/:id/message` | `{ text, vigiar? }` (até 4000). Ajuste `chat`. 200 `{ status: delivered \| queued, watched }`; 409 se a sessão ainda não ouve o painel. `vigiar: true` liga a vigia quando a mensagem é aceita. Sessão do motor: não depende do ajuste, e uma sessão Desligada é retomada; 409 se foi encerrada, 404 se não existe |
-| `GET /api/projects` | `{ projects: [{ path, name }], canLaunch }`: pastas de projeto vistas nas sessões. Ajuste `launch` |
+| `GET /api/projects` | `{ projects: [{ nome, pastas: { <máquina>: <caminho> } }], canLaunch }`: os projetos cadastrados, sem os escondidos, só com as máquinas da escolha e só os que têm pasta nelas. Ajuste `launch` |
 | `GET /api/comandos` | a lista do autocomplete: `?sessao=<id>` (do motor: da própria sessão viva ou, Desligada, da pasta; de fora no Mac: da pasta, sem nativos e com `chamaOClaude: true`), `?mae=<id>` (a filha da Nova demanda: máquina da mãe, raiz do repositório) ou `?maquina=<id>&pasta=<caminho>` (só máquina da escolha e pasta vista nela). `{ itens: [{ nome, descricao, dica, origem }], chamaOClaude? }`; origem `skill`, `plugin <x>` ou `nativo` (só `compact`, `context`, `usage`, `init`, `security-review`, `recap`). Sem processo novo para sessão viva; para pasta, um `claude` sem hooks e sem mensagem, com cache de 10 min por máquina e pasta. 400 máquina ou pasta fora da lista; 404 sem a sessão; 502 com o motivo se a lista não veio (15 s; 5 s na sessão viva); `{ itens: [] }` com o motor desligado, sessão encerrada ou de fora em outra máquina. Token **só no cabeçalho** |
 | `POST /api/demandas` | `{ titulo, pasta, modelo?, modo?, pedido, vigiar? }` ou `{ titulo, parentId, modelo?, modo?, pedido, vigiar? }`. Ajuste `launch`. Modelo `opus`, `sonnet` ou `haiku` (padrão `opus`); modo `livre`, `investigacao` ou `analise` (padrão `livre`). Cria a demanda e abre a sessão no modo pedido pelo motor. 200 `{ demandaId, sessionId, vigiar }`; 400 com o motivo; 409 se a sessão foi encerrada ao abrir; 502 se o `claude` não abriu, a conta não é do plano ou o motor está desligado |
 | `POST /api/sessions/:id/modo` | `{ modo }`: troca Investigação ↔ Análise na mesma sessão. 200 `{ status }`; 400 se não for de leitura para leitura; 409 nas sessões de fora |
@@ -185,10 +185,16 @@ na API: ele só serve no link que abre o app, que o guarda e o tira do endereço
 | `POST /api/sessions/:id/proposta` | `{ aceitar: false }`: descarta a proposta de modo (aceitar é `/modo` ou `/livre`) |
 | `POST /api/demandas/:id/concluir`, `/continuar` | concluir grava `concluida_em`, responde a entrega mais nova e encerra as sessões vivas; continuar só responde a entrega. 200 `{ changed }`; 404 sem a demanda; 409 "o motor está desligado" se o motor está desligado |
 | `GET /api/projetos` | `?escondidos=1` traz os escondidos. `{ grupos: [{ cliente, projetos: [{ nome, cliente, escondido, demandasAbertas, suaVez, rodando, ultimaAtividade }] }], escondidos }`: por cliente (sem cliente por último), sua vez primeiro. 409 "o motor está desligado" sem o banco |
-| `GET /api/projetos/:nome` | nome sem diferença de maiúsculas. `{ projeto, sessoes, demandas: { abertas, concluidas, totalConcluidas }, pastas }`; 400 nome inválido; 404 sem o projeto |
-| `GET /api/projetos/:nome/registros` | os 20 registros mais novos do projeto no log-job: `{ registros: [{ description, status, machine, branch, loggedAt }] }` ou `{ erro }` (`desligado`, `chave recusada`, `fora do ar`, `resposta inválida`), sempre 200 |
-| `POST /api/projetos/:nome` | `{ cliente?: texto até 60 \| null, escondido?: bool }`. Ajuste `launch`. 200 `{ projeto }`; 400 com o motivo; 404 sem o projeto |
-| `POST /api/ligacoes/:sessaoId` | `{ demandaId }` ou `{ nova: { titulo? } }`: liga uma sessão aberta fora do painel a uma demanda aberta do mesmo projeto, ou cria a demanda com ela (sem abrir sessão). Ajuste `launch`. 200 `{ demandaId }`; 400 pedido inválido; 404 sem a sessão ou a demanda; 409 sessão do motor, já ligada, demanda concluída ou de outro projeto |
+| `GET /api/projetos/:nome` | nome sem diferença de maiúsculas. `{ projeto: { nome, cliente, escondido, repositorios, apelidos }, sessoes, demandas: { abertas, concluidas, totalConcluidas }, pastas }` (as pastas cadastradas, as da escolha primeiro); 400 nome inválido; 404 sem o projeto |
+| `GET /api/projetos/sem-projeto` | a gaveta: `?todos=1` traz também os sem atividade em 90 dias. `{ linhas: [{ nome, cliente, pastas: [{ maquina, caminho }], ultimaAtividade }], total, aviso }`; `aviso` é o motivo do log-job (`desligado`, `fora do ar`…) quando ele não respondeu, e aí vêm só as pastas. Só o token |
+| `GET /api/projetos/:nome/registros` | os 20 registros mais novos de todos os nomes do projeto (o dele, o das pastas, os repositórios e os apelidos, até 10) no log-job: `{ registros: [{ description, status, machine, branch, loggedAt }], aviso? }` (`aviso`: um dos nomes falhou) ou `{ erro }` (todos falharam: `desligado`, `chave recusada`, `fora do ar`, `resposta inválida`), sempre 200 |
+| `POST /api/projetos` | cria: `{ nome, cliente?, pastas: { <máquina>: <caminho> }, repositorios?, apelidos?, escondido? }`. Ajuste `launch`. 200 `{ projeto }`; 400 com o motivo (nome em uso ou `sem-projeto`, pasta ou nome que já é de outro projeto, nenhuma pasta, máquina fora dos Ajustes, caminho inválido); 409 se outro pedido mudou os projetos no meio |
+| `POST /api/projetos/:nome` | edita só o que vem no corpo (os mesmos campos; `nome` diferente renomeia e leva as pastas, os nomes e as demandas). Ajuste `launch`. 200 `{ projeto }`; 400 com o motivo; 404 sem o projeto; 409 como no criar |
+| `POST /api/projetos/:nome/apagar` | tira o projeto, as pastas e os nomes; as demandas guardam o nome e voltam se ele for cadastrado de novo. Ajuste `launch`. 200 `{ apagado }` |
+| `GET /api/cadastro/maquinas` | as máquinas da escolha: `{ maquinas: [{ id, nome }] }` |
+| `GET /api/cadastro/pastas` | `?maquina=<id>&q=<texto>`: até 20 sugestões de pasta (pastas vistas e `~/.claude.json` da máquina, 5 min de cache por máquina), `{ sugestoes: [{ caminho, projeto }] }` com o projeto que já é dono. O `q` só filtra, nunca entra num script |
+| `GET /api/cadastro/repositorios` | `?maquina=<id>&caminho=<caminho>`: `{ existe, repositorio, repositorios }` (as subpastas com `.git`, pasta ou arquivo) ou `{ erro }` quando a máquina não respondeu (8 s). 400 caminho inválido (relativo, com `..` ou caracteres de shell), sem chegar ao `ssh`. As três de `/api/cadastro` pedem o token no cabeçalho, o Ajuste `launch` e uma máquina da escolha |
+| `POST /api/ligacoes/:sessaoId` | `{ demandaId }` ou `{ nova: { titulo? } }`: liga uma sessão aberta fora do painel a uma demanda aberta do mesmo projeto cadastrado, ou cria a demanda com ela (sem abrir sessão; 409 se a pasta da sessão não é de nenhum projeto). Ajuste `launch`. 200 `{ demandaId }`; 400 pedido inválido; 404 sem a sessão ou a demanda; 409 sessão do motor, já ligada, demanda concluída ou de outro projeto |
 | `POST /api/ligacoes/:sessaoId/desligar` | Ajuste `launch`. 200 `{ changed }` |
 | `POST /api/sessions/:id/interrupt` | só sessão do motor: para o turno, a sessão segue viva. 200 `{ interrompida, naFila }`; 409 nas outras |
 | `POST /api/sessions/:id/close`, `/remove` | `claude stop` / `claude rm`, só sessões em segundo plano. Ajuste `closeRemove`. Sessão do motor: `close` encerra (sem depender do ajuste); `remove` dá 409 |
@@ -250,17 +256,30 @@ recarrega sozinha, uma vez por versão.
 
 ## Projetos e log-job
 
-A visão Projetos (menu e barra do celular) lista os projetos por cliente; `#/projeto/<nome>` abre a página de um
-projeto: sessões abertas nele (do painel e de fora), demandas abertas e as 20 concluídas mais novas, pastas por
-máquina e os últimos registros do log-job. O nome do quadro nos Quadros leva à página.
-
-- **Tabelas** (migração 4): `projeto (nome COLLATE NOCASE, cliente, escondido, criado_em, mudado_em)` e
-  `ligacao (sessao_id, demanda_id, maquina, titulo, ligada_em)`. A migração semeia `projeto` com as pastas vistas e
-  os projetos das demandas. Pasta vista nova também cria o projeto.
+A visão Projetos (menu e barra do celular) lista os projetos cadastrados por cliente, com Novo projeto e, no pé, a
+gaveta "Sem projeto"; `#/projeto/<nome>` abre a página de um projeto: sessões abertas nele (do painel e de fora),
+demandas abertas e as 20 concluídas mais novas, as pastas cadastradas e os últimos registros do log-job, com Editar.
+O nome do quadro nos Quadros e o detalhe da sessão ligada levam à página.
+
+- **Cadastro à mão** (PR 6): o painel não deduz mais os projetos. O formulário (Novo, Editar, "Criar projeto" e
+  "Ligar a…" da gaveta) grava nome, cliente, uma pasta por máquina, os repositórios de dentro e os apelidos
+  (`src/cadastro.js` valida; `src/cadastro-rotas.js` sugere as pastas e lê os repositórios).
+- **Tabelas**: `projeto (nome COLLATE NOCASE, cliente, escondido, criado_em, mudado_em)` e
+  `ligacao (sessao_id, demanda_id, maquina, titulo, ligada_em)` (migração 4); `projeto_pasta (projeto, maquina,
+  caminho)`, uma por máquina e única por (máquina, caminho), e `projeto_nome (nome, projeto, tipo)`, com `tipo`
+  `repositorio` ou `apelido` e o nome único entre todos os projetos (migração 5). As filhas seguem o projeto por
+  `ON UPDATE CASCADE` e `ON DELETE CASCADE`. A migração 5 apaga os projetos criados sozinhos pela 4; as demandas
+  guardam o nome em texto e voltam à página quando o projeto é cadastrado com ele.
+- **Em que projeto uma sessão cai** (`projetoDe`, `src/projetos.js`): pela pasta (a cadastrada daquela máquina ou
+  dentro dela, a mais longa vence), depois pelo nome (o do projeto, os repositórios e apelidos, e o nome de pasta que
+  é de um projeto só). O servidor guarda o cadastro em memória e o relê ao salvar; cada sessão ganha
+  `projetoCadastrado` no snapshot. A Nova demanda só oferece projetos cadastrados e só abre na pasta cadastrada; a
+  filha só numa sessão cuja pasta é de um projeto.
+- **`sem-projeto`** é reservado: não pode ser nome de projeto (é a rota da gaveta).
 - **log-job** (`src/log-job.js`): `GET /projects` e `GET /logs?project=<nome em minúsculas>&limit=20` com a chave no
-  cabeçalho `x-api-key`, tempo-limite de 5 s e cache de 60 s dos registros. Ao subir e a cada hora o painel traz os
-  projetos de lá: projeto novo entra com o cliente; projeto que já existia só ganha o cliente se está vazio e você não
-  o escolheu (`mudado_em` nulo).
+  cabeçalho `x-api-key`, tempo-limite de 5 s, cache de 60 s dos registros e de 10 min da lista de projetos (a falha
+  não fica guardada). Ele não cria mais projeto nem cliente: a sincronização de hora em hora saiu; a lista dele só
+  alimenta a gaveta e os clientes sugeridos no Novo projeto.
 - **Configuração**: `LOG_JOB_URL` e `LOG_JOB_API_KEY` vêm do ambiente do serviço. O instalador do Mac as lê do
   ambiente ou de `env` em `~/.claude/settings.json` e as grava no plist do launchd (`EnvironmentVariables`, arquivo
   em 600). Sem as duas, o instalador avisa e o painel funciona sem os registros. A chave nunca vai ao navegador, ao
PATCH
````

- [ ] **Step 2: A suíte inteira**

```bash
npm test
```

Esperado: PASSA (`# pass 1094`, `# fail 0`).

- [ ] **Step 3: Commit e PR**

```bash
git add GLOSSARY.md docs/tecnico.md docs/estudos/arquitetura-ferramenta-central.md
git commit -m "docs: projetos cadastrados à mão (termos, rotas, tabelas e arquitetura)"
git push -u origin feat/cadastro-projetos
```

Abra o PR com `gh pr create` (título `feat: projetos cadastrados à mão (PR 6)`), o resumo das tasks, os desvios da spec e o roteiro da Task 11 como plano de teste, sem linha de atribuição. Avise no PR que, ao atualizar o painel instalado, a lista de Projetos e a Nova demanda começam vazias até o primeiro cadastro (spec, Riscos).

---

## Revisão do plano

- **Cobertura da spec:** 3.1 (Task 12), 3.2 (Task 2), 3.3 (Task 3; ligada na Task 5), 3.4 (Tasks 1 e 6, desvios 1 e 2), 3.5 (Tasks 5 e 10), 3.6 (Task 1), 3.7 (Tasks 3, 5 e 9), 3.8 (Tasks 5 e 9), 3.9 (Tasks 8 a 10), 3.10 (Task 12). Critérios: 1 (Tasks 2, 10 e 11), 2 (Task 3, teste da gaveta), 3 e 4 (Tasks 1 e 6, e Task 11), 5 (Task 5, `projetoDe`; Task 9, os links; Task 11), 6 (Tasks 3 e 5; Task 11), 7 (Tasks 1 e 2; Task 11), 8 (Tasks 2 e 5; Task 11), 9 (Task 6, teste com o runner falso; Task 11), 10 (Task 5, `test/actions.test.js` e `test/projetos-rotas.test.js`; Tasks 10 e 11), 11 (Tasks 2 e 5; Task 11), 12 (Tasks 5 e 6).
- **Sem lacunas:** cada passo de código é um `git apply` conferido aplicando o plano, na ordem, numa cópia da `main`; os "Esperado" saíram de lá, e o último passo é o código conferido no Chrome. Conferido no Chrome ao escrever o plano, num painel de teste: a lista com Novo projeto e a gaveta, "Criar projeto" pela gaveta (pasta não encontrada, sem resposta, pasta encontrada com 2 repositórios, apelido), salvar, a página com Editar e os registros, renomear só a grafia (a rota segue), Apagar (volta para a lista e o nome volta para a gaveta), "Ligar a…" (o apelido gravado), a Nova demanda com o aviso logo abaixo do Projeto, "Cadastrar a pasta" por cima dela (sugestões, ↓ e Enter) e a volta com o projeto marcado, e "Cadastre seu primeiro projeto", sem erro no console. Os registros do log-job de verdade apareceram na página (só leitura). Não foram conferidos ao escrever o plano: o celular a 375 px (a janela do Chrome não encolheu), as pastas reais do pagamento e da intranet no formulário (os repositórios e os dois worktrees delas foram vistos no shell, e o `lerDoMac` com worktree tem teste), abrir uma sessão pela Nova demanda num projeto cadastrado, o apelido `oabrj-intranet` com o log-job de verdade e a demanda antiga com uma cópia do banco de verdade (Task 11, Steps 3.3, 4, 7, 8 e 9).
- **Nomes consistentes:** `cadastroDoProjeto`, `caminhoValido`, `normalizar`, `pastaUtil`, `pastasDoClaudeJson`, `scriptDaPasta`, `pastaDaSaida`, `SEM_PROJETO`, `cadastro()`, `salvarProjeto`, `apagarProjeto`, `projetoDe`, `projetoPelaPasta`, `projetosDaEscolha`, `nomesDoProjeto`, `gavetaSemProjeto`, `projetoCadastrado`, `aoMudarCadastro`, `createCadastroRoutes`, `lerDoMac`, `createProjetoForm` (`abrir`, `ligar`), `estadoDaPasta`, `clientesConhecidos`, `comApelido`, `resumoDaGaveta`, `avisoDaGaveta`, `clienteDaGaveta`, `projetoDaGaveta` e `avisoSemPasta` são os mesmos em todas as tasks.
- **Segurança:** as rotas novas pedem o token só no cabeçalho; as de `/api/cadastro` e as que mudam algo pedem o Ajuste Abrir sessões; a máquina tem de ser da escolha; o caminho só chega ao `ssh` validado (absoluto, sem `..` antes de normalizar, sem caractere de shell) e entre aspas, e o texto da busca nunca entra num script; no Mac, nada de shell; a chave do log-job continua só no ambiente do serviço; o DOM só com `textContent`.
