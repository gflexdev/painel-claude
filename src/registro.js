// src/registro.js
// O log para máquina (spec-auditoria, seção 1): uma linha JSON por acontecimento que muda algo ou falha, em
// <DATA_DIR>/log/AAAA-MM-DD.jsonl, um arquivo por dia (do relógio local), guardado 14 dias. O Checkup e a Auditoria
// leem pelo lerLog. O servidor.log do launchd fica com a partida e o que escapar.
import { appendFileSync, mkdirSync, readdirSync, readFileSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';

export const NIVEIS_DO_LOG = Object.freeze(['info', 'aviso', 'erro']);
export const DIAS_GUARDADOS = 14;
/** O erro que segue repetindo vira uma linha com `vezes` a cada 10 min, não uma por tique. */
export const JANELA_DA_REPETICAO_MS = 10 * 60_000;
const CAMPOS = ['raia', 'acao', 'sessao', 'maquina', 'porque', 'ms', 'erro', 'vezes', 'gatilho', 'situacao', 'achados', 'tokens',
  'regra', 'origem', 'recomendada', 'escolhida'];
const ARQUIVO = /^(\d{4}-\d{2}-\d{2})\.jsonl$/;
const MAX_ERRO = 1000;
const DIA_MS = 86_400_000;

const doisDigitos = (n) => String(n).padStart(2, '0');
/** O dia local, no nome do arquivo. */
const diaDe = (ms) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${doisDigitos(d.getMonth() + 1)}-${doisDigitos(d.getDate())}`;
};
const msDe = (quando) => (quando instanceof Date ? quando.getTime() : typeof quando === 'string' ? Date.parse(quando) : quando);

/** O texto do erro: o stderr que o runner guardou (o "Timeout, server … not responding" do ssh) ou a mensagem. */
export function textoDoErro(erro) {
  if (erro == null) return undefined;
  const mensagem = String(erro.message ?? erro).trim();
  const stderr = typeof erro.stderr === 'string' ? erro.stderr.trim() : '';
  // O runner já põe o fim do stderr na mensagem; o "demorou demais" (timeout) não está nele e vai na frente.
  const junto = (t) => t.replace(/\s+/g, ' ');
  const texto = !stderr || junto(stderr).includes(junto(mensagem)) ? stderr || mensagem : `${mensagem}: ${stderr}`;
  return texto.length > MAX_ERRO ? `…${texto.slice(-MAX_ERRO)}` : texto;
}

/**
 * @param {{ dir: string, agora?: () => number, falhou?: (erro: Error) => void }} deps `falhou` recebe o erro de
 *   escrita (disco cheio, pasta sem permissão): o log não derruba o painel.
 */
export function createRegistro({ dir, agora = Date.now, falhou = () => {} }) {
  let diaAberto = null;
  /** Por fonte (evento e contexto): o último conteúdo escrito e quantas vezes ele repetiu desde então. */
  const repetidas = new Map();

  function abrirDia(dia) {
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    diaAberto = dia;
    const limite = diaDe(agora() - DIAS_GUARDADOS * DIA_MS);
    for (const nome of readdirSync(dir)) {
      const m = ARQUIVO.exec(nome);
      if (m && m[1] <= limite) unlinkSync(join(dir, nome));
    }
  }

  function escrever(linha) {
    try {
      const dia = diaDe(Date.parse(linha.em));
      if (dia !== diaAberto) abrirDia(dia);
      appendFileSync(join(dir, `${dia}.jsonl`), `${JSON.stringify(linha)}\n`, { mode: 0o600 });
    } catch (erro) {
      falhou(erro);
    }
  }

  function soltarRepeticao(r) {
    if (!r.vezes) return;
    escrever({ ...r.ultima, vezes: r.vezes });
    r.vezes = 0;
    r.escritaEm = Date.parse(r.ultima.em);
  }

  /**
   * Grava um acontecimento: { nivel, evento, msg, raia?, acao?, sessao?, maquina?, porque?, ms?, erro? } (e, na
   * `checkup.rodou`, gatilho, situacao, achados e tokens; na `divergencia.investigada`, regra, origem, recomendada e
   * escolhida). `erro` pode
   * ser o Error (vira o texto do stderr ou a mensagem). Aviso e erro iguais ao último da mesma fonte só contam.
   */
  function registrar({ nivel = 'info', evento, msg, ...resto }) {
    const linha = { em: new Date(agora()).toISOString(), nivel: NIVEIS_DO_LOG.includes(nivel) ? nivel : 'info', evento: evento || 'painel', msg: String(msg ?? '') };
    for (const campo of CAMPOS) {
      const valor = campo === 'erro' ? textoDoErro(resto.erro) : resto[campo];
      if (valor != null && valor !== '') linha[campo] = valor;
    }
    if (linha.nivel === 'info') {
      // A Máquina que voltou fecha a contagem das falhas dela antes: a linha da volta vem depois delas.
      if (linha.evento === 'maquina.voltou') repetidas.forEach((r) => { if (r.ultima.maquina === linha.maquina) soltarRepeticao(r); });
      return escrever(linha);
    }
    const fonte = JSON.stringify([linha.evento, linha.raia, linha.acao, linha.sessao, linha.maquina]);
    const conteudo = JSON.stringify([linha.nivel, linha.msg, linha.porque, linha.erro]);
    const antes = repetidas.get(fonte);
    if (antes?.conteudo === conteudo) {
      antes.vezes += 1;
      antes.ultima = linha;
      if (Date.parse(linha.em) - antes.escritaEm >= JANELA_DA_REPETICAO_MS) soltarRepeticao(antes);
      return undefined;
    }
    if (antes) soltarRepeticao(antes);
    escrever(linha);
    repetidas.set(fonte, { conteudo, vezes: 0, ultima: linha, escritaEm: Date.parse(linha.em) });
    // shortcut: a fonte sem repetição pendente sai só quando passam de 500; um mapa por tempo, se um dia pesar.
    if (repetidas.size > 500) for (const [k, r] of repetidas) if (!r.vezes) repetidas.delete(k);
    return undefined;
  }

  /** Escreve as contagens que faltam (no desligar do painel). */
  const fechar = () => repetidas.forEach(soltarRepeticao);

  return { registrar, fechar, lerLog: (filtros) => lerLog({ ...filtros, dir }) };
}

/**
 * As linhas do log, na ordem em que foram escritas. Filtros opcionais: desde e ate (Date, ISO ou ms, inclusivos),
 * raia, acao, evento e nivel (iguais). Linha que não é JSON (arquivo cortado no meio) fica de fora.
 * @param {{ dir: string, desde?: Date|string|number, ate?: Date|string|number, raia?: string, acao?: string,
 *   evento?: string, nivel?: string }} filtros
 */
export function lerLog({ dir, desde, ate, raia, acao, evento, nivel } = {}) {
  const de = desde == null ? -Infinity : msDe(desde);
  const a = ate == null ? Infinity : msDe(ate);
  // Um dia de folga nos nomes: o arquivo é do dia local e o `em`, UTC.
  const primeiro = Number.isFinite(de) ? diaDe(de - DIA_MS) : '';
  const ultimo = Number.isFinite(a) ? diaDe(a + DIA_MS) : '9999';
  let nomes;
  try {
    nomes = readdirSync(dir).filter((n) => ARQUIVO.test(n) && n.slice(0, 10) >= primeiro && n.slice(0, 10) <= ultimo).sort();
  } catch (erro) {
    if (erro.code === 'ENOENT') return [];
    throw erro;
  }
  const iguais = { raia, acao, evento, nivel };
  return nomes.flatMap((nome) => readFileSync(join(dir, nome), 'utf8').split('\n').flatMap((texto) => {
    if (!texto) return [];
    try {
      const linha = JSON.parse(texto);
      const em = Date.parse(linha.em);
      if (em < de || em > a) return [];
      return Object.entries(iguais).every(([k, v]) => v == null || linha[k] === v) ? [linha] : [];
    } catch {
      return [];
    }
  }));
}
