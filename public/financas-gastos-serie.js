// Os Gastos em série (gflexdev/financas#48): a cor de cada Categoria, as balas do mês, os 12 meses e o ritmo do mês, sobre
// GET /api/financas/gastos/serie (a série do lado até o mês de hoje) e o relatório dos Gastos do mês. Puro, sem DOM: diz
// os dados de bala(), barras() e degraus() de financas-graficos.js e a frase de cada gráfico; as views desenham.
//
// A cor segue a Categoria (docs/interface.md): as 6 maiores do período da série (o Repasse à esposa conta como uma), pela
// ordem, ganham as cores 1 a 6; as outras, "Outras". Quem mostra Categorias (os Gastos dos dois tamanhos, os Cartões) usa
// coresDasCategorias da mesma série, e a cor não muda com o filtro nem com o mês que a seção mostra.
import { colunaDoMes, dia, dinheiro, linhasDosGastos, nomeDoMes, NOMES_DOS_LADOS, soOMes, TEXTOS_DOS_GASTOS as T } from './financas.js';

/** O id do Repasse à esposa nas linhas dos Gastos (linhasDosGastos) e no ranking das cores. */
export const REPASSE = 'repasse_esposa';
const CORES = 6;
/** Até tantos por cento de diferença, o gasto está "no ritmo da média". */
export const RITMO_IGUAL = 5;

/** Quanto por cento o total passa da média (negativo: abaixo); sem média, null. */
export const porcentoSobreAMedia = (total, media) => (media ? Math.round((total / media - 1) * 100) : null);

/** O período da série, do maior para o menor: as Categorias e o Repasse (a soma dos meses). */
function ranking(serie) {
  const repasse = serie.months.reduce((s, m) => s + (m.spouseTransfer ?? 0), 0);
  return [
    ...serie.categories.map((c) => ({ id: c.categoryId, nome: c.name || 'Categoria sem nome', total: c.total })),
    ...(repasse ? [{ id: REPASSE, nome: 'Repasse à esposa', total: repasse }] : []),
  ].filter((c) => c.total > 0).sort((a, b) => b.total - a.total || a.nome.localeCompare(b.nome, 'pt-BR'));
}

/** Categoria (id, ou REPASSE) → 1 a 6 ou 'outras'; sem a série (lendo, ou o serviço fora), null: a barra fica neutra. */
export function coresDasCategorias(serie) {
  if (!serie) return () => null;
  const cores = new Map(ranking(serie).slice(0, CORES).map((c, i) => [c.id, i + 1]));
  return (id) => cores.get(id) ?? 'outras';
}

/**
 * Os meses da série em barras empilhadas: as 6 maiores (com a cor de `cor`) e "Outras", o Extraordinário à parte. Os
 * dados de barras(), mais `meses` (o AAAA-MM de cada grupo) e `rotuloDoMes(i)` (o nome do botão que vai ao mês).
 * shortcut: um mês com mais estorno que gasto numa Categoria entra como zero na pilha; vale o total do mês na frase.
 */
export function dozeMeses(serie, cor) {
  const nome = NOMES_DOS_LADOS[serie.side];
  const todas = ranking(serie);
  const maiores = todas.slice(0, CORES);
  const outras = todas.length > CORES;
  const valor = (m, id) => Math.max(0, id === REPASSE ? m.spouseTransfer ?? 0 : m.categories[id] ?? 0);
  const n = serie.months.length;
  const pesado = serie.months.reduce((a, m) => (m.total > a.total ? m : a), serie.months[0]);
  return {
    frase: pesado.total > 0
      ? `Nos últimos ${n} meses, o mês mais pesado da ${nome} foi ${nomeDoMes(pesado.month)}, com ${dinheiro(pesado.total)}, fora o Extraordinário.`
      : `A ${nome} não teve Gastos nos últimos ${n} meses.`,
    legenda: `Gastos da ${nome} por mês e Categoria`,
    rotulo: 'Mês',
    series: [...maiores.map((c) => ({ nome: c.nome, cor: cor(c.id) })), ...(outras ? [{ nome: 'Outras', cor: 'outras' }] : [])],
    grupos: serie.months.map((m) => ({
      rotulo: soOMes(m.month).slice(0, 3),
      valores: [
        ...maiores.map((c) => valor(m, c.id)),
        ...(outras ? [todas.slice(CORES).reduce((s, c) => s + valor(m, c.id), 0)] : []),
      ],
      aparte: Math.max(0, m.extraordinary),
    })),
    aparte: { nome: T.extraordinario },
    formatar: dinheiro,
    meses: serie.months.map((m) => m.month),
    rotuloDoMes: (i) => `Ver os Gastos de ${nomeDoMes(serie.months[i].month)}`,
  };
}

/** As balas do mês (os dados de bala()): cada linha dos Gastos com a cor dela, o valor do mês e a média dos 3 meses. */
export function balasDoMes(relatorio, lado, mes, cor) {
  const nome = NOMES_DOS_LADOS[lado];
  const linhas = linhasDosGastos(relatorio);
  const acima = linhas.filter((l) => l.media > 0 && l.total > l.media).sort((a, b) => (b.total - b.media) - (a.total - a.media));
  return {
    frase: acima.length
      ? `Em ${soOMes(mes)}, ${acima.length} de ${linhas.length} Categorias da ${nome} passaram da média dos 3 meses; ${acima[0].nome} foi a que mais passou, ${dinheiro(acima[0].total - acima[0].media)} acima.`
      : `Em ${soOMes(mes)}, nenhuma Categoria da ${nome} passou da média dos 3 meses.`,
    legenda: `Gastos da ${nome} por Categoria em ${nomeDoMes(mes)}, contra a média dos 3 meses`,
    colunas: [T.categoria, colunaDoMes(mes), 'Média dos 3 meses'],
    linhas: linhas.map((l) => ({ rotulo: l.nome, valor: Math.max(0, l.total), alvo: Math.max(0, l.media), cor: cor(l.id) ?? undefined })),
    formatar: dinheiro,
  };
}

/** O último dia do ritmo com o gasto (hoje): { day, total, average }; null se o mês ainda não tem dia. */
export const ritmoAteHoje = (serie) => serie.pace.findLast((d) => d.total !== null) ?? null;

/**
 * O ritmo do mês de um lado (os dados de degraus()): o gasto acumulado por dia até hoje e, tracejada, a média
 * acumulada dos 3 meses anteriores até o fim do mês.
 */
export function ritmoDoMes(serie) {
  const nome = NOMES_DOS_LADOS[serie.side];
  const hoje = serie.pace.filter((d) => d.total !== null);
  const ultimo = hoje.at(-1);
  if (!ultimo) return { nome, vazio: `O mês da ${nome} ainda não tem dia para comparar.` };
  const pct = porcentoSobreAMedia(ultimo.total, ultimo.average);
  const ate = `${dinheiro(ultimo.total)} até o dia ${ultimo.day}`;
  const mediaAte = `média até o mesmo dia (${dinheiro(ultimo.average)})`;
  let frase = `A ${nome} gastou ${ate}; não há média dos 3 meses anteriores.`;
  if (pct !== null && Math.abs(pct) < RITMO_IGUAL) frase = `A ${nome} gastou ${ate}, no ritmo da ${mediaAte}.`;
  else if (pct !== null) frase = `A ${nome} gastou ${ate}, ${Math.abs(pct)}% ${pct > 0 ? 'acima' : 'abaixo'} da ${mediaAte}.`;
  return {
    nome,
    frase,
    legenda: `Gasto acumulado da ${nome} em ${soOMes(serie.month)}, contra a média acumulada dos 3 meses anteriores`,
    colunas: ['Dia', 'Este mês', 'Média dos 3 meses'],
    pontos: hoje.map((d) => ({ x: d.day, y: d.total, valor: dinheiro(d.total) })),
    tracejada: { nome: 'média', pontos: serie.pace.map((d) => ({ x: d.day, y: d.average, valor: dinheiro(d.average) })) },
    rotuloX: (x) => dia(`${serie.month}-${String(x).padStart(2, '0')}`),
    destaques: [{ ponto: hoje.length - 1, texto: `este mês, ${dinheiro(ultimo.total)}` }],
  };
}
