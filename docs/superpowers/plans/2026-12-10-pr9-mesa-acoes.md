# PR 9 — As ações da Mesa: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Mesa passa a agir. Cada ▶ de uma caixa, de uma linha da gaveta ou da Ficha abre uma Demanda com uma Sessão do motor no modo Revisão (review) ou Publicação (release, Train, Pipeline, conferir a Espera), no clone da raia, na máquina da Escolha ou na outra. Sem vaga, a ação espera e abre quando uma sessão acaba. O fim do passo sai do registro local do plugin: a Demanda se conclui, a Fila é medida e chega o Aviso. Descartar o rascunho e descartar o registro rodam sem sessão. No celular, o ▶ aparece com o Ajuste Abrir sessões.

**Architecture:** A tabela `mesa_acao` (migração 7) guarda cada ação, do pedido ao fim. `src/mesa-acoes.js` decide (o que cada ação pede, os bloqueios, a fila de espera, o fim do passo) e age pela função comum `abrirDemanda`, tirada do fim de `handleDemanda`. `src/mesa-plugin.js` ganha as chamadas novas (registro local, descartes) no mesmo caminho do arquivo temporário. A medição passa a ler as Sessões de passo só no Mac, como a spec manda, e o registro local em cada máquina. No front, `public/mesa.js` diz os botões, as sessões da Mesa, a espera e os fins; `public/mesa-view.js` e a Ficha os desenham.

**Tech Stack:** Node ≥ 22.13 (ESM, `node:test`, `node:sqlite`), front em JS puro. Nenhuma dependência nova.

**Spec:** `docs/estudos/spec-pr8-mesa.md` (capítulo 1, PR 9; 3.7 a 3.10; critérios 14 a 20 do 4.3; prova com sessões reais). **ADR:** `docs/adr/0007-mesa-pelo-plugin-jp.md`. **Layout:** `docs/redesign/mesa/` (`Web-Mesa`, `Web-Mesa-Revisar`, `Web-Mesa-Staging`, `Web-Mesa-Estados`, `Web-Mesa-Estados-2`, `Web-Mesa-Ficha`, `Cel-Mesa-Caixa`). **Base:** `main` em `61ea1b6` (PR 8 #97 e #98).

**Onde:** esta worktree (`agitated-yalow-84658f`), branch `claude/heuristic-hofstadter-df2997`, a partir da `main` em `61ea1b6`. `npm test` na base: **1168 / 0**.

**Formato:** diferente do plano do PR 8, este não traz o diff inteiro de cada passo. Ele traz, por tarefa, os arquivos, as assinaturas, os testes que provam (com as asserções) e o código das partes que decidem. O diff fica no PR. Cada tarefa termina com `npm test` verde e um commit.

**Regras da execução:** nada de linha de atribuição em commit ou PR. Nunca imprimir chaves nem valores de `~/.claude/settings.json`, nem a chave do log-job. O painel é conferido só no Chrome, num painel de teste na porta 7790 com `PAINEL_DIR` temporário (`scripts/mesa-teste.mjs`). O painel instalado (7777) não é tocado. O plugin real só roda na prova da Task 16, só com `review` de um PR seu em rascunho, sem publicar.

---

## Decisão de hoje (10/12)

- **Validação fica só com o estado 6** (24 no jaguar-beta). O flow-desk mostra 33 em "With the Authors" porque soma o 4, o 6a e o 2; a Mesa não soma. Nada muda no PR 9.

## Desvios da spec (para aprovar)

1. **O fim do review e da Train é "a chave apareceu e sumiu"**, não "a chave não está lá". A `mesa_acao` ganha a coluna `vista`, ligada na primeira leitura em que a chave aparece. Sem ela, o fim não é dado.
   - **Por quê:** o `pr-review` do jp 0.51.0 pergunta antes do passo 1 num PR em Draft (`skills/pr-review/SKILL.md`: "In a Step session (`--session`), ask in it, before step 1"). A prova é justamente num PR seu em rascunho. Com a regra da spec, o primeiro `Stop` (a pergunta) acharia a chave ausente e concluiria a Demanda no meio. A spec já previa essa troca ("Não verificado").
   - **A Train `--only` que registra e fecha no mesmo turno:** para vê-la, o registro das ações rodando é lido **a cada minuto** enquanto a sessão trabalha (e não a cada 5). Uma Train com Pipeline leva bem mais que isso. A que registrar e fechar em menos de um minuto fica aberta com o Aviso "espera você", e você a conclui.
2. **A vigia não recebe `{ fimPelaMesa: true }` no `watch`.** Ela recebe um predicado `fimPorFora(id)`, que pergunta à `mesa_acao` se a sessão é de uma ação da Mesa. Assim a regra sobrevive ao painel reiniciar sem um segundo arquivo.
3. **As Sessões de passo do Dev-flow passam a ser lidas só no Mac** (a tabela da spec 3.3 já dizia isso), e o `machine` de cada uma vira a máquina do painel pelo `hostname` que o login guarda. O PR 8 rodava a lista em cada máquina e marcava cada passo com a máquina que leu. Com a vps-dev cadastrada, cada passo aparecia duas vezes, e um com a máquina errada.
4. **O corpo de `POST /api/mesa/acao` é `{ raia, acao, caixa?, prs?, maquina? }`, e `prs` são os números das Changes** (o `prod`, o que a Mesa mostra). O servidor acha cada linha na última leitura da caixa e escolhe o número do comando pela tabela 3.8 (`review`, `hml` ou `prod`). Change que não está mais na caixa dá 409, "a Change saiu da caixa; meça de novo". Assim nenhum número chega ao comando sem estar na Fila.
5. **Os rótulos do ▶ da caixa** saem do canvas:
   - Revisar: `review` com 1 livre, `revisar N` com mais;
   - Staging: `release` com 1, `Train (N)` com mais;
   - Production: `Train (N)`.
   - "Livre" é a Change fora da Espera, sem Sessão de passo viva, sem ação da Mesa em curso e, em Revisar, sem rascunho pronto.
6. **▶ pipeline** fica só nas linhas da gaveta cuja ação é `follow_staging` ou `follow_production` (Pipeline rodando ou falho), com o texto `▶ pipeline`. O canvas não desenha esse botão.
7. **O fim do passo aparece em dois lugares**, já que o canvas não diz onde fica o quadro "Quando o passo acaba":
   - no topo da gaveta da caixa da ação, as ações terminadas nas últimas 24 h;
   - na Ficha, no cartão "Demandas da Mesa sobre esta Change".
   - O título é o da Demanda, a linha de baixo é `raia · modo · máquina · duração` e o texto é o começo do resumo. Os botões "Ver o review ↗" e "Ver o Pipeline ↗" ficam de fora, porque o painel não tem esses endereços. Fica "Abrir a sessão".
8. **"Ligar a uma Demanda" fica fora do PR 9.** O `session.sh list --json` só devolve `chave`, `tipo`, `alvo`, `titulo`, `at`, `devflow_id` e `rascunho_pronto`, sem o id da sessão do Claude, e sem ele não há sessão para ligar. A linha mostra "fora da Mesa", como hoje.
9. **"Descartar o registro" aparece em toda Sessão de passo de fora da Mesa**, na gaveta, com a confirmação "só se a sessão não existe mais". O heartbeat velho não prova que a sessão morreu: a que espera você não manda sinal.
   - Se o login do passo é o seu e o host é uma máquina do painel, roda `session.sh discard <chave>` nessa máquina.
   - Senão, roda `devflow.sh step-session discard ID` no Mac.
10. **"Entrar na VPS"** (login vencido) é a ação `login`: uma Demanda Livre com `/jp:devflow login`, no clone da raia naquela máquina, gravada na `mesa_acao` sem chave.
11. **`conferir` e `conferir_todas`** importam `checkPrompt` e `batchCheckPrompt` do `flow-actions.mjs` do jp do Mac (`import()` do caminho do plugin). O jp falso ganha uma cópia mínima do arquivo.
12. **Quando uma ação vira `terminada` sem o registro:** ação sem chave cuja Demanda você concluiu, ou ação cuja sessão foi encerrada sem o fim do passo (o resumo diz isso). `cancelada` é só a da espera.
13. **Bloqueio a mais:** a mesma chave já pedida pela Mesa (esperando ou rodando) recusa, com "já pedida pela Mesa". Cobre o duplo clique antes de a sessão se registrar.
14. **Com o Dev-flow fora, os ▶ que abrem sessão somem** e a rota recusa, como no quadro Estados ("os ▶ voltam quando ele responder"). Os descartes continuam.
15. **Os ajustes de usabilidade do review (depois do PR 9, pedidos no teste dele):**
   - **Um ▶ review só, confirmado.** Os botões "no Mac", "na VPS Dev" etc. saem da linha. O ▶ review (da linha, da caixa, da Ficha e do pé do celular) abre a confirmação "Revisar o #N?" (`confirmar`, com um `corpo` opcional), que diz o que vai rodar e onde. Com mais de uma máquina, ela traz a escolha em rádios: "A Escolha decide" (marcada, a que tiver vaga) e cada máquina (abre já, mesmo no limite).
   - **Só as máquinas do projeto.** O `GET /api/mesa` manda em cada raia `clones`: os ids das máquinas com pasta cadastrada (`projeto_pasta`), sem o caminho. A escolha tira dela as que estão em `semClone`. Antes a tela não recebia as pastas e oferecia todas as VPS.
   - **"abrindo…" entre o clique e a sessão.** O POST leva uns segundos (lê as Sessões de passo e abre a sessão). Até ele voltar, a vista guarda a Change em `abrindo` (raia#Change → máquina): a linha diz "abrindo a sessão de review no Mac…" (ou "onde a Escolha sugerir"), com um aro girando, sem botões; a caixa diz "1 abrindo…" e tira a Change do ▶ dela.
   - **Em review em cima.** A gaveta de Revisar se divide em "Em review · N" (abrindo, esperando vaga, pela Mesa, de fora ou com rascunho) e "Para revisar · N" (ninguém revisando). A linha da sessão da Mesa diz a situação dela ("trabalhando", "o turno acabou", "pede você"), e o Clawd da linha tem a cor dela: o review que parou no cartão do mapa se acha na gaveta.
   - **A Ficha pela linha inteira.** A linha de cima de cada Change (número, título, idade) é um link para a Ficha, com "ficha ›" à direita e o hover.
   - **A trilha da Ficha no passo de review diz o que acontece de fato.** O passo `review` do plugin vai do self-review à Aprovação, então "atual" não quer dizer "em review". Com a Change em Revisar na Mesa, a nota do passo vem de `reviewDaChange` ("em review pela Mesa · Mac", "review feito, rascunho pronto", "em review por @x") ou, sem ninguém, "esperando um revisor · sua Vez", com o círculo tracejado e a frase "Ninguém está revisando ainda." Fora da Mesa fica a nota da Vez. A Change no passo de review, na corrente da Espera e no Bundle, é "no passo de review" (não "em review").

16. **O review pronto se decide pela linha, sem abrir a sessão (pedido no teste do PR 9).** Os reviews recentes acabam sempre do mesmo jeito: a sessão salva o rascunho com o veredito, mostra o texto e espera o OK. A decisão é só publicar como está, trocar o veredito ou desistir.
   - **Os motivos.** Onde há rascunho, a medição roda mais uma chamada, `relatorios`: um `jq` sobre `<git common dir>/flow/rascunhos/*.json` (o mesmo arquivo do `rascunho.sh`, que não tem um `show`). Do relatório saem a linha do Veredito, os `###` de Bloqueadores, Achados e Ressalvas (os de Bloqueadores marcados) e o que vem como "**Para o Revisor decidir: …**". O texto todo vai junto, até 30 mil caracteres. A falha dessa chamada não derruba a lista.
   - **Na linha.** Com um review da Mesa rodando, o rascunho salvo e a sessão parada, a linha diz "review pronto: aprovado · pela Mesa · Mac · esperando a sua decisão". Ela mostra o veredito numa régua (verde aprovado, vermelha pedindo mudanças), o resumo, até 4 motivos, o "Para você decidir" e "Ler o review inteiro". Os botões são "Publicar aprovado" ou "Publicar pedindo mudanças", "Pedir mudanças" ou "Aprovar" (trocar o veredito), "Descartar" e "Abrir a sessão", cada um com confirmação. O rascunho de fora da Mesa mostra os mesmos motivos e fica com o Publicar review e o Descartar de antes.
   - **A decisão vai à sessão.** `POST /api/mesa/decisao { raia, pr, decisao }` (publicar, trocar, descartar) escreve na sessão de review, pelo `motor.enviar`, o OK em texto ("OK pela Mesa: publique o review do #N como está no rascunho (aprovado) e feche o passo."). A sessão publica, põe as dependências no corpo e fecha o registro; o fim do passo segue o de sempre (Desvio 1). Sem review da Mesa rodando, sem rascunho ou com a sessão encerrada, 409. Enquanto a sessão trabalha, a linha volta ao status de sempre, sem os botões.

## O que a base tem e a spec não previa (resolvido no plano)

- **O `scriptDaMesa` grava a saída num arquivo temporário**, por causa do corte em 64 KB do `process.exit` do jp (#98). As chamadas novas entram em `CHAMADAS` e seguem o mesmo caminho, sem script à parte (Task 1).
- **O jp instalado no Mac é o 0.51.0.** Conferido nele: `session.sh list --json` e `discard <chave>`, `rascunho.sh discard <PR>`, `devflow.sh step-session discard ID`, `/jp:pr-review N --session` e `--publish`, `/jp:flow train staging|production [--only N] --session`, `/jp:flow pipeline --pr N`, e os exports `checkPrompt` e `batchCheckPrompt` de `skills/flow/scripts/flow-actions.mjs`. Nada da spec mudou de nome.
- **A Nova demanda confere a pasta com `pastaExiste` e o `claude` com `motor.disponivel()`.** As duas conferências vão para a função comum `abrirDemanda`, com as mesmas respostas (502 e 400) (Task 5).
- **O login guardado pela medição perde o `host`** que o `loginDaSaida` lê: passa a guardá-lo, para a tradução da Desvio 3 (Task 6).
- **O teste da migração em `test/banco.test.js` espera a versão 6**: passa a esperar a 7 (Task 2).

## Mapa de arquivos

| Arquivo | Muda | Responsabilidade |
|---|---|---|
| `src/mesa-plugin.js` | muda | chamadas `registros`, `descartar_rascunho`, `descartar_registro`, `descartar_passo`; `registrosDaSaida`; `passosDaSaida` guarda o sinal |
| `src/banco.js` | muda | migração 7 (`mesa_acao` com `vista`); os métodos da ação |
| `src/modos.js`, `public/modos.js`, `public/modos.css`, `public/cartao.js`, `public/tokens.css` | muda | Revisão e Publicação (`mesa: true`), fora da Nova demanda e da troca; o nome e a cor |
| `src/demandas.js` | muda | `pedidoDeDemanda` recusa os modos da Mesa |
| `src/escolha-maquina.js` | muda | a entrada `recusas` (login vencido) |
| `src/actions.js` | muda | `createAbrirDemanda`, tirada do fim de `handleDemanda` |
| `src/vigia.js` | muda | `fimPorFora(id)`: sem "terminou" e sem desligar no `done` |
| `src/mesa-medicao.js` | muda | passos só no Mac, com o host; registro local por máquina; leituras sob pedido para as ações |
| `src/mesa-acoes.js` | novo | o pedido de cada ação, os bloqueios, a espera por vaga, o fim do passo, os scripts |
| `src/mesa-rotas.js` | muda | `POST /api/mesa/acao`, `/script` e `/cancelar`; `acoes` e `podeAgir` no `GET /api/mesa` |
| `src/server.js` | muda | liga as ações; `onSessionChange`; o tique; `PAINEL_MESA_MODELO` |
| `public/mesa.js` | muda | puro: os ▶ da caixa e da gaveta, as sessões da Mesa, ⧗ esperando vaga, os fins, o "o ▶ volta quando…" |
| `public/mesa-view.js`, `public/mesa.css` | muda | os botões, a confirmação, o fim do passo, o ▶ no celular |
| `public/mesa-ficha.js`, `public/mesa-ficha-view.js` | muda | as ações da caixa e as Demandas da Mesa na Ficha |
| `test/fixtures/jp-falso/` | muda | `session.sh`, os descartes, `flow-actions.mjs` |
| `scripts/mesa-teste.mjs` | muda | `PAINEL_MESA_MODELO=haiku` e um registro falso por ação |
| `docs/tecnico.md`, `GLOSSARY.md` | muda | as rotas, a tabela, `PAINEL_MESA_MODELO`; "Espera por vaga" |

---

### Task 1: As chamadas novas do plugin (`src/mesa-plugin.js`)

**Files:** Modify `src/mesa-plugin.js`; Modify `test/mesa-plugin.test.js`.

- [ ] **Step 1: Os testes**
  - `scriptDaMesa('registros', { clone, plugin, vps })` roda `bash "$CLAUDE_PLUGIN_ROOT/skills/flow/scripts/session.sh" list --json` no clone, com o arquivo temporário e, na VPS, o nvm na frente (o `session.sh` chama o `devflow.sh` só no `discard`, mas o mesmo prefixo não custa).
  - `scriptDaMesa('descartar_rascunho', { clone, plugin, pr: 1163 })` → `… rascunho.sh discard 1163`; `pr: '1; rm'` lança "número do PR inválido".
  - `scriptDaMesa('descartar_registro', { clone, plugin, chave: 'esteira-hml' })` → `… session.sh discard esteira-hml`; `chave: 'review-0'`, `'esteira-x'` e `'review-1;x'` lançam "chave inválida".
  - `scriptDaMesa('descartar_passo', { clone, plugin, id: 'abc-123' })` → `… devflow.sh step-session discard abc-123`; id com espaço, `;`, `$` ou acima de 80 caracteres lança "id inválido".
  - `registrosDaSaida('[{"chave":"review-1175","tipo":"review","alvo":1175,"at":"…","devflow_id":"x","rascunho_pronto":false}]')` → `[{ chave: 'review-1175', tipo: 'review', alvo: 1175, em: '…', devflowId: 'x', rascunhoPronto: false }]`; linha sem `chave` válida fica de fora; texto que não é lista lança `tipo: 'formato'`.
  - `passosDaSaida` guarda `sinal` (o `heartbeat_at`).
- [ ] **Step 2:** `node --test test/mesa-plugin.test.js` → falha.
- [ ] **Step 3: O código.** As chamadas entram em `CHAMADAS` e em `TEMPOS` (30 s cada). A validação fica em `scriptDaMesa`, antes de montar:

```js
const CHAVE = /^(review-[1-9]\d{0,6}|esteira-(hml|prod))$/;
const ID_DO_PASSO = /^[\w-]{1,80}$/;
// …
registros: () => 'bash "$CLAUDE_PLUGIN_ROOT/skills/flow/scripts/session.sh" list --json',
descartar_rascunho: ({ pr }) => `bash "$CLAUDE_PLUGIN_ROOT/skills/pr-review/scripts/rascunho.sh" discard ${pr}`,
descartar_registro: ({ chave }) => `bash "$CLAUDE_PLUGIN_ROOT/skills/flow/scripts/session.sh" discard ${chave}`,
descartar_passo: ({ id }) => `bash "$CLAUDE_PLUGIN_ROOT/scripts/lib/devflow.sh" step-session discard ${id}`,
```

  As chamadas passam a receber o objeto (`CHAMADAS[chamada]({ pr, chave, id })`); `ficha` lê `pr` dele.
- [ ] **Step 4:** `npm test` → verde. Commit `feat(mesa): chamadas do registro local e dos descartes no plugin`.

### Task 2: A tabela das ações (`src/banco.js`, migração 7)

**Files:** Modify `src/banco.js`; Modify `test/banco.test.js`; Create `test/banco-mesa-acao.test.js`.

- [ ] **Step 1: Os testes**
  - A migração 7 cria `mesa_acao`; `PRAGMA user_version` passa a 7 (o teste da migração 3 troca 6 por 7).
  - `criarAcao({ id, projeto, repositorio, acao, caixa, pr, change, chave, maquina, estado: 'esperando', pedidaEm })` e `acao(id)` devolvem a linha em camelCase.
  - `mudarAcao(id, { estado: 'rodando', demandaId, maquina })` muda só os campos dados; `vista: true` grava 1.
  - `acoesAtivas()` → as `esperando` e `rodando`, da mais antiga para a mais nova.
  - `acoesDaRaia(projeto, repositorio, desde)` → as ativas e as terminadas ou canceladas depois de `desde`, sem diferença de maiúsculas no projeto.
  - `acaoDaDemanda(demandaId)` → a ação daquela Demanda, ou null.
  - Renomear o projeto (só a grafia, e o nome inteiro) mantém as ações; apagá-lo as apaga; apagar a Demanda deixa `demanda_id` nulo.
  - `estado` fora da lista é recusado pelo `CHECK`.
- [ ] **Step 2:** os testes falham.
- [ ] **Step 3: O código.** A tabela é a da spec 3.5 com três colunas a mais: `caixa` (a caixa do pedido, para o fim aparecer na gaveta certa), `change` (o `prod` da Change, a chave da Ficha) e `vista` (Desvio 1):

```sql
-- 7: as ações da Mesa (PR 9). Uma linha por ação; `pr` é o número do comando e `change` o da Change (o prod).
CREATE TABLE mesa_acao (
  id TEXT PRIMARY KEY,
  projeto TEXT NOT NULL COLLATE NOCASE REFERENCES projeto(nome) ON UPDATE CASCADE ON DELETE CASCADE,
  repositorio TEXT NOT NULL COLLATE NOCASE DEFAULT '',
  acao TEXT NOT NULL, caixa TEXT, pr INTEGER, change INTEGER, chave TEXT, maquina TEXT,
  estado TEXT NOT NULL CHECK (estado IN ('esperando', 'rodando', 'terminada', 'cancelada')),
  vista INTEGER NOT NULL DEFAULT 0,
  pedida_em INTEGER NOT NULL, demanda_id TEXT REFERENCES demanda(id) ON DELETE SET NULL,
  terminada_em INTEGER, resumo TEXT);
CREATE INDEX mesa_acao_estado ON mesa_acao (estado, pedida_em);
```

- [ ] **Step 4:** `npm test` → verde. Commit `feat(mesa): tabela mesa_acao (migração 7)`.

### Task 3: Os modos Revisão e Publicação

**Files:** Modify `src/modos.js`, `src/demandas.js`, `public/modos.js`, `public/modos.css`, `public/cartao.js`, `public/tokens.css`; Modify `test/modos.test.js`, `test/demandas.test.js`, `test/modos-tela.test.js`.

- [ ] **Step 1: Os testes**
  - `MODOS.revisao` e `MODOS.publicacao` existem com `mesa: true`, `leitura: false` e os modelos `opus` e `sonnet`; `primeiroPedido('revisao', p) === p` (sem instrução).
  - `pedidoDeDemanda({ …, modo: 'revisao' })` lança "o modo deve ser livre, investigacao ou analise".
  - `public/modos.js`: `nomeDoModo('revisao') === 'Revisão'`, `nomeDoModo('publicacao') === 'Publicação'`; `MODOS_DA_TELA` continua com os três de antes.
  - `metaDoCartao({ modo: 'publicacao', … })` começa com "Publicação".
- [ ] **Step 2:** falham.
- [ ] **Step 3: O código.**
  - `src/modos.js`: as duas entradas; `export const daMesa = (modo) => MODOS[modo]?.mesa === true`.
  - `pedidoDeDemanda`: `if (… || daMesa(modo)) throw …`. A troca de modo já recusa (só aceita os de leitura).
  - `public/modos.js`: um `NOMES` com os cinco modos para `nomeDoModo`; `MODOS_DA_TELA` não muda.
  - `public/tokens.css`: `--cb-mesa-revisao: #C3E88D; --cb-mesa-publicacao: #FFB38A` (a Ficha já usa os dois com valor de reserva). `public/modos.css`: `.motor-pilula.modo-revisao` e `.modo-publicacao` com a borda e o texto nessas cores.
  - `public/cartao.js`: `MODO` ganha os dois nomes.
- [ ] **Step 4:** `npm test` → verde. Commit `feat(modos): Revisão e Publicação, só pela Mesa`.

### Task 4: A Escolha recusa a máquina com o login vencido (`src/escolha-maquina.js`)

**Files:** Modify `src/escolha-maquina.js`; Modify `test/escolha-maquina.test.js`.

- [ ] **Step 1: Os testes**
  - `escolhaDoProjeto({ …, recusas: { 'vps-dev': 'o login do Dev-flow venceu' } })`: a vps-dev sai com `elegivel: false`, `filtro: 'recusa'` e esse motivo, e o Mac é a sugerida.
  - Sem `recusas`, o resultado é o de antes (o teste que já existe segue igual).
- [ ] **Step 2:** falham.
- [ ] **Step 3: O código.** `escolhaDoProjeto` recebe `recusas = {}` e põe `recusa: recusas[m.id] ?? null` em cada máquina. `filtroDe` confere, logo depois da pasta: `if (m.recusa) return ['recusa', m.recusa];`.
- [ ] **Step 4:** `npm test` → verde. Commit `feat(escolha): recusa por máquina`.

### Task 5: A função comum de abrir a Demanda (`src/actions.js`)

**Files:** Modify `src/actions.js`; Modify `test/actions.test.js`.

- [ ] **Step 1: Os testes** (os da Nova demanda que já existem seguem passando; mais estes, com o motor falso dos testes de `actions`):
  - `createAbrirDemanda(deps).abrir({ titulo, pasta, projeto, maquina, modelo, modo, pedido, vigiar })` com a pasta que não existe → lança `{ status: 400, message: 'a pasta … não existe na vps-dev; clone antes ou escolha outra máquina' }`; com a máquina que não responde → `{ status: 502 }`; com o motor indisponível → `{ status: 502 }`.
  - O caminho bom devolve `{ demandaId, sessionId }`, grava a Demanda com o projeto dado e chama `motor.abrir` com o modo e o modelo dados.
- [ ] **Step 2:** falham.
- [ ] **Step 3: O código.** O fim de `handleDemanda`, de `pastaExiste` até o `log`, vira:

```js
/**
 * Abre a Demanda e a sessão dela, com a pasta, o projeto e a máquina já resolvidos (a Nova demanda e a Mesa validam
 * cada uma o seu lado). Lança Error com `status` (400 pasta que não existe, 502 máquina ou claude fora) ou o erro do motor.
 */
export function createAbrirDemanda({ banco, motor, pastaExiste, vigia, log }) {
  return async function abrirDemanda({ titulo, pasta, projeto, maquina, modelo, modo, pedido, vigiar = false, conferirPasta = true }) { … };
}
```

  `handleDemanda` chama `abrirDemanda` (com `conferirPasta: !parent`) e traduz: erro com `status` vira `sendJson(res, status, …)`, o resto vai para `sendMotorError`. O `panel.adopt` da filha fica em `handleDemanda`.
- [ ] **Step 4:** `npm test` → verde. Commit `refactor(actions): abrirDemanda comum à Nova demanda e à Mesa`.

### Task 6: A medição lê os passos no Mac e o registro em cada máquina (`src/mesa-medicao.js`)

**Files:** Modify `src/mesa-medicao.js`; Modify `test/mesa-medicao.test.js`.

- [ ] **Step 1: Os testes** (runner falso, como os do PR 8):
  - Com o Mac e a vps-dev, `step-session list` roda **só no Mac**; o passo com `machine: 'vps-dev-host'` sai com `maquina: 'vps-dev'` quando o login da vps-dev leu `host vps-dev-host`, e com `maquina: null` (e `host` mantido) quando nenhum host bate. Um passo aparece uma vez.
  - `session.sh list` roda em cada máquina com o clone; `estado(id).registros` traz `{ maquina, chave, tipo, alvo, em, devflowId }` de todas.
  - `logins()` guarda o `host`.
  - `passosAgora(id)` roda o `step-session list` na hora (1 s) e devolve os passos traduzidos, ou lança o erro do plugin (`tipo: 'fora'` com o código 3).
  - `registrosAgora(id, maquina)` roda o `session.sh list` naquela máquina e devolve as chaves; a falha lança (quem chama não decide nada).
  - `rodar(id, maquina, chamada, extra)` roda um script da Mesa no clone daquela máquina (os descartes da Task 7).
- [ ] **Step 2:** falham.
- [ ] **Step 3: O código.** `lerPassos` se divide: `lerPassosDoDevflow(raia, e, mac, plugin)` (uma vez por medição, no Mac) e `lerDaMaquina(raia, e, m, plugin)` (rascunhos e registros). A tradução:

```js
/** O `machine` do Dev-flow é o hostname: vira a máquina do painel pelo host que o login de cada uma leu. */
const maquinaDoHost = (host) => Object.entries(Object.fromEntries(logins)).find(([, l]) => l.host && l.host === host)?.[0] ?? null;
```

- [ ] **Step 4:** `npm test` → verde. Commit `fix(mesa): Sessões de passo lidas só no Mac, registro local em cada máquina`.

### Task 7: As ações (`src/mesa-acoes.js`)

**Files:** Create `src/mesa-acoes.js`; Create `test/mesa-acoes.test.js`.

A parte pura (exportada e testada à parte) e o `createMesaAcoes(deps)`.

**A parte pura:**

```js
/** O que cada ação pede (spec 3.8). `n` é o número do comando; `ambiente` 'hml' | 'prod'. */
export function pedidoDaAcao(acao, { pr, ambiente, n, raia, prompt }) { … }
//   review          → { modo: 'revisao',    pedido: `/jp:pr-review ${pr} --session`,  chave: `review-${pr}`,        titulo: `Review #${pr} · ${raia}` }
//   publicar_review → { modo: 'revisao',    pedido: `/jp:pr-review ${pr} --publish`,  chave: null,                  titulo: `Publicar review #${pr} · ${raia}` }
//   release         → { modo: 'publicacao', pedido: `/jp:flow train ${amb} --only ${pr} --session`, chave: `esteira-${ambiente}`, titulo: `Publicar #${pr} em HML|PROD · ${raia}` }
//   train           → { modo: 'publicacao', pedido: `/jp:flow train ${amb} --session`, chave: `esteira-${ambiente}`,  titulo: `Train Staging|Production · ${raia} (${n})` }
//   pipeline        → { modo: 'publicacao', pedido: `/jp:flow pipeline --pr ${pr}`,   chave: null,                  titulo: `Pipeline #${pr} · ${raia}` }
//   conferir        → { modo: 'publicacao', pedido: prompt (checkPrompt), chave: null,  titulo: `Conferir a Espera #${pr} · ${raia}` }
//   conferir_todas  → { modo: 'publicacao', pedido: prompt (batchCheckPrompt), chave: null, titulo: `Conferir a Espera (${n}) · ${raia}` }
//   login           → { modo: 'livre',      pedido: '/jp:devflow login', chave: null, titulo: `Login do Dev-flow · <máquina>` }

/** As ações de um pedido da rota: uma por Change (`review` com vários PRs vira várias), na ordem da caixa. Lança 400/409. */
export function acoesDoPedido(raia, corpo) { … }

/** O bloqueio de uma ação (spec 3.8 e Desvio 13): o texto da recusa, ou null. */
export function bloqueio(acao, { passos, ativas, maquinas }) { … }
//   review de N: passo vivo de review do mesmo PR → `em review por @x na <máquina>`
//   release/train: Train viva no repositório, de qualquer ambiente → `Train de Staging viva na <máquina>`
//   ação da Mesa esperando ou rodando com a mesma chave → 'já pedida pela Mesa'

/** O fim do passo pelo registro (Desvio 1): 'fim' (vista e sumiu), 'vivo' (está lá) ou 'antes' (ainda não apareceu). */
export function fimPeloRegistro(acao, chaves) {
  if (chaves.includes(acao.chave)) return 'vivo';
  return acao.vista ? 'fim' : 'antes';
}
```

**O `createMesaAcoes(deps)`:** `deps` = `{ banco, medicao, raias, abrirDemanda, escolher, motor, store, avisar, prompts, modelo, agora, log, onError }`, onde `escolher(raia, { recusas })` devolve a sugerida da Escolha com os clones da raia, `avisar(aviso)` manda o Aviso de sessão (vigia → push) e `prompts()` importa `checkPrompt` e `batchCheckPrompt` do jp do Mac.

- **`pedir(corpo)`** (a rota):
  1. `acoesDoPedido` (a Change tem de estar na caixa da última leitura; com o Dev-flow fora, recusa).
  2. `medicao.passosAgora(raia)` e `bloqueio` de cada ação. Bloqueada: com uma ação só, 409 com o texto; com várias, as bloqueadas ficam de fora e voltam em `recusadas`.
  3. Cada ação vira uma linha `esperando`. Depois abre **uma de cada vez**: a máquina é a do corpo (vai mesmo no limite, porque você pediu), a do rascunho (`publicar_review`) ou a sugerida pela Escolha com as recusas do login vencido. Sem máquina, a linha fica `esperando`.
  4. Abrir é `abrirDemanda({ titulo, pasta: clone da máquina, projeto, maquina, modelo, modo, pedido, vigiar: true })`; a linha vai a `rodando` com a Demanda e a máquina. Se abrir falha, a linha vira `cancelada` com o erro no `resumo`, e as outras seguem.
  5. Devolve `{ abertas, esperando, recusadas }`.
- **`tentarEspera()`** (no fim de cada sessão do motor e a cada minuto): a mais antiga primeiro; os bloqueios valem de novo (bloqueada vira `cancelada` com o motivo); para na primeira sem vaga.
- **`aoMudarSessao(antes, depois, evento)`** (do `onSessionChange`): com `Stop` ou `StopFailure` numa sessão de uma ação `rodando`:
  - **Com chave:** lê `registrosAgora` na máquina da ação (falhou: não decide). `vivo` → grava `vista`, Aviso "espera você". `fim` → `motor.concluir(demanda)`, `resumo` = o último texto do Claude (`motor.conversa`, até 2000 caracteres), `terminada`, mede a Fila, Aviso "terminou". `antes` → Aviso "espera você". Com `StopFailure`, nada se conclui: a vigia já avisa o erro.
  - **Sem chave:** mede a Fila; a Demanda fica aberta.
  - Com `ended`: chama `tentarEspera()`.
- **`tique()`** (a cada minuto): `tentarEspera()`; lê o registro das ações com chave cuja sessão está trabalhando (para ligar `vista`, Desvio 1) e das paradas a cada 5 min (para o fim achado fora de um `Stop`); a ação cuja Demanda foi concluída por você, ou cujas sessões estão todas encerradas, vira `terminada` (Desvio 12).
- **`cancelar(id)`**: só a `esperando` vira `cancelada`.
- **`script({ raia, script, alvo })`**: `descartar_rascunho` (alvo = PR) roda na máquina do rascunho, pela lista guardada; `descartar_registro` (alvo = id do passo do Dev-flow) segue a Desvio 9. Depois mede a raia de novo (`tipo: 'passos'`).
- **`daRaia(raia)`** (para o `GET /api/mesa`): as ações ativas e as das últimas 24 h, com `sessionId` e `situacao` da sessão (do `store`) e a posição na fila de espera.
- **`fimPorFora(sessionId)`**: a sessão é de uma ação com chave?

- [ ] **Step 1: Os testes** (banco `:memory:`, runner, motor, store e Escolha falsos):
  - **review (crit. 14):** `pedir({ raia: 'jaguar-beta', acao: 'review', prs: [1016] })` abre uma Demanda "Review #1015 · BETA" (o número do comando é o `review` da linha) no modo `revisao`, com `opus`, no clone do Mac, e a linha fica `rodando`.
  - **fim (crit. 15):** `Stop` com o registro `review-1015` presente → `vista`, Aviso `waiting`, Demanda aberta. `Stop` seguinte com o registro sumido → `motor.concluir`, `resumo` com o último texto, Fila pedida, Aviso `done`. Com `step-session list` saindo com código 3 o fim é o mesmo (ele não é lido no fim). Um passo do Dev-flow com outro id e o registro local sumido conclui do mesmo jeito; um registro presente com outro `devflow_id` não conclui nada.
  - **antes (Desvio 1):** `Stop` sem a chave e sem `vista` → Aviso `waiting`, nada concluído.
  - **revisar todas (crit. 16):** 13 PRs, limite 4 por máquina, Mac e vps-dev → 8 `rodando` (4 e 4) e 5 `esperando`, abertas uma de cada vez. Uma sessão `ended` puxa a mais antiga da espera.
  - **bloqueio (crit. 17):** com a Train de Staging viva na vps-dev, `release` em Staging e `train` em Production recusam com "Train de Staging viva na vps-dev"; review de um PR em review por outro recusa com o login e a máquina; a mesma chave pedida duas vezes recusa a segunda.
  - **login vencido (crit. 18):** com o login da vps-dev `vencido`, as 8 ações de um "revisar todas" só vão para o Mac (4) e o resto espera.
  - **scripts (crit. 19):** `descartar_rascunho` do #1163 roda `rascunho.sh discard 1163` na máquina do rascunho; `descartar_registro` de um passo seu na vps-dev roda `session.sh discard esteira-hml` lá; de outro login, `devflow.sh step-session discard <id>` no Mac. Depois de descartar o registro da Train, uma `train` nova abre.
  - **rascunho na VPS (crit. 19):** com o rascunho do #1163 na vps-dev, `publicar_review` abre na vps-dev mesmo com o Mac sugerido.
  - **modelo:** com `modelo: 'haiku'` (o `PAINEL_MESA_MODELO`), Revisão e Publicação abrem com `haiku`.
- [ ] **Step 2:** falham. **Step 3:** o código. **Step 4:** `npm test` → verde. Commit `feat(mesa): as ações, a espera por vaga e o fim do passo`.

### Task 8: A vigia deixa o fim para a Mesa (`src/vigia.js`)

**Files:** Modify `src/vigia.js`; Modify `test/vigia.test.js`.

- [ ] **Step 1: Os testes:** com `fimPorFora: (id) => id === A`, uma sessão `A` vigiada que vai a `idle` não gera Aviso e continua vigiada; o pedido (`waiting`) e o `error` geram o Aviso de sempre. Outra sessão segue como antes.
- [ ] **Step 2:** falham. **Step 3:** em `observe`, `if (kind === AVISO.DONE && fimPorFora(id)) return null;` antes de entregar. `avisoOf` passa a ser usado pela Mesa (já é exportado).
- [ ] **Step 4:** `npm test` → verde. Commit `feat(vigia): o terminou das sessões da Mesa é da Mesa`.

### Task 9: As rotas (`src/mesa-rotas.js`)

**Files:** Modify `src/mesa-rotas.js`; Modify `test/mesa-rotas.test.js`.

- [ ] **Step 1: Os testes**
  - `POST /api/mesa/acao`, `/api/mesa/script` e `/api/mesa/cancelar` pedem o token e o Ajuste `launch` (401 e 403).
  - Corpo torto: `raia` fora da Mesa, `acao` fora da lista, `caixa` fora de staging/production nas que pedem, `prs` com algo que não é inteiro de até 7 dígitos, `maquina` fora da lista, `script` desconhecido, `alvo` torto → 400, sem chegar ao runner nem ao motor (runner falso que falha se for chamado).
  - O caminho bom devolve o que `mesaAcoes.pedir` devolveu; o erro com `status` vira esse status.
  - `GET /api/mesa` traz `podeAgir` (launch ligado e motor disponível) e, em cada raia, `acoes`, sem caminho de máquina.
- [ ] **Step 2:** falham. **Step 3:** a `ROTA` ganha `acao|script|cancelar`; as três são POST. **Step 4:** `npm test` → verde. Commit `feat(mesa): rotas das ações e dos scripts`.

### Task 10: A Mesa age no servidor (`src/server.js`)

**Files:** Modify `src/server.js`.

- [ ] **Step 1:** liga tudo:
  - `const abrirDemanda = createAbrirDemanda({ banco, motor, pastaExiste, vigia, log })`, passada também ao `createActionRoutes`.
  - `escolher(raia, { recusas })` chama `escolhaDoProjeto` com `{ nome: raia.projeto, pastas: <clones sem os que faltam> }` e as mesmas dependências da rota de escolha (`sessoesPorMaquina(store.all())`, `ajustesDaEscolha`, a Carga, `redes.estado`).
  - `avisar(aviso)` = `log(avisoLine(aviso)); push.notify(pushAviso(aviso))`, o mesmo caminho da vigia.
  - `createVigia({ …, fimPorFora: (id) => mesaAcoes?.fimPorFora(id) ?? false })`.
  - `onSessionChange` chama `mesaAcoes.aoMudarSessao(before, after, event)`.
  - O tique de um minuto da medição chama também `mesaAcoes.tique()`.
  - `PAINEL_MESA_MODELO` (só `opus`, `sonnet` ou `haiku`; o resto é ignorado com uma linha no log).
- [ ] **Step 2:** `npm test` → verde; o painel de teste sobe (`node scripts/mesa-teste.mjs`) e `GET /api/mesa` responde com `podeAgir`. Commit `feat(mesa): as ações ligadas no servidor`.

### Task 11: Os botões na parte pura da tela (`public/mesa.js`)

**Files:** Modify `public/mesa.js`; Modify `test/mesa-tela.test.js`.

- [ ] **Step 1: Os testes** (os dados do canvas, no formato do `GET /api/mesa`):
  - `caixasDaRaia` dá a cada caixa `botao`: `{ t: 'revisar 12', acao: 'review', prs: [...] }` em Revisar com 14 e 2 em review; `{ t: 'release', acao: 'release', caixa: 'staging', prs: [n] }` em Staging com 1; `{ t: 'Train (2)', acao: 'train', caixa: 'production' }` em Production com 2 livres; nenhum na Validação.
  - Sem `podeAgir`, com a raia "só para ler", "formato novo", "Dev-flow fora" ou "sem plugin": nenhum `botao`. "Medindo" mantém.
  - Com uma Train viva (de fora ou da Mesa) em qualquer ambiente: sem `botao` em Staging e Production; a linha de Production diz "validadas em Staging · o ▶ volta quando a Train de Staging acabar".
  - As ações da Mesa rodando entram em `sessoes` com a borda do modo (Clawd cheio) e a situação da sessão; as esperando viram o selo `⧗ 5 esperando vaga`; a caixa com sessão da Mesa fica `run`.
  - Um passo do Dev-flow que é de uma ação da Mesa (mesma chave e mesma máquina) não aparece de novo como "fora da Mesa".
  - `gaveta`: cada linha ganha `botoes` como no canvas:
    - Revisar livre: `▶ review` e, no hover, `no <outra máquina>`;
    - rascunho pronto: `Abrir a sessão` (com sessão da Mesa), `Publicar review`, `Descartar`;
    - em review pela Mesa: `Abrir a sessão`;
    - esperando vaga: o status `⧗ esperando vaga, 2ª da fila · abre na primeira máquina que liberar` e `Cancelar`;
    - review fora da Mesa: o status de hoje e `Descartar o registro`;
    - Staging/Production livre sem Train: `▶ release`; com ação `follow_*`: `▶ pipeline`; Em Espera: `▶ conferir a linha` e, no hover, `publicar assim mesmo`;
    - cabeça: `▶ revisar N` e a nota "abre onde a máquina sugerir"; `▶ conferir todas N` no bloco Em Espera; os rascunhos sem uso com `Descartar`.
  - `gaveta(...).fins`: as ações terminadas nas últimas 24 h daquela caixa, com título, `onde`, resumo cortado e a situação (terminou ou erro).
  - `estadoDaRaia` com login vencido traz o botão `{ t: 'Entrar na VPS', acao: 'login', maquina }` quando a máquina vencida não é o Mac.
- [ ] **Step 2:** falham. **Step 3:** o código. **Step 4:** `npm test` → verde. Commit `feat(mesa): os botões na parte pura da tela`.

### Task 12: Os botões na vista (`public/mesa-view.js`, `public/mesa.css`)

**Files:** Modify `public/mesa-view.js`, `public/mesa.css`.

- [ ] **Step 1:** a caixa troca o espaço vazio do pé pelo ▶ quando há `botao` (o canvas: `.bt` na largura da caixa, 34 px). O Clawd da sessão da Mesa usa a borda do modo (`--cb-mesa-revisao`, `--cb-mesa-publicacao`) e a cor da Situação.
- [ ] **Step 2:** a gaveta desenha `botoes` (classes `cheio`, `aceso`, `leve`, `so-hover`), o bloco dos fins (o cartão do quadro Estados) e o "Cancelar".
- [ ] **Step 3:** cada botão faz `POST /api/mesa/acao` (ou `/script`, `/cancelar`) e mostra o erro da resposta na própria gaveta, numa linha (o 409 do bloqueio diz a máquina). Os descartes, o "publicar assim mesmo" e o "revisar N" com mais de 4 pedem confirmação (`confirmar` de `public/confirmacao.js`), com o texto do que vai rodar e onde. "Abrir a sessão" vai a `#sessao=<id>`.
- [ ] **Step 4:** no celular, a caixa em tela cheia (`Cel-Mesa-Caixa`) mostra o ▶ no pé com a nota "abre uma Demanda por Change, na máquina que a Escolha sugerir", só com `podeAgir`.
- [ ] **Step 5:** `npm test` → verde (o teste de interface local e o de tokens). Commit `feat(mesa): os botões na Mesa e no celular`.

### Task 13: A Ficha age (`public/mesa-ficha.js`, `public/mesa-ficha-view.js`)

**Files:** Modify `public/mesa-ficha.js`, `public/mesa-ficha-view.js`, `public/mesa-ficha.css`; Modify `test/mesa-ficha.test.js`.

- [ ] **Step 1: Os testes:** a Ficha do #1170 (em Espera, Staging) traz os botões `▶ conferir a Espera` e `publicar assim mesmo`; uma Change livre em Revisar, `▶ review`; e `demandas` com as ações da Mesa cujo `change` é o PR (título, situação, endereço da sessão).
- [ ] **Step 2:** falham. **Step 3:** o código; os botões usam o mesmo `agir` da vista da Mesa (passado pela `createMesaView`). **Step 4:** `npm test` → verde. Commit `feat(mesa): ações e Demandas da Mesa na Ficha`.

### Task 14: O jp falso age (`test/fixtures/jp-falso`, `scripts/mesa-teste.mjs`)

**Files:** Create `test/fixtures/jp-falso/skills/flow/scripts/session.sh`, `test/fixtures/jp-falso/skills/flow/scripts/flow-actions.mjs`; Modify `jp-falso.mjs`, `scripts/mesa-teste.mjs`.

- [ ] **Step 1:** o `jp-falso.mjs` responde a `registro list --json` (os registros de `dados/registros/<repositório>.json`, que o teste escreve e apaga), a `registro discard <chave>` (apaga), a `rascunho discard <PR>` e a `devflow step-session discard <id>` (só respondem ok). O `flow-actions.mjs` falso exporta `checkPrompt` e `batchCheckPrompt` com o texto do 0.51.0.
- [ ] **Step 2:** o `mesa-teste.mjs` passa `PAINEL_MESA_MODELO=haiku`. As sessões que a Mesa abre no painel de teste usam o `claude` do Mac com o `HOME` temporário: elas abrem e respondem que o comando `/jp:*` não existe (não há plugin no `HOME` de teste). Isso basta para ver a Demanda, a sessão e o fim na tela; o fim é simulado escrevendo e apagando o registro falso.
- [ ] **Step 3:** `npm test` → verde. Commit `test(mesa): jp falso com registro local e descartes`.

### Task 15: Prova no Chrome (critérios 14 a 20, com o jp falso)

Painel de teste na 7790 (`node scripts/mesa-teste.mjs`), Chrome a 1440 px e a 375 px (emulador).

- [ ] ▶ review numa linha do BETA abre a Demanda "Review #N · BETA" em Revisão, e a caixa mostra o Clawd com a borda verde (crit. 14).
- [ ] Escrever o registro `review-N` falso, esperar o fim de turno: Aviso "espera você"; apagar o registro e mandar uma mensagem: a Demanda se conclui, a Fila é medida, o cartão do fim aparece na gaveta (crit. 15).
- [ ] "▶ revisar 12" com o limite do Mac em 4 nos Ajustes: 4 abrem, 8 esperam com ⧗; Cancelar uma tira da fila (crit. 16, com uma máquina só no painel de teste).
- [ ] A Train de Staging viva do jp falso (na vps-dev) esconde os ▶ de Staging e Production, e a caixa de Production diz que o ▶ volta (crit. 17).
- [ ] Descartar um rascunho sem uso e o registro da Train pedem confirmação e somem na medição seguinte; depois disso o ▶ Train volta (crit. 19).
- [ ] A Nova demanda não oferece Revisão nem Publicação; o detalhe da sessão da Mesa mostra a pílula "Revisão" verde (crit. 20).
- [ ] `node scripts/mesa-transbordo.mjs` nas quatro larguras sai com zero, com os botões novos.
- [ ] O console sem erro.
- O critério 18 (login vencido na vps-dev) fica no teste da Task 7: o painel de teste não tem a vps-dev.

### Task 16: Prova com sessões reais

Painel de teste na 7790 com `PAINEL_DIR` temporário, o `HOME` real (o jp 0.51.0 e o login do Dev-flow), `PAINEL_MESA_MODELO=haiku`, `PAINEL_CARGA=0`, `PAINEL_DESCOBRIR=0`, `LOG_JOB_URL=`. O cadastro de teste só tem o `BETA`, com o clone do Mac.

- [ ] Escolher, com você, um PR seu em rascunho no jaguar-beta que esteja em Revisar.
- [ ] ▶ review nele. Conferir: a sessão pergunta "Review it anyway?" (Draft) **antes** de registrar, e a Demanda **não** se conclui (Desvio 1).
- [ ] Responder sim. A sessão registra `review-N` (a caixa mostra o Clawd da Mesa e não "fora da Mesa"), revisa e salva o rascunho; Aviso "espera você".
- [ ] **Não publicar.** Descartar o rascunho pela gaveta (script) e encerrar a sessão; conferir que o registro local foi fechado (ou descartá-lo pela gaveta) e que a Demanda e a ação terminam.
- [ ] Anotar no PR o que a prova respondeu dos "Não verificado" da spec: a sessão do motor roda o `--session` inteiro? O hostname do Mac no `machine` bate com o `host` lido?

### Task 17: Documentação

- [ ] `docs/tecnico.md`: a tabela `mesa_acao`, as três rotas, `PAINEL_MESA_MODELO`, as chamadas novas ao plugin e o fim do passo.
- [ ] `GLOSSARY.md`: **Espera por vaga** (a ação da Mesa que espera uma máquina com vaga).
- [ ] Commit `docs(mesa): as ações da Mesa`.

### Task 18: O PR

- [ ] **Perguntar antes** do push e do PR. Corpo em português, sem linha de atribuição, com os desvios aprovados, as capturas da Task 15 e o resultado da Task 16.

## Revisão do plano

- Cobre os itens do PR 9 (capítulo 1): modos (Task 3), botões (11 a 13), fila de espera e fim do passo (7), convivência (6 e 11), scripts (7 e 9), celular (12).
- Critérios: 14 e 15 (Tasks 7 e 15), 16 (7 e 15), 17 (7 e 15), 18 (4 e 7), 19 (7 e 15), 20 (3 e 15); prova real (16).
- Fica fora: "Ligar a uma Demanda" (Desvio 8) e os links do fim do passo para o GitHub (Desvio 7).
