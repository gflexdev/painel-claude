import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { avisoNotification } from '../public/aviso.js';

const PUBLIC = join(import.meta.dirname, '..', 'public');
const ler = (nome) => readFileSync(join(PUBLIC, nome), 'utf8');

test('o Aviso de terminou: o nome e o que houve numa frase (quadro Textos), o Clawd que comemora, o CB na barra e a arte ao expandir', () => {
  const aviso = { status: 'done', name: 'Deploy do site', project: 'site', machine: 'vps-dev', sessionId: 's-1' };
  assert.deepEqual(avisoNotification(aviso), {
    title: 'Deploy do site terminou',
    body: 'site, vps-dev',
    tag: 'sessao-s-1',
    url: '/#sessao=s-1',
    icon: '/pesados/avisos/terminou.png',
    badge: '/pesados/avisos/badge-cb.png',
    image: '/pesados/situacoes/terminou.jpg',
  });
});

test('cada Situação do payload escolhe o próprio ícone e a própria arte', () => {
  const de = (status) => avisoNotification({ status, name: 'x', sessionId: 's1' });
  assert.equal(de('waiting').icon, '/pesados/avisos/esperando.png');
  assert.equal(de('waiting').title, 'x espera você');
  assert.equal(de('error').image, '/pesados/situacoes/erro.jpg');
  assert.equal(de('background').icon, '/pesados/avisos/rodando.png');
  assert.equal(de('background').title, 'x ficou só em segundo plano');
  assert.equal(de('error').title, 'x deu erro');
});

test('esperando você diz o que ela quer pelo tipo do pedido; tipo estranho e sem nome ficam curtos', () => {
  const de = (extra) => avisoNotification({ status: 'waiting', name: 'Deploy do site', sessionId: 's1', ...extra });
  assert.equal(de({ pedido: 'comando' }).title, 'Deploy do site espera você: quer rodar um comando');
  assert.equal(de({ pedido: 'plano' }).title, 'Deploy do site espera você: quer que você aprove o plano');
  assert.equal(de({ pedido: 'pergunta' }).title, 'Deploy do site espera você: tem uma pergunta');
  assert.equal(de({ pedido: 'permissao' }).title, 'Deploy do site espera você: pede uma permissão');
  assert.equal(de({ pedido: '<script>' }).title, 'Deploy do site espera você');
  assert.equal(avisoNotification({ status: 'waiting', pedido: 'comando' }).title, 'Esperando você');
  assert.equal(avisoNotification({ status: 'done', pedido: 'comando', name: 'x' }).title, 'x terminou');
});

test('o Aviso de teste e um payload estranho levam o ícone do app e o CB, sem arte', () => {
  assert.deepEqual(avisoNotification({ status: 'test' }), {
    title: 'Aviso de teste',
    body: 'Os Avisos do painel chegam neste aparelho.',
    tag: 'painel-teste',
    url: '/',
    icon: '/icon-192.png',
    badge: '/pesados/avisos/badge-cb.png',
  });
  const estranho = avisoNotification({ status: 'outro', sessionId: '../../x' });
  assert.equal(estranho.title, 'Aviso');
  assert.equal(estranho.tag, 'painel-aviso');
  assert.equal(estranho.url, '/');
  assert.equal(estranho.icon, '/icon-192.png');
  assert.equal('image' in estranho, false);
});

test('o service worker monta o Aviso pelo módulo e é registrado como módulo', () => {
  const sw = ler('sw.js');
  assert.match(sw, /^import \{ avisoNotification \} from '\.\/aviso\.js';$/m);
  assert.doesNotMatch(sw, /badge: '\/icon-192\.png'/, 'o badge não é mais o ícone colorido do app');
  // O botão do Aviso (o Investigar da Divergência) leva ao endereço dele; o toque no corpo, ao `url`.
  assert.match(sw, /actions/);
  assert.match(sw, /event\.action === 'investigar'/);
  assert.match(ler('app.js'), /navigator\.serviceWorker\.register\('\/sw\.js', \{ type: 'module' \}\)/);
});

test('o Aviso da Mesa: o nome da raia, as contagens por caixa, o Clawd de esperando e o link da caixa', () => {
  const aviso = avisoNotification({ status: 'mesa', name: 'Mesa · HER · BETA', raia: 'HER · BETA', caixa: 'revisar', contagens: { revisar: 2, staging: 1 } });
  assert.equal(aviso.title, 'Mesa · HER · BETA');
  assert.equal(aviso.body, '2 em Revisar, 1 em Staging');
  assert.equal(aviso.tag, 'mesa-HER · BETA');
  assert.equal(aviso.url, '/#/mesa/HER%20%C2%B7%20BETA/revisar');
  assert.equal(aviso.icon, avisoNotification({ status: 'waiting' }).icon, 'o Clawd de esperando você');
  const torto = avisoNotification({ status: 'mesa', raia: 'BETA', caixa: '../x', contagens: { revisar: 'x', outra: 3, production: 1 } });
  assert.deepEqual([torto.title, torto.body, torto.url], ['Mesa', '1 em Production', '/#/mesa']);
  assert.equal(avisoNotification({ status: 'mesa', caixa: 'staging' }).url, '/#/mesa', 'sem raia, a Mesa inteira');
});

test('o Aviso da Ação em Divergência: o título da Ação, o Clawd de erro e o link que abre a Ação', () => {
  const aviso = avisoNotification({ status: 'acao', name: 'Review #1017 · BETA', raia: 'HER · BETA', acaoId: '4f1c-9a' });
  assert.equal(aviso.title, 'Divergência: Review #1017 · BETA');
  assert.equal(aviso.body, 'o Dev-flow não confirmou; tente de novo ou dê por resolvida');
  assert.equal(aviso.tag, 'acao-4f1c-9a');
  assert.equal(aviso.url, '/#/mesa/HER%20%C2%B7%20BETA/acao/4f1c-9a');
  assert.equal(aviso.icon, avisoNotification({ status: 'error' }).icon, 'o Clawd de erro');
  // O botão Investigar do Aviso abre a Ação e pede a Investigação (só o toque do dono a começa).
  assert.deepEqual(aviso.actions, [{ action: 'investigar', title: 'Investigar' }]);
  assert.equal(aviso.investigar, '/#/mesa/HER%20%C2%B7%20BETA/acao/4f1c-9a/investigar');
  const torto = avisoNotification({ status: 'acao', raia: 'BETA', acaoId: '../x' });
  assert.deepEqual([torto.title, torto.url, torto.actions, torto.investigar], ['Divergência', '/#/mesa/BETA', undefined, undefined]);
});

test('a visão Mesa está ligada: a raiz e o estilo no index.html, a tela no app.js e o toque no Aviso abre #/mesa/…', () => {
  const html = ler('index.html');
  assert.match(html, /<section id="mesa" class="mesa" aria-label="Mesa" hidden><\/section>/);
  assert.match(html, /<link rel="stylesheet" href="mesa\.css">/);
  const app = ler('app.js');
  assert.match(app, /mesa: \{ raiz: \$\('mesa'\)/, 'a Mesa na tabela TELAS');
  assert.match(app, /window\.addEventListener\('hashchange', abrirMesaDoEndereco\)/);
  assert.match(app, /event\.data\?\.type === 'open-hash' && \(sessionFromHash\(event\.data\.hash\) \|\| mesaDoEndereco\(event\.data\.hash\) \|\|/);
});

test('o Aviso de Finanças: título fixo, só o texto do serviço, etiqueta por Aviso e o link que abre #/financas', () => {
  const aviso = avisoNotification({ status: 'financas', text: 'Sicredi: falta saldo para o empréstimo. Abra Finanças.', avisoId: 'falta_de_saldo:sicredi:e1' });
  assert.deepEqual([aviso.title, aviso.body, aviso.tag, aviso.url], ['Finanças', 'Sicredi: falta saldo para o empréstimo. Abra Finanças.', 'financas-falta_de_saldo:sicredi:e1', '/#/financas']);
  assert.equal(aviso.icon, avisoNotification({ status: 'test' }).icon, 'sem Situação: o ícone do app');
  assert.equal(aviso.image, undefined);
});
