// Linha da família (visão Famílias): a Sessão principal, as Sessões filhas, os Subagentes de cada uma e os pedidos
// que esperam você, em etapas ligadas por fios. Puro, sem DOM: o linha-familia-view.js desenha.
// Usa só o que o snapshot já traz (parentId, subagents com início e fim, permission, since, firstPrompt, startedAt).
import { ORDEM_DE_URGENCIA, aparenciaDe, situacaoDe } from './aparencia.js';
import { groupFamilies } from './families.js';
import { maiuscula } from './format.js';

/** O que o Claude quer, pela ferramenta: o nome do cartão "Você" e o verbo. A que não está aqui aparece pelo nome. */
const PEDIDO_DA_FERRAMENTA = Object.freeze({
  Bash: ['Aprovar comando', 'quer rodar'],
  Edit: ['Aprovar edição', 'quer editar'],
  MultiEdit: ['Aprovar edição', 'quer editar'],
  Write: ['Aprovar edição', 'quer editar'],
  NotebookEdit: ['Aprovar edição', 'quer editar'],
  Read: ['Aprovar leitura', 'quer ler'],
  WebFetch: ['Aprovar acesso à web', 'quer usar a web'],
  WebSearch: ['Aprovar acesso à web', 'quer usar a web'],
  Task: ['Aprovar subagente', 'quer chamar'],
  Agent: ['Aprovar subagente', 'quer chamar'],
});

/**
 * O pedido em aberto em palavras: o nome do cartão ("Aprovar comando"), a ação que vai na palavra ("Aprovar") e a
 * frase sem quem pede ("quer rodar: git push"). O alvo é o `tool` do pedido sem o nome da ferramenta na frente.
 * @param {{ kind: string, toolName?: string, tool?: string }} pedido
 */
export function oQuePede({ kind, toolName = '', tool = '' }) {
  if (kind === 'question') return { nome: 'Responder pergunta', acao: 'Responder', frase: 'tem uma pergunta' };
  if (kind === 'plan') return { nome: 'Aprovar plano', acao: 'Aprovar plano', frase: 'quer seguir um plano' };
  const [nome, verbo] = toolName.startsWith('mcp__')
    ? ['Aprovar conector', 'quer usar um conector']
    : PEDIDO_DA_FERRAMENTA[toolName] ?? [`Aprovar ${toolName || 'ferramenta'}`, `quer usar ${toolName || 'uma ferramenta'}`];
  const alvo = tool.startsWith(`${toolName}: `) ? tool.slice(toolName.length + 2) : tool;
  return { nome, acao: 'Aprovar', frase: alvo && alvo !== toolName ? `${verbo}: ${alvo}` : verbo };
}

/**
 * Subagente não tem Situação nem Clawd: só a palavra de como ele está e a cor dela (o `tom`).
 * O snapshot só traz os vivos; um que já parou aparece como terminado.
 */
const TOM_DO_SUBAGENTE = Object.freeze({ waiting: 'esperando', working: 'rodando' });
const PALAVRA_DO_TOM = Object.freeze({ esperando: 'Esperando você', rodando: 'Rodando', terminou: 'Terminou' });

/** O pai de cada membro: o último antes dele um nível acima (a ordem de groupFamilies é a da árvore). */
function paisDosMembros(members) {
  const pilha = [];
  return members.map(({ session, level }) => {
    pilha.length = level;
    const pai = level > 0 ? pilha[level - 1] ?? null : null;
    pilha[level] = session.id;
    return pai;
  });
}

/** A etapa "Você" de um pedido em aberto da Sessão; `quem` é quem pede (a Sessão ou o ◇ Subagente). */
function etapaDoPedido(sessao, paiId, quem) {
  const { nome, acao, frase } = oQuePede(sessao.permission);
  return {
    id: `${paiId}/pedido`,
    tipo: 'decisao',
    rotulo: 'Você',
    paiId,
    sessaoId: sessao.id,
    situacao: null,
    nome,
    agora: `${quem} ${frase}`,
    palavra: 'Esperando você',
    tom: 'esperando',
    acao,
    pedido: frase,
    emCurso: false,
    // O pedido chegou quando a Sessão passou a esperar você.
    desde: sessao.since ?? null,
  };
}

/** A etapa da própria Sessão: a principal (sem pai) ou uma filha. */
function etapaDaSessao(sessao, paiId) {
  const { situacao, nome } = aparenciaDe(sessao);
  return {
    id: sessao.id,
    tipo: paiId ? 'filha' : 'principal',
    rotulo: paiId ? 'Filha' : 'Sessão principal',
    paiId,
    sessaoId: sessao.id,
    situacao,
    nome: sessao.name,
    agora: maiuscula(sessao.detail ?? ''),
    palavra: maiuscula(nome),
    tom: situacao,
    emCurso: situacao === 'rodando',
    desde: sessao.since ?? null,
  };
}

/** A etapa de um Subagente que a Sessão chamou. */
function etapaDoSubagente(sessao, subagente) {
  const tom = TOM_DO_SUBAGENTE[subagente.status] ?? 'terminou';
  return {
    id: `${sessao.id}/${subagente.id}`,
    tipo: 'subagente',
    rotulo: 'Subagente',
    paiId: sessao.id,
    sessaoId: sessao.id,
    situacao: null,
    nome: subagente.type,
    // O que ele faz agora; sem isso, o que pediram a ele.
    agora: maiuscula(subagente.detail || subagente.description || ''),
    descricao: subagente.description ?? '',
    palavra: PALAVRA_DO_TOM[tom],
    tom,
    emCurso: subagente.status === 'working',
    // Rodando: o tempo desde que começou; terminado: quanto durou.
    desde: subagente.startedAt ?? null,
    ate: subagente.endedAt ?? null,
  };
}

/** O Subagente dono do pedido em aberto da Sessão (o do tipo que espera, senão o primeiro do tipo), ou null. */
function subagenteDoPedido(sessao) {
  const tipo = sessao.permission?.agentType;
  if (!tipo) return null;
  const subagentes = sessao.subagents ?? [];
  return subagentes.find((a) => a.type === tipo && a.status === 'waiting') ?? subagentes.find((a) => a.type === tipo) ?? null;
}

/**
 * Etapas da família, em profundidade: cada Sessão, o pedido dela, as filhas e os Subagentes que ela chamou
 * (com o pedido do Subagente logo depois dele). `tom` é a cor da palavra; `desde` é o começo do tempo do cartão.
 * @param {Array<{ session: object, level: number }>} members os membros de groupFamilies (a principal primeiro)
 */
export function etapasDaFamilia(members) {
  const pais = paisDosMembros(members);
  const filhasDe = (id) => members.filter((_, i) => pais[i] === id).map((m) => m.session);

  const daSessao = (sessao, paiId) => {
    const doSubagente = subagenteDoPedido(sessao);
    const pedidoDela = sessao.permission && !doSubagente ? [etapaDoPedido(sessao, sessao.id, sessao.name)] : [];
    const subagentes = (sessao.subagents ?? []).flatMap((subagente) => {
      const etapa = etapaDoSubagente(sessao, subagente);
      return subagente === doSubagente ? [etapa, etapaDoPedido(sessao, etapa.id, `◇ ${subagente.type}`)] : [etapa];
    });
    return [
      etapaDaSessao(sessao, paiId),
      ...pedidoDela,
      ...filhasDe(sessao.id).flatMap((filha) => daSessao(filha, sessao.id)),
      ...subagentes,
    ];
  };
  return arrumar(daSessao(members[0].session, null));
}

/** Tipo do fio pela etapa onde ele chega: anda quando ela está rodando; coral quando é um pedido seu. */
const tipoDoFio = (etapa) => {
  if (etapa.tipo === 'decisao') return 'pedido';
  return etapa.emCurso ? 'vivo' : 'quieto';
};

/**
 * Lugar de cada etapa na Linha: coluna = distância da principal; linha = as folhas uma embaixo da outra, na
 * ordem da árvore, e cada etapa na altura do meio entre a primeira e a última que vêm depois dela.
 */
function arrumar(etapas) {
  const porId = new Map(etapas.map((e) => [e.id, e]));
  const filhos = (id) => etapas.filter((e) => e.paiId === id);
  const colunas = new Map();
  const linhas = new Map();
  let folhas = 0;
  const visitar = (etapa, coluna) => {
    colunas.set(etapa.id, coluna);
    const depois = filhos(etapa.id);
    depois.forEach((f) => visitar(f, coluna + 1));
    linhas.set(etapa.id, depois.length
      ? (linhas.get(depois[0].id) + linhas.get(depois[depois.length - 1].id)) / 2
      : folhas++);
  };
  visitar(etapas[0], 0);
  const arrumadas = etapas.map((e) => ({ ...e, coluna: colunas.get(e.id), linha: linhas.get(e.id) }));
  const fios = arrumadas.filter((e) => e.paiId && porId.has(e.paiId))
    .map((e) => ({ de: e.paiId, para: e.id, tipo: tipoDoFio(e) }));
  return { etapas: arrumadas, fios };
}

/**
 * A Árvore (e a folha do celular, quadro Cel-Familia): o pedido não é uma etapa à parte, fica em quem pede.
 * Quem pede ganha a ação na palavra ("Aprovar"), a frase do pedido no lugar do que faz e `pedindo`.
 */
export function etapasDaArvore(etapas) {
  const pedidos = new Map(etapas.filter((e) => e.tipo === 'decisao').map((e) => [e.paiId, e]));
  return etapas.filter((e) => e.tipo !== 'decisao').map((e) => {
    const pedido = pedidos.get(e.id);
    return pedido ? { ...e, palavra: pedido.acao, agora: maiuscula(pedido.pedido), tom: 'esperando', pedindo: true } : e;
  });
}

/** Peso de cada etapa na Lista: pedidos seus, depois as Sessões na ordem de urgência, por fim os Subagentes. */
const pesoNaLista = (etapa) => {
  if (etapa.tipo === 'decisao') return -1;
  if (etapa.tipo === 'subagente') return ORDEM_DE_URGENCIA.length;
  return ORDEM_DE_URGENCIA.indexOf(etapa.situacao);
};

/** A Lista: as etapas por quem precisa de você primeiro (empate: a ordem da árvore), com o nome de quem a chamou. */
export function listaDaFamilia(etapas) {
  const nomes = new Map(etapas.map((e) => [e.id, e.nome]));
  return etapas
    .map((e) => ({ ...e, de: e.paiId ? nomes.get(e.paiId) ?? null : null }))
    .sort((a, b) => pesoNaLista(a) - pesoNaLista(b));
}

const contar = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

/** Números pequenos por extenso, como no canvas ("duas filhas", "três subagentes"); de onze em diante, o número. */
const POR_EXTENSO = Object.freeze({
  f: ['nenhuma', 'uma', 'duas', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez'],
  m: ['nenhum', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez'],
});
const porExtenso = (n, genero) => POR_EXTENSO[genero][n] ?? String(n);
const contarPorExtenso = (n, genero, um, varios) => `${porExtenso(n, genero)} ${n === 1 ? um : varios}`;

const subagentesDe = (sessao) => sessao.subagentCount ?? sessao.subagents?.length ?? 0;

/** A frase da cabeça na tela larga: quem a principal abriu e chamou, e como ler os fios. */
function fraseDaFamilia(members) {
  const filhas = members.filter((m) => m.level === 1).length;
  const netas = members.length - 1 - filhas;
  const daPrincipal = subagentesDe(members[0].session);
  const dasFilhas = members.slice(1).reduce((soma, m) => soma + subagentesDe(m.session), 0);
  let frase = `A sessão principal abriu ${contarPorExtenso(filhas, 'f', 'filha', 'filhas')}`;
  if (netas) frase += `, que ${filhas === 1 ? 'abriu' : 'abriram'} mais ${porExtenso(netas, 'f')}`;
  if (daPrincipal) frase += ` e chamou ${contarPorExtenso(daPrincipal, 'm', 'subagente', 'subagentes')}`;
  if (dasFilhas) {
    const quem = filhas + netas === 1 ? 'a filha chamou' : 'as filhas chamaram';
    frase += `; ${quem} ${daPrincipal ? `mais ${porExtenso(dasFilhas, 'm')}` : contarPorExtenso(dasFilhas, 'm', 'subagente', 'subagentes')}`;
  }
  return `${frase}. Os fios mostram quem trabalha para quem; os pontos andam nos fios de quem está trabalhando agora.`;
}

/**
 * Cabeça da família aberta: a seção ("Famílias, painel"), o nome da principal, o tamanho dela (celular), a frase
 * (tela larga) e quem espera você.
 */
export function resumoDaFamilia(members) {
  const principal = members[0].session;
  const filhas = members.length - 1;
  const subagentes = members.reduce((soma, m) => soma + subagentesDe(m.session), 0);
  const esperando = members.filter((m) => situacaoDe(m.session) === 'esperando').length;
  return {
    secao: principal.project ? `Famílias, ${principal.project}` : 'Famílias',
    titulo: principal.name,
    texto: `Família com ${contar(filhas, 'filha', 'filhas')}${subagentes ? ` e ${contar(subagentes, 'subagente', 'subagentes')}` : ''}`,
    frase: fraseDaFamilia(members),
    alerta: esperando
      ? `${contar(esperando, 'sessão', 'sessões')} desta família ${esperando === 1 ? 'espera' : 'esperam'} você.`
      : '',
  };
}

/**
 * Quanto tempo o cartão tem: "agora", "40 s", "12 min", "1 h 05", "3 d". Vazio sem começo.
 * @param {number | null} desde em ms
 * @param {number} agora relógio do servidor, em ms
 */
export function tempoDaEtapa(desde, agora) {
  if (!Number.isFinite(desde)) return '';
  return agora - desde < 10_000 ? 'agora' : duracao(agora - desde);
}

/** Um intervalo em palavras curtas: "5 s", "12 min", "1 h 05", "3 d". */
function duracao(ms) {
  const segundos = Math.max(0, Math.round(ms / 1000));
  if (segundos < 60) return `${segundos} s`;
  const minutos = Math.floor(segundos / 60);
  if (minutos < 60) return `${minutos} min`;
  const horas = Math.floor(minutos / 60);
  if (horas < 48) return minutos % 60 ? `${horas} h ${String(minutos % 60).padStart(2, '0')}` : `${horas} h`;
  return `${Math.floor(horas / 24)} d`;
}

const dois = (n) => String(n).padStart(2, '0');

/** Ano, mês, dia, hora e minuto de um instante no fuso pedido (sem fuso, o do aparelho). */
function partesDaData(ms, fuso) {
  const partes = new Intl.DateTimeFormat('en-US', {
    timeZone: fuso, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric',
  }).formatToParts(ms);
  return Object.fromEntries(partes.filter((p) => p.type !== 'literal').map((p) => [p.type, Number(p.value)]));
}

/**
 * A hora em que o pedido foi enviado: "14:02"; de outro dia, "06/12 14:02". Vazio sem hora.
 * @param {number | null} ms
 * @param {number} agora relógio do servidor, em ms
 * @param {string} [fuso] para os testes; na tela, o do aparelho
 */
export function horaDoPedido(ms, agora, fuso) {
  if (!Number.isFinite(ms)) return '';
  const quando = partesDaData(ms, fuso);
  const hoje = partesDaData(agora, fuso);
  const hora = `${dois(quando.hour)}:${dois(quando.minute)}`;
  const mesmoDia = ['year', 'month', 'day'].every((p) => quando[p] === hoje[p]);
  return mesmoDia ? hora : `${dois(quando.day)}/${dois(quando.month)} ${hora}`;
}

/**
 * O tempo no pé do cartão: o pedido inicial mostra a hora em que foi enviado; o que terminou, quanto durou;
 * o resto, há quanto tempo está como está.
 * @param {{ tipo: string, desde: number | null, ate?: number | null }} etapa
 * @param {number} agora relógio do servidor, em ms
 * @param {string} [fuso] para os testes
 */
export function tempoDoCartao(etapa, agora, fuso) {
  if (etapa.tipo === 'pedido') return horaDoPedido(etapa.desde, agora, fuso);
  if (Number.isFinite(etapa.desde) && Number.isFinite(etapa.ate)) return duracao(etapa.ate - etapa.desde);
  return tempoDaEtapa(etapa.desde, agora);
}

/** O primeiro pedido numa linha só. Marcação que o app põe no lugar do pedido (`<command-name>…`) não é pedido. */
export function pedidoNumaLinha(texto) {
  const linha = String(texto ?? '').replace(/\s+/g, ' ').trim();
  return linha.startsWith('<') ? '' : linha;
}

/**
 * A Linha com a coluna Pedido (quadro Web-Familia): o nó "Você" com o primeiro pedido da principal e a hora em que
 * ela abriu, ligado a ela e na mesma altura; o resto anda uma coluna. Sem primeiro pedido, a família como veio.
 * @param {{ etapas: object[], fios: object[] }} familia de etapasDaFamilia
 * @param {{ id: string, firstPrompt?: string | null, startedAt?: number | null }} principal a Sessão principal
 */
export function pedidoNaLinha(familia, principal) {
  const texto = pedidoNumaLinha(principal.firstPrompt);
  if (!texto) return familia;
  const daPrincipal = familia.etapas.find((e) => e.id === principal.id);
  const pedido = {
    id: `${principal.id}/pedido-inicial`,
    tipo: 'pedido',
    rotulo: 'Você',
    paiId: null,
    sessaoId: principal.id,
    situacao: null,
    nome: 'Pedido inicial',
    agora: texto,
    palavra: 'Enviado',
    tom: 'enviado',
    emCurso: false,
    desde: principal.startedAt ?? null,
    coluna: 0,
    linha: daPrincipal.linha,
  };
  return {
    etapas: [pedido, ...familia.etapas.map((e) => ({ ...e, coluna: e.coluna + 1 }))],
    fios: [{ de: pedido.id, para: principal.id, tipo: 'quieto' }, ...familia.fios],
  };
}

/** As famílias do painel, na ordem do membro mais urgente de cada uma (Sessões soltas ficam de fora). */
export const familiasDoPainel = (sessoes) => groupFamilies(sessoes).filter((item) => item.kind === 'family');

/** A família que fica aberta: a guardada enquanto existir; senão a primeira (a mais urgente); null sem família. */
export function familiaAberta(familias, guardada) {
  return familias.find((f) => f.id === guardada)?.id ?? familias[0]?.id ?? null;
}

/** Os jeitos de ver a família aberta; trocar de jeito não troca de família. */
export const MODOS = Object.freeze([
  Object.freeze({ id: 'linha', nome: 'Linha' }),
  Object.freeze({ id: 'arvore', nome: 'Árvore' }),
  Object.freeze({ id: 'lista', nome: 'Lista' }),
]);

/** O modo guardado no aparelho; valor estranho cai na Linha. */
export const modoGuardado = (valor) => (MODOS.some((m) => m.id === valor) ? valor : MODOS[0].id);

/** No celular a família é sempre a Árvore (quadro Cel-Familia); o modo guardado volta na tela larga. */
export const modoNaTela = (modo, celular) => (celular ? 'arvore' : modoGuardado(modo));

/** Largura do cartão de cada tipo na Linha, em px (quadro Web-Familia): a principal maior, Subagente e pedidos menores. */
export const LARGURA_DA_ETAPA = Object.freeze({ pedido: 200, principal: 240, filha: 220, subagente: 200, decisao: 200 });

/**
 * Canto de cima à esquerda e largura de cada etapa na Linha, em px. Cada coluna tem a largura do maior cartão dela e
 * começa `vao` depois da anterior; as linhas têm `altura`.
 * @returns {Map<string, { x: number, y: number, w: number }>}
 */
export function lugaresDaLinha(etapas, { vao, altura, larguras = LARGURA_DA_ETAPA }) {
  const total = Math.max(0, ...etapas.map((e) => e.coluna)) + 1;
  const largurasDasColunas = Array.from({ length: total }, (_, coluna) => Math.max(
    0, ...etapas.filter((e) => e.coluna === coluna).map((e) => larguras[e.tipo]),
  ));
  const inicios = largurasDasColunas.reduce((xs, largura, i) => [...xs, i === 0 ? 0 : xs[i - 1] + largurasDasColunas[i - 1] + vao], []);
  return new Map(etapas.map((e) => [e.id, { x: inicios[e.coluna], y: e.linha * altura, w: larguras[e.tipo] }]));
}

/** Folga para a ponta da seta não entrar no cartão. */
const PONTA = 6;

/**
 * O fio de uma etapa a outra: curva do meio da direita de `de` ao meio da esquerda de `para`, deitada nas pontas.
 * @param {{ x: number, y: number, w: number, h: number }} de
 * @param {{ x: number, y: number, w: number, h: number }} para
 */
export function caminhoDoFio(de, para) {
  const ax = de.x + de.w;
  const ay = de.y + de.h / 2;
  const bx = para.x;
  const by = para.y + para.h / 2;
  const meio = (bx - ax) / 2;
  return `M${ax} ${ay} C ${ax + meio} ${ay}, ${bx - meio} ${by}, ${bx - PONTA} ${by}`;
}

/** "a", "a e b", "a, b e c". */
const juntar = (partes) => (partes.length < 2 ? partes.join('') : `${partes.slice(0, -1).join(', ')} e ${partes.at(-1)}`);

/** O que cada tipo de etapa põe no título da coluna, nesta ordem. */
const NA_COLUNA = Object.freeze([['filha', 'filhas'], ['subagente', 'subagentes'], ['decisao', 'decisões']]);

/** Colunas de um cartão só, com o nome dele. */
const COLUNA_DE_UM = Object.freeze({ pedido: 'Pedido', principal: 'Principal' });

/** Títulos das colunas da Linha: o Pedido, a principal e, depois, o que há em cada coluna ("Subagentes e decisões"). */
export function colunasDaLinha(etapas) {
  const total = Math.max(0, ...etapas.map((e) => e.coluna)) + 1;
  return Array.from({ length: total }, (_, coluna) => {
    const tipos = new Set(etapas.filter((e) => e.coluna === coluna).map((e) => e.tipo));
    const deUm = Object.keys(COLUNA_DE_UM).find((tipo) => tipos.has(tipo));
    if (deUm) return COLUNA_DE_UM[deUm];
    return maiuscula(juntar(NA_COLUNA.filter(([tipo]) => tipos.has(tipo)).map(([, nome]) => nome)));
  });
}
