## Interface

Toda mudança em `public/` (Tela, componente, texto, cor, animação) segue `docs/interface.md`. Leia antes de começar.

- **Com quadro no canvas:** construa com a skill `build-design`, usando os tokens e as peças que já existem.
- **Enquanto faz**, a skill do assunto: texto com `better-writing`, animação com `better-motion`, layout e
  responsivo com `better-layout`, letra com `better-typography`, cor com `better-colors`, canto, sombra e ícone com
  `better-ui`, teclado, foco e ARIA com `better-accessibility`.
- **Valor que não existe em `public/tokens.css`:** crie o token lá, não escreva o valor no componente. O
  `test/estilo.test.js` recusa cor, letra, fonte, canto e tempo soltos.
- **Antes do PR**, rode `npm test`, abra a tela mudada em 320 px num painel de teste (nada passa da borda nem encosta)
  e peça ao dono o `/interface-review` da mudança (só ele inicia essa skill). Corrija os achados HIGH antes do merge.
- **Painel de teste:** o servidor fixa a versão dos arquivos de `public/` quando sobe; reinicie-o depois de editar.
- **Atualizar o painel instalado:** ele roda no **mac-m4**, e o merge na `main` publica lá sozinho pelo Woodpecker
  (`ci.gflex.dev`, ADR 0012); push só de `*.md` ou `docs/` não publica. Passo `deploy` vermelho por sessão do motor
  em curso: publique de novo com `ssh mac-m4 'bash ~/.local/share/painel-claude/fonte/scripts/publicar.sh'` (o
  `npm run install-mac` não copia o código, só refaz hooks e serviço). O MacBook é a Máquina remota `macbook`
  (ADR 0011): não instale o painel nele.
- **Revisão da plataforma toda:** `better-interface`, com o relatório em `docs/estudos/`.
- **Decisão nova de interface** (muda uma regra de `docs/interface.md` ou diverge do canvas): registre-a no mesmo PR.

## Agent skills

### Issue tracker

Issues e specs ficam no GitHub Issues de gflexdev/painel-claude, pelo `gh`. See `docs/agents/issue-tracker.md`.

### Triage labels

Os cinco rótulos padrão: needs-triage, needs-info, ready-for-agent, ready-for-human, wontfix. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` na raiz e ADRs em `docs/adr/`. See `docs/agents/domain.md`.
