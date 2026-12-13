// test/mesa-medicao.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createMedicao } from '../src/mesa-medicao.js';

const MIN = 60_000;
const PLUGIN = '/u/.claude/plugins/cache/onebeat/jaguar-plus/0.49.2';
const MAQUINAS = [{ id: 'mac', nome: 'Mac', tipo: 'mac' }, { id: 'vps-dev', nome: 'vps-dev', tipo: 'linux', ssh: 'vps-dev' }];
const RAIAS = [
  { id: 'BETA', nome: 'BETA', projeto: 'BETA', repositorio: '', clones: { mac: '/m/jaguar-beta', 'vps-dev': '/home/dev/projects/jaguar-beta' }, vigiado: true, auto: true, ordem: 1 },
  { id: 'HER · BETA', nome: 'HER · BETA', projeto: 'HER · BETA', repositorio: '', clones: { mac: '/m/hering-jaguar-beta' }, vigiado: false, auto: false, ordem: 2 },
];
const linha = (prod) => ({ hml: prod - 1, prod, review: prod - 1, titulo: `PR ${prod}`, autor: 'igor', acao: 'review', vez: { sua: true }, desde: '2026-12-08T10:00:00Z', parada: '2d', espera: { em_espera: false, segura: 0, raizes: [] } });
const fila = (mesa) => JSON.stringify({ souRevisor: true, urlRepo: 'https://github.com/onebeatco/jaguar-beta', topologia: {}, mesa: { alerta: [], revisar: [], publicarHml: [], publicarProd: [], comAutores: [], ...mesa } });

/** O runner falso: responde pelo que o script chama e guarda [máquina, chamada] de cada um. */
function falso(respostas = {}) {
  const chamadas = [];
  const run = async (maquina, script) => {
    const qual = [['installed_plugins.json', 'plugins'], ['.claude-plugin/plugin.json', 'nomes'], ['flow-queue', 'fila'],
      ['step-session', 'passos'], ['rascunho.sh', 'rascunhos'], ['flow/rascunhos', 'relatorios'], ['session.sh', 'registros'], ['whoami', 'login'], ['devflow.sh" reread ', 'reler'], ['flow-train-collect.mjs" plan', 'train'], ['flow.sh" --json', 'ficha']].find(([trecho]) => script.includes(trecho))[1];
    chamadas.push([maquina.id, qual]);
    const resposta = respostas[qual]?.(maquina);
    if (resposta instanceof Error) throw resposta;
    if (resposta !== undefined) return resposta;
    return {
      plugins: JSON.stringify({ plugins: { 'jaguar-plus@onebeat': [{ installPath: PLUGIN, version: '0.49.2' }] } }),
      nomes: `== ${PLUGIN}\n{"name":"jp","version":"0.49.2"}\n`,
      fila: fila({ revisar: [linha(1016)] }),
      passos: JSON.stringify({ sessions: [
        { id: 'p1', step: 'review', pr: 1015, repo: 'onebeatco/jaguar-beta', login: 'batista', machine: 'vps-dev-host', since: '2026-12-10T12:48:00Z' },
        { id: 'p2', step: 'train', environment: 'staging', repo: 'onebeatco/jaguar-beta', login: 'outro', machine: 'notebook-do-outro', since: '2026-12-10T12:00:00Z' },
      ] }),
      rascunhos: JSON.stringify([{ pr: 1015, veredito: 'aprovado', achados: 1, at: '2026-12-10T10:00:00Z' }]),
      relatorios: `${JSON.stringify({ pr: 1015, relatorio: '- **Veredito:** aprovado (1 LOW)\n## Ressalvas\n### 1. `a.ts` — LOW' })}\n`,
      registros: JSON.stringify(maquina.id === 'mac' ? [{ chave: 'review-1015', tipo: 'review', alvo: 1015, at: '2026-12-10T12:48:00Z' }] : []),
      login: `host ${maquina.id}-host\nyou    : @eu\nsession: valid until 2026-12-11T00:00:00Z\nsaida 0\n`,
    }[qual];
  };
  return { run, chamadas, de: (qual) => chamadas.filter(([, q]) => q === qual) };
}

function montar(t, o = {}) {
  const dir = o.dir ?? mkdtempSync(join(tmpdir(), 'mesa-'));
  if (!o.dir) t.after(() => rmSync(dir, { recursive: true, force: true }));
  const relogio = { agora: Date.UTC(2026, 11, 10, 13, 0) };
  const avisos = [];
  let mudou = 0;
  const runner = o.runner ?? falso(o.respostas);
  const mesa = createMedicao({
    raias: () => o.raias ?? RAIAS,
    maquinas: () => MAQUINAS,
    run: runner.run,
    pastaExiste: o.pastaExiste ?? (async () => true),
    dir,
    agora: () => relogio.agora,
    jpDir: o.jpDir ?? null,
    onChange: () => { mudou += 1; },
    onAviso: (a) => avisos.push(a),
    onError: () => {},
  });
  return { mesa, dir, relogio, avisos, runner, mudou: () => mudou };
}

test('uma medição: a Fila no Mac, Sessões de passo e rascunhos em cada máquina com o clone, o login, e o arquivo', async (t) => {
  const { mesa, dir, runner, mudou } = montar(t);
  mesa.pedir('HER · BETA');
  await mesa.ocioso();
  assert.ok(existsSync(join(dir, `${encodeURIComponent('HER · BETA')}.json`)), 'o id com espaço e · vira nome de arquivo');
  mesa.pedir('BETA');
  await mesa.ocioso();
  const beta = mesa.estado('BETA');
  assert.equal(beta.leitura.grupos.revisar[0].prod, 1016);
  assert.equal(beta.leitura.versao, '0.49.2');
  assert.equal(beta.leitura.github, 'onebeatco/jaguar-beta');
  assert.deepEqual(beta.passos.map((p) => [p.id, p.maquina]), [['p1', 'vps-dev'], ['p2', 'notebook-do-outro']],
    'uma leitura só, no Mac; o hostname vira a máquina do painel pelo login, e o de fora fica com o host');
  assert.deepEqual(runner.de('passos').map(([m]) => m), ['mac', 'mac'], 'as Sessões de passo só no Mac (uma por raia)');
  assert.deepEqual(beta.rascunhos.map((r) => [r.pr, r.maquina]), [[1015, 'mac'], [1015, 'vps-dev']]);
  assert.deepEqual([beta.rascunhos[0].resumo, beta.rascunhos[0].motivos], ['aprovado (1 LOW)', [{ texto: 'a.ts — LOW', bloqueia: false }]],
    'os motivos do relatório vêm junto, só onde há rascunho');
  assert.deepEqual(beta.registros.map((r) => [r.chave, r.maquina]), [['review-1015', 'mac']], 'o registro local de cada máquina');
  assert.deepEqual([beta.erro, beta.medindo, beta.naFila, beta.semClone], [null, null, false, []]);
  assert.deepEqual(runner.de('fila').map(([m]) => m), ['mac', 'mac'], 'a Fila só no Mac');
  assert.deepEqual(mesa.logins().mac, { estado: 'ok', login: 'eu', validoAte: '2026-12-11T00:00:00Z', host: 'mac-host', em: Date.UTC(2026, 11, 10, 13, 0) });
  assert.deepEqual(mesa.plugin(), { versao: '0.49.2', serve: true });
  assert.equal(runner.de('plugins').filter(([m]) => m === 'mac').length, 1, 'o plugin é procurado uma vez');
  assert.ok(mudou() >= 2);
  assert.deepEqual(mesa.resumo(), { versao: mudou(), suaVez: 2 }, 'o carimbo do snapshot (um rascunho pronto em cada raia)');
});

test('a Change parada no Pipeline é relida no Dev-flow antes da Fila, no máximo a cada 20 min', async (t) => {
  const parada = { ...linha(1016), state: '5c', acao: 'follow_staging', desde: '2026-12-10T12:00:00Z' };
  const recente = { ...linha(1020), state: '5c', acao: 'follow_staging', desde: '2026-12-10T12:55:00Z' };
  const { mesa, relogio, runner } = montar(t, { respostas: { fila: () => fila({ publicarHml: [parada, recente] }), reler: () => 'ok' } });
  const medir = async () => {
    mesa.pedir('BETA');
    await mesa.ocioso();
  };
  await medir();
  assert.equal(runner.de('reler').length, 0, 'sem leitura anterior, nada a reler');
  await medir();
  assert.equal(runner.de('reler').length, 1, 'só a parada há mais de 15 min');
  assert.ok(runner.chamadas.findIndex(([, q]) => q === 'reler') < runner.chamadas.findLastIndex(([, q]) => q === 'fila'), 'antes da Fila');
  relogio.agora += 10 * 60_000;
  await medir();
  assert.equal(runner.de('reler').length, 2, 'a outra passou dos 15 min; a primeira espera os 20');
  relogio.agora += 20 * 60_000;
  await medir();
  assert.equal(runner.de('reler').length, 4);
});

test('a cancelada só conta como não publicada na releitura 15 min ou mais depois do cancelamento', async (t) => {
  const parada = { ...linha(1016), state: '5c', acao: 'follow_staging', desde: '2026-12-10T12:00:00Z' };
  const execucao = { workflow: 'staging-web', status: 'completed', conclusao: 'cancelled', fim: '2026-12-10T12:50:00Z' };
  const { mesa, relogio } = montar(t, { respostas: {
    fila: () => fila({ publicarHml: [parada] }),
    reler: () => 'ok',
    train: () => JSON.stringify({ ambiente: 'HML', em_curso: [parada], ordem: [], espera: [], motivo: null }),
    ficha: () => JSON.stringify({ state: {}, obs: { prs: [{ number: 1015, pipeline: { execucoes: [execucao] } }] } }),
  } });
  const relido = async () => {
    mesa.pedir('BETA');
    await mesa.ocioso();
    return (await mesa.train('BETA', 'staging')).emCurso[0].relido;
  };
  await relido();
  assert.equal(await relido(), false, 'relida 10 min depois: o Pipeline do push que cancelou ainda pode estar rodando');
  relogio.agora += 20 * 60_000;
  assert.equal(await relido(), true);
});

test('o mesmo repositório pedido de novo durante a medição não roda duas vezes', async (t) => {
  let solta;
  const segura = new Promise((r) => { solta = r; });
  const base = falso();
  const runner = { ...base, run: async (m, s, o) => { if (s.includes('flow-queue')) await segura; return base.run(m, s, o); } };
  const { mesa } = montar(t, { runner });
  mesa.pedir('BETA');
  await new Promise((r) => setTimeout(r, 10));
  assert.ok(mesa.estado('BETA').medindo, 'medindo');
  mesa.pedir('BETA');
  assert.equal(mesa.estado('BETA').naFila, false, 'não entra de novo na fila');
  solta();
  await mesa.ocioso();
  assert.equal(base.de('fila').length, 1);
  // O ↻ (tudo) durante uma medição só dos passos entra na fila e mede a Fila logo depois.
  let soltaPassos;
  const seguraPassos = new Promise((r) => { soltaPassos = r; });
  const base2 = falso();
  const runner2 = { ...base2, run: async (m, s, o) => { if (s.includes('step-session')) await seguraPassos; return base2.run(m, s, o); } };
  const { mesa: mesa2 } = montar(t, { runner: runner2 });
  mesa2.pedir('BETA', 'passos');
  await new Promise((r) => setTimeout(r, 10));
  mesa2.pedir('BETA', 'tudo');
  assert.equal(mesa2.estado('BETA').naFila, true, 'o tudo espera o passos acabar');
  soltaPassos();
  await mesa2.ocioso();
  assert.equal(base2.de('fila').length, 1);
});

test('formato novo e Dev-flow fora: o erro fica ao lado e a última leitura boa continua, também depois de reiniciar', async (t) => {
  const respostas = {};
  const { mesa, dir, relogio } = montar(t, { respostas });
  mesa.pedir('BETA');
  await mesa.ocioso();
  const boa = mesa.estado('BETA').leitura.em;
  relogio.agora += 8 * MIN;
  respostas.fila = () => JSON.stringify({ souRevisor: true });
  mesa.pedir('BETA');
  await mesa.ocioso();
  assert.deepEqual(mesa.estado('BETA').erro, {
    tipo: 'formato', texto: 'a resposta veio num formato que a Mesa não conhece', versao: '0.49.2', maquina: 'mac', em: relogio.agora,
  });
  assert.equal(mesa.estado('BETA').leitura.em, boa);
  respostas.fila = () => Object.assign(new Error('x'), { codigo: 3, stderr: 'Dev-flow indisponível\n' });
  mesa.pedir('BETA');
  await mesa.ocioso();
  assert.equal(mesa.estado('BETA').erro.tipo, 'fora');
  const depois = montar(t, { dir });
  assert.equal(depois.mesa.estado('BETA').leitura.em, boa, 'reinicia com a última leitura boa');
  assert.equal(depois.mesa.estado('BETA').erro, null);
});

test('Repositório vigiado: a primeira leitura não avisa; as que entraram avisam com as contagens; a seta acende', async (t) => {
  const respostas = {};
  const { mesa, avisos } = montar(t, { respostas });
  respostas.fila = () => fila({ revisar: [linha(1016)] });
  mesa.pedir('BETA');
  await mesa.ocioso();
  assert.deepEqual(avisos, []);
  respostas.fila = () => fila({ revisar: [linha(1164), linha(1176)], publicarHml: [linha(1016)] });
  mesa.pedir('BETA');
  await mesa.ocioso();
  assert.deepEqual(avisos, [{
    status: 'mesa', name: 'Mesa · BETA', project: 'BETA', raia: 'BETA', caixa: 'revisar', contagens: { revisar: 2, staging: 1 },
  }]);
  assert.deepEqual(mesa.estado('BETA').leitura.setas, [true, false, false]);
  mesa.pedir('HER · BETA');
  await mesa.ocioso();
  respostas.fila = () => fila({ revisar: [linha(1)] });
  mesa.pedir('HER · BETA');
  await mesa.ocioso();
  assert.equal(avisos.length, 1, 'raia sem a chave Repositório vigiado não avisa');
});

test('sem o clone: a vps-dev sem a pasta fica sem passos; o Mac sem a pasta fica sem Fila', async (t) => {
  const { mesa, runner } = montar(t, { pastaExiste: async (maquina) => maquina === 'mac' });
  mesa.pedir('BETA');
  await mesa.ocioso();
  assert.deepEqual(mesa.estado('BETA').semClone, [{ maquina: 'vps-dev', caminho: '/home/dev/projects/jaguar-beta' }]);
  assert.deepEqual(runner.de('passos').map(([m]) => m), ['mac']);
  const semMac = montar(t, { pastaExiste: async () => false });
  semMac.mesa.pedir('BETA');
  await semMac.mesa.ocioso();
  assert.deepEqual(semMac.mesa.estado('BETA').semClone.map((s) => s.maquina), ['mac', 'vps-dev']);
  assert.equal(semMac.runner.de('fila').length, 0);
  const semPasta = montar(t, { raias: [{ ...RAIAS[0], clones: { 'vps-dev': '/home/dev/projects/jaguar-beta' } }] });
  semPasta.mesa.pedir('BETA');
  await semPasta.mesa.ocioso();
  assert.deepEqual(semPasta.mesa.estado('BETA').semClone, [{ maquina: 'mac', caminho: null }]);
});

test('o plugin: sem o jp no Mac não há Fila; PAINEL_JP_DIR troca o do Mac sem ler a lista', async (t) => {
  const respostas = { plugins: () => '{"plugins":{}}' };
  const sem = montar(t, { respostas });
  sem.mesa.pedir('BETA');
  await sem.mesa.ocioso();
  assert.equal(sem.mesa.plugin(), null);
  assert.equal(sem.runner.de('fila').length, 0);
  assert.equal(sem.mesa.estado('BETA').erro.tipo, 'sem-plugin');
  delete respostas.plugins;
  sem.mesa.pedir('BETA');
  await sem.mesa.ocioso();
  assert.deepEqual(sem.mesa.plugin(), { versao: '0.49.2', serve: true }, 'a falta não fica guardada: o ↻ acha o jp instalado');
  assert.equal(sem.mesa.estado('BETA').erro, null);
  const falsoJp = montar(t, { jpDir: '/repo/test/fixtures/jp-falso', respostas: { nomes: () => '== /repo/test/fixtures/jp-falso\n{"name":"jp","version":"0.49.2-falso"}\n' } });
  falsoJp.mesa.pedir('BETA');
  await falsoJp.mesa.ocioso();
  assert.deepEqual(falsoJp.mesa.plugin(), { versao: '0.49.2-falso', serve: true });
  assert.deepEqual(falsoJp.runner.de('plugins').map(([m]) => m), ['vps-dev']);
});

test('o tique: Fila a cada 20 min e passos a cada 5 nas raias com Medição automática; velhas ao abrir', async (t) => {
  const { mesa, relogio, runner } = montar(t);
  mesa.tique();
  await mesa.ocioso();
  assert.equal(runner.de('fila').length, 1, 'só o BETA tem Medição automática');
  relogio.agora += 6 * MIN;
  mesa.tique();
  await mesa.ocioso();
  assert.equal(runner.de('fila').length, 1);
  assert.equal(runner.de('passos').length, 2, 'os passos de novo, lidos no Mac');
  relogio.agora += 15 * MIN;
  mesa.tique();
  await mesa.ocioso();
  assert.equal(runner.de('fila').length, 2);
  relogio.agora += 1 * MIN;
  mesa.pedirVelhas();
  await mesa.ocioso();
  assert.equal(runner.de('fila').length, 3, 'só o HER · BETA, nunca medido; o BETA tem 1 min');
});

test('sob pedido: os passos lidos agora e um script no clone de uma máquina', async (t) => {
  const { mesa, runner } = montar(t);
  mesa.pedir('BETA');
  await mesa.ocioso();
  const antes = runner.de('passos').length;
  assert.deepEqual((await mesa.passosAgora('BETA')).map((p) => p.maquina), ['vps-dev', 'notebook-do-outro']);
  assert.equal(runner.de('passos').length, antes + 1);
  const fora = montar(t, { respostas: { passos: () => Object.assign(new Error('fora'), { codigo: 3, stderr: '🛑 o Dev-flow não respondeu' }) } });
  fora.mesa.pedir('BETA');
  await fora.mesa.ocioso();
  await assert.rejects(fora.mesa.passosAgora('BETA'), (e) => e.tipo === 'fora');
  const visto = [];
  const base = falso();
  const roda = montar(t, { runner: { ...base, run: async (m, s, o) => (s.includes('discard') ? (visto.push([m.id, s]), 'ok') : base.run(m, s, o)) } });
  assert.equal(await roda.mesa.rodar('BETA', 'vps-dev', 'descartar_registro', { chave: 'esteira-hml' }), 'ok');
  assert.equal(visto.at(-1)[0], 'vps-dev');
  assert.match(visto.at(-1)[1], /cd '\/home\/dev\/projects\/jaguar-beta'.*session\.sh" discard esteira-hml/);
  await assert.rejects(roda.mesa.rodar('HER · BETA', 'vps-dev', 'registros'), (e) => e.tipo === 'sem-clone');
});
