# Painel Claude

Mostra as sessões do Claude Code do Mac (e de máquinas ligadas a ele) e deixa o dono agir nelas de longe, por
várias telas.

## Linguagem

### Sessões

**Sessão**:
Uma conversa do Claude Code que o painel enxerga, aberta no terminal, no app do Claude ou numa máquina remota.
_Evitar_: agente, conversa, chat

**Situação**:
Em que pé a sessão está: rodando, esperando você, terminou, erro, parada ou encerrada.
_Evitar_: status, estado

**Esperando você**:
Situação de uma sessão parada num pedido de permissão, numa pergunta ou num plano para aprovar.
_Evitar_: bloqueada, pendente

**Terminou**:
Situação de uma sessão cujo turno acabou e que o dono ainda não viu.
_Evitar_: concluída, pronta

**Em movimento**:
Sessão que está rodando, esperando você, com erro ou com terminou ainda não visto, e não arquivada.
_Evitar_: ativa, aberta

### Avisos

**Vigiar**:
Pedir ao painel que mande um **Aviso** quando uma sessão chegar a terminou, esperando você ou erro.
_Evitar_: marcar, acompanhar, seguir

**Sessão vigiada**:
Uma sessão que o dono escolheu vigiar, até ela chegar a terminou ou erro; só ela gera **Avisos**.

**Aviso**:
A notificação que o painel manda ao celular do dono, e que o relógio repete no pulso.
_Evitar_: notificação, alerta, push

### Telas

**Tela**:
Um lugar onde o dono vê as sessões e age nelas: painel web, widget do Mac, display da bancada ou relógio.
_Evitar_: cliente, dispositivo

### Acesso de fora

**Endereço do painel**:
O único endereço por onde as **Telas** e a VPS chegam ao painel de fora do Mac: `https://painel.gflex.dev`.
_Evitar_: link do Tailscale, ts.net, URL pública

**Túnel**:
A conexão que o Mac abre até a Cloudflare (o `cloudflared`), por onde chega todo pedido feito ao **Endereço do
painel**. Ele entra no painel por uma porta só dele.
_Evitar_: proxy, Funnel, port forwarding

**Access**:
A porta da Cloudflare que confere quem é antes de um pedido seguir pelo **Túnel**: login com **Segundo fator**
para pessoas e **Chave de aparelho** para aparelhos.
_Evitar_: Zero Trust, firewall

**Segundo fator**:
A passkey (ou o código TOTP) do dono guardada no 1Password, que o **Access** pede depois do código por e-mail.
_Evitar_: MFA, 2FA (na conversa com o dono)

**Chave de aparelho**:
A credencial de um aparelho que não faz login (relógio, display, VPS) no **Access**: um par Client-Id/Secret por
aparelho, que se revoga sozinho. Não substitui o token do painel; vale junto com ele.
_Evitar_: service token, senha

### Máquinas

**Máquina**:
Um computador cujos números o painel lê: o Mac e cada VPS da lista. Pode ter sessões ou não.
_Evitar_: servidor, host

**Carga**:
O quanto uma **Máquina** está apertada, juntando processador, memória e disco: normal, alta, crítica ou sem
leitura.
_Evitar_: status, situação, saúde

**Sem leitura**:
Carga de uma **Máquina** que o painel não conseguiu ler; nunca conta como normal.

## Relações

- Um **Aviso** sai sempre de uma **Sessão vigiada**; sessão que não é vigiada nunca gera **Aviso**
- Um **Aviso** nasce de uma mudança de **Situação** para terminou, esperando você ou erro
- Também nasce um **Aviso** quando o turno acaba deixando só comandos em segundo plano (um servidor de dev, um
  build): a sessão continua rodando para o painel, mas o dono fica sabendo que o resto acabou
- O **Aviso** de terminou ou erro encerra a vigia; os de esperando você e de comando em segundo plano não, e a
  sessão continua **vigiada**
- Subagente ou workflow em segundo plano não gera **Aviso**: a sessão vai acordar de novo sozinha
- Para ser avisado de novo depois de terminou, o dono vigia a sessão outra vez
- Uma **Sessão vigiada** tem uma vigia só, a mesma em todas as **Telas**
- O dono vigia pelo painel web (na sessão, ou ao mandar um pedido ou abrir uma sessão nova) e pelo relógio;
  o relógio só vigia, não aprova nada
- O relógio mostra só sessões **em movimento**, até 8, na ordem de urgência
- Cada **Aviso** vai a todo aparelho que deu licença para recebê-lo; o relógio recebe repetindo o celular
- Todo pedido de fora passa pelo **Túnel** e pelo **Access**; o painel aberto no próprio Mac (`127.0.0.1`) não passa
- Cada aparelho que não faz login tem a sua **Chave de aparelho** e o seu token do painel; perder um aparelho é
  revogar as duas coisas dele, sem mexer nos outros
- Os Ajustes só mudam pelo painel aberto no próprio Mac, nunca pelo **Endereço do painel**
- A **Carga** de uma **Máquina** é a pior entre processador, memória e disco
- O painel mostra a pior **Carga** entre as **Máquinas**; **sem leitura** pesa como alta, para uma **Máquina**
  que sumiu não passar por tranquila
- **Carga** alta ou crítica não gera **Aviso**: **Aviso** continua nascendo só de **Sessão vigiada**
- Ver a **Carga** e o que pesa numa **Máquina** é sempre livre; agir nela (limpar, encerrar processo, reiniciar
  container) só com o ajuste ligado no Mac, e só pelo painel web

## Exemplo de conversa

> **Dev:** "A sessão do deploy pediu permissão no meio do caminho. Vai **Aviso**?"
> **Dono:** "Só se ela for **vigiada**. Se eu não vigiei, ela aparece em **esperando você** nas **Telas**, mas
> o celular fica quieto."
> **Dev:** "E se era **vigiada**, depois que eu aprovo ela para de avisar?"
> **Dono:** "Não. Ela continua **vigiada** até terminar; aí chega o último **Aviso** e a vigia acaba."

## Ambiguidades resolvidas

- "marcar" servia tanto para vigiar quanto para "marcar como vista" (tirar o terminou): o primeiro agora é
  **Vigiar**; o segundo continua sendo "ver" a sessão.
- "notificação" é também o nome do evento `Notification` dos hooks do Claude Code: o que o painel manda ao
  celular é **Aviso**.
- "acompanhar" já nomeia a parte do painel onde se lê o detalhe da sessão, por isso não serve para **Vigiar**.
