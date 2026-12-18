// test/mesa-plugin.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  pipelineDaFicha, planoDaTrain,
  TEMPOS, candidatosDoInstalled, erroDoPlugin, escolherPlugin, leituraDaFila, loginDaSaida, nomesDaSaida, passosDaSaida,
  eventosDaSaida, motivosDoRelatorio, rascunhosDaSaida, registrosDaSaida, relatoriosDaSaida, repoDaUrl, scriptDaMesa, scriptDosNomes, versaoServe,
} from '../src/mesa-plugin.js';
import { aspas } from '../src/remoto.js';

/** Uma linha da Fila no formato do jp 0.49.2 (os campos e os tipos são os da saída real). */
const linha = (o = {}) => ({
  branch: 'fix/x', titulo: 'fix(x): y', hml: 1015, prod: 1016, review: 1015, base_review: 'staging', autor: 'igor', state: '4a',
  label: 'aguardando o review do revisor', comando: 'pr-review', acao: 'review', rotulo: '1ª rodada', rodadas: 0,
  vez: { papel: 'maintainer', sua: true, texto: 'the Turn is yours' }, desde: '2026-12-07T19:34:38Z', parada: '2d',
  urls: { hml: 'https://github.com/o/r/pull/1015', prod: 'https://github.com/o/r/pull/1016' }, migracao_manual: false,
  alerta: false, origem: 'open', conjunto: null, espera: { em_espera: false, segura: 0, raizes: [] }, em_preparo: false,
  ...o,
});
const fila = (mesa, o = {}) => JSON.stringify({
  viewer: 'eu', repo: null, now: '2026-12-10T18:28:22Z', total: 9, souRevisor: true, urlRepo: 'https://github.com/onebeatco/jaguar-beta',
  topologia: { ambiente_unico: false }, mesa, avisos: [], github: { partial: false }, ...o,
});

test('versaoServe: da 0.49.0 em diante, comparando número a número', () => {
  assert.equal(versaoServe('0.49.2'), true);
  assert.equal(versaoServe('0.49.0'), true);
  assert.equal(versaoServe('0.50.0'), true);
  assert.equal(versaoServe('1.0.0'), true);
  assert.equal(versaoServe('0.48.3'), false);
  assert.equal(versaoServe('0.9.0'), false);
  assert.equal(versaoServe(undefined), false);
});

test('o plugin: as entradas do installed_plugins.json, o nome de cada plugin.json e a escolha do jp', () => {
  const installed = JSON.stringify({
    version: 2,
    plugins: {
      'jaguar-plus@onebeat': [{ installPath: '/u/.claude/plugins/cache/onebeat/jaguar-plus/0.49.2', version: '0.49.2' }],
      'outro@x': [{ installPath: '/u/.claude/plugins/cache/x/outro/1.0.0', version: '1.0.0' }, { installPath: 'relativo', version: '1' }],
    },
  });
  const candidatos = candidatosDoInstalled(installed);
  assert.deepEqual(candidatos.map((c) => c.installPath), ['/u/.claude/plugins/cache/onebeat/jaguar-plus/0.49.2', '/u/.claude/plugins/cache/x/outro/1.0.0']);
  assert.deepEqual(candidatosDoInstalled('{'), []);
  assert.deepEqual(candidatosDoInstalled('{"plugins": 3}'), []);
  const nomes = new Map([
    ['/u/.claude/plugins/cache/onebeat/jaguar-plus/0.49.2', { name: 'jp', version: '0.49.2' }],
    ['/u/.claude/plugins/cache/x/outro/1.0.0', { name: 'outro', version: '1.0.0' }],
  ]);
  assert.deepEqual(escolherPlugin(candidatos, nomes), { installPath: '/u/.claude/plugins/cache/onebeat/jaguar-plus/0.49.2', versao: '0.49.2' });
  assert.equal(escolherPlugin(candidatos, new Map()), null);
});

test('scriptDosNomes roda no sh e nomesDaSaida lê um plugin.json por caminho', (t) => {
  const pasta = mkdtempSync(join(tmpdir(), 'jp-nomes-'));
  t.after(() => rmSync(pasta, { recursive: true, force: true }));
  mkdirSync(join(pasta, 'a', '.claude-plugin'), { recursive: true });
  writeFileSync(join(pasta, 'a', '.claude-plugin', 'plugin.json'), JSON.stringify({ name: 'jp', version: '0.49.2', description: 'x\ny' }, null, 2));
  const saida = execFileSync('/bin/sh', ['-c', scriptDosNomes([join(pasta, 'a'), join(pasta, 'b')], aspas)], { encoding: 'utf8' });
  const nomes = nomesDaSaida(saida);
  assert.deepEqual(nomes.get(join(pasta, 'a')), { name: 'jp', version: '0.49.2' });
  assert.equal(nomes.has(join(pasta, 'b')), false, 'sem plugin.json, fica de fora');
});

test('scriptDaMesa: cd no clone, as duas variáveis do plugin entre aspas e, na VPS, o nvm antes', () => {
  const mac = scriptDaMesa('fila', { clone: "/u/dev/jaguar-beta", plugin: '/u/.claude/plugins/jp' });
  assert.equal(mac, "cd '/u/dev/jaguar-beta' && export CLAUDE_PROJECT_DIR='/u/dev/jaguar-beta' CLAUDE_PLUGIN_ROOT='/u/.claude/plugins/jp' || exit $?; f=$(mktemp) || exit 1; node \"$CLAUDE_PLUGIN_ROOT/skills/flow/scripts/flow-queue.mjs\" --summary >\"$f\"; s=$?; cat \"$f\"; rm -f \"$f\"; exit $s");
  const vps = scriptDaMesa('rascunhos', { clone: '/home/dev/projects/jaguar-beta', plugin: '/home/dev/.claude/plugins/jp', vps: true });
  assert.ok(vps.startsWith('[ -s "$HOME/.nvm/nvm.sh" ] && . "$HOME/.nvm/nvm.sh" >/dev/null 2>&1; cd '), vps);
  assert.match(vps, /rascunho\.sh" list --json >"\$f"; /);
  assert.match(scriptDaMesa('ficha', { clone: '/c', plugin: '/p', pr: 1170 }), /FLOW_SEM_FETCH=\$\(.+ && echo 1\) bash "\$CLAUDE_PLUGIN_ROOT\/skills\/flow\/scripts\/flow\.sh" --json --pr 1170 >"\$f"; /);
  assert.match(scriptDaMesa('login', { plugin: '/p' }), /^cd "\$HOME" && export CLAUDE_PLUGIN_ROOT='\/p' && echo "host \$\(hostname\)"; /);
  assert.throws(() => scriptDaMesa('ficha', { clone: '/c', plugin: '/p', pr: '1; rm' }), /número do PR/);
  assert.throws(() => scriptDaMesa('fila', { clone: '/c/../etc', plugin: '/p' }), /caminho inválido/);
  assert.equal(TEMPOS.fila, 300_000);
  assert.equal(TEMPOS.ficha, 60_000);
});

test('leituraDaFila: os quatro grupos pelo nome dos campos, a Validação só com o estado 6 e o alerta na caixa da ação', () => {
  const texto = fila({
    revisar: [linha({ prod: 1016 }), linha({ prod: 1050, hml: 1049, campoNovo: 1 })],
    publicarHml: [linha({ prod: 1170, state: '5', acao: 'release_staging', espera: { em_espera: true, segura: 0, raizes: [{ repo: 'o/p', numero: 3649 }] } })],
    publicarProd: [linha({ prod: 990, state: '6b', acao: 'release_production', conjunto: { membros: 2 } })],
    comAutores: [linha({ prod: 1120, state: '6' }), linha({ prod: 1121, state: '6a' }), linha({ prod: 1122, state: '4' })],
    alerta: [linha({ prod: 1300, alerta: true, acao: 'release_staging' }), linha({ prod: 1301, alerta: true, acao: 'review' })],
  });
  const leitura = leituraDaFila(texto, 1000);
  assert.equal(leitura.em, 1000);
  assert.equal(leitura.github, 'onebeatco/jaguar-beta');
  assert.equal(leitura.souRevisor, true);
  assert.equal(leitura.ambienteUnico, false);
  assert.deepEqual(leitura.grupos.revisar.map((l) => l.prod), [1016, 1050, 1301]);
  assert.deepEqual(leitura.grupos.publicarHml.map((l) => l.prod), [1170, 1300]);
  assert.deepEqual(leitura.grupos.validacao.map((l) => l.prod), [1120]);
  assert.deepEqual(leitura.grupos.publicarProd.map((l) => l.prod), [990]);
  assert.equal(leitura.grupos.revisar[1].campoNovo, undefined, 'só os campos que a Mesa lê');
  assert.deepEqual(leitura.grupos.publicarProd[0].conjunto, { membros: 2 });
  assert.equal(leitura.grupos.revisar[2].alerta, true);
  assert.deepEqual(leitura.grupos.publicarHml[0].espera.raizes, [{ repo: 'o/p', numero: 3649 }]);
});

test('leituraDaFila: campo que falta vira null; sem `mesa` (ou JSON quebrado) é "formato novo"', () => {
  const { grupos } = leituraDaFila(fila({ revisar: [{ prod: 7 }], publicarHml: [], publicarProd: [], comAutores: [] }), 1);
  assert.equal(grupos.revisar[0].titulo, null);
  assert.equal(grupos.revisar[0].vez, false);
  assert.deepEqual(grupos.alerta, undefined);
  for (const ruim of [fila(undefined), '⚠ aviso\n{}', '[]']) {
    const erro = (() => { try { leituraDaFila(ruim, 1); } catch (e) { return e; } return null; })();
    assert.equal(erro?.tipo, 'formato', ruim.slice(0, 20));
  }
  const semRevisor = leituraDaFila(fila({ revisar: [], publicarHml: [], publicarProd: [], comAutores: [] }, { souRevisor: false, urlRepo: 'x' }), 1);
  assert.equal(semRevisor.souRevisor, false);
  assert.equal(semRevisor.github, null);
});

test('as listas das Sessões de passo e dos rascunhos', () => {
  const passos = JSON.stringify({
    now: '2026-12-10T18:28:28Z',
    sessions: [
      { id: 'a', repo: 'onebeatco/jaguar-beta', step: 'review', pr: 1175, environment: null, login: 'batista', machine: 'vps-dev', since: '2026-12-10T18:00:00Z', heartbeat_at: 'x', draft_ready: false },
      { id: 'b', repo: 'onebeatco/jaguar-beta', step: 'train', pr: null, environment: 'staging', login: 'eu', machine: 'MacBook-Pro.local', since: '2026-12-10T17:00:00Z', draft_ready: false, without_heartbeat: { minutes: 298 } },
      { id: 'c', repo: 'onebeatco/outro', step: 'review', pr: 1, machine: 'x' },
    ],
  });
  assert.deepEqual(passosDaSaida(passos, 'onebeatco/jaguar-beta'), [
    { id: 'a', passo: 'review', pr: 1175, ambiente: null, login: 'batista', host: 'vps-dev', desde: '2026-12-10T18:00:00Z', sinal: 'x', semSinal: false, rascunhoPronto: false },
    { id: 'b', passo: 'train', pr: null, ambiente: 'staging', login: 'eu', host: 'MacBook-Pro.local', desde: '2026-12-10T17:00:00Z', sinal: null, semSinal: true, rascunhoPronto: false },
  ]);
  assert.deepEqual(passosDaSaida(passos, null), [], 'sem o repositório (antes da primeira Fila), nenhuma');
  assert.throws(() => passosDaSaida('nada', 'x'), (e) => e.tipo === 'formato');
  const rascunhos = '[{"pr":525,"veredito":"review","achados":1,"at":"2026-10-13T19:08:23Z","velho":false},{"pr":"x"}]';
  assert.deepEqual(rascunhosDaSaida(rascunhos), [{ pr: 525, veredito: 'review', achados: 1, em: '2026-10-13T19:08:23Z' }]);
  assert.deepEqual(rascunhosDaSaida('{}'), []);
});

test('loginDaSaida: válido, vencido, Dev-flow fora e sem node', () => {
  const ok = 'host vps-dev\nyou    : @eu\nmaintainer: onebeatco/jaguar-beta, onebeatco/jaguar-plus\nsession: valid until 2026-12-13T13:30:16Z\nsaida 0\n';
  assert.deepEqual(loginDaSaida(ok), { host: 'vps-dev', estado: 'ok', login: 'eu', validoAte: '2026-12-13T13:30:16Z' });
  const vencido = 'host vps-dev\n🛑 sessão vencida: rode `devflow login`\n   To log in to this Dev-flow\nsaida 1\n';
  assert.deepEqual(loginDaSaida(vencido), { host: 'vps-dev', estado: 'vencido', login: null, validoAte: null });
  assert.equal(loginDaSaida('host h\nnão respondeu\nsaida 3\n').estado, 'fora');
  assert.equal(loginDaSaida('host h\nbash: node: command not found\nsaida 127\n').estado, 'sem-node');
  assert.equal(loginDaSaida('host h\nsaida 2\n').estado, 'falha');
  assert.equal(loginDaSaida('lixo').estado, 'falha');
});

test('erroDoPlugin: o código do cliente diz o que houve', () => {
  const erro = (codigo, stderr, message = 'x') => Object.assign(new Error(message), { codigo, stderr });
  assert.deepEqual(erroDoPlugin(erro(3, '🛑 o Dev-flow não respondeu\n')), { tipo: 'fora', texto: 'o Dev-flow não respondeu' });
  assert.deepEqual(erroDoPlugin(erro(1, 'recusado: x\nrode `devflow login`\n')), { tipo: 'login', texto: 'o Dev-flow pediu login' });
  assert.deepEqual(erroDoPlugin(erro(1, 'linha 1\nsem acesso ao repositório\n')), { tipo: 'recusa', texto: 'sem acesso ao repositório' });
  assert.deepEqual(erroDoPlugin(erro(127, 'node: not found')), { tipo: 'sem-node', texto: 'o node não foi encontrado' });
  assert.deepEqual(erroDoPlugin(Object.assign(new Error('y'), { tipo: 'formato' })), { tipo: 'formato', texto: 'a resposta veio num formato que a Mesa não conhece' });
  assert.deepEqual(erroDoPlugin(erro(null, '', 'demorou demais para responder')), { tipo: 'falha', texto: 'demorou demais para responder' });
});

test('repoDaUrl: só github.com/<dono>/<nome>', () => {
  assert.equal(repoDaUrl('https://github.com/onebeatco/jaguar-beta'), 'onebeatco/jaguar-beta');
  assert.equal(repoDaUrl('https://github.com/onebeatco/jaguar-beta.git'), 'onebeatco/jaguar-beta');
  assert.equal(repoDaUrl('https://exemplo.com/a/b'), null);
  assert.equal(repoDaUrl(null), null);
});

test('scriptDaMesa: a resposta passa de 64 KB inteira, mesmo com o plugin saindo por process.exit', async (t) => {
  const { mkdtempSync, mkdirSync, writeFileSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { createRunner } = await import('../src/carga-rotas.js');
  const pasta = mkdtempSync(join(tmpdir(), 'mesa-64kb-'));
  t.after(() => rmSync(pasta, { recursive: true, force: true }));
  const scripts = join(pasta, 'jp', 'skills', 'flow', 'scripts');
  mkdirSync(scripts, { recursive: true });
  mkdirSync(join(pasta, 'clone'));
  // O flow-queue do jp escreve a Fila e sai por process.exit: num pipe, o node corta o que passa de 64 KB.
  writeFileSync(join(scripts, 'flow-queue.mjs'), "process.stdout.write(JSON.stringify({ mesa: {}, pad: 'x'.repeat(200000) })); process.exit(0);\n");
  const run = createRunner({ controlDir: join(pasta, 'ssh') });
  const saida = await run({ id: 'mac', tipo: 'mac' }, scriptDaMesa('fila', { clone: join(pasta, 'clone'), plugin: join(pasta, 'jp') }), { timeout: 30_000 });
  assert.equal(JSON.parse(saida).pad.length, 200000);
});

test('scriptDaMesa: o registro local e os três descartes, com o número, a chave e o id validados', () => {
  const onde = { clone: '/c', plugin: '/p' };
  assert.match(scriptDaMesa('registros', { ...onde, vps: true }), /^\[ -s "\$HOME\/\.nvm\/nvm\.sh" \] && \. "\$HOME\/\.nvm\/nvm\.sh".*bash "\$CLAUDE_PLUGIN_ROOT\/skills\/flow\/scripts\/session\.sh" list --json >"\$f"; /);
  assert.match(scriptDaMesa('descartar_rascunho', { ...onde, pr: 1163 }), /bash "\$CLAUDE_PLUGIN_ROOT\/skills\/pr-review\/scripts\/rascunho\.sh" discard 1163 >"\$f"; /);
  assert.match(scriptDaMesa('descartar_registro', { ...onde, chave: 'esteira-hml' }), /session\.sh" discard esteira-hml >"\$f"; /);
  assert.match(scriptDaMesa('descartar_registro', { ...onde, chave: 'review-1175' }), /session\.sh" discard review-1175 >/);
  assert.match(scriptDaMesa('descartar_passo', { ...onde, id: 'abc-123_x' }), /devflow\.sh" step-session discard abc-123_x >"\$f"; /);
  assert.throws(() => scriptDaMesa('descartar_rascunho', { ...onde, pr: '1; rm' }), /número do PR/);
  for (const chave of ['review-0', 'esteira-x', 'review-1;x', '', undefined]) {
    assert.throws(() => scriptDaMesa('descartar_registro', { ...onde, chave }), /chave inválida/, String(chave));
  }
  for (const id of ['a b', 'a;b', '$x', 'x'.repeat(81), undefined]) {
    assert.throws(() => scriptDaMesa('descartar_passo', { ...onde, id }), /id inválido/, String(id));
  }
  assert.equal(TEMPOS.registros, 30_000);
});

test('registrosDaSaida: as chaves do session.sh list --json; o resto fica de fora', () => {
  const saida = JSON.stringify([
    { chave: 'review-1175', tipo: 'review', alvo: 1175, titulo: 'Review #1175', at: '2026-12-10T18:00:00Z', devflow_id: 'x', rascunho_pronto: false },
    { chave: 'esteira-hml', tipo: 'train', alvo: 'hml', at: '2026-12-10T17:00:00Z', devflow_id: null, rascunho_pronto: null },
    { chave: 'outra-coisa', tipo: 'x' },
    null,
  ]);
  assert.deepEqual(registrosDaSaida(saida), [
    { chave: 'review-1175', tipo: 'review', alvo: 1175, em: '2026-12-10T18:00:00Z', devflowId: 'x', rascunhoPronto: false },
    { chave: 'esteira-hml', tipo: 'train', alvo: 'hml', em: '2026-12-10T17:00:00Z', devflowId: null, rascunhoPronto: false },
  ]);
  assert.throws(() => registrosDaSaida('{}'), (e) => e.tipo === 'formato');
  assert.throws(() => registrosDaSaida('nada'), (e) => e.tipo === 'formato');
});

test('motivosDoRelatorio: o Veredito, os ### de Bloqueadores, Achados e Ressalvas e o que pede o Revisor (Desvio 16)', () => {
  const relatorio = [
    '# `pr-review` — PR #797', '- **Veredito:** review (1 achado a tratar, MEDIUM)', '## A rodada anterior', '### 1. já corrigido',
    '## Bloqueadores', '### 1. `src/a.ts:50` — override fica âmbar — MEDIUM', '## Ressalvas', '### 2. `b.ts` — totalCount — LOW',
    '**Para o Revisor decidir (não muda o veredito): as 4 colunas são da Ethos.**', '## Verificado e OK', '### tudo certo',
  ].join('\n');
  assert.deepEqual(motivosDoRelatorio(relatorio), {
    resumo: 'review (1 achado a tratar, MEDIUM)',
    motivos: [{ texto: 'src/a.ts:50 — override fica âmbar — MEDIUM', bloqueia: true }, { texto: 'b.ts — totalCount — LOW', bloqueia: false }],
    decidir: ['as 4 colunas são da Ethos.'],
  });
  assert.deepEqual(motivosDoRelatorio(null), { resumo: null, motivos: [], decidir: [] });
  const porPr = relatoriosDaSaida(`${JSON.stringify({ pr: 797, relatorio })}\nnão é json\n${JSON.stringify({ pr: 1, relatorio: null })}\n`);
  assert.deepEqual([...porPr.keys()], [797], 'linha torta e rascunho sem texto ficam de fora');
  assert.equal(porPr.get(797).relatorio, relatorio);
});

test('a Ficha e o plano da Train buscam o origin quando o fetch do clone passou de 1 min', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'mesa-fetch-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const git = (...a) => execFileSync('git', a, { cwd: dir, stdio: 'pipe' });
  git('init', '-q', '--bare', 'origem.git');
  git('clone', '-q', 'origem.git', 'clone');
  const clone = join(dir, 'clone');
  const fetchHead = join(clone, '.git', 'FETCH_HEAD');
  // O jp falso: a Ficha diz se o flow.sh vai buscar; o plano só responde.
  const plugin = join(dir, 'jp');
  mkdirSync(join(plugin, 'skills', 'flow', 'scripts'), { recursive: true });
  writeFileSync(join(plugin, 'skills', 'flow', 'scripts', 'flow.sh'), 'echo "sem_fetch=${FLOW_SEM_FETCH:-}"\n');
  writeFileSync(join(plugin, 'skills', 'flow', 'scripts', 'flow-train-collect.mjs'), 'console.log("plano")\n');
  const rodar = (chamada, extra) => execFileSync('/bin/sh', ['-c', scriptDaMesa(chamada, { clone, plugin, ...extra })], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const velho = () => utimesSync(fetchHead, new Date(Date.now() - 5 * 60_000), new Date(Date.now() - 5 * 60_000));

  assert.equal(rodar('ficha', { pr: 1 }).trim(), 'sem_fetch=', 'o clone nunca buscou: o flow.sh busca');
  assert.equal(rodar('train', { ambiente: 'staging' }).trim(), 'plano');
  assert.ok(Date.now() - statSync(fetchHead).mtimeMs < 60_000, 'o plano buscou antes de medir');
  assert.equal(rodar('ficha', { pr: 1 }).trim(), 'sem_fetch=1', 'o fetch de agora serve');
  velho();
  assert.equal(rodar('ficha', { pr: 1 }).trim(), 'sem_fetch=', 'o de 5 min não serve');
  rmSync(join(dir, 'origem.git'), { recursive: true });
  assert.equal(rodar('train', { ambiente: 'staging' }).trim(), 'plano', 'o fetch que falha não segura o plano');
});

test('a Train: o ambiente validado, o plano em formato novo recusado e o Pipeline só com endereço https', () => {
  const onde = { clone: '/m/beta', plugin: '/p/jp' };
  assert.match(scriptDaMesa('train', { ...onde, ambiente: 'production' }), /flow-train-collect\.mjs" plan --environment production --json >"\$f"/);
  for (const ambiente of [undefined, 'hml', 'staging; rm -rf ~']) assert.throws(() => scriptDaMesa('train', { ...onde, ambiente }), /ambiente inválido/);
  assert.throws(() => planoDaTrain('{"em_curso":[]}'), (e) => e.tipo === 'formato');
  assert.throws(() => planoDaTrain('não é json'), (e) => e.tipo === 'formato');
  assert.deepEqual(planoDaTrain('{"ordem":[{"prod":1,"encosta":true}]}').ordem[0],
    { prod: 1, hml: null, titulo: '', autor: '', state: null, desde: null, migracao: false, encosta: true, espera: false });
  const ficha = { obs: { prs: [{ number: 7, pipeline: { execucoes: [{ workflow: 'a', url: 'javascript:alert(1)' }] } }] } };
  assert.equal(pipelineDaFicha(ficha, 7).execucoes[0].url, null);
  assert.deepEqual(pipelineDaFicha(ficha, 8), { execucoes: [], avisos: [] });
});

test('train_rodando: o pgrep do run da Train, que não acha a si mesmo, com o ambiente validado', () => {
  const script = scriptDaMesa('train_rodando', { clone: '/m/beta', plugin: '/p/jp', ambiente: 'staging' });
  assert.match(script, /pgrep -f 'flow-train-collect\[\.\]mjs run \.\*--environment staging' >\/dev\/null && echo sim \|\| echo nao/);
  assert.throws(() => scriptDaMesa('train_rodando', { clone: '/m/beta', plugin: '/p/jp', ambiente: "x'; rm" }), /ambiente inválido/);
});

test('events <pr> (o cliente do Dev-flow, como os outros scripts): o comando e a leitura dos eventos', () => {
  const onde = { clone: '/m/jaguar-beta', plugin: '/p/jp' };
  assert.match(scriptDaMesa('eventos', { ...onde, pr: 1015 }), /devflow\.sh" events 1015 --json >"\$f"; /);
  assert.throws(() => scriptDaMesa('eventos', { ...onde, pr: '1; rm' }), /número do PR/);
  assert.equal(TEMPOS.eventos, 30_000);
  // O formato do `devflow events <pr> --json` de um PR real (jp 0.51.0, conferido em 11/12/2026).
  const saida = JSON.stringify({
    pr: { number: 1015 },
    events: [
      { id: 1, type: 'selfreview', at: '2026-12-11T16:25:06Z', actor: 'igor', origin: 'marked', marker: { type: 'selfreview' }, body: null },
      { id: 2, type: 'approved', at: '2026-12-11T16:34:16Z', actor: 'igor', origin: 'marked', marker: { type: 'approved', note: 'x' }, body: 'texto' },
      { id: 3, at: '2026-12-11T16:35:00Z' },
      { id: 4, type: 'review', at: 'ontem' },
    ],
  });
  assert.deepEqual(eventosDaSaida(saida), [
    { tipo: 'selfreview', em: Date.parse('2026-12-11T16:25:06Z'), autor: 'igor' },
    { tipo: 'approved', em: Date.parse('2026-12-11T16:34:16Z'), autor: 'igor' },
  ], 'o evento sem tipo ou sem data fica de fora');
  assert.throws(() => eventosDaSaida('{"pr":{}}'), (e) => e.tipo === 'formato');
});

test('scriptDaMesa: validar e reprovar (#124) rodam o script do jp com a nota pelo stdin, nunca no comando', () => {
  const onde = { clone: '/m/jaguar-beta', plugin: '/p/jp' };
  const validar = scriptDaMesa('validar', { ...onde, pr: 1120, nota: 'conferido' });
  assert.match(validar, /\{ NOTA=\$\(cat\); bash "\$CLAUDE_PLUGIN_ROOT\/skills\/flow\/scripts\/flow-validated\.sh" 1120 --note "\$NOTA"; \}/);
  const reprovar = scriptDaMesa('reprovar', { ...onde, pr: 1120, nota: "x'; rm -rf ~ $(id)" });
  assert.match(reprovar, /\{ NOTA=\$\(cat\); bash "\$CLAUDE_PLUGIN_ROOT\/scripts\/lib\/event\.sh" 1120 rejected --note "\$NOTA"; \}/);
  assert.doesNotMatch(reprovar, /rm -rf|conferido|\(id\)/, 'a nota não entra no texto do shell');
  assert.throws(() => scriptDaMesa('reprovar', { ...onde, pr: '1; ls' }), /número do PR inválido/);
  assert.throws(() => scriptDaMesa('validar', onde), /número do PR inválido/);
});
