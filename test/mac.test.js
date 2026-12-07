import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  AVISO_SEM_LOG_JOB, CHAT_SCRIPT, HOOK_EVENTS, HOOK_SCRIPT, PERMISSION_SCRIPT, gravarPlist, plistXml, variaveisDoLogJob, withPainelHooks,
  withoutPainelHooks,
} from '../scripts/mac.js';

const other = { hooks: [{ type: 'command', command: '/outro/hook' }] };

test('adiciona o hook em todos os eventos sem apagar os que já existem', () => {
  const before = { model: 'x', hooks: { Stop: [other] } };
  const after = withPainelHooks(before);
  assert.deepEqual(Object.keys(after.hooks).sort(), [...HOOK_EVENTS].sort());
  // Stop: o seu hook, o de evento e o do chat.
  assert.equal(after.hooks.Stop.length, 3);
  assert.equal(after.hooks.Stop[0], other);
  assert.equal(after.hooks.UserPromptSubmit.length, 1);
  assert.equal(after.model, 'x');
  assert.equal(before.hooks.Stop.length, 1, 'não altera o objeto original');
});

test('é idempotente', () => {
  const once = withPainelHooks({});
  assert.deepEqual(withPainelHooks(once), once);
});

test('PermissionRequest usa o hook de permissão com timeout longo e troca a versão antiga', () => {
  const old = { hooks: { PermissionRequest: [other, { hooks: [{ type: 'command', command: HOOK_SCRIPT, timeout: 3 }] }] } };
  const after = withPainelHooks(old);
  assert.equal(after.hooks.PermissionRequest.length, 2);
  assert.equal(after.hooks.PermissionRequest[1].hooks[0].command, PERMISSION_SCRIPT);
  assert.equal(after.hooks.PermissionRequest[1].hooks[0].timeout, 600);
});

test('remove só o hook do painel', () => {
  const installed = withPainelHooks({ hooks: { Stop: [other] } });
  const removed = withoutPainelHooks(installed);
  assert.deepEqual(removed.hooks, { Stop: [other] });
  assert.ok(!JSON.stringify(removed).includes(HOOK_SCRIPT));
});

test('o hook do chat vai em SessionStart e Stop, com asyncRewake e timeout longo, e sai na desinstalação', () => {
  const after = withPainelHooks({});
  ['SessionStart', 'Stop'].forEach((event) => {
    const chat = after.hooks[event].map((g) => g.hooks[0]).find((h) => h.command === CHAT_SCRIPT);
    assert.ok(chat, `${event} tem o hook do chat`);
    assert.equal(chat.asyncRewake, true);
    assert.ok(chat.timeout >= 3600);
  });
  assert.ok(!after.hooks.PreToolUse.some((g) => g.hooks[0].command === CHAT_SCRIPT));
  assert.ok(!JSON.stringify(withoutPainelHooks(after)).includes(CHAT_SCRIPT));
});

test('hooks do painel instalados de outra pasta (um worktree) são trocados, não duplicados', () => {
  const outraPasta = (script) => script.replace(/^.*\/hooks\//, '/outra/pasta/painel-claude/hooks/');
  const antigo = withPainelHooks({ hooks: { Stop: [other] } });
  const deOutraPasta = JSON.parse(JSON.stringify(antigo), (key, value) => (key === 'command' ? outraPasta(value) : value));
  const reinstalado = withPainelHooks(deOutraPasta);
  assert.deepEqual(reinstalado, antigo);
  assert.deepEqual(withoutPainelHooks(deOutraPasta).hooks, { Stop: [other] });
});

test('writeSettings mantém a permissão do settings.json, e o backup também', (t) => {
  const home = mkdtempSync(join(tmpdir(), 'painel-home-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const claudeDir = join(home, '.claude');
  mkdirSync(claudeDir);
  writeFileSync(join(claudeDir, 'settings.json'), '{"env":{"SEGREDO":"x"}}', { mode: 0o600 });
  const script = new URL('../scripts/mac.js', import.meta.url).href;
  execFileSync(process.execPath, ['--input-type=module', '-e', `(await import(${JSON.stringify(script)})).writeSettings({ a: 1 })`], {
    env: { ...process.env, HOME: home },
  });
  assert.equal(statSync(join(claudeDir, 'settings.json')).mode & 0o777, 0o600);
  const backup = readdirSync(claudeDir).find((name) => name.startsWith('settings.json.bak-painel-'));
  assert.equal(statSync(join(claudeDir, backup)).mode & 0o777, 0o600);
});

const PLIST = Object.freeze({ nodePath: '/opt/node', serverPath: '/u/painel/src/server.js', logDir: '/u/.config/painel-claude' });

test('plist: as variáveis do log-job vão em EnvironmentVariables, escapadas para o XML; sem elas, nada', () => {
  const xml = plistXml({ ...PLIST, ambiente: { LOG_JOB_URL: 'https://x.exemplo/?a=1&b=<2>', LOG_JOB_API_KEY: 'k"\'1' } });
  assert.match(xml, /<key>EnvironmentVariables<\/key>\n  <dict>\n    <key>LOG_JOB_URL<\/key><string>https:\/\/x\.exemplo\/\?a=1&amp;b=&lt;2&gt;<\/string>/);
  assert.match(xml, /<key>LOG_JOB_API_KEY<\/key><string>k&quot;&apos;1<\/string>/);
  assert.doesNotMatch(plistXml(PLIST), /EnvironmentVariables/);
  assert.doesNotMatch(plistXml({ ...PLIST, ambiente: {} }), /EnvironmentVariables/);
});

test('variaveisDoLogJob: do ambiente de quem instala, senão do env do settings.json; faltando uma, nenhuma vai', () => {
  const settings = { env: { LOG_JOB_URL: 'https://do-settings', LOG_JOB_API_KEY: 'chave-do-settings' } };
  assert.deepEqual(variaveisDoLogJob({ LOG_JOB_URL: 'https://do-ambiente' }, settings), {
    variaveis: { LOG_JOB_URL: 'https://do-ambiente', LOG_JOB_API_KEY: 'chave-do-settings' }, faltando: [],
  });
  assert.deepEqual(variaveisDoLogJob({}, { env: { LOG_JOB_URL: 'https://so-url' } }), { variaveis: {}, faltando: ['LOG_JOB_API_KEY'] });
  assert.deepEqual(variaveisDoLogJob({}, {}), { variaveis: {}, faltando: ['LOG_JOB_URL', 'LOG_JOB_API_KEY'] });
  assert.doesNotMatch(AVISO_SEM_LOG_JOB, /chave-do-settings/);
  assert.match(AVISO_SEM_LOG_JOB, /log-job: sem LOG_JOB_URL\/LOG_JOB_API_KEY/);
});

test('gravarPlist: grava com permissão 600, também quando o plist já existia com 644, e diz se mudou', (t) => {
  const pasta = mkdtempSync(join(tmpdir(), 'painel-plist-'));
  t.after(() => rmSync(pasta, { recursive: true, force: true }));
  const arquivo = join(pasta, 'LaunchAgents', 'x.plist');
  assert.equal(gravarPlist({ arquivo, xml: '<a/>' }), true);
  assert.equal(statSync(arquivo).mode & 0o777, 0o600);
  writeFileSync(arquivo, '<a/>', { mode: 0o644 });
  chmodSync(arquivo, 0o644);
  assert.equal(gravarPlist({ arquivo, xml: '<a/>' }), false);
  assert.equal(statSync(arquivo).mode & 0o777, 0o600);
  assert.equal(gravarPlist({ arquivo, xml: '<b/>' }), true);
});
