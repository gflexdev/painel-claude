# Spec — PR 8 e PR 9: Dev-flow Mesa

Status: **aprovada** (10/12/2026), depois de duas rodadas de revisão. A rodada 2 conferiu a spec contra o código
do PR 6 na `main` (7ce91c6). Os estados que faltavam já estão no canvas (quadro `Web-Mesa-Estados-2`). Origem: o estudo `mesa-dev-flow.md` (decisões 1 a 17 e as regras de
layout), o ADR 0007 e o layout que você aprovou no canvas (10/12). Depende do PR 6 (projetos cadastrados à mão),
porque cada raia sai de um projeto cadastrado e a pasta de cada máquina vem do cadastro.

**O layout é contrato.** A página é feita como está no canvas, com as medidas, cores, fontes, espaços e textos de
lá. O que a spec não diz, o canvas diz. Se o código e o canvas divergirem, o canvas vence, e a mudança de layout
passa por você antes (3.2).

## 1. O que entra

**PR 8 — a Mesa que lê.** Dá para trabalhar olhando para ela, ainda sem abrir nada.
1. Medição no servidor, com os scripts do plugin `jp` rodando no clone do Mac, numa fila de um repositório por vez.
2. A página **Mesa**: o mapa com uma raia por repositório, as caixas Revisar, Staging, Validação e Production, as
   gavetas de Revisar e de Staging/Production só com as listas, e a pílula "sua vez".
3. A **busca por PR** e a **Ficha da Change**.
4. O bloco **Dev-flow** na página do Projeto, com as chaves Na Mesa, Repositório vigiado e Medição automática.
5. Os Avisos do **Repositório vigiado**.

**PR 9 — as ações.**
1. Os modos **Revisão** e **Publicação**.
2. Os botões ▶ das caixas e das gavetas, cada um abrindo uma Demanda com uma Sessão do motor, na máquina da Escolha
   ou na outra.
3. A fila de espera por vaga, o fim do passo e a convivência com Sessões de passo de fora.
4. Os scripts que rodam sem sessão: descartar o rascunho e descartar o registro sem sinal.
5. O ▶ no celular.

**Fora:** tudo do capítulo 4 do estudo (Alerta, Fechar o ciclo, Com os autores, Mine, Track do branch, News items,
Começar uma Change, validar e reprovar), a tela da Mesa no relógio e no display, e um limite próprio de revisões.

## 2. Fatos conferidos (10/12)

**Plugin.**
- Instalado como `jaguar-plus@onebeat`, versão 0.49.2, em `~/.claude/plugins/cache/onebeat/jaguar-plus/0.49.2`
  (`~/.claude/plugins/installed_plugins.json`), no Mac e na vps-dev (`/home/dev/...`, o mesmo arquivo de lá). O
  `plugin.json` tem o nome `jp`.
- O login do Dev-flow é válido no Mac (até 13/12) e na vps-dev (até 14/12), com Maintainer nos 6 repositórios da
  Onebeat.
- O `devflow.sh` precisa de `node`, que na vps-dev vem do nvm e não está no PATH de um ssh sem login (spec do PR 6).
  O `session.sh` e o `rascunho.sh` precisam de `jq`, que a vps-dev tem.
- O `repo` do topo do `--summary` é o repositório da Espera e vem `null` sem Change em Espera
  (`flow-queue-report.mjs:459`). O nome no GitHub está em `urlRepo`, e o Maintainer em `souRevisor`.
- As linhas com `alerta` saem de Revisar, Staging e Production e vão para `alerta` (`flow-queue-report.mjs:419`).
- `flow.sh` faz `git fetch` a cada chamada, menos com `FLOW_SEM_FETCH=1` (`flow.sh:58`).
- `flow-queue.mjs --summary` no clone do Mac:
  - O BETA levou 39 s e saiu com código 0.
  - Devolve `viewer`, `repo`, `now`, `topologia`, `mesa`, `avisos`, `github` e outros campos.
  - Em `mesa`: 13 em `revisar`, 8 em `publicarHml`, 3 em `publicarProd` e 43 em `comAutores`.
  - Cada linha traz `acao`, `alerta`, `autor`, `branch`, `comando`, `conjunto`, `desde`, `em_preparo`, `espera`, `hml`,
    `prod`, `review`, `label`, `rotulo`, `state`, `rodadas`, `parada`, `titulo`, `urls`, `vez` e `migracao_manual`.
- Os estados que estão em `comAutores`: 6 "em homolog, aguardando validação" (35), 4 (4), 6a "correção pendente" (3)
  e 2 (1). Em `publicarProd`, só o 6b. O 6a é refazer a rodada de Staging num PR novo, não Validação; em ambiente
  único, a Validação é o 6p (`reference-states.md`).
- `devflow.sh step-session list --json` levou 1 s. Traz só as sessões vivas, em `sessions[]`, com `id`, `repo`,
  `step` (review ou train), `pr`, `environment`, `login`, `machine` (o hostname, `devflow.mjs:156`), `since`,
  `heartbeat_at` e `draft_ready`. Nessa hora havia uma Train de Staging viva do BETA, na vps-dev.
- O registro local da Sessão de passo (`skills/flow/scripts/session.sh`):
  - Fica em `<git-common>/flow/sessoes/<chave>.json`, com a chave `review-<N>` ou `esteira-hml|prod`, no clone da
    máquina onde a sessão roda.
  - A sessão o apaga no fim (`close`).
  - Quando o Dev-flow dá a sessão por fechada, o `signal` registra de novo lá, com outro id (`session.sh:141`).
  - Com o Dev-flow fora, só o registro local existe.
  - Uma Train por repositório, de qualquer ambiente: o `register` recusa a segunda com exit 3 (`session.sh:106`).
  - `session.sh discard <chave>` apaga o local e avisa o Dev-flow. `devflow.sh step-session discard ID` só fecha no
    Dev-flow.
- `flow-actions.mjs`:
  - Os botões de review e de publicação de uma Change embrulham o comando do passo num pedido para o app abrir
    outra sessão (`stepSession`: "start_session com…"). Esse embrulho não serve ao painel, onde a Sessão do motor
    já é a Sessão de passo.
  - O comando de dentro, sim, serve: `/jp:pr-review N --session`, `/jp:flow train staging|production [--only N] --session`.
  - `checkPrompt`, `batchCheckPrompt` e `validateLabel` são exportados e servem como estão.
- `rascunho.sh` (`skills/pr-review/scripts/`) tem `list --json` e `discard <PR>`. O rascunho fica no clone da
  máquina onde foi salvo. O Dev-flow só sabe que ele existe (`draft_ready`), nunca o texto.

**Painel** (conferido na `main` em 7ce91c6, depois do PR 6; as referências são por nome, porque as linhas mudam).
- A Nova demanda é `POST /api/demandas` (`handleDemanda` em `src/actions.js`). O caminho que ela segue:
  1. pede o Ajuste `launch`;
  2. a máquina vem do corpo (sem ela, o Mac), e a Nova demanda não chama a Escolha;
  3. `pedidoDeDemanda(corpo, pastas)` aceita só a pasta cadastrada de um projeto naquela máquina
     (`projetosDaEscolha`), e o projeto da demanda é o dono dessa pasta;
  4. `pastaExiste(maquina, pasta)` (de `src/cadastro-rotas.js`) confere que a pasta existe. A máquina que não
     responde dá 502; a pasta que não existe dá 400 ("clone antes");
  5. `motor.disponivel()`, depois `novaDemanda` → `banco.criarDemanda` →
     `motor.abrir({ demanda, modelo, pedido, maquina, modo })` → `vigia.watch` quando vem com `vigiar`.
- O modelo de cada modo é escolhido na página (`MODELO_DO_MODO`, `public/modos.js`). O servidor só valida a lista.
  `pedidoDeDemanda` aceita qualquer chave de `MODOS`.
- Na VPS, o motor sobe o `claude` com `cd '<pasta>' && exec env … claude` (`comandoRemoto`, `src/remoto.js`). Ele
  **não procura** o `claude` nem o `node` no nvm: usa o PATH do ssh sem login, e o código 127 vira "o claude não foi
  encontrado (PATH do ssh sem login)". O PR 6 também evitou o `node` na VPS: o `~/.claude.json` de lá é lido com
  `head -c 2000000` e o parse é feito no Mac (`SCRIPT_DO_CLAUDE_JSON`, `src/cadastro.js`).
- A função de aspas é `aspas`, de `src/remoto.js`. O PR 6 a usa nos scripts que levam caminho
  (`scriptDaPasta`), e o caminho só entra depois de `caminhoValido`.
- `escolherMaquina` (`src/escolha-maquina.js`) filtra as máquinas por estas condições, nesta ordem: sem pasta, rede
  que não alcança, limite de sessões e Carga crítica. `escolhaDoProjeto({ projeto, padroes, maquinas, contagem,
  limites, niveis, estadoDaRede })` monta as entradas a partir de `projeto.pastas` (`{ maquina: caminho }`). A rota
  `GET /api/escolha` (`src/escolha-rotas.js`) só junta as dependências e chama essa função.
- O runner `createRunner` (`src/carga-rotas.js`) roda um script no Mac com `/bin/sh` (com o PATH de `scriptPath`) e
  na VPS com `ssh`, com timeout e `maxBuffer` de 4 MiB. A instância dele é `cargaRun` (`src/server.js`). Na falha, ele
  rejeita só com as 2 últimas linhas do stderr, e o código de saída se perde.
- **O cadastro do PR 6** (`src/banco.js`, migração 5; `src/cadastro.js`; `src/projetos.js`):
  - `projeto(nome COLLATE NOCASE)`, `projeto_pasta(projeto, maquina, caminho)` com uma pasta por máquina e
    `UNIQUE (maquina, caminho)`, e `projeto_nome(nome PRIMARY KEY, projeto, tipo 'repositorio' | 'apelido')`. As
    chaves estrangeiras das filhas são `COLLATE NOCASE … ON UPDATE CASCADE ON DELETE CASCADE`, para trocar só a grafia
    do nome não perder as filhas.
  - O nome do projeto, os repositórios e os apelidos formam **um espaço de nomes só**: nenhum deles pode repetir o de
    outro projeto (`cadastroDoProjeto`). O nome do projeto não tem barra nem é `.`/`..`, e `sem-projeto` é
    reservado.
  - Os repositórios são nomes de subpasta de um nível da pasta-mãe. **Quando a própria pasta é o repositório, o
    projeto fica sem repositórios** (o formulário mostra "A própria pasta é um repositório" e não grava linha).
  - Pastas de projetos diferentes podem ficar uma dentro da outra na mesma máquina, e vale a mais longa
    (`projetoPelaPasta`). Duas pastas iguais na mesma máquina, não.
  - `salvarProjeto` apaga e grava de novo as pastas e os nomes do projeto a cada edição.
  - O servidor guarda o cadastro em memória (`cadastroEmMemoria`) e relê com `aoMudarCadastro` quando um projeto é
    salvo ou apagado. `banco.projeto(nome)` e `banco.cadastro()` leem do banco.
  - Cada sessão do snapshot leva `projetoCadastrado` (`projetoDe`) e `filhaAceita` (`projetoPelaPasta` na raiz do
    cwd).
  - `GET /api/cadastro/*` pede o token **e o Ajuste `launch`**, porque devolve caminhos das máquinas.
    `POST /api/projetos/<nome>` e `/apagar` vivem em `src/projetos-rotas.js` (`ROTA_PROJETO` aceita só
    `/registros` e `/apagar` depois do nome). `nomeDaRota` decodifica o nome da URL.
  - A página do projeto abre por endereço: `#/projeto/<nome>` (`projetoDoEndereco`, `public/app.js`). Sair da
    visão Projetos tira o endereço.
- A cor do projeto (`src/cores-projeto.js`) é dada pelo servidor, por nome de projeto, de 1 a 6
  (`--cb-projeto-N`).
- Ganchos:
  - O fim de turno do motor chega ao `onSessionChange(before, after, event)` do store (`src/server.js`) como `Stop`.
  - A vigia avisa "terminou" no `Stop` e se desliga no `done` e no `error` (`src/vigia.js`).
  - O Aviso que chega ao aparelho tem só `status`, `name`, `project`, `machine`, `sessionId` e `pedido`: o
    `pushAviso` (`src/push.js`) copia campo a campo.
  - O link sai do `sessionId` (`public/aviso.js`), e um `status` desconhecido vira o título "Aviso".
  - Com o app aberto, o `open-hash` só aceita `#sessao=` (`public/app.js`). Nem o `#/projeto/` passa por ele.
- Uma página se registra em `VISOES` (`public/navegacao.js`), `ICONES` (`public/menu.js`), `TELAS`
  (`public/app.js`) e numa `<section>` do `index.html`. Os dados chegam por fetch quando o SSE `/api/stream` avisa.
  A barra do celular (`ITENS_DA_BARRA`) já tem 6 itens, com rótulos curtos para caber em 375 px.
- A última migração é a 5 (PR 6). A Mesa fica com a 6 (PR 8) e a 7 (PR 9).
- O PR 5 mostra os comandos de plugin na sessão do motor (selo `plugin <x>`): os `/jp:*` existem lá.

**Pastas.** O painel já viu sessões nos clones:
- no Mac: `…/onebeat/jaguar-beta`, `…/onebeat/jaguar-plus-frontend`, `…/onebeat/hering/hering-jaguar-beta` e
  `…/onebeat/hering/hering-jaguar-plus-frontend`;
- na vps-dev: `~/projects/jaguar-beta`, `~/projects/jaguar-plus-frontend`, `~/projects/hering-jaguar-beta` e
  `~/projects/hering-jaguar-plus-frontend`.

## 3. Desenho

### 3.1 Termos

Os termos já estão no `GLOSSARY.md`: Change, Mesa, Revisão, Publicação, Repositório vigiado e Ficha da Change.
Entram mais dois:
- **Raia**: a linha de um repositório na Mesa;
- **Caixa**: um passo da raia (Revisar, Staging, Validação ou Production).

**Identidade, nome e cor da raia** (rodada 2, regra nova):
- Uma raia é um par (projeto, repositório) do cadastro:
  - o projeto **sem repositórios** é uma raia só, e o clone é a própria pasta (`repositorio = ''`);
  - o projeto **com repositórios** tem uma raia candidata por repositório, e o clone é `<pasta>/<repositorio>`.
- O **id da raia** é o nome do repositório, ou o do projeto quando ele não tem repositórios. É único no painel
  inteiro, porque o PR 6 põe os dois no mesmo espaço de nomes. Esse id é o `:raia` das rotas, do endereço
  `#/mesa/<raia>/<caixa>` e da etiqueta do Aviso.
- O **nome na tela** é o nome do projeto, ou `<projeto> · <repositorio>` quando o projeto tem repositórios.
- A **cor** é a do projeto (`src/cores-projeto.js`).
- Os rótulos do canvas (BETA, FRONTEND, HER · BETA, HER · FRONTEND) saem daí: são os nomes que você der aos quatro
  projetos no cadastro (3.5).

### 3.2 Layout: o canvas é a fonte

- **Referência:** a fileira "Dev-flow Mesa" do [canvas](https://claude.ai/artifact/Ft3RMSivNa8XTas3AMNXFL). A cópia de
  cada quadro, na versão aprovada, está em `docs/redesign/mesa/`. Cada quadro é a referência de uma parte:

  | Quadro | Parte |
  |---|---|
  | `Web-Mesa.dc.html` | o mapa, o cabeçalho, a busca e a pílula |
  | `Web-Mesa-Revisar.dc.html` | a gaveta de Revisar |
  | `Web-Mesa-Staging.dc.html` | a gaveta de Staging, que é a mesma de Production |
  | `Web-Mesa-Estados.dc.html` | os estados: só para ler (sem Maintainer), login vencido na VPS, Dev-flow fora, tudo em dia; o fim do passo; o bloco Dev-flow do Projeto |
  | `Web-Mesa-Estados-2.dc.html` | medindo, formato novo do plugin, sem o clone na VPS, a Mesa sem o plugin, esperando vaga e passo rodando fora da Mesa (na caixa e na gaveta) |
  | `Web-Mesa-Busca.dc.html` | a busca aberta |
  | `Web-Mesa-Ficha.dc.html` | a ficha |
  | `Cel-Mesa.dc.html` e `Cel-Mesa-Caixa.dc.html` | o celular |

- **Valores:** as medidas, cores, raios, sombras, fontes, tamanhos e textos saem desses arquivos.
  - Cor ou tamanho que já existe em `public/tokens.css` usa o token. O que não existe entra como token novo com
    `--cb-mesa-*`: as cores dos modos (Revisão `#C3E88D`, Publicação `#FFB38A`) e o listrado da Espera.
  - Efeitos: o brilho da caixa achada (`@keyframes acha`), as setas que pulsam e o Clawd que anda. Todos param com
    `prefers-reduced-motion`.
- **Regras de layout** (estudo, capítulo 6): a caixa com `min-width: 0` e o ▶ na largura dela, no pé; a linha de
  botões que quebra; as camadas próprias; as ligações que param na borda das formas; e nada de emoji como ícone (a
  pausa e os ícones das caixas são SVG).
- **As cópias** de `docs/redesign/mesa/` servem para ler os valores. Elas não abrem sozinhas (dependem do
  `support.js` do Claude Design). A comparação visual é sempre contra o canvas.
- **Desenhados depois da revisão (10/12):** os seis estados do quadro `Web-Mesa-Estados-2` e o Aviso do `Cel-Mesa`,
  que agora tem só as contagens ("Mesa · BETA", "2 em Revisar, 1 em Staging"; 3.11 e ADR 0001). Os textos dos
  botões são os do canvas: "Entrar na VPS", "↻ medir de novo", "Cadastrar a pasta", "↻ procurar de novo",
  "Cancelar" e "Ligar a uma Demanda".
- **Sinais novos do canvas:** ⧗ para "esperando vaga" e o Clawd de borda tracejada para a Sessão de passo de fora
  da Mesa. Com uma Train viva, a caixa de Production diz que o ▶ volta quando ela acabar.
- **Mudança de layout:** o que precisar mudar na hora de fazer (um dado que não existe, um texto longo demais) vai
  primeiro para o canvas e para você. Só depois para o código.
- **Dados do canvas:** um plugin falso em `test/fixtures/jp-falso/` devolve os dados de exemplo do canvas: as quatro
  raias, o #1170, a busca "117" e o resto. O painel de teste lê esse plugin por `PAINEL_JP_DIR` (3.3), e a página
  sai com o conteúdo dos quadros, para comparar lado a lado (4.1).

### 3.3 O plugin (`src/mesa-plugin.js`)

- **Onde está:**
  - a entrada de `~/.claude/plugins/installed_plugins.json` cujo `installPath/.claude-plugin/plugin.json` tem o
    nome `jp`;
  - ou então `PAINEL_JP_DIR`, que serve aos testes e a quem desenvolve o plugin.
  - A versão aparece no rodapé da Mesa. Abaixo de 0.49, ou sem plugin, a Mesa mostra o estado "plugin ausente".
- **Na VPS:** o plugin é a entrada do `installed_plugins.json` de lá. O arquivo é lido por `ssh` com `head -c` e o
  parse é feito no Mac, como o PR 6 faz com o `~/.claude.json`. A leitura acontece na primeira medição e fica
  guardada com a máquina.
- **O `node` na VPS:** só o `devflow.sh whoami` precisa dele lá (a Fila e as Sessões de passo rodam no Mac;
  `session.sh` e `rascunho.sh` usam `bash` e `jq`). O painel não tem hoje um jeito de achar o `node` do nvm: o
  `src/remoto.js` não procura, ele confia no PATH do ssh. A chamada na VPS começa com
  `. "$HOME/.nvm/nvm.sh" >/dev/null 2>&1;`, que põe no PATH o `node` padrão do nvm. Sem nvm, o `node` do PATH vale.
  Sem nenhum dos dois, o código 127 vira o estado "sem node na <máquina>" da raia, e o login daquela máquina fica
  "não conferido". Decidido em 10/12.
- **Como roda:** pelo `cargaRun` da máquina, com `cd '<clone>'` e `CLAUDE_PROJECT_DIR=<clone>` e
  `CLAUDE_PLUGIN_ROOT=<installPath>`. Os dois caminhos passam por `caminhoValido` e entram com `aspas`
  (`src/remoto.js`), como no `scriptDaPasta` do PR 6. O clone vem do cadastro (3.1), nunca de quem pede. A Fila, a
  ficha e as Sessões de passo rodam no Mac. O que é de uma máquina (rascunho, registro local, login) roda nela. As
  chamadas são estas:

  | Chamada | Onde | Para | Tempo-limite |
  |---|---|---|---|
  | `node skills/flow/scripts/flow-queue.mjs --summary` | Mac | Fila (caixas, busca) | 5 min |
  | `bash scripts/lib/devflow.sh step-session list --json` | Mac | passos vivos de todos, bloqueio, "rodando fora" | 30 s |
  | `bash skills/flow/scripts/session.sh list --json` | cada máquina | fim do passo (3.10) | 30 s |
  | `bash skills/pr-review/scripts/rascunho.sh list --json` | cada máquina | rascunhos | 30 s |
  | `FLOW_SEM_FETCH=1 bash skills/flow/scripts/flow.sh --json --pr N` | Mac | ficha e busca fora da Mesa | 60 s |
  | `bash scripts/lib/devflow.sh whoami` e `hostname` | cada máquina | login vencido; hostname → máquina | 30 s |
  | `bash skills/pr-review/scripts/rascunho.sh discard N` (PR 9) | máquina do rascunho | descartar rascunho | 30 s |
  | `bash skills/flow/scripts/session.sh discard <chave>` (PR 9) | máquina do registro | registro sem sinal, seu | 30 s |
  | `bash scripts/lib/devflow.sh step-session discard ID` (PR 9) | Mac | registro sem sinal de outra pessoa | 30 s |

- **Hostname:** o `machine` do Dev-flow é o hostname. A medição guarda o `hostname` de cada máquina para traduzir
  "vps-dev" do painel e o nome que o Dev-flow mostra.
- **Campos lidos.** A Mesa lê só os campos que o capítulo 2 lista, e lê pelo nome.
  - Campo que falta numa linha deixa a linha com "—". Sem `mesa` no topo, a Mesa mostra o estado "formato novo do
    plugin", com a versão, e mantém a última leitura boa.
  - O nome no GitHub sai de `urlRepo`. O estado "sem Maintainer" sai de `souRevisor`.
  - Um teste com a saída real gravada (`test/fixtures/flow-queue-0.49.2.json`) segura isso.
- **Códigos de saída do cliente** (`devflow.sh`):
  - 1 é recusa (o motivo vai na raia);
  - 3 é "Dev-flow fora" (fica a última leitura, com a idade);
  - o texto do login vencido vira o estado "login vencido".
  - Para isso, o runner passa a pôr no erro o código de saída e o stderr inteiro (`erro.codigo`, `erro.stderr`),
    sem mudar a mensagem que a Carga já usa.

### 3.4 Medição (`src/mesa-medicao.js`)

- **Fila:** uma medição por vez, para todos os repositórios. O mesmo repositório não entra duas vezes na fila.
- **Quando mede:**
  - ao abrir a Mesa, se a leitura tem mais de 2 min;
  - no ↻ da raia ou do topo;
  - quando termina uma Demanda da Mesa daquele repositório;
  - de forma automática, nos repositórios com a chave ligada: a Fila a cada 20 min e as Sessões de passo e os
    rascunhos a cada 5 min. O login é conferido a cada 20 min, junto com a Fila.
- **Guarda:** a última leitura boa de cada raia, com a hora, em memória e em
  `DATA_DIR/mesa/<encodeURIComponent(id da raia)>.json` (o id pode ter espaço, acento e `·`).
  Assim o painel reinicia mostrando a última leitura e a idade dela. O erro da última tentativa fica ao lado e não
  apaga a leitura.
- **Caixas** (puro, `public/mesa.js`, testado):
  - Revisar: `mesa.revisar`;
  - Staging: `mesa.publicarHml`;
  - Validação: as linhas de `mesa.comAutores` com `state` 6;
  - Production: `mesa.publicarProd`;
  - as linhas de `alerta` entram na caixa da `acao` delas, com o selo de alerta, para não sumirem do mapa.
  - Repositório de ambiente único (`topologia.ambiente_unico`, Validação no 6p, sem Staging): nenhum dos 4 é
    assim hoje. A raia dele fica para quando houver um, com quadro próprio no canvas.
  - Em cada caixa vêm o total, os em Espera (`espera`), os da sua Vez (`vez`) e a mais antiga (`desde`). As
    Demandas da Mesa rodando ali entram no PR 9, com a `mesa_acao`.
  - A cor da caixa segue a pior Situação dentro dela, na ordem rodando > sua vez > erro > em Espera. A lista é
    ordenada da mais antiga para a mais nova.
- **SSE:** cada medição que termina chama `store.notify()`, e a página pede `GET /api/mesa` de novo.

### 3.5 Dados (`src/banco.js`, migração 6 no PR 8 e 7 no PR 9)

```sql
-- 6 (PR 8)
CREATE TABLE mesa_repo (
  projeto TEXT NOT NULL COLLATE NOCASE REFERENCES projeto(nome) ON UPDATE CASCADE ON DELETE CASCADE,
  repositorio TEXT NOT NULL COLLATE NOCASE DEFAULT '',
  na_mesa INTEGER NOT NULL DEFAULT 1, vigiado INTEGER NOT NULL DEFAULT 0, auto INTEGER NOT NULL DEFAULT 1,
  ordem INTEGER NOT NULL,
  PRIMARY KEY (projeto, repositorio));
-- 7 (PR 9)
CREATE TABLE mesa_acao (
  id TEXT PRIMARY KEY,
  projeto TEXT NOT NULL COLLATE NOCASE REFERENCES projeto(nome) ON UPDATE CASCADE ON DELETE CASCADE,
  repositorio TEXT NOT NULL COLLATE NOCASE DEFAULT '',
  acao TEXT NOT NULL, pr INTEGER, chave TEXT, maquina TEXT,
  estado TEXT NOT NULL CHECK (estado IN ('esperando', 'rodando', 'terminada', 'cancelada')),
  pedida_em INTEGER NOT NULL, demanda_id TEXT REFERENCES demanda(id) ON DELETE SET NULL,
  terminada_em INTEGER, resumo TEXT);
```

- **Por que `COLLATE NOCASE`:** é a regra do PR 6 para as filhas de `projeto`. Sem ela, trocar só a grafia do nome
  não dispara o `CASCADE`.
- **`repositorio = ''`** quer dizer "a própria pasta é o repositório" (o projeto sem repositórios, 3.1). Com isso, a
  linha não depende do caminho de nenhuma máquina.
- **Linha órfã:** `salvarProjeto` regrava os repositórios a cada edição, e não há chave estrangeira para
  `projeto_nome`. Uma linha de `mesa_repo` cujo repositório saiu do projeto (ou que tem `''` num projeto que passou a
  ter repositórios) não vira raia. O POST das chaves (3.6) apaga as órfãs do projeto.
- **`mesa_acao` só no PR 9:** o PR 8 não abre nada, então a tabela não entra nele.
- **Raias da Mesa:** as linhas de `mesa_repo` com `na_mesa = 1` cujo par ainda existe no cadastro e cujo projeto tem
  pasta no Mac. Sem pasta no Mac não há Fila, e a raia mostra "sem o clone no Mac". O `escondido` do projeto não tira
  a raia: quem decide é a chave Na Mesa.
- **Nome no GitHub** (`onebeatco/jaguar-beta`): sai de `urlRepo`.
- **Clone de cada máquina:** a regra de 3.1 sobre a pasta cadastrada daquela máquina. A medição confere que o clone
  existe com o `pastaExiste` do PR 6. Máquina sem o clone fica fora da Escolha daquela raia, com o motivo "sem o
  clone".
- **Cadastro esperado** dos 4 repositórios: um projeto por repositório, sem repositórios marcados ("A própria pasta é
  um repositório"), cada um com a pasta do clone no Mac e na vps-dev:

  | Projeto (nome = rótulo da raia) | Mac | vps-dev |
  |---|---|---|
  | `BETA` | `…/onebeat/jaguar-beta` | `~/projects/jaguar-beta` |
  | `FRONTEND` | `…/onebeat/jaguar-plus-frontend` | `~/projects/jaguar-plus-frontend` |
  | `HER · BETA` | `…/onebeat/hering/hering-jaguar-beta` | `~/projects/hering-jaguar-beta` |
  | `HER · FRONTEND` | `…/onebeat/hering/hering-jaguar-plus-frontend` | `~/projects/hering-jaguar-plus-frontend` |

  Os nomes são os que você decidiu em 10/12. Um projeto "Hering" com a pasta-mãe `…/onebeat/hering` no Mac pode
  existir ao lado: a pasta mais longa vence. Na vps-dev não, porque a pasta-mãe seria `~/projects`, que tem os quatro.
- **`mesa_acao`:**
  - Uma linha por ação; "▶ revisar 13" grava 13 linhas.
  - `pr` é o número que vai no comando (3.8). `chave` é a do registro local (`review-<N>` ou `esteira-hml|prod`),
    e fica nula nas ações sem registro.
  - `estado` diz se a ação espera vaga, roda, terminou ou foi cancelada. `demanda_id` nulo não quer dizer nada
    sozinho.
  - `resumo` é a última resposta da sessão quando a ação termina.

### 3.6 Rotas (`src/mesa-rotas.js`)

Todas pedem o token no cabeçalho. Como no PR 6, **a rota que roda script numa máquina ou muda algo pede também o
Ajuste `launch`**. Só o `GET /api/mesa` não pede, e por isso ele não devolve caminho de máquina: as pastas e os clones
ficam no servidor.

| Rota | `launch` | O que faz |
|---|---|---|
| `GET /api/mesa` | não | as raias (id, nome, cor) com as caixas, as Sessões de passo, os rascunhos, o login por máquina, a idade e o erro de cada leitura, a sua vez somada e a versão do plugin |
| `POST /api/mesa/medir` `{ raia? }` | sim | põe na fila; sem raia, todas |
| `GET /api/mesa/ficha/:raia/:pr` | sim | `flow.sh --json --pr N` no clone do Mac, com cache de 60 s |
| `GET /api/mesa/pr/:pr` | sim | a busca fora da Mesa: `flow.sh` em todas as raias, uma por vez; cada resposta vem com a raia, porque o número se repete entre repositórios |
| `GET /api/mesa/repositorios` | sim | o bloco Dev-flow e o "+ repositório": as raias candidatas de todos os projetos com pasta no Mac, com `topologia` (se o clone do Mac tem `.claude/flow/topology.json`) e as chaves de `mesa_repo` |
| `POST /api/mesa/chaves` `{ projeto, repositorio, na_mesa?, vigiado?, auto?, ordem? }` | sim | grava as chaves de uma raia candidata e apaga as linhas órfãs do projeto (3.5) |
| `POST /api/mesa/acao` (PR 9) | sim | `{ raia, acao, prs, maquina? }`: abre ou põe na espera (3.8) |
| `POST /api/mesa/script` (PR 9) | sim | `{ raia, script: 'descartar_rascunho' \| 'descartar_registro', alvo }` |

- **`:raia`** é decodificada com `nomeDaRota` (PR 6) e tem de ser o id de uma raia do cadastro (3.1). **`:pr`** só
  aceita dígitos. Qualquer outra coisa é recusada com 400 antes de chegar a qualquer script.
- **As chaves ficam fora de `/api/projetos/<nome>/…`**, porque o `ROTA_PROJETO` do PR 6 só conhece `/registros` e
  `/apagar`. Assim a Mesa não mexe em `src/projetos-rotas.js`. No POST, `projeto` tem de existir
  (`banco.projeto`), e `repositorio` tem de ser `''` (projeto sem repositórios) ou um dos `repositorios` dele.

### 3.7 Modos Revisão e Publicação (`src/modos.js`, `public/modos.js`) — PR 9

- `MODOS.revisao = { nome: 'Revisão', leitura: false, modelo: 'opus', entrega: null, mesa: true }`.
- `MODOS.publicacao = { nome: 'Publicação', leitura: false, modelo: 'sonnet', entrega: null, mesa: true }`.
- Nenhum dos dois tem Trava de leitura nem instrução de modo: o pedido vai como está. As permissões são as de
  sempre, e o que o settings não libera vira cartão.
- Os modos com `mesa: true` ficam fora da Nova demanda e da troca de modo. Eles só nascem pela Mesa:
  - `pedidoDeDemanda` recusa esses modos, para o `POST /api/demandas` não abri-los;
  - `public/modos.js` separa os nomes e as cores de todos os modos (o detalhe e o cartão mostram Revisão e
    Publicação) da lista que a Nova demanda e a troca oferecem (`MODOS_DA_TELA`).
- O chip do modo usa a cor do modo no canvas.
- `PAINEL_MESA_MODELO` troca o modelo dos dois modos. Serve só para a prova com Haiku (4.3).

### 3.8 Ações (`src/mesa-acoes.js`) — PR 9

| Ação (caixa) | Pedido da sessão | PR | Chave | Modo | Título da Demanda |
|---|---|---|---|---|---|
| `review` (Revisar) | `/jp:pr-review N --session` | `review` | `review-N` | Revisão | `Review #N · <raia>` |
| `publicar_review` (Revisar, rascunho pronto) | `/jp:pr-review N --publish` | `review` | — | Revisão | `Publicar review #N · <raia>` |
| `release` (Staging) | `/jp:flow train staging --only N --session` | `hml` | `esteira-hml` | Publicação | `Publicar #N em HML · <raia>` |
| `release` (Production) | `/jp:flow train production --only N --session` | `prod` | `esteira-prod` | Publicação | `Publicar #N em PROD · <raia>` |
| `train` (Staging/Production) | `/jp:flow train staging\|production --session` | — | `esteira-hml\|prod` | Publicação | `Train Staging\|Production · <raia> (N)` |
| `pipeline` (Staging/Production) | `/jp:flow pipeline --pr N` | `prod` | — | Publicação | `Pipeline #N · <raia>` |
| `conferir` (Em Espera) | `checkPrompt(change)` do plugin | o do plugin | — | Publicação | `Conferir a Espera #N · <raia>` |
| `conferir_todas` (Em Espera) | `batchCheckPrompt(changes)` do plugin | — | — | Publicação | `Conferir a Espera (N) · <raia>` |

- **"▶ revisar N":** uma ação `review` por PR, na ordem da caixa, sem teto. Elas abrem uma de cada vez, para a
  contagem de sessões por máquina andar a cada abertura.
- **Abrir:** a Demanda nasce no projeto da raia e na pasta do clone da máquina.
  - Uma função comum, tirada do fim de `handleDemanda`, faz `pastaExiste` → `motor.disponivel` → `novaDemanda` →
    `criarDemanda` → `motor.abrir` → `vigia.watch`, com as mesmas respostas 502/400 de hoje. Ela recebe a pasta, o
    projeto e a máquina já resolvidos.
  - Cada rota valida o seu lado. A Nova demanda segue com `pedidoDeDemanda` e a pasta cadastrada. A Mesa usa o
    clone do cadastro (3.1), a máquina da Escolha e os bloqueios abaixo.
  - O clone fica dentro da pasta cadastrada. Por isso `projetoPelaPasta` dá o projeto da raia, e as sessões da Mesa
    saem com `projetoCadastrado` e `filhaAceita` certos, sem mudar o decorate.
- **Máquina:**
  - Sem `maquina`, vale a sugerida de `escolhaDoProjeto`, chamada com `{ nome, pastas: <clone de cada máquina> }`
    no lugar do projeto. As dependências (`contagem`, `limites`, `niveis`, `estadoDaRede`, `padroes`) são as que
    `src/escolha-rotas.js` junta: a Mesa recebe as mesmas no `server.js`, sem extrair a rota.
  - A Escolha ganha uma entrada opcional `recusa` por máquina: o login do Dev-flow vencido vira o filtro
    `recusa`, com esse motivo.
  - O ▶ review pede confirmação, e a escolha da máquina fica nela: "A Escolha decide" ou uma das máquinas com pasta
    cadastrada no projeto. A máquina escolhida vai mesmo no limite, porque você pediu (Desvio 15 do plano do PR 9).
  - **Rascunho:** `publicar_review` e "Descartar rascunho" vão sempre à máquina onde o rascunho está, pela lista de
    rascunhos de cada máquina. A Escolha não entra.
- **Bloqueios:**
  - Antes de abrir, a ação relê as Sessões de passo (1 s).
  - Um review vivo do mesmo PR, de qualquer origem, recusa com "em review por @x na <máquina>".
  - **Uma Train por repositório, de qualquer ambiente** (regra do plugin): uma Train viva recusa `release` e `train`
    nas caixas Staging e Production e esconde os ▶ delas, com "Train de Staging viva na <máquina>".
- **"publicar assim mesmo"** (Em Espera, no hover): é o mesmo `release`, como no mod. Pede confirmação na tela.
- **Na tela, depois do clique** (Desvio 15): a linha diz "abrindo a sessão… no <máquina>" até o POST voltar. A gaveta de
  Revisar põe as em review em cima ("Em review") e as livres embaixo ("Para revisar"), e a linha de cada Change abre a
  Ficha.
- **O review pronto se decide na linha** (Desvio 16): com o rascunho salvo e a sessão de review parada, a linha mostra o
  veredito, o resumo, os motivos do relatório e o que pede você, com "Publicar aprovado" (ou "pedindo mudanças"),
  trocar o veredito e "Descartar". O botão escreve o OK na sessão de review (`POST /api/mesa/decisao`), que publica e
  fecha o passo.

### 3.9 Espera por vaga — PR 9

- Quando a Escolha não acha máquina, a ação fica com `estado = 'esperando'`, sem Demanda, e a caixa mostra
  "esperando vaga (N)".
- A cada fim de sessão do motor (`onSessionChange`) e a cada minuto, a fila tenta a mais antiga primeiro, e os
  bloqueios de 3.8 valem de novo na hora de abrir.
- Uma ação na espera pode ser cancelada pela gaveta (`estado = 'cancelada'`).

### 3.10 Fim do passo — PR 9

**Quem diz o fim é o registro local** (`session.sh list --json`) no clone da máquina da ação. A sessão o apaga
no fim, e ele existe mesmo com o Dev-flow fora. O id do Dev-flow não serve, porque muda quando a sessão se registra
de novo.

No `Stop` de uma sessão de uma `mesa_acao` com `chave`, e a cada 5 min para as que estão rodando:
1. Lê o registro local da máquina da ação.
   - Se a leitura falha (ssh fora), não decide nada: tenta de novo na próxima.
2. **A chave não está lá:** o passo acabou. Isso vale também para a Train `--only` que registra e fecha dentro do
   mesmo turno.
   - A Demanda é concluída com `motor.concluir`, que encerra as sessões.
   - A última resposta vai para `mesa_acao.resumo`.
   - A Fila daquele repositório é medida.
   - Sai o Aviso de terminou.
   - Se o turno acabou em erro, a Demanda fica aberta, e o Aviso é o de erro.
3. **A chave está lá:** a Demanda continua aberta, e sai o Aviso de "espera você".
4. **Ações sem chave** (`publicar_review`, `pipeline`, `conferir`): não se concluem sozinhas, porque não há registro
   que diga o fim. A cada `Stop`, a Mesa mede a Fila do repositório. A Demanda fica aberta até você concluí-la, como
   qualquer outra.

**Avisos das sessões da Mesa:**
- A vigia segue cuidando do cartão (esperando você) e do erro.
- Nas sessões da Mesa ela não avisa o "terminou" nem se desliga no `done`. Para isso, `vigia.watch(id, { fimPelaMesa: true })`.
- O Aviso do fim de turno sai da Mesa, depois da leitura do registro: "terminou" se a chave sumiu, "espera você" se
  ficou. É o formato de sessão que já existe, com o `sessionId`.

**Convivência:**
- Uma Sessão de passo viva no Dev-flow que não é de nenhuma `mesa_acao` aparece na caixa como "rodando fora da
  Mesa", com quem e a máquina.
- "Ligar a uma Demanda" usa a ligação de sessão que já existe (`ligacao`) quando a sessão é do app no Mac.
- O plugin não muda.

### 3.11 Avisos do Repositório vigiado — PR 8

- A cada Fila medida de um repositório vigiado, a Mesa compara com a leitura anterior.
- As Changes que **entraram** em Revisar, Staging ou Production geram um Aviso por medição.
- **Payload:** `{ status: 'mesa', name: 'Mesa · BETA', project, raia, caixa, contagens }`, com o nome da raia na
  tela (3.1) no `name` e o id dela em `raia`.
  - `src/push.js` (`pushAviso`) passa a copiar `raia`, `caixa` e `contagens` quando o `status` é `mesa`.
  - As contagens são números por caixa, sem título nem número de PR (ADR 0001).
- **Na tela:** `public/aviso.js` ganha o `status` `mesa`.
  - O título é o `name`, e o corpo, as contagens ("2 em Revisar, 1 em Staging").
  - O ícone é o Clawd de "esperando você", e a etiqueta é `mesa-<id da raia>`.
  - O link é `/#/mesa/<id da raia, encodeURIComponent>/<caixa>`. A caixa é uma de `revisar`, `staging`,
    `validacao` e `production`; o resto vira só `#/mesa`.
- `public/app.js` segue o padrão do `#/projeto/<nome>` do PR 6: uma função `mesaDoEndereco(hash)`, a visão Mesa
  abre a raia e a caixa que o endereço diz, e sair da visão tira o endereço. O `open-hash` passa a aceitar
  `#/mesa/…`, além de `#sessao=`. Assim o toque abre a caixa com o app já aberto.
- A primeira leitura de um repositório não avisa.

### 3.12 Busca e ficha — PR 8

- **Busca:**
  - O campo fica no cabeçalho, e `/` foca nele.
  - Procura na última leitura de todas as raias, pelo número (os dois do Par), pelo título e pelo autor. A
    busca roda na página e é pura.
  - Cada resultado ocupa uma linha, com raia, caixa e situação. As caixas dos achados acendem.
  - Um número que não está em nenhuma raia mostra "procurar no Dev-flow", que chama `GET /api/mesa/pr/:pr`.
- **Ficha** (o quadro `Web-Mesa-Ficha`): sai de `flow.sh --json --pr N`. O mapeamento é este:

  | Parte da ficha | Campo |
  |---|---|
  | frase da situação, estado e Vez | `state.label`, `state.next_actor`, `state.desde` |
  | selos | `estacionada`, `dormente`, `prazo`, `criticidade`, rodadas, `warnings` |
  | Track (8 passos, Antes, Agora, Destrava, Depois) | `state.trilha` |
  | tempo no passo contra o prazo | `state.desde` e `state.prazo`, listrado quando há `dependencias` em Espera |
  | linha do tempo (raias Autor, Maintainer e GitHub) e lista | `obs.events[]` e `obs.prs[]` |
  | Espera como corrente (esta → quem segura, com a situação de quem segura) | `espera` da linha na última leitura; fora da Mesa, `state.dependencias` |
  | Bundle | `obs.bundle` |
  | avisos | `state.warnings` e `state.blockers` |
  | Demandas da Mesa (PR 9) | `mesa_acao` com o PR em `pr` |

- **Ações da ficha:** são as da caixa onde a Change está (PR 9).
- **Links:** o PR no GitHub (`urls`) e a página da Change no Dev-flow (`<DEVFLOW_URL>/demandas/<dono>/<nome>/<pr>`).
- **Fatias de tempo do Track:** saem dos instantes dos eventos, pela tabela de "que evento abre cada passo" de
  `public/mesa-ficha.js`. Ela fica pura e testada (estudo, Em aberto).

### 3.13 Página do Projeto e celular

- **Bloco Dev-flow:**
  - Na página do Projeto, aparece uma linha por raia candidata do projeto (3.1) que tem `.claude/flow/topology.json`
    no clone do Mac (`GET /api/mesa/repositorios`). Sem nenhuma, o bloco não aparece.
  - Cada linha tem as chaves Na Mesa, Repositório vigiado e Medição automática (`POST /api/mesa/chaves`).
  - O bloco é uma peça nova da página do PR 6 (`public/projetos-view.js`), com o fetch próprio. A página não muda o
    `GET /api/projetos/<nome>`.
  - "+ repositório" na Mesa lista as raias candidatas com topologia que estão fora da Mesa, e cada uma leva ao
    `#/projeto/<nome>` do projeto dela.
- **Ordem das raias:** a de `mesa_repo.ordem`, arrastando no cabeçalho da raia.
- **Celular** (os quadros `Cel-Mesa*`):
  - As raias ficam empilhadas, e a caixa abre em tela cheia.
  - O ▶ aparece com o Ajuste Abrir sessões (PR 9).
  - O Aviso abre a Mesa na caixa certa.
  - **Entrada:** até 720 px o menu de vidro some e fica só a barra de baixo, que já tem 6 itens em 375 px. Os
    quadros `Cel-Mesa*` não desenham a barra. Proposta: no celular a Mesa abre pelo Aviso e pelo endereço
    `#/mesa`, sem um sétimo item na barra. Decidido em 10/12.

### 3.14 Documentação

- `GLOSSARY.md`: Raia e Caixa.
- `docs/tecnico.md`: as tabelas, as rotas, `PAINEL_JP_DIR` e as chamadas ao plugin.
- `README`: a Mesa em uma linha, com uma captura.

## 4. Critérios de aceite

### 4.1 Layout (os dois PRs)

1. **Lado a lado:** com o plugin falso (3.2), cada parte da página é capturada no Chrome a 1440 px e posta ao lado do
   quadro do canvas, no PR, para cada quadro de `docs/redesign/mesa/`.
   - Não pode haver diferença de posição, cor, fonte ou texto que você aponte.
   - Diferença que sobrar volta para o canvas, ou para o código, antes do merge.
2. **Larguras:** a Mesa, as gavetas, a busca e a ficha a 1440, 1280 e 1024 px, e o celular a 375 px.
3. **Transbordo:** um script no navegador (`scripts/mesa-transbordo.mjs`, playwright-core como o `capturas.mjs`)
   percorre os botões, as pílulas e os textos de uma linha.
   - Ele acusa qualquer elemento cujo retângulo sai do da caixa, da linha ou da gaveta que o contém, e qualquer
     texto cortado sem reticências.
   - Roda nas quatro larguras e sai com zero.
4. **Alinhamento:**
   - Numa raia, os Clawds e os ▶ das caixas ficam na mesma altura, com ou sem ▶.
   - No Track, nenhuma linha passa por dentro de um círculo.
5. **Movimento reduzido:** com `prefers-reduced-motion`, nada se mexe.

### 4.2 PR 8

6. **Medição:**
   - Com o plugin falso, as quatro raias aparecem com as contagens do canvas.
   - Com o plugin real no Mac, o BETA mede em menos de 2 min.
   - Uma segunda medição do mesmo repositório pedida durante a primeira não roda em paralelo.
7. **Dev-flow fora:** com o cliente saindo com código 3, fica a última leitura com a idade, e o estado é o do quadro
   Estados.
8. **Formato novo:** uma saída sem `mesa` dá o estado "formato novo do plugin" e mantém a leitura anterior. Isso fica
   num teste.
9. **Busca:**
   - "117" acha 1175, 1172, 1170 e 117, nas caixas do canvas, e acende três caixas.
   - "1102" mostra "procurar no Dev-flow". Cada repositório que responde vira uma linha com a raia, e abrir a linha abre a ficha.
10. **Ficha:** com a saída real de `flow.sh --json --pr 1170`, gravada como fixture, a ficha monta os 8 passos, a Espera
    e a linha do tempo sem erro no console.
11. **Repositório vigiado:**
    - Uma medição com 2 Changes novas em Revisar manda um Aviso com "2 em Revisar".
    - O clique no Aviso abre `#/mesa/<repo>/revisar`.
    - A primeira leitura não avisa.
12. **Rotas:**
    - `:raia` que não é id de raia do cadastro (com `..`, `;` ou `%2F`) e `:pr` com letras dão 400 e não chegam ao runner. Isso fica num teste com o
      runner falso.
    - As rotas que rodam script ou mudam algo respeitam o Ajuste `launch`, e o `GET /api/mesa` não devolve caminho.
13. **Raias e cadastro:**
    - Um projeto sem repositórios vira uma raia com o id do projeto; um com repositórios, uma raia por repositório
      ligado, com o clone `<pasta>/<repositorio>`.
    - Renomear o projeto (até só a grafia) mantém as chaves de `mesa_repo`; apagá-lo tira as linhas.
    - Um repositório tirado do projeto some da Mesa sem erro.

### 4.3 PR 9

14. **Review:**
    - ▶ review num PR do BETA abre uma Demanda "Review #N · BETA" no modo Revisão (Opus), na pasta do clone e na
      máquina da Escolha.
    - A sessão registra o passo, e a caixa mostra o Clawd.
15. **Fim do passo:**
    - Quando a sessão fecha o registro local (`session.sh close`), a Demanda é concluída, a Fila é medida e sai o
      Aviso de terminou.
    - Com o registro vivo, a Demanda continua aberta e sai "espera você".
    - Com o Dev-flow fora, o fim é achado do mesmo jeito.
    - Um registro feito de novo com outro id no Dev-flow não conclui nada. Isso fica num teste com o runner falso.
16. **Revisar todas:** "▶ revisar 13", com o limite de 4 por máquina e 2 máquinas, abre 8 e deixa 5 esperando vaga.
    Cada sessão que termina puxa a próxima.
17. **Bloqueio:** com uma Train de Staging viva na vps-dev, os ▶ de release e de Train de Staging **e** de Production
    somem, e a ação pedida pela rota é recusada com a máquina.
18. **Login vencido:** com o `whoami` da vps-dev recusado, a Escolha não manda ação para ela, e a raia mostra o aviso
    com "Entrar na VPS" (uma sessão Livre de `/jp:devflow login` na vps-dev).
19. **Scripts:**
    - Descartar o rascunho e descartar o registro sem sinal pedem confirmação e rodam sem sessão, na máquina do
      rascunho ou do registro.
    - Depois de descartar o registro local de uma Train, uma Train nova abre.
    - Um rascunho salvo na vps-dev aparece na caixa, e "Publicar review" abre a sessão na vps-dev.
20. **Modos:** Revisão e Publicação não aparecem na Nova demanda nem na troca de modo, e o `POST /api/demandas` os
    recusa. No detalhe e no cartão, eles aparecem com o nome e a cor.

**Prova com sessões reais (PR 9):**
- Haiku no lugar de Opus e Sonnet (`PAINEL_MESA_MODELO=haiku`), num painel de teste na porta 7790 com dados temporários e o `jp` real.
- Só `review` de um PR seu em rascunho, sem publicar.
- O painel instalado (7777) não é tocado.

## 5. Riscos

- **Cota:** "▶ revisar 13" abre até 8 sessões de Opus de uma vez (decisão 10). A Carga segura a máquina, não a
  cota. O limite próprio fica para depois de usar.
- **Plugin que muda:** a Mesa lê o JSON do `--summary` e os comandos `/jp:*`. Uma versão nova pode mudar um campo.
  O estado "formato novo" e o teste com a saída gravada avisam. Não quebra calado.
- **Fila longa:** 4 repositórios a cerca de 40 s cada dão 2 a 3 min para medir tudo. Ao abrir, mede só quem tem
  mais de 2 min.
- **Pasta da VPS:** na vps-dev os clones ficam todos em `~/projects`, e o PR 6 não deixa dois projetos cadastrarem a
  mesma pasta na mesma máquina (`projeto_pasta_unica`). Por isso, o cadastro esperado (3.5) tem um projeto por repositório. Juntar os da
  Hering num projeto só deixaria a vps-dev de fora deles.

## Não verificado

- Se o `/jp:pr-review N --session` roda inteiro numa Sessão do motor, que não tem a ferramenta do app para se
  arquivar. O plugin diz que, sem ela, a sessão avisa que pode ser fechada. A Mesa conclui pelo registro, não por
  isso. Isso fica para a prova com sessões reais (4.3).
- O hostname da vps-dev, que o Dev-flow mostra em `machine` (a Train viva de hoje veio como `vps-dev`).
- Se a skill pergunta alguma coisa antes de registrar o passo. Se perguntar, o primeiro `Stop` acha a chave ausente e
  conclui a Demanda cedo demais. A prova com sessões reais confere isso; se acontecer, a regra passa a ser "a chave
  apareceu e sumiu" para o review.
- O tempo da Fila nos repositórios da Hering, porque só o BETA foi medido.
- Se o `. ~/.nvm/nvm.sh` na vps-dev põe no PATH o mesmo `node` que o `devflow.sh` usa quando roda dentro de uma
  sessão (3.3).
- O tamanho da saída do `--summary` com 67 linhas e do `flow.sh --json` com a linha do tempo inteira, contra o
  `maxBuffer` de 4 MiB do runner.
- Se o `claude` da Sessão do motor na vps-dev acha o `node` do nvm quando a skill chama o `devflow.sh` (PR 9). O motor
  sobe o `claude` com o PATH do ssh sem login.

## Revisão

**Rodada 1 (10/12),** sem o histórico da conversa, contra o código do painel e o plugin 0.49.2. Corrigido:
- O fim do passo sai do registro local, e não do id do Dev-flow, que muda quando a sessão se registra de novo e não
  existe com o Dev-flow fora.
- A Mesa não reaproveita a validação da Nova demanda: a função comum recebe a pasta, o projeto e a máquina já
  resolvidos, e a Escolha é chamada pela Mesa.
- O repositório da raia quando a pasta já é o repositório, e o cadastro esperado dos 4.
- O runner passa a devolver o código de saída.
- Na VPS: o plugin, o `node` e o hostname.
- O Aviso da Mesa ganhou um payload próprio, liberado no `push.js`, e o `app.js` abre a rota da Mesa.
- A vigia não avisa o "terminou" das sessões da Mesa: quem avisa é a Mesa, depois de ler o registro.
- O rascunho é lido em cada máquina e publicado ou descartado na dele.
- O registro local é descartado pelo `session.sh`, e a Train trava o repositório inteiro.
- Só `mesa` é obrigatório no `--summary`. O nome no GitHub sai de `urlRepo`.
- A Validação é só o 6, e as linhas de alerta ficam no mapa.
- A Espera da ficha sai da última leitura.
- A busca fora da Mesa pergunta a todos os repositórios, sem fetch.
- Os estados e o Aviso que faltavam foram desenhados no canvas (`Web-Mesa-Estados-2` e `Cel-Mesa`).
- Os modos novos são recusados na Nova demanda.
- `mesa_acao` ganhou `estado`, `resumo`, `pr` e `chave`.

**Rodada 2 (10/12),** contra o código do PR 6 na `main` (7ce91c6). Corrigido:
- As referências por linha viraram referências por nome: o PR 6 mudou `src/actions.js`, `src/server.js` e
  `public/app.js`.
- A Nova demanda de hoje confere a pasta (`pastaExiste`) e o motor (`motor.disponivel`). A função comum do PR 9 leva
  os dois.
- O `src/remoto.js` não procura o `node` nem o `claude` no nvm. A Mesa traz o seu jeito (3.3).
- `mesa_repo` e `mesa_acao` com `COLLATE NOCASE` na chave do projeto, como as filhas do PR 6.
- O repositório da raia não é mais o `basename` da pasta do Mac, que se repete entre projetos e muda com a pasta. A
  raia é (projeto, repositório), com `''` para "a própria pasta" e um id único pelo espaço de nomes do PR 6 (3.1).
- O clone sai do cadastro (projeto com ou sem repositórios), e "sem o clone" usa o `pastaExiste` do PR 6.
- `mesa_acao` vai para a migração 7, no PR 9.
- As rotas que rodam script pedem `launch`, como as do cadastro. O `GET /api/mesa` não devolve caminho.
- As chaves saíram de `/api/projetos/<nome>/mesa` para `/api/mesa/chaves`, e o bloco Dev-flow tem o fetch dele.
- O endereço `#/mesa/<raia>/<caixa>` segue o `#/projeto/<nome>`.
- O nome e a cor da raia vêm do projeto, e o cadastro esperado dá os rótulos do canvas.
- A entrada da Mesa no celular, onde só a barra de 6 itens existe.

**Decisões da rodada 2, tomadas por você em 10/12:** ficou a primeira saída das quatro primeiras. A 5 fica como está
escrita.
1. **Nome da raia:** o nome do projeto (e `<projeto> · <repositorio>` na pasta-mãe), com os quatro projetos
   cadastrados como `BETA`, `FRONTEND`, `HER · BETA` e `HER · FRONTEND`. A outra saída é um campo de rótulo em
   `mesa_repo`.
2. **`node` na VPS:** `. ~/.nvm/nvm.sh` antes do `devflow.sh whoami`. A outra saída é um caminho do `node` por máquina
   nos Ajustes.
3. **Ajuste das rotas:** `launch` em tudo que roda script na máquina, até a ficha e a busca. A outra saída é deixar
   ficha e busca só com o token, como o `GET /api/mesa`.
4. **Celular:** a Mesa sem item na barra, aberta pelo Aviso e pelo endereço. As outras saídas são um sétimo item, ou
   trocar um dos seis.
5. **`escondido`:** o projeto escondido continua na Mesa se a chave Na Mesa estiver ligada.
