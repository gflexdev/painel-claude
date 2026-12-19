// Os modos e a demanda nas Telas (spec 3.9, quadros NovaDemanda, Investigacao, Entrega, Livre e Celular): os
// cartões de modo da Nova demanda, a pílula do modo e a do estado, o bloco Modo, a proposta, a faixa de concluir e
// a entrega. Puro, sem DOM; a mesma lista do servidor (src/modos.js), com os textos da tela.
import { nomeLocal } from './nome-local.js';

export const MODOS_DA_TELA = Object.freeze([
  Object.freeze({ valor: 'livre', nome: 'Livre', leitura: false, linha: 'Você conduz; escreve num worktree próprio.' }),
  Object.freeze({ valor: 'investigacao', nome: 'Investigação', leitura: true, linha: 'Só lê; entrega achados e uma proposta.' }),
  Object.freeze({ valor: 'analise', nome: 'Análise', leitura: true, linha: 'Só lê; entrega um plano, uma spec ou decisões.' }),
]);
export const MODO_DE_PARTIDA = 'livre';
/** O modelo que a escolha do modo marca (você pode trocar depois): Opus nos de leitura; o Livre não mexe. */
export const MODELO_DO_MODO = Object.freeze({ investigacao: 'opus', analise: 'opus' });
export const AJUDA_DA_LEITURA = 'Nos modos de leitura o painel recusa editar arquivo e pede o seu OK para qualquer comando fora da lista de leitura.';
export const PEDIDO_DE_PARTIDA = 'Siga a entrega abaixo.';

/** Os nomes de todos os modos: os da Mesa (Revisão, Publicação) aparecem no detalhe e no cartão, mas não na Nova demanda. */
const NOMES = Object.freeze({ ...Object.fromEntries(MODOS_DA_TELA.map((m) => [m.valor, m.nome])), revisao: 'Revisão', publicacao: 'Publicação' });
const doModo = (modo) => MODOS_DA_TELA.find((m) => m.valor === modo);
export const ehLeitura = (modo) => doModo(modo)?.leitura === true;
export const nomeDoModo = (modo) => NOMES[modo] ?? modo ?? '';

/** A pílula do modo: "Investigação · só leitura" no detalhe largo; só o nome no celular. */
export const pilulaDoModo = (modo, { curta = false } = {}) => (ehLeitura(modo) && !curta ? `${nomeDoModo(modo)} · só leitura` : nomeDoModo(modo));

/** A linha do bloco Modo, debaixo do nome. */
export const DESCRICAO_DO_MODO = Object.freeze({
  investigacao: 'Só leitura. Entrega achados e uma proposta de correção ou de receita.',
  analise: 'Só leitura. Entrega plano, spec ou decisões.',
});

/** O outro modo de leitura (o botão "Trocar para …" do bloco Modo); null no Livre. */
/** POST de uma ação na demanda (concluir, continuar). */
export const rotaDaDemanda = (id, acao) => `/api/demandas/${encodeURIComponent(id)}/${acao}`;

export const outroModo = (modo) => ({ investigacao: 'analise', analise: 'investigacao' })[modo] ?? null;

const PALAVRA_DO_ESTADO = Object.freeze({
  'sua-vez': 'Sua vez', 'em-andamento': 'Em andamento', 'sem-entrega': 'Terminou sem entrega', entregue: 'Entregue', concluida: 'Concluída',
  parada: 'Parada',
});

/** A pílula do estado da demanda: "Sua vez · entrega nova" quando a vez é pela entrega sem resposta. */
export function pilulaDoEstado(estado, entrega) {
  if (!estado) return '';
  const palavra = PALAVRA_DO_ESTADO[estado.estado] ?? estado.estado;
  if (estado.estado === 'sua-vez' && entrega && !entrega.respondidaEm) return `${palavra} · entrega nova`;
  if (estado.estado === 'em-andamento' && estado.modo) return `${palavra} · ${nomeDoModo(estado.modo)}`;
  return palavra;
}

const contar = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

/** A linha do bloco Demanda: "Sua vez, 1 sessão, 1 entrega" (sem entrega: "sem entrega ainda"). */
export function linhaDaDemanda({ estado, sessoes, entregas }) {
  const palavra = PALAVRA_DO_ESTADO[estado?.estado] ?? '';
  return [palavra, contar(sessoes, 'sessão', 'sessões'), entregas ? contar(entregas, 'entrega', 'entregas') : 'sem entrega ainda']
    .filter(Boolean).join(', ');
}

export const ROTULO_DA_ENTREGA = Object.freeze({ achados: 'Achados', proposta: 'Proposta', plano: 'Plano', spec: 'Spec', decisoes: 'Decisões', ficha: 'Ficha' });
const NA_FRASE = Object.freeze({ achados: 'achados', proposta: 'uma proposta', plano: 'um plano', spec: 'uma spec', decisoes: 'decisões', ficha: 'a proposta da Ficha' });

const hora = (ms) => new Date(ms).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

/** O título do bloco da entrega e a linha da direita: "Entrega da Investigação", "09:41 · a mais nova de 2". */
export function cabecaDaEntrega(entrega, total) {
  return {
    rotulo: ROTULO_DA_ENTREGA[entrega.tipo] ?? entrega.tipo,
    titulo: `Entrega da ${nomeDoModo(entrega.modo)}`,
    quando: `${hora(entrega.criadaEm)} · a mais nova de ${total}`,
  };
}

/** A frase da faixa de concluir: "A Investigação entregou achados às 09:41." */
export const fraseDaFaixa = (entrega) => `A ${nomeDoModo(entrega.modo)} entregou ${NA_FRASE[entrega.tipo] ?? entrega.tipo} às ${hora(entrega.criadaEm)}.`;

/**
 * O bloco Modo (Trocar e Passar para Livre) aparece na sessão de leitura viva de uma demanda. A de uma Ação é a
 * Investigação de uma Divergência: fica no modo Investigação (ADR 0008), então ele some.
 */
export const mostraBlocoDoModo = (data) => data.motor === true && Boolean(data.motorInfo) && data.status !== 'ended'
  && ehLeitura(data.motorInfo.modo) && Boolean(data.demanda) && !data.demanda.ficha;
/**
 * A faixa de concluir aparece com a entrega mais nova sem resposta, numa demanda ainda aberta. A proposta da Análise da
 * ficha (#248) não: ela se responde Bloco a Bloco na Ficha, pelo "Responder a proposta" da entrega.
 */
export const mostraFaixa = ({ entrega, estado }) => Boolean(entrega && !entrega.respondidaEm && entrega.tipo !== 'ficha' && estado?.estado !== 'concluida');

/**
 * O "Responder a proposta" da entrega no Detalhe: a demanda da proposta da Ficha sem resposta, ainda aberta, de um
 * projeto ou de um Cliente (#249; a rota é rotaDaProposta, public/projetos.js); null nas outras.
 */
export const respondeNaFicha = ({ entrega, estado, demanda }) => (entrega?.tipo === 'ficha' && !entrega.respondidaEm && estado?.estado !== 'concluida'
  && (demanda?.projeto || demanda?.cliente) && demanda) || null;

/** O cartão da proposta: a frase em partes ({ texto, forte? }) e o botão de aceitar. */
export function textoDaProposta({ modo, motivo }) {
  const nome = nomeDoModo(modo);
  return {
    partes: [{ texto: 'O Claude propõe passar para ' }, { texto: nome, forte: true }, { texto: `: “${motivo}”` }],
    aceitar: modo === 'livre' ? 'Passar para Livre…' : `Trocar para ${nome}`,
  };
}

/** O texto debaixo do formulário Passar para Livre. */
export function textoDoLivre({ modo, maquina, modelo }) {
  const onde = maquina === 'mac' ? `no ${nomeLocal()}` : `na ${maquina}`;
  const nomeDoModelo = { opus: 'Opus', sonnet: 'Sonnet', haiku: 'Haiku' }[modelo] ?? modelo;
  return `Abre uma sessão Livre nesta demanda, ${onde}, na mesma pasta e com ${nomeDoModelo}. A ${nomeDoModo(modo)} é encerrada quando a nova abrir.`;
}

/** O erro do formulário Passar para Livre: a de leitura continua. */
export const erroDoLivre = (modo, motivo) => `A sessão Livre não abriu: ${motivo}. A ${nomeDoModo(modo)} continua aberta.`;
