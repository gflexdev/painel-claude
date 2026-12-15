// src/mesa-medicao.js
// A medição da Mesa (spec do PR 8, 3.4 e 3.11): uma fila, um repositório por vez, que roda o plugin jp pelo runner da
// Carga. A Fila sai do clone do Mac; as Sessões de passo e os rascunhos, de cada máquina com o clone. A última leitura
// boa de cada raia fica em memória e em <dir>/<id>.json, e o erro da última tentativa fica ao lado sem apagá-la.
import { mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  SCRIPT_DOS_PLUGINS, TEMPOS, candidatosDoInstalled, erroDoPlugin, escolherPlugin, leituraDaFila, loginDaSaida, nomesDaSaida,
  passosDaSaida, pipelineDaFicha, planoDaTrain, rascunhosDaSaida, registrosDaSaida, relatoriosDaSaida, scriptDaMesa, scriptDosNomes,
  versaoServe,
} from './mesa-plugin.js';
import { raiaPeloId } from './mesa-raias.js';
import { suaVez } from '../public/mesa.js';

const MIN = 60_000;
/** A Fila e o login a cada 20 min; Sessões de passo e rascunhos a cada 5; ao abrir a Mesa, a leitura com mais de 2. */
export const INTERVALOS = Object.freeze({ fila: 20 * MIN, passos: 5 * MIN, velha: 2 * MIN, plugin: 20 * MIN });
/** Os grupos da leitura na ordem das caixas, e o nome da caixa de cada um (o do endereço e do Aviso). */
const GRUPOS = ['revisar', 'publicarHml', 'validacao', 'publicarProd'];
const CAIXA = { revisar: 'revisar', publicarHml: 'staging', validacao: 'validacao', publicarProd: 'production' };
const AVISAM = ['revisar', 'publicarHml', 'publicarProd'];
/**
 * O plano da Train custa ~45 s do Dev-flow. Até 1 min ele vale como está; até 10 min a gaveta recebe o guardado na hora
 * e o plano se relê por trás; mais velho que isso, espera o novo.
 */
const TEMPO_DA_TRAIN = 60_000;
/** O motivo da Raia desatualizada com o Dev-flow fora (o cliente saiu com 3). */
const MOTIVO_FORA = 'o Dev-flow não respondeu';
const VELHO_DEMAIS = 10 * MIN;
/** Os estados do jp em que a Change espera o Pipeline (staging, production). */
const NO_PIPELINE = new Set(['5c', '7c']);
/** O Pipeline leva uns 10 min; parada há mais que isto, a leitura do Dev-flow pode estar velha. */
const PARADA_NO_PIPELINE = 15 * MIN;

const chaveDa = (l) => l.prod ?? l.hml;
const chavesDo = (leitura, grupo) => new Set((leitura?.grupos?.[grupo] ?? []).map(chaveDa));

/** A seta depois de cada caixa acende quando uma Change passou dela para a seguinte desde a leitura anterior. */
export function setas(anterior, nova) {
  return [0, 1, 2].map((i) => {
    const antes = chavesDo(anterior, GRUPOS[i]);
    return (nova.grupos[GRUPOS[i + 1]] ?? []).some((l) => antes.has(chaveDa(l)));
  });
}

/** O Aviso do Repositório vigiado: as Changes que entraram em Revisar, Staging ou Production; null sem nenhuma. */
export function avisoDaMesa(raia, anterior, nova) {
  const contagens = {};
  for (const grupo of AVISAM) {
    const antes = chavesDo(anterior, grupo);
    const entraram = (nova.grupos[grupo] ?? []).filter((l) => !antes.has(chaveDa(l))).length;
    if (entraram) contagens[CAIXA[grupo]] = entraram;
  }
  const caixas = Object.keys(contagens);
  if (!caixas.length) return null;
  return { status: 'mesa', name: `Mesa · ${raia.nome}`, project: raia.projeto, raia: raia.id, caixa: caixas[0], contagens };
}

/**
 * @param {{ raias: () => object[], maquinas: () => object[], run: Function, pastaExiste: (maquina, caminho) => Promise<boolean>,
 *   dir: string, agora?: () => number, jpDir?: string | null, onChange?: Function, onAviso?: Function, onError?: Function }} deps
 *   raias() são as de raiasDaMesa (src/mesa-raias.js); jpDir é o PAINEL_JP_DIR, o plugin do Mac no painel de teste.
 */
export function createMedicao(deps) {
  const { raias, maquinas, run, pastaExiste, dir, agora = Date.now, jpDir = null } = deps;
  const { onAviso = () => {}, onError = () => {} } = deps;
  let versao = 0;
  /** Cada mudança sobe a versão: o snapshot a leva, e a página só busca a Mesa quando ela muda. */
  const onChange = () => {
    versao += 1;
    (deps.onChange ?? (() => {}))();
  };
  const estados = new Map();
  const plugins = new Map();
  const logins = new Map();
  const fichas = new Map();
  const trens = new Map();
  const lendo = new Map();
  const bases = new Map();
  const relidas = new Map();
  const fila = [];
  let rodando = null;
  let corrente = Promise.resolve();
  let timer = null;

  const vazio = () => ({ leitura: null, erro: null, medindo: null, naFila: false, fora: false, semClone: [], passos: [], rascunhos: {}, registros: {}, filaEm: null, passosEm: null, passosLidosEm: null });
  const estadoDe = (id) => {
    if (!estados.has(id)) estados.set(id, vazio());
    return estados.get(id);
  };

  /**
   * O Dev-flow da raia respondeu ou não (saída 3, a Sincronia da Raia, spec 3.4): a última chamada a ele decide, seja
   * da medição, da conferência das Ações ou do pedido. Mudar sobe a versão, para a página reler.
   */
  const marcarFora = (e, fora) => {
    if (e.fora === fora) return;
    e.fora = fora;
    onChange();
  };

  mkdirSync(dir, { recursive: true, mode: 0o700 });
  for (const nome of readdirSync(dir).filter((n) => n.endsWith('.json'))) {
    try {
      const { id, leitura } = JSON.parse(readFileSync(join(dir, nome), 'utf8'));
      if (typeof id === 'string' && leitura) Object.assign(estadoDe(id), { leitura, filaEm: leitura.em });
    } catch (error) {
      onError(`a leitura guardada da Mesa em ${nome} não abriu`, error);
    }
  }

  function guardar(id, leitura) {
    const arquivo = join(dir, `${encodeURIComponent(id)}.json`);
    try {
      writeFileSync(`${arquivo}.tmp`, `${JSON.stringify({ id, leitura })}\n`, { mode: 0o600 });
      renameSync(`${arquivo}.tmp`, arquivo);
    } catch (error) {
      onError('falha ao guardar a leitura da Mesa', error);
    }
  }

  /**
   * O jp da máquina: a lista de plugins instalados e o plugin.json de cada um. O achado fica guardado por 20 min; a
   * falta, não: quem instala o jp e clica ↻ tem de vê-lo na hora.
   */
  async function localizar(maquina) {
    const visto = plugins.get(maquina.id);
    if (visto?.plugin && agora() - visto.em < INTERVALOS.plugin) return visto.plugin;
    let plugin = null;
    try {
      const candidatos = maquina.tipo === 'mac' && jpDir
        ? [{ installPath: jpDir, version: null }]
        : candidatosDoInstalled(await run(maquina, SCRIPT_DOS_PLUGINS, { timeout: TEMPOS.login }));
      if (candidatos.length) {
        const nomes = nomesDaSaida(await run(maquina, scriptDosNomes(candidatos.map((c) => c.installPath)), { timeout: TEMPOS.login }));
        plugin = escolherPlugin(candidatos, nomes);
      }
    } catch (error) {
      onError(`o plugin jp não foi lido em ${maquina.nome}`, error);
    }
    plugins.set(maquina.id, { plugin, em: agora() });
    return plugin;
  }

  async function faltaClone(raia, lista) {
    const falta = raia.clones.mac ? [] : [{ maquina: 'mac', caminho: null }];
    for (const m of lista) {
      const caminho = raia.clones[m.id];
      if (!caminho) continue;
      try {
        if (!(await pastaExiste(m.id, caminho))) falta.push({ maquina: m.id, caminho });
      } catch (error) {
        onError(`a pasta de ${raia.id} não foi conferida em ${m.nome}`, error, { raia: raia.id });
      }
    }
    return falta;
  }

  async function lerFila(raia, e, mac) {
    const plugin = await localizar(mac);
    if (!plugin || !versaoServe(plugin.versao)) {
      const texto = plugin ? `o jp ${plugin.versao} é velho para a Mesa, que pede a 0.49 ou mais nova` : 'o plugin jp não está no Mac';
      e.erro = { tipo: 'sem-plugin', texto, maquina: 'mac', em: agora() };
      return;
    }
    try {
      const script = scriptDaMesa('fila', { clone: raia.clones.mac, plugin: plugin.installPath });
      const nova = leituraDaFila(await run(mac, script, { timeout: TEMPOS.fila }), agora());
      const anterior = e.leitura;
      e.leitura = { ...nova, versao: plugin.versao, setas: setas(anterior, nova) };
      e.erro = null;
      e.fora = false;
      guardar(raia.id, e.leitura);
      const aviso = raia.vigiado && anterior ? avisoDaMesa(raia, anterior, nova) : null;
      if (aviso) onAviso(aviso);
    } catch (error) {
      e.erro = { ...erroDoPlugin(error), versao: plugin.versao, maquina: 'mac', em: agora() };
      e.fora = e.erro.tipo === 'fora';
    }
  }

  /**
   * Manda o Dev-flow reler as Changes que a Fila anterior deixou paradas no Pipeline, antes de ler a Fila: o Dev-flow
   * não relê sozinho quando outro push publica o que foi cancelado. Cada uma no máximo a cada 20 min (cota do GitHub).
   */
  async function relerParadas(raia, e) {
    const paradas = [...(e.leitura?.grupos.publicarHml ?? []), ...(e.leitura?.grupos.publicarProd ?? [])]
      .filter((l) => NO_PIPELINE.has(l.state) && l.prod && agora() - Date.parse(l.desde) >= PARADA_NO_PIPELINE);
    for (const l of paradas) {
      const chaveDaChange = `${raia.id}:${l.prod}`;
      if (agora() - (relidas.get(chaveDaChange) ?? -Infinity) < INTERVALOS.fila) continue;
      try {
        await noMac(raia, 'reler', { pr: l.prod });
      } catch (error) {
        onError(`o Dev-flow não releu o #${l.prod} de ${raia.id}`, error, { raia: raia.id });
        if (error.tipo !== 'recusa') return;
        continue;
      }
      relidas.set(chaveDaChange, agora());
      // O que estava guardado é de antes da releitura.
      fichas.delete(chaveDaChange);
      for (const ambiente of ['staging', 'production']) trens.delete(`${raia.id}:${ambiente}`);
    }
  }

  async function conferirLogin(m, plugin) {
    const visto = logins.get(m.id);
    if (visto && agora() - visto.em < INTERVALOS.fila) return;
    try {
      const saida = await run(m, scriptDaMesa('login', { plugin: plugin.installPath, vps: m.tipo !== 'mac' }), { timeout: TEMPOS.login });
      const { host, estado, login, validoAte } = loginDaSaida(saida);
      logins.set(m.id, { estado, login, validoAte, host, em: agora() });
    } catch (error) {
      logins.set(m.id, { estado: 'falha', login: null, validoAte: null, host: visto?.host ?? null, em: agora() });
      onError(`o login do Dev-flow não foi conferido em ${m.nome}`, error);
    }
  }

  /** O `machine` do Dev-flow é o hostname: vira a máquina do painel pelo host que o login de cada uma leu; sem par, fica o host. */
  const maquinaDoHost = (host) => [...logins].find(([, l]) => l.host && l.host === host)?.[0] ?? host;

  /**
   * As Sessões de passo do repositório, de todos, pelo Dev-flow: uma leitura só, no Mac (spec 3.3). Lança o erro do
   * plugin (com `tipo`); quem mede guarda a última boa.
   */
  async function passosDoDevflow(raia, e, mac, plugin) {
    let saida;
    try {
      saida = await run(mac, scriptDaMesa('passos', { clone: raia.clones.mac, plugin: plugin.installPath }), { timeout: TEMPOS.passos });
    } catch (error) {
      if (erroDoPlugin(error).tipo === 'fora') marcarFora(e, true);
      throw error;
    }
    marcarFora(e, false);
    e.passos = passosDaSaida(saida, e.leitura?.github ?? null).map((p) => ({ ...p, maquina: maquinaDoHost(p.host) }));
    // A última leitura boa dos passos (a medição ou a conferência): a regra da leitura velha olha ela.
    e.passosLidosEm = agora();
    return e.passos;
  }

  /** O que é de cada máquina: os rascunhos e o registro local das Sessões de passo. */
  async function lerDaMaquina(raia, e, m, plugin) {
    const onde = { clone: raia.clones[m.id], plugin: plugin.installPath, vps: m.tipo !== 'mac' };
    try {
      const saida = await run(m, scriptDaMesa('rascunhos', onde), { timeout: TEMPOS.rascunhos });
      const lista = rascunhosDaSaida(saida);
      // Os motivos só se há rascunho: a máquina sem nenhum não paga a segunda chamada.
      const textos = lista.length ? relatoriosDaSaida(await run(m, scriptDaMesa('relatorios', onde), { timeout: TEMPOS.relatorios }).catch(() => '')) : new Map();
      e.rascunhos[m.id] = lista.map((r) => ({ ...r, ...textos.get(r.pr), maquina: m.id }));
    } catch (error) {
      onError(`os rascunhos de ${raia.id} não vieram de ${m.nome}`, error, { raia: raia.id });
    }
    try {
      const saida = await run(m, scriptDaMesa('registros', onde), { timeout: TEMPOS.registros });
      e.registros[m.id] = registrosDaSaida(saida).map((r) => ({ ...r, maquina: m.id }));
    } catch (error) {
      onError(`o registro local de ${raia.id} não veio de ${m.nome}`, error, { raia: raia.id });
    }
  }

  /** A máquina e o jp dela para rodar um script no clone da raia; lança se a raia, o clone ou o jp faltam. */
  async function ondeRodar(id, maquinaId) {
    const raia = raiaPeloId(raias(), id);
    const m = maquinas().find((x) => x.id === maquinaId);
    if (!raia || !m || !raia.clones[m.id]) throw Object.assign(new Error('a raia não tem o clone nesta máquina'), { tipo: 'sem-clone' });
    const plugin = await localizar(m);
    if (!plugin) throw Object.assign(new Error(`o plugin jp não está ${m.id === 'mac' ? 'no' : 'na'} ${m.nome}`), { tipo: 'sem-plugin' });
    return { raia, m, onde: { clone: raia.clones[m.id], plugin: plugin.installPath, vps: m.tipo !== 'mac' } };
  }

  /** Roda uma chamada da Mesa no clone da raia naquela máquina; a falha volta com o `tipo` do erroDoPlugin. */
  async function rodar(id, maquinaId, chamada, extra = {}) {
    const { raia, m, onde } = await ondeRodar(id, maquinaId);
    try {
      // A nota (validar, reprovar) vai pelo stdin do script, nunca no texto do shell.
      const saida = await run(m, scriptDaMesa(chamada, { ...onde, ...extra }), { timeout: TEMPOS[chamada], input: extra.nota });
      // O events e o whoami falam com o Dev-flow: a resposta deles também diz que ele voltou.
      if (chamada === 'eventos' || chamada === 'login') marcarFora(estadoDe(raia.id), false);
      return saida;
    } catch (error) {
      const { tipo, texto } = erroDoPlugin(error);
      if (tipo === 'fora') marcarFora(estadoDe(raia.id), true);
      throw Object.assign(new Error(texto), { tipo });
    }
  }

  /** A Ficha de um PR: flow.sh --json no clone do Mac, guardada por 60 s. Lança um erro com o `tipo` do erroDoPlugin. */
  const falha = ({ tipo, texto }) => Object.assign(new Error(texto), { tipo });
  /** Roda uma chamada de leitura no clone do Mac da raia; os erros saem com o `tipo` que a rota traduz. */
  async function noMac(raia, chamada, extra) {
    const mac = maquinas().find((m) => m.tipo === 'mac');
    const plugin = await localizar(mac);
    if (!plugin) throw falha({ tipo: 'sem-plugin', texto: 'o plugin jp não está no Mac' });
    if (!versaoServe(plugin.versao)) throw falha({ tipo: 'sem-plugin', texto: `o jp ${plugin.versao} é velho para a Mesa, que pede a 0.49 ou mais nova` });
    try {
      return await run(mac, scriptDaMesa(chamada, { clone: raia.clones.mac, plugin: plugin.installPath, ...extra }), { timeout: TEMPOS[chamada] });
    } catch (error) {
      throw falha(erroDoPlugin(error));
    }
  }
  const raiaDoMac = (id) => {
    const raia = raiaPeloId(raias(), id);
    if (!raia?.clones.mac) throw falha({ tipo: 'sem-clone', texto: 'a raia não tem o clone no Mac' });
    return raia;
  };

  async function ficha(id, pr) {
    const raia = raiaDoMac(id);
    const chaveDaFicha = `${raia.id}#${pr}`;
    for (const [k, v] of fichas) if (agora() - v.em >= TEMPOS.ficha) fichas.delete(k);
    if (fichas.has(chaveDaFicha)) return fichas.get(chaveDaFicha).dados;
    const saida = await noMac(raia, 'ficha', { pr });
    let dados = null;
    try {
      dados = JSON.parse(saida);
    } catch { /* fica null: formato */ }
    if (!dados || typeof dados.state !== 'object' || !dados.state) throw falha(erroDoPlugin({ tipo: 'formato' }));
    fichas.set(chaveDaFicha, { em: agora(), dados });
    return dados;
  }

  /**
   * O plano da Train de um ambiente, com o Pipeline de cada Change em curso (da Ficha). Com `desde` (quando a Train
   * começou), guarda a ordem vista desde então: as que saíram do plano sem ir para a Espera são as que subiram.
   */
  /** Uma leitura do plano por vez para cada Train: quem chega no meio espera a mesma. */
  function lerTrain(raia, ambiente, chaveDaTrain) {
    if (lendo.has(chaveDaTrain)) return lendo.get(chaveDaTrain);
    const leitura = (async () => {
      const plano = planoDaTrain(await noMac(raia, 'train', { ambiente }));
      for (const p of plano.emCurso) {
        const pr = ambiente === 'staging' ? p.hml : p.prod;
        try {
          p.pipeline = pipelineDaFicha(await ficha(raia.id, p.prod), pr);
          // Ainda cancelada numa releitura bem depois do fim: nada publicou. Antes disso, o Pipeline do push que cancelou
          // ainda pode estar rodando.
          p.relido = (relidas.get(`${raia.id}:${p.prod}`) ?? 0) >= Math.max(0, ...p.pipeline.execucoes.map((x) => Date.parse(x.fim) || 0)) + PARADA_NO_PIPELINE;
        } catch {
          p.pipeline = null;
        }
      }
      trens.set(chaveDaTrain, { em: agora(), plano });
      return plano;
    })().finally(() => lendo.delete(chaveDaTrain));
    lendo.set(chaveDaTrain, leitura);
    return leitura;
  }

  async function train(id, ambiente, desde = null) {
    const raia = raiaDoMac(id);
    const chaveDaTrain = `${raia.id}:${ambiente}`;
    const guardado = trens.get(chaveDaTrain);
    const idade = guardado ? agora() - guardado.em : Infinity;
    let plano;
    if (idade < TEMPO_DA_TRAIN) plano = guardado.plano;
    else if (idade < VELHO_DEMAIS) {
      plano = guardado.plano;
      lerTrain(raia, ambiente, chaveDaTrain).catch(() => {});
    } else plano = await lerTrain(raia, ambiente, chaveDaTrain);
    // shortcut: a ordem vista fica na memória; o painel reiniciado no meio da Train conta só dali em diante.
    let base = desde == null ? null : bases.get(chaveDaTrain);
    if (desde != null && base?.desde !== desde) bases.set(chaveDaTrain, base = { desde, vistas: new Map() });
    for (const p of base ? [...plano.emCurso, ...plano.ordem] : []) if (!base.vistas.has(p.prod)) base.vistas.set(p.prod, p);
    const agoraNoPlano = new Set([...plano.emCurso, ...plano.ordem, ...plano.espera].map((p) => p.prod));
    const subiram = base ? [...base.vistas.values()].filter((p) => !agoraNoPlano.has(p.prod)) : [];
    return { ...plano, subiram };
  }

  /** 'tudo' confere os clones, lê a Fila e o login; 'passos' só as Sessões de passo e os rascunhos. */
  async function medir(id, tipo) {
    const raia = raiaPeloId(raias(), id);
    if (!raia) return;
    const e = estadoDe(raia.id);
    const lista = maquinas();
    if (tipo === 'tudo') {
      e.medindo = { desde: agora() };
      e.filaEm = agora();
      onChange();
      e.semClone = await faltaClone(raia, lista);
    }
    const comClone = lista.filter((m) => raia.clones[m.id] && !e.semClone.some((s) => s.maquina === m.id));
    const mac = comClone.find((m) => m.tipo === 'mac');
    if (tipo === 'tudo' && mac) {
      await relerParadas(raia, e);
      await lerFila(raia, e, mac);
    }
    for (const m of lista) {
      if (!comClone.includes(m)) {
        delete e.rascunhos[m.id];
        delete e.registros[m.id];
        continue;
      }
      const plugin = await localizar(m);
      if (!plugin) continue;
      // O login antes dos passos: o host que ele lê traduz o `machine` de cada Sessão de passo.
      if (tipo === 'tudo') await conferirLogin(m, plugin);
      await lerDaMaquina(raia, e, m, plugin);
    }
    const jpDoMac = mac && await localizar(mac);
    if (jpDoMac) {
      try {
        await passosDoDevflow(raia, e, mac, jpDoMac);
      } catch (error) {
        onError(`as Sessões de passo de ${raia.id} não vieram do Dev-flow`, error, { raia: raia.id });
      }
    } else e.passos = [];
    e.passosEm = agora();
  }

  async function girar() {
    while (fila.length) {
      rodando = fila.shift();
      const e = estadoDe(rodando.id);
      e.naFila = false;
      try {
        await medir(rodando.id, rodando.tipo);
      } catch (error) {
        onError('a medição da Mesa falhou', error);
      } finally {
        e.medindo = null;
        rodando = null;
        onChange();
      }
    }
  }

  /** Põe na fila; sem id, todas as raias. Quem já está na fila ou medindo não entra de novo. */
  function pedir(id = null, tipo = 'tudo') {
    const ids = id ? [raiaPeloId(raias(), id)?.id].filter(Boolean) : raias().map((r) => r.id);
    for (const i of ids) {
      // A que está medindo só entra de novo se ela mede os passos e o pedido é de tudo (o ↻ durante o tique de 5 min).
      if (rodando?.id === i && (rodando.tipo === 'tudo' || tipo !== 'tudo')) continue;
      const ja = fila.find((f) => f.id === i);
      if (ja) {
        if (tipo === 'tudo') ja.tipo = 'tudo';
        continue;
      }
      fila.push({ id: i, tipo });
      estadoDe(i).naFila = true;
    }
    if (!rodando && fila.length) corrente = girar();
    return ids.length;
  }

  /** O relógio da Medição automática: roda a cada minuto e pede o que venceu, só nas raias com a chave ligada. */
  function tique() {
    for (const r of raias().filter((x) => x.auto)) {
      const e = estadoDe(r.id);
      if (!e.filaEm || agora() - e.filaEm >= INTERVALOS.fila) pedir(r.id, 'tudo');
      else if (!e.passosEm || agora() - e.passosEm >= INTERVALOS.passos) pedir(r.id, 'passos');
    }
  }

  return {
    pedir,
    /** Algo fora da medição mudou a Mesa (uma Ação): sobe a versão, e a página relê. */
    mudou: onChange,
    tique,
    ficha,
    train,
    /** Ao abrir a Mesa: as raias sem leitura ou com a leitura de mais de 2 min. */
    pedirVelhas() {
      for (const r of raias()) {
        const { leitura } = estadoDe(r.id);
        if (!leitura || agora() - leitura.em > INTERVALOS.velha) pedir(r.id, 'tudo');
      }
    },
    ocioso: () => corrente,
    /**
     * As Sessões de passo do repositório lidas agora (o bloqueio de uma ação, spec 3.8). Lança com o `tipo` do
     * erroDoPlugin: 'fora' quando o Dev-flow não responde.
     */
    async passosAgora(id) {
      const { raia, m, onde } = await ondeRodar(id, 'mac');
      const e = estadoDe(raia.id);
      try {
        return await passosDoDevflow(raia, e, m, { installPath: onde.plugin });
      } catch (error) {
        const { tipo, texto } = erroDoPlugin(error);
        throw Object.assign(new Error(texto), { tipo });
      }
    },
    rodar,
    /** O `whoami` da máquina lido agora (a Ação de login): { estado, login, validoAte, host }, guardado para a Escolha. */
    async loginAgora(id, maquinaId) {
      const lido = loginDaSaida(await rodar(id, maquinaId, 'login'));
      logins.set(maquinaId, { ...lido, host: lido.host ?? logins.get(maquinaId)?.host ?? null, em: agora() });
      return lido;
    },
    iniciar() {
      timer ??= setInterval(tique, MIN);
      timer.unref?.();
    },
    parar() {
      clearInterval(timer);
      timer = null;
    },
    /** O estado de uma raia como o GET /api/mesa o entrega (as listas das máquinas juntas). */
    estado(id) {
      const { leitura, erro, medindo, naFila, fora, semClone, passos, passosEm, passosLidosEm, rascunhos, registros } = estadoDe(id);
      // A Sincronia da Raia (spec 3.4): "sincronizando…" só na leitura da Fila (o tique dos passos não pisca), e o
      // motivo da última falha; a idade da leitura, a página conta.
      const lendo = Boolean(medindo) || fila.some((f) => f.id === id && f.tipo === 'tudo');
      const motivo = fora || erro?.tipo === 'fora' ? MOTIVO_FORA : erro?.texto ?? null;
      return {
        // passosEm: o fim da última leitura das máquinas (rascunhos e passos); o corte das Ações recentes olha ele.
        leitura, erro, medindo, naFila, semClone, passos, passosEm, passosLidosEm, rascunhos: Object.values(rascunhos).flat(), registros: Object.values(registros).flat(),
        sincronia: { lidaEm: leitura?.em ?? null, lendo, motivo },
      };
    },
    logins: () => Object.fromEntries(logins),
    /** O carimbo do snapshot: a versão e os rascunhos prontos de todas as raias (o selo do menu). */
    resumo() {
      return { versao, suaVez: suaVez(raias().map((r) => ({ ...this.estado(r.id), id: r.id }))) };
    },
    /** O jp do Mac: { versao, serve }, null se não está lá, undefined se ainda não foi procurado. */
    /** O caminho do jp do Mac (os prompts do ▶ conferir vêm do flow-actions.mjs dele); null sem o plugin. */
    async caminhoDoJp() {
      const mac = maquinas().find((m) => m.tipo === 'mac');
      return (mac && (await localizar(mac))?.installPath) ?? null;
    },
    plugin() {
      const visto = plugins.get('mac');
      if (!visto) return undefined;
      return visto.plugin ? { versao: visto.plugin.versao, serve: versaoServe(visto.plugin.versao) } : null;
    },
  };
}
