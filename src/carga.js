// Carga das Máquinas (ADR 0003): lê sempre o Mac a cada 10 s e cada VPS a cada 30 s, guarda a última hora para os
// gráficos e, só quando alguém abre o modal, lê o que pesa e o que dá para limpar. Uma Máquina que falha ou fica
// muito tempo sem leitura vale "sem leitura", nunca normal. O sistema e o chip são lidos uma vez a cada conexão que
// sobe (a primeira leitura boa depois de uma que falhou); se essa leitura falhar, a linha some e a Carga nem nota.
import {
  LINUX_BASE, LINUX_DETAIL, LINUX_LIMPAR, LINUX_SISTEMA, MAC_BASE, MAC_DETAIL, MAC_LIMPAR, MAC_REMOTO_LIMPAR, MAC_SISTEMA, parseCleanup, parseContainers,
  parseLinuxBase, parseLinuxSistema, parseMacBase, parseMacSistema, parseProcesses, sections,
} from './carga-ler.js';
import { avaliar, medidaPior, pior, SEM_LEITURA } from './carga-nivel.js';
import { agrupar, limpezasDisponiveis } from './carga-acoes.js';
import { MAC_ID } from './config.js';

export const INTERVALO_MS = Object.freeze({ mac: 10_000, linux: 30_000, 'mac-remoto': 30_000 });
const HISTORICO_MS = 60 * 60 * 1000;
/** Sem leitura nova por três rodadas seguidas: a Máquina passa a "sem leitura". */
const VELHA_APOS = 3;
const DETALHE_VALE_MS = 8_000;
/** O que dá para limpar muda devagar e é caro de medir. */
const LIMPEZA_VALE_MS = 10 * 60 * 1000;
const LEITURA_TIMEOUT_MS = 20_000;
const SISTEMA_TIMEOUT_MS = 20_000;
const DETALHE_TIMEOUT_MS = 30_000;
const LIMPEZA_TIMEOUT_MS = 180_000;
/** O modal mostra 5; manda mais para ele manter no lugar as linhas que já mostrava. */
const TOP = 15;

/**
 * O Mac do painel e as Máquinas remotas da lista `maquinas`, na ordem do medidor. `tipo`: `mac` (o do painel, lido
 * aqui), `linux` (uma VPS) ou `mac-remoto` (um Mac pelo ssh, ADR 0011). O nome do Mac do painel é o `nomeLocal`.
 */
export function listaDeMaquinas(maquinas, nomeLocal = 'Mac') {
  return [
    { id: MAC_ID, nome: nomeLocal, tipo: 'mac' },
    ...maquinas.map((m) => ({ id: m.nome, nome: m.nome, tipo: m.so === 'darwin' ? 'mac-remoto' : 'linux', ssh: m.ssh })),
  ];
}

/** macOS: o Mac do painel ou um Mac remoto (os scripts e as leituras são os mesmos). */
const ehMac = (maquina) => maquina.tipo !== 'linux';

const curto = (error) => String(error?.message ?? error).split('\n').filter(Boolean).slice(-1)[0]?.slice(0, 200) ?? 'falhou';

/**
 * @param {{ maquinas: Array<{id,nome,tipo,ssh?}>, run: (maquina, script, opts) => Promise<string>,
 *   now?: () => number, ownUid?: number, selfPid?: number, onError?: Function, registrar?: Function, aoLer?: (id) => void }} deps
 *   `registrar` grava no log (src/registro.js) a Máquina que parou de responder e a que voltou; `aoLer` ouve cada leitura
 *   boa (o motor refaz nela a limpeza das Sobras, ADR 0015)
 */
export function createCarga({ maquinas, run, now = Date.now, ownUid = process.getuid?.() ?? -1, selfPid = process.pid, onError = () => {}, registrar = () => {}, aoLer = () => {} }) {
  const estado = new Map(maquinas.map((m) => [m.id, {
    leitura: null, lidoEm: null, erro: null, historico: [], lendo: false, detalhe: null, detalhando: null, limpeza: null, limpando: null,
    conectada: false, sistema: null, lendoSistema: null,
  }]));
  const timers = [];

  /** Sistema e chip: não mudam com a conexão aberta. Falhar só apaga a linha (nada de "desconhecido"). */
  function lerSistema(maquina) {
    const st = estado.get(maquina.id);
    const mac = ehMac(maquina);
    st.lendoSistema = run(maquina, mac ? MAC_SISTEMA : LINUX_SISTEMA, { timeout: SISTEMA_TIMEOUT_MS })
      .then((out) => { st.sistema = mac ? parseMacSistema(out) : parseLinuxSistema(out); })
      .catch((error) => {
        st.sistema = null;
        onError(`sistema ${maquina.nome}`, error);
      })
      .finally(() => { st.lendoSistema = null; });
  }

  async function ler(maquina) {
    const st = estado.get(maquina.id);
    if (st.lendo) return;
    st.lendo = true;
    try {
      const out = await run(maquina, ehMac(maquina) ? MAC_BASE : LINUX_BASE, { timeout: LEITURA_TIMEOUT_MS });
      const leitura = avaliar(ehMac(maquina) ? parseMacBase(out) : parseLinuxBase(out));
      const at = now();
      st.leitura = leitura;
      st.lidoEm = at;
      if (st.erro !== null) registrar({ evento: 'maquina.voltou', maquina: maquina.id, msg: `${maquina.nome} voltou a responder`, porque: st.erro });
      st.erro = null;
      st.historico = [...st.historico.filter((p) => at - p.at < HISTORICO_MS),
        { at, cpu: leitura.medidas.cpu.ratio, mem: leitura.medidas.mem.freePct }];
      if (!st.conectada) {
        st.conectada = true;
        lerSistema(maquina);
      }
      aoLer(maquina.id);
    } catch (error) {
      // O Mac dormiu no meio: a máquina não parou, a próxima leitura conta (o log fica com a linha do sono).
      if (error?.dormiu) return onError(`carga ${maquina.nome}`, error);
      if (st.erro === null) registrar({ nivel: 'aviso', evento: 'maquina.muda', maquina: maquina.id, msg: `${maquina.nome} parou de responder`, erro: error });
      if (st.erro !== curto(error)) onError(`carga ${maquina.nome}`, error);
      st.erro = curto(error);
      st.conectada = false;
    } finally {
      st.lendo = false;
    }
  }

  /** Resumo de uma Máquina: o que o medidor e as linhas fechadas do modal mostram. */
  function resumo(maquina) {
    const st = estado.get(maquina.id);
    const velha = !st.lidoEm || now() - st.lidoEm > VELHA_APOS * INTERVALO_MS[maquina.tipo];
    const nivel = velha || !st.leitura ? SEM_LEITURA : st.leitura.nivel;
    return {
      id: maquina.id,
      nome: maquina.nome,
      tipo: maquina.tipo,
      nivel,
      lidoEm: st.lidoEm,
      erro: velha ? (st.erro ?? (st.lidoEm ? 'parou de responder' : 'lendo pela primeira vez')) : null,
      sistema: st.sistema?.sistema ?? null,
      chip: st.sistema?.chip ?? null,
      medidas: st.leitura?.medidas ?? null,
      puxou: st.leitura && nivel !== SEM_LEITURA ? medidaPior(st.leitura.medidas) : null,
      intervaloMs: INTERVALO_MS[maquina.tipo],
    };
  }

  async function lerDetalhe(maquina) {
    const out = await run(maquina, ehMac(maquina) ? MAC_DETAIL : LINUX_DETAIL, { timeout: DETALHE_TIMEOUT_MS });
    const parts = sections(out);
    return {
      em: now(),
      grupos: agrupar(parseProcesses(parts.ps ?? []), { tipo: maquina.tipo, ownUid, selfPid }),
      containers: parseContainers(parts.containers ?? []).sort((a, b) => b.cpu - a.cpu || b.memBytes - a.memBytes),
    };
  }

  /** Mede o que dá para limpar, em segundo plano; quem pediu não espera. */
  function medirLimpeza(maquina) {
    const st = estado.get(maquina.id);
    if (st.limpando || (st.limpeza && now() - st.limpeza.em < LIMPEZA_VALE_MS)) return;
    const script = { mac: MAC_LIMPAR, linux: LINUX_LIMPAR, 'mac-remoto': MAC_REMOTO_LIMPAR }[maquina.tipo];
    st.limpando = run(maquina, script, { timeout: LIMPEZA_TIMEOUT_MS })
      .then((out) => {
        const cleanup = parseCleanup(out.split('\n'));
        st.limpeza = { em: now(), root: cleanup.root, limpezas: limpezasDisponiveis(maquina.tipo, cleanup) };
      })
      .catch((error) => onError(`limpeza ${maquina.nome}`, error))
      .finally(() => { st.limpando = null; });
  }

  /** Detalhe (lido há pouco ou agora): o que pesa, o que dá para limpar e o histórico. */
  async function detalhe(id) {
    const maquina = maquinas.find((m) => m.id === id);
    if (!maquina) return null;
    const st = estado.get(id);
    medirLimpeza(maquina);
    if (!st.detalhe || now() - st.detalhe.em > DETALHE_VALE_MS) {
      st.detalhando ??= lerDetalhe(maquina)
        .then((d) => { st.detalhe = d; return d; })
        .finally(() => { st.detalhando = null; });
      try {
        await st.detalhando;
      } catch (error) {
        return { ...resumo(maquina), historico: st.historico.map(({ at, cpu, mem }) => [at, cpu, mem]), pesa: null, limpezas: st.limpeza?.limpezas ?? null, erroDetalhe: curto(error) };
      }
    }
    const d = st.detalhe;
    return {
      ...resumo(maquina),
      historico: st.historico.map(({ at, cpu, mem }) => [at, cpu, mem]),
      detalheEm: d.em,
      pesa: {
        grupos: d.grupos.slice(0, TOP).map(({ pids: _pids, ...g }) => g),
        containers: d.containers.slice(0, TOP),
        totalContainers: d.containers.length,
      },
      // null = ainda medindo (a primeira medida do Docker passa de um minuto).
      limpezas: st.limpeza?.limpezas ?? null,
      limpezasEm: st.limpeza?.em ?? null,
    };
  }

  return {
    maquinas,
    view() {
      const lista = maquinas.map(resumo);
      const p = pior(lista);
      return { maquinas: lista, pior: p ? { id: p.id, nivel: p.nivel } : null };
    },
    detalhe,
    /** O último detalhe lido (as ações só valem para o que estava nele). */
    ultimoDetalhe: (id) => estado.get(id)?.detalhe ?? null,
    /** As últimas limpezas medidas (limpar só vale para o que estava nelas). */
    ultimaLimpeza: (id) => estado.get(id)?.limpeza ?? null,
    /** Depois de uma ação, a próxima leitura do detalhe é nova; depois de limpar, a medida da limpeza também. */
    esquecerDetalhe(id, { limpeza = false } = {}) {
      const st = estado.get(id);
      if (!st) return;
      st.detalhe = null;
      if (limpeza) st.limpeza = null;
    },
    /** Espera a leitura do sistema em curso, se houver (para os testes). */
    esperarSistema: (id) => estado.get(id)?.lendoSistema ?? Promise.resolve(),
    lerAgora: (id) => {
      const maquina = maquinas.find((m) => m.id === id);
      return maquina ? ler(maquina) : Promise.resolve();
    },
    start() {
      maquinas.forEach((m) => {
        ler(m);
        timers.push(setInterval(() => ler(m), INTERVALO_MS[m.tipo]).unref());
      });
    },
    stop() {
      timers.splice(0).forEach(clearInterval);
    },
  };
}
