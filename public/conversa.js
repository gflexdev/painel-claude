// A conversa de uma sessão do motor no detalhe: seus pedidos, as respostas do Claude, os passos (com os seguidos
// juntados numa linha só) e os avisos do painel; e a demanda com o modo e a medição. Puro, sem DOM.
const MAX_PASSOS_NO_RESUMO = 3;
const MODO = Object.freeze({ livre: 'Livre', investigacao: 'Investigação', analise: 'Análise' });
const MODELO = Object.freeze({ opus: 'Opus', sonnet: 'Sonnet', haiku: 'Haiku' });
const MAQUINA = Object.freeze({ mac: 'Mac' });

/**
 * Itens do servidor → linhas da tela. Passos seguidos viram { tipo: 'passos', passos: [item, ...] }; o Passo com erro
 * fica fora do grupo, em { tipo: 'passo-erro', passo }, para aparecer já aberto.
 */
export function linhasDaConversa(itens) {
  return (itens ?? []).reduce((linhas, item) => {
    const ultima = linhas.at(-1);
    if (item.tipo !== 'ferramenta') return [...linhas, item];
    if (item.resultado?.tipo === 'erro') return [...linhas, { tipo: 'passo-erro', passo: item, em: item.em }];
    if (ultima?.tipo === 'passos') return [...linhas.slice(0, -1), { ...ultima, passos: [...ultima.passos, item] }];
    return [...linhas, { tipo: 'passos', passos: [item], em: item.em }];
  }, []);
}

/** "Read: a.js" (um passo) ou "4 passos, B, C, D" (os três últimos). */
export function resumoDosPassos(passos) {
  if (passos.length === 1) return passos[0];
  return [`${passos.length} passos`, ...passos.slice(-MAX_PASSOS_NO_RESUMO)].join(', ');
}

/** "Livre, Opus, Mac". */
export function linhaDoModo(info) {
  if (!info) return '';
  return [MODO[info.modo] ?? info.modo, MODELO[info.modelo] ?? info.modelo, MAQUINA[info.maquina] ?? info.maquina].filter(Boolean).join(', ');
}

const milhares = (n) => (n >= 1000 ? `${(n / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}\u00a0mil` : String(n));
const dolares = (valor) => `US$ ${valor.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const entradaDe = (m) => m.entrada + m.cacheLido + m.cacheGravado;

/** A medição em texto: { sessao, turno }. O custo é a estimativa de API do SDK (a conta é do plano). */
export function textoDaMedicao(medicao) {
  if (!medicao?.turnos) return { sessao: 'Sem turno medido ainda.', turno: '' };
  const { turnos, total, ultimo } = medicao;
  // Frases curtas, sem ponto do meio (quadro Textos): a vírgula decimal dos números não se confunde com a de lista.
  const sessao = `${turnos === 1 ? '1 turno' : `${turnos} turnos`}: ${milhares(entradaDe(total))} de entrada e `
    + `${milhares(total.saida)} de saída. ${dolares(total.custo)} (estimativa de API)`;
  const turno = ultimo
    ? `Último turno: ${milhares(entradaDe(ultimo))} de entrada e ${milhares(ultimo.saida)} de saída, em ${Math.round(ultimo.duracaoMs / 1000)}\u00a0s`
    : '';
  return { sessao, turno };
}

/** "14:05"; '' para o que veio do transcript (sem hora). */
export function horaDoItem(item) {
  return Number.isFinite(item?.em) ? new Date(item.em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '';
}
