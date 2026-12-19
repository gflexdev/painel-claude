// test/branch-remota.test.js
// O repositório que o `gh` lê, tirado da URL do origin, e o que a resposta do GitHub diz da branch (#247). Os casos com
// o runner estão em test/motor.test.js e test/projetos-rotas.test.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { repoDaOrigem, scriptDaBranch, scriptDeApagar, situacaoDaBranch } from '../src/branch-remota.js';

test('repoDaOrigem: https, ssh e apelido do ~/.ssh/config dão dono/repo; o resto, null', () => {
  assert.equal(repoDaOrigem('https://github.com/gflexdev/painel-claude.git'), 'gflexdev/painel-claude');
  assert.equal(repoDaOrigem('https://github.com/gflexdev/painel-claude'), 'gflexdev/painel-claude');
  assert.equal(repoDaOrigem('git@github.com:oabrj/oabrj-convenios.git'), 'oabrj/oabrj-convenios');
  assert.equal(repoDaOrigem('github-gflex:gflexdev/site.v2.git\n'), 'gflexdev/site.v2');
  assert.equal(repoDaOrigem(null), null);
  assert.equal(repoDaOrigem('sem-barra'), null);
});

test('os scripts do gh: a branch vai em texto, e a que não é do painel nem chega ao gh', () => {
  const sessao = { origem: 'git@github.com:gflexdev/loja.git', branch: 'painel/pix-1234abcd', base: 'main' };
  assert.match(scriptDaBranch(sessao), /-f o='gflexdev' -f r='loja' -f b='refs\/heads\/painel\/pix-1234abcd' -f base='refs\/heads\/main'$/);
  assert.equal(scriptDeApagar(sessao), "gh api -X DELETE 'repos/gflexdev/loja/git/refs/heads/painel/pix-1234abcd'");
  assert.throws(() => scriptDeApagar({ ...sessao, branch: 'main' }), /fora do padrão do painel/);
  assert.throws(() => scriptDeApagar({ ...sessao, origem: null }), /não sei o repositório/);
});

const resposta = (ref, aheadBy = 2) => ({ data: { repository: { ref, base: { compare: { aheadBy } } } } });
const ref = (oid, prs) => ({ target: { oid, committedDate: '2026-12-17T10:00:00Z' }, associatedPullRequests: { nodes: prs } });
const pr = (number, state, headRefOid) => ({ number, state, headRefOid, url: `https://github.com/o/r/pull/${number}` });

test('situacaoDaBranch: mergeada só com o PR mergeado na ponta; o aberto vem antes do fechado na pergunta', () => {
  assert.deepEqual(situacaoDaBranch(resposta(null)), { existe: false });
  assert.deepEqual(situacaoDaBranch(resposta(ref('a1', [pr(3, 'CLOSED', 'a0'), pr(4, 'MERGED', 'a1')]))), { existe: true, mergeada: true });
  assert.deepEqual(situacaoDaBranch(resposta(ref('a1', [pr(3, 'CLOSED', 'a0'), pr(5, 'OPEN', 'a1')]), 4)).info, {
    pr: { numero: 5, url: 'https://github.com/o/r/pull/5', estado: 'OPEN', depoisDoMerge: false }, aFrente: 4, ultimoEm: Date.parse('2026-12-17T10:00:00Z'), oid: 'a1',
  });
  assert.equal(situacaoDaBranch(resposta(ref('a1', []))).info.pr, null);
  assert.throws(() => situacaoDaBranch({ data: { repository: null } }), /não existe ou o gh do Mac não tem acesso/);
});
