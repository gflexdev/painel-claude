# Plano: Clawdboard, redesign Observatório

O redesign de todas as **Telas** a partir do [canvas no Claude Design](https://claude.ai/artifact/Ft3RMSivNa8XTas3AMNXFL)
(privado; o dono compartilha pelo menu Share). Os termos estão no [GLOSSARY](../../GLOSSARY.md); a decisão do
personagem está na [ADR 0005](../adr/0005-clawd-de-estrelas-na-cor-da-situacao.md). Decisões fechadas com o dono em
04/12/2026, numa entrevista sobre o layout novo. Acompanhamento na issue #30, com uma sub-issue por parte.

## Decisões

| Tema | Decisão |
|---|---|
| Nome | O produto é **Clawdboard**. As Telas mantêm o nome: painel web, widget do Mac, display, relógio. Repositório, serviço do launchd, `~/.config/painel-claude` e `painel.gflex.dev` mudam numa tarefa à parte, depois do lançamento. |
| Personagem | Só o **Clawd** de estrelas, corpo na cor da **Situação**, com as poses de hoje (anda, acena, comemora, dorme). Saem os outros cinco estilos e a escolha por aparelho. O ícone de atividade vira texto. |
| Marca | CB de poeira. Nunca representa uma **Sessão**. |
| Loops em vídeo | Só no painel web e no celular: estado vazio, abertura enquanto carrega e topo do detalhe da sessão. Os seis ficam guardados no aparelho (~800 KB). Movimento reduzido mostra a imagem parada. |
| Avisos | Conteúdo igual ao da ADR 0001 (situação, nome, projeto). Ícone: o Clawd da situação. Barra do Android: o CB em branco. Ao expandir: a arte da situação. Tudo guardado no aparelho, nada baixado na hora. |
| Ajustes | No Mac, completos: as quatro chaves (mensagens, abrir, fechar e apagar, agir nas máquinas) e Parear um aparelho. Nas outras Telas, a aba **Este aparelho**: os Avisos dele e as chaves só para ler. |
| Sem conexão (display e relógio) | Três famílias, com as mensagens que o código já tem: a rede do aparelho (display: sem Wi-Fi; relógio: sem celular, sem internet no celular), o Mac (Mac sem resposta, Mac fora do ar) e a credencial (token recusado, chave do Access recusada, cada uma com a sua dica). Clawd cinza dormindo nas duas primeiras, olhos em X na terceira. |
| Visões do painel web | Quadros, Agora (lista por urgência, no lugar da Grade), Mapa e Famílias (Linha da família). |
| Funções novas | Entram: Linha da família e comando ⌘K. Ficam para depois: Comparar sessões e Ditar mensagem. |
| Tema | Só escuro, como hoje. |
| Menu (11/12/2026) | Só o dono abre e fecha o menu (o trilho de ícones): o detalhe aberto e o Mapa não mexem nele, ao contrário dos quadros Web-Detalhe e Web-Mapa. Projetos e Mesa ficam numa seção **Trabalho**, abaixo de Ver como; a Mesa leva o número da sua vez. |
| Mesa (11/12/2026) | No painel largo, a cabeça da Mesa é o topo (quadro Web-Mesa): os contadores das sessões, a Carga e a Nova demanda saem dessa visão. |
| Botões de agir (11/12/2026) | Encerrar, Fechar, Apagar e o botão das confirmações são neutros: o coral é só de quem espera você. A confirmação protege. |
| Marca registrada | Repositório segue público. README e Sobre dizem "Projeto independente, sem ligação com a Anthropic", sem logo nem fonte da Anthropic. Antes do Release, o dono confere as regras de marca da Anthropic. |
| Entrega | Tudo junto, numa versão só (0.5.0), quando todas as Telas estiverem prontas. |
| Branch | Branch longa `redesign/clawdboard`; cada parte entra nela por PR. A main entra na branch toda semana (ou a cada PR grande que chegar na main) para o conflito não acumular. |

## Ícones por Tela e momento

| Momento | Painel web e celular | Display | Relógio | Widget do Mac |
|---|---|---|---|---|
| Sessão na lista ou no tile | Clawd em SVG, cor e pose da situação, cintilando | Clawd em pixels na cor da situação, alguns pixels piscando, com a pose | Sprite de 4 quadros por situação | Clawd parado na cor da situação |
| Detalhe da sessão | Loop em vídeo da situação no topo; contexto numa barra | Clawd médio com o anel de contexto | Clawd com o anel de contexto | não tem |
| Visão do conjunto | Mapa: núcleo de partículas com as cores das sessões | Visão geral: Clawd grande de pixels coloridos | Visão geral: Clawd do meio na situação mais urgente | Contagem e o Clawd da mais urgente |
| Esperando você | Halo coral, borda viva, Clawd acenando | Borda da tela pulsando | Vibra e abre a sessão, Clawd acenando | Faixa coral |
| Sem sessão | Loop parada ou encerrada | Clawd dormindo, "Tudo parado" | Clawd dormindo | Clawd dormindo |
| Sem conexão | Clawd cinza dormindo | As três famílias acima | As três famílias acima | Clawd cinza |
| Marca | CB animado no menu; CB parado na aba e no ícone do app | não aparece | CB no ícone do app | CB no app do Mac |
| Carga | Medidor de barras no topo e modal | Chip de barras e página Carga | não aparece | não aparece |
| Aviso | Clawd da situação; CB na barra; arte ao expandir | não recebe | repete o celular | não recebe |

Cores das situações: esperando você `#FF6B7A`, rodando `#FFC24D`, terminou `#7FB2FF`, erro `#E070FF`, parada
`#5BD6A0`, encerrada `#5E6280`. Carga: normal verde, alta âmbar, crítica coral, sem leitura cinza tracejado.

## Arte

Os seis loops (480 px, 57 a 215 KB) e as seis artes das situações (900 px) ficam em
[public/pesados/](../../public/pesados/), de onde o painel os serve com o nome versionado; o CB em SVG e PNG fica em
[arte/marca/](arte/marca/).
Foram gerados no Higgsfield (Seedance 2.5, Nano Banana 2, Recraft V4.1). O CB animado e o Clawd de estrelas das
Telas são feitos em código, como nos quadros "Logo" e "Situações animadas" do canvas.

## Partes

Cada parte vira um ou mais PRs para `redesign/clawdboard`. As partes 1 a 3 dependem da 0; as outras podem andar em
paralelo depois dela.

### Parte 0: fundamentos (#31)
- Tokens (cores, vidro, espaçamentos) e as fontes Unbounded, Instrument Sans e JetBrains Mono servidas pelo painel,
  sem buscar na internet.
- Arquivos pesados (fontes, loops, arte) com o nome versionado e guardados pelo service worker: a Cache Rule da
  Cloudflare deixa a borda sem cache e o painel manda `no-cache`, então sem isso o celular baixa tudo de novo pelo Túnel.
- Componente do Clawd de estrelas em SVG: corpo na cor da situação, padrão de poeira, poses de hoje (`clawd.css`),
  reação ao ponteiro e ao toque, movimento reduzido.
- CB de poeira em código (animado e parado) e o favicon.
- Tirar os outros cinco estilos (`agents.js`, `style-picker.js`, sprites) e a escolha de estilo.
- Nome Clawdboard na interface, no `manifest.webmanifest` e no título.

### Parte 1: painel web (#32)
- Menu de vidro com a gota, topo com os contadores e o medidor da Carga, hora no rodapé do menu.
- Quadros, Agora (substitui a Grade), Mapa com o núcleo de partículas (canvas 2D, até 600 pontos, para com a aba
  escondida), Famílias (Linha da família, com Linha, Árvore e Lista).
- Detalhe ao lado, com o loop da situação no topo, o pedido (permissão, pergunta, plano) e a mensagem.
- Comando ⌘K: achar sessão, Permitir, Vigiar, Arquivar, ir para uma visão, Nova sessão.
- Nova sessão com Vigiar ligado; Ajustes completos no Mac (com Parear um aparelho); Este aparelho fora dele.
- Carga das Máquinas no visual novo (medidor e modal), sem mudar o comportamento.
- Cartão "Uso do plano" no menu com o aviso da PR #22: limite por modelo sem dado novo desde quando e o motivo
  (`claude` do terminal deslogado), em âmbar; o limite velho some do cartão.
- Estado vazio e abertura com os loops.

### Parte 2: celular (#33)
- Lista Agora, barra de baixo (Agora, Mapa, Nova sessão, Famílias, Este aparelho).
- Folhas de baixo: detalhe, pedido, pergunta, família, Carga.

### Parte 3: Avisos (#34)
- Ícones do Clawd por situação (192 px), badge do CB em branco, arte da situação ao expandir, ícones do app.
- Tudo no cache do service worker; o payload não muda (ADR 0001).

### Parte 4: display (#35)
- Tema índigo, vidro em gradiente de dois tons, Clawd em pixels na cor da situação com poses e pixels piscando.
- Chip da Carga e página Carga (só leitura). O token próprio do display já existe (`src/bancada.js`) e ainda não lê a
  Carga: incluir `GET /api/carga` nas rotas dele.
- Sem conexão nas três famílias, mantendo as mensagens e dicas de `link_screen.cpp`.

### Parte 5: relógio (#36)
- Cores novas, sprites do Clawd por situação, ícone do app com o CB, sem conexão nas três famílias, mantendo as
  mensagens de `Erros.mc`.

### Parte 6: widget do Mac (#37)
- Vidro sobre o papel de parede, Clawd parado na cor da situação, CB no app.

### Parte 7: lançamento 0.5.0 (#38)
- README com as imagens novas e o aviso de projeto independente; Textos da interface conferidos contra o quadro
  "Textos" do canvas.
- Merge de `redesign/clawdboard` na main, Release, gravar o display e o relógio, recompilar o widget.
- Depois, numa tarefa à parte: renomear repositório, serviço e pasta de config.

## Riscos para medir cedo

- **Desempenho do núcleo e da poeira** no celular e com muitas sessões: medir quadros por segundo com 40 sessões.
- **Display:** memória do LVGL com o Clawd piscando e o TLS aberto (o plano de acesso mediu ~45 KB por conexão TLS).
- **Relógio:** memória do Forerunner 165 com 6 sprites de 4 quadros.
- **Branch longa:** conflito com o que entra na main; puxar a main com frequência.
