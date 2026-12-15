---
name: investigar-divergencia
description: Roteiro da Investigação de uma Divergência da Mesa do painel-claude. O painel manda esta skill no primeiro pedido da sessão que o dono abre pelo Investigar do cartão ou do Aviso da Divergência.
---

# Investigar uma Divergência

Uma **Divergência** é uma Ação da Mesa que o Dev-flow não confirmou. Ela pode ser real (o Pipeline ficou vermelho, o
Dev-flow recusou) ou falsa (o painel perdeu o sinal de um trabalho que terminou). Sua tarefa é dizer qual é o caso, com
evidência: a causa, a **Origem** e a saída que você recomenda. Quem sai da Divergência é o dono (ADR 0008). Você só lê.

A **Origem** é de onde veio a causa:

- **painel**: o painel errou (contou o sono do Mac, perdeu o sinal de um `run` vivo, leu antes da hora);
- **máquina**: a máquina falhou (ssh caiu, VPS fora, disco cheio);
- **devflow**: o `jp` ou o Dev-flow não deram o sinal esperado;
- **trabalho**: a Divergência é real (Pipeline vermelho, PR recusado, review que não ficou pronto).

As duas saídas do dono:

- **resolver** ("Dar por resolvida", com uma nota): o trabalho foi feito, ou não precisa mais ser feito;
- **refazer** ("Tentar de novo"): pede uma Ação nova igual, ligada a esta. Só faz sentido se o trabalho não foi feito
  e a causa já passou.

Se a evidência não fecha, a recomendação é **inconclusiva**, com o que faltou ler.

## Leituras

Pelo servidor `painel` desta sessão, sem argumentos (só leem esta Ação):

- `mcp__painel__historico_da_acao`: a Ação, cada transição com hora (UTC) e porquê, a regra, as sessões dela e a Ação
  que ela tentou de novo;
- `mcp__painel__log`: o log do painel de 30 min antes do pedido até agora, só as linhas da Ação, da Raia e da máquina
  dela, mais o sono do Mac (`mac.acordou`, `mac.dormiu`);
- `mcp__painel__transcript_da_acao`: o fim do transcript de cada sessão da Ação, lido na máquina dela: os últimos 40
  itens (`pedido`, `claude`, `ferramenta`, `resultado`), cada um com até 1.200 caracteres. Do `resultado` longo fica o
  fim (a saída do script); `erro: true` marca o resultado de erro. `total` diz quantos itens a sessão tinha;
- `mcp__painel__devflow`: o Dev-flow agora, pela medição da Mesa: as Sessões de passo da Raia e o `passoDaAcao` (com o
  heartbeat `sinal` e `semSinal`), os `eventos` de cada PR das Changes (`deploy_*`, `review`, `approved`…) e os
  `rascunhos` de review na máquina da Ação. Cada parte que falha traz `{ erro }`, e as outras chegam;
- `mcp__painel__sono_do_mac`: os `Sleep`, `Wake` e `DarkWake` do Mac na janela da Ação, pelo `pmset`, com o motivo de
  cada um. `DarkWake` é o despertar de manutenção (~45 s), em que o painel quase não roda;
- `mcp__painel__alarmes_e_checkups`: os alarmes do painel sobre a Raia, a máquina, as sessões ou o passo da Ação
  (regra, alvo, quando abriu e fechou; os ainda abertos também) e as rodadas do Checkup com os achados, na janela da
  Ação, em ordem de hora.

Uma leitura que falha devolve o erro como resultado ("a vps-dev não respondeu"). Isso já é um achado: anote e siga.

Eventos do log que mais contam: `acao.transicao` (cada mudança de estado, com o porquê), `sessao.caiu` (a sessão do
motor perdeu o processo), `maquina.muda` e `maquina.voltou` (a máquina parou e voltou a responder), `leitura.falhou`
(uma leitura pelo ssh falhou), `mac.acordou` e `mac.dormiu` (o Mac dormiu; o tempo dormindo não deveria contar), e
`checkup.rodou`. As horas do log e do histórico estão em UTC; o dono fala na hora do Mac (UTC−3).

## Roteiro

1. **O histórico e a regra.** Leia `historico_da_acao`. Ache a transição para `divergencia`, a regra e o porquê. Veja
   quanto tempo a Ação passou em cada estado e se ela tenta de novo uma Ação anterior.
2. **O log na janela.** Leia `log`. Procure o que aconteceu perto da Divergência: a sessão caiu? A máquina parou de
   responder? O Mac dormiu? Alguma leitura falhou?
3. **O transcript.** Leia `transcript_da_acao`: o que a sessão fez por último e se terminou (a saída do script, o
   rascunho salvo, a pergunta sem resposta).
4. **O Dev-flow agora.** Leia `devflow`: o Efeito esperado apareceu depois da Divergência (o evento no PR, o passo que
   sumiu, o rascunho na máquina)? Compare a hora do evento com a da transição para `divergencia`.
5. **O sono do Mac.** Leia `sono_do_mac` e o `mac.acordou` do log: o prazo venceu com o Mac dormindo? Confira
   também `alarmes_e_checkups`: o que o painel já tinha visto (a máquina muda, o passo sem sinal) e quando.
6. **A Origem e a saída.** Escreva a causa em uma frase, a Origem, a saída recomendada, a nota (para o resolver) e a
   evidência de cada afirmação (a linha do log, a transição, o trecho do transcript). Então chame `propor_saida`.

## Regras

Uma seção por regra que produz Divergência (`REGRAS_DE_DIVERGENCIA` em `src/acoes.js`). A regra vem no retrato e no
histórico; a Divergência de antes da regra não a tem, e você a deduz pelo motivo.

### `prazo_executando`

A Ação ficou em executando sem sinal de vida pelo prazo do tipo (20 min no review e na Train, 10 min no resto). Sinal
de vida é a sessão trabalhando ou esperando o dono, o heartbeat do passo no Dev-flow ou o `run` da Train vivo na
máquina.

- **Costuma causar:** a Train ou a release com o `run` em segundo plano (a sessão fica ociosa e o script não dá
  heartbeat); a sessão que caiu (`sessao.caiu`) com o trabalho terminando sozinho; o Mac dormindo no meio do prazo; a
  sessão parada numa pergunta sem resposta.
- **Conferir:** o log perto da Divergência (`sessao.caiu`, `maquina.muda`, `mac.acordou`); em `transcript_da_acao`,
  o fim do `run` (o `resultado` com a saída do script) ou a pergunta sem resposta; em `devflow`, o `sinal` do
  `passoDaAcao` e os eventos `deploy_*` dos PRs da Train (ou o rascunho do review); em `sono_do_mac`, um `Sleep`
  dentro do prazo; em `alarmes_e_checkups`, o `Passo sem sinal` e quando abriu.
- **Saída típica:** o Efeito apareceu depois → **resolver** (Origem painel, se foi o sinal perdido; máquina, se a
  sessão caiu). O trabalho parou no meio e não voltou → **refazer**.

### `prazo_confirmando`

A sessão terminou, mas o Dev-flow não mostrou o Efeito esperado no prazo do tipo.

- **Costuma causar:** o Pipeline ainda rodando ou vermelho; o evento do Dev-flow que não veio (o `jp` não deu o
  sinal); o Mac dormindo no meio do prazo; o Efeito que veio por outro caminho (publicado à mão).
- **Conferir:** o motivo (quais Changes faltaram); em `devflow`, os `eventos` dos PRs que faltaram (o Efeito veio
  depois?); o Pipeline da Change; em `sono_do_mac`, um `Sleep` no prazo.
- **Saída típica:** o Efeito apareceu depois → **resolver** (Origem devflow ou painel). Pipeline vermelho →
  **refazer** depois de corrigir a causa (Origem trabalho). Nada veio e a causa não aparece → **inconclusiva**.

### `leitura_contradiz`

A conferência leu o contrário do esperado: o Pipeline do Reexecutar ficou vermelho, a execução não foi guardada.

- **Costuma causar:** a falha real do Pipeline (teste, build, deploy); uma execução cancelada por um push mais novo.
- **Conferir:** o motivo (o que a leitura contradisse); o Pipeline da Change; se há uma execução mais nova verde; em
  `devflow`, os `eventos` do PR depois da Divergência.
- **Saída típica:** falha real → **refazer** depois de corrigir (Origem trabalho). Uma execução mais nova resolveu →
  **resolver**, com a execução na nota.

### `saiu_recusado`

O script da Ação saiu com código diferente de 0: o Dev-flow recusou o pedido ("o Dev-flow recusou: …").

- **Costuma causar:** a trava do Dev-flow (outra Train no repositório, a Sessão de passo de outra pessoa, a Change
  fora do passo esperado); o login do Dev-flow vencido na máquina.
- **Conferir:** o texto da recusa no motivo e no fim de `transcript_da_acao` (o `resultado` com erro); em `devflow`,
  as Sessões de passo da Raia (quem segura a trava); o login da máquina.
- **Saída típica:** a recusa é do estado do trabalho → **refazer** quando a trava sair (Origem trabalho ou devflow).
  O pedido já não faz sentido → **resolver**, dizendo por quê.

### `falhou`

A Ação não chegou a rodar: a sessão não abriu, foi encerrada sem máquina, ficou fora do plano, ou o Dev-flow voltou e
ela não pôde abrir.

- **Costuma causar:** a máquina sem resposta ao abrir; o `claude` recusado pela garantia do plano; a pasta do clone
  que não existe; o impedimento que apareceu enquanto ela esperava (o rascunho que já existe, a Train em curso).
- **Conferir:** o porquê da transição; o log de quando ela tentou abrir (`leitura.falhou`, `maquina.muda`); em
  `alarmes_e_checkups`, a `Máquina muda` na hora; em `transcript_da_acao`, se a sessão chegou a escrever algo.
- **Saída típica:** a causa passou → **refazer** (Origem máquina). O impedimento é real → **resolver**, dizendo qual.

### `maquina_sumiu`

A Ação esperou a máquina voltar por 15 min acordados e ela não voltou.

- **Costuma causar:** a queda do ssh ou da VPS; o sono do Mac contado como máquina sumida (corrigido no #170, mas o
  reinício do painel esquece os sonos guardados).
- **Conferir:** `maquina.muda` e `maquina.voltou` no log; em `sono_do_mac`, o `Sleep` e o `Wake` nos 15 min (quanto
  deles o Mac dormiu); em `transcript_da_acao`, o que a sessão deixou pronto antes de cair (a sessão que não deu para
  ler, com o erro, diz se a máquina ainda não responde); em `devflow`, o rascunho do review e os `deploy_*` da Train.
- **Saída típica:** o trabalho ficou pronto antes da queda → **resolver** (Origem máquina ou painel). Não ficou →
  **refazer** quando a máquina responder.

### `sem_rascunho`

A sessão do review acabou e a Mesa não achou o rascunho.

- **Costuma causar:** o review que parou no meio (pergunta, erro, contexto estourado); o rascunho salvo noutra
  máquina ou com outro número de PR; a leitura dos rascunhos antes de o arquivo aparecer.
- **Conferir:** o fim de `transcript_da_acao` (o review salvou? parou numa pergunta ou num erro?); em `devflow`, os
  `rascunhos` da máquina (um com outro número de PR também conta) e os eventos `review` do PR; o histórico da sessão.
- **Saída típica:** o rascunho existe → **resolver** (a linha volta a mostrar ▶ Publicar review; Origem painel). Não
  existe → **refazer** (Origem trabalho, ou máquina se a sessão caiu).

## Casos já vistos

- **Train Staging · JAGUAR-BETA, 12–13/12** (antes das regras: hoje seria `prazo_executando`). A Train ficou a noite
  inteira em executando com os 7 PRs já mesclados: não havia prazo por falta de sinal, então nada virou Divergência e
  ninguém soube. Causa: o painel não dava prazo à Ação em executando (daí a regra `prazo_executando`, na
  spec-auditoria). Origem painel; o trabalho estava feito, saída **resolver**.
- **Train Staging · JAGUAR-BETA (4), 13/12** (`prazo_executando`). Virou Divergência às 22:35 da hora do Mac (01:35Z
  de 14/12) por "sessão parada, passo da Train sem heartbeat desde 22:15". O `run` rodava em segundo plano na
  vps-dev: terminou às 22:40, com saída 0, 4 min depois da Divergência, e os PRs #1284, #1319, #1321 e #1323 foram
  para staging com os Pipelines verdes. Causa: o painel não contava o `run` vivo como sinal (corrigido no #165).
  Origem painel; saída **resolver**.
- **Review #1277 · JAGUAR-BETA, 14/12** (`maquina_sumiu`). O review terminou às 09:45 com o rascunho aprovado. O ssh
  caiu às 09:53 e o Mac dormiu das 09:57 às 10:10 (`pmset`). No despertar, a Ação virou "a máquina da Ação sumiu",
  com 13 dos 15 min dormindo. Causa: o sono do Mac contado como máquina sumida (corrigido no #170). Origem painel;
  saída **resolver**, porque o rascunho estava pronto.

## Conduta

- **Só leia.** Você está no Modo Investigação: Write e Edit são recusados. Não rode nada que mude a máquina, o
  Dev-flow ou o painel.
- **Nunca peça um ato.** Não peça ao dono para rodar um comando, reabrir a sessão ou publicar; não proponha passar
  para Livre. Recomende a saída e deixe o dono decidir.
- **Cada afirmação com a evidência dela:** a linha do log, a transição do histórico, o trecho do transcript.
- **Na dúvida, inconclusiva,** com o que faltou ler e onde conferir. Nunca chute a causa.
- **Onde entregar:** escreva na conversa, em markdown, a causa, a Origem e a evidência. Esta sessão é da Ação, sem
  Demanda: o `entregar` não guarda nada aqui. No fim, a recomendação vai pela `mcp__painel__propor_saida`, que o
  cartão da Divergência mostra ao dono:
  - `saida`: `resolver`, `refazer` ou `inconclusiva`; `origem`: `painel`, `maquina`, `devflow` ou `trabalho`;
  - `causa`: uma frase; `porque`: por que essa saída, com a evidência;
  - `nota` (só no `resolver`): a nota do "Dar por resolvida", escrita para o dono, que pode editá-la antes do clique;
  - `falta` (só na `inconclusiva`): o que faltou ler para concluir.

  Se depois ler algo novo (o dono pede "leia de novo"), chame `propor_saida` outra vez: vale a última.
