---
status: accepted
---

# Carga das Máquinas lida pelo Mac por SSH

O painel mostra a **Carga** do Mac e das VPSs. As sessões remotas chegam ao Mac por push: os hooks da `vps-dev`
falam com `/remote/*` pelo tailnet. A Carga faz o caminho contrário. O servidor do painel entra em cada **Máquina**
por SSH, com conexão persistente (`ControlMaster`), e roda comandos de leitura fixos: a cada 30 s para a Carga, e a
lista do que pesa só enquanto o modal está aberto. Nada é instalado nas VPSs e nenhuma porta é aberta. A lista
`maquinas` do `config.json` guarda só o nome e o alias SSH. Endereço, usuário, chave e `ProxyCommand` ficam no
`~/.ssh/config`, onde já estão. Assim uma VPS sem Claude Code, como a `vps-qa-auto-system` ou a `vps-openclaw`, entra
na lista sem receber nada.

As ações (limpar disco, reiniciar container) passam pelo mesmo canal. O cliente manda só ação, Máquina e alvo, e o
servidor monta o comando a partir de uma lista fechada. O alvo precisa constar da última leitura. Nenhum texto do
cliente chega ao shell remoto.

## Consequências

- O painel age com o acesso SSH do usuário do Mac. Na `vps-openclaw` isso é root, pelo IP público. Por isso as ações
  ficam atrás do ajuste "Agir nas máquinas", desligado por padrão e mudado só no próprio Mac. Encerrar processo
  existe só no Mac e só para processos do próprio usuário.
- Uma Máquina que não responde ao SSH fica **sem leitura**, nunca normal. O medidor pesa isso como Carga alta.
- Se o Mac dorme ou o painel para, ninguém lê as VPSs. Isso é aceito: a Carga serve para quem está olhando o painel,
  e não para monitorar o servidor de madrugada.

## Opções consideradas

- **Agente em cada VPS empurrando números para `/remote/*`, como os hooks:** daria leitura mesmo com o Mac longe do
  tailnet. Em troca, pediria instalar e manter um serviço em cada máquina e dar a ela um token de máquina remota.
  E as ações exigiriam um segundo canal do Mac para a VPS.
- **Exporter tipo Prometheus (node_exporter) e o painel lendo por HTTP:** padrão de mercado, mas abre uma porta em
  cada VPS e também não resolve as ações.
