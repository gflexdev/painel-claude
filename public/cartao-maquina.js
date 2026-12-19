// O cartão de Máquina da filha (#243; quadros Web-Demanda-Cartao e Cel-Demanda-Cartao, docs/interface.md "Demanda"):
// os textos de cada Máquina (da GET /api/escolha), a marcada de partida, o botão, o porquê fora da sugerida e a linha
// que a conversa da principal guarda depois. Puro, sem DOM; cartao-maquina-view.js desenha.
import { nomeDoModo } from './modos.js';
import { quandoFoi } from './projetos.js';

const MAC = 'mac';
const maiuscula = (texto) => texto.charAt(0).toUpperCase() + texto.slice(1);
// O Mac é "o"; as outras Máquinas, "a" (a Máquina), como em src/escolha-maquina.js.
const artigo = (m) => (m.id === MAC ? 'o' : 'a');

/**
 * As três linhas de uma Máquina: as sessões (em alerta acima do limite, que não tira a Máquina da escolha); a Carga da
 * sugerida, "Não sugerida" da elegível ou o motivo (em alerta) da filtrada; e a rede (`alcanca` acende o ponto; a
 * internet não tem teste).
 * @param {object} m uma Máquina da escolha
 * @param {{ sugerida: string | null, rede: { rede: string } }} escolha
 */
export function linhasDaMaquina(m, { sugerida, rede }) {
  let estado = { texto: 'Não sugerida', alerta: false };
  if (!m.elegivel) estado = { texto: maiuscula(m.motivo), alerta: true };
  else if (m.id === sugerida) estado = { texto: maiuscula(m.cargaTexto), alerta: false };
  const nome = rede.rede;
  const linhaDaRede = {
    alcanca: { texto: `alcança a rede: ${nome}`, alcanca: true },
    'nao-alcanca': { texto: `sem ${nome} agora`, alcanca: false },
    'nao-testada': { texto: `rede ${nome} não testada`, alcanca: false },
  }[m.estadoRede] ?? { texto: 'pela internet', alcanca: true };
  const acima = m.sessoes > m.limite;
  const sessoes = { texto: `Sessões: ${m.sessoes} de ${m.limite}${acima ? ', acima do limite' : ''}`, alerta: acima };
  return { sessoes, estado, rede: linhaDaRede };
}

/** A Máquina marcada ao abrir: a sugerida; sem sugestão, o Mac (se tem a pasta), senão a primeira. */
export const marcadaDePartida = ({ sugerida, maquinas }) => sugerida ?? maquinas.find((m) => m.id === MAC)?.id ?? maquinas[0]?.id ?? null;

/** "Abrir na vps-dev", "Abrir no mac-m4 mesmo assim" (fora da sugerida). */
export function textoDoAbrir(marcada, { sugerida }) {
  if (!marcada) return 'Abrir filha';
  return `Abrir ${marcada.id === MAC ? 'no' : 'na'} ${marcada.nome}${marcada.id === sugerida ? '' : ' mesmo assim'}`;
}

/** O porquê embaixo das Máquinas quando a marcada não é a sugerida; null quando é. */
export function avisoDaMarcada(marcada, { sugerida, maquinas }) {
  if (!marcada || marcada.id === sugerida) return null;
  const a = artigo(marcada);
  // Não diz "mais ocupada": no empate o Mac vence, e a outra fica de fora sem estar mais ocupada.
  const porque = marcada.elegivel
    ? `${maiuscula(a)} ${marcada.nome} não é ${a} sugerid${a}.`
    : `${maiuscula(a)} ${marcada.nome} não foi sugerid${a}: ${marcada.motivo}. A filha talvez não abra lá.`;
  const escolhida = maquinas.find((m) => m.id === sugerida);
  return `${porque} ${escolhida ? `A sugerida é ${artigo(escolhida)} ${escolhida.nome}.` : 'Nenhuma Máquina foi sugerida.'}`;
}

/** A linha coral do alto: há quanto a principal espera. */
export function cabecaDoCartao({ desde }, agora) {
  const quando = quandoFoi(desde, agora);
  return `A principal quer abrir uma filha, esperando ${quando === 'agora' ? 'desde agora' : quando}`;
}

/** O modo da filha e onde ela trabalha: o Livre escreve num worktree; os de leitura, no clone. */
export const textoDoModo = (modo) => `${nomeDoModo(modo)}, ${modo === 'livre' ? 'num worktree próprio' : 'só lê no clone'}`;

/** O repositório na tela: a Pasta do projeto (".") pelo nome do projeto. */
export const textoDoRepositorio = (repositorio, projeto) => (repositorio === '.' ? projeto : repositorio);

/** A linha da conversa da principal depois do cartão (item `filha` do motor), em partes ({ texto, forte? }). */
export function linhaDaFilhaNaConversa({ recusa, maquina, titulo, motivo, noMac }) {
  if (recusa) return [{ texto: `Recusada por você: “${motivo}”` }];
  return [{ texto: `Filha aberta ${noMac ? 'no' : 'na'} ` }, { texto: maquina, forte: true }, { texto: ' por você: ' }, { texto: titulo, forte: true }];
}
