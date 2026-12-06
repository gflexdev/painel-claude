# Firmware do display de bancada

Firmware da **Guition ESP32-4848S040** (ESP32-S3, 16 MB de flash e 8 MB de PSRAM, tela IPS de 4" 480×480 com
ST7701 e touch GT911) para o `painel-claude`. É um cliente do servidor que já roda no Mac: mostra as sessões do
Claude Code numa grade de quadrados com o Clawd de cada uma e deixa aprovar permissões e planos, vigiar e arquivar
pela tela.

```
Sessões do Claude Code ──hooks──▶ painel-claude no Mac (:7777) ──SSE/JSON──▶ esta placa (Wi-Fi)
```

O mesmo código roda num **simulador no Mac** (janela SDL de 480×480), ligado ao servidor de verdade. Assim dá para
mexer na interface sem a placa.

## O que tem na tela

Uma barra no topo e três páginas trocadas arrastando para o lado (as bolinhas embaixo mostram onde você está).

Tema índigo do Clawdboard (canvas `Display.dc.html`): céu em gradiente, cartões de vidro em dois tons com borda de
1 px, e cada sessão é um **astro**: o Clawd de pixels na cor da Situação, com a pose dela e alguns pixels piscando,
dentro de uma bolha com o anel da Situação (halo que pulsa esperando você, arco que gira rodando, tracejado em
terminou, cheio em erro e parada). Cor, pose, anel e ordem de urgência vêm de `public/aparencia.js`
(`src/app/situacao.h` é o porte; `npm test` confere que os dois batem).

- **Barra do topo** (todas as páginas): contadores das sessões em movimento ("1 espera", "1 erro", "2 ver",
  "4 rodam"; "tudo parado" sem nenhuma), o chip da Carga, o uso da janela de 5 h ("5 h 42%", coral a
  partir de 90%), o ponto de conexão e o relógio na hora do Mac. Sem conexão, os contadores dão lugar a "Mac sem
  resposta há X".
- **Carga das Máquinas** (só leitura, `GET /api/carga` pelo token do display, a cada 60 s; 15 s com a página
  aberta): quando alguma Máquina sai do normal, o topo ganha um chip com uma barra por Máquina e o nome da pior, na
  cor do nível (sem leitura pesa como alta; uma alta de verdade ganha dela). Tocar no chip abre a **página Carga**:
  "lido há X", uma linha por Máquina com o anel e a palavra do nível e o que puxou ("memória 9% livre", "SSH sem
  resposta há 2 min"). **voltar** ou arrastar para baixo fecha; um pedido novo fecha sozinho. Limpar e reiniciar
  ficam no painel web.
- **Grade** (página inicial): um quadrado por sessão aberta, em movimento primeiro e depois as paradas, na ordem do
  servidor. O tamanho acompanha quantas há: **2×2** com até 4, **3×3** até 9 e **4×4** acima (depois da 16ª, a
  grade rola para cima e para baixo), a mais urgente primeiro. Cada quadrado é um vidro na cor da Situação com o
  astro da sessão, o nome, a palavra do quadro ("Aprovar?", "Editando", "Terminou · ver"…) e, nos maiores, o
  tempo e o contexto. Quem espera você leva a borda coral e o contorno pulsando; a vigiada leva o **◉**. Sem
  sessão aberta: o Clawd dormindo e "Tudo parado".
- **Visão geral**: o Clawd grande de pixels coloridos, cada pixel na cor de uma sessão em movimento, na proporção
  delas, com a pose da mais urgente (toque nele e ele pula); quantas estão em movimento ("Tudo parado" e o Clawd
  dormindo sem nenhuma) e a sessão **mais urgente** num cartão, que abre com um toque.
- **Uso do plano**: o número grande da janela de 5 h (ou da semana, se só ela vier), a barra com o tracinho do
  ritmo, "nesse ritmo fecha em ~X%" e quando zera; embaixo, a semana e os limites por modelo em barras.
- **Detalhe** (toque num quadrado): o astro médio com o anel de contexto, o nome, projeto e modelo, contexto,
  pedidos e há quanto tempo está
  aberta, o último pedido e o que está fazendo agora. **voltar** no canto ou arrastar para baixo fecha. Abrir uma
  sessão em "terminou" manda o `POST /api/sessions/:id/seen`.
- **Esperando você**: o pedido novo abre sozinho, com a borda da tela pulsando em coral, o pedido inteiro e
  **Permitir / Negar** (ou **Aprovar plano / Recusar plano**). Com vários pedidos, o chip do topo diz qual é este
  ("1 DE 3"). Depois de responder, vai para o próximo; sem outro, fica na sessão e, depois de 30 s sem toque, volta
  para a Grade. Pergunta com opções fica para o Mac ou o celular.
- **Vigiar / Arquivar**: no pé do detalhe, longe de Permitir / Negar. **Vigiar** é a mesma vigia do painel web, do
  relógio (`POST /api/sessions/:id/watch` e `/unwatch`). **Arquivar** pede um segundo toque em até
  4 s ("Toque p/ confirmar") e manda o `POST /api/sessions/:id/archive`: a sessão some das Telas e continua aberta
  no Mac (dá para desarquivar pelo painel web).
- **Sem conexão**: a tela de estado separa três famílias, com o Clawd cinza. **Rede** (o Wi-Fi da placa não
  conecta) e **Mac** (depois de 45 s offline, ou se nunca conectou: sem resposta, ou o Túnel sem o Mac) mostram o
  Clawd dormindo, o motivo e a contagem até a próxima tentativa (1 s, 2 s, 4 s… até 30 s). **Credencial** (token
  recusado ou Chave do Access recusada) mostra o Clawd de olhos em X e o que fazer no Mac para gravar de novo.
- **Brilho**: cheio quando alguma sessão está esperando ou rodando, ou quando você tocou na tela no último minuto.
  Depois de 1,5 min sem nada disso, a tela escurece aos poucos. Com a tela escura, o primeiro toque só acende: não
  aperta botão nenhum sem querer.
- **Sem som e sem microfone**: a Guition não tem alto-falante nem microfone. O aviso de pedido novo é a tela acender
  e abrir o pedido; os Avisos vão ao celular e ao relógio pelo Web Push.

## Preparar (uma vez)

1. PlatformIO: `uv tool install platformio` (ou a extensão do VS Code).
2. Segredos (o arquivo fica fora do git):

   ```bash
   cp include/secrets.example.h include/secrets.h
   ```

   Preencha:
   - `PAINEL_WIFI_SSID` e `PAINEL_WIFI_PASS`: rede de **2,4 GHz**.
   - `PAINEL_HOST`: IP do Mac na rede local (melhor reservar esse IP no roteador). Também funciona o nome mDNS,
     como `MacBook-de-Fulano.local`. Tailscale não serve: a placa não roda Tailscale. Só vale sem o `acesso.h` do
     passo 3 e com o painel aberto para a rede local (`"host": "0.0.0.0"` no `config.json`, desligado por padrão).
   - `PAINEL_TOKEN`: o campo `token` de `~/.config/painel-claude/config.json`.

   Sem `secrets.h` o build compila com os valores de exemplo (sai um aviso) e a placa não conecta.
3. **Acesso pelo Túnel (recomendado, para funcionar em qualquer Wi-Fi).** Com o túnel da Cloudflare ligado no Mac
   ([ADR 0004](../docs/adr/0004-acesso-de-fora-pelo-tunel-da-cloudflare.md)), na raiz do repositório:

   ```bash
   scripts/chave-aparelho.sh bancada
   ```

   ```bash
   node scripts/bancada.js acesso firmware/include/acesso.h
   ```

   O primeiro guarda a Chave de aparelho da placa no Access (cole o Client ID e o Secret do service token
   `painel-bancada`). O segundo gera `include/acesso.h`, fora do git, com o Endereço do painel, o token próprio do
   display (que só lê as sessões, decide pedidos, vigia e arquiva) e a chave. Com o `acesso.h`, a placa fala HTTPS
   com o Endereço do painel e ignora `PAINEL_HOST`/`PAINEL_TOKEN`; sem ele, continua na LAN. O `secrets.h` continua
   dando o Wi-Fi. Placa perdida: `node scripts/bancada.js revogar` e revogue a chave `painel-bancada` no Access.

## Gravar na placa

1. Ligue a placa no Mac pelo USB-C. A porta aparece como `/dev/cu.usbserial-*` ou `/dev/cu.wchusbserial-*`
   (ponte USB-serial; o firmware usa `ARDUINO_USB_CDC_ON_BOOT=0`).
2. Grave e abra o monitor serial:

   ```bash
   pio run -e guition -t upload
   ```

   ```bash
   pio device monitor -e guition
   ```

   Se o upload não começar, segure **BOOT**, aperte e solte **RST** e solte **BOOT**. Depois tente de novo.
3. No monitor devem aparecer `[touch] GT911 em 0x5D`, `[painel] telas prontas: heap interno … KB`,
   `[wifi] conectado: 192.168.x.x` e, sem erros de `[sse]`, a grade com as sessões. Gravado na placa em 04/12/2026:
   imagem, cores e toque no lugar, Wi-Fi e SSE estáveis (190 KB de heap interno livres com as telas montadas).
   Os valores de `pins.h` e do init do ST7701 serviram sem ajuste.
4. Pela LAN (sem o `acesso.h`), o Mac precisa aceitar conexões de fora na porta 7777: ponha `"host": "0.0.0.0"` no
   `config.json` (o padrão é `127.0.0.1`) e reinicie o painel. Se o firewall do macOS perguntar sobre o `node`,
   permita. Pelo túnel, nada disso é preciso.

### Se algo vier estranho na primeira vez

| Sintoma | O que mexer |
|---|---|
| Vermelho e azul trocados | em `src/board/display.cpp`, troque o `0x36, 1, 0x00` (MADCTL) por `0x36, 1, 0x08` |
| Imagem espelhada ou tela de cabeça para baixo | `0xC7` (espelho em X) = `0x04`; bit `0x10` do `0x36` (espelho em Y) |
| Toque fora do lugar | em `src/board/touch.cpp`, inverta x/y ou espelhe (`kWidth - 1 - x`) na função `read` |
| Imagem andando ou tremendo com o Wi-Fi | aumente `kBounceLines` em `src/board/pins.h` (10 → 20) ou baixe `kPclkHz` para 10 MHz |
| Brilho baixo piscando | `kBacklightHz` = 150 em `src/board/pins.h` (valor do exemplo do ESPHome) |
| Tela muito clara ou escura quando escurece | `PAINEL_BRILHO_BAIXO` em `secrets.h` |
| Tela "Mac sem resposta" mas o Mac está ligado | confira o IP, o firewall e se `curl http://<ip>:7777/health` responde de outra máquina |

Os pinos, os tempos do painel e a sequência de init do ST7701 estão em `src/board/pins.h` e
`src/board/display.cpp`. Vieram da página da placa no ESPHome devices e do board JSON `esp32-4848S040CIY1`
(rzeldent/platformio-espressif32-sunton), conferidos entre si.

## Simulador no Mac

Precisa do SDL2 (`brew install sdl2`). Com o servidor `painel-claude` rodando no próprio Mac:

```bash
pio run -e sim && .pio/build/sim/program
```

Sem configuração, ele usa `127.0.0.1:7777` e lê o token de `~/.config/painel-claude/config.json`. Para mudar:
`PAINEL_HOST`, `PAINEL_PORT`, `PAINEL_TOKEN` e `PAINEL_TZ_OFFSET_MIN`. `PAINEL_SIM_SEM_WIFI=casa` finge que o Wi-Fi
`casa` não conecta (a família rede da tela de estado). O mouse faz o papel do dedo, e o brilho
aparece como um véu escuro sobre a tela.

Dá para testar por script, sem mexer no mouse. Com `PAINEL_SIM_CMDS=/caminho/comandos.txt`, o simulador lê
esse arquivo, executa os comandos e apaga o arquivo:

```
tap 60 100
wait 1500
shot /tmp/detalhe.bmp
quit
```

Para ver o cartão de pedido sem esperar o Claude pedir algo, crie um pedido falso. O `curl` fica esperando até
alguém decidir na tela e então imprime a decisão:

```bash
curl -s -X POST http://127.0.0.1:7777/permission -H 'Content-Type: application/json' -d '{"hook_event_name":"PermissionRequest","session_id":"teste-bancada","cwd":"/tmp/teste-bancada","tool_name":"Bash","tool_input":{"command":"echo teste"}}'
```

Depois encerre a sessão de teste:

```bash
curl -s -X POST http://127.0.0.1:7777/hook -H 'Content-Type: application/json' -d '{"hook_event_name":"SessionEnd","session_id":"teste-bancada"}'
```

## Testes

A lógica pura (modelo, vigia, textos do uso do plano, a Situação com cor, pose e urgência, e o Clawd de pixels)
tem testes com Unity que rodam no Mac, sem placa nem LVGL:

```bash
pio test -e test
```

## Como o código está dividido

```
src/app/     comum à placa e ao simulador, sem LVGL
  model      structs e parse do JSON (ArduinoJson)
  http       HTTP mínimo: SSE em HTTP/1.0, chamadas avulsas numa Session HTTP/1.1 que fica aberta (lê
             Content-Length e chunked), cabeçalhos da Chave do Access e parser de SSE
  client     thread do SSE (reconexão com backoff) + thread das chamadas avulsas; fila para a interface
  situacao   a Situação da sessão, cor, pose, anel e ordem de urgência: porte de public/aparencia.js
  clawd      Clawd de estrelas em pixels: peças, caras e poses de clawd-estrelas.js/.css (em degraus), os
             poucos pixels que piscam e as cores do Clawd grande da visão geral
  wake       brilho e toque (a tela escura só acende no primeiro toque), comum às duas placas
  link_screen  tela de estado nas três famílias do sem conexão (rede, Mac, credencial): texto, dica e pose do Clawd
  format     textos ("terminou", "2º plano", "3 min", "84k"); rótulos de até 12 letras (quadro Textos)
  carga      resumo da Carga das Máquinas (GET /api/carga, filtrado), a pior Máquina, as barras e os textos
  watch      botão de vigiar sem LVGL: um pedido por vez, o estado confirmado e o rótulo
  pace       textos do uso do plano: quanto da janela passou, o ritmo e quando zera
src/ui/      LVGL que não depende da medida da tela: tema índigo (céu, vidro, cores das Situações), o astro (Clawd
             desenhado pelo LVGL num objeto só, sem buffer, com a bolha e o anel) e look (palavras, cores de
             apoio, marca de vigiada, contorno que pulsa)
src/square/  tela quadrada (Guition): barra do topo, carrossel (grade adaptativa, visão geral, uso), detalhe,
             chip e página da Carga e tela de estado
src/esp32/   o que é do ESP32: TCP pelo WiFiClient, TLS pelo NetworkClientSecure (raízes da Cloudflare em
             ca_roots.h, buffers do mbedTLS na PSRAM), mDNS e pthreads
src/board/   placa: ST7701 (init por SPI de 3 fios em software + painel RGB com bounce buffer), GT911,
             Wi-Fi/TCP, mDNS e PWM do brilho
src/sim/     simulador: sockets POSIX, janela SDL, toque e captura por script (sem TLS: fala com o painel local)
src/test_stub/  plataforma de mentira para os testes no Mac (conexões roteirizadas)
src/fonts/   Space Grotesk e JetBrains Mono (as fontes da web) com acentos; geradas por tools/gerar-fontes.sh
```

O SSE usa HTTP/1.0 de propósito: o servidor (ou a Cloudflare) responde sem `chunked` e fecha a conexão no fim, e o
SSE chega como texto corrido. As chamadas avulsas usam HTTP/1.1 com a conexão aberta: pelo Túnel, cada conexão
nova custa ~2 s de handshake TLS. Medido na placa pelo Túnel: ~99 KB de heap interno livres com o SSE aberto, com os
buffers do TLS na PSRAM (na RAM interna, sobravam só ~60 KB). A serial mostra o heap a cada minuto. A interface só roda na thread principal. As threads de rede conversam com ela por uma fila e
nunca chamam o LVGL.

Versões fixadas: pioarduino 55.03.312-1 (Arduino-ESP32 3.3, ESP-IDF 5.5), LVGL 9.5.0, ArduinoJson 7.4.3.

Licenças das fontes: Space Grotesk e JetBrains Mono são OFL 1.1 (ver `src/fonts/LICENCAS.md`).
