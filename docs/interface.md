# Interface do Clawdboard

O padrão de toda Tela nova ou alterada no painel web e no celular. As decisões de produto estão no
[plano do redesign](redesign/plano.md); os termos, no [GLOSSARY](../GLOSSARY.md). O `test/estilo.test.js` confere a
parte que dá para medir: se ele falha, a mudança saiu do padrão.

## Fonte da verdade

1. **O canvas** ([Claude Design](https://claude.ai/artifact/Ft3RMSivNa8XTas3AMNXFL), privado; cópias de alguns quadros
   em `docs/redesign/`). Tela que tem quadro segue o quadro, inclusive no texto.
2. **As decisões do plano**, quando divergem do quadro (ex.: a cabeça da Mesa faz de topo; os botões de agir são
   neutros).
3. **Este arquivo e o código que já existe**, para o que o canvas não desenhou. Tela sem quadro copia a Tela vizinha
   mais parecida, nunca inventa um estilo novo.

## Plataforma

- **Só Chrome** (desktop, Android e o app instalado). Safari e Firefox estão fora do suporte.
- **Só tema escuro** (`color-scheme: dark` em `tokens.css`).
- **Larguras:** celular até 720 px, painel largo de 721 px em diante; a folha de baixo abre inteira em tela com menos
  de 700 px de altura. Nada rola de lado de 320 a 1440 px.
- JS e CSS puros, sem framework nem biblioteca de componentes; cada área tem seu `.css` e seu `-view.js` em `public/`.

## Tokens (`public/tokens.css`)

Nada de valor solto: o teste recusa o que estiver fora destas regras.

| O quê | Como | Exceção |
|---|---|---|
| Cor | `var(--cb-*)`; com transparência, `rgb(var(--cb-<cor>-rgb) / .2)` ou `color-mix()` | `#000` em máscara (só vale o alfa) |
| Cor no JS (SVG, canvas) | o hex de um token, igual ao de `tokens.css` | `sw.js` (página sem rede) |
| Letra | `var(--cb-letra-*)`, em rem | `em` e `%`, que seguem o pai |
| Fonte | `var(--cb-fonte-titulo)` (Unbounded: números grandes, contadores e títulos), `var(--cb-fonte-texto)` (Instrument Sans), `var(--cb-fonte-codigo)` (JetBrains Mono a 400: só código) | |
| Canto | `var(--cb-raio-*)`; dentro de uma caixa, o de dentro = o de fora menos o recuo | até 3 px (fio, ajuste óptico) |
| Espaço | `var(--cb-esp-*)` (passo de 4 px) | até 3 px. Ainda não conferido pelo teste |
| Tempo | `--cb-rapido` (resposta ao toque), `--cb-normal` (abrir), `--cb-lento` (entrada de conteúdo novo), `--cb-viagem` (deslocamento grande: zoom do Mapa) com `--cb-ease-saida` | laço (`infinite`) e quadro a quadro (`steps()`) têm ritmo próprio |

Precisa de um valor que não existe? Crie o token em `tokens.css`, com um comentário dizendo onde ele é usado, em vez
de escrever o valor no componente. Cor nova que também vai para o JS entra no teste do mesmo jeito.

## Cor e Situação

- As cores das Situações (esperando você, rodando, terminou, erro, parada, encerrada) só representam Situação. A
  variante `-texto` é a de letra pequena.
- A exceção é o estado da Ação na Mesa (selo e Andamento), que é o mesmo trabalho visto de fora: executando usa o
  rodando, confirmando o terminou, Divergência o erro com ⚠, e aguardando e registrada ficam neutros. O Movimento de
  fora também é neutro, com a borda tracejada, no Andamento e na Ficha. O selo sempre
  traz o texto (o Efeito esperado ou o estado), nunca só a cor. A pílula ⚠ N do topo da Mesa usa o erro e não tem o
  halo do coral: a Divergência pede atenção, mas não é "espera você".
- O estado **Terminou sem entrega** da Demanda (#240: a sessão de leitura acabou o turno sem entregar) usa a cor do
  terminou no chip da página do Projeto e na pílula do Detalhe, com o texto inteiro: a sessão terminou, e o texto diz
  o que faltou. Não é "espera você" (sem o coral nem o destaque do item). Na página do Projeto ele vem logo depois da
  sua vez, e o item ganha **Ver no Detalhe**, que abre a sessão que terminou. Sem quadro no canvas: usa as peças da
  página do Projeto (chip, botão do item).
- A Sincronia da Raia (o selo na coluna do nome e a nota do cartão no celular, Web-Mesa-Acoes e Cel-Mesa-Acoes) é a
  outra exceção: "sincronizando…" usa o terminou (como o selo vigiado), "desatualizada · motivo" o rodando-claro, com a
  borda âmbar no cartão do celular, e "sincronizado há X" fica neutro. O texto diz o estado; a cor só o reforça.
- **O Passo no Detalhe** (#190, spec-detalhe 8): o diff usa `--cb-diff-menos` e `--cb-diff-mais`, cores de código
  apagadas e fora das Situações, só de reforço: o sinal − e + vem sempre escrito. O Passo com erro usa o erro (⚠, o
  ícone e o verbo em `--cb-erro-texto`), fora do grupo recolhido e já aberto: como a Divergência, pede atenção, não é
  "espera você".
- **Pipeline cancelado** (um push mais novo ou alguém no Woodpecker parou a execução) não é erro: marca ↷, texto
  "cancelado", cor neutra, sem a cor da falha e sem contar como sua vez. Só vira sua vez quando a Mesa relê a Change,
  15 min ou mais depois do cancelamento, e nada publicou.
- **Em review fora da Mesa** (sem quadro): a Sessão de review de fora cujo PR já saiu de Revisar, com o registro
  ainda aberto no Dev-flow, entra no cartão em "N em review". Na gaveta de Revisar ela aparece num bloco igual ao
  "Rascunhos sem uso" (neutro, tracejado), mas já aberto e antes das linhas, com o título nas palavras do cartão, para
  quem abriu pela contagem achar o que foi contado: `#PR`, quem, máquina, há quanto tempo e "sem sinal", e o Descartar
  o registro (nome acessível com o PR). Com o descarte pedido, a linha diz "descartando o registro" e fica sem botão.
  Na linha do bloco, o texto quebra até no meio de um login longo, e o botão desce para a linha de baixo no estreito.
- **Validação** (#124, Web-Mesa-Acao-Estados): Reprovar (leve) e Validar (cheio) à direita da linha. O quadro mostra
  o campo do motivo embaixo da linha; a tela o põe na confirmação, como a nota obrigatória, com o rótulo "Por que
  reprova?", "Manter" e "Reprovar #N". O Validar também confirma antes ("Validar #N"), porque grava no Dev-flow e não
  tem volta pela Mesa.
- **Histórico das Ações** (#127): o link "histórico das Ações" fica no topo do Andamento, como no quadro
  Web-Mesa-Acoes. O quadro não desenha o histórico; ele abre na mesma gaveta (folha no celular) da Ação aberta, por
  raia, com as raias em pílulas no topo e "mais antigas" no pé. A linha é a do Andamento sem a frase, com o estado
  final no selo (validada no parada, cancelada e resolvida neutras). Sem nada em curso, o Andamento fica só com o topo
  ("nada em curso") para o link não sumir. Na página do Projeto, o bloco "Ações da Mesa" usa os mesmos chips: a
  Divergência no erro, executando no rodando, confirmando no terminou e a validada com a borda do parada.
- **Gráficos de Finanças** (gflexdev/financas#33, decidido com o dono em 14/12) são a outra exceção, só dentro de um
  gráfico de Finanças: 6 cores de série (`--cb-fin-serie-1` a `-6`, o categórico da skill `dataviz` no tom escuro,
  validado contra o céu) e o cinza de "Outras" (`--cb-fin-outras`), para o que passa de 6. A cor segue a coisa (a
  Categoria, o contrato), nunca a posição, e não muda com o filtro; com mais de uma série há legenda, e a tabela
  equivalente sempre. Fora delas, o gráfico usa as regras daqui: a linha de saldo na tinta suave, o abaixo de zero no
  erro (a falta de saldo), entrada e saída só com o sinal.
- **A Divergência orienta a saída** (Web-Mesa-Acao, sem quadro para isto): abaixo de "Esperado" e "O Dev-flow
  mostra", o bloco "O painel já vê" diz o Efeito que a Mesa já enxerga (o rascunho do review pronto, as Changes da
  Train que subiram) e "O que fazer" recomenda a saída pelo motivo (`saidaRecomendada` em `mesa.js`). O botão cheio é
  o recomendado: com o Efeito à vista, nunca "Tentar de novo"; perdido o contato, vencido o prazo ou com só parte do
  Efeito à vista, nenhum dos dois é cheio, porque o dono confere antes (com parte à vista, o texto pede ver o que falta,
  nunca "nada indica que o trabalho foi feito"). No review, o texto avisa que a linha volta a mostrar ▶ Publicar review.
  "Dar por resolvida" nunca fica desligado pela nota vazia: o clique põe o foco na nota e diz o que falta.
- **Investigar a Divergência** (#174, sem quadro): no pé do bloco "O que fazer", uma dica apagada à esquerda e o botão
  neutro **Investigar** à direita (quebram em duas linhas no estreito). Só aparece com o Ajuste Abrir sessões. O clique
  abre a Sessão de Investigação no Mac, ou a que já existe, e leva ao detalhe dela; com ela aberta, a dica diz que o
  Investigar volta para a Sessão dela. Enquanto abre (a conta do Claude pode levar 30 s), o botão diz "Abrindo…" e fica
  `aria-disabled`, para o foco não sair dele; a falha fica no bloco, no erro, em `role="alert"`. O Aviso da Divergência
  tem o botão Investigar, que abre a Ação e pede a Investigação (`#/mesa/<raia>/acao/<id>/investigar`); o endereço volta
  ao da Ação logo depois, para recarregar não pedir de novo.
- **A recomendação da Investigação** (#176, sem quadro): o bloco "Causa, pela Investigação" ("Causa provável" na
  inconclusiva) fica entre "O painel já vê" e "O que fazer": a causa como valor, o porquê (ou "Faltou ver: …") embaixo e
  a Origem apagada. A saída dela vence a do motivo: resolver ou refazer é o botão cheio, a inconclusiva não deixa nenhum
  cheio. No resolver, a nota dela entra no campo uma vez por recomendação, e só se o dono não escreveu outra coisa; o
  que vai no "Dar por resolvida" é o que está no campo. Nada sai da Divergência sem o clique do dono.
- **O coral é só de quem espera você.** Encerrar, Fechar, Apagar e o botão das confirmações são neutros: quem protege
  é a confirmação.
- O laranja da marca (`--cb-marca`) é do CB e nunca representa uma Sessão.
- Contraste: texto comum 4,5:1, texto grande e ícone 3:1 sobre o fundo real (vidro sobre o céu).

## Navegação

- **Menu largo:** as visões, as Filas e as **Máquinas** (o item abre a Carga, com as barras da pior Máquina ao lado).
- **Auditoria** (#138): visão própria (`#/auditoria`) sob o título **Sistema**, a seção das telas em que o painel olha a
  si mesmo. Com alarme aberto, um ponto no erro (`--cb-alarme`) à direita do item (no trilho, no canto do ícone), com
  o texto "N alarmes abertos" para o leitor de tela e a dica. É o erro, não o coral: como a Divergência, o alarme pede
  atenção, mas não é "espera você". Sem quadro no canvas, a tela usa as peças da página do Projeto (vidro, item, chip).
  Na Mesa o topo sai e o medidor da Carga some com ele; o item do menu é o caminho que fica.
- **Finanças** (Web-Financas, Cel-Financas e Financas-Estados): visão própria (`#/financas`) sob o título **Pessoal** (antes do Sistema, que fica por último, junto das Máquinas), a
  seção do que é do dono e não do trabalho. Mostra, com três ações só: o **Enviar extrato** de cada Conta manual
  (Financas-Extrato, Cel-Financas-Extrato, #151) e o **Corrigir** e o **Classificar** de uma Transação nos Gastos do
  mês (Web-Financas-Gastos, Financas-Gastos-Estados, #153). O resto entra conversando com o agente. Cores: a **falta de
  saldo** usa o erro (`--cb-erro`, `-texto`: atenção, não o coral de "espera você"), no cartão do Aviso e no saldo que
  fica negativo (que também leva o sinal −); a **transferência** e a **parcela** são neutras (lembrete, não alarme);
  **entrada e saída** levam só o sinal (+ e −), sem cor; o saldo com mais de 10 dias fica apagado e a nota embaixo diz
  por quê. O Aviso no aparelho nunca leva valor (tela bloqueada). No celular as contas viram linhas compactas que abrem
  os movimentos, com a seta › (como a Carga) no lugar do marcador nativo, e as tabelas medem as colunas pelos números;
  os Avisos guardam o título e a frase inteiros da tela larga (o quadro Cel-Financas encurtava; aqui o texto diz o que
  fazer e até quando, e isso não cabe numa linha); os tamanhos do quadro caem nos tokens de letra mais próximos (24 px do saldo → `--cb-letra-titulo`).
- **Áreas de Finanças** (gflexdev/financas#32, quadros Web-Fin-Resumo e Cel-Fin-Resumo): sete áreas, cada uma na sua
  rota (`#/financas` é o Resumo; `#/financas/contas`, `/extrato`, `/gastos`, `/cartoes`, `/compromissos`,
  `/divergencias`), e o voltar do Chrome volta de área. O topo (período e "lido há") e a faixa da Chave são os mesmos em
  todas. No painel largo, abaixo do topo, uma fileira de abas que são links (`<nav>` com `aria-current="page"` na
  aberta), neutras como os filtros. No celular não há abas (sete não cabem em 320 px): o Resumo termina na lista das
  áreas, linhas com › (como a Carga), e cada área abre como subtela com o link "‹ Finanças" e o nome da área, que
  recebe o foco; de volta ao Resumo, o foco vai à linha da área. No painel largo, o link que leva a outra área deixa o
  foco na aba dela (o item que o endereço pede, quando há, ganha o foco por cima). Cada área desenha o vazio dela (por que está vazio e o
  próximo passo); o que leva a outra área (o Nenhum Gasto da GFLEX leva a Contas, onde fica o Enviar extrato) é um
  botão neutro na caixa. O Resumo tem Para você (os Avisos que já chegaram ao celular e as Divergências que não
  batem, até 5, pelo prazo; cada item com um botão neutro que leva ao lugar onde se resolve: a conta ou a Conexão em
  Contas, a parcela no Financiamento ou no Compromisso à mão, em Compromissos, a Divergência onde a área Divergências leva; o Aviso de Conexão sem valor; a
  Divergência no erro, como a falta de saldo; quando não cabe, "Ver as N Divergências" abaixo da lista; sem nenhum,
  "Nada precisa de você hoje", neutro), os quatro números do dia (o caixa de cada lado, só as contas correntes, com a
  variação desde ontem pelos saldos para trás de cada conta, só com o sinal, sem cor, e sem ela enquanto lê ou se falta
  o de alguma conta;
  as faturas dos 30 dias; o gasto da Casa no mês contra a média até o dia, a diferença em negrito, sem cor), cada um
  um link para a sua área, em 4 colunas ou 2 × 2 quando a visão estreita, e, só no painel largo, os próximos 7 dias.
  O caixa negativo usa o erro com o sinal. Contas fica com as contas de cada lado e o Enviar extrato; Compromissos com
  as parcelas sem conta e os Compromissos; os Gastos do mês ficam na área deles (no celular, a subtela só de leitura,
  abaixo). O "ir até lá" que
  chega a Contas (`?conta=`, `?conexao=`) ou a Compromissos (`?financiamento=`, `?contaFixa=`, `?compromisso=`) leva o item à vista,
  com o foco nele e a borda do foco (aberto, se é a linha da conta no celular), uma vez por endereço. A fatura de um cartão
  abre Cartões nele (`?cartao=`): o número das faturas, quando são de um cartão só, e o título do evento de fatura nos
  movimentos de Contas e nos próximos 7 dias, um link quando o serviço diz o cartão (a Fatura importada não diz).
- **Gráficos de Finanças** (gflexdev/financas#33, `financas-graficos.js`): SVG feito à mão, sem biblioteca, com três
  formas: linha em degraus, barras (empilhadas ou não, de pé ou deitadas) e bala. Cada gráfico é um `role="img"` com
  uma frase que diz a conclusão ("O caixa da GFLEX fica negativo de 16/12 a 17/12; o menor saldo é …") e um "Ver como
  tabela" logo abaixo; ao passar o mouse (ou tocar e arrastar), a mira no dia e a dica com o valor e o que houve. A
  linha não anima: a figura entra com `marcaNova`, e com "Reduzir movimento" nada se move. O primeiro uso é o **caixa
  projetado** do Resumo, depois dos números do dia: um gráfico por lado, a soma das contas correntes em degraus (a
  Conta de passagem só com as saídas), a linha do zero mais forte, o trecho abaixo de zero no erro, o rótulo de hoje e
  o do menor saldo, e um tique com o nome curto em cada fatura e parcela. O título diz que é projeção, por isso a linha
  é contínua. No celular, um lado por vez, alternado pelos botões Casa e GFLEX acima do gráfico (`aria-pressed`), a
  160 px de altura e sem os nomes dos tiques (ficam na dica e na tabela). Acima do gráfico, o seletor 30, 60 e 90 dias
  (gflexdev/financas#46, os mesmos botões de alternar): só o gráfico muda de horizonte; os Avisos, as Faturas nos
  próximos 30 dias e o resto da visão ficam nos 30. Nome de tique que encostaria no anterior some na tela (fica na
  dica e na tabela). A **barra cortada** (#39): nas barras de pé,
  a que passa do dobro da segunda maior é cortada por uma faixa inclinada da cor do fundo, com o valor escrito em cima,
  e a escala vai até um quarto acima da segunda, para os outros meses não virarem um traço. As **linhas que descem até
  zero** (#39): uma por série, na cor dela, parando no primeiro zero, com o nome no fim, cada nome um andar acima do
  outro (todas acabam no zero) e numa linha só (cortado com reticências; inteiro na dica e na tabela), e com mais de
  uma, a legenda, porque só a posição ligaria o nome à linha; mais de 4, só a soma, na tinta suave. A tabela de mais
  de 3 colunas vira, onde não cabe (o "Ver como tabela" com até 720 px: o celular e o cartão de um lado no painel
  largo), um bloco por linha com o nome da coluna em cada valor, para não passar da borda.
- **Contas** (gflexdev/financas#34, quadro Web-Fin-Contas): o cartão de cada conta lista até 5 movimentos; o resto vira
  "e mais N movimentos previstos nos 30 dias." e o link "Ver as Transações da conta no Extrato" (os movimentos são
  eventos da Projeção, e o Extrato só tem o que já aconteceu; o texto não manda procurar lá o que não está). Na Conta manual, "extrato até dd/mm" (o dia da última linha
  importada; "nenhum extrato enviado ainda" antes do primeiro) fica logo acima do Enviar extrato. Abaixo dos dois lados,
  **Conexões** (uma linha por banco: a última atualização, o consentimento e, a 15 dias de vencer ou vencido, "Renove no
  app do banco", neutro como o "falta dado"; com a última atualização falhada, "Reconecte o banco no Meu Pluggy") e **Reservas** por tipo (o total geral e o de cada grupo, com a quantidade
  de aplicações, e uma barra de uma cor só, a tinta suave, do tamanho da fração do maior grupo; a barra é só reforço e
  fica fora do leitor de tela, porque o valor está escrito). As Reservas dizem que não entram no caixa dos 30 dias.
- **Linha do saldo das Contas** (gflexdev/financas#47): no cartão de cada conta, abaixo da cabeça, a linha pequena dos
  últimos 90 dias e dos próximos 30 (`linhaPequena` de `financas-graficos.js`): em degraus, o passado contínuo, o
  futuro da projeção tracejado e a marca de hoje, na tinta suave. É a exceção ao "Ver como tabela": só a forma, sem
  eixo, dica nem tabela, porque os números ficam no cartão; o leitor de tela ouve a frase (de quanto a quanto hoje e
  quanto pela projeção). No celular fica embaixo do valor, à direita: ao lado dele o nome não caberia em 320 px. Sem
  saldo, ou se a leitura falha, a conta fica sem linha. O "Ver as Transações da conta no Extrato" abre o Extrato filtrado pela conta.
- **Área Compromissos** (gflexdev/financas#36, quadros Web-Fin-Compromissos e Cel-Fin-Compromissos): lê a sua rota
  só aberta. Três números que não são links (falta pagar, quanto sai por mês, com os Compromissos à mão,
  a parcela de vários meses dividida por eles, e quando acaba o último), em 3 colunas ou um
  embaixo do outro quando a visão estreita (seis dígitos não cabem em meia coluna de 320 px). Depois, Financiamentos (um
  cartão por contrato do banco: nome ou tipo com o final do número, credor e origem, "N de M pagas" numa barra só na
  proporção, porque 120 segmentos não cabem, e os dados numa lista: parcela, próxima, atrasada no erro e com a palavra,
  CET, término), Compromissos à mão (o cartão de antes, com "combinado à mão" e o débito automático) e as Contas fixas
  do mês numa tabela (dia, nome com o lado, a conta e o estado, e a transferência da Conta de passagem; valor com sinal,
  sem quebrar). O vazio de cada grupo diz que o cadastro é conversando com o agente. Depois dos números, **Por mês e
  até o fim** (#39), dois gráficos lado a lado (um embaixo do outro no celular): quanto sai em cada um dos próximos 12
  meses, em barras empilhadas por contrato (a parcela paga pelo valor do extrato) com as Contas fixas de saída juntas
  em cinza, e a barra do mês pesado cortada; e quanto falta pagar até o fim, uma linha por contrato (as parcelas ainda
  não pagas), um ponto por mês ou a cada tantos meses (no máximo 24) num contrato longo. Um contrato tem a mesma cor de
  série nos dois; do 7º em diante, ele vai para o cinza das Contas fixas. No celular, os 12 meses levam um nome sim, um
  não. Os Lançamentos previstos (#38) vêm depois das Contas fixas.
- **Área Cartões** (gflexdev/financas#40, quadro Web-Fin-Cartoes): lê a sua rota só aberta. Um cartão por vez,
  escolhido nos botões de alternar (`aria-pressed`; "Todos" soma, e só aparece com mais de um cartão), que quebram de
  linha em 320 px; o endereço diz o cartão (`#/financas/cartoes?cartao=<ref>`, o link das Divergências), e trocar de
  cartão troca o endereço sem nova entrada no histórico. Ao lado, de onde vem (Open Finance ou a Fatura em PDF). Dois
  números: a Fatura aberta (fecha e vence) e o Limite (o disponível, a barra do usado na tinta suave e "X de Y usados";
  a partir de 90%, a barra no erro e "limite quase todo usado" escrito). Depois, as Faturas: as fechadas, a aberta e as
  próximas em barras na mesma escala, as fechadas na tinta apagada, o já lançado na tinta suave e a estimativa pela média
  tracejada na mesma tinta (estado da Fatura não usa as cores das séries, que na mesma tela são as Categorias) (no celular, só da aberta em diante); e as Compras parceladas numa tabela (compra, "N de M"
  com a barra dos Compromissos, valor, o mês da última). No cartão da esposa, a frase de que a Fatura entra pelo agente,
  em PDF. O módulo dos gráficos ganhou a série `tracejada` (o
  previsto): só o contorno, tracejado, na cor da série, também na legenda; a cor das séries virou `currentColor`.
  Depois das parcelas, a **análise do mês** (gflexdev/financas#41, sem quadro aprovado: segue o estudo), "Análise de
  dezembro", em quatro blocos: Por Categoria (barras deitadas, cada Categoria na cor dela nos Gastos, pela série da
  Casa, e neutra enquanto a série não chega; abaixo, o que ficou em aberto, escrito), Maiores compras (até 5) e
  Assinaturas (a mesma compra, com o mesmo valor, todo mês, 3 meses seguidos), em tabelas de 3 colunas com o cartão
  embaixo da compra em Todos, a das Assinaturas com o total por ano escrito, e Parcelado contra à vista (três números:
  parcelas de meses anteriores, primeiras parcelas e à vista, com a parte do mês). Todos soma. Sem compra no mês (o
  cartão da Fatura antes da Fatura do mês), uma caixa diz por quê. As barras ganharam a cor por grupo (`cor` no
  grupo, numa série só), para a cor seguir a Categoria e não a série.
- **Área Divergências** (gflexdev/financas#44, sem quadro no canvas): a fila do serviço em três grupos, na ordem
  dele: **Não bate** (o cartão no erro e ⚠ no título, como a Divergência da Mesa), **Falta dado** e **Falta classificar**
  (neutros). Cada item diz o que não bate, a descrição e os valores (com o esperado, quando há), o que fazer e o lado
  com o dia (ou "até" o prazo), e tem dois botões neutros: o de ir até o lugar ("Ver no Extrato" com o filtro no
  endereço; "Abrir Contas", "Abrir Compromissos" e "Abrir Cartões", com o item no endereço) e **Dar por conferida**, que
  confirma ("Manter" ou "Dar por conferida") com uma nota opcional e tira o item da fila; o falta classificar não tem
  esse botão, porque some ao classificar. Depois de dar por conferida, o foco vai à frase "Dada por conferida: …"
  (`role="status"`). No celular, os botões ficam embaixo do texto, na largura toda, com 44 px. A aba mostra quantas
  estão abertas sem contar o falta classificar, com ⚠ no erro quando alguma não bate; o nome do link diz isso em
  palavras ("Divergências, 2 abertas, 1 não bate") e, no celular, a linha da área leva a mesma nota. A fila é lida em
  qualquer área, a cada minuto, por causa da contagem.
- **Chave de Finanças** (ADR 0009, sem quadro no canvas): travada, a visão mostra só uma caixa de estado com o porquê
  e um botão neutro: **Destravar com o 1Password** (ou **Cadastrar a chave no 1Password**, a primeira vez ou pelo link
  do celular). Enquanto o 1Password responde, o botão diz "Esperando o 1Password…" e fica `aria-disabled`. Em
  `127.0.0.1` o botão vira o link **Abrir em localhost**. O erro usa o resultado com ⚠ do envio do extrato, num
  `role="status"`. Destravada, uma faixa abaixo do cabeçalho diz "aberta até HH:MM" e tem o **Travar agora** e, no
  Mac, o **Cadastrar no celular**, que abre o QR (a peça do pareamento) numa caixa. Depois de destravar, o foco vai ao
  Travar agora; depois de travar, ao Destravar. No fim dos 15 minutos a tela trava sozinha e a janela dos Gastos fecha.
  O painel de teste não mostra nada disso.
- **Envio do extrato** (#151): o botão fica na conta (no celular, dentro da conta aberta, abaixo dos movimentos) e é
  neutro, como os outros de agir. O resultado fica na conta até o próximo envio, num `role="status"`: importado é
  neutro com ✓ (novas, repetidas, período e se o saldo mudou); a recusa (outra conta, arquivo inválido) e o serviço
  fora do ar usam o erro com ⚠ e começam por "Nada foi importado:". Enquanto envia, o botão fica `aria-disabled` (não
  `disabled`, como no quadro), para o foco não sair dele (#152). O que o quadro não desenhou usa o mesmo erro: o arquivo
  de mais de 2 MB (recusado no aparelho, sem enviar), o serviço que recusa o painel e a recusa que o painel não conhece,
  esta com a frase do próprio serviço.
- **Gastos do mês** (#153): seção depois dos Compromissos, com o mês próprio (‹ ›), no painel largo. A Diferença
  para a média dos 3 meses leva só o sinal; +25% ou mais fica em negrito, sem cor. Em aberto e tudo classificado são
  neutros (nada de Aviso). O Extraordinário fica à parte, de borda tracejada, fora do total e da média. Corrigir e
  Classificar abrem a mesma janela (`<dialog class="picker">`), que diz de onde veio a classificação atual; botões
  neutros, "Cancelar" e "Salvar correção" (ou "Salvar e criar Regra"). Na tela (#154): o seletor traz as Categorias
  ativas do lado; o "Hoje casa com N" é a prévia do serviço, pedida por POST (o trecho não vai na URL) depois de a
  pessoa parar de digitar e só com a decisão escolhida; com 0, a ajuda pede para conferir o trecho. O "Correção salva"
  diz quantas Transações a Regra passou e que ela vale para as novas (o serviço não conta por mês, então o "1 delas em
  novembro" do quadro sai). O Repasse à esposa não abre (não é Categoria) e o Extraordinário não diz a Categoria de
  cada Transação. Sem média, a Diferença diz "sem média". Classificar sem escolher
  pede a escolha; enquanto salva, o botão fica `aria-disabled`, como o do extrato. Se a correção vai e a marca de
  Extraordinário não, o lado mostra no erro o que ficou de fora. O título da seção usa a letra das outras seções da
  visão, não a maior do quadro. Depois de salvar, o foco volta a quem abriu a janela; se a Transação saiu da lista, ao
  botão da lista; se a lista sumiu junto (era a última), ao título do lado. As colunas da tabela seguem o quadro, mas
  um valor que não cabe alarga a coluna dele e a da Categoria quebra linha.
- **Gastos no celular** (gflexdev/financas#35, quadro Cel-Fin-Gastos): muda a decisão da fatia 3 ("nada disso chega ao
  celular"). A área Gastos abre no celular como subtela **só de leitura**: o mês próprio (‹ ›, alvos de 44 px), Casa ou
  GFLEX um de cada vez (botões de alternar com `aria-pressed`, neutros como as abas), o gasto do lado no mês com a
  diferença para a média dos 3 meses em negrito (sem cor), a frase das Transações em aberto, **Por Categoria** e o
  Extraordinário à parte (borda tracejada, sem botões). Por Categoria: cada Categoria (e o Repasse à esposa) é uma barra
  do mês, na cor da Categoria, com um tique na média dos 3 meses, na escala do maior valor do mês ou da média; cada barra é
  `role="img"` com o valor e a média no nome, e o "Ver como tabela" abre a tabela equivalente (Categoria, mês, Média,
  Diferença). As barras são de CSS. Corrigir e Classificar continuam só no painel largo, e o pé da subtela diz isso, depois do
  "Fora dos Gastos". O mês sem nada num lado mostra só a caixa "Nenhum Gasto", sem o total zerado.
- **Extrato** (gflexdev/financas#42, sem quadro): a área `#/financas/extrato` lista as Transações dos dois lados, a mais
  nova primeiro, agrupadas por dia; com o filtro de uma conta, cada dia diz o saldo no fim dele (negativo no erro, com o
  sinal). Cada linha: a descrição, a conta e a origem (Open Finance, extrato OFX, Fatura em PDF), a Categoria ou "em
  aberto" (neutro, como nos Gastos), de onde veio a decisão e o valor só com o sinal. Os filtros (lado, conta, período,
  natureza, Categoria, só em aberto) ficam no endereço (`?lado=&conta=&mes=&de=&ate=&natureza=&categoria=&aberto=1`),
  para o voltar e para os links de outras áreas (`enderecoDoExtrato`); a busca pela descrição não: vai só no corpo do
  POST e se perde ao sair da área. Lê 50 por vez ("Ver mais antigas"). Corrigir e Classificar abrem a janela dos Gastos,
  e o "Correção salva" aparece acima da lista, que é relida. O rodapé diz quantas Movimentações internas e Retiradas
  ficaram fora dos Gastos. Nos Gastos, a Categoria aberta termina com "Ver no Extrato" (a Categoria e o mês). Na
  fileira do painel largo, cada filtro vale ao mudar, menos a busca (Buscar ou Enter) e as datas De e Até, que valem
  quando o foco sai das duas (ou no Enter): digitando, o Chrome manda um change a cada dígito do ano. Com pouca largura
  (o celular, e o painel largo com o menu aberto, medido pelo `.projetos`): linhas de duas alturas (descrição e valor;
  conta e Categoria; a decisão sai). No celular, o botão "Filtrar (N)" abre os filtros numa folha embaixo
  (`#fin-filtros`), com o "Mostrar as Transações" fixo no pé enquanto os campos rolam, sem Corrigir nem Classificar.
- **Regras** (gflexdev/financas#43, sem quadro): no painel largo, o botão neutro **Regras (N)** no topo do Extrato abre
  a lista das Regras numa janela (`#fin-regras`, `<dialog class="picker">`): cada Regra com o trecho entre aspas, o que
  decide (a Categoria do Gasto ou a natureza), os filtros (lado, sinal, conta) e quantas Transações ela decide hoje. Editar
  troca a lista pelo formulário na mesma janela (trecho, lado, sinal, o que decide e a Categoria do lado); Cancelar volta à
  lista. Apagar pergunta com `confirmar()` ("Apagar a Regra “…”?", o que acontece com as Transações, "Manter" e "Apagar a
  Regra"). Salva ou apagada, o resultado fica no alto da lista e o Extrato é relido. Criar Regra continua na janela de
  Corrigir e pelo agente. No celular, como Corrigir e Classificar, as Regras não aparecem.
- **Gastos em série** (gflexdev/financas#48): a cor de uma Categoria vem de uma função só (`coresDasCategorias`, em
  `public/financas-gastos-serie.js`), sobre a série dos Gastos do lado até o mês de hoje: as 6 maiores do período (o
  Repasse à esposa conta como uma), pela ordem, ganham `--cb-fin-serie-1` a `-6`; as outras, "Outras". Os Gastos dos
  dois tamanhos e os Cartões usam essa função, e a cor não muda com o filtro nem com o mês que a seção mostra. Sem a
  série (lendo, serviço fora), a barra fica neutra. No painel largo, cada lado dos Gastos ganha as balas do mês (a
  barra na cor da Categoria, o tique na média) acima da tabela, e os últimos 12 meses em barras empilhadas (as 6 e
  "Outras"; o Extraordinário ao lado da pilha, de borda tracejada, fora dela); os nomes dos meses são botões que levam a
  seção ao mês (o mês mostrado em negrito e sublinhado, com `aria-current`), e o clique no gráfico faz o mesmo. No
  Resumo, o ritmo do mês: um gráfico por lado, o gasto acumulado contínuo até hoje e a média acumulada dos 3 meses
  anteriores tracejada até o fim do mês, as duas na tinta (sem cor de série). O número "Gasto da Casa" do Resumo é o
  do ritmo: o gasto até hoje contra a média acumulada até o mesmo dia.
- **Celular (até 720 px):** o menu inteiro numa gaveta que entra pela esquerda, aberta pelo ☰ no começo do topo. Ela
  substitui a barra de baixo, que não cabia a Mesa nem as Máquinas. Aberta, o véu escurece e o resto fica inerte;
  o véu, o Esc e o botão do alto a fecham, e escolher uma visão também. Os Quadros e as Filas não aparecem nela (não
  cabem / não filtram no celular). A Nova demanda vira o + do topo. O topo não tem lupa: a busca (⌘K) fica no alto
  da gaveta, e o lugar dela vai para o nome da visão, que cabe inteiro até 320 px (abaixo de 360 px na letra
  `--cb-letra-titulo-p`). As reticências só seguram um nome novo mais longo antes de os botões quebrarem a linha.

## Detalhe da Sessão (#193 e #194, quadros em `docs/redesign/detalhe/`)

- **Visão própria, em qualquer largura:** o Detalhe é o endereço `#/sessao/<id>`, não mais um painel nem uma folha por
  cima. Abrir de uma visão entra no histórico (o voltar do Chrome volta a ela); trocar de Sessão já dentro (lista, J e
  K, Família) só troca o endereço. Vindo de um link ou Aviso, a origem é a Agora. Escolher uma visão no menu sai do
  Detalhe. O link antigo `#sessao=<id>` vira `#/sessao/<id>`.
- **Três lugares:** a lista compacta (280 px, `--cb-lista-largura`), a conversa e a coluna da direita (300 px,
  `--cb-coluna-largura`). A lista aparece **em qualquer visão**, não só em Quadros e Agora, com "‹ <visão de origem>" no
  alto e, com os atalhos ligados, a dica de J, K e Esc embaixo. Sem largura para ela (abaixo de 1200 px com o trilho,
  ou de 1380 px com o menu aberto), duas colunas, como no Web-Sessao-Duas. Com pouca janela (900 px com o menu aberto),
  a coluna estreita para 232 px e o loop sai, para a conversa caber; o menu continua como o dono deixou.
  Os três voltar (o da lista, o ‹ do celular e o da Sessão que sumiu) têm o mesmo nome, "Voltar para <visão>"
  (`voltarPara` em `navegacao.js`); o ‹ e o ↓ da pílula ficam fora do leitor de tela (#202).
- **Um scroll só:** a conversa rola; a coluna da direita rola sozinha só se não couber. A lista do motor e o comando do
  pedido não têm mais altura própria (os 60vh e 30vh da folha saíram). O vidro fica na conversa; os blocos da coluna ficam soltos
  sobre o céu.
- **O que pede decisão fica no fim da conversa** (pedido, "Concluir a demanda?", Proposta), com os botões presos no pé;
  enquanto há um aberto, a mensagem fica atrás de **Mensagem**. Só o pedido usa Negar no coral e Permitir no verde;
  "Concluir a demanda?" e a Proposta usam botões neutros, o de aceitar cheio (concluir não é perigoso nem urgente).
  Diverge do spec, que pedia os três iguais. A faixa "Concluir a demanda?" fica no coral de "espera você", como no
  quadro.
- **A conversa abre no fim** (ou no pedido) e fica colada nele enquanto você está lá; rolou para cima, o que chega
  vira "↓ N novas", e o pedido fora da vista vira "↓ pedido aberto". Só um gesto seu (roda, toque, tecla) descola.
- **A mensagem entra na conversa na hora**, com "na fila", "entregue" ou "não entregue"; some o bloco "Conversa pelo
  painel" e o "Vigiar também". O rascunho fica guardado por Sessão neste aparelho, então fechar com texto não perde nada
  e não é mais bloqueado.
- **Cabeçalho:** Clawd de 32 px, nome e a linha da Situação, Vigiar e Interromper à vista, e o ⋯ com Demanda filha,
  Arquivar, Fechar e Apagar. Vigiar, Interromper e Mensagem levam o ícone do quadro (o olho, o quadrado e o balão,
  #204), fora do nome acessível; apertado, o Vigiar diz "Vigiada" com o olho, sem o ◉ do Web-Detalhe. Dentro do ⋯
  do celular (sem quadro) eles saem sem o ícone, para o texto alinhar com os outros itens. Sem largura para o nome
  (menos de 10rem, `--cb-detalhe-nome-minimo`: 900 px com o menu aberto e Interromper à vista), os botões descem para
  a linha de baixo, à direita, em vez de passar da borda. A linha da Sessão e o contexto saem do cabeçalho e vão para o bloco Sessão da coluna. O
  nome corta numa linha (o inteiro no title e no título da aba, "<nome> · Clawdboard"); a Situação quebra, para o
  tempo de espera nunca sumir.
- **Coluna da direita, só de leitura:** o loop 16:9 no alto (com movimento reduzido, a arte parada), Sessão (com o
  medidor do contexto, neutro; no alto e no crítico, na cor do nível), Demanda, Família e Sessões ligadas (sem nenhuma,
  diz "Nenhuma") e Subagentes. O loop ali diverge do Web-Detalhe, que o punha atrás do cabeçalho.
- **Divergências dos quadros**, decididas no #192: o trilho tem 76 px (`--cb-trilho-largura`), não os 64 do spec, e a
  conversa fica com ~700 px a 1440; no bloco Demanda, o Modo tem um só link "Trocar…", que abre Trocar e Passar para
  Livre (no máximo um ajuste por bloco; no largo o bloco Modo sai e o Trocar… mora na Demanda); a linha da Demanda
  separa com vírgulas, não com "·".
- **Estados** numa faixa acima do pé: Desligada e Encerrada neutras; a falha ao ler no erro, com Tentar de novo.
  A Desligada diverge do quadro (#205): "Desligada: o processo parou, e o turno que estava rodando não volta. A
  conversa está guardada; a próxima mensagem a retoma." Sem a frase do meio, quem teve o processo derrubado no meio
  de um turno acharia que a próxima mensagem continua o que ele fazia.
  Lendo: linhas-fantasma no lugar da conversa. A Sessão que não existe mais toma a conversa inteira ("Esta Sessão não
  existe mais no painel" e "‹ Voltar para <visão>") e nunca fecha sozinha.
- **No celular (abaixo de 900 px, Cel-Sessao e Cel-Sessao-Info):** a coluna do centro em tela cheia (modal: o resto
  da página fica inerte), com "‹", Clawd de 28 px, nome e Situação, ⓘ e ⋯ no topo; Vigiar e Interromper vão para o ⋯.
  A coluna da direita inteira vira a folha "Sobre a Sessão", aberta pelo ⓘ ou pelo toque no nome; o loop só toca com
  ela aberta. O pé é o mesmo do largo, com Negar e Permitir dividindo a largura (Permitir maior) e alvos de 44 px; o
  campo tem 16 px. O Esc e o voltar do Android fecham o ⋯ ou a folha ⓘ antes e só depois saem pelo endereço. Saem a
  folha de três tipos (detalhe, pedido, pergunta), a alça de arrastar e a borda de largura do painel antigo. Passar de
  900 px com o Detalhe aberto troca de um modo para o outro sem fechar. Divergências do Cel-Sessao: a Situação no topo
  é a mesma do largo ("Esperando você há 32 s", não "Esperando você: quer rodar um comando", que o cartão já diz); o
  botão Mensagem tem a palavra, não o ícone (o balão fica só no largo, para não tirar largura de Negar e Permitir); o nome quebra em vez de cortar (no toque não há title); as marcas raras (agendada, arquivada, --bg) ficam sob o nome; a alça da
  folha ⓘ só desenha (fecha pelo ✕, pelo fundo ou pelo voltar).
- **Teclado** (só no largo, com o Detalhe aberto): Esc fecha o ⋯, sai do campo e, fora dele, volta à visão. Com os
  atalhos de uma tecla ligados e fora de campo, J e K trocam de Sessão na ordem da lista e M vai à mensagem (o M logo
  depois do G é a Mesa). Nada para Permitir ou Negar.

## Cadastro: Clientes e Fichas (#224, quadros em `docs/redesign/cadastro/`)

Quadros Web-Cad-* e Cel-Cad-* e Cad-Estados no canvas, aprovados pelo dono em 19/12 (Spec #223, ADRs 0013 a 0016).
Cada quadro de celular mostra 320 e 390 px. As cópias usam as classes de `projetos.css` (lista, página, gaveta,
botões) e só valores que já são tokens: nenhum token novo.

- **Cliente com página própria** (`#/cliente/<nome>`), aberta pelo nome do grupo na lista (link com ›). Cabeça como a
  do projeto ("Cliente" pequeno, o nome no título, ‹ de volta aos Projetos) e um só botão, **Editar** (nome e
  **Apagar cliente**, como o Editar projeto). A Ficha do cliente ocupa a coluna larga; a lateral tem a Análise da
  ficha (o porquê e **Analisar a ficha**) e os projetos do Cliente. Apagar um Cliente que ainda tem projetos é
  recusado com o motivo (decisão do dono no #233, no lugar do quadro, que deixava os projetos sem cliente): a janela
  diz quantos são e que o Cliente deles se troca antes. Sem projetos, Apagar confirma com `confirmar()`, e a Ficha do
  cliente se perde. **Novo cliente** é uma janela só com o Nome (a moldura do
  `#projeto-janela`); nome repetido, sem diferença de maiúsculas, é recusado ali. A Ficha se preenche depois, na página.
- **Lista por Cliente:** a cabeça de cada grupo diz os projetos, a rede do Cliente e quantos Blocos fixos a Ficha tem
  ("Ficha com 2 de 5 Blocos", "Ficha ainda vazia"), neutro. Cliente sem projeto aparece, com o grupo vazio dizendo
  como criar. "Sem cliente" continua tracejado e sem link. **Novo cliente** é neutro, ao lado do Novo projeto.
- **Ficha do projeto numa subpágina** (`#/projeto/<nome>/ficha`), com "‹" para o projeto e o teto no alto. Na página
  do projeto fica o bloco **Fichas**, o primeiro da lateral: o estado de cada Bloco da Ficha do projeto (escrito,
  "nada específico", falta; os de dados dizem a contagem: "2 ambientes", "oab-vpn"), **Editar a ficha** e
  **Analisar a ficha**, e o link para a Ficha do cliente. A Ficha do cliente aparece também, só de leitura, na lateral
  da subpágina, para não se repetir o que já está nela.
- **Bloco** (a peça das duas Fichas e da proposta): título, texto livre e, nos Blocos que o painel lê, os campos de
  dados acima do texto (a rede num `select` com as redes dos Ajustes e internet; os nomes do catálogo `db` em
  etiquetas, nunca a senha; papel e stack de cada repositório já cadastrado no projeto; Ambientes com nome e URL,
  "+ Ambiente"). Quatro estados: **ainda não escrito** (borda tracejada, com **Escrever** e **Nada específico**, que
  marca num clique), **nada específico** (a frase, neutra), **escrito** e **editando** (borda no azul do foco, o texto
  num campo, a caixa "Nada específico neste <Cliente|projeto>", e Cancelar e **Salvar o Bloco**, este cheio). Cada
  Bloco se abre e se salva sozinho; outro Bloco aberto não trava este. O Bloco a mais tem o título num campo, fica
  depois dos fixos com "Bloco a mais" ao lado do título, e só ele tem **Tirar**. Tirar pede `confirmar()` ("Tirar o Bloco <título>?", Manter o Bloco ou
  Tirar o Bloco), porque o texto se perde (#234, fora do quadro). O Bloco a mais não tem "Nada específico":
  ele existe porque tem o que dizer, então sem texto é recusado e o que não serve se tira (#234).
- **Teto** (3 mil caracteres por Ficha, contando o que vai à sessão: os textos, o título dos Blocos a mais, os
  nomes dos bancos, a rede, o papel e a stack dos repositórios e o nome e a URL dos ambientes; #234, #235 e #236): no
  alto da Ficha, "N de 3.000 caracteres" e uma barra fina na tinta suave; o
  Bloco aberto diz "Este Bloco: N caracteres · cabem mais M na Ficha". Passou do teto: a barra e o número no erro, e o
  contagem do Bloco diz "Passa do teto em N caracteres.", e o alerta, uma vez só, "Passou do teto da Ficha. Encurte este
  Bloco ou outro para salvar.", com o Salvar `aria-disabled`. O número fica fora do alerta (que repetiria a cada tecla) e
  a contagem vai ao leitor de tela junto do campo de texto, pelo `aria-describedby`. Falha ao salvar usa o mesmo alerta,
  e o texto digitado fica no campo.
- **Escolha do Cliente na página do projeto:** o botão do Cliente vira uma lista (`role="listbox"`, a lista suspensa
  das sugestões de pasta) com os Clientes e quantos projetos cada um tem, "Sem cliente" e, separado, "Novo cliente…".
  A lista abre no fluxo da página, embaixo do botão (empurra o título), e não por cima: no estreito o botão fica
  perto da borda direita e a lista por cima passaria dela (#233). O foco vai à lista; setas, Home e End andam, Enter
  ou espaço escolhem, Esc fecha e devolve o foco ao botão.
- **Cliente no Novo e no Editar projeto:** um `<select>` com "Sem cliente" e os Clientes cadastrados, no lugar do
  texto livre com os clientes sugeridos (#233: o projeto só aponta para um Cliente cadastrado). Não tem "Novo
  cliente…": a janela é a mesma da do Cliente. O Cliente novo se cria antes, em Novo cliente na lista ou em "Criar o
  Cliente" na gaveta, que passa a oferecer "Criar projeto em <Cliente>", com ele já escolhido.
- **Aviso de projeto sem pasta no Mac do painel:** logo abaixo da cabeça do projeto, no mesmo tom do aviso da Nova
  demanda (o erro em fundo leve, com ⚠), com o botão **Cadastrar a pasta**, que abre o Editar. Não bloqueia nada. Em
  Pastas por máquina, o Mac do painel aparece primeiro, com "sem pasta".
- **Gaveta Sem projeto:** a linha diz o que o log-job dá ("log-job: Onebeat") e, ao lado, "é o Cliente Onebeat" (no
  verde do parada, só reforço do texto) ou "nenhum Cliente com esse nome". Com Cliente, o botão vira **Criar projeto
  em <Cliente>**, que abre a janela com ele escolhido; sem, aparece antes o **Criar o Cliente <nome>** (cria só o
  Cliente; a linha passa a dizer que casou). No estreito, os botões quebram em linhas de largura cheia.
- **Proposta da Análise da ficha:** abre na subpágina da Ficha (o "Responder a proposta" do bloco Fichas e o da entrega
  no Detalhe levam lá). No alto, a faixa no lilás do modo Análise ("A Análise propôs N Blocos", quando, o que fazer e
  "N de M respondidos"); depois, "O que a Análise notou" (repositório sem `CLAUDE.md` ou com um que parece velho, com
  a nota de que a Análise não mexe no repositório), neutro. Cada Bloco proposto mostra **Hoje** e **Proposto** lado a
  lado (um embaixo do outro no celular), o Proposto com a borda lilás; os botões, na ordem **Aceitar** (cheio),
  **Editar e aceitar** e **Descartar**. Editar troca o Proposto por um campo, com **Aceitar com a edição** e Cancelar.
  Respondido, o Bloco fecha com "✓ Aceito" (no verde do parada) ou "Descartado: fica o de hoje"; o Bloco sem proposta
  diz isso e não pede resposta. No pé, o teto com o que já foi aceito.
- **A rede do Cliente (#235):** o Bloco Rede e acesso tem o campo **Rede** (um `select` com as redes dos Ajustes e
  internet, o porquê ao lado, como no quadro). Internet é a falta de escolha: não se guarda e não deixa o Bloco escrito
  sozinho. A rede gravada que saiu dos Ajustes continua no `select`, marcada, com "(fora dos Ajustes)". Lido, o Bloco
  mostra a rede numa etiqueta ("rede `oab-vpn`") acima do texto, como os bancos. A cabeça do grupo na lista diz
  "N projetos · rede oab-vpn" ou "· internet".
- **As redes nos Ajustes (#235, sem quadro):** a seção dos padrões ("Rede de cada projeto") saiu com o cálculo da rede
  pelo caminho. As redes passam a ser as do **Redes e Teste de rede**: cada cartão tem o nome da rede e o ✕ numa linha,
  o host:porta embaixo e o estado de cada máquina; **+ Rede** acrescenta. Rede sem host:porta não se grava (o
  servidor a descarta e o "Salvo." conta as que ficaram de fora).
- **O que o #236 construiu, e como** (fora do quadro):
  - No teto, o nome do repositório não conta: vem do cadastro, não da Ficha. Papel, stack e nome do ambiente vão numa
    linha de até 80 caracteres; a URL, inteira (`http://` ou `https://`), até 200, e até 20 ambientes.
  - O Bloco Repositórios lido é uma linha por repositório com papel ou stack ("backend · Java 8"), como o Ambientes;
    o repositório que sai do cadastro sai do Bloco. Projeto sem repositório cadastrado mostra, na edição, só a ajuda e o
    texto. A linha de Ambientes em branco (o "+ Ambiente" sem uso) não vai ao servidor.
  - O Bloco ainda não escrito usa a classe `nao-escrito`: `.vazio` é a tela vazia do painel (`vazio.css`) e encolhia o
    Bloco nas duas Fichas.
  - Entra depois: a Análise da ficha (o bloco da lateral, **Analisar a ficha** e o Sua vez, #248). A rede do #235 entra
    no teto e deixa o Bloco Rede e acesso escrito, como os dados do #236. Projeto sem Cliente diz no bloco Fichas que as
    sessões recebem só a Ficha do projeto.
- **Estados da Análise no bloco Fichas:** rodando (o selo Análise e "Ver no Detalhe"), **terminou sem entrega**
  (neutro, tracejado, com ↷, como o Pipeline cancelado: não é erro; **Abrir o Detalhe** e **Analisar de novo**),
  proposta esperando você (o chip Sua vez, como a Demanda) e respondida (o resumo das respostas). A entrega malformada
  volta à sessão no mesmo turno e nunca aparece ao dono.
- **O que a Análise da ficha decidiu fora dos quadros (#248):** a proposta traz só o texto de cada Bloco; aceitar
  mantém os dados que o painel lê (repositórios, ambientes) como estão hoje, e o "Hoje" mostra esses dados numa linha
  cada, antes do texto. O teto vale ao aceitar, no Bloco, não na entrega. Enquanto há proposta sem resposta, a
  subpágina da Ficha é a proposta (sem a lateral; o teto vai no pé); quando todo Bloco proposto tem resposta, a Ficha
  volta. **Analisar a ficha** fica ao lado de Editar a ficha quando não há Análise em curso, e analisar de novo
  conclui a Análise anterior ainda aberta. No Detalhe, a entrega do tipo Ficha não abre a faixa "Concluir a
  demanda?": ela traz o link **Responder a proposta**, que leva à subpágina.
- **A Análise da ficha do Cliente (#249):** o bloco **Análise da ficha** é o primeiro da lateral da página do Cliente,
  como no Web-Cad-Cliente: o porquê e **Analisar a ficha**, ou o estado da Análise em curso com as caixas do bloco
  Fichas ("Analisando os projetos", terminou sem entrega, Sua vez, respondida). A Ficha do cliente não tem subpágina:
  com a proposta sem resposta, a proposta fica no lugar da Ficha, na coluna larga da página, e a lateral continua (a
  Análise com o Sua vez, sem o link Responder a proposta, porque a proposta já está ali, e os projetos). O "Hoje" dos
  Blocos de dados mostra a rede ("rede oab-vpn") e os nomes do catálogo `db` numa linha cada, antes do texto. No
  Detalhe, o Responder a proposta leva à página do Cliente.

## Demanda (#225, quadros em `docs/redesign/demanda/`, aprovados em 19/12)

Os quadros Web-Demanda, Web-Demanda-Concluida, Web-Demanda-Nova, Web-Demanda-Cartao e Web-Carga-Sobras, cada um com o
Cel do mesmo nome, desenhados a 320 px. O que eles não dizem:

- **Página da Demanda, visão própria** (decidido com o dono em 19/12): o endereço `#/demanda/<id>`, não o Detalhe da
  principal. O título no bloco Demanda do Detalhe leva a ela; o "‹ <visão>" do alto volta de onde veio, como no
  Detalhe. Clicar numa Sessão abre o Detalhe dela. Ordem: o cabeçalho (título, a pílula de estado que já existe,
  `pilulaDoEstado`, o projeto com o Cliente e a Spec), **Espera você**, **Sessões**, **Sobras** e, na lateral de 340 px,
  o **Mapa da demanda**. Espera você e Sobras só aparecem quando têm algo. Sem largura para a lateral (o vidro abaixo
  de 600 px), o Mapa desce para depois das Sobras. No celular: tela cheia com ‹ e ⋯ (Concluir demanda, Trocar a Spec)
  no topo e o **Abrir sessão filha** na largura toda, acima do Espera você.
- **Espera você** usa o coral (é a vez do dono): o cartão de Máquina, a pergunta de uma filha (uma linha que leva ao
  Detalhe dela, com Responder) e, depois de concluir, as branches sem PR. Fica na página e, o cartão, também no fim da
  conversa da principal, com os botões no pé, como a Proposta.
- **Cartão de Máquina da filha:** o mesmo cartão de Máquina da antiga Nova demanda (laranja = marcada, selo "sugerida",
  tracejado = filtrada, rosa = marcada mesmo filtrada); os estilos saem de `#launch` para uma peça comum. Traz o pedido,
  o porquê da principal, o repositório, o modo e o Ticket, quando há. Botões neutros, como a Proposta: **Recusar…**
  leve e **Abrir na <Máquina>** cheio, com "mesmo assim" e o porquê no erro quando a marcada não é a sugerida.
  Recusar troca os botões pelo campo do motivo ("Manter o cartão" e "Recusar a filha"); o motivo vai à principal.
  Depois, a conversa da principal guarda uma linha: a filha aberta (link ao Detalhe dela) ou a recusa (tracejada, com
  o motivo).
- **Abrir sessão filha** (o botão da página) abre o mesmo cartão numa janela (`<dialog class="picker">`; tela cheia no
  celular), com Pedido, Repositório (os da Pasta do projeto) e Modo. Do Ticket livre do Mapa, o título é "#N · título",
  com o link da issue embaixo e o pedido já escrito.
- **Sessões:** uma linha por Sessão, inteira um link: o nome com o papel embaixo ("principal, Livre", "filha,
  Investigação", "relatou há 12 min"), a Máquina, a branch (`painel/…`, em código, com "de main" ou o resultado da
  limpeza embaixo; sem worktree, "no clone, sem branch"), a Situação na cor dela e o PR. O push que falhou fica embaixo
  da branch, no erro com ⚠ (atenção, não "espera você"). No celular, um cartão por Sessão.
- **Mapa da demanda:** os Tickets em ordem, sem cor de Situação: feito, livre e bloqueado vêm em ícone e texto ("feito,
  PR #253", "bloqueado por #233 e #237"). Só a filha de um Ticket leva a cor da Situação dela, com o Clawd. O livre sem
  filha tem o **Abrir filha** (nome acessível "Abrir filha: Ticket #N", com o rótulo visível no começo). No alto, a Spec (link), a contagem e "lido do
  GitHub há". No celular, só os livres (com ou sem filha) e "Ver os 21 Tickets, em ordem". Sem Spec, o bloco pede a
  issue (`dono/repo#N`) com **Ligar a Spec**. Sem quadro: a falha ao ler o GitHub fica no bloco, no erro com ⚠ e
  Tentar de novo, como a falha do Detalhe.
- **Branches sem PR mergeado** (ao concluir): uma linha por branch, com quem a criou e o porquê de não ter saído, e os
  botões neutros **Manter** e **Apagar do GitHub**; o apagar confirma com `confirmar()` ("Apagar a branch … do
  GitHub?", "Cancelar", "Apagar a branch"). No celular, os dois botões dividem a largura.
- **Sobras:** neutras, no tracejado do "Rascunhos sem uso": a Máquina, o caminho (em código, quebra em qualquer
  ponto), o motivo e o próximo passo, sem botão (o painel nunca apaga trabalho que não subiu). Na **Carga**, a Máquina
  aberta ganha o bloco "Sobras de Demandas, N", cada uma com o link à Demanda; a linha fechada conta "N Sobras".
- **Nova demanda:** sai o campo Máquina (e o caminho da pasta); no lugar, uma linha neutra diz que a principal abre no
  Mac do painel (o `nomeLocal`), num worktree novo de `origin/<base>`. Entra o campo **Spec da demanda** (opcional,
  `dono/repo#N`) antes do Modo. Projeto sem pasta no Mac do painel: o aviso no erro com **Cadastrar a pasta**, e o
  Abrir demanda fica `aria-disabled` até a pasta existir. A linha da rede diz de que Ficha ela vem.
- **O que o #242 construiu, e como** (o resto entra com o Ticket de cada bloco):
  - A linha da Nova demanda diz "num worktree novo a partir da branch padrão do GitHub" (o dono não lê `origin/<base>`)
    e, na Investigação e na Análise, "lendo no clone, sem worktree", que é o que acontece nelas.
  - O campo Spec entra com o #250. A linha da rede vem da Ficha desde o #235: "Rede do projeto: **oab-vpn**, da Ficha
    do cliente OAB-RJ", ou ", porque o projeto não tem Cliente" (internet). Os textos e os
    estilos do cartão de Máquina ficaram em `nova-demanda.js` e em `#launch` até o #243 tirá-los para a peça comum.
  - A página da Demanda é uma tela fora do menu (`demanda-view.js`): o menu segue marcando a visão de origem, e o
    título do alto diz "Demanda". Do Detalhe, o ‹ diz "Sessão" e volta a ele. Entram depois: o Espera você (#243) antes
    das Sessões, as Sobras (#246) depois delas e o Mapa (#250) na lateral `demanda-corpo`; o Abrir sessão filha (#243)
    ao lado do Concluir demanda. No celular o Concluir demanda ainda é um botão na largura toda, não o ⋯ do topo: o
    menu entra com o Trocar a Spec (#250), quando tiver mais de uma ação.
  - As Sessões ainda não têm a coluna PR (nada no painel lê o PR de uma Sessão); o papel de toda Sessão do motor é
    "principal" até a filha existir (#243), e a ligada diz "de fora, ligada à Demanda".
- **O que o #246 construiu, e como** (as Sobras):
  - O caminho é o de verdade, `~/.local/share/painel-claude/worktrees/…` (o quadro abreviou como `~/.painel/…`).
  - O motivo da Sobra é o que o script de limpeza diz ("Mudança sem commit", "Commit sem push"), sem a conta dos
    arquivos do quadro ("em 2 arquivos"). O git que a Máquina recusou mostra a frase dele, com "Resolva na <Máquina>; o
    painel tenta de novo quando lê a Carga dela".
  - A Sobra pendente diz "a <Máquina> não respondeu há 2 h" (a hora da última tentativa), não "está sem leitura": a
    página da Demanda não lê a Carga. A Sobra cuja limpeza ainda não voltou diz "Limpando agora".
  - Na Carga, no largo, o "1 Sobra" vai numa linha embaixo do subtítulo da linha fechada, não como um quarto número:
    os três números seguem alinhados entre as linhas. No celular vai no fim do resumo curto, como no quadro, e corta
    com reticências como o resto dele.
  - A nota da limpeza embaixo da branch, no cartão do celular, quebra linha em vez de cortar.
- **O que o #247 construiu, e como** (as branches sem PR mergeado):
  - **A pergunta fica no Espera você do #243.** O `blocoDaEspera` de `demanda-view.js` junta os cartões de Máquina,
    as perguntas das filhas e, por último, o cartão das branches; o "Espera você, N" conta cada um (o cartão das
    branches conta 1, e o título dele diz quantas são).
  - Uma branch por linha, com o motivo do quadro: sem PR, "N commits à frente de main, o último há 2 dias"; com PR,
    "PR #N fechado sem merge", "PR #N aberto" ou "commits depois do merge do PR #N" (o PR mergeado com commit novo na
    branch não sai sozinho). O papel vem da sessão: "principal" ou "filha" (#243).
  - A branch com PR aberto também pergunta: apagá-la fecharia o PR, então só sai com o OK do dono.
  - O título do cartão é um `h3` (o quadro usa `h2`), porque fica dentro da seção "Espera você".
  - No celular, os dois botões dividem a largura quando cabem; no vidro de 320 px "Manter" e "Apagar do GitHub" não
    cabem lado a lado, e cada um fica com a linha toda.
  - Com o Ajuste Abrir sessões desligado, a pergunta aparece sem os botões, como o Concluir demanda some.
  - Respondida uma branch, o foco vai ao Manter da próxima ou, sem mais nenhuma, ao ‹ do alto.
  - A confirmação do Apagar: "Apagar a branch … do GitHub?", "O painel não a traz de volta. O que só está nela sai do
    GitHub junto.", Cancelar e Apagar a branch. É Cancelar, não Manter: o Manter do cartão grava a escolha e este só
    fecha a janela. Cancelar ou Esc devolvem o foco ao Apagar daquela branch, mesmo que a página tenha repintado.
- **O que o #250 construiu, e como** (o Mapa e a Spec):
  - O Mapa é lido do GitHub só ao abrir a página, ao ligar a Spec e no Tentar de novo, nunca a cada snapshot; o "lido
    do GitHub" diz o minuto ("agora", "há 2 min"), não os segundos do quadro, para a página não repintar a cada segundo.
  - Os Tickets fechados como não planejados ou duplicados saem do Mapa e da contagem (o quadro conta 21 dos 27 da
    #223). O PR de um Ticket é o que fecha a issue (o mergeado, senão o aberto); o da branch da filha e a linha da filha
    entram com o #251. Até lá, o livre sem responsável diz "livre, sem filha" e não tem o Abrir filha.
  - **Trocar a Spec no largo** (o quadro Web não desenha): o ⋯ ao lado do Concluir demanda, só com o Trocar a Spec; sem
    Spec ele some. No estreito o ⋯ fica no alto, à direita, com o Concluir demanda e o Trocar a Spec, como no Cel.
    Trocar abre no bloco do Mapa o mesmo campo do Ligar a Spec, já preenchido, com Cancelar.
  - A Spec no cabeçalho é um link para a issue, em código. A recusa do formato e a falha do GitHub usam o erro do bloco;
    a do GitHub leva ⚠ e Tentar de novo.
- **O que o #243 construiu, e como:**
  - O cartão de Máquina é a peça comum `cartao-maquina.js` (os textos, puros) com `cartao-maquina-view.js` (o DOM, que
    lê a escolha e responde em `POST /api/sessions/<principal>/filha`) e `cartao-maquina.css`. Saíram de
    `nova-demanda.js` e de `#launch` os textos e os estilos da escolha de Máquina.
  - Cada Máquina é um rádio (o grupo nativo anda com as setas) sob o cartão inteiro. As linhas são as do quadro:
    "Sessões: N de M" (em rosa e com ", acima do limite" quando passa, que não tira a Máquina da escolha), a Carga da
    sugerida, "Não sugerida" ou o motivo do filtro em rosa, e a rede ("alcança a rede: …", "sem … agora", "rede …
    não testada"; na internet, que não tem teste, "pela internet"). Fora da sugerida o aviso diz só "A vps-dev não é a
    sugerida", sem "mais ocupada": no empate o Mac vence. "Sem leitura há N min / Pode estar dormindo" do
    quadro ainda não existe: a filtrada sem leitura diz o motivo da escolha.
  - No estreito os botões dividem a largura (Abrir com o dobro) e, sem lugar, cada um vai para a sua linha: a 320 px
    "Abrir na macbook mesmo assim" não cabe ao lado do Recusar….
  - No Detalhe da principal o cartão fica no fim da conversa e os botões no pé (`motor-filha-botoes`), como a
    Proposta. A linha da conversa depois da escolha não leva o Clawd nem o ↩ do quadro, só o texto e o tracejado da
    recusa.
  - A pergunta de uma filha no Espera você leva o Ticket, o título e a Máquina ("#237 · Regras do painel, na macbook,
    pergunta"), a frase da Situação dela e Responder, que abre o Detalhe dela.
  - O botão **Abrir sessão filha** da página entrou com o #245 (abaixo).
- **O que o #245 construiu, e como** (o Abrir sessão filha):
  - O botão aparece com o Abrir sessões ligado, na Demanda aberta que tem a principal aberta. É um `projeto-botao`
    (pílula, como o Concluir demanda ao lado), não o canto de 12 px do quadro; no estreito vai na largura toda.
  - A janela `#filha-janela` usa a moldura do Passar para Livre (`#livre` em modos.css) e as Máquinas do cartão
    (`maquinaNaEscolha`, em cartao-maquina-view.js). O título fica no tamanho do Passar para Livre: a 320 px ele quebra
    em duas linhas (o Cel do quadro tem 19 px, sem token; com 18 ou 20 px quebraria também). O Pedido tem três linhas
    também no celular (o Cel desenha cinco).
  - O Modo são pílulas `projeto-botao` com `aria-pressed`, na altura de toque de 44 px (o quadro tem 36).
  - A janela não tem campo de título, como o quadro: o título da filha é a primeira linha do pedido, até 60 caracteres.
  - "Tela cheia no celular" é a folha do Passar para Livre, com 10 px de margem, como o Cel-Demanda-Cartao desenha.
    O ✕, o Cancelar, o Esc e o toque fora não fecham a janela com o pedido indo; o Esc e o toque fora também não a
    fecham com o Pedido escrito.
  - A principal fica sabendo pela conversa (decidido com o dono em 19/12): a linha "Filha aberta na <Máquina> por você"
    do cartão e um **Recado do painel** (GLOSSARY), um item recolhido à parte como o Roteiro, com o id, o título, o
    modo, a branch e o pedido da filha. Ele entra no turno em curso; com a principal parada, abre um turno; Desligada,
    religa. A resposta ao dono não espera o recado; o recado que falha fica na conversa da principal, para o dono
    contar a ela.
- **O que o #251 construiu, e como** (a filha de cada Ticket):
  - A linha da filha vem das Sessões da página (o Ticket gravado nela), ao vivo, e não do GitHub: "filha na vps-dev,
    terminou", na cor da Situação e com o Clawd, um link ao Detalhe dela. O Ticket feito segue dizendo "feito".
  - O **Abrir filha** aparece no livre sem filha viva, com ou sem responsável no GitHub (o #240 do quadro), nas mesmas
    condições do Abrir sessão filha. A filha encerrada de um livre deixa a linha dela e devolve o botão. Ticket
    bloqueado ou feito não tem o botão.
  - O livre com filha viva troca o círculo pelo tracejado com o ponto do quadro.
  - A janela é a `#filha-janela` do #245, com o Ticket (o estado 4 do Web-Demanda-Cartao): o título "#N · título", a
    linha "Filha de Ticket…", o link da issue e o Pedido já escrito com o link dela. Ela vai à mesma rota, com `ticket`
    e `titulo`.
  - Abrir a Livre assume a issue no GitHub pelo `gh` do Mac antes de a filha nascer (se não assumir, nada abre e o erro
    fica na janela); o Roteiro da filha de Ticket (o da Sessão filha, com assumir e fechar a issue) também manda
    assumir, para a filha que a principal abre pela `abrir_filha`. A filha de leitura (Investigação, Análise) não assume
    e leva só o Roteiro da Sessão filha: ela não entrega PR.
  - O bloqueado com filha (a que a principal abriu) mostra a linha dela e também "bloqueado por …".
  - O PR do Ticket é o da branch da filha dele; sem PR na branch, o que fecha o Ticket.

## Peças prontas

Antes de criar, procure a peça que já existe e use do mesmo jeito.

| Peça | Onde |
|---|---|
| Criar nó com classe e texto | `el()` em `format.js` |
| Ícone em SVG (traço 2 a partir de 18 px), o ✕ de fechar | `icone()`, `FECHAR`, `ICONES_DAS_VISOES` em `icone.js` |
| Janela com cabeçalho e ✕ | `<dialog class="picker">` + `.picker-head` com `<form method="dialog"><button class="close">` (Ajustes, Nova demanda) |
| Botões de alternar de Finanças (`aria-pressed`, um de cada vez) | `grupoDeAlternar()` em `financas-pecas.js` |
| Confirmar o que não tem volta | `confirmar()` em `confirmacao.js`: título com a pergunta, o porquê, "Manter" e o botão que repete o verbo |
| Chave liga/desliga | `<input type="checkbox" class="setting-switch" role="switch">` (`ajustes.css`) |
| Preferência deste aparelho | `preferencias-aparelho.js` (atalhos de uma tecla, Animações) |
| Personagem | `clawdSvg()` / `clawd-estrelas.js`, na cor e pose da Situação (`aparencia.js`) |
| Marca | `cbSvg()` em `marca.js`, só no topo e no Sobre |
| Halo de quem espera você | `animation: cb-halo 1.6s ease-out infinite` com `--halo-cor` |

## Movimento

- Anime só `transform` e `opacity` (e `display` com `allow-discrete` na saída). Nunca `transition: all`.
- Só o conteúdo novo anima a entrada: `marcaNova(no)` em `format.js`. Atualização da lista não pisca.
- "Reduzir movimento" do sistema e a chave **Animações** de Este aparelho desligam tudo pelo CSS (`style.css`). Movimento
  feito em JS (canvas, `requestAnimationFrame`, rolagem suave) pergunta antes a `movimentoReduzido()` de `movimento.js` e
  escuta o evento `painel-movimento`.

## Texto

- Português do Brasil, na voz das Telas que já existem e com os termos do GLOSSARY (Sessão, Situação, Família, Mesa…).
- Botão diz o verbo do que faz ("Apagar projeto", "Subir 3 Changes"); o de desistir diz "Manter" ou "Cancelar".
- Erro diz o que aconteceu e o que fazer. Estado vazio diz por que está vazio e o próximo passo.
- Número e unidade com espaço sem quebra; vírgula, não "·", nas telas da sessão (Mesa e Projetos usam "·", como no quadro).
- Atalho de uma tecla só funciona com a preferência ligada (`atalhosLigados()`).

## Acessibilidade

- Todo controle tem nome acessível; botão só com ícone leva `aria-label`.
- Foco visível em tudo; janela fecha no Esc e devolve o foco a quem abriu.
- Alvo de toque com 44 px no celular; campo de texto com 16 px ou mais (o Chrome do celular não dá zoom).
- Nada só por cor: a Situação também vem em texto ou forma.
- **Visão que relê sozinha** (por relógio ou evento) só redesenha quando o que mostra mudou; quando redesenha, devolve o
  foco ao mesmo item (por um `data-` estável). Igual, só atualiza o "lido há". Redesenhar tudo a cada leitura joga o
  foco no `body` e repete os anúncios de `role="status"` (Finanças, #149).

## Como trabalhar uma demanda de interface

As skills ficam em `.claude/skills/`. O `CLAUDE.md` diz quando usar cada uma; o resumo:

1. **Antes:** leia este arquivo e o quadro do canvas. Com quadro, construa com `build-design`.
2. **Durante:** a skill do assunto (`better-writing`, `better-motion`, `better-layout`, `better-typography`,
   `better-colors`, `better-ui`, `better-accessibility`).
3. **Antes do PR:** `npm test` (inclui `test/estilo.test.js`), a tela mudada aberta em 320 px (nada passa da borda,
   números com folga entre as colunas) e o `/interface-review` na mudança, corrigindo os achados HIGH. Revisão da plataforma toda: `better-interface`, salva em `docs/estudos/`.
4. **Decisão nova de interface** (que muda uma regra daqui ou diverge do canvas): registre aqui ou no plano do redesign
   no mesmo PR.
