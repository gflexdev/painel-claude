---
status: accepted
---

# A Sessão principal de uma Demanda roda sempre no Mac do painel; as filhas, onde o dono escolher

Com três Máquinas (o mac-m4, o MacBook e a vps-dev), a Escolha da máquina sugeria onde abrir toda Demanda nova, pela
menor Ocupação. Mas o dono quer uma ponta fixa: o lugar de onde a Demanda é conduzida e de onde ele a retoma de
qualquer lugar.

Decidimos que a **Sessão principal** de uma Demanda roda sempre no Mac do painel. Ela levanta, planeja, abre as
**Sessões filhas** e junta os resultados. A Escolha da máquina passa a valer só para as filhas. Uma filha nasce pela
ferramenta do painel (`abrir_filha`), proposta pela principal com o porquê ou pedida pelo dono, e só abre depois de o
dono escolher a Máquina num cartão, com a sugerida marcada. Quando a filha acaba o turno, a principal acorda sozinha
com o resumo dela.

## Consequências

- Todo Projeto deve ter pasta no Mac do painel; o cadastro avisa quando não tem.
- Quando o Mac do painel não alcança a rede do Cliente (a VPN desligada), a principal pede o que depende dela (banco,
  servidores) a uma filha numa Máquina que alcança.
- O cartão de Máquina põe a principal em esperando você: o dono decide onde roda cada filha.

## Opções consideradas

- **A principal pela Escolha da máquina, como antes**: espalha o ponto de partida; a Demanda que começou na vps-dev só
  se retoma de lá.
- **A filha abrir sozinha na sugerida**: mais rápido, mas a filha não muda de Máquina depois de aberta. Uma chave por
  Demanda ("abrir filhas sem perguntar") fica para quando o clique incomodar.
