import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { createApi } from '../public/api.js';

const flush = () => new Promise((resolve) => setImmediate(resolve));

/** fetch falso: um fluxo que só manda o que o teste empurra e erra quando o pedido é abortado, como o de verdade. */
function fakeStreamFetch() {
  let push;
  globalThis.fetch = async (_url, { signal }) => {
    const body = new ReadableStream({
      start(controller) {
        push = (text) => controller.enqueue(new TextEncoder().encode(text));
        signal.addEventListener('abort', () => controller.error(new Error('aborted')));
      },
    });
    return { ok: true, body };
  };
  return (text) => push(text);
}

test('openStream: 70 s sem nada do Mac derruba a conexão e avisa; cada pedaço recebido renova o prazo', async (t) => {
  mock.timers.enable({ apis: ['setTimeout'] });
  t.after(() => mock.timers.reset());
  const push = fakeStreamFetch();
  const errors = [];
  createApi(() => 'tok').openStream({ onEvent: () => {}, onError: (error) => errors.push(error.message) });
  await flush();

  mock.timers.tick(60_000);
  push(': ping\n\n');
  await flush();
  mock.timers.tick(60_000);
  await flush();
  assert.deepEqual(errors, [], 'o ping renovou o prazo');

  mock.timers.tick(10_000);
  await flush();
  await flush();
  assert.deepEqual(errors, ['o Mac parou de responder']);
});

test('openStream: close() não vira erro nem deixa o prazo correndo', async (t) => {
  mock.timers.enable({ apis: ['setTimeout'] });
  t.after(() => mock.timers.reset());
  fakeStreamFetch();
  const errors = [];
  const stream = createApi(() => 'tok').openStream({ onEvent: () => {}, onError: (error) => errors.push(error.message) });
  await flush();
  stream.close();
  mock.timers.tick(80_000);
  await flush();
  assert.deepEqual(errors, []);
});

test('request: sem rede ou sem corpo, o erro diz o que fazer em vez de "Failed to fetch" ou "HTTP 530"', async (t) => {
  const original = globalThis.fetch;
  t.after(() => { globalThis.fetch = original; });
  const api = createApi(() => 'tok');

  globalThis.fetch = async () => { throw new TypeError('Failed to fetch'); };
  await assert.rejects(api.get('/api/x'), { message: 'o Mac não respondeu. Confira a conexão e tente de novo', status: 0 });

  globalThis.fetch = async () => ({ ok: false, status: 530, json: async () => { throw new SyntaxError('html'); } });
  await assert.rejects(api.get('/api/x'), { message: 'o painel respondeu 530. Tente de novo em instantes', status: 530 });

  globalThis.fetch = async () => ({ ok: false, status: 409, json: async () => ({ success: false, error: 'já arquivada' }) });
  await assert.rejects(api.post('/api/x'), { message: 'já arquivada', status: 409 });
});
