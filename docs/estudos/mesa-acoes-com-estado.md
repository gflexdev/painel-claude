# Estudo: a Mesa com estado das Ações

11/12/2026. Entrevista (`/grill-with-docs`) para refazer a Mesa depois do uso real. Só estudo: nada de código mudou.
Termos novos no `GLOSSARY.md` (**Ação**, **Efeito esperado**, **Divergência**, **Andamento**, **Sincronia da Raia**,
**Movimento de fora**) e a decisão de base no ADR 0008, que substitui em parte o ADR 0007.

## 1. O problema

A Mesa viabilizou o trabalho, mas o dono não sabe se um clique valeu, se ficou guardado e onde agir:

- a `mesa_acao` vai de `esperando` a `rodando` e depois a `terminada`, e "terminada" é a sessão do Claude que acabou, não o
  Dev-flow que confirmou;
- a Fila só é medida de novo a cada 20 min, no ↻ ou quando uma Demanda termina, e por isso a Caixa fica igual depois
  do clique e muda "sozinha" mais tarde;
- a mesma história aparece em três lugares com estados diferentes (a ação na gaveta, a Demanda na página do Projeto,
  a Sessão com o Clawd);
- há ▶ em quatro lugares (pé da Caixa, linha da gaveta, Ficha, pílula).

## 2. Decisões

| # | Decisão |
|---|---|
| 1 | **Máquina de estado da Ação, não da Change.** O painel controla o estado do que o dono pediu; o Dev-flow continua sendo o juiz do estado da Change (ADR 0008). |
| 2 | **Estados:** registrada → aguardando (com o motivo dito: máquina, Train viva, login, Dev-flow fora) → executando → confirmando → validada; ou Divergência; ou cancelada (só enquanto aguarda). |
| 3 | **Efeito esperado desde o clique:** a Change aparece "em revisão", "subindo para Staging", "aprovada"… marcada como "confirmando". Enquanto a Ação está ativa, a mesma ação não pode ser pedida de novo sobre a mesma Change: o ▶ vira o selo do estado. |
| 4 | **Divergência:** o Dev-flow não confirmou no prazo ou contradisse. Nunca some sozinha: a Change aparece onde o Dev-flow diz, com ⚠; a Caixa e a pílula contam a Divergência; o registro mostra o esperado contra o lido. Duas saídas: **tentar de novo** (Ação nova ligada a ela) ou **dar por resolvida** com nota obrigatória. O ▶ normal fica escondido enquanto ela está aberta. |
| 5 | **Woodpecker direto (API da Onebeat):** passos, log, duração e reexecutar. Reexecutar é uma Ação. O verde do Woodpecker não valida: a Ação de publicação só valida quando o Dev-flow fecha a Release; verde sem Dev-flow é "confirmando". |
| 6 | **A Ação substitui a Demanda na Mesa.** A Ação tem 0 Sessões (script puro), 1 ou várias (tentar de novo). Na Mesa só aparece o estado da Ação; a Sessão é detalhe (máquina, modelo, ver conversa). O grupo "Demandas da Mesa" sai da página do Projeto e dá lugar ao histórico de Ações da Raia. |
| 7 | **Onde agir e onde acompanhar:** agir sempre a partir da Change (linha da gaveta ou Ficha, mesmo componente) e, em lote, no pé da Caixa; acompanhar no **Andamento**, área fixa da Mesa com as Ações ativas e as Divergências de todas as Raias (Divergência, depois Aguardando, Executando, Confirmando). As validadas vão para o histórico da Raia. A pílula do topo conta sua vez e Divergências e leva ao Andamento. |
| 8 | **Medição:** com Ação ativa, a Change dela é conferida a cada 30 s (confirmando) ou 1 min (executando), com as Sessões de passo da Raia e o Woodpecker no mesmo ritmo; Ação validada relê a Fila da Raia na hora; sem Ação ativa, os ritmos de hoje (Fila 20 min, Sessões de passo 5 min). |
| 9 | **Sincronia da Raia:** "sincronizado há 40 s", "sincronizando…", ou desatualizada com o motivo (leitura com mais de 25 min, Dev-flow fora). Nenhuma Change muda de Caixa sem uma leitura que a Sincronia mostre. |
| 10 | **Registro da Ação:** quando, como (comando, máquina, modelo, sessão) e contexto (onde a Change estava, de quem era a vez, a leitura do momento) automáticos. **Por quê:** motivo automático pelo contexto e nota opcional, que é obrigatória em "publicar assim mesmo", "dar por resolvida", Reprovar e Ação repetida sobre a mesma Change no mesmo dia. **Quem:** o dono e o aparelho, ou "automática, pedida por você às …" (saída da Espera por vaga). |
| 11 | **Movimento de fora:** passo que o painel não pediu (app do Claude, outra pessoa, mod do `jp`) aparece na Ficha e no Andamento e tira o ▶, mas não vira Ação. |
| 12 | **Catálogo:** Revisar, Publicar review (aprovar ou pedir mudança), Descartar rascunho, Publicar em Staging/Production (uma ou Train), Reexecutar Pipeline, Conferir a Espera, Login no Dev-flow e, novas, **Validar** e **Reprovar** (a Caixa Validação deixa de ser só leitura). Cada uma com o Efeito esperado e o que o Dev-flow precisa mostrar (tabela da entrevista, pergunta 11). |
| 13 | **Quedas:** cada transição é gravada antes e vira linha no histórico da Ação, que nunca se apaga. Servidor reiniciou: aguardando volta à fila; executando reconecta (`resume`) ou, sem sessão, vai a confirmando. Máquina sumiu: aguardando com o motivo; 15 min sem voltar vira Divergência; **nunca reabre sozinha em outra máquina**. Dev-flow fora: confirmando com o prazo parado, sem Divergências falsas, e Ações novas da Raia aguardam. |
| 14 | **Dev-flow:** o painel lê e confirma pelo cliente oficial que o `jp` traz (`devflow-cliente`), com o login do plugin no Mac, sem token próprio. Os atos saem pelo `jp` (comandos das sessões e scripts); atos simples (validar, reprovar, descartar) podem ir pelo cliente se ele os expuser, a conferir no plano. A Fila continua pelo `--summary`. |
| 15 | **Entrega:** um PR só, com tudo; dentro dele, a ordem núcleo → Validar/Reprovar → Woodpecker. O núcleo substitui o `mesa-acoes.js` em vez de remendá-lo. Sem migração: Ação antiga `rodando` termina do jeito antigo e as Demandas da Mesa concluídas ficam como arquivo. |

## 3. Em aberto (para a spec e o plano)

- **Prazos de confirmação** por Ação (ponto de partida: review 10 min depois do fim da sessão, Train 30 min, login
  5 min); ajustar depois de usar.
- **Comandos do `devflow-cliente`** que dão o estado de uma Change, os eventos (`approved`, Validation) e as
  Sessões de passo sem passar pelo git; e se validar, reprovar e descartar existem nele.
- **Woodpecker:** endereço, onde fica o token no Mac, o mapeamento repositório → repo do Woodpecker e os pipelines
  de cada ambiente (a topologia já dá os nomes em `pipeline.staging/production`).
- **Layout:** o Andamento, o selo de estado no lugar do ▶, a Divergência e a Sincronia no canvas antes do código
  (`docs/interface.md`).
