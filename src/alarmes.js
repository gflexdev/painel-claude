// src/alarmes.js
// As regras de alarme (spec-auditoria, 2): regras no código, sem token, rodadas no tique de 1 min das Ações da Mesa.
// Cada problema é um alarme no banco, aberto enquanto a regra vale e fechado quando deixa de valer. Avisa na abertura e
// no fechamento, nada no meio, e só enquanto há Ação em andamento; fora disso (só Divergência, ou nada), só o log. A tela de
// Auditoria (#138) lê pelo GET /api/auditoria/alarmes; o Checkup (#139) assina o aoAbrirAlarme.
import { sendJson } from './http.js';
import { passoDaAcao, passoSemSinal } from './acoes-conferencia.js';
import { chave } from './projetos.js';

const MIN = 60_000;
/** O nome de cada regra, que vai ao Aviso. */
export const REGRAS_DE_ALARME = Object.freeze({
  leitura_velha: 'Leitura velha',
  maquina_muda: 'Máquina muda',
  passo_sem_sinal: 'Passo sem sinal',
  sessao_caida: 'Sessão caída',
});
/** Leitura velha: a Fila da Raia com mais de 45 min, ou os passos com mais de 15. Máquina muda: 5 min sem responder. */
export const LIMITES_DO_ALARME = Object.freeze({ fila: 45 * MIN, passos: 15 * MIN, muda: 5 * MIN });
/** O campo do log que leva o alvo de cada regra (o passo não tem campo: vai no texto). */
const CAMPO_DO_ALVO = Object.freeze({ leitura_velha: 'raia', maquina_muda: 'maquina', sessao_caida: 'sessao' });
const EM_CURSO = new Set(['registrada', 'aguardando', 'executando', 'confirmando']);
/** As Ações em andamento (de registrada a confirmando): a Divergência fica de fora, ela espera o dono. */
export const emAndamento = (acoes) => acoes.filter((a) => EM_CURSO.has(a.estado));
/** Os fechados que a leitura devolve: as últimas 24 h, no máximo 50. */
const RECENTES_MS = 24 * 60 * MIN;
const MAX_RECENTES = 50;
const minutos = (ms) => Math.floor(ms / MIN);

/**
 * Os problemas de agora, um por regra e alvo: [{ regra, alvo, rotulo, detalhe }]. Puro: recebe o que cada regra olha.
 * @param {{ agora: number, desde: number, raias: Array<{ id, projeto, repositorio, auto }>, estadoDaRaia: (id) => object,
 *   maquinas: Array<{ id, nome, lidoEm, erro }>, acoes: object[], sessoesDaAcao: (id) => object[], situacao: (id) => string|null }} fontes
 *   `desde` é quando o painel subiu: o que nunca foi lido conta a idade a partir dele.
 */
export function problemasDeAgora({ agora, desde, raias, estadoDaRaia, maquinas, acoes, sessoesDaAcao, situacao }) {
  const problemas = new Map();
  const abrir = (p) => problemas.set(`${p.regra}\n${p.alvo}`, p);
  const raiaDa = (a) => raias.find((r) => chave(r.projeto) === chave(a.projeto) && chave(r.repositorio) === chave(a.repositorio)) ?? null;
  // Só as Raias com a Medição automática: as outras só são lidas quando alguém pede.
  for (const r of raias.filter((x) => x.auto)) {
    const e = estadoDaRaia(r.id);
    const fila = agora - (e.leitura?.em ?? desde);
    const passos = agora - (e.passosLidosEm ?? desde);
    const velhas = [
      fila > LIMITES_DO_ALARME.fila && `a Fila lida há ${minutos(fila)} min`,
      passos > LIMITES_DO_ALARME.passos && `os passos lidos há ${minutos(passos)} min`,
    ].filter(Boolean);
    if (velhas.length) abrir({ regra: 'leitura_velha', alvo: r.id, rotulo: r.id, detalhe: `${r.id}: ${velhas.join(', ')}` });
  }
  for (const m of maquinas) {
    const muda = agora - (m.lidoEm ?? desde);
    if (muda >= LIMITES_DO_ALARME.muda) {
      abrir({ regra: 'maquina_muda', alvo: m.id, rotulo: m.nome, detalhe: `${m.nome} sem responder há ${minutos(muda)} min${m.erro ? `: ${m.erro}` : ''}` });
    }
  }
  for (const a of acoes) {
    const raia = raiaDa(a);
    const p = raia ? passoDaAcao(a, estadoDaRaia(raia.id).passos) : null;
    if (p?.semSinal) abrir({ regra: 'passo_sem_sinal', alvo: p.id, rotulo: a.titulo, detalhe: `${passoSemSinal(p)} (${a.titulo}, ${a.estado})` });
    if (!EM_CURSO.has(a.estado)) continue;
    for (const s of sessoesDaAcao(a.id)) {
      if (situacao(s.id) === 'error') abrir({ regra: 'sessao_caida', alvo: s.id, rotulo: a.titulo, detalhe: `a sessão de ${a.titulo} saiu com erro (${a.estado})` });
    }
  }
  return [...problemas.values()];
}

/** O Aviso do alarme: só a regra e o nome do alvo (aparece na tela bloqueada; o detalhe pode trazer texto do Dev-flow). */
const avisoDo = (alarme, fechou) => ({ status: 'alarme', name: REGRAS_DE_ALARME[alarme.regra], alvo: alarme.rotulo, alarmeId: alarme.id, fechou });

/**
 * @param {{ banco: object, fontes: () => object, avisar: (aviso: object) => void, registrar?: Function, agora?: () => number,
 *   onError?: Function }} deps `fontes()` dá o que problemasDeAgora recebe, menos agora, desde, acoes e sessoesDaAcao (do banco).
 */
export function createAlarmes({ banco, fontes, avisar, registrar = () => {}, agora = Date.now, onError = () => {} }) {
  const desde = agora();
  const ganchos = new Set();

  const logar = (alarme, evento, msg) => registrar({
    nivel: evento === 'alarme.abriu' ? 'aviso' : 'info', evento, msg, porque: alarme.detalhe,
    ...(CAMPO_DO_ALVO[alarme.regra] && { [CAMPO_DO_ALVO[alarme.regra]]: alarme.alvo }),
  });

  /** Abre o que passou a valer e fecha o que deixou de valer. */
  function tique() {
    const acoes = banco.acoesEmCurso();
    // A trava do Aviso (spec-auditoria, 2): sem Ação em andamento (só Divergência, ou nada), o alarme fica no banco e no log.
    const avisa = emAndamento(acoes).length > 0;
    const agoraMs = agora();
    const problemas = problemasDeAgora({ ...fontes(), agora: agoraMs, desde, acoes, sessoesDaAcao: banco.sessoesDaAcao });
    const abertos = banco.alarmesAbertos();
    const vale = new Set(problemas.map((p) => `${p.regra}\n${p.alvo}`));
    for (const alarme of abertos.filter((x) => !vale.has(`${x.regra}\n${x.alvo}`))) {
      banco.fecharAlarme(alarme.id, agoraMs);
      logar(alarme, 'alarme.fechou', `${REGRAS_DE_ALARME[alarme.regra]} fechou: ${alarme.rotulo}`);
      if (alarme.avisado) avisar(avisoDo(alarme, true));
    }
    const jaAbertos = new Set(abertos.map((x) => `${x.regra}\n${x.alvo}`));
    for (const p of problemas.filter((x) => !jaAbertos.has(`${x.regra}\n${x.alvo}`))) {
      const alarme = banco.abrirAlarme({ ...p, abertoEm: agoraMs, avisado: avisa });
      logar(alarme, 'alarme.abriu', `${REGRAS_DE_ALARME[alarme.regra]}: ${alarme.rotulo}`);
      if (avisa) avisar(avisoDo(alarme, false));
      for (const gancho of ganchos) {
        Promise.resolve().then(() => gancho(alarme)).catch((erro) => onError('o gancho do alarme aberto', erro));
      }
    }
  }

  return {
    tique,
    /** Assina a abertura de alarme (o Checkup, #139): recebe o alarme gravado. Devolve a função que desassina. */
    aoAbrirAlarme(fn) {
      ganchos.add(fn);
      return () => ganchos.delete(fn);
    },
    /** Os abertos e os fechados nas últimas 24 h (a tela de Auditoria, #138). */
    lista: () => ({ abertos: banco.alarmesAbertos(), recentes: banco.alarmesFechados(agora() - RECENTES_MS, MAX_RECENTES) }),
  };
}

export const ROTA_DOS_ALARMES = '/api/auditoria/alarmes';

/** GET /api/auditoria/alarmes → { abertos, recentes }, com o token do painel. */
export function createAlarmesRoutes({ alarmes, hasToken }) {
  return {
    handle(req, res, url) {
      if (url.pathname !== ROTA_DOS_ALARMES) return false;
      req.resume();
      if (req.method !== 'GET') sendJson(res, 405, { success: false, error: 'método não permitido' });
      else if (!hasToken(req, url)) sendJson(res, 401, { success: false, error: 'token inválido' });
      else if (!alarmes) sendJson(res, 200, { abertos: [], recentes: [] });
      else sendJson(res, 200, alarmes.lista());
      return true;
    },
  };
}
