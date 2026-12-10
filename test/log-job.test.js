// test/log-job.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLogJob } from '../src/log-job.js';

const URL_BASE = 'https://log-job.exemplo/';
const CHAVE = 'chave-secreta-de-teste';
const resposta = (status, corpo) => ({ ok: status >= 200 && status < 300, status, json: async () => corpo });

/** fetch falso: grava cada chamada e devolve a próxima resposta da fila (ou lança o erro dela). */
function fetchFalso(respostas) {
  const chamadas = [];
  const fila = [...respostas];
  const fetch = async (url, opcoes) => {
    chamadas.push({ url: String(url), opcoes });
    const proxima = fila.shift();
    if (proxima instanceof Error) throw proxima;
    return proxima;
  };
  return { fetch, chamadas };
}

test('sem as duas variáveis o log-job fica desligado e nem chama a rede', async () => {
  const { fetch, chamadas } = fetchFalso([]);
  const semChave = createLogJob({ url: URL_BASE, chave: '', fetch });
  assert.equal(semChave.ligado, false);
  await assert.rejects(semChave.projetos(), { message: 'desligado' });
  await assert.rejects(createLogJob({ url: undefined, chave: CHAVE, fetch }).registros('loja'), { message: 'desligado' });
  assert.equal(chamadas.length, 0);
});

test('projetos: a chave só no cabeçalho x-api-key, com tempo-limite; devolve nome e cliente', async () => {
  const { fetch, chamadas } = fetchFalso([resposta(200, [
    { id: '1', name: 'loja', client: 'Gflex', userId: 'u' },
    { id: '2', name: 'site', client: null, userId: 'u' },
  ])]);
  const logJob = createLogJob({ url: URL_BASE, chave: CHAVE, fetch });
  assert.deepEqual(await logJob.projetos(), [{ nome: 'loja', cliente: 'Gflex' }, { nome: 'site', cliente: null }]);
  const [{ url, opcoes }] = chamadas;
  assert.equal(url, 'https://log-job.exemplo/projects');
  assert.equal(opcoes.headers['x-api-key'], CHAVE);
  assert.ok(opcoes.signal instanceof AbortSignal, 'o pedido leva o tempo-limite');
  assert.ok(!url.includes(CHAVE), 'a chave nunca vai na URL');
});

test('projetos: guardados por 10 minutos; a falha não fica guardada', async () => {
  let relogio = 0;
  const lista = [{ id: '1', name: 'loja', client: null, userId: 'u' }];
  const { fetch, chamadas } = fetchFalso([new Error('rede'), resposta(200, lista), resposta(200, lista)]);
  const logJob = createLogJob({ url: URL_BASE, chave: CHAVE, fetch, agora: () => relogio });
  await assert.rejects(logJob.projetos(), { message: 'fora do ar' });
  await logJob.projetos();
  relogio = 10 * 60_000 - 1;
  await logJob.projetos();
  assert.equal(chamadas.length, 2);
  relogio = 10 * 60_000;
  await logJob.projetos();
  assert.equal(chamadas.length, 3);
});

test('registros: o nome em minúsculas no filtro, o limite, só os campos da página; cache de 60 s por projeto', async () => {
  let agora = 1000;
  const registro = { id: 'r1', description: 'Fez X', status: 'done', machine: 'mac', branch: 'main', loggedAt: '2026-12-07T10:00:00Z', repo: 'git@x', tags: [] };
  const { fetch, chamadas } = fetchFalso([resposta(200, { data: [registro], total: 1, page: 1, limit: 20 }), resposta(200, { data: [], total: 0 })]);
  const logJob = createLogJob({ url: 'https://log-job.exemplo', chave: CHAVE, fetch, agora: () => agora });
  const esperado = [{ description: 'Fez X', status: 'done', machine: 'mac', branch: 'main', loggedAt: '2026-12-07T10:00:00Z' }];
  assert.deepEqual(await logJob.registros('Loja', 20), esperado);
  assert.equal(chamadas[0].url, 'https://log-job.exemplo/logs?project=loja&limit=20');
  agora += 59_000;
  assert.deepEqual(await logJob.registros('LOJA', 20), esperado, 'dentro de 60 s vem do cache');
  assert.equal(chamadas.length, 1);
  agora += 2_000;
  assert.deepEqual(await logJob.registros('loja', 20), []);
  assert.equal(chamadas.length, 2);
});

test('motivos curtos: 401 é chave recusada; rede, tempo-limite e 5xx são fora do ar; corpo estranho é resposta inválida', async () => {
  const motivo = async (resp) => {
    const { fetch } = fetchFalso([resp]);
    const erro = await createLogJob({ url: URL_BASE, chave: CHAVE, fetch }).projetos().catch((e) => e);
    assert.ok(!String(erro.message).includes(CHAVE));
    return erro.message;
  };
  assert.equal(await motivo(resposta(401, { message: 'Invalid API key' })), 'chave recusada');
  assert.equal(await motivo(resposta(503, {})), 'fora do ar');
  assert.equal(await motivo(new TypeError('fetch failed')), 'fora do ar');
  assert.equal(await motivo(Object.assign(new Error('timeout'), { name: 'TimeoutError' })), 'fora do ar');
  assert.equal(await motivo(resposta(200, { nada: 1 })), 'resposta inválida');
  assert.equal(await motivo(resposta(404, {})), 'resposta inválida');
  assert.equal(await motivo({ ok: true, status: 200, json: async () => { throw new SyntaxError('x'); } }), 'resposta inválida');
});

test('erro não fica no cache: a próxima leitura tenta de novo', async () => {
  const { fetch, chamadas } = fetchFalso([resposta(503, {}), resposta(200, { data: [] })]);
  const logJob = createLogJob({ url: URL_BASE, chave: CHAVE, fetch });
  await assert.rejects(logJob.registros('loja', 20), { message: 'fora do ar' });
  assert.deepEqual(await logJob.registros('loja', 20), []);
  assert.equal(chamadas.length, 2);
});
