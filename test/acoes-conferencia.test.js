// test/acoes-conferencia.test.js
// A conferência das Ações no Dev-flow (spec da Mesa com Ações, 3.3): o fato de cada leitura e o laço por raia.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createConferencia, fatoDaLeitura, horaDe, passoDaAcao, prsDosEventos } from '../src/acoes-conferencia.js';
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

test('fatoDaLeitura: o review publicado direto na sessão (o evento de review depois do pedido) fecha a sessão em vez de virar Divergência', () => {
  const pedida = review('executando', { pedidaEm: 1_000 });
  const depois = [{ tipo: 'approved', em: 2_000 }];
  assert.deepEqual(fatoDaLeitura(pedida, { passos: [], rascunhos: [], eventos: depois, sessaoEncerrada: true }), { tipo: 'sessaoFim' });
  assert.deepEqual(fatoDaLeitura(pedida, { passos: [], rascunhos: [], eventos: depois }), { tipo: 'sessaoFim' }, 'a sessão segue aberta');
  assert.deepEqual(fatoDaLeitura(pedida, { passos: [], rascunhos: [], eventos: [{ tipo: 'approved', em: 1_000 - 120_000 }], sessaoEncerrada: true }), { tipo: 'semRascunho' }, 'o review de antes não conta');
  assert.deepEqual(fatoDaLeitura(pedida, { passos: [], rascunhos: [], eventos: [{ tipo: 'selfreview', em: 2_000 }], sessaoEncerrada: true }), { tipo: 'semRascunho' });
  assert.equal(fatoDaLeitura(pedida, { passos: [passo], rascunhos: [], eventos: depois }), null, 'o passo vivo');
});

test('fatoDaLeitura de publicar_review: valida pelo evento de review depois do pedido', () => {
  const publicar = (estado) => review(estado, { tipo: 'publicar_review', pedidaEm: 1_000 });
  const confirma = { tipo: 'leitura', confirmadas: [1016], contradiz: null };
  assert.equal(fatoDaLeitura(publicar('confirmando'), { passos: [], rascunhos: [], eventos: [] }), null);
  assert.equal(fatoDaLeitura(publicar('confirmando'), { passos: [], rascunhos: [], eventos: [{ tipo: 'review', em: 1_000 - 120_000 }] }), null, 'o de antes do pedido');
  assert.deepEqual(fatoDaLeitura(publicar('confirmando'), { passos: [passo], rascunhos: [], eventos: [{ tipo: 'review', em: 1_000 }] }), confirma);
  assert.deepEqual(fatoDaLeitura(publicar('executando'), { passos: [], rascunhos: [], eventos: [{ tipo: 'approved', em: 3_000 }] }), { tipo: 'sessaoFim' }, 'pelo ▶: a sessão publicou');
  assert.deepEqual(fatoDaLeitura(publicar('executando'), { passos: [], rascunhos: [], eventos: [], sessaoEncerrada: true }), { tipo: 'sessaoFim' }, 'a sessão acabou: o prazo decide');
  assert.equal(fatoDaLeitura(publicar('executando'), { passos: [], rascunhos: [], eventos: [] }), null);
});

test('fatoDaLeitura de validar e reprovar (#124): o evento validated / rejected no PR de PROD depois do pedido', () => {
  const de = (tipo, estado) => review(estado, { tipo, pedidaEm: 100_000, caixa: 'validacao', changes: [{ change: 1120, pr: 1120 }] });
  const confirma = { tipo: 'leitura', confirmadas: [1120], contradiz: null };
  const ev = (tipo, em = 200_000) => [{ tipo, em, pr: 1120 }];
  assert.deepEqual(fatoDaLeitura(de('validar', 'confirmando'), { passos: [], rascunhos: [], eventos: ev('validated') }), confirma);
  assert.deepEqual(fatoDaLeitura(de('reprovar', 'confirmando'), { passos: [], rascunhos: [], eventos: ev('rejected') }), confirma);
  assert.equal(fatoDaLeitura(de('validar', 'confirmando'), { passos: [], rascunhos: [], eventos: ev('rejected') }), null, 'o outro evento não conta');
  assert.equal(fatoDaLeitura(de('reprovar', 'confirmando'), { passos: [], rascunhos: [], eventos: ev('rejected', 100_000 - 120_000) }), null, 'o de antes do pedido não conta');
  assert.equal(fatoDaLeitura(de('validar', 'executando'), { passos: [], rascunhos: [], eventos: ev('validated') }), null, 'o script diz quando sai');
  assert.deepEqual(prsDosEventos(de('validar', 'confirmando'), []), [1120]);
  assert.deepEqual(prsDosEventos(de('reprovar', 'confirmando'), []), [1120]);
});

test('fatoDaLeitura dos descartes: o rascunho fora da lista da máquina; o passo fora do Dev-flow', () => {
  const confirma = { tipo: 'leitura', confirmadas: [1016], contradiz: null };
  const rasc = review('confirmando', { tipo: 'descartar_rascunho' });
  assert.equal(fatoDaLeitura(rasc, { passos: [], rascunhos: [rascunho] }), null);
  assert.deepEqual(fatoDaLeitura(rasc, { passos: [], rascunhos: [{ pr: 9 }] }), confirma);
  const reg = review('confirmando', { tipo: 'descartar_registro', contexto: { id: 'p1' } });
  assert.equal(fatoDaLeitura(reg, { passos: [{ ...passo, id: 'p1' }], rascunhos: [] }), null);
  assert.deepEqual(fatoDaLeitura(reg, { passos: [{ ...passo, id: 'p2' }], rascunhos: [] }), confirma);
  assert.equal(fatoDaLeitura(review('executando', { tipo: 'descartar_rascunho' }), { passos: [], rascunhos: [] }), null, 'o script ainda roda');
});

function montar(acoes, { sessoes = [], situacao = () => null, tiqueMs = Infinity, emFundo = () => false } = {}) {
  const relogio = { agora: 100_000 };
  const lidas = { passos: 0, rascunhos: [], eventos: [], pedidas: [] };
  const estado = { passos: [passo], rascunhos: [], eventos: [] };
  const ajustes = [];
  const banco = { ajustarPrazo: (id, campos) => { ajustes.push([id, campos]); Object.assign(acoes.find((a) => a.id === id), campos); }, acoesEmCurso: () => acoes.filter((a) => ['registrada', 'aguardando', 'executando', 'confirmando', 'divergencia'].includes(a.estado)), lerAcao: (id) => acoes.find((a) => a.id === id), sessoesDaAcao: () => sessoes };
  const medicao = {
    passosAgora: async () => {
      lidas.passos += 1;
      if (medicao.fora) throw Object.assign(new Error('fora'), { tipo: 'fora' });
      return estado.passos;
    },
    rodar: async (raia, maquina, chamada, extra) => {
      if (chamada === 'eventos') {
        lidas.eventos.push([maquina, extra.pr]);
        return JSON.stringify({ events: estado.eventos.map((e) => ({ type: e.tipo, at: new Date(e.em).toISOString() })) });
      }
      lidas.rascunhos.push([raia, maquina, chamada]);
      return JSON.stringify(estado.rascunhos);
    },
    estado: () => ({ leitura: estado.fila ?? null, medindo: estado.medindo ?? null, naFila: false }),
    pedir: (raia, tipo) => lidas.pedidas.push([raia, tipo]),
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
  const woodpecker = { pipeline: async () => null };
  const conferencia = createConferencia({
    banco, medicao, woodpecker, raias: () => [{ id: 'BETA', projeto: 'BETA', repositorio: '' }], aplicarNaAcao, situacao, agora: () => relogio.agora, onError: (c, e) => assert.fail(`${c}: ${e.message}`), tiqueMs, emFundo,
  });
  return { conferencia, relogio, lidas, estado, fatos, medicao, ajustes, woodpecker };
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
  app.estado.passos = [];
  app.estado.rascunhos = [{ pr: 1015 }, { pr: 1017 }];
  app.relogio.agora += 60_000;
  await app.conferencia.tique();
  assert.deepEqual(acoes.map((a) => a.estado), ['validada', 'validada'], 'as duas na mesma leitura');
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

test('Dev-flow fora por 40 min (crit. 6): nenhuma Divergência, e o prazo anda só o tempo com ele no ar', async () => {
  const MIN = 60_000;
  // O review confirmando com o prazo de 10 min, e o passo ainda vivo: só o prazo decide.
  const acoes = [review('confirmando', { prazoAte: 100_000 + 10 * MIN, prazoParadoEm: null })];
  const app = montar(acoes);
  app.relogio.agora += 2 * MIN;
  await app.conferencia.tique();
  app.medicao.fora = true;
  for (let t = 0; t < 40 * 2; t += 1) {
    app.relogio.agora += 30_000;
    await app.conferencia.tique();
  }
  assert.deepEqual(app.fatos, [], '40 min fora: nada vence');
  assert.equal(acoes[0].estado, 'confirmando');
  app.medicao.fora = false;
  app.relogio.agora += 30_000;
  await app.conferencia.tique();
  assert.equal(acoes[0].prazoAte, 100_000 + 10 * MIN + 40 * MIN, 'os 40 min fora somam ao prazo');
  app.relogio.agora = 100_000 + 10 * MIN + 40 * MIN - 30_000;
  await app.conferencia.tique();
  assert.deepEqual(app.fatos, [], '8 min com ele no ar: ainda no prazo');
  app.relogio.agora += 30_000;
  await app.conferencia.tique();
  assert.deepEqual([app.fatos, acoes[0].estado], [[['a1', 'prazo']], 'divergencia'], 'os 10 min com o Dev-flow no ar venceram');
});

test('os eventos: lidos no Mac uma vez por PR, só depois de o passo do review sumir; o review publicado na sessão valida', async () => {
  const acoes = [review('executando', { pedidaEm: 50_000 }), review('executando', { id: 'a2', pedidaEm: 50_000 })];
  const app = montar(acoes);
  await app.conferencia.tique();
  assert.deepEqual(app.lidas.eventos, [], 'o passo vivo: sem eventos');
  app.estado.passos = [];
  app.estado.eventos = [{ tipo: 'approved', em: 90_000 }];
  app.relogio.agora += 60_000;
  await app.conferencia.tique();
  assert.deepEqual(app.lidas.eventos, [['mac', 1015]]);
  assert.deepEqual(app.fatos, [['a1', 'sessaoFim'], ['a1', 'leitura'], ['a2', 'sessaoFim'], ['a2', 'leitura']]);
});

test('o events com o Dev-flow fora para o relógio da publicar_review: o prazo não vence', async () => {
  const acoes = [review('confirmando', { tipo: 'publicar_review', pedidaEm: 50_000, prazoAte: 100_000, prazoParadoEm: null })];
  const app = montar(acoes);
  app.estado.passos = [];
  const rodar = app.medicao.rodar;
  app.medicao.rodar = async (raia, maquina, chamada, extra) => {
    if (chamada === 'eventos') throw Object.assign(new Error('fora'), { tipo: 'fora' });
    return rodar(raia, maquina, chamada, extra);
  };
  await app.conferencia.tique();
  assert.deepEqual(app.fatos, [], 'sem Divergência por prazo');
  assert.deepEqual(app.ajustes, [['a1', { prazoParadoEm: 100_000 }]]);
});

test('o descarte do registro não depende dos rascunhos; o evento com o relógio do Dev-flow um pouco atrás ainda conta', async () => {
  const acoes = [review('confirmando', { tipo: 'descartar_registro', contexto: { id: 'p1' } })];
  const app = montar(acoes);
  app.estado.passos = [];
  app.medicao.rodar = async () => { throw new Error('ssh fora'); };
  const conferencia = createConferencia({
    banco: { ...app.conferencia, acoesEmCurso: () => acoes.filter((a) => a.estado === 'confirmando'), lerAcao: (id) => acoes.find((a) => a.id === id), sessoesDaAcao: () => [], ajustarPrazo: () => {} },
    medicao: app.medicao, raias: () => [{ id: 'BETA', projeto: 'BETA', repositorio: '' }],
    aplicarNaAcao: (id, fato) => { if (fato.tipo === 'leitura') acoes[0].estado = 'validada'; return fato.tipo === 'leitura' ? {} : null; },
    agora: () => 100_000,
  });
  app.medicao.passosAgora = async () => [];
  await conferencia.tique();
  assert.equal(acoes[0].estado, 'validada');
  const publicar = review('confirmando', { tipo: 'publicar_review', pedidaEm: 100_000 });
  assert.equal(fatoDaLeitura(publicar, { passos: [], rascunhos: [], eventos: [{ tipo: 'approved', em: 100_000 - 30_000 }] })?.tipo, 'leitura');
  assert.equal(fatoDaLeitura(publicar, { passos: [], rascunhos: [], eventos: [{ tipo: 'approved', em: 100_000 - 5 * 60_000 }] }), null);
});

const train = (estado, o = {}) => ({
  id: 't1', tipo: 'train', estado, caixa: 'staging', projeto: 'BETA', repositorio: '', maquina: 'mac', pedidaEm: 1_000,
  changes: [{ change: 1185, pr: 1285 }, { change: 1172, pr: 1272 }, { change: 1170, pr: 1270 }, { change: 1168, pr: 1268 }], ...o,
});
const deploy = (pr, tipo = 'deploy_staging', em = 2_000) => ({ tipo, em, pr });

test('fatoDaLeitura da Train: confirma por Change, pelo deploy_* de cada uma depois do pedido; o passo da Train vivo segura', () => {
  const tres = [deploy(1272), deploy(1270), deploy(1268)];
  const vivo = [{ passo: 'train', ambiente: 'staging' }];
  assert.equal(fatoDaLeitura(train('executando'), { passos: vivo, rascunhos: [], eventos: tres }), null, 'a Train ainda roda');
  assert.deepEqual(fatoDaLeitura(train('executando'), { passos: [{ ...vivo[0], semSinal: true }], rascunhos: [], eventos: tres }), { tipo: 'sessaoFim' }, 'a Train sem sinal (morreu sem fechar o passo) não segura');
  assert.equal(fatoDaLeitura(train('executando'), { passos: [], rascunhos: [], eventos: [] }), null, 'nada subiu e a sessão segue');
  assert.deepEqual(fatoDaLeitura(train('executando'), { passos: [], rascunhos: [], eventos: tres }), { tipo: 'sessaoFim' });
  assert.equal(fatoDaLeitura(train('executando'), { passos: [], rascunhos: [], eventos: [], sessaoParada: true }), null, 'parada pedindo o OK, antes do passo: segue');
  assert.deepEqual(fatoDaLeitura(train('executando'), { passos: [], rascunhos: [], eventos: [], sessaoEncerrada: true }), { tipo: 'sessaoFim' }, 'encerrada sem subir: o prazo decide');
  assert.deepEqual(fatoDaLeitura(train('confirmando'), { passos: [], rascunhos: [], eventos: tres }), { tipo: 'leitura', confirmadas: [1172, 1170, 1168], contradiz: null });
  const fora = [deploy(1272, 'deploy_production'), deploy(1270, 'deploy_staging', 1_000 - 5 * 60_000), deploy(1185 /* PR errado */)];
  assert.deepEqual(fatoDaLeitura(train('confirmando'), { passos: [], rascunhos: [], eventos: fora }).confirmadas, [], 'outro ambiente, antes do pedido ou de outro PR');
  const prod = train('confirmando', { caixa: 'production', tipo: 'release', changes: [{ change: 1168, pr: 1168 }] });
  assert.deepEqual(fatoDaLeitura(prod, { passos: [], rascunhos: [], eventos: [deploy(1168, 'deploy_production')] }).confirmadas, [1168]);
});

test('fatoDaLeitura da publicação sem migração: a Fila lida depois do pedido sem a Change na caixa do ambiente confirma', () => {
  // O jp só grava deploy_* com migração manual; sem ela, o merge leva a Change adiante na Fila (flow-state.mjs).
  const linha = (prod, hml) => ({ prod, hml, review: hml });
  const fila = (em, publicarHml = [], publicarProd = []) => ({ em, grupos: { revisar: [], publicarHml, validacao: [], publicarProd } });
  const dois = train('executando', { changes: [{ change: 1185, pr: 1285 }, { change: 1172, pr: 1272 }] });
  assert.equal(fatoDaLeitura(dois, { passos: [], rascunhos: [], fila: fila(500) }), null, 'a Fila de antes do pedido');
  assert.equal(fatoDaLeitura(dois, { passos: [], rascunhos: [], fila: fila(2_000, [linha(1185, 1285), linha(1172, 1272)]) }), null, 'as duas seguem na caixa');
  assert.deepEqual(fatoDaLeitura(dois, { passos: [], rascunhos: [], fila: fila(2_000, [linha(1185, 1285)]) }), { tipo: 'sessaoFim' });
  assert.deepEqual(fatoDaLeitura({ ...dois, estado: 'confirmando' }, { passos: [], rascunhos: [], fila: fila(2_000, [linha(1185, 1285)]) }),
    { tipo: 'leitura', confirmadas: [1172], contradiz: null });
  const prod = train('confirmando', { caixa: 'production', changes: [{ change: 678, pr: 678 }] });
  assert.equal(fatoDaLeitura(prod, { passos: [], rascunhos: [], fila: fila(2_000, [], [linha(678, 677)]) }).confirmadas.length, 0);
  assert.deepEqual(fatoDaLeitura(prod, { passos: [], rascunhos: [], fila: fila(2_000, [linha(678, 677)]) }).confirmadas, [678], 'saiu da caixa de Production');
});

test('Train com 3 de 4 deploy_staging no prazo: Divergência que nomeia a Change que falta e as confirmadas', () => {
  let a = { ...train('executando'), motivo: null, prazoAte: null, prazoParadoEm: null };
  const leitura = { passos: [], rascunhos: [], eventos: [deploy(1272), deploy(1270), deploy(1268)] };
  for (let agora = 10_000, fato = fatoDaLeitura(a, leitura); fato; fato = fatoDaLeitura(a, leitura)) {
    const r = aplicar(a, fato, agora);
    if (!r) break;
    a = { ...a, ...r.campos };
  }
  assert.equal(a.estado, 'confirmando');
  assert.equal(a.motivo, '#1185 sem confirmação; #1172, #1170 e #1168 confirmadas');
  const r = aplicar(a, { tipo: 'prazo' }, a.prazoAte);
  assert.equal(r.campos.estado, 'divergencia');
  assert.equal(r.campos.motivo, '30 min sem o Dev-flow confirmar: #1185 sem confirmação; #1172, #1170 e #1168 confirmadas');
});

test('fatoDaLeitura do conferir: a Fila lida depois de a sessão parar, com a Espera fora ou confirmada', () => {
  const conferir = (estado, o = {}) => ({ ...train(estado), tipo: 'conferir', changes: [{ change: 1185, pr: 1185 }], ...o });
  assert.equal(fatoDaLeitura(conferir('executando'), { passos: [], rascunhos: [] }), null, 'a sessão trabalhando');
  assert.deepEqual(fatoDaLeitura(conferir('executando'), { passos: [], rascunhos: [], sessaoParada: true }), { tipo: 'sessaoFim' });
  assert.equal(fatoDaLeitura(conferir('confirmando'), { passos: [], rascunhos: [], fila: { em: 4_000 }, confirmandoDesde: 5_000 }), null, 'a Fila de antes');
  assert.equal(fatoDaLeitura(conferir('confirmando'), { passos: [], rascunhos: [], fila: null, confirmandoDesde: 5_000 }), null);
  assert.deepEqual(fatoDaLeitura(conferir('confirmando'), { passos: [], rascunhos: [], fila: { em: 6_000 }, confirmandoDesde: 5_000 }), { tipo: 'leitura', confirmadas: [1185], contradiz: null });
  const todas = conferir('confirmando', { tipo: 'conferir_todas', changes: [{ change: 1, pr: 1 }, { change: 2, pr: 2 }] });
  assert.deepEqual(fatoDaLeitura(todas, { passos: [], rascunhos: [], fila: { em: 6_000 }, confirmandoDesde: 5_000 }).confirmadas, [1, 2]);
});

test('fatoDaLeitura do login: o whoami respondendo na máquina da Ação', () => {
  const login = (estado) => ({ ...train(estado), tipo: 'login', caixa: null, changes: [{ change: null, pr: null }] });
  assert.equal(fatoDaLeitura(login('executando'), { passos: [], rascunhos: [], login: { estado: 'vencido' } }), null);
  assert.deepEqual(fatoDaLeitura(login('executando'), { passos: [], rascunhos: [], login: { estado: 'ok' } }), { tipo: 'sessaoFim' });
  assert.equal(fatoDaLeitura(login('executando'), { passos: [], rascunhos: [], login: null, sessaoParada: true }), null, 'parada esperando você entrar');
  assert.deepEqual(fatoDaLeitura(login('executando'), { passos: [], rascunhos: [], login: null, sessaoEncerrada: true }), { tipo: 'sessaoFim' });
  assert.equal(fatoDaLeitura(login('confirmando'), { passos: [], rascunhos: [], login: { estado: 'vencido' } }), null);
  assert.deepEqual(fatoDaLeitura(login('confirmando'), { passos: [], rascunhos: [], login: { estado: 'ok' } }), { tipo: 'leitura', confirmadas: [null], contradiz: null });
});

test('a Train lê os eventos de cada Change e não lê rascunhos; o login lê o whoami da máquina dele', async () => {
  const acoes = [train('confirmando', { pedidaEm: 50_000, prazoAte: 10 ** 9, changes: [{ change: 1185, pr: 1285 }, { change: 1172, pr: 1272 }] }),
    { ...train('executando', { id: 'l1', tipo: 'login', caixa: null, maquina: 'vps-dev', changes: [{ change: null, pr: null }] }) }];
  const app = montar(acoes);
  app.estado.passos = [];
  app.estado.eventos = [{ tipo: 'deploy_staging', em: 90_000 }];
  const logins = [];
  app.medicao.loginAgora = async (raia, maquina) => { logins.push([raia, maquina]); return { estado: 'ok' }; };
  await app.conferencia.tique();
  assert.deepEqual(app.lidas.eventos, [['mac', 1285], ['mac', 1272]]);
  assert.deepEqual(app.lidas.rascunhos, []);
  assert.deepEqual(logins, [['BETA', 'vps-dev']]);
  assert.deepEqual(app.fatos, [['t1', 'leitura'], ['l1', 'sessaoFim'], ['l1', 'leitura']]);
});

const NOVA = { numero: 18, url: 'https://ci.example.com/repos/5/pipeline/18' };
const reexecutar = (estado, o = {}) => ({
  ...train(estado), id: 'p1', tipo: 'reexecutar_pipeline', caixa: 'staging', changes: [{ change: 1172, pr: 1171, execucao: NOVA }], ...o,
});
const pipeline = (...situacoes) => ({ workflows: situacoes.map((situacao, i) => ({ nome: `w${i}`, situacao, passos: [] })), log: null });

test('fatoDaLeitura do reexecutar (#126): a execução nova verde e o deploy_* do PR do ambiente depois do pedido', () => {
  const confirma = { tipo: 'leitura', confirmadas: [1172], contradiz: null };
  const leitura = (p, eventos = [deploy(1171)]) => ({ passos: [], rascunhos: [], eventos, pipeline: p });
  assert.deepEqual(fatoDaLeitura(reexecutar('confirmando'), leitura(pipeline('ok', 'ok'))), confirma);
  assert.deepEqual(fatoDaLeitura(reexecutar('confirmando'), leitura(pipeline('ok', 'nao_rodou'))), confirma, 'o workflow pulado (when:) não segura');
  assert.equal(fatoDaLeitura(reexecutar('confirmando'), leitura(pipeline('nao_rodou'))), null, 'nenhum verde ainda');
  assert.equal(fatoDaLeitura(reexecutar('confirmando'), leitura(pipeline('ok', 'rodando'))), null, 'rodando: espera');
  assert.equal(fatoDaLeitura(reexecutar('confirmando'), leitura(pipeline('ok'), [])), null, 'verde sem o deploy: espera');
  assert.equal(fatoDaLeitura(reexecutar('confirmando'), leitura(pipeline('ok'), [deploy(1171, 'deploy_production')])), null, 'o deploy de outro ambiente');
  const semMigracao = { ...leitura(pipeline('ok'), []), fila: { em: 2_000, grupos: { publicarHml: [], publicarProd: [] } } };
  assert.deepEqual(fatoDaLeitura(reexecutar('confirmando'), semMigracao), confirma, 'sem migração: verde e fora da caixa, pela Fila');
  assert.equal(fatoDaLeitura(reexecutar('confirmando'), leitura({ erro: 'o Woodpecker não respondeu' })), null, 'sem leitura: o prazo decide');
  assert.equal(fatoDaLeitura(reexecutar('confirmando'), leitura(pipeline())), null, 'sem workflow ainda');
  assert.deepEqual(fatoDaLeitura(reexecutar('confirmando'), leitura(pipeline('cancelado'))), confirma, 'cancelado por push mais novo, que já subiu');
  assert.equal(fatoDaLeitura(reexecutar('confirmando'), leitura(pipeline('cancelado'), [])), null, 'cancelado sem a subida: espera');
  assert.deepEqual(fatoDaLeitura(reexecutar('confirmando'), leitura(pipeline('ok', 'falhou'))),
    { tipo: 'leitura', confirmadas: [], contradiz: 'a execução #18 do Pipeline falhou: w1' });
  assert.deepEqual(fatoDaLeitura(reexecutar('confirmando', { changes: [{ change: 1172, pr: 1171 }] }), leitura(null)),
    { tipo: 'leitura', confirmadas: [], contradiz: 'a execução nova do Pipeline não foi guardada' }, 'o servidor caiu entre o POST e a gravação');
  assert.equal(fatoDaLeitura(reexecutar('executando'), leitura(pipeline('ok'))), null, 'o POST diz quando sai');
  assert.deepEqual(prsDosEventos(reexecutar('confirmando'), []), [1171]);
});

test('a conferência do reexecutar lê a execução nova no Woodpecker; sem execução guardada, não lê', async () => {
  const acoes = [reexecutar('confirmando', { pedidaEm: 50_000, prazoAte: 10 ** 9 })];
  const app = montar(acoes);
  app.estado.passos = [];
  app.estado.eventos = [{ tipo: 'deploy_staging', em: 90_000 }];
  const lidos = [];
  app.woodpecker.pipeline = async (url) => { lidos.push(url); return pipeline('ok'); };
  await app.conferencia.tique();
  assert.deepEqual(lidos, [NOVA.url]);
  assert.deepEqual(app.lidas.eventos, [['mac', 1171]]);
  assert.deepEqual(app.fatos, [['p1', 'leitura']]);
});

const AGORA_LONGE = 10_000_000;
test('a publicação confirmando pede a Fila de novo quando ela passa de 2 min; fresca, medindo ou sem publicação, não', async () => {
  const caso = async ({ fila, medindo = null, acao = train('confirmando', { prazoAte: 10 ** 9 }) }) => {
    const app = montar([acao]);
    // O passo da Train vivo segura a Ação em confirmando nesta leitura: o que se mede aqui é o pedido da Fila.
    app.estado.passos = [{ passo: 'train', ambiente: 'staging' }];
    app.estado.fila = fila;
    app.estado.medindo = medindo;
    app.relogio.agora = AGORA_LONGE;
    await app.conferencia.tique();
    return app.lidas.pedidas;
  };
  assert.deepEqual(await caso({ fila: { em: AGORA_LONGE - 3 * 60_000 } }), [['BETA', 'tudo']]);
  assert.deepEqual(await caso({ fila: null }), [['BETA', 'tudo']], 'sem leitura nenhuma');
  assert.deepEqual(await caso({ fila: { em: AGORA_LONGE - 60_000 } }), [], 'fresca');
  assert.deepEqual(await caso({ fila: { em: 0 }, medindo: { desde: 1 } }), [], 'já medindo');
  assert.deepEqual(await caso({ fila: { em: 0 }, acao: train('executando') }), [], 'executando: a sessão ainda roda');
});

// O prazo por falta de sinal em executando (spec-auditoria, 2; #137).
const MIN = 60_000;
/** A Train de Staging de 12–13/12: 7 PRs, a sessão parada e o passo aberto sem heartbeat desde 00:24. */
const trainDe7 = () => review('executando', {
  id: 't1', tipo: 'train', caixa: 'staging', pedidaEm: 0, prazoAte: null, prazoParadoEm: null,
  changes: [1170, 1172, 1174, 1176, 1178, 1180, 1185].map((n) => ({ change: n, pr: n - 1 })),
});
const HEARTBEAT = new Date(2026, 11, 13, 0, 24).toISOString();
const passoDaTrain = (o = {}) => ({ id: 'p245', passo: 'train', ambiente: 'staging', pr: null, sinal: HEARTBEAT, semSinal: true, ...o });

test('passoDaAcao: a Train do ambiente da publicação, o review do PR; as outras não têm passo', () => {
  const passos = [passoDaTrain({ ambiente: 'production', id: 'prod' }), passoDaTrain(), { id: 'r', passo: 'review', pr: 1015 }];
  assert.equal(passoDaAcao(trainDe7(), passos).id, 'p245');
  assert.equal(passoDaAcao({ ...trainDe7(), caixa: 'production' }, passos).id, 'prod');
  assert.equal(passoDaAcao(review('executando'), passos).id, 'r');
  assert.equal(passoDaAcao(review('executando', { tipo: 'login' }), passos), null);
});

test('a Train parada de 12–13/12 (7 PRs, sessão parada, passo sem heartbeat) vira Divergência em 20 min, com o porquê', async () => {
  const acoes = [trainDe7()];
  const app = montar(acoes, { sessoes: [{ id: 's1', encerradaEm: null }], situacao: () => 'idle' });
  app.estado.passos = [passoDaTrain()];
  await app.conferencia.tique();
  assert.equal(acoes[0].prazoAte, 100_000 + 20 * MIN, 'a de antes do prazo novo ganha um na primeira leitura');
  for (let m = 1; m < 20; m += 1) {
    app.relogio.agora = 100_000 + m * MIN;
    await app.conferencia.tique();
  }
  assert.deepEqual(app.fatos, [], '19 min sem sinal: ainda executando');
  app.relogio.agora = 100_000 + 20 * MIN;
  await app.conferencia.tique();
  assert.deepEqual(app.fatos, [['t1', 'prazo']]);
  assert.equal(acoes[0].estado, 'divergencia');
  assert.equal(acoes[0].motivo, `parou de dar sinal há 20 min: sessão parada, passo da Train sem heartbeat desde ${horaDe(HEARTBEAT)}`);
  assert.equal(horaDe(HEARTBEAT), '00:24');
});

test('a Train longa que segue dando sinal não vira Divergência; quando para, vence 20 min depois do último sinal', async () => {
  const acoes = [trainDe7()];
  let situacao = 'idle';
  const app = montar(acoes, { sessoes: [{ id: 's1', encerradaEm: null }], situacao: () => situacao });
  // 1 h de Train: o heartbeat do passo muda a cada minuto, com a sessão parada (o `run` em segundo plano).
  for (let m = 0; m <= 60; m += 1) {
    app.relogio.agora = 100_000 + m * MIN;
    app.estado.passos = [passoDaTrain({ semSinal: false, sinal: new Date(m * MIN).toISOString() })];
    await app.conferencia.tique();
  }
  // Mais 1 h com o heartbeat parado e a sessão trabalhando: também é sinal.
  situacao = 'working';
  for (let m = 61; m <= 120; m += 1) {
    app.relogio.agora = 100_000 + m * MIN;
    await app.conferencia.tique();
  }
  assert.deepEqual(app.fatos, [], '2 h dando sinal');
  assert.equal(acoes[0].estado, 'executando');
  situacao = 'idle';
  for (let m = 121; m < 140; m += 1) {
    app.relogio.agora = 100_000 + m * MIN;
    await app.conferencia.tique();
  }
  assert.deepEqual(app.fatos, [], 'o prazo conta do último sinal (aos 120 min)');
  app.relogio.agora = 100_000 + 140 * MIN;
  await app.conferencia.tique();
  assert.deepEqual([app.fatos, acoes[0].estado], [[['t1', 'prazo']], 'divergencia']);
  assert.match(acoes[0].motivo, /^parou de dar sinal há 20 min: sessão parada, passo da Train sem heartbeat desde /);
});

test('o Mac dormiu 3 h com a Train executando: o prazo não conta o sono e não vira Divergência no despertar', async () => {
  const acoes = [trainDe7()];
  const app = montar(acoes, { sessoes: [{ id: 's1', encerradaEm: null }], situacao: () => 'idle', tiqueMs: 10_000 });
  app.estado.passos = [passoDaTrain()];
  await app.conferencia.tique();
  for (let s = 10_000; s <= 5 * MIN; s += 10_000) {
    app.relogio.agora = 100_000 + s;
    await app.conferencia.tique();
  }
  app.relogio.agora += 3 * 60 * MIN;
  await app.conferencia.tique();
  assert.deepEqual(app.fatos, [], 'o despertar não vence o prazo');
  assert.equal(acoes[0].prazoAte, 100_000 + 20 * MIN + 3 * 60 * MIN - 10_000, 'empurrado pelo sono, menos o tique esperado');
  // Acordado, o relógio anda no ritmo do tique; a raia é lida a cada minuto, então vence até 1 min depois do prazo.
  const prazo = acoes[0].prazoAte;
  while (app.relogio.agora < prazo - 10_000) {
    app.relogio.agora += 10_000;
    await app.conferencia.tique();
  }
  assert.deepEqual(app.fatos, [], 'antes do prazo, ainda executando');
  while (app.relogio.agora < prazo + MIN) {
    app.relogio.agora += 10_000;
    await app.conferencia.tique();
  }
  assert.deepEqual([app.fatos, acoes[0].estado], [[['t1', 'prazo']], 'divergencia'], 'acordado, os 20 min sem sinal ainda vencem');
});

test('a Train de 13/12 rodando em segundo plano (sessão ociosa, passo sem heartbeat) não vira Divergência; quando o run acaba, vence 20 min depois', async () => {
  const acoes = [trainDe7()];
  let rodando = true;
  const app = montar(acoes, { sessoes: [{ id: 's1', encerradaEm: null }], situacao: () => 'idle', emFundo: (id) => id === 't1' && rodando });
  app.estado.passos = [passoDaTrain()];
  for (let m = 0; m <= 40; m += 1) {
    app.relogio.agora = 100_000 + m * MIN;
    await app.conferencia.tique();
  }
  assert.deepEqual([app.fatos, acoes[0].estado], [[], 'executando'], '40 min com o run vivo');
  rodando = false;
  for (let m = 41; m < 60; m += 1) {
    app.relogio.agora = 100_000 + m * MIN;
    await app.conferencia.tique();
  }
  assert.deepEqual(app.fatos, [], 'o prazo conta do último sinal (aos 40 min)');
  app.relogio.agora = 100_000 + 60 * MIN;
  await app.conferencia.tique();
  assert.deepEqual([app.fatos, acoes[0].estado], [[['t1', 'prazo']], 'divergencia']);
});

test('executando com o Dev-flow fora: o relógio do prazo para e o tempo fora não conta', async () => {
  const acoes = [trainDe7()];
  const app = montar(acoes, { sessoes: [{ id: 's1', encerradaEm: null }], situacao: () => 'idle' });
  app.estado.passos = [passoDaTrain()];
  await app.conferencia.tique();
  app.relogio.agora += 5 * MIN;
  app.medicao.fora = true;
  for (let m = 0; m < 40; m += 1) {
    app.relogio.agora += MIN;
    await app.conferencia.tique();
  }
  assert.deepEqual(app.fatos, [], '40 min fora: nada vence');
  app.medicao.fora = false;
  app.relogio.agora += MIN;
  await app.conferencia.tique();
  assert.equal(acoes[0].prazoAte, 100_000 + 20 * MIN + 40 * MIN, 'os 40 min fora somam ao prazo');
  app.relogio.agora = acoes[0].prazoAte;
  await app.conferencia.tique();
  assert.equal(acoes[0].estado, 'divergencia');
});

test('a Train esperando o seu OK por 1 h não vira Divergência: esperar você não é parar', async () => {
  const acoes = [trainDe7()];
  let situacao = 'waiting';
  const app = montar(acoes, { sessoes: [{ id: 's1', encerradaEm: null }], situacao: () => situacao });
  // Antes do primeiro merge a Train ainda não tem passo (ou tem, sem heartbeat): só a sessão esperando dá sinal.
  app.estado.passos = [passoDaTrain()];
  for (let m = 0; m <= 60; m += 1) {
    app.relogio.agora = 100_000 + m * MIN;
    await app.conferencia.tique();
  }
  assert.deepEqual([app.fatos, acoes[0].estado], [[], 'executando'], '1 h esperando você');
  // Você respondeu e o turno acabou sem fechar o passo: daí o relógio corre.
  situacao = 'idle';
  app.relogio.agora = 100_000 + 80 * MIN;
  await app.conferencia.tique();
  assert.equal(acoes[0].estado, 'divergencia');
  assert.match(acoes[0].motivo, /: sessão parada, passo da Train/);
});
