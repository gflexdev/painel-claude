// A área Divergências de Finanças (#/financas/divergencias, gflexdev/financas#44): a fila do que o serviço não conseguiu
// conferir sozinho, em três grupos (não bate, falta dado, falta classificar), cada item com o que não bate, o que fazer,
// o link até o lugar de resolver e o dar por conferida. Puro, sem DOM: diz os textos sobre o que
// GET /api/financas/divergencias devolve; o financas-divergencias-view.js desenha.
import { AREAS, dia, diaCompleto, dinheiro, NOMES_DOS_LADOS, plural } from './financas.js';
import { enderecoDoExtrato } from './financas-extrato.js';

/** Os grupos, na ordem da fila: o não bate pede atenção (o erro, com ⚠); os outros são neutros. */
export const GRUPOS_DAS_DIVERGENCIAS = Object.freeze([
  { tipo: 'nao_bate', titulo: 'Não bate' },
  { tipo: 'falta_dado', titulo: 'Falta dado' },
  { tipo: 'falta_classificar', titulo: 'Falta classificar' },
]);

export const VAZIO_DAS_DIVERGENCIAS = Object.freeze({
  titulo: 'Nada para conferir',
  texto: 'O serviço conferiu tudo sozinho: nada deixou de bater, nenhum dado faltou e não há Transação em aberto.',
});

const rotaDe = (id) => AREAS.find((a) => a.id === id).rota;
/** A rota da área com os campos de texto do filtro na consulta. */
export function comFiltro(area, filtro = {}) {
  const consulta = new URLSearchParams(Object.entries(filtro).filter(([, v]) => typeof v === 'string' && v)).toString();
  return consulta ? `${rotaDe(area)}?${consulta}` : rotaDe(area);
}

/**
 * O endereço do painel para o `goTo` do serviço, com o texto do link. O Extrato leva o filtro dele no endereço; Contas,
 * Compromissos e Cartões levam o filtro do serviço como veio (`?conexao=`, `?conta=`, `?financiamento=`, `?contaFixa=`,
 * `?cartao=`), e a área leva ao item.
 */
export function destinoDaDivergencia(goTo) {
  const f = goTo?.filter ?? {};
  switch (goTo?.area) {
    case 'extrato':
      return { href: enderecoDoExtrato({ lado: f.side, conta: f.accountRef, de: f.from, ate: f.to, aberto: f.open }), texto: 'Ver no Extrato' };
    case 'contas':
      return { href: comFiltro('contas', f), texto: 'Abrir Contas' };
    case 'compromissos':
      return { href: comFiltro('compromissos', f), texto: 'Abrir Compromissos' };
    case 'cartoes':
      return { href: comFiltro('cartoes', f), texto: 'Abrir Cartões' };
    default:
      return null;
  }
}

/** Os valores do `detail`: o que veio e o esperado. */
function valoresDe({ amount, expected }) {
  const esperado = typeof expected === 'number' ? `o esperado é ${dinheiro(expected)}` : '';
  return [typeof amount === 'number' ? dinheiro(amount) : '', esperado].filter(Boolean).join(', ');
}

/** O lado e o dia de que trata; com prazo, "até"; a linha das em aberto diz desde quando. */
function quandoDe(d) {
  const lado = NOMES_DOS_LADOS[d.side] ?? '';
  const dataTexto = d.deadline ? `até ${dia(d.deadline)}` : d.kind === 'em_aberto' ? `desde ${diaCompleto(d.date)}` : dia(d.date);
  return [lado, dataTexto].filter(Boolean).join(', ');
}

/** Um item da fila como a tela o mostra. Falta classificar não se dá por conferida: some ao classificar. */
export function itemDaDivergencia(d) {
  return {
    chave: d.key,
    naoBate: d.type === 'nao_bate',
    conferivel: d.type !== 'falta_classificar',
    titulo: d.text,
    descricao: d.detail?.description ?? '',
    valores: valoresDe(d.detail ?? {}),
    acao: d.action,
    quando: quandoDe(d),
    destino: destinoDaDivergencia(d.goTo),
  };
}

/** Os grupos com item, na ordem da fila; dentro, a ordem do serviço (pelo prazo ou pela data). */
export function gruposDasDivergencias(divergencias) {
  return GRUPOS_DAS_DIVERGENCIAS
    .map((g) => ({ ...g, itens: divergencias.filter((d) => d.type === g.tipo).map(itemDaDivergencia) }))
    .filter((g) => g.itens.length);
}

/** A contagem da aba (e da linha da área no celular): sem o falta classificar, com ⚠ quando alguma não bate. */
export function contagemDaAba(divergencias) {
  const abertas = (divergencias ?? []).filter((d) => d.type !== 'falta_classificar');
  const naoBate = abertas.filter((d) => d.type === 'nao_bate').length;
  const nota = abertas.length
    ? [plural(abertas.length, 'aberta', 'abertas'), naoBate ? plural(naoBate, 'não bate', 'não batem') : ''].filter(Boolean).join(', ')
    : '';
  return { n: abertas.length, alerta: naoBate > 0, nota, rotulo: nota ? `Divergências, ${nota}` : 'Divergências' };
}

/** A confirmação do dar por conferida (`confirmar()`), com a nota opcional. */
export function confirmacaoDaConferida(item) {
  return {
    titulo: 'Dar por conferida?',
    texto: `${item.titulo} Ela sai da fila e não volta enquanto for a mesma coisa.`,
    manter: 'Manter',
    botao: 'Dar por conferida',
    nota: { rotulo: 'Nota', dica: 'opcional, fica guardada com ela', exemplo: 'Ex.: conferi no app do banco' },
  };
}

/** A fila que não veio: o que aconteceu e o que o painel faz. */
export const erroDaFila = (erro) => `A leitura falhou (${String(erro ?? '').replace(/\.$/, '') || 'o pedido falhou'}). O painel tenta de novo a cada minuto.`;
