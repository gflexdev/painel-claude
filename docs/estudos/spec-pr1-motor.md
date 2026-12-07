# Spec — PR 1 da primeira entrega: base, demandas e motor de sessões

Status: **aprovada** (06/12/2026). Decisões de origem: `arquitetura-ferramenta-central.md` (seções 4.1, 4.10 e 9) e `orquestracao.md`. O layout das telas deste PR está na spec de layout (Claude Design) e precisa da sua validação antes de implementar.

## 1. O que o PR entrega

Abrir e conduzir uma sessão do Claude Code pelo painel, de ponta a ponta, no Mac:

1. **Nova demanda**: título, pasta do projeto, modelo e o primeiro pedido. O painel cria a demanda (modo **Livre**) e abre a sessão pelo SDK.
2. **A conversa ao vivo no detalhe**: seus pedidos, as respostas, as ferramentas usadas (resumidas), e os cartões de aprovação e de pergunta que já existem, agora alimentados pelo SDK.
3. **Mandar mensagem a qualquer momento**, **interromper o turno**, **encerrar** a sessão e **continuar** uma sessão parada (inclusive depois de o servidor reiniciar).
4. **Medição**: cada turno grava tokens, modelo e tempo no SQLite, ligado à sessão e à demanda.

Fora deste PR: VPS (PR 2), modos de só leitura e troca de modo (PR 3), página de projetos e log-job (PR 4), histórico com busca, esteira.

## 2. Fatos conferidos antes da spec

- O SDK (`@anthropic-ai/claude-agent-sdk` 0.3.337) carrega **todas** as fontes de configuração por padrão (`settingSources` omitido = usuário, projeto e local, como o CLI). As sessões do painel herdam hooks, plugins, skills e o modo `auto` do `~/.claude/settings.json` sem passar nada.
- Uma sessão do SDK **aparece no `claude agents --json`** (como `interactive`) e grava o transcript em `~/.claude/projects` (testado em 06/12). Sem cuidado, o painel a contaria duas vezes: pelos próprios hooks e pela descoberta.
- O SDK tem `getSessionMessages(id)` para ler a conversa de um transcript (documentado), além de `listSessions` e `resume`.
- O detalhe de hoje **não tem conversa**: mostra só o resumo do transcript (último pedido, passos, última resposta) e a caixa "Mensagem para a sessão". A lista de mensagens é tela nova.
- `node:sqlite` exige Node ≥ 22.13 sem flag (o Mac tem 22.20). Hoje o painel não tem nenhuma dependência npm, e o instalador copia sem `node_modules`.

## 3. Desenho

### 3.1 Dependência e instalação
- `@anthropic-ai/claude-agent-sdk` com **versão exata** no `package.json` e `package-lock.json`. Ele traz três dependências par que o npm instala sozinho (`@anthropic-ai/sdk`, `@modelcontextprotocol/sdk`, `zod`) e binários opcionais por plataforma (~390 MB) que **não** são usados, porque o motor aponta para o `claude` instalado.
- O instalador (`instalar.sh`, `scripts/empacotar.sh`) roda `npm ci --omit=dev --omit=optional` no destino. `engines.node` passa a `>=22.13`.
- ADR 0006: "Motor de sessões pelo Agent SDK e dados em SQLite". Consequências: as dependências acima, o Node fixado e o aviso de experimental do `node:sqlite` no log.

### 3.2 Banco (`src/banco.js`)
`node:sqlite` em `DATA_DIR/painel.db`, WAL, modo 0600, migrações por `PRAGMA user_version`. Fábrica `createBanco({ arquivo })`, com funções pequenas e testáveis.

| Tabela | Campos |
|---|---|
| `demanda` | `id` (uuid), `titulo`, `pasta`, `projeto`, `criada_em`, `concluida_em` |
| `sessao` | `id` (uuid escolhido pelo motor, ver 3.4), `demanda_id`, `modo` (`livre`), `maquina` (`mac`), `modelo`, `cwd`, `aberta_em`, `encerrada_em` |
| `turno` | `id`, `sessao_id`, `fim`, `duracao_ms`, `resultado` (subtype do `result`), o **acumulado** da sessão naquele `result` (`custo_api_usd`, `entrada`, `cache_lido`, `cache_gravado`, `saida`) e a **diferença** para o turno anterior da mesma sessão (as mesmas colunas com `_turno`) |
| `turno_modelo` | `turno_id`, `modelo`, o acumulado e a diferença por modelo (o `modelUsage` traz vários modelos: subagentes, compactação, classificador) |

**Medição certa**: o `result` traz `total_cost_usd` e `modelUsage` **acumulados** desde o começo da sessão (inclusive depois de um `resume`, que continua do total salvo no transcript). Por isso o banco grava o retrato acumulado e calcula o turno como a diferença para o anterior; no primeiro `result` depois de um `resume`, a base é o último acumulado gravado. Diferença negativa (um `/clear` zera a conta) conta como zeragem: o turno vale o próprio acumulado.

A conversa **não** é copiada para o banco: o transcript é a fonte (premissa "sem cópia"). Ao vivo, o motor guarda as mensagens recentes em memória; depois, `getSessionMessages`.

### 3.3 Demandas (`src/demandas.js`)
Puro: criar demanda e ligar sessão. O estado calculado completo (entregue, concluída) fica para os PRs 3 e 4, quando houver o que o dispare; aqui só "em andamento" e "sua vez".

### 3.4 Motor (`src/motor.js`)
Fábrica `createMotor({ query, claudePath, ambiente, permissions, store, banco, agora })`, com `query` injetável para testes. **Uma consulta por id**: a reabertura é serializada, então duas mensagens seguidas nunca abrem dois `resume`.

- **Id antes de abrir**: o motor gera o UUID e passa em `options.sessionId`. A linha do banco e a sessão no store nascem antes do processo, e não existe corrida com a descoberta nem com o `init`.
- **Abrir**: `query({ prompt: fila, options: { pathToClaudeCodeExecutable, cwd, model, sessionId, env, canUseTool } })` com uma fila de entrada assíncrona. Sem `settingSources`: o padrão carrega as configurações do usuário, do projeto e locais (hooks, plugins, skills, modo `auto`). O modo Livre roda **na pasta do projeto, sem worktree** (a worktree é da esteira, 4.6).
- **Ambiente**: o `env` do SDK **substitui** o ambiente inteiro, então ele é montado de uma cópia do `process.env` sem `ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN`, `CLAUDE_CODE_OAUTH_TOKEN`, `AWS_BEARER_TOKEN_BEDROCK`, `ANTHROPIC_BASE_URL`, `CLAUDE_CODE_USE_BEDROCK`, `CLAUDE_CODE_USE_VERTEX` e `CLAUDE_CODE_USE_FOUNDRY`, mais `CLAUDE_CODE_EMIT_SESSION_STATE_EVENTS=1` e `PAINEL_MOTOR=1`.
- **Garantia do plano**: logo depois do `init`, o motor exige `apiKeySource: none` **e** `accountInfo().apiProvider === 'firstParty'` (o bloco `env` do `settings.json` pode recolocar variáveis depois da limpeza). Qualquer outra coisa encerra a sessão na hora e mostra o erro. Nunca roda pela API.
- **Estado no painel**: cada mensagem do stream vira o evento equivalente de hook, com `session_id`, `cwd` e `transcript_path` (do `transcriptOf` que já existe), e entra por `store.ingest`: `SessionStart`, `UserPromptSubmit`, `PreToolUse`, `PostToolUse`, `Stop`, `SessionEnd` e **`PermissionRequest`** quando o `canUseTool` é chamado. É o `PermissionRequest` que põe a sessão em "esperando você", faz nascer o Aviso e acerta a ordem da grade. Grade, Filas, vigia e Avisos continuam iguais.
- **Aprovar e perguntar**: o `canUseTool` passa por um adaptador para o `permissions.wait`, que ganha **tempo-limite por chamada** (os hooks seguem com 570 s; o motor, sem limite, porque não há diálogo do Mac como plano B). O adaptador repassa o `options.signal`, inclui `agent_id` quando o pedido vem de subagente, sempre devolve `message` ao negar (o SDK exige) e transforma `null` (sinal abortado) em `{ behavior: 'deny', message }`: nenhum pedido fica travado. AskUserQuestion volta com `updatedInput.answers`.
- **Mensagem**: `enviar(id, texto)` põe na fila. No meio do turno ela pode entrar no mesmo turno ou abrir o turno seguinte (o SDK permite os dois).
- **Interromper**: `interrupt()`; a sessão continua viva. Mensagens ainda na fila (`still_queued`) seguem para o turno seguinte (o SDK não descarta), com um aviso na conversa.
- **Encerrar**: `close()`; um pedido pendente dessa sessão é resolvido como negado; grava `encerrada_em`. No desligamento do servidor (`shutdown`), o motor fecha todas as consultas antes do `flush`.
- **Desligada** (termo novo; "Parada" já é uma Situação no glossário, com outro sentido): sessão do banco sem `encerrada_em` e sem processo, porque o servidor reiniciou ou o processo caiu. Ao subir, o servidor põe cada uma no store com esse estado, imune à limpeza das 12 h. A próxima mensagem reabre com `resume` e o mesmo id.
- **Medição**: no `result`, grava o `turno` como em 3.2.
- **Erros**: `claude` não encontrado, processo que morre, falha de `resume`. Viram situação `error` na sessão, texto legível no detalhe e `logError` no log. Nada some em silêncio.

### 3.5 Não contar duas vezes
- O servidor ignora `/hook`, responde 204 a `/permission` e a `/chat/wait` para os ids do motor. Isso funciona mesmo com hooks antigos instalados.
- Os três hooks também saem logo no começo se `PAINEL_MOTOR` existir, para não fazer chamadas à toa; o instalador os reinstala.
- A descoberta já guarda por id e não duplica; ela só não pode adotar como "de fora" uma sessão que o motor conhece.

### 3.6 Rotas
| Rota | Muda |
|---|---|
| `POST /api/demandas` | nova: `{ titulo, pasta, modelo, pedido, vigiar }` → cria demanda + sessão. Pasta só de `knownProjects`, como hoje. Modelo de uma lista fixa: `opus`, `sonnet`, `haiku`. Atrás do Ajuste `launch` |
| `POST /api/sessions` (`claude --bg`) | **sai**, com `control.launch`, `linkLaunched` e o polling do id curto. O `canLaunch` de `GET /api/projects` passa a dizer se o motor está disponível (`claude` encontrado) |
| `POST /api/sessions/:id/message` | sessão do motor vai para `motor.enviar`; as de fora seguem pelo hook |
| `POST /api/sessions/:id/interrupt` | nova, só sessão do motor |
| `close` / `remove` | sessão do motor: `motor.encerrar`; `remove` não se aplica |
| `GET /api/sessions/:id` | sessão do motor ganha `conversa` (mensagens recentes), `demanda` e `medicao` |

### 3.7 Telas (layout a validar no Claude Design: https://claude.ai/artifact/1bHxDxThXmZtfoEkqPCnBy)
- **Nova demanda** no lugar de "Nova sessão": título, projeto, máquina (só Mac neste PR), modelo (Opus, Sonnet, Haiku; padrão Opus), primeiro pedido, Vigiar.
- **Detalhe de sessão do motor**: cabeçalho com a demanda, a situação, o modo e o modelo; a **conversa** (pedidos, respostas em markdown, ferramentas recolhidas numa linha); os cartões de pedido no fluxo da conversa; a caixa de mensagem; **Interromper** durante o turno; **Encerrar**; medição da sessão e do último turno; o estado **Desligada** com "mande uma mensagem para continuar".
- Sessões de fora continuam com o detalhe de hoje.
- Textos dos pedidos (`PEDIDOS`) sem a menção ao diálogo do Mac quando a sessão é do motor.

### 3.8 Documentação
`docs/tecnico.md` (seções Motor, Banco, API, Desenvolvimento, Abrir sessões), `GLOSSARY.md` (**Demanda**, **Modo**, **Livre**, **Sessão do motor**, **Desligada**), ADR 0006, README (requisito de Node).

## 4. Critérios de aceite (verificáveis)

1. `npm test` passa, com testes novos de banco (inclusive a diferença acumulada com `resume` e com zeragem), demandas, motor (`query` falso), adaptador de permissão, rotas e hooks.
2. Com o painel rodando, "Nova demanda" abre uma sessão Haiku numa pasta de teste. O `init` traz `apiKeySource: none`, o `accountInfo` traz `firstParty`, e a sessão aparece **uma vez** na grade.
3. Uma ferramenta pedida põe a sessão em "esperando você" (com Aviso, se vigiada) e aparece como cartão. Permitir e Negar funcionam, e uma AskUserQuestion respondida no painel chega ao Claude.
4. Uma mensagem no meio do turno chega ao Claude (no mesmo turno ou no seguinte). Interromper para o turno, a sessão segue viva, e a mensagem que estava na fila vai no turno seguinte, com um aviso na conversa (o SDK não descarta a fila).
5. Encerrar com um pedido pendente: o pedido some e a sessão fecha sem travar.
6. Reiniciar o servidor: a sessão aparece **Desligada** e uma mensagem a retoma com o mesmo id. Duas mensagens seguidas não abrem dois processos.
7. A soma dos turnos de uma sessão bate com o último acumulado do `result`, inclusive depois de um `resume`.
8. Uma sessão aberta no app ou no terminal continua funcionando como hoje (aprovação pelo hook, mensagem pelo asyncRewake).
9. Nenhuma das variáveis de credencial ou de provedor chega ao processo do `claude` (teste do ambiente montado), e a sessão é recusada quando o `accountInfo` não é `firstParty` (teste com `query` falso).

## 5. Riscos

- **Termos do SDK com o login do plano** (ver `orca.md`): mantido como risco aceito.
- **Atualização do SDK ou do CLI** muda eventos: versão exata e o teste do caminho B a cada atualização.
- **Servidor reiniciando** derruba o turno em andamento; a sessão volta com `resume`, o turno não.

## Não verificado

- O comportamento do `getSessionMessages` em transcripts com compactação.
- O sinal de aborto do `canUseTool` no `close()` e quais ferramentas o modo `auto` ainda manda ao `canUseTool`: lidos só nas tipagens; conferir no primeiro teste de ponta a ponta.

## Revisão

Revisada por um revisor separado em 06/12/2026 ("aprovar com ajustes"). Ajustes aplicados: medição por diferença do acumulado, adaptador de permissão sem travas, `PermissionRequest` sintetizado, garantia do plano pelo `accountInfo`, id escolhido antes de abrir, estado **Desligada**, instalação sem os binários opcionais, lista fixa de modelos, Livre sem worktree.
