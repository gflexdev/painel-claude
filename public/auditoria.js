// A tela de Auditoria (spec-auditoria, 3; #138): a situação agora (último Checkup e alarmes abertos), os diagnósticos
// recentes e as issues da Auditoria. Puro, sem DOM: diz os textos; o auditoria-view.js desenha.
import { quandoFoi } from './projetos.js';

export const ENDERECO_DA_AUDITORIA = '#/auditoria';

/** O endereço é o da Auditoria (#/auditoria)? */
export const ehAuditoria = (hash) => /^#\/auditoria\/?$/.test(hash ?? '');

const MIN = 60_000;
const NBSP = ' ';
const plural = (n, um, varios) => `${n}${NBSP}${n === 1 ? um : varios}`;

/** Quanto durou, curto: "menos de 1 min", "12 min", "2 h", "2 h 5 min". */
export function duracao(ms) {
  const min = Math.floor(Math.max(0, ms) / MIN);
  if (min < 1) return `menos de 1${NBSP}min`;
  if (min < 60) return `${min}${NBSP}min`;
  const h = Math.floor(min / 60);
  return min % 60 ? `${h}${NBSP}h ${min % 60}${NBSP}min` : `${h}${NBSP}h`;
}

/** O topo da tela: "2 alarmes abertos · 3 issues" (o resumo das três partes). */
export function resumoDaAuditoria({ abertos, issues }) {
  const alarmes = abertos.length ? plural(abertos.length, 'alarme aberto', 'alarmes abertos') : 'nenhum alarme aberto';
  const lista = issues?.lista ?? [];
  return `${alarmes} · ${lista.length ? plural(lista.length, 'issue', 'issues') : 'nenhuma issue'}`;
}

/** Um alarme aberto: a regra, o alvo, desde quando e o detalhe. */
export const linhaDoAlarme = (a, agora) => ({
  nome: a.nome ?? a.regra,
  alvo: a.rotulo ?? a.alvo,
  quando: `aberto ${quandoFoi(a.abertoEm, agora)}`,
  detalhe: a.detalhe ?? '',
});

/** Um alarme fechado (por ora, o diagnóstico recente): quando fechou e quanto durou. */
export const linhaDoFechado = (a, agora) => ({
  nome: a.nome ?? a.regra,
  alvo: a.rotulo ?? a.alvo,
  quando: `fechou ${quandoFoi(a.fechadoEm, agora)}`,
  durou: `durou ${duracao(a.fechadoEm - a.abertoEm)}`,
  detalhe: a.detalhe ?? '',
});

/** O gatilho do Checkup em palavras. */
const GATILHOS = Object.freeze({ alarme: 'alarme aberto', intervalo: `conferência de 15${NBSP}min` });

/**
 * O último Checkup ({ em, gatilho, situacao, resumo }, de src/checkup.js). Sem ele, o estado vazio diz quando ele vai rodar.
 * @returns {{ vazio: true, texto: string, dica: string } | { vazio: false, quando: string, gatilho: string, resumo: string }}
 */
export function textoDoCheckup(checkup, agora) {
  if (!checkup) {
    return { vazio: true, texto: 'Nenhum Checkup ainda.', dica: `Ele roda quando um alarme abre e, com Ação ativa, a cada 15${NBSP}min.` };
  }
  return { vazio: false, quando: quandoFoi(checkup.em, agora), gatilho: GATILHOS[checkup.gatilho] ?? checkup.gatilho ?? '', resumo: checkup.resumo ?? '' };
}

/** O nome curto do modelo: claude-haiku-5-5 → Haiku. */
export function nomeDoModelo(id) {
  const familia = /^claude-([a-z]+)/.exec(id ?? '')?.[1];
  return familia ? familia[0].toUpperCase() + familia.slice(1) : String(id ?? '');
}

/** O que a última rodada da Auditoria escreveu, em palavras. */
function escritasDaRodada({ criadas = [], comentadas = [] }, semEscrita = 'Nada se repetiu: nenhuma issue.') {
  const partes = [
    criadas.length ? `abriu ${plural(criadas.length, 'issue', 'issues')}` : '',
    comentadas.length ? `comentou em ${plural(comentadas.length, 'issue', 'issues')}` : '',
  ].filter(Boolean);
  return partes.length ? `${partes.join(' e ').replace(/^./, (c) => c.toUpperCase())}.` : semEscrita;
}

/**
 * A Auditoria ({ ultima, proxima, rodando }, de src/auditoria-agente.js), ou null sem o motor no Mac.
 * @returns {null | { quando: string, texto: string, proxima: string }}
 */
export function textoDoAgente(agente, agora) {
  if (!agente) return null;
  const { ultima, proxima, rodando } = agente;
  let texto = 'Nenhuma Auditoria ainda.';
  // A rodada que caiu não chegou a saber se algo se repetiu: diz só o que escreveu.
  if (ultima?.erro) texto = `Não terminou: ${ultima.erro}. ${escritasDaRodada(ultima, 'Não escreveu nada.')}`;
  else if (ultima) texto = escritasDaRodada(ultima);
  let quando = 'Roda no próximo minuto.';
  if (rodando) quando = 'Rodando agora.';
  else if (proxima - agora >= MIN) quando = `Próxima em ${duracao(proxima - agora)}.`;
  return { quando: ultima ? quandoFoi(ultima.em, agora) : '', texto, proxima: quando };
}

/** Um achado do Checkup nos diagnósticos recentes: o alvo em destaque, quando, quantas vezes, o diagnóstico e a sugestão. */
export const linhaDoDiagnostico = (d, agora) => ({
  nome: d.alvo,
  alvo: d.situacao === 'alerta' ? 'alerta do Checkup' : 'Checkup',
  quando: quandoFoi(d.em, agora),
  durou: d.vezes > 1 ? `visto em ${plural(d.vezes, 'rodada', 'rodadas')}` : '',
  detalhe: d.diagnostico ?? '',
  sugestao: d.sugestao ?? '',
});

/** Os diagnósticos recentes: os alarmes fechados e os achados do Checkup, do mais novo ao mais antigo. */
export function diagnosticosRecentes({ recentes = [], diagnosticos = [] }, agora) {
  return [
    ...recentes.map((a) => ({ em: a.fechadoEm, linha: linhaDoFechado(a, agora) })),
    ...diagnosticos.map((d) => ({ em: d.em, linha: linhaDoDiagnostico(d, agora) })),
  ].sort((a, b) => b.em - a.em).map((x) => x.linha);
}

/** Uma issue da Auditoria: título, número, quando abriu, ocorrências e o link. */
export const linhaDaIssue = (i, agora) => ({
  titulo: i.titulo,
  numero: `#${i.numero}`,
  quando: `aberta ${quandoFoi(i.abertaEm, agora)}`,
  ocorrencias: plural(i.ocorrencias ?? 1, 'ocorrência', 'ocorrências'),
  url: i.url,
});

/** O motivo de as issues não terem vindo, ou null. A lista que aparece é a última lida. */
export function avisoDasIssues(issues) {
  if (!issues?.erro) return null;
  return `Não consegui ler as issues: ${issues.erro}. Confira com gh auth status no Mac; o painel tenta de novo em 3${NBSP}min.`;
}

/** Os estados vazios de cada parte: por que está vazio e o que vem ali. */
export const VAZIOS = Object.freeze({
  alarmes: 'Nenhum alarme aberto. As regras conferem a Mesa e as Máquinas a cada minuto.',
  diagnosticos: `Nada nas últimas 24${NBSP}h. Os alarmes que fecharem e os achados do Checkup aparecem aqui.`,
  issues: 'Nenhuma issue da Auditoria. As abertas com o rótulo auditoria aparecem aqui; avaliar e fechar fica no GitHub.',
});
