# App do relógio (Forerunner 165)

Watch-app Connect IQ com as visões do mostrador redondo de mesa, nas cores do Clawdboard e com o Clawd de
estrelas (a mesma Situação, a mesma cor e a mesma ordem de urgência do painel web, `public/aparencia.js`). As fontes
ainda são as do mostrador (Space Grotesk e JetBrains Mono). Mostra as sessões **em movimento**, até 8, na ordem de
urgência da grade, e deixa vigiar cada uma.

O mostrador redondo (Waveshare AMOLED 1,75") foi descontinuado em 04/12/2026. Os comentários do relógio que citam
`firmware/src/round/` e "o mostrador" falam do código de onde ele foi portado, que continua no git: o commit
`f73eae6` (`git show f73eae6:firmware/src/round/pages.cpp`, por exemplo) é o último com ele.

- **Três páginas**, trocadas deslizando para o lado ou com UP/DOWN (as bolinhas embaixo dizem onde você está):
  - **Visão geral**: o Mapa numa órbita tracejada, com um astro por sessão (o Clawd pequeno e o anel da
    Situação: halo que pulsa, arco que gira, tracejado ou cheio) e o Clawd grande no meio, na Situação mais
    urgente. Ele pula e acena (esperando você), anda digitando (rodando), comemora (terminou), treme com olhos
    de X (erro) ou dorme com zzz (tudo parado). Tocar num astro abre a sessão; tocar no Clawd do meio (ou START)
    faz ele pular com um coração. Em cima, a hora; embaixo, "1 espera  4 rodam  1 ver  1 erro" (só os números,
    se não couber) ou "tudo parado".
  - **Sessões**: a lista com o Clawd, o ícone da atividade, a palavra do tile ("APROVAR?", "EDITANDO"…) e o tempo
    na situação. UP/DOWN anda pela lista; START ou tocar abre a sessão.
  - **Uso do plano**: a janela de 5 h no arco de fora e a semana no de dentro, com o tracinho do ritmo e quando
    zera.
- **Detalhe**: o Clawd da sessão no astro, com o contexto no anel em volta, o nome, a Situação com o que ela
  está fazendo e há quanto tempo, e os números (contexto, pedidos, aberta há quanto tempo). UP/DOWN passa para a sessão vizinha; BACK (ou deslizar para baixo) volta.
- **Vigiar**: no detalhe, o START vigia a sessão ou para de vigiar, e o relógio vibra curto quando o painel
  confirma. A última linha diz como está ("START vigia" ou "◉ vigiada · START para") e, se não deu, o motivo
  ("sem celular", "sessão encerrada"…). A vigia é uma só: aparece também no painel web e no celular, e a vigiada lá
  aparece aqui. A **Sessão vigiada** leva o ◉ no fim do nome, na lista, e embaixo à direita do Clawd, na órbita.
  Tocar na tela do detalhe não vigia, para não ligar sem querer. Na lista e na Visão geral, tocar ou o START
  continuam abrindo o detalhe.
- **Esperando você**: quando uma sessão passa a esperar você, o relógio vibra duas vezes (o "plim-plim" do
  mostrador) e abre a sessão sozinho, com a borda vermelha pulsando e o pedido ("PEDE PERMISSÃO · BASH"). Não há
  Permitir nem Negar: a decisão fica para o Mac ou o celular. Ao abrir o app, quem já
  esperava não vibra de novo. Com o app fechado, quem avisa é o Aviso do celular, que o Garmin repete no pulso.

O relógio só vigia: não aprova permissões, não responde perguntas e não manda pedidos.

O que fica de fora do mostrador: o brilho que escurece sozinho (o relógio cuida da tela) e os botões de decidir
pedidos. O relógio nunca recebe o comando, o pedido nem trecho de resposta.

O pedido sai do relógio, passa pelo Garmin Connect do celular e pela internet até o Endereço do painel
(`https://painel.gflex.dev`), onde o Access da Cloudflare confere a Chave de aparelho do relógio e o Túnel o leva
ao Mac ([ADR 0004](../docs/adr/0004-acesso-de-fora-pelo-tunel-da-cloudflare.md)). No celular, basta o Garmin
Connect.

## Instalar

Precisa de: o painel instalado com o túnel ligado (README da raiz), a Chave de aparelho do relógio guardada
(`scripts/chave-aparelho.sh relogio`, com o service token `painel-relogio` do Access), o SDK do Connect IQ marcado como
Current no SDK Manager, Java 11, a chave de desenvolvedor em `~/.garmin-ciq/developer_key.der` e o
[OpenMTP](https://openmtp.ganeshrvel.com).

```bash
relogio/scripts/instalar.sh
```

O script:
1. gera o token do relógio, se ainda não houver, e reinicia o painel para ele valer;
2. compila o app com o Endereço do painel, o token e a Chave de aparelho como constantes (ADR 0002). Eles ficam em
   `relogio/gerado/` e o `.prg` em `relogio/bin/`, as duas pastas fora do git;
3. fecha o *Android File Transfer Agent*, mostra o `.prg` no Finder e abre o OpenMTP;
4. diz o passo que falta: arrastar o `.prg` para **GARMIN → Apps** no relógio e desconectar o cabo.

Para o Forerunner 165 Music, use `relogio/scripts/instalar.sh fr165m`. O cabeçalho do OpenMTP mostra o modelo.

## Token do relógio

O relógio tem um token só dele, separado do token das **Telas**. Ele vale só para a lista do relógio
(`GET /api/watch`) e para vigiar e parar de vigiar (`POST /api/sessions/:id/watch` e `/unwatch`): em qualquer
outra rota recebe 401.

```bash
node scripts/relogio.js token     # gera (se não houver) e reinicia o painel
node scripts/relogio.js revogar   # apaga: o relógio passa a mostrar "token inválido"
```

Se o relógio se perder, revogue. Para voltar a usar, rode o `instalar.sh` de novo: ele gera outro token e
compila com ele.

## O que o relógio diz quando algo falha

Os erros caem em três famílias, as mesmas do display: a **rede** (o caminho até o celular e a internet dele), o
**Mac** (o painel não responde, ou responde mal) e a **credencial** (só volta instalando o app de novo).

| Família | Na tela | Quer dizer |
|---|---|---|
| rede | sem celular | `-104`: o relógio não está conectado ao celular (os outros erros do Bluetooth, `-2` a `-103`, também são rede) |
| rede | sem internet no celular | `-300` em menos de 2 s: o celular não chegou à internet |
| Mac | painel não respondeu | `-300` demorado: o Mac está desligado ou o painel caiu |
| Mac | Mac fora do ar | 502, 503 ou 52x/530 da Cloudflare: o Túnel não achou o Mac (dormindo, desligado ou sem rede) |
| Mac | sessão encerrada | 404 ao vigiar: a sessão acabou antes do pedido chegar ao painel |
| Mac | resposta grande | `-402`: a resposta passou do limite do 165 (~27 kB) |
| credencial | token inválido | 401: o token foi revogado ou trocado. Instale o app de novo |
| credencial | chave recusada | 403: o Access recusou a Chave de aparelho (vencida ou revogada). Guarde outra e instale de novo |
| credencial | precisa de https | `-1001`: o endereço compilado não é https |

Qualquer outro código ("erro 500") fica com o Mac. Sem dado ainda, a tela mostra o Clawd cinza, o motivo e o que
fazer: dormindo com zzz na rede e no Mac (volta sozinho), com os olhos em X na credencial. Se já havia um painel na
tela, ele fica, e o erro aparece numa pílula vermelha no topo.

## Desenvolver

```bash
relogio/scripts/test.sh                 # testes (:test) da lógica pura, no simulador
relogio/scripts/run-sim.sh              # compila e abre no simulador, contra o painel de verdade pelo Túnel
relogio/scripts/screenshot-sim.sh       # captura a janela do simulador em relogio/bin/simulador.png
```

- Lógica pura e testada: `source/model/` (`Leitura` lê as respostas, `Situacao` dá a Situação, a cor e a
  urgência, `Palavras` monta os textos, `Cores` traz a paleta, `Erros` dá nome aos erros e a família de cada um) e `source/clawd/`
  (`Sprites` escolhe o sprite e o quadro da Situação; `Clawd` desenha o Clawd pequeno em código). As telas ficam
  em `source/ui/`; as medidas do mostrador (466 px) vão à tela por `Tela.s`, as do canvas (`Relogio.dc.html`, já
  em 390 px) por `Tela.d`.
- Sprites do Clawd grande: `python3 relogio/tools/gerar-sprites.py` gera os 24 PNG (6 Situações x 4 quadros,
  96 x 72, paleta de 4 cores com o brilho assado sobre o preto) em `resources/sprites/`. Rode de novo depois de
  mudar uma cor ou uma pose e faça commit dos PNG. São carregados uma vez, na abertura (~86 KB no pool gráfico).
- Ícone do app (o CB de poeira, 54 x 54, o launcherIcon do 165): sai de `node scripts/gerar-icones.js`, junto com
  os ícones do painel, em `resources/drawables/launcher_icon.png`. Mudou o CB (`public/marca.js`)? Rode de novo.
  Não dá para reduzi-los com `drawBitmap2` (escala só com cor nativa): o Clawd do detalhe é o pequeno, em código.
- Fontes: `relogio/tools/gerar-fontes.sh` baixa as mesmas do firmware e gera os BMFont de `resources/fonts/`
  (precisa do `uv`). Os tamanhos são maiores que a conta direta, porque a tela do 165 é fisicamente menor.
- O app anima a 8 quadros por segundo e busca a lista a cada 10 s, só enquanto está aberto.
- No `BehaviorDelegate`, o comportamento vem antes do evento bruto: a Visão geral, a lista e o detalhe devolvem `false` em
  `onSelect` para o START chegar em `onKey` e o toque em `onTap`, com as coordenadas.
- `PAINEL_URL=https://…` no `build.sh` troca o endereço. O simulador também recusa `http` (`-1001`). Para testar um
  painel de outro branch, suba-o numa porta livre, com uma cópia dos dados (`PAINEL_DIR`) e `tunnel.port` próprio,
  e aponte o `cloudflared` para essa porta só enquanto testa.
- As capturas mostram sessões de verdade: ficam em `relogio/bin/`, fora do git.
- Os scripts seguem os do projeto `garmin-hevy`, onde o ambiente do Connect IQ foi validado.
