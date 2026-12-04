// Navegação do painel web: as visões do menu de vidro e as decisões dele (qual tela abre, onde fica a gota,
// o que o teclado faz, o texto do rodapé). Puro, sem DOM: o menu.js desenha e o app.js troca a tela.

/**
 * As visões do menu, na ordem em que aparecem.
 * - id: o que fica guardado no aparelho e no `body[data-visao]`;
 * - tela: quem desenha a visão no app.js (a tabela TELAS de lá). Enquanto a visão não tem tela própria, aponta
 *   para a tela de hoje mais próxima: Agora usa a Grade até o #48 e Famílias usa os Quadros até o #50.
 *   O ticket da visão troca só o `tela` daqui e põe a função dela na tabela do app.js.
 * - icone: o desenho do menu.js.
 */
export const VISOES = Object.freeze([
  Object.freeze({ id: 'quadros', nome: 'Quadros', icone: 'quadros', tela: 'quadros' }),
  Object.freeze({ id: 'agora', nome: 'Agora', icone: 'agora', tela: 'grade' }),
  Object.freeze({ id: 'mapa', nome: 'Mapa', icone: 'mapa', tela: 'mapa' }),
  Object.freeze({ id: 'familias', nome: 'Famílias', icone: 'familias', tela: 'familias' }),
]);

export const VISAO_INICIAL = 'quadros';

/** Valores antigos da preferência que viraram outra visão (a Grade saiu; quem a tinha cai na Agora). */
const RENOMEADAS = Object.freeze({ grade: 'agora' });

const visao = (id) => VISOES.find((v) => v.id === id);

/** A visão a abrir a partir do valor guardado no aparelho. */
export function visaoGuardada(valor) {
  const id = RENOMEADAS[valor] ?? valor;
  return visao(id) ? id : VISAO_INICIAL;
}

/** A tela que desenha a visão. */
export const telaDaVisao = (id) => (visao(id) ?? visao(VISAO_INICIAL)).tela;

/**
 * O item onde a gota está: ela escorre até o item sob o ponteiro (ou, sem ponteiro, o item em foco) e volta à
 * visão aberta quando ele sai. Com movimento reduzido ela não escorre: fica na visão aberta, e o foco aparece
 * só pelo contorno.
 */
export function ondeFicaAGota({ atual, apontada = null, focada = null, movimentoReduzido = false }) {
  if (movimentoReduzido) return atual;
  return apontada ?? focada ?? atual;
}

/** O começo do rodapé por estado da conexão com o Mac (o `data-state` do ponto ao lado). */
const CONEXAO = Object.freeze({
  online: 'Mac conectado',
  offline: 'Mac sem resposta',
  connecting: 'Conectando ao Mac',
  access: 'Entrada no Access venceu',
  token: 'Token recusado',
  'sem-token': 'Falta o token',
});

const doisDigitos = (n) => String(n).padStart(2, '0');

/**
 * Rodapé do menu: como está a conexão com o Mac e a hora (do Mac), para saber de quando é o que se vê.
 * Separados porque o menu estreito (trilho) só tem lugar para a hora; a conexão fica no ponto e no title.
 */
export function rodapeDoMenu({ conexao, agora }) {
  const data = new Date(agora);
  return {
    conexao: CONEXAO[conexao] ?? CONEXAO.connecting,
    hora: `${doisDigitos(data.getHours())}:${doisDigitos(data.getMinutes())}`,
  };
}

/** Quanto cada tecla anda no menu (de pé usa ↑↓, deitado na tela estreita usa ←→). */
const PASSOS = Object.freeze({ ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 });

/** A visão para onde a tecla leva o foco, a partir da visão em foco; null quando a tecla não é do menu. */
export function visaoPelaTecla(atual, tecla) {
  if (tecla === 'Home') return VISOES[0].id;
  if (tecla === 'End') return VISOES[VISOES.length - 1].id;
  const passo = PASSOS[tecla];
  if (!passo) return null;
  const aqui = Math.max(0, VISOES.findIndex((v) => v.id === atual));
  return VISOES[(aqui + passo + VISOES.length) % VISOES.length].id;
}
