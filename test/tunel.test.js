import { test } from 'node:test';
import assert from 'node:assert/strict';

test('config do cloudflared: só o Endereço do painel vai para a porta do túnel, o resto dá 404', async () => {
  const { cloudflaredConfig } = await import('../scripts/tunel.js');
  const yml = cloudflaredConfig({
    tunnelId: '6aa3d31a-67f1-4ee7-8b7a-13c34c0510f1',
    credentialsFile: '/Users/x/.config/painel-claude/cloudflared/painel.json',
    host: 'painel.gflex.dev',
    port: 7778,
  });
  assert.match(yml, /^tunnel: 6aa3d31a-67f1-4ee7-8b7a-13c34c0510f1$/m);
  assert.match(yml, /^credentials-file: "\/Users\/x\/\.config\/painel-claude\/cloudflared\/painel\.json"$/m);
  assert.match(yml, / {2}- hostname: painel\.gflex\.dev\n {4}service: http:\/\/127\.0\.0\.1:7778\n {2}- service: http_status:404/);
  assert.doesNotMatch(yml, /7777/, 'nunca a porta dos hooks');
});

test('serviço do túnel no launchd: cloudflared com o config do painel, sempre ligado, log próprio', async () => {
  const { tunnelPlistXml, TUNNEL_LABEL } = await import('../scripts/tunel.js');
  const xml = tunnelPlistXml({ cloudflaredPath: '/opt/homebrew/bin/cloudflared', configFile: '/c/config.yml', name: 'painel', logDir: '/l' });
  assert.equal(TUNNEL_LABEL, 'br.com.gflex.painel-claude.tunel');
  assert.match(xml, /<string>br\.com\.gflex\.painel-claude\.tunel<\/string>/);
  for (const arg of ['/opt/homebrew/bin/cloudflared', 'tunnel', '--no-autoupdate', '--config', '/c/config.yml', 'run', 'painel']) {
    assert.match(xml, new RegExp(`<string>${arg.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}</string>`));
  }
  assert.match(xml, /<key>KeepAlive<\/key><true\/>/);
  assert.match(xml, /<string>\/l\/tunel\.log<\/string>/);
});

test('valida o que vai para o config.json antes de gravar', async () => {
  const { checkTunnelSettings } = await import('../scripts/tunel.js');
  const ok = { host: 'painel.gflex.dev', team: 'equipe.cloudflareaccess.com', aud: 'abc123', name: 'painel' };
  assert.deepEqual(checkTunnelSettings(ok), { ...ok, port: 7778 });
  assert.throws(() => checkTunnelSettings({ ...ok, host: 'https://painel.gflex.dev' }), /host/);
  assert.throws(() => checkTunnelSettings({ ...ok, team: 'equipe.exemplo.com' }), /equipe/);
  assert.throws(() => checkTunnelSettings({ ...ok, aud: '' }), /aud/);
  assert.throws(() => checkTunnelSettings({ ...ok, name: 'a b' }), /nome/);
  assert.throws(() => checkTunnelSettings({ ...ok, port: 7777 }), /porta/);
});

test('caminhos com & ou : no plist e no yml saem escapados', async () => {
  const { cloudflaredConfig, tunnelPlistXml } = await import('../scripts/tunel.js');
  const yml = cloudflaredConfig({ tunnelId: '6aa3d31a-67f1-4ee7-8b7a-13c34c0510f1', credentialsFile: '/Users/a: b/#x.json', host: 'painel.gflex.dev', port: 7778 });
  assert.match(yml, /^credentials-file: "\/Users\/a: b\/#x\.json"$/m);
  const xml = tunnelPlistXml({ cloudflaredPath: '/opt/a&b/cloudflared', configFile: '/c/<x>.yml', name: 'painel', logDir: '/l' });
  assert.match(xml, /<string>\/opt\/a&amp;b\/cloudflared<\/string>/);
  assert.match(xml, /<string>\/c\/&lt;x&gt;\.yml<\/string>/);
});
