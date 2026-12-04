# Plano: acesso de fora pelo Túnel da Cloudflare

Plano da [ADR 0004](adr/0004-acesso-de-fora-pelo-tunel-da-cloudflare.md). Os termos (**Endereço do painel**,
**Túnel**, **Access**, **Segundo fator**, **Chave de aparelho**) estão no [GLOSSARY](../GLOSSARY.md).
Aprovado pelo dono em 04/12/2026. Feito até aqui: os testes de risco (abaixo) e as partes 0, 1, 2 e 6 (falta ligar no
painel instalado, depois do merge: `node scripts/tunel.js ligar --host painel.gflex.dev --equipe … --aud …`).
O token do display e a VPS pelo túnel (antes na parte 1) foram para as partes 4 e 5, junto de quem os usa.

```
celular / navegador ──login + 2º fator──┐
relógio (Garmin Connect) ──chave──────────┤
display (HTTPS) ──chave───────────────────┼─▶ Cloudflare Access ─▶ Túnel ─▶ cloudflared (Mac) ─▶ painel :7778
vps-dev ──chave───────────────────────────┘                                                  (JWT conferido)
painel no próprio Mac ───────────────────────────────────────────────────────────────────▶ painel :7777
```

## Testes antes de tudo (riscos que mudam o plano)

Cada um com um túnel provisório (`cloudflared tunnel --url`, sem DNS nem conta) ou com o túnel de verdade, assim que
a parte 0 estiver feita.

1. **Relógio manda os cabeçalhos da Chave de aparelho.** No simulador e no relógio, um GET com
   `CF-Access-Client-Id`/`Secret` passa pelo Garmin Connect e chega ao painel. Há precedente (o app do Home
   Assistant para Garmin), mas também um bug antigo de "cabeçalho inválido" no fórum da Garmin. Medir também o
   que o relógio recebe quando a chave está errada (redirecionamento para o login ou 403).
2. **Display com TLS.** Na placa, abrir o SSE e uma chamada avulsa ao mesmo tempo por HTTPS e medir o heap interno
   que sobra (hoje: ~190 KB com as telas montadas; cada sessão TLS gasta algo como 40–50 KB). Se faltar, levar os
   buffers do mbedTLS para a PSRAM (`custom_sdkconfig` do pioarduino) ou usar uma conexão só.
3. **HTTP/1.0 pela Cloudflare.** Conferir que o SSE e as respostas chegam sem `chunked` a um cliente HTTP/1.0
   (`curl --http1.0 -N` contra o túnel). Se vier `chunked`, o firmware passa a decodificar chunked.
4. **Passkey no Access.** Confirmar no painel da Cloudflare se o MFA independente oferece passkey/biometria
   (com o 1Password como autenticador) ou só TOTP.
5. **Painel instalado no Android atrás do Access.** Instalar, receber um Aviso com o app fechado, tocar nele e cair
   no detalhe; repetir depois de a sessão do Access vencer.

### Resultados (04/12/2026)

Feitos com o túnel `painel` ligado a um servidor de teste descartável (nunca ao painel), atrás do Access.

| Teste | Resultado |
|---|---|
| HTTP/1.0 pela Cloudflare | A borda responde `HTTP/1.1 200` com `Connection: close` e **sem `chunked`**, também no SSE. O parser do display serve como está. |
| SSE com ping de 25 s | Estável por mais de 200 s, eventos na hora (o `cloudflared` não segura `text/event-stream`). |
| SSE em silêncio | A Cloudflare corta depois de **125 s** sem dado nenhum. |
| Resposta que demora a começar | 110 s passou (200). O corte real fica perto de 125 s; os 570 s do pedido de permissão da VPS continuam pedindo as fatias de 55 s. |
| Access sem credencial | 302 para o login (`summer-sound-71b0.cloudflareaccess.com`). |
| Chave de aparelho errada | **401**, sem redirecionar: a conta tem o "strict service token authentication" ligado. |
| Chaves `relogio`, `bancada`, `vps-dev` | 200, e a origem recebe o `Cf-Access-Jwt-Assertion`. |
| Passkey no Access | O MFA independente da conta oferece Biometrics, Security key e Authenticator app (TOTP). |
| Display com TLS (sonda na Guition) | Cada conexão TLS aberta custa **~45 KB** de heap interno; o handshake da segunda leva o mínimo a mais **~53 KB** para baixo. Com os 191 KB livres do firmware real, SSE aberto + handshake de uma chamada deixam uns 90 KB. mbedTLS na RAM interna, sem precisar da PSRAM. **Handshake de ~2 s** por conexão. Certificado ECDSA da Let's Encrypt (ISRG Root X1/X2). |
| Relógio pelo Garmin Connect | O Forerunner 165 pediu `/api/watch` pelo Garmin Connect do Android (user-agent `Mozilla/5.0 ( compatible )`); o Access aceitou a Chave `painel-relogio` e o painel recebeu o JWT e o `Authorization`. Sem Tailscale no celular. |

Consequência para a parte 4: cada toque em Permitir abriria uma conexão TLS nova (+2 s). O firmware deve manter a
conexão das chamadas avulsas aberta (HTTP/1.1 com keep-alive) ou retomar a sessão TLS.

## Parte 0: conta da Cloudflare (cada passo com a confirmação do dono)

Feita em 04/12/2026: túnel `painel` (`~/.config/painel-claude/cloudflared/painel.json`), CNAME `painel.gflex.dev`,
métodos de MFA liberados sem exigir nos outros apps, app do Access `painel` (políticas "So o Gui" e "Aparelhos do
painel", MFA obrigatório com validade de 168 h, sessão de 1 semana) e as Chaves `painel-relogio`, `painel-bancada` e
`painel-vps-dev` (validade de 1 ano), guardadas por `scripts/chave-aparelho.sh` em
`~/.config/painel-claude/chaves/`. O passo 6 (rate limit) não coube: o plano gratuito tem uma regra só, e ela
já protege os logins de outros projetos; dividir o contador por IP com o painel faria um bloquear o outro. O passo 7
(Cache Rule) veio depois, quando o celular ficou com arquivos velhos.

Nada disso é feito sem o "pode" dele, um passo por vez:

1. `cloudflared tunnel login` (abre o navegador; o dono escolhe a zona `gflex.dev`).
2. `cloudflared tunnel create painel` e `cloudflared tunnel route dns painel painel.gflex.dev`.
3. No Zero Trust: o time (nome da equipe), o login por código de e-mail liberado só para o e-mail do dono, o MFA
   independente ligado e o segundo fator cadastrado pelo App Launcher. O App Launcher precisa de uma política
   (a mesma "So o Gui"); sem ela, o Access manda para uma página de "contate o administrador" e não dá para
   cadastrar a passkey.
4. App do Access para `painel.gflex.dev`: uma política **Allow** (o e-mail do dono, com MFA) e uma **Service Auth**
   (as Chaves de aparelho). Sessão de 30 dias (com a passkey, entrar de novo é rápido).
5. Três Chaves de aparelho: `relogio`, `bancada`, `vps-dev`. Os segredos vão direto para os arquivos locais fora do
   git, nunca para o chat nem para o log.
6. Uma regra de rate limit (o plano gratuito tem uma) para `/api/*` no host.
7. Uma Cache Rule para o host (`http.host eq "painel.gflex.dev"`): Bypass cache e Browser TTL em "Respect origin
   TTL". Sem ela, a zona troca o `no-cache` do painel por `max-age=14400` nos `.js` e guarda os arquivos na borda;
   depois de uma atualização, o celular ficou com o `app.js` antigo (o SSE com `?t=`, recusado pelo Túnel) e não
   conectava. Criada em 04/12/2026 ("painel sem cache").

## Parte 1: servidor

- **Porta do túnel:** um segundo `createServer` em `127.0.0.1:7778` (configurável) com o mesmo `route`, mas
  marcado como "de fora": `/hook`, `/permission`, `/usage` e mudança de Ajustes sempre recusados. Hoje o
  `X-Forwarded-For` da Cloudflare já faria isso, mas a porta separada não depende de cabeçalho. Acrescentar
  também `cf-connecting-ip` e `cf-ray` a `PROXY_HEADERS` na 7777, para o caso de alguém apontar o túnel para lá.
- **JWT do Access:** módulo `access.js` que confere o `Cf-Access-Jwt-Assertion` (RS256 com `node:crypto`, as
  chaves de `https://<equipe>.cloudflareaccess.com/cdn-cgi/access/certs` em cache e renovadas, o `aud` e o `exp`).
  Sem JWT válido, a 7778 responde 403. Equipe e AUD vêm do `config.json` (`tunnel: { team, aud, port }`).
- **Token do display:** `config.bancada.token`, como o do relógio, gerado por `scripts/bancada.js token|revogar`.
  Vale para o SSE, a lista, o detalhe, decidir pedidos, `seen`, vigiar e arquivar. O token das Telas continua sendo
  o do navegador e do celular.
- **VPS pelo túnel:** a entrada `/remote/*` passa a aceitar pela 7778 (JWT do Access + token da máquina), além da
  tailnet durante a reserva. O `address` da máquina deixa de ser exigido pela 7778.
- **Permissão da VPS em fatias:** `POST /remote/permission` registra o pedido e responde logo com o `id`;
  `GET /remote/permission/:id?wait=55` espera até 55 s e devolve a decisão, "ainda não" ou "acabou". Assim nenhuma
  resposta passa dos ~125 s medidos na Cloudflare. A rota antiga continua para quem ainda está na tailnet.
- **SSE:** o ping de 25 s já está abaixo dos 125 s de silêncio que a Cloudflare tolera (medido); só registrar isso num
  teste.
- **Testes:** porta do túnel recusando hooks e Ajustes; JWT válido, vencido, de outro `aud` e com assinatura errada;
  escopo do token do display; o long-poll da VPS em fatias.

## Parte 2: web e PWA

- `crossorigin="use-credentials"` no `<link rel="manifest">`.
- Quando um `fetch` ou o `EventSource` receber a página de login do Access (redirecionamento ou HTML no lugar de
  JSON), mostrar "Entre de novo" com um botão que recarrega a página, em vez de "Sem conexão com o Mac".
- Avisos: guardar a origem de cada inscrição em `aparelhos.json` e, nos Ajustes, mostrar de onde é cada uma, para
  apagar as do `ts.net` no fim da reserva.
- O instalador e o README passam a mostrar o link `https://painel.gflex.dev/?t=…` (e o QR) no lugar do `ts.net`.
- **Parear um aparelho pelo painel do Mac** (pedido do dono em 04/12/2026): um botão "Parear um aparelho" que mostra
  um QR para a câmera do celular.
  - Só existe no painel aberto no próprio Mac (`127.0.0.1`), pela mesma regra dos Ajustes; pelo Túnel ou pela LAN
    o botão não aparece e a rota recusa.
  - O QR não leva o token das Telas: leva um código de pareamento de uso único que vale 5 minutos, depois do `#`
    (`https://painel.gflex.dev/parear#<código>`), que não vai ao servidor nem aos logs da Cloudflare. A página troca
    o código pelo token (`POST /api/parear`) e o guarda; o código morre no primeiro uso ou ao vencer.
  - O QR aparece só depois do clique e some ao parear ou ao vencer; o painel avisa "aparelho pareado agora" e o log
    registra (sem o código).
  - De fora, o link ainda passa pelo Access com o Segundo fator.

## Parte 3: relógio

- `build.sh` com `PAINEL_URL=https://painel.gflex.dev` e as constantes da Chave de aparelho, lidas de um arquivo
  fora do git (`relogio/gerado/`), como o token (ADR 0002).
- Os cabeçalhos `CF-Access-Client-Id`/`Secret` em todo `makeWebRequest`.
- Mensagens de erro: "sem tailnet no celular" vira "sem internet no celular"; a recusa do Access ganha uma linha
  própria ("chave recusada · instale de novo").
- Atualizar `relogio/README.md` e `docs/relogio-viabilidade.md` (o Tailscale do celular deixa de ser preciso).

## Parte 4: firmware do display

Feita em 04/12/2026 (gravada e testada na Guition pelo Túnel; o Negar chega ao Mac em menos de 1 s). Além do previsto:
os buffers do mbedTLS foram para a PSRAM (na RAM interna sobravam ~60 KB com o SSE aberto) e as chamadas avulsas usam
uma conexão HTTP/1.1 que fica aberta. O token do display e o `acesso.h` vêm de `scripts/bancada.js`.

- Conexão TLS em `platform::Conn` (ESP32: `WiFiClientSecure` com o bundle de CAs do ESP-IDF; simulador: segue em
  HTTP contra o `127.0.0.1`).
- Hora pelo SNTP antes da primeira conexão: sem ela, o certificado parece fora da validade.
- `secrets.h` ganha `PAINEL_URL` (ou `PAINEL_HOST` + `PAINEL_TLS`), `PAINEL_CF_ID` e `PAINEL_CF_SECRET`, e o token
  passa a ser o da bancada. `secrets.example.h` com os campos vazios.
- `requestText` manda os dois cabeçalhos do Access e o `Host` sem a porta quando for 443.
- Telas de estado: "Access recusou a chave" (403) separado de "Token recusado" (401).
- `pio test -e test` cobrindo a montagem dos cabeçalhos; teste na placa em outro Wi-Fi (o roteador do celular).

## Parte 5: VPS

Feita em 04/12/2026: a entrada `/remote/*` aceita pela porta do Túnel (JWT do Access + token da máquina), a permissão
vai em fatias (`/remote/permission/start` e `/remote/permission/:id?wait=55`) e o `scripts/vps.js install` escolhe o
Túnel quando há a Chave "vps-dev". O caminho pela tailnet continua de reserva até a parte 7.

- `scripts/vps.js install` grava `PAINEL_URL=https://painel.gflex.dev` e um `remoto.header` com o token da máquina
  e os dois cabeçalhos do Access (pela entrada padrão do ssh, nunca impresso).
- `hooks/remoto/permissao.sh` passa ao novo jeito: POST, depois GET em fatias até a decisão ou até 590 s. Com o
  Mac fora do ar, continua desistindo em ~1 s.
- O `install` deixa de precisar do `tailscale ip -4`. O acesso SSH do Mac à VPS (hoje pelo nome da tailnet) passa
  ao endereço público dela; isso é do `~/.ssh/config` do dono, fora do repositório.

## Parte 6: instalação no Mac

- `instalar.sh`: pergunta "Ligar o acesso de fora pela Cloudflare?" no lugar da do Tailscale. Se sim, confere o
  `cloudflared`, escreve `~/.config/painel-claude/cloudflared/config.yml` (o host vai para
  `http://127.0.0.1:7778`, e o resto dá 404) e cria o serviço `br.com.gflex.painel-claude.tunel` no launchd,
  que sobe com o Mac e se reinicia se cair, como o do painel.
- `desinstalar.sh` tira esse serviço (o túnel e o DNS na Cloudflare ficam; o script diz como apagar).
- Logs do túnel em `~/.config/painel-claude/tunel.log`.

## Parte 7: migração e saída do Tailscale

Feita em 04/12/2026, sem a reserva de duas semanas (o dono preferiu, com tudo já testado pelo Túnel): `tailscale serve`
desligado, entrada `/remote/*` só pelo Túnel, relógio com os erros do Túnel e do Access, README e docs sem o
Tailscale e o token das Telas trocado (ele apareceu numa saída de comando durante o trabalho). Não havia inscrição de
Avisos do `ts.net` para apagar. O Tailscale continua no Mac para o SSH até as VPSs e a Carga das Máquinas.

1. Túnel no ar com o `tailscale serve` ainda ligado.
2. Celular: instalar o painel pelo endereço novo, colar o `?t=`, religar os Avisos, mandar o Aviso de teste.
3. Relógio e display gravados com o endereço novo; VPS reinstalada.
4. Duas semanas de reserva. Depois: `tailscale serve reset`, apagar as inscrições de Avisos do `ts.net`, tirar do
   servidor a entrada pela tailnet e o `isTailnetDirect`, e do README as partes do Tailscale.

## Ordem sugerida

Testes 1–4 → parte 0 → parte 1 → parte 2 + parte 6 (celular funcionando pelo endereço novo) → parte 3 → parte 5 →
parte 4 → parte 7. Cada parte num PR próprio.
