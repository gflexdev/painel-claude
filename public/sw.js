// Service worker do painel. O estado e a interface nunca ficam em cache (têm que ser sempre os do Mac agora).
// Cuida de três coisas: guarda os arquivos pesados (fontes, loops, artes) pelo nome versionado, para o celular não
// baixar tudo de novo pelo Túnel a cada visita; se o Mac não responder ao abrir o app, mostra uma tela de
// "sem conexão" em vez do erro do navegador; e recebe os Avisos (Web Push), mesmo com o app fechado.
// O painel troca a versão e o marcador pela lista dos pesados desta versão (src/pesados.js): este arquivo muda de
// bytes a cada versão da interface, o navegador instala o service worker novo e ele confere o que falta guardar.
// É um módulo (registrado com type: 'module' em app.js): o Aviso vem de aviso.js, que lê a tabela de aparência.
import { avisoNotification } from './aviso.js';
import { intervaloPedido } from './intervalo.js';

const VERSAO = '__ASSET_VERSION__';
const PESADOS = /*__PESADOS__*/[];

// O Clawd cinza dormindo (o loop e a arte da encerrada), o mesmo do palco sem conexão (vazio.js): os dois já estão no
// cache dos pesados, então aparecem mesmo sem rede. Com movimento reduzido fica só a arte parada.
const OFFLINE_PAGE = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="theme-color" content="#0E1024">
<title>Clawdboard</title>
<style>
  body{margin:0;min-height:100vh;display:grid;place-items:center;color:#EDEBFA;text-align:center;padding:24px;
    box-sizing:border-box;font:16px/1.5 system-ui,sans-serif;
    background:radial-gradient(60% 40% at 50% 0%,#1B1F4A 0%,#0B0D1F 60%,#080917 100%) #080917}
  .clawd{display:block;width:min(260px,62vw);aspect-ratio:1;margin:0 auto;border-radius:24px;object-fit:cover;
    border:1px solid rgba(233,230,255,.12);background:#0E1024}
  img.clawd{display:none}
  @media (prefers-reduced-motion: reduce){video.clawd{display:none}img.clawd{display:block}}
  b{display:block;font-size:22px;font-weight:600;color:#F4F2FF;margin:22px 0 6px}
  p{margin:0 auto;max-width:340px;color:#C8C6E4}
  button{margin-top:22px;padding:13px 22px;border:1px solid rgba(233,230,255,.22);border-radius:999px;
    background:rgba(233,230,255,.08);color:#F4F2FF;font:600 15px system-ui,sans-serif}
</style></head><body><div>
  <video class="clawd" src="/pesados/loops/encerrada-loop.mp4" poster="/pesados/situacoes/encerrada.jpg" autoplay loop muted playsinline aria-hidden="true"></video>
  <img class="clawd" src="/pesados/situacoes/encerrada.jpg" alt="Clawd cinza dormindo">
  <b>Mac sem resposta</b>
  <p>O painel não abriu porque o Mac não respondeu. Confira a internet do aparelho e se o Mac está acordado e na rede.</p>
  <button onclick="location.reload()">Tentar de novo</button>
</div></body></html>`;

const OFFLINE_CACHE = 'painel-offline-v1';
const OFFLINE_ICON = '/icon-192.png';
// Um cache só para os pesados: o nome versionado já diz se é o mesmo arquivo, então ele atravessa as versões e só
// perde o que saiu da lista.
const PESADOS_CACHE = 'painel-pesados-v1';
const PESADOS_PREFIXO = '/pesados/';

/** Guarda os pesados que faltam. Um que falhe (rede ruim) não impede os outros: é buscado de novo quando for pedido. */
async function guardarPesados() {
  const cache = await caches.open(PESADOS_CACHE);
  const guardados = new Set((await cache.keys()).map((req) => new URL(req.url).pathname));
  await Promise.allSettled(PESADOS.filter((url) => !guardados.has(url)).map((url) => cache.add(url)));
}

/** Tira do cache os pesados que não são mais desta versão. */
async function limparPesados() {
  const cache = await caches.open(PESADOS_CACHE);
  const atuais = new Set(PESADOS);
  const velhos = (await cache.keys()).filter((req) => !atuais.has(new URL(req.url).pathname));
  await Promise.all(velhos.map((req) => cache.delete(req)));
}

self.addEventListener('install', (event) => {
  event.waitUntil(Promise.allSettled([
    caches.open(OFFLINE_CACHE).then((cache) => cache.add(OFFLINE_ICON)),
    guardarPesados(),
  ]).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (event) => event.waitUntil(limparPesados().catch(() => {}).then(() => self.clients.claim())));

/**
 * Um pedaço do arquivo guardado, para o <video> que pede intervalo (Range). O Range é lido como o painel lê
 * (intervalo.js): sem intervalo que atendemos vai o arquivo inteiro; além do fim, 416.
 */
async function pedaco(inteira, range) {
  // Lê de uma cópia: sem intervalo que atendemos, a resposta inteira ainda vai com o corpo dela.
  const corpo = await inteira.clone().blob();
  const tamanho = corpo.size;
  const intervalo = intervaloPedido(range, tamanho);
  if (!intervalo) return inteira;
  if (intervalo === 'fora') {
    return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${tamanho}` } });
  }
  const { inicio, fim } = intervalo;
  return new Response(corpo.slice(inicio, fim + 1), {
    status: 206,
    headers: {
      'Content-Type': inteira.headers.get('Content-Type') ?? 'application/octet-stream',
      'Content-Range': `bytes ${inicio}-${fim}/${tamanho}`,
      'Content-Length': String(fim - inicio + 1),
      'Accept-Ranges': 'bytes',
    },
  });
}

/** Pesado: do cache pelo nome; se não estiver, busca inteiro, guarda e responde (inteiro ou o pedaço pedido). */
async function servirPesado(request) {
  const cache = await caches.open(PESADOS_CACHE);
  const url = new URL(request.url).pathname;
  let inteira = await cache.match(url);
  if (!inteira) {
    const resposta = await fetch(url, { credentials: 'same-origin' });
    if (!resposta.ok || !PESADOS.includes(url)) return resposta;
    await cache.put(url, resposta.clone());
    inteira = resposta;
  }
  const range = request.headers.get('Range');
  return range ? pedaco(inteira, range) : inteira;
}

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (url.origin === self.location.origin && url.pathname.startsWith(PESADOS_PREFIXO) && event.request.method === 'GET') {
    event.respondWith(servirPesado(event.request));
    return;
  }
  if (url.pathname === OFFLINE_ICON) {
    event.respondWith(fetch(event.request).catch(() => caches.match(OFFLINE_ICON)));
    return;
  }
  if (event.request.mode !== 'navigate') return;
  event.respondWith(fetch(event.request).catch(() => new Response(OFFLINE_PAGE, {
    status: 503,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
  })));
});

// Avisos (Web Push). O payload chega já aberto pelo navegador e não muda (ADR 0001); aviso.js monta o texto e escolhe
// o Clawd da Situação (ícone), o CB em branco (badge da barra do Android) e a arte da Situação (ao expandir).
self.addEventListener('push', (event) => {
  let aviso = {};
  try { aviso = event.data?.json() ?? {}; } catch { /* payload estranho: mostra um Aviso genérico */ }
  const { title, body, tag, url, icon, badge, image, actions, investigar } = avisoNotification(aviso);
  // Uma etiqueta por sessão: o Aviso novo da mesma sessão substitui o anterior na bandeja e vibra de novo.
  event.waitUntil(self.registration.showNotification(title, {
    body, tag, renotify: true, icon, badge, ...(image && { image }), ...(actions && { actions }), data: { url, investigar },
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  // O botão Investigar (Aviso da Divergência) vai ao endereço dele; o toque no corpo, ao do Aviso.
  const destino = event.action === 'investigar' ? event.notification.data?.investigar : event.notification.data?.url;
  const url = new URL(destino ?? '/', self.location.origin);
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const open = windows.find((client) => new URL(client.url).origin === url.origin);
    if (!open) return self.clients.openWindow(url.href);
    await open.focus();
    // A página já aberta abre o detalhe pelo #sessao= (hashchange), sem recarregar.
    if (url.hash) open.postMessage({ type: 'open-hash', hash: url.hash });
    return undefined;
  })());
});
