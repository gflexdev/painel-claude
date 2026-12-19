// public/analise-ficha.js
// A Análise da ficha do projeto (#248) e a do Cliente (#249) na tela ( quadros Web-Cad-Analise, Cel-Cad-Analise, Web-Cad-Projeto e Cad-Estados):
// o estado dela no bloco Fichas e os textos da proposta na subpágina da Ficha. Puro, sem DOM; a `analise` é a da
// página do projeto (src/projetos-rotas.js).
import { milhar } from './blocos.js';
import { quandoFoi } from './projetos.js';

/** Os Blocos com proposta: os únicos que pedem resposta (src/ficha.js, blocosPropostos). */
export const propostos = (proposta) => proposta.blocos.filter((b) => b.texto);

/**
 * O que o bloco Fichas mostra: 'nenhuma' (o botão Analisar a ficha), 'rodando', 'sem-entrega', 'proposta' (Sua vez)
 * ou 'respondida' (todo Bloco proposto teve resposta). A entrega marcada respondida sem as respostas (a Demanda
 * concluída antes) e a Análise concluída sem proposta voltam a 'nenhuma'.
 */
export function estadoDaAnalise(analise) {
  if (!analise) return 'nenhuma';
  const { proposta, concluida, estado } = analise;
  if (proposta && propostos(proposta).every((b) => proposta.respostas[b.chave])) return 'respondida';
  if (concluida || proposta?.respondidaEm) return 'nenhuma';
  if (proposta) return 'proposta';
  return estado?.estado === 'sem-entrega' ? 'sem-entrega' : 'rodando';
}

const contar = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

/** "A Análise propôs 5 Blocos". */
export const tituloDaProposta = (proposta) => `A Análise propôs ${contar(propostos(proposta).length, 'Bloco', 'Blocos')}`;

/** "2 de 5 respondidos" e a largura da barra. */
export function progressoDaProposta(proposta) {
  const total = propostos(proposta).length;
  const respondidos = propostos(proposta).filter((b) => proposta.respostas[b.chave]).length;
  return { numero: String(respondidos), resto: ` de ${total} respondidos`, largura: `${total ? Math.round((respondidos / total) * 100) : 0}%` };
}

const hora = (marca) => new Date(marca).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const mesmoDia = (a, b) => new Date(a).toDateString() === new Date(b).toDateString();

/** "hoje às 14:32", "ontem às 09:10" ou "18/12 às 15:00". */
export function quandoNaHora(marca, agora) {
  if (mesmoDia(marca, agora)) return `hoje às ${hora(marca)}`;
  if (mesmoDia(marca, agora - 86_400_000)) return `ontem às ${hora(marca)}`;
  return `${new Date(marca).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} às ${hora(marca)}`;
}

/** "3 Blocos aceitos (1 com edição), 1 descartado; 1 Bloco ficou sem proposta." */
export function resumoDasRespostas(proposta) {
  const respostas = Object.values(proposta.respostas).map((r) => r.resposta);
  const aceitos = respostas.filter((r) => r !== 'descartado').length;
  const editados = respostas.filter((r) => r === 'editado').length;
  const descartados = respostas.length - aceitos;
  const semProposta = proposta.blocos.length - propostos(proposta).length;
  const partes = [];
  if (aceitos) partes.push(`${contar(aceitos, 'Bloco aceito', 'Blocos aceitos')}${editados ? ` (${editados} com edição)` : ''}`);
  if (descartados) partes.push(aceitos ? contar(descartados, 'descartado', 'descartados') : contar(descartados, 'Bloco descartado', 'Blocos descartados'));
  const frase = partes.join(', ');
  if (!semProposta) return `${frase}.`;
  return `${frase}; ${contar(semProposta, 'Bloco ficou', 'Blocos ficaram')} sem proposta.`;
}

/** O texto da caixa de quem roda: há quanto tempo a sessão está no Mac. */
export function textoRodando(analise, agora) {
  const ha = quandoFoi(analise.abertaEm, agora);
  return `A sessão roda no Mac do painel${ha === 'agora' ? '' : ` ${ha}`}. A proposta aparece aqui quando ela entregar.`;
}

/**
 * O "Hoje" de um Bloco ao lado do proposto: os dados que o painel lê, uma linha cada (como no quadro), e o texto.
 * @param {object} bloco o da Ficha que a página traz (fichaParaVer)
 */
export function textoDeHoje(bloco) {
  if (bloco.estado === 'nada') return 'Nada específico.';
  if (bloco.estado === 'vazio') return 'Ainda não escrito.';
  const linhas = [
    ...(bloco.rede ? [`rede ${bloco.rede}`] : []),
    ...(bloco.bancos?.length ? [bloco.bancos.join(', ')] : []),
    ...(bloco.repositorios ?? []).filter((r) => r.papel || r.stack).map((r) => `${r.nome}: ${[r.papel, r.stack].filter(Boolean).join(', ')}`),
    ...(bloco.ambientes ?? []).map((a) => `${a.nome}: ${a.url}`),
  ];
  return [...linhas, bloco.texto].filter(Boolean).join('\n');
}

/** O pé da proposta: o teto com o que já foi aceito (já gravado na Ficha). */
export const peDaProposta = (ficha) => `Com o que você já aceitou, a Ficha fica com ${milhar(ficha.caracteres)} de ${milhar(ficha.teto)} caracteres. O que passar do teto não salva: o Bloco diz quanto sobra.`;
