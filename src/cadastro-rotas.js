// src/cadastro-rotas.js
// O que o formulário de projeto pergunta às máquinas (spec do PR 6, 3.4):
//   GET /api/cadastro/maquinas                                     as máquinas da escolha: [{ id, nome }]
//   GET /api/cadastro/pastas?maquina=<id>&q=<texto>               até 20 sugestões de pasta, com o projeto dono
//   GET /api/cadastro/repositorios?maquina=<id>&caminho=<caminho>  { existe, repositorio, repositorios } ou { erro }
// Pedem o token no cabeçalho e o Ajuste Abrir sessões: devolvem caminhos das máquinas. O `q` nunca entra num script;
// o caminho só entra validado (caminhoValido) e entre aspas. No Mac, tudo pelo fs, sem shell.
import { existsSync } from 'node:fs';
import { readdir, readFile, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import {
  SCRIPT_DO_CLAUDE_JSON, caminhoValido, normalizar, pastaDaSaida, pastaUtil, pastasDoClaudeJson, scriptDaPasta,
} from './cadastro.js';
import { sendJson } from './http.js';
import { aspas } from './remoto.js';

export const MAX_SUGESTOES = 20;
export const TEMPO_LIMITE_MS = 8000;
/** As chaves do ~/.claude.json de cada máquina: a rota não roda um ssh a cada tecla. */
export const CACHE_DO_CLAUDE_JSON_MS = 5 * 60_000;
const OFF = 'desligado nos Ajustes';
const SEM_PASTA = Object.freeze({ existe: false, repositorio: false, repositorios: [] });

/** As leituras do Mac, pelo fs. As subpastas escondidas ficam de fora, como no glob do script das VPS. */
export const lerDoMac = Object.freeze({
  claudeJson: () => readFile(join(homedir(), '.claude.json'), 'utf8'),
  async pasta(caminho) {
    const info = await stat(caminho).catch(() => null);
    if (!info?.isDirectory()) return SEM_PASTA;
    const filhas = await readdir(caminho, { withFileTypes: true });
    return {
      existe: true,
      repositorio: existsSync(join(caminho, '.git')),
      repositorios: filhas.filter((d) => !d.name.startsWith('.') && existsSync(join(caminho, d.name, '.git')))
        .map((d) => d.name).sort((a, b) => a.localeCompare(b)),
    };
  },
});

/**
 * @param {object} deps banco (src/banco.js, ou null), cadastro() (a cópia em memória), run (o runner da Carga),
 *   maquinas() (as da escolha, com o Mac: { id, nome, tipo, ssh? }), lerLocal (lerDoMac; trocado nos testes), isOn(chave),
 *   hasToken(req, url), log(linha) e agora()
 */
export function createCadastroRoutes({ banco, cadastro, run, maquinas, lerLocal = lerDoMac, isOn, hasToken, log = () => {}, agora = Date.now }) {
  const erro = (res, status, texto) => sendJson(res, status, { success: false, error: texto });
  /** id da máquina → { em, pastas } */
  const doClaudeJson = new Map();

  /** As pastas do ~/.claude.json da máquina; falha (ssh ou leitura) dá [] e vai ao log só com o motivo. */
  async function pastasDoClaude(maquina) {
    const guardado = doClaudeJson.get(maquina.id);
    if (guardado && agora() - guardado.em < CACHE_DO_CLAUDE_JSON_MS) return guardado.pastas;
    try {
      const conteudo = maquina.tipo === 'mac'
        ? await lerLocal.claudeJson()
        : await run(maquina, SCRIPT_DO_CLAUDE_JSON, { timeout: TEMPO_LIMITE_MS });
      const pastas = pastasDoClaudeJson(conteudo);
      doClaudeJson.set(maquina.id, { em: agora(), pastas });
      return pastas;
    } catch (error) {
      // A falha não fica guardada: a VPS que voltou responde na próxima pergunta.
      log(`pastas do ~/.claude.json da ${maquina.id} não lidas: ${error.message}`);
      return [];
    }
  }

  async function sugestoes(res, maquina, url) {
    const q = (url.searchParams.get('q') ?? '').trim().normalize('NFC').toLowerCase();
    const vistas = (banco?.pastasVistas() ?? []).filter((p) => p.maquina === maquina.id).map((p) => pastaUtil(p.caminho));
    const todas = [...new Set([...vistas, ...(await pastasDoClaude(maquina))])].filter((c) => c && c.toLowerCase().includes(q));
    const dono = (caminho) => cadastro().find((p) => p.pastas[maquina.id] === caminho)?.nome ?? null;
    return sendJson(res, 200, {
      success: true,
      data: { sugestoes: todas.slice(0, MAX_SUGESTOES).map((caminho) => ({ caminho, projeto: dono(caminho) })) },
    });
  }

  /** { existe, repositorio, repositorios } da pasta (já validada) na máquina; lança se a VPS não respondeu. */
  const lerPasta = async (maquina, caminho) => (maquina.tipo === 'mac'
    ? lerLocal.pasta(caminho)
    : pastaDaSaida(await run(maquina, scriptDaPasta(caminho, aspas), { timeout: TEMPO_LIMITE_MS })));

  async function repositorios(res, maquina, url) {
    const bruto = url.searchParams.get('caminho') ?? '';
    if (!caminhoValido(bruto)) return erro(res, 400, 'caminho inválido (absoluto, sem .. e sem caracteres especiais)');
    const caminho = normalizar(bruto);
    try {
      const data = await lerPasta(maquina, caminho);
      return sendJson(res, 200, { success: true, data });
    } catch (error) {
      log(`pasta não lida na ${maquina.id}: ${error.message}`);
      return sendJson(res, 200, { success: true, data: { erro: `não consegui falar com a ${maquina.id} agora` } });
    }
  }

  const lista = (res) => sendJson(res, 200, { success: true, data: { maquinas: maquinas().map(({ id, nome }) => ({ id, nome })) } });

  return {
    /** Devolve false quando o caminho não é destas rotas. */
    async handle(req, res, url) {
      const rota = { '/api/cadastro/pastas': sugestoes, '/api/cadastro/repositorios': repositorios }[url.pathname];
      const daLista = url.pathname === '/api/cadastro/maquinas';
      if ((!rota && !daLista) || req.method !== 'GET') return false;
      const maquina = maquinas().find((m) => m.id === url.searchParams.get('maquina'));
      if (!hasToken(req, url)) erro(res, 401, 'token inválido');
      else if (!isOn('launch')) erro(res, 403, OFF);
      else if (daLista) lista(res);
      else if (!maquina) erro(res, 400, 'escolha uma máquina da lista');
      else await rota(res, maquina, url);
      return true;
    },
    /**
     * A pasta cadastrada existe na máquina? Para a Nova demanda, que só abre na pasta que existe (o cadastro aceita a
     * pasta antes do clone). Lança se a máquina não respondeu.
     */
    async pastaExiste(maquinaId, caminho) {
      const maquina = maquinas().find((m) => m.id === maquinaId);
      if (!maquina) throw new Error(`a máquina ${maquinaId} não está na lista`);
      return (await lerPasta(maquina, caminho)).existe;
    },
  };
}
