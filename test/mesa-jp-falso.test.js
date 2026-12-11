// test/mesa-jp-falso.test.js
// A medição de verdade (createMedicao + createRunner, só o Mac) contra o plugin jp falso de test/fixtures/jp-falso:
// as quatro raias com as contagens do canvas (spec do PR 8, 4.2 critérios 6 a 10).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRunner } from '../src/carga-rotas.js';
import { createMedicao } from '../src/mesa-medicao.js';
import { registrosDaSaida } from '../src/mesa-plugin.js';
import { buscar, caixasDaRaia, estadoDaRaia, pulso } from '../public/mesa.js';

const JP = fileURLToPath(new URL('./fixtures/jp-falso', import.meta.url));
const MAQUINAS = [{ id: 'mac', nome: 'Mac', tipo: 'mac' }];
const REPOS = [['BETA', 'jaguar-beta'], ['FRONTEND', 'jaguar-plus-frontend'], ['HER · BETA', 'hering-jaguar-beta'], ['HER · FRONTEND', 'hering-jaguar-plus-frontend']];
/** O canvas (docs/redesign/mesa/Web-Mesa.dc.html): o número de cada caixa, sem as em Espera. */
const CONTAGENS = { BETA: [14, 13, 6, 2], FRONTEND: [0, 4, 3, 0], 'HER · BETA': [3, 1, 0, 0], 'HER · FRONTEND': [1, 0, 1, 1] };

function montar(t) {
  const pasta = mkdtempSync(join(tmpdir(), 'mesa-jp-falso-'));
  t.after(() => rmSync(pasta, { recursive: true, force: true }));
  const raias = REPOS.map(([nome, repo], i) => {
    const clone = join(pasta, 'clones', repo);
    mkdirSync(clone, { recursive: true });
    return { id: nome, nome, projeto: nome, repositorio: '', clones: { mac: clone }, vigiado: false, auto: false, ordem: i + 1 };
  });
  const erros = [];
  const medicao = createMedicao({
    raias: () => raias,
    maquinas: () => MAQUINAS,
    run: createRunner({ controlDir: join(pasta, 'ssh') }),
    pastaExiste: async (maquina, caminho) => existsSync(caminho),
    dir: join(pasta, 'mesa'),
    jpDir: JP,
    onError: (texto, erro) => erros.push(`${texto}: ${erro?.message}`),
  });
  const medir = async (id = null) => {
    medicao.pedir(id);
    await medicao.ocioso();
  };
  // Como o GET /api/mesa: as máquinas do clone só pelos ids.
  const raiasDaApi = () => raias.map((r) => ({ ...r, clones: Object.keys(r.clones), ...medicao.estado(r.id) }));
  return { medicao, medir, raiasDaApi, erros, raias };
}

/** O env do processo vale para o /bin/sh do runner: liga um botão do jp falso só neste teste. */
function botao(t, nome) {
  process.env[nome] = '1';
  t.after(() => delete process.env[nome]);
}

test('o jp falso: as quatro raias medem com as contagens do canvas, passos, rascunhos e login', async (t) => {
  const { medicao, medir, raiasDaApi, erros } = montar(t);
  await medir();
  assert.deepEqual(erros, []);
  assert.deepEqual(medicao.plugin(), { versao: '0.49.2', serve: true });
  const agora = Date.now();
  const raias = raiasDaApi();
  for (const raia of raias) {
    assert.equal(raia.erro, null, raia.id);
    assert.deepEqual(caixasDaRaia(raia, MAQUINAS, agora).map((c) => c.n), CONTAGENS[raia.id], raia.id);
    assert.equal(estadoDaRaia(raia, medicao.logins(), MAQUINAS, agora), null, `${raia.id} mostra o mapa`);
  }
  assert.deepEqual(pulso(raias, MAQUINAS, agora).map((p) => p.n), [18, 18, 3]);

  const [beta, frontend, herBeta] = raias;
  assert.equal(beta.leitura.github, 'onebeatco/jaguar-beta');
  assert.equal(beta.leitura.versao, '0.49.2');
  const [revisar, staging, , production] = caixasDaRaia(beta, MAQUINAS, agora);
  assert.equal(revisar.tipo, 'wait');
  assert.equal(revisar.linha, '2 em review · 1 rascunho pronto para o seu OK');
  assert.deepEqual(revisar.selos.map((s) => s.t), ['1 sua vez', '2 rascunhos sem uso']);
  assert.equal(staging.tipo, 'run');
  assert.deepEqual(staging.selos.map((s) => s.t), ['‖ 5']);
  assert.deepEqual(production.selos.map((s) => s.t), ['‖ 1']);
  const comBotao = caixasDaRaia(beta, MAQUINAS, agora, { podeAgir: true });
  assert.deepEqual(comBotao.map((c) => c.botao?.t ?? null), ['revisar 12', null, null, null], 'a Train de Staging viva esconde os ▶ de Staging e Production');
  assert.deepEqual(beta.passos.map((p) => [p.passo, p.pr, p.ambiente, p.rascunhoPronto]),
    [['review', 1163, null, true], ['review', 1175, null, false], ['train', null, 'staging', false]]);
  assert.deepEqual(beta.rascunhos.map((r) => r.pr), [1164, 525, 797]);
  assert.deepEqual(caixasDaRaia(frontend, MAQUINAS, agora)[0].selos.map((s) => s.t), ['4 rascunhos sem uso']);
  assert.equal(caixasDaRaia(herBeta, MAQUINAS, agora)[0].selos[0].t, '1 sua vez');
  assert.equal(medicao.logins().mac.estado, 'ok');
  assert.equal(medicao.logins().mac.login, 'eu');
  assert.equal(medicao.resumo().suaVez, 2);
});

test('o jp falso: "117" acha 1175, 1172, 1170 e 117 e acende três caixas; "1102" vai ao Dev-flow', async (t) => {
  const { medir, raiasDaApi } = montar(t);
  await medir();
  const achado = buscar(raiasDaApi(), '117', MAQUINAS, Date.now());
  assert.deepEqual(achado.resultados.map((r) => [r.pr, r.raia, r.caixa]), [
    [1175, 'BETA', 'revisar'], [1172, 'BETA', 'staging'], [1170, 'BETA', 'staging'], [117, 'HER · BETA', 'revisar'],
  ]);
  assert.deepEqual([...achado.acesas], ['BETA/revisar', 'BETA/staging', 'HER · BETA/revisar']);
  assert.equal(achado.resultados[2].situacao, '‖ em Espera: espera jaguar-plus#3649');
  assert.equal(buscar(raiasDaApi(), '1102', MAQUINAS, Date.now()).devflow, 1102);
});

test('o jp falso: a Ficha do #1170 volta inteira; PR que o Dev-flow não conhece é recusa', async (t) => {
  const { medicao } = montar(t);
  const ficha = await medicao.ficha('BETA', 1170);
  assert.equal(ficha.state.state, '5');
  assert.equal(ficha.state.trilha.passos.length, 8);
  assert.equal(ficha.state.trilha.passos.find((p) => p.marca === 'current').id, 'release_staging');
  assert.deepEqual(ficha.state.warnings.map((w) => w.code), ['approval_outdated', 'qa_outdated']);
  assert.deepEqual(ficha.obs.prs.map((p) => p.number), [1170, 1171]);
  assert.equal(ficha.obs.events.length, 6);
  assert.equal(ficha.obs.bundle.membros.length, 2);
  assert.equal(ficha.state.dependencias[0].ref.numero, 3649);
  await assert.rejects(medicao.ficha('BETA', 1102), (e) => e.tipo === 'recusa' && /#1102/.test(e.message));
});

test('o jp falso com JP_FALSO_FORA=1: a raia fica no estado "Dev-flow fora do ar"', async (t) => {
  const { medicao, medir, raiasDaApi } = montar(t);
  botao(t, 'JP_FALSO_FORA');
  await medir('BETA');
  const beta = raiasDaApi()[0];
  assert.equal(beta.erro.tipo, 'fora');
  assert.equal(estadoDaRaia(beta, medicao.logins(), MAQUINAS, Date.now()).caso, 'DEV-FLOW FORA DO AR');
});

test('a Sincronia da raia (spec 3.4): lida na Fila, sincronizando na medição, e o Dev-flow fora (JP_FALSO_FORA=<arquivo>) e de volta', async (t) => {
  const { medicao, medir, raias } = montar(t);
  assert.deepEqual(medicao.estado('BETA').sincronia, { lidaEm: null, lendo: false, motivo: null }, 'nunca lida');
  medicao.pedir('BETA');
  assert.equal(medicao.estado('BETA').sincronia.lendo, true, 'na fila para ler tudo');
  await medicao.ocioso();
  const lida = medicao.estado('BETA').sincronia;
  assert.deepEqual({ ...lida, lidaEm: typeof lida.lidaEm }, { lidaEm: 'number', lendo: false, motivo: null });
  medicao.pedir('BETA', 'passos');
  assert.equal(medicao.estado('BETA').sincronia.lendo, false, 'o tique dos passos não pisca "sincronizando…"');
  await medicao.ocioso();
  // O arquivo liga e desliga o Dev-flow fora com o painel de pé (o painel de teste, na tela).
  const fora = join(raias[0].clones.mac, 'devflow-fora');
  process.env.JP_FALSO_FORA = fora;
  t.after(() => { delete process.env.JP_FALSO_FORA; });
  await medicao.passosAgora('BETA');
  writeFileSync(fora, '');
  await assert.rejects(medicao.passosAgora('BETA'), (e) => e.tipo === 'fora');
  assert.deepEqual(medicao.estado('BETA').sincronia, { lidaEm: lida.lidaEm, lendo: false, motivo: 'o Dev-flow não respondeu' }, 'a conferência das Ações também marca');
  assert.equal(medicao.estado('FRONTEND').sincronia.motivo, null, 'só a raia lida');
  await assert.rejects(medicao.rodar('FRONTEND', 'mac', 'eventos', { pr: 1 }), (e) => e.tipo === 'fora');
  assert.equal(medicao.estado('FRONTEND').sincronia.motivo, 'o Dev-flow não respondeu', 'o events fora também');
  await medir('FRONTEND');
  assert.equal(medicao.estado('FRONTEND').sincronia.motivo, 'o Dev-flow não respondeu', 'a Fila fora');
  rmSync(fora);
  await medicao.rodar('FRONTEND', 'mac', 'eventos', { pr: 1 });
  assert.equal(medicao.estado('FRONTEND').sincronia.motivo, 'o Dev-flow não respondeu', 'o events de volta limpa o fora; a Fila que falhou segue');
  await medicao.passosAgora('BETA');
  assert.deepEqual(medicao.estado('BETA').sincronia, lida, 'de volta');
  await medir('FRONTEND');
  assert.equal(medicao.estado('FRONTEND').sincronia.motivo, null);
});

test('o jp falso com JP_FALSO_FORMATO=1: "formato novo do plugin", e a leitura anterior fica', async (t) => {
  const { medicao, medir, raiasDaApi } = montar(t);
  await medir('BETA');
  botao(t, 'JP_FALSO_FORMATO');
  await medir('BETA');
  const beta = raiasDaApi()[0];
  assert.equal(beta.erro.tipo, 'formato');
  assert.equal(beta.leitura.grupos.revisar.length, 14);
  assert.equal(estadoDaRaia(beta, medicao.logins(), MAQUINAS, Date.now()).caso, 'FORMATO NOVO DO PLUGIN');
});

test('o jp falso (PR 9): o registro local no clone, os descartes e o pedido de conferir a Espera', async (t) => {
  const { medicao, medir, raias } = montar(t);
  await medir();
  const clone = raias[0].clones.mac;
  const registros = async () => registrosDaSaida(await medicao.rodar('BETA', 'mac', 'registros'));
  assert.deepEqual(await registros(), []);
  mkdirSync(join(clone, '.jp-falso', 'registros'), { recursive: true });
  writeFileSync(join(clone, '.jp-falso', 'registros', 'esteira-hml.json'),
    JSON.stringify({ chave: 'esteira-hml', tipo: 'train', alvo: 'hml', at: '2026-12-10T12:00:00Z', devflow_id: null, rascunho_pronto: false }));
  assert.deepEqual((await registros()).map((r) => r.chave), ['esteira-hml']);
  assert.match(await medicao.rodar('BETA', 'mac', 'descartar_registro', { chave: 'esteira-hml' }), /discarded: esteira-hml/);
  assert.deepEqual(await registros(), []);
  await medicao.rodar('BETA', 'mac', 'descartar_rascunho', { pr: 525 });
  await medicao.rodar('BETA', 'mac', 'descartar_passo', { id: 'falso-train-beta' });
  await medir('BETA');
  const beta = medicao.estado('BETA');
  assert.deepEqual(beta.rascunhos.map((r) => r.pr), [1164, 797]);
  assert.deepEqual(beta.passos.map((p) => p.id), ['falso-review-1163', 'falso-review-1175']);
  // events <pr>: os eventos que o teste escreve em .jp-falso/eventos.json, só os do PR pedido.
  assert.deepEqual(JSON.parse(await medicao.rodar('BETA', 'mac', 'eventos', { pr: 1163 })).events, []);
  writeFileSync(join(clone, '.jp-falso', 'eventos.json'), JSON.stringify([{ pr: 1163, type: 'approved', at: '2026-12-11T16:34:16Z', actor: 'eu' }, { pr: 9, type: 'review', at: '2026-12-11T16:00:00Z' }]));
  assert.deepEqual(JSON.parse(await medicao.rodar('BETA', 'mac', 'eventos', { pr: 1163 })).events.map((e) => e.type), ['approved']);
  // O whoami (a Ação de login): o arquivo de JP_FALSO_SEM_LOGIN é o login vencido da máquina; sem ele, o login vale.
  const semLogin = join(clone, '.jp-falso', 'sem-login');
  process.env.JP_FALSO_SEM_LOGIN = semLogin;
  t.after(() => { delete process.env.JP_FALSO_SEM_LOGIN; });
  assert.equal((await medicao.loginAgora('BETA', 'mac')).estado, 'ok');
  writeFileSync(semLogin, '');
  assert.equal((await medicao.loginAgora('BETA', 'mac')).estado, 'vencido');
  assert.equal(medicao.logins().mac.estado, 'vencido', 'guardado para a Escolha');
  rmSync(semLogin);
  assert.equal((await medicao.loginAgora('BETA', 'mac')).estado, 'ok');
  const { checkPrompt, batchCheckPrompt } = await import(join(JP, 'skills', 'flow', 'scripts', 'flow-actions.mjs'));
  assert.equal(checkPrompt({ prod: 1170, hml: 1171 }), '/jp:flow check-wait --pr 1170');
  assert.match(batchCheckPrompt([{ prod: 1 }, { prod: 2 }]), /--pr 1, --pr 2/);
});

test('o jp falso: o plano da Train de Staging, com o Pipeline que falhou na Change em curso', async (t) => {
  const { medicao } = montar(t);
  const plano = await medicao.train('BETA', 'staging');
  assert.deepEqual(plano.emCurso.map((p) => [p.prod, p.state]), [[1185, '5c']]);
  assert.deepEqual(plano.emCurso[0].pipeline.execucoes.map((e) => [e.workflow, e.conclusao]), [['staging-web', 'failure']]);
  assert.equal(plano.ordem.length, 12);
  assert.equal(plano.ordem.at(-1).encosta, true);
  assert.deepEqual(plano.espera.map((p) => p.prod).sort(), [1019, 1168, 1170, 542, 955].sort());
  assert.deepEqual(plano.subiram, []);
});

test('o jp falso (#124): validar e reprovar gravam o evento com a nota pelo stdin; a recusa sai com 1 e o Dev-flow fora com 3', async (t) => {
  const { medicao, medir, raias } = montar(t);
  await medir();
  const clone = raias[0].clones.mac;
  const motivo = `o rateio zera a loja 12; "aspas" 'simples' $(touch ${clone}/invadiu) \`touch ${clone}/invadiu\``;
  assert.match(await medicao.rodar('BETA', 'mac', 'reprovar', { pr: 1120, nota: motivo }), /written: yes/);
  await medicao.rodar('BETA', 'mac', 'validar', { pr: 1121, nota: 'conferido em Staging' });
  const gravados = JSON.parse(readFileSync(join(clone, '.jp-falso', 'eventos.json'), 'utf8'));
  assert.deepEqual(gravados.map((e) => [e.pr, e.type, e.note]), [[1120, 'rejected', motivo], [1121, 'validated', 'conferido em Staging']]);
  assert.equal(existsSync(join(clone, 'invadiu')), false, 'a nota não passou pelo shell');
  assert.match(await medicao.rodar('BETA', 'mac', 'eventos', { pr: 1120 }), /"type":"rejected"/, 'o events <pr> mostra o evento');

  const recusaSem = await medicao.rodar('BETA', 'mac', 'reprovar', { pr: 1120, nota: '' }).catch((e) => e);
  assert.deepEqual([recusaSem.tipo, recusaSem.message], ['recusa', 'the reason is required: it goes in the event\'s `note`']);

  process.env.JP_FALSO_RECUSA = '1';
  const recusa = await medicao.rodar('BETA', 'mac', 'validar', { pr: 1120, nota: 'x' }).catch((e) => e);
  delete process.env.JP_FALSO_RECUSA;
  assert.deepEqual([recusa.tipo, recusa.message], ['recusa', 'the Change is at 5c: the Staging Pipeline is running; validate after it finishes']);

  botao(t, 'JP_FALSO_FORA');
  const fora = await medicao.rodar('BETA', 'mac', 'reprovar', { pr: 1120, nota: 'x' }).catch((e) => e);
  assert.equal(fora.tipo, 'fora');
  assert.equal(JSON.parse(readFileSync(join(clone, '.jp-falso', 'eventos.json'), 'utf8')).length, 2, 'recusa e fora não gravam nada');
});
