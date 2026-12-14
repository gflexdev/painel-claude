// "Parear um aparelho" nos Ajustes: só no painel aberto no próprio Mac (o servidor recusa de outro lugar, e aí a
// seção some). Mostra o QR de um código de uso único que vale 5 minutos; o celular abre o link, troca o código pelo
// token e fica pareado. O QR some quando o aparelho pareia ou quando o código vence.
import { el } from './format.js';
import { qrMatrix, qrPath } from './qr.js';

const POLL_MS = 2000;
const SVG_NS = 'http://www.w3.org/2000/svg';
const hhmm = (ms) => new Date(ms).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

/** O QR de um link, em SVG (também o do cadastro da Chave de Finanças no celular). */
export function qrSvg(text, rotulo = 'QR code para parear um aparelho') {
  const { d, size } = qrPath(qrMatrix(text));
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${size} ${size}`);
  svg.setAttribute('class', 'pair-qr');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', rotulo);
  const bg = document.createElementNS(SVG_NS, 'rect');
  bg.setAttribute('width', String(size));
  bg.setAttribute('height', String(size));
  bg.setAttribute('fill', '#fff');
  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', d);
  path.setAttribute('fill', '#000');
  svg.append(bg, path);
  return svg;
}

/** @param {{ api: object, root: HTMLElement, dialog: HTMLDialogElement }} options */
export function createPairSettings({ api, root, dialog }) {
  let timer = null;
  let shownAt = 0;

  const stop = () => {
    clearTimeout(timer);
    timer = null;
  };

  function render({ qr = null, note = '' } = {}) {
    const row = el('div', 'setting push-setting');
    const text = el('span', 'setting-text');
    text.append(
      el('strong', '', 'Parear um aparelho'),
      el('small', '', 'Mostra um QR para a câmera do celular. O código vale 5 minutos e uma vez só; o link continua pedindo o seu login no Access.'),
    );
    row.append(text);
    const actions = el('span', 'push-actions');
    const show = el('button', 'push-btn', qr ? 'Gerar outro' : 'Mostrar QR');
    show.type = 'button';
    show.addEventListener('click', start);
    actions.append(show);
    row.append(actions);
    const parts = [row];
    if (qr) parts.push(qr);
    const feedback = el('p', 'act-note', note);
    feedback.setAttribute('role', 'status');
    parts.push(feedback);
    root.replaceChildren(...parts);
  }

  async function poll() {
    if (!dialog.open) return stop();
    try {
      const { pending, pairedAt } = await api.get('/api/parear/estado');
      if (pairedAt && pairedAt >= shownAt) {
        stop();
        return render({ note: 'Aparelho pareado agora.' });
      }
      if (!pending) {
        stop();
        return render({ note: 'O código venceu. Gere outro se ainda precisar.' });
      }
    } catch { /* tenta de novo no próximo ciclo */ }
    timer = setTimeout(poll, POLL_MS);
    return undefined;
  }

  async function start() {
    stop();
    try {
      const { url, expiresAt } = await api.post('/api/parear/novo');
      shownAt = Date.now() - 1000;
      const qr = qrSvg(url);
      render({ qr, note: `Aponte a câmera do celular. Vale até ${hhmm(expiresAt)}, uma vez só.` });
      qr.scrollIntoView({ block: 'nearest' });
      timer = setTimeout(poll, POLL_MS);
    } catch (error) {
      render({ note: `Não deu: ${error.message}` });
    }
  }

  return {
    /** Abre os Ajustes: a seção só aparece se o servidor deixar (painel aberto no próprio Mac). */
    async refresh() {
      stop();
      root.hidden = true;
      try {
        await api.get('/api/parear/estado');
        render();
        root.hidden = false;
      } catch { /* fora do Mac: a seção fica escondida */ }
    },
  };
}
