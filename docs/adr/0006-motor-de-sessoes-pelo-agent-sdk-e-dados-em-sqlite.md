---
status: accepted
---

# Motor de sessões pelo Agent SDK e dados em SQLite

O painel passa a abrir e conduzir sessões do Claude Code (06/12/2026), em vez de só observar as que o app e o
terminal abrem. O caminho é o Agent SDK (`@anthropic-ai/claude-agent-sdk`) apontando para o `claude` instalado,
com o login do plano: o `query()` com fila de entrada deixa mandar mensagem a qualquer momento, interromper,
aprovar pelo `canUseTool` e retomar pelo id. O `claude --bg` não dava a conversa nem a aprovação sem o diálogo do
Mac. O motor nunca roda pela API: o ambiente do processo sai sem chaves, tokens, URL própria nem provedor de
nuvem (`VARIAVEIS_PROIBIDAS` em `src/ambiente.js`), e a sessão é recusada se o `accountInfo` mostrar chave de API
(`apiKeySource` diferente de `none`), provedor diferente de `firstParty` ou `tokenSource` presente e diferente de
`claude.ai` (o login do plano vem sem `tokenSource`).

Demandas, sessões do motor e a medição de cada turno ficam num SQLite do próprio Node (`node:sqlite`), em
`~/.config/painel-claude/painel.db`. A conversa não é copiada: o transcript é a fonte.

## Consequências

- O painel deixa de ter zero dependências: o SDK (versão exata) e as dependências par dele (`@anthropic-ai/sdk`,
  `@modelcontextprotocol/sdk`, `zod`). O instalador roda `npm ci --omit=dev --omit=optional`; os binários
  opcionais do SDK (~390 MB) ficam de fora porque o motor usa o `claude` instalado.
- Node 22.13 ou mais novo, por causa do `node:sqlite`, que ainda escreve um aviso de experimental no log.
- Falha do banco ou do SDK desliga só o motor (`src/ligar-motor.js`): o painel sobe e segue mostrando as sessões
  de terminal, em vez de cair e entrar num ciclo de reinício do launchd.
- Cada atualização do SDK ou do `claude` pode mudar eventos: a versão fica fixa e o teste do caminho B (seção 5 da
  spec, `docs/estudos/spec-pr1-motor.md`) roda de novo antes de subir.
- Os termos do SDK com o login do plano continuam um risco aceito (mesma seção da spec).
- **Limites conhecidos da garantia do plano.** `ANTHROPIC_AUTH_TOKEN` e `ANTHROPIC_BASE_URL` recolocados pelo bloco
  `env` do `~/.claude/settings.json` não aparecem no `accountInfo` (conferido com o `claude` real). A defesa contra
  eles é a limpeza do ambiente; não há verificação do `settings.json` neste PR.
