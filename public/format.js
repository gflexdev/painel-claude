// Formatação compartilhada pela grade e pelo detalhe. A palavra da Situação vem de aparencia.js.
export const ACTIVITY_WORD = Object.freeze({
  read: 'lendo',
  write: 'editando',
  bash: 'rodando comando',
  web: 'na web',
  delegate: 'delegando',
  plan: 'planejando',
  ask: 'perguntando',
  mcp: 'usando conector',
  think: 'pensando',
  compact: 'compactando',
});

/**
 * O que a Sessão faz, numa palavra: "em segundo plano" quando o turno acabou e só comandos em segundo plano (um
 * servidor de dev) a mantêm rodando (quadro Textos); senão, a da atividade. undefined quando não há.
 */
/** Marca um nó recém-criado para a animação de entrada; a marca sai quando ela acaba (mover o nó não a repete). */
export function marcaNova(no) {
  no.setAttribute('data-nova', '');
  const acabou = (event) => {
    if (event.target !== no) return; // a animação de um filho (o Clawd) sobe até aqui e não conta
    no.removeAttribute('data-nova');
    no.removeEventListener('animationend', acabou);
  };
  no.addEventListener('animationend', acabou);
  return no;
}

export const palavraDaAtividade = (sessao) => (sessao?.segundoPlano ? 'em segundo plano' : ACTIVITY_WORD[sessao?.activity]);

/** "esperando você" → "Esperando você": só a primeira letra sobe. */
export const maiuscula = (texto) => texto.charAt(0).toUpperCase() + texto.slice(1);

export function elapsed(since, now) {
  const seconds = Math.max(0, Math.round((now - since) / 1000));
  if (seconds < 10) return 'agora';
  if (seconds < 60) return `${seconds} s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours} h ${String(minutes % 60).padStart(2, '0')}`;
  return `${Math.floor(hours / 24)} d`;
}

/**
 * Põe no nó o par de cores da Situação: --sit (anel, borda, brilho) e --sit-texto (letra pequena sobre o céu).
 * Um nome só em todo o CSS; as cores vêm de aparencia.js (SITUACOES ou aparenciaDe).
 * @param {HTMLElement | SVGElement} node
 * @param {{ cor: string, corTexto: string }} cores
 */
export function pintarSituacao(node, { cor, corTexto }) {
  node.style.setProperty('--sit', cor);
  node.style.setProperty('--sit-texto', corTexto);
}

export function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

const SESSION_HASH = /^#sessao=([\w-]{1,80})(?:&|$)/;

/** "#sessao=<id>" (link de um Aviso) → id; qualquer outra coisa → null. */
export function sessionFromHash(hash) {
  return SESSION_HASH.exec(hash ?? '')?.[1] ?? null;
}

/**
 * Onde a sessão roda, curto: o projeto e, se a pasta for outra (ex.: worktree), o nome dela.
 * "/Users/x/painel/.claude/worktrees/nifty-3866bb" no projeto "painel" → "painel, nifty-3866bb".
 */
export function placeOf({ cwd, project } = {}) {
  const folder = (cwd ?? '').replace(/\/+$/, '').split('/').pop() ?? '';
  if (!folder || folder === project) return project || folder;
  return project ? `${project}, ${folder}` : folder;
}
