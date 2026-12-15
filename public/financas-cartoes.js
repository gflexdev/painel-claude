// A área Cartões de Finanças (#/financas/cartoes, gflexdev/financas#40, quadro Web-Fin-Cartoes): por cartão (ou
// "Todos", que soma), a fatura aberta, o limite, as faturas fechadas e as próximas na mesma escala (o previsto
// tracejado) e as compras parceladas em curso. O cartão da esposa mostra a última Fatura importada e que a próxima
// entra pelo agente, em PDF. Puro, sem DOM: diz os textos sobre o que GET /api/financas/cartoes devolve; o
// financas-cartoes-view.js desenha. A análise do mês (gflexdev/financas#41): as Categorias do cartão nas cores dos
// Gastos, as maiores compras, as Assinaturas com o total anual e o parcelado contra à vista.
import { dia, dinheiro, nomeDoMes, plural, soOMes } from './financas.js';

export const TODOS = 'todos';
/** A partir daqui o limite está quase todo usado (o erro, com a palavra). */
const QUASE_TODO = 0.9;
const MESES_CURTOS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

const centavos = (v) => Math.round(Number(v ?? 0) * 100);
const soma = (valores) => valores.reduce((total, v) => total + centavos(v), 0) / 100;

/** "2027-07-27" → "jul/27". */
export const mesCurto = (data) => `${MESES_CURTOS[Number(String(data).slice(5, 7)) - 1]}/${String(data).slice(2, 4)}`;

/** O nome do cartão na aba: o do banco vem como "cartão X" e fica "X"; o da Fatura fica como o dono deu. */
const nomeNaAba = (c) => (c.origin === 'openFinance' ? String(c.name ?? '').replace(/^cart[aã]o\s+/i, '') : c.name) || 'Cartão';

export const VAZIOS_DOS_CARTOES = Object.freeze({
  cartoes: {
    titulo: 'Nenhum cartão ainda',
    texto: 'Os cartões do Open Finance aparecem aqui depois da sincronização; o cartão da esposa, quando o agente de Finanças importar a primeira Fatura em PDF.',
  },
  faturas: {
    titulo: 'Nenhuma fatura ainda',
    texto: 'As faturas fechadas e as próximas aparecem aqui depois da sincronização ou da primeira Fatura importada.',
  },
  parcelas: {
    titulo: 'Nenhuma compra parcelada em curso',
    texto: 'As compras parceladas aparecem aqui com a parcela de agora e o mês da última.',
  },
  analise: {
    titulo: 'Nenhuma compra no mês ainda',
    texto: 'A análise aparece com as compras do mês. No cartão da Fatura em PDF, depois que o agente de Finanças importar a Fatura.',
  },
});

export const EXPLICACAO_DA_FATURA = 'Este cartão não está no Open Finance: a Fatura dele entra pelo agente de Finanças, em PDF. Mande o PDF na conversa quando ela fechar.';

const ROTA_DOS_CARTOES = '#/financas/cartoes';
/** O cartão pedido no endereço (#/financas/cartoes?cartao=<ref>, o link das Divergências); '' sem ele. */
export const cartaoDoEndereco = (hash) => new URLSearchParams(String(hash ?? '').split('?')[1] ?? '').get('cartao') ?? '';
/** O endereço da área num cartão; Todos é a área sem o parâmetro. */
export const enderecoDoCartao = (id) => (!id || id === TODOS ? ROTA_DOS_CARTOES : `${ROTA_DOS_CARTOES}?cartao=${encodeURIComponent(id)}`);

/** As abas: "Todos" só com mais de um cartão, e uma por cartão. */
export const abasDosCartoes = (cartoes) => [
  ...(cartoes.length > 1 ? [{ id: TODOS, nome: 'Todos' }] : []),
  ...cartoes.map((c) => ({ id: c.ref, nome: nomeNaAba(c) })),
];

/** A primeira caixa: a fatura aberta (Todos soma as abertas) ou, no cartão da Fatura, a última importada. */
function aberta(escolhidos, todos) {
  if (todos) {
    const abertos = escolhidos.filter((c) => c.open);
    return abertos.length
      ? { rotulo: 'Faturas abertas', valor: dinheiro(soma(abertos.map((c) => c.open.total))), nota: `de ${plural(abertos.length, 'cartão', 'cartões')} do Open Finance` }
      : { rotulo: 'Faturas abertas', valor: '—', nota: 'nenhum cartão do Open Finance com o fechamento informado' };
  }
  const [c] = escolhidos;
  if (c.origin === 'fatura') {
    const ultima = c.closed.at(-1);
    return ultima
      ? { rotulo: 'Última Fatura', valor: dinheiro(ultima.total), nota: `vencimento ${dia(ultima.due)}, importada em PDF` }
      : { rotulo: 'Última Fatura', valor: '—', nota: 'nenhuma Fatura importada ainda' };
  }
  return c.open
    ? { rotulo: 'Fatura aberta', valor: dinheiro(c.open.total), nota: `fecha ${dia(c.open.closes)} e vence ${dia(c.open.due)}` }
    : { rotulo: 'Fatura aberta', valor: '—', nota: 'o banco ainda não informou o fechamento' };
}

/** O limite (só dos cartões que o informam): o disponível, o usado e, a partir de 90%, o aviso. */
function limite(escolhidos) {
  const com = escolhidos.filter((c) => c.limit != null && c.available != null);
  if (!com.length) return null;
  const total = soma(com.map((c) => c.limit));
  const disponivel = soma(com.map((c) => c.available));
  const usado = soma([total, -disponivel]);
  const fracao = total > 0 ? Math.min(1, Math.max(0, usado / total)) : 0;
  return {
    rotulo: 'Limite',
    valor: dinheiro(disponivel),
    nota: `${dinheiro(usado)} de ${dinheiro(total)} usados`,
    fracao: Math.round(fracao * 100) / 100,
    rotuloDaBarra: `${Math.floor(fracao * 100)}% do limite usado`,
    aviso: fracao >= QUASE_TODO ? 'limite quase todo usado' : '',
  };
}

/** As faturas por mês de vencimento: fechada, já lançado (a aberta e as parcelas) e a estimativa; Todos soma. */
function faturasPorMes(escolhidos) {
  const meses = new Map();
  const somar = (data, campos, marcas = {}) => {
    const mes = String(data).slice(0, 7);
    const f = meses.get(mes) ?? { mes, fechada: 0, lancada: 0, estimada: 0, adiante: false, aberta: false };
    for (const [campo, v] of Object.entries(campos)) f[campo] = soma([f[campo], v]);
    meses.set(mes, Object.assign(f, marcas));
  };
  for (const c of escolhidos) {
    for (const b of c.closed) somar(b.due, { fechada: b.total });
    if (c.open) somar(c.open.due, { lancada: c.open.total }, { adiante: true, aberta: true });
    for (const u of c.upcoming) somar(u.due, { lancada: u.installments, estimada: u.estimate }, { adiante: true });
  }
  return [...meses.values()].sort((a, b) => a.mes.localeCompare(b.mes));
}

/** As compras parceladas em curso: a que acaba por último primeiro; em Todos, com o cartão. */
function parcelas(escolhidos, todos) {
  return escolhidos
    .flatMap((c) => c.installments.map((i) => ({ ...i, cartao: todos ? nomeNaAba(c) : '' })))
    .sort((a, b) => b.lastDue.localeCompare(a.lastDue) || a.description.localeCompare(b.description))
    .map((i) => ({
      compra: i.description, cartao: i.cartao, parcela: `${i.number} de ${i.total}`, numero: i.number, total: i.total,
      valor: dinheiro(i.amount), acaba: mesCurto(i.lastDue),
    }));
}

/** Soma por chave: [{ chave, nome, valor }] → Map chave → { nome, valor }, na ordem em que a chave apareceu. */
function somarPor(itens) {
  const somas = new Map();
  for (const { chave, nome, valor } of itens) somas.set(chave, { nome, valor: soma([somas.get(chave)?.valor ?? 0, valor]) });
  return somas;
}

/**
 * A análise do mês (gflexdev/financas#41) dos cartões escolhidos; Todos soma as Categorias e o parcelado e junta as
 * compras e as Assinaturas, com o cartão. `cor(categoryId)` é coresDasCategorias da série da Casa: null deixa neutro.
 * Sem a análise no serviço, null.
 */
function analise(escolhidos, todos, nome, cor) {
  const com = escolhidos.filter((c) => c.analysis);
  if (!com.length) return null;
  const mes = com[0].analysis.month;
  const doCartao = (c) => (todos ? nomeNaAba(c) : '');
  const categorias = [...somarPor(com.flatMap((c) => c.analysis.categories.map((x) => ({ chave: x.categoryId, nome: x.name || 'Categoria sem nome', valor: x.total })))).entries()]
    .filter(([, x]) => x.valor > 0)
    .sort(([, a], [, b]) => b.valor - a.valor || a.nome.localeCompare(b.nome, 'pt-BR'));
  const classificado = soma(categorias.map(([, x]) => x.valor));
  const aberto = soma(com.map((c) => c.analysis.open));
  const assinaturas = com.flatMap((c) => c.analysis.subscriptions.map((x) => ({ ...x, cartao: doCartao(c) })))
    .sort((a, b) => b.annual - a.annual || a.description.localeCompare(b.description));
  const partes = [
    ['Parcelas de meses anteriores', 'earlierInstallments'], ['Primeiras parcelas', 'newInstallments'], ['À vista', 'upfront'],
  ].map(([rotulo, campo]) => ({ rotulo, valor: soma(com.map((c) => c.analysis.split[campo])) }));
  const doMes = soma(partes.map((p) => p.valor));
  const maiores = com.flatMap((c) => c.analysis.largest.map((x) => ({ ...x, cartao: doCartao(c) })))
    .sort((a, b) => b.amount - a.amount || a.date.localeCompare(b.date))
    .slice(0, 5);
  const [maior] = categorias;
  return {
    titulo: `Análise de ${soOMes(mes)}`,
    vazia: !categorias.length && !aberto && !maiores.length && !assinaturas.length && !doMes,
    categorias: maior ? {
      frase: `Em ${soOMes(mes)}, ${maior[1].nome} foi a maior Categoria de ${nome}, com ${dinheiro(maior[1].valor)} de ${dinheiro(classificado)} classificados.`,
      legenda: `Gastos de ${nome} por Categoria em ${nomeDoMes(mes)}`,
      rotulo: 'Categoria',
      series: [{ nome: 'Gasto', cor: 'outras' }],
      grupos: categorias.map(([id, x]) => ({ rotulo: x.nome, valores: [x.valor], cor: cor(id) })),
      horizontal: true,
      formatar: dinheiro,
    } : null,
    emAberto: aberto > 0 ? `${categorias.length ? 'Mais ' : ''}${dinheiro(aberto)} em aberto, sem Categoria.` : '',
    maiores: maiores.map((m) => ({ dia: dia(m.date), compra: m.description, cartao: m.cartao, valor: dinheiro(m.amount) })),
    assinaturas: assinaturas.map((x) => ({ nome: x.description, cartao: x.cartao, mensal: dinheiro(x.amount), anual: dinheiro(x.annual) })),
    totalAnual: assinaturas.length
      ? `${dinheiro(soma(assinaturas.map((x) => x.annual)))} por ano em ${plural(assinaturas.length, 'assinatura', 'assinaturas')}`
      : '',
    divisao: partes.map((p) => ({ rotulo: p.rotulo, valor: dinheiro(p.valor), nota: doMes > 0 ? `${Math.round((p.valor / doMes) * 100)}% do mês` : '' })),
  };
}

/** O que a área mostra do cartão escolhido (ou de Todos); a aba que sumiu cai na primeira. */
export function vistaDosCartoes(cartoes, id, cor = () => null) {
  const abas = abasDosCartoes(cartoes);
  const escolhida = abas.find((a) => a.id === id) ?? abas[0];
  const todos = escolhida.id === TODOS;
  const escolhidos = todos ? cartoes : cartoes.filter((c) => c.ref === escolhida.id);
  const [unico] = escolhidos;
  const nome = todos ? 'todos os cartões' : escolhida.nome;
  return {
    id: escolhida.id,
    nome,
    fonte: todos ? `soma dos ${cartoes.length} cartões` : unico.origin === 'fatura' ? 'da Fatura em PDF' : 'do Open Finance, todo dia',
    aberta: aberta(escolhidos, todos),
    limite: limite(escolhidos),
    faturas: faturasPorMes(escolhidos),
    parcelas: parcelas(escolhidos, todos),
    explicacao: !todos && unico.origin === 'fatura' ? EXPLICACAO_DA_FATURA : null,
    analise: analise(escolhidos, todos, nome, cor),
  };
}

/** A frase do gráfico: a faixa das fechadas, a aberta e o que a próxima já tem lançado. */
function fraseDasFaturas(v) {
  const partes = [];
  const fechadas = v.faturas.filter((f) => f.fechada > 0).map((f) => f.fechada);
  if (fechadas.length) {
    const [menor, maior] = [Math.min(...fechadas), Math.max(...fechadas)];
    partes.push(menor === maior ? `as fechadas ficaram em ${dinheiro(menor)}` : `as fechadas ficaram entre ${dinheiro(menor)} e ${dinheiro(maior)}`);
  }
  const abertas = v.faturas.filter((f) => f.aberta);
  if (abertas.length) partes.push(`a aberta tem ${dinheiro(soma(abertas.map((f) => f.lancada)))} até agora`);
  const proxima = v.faturas.find((f) => f.adiante && !f.aberta);
  if (proxima) {
    partes.push(`${soOMes(proxima.mes)} já tem ${dinheiro(proxima.lancada)} lançados${proxima.estimada > 0 ? `, e a média põe mais ${dinheiro(proxima.estimada)}` : ''}`);
  }
  return `Faturas de ${v.nome}: ${partes.join('; ') || 'nenhuma fatura ainda'}.`;
}

/**
 * Os dados de barras() (financas-graficos.js): as fechadas, a aberta e as próximas na mesma escala, com a estimativa
 * tracejada. No celular, só da aberta em diante. O ano vai no primeiro mês e em janeiro.
 */
export function graficoDasFaturas(v, celular) {
  const faturas = celular ? v.faturas.filter((f) => f.adiante) : v.faturas;
  return {
    frase: fraseDasFaturas(v),
    legenda: `Faturas de ${v.nome}`,
    rotulo: 'Mês',
    // No celular a fechada (a da esposa no mês da aberta) entra no já lançado: cinco colunas de dinheiro não cabem em 320 px.
    series: [
      ...(celular ? [] : [{ nome: 'Fechada', cor: 'outras' }]),
      { nome: 'Já lançado', cor: 1 },
      { nome: 'Estimativa pela média', cor: 1, tracejada: true },
    ],
    grupos: faturas.map((f, i) => ({
      rotulo: i === 0 || f.mes.endsWith('-01') ? mesCurto(f.mes) : MESES_CURTOS[Number(f.mes.slice(5, 7)) - 1],
      valores: celular ? [f.fechada + f.lancada, f.estimada] : [f.fechada, f.lancada, f.estimada],
    })),
    formatar: dinheiro,
  };
}
