// test/alarmes.test.js
// As regras de alarme (spec-auditoria, 2; #137): abrem e fecham um registro no banco, avisam na abertura e no
// fechamento, nada no meio, e só com Ação em andamento (uma Divergência sozinha não avisa).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBanco } from '../src/banco.js';
import { createAlarmes, createAlarmesRoutes, problemasDeAgora } from '../src/alarmes.js';
import { avisoNotification } from '../public/aviso.js';

const MIN = 60_000;
const INICIO = 1_000_000;
const raia = { id: 'BETA', projeto: 'BETA', repositorio: '', auto: true };
const train = (estado = 'executando') => ({ id: 't1', tipo: 'train', estado, caixa: 'staging', projeto: 'BETA', repositorio: '', titulo: 'Train para Staging · BETA', changes: [{ change: 1185, pr: 1184 }] });
const passoMorto = { id: 'p245', passo: 'train', ambiente: 'staging', sinal: null, semSinal: true };

function montar() {
  const relogio = { agora: INICIO };
  const real = createBanco({ arquivo: ':memory:' });
  const mundo = {
    acoes: [], sessoes: [], situacoes: {},
    estado: null,
    maquinas: [{ id: 'mac', nome: 'Mac', lidoEm: INICIO, erro: null }],
  };
  const banco = { ...real, acoesEmCurso: () => mundo.acoes, sessoesDaAcao: () => mundo.sessoes };
  const avisos = [];
  const log = [];
  const alarmes = createAlarmes({
    banco,
    fontes: () => ({ raias: [raia], estadoDaRaia: () => mundo.estado ?? { leitura: { em: relogio.agora }, passosLidosEm: relogio.agora, passos: [] }, maquinas: mundo.maquinas, situacao: (id) => mundo.situacoes[id] ?? null }),
    avisar: (aviso) => avisos.push(aviso),
    registrar: (linha) => log.push(linha),
    agora: () => relogio.agora,
    onError: (c, e) => assert.fail(`${c}: ${e.message}`),
  });
  const passar = (min) => {
    relogio.agora += min * MIN;
    alarmes.tique();
  };
  return { alarmes, relogio, mundo, avisos, log, passar, banco: real };
}

test('problemasDeAgora: as quatro regras, cada uma no limite dela', () => {
  const base = {
    agora: INICIO, desde: INICIO - 60 * MIN, raias: [raia], maquinas: [], acoes: [], sessoesDaAcao: () => [], situacao: () => null,
    estadoDaRaia: () => ({ leitura: { em: INICIO - 45 * MIN }, passosLidosEm: INICIO - 15 * MIN, passos: [] }),
  };
  assert.deepEqual(problemasDeAgora(base), [], 'no limite, ainda não');
  const velha = problemasDeAgora({ ...base, estadoDaRaia: () => ({ leitura: { em: INICIO - 46 * MIN }, passosLidosEm: INICIO - 16 * MIN, passos: [] }) });
  assert.deepEqual(velha, [{ regra: 'leitura_velha', alvo: 'BETA', rotulo: 'BETA', detalhe: 'BETA: a Fila lida há 46 min, os passos lidos há 16 min' }]);
  assert.deepEqual(problemasDeAgora({ ...base, raias: [{ ...raia, auto: false }], estadoDaRaia: () => ({ leitura: null, passos: [] }) }), [], 'sem a Medição automática, não');
  const muda = problemasDeAgora({ ...base, maquinas: [{ id: 'vps-dev', nome: 'vps-dev', lidoEm: INICIO - 5 * MIN, erro: 'Timeout' }, { id: 'mac', nome: 'Mac', lidoEm: INICIO - 4 * MIN }] });
  assert.deepEqual(muda.map((p) => [p.regra, p.alvo, p.detalhe]), [['maquina_muda', 'vps-dev', 'vps-dev sem responder há 5 min: Timeout']]);
  assert.equal(problemasDeAgora({ ...base, maquinas: [{ id: 'm', nome: 'm', lidoEm: null }] }).length, 1, 'a que nunca respondeu conta desde a subida');
  const passo = problemasDeAgora({ ...base, acoes: [train('divergencia')], estadoDaRaia: () => ({ leitura: { em: INICIO }, passosLidosEm: INICIO, passos: [passoMorto] }) });
  assert.deepEqual(passo.map((p) => [p.regra, p.alvo]), [['passo_sem_sinal', 'p245']], 'a Ação em Divergência é nossa também');
  const caida = problemasDeAgora({ ...base, acoes: [train(), { ...train('divergencia'), id: 't2' }], sessoesDaAcao: () => [{ id: 's1' }], situacao: () => 'error' });
  assert.deepEqual(caida.map((p) => [p.regra, p.alvo]), [['sessao_caida', 's1']], 'só a da Ação ativa, uma por sessão');
});

test('com Ação ativa: o alarme abre com um Aviso, segue aberto sem outro e fecha com um segundo; o banco guarda os dois tempos', () => {
  const app = montar();
  app.mundo.acoes = [train()];
  app.passar(1);
  assert.deepEqual(app.avisos, []);
  app.mundo.maquinas = [{ id: 'mac', nome: 'Mac', lidoEm: INICIO, erro: 'ssh: Timeout' }];
  app.passar(3);
  assert.deepEqual(app.avisos, [], '4 min ainda não');
  app.passar(1);
  const [aberto] = app.alarmes.lista().abertos;
  assert.deepEqual([aberto.regra, aberto.alvo, aberto.rotulo, aberto.abertoEm, aberto.fechadoEm, aberto.avisado], ['maquina_muda', 'mac', 'Mac', INICIO + 5 * MIN, null, true]);
  assert.match(aberto.detalhe, /^Mac sem responder há 5 min: ssh: Timeout$/);
  assert.deepEqual(app.avisos, [{ status: 'alarme', name: 'Máquina muda', alvo: 'Mac', alarmeId: aberto.id, fechou: false }]);
  for (let i = 0; i < 10; i += 1) app.passar(1);
  assert.equal(app.avisos.length, 1, 'nada no meio');
  app.mundo.maquinas = [{ id: 'mac', nome: 'Mac', lidoEm: app.relogio.agora, erro: null }];
  app.passar(1);
  assert.deepEqual(app.avisos.at(-1), { status: 'alarme', name: 'Máquina muda', alvo: 'Mac', alarmeId: aberto.id, fechou: true });
  assert.equal(app.avisos.length, 2);
  const { abertos, recentes } = app.alarmes.lista();
  assert.deepEqual(abertos, []);
  assert.equal(recentes[0].fechadoEm, app.relogio.agora);
  assert.deepEqual(app.log.map((l) => [l.evento, l.nivel, l.maquina]), [['alarme.abriu', 'aviso', 'mac'], ['alarme.fechou', 'info', 'mac']]);
  app.mundo.maquinas = [{ id: 'mac', nome: 'Mac', lidoEm: app.relogio.agora - 10 * MIN, erro: null }];
  app.passar(1);
  assert.equal(app.alarmes.lista().abertos[0].id > aberto.id, true, 'o mesmo problema de novo é outro alarme');
});

test('com a Mesa parada, nenhum Aviso: só o banco e o log; o fechamento do que abriu calado também não avisa', () => {
  const app = montar();
  app.mundo.maquinas = [];
  app.mundo.estado = { leitura: { em: INICIO }, passosLidosEm: INICIO, passos: [] };
  app.passar(16);
  assert.deepEqual(app.alarmes.lista().abertos.map((a) => [a.regra, a.avisado]), [['leitura_velha', false]]);
  assert.deepEqual(app.log.map((l) => [l.evento, l.raia]), [['alarme.abriu', 'BETA']]);
  app.mundo.acoes = [train()];
  app.passar(1);
  app.mundo.estado = { leitura: { em: app.relogio.agora }, passosLidosEm: app.relogio.agora, passos: [] };
  app.passar(1);
  assert.deepEqual(app.avisos, [], 'abriu calado, fecha calado');
  assert.deepEqual(app.log.map((l) => l.evento), ['alarme.abriu', 'alarme.fechou']);
});

test('só com uma Divergência na Mesa, nenhum Aviso: o alarme abre no banco e no log', () => {
  const app = montar();
  app.mundo.acoes = [train('divergencia')];
  app.mundo.maquinas = [];
  app.mundo.estado = { leitura: { em: INICIO }, passosLidosEm: INICIO, passos: [passoMorto] };
  app.passar(16);
  assert.deepEqual(app.alarmes.lista().abertos.map((a) => [a.regra, a.avisado]), [['leitura_velha', false], ['passo_sem_sinal', false]]);
  assert.deepEqual(app.log.map((l) => l.evento), ['alarme.abriu', 'alarme.abriu']);
  assert.deepEqual(app.avisos, []);
});

test('as regras do passo sem sinal e da sessão caída abrem e fecham com a Ação; o gancho aoAbrirAlarme recebe cada abertura', async () => {
  const app = montar();
  const vistos = [];
  const desassinar = app.alarmes.aoAbrirAlarme((alarme) => vistos.push(alarme.regra));
  app.mundo.acoes = [train()];
  app.mundo.sessoes = [{ id: 's1' }];
  app.mundo.situacoes.s1 = 'error';
  app.mundo.estado = { leitura: { em: INICIO }, passosLidosEm: INICIO, passos: [passoMorto] };
  app.passar(1);
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(app.avisos.map((a) => [a.name, a.fechou]), [['Passo sem sinal', false], ['Sessão caída', false]]);
  assert.deepEqual(vistos.sort(), ['passo_sem_sinal', 'sessao_caida']);
  // A Ação vira Divergência: a sessão caída deixa de valer (só com a Ação ativa); o passo sem sinal segue.
  app.mundo.acoes = [train('divergencia')];
  app.passar(1);
  assert.deepEqual(app.avisos.slice(2).map((a) => [a.name, a.fechou]), [['Sessão caída', true]]);
  app.mundo.estado = { ...app.mundo.estado, passos: [] };
  app.passar(1);
  assert.deepEqual(app.avisos.slice(3).map((a) => [a.name, a.fechou]), [['Passo sem sinal', true]]);
  desassinar();
  app.mundo.situacoes.s1 = 'error';
  app.mundo.acoes = [train()];
  app.passar(1);
  await new Promise((r) => setImmediate(r));
  assert.equal(vistos.length, 2, 'desassinado');
});

test('os alarmes sobrevivem ao reinício: o aberto no banco fecha quando a regra deixa de valer, avisando se abriu avisando', () => {
  const app = montar();
  app.mundo.acoes = [train()];
  app.mundo.maquinas = [{ id: 'mac', nome: 'Mac', lidoEm: INICIO - 10 * MIN }];
  app.passar(0);
  const outro = createAlarmes({
    banco: { ...app.banco, acoesEmCurso: () => [], sessoesDaAcao: () => [] },
    fontes: () => ({ raias: [], estadoDaRaia: () => ({}), maquinas: [{ id: 'mac', nome: 'Mac', lidoEm: INICIO + MIN }], situacao: () => null }),
    avisar: (aviso) => app.avisos.push(aviso),
    agora: () => INICIO + MIN,
  });
  outro.tique();
  assert.deepEqual(app.avisos.map((a) => a.fechou), [false, true]);
});

test('GET /api/auditoria/alarmes: os abertos e os recentes, com o token; outro método é 405', () => {
  const app = montar();
  app.mundo.maquinas = [{ id: 'mac', nome: 'Mac', lidoEm: INICIO - 10 * MIN }];
  app.passar(0);
  const rotas = createAlarmesRoutes({ alarmes: app.alarmes, hasToken: (req) => req.headers.token === 'ok' });
  const chamar = (method, token) => {
    const res = { status: 0, body: '', writeHead(s) { this.status = s; }, setHeader() {}, end(b) { this.body = b; } };
    const tratou = rotas.handle({ method, headers: { token }, resume() {} }, res, new URL('http://x/api/auditoria/alarmes'));
    return { tratou, status: res.status, body: res.body ? JSON.parse(res.body) : null };
  };
  const ok = chamar('GET', 'ok');
  assert.equal(ok.status, 200);
  assert.deepEqual(ok.body.abertos.map((a) => a.regra), ['maquina_muda']);
  assert.deepEqual(ok.body.recentes, []);
  assert.equal(chamar('GET', 'x').status, 401);
  assert.equal(chamar('POST', 'ok').status, 405);
  assert.equal(rotas.handle({ method: 'GET' }, {}, new URL('http://x/api/mesa')), false);
});

test('o Aviso do alarme: a regra e o alvo; o de fechar diz resolvido e troca o de abrir (mesma etiqueta)', () => {
  const abriu = avisoNotification({ status: 'alarme', name: 'Máquina muda', alvo: 'vps-dev', alarmeId: 7, fechou: false });
  assert.deepEqual([abriu.title, abriu.body, abriu.tag, abriu.url], ['Máquina muda', 'vps-dev', 'alarme-7', '/#/auditoria']);
  const fechou = avisoNotification({ status: 'alarme', name: 'Máquina muda', alvo: 'vps-dev', alarmeId: 7, fechou: true });
  assert.deepEqual([fechou.title, fechou.tag], ['Máquina muda: resolvido', 'alarme-7']);
  assert.deepEqual([avisoNotification({ status: 'alarme', alarmeId: 'x' }).title, avisoNotification({ status: 'alarme', alarmeId: 'x' }).tag], ['Alarme', 'alarme']);
});
