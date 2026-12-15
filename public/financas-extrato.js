// O Extrato (gflexdev/financas#42): todas as Transações da Casa e da GFLEX numa lista só, a mais nova primeiro,
// agrupadas por dia. Puro, sem DOM: o filtro que vai no endereço (menos a busca, que vai só no corpo do POST), o pedido
// ao serviço e os textos de cada linha; o financas-extrato-view.js desenha.
import { diaCompleto, dinheiro, foraDosGastos, mudarMes, nomeDoMes, NOMES_DOS_LADOS, ORIGEM, valorComSinal } from './financas.js';

export const ROTA_DO_EXTRATO = '#/financas/extrato';
/** Uma página do serviço (o máximo dele é 200). */
export const PAGINA_DO_EXTRATO = 50;

const MES = /^\d{4}-(0[1-9]|1[0-2])$/;
const DATA = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CONTA = /^(?:pluggy|manual):[\w-]{1,100}$/;

export const NATUREZAS_DO_EXTRATO = Object.freeze([
  { valor: 'gasto', rotulo: 'Gasto' },
  { valor: 'movimentacao_interna', rotulo: 'Movimentação interna' },
  { valor: 'retirada', rotulo: 'Retirada' },
  { valor: 'repasse_esposa', rotulo: 'Repasse à esposa' },
  { valor: 'entrada', rotulo: 'Entrada' },
]);

/** Os campos do endereço, na ordem em que ele os escreve; cada um conferido, para um link feito à mão não levar lixo ao serviço. */
const CAMPOS = Object.freeze({
  lado: (v) => Object.hasOwn(NOMES_DOS_LADOS, v),
  conta: (v) => CONTA.test(v),
  mes: (v) => MES.test(v),
  de: (v) => DATA.test(v),
  ate: (v) => DATA.test(v),
  natureza: (v) => NATUREZAS_DO_EXTRATO.some((n) => n.valor === v),
  categoria: (v) => UUID.test(v),
  aberto: (v) => v === '1',
});

/** Só os campos válidos; o mês vale mais que de/até; `aberto` vira true. */
function limpar(bruto) {
  const filtro = {};
  for (const [campo, valido] of Object.entries(CAMPOS)) {
    const v = bruto[campo] === true ? '1' : bruto[campo];
    if (typeof v === 'string' && valido(v)) filtro[campo] = campo === 'aberto' ? true : campo === 'categoria' ? v.toLowerCase() : v;
  }
  if (filtro.mes) {
    delete filtro.de;
    delete filtro.ate;
  }
  if (filtro.de && filtro.ate && filtro.de > filtro.ate) delete filtro.ate;
  return filtro;
}

/** O filtro do endereço (#/financas/extrato?conta=…&mes=…). */
export function filtroDoEndereco(hash) {
  const consulta = String(hash ?? '').split('?')[1] ?? '';
  return limpar(Object.fromEntries(new URLSearchParams(consulta)));
}

/**
 * O endereço do Extrato filtrado, para as outras áreas levarem até aqui: `enderecoDoExtrato({ conta: 'pluggy:x' })`,
 * `enderecoDoExtrato({ categoria: id, mes: '2026-11' })`. A busca nunca vai no endereço.
 */
export function enderecoDoExtrato(filtro = {}) {
  const consulta = new URLSearchParams(Object.entries(limpar(filtro)).map(([k, v]) => [k, v === true ? '1' : v])).toString();
  return consulta ? `${ROTA_DO_EXTRATO}?${consulta}` : ROTA_DO_EXTRATO;
}

const ultimoDiaDoMes = (mes) => new Date(Date.parse(`${mudarMes(mes, 1)}-01T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

/** O corpo do POST ao serviço: o filtro, a busca (só aqui) e a página. */
export function corpoDaBusca(filtro, { busca = '', cursor = null, limite = PAGINA_DO_EXTRATO } = {}) {
  const f = limpar(filtro);
  const corpo = {
    side: f.lado,
    accountRef: f.conta,
    from: f.mes ? `${f.mes}-01` : f.de,
    to: f.mes ? ultimoDiaDoMes(f.mes) : f.ate,
    nature: f.natureza,
    categoryId: f.categoria,
    open: f.aberto,
    search: String(busca).trim().slice(0, 200) || undefined,
    cursor: cursor ?? undefined,
    limit: limite,
  };
  return Object.fromEntries(Object.entries(corpo).filter(([, v]) => v !== undefined));
}

const dataMenos = (data, dias) => new Date(Date.parse(`${data}T12:00:00Z`) - dias * 86_400_000).toISOString().slice(0, 10);

/**
 * As opções do período e a escolhida: todo o histórico, este mês, mês passado, os últimos 90 dias ou datas escolhidas.
 * Um mês que veio de outra área (os Gastos de março) entra como opção própria.
 */
export function opcoesDoPeriodo(filtro, hoje) {
  const este = String(hoje).slice(0, 7);
  const passado = mudarMes(este, -1);
  const noventa = `de:${dataMenos(hoje, 89)}`;
  const opcoes = [
    { valor: '', rotulo: 'Todo o histórico' },
    { valor: `mes:${este}`, rotulo: 'Este mês' },
    { valor: `mes:${passado}`, rotulo: 'Mês passado' },
    { valor: noventa, rotulo: 'Últimos 90 dias' },
  ];
  let valor = '';
  if (filtro.mes) {
    valor = `mes:${filtro.mes}`;
    if (!opcoes.some((o) => o.valor === valor)) opcoes.push({ valor, rotulo: nomeDoMes(filtro.mes).replace(/^./, (c) => c.toUpperCase()) });
  } else if (filtro.de || filtro.ate) valor = `de:${filtro.de}` === noventa && !filtro.ate ? noventa : 'escolher';
  opcoes.push({ valor: 'escolher', rotulo: 'Escolher datas' });
  return { opcoes, valor };
}

/** O filtro com o período escolhido (`de`/`ate` só valem com "escolher"). */
export function comPeriodo(filtro, valor, { de = '', ate = '' } = {}) {
  const { mes: _m, de: _d, ate: _a, ...resto } = filtro;
  if (valor.startsWith('mes:')) return limpar({ ...resto, mes: valor.slice(4) });
  if (valor.startsWith('de:')) return limpar({ ...resto, de: valor.slice(3) });
  if (valor === 'escolher') return limpar({ ...resto, de, ate });
  return limpar(resto);
}

/** Quantos filtros estão ligados (o "Filtrar (2)" do celular), com a busca. */
export function quantosFiltros(filtro, busca = '') {
  const f = limpar(filtro);
  return Object.keys(f).filter((k) => k !== 'ate' || !f.de).length + (String(busca).trim() ? 1 : 0);
}

const ORIGENS = Object.freeze({ open_finance: 'Open Finance', extrato_ofx: 'extrato OFX', fatura_pdf: 'Fatura em PDF' });
const NATUREZA = Object.fromEntries(NATUREZAS_DO_EXTRATO.map((n) => [n.valor, n.rotulo]));

/**
 * Uma linha do Extrato: a descrição, a conta com a origem, a Categoria (ou a natureza, "em aberto", "entrada"), de onde
 * veio a decisão e o valor só com o sinal. `atual` é o que a janela de correção recebe.
 * @param {object} t a Transação do serviço
 * @param {{ contas: Map<string, { name: string }>, categorias: Map<string, string> }} nomes
 */
export function linhaDoExtrato(t, { contas, categorias }) {
  const emAberto = t.nature === null && t.amount < 0;
  const categoria = t.nature === 'gasto' ? categorias.get(t.categoryId) ?? 'Gasto' : '';
  const classe = categoria || (t.nature ? NATUREZA[t.nature] : emAberto ? 'em aberto' : 'entrada');
  const conta = contas.get(t.accountRef)?.name ?? '';
  return {
    ref: t.ref,
    dia: diaCompleto(t.date),
    titulo: String(t.description ?? '').trim() || 'Transação sem descrição',
    onde: [conta, ORIGENS[t.origin]].filter(Boolean).join(' · '),
    classe,
    emAberto,
    decisao: [ORIGEM[t.source], t.extraordinary ? 'no Extraordinário' : ''].filter(Boolean).join(', '),
    valor: valorComSinal(t.amount),
    atual: {
      natureza: t.nature,
      categoriaId: t.categoryId ?? null,
      categoria,
      source: t.source,
      extraordinario: t.extraordinary === true,
      emAberto,
    },
  };
}

/**
 * As Transações em grupos por dia, na ordem do serviço (a mais nova primeiro). Com o filtro de uma conta, o cabeçalho
 * do dia leva o saldo no fim dele (`saldos`, do serviço); negativo vai no erro, com o sinal.
 */
export function diasDoExtrato(transacoes, saldos, nomes) {
  const dias = [];
  for (const t of transacoes) {
    let grupo = dias.at(-1);
    if (grupo?.data !== t.date) {
      const saldo = saldos?.[t.date];
      grupo = { data: t.date, titulo: diaCompleto(t.date), saldo: typeof saldo === 'number' ? `saldo no fim do dia ${dinheiro(saldo)}` : '', negativo: saldo < 0, linhas: [] };
      dias.push(grupo);
    }
    grupo.linhas.push(linhaDoExtrato(t, nomes));
  }
  return dias;
}

/** O rodapé: o que ficou fora dos Gastos entre as Transações que os filtros acharam. */
export const rodapeDoExtrato = (filtro, fora) => foraDosGastos(filtro.lado ?? null, fora);

/** Nada achado: com filtro, pede para mudar; sem filtro, diz de onde as Transações vêm. */
export function semTransacoes(filtro, busca = '') {
  if (quantosFiltros(filtro, busca)) return { titulo: 'Nenhuma Transação com estes filtros', texto: 'Mude ou limpe os filtros para ver mais.' };
  return { titulo: 'Nenhuma Transação ainda', texto: 'As da Casa vêm do Open Finance, todo dia; as da GFLEX, do extrato que você envia em Contas.' };
}

/** A página que não veio: o motivo, sem prometer releitura (o Extrato só lê quando se pede). */
export function erroDoExtrato(erro) {
  const motivo = String(erro ?? '').trim().replace(/[.\s]+$/, '');
  return `Não consegui ler as Transações (${motivo || 'o pedido falhou'}). Tente de novo daqui a pouco.`;
}

/** Os rótulos das listas de escolha: a conta e a Categoria com o lado quando os dois lados aparecem. */
export const comLado = (nome, lado, filtro) => (filtro.lado ? nome : `${nome} (${NOMES_DOS_LADOS[lado] ?? lado})`);

export const TEXTOS_DO_EXTRATO = Object.freeze({
  titulo: 'Extrato',
  filtros: 'Filtros do Extrato',
  lado: 'Lado',
  osDois: 'Casa e GFLEX',
  conta: 'Conta',
  todas: 'Todas',
  periodo: 'Período',
  de: 'De',
  ate: 'Até',
  natureza: 'Natureza',
  todasNaturezas: 'Todas',
  categoria: 'Categoria',
  soEmAberto: 'Só em aberto',
  busca: 'Buscar na descrição',
  buscar: 'Buscar',
  limpar: 'Limpar filtros',
  filtrar: 'Filtrar',
  mostrar: 'Mostrar as Transações',
  lendo: 'Lendo as Transações…',
  maisAntigas: 'Ver mais antigas',
  lendoMais: 'Lendo mais…',
  fim: 'Fim do Extrato com estes filtros.',
  corrigir: 'Corrigir',
  classificar: 'Classificar',
  verNoExtrato: 'Ver no Extrato',
  tentarDeNovo: 'Tentar de novo',
  naoLi: 'Não consegui ler o Extrato',
});
