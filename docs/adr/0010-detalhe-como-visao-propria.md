---
status: accepted
---

# O Detalhe vira uma visão própria e aposenta o painel lateral e as folhas de baixo

Diverge dos quadros Web-Detalhe, Cel-Pedido e Cel-Pergunta (15/12/2026). O **Detalhe** era um painel lateral ao lado
da visão (no celular, uma folha de baixo de três tipos: detalhe, pedido e pergunta) que empilhava tudo numa coluna de
460 a 600 px, com dois scrolls: o do painel e o da conversa da **Sessão do motor**. Rolando a conversa até o fim, quem
passava a rolar era o painel, e as ações sumiam embaixo dela. Com os Modos, a Entrega e a Investigação da Mesa, o
dono passou a conduzir **Sessões** por ali, não só a olhar em que pé estavam.

Decidimos que o **Detalhe** é uma visão como a Mesa ou Finanças, com endereço `#/sessao/<id>`. No painel largo, em
três colunas: a lista compacta (trocar de **Sessão** sem sair), a conversa no centro com um scroll só, e uma coluna
fixa à direita com o que descreve a **Sessão** (o loop da Situação, Sessão, Demanda, Família, Subagentes). No
celular, tela cheia, com a coluna da direita numa folha aberta pelo ⓘ. O pedido que espera você é o último item da
conversa, com os botões presos no pé. O voltar do Chrome volta à visão de origem, e o link de uma **Sessão** pode ser
mandado e recarregado.

As decisões em detalhe estão em `docs/estudos/spec-detalhe.md`; o trabalho, nas issues #190 a #194.

## Opções consideradas

- **Painel lateral mais largo, com um scroll só.** Resolvia o scroll, mas tudo continuava numa coluna: a conversa
  disputando largura com código e diffs, e as ações longe dela.
- **Janela por cima da visão, quase a tela toda.** Sem endereço e sem trocar de Sessão; o dono voltaria à visão a cada
  troca.
- **Manter a folha de baixo no celular.** Pensada para olhar e responder rápido; com o teclado aberto e a conversa
  inteira, arrastar a folha e rolar o texto brigam. O caso rápido continua rápido na tela cheia: o Aviso abre no
  pedido, com Permitir/Negar no pé.

## Consequências

- O Detalhe deixa de ser um `dialog`: os lugares que o abrem (Quadros, Agora, Mapa, Famílias, Mesa, arquivadas,
  Aviso) passam a ir ao endereço, e o fechar vira o voltar.
- Sem a visão ao lado. O que o dono vê enquanto conduz são as outras **Sessões** na lista, não o Mapa ou os Quadros.
- Saem os quadros Web-Detalhe, Cel-Pedido e Cel-Pergunta como referência, a folha de três tipos e o `sheet-resize`
  do Detalhe. Os quadros novos (Web-Sessao, Cel-Sessao e os de pedido, Passos e estados) entram no canvas antes do
  código.
- A **Sessão** de fora também mostra a conversa, lida do transcript, o que pesa mais que o resumo de antes.
