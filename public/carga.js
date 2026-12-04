// Carga das Máquinas (GLOSSARY: Máquina, Carga): o medidor no topo (uma barra por Máquina e o número que puxou a
// pior) e o modal com o detalhe. O medidor relê a cada 10 s; com o modal aberto, a Máquina aberta também.
// Agir (limpar, encerrar, reiniciar) passa por uma confirmação e só aparece com "Agir nas máquinas" ligado.
import { el } from './format.js';
import { bytes, ha, medidorDe, ordemFixa, pct } from './carga-format.js';
import { maquinaAberta, maquinaFechada } from './carga-view.js';
import { setupSheetDrag } from './sheet-resize.js';

const RELER_MS = 10_000;
const $ = (id) => document.getElementById(id);

/** "no Mac", "na vps-dev". */
const naMaquina = (m) => (m.tipo === 'mac' ? 'no Mac' : `na ${m.nome}`);

const PERGUNTA_LIMPAR = Object.freeze({
  npm: 'Limpar o cache do npm',
  docker: 'Limpar o Docker',
  journal: 'Apagar os logs antigos',
  apt: 'Limpar o cache do apt',
});

/** @param {{ api: object, onVerSessoes?: () => void }} options */
export function createCarga({ api, onVerSessoes = () => {} }) {
  const button = $('carga-button');
  const bars = button.querySelector('.carga-bars');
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
    button.dataset.nivel = medidor.nivel;
    bars.replaceChildren(...barrasDe(medidor));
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
    encerrar: (grupo) => confirmar({
      eyebrow: `${detalhe.nome} · encerrar processo`,
      titulo: `Encerrar ${grupo.n > 1 ? `o ${grupo.nome} (${grupo.n} processos)` : `o ${grupo.nome}`}?`,
      texto: `${pct(grupo.cpu)} de um núcleo agora. Pede para fechar (o mesmo que fechar o app); se não fechar em 5 s, o painel avisa e não força.`,
      botao: 'Encerrar',
      perigo: true,
      pedido: { acao: 'encerrar', alvo: grupo.id },
      pronto: (r) => (r.abertos
        ? `Pedi para fechar; ${r.abertos} de ${r.pedidos} ${r.pedidos === 1 ? 'processo continua aberto' : 'processos continuam abertos'}. Se travou, use o Monitor de Atividade.`
        : `✓ O ${r.nome} fechou.`),
    }),
    reiniciar: (container) => confirmar({
      eyebrow: `${detalhe.nome} · reiniciar container`,
      titulo: `Reiniciar ${container.name} ${naMaquina(detalhe)}?`,
      texto: 'O docker pede para ele parar, força depois de 10 s e sobe de novo.',
      comandos: [`docker restart ${container.name}`],
      botao: 'Reiniciar',
      perigo: true,
      pedido: { acao: 'reiniciar', alvo: container.name },
      pronto: () => `✓ ${container.name} reiniciou.`,
    }),
    limpar: (item) => confirmar({
      eyebrow: `${detalhe.nome} · limpar disco`,
      titulo: `${PERGUNTA_LIMPAR[item.id] ?? item.titulo} ${naMaquina(detalhe)}?`,
      lista: [['sai', `${item.titulo.split(': ').pop()} · cerca de ${bytes(item.bytes)}`], ['fica', item.nota]],
      comandos: item.comandos,
      botao: `Limpar ${bytes(item.bytes)}`,
      pedido: { acao: 'limpar', alvo: item.id },
      pronto: (r) => (r.liberouBytes ? `✓ Pronto: o disco ganhou ${bytes(r.liberouBytes)}.` : '✓ Pronto.'),
    }),
  };

  function confirmar({ eyebrow, titulo, texto, lista, comandos, botao, perigo, pedido, pronto }) {
    const card = el('div', 'carga-confirm-card');
    const head = el('p', 'carga-eyebrow', eyebrow);
    const h = el('h2', '', titulo);
    h.id = 'carga-confirm-title';
    card.append(head, h);
    if (texto) card.append(el('p', 'carga-confirm-texto', texto));
    if (lista) {
      const dl = el('dl', 'carga-confirm-lista');
      lista.forEach(([k, v]) => dl.append(el('dt', '', k), el('dd', '', v)));
      card.append(dl);
    }
    if (comandos?.length) {
      const code = el('code', 'carga-confirm-code');
      comandos.forEach((c, i) => code.append(...(i ? [el('br'), c] : [c])));
      card.append(code);
    }
    const status = el('p', 'carga-confirm-status');
    status.setAttribute('role', 'status');
    const row = el('div', 'carga-confirm-botoes');
    const cancel = el('button', 'carga-ghost', 'Cancelar');
    cancel.type = 'button';
    cancel.addEventListener('click', () => confirmDialog.close());
    const go = el('button', `carga-go${perigo ? ' perigo' : ''}`, botao);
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
    when.textContent = `lido ${ha(Math.max(...resumo.maquinas.map((m) => m.lidoEm ?? 0)), now)} · Mac a cada 10 s, VPSs a cada 30 s`;
    const ordem = resumo.maquinas;
    const atual = ordem.find((m) => m.id === aberta) ?? ordem[0];
    // O detalhe traz o que pesa; o resumo, os números mais novos. Junta os dois.
    const dados = detalhe?.id === atual.id ? { ...detalhe, ...atual, historico: detalhe.historico } : { ...atual, acoes: resumo.acoes };
    const lista = el('ul', 'carga-fechadas');
    lista.append(...ordem.filter((m) => m.id !== atual.id).map((m) => {
      const li = el('li');
      li.append(maquinaFechada(m, abrir));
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

  button.addEventListener('click', () => {
    if (dialog.open) {
      dialog.close();
      return;
    }
    feedback.textContent = '';
    aberta = resumo?.pior?.id ?? resumo?.maquinas[0]?.id ?? null;
    detalhe = null;
    ordem = { grupos: [], containers: [] };
    renderModal();
    folha.abrir('carga');
    dialog.showModal();
    button.setAttribute('aria-expanded', 'true');
    if (aberta) lerDetalhe(aberta);
  });
  dialog.addEventListener('close', () => button.setAttribute('aria-expanded', 'false'));
  dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });
  $('carga-close').addEventListener('click', () => dialog.close());
  confirmDialog.addEventListener('click', (event) => { if (event.target === confirmDialog) confirmDialog.close(); });
  document.addEventListener('visibilitychange', () => (document.hidden ? stop() : start()));

  return { start, stop };
}
