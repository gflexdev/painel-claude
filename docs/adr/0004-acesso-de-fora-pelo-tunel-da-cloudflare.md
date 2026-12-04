---
status: accepted
---

# Acesso de fora pelo Túnel da Cloudflare, com Access e segundo fator no 1Password

Até aqui, quem chegava de fora usava o `tailscale serve` (`https://<mac>.<rede>.ts.net`): o celular, o relógio (pelo
Tailscale do celular) e a VPS (`vps-dev`, por conexão direta da tailnet). O display só funcionava na mesma rede do
Mac. O dono quer um **Endereço do painel** só, `https://painel.gflex.dev`, que sirva a todas as **Telas** e à VPS, e
aposentar o Tailscale.

## Decisão

- **Túnel:** o `cloudflared` roda no Mac como serviço do launchd, ao lado do painel, e liga o Mac à Cloudflare por
  uma conexão de saída. Nenhuma porta do roteador é aberta. O túnel entrega os pedidos numa **porta só dele**
  (`127.0.0.1:7778`), separada da 7777: tudo o que chega por ela é tratado como "de fora", sem depender de
  cabeçalho. Por ela não passam hooks do Mac nem mudança de Ajustes.
- **Access na frente de tudo:** nenhum pedido chega ao Mac sem passar pelo Cloudflare Access.
  - **Pessoas** (navegador e painel instalado no celular ou no Mac): código por e-mail como primeiro fator e o
    **Segundo fator** do Access (o MFA independente dele), com a passkey guardada no 1Password. Se a conta da
    Cloudflare não oferecer passkey, o segundo fator é o TOTP, também no 1Password.
  - **Aparelhos que não fazem login** (relógio, display e VPS): cada um tem a sua **Chave de aparelho**, um
    *service token* do Access mandado nos cabeçalhos `CF-Access-Client-Id` e `CF-Access-Client-Secret`. Revogar a
    chave de um aparelho não afeta os outros.
- **O painel confere de novo:** na porta do túnel, o painel só aceita o pedido com o `Cf-Access-Jwt-Assertion`
  válido (assinatura conferida com as chaves públicas da equipe na Cloudflare e o `aud` do app). Se o Access for
  desligado ou mal configurado por engano, o painel continua fechado. Os tokens do painel continuam valendo por
  cima: o das **Telas**, o do relógio, o novo token do display e o da VPS.
- **Display pela internet:** o firmware passa a falar HTTPS (mbedTLS) com o Endereço do painel, com a sua Chave de
  aparelho e um token do painel só dele (como o relógio), para funcionar em qualquer Wi-Fi.
- **VPS pelo túnel:** os hooks da `vps-dev` vão ao Endereço do painel com a Chave de aparelho dela. O pedido de
  permissão deixa de segurar a conexão por até 570 s e passa a perguntar em fatias de até 60 s, porque a Cloudflare
  corta uma resposta que fica uns 125 s sem dado (medido em 04/12/2026).
- **Mac:** o painel aberto em `http://127.0.0.1:7777` continua sem Access. É a própria máquina, e só por ali os
  Ajustes mudam.
- **Tailscale:** o `tailscale serve` sai, e a entrada do painel pela tailnet também. O Tailscale continua no Mac
  para o SSH até as VPSs e a Carga das Máquinas ([ADR 0003](0003-carga-lida-pelo-mac-por-ssh.md)), mas o painel
  não depende mais dele. A reserva de duas semanas foi dispensada pelo dono em 04/12/2026, com tudo já testado
  pelo Túnel.

## Consequências

- O README perde o "nada sai do seu Mac, o Tailscale só liga os seus aparelhos": os pedidos de fora passam pela
  Cloudflare (com TLS da Cloudflare até o Mac pelo túnel). O conteúdo das sessões passa por ela, como passaria por
  qualquer proxy.
- A origem muda de `…ts.net` para `painel.gflex.dev`. Os aparelhos instalam o painel de novo, colam o link com
  `?t=` de novo (o token fica guardado por origem) e religam os Avisos. As chaves VAPID continuam as mesmas, e as
  inscrições antigas do `ts.net` são apagadas no fim da reserva.
- O relógio é compilado de novo com o endereço novo e a Chave de aparelho dele (a ADR 0002 continua valendo: tudo
  dentro do arquivo). Ele deixa de precisar do Tailscale no celular.
- Um display, um relógio ou uma VPS perdidos se revogam em dois lugares: a Chave de aparelho no Access e o token
  do painel.
- O manifesto do painel precisa ser pedido com cookie (`crossorigin="use-credentials"`), senão o Access devolve a
  página de login no lugar dele e o celular não instala o app.

## Opções consideradas

- **Túnel sem Access, só com os tokens do painel:** um link vazado ou uma falha no painel ficariam abertos para a
  internet inteira. O painel aprova comandos no Mac.
- **Continuar com o Tailscale:** já funciona, mas pede o Tailscale ligado no celular (o relógio cai sem ele) e não
  serve ao display.
- **Login pelo GitHub ou pelo Google:** dependeria de uma conta de fora para entrar no painel. O código por e-mail
  com a passkey no 1Password dá o mesmo segundo fator sem essa dependência.
- **Display só na LAN:** mais simples e fora da internet, mas preso à rede de casa. O dono preferiu que ele
  funcione em qualquer Wi-Fi.
- **Sessão curta só para as aprovações** (um app do Access à parte para `/api/permissions/*`, pedindo o segundo
  fator de novo antes de Permitir): fica para depois, se o dono sentir falta.
