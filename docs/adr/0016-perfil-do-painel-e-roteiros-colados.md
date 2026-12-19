---
status: accepted
---

# A Sessão do motor carrega o Perfil do painel, não a configuração da Máquina, e o Roteiro vem colado no pedido

A Sessão do motor carregava a configuração de cada Máquina "como no terminal". As três são diferentes: o `CLAUDE.md`
global vai de 3,5 KB a 14 KB, os plugins mudam (a vps-dev tem o ECC e não tem o ponytail) e a vps-dev tem umas 45
skills soltas. A mesma filha se comportava e custava diferente conforme a Máquina. E uma skill instalada só entra no
contexto se o agente achar que a descrição combina com o pedido: aposta.

Decidimos que a Sessão do motor ignora a configuração global da Máquina e carrega o **Perfil do painel**, que mora no
código do painel: os plugins e skills de trabalho, as **Regras do painel** e os **Roteiros**. A sessão começa com três
camadas, nenhuma deixada para o agente escolher: as Regras do painel (o papel, a Demanda, o Ticket, a Máquina;
perguntar e entregar só pelas ferramentas; escrever só no worktree), que não mudam no meio da sessão; as Fichas
([ADR 0013](0013-fichas-so-pelo-painel.md)) com o `CLAUDE.md` do repositório; e o Roteiro do papel (principal, filha de
Ticket, Análise da ficha), colado pelo painel no primeiro pedido, como já se faz com o da Investigação de uma
Divergência. O Modo segue como prefixo da mensagem, porque troca no meio da sessão.

## Consequências

- Mudar o comportamento do agente é um PR no painel, que vale para as três Máquinas no mesmo deploy.
- O que servia do `CLAUDE.md` global muda de lugar: as regras do `db` vão para as Regras do painel; o mapa dos
  servidores da OAB, para a Ficha do cliente.
- As sessões abertas à mão em cada Máquina seguem a configuração dela.
- Pergunta escrita no meio do texto não põe a sessão em esperando você (#212): as Regras do painel mandam perguntar
  pela ferramenta, e o turno que acaba sem a Entrega que o modo pede aparece como "terminou sem entrega".

## Como o Perfil liga (sonda do #238, 2026-12-19)

Uma sonda rodou o `claude` numa pasta temporária no mac-m4 e na vps-dev. `settingSources: ['project']` deixa de fora
o settings.json do usuário, o `CLAUDE.md` global e as skills soltas. O `CLAUDE.md` do repositório continua, porque é
do projeto. O `enabledPlugins` passado nas settings da linha de comando liga, entre os plugins instalados na Máquina,
só os da lista (`src/perfil-painel.js`), sem depender do caminho deles em cada Máquina. O plugin que falta numa
Máquina fica de fora sem erro, e o Detalhe avisa qual é. Na vps-dev o primeiro turno caiu de 83,6 mil para 19,7 mil
tokens de entrada.

Decisões do dono no mesmo Ticket:

- **Plugins:** mattpocock-skills, ponytail, jaguar-plus, qa-system e log-job. O log-job é obrigatório, porque é dele
  que saem os relatórios de cobrança.
- **Modo auto**, fixado pelo Perfil e igual em toda Máquina. As regras de auto mode de cada Máquina saem.
- **O log-job lê a chave da própria Máquina:** `LOG_JOB_URL` e `LOG_JOB_API_KEY` saem do `env` do settings.json de
  lá, e só elas. Numa Máquina remota a leitura acontece lá, e o valor nunca passa pela linha do ssh.
- **Saem os conectores do claude.ai e a memória automática**, que mudam conforme a conta e a Máquina
  (`ENABLE_CLAUDEAI_MCP_SERVERS=false`, `CLAUDE_CODE_DISABLE_AUTO_MEMORY=1`).

## Opções consideradas

- **A configuração de cada Máquina, como antes**: comportamento e custo mudam com a Máquina.
- **O painel sincronizar a configuração global das Máquinas**: mexe no uso à mão de cada uma, e na vps-dev outras
  coisas dependem do que está lá.
- **Os Roteiros como skills instaladas**: o agente decide se carrega; é o "às vezes entende" que se quer acabar.
