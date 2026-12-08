# Spec — PR 5: autocomplete de skills e comandos

Status: **revisada (duas rodadas), para a sua aprovação** (08/12/2026). Origem: o estudo `autocomplete-skills.md` (mesmo PR) e o brainstorming de 08/12. Depende do que já está na `main` (PRs 1 a 4 e #90). O layout da lista precisa da sua validação no Claude Design antes do plano.

## 1. O que o PR entrega

1. **Lista de comandos por (máquina, pasta)**, sem mandar mensagem e sem hooks, com cache.
2. **Lista da sessão viva do motor**, tirada da própria sessão.
3. **Rota `GET /api/comandos`**, que só aceita pastas e máquinas conhecidas.
4. **Histórico**: o pedido `/nome args` aparece na conversa depois de recarregar.
5. **Autocomplete** nos campos de texto: a mensagem do detalhe (`#chat-text`), o pedido da Nova demanda (`#launch-prompt`) e o pedido da Livre que nasce de uma sessão de leitura (`#livre-pedido`).

Fora deste PR:
- os prompts de servidores MCP (nome com espaço e ` (MCP)` no fim): ficam fora da lista;
- separar as skills do projeto das do usuário no selo e na ordem;
- os comandos que plugins registram por hook na lista da Nova demanda;
- autocomplete de `@arquivo`;
- mandar o comando em dois turnos nos modos de leitura;
- qualquer mudança no `wrapMessage` ou no hook das sessões de fora.

## 2. Decisões do brainstorming (08/12)

| Pergunta | Decisão |
|---|---|
| Modos Investigação e Análise: o 1º pedido leva a instrução na frente e o CLI não expande `/skill` | O modelo chama a skill pela ferramenta `Skill` (a trava já libera). Sem código novo. Da 2ª mensagem em diante o comando expande normal. |
| A lista da Nova demanda roda com os hooks dos plugins? | **Sem hooks** (`disableAllHooks`): 0,6 s no Mac, 4 s na vps-dev, sem efeito colateral. Os 4 comandos registrados por hook (`logjob`, `vigiar`, `desdobra`, `agents-info`) ficam fora até a sessão abrir. |
| Quais nativos entram | Só a lista liberada: `compact`, `context`, `usage`, `init`, `security-review`, `recap`. Um nativo novo fica fora até entrar na lista. |
| Sessões de fora (app, terminal) no Mac | Lista pela pasta, **sem nativos**, com a nota "o Claude chama a skill". |
| Quando buscar | A cada foco do campo e a cada troca de pasta ou de máquina na Nova demanda. O cache fica no servidor. |
| Selo de origem | `skill`, `plugin <x>` ou `nativo`, sem separar o projeto do usuário. |

## 3. Fatos conferidos antes da spec

- **SDK 0.3.337** (`sdk.d.ts`):
  - `Query.supportedCommands(): Promise<SlashCommand[]>` devolve `name`, `description`, `argumentHint`, `aliases?` e `builtin?`. Responde assim que o processo abre, sem mensagem.
  - O `commands_changed` substitui a lista, e "`supportedCommands()` tracks the latest push", então quem chama de novo recebe a lista nova.
  - `settings: { disableAllHooks: true }` desliga os hooks só daquele processo.
- **As provas do estudo**:
  - A listagem não cria transcript e não gasta tokens.
  - No Mac há 417 itens sem hooks e 422 com hooks. Na vps-dev, 528 e 530.
  - `/eco-teste banana azul` enviado pela fila do motor é expandido pelo CLI, e a resposta trouxe a palavra que só existia no corpo da skill.
  - `/context` roda local, com custo 0.
  - Com a instrução do modo na frente, o modelo chamou a `Skill` sozinho.
- **Motor** (`src/motor.js`, `iniciar`):
  - Abre `query()` com `cwd`, `pathToClaudeCodeExecutable`, `env: ambienteDoMotor(...)` (`PAINEL_MOTOR=1`) e, na VPS, `spawnClaudeCodeProcess: criarSpawnRemoto({ maquina, pasta, base: process.env, spawnar })` com `cwd: pastaLocal`.
  - As sessões abertas ficam em `vivas` (um `Map` de id para `{ q, … }`).
  - Uma sessão do motor pode estar Desligada: tem registro, mas não está em `vivas`.
- **Histórico** (`src/motor-eventos.js`, `textoDoPedido`): descarta todo texto que começa com `<`. O pedido `/x a` fica no transcript como `<command-message>x</command-message>\n<command-name>/x</command-name>\n<command-args>a</command-args>`, e por isso some depois de recarregar. O corpo da skill vem numa linha `isMeta`.
- **Pastas e máquinas válidas** (`POST /api/demandas`, `src/actions.js`):
  - A máquina precisa estar em `maquinas()`, as ids da escolha.
  - A pasta é conferida por `pedidoDeDemanda` (`src/demandas.js`) contra todas as pastas que o painel já viu naquela máquina (`pastasVistas()` filtrada pela máquina). Não é contra `knownProjects`, que tira os projetos escondidos e guarda só a última pasta de cada nome.
  - A pasta da filha é `projectRoot(parent.cwd)`, calculada só no servidor.
- **Motor desligado** (`src/ligar-motor.js`):
  - O SDK é carregado só dentro de `ligarMotor`, e o `query` não é devolvido.
  - Se o banco ou o SDK falham, o motor vira `MOTOR_DESLIGADO`, que só tem `disponivel`, `conhece`, `modo`, `seq`, `titulo`, `semear` e `fecharTudo`.
  - O `claudePath` pode ser nulo, e nesse caso `motor.disponivel()` é falso.
- **Sessões do motor** (`src/motor.js`):
  - `conhece(id)` é verdadeiro também para uma sessão encerrada.
  - Uma retomada em curso fica em `abrindo` (id para promessa) até o `iniciar` terminar.
  - `banco.sessao(id)` traz `maquina`, `cwd` e `encerradaEm`.
  - As máquinas com `ssh`, que o spawn remoto usa, vêm da Carga (`carga.maquinas`, `src/server.js`).
- **Descoberta** (`src/server.js`, `src/discover.js`): o `claude agents --json` roda a cada 60 s e adota toda sessão que o motor não conhece. A sonda do /usage escapa disso por `ignoreCwd`, uma pasta só dela. Um processo de listagem roda na pasta do projeto, então esse truque não serve para ele.
- **Token:** as rotas de tela usam `hasToken` (`src/server.js`), que lê o token só do cabeçalho.
- **Campos e teclado**:
  - `#chat-text`, `#launch-prompt` e `#livre-pedido` ficam em `public/index.html`.
  - Em `public/detail-chat.js`, o `keydown` manda a mensagem com Enter sem Shift.
  - Em `public/detail-chat.js`, uma sessão é remota quando `data.machine && !data.motor`, e aí não recebe mensagem.
  - Em sessão remota o `#chat-text` existe, mas fica desabilitado (`sync`, `public/detail-chat.js`).
  - `public/fechar-fora.js` (#90, na `main`): Esc e o toque fora não fecham um modal que tem texto em edição.
- **Busca com teclado que já existe** (`public/comando.js`):
  - `dobrar(texto)` tira os acentos e põe tudo em minúsculas. Não é exportado.
  - `teclaDoComando` faz ↑/↓ com volta.
  - Em `public/comando-janela.js`, a lista usa `mousedown` para escolher sem tirar o foco do campo.
- **Nova demanda:** em `public/session-actions.js`, a troca de projeto chama `carregarEscolha`, e a máquina e a pasta vêm do cartão escolhido (`escolhida.pasta`).

## 4. Desenho

### 4.1 Lista por (máquina, pasta) — `src/comandos.js` (novo)

`createComandos({ query, claudePath, pastaLocal, maquinaPorId, spawnar, agora, log })` devolve `{ listar, normalizar, listando }`.

- **De onde vem cada dependência:**
  - `ligarMotor` passa a devolver também o `query` que carregou: `{ banco, motor, query }`, com `query: null` quando o motor desliga.
  - O `server.js` cria `comandos` só quando há `query` e `claudePath`. Sem eles, `comandos` é `null` e a rota responde `{ itens: [] }`.
  - `maquinaPorId(id)` vem de `carga.maquinas`, que tem o `ssh`, e o Mac é `null`, como no motor.

- **`listar({ maquina, pasta })`**:
  - Abre `query()` com um `prompt` que nunca solta mensagem, `settings: { disableAllHooks: true }`, `env: ambienteDoMotor(process.env, …)` e um `sessionId` novo (`randomUUID()`). Na VPS usa o mesmo `criarSpawnRemoto` do motor, com `cwd: pastaLocal`.
  - O `sessionId` entra num conjunto ao abrir o processo e só sai 2 × `DISCOVER_EVERY_MS` depois do `close()`. Um `claude agents` que fotografou a listagem pouco antes de ela fechar ainda é filtrado. `listando(id)` responde se um id está no conjunto, e a descoberta passa a filtrar também `!comandos?.listando(f.sessionId)`. Assim uma listagem não vira um cartão de fora.
  - Chama `await q.supportedCommands()` e depois `q.close()`, também quando dá erro.
  - O tempo-limite é de 15 s. Esgotado, fecha o processo e falha com `tempo esgotado`.
- **Cache:** a chave é `máquina + pasta`, a validade é de 10 min, e há uma busca em andamento por chave. Quem pede a mesma chave durante uma busca recebe a mesma promessa. Uma busca que falha não fica no cache.
- **`normalizar(lista, { nativos })`** é pura e devolve `[{ nome, descricao, dica, origem }]`:
  - A `descricao` é cortada em 300 caracteres, com `…` no fim quando corta. A linha da lista corta de novo pelo CSS, e o item marcado mostra até 3 linhas.
  - Um nome com espaço (os prompts de MCP, ` (MCP)` no fim) sai da lista.
  - A `origem` é `nativo` quando `builtin`, `plugin <x>` quando o nome é `x:y`, e `skill` nos outros casos.
  - Um nativo fora de `NATIVOS_LIBERADOS = ['compact', 'context', 'usage', 'init', 'security-review', 'recap']` sai da lista. Com `nativos: false` (sessões de fora), saem todos os nativos.
  - A ordem é skill, depois plugin, depois nativo, e por nome dentro de cada grupo.
- O log do servidor registra a falha (motivo curto, sem o ambiente).

### 4.2 Lista da sessão do motor — `src/motor.js`

`fonteDeComandos(id)` diz de onde vem a lista de uma sessão do motor, sem abrir processo:

- **Viva:** `{ itens }`, de `viva.q.supportedCommands()` com um limite de 5 s. O `comLimite` resolve `null` quando o tempo esgota, então o `fonteDeComandos` transforma esse `null`, e também uma rejeição, num erro.
- **Retomada em curso** (em `abrindo`): espera a promessa por até 5 s. Se ela termina a tempo, responde como viva. Se o tempo esgota ou a retomada falha, lança um erro. A tela tenta de novo no próximo foco.
- **Desligada** (tem registro, não está viva nem abrindo, e não está encerrada): `{ maquina, pasta }`, com `banco.sessao(id).maquina` e `cwd`.
- **Encerrada ou desconhecida:** `null`.

`MOTOR_DESLIGADO` ganha `fonteDeComandos: async () => null`.

### 4.3 Rota — `GET /api/comandos` (`src/comandos-rotas.js`, novo)

As dependências são `{ comandos, motor, store, maquinas, pastasVistas, projectRoot, hasToken, log }`. Toda chamada exige `hasToken`; sem ele, 401. Com `comandos` nulo (motor desligado), a resposta é `{ itens: [] }`. Há duas formas:

- **`?sessao=<id>`**: se `motor.conhece(id)`, a rota usa `motor.fonteDeComandos(id)`:
  - `{ itens }`: normaliza, com nativos.
  - Se lança (tempo esgotado ou falha): 502 com `{ erro }`.
  - `{ maquina, pasta }`: `listar` com essa máquina e pasta, com nativos.
  - `null` (encerrada): `{ itens: [] }`.

  Se o motor não conhece a sessão, a rota olha `store.get(id)`:
  - **De fora no Mac** (`machine` nulo): `listar({ maquina: mac, pasta: cwd })`, sem nativos, com `chamaOClaude: true`.
  - **De fora em outra máquina:** `{ itens: [] }`. A tela não chega a pedir, porque o campo fica desabilitado, mas a rota responde assim mesmo.
  - **Sem sessão:** 404.
- **`?mae=<id>`** (a filha da Nova demanda): a mesma conferência do `POST /api/demandas`. A mãe precisa existir no store e não pode ser uma sessão de fora remota; senão, 404. A rota lista com `maquina: mae.machine ?? MAC_ID` e `pasta: projectRoot(mae.cwd)`, com nativos, porque a filha é uma sessão do motor, mesmo quando a mãe é de fora ou está numa worktree.
- **`?maquina=&pasta=`** (Nova demanda): valida como o `POST /api/demandas`, com a máquina em `maquinas()` e a pasta entre as `pastasVistas()` daquela máquina. Senão, 400 sem abrir processo.

A resposta é `{ itens, chamaOClaude? }`. Se a busca falhar, a resposta é 502 com `{ erro }`.

### 4.4 Histórico — `src/motor-eventos.js`

Antes de descartar o texto que começa com `<`, `textoDoPedido` reconhece `<command-name>/x</command-name>` (e `<command-args>a</command-args>`, quando existe) e devolve `/x a`. Os outros textos com `<` continuam fora, assim como a linha `isMeta` com o corpo da skill.

### 4.5 Autocomplete — `public/comandos.js` (puro) e `public/comandos-view.js` (DOM)

**Lógica pura** (`public/comandos.js`, testada):

- `tokenNoCursor(texto, cursor)` devolve `{ inicio, fim, busca }`, ou `null`. Só há token quando a `/` é o primeiro caractere do campo e o cursor está no nome, antes de qualquer espaço. O CLI só expande uma mensagem que começa pelo comando, e só nesse caso grava o `<command-name>` que o histórico lê. Por isso a lista não oferece `/` no meio do texto.
- `filtrar(itens, busca)`:
  - Não diferencia maiúsculas nem acentos. Reusa o `dobrar` de `public/comando.js`, que passa a ser exportado.
  - A ordem é: começo do nome, depois começo de um trecho (depois de `:` ou `-`), depois qualquer parte do nome, por último a descrição. Dentro do mesmo nível, vale a ordem do servidor.
  - Devolve no máximo 50 itens.
- `completar(texto, token, item)` devolve `{ texto, cursor }`, trocando o token por `/nome ` com o cursor depois do espaço.
- As setas reusam a conta com volta de `teclaDoComando`: a conta sai para um `moverNaLista(indice, total, passo)` exportado de `public/comando.js`, que os dois usam.

**Camada de DOM** (`public/comandos-view.js`): `ligarComandos(campo, { buscar, nota })`.

- **Teclado:**
  - ↑/↓ andam pela lista.
  - Enter e Tab completam. Enquanto a lista está aberta, o Enter não envia: o `keydown` da lista chama `preventDefault()`, e o `keydown` de envio do `detail-chat.js` (e o da Nova demanda, se houver) para quando `event.defaultPrevented`. Assim a ordem dos ouvintes não importa.
  - Esc fecha só a lista, sem apagar texto e sem fechar o modal.
  - Home e End ficam com o campo.
- **Mouse e toque:** um clique ou toque num item completa, e rolar a lista não seleciona. A escolha é no `mousedown`, sem tirar o foco do campo, como em `comando-janela.js`.
- **Itens:** `/nome` em fonte monoespaçada, o selo da origem e a descrição numa linha com reticências. O item marcado mostra a descrição inteira, até 3 linhas. Depois de completar, a `dica` aparece apagada logo após o nome até o dono digitar.
- **Acessibilidade:** o campo é `role="combobox"`, com `aria-expanded`, `aria-controls` e `aria-activedescendant`. A lista é `role="listbox"`, e cada item é `role="option"`. Um `aria-live="polite"` anuncia "12 comandos".
- **Celular:** a lista abre acima do campo, com itens de 44 px.
- **Busca:**
  - A tela pede a lista a cada `focus` do campo (no detalhe) e a cada troca de pasta ou de máquina (na Nova demanda). Quem segura o custo é o servidor: o cache de 10 min por pasta, e a própria sessão quando ela está viva. Assim, uma sessão que passa de Desligada a viva ganha a lista completa no próximo foco.
  - Uma falha não deixa lista na tela, e o próximo foco tenta de novo.
  - Uma resposta de uma chave que já não é a atual é ignorada.
  - Se o dono digita `/` antes de a lista chegar, aparece uma linha "Buscando skills do Mac…" ou "…da vps-dev…".
- **Nota:** quando a resposta traz `chamaOClaude`, o rodapé da lista mostra "o Claude chama a skill".

**Onde entra:**
- `detail-chat.js`: `?sessao=`. Em sessão remota o campo fica desabilitado, e a busca não acontece.
- `session-actions.js` (Nova demanda): `?maquina=&pasta=` do cartão escolhido. Na filha, usa `?mae=<id>` (4.3).
- O pedido da Livre: `?sessao=` da sessão de origem.

Na Nova demanda a busca começa assim que a máquina e a pasta estão escolhidas, com `?maquina=&pasta=`. Na filha, com `?mae=`.

### 4.6 Erros

A busca pode falhar por CLI velho, ssh fora do ar, tempo esgotado ou 400/502. Nesse caso a lista não abre, a linha "Buscando…" some e o campo funciona como hoje. Nenhum aviso aparece na tela; o motivo fica no log do servidor. Um comando digitado à mão, mesmo fora da lista, vai como hoje.

### 4.7 Telas (layout a validar no Claude Design)

São três quadros:
1. A mensagem do detalhe no largo, com a lista aberta, um item marcado com a descrição inteira e os três tipos de selo.
2. A Nova demanda com a linha "Buscando skills da vps-dev…".
3. O celular, com a lista acima do campo e do teclado.

Os três seguem os tokens de `public/tokens.css`. Estão no canvas [Layout — Autocomplete de skills e comandos (PR 5)](https://claude.ai/artifact/9augQtHg9pN7zDdUjZK9qK).

## 5. Critérios de aceite (verificáveis)

1. Com `query` falso, `normalizar` corta a descrição em 300 caracteres, tira os nomes com espaço, põe a origem certa, tira os nativos fora da lista liberada (e todos com `nativos: false`) e respeita a ordem.
2. `listar` passa `disableAllHooks`, `PAINEL_MOTOR=1`, um `sessionId` próprio e, na VPS, o spawn remoto. Também fecha o processo depois de listar e depois de um erro. `listando(id)` é verdadeiro enquanto o processo está aberto e até 2 × `DISCOVER_EVERY_MS` depois de fechar, e a descoberta não adota esse id.
3. Duas chamadas iguais ao mesmo tempo abrem um processo só. Dentro de 10 min, a segunda vem do cache. Uma falha não entra no cache. Com 15 s esgotados, `listar` falha e fecha o processo.
4. A rota:
   - responde 400 a uma pasta que nunca foi vista naquela máquina, ou a uma máquina fora da escolha, sem chamar `query`;
   - responde 404 a uma sessão desconhecida;
   - responde `{ itens: [] }` a uma sessão de fora remota, a uma sessão encerrada e com o motor desligado;
   - tira a lista de uma sessão viva de `supportedCommands()`, sem abrir processo;
   - espera a retomada de uma sessão que está abrindo, sem abrir um segundo processo, e responde 502 se a retomada passa de 5 s;
   - responde 502 quando a sessão viva não responde em 5 s;
   - com `?mae=` de uma mãe de fora no Mac numa worktree, lista a raiz do repositório com nativos e sem `chamaOClaude`;
   - lista uma sessão Desligada pela máquina e pela pasta dela;
   - entrega a lista de uma sessão de fora no Mac sem nativos e com `chamaOClaude`;
   - responde 401 sem token.
5. `itensDoHistorico` mostra `/x a` para o pedido de comando e continua escondendo os lembretes e a linha `isMeta`.
6. `tokenNoCursor`, `filtrar`, `completar` e `moverNaLista` cobrem: `/` no começo do campo (com token) e no meio do texto (sem token), o cursor depois do espaço (sem token), acento, a ordem de casamento e a volta na lista.
7. No detalhe, com a lista aberta, o Enter completa e não envia, qualquer que seja a ordem dos ouvintes.
8. **Prova no Chrome**, numa pasta de teste com a skill `eco-teste`:
   - Uma sessão Haiku pelo motor no Mac e outra na vps-dev. Em cada uma, digitar `/eco` mostra a skill, o Enter completa sem enviar, e o envio volta com a palavra do corpo da skill.
   - Depois de recarregar, o pedido aparece como `/eco-teste …`.
   - Na Nova demanda, a lista chega ao trocar de pasta.
   - O teclado funciona (↑/↓, Esc sem fechar o modal) e o celular foi conferido pelo emulador.

## 6. Riscos

1. **Processo por pasta:** cada pasta escolhida abre um `claude` sem hooks (0,6 s no Mac, 4 s na VPS). A validação de pasta e máquina e a busca única por chave limitam o custo.
2. **Tempo na VPS:** o motor já viu a VPS passar de 30 s para abrir sob carga, e por isso usa 90 s. O `listar` desiste em 15 s, então sob carga a lista pode faltar. A falha é calada, e a próxima tentativa (novo foco ou nova pasta) busca de novo.
3. **CLI velho numa VPS:** se não houver `supportedCommands` ou `disableAllHooks`, a busca falha calada e o campo fica sem autocomplete.
4. **Modos de leitura:** no 1º pedido, a skill depende de o modelo chamar a `Skill`. Um nativo nesse pedido vira texto.
5. **Sessões de fora:** a lista pela pasta é uma aproximação. Skills com `disable-model-invocation` aparecem, mas o Claude não consegue chamá-las.
6. **Tamanho:** mais de 500 itens na VPS. Com a descrição cortada em 300 e gzip, são poucas dezenas de KB por pasta, uma vez a cada 10 min.

## Não verificado

- Se `disableAllHooks` em `settings` também desliga os hooks de um plugin gerenciado pela organização. No Mac e na vps-dev não há nenhum.
- O comportamento da lista com um CLI anterior à 2.1.326.
- Se o `claude agents --json` chega a listar um processo de listagem, que não manda mensagem. O filtro por `listando` cobre os dois casos.
- Se o `getSessionMessages` do Mac já tira as linhas `isMeta`. O código minificado do SDK indica que sim, e na VPS o `mensagensDoJsonl` já as tira.
