---
status: superseded in part by ADR-0008 (leitura, estado das Ações, Woodpecker)
---

# A Mesa usa o plugin `jp` como cliente do Dev-flow e não guarda regra de flow

A **Mesa** (10/12/2026) traz para o painel a parte de Maintainer da Desk do plugin `jp` da Onebeat: revisar,
publicar em Staging e publicar em Production, de vários repositórios. Decidimos que o painel **chama os scripts e
os comandos do próprio plugin** instalado em cada máquina: a Fila sai do `flow-queue.mjs --summary`, quem está com
cada passo sai do `devflow step-session list`, os rascunhos saem do `rascunho.sh list`, e os pedidos das sessões
saem de `actionPrompt` / `batchPrompt` (`flow-actions.mjs`). O painel não calcula estado, vez nem próximo passo de
uma **Change**, e não guarda cópia disso. O que o mod da Desk faz por ser um mod do app (desenhar, medir no relógio,
avisar, abrir sessão) o painel reescreve no jeito dele, com scripts próprios onde for preciso.

O motivo é o que custou caro à Onebeat no ADR 0023 do plugin: o mastering-flow copiou o estado do Dev-flow e
corrigiu por regras próprias, e as duas telas passaram a discordar de quem era a vez. Aqui, regra de flow só
muda no plugin e no Dev-flow, e a Mesa acompanha sem mexer no painel.

## Opções consideradas

- **Chamar a API do Dev-flow direto, sem o plugin.** Tiraria a dependência do plugin instalado, mas a Fila depende
  da medição do git do clone, que o cliente do plugin faz, e os prompts e as travas (Train única, Sessão de passo)
  teriam de ser copiados.
- **Reaproveitar o mod do app como está.** O mod só roda dentro do app do Claude (`$.ui`, `$.store`, preencher o
  prompt da sessão): é a razão de existir das 4 sessões FLOW.

## Consequências

- A Mesa depende do plugin `jp` instalado e logado no Dev-flow em cada máquina; versão nova do plugin pode mudar o
  formato do `--summary`, e o painel deve tolerar campo novo e avisar quando faltar um que ele lê.
- Fica de fora o que o plugin não expõe como script: o que for preciso o painel escreve, sem regra de flow dentro.
