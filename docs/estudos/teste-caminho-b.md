# Teste do caminho B: conversa ao vivo com o Claude Code pelo plano

06/12/2026, Claude Code 2.1.332, modelo Haiku, sessões descartáveis no scratchpad, sem as configurações do usuário (`settingSources: ['project']`: sem hooks, plugins e skills). Dois testes:

1. **CLI direta**: `claude -p --input-format stream-json --output-format stream-json` + `--permission-prompt-tool` apontando para um MCP mínimo do "painel".
2. **Agent SDK** (`@anthropic-ai/claude-agent-sdk` 0.3.337) com `pathToClaudeCodeExecutable` no `claude` instalado e `canUseTool`, como o Orca faz.

## Resultado

| Teste | CLI direta | SDK |
|---|---|---|
| Vários turnos no mesmo processo | ✅ | ✅ |
| Aprovar e negar ferramenta pelo painel | ✅ (via MCP) | ✅ (`canUseTool`, sem MCP) |
| Responder AskUserQuestion pelo painel | ✅ | ✅ (`updatedInput.answers`) |
| Mensagem durante o trabalho | ✅ entra no mesmo turno | não repetido |
| Interromper só o turno | não testado | ✅ `interrupt()`: parou na hora, o comando em segundo plano também; a sessão seguiu |
| Trocar modelo no meio | não testado | ✅ `setModel('sonnet')` e de volta para Haiku |
| /compact | não testado | ✅ mensagem `/compact` → `status: compacting` → `compact_boundary`; lembrou do começo depois |
| Retomar depois de fechar | ✅ `--resume`, mesmo id | ✅ `resume`, mesmo id |
| Copiar a conversa (fork) | — | ✅ `forkSession()` |
| Listar sessões de uma pasta | — | ✅ `listSessions({dir})`: título, primeiro pedido, tamanho, data |
| Usou o plano | ✅ `apiKeySource: none` | ✅ `apiKeySource: none`; `accountInfo()` mostra o plano e provedor `firstParty` |

## O que veio de brinde

- **Estado da sessão no stream** (`CLAUDE_CODE_EMIT_SESSION_STATE_EVENTS=1`): `running`, `requires_action` (esperando aprovação ou resposta), `idle`. É o cartão do painel pronto.
- **Resumo de cada turno** (`post_turn_summary`): situação, uma frase do que foi feito e se precisa de ação.
- **Cota** (`rate_limit_event`): janela, quando renova, se está dentro do limite.
- **Uso do contexto** (`getContextUsage()`): tokens por categoria (instruções, ferramentas, conversa).
- **Modelos disponíveis** (`supportedModels()`).

## Lição de custo

- O primeiro turno de uma sessão carrega ~32 mil tokens de instruções e ferramentas; os seguintes leem quase tudo do cache.
- **Trocar de modelo no meio custa caro**: o turno em Sonnet logo após a troca foi estimado em ~US$ 0,23, contra ~US$ 0,001 de um turno em Haiku com cache. O modelo novo não tem o cache do anterior e regrava todo o contexto. Melhor escolher o modelo ao abrir a sessão, e trocar só quando valer.
- O teste inteiro pelo SDK foi estimado em ~US$ 0,26 de preço de API, quase tudo da troca para Sonnet. Pelo plano isso é cota, não dinheiro.

## Na VPS, pelo ssh

Mesmo teste do SDK, com o Mac conduzindo o `claude` da vps-dev (2.1.326, já logado). O `pathToClaudeCodeExecutable` aponta para um script de ~10 linhas que repassa os argumentos e as variáveis `CLAUDE_CODE_*` e roda `ssh vps-dev 'cd <pasta> && exec env -u ANTHROPIC_API_KEY … claude …'`. O stream-json passa pelo stdin/stdout do ssh.

| Passo | Resultado |
|---|---|
| Rodou na VPS | ✅ `hostname` = vps-dev, cwd na pasta de lá |
| Plano | ✅ `apiKeySource: none`, provedor `firstParty` |
| Pergunta ao dono (AskUserQuestion) | ✅ respondida pelo `canUseTool` no Mac |
| Negar pelo painel | ✅ |
| Interromper | ✅ parou o laço de 30 s em ~7 s; nenhum processo sobrou na VPS |
| Fechar e retomar | ✅ mesmo id, lembrou da cor e da máquina |
| Estado no stream | ✅ running / requires_action / idle |

- O ssh soma ~1,5 s para abrir a sessão; os turnos seguintes não sentem.
- A pasta vai relativa ao home (`tmp/…`): o `~` com aspas não expande do outro lado.
- O transcript fica na VPS (`~/.claude/projects/` de lá): o histórico do painel tem de ler as duas máquinas.
- Custo do teste: ~US$ 0,02 de preço de API, em Haiku.

## Não coberto

- As configurações do usuário (hooks, plugins, skills) ficaram de fora; com elas, o primeiro turno fica mais caro.
- A zona cinza dos termos do SDK com login do plano continua (ver `orca.md`).
- Scripts e logs: `scratchpad/teste-b/` (CLI) e `scratchpad/teste-sdk/` (SDK) da sessão de 06/12/2026; descartáveis.
