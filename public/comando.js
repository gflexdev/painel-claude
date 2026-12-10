// Comando ⌘K (quadro "Web · Comando"): achar uma Sessão pelo nome ou projeto e agir nela, ir para uma visão ou abrir
// Nova demanda. Puro, sem DOM: a busca, as ações (com as mesmas rotas dos botões do detalhe) e o teclado.
// O comando-janela.js desenha e executa.
import { textoFeito, textosDoPedido, rotaDaSessao, rotaDoPedido } from './acoes.js';
import { ORDEM_DE_URGENCIA, SITUACOES, situacaoDe, urgenciaDe } from './aparencia.js';
import { maiuscula } from './format.js';
import { VISOES } from './navegacao.js';

/** Texto para comparar: sem acento e em minúsculas, com o índice de cada letra no original (para marcar o trecho). */
export function dobrar(texto) {
  let dobrado = '';
  const origem = [];
  Array.from(String(texto ?? '')).reduce((indice, letra) => {
    const simples = letra.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
    dobrado += simples;
    for (let i = 0; i < simples.length; i += 1) origem.push(indice);
    return indice + letra.length;
  }, 0);
  return { dobrado, origem, tamanho: String(texto ?? '').length };
}

/** [início, fim) do trecho achado no texto original, ou null. `busca` já dobrada. */
export function trechoDe(texto, busca) {
  const { dobrado, origem, tamanho } = dobrar(texto);
  const onde = dobrado.indexOf(busca);
  if (onde < 0) return null;
  const fim = onde + busca.length;
  return [origem[onde], fim < origem.length ? origem[fim] : tamanho];
}

/**
 * As Sessões cujo nome ou projeto contém a busca.
 * @returns {{ sessao: object, trechos: { nome: number[] | null, projeto: number[] | null } }[]}
 */
export function buscarSessoes(sessoes, busca, { limite = Infinity } = {}) {
  const procurada = dobrar(String(busca ?? '').trim()).dobrado;
  // Arquivada fica fora dos quadros: aparece, mas depois das outras.
  const ordem = (sessao) => (sessao.archived ? ORDEM_DE_URGENCIA.length : 0) + urgenciaDe(sessao);
  return sessoes
    .map((sessao) => ({ sessao, trechos: { nome: trechoDe(sessao.name, procurada), projeto: trechoDe(sessao.project, procurada) } }))
    .filter(({ trechos }) => trechos.nome || trechos.projeto)
    .sort((a, b) => ordem(a.sessao) - ordem(b.sessao))
    .slice(0, limite);
}

/** O que a ação faz com o pedido em aberto: os mesmos textos e rota do cartão do detalhe (acoes.js). */
function acaoDoPedido(sessao) {
  const pedido = sessao.permission;
  if (!pedido) return null;
  const textos = textosDoPedido(pedido);
  // A pergunta precisa das escolhas do dono: o comando abre o detalhe, onde ficam as opções.
  if (textos.precisaDeEscolha) {
    return { id: 'responder', rotulo: textos.noComando(pedido), icone: '?', tom: 'esperando', acao: { tipo: 'abrir', sessaoId: sessao.id } };
  }
  return {
    id: 'permitir',
    rotulo: textos.noComando(pedido),
    icone: '✓',
    tom: 'permitir',
    principal: true,
    acao: { tipo: 'post', caminho: rotaDoPedido(pedido.id), corpo: { decision: 'allow' }, feito: textos.feito },
  };
}

/**
 * As ações sobre uma Sessão, na ordem do quadro: o pedido em aberto, Vigiar, Arquivar e Nova demanda filha.
 * Cada uma só aparece quando o botão dela apareceria no detalhe (Situação e chaves dos Ajustes).
 * @param {object} sessao item do snapshot
 * @param {{ launch?: boolean }} features as chaves dos Ajustes do snapshot
 */
export function acoesDaSessao(sessao, features = {}) {
  const viva = sessao.status !== 'ended';
  const vigiada = sessao.watched === true;
  return [
    acaoDoPedido(sessao),
    viva && {
      id: 'vigiar',
      rotulo: vigiada ? 'Parar de vigiar' : 'Vigiar',
      icone: '◉',
      tom: 'vigiar',
      acao: vigiada
        ? { tipo: 'post', caminho: rotaDaSessao(sessao.id, 'unwatch'), feito: textoFeito('unwatch', sessao) }
        : { tipo: 'post', caminho: rotaDaSessao(sessao.id, 'watch'), feito: textoFeito('watch', sessao) },
    },
    {
      id: 'arquivar',
      rotulo: sessao.archived ? 'Desarquivar' : 'Arquivar no painel',
      icone: '↧',
      acao: sessao.archived
        ? { tipo: 'post', caminho: rotaDaSessao(sessao.id, 'unarchive'), feito: textoFeito('unarchive', sessao) }
        : { tipo: 'post', caminho: rotaDaSessao(sessao.id, 'archive'), feito: textoFeito('archive', sessao) },
    },
    // Como o "+ Demanda filha" do detalhe: chave "abrir sessões", Sessão viva, deste Mac ou do motor (em qualquer máquina).
    features.launch === true && viva && (!sessao.machine || sessao.motor) && {
      id: 'filha', rotulo: 'Nova demanda filha', icone: '+', acao: { tipo: 'nova', paiId: sessao.id },
    },
  ].filter(Boolean);
}

/** A palavra à direita da Sessão: o pedido em aberto, "Arquivada" ou a Situação. `situacao` dá a cor (null: apagada). */
function palavraNoComando(sessao) {
  if (sessao.archived) return { texto: 'Arquivada', situacao: null };
  const situacao = situacaoDe(sessao);
  const pedido = sessao.permission && textosDoPedido(sessao.permission).emAberto;
  const nome = SITUACOES[situacao].nome;
  return { texto: pedido || maiuscula(nome), situacao };
}

/** Ícones de texto das visões no "Ir para" (o desenho do menu fica no menu.js). */
const ICONE_DA_VISAO = Object.freeze({ quadros: '▦', agora: '≡', mapa: '○', familias: '⑂', projetos: '▤', mesa: '▥' });

/** Fora do comando, G e esta letra levam à visão (o "Ir para" mostra "G M"); N abre a Nova demanda. */
const LETRA_DA_VISAO = Object.freeze({ quadros: 'q', agora: 'a', mapa: 'm', familias: 'f', projetos: 'p' });
const VISAO_DA_LETRA = Object.freeze(Object.fromEntries(Object.entries(LETRA_DA_VISAO).map(([visao, letra]) => [letra, visao])));
const TECLA_DA_NOVA = 'n';
const teclaDaVisao = (visao) => (LETRA_DA_VISAO[visao] ? `G ${LETRA_DA_VISAO[visao].toUpperCase()}` : undefined);

/** As outras visões e, com a chave "abrir sessões", Nova demanda. Busca que acerta o nome de algum filtra o grupo. */
function irPara(busca, features, visaoAtual) {
  const itens = [
    ...VISOES.filter((v) => v.id !== visaoAtual).map((v) => ({
      id: `visao:${v.id}`, rotulo: v.nome, icone: ICONE_DA_VISAO[v.id] ?? '○', tecla: teclaDaVisao(v.id), acao: { tipo: 'visao', visao: v.id },
    })),
    features.launch === true && {
      id: 'nova', rotulo: 'Nova demanda', icone: '+', tecla: TECLA_DA_NOVA.toUpperCase(), acao: { tipo: 'nova' },
    },
  ].filter(Boolean);
  const procurada = dobrar(String(busca ?? '').trim()).dobrado;
  const achados = procurada ? itens.filter((item) => dobrar(item.rotulo).dobrado.includes(procurada)) : [];
  return achados.length ? achados : itens;
}

const DIA_DA_SEMANA = new Intl.DateTimeFormat('pt-BR', { weekday: 'long' });
const DIA_MES = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit' });
const DIA_MS = 86_400_000;
const meiaNoite = (ms) => { const d = new Date(ms); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); };

/**
 * O dia da última notícia da Sessão, para a linha do comando ("Deploy da API, ontem"): '' se é de hoje (ou sem hora),
 * 'ontem', o dia da semana até 6 dias atrás e, antes disso, a data ("20/11").
 */
export function diaNoComando(ms, agora) {
  if (!Number.isFinite(ms)) return '';
  const dias = Math.round((meiaNoite(agora) - meiaNoite(ms)) / DIA_MS);
  if (dias <= 0) return '';
  if (dias === 1) return 'ontem';
  return dias < 7 ? DIA_DA_SEMANA.format(new Date(ms)) : DIA_MES.format(new Date(ms));
}

/** Quantas Sessões o quadro lista de uma vez. */
export const SESSOES_NO_COMANDO = 6;

/**
 * Tudo o que o comando mostra para a busca: Sessões, ações da Sessão escolhida e "Ir para".
 * @param {{ sessoes: object[], busca: string, features?: object, visaoAtual: string, alvoId?: string | null, agora?: number }} entrada
 *   alvoId: a Sessão cujas ações aparecem (a apontada por último, ou a primeira do primeiro desenho); sem alvoId, a
 *   primeira achada. Se o alvo saiu da lista, não há ações: ⌘↵ nunca vai para outra Sessão sem você ver.
 *   agora: para dizer o dia das Sessões de outro dia.
 * @returns {{ grupos: { id: string, titulo: string, itens: object[] }[], itens: object[], semSessao: boolean }}
 *   `itens` é a lista plana, na ordem dos grupos, que as setas percorrem.
 */
export function itensDoComando({ sessoes, busca, features = {}, visaoAtual, alvoId = null, agora = Date.now() }) {
  const achadas = buscarSessoes(sessoes, busca, { limite: SESSOES_NO_COMANDO });
  const alvo = alvoId ? achadas.find((r) => r.sessao.id === alvoId)?.sessao ?? null : achadas[0]?.sessao ?? null;
  const grupos = [
    achadas.length && {
      id: 'sessoes',
      titulo: 'Sessões',
      itens: achadas.map(({ sessao, trechos }) => ({
        id: `sessao:${sessao.id}`,
        rotulo: sessao.name,
        sessao,
        trechos,
        quando: diaNoComando(sessao.lastEventAt, agora),
        palavra: palavraNoComando(sessao),
        acao: { tipo: 'abrir', sessaoId: sessao.id },
      })),
    },
    alvo && {
      id: 'acoes',
      titulo: `Ações para ${alvo.name}`,
      itens: acoesDaSessao(alvo, features).map((acao) => ({ ...acao, id: `acao:${acao.id}` })),
    },
    { id: 'ir', titulo: 'Ir para', itens: irPara(busca, features, visaoAtual) },
  ].filter(Boolean);
  return { grupos, itens: grupos.flatMap((g) => g.itens), semSessao: achadas.length === 0 };
}

/** Mac, iPhone e iPad usam ⌘; o resto, Ctrl. `plataforma`: navigator.userAgentData.platform ou navigator.platform. */
export const ehMac = (plataforma) => /mac|iphone|ipad|ipod/i.test(String(plataforma ?? ''));

/** A tecla de comando da plataforma (⌘ no Mac, Ctrl fora dele) está apertada. */
const comMod = (evento, mac) => (mac ? evento.metaKey === true : evento.ctrlKey === true);

/** ⌘K (Ctrl+K fora do Mac) abre e fecha o comando. */
export function ehAtalhoDoComando(evento, mac) {
  return String(evento.key).toLowerCase() === 'k' && comMod(evento, mac) && !evento.shiftKey && !evento.altKey;
}

/**
 * Atalho do painel fora do comando (o comando-janela.js ignora quando há campo com foco ou janela modal aberta).
 * @param {{ key: string, metaKey?: boolean, ctrlKey?: boolean, altKey?: boolean, repeat?: boolean }} evento
 * @param {{ depoisDoG: boolean }} estado depoisDoG: a tecla anterior foi o G, há pouco
 * @returns {{ tipo: 'g' } | { tipo: 'visao', visao: string } | { tipo: 'nova' } | null}
 */
export function atalhoDoPainel(evento, { depoisDoG }) {
  if (evento.metaKey || evento.ctrlKey || evento.altKey || evento.repeat) return null;
  const letra = String(evento.key).toLowerCase();
  if (depoisDoG && VISAO_DA_LETRA[letra]) return { tipo: 'visao', visao: VISAO_DA_LETRA[letra] };
  if (letra === 'g') return { tipo: 'g' };
  return letra === TECLA_DA_NOVA ? { tipo: 'nova' } : null;
}

/** O índice depois de uma seta (passo 1 ou -1), com volta; sem nenhum marcado, ↓ vai ao primeiro e ↑ ao último. */
export function moverNaLista(indice, total, passo) {
  const de = indice < 0 ? (passo > 0 ? -1 : 0) : indice;
  return (de + passo + total) % total;
}

/**
 * O que uma tecla faz no campo de busca do comando (o Esc fecha pelo próprio <dialog>).
 * @param {{ indice: number, total: number, mac?: boolean }} lista indice: o item escolhido (-1: nenhum)
 * @returns {{ tipo: 'mover', indice: number } | { tipo: 'agir' | 'principal' | 'prender' } | null}
 */
export function teclaDoComando(evento, { indice, total, mac = false }) {
  if (evento.key === 'Tab') return { tipo: 'prender' };
  if (evento.key === 'Enter') {
    if (comMod(evento, mac)) return { tipo: 'principal' };
    return indice >= 0 && indice < total ? { tipo: 'agir' } : null;
  }
  const passo = { ArrowDown: 1, ArrowUp: -1 }[evento.key];
  if (!passo || total === 0) return null;
  return { tipo: 'mover', indice: moverNaLista(indice, total, passo) };
}
