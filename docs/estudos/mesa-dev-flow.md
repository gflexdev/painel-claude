# Estudo: Dev-flow Mesa

10/12/2026. Primeira etapa da cerimônia (estudo → spec → layout no Claude Design → plano → execução), feita numa
entrevista (`/grill-with-docs`). Só estudo: nada de código mudou. Termos novos no `GLOSSARY.md` (**Change**,
**Mesa**, **Revisão**, **Publicação**, **Repositório vigiado**) e a decisão de base no ADR 0007.

## 1. O problema

Todo dia o dono abre pelo menos 4 sessões no app (grupo FLOW-DESK: `FLOW - BETA`, `FLOW - FRONTEND`,
`FLOW - HER - BETA`, `FLOW - HER - FRONTEND`) só para ter a **Desk** do plugin `jp` (0.49.2) de cada repositório.
O mod da Desk mede um repositório por sessão, e quase todo botão dele escreve um comando no prompt dessa sessão,
para o modelo abrir a Sessão de passo: um turno de modelo por clique (a FLOW - BETA estava com 123k tokens e
US$ 1,12 só repassando pedidos). Faltam avisos, e é preciso lembrar de abrir e levantar tudo.

## 2. Como é hoje (o mod `hooks/track` do plugin)

| Parte | O que faz |
|---|---|
| Faixa | contadores do Maintainer, o ▶ mais urgente, revisões em paralelo, rascunhos, News items |
| Desk | Alerta · Revisar · Publicar em Staging · Publicar em Production · Fechar o ciclo · Rascunhos sem uso · Com os autores |
| Revisar | `▶ review`, `Em paralelo`, `Na VPS`; rascunho pronto: Publicar / Descartar; lote em série, em paralelo (teto 3) e na VPS; "em review por @x" (Dev-flow, #165) |
| Publicar | `▶` (Train de uma), `Copiar`, `Na VPS`; lote `▶ Train (N)`; Em Espera com `conferir a linha`; Train viva esconde os botões |
| Mine / Track | as Changes do autor e o stepper da Change da sessão |
| Medição | `↻`; `⏱ auto` por repositório (Fila 20 min, Track 10); Dev-flow fora: fica a última leitura com a idade |
| Toasts | sua vez, alerta novo, Sessão de passo terminou, veredito da revisão paralela |

Fontes: `flow-queue.mjs --summary` (fetch + cliente do Dev-flow, sem cota do GitHub, até minutos num repositório
grande), `devflow step-session list --json`, `rascunho.sh list`, `flow-actions.mjs` (os prompts). A Sessão de passo
(ADR 0013 do plugin) roda no clone, sem worktree, fecha o registro no fim (`session.sh close`) e se arquiva pela
ferramenta do app; sem ela, diz que pode ser fechada.

A Fábrica do Igor (`vision/web/static/factory.js`): mapa de caixas ligadas por setas, cada caixa acesa pelo pior
estado das execuções nela (rodando > sua vez > falhou > esperando), fichas animadas e a pílula "sua vez" no topo
de toda tela, que leva direto à decisão.

## 3. Decisões

| # | Decisão |
|---|---|
| 1 | **Repositórios:** começa por BETA, FRONTEND, HER-BETA e HER-FRONTEND; qualquer Projeto com topologia pode entrar. |
| 2 | **Padrão do painel:** Projeto → Demanda → Sessão do motor num Modo. Cada ação abre uma sessão nova. As 4 sessões FLOW deixam de existir. |
| 3 | **Uma Demanda por ação** ("Review #1175", "Train Staging · BETA (13)"), concluída quando o passo termina. A Change mora no Dev-flow; o cartão dela mostra as Demandas que tocaram nela (pelo número do PR). Demandas da Mesa num grupo próprio na página do Projeto. |
| 4 | **Modos novos:** **Revisão** (Opus; `/jp:pr-review N --session`) e **Publicação** (Sonnet; `/jp:flow train <amb> [--only N] --session`, `flow pipeline`, `check-wait`). Ambos no clone, sem worktree, sem Trava de leitura, com as permissões de sempre (o resto vira cartão). |
| 5 | **Medição:** o servidor roda os scripts do plugin no clone do **Mac**; ao abrir a página, no ↻, ao terminar uma Demanda da Mesa, e automática por repositório (ligada para os da Mesa): Fila a cada 20 min, Sessões de passo a cada 5; um repositório por vez. Dev-flow fora: última leitura com a idade. |
| 6 | **Avisos:** sessão aberta pela Mesa nasce vigiada; **Repositório vigiado** gera um Aviso por medição, juntando as Changes que **entraram** em Revisar, Staging ou Production. |
| 7 | **Nome:** "Dev-flow Mesa" (Mesa). |
| 8 | **Forma:** mapa com **uma raia por repositório**: 👀 Revisar → 🚀 Staging → ⏳ Validação (só leitura, vez do autor) → 📦 Production. Caixa: quantas, Clawds das Demandas rodando, ⏸ em Espera, ✋ sua vez, cor pela Situação. Clicar abre a lista ao lado. Pílula "sua vez" no topo. |
| 9 | **Máquina:** o ▶ abre num clique na máquina da **Escolha da máquina**; botão secundário força a outra. Pastas do clone por máquina na configuração do Projeto. |
| 10 | **Sem limite próprio de revisões:** "▶ revisar N" abre todas; quem segura é o limite e a Carga da Máquina; sem máquina livre, as que sobram esperam a vaga. Publicação: uma Train viva por repositório e ambiente (regra do plugin). |
| 11 | **Fim do passo:** no fim de cada turno de uma sessão da Mesa, o painel relê as Sessões de passo do repositório; registro sumiu = passo acabou: conclui a Demanda, encerra a sessão, mede a Fila, Aviso de terminou, última resposta como resumo. Registro ficou = Demanda aberta. Nada muda no plugin. |
| 12 | **Entrar na Mesa:** bloco "Dev-flow" na página do Projeto, só com topologia no clone do Mac: chaves "Na Mesa", "Repositório vigiado" e medição automática; "+ repositório" na Mesa. Raia sem Maintainer só leitura; login do Dev-flow vencido numa máquina vira aviso na raia, com uma sessão Livre de `/jp:devflow login`, e a Escolha não manda ação para ela. |
| 13 | **Dentro da caixa:** Revisar: ▶ review, Publicar review (`--publish`), Descartar rascunho, em review por @x, Rascunhos sem uso. Staging/Production: ▶ release (`--only`), ⟳ Pipeline, Bundle, quem está na Train, ▶ Train (N), Em Espera com conferir a linha / todas, "publicar assim mesmo" no hover. Validação: só leitura. Script puro (descartar rascunho, descartar registro sem sinal) roda no servidor, sem sessão. Prompts saem do `flow-actions.mjs`. Mais antigas primeiro, com o tempo parada. |
| 14 | **Convivência:** o registro de Sessões de passo do Dev-flow é o juiz: passo vivo de qualquer origem tira o ▶. Sessão de passo aberta pelo app aparece como "rodando fora da Mesa" e pode ser ligada a uma Demanda. O mod do plugin continua; o grupo FLOW-DESK se aposenta quando o dono quiser. |
| 15 | **Celular:** raias empilhadas, caixa abre em tela cheia, ▶ pela chave "abrir sessões" dos Ajustes, Aviso abre a Mesa na caixa certa. Relógio e display: nada novo. |
| 16 | **Busca por PR:** campo no topo da Mesa (número, título, autor; `/` foca). Procura na última medição de todos os repositórios da Mesa, pelos dois PRs do Par. Cada resultado diz o repositório, a caixa e a situação numa linha, e a caixa de cada PR achado fica acesa no mapa. Um PR fora da Mesa (entregue, fechado, de outro repositório) é perguntado ao Dev-flow com `flow.sh --json --pr N` no clone. Abrir um resultado abre a ficha. |
| 17 | **Ficha da Change:** abre pela busca ou por qualquer linha das caixas. Lê o `flow.sh --json --pr N` do plugin (o mesmo do Track do mod). Mostra: a situação numa frase que explica por que está parada; o estado com o rótulo, de quem é a Vez e os selos (Espera, prazo estourado, Dormente, Estacionada, rodadas, avisos); o **Track** em 8 passos coloridos pela marca, com Antes / Agora / Destrava / Depois do passo atual; o tempo no passo contra o prazo (listrado quando em Espera, porque a idade conta para quem segura); a linha do tempo dos eventos em raias Autor / Maintainer / GitHub, com a lista embaixo; a Espera como corrente (esta → quem segura); o Bundle; os avisos do Dev-flow em português; as Demandas da Mesa sobre a Change; links para o GitHub e para a página da Change no Dev-flow. As ações são as da caixa onde ela está. |
| — | **Plugin primeiro (ADR 0007):** o painel usa os scripts e comandos do `jp` no que fizer sentido; o que o mod faz por ser mod do app, o painel reescreve com scripts próprios, sem regra de flow. |

## 4. Fora deste escopo

Alerta, Fechar o ciclo (`promote`), Com os autores, Mine, a aba Track do mod (a Change do branch atual; a ficha mostra o Track de qualquer PR), News items, Começar uma Change, validar e reprovar
(atos do autor e da tela do Dev-flow), a parte de desenvolvimento do flow e uma tela própria da Mesa no relógio.

## 5. Em aberto

- **Limite de revisões simultâneas** (decisão 10): sem limite próprio por ora; rever depois de usar, olhando a cota
  do plano (até 14 sessões de Opus num "revisar todos" do BETA).
- **Formato do `--summary`**: confirmar na spec os campos que a Mesa lê e como reagir a versão nova do plugin.
- **Clone na VPS dos repositórios da Hering**: conferir se `~/projects/hering-*` existe na vps-dev antes da spec.

- **Tempo em cada passo** (barra da ficha): o Dev-flow dá só o `desde` do passo atual. A barra sai dos instantes dos eventos
  da Change; se virar regra (que evento abre cada passo), pedir ao Dev-flow para expor em vez de o painel calcular.
- **Página da Change no Dev-flow**: o Dev-flow já monta o detalhe (`GET /demandas/:dono/:nome/:pr`, `src/change/detail.mjs`),
  com quem espera por ela no Panorama e a lista de ações. É rota da tela, com sessão de navegador; o plugin não a chama.
  A ficha usa o `flow.sh` e liga para essa página. Rever se o cliente do plugin ganhar um comando para ela.

## 6. Regras de layout (valem para a spec e o plano)

Saíram da revisão do layout no canvas (10/12): botão vazando da caixa, Clawds desalinhados na raia e a linha do Track
atravessando os círculos.

1. **Caixa da raia:** `min-width: 0`. O ▶ fica numa linha própria, na largura da caixa, sempre no pé; a caixa sem ▶
   reserva essa linha, para os Clawds e os botões ficarem na mesma altura em toda a raia. Textos com reticências ou
   até 2 linhas. Nada de largura fixa maior que a caixa na largura mínima da raia (cerca de 156 px).
2. **Linha com texto e botões** (gavetas, Espera, avisos): `flex-wrap: wrap`; o texto com `flex-basis` e `min-width: 0`;
   botão sem quebra de texto. Sem espaço, o botão desce para a linha de baixo, alinhado à direita; nunca sai da linha.
3. **Camadas:** gaveta, ficha e lista da busca têm camada própria; nada da página de trás passa por cima delas.
4. **Ligações** (setas da raia, Track da ficha): a linha para na borda das formas, e as formas são opacas.
5. **Conferência no plano:** no Chrome, a Mesa, as gavetas, a busca e a ficha em 1440, 1280 e 1024 px e no celular a
   375 px, com uma checagem no navegador que aponta qualquer botão ou texto saindo da caixa que o contém.

## 7. Próximo passo

Layout aprovado pelo dono em 10/12 (canvas do redesign, fileira "Dev-flow Mesa"; cópia em `docs/redesign/mesa/`).
A spec está em `spec-pr8-mesa.md` (PR 8, a Mesa que lê; PR 9, as ações), com o canvas como contrato do layout.
Depois da revisão da spec, o plano.
