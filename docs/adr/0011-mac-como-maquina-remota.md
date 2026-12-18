---
status: accepted
---

# Um Mac pode ser Máquina remota, do mesmo jeito que uma VPS

O painel passa a rodar num Mac novo (o `mac-m4`), e o MacBook de antes continua em uso para trabalhar. Ele precisa
ser uma **Máquina** como a `vps-dev`: as sessões de lá chegam pelos hooks remotos (pelo Túnel, com a Chave de aparelho
`macbook`, [ADR 0004](0004-acesso-de-fora-pelo-tunel-da-cloudflare.md)), a **Carga** é lida pelo ssh
([ADR 0003](0003-carga-lida-pelo-mac-por-ssh.md)) e o motor abre sessões lá pelo ssh. Até aqui o código de Máquina
remota supunha Linux.

Decidimos que uma Máquina da lista `maquinas` do `config.json` pode levar `so: "darwin"`, gravado pelo
`npm run maquina -- add`, que lê o `uname -s` no teste de ssh. Sem ele, a Máquina segue Linux, então a lista que já
existe não muda. Dentro do painel ela vira o `tipo` **`mac-remoto`**, ao lado de `mac` (o Mac do painel, lido aqui) e
`linux` (uma VPS):

- **Carga**: os mesmos scripts e leitores do Mac do painel (`sysctl`, `memory_pressure`, `df -kP
  /System/Volumes/Data`, `ps`), no ritmo das VPSs (30 s). Pelo ssh, todo script de um Mac remoto roda em
  `/bin/sh -c '…'`, com `$HOME/.local/bin`, `/opt/homebrew/bin` e `/usr/local/bin` no começo do PATH, porque o shell de
  login de lá é o zsh, que lê um glob sem resultado e um `$(…)` sem aspas de outro jeito, e o ssh sem login traz só o
  PATH do sistema. Assim a Mesa, o cadastro e o Teste de rede (`nc -z -G 2`) rodam lá como rodam no Mac do painel.
- **Ações de Carga**: só limpar o cache do npm (com o node do `~/.nvm/nvm.sh`). Docker não é medido nem limpo, não há
  journal nem apt, e encerrar processo continua só no Mac do painel, que é quem confere o dono dos processos.
- **Motor**: o comando do ssh põe o mesmo PATH e carrega o nvm antes de `cd … && exec env … claude …`; o token do
  Claude vem do `~/.zshenv` de lá, que o zsh lê também sem login. Na VPS o comando não muda.
- **Hooks remotos**: já eram `sh` com `curl` e `sed`/`date`/`find` portáveis. O `scripts/vps.js` deixou o
  `chmod --reference` (só GNU) ao gravar o `settings.json`, e a Chave de aparelho `macbook` entrou na lista fechada
  de aparelhos.

Com dois Macs, "Mac" fica ambíguo: o nome exibido do Mac do painel vem do `nomeLocal` do `config.json` ("Mac" sem
ele). O id interno segue `mac` no banco, nas rotas e nas sessões.

## Consequências

- O `nomeLocal` é só texto da tela. O resto do painel que diz "o Mac" (o ajuste "Agir nas máquinas, no próprio Mac",
  quem pediu uma Ação da Mesa) fala do aparelho, não da Máquina, e não muda.
- Um Mac remoto aparece com artigo de VPS ("na macbook", "A macbook"), como qualquer Máquina remota.
- Um Mac cadastrado antes desta mudança (ou escrito à mão sem `so`) é lido como Linux e fica sem leitura: refazer o
  `npm run maquina -- add`.
- O Mac remoto precisa estar acordado. Se ele dormir, fica sem leitura e as sessões do motor lá caem, como uma VPS
  fora do ar.

## Opções consideradas

- **Descobrir o sistema a cada leitura** (um script com `if uname`): dispensaria o `so` no `config.json`, mas cada
  comando do motor, da Mesa e do Teste de rede teria que perguntar antes, e o `tipo` deixaria de ser conhecido ao
  montar a lista.
- **Abrir o claude por um shell de login interativo (`zsh -lic`)**: pegaria o PATH e o nvm do próprio usuário, mas o
  `.zshrc` escreve na saída (o nvm, o oh-my-zsh), o que quebra o stream-json do motor.
