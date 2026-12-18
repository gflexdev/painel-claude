---
status: accepted
---

# O contexto do projeto se divide: o do código no repositório, o do dono nas Fichas, que chegam só pelo painel

A sessão do painel entendia o projeto às vezes sim, às vezes não: o único contexto que recebia era o `CLAUDE.md` da
pasta daquela máquina. Os repositórios dos clientes são de outras pessoas também, que trabalham sem o painel (umas com
agentes, outras à mão).

Decidimos dividir o contexto pela natureza dele. O que é do código (stack, comandos, arquitetura, convenções) fica no
`CLAUDE.md`/`AGENTS.md` do repositório, versionado, do time. O que o código não diz fica no painel, em duas **Fichas**
de **Blocos** fixos: a do **Cliente** (Quem é, Pessoas, Rede e acesso, Bancos, Regras do cliente) e a do **Projeto**
(O que é, Repositórios, Ambientes, Dependências, Como trabalhamos aqui, Pontos de atenção). O painel entrega as Fichas
no começo de cada Sessão do motor, em qualquer Máquina; nenhum arquivo do painel vai para as Máquinas nem para os
repositórios.

## Consequências

- A sessão aberta à mão, fora do painel, fica sem as Fichas. O caminho para ela, depois, é o painel servir as Fichas
  por MCP pelo Endereço do painel.
- O Cliente vira cadastro (antes era um texto no projeto) e não precisa de pasta. A rede do projeto passa a ser a do
  Bloco Rede e acesso da Ficha do cliente, não um padrão do caminho.
- Projeto de vários repositórios tem uma pasta-mãe que os junta, para a Sessão principal ver todos; ela nunca é um
  repositório. O que liga os repositórios fica no Bloco Repositórios e no de Dependências.
- O Bloco Repositórios dá papel e stack de cada repositório numa linha: é a única parte técnica da Ficha, e cobre o
  repositório de outro time sem `CLAUDE.md`.

## Opções consideradas

- **Tudo no banco do painel**, código incluído: duas versões da mesma stack, uma envelhece; as sessões fora do painel
  ficariam sem o contexto técnico.
- **O painel escrever as Fichas como `CLAUDE.md`** na pasta do Cliente e na pasta-mãe de cada Máquina (o Claude Code
  lê os das pastas de cima): no projeto de um repositório só o arquivo cairia dentro do repositório do cliente, onde
  um agente ou um colega o comitaria; o worktree fora da pasta-mãe o perderia; e três Máquinas teriam arquivos a
  manter em dia, dormindo ou não.
- **Pasta-mãe versionada** (um repositório de contexto por cliente): já foi tentado, e o Claude não acertava em qual
  repositório fazer branch e commit.
