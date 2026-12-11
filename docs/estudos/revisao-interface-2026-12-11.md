# Revisão de interface do painel (better-interface), 11/12/2026

## Escopo e cobertura

**Escopo:** o painel web inteiro e o celular, na versão rodando em 127.0.0.1:7777, que está no commit 8ca527a da main. Entraram o menu de vidro com o trilho, o topo com os contadores e a Carga, as seis visões (Quadros, Agora, Mapa, Famílias, Projetos e Mesa), o detalhe da sessão, o ⌘K, os Ajustes e o Este aparelho, a Nova demanda, a Carga, as folhas e a barra do celular, e os estados vazio e sem conexão. Display, relógio e widget ficaram de fora.

**Stack:** JS puro e CSS, sem framework, com os tokens em `public/tokens.css`. Só o Chrome é suportado e o tema é só escuro.

**Documentos de convenção lidos:** `CLAUDE.md`, `GLOSSARY.md`, `docs/redesign/plano.md`, as ADRs e as specs dos PRs em `docs/estudos`. A referência visual foi o canvas "Clawdboard · Redesign Observatório" do Claude Design (28 quadros) e os quadros de `docs/redesign/{mesa,projetos}`.

**Método:** 22 fotos do painel real em Chrome headless, a 1440, 1280, 1024, 900, 800, 721, 390 e 320 px. Durante a captura, **todo pedido que não fosse GET foi barrado**: só tentaram passar `/seen` e `/mesa/medir`. Depois, uma revisão por domínio com a skill dona e mais uma comparando o painel com o canvas. Todos os achados HIGH foram conferidos de novo no código.

| Domínio | O que foi inspecionado | Resultado |
|---|---|---|
| Acessibilidade | Árvore de acessibilidade das 6 visões, de 5 diálogos e do celular. Tab por todas as visões. Esc e volta do foco. Movimento reduzido. 320 px e zoom de 200% | 10 achados (2 HIGH) |
| Layout | As 6 visões mais o detalhe em 8 larguras. Altura do topo, `elementFromPoint` e contagem do espaçamento | 9 achados (4 HIGH) |
| Escrita | Todos os textos de `public/` comparados com o quadro Textos e o GLOSSARY | 9 achados (1 HIGH) |
| Tipografia | Fonte, tamanho e peso calculados de todo texto visível em 17 telas. 467 declarações de tamanho | 10 achados (1 HIGH) |
| Cor | 393 cores soltas. Contraste WCAG e APCA medido nos pixels das fotos | 7 achados (4 HIGH) |
| UI | 44 raios distintos, 94 `:hover`, os estilos de botão, ✕ e folha | 10 achados (1 HIGH) |
| Movimento | Inventário das animações. `getAnimations()` com reduce. Quadros por segundo do núcleo com a aba visível e escondida | 6 achados (1 HIGH) |
| Fidelidade ao canvas | Os 28 quadros comparados com as fotos e com o código | 9 divergências (1 HIGH) |

A tabela tem 21 achados porque os gatilhos de HIGH ficam fora do limite de 15 do better-interface. Os achados menores estão em **Abaixo do corte**.

## Achados

### HIGH: gatilhos (todos listados, fora do limite)

| # | Domínio | Local | Antes | Depois | Por quê |
|---|---|---|---|---|---|
| 1 | escrita | `public/api.js:73-80`, `:107`. Chega a uns 20 lugares (`confirmacao.js:30`, `carga.js:147`, `comando-janela.js:158`, `detail.js:425,428`, `projetos-view.js:156,181`, `session-actions.js:359`, `mesa-view.js:243`…) | `fetch` sem try e `new Error(body.error ?? \`HTTP ${response.status}\`)`. Na tela: "Não deu: Failed to fetch" / "HTTP 530" | Tratar só no `request`: `catch` do fetch → "o Mac não respondeu. Confira a conexão e tente de novo"; sem `body.error` → "o painel respondeu N. Tente de novo em instantes" | O erro não diz como se recuperar e aparece em inglês técnico. Os erros do servidor já vêm em português e com saída |
| 2 | cor | `public/detail.css:429`; `public/carga.css:334` (todas as confirmações: `confirmacao.js:20`, `carga.js:135`) | `.act-btn.danger` com a cor `--cb-esperando`; `.carga-go.perigo` com `--cb-carga-critica` | Apagar `.act-btn.danger` (neutro como Arquivar; a confirmação protege). Criar um papel `--cb-perigo`, com matiz longe do coral, para o botão da confirmação | Cor semântica contra o sentido: o coral quer dizer "esperando você" (`tokens.css:103`). "Encerrar sessão" sai com a cor da Fila Esperando você |
| 3 | cor | `public/style.css:2-17`, `:170`; `public/panel.css:9-18,170-182` (janela Arquivadas); `public/families.css:51-73` (sessões ligadas) | Paleta antiga: `--ink-faint` #5B606C sobre #181A20 = **2,76:1**; `.link-prefix` de 1,98 a 2,51:1; esperando #FF4F6A | Pôr `#archived` nas listas da janela já redesenhada (`ajustes.css:8…36`). Trocar `--ink-*`/`--waiting`/`--unseen` pelos `--cb-*` e apagar o bloco antigo | Contraste reprovado. A janela das Arquivadas é a única que ficou fora do redesign |
| 4 | cor | `public/tokens.css:87` (usado em `mesa-ficha.css:79,98,162`, `agora.css:125`, `linha-familia.css:147`) | `--cb-tinta-rotulo: #8E8FB0` = 4,20:1 sobre a ficha | `#9798BA` (4,71:1), com o mesmo matiz. **O valor é escolha do dono** | Contraste reprovado por pouco em letra de 11 a 13 px |
| 5 | layout · canvas | `public/casca.css:51-52` (rodapé em `index.html:83-88`) | `.menu { overflow: hidden auto; scrollbar-width: none }`. A 1440×900 e a 1280×800, Ajustes e a conexão ficam abaixo da dobra (`web-quadros.png`) | `.menu-rodape { position: sticky; bottom: 0; background: inherit }` ou compactar `.menu-uso` no `@media (max-height: 940px)` | Ajustes e o estado da conexão só aparecem rolando, e não há pista de rolagem. Nos Web-Quadros os dois ficam à vista |
| 6 | layout | `public/casca.css:231-240`; nenhum `scroll-padding` | `.topbar { position: sticky; flex-wrap: wrap }` em toda largura acima de 720 px: 278 px de altura a 721, 222 a 800 | `@media (max-width: 1100px) { .topbar { position: static } }` e `html { scroll-padding-block-start: var(--topbar-h) }` (já medido em `app.js:577`). No celular, `scroll-padding-block-end` com a altura da barra | Com zoom de 200%, o topo come metade da tela e cobre a linha que está com o foco |
| 7 | cor · canvas | `public/detail.css:89-98` (`.detalhe-loop` atrás de `.detail-meta`, `.detail-status`, `.detalhe-contexto`) | `opacity: .5; mask-image: linear-gradient(270deg, #000 0%, rgba(0,0,0,.55) 45%, transparent 85%)`. O texto fica entre 2,41 e 3,58:1 sobre o pixel da arte | A máscara some antes da coluna de texto (`transparent 30%`); medir de novo | Contraste de texto sobre imagem. No Web-Detalhe a arte não fica atrás do texto |
| 8 | layout | `public/mesa.css:168`, `:175-179` | `.mesa-caixa-topo { display: flex; justify-content: space-between }` sem wrap, com o selo em `nowrap` | `flex-wrap: wrap` em `.mesa-caixa-topo` | "2 rascunhos sem uso" fica por cima do número da caixa a 1440 e o cobre inteiro a 1024 (`layout/out/zoom-mesa-1440.png`) |
| 9 | layout | `public/casca.css:418-430` | No Mapa, `.topbar { position: fixed; right: … }` sem `left` | `left: calc(var(--menu-largura) + 2 * var(--casca-margem)); justify-content: flex-end` | De 721 a ~765 px, e com zoom de 200%, as pílulas cobrem o botão de abrir e fechar o menu |
| 10 | acessibilidade | `public/mesa-view.js:499-507`, `:513-533` | `no.draggable = true` num `div` com `tabIndex -1`; reordenar a raia é só arrastando | Botões ↑/↓ junto do ↻ (`aria-label="Subir <raia>"`), reaproveitando `ordemNova()` e o POST do drop | Caminho só por ponteiro (WCAG 2.1.1) |
| 11 | tipografia | `public/carga.css:218` (`carga-view.js:87`) | `.carga-pesa-nome { overflow: hidden; text-overflow: ellipsis; white-space: nowrap }`, sem `title` | `overflow-wrap: anywhere` no lugar do corte | O nome do processo aparece cortado ao lado do botão **Encerrar**: a pessoa encerra sem ver o quê |
| 12 | movimento | `public/grid-view.js:46` | `scrollIntoView({ block: 'nearest', behavior: 'smooth' })` | `behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'` | É o único movimento que ignora o reduce (medido). Todo o resto respeita |

### HIGH sem gatilho e MEDIUM (limite de 15)

| # | Sev. | Domínio | Local | Antes | Depois | Por quê |
|---|---|---|---|---|---|---|
| 13 | HIGH | acessibilidade | `public/index.html:125` (o `tick` em `tiles.js:67-71` e `app.js:447`) | `<section id="grid" aria-live="polite">`: 398 mutações em 5 s | Apagar o `aria-live`. O título da aba e o push já avisam | Nos Quadros o leitor de tela anuncia sem parar |
| 14 | HIGH | ui | 94 `:hover` e só 2 dentro de `@media (hover: hover)`. Os do celular: `celular.css:190`, `agora.css:54`, `projetos.css:51`, `mesa.css:159`, `lista-compacta.css:42`, `vazio.css:71`, `ajustes.css:192`, `detail.css:422` | `.agora-linha:hover { transform: translateY(-1px); … }` | Pôr esses `:hover` dentro de `@media (hover: hover)` | No toque o hover gruda: a linha continua erguida depois de fechar a folha e parece selecionada (não visto em aparelho real) |
| 15 | MEDIUM | ui · canvas | `public/tokens.css` (falta `color-scheme`); o efeito aparece em `detail.css:499`, `modos.css:30`, `projetos.css:34,146,256` | Checkbox "Vigiar também" branco, rádios do Modo brancos, `<select>` aberto claro | `:root { color-scheme: dark; }`. No chat, usar o `.setting-switch` do canvas | Uma linha arruma todos os controles nativos |
| 16 | MEDIUM | ui · canvas | Botão cheio: `.topo-nova` (casca.css:352) vs `.projeto-botao.laranja` (projetos.css:93, hover morto). Contorno: 9 classes com alturas de 30 a 48 e cantos de 11, 12, 14 e pílula. ✕: 5 classes (`detail.css:144`, `carga.css:103`, `folhas.css:192`, `mesa.css:286`, `ajustes.css:43` com o caractere "✕"). Folha de baixo escrita 5 vezes | Cada visão com o seu | Um componente de cada: `.topo-nova` → `.botao-cheio`; `.detail .act-btn` → `.botao`; `.detalhe-fechar` → `.botao-fechar` (44 px no toque); a regra do `.detail` em folhas.css para todas as folhas; um só `:disabled { opacity: .4 }` | A mesma ação tem outra cara em outra tela ("Novo projeto" laranja embaixo de "Nova demanda" branco). É a principal fonte de "não padronizado" |
| 17 | MEDIUM | ui/cor/tipo/layout/movimento | Tokens contornados, sobretudo em `mesa.css` e `mesa-ficha.css` | 393 cores soltas (58% delas na Mesa), 153 tamanhos de letra soltos (21 valores para 8 tokens), 454 espaçamentos fora da escala (10, 14 e 6 px), 44 raios, 10 durações para 2 tokens, escala de pressão com 5 valores | Trocar o que repete token por `var(--cb-*)` (é mecânico). Criar os passos que faltam: letra de 18 e 20 px, espaço de 6/10/14 px ou arredondar, `--cb-aperto: .96`, `--cb-raio-folha: 30px` | `tokens.css:3` diz "nada de cor ou fonte solta". Hoje mudar um token não chega à Mesa nem à Carga |
| 18 | MEDIUM | escrita · canvas | `public/detail.js:176-184` | `prompt.textContent = promptText \|\| 'sem pedido registrado'` num balão; `'carregando…'` | Sem pedido, esconder o bloco; enquanto carrega, "Lendo a conversa…" | Texto de log num balão parece mensagem que você mandou. O Web-Detalhe mostra o pedido e os passos num cartão |
| 19 | MEDIUM | escrita/movimento · canvas | `public/agora.js:72`, `cartao.js:34`, `linha-sessao.js:137`, `aparencia.js:15`, `style.css:102` | Uma sessão `stale` diz "Pensando" com o anel âmbar girando e "Sem sinal há 11 h". Nos Quadros o rótulo fica apagado e na Agora não | `palavraDaLinha`: `if (sessao.stale) return 'Sem sinal'`; anel parado com `data-sem-sinal`; a mesma regra nas duas visões | O rótulo diz que há atividade e a frase ao lado desmente. O canvas pede "nada mexe à toa" |
| 20 | MEDIUM | escrita | `public/agora.js:14,72`, `cartao.js:34`, `detail-chat.js:11`; `ajustes.js:11`, `detalhe-topo.js:64` | A Desligada aparece como "Parada" no mesmo cartão. "segundo plano" nomeia a sessão `--bg` e também a Situação "Em segundo plano" | "Desligada" como palavra própria; "aberta com claude --bg" para a `--bg` | Contradiz o GLOSSARY e esconde que o turno se perdeu |
| 21 | MEDIUM | layout/tipo | `public/agora.css:40,98,105-108`, `lista-compacta.css:64-69`, `agora-view.js:79` | Coluna do nome com `minmax(0, 18rem)` e a palavra da situação em `nowrap`: "Erro de comunicação no serviço Sep…" com a coluna do meio vazia; "Instalaç…" a 320 | `minmax(0, 1fr)` no nome; a palavra pode quebrar; `linha.nome.title = sessao.name` | O dado que identifica a linha perde espaço para o rótulo |
| 22 | MEDIUM | layout · canvas | `public/mesa-view.js:128`, `mesa.css:33-45`; `navegacao.js:16-17`, `index.html:70` | Na Mesa ficam duas faixas empilhadas (o topo de sessões mais a cabeça da Mesa) e "+ repositório" quebra sozinho. Projetos e Mesa estão em "Ver como" | Na Mesa, a cabeça dela ocupa o topo, como no Web-Mesa. No menu, uma seção "Trabalho" com o selo da vez | Estrutura diferente do quadro: as raias começam em y≈333. "Ver como" sugere que Projetos é um jeito de ver sessões |
| 23 | MEDIUM | tipografia | `public/casca.css:269`, `celular.css:124`, `mesa.css:43,169,230,284,449`, `mesa-ficha.css:122`, `projetos.css:56` | Contadores com dígitos proporcionais: "1" tem 11 px e "0" tem 20 px | `font-variant-numeric: tabular-nums` | Quando um contador muda, a pílula encolhe 9 px e empurra o topo |
| 24 | MEDIUM | movimento | `public/style.css:64`, `families.css:14` (`grid-view.js:18`) | `.tile { animation: arrive 420ms … }` refaz em toda troca de visão e em todo reordenamento | Só o cartão novo anima (`data-nova`, que sai no `animationend`) | Entrada repetida numa interação frequente |
| 25 | MEDIUM | acessibilidade | `public/mesa-view.js:874`, `:776-779`; `mesa-ficha-view.js:63` | Fechar a gaveta ou a ficha só troca o hash, e o foco cai no `<body>` | Devolver o foco ao link da caixa que abriu | Quem usa teclado perde onde estava |
| 26 | MEDIUM | layout | `public/index.html:357-360`, `ajustes.css:8-11,173` | Na Nova demanda, "Abrir demanda" e "Cancelar" ficam abaixo da dobra (top=975 numa janela de 640) e não há ✕ | `.launch-botoes { position: sticky; bottom: 0; background: var(--cb-ceu) }` | A ação principal e a saída ficam fora da tela ao abrir |
| 27 | MEDIUM | layout | `public/celular.css:152,168,187` | A 320 px, os rótulos da barra de baixo quebram no meio ("Família/s", "Aparelh/o") | `.barra-item { padding: 0 }`, `.barra-lista { padding: 0 2px }` | É a navegação principal do celular |

**Abaixo do corte:** ficaram de fora 34 achados MEDIUM e LOW, listados a seguir.

## Abaixo do corte

**Acessibilidade.**
- Atalhos de uma tecla (N, G+letra, /) que não dá para desligar (2.1.4). Ponto: `comando.js:115`.
- Não há controle de pausa para os loops e o Clawd além do reduce do sistema (2.2.2).
- `role="listbox"`/`option` falsos na busca da Mesa (`mesa-view.js:110,379`).
- Foco atrás da barra fixa do celular (ver o achado 6).
- Campo Apelidos sem anel de foco (`projetos.css:283`).
- `.group-head` com 12×24 porque `min-width: 0` anula o de 24 px (`boards.css:50`).

**Layout.**
- O zoom do Mapa se divide em duas linhas (`orbit-view.js:133`: agrupar com `.orbit-levels`).
- A folha abre a 60% mesmo em tela baixa e o corpo some a 320×640 (`sheet-resize.js:40`).
- No celular, a ordem visual não segue a do DOM: o Uso é lido antes do `<h1>` (`celular.css:28-30`).

**Escrita.**
- O "não agir" aparece com três nomes: Manter, Cancelar e Voltar.
- Botões sem objeto ("Apagar", "Train (N)").
- "·" para juntar informações, contra o quadro Textos (`cartao.js:14`, `conversa.js`, `modos.js`, `projetos.js`).
- Rótulos diferentes no ⌘K e no detalhe ("Arquivar no painel" vs "Arquivar").
- "Sessão" com maiúscula no meio da frase.

**Tipografia.**
- JetBrains Mono em 600 sem esse peso carregado, o que gera negrito falso. Pontos: `projetos.css:195`, `mesa.css:57`, `mesa-ficha.css:50`, `detail.css:548`, `panel.css:180`, `style.css:133`.
- Sem espaço que não quebra entre número e unidade: "10 / h". Atualizar os testes junto.
- Tamanhos em px em vez de rem.
- `body` ainda na fonte mono antiga, e o "+ Padrão" dos Ajustes sai em Arial (`ajustes.css:354`).
- Sem `-webkit-font-smoothing`.
- O placeholder da busca da Mesa aparece cortado.

**Cor.**
- Tokens que não são usados (`--cb-carga-sem-leitura`, `--cb-ceu-gradiente` diferente do céu real, `--cb-aceso-brilho`, `--cb-encerrada-corpo`).
- O mesmo valor em quatro tokens de componente (#E4E2F8).
- Os hex de `aparencia.js` duplicam os de `tokens.css` sem teste que os amarre.

**UI.**
- Listas sobrepostas sem `overscroll-behavior: contain`: gaveta da Mesa, skills, sugestões, Arquivadas e prévias.
- Quatro funções que montam SVG, com traço entre 1.8 e 2.4. Unificar no `icone()` de `mesa-view.js` e usar dois traços.
- Glifos ▦ ≡ ⑂ no ⌘K onde o menu usa SVG.
- `.menu-item-conta` copia `.fila-n`.
- Raio não concêntrico em `.mesa-achado`.

**Movimento.**
- O halo copiado em 7 `@keyframes`, com cor fixa na Mesa. Unificar num `halo` com `--halo-cor`.
- Detalhe, folhas e Carga sem animação de saída. O ✕ some seco, enquanto o arraste desliza.
- A barra de uso anima `width` e a alça anima `height`/`margin`.
- `DESLIZE_MS = 260` diz ser igual ao token, que vale 300.

**Canvas.**
- A caixa Staging não mostra o progresso da Train ("4 de 12" e os pontos). Falta confirmar se o flow.sh traz esse dado.
- O menu não vira trilho com o detalhe aberto nem no Mapa. É decisão anotada só num comentário (`casca.css:4-5`); falta o dono confirmar.
- O vazio de Famílias é só texto, sem o loop que o plano pede.
- O Mapa no celular não tem quadro.

**Divergências do canvas que são decisões documentadas (não são achados).**
- "Nova demanda" em vez de "Nova sessão".
- Agora no lugar da Grade.
- Comparar e Ditar adiados.
- Barra com 6 itens (CelProjetos).
- "Novo projeto" laranja (ProjetosNovo).
- Poses do Clawd em vez dos efeitos do quadro Estados.
- Lista apagada a .55 com o detalhe aberto.

## Verificação

**Passou.**
- **Nomes acessíveis:** a árvore de acessibilidade (CDP) não tem nenhum controle sem nome nas 6 visões, nos 5 diálogos e no celular.
- **Foco visível:** todo Tab mostra anel, numa volta de até 70 paradas por visão.
- **Diálogos:** o Esc fecha e devolve o foco ao gatilho no ⌘K, Ajustes, Nova demanda, Carga e detalhe.
- **Movimento reduzido:**
  - `getAnimations()` fica vazio em todas as visões;
  - o núcleo roda a 52 rAF/s com a aba visível e para (0) com a aba escondida ou com reduce;
  - os vídeos viram imagem parada.
- **Rolagem lateral:** nenhuma página rola de lado de 320 a 1440 (`scrollWidth` igual à largura).
- **Fontes:** as três são servidas pelo próprio painel, com `font-display: swap`.
- **Campos no celular:** todos com 16 px ou mais.
- **Cores das situações:** batem exatamente com o quadro Fundamentos. Os rótulos coloridos sobre os cartões ficam entre 6,3 e 10,6:1.

**Não verificado.**
- **Sem estado para abrir:** pedido, pergunta e família reais; ficha e gaveta da Mesa; sessões ligadas.
- **Fora do headless:** leitor de tela real; toque e hover grudado em aparelho; teclado do celular.
- **Zoom de 200% de verdade:** foi simulado com as larguras 721 e 800.
- **Outras artes no topo do detalhe:** o contraste foi medido só na arte de "terminou". A de "rodando" deve ser pior.

## Veredito

**Block:** há 14 achados HIGH (12 gatilhos e mais 2). Os 7 domínios foram inspecionados; nenhum ficou como Not reviewed.

## Correções (11/12/2026)

**HIGH (#1 a #14):** todos corrigidos no commit `0fea78a` (PR #103).

**MEDIUM (#15 a #27) e Abaixo do corte:** corrigidos no commit seguinte, com quatro exceções.

- **Escala:** novos passos no `tokens.css`: espaço, raio, letra em rem, `--cb-lento`, `--cb-aperto` e canais `-rgb`. Os valores raros foram para o passo mais perto. Sobraram cerca de 58 cores soltas, quase todas sombras pretas ou brancas. O `test/tokens.test.js` confere os canais, as cores das Situações e se todo `var(--cb-*)` usado existe.
- **Componentes:** um ✕ só (40 px, 44 no celular, SVG), estados de botão compartilhados, um `@keyframes cb-halo` e um `icone.js` (traço 2 a partir de 18 px; o ⌘K usa os ícones do menu).
- **Mesa:** a cabeça da Mesa faz de topo e a barra das sessões some (decisão no plano). A busca é um `group`, os achados rolam sozinhos, o foco volta a quem abriu a gaveta ou a ficha, e o confirmar diz "Manter" ou "Cancelar".
- **Menu:** a seção Trabalho (Projetos e Mesa); no trilho, uma linha entre os grupos. O trilho segue manual (decisão no plano).
- **Textos:** Desligada e Sem sinal separados (anel parado e apagado), "aberta com claude --bg", "Apagar projeto"/"Manter o projeto", "Subir N Changes", vírgula no lugar de "·" nas telas da sessão, espaço sem quebra entre número e unidade.
- **Layout:** Nova demanda com ✕ e botões presos no pé; barra do celular sem partir "Famílias" a 320 px; zoom do Mapa num grupo só; folha inteira em tela baixa (< 700 px); cabeçalho de grupo de volta a 24 px; anel de foco no campo de Apelidos; Famílias vazio com o loop parado.
- **Acessibilidade:** em Este aparelho, chaves para os atalhos de uma tecla (G, N, /) e para as Animações. Desligadas, valem o mesmo que o "reduzir movimento".
- **Movimento:** só o cartão novo anima a entrada; detalhe, Carga e folha da família saem deslizando; a barra de uso e a alça animam por `transform`; o `DESLIZE_MS` foi para 300, como o `--cb-normal`.
- **Tipo:** JetBrains Mono a 400 (a 600 não é carregada); o "+ Padrão" na fonte do painel; `tabular-nums` no corpo.

**Não feito:**
- **Progresso da Train ("4 de 12"):** o `step-session list` do Dev-flow não traz progresso. Depende de dado novo lá.
- **Mapa no celular:** não há quadro para ele no canvas.
- **"Arquivar no painel":** fica, porque é o rótulo do quadro Web-Comando.
- **"·" na Mesa e em Projetos:** fica, porque os quadros dessas telas usam.

**Verificado** pelo proxy só de leitura, com o servidor real: Mesa sem a barra de cima, menu com Trabalho, trilho, Nova demanda, Ajustes, barra a 320 px, detalhe a 320×640 aberto inteiro, Mapa a 740 e as Animações desligadas (`data-quieto`, nenhuma animação na página). Não verificado: a saída deslizando no aparelho de verdade e o leitor de tela.
