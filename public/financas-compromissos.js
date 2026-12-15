// A área Compromissos de Finanças (#/financas/compromissos, gflexdev/financas#36): os números da área, um cartão por
// Financiamento (o contrato que o banco informa pelo Open Finance), os Compromissos à mão e as Contas fixas do mês.
// Puro, sem DOM: diz os textos sobre o que GET /api/financas/compromissos devolve; o financas-compromissos-view.js
// desenha. Os gráficos (gflexdev/financas#39) entram com o ticket deles.
import { diaAntes, diaCompleto, dia, dinheiro, nomeDaConta, NOMES_DOS_LADOS, nomeDoMes, plural, valorComSinal } from './financas.js';

const PORCENTO = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 2 });
const soma = (valores) => valores.reduce((total, v) => total + Math.round(Number(v ?? 0) * 100), 0) / 100;

/** O tipo do Open Finance em palavras (o banco só manda o código); o que a tela não conhece vira "Contrato". */
const TIPOS = [
  [/^AQUISICAO_BENS_VEICULOS/, 'Financiamento de veículo'],
  [/^AQUISICAO_BENS/, 'Financiamento de bens'],
  [/HABITACIONAL|IMOBILIARI/, 'Financiamento imobiliário'],
  [/^CREDITO_PESSOAL_COM_CONSIGNACAO/, 'Crédito consignado'],
  [/^CREDITO_PESSOAL/, 'Crédito pessoal'],
  [/^EMPRESTIMO|CAPITAL_GIRO/, 'Empréstimo'],
];
export const nomeDoTipo = (tipo) => TIPOS.find(([re]) => re.test(tipo ?? ''))?.[1] ?? 'Contrato';

/** O vazio de cada grupo: por que está vazio e que o cadastro é pelo agente. */
export const VAZIOS_DOS_COMPROMISSOS = Object.freeze({
  financiamentos: {
    titulo: 'Nenhum financiamento do banco',
    texto: 'Os contratos que o banco informa pelo Open Finance aparecem aqui sozinhos. O que o banco não informa entra conversando com o agente de Finanças.',
  },
  compromissos: {
    titulo: 'Nenhum Compromisso à mão',
    texto: 'As dívidas com parcelas que o banco não informa (um terreno, um empréstimo entre pessoas) entram conversando com o agente de Finanças.',
  },
  contasFixas: {
    titulo: 'Nenhuma Conta fixa ainda',
    texto: 'O que se repete todo mês entra conversando com o agente de Finanças.',
  },
  lancamentos: {
    titulo: 'Nenhum Lançamento previsto',
    texto: 'Uma entrada ou saída única com data (um bônus, um imposto anual) entra conversando com o agente de Finanças.',
  },
});

/** O nome do contrato: o que o dono deu ou, sem ele, o tipo com o final do número. */
const nomeDoContrato = (f) => f.name || [nomeDoTipo(f.type), f.numberEnd && `final ${f.numberEnd}`].filter(Boolean).join(' ');

/**
 * Os três números da área. "Sai por mês" soma a parcela de cada Financiamento e as Contas fixas de saída.
 * shortcut: os Compromissos à mão ficam fora do "por mês" (as parcelas deles não têm periodicidade, como a anual do
 * terreno); o gráfico dos 12 meses (gflexdev/financas#39) é que mostra os meses pesados.
 */
export function numerosDosCompromissos({ financiamentos, compromissos, contasFixas }) {
  const contratos = [
    ...financiamentos.map((f) => ({ nome: nomeDoContrato(f), fim: f.end, falta: f.remainingAmount })),
    ...compromissos.map((c) => ({ nome: c.name, fim: c.end, falta: c.remainingAmount })),
  ].filter((c) => c.falta > 0);
  const estimado = financiamentos.some((f) => f.installments.some((i) => i.estimated));
  const ultimo = contratos.filter((c) => c.fim).sort((a, b) => b.fim.localeCompare(a.fim))[0];
  return [
    {
      id: 'falta', rotulo: 'Falta pagar', valor: dinheiro(soma(contratos.map((c) => c.falta))),
      nota: `a soma das parcelas restantes${estimado ? ', parte estimada' : ''}`,
    },
    {
      id: 'mes', rotulo: 'Sai por mês',
      valor: dinheiro(soma([...financiamentos.map((f) => f.installmentAmount), ...contasFixas.filter((b) => b.kind === 'saida').map((b) => b.amount)])),
      nota: 'parcelas do banco e Contas fixas',
    },
    {
      id: 'fim', rotulo: 'Acaba o último', valor: ultimo ? nomeDoMes(ultimo.fim.slice(0, 7)) : '—',
      nota: ultimo ? ultimo.nome : 'nenhum contrato em curso',
    },
  ];
}

/**
 * Um Financiamento no cartão: nome, quem (credor, tipo quando há nome, origem), "N de M pagas", quanto falta e os dados
 * (parcela, a paga do mês com o valor do extrato, próxima, de onde sai, atrasadas, CET, término). Só a próxima parcela
 * tem o valor que o banco informa; a paga vem do débito ligado ao contrato (gflexdev/financas#37).
 */
export function cartaoDoFinanciamento(f, p) {
  const atrasadas = f.installments.filter((i) => i.pastDue);
  const paga = f.installments.find((i) => i.paidAt);
  const proxima = f.installments.find((i) => !i.pastDue && !i.paidAt);
  const estimado = f.installments.some((i) => i.estimated && !i.paidAt);
  const sai = p && f.accountRef ? nomeDaConta(p, f.accountRef) : '';
  const dados = [];
  if (f.installmentAmount != null) dados.push(['Parcela', dinheiro(f.installmentAmount)]);
  if (paga) dados.push(['Paga', `${diaCompleto(paga.paidAt)}, ${dinheiro(paga.paidAmount)}`]);
  if (proxima) dados.push(['Próxima', `${diaCompleto(proxima.due)}, ${dinheiro(proxima.amount)}${proxima.estimated ? ', estimada' : ''}`]);
  if (sai) dados.push(['Sai de', sai]);
  if (atrasadas.length) {
    dados.push([atrasadas.length === 1 ? 'Atrasada' : 'Atrasadas', `${plural(atrasadas.length, 'parcela', 'parcelas')}, desde ${diaCompleto(atrasadas[0].due)}`]);
  }
  if (f.cet != null) dados.push(['CET', `${PORCENTO.format(f.cet)} ao ano`]);
  if (f.end) dados.push(['Término', diaCompleto(f.end)]);
  const pagas = f.paid ?? 0;
  const total = f.total ?? pagas + f.installments.length;
  return {
    id: f.id,
    nome: nomeDoContrato(f),
    quem: [f.creditor, f.name && nomeDoTipo(f.type), 'Open Finance'].filter(Boolean).join(', '),
    pagas,
    total,
    resumo: `${pagas} de ${total} ${pagas === 1 ? 'paga' : 'pagas'}`,
    faltam: `faltam ${dinheiro(f.remainingAmount)}${estimado ? ', estimado' : ''}`,
    dados,
    atrasada: atrasadas.length > 0,
  };
}

/** A linha de quem de um Compromisso à mão: o que já diz (credor, nota), a origem e o débito automático. */
export const origemDoCompromisso = (c, quem) => [quem, 'combinado à mão', c.autoDebit && 'débito automático'].filter(Boolean).join(', ');

/** Uma Conta fixa no mês: o dia, o valor só com o sinal, o lado, a conta e o estado, e a transferência que ainda falta. */
export function linhaDaContaFixa(b, p) {
  const entrada = b.kind === 'entrada';
  const estado = b.state === 'paga' ? (entrada ? 'recebida' : 'paga') : b.state === 'agendada' ? 'agendada' : 'não achada no extrato';
  const conta = nomeDaConta(p, b.accountRef) || 'conta que o painel não conhece';
  let transferencia = '';
  if (b.transfer && b.state !== 'paga') {
    const de = nomeDaConta(p, b.transfer.fromRef) || 'outra conta';
    transferencia = b.transfer.done ? `Transferência do ${de} feita` : `Transfira do ${de} até ${dia(diaAntes(b.due))}`;
  }
  return {
    id: b.id,
    dia: dia(b.due),
    titulo: b.name,
    valor: valorComSinal(entrada ? b.amount : -b.amount),
    nota: [NOMES_DOS_LADOS[b.side], conta, estado].join(', '),
    transferencia,
  };
}

/** Um Lançamento previsto (gflexdev/financas#38): a data, o nome, o valor só com o sinal, o lado e a conta. */
export function linhaDoLancamento(l, p) {
  const conta = p.accounts.find((a) => a.account.ref === l.accountRef)?.account;
  return {
    id: l.id,
    dia: diaCompleto(l.date),
    titulo: l.name,
    valor: valorComSinal(l.amount),
    nota: conta ? [NOMES_DOS_LADOS[conta.side], conta.name].filter(Boolean).join(', ') : 'conta que o painel não conhece',
  };
}
