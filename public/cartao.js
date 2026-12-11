// O texto do cartão de uma Sessão nos Quadros (quadro "Web · Quadros"): a linha do modelo, a frase do que ela faz
// agora e a ação na cor da Situação. Puro, sem DOM. O que é igual na linha da Agora vem de lá (linha-sessao.js e
// agora.js); aqui fica só o que o cartão diz diferente.
import { palavraDaLinha } from './agora.js';
import { textosDoPedido, tipoDoPedido } from './acoes.js';
import { maisUrgente, situacaoDe } from './aparencia.js';
import { fraseDaLinha, modeloETokens } from './linha-sessao.js';

const contar = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

const MODO = Object.freeze({ livre: 'Livre', investigacao: 'Investigação', analise: 'Análise', revisao: 'Revisão', publicacao: 'Publicação' });

/** A linha sob o nome: "Investigação · opus 5.5, 182 mil tokens" (o modo só na sessão do motor; o que faltar sai). */
export const metaDoCartao = (sessao) => [MODO[sessao.modo], modeloETokens(sessao)].filter(Boolean).join(' · ');

/**
 * A ação na cor da Situação, em caixa de frase (quadro "Textos"). Como a palavra da Agora, mas o cartão tem lugar
 * para dizer mais: comando e plano pedem "Aprovar comando" e "Aprovar plano"; terminou "Terminou, ver"; erro "Deu erro".
 */
export function acaoDoCartao(sessao) {
  const pedido = sessao.permission;
  const kind = tipoDoPedido(pedido);
  const comando = kind === 'permission' && (!pedido.toolName || pedido.toolName === 'Bash');
  if (comando || kind === 'plan') {
    const verbo = textosDoPedido(pedido).emAberto;
    return pedido.count > 1 ? `${verbo} (${pedido.count})` : verbo;
  }
  if (pedido) return palavraDaLinha(sessao);
  // A demanda do motor espera você sem pedido aberto: a entrega sem resposta ou a proposta de modo.
  if (sessao.estadoDemanda === 'sua-vez') return 'Sua vez, ver';
  const situacao = situacaoDe(sessao);
  if (situacao === 'terminou') return 'Terminou, ver';
  if (situacao === 'erro') return 'Deu erro';
  return palavraDaLinha(sessao);
}

/** O que um Subagente está fazendo, para "Delegou para X, que está …". */
const GERUNDIO = Object.freeze({
  read: 'lendo', write: 'editando', bash: 'rodando um comando', web: 'na web', delegate: 'delegando',
  plan: 'planejando', ask: 'perguntando', mcp: 'usando um conector', think: 'pensando', compact: 'compactando',
});

function fraseDoSubagente(sessao) {
  const [primeiro] = sessao.subagents ?? [];
  if (!primeiro) return null;
  const total = Math.max(sessao.subagentCount ?? 0, sessao.subagents.length);
  if (total > 1) return `Delegou para ${primeiro.type} e mais ${total - 1}`;
  const fazendo = primeiro.status === 'waiting' ? 'espera você' : `está ${GERUNDIO[primeiro.activity] ?? 'rodando'}`;
  return `Delegou para ${primeiro.type}, que ${fazendo}`;
}

/**
 * A frase do que a Sessão faz agora (a linha do meio do cartão): a mesma da Agora (linha-sessao.js#fraseDaLinha),
 * com uma diferença do quadro: quem delegou diz também o que o Subagente está fazendo ("Delegou para test-runner,
 * que está rodando um comando").
 * @param {object} sessao a Sessão como vem do snapshot
 * @param {number} agora relógio do servidor, em ms (para o "Sem sinal há")
 */
export function fazendoAgora(sessao, agora) {
  const delegando = !sessao.stale && !sessao.permission && situacaoDe(sessao) === 'rodando' && sessao.activity === 'delegate';
  return (delegando && fraseDoSubagente(sessao)) || fraseDaLinha(sessao, agora);
}

/**
 * A frase da família no cartão dela: "Com 2 filhas e 1 subagente Explore". Quando uma Sessão de dentro espera
 * você, ela vem junto: "Com 2 filhas. Widget do Mac espera você".
 * @param {{ session: object }[]} members os membros como groupFamilies devolve (a principal primeiro)
 */
export function fraseDaFamilia(members) {
  const filhas = members.length - 1;
  const sessoes = members.map((m) => m.session);
  const subagentes = sessoes.reduce((soma, s) => soma + (s.subagentCount ?? s.subagents?.length ?? 0), 0);
  const unico = subagentes === 1 ? sessoes.flatMap((s) => s.subagents ?? [])[0]?.type : null;
  const deSubagente = subagentes ? ` e ${contar(subagentes, 'subagente', 'subagentes')}${unico ? ` ${unico}` : ''}` : '';
  const base = `Com ${contar(filhas, 'filha', 'filhas')}${deSubagente}`;
  const esperando = sessoes.slice(1).find((s) => situacaoDe(s) === 'esperando');
  return esperando ? `${base}. ${esperando.name} espera você` : base;
}

/**
 * Quem dá a cor e a ação ao cartão da família: a principal, ou a Sessão de dentro que precisa mais de você
 * (uma filha esperando acende o cartão inteiro).
 */
export const vozDaFamilia = (members) => maisUrgente(members.map((m) => m.session));
