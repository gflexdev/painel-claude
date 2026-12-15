# Spec: o Detalhe da Sessão, para conduzir

Termos: `GLOSSARY.md` (Detalhe, Passo, Sessão do motor, Desligada, Demanda, Modo, Entrega). Origem desta spec: o
Detalhe empilhava tudo numa coluna de 460 a 600 px, com dois scrolls (o do `.detail` inteiro, em `style.css`, e o da
conversa do motor, `max-height: 60vh` em `detail.css`, mais o do preview do pedido, 30vh). Rolando a conversa até o
fim, quem passava a rolar era o painel, levando Modo, Demanda, Ações e Subagentes; as ações sumiam embaixo da conversa.
A Sessão de fora mostrava só um resumo.

## Decisões (grilling de 15/12)

1. **O Detalhe serve para conduzir a Sessão.** A conversa é o centro, com um scroll só. A triagem rápida continua no
   pedido e nos Quadros.
2. **Visão própria, `#/sessao/<id>`, em três colunas no largo:** à esquerda, a lista compacta; no centro, a conversa;
   à direita, uma coluna fixa (~300 px). Em 1440 px: trilho 64 + lista 280 + conversa ~720 + coluna 300. Abaixo de
   ~1200 px a lista sai (duas colunas); abaixo de 900 px, a tela do celular (decisão 7). Deixa de ser `dialog`. O
   voltar do Chrome volta à visão de origem.
3. **A Sessão de fora mostra a conversa, lida do transcript,** no mesmo desenho da do motor (reusa a conversão de
   `src/remoto.js`, `itensDoHistorico`). Transcript cortado: um aviso no alto ("O começo da conversa ficou de fora;
   está no transcript, no Mac"). Relê só o que mudou.
4. **O pedido (permissão, plano, pergunta) fica no fim da conversa,** sem scroll próprio; Permitir/Negar (ou
   Responder) presos no pé da coluna, no lugar da mensagem, que fica atrás de um botão "Mensagem". Lendo mais acima,
   uma pílula "↓ pedido aberto" leva a ele.
5. **Três lugares com papéis fixos:**
   - **Fim da conversa:** o que pede decisão agora (o pedido, a faixa "Concluir a demanda?" com a Entrega, a Proposta
     do Claude), com os botões no pé.
   - **Cabeçalho da coluna do centro:** o Clawd pequeno (32 px), o nome, a linha da Situação e as ações. À vista,
     **Vigiar** e **Interromper** (só rodando); no **⋯**, Arquivar, Demanda filha, Fechar e Apagar (com confirmação).
   - **Coluna da direita, só leitura** (no máximo um link ou botão de ajuste por bloco): o loop; **Sessão**
     (máquina, modelo, pasta, aberta há, medidor de contexto); **Demanda** (título, estado, Modo com Trocar e Passar
     para Livre, **Concluir demanda**, medição); **Família e Sessões ligadas**; **Subagentes**.
6. **O loop em vídeo vai para o alto da coluna da direita,** 16:9 (~300 × 170). O anel do contexto vira o medidor do
   bloco Sessão. Diverge do quadro Web-Detalhe: registrar em `docs/interface.md`.
7. **No celular, tela cheia** (como as áreas de Finanças): "‹", Clawd, nome, Situação e ⋯ no topo; a conversa; a
   mensagem ou os botões do pedido no pé. A coluna da direita vira uma folha de baixo, aberta pelo **ⓘ** ou pelo
   toque no nome. Aposenta as folhas de detalhe, pedido e pergunta (Cel-Pedido e Cel-Pergunta); ficam os botões
   grandes no pé e as opções com rádio. O Aviso abre a tela no pedido.
8. **O Passo abre o resultado:**

   | Passo | Ao abrir | Corte |
   |---|---|---|
   | Edit / MultiEdit | o diff (− e +), da entrada | 80 linhas, depois "e mais N linhas" |
   | Write | o começo do arquivo, e "arquivo novo" ou "reescrito" | 40 linhas |
   | Bash | o comando inteiro e o fim da saída (stdout e stderr, na ordem) | últimas 40 linhas ou 4 KB |
   | Read, Grep, Glob, WebFetch | só a contagem ("leu 120 linhas", "12 arquivos") | — |
   | Passo com erro | a mensagem, já aberto, com ⚠ e a cor do erro | 4 KB |
   | Outras (MCP, Task…) | o começo do resultado em texto | 20 linhas |

   Vale para os dois tipos de Sessão. O resultado vem do `tool_result` (ligado pelo `tool_use_id`), que hoje o
   `src/motor-eventos.js` descarta.
9. **Segredos mascarados no servidor, sem revelar:** formatos conhecidos (`sk-ant-…`, `ghp_`/`github_pat_`,
   `AKIA…`, `xox…`, `Bearer …`, PEM, URL com senha) viram `••••`; linhas `NOME=valor` com `TOKEN`, `SECRET`,
   `PASSWORD`/`SENHA`, `KEY` ou `PASS` no nome mostram o nome e escondem o valor; Edit e Write em arquivo de segredo
   (`.env*`, `*.pem`, `*.key`, `credentials*`, `segredos.json`) mostram só "arquivo de segredos, conteúdo
   escondido". Vale também para as respostas do Claude.
10. **Conversa longa:** abre no fim (ou no pedido); acompanha o que chega se você está no fim, senão "↓ N novas";
    desenha os últimos 150 itens, com "Mostrar anteriores" (mais 150, sem mudar a posição); item novo entra sozinho,
    sem redesenhar a lista, e os Passos abertos continuam abertos; busca pelo ⌘F do Chrome.
11. **A mensagem:** cresce até 10 linhas; Enter manda no teclado físico, no toque quebra a linha (só o botão manda);
    a mensagem entra na conversa na hora, com "na fila", "entregue" ou "não entregue" (o bloco "Conversa pelo
    painel" sai); rascunho por Sessão neste aparelho, até mandar (sai a trava de não fechar com texto); "Vigiar
    também" sai; sem como mandar, a caixa some e o pé diz o porquê.
12. **A lista e o teclado:** a mesma lista compacta venha de onde vier (ordem da Agora, Família junta, Fila), com
    "‹ <visão de origem>" no alto (de um Aviso ou link, a Agora). Com os atalhos ligados e fora de campo: J/K
    próxima e anterior, Esc sai do campo e, fora dele, volta à visão, M foca a mensagem. Nenhum atalho para Permitir
    ou Negar.
13. **Estados**, numa faixa acima do pé:

    | Estado | Tela |
    |---|---|
    | Lendo | cabeçalho e coluna com o que o snapshot tem; 3 linhas-fantasma no centro |
    | Desligada | "Desligada: o processo parou. A conversa está guardada; a próxima mensagem a retoma." Mensagem fica |
    | Encerrada | "Encerrada em <dia> às <hora>." Sem mensagem; ⋯ com Arquivar e Apagar |
    | Falha ao ler | erro com ⚠, "Não consegui ler a conversa (motivo)", Tentar de novo; o que havia fica |
    | Sumiu (fechada, apagada, link velho) | "Esta Sessão não existe mais no painel" e Voltar para <visão>; nunca fecha sozinha |

14. **Quadros primeiro:** Web-Sessao, Web-Sessao-Pedido, Web-Sessao-Passos, Cel-Sessao, Cel-Sessao-Info e
    Sessao-Estados no canvas, aprovados pelo dono; depois `build-design`.

## Fatias

1. **Passos com resultado e máscara** (#190, servidor e o Detalhe de hoje): `tool_result` na Sessão do motor, a tabela de cortes, a máscara
   com testes de cada formato, a conversa paginada (últimos 150 e anteriores), e o resultado já visível nos passos do Detalhe de hoje (tracer bullet: o peso e a máscara são conferidos antes da tela nova).
2. **Conversa da Sessão de fora** (#191, servidor): do transcript, com a mesma tabela e máscara, relendo só o que mudou;
   também a de outra máquina, por `/remote/transcript`.
3. **Quadros no canvas** (#192, decisão 14), em paralelo com 1 e 2.
4. **Detalhe no painel largo** (#193, depende de 1, 2 e 3): a visão, a conversa incremental, o pedido no fim, cabeçalho e
   ⋯, a coluna da direita com o loop, os estados, o rascunho, o teclado; os links que abrem o Detalhe vão ao endereço.
5. **Detalhe no celular** (#194): a tela cheia com a folha ⓘ; aposenta as folhas do Detalhe e o `sheet-resize` dele.
