# Clawdboard

Um painel que mostra, em tempo real, todas as sessões do Claude Code abertas no seu Mac e deixa você agir nelas de
longe: do celular, do tablet, de outra aba do navegador, de um display de bancada ou do relógio.

Você vê quem está **rodando**, quem está **esperando você**, quem **terminou** e quem está **parada**. Quando o
Claude pede uma permissão, faz uma pergunta ou quer aprovar um plano, dá para responder pelo painel sem voltar ao
computador.

> Projeto independente, sem ligação com a Anthropic. O nome do repositório, do serviço e da pasta de dados ainda é
> `painel-claude`.

<p align="center">
  <img src="docs/imagens/painel.png" alt="Quadros por projeto: cada Sessão com o Clawd na cor da Situação, o menu de vidro à esquerda com as visões, as Filas e o uso do plano" width="100%">
</p>

<p align="center">
  <img src="docs/imagens/painel-lateral.png" alt="Detalhe da Sessão aberto ao lado da lista compacta, com o pedido de permissão e os botões Negar e Permitir" width="100%">
</p>

<p align="center">
  <img src="docs/imagens/painel-mapa.png" alt="Mapa: os projetos em ilhas em volta do núcleo de partículas, com o cartão de pedido de uma Sessão" width="100%">
</p>

<p align="center">
  <img src="docs/imagens/painel-familia.png" alt="Linha da família: o pedido inicial, a Sessão principal, as filhas, o Subagente e a decisão que espera você, ligados por fios" width="100%">
</p>

<p align="center">
  <img src="docs/imagens/painel-agora.png" alt="Visão Agora: as Sessões numa lista só, por urgência" width="100%">
</p>

<p align="center">
  <img src="docs/imagens/painel-mesa.png" alt="Mesa do Dev-flow: uma raia por repositório, com as caixas Revisar, Staging, Validação e Production, os selos de sua vez e de Espera e as Sessões de passo abertas fora do painel" width="100%">
</p>

<table>
  <tr>
    <td align="center"><img src="docs/imagens/celular-agora.png" alt="Agora no celular, com os contadores, o uso do plano e a barra de baixo" width="240"><br><sub>Agora no celular</sub></td>
    <td align="center"><img src="docs/imagens/celular-permissao.png" alt="Pedido de permissão aberto no celular, com os botões Negar e Permitir" width="240"><br><sub>Aprovar um comando pelo celular</sub></td>
    <td align="center"><img src="docs/imagens/celular-pergunta.png" alt="Pergunta do Claude com as opções e o campo de resposta livre" width="240"><br><sub>Responder uma pergunta do Claude</sub></td>
  </tr>
</table>

> **Versão 0.5.0:** visual novo em todas as Telas (Clawdboard), com o Clawd na cor da Situação, as visões Agora, Mapa
> em ilhas e Linha da família, as Filas, o comando ⌘K e a Carga das Máquinas. Funciona só no **macOS** por
> enquanto (veja [Futuro](#futuro)). Baixe a última versão em [Releases](https://github.com/gflexdev/painel-claude/releases/latest).

## O que dá para fazer

**Monitorar**

- Ver as sessões de quatro jeitos, pelo menu à esquerda (cada aparelho lembra o seu):
  - **Quadros:** um quadro por projeto, com quantas esperam, rodam ou pararam. O quadro fica com a borda
    avermelhada quando algo lá dentro espera você. Dá para recolher e para fixar no começo.
  - **Agora:** todas as sessões numa lista só, por urgência, com a frase do que cada uma faz.
  - **Mapa:** os projetos em ilhas em volta do núcleo, com as sessões e os subagentes de cada um.
  - **Famílias:** a Linha da família, do seu pedido inicial até as filhas, os subagentes e o que espera você.
- **O Clawd:** toda sessão tem o mesmo personagem, pintado na cor da Situação e com a pose dela (acena quando
  espera você, anda quando roda, comemora quando terminou, dorme quando parou).
- A ordem é por urgência: primeiro quem espera você, depois erro, depois "terminou", depois rodando e, por último,
  parada.
- **Filas** no menu: Esperando você, Vigiadas e Agendadas filtram as visões (o filtro vai para o endereço, como
  `?fila=vigiadas`); Arquivadas lista as sessões arquivadas no painel.
- Saber o que cada uma está fazendo agora: lendo, editando, rodando comando, na web, delegando, planejando,
  perguntando ou pensando.
- **Subagentes:** quando uma sessão chama ajudantes (a ferramenta Agent), o painel mostra cada um, com o tipo, o
  que faz e há quanto tempo. Se o pedido de permissão vier de um subagente, o painel diz qual.
- **Famílias:** uma sessão que abriu outras no app do Claude aparece com as filhas ligadas a ela.
- **Sessões já abertas** aparecem sozinhas em até 1 minuto, pelo comando `claude agents --json` do próprio Claude
  Code, sem esperar você mandar algo nelas.
- **Tarefas agendadas** do app do Claude ficam na Fila Agendadas.
- **Trabalho em segundo plano:** uma sessão que terminou o turno mas deixou um comando ou um subagente rodando
  continua como "rodando", e não como parada.
- **Arquivar no painel:** tira uma sessão das visões sem mexer no app do Claude. Ela volta sozinha se pedir algo a
  você.
- **Cor do projeto:** cada projeto ganha uma cor que não muda e é a mesma em todas as Telas.
- **Mesa do Dev-flow** (opcional): a Fila de Maintainer de cada repositório do Dev-flow numa tela só, lida do plugin
  `jp`, com a gaveta de cada caixa, a busca por PR, a Ficha da Change e um Aviso quando chega Change nova.

**Acompanhar**

- Tocar numa sessão e ver a conversa: o seu pedido, as ferramentas usadas e a resposta (com o markdown formatado).
  No computador o detalhe abre ao lado, com a lista compacta das sessões ainda à vista; no celular, numa folha que
  sobe de baixo.
- Ver o tamanho do contexto em tokens, o modelo e há quanto tempo ela está aberta.
- Acompanhar o **uso do plano** (limite de 5 h e da semana), com uma linha de ritmo: dá para usar mais, você está
  no ritmo ou vai acabar antes do reset.
- **Carga das Máquinas** (opcional): CPU, memória e o que mais pesa no Mac e nas VPS, com o sistema e o chip.

**Decidir**

- **Permissões:** Permitir ou Negar um comando, uma edição ou o acesso a um site, também direto no Mapa.
- **Perguntas do Claude:** escolher as opções (uma ou várias) ou escrever a resposta com as suas palavras.
- **Planos:** Aprovar ou Recusar o plano, lendo-o por extenso.

Vale quem responder primeiro: o painel ou o diálogo no Mac. Se você responder no Mac, o pedido some do
painel.

**Agir nas sessões (desligado até você ligar nos Ajustes)**

Três coisas vão além de aprovar e por isso começam desligadas. Cada uma se liga em **Ajustes** (botão ⚙), e
só pelo painel aberto no próprio Mac:

- **Mandar mensagens às sessões:** um campo "Mensagem para esta sessão" no detalhe. A sessão recebe a mensagem
  marcada como vinda do painel, mesmo parada, e o detalhe mostra a conversa pelo painel.
- **Abrir sessões pelo painel:** **Nova demanda** abre uma sessão pelo motor do painel (Agent SDK, sempre pelo
  plano) numa pasta que o painel já conhece; "+ Demanda filha" no detalhe abre uma na mesma pasta, ligada à de
  origem. Com "Vigiar" marcado, ela já nasce vigiada. A conversa aparece ao vivo no detalhe, com Interromper e
  Encerrar.
- **Fechar e apagar sessões:** só as sessões em segundo plano abertas com `claude --bg`. Encerrar uma sessão do
  motor não depende deste ajuste.
  Fechar e apagar pedem confirmação numa janela; apagar remove também o worktree da sessão. Arquivar não pede:
  o retorno traz um **Desfazer**.

**Extras**

- **Comando ⌘K:** buscar uma sessão ou agir nela (aprovar, abrir, vigiar, arquivar) e trocar de visão sem tirar
  a mão do teclado.
- **Sessões de um servidor** (uma VPS, por exemplo) no mesmo painel, com o nome da Máquina na sessão (avançado).

## Antes de começar

| Precisa | Por quê |
|---|---|
| Um Mac com macOS (testado no macOS 26) | O painel roda como um serviço do macOS. |
| [Claude Code](https://claude.com/claude-code) instalado e aberto pelo menos uma vez | O painel lê os eventos dele. |
| [Node.js](https://nodejs.org) 22.13 ou mais novo | O servidor do painel é em Node (o banco usa o SQLite que vem nele). Se faltar, o instalador oferece instalar pelo Homebrew. |
| Conta na [Cloudflare](https://cloudflare.com) com um domínio e o `cloudflared` (opcional) | Abrir o painel de qualquer lugar e instalar como app no celular, com login e passkey. |

## Instalar no Mac

1. Baixe a pasta do painel: o `.zip` que você recebeu ou um clone do repositório. Descompacte onde quiser, por
   exemplo em Downloads.
2. Abra o **Terminal**, entre na pasta e rode o instalador:

   ```bash
   cd ~/Downloads/painel-claude
   bash instalar.sh
   ```

3. Responda às perguntas que aparecerem:
   - **Instalar o Node.js?** Só aparece se ele faltar.
4. No fim, o instalador mostra o **link com o seu token**, algo como `http://127.0.0.1:7777/?t=…`. Abra no
   navegador do Mac para conferir.
5. As sessões novas aparecem sozinhas. As que já estavam abertas aparecem em até 1 minuto (o painel pergunta ao
   `claude agents --json`) e passam a mostrar tudo no próximo pedido que você fizer nelas.

### O que o instalador muda no seu Mac

- Copia o painel para `~/.local/share/painel-claude/app`. Depois disso, pode apagar a pasta baixada.
- Acrescenta os hooks do painel em `~/.claude/settings.json`, sem tirar os que você já tinha. Antes, guarda um
  backup ao lado (`settings.json.bak-painel-…`).
- Liga a status line do painel, que é por onde chega o uso do plano. Se você já tinha uma, ela continua
  aparecendo igual: a do painel só lê os dados e chama a sua.
- Cria um serviço que sobe junto com o Mac e se reinicia sozinho se cair. Não precisa deixar o Terminal aberto.
- Guarda o token, o estado e os logs em `~/.config/painel-claude/`.

Rodar o instalador de novo é seguro: nada se duplica, e o token continua o mesmo.

### Atualizar

Baixe a versão nova e rode `bash instalar.sh` de dentro dela. O token e as preferências continuam.

### Desinstalar

```bash
bash ~/.local/share/painel-claude/app/desinstalar.sh
```

Isso tira os hooks e o serviço e devolve a sua status line de antes. Com `--tudo` no fim, apaga também o app e os
dados (token e histórico).

## Abrir no celular ou no tablet

Há dois jeitos.

**Na mesma rede Wi-Fi do Mac (desligado por padrão)**

O painel ouve só o próprio Mac (`127.0.0.1`). Pela rede local, o token vai sem TLS e o pedido não passa pelo
Access, então qualquer aparelho dessa rede com o token aprova comandos no Mac. Se mesmo assim quiser:

1. Ponha `"host": "0.0.0.0"` em `~/.config/painel-claude/config.json` e rode o instalador de novo.
2. No fim, ele lista links como `http://192.168.x.x:7777/?t=…` (rede local). Abra no navegador do celular.
3. Funciona como página, mas só na mesma rede. Para instalar como app, use o jeito abaixo.

**De qualquer lugar, como app, pelo túnel da Cloudflare (recomendado)**

O Mac abre uma conexão de saída até a Cloudflare (o `cloudflared`), e o painel ganha um endereço seu, como
`https://painel.seu-dominio.com`. Nenhuma porta do roteador é aberta. Na frente de tudo fica o Cloudflare Access:
para entrar, o celular e o navegador pedem um código por e-mail e a sua passkey (pode ficar no 1Password). O
relógio, o display e a VPS entram com uma Chave de aparelho cada um. Detalhes e motivos na
[ADR 0004](docs/adr/0004-acesso-de-fora-pelo-tunel-da-cloudflare.md).

1. Uma vez, na sua conta da Cloudflare: crie o túnel, o DNS e o app do Access com MFA (o passo a passo está na
   [parte 0 do plano](docs/acesso-de-fora-plano.md#parte-0-conta-da-cloudflare-cada-passo-com-a-confirmação-do-dono)):

   ```bash
   cloudflared tunnel login
   ```

   ```bash
   cloudflared tunnel create --credentials-file ~/.config/painel-claude/cloudflared/painel.json painel
   ```

   ```bash
   cloudflared tunnel route dns painel painel.seu-dominio.com
   ```

   Ainda na Cloudflare, crie uma **Cache Rule** para o host do painel (`http.host eq "painel.seu-dominio.com"`),
   com **Bypass cache** e o **Browser TTL** em **Respect origin TTL**. Sem ela, a Cloudflare troca o `no-cache` do
   painel por 4 horas de cache nos `.js`, e depois de uma atualização o celular fica com a página velha, sem
   conseguir falar com o Mac.

2. Ligue o túnel no Mac, com a equipe e o "Application Audience (AUD) Tag" do app do Access:

   ```bash
   node scripts/tunel.js ligar --host painel.seu-dominio.com --equipe sua-equipe.cloudflareaccess.com --aud <AUD>
   ```

   Ele cria o serviço do `cloudflared` no launchd, ao lado do painel. Rodar o instalador de novo mantém o serviço.
3. No painel aberto no Mac, abra **Ajustes → Parear um aparelho** e aponte a câmera do celular para o QR. O código
   vale 5 minutos e uma vez só, e o token não aparece em lugar nenhum.
4. No celular, entre no Access (código por e-mail e passkey) e instale como app (veja o [FAQ](#faq)).

## Usando o painel

- **Cores da Situação:** coral = esperando você, âmbar = rodando, azul = terminou e você ainda não viu, verde =
  parada, roxo = erro. O Clawd, o anel em volta dele e a palavra da ação usam a mesma cor.
- **Menu:** as visões, a busca ⌘K, as Filas e o uso do plano. O botão no alto, ao lado do nome, fecha o menu num
  trilho só com os ícones e abre de novo; cada aparelho lembra a sua escolha.
- **Tocar numa sessão:** abre o detalhe. Se ela estava em "terminou", passa para vista.
- **Quadros:** a seta recolhe o quadro; o pino fixa o quadro no começo. O mesmo pino destaca o projeto no Mapa.
  Os dois valem por aparelho.
- **Mapa:** "Mostrar até" escolhe Projetos, Sessões ou também os Subagentes; − e + dão zoom; "Caber na tela" volta
  a mostrar tudo. Arraste para mover; pinça ou ctrl + roda para zoom. A sessão que espera você ganha um cartão com
  Negar e Permitir ali mesmo.
- **Famílias:** Linha mostra a família em etapas ligadas por fios; Árvore e Lista mostram a mesma família de
  outro jeito.
- **Detalhe ao lado:** no computador, o detalhe abre à direita e as sessões viram uma lista compacta ao lado (com o
  menu aberto, a partir de 1280 px de largura; com o trilho, de 1100 px). Em janela menor o detalhe ocupa a área
  toda. Esc fecha.
- **Teclado:** ⌘K abre a busca; G e a letra da visão trocam de visão; N abre uma Nova demanda.
- **No celular:** a visão Agora é o início, com os contadores, o uso do plano e a barra de baixo (Agora, Mapa,
  Nova demanda, Famílias e Este aparelho). O detalhe sobe de baixo, com Negar e Permitir presos embaixo.
- **Pedido pendente:** o detalhe mostra o comando inteiro (ou a pergunta, ou o plano) e os botões. Depois de
  responder, o Claude segue na hora.
- **Ajustes:** o botão ⚙. No celular as chaves só mostram como estão, com o aviso "Para mudar, abra o painel no
  Mac".
- **Vigiar:** no detalhe da sessão. Uma sessão vigiada manda um Aviso a cada aparelho com os Avisos ligados quando
  termina, dá erro, fica esperando você ou acaba o turno deixando só comandos em segundo plano. Tocar no Aviso abre
  o painel no detalhe dela, e um Aviso novo da mesma sessão substitui o anterior. Terminou e erro encerram a vigia.
- **Avisos neste aparelho:** nos Ajustes, em "Neste aparelho". Toque em **Ligar** e permita as notificações: o
  Aviso chega mesmo com o app do painel fechado, e o relógio Garmin repete. **Mandar Aviso de teste** confere o
  caminho todo. A linha diz se o aparelho está recebendo, bloqueado (libere nas informações do site) ou sem
  suporte. No Android, instale o painel como app pelo Chrome, pelo endereço `https` do túnel.
- **Mac fora do ar:** uma faixa vermelha no topo diz há quanto tempo o painel não tem notícia do Mac.

## Segurança

- **O link com `?t=…` é a chave do seu Mac.** Quem tiver o link pode aprovar comandos no seu computador. Não
  mande o seu link para ninguém, nem em print.
- Cada pessoa instala no próprio Mac e tem o próprio token, gerado na instalação.
- **De fora, tudo passa pela Cloudflare.** Com o túnel ligado, os pedidos de fora chegam ao Mac pela Cloudflare,
  e só depois de o Access conferir o seu login com passkey (ou a Chave de aparelho do relógio, do display e da VPS).
  O painel confere de novo o carimbo do Access antes de responder. Sem o túnel, nada sai do seu Mac.
- **Os Avisos**, se você ligar: o Aviso passa pelo serviço de push do navegador do celular (no
  Android, o do Google), criptografado de ponta a ponta para o aparelho, e leva só a situação, o nome da sessão e o
  projeto. Nunca o comando nem um trecho da resposta, porque aparece na tela bloqueada e no relógio.
- **Ajustes desligados por padrão.** Mandar mensagens, abrir e fechar sessões ficam desligados até você ligar,
  e só dá para ligar pelo painel aberto no próprio Mac (`http://127.0.0.1:7777`). Pelo celular, pelo túnel ou
  pela rede, o pedido para mudar os Ajustes é recusado, mesmo com o token. Com eles ligados, quem tiver o link
  também pode mandar pedidos às suas sessões.
- **O relógio e o display têm tokens próprios.** O do relógio só lê a lista dele e liga ou desliga a vigia; o do
  display só lê as sessões, decide pedidos, vigia e arquiva. Se um deles se perder, rode
  `node scripts/relogio.js revogar` ou `node scripts/bancada.js revogar` e revogue a Chave de aparelho dele no Access:
  ele para de funcionar e o token das outras telas continua o mesmo.
- **Parear sem mostrar o token.** O QR de "Parear um aparelho" só aparece no painel aberto no próprio Mac e leva um
  código de uso único que vale 5 minutos, nunca o token.
- Para trocar o token (se ele vazar): apague a linha `"token"` de `~/.config/painel-claude/config.json` e rode
  `bash instalar.sh` de novo. Ele gera outro, e os aparelhos vão pedir o link novo.

## FAQ

**Funciona no Windows ou no Linux?**
Ainda não. O painel depende de três coisas do macOS: o serviço que sobe com o Mac (launchd), os scripts de hook
em shell e o instalador. No Linux daria para adaptar com pouco trabalho (systemd no lugar do launchd). No Windows,
os hooks precisam ser reescritos. Os dois estão em [Futuro](#futuro). Enquanto isso, um servidor Linux já pode
**mandar as sessões dele** para o painel de um Mac (veja [Sessões de um servidor](#sessões-de-um-servidor-avançado)).

**Como fixo o painel na tela inicial do celular?**
Abra o endereço `https` do túnel e:

- **iPhone (Safari):** botão Compartilhar → **Adicionar à Tela de Início**.
- **Android (Chrome):** menu ⋮ → **Instalar app** ou **Adicionar à tela inicial**.

Ele abre em tela cheia, com ícone próprio, como um app. Pelo link `http://` da rede local, o celular cria só um
atalho para o navegador.

**E no Mac, dá para deixar como app no Dock?**
Sim. No Chrome, abra `http://127.0.0.1:7777/?t=…` e use o menu ⋮ → **Transmitir, salvar e compartilhar** →
**Instalar página como app**. No Safari: **Arquivo → Adicionar ao Dock**.

**Quero deixar um tablet velho só com o painel na mesa.**
Abra o link, instale como app e deixe o tablet na tomada. No Android, ative "Permanecer ativo" nas Opções do
desenvolvedor para a tela não apagar.

**Preciso deixar o Terminal aberto?**
Não. O painel roda como serviço, sobe sozinho quando o Mac liga e se reinicia se cair.

**Uso o Claude Code no app do Claude, no VS Code ou no terminal. Aparece tudo?**
Sim. Os hooks ficam no `~/.claude/settings.json`, que vale para todo lugar onde o Claude Code roda com o seu
usuário. O cartão mostra de onde veio a sessão.

**De onde vem o uso do plano?**
Do próprio Claude Code. A cada 5 min (com sessão rodando; parado, a cada 30), o painel roda o seu `claude` com o
comando `/usage` em modo não interativo, como se você digitasse `/usage`. Vêm os mesmos números da tela de Usage,
com o horário do reset e o limite por modelo. Não gasta nada do plano (0 tokens), e o painel nunca lê o seu login:
quem pergunta à Anthropic é o Claude Code instalado. Precisa do `claude` instalado no terminal e com login feito;
o instalador guarda onde ele está e avisa se não achar.

Entre uma consulta e outra, a status line das sessões de terminal atualiza na hora. Sem o `claude`, o painel usa
o % que o app do Claude guarda (atualiza poucas vezes por dia). Por regra da Anthropic, o painel não usa o token
do Keychain, os cookies do navegador nem pede o seu login.

**Por que algumas sessões não aparecem como família?**
O vínculo de "sessão filha" vem do app do Claude no Mac. Sessões abertas no terminal ou na VPS não guardam quem as
abriu, então aparecem soltas. Se a sessão mãe já saiu do painel, a filha aparece solta com "↳ sessão filha".

**Uma sessão não aparece.**
As sessões já abertas aparecem em até 1 minuto, pelo `claude agents --json`. Se o painel não acha o `claude`
(o instalador avisa), elas aparecem no próximo pedido que você fizer nelas. Se mesmo assim não aparecer, feche e
abra a sessão. Veja também se ela não está arquivada no painel ("arquivadas N" no topo) ou se é de tarefa
agendada com o ⏱ desligado.

**O que os Ajustes ligam, e é seguro?**
Os três ajustes deixam o painel agir nas sessões, não só aprovar, e por isso começam desligados:

- **Mandar mensagens:** a mensagem chega à sessão como um aviso marcado "digitado no Painel Claude, fora desta
  janela". Ela não conta como aprovação de permissão: a sessão continua pedindo permissão como sempre.
- **Abrir sessões:** o motor do painel abre o `claude` instalado pelo Agent SDK, numa pasta de projeto que o
  painel já viu numa sessão sua, sempre pelo login do plano: o ambiente vai sem chaves de API e a sessão que abrir
  por outra conta é recusada. Não dá para escolher outra pasta.
- **Fechar e apagar:** usa `claude stop` e `claude rm`, só em sessões em segundo plano. O painel nunca encerra
  uma sessão do app ou do terminal. Apagar remove também o worktree da sessão.

Só o painel aberto no próprio Mac muda os Ajustes. Desligar volta tudo ao que era: os botões somem e o servidor
recusa esses pedidos com "desligado nos Ajustes".

**Liguei as mensagens e a sessão diz que "ainda não está ouvindo o painel".**
A sessão passa a ouvir o painel no fim do próximo turno dela (ou quando é aberta de novo). Mande um pedido
qualquer pelo Mac, ou espere ela terminar o que está fazendo.

**Arquivar no painel arquiva no app do Claude?**
Não. Arquivar vale só para o painel: a sessão some dos quadros e do mapa, e o app do Claude fica como estava.

**Uma sessão fechada continua "rodando".**
Às vezes o Claude fecha sem avisar. Depois de 15 min sem notícia, o cartão mostra "sem sinal há …", e a sessão sai
sozinha do painel mais tarde.

**Respondi no Mac e no celular ao mesmo tempo. Qual vale?**
O primeiro que chegar. O outro é ignorado, e o painel avisa que o pedido já foi respondido.

**O Mac dormiu. O Claude trava?**
Não. Os hooks desistem em 1 s se o painel não responder, e o Claude segue normal. O celular mostra "Sem conexão
com o Mac" até ele acordar.

**O macOS perguntou se o "node" pode aceitar conexões.**
Responda **Permitir** se quiser abrir o painel pela rede Wi-Fi. Pelo túnel, não precisa.

**Tenho dois Macs.**
Instale nos dois. Cada um tem o próprio painel e o próprio token.

**Onde ficam os logs, se algo der errado?**
Em `~/.config/painel-claude/servidor.log`. Para reiniciar o serviço:

```bash
launchctl kickstart -k gui/$(id -u)/br.com.gflex.painel-claude
```

## Relógio Garmin (opcional)

Um app para o Forerunner 165 com a cara do antigo mostrador redondo de mesa: o Mapa com o Clawd, a lista das sessões em
movimento, o uso do plano e o detalhe de cada sessão. Vibra e abre a sessão quando ela passa a esperar você. No
detalhe, o START vigia a sessão (ou para de vigiar). Ele só vigia: não aprova, não responde nem manda pedidos. Passa
pelo túnel (o celular só precisa do Garmin Connect) e é instalado pelo cabo, com um token próprio que só lê essa lista e
liga ou desliga a vigia, e a Chave de aparelho dele no Access. Rode `relogio/scripts/instalar.sh`. Detalhes em [relogio/README.md](relogio/README.md).

## Sessões de um servidor (avançado)

Se você roda o Claude Code numa VPS ou noutra máquina Linux, as sessões de lá podem aparecer no painel do Mac,
com o nome da Máquina na sessão e aprovação pelo painel. Precisa do túnel ligado, da Chave de aparelho da máquina
(`scripts/chave-aparelho.sh vps-dev`) e de acesso SSH do Mac ao servidor:

```bash
cd ~/.local/share/painel-claude/app
npm run install-vps -- <alias-ssh> --nome <nome-da-maquina>
```

Como funciona e as regras de segurança: [docs/tecnico.md](docs/tecnico.md#sessões-de-outra-máquina-vps).

## Futuro

- **Em breve: painel de bancada.** Uma tela touch de 4" com ESP32 (Guition ESP32-4848S040), ligada na tomada e no
  Wi-Fi, ao lado do computador, mostrando as sessões e com os mesmos botões. O firmware já roda no simulador e
  está em [firmware/](firmware/README.md); falta testar na placa e desenhar a caixa impressa em 3D.
- **Linux:** instalador com systemd no lugar do launchd.
- **Windows:** hooks em PowerShell e instalador próprio.
- **Subagentes e famílias também no ESP32.**
- **Mensagens para sessões de outra máquina (VPS).**

## Licença

[PolyForm Noncommercial 1.0.0](LICENSE.md). Em resumo:

- **Pode:** usar, estudar, modificar e compartilhar, para uso pessoal, estudo, pesquisa, hobby e em
  organizações sem fins lucrativos (escolas, ONGs, órgãos públicos).
- **Não pode:** vender, oferecer como produto ou serviço pago, nem usar com fim comercial.
- **Ao compartilhar:** mande junto o arquivo de licença e a linha `Required Notice` do fim dele.

O resumo acima é só um guia; o que vale é o texto da licença. Para uso comercial, fale com o autor.

## Para quem quer mexer no código

API, hooks, segurança e desenvolvimento: [docs/tecnico.md](docs/tecnico.md). Testes: `npm test`.

As imagens deste README são de um painel de demonstração com sessões de exemplo, geradas por
`scripts/capturas.mjs`. Nenhuma sessão real aparece nelas.
