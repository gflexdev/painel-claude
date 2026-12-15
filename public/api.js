// Acesso ao servidor do Mac: token guardado no aparelho, GET e POST com o token no cabeçalho.
const TOKEN_KEY = 'painel-claude-token';

export function readToken() {
  const fromUrl = new URLSearchParams(location.search).get('t');
  if (fromUrl) {
    saveToken(fromUrl);
    history.replaceState(null, '', location.pathname + enderecoSemToken(location.search) + location.hash);
    return fromUrl;
  }
  try { return localStorage.getItem(TOKEN_KEY); } catch { return null; }
}

/** O search sem o ?t= (o token não fica no endereço nem no histórico); os outros parâmetros, como ?fila=, ficam. */
export function enderecoSemToken(search) {
  const parametros = new URLSearchParams(search ?? '');
  parametros.delete('t');
  const texto = parametros.toString();
  return texto ? `?${texto}` : '';
}

export function saveToken(token) {
  try { localStorage.setItem(TOKEN_KEY, token); } catch { /* sem storage: segue só na memória */ }
}

/**
 * A entrada no Access (ADR 0004) venceu: o pedido ao próprio painel volta como redirecionamento para o login da
 * Cloudflare, que o fetch com `redirect: 'manual'` mostra como `opaqueredirect`. No Mac e na LAN nunca acontece.
 */
export const isAccessLogin = (response) => response?.type === 'opaqueredirect';

export async function accessLoginNeeded() {
  try {
    return isAccessLogin(await fetch('/health', { redirect: 'manual', cache: 'no-store' }));
  } catch {
    return false;
  }
}

/** Parser de Server-Sent Events: alimente com pedaços de texto; chama onEvent(nome, dados) a cada linha vazia. */
export function createSseParser(onEvent) {
  let pending = '';
  let event = '';
  let data = [];
  const line = (text) => {
    if (text === '') {
      if (data.length) onEvent(event || 'message', data.join('\n'));
      event = '';
      data = [];
      return;
    }
    if (text.startsWith(':')) return;
    const colon = text.indexOf(':');
    const field = colon < 0 ? text : text.slice(0, colon);
    const value = colon < 0 ? '' : text.slice(colon + 1).replace(/^ /, '');
    if (field === 'event') event = value;
    else if (field === 'data') data.push(value);
  };
  return (chunk) => {
    pending += chunk;
    let at;
    while ((at = pending.indexOf('\n')) >= 0) {
      line(pending.slice(0, at).replace(/\r$/, ''));
      pending = pending.slice(at + 1);
    }
  };
}

const SILENCIO_MS = 70_000;

export function createApi(getToken) {
  // Quem chama mostra "Não deu: <mensagem>": sem rede ou sem corpo, a mensagem diz o que fazer, nunca "Failed to fetch".
  const request = async (path, options = {}) => {
    let response;
    try {
      response = await fetch(path, {
        ...options,
        headers: { Authorization: `Bearer ${getToken()}`, 'Content-Type': 'application/json', ...options.headers },
      });
    } catch {
      throw Object.assign(new Error('o Mac não respondeu. Confira a conexão e tente de novo'), { status: 0 });
    }
    let body = {};
    try { body = await response.json(); } catch { /* corpo vazio */ }
    if (!response.ok || !body.success) {
      const mensagem = body.error ?? `o painel respondeu ${response.status}. Tente de novo em instantes`;
      throw Object.assign(new Error(mensagem), { status: response.status, tipo: body.tipo, acao: body.acao });
    }
    return body.data;
  };
  return {
    get: (path) => request(path),
    post: (path, payload) => request(path, { method: 'POST', body: JSON.stringify(payload ?? {}) }),
    put: (path, payload) => request(path, { method: 'PUT', body: JSON.stringify(payload ?? {}) }),
    delete: (path) => request(path, { method: 'DELETE' }),
    /** Um arquivo (File) como veio, no corpo: o extrato OFX de Finanças. */
    postArquivo: (path, arquivo) => request(path, { method: 'POST', body: arquivo, headers: { 'Content-Type': 'application/octet-stream' } }),
    /**
     * SSE de /api/stream por fetch, com o token no cabeçalho (o EventSource só o levaria na URL, e a URL passa pela
     * Cloudflare). Não reconecta sozinho: onError recebe o erro (com `status` se veio resposta) e quem chama decide.
     */
    openStream({ onEvent, onError }) {
      const controller = new AbortController();
      // O servidor manda um ping a cada 25 s; silêncio maior é Mac dormindo ou rede caída, que o fetch não percebe.
      let calado = false;
      let silencio;
      const vigiar = () => {
        clearTimeout(silencio);
        silencio = setTimeout(() => { calado = true; controller.abort(); }, SILENCIO_MS);
      };
      vigiar();
      (async () => {
        const response = await fetch('/api/stream', {
          headers: { Authorization: `Bearer ${getToken()}`, Accept: 'text/event-stream' },
          cache: 'no-store',
          signal: controller.signal,
        });
        if (!response.ok || !response.body) throw Object.assign(new Error(`HTTP ${response.status}`), { status: response.status });
        const feed = createSseParser(onEvent);
        const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          vigiar();
          feed(value);
        }
        throw new Error('o Mac fechou a conexão');
      })().catch((error) => {
        clearTimeout(silencio);
        if (calado) onError(new Error('o Mac parou de responder'));
        else if (!controller.signal.aborted) onError(error);
      });
      return {
        close: () => {
          clearTimeout(silencio);
          controller.abort();
        },
      };
    },
  };
}
