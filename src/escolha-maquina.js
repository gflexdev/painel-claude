// src/escolha-maquina.js
// Escolha da máquina da Nova demanda (spec do PR 2, 3.6). Funções puras sobre as pastas vistas, a rede do projeto,
// as sessões vivas e o nível da Carga; a rota (src/escolha-rotas.js) junta os dados.
import { INTERNET, MAC_ID } from './config.js';
import { redeDoProjeto } from './redes.js';
import { MACHINE_NAME } from './remote.js';

/**
 * As Máquinas da Carga (src/carga.js, listaDeMaquinas) que entram na escolha: o Mac e as VPSs cujo nome também
 * vale nas sessões remotas. MAQUINA_NOME (Carga) e MACHINE_NAME (hooks remotos) só coincidem por convenção.
 */
export const maquinasDaEscolha = (maquinas) => maquinas.filter((m) => m.id === MAC_ID || MACHINE_NAME.test(m.id));

/**
 * Máquina sem valor nos Ajustes (limiteDeSessoes). O limite só pesa na ocupação (qual é a menos ocupada): nenhuma
 * máquina sai da escolha por ter sessões demais; quem avalia é você.
 */
export const LIMITE_PADRAO = 4;
/** Peso da Carga na ocupação; crítica tira a máquina antes. */
const PESO = Object.freeze({ normal: 0, alta: 0.5, 'sem-leitura': 0.5 });
const MEDIDA = Object.freeze({ cpu: ['CPU', 'a'], mem: ['memória', 'a'], disco: ['disco', 'o'] });
const SEM_LEITURA = Object.freeze({ nivel: 'sem-leitura', puxou: null });

/** { nivel, puxou } da Carga → "carga normal", "memória alta", "CPU crítica", "sem leitura da Carga". */
export function textoDaCarga({ nivel, puxou } = SEM_LEITURA) {
  if (nivel === 'normal') return 'carga normal';
  if (nivel !== 'alta' && nivel !== 'critica') return 'sem leitura da Carga';
  const [nome, genero] = MEDIDA[puxou] ?? ['carga', 'a'];
  return `${nome} ${nivel === 'alta' ? 'alt' : 'crític'}${genero}`;
}

/** Sessões vivas (nem encerradas, nem Desligadas) por máquina: as do motor e as de fora. */
export function sessoesPorMaquina(sessoes) {
  return sessoes.filter((s) => s.status !== 'ended' && !s.desligada)
    .reduce((contagem, s) => ({ ...contagem, [s.machine ?? MAC_ID]: (contagem[s.machine ?? MAC_ID] ?? 0) + 1 }), {});
}

/** O primeiro filtro que tira a máquina: [filtro, motivo], ou [null, null]. */
function filtroDe(m, rede) {
  if (!m.pasta) return ['pasta', 'a pasta não existe aqui'];
  if (m.recusa) return ['recusa', m.recusa];
  if (m.rede === 'nao-alcanca') return ['rede', `sem ${rede} agora`];
  if (m.carga.nivel === 'critica') return ['carga', textoDaCarga(m.carga)];
  return [null, null];
}

const ocupacao = (m) => Math.max(m.sessoes / m.limite, PESO[m.carga.nivel] ?? PESO['sem-leitura']);

/**
 * @param {{ projeto: { rede: string }, maquinas: Array<{ id, nome, pasta, rede, sessoes, limite, carga }> }} entrada
 *   rede = estado do teste da rede do projeto naquela máquina; carga = { nivel, puxou }
 * @returns {{ sugerida: string | null, motivos: Record<string, { elegivel, filtro, motivo, resumo }> }}
 */
export function escolherMaquina({ projeto, maquinas }) {
  const motivos = Object.fromEntries(maquinas.map((m) => {
    const [filtro, motivo] = filtroDe(m, projeto.rede);
    return [m.id, { elegivel: !filtro, filtro, motivo, resumo: `${m.sessoes} de ${m.limite} sessões · ${textoDaCarga(m.carga)}` }];
  }));
  const [melhor] = maquinas.filter((m) => motivos[m.id].elegivel)
    .toSorted((a, b) => ocupacao(a) - ocupacao(b) || Number(b.id === MAC_ID) - Number(a.id === MAC_ID));
  return { sugerida: melhor?.id ?? null, motivos };
}

// O Mac é "o"; as VPSs, "a" (a máquina).
const genero = (m) => (m.id === MAC_ID ? { o: 'o', O: 'O', sugerida: 'Sugerido', menos: 'o menos ocupado' } : { o: 'a', O: 'A', sugerida: 'Sugerida', menos: 'a menos ocupada' });
const comoEsta = (m) => (m.elegivel
  ? `${genero(m).O} ${m.nome} está com ${m.resumo.replace(' · ', ' e ')}.`
  : `${genero(m).O} ${m.nome}: ${m.motivo}.`);

/** A linha do porquê embaixo dos cartões; null quando só há uma máquina e ela é a sugerida. */
export function linhaDoPorque(lista, sugerida) {
  const outras = lista.filter((m) => m.id !== sugerida).map(comoEsta);
  if (!sugerida) return ['Nenhuma máquina sugerida.', ...outras, 'Dá para abrir mesmo assim; o que depender da rede ou da máquina pode falhar.'].join(' ');
  if (lista.length === 1) return null;
  const escolhida = lista.find((m) => m.id === sugerida);
  const { o, sugerida: verbo, menos } = genero(escolhida);
  const porque = lista.filter((m) => m.elegivel).length > 1 ? `${verbo} ${o} ${escolhida.nome}: é ${menos}.` : `${verbo} ${o} ${escolhida.nome}.`;
  return [porque, ...outras].join(' ');
}

/**
 * A escolha de um projeto para a Nova demanda (GET /api/escolha): só as máquinas que têm a pasta, cada uma com o
 * motivo, a ocupação e o estado da rede (null para internet), a sugerida e a linha do porquê. `recusas` ({ máquina: motivo })
 * tira a máquina antes dos outros filtros: a Mesa a usa para o login do Dev-flow vencido.
 */
export function escolhaDoProjeto({ projeto, padroes, maquinas, contagem, limites, niveis, estadoDaRede, recusas = {} }) {
  const rede = redeDoProjeto(Object.values(projeto.pastas), padroes);
  const dados = maquinas.map((m) => ({
    id: m.id,
    nome: m.nome,
    pasta: projeto.pastas[m.id] ?? null,
    rede: estadoDaRede(m.id, rede.rede),
    sessoes: contagem[m.id] ?? 0,
    limite: limites[m.id] ?? LIMITE_PADRAO,
    carga: niveis[m.id] ?? SEM_LEITURA,
    recusa: recusas[m.id] ?? null,
  }));
  const { sugerida, motivos } = escolherMaquina({ projeto: { rede: rede.rede }, maquinas: dados });
  // sessoes, limite e cargaTexto: as linhas do cartão de Máquina da filha (public/cartao-maquina.js).
  const lista = dados.filter((m) => m.pasta).map((m) => ({
    id: m.id, nome: m.nome, pasta: m.pasta, ...motivos[m.id], estadoRede: rede.rede === INTERNET ? null : m.rede,
    sessoes: m.sessoes, limite: m.limite, cargaTexto: textoDaCarga(m.carga),
  }));
  return { projeto: projeto.nome, rede, sugerida, maquinas: lista, porque: linhaDoPorque(lista, sugerida) };
}
