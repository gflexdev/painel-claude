---
status: accepted
---

# Clawd de estrelas único, com o corpo na cor da situação

No redesign Clawdboard (04/12/2026), o **Clawd** de poeira de estrelas passa a ser o único personagem de todas as
**Telas**, e o corpo inteiro dele fica na cor da **Situação**. Até aqui o Clawd era sempre laranja e a situação ia
no chão embaixo dele, porque uma mancha de cor no rosto parecia lágrima (`public/clawd.js`). Com o corpo todo
colorido não há mancha. A cor sozinha não basta para quem não distingue cor, por isso as poses de hoje continuam
(anda rodando, acena esperando você, comemora ao terminar, dorme parado). Saem os outros cinco estilos (Robô,
Bichinho, Fantasminha, Astronauta, Selo) e a escolha de estilo por aparelho.

## Consequências

- A cor do projeto e a do corpo por sessão deixam de existir no personagem; o projeto aparece só no texto e nos
  grupos dos Quadros.
- O ícone de atividade que ficava ao lado do Clawd (bash, pergunta, web) vira o texto da atividade ("Editando",
  "Na web").
- Cada **Tela** desenha o mesmo Clawd do seu jeito: SVG no painel web, pixels no display, sprite no relógio,
  imagem parada no widget; e os loops em vídeo (gerados no Higgsfield) só no painel web, nas telas grandes.

## Opções consideradas

- **Laranja fixo, situação só no anel:** guarda a identidade do Clawd laranja, mas a situação some nas Telas
  pequenas, onde o anel tem 2 px.
- **Manter os seis estilos:** mais escolha para o dono, cinco vezes mais desenho para levar ao display e ao relógio.
