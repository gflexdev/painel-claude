// src/modos.js
// Os modos de uma sessão do motor (spec 3.2): Livre, como no app, e os de só leitura, Investigação e Análise, com a
// trava do painel (src/trava-leitura.js). A instrução do modo vai como prefixo do primeiro pedido ou como a mensagem
// da troca, nunca no system prompt: a troca na mesma sessão não deixa instrução velha no topo nem perde o cache. O
// prefixo começa por "[" (texto que começa por "<" o histórico descarta, src/motor-eventos.js) e a conversa o separa
// do pedido num item que abre e fecha. Puro.

export const MODOS = Object.freeze({
  livre: Object.freeze({ nome: 'Livre', leitura: false, modelo: null, entrega: null }),
  investigacao: Object.freeze({ nome: 'Investigação', leitura: true, modelo: 'opus', entrega: 'achados e uma proposta de correção ou de receita' }),
  analise: Object.freeze({ nome: 'Análise', leitura: true, modelo: 'opus', entrega: 'plano, spec ou decisões' }),
  // Os da Mesa (spec do PR 8, 3.7): sem trava nem instrução, o pedido vai como está. Só nascem pela Mesa.
  revisao: Object.freeze({ nome: 'Revisão', leitura: false, modelo: 'opus', entrega: null, mesa: true }),
  publicacao: Object.freeze({ nome: 'Publicação', leitura: false, modelo: 'sonnet', entrega: null, mesa: true }),
});
/** Os tipos de entrega de cada modo de leitura, na ordem em que a instrução os cita. */
const TIPOS = Object.freeze({ investigacao: ['achados', 'proposta'], analise: ['plano', 'spec', 'decisoes'] });

export const ehLeitura = (modo) => MODOS[modo]?.leitura === true;
export const nomeDoModo = (modo) => MODOS[modo]?.nome ?? modo;
/** O modo só nasce pela Mesa: fica fora da Nova demanda e da troca de modo. */
export const daMesa = (modo) => MODOS[modo]?.mesa === true;

const ABRE = (nome) => `[Instrução do modo ${nome}]`;
const FECHA = '[Fim da instrução]';
const TROCA = (nome) => `Modo agora: ${nome}.`;
const TROCA_NO_COMECO = /^Modo agora: ([^\n]+)\.\n\n/;
/** Os blocos que abrem uma mensagem e viram itens próprios na conversa: a instrução do modo, o Roteiro (src/roteiros.js) e o Recado do painel. */
const BLOCOS = Object.freeze([
  { abre: /^\[Instrução do modo ([^\]\n]+)\]\n/, fecha: '\n[Fim da instrução]', titulo: (nome) => `Instrução do modo ${nome}` },
  { abre: /^\[(Roteiro d[aoe] [^\]\n]+)\]\n/, fecha: '\n[Fim do roteiro]', titulo: (titulo) => titulo },
  { abre: /^\[(Recado do painel)\]\n/, fecha: '\n[Fim do recado]', titulo: (titulo) => titulo },
]);

/** Fica no modo: a Investigação de uma Divergência não troca de modo nem passa para Livre (ADR 0008). */
export const FICA_NA_INVESTIGACAO = 'a Investigação de uma Divergência fica no modo Investigação';
/** A Análise da ficha (#248) não troca de modo: nunca escreve no repositório e a proposta se responde na Ficha. */
export const FICA_NA_ANALISE = 'a Análise da ficha fica no modo Análise: ela só lê e entrega a proposta da Ficha';

/**
 * A Investigação de uma Divergência (spec-investigar-divergencia, 2 e 4): só diagnostica e recomenda pela propor_saida. A sessão é da Ação, sem demanda
 * para o `entregar`, e o que é da máquina da Ação chega pelas leituras do servidor `painel`, nunca por ssh solto.
 */
const INSTRUCAO_DA_DIVERGENCIA = [
  'Você está no modo Investigação do painel, investigando uma Divergência da Mesa: só leitura.',
  '- Pode ler código e rodar comandos de leitura no Mac (git log, rg, db query). O que é da máquina da Ação (o transcript, o clone) chega pelas leituras do servidor painel (mcp__painel__*), não por ssh.',
  '- Não edite arquivos: Write, Edit e NotebookEdit são recusados. Comando fora da lista de leitura pede o OK do dono num cartão; se ele negar, siga sem.',
  '- Escreva os achados na conversa, em markdown, com a evidência: a sessão é da Ação, sem demanda onde guardar uma entrega.',
  '- No fim, recomende a saída pela mcp__painel__propor_saida (resolver com a nota, refazer ou inconclusiva com o que faltou): é ela que aparece no cartão da Divergência. Se ler algo novo, chame de novo: vale a última.',
  '- Não troque de modo nem peça um ato ao dono: você diagnostica e recomenda; quem sai da Divergência é o dono.',
].join('\n');

/**
 * O texto da instrução de um modo de leitura; '' no Livre. `divergencia`: a Investigação de uma Divergência. `ficha`: a
 * Análise da ficha (#248), que entrega só o tipo ficha e não propõe troca de modo.
 */
export function instrucaoDoModo(modo, { divergencia = false, ficha = false } = {}) {
  if (!ehLeitura(modo)) return '';
  if (divergencia && modo === 'investigacao') return INSTRUCAO_DA_DIVERGENCIA;
  const { nome, entrega } = MODOS[modo];
  const outro = modo === 'investigacao' ? 'analise' : 'investigacao';
  return [
    `Você está no modo ${nome} do painel: só leitura.`,
    '- Pode ler código, pesquisar e rodar comandos de leitura (git log, rg, db query, ssh com um comando de leitura).',
    '- Não edite arquivos: Write, Edit e NotebookEdit são recusados. Comando fora da lista de leitura pede o OK do dono num cartão; se ele negar, siga sem.',
    ficha
      ? '- Entregue a proposta da Ficha pela ferramenta mcp__painel__entregar (tipo ficha, Bloco a Bloco, como diz o roteiro). A entrega fica guardada na demanda.'
      : `- Entregue ${entrega} pela ferramenta mcp__painel__entregar (tipo ${TIPOS[modo].join(', ')}), em markdown. A entrega fica guardada na demanda.`,
    !ficha && `- Para mexer em código, chame mcp__painel__propor_modo com modo livre e o motivo; para passar a ${nomeDoModo(outro)}, com modo ${outro}. Depois de propor, encerre o turno e espere o dono decidir.`,
  ].filter(Boolean).join('\n');
}

const bloco = (modo, opcoes) => `${ABRE(nomeDoModo(modo))}\n${instrucaoDoModo(modo, opcoes)}\n${FECHA}`;

const blocoDoRoteiro = ({ titulo, texto }) => `[${titulo}]\n${texto}\n[Fim do roteiro]`;

/**
 * O primeiro pedido de uma sessão, numa mensagem só (um turno): a instrução do modo de leitura, o Roteiro do papel
 * (`roteiro`, src/roteiros.js) e o pedido, nessa ordem. No Livre sem Roteiro, o pedido como veio.
 */
export function primeiroPedido(modo, pedido, { roteiro = null, ...opcoes } = {}) {
  return [ehLeitura(modo) && bloco(modo, opcoes), roteiro && blocoDoRoteiro(roteiro), pedido].filter(Boolean).join('\n\n');
}

/** O Recado do painel (GLOSSARY): o que o painel conta à sessão sem ser um pedido do dono; um item próprio na conversa. */
export const recadoDoPainel = (texto) => `[Recado do painel]\n${texto}\n[Fim do recado]`;

/** A mensagem da troca de modo na mesma sessão. */
export const mensagemDeTroca = (modo) => `${TROCA(nomeDoModo(modo))}\n\n${bloco(modo)}`;

/** O pedido da sessão Livre que nasce de uma de leitura: o seu pedido e, se pedida, a entrega anexada ao fim. */
export function pedidoComEntrega(pedido, entrega) {
  if (!entrega) return pedido;
  return `${pedido}\n\nEntrega da ${nomeDoModo(entrega.modo)}:\n\n${entrega.texto}`;
}

/**
 * Uma mensagem sua → os itens da conversa e o texto que vale como "seu último pedido" (o cartão, as Filas). Cada bloco
 * do começo (a instrução do modo, ou "Modo agora: X" na troca, e o Roteiro) vira um item próprio, e o pedido, outro.
 * @returns {{ itens: object[], visivel: string }}
 */
export function itensDoPedido(texto, em) {
  const troca = TROCA_NO_COMECO.exec(texto);
  let resto = troca ? texto.slice(troca[0].length) : texto;
  const itens = [];
  for (;;) {
    const achado = BLOCOS.map((b) => [b, b.abre.exec(resto)]).find(([, m]) => m);
    const fim = achado ? resto.indexOf(achado[0].fecha, achado[1][0].length) : -1;
    if (fim < 0) break;
    const [b, m] = achado;
    const titulo = troca && !itens.length ? TROCA(troca[1]) : b.titulo(m[1]);
    itens.push({ tipo: 'instrucao', titulo, texto: resto.slice(m[0].length, fim), em });
    resto = resto.slice(fim + b.fecha.length).replace(/^\n\n/, '');
  }
  if (!itens.length) return { itens: [{ tipo: 'voce', texto, em }], visivel: texto };
  if (resto.trim()) itens.push({ tipo: 'voce', texto: resto, em });
  return { itens, visivel: resto.trim() ? resto : itens.at(-1).titulo };
}
