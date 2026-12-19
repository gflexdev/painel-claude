// Painel: conexão com o Mac, a casca (menu de vidro, topo com os contadores, hora no rodapé do menu) e as visões.
// Cada visão do menu (navegacao.js) abre uma tela da tabela TELAS daqui.
import { ligarClawd } from './clawd-estrelas.js';
import { aplicarAnimacoes, montarPreferencias } from './preferencias-aparelho.js';
import { accessLoginNeeded, createApi, readToken, saveToken } from './api.js';
import { createDetail } from './detail.js';
import { renderUso } from './uso-cartao.js';
import { createTiles } from './tiles.js';
import { createGridView } from './grid-view.js';
import { createAgora } from './agora-view.js';
import { createListaCompacta } from './lista-compacta-view.js';
import { FOLGA_DO_MENU_ABERTO, LARGURA_DA_LISTA, ladoDoDetalhe, listaCompacta as linhasDaLista } from './lista-compacta.js';
import { enderecoDaSessao, sessaoDaRota } from './sessao-rota.js';
import { atalhosLigados } from './preferencias-aparelho.js';
import { visibleSessions } from './groups.js';
import { contarFilas, enderecoComFila, filaDoEndereco, naFila, vazioDaFila } from './filas.js';
import { createFilas } from './filas-menu.js';
import { createTopbar } from './topbar.js';
import { createSettingsDialog } from './settings-dialog.js';
import { createCarga } from './carga.js';
import { createPushSettings } from './push-settings.js';
import { createPairSettings } from './pair-settings.js';
import { createLauncher } from './session-actions.js';
import { buildTree } from './orbit.js';
import { createOrbit } from './orbit-view.js';
import { createLinhaFamilia } from './linha-familia-view.js';
import { createFamiliaFolha } from './familia-folha.js';
import { createProjetosView } from './projetos-view.js';
import { createProjetoForm } from './projeto-form.js';
import { createLigar } from './ligar-janela.js';
import { clienteDoEndereco, fichaDoEndereco, projetoDoEndereco } from './projetos.js';
import { createMesaView } from './mesa-view.js';
import { createFichaView } from './mesa-ficha-view.js';
import { mesaDoEndereco } from './mesa.js';
import { createAuditoriaView } from './auditoria-view.js';
import { ENDERECO_DA_AUDITORIA, ehAuditoria } from './auditoria.js';
import { createFinancasView } from './financas-view.js';
import { ENDERECO_DE_FINANCAS, ehFinancas } from './financas.js';
import { createDemandaView } from './demanda-view.js';
import { demandaDaRota } from './demanda.js';
import { pintarSituacao, sessionFromHash } from './format.js';
import { esquecerPreferenciasAntigas, readPref, writePref } from './prefs.js';
import { MIDIA_DO_CELULAR, VISOES, VISAO_INICIAL, menuGuardado, menuNoTrilho, rodapeDoMenu, telaDaVisao, visaoComArtigo, visaoInicial, visaoNoCelular, voltarPara } from './navegacao.js';
import { createMenu } from './menu.js';
import { createComando } from './comando-janela.js';
import { contadoresDoTopo } from './contadores.js';
import { cbSvg, tituloDaPagina } from './marca.js';
import { estadoDoPalco, textoDoPalco } from './vazio.js';
import { createPalcoVazio } from './vazio-view.js';
import { definirNomeLocal } from './nome-local.js';

const TICK_MS = 1000;
const $ = (id) => document.getElementById(id);
const ui = {
  grid: $('grid'),
  agora: $('agora'),
  listaCompacta: $('lista-compacta'),
  orbit: $('orbit'),
  empty: $('empty'),
  link: $('link'),
  clock: $('clock'),
  conexao: $('menu-conexao'),
  titulo: $('visao-titulo'),
  contadores: $('contadores'),
  offline: $('offline'),
  uso: $('menu-uso'),
  offlineText: $('offline-text'),
  tokenForm: $('token-form'),
  tokenInput: $('token-input'),
};

let token = readToken();
let snapshot = { sessions: [], features: {} };
let shown = [];
/** As Sessões visíveis antes da fila ligada: os contadores do topo e o título contam todas, não só as da fila. */
let visiveis = [];
let clockOffset = 0;
let lastContactAt = null;
/** Desde quando o SSE não fala com o Mac (null com ele falando) e quando o painel tenta de novo: o palco sem conexão. */
let semConexaoDesde = null;
let proximaTentativaEm = null;
let orbit = null;

const serverNow = () => Date.now() + clockOffset;
const PAGE_VERSION = document.querySelector('meta[name="painel-version"]')?.content ?? '';
const RELOAD_KEY = 'painel-claude-reloaded-for';

/** O Mac foi atualizado depois que esta página abriu: recarrega (uma vez por versão, para não entrar em laço). */
function reloadIfOutdated(serverVersion) {
  if (!serverVersion || serverVersion === PAGE_VERSION) return false;
  let already = null;
  try { already = sessionStorage.getItem(RELOAD_KEY); } catch { /* sem storage */ }
  if (already === serverVersion) return false;
  try { sessionStorage.setItem(RELOAD_KEY, serverVersion); } catch { /* segue */ }
  location.reload();
  return true;
}

esquecerPreferenciasAntigas();
aplicarAnimacoes();
ligarClawd();
// A marca: CB animado no menu (e no topo do celular) e parado no Sobre. O SVG é uma constante do próprio painel, sem dado de fora.
document.querySelectorAll('.brand-mark').forEach((marca) => { marca.innerHTML = cbSvg({ animado: true }); });
$('sobre-marca').innerHTML = cbSvg();
const api = createApi(() => token);
/** O formulário de projeto (PR 6): a lista, a página e a Nova demanda abrem o mesmo. */
const projetoForm = createProjetoForm({ api, dialog: $('projeto-janela'), confirmacao: $('projeto-confirm') });
/** O Editar de um projeto pelo nome (a Nova demanda só tem o nome): as pastas e os nomes vêm da página dele. */
async function editarProjeto(nome) {
  const { projeto, pastas } = await api.get(`/api/projetos/${encodeURIComponent(nome)}`);
  return projetoForm.abrir({ projeto: { ...projeto, pastas: Object.fromEntries(pastas.map((p) => [p.maquina, p.caminho])) } });
}
// A sessão da demanda nova abre no detalhe: a conversa começa a aparecer ali.
const launcher = createLauncher({
  api,
  onOpened: (id) => openSession(id),
  features: () => snapshot.features ?? {},
  aoCadastrar: (nome) => (nome ? editarProjeto(nome) : projetoForm.abrir()),
});
const settings = createSettingsDialog({ api });
/** Palco sem sessão (#56): abertura, vazio (com Nova demanda) e sem conexão, com os loops. */
const palco = createPalcoVazio({ raiz: ui.empty, aoAgir: () => launcher.open() });
const detail = createDetail({
  api,
  serverNow,
  sessions: () => snapshot.sessions,
  features: () => snapshot.features ?? {},
  launcher,
  aoAbrir: (id) => openSession(id),
  aoFechar: () => voltarDaSessao(),
  idsDaLista: () => (lado === 'lista' ? listaCompacta.ids() : linhasDaLista(shown).linhas.map((linha) => linha.id)),
  nomeDoVoltar: () => voltarPara(menu.atual()),
  // Marca nos quadros, na Agora e no mapa a sessão aberta no painel lateral.
  onOpenChange: (id) => {
    // Fechou sem passar pelo endereço (o voltar do Android numa tela aberta sem toque): o endereço sai também.
    if (id == null && sessaoDaRota(location.hash)) sairDoEndereco();
    // Fechando: a visão volta e o foco vai para a Sessão que estava aberta (a lista em que ele estava some).
    const marcada = id == null ? TELAS[telaDaVisao(menu.atual())].raiz.querySelector('[data-selected]') : null;
    marcarTrilho();
    tiles.select(id);
    agora.marcar(id);
    orbit?.select(id);
    arrumarDetalhe(id, marcada);
    renderCounters();
  },
});
/**
 * Abrir uma Sessão: o endereço #/sessao/<id> (ADR 0010). Vindo de uma visão, entra no histórico (o voltar do Chrome, e
 * o do Android, volta a ela); já no Detalhe, trocar de Sessão (lista, J e K, Família) só troca o endereço.
 */
function openSession(id) {
  const session = snapshot.sessions.find((s) => s.id === id);
  const endereco = location.pathname + location.search + enderecoDaSessao(id);
  if (sessaoDaRota(location.hash)) history.replaceState(history.state, '', endereco);
  else history.pushState({ sessaoDe: menu.atual() }, '', endereco);
  detail.open(id, session);
}

/** Tira o endereço da Sessão: com a visão de origem no histórico, volta a ela; sem ela (link, Aviso), só o apaga. */
function sairDoEndereco() {
  if (history.state?.sessaoDe) history.back();
  else history.replaceState(null, '', location.pathname + location.search);
}

/** Sair do Detalhe: o voltar fecha pelo hashchange; sem a visão de origem, fecha aqui. */
function voltarDaSessao() {
  const voltando = Boolean(history.state?.sessaoDe);
  sairDoEndereco();
  if (!voltando) detail.close();
}

/** O endereço #/sessao/<id> (link, Aviso, voltar e avançar do Chrome): abre a Sessão; outro endereço fecha o Detalhe. */
let navegouAqui = false;
function abrirSessaoDaRota() {
  const id = sessaoDaRota(location.hash);
  if (!id) {
    if (detail.openId()) detail.close();
    return;
  }
  if (id === detail.openId() || !lastContactAt) return;
  // De um link ou Aviso, sem a visão de origem no histórico, a lista volta para a Agora (decisão 12).
  if (!history.state?.sessaoDe) {
    if (navegouAqui) history.replaceState({ sessaoDe: menu.atual() }, '', location.href);
    else if (menu.atual() !== 'agora') menu.marcar('agora');
  }
  detail.open(id, snapshot.sessions.find((s) => s.id === id));
  // A Sessão que não está no painel: a tela diz que ela sumiu, em vez de esperar o próximo snapshot.
  detail.onSnapshot(snapshot);
}
const tiles = createTiles({
  serverNow,
  onClick: (tile) => {
    // Quadrado de família fechada: o toque abre a família no lugar; o detalhe abre pelos quadrados de dentro.
    if (tile.closedFamily) gridView.openFamily(tile.id);
    else openSession(tile.id);
  },
});
const gridView = createGridView({ grid: ui.grid, tiles, onChange: () => render() });
/** Celular (#58): a família abre numa folha de baixo, com a Agora à vista em cima. */
const familiaFolha = createFamiliaFolha({ onOpen: openSession });
const agora = createAgora({
  raiz: ui.agora, serverNow, aoAbrir: openSession, aoAbrirFamilia: (id) => familiaFolha.abrir(id, shown),
});
/** Visão escolhida no menu; vale por aparelho (a chave é a do antigo modo de ver: a Grade guardada vira Agora). */
const VISAO_KEY = 'painel-claude-modo';
/** Celular: o menu vira gaveta (o ☰ do topo), e o painel abre na Agora. */
const celular = window.matchMedia(MIDIA_DO_CELULAR);
/**
 * Menu aberto ou fechado (o trilho só com os ícones): quem decide é o dono, pelo botão do alto do menu, e a escolha
 * fica guardada no aparelho. Nem o Mapa, nem o detalhe aberto, nem a janela estreita mexem nele.
 */
const MENU_KEY = 'painel-claude-menu';
let menuEscolhido = menuGuardado(readPref(MENU_KEY, null));
const botaoDoMenu = $('menu-alternar');
const menuAberto = () => !celular.matches && menuEscolhido === 'aberto';
function marcarTrilho() {
  const trilho = menuNoTrilho({ celular: celular.matches, menu: menuEscolhido });
  document.body.toggleAttribute('data-trilho', trilho);
  const rotulo = trilho ? 'Abrir o menu' : 'Fechar o menu';
  botaoDoMenu.setAttribute('aria-expanded', String(!trilho));
  botaoDoMenu.setAttribute('aria-label', rotulo);
  botaoDoMenu.title = rotulo;
}
botaoDoMenu.addEventListener('click', () => {
  // No celular o mesmo botão, no alto da gaveta, só a fecha.
  if (celular.matches) {
    fecharGaveta();
    return;
  }
  menuEscolhido = menuEscolhido === 'aberto' ? 'fechado' : 'aberto';
  writePref(MENU_KEY, menuEscolhido);
  render();
});
/**
 * Celular: o menu inteiro numa gaveta que entra pela esquerda, aberta pelo ☰ do topo. Aberta, o resto da tela fica
 * inerte e o véu escurece; o véu, o Esc, o botão do alto e escolher uma visão a fecham, e o foco volta ao ☰.
 */
const botaoDaGaveta = $('topo-menu');
const veuDaGaveta = $('menu-veu');
const foraDaGaveta = () => [document.querySelector('.palco')];
function abrirGaveta() {
  // Vazio, não toggleAttribute: abrir enquanto ela ainda sai ("saindo") também a traz de volta.
  document.body.setAttribute('data-gaveta', '');
  veuDaGaveta.hidden = false;
  foraDaGaveta().forEach((no) => { no.inert = true; });
  botaoDaGaveta.setAttribute('aria-expanded', 'true');
  // O foco vai à visão aberta (os Quadros, primeiros da lista, não aparecem no celular).
  const menuNo = $('menu');
  (menuNo.querySelector('.menu-item[aria-current="page"]') ?? menuNo.querySelector('.menu-item[data-visao="agora"]'))?.focus();
}
function fecharGaveta() {
  if (!document.body.hasAttribute('data-gaveta') || document.body.dataset.gaveta === 'saindo') return;
  // Ela sai animada (celular.css): o resto da tela volta já, e a gaveta some quando a saída acaba. Sem animação
  // (movimento reduzido, tela larga), getAnimations vem vazio e ela some na hora.
  document.body.dataset.gaveta = 'saindo';
  foraDaGaveta().forEach((no) => { no.inert = false; });
  botaoDaGaveta.setAttribute('aria-expanded', 'false');
  botaoDaGaveta.focus();
  const saidas = [$('menu'), veuDaGaveta].flatMap((no) => no.getAnimations()).map((a) => a.finished);
  Promise.allSettled(saidas).then(() => {
    // Reaberta no meio da saída: fica.
    if (document.body.dataset.gaveta !== 'saindo') return;
    document.body.removeAttribute('data-gaveta');
    veuDaGaveta.hidden = true;
  });
}
botaoDaGaveta.addEventListener('click', abrirGaveta);
veuDaGaveta.addEventListener('click', fecharGaveta);
$('menu').addEventListener('keydown', (event) => { if (event.key === 'Escape') fecharGaveta(); });
// Escolher uma visão fecha a gaveta. O que abre janela (Máquinas, Ajustes, ⌘K) a deixa aberta embaixo: fechar a
// janela devolve o foco ao item, dentro da gaveta.
$('menu').addEventListener('click', (event) => {
  if (event.target.closest('.menu-item[data-visao]')) fecharGaveta();
});

/**
 * Uma visão escolhida no menu ou no ⌘K: os dois marcam a mesma, e ela fica guardada no aparelho. Projetos
 * abre a lista; `projeto` (só o endereço #/projeto/<nome> passa) abre a página dele.
 */
function escolherVisao(visao, projeto = null) {
  // Escolher uma visão no menu sai do Detalhe (no lugar dele no histórico).
  if (sessaoDaRota(location.hash)) {
    history.replaceState(null, '', location.pathname + location.search);
    detail.close();
  }
  // A página da Demanda abre por cima da visão: escolher uma visão sai dela.
  if (demandaDaRota(location.hash)) history.replaceState(null, '', location.pathname + location.search);
  writePref(VISAO_KEY, visao);
  menu.marcar(visao);
  // A página de um projeto é endereço: sem ela pedida, o endereço sai (e o menu na página volta à lista).
  if (!projeto && (projetoDoEndereco(location.hash) || fichaDoEndereco(location.hash) || clienteDoEndereco(location.hash))) history.replaceState(null, '', location.pathname + location.search);
  if (visao === 'projetos') projetos.abrir(projeto);
  // A Mesa também é endereço (#/mesa/<raia>/<caixa>): entrar abre o que ele diz; sair o tira.
  if (visao === 'mesa') mesa.abrir(mesaDoEndereco(location.hash));
  else if (mesaDoEndereco(location.hash)) history.replaceState(null, '', location.pathname + location.search);
  // A Auditoria é endereço (#/auditoria, o link do Aviso de alarme): entrar o põe; sair o tira.
  if (visao === 'auditoria' && !ehAuditoria(location.hash)) history.replaceState(null, '', location.pathname + location.search + ENDERECO_DA_AUDITORIA);
  else if (visao !== 'auditoria' && ehAuditoria(location.hash)) history.replaceState(null, '', location.pathname + location.search);
  // Finanças também é endereço (#/financas, o link do Aviso de finanças).
  if (visao === 'financas' && !ehFinancas(location.hash)) history.replaceState(null, '', location.pathname + location.search + ENDERECO_DE_FINANCAS);
  else if (visao !== 'financas' && ehFinancas(location.hash)) history.replaceState(null, '', location.pathname + location.search);
  render();
}
const menu = createMenu({
  lista: $('menu-visoes'),
  liquido: $('menu-liquido'),
  inicial: visaoInicial({ guardada: readPref(VISAO_KEY, VISAO_INICIAL), celular: celular.matches }),
  aoEscolher: escolherVisao,
});
// A janela estreitou até virar celular: os Quadros não cabem nele, então a Agora entra (sem mudar a guardada).
// Nos dois sentidos desenha de novo: a fila ligada no menu só filtra fora do celular.
celular.addEventListener('change', () => {
  const visao = celular.matches ? visaoNoCelular(menu.atual()) : menu.atual();
  if (visao !== menu.atual()) menu.marcar(visao);
  // Voltou a ser tela larga: a gaveta não existe lá.
  if (!celular.matches) fecharGaveta();
  render();
});
const topbar = createTopbar({ api, openDetail: openSession, onLaunch: () => launcher.open() });
/**
 * Filas do menu: Esperando você, Vigiadas e Agendadas filtram a visão aberta; Arquivadas abre a lista. A Fila ligada
 * fica no endereço (?fila=vigiadas; o #sessao= segue abrindo o detalhe): recarregar mantém e o link pode ser guardado.
 */
const filas = createFilas({
  lista: $('menu-filas'),
  chip: $('topo-fila'),
  inicial: filaDoEndereco(location.search),
  aoMudar: (fila) => {
    history.replaceState(null, '', location.pathname + enderecoComFila(location.search, fila) + location.hash);
    render();
  },
  aoArquivadas: () => topbar.abrirArquivadas(),
});
/** Comando ⌘K: acha uma sessão e age nela pelas mesmas rotas e janelas dos botões. */
const comando = createComando({
  api,
  sessoes: () => snapshot.sessions,
  features: () => snapshot.features ?? {},
  visao: () => menu.atual(),
  aoAbrirSessao: openSession,
  aoIrPara: escolherVisao,
  aoNovaSessao: (pai) => launcher.open(pai ? { parent: pai } : {}),
});
/** Carga das Máquinas: medidor no topo; "ver sessões" fecha o modal e volta aos quadros. */
const carga = createCarga({ api });
/** Avisos neste aparelho (Web Push): vale por aparelho, por isso fica fora das chaves do Mac. */
const pushSettings = createPushSettings({ api, root: $('settings-push') });
montarPreferencias($('settings-preferencias'));
const pairSettings = createPairSettings({ api, root: $('settings-pair'), dialog: $('settings') });
/** Ajustes no Mac, Este aparelho fora dele: pelo ⚙ do rodapé do menu (no celular, na gaveta). */
function abrirAjustes() {
  settings.open(snapshot.features);
  pushSettings.refresh();
  pairSettings.refresh();
}
$('settings-button').addEventListener('click', abrirAjustes);

function renderMap() {
  orbit ??= createOrbit({
    stage: ui.orbit,
    onOpenSession: (session) => openSession(session.id),
    pinned: () => gridView.pinned(),
  });
  orbit.render(buildTree(shown));
  orbit.select(detail.openId());
}

/** Famílias (#50): a família aberta em Linha, Árvore ou Lista; tocar numa etapa abre a Sessão dela. */
const linhaFamilia = createLinhaFamilia({ raiz: $('familias'), serverNow, onOpen: openSession });

function renderGrid() {
  gridView.render(shown);
  tiles.select(detail.openId());
}

/**
 * Quadros e Agora com o detalhe aberto (#70, quadro Web-Detalhe): a lista compacta ao lado dele, ou só o detalhe
 * abaixo de 1100 px. `lado` é o de lista-compacta.js#ladoDoDetalhe, guardado para desenhar de novo só quando muda.
 */
const listaCompacta = createListaCompacta({ raiz: ui.listaCompacta, aoAbrir: openSession, aoVoltar: () => voltarDaSessao() });
let lado = null;
const ladoAgora = () => ladoDoDetalhe({
  detalheAberto: detail.openId() != null, largura: window.innerWidth, menuAberto: menuAberto(),
});
/** A dica embaixo da lista compacta (quadro Web-Sessao), só com os atalhos de uma tecla ligados. */
const dicaDaLista = () => (atalhosLigados() ? `J e K trocam de Sessão. Esc volta para ${visaoComArtigo(menu.atual())}.` : '');
/** O foco estava no que sumiu ao trocar a visão pela lista (ou o contrário, ou no detalhe que fechou). */
function focoPerdido() {
  const foco = document.activeElement;
  if (!foco || foco === document.body) return false;
  return foco.checkVisibility ? !foco.checkVisibility({ visibilityProperty: true }) : foco.offsetParent === null;
}

function arrumarDetalhe(id, marcada) {
  if (ladoAgora() === lado) {
    listaCompacta.marcar(id);
    return;
  }
  render();
  // Abrir já põe o foco no detalhe (dialog.show); isto cobre a lista que some ao estreitar e o detalhe que fecha.
  if (!focoPerdido()) return;
  if (lado === 'cheio') $('detail-name').focus();
  else if (!lado) marcada?.focus();
}
// A janela passou do ponto em que a lista cabe (com o trilho ou com o menu aberto) ou de 900 px (o celular).
[LARGURA_DA_LISTA, LARGURA_DA_LISTA + FOLGA_DO_MENU_ABERTO, 900].map((px) => `(min-width: ${px}px)`).forEach((midia) => {
  window.matchMedia(midia).addEventListener('change', () => arrumarDetalhe(detail.openId(), null));
});

function renderAgora() {
  agora.desenhar(shown);
  agora.marcar(detail.openId());
}

/**
 * As telas que desenham as visões: `raiz` é o elemento que aparece, `desenhar` põe as sessões nele e `sair`
 * (opcional) roda quando outra tela entra. Para ligar uma visão nova: ponha a raiz no
 * index.html, a entrada aqui com o mesmo nome e troque o `tela` da visão em navegacao.js.
 */
const ligar = createLigar({ api });
const projetos = createProjetosView({
  raiz: $('projetos'),
  api,
  features: () => snapshot.features ?? {},
  agora: serverNow,
  aoNova: (projeto) => launcher.open({ projeto }),
  aoLigar: (pedido) => ligar.open(pedido),
  form: projetoForm,
  confirmacao: $('projeto-confirm'),
});

/** A Mesa do Dev-flow (PR 8): lê GET /api/mesa ao abrir e quando o carimbo `snapshot.mesa.versao` muda. */
const ficha = createFichaView({
  api, agora: serverNow, leitura: (raia) => mesa.raia(raia), agir: (raia, botao) => mesa.agir(raia, botao), daMesa: () => mesa.daMesa(),
});
const mesa = createMesaView({ raiz: $('mesa'), api, agora: serverNow, versao: () => snapshot.mesa?.versao ?? null, ficha });

/** A Auditoria (#138): relê GET /api/auditoria quando a conta de alarmes abertos do snapshot muda. */
const auditoria = createAuditoriaView({ raiz: $('auditoria'), api, agora: serverNow, versao: () => snapshot.auditoria?.alarmes ?? 0 });

/** Finanças: relê GET /api/financas ao abrir e a cada minuto com a tela aberta. */
const financas = createFinancasView({ raiz: $('financas'), api, agora: serverNow });

/**
 * A página da Demanda (#242): uma tela fora do menu, em #/demanda/<id>, por cima da visão de onde abriu. O ‹ volta a
 * essa visão pelo histórico; aberta de um link de fora, só tira o endereço.
 */
const demanda = createDemandaView({
  raiz: $('demanda'),
  api,
  agora: serverNow,
  features: () => snapshot.features ?? {},
  sessoes: () => snapshot.sessions,
  nomeDoVoltar: () => (history.state?.demandaDe === 'sessao' ? 'Sessão' : VISOES.find((v) => v.id === menu.atual()).nome),
  aoAbrir: openSession,
  janelaDaFilha: $('filha-janela'),
  aoVoltar: () => {
    if (history.state?.demandaDe) return history.back();
    history.replaceState(null, '', location.pathname + location.search);
    return render();
  },
});

const TELAS = {
  quadros: { raiz: ui.grid, desenhar: renderGrid },
  agora: { raiz: ui.agora, desenhar: renderAgora },
  mapa: { raiz: ui.orbit, desenhar: renderMap, sair: () => orbit?.pause() },
  familias: { raiz: $('familias'), desenhar: () => linhaFamilia.render(shown) },
  projetos: { raiz: $('projetos'), desenhar: () => projetos.desenhar() },
  mesa: { raiz: $('mesa'), desenhar: () => mesa.desenhar(), sair: () => mesa.sair() },
  auditoria: { raiz: $('auditoria'), desenhar: () => auditoria.desenhar(), sair: () => auditoria.sair() },
  financas: { raiz: $('financas'), desenhar: () => financas.desenhar(), sair: () => financas.sair() },
  demanda: { raiz: $('demanda'), desenhar: () => demanda.desenhar(demandaDaRota(location.hash)) },
};

function render() {
  // No celular o menu (e as Filas) não aparece: nenhuma fila filtra o que se vê lá.
  visiveis = visibleSessions(snapshot.sessions);
  shown = naFila(visiveis, celular.matches ? null : filas.atual());
  filas.atualizar(contarFilas(snapshot.sessions));
  const visao = menu.atual();
  const naDemanda = Boolean(demandaDaRota(location.hash));
  const tela = naDemanda ? TELAS.demanda : TELAS[telaDaVisao(visao)];
  const asking = !ui.tokenForm.hidden;
  lado = ladoAgora();
  document.body.dataset.visao = visao;
  if (lado) document.body.dataset.detalheLado = lado;
  else delete document.body.dataset.detalheLado;
  marcarTrilho();
  ui.titulo.textContent = naDemanda ? 'Demanda' : VISOES.find((v) => v.id === visao).nome;
  // Com o detalhe ao lado, a lista compacta (ou nada, abaixo de 1100 px) fica no lugar da visão; fechar o detalhe a traz de volta.
  const raizAberta = lado ? null : tela.raiz;
  new Set(Object.values(TELAS).map((t) => t.raiz)).forEach((raiz) => { raiz.hidden = asking || raiz !== raizAberta; });
  ui.listaCompacta.hidden = asking || lado !== 'lista';
  topbar.update(snapshot);
  menu.contar('mesa', snapshot.mesa?.suaVez ?? 0);
  menu.alarmar('auditoria', snapshot.auditoria?.alarmes ?? 0);
  Object.values(TELAS).forEach((t) => { if (t !== tela) t.sair?.(); });
  const nomeDaVisao = VISOES.find((v) => v.id === visao).nome;
  if (lado === 'lista') listaCompacta.desenhar(shown, detail.openId(), { origem: nomeDaVisao, voltar: voltarPara(visao), dica: dicaDaLista() });
  else if (!lado) tela.desenhar();
  familiaFolha.desenhar(shown);
  renderPalco();
  renderCounters();
}

/**
 * O que ocupa o palco quando não há sessão para mostrar (vazio.js). Vai no render (as Sessões mudaram) e no tick
 * (o texto sem conexão conta os segundos até a próxima tentativa).
 */
function renderPalco() {
  const contexto = {
    agora: Date.now(),
    jaConectou: lastContactAt !== null,
    semConexaoDesde,
    proximaTentativaEm,
    podeAbrir: Boolean(snapshot.features?.launch),
  };
  const estado = estadoDoPalco({
    ...contexto, pedindoToken: !ui.tokenForm.hidden, accessLogin, sessoes: shown.length,
  });
  // Fila ligada e vazia: o palco diz o que é a fila ("Ninguém espera você."), não "Nenhuma sessão aberta".
  const daFila = estado === 'vazio' && !celular.matches ? vazioDaFila(filas.atual()) : null;
  palco.mostrar(estado, estado ? daFila ?? textoDoPalco(estado, contexto) : undefined);
}

/**
 * Contadores do topo: um por Situação (contadores.js), contados sobre as Sessões visíveis. Uma fila ligada no menu
 * filtra a visão, não o pulso do topo: com "Vigiadas" ligada, quem espera você continua contado lá em cima.
 */
const counterNodes = new Map();
function renderCounters() {
  const contadores = contadoresDoTopo(visiveis);
  contadores.forEach(({ situacao, n, rotulo, rotuloCurto, cor, corTexto, visivel }) => {
    if (!counterNodes.has(situacao)) {
      const item = document.createElement('li');
      item.className = 'counter';
      item.dataset.situacao = situacao;
      pintarSituacao(item, { cor, corTexto });
      item.append(document.createElement('b'), document.createElement('span'));
      ui.contadores.append(item);
      counterNodes.set(situacao, item);
    }
    const item = counterNodes.get(situacao);
    item.hidden = !visivel;
    item.toggleAttribute('data-zero', n === 0);
    item.firstChild.textContent = String(n);
    item.lastChild.textContent = celular.matches ? rotuloCurto : rotulo;
  });
  const aberta = detail.openId() ? snapshot.sessions.find((s) => s.id === detail.openId()) : null;
  document.title = tituloDaPagina(contadores.find((c) => c.situacao === 'esperando').n, aberta?.name ?? null);
}

/** A entrada no Access venceu: a faixa do topo pede para entrar de novo (recarregar leva ao login da Cloudflare). */
let accessLogin = false;
function showAccessLogin() {
  accessLogin = true;
  renderOffline();
}

function renderOffline() {
  $('offline-login').hidden = !accessLogin;
  if (accessLogin) {
    ui.offline.hidden = false;
    ui.offlineText.textContent = 'Sua entrada no Access venceu.';
    return;
  }
  // O Mac sem resposta não é mais faixa: o palco mostra o Clawd cinza dormindo (renderPalco).
  ui.offline.hidden = true;
}

/** Estado da conexão para o rodapé do menu (navegacao.js#rodapeDoMenu). */
let tokenRefused = false;
function conexaoAgora() {
  if (accessLogin) return 'access';
  if (!ui.tokenForm.hidden) return tokenRefused ? 'token' : 'sem-token';
  return ui.link.dataset.state;
}

function renderFooter() {
  const { conexao, hora } = rodapeDoMenu({ conexao: conexaoAgora(), agora: serverNow() });
  ui.clock.textContent = hora;
  ui.conexao.textContent = conexao;
  ui.link.title = `${conexao}, ${hora}`;
}

function tick() {
  renderFooter();
  renderUso(ui.uso, snapshot.usage, serverNow());
  tiles.atualizarTempos();
  agora.atualizarTempos();
  linhaFamilia.atualizarTempos();
  if (menu.atual() === 'mesa') mesa.atualizarTempos();
  renderOffline();
  renderPalco();
}

function setOnline(value) {
  if (value) proximaTentativaEm = null;
  semConexaoDesde = value ? null : (semConexaoDesde ?? Date.now());
  ui.link.dataset.state = value ? 'online' : 'offline';
  renderOffline();
  renderFooter();
}

/**
 * Link antigo de um Aviso e o "Abrir a sessão" da Mesa (#sessao=<id>): abre o Detalhe assim que a Sessão estiver no
 * snapshot. O endereço vira #/sessao/<id>; vindo de dentro do painel, o voltar volta à visão.
 */
function openFromHash() {
  const id = sessionFromHash(location.hash);
  if (!id) return;
  const session = snapshot.sessions.find((s) => s.id === id);
  if (!session) return;
  const endereco = location.pathname + location.search + enderecoDaSessao(id);
  history.replaceState(navegouAqui ? { sessaoDe: menu.atual() } : null, '', endereco);
  if (!navegouAqui && menu.atual() !== 'agora') menu.marcar('agora');
  detail.open(id, session);
}

/**
 * #/projeto/<nome> (link do Quadro ou da lista) abre a página; #/projeto/<nome>/ficha, a Ficha do projeto (#236);
 * #/cliente/<nome> (a cabeça do grupo) a do Cliente; outro endereço com a visão Projetos aberta, a lista.
 */
function abrirProjetoDoEndereco() {
  const cliente = clienteDoEndereco(location.hash);
  const ficha = fichaDoEndereco(location.hash);
  const alvo = cliente ? { cliente } : ficha ? { ficha } : projetoDoEndereco(location.hash);
  if (alvo && menu.atual() !== 'projetos') escolherVisao('projetos', alvo);
  else if (menu.atual() === 'projetos') projetos.abrir(alvo);
}

/** #/mesa… (o Aviso da Mesa, a gaveta, a ficha) abre a Mesa na raia e na caixa que o endereço diz. */
function abrirMesaDoEndereco() {
  // O "Abrir a sessão" da Mesa põe #sessao=: o detalhe abre por cima, e a gaveta fica onde estava.
  if (sessionFromHash(location.hash)) return;
  const alvo = mesaDoEndereco(location.hash);
  if (alvo && menu.atual() !== 'mesa') escolherVisao('mesa');
  else if (menu.atual() === 'mesa') mesa.abrir(alvo);
}

/** #/auditoria (o Aviso de alarme, um link guardado) abre a Auditoria. */
function abrirAuditoriaDoEndereco() {
  if (ehAuditoria(location.hash) && menu.atual() !== 'auditoria') escolherVisao('auditoria');
}

/** #/financas (o Aviso de finanças, um link guardado) abre Finanças; já nela, #/financas/<área> troca de área. */
function abrirFinancasDoEndereco() {
  if (ehFinancas(location.hash) && menu.atual() !== 'financas') escolherVisao('financas');
  else if (ehFinancas(location.hash)) financas.desenhar();
}

/**
 * #/demanda/<id> (o título da Demanda no Detalhe, um link guardado): a página da Demanda. Vindo de dentro do painel, a
 * entrada guarda a visão de origem, para o ‹ voltar a ela pelo histórico.
 */
function abrirDemandaDoEndereco(event) {
  // Do Detalhe (o nome da Demanda), o ‹ volta à Sessão; de uma visão, a ela.
  const doDetalhe = event && sessaoDaRota(new URL(event.oldURL).hash);
  if (event && demandaDaRota(location.hash) && !history.state) history.replaceState({ demandaDe: doDetalhe ? 'sessao' : menu.atual() }, '', location.href);
  render();
}

/** Reconexão do SSE: começa em 1 s e dobra até 30 s; volta ao começo quando chega um snapshot. */
const RETRY_START_MS = 1000;
const RETRY_MAX_MS = 30_000;
let retryMs = RETRY_START_MS;
let stream = null;
let retryTimer = null;

function onSnapshot(data) {
  const incoming = JSON.parse(data);
  if (reloadIfOutdated(incoming.version)) return;
  retryMs = RETRY_START_MS;
  snapshot = { ...incoming, features: incoming.features ?? {} };
  definirNomeLocal(snapshot.nomeLocal);
  clockOffset = snapshot.now - Date.now();
  lastContactAt = Date.now();
  setOnline(true);
  render();
  tick();
  detail.onSnapshot(snapshot);
  comando.atualizar();
  openFromHash();
  abrirSessaoDaRota();
}

async function onStreamError(error) {
  setOnline(false);
  if (await accessLoginNeeded()) {
    showAccessLogin();
    return;
  }
  if (error.status === 401) {
    tokenRefused = true;
    askToken('Este link não vale mais. Pegue o link novo no Mac com o instalador.');
    return;
  }
  clearTimeout(retryTimer);
  const espera = retryMs + Math.random() * 500;
  proximaTentativaEm = Date.now() + espera;
  retryTimer = setTimeout(connect, espera);
  retryMs = Math.min(retryMs * 2, RETRY_MAX_MS);
}

function connect() {
  ui.link.dataset.state = 'connecting';
  proximaTentativaEm = null;
  renderFooter();
  carga.start();
  clearTimeout(retryTimer);
  stream?.close();
  stream = api.openStream({
    onEvent: (event, data) => { if (event === 'snapshot') onSnapshot(data); },
    onError: onStreamError,
  });
}

function askToken(message) {
  ui.tokenForm.hidden = false;
  render();
  if (message) ui.tokenForm.querySelector('p').textContent = message;
}

ui.tokenForm.addEventListener('submit', (event) => {
  event.preventDefault();
  token = ui.tokenInput.value.trim();
  saveToken(token);
  ui.tokenForm.hidden = true;
  tokenRefused = false;
  render();
  connect();
});

/**
 * O service worker só registra em HTTPS (ou localhost); em http:// o app abre normal, sem instalar.
 * É um módulo (importa aviso.js e a tabela de aparência); navegador sem service worker em módulo segue como página.
 */
if ('serviceWorker' in navigator && window.isSecureContext) {
  // Sem service worker o app segue como página, mas a falha fica no console (sem ela, os Avisos param calados).
  navigator.serviceWorker.register('/sw.js', { type: 'module' }).catch((error) => {
    console.error('[painel] o service worker não registrou:', error);
  });
  // Toque num Aviso com o app já aberto: o service worker pede para abrir o detalhe da sessão ou a caixa da Mesa.
  navigator.serviceWorker.addEventListener('message', (event) => {
    if (event.data?.type === 'open-hash' && (sessionFromHash(event.data.hash) || mesaDoEndereco(event.data.hash) || ehAuditoria(event.data.hash) || ehFinancas(event.data.hash) || sessaoDaRota(event.data.hash))) location.hash = event.data.hash;
  });
}

/**
 * O painel lateral e o modal da Carga começam abaixo do topo de vidro. O topo fica preso a uma margem do alto e
 * muda de altura (contadores quebram de linha), então a medida é onde ele termina na tela. Um observador só: o
 * topo muda de tamanho (contadores) e a página muda de largura (a margem do alto muda com a tela).
 */
const topbarEl = document.querySelector('.topbar');
const medirTopo = () => {
  document.documentElement.style.setProperty('--topbar-h', `${Math.round(topbarEl.getBoundingClientRect().bottom)}px`);
};
const observaTopo = new ResizeObserver(medirTopo);
observaTopo.observe(topbarEl);
observaTopo.observe(document.documentElement);

window.addEventListener('hashchange', () => { navegouAqui = true; });
window.addEventListener('hashchange', openFromHash);
window.addEventListener('hashchange', abrirSessaoDaRota);
window.addEventListener('hashchange', abrirProjetoDoEndereco);
window.addEventListener('hashchange', abrirMesaDoEndereco);
window.addEventListener('hashchange', abrirAuditoriaDoEndereco);
window.addEventListener('hashchange', abrirFinancasDoEndereco);
window.addEventListener('hashchange', abrirDemandaDoEndereco);
abrirProjetoDoEndereco();
abrirMesaDoEndereco();
abrirAuditoriaDoEndereco();
abrirFinancasDoEndereco();
// Aberta direto (link guardado): a entrada fica marcada sem visão de origem, e o ‹ só tira o endereço.
if (demandaDaRota(location.hash) && !history.state) history.replaceState({ demandaDe: null }, '', location.href);
setInterval(tick, TICK_MS);
tick();
if (token) {
  connect();
  pushSettings.sync();
} else askToken();
