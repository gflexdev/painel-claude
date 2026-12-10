# Spec — PR 6 e PR 7: projetos cadastrados à mão

Status: **revisada (duas rodadas), para a sua revisão** (08/12/2026). Origem: o estudo `projetos-revisao.md` e o brainstorming de 08/12. O que mudou em relação ao estudo: o painel deixa de deduzir os projetos e passa a ter um **cadastro à mão**. A varredura de disco, clonar na VPS e levar o `.env` ficaram fora. Depende do PR 4 (#88). O layout está no canvas "Layout — Cadastro de projetos (PR 6)" (10/12/2026, a validar), quadros em 3.9; cópia em `docs/redesign/projetos/`.

## 1. O que entra

**PR 6 — cadastro e Nova demanda.**
1. **Projeto cadastrado**: nome, cliente, uma pasta por máquina (Mac, `vps-dev` e outras), os repositórios de dentro que fazem parte dele e apelidos.
2. **Formulário** para criar e editar, com as pastas que o Claude já abriu em cada máquina como sugestão e a lista de repositórios para marcar.
3. **Nova demanda** só com os projetos cadastrados, abrindo na pasta cadastrada da máquina escolhida.
4. **Gaveta "Sem projeto"** na página de Projetos: os nomes do log-job e as pastas de sessões que não caíram em nenhum projeto, com "Criar projeto" e "Ligar a…".
5. **Migração 5**, que começa do zero: as linhas de projeto criadas sozinhas saem.

**PR 7 — a lista da página de Projetos.** Busca, os em uso primeiro, as máquinas de cada projeto na linha e "Nova demanda" na linha. Ela tem uma spec curta à parte, depois do Claude Design. Do que é da lista, o PR 6 só faz uma coisa: mostrar os cadastrados.

**Fora:**
- varredura automática de disco;
- clonar ou montar o projeto na VPS;
- levar o `.env`;
- subpastas de dois níveis;
- mudar o log-job.

## 2. Fatos conferidos

**Banco.**
- A última migração é a 4. O banco já abre com `PRAGMA foreign_keys = ON` (`src/banco.js`).
- Estado instalado em 08/12:
  - `projeto` tem 141 linhas, criadas pela semente da migração 4 e pela `sincronizarProjetos`. Nenhuma tem `mudado_em`: os 72 clientes vieram todos do log-job, e você não mudou nenhum.
  - Nenhuma linha está escondida.
  - `demanda` tem 2 linhas: `painel-claude` e `jaguar-beta`. A segunda é a do bug, porque devia ser `pagamento`.
  - `ligacao` está vazia.
  - `PRAGMA foreign_key_check` não acusa nenhuma linha órfã.

**Nova demanda** (`handleDemanda` em `src/actions.js`):
- Aceita só uma pasta que esteja em `pasta_vista` daquela máquina (`pedidoDeDemanda`, `src/demandas.js:29`).
- A filha abre em `projectRoot(parent.cwd)`.

**Nome do projeto gravado na demanda.**
- Quem grava é `novaDemanda` (`src/demandas.js:87`), com `projectOf(pasta)`.
- Ela tem dois chamadores: `handleDemanda` e "Nova demanda com esta sessão" (`src/projetos-rotas.js:124-125`). Este último recusa a sessão sem `projectOf`.

**Lista de projetos para as telas.**
- `knownProjects` (`src/actions.js`) devolve `[{ nome, pastas: { maquina: caminho } }]`.
- Ela alimenta `GET /api/projects` (`src/actions.js:86`, atrás do Ajuste `launch`) e as rotas da escolha (`src/server.js:327`, `escolhaDoProjeto`).
- As dependências `pastasVistas` e `escondidos` existem só para ela.
- A escolha só precisa desse formato.

**Projeto de uma sessão** é `projectOf(cwd)`.
- **No servidor:** na lista e na página do PR 4 (`src/projetos.js`) e no ligar.
- **No front:** o agrupamento e o link do Quadro (`session.project`, `public/boards.js:65-66`) e o link do detalhe da sessão ligada (`data.project`, `public/detail-ligada.js:40-42`).
- **O que chega às rotas:** as sessões vêm da view (`store.view()`, `src/server.js:384`), que não tem `cwd`, e o `machine` do Mac vem `''`.

**Log-job** (`src/log-job.js`):
- `projetos()` devolve `[{ nome, cliente }]`.
- `registros(nome, limite)` filtra um nome por vez, com cache de 60 s.
- O nome é o da raiz do repositório principal, em minúsculas. Fora de git, é o nome da pasta.

**Rotas de projeto** (`src/projetos-rotas.js`):
- `ROTA_PROJETO` só aceita o sufixo `/registros`.
- `POST /api/projetos`, sem nome, responde 405.
- Nome que não existe na tabela dá 404.

**Runner da Carga** (`createRunner` em `src/carga-rotas.js`):
- Recebe uma máquina e um **texto de script**: no Mac, `/bin/sh -c`; na VPS, `ssh` com ControlMaster.
- O caminho vai **dentro** do texto. A função de aspas já existe: `aspas` em `src/remoto.js:18`.

**Na `vps-dev`:**
- O `~/.claude.json` tem 244 KB.
- O `node` existe, mas pelo nvm, e não está no PATH de um ssh sem login (o mesmo problema do `claude`, `src/remoto.js`).

**Pastas.** Pastas-mãe sem git, cada uma com `CLAUDE.md` e repositórios um nível abaixo:
- No Mac: `oabrj/intranet` e `oabrj/pagamento`.
- Em `intranet`:
  - `intranet-backend-wellhub-key` e `intranet-backend-status-getnet` são **worktrees do git**: o `.git` delas é um arquivo, não uma pasta.
  - `intranet-backend` e `intranet-frontend` são repositórios.
- Na VPS, a pasta da intranet chama `oabrj-intranet`.

## 3. Desenho

### 3.1 Termos (`GLOSSARY.md`, nova seção "Projetos")

- **Projeto**: um trabalho que você cadastrou no painel, com nome, cliente, uma pasta em cada máquina onde existe e os repositórios de dentro que fazem parte dele. A demanda abre na pasta dele. _Evitar_: repositório (um projeto pode ter vários).
- **Pasta do projeto**: onde o Claude abre numa máquina. Pode ser um repositório ou uma pasta-mãe com vários.
- **Apelido**: um nome do log-job que pertence a um projeto sem ser repositório dele. Exemplo: `oabrj-intranet`.
- **Sem projeto**: o que o painel ou o log-job viu e não cai em nenhum projeto cadastrado.

### 3.2 Dados (`src/banco.js`, migração 5)

```sql
CREATE TABLE projeto_pasta (
  projeto TEXT NOT NULL REFERENCES projeto(nome) ON UPDATE CASCADE ON DELETE CASCADE,
  maquina TEXT NOT NULL, caminho TEXT NOT NULL,
  PRIMARY KEY (projeto, maquina));
CREATE TABLE projeto_nome (
  nome TEXT PRIMARY KEY COLLATE NOCASE,
  projeto TEXT NOT NULL REFERENCES projeto(nome) ON UPDATE CASCADE ON DELETE CASCADE,
  tipo TEXT NOT NULL CHECK (tipo IN ('repositorio', 'apelido')));
DELETE FROM projeto;
```

**`projeto`:**
- Continua com `nome`, `cliente`, `escondido`, `criado_em` e `mudado_em`.
- A migração apaga as 141 linhas.
- `escondido` continua: esconde um projeto encerrado da lista e da Nova demanda.

**Unicidade:**
- Os repositórios e os apelidos são únicos entre todos os projetos. A chave primária de `projeto_nome` garante isso.
- Um repositório ou apelido não pode ser igual ao nome de outro projeto, e o nome de um projeto não pode ser igual ao repositório ou apelido de outro. A conferência é feita em código, ao salvar.
- O par (máquina, caminho) é único: dois projetos não cadastram a mesma pasta na mesma máquina. Assim a Nova demanda sabe de qual projeto é a pasta.
- O nome da pasta de cada máquina (`basename(caminho)`) **não** é gravado e **não** precisa ser único. Dois clientes podem ter uma pasta `backend`, porque a regra pela pasta (3.3) separa os dois.

**Funções do banco:**
- **Novas:**
  - `cadastro()`: projetos, pastas e nomes numa leitura só.
  - `salvarProjeto(nomeAtual | null, cadastro)`: cria, ou troca as linhas filhas, e renomeia, tudo numa transação.
  - `apagarProjeto(nome)`.
- **Saem:**
  - `acrescentarProjeto` e `completarCliente`. As sementes dos testes que as usam (`test/projetos-rotas.test.js`, `test/projetos.test.js` e `test/banco.test.js`) passam a usar `salvarProjeto`.
  - `sincronizarProjetos`, com a chamada no `server.js` ao subir e a cada hora.
  - A criação de projeto a cada pasta vista.

**Demandas e pastas vistas:**
- `demanda.projeto` continua texto. As demandas voltam a aparecer quando houver um projeto cadastrado com aquele nome, sem diferença de maiúsculas.
- A demanda `jaguar-beta` fica sem projeto, porque ela era o bug. Você a conclui pelo detalhe da sessão dela, como hoje.
- `pasta_vista` continua gravando onde as sessões rodaram, mas só serve às sugestões do cadastro e à gaveta.

### 3.3 Em que projeto uma coisa cai (`src/projetos.js`, puro)

Uma função **`projetoDe({ maquina, cwd, nome }, cadastro)`** devolve o nome do projeto ou `null`. Ela serve a todos os chamadores:
- a lista e a página;
- o ligar e "Nova demanda com esta sessão";
- a filha da Nova demanda;
- o Quadro e o detalhe ligado;
- a gaveta.

A ordem:
1. **Pela pasta.** Se o `cwd` (normalizado, 3.6) é a pasta do projeto naquela máquina ou fica dentro dela (prefixo seguido de `/`), a coisa é desse projeto. Isso cobre subpasta, worktree e repositório dentro de uma pasta-mãe. Com duas pastas cadastradas uma dentro da outra na mesma máquina, vale a mais longa.
2. **Pelo nome**, para o log-job e para a sessão fora de qualquer pasta cadastrada. O nome da sessão é `projectOf(cwd)`. Ele é procurado, sem diferença de maiúsculas, em três lugares, nesta ordem:
   1. no nome do projeto;
   2. nos repositórios e apelidos;
   3. no nome das pastas, só quando esse nome é de **um** projeto só.
3. **Nada casou:** `null`.

**De onde saem a máquina e a pasta da sessão:**
- O servidor calcula o projeto no `decorate` (`src/server.js`), a partir do `store.get(id)` (que tem `cwd`), e o grava num campo novo da sessão: **`projetoCadastrado`**, com o nome ou `null`.
- O `decorate` roda para cada sessão a cada notificação, e é montado antes de o banco existir. Por isso:
  - o cadastro fica em memória: é lido uma vez quando o banco liga, e relido só depois de salvar ou apagar um projeto. Nunca há uma leitura do banco por sessão;
  - a função entra mais tarde, como `estadoDe` e `demandaLigada` (`let` com um valor de partida, `src/server.js:136-139`). Sem banco, ela devolve `null`.
- As rotas que partem do `store.get()` (ligar e "Nova demanda com esta sessão") não têm o campo e chamam `projetoDe` ali mesmo, com o mesmo cadastro em memória.
- O `machine` nulo ou vazio do Mac vira `MAC_ID`.
- A view (`toView`) continua pura e sem o banco.
- As rotas de projeto e o front usam `projetoCadastrado`:
  - **Agrupamento do Quadro:** continua por `session.project`, porque o grupo é a pasta.
  - **Links para a página do projeto:** no cabeçalho do Quadro e no detalhe ligado, só existem com `projetoCadastrado`. Sessão sem projeto não tem link.

### 3.4 Cadastro (`src/cadastro.js`, puro, e `src/cadastro-rotas.js`)

**Dependências de `createCadastroRoutes`:**
- `banco`;
- `run`, o runner da Carga;
- `maquinas()`, as da Carga, com `tipo` e `ssh`;
- `lerLocal`, a leitura do Mac com `fs`, trocável nos testes;
- `isOn`, `hasToken`, `log` e `agora`.

O `server.js` monta as rotas ao lado das de projeto.

**Rotas.** Todas pedem o token no cabeçalho e o Ajuste `launch`, como `GET /api/projects`, porque devolvem caminhos das máquinas.

| Rota | O que faz |
|---|---|
| `GET /api/cadastro/pastas?maquina=<id>&q=<texto>` | Até 20 sugestões de pasta naquela máquina que contêm o texto. As pastas que já são de um projeto vêm com o nome dele. O filtro pelo texto é feito no Node: `q` nunca entra num script. |
| `GET /api/cadastro/repositorios?maquina=<id>&caminho=<caminho>` | `{ existe, repositorio, repositorios: [nome] }` ou `{ erro }`. `repositorio` diz se a própria pasta é repositório (`-e .git`, que vale também para worktree). `repositorios` lista as subpastas de um nível com `-e <sub>/.git`, em ordem de nome. |

**Fontes das sugestões de pasta:**
- as chaves de `projects` do `~/.claude.json` daquela máquina (só as chaves, nunca os valores);
- a `pasta_vista` daquela máquina.

As duas passam por `pastaUtil(caminho)` (3.6), a mesma função que a gaveta usa.

**Leitura na VPS:**
- **`~/.claude.json`:**
  - O script fixo é `head -c 2000000 ~/.claude.json`, sem `node`.
  - O Mac faz o parse e pega as chaves de `projects`.
  - Cada caminho vindo de lá passa por `caminhoValido` (3.6) antes de virar sugestão, porque depois pode entrar num script.
  - As chaves ficam em cache por 5 minutos por máquina, para a rota não rodar um ssh a cada tecla.
  - Se a leitura ou o parse falharem, as sugestões vêm só da `pasta_vista`.
- **Pasta:**
  - Um script fixo devolve JSON, com `test -e`, o `.git` da pasta e o `.git` das subpastas.
  - O caminho entra validado (3.6) e entre `aspas` (`src/remoto.js`).
- **Tempo-limite de 8 s.** Falha vira `{ erro: 'não consegui falar com a vps-dev agora' }`, e a tela deixa salvar mesmo assim.

**No Mac,** as mesmas leituras são feitas com `fs`, sem shell.

**Salvar** (`POST /api/projetos` para criar e `POST /api/projetos/<nome>` para editar, este também com `cliente` e `escondido`):
- **Corpo:** `{ nome, cliente?, pastas: { maquina: caminho }, repositorios: [nome], apelidos: [nome] }`.
- **Corpo parcial ao editar:** no `POST /api/projetos/<nome>`, o campo ausente mantém o valor atual. Isso preserva os chamadores do PR 4 que mandam só `{ cliente }` ou só `{ escondido }` (`public/projetos-view.js:185` e `:218`) e o "Ligar a…". Ao criar, o corpo vem inteiro.
- **Validação:** feita por `cadastroDoProjeto(corpo, atual, cadastro, maquinas)` sobre o resultado da junção com o atual. Ela é pura e lança Error com a mensagem para a pessoa. As conferências de "outro projeto" deixam o próprio de fora, para renomear só a grafia (`Loja` → `loja`) funcionar.
- **Nome:**
  - Obrigatório, até `MAX_NOME`, e único entre os projetos.
  - `sem-projeto` é reservado, em qualquer grafia (3.7).
- **Pastas:**
  - Ao menos uma máquina. As pastas que vêm no corpo têm de ser de máquinas da escolha. As já gravadas de uma máquina que saiu dos Ajustes ficam como estão e não bloqueiam a edição.
  - Cada caminho válido e normalizado (3.6).
  - Uma pasta que já é de outro projeto na mesma máquina é recusada com o nome do dono.
  - Pasta que não existe **não** impede o salvamento, porque você pode cadastrar antes de clonar. Quem avisa é o formulário.
- **Repositórios e apelidos:**
  - Textos sem barra, até 100 caracteres, sem repetição.
  - Um nome que já é de **outro** projeto, como repositório, apelido ou nome dele, é recusado com "`intranet-backend` já é do projeto `intranet`".
- **Renomear:** o `nome` diferente do da URL renomeia. O `ON UPDATE CASCADE` leva as tabelas filhas, e a mesma transação troca o texto de `demanda.projeto`.
- **`mudado_em`** é gravado a cada salvamento.

**Apagar** (`POST /api/projetos/<nome>/apagar`):
- Tira o projeto e as linhas filhas.
- As demandas mantêm o texto: cadastrando de novo com o mesmo nome, elas voltam.
- Nada no disco é tocado.

**`ROTA_PROJETO` passa a aceitar:**
- `POST` sem nome (criar);
- os sufixos `/registros` e `/apagar`;
- o nome `sem-projeto`, tratado antes da busca do projeto.

### 3.5 Nova demanda

**Fonte da lista e validação:**
- **Sai** o `knownProjects`, com os testes dele (`test/actions.test.js`). Também saem as dependências `pastasVistas` e `escondidos` do `createActionRoutes` e do `server.js`.
- **Entra** `projetosDaEscolha(cadastro, maquinas)` em `src/projetos.js`. Ela é pura e recebe a mesma cópia do cadastro em memória (3.3). O formato de saída não muda: `[{ nome, pastas: { maquina: caminho } }]`. Ficam de fora os escondidos, as máquinas fora da escolha e os projetos sem pasta em nenhuma máquina da escolha.
- Ela alimenta `GET /api/projects` e as rotas da escolha.

**Pedido novo (`handleDemanda`):**
- A pasta tem de ser a cadastrada daquele projeto naquela máquina.
- `pedidoDeDemanda` recebe as pastas cadastradas da máquina.
- `novaDemanda` passa a receber o `projeto` de quem chama, e não o calcula mais.
- O nome gravado é o do projeto cadastrado.

**Filha:**
- Abre em `projectRoot(parent.cwd)`, como hoje, e é aceita se `projetoDe` achar um projeto **pela pasta** (3.3, regra 1).
- A demanda grava esse projeto.
- Ela não passa pelo `includes` das pastas cadastradas, que valem só para o pedido novo.

**"Nova demanda com esta sessão"** (`src/projetos-rotas.js`) grava `projetoCadastrado` da sessão. Sessão sem projeto é recusada com 409: "cadastre o projeto desta pasta antes".

**Na tela:**
- Sem nenhum projeto na lista, a janela mostra "Cadastre seu primeiro projeto", com o botão do formulário, no lugar do `<select>`.
- **Projeto marcado ao abrir.** Vale o que o #93 já pôs no `main` (`projetoDePartida` em `public/projetos.js`):
  - Aberta da página de um projeto, a janela vem com ele marcado.
  - Se esse projeto não está na lista, nada fica marcado e o Abrir fica desligado. Isso acontece quando ele não tem pasta em nenhuma máquina da escolha.
  - Aberta de outro lugar, vale a escolha da vez anterior.
  - Quando nada fica marcado, o `<select>` mostra a opção vazia "Escolha um projeto", em vez de marcar a primeira da lista.
- **Aviso de projeto sem pasta, junto do campo Projeto.**
  - Hoje o aviso do #93 sai no `launch-feedback`, no fim da janela, abaixo do Abrir. Quem olha o topo vê o campo vazio sem saber por quê.
  - Ele passa para logo abaixo do campo Projeto: "O projeto "X" ainda não tem pasta em nenhuma máquina."
  - Vem com o botão **Cadastrar a pasta**, que abre o formulário de Editar desse projeto (3.4). Salva a pasta, a janela recarrega a lista e marca o projeto.
  - Sem o Ajuste Abrir sessões, o botão não aparece e o aviso diz só que falta a pasta.
  - Some quando você escolhe outro projeto, como hoje.
  - O `launch-feedback` volta a mostrar só o resultado do Abrir.

### 3.6 Caminhos (`src/cadastro.js`, puro)

- **`normalizar(caminho)`:**
  - Faz NFC (os caminhos do `~/.claude.json` no macOS podem vir em NFD).
  - Depois aplica `path.posix.normalize`, que junta `//` e tira `.`.
  - Tira a barra do fim.
  - Vale para tudo o que é comparado ou gravado: cadastro, `cwd` em `projetoDe` e sugestões.
- **`caminhoValido(caminho)`**, sobre o normalizado:
  - Absoluto, até 300 caracteres.
  - Sem segmento `..`.
  - Só os caracteres `/^[\p{L}\p{N}_ .\/@+-]+$/u`.
  - O que falha dá 400 antes de chegar ao `ssh` ou ao disco.
- **`pastaUtil(caminho)`:** aplica `projectRoot` e tira:
  - `node_modules` em qualquer segmento;
  - `/tmp/`, `/private/tmp/` e `/private/var/folders/`.

  Serve às sugestões e à gaveta.

### 3.7 Gaveta "Sem projeto" (`GET /api/projetos/sem-projeto[?todos=1]`)

**De onde vêm os nomes:**
- os do log-job (`projetos()`, guardado por 10 minutos);
- os de `pasta_vista` que passam em `pastaUtil` (o nome e a pasta de cada máquina).

Ficam os que **não** caem num projeto (3.3).

**Cada linha mostra:**
- o nome;
- o cliente do log-job;
- as máquinas e as pastas conhecidas;
- a última atividade, a mais nova entre `pasta_vista.vista_em` e a última sessão no store com aquele nome.

**Corte e ordem:**
- Sem `todos=1`, só aparecem os nomes com atividade nos últimos 90 dias.
- Nome do log-job sem atividade conhecida pelo painel fica só no "ver todos". Ver "Não verificado": a data do log-job.
- A ordem é da atividade mais nova para a mais velha.

**Ações da linha:**
- **Criar projeto:** abre o formulário com o nome, o cliente do log-job e a pasta de cada máquina, quando conhecida.
- **Ligar a…:** escolhe um projeto, e o nome vira apelido dele. Ele salva o projeto com a lista de apelidos atual mais o nome novo.

**Sugestão de cliente no formulário:** vem de duas fontes, sem rota própria: os clientes dos projetos da lista (`GET /api/projetos`) e o cliente do log-job de cada nome (desta rota, com `todos=1`).

**Log-job desligado ou fora do ar:** a gaveta mostra só as pastas, com o aviso do motivo.

**Ajustes:** a gaveta pede só o token, como `GET /api/projetos` e a página do projeto, que já mostram pastas. O Ajuste `launch` vale para as rotas de `/api/cadastro` e para as que mudam algo.

### 3.8 Lista e página (o que o PR 6 muda no PR 4)

**Lista (`listaDeProjetos`):**
- Mostra só os cadastrados.
- A atividade e as sessões rodando de cada projeto contam por `projetoCadastrado`.

**Página (`paginaDoProjeto`):**
- **Pastas por máquina:** são as cadastradas.
- **Sessões abertas:** as que têm `projetoCadastrado` igual ao projeto.
- **Últimos registros:**
  - Junta os `registros(nome, 20)` de cada nome do projeto (nomes de pasta, repositórios e apelidos, até 10 nomes, em paralelo).
  - Ordena por `loggedAt` e fica com os 20 mais novos.
  - Um nome que falha não derruba os outros, e o motivo aparece uma vez.

**Ligar:** "do mesmo projeto" passa a ser `projetoCadastrado` igual a `demanda.projeto`, sem diferença de maiúsculas.

### 3.9 Telas (layout a validar no Claude Design)

**Canvas:** "Layout — Cadastro de projetos (PR 6)", https://claude.ai/artifact/DFByCVL1sYdfUh77R6qLnu (10/12/2026). O canvas é o contrato do layout: o painel sai igual aos quadros. Cópia dos quadros em `docs/redesign/projetos/` (precisam do `support.js` do canvas, não abrem sozinhos).

| Quadro | O que mostra |
|---|---|
| `ProjetosNovo` | Lista com "Novo projeto" no topo (laranja, ao lado de "Mostrar escondidos") e a gaveta "Sem projeto" aberta no pé: nome, cliente do log-job, máquina e pasta (o caminho quebra linha, sem reticências), última atividade, "Criar projeto" e "Ligar a…"; no fim, "Ver todos (N)". |
| `NovoProjeto` | O formulário (moldura do `#launch`, 560 px): nome, cliente com sugestões em pílulas, um cartão por máquina com o caminho e a lista de sugestões aberta (a pasta que já é de outro projeto vem apagada, com o nome do dono), "A própria pasta é um repositório", máquina sem pasta tracejada, apelidos como etiquetas, Cancelar e Salvar. |
| `EditarProjeto` | Editar: caixas dos repositórios de uma pasta-mãe (worktree marcado), "pasta não encontrada" (amarelo, deixa salvar), "sem resposta" com "↻ tentar de novo" (lilás, deixa salvar), uma recusa de unicidade, "Apagar projeto" no rodapé e a janela de confirmação. |
| `NovaDemandaProjeto` | Nova demanda: "Cadastre seu primeiro projeto" no lugar do select; "Escolha um projeto" com Abrir desligado; o aviso de projeto sem pasta logo abaixo do campo, com "Cadastrar a pasta". |
| `GavetaEditar` | "Editar" no topo da página do projeto (o cliente continua editável ali, como no PR 4); a gaveta fechada; a gaveta com o log-job fora do ar (só pastas, com o aviso); a janela "Ligar a um projeto". |
| `CelProjetos`, `CelNovoProjeto` | Celular a 375 px: "Novo projeto" no cabeçalho, gaveta com os botões lado a lado; o formulário na largura da tela menos 20 px, rolando. |


**Formulário do projeto:** é uma janela, como a da Nova demanda. De cima para baixo:
- nome;
- cliente, com sugestões;
- uma linha por máquina, com o campo de caminho e sugestões. Escolhida a pasta, aparece embaixo:
  - a lista de repositórios com caixas, ou "a própria pasta é um repositório";
  - "pasta não encontrada" ou "não consegui falar com a vps-dev agora", quando for o caso;
- apelidos, como etiquetas;
- Salvar e Cancelar. "Apagar projeto" só aparece ao editar e pede confirmação.

**Página de Projetos:**
- "Novo projeto" no topo.
- A gaveta "Sem projeto", fechada, no pé da página.

**Página do projeto:** "Editar" no topo.

**Nova demanda:**
- os estados de 3.5 (nenhum projeto e "Escolha um projeto");
- o aviso de projeto sem pasta logo abaixo do campo Projeto, com o botão Cadastrar a pasta.

**Em geral:**
- As ações que mudam algo aparecem só com o Ajuste Abrir sessões ligado.
- Celular a 375 px. Só o Chrome.

### 3.10 Documentação

- `GLOSSARY.md`: os termos de 3.1.
- `docs/tecnico.md`: as tabelas, as rotas novas, `sem-projeto` reservado e a saída da sincronização.
- `arquitetura-ferramenta-central.md`, seção 4.3: criar à mão feito, juntar resolvido pelos apelidos.

## 4. Critérios de aceite

1. **Migração.** Depois dela, a lista de Projetos fica vazia e a Nova demanda mostra "Cadastre seu primeiro projeto".
2. **Gaveta.** Com uma `pasta_vista` e um store falsos, a gaveta traz só os nomes com atividade em 90 dias, sem `node_modules` nem scratchpad. Com `todos=1`, traz o resto. Fica num teste.
3. **Cadastro do `pagamento`.**
   - Digitar "pagam" sugere a pasta `…/oabrj/pagamento` no Mac.
   - Os 4 repositórios aparecem para marcar.
   - Salvo sem a VPS, a Nova demanda oferece `pagamento` só no Mac e abre a sessão em `…/oabrj/pagamento`.
4. **Pasta-mãe com worktrees.** A pasta `…/oabrj/intranet` lista `intranet-backend-wellhub-key` como repositório, porque o `.git` dela é um arquivo.
5. **Sessão por pasta.** Uma sessão em `…/oabrj/pagamento/java-oabrj-pagamento`, ou num worktree dela, aparece na página de `pagamento`. O cabeçalho do Quadro e o detalhe ligado levam a essa página.
6. **Apelido.** `intranet` com o apelido `oabrj-intranet` mostra os registros do log-job desse nome, e o nome sai da gaveta.
7. **Unicidade.** Marcar em outro projeto um repositório que já é de `intranet` é recusado com o nome do projeto dono. Dois projetos com pastas chamadas `backend` são aceitos.
8. **Renomear e apagar.** Renomear leva junto as pastas, os nomes e as demandas. Apagar devolve o projeto à gaveta, sem mudar nada no disco.
9. **VPS e caminhos.**
   - Com a VPS fora do ar, o formulário avisa na linha dela e salva o resto.
   - Um caminho com `;`, `$(`, `'` ou `..` dá 400 e não chega ao `ssh`. Fica num teste com o runner falso.
10. **Nova demanda.**
    - A Nova demanda recusa, no servidor, uma pasta que não é a cadastrada.
    - A filha de uma sessão numa subpasta do projeto é aceita e grava o projeto.
    - "Nova demanda com esta sessão" grava o projeto cadastrado, e numa sessão sem projeto é recusada.
    - Aberta pela página de um projeto sem pasta nas máquinas da escolha:
      - o aviso aparece logo abaixo do campo Projeto, e não no fim da janela;
      - Cadastrar a pasta abre o Editar desse projeto;
      - depois de salvar, o projeto fica marcado e o Abrir liga.
11. **Demanda antiga.** Cadastrar `painel-claude` faz a demanda antiga dele voltar à página.
12. **Rotas.**
    - As rotas novas recusam o token fora do cabeçalho.
    - As de `/api/cadastro` e as que mudam algo respeitam o Ajuste `launch`.
    - Mudar só o cliente ou só o escondido continua funcionando com o corpo parcial.
    - Uma pasta que já é de outro projeto na mesma máquina é recusada.
    - `sem-projeto` não pode ser nome de projeto.

## 5. Riscos

- **Lista vazia no primeiro dia.** Até você cadastrar, a Nova demanda não tem projeto nenhum. A gaveta com "Criar projeto" encurta isso. A migração não faz cadastro automático, por decisão.
- **Consultas ao log-job.** Um projeto com muitos nomes faz até 10 consultas por página aberta. O cache de 60 s por nome segura.
- **`~/.claude.json` grande na VPS.** Passando de 2 MB, a leitura vem cortada, o parse falha e as sugestões ficam só com a `pasta_vista`. Hoje ele tem 244 KB.

## Não verificado

- Se o `updatedAt` de `GET /projects` do log-job muda a cada registro novo. Se mudar, ele vira a última atividade dos nomes sem pasta na gaveta. Até lá, esses nomes ficam só no "ver todos".

## Revisão

**Rodada 1 (08/12),** sem o histórico da conversa, contra o código. Corrigido:
- `novaDemanda` e "Nova demanda com esta sessão" gravam o projeto cadastrado.
- Os worktrees das pastas-mãe são achados com `-e .git`.
- As sessões ganham `projetoCadastrado` no `decorate`, porque a view não tem `cwd`, e o Quadro e o detalhe ligado passam a usá-lo.
- `knownProjects` sai, e entra `projetosDaEscolha`.
- O regex de `ROTA_PROJETO` foi ajustado, e as rotas de cadastro ficaram em módulo próprio.
- A filha tem regra.
- Nome de pasta repetido é aceito.
- O `<select>` ganhou a opção vazia.
- A `jaguar-beta` tem decisão.
- Há um filtro só (`pastaUtil`).
- `aspas` é reaproveitada, e a leitura na VPS é feita sem `node`.
- Os caminhos passam por NFC e normalização, com a regex `u`.
- As sugestões têm cache.
- As rotas pedem o Ajuste `launch`.
- Saíram a rota de clientes e o aviso de pasta na página.

**Rodada 2 (08/12).** Corrigido:
- Editar aceita o corpo parcial e valida a junção com o atual.
- A pasta é única por máquina.
- O cadastro fica em memória para o `decorate`, ligado depois do banco.
- Saiu o filtro "fora da pasta do usuário".
- O Ajuste da gaveta ficou definido.
- A busca pelo nome procura primeiro o nome do projeto, e um nome não pode ser de dois projetos.
- As rotas que partem do `store.get()` chamam `projetoDe` ali mesmo.
- Renomear só a grafia funciona.

**Rodada 3 (08/12): aprovada.** Ajustados ainda: a pasta de uma máquina que saiu dos Ajustes não bloqueia a edição, e `projetosDaEscolha` usa o cadastro em memória.
