# A Mesa com estado das Ações: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Objetivo:** cada clique da Mesa vira uma Ação gravada antes de rodar, com estado próprio, Efeito esperado desde
o clique e confirmação no Dev-flow em segundos. O que o Dev-flow não confirma vira Divergência, que só o dono
encerra. A Validação ganha Validar e Reprovar, e o Pipeline ganha os passos, o log e Reexecutar pelo Woodpecker.

**Arquitetura:**

- `src/acoes.js` é a máquina de estado pura: Ação mais fato dá estado novo mais histórico. Também guarda o catálogo
  (3.1 e 3.2 da spec).
- `src/acoes-conferencia.js` transforma as leituras (cliente do Dev-flow, rascunhos, Woodpecker) em fatos.
- `src/mesa-acoes.js` fica só com as regras do `jp` que já tem e passa a executar por `motor.abrir` com dono `acao`,
  sem Demanda.
- A migração 9 cria `acao` e `acao_evento`, reconstrói a `sessao` com `acao_id` e arquiva a `mesa_acao`.
- No front, `public/mesa.js` modela o Andamento, os selos e a Ação aberta, e as views desenham o que o canvas mostra.

**Tecnologia:** Node ≥ 22.13 (ESM, `node:test`, `node:sqlite`), front em JS puro. Nenhuma dependência nova.

**Documentos:**

- **Spec:** `docs/estudos/spec-mesa-acoes.md`.
- **Estudo:** `docs/estudos/mesa-acoes-com-estado.md`.
- **ADR:** `docs/adr/0008-mesa-com-maquina-de-estado-das-acoes.md`.
- **Layout:** os quadros `Web-Mesa-Acoes`, `Web-Mesa-Acao`, `Web-Mesa-Acao-Estados`, `Cel-Mesa-Acoes` e
  `Cel-Mesa-Acao` do canvas (cópias em `docs/redesign/mesa/` na Task 1).

**Onde:** worktree `igor-project-review-7e4f56`, branch `claude/quirky-lamarr-ac1aad`, a partir da `main` em
`bdd1ba3`. `npm test` na base dá **1239 / 0**.

**Formato:** o mesmo do plano do PR 9. Cada tarefa traz os arquivos, as assinaturas, os testes que provam (com as
asserções) e o código das partes que decidem. O diff fica no PR. Cada tarefa termina com `npm test` verde e um
commit.

**Regras da execução:**

- Nada de linha de atribuição em commit ou PR.
- Nunca imprimir o token do Woodpecker, as chaves de `~/.claude/settings.json` nem a sessão do Dev-flow.
- O painel é conferido só no Chrome, num painel de teste na porta 7790 com `PAINEL_DIR` temporário
  (`scripts/mesa-teste.mjs`). O painel instalado (porta 7777) não é tocado.
- O plugin real só roda na prova da Task 14: `review` de um PR seu em rascunho, sem publicar, e Validar só se você
  apontar um PR.
- Interface: antes de cada tarefa de tela, `docs/interface.md` e a skill do assunto (`better-*`); antes do PR, o
  `/interface-review` pedido ao dono.

---

## Task 0: conferir o que a spec deixou em aberto

**Arquivos:** nenhum de código. As respostas entram na spec ("Não verificado"), no mesmo commit.

- [ ] Ler o `events <pr> --json` de um PR com review publicado num repositório da Mesa (Mac, clone do BETA) e anotar
  o `type` do aprovado e do pedido de mudança.
- [ ] Ler `skills/flow/SKILL.md` do jp e anotar o caminho do `flow reject` (se é `event.sh <pr> rejected --note`).
- [ ] Com o token que o dono puser nos Ajustes (depois da Task 11), conferir `GET /api/version` e
  `GET /api/repos/<id>/pipelines/<n>` do Woodpecker. Até lá, as Tasks 11 e 12 trabalham com o falso.
- [ ] Commit: `docs(mesa): fatos conferidos para as Ações`.

## Task 1: as cópias do canvas e a regra de cor

**Arquivos:** `docs/redesign/mesa/{Web-Mesa-Acoes,Web-Mesa-Acao,Web-Mesa-Acao-Estados,Cel-Mesa-Acoes,Cel-Mesa-Acao}.dc.html`
e `docs/interface.md` (seção Cor e Situação).

- [ ] Copiar os 5 quadros do canvas (o `read_file` com `paths` do artefato).
- [ ] Em `docs/interface.md`, acrescentar: "As cores de Situação também marcam o estado da **Ação**, pelo mesmo
  sentido (executando = rodando, confirmando = terminou, validada = parada, Divergência = erro com ⚠). O selo sempre
  traz o texto."
- [ ] Commit: `docs(mesa): quadros das Ações e a cor da Ação`.

## Task 2: a máquina de estado (`src/acoes.js`)

**Arquivos:** criar `src/acoes.js` e `test/acoes.test.js`.

```js
export const ESTADOS = Object.freeze(['registrada', 'aguardando', 'executando', 'confirmando', 'validada', 'divergencia', 'cancelada', 'resolvida']);
export const ATIVOS = new Set(['registrada', 'aguardando', 'executando', 'confirmando', 'divergencia']);
export const PRAZO_MS = Object.freeze({ review: 10*MIN, publicar_review: 10*MIN, descartar_rascunho: 2*MIN, release: 30*MIN, train: 30*MIN,
  reexecutar_pipeline: 30*MIN, conferir: 10*MIN, conferir_todas: 10*MIN, validar: 2*MIN, reprovar: 2*MIN, login: 5*MIN });
export const CATALOGO = { /* tipo → { executa: 'sessao'|'script'|'woodpecker', modo?, efeito(changes) → texto do selo } */ };
/** Um fato muda a Ação: { estado, motivo, prazoAte, prazoParadoEm, evento: { de, para, porQue } } ou null (fato sem efeito). */
export function aplicar(acao, fato, agora) {}
/** O tempo de prazo que sobra, descontado o tempo com o Dev-flow fora. */
export function prazoVencido(acao, agora) {}
```

Fatos: `{ tipo: 'espera', motivo }`, `{ tipo: 'abriu', maquina, sessionId? }`, `{ tipo: 'cancelou' }`,
`{ tipo: 'saiu', codigo, texto }` (script), `{ tipo: 'sessaoFim' }`, `{ tipo: 'maquinaSumiu' }`,
`{ tipo: 'leitura', confirmadas: number[], contradiz: string|null }`, `{ tipo: 'devflowFora' }`,
`{ tipo: 'devflowVoltou' }`, `{ tipo: 'tique' }` (vence o prazo), `{ tipo: 'refazer' }` e
`{ tipo: 'resolver', nota }`.

- [ ] Escrever primeiro os testes, um por linha da tabela 3.1 da spec, mais:
  - `aplicar(validada, qualquer)` → `null`;
  - `leitura` com metade das Changes → continua `confirmando`, e `motivo` cita as que faltam;
  - `tique` depois do prazo, com metade confirmada → `divergencia`, e `motivo` nomeia `#1185`;
  - `devflowFora` às 10:00 e `devflowVoltou` às 10:20 → o prazo anda 20 min (`prazoVencido` falso aos 29 min de
    relógio, para um prazo de 10 min);
  - `resolver` com nota vazia → lança `Error` com `status = 400`;
  - `saiu` com código 1 → `divergencia`, com o texto da recusa no motivo.
- [ ] Rodar: `node --test test/acoes.test.js` deve falhar (o módulo não existe).
- [ ] Implementar `aplicar` como uma tabela `[de, fato] → função`, sem I/O.
- [ ] `npm test` verde. Commit: `feat(mesa): máquina de estado da Ação`.

## Task 3: migração 9 e o banco

**Arquivos:** `src/banco.js` e `test/banco.test.js` (ou o teste do banco que já existe).

- [ ] SQL da migração 9, numa entrada de `MIGRACOES`:
  - `CREATE TABLE acao (...)` com os campos do 3.5, `CHECK (estado IN (...))` e o índice `(estado, pedida_em)`;
  - `CREATE TABLE acao_evento (id INTEGER PRIMARY KEY AUTOINCREMENT, acao_id TEXT NOT NULL REFERENCES acao(id), em INTEGER NOT NULL, de TEXT, para TEXT NOT NULL, por_que TEXT NOT NULL)`;
  - a reconstrução da `sessao`: `CREATE TABLE sessao_nova (... demanda_id TEXT REFERENCES demanda(id), acao_id TEXT REFERENCES acao(id), ..., CHECK ((demanda_id IS NULL) <> (acao_id IS NULL)))`,
    depois `INSERT ... SELECT`, `DROP`, `ALTER TABLE ... RENAME` e os índices de volta. É preciso ler as colunas
    acrescentadas pelas migrações 3 e 4 (`proposta_modo`, `proposta_motivo` etc.) e copiar todas;
  - `UPDATE mesa_acao SET estado = 'cancelada', terminada_em = <agora>, resumo = 'a Mesa passou a usar Ações; a sessão segue aberta' WHERE estado IN ('esperando','rodando')`.
- [ ] As funções do banco: `criarAcao(acao, evento)` e `mudarAcao(id, campos, evento)` (as duas gravam o evento na
  mesma transação), `acao(id)`, `acoesAtivas()`, `acoesDaRaia(projeto, repositorio, { ate })`, `historico(id)` e
  `criarSessao({ ..., acaoId })`.
- [ ] Testes:
  - um banco na versão 8 com 3 sessões de Demanda migra para a 9 com as 3 sessões e os mesmos campos;
  - `criarSessao` sem dono e com os dois donos lança erro;
  - `mudarAcao` sem evento lança erro;
  - a `mesa_acao` rodando vira cancelada com o resumo.
- [ ] `npm test` verde. Commit: `feat(mesa): tabelas da Ação e sessão com dono`.

## Task 4: a sessão com dono no motor

**Arquivos:** o motor (`src/motor*.js`, onde está `abrir`), `src/actions.js` (`createAbrirDemanda`) e os testes do
motor e das ações.

- [ ] Trocar `abrir({ demanda, ... })` por `abrir({ dono, ... })`, com
  `dono = { tipo: 'demanda'|'acao', id, titulo, pasta, projeto }`. Grava `demanda_id` ou `acao_id`. Todo uso de
  `demanda.*` dentro do motor passa a ler `dono.*`.
- [ ] `createAbrirDemanda` passa o dono `demanda`. Criar `abrirSessaoDaAcao({ acao, pasta, maquina, modelo, modo, pedido })`
  no mesmo arquivo, com a mesma conferência de pasta e de motor, sem `novaDemanda`.
- [ ] Buscar todos os lugares que leem `sessao.demandaId` (`grep -rn "demandaId" src public`) e tratar o nulo:
  página do Projeto, histórico e entrega. A sessão da Ação aparece sem Demanda.
- [ ] Testes:
  - a Nova demanda continua criando Demanda e sessão;
  - `abrirSessaoDaAcao` cria a sessão com `acaoId` e nenhuma linha em `demanda`.
- [ ] `npm test` verde. Commit: `refactor(motor): a sessão tem um dono, Demanda ou Ação`.

## Task 5: as leituras de conferência (`src/mesa-plugin.js`)

**Arquivos:** `src/mesa-plugin.js`, `test/mesa-plugin.test.js` e `test/fixtures/jp-falso/` (respostas novas).

- [ ] `eventosDoPr(clone, repo, pr)` → `[{ tipo, em, ambiente }]`, pelo `devflow.sh events <pr> --json --repo <repo>`.
  Tolera campo novo; sem `type` ou data, a linha sai e vai para `avisos`.
- [ ] `quemSou(clone)` → `{ login, validaAte }` | `{ vencido: true }`, pelo `whoami --json`.
- [ ] Os scripts de Validar e Reprovar: `validar(clone, prProd, nota)` e `reprovar(clone, prProd, motivo)`, no
  mesmo caminho dos descartes (arquivo temporário, sem shell). Devolvem `{ codigo, texto }`.
- [ ] O `jp-falso` ganha `events`, `whoami`, `flow-validated.sh` e o `rejected`, com saídas 0, 1 e 3.
- [ ] Testes: saída 3 vira `{ tipo: 'fora' }`, como as leituras de hoje, e a nota vai como argumento, nunca
  interpolada.
- [ ] `npm test` verde. Commit: `feat(mesa): leituras de eventos, whoami, validar e reprovar`.

## Task 6: a conferência (`src/acoes-conferencia.js`)

**Arquivos:** criar `src/acoes-conferencia.js` e `test/acoes-conferencia.test.js`.

```js
/** O que a leitura diz de uma Ação: o fato `leitura` (confirmadas, contradiz) ou null. Puro. */
export function fatoDaLeitura(acao, { eventos, passos, rascunhos, pipelines, quemSou }) {}
/** O laço: a cada tique, as raias com Ação em executando (1 min) ou confirmando (30 s), uma por vez. */
export function createConferencia({ banco, plugin, woodpecker, medicao, agora, aplicarNaAcao, log }) {}
```

- [ ] `fatoDaLeitura`, por tipo, segue a coluna "Valida quando" da tabela 3.2. "Depois do pedido" quer dizer evento
  com `em > acao.pedida_em`.
- [ ] O laço agrupa por raia, lê uma vez e aplica em todas as Ações da raia. Com o Dev-flow fora, aplica
  `devflowFora` e marca a Sincronia. Quando ele volta, aplica `devflowVoltou`. Em toda Ação que valida, chama
  `medicao.pedir(raia, 'tudo')`.
- [ ] Testes, com relógio falso:
  - review com o passo visto e sumido mais rascunho → `validada`;
  - Train com 3 de 4 `deploy_staging` e o prazo vencido → `divergencia` com o `#` que falta;
  - Dev-flow fora por 40 min → nenhuma Divergência;
  - duas Ações na mesma raia → uma leitura só (contada no falso).
- [ ] `npm test` verde. Commit: `feat(mesa): conferência das Ações no Dev-flow`.

## Task 7: a execução (`src/mesa-acoes.js` reescrito)

**Arquivos:** `src/mesa-acoes.js`, `test/mesa-acoes.test.js` e `test/mesa-jp-falso.test.js`.

- [ ] Ficam: `acoesDoPedido`, `bloqueio`, `pedidoDaAcao`, `textoDaDecisao`, `chaveDaAcao` e a fila de espera
  (`emFila`). Saem: os estados próprios, `fimPeloRegistro`, `vista` e `dispensar`.
- [ ] `pedir(raia, corpo, { aparelho })`:
  1. confere `acoesDoPedido` e o bloqueio por Ação ativa (tipo, Change), com 409 e a Ação que bloqueia;
  2. grava `registrada` com `por_que` automático (`motivoAutomatico(linha, acao)`: "sua vez em Revisar há 2 dias")
     e `contexto` (a linha da leitura);
  3. exige `nota` em `publicar assim mesmo` e numa repetição no mesmo dia (400 sem ela);
  4. executa conforme o `CATALOGO`: sessão (`abrirSessaoDaAcao`), script (Task 5) ou Woodpecker (Task 12), aplicando
     `abriu` e depois `sessaoFim`/`saiu`.
- [ ] O fim da sessão: no `Stop` de uma sessão com `acaoId`, quando a Sessão de passo do registro sumiu, aplicar
  `sessaoFim`. Fica a regra do PR 9 de esperar o passo aparecer antes de dar o fim.
- [ ] `recuperar()` na subida, como no 3.6 da spec, chamado em `server.js` depois do motor.
- [ ] `movimentosDeFora(raia)`: passos vivos da leitura sem Ação nossa com a mesma chave.
- [ ] Testes:
  - o pedido grava antes de abrir (o `motor.abrir` falso lança erro e a Ação fica `divergencia` com o motivo);
  - pedido duplo → 409;
  - `recuperar` com sessão viva e morta;
  - "nunca em outra máquina": `maquinaSumiu` não chama `abrir`.
- [ ] `npm test` verde. Commit: `feat(mesa): Ações executadas com registro antes de rodar`.

## Task 8: as rotas

**Arquivos:** `src/mesa-rotas.js` e `test/mesa-rotas.test.js` (ou o teste de rotas da Mesa).

- [ ] Rotas do 3.8, com o mesmo `ROTA` em regex, `ID` para `<id>` e o token mais o Ajuste Abrir sessões. Saem
  `cancelar`, `dispensar` e `script`.
- [ ] O `GET /api/mesa` passa a trazer, por raia, `sincronia: { lidaEm, lendo, motivo }` e `andamento` (ativas,
  divergências e movimentos de fora), e no topo `divergencias: n`.
- [ ] Toda escrita de Ação sobe `snapshot.mesa.versao`.
- [ ] Testes:
  - `resolver` sem nota → 400;
  - `refazer` fora de Divergência → 409;
  - `GET /api/mesa/acao/<id>` nunca traz o token;
  - id torto → 400 antes de tocar o banco.
- [ ] `npm test` verde. Commit: `feat(mesa): rotas das Ações`.

## Task 9: o modelo da tela (`public/mesa.js`, `public/mesa-ficha.js`)

**Arquivos:** `public/mesa.js`, `public/mesa-ficha.js`, `test/mesa-tela.test.js` e `test/mesa-ficha.test.js`.

- [ ] `seloDaAcao(acao)` → `{ texto, classe, alerta, pontos, href }`, com o texto do Efeito esperado por tipo e
  estado (os textos dos quadros `Web-Mesa-Acao-Estados` e `Web-Mesa-Acoes`).
- [ ] `andamento(raias)` → as linhas na ordem Divergência, aguardando, executando, confirmando e de fora, com `quem`
  ("você · Mac · 14:02", "automática, pedida por você às 14:40", "movimento de fora · 13:50") e `tempo`.
- [ ] `sincronia(raia, agora)` → "sincronizado há 40 s" | "sincronizando…" | "desatualizada · <motivo>" (25 min).
- [ ] O ▶ da caixa e da linha some quando há Ação ativa daquela Change e daquele tipo, e no lugar vem o selo.
- [ ] Validação: os botões `validar` e `reprovar` na linha, e `reprovar` pede o motivo.
- [ ] `acaoAberta(acao)` → os blocos da gaveta (esperado e lido, Pipeline, quem/quando/como/por quê/contexto,
  histórico), com `podeResolver = nota.trim() !== ''`.
- [ ] Testes com as asserções dos textos dos quadros. `npm test` verde. Commit: `feat(mesa): modelo do Andamento e
  dos selos`.

## Task 10: as telas (`public/mesa-view.js`, `public/mesa-ficha-view.js`, CSS)

**Arquivos:** `public/mesa-view.js`, `public/mesa-ficha-view.js`, o CSS da Mesa e `public/tokens.css` (só se faltar
token).

- [ ] Skills: `build-design` com os quadros da Task 1; `better-layout` no Andamento (painel largo e celular);
  `better-writing` nos textos; `better-accessibility` na gaveta da Ação (foco, Esc, `aria-label`, alvos de 44 px no
  celular, campo de 16 px).
- [ ] Desenhar:
  - o Andamento entre o topo e as raias;
  - a pílula ⚠ N e "sincronizar tudo";
  - a Sincronia na raia;
  - o selo no pé da caixa e na linha da gaveta;
  - a gaveta da Ação (painel largo) e a folha (celular);
  - Validar e Reprovar.

  Tudo com as peças de `docs/interface.md` (`el()`, `icone()`, `<dialog class="picker">`, `confirmar()` onde não há
  volta).
- [ ] Movimento: os três pontos de "confirmando" e o halo ficam presos ao "Reduzir movimento" e à chave Animações.
  Só a linha nova do Andamento anima a entrada (`marcaNova`).
- [ ] O grupo "Demandas da Mesa" da página do Projeto vira "Ações da Mesa" (`public/projetos-view.js`).
- [ ] `npm test` (com `test/estilo.test.js`) verde. Commit: `feat(mesa): Andamento, selos, Ação aberta e Validação`.

## Task 11: o token do Woodpecker

**Arquivos:** `src/config.js`, `src/actions.js` (Ajustes) e `public/ajustes*.js`, mais os testes de config e de Ajustes.

- [ ] `woodpecker: { host, token }` em `config.json` (0600). O GET dos Ajustes devolve
  `woodpecker: { host, configurado }`, sem o token. O POST só pelo Mac, como os outros Ajustes. O host é só
  `https://` e sem caminho.
- [ ] Bloco "Woodpecker" nos Ajustes: endereço, token (campo `password`, que nunca volta preenchido), "Trocar" e
  "Tirar".
- [ ] Testes: o token não aparece em nenhuma resposta (busca do valor no corpo de todas as rotas do teste) e o POST
  do celular dá 403.
- [ ] `npm test` verde. Commit: `feat(ajustes): token do Woodpecker`.

## Task 12: o cliente do Woodpecker (`src/woodpecker.js`)

**Arquivos:** criar `src/woodpecker.js` e `test/woodpecker.test.js`, e alterar `src/mesa-medicao.js` (a Ficha),
`src/mesa-acoes.js` (`reexecutar_pipeline`) e `src/acoes-conferencia.js`.

```js
/** De `https://ci.x/repos/5/pipeline/17/1` → { origem: 'https://ci.x', repoId: 5, numero: 17 } ou null. */
export function alvoDaExecucao(url) {}
export function createWoodpecker({ config, fetch = globalThis.fetch, prazoMs = 10_000 }) {
  return { configurado, pipeline(alvo), log(alvo, passoId, { linhas: 40 }), reexecutar(alvo) };
}
```

- [ ] `alvoDaExecucao` recusa uma origem diferente do `host` configurado.
- [ ] O 401 vira `{ erro: 'o token do Woodpecker venceu; troque nos Ajustes' }`, e o tempo-limite vira
  `{ erro: 'o Woodpecker não respondeu' }`.
- [ ] `GET /api/mesa/acao/<id>` e a Ficha juntam `pipeline` (workflows, passos, situação, duração, log do que
  falhou) quando há token.
- [ ] Ação `reexecutar_pipeline`: grava, chama `reexecutar` e guarda o número novo em `changes`. A conferência lê o
  pipeline novo e os `deploy_*`.
- [ ] Testes com `fetch` falso:
  - a url de outra origem é recusada;
  - o header de autorização só vai para o host configurado;
  - o 401 vira a mensagem;
  - o log é cortado em 40 linhas.
- [ ] `npm test` verde. Commit: `feat(mesa): Pipeline pelo Woodpecker e Reexecutar`.

## Task 13: avisos e documentação

**Arquivos:** `src/vigia.js` (ou onde nasce o Aviso da Mesa), `docs/tecnico.md` e `docs/estudos/spec-mesa-acoes.md`.

- [ ] Aviso quando uma Ação vira Divergência, abrindo a Ação. Sai o Aviso de "terminou" das sessões com `acaoId`, e
  o de "esperando você" fica.
- [ ] `docs/tecnico.md`: o motor com dono, a conferência, as rotas e o Woodpecker.
- [ ] Testes: Divergência gera um Aviso; Ação validada não gera.
- [ ] `npm test` verde. Commit: `feat(mesa): Aviso da Divergência e documentação`.

## Task 14: prova no Chrome e com o plugin real

- [ ] Painel de teste (7790, `PAINEL_DIR` temporário, `scripts/mesa-teste.mjs`), com o `jp-falso`: os 12 critérios
  do capítulo 4 da spec, um por um, incluindo derrubar o servidor no meio (critérios 1 e 7) e o Dev-flow fora
  (critério 6).
- [ ] Layout no Chrome em 1440, 1280, 1024 e 375 px, com a checagem de "nada sai da caixa" da Mesa.
- [ ] Plugin real: `review` de um PR seu em rascunho, sem publicar. Ver o caminho registrada → executando →
  confirmando → validada e anotar o tempo do fim do passo até "validada".
- [ ] Anotar o resultado no fim da spec ("Prova") e abrir o PR. Pedir ao dono o `/interface-review` e corrigir os
  achados HIGH.

---

## Dependências entre as tarefas

0 e 1 vêm primeiro. A 2 é a base de tudo. A 3 precede a 4. A 5 e a 6 dependem da 2. A 7 depende da 3, da 4, da 5 e
da 6. A 8 depende da 7, a 9 da 8 e a 10 da 9. A 11 e a 12 dependem da 7 e podem andar junto com a 9 e a 10. A 13 e a
14 fecham.
