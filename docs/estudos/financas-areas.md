# Estudo: a visão Finanças em áreas

14/12/2026. Só estudo: nada de código mudou e nada foi para o serviço. Para discutir com o dono antes de qualquer
quadro aprovado ou implementação. Todos os valores e nomes de pessoas daqui são inventados; os bancos são os que
já aparecem em `docs/interface.md`.

Esboços no [canvas](https://claude.ai/artifact/Ft3RMSivNa8XTas3AMNXFL), seção **Finanças (estudo): a visão em
áreas**: Web-Fin-Resumo, Web-Fin-Contas, Web-Fin-Cartoes, Web-Fin-Compromissos, Web-Fin-Divergencias,
Cel-Fin-Resumo, Cel-Fin-Gastos e Cel-Fin-Compromissos. O Extrato e os Gastos do painel largo não têm esboço:
reaproveitam os quadros que já existem (Web-Financas-Gastos) com o que a seção 3 acrescenta. Os quadros só valem depois
de o dono aprovar: **os da fatia 1 foram aprovados em 14/12** (Web-Fin-Resumo, Cel-Fin-Resumo, Web-Fin-Contas e
Cel-Fin-Gastos); Cartões, Compromissos e Divergências ainda não.

## 1. O problema

A visão mostra as informações certas numa coluna só, de uns 2.400 px, nesta ordem: Avisos, contas da Casa, contas
da GFLEX, Compromissos e Gastos do mês. Cada bloco nasceu de uma fatia (1 a 4) e foi encaixado embaixo do anterior.
Quem faz a gestão do dinheiro todo dia não pensa nessa ordem. Ela faz quatro perguntas, sempre nesta ordem:

1. **Estou bem?** Tem dinheiro onde vai sair dinheiro? Alguma coisa vence e precisa de mim hoje?
2. **O que mudou desde ontem?** O que entrou, o que saiu, o que o banco mandou de novo.
3. **Alguma coisa não bate?** Um débito que não era esperado, uma fatura que não confere, uma conta sem extrato.
4. **Para onde está indo?** O mês está fora do normal? O cartão está crescendo? Quando acabam as dívidas?

A tela de hoje responde a 1 (Avisos e projeção), a 4 em parte (Gastos) e não tem lugar para a 2 e a 3. Além disso,
três coisas deixam os blocos vazios ou sem sentido mesmo com a melhor arrumação:

- **Os dados de planejamento estão vazios em produção.** Contagem de hoje no banco: 0 Contas fixas ativas,
  0 Compromissos, 0 Regras. A projeção dos 30 dias só vê as faturas; o Aviso de transferência da Conta de passagem
  nunca dispara; o bloco Compromissos mostra o estado vazio; a classificação depende só da tradução da Pluggy.
- **Os cartões não aparecem como cartões.** As duas contas de crédito da Pluggy e o cartão da esposa (Conta manual
  do tipo cartão) só entram como a linha "fatura" numa conta corrente. Não há fatura aberta, limite nem parcelas
  futuras na tela, embora o serviço já guarde tudo isso (seção 5).
- **O que o serviço sincroniza não chega à tela:** 19 investimentos, o vencimento do consentimento de cada Conexão,
  as 12 faturas fechadas da Pluggy, as compras parceladas já lançadas até 2027.

## 2. Arquitetura da informação

Sete áreas, cada uma respondendo a uma pergunta. A primeira é a casa da visão: é a que abre e a que o Aviso do
celular leva.

| Área | Rota | Pergunta | O que tem |
|---|---|---|---|
| **Resumo** | `#/financas` | Estou bem? O que preciso fazer hoje? | Para você (Avisos e Divergências), os números do dia, o caixa projetado de cada lado, o ritmo do mês |
| **Contas** | `#/financas/contas` | Quanto tenho em cada lugar e até quando dá? | Cada conta corrente com saldo, histórico e projeção; Conexões; Enviar extrato; Reservas (investimentos) |
| **Extrato** | `#/financas/extrato` | O que aconteceu? | Todas as Transações dos dois lados numa lista só, com filtros; Corrigir e Classificar; Regras |
| **Gastos** | `#/financas/gastos` | Para onde foi o dinheiro? Está fora do normal? | Os Gastos do mês de hoje, mais 12 meses de histórico por Categoria |
| **Cartões** | `#/financas/cartoes` | Quanto vou pagar nas próximas faturas e o que pesa nelas? | Por cartão: fatura aberta, limite, próximas faturas, parcelas, análise |
| **Compromissos** | `#/financas/compromissos` | Quanto devo, quanto sai por mês e quando acaba? | Financiamentos do banco, Compromissos à mão, Contas fixas, Lançamentos previstos |
| **Divergências** | `#/financas/divergencias` | O que não bate e precisa de mim? | A fila do que o serviço não conseguiu conferir sozinho |

### O nome de "Dívidas"

Decidido com o dono em 14/12: **Compromissos**. O `CONTEXT.md` do serviço já define Compromisso como "uma dívida com parcelas de valor
e data conhecidos, fora do cartão", diz que financiamento é um tipo de Compromisso e pede para evitar "dívida". O
nome já está na tela de hoje. A área junta tudo o que já está contratado para sair:

- **Financiamentos**: os contratos em curso que o banco informa pelo Open Finance (hoje, a construção da casa e as
  placas solares, no Sicredi). Os gastos da obra continuam como Extraordinário nos Gastos; as parcelas do
  financiamento são outra coisa e ficam aqui;
- **Compromissos à mão**: as dívidas que só o dono conhece (o sítio, um empréstimo entre pessoas);
- **Contas fixas**: o que se repete todo mês;
- **Lançamentos previstos**: uma entrada ou saída única com data (um recebimento combinado, uma taxa anual).

A alternativa **A pagar** ficou de fora ("Contas a pagar" também, porque **Conta** já é a conta do banco). O glossário
do serviço ganha uma linha: a área Compromissos mostra também as Contas fixas e os Lançamentos previstos, que não são
Compromissos.

### Navegação

- **Painel largo:** abaixo do título "Finanças", uma fileira de abas que são links (`<nav>` com `aria-current="page"`
  na área aberta), cada uma com a sua rota. O voltar do Chrome volta de área, e um Aviso, uma Divergência ou uma
  conta podem levar direto ao lugar certo. A aba Divergências mostra quantas estão abertas, com ⚠ quando há alguma
  que não bate (o erro, como a Divergência da Mesa).
- **Celular:** o Resumo é a casa e termina numa lista das outras áreas, linhas com ›, como a Carga. Cada área abre
  como uma subtela, com "‹ Finanças" no topo. Sem abas: sete não cabem em 320 px sem rolar de lado.
- **Ligações entre áreas** (o dono nunca precisa saber onde fica cada coisa):
  - um item de Para você leva ao lugar onde se resolve (a conta, o Compromisso, a Transação aberta no Extrato);
  - o cartão de uma conta abre o Extrato filtrado por ela;
  - a fatura de um cartão abre a área Cartões naquele cartão;
  - a parcela de um Compromisso abre o Compromisso;
  - uma Categoria dos Gastos abre o Extrato filtrado por Categoria e mês.
- O topo da visão fica igual em todas as áreas: período, "bancos lidos há X" e o estado da sincronização.

## 3. O que cada área mostra

As formas dos gráficos seguem a skill `dataviz`: a forma vem da pergunta, uma série por gráfico quando dá, nada de
dois eixos, rótulo direto em vez de legenda até 4 séries, todo gráfico com a tabela equivalente (para o leitor de
tela e para conferir) e com a dica ao passar o mouse.

### 3.1 Resumo

De cima para baixo, na ordem das perguntas:

1. **Para você** (substitui os Avisos): até 5 itens, os Avisos de hoje e as Divergências que não batem, ordenados
   pelo prazo. Cada item diz o que fazer e até quando, e leva ao lugar de resolver. "Ver as N" abre Divergências.
   Sem nada: "Nada precisa de você hoje", neutro.
2. **Os números do dia**, quatro blocos de número grande (não são gráficos):
   - Caixa da Casa hoje, com a variação desde ontem;
   - Caixa da GFLEX hoje, idem;
   - Faturas a pagar nos próximos 30 dias (soma das faturas abertas e das que vencem);
   - Gasto do mês até hoje, com "no ritmo da média" ou "+18% sobre a média até o dia 14".
3. **Caixa nos próximos 90 dias**, um gráfico por lado (dois pequenos múltiplos lado a lado, cada um com a sua
   escala). Linha do saldo somado das contas correntes do lado, em degraus (o saldo muda no dia do evento). A linha
   do zero aparece mais forte e o trecho abaixo de zero fica no erro (a mesma cor da falta de saldo). O ponto mais
   baixo leva o rótulo ("menor saldo: 23/01, −R$ 1.240,00"); as saídas grandes (fatura, parcela) levam um tique no
   eixo com o nome curto. Ao passar o mouse: o dia, o saldo e os eventos daquele dia. 30, 60 e 90 dias num seletor
   acima.
4. **Ritmo do mês**: o gasto acumulado do mês por dia contra a média acumulada dos 3 meses anteriores. Duas linhas,
   com o nome no fim de cada uma ("este mês", "média"); a da média tracejada. Responde "estou gastando mais que o
   normal?" antes de o mês acabar. Um gráfico por lado, como o caixa.
5. **Próximos 7 dias**: a lista do que entra e sai na semana, de todas as contas (dia, o quê, conta, valor). É o
   "o que mudou" visto para a frente.
6. **Patrimônio** (fatia final): saldo das contas + Reservas − saldo devedor dos Compromissos, com a linha dos
   últimos 12 meses. Só quando a Pluggy mandar `payments` (seção 5.1): o "falta pagar" tem os juros futuros e
   deixaria o patrimônio menor do que é. Fica por último porque é a pergunta menos diária.

### 3.2 Contas

- Os dois lados (Casa e GFLEX), cada conta num cartão como hoje, com:
  - o saldo grande e de quando ele é (apagado com mais de 10 dias, como hoje);
  - uma **linha pequena dos últimos 90 dias e dos próximos 30**, separadas por uma marca de hoje (passado contínuo,
    futuro tracejado). Só a forma, sem eixo; os números ficam no cartão;
  - os próximos movimentos (a tabela de hoje, com no máximo 5 linhas e "ver no Extrato");
  - na Conta manual, o Enviar extrato e o resultado, como hoje (#151, #152), e o período que o último extrato
    cobre ("extrato até 10/12"): é a primeira coisa que o dono confere numa conta que não atualiza sozinha.
- **Conexões**: uma linha por banco ligado ao Meu Pluggy, com a última atualização e quando vence o consentimento.
  Faltando 15 dias, vira Divergência e Aviso ("Renove a Conexão do Inter no app do banco até 02/01").
- **Reservas**: os investimentos, agrupados por tipo (renda fixa, fundos, previdência), com o total e o de cada
  grupo. Barras horizontais, uma cor só. Não entram no caixa da projeção.

### 3.3 Extrato

A lista de todas as Transações dos dois lados, a mais nova primeiro, agrupadas por dia, com o saldo do dia no
cabeçalho do grupo quando o filtro é uma conta só.

- **Filtros numa fileira acima**: lado, conta, período (este mês, mês passado, 90 dias, escolher), natureza (Gasto,
  Movimentação interna, Retirada, Repasse, entrada), Categoria, "só em aberto" e a busca pela descrição. O filtro vai
  na rota (`#/financas/extrato?conta=…&mes=…`) para as outras áreas poderem levar até aqui; a busca não vai na URL
  (vai no corpo do POST, como a prévia da Regra).
- **Cada linha**: dia, descrição, conta (com a origem: Open Finance, extrato OFX ou fatura em PDF), Categoria ou
  "em aberto", de onde veio a decisão (correção, Regra, automático, Pluggy) e o valor só com o sinal.
- **Corrigir e Classificar** abrem a janela que já existe (#154). Aqui é o lugar natural dela; nos Gastos ela
  continua abrindo a partir de uma Categoria.
- **Regras**: um link "Regras (12)" no topo abre a lista das Regras, com o trecho, o que decide, quantas Transações
  ela pega e Editar e Apagar (Apagar com `confirmar()`). Fecha o que falta da spec financas#7.
- No rodapé, "Fora dos Gastos" (Movimentação interna, Retirada), com as contagens que o serviço já dá.

### 3.4 Gastos

A seção de hoje (Categorias, média de 3 meses, Diferença, em aberto, Extraordinário, Corrigir e Classificar), mais:

- **Barras por Categoria contra a média**: cada Categoria vira uma barra horizontal do mês com um tique na média dos
  3 meses (gráfico de bala). Substitui a leitura de duas colunas de número; a tabela continua embaixo.
- **12 meses**: barras empilhadas por mês, as 6 maiores Categorias do ano e "Outras" em cinza, o Extraordinário
  à parte (barra tracejada ao lado, fora da pilha). Ao clicar num mês, a seção vai para ele.
- Os dois lados lado a lado como hoje, cada um com a sua escala.

### 3.5 Cartões

Uma aba por cartão (os dois da Pluggy e o da esposa), e um "Todos" que soma.

- **Fatura aberta**: o valor até agora, o fechamento e o vencimento, e a barra do limite (usado, disponível). A
  barra é a única com cor de alerta: perto do limite (90% ou mais) leva o erro com o texto "limite quase todo usado".
- **Próximas faturas**: barras dos próximos 6 meses, empilhadas em "compras já feitas, parceladas" (firme) e
  "estimativa das compras do mês" (tracejada, pela média). Antes delas, as últimas 6 faturas fechadas, na mesma
  escala. É o gráfico que responde "o cartão está crescendo?" e "quanto do mês que vem já está comprometido?".
- **Parcelas**: a lista das compras parceladas em curso, com a parcela, "7 de 10" e a barra de progresso que os
  Compromissos já usam, e o mês em que a última acaba. Ordenada pelo que acaba por último.
- **Análise do cartão**, a parte que o dono pediu:
  - Categorias do cartão no mês, em barras horizontais (as mesmas cores das Categorias nos Gastos);
  - as maiores compras do mês;
  - **Assinaturas**: as compras que se repetem todo mês com o mesmo valor (detectadas no serviço), com o total
    anual. É onde mais se acha dinheiro esquecido;
  - parcelado contra à vista: quanto da fatura é parcela de mês anterior.
- O cartão da esposa mostra a última Fatura importada e "Importar fatura" explica que ela entra pelo agente, em PDF.

### 3.6 Compromissos

- **Os números**: quanto falta pagar (a soma das parcelas restantes; o saldo devedor para quitar só quando a Pluggy
  mandar `payments`, seção 5.1), quanto sai por mês em parcelas e Contas fixas, e quando acaba o último contrato.
- **Quanto sai por mês, nos próximos 12 meses**: barras empilhadas por contrato (uma cor por contrato, as Contas
  fixas juntas em cinza). Mostra os meses pesados (a parcela anual do sítio em dezembro) e quando cada contrato sai
  da pilha.
- **Falta pagar até o fim**: uma linha por contrato, até 4 com o nome no fim da linha; mais que isso, a soma
  e uma tabela.
- **Um cartão por contrato**: nome, credor, tipo (financiamento imobiliário, financiamento de bens, empréstimo,
  combinado à mão), a origem (Open Finance ou à mão), a parcela (estimada, quando o contrato é SAC), "38 de 120 pagas" com a
  barra, o que falta pagar, o custo efetivo (CET) quando o banco informa, a próxima parcela e de onde ela sai, e o término. Débito automático
  aparece escrito.
- **Contas fixas**: a lista com o dia, o valor típico, a conta de onde sai e o estado no mês (paga, agendada, não
  achada no extrato). As da GFLEX que passam pela Conta de passagem mostram a transferência que precisam.
- **Lançamentos previstos**: a lista dos únicos com data.
- O cadastro continua conversando com o agente; a tela diz isso no estado vazio de cada grupo.

### 3.7 Divergências

Uma fila, agrupada em três tipos, cada item com o que não bate, o que fazer e um botão para ir até lá:

| Tipo | Cor | Exemplos |
|---|---|---|
| **Não bate** | erro, com ⚠ | débito automático que não estava previsto; Conta fixa paga com valor 10% ou mais acima do típico; parcela paga com valor diferente; o PIX da fatura da esposa que não confere com a Fatura; saída entre contas do mesmo lado sem a entrada do outro lado em 2 dias |
| **Falta dado** | neutro | Conexão com consentimento vencendo ou com sincronização falhando; Conta manual com extrato de mais de 10 dias; Fatura em PDF do mês não importada; Conta fixa não achada no extrato depois do dia |
| **Falta classificar** | neutro | as Transações em aberto de cada lado, numa linha só com a contagem, que leva ao Extrato com "só em aberto" (decidido em 14/12). Não entra na contagem com ⚠ da aba |

- O dono resolve no lugar certo ou dá por conferida com uma nota (como a Divergência da Mesa, nada some sozinho, mas
  aqui a nota é opcional: dinheiro conferido não precisa de justificativa).
- Só "Falta dado" de Conexão vira Aviso no celular, sem valor, como os outros Avisos. O resto fica na tela.

## 4. Gráficos: forma, cor e acessibilidade

- **Cor das séries** (decidido em 14/12). As cores de Situação são só de Situação (`docs/interface.md`), então os
  gráficos de Finanças ganham tokens próprios (`--cb-fin-serie-1` a `-6` e `--cb-fin-outras`). Proposta: os 6 primeiros do categórico da
  skill `dataviz` no tom escuro (azul, laranja, água, amarelo, magenta, verde), validados contra o céu `#10132B`
  pelo `validate_palette.js` (todas as verificações passam, pior par vizinho ΔE 10,1 para deuteranopia). O vermelho
  do categórico fica de fora, perto demais do coral de quem espera você; o violeta fica de fora, perto do erro.
  Mais de 6 Categorias: "Outras", em cinza.
- **A cor segue a coisa, não a posição**: a Categoria Mercado tem a mesma cor nos Gastos, no Cartão e no Resumo,
  e não muda quando um filtro tira outra Categoria.
- **Linha de saldo** numa cor neutra (a tinta suave), com o abaixo de zero no erro: o erro aqui é a falta de
  saldo, a mesma regra de hoje.
- **Entrada e saída** continuam só com o sinal; a Diferença para a média continua sem cor.
- **Real e previsto no mesmo gráfico**: o real contínuo, o previsto tracejado (a linha pequena da conta, a estimativa
  das faturas). Gráfico que só tem previsto (o caixa de 90 dias) fica contínuo e diz no título que é projeção.
- **Barra que não cabe** (a parcela anual num mês) é cortada com a marca de corte e o valor escrito em cima, para os
  outros meses não virarem um traço.
- **Movimento**: o gráfico entra com o conteúdo novo (`marcaNova`), sem animar a linha; com "Reduzir movimento",
  nada.
- **Leitor de tela**: cada gráfico é `role="img"` com uma frase que diz a conclusão ("O caixa da Casa fica negativo
  de 23/01 a 05/02; o menor saldo é −R$ 1.240,00") e um "ver como tabela" logo abaixo.
- SVG feito à mão, sem biblioteca, como o resto do painel. Um módulo pequeno `financas-graficos.js` com as três
  formas que se repetem: linha com degraus, barras (empilhadas ou não, horizontais ou não) e a bala.

## 5. Dados: o que já existe e o que falta

### 5.1 Financiamentos pelo Open Finance

**Testado em 14/12**, de dentro do serviço na OpenClaw, lendo só códigos, contagens e nomes de campo (nenhum valor):

- **A integração é de produção**: as 4 Conexões têm `isSandbox: false`.
- **`GET /loans?itemId=` respondeu 200 nas 4 e trouxe 5 contratos**:

  | Conexão | Contratos | `type` |
  |---|---|---|
  | Sicredi | 2 | `AQUISICAO_BENS_OUTROS_BENS` |
  | Sicredi | 2 | `AQUISICAO_BENS_VEICULOS_AUTOMOTORES` |
  | Nubank | 1 | `CREDITO_PESSOAL_SEM_CONSIGNACAO` |
  | as outras 2 | 0 | |

- **Campos que vieram**: `contractNumber`, `type`, `contractDate`, `contractAmount`, `dueDate` (o vencimento final),
  `firstInstallmentDueDate`, `installmentPeriodicity` (`MONTHLY` nos 5), `nextInstallmentAmount`, `CET`,
  `contractedFees`, `contractedFinanceCharges` e `installments` (`totalNumberOfInstallments`, `paidInstallments`,
  `dueInstallments`, `pastDueInstallments`, `contractRemainingNumber`, `typeContractRemaining`,
  `typeNumberOfInstallments` e `balloonPayments`, vazio nos 5).
- **O calendário das parcelas dá para calcular.** A lista não vem pronta, mas tudo o que ela precisa vem: parcelas
  mensais (`installmentPeriodicity`) contadas a partir de `firstInstallmentDueDate`, as `contractRemainingNumber`
  restantes no valor de `nextInstallmentAmount`, terminando em `dueDate`. O dia de cada parcela é o dia de
  `firstInstallmentDueDate`. As pagas são `paidInstallments`; as atrasadas, `pastDueInstallments`.
- **Limites do cálculo**, para a tela dizer "estimado" onde for o caso:
  - o valor de todas as parcelas restantes sai de `nextInstallmentAmount`. Em contrato SAC a parcela cai um pouco
    a cada mês, e o cálculo fica acima do real; o débito do extrato (casado pelo trecho da descrição) corrige o
    valor de cada mês que já passou;
  - `payments` (o saldo devedor para quitar, `contractOutstandingBalance`, e as parcelas pagas com data e valor)
    não apareceu nos 5. Sem ele, a área mostra **Falta pagar** (a soma das parcelas restantes, com os juros) em vez
    de "saldo devedor", que é o valor para quitar hoje. Se `payments` vier em outra leitura, o saldo devedor volta;
  - `amortizationScheduled` (SAC, PRICE) também não veio: o tipo de amortização sai do cartão do contrato.
- **O serviço não puxa.** O `PluggyClient` não tem `/loans`; não há tabela nem ferramenta.
- **O que é cada contrato** (respondido pelo dono em 14/12, pergunta 7 da seção 9):
  - os 2 de "outros bens" do Sicredi estão em curso: um é o das placas solares e o outro, o financiamento da
    construção da casa (corrigido pelo dono em 14/12);
  - os 2 de veículos do Sicredi não estão ativos;
  - o crédito pessoal do Nubank é, provavelmente, o empréstimo que pagou uma etapa da construção da casa, já quitado;
  - os gastos da obra da casa nova (agosto a outubro) seguem marcados como Extraordinário; as parcelas do
    financiamento da construção não são Gasto, entram em Compromissos pela fatia 2.
- **Contrato quitado ou inativo fica fora de Compromissos.** A Pluggy pode seguir mandando contratos encerrados, então
  o filtro é `contractRemainingNumber` maior que 0, não a presença do contrato na resposta. O encerrado aparece só no
  histórico, se aparecer.
- **O nome do contrato** vem do dono: a Pluggy só informa o tipo ("outros bens" serve às placas e à casa). Enquanto
  o dono não dá o nome, o contrato aparece com o tipo e o número final do contrato.
- **Financeiras de fora**: os pagamentos a financeiras que não estão nas Conexões (a análise de 13/12 os lista como
  pergunta em aberto) só viriam ligando a financeira no Meu Pluggy, que aceita até 5 Conexões (há 4).
- **Cadastro pelo agente só para o que não está na Pluggy**: o terreno, um empréstimo entre pessoas, a financeira de
  fora. Esses continuam como Compromisso, com débito automático quando for o caso, casados pelo trecho da descrição
  do débito, como a Conta fixa.

### 5.2 Rotas e ferramentas novas

O painel só repassa (`src/financas.js`, uma rota por vez, com o formato validado, como hoje). Nada de valor no log.

| Para | Rota no serviço | Ferramenta MCP | O que precisa |
|---|---|---|---|
| Financiamentos | `GET /api/compromissos` (Compromissos + contratos, com origem, parcelas calculadas, Falta pagar) | `listar_financiamentos`, `ligar_financiamento` (ao débito do extrato) | tabela `loans` (com o `raw`), sync de `/loans` junto do resto, o cálculo das parcelas (função pura, com teste), migração |
| Caixa de 90 dias | `GET /api/projecao?dias=90` | `proximos_30_dias` ganha `dias` | a função pura da projeção com horizonte; Contas fixas que se repetem; faturas futuras pelas parcelas já lançadas |
| Histórico do saldo | `GET /api/contas/:ref/saldos?de=` | | o saldo de trás para a frente pelas Transações (não há histórico guardado) |
| Cartões | `GET /api/cartoes` | `analisar_cartao` | limite, disponível, fechamento e vencimento já estão no `raw` da conta (`creditData`); faturas fechadas (`bills`); parcelas futuras (Transações com data futura); assinaturas detectadas |
| Extrato | `POST /api/transacoes/busca` (filtros e cursor no corpo) | | a classificação já existe; falta a lista paginada dos dois lados |
| Gastos em série | `GET /api/gastos/serie?lado=&meses=12` | `gastos_do_mes` ganha a série | soma por mês e Categoria; o ritmo acumulado por dia |
| Divergências | `GET /api/divergencias`, `PUT /api/divergencias/:id/conferida` | `listar_divergencias` | regras de conferência (seção 3.7); tabela das conferidas com nota |
| Conexões | `GET /api/conexoes` | | `consent_expires_at` e `sync_runs` já existem |
| Reservas | `GET /api/investimentos` | `listar_investimentos` | já sincronizado (19), falta expor |
| Lançamento previsto | dentro de `/api/compromissos` | `cadastrar_lancamento` | entidade nova (data, valor com sinal, conta) ou Compromisso de uma parcela que aceite entrada |
| Regras | `GET /api/regras`, `PUT`, `DELETE` | já existem | expor ao painel |
| Contas fixas | `GET /api/contas-fixas` | já existem | expor ao painel |

## 6. Celular

O celular é para a primeira pergunta ("estou bem?") e para conferir uma coisa de passagem. Decisões:

- **Resumo** igual ao largo, empilhado: Para você; os quatro números em 2 × 2; o caixa de 30 dias de um lado por
  vez (Casa e GFLEX em botões de alternar acima do gráfico, nunca os dois espremidos); o ritmo do mês; a lista das
  áreas.
- **Gráficos no celular**: a largura toda (320 a 720 px), altura fixa de uns 160 px, só o rótulo do menor ponto e o
  de hoje; tocar e arrastar mostra o valor do dia (a mesma dica do mouse). Nada de legenda que role de lado.
- **Contas**: as linhas compactas de hoje (Cel-Financas), com a linha pequena do saldo à direita do valor.
- **Extrato**: lista de linhas de duas alturas (descrição e conta em cima, Categoria embaixo, valor à direita); os
  filtros numa folha de baixo, aberta por "Filtrar (2)". Corrigir e Classificar ficam no painel largo, como hoje.
- **Gastos**: só leitura no celular (decidido em 14/12), numa subtela com as barras por Categoria contra a média dos
  3 meses e o Extraordinário à parte. Corrigir e Classificar ficam no painel largo. Muda a decisão da fatia 3 ("nada
  disso chega ao celular"); o PR que fizer a subtela registra a mudança em `docs/interface.md`.
- **Cartões e Compromissos**: um cartão por vez, com a fatura aberta e a barra do limite, as próximas faturas em
  barras e a lista de contratos com a barra de parcelas.
- **Divergências**: a lista, com o botão de ir até o lugar; dar por conferida também no celular.
- Alvos de 44 px, nada rola de lado de 320 a 720 px, o Aviso no aparelho continua sem valor.

## 7. O que ficou do plano original

Das fatias 1 a 4 (painel #149, #152, #157, #161, #163; serviço #21 a #26):

| De onde | O que | Estado |
|---|---|---|
| Fatia 1 | Contas fixas da GFLEX, Retirada e aluguel como Contas fixas de entrada | não cadastradas (0 em produção): a projeção só vê saídas e faturas |
| Fatia 1 | Compromissos (o sítio, o empréstimo do Sicredi) | não cadastrados (0 em produção) |
| Fatia 1 | Fatura do cartão estimada pela soma das compras | feito, mas sem usar `creditData` (fechamento, vencimento, limite, pagamento mínimo), que a Pluggy já manda |
| Fatia 1 | Investimentos sincronizados | guardados (19) e nunca mostrados nem dados ao agente |
| Fatia 1 | Conexão que vence | `consent_expires_at` guardado, sem Aviso nem tela (a decisão 0001 diz que a sincronização falha até renovar) |
| Fatia 3 (financas#7, aberta) | Regras pela tela (listar, editar, apagar) | só pelo agente; 0 Regras em produção |
| Fatia 3 | "1 delas em novembro" no Correção salva | fora: o serviço não conta por mês |
| Fatia 3 | Repasse à esposa que abre; a Categoria de cada Transação no Extraordinário | fora da tela (registrado em `docs/interface.md`) |
| Fatia 3 | Prévia da Regra medida com o volume real | não medida |
| Fatia 3 | painel-claude#154 e financas#7 | os PRs entraram, as issues seguem abertas: fechar ou listar o que falta nelas |
| Fatia 4 | Data das parcelas da Fatura em PDF e o casamento do PIX com a Fatura | outra sessão está corrigindo |
| Fatia 4 | O cartão da esposa como cartão na tela | só aparece como Gasto e na projeção |
| Análise de 13/12 | As perguntas da seção "o que os dados não dizem" (PIX recorrentes, financeiras de fora, empréstimos entre pessoas) | sem resposta registrada: viram Regras e Compromissos quando o dono responder |

## 8. Fatias de entrega

Cada fatia tem o quadro aprovado antes do código, a versão do celular junto e o `/interface-review` antes do merge.
A ordem de Financiamentos (2) antes de Cartões (3) foi decidida com o dono em 14/12.

| # | Fatia | Serviço | Painel | Por que nesta ordem |
|---|---|---|---|---|
| 0 | **Preencher o planejamento** (feita em 14/12: o Compromisso do sítio, 17 Contas fixas, 4 da GFLEX e 13 da Casa, e 3 Regras, o Repasse à esposa e a Retirada nos dois lados) | nada | nada | Uma conversa do dono com o agente: Contas fixas, Retirada, o sítio, as Regras da esposa e da Retirada, as respostas da análise de 13/12. Sem isso qualquer tela fica vazia. Pode correr junto da fatia 1. Os financiamentos do banco não entram à mão: a fatia 2 os traz da Pluggy, e cadastrá-los antes duplicaria. |
| 1 | **Áreas com o que já existe** | `GET /api/conexoes`, `GET /api/investimentos` | navegação em áreas; Resumo (Para você, números, caixa de 30 dias); Contas (com Conexões e Reservas); Gastos e Compromissos como estão; a lista das áreas no celular e a subtela dos Gastos, só leitura | Resolve o "sem sentido" com quase nada de serviço novo. Quadros do Resumo, das Contas e dos Gastos no celular aprovados em 14/12. |
| 2 | **Financiamentos** | sync de `/loans` e a tabela `loans`; o calendário calculado das parcelas; o casamento com o débito do extrato; só os contratos com parcelas restantes (`contractRemainingNumber` > 0); `GET /api/compromissos`; `listar_financiamentos`, `ligar_financiamento`, `cadastrar_lancamento`; as parcelas dos contratos entram na projeção e nos Avisos | área Compromissos com os gráficos | É o pedido novo do dono. O teste de 14/12 já confirmou que a Pluggy traz os contratos; o cadastro à mão fica para o que não está nela. |
| 3 | **Cartões** | `GET /api/cartoes`, assinaturas, `analisar_cartao` | área Cartões com a análise | Os dados já estão no banco; só faltam a rota e a tela. |
| 4 | **Extrato e Regras** | `POST /api/transacoes/busca`, Regras para o painel | área Extrato, lista e edição de Regras | Fecha a spec financas#7 e dá à janela de correção o seu lugar. |
| 5 | **Divergências** | `GET /api/divergencias` e as conferidas | área Divergências; Para você com elas; Aviso de Conexão | Depende das fatias 2 a 4 para ter o que conferir. |
| 6 | **Projeção e histórico** | `?dias=90`, saldos para trás, `gastos/serie` | caixa de 90 dias, linhas das contas, ritmo do mês, 12 meses nos Gastos, Patrimônio | Os gráficos mais ricos, sobre os dados das fatias anteriores. |

## 9. Para decidir com o dono

1. ~~O nome da área: Compromissos ou A pagar?~~ Decidido em 14/12: **Compromissos**.
2. ~~Divergências junta "não bate", "falta dado" e "falta classificar", ou "falta classificar" fica só no Extrato?~~
   Decidido em 14/12: **fica em Divergências numa linha só**, sem entrar na contagem com ⚠ da aba.
3. ~~Gastos no celular, só leitura: sim ou continua só no largo?~~ Decidido em 14/12: **sim, só leitura**.
4. ~~A ordem das fatias: Financiamentos (2) antes de Cartões (3)?~~ Decidido em 14/12: **Financiamentos antes de
   Cartões**.
5. ~~Fatia 0: o dono faz a conversa com o agente agora, para a fatia 1 já nascer com dados?~~ Decidido em 14/12:
   **agora**, junto da fatia 1, conversando com o agente que tem o MCP do serviço: o sítio, as Contas fixas, as
   Regras e a pergunta 7, nesta ordem.
6. ~~As cores novas dos gráficos (`--cb-fin-serie-*`) entram em `docs/interface.md` como exceção da regra "cor só de
   Situação", só dentro de gráfico de Finanças?~~ Decidido em 14/12: **sim, só nos gráficos de Finanças**. A primeira
   fatia com gráfico cria os tokens em `tokens.css` (com o hex no teste de estilo) e registra a exceção em
   `docs/interface.md`.
7. ~~Os contratos que a Pluggy trouxe (seção 5.1): os 2 de "outros bens" do Sicredi são a casa e as placas solares? De
   que são os 2 de veículos do Sicredi e o crédito pessoal do Nubank?~~ Respondido em 14/12: os 2 de "outros bens"
   estão em curso, um das placas solares e o outro da construção da casa; os de veículos não estão ativos; o crédito
   pessoal foi quitado (seção 5.1).
