// Fecha e apaga sessões em segundo plano pelo comando oficial do Claude Code:
//   claude stop <id>   para (a conversa fica guardada)
//   claude rm <id>     apaga a sessão e o worktree dela
// Sempre por execFile, sem shell. Nunca manda sinal a processo nenhum: sessões interativas (app, terminal) não
// são fechadas pelo painel. Abrir sessão é do motor (src/motor.js), pelo Agent SDK.
import { execFile } from 'node:child_process';
import { delimiter, dirname } from 'node:path';

const RUN_TIMEOUT_MS = 45_000;
const JOB_ID = /^[0-9a-z]{4,40}$/i;

/** Roda o claude sem shell e com o stdin fechado. O PATH ganha a pasta do node e a do claude (o launchd não as tem). */
function runClaude(bin, args, { cwd, timeout }) {
  const path = [dirname(process.execPath), dirname(bin), process.env.PATH ?? '/usr/bin:/bin'].join(delimiter);
  return new Promise((resolve, reject) => {
    const child = execFile(bin, args, { cwd, timeout, maxBuffer: 4 * 1024 * 1024, env: { ...process.env, PATH: path } }, (error, stdout, stderr) => {
      if (!error) return resolve({ stdout, stderr });
      const detail = String(stderr || stdout || error.message).trim().split('\n').slice(-3).join(' ').slice(0, 300);
      return reject(new Error(error.killed ? 'o claude demorou demais para responder' : detail));
    });
    child.stdin?.end();
  });
}

/**
 * @param {{ bin: string|null, run?: Function }} options
 * `run(bin, args, { cwd, timeout })` devolve { stdout, stderr } ou rejeita; trocado nos testes.
 */
export function createControl({ bin, run = runClaude }) {
  const needBin = () => {
    if (!bin) throw new Error('não achei o comando claude neste Mac; rode o instalador de novo num terminal em que `claude` funcione');
    return bin;
  };
  const needJob = (jobId) => {
    if (typeof jobId !== 'string' || !JOB_ID.test(jobId)) throw new Error('id de sessão em segundo plano inválido');
    return jobId;
  };

  return {
    available: () => Boolean(bin),
    /** Para uma sessão de segundo plano pelo comando oficial. */
    stopJob: (jobId) => run(needBin(), ['stop', needJob(jobId)], { timeout: RUN_TIMEOUT_MS }),
    /** Apaga uma sessão de segundo plano e o worktree dela. */
    removeJob: (jobId) => run(needBin(), ['rm', needJob(jobId)], { timeout: RUN_TIMEOUT_MS }),
  };
}
