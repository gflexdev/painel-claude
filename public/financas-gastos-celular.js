// Os Gastos no celular, só leitura (gflexdev/financas#35, quadro Cel-Fin-Gastos): o gasto do lado no mês contra a média
// dos 3 meses, cada Categoria como uma barra do mês com o tique na média, e o que fica no painel largo. Puro, sem DOM:
// diz os textos e as medidas; o financas-gastos-celular-view.js desenha.
import { dinheiro, foraDosGastos, linhasDosGastos, NOMES_DOS_LADOS, plural, rotuloDaMedia, soOMes } from './financas.js';

const NO_LARGO = 'Corrigir e Classificar ficam no painel largo.';

/**
 * O gasto do lado no mês, com a diferença para a média dos 3 meses anteriores: `destaque` vai em negrito (sem cor, como
 * a Diferença), seguido da `nota`.
 */
export function gastoDoLado(relatorio, lado, mes) {
  const base = { rotulo: `Gasto da ${NOMES_DOS_LADOS[lado]} em ${soOMes(mes)}`, valor: dinheiro(relatorio.total) };
  const media = relatorio.average;
  if (!media) return { ...base, destaque: '', nota: 'sem média dos 3 meses anteriores' };
  const pct = Math.round(((relatorio.total - media) / Math.abs(media)) * 100);
  const daMedia = `${rotuloDaMedia(mes)}, ${dinheiro(media)}`;
  if (!pct) return { ...base, destaque: '', nota: `igual à ${daMedia}` };
  return pct > 0 ? { ...base, destaque: `+${pct}%`, nota: ` sobre a ${daMedia}` } : { ...base, destaque: `${-pct}%`, nota: ` abaixo da ${daMedia}` };
}

/** As Transações em aberto do lado, que só se classificam no painel largo; nenhuma: ''. */
export function emAbertoNoCelular(n) {
  if (!n) return '';
  const uma = n === 1;
  return `${plural(n, 'Transação', 'Transações')} em aberto ${uma ? 'fica' : 'ficam'} fora do total até você ${uma ? 'classificá-la' : 'classificá-las'} no painel largo.`;
}

/** O pé da subtela: o que ficou fora dos Gastos (outsideSpending) e onde se corrige. */
export const rodapeDoCelular = (lado, fora) => [foraDosGastos(lado, fora), NO_LARGO].filter(Boolean).join(' ');

/**
 * As barras das Categorias (e do Repasse à esposa), na ordem da tabela do painel largo. `cheio` e `tique` são a
 * porcentagem da largura, na escala do maior valor do mês ou da média; sem média, sem tique. `cor` é a da Categoria
 * (coresDasCategorias, de financas-gastos-serie.js); sem ela, null e a barra fica neutra.
 */
export function barrasDoMes(relatorio, mes, cor = () => null) {
  const linhas = linhasDosGastos(relatorio);
  const escala = Math.max(0, ...linhas.flatMap((l) => [l.total, l.media]));
  const pct = (v) => (escala ? Math.round((v / escala) * 1000) / 10 : 0);
  return linhas.map((l) => ({
    id: l.id,
    nome: l.nome,
    cor: cor(l.id),
    valor: l.valor,
    valorDaMedia: l.valorDaMedia,
    diferenca: l.diferenca.texto,
    forte: l.diferenca.forte,
    cheio: pct(l.total),
    tique: l.media ? pct(l.media) : null,
    rotulo: `${l.nome}: ${l.valor} em ${soOMes(mes)}; ${l.media ? `a média dos 3 meses é ${l.valorDaMedia}` : 'sem média dos 3 meses'}.`,
  }));
}
