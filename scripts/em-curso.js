// O que um reinício do painel derruba: as sessões do motor com processo (src/motor.js). O claude delas é filho do
// painel (no Mac pelo SDK, na VPS pelo ssh) e morre junto; a pergunta ou permissão que estava na tela chega ao
// Claude como negada (src/permissao-motor.js, SEM_RESPOSTA) e o turno em andamento para. O instalar.sh pergunta
// antes de reinstalar se esta lista não vier vazia.
//   node scripts/em-curso.js     uma linha por sessão em risco; nada se o painel não responde
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { CONFIG_FILE } from '../src/config.js';

const TEMPO_MS = 3000;

/** Sessões do motor vivas com pedido na tela ou turno em andamento → linhas para o aviso. */
export function emCurso(sessions = []) {
  return sessions
    .filter((s) => s.motor && !s.desligada && (s.permission || s.status === 'working' || s.status === 'waiting'))
    .map((s) => {
      const onde = s.machine ? ` (${s.machine})` : '';
      const oQue = s.permission
        ? `${s.permission.kind === 'question' ? 'pergunta' : 'pedido'} esperando você: ${s.permission.tool ?? s.permission.toolName}`
        : 'trabalhando';
      return `${s.name ?? s.id}${onde}: ${oQue}`;
    });
}

async function main() {
  let config;
  try {
    config = JSON.parse(readFileSync(CONFIG_FILE, 'utf8'));
  } catch {
    return; // painel nunca instalado
  }
  const porta = Number(process.env.PAINEL_PORT || config.port || 7777);
  try {
    const resposta = await fetch(`http://127.0.0.1:${porta}/api/sessions`, {
      headers: { authorization: `Bearer ${config.token}` },
      signal: AbortSignal.timeout(TEMPO_MS),
    });
    if (!resposta.ok) return;
    const { data } = await resposta.json();
    emCurso(data?.sessions).forEach((linha) => process.stdout.write(`${linha}\n`));
  } catch {
    // painel parado: nada a perder
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) await main();
