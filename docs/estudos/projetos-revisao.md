# Estudo: revisão do módulo Projetos

08/12/2026. Primeira etapa da cerimônia (estudo → brainstorming → spec → layout → plano → execução). Só estudo:
nada de código mudou. Base: main em `e75b5b5` (PR 4, #88, e o #90).

## 1. O problema, em uma linha

O painel só conhece a pasta de um projeto depois que uma sessão rodou nela. Por isso a lista de projetos tem 139
nomes e a Nova demanda só oferece 13, a página de um projeto real diz "nenhuma pasta" e a tela inicial mistura
projetos de verdade com lixo (nomes de worktree, subpastas, pastas de teste).

O caso que o usuário viu: Nova demanda no `pagamento` (OAB), na VPS, abriu no `jaguar-beta`. Reproduzido hoje no
Mac: na página de `pagamento`, "Nova demanda" abre o formulário com o projeto **`api`** marcado (uma subpasta de um
worktree do `jaguar-plus-frontend`), porque `pagamento` não está entre os projetos com pasta e `projetoDePartida`
cai no anterior. A troca silenciosa está sendo corrigida em outra sessão; o fundo (pastas desconhecidas) é deste
estudo.

![Nova demanda aberta a partir de pagamento, com api marcado](../imagens/projetos-revisao-nova-demanda.jpg)

## 2. Como o painel descobre pastas hoje

| Peça | O que faz |
|---|---|
| `pasta_vista` (migração 2) | `(maquina, caminho, nome, vista_em)`. Gravada no `onSessionChange` do `server.js` (`pastaVistaDe`, `src/actions.js`) quando uma sessão aparece com um `cwd` novo, de qualquer origem (motor, hooks, descoberta). |
| `projectRoot` / `projectOf` (`src/state.js`) | A raiz é o `cwd` sem `/.claude/worktrees/x` no fim. Só isso: subpasta de repositório vira projeto próprio. |
| `projeto` (migração 4, `user_version` 4) | `nome COLLATE NOCASE`, `cliente`, `escondido`. Alimentada pelo log-job (`sincronizarProjetos`) e pelas pastas vistas. |
| `GET /api/projects` (`knownProjects`) | Projetos **com pasta** (de `pasta_vista`), por nome, sem escondidos: `{ nome, pastas: { mac, 'vps-dev' } }`. É a fonte da Nova demanda e de `GET /api/escolha`. |
| `GET /api/projetos` (`listaDeProjetos`) | Todos os da tabela `projeto`, agrupados por cliente. Nada sobre pasta na lista. |
| `GET /api/projetos/<nome>` | A página; o bloco "Pastas por máquina" vem de `pasta_vista`. |
| `public/session-actions.js` | A Nova demanda pede `/api/projects`; `projetoDePartida` escolhe o marcado. |

O estado do banco instalado (`~/.config/painel-claude/painel.db`, lido em modo somente leitura):

- `projeto`: **139** linhas, 72 com cliente, 0 escondidos.
- `pasta_vista`: **18** linhas (12 Mac, 6 vps-dev). Dessas, 7 são lixo: `…/stoic-cohen-207cee/admin/src` (vira o
  projeto `src`), `…/stoic-cohen-207cee/api` (`api`), `…/jaguar-plus-frontend/bull` (`bull`), um `node_modules/@anthropic-ai/claude-agent-sdk`
  e três pastas de scratchpad (`sonda-uso`, `pasta-teste`, `pr5-proj`).
- Os nomes do log-job também trazem lixo histórico: 13 nomes de worktree (`bridge-cse_…` ×4, `blissful-heisenberg-f4bf28`,
  `wt-168`, `jaguar-plus-flow-fila-7ba3bb`…), subpastas genéricas (`backend`, `frontend`, `e2e`, `api`, `src`,
  `new-backend`) e um texto livre (`análise de padel`). O log-job corrigiu a origem (ADR 0003 dele: projeto é o
  repositório), mas os nomes velhos continuam lá, e o painel os copia.

Duas regras de nome diferentes convivem: o painel usa `basename(cwd sem worktree)`; o log-job (`log-job-send`,
`project_name`) usa **o nome da raiz do repositório principal**, achada pelo `git rev-parse --git-common-dir` (que
atravessa worktree e subpasta), em minúsculas, e o `basename $(pwd)` fora de um repositório git. É por isso que uma
sessão em `jaguar-plus-frontend/bull` vira `bull` no painel e `jaguar-plus-frontend` no log-job.

## 3. Fontes para varrer

Medido hoje no Mac e na vps-dev (só leitura).

### Mac

| Fonte | O que dá | Custo | Problemas |
|---|---|---|---|
| `~/.claude.json` → `projects` | Caminho absoluto exato de toda pasta em que o Claude Code abriu (211; 67 ainda existem), com `lastSessionId`, `hasTrustDialogAccepted` e métricas da última sessão (dá para ordenar por uso). | Um `JSON.parse`, instantâneo. | Inclui worktrees, scratchpads e pastas apagadas: filtrar `isdir`, `/.claude/worktrees/`, scratchpad. Arquivo do Claude Code: formato não documentado, só leitura. |
| `~/.claude/projects/<pasta codificada>/*.jsonl` | 461 pastas. O nome codificado perde informação (`/` e `.` viram `-`), mas a linha do transcript traz o `cwd` real. | Ler as primeiras linhas de um `.jsonl` por pasta: ~0,5 s. | Mesmo lixo da fonte anterior. Soma 17 caminhos que a `~/.claude.json` não tem. |
| Sessões do app (`~/Library/Application Support/Claude/claude-code-sessions/**/local_*.json`) | `cwd`/`originCwd`, título, `lastActivityAt` das sessões do app desktop (1059 arquivos, 66 pastas; uma é `/home/dev/projects/jaguar-beta`, do app via SSH). | Ler ~1000 JSON pequenos: < 1 s. | Formato interno do app, sem garantia. Pouco além das duas acima. |
| Varredura de `.git` em `~/development/workspace` (profundidade 5, sem `node_modules` e worktrees) | Os repositórios clonados, usados ou não pelo Claude: 112 `.git`, com `remote origin` (`owner/repo`). | `find`: 0,1 s; `git remote` em cada um: ~4 s no total. | Não acha pasta-mãe sem git (ver `pagamento`, abaixo). Precisa de uma raiz configurável. |
| `PROJETOS-ARQUIVADOS.md` (`~/development/workspace`) | Projetos que saíram do Mac, com repositório e branch (10 dos nomes do log-job sem pasta estão lá: `system-view*`, `videos`, `saudemulher`…). | Ler um markdown. | Texto à mão; útil para "arquivado, clonar de X", não para pasta. |

**Casamento com o log-job** (139 nomes), aplicando a regra do log-job a cada caminho:

- só `~/.claude.json` + `~/.claude/projects`: **50** casam;
- somando a varredura de `.git`: **74** casam (53%);
- os 65 que sobram: ~25 são lixo (worktree, subpasta, teste), 10 estão arquivados, 4 só existem na VPS
  (`rastreador-gflex`, `oabrj-send-mail`, `oabrj-intranet`, `jaguar-plus-devdata`) e o resto não tem pasta em lugar
  nenhum hoje.
- 51 pastas do Mac não têm nome no log-job: muitas são **worktrees irmãs** criadas com `git worktree add ../x`
  (`jaguar-beta-prefixo-jp`, `onebeat-keycloak-fix-proceed`…). Pela regra do log-job elas são o repositório
  principal; precisam cair nele, não virar projeto.

**A pasta-mãe sem git.** `oabrj/pagamento` não é repositório: é uma pasta com `CLAUDE.md`, `CONTEXT.md` e
`docs/` próprios e quatro repositórios dentro (`java-oabrj-api-pagamento`, `…-getnet`, `java-oabrj-common-spring4`,
`java-oabrj-pagamento`). O usuário abre o Claude **nela**; o log-job a chama de `pagamento` pelo `basename $(pwd)`.
O mesmo padrão: `oabrj/intranet`, `oabrj/oabrj-convenios`, `oabrj/oabrj-certidoes` no Mac e `oabrj-intranet` na VPS.
A `~/.claude.json` acha essas pastas; a varredura de `.git` não. Logo **"projeto" para o painel é a pasta onde o
Claude abre** (um repositório ou uma pasta-mãe), e isso precisa entrar no glossário.

### vps-dev

Uma conexão `ssh vps-dev` (já usada pelo motor e pela Carga) lista tudo em ~1–2 s:

- `/home/dev/projects`: 24 entradas planas, 20 repositórios (`gflexdev/*`, `onebeatco/*`, `OABRJ/*`) e duas
  pastas-mãe sem git (`oabrj-intranet`, `oabrj-recuperacao-campanhas`).
- `~/.claude.json` de lá: 28 projetos, 23 existem. `~/.claude/projects`: 51 pastas.
- O `pagamento` **não existe na VPS**. Nenhuma varredura teria resolvido a demanda do usuário lá: faltava clonar.

### Nomes que não batem entre máquinas

`intranet` (Mac) e `oabrj-intranet` (VPS) são a mesma pasta-mãe com nomes diferentes; o log-job tem os dois.
`claudinho-openclaw` tem duas raízes no Mac (`~/claudinho-openclaw` e `gflex/claudinho-openclaw`). Casar só pelo nome
da pasta erra nesses casos; o `remote origin` (`owner/repo`) acerta para repositórios clonados com outro nome, e
pasta-mãe só se resolve à mão.

## 4. Como casar pasta ↔ projeto ↔ cliente

Proposta para o brainstorming discutir:

1. **Chave do projeto = a regra do log-job.** Raiz do repositório principal pelo `--git-common-dir`; fora de git, a
   própria pasta; nome em minúsculas. Trocar o `projectRoot` por essa regra conserta de uma vez o lixo de subpasta
   e de worktree irmã na `pasta_vista` e alinha o painel com o log-job sem tabela de apelidos. No Mac é um `git`
   local; na VPS, o mesmo comando dentro da varredura por ssh (não por sessão).
2. **Segunda chave: o `remote origin`.** Guardado com a pasta (`owner/repo`). Casa o mesmo repositório com nomes
   diferentes entre máquinas e permite oferecer "clonar na VPS" quando só o Mac tem.
3. **Cliente continua vindo do log-job**, como hoje (`sincronizarProjetos`), editável na página. Projeto achado na
   varredura sem nome no log-job entra sem cliente; a pasta do Mac sugere um (`gflex/oabrj/…` → OAB,
   `gflex/onebeat/…` → Onebeat), que o usuário confirma.
4. **Apelido/junção à mão** para o que nenhuma regra resolve (`intranet` ↔ `oabrj-intranet`, nomes velhos do
   log-job como `jaguar_plus` ↔ `jaguar-plus`): "este projeto é o mesmo que…". O PR 4 deixou isso fora
   ("juntar repositórios"); a varredura torna o caso comum o bastante para entrar.
5. **Lixo some por regra, não por "Esconder" um a um**: projeto sem pasta em nenhuma máquina e sem atividade há N
   dias, ou com nome de worktree (`-[0-9a-f]{6}$`, `bridge-cse_`, `wt-\d+`), sai da lista principal para uma gaveta
   "Sem pasta" ou "Antigos".

## 5. O `vps-development` e o que reaproveitar

`gflexdev/vps-development` (main `14280d0`) administra a vps-dev a partir do Mac. O que interessa aqui:

- **`rc-project`** (gerado pelo `scripts/07-remote-control.sh`, em `~/.local/bin` na VPS) é o cadastro de projeto de
  hoje: `rc-project add <git-url> [nome]` clona em `~/projects/<nome>`, **aceita o diálogo de confiança** do Claude
  (obrigatório para o Remote Control; não é herdado de `~/projects`), instala as dependências na principal
  (`rc-install-deps`: bun/npm/yarn pelo lockfile) e liga o serviço `claude-rc@<nome>`. `add-dir <pasta>` faz o
  mesmo para pasta-mãe sem git (herda a confiança de `~/projects`).
- **`scripts/09-sync-project-env.sh`** (roda no Mac) leva os `.env` ignorados pelo git de um repositório do Mac
  para o mesmo repositório na VPS, confere que estão ignorados lá, grava o `.worktreeinclude` e põe modo 600. Os
  valores passam por `tar | ssh` sem aparecer.
- **`rc-sync-main`** (timer de 30 min) mantém a principal de cada projeto em dia com `fetch` + `merge --ff-only`.
- **Contas do GitHub**: `git@github.com:` para `gflexdev/*`, `git@github-1beat:` para `onebeatco/*`; nunca
  `gh auth switch` na VPS.
- **Memória**: cada `claude-rc` custa ~85 MB parado e 12 serviços foram desligados em 03/12 por OOM. Um cadastro que
  liga serviço por projeto vai contra isso.

O que o painel pode reaproveitar sem reinventar:

- **Clonar na VPS = chamar `rc-project add`… sem o serviço.** O painel abre sessão pelo ssh direto (PR 2), não pelo
  `claude-rc`. Ele precisa de: clone, confiança aceita e dependências. Hoje o `rc-project` só faz os três junto com
  ligar o serviço. Caminho limpo: um subcomando novo no `vps-development` (ex.: `rc-project prep <url> [nome]`, sem
  `systemctl`), e o painel o chama por ssh. Assim o fluxo continua morando no repo da VPS (com as contas do GitHub
  e o `rc-install-deps`), e o painel só dispara e lê a saída.
- **A confiança**: sessão do motor na VPS numa pasta sem `hasTrustDialogAccepted` — conferir no brainstorming se o
  `claude -p`/SDK por ssh trava nela ou só o Remote Control exige. O `is_trusted` do `rc-project` (ler
  `~/.claude.json`) é o teste barato para mostrar "pronta/não pronta" na lista.
- **`.env`**: oferecer o `09-sync-project-env.sh` como passo do cadastro ("levar os .env do Mac"), sempre como ação
  explícita do usuário, com o aviso de que alguns `.env` apontam para produção (o recital tem `ENV_EXCLUDE`).
- **Skills**: o pedido falava em "skills e o fluxo" do repo. Não há skill de cadastro no repo; o fluxo é o
  `rc-project` + `09` + o `CLAUDE.md` (§4–§6), e a VPS recebe as skills do Mac pelo `scripts/08`. Se o painel for
  disparar o cadastro, vale registrar o fluxo num lugar único (o subcomando acima) para não duplicar a regra.

## 6. Cadastro manual

Três casos, com o que cada um pede:

1. **Pasta que já existe numa máquina** (o `pagamento` no Mac): "Adicionar pasta" com o caminho (ou escolher
   na lista de candidatas da varredura). O painel confere que a pasta existe naquela máquina (`test -d` local ou
   por ssh), calcula o nome pela regra do §4 e grava. Nada é criado no disco.
2. **Repositório para clonar numa máquina** (o `pagamento` na VPS, os arquivados): URL do git ou "o mesmo do Mac"
   (pelo `remote origin`), máquina, nome da pasta. No Mac, `git clone` para uma raiz escolhida
   (`gflex/<cliente>/`); na VPS, o `rc-project prep`. Ação que escreve no disco: confirmação explícita, saída
   mostrada, e o `.env` à parte.
3. **Pasta-mãe** (vários repositórios + CLAUDE.md): igual ao caso 1; clonar uma pasta-mãe inteira fica fora (são
   vários repositórios e um CLAUDE.md que não está em git nenhum).

Nos três, o resultado é a mesma linha: projeto ↔ pasta por máquina ↔ cliente. A Nova demanda passa a oferecer a
máquina mesmo sem pasta, com "Clonar aqui" em vez de esconder a máquina.

## 7. Crítica da tela de Projetos

Aberta hoje no Chrome do Mac (`http://127.0.0.1:7777/#/projetos`).

![A lista de projetos hoje](../imagens/projetos-revisao-lista.jpg)

O que está ruim, do mais grave ao menos:

1. **Não dá para achar um projeto.** 139 linhas numa coluna, 9.400 px de altura, sem busca e sem filtro. O ⌘K
   (`public/comando.js`) acha sessões pelo nome ou projeto, mas não leva à página de um projeto sem sessão aberta. Para achar `pagamento` é rolar até OAB e procurar entre 40.
2. **A ordem não é a do uso.** Grupos em ordem alfabética do cliente (GFlex, Interno, OAB, Onebeat, Sem cliente) e,
   dentro, quem nunca teve atividade ocupa o mesmo espaço que quem roda agora. O `painel-claude`, com 4 sessões
   rodando, está no último grupo, depois de 67 linhas de lixo.
3. **Metade é lixo.** "Sem cliente" tem 67 projetos e a maioria é nome de worktree (`bridge-cse_018rm…`),
   subpasta (`src`, `api`, `bull`) ou teste. "Esconder" um por um não escala, e o lixo volta na próxima
   sincronização do log-job (o nome continua lá).
4. **A linha não diz o que importa.** "nenhuma demanda aberta" se repete em ~130 linhas. Falta o que decide se dá
   para trabalhar: **onde a pasta existe** (Mac, VPS, nenhuma) e quando foi usado. Na página, "Pastas por máquina"
   diz "nenhuma pasta" para o `pagamento` que está no disco.
5. **Ação principal escondida.** Abrir uma demanda num projeto pede entrar na página e apertar "Nova demanda",
   que hoje abre com outro projeto quando não há pasta.
6. **Coluna estreita numa tela larga**: ~640 px no meio de 1.400, com a conta alinhada longe do nome.

O que mudar na tela de achar projeto (para o layout no Claude Design discutir):

- **Busca no topo, com foco ao abrir** (nome, cliente, caminho), e os projetos também no ⌘K.
- **Recentes primeiro**: um bloco "Em uso" (sessão rodando, sua vez, demanda aberta, atividade nos últimos 7 dias),
  e só depois o resto, agrupado por cliente e recolhido.
- **Cada linha com as máquinas** em que a pasta existe (chips Mac / vps-dev; apagado quando falta, com "Clonar")
  e "há 3 dias". Projeto sem pasta em lugar nenhum fica apagado ou na gaveta.
- **"Nova demanda" na própria linha** (ícone no hover), já com o projeto, sem passar pela página.
- **Gaveta "Sem pasta / antigos"** no fim, recolhida, e uma ação "Juntar com…" para nome duplicado.
- **Ajustes → Pastas** (a configuração que o usuário pediu): as raízes a varrer por máquina
  (`~/development/workspace` no Mac, `~/projects` na VPS), o botão "Varrer agora", a hora da última varredura e
  a lista de pastas candidatas que ainda não viraram projeto (aceitar, ignorar).

## 8. Recomendação de escopo

Três PRs, nessa ordem; o primeiro já resolve o problema relatado.

**PR A — Varredura e regra do nome (sem tela nova grande).**
- Regra do log-job no lugar do `projectRoot` para gravar pasta (raiz do repositório principal; fora de git, a pasta).
- Varredura do Mac (`~/.claude.json` + `~/.claude/projects` + `.git` sob as raízes configuradas) e da VPS (um ssh
  com `/home/dev/projects` e `~/.claude.json` de lá), gravando em `pasta_vista` com uma coluna de origem
  (`vista`, `varredura`, `manual`) e o `remote`. Roda ao subir o painel, num intervalo longo e no "Varrer agora".
- Limpeza da `pasta_vista` atual (subpasta, `node_modules`, scratchpad) numa migração 5.
- Ajustes → Pastas: raízes por máquina, Varrer agora, última varredura.
- Resultado: `pagamento` passa a ter pasta no Mac; a Nova demanda o oferece.

**PR B — A tela de achar projeto.** Busca, "Em uso" primeiro, chips de máquina por linha, Nova demanda na linha,
gaveta de sem pasta/antigos, lixo filtrado por regra. Passa pelo Claude Design antes.

**PR C — Cadastro manual e clonar.** "Adicionar pasta" (caminho numa máquina), "Clonar na VPS" (pelo subcomando
novo no `vps-development`, que é um PR lá), "Juntar com…", e a Nova demanda oferecendo a máquina sem pasta com
"Clonar aqui". Pede confirmação a cada escrita no disco.

## 9. Decisões em aberto para o brainstorming

1. **O que é Projeto**: confirmar "a pasta onde o Claude abre, com o nome pela regra do log-job" e registrar no
   `GLOSSARY.md` (hoje o termo não está lá), com Pasta-mãe como caso dele.
2. **Quais fontes no Mac**: as três (`~/.claude.json`, `~/.claude/projects`, `.git` nas raízes) ou só as do Claude
   (sem varrer disco)? A varredura de `.git` acha 24 projetos a mais, mas também 51 pastas sem log-job.
3. **Pasta candidata entra sozinha ou espera aceite?** Entrar sozinha resolve o `pagamento` sem clique, mas traz
   worktrees irmãs e protótipos. Alternativa: entra sozinha só o que casa com um nome do log-job; o resto fica em
   "Candidatas" nos Ajustes.
4. **O lixo do log-job**: o painel filtra por regra (nome de worktree, sem pasta e sem atividade), ou vale pedir ao
   log-job uma limpeza/junção dos nomes velhos (é outro repositório)?
5. **Junção à mão** (`intranet` ↔ `oabrj-intranet`): entra no PR C ou já no A?
6. **Clonar na VPS**: subcomando novo no `vps-development` (`rc-project prep`, sem ligar `claude-rc`) chamado pelo
   painel, ou o painel faz `git clone` por ssh sozinho? E a confiança do diálogo é exigida pelo motor (SDK por
   ssh) ou só pelo Remote Control? Precisa de um teste.
7. **`.env` no cadastro**: oferecer o `09-sync-project-env.sh` como botão, deixar como instrução, ou fora?
8. **Frequência da varredura**: ao subir + a cada N horas + "Varrer agora"? Na VPS, cada varredura é um ssh.
9. **A lista agrupa por cliente ou por uso?** Proposta: uso primeiro, cliente depois.
10. **Pasta apagada**: hoje fica em `pasta_vista` até falhar o `cd`. A varredura pode tirá-la (ou marcar "sumiu").

## Fontes conferidas

- Código: `src/banco.js`, `src/actions.js` (`knownProjects`, `pastaVistaDe`), `src/state.js` (`projectRoot`),
  `src/projetos.js`, `src/projetos-rotas.js`, `src/escolha-rotas.js`, `src/log-job.js`, `public/projetos.js`,
  `public/projetos-view.js`, `public/session-actions.js`; specs `spec-pr2-vps.md` e `spec-pr4-projetos.md`.
- Banco instalado em modo somente leitura; `~/.claude.json`, `~/.claude/projects` e as sessões do app no Mac (só
  caminhos e chaves, nenhum valor de configuração); vps-dev por `ssh vps-dev` só com `ls`, `git remote` e a contagem
  da `~/.claude.json`.
- log-job: `CONTEXT.md`, ADR 0003 e `bin/log-job-send` (`project_name`) do plugin 2.0.0.
- `gflexdev/vps-development` em `origin/main` (`14280d0`): `CLAUDE.md` §4–§6, `scripts/07-remote-control.sh`
  (`rc-project`), `scripts/09-sync-project-env.sh`.
- `~/development/workspace/PROJETOS-ARQUIVADOS.md`.
