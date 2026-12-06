// O que o service worker mostra de um Aviso (Web Push). Puro, sem DOM: o sw.js importa daqui e os testes também.
// O payload chega já aberto pelo navegador (ADR 0001): { status, name?, project?, machine?, sessionId?, pedido? }.
// Nunca leva comando nem trecho de resposta, porque aparece na tela bloqueada e no relógio.
import { aparenciaDoAviso } from './aparencia.js';

/** Título do Aviso pela Situação (quadro Textos): o nome da sessão e o que houve, numa frase. */
const AVISO_TITLES = Object.freeze({
  done: (nome) => `${nome} terminou`,
  error: (nome) => `${nome} deu erro`,
  waiting: (nome) => `${nome} espera você`,
  background: (nome) => `${nome} ficou só em segundo plano`,
});
/** Sem nome, a Situação sozinha. */
const AVISO_SOZINHO = Object.freeze({
  done: 'Terminou',
  error: 'Deu erro',
  waiting: 'Esperando você',
  background: 'Em segundo plano',
});
/** O que ela quer quando espera você (`pedido` do payload, só o tipo). */
const O_QUE_QUER = Object.freeze({
  comando: 'quer rodar um comando',
  permissao: 'pede uma permissão',
  plano: 'quer que você aprove o plano',
  pergunta: 'tem uma pergunta',
});
const SESSION_ID = /^[\w-]{1,80}$/;

/** "Deploy do site espera você: quer rodar um comando"; sem nome, "Esperando você". */
function tituloDoAviso(aviso) {
  const status = String(aviso.status);
  if (!Object.hasOwn(AVISO_TITLES, status)) return 'Aviso';
  const name = String(aviso.name ?? '').slice(0, 80);
  if (!name) return AVISO_SOZINHO[status];
  const quer = status === 'waiting' && Object.hasOwn(O_QUE_QUER, String(aviso.pedido)) ? `: ${O_QUE_QUER[aviso.pedido]}` : '';
  return `${AVISO_TITLES[status](name)}${quer}`;
}

/** Título, corpo, etiqueta e link do Aviso. O corpo diz onde: o projeto e a máquina, com vírgula. */
function textoDoAviso(aviso) {
  if (aviso.status === 'test') {
    return { title: 'Aviso de teste', body: 'Os Avisos do painel chegam neste aparelho.', tag: 'painel-teste', url: '/' };
  }
  const id = SESSION_ID.test(aviso.sessionId ?? '') ? aviso.sessionId : null;
  const where = [aviso.project, aviso.machine].filter((part) => typeof part === 'string' && part).join(', ');
  return {
    title: tituloDoAviso(aviso),
    body: where,
    tag: id ? `sessao-${id}` : 'painel-aviso',
    url: id ? `/#sessao=${id}` : '/',
  };
}

/**
 * O Aviso inteiro: o texto, o Clawd da Situação como ícone, o CB em branco na barra do Android e a arte da Situação
 * ao expandir (só quando há Situação). Ícones e artes são pesados, já guardados pelo service worker.
 * @param {{ status?: string, name?: string, project?: string, machine?: string, sessionId?: string, pedido?: string }} aviso
 */
export function avisoNotification(aviso) {
  const { icone, badge, imagem } = aparenciaDoAviso(aviso.status);
  return { ...textoDoAviso(aviso), icon: icone, badge, ...(imagem && { image: imagem }) };
}
