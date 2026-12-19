// A visão Projetos (spec do PR 4; quadros Projetos, Projeto, Ligar, Registros, CelularLista e CelularProjeto): o
// endereço da página, os textos da lista, das sessões e demandas da página, os avisos dos registros e a janela Ligar.
// Puro, sem DOM: projetos-view.js desenha. Nome de projeto nunca diferencia maiúsculas.
import { nomeDoModo, pilulaDoEstado } from './modos.js';
import { nomeLocal } from './nome-local.js';

const PREFIXO = '#/projeto/';
const PREFIXO_DO_CLIENTE = '#/cliente/';
const MINUTO = 60_000;
const HORA = 60 * MINUTO;
const DIA = 24 * HORA;

/** O endereço da página do projeto. */
export const rotaDoProjeto = (nome) => `${PREFIXO}${encodeURIComponent(nome)}`;

function nomeDoEndereco(hash, prefixo) {
  if (!String(hash ?? '').startsWith(prefixo)) return null;
  try {
    return decodeURIComponent(hash.slice(prefixo.length)) || null;
  } catch {
    return null;
  }
}

const SUFIXO_DA_FICHA = '/ficha';

/** "#/projeto/<nome>" → o nome; outro endereço, ou malformado, → null. O nome do projeto nunca tem barra. */
export function projetoDoEndereco(hash) {
  const nome = nomeDoEndereco(hash, PREFIXO);
  return nome && !nome.includes('/') ? nome : null;
}

/** O endereço da subpágina da Ficha do projeto (#236). */
export const rotaDaFicha = (nome) => `${rotaDoProjeto(nome)}${SUFIXO_DA_FICHA}`;

/** "#/projeto/<nome>/ficha" → o nome; outro endereço → null. */
export function fichaDoEndereco(hash) {
  const resto = nomeDoEndereco(hash, PREFIXO);
  const nome = resto?.endsWith(SUFIXO_DA_FICHA) ? resto.slice(0, -SUFIXO_DA_FICHA.length) : '';
  return nome && !nome.includes('/') ? nome : null;
}

/** O endereço da página do Cliente (#233). */
export const rotaDoCliente = (nome) => `${PREFIXO_DO_CLIENTE}${encodeURIComponent(nome)}`;

/** A rota do Cliente na API (GET a página, POST renomeia, `/apagar`). */
export const rotaDoClienteNaApi = (nome, resto = '') => `/api/clientes/${encodeURIComponent(nome)}${resto}`;
/** Onde se responde a proposta da Análise da ficha: a subpágina da Ficha do projeto, ou a página do Cliente (#249). */
export const rotaDaProposta = (demanda) => (demanda.cliente ? rotaDoCliente(demanda.cliente) : rotaDaFicha(demanda.projeto));

/** "#/cliente/<nome>" → o nome; outro endereço, ou malformado, → null. */
export const clienteDoEndereco = (hash) => nomeDoEndereco(hash, PREFIXO_DO_CLIENTE);

const contar = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

/** "agora", "há 4 min", "há 1 h", "ontem", "há 3 dias", "há 3 semanas"; sem marca, "". Aceita ms ou texto ISO. */
export function quandoFoi(marca, agora) {
  const em = typeof marca === 'string' ? Date.parse(marca) : marca;
  if (typeof em !== 'number' || !Number.isFinite(em)) return '';
  const ms = Math.max(0, agora - em);
  if (ms < MINUTO) return 'agora';
  if (ms < HORA) return `há ${Math.floor(ms / MINUTO)} min`;
  if (ms < DIA) return `há ${Math.floor(ms / HORA)} h`;
  if (ms < 2 * DIA) return 'ontem';
  if (ms < 14 * DIA) return `há ${Math.floor(ms / DIA)} dias`;
  return `há ${Math.floor(ms / (7 * DIA))} semanas`;
}

const todos = (grupos) => grupos.flatMap((g) => g.projetos);

/**
 * O topo da lista: "11 projetos de 4 Clientes · 2 esperando você · 4 sessões rodando" (o que é zero não aparece; sem
 * Cliente cadastrado, só os projetos).
 */
export function resumoDaLista(grupos) {
  const projetos = todos(grupos);
  const esperando = projetos.filter((p) => p.suaVez).length;
  const rodando = projetos.reduce((soma, p) => soma + p.rodando, 0);
  const clientes = grupos.filter((g) => g.cliente).length;
  return [
    { texto: contar(projetos.length, 'projeto', 'projetos') + (clientes ? ` de ${contar(clientes, 'Cliente', 'Clientes')}` : '') },
    esperando && { texto: `${esperando} esperando você`, forte: true },
    rodando && { texto: contar(rodando, 'sessão rodando', 'sessões rodando') },
  ].filter(Boolean);
}

export const nomeDoGrupo = (cliente) => cliente ?? 'Sem cliente';

/** "3 projetos · rede oab-vpn": o grupo de um Cliente diz a rede dele (#235); internet é dita sem "rede". */
export function subtituloDoGrupo({ cliente, projetos, rede = 'internet' }) {
  const quantos = projetos.length ? contar(projetos.length, 'projeto', 'projetos') : 'nenhum projeto';
  if (!cliente) return `${quantos} · o Cliente se escolhe na página do projeto`;
  return `${quantos} · ${rede === 'internet' ? rede : `rede ${rede}`}`;
}

/** Cada opção da escolha do Cliente na página do projeto: os Clientes com a conta, o "Sem cliente" e o "Novo cliente…". */
export function opcoesDoCliente(clientes, atual) {
  const marcada = (nome) => (nome === null ? atual == null : String(atual ?? '').toLowerCase() === nome.toLowerCase());
  return [
    ...clientes.map((c) => ({ valor: c.nome, texto: c.nome, conta: c.projetos ? contar(c.projetos, 'projeto', 'projetos') : 'nenhum', marcada: marcada(c.nome) })),
    { valor: null, texto: 'Sem cliente', conta: '', marcada: marcada(null) },
    { novo: true, texto: 'Novo cliente…', conta: '', marcada: false },
  ];
}

/** O Apagar cliente com projetos não pede confirmação: diz por que não dá (o servidor recusa também). */
export function recusaDoApagarCliente(nome, projetos) {
  if (!projetos) return null;
  return projetos === 1
    ? `O Cliente ${nome} ainda tem 1 projeto. Troque o Cliente dele na página do projeto antes de apagar.`
    : `O Cliente ${nome} ainda tem ${projetos} projetos. Troque o Cliente deles na página de cada um antes de apagar.`;
}

/** A conta de um projeto na lista larga, com os números em destaque. */
export function contaDoProjeto({ demandasAbertas, rodando }) {
  const demandas = demandasAbertas
    ? [{ texto: String(demandasAbertas), forte: true }, { texto: demandasAbertas === 1 ? ' demanda aberta' : ' demandas abertas' }]
    : [{ texto: 'nenhuma demanda aberta' }];
  if (!demandasAbertas && !rodando) return { demandas, rodando: null };
  return { demandas, rodando: rodando ? [{ texto: String(rodando), forte: true }, { texto: ' rodando' }] : [{ texto: 'nenhuma rodando' }] };
}

/** A linha do projeto no celular: "2 demandas · 1 rodando · há 4 min" (o que é zero não aparece). */
export function linhaCurtaDoProjeto({ demandasAbertas, rodando, ultimaAtividade }, agora) {
  const partes = [
    demandasAbertas && contar(demandasAbertas, 'demanda', 'demandas'),
    rodando && `${rodando} rodando`,
    quandoFoi(ultimaAtividade, agora),
  ].filter(Boolean);
  return partes.length ? partes.join(' · ') : 'sem atividade';
}

const PALAVRA_DO_STATUS = Object.freeze({ working: 'rodando', waiting: 'esperando você', idle: 'parada', error: 'com erro' });
const CLASSE_DO_STATUS = Object.freeze({ working: 'anda', waiting: 'vez' });
const ORIGEM = Object.freeze({ app: 'app', cli: 'terminal' });
const maquinaDe = (maquina) => maquina ?? nomeLocal();
const daOrigem = (origem) => (ORIGEM[origem] ? `fora do painel · ${ORIGEM[origem]}` : 'fora do painel');

/** Os chips de uma sessão aberta: a do motor diz o modo e o status; a de fora diz de onde veio e se roda ou espera. */
export function chipsDaSessao({ deFora, modo, status, desligada, origem }) {
  if (!deFora) {
    const palavra = desligada ? 'desligada' : PALAVRA_DO_STATUS[status] ?? status;
    return [{ classe: (!desligada && CLASSE_DO_STATUS[status]) || 'parada', texto: `${nomeDoModo(modo)} · ${palavra}` }];
  }
  const fora = { classe: 'fora', texto: daOrigem(origem) };
  return CLASSE_DO_STATUS[status] ? [fora, { classe: CLASSE_DO_STATUS[status], texto: PALAVRA_DO_STATUS[status] }] : [fora];
}

/** O resto da linha da sessão; "ligada a" é seguido do link da demanda (na view). */
export function metaDaSessao({ deFora, maquina, demanda }) {
  if (!deFora) return `${maquinaDe(maquina)} · pelo painel`;
  return `${maquinaDe(maquina)} · ${demanda ? 'ligada a' : 'sem demanda'}`;
}

/** Ao lado do título "Sessões abertas": "3 · 2 rodando". */
export function resumoDasSessoes(sessoes) {
  if (!sessoes.length) return 'nenhuma';
  const rodando = sessoes.filter((s) => s.status === 'working' || s.status === 'waiting').length;
  return rodando ? `${sessoes.length} · ${rodando} rodando` : String(sessoes.length);
}

// "Terminou sem entrega" (#240) usa a cor do terminou: a sessão terminou; o texto diz o que faltou.
const CLASSE_DO_ESTADO = Object.freeze({
  'sua-vez': 'vez', 'em-andamento': 'anda', 'sem-entrega': 'entregue', entregue: 'entregue', parada: 'parada',
});

/** O chip do estado da demanda: "Sua vez · entrega nova" quando a vez é pela entrega sem resposta. */
export function chipDoEstado(estado, entregaNova) {
  return { classe: CLASSE_DO_ESTADO[estado?.estado] ?? 'parada', texto: pilulaDoEstado(estado, entregaNova ? { respondidaEm: null } : null) };
}

/** O caminho até o Detalhe da sessão que terminou sem entrega; null nos outros estados. */
export const detalheDoEstado = (estado) => (estado?.estado === 'sem-entrega' ? `#sessao=${encodeURIComponent(estado.sessaoId)}` : null);

// As Ações da Mesa (spec da Mesa com Ações, 3.9): no lugar das Demandas que a Mesa abria. A cor segue a do selo na Mesa.
const CHIP_DA_ACAO = {
  registrada: ['', 'Registrada'], aguardando: ['', 'Aguardando'], executando: ['anda', 'Executando'], confirmando: ['entregue', 'Confirmando'],
  divergencia: ['erro', '⚠ Divergência'], validada: ['validada', 'Validada'], cancelada: ['', 'Cancelada'], resolvida: ['', 'Resolvida'],
};
const QUEM_DA_ACAO = { mac: 'você, pelo Mac', celular: 'você, pelo celular', auto: 'automática' };
/** Uma Ação da Mesa na página do projeto: o chip do estado e "você, pelo Mac · validada há 2 h". */
export function linhaDaAcao(a, agora) {
  const [classe, texto] = CHIP_DA_ACAO[a.estado] ?? ['', a.estado];
  const quando = a.encerradaEm ? `${texto.toLowerCase()} ${quandoFoi(a.encerradaEm, agora)}` : `pedida ${quandoFoi(a.pedidaEm, agora)}`;
  return { titulo: a.titulo, chip: { classe, texto }, meta: `${QUEM_DA_ACAO[a.quem] ?? a.quem} · ${quando}` };
}
/** O resumo do bloco Ações da Mesa: quantas estão em curso (a Divergência conta). */
export function resumoDasAcoes(acoes) {
  const n = acoes.filter((a) => !['validada', 'cancelada', 'resolvida'].includes(a.estado)).length;
  return n ? `${n} em curso` : 'nenhuma em curso';
}

/** A linha da demanda: "2 sessões (1 de fora) · 1 entrega · aberta há 2 h". */
export function metaDaDemanda({ sessoes, entregas, criadaEm }, agora) {
  const deFora = sessoes.filter((s) => s.deFora).length;
  const quantas = sessoes.length ? `${contar(sessoes.length, 'sessão', 'sessões')}${deFora ? ` (${deFora} de fora)` : ''}` : 'sem sessão';
  const encerrada = sessoes.length && !sessoes.some((s) => s.viva) ? 'encerrada' : '';
  const aberta = quandoFoi(criadaEm, agora);
  return [quantas, encerrada, entregas ? contar(entregas, 'entrega', 'entregas') : '', `aberta ${aberta}`].filter(Boolean).join(' · ');
}

/** O aviso do bloco de registros por motivo do servidor (src/log-job.js); `tentar` mostra "Tentar de novo". */
export function avisoDosRegistros(motivo) {
  if (motivo === 'desligado') {
    return {
      partes: [
        { texto: 'Log-job não configurado. Os projetos funcionam com o que o painel vê; os registros aparecem quando o instalador encontrar ' },
        { codigo: 'LOG_JOB_URL' }, { texto: ' e ' }, { codigo: 'LOG_JOB_API_KEY' }, { texto: '.' },
      ],
      tentar: false,
    };
  }
  if (motivo === 'chave recusada') {
    return { partes: [{ texto: 'O log-job recusou a chave. Confira ' }, { codigo: 'LOG_JOB_API_KEY' }, { texto: ' e reinstale o painel.' }], tentar: false };
  }
  if (motivo === 'fora do ar') return { partes: [{ texto: 'O log-job não respondeu. O resto da página não depende dele.' }], tentar: true };
  return { partes: [{ texto: 'O log-job respondeu algo que o painel não entende.' }], tentar: true };
}

/** O topo da janela Ligar: "Sessão de fora · app · Mac · oabrj-convenios". */
export const cabecaDeLigar = ({ origem, maquina }, projeto) => ['Sessão de fora', ORIGEM[origem], maquinaDe(maquina), projeto].filter(Boolean).join(' · ');

/**
 * O projeto a marcar na Nova demanda: o pedido (sem diferença de maiúsculas); sem pedido, o que já estava, se ainda
 * existe. Pedido sem pasta conhecida dá null: cair noutro projeto abriria a demanda no lugar errado.
 */
export function projetoDePartida(projetos, pedido, antes) {
  const achar = (nome) => (nome ? projetos.find((p) => p.nome.toLowerCase() === nome.toLowerCase())?.nome : undefined);
  if (pedido) return achar(pedido) ?? null;
  return achar(antes) ?? null;
}

// ---------- cadastro (PR 6) ----------

const maiuscula = (texto) => texto.charAt(0).toUpperCase() + texto.slice(1);

/**
 * O estado do cartão de uma máquina no formulário de projeto, a partir da leitura da pasta (GET
 * /api/cadastro/repositorios): { estado, texto, ajuda?, proprio?, tentar? }. `leitura` null = campo vazio; { lendo }
 * = esperando; { invalido: motivo } = o 400 da rota.
 */
export function estadoDaPasta(leitura) {
  if (!leitura) return { estado: 'vazia', texto: 'sem pasta' };
  if (leitura.lendo) return { estado: 'lendo', texto: 'conferindo a pasta…' };
  if (leitura.invalido) return { estado: 'erro', texto: 'caminho inválido', ajuda: `${maiuscula(leitura.invalido)}.` };
  if (leitura.erro) return { estado: 'erro', texto: 'sem resposta', ajuda: `${maiuscula(leitura.erro)}. Dá para salvar mesmo assim.`, tentar: true };
  if (!leitura.existe) {
    return { estado: 'falta', texto: 'pasta não encontrada', ajuda: 'Dá para salvar assim e clonar depois. A Nova demanda só abre nela quando a pasta existir.' };
  }
  const n = leitura.repositorios.length;
  return { estado: 'achou', texto: n ? `pasta encontrada · ${contar(n, 'repositório', 'repositórios')}` : 'pasta encontrada', proprio: leitura.repositorio };
}

/** Um apelido a mais: o texto limpo (sem a vírgula de quem digitou), sem repetir sem diferença de maiúsculas. */
export function comApelido(apelidos, texto) {
  const novo = String(texto).trim().replace(/,+$/, '').trim();
  if (!novo || apelidos.some((a) => a.toLowerCase() === novo.toLowerCase())) return apelidos;
  return [...apelidos, novo];
}

/** O resumo da gaveta "Sem projeto": nomes, ou só pastas quando o log-job não respondeu. */
export function resumoDaGaveta({ linhas, aviso }) {
  if (!linhas.length) return 'nada com atividade nos últimos 90 dias';
  return `${contar(linhas.length, aviso ? 'pasta' : 'nome', aviso ? 'pastas' : 'nomes')} com atividade nos últimos 90 dias`;
}

/** O aviso da gaveta com o log-job fora ou desligado. */
export const avisoDaGaveta = (aviso) => (aviso === 'desligado'
  ? 'Só as pastas: o log-job não está ligado neste painel.'
  : `Só as pastas: o log-job não respondeu (${aviso}). Os nomes dele voltam quando ele responder.`);

/** A linha de baixo do nome na gaveta, em partes ({ texto, forte?, casou? }): o cliente do log-job e se ele é um Cliente. */
export function clienteDaGaveta(linha, aviso) {
  if (aviso) return [{ texto: 'cliente do log-job indisponível' }];
  if (!linha.cliente) return [{ texto: 'o log-job não diz o cliente' }];
  const doLogJob = [{ texto: 'log-job: ' }, { texto: linha.cliente, forte: true }];
  return linha.clienteCadastrado
    ? [...doLogJob, { texto: ' · ' }, { texto: `é o Cliente ${linha.clienteCadastrado}`, casou: true }]
    : [...doLogJob, { texto: ' · nenhum Cliente com esse nome' }];
}

/** Os botões de uma linha da gaveta: com o Cliente cadastrado, o projeto nasce nele; sem, a gaveta oferece criá-lo. */
export function botoesDaGaveta(linha, aviso) {
  const ligar = { acao: 'ligar', texto: 'Ligar a…' };
  if (linha.clienteCadastrado) return [{ acao: 'projeto', texto: `Criar projeto em ${linha.clienteCadastrado}` }, ligar];
  const criarCliente = linha.cliente && !aviso ? [{ acao: 'cliente', texto: `Criar o Cliente ${linha.cliente}` }] : [];
  return [...criarCliente, { acao: 'projeto', texto: 'Criar projeto' }, ligar];
}

/** O Novo projeto que "Criar projeto" abre, a partir de uma linha da gaveta: com o Cliente só se ele está cadastrado. */
export const projetoDaGaveta = (linha) => ({
  nome: linha.nome, cliente: linha.clienteCadastrado ?? null, pastas: Object.fromEntries(linha.pastas.map((p) => [p.maquina, p.caminho])), repositorios: [], apelidos: [],
});

// ---------- bloco Dev-flow (PR 8, 3.13) ----------

const CHAVES_DO_DEVFLOW = Object.freeze([
  { campo: 'na_mesa', de: 'naMesa', nome: 'Na Mesa', dica: 'cria a raia e mede agora' },
  { campo: 'vigiado', de: 'vigiado', nome: 'Repositório vigiado', dica: 'um Aviso por medição com Change nova' },
  { campo: 'auto', de: 'auto', nome: 'Medição automática', dica: 'Fila a cada 20 min' },
]);

/**
 * As linhas do bloco Dev-flow da página do projeto, a partir de GET /api/mesa/repositorios: as raias candidatas deste
 * projeto com topologia, cada uma com as três chaves. `pedido` é o corpo do POST /api/mesa/chaves que vira a chave.
 */
export function linhasDoDevflow(repositorios, projeto) {
  return repositorios
    .filter((r) => r.topologia && r.projeto.toLowerCase() === projeto.toLowerCase())
    .map((r) => ({
      nome: r.nome,
      chaves: CHAVES_DO_DEVFLOW.map(({ campo, de, nome, dica }) => ({
        nome, dica, ligada: r[de] === true, pedido: { projeto: r.projeto, repositorio: r.repositorio, [campo]: r[de] !== true },
      })),
    }));
}
