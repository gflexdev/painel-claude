// Janela do botão ⚙ (#53). No painel aberto no próprio Mac: os Ajustes completos (as quatro chaves, Parear um
// aparelho e os Avisos deste aparelho). Fora dele: a aba Este aparelho, com os Avisos primeiro e as chaves só para
// ler. Quem decide é o servidor (`canChange`); o que cada forma mostra está em ajustes.js.
import { el } from './format.js';
import { fecharAoTocarFora } from './fechar-fora.js';
import { CHAVES, janelaDosAjustes } from './ajustes.js';
import { createAjustesEscolha } from './ajustes-escolha.js';
import { createAjustesWoodpecker } from './ajustes-woodpecker.js';
import { createAjustesAuditoria } from './ajustes-auditoria.js';

const $ = (id) => document.getElementById(id);

/** @param {{ api: object }} options */
export function createSettingsDialog({ api }) {
  const dialog = $('settings');
  const button = $('settings-button');
  const blocos = $('settings-blocos');
  const list = $('settings-list');
  const readonly = $('settings-readonly');
  const feedback = $('settings-feedback');
  const escolha = createAjustesEscolha({ api });
  const woodpecker = createAjustesWoodpecker({ api });
  const auditoria = createAjustesAuditoria({ api });
  let features = {};
  let noMac;
  let busy = false;

  /** O botão do menu diz o nome da janela que ele abre: Ajustes no Mac, Este aparelho fora dele. */
  function nomearBotao(janela) {
    button.setAttribute('aria-label', janela.titulo);
    button.title = janela.titulo;
  }

  function arrumar(janela) {
    $('settings-title').textContent = janela.titulo;
    $('settings-sub').textContent = janela.subtitulo;
    // Título vazio: no Mac as chaves e os Avisos são uma lista só, sem título de seção.
    [['settings-chaves-titulo', janela.tituloDasChaves], ['settings-aparelho-titulo', janela.tituloDoAparelho]].forEach(([id, texto]) => {
      $(id).textContent = texto;
      $(id).hidden = !texto;
    });
    dialog.dataset.forma = janela.chavesMudam ? 'mac' : 'aparelho';
    const secoes = new Map([...blocos.children].map((node) => [node.dataset.bloco, node]));
    secoes.forEach((node, nome) => { node.hidden = !janela.blocos.includes(nome); });
    blocos.append(...janela.blocos.map((nome) => secoes.get(nome)).filter(Boolean));
    nomearBotao(janela);
  }

  function render() {
    const janela = janelaDosAjustes({ noMac });
    arrumar(janela);
    list.replaceChildren(...CHAVES.map(({ key, titulo, dica }) => {
      const row = el('label', 'setting');
      if (!janela.chavesMudam) row.dataset.soLer = '';
      const text = el('span', 'setting-text');
      text.append(el('strong', '', titulo), el('small', '', dica));
      const input = el('input', 'setting-switch');
      input.type = 'checkbox';
      input.setAttribute('role', 'switch');
      input.checked = features[key] === true;
      input.disabled = !janela.chavesMudam || busy;
      input.addEventListener('change', () => change(key, input.checked));
      row.append(text, input);
      return row;
    }));
    readonly.textContent = janela.notaDasChaves;
    readonly.hidden = !janela.notaDasChaves;
  }

  async function change(key, value) {
    // Fora do Mac a chave nem fica clicável; e o servidor recusa de qualquer jeito.
    if (!janelaDosAjustes({ noMac }).chavesMudam) return render();
    busy = true;
    feedback.textContent = 'salvando…';
    render();
    try {
      ({ features } = await api.post('/api/settings', { [key]: value }));
      feedback.textContent = 'Salvo neste Mac.';
    } catch (error) {
      feedback.textContent = `Não salvou: ${error.message}`;
    }
    busy = false;
    return render();
  }

  async function ler() {
    const resposta = await api.get('/api/settings');
    features = resposta.features;
    noMac = resposta.canChange === true;
  }

  async function open(snapshotFeatures = {}) {
    features = snapshotFeatures;
    feedback.textContent = '';
    render();
    if (!dialog.open) dialog.showModal();
    escolha.carregar();
    woodpecker.carregar();
    auditoria.carregar();
    try {
      await ler();
    } catch (error) {
      noMac = undefined;
      feedback.textContent = `Não consegui ler os Ajustes (${error.message}).`;
    }
    render();
  }

  // Ao abrir o painel: o botão já diz se abre os Ajustes ou Este aparelho.
  ler().then(() => nomearBotao(janelaDosAjustes({ noMac })), () => {});
  // Com a Escolha da máquina mexida e não salva, o fundo e o Esc não fecham (abrir de novo relê do servidor).
  fecharAoTocarFora(dialog, { podeFechar: () => !escolha.temMudanca() });
  return { open };
}
