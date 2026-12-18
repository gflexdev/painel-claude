// A conversa de uma sessão do motor no detalhe: seus pedidos, as respostas do Claude, os passos (com os seguidos
// juntados numa linha só) e os avisos do painel; e a demanda com o modo e a medição. Puro, sem DOM.
import { nomeLocal } from './nome-local.js';

const MAX_PASSOS_NO_RESUMO = 3;
const MODO = Object.freeze({ livre: 'Livre', investigacao: 'Investigação', analise: 'Análise' });
const MODELO = Object.freeze({ opus: 'Opus', sonnet: 'Sonnet', haiku: 'Haiku' });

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
  return [MODO[info.modo] ?? info.modo, MODELO[info.modelo] ?? info.modelo, info.maquina === 'mac' ? nomeLocal() : info.maquina].filter(Boolean).join(', ');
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

/**
 * Uma chave estável por linha, para a conversa só acrescentar o que é novo (spec-detalhe, decisão 10): o tipo, a hora
 * e o id do primeiro Passo ou o começo do texto. A mesma chave de novo ganha "#2", "#3".
 */
export function chavesDasLinhas(linhas) {
  const vistas = new Map();
  return linhas.map((linha) => {
    const item = linha.passos?.[0] ?? linha.passo ?? linha;
    const base = [linha.tipo, item.em ?? '', item.id ?? String(item.texto ?? item.ferramenta ?? '').slice(0, 80)].join('|');
    const n = (vistas.get(base) ?? 0) + 1;
    vistas.set(base, n);
    return n === 1 ? base : `${base}#${n}`;
  });
}

/**
 * As mensagens mandadas pelo painel (`chatHistory`) contra a conversa: a que já está nela empresta a frase de envio
 * ao seu pedido (`meta`, pelo texto); as outras (na fila, não entregue, ou a conversa ainda não releu) ficam soltas,
 * para entrar no fim.
 * @returns {{ meta: Map<string, object>, soltas: object[] }} meta: texto → mensagem
 */
export function mensagensDoPainel(linhas, historico = []) {
  const pedidos = new Set(linhas.filter((linha) => linha.tipo === 'voce').map((linha) => linha.texto.trim()));
  const meta = new Map();
  const soltas = [];
  historico.forEach((mensagem) => {
    const texto = String(mensagem.text ?? '').trim();
    if (pedidos.has(texto)) meta.set(texto, mensagem);
    else soltas.push(mensagem);
  });
  return { meta, soltas };
}
