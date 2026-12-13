# Spec: a Mesa com estado das Ações

11/12/2026. Segunda etapa depois do estudo (`mesa-acoes-com-estado.md`) e do layout aprovado no canvas (fileira
"Mesa com estado das Ações": `Web-Mesa-Acoes`, `Web-Mesa-Acao`, `Web-Mesa-Acao-Estados`, `Cel-Mesa-Acoes`,
`Cel-Mesa-Acao`). Decisão de base: ADR 0008. Termos: `GLOSSARY.md` (Ação, Efeito esperado, Divergência, Andamento,
Sincronia da Raia, Movimento de fora).

## 1. O que entra

Um PR só. A ordem de construção dentro dele é núcleo, Validar/Reprovar e Woodpecker.

- **Núcleo:**
  - a máquina de estado da Ação, com histórico;
  - o Efeito esperado desde o clique;
  - a confirmação rápida pelo cliente do Dev-flow;
  - a Divergência e as duas saídas dela;
  - o Andamento e a Sincronia da Raia;
  - o selo no lugar do ▶;
  - a Ação sem Demanda;
  - o Movimento de fora;
  - a recuperação depois de uma queda.
- **Validar e Reprovar** na Caixa Validação.
- **Woodpecker:** o token nos Ajustes, os passos e o log na Ação e na Ficha, e Reexecutar como Ação.

Fica de fora o que o estudo deixou de fora: Alerta, Fechar o ciclo, Com os autores e Mine. Também ficam de fora os
painéis próprios do Woodpecker e a migração do histórico de `mesa_acao`.

## 2. Fatos conferidos (11/12)

| Fato | Onde |
|---|---|
| O cliente do Dev-flow é Node puro, sem dependências, e vem no plugin. As leituras que não medem git são HTTP: `events <pr> [--type T]`, `step-session list`, `whoami`, `pair <pr>`. Só `status` e `queue` medem git. | `jaguar-plus/0.49.2/devflow-cliente/client/devflow.mjs`, `questions.mjs` |
| O cliente usa o login guardado na máquina (`devflow login`); `whoami` dá a validade da sessão. Saídas: 0 respondeu, 1 recusou, 2 uso, 3 fora do ar. | `devflow.mjs`, `scripts/lib/devflow.sh` |
| Validar é script, sem modelo: `flow-validated.sh <PR prod> --note`, que grava o evento `validated` (`event.sh`). Reprovar é o evento `rejected`, com o motivo obrigatório. O Dev-flow recusa a Validation antes do fim do Pipeline e sem QA quando a topologia exige. | `skills/flow/scripts/flow-validated.sh`, `skills/flow/reference-events.md` |
| A Release só termina com o Pipeline verde; os eventos do ciclo (`deploy_*`, `validated`, `rejected`) ficam no PR de produção. | `reference-events.md`, `CONTEXT.md` do jp |
| Os repositórios da Onebeat declaram `pipeline.provider: "woodpecker"`. O plugin não chama o Woodpecker: lê os commit statuses `ci/woodpecker/<evento>/<nome>`. A Ficha já traz cada execução com `url` (`https://<woodpecker>/repos/<id>/pipeline/<n>/<passo>`). | `docs/configuration.md` do jp, `pipelineDaFicha` em `src/mesa-plugin.js` |
| A tela da Mesa relê `GET /api/mesa` quando muda o carimbo `snapshot.mesa.versao`. | `public/app.js:324` |
| A `mesa_acao` tem os estados `esperando`, `rodando`, `terminada` e `cancelada`; `terminada` é a sessão que acabou. A medição relê a Fila a cada 20 min e as Sessões de passo a cada 5. | `src/banco.js` (migração 7), `src/mesa-medicao.js` (`INTERVALOS`) |
| A Sessão exige uma Demanda (`sessao.demanda_id NOT NULL`), e `motor.abrir` recebe a `demanda`. | `src/banco.js` (migração 1), `src/actions.js` (`createAbrirDemanda`) |
| O painel guarda os segredos em `config.json` com modo 0600. Os Ajustes só são gravados pelo próprio Mac. | `src/config.js`, `src/actions.js:140` |

## 3. Desenho

### 3.1 A máquina de estado (`src/acoes.js`, novo, puro)

O núcleo é um módulo sem I/O: recebe a Ação e um fato, e devolve o estado novo e a linha do histórico. Todo o resto
(rotas, medição, motor) só produz fatos.

| De | Fato | Para |
|---|---|---|
| — | pedido aceito | registrada |
| registrada | sem máquina livre, Train viva, login vencido ou Dev-flow fora | aguardando (motivo) |
| registrada, aguardando | a sessão abriu, ou o script começou | executando |
| aguardando | você cancelou | cancelada |
| aguardando | a máquina da Ação sumiu há 15 min | divergência |
| executando | a sessão terminou o passo, ou o script saiu com 0 | confirmando |
| executando | o script saiu com 1 (recusa do Dev-flow) | divergência (a recusa como motivo) |
| executando | a máquina não responde | aguardando ("a máquina X não responde") |
| executando | parou de dar sinal: 20 min (review, release, Train) ou 10 min (as demais) sem a sessão trabalhando ou esperando você, sem heartbeat novo do passo dela no Dev-flow e sem fato novo da conferência | divergência ("parou de dar sinal há 20 min: sessão parada, passo da Train sem heartbeat desde 00:24") |
| confirmando | a leitura mostra o Efeito esperado | validada |
| confirmando | o prazo passou, ou a leitura contradiz | divergência |
| divergência | tentar de novo | resolvida, com uma Ação nova ligada (`refeita_por`) |
| divergência | dar por resolvida, com nota | resolvida |

- O Dev-flow fora **para o relógio** do prazo: o tempo fora não conta. Vale para os dois prazos, o de confirmando e o
  de executando (spec-auditoria, 2; #137).
- Repetir um fato não muda nada, e nada sai de `validada`, `cancelada` ou `resolvida`.
- O histórico grava cada transição antes de qualquer efeito: de, para, quando e por quê.

### 3.2 O catálogo (`ACOES` em `src/acoes.js`)

Cada tipo de Ação diz como executa, qual é o Efeito esperado (o texto do selo) e o que precisa aparecer para validar.
As leituras são todas sem git, exceto a Fila.

| Ação | Executa | Efeito esperado | Valida quando | Prazo |
|---|---|---|---|---|
| review | sessão Revisão (`/jp:pr-review N --session`) | em revisão | a Sessão de passo `review` do PR apareceu e sumiu, com rascunho na lista (`rascunho.sh list`) ou evento de review | 10 min após a sessão |
| publicar_review | o que a Mesa faz hoje (`textoDaDecisao` na sessão do review, ou `--publish`) | aprovada / mudança pedida | evento de review do PR depois do pedido (`events <pr>`) | 10 min |
| descartar_rascunho | script | sem rascunho | o PR sumiu do `rascunho.sh list` | 2 min |
| release, train | sessão Publicação (`/jp:flow train …`) | subindo para Staging/Production | evento `deploy_staging` / `deploy_production` de cada Change depois do pedido, ou a Fila lida depois do pedido sem a Change na caixa do ambiente (o jp só grava o `deploy_*` com migração manual) | 30 min após a sessão |
| reexecutar_pipeline | API do Woodpecker (3.7) | Pipeline rodando de novo | execução nova verde e evento `deploy_*` (ou a Change fora da caixa na Fila) | 30 min |
| conferir, conferir_todas | sessão Publicação (prompt do `flow-actions.mjs`) | conferindo a linha | a Fila seguinte não tem mais a Espera, ou a confirma | 10 min |
| validar | script `flow-validated.sh <prod> --note` | validada | evento `validated` depois do pedido | 2 min |
| reprovar | script `event.sh <prod> rejected --note` (o `flow reject` do jp, conferido no #124) | reprovada | evento `rejected` depois do pedido | 2 min |
| login | sessão Livre (`/jp:devflow login`) | entrando | `whoami` responde na máquina | 5 min |

A coluna Prazo é o de confirmando (`PRAZO_MS`). Em executando, o prazo é por falta de sinal (`SEM_SINAL_MS`): 20 min
para review, release e Train, 10 min para as demais, contados do último sinal de vida.

A Train valida **por Change**. Se só parte delas confirmar, a Ação vira Divergência com as que faltam nomeadas
("#1185 sem confirmação; #1172, #1170 e #1168 confirmadas").

### 3.3 Conferência (`src/acoes-conferencia.js`)

- Com uma Ação em executando ou confirmando, a Raia dela é conferida: a cada **1 min** em executando e a cada
  **30 s** em confirmando. A conferência lê `step-session list` e o `events <pr>` de cada Change da Ação. As leituras
  de uma mesma Raia vão juntas, uma Raia por vez, e cada uma é feita uma só vez para todas as Ações da Raia.
- O cliente roda no clone do Mac pelo `devflow.sh` do plugin, como os outros scripts, com o `--repo` da raia. Saída 3
  é "Dev-flow fora": para o relógio e marca a Raia como desatualizada.
- Uma Ação que valida pede a Fila da Raia na hora (`medicao.pedir(raia, 'tudo')`), fora do ritmo de 20 min.
- Sem Ação ativa, os ritmos de hoje continuam.

### 3.4 Sincronia da Raia

O estado de cada Raia passa a dizer `lidaEm`, `lendo` e `motivo`:

- `lendo` → "sincronizando…";
- leitura com até 25 min → "sincronizado há X";
- mais velha que isso, ou a última leitura falhou → "desatualizada · <motivo>".

O "medido há 8 min" do topo vira "sincronizar tudo". Uma Change só muda de Caixa na tela depois de uma leitura nova
(isso já acontece hoje). A diferença é que o selo mostra quando a leitura foi feita.

### 3.5 Dados (`src/banco.js`, migração 9)

- **`acao`:**
  - `id`, `projeto`, `repositorio`, `tipo`, `caixa`, `changes` (JSON: os números da Change e o PR do comando de cada uma);
  - `estado`, com CHECK em registrada, aguardando, executando, confirmando, validada, divergencia, cancelada e resolvida;
  - `motivo` (o texto do estado atual), `por_que` (o motivo automático), `nota`, `quem` (`mac` | `celular` | `auto`);
  - `maquina`, `comando`, `modelo`, `contexto` (JSON: a linha da Change na leitura do clique);
  - `pedida_em`, `prazo_ate`, `prazo_parado_em`, `refeita_de`, `resolvida_em`.
- **`acao_evento`:** `acao_id`, `em`, `de`, `para` e `por_que`. Só recebe INSERT; nada a apaga.
- **`sessao`:** a tabela é reconstruída com `demanda_id` aceitando nulo e uma coluna `acao_id` nova, com um CHECK que
  exige exatamente uma das duas. O SQLite não tira NOT NULL de outro jeito: cria-se, copia-se, apaga-se e renomeia-se,
  numa transação, com os índices de volta.
- **`mesa_acao`** fica como arquivo e o código deixa de lê-la. A migração passa as linhas `esperando` para
  `cancelada` e encerra o rastreio das `rodando`, com o resumo "a Mesa passou a usar Ações; a sessão segue aberta".
  A sessão e a Demanda dessas linhas continuam visíveis como sempre.

### 3.6 Execução (`src/mesa-acoes.js`, reescrito sobre `acoes.js`)

- Ficam do módulo atual a parte que já é regra do `jp`: `acoesDoPedido` (a Change tem de estar na caixa), `bloqueio`
  (Sessão de passo viva, uma Train por ambiente), `pedidoDaAcao`, `textoDaDecisao` e a fila de Espera por vaga. Sai
  a máquina de estado embutida e sai `abrirDemanda`.
- **Sessão sem Demanda:** `motor.abrir` passa a receber um `dono` (`{ tipo: 'acao' | 'demanda', id, titulo, pasta, projeto }`)
  em vez da `demanda`. A Nova demanda passa o dono `demanda`; a Mesa passa o dono `acao`. A sessão continua vigiada
  e continua no store com a Situação de sempre.
- **Uma Ação ativa por (tipo, Change)** é a trava contra o pedido duplo. A rota responde 409 com o estado da Ação que
  já existe, e o front mostra o selo dela. Divergência aberta conta como ativa.
- **Movimento de fora:** a Sessão de passo viva que não é de uma Ação nossa vira uma linha "de fora" no Andamento e
  na Ficha, tirada da leitura. Não é gravada.
- **Recuperação ao subir o servidor:**
  - aguardando volta para a fila;
  - executando com a sessão viva no motor é religada (`resume`);
  - executando sem sessão viva passa a confirmando;
  - confirmando segue conferindo, com o prazo intacto;
  - uma Ação **nunca** é reaberta em outra máquina.

### 3.7 Woodpecker (`src/woodpecker.js`)

- **Endereço e repositório:** saem do `url` de cada execução que a Ficha traz. O painel não precisa de mapa
  próprio. A primeira execução com url dá `origem` e `repo_id`, e um endereço que não bate com o host do token é
  recusado.
- **Token:** fica em `config.json` (0600) na chave `woodpecker.token`, junto com `woodpecker.host`. É preenchido
  num bloco "Woodpecker" dos Ajustes, só pelo Mac, como os outros Ajustes. Nunca vai ao navegador: o GET devolve
  só `configurado: true|false`.
- **Leituras:**
  - `GET /api/repos/<id>/pipelines/<n>` para os workflows e passos, com situação e duração;
  - `GET /api/repos/<id>/logs/<n>/<passo>` para as últimas 40 linhas do passo que falhou.

  Tudo com tempo-limite de 10 s. O 401 vira "o token do Woodpecker venceu; troque nos Ajustes".
- **Reexecutar:** `POST /api/repos/<id>/pipelines/<n>`, como uma Ação `reexecutar_pipeline`. A resposta traz o
  número novo, que entra em `changes` e é conferido como no 3.2.
- **Sem token:** a Ficha e a Ação mostram as execuções como hoje (status e link), sem passos nem Reexecutar.
- **Como entrou (#125):** a Ação aberta e a Ficha leem `GET /api/mesa/pipeline/<raia>/<pr>` depois de abrir, no lugar de o
  Pipeline vir junto no `GET /api/mesa/acao/<id>`: a leitura pode levar o `flow.sh` e o Woodpecker (até 10 s), e a
  Ação abre sem esperar. A rota dá o Pipeline de cada PR da Ficha que tem execução. O token é gravado por
  `GET/POST /api/ajustes/woodpecker` (o POST só pelo Mac), e o pedido não segue redirecionamento, para o cabeçalho não
  sair do host. O log vem da API em base64 (`data` como `[]byte`, da 2.x em diante). As 40 linhas do log vão a toda
  Tela com o token do painel, como o resto da Mesa: um segredo impresso no log do CI aparece nelas. O Pipeline é lido
  uma vez por abertura da Ação (o rodando não se atualiza com ela aberta) e não tem cache no Woodpecker.
- **Como entrou (#126):** o Reexecutar fica no cabeçalho do bloco Pipeline da Ação aberta e da Ficha, só com o token e
  só no PR do ambiente da caixa onde a Change está (a rota do Pipeline dá a `caixa` de cada PR), e no lugar do antigo
  ▶ pipeline das linhas `follow_*` da gaveta (o `GET /api/mesa` diz `woodpecker: true|false`). A Ação grava registrada,
  passa a executando, lê a execução do PR na Ficha e faz o `POST`; a execução nova (`{ numero, url }`) entra em
  `changes[0].execucao` na mesma transição que a leva a confirmando. Sem token o pedido dá 409 sem gravar; o Woodpecker
  que recusa, ou a Ficha sem execução, é Divergência. A conferência lê a execução nova a cada leitura: um workflow que
  falhou é Divergência (a exceção do ADR 0008: a falha do próprio ato é certa); um verde ao menos, nenhum rodando (o
  pulado por `when:` não segura) e o `deploy_*` no PR do ambiente depois do pedido validam; o resto espera os 30 min. Com
  o Pipeline rodando, o Reexecutar não aparece. Com ele, a `mesa_acao` não recebe mais linhas; o código que ainda a lia
  (a espera por vaga, o fim pelo registro, o `daRaia`) saiu no #127.

### 3.8 Rotas (`src/mesa-rotas.js`)

| Rota | O que faz |
|---|---|
| `POST /api/mesa/acao` | igual a hoje no corpo, mais `nota?` e `aparelho`. Devolve as Ações criadas (já `registrada`) ou 409 com a Ação ativa que bloqueia |
| `GET /api/mesa/acoes?raia=&ate=` | o Andamento (ativas, divergências e movimentos de fora) e, com `ate`, o histórico da Raia |
| `GET /api/mesa/acao/<id>` | a Ação com o histórico e a sessão |
| `GET /api/mesa/pipeline/<raia>/<pr>` | o Pipeline de cada PR da Ficha: o status e o link, e com o token os passos e o log (#125) |
| `POST /api/mesa/acao/<id>/cancelar` | só de aguardando |
| `POST /api/mesa/acao/<id>/refazer` | só de divergência: cria a Ação nova ligada |
| `POST /api/mesa/acao/<id>/resolver` | `{ nota }`, só de divergência e só com nota |

**Como entrou (#127):** o `GET /api/mesa/acoes?raia=` dá o Andamento da raia; com `ate` (ms), também `historico` (as
encerradas antes dele, validada, cancelada e resolvida, 20 por vez, a mais recente primeiro, com `encerradaEm`, a hora
do último evento) e `proximo` (o `ate` da página seguinte, `<ms>:<id>`, para duas encerradas no mesmo ms não se
perderem na virada, ou null). Os movimentos de fora continuam saindo da
leitura no front (#123), e a Mesa segue lendo o Andamento pelo `GET /api/mesa`; a rota nova serve o histórico. A
página do Projeto recebe `acoes` em `GET /api/projetos/<nome>`: as 20 mais novas de todas as raias do projeto.

Saem as rotas `cancelar`, `dispensar` e `script` antigas: o descarte vira Ação. O descarte do registro de uma Sessão
de passo, que a tabela do 3.2 não trazia, também vira Ação (`descartar_registro`, por script, valida quando o passo
sai do `step-session list`, prazo de 2 min), para a rota `script` sair inteira (#119). A `decisao` fica e passa a criar a Ação
`publicar_review` (publicar, trocar) ou `descartar_rascunho` (descartar). Cada mudança de Ação sobe o carimbo
`snapshot.mesa.versao`. Todas pedem o token e o Ajuste Abrir sessões, como hoje.

### 3.9 Telas (`public/mesa.js`, `mesa-view.js`, `mesa-ficha*.js`, CSS)

O canvas manda. A fileira "Mesa com estado das Ações" é o contrato; as cópias dos quadros vão para
`docs/redesign/mesa/`.

- **Andamento** entre o topo e as Raias, no painel largo e no celular (3 linhas e "mais N"). Ordem: Divergência,
  aguardando, executando, confirmando; os movimentos de fora por último, com borda tracejada.
- **Selo da Ação** no pé da Caixa e na linha da gaveta, no lugar do ▶, com o texto do Efeito esperado. Em
  confirmando, os três pontos; em Divergência, ⚠ e o link para a Ação.
- **Ação aberta:** a gaveta no painel largo e a folha no celular, com:
  - o que se esperava ao lado do que o Dev-flow mostra;
  - o Pipeline do Woodpecker;
  - quem, quando, como, por quê e o contexto;
  - o histórico;
  - a nota e os botões "Dar por resolvida" (só acende com a nota) e "Tentar de novo".
- **Topo:** a pílula ⚠ N ao lado de "sua vez", e "sincronizar tudo".
- **Raia:** a Sincronia no lugar de "auto 20 min".
- **Validação:** Validar e Reprovar na linha. Reprovar abre o campo do motivo, que é obrigatório. A coluna passa a
  dizer "validar ou reprovar".
- **Nota obrigatória** também em "publicar assim mesmo" e numa Ação repetida sobre a mesma Change no mesmo dia.
- **Cores** (decisão nova de interface, vai para `docs/interface.md` no PR):

  | Estado | Cor |
  |---|---|
  | executando | `--cb-rodando` |
  | confirmando | `--cb-terminou` |
  | validada | `--cb-parada` |
  | Divergência | `--cb-erro` com ⚠ |
  | aguardando, registrada, cancelada, de fora | neutro |

  Essas cores marcam a Ação pelo mesmo sentido da Situação, e o selo sempre traz o texto, nunca só a cor.
- A Demanda some da Mesa e da página do Projeto: o grupo "Demandas da Mesa" vira "Ações da Mesa", com o histórico.

### 3.10 Avisos

- Nasce um Aviso quando uma Ação vira Divergência. Ele é vigiado sempre e abre a Ação.
- O Aviso de "terminou" da sessão da Mesa sai, porque quem fala é a Ação. O de "esperando você" (pergunta, permissão)
  fica.
- Uma Ação validada não gera Aviso: ela só sai do Andamento.
- A linha da Change segue a Ação validada até a leitura da raia alcançar (o `recentes` do `GET /api/mesa`: as
  validadas depois da leitura mais velha, Fila ou rascunhos). Sem isso, o rascunho já publicado voltava como "sua vez"
  com o Publicar review de novo, por minutos, até a medição seguinte.

### 3.11 Documentação

`docs/interface.md` (cores da Ação), `docs/tecnico.md` (o motor com dono, a conferência, o Woodpecker),
`docs/redesign/mesa/` (cópias dos quadros) e `GLOSSARY.md` (já atualizado no estudo).

## 4. Critérios de aceite

1. O clique em ▶ grava a Ação como `registrada` antes de qualquer script ou sessão. Com o servidor derrubado logo
   depois, a Ação continua lá ao subir.
2. A Change mostra o selo do Efeito esperado na mesma resposta do clique, sem esperar medição. Um segundo pedido igual
   dá 409 e não abre sessão.
3. Um review real valida em até 1 min depois de a Sessão de passo sumir com o rascunho pronto, sem esperar a Fila.
4. Uma Train com uma Change cujo Pipeline falhou vira Divergência no prazo, nomeando a Change. As outras aparecem
   como confirmadas.
5. A Divergência não sai sozinha: só por "Tentar de novo" (Ação nova ligada) ou "Dar por resolvida" com nota. A rota
   recusa nota vazia.
6. Com o Dev-flow fora (cliente saindo com 3), nenhuma Ação vira Divergência por prazo. A Raia aparece como
   desatualizada com o motivo, e Ações novas dela ficam aguardando.
7. Com o servidor reiniciado com uma Ação executando, a sessão viva é religada e a morta passa a confirmando.
   Nenhuma Ação reabre em outra máquina.
8. Validar e Reprovar rodam sem sessão. Reprovar sem motivo é recusado. A recusa do Dev-flow (Pipeline em curso, falta
   de QA) vira Divergência com o texto dele.
9. Com o token do Woodpecker, a Ação de publicação e a Ficha mostram os passos e o log do que falhou. Reexecutar
   cria uma Ação e a confere. Sem token, nada quebra. O token nunca aparece em resposta HTTP nem em log.
10. O histórico de toda Ação mostra cada transição com hora e motivo, e nenhuma rota apaga linha de `acao_evento`.
11. A sessão aberta por uma Ação não cria Demanda. A Nova demanda continua igual.
12. A Mesa, a gaveta, a Ação aberta e o Andamento batem com o canvas no Chrome em 1440, 1280 e 1024 px e no celular a
    375 px, sem nada saindo da caixa (regra 5 do layout da Mesa). `npm test` passa, incluindo `test/estilo.test.js`.

## 5. Riscos

- **O formato de `events` muda numa versão nova do plugin.** O leitor tolera campo novo e avisa quando falta o tipo
  ou a data, como a Mesa já faz com o `--summary`.
- **A reconstrução da `sessao`** é a parte mais delicada da migração. Ela roda numa transação, conta as linhas antes
  e depois, e o teste cobre um banco com sessões de Demanda.
- **Os prazos (2, 5, 10 e 30 min) são chutes.** Ficam numa tabela só, para ajustar depois de usar.
- **O token do Woodpecker** é um segredo novo no Mac.

## Não verificado

- ~~O tipo exato do evento de review publicado~~ **Conferido em 11/12/2026** (#119), com `devflow.sh events <pr> --json`
  do jp 0.51.0 em PRs reais de Staging (#1257, #1258): o review publicado é o evento `review` (pedindo mudança) ou
  `approved` (aprovado), no PR de review, com `{ id, type, at, actor, origin, marker, body }` dentro de `events`.
  O `review` também nasce derivado pelo motor, do comentário de um Maintainer (`reference-events.md`).
- Em qual PR da Change o `events <pr>` traz o `deploy_staging` / `deploy_production` (#120). A Mesa lê o PR do
  ambiente: o de HML em Staging e o de PROD em Production. Se o Dev-flow os puser só no PR de review, a release e a
  Train viram Divergência no prazo: trocar o `pr` de cada Change em `acoesDoPedido` (`src/mesa-acoes.js`).
- O que é a Espera "confirmada" no conferir (3.2, #120): a Mesa valida o conferir com a Fila lida depois de a sessão
  parar, saindo ou não da Espera; a Fila não diz se a sessão conferiu.
- ~~Se `event.sh <pr> rejected --note` é o caminho do `flow reject`~~ **Conferido em 11/12/2026** (#124), só lendo a
  skill `flow` do jp 0.51.0 (`SKILL.md`, passo 4, e `reference-events.md`): o `flow reject "reason"` mede a Change
  (estado `6`, ou `6p` sem Staging), acha o PR de PROD e roda `scripts/lib/event.sh <PROD> reprovado --note "<motivo>"`.
  O `event.sh` traduz `reprovado` para `rejected` e grava pelo `devflow event`; o Dev-flow decide e recusa com a saída 1,
  sem gravar nada. Além disso, a skill só faz duas coisas: recusa sem motivo e, num Bundle, avisa os outros membros (a
  reprovação não se replica). A Mesa grava `rejected` direto, exige o motivo na tela e na rota e não dá o aviso do
  Bundle. O `validated` vai pelo `flow-validated.sh <PROD> --note`, que também chama o `event.sh`. A nota vai pelo
  stdin do script (`NOTA=$(cat)`) e nunca entra no texto do shell.
- As rotas da API do Woodpecker: **conferidas** em 12/12/2026 com o token do dono, em `ci.1beat.com.br` (Woodpecker
  3.21.0). O `GET /api/repos/<id>/pipelines/<n>` traz `workflows[].children[]` com `id`, `state`, `started` e
  `finished` (passo `skipped` vem sem `started`), e o `GET /api/repos/<id>/logs/<n>/<id do passo>` traz a lista com
  `data` em base64. **Não conferido:** se o `POST` (Reexecutar) devolve o `number` da execução nova; ele roda um
  Pipeline de verdade, então só na primeira reexecução que o dono pedir.
- O caso de Bundle no Validar: a skill pergunta a rede de segurança do `pr-open` antes do `validated`. A Mesa grava
  direto, e o Dev-flow avisa da réplica que faltar.
