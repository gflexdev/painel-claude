import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fromBrowser, isLocalHook } from '../src/network.js';

test('hook local: loopback sem cabeçalho de proxy', () => {
  assert.equal(isLocalHook('127.0.0.1', {}), true);
  assert.equal(isLocalHook('::ffff:127.0.0.1', { 'content-type': 'application/json' }), true);
});

test('recusa pedido vindo pelo tailscale serve (loopback com cabeçalho de proxy)', () => {
  assert.equal(isLocalHook('127.0.0.1', { 'x-forwarded-for': '100.64.0.7' }), false);
  assert.equal(isLocalHook('127.0.0.1', { 'tailscale-user-login': 'alguem@exemplo' }), false);
});

test('recusa endereço de fora', () => {
  assert.equal(isLocalHook('192.168.100.20', {}), false);
  assert.equal(isLocalHook('100.99.10.5', {}), false);
});

test('recusa pedido que passou pela Cloudflare (o túnel também fala de 127.0.0.1)', () => {
  assert.equal(isLocalHook('127.0.0.1', { 'cf-connecting-ip': '186.0.0.1' }), false);
  assert.equal(isLocalHook('127.0.0.1', { 'cf-ray': 'a64c6db979317b55-POA' }), false);
  assert.equal(isLocalHook('127.0.0.1', { 'cf-access-jwt-assertion': 'x.y.z' }), false);
});

test('navegador se denuncia pelo Origin ou pelo Sec-Fetch-Site; o curl dos hooks, não', () => {
  assert.equal(fromBrowser({ 'content-type': 'application/json', 'user-agent': 'curl/8.7.1' }), false);
  assert.equal(fromBrowser({ origin: 'https://site.qualquer' }), true);
  assert.equal(fromBrowser({ 'sec-fetch-site': 'cross-site' }), true);
  assert.equal(fromBrowser({ 'sec-fetch-site': 'same-origin' }), true);
});
