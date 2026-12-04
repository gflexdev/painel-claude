// O que o service worker mostra de um Aviso (Web Push). Puro, sem DOM: o sw.js importa daqui e os testes também.
// O payload chega já aberto pelo navegador e não muda (ADR 0001): { status, name?, project?, machine?, sessionId? }.
// Nunca leva comando nem trecho de resposta, porque aparece na tela bloqueada e no relógio.
import { aparenciaDoAviso } from './aparencia.js';

const AVISO_TITLES = Object.freeze({
  done: 'Terminou',
  error: 'Erro',
  waiting: 'Esperando você',
  background: 'Só comandos em segundo plano',
});
const SESSION_ID = /^[\w-]{1,80}$/;

/** Título, corpo, etiqueta e link do Aviso: os mesmos de antes do redesign. */
function textoDoAviso(aviso) {
  if (aviso.status === 'test') {
    return { title: 'Aviso de teste', body: 'Os Avisos do painel chegam neste aparelho.', tag: 'painel-teste', url: '/' };
  }
  const id = SESSION_ID.test(aviso.sessionId ?? '') ? aviso.sessionId : null;
  const situation = Object.hasOwn(AVISO_TITLES, String(aviso.status)) ? AVISO_TITLES[aviso.status] : 'Aviso';
  const name = String(aviso.name ?? '').slice(0, 80);
  const where = [aviso.project, aviso.machine].filter((part) => typeof part === 'string' && part).join(' · ');
  return {
    title: name ? `${situation} · ${name}` : situation,
    body: where,
    tag: id ? `sessao-${id}` : 'painel-aviso',
    url: id ? `/#sessao=${id}` : '/',
  };
}

/**
 * O Aviso inteiro: o texto, o Clawd da Situação como ícone, o CB em branco na barra do Android e a arte da Situação
 * ao expandir (só quando há Situação). Ícones e artes são pesados, já guardados pelo service worker.
 * @param {{ status?: string, name?: string, project?: string, machine?: string, sessionId?: string }} aviso
 */
export function avisoNotification(aviso) {
  const { icone, badge, imagem } = aparenciaDoAviso(aviso.status);
  return { ...textoDoAviso(aviso), icon: icone, badge, ...(imagem && { image: imagem }) };
}
