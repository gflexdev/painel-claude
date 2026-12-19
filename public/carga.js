// Carga das Máquinas (GLOSSARY: Máquina, Carga): o medidor no topo (uma barra por Máquina e o número que puxou a
// pior) e o modal com o detalhe. O medidor relê a cada 10 s; com o modal aberto, a Máquina aberta também.
// Agir (limpar, encerrar, reiniciar) passa por uma confirmação e só aparece com "Agir nas máquinas" ligado.
import { fecharAoTocarFora } from './fechar-fora.js';
import { el } from './format.js';
import { bytes, confirmarEncerrar, confirmarLimpar, confirmarReiniciar, ha, medidorDe, ordemFixa } from './carga-format.js';
import { maquinaAberta, maquinaFechada } from './carga-view.js';
import { setupSheetDrag } from './sheet-resize.js';

const RELER_MS = 10_000;
const $ = (id) => document.getElementById(id);

/** @param {{ api: object, onVerSessoes?: () => void }} options */
export function createCarga({ api, onVerSessoes = () => {} }) {
  const button = $('carga-button');
  const bars = button.querySelector('.carga-bars');
  /** O item Máquinas do menu (no celular, na gaveta): abre o mesmo modal, com as mesmas barras. */
  const itemDoMenu = $('menu-maquinas');
  const barsDoMenu = itemDoMenu.querySelector('.carga-bars');
  const text = button.querySelector('.carga-text');
  const dialog = $('carga');
  const headBars = $('carga-barras');
  const body = $('carga-body');
  const when = $('carga-when');
  const feedback = $('carga-feedback');
  /** Celular (#58, quadro Cel-Maquinas): folha de baixo que se arrasta pela alça e pelo cabeçalho. */
  const folha = setupSheetDrag({ folha: dialog, alcas: [dialog.querySelector('.sheet-grip'), dialog.querySelector('.carga-head')], midia: '(max-width: 720px)' });
  const confirmDialog = $('carga-confirm');
  let resumo = null;
  let aberta = null;
  let detalhe = null;
  let timer = null;
  let detalheEm = 0;
  /** Ordem das linhas do que pesa, fixa enquanto a mesma Máquina segue aberta. */
  let ordem = { grupos: [], containers: [] };

  /** Uma barra por Máquina; a altura vai em --altura e o CSS escala (o topo e o cabeçalho do modal têm tamanhos diferentes). */
  const barrasDe = (medidor) => medidor.barras.map(({ nivel, altura }) => {
    const bar = el('span', 'carga-bar');
    bar.dataset.nivel = nivel;
    bar.style.setProperty('--altura', String(altura));
    return bar;
  });

  function renderMedidor() {
    const medidor = medidorDe(resumo);
    if (!medidor) return;
    button.hidden = false;
    itemDoMenu.hidden = false;
    button.dataset.nivel = medidor.nivel;
    bars.replaceChildren(...barrasDe(medidor));
    barsDoMenu.replaceChildren(...barrasDe(medidor));
    itemDoMenu.title = medidor.titulo;
    headBars?.replaceChildren(...barrasDe(medidor));
    text.replaceChildren(...(medidor.quieto ? [] : [el('span', 'carga-text-nome', `${medidor.nome} `), el('b', '', medidor.texto)]));
    text.hidden = medidor.quieto;
    button.setAttribute('aria-label', medidor.rotulo);
    button.title = medidor.titulo;
  }

  async function lerResumo() {
    try {
      resumo = await api.get('/api/carga');
      renderMedidor();
      if (dialog.open) renderModal();
    } catch {
      /* sem resposta: o ponto de conexão do topo já mostra; o medidor fica com a última leitura */
    }
  }

  async function lerDetalhe(id) {
    try {
      const data = await api.get(`/api/carga/${encodeURIComponent(id)}`);
      if (aberta === id) {
        detalhe = comOrdemFixa(data);
        detalheEm = Date.now();
      }
    } catch (error) {
      if (aberta === id) detalhe = { ...(resumo?.maquinas.find((m) => m.id === id) ?? {}), erroDetalhe: error.message };
    }
    if (dialog.open) renderModal();
  }

  function comOrdemFixa(data) {
    if (!data.pesa) return data;
    const grupos = ordemFixa(data.pesa.grupos, (g) => g.id, ordem.grupos);
    const containers = ordemFixa(data.pesa.containers, (c) => c.name, ordem.containers);
    ordem = { grupos: grupos.ordem, containers: containers.ordem };
    return { ...data, pesa: { ...data.pesa, grupos: grupos.itens, containers: containers.itens } };
  }

  const on = {
    verSessoes: () => {
      dialog.close();
      onVerSessoes();
    },
    // O link da Sobra muda o endereço sozinho; o modal sai da frente da Demanda.
    verDemanda: () => dialog.close(),
    encerrar: (grupo) => confirmar({
      ...confirmarEncerrar(grupo, detalhe),
      pedido: { acao: 'encerrar', alvo: grupo.id },
      pronto: (r) => (r.abertos
        ? `Pedi para fechar; ${r.abertos} de ${r.pedidos} ${r.pedidos === 1 ? 'processo continua aberto' : 'processos continuam abertos'}. Se travou, use o Monitor de Atividade.`
        : `O ${r.nome} fechou.`),
    }),
    reiniciar: (container) => confirmar({
      ...confirmarReiniciar(container, detalhe),
      comandos: [`docker restart ${container.name}`],
      pedido: { acao: 'reiniciar', alvo: container.name },
      pronto: () => `${container.name} reiniciou.`,
    }),
    limpar: (item) => confirmar({
      ...confirmarLimpar(item, detalhe),
      comandos: item.comandos,
      pedido: { acao: 'limpar', alvo: item.id },
      pronto: (r) => (r.liberouBytes ? `Pronto. O disco ganhou ${bytes(r.liberouBytes)}.` : 'Pronto.'),
    }),
  };

  /** Confirmação (quadro Textos): a pergunta repete o verbo do botão; Manter fecha sem fazer nada. */
  function confirmar({ titulo, texto, comandos, manter, botao, pedido, pronto }) {
    const card = el('div', 'carga-confirm-card');
    const h = el('h2');
    h.id = 'carga-confirm-title';
    // O nome da Máquina fica inteiro numa linha ("vps-dev" não quebra no hífen).
    const [antes, ...depois] = titulo.split(detalhe.nome);
    if (depois.length) h.append(antes, el('span', 'carga-confirm-nome', detalhe.nome), depois.join(detalhe.nome));
    else h.textContent = titulo;
    card.append(h, el('p', 'carga-confirm-texto', texto));
    if (comandos?.length) {
      const code = el('code', 'carga-confirm-code');
      comandos.forEach((c, i) => code.append(...(i ? [el('br'), c] : [c])));
      card.append(code);
    }
    const status = el('p', 'carga-confirm-status');
    status.setAttribute('role', 'status');
    const row = el('div', 'carga-confirm-botoes');
    const cancel = el('button', 'carga-ghost', manter);
    cancel.type = 'button';
    cancel.addEventListener('click', () => confirmDialog.close());
    const go = el('button', 'carga-go', botao);
    go.type = 'button';
    const id = detalhe.id;
    go.addEventListener('click', async () => {
      go.disabled = true;
      cancel.disabled = true;
      go.textContent = 'rodando…';
      try {
        const result = await api.post(`/api/carga/${encodeURIComponent(id)}/acao`, pedido);
        feedback.textContent = pronto(result);
        confirmDialog.close();
      } catch (error) {
        status.textContent = `Não deu: ${error.message}`;
        go.textContent = botao;
        go.disabled = false;
        cancel.disabled = false;
        return;
      }
      lerResumo();
      lerDetalhe(id);
    });
    row.append(cancel, go);
    card.append(status, row);
    confirmDialog.replaceChildren(card);
    confirmDialog.showModal();
    cancel.focus();
  }

  function renderModal() {
    if (!resumo) return;
    const now = Date.now();
    // "lido há 4 s" no largo, "há 4 s" no celular (quadros Web-Maquinas e Cel-Maquinas).
    when.replaceChildren(el('span', 'carga-so-largo', 'lido '), ha(Math.max(...resumo.maquinas.map((m) => m.lidoEm ?? 0)), now));
    const ordem = resumo.maquinas;
    const atual = ordem.find((m) => m.id === aberta) ?? ordem[0];
    // O detalhe traz o que pesa; o resumo, os números mais novos. Junta os dois.
    const dados = detalhe?.id === atual.id ? { ...detalhe, ...atual, historico: detalhe.historico } : { ...atual, acoes: resumo.acoes };
    const lista = el('ul', 'carga-fechadas');
    lista.append(...ordem.filter((m) => m.id !== atual.id).map((m) => {
      const li = el('li');
      li.append(maquinaFechada(m, abrir, now));
      return li;
    }));
    const focado = document.activeElement?.closest?.('#carga-body') ? document.activeElement.textContent : null;
    body.replaceChildren(maquinaAberta(dados, { now, on }), lista);
    if (focado) [...body.querySelectorAll('button')].find((b) => b.textContent === focado)?.focus();
  }

  function abrir(id) {
    aberta = id;
    detalhe = null;
    ordem = { grupos: [], containers: [] };
    renderModal();
    lerDetalhe(id);
  }

  function tick() {
    lerResumo();
    if (dialog.open && aberta && Date.now() - detalheEm >= RELER_MS - 500) lerDetalhe(aberta);
  }

  function start() {
    if (timer) return;
    tick();
    timer = setInterval(tick, RELER_MS);
  }

  function stop() {
    clearInterval(timer);
    timer = null;
  }

  /** Quem abriu: o foco e o aria-expanded voltam para ele. */
  let gatilho = button;
  function alternar(origem) {
    if (dialog.open) {
      dialog.close();
      return;
    }
    gatilho = origem;
    feedback.textContent = '';
    aberta = resumo?.pior?.id ?? resumo?.maquinas[0]?.id ?? null;
    detalhe = null;
    ordem = { grupos: [], containers: [] };
    renderModal();
    folha.abrir('carga');
    dialog.showModal();
    gatilho.setAttribute('aria-expanded', 'true');
    if (aberta) lerDetalhe(aberta);
  }
  button.addEventListener('click', () => alternar(button));
  itemDoMenu.addEventListener('click', () => alternar(itemDoMenu));
  dialog.addEventListener('close', () => gatilho.setAttribute('aria-expanded', 'false'));
  fecharAoTocarFora(dialog);
  $('carga-close').addEventListener('click', () => dialog.close());
  fecharAoTocarFora(confirmDialog);
  document.addEventListener('visibilitychange', () => (document.hidden ? stop() : start()));

  return { start, stop };
}
