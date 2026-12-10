# Briefing para o Claude Design: Dev-flow Mesa

10/12/2026. Para colar no canvas do redesign do Clawdboard no Claude Design, como quadros novos ao lado dos que já
existem (Fundamentos, Situações animadas, Quadros, Agora, Mapa). As decisões estão em `mesa-dev-flow.md`; os
termos, no `GLOSSARY.md`. Tudo abaixo da linha é o pedido.

---

## O que é

Uma página nova do Clawdboard, **Dev-flow Mesa**: a mesa de trabalho de quem revisa e publica código em quatro
repositórios de um cliente. Cada repositório é uma **raia**; cada raia tem quatro **caixas** em fila, ligadas por
setas: **👀 Revisar → 🚀 Staging → ⏳ Validação → 📦 Production**. Cada caixa guarda as **Changes** (PRs em voo)
que estão naquele passo. Clicar numa caixa abre ao lado a lista das Changes dela, com as ações. Cada ação (revisar
um PR, publicar uma ou várias Changes) abre uma sessão do Claude, que aparece na caixa como um **Clawd** na cor da
**Situação** dela, até o passo acabar.

O sentimento: uma pequena fábrica que você vê andar. Dá para bater o olho e saber onde está o trabalho, o que está
rodando e onde ele precisa de você. A referência de usabilidade é um mapa de fluxo com caixas ao vivo (caixa acende
pelo pior estado dentro dela, fichas andam pelas setas, uma pílula "sua vez" leva direto à decisão), mas no visual
do Clawdboard, não no de outra ferramenta.

## Linguagem visual (já existe, use só estes tokens)

- Fundo: céu noturno, `--cb-ceu-gradiente` (#1B1F4A → #0E1024 → #080917). Só tema escuro.
- Vidro: `--cb-vidro-*` no menu, no topo e na gaveta; vidro fosco `--cb-fosco-*` nas caixas e cartões; vidro aceso
  `--cb-aceso-*` (coral) **só** onde espera você.
- Fontes: Unbounded só em números grandes e títulos; Instrument Sans no texto; JetBrains Mono só em código (nomes de
  branch, comandos).
- Situações: esperando você `#FF6B7A`, rodando `#FFC24D`, terminou `#7FB2FF`, erro `#E070FF`, parada `#5BD6A0`,
  encerrada `#5E6280`.
- Modos já com cor: Investigação `#5BD6E0`, Análise `#B79CFF`. **Proponha duas cores novas** para os modos
  **Revisão** e **Publicação**, que não briguem com as Situações nem com estes dois.
- O **Clawd** de poeira de estrelas é o único personagem: corpo na cor da Situação, poses (anda rodando, acena
  esperando você, comemora ao terminar, dorme parado). Ele representa sempre uma sessão, nunca uma Change.
- Espaços `--cb-esp-*`, cantos `--cb-raio-*`, movimento `--cb-ease-saida`, 150/300 ms.

## Os quadros a desenhar

1. **Mesa no desktop (a visão principal).** Topo com o título, os contadores somados (14 para revisar · 18 HML ·
   3 PROD), a hora da última medição ("medido há 8 min", ↻) e a pílula **"sua vez · 3"**. Embaixo, as quatro raias
   (BETA, FRONTEND, HER-BETA, HER-FRONTEND), cada uma com a cor do projeto num detalhe discreto, o nome e as chaves
   pequenas "vigiado" e "automático". As caixas mostram: o número grande de Changes, os Clawds das sessões rodando
   nela (até 3, depois "+N"), o selo ⏸ das que estão em Espera e o ✋ das que esperam você. A caixa ⏳ Validação é
   mais apagada: é a vez de outra pessoa e não tem botão. Setas entre as caixas, com fichas que andam quando uma
   Change muda de caixa.
2. **Caixa Revisar aberta.** Gaveta de vidro à direita, com a lista: número do PR, título (corta no fim), "review
   em #1176 · staging ↗", autor, rodada (1ª, 2ª), tempo parada (<1h, 40h, 2d), e os botões **▶ review** (principal),
   "no Mac / na VPS" (secundário, no hover). Estados de linha: "🔄 em review · Mac · há 12 min" com o Clawd da
   sessão; "rascunho pronto: aprovado · 1 achado" com **Publicar review** e **Descartar**; "em review por @bia desde
   10:40" (outra pessoa, sem botão). No topo da gaveta, **▶ revisar 14**. No pé, "Rascunhos sem uso · 2" com
   Descartar.
3. **Caixa Staging aberta com uma Train rodando.** Faixa no topo da gaveta: "Train · Mac · 4 de 12 · rodando" com
   o Clawd e uma barra de progresso das Changes (as que já subiram, a atual, as que faltam). Enquanto ela roda, as
   linhas não têm ▶. Linhas com 🔗 Bundle de 2, "Pipeline em HML" com ⟳. Subgrupo **⏸ Em Espera · 5** ("esperando
   uma dependência de Release"): cada linha diz o que a segura ("espera jaguar-plus#3110, merged; a migração de lá
   ainda não foi aplicada") e tem **▶ conferir a linha**; "publicar assim mesmo" só no hover; **▶ conferir todas 5**
   no subtítulo.
4. **Caixa Production aberta, sem Train.** Linhas com **▶ release** e, no topo, **▶ Train (2)**.
5. **Estados da raia.** (a) Você não é Maintainer neste repositório: raia só para ler, com a frase. (b) Login do
   Dev-flow vencido na VPS: aviso na raia com "entrar no Dev-flow". (c) Dev-flow fora do ar: as caixas ficam com o
   último dado, apagadas, e "dados de há 40 min · ↻ tenta de novo". (d) Tudo em dia: raia vazia que comemora em
   silêncio (um Clawd dormindo, "nada esperando você").
6. **Uma Demanda que acabou.** O Clawd comemora na caixa e vira um cartão breve: "Review #1175 publicado ·
   aprovado · ↗", ou "Train Staging: 11 subiram, 1 parou (Pipeline vermelho no #1052)", com "abrir a sessão".
7. **"+ repositório" e o bloco Dev-flow na página do Projeto.** Lista dos Projetos com topologia fora da Mesa; no
   Projeto, as chaves "Na Mesa", "vigiado" e "automático".
8. **Celular (PWA, ~390 px).** As raias empilhadas: cada repositório é um bloco com as quatro caixas compactas numa
   linha (só número e selos). Tocar numa caixa abre a lista em tela cheia, com os mesmos botões. O Aviso "BETA · 2
   novas para revisar · 1 validada para PROD" e a tela que ele abre.

## Interação e efeitos

- A caixa acende pelo estado mais urgente dentro dela: esperando você (vidro aceso coral) > erro > rodando > nada.
- Ficha animada na seta quando uma medição move uma Change de caixa; o número da caixa conta até o novo valor.
- O Clawd da sessão nasce na caixa quando você aperta ▶ e comemora quando o passo acaba.
- Hover na caixa mostra um resumo (as 3 mais antigas); clique abre a gaveta; Esc ou clique fora fecha, sem perder a
  rolagem.
- Movimento reduzido: nada anda, só a cor muda.
- Desempenho: nada de `backdrop-filter` em área grande (só na gaveta e no topo), animação de seta com `steps()`,
  e tudo para quando a aba fica escondida.

## Dados de exemplo (reais, de 10/12)

- **BETA:** Revisar 14 (#1175 "feat(smart-replenishment): mínimo em valor por loja e dia no envio", rodada 2, <1h;
  #1163 40h; #1016, #1050, #1061 2d…). Staging 13, Train rodando 4/12, Em Espera 5 (#955, #1170, #1168, #1019,
  #542). Validação 6. Production 2 (#984, #1179) e 1 em Espera (#991).
- **FRONTEND:** Revisar 0. Staging 4 (#469 Pipeline em HML, #647 Bundle de 2, #657, #669), Train na VPS. Production
  0, Em Espera 2 (#667, #639). Rascunhos sem uso 4.
- **HER-BETA:** Revisar 3, uma esperando você. **HER-FRONTEND:** Revisar 1, Production 1.

## Palavras

Use: Mesa, raia, caixa, Change, Revisar, Staging, Validação, Production, Train, Em Espera, rascunho, sua vez,
vigiado. Evite: Desk, dashboard, kanban, tarefa, ticket, status (diga Situação), deploy (diga publicar).

## Fora deste pedido

Alerta, fechar o ciclo, "com os autores", as Changes de quem escreve o código, notícias e o relógio.
