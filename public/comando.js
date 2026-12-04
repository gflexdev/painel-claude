// Comando ⌘K (quadro "Web · Comando"): achar uma Sessão pelo nome ou projeto e agir nela, ir para uma visão ou abrir
// Nova sessão. Puro, sem DOM: a busca, as ações (com as mesmas rotas dos botões do detalhe) e o teclado.
// O comando-janela.js desenha e executa.
import { ORDEM_DE_URGENCIA, SITUACOES, situacaoDe, urgenciaDe } from './aparencia.js';
import { VISOES } from './navegacao.js';

/** Texto para comparar: sem acento e em minúsculas, com o índice de cada letra no original (para marcar o trecho). */
function dobrar(texto) {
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

/** [início, fim) do trecho achado no texto original, ou null. */
function trechoDe(texto, busca) {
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

/** Rota de ação da Sessão, a mesma de session-actions.js (`/api/sessions/:id/<acao>`). */
const rotaDaSessao = (id, acao) => `/api/sessions/${encodeURIComponent(id)}/${acao}`;

/** O que a ação faz com o pedido em aberto; as respostas do detail.js (REQUEST_COPY). */
function acaoDoPedido(sessao) {
  const pedido = sessao.permission;
  if (!pedido) return null;
  // A pergunta precisa das escolhas do dono: o comando abre o detalhe, onde ficam as opções.
  if (pedido.kind === 'question') {
    return { id: 'responder', rotulo: 'Responder a pergunta', icone: '?', tom: 'esperando', acao: { tipo: 'abrir', sessaoId: sessao.id } };
  }
  const plano = pedido.kind === 'plan';
  const rotulo = plano ? 'Aprovar o plano' : `Permitir ${pedido.toolName === 'Bash' || !pedido.toolName ? 'o comando' : pedido.toolName}`;
  return {
    id: 'permitir',
    rotulo,
    icone: '✓',
    tom: 'permitir',
    principal: true,
    acao: {
      tipo: 'post',
      caminho: `/api/permissions/${encodeURIComponent(pedido.id)}`,
      corpo: { decision: 'allow' },
      feito: plano ? '✓ Plano aprovado.' : '✓ Permitido. O Claude segue.',
    },
  };
}

/**
 * As ações sobre uma Sessão, na ordem do quadro: o pedido em aberto, Vigiar, Arquivar e Nova sessão filha.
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
        ? { tipo: 'post', caminho: rotaDaSessao(sessao.id, 'unwatch'), feito: '✓ Não é mais vigiada: esta sessão não manda Aviso.' }
        : { tipo: 'post', caminho: rotaDaSessao(sessao.id, 'watch'), feito: '✓ Vigiada: chega um Aviso quando ela terminar, der erro ou esperar você.' },
    },
    {
      id: 'arquivar',
      rotulo: sessao.archived ? 'Desarquivar' : 'Arquivar no painel',
      icone: '↧',
      acao: sessao.archived
        ? { tipo: 'post', caminho: rotaDaSessao(sessao.id, 'unarchive'), feito: '✓ Desarquivada: volta aos quadros e ao mapa.' }
        : { tipo: 'post', caminho: rotaDaSessao(sessao.id, 'archive'), feito: '✓ Arquivada no painel (o app do Claude não muda). Some dos quadros e do mapa; volta se pedir algo a você.' },
    },
    // Como o "+ sessão filha" do detalhe: chave "abrir sessões", Sessão viva e deste Mac.
    features.launch === true && viva && !sessao.machine && {
      id: 'filha', rotulo: 'Nova sessão filha', icone: '+', acao: { tipo: 'nova', paiId: sessao.id },
    },
  ].filter(Boolean);
}

const PEDIDO_EM_ABERTO = Object.freeze({ permission: 'Aprovar comando', plan: 'Aprovar plano', question: 'Responder pergunta' });

/** O texto à direita da Sessão: o pedido em aberto, "Arquivada" ou a Situação. `situacao` dá a cor (null: apagada). */
function estadoDe(sessao) {
  if (sessao.archived) return { texto: 'Arquivada', situacao: null };
  const situacao = situacaoDe(sessao);
  const pedido = sessao.permission && (PEDIDO_EM_ABERTO[sessao.permission.kind] ?? PEDIDO_EM_ABERTO.permission);
  const nome = SITUACOES[situacao].nome;
  return { texto: pedido || nome.charAt(0).toUpperCase() + nome.slice(1), situacao };
}

/** Ícones de texto das visões no "Ir para" (o desenho do menu fica no menu.js). */
const ICONE_DA_VISAO = Object.freeze({ quadros: '▦', agora: '≡', mapa: '○', familias: '⑂' });

/** As outras visões e, com a chave "abrir sessões", Nova sessão. Busca que acerta o nome de algum filtra o grupo. */
function irPara(busca, features, visaoAtual) {
  const itens = [
    ...VISOES.filter((v) => v.id !== visaoAtual).map((v) => ({
      id: `visao:${v.id}`, rotulo: v.nome, icone: ICONE_DA_VISAO[v.id] ?? '○', acao: { tipo: 'visao', visao: v.id },
    })),
    features.launch === true && { id: 'nova', rotulo: 'Nova sessão', icone: '+', acao: { tipo: 'nova' } },
  ].filter(Boolean);
  const procurada = dobrar(String(busca ?? '').trim()).dobrado;
  const achados = procurada ? itens.filter((item) => dobrar(item.rotulo).dobrado.includes(procurada)) : [];
  return achados.length ? achados : itens;
}

/** Quantas Sessões o quadro lista de uma vez. */
export const SESSOES_NO_COMANDO = 6;

/**
 * Tudo o que o comando mostra para a busca: Sessões, ações da Sessão escolhida e "Ir para".
 * @param {{ sessoes: object[], busca: string, features?: object, visaoAtual: string, alvoId?: string | null }} entrada
 *   alvoId: a Sessão cujas ações aparecem (a apontada por último); sem ela (ou fora da busca), a primeira achada.
 * @returns {{ grupos: { id: string, titulo: string, itens: object[] }[], itens: object[], semSessao: boolean }}
 *   `itens` é a lista plana, na ordem dos grupos, que as setas percorrem.
 */
export function itensDoComando({ sessoes, busca, features = {}, visaoAtual, alvoId = null }) {
  const achadas = buscarSessoes(sessoes, busca, { limite: SESSOES_NO_COMANDO });
  const alvo = achadas.find((r) => r.sessao.id === alvoId)?.sessao ?? achadas[0]?.sessao ?? null;
  const grupos = [
    achadas.length && {
      id: 'sessoes',
      titulo: 'Sessões',
      itens: achadas.map(({ sessao, trechos }) => ({
        id: `sessao:${sessao.id}`,
        rotulo: sessao.name,
        sessao,
        trechos,
        estado: estadoDe(sessao),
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
  const de = indice < 0 ? (passo > 0 ? -1 : 0) : indice;
  return { tipo: 'mover', indice: (de + passo + total) % total };
}
