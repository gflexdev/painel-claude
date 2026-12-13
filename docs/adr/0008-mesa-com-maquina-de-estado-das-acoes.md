---
status: accepted
---

# A Mesa controla o estado das próprias Ações e confere o efeito no Dev-flow e no Woodpecker

Substitui em parte o ADR 0007 (11/12/2026). Usando a Mesa, o dono não sabia se um clique tinha valido: a **Ação**
terminava quando a sessão do Claude acabava, a **Caixa** só mudava na medição seguinte da Fila (até 20 min depois)
e a mesma história aparecia em três lugares com estados diferentes (a ação na gaveta, a **Demanda**, a **Sessão**).

Decidimos que o painel tem a máquina de estado da **Ação** (registrada, aguardando, executando, confirmando,
validada, **Divergência**, cancelada), gravada antes de rodar, com histórico que nunca se apaga. Desde o clique a
**Change** aparece no **Efeito esperado** da Ação, marcado como "confirmando". O Dev-flow continua sendo o único juiz
do estado da **Change**: a Ação só valida quando ele confirma o efeito. O que ele não confirma no prazo vira
**Divergência**, que só o dono resolve. Na Mesa, a Ação substitui a **Demanda** e é dona das **Sessões** que abre.
A exceção é a falha certa do próprio ato (#126): a execução que o Reexecutar pediu e que o Woodpecker mostra vermelha
vira Divergência sem esperar o prazo. O verde dela, sozinho, não valida: ainda espera o `deploy_*` do Dev-flow.

Como conferir a cada 30 s pelos scripts do plugin é lento demais, o painel **lê** o Dev-flow pelo cliente oficial
que o plugin `jp` traz (`devflow-cliente`), com o login do plugin no Mac. Os **atos** continuam saindo pelo `jp`
(os comandos das sessões e os scripts), e a Fila pelo `--summary` enquanto depender da medição do git do clone.

O painel também fala direto com a API do Woodpecker da Onebeat, para mostrar os passos e o log do Pipeline e para
reexecutá-lo (como uma Ação). O verde do Woodpecker não valida nada: quem fecha a Release é o Dev-flow.

A regra do ADR 0007 continua: o painel não calcula passo, vez ou trava de uma **Change**. Ele projeta o efeito do que
pediu e confere.

## Opções consideradas

- **O painel decidir o estado da Change e só sincronizar com o Dev-flow.** Recusada: é o erro do ADR 0023 da
  Onebeat, com duas telas discordando de quem é a vez.
- **Ler o Pipeline só pelo Dev-flow (commit statuses no GitHub).** Mais simples e sem token novo, mas sem passos,
  sem log e sem reexecutar.
- **Um cliente próprio da API do Dev-flow, inclusive para os atos.** Copiaria as travas (Train única, Sessão de
  passo) que estão no plugin.

## Consequências

- O painel passa a depender do pacote `devflow-cliente` do plugin. Versão nova do plugin pode mudar os comandos ou o
  formato, e o painel avisa quando faltar um campo que ele lê.
- O painel guarda um token do Woodpecker da Onebeat. Ele é um segredo novo, só no Mac e nunca no navegador.
- A Sessão do motor passa a pertencer a uma Demanda ou a uma Ação.
- A Mesa pede `devflow reread` das Changes paradas no Pipeline (5c e 7c) há mais de 15 min, no máximo a cada 20 min
  cada uma, antes de ler a Fila: o Dev-flow só vê a execução verde que veio depois de uma cancelada quando relê o PR.
  Cada releitura gasta cota do GitHub.
- O Reexecutar é recusado quando a branch tem uma execução mais nova de outro commit: a antiga publicaria código
  antigo.
