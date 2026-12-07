# Spec — PR 3 da primeira entrega: modos Investigação e Análise

Status: **revisada, para a sua aprovação** (07/12/2026). Decisões de origem: `arquitetura-ferramenta-central.md` (seções 4.6 e 4.10) e a conversa de 07/12. Depende do PR 2 (#85): a sessão na VPS e a demanda filha na máquina da mãe. O layout das partes novas precisa da sua validação no Claude Design antes de implementar.

## 1. O que o PR entrega

1. **Dois modos de só leitura**, Investigação e Análise, além do Livre. A trava é código do painel e vale com o `defaultMode: auto` do settings, no Mac e na VPS.
2. **Entrega**: o agente entrega achados, proposta, plano, spec ou decisões por uma ferramenta do painel, e a demanda guarda.
3. **Troca de modo**: Investigação ↔ Análise na mesma sessão; de leitura para Livre, numa sessão nova da mesma demanda. O agente propõe e você confirma; você também troca pelo menu.
4. **Concluir a demanda**: sugerido depois da entrega e sempre disponível no menu.
5. **Estado da demanda calculado** por código, no detalhe e no cartão.
6. **Medição por modo**: cada turno grava o modo.

Fora deste PR: Implementação e Revisão (a esteira), Livre → leitura, reabrir demanda concluída, acompanhar o PR integrado, lista de demandas por projeto (PR 4), a CLI `painel`.

**Muda a arquitetura de propósito**: a 4.10 dizia que, nos modos de leitura, git, `db write` e comando que altere servidor são **recusados**. Aqui só Write, Edit, NotebookEdit e EnterWorktree são recusados; o Bash fora da lista de leitura vira **cartão** (decisão de 07/12). A 4.10 é atualizada no mesmo PR.

## 2. Fatos conferidos antes da spec

- **SDK 0.3.337** (`node_modules/@anthropic-ai/claude-agent-sdk/sdk.d.ts`):
  - `options.hooks.PreToolUse` aceita callbacks do host (`HookCallback`), com `permissionDecision` `allow`, `deny`, `ask` ou `defer` e `permissionDecisionReason`. Um callback que devolve `{}` não decide nada.
  - `options.hooks.PreSkillShellCommand`: os comandos `` !`…` `` de uma skill passam por esse evento, **não** pelo `PreToolUse` ("It names no tool call in the transcript"). O input traz `tool_input.command`, "with arguments filled in".
  - `HookCallbackMatcher` tem `timeout` (segundos) e `onFailure: 'continue' | 'block'`. O padrão é `continue`: **hook que falha deixa a ação passar**. Com `block`, a ação é recusada, e o `query` falha ao abrir num Claude Code que não suporta a opção.
  - `createSdkMcpServer` e `tool(nome, descricao, esquemaZod, handler)` criam ferramentas no próprio processo, passadas em `options.mcpServers`.
- `zod` 4.6.7 está em `node_modules` como `peerDependency` do SDK; não está no `package.json` do painel.
- **O `canUseTool` não é chamado no modo auto** para o que o classificador libera: visto no critério 1 do PR 2 (Bash e Write passaram sem cartão na vps-dev). Por isso ele não serve de trava. As respostas do `AskUserQuestion` chegam pelo `canUseTool` (`updatedInput.answers`, `src/permissions.js`).
- O banco já tem `sessao.modo` (sempre `'livre'`, `src/motor.js` `abrir`) e `demanda.concluida_em` (nunca gravada). Há migração por versão em `src/banco.js` (`migrar`).
- O motor manda mensagens por `mandar` (fila do `query`; `enviar` retoma se Desligada) e anota itens na conversa por `anotar`. O `abrir` faz um único `mandar` com o primeiro pedido. O cartão Permitir/Negar das sessões do motor vem de `src/permissao-motor.js` (`criarCanUseTool`, sobre `permissions.wait` sem tempo-limite).
- `MAX_PEDIDO` é 4000 caracteres (`src/demandas.js`).
- O front já tem `public/markdown.js` (renderização de markdown) e `public/nova-demanda.js`.

## 3. Desenho

### 3.1 Por que um hook do painel

| Caminho | Por que sim ou não |
|---|---|
| **Hook `PreToolUse` do painel** (escolhido) | Código nosso, chamado a cada ferramenta, inclusive nos subagentes, antes das regras do settings e do modo auto. Lê o modo atual na hora. |
| `canUseTool` com o modo `default` | Allow rules e o modo auto do settings passam antes dele. |
| `permissionMode: 'plan'` | A trava fica nas regras do Claude Code, não no nosso código; traz o fluxo do `ExitPlanMode`, que conflita com a troca de modo. |

### 3.2 Modos (`src/modos.js`, puro)

```js
MODOS = {
  livre:        { nome: 'Livre',        leitura: false, modelo: null,   entrega: null },
  investigacao: { nome: 'Investigação', leitura: true,  modelo: 'opus', entrega: 'achados e uma proposta de correção ou de receita' },
  analise:      { nome: 'Análise',      leitura: true,  modelo: 'opus', entrega: 'plano, spec ou decisões' },
}
```

- `modelo` é o padrão marcado na Nova demanda; você pode trocar.
- `instrucaoDoModo(modo)` → o texto do modo: o que pode mexer, o que entregar, que a entrega vai pela ferramenta `entregar`, que para mexer em código o agente usa `propor_modo` com `livre` e **encerra o turno** depois de propor.
- **Ao abrir** numa sessão de leitura: a instrução vai como **prefixo do primeiro pedido, na mesma mensagem** (um `mandar`, um turno). O item da conversa mostra só o pedido; a instrução fica num item discreto "Instrução do modo Investigação" que abre e fecha.
- **Na troca** (3.6): uma mensagem só, "Modo agora: ‹nome›." + a instrução.
- Nada no system prompt: assim a troca na mesma sessão não deixa instrução velha no topo e não perde o cache.
- No Livre não há instrução (o primeiro pedido vai como hoje).

### 3.3 A trava (`src/trava-leitura.js`, puro)

`classificar(toolName, toolInput)` → `{ decisao: 'passa' | 'pergunta' | 'recusa', motivo? }`. **Na dúvida, pergunta; nunca passa.**

**Ferramentas**

- **Recusa**: `Write`, `Edit`, `NotebookEdit`, `EnterWorktree`. Motivo: "modo ‹nome›: só leitura".
- **Recusa também**: `Agent` (ou `Task`) com `isolation` (`worktree` cria um worktree; `remote` roda na nuvem, onde o hook não alcança).
- **Passa**: `Read`, `Glob`, `Grep`, `WebFetch`, `WebSearch`, `TodoWrite`, `Agent` (e o nome antigo `Task`) sem `isolation`, `AskUserQuestion`, `Skill`, `ToolSearch`, `SubagentHandback` (a devolução do resultado do subagente; decisão do dono em 07/12, depois da Task 1), `mcp__painel__entregar`, `mcp__painel__propor_modo` (nomes exatos).
- **Bash**: as regras abaixo, sobre `toolInput.command`.
- **Qualquer outra** (MCP de outro servidor, ferramenta desconhecida): pergunta.

O shell é o do usuário (zsh no Mac, bash na VPS); as regras valem para os dois.

**Bash: o comando inteiro pergunta se tiver, fora de aspas simples:**

- `\` (barra invertida) e qualquer `$` (`$(`, `${`, `$'…'`, `$VAR`): escape e expansão mudam onde a aspa fecha e o que o programa recebe;
- `(` ou `)`: cobre `<(`, `>(`, o `=(…)` e o qualificador de glob `*(e:…:)` do zsh e o subshell; o `find` usa `'('` entre aspas;
- `{` ou `}`: a expansão de chaves (`{-delete,-print}`) vira argumentos que o parser não vê;
- `#` no começo de uma palavra: abre comentário, e uma aspa dentro dele engana o parser;
- `` ` ``, `<<`, `<>`;
- qualquer `>` que não seja exatamente `>/dev/null`, `2>/dev/null` ou `2>&1`;
- `&` sozinho (fundo), ou seja, `&` que não faz parte de `&&` nem de `2>&1`;
- aspas que não fecham.

**Bash: as partes.** O comando é partido em `&&`, `||`, `;`, `|` e quebra de linha, fora de aspas. As palavras de cada parte saem já sem as aspas (como o shell entrega ao programa). **Cada parte** tem de passar:

- Primeira palavra com `=` (atribuição `A=b`, inclusive `GIT_*`, `LESSOPEN`): pergunta.
- `cd <dir>` passa.
- Comandos sem argumento perigoso: `ls cat head tail wc grep pwd echo printf which whoami uname stat du df cut tr diff cmp basename dirname realpath`.
- `rg`: só com estas opções além do padrão e de caminhos: `-i -s -S -w -v -n -N -l -c -o -F -x -U -L -u -uu -uuu --hidden --no-ignore --files --follow --json --multiline`, e com valor `-e -g --glob -t --type -T --type-not -A -B -C -m --max-count --max-depth`. Qualquer outra (`--pre`, `--hostname-bin`…): pergunta.
- `find`: só com estes argumentos além de caminhos: `-name -iname -path -ipath -type -maxdepth -mindepth -mtime -mmin -newer -size -empty -print -print0 -prune -not ! -o -a -or -and ( ) -L -H`. Qualquer outro (`-exec`, `-execdir`, `-ok`, `-delete`, `-fprint*`, `-fls`…): pergunta.
- `jq`: passa, salvo quando lê o ambiente (`env` ou `$ENV` num argumento): pergunta. Achado na revisão final do PR #87.
- `git <sub>`: o subcomando tem de ser a **segunda** palavra, ou a quarta depois de um `-C <pasta>` (uma vez só; a pasta não pode começar por `-`). Qualquer outra opção antes do subcomando (`-c`, um segundo `-C`, `--git-dir`, `--exec-path`…) pergunta. **Decisão do dono (07/12, revisão do PR #87):** `git -C` muda só a pasta, e o subcomando segue as regras abaixo.
  - `log`, `show`, `diff`, `status`, `blame`, `rev-parse`, `ls-files`: passam se nenhum argumento for `--output`, `--output=…`, `-O…`, `--open-files-in-pager…` ou `--ext-diff`.
  - `branch`: só sem argumentos ou com `-a -r -v -vv --list --show-current --all --remotes`.
  - Qualquer outro subcomando (`grep`, `tag`, `remote`, `config`…): pergunta.
- `gh <grupo> <ação>`: grupo `pr issue run repo release` e ação `view list diff checks status`.
- `db <ação>`: ação `query ls show test`. O `db query` já roda em sessão somente leitura.
- `ssh <alias> <palavras…>`: a segunda palavra não pode começar com `-` (nenhuma opção, nem `-o ProxyCommand`); há pelo menos uma palavra depois do alias. As palavras depois do alias são **juntadas com espaço**, como o ssh faz, e o resultado é classificado **de novo como um comando inteiro**, com todas as regras desta seção. `ssh <alias>` sem comando: pergunta. A reclassificação também é o que barra opção depois do host (`ssh h -oProxyCommand=x ls` vira o comando remoto `-oProxyCommand=x ls`, que pergunta): ela não pode sair.
- Qualquer outra primeira palavra (`sed`, `awk`, `sort`, `uniq`, `tree`, `less`, `env`, `fd`, `xargs`, `python`, `node`, `npm`, `date`…): pergunta.

**Comandos de skill**: o mesmo `classificar('Bash', { command })` vale para o `PreSkillShellCommand`.

### 3.4 Os hooks no motor (`src/motor.js`)

- **Só nas sessões de leitura.** `iniciar` registra os hooks quando o modo da sessão (do banco) é de leitura. O Livre abre como hoje, sem hook, e não corre o risco do `onFailure: 'block'` num CLI antigo. Como o Livre não vira leitura neste PR, toda sessão de leitura já nasce com o hook.
- `hooks: { PreToolUse: [matcher], PreSkillShellCommand: [matcher] }`, com `matcher = { hooks: [hookDaTrava], timeout: <Task 1>, onFailure: 'block' }`.
- `hookDaTrava` lê o modo **atual** da sessão (`modos.get(id)`, carregado do banco ao abrir e ao retomar) e chama `classificar`:
  - `recusa` → `permissionDecision: 'deny'` com o motivo; anota na conversa "Recusado pela trava: ‹ferramenta› (modo ‹nome›, só leitura)";
  - `passa` → `{}` (sem decisão). O resto segue como hoje: regras do settings, classificador do modo auto, e o `canUseTool` para o `AskUserQuestion` e para o que o settings pede;
  - `pergunta` → o cartão Permitir/Negar. **Como** depende da Task 1: ou `permissionDecision: 'ask'` chega ao `canUseTool` de hoje mesmo no modo auto, ou o próprio hook abre o cartão (`permissions.wait`, como em `permissao-motor.js`) e devolve `allow` ou `deny`.
- No `PreSkillShellCommand`, `pergunta` vira `deny` com o motivo "comando de skill fora da lista de leitura" (não há cartão para esse evento).

### 3.5 Ferramentas do painel (`src/ferramentas-painel.js`)

Um servidor `createSdkMcpServer({ name: 'painel' })` por sessão de leitura, em `options.mcpServers`, com duas ferramentas. O `zod` entra no `package.json` (já instalado pelo SDK).

- **`entregar({ tipo, texto })`**: `tipo` ∈ `achados | proposta | plano | spec | decisoes`, `texto` markdown de 1 a 100 000 caracteres. Grava em `entrega` (3.7), emite o evento que atualiza o detalhe e responde "entrega guardada na demanda".
- **`propor_modo({ modo, motivo })`**: `modo` ∈ `investigacao | analise | livre`, diferente do atual; `motivo` de 1 a 500 caracteres. Grava em `sessao.proposta_modo` e `sessao.proposta_motivo` (a nova substitui a anterior) e responde "proposta enviada; encerre o turno e espere o dono". A instrução do modo diz o mesmo.
- Erros de validação voltam ao agente como resultado de erro da ferramenta.

### 3.6 Troca de modo e concluir (`src/motor.js` e rotas)

- **Investigação ↔ Análise** (`motor.trocarModo(id, modo)`): grava `sessao.modo`, limpa a proposta, troca `modos.get(id)` (a trava muda na hora) e manda "Modo agora: ‹nome›." + `instrucaoDoModo(modo)` pelo `enviar` (entra na fila se houver turno; retoma se Desligada).
- **Leitura → Livre** (`motor.passarParaLivre(id, { pedido, comEntrega })`):
  - o primeiro pedido da sessão nova é o `pedido` (até `MAX_PEDIDO`) e, se `comEntrega`, a entrega mais nova da demanda anexada ao fim ("Entrega da ‹modo›:" + texto). O formulário mostra a entrega só para leitura e um campo curto para o pedido, já preenchido com "Siga a entrega abaixo.";
  - abre uma sessão Livre na mesma demanda, com a máquina, a pasta e o modelo da sessão de leitura;
  - só depois de a nova abrir, limpa a proposta e encerra a de leitura. Se a nova falhar, a de leitura continua e o motivo volta para o formulário.
  - com `comEntrega`, a entrega anexada fica respondida (`respondida_em`) quando a nova abre: ela já é a resposta, e a demanda não fica em `sua-vez` por ela. Sem anexar, nada muda; se a nova falhar, também não. **Decisão do dono (07/12, revisão do PR #87).**
- **Recusar a proposta** ("Agora não"): limpa a proposta; nada é mandado à sessão.
- **Concluir** (`motor.concluir(demandaId)`): grava `demanda.concluida_em`, marca a entrega mais nova como respondida e encerra as sessões vivas da demanda. Demanda já concluída: não faz nada.
- **Continuar** (na faixa de concluir): marca a entrega mais nova como respondida.
- **Rotas** (`src/actions.js`, mesmas regras de acesso das ações de sessão hoje):
  - `POST /api/sessions/:id/modo` `{ modo }` → troca leitura ↔ leitura, ou 400;
  - `POST /api/sessions/:id/livre` `{ pedido, comEntrega }` → passa para Livre, devolve o id novo;
  - `POST /api/sessions/:id/proposta` `{ aceitar: false }` → descarta (aceitar é a rota de modo ou a de Livre);
  - `POST /api/demandas/:id/concluir` e `POST /api/demandas/:id/continuar`;
  - `POST /api/demandas` ganha `modo` (padrão `livre`); a filha também.

### 3.7 Dados (`src/banco.js`, migração nova)

- Tabela `entrega (id INTEGER PRIMARY KEY AUTOINCREMENT, demanda_id, sessao_id, modo, tipo, texto, criada_em, respondida_em)`.
- Colunas `sessao.proposta_modo` e `sessao.proposta_motivo` (nulas sem proposta).
- Coluna `turno.modo` (o modo da sessão no fim do turno); a migração grava `'livre'` nos turnos que já existem.
- `abrir({ ..., modo })` grava o modo pedido.

### 3.8 Estado da demanda (`src/demandas.js`, puro)

`estadoDaDemanda({ demanda, sessoes, entregas })`, o primeiro que valer:

1. `concluida`: tem `concluida_em`;
2. `sua-vez`: alguma sessão viva espera você no store (permissão ou pergunta), ou uma sessão viva tem `proposta_modo`, ou a entrega mais nova está sem `respondida_em` (Concluir, Continuar e Passar para Livre com a entrega anexada a respondem, 3.6);
3. `em-andamento` + modo: alguma sessão viva trabalhando;
4. `entregue`: tem entrega e nenhuma sessão trabalhando;
5. `parada`.

"Sessão viva" é a não encerrada, Desligada inclusive. Encerrar uma sessão limpa a proposta dela. Tudo vem do banco e do store; o estado sobrevive ao painel reiniciar.

### 3.9 Telas (layout a validar no Claude Design)

- **Nova demanda**: escolha de modo (Livre, Investigação, Análise) com uma linha do que cada um pode mexer; Investigação e Análise marcam Opus por padrão.
- **Detalhe**:
  - pílula com o modo e o estado da demanda no cabeçalho;
  - menu Modo (só em sessão de leitura) e "Concluir demanda" no menu;
  - cartão da proposta de modo (Trocar / Agora não);
  - faixa "Concluir a demanda?" (Concluir / Continuar) com a entrega mais nova sem resposta;
  - a entrega mais nova num bloco recolhível, em markdown;
  - formulário "Passar para Livre": a entrega só para leitura e o campo do pedido;
  - recusa da trava como linha discreta na conversa; a instrução do modo como item recolhível.
- **Celular**: a pílula, os cartões e a faixa, no mesmo layout das Telas.
- **Cartão da sessão**: o modo junto do modelo e da máquina.

### 3.10 Documentação

`docs/tecnico.md` (a trava, as ferramentas do painel e as rotas), `GLOSSARY.md` (Modo, Entrega, Trava de leitura) e a seção 4.10 da arquitetura (cartão em vez de recusa).

## 4. Critérios de aceite (verificáveis)

1. Numa Investigação no Mac, com o `defaultMode: auto` do settings: `Edit` e `Write` recusados com o motivo; `git commit`, `db write`, `rm` e `echo x > f` viram cartão, e Negar recusa.
2. Na mesma sessão, `git log`, `rg`, `db query … LIMIT 5` e `ssh <host> 'cat …'` passam sem cartão; o `AskUserQuestion` continua funcionando.
3. Um subagente (`Agent`) da Investigação também é travado (Edit recusado).
4. Os critérios 1 e 2 valem numa sessão da vps-dev, com as ferramentas do painel funcionando lá.
5. Investigação → Análise troca na mesma sessão: o id não muda, a pílula muda e a trava continua.
6. `entregar` grava a entrega; o detalhe mostra o bloco e a faixa de concluir; Concluir encerra as sessões e a demanda fica concluída; o estado sobrevive a reiniciar o painel.
7. Passar para Livre abre uma sessão Livre na mesma demanda com o pedido e a entrega no primeiro pedido e encerra a de leitura; nela, `Edit` passa como hoje.
8. Cada turno grava o modo (`turno.modo`).
9. Uma sessão Livre abre como hoje, sem hook.
10. `npm test` passa, com testes da trava numa tabela de comandos que passam, perguntam e são recusados. A tabela inclui todos os buracos achados na revisão: `ls & rm -rf src`, `env rm -rf src`, `find . -delete`, `find . -exec rm {} +`, `fd . -x rm`, `rg --pre rm foo .`, `sed -n 'w f' a`, `awk 'BEGIN{print "x" > "f"}'`, `sort -o f a`, `git branch -D main`, `git grep -Orm TODO`, `git diff --output=f`, `git -c core.pager=rm log`, `GIT_EXTERNAL_DIFF=x git diff`, `ssh -o ProxyCommand=x h ls`, `ssh h -oProxyCommand=x ls`, `ssh h ls ';' rm -rf x`, `ls >&f`, `cat <>f`, `echo \'; rm -rf src; echo \'`, `echo $'\'' ; rm -rf src ; echo $'\''`, `git diff ${X:=--output=f}`, `ls *(e:'rm -rf src':)`, `cat =(rm -rf src)`, `file -C -m x`, `find d {-delete,-print}`, `git diff {--output=f,HEAD}`, `rg {--pre=rm,foo} .`, `rg --hostname-bin=x foo`, o comando de três linhas `ls # '` / `rm -rf src` / `'` e `Agent` com `isolation` (recusa).

## 5. Riscos

- **Comando de leitura fora da lista**: vira cartão, não buraco. A lista cresce com o uso.
- **Configuração do próprio repositório**: `git diff` e `git log` podem rodar um `diff.external` ou um `textconv` configurado no `.git/config` do projeto. É configuração sua, não do agente; o agente não tem como gravá-la sem cartão.
- **Nome de arquivo que vira opção**: `rg foo *` num repositório com um arquivo chamado `--pre=sh` passa a opção pelo glob. Só o próprio repositório faz isso; o agente não grava arquivo sem cartão.
- **`ssh` para um alias qualquer**: passa se o comando remoto passar na lista; o alias não é conferido contra o `config.json`.
- **Atualização do SDK ou do CLI** muda nomes de ferramentas ou o contrato dos hooks: os testes da trava listam os nomes, e a Task 1 é a prova a repetir.

## Não verificado

- Se um hook que devolve `ask` faz o SDK chamar o `canUseTool` mesmo com o modo auto do settings, ou se o classificador do auto decide. Se o classificador decidir, o hook espera o cartão ele mesmo.
- Se o hook que devolve `{}` deixa o `AskUserQuestion` e o modo auto como hoje.
- Se o callback dos hooks e o servidor `createSdkMcpServer` funcionam igual numa sessão da VPS (pelo ssh).
- Se `onFailure: 'block'` é aceito pelo `claude` 2.1.326 da vps-dev.
- Qual `timeout` o matcher aceita para esperar o cartão.
- Se o `PreSkillShellCommand` chega ao callback do host.
- Que o Bash do Claude Code roda no shell do usuário (zsh no Mac), como a trava supõe.

A Task 1 do plano prova esses pontos antes de qualquer outra tarefa.

### Resultado da Task 1 (07/12/2026, haiku, `claude` 2.1.332 no Mac e 2.1.326 na vps-dev, pasta `melibee`)

Conferido na Task 1 do plano, nas duas máquinas, com o `permissionMode` `auto` no `init`:

- `ask` do hook **chega ao `canUseTool`** no modo auto, com o motivo em `decisionReason` ("prova: ask"); Negar no `canUseTool` recusa o comando. **Variante A.**
- `{}` deixa o modo auto como hoje (`whoami` rodou sem cartão) e o `AskUserQuestion` continua pelo `canUseTool` (resposta "Verde" chegou).
- `deny` recusa e o motivo chega ao agente ("PreToolUse:Bash hook error: prova: deny").
- Hooks e `createSdkMcpServer` funcionam pelo ssh na vps-dev: o servidor `painel` aparece `connected` (`source: sdk`) e `mcp__painel__entregar` gravou a entrega nas duas.
- `onFailure: 'block'` é aceito pelo 2.1.326 da vps-dev e pelo 2.1.332 do Mac.
- `timeout: 86400` no matcher vale: o hook esperou 70 s e o `allow` passou (`uname` rodou).
- O `PreSkillShellCommand` chega ao callback do host com o comando da skill (`echo skill-prova-rodou`), e o `deny` impede o comando (só no Mac).
- O shell do Bash é o zsh nas duas máquinas (`/bin/zsh` no Mac, `/usr/bin/zsh` na vps-dev).
- O hook vale dentro do subagente: o `ls` do `Agent` chega com `agent_id` e é negado (nas duas, numa sessão à parte, porque o haiku se recusou a delegar um comando já negado no mesmo turno).
- **Não previsto:** ao terminar, o subagente chama a ferramenta `SubagentHandback` (no `BUILTIN_TOOL_NAMES` do SDK 0.3.337), que passa pelo `PreToolUse` com o `agent_id` do subagente. Pela regra "qualquer outra: pergunta", todo subagente terminaria num cartão. **Decisão do dono (07/12):** `SubagentHandback` passa (entrou na lista da 3.3).

## Revisão

Revisor independente em 07/12, contra o código da branch do PR 2 e o `sdk.d.ts` 0.3.337. Achou e esta versão corrigiu:

- **Buracos na trava** (todos com exemplo, agora na tabela do critério 10): `&` de fundo, `env`, `find -exec/-delete`, `fd -x`, `rg --pre`, `sed w/e`, `awk` com `>` e `|`, `sort -o`, `uniq` e `tree -o`, `git branch -D`, `git tag -d`, `git remote`, `git --output`, `git grep -O`, prefixo `A=b`, `ssh -o ProxyCommand` e a junção de argumentos do `ssh`, comandos de skill pelo `PreSkillShellCommand`, redireção ambígua. A lista de leitura encolheu e passou a listar o que pode, não o que não pode.
- **`passa` → `allow`** desligava o classificador do auto e podia quebrar o `AskUserQuestion`: agora `passa` → `{}`.
- **Hook com `onFailure: 'block'` no Livre** podia quebrar sessões Livre num CLI antigo: agora o hook é só das sessões de leitura.
- **Entrega de 100 000 caracteres contra `MAX_PEDIDO` de 4000**: o pedido fica curto e a entrega vai anexada pelo motor.
- **Proposta e resposta à entrega só em memória**: agora em `sessao.proposta_*` e `entrega.respondida_em`.
- **"Esperando você" contra a ferramenta que responde na hora**: o agente encerra o turno e o estado vem do banco.
- **Instrução como mensagem separada ou prefixo**: prefixo do primeiro pedido, um turno.
- **Segunda rodada** (exemplos testados com `touch` numa pasta de rascunho): barra invertida e `$'…'` mudam onde a aspa fecha; expansão `${X:=--output=f}` esconde a opção; zsh executa por `*(e:…:)` e `=(…)`; `Agent` com `isolation` escapa do hook; `file -C` grava; proposta de sessão encerrada deixava a demanda em "sua vez". Agora: `\`, `$`, `(` e `)` fora de aspas simples perguntam; `Agent` com `isolation` é recusado; `file` saiu da lista; a proposta só conta em sessão viva e o encerrar a limpa.
- **Terceira rodada**: chaves fora de aspas (`find d {-delete,-print}` apagou a pasta no teste) e `#` de comentário com aspa dentro (o bash roda a linha do meio). Agora `{`, `}` e `#` no começo de palavra perguntam, e o `rg` tem lista de opções permitidas. O revisor aprovou com essas mudanças.
- Recomendações aceitas: nomes exatos das ferramentas do painel, `turno.modo` dos turnos antigos, Opus só como padrão, a mudança na 4.10 registrada, a VPS com o servidor MCP na Task 1.
