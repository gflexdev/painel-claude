// Cartão "Uso do plano" do menu (#55): janelas de 5 h e da semana, o ritmo de cada uma e o limite por modelo.
// Puro (sem DOM): recebe o `usage` do snapshot e devolve os textos e números que o cartão desenha.
import { elapsed, maiuscula } from './format.js';
import { WINDOWS, paceOf } from './pace.js';

const NOME = Object.freeze({ fiveHour: 'Janela de 5 h', sevenDay: 'Semana' });
/** No celular (quadro Cel-Lista) o cartão é estreito: "5 h" e "Semana". No trilho, mais ainda: "5 h" e "Sem.". */
const NO_CELULAR = Object.freeze({ fiveHour: '5 h', sevenDay: 'Semana' });
const CURTO = Object.freeze({ fiveHour: '5 h', sevenDay: 'Sem.' });
/** O tom de cada ritmo; o CSS dá a cor (folga azul, no ritmo verde, apertado coral, quieto apagado). */
const TOM = Object.freeze({ under: 'folga', on: 'no-ritmo', over: 'apertado', limit: 'apertado' });

const DIA_DA_SEMANA = new Intl.DateTimeFormat('pt-BR', { weekday: 'long' });
const HORA_MINUTO = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' });
const DIA_MES = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit' });
const pct = (valor) => `${Math.round(valor)}%`;
/** O /usage roda de 5 em 5 min com sessão aberta: um limite por modelo mais velho que isso diz de quando é. */
const MODELO_VELHO_MS = 45 * 60_000;

/** Quantos dias de calendário (na hora local) separam dois instantes. */
function diasEntre(de, ate) {
  const meiaNoite = (ms) => { const d = new Date(ms); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); };
  return Math.round((meiaNoite(ate) - meiaNoite(de)) / 86_400_000);
}

/** O dia, para frente: '' (hoje), 'amanhã ' ou 'domingo '. */
function diaAFrente(ms, agora) {
  const dias = diasEntre(agora, ms);
  if (dias <= 0) return '';
  return dias === 1 ? 'amanhã ' : `${DIA_DA_SEMANA.format(new Date(ms))} `;
}

/** "às 15:38", "amanhã às 09:00" ou "domingo às 14:26". */
const quando = (ms, agora) => `${diaAFrente(ms, agora)}às ${HORA_MINUTO.format(new Date(ms))}`;
/** "perto das 15:17" ou "amanhã perto das 03:53". */
const pertoDe = (ms, agora) => `${diaAFrente(ms, agora)}perto das ${HORA_MINUTO.format(new Date(ms))}`;

/** Para trás: "desde as 09:05", "desde ontem às 22:40", "desde terça-feira às 08:00" ou "desde 20/11 às 08:00". */
function desde(ms, agora) {
  const hora = HORA_MINUTO.format(new Date(ms));
  const dias = diasEntre(ms, agora);
  if (dias <= 0) return `desde as ${hora}`;
  if (dias === 1) return `desde ontem às ${hora}`;
  if (dias < 7) return `desde ${DIA_DA_SEMANA.format(new Date(ms))} às ${hora}`;
  return `desde ${DIA_MES.format(new Date(ms))} às ${hora}`;
}

/** "o claude do terminal está deslogado" → "O claude do terminal está deslogado." */
const frase = (texto) => {
  const limpo = String(texto).trim().replace(/[.;,\s]+$/, '');
  return limpo ? `${maiuscula(limpo)}.` : '';
};

/**
 * O limite por modelo só vem do /usage do `claude` do terminal. Parado há mais de 2 h (PR #22), o servidor tira o
 * número (`scopedStale`) e manda desde quando (`scopedAt`) e, se souber, o motivo (`probeIssue`).
 */
function avisoDoModelo(usage, agora) {
  if (!usage?.scopedStale) return null;
  const quandoParou = Number.isFinite(usage.scopedAt) ? ` ${desde(usage.scopedAt, agora)}` : '';
  const motivo = usage.probeIssue ? ` ${frase(usage.probeIssue)}` : '';
  return `Limite por modelo sem dado novo${quandoParou}.${motivo}`;
}

/** A nota de uma janela, em frases curtas (quadro Textos: nada de ponto do meio). */
function notaDoRitmo(ritmo, agora) {
  const zera = Number.isFinite(ritmo.resetsAt) ? `Zera ${quando(ritmo.resetsAt, agora)}.` : '';
  switch (ritmo.state) {
    case 'limit': return `Limite atingido. Volta ${quando(ritmo.resetsAt, agora)}.`;
    case 'reset': return 'Já zerou. Esperando o próximo dado.';
    case 'unknown': return 'Sem o dia do reset ainda. Abra uma sessão no terminal uma vez para o painel aprender.';
    case 'early': return `Começo da janela. ${zera}`;
    case 'over': return `Vai acabar antes do reset, ${pertoDe(ritmo.exhaustsAt, agora)}.`;
    case 'on': return `No ritmo. ${zera}`;
    default: return `Dá para usar mais. Nesse ritmo fecha em ${pct(ritmo.projected)}. ${zera}`;
  }
}

function janela(spec, valor, agora) {
  const ritmo = paceOf(valor, spec, agora);
  return {
    id: spec.key,
    nome: NOME[spec.key],
    curto: CURTO[spec.key],
    noCelular: NO_CELULAR[spec.key],
    pct: pct(ritmo.used),
    usado: ritmo.used,
    ideal: ritmo.ideal === null ? null : Math.min(100, ritmo.ideal),
    tom: TOM[ritmo.state] ?? 'quieto',
    nota: notaDoRitmo(ritmo, agora),
  };
}

/**
 * "Fable 41%". Ainda valendo mas de mais de 45 min (a semana pode ter vindo depois, do app), diz de quando é,
 * para não parecer que os dois números são de agora.
 */
function limitePorModelo(usage, agora) {
  const modelos = (usage?.scoped ?? [])
    .filter((s) => Number.isFinite(s.usedPercentage) && !(s.resetsAt <= agora))
    .map((s) => ({ nome: s.label, pct: pct(s.usedPercentage), usado: s.usedPercentage }));
  if (!modelos.length) return null;
  const consultado = usage.scopedAt;
  const velho = Number.isFinite(consultado) && agora - consultado > MODELO_VELHO_MS;
  return { modelos, nota: velho ? `Consultado ${quando(consultado, agora)}.` : null };
}

/** De onde veio o número e depois de quanto tempo ele é avisado como velho. */
const ORIGEM = Object.freeze({
  cli: { texto: 'pelo /usage do claude', velhoDepois: 45 * 60_000 },
  statusline: { texto: 'pela status line de uma sessão aberta', velhoDepois: 30 * 60_000 },
  app: { texto: 'pelo app do Claude', velhoDepois: 3 * 60 * 60_000 },
});

function atualizadoHa(usage, agora) {
  const origem = ORIGEM[usage?.source] ?? ORIGEM.statusline;
  if (!Number.isFinite(usage?.updatedAt) || agora - usage.updatedAt <= origem.velhoDepois) return null;
  return `Atualizado há ${elapsed(usage.updatedAt, agora)}, ${origem.texto}.`;
}

/**
 * @param {object|null} usage o `usage` do snapshot (src/usage.js#view)
 * @param {number} agora hora do servidor, em ms
 */
export function cartaoDoUso(usage, agora) {
  const janelas = Object.values(WINDOWS)
    .filter((spec) => usage?.[spec.key])
    .map((spec) => janela(spec, usage[spec.key], agora));
  const aviso = avisoDoModelo(usage, agora);
  const porModelo = aviso ? null : limitePorModelo(usage, agora);
  return { visivel: janelas.length > 0, janelas, porModelo, aviso, atualizado: atualizadoHa(usage, agora) };
}
