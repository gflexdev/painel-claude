# Spec — PR 2 da primeira entrega: sessões na VPS e escolha da máquina

Status: **revisada, para a sua aprovação** (06/12/2026). Decisões de origem: `arquitetura-ferramenta-central.md` (seções 4.7 e 4.9), `teste-caminho-b.md` (seção "Na VPS, pelo ssh") e a conversa de 06/12. Depende do PR 1 (#84, já na main). O layout das partes novas (pílula Máquina com a sugestão e o bloco "Escolha da máquina" nos Ajustes) precisa da sua validação no Claude Design antes de implementar.

## 1. O que o PR entrega

1. **Abrir e conduzir uma sessão numa VPS**, igual ao Mac: conversa ao vivo, aprovações, perguntas, interromper, encerrar, retomar (inclusive depois de o painel reiniciar ou de o ssh cair), medição por turno.
2. **A escolha da máquina por regras**, sem token: a Nova demanda já vem com a máquina sugerida e o porquê, e você pode trocar antes de abrir.
3. **Teste de rede de verdade** em cada máquina, no ciclo da Carga.
4. **Três ajustes novos**, editáveis nos Ajustes: padrão → rede, rede → host de teste, limite de sessões por máquina.

Fora deste PR: criar worktree na VPS, a regra de dependência entre etapas (esteira), a config por projeto com `repositorios[].caminhos` (seção 4.7), ControlMaster na conversa, modos (PR 3), página de projetos (PR 4).

## 2. Fatos conferidos antes da spec

- **O caminho pelo ssh funciona** (testado em 06/12, `teste-caminho-b.md`): `pathToClaudeCodeExecutable` aponta para um script que roda `ssh vps-dev 'cd <pasta> && exec claude …'`; o stream-json passa pelo stdin/stdout do ssh. Conferidos: login do plano (`accountInfo`), pergunta (AskUserQuestion), negar ferramenta, interromper sem sobrar processo e retomar. O ssh soma ~1,5 s ao abrir. Um `~` entre aspas não expande; caminho absoluto funciona.
- **Na vps-dev as pastas são planas**: `/home/dev/projects/<nome>` (ex.: `oabrj-arearestrita-backend`, `hering-jaguar-plus`), sem a pasta do cliente que o Mac tem (`gflex/oabrj/…`).
- O `config.json` tem três máquinas (`vps-dev`, `vps-qa-auto-system`, `vps-openclaw`); só a `vps-dev` tem os hooks remotos (`remotes`). O nome da máquina na Carga e o `machine` das sessões remotas são o mesmo (`vps-dev`).
- **Os hooks remotos não conhecem o motor**: `hooks/remoto/evento.sh`, `permissao.sh` e `transcript.sh` não olham `PAINEL_MOTOR`, e a rota `/remote/hook` não ignora os ids do motor (a rota local `/hook` ignora, `server.js:294`). Sem mudança, uma sessão do motor na VPS apareceria duas vezes e pediria aprovação duas vezes.
- `knownProjects` (`src/actions.js:33`) só olha sessões sem `machine` (o Mac). O `abrir` do motor grava `maquina: 'mac'` fixo (`src/motor.js:285`).
- `getSessionMessages` lê só transcripts locais; o histórico da VPS precisa ser lido pelo ssh.
- A Carga já mede processador, memória e disco de cada máquina e dá o nível `normal`, `alta`, `critica` ou `sem-leitura` (`src/carga-nivel.js`). O runner da Carga (`src/carga-rotas.js`, `createRunner`) roda scripts fixos no Mac por `/bin/sh` e nas VPSs por ssh com ControlMaster.

## 3. Desenho

### 3.1 O `claude` pelo ssh (`src/remoto.js`)

- Nas VPSs o motor passa ao `query` a opção **`spawnClaudeCodeProcess`** do SDK (documentada em `sdk.d.ts` para rodar o Claude Code em outra máquina), sem script intermediário. O SDK chama a função com `{ command, args, cwd, env, signal }` já finais (inclusive `CLAUDE_CODE_ENTRYPOINT` e `CLAUDE_AGENT_SDK_VERSION`, que ele acrescenta na hora), e ela devolve o `ChildProcess` de um `spawn('ssh', …)` local.
- O `pathToClaudeCodeExecutable` continua o `claude` nativo do Mac também nas VPSs (com um `.js` o SDK põe o caminho nos args); `comandoRemoto` ignora o `command` e usa só os `args`.
- O `cwd` do `query` é uma pasta **do Mac** (a pasta de dados do painel): o SDK não o usa para nada além do spawn, e uma pasta da VPS daria ENOENT no Mac. A pasta da VPS vai só no comando remoto.
- `comandoRemoto({ pasta, args, env })` (puro) monta: `cd '<pasta>' && exec env -u <cada VARIAVEIS_PROIBIDAS> <repassadas> claude <args>`. Repassa do `env` final só `PAINEL_MOTOR`, `CLAUDE_CODE_*` e `CLAUDE_AGENT_SDK_*` (nunca PATH, HOME ou as proibidas). Tudo entre aspas simples com o escape `'\''`; a pasta é a absoluta vista na máquina.
- `ssh -o BatchMode=yes -o ConnectTimeout=8 -o ServerAliveInterval=15 -o ServerAliveCountMax=2 -o ClearAllForwardings=yes -- <alias> <comando>`: conexão própria por sessão, **sem** ControlMaster (se o mestre da Carga cair, as conversas não caem junto). O `signal` do SDK vai para o `spawn`.
- O alias vem do `config.json` (`maquinas[].ssh`, já validado por `SSH_ALIAS`); a pasta precisa estar entre as pastas conhecidas daquela máquina (a rota confere, como no Mac). Saída 127 do ssh vira "o `claude` não foi encontrado na vps-dev (PATH do ssh sem login)".

### 3.2 Motor (`src/motor.js`)

- `abrir` recebe `maquina` (`'mac'` ou o nome de uma máquina do `config.json`) e grava esse valor na coluna `maquina`. `iniciar(id, { cwd, modelo, retomar, maquina })`: no Mac, como hoje; nas VPSs, com `spawnClaudeCodeProcess` (3.1).
- Retomar usa a máquina gravada no banco; máquina que saiu do `config.json` dá "a máquina vps-dev não está mais nos Ajustes". A garantia do plano (`accountInfo` e `apiKeySource`) é a mesma.
- **A máquina vai em todo evento que o motor leva ao store**: o `emitir`, o `aoPedir` do `canUseTool` e o `SessionStart` do `semear()`. Sem isso, `store.ingest` devolve `{ conflict: true }` e o evento some calado. A sessão entra no store com `machine` da VPS e com a marca `motor`.
- **Título, modelo, contexto e turnos**: no Mac vêm do transcript local (`refreshMeta`); na VPS, a cada `Stop` e ao retomar, o motor lê o fim do transcript pelo runner da Carga e chama `store.applyTranscript(id, maquina, summarizeTranscript(texto, turnos))`, com os turnos contados no banco (tabela `turno`) (já existem, `remote.js` e `store.js`).
- **Histórico**: para sessão de VPS, `carregarHistorico` usa a mesma leitura: `tail -c 3000000` de `~/.claude/projects/<pasta convertida>/<id>.jsonl` (a conversão do `transcriptOf`; 3 MB fica abaixo do `maxBuffer` de 4 MiB do runner). O conversor descarta a primeira linha (cortada), as linhas `isSidechain` e o que vem antes do último resumo da compactação, e entrega o formato que `itensDoHistorico` já usa. Se falhar, a conversa fica vazia com o aviso "histórico indisponível" e a sessão segue.
- **ssh caiu no meio**: o `query` termina com erro; a sessão fica **Desligada** (o mesmo caminho do painel reiniciado) e a próxima mensagem retoma com `resume` na mesma máquina. O turno que rodava não volta. Sem tty, o `claude` remoto pode seguir vivo no meio de uma ferramenta; por isso, **antes de retomar na VPS**, o motor encerra pelo runner qualquer `claude` daquela sessão (`pkill -f '[c]laude.*<id>'`, com o id já validado por `SESSION_ID`; o colchete evita que o próprio shell do `pkill` case), para não haver dois processos no mesmo transcript.

### 3.2a Sessão do motor com `machine`: o que muda no resto do painel

Hoje `machine` quer dizer "sessão de outra máquina, o painel só olha". Para sessão do motor na VPS, esses pontos passam a olhar `machine && !motor`:

- `public/detail-chat.js:93` (a caixa de mensagem: a do motor funciona em qualquer máquina);
- `public/session-actions.js:197`, `public/comando.js:94` e `src/actions.js:159` (+ Demanda filha: vale para sessão do motor na VPS; a filha abre **na máquina e na pasta da mãe**, sem os cartões de máquina — decidido em 07/12);
- `src/server.js:73,86` (conferir no plano cada uso e aplicar a mesma regra).

Ficam como estão: `public/tiles.js:93` (`data-remote` só marca a máquina no cartão) e tudo que trata sessão remota vinda pelos hooks.

### 3.3 Não contar duas vezes na VPS

- `hooks/remoto/evento.sh`, `permissao.sh` e `transcript.sh` saem na hora com `PAINEL_MOTOR` (`permissao.sh` sem decidir nada: o Claude segue para o `canUseTool` do motor). O `scripts/vps.js` reinstala os hooks na vps-dev.
- `/remote/hook`, `/remote/transcript` e `/remote/permission/start` ignoram ids do motor, como as rotas locais (funciona mesmo com hooks antigos na VPS). `createRemoteRoutes` passa a receber o `motor`.
- A descoberta não muda: ela só vê o Mac.

### 3.4 Projetos por máquina (`src/actions.js`)

- **As pastas vistas ficam guardadas**: o store apaga sessões encerradas depois de 10 min, então a lista não pode vir só dele. Tabela nova no `painel.db`, `pasta_vista (maquina, caminho, nome, vista_em)`, alimentada a cada sessão nova que o painel vê (motor, hooks locais, hooks remotos, descoberta), com a raiz do projeto (`projectRoot`).
- `knownProjects` passa a ler dessa tabela e devolver `[{ nome, pastas: { mac?: '<caminho>', 'vps-dev'?: '<caminho>' } }]`, casando as máquinas pelo **nome da pasta** (o último trecho da raiz). Nomes diferentes são projetos diferentes.
- A rota continua `GET /api/projects`, no formato novo; mudam junto os que a usam: `public/nova-demanda.js:34`, `public/session-actions.js:67` e `src/actions.js:163` (que hoje faz `.map((p) => p.path)` para o `pedidoDeDemanda`).

### 3.5 Rede (`src/redes.js`)

- `redeDoProjeto(caminhos, padroes)`: o primeiro padrão que casa com **qualquer um dos caminhos do projeto** (todas as máquinas) dá a rede, e ela vale igual para todas as máquinas; sem padrão, `internet`. Assim `system-view-api`, plano na VPS, herda a `onebeat-vpn` do `gflex/onebeat/system-view-api` do Mac.
- Padrão é uma lista de palavras separadas por `|`. Cada palavra casa com um **trecho inteiro** do caminho, cortado em `/`, `-`, `_` e `.`, sem diferença de maiúscula: `oabrj` casa com `oabrj-arearestrita-backend`; `hering` não casa com `smithering`. Sem regex livre.
- **Teste**: no ciclo da Carga, um script fixo por máquina tenta uma conexão TCP de 2 s com o `host:porta` de cada rede (`nc -z -G 2` no Mac; `timeout 2 bash -c '</dev/tcp/host/porta'` no Linux). Resultado por máquina e rede: `alcanca`, `nao-alcanca` ou `nao-testada` (ainda sem ciclo, ou o runner falhou). `internet` não é testada e conta como alcançável.

### 3.6 Escolha da máquina (`src/escolha-maquina.js`, puro)

`escolherMaquina({ projeto, maquinas })`, onde cada máquina traz `{ id, pasta, rede: estado do teste da rede do projeto, sessoes, limite, nivel }`, devolve `{ sugerida: id | null, motivos: { [id]: { elegivel, texto } } }`:

1. **Filtros** (cada um tira a máquina e diz o motivo): sem a pasta do projeto ("a pasta não existe aqui"); rede `nao-alcanca` ("sem oab-vpn agora"); `sessoes >= limite` ("4 de 4 sessões"); Carga `critica` ("memória crítica").
2. **Ocupação** das que sobram: o maior entre `sessoes / limite` e o peso da Carga (`normal` 0, `alta` 0,5, `sem-leitura` 0,5). Sugere a menor; no empate, o Mac.
3. **Nenhuma passa**: `sugerida: null` e os motivos de todas. Você pode forçar uma onde a pasta existe; o painel avisa por quê não sugeriu.

`sessoes` conta as sessões vivas que o painel vê naquela máquina, do motor e de fora (as encerradas e as Desligadas não contam). Rede `nao-testada` não tira a máquina; o texto diz "rede não testada".

### 3.7 Ajustes (`src/config.js`)

Três chaves novas no `config.json`, validadas na leitura (entrada inválida é descartada, como `maquinas`):

- `padroesDeRede`: `[{ padrao: 'oabrj', rede: 'oab-vpn' }, { padrao: 'onebeat|jaguar|hering', rede: 'onebeat-vpn' }]` (esse é o padrão inicial).
- `testesDeRede`: `{ 'oab-vpn': 'host:porta', … }` (vazio de início; rede sem host fica `nao-testada`).
- `limiteDeSessoes`: `{ mac: 4, 'vps-dev': 6 }` (máquina sem valor: 4).

Nome de rede: `[\w-]{1,40}`; host: nome DNS ou IP; porta 1–65535. Só nomes e endereços, nunca senhas.

Uma máquina só entra na escolha se o nome passar em `MAQUINA_NOME` (Carga) **e** em `MACHINE_NAME` (sessões remotas, `[a-z0-9-]`): os dois só coincidem por convenção, e a escolha cruza os dois.

### 3.8 Rotas

- `GET /api/projects` no formato novo (3.4).
- `GET /api/escolha?projeto=<nome>` devolve a sugestão e os motivos (3.6), calculada na hora.
- `POST /api/demandas` recebe `maquina` e `pasta` (o caminho **naquela máquina**); valida que a máquina existe e que a pasta está entre as vistas dela; recusa máquina sem a pasta. Sem `maquina`, vale `mac` (compatível com o PR 1).
- `GET/PUT /api/ajustes/escolha` lê e grava as três chaves de 3.7. O PUT exige `isLoopback`, como `handleSettings` (o `host:porta` vira um teste TCP disparado das VPSs, e o túnel não pode mudá-lo), e atualiza a cópia do `config` em memória.

### 3.9 Telas (layout a validar no Claude Design)

- **Nova demanda**: a pílula VPS deixa de ser "VPS · PR 2". As pílulas são as máquinas que têm o projeto (Mac, vps-dev…), a sugerida já marcada, e embaixo uma linha com o porquê ("Sugerida: vps-dev. Mac com 3 de 4 sessões e memória alta"). Máquina sem a pasta não aparece; máquina filtrada aparece com o motivo e, se escolhida, com o aviso. O caminho mostrado embaixo do Projeto é o da máquina marcada.
- **Ajustes**: bloco "Escolha da máquina" com as três listas de 3.7 e, por máquina, o estado de cada rede no último teste.

### 3.10 Documentação

- `GLOSSARY.md`: Escolha da máquina, Ocupação, Teste de rede.
- `arquitetura-ferramenta-central.md` 4.9: a regra de rede pelo padrão do caminho e o teste TCP; a regra de dependência segue para a esteira.

## 4. Critérios de aceite (verificáveis)

1. Uma demanda aberta na vps-dev conversa, pede aprovação (aprovar e negar), faz pergunta, interrompe e encerra, sem sobrar `claude` na VPS (`ssh vps-dev pgrep -f claude` antes e depois).
2. A sessão do motor na VPS aparece **uma vez** no painel, e cada aprovação aparece **uma vez**.
3. Derrubar o ssh no meio (matar o processo `ssh` no Mac) deixa a sessão Desligada; a próxima mensagem retoma na vps-dev com a conversa anterior, e `ssh vps-dev pgrep -f '[c]laude.*<id>'` mostra um processo só.
4. Reiniciar o painel e abrir o detalhe de uma sessão da VPS mostra o histórico lido do transcript de lá; o cartão e o detalhe mostram título, modelo e contexto, e a caixa de mensagem funciona.
5. Com o Cisco desligado, um projeto `oabrj-*` não é sugerido no Mac, e o motivo diz "sem oab-vpn agora" (se o host de teste estiver configurado).
6. Com o Mac no limite de sessões, a sugestão vai para a vps-dev, e o motivo do Mac diz "4 de 4 sessões".
7. O ambiente remoto não tem nenhuma das `VARIAVEIS_PROIBIDAS` (conferido com um `env` pelo mesmo comando) e tem `PAINEL_MOTOR=1`.
8. `npm test` passa, com testes de: `escolherMaquina` (filtros, ocupação, empate, nenhuma, rede não testada), `redeDoProjeto`, validação dos três ajustes, `comandoRemoto` (escape de aspas na pasta, `env -u` com a lista toda, variáveis do painel), conversor do transcript JSONL, contagem de sessões por máquina, `iniciar` com máquina VPS (executável e `env` certos) e retomada pela máquina do banco.

## 5. Riscos

- **ssh cai e leva o turno**: aceito; a sessão volta com `resume`. O `ServerAliveInterval` percebe a queda em ~30 s.
- **Projetos com nomes diferentes nas duas máquinas** (`jaguar-plus` no Mac e `hering-jaguar-plus` na VPS) viram dois projetos, cada um numa máquina só. Resolve de vez com a config por projeto (4.7).
- **Pasta só aparece depois de uma sessão vista**: um projeto que nunca rodou na VPS não é oferecido lá até rodar uma vez por fora (decisão de 06/12). Uma pasta apagada da máquina continua na tabela até falhar ao abrir (erro do `cd`).
- **Teste de rede mente**: o host responde, mas o banco do projeto está em outra rede. O padrão e o host são seus; o motivo mostra a rede usada.
- **`claude` da VPS desatualizado** em relação ao SDK do Mac: o stream-json pode mudar entre versões. O `system/init` traz a versão; versão diferente da do Mac vira aviso no log.

## Não verificado

- `spawnClaudeCodeProcess` pelo ssh: documentado no SDK, mas o teste do caminho B usou um script como `pathToClaudeCodeExecutable`. É a primeira tarefa do plano; se não servir, volta o script, repassando as `CLAUDE_CODE_*` que recebe na hora (como o `claude-vps` do teste).

- O `tail -c 3000000` do transcript da VPS pelo ControlMaster da Carga em sessões muito longas (tempo de leitura).
- `nc -G` no macOS do Mac e `bash /dev/tcp` na vps-dev (a confirmar no plano, antes de escrever o script).
- **07/12/2026, conferido na Task 1 do plano: passou.** `spawnClaudeCodeProcess` pelo ssh na vps-dev (`claude` 2.1.326, pasta `/home/dev/projects/bancada`, Haiku): conta `firstParty`, `init` com `apiKeySource=none` e o `cwd` da VPS, duas aprovações pelo `canUseTool`, o segundo turno interrompido (`error_during_execution`) sem travar, `command` = o `claude` do Mac e `args` sem o caminho, `PAINEL_MOTOR` no remoto, nenhuma das `VARIAVEIS_PROIBIDAS`, nenhum `claude` sobrando. Três achados: (1) com o `defaultMode: auto` do settings da vps-dev, `pwd` e `sleep` passam sem chegar ao `canUseTool`; a prova usou `permissionMode: 'default'` e um `touch` em `/tmp`; (2) depois do `close()` o ssh sai com **255** (o `claude` remoto morre por sinal), não 0; (3) repassar todo `CLAUDE_CODE_*` leva as variáveis que o processo do painel herdou (rodando dentro de uma sessão do Claude Code, até um token de mensagens), em texto na linha de comando do ssh: o `comandoRemoto` repassa só `PAINEL_MOTOR` e as `CLAUDE_CODE_*`/`CLAUDE_AGENT_SDK_*` que o SDK pôs ou trocou na hora do spawn (desvio do plano, Task 2). Os hooks remotos ainda sem a Task 5 mandariam o pedido ao painel instalado; a prova os desligou com `PAINEL_REMOTO_DIR`. Teste TCP: `nc -z -G 2` no Mac (0 rápido; 1 em 2,0 s) e `timeout 2 bash -c '</dev/tcp/…'` na vps-dev (0; 124 em 2,0 s); o `/bin/sh` da vps-dev é `dash` e o shell de login é `zsh`, então o script chama `bash` explicitamente.

## Revisão

Revisada em 06/12 contra a main (ecd8c79) e o SDK 0.3.337. Corrigido: o `cwd` da VPS ia para o spawn local (ENOENT); o comando montado antes perdia variáveis que o SDK põe na hora (trocado por `spawnClaudeCodeProcess`); a caixa de mensagem e a demanda filha travavam por `machine` (3.2a); título, modelo e contexto da VPS ficavam sem fonte; `claude` órfão depois da queda do ssh; rota e formato dos projetos; pastas vistas sumiam com o store; a rede de projeto com pasta plana na VPS; `PUT` dos ajustes pelo túnel; nomes de máquina; leitura de 4 MB no limite do runner.
