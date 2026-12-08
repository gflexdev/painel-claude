// src/comandos.js
// Os comandos e skills de uma pasta, para o autocomplete (spec do PR 5, 4.1). `listar` abre o claude na máquina e na
// pasta, pede `supportedCommands()` e fecha, sem mandar mensagem (sem tokens e sem transcript) e sem hooks. A lista
// fica 10 min em cache por (máquina, pasta), com uma busca por chave de cada vez. `normalizar` é pura.
import { randomUUID } from 'node:crypto';
import { dirname } from 'node:path';
import { spawn } from 'node:child_process';
import { ambienteDoMotor } from './ambiente.js';
import { DISCOVER_EVERY_MS } from './discover.js';
import { comLimite, criarFila } from './motor.js';
import { criarSpawnRemoto } from './remoto.js';

/** Os nativos do Claude Code que a lista mostra; um nativo novo fica fora até entrar aqui. */
export const NATIVOS_LIBERADOS = Object.freeze(['compact', 'context', 'usage', 'init', 'security-review', 'recap']);
export const MAX_DESCRICAO = 300;
export const LIMITE_LISTAR_MS = 15_000;
export const VALIDADE_MS = 10 * 60_000;
const GRUPO = Object.freeze({ skill: 0, plugin: 1, nativo: 2 });

const texto = (valor) => (typeof valor === 'string' ? valor.trim() : '');
const cortar = (valor) => (valor.length > MAX_DESCRICAO ? `${valor.slice(0, MAX_DESCRICAO - 1)}…` : valor);

function origemDe(comando) {
  if (comando.builtin === true) return 'nativo';
  const [plugin, resto] = comando.name.split(':');
  return resto ? `plugin ${plugin}` : 'skill';
}

/**
 * A lista do SDK (SlashCommand[]) → [{ nome, descricao, dica, origem }], na ordem skill, plugin, nativo e por nome.
 * Tira os nomes com espaço (prompts de MCP) e os nativos fora de NATIVOS_LIBERADOS; com `nativos: false`, todos.
 */
export function normalizar(lista, { nativos = true } = {}) {
  return (Array.isArray(lista) ? lista : [])
    .filter((comando) => typeof comando?.name === 'string' && comando.name !== '' && !/\s/.test(comando.name))
    .filter((comando) => comando.builtin !== true || (nativos && NATIVOS_LIBERADOS.includes(comando.name)))
    .map((comando) => ({ nome: comando.name, descricao: cortar(texto(comando.description)), dica: texto(comando.argumentHint), origem: origemDe(comando) }))
    .sort((a, b) => GRUPO[a.origem.split(' ')[0]] - GRUPO[b.origem.split(' ')[0]] || a.nome.localeCompare(b.nome));
}

/**
 * @param {object} deps query (do SDK), claudePath, pastaLocal (o cwd do query nas VPSs), maquinaPorId(id) (a Máquina
 *   da Carga, com `ssh`; null no Mac) e, opcionais, spawnar, agora(), log(linha), gerarId(), limiteMs e esperaDescoberta
 * @returns {{ listar: (alvo: { maquina: string, pasta: string }) => Promise<object[]>, normalizar: typeof normalizar,
 *   listando: (id: string) => boolean }}
 */
export function createComandos(deps) {
  const { query, claudePath, pastaLocal, maquinaPorId, spawnar = spawn, agora = Date.now, log = () => {} } = deps;
  const { gerarId = randomUUID, limiteMs = LIMITE_LISTAR_MS, esperaDescoberta = 2 * DISCOVER_EVERY_MS } = deps;
  /** chave → { lista, ate } e chave → a busca em andamento. */
  const cache = new Map();
  const buscando = new Map();
  /** Os sessionIds das listagens: a descoberta não os adota (um `claude agents` pode ter fotografado o processo). */
  const ids = new Set();

  async function abrirELer({ maquina, pasta }) {
    const remota = maquinaPorId(maquina);
    const id = gerarId();
    ids.add(id);
    const fila = criarFila();
    let q = null;
    try {
      q = query({
        prompt: fila,
        options: {
          pathToClaudeCodeExecutable: claudePath,
          cwd: remota ? pastaLocal : pasta,
          ...(remota && { spawnClaudeCodeProcess: criarSpawnRemoto({ maquina: remota, pasta, base: process.env, spawnar }) }),
          env: ambienteDoMotor(process.env, { pastas: [dirname(process.execPath), dirname(claudePath)] }),
          settings: { disableAllHooks: true },
          sessionId: id,
        },
      });
      const lista = await comLimite(q.supportedCommands(), limiteMs);
      if (!lista) throw new Error('tempo esgotado');
      return lista;
    } finally {
      fila.fechar();
      q?.close();
      setTimeout(() => ids.delete(id), esperaDescoberta).unref?.();
    }
  }

  function listar({ maquina, pasta }) {
    const chave = `${maquina}\u0000${pasta}`;
    const guardada = cache.get(chave);
    if (guardada && guardada.ate > agora()) return Promise.resolve(guardada.lista);
    if (!buscando.has(chave)) {
      const busca = abrirELer({ maquina, pasta })
        .then((lista) => {
          cache.set(chave, { lista, ate: agora() + VALIDADE_MS });
          return lista;
        })
        .catch((erro) => {
          log(`comandos de ${pasta} (${maquina}): ${erro.message}`);
          throw erro;
        })
        .finally(() => buscando.delete(chave));
      buscando.set(chave, busca);
    }
    return buscando.get(chave);
  }

  return { listar, normalizar, listando: (id) => ids.has(id) };
}
