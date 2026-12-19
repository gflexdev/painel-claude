# Clawdboard

Mostra as sessões do Claude Code do Mac (e de máquinas ligadas a ele) e deixa o dono agir nelas de longe, por
várias telas. Antes se chamava Painel Claude; o repositório e o serviço ainda têm o nome antigo.

## Linguagem

### Sessões

**Sessão**:
Uma conversa do Claude Code que o painel enxerga, aberta no terminal, no app do Claude ou numa máquina remota.
_Evitar_: agente, conversa, chat

**Situação**:
Em que pé a sessão está: rodando, esperando você, terminou, erro, parada ou encerrada.
_Evitar_: status, estado

**Esperando você**:
Situação de uma sessão parada num pedido de permissão, numa pergunta ou num plano para aprovar.
_Evitar_: bloqueada, pendente

**Terminou**:
Situação de uma sessão cujo turno acabou e que o dono ainda não viu.
_Evitar_: concluída, pronta

**Em movimento**:
Sessão que está rodando, esperando você, com erro ou com terminou ainda não visto, e não arquivada.
_Evitar_: ativa, aberta

**Família**:
Uma **Sessão principal** e as **Sessões filhas** que ela abriu, com as filhas das filhas.
_Evitar_: árvore, grupo

**Sessão principal**:
A **Sessão** que abriu as outras de uma **Família**.
_Evitar_: mãe, pai, raiz

**Sessão filha**:
Uma **Sessão** aberta por outra; tem **Situação** própria e pode ter filhas. Na **Demanda**, só a **Sessão principal**
abre filhas, e a filha não abre outras (Spec #223).
_Evitar_: filha (sozinho, quando houver dúvida), sub-sessão

**Subagente**:
Um ajudante que uma **Sessão** chama dentro dela; não é uma **Sessão**, não tem **Situação** nem **Clawd**.
_Evitar_: agente, filha

**Demanda**:
O trabalho que o dono pede ao painel, com título e projeto (a **Análise da ficha** do **Cliente** é dele, sem projeto).
Vive além das sessões que trabalham nela.
_Evitar_: tarefa, ticket

**Spec da demanda**:
A issue do GitHub que descreve o que uma **Demanda** vai construir, com os **Tickets** como sub-issues. Opcional: a
**Demanda** pequena não tem.
_Evitar_: PRD, plano (é uma **Entrega** da **Análise**)

**Ticket**:
Uma sub-issue da **Spec da demanda**, um pedaço que se entrega sozinho, com os **Tickets** que o bloqueiam pela
dependência nativa do GitHub. Livre quando todos os que o bloqueiam estão fechados. Mora no GitHub: o painel mostra e
age, nunca guarda nem calcula o estado dele.
_Evitar_: tarefa, item; e nunca "ticket" para a **Demanda** inteira

**Sobra**:
Um worktree, uma branch local ou uma branch remota que uma **Demanda** deixou numa **Máquina**. O painel limpa só as
Sobras que ele mesmo criou; nunca as de trabalho que não subiu ao GitHub.
_Evitar_: lixo, resto, órfão

**Mapa da demanda**:
A lateral da página de uma **Demanda** com **Spec**: os **Tickets** em ordem, feitos, livres ou bloqueados (e por
quem), a **Sessão filha** de cada um e o PR. De um **Ticket** livre se abre a filha dele.
_Evitar_: kanban, board, to-do

**Change**:
O trabalho em voo num repositório do fluxo do Dev-flow (Onebeat), do PR aberto até a entrega, identificado pelo
PR de produção. Mora no Dev-flow, que diz o estado, a vez e o próximo passo; o painel mostra e age, nunca guarda
nem calcula esse estado. O nome fica em inglês, como no plugin `jp`.
_Evitar_: demanda, tarefa, PR (sozinho)

**Mesa**:
A página "Dev-flow Mesa" do painel: a Fila de Maintainer de cada repositório do fluxo do Dev-flow que o dono
acrescentou, em três grupos (revisar, publicar em Staging, publicar em Production), e as **Ações** que o dono
pediu nela. É a Desk do plugin `jp`, de vários repositórios numa tela só.
_Evitar_: Desk, FlowDesk, fábrica, painel de revisão

**Ficha da Change**:
O que a **Mesa** mostra de uma **Change** ao abri-la, pela busca por PR ou por uma caixa: por que ela está onde
está, o Track, o tempo no passo, a Espera, o Bundle e o histórico, tudo como o Dev-flow responde.
_Evitar_: detalhe, card do PR, página da demanda

**Raia**:
Uma linha da **Mesa**: um repositório do fluxo do Dev-flow, que no cadastro é o par (projeto, repositório). O
projeto sem repositórios é uma raia só, com o nome dele; o com repositórios tem uma por repositório ligado, com o nome
"projeto · repositório". Entra na Mesa pela chave Na Mesa da página do projeto.
_Evitar_: trilha, faixa, linha do repositório

**Ação**:
Um pedido do dono na **Mesa** (revisar, publicar, validar, reprovar, conferir, descartar, reexecutar o Pipeline), registrado pelo painel antes de rodar, com
quem pediu, quando, por quê e sobre o quê. Tem estado próprio, que o painel controla, até o Dev-flow confirmar o
efeito ou ela falhar; nunca some. O estado da **Change** continua sendo o que o Dev-flow diz.
_Evitar_: comando, job, tarefa

**Efeito esperado**:
O estado em que uma **Ação** deixa a **Change** (em revisão, subindo para Staging). A **Mesa** mostra a **Change**
nele desde o clique, marcado como "confirmando", até o Dev-flow confirmar. Enquanto a **Ação** está ativa, ela não
pode ser pedida de novo sobre a mesma **Change**.
_Evitar_: estado otimista, previsão

**Divergência**:
Uma **Ação** cujo **Efeito esperado** o Dev-flow não confirmou no prazo ou contradisse, ou que parou de dar sinal de
vida enquanto executava. Fica visível, com marca de
alerta, até o dono resolver à mão; nunca se resolve sozinha. Sai de dois jeitos: tentar de novo (uma **Ação** nova,
ligada a ela) ou dar por resolvida, com uma nota de por quê.
_Evitar_: alerta (é do Dev-flow), erro, falha silenciosa

**Andamento**:
A parte fixa da **Mesa** onde o dono acompanha as **Ações** ativas e as **Divergências** de todas as **Raias**. Agir
é sempre a partir da **Change** (linha da gaveta ou **Ficha da Change**) ou, em lote, da **Caixa**; acompanhar é no
Andamento.
_Evitar_: faixa, fila, log

**Sincronia da Raia**:
Há quanto tempo a **Raia** leu o Dev-flow: "sincronizado há 40 s", "sincronizando…" durante a leitura, ou
**desatualizada**, com o motivo, quando a leitura é velha demais ou o Dev-flow não responde. Nenhuma **Change** muda
de **Caixa** sem uma leitura que a **Sincronia** mostre.
_Evitar_: status, atualizado em

**Movimento de fora**:
Um passo numa **Change** que o painel não pediu (Sessão de passo aberta pelo app, Train de outra pessoa, o mod do
`jp`). Aparece na **Ficha da Change** e no **Andamento** e tira o ▶ da **Change**, mas não é uma **Ação**.
_Evitar_: ação externa, ação de terceiro

**Caixa**:
Um dos quatro passos que a **Mesa** desenha em cada **Raia**: Revisar, Staging, Validação e Production, com o
número de **Changes** ali, os selos (sua vez, em Espera, rascunhos sem uso, alerta) e a gaveta que abre a lista.
_Evitar_: coluna, etapa, grupo

**Modo**:
Como uma sessão trabalha numa demanda: **Livre**, **Investigação**, **Análise**, **Revisão** ou **Publicação**.
Implementação chega depois. Investigação e Análise trocam entre si na mesma sessão; de um deles para o Livre, numa sessão nova da demanda.

**Livre**:
O modo em que o dono conduz a sessão pelo painel, num worktree próprio, na **Máquina** dela.

**Investigação**:
Modo de só leitura que procura a causa e entrega achados e uma proposta de correção ou de receita. Também investiga
uma **Divergência**, a pedido do dono: a sessão pertence à **Ação** e entrega a causa, a **Origem**, a saída que ela
recomenda e a nota. Quem sai da **Divergência** continua sendo o dono.

**Origem**:
De onde veio a causa de uma **Divergência**, segundo a **Investigação**: o painel (ele errou), a máquina (ssh, VPS
fora), o Dev-flow (o `jp` ou o Dev-flow não deram o sinal esperado) ou o trabalho (a **Divergência** é real: Pipeline
vermelho, PR recusado).
_Evitar_: categoria, tipo de erro

**Análise**:
Modo de só leitura que entrega plano, spec ou decisões. A **Análise da ficha** entrega, em vez disso, a proposta da
**Ficha** (o tipo ficha) e não troca de modo.

**Revisão**:
Modo em que o dono, como Maintainer, revisa o PR de uma **Change** no clone, sem worktree, e publica o review com
o OK dele. Sem **Trava de leitura**.

**Publicação**:
Modo em que o dono, como Maintainer, sobe uma ou várias **Changes** para Staging ou Production pela Train do
Dev-flow, no clone, sem worktree. Sem **Trava de leitura**.
_Evitar_: deploy, esteira (é a de entrega do painel)

**Trava de leitura**:
O hook do painel nas sessões de Investigação e Análise: recusa `Write`, `Edit`, `NotebookEdit` e `EnterWorktree`,
deixa passar a lista de leitura e pede o cartão Permitir/Negar para o resto.
_Evitar_: modo plan

**Entrega**:
O que uma sessão de leitura entrega à demanda pela ferramenta `entregar`: achados, proposta, plano, spec ou
decisões. A mais nova sem resposta pede "Concluir a demanda?". A da **Análise da ficha** é a proposta da **Ficha**,
**Bloco** a **Bloco**, e se responde na **Ficha**, não pela faixa de concluir. Na **Investigação** de uma **Divergência**, ela leva às
duas saídas da **Divergência**.
_Evitar_: relatório

**Regras do painel**:
O que toda **Sessão do motor** sabe desde o começo, igual em toda **Máquina**: o papel dela (principal ou filha), a
**Demanda**, o **Ticket** e a **Máquina**; perguntar e entregar só pelas ferramentas do painel; escrever só no
worktree dela. Não muda no meio da sessão.
_Evitar_: prompt, instruções gerais

**Perfil do painel**:
O que uma **Sessão do motor** carrega no lugar da configuração da **Máquina**: os plugins e skills de trabalho, as
**Regras do painel** e os **Roteiros**. Mora no código do painel, igual para toda **Máquina**; nada dele vai para o
repositório de um **Projeto**. As sessões abertas à mão em cada **Máquina** seguem a configuração dela.
_Evitar_: configuração, settings

**Roteiro**:
O passo a passo de um papel (ser **Sessão principal**, ser filha de um **Ticket**, fazer a **Análise da ficha**,
investigar uma **Divergência**), versionado no painel e colado pelo painel no primeiro pedido da sessão. Nunca fica
para o agente decidir se carrega.
_Evitar_: skill (sozinho), prompt

**Recado do painel**:
O que o painel conta a uma **Sessão do motor** sem ser um pedido do dono, numa mensagem à parte que a conversa mostra
recolhida, como o **Roteiro**: a **Sessão filha** que o dono abriu pela página da **Demanda** vai à **Sessão principal**
assim (#245). Não é o **Aviso**, que vai ao aparelho do dono.
_Evitar_: aviso, nota

**Sessão do motor**:
Sessão aberta e conduzida pelo próprio painel (pelo Agent SDK), com a conversa no detalhe.
_Evitar_: sessão do SDK

**Desligada**:
Sessão do motor sem processo, porque o painel reiniciou ou o `claude` caiu. A conversa está guardada e a próxima
mensagem a retoma; o turno que rodava não volta.
_Evitar_: parada (é outra Situação), morta

**Detalhe**:
A visão de uma **Sessão**, onde o dono a conduz: a conversa, o pedido que espera você, as ações e o que descreve a
**Sessão**. Serve à **Sessão do motor** e à de fora.
_Evitar_: modal, modal do agente, painel lateral

**Passo**:
Uma ferramenta que a **Sessão** usou num turno (leu, editou, rodou), com o que ela mudou ou devolveu.
_Evitar_: tool, ação (é a da **Mesa**)

**Fila**:
Um recorte das sessões que o dono escolhe para ver só elas: esperando você, vigiadas, agendadas ou arquivadas.
_Evitar_: filtro, aba, lista

**Checkup**:
O agente que confere a **Mesa** enquanto há **Ação** em andamento, e também na hora em que uma regra do painel acusa
algo preso. Só lê e avisa: o diagnóstico vai num **Aviso**, e quem age é o dono. Uma **Divergência** sozinha não o
mantém rodando: ela já está na tela esperando o dono, e quem a explica é a **Investigação**.
_Evitar_: monitor, vigia (é **Vigiar**), alarme

**Auditoria**:
O agente que olha de tempos em tempos o que se repetiu na **Mesa** e no painel e abre issues de melhoria, sem
duplicar as que já existem. Lê também as **Investigações** de **Divergência**: a mesma causa de **Origem** painel
repetida vira issue. Não age na **Mesa** nem manda **Aviso**.
_Evitar_: relatório, revisão (é **Revisão**)

### Avisos

**Vigiar**:
Pedir ao painel que mande um **Aviso** quando uma sessão chegar a terminou, esperando você ou erro, ou quando entrar
**Change** nova num grupo da **Mesa** de um repositório.
_Evitar_: marcar, acompanhar, seguir

**Repositório vigiado**:
Um repositório da **Mesa** que o dono escolheu vigiar: cada medição que achar **Change** nova para revisar, para
Staging ou para Production gera um **Aviso** só, juntando tudo.

**Sessão vigiada**:
Uma sessão que o dono escolheu vigiar, até ela chegar a terminou ou erro; só ela gera **Avisos**.

**Aviso**:
A notificação que o painel manda ao celular do dono, e que o relógio repete no pulso.
_Evitar_: notificação, alerta, push

### Telas

**Tela**:
Um lugar onde o dono vê as sessões e age nelas: painel web, display da bancada ou relógio.
_Evitar_: cliente, dispositivo

**Ajustes**:
As chaves que liberam agir pelas **Telas** (mensagens, abrir sessões, fechar e apagar, agir nas máquinas); valem
para todas elas.
_Evitar_: configurações, preferências

**Este aparelho**:
O que vale só para uma **Tela**, como receber **Avisos** nela.
_Evitar_: Ajustes (para o que é de um aparelho só)

**Clawd**:
O personagem de poeira de estrelas que representa uma **Sessão** em toda **Tela**.
_Evitar_: agente, bichinho, robô, avatar

### Acesso de fora

**Endereço do painel**:
O único endereço por onde as **Telas** e as **Máquinas remotas** chegam ao painel de fora do Mac:
`https://painel.gflex.dev`.
_Evitar_: link do Tailscale, ts.net, URL pública

**Túnel**:
A conexão que o Mac abre até a Cloudflare (o `cloudflared`), por onde chega todo pedido feito ao **Endereço do
painel**. Ele entra no painel por uma porta só dele.
_Evitar_: proxy, Funnel, port forwarding

**Access**:
A porta da Cloudflare que confere quem é antes de um pedido seguir pelo **Túnel**: login com **Segundo fator**
para pessoas e **Chave de aparelho** para aparelhos.
_Evitar_: Zero Trust, firewall

**Segundo fator**:
A passkey (ou o código TOTP) do dono guardada no 1Password, que o **Access** pede depois do código por e-mail.
_Evitar_: MFA, 2FA (na conversa com o dono)

**Chave de aparelho**:
A credencial de um aparelho que não faz login (relógio, display, **Máquina remota**) no **Access**: um par
Client-Id/Secret por aparelho, que se revoga sozinho. Os aparelhos são uma lista fechada: `relogio`, `bancada`,
`vps-dev` e `macbook`. Não substitui o token do painel; vale junto com ele.
_Evitar_: service token, senha

### Máquinas

**Máquina**:
Um computador cujos números o painel lê: o **Mac do painel** e cada **Máquina remota** da lista. Pode ter sessões ou
não.
_Evitar_: servidor, host

**Mac do painel**:
O Mac onde o painel roda; a **Máquina** lida sem ssh. O nome que aparece na tela vem do `nomeLocal` do `config.json`
("Mac" sem ele); o id é sempre `mac`. Quando o texto diz só "o Mac", é ele.

**Máquina remota**:
Uma **Máquina** que o painel alcança pelo ssh: uma VPS (Linux) ou outro Mac (ADR 0011). As sessões de lá chegam
pelos hooks remotos e o motor abre sessões lá pelo ssh.
_Evitar_: servidor remoto, nó

**Carga**:
O quanto uma **Máquina** está apertada, juntando processador, memória e disco: normal, alta, crítica ou sem
leitura.
_Evitar_: status, situação, saúde

**Sem leitura**:
Carga de uma **Máquina** que o painel não conseguiu ler; nunca conta como normal.

**Espera por vaga**:
A **Ação** da **Mesa** que não achou **Máquina** livre: fica na fila, na ordem em que foi pedida, e abre
na primeira que liberar. Dá para cancelar enquanto espera.
_Evitar_: fila de jobs, backlog

**Escolha da máquina**:
A sugestão de onde abrir uma **Sessão filha** de uma demanda: entre as **Máquinas** que têm a pasta do projeto, alcançam a rede dele
e não estão no limite de sessões nem com **Carga** crítica, a de menor **Ocupação**; no empate, o Mac. Dá para abrir
em outra; o painel diz por que não a sugeriu.
_Evitar_: balanceamento, roteamento

**Ocupação**:
O quanto uma **Máquina** está tomada, para a **Escolha da máquina**: o maior entre as sessões vivas sobre o limite
dela e o peso da **Carga** (normal 0; alta e sem leitura, meio).
_Evitar_: uso, lotação

**Teste de rede**:
Uma conexão TCP de 2 s, a cada 30 s, de cada **Máquina** ao host de uma rede (a VPN de um cliente): alcança, não
alcança ou não testada. A rede de um projeto é a do **Bloco** Rede e acesso da **Ficha do cliente** dele; internet não
é testada.
_Evitar_: ping, health check

### Projetos

**Cliente**:
Para quem é o trabalho (a OAB-RJ, a Onebeat, a própria GFLEX), com uma **Ficha do cliente**. É cadastro, não pasta:
não precisa de pasta própria nas **Máquinas**.
_Evitar_: empresa, conta

**Ficha do cliente**:
O que vale para todo **Projeto** de um **Cliente**, nos **Blocos** Quem é, Pessoas, Rede e acesso, Bancos (os nomes
do catálogo `db`, nunca a senha) e Regras do cliente. Nunca se repete na **Ficha do projeto**.

**Projeto**:
Um trabalho que você cadastrou no painel, de um **Cliente**, com uma pasta em cada máquina onde existe e os
repositórios de dentro que fazem parte dele. A demanda abre na pasta dele.
_Evitar_: repositório (um projeto pode ter vários).

**Pasta do projeto**:
Onde o Claude abre numa máquina. Pode ser um repositório ou uma pasta-mãe com vários.

**Ficha do projeto**:
O que o painel sabe de um **Projeto** e o código não diz, nos **Blocos** O que é, Repositórios (papel e stack de
cada um numa linha), Ambientes, Dependências, Como trabalhamos aqui e Pontos de atenção. É do dono, não do
repositório, e vai curta para toda sessão que o painel abre no projeto. Como rodar, testar e a arquitetura interna
ficam no repositório.
_Evitar_: contexto (sozinho), descrição, metadados

**Bloco**:
Uma parte fixa de uma **Ficha**, com título e texto livre. Toda **Ficha** do mesmo tipo tem os mesmos **Blocos**, na
mesma ordem; o que não se aplica diz "nada específico", para se saber que foi pensado. Depois dos fixos, a **Ficha**
pode ter **Blocos** a mais, com o título que o dono der.
_Evitar_: campo, seção

**Apelido**:
Um nome do log-job que pertence a um projeto sem ser repositório dele. Exemplo: `oabrj-intranet`.

**Sem projeto**:
O que o painel ou o log-job viu e não cai em nenhum projeto cadastrado.

### Finanças

**Finanças**:
A visão do painel com o dinheiro do dono (a Casa e a GFLEX), lido do serviço `financas` (repositório
`gflex/financas`, com o glossário próprio). Só no painel web: nunca no display da bancada nem no relógio.
_Evitar_: banco, carteira

**Chave de Finanças**:
A passkey guardada no 1Password que destrava **Finanças** por 15 minutos ([ADR 0009](docs/adr/0009-financas-so-com-a-passkey-do-1password.md)).
Uma por endereço (o localhost do Mac, o **Endereço do painel**). O painel de teste não pede.
_Evitar_: senha de Finanças, PIN

**Aviso de finanças**:
O **Aviso** que antecipa um aperto de dinheiro (débito sem saldo, conta fixa, parcela de compromisso). Não leva
valores no texto, porque aparece na tela bloqueada e no relógio; o valor fica em **Finanças**.

**Divergência de Finanças**:
Um item da fila que o serviço `financas` não conseguiu conferir sozinho: não bate, falta dado ou falta classificar.
Mora na área Divergências de **Finanças** e sai quando se resolve no lugar que ela indica ou quando o dono a dá por
conferida, com nota opcional. Não é a **Divergência** da Mesa: o nome e o ⚠ se repetem de propósito (pede atenção,
não é "espera você"), mas a saída é "dar por conferida", não "dar por resolvida". Na tela de Finanças, só
"Divergência" basta.
_Evitar_: pendência, alerta

## Relações

- O Dev-flow é o juiz do **Efeito esperado** de toda **Ação**; o Woodpecker só mostra e reexecuta o Pipeline. Pipeline
  verde no Woodpecker sem o Dev-flow confirmar ainda é "confirmando"; vermelho na execução que o Reexecutar pediu é
  **Divergência** (ADR 0008)
- Reexecutar um Pipeline é uma **Ação** como as outras, com registro e **Efeito esperado**
- Toda mudança de estado de uma **Ação** fica no histórico dela, que nunca se apaga
- Uma **Ação** cuja **Máquina** sumiu nunca reabre sozinha em outra; com o Dev-flow fora, o prazo de confirmação
  para de contar e nenhuma **Divergência** nasce disso

- Cada pedido de Maintainer sobre uma **Change** (revisar, publicar em Staging, publicar em Production) é uma
  **Ação**, não uma **Demanda**; a **Ação** tem zero **Sessões** (script puro), uma, ou várias (tentar de novo).
  Uma **Change** pode ter várias **Ações**, e uma **Ação** de publicação em lote toca várias **Changes**
- Na **Mesa** só aparece o estado da **Ação**; a **Situação** da **Sessão** dela é detalhe
- O **Detalhe** nunca mostra o valor de um segredo, nem num **Passo** nem numa resposta; não há como revelar pelo
  painel

- Um **Aviso** sai sempre de algo vigiado: uma **Sessão vigiada** ou um **Repositório vigiado**; o que não é
  vigiado nunca gera **Aviso**
- A sessão que a **Mesa** abre nasce **vigiada**
- O **Repositório vigiado** avisa só da **Change** que entrou num grupo; a que só mudou de linha ou já estava lá,
  não
- Um **Aviso** nasce de uma mudança de **Situação** para terminou, esperando você ou erro
- Também nasce um **Aviso** quando o turno acaba deixando só comandos em segundo plano (um servidor de dev, um
  build): a sessão continua rodando para o painel, mas o dono fica sabendo que o resto acabou
- O **Aviso** de terminou ou erro encerra a vigia; os de esperando você e de comando em segundo plano não, e a
  sessão continua **vigiada**
- Subagente ou workflow em segundo plano não gera **Aviso**: a sessão vai acordar de novo sozinha
- Para ser avisado de novo depois de terminou, o dono vigia a sessão outra vez
- Uma **Sessão vigiada** tem uma vigia só, a mesma em todas as **Telas**
- O dono vigia pelo painel web (na sessão, ou ao mandar um pedido ou abrir uma sessão nova) e pelo relógio;
  o relógio só vigia, não aprova nada
- O relógio mostra só sessões **em movimento**, até 8, na ordem de urgência
- Cada **Aviso** vai a todo aparelho que deu licença para recebê-lo; o relógio recebe repetindo o celular
- A cor do **Clawd** é a **Situação** da **Sessão**; a pose dele diz o mesmo de outro jeito (anda rodando, acena
  esperando você, comemora ao terminar, dorme parado), para quem não distingue a cor
- O CB de poeira é a marca do Clawdboard e nunca representa uma **Sessão**; quem representa a **Sessão** é sempre
  o **Clawd**
- Todo pedido de fora passa pelo **Túnel** e pelo **Access**; o painel aberto no próprio Mac (`127.0.0.1`) não passa
- Cada aparelho que não faz login tem a sua **Chave de aparelho** e o seu token do painel; perder um aparelho é
  revogar as duas coisas dele, sem mexer nos outros
- Os Ajustes só mudam pelo painel aberto no próprio Mac, nunca pelo **Endereço do painel**
- A **Carga** de uma **Máquina** é a pior entre processador, memória e disco
- O painel mostra a pior **Carga** entre as **Máquinas**; **sem leitura** pesa como alta, para uma **Máquina**
  que sumiu não passar por tranquila
- **Carga** alta ou crítica não gera **Aviso**: **Aviso** continua nascendo só de **Sessão vigiada**
- Ver a **Carga** e o que pesa numa **Máquina** é sempre livre; agir nela (limpar, encerrar processo, reiniciar
  container) só com o ajuste ligado no Mac, e só pelo painel web
- Uma **Máquina** sem a rede do projeto, no limite ou com **Carga** crítica não é sugerida na **Escolha da
  máquina**, mas pode ser escolhida assim mesmo
- A **Sessão principal** de uma **Demanda** roda sempre no **Mac do painel**: é a ponta fixa da **Demanda**, alcançável
  de qualquer lugar, de onde o dono retoma o trabalho. As **Sessões filhas** rodam onde a **Escolha da máquina**
  sugerir. Todo **Projeto** deve ter pasta no **Mac do painel**
- Quando o **Mac do painel** não alcança a rede do **Cliente**, a **Sessão principal** pede o que depende dela (banco,
  servidores) a uma **Sessão filha** numa **Máquina** que alcança
- Uma **Sessão filha** de **Demanda** nasce de dois jeitos: a **Sessão principal** propõe, com o porquê, ou o dono
  pede. Nos dois, o dono escolhe a **Máquina** num cartão, com a sugestão da **Escolha da máquina** marcada; nada abre
  sem o clique dele
- Quando uma **Sessão filha** acaba o turno, a **Sessão principal** acorda sozinha com o resumo dela (o que fez e o que
  falta, pela ferramenta `relatar`), a branch e o commit. O turno sem relato chega como "terminou sem relato", com o fim
  da resposta da filha
- Toda sessão que escreve código tem worktree próprio, criado na **Máquina** dela a partir da branch base no GitHub;
  **Revisão** e **Publicação** são as únicas no clone, sem worktree. Investigação e Análise só leem e não precisam
- O worktree não passa de uma **Máquina** a outra; o que passa é a branch, pelo GitHub. Uma branch tem um escritor só
  por vez, e quem continua um trabalho parte do commit que a sessão anterior subiu, não da pasta dela
- O painel sabe de cada sessão a **Máquina**, o worktree, a branch e a base: é por eles que a página da **Demanda**
  diz onde está cada pedaço do código
- A sessão que escreve sobe a branch ao fim de cada turno, com o prefixo `painel/`, para outra **Máquina** poder
  continuar e para nada se perder se a dela dormir
- Encerrar uma **Sessão filha** limpa o worktree dela, se tudo subiu. Concluir a **Demanda** limpa as **Sobras** de
  todas as **Máquinas**; a branch remota sem PR mergeado só sai com o OK do dono. **Sobra** com trabalho que não subiu
  nunca se apaga: fica na página da **Demanda**. **Máquina** fora do ar fica com a limpeza pendente até voltar, e a
  **Sobra** aparece também na **Carga** dela
- Os transcripts das sessões não são **Sobra**: ficam, para a sessão poder ser retomada
- Toda **Sessão do motor** começa com três camadas: as **Regras do painel**, as **Fichas** (do **Cliente** e do
  **Projeto**) com o `CLAUDE.md` do repositório, e o **Roteiro** do papel dela. Nenhuma depende de o agente achar que
  precisa; o **Modo** vem à parte, porque troca no meio da sessão

- O que é do código (stack, comandos, arquitetura, convenções) mora no `CLAUDE.md`/`AGENTS.md` do repositório,
  versionado, e chega igual a toda **Máquina** pelo git; a **Ficha do projeto** nunca repete isso. O repositório é de
  outras pessoas também, que trabalham sem o painel; a **Ficha** é só do dono
- Um **Projeto** com vários repositórios tem uma pasta-mãe que junta todos, para a **Sessão principal** enxergar os
  repositórios juntos; o que é de todos eles (como se ligam, quem depende de quem) fica na **Ficha do projeto**. A
  pasta-mãe nunca é um repositório: branch, commit, worktree e PR são sempre de um repositório de dentro. Uma
  **Demanda** que mexe em dois repositórios tem branch e PR em cada um
- O painel manda nos **Clientes** dele. O cliente que o log-job dá a um projeto só serve à sugestão de **Sem
  projeto**: casa com o **Cliente** de mesmo nome (sem diferença de maiúsculas) ou sugere criá-lo; o log-job não muda
- A **Análise da ficha** é uma **Demanda** no modo **Análise**: lê o projeto (ou, na do **Cliente**, os projetos dele) e entrega uma proposta por **Bloco**, que
  o dono aceita, edita ou descarta **Bloco** a **Bloco**. Escreve só na **Ficha**, nunca no repositório, e roda só
  quando o dono pede
- O painel só enxerga o que a sessão devolve por uma ferramenta dele (`entregar`, `propor_modo`, `propor_saida`) ou
  por um pedido do próprio Claude Code (permissão, pergunta, plano). Pergunta escrita no meio do texto não põe a
  sessão em **esperando você**: para o painel, ela não existe
- Uma sessão de **Demanda** ou de **Ação** que acaba o turno sem a **Entrega** que o modo pede aparece na página do
  dono dela como "terminou sem entrega", com o caminho até o **Detalhe**; nunca fica parada em silêncio
- As **Fichas** chegam à sessão só pelo painel, quando ele a abre. Nenhum arquivo do painel fica nas **Máquinas** nem
  nos repositórios dos **Projetos**: o repositório é de outras pessoas também, e elas não saberiam que mexem em algo do
  painel. A sessão aberta à mão, fora do painel, fica sem as **Fichas**

## Exemplo de conversa

> **Dev:** "A sessão do deploy pediu permissão no meio do caminho. Vai **Aviso**?"
> **Dono:** "Só se ela for **vigiada**. Se eu não vigiei, ela aparece em **esperando você** nas **Telas**, mas
> o celular fica quieto."
> **Dev:** "E se era **vigiada**, depois que eu aprovo ela para de avisar?"
> **Dono:** "Não. Ela continua **vigiada** até terminar; aí chega o último **Aviso** e a vigia acaba."

## Ambiguidades resolvidas

- "painel" era o nome do produto e o de uma **Tela**: o produto é **Clawdboard**; "painel web" continua sendo a
  **Tela** do navegador e do celular.

- "marcar" servia tanto para vigiar quanto para "marcar como vista" (tirar o terminou): o primeiro agora é
  **Vigiar**; o segundo continua sendo "ver" a sessão.
- "notificação" é também o nome do evento `Notification` dos hooks do Claude Code: o que o painel manda ao
  celular é **Aviso**.
- "passo" também aparece na **Mesa** (as **Caixas** são os passos de uma **Change**): sozinho, **Passo** é o de uma
  **Sessão**; o da **Change** é a **Caixa**.
- "acompanhar" já nomeia a parte do painel onde se lê o detalhe da sessão, por isso não serve para **Vigiar**.
