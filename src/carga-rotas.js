// Rotas da Carga e o jeito de rodar os scripts (ADR 0003).
//   GET  /api/carga              resumo de todas as Máquinas (o medidor do topo)
//   GET  /api/carga/<id>         detalhe de uma Máquina (o que pesa, o que dá para limpar, a última hora)
//   POST /api/carga/<id>/acao    { acao: 'limpar' | 'encerrar' | 'reiniciar', alvo }, só com "Agir nas máquinas"
// Ver é livre (com o token); agir pede o token no cabeçalho e o ajuste ligado. Uma ação por Máquina de cada vez.
import { execFile } from 'node:child_process';
import { mkdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { encerrarGrupo, scriptDaLimpeza, scriptDoReinicio } from './carga-acoes.js';
import { MAC_PS, parseProcesses, scriptPath } from './carga-ler.js';
import { readBody, sendJson } from './http.js';
import { noSh, noShDoMac } from './remoto.js';
import { dormiu } from './sono.js';

const MAX_BODY = 4 * 1024;
const LIMPAR_TIMEOUT_MS = 180_000;
const REINICIAR_TIMEOUT_MS = 60_000;
const ROTA = /^\/api\/carga(?:\/([\w][\w.-]{0,39})(\/acao)?)?$/;
const OFF = 'Agir nas máquinas está desligado nos Ajustes';

/** O socket do ssh tem limite de ~104 caracteres (o %C tem 40): pasta comprida demais vai para /tmp, só do usuário. */
const MAX_SOCKET_DIR = 60;
function socketDir(wanted) {
  if (wanted.length <= MAX_SOCKET_DIR) return wanted;
  const fallback = `/tmp/painel-claude-ssh-${process.getuid?.() ?? 'x'}`;
  mkdirSync(fallback, { recursive: true, mode: 0o700 });
  if ((statSync(fallback).mode & 0o077) !== 0 || statSync(fallback).uid !== process.getuid?.()) {
    throw new Error(`a pasta ${fallback} não é só sua; apague-a e reinicie o painel`);
  }
  return fallback;
}

/**
 * Roda um script fixo: no Mac por /bin/sh, numa Máquina remota pelo ssh com uma conexão que fica aberta (ControlMaster);
 * numa remota, pelo /bin/sh de lá (src/remoto.js, noSh e noShDoMac): o shell de login pode ser o zsh.
 * Endereço, usuário e chave vêm do ~/.ssh/config; ClearAllForwardings evita brigar com os túneis do alias.
 */
export function createRunner({ controlDir: wanted, agora = Date.now }) {
  const controlDir = socketDir(wanted);
  mkdirSync(controlDir, { recursive: true, mode: 0o700 });
  const nodeDir = dirname(process.execPath);
  /**
   * O erro leva a máquina e quanto demorou: o log (src/registro.js) faz dele a linha `leitura.falhou`. A que levou bem
   * mais que o próprio tempo limite pegou o Mac dormindo (src/sono.js): leva `dormiu`, e não é falha da máquina.
   */
  const exec = (maquina, bin, args, timeout, input) => new Promise((resolve, reject) => {
    const inicio = agora();
    const child = execFile(bin, args, { timeout, maxBuffer: 4 * 1024 * 1024 }, (error, stdout, stderr) => {
      if (!error) return resolve(stdout);
      const detail = String(stderr || error.message).trim().split('\n').slice(-2).join(' ').slice(0, 300);
      // A Mesa lê o código (o cliente do Dev-flow diz 1 recusa, 3 fora do ar) e o stderr inteiro (login vencido).
      const ms = agora() - inicio;
      const sono = dormiu(ms, timeout);
      const mensagem = sono ? 'o Mac dormiu durante a leitura' : error.killed ? 'demorou demais para responder' : detail || 'falhou';
      return reject(Object.assign(new Error(mensagem), {
        codigo: typeof error.code === 'number' ? error.code : null,
        stderr: String(stderr ?? ''),
        maquina: maquina.id,
        ms,
        ...(sono && { dormiu: true }),
      }));
    });
    // O script que sai sem ler o stdin daria EPIPE: o erro de escrita não derruba o painel, a saída diz o resto.
    child.stdin?.on('error', () => {});
    child.stdin?.end(input);
  });
  /** `input` vai para o stdin do script (no ssh, do comando remoto): o dado que não pode entrar no texto do shell. */
  return (maquina, script, { timeout, input }) => {
    if (maquina.tipo === 'mac') return exec(maquina, '/bin/sh', ['-c', `${scriptPath(nodeDir)}\n${script}`], timeout, input);
    return exec(maquina, 'ssh', [
      '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=8', '-o', 'ClearAllForwardings=yes',
      '-o', 'ControlMaster=auto', '-o', `ControlPath=${join(controlDir, '%C')}`, '-o', 'ControlPersist=120',
      '-o', 'ServerAliveInterval=15', '-o', 'ServerAliveCountMax=2',
      '--', maquina.ssh, maquina.tipo === 'mac-remoto' ? noShDoMac(script) : noSh(script),
    ], timeout, input);
  };
}

async function readJson(req) {
  try {
    const body = JSON.parse((await readBody(req, MAX_BODY)) || '{}');
    return body && typeof body === 'object' && !Array.isArray(body) ? body : null;
  } catch (error) {
    if (error.status) throw error;
    return null;
  }
}

const fail = (status, message) => Object.assign(new Error(message), { status });

/**
 * @param {{ carga: object, run: Function, isOn: () => boolean, hasToken: Function, log: Function, sobras?: () => object[],
 *   ownUid?: number, selfPid?: number, kill?: Function, sleep?: Function }} deps `sobras`: as do banco (src/banco.js), que o
 *   resumo de cada Máquina mostra (#246)
 */
export function createCargaRoutes({
  carga, run, isOn, hasToken, log, sobras = () => [], ownUid = process.getuid?.() ?? -1, selfPid = process.pid, kill = process.kill.bind(process), sleep,
}) {
  const ocupadas = new Set();

  /** O resumo com as Sobras de Demandas de cada Máquina. */
  function resumoComSobras() {
    const todas = sobras();
    const view = carga.view();
    return {
      ...view,
      maquinas: view.maquinas.map((m) => ({
        ...m,
        sobras: todas.filter((s) => s.maquina === m.id).map((s) => ({
          sessaoId: s.sessaoId, demandaId: s.demandaId, titulo: s.titulo, worktree: s.worktree, limpeza: s.limpeza ?? 'limpando',
          motivo: s.limpezaMotivo, em: s.limpezaEm,
        })),
      })),
    };
  }

  const livreDe = (id) => carga.view().maquinas.find((m) => m.id === id)?.medidas?.disco?.freeBytes ?? null;

  async function limpar(maquina, alvo) {
    const script = scriptDaLimpeza(alvo, carga.ultimaLimpeza(maquina.id));
    if (!script) throw fail(409, 'essa limpeza não estava na última leitura; abra a Máquina de novo');
    const antes = livreDe(maquina.id);
    await run(maquina, script, { timeout: LIMPAR_TIMEOUT_MS });
    await carga.lerAgora(maquina.id);
    const depois = livreDe(maquina.id);
    return { liberouBytes: antes !== null && depois !== null ? Math.max(0, depois - antes) : null };
  }

  async function reiniciar(maquina, alvo) {
    if (maquina.tipo !== 'linux') throw fail(400, 'num Mac o painel não reinicia containers');
    const script = scriptDoReinicio(alvo, carga.ultimoDetalhe(maquina.id));
    if (!script) throw fail(409, 'esse container não estava na última leitura; abra a Máquina de novo');
    await run(maquina, script, { timeout: REINICIAR_TIMEOUT_MS });
    return { container: alvo };
  }

  async function encerrar(maquina, alvo) {
    if (maquina.tipo !== 'mac') throw fail(400, 'o painel só encerra processos no próprio Mac');
    const grupo = carga.ultimoDetalhe(maquina.id)?.grupos.find((g) => g.id === alvo);
    if (!grupo) throw fail(409, 'esse processo não estava na última leitura; abra a Máquina de novo');
    if (!grupo.podeEncerrar) throw fail(403, 'esse processo não é encerrado pelo painel');
    const lerProcessos = async () => parseProcesses((await run(maquina, MAC_PS, { timeout: 20_000 })).split('\n'));
    return encerrarGrupo({ alvo, lerProcessos, kill, ownUid, selfPid, sleep });
  }

  const ACOES = Object.freeze({ limpar, reiniciar, encerrar });

  async function handleAcao(req, res, id) {
    if (!isOn()) {
      req.resume();
      return sendJson(res, 403, { success: false, error: OFF });
    }
    const maquina = carga.maquinas.find((m) => m.id === id);
    if (!maquina) {
      req.resume();
      return sendJson(res, 404, { success: false, error: 'máquina não encontrada' });
    }
    const body = await readJson(req);
    const acao = Object.hasOwn(ACOES, body?.acao ?? '') ? body.acao : null;
    if (!acao || typeof body.alvo !== 'string' || body.alvo.length > 200) {
      return sendJson(res, 400, { success: false, error: 'ação inválida' });
    }
    if (ocupadas.has(id)) return sendJson(res, 409, { success: false, error: 'já tem uma ação rodando nesta máquina' });
    ocupadas.add(id);
    const alvo = JSON.stringify(body.alvo.slice(0, 80));
    try {
      const data = await ACOES[acao](maquina, body.alvo);
      log(`carga: ${acao} ${alvo} em ${maquina.nome} pelo painel`);
      carga.esquecerDetalhe(id, { limpeza: acao === 'limpar' });
      return sendJson(res, 200, { success: true, data: { acao, alvo: body.alvo, ...data } });
    } catch (error) {
      log(`carga: ${acao} ${alvo} em ${maquina.nome} falhou: ${error.message}`);
      // Recusado antes de rodar (status), a leitura continua valendo; o comando falhou no meio, ela não vale mais.
      if (!error.status) carga.esquecerDetalhe(id, { limpeza: acao === 'limpar' });
      return sendJson(res, error.status ?? 502, { success: false, error: error.message });
    } finally {
      ocupadas.delete(id);
    }
  }

  return {
    /** true = a rota era daqui (já respondida). */
    async handle(req, res, url) {
      const match = url.pathname.match(ROTA);
      if (!match) return false;
      const [, id, acao] = match;
      const isGet = req.method === 'GET' && !acao;
      const isPost = req.method === 'POST' && id && acao;
      if (!isGet && !isPost) {
        req.resume();
        sendJson(res, 405, { success: false, error: 'método não permitido' });
        return true;
      }
      if (!hasToken(req, url)) {
        req.resume();
        sendJson(res, 401, { success: false, error: 'token inválido' });
        return true;
      }
      if (isPost) {
        await handleAcao(req, res, id);
        return true;
      }
      if (!id) {
        sendJson(res, 200, { success: true, data: { ...resumoComSobras(), acoes: isOn() } });
        return true;
      }
      const data = await carga.detalhe(id);
      if (!data) sendJson(res, 404, { success: false, error: 'máquina não encontrada' });
      else sendJson(res, 200, { success: true, data: { ...data, acoes: isOn() } });
      return true;
    },
  };
}
