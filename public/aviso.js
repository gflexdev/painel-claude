// O que o service worker mostra de um Aviso (Web Push). Puro, sem DOM: o sw.js importa daqui e os testes também.
// O payload chega já aberto pelo navegador (ADR 0001): { status, name?, project?, machine?, sessionId?, pedido? }; o da
// Mesa (status 'mesa') traz raia, caixa e contagens por caixa, sem título nem número de PR; o da Ação em Divergência
// (status 'acao') traz o título da Ação, a raia e o id dela; o do alarme (status 'alarme'), a regra, o nome do alvo e se fechou;
// o do Checkup (status 'checkup'), o alvo e o diagnóstico curto; o de Finanças (status 'financas'), só o texto que o
// serviço escreveu (sem valor) e o id do Aviso.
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

/** As caixas da Mesa (public/mesa.js#CAIXAS), aqui sem importar a tela: o service worker carrega só o que precisa. */
const CAIXAS_DA_MESA = Object.freeze({ revisar: 'Revisar', staging: 'Staging', validacao: 'Validação', production: 'Production' });

/** O Aviso do Repositório vigiado: o nome da raia, quantas entraram em cada caixa e o link da caixa. */
function textoDaMesa(aviso) {
  const raia = typeof aviso.raia === 'string' && aviso.raia ? aviso.raia.slice(0, 80) : null;
  const contagens = aviso.contagens && typeof aviso.contagens === 'object' ? aviso.contagens : {};
  const body = Object.entries(CAIXAS_DA_MESA)
    .filter(([id]) => Number.isInteger(contagens[id]) && contagens[id] > 0)
    .map(([id, nome]) => `${contagens[id]} em ${nome}`)
    .join(', ');
  const caixa = Object.hasOwn(CAIXAS_DA_MESA, String(aviso.caixa)) ? aviso.caixa : null;
  return {
    title: String(aviso.name ?? '').slice(0, 80) || 'Mesa',
    body,
    tag: raia ? `mesa-${raia}` : 'mesa',
    url: raia && caixa ? `/#/mesa/${encodeURIComponent(raia)}/${caixa}` : '/#/mesa',
  };
}

/**
 * O Aviso da Ação que virou Divergência (spec da Mesa com Ações, 3.10): o título da Ação e o link que a abre. O motivo
 * não vai: pode trazer texto do Dev-flow, e o Aviso aparece na tela bloqueada. O botão Investigar leva ao endereço que
 * abre a Ação e pede a Investigação dela (spec-investigar-divergencia, 2): só o toque do dono a começa.
 */
function textoDaAcao(aviso) {
  const raia = typeof aviso.raia === 'string' && aviso.raia ? aviso.raia.slice(0, 80) : null;
  const id = SESSION_ID.test(aviso.acaoId ?? '') ? aviso.acaoId : null;
  const nome = String(aviso.name ?? '').slice(0, 80);
  const mesa = raia ? `/#/mesa/${encodeURIComponent(raia)}` : '/#/mesa';
  return {
    title: nome ? `Divergência: ${nome}` : 'Divergência',
    body: 'o Dev-flow não confirmou; tente de novo ou dê por resolvida',
    tag: id ? `acao-${id}` : 'acao',
    url: raia && id ? `${mesa}/acao/${id}` : mesa,
    ...(raia && id && { actions: [{ action: 'investigar', title: 'Investigar' }], investigar: `${mesa}/acao/${id}/investigar` }),
  };
}

/**
 * O Aviso do alarme (spec-auditoria, 2): um quando abre e outro quando fecha, com a mesma etiqueta (o de fechar
 * substitui o de abrir). Só a regra e o nome do alvo: o detalhe fica na tela de Auditoria.
 */
function textoDoAlarme(aviso) {
  const regra = String(aviso.name ?? '').slice(0, 80) || 'Alarme';
  const id = Number.isInteger(aviso.alarmeId) ? aviso.alarmeId : null;
  return {
    title: aviso.fechou === true ? `${regra}: resolvido` : regra,
    body: String(aviso.alvo ?? '').slice(0, 80),
    tag: id ? `alarme-${id}` : 'alarme',
    url: '/#/auditoria',
  };
}

/** O Aviso do Checkup (spec-auditoria, 4): um por achado novo, com o alvo e o diagnóstico; abre a Auditoria. */
function textoDoCheckup(aviso) {
  const alvo = String(aviso.name ?? '').slice(0, 80);
  return {
    title: alvo ? `Checkup: ${alvo}` : 'Checkup',
    body: String(aviso.diagnostico ?? '').slice(0, 160),
    tag: `checkup-${Number.isInteger(aviso.checkupId) ? aviso.checkupId : 0}-${alvo}`,
    url: '/#/auditoria',
  };
}

/**
 * O Aviso de Finanças: o texto do serviço (sem valor, porque aparece na tela bloqueada), sem quebras e com tamanho
 * limite, e a etiqueta do Aviso (o mesmo Aviso não empilha). Abre #/financas.
 */
function textoDeFinancas(aviso) {
  const id = String(aviso.avisoId ?? '').replace(/[^\w:.-]/g, '_').slice(0, 80);
  return {
    title: 'Finanças',
    body: String(aviso.text ?? '').replace(/\s+/g, ' ').trim().slice(0, 140),
    tag: id ? `financas-${id}` : 'financas',
    url: '/#/financas',
  };
}

/** Título, corpo, etiqueta e link do Aviso. O corpo diz onde: o projeto e a máquina, com vírgula. */
function textoDoAviso(aviso) {
  if (aviso.status === 'test') {
    return { title: 'Aviso de teste', body: 'Os Avisos do painel chegam neste aparelho.', tag: 'painel-teste', url: '/' };
  }
  if (aviso.status === 'mesa') return textoDaMesa(aviso);
  if (aviso.status === 'acao') return textoDaAcao(aviso);
  if (aviso.status === 'alarme') return textoDoAlarme(aviso);
  if (aviso.status === 'checkup') return textoDoCheckup(aviso);
  if (aviso.status === 'financas') return textoDeFinancas(aviso);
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
