// Navegação do painel web: as visões do menu de vidro e as decisões dele (qual tela abre, onde fica a gota,
// o que o teclado faz, o texto do rodapé). Puro, sem DOM: o menu.js desenha e o app.js troca a tela.

/**
 * As visões do menu, na ordem em que aparecem.
 * - id: o que fica guardado no aparelho e no `body[data-visao]`;
 * - comArtigo: o nome na frase ("Esc volta para a Agora", "Voltar para os Quadros");
 * - tela: quem desenha a visão no app.js (a tabela TELAS de lá). Visão nova: a função dela entra na tabela do
 *   app.js e o `tela` daqui aponta para ela.
 * - icone: o desenho do menu.js;
 * - secao: o título do menu sob o qual ela fica (Web-Mesa): as maneiras de ver as sessões, o Trabalho e o Sistema
 *   (a Auditoria, #138: o painel olhando a si mesmo) e o Pessoal (Finanças: o dinheiro do dono, fora do trabalho).
 */
export const VISOES = Object.freeze([
  Object.freeze({ id: 'quadros', nome: 'Quadros', comArtigo: 'os Quadros', icone: 'quadros', tela: 'quadros' }),
  Object.freeze({ id: 'agora', nome: 'Agora', comArtigo: 'a Agora', icone: 'agora', tela: 'agora' }),
  Object.freeze({ id: 'mapa', nome: 'Mapa', comArtigo: 'o Mapa', icone: 'mapa', tela: 'mapa' }),
  Object.freeze({ id: 'familias', nome: 'Famílias', comArtigo: 'as Famílias', icone: 'familias', tela: 'familias' }),
  Object.freeze({ id: 'projetos', nome: 'Projetos', comArtigo: 'os Projetos', icone: 'projetos', tela: 'projetos', secao: 'Trabalho' }),
  Object.freeze({ id: 'mesa', nome: 'Mesa', comArtigo: 'a Mesa', icone: 'mesa', tela: 'mesa', secao: 'Trabalho' }),
  Object.freeze({ id: 'financas', nome: 'Finanças', comArtigo: 'Finanças', icone: 'financas', tela: 'financas', secao: 'Pessoal' }),
  Object.freeze({ id: 'auditoria', nome: 'Auditoria', comArtigo: 'a Auditoria', icone: 'auditoria', tela: 'auditoria', secao: 'Sistema' }),
]);

export const VISAO_INICIAL = 'quadros';

/** As visões que não cabem no celular: os Quadros. A gaveta do menu não as mostra (celular.css). */
export const FORA_DO_CELULAR = Object.freeze(['quadros']);

/** Valores antigos da preferência que viraram outra visão (a Grade saiu; quem a tinha cai na Agora). */
const RENOMEADAS = Object.freeze({ grade: 'agora' });

const visao = (id) => VISOES.find((v) => v.id === id);

/** O nome da visão na frase, com o artigo ("a Agora"); visão estranha é a Agora, para onde vai quem chega por link. */
export const visaoComArtigo = (id) => (visao(id) ?? visao('agora')).comArtigo;

/** O nome dos três voltar do Detalhe (a lista compacta, o ‹ do celular e a Sessão que sumiu), sempre o mesmo. */
export const voltarPara = (id) => `Voltar para ${visaoComArtigo(id)}`;

/** A visão a abrir a partir do valor guardado no aparelho. */
export function visaoGuardada(valor) {
  const id = RENOMEADAS[valor] ?? valor;
  return visao(id) ? id : VISAO_INICIAL;
}

/** Tela de celular: o menu vira gaveta, aberta pelo ☰ do topo. O mesmo corte do celular.css. */
export const MIDIA_DO_CELULAR = '(max-width: 720px)';

/** Como o menu fica: aberto (o menu inteiro) ou fechado (o trilho só com os ícones). O dono escolhe e fica assim. */
export const MENUS = Object.freeze(['aberto', 'fechado']);

/** O menu guardado no aparelho; sem escolha (ou valor estranho), aberto. */
export const menuGuardado = (valor) => (MENUS.includes(valor) ? valor : 'aberto');

/**
 * O menu fica no trilho (só ícones, body[data-trilho])? Só quando o dono o fecha: nem o Mapa, nem o detalhe aberto,
 * nem a janela estreita fecham o menu sozinhos. No celular não: lá o menu é a gaveta do ☰ (celular.css).
 * @param {{ celular: boolean, menu: string }} estado
 */
export function menuNoTrilho({ celular, menu }) {
  return !celular && menu === 'fechado';
}

/** O começo do celular: a Agora, a lista de quem precisa de você. */
const INICIO_DO_CELULAR = 'agora';

/**
 * A visão com que o painel abre. No celular é sempre a Agora (o início); na tela larga, a guardada no aparelho.
 * @param {{ guardada: unknown, celular: boolean }} opcoes
 */
export function visaoInicial({ guardada, celular }) {
  return celular ? INICIO_DO_CELULAR : visaoGuardada(guardada);
}

/** A visão que fica aberta quando a tela vira celular: a mesma, se cabe nele; senão (Quadros) a Agora. */
export function visaoNoCelular(id) {
  return visao(id) && !FORA_DO_CELULAR.includes(id) ? id : INICIO_DO_CELULAR;
}

/** A tela que desenha a visão. */
export const telaDaVisao = (id) => (visao(id) ?? visao(VISAO_INICIAL)).tela;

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
