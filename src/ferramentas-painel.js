// src/ferramentas-painel.js
// As ferramentas do painel nas sessões de leitura (spec 3.5): `entregar` guarda a entrega na demanda e `propor_modo`
// guarda a proposta de troca de modo, que o dono confirma no detalhe. Um servidor MCP no próprio processo por sessão
// (createSdkMcpServer do Agent SDK, que chega pelo src/ligar-motor.js). As ações são funções comuns, testáveis sem o
// SDK; o esquema zod é a primeira validação e as ações conferem de novo.
import { z } from 'zod';
import { LEITURAS_DA_INVESTIGACAO } from './investigacao.js';
import { FICA_NA_INVESTIGACAO, MODOS, nomeDoModo } from './modos.js';

export const TIPOS_DE_ENTREGA = Object.freeze(['achados', 'proposta', 'plano', 'spec', 'decisoes']);
export const MAX_ENTREGA = 100_000;
export const MAX_MOTIVO = 500;
const MODOS_PROPOSTOS = Object.freeze(['investigacao', 'analise', 'livre']);
export const ENTREGUE = 'entrega guardada na demanda';
export const PROPOSTA_ENVIADA = 'proposta enviada; encerre o turno e espere o dono';

const textoValido = (valor, max) => typeof valor === 'string' && valor.trim().length > 0 && valor.length <= max;

/**
 * As duas ações de uma sessão de leitura. Lançam Error com a mensagem para o agente.
 * @param {{ id: string, banco: object, agora: () => number, aoMudar: (oQue: object) => void }} deps
 *   `aoMudar` avisa o motor (o detalhe relê; a entrega vira um item na conversa)
 */
export function acoesDoPainel({ id, banco, agora, aoMudar }) {
  const sessaoViva = () => {
    const sessao = banco.sessao(id);
    if (!sessao || sessao.encerradaEm) throw new Error('a sessão foi encerrada');
    return sessao;
  };
  return {
    entregar({ tipo, texto }) {
      if (!TIPOS_DE_ENTREGA.includes(tipo)) throw new Error(`tipo deve ser ${TIPOS_DE_ENTREGA.join(', ')}`);
      if (!textoValido(texto, MAX_ENTREGA)) throw new Error(`texto de 1 a ${MAX_ENTREGA} caracteres`);
      const sessao = sessaoViva();
      if (!sessao.demandaId) throw new Error('a sessão é de uma Ação, sem Demanda: não há onde guardar a entrega');
      banco.gravarEntrega({ demandaId: sessao.demandaId, sessaoId: id, modo: sessao.modo, tipo, texto, criadaEm: agora() });
      aoMudar({ entrega: tipo });
      return ENTREGUE;
    },
    proporModo({ modo, motivo }) {
      if (!MODOS_PROPOSTOS.includes(modo)) throw new Error(`modo deve ser ${MODOS_PROPOSTOS.join(', ')}`);
      if (!textoValido(motivo, MAX_MOTIVO)) throw new Error(`motivo de 1 a ${MAX_MOTIVO} caracteres`);
      const sessao = sessaoViva();
      if (sessao.acaoId) throw new Error(FICA_NA_INVESTIGACAO);
      if (sessao.modo === modo) throw new Error(`a sessão já está no modo ${nomeDoModo(modo)}`);
      banco.proporModo(id, { modo, motivo: motivo.trim() });
      aoMudar({ proposta: modo });
      return PROPOSTA_ENVIADA;
    },
  };
}

/** Ação → handler do SDK: o texto da ação, ou o erro como resultado de erro da ferramenta (o agente lê e corrige). */
const comoResultado = (acao) => async (args) => {
  try {
    return { content: [{ type: 'text', text: acao(args) }] };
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
 * O servidor `painel` de uma sessão de leitura, para `options.mcpServers`. Na Investigação de uma Divergência, `leituras`
 * (src/investigacao.js) acrescenta as leituras da Ação, sem argumento; a `propor_saida` (#176) entra junto delas.
 * @param {{ createSdkMcpServer: Function, tool: Function }} sdk as duas funções do Agent SDK
 * @param {ReturnType<typeof acoesDoPainel>} acoes
 * @param {Record<string, () => object | Promise<object>> | null} [leituras]
 */
export function servidorDoPainel({ createSdkMcpServer, tool }, acoes, leituras = null) {
  return createSdkMcpServer({
    name: 'painel',
    version: '1.0.0',
    tools: [
      tool(
        'entregar',
        `Guarda na demanda o que este modo entrega (${Object.values(MODOS).filter((m) => m.entrega).map((m) => `${m.nome}: ${m.entrega}`).join('; ')}), em markdown.`,
        { tipo: z.enum(TIPOS_DE_ENTREGA), texto: z.string().min(1).max(MAX_ENTREGA) },
        comoResultado(acoes.entregar),
      ),
      tool(
        'propor_modo',
        'Propõe ao dono trocar o modo da sessão (livre para mexer em código). Depois de propor, encerre o turno e espere.',
        { modo: z.enum(MODOS_PROPOSTOS), motivo: z.string().min(1).max(MAX_MOTIVO) },
        comoResultado(acoes.proporModo),
      ),
      ...(leituras ? LEITURAS_DA_INVESTIGACAO.map(({ nome, descricao }) => tool(nome, descricao, {}, comoLeitura(leituras[nome]))) : []),
    ],
  });
}
