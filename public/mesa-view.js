// A visão Mesa do Dev-flow (spec do PR 8, quadros Web-Mesa*): o cabeçalho com o pulso, a busca e o ↻, uma raia por
// repositório com as quatro caixas (ou a linha de estado dela) e a gaveta de uma caixa. Camada de DOM sobre mesa.js,
// que diz os textos e as regras. Os dados vêm de GET /api/mesa ao abrir e de novo quando o carimbo do snapshot muda.
import { el } from './format.js';
import { atalhosLigados } from './preferencias-aparelho.js';
import { FECHAR, icone } from './icone.js';
import { SITUACOES } from './aparencia.js';
import { confirmar } from './confirmacao.js';
import { astroDe, clawdSvg } from './clawd-estrelas.js';
import {
  CAIXAS, LINHAS_DO_ANDAMENTO_NO_CELULAR, acaoAberta, notaDoCampo, historicoDaRaia, rotaDoHistorico, resumoDasLinhas, achadosDoDevflow, andamento, pilulaDaDivergencia, rotaDaAcao, chaveDeAbrindo, avisoDaMesa, buscar, caixasDaRaia, estadoDaRaia, foraDaMesa, gaveta, inicioDaTrain,
  mapaOuEstado, ordemNova, pilulaDaVez, pipelineDaVista, pulso, raiaNoCelular, resumoNoCelular, rotaDaMesa, selosDaRaia, sincroniaDaRaia,
} from './mesa.js';
import { MIDIA_DO_CELULAR } from './navegacao.js';
import { pipelineNos } from './mesa-pipeline-view.js';
import { rotaDoProjeto } from './projetos.js';

/** Os ícones das caixas (os do canvas), na ordem de CAIXAS. */
const ICONE_DA_CAIXA = Object.freeze({
  revisar: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  staging: 'M12 15V3M7 8l5-5 5 5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4',
  validacao: 'M6 2h12M6 22h12M7 2c0 5 5 6 5 10s-5 5-5 10M17 2c0 5-5 6-5 10s5 5 5 10',
  production: 'M21 8 12 3 3 8v8l9 5 9-5V8zM3 8l9 5 9-5M12 13v8',
});
const TRACOS = Object.freeze({
  busca: 'M11 4a7 7 0 1 1 0 14 7 7 0 0 1 0-14zm9 16-3.5-3.5',
  medir: 'M20 12a8 8 0 1 1-2.3-5.7M20 4v5h-5',
  mais: 'M12 5v14M5 12h14',
  seguir: 'M9 6l6 6-6 6',
  alerta: 'M12 3 2 21h20L12 3zM12 10v5M12 18h.01',
});
/** A Sessão de passo de fora da Mesa: o Clawd parado, de borda tracejada (Web-Mesa-Estados-2). */
const DE_FORA = Object.freeze({ situacao: 'fora', cor: '#B9B7D6', corTexto: '#C8C6E4', pose: 'parado', anel: 'nenhum' });
const DORME = Object.freeze({ situacao: 'parada', cor: '#5BD6A0', pose: 'dorme' });

function botao(texto, classe, aoClicar) {
  const no = el('button', `mesa-botao ${classe ?? ''}`.trim(), texto);
  no.type = 'button';
  no.addEventListener('click', aoClicar);
  return no;
}

function link(texto, classe, href) {
  const no = el('a', classe, texto);
  no.href = href;
  return no;
}

/** O Clawd de uma Sessão de passo: de fora (tracejado) ou com rascunho pronto (esperando você). */
function clawd(tipo, titulo) {
  const astro = astroDe(tipo === 'wait' ? SITUACOES.esperando : DE_FORA);
  astro.classList.add('mesa-clawd');
  astro.dataset.tipo = tipo;
  if (titulo) astro.title = titulo;
  return astro;
}

/**
 * @param {{ raiz: HTMLElement, api: object, agora: () => number, versao: () => unknown,
 *   ficha?: { abrir: (raiz: HTMLElement, raia: string, pr: number) => void, fechar: () => void } }} opcoes
 *   versao: o carimbo `snapshot.mesa.versao`; ficha: a Ficha da Change (opcional: sem ela, o endereço de um PR abre a raia).
 */
export function createMesaView({ raiz, api, agora, versao, ficha = null }) {
  let dados = null;
  let falha = null;
  let lida;
  let carregando = false;
  let aberta = false;
  let alvo = { raia: null, caixa: null, pr: null };
  let aviso = '';
  let termo = '';
  /** A busca no Dev-flow: null, { procurando }, { erro } ou a resposta de achadosDoDevflow. */
  let devflow = null;
  /** O "+ repositório": null (fechado), 'carregando', { erro } ou foraDaMesa(). */
  let mais = null;
  let arrastada = null;
  let fichaAberta = false;
  // Quem abriu a gaveta ou a ficha: ao fechar, o foco volta para ele (ou para a mesma caixa, se a Mesa se redesenhou).
  let abriuGaveta = null;
  let abriuFicha = null;
  const quemAbre = () => ({ no: document.activeElement, href: document.activeElement?.getAttribute?.('href'), caixa: alvo.caixa && `${alvo.raia}/${alvo.caixa}` });
  function devolverFoco(q) {
    // Só devolve se o foco se perdeu (caiu no body, ou ficou no ✕ da gaveta que acabou de esconder); se a pessoa já foi
    // para outro lugar, fica lá.
    if (!q || (document.activeElement !== document.body && !gavetaNo.contains(document.activeElement))) return;
    const daCaixa = q.caixa && [...corpo.querySelectorAll('[data-caixa]')].find((no) => no.dataset.caixa === q.caixa);
    // Redesenhada a Mesa, o mesmo link (Andamento, ⚠ N, selo) volta pelo endereço.
    const mesmoLink = q.href && corpo.querySelector(`a[href="${CSS.escape(q.href)}"]`);
    const destino = q.no?.isConnected && q.no !== document.body ? q.no : mesmoLink || (daCaixa?.matches('a') ? daCaixa : daCaixa?.querySelector('a, button'));
    destino?.focus();
  }

  // ---------- cabeçalho (montado uma vez: o campo da busca não perde o foco) ----------
  const cabeca = el('header', 'mesa-cabeca');
  const pulsoNo = el('div', 'mesa-pulso');
  const buscaCaixa = el('div', 'mesa-busca-caixa');
  const buscaRotulo = el('label', 'mesa-busca');
  const campo = el('input');
  campo.type = 'search';
  campo.placeholder = 'Buscar PR: número, título ou autor';
  campo.setAttribute('aria-label', 'Buscar PR na Mesa');
  campo.setAttribute('aria-keyshortcuts', '/');
  const tecla = el('kbd', '', '/');
  buscaRotulo.append(icone(TRACOS.busca, 17), campo, tecla);
  const achados = el('div', 'mesa-achados');
  achados.setAttribute('role', 'group');
  achados.setAttribute('aria-label', 'PRs encontrados');
  achados.hidden = true;
  buscaCaixa.append(buscaRotulo, achados);
  const vez = el('a', 'mesa-vez');
  vez.hidden = true;
  // A pílula ⚠ N (Web-Mesa-Acoes): as Ações em Divergência, ao lado de "sua vez".
  const divergencias = el('a', 'mesa-vez mesa-divergencias');
  divergencias.hidden = true;
  // "sincronizar tudo" (spec 3.4): no lugar do "medido há…", que agora é a Sincronia de cada raia.
  const medir = botao('', 'leve mesa-medir', () => pedirMedicao({}));
  medir.append('sincronizar tudo', icone(TRACOS.medir, 15));
  const maisCaixa = el('div', 'mesa-mais-caixa');
  const maisBotao = botao('', 'mesa-mais', () => alternarMais());
  maisBotao.append(icone(TRACOS.mais, 15), 'repositório');
  maisBotao.setAttribute('aria-expanded', 'false');
  const maisLista = el('div', 'mesa-mais-lista');
  maisLista.hidden = true;
  maisCaixa.append(maisBotao, maisLista);
  // Celular (Cel-Mesa): no lugar do pulso, da busca e do ↻, quantos repositórios.
  const resumoCelular = el('span', 'mesa-resumo-celular');
  cabeca.append(pulsoNo, el('span', 'mesa-espaco'), buscaCaixa, vez, divergencias, medir, maisCaixa, resumoCelular);
  const alerta = el('p', 'mesa-alerta');
  alerta.setAttribute('role', 'alert');
  alerta.hidden = true;
  const corpo = el('div', 'mesa-corpo');
  const veu = el('div', 'mesa-veu');
  veu.hidden = true;
  const gavetaNo = el('aside', 'mesa-gaveta');
  gavetaNo.hidden = true;
  // O estado da Ação aberta dito ao leitor de tela quando muda sozinho (a gaveta se redesenha inteira).
  const anuncio = el('p', 'mesa-so-leitor');
  anuncio.setAttribute('role', 'status');
  raiz.replaceChildren(cabeca, alerta, corpo, veu, gavetaNo, anuncio);

  const raias = () => dados?.raias ?? [];
  const maquinas = () => dados?.maquinas ?? [];
  const pode = () => Boolean(dados?.podeMedir);
  /** Os ▶ pedem o launch, o claude e o jp do Mac servindo. */
  const podeAgir = () => Boolean(dados?.podeAgir && dados?.plugin?.serve);
  /** Os ▶ que acabaram de ir, à espera da resposta do POST: chaveDeAbrindo → a máquina escolhida (null: a Escolha). */
  const abrindo = new Map();
  const opcoes = () => ({ podeAgir: podeAgir(), abrindo, woodpecker: Boolean(dados?.woodpecker) });
  /** A recusa da última ação (o 409 do bloqueio diz a máquina), na gaveta aberta ou no alerta do topo. */
  let erroDaAcao = '';
  /** A lista dos Feitos hoje fica como você deixou (aberta ou fechada) quando a gaveta se redesenha. */
  const confirmaNo = el('dialog', 'carga-confirm');
  confirmaNo.id = 'mesa-confirm';
  document.body.append(confirmaNo);

  /**
   * A escolha da máquina do review (Desvio 15): só as do projeto. Com uma, nada a escolher; com mais, a Escolha
   * (marcada) e cada máquina, em rádios. Devolve o nó e quem lê a escolhida (null: a Escolha decide).
   */
  function escolhaDaMaquina(ids) {
    if (ids.length < 2) return { no: null, escolhida: () => null };
    const campo = el('fieldset', 'mesa-escolha');
    campo.append(el('legend', '', 'Onde abrir'));
    const opcao = (valor, nome, linha) => {
      const rotulo = el('label', 'mesa-escolha-opcao');
      const radio = el('input');
      radio.type = 'radio';
      radio.name = 'mesa-maquina';
      radio.value = valor;
      radio.checked = !valor;
      rotulo.append(radio, el('span', 'mesa-escolha-nome', nome), el('span', 'mesa-escolha-linha', linha));
      return rotulo;
    };
    campo.append(opcao('', 'A Escolha decide', 'a que tiver vaga'), ...ids.map((id) => opcao(id, maquinas().find((m) => m.id === id)?.nome ?? id, 'abre já, mesmo no limite')));
    return { no: campo, escolhida: () => campo.querySelector('input:checked')?.value || null };
  }

  /**
   * O campo da nota obrigatória (spec 3.9): o "publicar assim mesmo", a Ação repetida sobre a mesma Change no mesmo
   * dia e o motivo do Reprovar (com os textos dele em `b.nota`). Devolve o nó e quem lê a nota; vazia, o pedido para
   * com o aviso dentro da confirmação.
   */
  function campoDaNota({ rotulo: texto = 'Por que fazer assim?', dica = 'Obrigatório: fica no histórico da Ação.', exemplo = 'Ex.: o autor liberou a Espera no Slack', vazia = 'escreva por que na nota' } = {}) {
    const campo = el('div', 'mesa-confirma-nota');
    const area = el('textarea', 'mesa-acao-nota');
    area.id = 'mesa-confirma-nota';
    area.rows = 2;
    area.placeholder = exemplo;
    const rotulo = el('label', '', `${texto} `);
    rotulo.htmlFor = area.id;
    rotulo.append(el('span', '', dica));
    campo.append(rotulo, area);
    return {
      no: campo,
      ler: () => {
        const nota = area.value.trim();
        if (!nota) {
          area.focus();
          throw new Error(vazia);
        }
        return nota;
      },
    };
  }

  /** O texto da confirmação de um botão, ou null para agir direto. O ▶ review sempre confirma. */
  function confirmacaoDe(b) {
    if (b.confirma) return { titulo: b.titulo ?? b.t.replace(/^▶ /, ''), texto: b.confirma, botao: b.botao };
    if (b.acao !== 'review') return null;
    const ids = b.maquinas ?? [];
    const onde = ids.length === 1 ? ` ${ids[0] === 'mac' ? 'no' : 'na'} ${maquinas().find((m) => m.id === ids[0])?.nome ?? ids[0]}` : '';
    if (b.prs.length === 1) {
      return {
        titulo: `Revisar o #${b.prs[0]}?`, botao: 'Revisar',
        texto: `Abre uma sessão do Claude com o /jp:pr-review${onde}. O review fica num rascunho e só vai ao GitHub quando você publicar.`,
      };
    }
    return {
      titulo: `Revisar ${b.prs.length} Changes?`, botao: `Revisar ${b.prs.length}`,
      texto: `Abre uma Ação de review por Change${onde}, uma por vez; as que não couberem ficam aguardando. Cada review fica num rascunho até você publicar.`,
    };
  }

  /**
   * Um botão da Mesa: Abrir a sessão, o ▶ e os descartes (POST /api/mesa/acao), a decisão do review ou o Cancelar da
   * espera (POST /api/mesa/acao/<id>/cancelar).
   * Resolve depois de reler a Mesa, com o erro da ação (ou '').
   */
  async function agir(raia, b, no) {
    if (b.href) {
      location.hash = b.href;
      return '';
    }
    const confirmacao = confirmacaoDe(b);
    // O descarte e a Validação rodam um script, sem sessão: sem o "abrindo…", e a confirmação espera a resposta.
    const descarte = Boolean(b.acao?.startsWith('descartar_'));
    const script = descarte || ['validar', 'reprovar', 'reexecutar_pipeline'].includes(b.acao);
    const escolha = b.acao === 'review' ? escolhaDaMaquina(b.maquinas ?? []) : { no: null, escolhida: () => null };
    const nota = b.nota ? campoDaNota(typeof b.nota === 'object' ? b.nota : undefined) : null;
    // O que vai entre o porquê e os botões: a escolha da máquina (review) e a nota, quando há.
    let corpo = null;
    if (escolha.no || nota) {
      corpo = el('div');
      corpo.append(...[escolha.no, nota?.no].filter(Boolean));
    }
    const pedir = async () => {
      const maquina = escolha.escolhida() ?? b.maquina;
      const textoDaNota = nota?.ler();
      const aparelho = celular.matches ? 'celular' : 'mac';
      const [caminho, corpoDoPedido] = b.decisao ? ['/api/mesa/decisao', { raia: raia.id, pr: b.pr, decisao: b.decisao, aparelho }]
        : b.responder ? [`/api/permissions/${encodeURIComponent(b.responder.id)}`, { decision: 'allow', answers: { [b.responder.pergunta]: b.responder.opcao } }]
        : b.cancelar ? [`/api/mesa/acao/${encodeURIComponent(b.cancelar)}/cancelar`, {}]
          : ['/api/mesa/acao', { raia: raia.id, acao: b.acao, caixa: b.caixa, prs: b.prs, maquina, alvo: b.alvo, aparelho, nota: textoDaNota }];
      // O POST leva uns segundos (lê as Sessões de passo e abre a sessão): até ele voltar, a linha diz "abrindo…".
      const chaves = b.acao && !script ? (b.prs ?? []).map((n) => chaveDeAbrindo(raia.id, n)) : [];
      chaves.forEach((k) => abrindo.set(k, maquina ?? null));
      if (no) {
        no.disabled = true;
        if (chaves.length) no.textContent = 'abrindo…';
      }
      if (chaves.length) pintar();
      try {
        const r = await api.post(caminho, corpoDoPedido);
        // A resposta já traz as Ações com o selo: a Change mostra o Efeito esperado sem esperar a releitura.
        if (r?.acoes?.length) {
          raia.andamento = [...(raia.andamento ?? []).filter((a) => !r.acoes.some((x) => x.id === a.id)), ...r.acoes];
          pintar();
        }
        const recusadas = r?.recusadas?.length ? ` ${r.recusadas.length} ficaram de fora: ${r.recusadas.map((x) => `#${x.pr} ${x.motivo}`).join('; ')}.` : '';
        erroDaAcao = recusadas.trim();
      } catch (error) {
        // O 409 do pedido repetido traz a Ação que já está em curso: o selo dela aparece no lugar do ▶.
        if (error.acao) {
          raia.andamento = [...(raia.andamento ?? []).filter((a) => a.id !== error.acao.id), error.acao];
          pintar();
        }
        throw error;
      } finally {
        chaves.forEach((k) => abrindo.delete(k));
      }
    };
    try {
      if (confirmacao) {
        // A confirmação fecha logo no "Revisar": o "abrindo…" aparece na linha, não no diálogo.
        let pedido = null;
        await new Promise((feito) => {
          confirmar(confirmaNo, {
            ...confirmacao, manter: b.manter ?? (descarte ? 'Manter' : 'Cancelar'), botao: confirmacao.botao ?? (descarte ? 'Descartar' : 'Seguir'),
            corpo,
            agir: async () => {
              // A nota vazia para aqui, dentro da confirmação: nenhum pedido sai, e o Cancelar fecha sem erro.
              nota?.ler();
              pedido = pedir();
              pedido.catch(() => {}); // o erro é lido no await de baixo
              // Com a nota, a confirmação espera a resposta: a nota vazia ou recusada aparece nela, sem perder o texto.
              if (script || b.decisao || b.responder || nota) await pedido;
            },
          });
          confirmaNo.addEventListener('close', feito, { once: true });
        });
        if (pedido) await pedido;
      } else await pedir();
    } catch (error) {
      // A Ação repetida no mesmo dia (o servidor sabe, a tela não): a confirmação volta, agora com o campo da nota.
      if (error.tipo === 'nota' && !b.nota) {
        return agir(raia, {
          ...b, nota: true, titulo: confirmacao?.titulo ?? `${b.t.replace(/^▶ /, '')} de novo?`, botao: confirmacao?.botao ?? 'Pedir de novo',
          confirma: `${error.message[0].toUpperCase()}${error.message.slice(1)}.`,
        }, no);
      }
      erroDaAcao = `Não deu: ${error.message}`;
    }
    pintarAlerta();
    pintarGaveta();
    await carregar();
    return erroDaAcao;
  }

  /** O botão desenhado de um item de mesa.js ({ t, classe, acao | decisao | cancelar | href }). */
  function botaoDaMesa(raia, b) {
    if (b.fora) {
      // O endereço de fora (o Woodpecker) abre em outra aba, sem levar a página do painel junto.
      const no = link(b.t, `mesa-botao mesa-bt ${b.classe ?? ''}`.trim(), b.href);
      no.target = '_blank';
      no.rel = 'noopener noreferrer';
      return no;
    }
    const no = botao(b.t, `mesa-bt ${b.classe ?? ''}`.trim(), () => agir(raia, b, no));
    // Botões iguais em várias linhas: o nome acessível começa pelo texto visível e diz de qual PR é.
    if (b.nomeAcessivel) no.setAttribute('aria-label', b.nomeAcessivel);
    return no;
  }

  // ---------- o plano da Train (caixas de publicação) ----------
  const PLANO_VELHO = 30_000;
  /** `<raia>:<caixa>` → { plano, em, pedindo, erro }: a gaveta aberta relê o plano a cada 30 s. */
  const planos = new Map();
  function planoDa(raia, caixaId) {
    if (!['staging', 'production'].includes(caixaId) || !podeAgir()) return null;
    const chave = `${raia.id}:${caixaId}`;
    const guardado = planos.get(chave);
    if (!guardado?.pedindo && (!guardado || agora() - guardado.em > PLANO_VELHO)) lerPlano(raia, caixaId, chave, guardado);
    return planos.get(chave);
  }
  async function lerPlano(raia, caixaId, chave, anterior) {
    planos.set(chave, { plano: anterior?.plano ?? null, em: anterior?.em ?? 0, erro: null, pedindo: true });
    const desde = inicioDaTrain(raia, caixaId);
    let plano = anterior?.plano ?? null;
    let erro = null;
    try {
      plano = await api.get(`/api/mesa/train/${encodeURIComponent(raia.id)}/${caixaId}${desde ? `?desde=${desde}` : ''}`);
    } catch (error) {
      erro = error.message;
    }
    planos.set(chave, { plano, em: agora(), erro, pedindo: false });
    const aberta = () => !gavetaNo.hidden && alvo.raia === raia.id && alvo.caixa === caixaId;
    if (aberta()) pintarGaveta();
    setTimeout(() => { if (aberta()) pintarGaveta(); }, PLANO_VELHO + 500);
  }
  /** Até 720 px as raias empilham em cartões (Cel-Mesa) e a gaveta vira a folha de baixo (Cel-Mesa-Caixa). */
  const celular = window.matchMedia(MIDIA_DO_CELULAR);
  celular.addEventListener('change', () => { if (dados) pintarCorpo(); });

  async function carregar({ medirVelhas = false } = {}) {
    const pedida = versao();
    carregando = true;
    const primeira = !dados;
    try {
      dados = await api.get('/api/mesa');
      falha = null;
    } catch (error) {
      falha = error;
    }
    carregando = false;
    lida = pedida;
    pintar();
    if (primeira && dados) mostrarAlvo();
    else if (acao) lerAcao();
    if (medirVelhas && dados?.podeMedir) api.post('/api/mesa/medir', { velhas: true }).catch(() => {});
  }

  async function pedirMedicao(corpoDoPedido) {
    try {
      await api.post('/api/mesa/medir', corpoDoPedido);
      aviso = '';
    } catch (error) {
      aviso = `Não deu para medir: ${error.message}.`;
    }
    pintarAlerta();
  }

  function pintarAlerta() {
    const texto = aviso || (gavetaNo.hidden ? erroDaAcao : '');
    alerta.textContent = texto;
    alerta.hidden = !texto;
  }

  // ---------- cabeçalho ----------

  function pintarCabeca() {
    pulsoNo.replaceChildren(...pulso(raias(), maquinas(), agora()).map((p) => {
      const pilula = el('span', 'mesa-pulso-item');
      pilula.append(el('b', '', String(p.n)), el('span', '', p.nome));
      return pilula;
    }));
    const pilula = pilulaDaVez(raias());
    vez.hidden = !pilula;
    if (pilula) {
      vez.href = pilula.href;
      vez.replaceChildren(el('b', '', String(pilula.n)), pilula.texto);
    }
    const div = pilulaDaDivergencia(raias());
    divergencias.hidden = !div;
    if (div) {
      divergencias.href = div.href;
      divergencias.setAttribute('aria-label', div.rotulo);
      divergencias.replaceChildren(icone(TRACOS.alerta, 15), el('b', '', String(div.n)));
    }
    pintarSincronia();
    medir.disabled = !pode();
    maisCaixa.hidden = !pode();
  }

  /** A cada segundo: o texto da Sincronia de cada raia (a idade da leitura anda) e o resumo do celular. */
  function pintarSincronia() {
    resumoCelular.textContent = resumoNoCelular(raias());
    for (const no of corpo.querySelectorAll('[data-sync]')) {
      const raia = raias().find((r) => r.id === no.dataset.sync);
      if (raia) pintarSyncNo(no, sincroniaDaRaia(raia, agora()));
    }
  }

  /** O selo da Sincronia na coluna do nome (o texto inteiro) ou a nota do cartão do celular (o curto, e a borda). */
  function pintarSyncNo(no, s) {
    if (no.matches('.mesa-raia-selo')) {
      no.textContent = s.t;
      no.dataset.estado = s.tipo;
      return;
    }
    no.textContent = s.curto;
    no.title = s.t;
    no.dataset.tipo = `sync-${s.tipo}`;
    no.closest('.mesa-cartao')?.toggleAttribute('data-desatualizada', s.tipo === 'velha');
  }

  async function alternarMais() {
    if (mais) {
      fecharMais();
      return;
    }
    mais = 'carregando';
    pintarMais();
    try {
      mais = foraDaMesa(await api.get('/api/mesa/repositorios'));
    } catch (error) {
      mais = { erro: `Não consegui ler os repositórios (${error.message}).` };
    }
    if (mais) pintarMais();
  }

  function fecharMais() {
    mais = null;
    pintarMais();
  }

  function pintarMais() {
    maisLista.hidden = !mais;
    maisBotao.setAttribute('aria-expanded', String(Boolean(mais)));
    if (!mais) return;
    const titulo = el('span', 'mesa-mais-titulo', '+ repositório: Projetos com topologia fora da Mesa');
    if (mais === 'carregando') maisLista.replaceChildren(titulo, el('span', 'mesa-nota', 'Procurando…'));
    else if (mais.erro) maisLista.replaceChildren(titulo, el('span', 'mesa-nota', mais.erro));
    else {
      maisLista.replaceChildren(titulo, ...mais.linhas.map((r) => {
        const linha = link('', 'mesa-mais-linha', r.href);
        linha.append(el('code', '', r.nome), el('span', 'mesa-nota', 'abrir o projeto'));
        return linha;
      }), ...(mais.vazio ? [el('span', 'mesa-nota', mais.vazio)] : []));
    }
  }

  // ---------- busca ----------

  function pintarBusca() {
    const achado = buscar(raias(), termo, maquinas(), agora());
    corpo.querySelectorAll('[data-caixa]').forEach((no) => no.classList.toggle('achada', Boolean(achado?.acesas.has(no.dataset.caixa))));
    achados.hidden = !achado;
    if (!achado) return;
    const resumo = el('span', 'mesa-achados-resumo', achado.resumo);
    const linhas = achado.resultados.map((r) => achadoNo({ pr: r.pr, titulo: r.titulo, situacao: r.situacao, tom: r.tom, raia: r.raiaNome,
      caixa: r.caixaNome, caixaId: r.caixa, href: r.href }));
    if (achado.devflow == null || devflow?.pr !== achado.devflow) devflow = null;
    const doDevflow = [];
    if (devflow?.procurando) doDevflow.push(el('span', 'mesa-achados-resumo', `Procurando o #${devflow.pr} no Dev-flow…`));
    else if (devflow?.erro) doDevflow.push(el('span', 'mesa-achados-resumo', devflow.erro));
    else if (devflow?.linhas) {
      doDevflow.push(el('span', 'mesa-achados-resumo', devflow.resumo), ...devflow.linhas.map((r) => achadoNo({
        pr: devflow.pr, titulo: r.nome, situacao: r.situacao, tom: 'entregue', raia: r.nome, caixa: 'fora da Mesa', caixaId: 'fora', href: r.href,
      })));
    }
    achados.replaceChildren(resumo, ...linhas, ...doDevflow);
  }

  function achadoNo({ pr, titulo, situacao, tom, raia, caixa, caixaId, href }) {
    const linha = link('', 'mesa-achado', href);
    const meio = el('span', 'mesa-achado-meio');
    const sit = el('span', 'mesa-achado-sit', situacao);
    if (tom) sit.dataset.tom = tom;
    meio.append(el('span', 'mesa-achado-titulo', titulo), sit);
    const lado = el('span', 'mesa-achado-lado');
    const pilula = el('span', 'mesa-pilula-caixa', caixa);
    pilula.dataset.caixa = caixaId;
    lado.append(el('span', 'mesa-achado-raia', raia), pilula);
    linha.append(el('span', 'mesa-achado-pr', `#${pr}`), meio, lado);
    return linha;
  }

  async function procurarNoDevflow(pr) {
    devflow = { pr, procurando: true };
    pintarBusca();
    try {
      const resposta = await api.get(`/api/mesa/pr/${pr}`);
      if (devflow?.pr === pr) devflow = { pr, ...achadosDoDevflow(pr, resposta) };
    } catch (error) {
      if (devflow?.pr === pr) devflow = { pr, erro: `O Dev-flow não respondeu (${error.message}).` };
    }
    pintarBusca();
  }

  campo.addEventListener('input', () => {
    termo = campo.value;
    pintarBusca();
  });
  campo.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      campo.value = '';
      termo = '';
      pintarBusca();
      campo.blur();
    } else if (event.key === 'Enter') {
      const numero = buscar(raias(), termo, maquinas(), agora())?.devflow;
      if (numero != null && pode()) procurarNoDevflow(numero);
    }
  });
  document.addEventListener('keydown', (event) => {
    if (raiz.hidden || event.key !== '/' || !atalhosLigados() || event.metaKey || event.ctrlKey || event.altKey || event.defaultPrevented) return;
    const alvoDaTecla = event.target;
    if (alvoDaTecla instanceof Element && (alvoDaTecla.isContentEditable || alvoDaTecla.closest('input, textarea, select'))) return;
    if (document.querySelector('dialog:modal')) return;
    event.preventDefault();
    campo.focus();
  });
  document.addEventListener('click', (event) => {
    if (mais && !maisCaixa.contains(event.target)) fecharMais();
  });

  // ---------- raias ----------

  function selo({ tipo, t }) {
    const no = el('span', 'mesa-selo', t);
    no.dataset.tipo = tipo;
    return no;
  }

  /** O selo de uma Ação (Web-Mesa-Acoes): o ⚠ da Divergência ou os três pontos de quem confirma, e o texto. */
  function seloDaAcaoNo({ t, estado, rotulo, alerta, pontos }, no = el('span')) {
    no.classList.add('mesa-acao-selo');
    no.dataset.estado = estado;
    if (alerta) no.append(icone(TRACOS.alerta, 13));
    if (pontos) {
      const tres = el('span', 'mesa-pontos');
      tres.setAttribute('aria-hidden', 'true');
      tres.append(el('i'), el('i'), el('i'));
      no.append(tres);
    }
    no.append(t);
    // Executando e confirmando dizem o mesmo Efeito; quem não vê a cor ouve o estado.
    if (rotulo && rotulo !== t) no.append(el('span', 'mesa-so-leitor', `, ${rotulo.toLowerCase()}`));
    return no;
  }

  /** O ⚠ que é link diz aonde leva: o texto "Divergência" sozinho não diz. */
  function rotuloDaDivergencia(no) {
    no.setAttribute('aria-label', 'Abrir a Ação em Divergência');
    return no;
  }

  /** Mais linhas do Andamento abertas no celular (o "mais N Ações"). */
  let andamentoAberto = false;
  /** O Andamento entre o topo e as raias; sem Ação em curso nem Movimento de fora, só o topo, com o link do histórico. */
  function andamentoNo() {
    const linhas = andamento(raias(), maquinas(), agora());
    const [primeira] = raias();
    if (!primeira) return null;
    const secao = el('section', 'mesa-andamento');
    secao.setAttribute('aria-label', 'Andamento');
    const topo = el('div', 'mesa-andamento-topo');
    let resumo = celular.matches ? resumoDasLinhas(linhas) : 'o que você pediu, até o Dev-flow confirmar';
    if (!linhas.length) resumo = 'nada em curso';
    // O histórico abre na raia do endereço, ou na primeira; lá dentro se troca de raia.
    topo.append(el('h2', '', 'Andamento'), el('span', '', resumo), link('histórico das Ações', 'mesa-andamento-historico', rotaDoHistorico(alvo.raia ?? primeira.id)));
    secao.append(topo);
    const visiveis = celular.matches && !andamentoAberto ? linhas.slice(0, LINHAS_DO_ANDAMENTO_NO_CELULAR) : linhas;
    secao.append(...visiveis.map((a) => {
      const no = link('', 'mesa-andamento-linha', a.href);
      no.dataset.estado = a.selo.estado;
      const titulo = el('span', 'mesa-andamento-titulo');
      titulo.append(el('b', '', a.titulo), el('span', '', a.changes));
      no.append(seloDaAcaoNo(a.selo), titulo, el('span', 'mesa-andamento-frase', a.frase), el('span', 'mesa-andamento-quem', a.quem), el('span', 'mesa-andamento-tempo', a.tempo));
      return no;
    }));
    const resto = linhas.slice(visiveis.length);
    if (resto.length) {
      secao.append(botao(`mais ${resumoDasLinhas(resto)}`, 'mesa-andamento-mais', () => {
        andamentoAberto = true;
        pintarCorpo();
        // O botão saiu com a lista aberta: o foco vai à primeira linha que apareceu.
        document.querySelectorAll('.mesa-andamento-linha')[LINHAS_DO_ANDAMENTO_NO_CELULAR]?.focus();
      }));
    }
    return secao;
  }

  function seta(acesa) {
    const no = el('div', 'mesa-seta');
    no.setAttribute('aria-hidden', 'true');
    no.append(el('i', 'mesa-seta-linha'), el('i', 'mesa-seta-ponta'));
    if (acesa) no.append(el('i', 'mesa-seta-ficha'));
    return no;
  }

  function caixaNo(raia, c) {
    const no = el('div', 'mesa-caixa');
    no.dataset.tipo = c.tipo;
    no.dataset.caixa = `${raia.id}/${c.id}`;
    const topo = el('div', 'mesa-caixa-topo');
    const numero = link(c.n == null ? '–' : String(c.n), 'mesa-caixa-n', c.href);
    numero.setAttribute('aria-label', c.rotulo);
    const selos = el('div', 'mesa-selos');
    selos.append(...c.selos.map(selo));
    topo.append(numero, selos);
    const pe = el('div', 'mesa-caixa-pe');
    pe.append(...c.sessoes.map((s) => clawd(s.tipo, s.titulo)));
    if (c.quem) pe.append(el('span', 'mesa-caixa-quem', c.quem));
    if (c.botao) pe.append(botaoDaMesa(raia, { ...c.botao, t: `▶ ${c.botao.t}`, classe: 'cheio mesa-caixa-bt' }));
    if (c.estado) {
      const no = link('', 'mesa-caixa-acao', c.estado.href);
      pe.append(seloDaAcaoNo(c.estado, c.estado.alerta ? rotuloDaDivergencia(no) : no));
    }
    no.append(topo, el('span', 'mesa-caixa-linha', c.linha), pe);
    return no;
  }

  function nomeDaRaia(raia, { caso, nota } = {}) {
    const no = el('div', 'mesa-raia-nome');
    if (caso) no.append(el('span', 'mesa-estado-caso', caso));
    const titulo = el('div', 'mesa-raia-titulo');
    const nome = el('h2', '', raia.nome);
    // O nome do cadastro costuma ser longo (HERING-JAGUAR-PLUS-FRONTEND): menor, para quebrar em duas linhas, não três.
    if (raia.nome.length > 14) nome.dataset.longo = '';
    titulo.append(el('span', 'mesa-raia-cor'), nome);
    no.append(titulo);
    // O repositório do GitHub (o nome na tela já traz o do cadastro), com o ↻ ao lado: na linha do nome ele a estreitava.
    const linha = el('div', 'mesa-raia-linha');
    const github = raia.leitura?.github?.split('/').pop();
    if (github) linha.append(el('span', 'mesa-raia-repo', github));
    if (pode()) {
      const refazer = botao('', 'leve mesa-raia-medir', () => pedirMedicao({ raia: raia.id }));
      refazer.append(icone(TRACOS.medir, 13));
      refazer.setAttribute('aria-label', `Medir ${raia.nome} de novo`);
      refazer.title = 'Medir de novo';
      linha.append(refazer);
      // Subir e descer pelo teclado (e pelo toque): arrastar o nome é só para quem tem ponteiro.
      const lista = raias();
      const i = lista.findIndex((r) => r.id === raia.id);
      for (const [seta, vizinha, verbo] of [['↑', lista[i - 1], 'Subir'], ['↓', lista[i + 1], 'Descer']]) {
        if (!vizinha) continue;
        const mover = botao(seta, 'leve mesa-raia-medir', () => moverRaia(raia.id, vizinha.id));
        mover.setAttribute('aria-label', `${verbo} ${raia.nome}`);
        mover.title = `${verbo} na ordem`;
        linha.append(mover);
      }
    }
    if (linha.childElementCount) no.append(linha);
    const selos = selosDaRaia(raia, agora());
    if (selos.length && !caso) {
      const linha = el('div', 'mesa-raia-selos');
      linha.append(...selos.map((s) => {
        const chip = el('span', 'mesa-raia-selo', s.t);
        chip.dataset.tipo = s.tipo;
        chip.title = s.dica;
        if (s.tipo === 'sync') Object.assign(chip.dataset, { sync: raia.id, estado: s.estado });
        return chip;
      }));
      no.append(linha);
    }
    if (nota) no.append(el('span', 'mesa-raia-nota', nota));
    if (pode()) {
      // Arrastar pelo nome muda a ordem das raias (POST /api/mesa/chaves).
      no.draggable = true;
      no.title = 'Arraste para mudar a ordem';
      no.addEventListener('dragstart', (event) => {
        arrastada = raia.id;
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', raia.id);
      });
      no.addEventListener('dragend', () => { arrastada = null; });
    }
    return no;
  }

  /** Solta uma raia arrastada sobre outra: grava a ordem nova e lê a Mesa de novo. */
  function aceitarArrasto(secao, raia) {
    secao.addEventListener('dragover', (event) => {
      if (!arrastada || arrastada === raia.id) return;
      event.preventDefault();
      secao.toggleAttribute('data-alvo', true);
    });
    secao.addEventListener('dragleave', () => secao.removeAttribute('data-alvo'));
    secao.addEventListener('drop', (event) => {
      event.preventDefault();
      secao.removeAttribute('data-alvo');
      const de = arrastada;
      arrastada = null;
      moverRaia(de, raia.id);
    });
  }

  /** Põe a raia `de` no lugar da `para` (arrastando ou pelas setas): grava a ordem nova e lê a Mesa de novo. */
  async function moverRaia(de, para) {
    try {
      for (const corpoDaChave of ordemNova(raias(), de, para)) await api.post('/api/mesa/chaves', corpoDaChave);
      aviso = '';
    } catch (error) {
      aviso = `Não deu para mudar a ordem: ${error.message}.`;
    }
    pintarAlerta();
    carregar();
  }

  function raiaNo(raia) {
    const { estado, nota } = mapaOuEstado(raia, estadoDaRaia(raia, dados.logins, maquinas(), agora()));
    const caixas = caixasDaRaia(raia, maquinas(), agora(), opcoes());
    const secao = el('section', estado ? 'mesa-estado' : 'mesa-raia');
    secao.dataset.raia = raia.id;
    secao.setAttribute('aria-label', estado ? `${raia.nome}, ${estado.caso}` : raia.nome);
    secao.style.setProperty('--raia-cor', `var(--cb-projeto-${raia.cor ?? 1})`);
    aceitarArrasto(secao, raia);
    if (estado) {
      secao.dataset.tipo = estado.tipo;
      secao.append(nomeDaRaia(raia, { caso: estado.caso }), ...caixas.map((c) => {
        const mini = el('div', 'mesa-estado-caixa');
        mini.append(el('span', '', c.nome), el('b', '', c.n == null ? '–' : String(c.n)));
        return mini;
      }));
      const caixaDoAviso = el('div', 'mesa-estado-aviso');
      if (estado.tipo === 'medindo') caixaDoAviso.append(el('span', 'mesa-trilho'));
      if (estado.tipo === 'em-dia') caixaDoAviso.append(clawdSvg(DORME));
      caixaDoAviso.append(el('span', 'mesa-estado-texto', estado.texto));
      if (estado.botao) caixaDoAviso.append(botaoDoEstado(estado.botao, raia));
      secao.append(caixaDoAviso);
      return secao;
    }
    if (caixas.some((c) => c.tipo === 'wait')) secao.dataset.vez = '';
    secao.append(nomeDaRaia(raia, { nota }));
    caixas.forEach((c, i) => {
      if (i) secao.append(seta(caixas[i - 1].seta));
      secao.append(caixaNo(raia, c));
    });
    return secao;
  }

  /** O botão de um estado: medir a raia de novo, a página do projeto (cadastrar a pasta) ou o login do Dev-flow na VPS. */
  function botaoDoEstado({ t, acao, maquina }, raia) {
    if (acao === 'login') return podeAgir() ? botaoDaMesa(raia, { t, acao, maquina }) : el('span');
    return botao(t, '', () => {
      if (acao === 'medir') pedirMedicao({ raia: raia.id });
      else location.hash = rotaDoProjeto(raia.projeto);
    });
  }

  /** A raia no celular: um cartão com a nota, as quatro caixas pequenas (cada uma abre a gaveta) e o estado embaixo. */
  function cartaoNo(raia) {
    const { estado } = mapaOuEstado(raia, estadoDaRaia(raia, dados.logins, maquinas(), agora()));
    const cartao = raiaNoCelular(raia, caixasDaRaia(raia, maquinas(), agora(), opcoes()), estado, agora());
    const secao = el('section', 'mesa-cartao');
    secao.dataset.raia = raia.id;
    secao.setAttribute('aria-label', raia.nome);
    secao.style.setProperty('--raia-cor', `var(--cb-projeto-${raia.cor ?? 1})`);
    if (cartao.caixas.some((c) => c.tipo === 'wait')) secao.dataset.vez = '';
    if (cartao.nota?.tipo === 'sync-velha') secao.dataset.desatualizada = '';
    const topo = el('div', 'mesa-cartao-topo');
    topo.append(el('span', 'mesa-raia-cor'), el('h2', '', raia.nome));
    if (cartao.nota) {
      const nota = el('span', 'mesa-cartao-nota', cartao.nota.t);
      nota.dataset.tipo = cartao.nota.tipo;
      if (cartao.nota.dica) nota.title = cartao.nota.dica;
      // A Sincronia anda a cada segundo (pintarSincronia); a desatualizada pinta também a borda do cartão.
      if (cartao.nota.tipo.startsWith('sync-')) nota.dataset.sync = raia.id;
      topo.append(nota);
    }
    const grade = el('div', 'mesa-cartao-caixas');
    grade.append(...cartao.caixas.map((c) => {
      const caixa = estado ? el('div', 'mesa-cartao-caixa') : link('', 'mesa-cartao-caixa', c.href);
      caixa.dataset.tipo = c.tipo;
      caixa.dataset.caixa = `${raia.id}/${c.id}`;
      caixa.setAttribute('aria-label', c.rotulo);
      const numero = el('span', 'mesa-cartao-numero');
      numero.append(el('b', '', c.n == null ? '–' : String(c.n)));
      if (c.extra) numero.append(el('span', '', c.extra));
      caixa.append(el('span', 'mesa-cartao-nome', c.nome), numero);
      return caixa;
    }));
    secao.append(topo, grade);
    if (estado) {
      secao.dataset.tipo = estado.tipo;
      const aviso = el('div', 'mesa-estado-aviso');
      aviso.append(el('span', 'mesa-estado-texto', estado.texto));
      if (estado.botao) aviso.append(botaoDoEstado(estado.botao, raia));
      secao.append(aviso);
    }
    return secao;
  }

  function colunas() {
    const no = el('div', 'mesa-colunas');
    no.setAttribute('aria-hidden', 'true');
    no.append(el('span'));
    CAIXAS.forEach((c, i) => {
      if (i) no.append(el('span'));
      const coluna = el('span', 'mesa-coluna');
      coluna.dataset.caixa = c.id;
      const nome = el('span', 'mesa-coluna-nome');
      nome.append(icone(ICONE_DA_CAIXA[c.id], 16), c.nome);
      coluna.append(nome, el('span', 'mesa-coluna-frase', c.coluna));
      no.append(coluna);
    });
    return no;
  }

  function blocoDoAviso(bloco) {
    const no = el('div', 'mesa-sem');
    no.dataset.tipo = bloco.tipo;
    const desenho = el('div', 'mesa-sem-desenho');
    desenho.append(clawdSvg({ situacao: 'parada', cor: '#8E8FB0', pose: 'dorme' }));
    const texto = el('div', 'mesa-sem-texto');
    texto.append(el('strong', '', bloco.titulo), el('span', '', bloco.texto));
    if (bloco.nota) texto.append(el('code', '', bloco.nota));
    const linha = el('div', 'mesa-sem-linha');
    linha.append(texto);
    if (bloco.botao && pode()) linha.append(botao(bloco.botao, '', () => pedirMedicao({})));
    no.append(desenho, linha);
    return no;
  }

  function legenda() {
    const no = el('div', 'mesa-legenda');
    no.append(
      el('span', '', 'Clawd de borda tracejada: Sessão de passo de fora da Mesa'),
      el('span', '', '‖ em Espera de uma dependência de Release'),
      el('span', '', 'caixa acesa: espera você'),
      el('span', '', 'ficha na seta: Change que mudou de caixa na última medição'),
    );
    return no;
  }

  function pintarCorpo() {
    if (falha) {
      corpo.replaceChildren(el('p', 'mesa-vazio', `Não consegui ler a Mesa (${falha.message}).`));
      return;
    }
    if (!dados) {
      corpo.replaceChildren(el('p', 'mesa-vazio', 'Carregando…'));
      return;
    }
    const bloco = avisoDaMesa(dados);
    if (bloco) {
      corpo.replaceChildren(blocoDoAviso(bloco));
      return;
    }
    const emCurso = andamentoNo();
    if (celular.matches) {
      const pilha = el('div', 'mesa-pilha');
      pilha.append(...[emCurso, ...raias().map(cartaoNo)].filter(Boolean));
      corpo.replaceChildren(pilha);
      return;
    }
    const rolo = el('div', 'mesa-rolo');
    const mapa = el('div', 'mesa-mapa');
    mapa.append(colunas(), ...raias().map(raiaNo), legenda());
    rolo.append(mapa);
    corpo.replaceChildren(...[emCurso, rolo].filter(Boolean));
  }

  // ---------- gaveta ----------

  /** A linha de cima de uma Change: o número, o título e a idade, inteira um link para a Ficha, com "ficha ›" à direita. */
  function topoDaLinha(raia, pr, titulo, idade, alerta = false) {
    const topo = link('', 'mesa-linha-topo', rotaDaMesa(raia.id, null, pr));
    topo.setAttribute('aria-label', `Abrir a ficha do #${pr}: ${titulo}`);
    const quando = el('span', 'mesa-linha-idade', idade ?? '');
    if (alerta) quando.dataset.alerta = '';
    const ficha = el('span', 'mesa-linha-ficha', 'ficha');
    ficha.append(icone(TRACOS.seguir, 14));
    topo.append(el('span', 'mesa-linha-pr', `#${pr}`), el('span', 'mesa-linha-titulo', titulo), quando, ficha);
    return topo;
  }

  function linhaDaGaveta(raia, l) {
    const no = el('div', 'mesa-linha');
    if (l.statusTipo) no.dataset.status = l.statusTipo;
    const topo = topoDaLinha(raia, l.pr, l.titulo, l.idade, l.alerta);
    const sub = el('div', 'mesa-linha-sub');
    sub.append(el('span', '', l.sub));
    if (l.bundle) sub.append(el('span', 'mesa-bundle', l.bundle));
    no.append(topo, sub);
    if (l.status) {
      const status = el('div', 'mesa-linha-status');
      if (l.statusTipo === 'abrindo') status.append(el('span', 'mesa-girando'));
      else if (l.statusTipo === 'acao') status.append(seloDaAcaoNo(l.selo, l.selo.href ? rotuloDaDivergencia(link('', '', l.selo.href)) : undefined));
      else if (l.statusTipo === 'pipeline') status.append(el('span', 'mesa-girando'));
      else if (l.statusTipo !== 'preparo') status.append(clawd(l.statusTipo));
      status.append(el('span', '', l.status));
      no.append(status);
    }
    if (l.workflows?.length) no.append(workflowsNo(l.workflows));
    if (l.rascunho) no.append(rascunhoNo(l.rascunho));
    if (l.pergunta) no.append(perguntaNo(l.pergunta));
    if (l.botoes?.length) {
      const botoes = botoesNo(raia, l.botoes);
      // Na Validação, Reprovar e Validar ficam à direita (Web-Mesa-Acao-Estados).
      if (l.botoesAoFim) botoes.classList.add('mesa-botoes-fim');
      no.append(botoes);
    }
    return no;
  }

  /** Uma Change em Espera: o porquê e os botões de conferir ou publicar assim mesmo. */
  function esperaNo(raia, e) {
    const linha = el('div', 'mesa-linha');
    linha.dataset.status = 'espera';
    linha.append(topoDaLinha(raia, e.pr, e.titulo, e.idade), el('span', 'mesa-linha-porque', `‖ ${e.porque}`));
    if (e.status) {
      const status = el('div', 'mesa-linha-status');
      // A Ação de conferir (ou o publicar assim mesmo) mostra o selo do Efeito esperado, como nas outras linhas.
      if (e.selo) status.append(seloDaAcaoNo(e.selo, e.selo.href ? rotuloDaDivergencia(link('', '', e.selo.href)) : undefined));
      status.append(el('span', '', e.status));
      linha.append(status);
    }
    if (e.pergunta) linha.append(perguntaNo(e.pergunta));
    if (e.botoes.length) linha.append(botoesNo(raia, e.botoes));
    return linha;
  }

  /** A barra do topo da gaveta: quantas em cada bloco, numa faixa e em palavras (a cor nunca sozinha). */
  function resumoNo(resumo) {
    const no = el('div', 'mesa-resumo');
    const barra = el('div', 'mesa-resumo-barra');
    barra.setAttribute('role', 'img');
    barra.setAttribute('aria-label', resumo.map((r) => `${r.n} ${r.nome}`).join(', '));
    for (const r of resumo.filter((x) => x.n)) {
      const faixa = el('i');
      faixa.dataset.grupo = r.id;
      faixa.style.flexGrow = String(r.n);
      barra.append(faixa);
    }
    const legenda = el('div', 'mesa-resumo-legenda');
    legenda.setAttribute('aria-hidden', 'true');
    legenda.append(...resumo.map((r) => {
      const item = el('span');
      item.dataset.grupo = r.id;
      item.append(el('b', '', String(r.n)), ` ${r.nome}`);
      return item;
    }));
    no.append(barra, legenda);
    return no;
  }

  const MARCA_DO_WORKFLOW = { ok: ['✓', 'verde'], falhou: ['✕', 'falhou'], rodando: ['●', 'rodando'], cancelado: ['↷', 'cancelado'] };
  /** Cada workflow do Pipeline: a marca, o nome e o estado em palavras. */
  function workflowsNo(workflows) {
    const no = el('ul', 'mesa-workflows');
    no.append(...workflows.map((w) => {
      const item = el('li');
      item.dataset.estado = w.estado;
      const [marca, palavra] = MARCA_DO_WORKFLOW[w.estado];
      const sinal = el('span', 'mesa-wf-marca', marca);
      sinal.setAttribute('aria-hidden', 'true');
      item.append(sinal, el('b', '', w.nome), el('span', 'mesa-nota', palavra));
      return item;
    }));
    return no;
  }

  /** A Esteira da Train viva: quanto subiu, por que parou, e as estações na ordem, uma Change por vez. */
  function esteiraNo(raia, e, m) {
    const no = el('section', 'mesa-esteira');
    no.setAttribute('aria-label', 'A Train');
    if (e.porque || m?.statusTipo === 'wait') no.dataset.status = 'wait';
    const cabeca = el('div', 'mesa-esteira-cabeca');
    cabeca.append(el('strong', '', m?.titulo ?? 'Train de fora da Mesa'));
    if (m) cabeca.append(el('span', 'mesa-nota', m.onde ?? m.status));
    const barra = el('div', 'mesa-esteira-barra');
    barra.setAttribute('role', 'progressbar');
    barra.setAttribute('aria-valuemin', '0');
    barra.setAttribute('aria-valuemax', String(e.progresso.total));
    barra.setAttribute('aria-valuenow', String(e.progresso.feitas));
    barra.setAttribute('aria-valuetext', e.progresso.texto);
    for (const p of e.passos) {
      const faixa = el('i');
      faixa.dataset.estado = p.estado;
      barra.append(faixa);
    }
    no.append(cabeca, barra, el('span', 'mesa-esteira-conta', e.progresso.texto));
    if (e.porque) no.append(el('p', 'mesa-train-porque', e.porque));
    if (m?.pergunta) no.append(perguntaNo(m.pergunta));
    if (m?.botoes.length) no.append(botoesNo(raia, m.botoes));
    const estacoes = el('ol', 'mesa-estacoes');
    estacoes.append(...e.passos.map((p) => {
      const item = el('li', 'mesa-estacao');
      item.dataset.estado = p.estado;
      if (p.estado === 'agora' || p.estado === 'falhou') item.setAttribute('aria-current', 'step');
      item.append(topoDaLinha(raia, p.pr, p.titulo, ''), el('span', 'mesa-linha-sub', `@${p.autor} · ${p.texto}`));
      if (p.workflows?.length) item.append(workflowsNo(p.workflows));
      if (p.botoes?.length) item.append(botoesNo(raia, p.botoes));
      return item;
    }));
    no.append(estacoes);
    if (e.fora.length) no.append(el('p', 'mesa-nota', `fora da Train, em Espera: ${e.fora.map((f) => `#${f.pr}`).join(', ')}`));
    return no;
  }

  /** A última fala da sessão parada: o que ela espera de você, o começo e o texto inteiro. */
  function perguntaNo(p) {
    const no = el('div', 'mesa-pergunta');
    no.append(el('p', 'mesa-fim-resumo', p.curto));
    if (p.inteiro) {
      const todo = el('details', 'mesa-fim-todo');
      todo.append(el('summary', '', 'Ler a fala inteira'), el('p', 'mesa-fim-resumo', p.inteiro));
      no.append(todo);
    }
    return no;
  }

  /** O review pronto, para decidir sem abrir a sessão (Desvio 16): veredito, motivos, o que pede você e o texto todo. */
  function rascunhoNo(d) {
    const MAX_MOTIVOS = 4;
    const no = el('div', 'mesa-rascunho');
    no.dataset.veredito = d.aprovado ? 'aprovado' : 'mudancas';
    const veredito = el('p', 'mesa-rascunho-veredito');
    veredito.append(el('b', '', d.aprovado ? 'Aprovado.' : 'Pede mudanças.'), ` ${d.resumo}`);
    no.append(veredito);
    if (d.motivos.length) {
      const lista = el('ul', 'mesa-rascunho-motivos');
      lista.append(...d.motivos.slice(0, MAX_MOTIVOS).map((m) => {
        const item = el('li', '', m.texto);
        if (m.bloqueia) item.dataset.bloqueia = '';
        return item;
      }));
      if (d.motivos.length > MAX_MOTIVOS) lista.append(el('li', 'mesa-rascunho-mais', `e mais ${d.motivos.length - MAX_MOTIVOS} no texto`));
      no.append(lista);
    }
    d.decidir.forEach((t) => {
      const pede = el('p', 'mesa-rascunho-decidir');
      pede.append(el('b', '', 'Para você decidir:'), ` ${t}`);
      no.append(pede);
    });
    if (d.relatorio) {
      const texto = el('details', 'mesa-rascunho-todo');
      texto.append(el('summary', '', 'Ler o review inteiro'), el('pre', 'mesa-rascunho-texto', d.relatorio));
      no.append(texto);
    }
    return no;
  }

  function botoesNo(raia, botoes) {
    const no = el('div', 'mesa-botoes');
    no.append(...botoes.map((b) => botaoDaMesa(raia, b)));
    return no;
  }

  function pintarGaveta() {
    if (alvo.acao) {
      pintarAcao();
      return;
    }
    delete gavetaNo.dataset.acao;
    if (alvo.historico) {
      pintarHistorico();
      return;
    }
    delete gavetaNo.dataset.historico;
    const raia = alvo.caixa ? raias().find((r) => r.id === alvo.raia) : null;
    const doPlano = raia ? planoDa(raia, alvo.caixa) : null;
    const g = raia ? gaveta(raia, alvo.caixa, maquinas(), agora(), { ...opcoes(), plano: doPlano?.plano ?? null }) : null;
    const abrindo = gavetaNo.hidden && Boolean(g);
    const fechando = !gavetaNo.hidden && !g;
    if (abrindo) abriuGaveta = quemAbre();
    gavetaNo.hidden = !g;
    veu.hidden = !g;
    document.body.toggleAttribute('data-mesa-gaveta', Boolean(g));
    if (fechando) { devolverFoco(abriuGaveta); abriuGaveta = null; }
    if (!g) return;
    const caixa = CAIXAS.find((c) => c.id === alvo.caixa);
    gavetaNo.setAttribute('aria-label', `${caixa.nome}, ${raia.nome}`);
    const cabecaDaGaveta = el('div', 'mesa-gaveta-cabeca');
    const fechar = link('', 'mesa-fechar', rotaDaMesa(raia.id));
    fechar.setAttribute('aria-label', 'Fechar');
    fechar.append(icone(FECHAR, 16));
    cabecaDaGaveta.append(icone(ICONE_DA_CAIXA[caixa.id], 22), el('h2', '', g.titulo), el('span', 'mesa-gaveta-n', String(g.n)));
    if (g.emEspera) cabecaDaGaveta.append(el('span', 'mesa-nota', g.emEspera));
    cabecaDaGaveta.append(el('span', 'mesa-espaco'), fechar);
    const partes = [cabecaDaGaveta, el('p', 'mesa-gaveta-frase', g.frase)];
    // Celular (Cel-Mesa-Caixa): o ▶ da caixa vai no pé da folha, com a nota de como ele abre, e sai do topo.
    const doPe = celular.matches ? caixasDaRaia(raia, maquinas(), agora(), opcoes()).find((c) => c.id === caixa.id)?.botao : null;
    if (g.cabeca && !doPe) {
      const acao = el('div', 'mesa-gaveta-acao');
      acao.append(botaoDaMesa(raia, g.cabeca.botao));
      if (g.cabeca.nota) acao.append(el('span', 'mesa-nota', g.cabeca.nota));
      partes.push(acao);
    }
    if (g.porqueDaTrain) partes.push(el('p', 'mesa-train-porque', g.porqueDaTrain));
    if (g.resumo.some((r) => r.n)) partes.push(resumoNo(g.resumo));
    if (erroDaAcao) {
      const erro = el('p', 'mesa-gaveta-erro', erroDaAcao);
      erro.setAttribute('role', 'alert');
      partes.push(erro);
    }
    // A Train de fora rola junto com as linhas.
    const lista = el('div', 'mesa-gaveta-lista');
    if (g.train && !g.esteira) {
      const train = el('div', 'mesa-train');
      const texto = el('div', 'mesa-train-texto');
      texto.append(el('strong', '', g.train.titulo), el('span', '', g.train.sub));
      train.append(clawd('fora'), texto);
      if (g.train.botoes.length) train.append(botoesNo(raia, g.train.botoes));
      lista.append(train);
    }
    // O review de fora cujo PR já andou: aberto e antes das linhas, porque é ele que o cartão conta em "em review".
    if (g.reviewsSemLinha.length) {
      const bloco = el('details', 'mesa-sobras');
      bloco.open = true;
      const titulo = el('summary', 'mesa-bloco-titulo');
      titulo.append(el('b', '', `Em review fora da Mesa · ${g.reviewsSemLinha.length}`), el('span', 'mesa-nota', 'o PR já saiu de Revisar e o registro ficou aberto'));
      bloco.append(titulo, ...g.reviewsSemLinha.map((s) => {
        const linha = el('div', 'mesa-sobra');
        linha.append(el('span', 'mesa-linha-pr', `#${s.pr}`), el('span', '', s.texto));
        if (s.botoes.length) linha.append(botoesNo(raia, s.botoes));
        return linha;
      }));
      lista.append(bloco);
    }
    // Com a Train viva, o cartão da Ação dela vira a cabeça da Esteira.
    const daTrain = g.esteira ? g.daEsteira : null;
    const deFora = g.esteira && g.train && !daTrain ? { titulo: g.train.titulo, onde: g.train.sub, botoes: g.train.botoes } : null;
    if (g.esteira) lista.append(esteiraNo(raia, g.esteira, daTrain ?? deFora));
    else if (doPlano?.pedindo && !doPlano.plano) lista.append(el('p', 'mesa-nota', 'lendo a ordem da Train no Dev-flow (leva cerca de 1 min)…'));
    else if (doPlano?.erro && !doPlano.plano) lista.append(el('p', 'mesa-nota', `não deu para ler a ordem da Train: ${doPlano.erro}`));
    for (const grupo of g.grupos) {
      if (grupo.id === 'livre' && g.esteira) continue;
      const linhas = grupo.linhas.map((l) => linhaDaGaveta(raia, l));
      if (grupo.id === 'nao') {
        linhas.push(...g.espera.map((e) => esperaNo(raia, e)));
        if (!linhas.length) continue;
        const bloco = el('details', 'mesa-grupo');
        bloco.dataset.grupo = grupo.id;
        const resumo = el('summary', 'mesa-bloco-titulo mesa-grupo-titulo');
        resumo.append(el('b', '', `${grupo.nome} · ${linhas.length}`), el('span', 'mesa-nota', grupo.nota));
        bloco.append(resumo);
        if (g.conferirTodas) bloco.append(botoesNo(raia, [g.conferirTodas]));
        bloco.append(...linhas);
        lista.append(bloco);
        continue;
      }
      if (!linhas.length) continue;
      const bloco = el('section', 'mesa-grupo');
      bloco.dataset.grupo = grupo.id;
      const titulo = el('div', 'mesa-bloco-titulo mesa-grupo-titulo');
      titulo.append(el('b', '', `${grupo.nome} · ${linhas.length}`), el('span', 'mesa-nota', grupo.nota));
      bloco.append(titulo, ...linhas);
      lista.append(bloco);
    }
    if (!g.linhas.length && !g.espera.length && !g.esteira) lista.append(el('p', 'mesa-nota', caixa.vazia));
    if (g.sobras.length) {
      const sobras = el('details', 'mesa-sobras');
      const titulo = el('summary', 'mesa-bloco-titulo');
      titulo.append(el('b', '', `Rascunhos sem uso · ${g.sobras.length}`), el('span', 'mesa-nota', 'o PR saiu de Revisar'));
      sobras.append(titulo);
      if (g.descartarSobras) sobras.append(botoesNo(raia, [g.descartarSobras]));
      sobras.append(...g.sobras.map((s) => {
        const linha = el('div', 'mesa-sobra');
        linha.append(el('span', 'mesa-linha-pr', `#${s.pr}`), el('span', '', s.texto));
        if (s.botoes.length) linha.append(botoesNo(raia, s.botoes));
        return linha;
      }));
      lista.append(sobras);
    }
    partes.push(lista);
    if (doPe) {
      const pe = el('div', 'mesa-gaveta-pe');
      pe.append(botaoDaMesa(raia, { ...doPe, t: `▶ ${doPe.t}`, classe: 'cheio' }),
        el('span', 'mesa-nota', 'uma Ação por Change; a máquina se escolhe antes de abrir'));
      partes.push(pe);
    }
    gavetaNo.replaceChildren(...partes);
    if (abrindo) fechar.focus();
  }

  // ---------- a Ação aberta (Web-Mesa-Acao e Cel-Mesa-Acao): a gaveta no painel largo, a folha no celular ----------

  /** { id, dados, erro, enviando, erroSaida, maisAberto } da Ação do endereço, ou null. */
  let acao = null;
  /** A leitura mais nova da Ação: uma resposta velha (o carimbo e a saída lendo juntos) não pinta por cima. */
  let leituraDaAcao = 0;
  // A nota fica montada entre os redesenhos: o que você digitou não some quando a Ação é relida.
  const notaNo = el('textarea', 'mesa-acao-nota');
  notaNo.id = 'mesa-acao-nota';
  notaNo.rows = 2;
  notaNo.placeholder = 'Ex.: publiquei o review à mão';
  notaNo.dataset.foco = 'nota';
  // "Dar por resolvida" fica ligado e confere a nota no clique: desligado, o botão recomendado parecia indisponível.
  const NOTA_VAZIA = 'Escreva o que aconteceu para dar por resolvida.';
  notaNo.addEventListener('input', () => {
    if (acao?.erroSaida === NOTA_VAZIA && notaNo.value.trim()) {
      acao.erroSaida = '';
      pintarGaveta();
    }
  });

  async function lerAcao() {
    const { id } = acao;
    const vez = ++leituraDaAcao;
    const minha = () => vez === leituraDaAcao && acao?.id === id;
    try {
      const d = await api.get(`/api/mesa/acao/${encodeURIComponent(id)}`);
      if (minha()) Object.assign(acao, { dados: d, erro: null });
      if (minha() && acao.pipeline === undefined) lerPipeline(d);
    } catch (error) {
      if (minha()) acao.erro = error.status === 404 ? 'Esta Ação não existe mais.' : `Não deu para ler a Ação: ${error.message}.`;
    }
    if (minha()) pintarGaveta();
  }

  /**
   * O Pipeline da Change da Ação (GET /api/mesa/pipeline), uma vez por Ação aberta: chega depois, porque pode levar
   * o flow.sh e o Woodpecker. A do review não tem Pipeline; sem Change, nada a ler.
   */
  async function lerPipeline(d) {
    const { id } = acao;
    const change = d.change ?? d.pr;
    acao.pipeline = null;
    if (!d.raia || !change || d.caixa === 'revisar') return;
    try {
      const p = await api.get(`/api/mesa/pipeline/${encodeURIComponent(d.raia)}/${change}`);
      if (acao?.id !== id) return;
      acao.pipeline = pipelineDaVista(p, d.pr);
      pintarGaveta();
    } catch { /* sem o bloco: o resto da Ação fica */ }
  }

  /** As duas saídas da Divergência: resolver (com a nota) fica nesta Ação; tentar de novo abre a Ação nova. */
  async function sair(saida) {
    const { id } = acao;
    const daqui = () => acao?.id === id;
    if (saida === 'resolver' && !notaNo.value.trim()) {
      acao.erroSaida = NOTA_VAZIA;
      notaNo.focus();
      pintarGaveta();
      return;
    }
    acao.enviando = true;
    acao.erroSaida = '';
    anuncio.textContent = 'enviando…';
    pintarGaveta();
    try {
      if (saida === 'resolver') {
        await api.post(`/api/mesa/acao/${encodeURIComponent(id)}/resolver`, { nota: notaNo.value });
        notaNo.value = '';
        await lerAcao();
      } else {
        const r = await api.post(`/api/mesa/acao/${encodeURIComponent(id)}/refazer`, { aparelho: celular.matches ? 'celular' : 'mac' });
        const nova = r?.acoes?.[0];
        if (nova && daqui()) location.hash = rotaDaAcao(alvo.raia, nova.id);
        else if (!nova && daqui()) acao.erroSaida = `Não deu para tentar de novo: ${r?.recusadas?.[0]?.motivo ?? 'a Change saiu da caixa'}.`;
      }
    } catch (error) {
      // O 409 do pedido igual traz a Ação que já está em curso: ela abre no lugar desta.
      if (error.acao?.id && daqui()) location.hash = rotaDaAcao(alvo.raia, error.acao.id);
      else if (daqui()) acao.erroSaida = `Não deu para ${saida === 'resolver' ? 'dar por resolvida' : 'tentar de novo'}: ${error.message}.`;
    }
    if (acao?.id === id) {
      acao.enviando = false;
      pintarGaveta();
    }
  }

  /**
   * O Investigar da Divergência (POST /api/mesa/acao/<id>/investigar): abre a sessão de Investigação no Mac, ou a que já
   * existe, e mostra a conversa dela. Conferir a conta do Claude pode levar até 30 s: o botão diz que está abrindo.
   */
  async function investigar() {
    const { id } = acao;
    if (acao.investigando) return;
    acao.investigando = true;
    acao.erroInvestigar = '';
    anuncio.textContent = 'abrindo a Investigação…';
    pintarGaveta();
    try {
      const { sessionId } = await api.post(`/api/mesa/acao/${encodeURIComponent(id)}/investigar`, {});
      if (acao?.id === id) location.hash = `#sessao=${encodeURIComponent(sessionId)}`;
    } catch (error) {
      if (acao?.id === id) acao.erroInvestigar = `Não deu para investigar: ${error.message}. Resolva isso e clique em Investigar de novo.`;
    }
    if (acao?.id === id) {
      acao.investigando = false;
      pintarGaveta();
    }
  }

  /** A falha do Investigar, ou null. */
  function erroInvestigarNo() {
    if (!acao.erroInvestigar) return null;
    const erro = el('p', 'mesa-gaveta-erro', acao.erroInvestigar);
    erro.setAttribute('role', 'alert');
    return erro;
  }

  /** O bloco "O que fazer" da Divergência: a saída recomendada e o Investigar (só com o Ajuste Abrir sessões). */
  function oQueFazerNo(v) {
    const no = blocoNo('O que fazer', el('span', 'mesa-acao-valor', v.guia.texto));
    if (!v.investigar || !podeAgir()) {
      // O Investigar do Aviso pede mesmo sem o botão aqui: a falha dele aparece assim mesmo.
      no.append(...[erroInvestigarNo()].filter(Boolean));
      return no;
    }
    const linha = el('div', 'mesa-acao-investigar');
    const bt = comFoco(botao(acao.investigando ? 'Abrindo…' : 'Investigar', 'mesa-acao-bt', investigar), 'investigar');
    // aria-disabled, não disabled: o foco fica no botão enquanto a sessão abre.
    if (acao.investigando) bt.setAttribute('aria-disabled', 'true');
    bt.setAttribute('aria-describedby', 'mesa-acao-investigar-dica');
    const dica = el('span', 'mesa-acao-dica', v.investigar.dica);
    dica.id = 'mesa-acao-investigar-dica';
    linha.append(dica, bt);
    no.append(linha, ...[erroInvestigarNo()].filter(Boolean));
    return no;
  }

  /** O que a Investigação achou (o último propor_saida): a causa, o porquê ou o que faltou ver, e a Origem. */
  function investigacaoNo(r) {
    const no = blocoNo(`${r.rotulo}, pela Investigação`, el('span', 'mesa-acao-valor', r.causa), el('p', 'mesa-acao-detalhe', r.detalhe));
    no.dataset.bloco = 'investigacao';
    no.append(el('span', 'mesa-acao-lido', r.origem));
    return no;
  }

  /**
   * A nota que a Investigação escreveu entra no campo do "Dar por resolvida" uma vez por recomendação, e só se o dono
   * não escreveu outra coisa nele: o que vai no resolver é sempre o que está no campo.
   */
  function notaDaInvestigacao(r) {
    if (!r || acao.recomendacaoVista === r.id) return;
    notaNo.value = notaDoCampo(notaNo.value, acao.notaDaInvestigacao ?? '', r.nota);
    acao.recomendacaoVista = r.id;
    acao.notaDaInvestigacao = r.nota ?? '';
  }

  /** O nó que o redesenho da Ação devolve ao foco, pela chave. */
  function comFoco(no, chave) {
    no.dataset.foco = chave;
    return no;
  }

  function blocoNo(rotulo, ...filhos) {
    const no = el('div', 'mesa-acao-bloco');
    no.append(el('p', 'mesa-acao-rotulo', rotulo), ...filhos);
    return no;
  }

  /** Quem, quando, como, por quê e o contexto, numa lista de termos. */
  function fichaNo(v) {
    const dl = el('dl', 'mesa-acao-ficha');
    for (const f of v.ficha) {
      const dd = el('dd', '', f.texto);
      if (f.comando) dd.prepend(el('code', '', f.comando), f.texto ? ' · ' : '');
      if (f.sessao) dd.append(' · ', comFoco(link('ver a conversa', '', f.sessao), 'conversa'));
      dl.append(el('dt', '', f.rotulo), dd);
    }
    if (v.nota) dl.append(el('dt', '', 'Nota'), el('dd', '', v.nota));
    if (v.refeitaDe) {
      const dd = el('dd');
      dd.append(comFoco(link('a Ação anterior', '', v.refeitaDe), 'anterior'));
      dl.append(el('dt', '', 'Tenta de novo'), dd);
    }
    if (v.refeitaPor) {
      const dd = el('dd');
      dd.append(comFoco(link('a Ação nova', '', v.refeitaPor), 'nova'));
      dl.append(el('dt', '', 'Tentada de novo'), dd);
    }
    return dl;
  }

  function historicoNo(v) {
    const ol = el('ol', 'mesa-acao-historico');
    ol.append(...v.historico.map((h) => {
      const li = el('li');
      li.dataset.estado = h.estado;
      li.append(el('span', 'mesa-acao-hora', h.hora), el('b', '', h.rotulo), el('span', '', h.porQue));
      return li;
    }));
    return ol;
  }

  function pintarAcao() {
    // Abre do nada, da gaveta da caixa (o ⚠ de uma linha) ou de outra Ação (tentar de novo): o foco vai ao ✕.
    const abrindo = gavetaNo.hidden || gavetaNo.dataset.acao !== acao?.id;
    if (gavetaNo.hidden) abriuGaveta = quemAbre();
    const foco = gavetaNo.contains(document.activeElement) ? document.activeElement.dataset?.foco : null;
    gavetaNo.hidden = false;
    veu.hidden = false;
    gavetaNo.dataset.acao = acao?.id ?? '';
    document.body.toggleAttribute('data-mesa-gaveta', true);
    const fechar = link('', 'mesa-fechar', rotaDaMesa(alvo.raia));
    fechar.setAttribute('aria-label', 'Fechar');
    fechar.dataset.foco = 'fechar';
    fechar.append(icone(FECHAR, 16));
    const v = acao?.dados ? acaoAberta(acao.dados, maquinas(), agora(), raias().find((r) => r.id === alvo.raia)) : null;
    gavetaNo.setAttribute('aria-label', v ? `Ação ${v.titulo}` : 'Ação');
    if (v && acao.estadoDito !== acao.dados.estado) {
      if (acao.estadoDito) anuncio.textContent = `${v.titulo}: ${v.selo.rotulo ?? v.selo.t}`;
      acao.estadoDito = acao.dados.estado;
    }
    const cabecaNo = el('div', 'mesa-gaveta-cabeca mesa-acao-cabeca');
    const texto = el('div', 'mesa-acao-texto');
    const linha = el('div', 'mesa-acao-titulo');
    linha.append(el('h2', '', v?.titulo ?? 'Ação'));
    texto.append(linha);
    // Largo: o selo ao lado do título e a frase embaixo; celular: o título sozinho e o selo ao lado da frase.
    const estado = celular.matches ? el('div', 'mesa-acao-estado') : null;
    if (v) (estado ?? linha).append(seloDaAcaoNo(v.selo));
    if (v?.frase) (estado ?? texto).append(el('span', 'mesa-acao-frase', v.frase));
    cabecaNo.append(texto, fechar);
    const partes = [cabecaNo];
    if (estado?.childNodes.length) partes.push(estado);
    if (!v) {
      const msg = el('p', 'mesa-nota', acao?.erro ?? 'lendo a Ação…');
      if (acao?.erro) msg.setAttribute('role', 'alert');
      partes.push(msg);
    } else {
      const lista = el('div', 'mesa-gaveta-lista mesa-acao-lista');
      const lado = el('div', 'mesa-acao-lado');
      const mostra = blocoNo(v.lido && celular.matches ? `O Dev-flow mostra · ${v.lido.split(' · ').at(-1)}` : 'O Dev-flow mostra', el('span', 'mesa-acao-valor', v.mostra ?? '—'));
      mostra.dataset.estado = v.selo.estado;
      if (v.lido && !celular.matches) mostra.append(el('span', 'mesa-acao-lido', v.lido));
      lado.append(blocoNo('Esperado', el('span', 'mesa-acao-valor', v.esperado ?? '—')), mostra);
      lista.append(lado);
      // A Divergência orienta a saída: o Efeito que o painel já vê e o que fazer.
      if (v.guia?.efeito) lista.append(blocoNo('O painel já vê', el('span', 'mesa-acao-valor', v.guia.efeito)));
      if (v.guia?.investigacao) lista.append(investigacaoNo(v.guia.investigacao));
      if (v.guia) lista.append(oQueFazerNo(v));
      // A Ação que já saiu da Divergência (o Aviso velho) não tem o bloco: a recusa do Investigar fica no topo da lista.
      else if (acao.erroInvestigar) lista.prepend(erroInvestigarNo());
      // O Pipeline do Woodpecker: com token, os passos, o log e o Reexecutar; sem token, o status e o link.
      const raiaDaAcao = raias().find((r) => r.id === alvo.raia);
      const reexecutar = podeAgir() && raiaDaAcao ? (b) => botaoDaMesa(raiaDaAcao, b) : null;
      for (const item of acao.pipeline ?? []) {
        const pipeline = el('div', 'mesa-acao-bloco');
        pipeline.dataset.bloco = 'pipeline';
        pipeline.append(...pipelineNos(item, { comPr: acao.pipeline.length > 1, botao: reexecutar }));
        lista.append(pipeline);
      }
      if (celular.matches) {
        const mais = el('details', 'mesa-acao-bloco mesa-acao-mais');
        // Fica como você deixou quando a Ação é relida.
        mais.open = Boolean(acao.maisAberto);
        mais.addEventListener('toggle', () => { acao.maisAberto = mais.open; });
        mais.append(el('summary', '', 'Quem, quando, por quê e histórico'), fichaNo(v), historicoNo(v));
        lista.append(mais);
      } else {
        lista.append(blocoNo('Quem, quando, como e por quê', fichaNo(v)), blocoNo('Histórico', historicoNo(v)));
      }
      partes.push(lista);
      if (v.saidas) {
        notaDaInvestigacao(v.guia.investigacao);
        const pe = el('div', 'mesa-acao-pe');
        const rotulo = el('label', '', 'O que aconteceu? ');
        rotulo.htmlFor = notaNo.id;
        rotulo.append(el('span', '', celular.matches ? 'Para dar por resolvida.' : 'Obrigatório para dar por resolvida.'));
        const classe = (saida) => (v.guia.saida === saida ? 'cheio mesa-acao-bt' : 'mesa-acao-bt');
        const resolverBt = botao('Dar por resolvida', classe('resolver'), () => sair('resolver'));
        resolverBt.dataset.foco = 'resolver';
        resolverBt.disabled = Boolean(acao.enviando);
        const refazerBt = botao('Tentar de novo', classe('refazer'), () => sair('refazer'));
        refazerBt.dataset.foco = 'refazer';
        refazerBt.disabled = Boolean(acao.enviando);
        const botoes = el('div', 'mesa-acao-botoes');
        botoes.append(resolverBt, refazerBt);
        pe.append(rotulo, notaNo, botoes);
        const notaFalta = acao.erroSaida === NOTA_VAZIA;
        // O aria-invalid vazio vale false: o erro da nota precisa do "true".
        if (notaFalta) {
          notaNo.setAttribute('aria-invalid', 'true');
          notaNo.setAttribute('aria-describedby', 'mesa-acao-erro');
        } else {
          notaNo.removeAttribute('aria-invalid');
          notaNo.removeAttribute('aria-describedby');
        }
        if (acao.erroSaida) {
          const erro = el('p', 'mesa-gaveta-erro', acao.erroSaida);
          erro.id = 'mesa-acao-erro';
          erro.setAttribute('role', 'alert');
          pe.append(erro);
        }
        partes.push(pe);
      }
    }
    gavetaNo.replaceChildren(...partes);
    // O redesenho troca os nós: o foco volta ao mesmo controle; sem ele (o botão saiu), ao ✕.
    // O botão desligado enquanto a saída vai não recebe foco: ele fica no ✕.
    if (abrindo || foco) ((!abrindo && gavetaNo.querySelector(`[data-foco="${foco}"]:not(:disabled)`)) || fechar).focus();
  }

  // ---------- o histórico das Ações da raia (#127): a mesma gaveta, lida uma vez por abertura ----------

  /** { raia, acoes, proximo, lendo, erro, focar } do endereço, ou null; `focar` é a linha que recebe o foco no "mais antigas". */
  let historico = null;

  /** Uma página do histórico (GET /api/mesa/acoes?ate=): a primeira desde agora, as outras desde a última lida. */
  async function lerHistorico() {
    const h = historico;
    h.lendo = true;
    h.erro = '';
    try {
      const ate = h.proximo ?? Date.now();
      const d = await api.get(`/api/mesa/acoes?raia=${encodeURIComponent(h.raia)}&ate=${encodeURIComponent(ate)}`);
      if (historico !== h) return;
      h.acoes.push(...d.historico);
      h.proximo = d.proximo;
    } catch (error) {
      if (historico === h) h.erro = `Não deu para ler o histórico: ${error.message}.`;
    }
    if (historico !== h) return;
    h.lendo = false;
    pintarGaveta();
  }

  function pintarHistorico() {
    const abrindo = gavetaNo.hidden || gavetaNo.dataset.historico !== historico.raia;
    if (gavetaNo.hidden) abriuGaveta = quemAbre();
    const foco = gavetaNo.contains(document.activeElement) ? document.activeElement.dataset?.foco : null;
    gavetaNo.hidden = false;
    veu.hidden = false;
    gavetaNo.dataset.historico = historico.raia;
    document.body.toggleAttribute('data-mesa-gaveta', true);
    const raia = raias().find((r) => r.id === historico.raia);
    gavetaNo.setAttribute('aria-label', `Histórico das Ações, ${raia?.nome ?? historico.raia}`);
    const fechar = link('', 'mesa-fechar', rotaDaMesa(alvo.raia));
    fechar.setAttribute('aria-label', 'Fechar');
    fechar.dataset.foco = 'fechar';
    fechar.append(icone(FECHAR, 16));
    const cabeca = el('div', 'mesa-gaveta-cabeca');
    cabeca.append(el('h2', '', 'Histórico das Ações'), el('span', 'mesa-espaco'), fechar);
    const partes = [cabeca, el('p', 'mesa-gaveta-frase', 'As Ações encerradas da raia: validadas, canceladas e resolvidas. Cada uma abre com o histórico dela.')];
    if (raias().length > 1) {
      const nav = el('nav', 'mesa-historico-raias');
      nav.setAttribute('aria-label', 'Raia');
      nav.append(...raias().map((r) => {
        const a = link(r.nome, 'mesa-historico-raia', rotaDoHistorico(r.id));
        if (r.id === historico.raia) a.setAttribute('aria-current', 'page');
        return a;
      }));
      partes.push(nav);
    }
    const lista = el('div', 'mesa-gaveta-lista mesa-historico-lista');
    lista.append(...historicoDaRaia(historico.raia, historico.acoes, agora()).map((a, i) => {
      const no = link('', 'mesa-andamento-linha mesa-historico-linha', a.href);
      no.dataset.estado = a.selo.estado;
      no.dataset.foco = `linha-${i}`;
      const titulo = el('span', 'mesa-andamento-titulo');
      titulo.append(el('b', '', a.titulo), el('span', '', a.changes));
      no.append(seloDaAcaoNo(a.selo), titulo, el('span', 'mesa-andamento-quem', a.quem), el('span', 'mesa-andamento-tempo', a.quando));
      return no;
    }));
    if (historico.erro) {
      const erro = el('p', 'mesa-gaveta-erro', historico.erro);
      erro.setAttribute('role', 'alert');
      lista.append(erro);
    } else if (historico.lendo) lista.append(el('p', 'mesa-nota', 'lendo o histórico…'));
    else if (!historico.acoes.length) lista.append(el('p', 'mesa-nota', 'Nenhuma Ação encerrada nesta raia ainda.'));
    if (historico.proximo && !historico.lendo) {
      const mais = botao('mais antigas', 'mesa-andamento-mais', () => {
        historico.focar = historico.acoes.length;
        lerHistorico();
      });
      mais.dataset.foco = 'mais';
      lista.append(mais);
    }
    partes.push(lista);
    gavetaNo.replaceChildren(...partes);
    // As mais antigas chegam no lugar do botão: o foco vai à primeira delas, como no "mais N Ações" do Andamento.
    const nova = !historico.lendo && historico.focar !== undefined ? gavetaNo.querySelector(`[data-foco="linha-${historico.focar}"]`) : null;
    if (!historico.lendo) delete historico.focar;
    if (abrindo) fechar.focus();
    else if (nova || foco) (nova ?? gavetaNo.querySelector(`[data-foco="${foco}"]`) ?? fechar).focus();
  }

  const fecharGaveta = () => { location.hash = rotaDaMesa(alvo.raia); };
  veu.addEventListener('click', fecharGaveta);
  gavetaNo.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    fecharGaveta();
  });

  /** A raia do endereço fica à vista; a ficha de um PR abre se ela foi ligada (senão, só a raia). */
  function mostrarAlvo() {
    if (ficha && alvo.pr && alvo.raia) {
      if (!fichaAberta) abriuFicha = quemAbre();
      ficha.abrir(raiz, alvo.raia, alvo.pr);
      fichaAberta = true;
    } else if (fichaAberta) {
      ficha.fechar();
      fichaAberta = false;
      // A ficha volta para a gaveta ou para a raia: o foco volta a quem a abriu, ou ao ✕ da gaveta redesenhada.
      if (alvo.caixa && !abriuFicha?.no?.isConnected) gavetaNo.querySelector('.mesa-fechar')?.focus();
      else devolverFoco(abriuFicha);
      abriuFicha = null;
    }
    if (alvo.raia && !alvo.caixa) {
      [...corpo.querySelectorAll('[data-raia]')].find((no) => no.dataset.raia === alvo.raia)?.scrollIntoView({ block: 'nearest' });
    }
  }

  function pintar() {
    pintarCabeca();
    pintarAlerta();
    pintarCorpo();
    pintarBusca();
    pintarGaveta();
  }

  return {
    /** A raia de GET /api/mesa com este id, ou null: a ficha lê dela a linha da Change e a Espera. */
    raia: (id) => raias().find((r) => r.id === id) ?? null,
    /** Os botões da Ficha: o mesmo agir da gaveta, e as máquinas e o podeAgir da última leitura. */
    agir: (id, b, no) => agir(raias().find((r) => r.id === id) ?? { id }, b, no),
    daMesa: () => ({ maquinas: maquinas(), podeAgir: podeAgir() }),
    /** Cada render: a primeira vez (e a cada volta à visão) lê a Mesa e pede as medições velhas; depois, só quando o carimbo muda. */
    desenhar() {
      if (!aberta) {
        aberta = true;
        if (!dados) pintar();
        carregar({ medirVelhas: true });
      } else if (!carregando && versao() !== lida) carregar();
    },
    /** O endereço mudou (ou a visão abriu): `alvo` é o de mesaDoEndereco, null para a Mesa inteira. */
    abrir(novo) {
      alvo = novo ?? { raia: null, caixa: null, pr: null };
      erroDaAcao = '';
      if (alvo.acao && acao?.id !== alvo.acao) {
        acao = { id: alvo.acao, dados: null, erro: null, enviando: false, erroSaida: '' };
        notaNo.value = '';
        lerAcao();
      } else if (!alvo.acao) acao = null;
      // O Investigar do Aviso: o toque do dono pede a Investigação; o endereço volta ao da Ação, para recarregar não pedir de novo.
      if (alvo.investigar) {
        history.replaceState(null, '', rotaDaAcao(alvo.raia, alvo.acao));
        alvo = { ...alvo, investigar: false };
        investigar();
      }
      if (alvo.historico && historico?.raia !== alvo.raia) {
        historico = { raia: alvo.raia, acoes: [], proximo: null, lendo: true, erro: '' };
        lerHistorico();
      } else if (!alvo.historico) historico = null;
      if (!dados) return;
      pintarGaveta();
      mostrarAlvo();
    },
    /** Outra visão entrou: a próxima volta lê de novo e pede as medições velhas. */
    sair() {
      aberta = false;
      if (!gavetaNo.hidden) document.body.removeAttribute('data-mesa-gaveta');
    },
    /** A cada segundo, com a Mesa aberta: a Sincronia de cada raia e os segundos de uma medição em curso. */
    atualizarTempos() {
      if (!dados) return;
      pintarSincronia();
      // shortcut: redesenha o corpo inteiro enquanto alguma raia mede (perde o foco de dentro dele); se incomodar, só os textos.
      if (raias().some((r) => r.medindo) && !arrastada) {
        pintarCorpo();
        pintarBusca();
      }
    },
  };
}
