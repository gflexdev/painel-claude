// test/acoes-conferencia.test.js
// A conferência das Ações no Dev-flow (spec da Mesa com Ações, 3.3): o fato de cada leitura e o laço por raia.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createConferencia, fatoDaLeitura } from '../src/acoes-conferencia.js';
import { aplicar } from '../src/acoes.js';

const review = (estado, o = {}) => ({ id: 'a1', tipo: 'review', estado, projeto: 'BETA', repositorio: '', maquina: 'mac', changes: [{ change: 1016, pr: 1015 }], ...o });
const passo = { passo: 'review', pr: 1015 };
const rascunho = { pr: 1015 };

test('fatoDaLeitura do review: o passo sumido com o rascunho pronto fecha a sessão e depois confirma', () => {
  assert.equal(fatoDaLeitura(review('executando'), { passos: [passo], rascunhos: [rascunho] }), null, 'o passo ainda vivo');
  assert.equal(fatoDaLeitura(review('executando'), { passos: [], rascunhos: [] }), null, 'sem rascunho ainda');
  assert.deepEqual(fatoDaLeitura(review('executando'), { passos: [{ passo: 'review', pr: 9 }], rascunhos: [rascunho] }), { tipo: 'sessaoFim' });
  assert.deepEqual(fatoDaLeitura(review('confirmando'), { passos: [], rascunhos: [rascunho] }), { tipo: 'leitura', confirmadas: [1016], contradiz: null });
  assert.deepEqual(fatoDaLeitura(review('confirmando'), { passos: [], rascunhos: [] }), { tipo: 'leitura', confirmadas: [1016], contradiz: null }, 'o rascunho publicado');
  assert.equal(fatoDaLeitura(review('confirmando'), { passos: [passo], rascunhos: [] }), null, 'publicando');
  assert.deepEqual(fatoDaLeitura(review('executando'), { passos: [], rascunhos: [], sessaoEncerrada: true }), { tipo: 'semRascunho' });
  assert.equal(fatoDaLeitura(review('registrada'), { passos: [], rascunhos: [rascunho] }), null);
  assert.equal(fatoDaLeitura({ ...review('executando'), tipo: 'train' }, { passos: [], rascunhos: [rascunho] }), null);
});

function montar(acoes) {
  const relogio = { agora: 100_000 };
  const lidas = { passos: 0, rascunhos: [] };
  const estado = { passos: [passo], rascunhos: [] };
  const ajustes = [];
  const banco = { ajustarPrazo: (id, campos) => { ajustes.push([id, campos]); Object.assign(acoes.find((a) => a.id === id), campos); }, acoesEmCurso: () => acoes.filter((a) => ['registrada', 'aguardando', 'executando', 'confirmando', 'divergencia'].includes(a.estado)), lerAcao: (id) => acoes.find((a) => a.id === id), sessoesDaAcao: () => [] };
  const medicao = {
    passosAgora: async () => {
      lidas.passos += 1;
      if (medicao.fora) throw Object.assign(new Error('fora'), { tipo: 'fora' });
      return estado.passos;
    },
    rodar: async (raia, maquina, chamada) => {
      lidas.rascunhos.push([raia, maquina, chamada]);
      return JSON.stringify(estado.rascunhos);
    },
  };
  const fatos = [];
  // O aplicar falso move o estado como a máquina faria, para o laço seguir.
  const aplicarNaAcao = (id, fato) => {
    const a = acoes.find((x) => x.id === id);
    if (fato.tipo === 'prazo') {
      const r = aplicar(a, fato, relogio.agora);
      if (!r) return null;
      fatos.push([id, fato.tipo]);
      return Object.assign(a, r.campos);
    }
    fatos.push([id, fato.tipo]);
    a.estado = fato.tipo === 'sessaoFim' ? 'confirmando' : 'validada';
    return {};
  };
  const conferencia = createConferencia({
    banco, medicao, raias: () => [{ id: 'BETA', projeto: 'BETA', repositorio: '' }], aplicarNaAcao, agora: () => relogio.agora, onError: (c, e) => assert.fail(`${c}: ${e.message}`),
  });
  return { conferencia, relogio, lidas, estado, fatos, medicao, ajustes };
}

test('o review valida no tique em que o passo some com o rascunho pronto (crit. 3), sem esperar a Fila', async () => {
  const acoes = [review('executando')];
  const app = montar(acoes);
  await app.conferencia.tique();
  assert.deepEqual(app.fatos, [], 'o passo vivo: nada');
  app.estado.passos = [];
  app.estado.rascunhos = [{ pr: 1015, veredito: 'approved', achados: 0 }];
  app.relogio.agora += 30_000;
  await app.conferencia.tique();
  assert.deepEqual(app.fatos, [], 'executando lê a cada 1 min');
  app.relogio.agora += 30_000;
  await app.conferencia.tique();
  assert.deepEqual(app.fatos, [['a1', 'sessaoFim'], ['a1', 'leitura']]);
  assert.equal(acoes[0].estado, 'validada');
});

test('duas Ações na mesma raia e máquina: uma leitura dos passos e uma dos rascunhos', async () => {
  const acoes = [review('executando'), review('executando', { id: 'a2', changes: [{ change: 1018, pr: 1017 }] })];
  const app = montar(acoes);
  await app.conferencia.tique();
  assert.equal(app.lidas.passos, 1);
  assert.deepEqual(app.lidas.rascunhos, [['BETA', 'mac', 'rascunhos']]);
});

test('o pedido da sessão parada confere já; o Dev-flow fora não muda nada', async () => {
  const acoes = [review('executando')];
  const app = montar(acoes);
  await app.conferencia.tique();
  app.estado.passos = [];
  app.estado.rascunhos = [rascunho];
  app.medicao.fora = true;
  await app.conferencia.pedir('a1');
  assert.deepEqual(app.fatos, []);
  app.medicao.fora = false;
  await app.conferencia.pedir('a1');
  assert.equal(acoes[0].estado, 'validada');
});

test('confirmando com o prazo vencido vira Divergência; com o Dev-flow fora o relógio para e o prazo não vence (crit. 6)', async () => {
  const acoes = [review('confirmando', { prazoAte: 100_000 + 60_000, prazoParadoEm: null })];
  const app = montar(acoes);
  await app.conferencia.tique();
  assert.deepEqual(app.fatos, [], 'publicando, dentro do prazo');
  app.medicao.fora = true;
  app.relogio.agora += 30_000;
  await app.conferencia.tique();
  assert.deepEqual(app.ajustes, [['a1', { prazoParadoEm: 130_000 }]]);
  app.relogio.agora += 600_000;
  await app.conferencia.tique();
  assert.deepEqual(app.fatos, [], 'fora do ar: nada vence');
  app.medicao.fora = false;
  app.relogio.agora += 30_000;
  await app.conferencia.tique();
  assert.deepEqual(app.ajustes.at(-1), ['a1', { prazoAte: 160_000 + 630_000, prazoParadoEm: null }], 'o tempo fora não conta');
  assert.deepEqual(app.fatos, []);
  app.relogio.agora = 160_000 + 630_000;
  await app.conferencia.tique();
  assert.deepEqual(app.fatos, [['a1', 'prazo']]);
  assert.equal(acoes[0].estado, 'divergencia');
  assert.match(acoes[0].motivo, /10 min sem o Dev-flow confirmar/);
});
