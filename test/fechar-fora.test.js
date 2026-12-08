import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fecharAoTocarFora, fecharPainelAoClicarFora, foraDoRetangulo } from '../public/fechar-fora.js';

/** Um <dialog> de mentira: guarda os ouvintes, o retângulo e se está aberto/modal. */
function dialogo({ modal = true } = {}) {
  const ouvintes = {};
  const d = {
    open: true,
    fechou: 0,
    rect: { left: 10, right: 360, top: 300, bottom: 800 },
    addEventListener: (tipo, fn) => { (ouvintes[tipo] ??= []).push(fn); },
    disparar: (tipo, evento) => (ouvintes[tipo] ?? []).forEach((fn) => fn(evento)),
    getBoundingClientRect: () => d.rect,
    matches: (sel) => sel === ':modal' && modal,
    contains: (no) => no?.dentro === true,
    close: () => { d.open = false; d.fechou += 1; },
  };
  return d;
}

/** Toque completo (pointerdown + click) num ponto, com o alvo dado. */
function tocar(d, alvo, x, y) {
  d.disparar('pointerdown', { target: alvo, clientX: x, clientY: y });
  d.disparar('click', { target: alvo, clientX: x, clientY: y });
}

test('foraDoRetangulo: só o que passa das bordas', () => {
  const rect = { left: 10, right: 100, top: 20, bottom: 200 };
  assert.equal(foraDoRetangulo(rect, { clientX: 50, clientY: 50 }), false);
  assert.equal(foraDoRetangulo(rect, { clientX: 5, clientY: 50 }), true);
  assert.equal(foraDoRetangulo(rect, { clientX: 50, clientY: 210 }), true);
});

test('modal: tocar no fundo fecha; tocar dentro não', () => {
  const d = dialogo();
  fecharAoTocarFora(d);
  tocar(d, d, 100, 400);
  assert.equal(d.fechou, 0, 'clique no próprio dialog, mas dentro do retângulo (borda/padding)');
  tocar(d, { tagName: 'BUTTON' }, 100, 400);
  assert.equal(d.fechou, 0);
  tocar(d, d, 100, 100);
  assert.equal(d.fechou, 1);
});

test('modal: selecionar texto dentro e soltar no fundo não fecha', () => {
  const d = dialogo();
  fecharAoTocarFora(d);
  d.disparar('pointerdown', { target: { tagName: 'TEXTAREA' }, clientX: 100, clientY: 400 });
  d.disparar('click', { target: d, clientX: 100, clientY: 100 });
  assert.equal(d.fechou, 0);
});

test('modal com texto em edição: nem o fundo nem o Esc fecham', () => {
  const d = dialogo();
  let temTexto = true;
  fecharAoTocarFora(d, { podeFechar: () => !temTexto });
  tocar(d, d, 100, 100);
  assert.equal(d.fechou, 0);
  let impedido = false;
  d.disparar('cancel', { preventDefault: () => { impedido = true; } });
  assert.equal(impedido, true);
  temTexto = false;
  tocar(d, d, 100, 100);
  assert.equal(d.fechou, 1);
});

test('modal: `fechar` próprio é o que roda', () => {
  const d = dialogo();
  let chamado = 0;
  fecharAoTocarFora(d, { fechar: () => { chamado += 1; } });
  tocar(d, d, 5, 5);
  assert.equal(chamado, 1);
  assert.equal(d.fechou, 0);
});

test('painel não modal: clicar num vazio da página fecha; num botão, num cartão ou dentro do painel, não', () => {
  const d = dialogo({ modal: false });
  const pagina = dialogo();
  fecharPainelAoClicarFora(d, { raiz: pagina });
  const vazio = { isConnected: true, closest: () => null };
  const botao = { isConnected: true, closest: () => ({}) };
  const dentro = { isConnected: true, dentro: true, closest: () => null };
  const solto = { isConnected: false, closest: () => null };
  for (const alvo of [botao, dentro, solto]) pagina.disparar('click', { target: alvo });
  assert.equal(d.fechou, 0);
  pagina.disparar('click', { target: vazio });
  assert.equal(d.fechou, 1);
});

test('painel não modal: com texto em edição não fecha; modal ou fechado é com o outro ouvinte', () => {
  const vazio = { isConnected: true, closest: () => null };
  const comTexto = dialogo({ modal: false });
  const pagina = dialogo();
  fecharPainelAoClicarFora(comTexto, { raiz: pagina, podeFechar: () => false });
  const modal = dialogo({ modal: true });
  fecharPainelAoClicarFora(modal, { raiz: pagina });
  const fechado = dialogo({ modal: false });
  fechado.open = false;
  fecharPainelAoClicarFora(fechado, { raiz: pagina });
  pagina.disparar('click', { target: vazio });
  assert.deepEqual([comTexto.fechou, modal.fechou, fechado.fechou], [0, 0, 0]);
});
