// Contas e textos da Carga das Máquinas, sem DOM (testados em test/carga-front.test.js).

const NBSP = ' ';
export const NIVEL_PALAVRA = Object.freeze({ normal: 'normal', alta: 'alta', critica: 'crítica', 'sem-leitura': 'sem leitura' });

const decimal = (value, digits) => value.toLocaleString('pt-BR', { minimumFractionDigits: digits, maximumFractionDigits: digits });

/** 13_000_000_000 → "13 GB"; 7_400_000_000 → "7,4 GB"; 2_000_000_000 → "2 GB"; 37_000_000 → "37 MB". */
export function bytes(value) {
  if (value === null || value === undefined || !Number.isFinite(value)) return '?';
  const units = [['TB', 1e12], ['GB', 1e9], ['MB', 1e6], ['kB', 1e3]];
  const [unit, size] = units.find(([, s]) => value >= s) ?? ['B', 1];
  const n = value / size;
  return `${decimal(n, n < 10 && unit !== 'B' ? 1 : 0).replace(/,0$/, '')}${NBSP}${unit}`;
}

/** Partes de um texto separadas por vírgula, como o canvas escreve ("4 núcleos, 8 containers"). Vazias saem. */
const comVirgulas = (partes) => partes.filter(Boolean).join(', ');
const maiuscula = (texto) => texto.charAt(0).toUpperCase() + texto.slice(1);
/** A memória do Mac vem em potência de 2 (17 179 869 184 bytes = 16 GB, como a Apple escreve). */
const GB_DA_APPLE = 2 ** 30 / 1e9;
const bytesDaMemoria = (valor, tipo) => bytes(tipo === 'mac' || tipo === 'mac-remoto' ? valor / GB_DA_APPLE : valor);
const PRESSAO = Object.freeze({ normal: 'normal', aviso: 'aviso', critico: 'crítica' });
const MEDIDA_NOME = Object.freeze({ cpu: 'processador', mem: 'memória', disco: 'disco' });

/** 3.84 → "3,8×". */
export const vezes = (ratio) => `${decimal(ratio, ratio < 10 ? 1 : 0)}×`;

/** Percentual de um núcleo (o jeito do `ps`): 104.8 → "105%". */
export const pct = (value) => `${Math.round(value)}%`;

/** Texto curto do que puxou a Máquina, para o medidor do topo. */
export function textoDoMedidor(maquina) {
  if (!maquina) return '';
  if (maquina.nivel === 'sem-leitura') return '?';
  const m = maquina.medidas;
  if (maquina.puxou === 'mem') return m.mem.pressure ? 'memória' : `mem. ${m.mem.freePct}% livre`;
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
    rotulo: quieto ? 'Carga das máquinas, tudo normal' : `Carga das máquinas: ${pior.nome} ${NIVEL_PALAVRA[pior.nivel]}`,
    titulo: maquinas.map((m) => `${m.nome}: ${NIVEL_PALAVRA[m.nivel]}`).join('\n'),
    barras: maquinas.map((m) => ({ id: m.id, nivel: m.nivel, altura: alturaDaBarra(m) })),
  };
}

/** "há 4 s", "há 3 min". */
export function ha(at, now) {
  if (!at) return 'nunca';
  const s = Math.max(0, Math.round((now - at) / 1000));
  if (s < 60) return `há ${s} s`;
  const min = Math.round(s / 60);
  return min < 60 ? `há ${min} min` : `há ${Math.round(min / 60)} h`;
}

/** Linha de baixo da memória: livre de quanto, e a pressão do macOS ou o swap em uso ("1,4 GB de 16 GB, swap 2 GB"). */
export function memNota(mem, tipo) {
  const total = bytesDaMemoria(mem.totalBytes, tipo);
  const livre = mem.freePct === null || mem.freePct === undefined ? `${total} no total` : `${bytesDaMemoria((mem.totalBytes * mem.freePct) / 100, tipo)} de ${total}`;
  const extra = mem.pressure ? `pressão ${PRESSAO[mem.pressure]}` : mem.swap?.usedBytes > 0 && `swap ${bytes(mem.swap.usedBytes)}`;
  return comVirgulas([livre, extra]);
}

/**
 * Subtítulo da Máquina: sistema e chip (lidos uma vez por conexão; o que não veio sai), núcleos e, na VPS aberta,
 * containers. "Ubuntu 24.04, AMD EPYC 7763, 4 núcleos, 8 containers"; "macOS 15.2, Apple M3 Pro, 12 núcleos".
 */
export function subtitulo(maquina, { comContainers = true } = {}) {
  const m = maquina.medidas;
  const nucleos = m && `${m.cpu.cores} núcleos`;
  const temContainers = comContainers && maquina.tipo !== 'mac' && m && m.containers !== null && m.containers !== undefined;
  const containers = temContainers && `${m.containers} ${m.containers === 1 ? 'container' : 'containers'}`;
  return comVirgulas([maquina.sistema, maquina.chip, nucleos, containers]);
}

/** "carga 3,6, 3,1, 2,8" (a carga de 1, 5 e 15 min). */
export const notaDaCarga = (cpu) => `carga ${cpu.load.map((v) => decimal(v, 1).replace(/,0$/, '')).join(', ')}`;

/** Selo da Máquina aberta: o nível e a medida que o puxou ("Alta: memória"). */
export function selo(maquina) {
  const palavra = maiuscula(NIVEL_PALAVRA[maquina.nivel]);
  if (maquina.nivel === 'normal' || maquina.nivel === 'sem-leitura' || !maquina.puxou) return palavra;
  return `${palavra}: ${MEDIDA_NOME[maquina.puxou]}`;
}

/** "Sem leitura: o SSH não respondeu há 2 min." (sem o "há" quando nunca leu). */
export function textoSemLeitura(maquina, now) {
  const quando = maquina.lidoEm ? ` ${ha(maquina.lidoEm, now)}` : '';
  return `Sem leitura: ${maquina.erro ?? 'sem resposta'}${quando}.`;
}

/** Nota curta de uma medida no celular: a unidade e o nível quando ele importa ("livre, alta", "livres", "normal"). */
export function notaCurta({ unidade, nivel }) {
  return comVirgulas([unidade, (!unidade || nivel !== 'normal') && NIVEL_PALAVRA[nivel]]);
}

/** "mem. normal" no Mac (o nível dele é a pressão do macOS); "mem. 9% livre" na VPS. */
const memCurta = (mem) => (mem.pressure ? `mem. ${PRESSAO[mem.pressure]}` : `mem. ${mem.freePct ?? '?'}% livre`);

/** Linha fechada no web: o subtítulo (sem os containers, para caber) e os três números com o nível. Sem leitura, só o motivo. */
export function linhaFechada(maquina, now) {
  const m = maquina.medidas;
  // As Sobras vão na coluna do nome: os números são sempre três, alinhados entre as linhas.
  const sobras = contaSobras(maquina);
  if (maquina.nivel === 'sem-leitura' || !m) return { sub: textoSemLeitura(maquina, now), numeros: [], sobras };
  return {
    sub: subtitulo(maquina, { comContainers: false }),
    sobras,
    numeros: [
      { texto: `proc. ${vezes(m.cpu.ratio)}`, nivel: m.cpu.nivel },
      { texto: memCurta(m.mem), nivel: m.mem.nivel },
      { texto: `disco ${bytes(m.disco.freeBytes)}`, nivel: m.disco.nivel },
    ],
  };
}

/** "1 Sobra", "2 Sobras" (#246): as Sobras de Demandas que a Máquina guarda; nenhuma, null. */
const contaSobras = ({ sobras = [] }) => (sobras.length ? `${sobras.length} ${sobras.length === 1 ? 'Sobra' : 'Sobras'}` : null);

/** Linha fechada no celular: "Normal: proc. 0,6×, disco 212 GB" (a memória sai quando a pressão é normal), e as Sobras. */
export function resumoCurto(maquina, now) {
  const m = maquina.medidas;
  const sobras = contaSobras(maquina);
  if (maquina.nivel === 'sem-leitura' || !m) {
    const sem = maquina.lidoEm ? `Sem leitura ${ha(maquina.lidoEm, now)}` : textoSemLeitura(maquina, now);
    return sobras ? `${sem}, ${sobras}` : sem;
  }
  const mem = m.mem.pressure === 'normal' ? null : memCurta(m.mem);
  return `${maiuscula(NIVEL_PALAVRA[maquina.nivel])}: ${comVirgulas([`proc. ${vezes(m.cpu.ratio)}`, mem, `disco ${bytes(m.disco.freeBytes)}`, sobras])}`;
}

/** Título da lista do que pesa no web: containers da VPS, processos da VPS sem Docker, ou o que mais pesa no Mac. */
export function tituloDaLista(maquina) {
  if (maquina.tipo === 'mac') return 'O que mais pesa';
  return maquina.pesa?.totalContainers ? `Containers, ${maquina.pesa.totalContainers}` : 'Processos';
}

/** Verbo de cada limpeza (o botão e a confirmação dizem o mesmo). */
const LIMPEZA = Object.freeze({
  docker: { rotulo: 'Limpar o Docker', sai: 'de imagens e cache sem uso', fica: 'Os volumes, os containers e as imagens deles ficam.' },
  journal: { rotulo: 'Apagar os logs antigos', sai: 'de logs do sistema', fica: 'A última semana fica.' },
  npm: { rotulo: 'Limpar o cache do npm', sai: 'do cache do npm', fica: 'O que já está instalado fica; o npm baixa de novo o que precisar.' },
  apt: { rotulo: 'Limpar o cache do apt', sai: 'do cache do apt', fica: 'Os pacotes instalados ficam.' },
});

export const rotuloDeLimpar = (item) => LIMPEZA[item.id]?.rotulo ?? item.titulo;

/** "no Mac" (o do painel, com o nome dos Ajustes), "na vps-dev", "na macbook" (como no resto do painel). */
export const naMaquina = (maquina) => `${maquina.tipo === 'mac' ? 'no' : 'na'} ${maquina.nome}`;

/** Confirmação de limpar (quadro Textos): "Limpar o Docker na vps-dev?" / "Libera 6,2 GB de…" / Manter, Limpar o Docker. */
export function confirmarLimpar(item, maquina) {
  const def = LIMPEZA[item.id];
  const rotulo = rotuloDeLimpar(item);
  return {
    titulo: `${rotulo} ${naMaquina(maquina)}?`,
    texto: def ? `Libera ${bytes(item.bytes)} ${def.sai}. ${def.fica}` : `Libera ${bytes(item.bytes)}. Fica ${item.nota}.`,
    manter: 'Manter',
    botao: rotulo,
  };
}

/** Confirmação de encerrar no Mac (quadro Textos): o pedido para fechar, nada forçado. */
export function confirmarEncerrar(grupo, maquina) {
  const quanto = grupo.n > 1 ? `São ${grupo.n} processos, ${pct(grupo.cpu)} de um núcleo agora.` : `Usa ${pct(grupo.cpu)} de um núcleo agora.`;
  return {
    titulo: `Encerrar o ${grupo.nome} ${naMaquina(maquina)}?`,
    texto: `${quanto} Ele recebe o pedido para fechar; nada é forçado.`,
    manter: 'Manter aberto',
    botao: 'Encerrar',
  };
}

/** Confirmação de reiniciar um container. */
export function confirmarReiniciar(container, maquina) {
  return {
    titulo: `Reiniciar o ${container.name} ${naMaquina(maquina)}?`,
    texto: 'O Docker pede para ele parar, força depois de 10 s e sobe de novo.',
    manter: 'Manter',
    botao: 'Reiniciar',
  };
}

/** Ações desligadas (quadro Textos): quanto daria para liberar e onde ligar. O meio vai em negrito. */
export function textoAcoesDesligadas(limpezas) {
  const total = limpezas.reduce((soma, l) => soma + l.bytes, 0);
  return [`Daria para liberar ${bytes(total)}. Ligue `, 'Agir nas máquinas', ' nos Ajustes, no próprio Mac.'];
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
