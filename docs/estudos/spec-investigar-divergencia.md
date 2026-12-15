# Spec: Investigar uma Divergência

Termos: `GLOSSARY.md` (Divergência, Investigação, Origem, Entrega, Checkup, Auditoria). Origem desta spec: em 13 e
14/12, três **Divergências** seguidas eram falsas: a Train que terminou bem 4 min depois de "parar de dar sinal"
(corrigido no #165) e duas contadas com o Mac dormindo (#162 e #170). Para saber o que fazer com cada uma, o dono
precisou de uma investigação à mão: histórico, log, transcript na máquina, Dev-flow e `pmset`. O cartão da Divergência
(#169) diz a saída provável pelo motivo, mas não sabe o que aconteceu de fato.

## Decisões (grilling de 14/12)

1. **A sessão diagnostica e propõe, e o dono resolve.** Ela diz a causa, recomenda a saída e escreve a nota, e o
   dono fecha com um clique. Sem exceção, nem quando a evidência é conclusiva: o ADR 0008 ("só o dono resolve") fica
   como está. Se o Dev-flow mostrava o Efeito, o erro foi da conferência, e a correção é no código.
2. **É uma Sessão do motor visível, no Modo Investigação, que pertence à Ação.** Ela não é um agente invisível como
   o Checkup: o dono pode perguntar a ela, e o modo, a Trava de leitura, o `entregar` e a tela da sessão já existem.
3. **Roda no Mac e lê pelo servidor `painel`.** O Mac é o único lugar que vê tudo: o histórico, o log, o sono e o
   Dev-flow. O transcript e o clone da máquina da Ação chegam por leituras do painel, nunca por `ssh` solto.
4. **A skill é versionada no painel e vai no primeiro pedido.** Um teste confere que cada regra que produz uma
   Divergência tem a seção dela na skill.
5. **A recomendação chega por uma ferramenta própria, `propor_saida`:** resolver, refazer ou inconclusiva.
6. **Só começa quando o dono pede**, pelo Investigar do cartão ou do Aviso da Divergência.
7. **A Divergência sozinha deixa de manter o Checkup rodando**, e também a trava dos alarmes.
8. **Uma sessão por Divergência**, encerrada quando o dono sai dela. O Tentar de novo leva o diagnóstico junto.
9. **Cada Investigação deixa um registro com a Origem**, e a Auditoria lê esses registros para achar as causas do
   painel que se repetem.

## 1. A regra da Divergência

Hoje a Ação guarda só o texto do motivo. A skill e o registro precisam saber **qual regra** produziu a Divergência,
uma chave estável:

| Regra (`src/acoes.js`) | Chave | Motivo na tela |
|---|---|---|
| `prazo` em executando | `prazo_executando` | parou de dar sinal há N min: … |
| `prazo` em confirmando | `prazo_confirmando` | N min sem o Dev-flow confirmar: … |
| `leitura` com `contradiz` | `leitura_contradiz` | o que a leitura contradisse (o Pipeline vermelho, a execução não guardada) |
| `saiu` com código ≠ 0 | `saiu_recusado` | o Dev-flow recusou: … |
| `falhou` | `falhou` | não abriu, a sessão encerrada sem máquina, fora do plano |
| `maquinaSumiu` | `maquina_sumiu` | a máquina da Ação sumiu |
| `semRascunho` | `sem_rascunho` | a sessão acabou sem rascunho do review |

A transição para Divergência grava a chave (no `acao_evento` e na Ação), e a API da Mesa a devolve como `regra`. As
Divergências de antes não têm regra (`null`). A lista das chaves é `REGRAS_DE_DIVERGENCIA`, em `src/acoes.js`. Uma
regra nova que produza Divergência entra nessa lista, nesta tabela, na skill e no teste.

## 2. O pedido e a sessão

- O cartão da Divergência (o do #169) ganha o **Investigar**. O Aviso da Divergência leva ao mesmo lugar. Se a
  sessão já existe, o botão abre a que existe e não cria outra.
- A sessão abre **no Mac**, no Modo Investigação (Opus, Trava de leitura), pertencendo à Ação: `sessao.acao_id`, como
  as sessões de Revisão e Publicação. A pasta é a do projeto da Raia no Mac.
- O primeiro pedido leva a instrução do Modo Investigação, a skill (seção 3) e o retrato da Divergência: a Ação, a
  regra, o motivo, as Changes, a máquina e o porquê de cada transição.
- O servidor `painel` dessa sessão ganha as leituras abaixo, travadas no código (só leem, e só desta Ação):

| Leitura | O que devolve |
|---|---|
| `historico_da_acao` | as transições com hora, porquê, sessão e máquina; as Ações ligadas (a que foi refeita) |
| `log` | o `lerLog` do painel na janela da Ação (do pedido até agora, mais 30 min antes), filtrado pela Ação, pela Raia e pela máquina dela |
| `transcript_da_acao` | o fim do transcript de cada sessão da Ação, lido na máquina dela pelo runner do painel: o texto, as ferramentas e os resultados, cortados |
| `devflow` | os passos, os eventos dos PRs da Ação e os rascunhos da máquina, pela medição que já existe |
| `sono_do_mac` | os sonos e despertares do Mac na janela da Ação (`pmset -g log`, só Sleep, Wake e DarkWake) |
| `alarmes_e_checkups` | os alarmes e os achados do Checkup na janela da Ação |

  A leitura que falha devolve o erro como resultado ("a vps-dev não respondeu"), e isso já é um achado.

## 3. A skill

`skills/investigar-divergencia/SKILL.md`, no repositório do painel. O painel a lê na partida e a manda no primeiro
pedido. Ela tem:

- **O roteiro:**
  1. o histórico e a regra;
  2. o log na janela;
  3. o transcript (o que a sessão fez por último e se terminou);
  4. o Dev-flow agora (o Efeito apareceu?);
  5. o sono do Mac;
  6. a Origem e a saída.
- **Uma seção por regra** (seção 1): o que costuma causá-la, o que conferir e a saída típica. Exemplo: `prazo` em
  executando. É a Train com o `run` em segundo plano? O transcript mostra a saída do script? O Dev-flow mostra os
  `deploy_*`?
- **Os casos já vistos:** a Train de 13/12, o review #1277 de 14/12 e a Train de 12–13/12, com a causa de cada um.
- **As regras de conduta:** só ler; nunca pedir para rodar um ato; na dúvida, `inconclusiva` com o que faltou.

O teste (`test/investigar-divergencia.test.js`) confere que cada regra da tabela da seção 1 tem uma seção na skill.

## 4. A entrega e o cartão

- A sessão entrega os achados pelo `entregar` (tipo `achados`), em markdown, com a evidência.
- E a recomendação pela ferramenta nova **`propor_saida`**, que só existe nas sessões que investigam uma Divergência:

```
{ saida: 'resolver' | 'refazer' | 'inconclusiva', origem: 'painel' | 'maquina' | 'devflow' | 'trabalho',
  causa: texto curto, nota: texto (para o resolver), porque: texto, falta?: texto (para a inconclusiva) }
```

  O painel confere os valores, como faz no `entregar`. Pode ser chamada de novo: vale a última.
- O cartão da Divergência mostra a recomendação acima das duas saídas:
  - **resolver:** a causa e o "Dar por resolvida" já com a nota, que o dono pode editar antes do clique;
  - **refazer:** a causa e o "Tentar de novo" como o principal, com o porquê;
  - **inconclusiva:** a causa provável e o que faltou, sem saída recomendada.

## 5. A vida da sessão

- **Uma por Divergência.** O Investigar de novo abre a mesma sessão, e o dono continua a conversa nela ("a vps-dev
  voltou, leia de novo").
- **Sair da Divergência encerra a sessão**, pelo resolver ou pelo refazer, mesmo no meio de um turno.
- **O Tentar de novo leva o diagnóstico:** o pedido da Ação nova inclui a causa e a evidência da Investigação. Ex.: o
  review que caiu sabe que o rascunho de 09:45 existe.

## 6. O registro e a Auditoria

- **Cada `propor_saida` grava um registro** (`investigacao`): a Ação, a regra, a causa, a Origem, a evidência
  (resumo), a saída recomendada, a sessão e o custo. Quando o dono sai da Divergência, o registro ganha a saída
  escolhida e a nota. O log ganha a linha `divergencia.investigada`, com a Ação, a regra, a Origem e as duas saídas.
- **A Auditoria ganha a leitura `investigacoes`**, com as Investigações desde a última rodada:
  - a mesma causa de Origem **painel** repetida vira issue, ou um comentário na que já existe, com as Ações como
    evidência;
  - Origem **Dev-flow** entra no resumo da rodada, sem issue: a correção é no plugin `jp`, fora deste repositório;
  - Origem **trabalho** é o painel funcionando e não vira nada;
  - o dono escolher uma saída diferente da recomendada, repetidas vezes, vira issue sobre a skill.

Feito no #178: a tabela `investigacao` do #176 ganhou a regra, o custo da sessão, a saída escolhida, a nota do dono e
a hora da saída (migração 16); a saída vai na linha mais recente da Ação, e o custo fecha nela (o turno que chamou a
`propor_saida` só é gravado quando termina). A evidência é o
`porque` da `propor_saida`. A linha `divergencia.investigada` leva `acao`, `raia`, `sessao`, `regra`, `origem`,
`recomendada` e `escolhida`, e só sai quando houve Investigação. As regras da Auditoria estão em spec-auditoria, 5.

## 7. O Checkup e os alarmes

- O Checkup roda a cada 15 min só com uma Ação **em andamento** (de registrada a confirmando). Uma Divergência
  sozinha não o mantém rodando, nem um alarme aberto: uma máquina fora com a Mesa parada manteria o Checkup a noite
  toda. O alarme que abre ainda dispara a rodada dele, como antes. Quando o Checkup roda, as Divergências ainda
  aparecem na leitura `acoes`, para dar contexto. Feito no #180.
- A trava dos alarmes (spec-auditoria, 2) muda junto: os alarmes só mandam Aviso com uma Ação em andamento. Com só uma
  Divergência, ficam no log.

## 8. Fatias

1. **A regra na Divergência e o Checkup sem ela:** a regra gravada (seção 1), o Checkup e a trava dos alarmes
   (seção 7). Sem tela.
2. **A sessão de Investigação:** o Investigar no cartão e no Aviso, a sessão no Mac pertencendo à Ação, as leituras
   do servidor `painel`, a skill e o teste da skill contra as regras.
3. **A recomendação:** a `propor_saida`, o cartão com a saída em um clique, a sessão encerrada na saída e o
   diagnóstico no Tentar de novo.
4. **O registro e a Auditoria:** a tabela `investigacao`, a linha no log e a leitura `investigacoes` da Auditoria.

A fatia 2 depende do #169 (o cartão), a 3 depende da 2, e a 4 da 3. A 1 é independente.
