// Página que o celular abre pelo QR do painel do Mac: troca o código de uso único (depois do #) pelo token das Telas,
// guarda o token e abre o painel. O código sai da barra de endereço antes de qualquer pedido.
import { saveToken } from './api.js';

const status = document.getElementById('parear-status');
const code = decodeURIComponent(location.hash.slice(1));
history.replaceState(null, '', location.pathname);

async function pair() {
  if (!code) {
    status.textContent = 'Este link não tem código. Gere um QR novo nos Ajustes do painel no Mac.';
    return;
  }
  try {
    const response = await fetch('/api/parear', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code }),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok || !body.success) {
      status.textContent = body.error ?? `Não deu (HTTP ${response.status}). Gere um QR novo no Mac.`;
      return;
    }
    saveToken(body.data.token);
    status.textContent = '✓ Pareado. Abrindo o painel…';
    location.replace('/');
  } catch (error) {
    status.textContent = `Sem conexão com o painel (${error.message}).`;
  }
}

pair();
