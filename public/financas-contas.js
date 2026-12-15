// A área Contas de Finanças (gflexdev/financas#34, quadro Web-Fin-Contas): os textos das contas, das Conexões e das
// Reservas, como funções puras; o financas-contas-view.js e o financas-view.js desenham.
import { quandoFoi } from './projetos.js';
import { dia, diaCompleto, diasEntre, dinheiro, linhaDaConta, plural } from './financas.js';
import { enderecoDoExtrato } from './financas-extrato.js';

/** Os movimentos que o cartão de uma conta lista; o resto fica no Extrato. */
export const MOVIMENTOS_NA_CONTA = 5;
export const VER_NO_EXTRATO = 'Ver as Transações da conta no Extrato';
/** A Conexão a tantos dias de vencer pede a renovação (a mesma conta da Divergência de Conexão). */
const DIAS_PARA_RENOVAR = 15;
/** O Meu Pluggy atualizou (ou está atualizando); outro status é falha que o banco ou o dono precisam resolver. */
const STATUS_BONS = new Set(['UPDATED', 'UPDATING']);
const NOMES_DOS_GRUPOS = Object.freeze({ 'renda-fixa': 'Renda fixa', fundos: 'Fundos', previdencia: 'Previdência', outros: 'Outros' });

/**
 * As contas de um lado para o cartão da área: até 5 movimentos (`mais` diz quantos ficaram de fora) e, na Conta
 * manual, até que dia vai o último extrato. Sem o campo no serviço, `extratoAte` fica vazio (a tela não afirma nada).
 */
export function contasDaArea(p, lado) {
  return p.accounts.filter((l) => l.account.side === lado).map((l) => {
    const conta = linhaDaConta(l, p);
    const fora = conta.linhas.length - MOVIMENTOS_NA_CONTA;
    const ate = l.account.statementUntil;
    let extratoAte = '';
    if (conta.extrato && ate) extratoAte = `extrato até ${dia(ate)}`;
    else if (conta.extrato && ate === null) extratoAte = 'nenhum extrato enviado ainda';
    return {
      ...conta,
      linhas: conta.linhas.slice(0, MOVIMENTOS_NA_CONTA),
      // Os movimentos são eventos previstos da Projeção; o Extrato tem as Transações que já aconteceram.
      mais: fora > 0 ? `e mais ${plural(fora, 'movimento previsto', 'movimentos previstos')} nos 30 dias.` : '',
      extratoAte,
      // O "Ver as Transações da conta no Extrato" leva ao Extrato filtrado pela conta (história 8 da spec).
      noExtrato: enderecoDoExtrato({ conta: conta.ref }),
    };
  });
}

function consentimento(c) {
  const ate = diaCompleto(c.consentExpiresAt);
  const dias = c.consentDaysLeft;
  if (!ate || typeof dias !== 'number') return { texto: 'o banco não diz quando o consentimento vence', renovar: false };
  if (dias > DIAS_PARA_RENOVAR) return { texto: `consentimento até ${ate}`, renovar: false };
  if (dias < 0) return { texto: `consentimento venceu em ${ate}. Renove no app do banco`, renovar: true };
  if (dias === 0) return { texto: 'consentimento vence hoje. Renove no app do banco', renovar: true };
  return { texto: `consentimento vence em ${ate}, em ${plural(dias, 'dia', 'dias')}. Renove no app do banco`, renovar: true };
}

/**
 * Uma linha por Conexão (GET /api/financas/conexoes), na ordem do serviço (o consentimento que vence antes, antes).
 * @returns {{ id: string, banco: string, atualizada: string, consentimento: string, renovar: boolean, falha: string }[]}
 */
export function linhasDasConexoes(r, agora) {
  return r.connections.map((c) => {
    const { texto, renovar } = consentimento(c);
    return {
      id: c.id,
      banco: c.bank || 'Banco sem nome',
      atualizada: c.lastUpdatedAt ? `atualizada ${quandoFoi(c.lastUpdatedAt, agora)}` : 'ainda não atualizou',
      consentimento: texto,
      renovar,
      falha: c.status && !STATUS_BONS.has(c.status) ? 'a última atualização falhou. Reconecte o banco no Meu Pluggy' : '',
    };
  });
}

/**
 * As Reservas por tipo (GET /api/financas/investimentos): o total geral, de quando são os saldos e cada grupo com o
 * total, quantas aplicações e a barra (a fração do maior grupo). Sem Reserva, null.
 */
export function reservasPorTipo(r, agora) {
  if (!r.groups.length) return null;
  const maior = Math.max(...r.groups.map((g) => g.total), 0);
  return {
    total: dinheiro(r.total),
    lidas: r.readAt ? `saldos lidos ${quandoFoi(r.readAt, agora)}` : '',
    grupos: r.groups.map((g) => ({
      id: g.group,
      nome: NOMES_DOS_GRUPOS[g.group] ?? NOMES_DOS_GRUPOS.outros,
      valor: dinheiro(g.total),
      quantas: plural(g.count, 'aplicação', 'aplicações'),
      fracao: maior > 0 ? Math.max(0, g.total) / maior : 0,
    })),
  };
}

/**
 * A linha pequena do saldo de uma conta (gflexdev/financas#47): os saldos dos dias para trás
 * (GET /api/financas/contas/<ref>/saldos) e, da Projeção, o saldo depois de cada movimento até o fim dos 30 dias. x em
 * dias desde hoje. Sem saldo para trás, null (nada de linha).
 * @returns {{ passado: {x: number, y: number}[], futuro: {x: number, y: number}[], frase: string } | null}
 */
export function linhaDoSaldo(saldos, linha, p) {
  const dias = saldos?.balances ?? [];
  if (!dias.length) return null;
  const passado = dias.map((d) => ({ x: diasEntre(p.today, d.date), y: d.balance }));
  const agora = linha.account.balance;
  const futuro = [];
  if (typeof agora === 'number') {
    futuro.push({ x: 0, y: agora });
    for (const e of linha.events) if (typeof e.balanceAfter === 'number') futuro.push({ x: diasEntre(p.today, e.date), y: e.balanceAfter });
    futuro.push({ x: diasEntre(p.today, p.until), y: futuro.at(-1).y });
  }
  const frente = futuro.length ? `; pela projeção, ${dinheiro(futuro.at(-1).y)} em ${dia(p.until)}` : '';
  return { passado, futuro, frase: `Saldo de ${dinheiro(dias[0].balance)} em ${dia(dias[0].date)} a ${dinheiro(dias.at(-1).balance)} hoje${frente}.` };
}
