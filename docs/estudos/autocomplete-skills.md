# Estudo: autocomplete de skills e comandos (`/…`) no painel

07/12/2026, Claude Code 2.1.332 no Mac e 2.1.326 na vps-dev, `@anthropic-ai/claude-agent-sdk` 0.3.337, modelo Haiku. Sessões de teste numa pasta descartável do scratchpad, com uma skill de projeto feita para o teste (`.claude/skills/eco-teste`). Nada em `public/` nem em `src/` foi alterado. Os scripts de prova estão no fim.

**Resposta curta:** dá, e com pouco código. O SDK entrega a lista pronta (nome, descrição e dica de argumentos), já filtrada pelas mesmas regras do terminal. Mandar `/skill args` pelo motor roda a skill de verdade. Os limites são três: a lista antes de a sessão existir custa um processo do `claude` (0,6 s no Mac e 4 s na VPS, sem tokens); nos modos de leitura o prefixo da instrução impede o CLI de expandir o comando; e as sessões de fora só recebem texto por hook.

## 1. De onde vem a lista

### O que o SDK expõe

| Fonte | O que traz | Quando |
|---|---|---|
| `Query.supportedCommands()` | `SlashCommand[]`: `name`, `description`, `argumentHint`, `aliases?`, `builtin?` | assim que o processo abre, **sem mandar mensagem** |
| `Query.initializationResult()` | `commands` (os mesmos `SlashCommand[]`), `agents`, `models`, `account`… | idem |
| mensagem `system/init` | `slash_commands: string[]` e `skills: string[]` (**só os nomes**), `plugins`, `terminal_slash_commands` | no começo de cada turno |
| mensagem `system/commands_changed` | a lista inteira de novo (`SlashCommand[]`) | quando a lista muda no meio da sessão (skill achada numa subpasta, MCP que conectou depois) |
| `Query.reloadSkills()` / `reloadPlugins()` | relê o disco e devolve a lista nova | sob pedido |

O tipo, em `node_modules/@anthropic-ai/claude-agent-sdk/sdk.d.ts`:

```ts
export declare type SlashCommand = {
    name: string;          // sem a barra; plugin vem como "plugin:skill"
    description: string;   // termina com "(user)", "(project)" etc.
    argumentHint: string;  // "<texto>", "" quando a skill não declara
    aliases?: string[];
    builtin?: boolean;     // true = comando do próprio Claude Code
};
```

A `init` não serve para o autocomplete: tem só nomes e chega depois do primeiro pedido. A fonte é `supportedCommands()`.

### Prova (sessão real, Haiku, pasta de teste)

```
supportedCommands ms 3635 total 423
builtin 61 nao-builtin 362
eco-teste {"name":"eco-teste","description":"Skill de teste do estudo de autocomplete. ... (project)","argumentHint":"<texto>"}
com-plugin 320 ["codex:adversarial-review","codex:cancel"]
init ms 3906 slash_commands 423 skills 314 plugins 23 terminal doctor,send-to-project,color,focus,reload-plugins
init tem eco-teste? true true
```

Composição dos 423: 25 skills do usuário, 1 do projeto, 320 de plugins (`plugin:nome`), 61 do próprio Claude Code e 16 de outras origens (skills sincronizadas da conta, como `pdf` e `docx`, e comandos registrados por plugins de hook, como `logjob`, `vigiar` e `desdobra`). A descrição tem em média 238 caracteres e chega a 1.436; 60 itens têm `argumentHint`. O JSON inteiro pesa 150 KB.

### Comparação com o disco

| Lugar | No disco | Na lista do SDK |
|---|---|---|
| `~/.claude/skills` | 49 pastas | 25 skills `(user)` |
| `.claude/skills` do projeto | 1 | 1 |
| `~/.claude/commands` | 0 | 0 |
| plugins | 15 instalados, 13 ligados no `enabledPlugins` | 320 itens |

As 24 pastas que faltam: 4 sem `SKILL.md` (`.trash`, `learned`, `synced`, `oab-servidores-workspace`) e 20 desligadas em `skillOverrides` no `~/.claude/settings.json` (só li os nomes das chaves). Para ler o disco, o painel teria de refazer a resolução do Claude Code: `skillOverrides`, `enabledPlugins` nos três níveis de settings, settings gerenciados, skills sincronizadas da conta, prompts de MCP e os comandos nativos. Errar essa conta mostra skill desligada e esconde a que existe. **Ler o disco não compensa**: o SDK já faz essa conta, e certa.

## 2. Antes de a sessão existir (Nova demanda)

Dá para abrir o `claude` na pasta e na máquina escolhidas, pedir `supportedCommands()` e fechar, **sem mandar mensagem nenhuma**. É o mesmo caminho do motor: `query()` com `cwd` no Mac e `spawnClaudeCodeProcess: criarSpawnRemoto(...)` na VPS (`src/remoto.js`). Sem mensagem não há chamada ao modelo, então não há tokens, e nenhum transcript é gravado (5 arquivos antes, 5 depois).

### Custo medido

| Máquina | Com hooks | Com `settings: { disableAllHooks: true }` |
|---|---|---|
| Mac (pasta de teste) | 2,3 a 2,7 s, 422 itens | **0,6 a 0,8 s**, 417 itens |
| Mac (este repositório) | 2,5 s, 421 itens | — |
| vps-dev (`/home/dev/projects/bancada`) | 5,5 a 7,5 s, 530 itens | **3,9 a 4,2 s**, 528 itens |

**Achado importante: o processo que só lista roda os hooks de `SessionStart`.** Sem mensagem nenhuma, com `includeHookEvents`, vieram 6 `hook_started` e 5 `hook_response` de `SessionStart:startup`. Os hooks do painel saem na hora com `PAINEL_MOTOR=1` (`hooks/enviar-evento.sh`, `esperar-mensagem.sh` e `permissao.sh`), mas os de outros plugins rodariam a cada listagem, com os efeitos colaterais deles. Os hooks também são a maior parte do tempo no Mac.

Com `disableAllHooks` nenhum hook roda, mas somem os comandos que plugins registram por hook (`desdobra`, `vigiar`, `logjob`, `agents-info`). O prompt do MCP (`exa:web_search_help (MCP)`) chega 1 s depois, num `commands_changed`.

Conclusão: na Nova demanda, listar **sem hooks** (rápido e sem efeito colateral) e aceitar a falta desses 4. Quando a sessão abre, a lista dela (`viva.q.supportedCommands()`, com hooks) substitui a provisória. Guardar em cache por `(máquina, pasta)` com validade curta; listar quando a pasta é escolhida, não quando se digita `/`.

## 3. Sessões de fora do painel (app e terminal)

- **O SDK não se pendura num processo que não abriu.** Não existe `supportedCommands()` para uma sessão do app.
- **Aproximação boa: listar pela pasta e pela máquina da sessão.** A lista sai das mesmas settings, plugins e skills que a sessão vê. Ela diverge só no que a sessão ganhou ao abrir (`--plugin-dir`, `--add-dir`), no que foi instalado depois de ela abrir e nas skills de subpasta achadas no meio do trabalho.
- **O transcript tem a lista que o modelo viu**: um `attachment` `skill_listing` com `names`, `skillCount` e `content` (o texto com as descrições cortadas). Exemplo de uma sessão do app: `skillCount: 356`, `isInitial: true`. É formato interno e sem documentação, e não traz os comandos nativos. Não recomendo depender dele.
- **O que limita de verdade é a entrega, não a lista.** Para uma sessão de fora, o painel manda o texto pelo hook `hooks/esperar-mensagem.sh` (`asyncRewake`), embrulhado por `wrapMessage` (`src/chat.js`) como lembrete do sistema. O CLI não expande `/nome` nesse caminho. Quem decide é o modelo, que pode chamar a ferramenta `Skill` (como na prova 4b abaixo). Então só funcionam as skills que o modelo pode chamar: comandos nativos (`/compact`, `/context`) não rodam, nem skills com `disable-model-invocation`. Sessões de outra máquina não recebem mensagens do painel (`NOTES.remote` em `public/detail-chat.js`).

Proposta: nas sessões de fora do Mac, o autocomplete lista pela pasta, **sem os comandos nativos**, e com uma nota curta dizendo que quem vai chamar a skill é o Claude. Nas remotas o campo nem aparece, então lá não há o que fazer.

## 4. O que acontece ao mandar `/nome-da-skill args` pelo motor

Para não confundir com o modelo imitando a descrição (isso aconteceu na primeira tentativa), a skill final tem uma palavra secreta que só existe no corpo dela:

```markdown
---
name: eco-teste
description: Skill de teste do estudo de autocomplete.
argument-hint: <texto>
---
Responda exatamente `GIRASSOL-7731: $ARGUMENTS` e nada mais.
```

**4a. Mensagem pura `/eco-teste banana azul`** (Livre, ou qualquer pedido sem prefixo): **roda**, expandida pelo próprio CLI, sem ferramenta.

```
assistant [{"type":"text","text":"GIRASSOL-7731: banana azul"}]
result success "GIRASSOL-7731: banana azul" custo 0.0104
```

No transcript ficam duas linhas: o pedido vira marcação e o corpo da skill entra como mensagem `isMeta`:

```
user       "<command-message>eco-teste</command-message>\n<command-name>/eco-teste</command-name>\n<command-args>banana azul</command-args>"
user meta  [{"type":"text","text":"Base directory for this skill: …/eco-teste\n\nResponda exatamente `GIRASSOL-7731: banana azul` e nada mais.\n"}]
```

**4b. Com a instrução do modo na frente** (`[Instrução do modo Investigação]…[Fim da instrução]\n\n/eco-teste banana azul`, como `primeiroPedido` em `src/modos.js` monta): o CLI **não expande** (a mensagem não começa com `/`). O Haiku viu o pedido e chamou a ferramenta `Skill` sozinho:

```
assistant [{"type":"tool_use","name":"Skill","input":{"skill":"eco-teste","args":"banana azul"}}]
user      [{"type":"tool_result","content":"Launching skill: eco-teste"}]
assistant [{"type":"text","text":"GIRASSOL-7731: banana azul"}]
```

Funciona, mas depende do modelo decidir. `Skill` está na lista de leitura (`src/trava-leitura.js`, linha 12), então a trava não atrapalha. Comandos nativos e skills com `disable-model-invocation` não passam por esse caminho.

**4c. Comando nativo `/context`**: roda localmente, com **custo 0**. A saída volta como texto do assistente (`## Context Usage …`).

### Duas consequências no motor de hoje

1. **O pedido some do histórico.** Ao vivo a conversa mostra `/eco-teste banana azul` (o `mandar` anota o texto). Depois de recarregar, `textoDoPedido` em `src/motor-eventos.js` descarta todo texto que começa com `<`, e o pedido vira `<command-message>…`. Correção pequena: reconhecer `<command-name>` e `<command-args>` e mostrar `/nome args` como item "você".
2. **Primeiro pedido nos modos de leitura e troca de modo**: o comando vai embutido e cai no caminho 4b. Há três saídas: aceitar (o modelo chama `Skill`); mandar a instrução numa mensagem e o `/comando` na seguinte (dois turnos, mais custo); ou, quando o pedido começa com `/`, pôr a instrução depois do comando. A terceira não serve, porque viraria argumento da skill. Decisão para o brainstorming. Minha sugestão é aceitar e avisar na lista.

Há também comandos nativos que mexem no que o painel controla: `/model` desencontra o modelo gravado na sessão, `/clear` zera a conversa, e `/exit` e `/config` são do terminal (`terminal_slash_commands`). O autocomplete deve oferecer só uma lista curta de nativos seguros (`/compact`, `/context`, `/usage`) e todas as skills e comandos que não são nativos.

## 5. Proposta de UX (curta)

- **Quando abre:** `/` no começo do campo, ou depois de espaço ou quebra de linha. A lista some quando o token tem espaço (aí já são os argumentos), e a dica de argumentos (`argumentHint`) aparece como placeholder fantasma depois do nome.
- **Filtro:** sem diferenciar maiúsculas nem acentos, com o casamento no começo do nome primeiro, depois no começo de um trecho (`:` ou `-`), depois em qualquer parte do nome, por último na descrição. As do projeto primeiro, depois as do usuário, depois as de plugins. No máximo uns 50 itens desenhados.
- **Cada item:** `/nome` em monoespaçada, a origem num selo discreto (projeto, usuário, plugin `codex`, nativo) e a descrição numa linha cortada com reticências (o servidor corta em ~140 caracteres). O item marcado mostra a descrição inteira embaixo, até 3 linhas.
- **Teclado:** ↑/↓ andam (com volta), Enter e Tab completam `/nome ` e deixam o cursor para os argumentos. Enter não envia enquanto a lista está aberta. Esc fecha a lista sem apagar o texto (e não fecha o modal da Nova demanda). Home e End ficam com o campo.
- **Toque no celular:** a lista abre acima do teclado virtual, ancorada no campo, com itens de 44 px. Toque completa e rolar não seleciona.
- **Acessibilidade:** o campo é `role="combobox"` com `aria-expanded`, `aria-controls` e `aria-activedescendant`, a lista é `role="listbox"` e um `aria-live` anuncia "12 comandos".
- **Enquanto carrega** (a lista da pasta leva de 0,6 a 4 s): uma linha "Buscando skills da vps-dev…". Se falhar, a lista não aparece e o campo segue normal.
- **Sessões de fora:** sem nativos, com a nota "o Claude chama a skill". Nas remotas não há campo.

Uma peça de tela só, usada nos dois campos: a mensagem do detalhe (`public/detail-chat.js`) e o pedido da Nova demanda.

## 6. Esforço e riscos

### Esforço

| Peça | Onde | Tamanho |
|---|---|---|
| Lista por (máquina, pasta): abre, `supportedCommands()`, fecha; `disableAllHooks`, `PAINEL_MOTOR=1`, ssh pelo `criarSpawnRemoto`; cache com validade e uma busca por chave de cada vez; corta a descrição; filtra os nativos | `src/comandos.js` novo | ~100 linhas + testes |
| Lista da sessão viva: `viva.q.supportedCommands()` e `commands_changed` atualizando o cache | `src/motor.js` | ~20 linhas |
| Rota `GET /comandos?sessao=` ou `?maquina=&pasta=`, só com pasta da lista conhecida (a mesma regra de `pedidoDeDemanda`) e máquina da Carga | rotas | ~30 linhas |
| Pedido `/…` no histórico | `src/motor-eventos.js` | ~10 linhas |
| Autocomplete (lógica pura: gatilho, filtro, teclado) + camada de DOM, nos dois campos | `public/` novo | ~250 linhas + CSS + testes da parte pura |

Cabe num PR, com um plano de 5 ou 6 tarefas. A metade do servidor é pequena e com provas daqui. A da tela é a maior.

### Riscos

1. **Abrir sessão arbitrária por pasta**: a rota de lista dispara um `claude` na pasta pedida. Precisa aceitar só as pastas conhecidas e as máquinas da Carga, como a Nova demanda já faz, e limitar a uma busca em andamento por chave.
2. **Hooks no processo de lista**: sem `disableAllHooks`, cada listagem roda os `SessionStart` de todos os plugins. Com ele, somem os comandos que plugins registram por hook até a sessão abrir.
3. **Modos de leitura**: o comando no primeiro pedido e na troca não expande (4b). Vale decidir no brainstorming.
4. **Sessões de fora**: só skills que o modelo pode chamar. A lista pela pasta é uma aproximação.
5. **Versão do CLI**: `supportedCommands`, `commands_changed` e `disableAllHooks` em `settings` são da 2.1.33x. A VPS está na 2.1.326 e respondeu igual. Se uma VPS tiver um CLI velho, a lista falha calada e o campo segue sem autocomplete.
6. **Tamanho**: 150 KB crus para 423 itens. Com a descrição cortada em 140 caracteres e gzip fica em poucas dezenas de KB, uma vez por pasta.
7. **Nativos perigosos** (`/model`, `/clear`, os de terminal): ficam fora da lista. Se o dono digitar um na mão, ele vai como hoje.

## Recomendação

**Fazer**, em **um PR** com o ciclo de sempre (brainstorming → spec → layout → plano). No plano:

1. `src/comandos.js`: a lista por (máquina, pasta), sem hooks, com cache, corte e filtro dos nativos (testes com `query` falso, como no motor).
2. Motor: a lista da sessão viva e `commands_changed`.
3. Rota com a validação de pasta e máquina.
4. Histórico: `<command-name>` vira o pedido `/nome args`.
5. Tela: autocomplete puro e testado, mais a camada de DOM nos dois campos.
6. Prova no Chrome com uma sessão Haiku numa pasta de teste, no Mac e na vps-dev.

Para o brainstorming decidir: o comando nos modos de leitura (aceitar a ferramenta `Skill` ou mandar em dois turnos); se a Nova demanda lista com hooks (lista completa, 2,5 s, efeitos colaterais) ou sem (0,6 s, faltam os comandos registrados por hook); e quais nativos entram.

## Scripts de prova

Ficaram no scratchpad da sessão (`probe.mjs`, `lista.mjs`, `hooks.mjs`, `semhooks.mjs`). O essencial de cada um:

```js
// Lista sem mandar mensagem (Mac ou VPS pelo ssh do motor)
const q = query({ prompt: (async function* () { await new Promise(() => {}); })(), options: {
  cwd: ssh ? pastaLocal : pasta, pathToClaudeCodeExecutable: claude,
  settings: { disableAllHooks: true }, env: { ...process.env, PAINEL_MOTOR: '1' },
  ...(ssh && { spawnClaudeCodeProcess: criarSpawnRemoto({ maquina: { nome: ssh, ssh }, pasta, base: process.env }) }) } });
const comandos = await q.supportedCommands();
q.close();

// Skill pela mensagem: uma fila que solta { type: 'user', message: { role: 'user', content: '/eco-teste banana azul' } }
// depois de supportedCommands(), modelo 'haiku', canUseTool que permite tudo, e o laço lê até o 'result'.
```
