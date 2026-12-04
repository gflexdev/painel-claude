// Contas e textos da Carga das Máquinas, sem DOM (testados em test/carga-front.test.js).

const NBSP = ' ';
export const NIVEL_PALAVRA = Object.freeze({ normal: 'normal', alta: 'alta', critica: 'crítica', 'sem-leitura': 'sem leitura' });

const decimal = (value, digits) => value.toLocaleString('pt-BR', { minimumFractionDigits: digits, maximumFractionDigits: digits });

/** 13_000_000_000 → "13 GB"; 7_400_000_000 → "7,4 GB"; 37_000_000 → "37 MB". */
export function bytes(value) {
  if (value === null || value === undefined || !Number.isFinite(value)) return '?';
  const units = [['TB', 1e12], ['GB', 1e9], ['MB', 1e6], ['kB', 1e3]];
  const [unit, size] = units.find(([, s]) => value >= s) ?? ['B', 1];
  const n = value / size;
  return `${decimal(n, n < 10 && unit !== 'B' ? 1 : 0)}${NBSP}${unit}`;
}

/** 3.84 → "3,8×". */
export const vezes = (ratio) => `${decimal(ratio, ratio < 10 ? 1 : 0)}×`;

/** Percentual de um núcleo (o jeito do `ps`): 104.8 → "105%". */
export const pct = (value) => `${Math.round(value)}%`;

/** Texto curto do que puxou a Máquina, para o medidor do topo. */
export function textoDoMedidor(maquina) {
  if (!maquina) return '';
  if (maquina.nivel === 'sem-leitura') return '?';
  const m = maquina.medidas;
  if (maquina.puxou === 'mem') return m.mem.pressure ? 'memória' : `mem. ${m.mem.freePct}%`;
  if (maquina.puxou === 'disco') return `disco ${bytes(m.disco.freeBytes)}`;
  return vezes(m.cpu.ratio);
}

/** Altura da barra de uma Máquina no medidor (px), de 4 a 16. */
export function alturaDaBarra(maquina) {
  if (maquina.nivel === 'critica' || maquina.nivel === 'sem-leitura') return 16;
  if (maquina.nivel === 'alta') return 11;
  const ratio = maquina.medidas?.cpu.ratio ?? 0;
  return Math.round(4 + (Math.min(ratio, 1.5) / 1.5) * 4);
}

/**
 * O que o medidor do topo mostra, a partir de `GET /api/carga`: a pior Máquina (quem escolhe é o servidor; sem
 * leitura pesa como alta, mas uma alta de verdade ganha dela) e uma barra por Máquina. Só "normal" fica quieto
 * (só as barras); sem leitura, alta e crítica mostram o nome e o número ao lado. Sem Máquina, null.
 */
export function medidorDe(resumo) {
  const maquinas = resumo?.maquinas ?? [];
  if (!maquinas.length) return null;
  const pior = maquinas.find((m) => m.id === resumo.pior?.id) ?? maquinas[0];
  const quieto = pior.nivel === 'normal';
  return {
    nivel: pior.nivel,
    quieto,
    nome: pior.nome,
    texto: textoDoMedidor(pior),
    rotulo: quieto ? 'Carga das máquinas: tudo normal' : `Carga das máquinas: ${pior.nome} ${NIVEL_PALAVRA[pior.nivel]}`,
    titulo: maquinas.map((m) => `${m.nome}: ${NIVEL_PALAVRA[m.nivel]}`).join('\n'),
    barras: maquinas.map((m) => ({ id: m.id, nivel: m.nivel, altura: alturaDaBarra(m) })),
  };
}

/** "há 4 s", "há 3 min". */
export function ha(at, now) {
  if (!at) return 'nunca';
  const s = Math.max(0, Math.round((now - at) / 1000));
  if (s < 60) return `há ${s} s`;
  const min = Math.round(s / 60);
  return min < 60 ? `há ${min} min` : `há ${Math.round(min / 60)} h`;
}

/** Linha de baixo da memória: pressão do macOS ou swap. */
export function memNota(mem) {
  if (mem.pressure) return `pressão do macOS: ${{ normal: 'normal', aviso: 'aviso', critico: 'crítica' }[mem.pressure]}`;
  if (!mem.swap) return 'sem swap';
  return `swap ${bytes(mem.swap.usedBytes)} de ${bytes(mem.swap.totalBytes)}`;
}

/** Subtítulo da Máquina: modelo, núcleos e memória (Mac) ou núcleos e containers (VPS). */
export function subtitulo(maquina) {
  const m = maquina.medidas;
  if (!m) return '';
  const nucleos = `${m.cpu.cores} núcleos`;
  // A memória do Mac vem em potência de 2 (17 179 869 184 bytes = 16 GB, como a Apple escreve).
  if (maquina.tipo === 'mac') return [m.model ?? 'Mac', nucleos, m.mem.totalBytes && `${Math.round(m.mem.totalBytes / 2 ** 30)} GB`].filter(Boolean).join(' · ');
  return [nucleos, m.containers !== null && m.containers !== undefined ? `${m.containers} containers` : null].filter(Boolean).join(' · ');
}

/**
 * Histórico [[at, cpu, mem]] → pontos "x,y" de um SVG largura × altura na última hora.
 * `campo` 1 = processador (escala até o maior valor, no mínimo 3,5×), 2 = memória livre (0 a 100%).
 */
export function pontos(historico, campo, { now, largura = 160, altura = 28, janelaMs = 3_600_000 } = {}) {
  const validos = (historico ?? []).filter((p) => Number.isFinite(p[campo]));
  if (validos.length < 2) return { linha: '', limite: null };
  const teto = campo === 1 ? Math.max(3.5, ...validos.map((p) => p[campo])) : 100;
  const y = (v) => Math.round((altura - 2 - (v / teto) * (altura - 4)) * 10) / 10;
  const x = (at) => Math.round(Math.max(0, largura - ((now - at) / janelaMs) * largura) * 10) / 10;
  return {
    linha: validos.map((p) => `${x(p[0])},${y(p[campo])}`).join(' '),
    limite: campo === 1 ? y(1.5) : y(15),
  };
}

/**
 * Mantém as linhas que a lista já mostrava (enquanto o modal está aberto) para nada fugir do dedo: quem estava e
 * continua na leitura fica no mesmo lugar; as vagas são preenchidas por quem mais pesa. `itens` vem do servidor
 * do que mais pesa para o que menos. Devolve as `limite` linhas e a ordem para a próxima vez.
 */
export function ordemFixa(itens, chave, ordemAnterior = [], limite = 5) {
  const porChave = new Map(itens.map((item) => [chave(item), item]));
  const ficam = ordemAnterior.filter((k) => porChave.has(k)).slice(0, limite);
  const novos = itens.filter((item) => !ficam.includes(chave(item))).slice(0, limite - ficam.length);
  const mostrados = [...ficam.map((k) => porChave.get(k)), ...novos];
  return { itens: mostrados, ordem: mostrados.map(chave) };
}
