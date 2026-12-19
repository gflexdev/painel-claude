# Painel Claude: como funciona por dentro

Este documento é para quem vai mexer no código ou integrar outra tela (ESP32, relógio). Para instalar e usar, veja
o [README](../README.md).

```
Sessões do Claude Code ──hooks──▶ servidor no Mac (127.0.0.1:7777) ──SSE/JSON──▶ navegador, celular, ESP32, relógio
        └── status line ──(uso do plano)──┘
```

## Peças

| Pasta | O que é |
|---|---|
| `src/` | Servidor Node com uma dependência (o Agent SDK, [ADR 0006](adr/0006-motor-de-sessoes-pelo-agent-sdk-e-dados-em-sqlite.md)): recebe os hooks, conduz as sessões do motor, guarda o estado e serve a API e o painel. |
| `src/state.js` | Reducer puro: evento do hook → estado da sessão (rodando, esperando, parada, erro). |
| `src/transcript.js` | Lê o transcript (`~/.claude/projects/*.jsonl`): título, modelo, contexto, último pedido e resposta. |
| `src/permissions.js`, `src/questions.js` | Fila de pedidos de permissão, pergunta e plano, e validação das respostas. |
| `src/usage.js` | Uso do plano (`rate_limits`) recebido pela status line. |
| `src/remote.js` | Entrada autenticada das outras máquinas (VPS). |
| `src/background.js` | Stop com trabalho em segundo plano: a sessão continua "rodando". |
| `src/discover.js` | Sessões já abertas, pelo `claude agents --json`. |
| `src/panel-data.js` | O que é só do painel: arquivadas e sessões abertas por ele (`painel.json`). |
| `src/vigia.js` | Sessões vigiadas (`vigia.json`), as regras que fazem nascer um Aviso e as rotas de vigiar. |
| `src/cores-projeto.js` | A cor de cada projeto (1 a 6), dada pelo servidor e guardada em `cores-dos-projetos.json`. |
| `src/actions.js` | Rotas de ação: arquivar, Ajustes, mensagem, Nova demanda, interromper, fechar e apagar. |
| `src/chat.js`, `src/control.js` | Fila das mensagens para as sessões de fora; `claude stop` e `rm`. |
| `src/motor.js`, `src/motor-eventos.js`, `src/permissao-motor.js`, `src/ambiente.js`, `src/ligar-motor.js` | O motor de sessões: abre e conduz pelo Agent SDK, traduz o stream em eventos e conversa, aprova pelo `canUseTool`, garante o plano e liga só o motor se o banco ou o SDK falharem. |
| `src/banco.js`, `src/medicao.js`, `src/demandas.js` | O banco (`painel.db`): demandas, sessões do motor e a medição de cada turno; a diferença do acumulado; a validação da Nova demanda. |
| `src/carga*.js` | Carga das Máquinas ([ADR 0003](adr/0003-carga-lida-pelo-mac-por-ssh.md)): scripts de leitura e seus leitores (`carga-ler`), níveis (`carga-nivel`), leitura periódica e histórico (`carga`), o que pesa e as ações fechadas (`carga-acoes`), rotas e o ssh (`carga-rotas`). |
| `src/webpush.js`, `src/push.js` | Avisos por Web Push: VAPID e criptografia do payload com `node:crypto`; inscrições dos aparelhos e envio. |
| `hooks/` | Scripts que o Claude Code chama: `enviar-evento.sh`, `permissao.sh`, `esperar-mensagem.sh`, `statusline.sh`, `enviar-uso.sh`. |
| `public/` | O painel web (PWA): quadros, grade, mapa, detalhe, Ajustes, barra de uso, estilos de personagem. |
| `scripts/` | Instalação no Mac e na VPS, ícones e empacotamento. |
| `firmware/` | Display ESP32 de bancada (LVGL). Veja o [README dele](../firmware/README.md). |
| `test/` | Testes (`npm test`, `node:test`). |

## Hooks

O instalador acrescenta em `~/.claude/settings.json`:

- `hooks/enviar-evento.sh` em SessionStart, UserPromptSubmit, PreToolUse, PostToolUse, Notification, Stop,
  StopFailure, PreCompact, SessionEnd, SubagentStart e SubagentStop. Faz um `curl` para `POST /hook` com timeout de 1 s e sai sempre com 0:
  com o servidor fora do ar, o Claude não percebe.
- `hooks/permissao.sh` em PermissionRequest (timeout de 600 s). Veja abaixo.
- `hooks/esperar-mensagem.sh` em SessionStart e Stop, com `asyncRewake: true` e timeout de 12 h. É a entrega das
  mensagens do painel (veja [Mensagens para a sessão](#mensagens-para-a-sessão)). Fica sempre instalado; com o
  ajuste desligado, o painel o dispensa na hora.
- `hooks/statusline.sh` como status line. Repassa o JSON a `hooks/enviar-uso.sh` (no máximo uma vez por minuto,
  em segundo plano) e chama a status line que a pessoa já tinha. O comando original fica em
  `~/.config/painel-claude/statusline-original.cmd`, e o `desinstalar.sh` devolve a configuração de antes.

`/hook`, `/permission`, `/usage` e `/chat/wait` só aceitam pedidos do próprio Mac (127.0.0.1, sem cabeçalhos de
proxy) e que não venham de um navegador (sem `Origin` nem `Sec-Fetch-Site`, que o curl dos hooks nunca manda): uma
página aberta no Mac também sai do 127.0.0.1 e não pode criar pedidos falsos nem ler as respostas. O que chega pelo
Túnel da Cloudflare é recusado, também na porta dele (`src/tunnel.js`).

## Aprovar permissão, pergunta e plano

Quando o Claude Code pede permissão, `hooks/permissao.sh` manda o pedido ao servidor e fica esperando. O diálogo
do Mac aparece **ao mesmo tempo**, e vale quem responder primeiro:

- Alguém tocou em **Permitir** ou **Negar** no painel: o servidor responde ao hook com a decisão
  (`hookSpecificOutput.decision`), e o diálogo do Mac fecha.
- Responderam no Mac: o Claude cancela o hook, e o pedido some da tela.
- Ninguém respondeu em 9,5 min: o servidor responde 204, o hook desiste, e fica só o diálogo do Mac.

O mesmo cartão serve para:

- **Pergunta** (AskUserQuestion): o painel devolve `updatedInput` com a pergunta original mais `answers`, que o
  Claude Code valida. Toda pergunta de escolha tem também "Ou escreva a sua resposta": o texto vai no lugar da opção
  (escolha única) ou junto com as marcadas, no mesmo array (várias escolhas; o Claude Code junta o array com ", ").
  O Claude Code aceita texto livre, como no "Other" do terminal.
- **Plano** (ExitPlanMode): aprovar é `allow`; recusar é `deny`.

## Subagentes

Quando a sessão usa a ferramenta Agent, chegam `SubagentStart` e `SubagentStop` com `agent_id` e `agent_type`, e
toda ferramenta usada dentro do subagente (PreToolUse, PostToolUse, PermissionRequest) vem com o mesmo
`agent_id`. `src/subagents.js` guarda os 8 mais recentes por sessão. A descrição vem do `tool_input.description`
da chamada à ferramenta Agent que precedeu o `SubagentStart` do mesmo tipo. A sessão mãe fica "delegando" e o
detalhe diz qual subagente está fazendo o quê. Um pedido de permissão de subagente leva `agentType`.

## Trabalho em segundo plano

O Stop traz `background_tasks` (documentado em code.claude.com/docs/en/hooks, "Stop input"): o que ainda está em
andamento e vai acordar a sessão. Com algo lá que não terminou, a sessão fica `working` com `detail` "em segundo
plano: …" (`src/background.js`) e não vira "terminou, ver". Sem o campo (versões antigas), valem duas reservas:
subagentes ainda ativos que deram sinal nos últimos 15 min e comandos Bash com `run_in_background` lançados no
turno. Com a lista presente e vazia, vale ela: terminou. Quem espera em segundo plano não fica `stale`. Quando só
comandos (nenhum subagente) a mantêm rodando, a lista das Telas e a do relógio ganham `segundoPlano: true`, que vira
o rótulo "em segundo plano" (web), "2º plano" (display) e "2º pl." (relógio).

## Vigia e Avisos

O dono vigia uma sessão pelo detalhe dela no painel web (`POST /api/sessions/:id/watch` e `/unwatch`). A vigia fica
em `~/.config/painel-claude/vigia.json` (modo 600, escrita atômica, até 500 ids, só ids `[\w-]{1,80}`) e volta
depois de reiniciar o painel. É uma só para todas as Telas: a lista das sessões ganha `watched: true`.
O relógio vigia pelas mesmas rotas, com o token dele (veja [Relógio Garmin](#relógio-garmin-forerunner-165)).

Também dá para vigiar no mesmo toque de mandar um pedido ou abrir uma sessão nova: as duas rotas aceitam
`vigiar: true` (a caixa "vigiar" dos dois formulários). No pedido, a vigia liga só se a mensagem foi aceita (entregue
ou na fila). Na sessão nova, o id ainda não existe quando a rota responde: a vigia liga quando o painel acha a sessão
no `claude agents` e liga o id dela ao id curto (até 12 tentativas, de 2,5 em 2,5 s). Se o id nunca aparece, nada fica
vigiado e o log diz "ficou sem vigia".

O store chama a Vigia num ponto só (`onSessionChange(antes, depois, evento)` em `src/store.js`) a cada mudança
aplicada: evento de hook local ou remoto, adoção pelo `claude agents`, encerramento pelo painel e sessão esquecida
(`depois` vazio, também as esquecidas enquanto o painel estava desligado). As regras (`src/vigia.js`, as do
`GLOSSARY.md`):

- Só **Sessão vigiada** gera Aviso.
- Nasce Aviso quando a Situação **muda** para terminou (`idle` não vista), esperando você ou erro. Pedidos novos
  com a sessão já em esperando você não repetem o Aviso.
- Nasce também quando o turno acaba (Stop) e a sessão fica rodando só por comandos em segundo plano: todas as
  tarefas abertas de `background_tasks` são `shell`, ou, sem a lista, valem os comandos com `run_in_background`
  do turno e nenhum subagente ativo. Subagente, workflow ou colega entre elas: sem Aviso.
- Terminou e erro encerram a vigia; esperando você e comando em segundo plano a mantêm.
- Sessão encerrada ou esquecida perde a vigia, sem Aviso.
- Sessões de outras máquinas seguem as mesmas regras.

O Aviso leva só `{ id, situation: 'done' | 'error' | 'waiting' | 'background', name, project, machine? }`. O nome
é o título do Claude ou o do `claude agents`, nunca o primeiro pedido (sem nenhum dos dois, vai "sessão" e o
começo do id). Nunca leva o detalhe do tile, o comando, o pedido nem trecho da resposta. Cada Aviso vai ao log do
painel (`Aviso: done · nome · projeto · máquina`) e, por Web Push, a todos os aparelhos inscritos (veja
[Avisos (Web Push)](#avisos-web-push)): o `send` da Vigia, ligado em `src/server.js`, passa o Aviso por
`pushAviso` (`src/push.js`) e chama `push.notify`, que não espera o envio. Falha no envio não atrasa nem derruba a
ingestão dos eventos.

## Sessões já abertas (`claude agents --json`)

A cada 60 s o servidor roda `claude agents --json` (documentado: "Print active sessions (interactive and
background) as a JSON array and exit"), por `execFile`, sem shell, com o stdin fechado e timeout de 20 s. De cada
item usa `sessionId`, `cwd`, `kind`, `name`, `status` (`idle` ou `busy`), `startedAt` e, nas de segundo plano, o
id curto (`id`) que `claude stop` e `claude rm` aceitam. Sessão desconhecida entra como `adopted`, com o nome e a
pasta (`busy` = rodando; senão parada) e o transcript, se existir em `~/.claude/projects`. Até chegar o primeiro
hook ela segue o status da lista; se sumir da lista, encerra. Sessão que já fala por hook não é tocada. A sonda do
`/usage` roda numa pasta só dela e fica de fora. O painel não lê `~/.claude/sessions`. O caminho do `claude` é o
mesmo da sonda (`claudeBin` no `config.json` ou os lugares de sempre). `PAINEL_DESCOBRIR=0` desliga.

## Arquivar no painel

`POST /api/sessions/:id/archive` e `/unarchive` guardam o id em `~/.config/painel-claude/painel.json` (modo 600,
escrita atômica, até 500 ids, só ids `[\w-]{1,80}`). O app do Claude não é tocado. A sessão continua em
`/api/sessions`, com `archived: true`; o painel web a esconde dos quadros, da grade e do mapa, menos quando ela
espera você. O mesmo arquivo guarda as sessões abertas pelo painel (id curto e sessão mãe).

## Sessões filhas (app do Claude)

O app do Claude no Mac guarda um arquivo por sessão em
`~/Library/Application Support/Claude/claude-code-sessions/<conta>/<org>/local_<id>.json`. `src/app-links.js` lê
dali só `cliSessionId` (o id dos hooks), `priorCliSessionIds`, `spawnedFrom.sessionId`, `startChain.depth` e
`scheduledTaskId` (sessão de tarefa agendada: vira `scheduled: true`), e só dos arquivos mexidos nos últimos 30
dias (mais o arquivo da mãe, se for mais antigo). Só leitura. Relê a cada 20 s, só o que
mudou. Não é formato documentado: se mudar, o painel só deixa de agrupar. A pasta pode ser trocada com
`PAINEL_CLAUDE_APP_DIR`.

O app também guarda amostras do uso do plano em `plan-usage-history.json` (`{ t, u: { sd, fh } }`, % da semana
e das 5 h). `src/app-usage.js` lê a mais nova; ela só vale se for mais nova que o último dado da status line. O
horário do reset vem do último conhecido pela status line, empurrado de 7 em 7 dias (`nextReset`). Sem nenhum,
o snapshot leva `resetsAt: null` e a tela mostra só o %. Arquivo: `PAINEL_CLAUDE_APP_USAGE`.

## API

Todas as rotas `/api/*` pedem `Authorization: Bearer <token>`, só no cabeçalho. O token na URL (`?t=`) não vale
na API: ele só serve no link que abre o app, que o guarda e o tira do endereço.

| Rota | O que devolve |
|---|---|
| `GET /api/stream` | SSE: evento `snapshot` a cada mudança e ping a cada 25 s |
| `GET /api/sessions` | `{ now, version, usage, sessions: [...] }` (o mesmo snapshot) |
| `GET /api/sessions/:id` | detalhe + `summary { lastPrompt, answer, recentTools }` + `permissions[]` com o comando inteiro. Sessão de fora: também `conversa`, `anteriores` e `cortada` (o começo do transcript ficou de fora), lidos do fim do transcript no formato da do motor (`src/conversa-de-fora.js`: no Mac, cada leitura lê só o que o arquivo ganhou; de outra máquina, do que chega por `/remote/transcript`); guarda os últimos 300 itens e marca `cortada` também depois de uma compactação; sem transcript legível, sem os três. Sessão do motor: também `conversa` (os últimos 150 itens; `?pular=N` pula os N mais novos) e `anteriores` (quantos há antes da página), com o resultado de cada Passo cortado e os segredos mascarados (`src/motor-eventos.js#resultadoDoPasso`, `src/mascara.js`), `demanda`, `motorInfo` (com o `modo`), `medicao`, `estado` (o da demanda), `entrega` (a mais nova), `entregas`, `sessoesDaDemanda`, `proposta` (`{ modo, motivo }` ou `null`) e `cartaoFilha` (o cartão de Máquina aberto pela principal, `{ id, titulo, pedido, repositorio, modo, porque, ticket, desde }`, ou `null`) |
| `POST /api/permissions/:id` | `{ "decision": "allow" \| "deny", "answers"?: { pergunta: opção ou texto \| [opções e texto] } }`. Token **só no cabeçalho**. Responde 410 se o pedido já foi respondido e 400 se faltar resposta |
| `POST /api/sessions/:id/seen` | tira o "terminou, ver" da sessão |
| `POST /api/sessions/:id/archive`, `/unarchive` | arquiva ou desarquiva só no painel. Token **só no cabeçalho** |
| `POST /api/sessions/:id/watch`, `/unwatch` | vigia ou para de vigiar. 200 `{ id, watched }`; 404 se a sessão não existe ou foi encerrada (só em `watch`). Token das Telas **ou** do relógio, **só no cabeçalho** |
| `GET /api/settings` | `{ features, canChange }`: `canChange` é `true` só no próprio Mac (loopback sem proxy) |
| `POST /api/settings` | `{ chat?, launch?, closeRemove?, machines? }` (booleanos). Token no cabeçalho **e** do próprio Mac; senão 403 |
| `POST /api/sessions/:id/message` | `{ text, vigiar? }` (até 4000). Ajuste `chat`. 200 `{ status: delivered \| queued, watched }`; 409 se a sessão ainda não ouve o painel. `vigiar: true` liga a vigia quando a mensagem é aceita. Sessão do motor: não depende do ajuste, e uma sessão Desligada é retomada; 409 se foi encerrada, 404 se não existe |
| `GET /api/projects` | `{ projects: [{ nome, cliente, pastas: { <máquina>: <caminho> } }], canLaunch }`: os projetos cadastrados, sem os escondidos, só com as máquinas da escolha e só os que têm pasta nelas. Ajuste `launch` |
| `GET /api/comandos` | a lista do autocomplete: `?sessao=<id>` (do motor: da própria sessão viva ou, Desligada, da pasta; de fora no Mac: da pasta, sem nativos e com `chamaOClaude: true`), `?mae=<id>` (a filha da Nova demanda: máquina da mãe, raiz do repositório) ou `?maquina=<id>&pasta=<caminho>` (só máquina da escolha e pasta vista ou cadastrada nela). `{ itens: [{ nome, descricao, dica, origem }], chamaOClaude? }`; origem `skill`, `plugin <x>` ou `nativo` (só `compact`, `context`, `usage`, `init`, `security-review`, `recap`). Sem processo novo para sessão viva; para pasta, um `claude` sem hooks e sem mensagem, com cache de 10 min por máquina e pasta. 400 máquina ou pasta fora da lista; 404 sem a sessão; 502 com o motivo se a lista não veio (15 s; 5 s na sessão viva); `{ itens: [] }` com o motor desligado, sessão encerrada ou de fora em outra máquina. Token **só no cabeçalho** |
| `POST /api/demandas` | a Sessão principal abre sempre no Mac do painel (ADR 0014), na pasta cadastrada lá; a filha (`parentId`), na máquina e na pasta da mãe. `{ titulo, pasta, modelo?, modo?, pedido, vigiar?, spec? }` (spec: a issue `dono/repo#N`, #250; fora do formato, 400) ou `{ titulo, parentId, modelo?, modo?, pedido, vigiar? }`. Ajuste `launch`. Modelo `opus`, `sonnet` ou `haiku` (padrão `opus`); modo `livre`, `investigacao` ou `analise` (padrão `livre`). Confere antes se a pasta existe na máquina (no Mac pelo fs, na VPS por ssh, 8 s; a filha não confere), cria a demanda e abre a sessão no modo pedido pelo motor. 200 `{ demandaId, sessionId, vigiar }`; 400 com o motivo (também a pasta que não existe); 409 se a sessão foi encerrada ao abrir; 502 se a máquina não respondeu à conferência, se o `claude` não abriu, a conta não é do plano ou o motor está desligado |
| `POST /api/sessions/:id/modo` | `{ modo }`: troca Investigação ↔ Análise na mesma sessão. 200 `{ status }`; 400 se não for de leitura para leitura; 409 nas sessões de fora |
| `POST /api/sessions/:id/livre` | `{ pedido, comEntrega? }` (pedido até 4000): abre uma sessão Livre na mesma demanda, máquina, pasta e modelo, com a entrega mais nova anexada (que fica respondida), e encerra a de leitura. 200 `{ sessionId }`; 400 com o motivo; 403 com o Ajuste "Abrir sessões" (`launch`) desligado; 409 se já há um Passar para Livre dessa sessão em andamento; a de leitura continua se a nova falhar |
| `POST /api/sessions/:id/proposta` | `{ aceitar: false }`: descarta a proposta de modo (aceitar é `/modo` ou `/livre`) |
| `POST /api/sessions/:id/filha` | a resposta do dono ao cartão de Máquina da principal `:id` (#243): `{ cartao, maquina }` abre a filha na Máquina, na pasta do projeto lá (ou no repositório de dentro dela), e responde à `abrir_filha` com o id; `{ cartao, recusar: true, motivo }` (até 500) responde com o motivo. Abrir pede o Ajuste `launch` (403); recusar, não. 200 `{ sessionId }` (a filha) ou, na recusa, `{ id }` (a principal); 400 com o motivo (Máquina fora da lista, projeto sem pasta nela, motivo vazio); 409 se o cartão já foi respondido ou ainda está abrindo. |
| `GET /api/demandas/:id` | a página da Demanda: `{ demanda: { id, titulo, projeto, cliente, criadaEm, concluidaEm, spec, specUrl }, estado, espera: [{ sessaoId, cartao }], sessoes: [{ id, nome, papel, modo, maquina, branch, base, ticket, status, desligada, deFora, limpeza }], sobras: [{ sessaoId, maquina, worktree, limpeza, motivo, em }], branches: [{ sessaoId, branch, base, papel, maquina, pr, aFrente, ultimoEm, oid }] }` (as do motor e depois as ligadas, com `deFora`; `papel` é `principal` ou `filha`; `espera`, os cartões de Máquina abertos (#243); `limpeza` e as Sobras: veja "Sobras"; `branches`, as remotas sem PR mergeado que esperam o dono: veja "Branches remotas"). Só o token; 404 sem a demanda; 409 sem o banco |
| `POST /api/demandas/:id/filha` | o Abrir sessão filha (#245): `{ pedido, repositorio, modo, maquina, titulo? }` abre uma filha da principal aberta da Demanda (o título, sem `titulo`, é a primeira linha do pedido), e a principal recebe o Recado do painel. Com `ticket` (`dono/repo#N`), a filha de um Ticket livre pelo Mapa (#251): o Ticket tem de ser sub-issue da Spec e estar livre no GitHub agora (o Mapa é relido), sem filha viva; o título é "#N · título"; na Livre, o `gh` do Mac assume a issue (`gh issue edit --add-assignee @me`) antes de abrir, e a filha leva o Roteiro da filha de Ticket. Pede o `launch` (403); 200 `{ sessionId }`; 400 com o motivo; 404 sem a Demanda; 409 se concluída, sem principal aberta, sem Spec, com o Ticket fora de livre ou já com filha; 502 se o GitHub não respondeu ou a issue não foi assumida (nada abre) |
| `GET /api/demandas/:id/mapa` | o Mapa da demanda (#250, `src/mapa.js`): o `gh api graphql` do Mac, pelo runner, lê as sub-issues da Spec com o estado, os responsáveis, os bloqueios nativos e o PR que fecha cada uma, a cada pedido e sem guardar. `{ spec: { texto, numero, titulo, url }, tickets: [{ rotulo, ref, titulo, url, estado: feito \| livre \| bloqueado, bloqueadoPor, responsaveis, pr }], lidoEm }` (`ref`: `dono/repo#N`, o Ticket gravado na filha). O `pr` é o da branch da filha mais nova do Ticket (#251), lido na mesma consulta; sem filha ou sem PR na branch, o que fecha o Ticket; sem Spec, `{ spec: null, tickets: [], lidoEm: null }`. O fechado como não planejado ou duplicado sai. Só o token; 404 sem a demanda; 502 com o motivo (a issue que não existe, o repositório sem acesso, o `gh` sem login) |
| `POST /api/demandas/:id/spec` | liga ou troca a Spec: `{ spec: 'dono/repo#N' }` (migração 20, `demanda.spec`). Ajuste `launch`. 200 `{ spec }`; 400 fora do formato; 404 sem a demanda |
| `POST /api/demandas/:id/branches/:sessaoId/manter`, `/apagar` | a resposta à pergunta da branch remota sem PR mergeado (#247): manter grava `remota = 'mantida'` e deixa a branch no GitHub; apagar relê a branch pelo `gh` do Mac e a tira do GitHub (`apagada`; já sumida, `fora`), a não ser que a ponta tenha mudado desde a pergunta (409, e a pergunta passa a mostrar o que há agora). A tela confirma antes. Ajuste `launch`. 200 `{ remota }`; 404 sem a demanda ou com a sessão de outra; 409 se a branch não espera resposta ou mudou; 502 com o motivo do `gh` (a pergunta fica) |
| `POST /api/demandas/:id/concluir`, `/continuar` | concluir grava `concluida_em`, responde a entrega mais nova, encerra as sessões vivas e limpa o worktree de todas (as já encerradas tentam de novo); continuar só responde a entrega. 200 `{ changed }`; 404 sem a demanda; 409 "o motor está desligado" se o motor está desligado |
| `GET /api/projetos` | `?escondidos=1` traz os escondidos. `{ grupos: [{ cliente, fichaPensados?, rede?, projetos: [{ nome, cliente, escondido, demandasAbertas, suaVez, rodando, ultimaAtividade }] }], escondidos }`: um grupo por Cliente cadastrado, em ordem de nome (o Cliente sem projeto vem com o grupo vazio; `rede`: a do Bloco Rede e acesso, ou `internet`, #235), e o sem cliente por último; sua vez primeiro. 409 "o motor está desligado" sem o banco |
| `GET /api/projetos/:nome` | nome sem diferença de maiúsculas. `{ projeto: { nome, cliente, escondido, repositorios, apelidos }, sessoes, demandas: { abertas, concluidas, totalConcluidas }, acoes, pastas }` (as pastas cadastradas, as da escolha primeiro; `acoes`: as 20 Ações da Mesa mais novas de todas as raias, `{ id, raia, titulo, estado, quem, pedidaEm, encerradaEm }`); 400 nome inválido; 404 sem o projeto |
| `GET /api/projetos/sem-projeto` | a gaveta: `?todos=1` traz também os sem atividade em 90 dias. `{ linhas: [{ nome, cliente, clienteCadastrado, pastas: [{ maquina, caminho }], ultimaAtividade }], total, aviso }` (`clienteCadastrado`: o Cliente com o nome do cliente do log-job, sem diferença de maiúsculas, ou null); `aviso` é o motivo do log-job (`desligado`, `fora do ar`…) quando ele não respondeu, e aí vêm só as pastas. Só o token |
| `GET /api/projetos/:nome/registros` | os 20 registros mais novos de todos os nomes do projeto (o dele, o das pastas, os repositórios e os apelidos, até 10) no log-job: `{ registros: [{ description, status, machine, branch, loggedAt }], aviso? }` (`aviso`: um dos nomes falhou) ou `{ erro }` (todos falharam: `desligado`, `chave recusada`, `fora do ar`, `resposta inválida`), sempre 200 |
| `POST /api/projetos` | cria: `{ nome, cliente?, pastas: { <máquina>: <caminho> }, repositorios?, apelidos?, escondido? }`. Ajuste `launch`. 200 `{ projeto }`; 400 com o motivo (Cliente que não está cadastrado, nome em uso ou `sem-projeto`, pasta ou nome que já é de outro projeto, nenhuma pasta, máquina fora dos Ajustes, caminho inválido); 409 se outro pedido mudou os projetos no meio |
| `POST /api/projetos/:nome` | edita só o que vem no corpo (os mesmos campos; `nome` diferente renomeia e leva as pastas, os nomes e as demandas). Ajuste `launch`. 200 `{ projeto }`; 400 com o motivo; 404 sem o projeto; 409 como no criar |
| `POST /api/projetos/:nome/apagar` | tira o projeto, as pastas e os nomes; as demandas guardam o nome e voltam se ele for cadastrado de novo. Ajuste `launch`. 200 `{ apagado }` |
| `GET /api/clientes` | os Clientes (#233): `{ clientes: [{ nome, projetos }] }` (`projetos`: quantos, os escondidos também). 409 sem o banco |
| `POST /api/clientes` | cria: `{ nome }` (até 60 caracteres). Ajuste `launch`. 200 `{ cliente: { nome, criadoEm, mudadoEm } }`; 400 nome vazio, comprido ou já em uso (sem diferença de maiúsculas) |
| `GET /api/clientes/:nome` | a página do Cliente: `{ cliente, projetos, ficha, redes }` (as linhas da lista, os escondidos marcados; a Ficha do cliente, #234: `{ blocos: [{ chave, titulo, texto, nada, bancos?, rede?, fixo, estado, caracteres }], caracteres, teto }`, os cinco fixos na ordem e depois os a mais, `estado` `vazio`, `nada` ou `escrito`; `rede` só no Bloco Rede e acesso, null para internet; `redes`: os nomes das redes dos Ajustes, as que o Bloco oferece); 400 nome inválido; 404 sem o Cliente |
| `POST /api/clientes/:nome` | renomeia: `{ nome }`; os projetos dele passam ao nome novo. Ajuste `launch`. 200 `{ cliente }`; 400 como no criar; 404 sem o Cliente |
| `POST /api/clientes/:nome/apagar` | tira o Cliente. Ajuste `launch`. 200 `{ apagado }`; 409 com o motivo se ele ainda tem projetos (troca-se o Cliente deles antes) |
| `POST /api/clientes/:nome/ficha` | salva um Bloco da Ficha do cliente (#234): `{ chave, texto?, nada?, bancos?, rede? }` num fixo (`bancos`, só no Bloco Bancos: nomes do catálogo `db`, sem `:`, `/`, `@`, `=` nem espaço; `rede`, só no Bloco Rede e acesso: uma rede dos Ajustes, a já gravada ou `internet`, que não se grava, #235); sem `chave` (ou com a `mais-N` de um que existe), `{ titulo, texto }` cria ou edita um Bloco a mais, que precisa de título único e de texto. O Bloco que fica sem texto e sem "nada" volta a vazio. Ajuste `launch`. 200 `{ ficha }`; 400 com o motivo, e passar do teto (3.000 caracteres: os textos, os títulos dos a mais, os nomes dos bancos e o da rede) diz quanto cabe no Bloco |
| `POST /api/clientes/:nome/ficha/tirar` | `{ chave }`: tira um Bloco a mais (os fixos não saem). Ajuste `launch`. 200 `{ ficha }`; 400 com o motivo |
| `GET /api/cadastro/maquinas` | as máquinas da escolha: `{ maquinas: [{ id, nome }] }` |
| `GET /api/cadastro/pastas` | `?maquina=<id>&q=<texto>`: até 20 sugestões de pasta (pastas vistas e `~/.claude.json` da máquina, 5 min de cache por máquina), `{ sugestoes: [{ caminho, projeto }] }` com o projeto que já é dono. O `q` só filtra, nunca entra num script |
| `GET /api/cadastro/repositorios` | `?maquina=<id>&caminho=<caminho>`: `{ existe, repositorio, repositorios }` (as subpastas com `.git`, pasta ou arquivo) ou `{ erro }` quando a máquina não respondeu (8 s). 400 caminho inválido (relativo, com `..` ou caracteres de shell), sem chegar ao `ssh`. As três de `/api/cadastro` pedem o token no cabeçalho, o Ajuste `launch` e uma máquina da escolha |
| `POST /api/ligacoes/:sessaoId` | `{ demandaId }` ou `{ nova: { titulo? } }`: liga uma sessão aberta fora do painel a uma demanda aberta do mesmo projeto cadastrado, ou cria a demanda com ela (sem abrir sessão; 409 se a pasta da sessão não é de nenhum projeto). Ajuste `launch`. 200 `{ demandaId }`; 400 pedido inválido; 404 sem a sessão ou a demanda; 409 sessão do motor, já ligada, demanda concluída ou de outro projeto |
| `POST /api/ligacoes/:sessaoId/desligar` | Ajuste `launch`. 200 `{ changed }` |
| `POST /api/sessions/:id/interrupt` | só sessão do motor: para o turno, a sessão segue viva. 200 `{ interrompida, naFila }`; 409 nas outras |
| `POST /api/sessions/:id/close`, `/remove` | `claude stop` / `claude rm`, só sessões em segundo plano. Ajuste `closeRemove`. Sessão do motor: `close` encerra (sem depender do ajuste); `remove` dá 409 |
| `GET /api/carga` | `{ maquinas: [resumo + sobras], pior: { id, nivel }, acoes }`: a Carga de cada Máquina (veja "Carga das Máquinas") e as Sobras de Demandas dela, `[{ sessaoId, demandaId, titulo, worktree, limpeza, motivo, em }]` |
| `GET /api/carga/:id` | resumo + `historico` (`[at, cpu, memLivre%]`, a última hora), `pesa { grupos, containers, totalContainers }` e `limpezas` (`null` enquanto mede) |
| `POST /api/carga/:id/acao` | `{ acao: limpar \| encerrar \| reiniciar, alvo }`. Ajuste `machines`. Token **só no cabeçalho**. 409 se o alvo não estava na última leitura ou já há uma ação rodando na Máquina |
| `POST /chat/wait` | entrada do hook do chat; só do próprio Mac |
| `POST /hook`, `POST /permission`, `POST /usage` | entrada dos hooks e da status line; só do próprio Mac |
| `POST /remote/hook`, `/remote/permission`, `/remote/transcript` | entrada das outras máquinas (veja abaixo) |
| `GET /api/push/key` | `{ publicKey, devices }`: a chave pública VAPID, para o navegador se inscrever. Token **só no cabeçalho** |
| `POST /api/push/subscribe` | o `PushSubscription.toJSON()` do navegador. Registra o aparelho (o mesmo endpoint não duplica). 400 se a inscrição não vale. Token **só no cabeçalho** |
| `POST /api/push/unsubscribe` | `{ endpoint }`. Tira o aparelho da lista. Token **só no cabeçalho** |
| `POST /api/push/test` | manda o Aviso de teste a todos os aparelhos e espera: `{ sent, removed, failed, devices }`. Token **só no cabeçalho** |
| `GET /api/watch` | lista do relógio: `{ sessions, total, counts, usage? }` (veja abaixo). Token do relógio **ou** das Telas, **só no cabeçalho** |
| `GET /health` | contagem de sessões, sem token |

Item de `sessions` (enxuto de propósito, para caber num ESP32):

```json
{ "id": "…", "name": "Deploy do site", "project": "site", "origin": "app", "machine": "",
  "status": "working|waiting|idle|error|ended", "detail": "Bash: Roda os testes", "activity": "bash",
  "unseen": false, "model": "opus 5.5", "contextTokens": 84213, "turns": 7,
  "since": 1794930914178, "lastEventAt": 1794930914178, "stale": false, "segundoPlano": false,
  "corDoProjeto": 3, "startedAt": 1794930000000, "firstPrompt": "Publica o site em produção" }
```

- `machine` vem vazio nas sessões do Mac e com o nome da máquina nas outras.
- `stale: true` quer dizer que a sessão está marcada como rodando, mas sem nenhum evento há 15 min.
  Provavelmente foi fechada sem `SessionEnd`.
- Com pedido pendente, o item ganha `permission: { id, kind, tool, count }`.
- `corDoProjeto` (1 a 6, as `--cb-projeto-N` de `public/tokens.css`): o servidor dá a cor na primeira vez que vê o
  projeto, a menos usada entre os projetos ativos (de uma Sessão no painel, nem encerrada nem arquivada), e a guarda
  em `cores-dos-projetos.json`. Depois ela não muda; só repete com mais de 6 projetos ativos.
- `startedAt` (início da sessão, ms) e `firstPrompt` (o primeiro pedido, numa linha e cortado em 160 caracteres):
  o cartão "Você" da Linha da família. `null` quando não se sabe.
- `subagentCount` (subagentes ativos) e `subagents` (até 4: `{ id, type, description, status, detail, activity,
  startedAt, endedAt }`; `endedAt` é `null` enquanto roda).
  O detalhe (`GET /api/sessions/:id`) traz `subagentsRecent` com os ativos e os que terminaram.
- Sessão aberta por outra no app do Claude ganha `parentId` (id da mãe) e `depth`. A família se monta na tela
  (`public/families.js`).
- `permission.agentType` vem preenchido quando o pedido é de um subagente.
- O display (`firmware/`) lê o snapshot com um filtro só dos campos que usa (`model.cpp#snapshotFilter`): o que é das
  outras Telas, como `firstPrompt`, `subagents` e `corDoProjeto`, não ocupa a memória dele.
- Campos opcionais, só quando valem: `scheduled: true` (tarefa agendada do app), `archived: true` (arquivada no
  painel), `background: true` (sessão em segundo plano: dá para fechar e apagar) e `chat: 'ready' | 'busy'` (com o
  ajuste de mensagens ligado e a sessão ouvindo o painel). Sessão aberta pelo "+ sessão filha" ganha `parentId`.
  `watched: true` marca a **Sessão vigiada** (também nas de outras máquinas); o display a ignora.
- O snapshot leva `features: { chat, launch, closeRemove, machines }`, os Ajustes. A Carga **não** vai no
  snapshot: o painel web lê `/api/carga` a cada 10 s e o display a cada 60 s (15 s com a
  página Carga aberta), pelo token dele, que só lê o resumo (abrir uma Máquina e agir continuam só das Telas).
- O detalhe traz também `lastPromptAt`, `lastChat` (`{ text, at }`, a última mensagem do painel) e `chatHistory`
  (até 10: `{ id, text, at, status: pending | delivered | dropped }`).
- `usage` é `{ fiveHour?, sevenDay?: { usedPercentage, resetsAt }, updatedAt, source }`, com os horários em ms;
  `source` é `statusline` ou `app`, e `resetsAt` pode ser `null` quando o reset ainda não é conhecido. O cálculo
  do ritmo fica em `public/pace.js`, puro, para o ESP32 usar a mesma conta.

O HTML leva a versão dos arquivos de `public/` (um hash), e cada snapshot também. Quando as duas diferem, a página
recarrega sozinha, uma vez por versão.

## Projetos e log-job

A visão Projetos (menu e barra do celular) lista os projetos cadastrados por cliente, com Novo projeto e, no pé, a
gaveta "Sem projeto"; `#/projeto/<nome>` abre a página de um projeto: sessões abertas nele (do painel e de fora),
demandas abertas e as 20 concluídas mais novas, as pastas cadastradas e os últimos registros do log-job, com Editar.
O nome do quadro nos Quadros e o detalhe da sessão ligada levam à página.

- **Cadastro à mão** (PR 6): o painel não deduz mais os projetos. O formulário (Novo, Editar, "Criar projeto" e
  "Ligar a…" da gaveta) grava nome, cliente, uma pasta por máquina, os repositórios de dentro e os apelidos
  (`src/cadastro.js` valida; `src/cadastro-rotas.js` sugere as pastas e lê os repositórios).
- **Tabelas**: `projeto (nome COLLATE NOCASE, cliente, escondido, criado_em, mudado_em)` e
  `ligacao (sessao_id, demanda_id, maquina, titulo, ligada_em)` (migração 4); `projeto_pasta (projeto, maquina,
  caminho)`, uma por máquina e única por (máquina, caminho), e `projeto_nome (nome, projeto, tipo)`, com `tipo`
  `repositorio` ou `apelido` e o nome único entre todos os projetos (migração 5). As filhas seguem o projeto por
  `ON UPDATE CASCADE` e `ON DELETE CASCADE`. A migração 5 apaga os projetos criados sozinhos pela 4; as demandas
  guardam o nome em texto e voltam à página quando o projeto é cadastrado com ele. `cliente (nome COLLATE NOCASE,
  criado_em, mudado_em)` (migração 18, #233): o projeto aponta para ele pelo nome, na grafia dele, sem chave
  estrangeira (renomear o Cliente leva os projetos na mesma transação; apagar o que tem projeto é recusado). A 18 fez
  de cada cliente em texto um Cliente (a grafia do projeto mais antigo vence). A migração 19 (#234) põe em `cliente.ficha`
  os Blocos gravados da Ficha do cliente, em JSON (`[{ chave, titulo?, texto, nada, bancos? }]`, só os que não estão
  vazios); os fixos, o teto e a conta dos caracteres estão em `public/blocos.js`, que o servidor e a tela usam. A
  migração 24 (#243) dá à `sessao` o `principal_id` (a filha aponta para a principal; o papel vem dele), o `titulo` (o
  nome que a principal deu à filha) e o `ticket` (`dono/repo#N`, que entra no nome da branch e nas Regras).
- **Sobras** (ADR 0015, #246): encerrar uma sessão com worktree roda o script de limpeza na Máquina dela
  (`src/worktree.js`), que remove o worktree e a branch local só se não há mudança sem commit e todo commit está no
  origin; sem a pasta (apagada à mão), tira do clone o registro do worktree e a branch local, se ela subiu. O resultado
  fica em `sessao.limpeza` (migração 21): `limpa`; `ficou` (trabalho que não subiu, o git recusou ou a Máquina saiu dos
  Ajustes, com o motivo em `limpeza_motivo`); ou `pendente` (a Máquina não respondeu: o ssh saiu com 255 ou o tempo
  esgotou), e a hora em `limpeza_em`. A encerrada com worktree e sem `limpa` é Sobra (`banco.sobras()`; sem resultado
  ainda, a tela diz `limpando`). Concluir a Demanda tenta de novo nas encerradas. Cada leitura boa da Carga de uma
  Máquina (`aoLer`, `motor.limparSobras`) refaz as Sobras dela: a pendente logo, a que ficou depois de 10 min. Só entra
  o worktree que o registro diz que o painel criou, com a branch `painel/…`.
- **Branches remotas** (ADR 0015, #247, `src/branch-remota.js`): o worktree guarda ao nascer a URL do origin
  (`sessao.origem`, migração 25). Com a Demanda concluída e o worktree da sessão já `limpa` (antes disso, o trabalho que
  não subiu ficaria sem remoto para a limpeza conferir), o `gh` do Mac lê a branch numa consulta GraphQL (a ponta, os PRs
  com ela como cabeça e os commits à frente da base) e grava `sessao.remota`: `apagada` quando um PR foi mergeado com a
  ponta dela (o `gh api -X DELETE` a tira do GitHub); `pergunta` quando não (sem PR, PR aberto, fechado sem merge, ou
  commit depois do merge), com o que a tela mostra em `remota_info`; `fora` quando ela não está no GitHub; `pendente`
  quando o `gh` falhou (o motivo e a hora em `remota_info`). A pergunta só sai pela resposta do dono (`mantida` ou
  `apagada`). A leitura boa da Carga do Mac refaz as pendentes depois de 10 min. Roda em série com o resto do git da
  sessão (`motor.gitDaSessao`).
- **Em que projeto uma sessão cai** (`projetoDe`, `src/projetos.js`): pela pasta (a cadastrada daquela máquina ou
  dentro dela, a mais longa vence), depois pelo nome (o do projeto, os repositórios e apelidos, e o nome de pasta que
  é de um projeto só). O servidor guarda o cadastro em memória e o relê ao salvar; cada sessão ganha
  `projetoCadastrado` no snapshot. A Nova demanda só oferece projetos cadastrados e só abre na pasta cadastrada; a
  filha só numa sessão cuja pasta é de um projeto.
- **`sem-projeto`** é reservado: não pode ser nome de projeto (é a rota da gaveta).
- **log-job** (`src/log-job.js`): `GET /projects` e `GET /logs?project=<nome em minúsculas>&limit=20` com a chave no
  cabeçalho `x-api-key`, tempo-limite de 5 s, cache de 60 s dos registros e de 10 min da lista de projetos (a falha
  não fica guardada). Ele não cria mais projeto nem cliente: a sincronização de hora em hora saiu; a lista dele só
  alimenta a gaveta, que casa o cliente dele com o Cliente cadastrado de mesmo nome.
- **Configuração**: `LOG_JOB_URL` e `LOG_JOB_API_KEY` vêm do ambiente do serviço. O instalador do Mac as lê do
  ambiente ou de `env` em `~/.claude/settings.json` e as grava no plist do launchd (`EnvironmentVariables`, arquivo
  em 600). Sem as duas, o instalador avisa e o painel funciona sem os registros. A chave nunca vai ao navegador, ao
  log nem à saída do instalador.
- **Sessão de fora ligada**: entra no estado da demanda (rodando conta como em andamento; esperando você ou com
  pedido aberto, como sua vez) e o detalhe dela mostra a demanda com Concluir. Concluir não encerra a sessão de fora.
- **Escondidos** saem da lista, da escolha da Nova demanda e de `/api/projects`.

## A Mesa do Dev-flow (PR 8)

A visão Mesa (menu; no celular, pelo Aviso e pelo endereço `#/mesa`) mostra a Fila de Maintainer de cada repositório
do fluxo do Dev-flow, lida do plugin `jp` instalado no Mac e na VPS (ADR 0007). O PR 8 lê; as ações são do PR 9
(abaixo).

- **Raias** (`src/mesa-raias.js`): o par (projeto, repositório) do cadastro. O projeto sem repositórios é uma raia
  com o id e o nome dele e o clone na própria pasta; o com repositórios, uma raia por repositório, com o id do
  repositório, o nome `projeto · repositório` e o clone em `<pasta>/<repositório>`.
- **Tabela** `mesa_repo (projeto, repositorio, na_mesa, vigiado, auto, ordem)` (migração 6), com `COLLATE NOCASE`
  e `ON UPDATE/DELETE CASCADE` para `projeto`; `repositorio = ''` é a própria pasta. Linha sem par no cadastro não vira
  raia, e o `POST /api/mesa/chaves` apaga as órfãs do projeto.
- **Plugin** (`src/mesa-plugin.js`): a lista de `~/.claude/plugins/installed_plugins.json` e o `plugin.json` de cada
  um dizem onde está o `jp` (0.49 ou mais novo). Na VPS o `node` vem do `~/.nvm/nvm.sh`. Os scripts: `flow-queue.mjs
  --summary` (a Fila, só no Mac), `devflow.sh step-session list --json` (Sessões de passo), `rascunho.sh list --json`
  (rascunhos de review), `devflow.sh whoami` (login) e `flow.sh --json --pr N` (a Ficha). O código de saída diz o
  erro: 1 recusa (com "devflow login" no stderr, login vencido), 3 Dev-flow fora, 127 sem node. `PAINEL_JP_DIR`
  troca o jp do Mac (o plugin falso de `test/fixtures/jp-falso`).
- **Medição** (`src/mesa-medicao.js`): uma fila, uma raia por vez, sem repetir a que já está na fila ou medindo. Mede
  ao abrir a Mesa (a leitura com mais de 2 min), no ↻ e sozinha nas raias com Medição automática: a Fila e o login a
  cada 20 min, Sessões de passo e rascunhos a cada 5 (`PAINEL_MESA=0` desliga o relógio). A última leitura boa fica
  em `DATA_DIR/mesa/<encodeURIComponent(id)>.json` e volta ao reiniciar; o erro da última tentativa fica ao lado sem
  apagá-la. O snapshot leva `mesa: { versao, suaVez }`, e a página só busca a Mesa quando a versão muda.
- **Repositório vigiado**: cada Fila medida é comparada com a anterior; as Changes que entraram em Revisar, Staging ou
  Production dão um Aviso `{ status: 'mesa', name, project, raia, caixa, contagens }`, só com contagens (ADR 0001).
  A primeira leitura não avisa. O toque abre `#/mesa/<raia>/<caixa>`.
- **Rotas** (`src/mesa-rotas.js`): `GET /api/mesa` (só o token; sem o Ajuste Abrir sessões não devolve caminho de
  máquina), `POST /api/mesa/medir`, `GET /api/mesa/ficha/<raia>/<pr>` (cache de 60 s), `GET /api/mesa/pr/<pr>`,
  `GET /api/mesa/repositorios`, `POST /api/mesa/chaves` e `GET /api/mesa/pipeline/<raia>/<pr>` (o Pipeline de cada PR
  da Ficha, com os passos do Woodpecker quando há token), estas com o Ajuste. `<raia>` tem de ser o id de uma raia da
  Mesa e `<pr>` só dígitos; o resto dá 400 antes de qualquer script.
- **Tela** (`public/mesa.js`, puro, e `public/mesa-view.js`): as caixas, os selos, os estados da raia, a busca, as
  gavetas e a Ficha saem da última leitura; a sessão de passo aberta fora da Mesa aparece com o Clawd tracejado.

### As ações da Mesa (PR 9)

- **O ▶** abre uma Demanda por Change no modo **Revisão** (`/jp:pr-review N --session`, ou `--publish` para publicar o
  rascunho) ou **Publicação** (`/jp:flow train staging|production [--only N] --session`,
  o conferir da Espera de `checkPrompt`/`batchCheckPrompt` do `flow-actions.mjs` do jp do Mac). Esses dois modos só
  abrem pela Mesa. A máquina é a que a Escolha sugere entre as que têm o clone da raia; o login vencido de uma VPS
  abre uma sessão Livre lá ("Entrar na VPS").
- **Tabela** (arquivo desde o #127) `mesa_acao (id, projeto, repositorio, acao, caixa, pr, change, chave, maquina, estado, vista, pedida_em,
  demanda_id, terminada_em, resumo)` (migração 7). `estado`: esperando, rodando, terminada ou cancelada; `vista` diz
  que a chave do registro local já foi vista. Tempos em ms.
- **Sessão com dono** (migração 9, Mesa com Ações): a `sessao` é reconstruída com `demanda_id` aceitando nulo e
  `acao_id` novo, com `CHECK` que exige exatamente um dos dois; `motor.abrir({ dono })` grava um ou outro. A sessão
  da Ação não tem Demanda, estado nem entrega (o `entregar` recusa). As migrações rodam com as chaves estrangeiras
  desligadas e conferem `foreign_key_check` antes de cada COMMIT.
- **Espera por vaga e fim do passo** (a Demanda por Change da `mesa_acao`): saíram do código no #127. A migração 10
  já cancelava as linhas `esperando` e encerrava o rastreio das `rodando`; a tabela fica como arquivo e nada mais a lê.
  A vaga, o fim pelo registro do jp e o Aviso de "terminou" são da Ação (`acao`/`acao_evento`).
- **Publicar e descartar como Ações** (Mesa com Ações, #119): a decisão pela linha (`POST /api/mesa/decisao`) escreve
  na sessão do review e vira a Ação `publicar_review` (publicar, trocar) ou `descartar_rascunho` (descartar); o
  review, com o rascunho pronto, termina validado (ou cancelado no descarte). O ▶ Publicar review abre a sessão
  `--publish` na máquina do rascunho. Os descartes são Ações de script: o rascunho (`rascunho.sh discard <PR>`, na
  máquina dele) e o registro de uma Sessão de passo (na máquina dela, se é do painel e o login bate,
  `session.sh discard <chave>`; senão, no Mac, `devflow.sh step-session discard <id>`). A saída 0 leva a
  confirmando; a 1 (recusa do Dev-flow) a Divergência.
- **Conferência pelos eventos**: a conferência lê `devflow.sh events <pr> --json` no clone do Mac, uma vez por PR e
  leitura da raia. O review publicado aparece como evento `review` (pedindo mudança) ou `approved`, no PR de review.
  `publicar_review` valida com um deles depois do pedido; o review publicado direto na sessão, sem rascunho, também.
  `descartar_rascunho` valida quando o PR sai da lista de rascunhos da máquina; `descartar_registro`, quando o passo
  sai do Dev-flow.
- **Release, Train, conferir e login como Ações** (Mesa com Ações, #120). A
  release e a Train levam uma Change por linha (a Train, todas as livres da caixa), cada uma com o PR do ambiente (o
  de HML em Staging, o de PROD em Production), e o selo "subindo para Staging/Production" desde o clique. Validam
  **por Change**, pelo `deploy_staging`/`deploy_production` no `events` do PR dela depois do pedido; a sessão termina
  quando o passo `train` do ambiente some e uma Change subiu (ou a sessão foi encerrada): parada, ela pode estar pedindo o
  seu OK antes do merge. Parte delas no prazo (30 min) vira
  Divergência com as que faltam e as confirmadas. Uma release ou Train ativa (fora a Divergência) segura outra no
  repositório; parada com o `run` vivo na máquina, ela anda em segundo plano, e a pergunta da sessão (o OK antes do
  merge) vai no Andamento (`pergunta`), com uma resposta por botão na linha. O conferir e o conferir todas validam
  pela Fila lida depois de a sessão parar (o Stop pede a Fila já); o login, pelo `whoami` da máquina, mesmo com a sessão
  parada esperando você entrar
  (`medicao.loginAgora`, que também atualiza o login da Escolha).
- **Validar e Reprovar como Ações** (#124): scripts no clone do Mac, sem sessão, sobre o PR de PROD da linha da
  Validação. Validar roda `flow-validated.sh <PROD> --note`; Reprovar, `event.sh <PROD> rejected --note` (o caminho do
  `flow reject` do jp). A nota vai pelo stdin (`input` do runner, lida como `NOTA=$(cat)`) e nunca entra no texto do
  shell; sem nota, o Validar leva "validado pela Mesa". A saída 1 (o Dev-flow recusou: Pipeline em curso, falta de QA)
  vira Divergência com a última linha do stderr; a 3, aguardando. Validam pelo `validated`/`rejected` no `events` do PR
  de PROD depois do pedido (prazo de 2 min). O "tentar de novo" leva a nota de antes.
- **Reexecutar o Pipeline** (#126, spec 3.7): a Ação `reexecutar_pipeline`, sem sessão nem script, no PR do ambiente
  (HML em Staging, PROD em Production). Gravada antes, ela lê a execução do PR na Ficha e faz o
  `POST /api/repos/<id>/pipelines/<n>` no Woodpecker; a execução nova vai a `changes[0].execucao` na transição para
  confirmando. Valida com todos os workflows da execução nova verdes e o `deploy_*` no `events` do PR depois do pedido;
  um workflow que falhou é Divergência; prazo de 30 min. Sem o token, 409 e nada gravado, e a tela não mostra o botão
  (`woodpecker` no `GET /api/mesa`, `caixa` de cada PR na rota do Pipeline). Desde então a `mesa_acao` não ganha linhas.
- **Nota obrigatória**: o "publicar assim mesmo" (a release de uma Change em Espera) e a mesma Ação sobre a mesma
  Change e na mesma caixa no mesmo dia do Mac (fora a cancelada e o "tentar de novo") pedem `nota`; sem ela, 400 com `tipo: 'nota'`, nada
  gravado, e a tela reabre a confirmação com o campo. A nota fica na Ação e no primeiro evento do histórico. O Reprovar
  pede o motivo sempre: 400 na rota (`reprovar pede o motivo`) e nas Ações.
- **Rotas**: `POST /api/mesa/acao {raia, acao, caixa, prs?, maquina?, alvo?, nota?}` devolve `{abertas, esperando,
  recusadas, falhas}` (e `acoes`, nas Ações; uma só: 409 se bloqueada, 502 se não abriu). `descartar_rascunho` leva
  `prs` (a Change de Revisar, ou o PR do rascunho que sobrou) e `descartar_registro` o `alvo` (o id do passo).
  `POST /api/mesa/acao/<id>/cancelar` cancela a que aguarda. As rotas `script`, `cancelar` e `dispensar` antigas
  saíram. Todas pedem o Ajuste Abrir sessões. O `GET /api/mesa` leva `podeAgir` e as `acoes` de cada raia (ativas e
  das últimas 24 h).
- **Prazo e Divergência** (Mesa com Ações, #118): ao entrar em confirmando, a Ação ganha `prazo_ate` pelo `PRAZO_MS`
  do tipo (`src/acoes.js`, uma tabela só: review 10 min). A conferência (`src/acoes-conferencia.js`) aplica o fato
  `prazo` a cada leitura boa; vencido, a Ação vira Divergência com o motivo (e as Changes que faltam). O Dev-flow fora
  (saída 3) grava `prazo_parado_em` e, na volta, empurra o `prazo_ate` pelo tempo parado (`banco.ajustarPrazo`, sem
  evento: não é transição). A Divergência dá sempre um Aviso `{ status: 'acao', name, raia, acaoId }`, que abre
  `#/mesa/<raia>/acao/<id>`; a validada não avisa.
- **A regra da Divergência** (#179, spec-investigar-divergencia 1): a transição para Divergência grava a chave da
  regra que a produziu em `acao.regra` e `acao_evento.regra` (migração 14): `prazo_executando`, `prazo_confirmando`,
  `leitura_contradiz`, `saiu_recusado`, `falhou`, `maquina_sumiu`, `sem_rascunho`. A lista é `REGRAS_DE_DIVERGENCIA`
  (`src/acoes.js`). A Ação, no `GET /api/mesa` e no `GET /api/mesa/acao/<id>`, e cada item do `historico` levam
  `regra` (`null` nas Divergências de antes e nas outras transições). Sair da Divergência não apaga a regra da Ação.
- **Prazo em executando** (#137, spec-auditoria 2): entrar em executando liga `prazo_ate` pelo `SEM_SINAL_MS` do tipo
  (20 min review, release e Train; 10 min as demais). A cada leitura, a conferência empurra o prazo quando a sessão da
  Ação está trabalhando ou esperando você (`waiting`: só parada, encerrada ou com erro deixam o relógio correr) ou o passo dela no Dev-flow (`passoDaAcao`) trouxe heartbeat diferente do último visto; a
  Ação de antes disso, sem prazo, ganha um. Vencido, o fato `prazo` leva `parou` e a Ação vira Divergência com "parou
  de dar sinal há N min: …". O relógio parado do Dev-flow fora vale aqui também.
- **Alarmes** (#137, `src/alarmes.js`): leitura velha (Fila > 45 min ou passos > 15 min, só Raias com a Medição
  automática), máquina muda (5 min sem leitura boa da Carga), passo sem sinal (o passo de uma Ação nossa com
  `without_heartbeat`) e sessão caída (a sessão de uma Ação ativa em `error`). Rodam no tique de 1 min das Ações, sem
  timer próprio. Cada problema é uma linha da tabela `alarme` (migração 11), uma só aberta por regra e alvo; abrir e
  fechar vão ao log (`alarme.abriu`, `alarme.fechou`). O Aviso `{ status: 'alarme', name, alvo, alarmeId, fechou }` só
  sai com Ação ativa ou Divergência, e o de fechar só se o de abrir saiu. `GET /api/auditoria/alarmes` devolve os
  abertos e os fechados das últimas 24 h; `alarmes.aoAbrirAlarme(fn)` é o gancho do Checkup.
- **Tela de Auditoria** (#138, `src/auditoria.js`, `public/auditoria.js`): `GET /api/auditoria` junta os alarmes (com o
  `nome` da regra), o último Checkup (`checkup: null` até o #139, que passa `checkup: () => ({ em, gatilho, resumo })` ao
  `createAuditoriaRoutes`) e as issues abertas com o rótulo `auditoria`, lidas pelo `gh` do Mac com cache de 3 min
  (`issues: { lista, erro, lidoEm, github }`; sem `gh`, sem login ou sem rede, `erro` diz o motivo e a lista é a última
  boa). O snapshot leva `auditoria.alarmes` (quantos abertos), que acende o ponto do item no menu; o tique dos alarmes
  manda um snapshot quando a conta muda. O Aviso de alarme abre `#/auditoria`.
- **Finanças** (`src/financas.js`, `public/financas.js`, `#/financas`): o painel, no Mac, lê o serviço `financas`
  (`GET <url>/api/proximos-30-dias`, com `Authorization: Bearer <token>` e o service token do Access da Cloudflare em
  `CF-Access-Client-Id` e `CF-Access-Client-Secret`, sem seguir redirecionamento, 15 s de limite) e entrega a Projeção às
  Telas. Config em `config.json` → `financas: { url, token, accessId, accessSecret }` (as quatro, texto; o endereço só
  `http(s)`); sem elas `GET /api/financas` responde `configurado: false` e a tela ensina a ligar. Os segredos nunca vão ao
  log, à resposta nem ao Aviso, e o erro da leitura vira um motivo de uma linha. `GET /api/financas` →
  `{ configurado, projecao, erro, lidoEm, tentouEm }`: cache de 60 s (a falha também vale o minuto), pedidos juntos
  esperam a mesma leitura, e com erro a `projecao` é a última boa. Só o token das Telas (`hasToken`); o do display da
  bancada e o do relógio não valem (a rota não está na lista do display). A tela relê ao abrir e a cada minuto aberta, e
  mostra a seção Compromissos quando a Projeção traz `commitments`. **Avisos:** um tique de 15 min (e um 15 s depois de
  subir) manda por Web Push cada Aviso da Projeção que passou a `active`, uma vez:
  `{ status: 'financas', text, avisoId }`, só o texto do serviço (sem valor) e a etiqueta `financas-<id>`, abrindo
  `#/financas`. Os ids entregues (algum aparelho recebeu) ficam em `financas-avisos.json` (0600, no `PAINEL_DIR`), para
  o reinício não repetir; entrega que falhou, ou sem aparelho inscrito, tenta de novo no tique seguinte. O que a
  Projeção já não traz sai da lista, e leitura com erro não mexe nela. Na primeira vez com a config ligada, os Avisos já
  ativos saem de uma vez: de propósito, porque são justamente os apertos que estão valendo. Um redirecionamento do
  Access (service token recusado) aparece como credencial recusada.
- **Chave de Finanças** (ADR 0009, `src/financas-chave.js`): além do token das Telas, toda rota `/api/financas*` pede o
  cookie `financas` de uma sessão de 15 min; sem ele, `403 { tipo: 'travada' }`. Rotas (todas com o token):
  `GET /api/financas/chave` → `{ destravada, restaMs, endereco, chaves, primeira, podeCadastrar, doMac }`;
  `POST …/desafio { para: 'destravar'|'cadastrar', codigo? }` → as opções do WebAuthn em base64url (desafio de uso
  único, 2 min); `POST …/cadastrar { credencial, codigo? }` (attestation `none`: a chave vem do `authData`, em CBOR,
  convertida de COSE para SPKI) e `POST …/destravar { credencial }` → `Set-Cookie` e `{ restaMs }`; `POST …/travar`;
  `POST …/codigo` (destravada) → `{ url, restaMs }` do link de cadastro no Endereço do painel (10 min, uso único).
  Endereço do pedido: pelo túnel, `https://<tunnel.host>`; no Mac, só `Host: localhost:<porta>`. Chaves em
  `financas-chaves.json` (0600); sessões, desafios e o código só na memória (o cookie guardado como sha256). Com
  `PAINEL_DIR` próprio e sem túnel (painel de teste), a Chave fica desligada: o estado responde `{ destravada: true,
  semChave: true }` e as rotas de Finanças não pedem o cookie.
- **Auditoria, o agente** (#140, `src/auditoria-agente.js`): roda como o Checkup (`query` sem sessão, `tools: []`,
  `dontAsk`, sem disco), no tique de 1 min, quando passou o intervalo dos Ajustes desde a anterior (a primeira, desde
  que o painel ligou). Lê pelo MCP `auditoria` o log, os Checkups, os alarmes, o histórico das Ações e as Investigações
  de Divergência (`investigacoes`, #178) desde a última rodada e as issues abertas com o rótulo `auditoria`; escreve só por `criar_issue` e `comentar_issue`, que o servidor
  roda com o `gh` (args fixos, `execFile`) em gflexdev/painel-claude, com os rótulos `auditoria` e `needs-triage`, no
  máximo 3 escritas por rodada (cobrado no servidor) e comentário só em issue aberta com o rótulo `auditoria`. Cada
  rodada é uma linha da tabela `auditoria` (migração 13) e uma `auditoria.rodou` no log. `GET /api/auditoria` leva
  `agente: { ultima, proxima, rodando }`; o intervalo (1–24 h, padrão 3) e o modelo (Haiku ou Sonnet) ficam em
  `config.json` → `auditoria`, pelo bloco Auditoria dos Ajustes (`GET/POST /api/ajustes/auditoria`; de fora, 403).
- **O registro da Investigação** (#178, spec-investigar-divergencia, 6): cada `propor_saida` é uma linha da tabela
  `investigacao` (migração 15, #176) com a regra da Ação e o custo da sessão até ali (migração 16). Quando o dono sai da
  Divergência (`resolver`, ou `refazer` pela rota e pelo ▶), `banco.registrarSaidaDoDono` grava na linha mais recente
  a saída escolhida, a nota dele, a hora e o custo fechado, e o log ganha `divergencia.investigada` (`acao`, `raia`,
  `sessao`, `regra`, `origem`, `recomendada`, `escolhida`). Sem Investigação, nada. Falha no registro vai ao `onError`
  e não segura a saída. A leitura `investigacoes` da Auditoria traz a última linha de cada Ação proposta ou encerrada
  desde a rodada anterior, com `discordou` (a escolhida diferente da recomendada; a inconclusiva não conta).
- **Sincronia da Raia** (#121, spec 3.4): o estado de cada raia no `GET /api/mesa` leva `sincronia { lidaEm, lendo,
  motivo }`. `lidaEm` é a leitura da Fila; `lendo` só na leitura dela (o tique dos passos não pisca). Com a última
  chamada ao Dev-flow da raia saindo com 3 (Fila, passos, `events`, `whoami`, seja da medição, da conferência ou do
  pedido), o `motivo` é "o Dev-flow não respondeu"; senão, o texto do erro da Fila. A tela conta a idade: até 25 min
  "sincronizado há X", depois ou com `motivo` "desatualizada · motivo". O ▶ com o Dev-flow fora grava a Ação e a
  deixa aguardando ("o Dev-flow não respondeu: a Ação abre quando ele voltar", o fato `devflowFora` de
  `src/acoes.js`); o script que sai com 3 volta a esse aguardando, e a que esperava máquina livre também passa a esperar
  o Dev-flow. A cada minuto as aguardando leem os passos da raia; com o Dev-flow de volta, a que esperava por ele abre
  ou vira Divergência pelo impedimento (um review ou uma Train aberta por fora, ou o rascunho do review, que
  apareceram enquanto ele estava fora). O descarte do registro segue com 409. Com a leitura guardada, a Fila fora não
  troca mais o mapa pela linha "Dev-flow fora do ar": a Sincronia diz desatualizada. No jp falso,
  `JP_FALSO_FORA=<arquivo>` liga o Dev-flow fora só enquanto o arquivo existir.
- **Quedas e recuperação** (#122): ao subir, depois do `motor.semear()`, o `recuperar()` de `src/mesa-acoes.js`
  religa (`motor.religar`, o resume sem mandar nada) a Ação executando com a sessão aberta no banco; a sem sessão (ou
  o script que a queda cortou) passa a confirmando, e a conferência decide; a aguardando volta para a fila; a
  confirmando segue com o prazo. Com o servidor no ar, o tique religa a sessão Desligada de uma Ação executando. Se a
  máquina não responde, a Ação fica aguardando ("a máquina X não responde"), tenta religar a cada minuto e, 15 min
  assim (`SUMIDA_MS`), vira Divergência (fato `maquinaSumiu`). A sessão encerrada nesse meio-tempo, ou recusada pela
  garantia do plano, vira Divergência com esse motivo. Nunca abre sessão em outra máquina.
- **Rotas da Ação**: `GET /api/mesa/acao/<id>` (o esperado, o que o Dev-flow mostra, quem, como, o contexto, o
  histórico e as Ações ligadas), `POST /api/mesa/acao/<id>/refazer {aparelho?}` (só da Divergência: a Ação nova com
  `refeita_de`, que volta na resposta mesmo se não abrir) e `POST /api/mesa/acao/<id>/resolver {nota}` (só da
  Divergência; a nota vazia dá 400, até 1000 letras). Ambas pedem o Ajuste Abrir sessões. As duas saídas encerram a
  Investigação aberta da Divergência, mesmo no meio de um turno (#177); a sessão da Ação refeita recebe, logo depois
  do comando, a causa e a evidência da última recomendação dela (`propor_saida`), numa mensagem à parte: depois do
  comando do `jp`, o texto viraria argumento da skill.
- **Histórico da Raia** (#127): `GET /api/mesa/acoes?raia=` devolve `{ andamento }`; com `ate` (a hora em ms, ou o
  `proximo` da página anterior, `<ms>:<id>`), também `{ historico, proximo }`: as Ações encerradas antes do cursor,
  20 por vez, cada uma com `encerradaEm` (o último evento). Raia fora da Mesa ou `ate` torto: 400. Pede o Ajuste
  Abrir sessões.
- **`PAINEL_MESA_MODELO`** (opus, sonnet ou haiku) troca o modelo das sessões da Mesa; a prova com sessões reais usa
  haiku. `node scripts/mesa-teste.mjs --home-real` sobe o painel de teste com o HOME de verdade, para as sessões
  abrirem; o clone falso leva um `CLAUDE.md` que manda a sessão só responder.

## Ajustes (grupo 2)

`config.json` ganha `features: { chat, launch, closeRemove, machines }`, todos `false` por padrão. O servidor lê na partida
e muda só por `POST /api/settings`, que pede o token no cabeçalho **e** que o pedido venha do próprio Mac
(`isLocalHook`: 127.0.0.1 sem cabeçalhos de proxy). O que chega pelo Túnel ou pela rede é recusado,
mesmo com o token. Com o ajuste desligado, a rota dele responde 403 "desligado nos Ajustes" e o botão some.

## Mensagens para a sessão

Um mecanismo só, documentado: um hook com `asyncRewake` (code.claude.com/docs/en/hooks, "Run hooks in the
background"). `hooks/esperar-mensagem.sh` roda em segundo plano em SessionStart e Stop e faz `POST /chat/wait`.

- **Ajuste desligado:** o servidor responde 204 na hora e o hook sai com 0. Nada fica pendurado.
- **Ajuste ligado:** a conexão fica aberta até chegar uma mensagem. Aí o servidor responde 200 com o texto, o hook
  o escreve no stderr e sai com 2, e o Claude Code acorda a sessão com ele como lembrete do sistema, mesmo parada.
  Sessão no meio do turno: a mensagem entra na fila (até 5) e sai no próximo Stop.
- **Ligar ou desligar:** desligar solta todos os hooks pendurados (204) e descarta a fila. Ligar vale para cada
  sessão a partir do próximo Stop ou SessionStart dela, que é quando o hook roda de novo; por isso o hook fica
  sempre instalado, e não é preciso rodar o instalador de novo.
- **Painel fora do ar:** o hook tenta de novo 12 vezes, de 5 em 5 s (um reinício do serviço), e desiste.
- O Claude Code encerra o hook depois de 12 h (`timeout` do `settings.json`); a sessão volta a ouvir no próximo
  Stop.

O texto que o Claude lê diz que a mensagem foi digitada pelo usuário no Painel Claude, fora daquela janela, e que
não vale como resposta a pedido de permissão. Não há outro caminho de entrega (o painel não usa o socket de
mensagens entre sessões nem lê arquivos internos do Claude Code).

## Motor de sessões (Nova demanda)

- **Abrir:** Nova demanda cria a demanda e abre a sessão pelo Agent SDK (`query()` com fila de entrada), com o
  `claude` instalado (`pathToClaudeCodeExecutable`), na pasta do projeto, sem worktree (modo Livre). O id da
  sessão é escolhido antes (`sessionId`), então ela entra no store e no banco antes do processo.
- **Perfil do painel** ([ADR 0016](adr/0016-perfil-do-painel-e-roteiros-colados.md), `src/perfil-painel.js`): a
  sessão não lê a configuração do usuário da Máquina. `settingSources: ['project']` deixa de fora o
  `~/.claude/settings.json` (hooks, plugins, regras de permissão, `env`), o `CLAUDE.md` global e as skills soltas.
  O `CLAUDE.md` do repositório continua. Nas `settings` da linha de comando, o `enabledPlugins` liga só os plugins
  da lista que estão instalados na Máquina, e o modo de permissão é `auto`. `ENABLE_CLAUDEAI_MCP_SERVERS=false` e
  `CLAUDE_CODE_DISABLE_AUTO_MEMORY=1` tiram os conectores do claude.ai e a memória automática. Só `LOG_JOB_URL` e
  `LOG_JOB_API_KEY` vêm do `env` do settings.json da Máquina, para o log-job enviar. No Mac o motor lê o arquivo.
  Numa Máquina remota o comando do ssh os lê lá com o `jq`, e o valor não passa pela linha do ssh. Plugin da lista
  que não vem no init (comparado pelo `source`, a chave instalada) vira aviso no Detalhe, e a sessão segue. As
  sessões abertas à mão em cada Máquina não mudam.
- **Só pelo plano:** o ambiente do processo nasce de uma cópia do `process.env` sem as variáveis de
  `VARIAVEIS_PROIBIDAS` (`src/ambiente.js`): `ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN`,
  `CLAUDE_CODE_OAUTH_TOKEN`, `AWS_BEARER_TOKEN_BEDROCK`, `ANTHROPIC_BASE_URL`, os `CLAUDE_CODE_USE_*`
  (Bedrock, Vertex, Foundry e afins), `ANTHROPIC_PROFILE`, `ANTHROPIC_IDENTITY_TOKEN*`,
  `ANTHROPIC_FEDERATION_RULE_ID`, `ANTHROPIC_UNIX_SOCKET` e os descritores `*_FILE_DESCRIPTOR`. Antes do primeiro
  pedido o motor confere o `accountInfo()` e recusa a sessão, fechando-a e mostrando o motivo, se houver chave de
  API (`apiKeySource` diferente de `none`), provedor diferente de `firstParty` ou `tokenSource` presente e
  diferente de `claude.ai` (o login do plano vem sem `tokenSource`). Se o `accountInfo()` não responde no prazo
  (30 s no Mac, 90 s numa VPS, onde o `claude` sobe pelo ssh e a máquina pode estar carregada), a sessão não abre
  e o motivo diz que o `claude` demorou; na retomada ela fica Desligada, e só a recusa pelo plano a encerra.
- **Num Mac remoto** ([ADR 0011](adr/0011-mac-como-maquina-remota.md)): o comando do ssh põe `$HOME/.local/bin`,
  `/opt/homebrew/bin` e `/usr/local/bin` no PATH e carrega o `~/.nvm/nvm.sh` antes do `claude`; o token do plano
  vem do `~/.zshenv` de lá. Nas duas, antes do `cd`, vem a leitura do log-job (`LOG_JOB_DA_MAQUINA`).
- **Limites conhecidos:** `ANTHROPIC_AUTH_TOKEN` e `ANTHROPIC_BASE_URL` recolocados pelo bloco `env` de um
  `settings.json` não aparecem no `accountInfo` (conferido com o `claude` real). O do usuário o Perfil deixa de fora,
  e o `.claude/settings.json` do projeto continua valendo. A defesa é a limpeza do ambiente.
- **Estado:** cada mensagem do stream vira o evento de hook equivalente (`SessionStart`, `UserPromptSubmit`,
  `PreToolUse`, `PostToolUse`, `Stop`, `StopFailure`, `PermissionRequest`), com `cwd` e `transcript_path`. Os
  hooks do painel saem na hora com `PAINEL_MOTOR=1`, e o servidor ignora `/hook`, `/permission` e `/chat/wait`
  dos ids do motor: a sessão conta uma vez. `PAINEL_MOTOR` herda para os processos filhos (qualquer valor não
  vazio cala os hooks): um `claude` aberto de dentro de uma sessão do motor, como um `claude -p` no Bash, também
  fica invisível ao painel.
- **Aprovar e perguntar:** o `canUseTool` cai nos mesmos cartões (`src/permissions.js`), sem tempo-limite. Negar
  manda a mensagem que o SDK exige; pedido sem resposta (sinal abortado, sessão encerrada) vira negado.
- **Mensagem, Interromper, Encerrar:** a mensagem entra na fila (no turno em andamento ou no seguinte), com
  `uuid`. Interromper para o turno; o que estava na fila vai no turno seguinte (o SDK não descarta) e a conversa
  ganha um aviso com a contagem. Esse aviso depende do `uuid` na mensagem: o SDK só lista em `still_queued` as que
  têm um. Encerrar fecha o processo, nega o pedido pendente e marca `encerrada_em`.
- **Erros das rotas:** o motor lança erros com `code`; `encerrada` (o usuário encerrou durante a abertura ou a
  retomada) vira 409 e `nao-encontrada` vira 404; o resto é 502 com a mensagem curta.
- **Desligada:** sessão do banco sem `encerrada_em` e sem processo (o painel reiniciou ou o `claude` caiu). Ao
  subir, o servidor põe cada uma no store assim, imune à limpeza das 12 h; a próxima mensagem retoma com `resume`
  e o mesmo id, uma retomada por vez.
- **Falha do banco ou do SDK:** `src/ligar-motor.js` registra o erro e desliga só o motor (`MOTOR_DESLIGADO`:
  nenhuma sessão é dele, Nova demanda dá 502). O servidor sobe e o painel segue mostrando as sessões de terminal.
- **Medição:** o `total_cost_usd` e o `modelUsage` do `result` são acumulados na sessão; o banco grava o acumulado
  e a diferença por turno, e por modelo em `turno_modelo`. Diferença negativa (um `/clear`) conta como zeragem.
  Cada turno grava também o modo da sessão no fim dele (`turno.modo`).
- **Modos de leitura (Investigação e Análise):** só nessas sessões o `query` ganha `hooks` e `mcpServers`; o Livre
  abre como antes. O hook `PreToolUse` (`src/trava-motor.js`) lê o modo do banco a cada chamada, inclusive dentro
  dos subagentes, e pergunta à `classificar` (`src/trava-leitura.js`, pura): `passa` não decide nada (`{}`: regras
  do settings do projeto, modo auto do Perfil e `AskUserQuestion` seguem como sempre), `recusa` nega com o motivo e anota "Recusado
  pela trava" na conversa, `pergunta` devolve `ask`, que chega ao `canUseTool` mesmo no modo auto (variante A da
  verificação, no Mac e na VPS): o cartão Permitir/Negar mostra o motivo. Recusados: `Write`, `Edit`,
  `NotebookEdit`, `EnterWorktree` e `Agent` com `isolation`. Se o modo da sessão não for `livre` nem de leitura, o
  hook falha fechado (nega com "modo da sessão desconhecido; a trava recusa"). `SubagentHandback` (o subagente
  devolvendo o resultado) passa. O Bash passa só com a lista de leitura (um léxico
  próprio: aspas, `\`, `$`, crases, parênteses, chaves, `#`, `&` e redireção que não seja `>/dev/null`, `2>/dev/null`
  ou `2>&1` perguntam; palavra entre aspas colada ao `>`, como `"2">/dev/null`, nunca vale como fd, e dígito solto
  antes de `<`, como `2<f`, também pergunta), o `find` confere as opções mesmo depois de `--` (só o `rg` para no
  `--`), e o `ssh` passa se o comando remoto passar. O `PreSkillShellCommand` (os `` !`…` `` das
  skills) recusa o que não passa, porque não tem cartão. Os matchers têm `timeout` de 60 s (o cartão espera no `canUseTool`, não no hook) e `onFailure: 'block'`.
- **Ferramentas do painel:** um servidor `createSdkMcpServer({ name: 'painel' })` por sessão de leitura
  (`src/ferramentas-painel.js`): `mcp__painel__entregar({ tipo, texto })` grava a entrega na demanda (na Análise da
  ficha, #248, `{ tipo: 'ficha', blocos: [{ chave, texto }], notou? }`, conferido por `propostaDaFicha`) e
  `mcp__painel__propor_modo({ modo, motivo })` guarda a proposta em `sessao.proposta_*`. O hook as libera sem cartão.
  A filha não as recebe: tem só a `mcp__painel__relatar({ feito, falta })` (#244, com `allowedTools`), que guarda na
  memória do motor o relato do turno (vale o último). No `result` de cada turno da filha, depois do push, o motor manda
  à principal pelo `enviar` (a Desligada retoma; a encerrada não recebe) o recado de `recadoDaFilha` (`src/filha.js`):
  o título, o relato, a branch e o commit (ou o push que falhou, ou "Sem branch" sem worktree). Turno sem relato manda
  "terminou sem relato" com o fim da resposta (o `result`, ou o último texto dela no result de erro), até 600
  caracteres. O turno interrompido pelo dono não acorda a principal, e o relato dele, como o de um turno que caiu, não
  vale para o seguinte. A queda no meio do turno (sem `result`) não acorda ninguém. A **principal** de uma Demanda (em todo modo; no Livre, só ela, com `allowedTools`) recebe
  `mcp__painel__abrir_filha({ titulo, pedido, repositorio, modo, porque, ticket? })` (#243, `src/filha.js` valida): a
  chamada põe o cartão de Máquina na memória do motor (a principal fica "esperando você") e só volta com a resposta do
  dono pela `POST /api/sessions/:id/filha`, ou quando a principal é encerrada, desligada ou interrompida. Um cartão por
  vez. A filha abre na mesma Demanda, com o modelo e a vigia da principal, na Família dela, num worktree próprio no
  Livre (`painel/<título>-<N do Ticket>-<id>`). O tempo da chamada não tem limite: o padrão do SDK para as
  ferramentas de MCP não corta.
- **Instrução do modo:** vai como prefixo do primeiro pedido, entre `[Instrução do modo X]` e `[Fim da instrução]`,
  e na troca como "Modo agora: X." mais a instrução. A conversa separa o prefixo num item recolhível.
- **Roteiro da principal** (ADR 0016, #242): a sessão de uma Demanda leva no primeiro pedido, depois da instrução do
  modo, o texto de `src/roteiros.js` entre `[Roteiro da Sessão principal]` e `[Fim do roteiro]`; a conversa o mostra
  num item próprio, como a instrução. A sessão de uma Ação e a filha antiga (`parentId`) não levam. A Sessão filha
  (`principalId`) leva no lugar o `ROTEIRO_DA_FILHA` (#244): fazer o pedido e relatar pela `relatar` ao fim de cada
  turno.
- **Análise da ficha** (#248): `POST /api/projetos/:nome/analise` abre a Demanda (`demanda.ficha = 'projeto'`) no modo
  Análise com o Roteiro da Análise da ficha e conclui a anterior ainda aberta; o modo não troca (`FICA_NA_ANALISE`). A
  proposta fica em `entrega.ficha` (migração 23) e o dono a responde Bloco a Bloco por
  `POST /api/projetos/:nome/ficha/proposta { entrega, chave, resposta: aceitar|descartar, texto? }`, que salva o
  Bloco aceito na Ficha (com o teto) e marca a entrega respondida quando todo Bloco proposto tem resposta. O
  `GET /api/projetos/:nome` traz a Análise mais nova em `analise`.
- **Análise da ficha do cliente** (#249): `POST /api/clientes/:nome/analise` abre a mesma Demanda para a Ficha do
  cliente (`demanda.ficha = 'cliente'`, `demanda.cliente` na migração 26, `demanda.projeto` vazio), na pasta do primeiro
  projeto do Cliente com pasta no Mac; o pedido lista a pasta e os repositórios de cada projeto dele, e o
  `ROTEIRO_DA_ANALISE_DO_CLIENTE` diz os cinco Blocos. A sessão recebe só a Ficha do cliente no system prompt. Nenhum
  projeto com pasta no Mac dá 409. A resposta é `POST /api/clientes/:nome/ficha/proposta`, com o mesmo corpo e as
  mesmas regras da do projeto; o `GET /api/clientes/:nome` traz a Análise mais nova em `analise`. Renomear o Cliente
  leva `demanda.cliente` junto.
- **Trocar, passar para Livre e concluir:** `trocarModo` grava o modo (a trava muda na hora) e manda a instrução
  pelo `enviar`; `passarParaLivre` abre a sessão Livre (herda a mãe e a vigia) e só então encerra a de leitura e, se a
  entrega foi anexada, a marca como respondida; um segundo
  Passar para Livre da mesma sessão enquanto o primeiro corre dá 409 (`em-andamento`). `trocarModo` só grava o modo
  novo depois de a sessão estar viva: uma retomada que falha mantém o modo antigo. `concluir` grava
  `demanda.concluida_em`, responde a entrega mais nova e encerra cada sessão viva por conta própria. O estado da
  demanda (`estadoDaDemanda`, `src/demandas.js`) vem do banco e do store, e sobrevive a reiniciar o painel.

## Fechar e apagar sessões de fora

- `claude stop <id>` e `claude rm <id>`, só para sessões listadas como `kind: "background"` pelo
  `claude agents --json` (ou abertas pelo painel antes do motor). O painel nunca manda sinal a processo nenhum,
  então sessões do app e do terminal não são fechadas por ele. `rm` apaga também o worktree da sessão.

## Uso do plano

Três fontes; vale o dado mais novo. Tudo fica em `~/.config/painel-claude/uso.json`, com `source`.

1. **`/usage` pelo `claude` do Mac** (`src/usage-probe.js`, `source: "cli"`), a principal. O servidor roda
   `claude -p "/usage" --output-format stream-json --verbose --no-session-persistence --strict-mcp-config
   --settings '{"disableAllHooks":true}'` numa pasta própria (`~/.config/painel-claude/sonda-uso`) e lê
   `usage_report.rate_limits.limits` (documentado em code.claude.com/docs/en/agent-sdk/typescript, marcado como
   experimental): `weekly_all` vira `sevenDay`, janela de sessão vira `fiveHour` e os limites por modelo vão em
   `scoped`. Custa 0 tokens. A cada 5 min com sessão rodando e 30 min parado, com espera dobrando a cada falha
   (até 1 h). O caminho do `claude` vem de `claudeBin` no `config.json`, gravado pelo instalador, ou dos lugares de
   sempre (`~/.local/bin`, Homebrew). Os hooks ficam desligados na consulta, então ela não aparece no painel.
   Depende do **login do `claude` do terminal** (não do app desktop): deslogado, o `/usage` do `-p` responde só o
   custo da sessão ("Total cost: …"), sem limites. Nesse caso a sonda confere `claude auth status` e o motivo vai
   em `probeIssue` ("o claude do terminal está deslogado; rode `claude auth login` no Mac"); a mesma falha seguida
   só entra uma vez no log. Os limites por modelo só vêm daqui: mais velhos que 2 h (`SCOPED_FRESH_MS`), o servidor
   manda `scoped: []` e `scopedStale: true`, para o relógio e o mostrador não mostrarem um número de dias atrás
   como se fosse de agora; o monitor diz "sem dado novo desde …" com o motivo.
2. **Status line** (`source: "statusline"`): o Claude Code manda `rate_limits` à status line nas sessões de
   terminal, e o painel recebe em `POST /usage`. Atualiza na hora.
3. **App do Claude** (`source: "app"`): `plan-usage-history.json`, poucas amostras por dia (veja acima).

O painel não usa o token OAuth do Keychain, cookies nem o endpoint `api/oauth/usage`: os termos do Claude Code
proíbem coletar ou intermediar as credenciais da assinatura (code.claude.com/docs/en/legal-and-compliance).

## Sessões de outra máquina (VPS ou outro Mac)

Os hooks de lá **empurram** os eventos para o Mac pelo Túnel da Cloudflare: vão ao Endereço do painel
(`https://painel.gflex.dev/remote/*`, [ADR 0004](adr/0004-acesso-de-fora-pelo-tunel-da-cloudflare.md)) com a Chave
de aparelho da máquina (`scripts/chave-aparelho.sh vps-dev` ou `macbook`; o arquivo fica em
`~/.config/painel-claude/chaves/<nome>.env` no Mac do painel). O estado, a espera de permissão e a API já estão no
Mac. Do lado de lá bastam `sh`, `curl` e `jq`, sem serviço novo nem porta aberta; os scripts são de `sh` sem GNU, então
servem também a um Mac remoto (bash 3.2, `sed`/`date`/`find` BSD; [ADR 0011](adr/0011-mac-como-maquina-remota.md)).

O transcript fica na VPS. Quando o painel quer o resumo, o hook manda em segundo plano o fim do arquivo (768 KB),
e o Mac interpreta.

Segurança da entrada `/remote/*`:

- só pela porta do Túnel, depois de o Access aceitar a Chave de aparelho da máquina e de o painel conferir o JWT
  dele; o que chega por outro caminho (LAN, loopback) é recusado (403);
- pede o **token da máquina**, separado do token das telas e comparado em tempo constante (401 se errar);
- a origem sai do token, não do evento. Uma máquina não mexe em sessão do Mac nem de outra máquina (409);
- limita o corpo: 4 MB por evento e 1 MB de transcript (413 acima disso).

O hook de lá nunca segura o Claude. O de evento só grava o evento numa fila local (`~/.config/painel-claude/fila/`)
e sai na hora, com 0; o `enviar-fila.sh` manda em segundo plano, um por vez e na ordem (até 2 s cada; pelo Túnel,
cada envio leva ~0,7 s por causa do TLS). Evento que não foi aceito é descartado. O de permissão esvazia a fila
antes (até 3 s), para o `PreToolUse` não chegar depois do pedido, e segue a mesma regra do Mac: vale quem responder
primeiro. Sem o Mac, ele desiste logo. Ele não segura uma conexão por até 590 s, porque a Cloudflare corta uma
resposta que fica ~125 s sem dado: registra o pedido em `POST /remote/permission/start` e
pergunta em `GET /remote/permission/:id?wait=55` (200 = a saída do hook, 204 = ainda esperando, 410 = acabou sem
decisão). Se a máquina para de perguntar por 90 s (o diálogo de lá foi respondido), o pedido sai da tela.

Instalar, do Mac (precisa de um alias SSH, aqui `vps-dev`, no `~/.ssh/config`, do túnel ligado e da Chave da
máquina):

```bash
npm run install-vps -- vps-dev --nome vps-dev
```

O que muda:

- **no Mac:** `~/.config/painel-claude/config.json` ganha `remotes.<nome>`, com o token da máquina;
- **na máquina:** os scripts vão para `~/.local/share/painel-claude/hooks/`, e o token e a Chave de aparelho vão
  para `~/.config/painel-claude/` (modo 600). O token passa só pela entrada do ssh, nunca aparece em tela. Os hooks
  entram em `~/.claude/settings.json`, com backup ao lado.

Para desfazer: `npm run uninstall-vps -- vps-dev --nome vps-dev`.

Um Mac remoto (alias `macbook` no `~/.ssh/config` do Mac do painel, Chave `macbook` guardada) entra do mesmo jeito,
com o mesmo nome nos dois comandos (a Escolha da máquina junta a sessão e a Carga pelo nome):

```bash
node scripts/vps.js install macbook --nome macbook
```

```bash
npm run maquina -- add macbook --nome macbook
```

Se esse Mac já foi o Mac do painel, tire dele os hooks locais e o serviço antes (`npm run uninstall-mac`, lá), senão
as sessões de lá vão também ao painel antigo.

Limites:

- O resumo das sessões remotas fica só na memória. Depois de reiniciar o servidor, volta no próximo evento.

## Carga das Máquinas

O medidor no topo tem uma barra por **Máquina** (o Mac do painel primeiro, com o nome do `nomeLocal` do
`config.json`, "Mac" sem ele; depois a lista `maquinas`, na ordem) e o número que puxou a pior. Um toque abre o modal: a Máquina pior aberta (processador, memória e disco, a
última hora, o que pesa agora e o que dá para limpar) e as outras numa linha cada. No celular vira folha de baixo.
A decisão de ler por SSH, sem nada instalado nas VPSs, está no [ADR 0003](adr/0003-carga-lida-pelo-mac-por-ssh.md).

- **Leitura**: o Mac a cada 10 s (`sysctl`, `memory_pressure`, `df`) e cada VPS a cada 30 s (`/proc/loadavg`,
  `/proc/meminfo`, `df`, `docker ps`). Um Mac remoto (`so: "darwin"` na lista, `tipo` `mac-remoto`) usa os scripts
  do Mac a cada 30 s, cada um em `/bin/sh -c` com o Homebrew e o `~/.local/bin` no PATH (o shell de login de lá é o
  zsh; [ADR 0011](adr/0011-mac-como-maquina-remota.md)). As remotas vão pelo `ssh` com `ControlMaster` (o socket fica em `~/.config/painel-claude/ssh`)
  e `ClearAllForwardings` (os túneis do alias não brigam). O que pesa (`ps`, `docker stats`) só é lido com o modal
  aberto; o que dá para limpar (`docker system df`, que passa de um minuto no Mac) roda em segundo plano e vale 10 min.
- **Sistema e chip** (o subtítulo da Máquina, "Ubuntu 24.04, AMD EPYC 7763, 4 núcleos"): lidos uma vez por conexão,
  na primeira leitura boa depois de subir ou de uma que falhou. No Mac `sw_vers -productVersion` e
  `sysctl -n machdep.cpu.brand_string`; nas VPSs o `PRETTY_NAME` do `/etc/os-release` e o `model name` do
  `/proc/cpuinfo` (VPS ARM não tem: o chip sai). Vão no resumo como `sistema` e `chip`, `null` quando não vieram.
  Falhar aqui não deixa a Máquina sem leitura nem mostra "desconhecido": só some do subtítulo.
- **Níveis** (`src/carga-nivel.js`): processador = carga de 1 min ÷ núcleos, alta ≥ 1,5× e crítica ≥ 3×; memória
  pela pressão do macOS no Mac e pela % disponível nas VPSs (alta < 15%, crítica < 5%); disco alta com menos de 15%
  ou de 20 GB livres e crítica com menos de 5% ou de 5 GB. A Máquina vale a pior das três. Sem leitura nova por
  três rodadas, vira **sem leitura**, que no medidor pesa como alta.
- **Ações** (ajuste "Agir nas máquinas", `machines`): limpar disco (cache do npm no Mac e num Mac remoto, lá com o
  node do nvm; Docker sem volumes no Mac e nas VPSs; journal e cache do apt nas VPSs com root ou `sudo -n`), encerrar um app ou programa **seu** no Mac (só
  `SIGTERM`; depois de 5 s diz quantos continuam abertos, nunca força) e reiniciar container nas VPSs
  (`docker restart`). O cliente manda só ação, Máquina e o id de um item da última leitura; o servidor monta o
  comando de uma lista fixa. Claude Code, o app do Claude, o próprio painel e o que é do sistema não têm botão.

Lista de Máquinas (o Mac entra sempre):

```bash
npm run maquina -- add vps-openclaw
```

```bash
npm run maquina -- list
```

```bash
npm run maquina -- remove vps-openclaw
```

`add` testa o SSH do jeito do painel (sem senha, sem túneis), grava o sistema dela (`so: "darwin"` num Mac, pelo
`uname -s`) e recusa se não conectar; `--nome` muda o nome que aparece no painel. Os dois reiniciam o serviço.

## Relógio Garmin (Forerunner 165)

O app do relógio fica em `relogio/` (passo a passo em [relogio/README.md](../relogio/README.md)). Ele pede
`GET /api/watch` pelo celular (Garmin Connect → Access da Cloudflare, com a Chave de aparelho do relógio → Túnel) a
cada 10 s com o app aberto.

- **A lista** (`src/watch.js`): só as sessões **em movimento** (rodando, esperando você, erro, terminou não visto),
  não arquivadas nem sem sinal, até 8, na ordem da grade. Leva o que o mostrador redondo mostra, e nada além:
  - em cada sessão: `id`, `name` (até 48 caracteres), `project`, `status` (`waiting` | `error` | `done` |
    `working`, sendo `done` o terminou ainda não visto) e `age` (segundos na Situação); quando houver, `machine`,
    `activity`, `context` (tokens), `model`, `turns`, `open` (segundos desde que foi aberta), `ask`
    (`{ kind, tool?, count }`: o tipo do pedido e o **nome** da ferramenta) e `watched: true` (a **Sessão
    vigiada**);
  - `total` e `counts` (`waiting`, `working`, `done`, `error`): todas em movimento, não só as 8;
  - `usage`: `fiveHour` e `sevenDay` (`{ percent, resetsIn }`, em segundos) e até 2 limites por modelo.
  Nunca vai o comando, o pedido, o detalhe do tile nem trecho de resposta. O `tool` da grade é a descrição pronta
  ("Bash: npm test") e leva o comando, por isso a grade passou a mandar também o `toolName`, e o relógio só recebe
  esse. Com 8 sessões a resposta tem uns 2 kB, longe dos ~27 kB que o 165 aceita.
- **O token do relógio** (ADR 0002): fica em `config.json` como `watch.token` (32 bytes, modo 600), separado do
  token das Telas. Vale só em `/api/watch` e em `POST /api/sessions/:id/watch` e `/unwatch`, sempre só no
  cabeçalho (a conferência é uma só, `watchOrScreenToken` em `src/watch.js`); nas outras rotas o servidor confere
  só o das Telas, então ele recebe 401. O token das Telas também lê a lista. `node scripts/relogio.js token` gera e
  `node scripts/relogio.js revogar` apaga; os dois reiniciam o serviço, porque o token é lido no início.
- **Na build**: `relogio/scripts/build.sh` chama `node scripts/relogio.js segredos`, que grava o endereço (o
  Endereço do painel, `tunnel.host` do config.json, ou `PAINEL_URL`), o token e a Chave de aparelho em
  `relogio/gerado/Segredos.mc`, fora do git. O
  token nunca aparece na tela. Não são *properties*, porque o simulador guarda as da primeira execução.
- **Vigiar pelo relógio**: no detalhe de uma sessão, o START chama `watch` ou `unwatch` e o relógio vibra curto
  quando o painel confirma. A marca de vigiada (o ◉, desenhado, porque as fontes do relógio não têm o caractere)
  aparece no fim do nome nas linhas da lista, embaixo à direita dos Clawds da órbita e na última linha do detalhe.
  Uma lista pedida antes da confirmação ainda chega sem a mudança; o relógio mantém a confirmada até a próxima.

## Woodpecker da Mesa

O token do Woodpecker (spec da Mesa com Ações, 3.7) fica em `config.json` como `woodpecker: { host, token }` (modo
600). Só o Mac grava, pelo bloco Woodpecker dos Ajustes (`POST /api/ajustes/woodpecker`; de fora, 403), e nada o
devolve: o GET dá `{ host, configurado }`, e o log só diz o host. O host é só `https://`, sem caminho. O cliente
(`src/woodpecker.js`) só manda o `Authorization` ao host gravado: a execução de outra origem é recusada e o pedido não
segue redirecionamento. Tempo-limite de 10 s; o 401 vira "o token do Woodpecker venceu; troque nos Ajustes". Para
conferir à mão sem token real: `node test/fixtures/woodpecker-falso.mjs <token>` e o painel de teste com
`NODE_EXTRA_CA_CERTS=<certificado> JP_FALSO_CI=<origem>`.

## Avisos (Web Push)

O **Aviso** (veja o [GLOSSARY.md](../GLOSSARY.md)) sai do painel como Web Push para cada aparelho que deu licença, e
o Garmin Connect o repete no relógio (ADR 0001). Tudo com `node:crypto`, sem dependência nova:

- **`src/webpush.js`** (puro): chaves VAPID P-256, o JWT VAPID com ES256 (RFC 8292, `aud` = origem do serviço de
  push, `exp` em 12 h, `sub` = contato do painel) e a criptografia do payload para o aparelho (RFC 8291, conteúdo
  `aes128gcm` da RFC 8188, um registro de 4096 bytes). Os testes conferem byte a byte o exemplo da RFC 8291 e
  verificam o JWT com a chave pública.
- **Chaves VAPID**: geradas na primeira partida e guardadas em `config.json` como `vapid: { publicKey, privateKey }`
  (modo 600). `vapid.subject` troca o contato que vai no JWT (padrão: o endereço do repositório). Trocar as chaves
  invalida as inscrições: cada aparelho pede a licença de novo.
- **Inscrições** (`src/push.js`): ficam em `aparelhos.json` (modo 600), até 20, sem duplicar o endpoint. Só aceita
  endpoint `https` dos serviços de push dos navegadores (`fcm.googleapis.com`, `*.push.services.mozilla.com`,
  `*.notify.windows.com`, `*.push.apple.com`), para o painel não fazer POST a qualquer endereço.
- **Envio**: o mesmo Aviso vai a todos os aparelhos, com `Urgency: high` e `TTL: 600`. Resposta 404 ou 410 apaga a
  inscrição (app desinstalado, licença retirada). Outros erros vão para o log só com o host do serviço e o motivo,
  nunca o conteúdo do Aviso nem o endpoint (que é um segredo do aparelho). `push.notify(aviso)` manda sem esperar,
  para a ingestão de eventos não parar; `push.send(aviso)` devolve `{ sent, removed, failed, devices }`.
- **Payload** (JSON, até ~3,9 kB): `{ status, name?, project?, machine?, sessionId?, pedido? }`, com `status` = `done` |
  `error` | `waiting` | `background` | `test`. `pedido` só vem em `waiting` e é só o tipo (`comando`, `permissao`,
  `plano` ou `pergunta`), para o título dizer o que ela quer. O Aviso da Vigia vira payload em `pushAviso`, campo a campo
  (`situation` → `status`, `id` → `sessionId`), para nada além disso ir ao aparelho. Nunca o comando, o prompt, o
  detalhe do tile nem trecho de resposta, porque aparece na tela bloqueada e no relógio. O teste
  `test/avisos.test.js` passa eventos de hook pelo store, pela Vigia e pelo envio até dois aparelhos falsos, que
  abrem o que chegou com a própria chave, e confere esse conteúdo.
- **Service worker** (`public/sw.js`, registrado como módulo): no `push`, mostra a notificação ("nome terminou",
  "nome espera você: quer rodar um comando", com o projeto e a máquina embaixo) com a etiqueta `sessao-<id>`, para o Aviso novo da mesma sessão substituir o
  anterior e vibrar de novo. `public/aviso.js` (puro) monta o Aviso e, pela Situação do `status` do payload
  (`aparenciaDoAviso` em `public/aparencia.js`; segundo plano conta como rodando), escolhe o ícone (o Clawd da
  Situação, 192 px), o badge (o CB em branco da barra do Android) e a imagem ao expandir (a arte da Situação). O
  Aviso de teste leva o ícone do app, sem arte. Ícones e badge ficam em `public/pesados/avisos/`, guardados pelo
  service worker com os outros pesados. O toque abre o painel (ou foca o que já está aberto) no detalhe da sessão,
  pelo `#sessao=<id>`.
- **Ajustes → Neste aparelho** (`public/push-settings.js`): a linha "Avisos neste aparelho" mostra o estado
  (recebendo, desligado, bloqueado, sem suporte), pede a licença com um toque, inscreve o aparelho e manda o Aviso
  de teste. Vale por aparelho, por isso funciona também no celular (as chaves de cima continuam só do Mac). Ao abrir
  o painel com a licença dada, ele se reinscreve em silêncio, caso o servidor tenha apagado a inscrição ou o
  navegador a tenha trocado.

## Instalar como app (PWA)

O painel tem manifest, ícones (192, 512 e maskable), ícone da Apple e um service worker. O service worker não
guarda estado: mostra a tela "Sem conexão com o Mac" quando o Mac não responde e recebe os Avisos (veja acima). O Android e o iPhone só
instalam como app uma página em HTTPS, por isso o Endereço do painel pelo Túnel. No próprio Mac, `http://127.0.0.1` já conta
como seguro.

Os ícones saem de `scripts/gerar-icones.js`: os do app a partir do CB (`public/marca.js`) e os dos Avisos a partir
do Clawd de estrelas (`scripts/icones-aviso.js`, com o desenho de `public/clawd-estrelas.js` e a cor e a pose de
`public/aparencia.js`). Rode depois de mudar o CB, o Clawd ou as cores, e faça commit dos PNGs:

```bash
node scripts/gerar-icones.js
```

## O Clawd

Toda Sessão aparece com um personagem só, o Clawd de estrelas (ADR 0005), em Quadros, detalhe e Mapa.
`public/aparencia.js` dá a Situação, a cor e a pose de cada Sessão; `public/clawd-estrelas.js` desenha o Clawd com
essa aparência. Não há escolha de estilo: os cinco estilos de antes e o seletor saíram no 0.5.0, e o painel apaga do
aparelho a preferência antiga (`painel-claude-agente`) ao abrir.

## Quadros, grade e mapa

Por aparelho (`localStorage`): o modo (`painel-claude-modo`), o menu aberto ou fechado (`painel-claude-menu`), as
agendadas à vista, os quadros recolhidos e fixados, as famílias abertas, o nível do mapa e a largura do painel lateral.

- **Menu:** só o dono abre e fecha, pelo botão no alto do menu (`#menu-alternar`); fechado, ele vira o trilho de
  ícones (`body[data-trilho]`). O Mapa, o detalhe aberto e a janela estreita não mexem nele. No celular (até 720 px) o
  menu vira a gaveta aberta pelo ☰ do topo. Com o menu aberto, a lista compacta ao lado do detalhe pede 1280 px (1100 com o
  trilho); abaixo disso o detalhe ocupa a área toda (`public/lista-compacta.js#ladoDoDetalhe`).
- **Fila:** a Fila ligada vai para o endereço (`?fila=esperando|vigiadas|agendadas`, `public/filas.js`): recarregar
  mantém o filtro, e o chip no topo ("Só vigiadas ✕") o tira. Valor desconhecido é sem filtro.

- `public/groups.js` (puro): quadros por projeto e máquina, contadores, largura (`spanOf`: o mínimo de linhas e,
  com elas, a menor largura) e fixados primeiro (`pinnedFirst`). `visibleSessions` tira as arquivadas e, se
  pedido, as agendadas, menos quem espera você.
- `public/orbit.js` (puro): a árvore projeto → sessão → filhas e os textos; `public/ilhas.js` (puro): as ilhas por projeto em volta do núcleo (níveis Projetos, Sessões, Subagentes); `public/orbit-view.js`
  desenha, com o robô no núcleo. Sem animação com `prefers-reduced-motion`.
- `public/sheet-resize.js`: largura do painel lateral (arrastar, setas, dois cliques).

## Desenvolvimento

```bash
npm test
PAINEL_DIR=/tmp/painel-teste PAINEL_PORT=7788 PAINEL_DEBUG=1 npm start
```

- O banco fica em `$PAINEL_DIR/painel.db` (SQLite). Para olhar: `sqlite3 "$PAINEL_DIR/painel.db" '.tables'`.
- `npm ci --omit=dev --omit=optional` instala só o Agent SDK, sem os binários opcionais.
- `PAINEL_DESCOBRIR=0` desliga a descoberta pelo `claude agents` (útil num painel de teste, para não trazer as
  suas sessões reais).
- Com `PAINEL_DEBUG=1`, os eventos vão para `eventos.log`. Nesse log, prompt, `tool_input` e mensagens aparecem
  só como nomes de campos ou tamanho, sem o conteúdo.
- `bash instalar.sh --aqui` instala usando a própria pasta em vez de copiar.
- `bash instalar.sh --sem-servico` faz tudo menos o serviço launchd. Serve para testar com outro `HOME`.
- Reiniciar o serviço: `launchctl kickstart -k gui/$(id -u)/br.com.gflex.painel-claude`.
- **Publicação no mac-m4** ([ADR 0012](adr/0012-publicacao-pelo-woodpecker.md)): push na `main` roda o
  `.woodpecker/ci.yaml` no Woodpecker da vps-dev (`npm test` e o passo `deploy`, que chama o `scripts/publicar.sh`
  lá pela chave do segredo `mac_m4_deploy_key`). A chave se monta, e se troca, com `bash scripts/publicar-chave.sh`.
- Gerar o pacote para mandar a alguém: `bash scripts/empacotar.sh`. O resultado sai em
  `dist/painel-claude-AAAA-MM-DD.zip`, sem estado, tokens, segredos do firmware nem builds. O script para se achar
  algo com cara de token.
