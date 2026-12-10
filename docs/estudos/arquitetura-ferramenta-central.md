# Arquitetura da ferramenta central

Rascunho de 06/12/2026, já com as suas marcas da página publicada. Junta as decisões e os estudos que as apoiam:

- `vision-do-igor.md`: o que o Igor fez no Vision e as escolhas de base R1–R5;
- `sessoes-e-receitas.md`: para onde vai a cota e as receitas candidatas;
- `orca.md`: como o Orca resolve sessões, orquestração e histórico (só referência);
- `teste-caminho-b.md`: o teste da conversa ao vivo pela CLI e pelo SDK.

Cada peça leva uma marca: **Decidido**, **Proposta** (ainda não aceita) ou **Em aberto**.

## 1. O que é

O ponto central do dia a dia, no lugar do app Desktop. Pela página de cada projeto ou cliente você abre sessões no Mac ou na VPS, acompanha as abertas, vê o histórico, cuida da saúde dos sistemas e das máquinas, pede investigações e manda entregas pela esteira. Cresce aos poucos.

## 2. Premissas (Decidido)

| Premissa | O que significa na prática |
|---|---|
| **Mesmo nome e mesmo repositório, só para você** | Continua sendo o Clawdboard, no `painel-claude`; o projeto fecha para os outros e evolui direto, sem modo de compatibilidade |
| **Pelo plano, nunca pela API** | O painel conduz o `claude` instalado e logado; tira do ambiente qualquer credencial de API |
| **Motor: Agent SDK** | Com o `claude` instalado; aprovações pelo painel; modelo escolhido ao abrir a sessão |
| **Mac e VPS desde o começo** | O painel abre sessões nas duas máquinas e escolhe onde rodar pelo contexto |
| **Economizar tokens sempre** | O que der roda em código; modelo só onde precisa, o mais barato que resolve |
| **Pouca automação** | Nada rodando o tempo todo por padrão; agendador **local** |
| **Só o painel** | Web e celular (PWA); sem mensageria externa; display depois |
| **Só o documentado** | Nada de ler tela, digitar em terminal ou mexer em arquivo interno do Claude Code |
| **Gestão no painel** | Projetos, clientes e a configuração de cada projeto vivem no painel; o log-job só dá a carga inicial |
| **Log-job evolui o mínimo** | Uma rota de leitura por `sessionId` e repositório, se a atual não servir; o resto o painel calcula |
| **Tudo no SQLite do painel** | Configuração, projetos, histórico, esteira e o que mais precisar; sem arquivos à parte |
| **Demanda com vida, sessão como veículo** | A demanda guarda fase, histórico e o que produziu; cada sessão nasce num modo e é descartável (ver 4.10) |
| **O Orca é só referência** | Não será usado |

## 3. Visão geral

```mermaid
flowchart LR
  subgraph Telas
    W[PWA no Mac]
    C[PWA no celular]
  end
  subgraph Mac["Servidor no Mac (Node)"]
    API[API + SSE + Web Push]
    MOTOR[Motor de sessões<br/>Agent SDK]
    ESTEIRA[Esteira de entrega]
    AGENDA[Agendador local<br/>+ receitas]
    BASE[(SQLite: projetos, configuração,<br/>histórico, decisões, esteira)]
  end
  CMAC[claude no Mac]
  CVPS[claude na VPS]
  MAQ[servidores e bancos<br/>dos clientes]
  LJ[log-job]
  W & C -- túnel Cloudflare --> API
  API --- MOTOR & ESTEIRA & AGENDA & BASE
  MOTOR -- SDK --> CMAC
  MOTOR -- SDK por ssh --> CVPS
  ESTEIRA --> MOTOR
  AGENDA -- ssh / db / curl --> MAQ
  CMAC & CVPS -- CLI painel --> API
  BASE -. lê por sessionId .-> LJ
```

## 4. As peças

### 4.1 Motor de sessões (Decidido)

- **Agent SDK** com `pathToClaudeCodeExecutable` apontando para o `claude` instalado. Uma `query()` por sessão, mensagens a qualquer momento.
- **Aprovações e perguntas** por `canUseTool`, viram cartão no painel; AskUserQuestion volta com `updatedInput.answers`.
- **Controle**: `interrupt()`, `setModel()`, `/compact`, `resume` com o mesmo id, `forkSession()` (todos testados).
- **Garantia do plano**: apagar as credenciais de API do ambiente e conferir `apiKeySource: none`; se vier outra coisa, recusar.
- **Modelo escolhido ao abrir** a sessão; trocar no meio regrava o cache.
- Se o servidor reiniciar, a sessão volta a frio com `resume`. Cada sessão nasce numa worktree criada pelo painel.

### 4.2 Estado e avisos (Decidido)

- Sessões do motor: o stream diz `running`, `requires_action` ou `idle`, traz o resumo de cada turno e a cota.
- Sessões abertas fora do painel: os hooks do Clawdboard.
- Avisos por Web Push, texto enxuto. No celular, reconectar ao voltar do segundo plano e "tocar para tentar de novo".

### 4.3 Projetos e clientes (Decidido)

- **A gestão é no painel, à mão** (PR 6): criar, renomear, juntar repositórios num projeto, mudar o cliente. O log-job só sugere: os nomes dele que não caem em nenhum projeto vão para a gaveta "Sem projeto".
- Página de cada projeto: sessões abertas e "nova sessão", histórico, configuração, receitas e decisões.
- **Feito no PR 4**: a carga do log-job (ao subir e a cada hora), mudar o cliente, esconder, a página com as sessões abertas, as demandas, as pastas por máquina e os últimos registros, e ligar sessões de fora a uma demanda. **Ficou para depois**: criar projeto à mão, renomear, juntar repositórios num projeto, histórico, configuração, receitas e decisões. A chave é a `LOG_JOB_API_KEY` do `settings.json` (a mesma do plugin), passada ao serviço pelo instalador.
- **Feito no PR 6**: o cadastro à mão (nome, cliente, uma pasta por máquina, repositórios de dentro e apelidos), renomear e apagar, a gaveta "Sem projeto" com "Criar projeto" e "Ligar a…", e a Nova demanda só com os cadastrados. A carga do log-job saiu: a migração 5 começa do zero. **Juntar repositórios** num projeto ficou resolvido pelos repositórios e apelidos de cada projeto. **Ficou para depois**: histórico, configuração, receitas e decisões; a lista com busca e as máquinas na linha (PR 7).

### 4.4 Histórico (Decidido)

1. **Os transcripts** em `~/.claude/projects` (no Mac e na VPS) são a fonte; sem cópia.
2. **Índice por código, 0 token**: `listSessions({dir})` do SDK e um SQLite com busca de texto, lido só no que é novo.
3. **Linha do tempo = log-job + índice do painel.** O log-job já guarda por registro: descrição, `sessionId`, início da sessão, máquina, branch, commit, repositório e tags. O `sessionId` liga cada registro à sessão do painel.
4. **As decisões de cada projeto**, guardadas pelo painel.

**O que evoluir no log-job (Decidido: o mínimo)**: o log-job continua sendo "o que foi feito, com evidência", e o painel cuida do resto. Entra só a primeira linha da tabela; as outras ficam de fora.

| Evolução | Para quê | Obrigatória? |
|---|---|---|
| Uma rota de leitura por `sessionId` e por repositório (conferir se a atual já serve) | o painel montar a linha do tempo sem copiar dados | sim, se a atual não servir |
| Guardar o link do PR como evidência | ligar o registro à entrega | não |
| Uma marca de origem (aberto pelo painel, etapa X da esteira) vinda de uma variável de ambiente que o painel passa à sessão | separar o que a esteira fez do que você fez à mão | não |
| Tokens e modelo da sessão | — | não: o painel calcula pelos transcripts |

### 4.5 Como o agente fala com o painel (Decidido: CLI)

- CLI `painel …` com uma skill curta que aponta para o guia completo, carregado só quando preciso.
- Consultas: `historico`, `config`, `decisoes`, `rodar-receita`, `perguntar`, `maquinas`.
- Funciona igual no Mac e na VPS (a da VPS fala com o Mac pelo túnel, como os hooks de lá já fazem).

### 4.6 Esteira de entrega (Decidido; estudo em `orquestracao.md`)

**Qualidade antes de economia**: a conta é custo por entrega boa, não tokens por etapa. O **maestro é código** (máquina de estados no SQLite, como o motor do jaguar-plus); o LLM entra onde julgar rende mais. Cada etapa é uma sessão curta, com um escritor só; o fim do turno avisa o painel e ninguém fica de vigia.

1. **Investigar** (Opus): código, `db`, servidores, decisões do projeto. Fato nunca vira pergunta.
2. **Rodadas de perguntas** (você), sempre, em toda demanda: o formato do `grilling`, com todas as perguntas que já dá para fazer, numeradas e com a resposta recomendada, repetido até não sobrar decisão aberta.
3. **Definir** (Opus, `brainstorming`): 2 ou 3 abordagens, design, spec com **critérios de aceite verificáveis**, revisor de spec; você aprova.
   - **Layout, UI e UX**: quando a demanda cria telas novas ou diferentes, entra uma **spec de layout** desenhada no **Claude Design** (o tipo Design dos artifacts) ou noutra ferramenta que fizer mais sentido, e você valida antes de implementar. Mudança simples de tela não precisa: o planejador propõe "com layout" ou "sem layout" no pacote de perguntas e você confirma.
4. **Implementar** (Sonnet, `writing-plans` + `ponytail`): uma sessão que escreve em série; correção volta para a mesma sessão.
5. **Verificar** (código): build, lint contra a linha de base, testes e cenários do QA System **só do que a demanda mexeu e do que depende disso**. É o portão; o LLM não diz "passou".
6. **Revisar** (Opus, `ponytail-review`): contexto limpo, só o diff e a spec, sem estilo; até 2 rodadas de correção, depois você. Revisão por tarefa só em entrega grande ou de risco.
7. **PR, CI e HML** (código): o script abre o PR; CI com 2 tentativas e só com erro novo; publicar em HML com o link no painel. **A esteira vai sozinha até aqui.**
8. **Sua vez**. Produção sempre passa por você.

**Medida desde a primeira entrega**: tokens e tempo por fase e o resultado (aprovada sem mexer, ajuste em HML, rejeitada). Modelo e etapa só mudam com números, nunca por inferência. Linha de base de hoje: US$ 10 por PR na mediana e ~30% de retrabalho.

**Em aberto, com o QA System**: como escolher o recorte de testes em cada projeto e o que fazer nos projetos sem testes.

Etapas em paralelo podem ir para máquinas diferentes (ver 4.9).

### 4.7 Configuração de cada projeto (Decidido: central no painel)

Nem sempre dá para pôr arquivos nos repositórios (repos de clientes), então a configuração fica **no painel**, editável pela tela, e é de lá que agentes e esteira a leem (`painel config <projeto>`).

```yaml
projeto: oabrj-sepol-api
cliente: OAB-RJ
repositorios:
  - nome: oabrj-sepol-api
    caminhos: { mac: ~/development/workspace/gflex/oabrj/oabrj-sepol-api, vps-dev: /home/dev/projects/oabrj-sepol-api }
comandos: { setup: "...", testar: "...", lint: "..." }
worktree: { compartilhar: [node_modules], copiar: [.env.local] }
ambientes:
  hml:  { publicar: "...", url: "https://...", servidor: polaris }
  prod: { url: "https://...", servidor: omega, so_com_confirmacao: true }
bancos: [oab-mysql-hml]           # nomes do catálogo db
rede: [oab-vpn]                   # o que a máquina precisa alcançar
skills: [oab-servidores]
autonomia: { abrir_pr: sim, publicar_hml: sim, publicar_prod: nunca }
```

- Os comandos só rodam depois de aprovados, e a aprovação fica presa ao conteúdo: mudou, pede de novo.
- Guardada no SQLite do painel, como todo o resto (Decidido). O YAML acima só mostra os campos.
- Projeto novo: uma receita lê o repositório e propõe a configuração para você revisar.

### 4.8 Receitas e agendador (Decidido)

- Escada de custo: 0 só código; 1 modelo pequeno lê o que saiu do normal; 2 agente com a configuração do sistema; 3 você decide.
- Agendador local; receita é script primeiro; toda investigação por agente termina propondo uma receita.
- Primeiras receitas: estado do QA, saúde da OAB, retrato do schema dos bancos do Jaguar Plus, ficha de retomada. A saúde das máquinas já existe (Carga das Máquinas).

### 4.9 Máquinas: Mac e VPS desde o começo (Decidido)

**Como a sessão roda na VPS (Testado em 06/12/2026, ver `teste-caminho-b.md`)**: o servidor continua um só, no Mac. Para a VPS, o `pathToClaudeCodeExecutable` aponta para um script curto que roda `ssh vps-dev 'cd <pasta> && exec claude …'`. A conversa (stream-json), as aprovações e as perguntas passam pelo mesmo cano do ssh. Nada novo é instalado ou aberto na VPS; o `claude` de lá já está logado no plano. Se o ssh cair, a sessão volta com `resume`, como no Mac.

**Onde rodar cada coisa**: decidido por código, com regras; o agente só entra quando há empate ou dúvida.

| Sinal | De onde vem |
|---|---|
| Onde o repositório existe | `repositorios[].caminhos` da configuração |
| Que rede a tarefa precisa (VPN da OAB, da Onebeat, Tailscale, internet) | `rede` da configuração e a coluna REDE do `db ls` |
| Quanto cada máquina aguenta agora | Carga das Máquinas (processador, memória, disco) |
| Quantas sessões já rodam em cada uma | o próprio motor; limite por máquina na configuração |
| Dependências entre etapas | a esteira: o que depende do resultado de outro vai para onde o outro rodou |

A escolha aparece no cartão da sessão ("na VPS: Mac com 3 sessões e memória alta") e você pode trocar antes de começar.

### 4.10 Demandas e modos (Decidido em 06/12/2026)

**Demanda** é o que tem vida: projeto, fase atual, histórico de sessões e o que já produziu (achados, plano, spec, PR, review). Uma investigação que vira correção continua sendo a mesma demanda, só muda de fase. A página do projeto lista demandas, cada uma com as suas sessões.

**Sessão** é o veículo de uma conversa e nasce num **modo**: um pacote fixo em código com o que pode mexer, onde roda (Mac ou VPS, com ou sem worktree), skills de partida, modelo e o que precisa entregar no fim.

| Modo | Pode mexer | Entrega no fim |
|---|---|---|
| **Investigação** | só leitura: banco pelo `db query`, servidores só para ler | achados e uma proposta de correção ou de receita |
| **Análise e planejamento** | só leitura | plano, spec ou decisões |
| **Implementação** | a esteira (4.6), em worktree | PR e HML |
| **Revisão** | sem worktree; code review do DevFlow | rascunho de review; publica só com o seu OK |
| **Livre** | o que você pedir, como no app hoje | — |

- **A trava é código** (mudou em 07/12/2026, PR 3): nos modos de só leitura, um hook do painel recusa as ferramentas que gravam arquivo (`Write`, `Edit`, `NotebookEdit`, `EnterWorktree`) e deixa passar uma lista de leitura; todo o resto, inclusive git que grava, `db write` e comando que altere servidor, vira o **cartão** Permitir/Negar em vez de recusa. Quem decide é você, no cartão.
- **Trocar de modo**: fronteira leve (investigação ↔ análise) troca **na mesma sessão**: o painel muda a política e manda uma mensagem curta, sem perder o cache. Cruzou para Implementação ou Revisão: **sessão nova** da mesma demanda, a partir do que a anterior produziu; se precisar de mais que o resumo, `forkSession` copia a conversa.
- **Quem decide**: o agente propõe a troca ("isso virou correção: abrir a implementação?"), você confirma no painel e o código executa. Nunca automático.
- **Nascer**: "Nova demanda" na página do projeto, com título e modo inicial; o painel cria a demanda e abre a primeira sessão. Depois, um aviso ou receita que falhou pode **propor** uma Investigação; só nasce com o seu toque.
- **Sessões de fora** (app, terminal, remote-control da VPS) continuam aparecendo sem demanda; um toque "ligar a uma demanda" junta a uma nova ou existente.
- **Estado calculado por código**, nunca marcado à mão, como o motor do jaguar-plus: em andamento (com o modo), sua vez, entregue (PR ou HML), concluída.
- **Concluir**: ao integrar o PR, ou numa investigação que terminou sem correção, o painel sugere concluir e você confirma.

## 5. O que reaproveitar do Clawdboard

| Do Clawdboard | Para |
|---|---|
| Servidor Node, API, SSE | a base |
| `state.js`, hooks, `remote.js` | estado das sessões abertas fora do painel e da VPS |
| `permissions.js`, `questions.js` e as telas de pergunta | cartões vindos do `canUseTool` |
| `transcript.js` | leitura dos transcripts |
| `carga*.js` | saúde das máquinas e escolha de onde rodar |
| `webpush.js`, `push.js`, pareamento, túnel | avisos, celular e a CLI da VPS falando com o Mac |
| `usage*.js` | barra de uso do plano |
| PWA, tokens de design, o Clawd | as telas |

## 6. Segurança e operação

- As regras dos servidores da OAB valem para o painel e para os agentes dele: ler à vontade; mudar só com sua confirmação, e em produção dizendo o impacto.
- Bancos só pelo catálogo `db`; escrita só com `db write --confirmado` depois do seu sim.
- A configuração guarda nomes de bancos e de variáveis, nunca valores.
- Acesso de fora pelo túnel da Cloudflare com o pareamento de aparelhos que já existe.

## 7. Onde os tokens vão

| Peça | Gasto |
|---|---|
| Histórico, estado, projetos, configuração, agendador, escolha de máquina, receitas de nível 0 | 0 token |
| Receita de nível 1 | Haiku, só quando algo sai do normal |
| Sessão aberta por você | o que você pedir; modelo escolhido ao abrir |
| Etapas da esteira | uma sessão curta por etapa, Opus para definir e revisar, Sonnet para implementar; nenhum agente de vigia; medido por entrega |
| Investigação | agente com a configuração do sistema; termina propondo uma receita |

## 8. O que ainda falta decidir

1. **O recorte de testes da esteira** em cada projeto e os projetos sem testes: com o QA System, quando ele estiver pronto.

## 9. Ordem (Decidido em 06/12/2026)

**Primeira entrega: sessões pelo painel**, em quatro PRs:

1. **Base e motor**: SQLite (`node:sqlite`, sem dependência nova), demanda e modo (só o Livre), motor pelo SDK no Mac, "Nova demanda" com título e pasta, conversa ao vivo no detalhe que já existe (a fonte passa dos hooks para o SDK). As sessões carregam as suas configurações completas no modo `auto`. Cada turno grava tokens, modelo e tempo no SQLite, ligado à demanda.
2. **VPS**: o mesmo na vps-dev pelo ssh.
3. **Modos**: Investigação e Análise com a trava de só leitura em código, troca de modo e sugestão de concluir.
4. **Página de projetos** (feito no PR 4): carga inicial do log-job (`GET /projects` e `GET /logs` já servem; o log-job não muda), demandas por projeto e "ligar a uma demanda" para sessões de fora. O painel usa a mesma chave do plugin (decisão de 07/12: o log-job tem uma chave por usuário).

O caminho do `claude --bg` sai; os hooks de aprovação e de mensagem ficam para as sessões abertas fora do painel.

**Depois**: histórico (busca e linha do tempo), configuração central e receitas, esteira com o piloto medido, investigações com a CLI `painel` completa.

## 10. Riscos

- **Termos**: o SDK com o login do plano numa ferramenta só sua não está proibido em nenhum texto lido, mas também não há texto que diga que pode.
- **Atualizações** do SDK e do CLI (no Mac e na VPS) mudam eventos e opções: fixar versões e rodar o teste do caminho B a cada atualização.
- **Cota**: sessões em paralelo nas duas máquinas e a esteira gastam a mesma cota do plano.
- **ssh caindo** derruba o turno em andamento da VPS; a sessão volta com `resume`.
