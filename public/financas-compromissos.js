// A área Compromissos de Finanças (#/financas/compromissos, gflexdev/financas#36): os números da área, um cartão por
// Financiamento (o contrato que o banco informa pelo Open Finance), os Compromissos à mão e as Contas fixas do mês.
// Puro, sem DOM: diz os textos sobre o que GET /api/financas/compromissos devolve; o financas-compromissos-view.js
// desenha, com os gráficos (gflexdev/financas#39) de financas-graficos.js.
import { diaAntes, diaCompleto, dia, dinheiro, mudarMes, nomeDaConta, NOMES_DOS_LADOS, nomeDoMes, plural, soOMes, valorComSinal } from './financas.js';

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
 * Quanto um Compromisso à mão tira por mês: a próxima parcela não paga, dividida pelos meses desde a anterior (ou até a
 * seguinte, se é a primeira). As parcelas dele não têm periodicidade: a anual do terreno vira um doze avos; a mensal
 * entra inteira. `meses` > 1 diz que foi dividida. Sem parcela a pagar, null.
 */
function porMesDoCompromisso(c) {
  const parcelas = [...(c.installments ?? [])].sort((a, b) => a.due.localeCompare(b.due));
  const k = parcelas.findIndex((i) => !i.paidAt);
  if (k < 0) return null;
  const vizinha = parcelas[k - 1] ?? parcelas[k + 1];
  const meses = vizinha ? Math.max(1, Math.abs(mesesEntre(vizinha.due.slice(0, 7), parcelas[k].due.slice(0, 7)))) : 1;
  return { valor: Math.abs(parcelas[k].amount) / meses, meses };
}

/**
 * Os três números da área. "Sai por mês" soma a parcela de cada Financiamento, a de cada Compromisso à mão (a de
 * vários meses, dividida por eles) e as Contas fixas de saída.
 */
export function numerosDosCompromissos({ financiamentos, compromissos, contasFixas }) {
  const contratos = [
    ...financiamentos.map((f) => ({ nome: nomeDoContrato(f), fim: f.end, falta: f.remainingAmount })),
    ...compromissos.map((c) => ({ nome: c.name, fim: c.end, falta: c.remainingAmount })),
  ].filter((c) => c.falta > 0);
  const estimado = financiamentos.some((f) => f.installments.some((i) => i.estimated));
  const ultimo = contratos.filter((c) => c.fim).sort((a, b) => b.fim.localeCompare(a.fim))[0];
  const aMao = compromissos.map(porMesDoCompromisso).filter(Boolean);
  return [
    {
      id: 'falta', rotulo: 'Falta pagar', valor: dinheiro(soma(contratos.map((c) => c.falta))),
      nota: `a soma das parcelas restantes${estimado ? ', parte estimada' : ''}`,
    },
    {
      id: 'mes', rotulo: 'Sai por mês',
      valor: dinheiro(soma([
        ...financiamentos.map((f) => f.installmentAmount), ...aMao.map((c) => c.valor), ...contasFixas.filter((b) => b.kind === 'saida').map((b) => b.amount),
      ])),
      nota: `parcelas e Contas fixas${aMao.some((c) => c.meses > 1) ? '; a parcela de vários meses, dividida por eles' : ''}`,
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

// ---------- Os gráficos (gflexdev/financas#39) ----------

/** Meses no gráfico de quanto sai; pontos, no máximo, mais o zero, no de quanto falta. */
const MESES_DO_GRAFICO = 12;
const PONTOS_DA_LINHA = 24;
/** Cores de série (financas-graficos.js): um contrato por cor; do 7º em diante, junto das Contas fixas, em cinza. */
const CORES = 6;

const mesCurto = (mes) => soOMes(mes).slice(0, 3);
const mesComAno = (mes) => `${mesCurto(mes)}/${mes.slice(2, 4)}`;
const mesesEntre = (de, ate) => (Number(ate.slice(0, 4)) - Number(de.slice(0, 4))) * 12 + Number(ate.slice(5, 7)) - Number(de.slice(5, 7));

/**
 * Os dados dos dois gráficos da área, para barras() e linhas() de financas-graficos.js; null no que não tem o que mostrar.
 * - porMes: quanto sai em cada um dos próximos 12 meses, empilhado por contrato (as parcelas que vencem no mês, a paga
 *   pelo valor do extrato) e as Contas fixas de saída juntas, em cinza; a barra que não cabe é cortada.
 * - faltaPagar: quanto falta pagar de cada contrato (as parcelas ainda não pagas), de hoje até o fim do último.
 * Os contratos são os Financiamentos e os Compromissos à mão com algo a pagar, na ordem da área: a cor é a mesma nos dois.
 */
export function graficosDosCompromissos({ financiamentos, compromissos, contasFixas }, hoje) {
  const contratos = [
    ...financiamentos.map((f) => ({ nome: nomeDoContrato(f), falta: f.remainingAmount, parcelas: f.installments })),
    ...compromissos.map((c) => ({ nome: c.name, falta: c.remainingAmount, parcelas: c.installments })),
  ].filter((c) => c.falta > 0);
  const mes0 = hoje.slice(0, 7);
  const meses = Array.from({ length: MESES_DO_GRAFICO }, (_, i) => mudarMes(mes0, i));
  const doMes = (c, mes) => soma(c.parcelas.filter((i) => i.due.startsWith(mes)).map((i) => i.paidAmount ?? i.amount));
  const fixas = soma(contasFixas.filter((b) => b.kind === 'saida').map((b) => b.amount));
  const comCor = contratos.slice(0, CORES);
  const outros = contratos.slice(CORES);
  const cinza = [fixas > 0 && 'Contas fixas', outros.length && 'outros contratos'].filter(Boolean).join(' e ');
  const series = [
    ...comCor.map((c, i) => ({ nome: c.nome, cor: i + 1, valor: (mes) => doMes(c, mes) })),
    ...(cinza ? [{ nome: cinza.replace(/^./, (l) => l.toUpperCase()), cor: 'outras', valor: (mes) => soma([fixas, ...outros.map((c) => doMes(c, mes))]) }] : []),
  ];
  let porMes = null;
  if (series.length) {
    const grupos = meses.map((mes) => ({ rotulo: mesCurto(mes), valores: series.map((s) => s.valor(mes)) }));
    const totais = grupos.map((g) => soma(g.valores));
    const maior = totais.indexOf(Math.max(...totais));
    const resto = totais.filter((_, i) => i !== maior);
    porMes = {
      frase: Math.min(...totais) === totais[maior]
        ? `Sai ${dinheiro(totais[maior])} por mês nos próximos ${MESES_DO_GRAFICO} meses.`
        : `Sai mais em ${nomeDoMes(meses[maior])}: ${dinheiro(totais[maior])}; nos outros meses, ${Math.min(...resto) === Math.max(...resto)
          ? dinheiro(resto[0]) : `de ${dinheiro(Math.min(...resto))} a ${dinheiro(Math.max(...resto))}`}.`,
      legenda: `Quanto sai por mês, de ${nomeDoMes(meses[0])} a ${nomeDoMes(meses.at(-1))}`,
      rotulo: 'Mês',
      series: series.map(({ nome, cor }) => ({ nome, cor })),
      grupos,
      formatar: dinheiro,
      corte: true,
    };
  }
  if (!contratos.length) return { porMes, faltaPagar: null };

  // Um ponto por mês (no dia 1º), ou a cada tantos meses num contrato longo; o primeiro é hoje, com tudo o que falta.
  const naoPagas = contratos.map((c) => c.parcelas.filter((i) => !i.paidAt));
  const ultimoMes = (ps) => ps.reduce((m, i) => (i.due.slice(0, 7) > m ? i.due.slice(0, 7) : m), mes0);
  const ate = mesesEntre(mes0, ultimoMes(naoPagas.flat())) + 1;
  const passo = Math.ceil(ate / PONTOS_DA_LINHA);
  const pontos = Array.from({ length: Math.ceil(ate / passo) + 1 }, (_, k) => mudarMes(mes0, k * passo));
  const falta = (ps, k) => soma(ps.filter((i) => !k || i.due >= `${pontos[k]}-01`).map((i) => i.amount));
  const fins = naoPagas.map(ultimoMes);
  const ultimo = fins.indexOf([...fins].sort().at(-1));
  return {
    porMes,
    faltaPagar: {
      frase: `Falta pagar ${dinheiro(soma(naoPagas.map((ps) => falta(ps, 0))))} em ${plural(contratos.length, 'contrato', 'contratos')}; o último acaba em ${nomeDoMes(fins[ultimo])} (${contratos[ultimo].nome}).`,
      legenda: 'Falta pagar até o fim de cada contrato',
      colunas: ['Contrato', 'Falta pagar', 'Acaba em'],
      rotulosX: pontos.map((mes, k) => (k ? mesComAno(mes) : 'hoje')),
      series: contratos.map((c, i) => ({
        nome: c.nome, cor: i < CORES ? i + 1 : 'outras', fim: mesComAno(fins[i]), valores: pontos.map((_, k) => falta(naoPagas[i], k)),
      })),
      formatar: dinheiro,
    },
  };
}
