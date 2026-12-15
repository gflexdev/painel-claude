# Spec: log estruturado, alarmes, Checkup e Auditoria

Termos: `GLOSSARY.md` (Checkup, Auditoria, Divergência, Aviso, Ação). Origem: as Ações que pararam sem ninguém saber
(a Train de Staging do JAGUAR-BETA, 12–13/12, ficou a noite em executando com os 7 PRs já mesclados) e um log que não
serviu para achar a causa.

## Decisões (grilling de 13/12)

1. **Regras no código são o alarme; o agente explica.** As regras rodam a cada minuto, sem token. O Checkup roda quando
   uma regra dispara e a cada 15 min enquanto há Ação em andamento. A Auditoria roda de tempos em tempos
   (intervalo configurável, começa em 3 h).
2. **O log é só para máquina.** JSON Lines, uma linha por acontecimento.
3. **O agente só lê e avisa.** Nunca age na Mesa, nem no Dev-flow. As ferramentas são travadas no código.
4. **Executando ganha prazo por falta de sinal** e vira Divergência ao vencer.
5. **Tela própria de Auditoria**, item do menu; servirá de base para as próximas telas desse tipo.
6. **Roda no Mac, pelo motor, invisível** na lista de sessões; cada rodada é um registro no banco.

## 1. Log estruturado

- Arquivo por dia em `~/.config/painel-claude/log/AAAA-MM-DD.jsonl`, guardado 14 dias (o mais velho sai ao abrir o
  dia novo). O `servidor.log` do launchd fica só com a partida e o que escapar (exceção não pega).
- Cada linha: `{ em, nivel: 'info'|'aviso'|'erro', evento, raia?, acao?, sessao?, maquina?, msg, porque?, ms?, erro? }`.
  `evento` é uma chave estável (`acao.transicao`, `leitura.falhou`, `maquina.muda`, `maquina.voltou`,
  `sessao.caiu`, `alarme.disparou`, `checkup.rodou`…), para o agente filtrar.
- Entra só o que muda algo ou falha: transição de Ação (já no `acao_evento`, repetida no log com o contexto), leitura
  que falhou (qual, de qual máquina, quanto demorou), máquina que parou e voltou, sessão do motor que caiu, alarme.
  O mesmo erro repetido vira uma linha com contagem, não uma por tique.
- O stderr solto (o `Timeout, server … not responding` do ssh) é capturado e vira o campo `erro` da linha da leitura.
- Um leitor `lerLog({ desde, ate, raia, acao, evento, nivel })` serve ao Checkup e à Auditoria.
- **O Mac dormindo** (`src/sono.js`): na bateria ele dorme e desperta ~45 s a cada 15 min, e o timer atrasado
  dispara no despertar com o relógio pulado. A leitura que levou mais que o próprio limite + 60 s vira `mac.dormiu`
  (info, sem `maquina.muda`); o tique de 1 min que chega atrasado grava `mac.acordou` e pula alarmes, Checkup e
  Auditoria. Origem: as três rodadas da Auditoria de 13/12 que "não responderam em 300 s" (~950 s, todas num sono).
  O prazo das Ações também não conta o sono: o tique da conferência (10 s) que chega atrasado empurra o `prazoAte`
  das Ações em executando e confirmando pelo tempo dormido, como o relógio parado do Dev-flow fora.
  Os 15 min da máquina sumida (a Ação aguardando a máquina vira Divergência) também contam só o tempo acordado: o
  tique de 1 min guarda os sonos que viu, e a espera desconta os que vieram depois dela.

## 2. Prazo em Executando e as regras de alarme

**Prazo por falta de sinal.** Em executando, o prazo conta do último sinal de vida: a sessão trabalhando ou esperando você (a Train pedindo o OK,
uma pergunta: esperar você não é parar), o passo do
Dev-flow com heartbeat novo, o `run` da Train ou da release vivo na máquina (o script roda em segundo plano com a sessão
ociosa e não dá heartbeat; sem isso, a Train de 13/12 virou Divergência 4 min antes de terminar bem), ou um fato da
conferência. Vencido, a Ação vira Divergência com o porquê ("parou de dar
sinal há 20 min: sessão parada, passo #245 sem heartbeat desde 00:24").
- 20 min: review, release, train.
- 10 min: publicar_review, descartar_rascunho, descartar_registro, conferir, conferir_todas, reexecutar_pipeline,
  validar, reprovar, login.

**Regras** (não viram Divergência; mandam Aviso e disparam o Checkup):

| Regra | Dispara quando |
|---|---|
| Leitura velha | Fila da Raia > 45 min, ou passos > 15 min |
| Máquina muda | sem responder 5 min seguidos (e de novo quando volta) |
| Passo sem sinal | passo do Dev-flow de uma Ação nossa com `without_heartbeat` |
| Sessão caída | sessão do motor sai com erro com a Ação dela ativa |

Travas: um Aviso por problema (abre e fecha; nada no meio); só avisam enquanto há Ação em andamento (registrada,
aguardando, executando ou confirmando). Com só uma Divergência na Mesa, ou nada, o alarme abre calado: fica no banco e
no log, e o fechamento dele também não avisa. O alarme que abriu avisando avisa ao fechar mesmo que a Ação tenha virado
Divergência, para o Aviso de abertura não ficar na tela. A Divergência já está na tela esperando o dono, e quem a
explica é a Investigação (spec-investigar-divergencia, 7; #173). Cada alarme é um registro no banco (`alarme`: regra, alvo, aberto_em, fechado_em, detalhe).

Feito no #137: `src/alarmes.js`, no tique de 1 min das Ações. A tabela leva também `rotulo` (o nome do alvo que pode ir
ao Aviso: a raia, a máquina, o título da Ação) e `avisado` (o fechamento só avisa se a abertura avisou). A leitura velha
só olha as Raias com a Medição automática; a máquina muda conta da última leitura boa da Carga. O Aviso é
`{ status: 'alarme', name, alvo, alarmeId, fechou }`. Leitura: `GET /api/auditoria/alarmes` → `{ abertos, recentes }`
(fechados nas últimas 24 h); gancho do Checkup: `alarmes.aoAbrirAlarme(fn)`.

## 3. Tela de Auditoria

Item **Auditoria** no menu (na gaveta do celular), com ponto vermelho quando há alarme aberto. A tela, `#/auditoria`:
1. **Situação agora:** o último Checkup (quando, gatilho, o que achou) e os alarmes abertos.
2. **Diagnósticos recentes:** os Avisos do Checkup, com o texto inteiro.
3. **Issues da Auditoria:** as abertas com o rótulo `auditoria` em gflexdev/painel-claude (título, ocorrências, link).
Avaliar e fechar fica no GitHub. Segue `docs/interface.md`.

## 4. Checkup

- Haiku, pelo Agent SDK do motor, sem sessão visível. Gatilhos: alarme aberto (na hora) e a cada 15 min com Ação
  em andamento; uma Divergência sozinha não o mantém; nunca dois ao mesmo tempo.
- Entrada: o trecho do log desde o último Checkup, o histórico das Ações ativas e Divergências, a Sincronia das Raias,
  os alarmes abertos. Ferramentas: só leitura dessas fontes; nada de shell, nada que aja.
- Saída: `{ situacao: 'ok'|'alerta', achados: [{ alvo, diagnostico, sugestao }] }`. Alerta novo vira Aviso (um por
  problema; o mesmo achado no Checkup seguinte não repete). Cada rodada vira um registro (`checkup`: em, gatilho,
  situacao, achados, tokens).

Feito no #139: `src/checkup.js`. O `query` do SDK direto, sem sessão (`persistSession: false`, sem hooks, sem as
configurações do disco, fora da descoberta), com `tools: []`, `allowedTools` só com as quatro leituras do MCP em processo
`checkup` (`log`, `acoes`, `sincronia`, `alarmes`) e `permissionMode: 'dontAsk'` negando o resto. Modelo em
`MODELO_DO_CHECKUP`. A resposta vem pelo `outputFormat` (JSON Schema) e é conferida; torta vira rodada com `erro`, sem
Aviso. A tabela `checkup` guarda também ms, tokens e custo. O Aviso é `{ status: 'checkup', name: alvo, diagnostico,
checkupId }` e abre `#/auditoria`; vale a trava dos alarmes (só com Ação em andamento), e o mesmo achado (o
mesmo alvo e metade das palavras do diagnóstico) da rodada anterior em alerta não avisa de novo. A rota
`GET /api/auditoria` leva `checkup` (o último) e `diagnosticos` (os achados das últimas 24 h, repetidos juntos com
`vezes`). Uma rodada real com dados de teste: ~8,6 mil tokens (a maior parte cache), ~US$ 0,0016, ~12 s.

## 5. Auditoria

- Modelo configurável (Haiku; sobe para Sonnet se ficar raso). Intervalo nos Ajustes, começa em 3 h.
- Lê o log e os registros de Checkup e alarme desde a última Auditoria. Junta o que se repetiu e propõe melhorias.
- Abre no máximo 3 issues por rodada em gflexdev/painel-claude, rótulos `auditoria` e `needs-triage`. Antes, procura
  uma aberta sobre o mesmo assunto e comenta nela em vez de duplicar. Única ferramenta de escrita: criar e comentar
  issue, pelo `gh`. Não manda Aviso.
- **Lê as Investigações de Divergência** (spec-investigar-divergencia, 6; #178), pela leitura `investigacoes`: a
  última de cada Ação proposta ou encerrada desde a última rodada, com a regra, a causa, a Origem, a evidência, a saída
  recomendada, a escolhida e `discordou` (a escolhida diferente da recomendada; a inconclusiva não conta). As regras,
  no prompt: a mesma causa de Origem painel em duas ou mais Ações vira issue (ou comentário na que já existe) com as
  Ações como evidência; Origem Dev-flow vai só para o resumo da rodada (a correção é no plugin `jp`); Origem trabalho
  não vira nada; Origem máquina conta como os outros problemas de máquina; o dono discordar duas ou mais vezes vira
  issue sobre a skill `skills/investigar-divergencia/SKILL.md`. Sem duplicar, como as outras: procura a aberta e comenta.
