// As Regras pela tela (gflexdev/financas#43): a lista que o "Regras (N)" do Extrato abre, com Editar e Apagar. Puro,
// sem DOM: os textos de cada Regra, o pedido da edição (só o que mudou) e a confirmação de apagar; o
// financas-regras-view.js desenha.
import { erroDaCorrecao, NOMES_DOS_LADOS, plural } from './financas.js';
import { NATUREZAS_DO_EXTRATO } from './financas-extrato.js';

const NATUREZA = Object.fromEntries(NATUREZAS_DO_EXTRATO.map((n) => [n.valor, n.rotulo]));
const SINAL = Object.freeze({ saida: 'só saídas', entrada: 'só entradas' });

/** O link do topo do Extrato: "Regras (N)" depois de ler; "Regras" antes (ou sem resposta). */
export const rotuloDasRegras = (regras) => (Array.isArray(regras) ? `Regras (${regras.length})` : 'Regras');

/**
 * Uma Regra na lista: o trecho, o que decide, os filtros (o lado, o sinal, a conta) e quantas Transações ela decide hoje.
 * @param {object} r a Regra do serviço (GET /api/regras)
 * @param {{ categorias: Map<string, string>, contas: Map<string, string> }} nomes
 */
export function linhaDaRegra(r, { categorias, contas }) {
  const lado = r.side ?? r.categorySide;
  return {
    id: r.id,
    trecho: r.match,
    decide: r.categoryId ? (categorias.has(r.categoryId) ? `Gasto: ${categorias.get(r.categoryId)}` : 'Gasto de uma Categoria') : NATUREZA[r.nature] ?? r.nature,
    filtros: [lado ? NOMES_DOS_LADOS[lado] : 'Casa e GFLEX', SINAL[r.sign], r.accountRef && (contas.get(r.accountRef) ?? 'uma conta')].filter(Boolean).join(' · '),
    alcance: r.decides ? `decide ${plural(r.decides, 'Transação', 'Transações')} hoje` : 'não decide nenhuma Transação hoje',
  };
}

/**
 * O que a edição manda ao serviço (PUT /api/regras/<id>): só os campos que mudaram. Uma Categoria nova troca a natureza
 * e vice-versa no serviço. `lado` e `sinal` vazios limpam o filtro.
 * @returns {{ erro: string, campo: string } | { nada: true } | { corpo: object }}
 */
export function pedidoDaEdicao(regra, { trecho, lado, sinal, natureza, categoriaId }) {
  const match = String(trecho ?? '').trim();
  if (!match) return { erro: 'Escreva o trecho da descrição.', campo: 'trecho' };
  if (!natureza) return { erro: 'Escolha o que a Regra decide.', campo: 'natureza' };
  if (natureza === 'gasto' && !categoriaId) return { erro: 'Escolha a Categoria do Gasto.', campo: 'categoria' };
  const corpo = {};
  if (match !== regra.match) corpo.match = match;
  if ((lado || null) !== regra.side) corpo.side = lado || null;
  if ((sinal || null) !== regra.sign) corpo.sign = sinal || null;
  if (natureza === 'gasto') {
    if (categoriaId !== regra.categoryId) corpo.categoryId = categoriaId;
  } else if (natureza !== regra.nature) corpo.nature = natureza;
  return Object.keys(corpo).length ? { corpo } : { nada: true };
}

/** A pergunta antes de apagar (confirmar()): o que acontece com as Transações que a Regra decide. */
export function confirmacaoDeApagar(linha, regra) {
  const depois = regra.decides
    ? `As ${plural(regra.decides, 'Transação', 'Transações')} que ela decide voltam a ser classificadas sem ela: por outra Regra, pelo automático, pela Pluggy ou em aberto.`
    : 'Ela não decide nenhuma Transação hoje.';
  return { titulo: `Apagar a Regra “${linha.trecho}”?`, texto: `${depois} A Regra apagada não volta.`, manter: 'Manter', botao: 'Apagar a Regra' };
}

export const TEXTOS_DAS_REGRAS = Object.freeze({
  titulo: 'Regras',
  ajuda: 'Cada Regra decide as Transações, antigas e novas, cuja descrição tem o trecho. Para criar uma, use “Criar Regra” ao corrigir uma Transação, ou peça ao agente.',
  vazia: 'Nenhuma Regra ainda',
  vaziaTexto: 'Crie a primeira ao corrigir uma Transação, marcando “Criar Regra”.',
  lendo: 'Lendo as Regras…',
  naoLi: 'Não consegui ler as Regras',
  tentarDeNovo: 'Tentar de novo',
  editar: 'Editar',
  apagar: 'Apagar',
  editarTitulo: 'Editar Regra',
  trecho: 'Trecho da descrição',
  lado: 'Lado',
  osDois: 'Casa e GFLEX',
  sinal: 'Sinal',
  qualquerSinal: 'Saídas e entradas',
  saidas: 'Só saídas',
  entradas: 'Só entradas',
  decide: 'O que a Regra decide',
  categoria: 'Categoria',
  escolhaCategoria: 'Escolha a Categoria',
  cancelar: 'Cancelar',
  salvar: 'Salvar Regra',
  salvando: 'Salvando…',
  salva: 'Regra salva.',
  apagada: 'Regra apagada.',
  valeJa: 'O Extrato e os Gastos já seguem a mudança.',
});

/**
 * Salvar a Regra não deu: a mesma caixa da correção ("Nada foi salvo…", pelo tipo do erro). Só a recusa do serviço é
 * sobre os campos; fora do ar ou sem credencial, conferir os campos não resolve.
 */
export function erroAoSalvarRegra({ tipo, mensagem }) {
  const e = erroDaCorrecao({ tipo, mensagem });
  return tipo === 'recusado' ? { ...e, texto: `${e.texto} Confira os campos e salve de novo.`.trim() } : e;
}
