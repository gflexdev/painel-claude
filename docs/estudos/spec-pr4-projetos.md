# Spec — PR 4 da primeira entrega: página de projetos

Status: **revisada (duas rodadas), para a sua aprovação** (07/12/2026). Decisões de origem: `arquitetura-ferramenta-central.md` (seções 4.3, 4.4 e 4.10, e o item 4 da seção 9) e a conversa de 07/12. Depende do PR 3 (#87, que inclui o #85): demanda, sessão do motor, entrega, concluir e o estado calculado da demanda. O layout das partes novas precisa da sua validação no Claude Design antes de implementar.

## 1. O que o PR entrega

1. **Projetos no painel**: uma tabela própria, com a carga inicial e a sincronização do log-job só do que falta, mais os projetos que o próprio painel vê.
2. **Gestão mínima**: mudar o cliente e esconder ou mostrar um projeto.
3. **Visão "Projetos"**: a lista agrupada por cliente e a página de cada projeto (sessões abertas, demandas com Concluir, pastas por máquina, últimos registros do log-job e "Nova demanda" com o projeto escolhido).
4. **Ligar a uma demanda**: uma sessão de fora (app, terminal, remote-control) passa a fazer parte de uma demanda nova ou existente do mesmo projeto, e entra no estado dela.
5. **Atalho**: o nome do projeto no cabeçalho do Quadro leva à página dele.

Fora deste PR: criar projeto à mão, renomear e juntar repositórios num projeto; somar tokens das sessões de fora; adotar uma sessão de fora pelo motor; a linha do tempo completa e a busca (histórico); configuração, receitas e decisões por projeto; qualquer mudança no log-job.

## 2. Fatos conferidos antes da spec

- **Log-job** (`gflex/log-job`, NestJS, no Railway):
  - Toda rota exige o cabeçalho `x-api-key`; chave errada dá 401. A chave é **uma por usuário** (`User.apiKeyHash`); outra chave seria outro usuário e não veria estes projetos. Decisão de 07/12: o painel usa a mesma chave do plugin.
  - O plugin lê `LOG_JOB_URL` e `LOG_JOB_API_KEY` do `env` do `~/.claude/settings.json` (README do plugin); no Mac os dois estão lá. Não estão no ambiente de um terminal comum.
  - `GET /projects` devolve os projetos do usuário (`id`, `name`, `client`, `userId`, `createdAt`, `updatedAt`), em ordem de nome, sem paginação.
  - `GET /logs` responde `{ data, total, page, limit }` (`limit` até 100) e filtra por `project`, `status`, `tags`, `dateFrom`, `dateTo` e `sessionId`. Cada registro traz `description`, `status`, `tags`, `machine`, `branch`, `sessionId`, `sessionStartedAt`, `commitSha`, `repo` (URL do remote) e `loggedAt`. Não traz a pasta.
  - **Projeto no log-job** é o nome da raiz do repositório git (o diretório comum do git: uma worktree conta como o repositório; ADR 0003), **em minúsculas**: o plugin faz `basename … | tr '[:upper:]' '[:lower:]'` e o servidor faz `toLowerCase()`.
  - O filtro `project` do `GET /logs` ignora maiúsculas (o servidor faz `toLowerCase()` no filtro).
  - Há projetos antigos genéricos (`backend`, `frontend`) com registros de produtos misturados, de antes da ADR 0003.
- **Projeto no painel** é `projectOf(cwd)` (`src/state.js`): o nome da pasta como está, com `.claude/worktrees/x` contando como o repositório. Diverge do log-job (a) em maiúsculas e (b) numa sessão aberta numa subpasta de um repositório de várias partes (`melibee/backend`: o painel diz `backend`, o log-job diz `melibee`).
- **Banco** (`src/banco.js`): migrações por versão; a 3 é a última. `demanda.projeto` é texto (o nome) e `demanda.pasta`, a raiz. `pasta_vista (maquina, caminho, nome, vista_em)` guarda as pastas que o painel viu; `knownProjects` (`src/actions.js`) monta delas os projetos da Nova demanda e serve a `GET /api/projects` e às rotas da escolha (`server.js`). A Nova demanda só aceita pasta que já está em `pasta_vista`.
- **Estado da demanda** (`estadoDaDemanda`, `src/demandas.js`): concluída; senão sua vez (sessão viva esperando, proposta de modo ou entrega não respondida); senão em andamento (sessão viva trabalhando); senão entregue ou parada. "Viva" é sem `encerradaEm`. O único chamador é `motor.estadoDaSessao` (`src/motor.js`), usado por `withMotor` no `decorate` (`src/server.js`) e no detalhe da sessão do motor, só para sessões do motor.
- **Concluir**: `POST /api/demandas/<id>/concluir` chama `motor.concluir(demandaId)`, que marca a demanda e encerra as sessões do motor dela; serve para qualquer demanda. Na tela só existe no detalhe da sessão do motor.
- **Sessões de fora** existem só no store, com `id` (o `sessionId` do Claude Code), `machine` (`null` no Mac), `cwd` e `status` (`working`, `waiting`, `idle`, `ended`, `error`…). O nome é `sessionName(session)`. O store esquece as encerradas e também as paradas há 12 h sem evento (`prune`). No `decorate`, `withPermission` corrige o status de quem tem pedido aberto.
- **Rotas de sessão**: `SESSION_ACTION` (`src/actions.js`) despacha ações conhecidas e cai em `handleStop` no resto; as rotas leem o token com `hasToken` (só no cabeçalho desde o #86). O banco pode estar desligado (`ligarMotor` falhou; `banco` nulo), e as rotas de demanda respondem 409 nesse caso.
- **launchd**: o plist do servidor (`scripts/mac.js`) não tem `EnvironmentVariables` hoje; o `scripts/mac.js` já tem `readSettings()` para o `~/.claude/settings.json`. Segredos do painel ficam em `config.json` no `DATA_DIR`.
- **Navegação** (`public/navegacao.js`): visões Quadros, Agora, Mapa e Famílias; a barra do celular já tem cinco itens (Agora, Mapa, Nova demanda, Famílias e Este aparelho).

## 3. Desenho

### 3.1 Ligação com o log-job (`src/log-job.js`)

- O servidor lê `LOG_JOB_URL` e `LOG_JOB_API_KEY` do próprio ambiente. O `scripts/mac.js` passa a escrevê-los no `EnvironmentVariables` do plist: do ambiente de quem instala, senão do `env` do `~/.claude/settings.json` (`readSettings()`); o plist fica com permissão 600. Faltando algum, o instalador avisa ("log-job: sem LOG_JOB_URL/LOG_JOB_API_KEY; a página de projetos fica sem os registros") e segue. O instalador nunca mostra o valor da chave, escapa os valores para o XML e faz `chmod 600` no plist sempre (também no que já existia com 644).
- Sem as duas variáveis, o log-job fica desligado e o resto funciona.
- Um cliente pequeno sobre o `fetch` do Node: `projetos()` e `registros(nome, limite)`. Tempo-limite de 5 s (`AbortSignal.timeout`). A chave vai só no cabeçalho `x-api-key`; nunca vai ao navegador, à URL ou ao log. O nome vai em minúsculas no filtro `project`. Erros viram um motivo curto: `desligado`, `chave recusada` (401), `fora do ar` (rede, tempo-limite ou 5xx) e `resposta inválida`.
- `registros` guarda cada resposta por 60 s, por projeto.
- Só o servidor do Mac fala com o log-job; a VPS não.

### 3.2 Dados (`src/banco.js`, migração 4)

```sql
CREATE TABLE projeto (
  nome TEXT PRIMARY KEY COLLATE NOCASE, cliente TEXT, escondido INTEGER NOT NULL DEFAULT 0,
  criado_em INTEGER NOT NULL, mudado_em INTEGER);
CREATE TABLE ligacao (
  sessao_id TEXT PRIMARY KEY, demanda_id TEXT NOT NULL REFERENCES demanda(id),
  maquina TEXT NOT NULL, titulo TEXT NOT NULL, ligada_em INTEGER NOT NULL);
CREATE INDEX ligacao_por_demanda ON ligacao(demanda_id);
```

- `COLLATE NOCASE`: `Loja` (pasta) e `loja` (log-job) são o mesmo projeto. O nome mostrado é o da primeira linha gravada.
- **Toda comparação por nome de projeto fora da tabela também ignora maiúsculas**: `demanda.projeto` e `pasta_vista.nome` continuam como estão, e as consultas usam `lower(…) = lower(?)` (`demandasDoProjeto`, a página, a lista, a conferência de ligar). `knownProjects` agrupa por `nome.toLowerCase()` (mostra a grafia vista por último) e filtra os escondidos em minúsculas.
- A mesma migração cria uma linha de `projeto` para cada nome que já está em `pasta_vista` ou em `demanda.projeto`, sem cliente, com `INSERT OR IGNORE` (havendo `Loja` e `loja`, fica um só; um conflito não pode derrubar a migração, porque migração que falha deixa o banco e o motor desligados).
- `mudado_em` é gravado **só quando você muda o cliente** (esconder e mostrar não gravam). É a marca de "você escolheu o cliente": a sincronização não completa o cliente de linha com `mudado_em`.
- `ligacao.maquina`: `MAC_ID` quando o `machine` da sessão é `null`.
- Funções novas do banco: `projetos()`, `projeto(nome)`, `acrescentarProjeto(nome, cliente)` (`INSERT … ON CONFLICT(nome) DO NOTHING`), `completarCliente(nome, cliente)` (`UPDATE … WHERE cliente IS NULL AND mudado_em IS NULL`), `mudarProjeto(nome, { cliente, escondido })` (`mudado_em` só se `cliente` veio), `demandasDoProjeto(nome)`, `ligar(ligacao)`, `desligar(sessaoId)`, `ligacaoDe(sessaoId)`, `ligacoesDaDemanda(demandaId)` e, para a "Nova demanda com esta sessão", criar a demanda e a ligação na mesma transação.

### 3.3 De onde vêm os projetos (`src/projetos.js`, puro, e o servidor)

1. **Log-job**: ao subir e a cada hora, `projetos()`; para cada nome: `acrescentarProjeto(nome, client)` e, se a linha já existia, `completarCliente(nome, client)`. Assim a carga inicial traz o cliente também dos projetos que o painel já tinha, e nada que você mudou é sobrescrito. Falha: uma linha no log do servidor (só o motivo) e nova tentativa na hora seguinte; nunca impede o painel de subir.
2. **Painel**: uma pasta vista (onde hoje grava `pasta_vista`, no `onSessionChange` do `server.js`) faz `acrescentarProjeto(nome, null)`.

### 3.4 Gestão

- `POST /api/projetos/<nome>` com `{ cliente }` (texto até 60 caracteres, ou `null` para tirar) e/ou `{ escondido }` (booleano). Grava `mudado_em` quando o cliente muda.
- Projeto escondido sai da lista (salvo "Mostrar escondidos") e da Nova demanda: `knownProjects` passa a receber os nomes escondidos e os filtra, o que vale para `GET /api/projects` e para as rotas da escolha. As demandas e sessões dele continuam funcionando e aparecendo nos Quadros.

### 3.5 Lista e página (`src/projetos.js`, puro; rotas em `src/projetos-rotas.js`)

- **Rodando** = sessão do store, do motor ou de fora, com `status` decorado `working` ou `waiting`. Vale para a lista e para a página.
- `GET /api/projetos?escondidos=1` → os projetos agrupados por cliente (grupo sem cliente por último). Cada um com: nome, cliente, `escondido`, demandas abertas, se alguma está em **sua vez**, sessões rodando e a última atividade (a mais nova entre: última atividade de sessão do projeto no store, `criada_em` das demandas, entregas e ligações). Ordem dentro do cliente: com sua vez primeiro, depois a última atividade, depois o nome.
- `GET /api/projetos/<nome>` → a página: o projeto; as sessões abertas do projeto (as do store que não encerraram, com estado, modo, máquina e, para as de fora, a demanda ligada); as demandas abertas na ordem do estado (sua vez, em andamento, entregue, parada), cada uma com as suas sessões (do motor e ligadas, as encerradas pelo título), e as 20 concluídas mais novas; as pastas por máquina (de `pasta_vista`, a mais nova de cada máquina, só das máquinas da escolha).
- `GET /api/projetos/<nome>/registros` → os últimos 20 registros do log-job (`description`, `machine`, `branch`, `loggedAt`, `status`) ou `{ erro: <motivo> }`. Separado da página para ela não esperar o Railway.
- O projeto de uma sessão é `projectOf(cwd)`, comparado sem diferença de maiúsculas.
- Nome na rota: `decodeURIComponent` dentro de `try` (falha → 400); até 200 caracteres; nome que não existe na tabela → 404.

### 3.6 Ligar a uma demanda (`src/projetos-rotas.js`)

- Rotas próprias, fora do `SESSION_ACTION`: `POST /api/ligacoes/<sessaoId>` com `{ demandaId }` ou `{ nova: { titulo } }`, e `POST /api/ligacoes/<sessaoId>/desligar`.
- O servidor confere: o Ajuste **Abrir sessões** ligado; a sessão existe no store; não é do motor (`motor.conhece`); a demanda existe, não está concluída e é do mesmo projeto (`projectOf` do `cwd` igual a `demanda.projeto`, sem diferença de maiúsculas); a sessão ainda não está ligada (ligar de novo pede desligar antes). Erro → 400 (pedido inválido) ou 409 (estado não permite), com o motivo em português.
- `nova`: cria a demanda com o título (até `MAX_TITULO`; padrão `sessionName(session)`), o projeto e a raiz da pasta da sessão, **sem** abrir sessão do motor, e grava a ligação na mesma transação.
- `titulo` da ligação: `sessionName(session)` no momento de ligar, para a demanda continuar mostrando-a depois que o store a esquecer.
- Desligar apaga a linha.

### 3.7 Estado da demanda com sessões ligadas (`src/demandas.js` e o servidor)

- **`statusAtual(id)`** no servidor: `'waiting'` se há pedido aberto (`permissions.forSession(id).length`), senão `store.get(id)?.status`. É a mesma correção do `withPermission`, sem passar pelo `decorate` (que chamaria a si mesmo). Vale para as sessões do motor e para as ligadas.
- **`estadoDe(demandaId)`** no servidor junta as sessões do motor da demanda (do banco) e as ligadas (`ligacoesDaDemanda`), cada uma com `statusAtual`, e chama `estadoDaDemanda`. Ligada que o store esqueceu, ou com status `ended` ou `error`, entra com `encerradaEm` preenchido, e assim não conta.
- Os chamadores passam a usar `estadoDe(sessao.demandaId)`: `withMotor` e o detalhe da sessão do motor (no lugar de `motor.estadoDaSessao`, que sai se ficar sem uso), um `withLigacao` novo no `decorate` e as rotas da lista e da página.
- `withLigacao`: a sessão de fora ligada leva `demanda: { id, titulo }` e `estadoDemanda` (o `estado` de `estadoDe`), como a do motor leva.
- Ligada `waiting` → **sua vez**; ligada `working` → **em andamento** (sem modo; o cartão diz "fora do painel").
- **Entregue** continua vindo só das entregas, porque a sessão de fora não tem a ferramenta `entregar`.

### 3.8 Concluir

- No bloco Demandas da página do projeto, cada demanda aberta tem **Concluir**, chamando a rota que já existe (`POST /api/demandas/<id>/concluir`). Também no detalhe da sessão de fora ligada, junto da demanda.
- Concluir marca a demanda e encerra as sessões do motor dela, como hoje; não fecha nem desliga as sessões de fora.

### 3.9 Banco desligado

- Com `banco` nulo, as rotas novas respondem 409 "o motor está desligado", como as de demanda; a sincronização não roda; a visão Projetos mostra o motivo.

### 3.10 Telas (layout a validar no Claude Design)

- **Visão "Projetos"** no menu de vidro, depois de Famílias. Na barra do celular ela seria o sexto item; o layout no Claude Design decide se cabem seis a 375 px ou qual sai, com a sua validação.
- **Lista**: grupos por cliente; em cada projeto o nome, o selo **Sua vez**, demandas abertas, sessões rodando e a última atividade; "Mostrar escondidos".
- **Página** (`#/projeto/<nome>`): topo com nome, cliente editável no lugar, "Esconder" e "Nova demanda" (o formulário de hoje com o projeto escolhido); blocos Sessões abertas (as de fora com "Ligar a uma demanda", ou a demanda e "Desligar"), Demandas (abertas, cada uma com Concluir; concluídas fechadas), Pastas por máquina, Últimos registros do log-job (com o aviso do motivo quando falha, e "log-job não configurado" sem as variáveis).
- **Janela Ligar**: as demandas abertas do projeto e "Nova demanda com esta sessão" (título editável, preenchido com o nome da sessão).
- **Quadro**: o nome do projeto no cabeçalho vira link para a página.
- As ações que mudam algo (cliente, esconder, ligar, desligar, concluir, nova demanda) aparecem só com o Ajuste Abrir sessões ligado.
- Celular a 375 px; Chrome apenas.

### 3.11 Documentação

- `docs/tecnico.md`: as rotas novas, as tabelas e as variáveis `LOG_JOB_URL` e `LOG_JOB_API_KEY` (de onde o instalador as tira).
- `arquitetura-ferramenta-central.md`: o item 4 da seção 9 marcado como feito, e na 4.3 o que ficou para depois (criar à mão, renomear, juntar).

## 4. Critérios de aceite (verificáveis)

1. Reinstalado com `scripts/mac.js`, o painel sobe e a tabela `projeto` tem os projetos do log-job, **com o cliente também nos que o painel já conhecia**; sem as variáveis, o instalador avisa, o painel sobe igual e a página diz "log-job não configurado".
2. Mudar o cliente de um projeto no painel e reiniciar o painel (nova sincronização) não desfaz a mudança; um projeto novo no log-job aparece depois de reiniciar.
3. Uma pasta `Loja` e o projeto `loja` do log-job viram um projeto só.
4. Esconder tira o projeto da lista e da Nova demanda; "Mostrar escondidos" o traz; mostrar de novo devolve.
5. A lista agrupa por cliente, põe Sua vez primeiro e conta demandas abertas e sessões rodando (`working` ou `waiting`).
6. A página mostra sessões abertas (do motor e de fora), demandas abertas e concluídas, pastas por máquina e os últimos registros; com o log-job fora do ar (endereço errado), só o bloco de registros mostra o aviso.
7. Uma sessão do app no projeto é ligada a uma demanda existente; a demanda mostra a sessão e fica em andamento enquanto ela roda e em sua vez quando ela pede aprovação.
8. "Nova demanda com esta sessão" cria a demanda sem abrir sessão do motor e liga a sessão; Concluir na página a conclui.
9. Ligar sessão do motor, demanda concluída ou de outro projeto é recusado com o motivo; desligar desfaz.
10. Depois que a sessão de fora encerra e some do store, a demanda ainda a lista pelo título e não conta para o estado.
11. A chave não aparece no navegador, nas respostas da API, no log do servidor nem na saída do instalador.
12. Todas as rotas novas recusam o token fora do cabeçalho; nome malformado na URL dá 400.

## 5. Riscos

- **Nomes que divergem** (subpasta de repositório de várias partes): aparecem dois projetos; você esconde o que sobrar até "juntar repositórios" existir.
- **Projetos genéricos antigos do log-job** (`backend`, `frontend`): entram na lista, e a página de um `backend` do painel mostraria registros misturados de produtos diferentes. Esconder resolve no dia a dia.
- **Chave no plist**: o segredo fica num arquivo do usuário com permissão 600, como o `config.json`; reinstalar sem as variáveis tira a ligação com o log-job (o painel continua).
- **Railway fora do ar**: só o bloco de registros e a sincronização param.

## Não verificado

- O `GET /projects` com a chave real (o código filtra por `userId`).
- O tempo de resposta real do Railway para `GET /logs?project=…&limit=20`.

## Revisão

Duas rodadas (07/12), sem o histórico da conversa, contra o código do PR 3 e a API do log-job. Corrigido: a carga inicial não trazia o cliente dos projetos já conhecidos (agora completa o cliente onde está vazio e você não mexeu); nomes em maiúsculas viravam dois projetos (`COLLATE NOCASE`); a chave vem do `settings.json`, não do terminal; demanda só com sessões ligadas não tinha como ser concluída (Concluir na página); como o estado recebe as ligadas (`estadoDe` e `withLigacao`); rotas de ligar fora do `SESSION_ACTION`; banco desligado; esconder vale também nas rotas da escolha; "rodando" definido; nome malformado na URL; fatos da seção 2; `origem` e a criação pela Nova demanda saíram (sem uso).

Segunda rodada (aprovada, com ajustes feitos): comparações por nome fora da tabela `projeto` também ignoram maiúsculas; a semente da migração com `INSERT OR IGNORE`; `statusAtual` e `estadoDe` com os chamadores definidos; `mudado_em` só pelo cliente; `chmod 600` e escape no plist; a forma da demanda no `withLigacao`.
