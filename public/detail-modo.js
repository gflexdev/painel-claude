// O modo e a demanda no detalhe de uma sessão do motor (spec 3.9; quadros Investigacao, Entrega, Livre e Celular):
// as pílulas, o bloco Modo, a faixa de concluir, a entrega mais nova, a proposta do Claude e a janela Passar para
// Livre. Os textos vêm de modos.js; aqui só o DOM e as rotas. Todo texto vai por textContent (o markdown também).
import { criarCartaoDaFilha } from './cartao-maquina-view.js';
import { ligarComandos } from './comandos-view.js';
import { fecharAoTocarFora } from './fechar-fora.js';
import { el } from './format.js';
import { rotaDaSessao } from './acoes.js';
import { renderMarkdown } from './markdown.js';
import { rotaDaProposta } from './projetos.js';
import {
  DESCRICAO_DO_MODO, PEDIDO_DE_PARTIDA, cabecaDaEntrega, erroDoLivre, fraseDaFaixa, linhaDaDemanda, mostraBlocoDoModo, mostraFaixa, respondeNaFicha,
  nomeDoModo, outroModo, pilulaDoEstado, pilulaDoModo, rotaDaDemanda, textoDaProposta, textoDoLivre,
} from './modos.js';

const $ = (id) => document.getElementById(id);
/** A mesma largura do detail.js: daqui para baixo o detalhe é a folha do celular (pílula curta, entrega fechada). */
const LARGA = '(min-width: 900px)';
const partesEmNos = (partes) => partes.map(({ texto, forte }) => (forte ? el('strong', '', texto) : document.createTextNode(texto)));

/**
 * @param {{ api: object, sessionId: () => string|null, onDone: () => void, onOpened: (id: string) => void }} deps
 *   `onDone` relê o detalhe depois de uma ação; `onOpened` abre a sessão Livre nova no detalhe
 */
export function createModo({ api, sessionId, onDone, onOpened }) {
  const retorno = $('motor-demanda-retorno');
  const entrega = $('motor-entrega');
  const livre = $('livre');
  const pedido = $('livre-pedido');
  const anexar = $('livre-anexar');
  const abrir = $('livre-abrir');
  const erro = $('livre-erro');
  /** O último detalhe pintado (GET /api/sessions/:id) e, com a janela aberta, a sessão de leitura que ela encerra. */
  let atual = null;
  let idDoLivre = null;
  let ocupado = false;
  /** O cartão de Máquina da filha aberto (cartao-maquina-view.js): a mesma peça enquanto o cartão é o mesmo. */
  let cartaoFilha = null;

  let agindo = false;
  // Com um pedido no ar os outros cliques são ignorados e o botão clicado fica desligado.
  const agir = async (rota, corpo, feito, botao) => {
    if (agindo) return;
    agindo = true;
    if (botao) botao.disabled = true;
    retorno.textContent = 'enviando…';
    try {
      await api.post(rota, corpo);
      retorno.textContent = feito;
      onDone();
    } catch (error) {
      retorno.textContent = `Não deu: ${error.message}`;
    } finally {
      agindo = false;
      if (botao) botao.disabled = false;
    }
  };
  const trocar = (modo, botao) => agir(rotaDaSessao(sessionId(), 'modo'), { modo }, `Modo agora: ${nomeDoModo(modo)}.`, botao);

  const syncLivre = () => {
    abrir.disabled = ocupado || !pedido.value.trim();
    $('livre-cancelar').disabled = ocupado;
    const comEntrega = anexar.checked && Boolean(atual?.entrega);
    $('livre-dica').textContent = comEntrega ? 'Até 4 000 caracteres. A entrega vai anexada ao fim.' : 'Até 4 000 caracteres.';
    $('livre-previa').hidden = !comEntrega;
  };

  function abrirLivre() {
    if (!atual) return;
    idDoLivre = sessionId();
    const { modo, maquina, modelo } = atual.motorInfo;
    const daDemanda = atual.entrega;
    $('livre-sub').textContent = textoDoLivre({ modo, maquina, modelo });
    pedido.value = daDemanda ? PEDIDO_DE_PARTIDA : '';
    $('livre-anexar-linha').hidden = !daDemanda;
    anexar.checked = Boolean(daDemanda);
    $('livre-anexar-texto').textContent = daDemanda ? `Anexar a entrega da ${nomeDoModo(daDemanda.modo)}` : '';
    $('livre-previa-texto').replaceChildren(daDemanda ? renderMarkdown(daDemanda.texto) : '');
    erro.hidden = true;
    syncLivre();
    livre.showModal();
    pedido.focus();
  }

  $('livre-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    if (ocupado || !atual) return;
    ocupado = true;
    erro.hidden = true;
    syncLivre();
    try {
      const { sessionId: nova } = await api.post(rotaDaSessao(idDoLivre, 'livre'), {
        pedido: pedido.value,
        comEntrega: anexar.checked && Boolean(atual.entrega),
      });
      livre.close();
      onOpened(nova);
    } catch (error) {
      erro.textContent = erroDoLivre(atual?.motorInfo?.modo, error.message);
      erro.hidden = false;
    } finally {
      ocupado = false;
      syncLivre();
    }
  });
  pedido.addEventListener('input', syncLivre);
  // A sessão Livre nasce na máquina e na pasta da de leitura: a lista vem dela.
  ligarComandos(pedido, {
    api,
    rota: () => (idDoLivre ? `/api/comandos?sessao=${encodeURIComponent(idDoLivre)}` : null),
    maquina: () => atual?.motorInfo?.maquina ?? null,
  });
  anexar.addEventListener('change', syncLivre);
  $('livre-cancelar').addEventListener('click', () => livre.close());
  // Durante o envio a janela não fecha: o erro, se vier, aparece nela.
  fecharAoTocarFora(livre, { podeFechar: () => !ocupado });

  $('motor-trocar').addEventListener('click', (e) => trocar(outroModo(atual?.motorInfo?.modo), e.currentTarget));
  $('motor-livre').addEventListener('click', abrirLivre);
  const concluir = (e) => atual?.demanda && agir(rotaDaDemanda(atual.demanda.id, 'concluir'), {}, 'Demanda concluída.', e.currentTarget);
  $('motor-concluir').addEventListener('click', concluir);
  $('motor-demanda-concluir').addEventListener('click', concluir);
  $('motor-continuar').addEventListener('click', (e) => atual?.demanda && agir(rotaDaDemanda(atual.demanda.id, 'continuar'), {}, '', e.currentTarget));
  $('motor-proposta-nao').addEventListener('click', (e) => agir(rotaDaSessao(sessionId(), 'proposta'), { aceitar: false }, 'Proposta descartada.', e.currentTarget));
  $('motor-proposta-sim').addEventListener('click', (e) => {
    const modo = atual?.proposta?.modo;
    if (modo === 'livre') abrirLivre();
    else if (modo) trocar(modo, e.currentTarget);
  });

  function pintarEntrega(dado, total, larga) {
    entrega.hidden = !dado;
    if (!dado || entrega.dataset.id === String(dado.id)) return;
    // Entrega nova: o texto troca e ela abre no largo enquanto espera resposta (no celular fica recolhida).
    entrega.dataset.id = String(dado.id);
    const { rotulo, titulo, quando } = cabecaDaEntrega(dado, total);
    $('motor-entrega-rotulo').textContent = rotulo;
    $('motor-entrega-titulo').textContent = titulo;
    $('motor-entrega-quando').textContent = quando;
    $('motor-entrega-texto').replaceChildren(renderMarkdown(dado.texto));
    entrega.open = larga && !dado.respondidaEm;
  }

  /** O cartão no fim da conversa e os botões dele no pé; outro cartão (ou nenhum) troca a peça. */
  function pintarCartaoFilha(cartao, projeto) {
    if (cartao?.id !== cartaoFilha?.id) {
      cartaoFilha = cartao
        ? { id: cartao.id, ...criarCartaoDaFilha({ api, sessaoId: sessionId(), cartao, projeto, agora: Date.now, aoResponder: onDone }) }
        : null;
      $('motor-filha').replaceChildren(...(cartaoFilha ? [cartaoFilha.no] : []));
      $('motor-filha-botoes').replaceChildren(...(cartaoFilha ? [cartaoFilha.botoes] : []));
    }
    cartaoFilha?.atualizar();
    $('motor-filha').hidden = !cartaoFilha;
  }

  return {
    /** `data`: o detalhe (GET /api/sessions/:id). Sessão de fora (sem `motorInfo`) esconde o bloco Modo. */
    fill(data) {
      const doMotor = data.motor === true && Boolean(data.motorInfo);
      atual = doMotor ? data : null;
      const modo = data.motorInfo?.modo;
      const viva = data.status !== 'ended';
      const larga = window.matchMedia(LARGA).matches;
      const leitura = mostraBlocoDoModo(data);
      $('motor-modo').hidden = !leitura;
      if (!doMotor) return;

      const pilulas = [
        [pilulaDoEstado(data.estado, data.entrega), `motor-pilula estado-${data.estado?.estado ?? ''}`],
        [pilulaDoModo(modo, { curta: !larga }), `motor-pilula modo-${modo}`],
      ].filter(([texto]) => texto);
      $('motor-pilulas').replaceChildren(...pilulas.map(([texto, classe]) => el('span', classe, texto)));

      if (leitura) {
        const outro = nomeDoModo(outroModo(modo));
        $('motor-modo').dataset.modo = modo;
        $('motor-modo-nome').textContent = nomeDoModo(modo);
        $('motor-modo-descricao').textContent = DESCRICAO_DO_MODO[modo] ?? '';
        $('motor-trocar').textContent = `Trocar para ${outro}`;
        $('motor-modo-nota').textContent = `${outro} troca nesta sessão. Livre abre uma sessão nova da demanda e encerra esta.`;
      }

      const concluida = data.estado?.estado === 'concluida';
      $('motor-demanda-linha').textContent = linhaDaDemanda({ estado: data.estado, sessoes: data.sessoesDaDemanda ?? 1, entregas: data.entregas ?? 0 });
      $('motor-demanda-concluir').hidden = concluida || !data.demanda;

      const faixa = mostraFaixa(data);
      $('motor-faixa').hidden = !faixa;
      if (faixa) $('motor-faixa-frase').textContent = fraseDaFaixa(data.entrega);
      pintarEntrega(data.entrega, data.entregas, larga);
      const naFicha = respondeNaFicha(data);
      $('motor-entrega-responder').hidden = !naFicha;
      if (naFicha) $('motor-entrega-responder').href = rotaDaProposta(naFicha);

      const proposta = data.proposta && viva ? textoDaProposta(data.proposta) : null;
      $('motor-proposta').hidden = !proposta;
      if (proposta) {
        $('motor-proposta-texto').replaceChildren(...partesEmNos(proposta.partes));
        $('motor-proposta-sim').textContent = proposta.aceitar;
      }
      pintarCartaoFilha(viva && data.demanda ? data.cartaoFilha : null, data.demanda?.projeto);
    },
    reset() {
      atual = null;
      retorno.textContent = '';
      delete entrega.dataset.id;
      ['motor-modo', 'motor-faixa', 'motor-entrega', 'motor-proposta'].forEach((id) => { $(id).hidden = true; });
      pintarCartaoFilha(null);
      $('motor-pilulas').replaceChildren();
    },
  };
}
