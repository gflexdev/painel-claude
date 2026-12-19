// src/redes.js
// Rede de cada projeto: a do Bloco Rede e acesso da Ficha do cliente dele (#235, ADR 0013), e um teste TCP de 2 s,
// rodado em cada máquina pelo runner da Carga a cada 30 s, diz se ela alcança essa rede agora. Internet não é testada.
import { INTERNET, hostDeTeste } from './config.js';

const INTERVALO_MS = 30_000;
/** ssh com ControlMaster + 2 s do teste; folga para a primeira conexão. */
const TIMEOUT_MS = 15_000;
const LINHA = /^([\w-]{1,40}) (ok|falha)$/;

/** Os Blocos gravados da Ficha do cliente → a rede escolhida no Bloco Rede e acesso; sem escolha ou "nada específico", internet. */
export const redeDaFicha = (blocos) => blocos.find((b) => b.chave === 'rede' && !b.nada)?.rede || INTERNET;

/**
 * A rede de um projeto: a do Cliente dele, lida na hora (trocar a rede do Cliente vale já para todos os projetos dele).
 * @param {string | null} cliente o nome do Cliente do projeto; sem Cliente, internet
 * @param {(nome: string) => object[]} fichaDoCliente os Blocos gravados (src/banco.js)
 */
export const redeDoProjeto = (cliente, fichaDoCliente) => ({ rede: cliente ? redeDaFicha(fichaDoCliente(cliente)) : INTERNET, cliente: cliente ?? null });

/** Script fixo: uma conexão TCP de 2 s por rede, todas ao mesmo tempo; imprime "<rede> ok" ou "<rede> falha". */
export function scriptDoTeste(tipo, testes) {
  const linhas = Object.entries(testes).flatMap(([rede, valor]) => {
    // Os Ajustes já vêm validados; a validação se repete aqui porque o valor vai para o shell.
    const alvo = LINHA.test(`${rede} ok`) ? hostDeTeste(valor) : null;
    if (!alvo) return [];
    // shortcut: um DNS lento no Mac não tem limite de 2 s (o getaddrinfo vem antes do -G/-w); o runner corta em 15 s e a rodada da máquina vira nao-testada.
    const tentar = tipo !== 'linux' ? `nc -z -G 2 -w 2 ${alvo.host} ${alvo.porta}` : `timeout 2 bash -c '</dev/tcp/${alvo.host}/${alvo.porta}'`;
    return [`( ${tentar} >/dev/null 2>&1 && echo '${rede} ok' || echo '${rede} falha' ) &`];
  });
  return [...linhas, 'wait'].join('\n');
}

/** Saída do script → { rede: 'alcanca' | 'nao-alcanca' }. */
export function lerTeste(saida) {
  return Object.fromEntries(String(saida).split('\n').map((linha) => linha.trim().match(LINHA)).filter(Boolean)
    .map(([, rede, resultado]) => [rede, resultado === 'ok' ? 'alcanca' : 'nao-alcanca']));
}

/**
 * Teste de rede de todas as máquinas da escolha. testes() são os Ajustes de agora ({ rede: 'host:porta' }).
 * Runner que falha deixa a máquina "não testada" e vai ao log uma vez por queda.
 */
export function createTesteDeRede({ maquinas, run, testes, agora = Date.now, onErro = () => {}, intervaloMs = INTERVALO_MS }) {
  let resultados = new Map();
  const caidas = new Set();
  let testadoEm = null;
  let rodando = null;
  /** Pedido durante uma rodada: mais uma depois dela (os testes podem ter mudado), nunca mais de uma na fila. */
  let pendente = null;
  let timer = null;

  function estado(maquinaId, rede) {
    if (rede === INTERNET) return 'alcanca';
    if (!testes()[rede]) return 'nao-testada';
    return resultados.get(maquinaId)?.[rede] ?? 'nao-testada';
  }

  async function testar(maquina, alvos) {
    try {
      const lido = lerTeste(await run(maquina, scriptDoTeste(maquina.tipo, alvos), { timeout: TIMEOUT_MS }));
      resultados = new Map(resultados).set(maquina.id, lido);
      caidas.delete(maquina.id);
    } catch (erro) {
      const semEla = new Map(resultados);
      semEla.delete(maquina.id);
      resultados = semEla;
      if (!caidas.has(maquina.id)) onErro(`teste de rede da ${maquina.nome}`, erro);
      caidas.add(maquina.id);
    }
  }

  async function umaRodada() {
    const alvos = testes();
    if (Object.keys(alvos).length) await Promise.all(maquinas.map((maquina) => testar(maquina, alvos)));
    else resultados = new Map();
    testadoEm = agora();
  }

  function rodada() {
    if (!rodando) {
      rodando = umaRodada().finally(() => { rodando = null; });
      return rodando;
    }
    // A rejeição da rodada de agora fica com quem a pediu; a da fila, com quem pediu a fila.
    pendente ??= rodando.catch(() => {}).then(() => {
      pendente = null;
      return rodada();
    });
    return pendente;
  }

  return {
    estado,
    rodada,
    view: () => ({
      testadoEm,
      redes: Object.fromEntries(Object.keys(testes()).map((rede) => [rede, Object.fromEntries(maquinas.map((m) => [m.id, estado(m.id, rede)]))])),
    }),
    start() {
      if (timer) return;
      const tick = () => rodada().catch((erro) => onErro('teste de rede', erro));
      tick();
      timer = setInterval(tick, intervaloMs).unref();
    },
  };
}
