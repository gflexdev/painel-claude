// src/ferramentas-painel.js
// As ferramentas do painel nas sessões de leitura (spec 3.5): `entregar` guarda a entrega na demanda e `propor_modo`
// guarda a proposta de troca de modo, que o dono confirma no detalhe. Um servidor MCP no próprio processo por sessão
// (createSdkMcpServer do Agent SDK, que chega pelo src/ligar-motor.js). As ações são funções comuns, testáveis sem o
// SDK; o esquema zod é a primeira validação e as ações conferem de novo. Na Investigação de uma Divergência, a
// `propor_saida` guarda a saída recomendada, que o cartão da Divergência mostra; quem sai dela é o dono (ADR 0008).
// A Sessão principal de uma Demanda, em qualquer modo, tem a `abrir_filha` (#243): a chamada espera o dono escolher a
// Máquina no cartão (ou recusar) e devolve a resposta dele. A Sessão filha tem a `relatar` (#244): guarda o que ela fez e
// o que falta, e o motor manda à principal no fim do turno, com a branch e o commit.
import { z } from 'zod';
import { MAX_PEDIDO, MAX_TITULO } from './demandas.js';
import { MAX_PORQUE_DA_FILHA, MODOS_DA_FILHA, pedidoDaFilha } from './filha.js';
import { LEITURAS_DA_INVESTIGACAO } from './investigacao.js';
import { FIXOS_DA_FICHA, propostaDaFicha, textoDaProposta } from './ficha.js';
import { FICA_NA_ANALISE, FICA_NA_INVESTIGACAO, MODOS, nomeDoModo } from './modos.js';

/** 'ficha': a proposta da Análise da ficha (#248), com os Blocos como dados e não como texto. */
export const TIPOS_DE_ENTREGA = Object.freeze(['achados', 'proposta', 'plano', 'spec', 'decisoes', 'ficha']);
export const MAX_ENTREGA = 100_000;
export const MAX_MOTIVO = 500;
const MODOS_PROPOSTOS = Object.freeze(['investigacao', 'analise', 'livre']);
export const ENTREGUE = 'entrega guardada na demanda';
export const PROPOSTA_ENVIADA = 'proposta enviada; encerre o turno e espere o dono';
export const SAIDAS = Object.freeze(['resolver', 'refazer', 'inconclusiva']);
export const ORIGENS = Object.freeze(['painel', 'maquina', 'devflow', 'trabalho']);
export const MAX_CAUSA = 500;
/** A nota vai ao "Dar por resolvida" como está: o mesmo limite da rota resolver (src/mesa-rotas.js). */
export const MAX_NOTA = 1000;
export const MAX_PORQUE = 2000;
export const MAX_FALTA = 2000;
/** O nome completo da ferramenta da principal, para o `allowedTools` (o modo auto não a barra). */
export const ABRIR_FILHA = 'mcp__painel__abrir_filha';
export const SO_A_PRINCIPAL = 'só a Sessão principal de uma Demanda abre filhas';
/** O nome completo da ferramenta da filha, para o `allowedTools`. */
export const RELATAR = 'mcp__painel__relatar';
export const MAX_RELATO = 4000;
export const SO_A_FILHA = 'só uma Sessão filha relata: a principal fala com o dono';
export const RELATO_GUARDADO = 'relato guardado: vai à principal quando o turno acabar, com a branch e o commit. Se fizer mais neste turno, relate de novo: vale o último';
export const SAIDA_PROPOSTA = 'recomendação no cartão da Divergência; quem sai dela é o dono. Se ler algo novo, chame de novo: vale a última';

const textoValido = (valor, max) => typeof valor === 'string' && valor.trim().length > 0 && valor.length <= max;

/**
 * As ações das ferramentas do painel. Lançam Error com a mensagem para o agente.
 * @param {{ id: string, banco: object, agora: () => number, aoMudar: (oQue: object) => void,
 *   aoPedirFilha?: (pedido: object, sinal?: AbortSignal) => Promise<string>, aoRelatar?: (relato: object) => void }} deps
 *   `aoMudar` avisa o motor (o detalhe relê; a entrega vira um item na conversa); `aoPedirFilha` põe o cartão de
 *   Máquina e resolve com a resposta do dono; `aoRelatar` guarda o relato da filha até o fim do turno
 */
export function acoesDoPainel({ id, banco, agora, aoMudar, aoPedirFilha, aoRelatar }) {
  const sessaoViva = () => {
    const sessao = banco.sessao(id);
    if (!sessao || sessao.encerradaEm) throw new Error('a sessão foi encerrada');
    return sessao;
  };
  return {
    entregar({ tipo, texto, blocos, notou }) {
      if (!TIPOS_DE_ENTREGA.includes(tipo)) throw new Error(`tipo deve ser ${TIPOS_DE_ENTREGA.join(', ')}`);
      if (tipo !== 'ficha' && !textoValido(texto, MAX_ENTREGA)) throw new Error(`texto de 1 a ${MAX_ENTREGA} caracteres`);
      const sessao = sessaoViva();
      if (!sessao.demandaId) throw new Error('a sessão é de uma Ação, sem Demanda: não há onde guardar a entrega');
      // A Análise da ficha entrega só a proposta, e a proposta só nela: o dono a responde Bloco a Bloco na Ficha.
      const daFicha = banco.demanda(sessao.demandaId)?.ficha;
      if (daFicha && tipo !== 'ficha') throw new Error('esta é a Análise da ficha: entregue a proposta com o tipo ficha, Bloco a Bloco');
      if (!daFicha && tipo === 'ficha') throw new Error('o tipo ficha é só da Análise da ficha; aqui, entregue em texto');
      const ficha = daFicha ? propostaDaFicha({ blocos, notou }, FIXOS_DA_FICHA[daFicha]) : null;
      banco.gravarEntrega({
        demandaId: sessao.demandaId, sessaoId: id, modo: sessao.modo, tipo, texto: ficha ? textoDaProposta(ficha, FIXOS_DA_FICHA[daFicha]) : texto, criadaEm: agora(), ficha,
      });
      aoMudar({ entrega: tipo });
      return ENTREGUE;
    },
    proporModo({ modo, motivo }) {
      if (!MODOS_PROPOSTOS.includes(modo)) throw new Error(`modo deve ser ${MODOS_PROPOSTOS.join(', ')}`);
      if (!textoValido(motivo, MAX_MOTIVO)) throw new Error(`motivo de 1 a ${MAX_MOTIVO} caracteres`);
      const sessao = sessaoViva();
      if (sessao.acaoId) throw new Error(FICA_NA_INVESTIGACAO);
      if (sessao.demandaId && banco.demanda(sessao.demandaId)?.ficha) throw new Error(FICA_NA_ANALISE);
      if (sessao.modo === modo) throw new Error(`a sessão já está no modo ${nomeDoModo(modo)}`);
      banco.proporModo(id, { modo, motivo: motivo.trim() });
      aoMudar({ proposta: modo });
      return PROPOSTA_ENVIADA;
    },
    proporSaida({ saida, origem, causa, nota, porque, falta }) {
      if (!SAIDAS.includes(saida)) throw new Error(`saida deve ser ${SAIDAS.join(', ')}`);
      if (!ORIGENS.includes(origem)) throw new Error(`origem deve ser ${ORIGENS.join(', ')}`);
      if (!textoValido(causa, MAX_CAUSA)) throw new Error(`causa de 1 a ${MAX_CAUSA} caracteres`);
      if (!textoValido(porque, MAX_PORQUE)) throw new Error(`porque de 1 a ${MAX_PORQUE} caracteres`);
      if (saida === 'resolver' && !textoValido(nota, MAX_NOTA)) throw new Error(`nota de 1 a ${MAX_NOTA} caracteres: o resolver leva a nota que o dono confirma`);
      if (saida === 'inconclusiva' && !textoValido(falta, MAX_FALTA)) throw new Error(`falta de 1 a ${MAX_FALTA} caracteres: diga o que faltou para concluir`);
      const sessao = sessaoViva();
      if (!sessao.acaoId || sessao.modo !== 'investigacao') throw new Error('propor_saida só na Investigação de uma Divergência');
      if (banco.lerAcao(sessao.acaoId)?.estado !== 'divergencia') throw new Error('a Ação já saiu da Divergência: o dono já decidiu');
      banco.gravarRecomendacao({
        acaoId: sessao.acaoId, sessaoId: id, em: agora(), saida, origem, causa: causa.trim(), porque: porque.trim(),
        nota: saida === 'resolver' ? nota.trim() : null, falta: saida === 'inconclusiva' ? falta.trim() : null,
      });
      aoMudar({ saida });
      return SAIDA_PROPOSTA;
    },
    abrirFilha(args, sinal) {
      const sessao = sessaoViva();
      if (!sessao.demandaId || sessao.principalId) throw new Error(SO_A_PRINCIPAL);
      const demanda = banco.demanda(sessao.demandaId);
      if (demanda.concluidaEm) throw new Error('a Demanda foi concluída');
      return aoPedirFilha(pedidoDaFilha(args, banco.projeto(demanda.projeto)), sinal);
    },
    relatar({ feito, falta }) {
      if (!textoValido(feito, MAX_RELATO)) throw new Error(`feito de 1 a ${MAX_RELATO} caracteres: diga o que fez neste turno`);
      if (!textoValido(falta, MAX_RELATO)) throw new Error(`falta de 1 a ${MAX_RELATO} caracteres: diga o que falta, ou "nada"`);
      if (!sessaoViva().principalId) throw new Error(SO_A_FILHA);
      aoRelatar({ feito: feito.trim(), falta: falta.trim() });
      return RELATO_GUARDADO;
    },
  };
}

/** Ação → handler do SDK: o texto da ação, ou o erro como resultado de erro da ferramenta (o agente lê e corrige). */
const comoResultado = (acao) => async (args, extra) => {
  try {
    return { content: [{ type: 'text', text: await acao(args, extra?.signal) }] };
  } catch (erro) {
    return { content: [{ type: 'text', text: erro.message }], isError: true };
  }
};

/** Leitura → handler do SDK: o JSON da leitura, ou o erro como resultado (a leitura que falha já é um achado). */
const comoLeitura = (ler) => async () => {
  try {
    return { content: [{ type: 'text', text: JSON.stringify(await ler()) }] };
  } catch (erro) {
    return { content: [{ type: 'text', text: `não consegui ler: ${erro.message}` }], isError: true };
  }
};

/**
 * O servidor `painel` de uma sessão, para `options.mcpServers`. A de leitura ganha `entregar` e `propor_modo`; na
 * Investigação de uma Divergência, `leituras` (src/investigacao.js) acrescenta as leituras da Ação, sem argumento, e a
 * `propor_saida` (#176) entra junto delas. A principal de uma Demanda ganha a `abrir_filha`; a filha, a `relatar`.
 * @param {{ createSdkMcpServer: Function, tool: Function }} sdk as duas funções do Agent SDK
 * @param {ReturnType<typeof acoesDoPainel>} acoes
 * @param {{ leituras?: Record<string, () => object | Promise<object>> | null, deLeitura?: boolean, principal?: boolean, filha?: boolean }} [quais]
 */
export function servidorDoPainel({ createSdkMcpServer, tool }, acoes, { leituras = null, deLeitura = true, principal = false, filha = false } = {}) {
  return createSdkMcpServer({
    name: 'painel',
    version: '1.0.0',
    tools: [
      ...(principal ? [tool(
        'abrir_filha',
        'Propõe ao dono abrir uma Sessão filha desta Demanda. Ele escolhe a Máquina num cartão (ou recusa, com o motivo); a chamada espera e devolve a resposta dele: o id da filha aberta ou o motivo da recusa. Uma filha por vez.',
        {
          titulo: z.string().min(1).max(MAX_TITULO).describe('o nome curto da filha, como "#241 · Worktree próprio" ou "Sonda do Perfil"'),
          pedido: z.string().min(1).max(MAX_PEDIDO).describe('o primeiro pedido da filha, completo: ela não vê esta conversa'),
          repositorio: z.string().min(1).describe('"." para a Pasta do projeto, ou o nome de um repositório de dentro dela, como no cadastro'),
          modo: z.enum(MODOS_DA_FILHA).describe('livre escreve num worktree próprio; investigacao e analise só leem no clone'),
          porque: z.string().min(1).max(MAX_PORQUE_DA_FILHA).describe('por que uma filha: limpar o contexto, separar um Ticket, rodar em paralelo ou usar a rede de outra Máquina'),
          ticket: z.string().optional().describe('o Ticket da filha, no formato dono/repo#N, se houver'),
        },
        comoResultado(acoes.abrirFilha),
      )] : []),
      ...(filha ? [tool(
        'relatar',
        'Relata à Sessão principal o que você fez neste turno e o que falta. Chame ao fim de cada turno: quando o turno acaba, o painel sobe a branch e manda o relato à principal, com a branch e o commit, e ela acorda. Vale o último relato do turno.',
        {
          feito: z.string().min(1).max(MAX_RELATO).describe('o que você fez neste turno, com o que a principal precisa conferir'),
          falta: z.string().min(1).max(MAX_RELATO).describe('o que falta para o pedido ficar pronto, ou "nada"'),
        },
        comoResultado(acoes.relatar),
      )] : []),
      ...(deLeitura ? [tool(
        'entregar',
        `Guarda na demanda o que este modo entrega (${Object.values(MODOS).filter((m) => m.entrega).map((m) => `${m.nome}: ${m.entrega}`).join('; ')}), em markdown no texto. Na Análise da ficha, o tipo ficha, com os Blocos em blocos e sem texto.`,
        {
          tipo: z.enum(TIPOS_DE_ENTREGA),
          texto: z.string().max(MAX_ENTREGA).optional().describe('a entrega em markdown; no tipo ficha, deixe de fora'),
          blocos: z.array(z.object({ chave: z.string(), texto: z.string() })).optional()
            .describe("tipo ficha: um item por Bloco fixo, { chave, texto }, com texto '' no Bloco sem proposta"),
          notou: z.array(z.string()).optional().describe('tipo ficha: repositório sem CLAUDE.md, ou com um que parece velho, uma linha cada'),
        },
        comoResultado(acoes.entregar),
      ), tool(
        'propor_modo',
        'Propõe ao dono trocar o modo da sessão (livre para mexer em código). Depois de propor, encerre o turno e espere.',
        { modo: z.enum(MODOS_PROPOSTOS), motivo: z.string().min(1).max(MAX_MOTIVO) },
        comoResultado(acoes.proporModo),
      )] : []),
      ...(leituras ? LEITURAS_DA_INVESTIGACAO.map(({ nome, descricao }) => tool(nome, descricao, {}, comoLeitura(leituras[nome]))) : []),
      ...(leituras ? [tool(
        'propor_saida',
        'Recomenda ao dono a saída da Divergência, no fim da Investigação: resolver (com a nota já escrita), refazer (tentar de novo) ou inconclusiva (com o que faltou). O cartão mostra a recomendação; quem sai é o dono. Pode chamar de novo: vale a última.',
        {
          saida: z.enum(SAIDAS), origem: z.enum(ORIGENS).describe('de onde veio a causa: painel (ele errou), maquina (ssh, VPS fora), devflow (o jp ou o Dev-flow não deram o sinal) ou trabalho (a Divergência é real)'),
          causa: z.string().min(1).max(MAX_CAUSA).describe('a causa, curta'),
          nota: z.string().max(MAX_NOTA).optional().describe('para resolver: a nota do "Dar por resolvida", que o dono pode editar'),
          porque: z.string().min(1).max(MAX_PORQUE).describe('por que esta saída, com a evidência'),
          falta: z.string().max(MAX_FALTA).optional().describe('para inconclusiva: o que faltou para concluir'),
        },
        comoResultado(acoes.proporSaida),
      )] : []),
    ],
  });
}
