// test/worktree.test.js
// Os scripts de src/worktree.js com git de verdade (test/fixtures/git-real.js), executados pelo runner da Carga.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createRunner } from '../src/carga-rotas.js';
import { criarWorktrees, nomeDaBranch, scriptDaLimpeza, trechoDoTitulo } from '../src/worktree.js';
import { git, repositorioDeTeste } from './fixtures/git-real.js';

const MAC = Object.freeze({ id: 'mac', nome: 'Mac', tipo: 'mac' });

/** O repositório de teste e o runner de verdade, com os worktrees de cada "Máquina" na pasta dela. */
function montar(t) {
  const repo = repositorioDeTeste(t);
  const run = createRunner({ controlDir: join(repo.raiz, 'ssh') });
  return { ...repo, wtA: criarWorktrees({ run, pasta: repo.pastaA }), wtB: criarWorktrees({ run, pasta: repo.pastaB }) };
}

test('nome da branch: painel/ mais um trecho do título sem acento e 8 do id', () => {
  assert.equal(nomeDaBranch('Filtro de período (relatório)', 'abcdef12-3456'), 'painel/filtro-de-periodo-relatorio-abcdef12');
  assert.equal(trechoDoTitulo('   '), 'sessao');
  assert.ok(trechoDoTitulo('x'.repeat(90)).length <= 40);
});

test('a limpeza só aceita branch do painel', () => {
  assert.throws(() => scriptDaLimpeza({ worktree: '/x', branch: 'main' }), /fora do padrão/);
});

test('criar: duas sessões no mesmo clone ganham worktrees próprios, da base atualizada no remoto, fora do clone', async (t) => {
  const { a, b, wtA, pastaA } = montar(t);
  // O remoto andou depois do clone A: o worktree tem de nascer do commit novo, não do que o clone tinha.
  writeFileSync(join(b, 'novo.txt'), 'da outra máquina\n');
  git(b, 'add', '-A');
  git(b, 'commit', '--quiet', '-m', 'novo na main');
  git(b, 'push', '--quiet', 'origin', 'main');
  const mainNova = git(b, 'rev-parse', 'HEAD');

  const um = await wtA.criar(MAC, { repo: a, branch: 'painel/filtro-11111111' });
  const dois = await wtA.criar(MAC, { repo: a, branch: 'painel/filtro-22222222' });
  assert.notEqual(um.worktree, dois.worktree);
  assert.equal(um.base, 'main', 'sem base, vale a branch padrão do origin');
  assert.equal(um.origem, git(a, 'remote', 'get-url', 'origin'), 'e a URL do origin, para o gh achar o repositório (#247)');
  assert.ok(um.worktree.startsWith(`${pastaA}/`), 'na pasta do painel');
  assert.equal(git(um.worktree, 'rev-parse', 'HEAD'), mainNova);
  assert.equal(git(um.worktree, 'branch', '--show-current'), 'painel/filtro-11111111');
  assert.equal(git(dois.worktree, 'branch', '--show-current'), 'painel/filtro-22222222');

  // Uma escreve, a outra não vê; o clone segue na main, sem nada do painel no git status.
  writeFileSync(join(um.worktree, 'mudanca.txt'), 'só da sessão um\n');
  assert.equal(git(dois.worktree, 'status', '--porcelain'), '');
  assert.equal(git(a, 'status', '--porcelain'), '');
  assert.equal(git(a, 'branch', '--show-current'), 'main');
});

test('criar: pasta que não é clone git com origin devolve null (a sessão abre na pasta)', async (t) => {
  const { raiz, wtA } = montar(t);
  const solta = join(raiz, 'solta');
  mkdirSync(solta);
  assert.equal(await wtA.criar(MAC, { repo: solta, branch: 'painel/x-11111111' }), null);
});

test('subir e continuar: o fim do turno sobe a branch, e o outro clone continua do commit que subiu', async (t) => {
  const { remoto, a, b, wtA, wtB } = montar(t);
  const branch = 'painel/filtro-33333333';
  const sessao = await wtA.criar(MAC, { repo: a, branch });
  writeFileSync(join(sessao.worktree, 'filtro.js'), 'export const filtro = 1;\n');
  const commit = await wtA.subir(MAC, sessao);
  assert.equal(git(remoto, 'rev-parse', `refs/heads/${branch}`), commit, 'a branch está no remoto com o commit do turno');
  assert.equal(git(remoto, 'show', `${commit}:filtro.js`), 'export const filtro = 1;');
  assert.equal(git(sessao.worktree, 'status', '--porcelain'), '', 'o que sobrou entrou no commit');

  // Um turno sem mudança: nada a commitar, o push passa e o commit segue o mesmo.
  assert.equal(await wtA.subir(MAC, sessao), commit);

  const continuacao = await wtB.criar(MAC, { repo: b, branch });
  assert.equal(git(continuacao.worktree, 'rev-parse', 'HEAD'), commit, 'a outra máquina parte do commit, não da main');
  writeFileSync(join(continuacao.worktree, 'filtro.js'), 'export const filtro = 2;\n');
  const seguinte = await wtB.subir(MAC, continuacao);
  assert.equal(git(remoto, 'rev-parse', `${seguinte}^`), commit, 'o trabalho continua em cima do commit anterior');
});

test('push que falha lança com o motivo (o motor mostra no Detalhe)', async (t) => {
  const { a, wtA, raiz } = montar(t);
  const sessao = await wtA.criar(MAC, { repo: a, branch: 'painel/filtro-44444444' });
  git(a, 'remote', 'set-url', 'origin', join(raiz, 'nao-existe.git'));
  await assert.rejects(wtA.subir(MAC, sessao), (erro) => erro.codigo === 1 && /nao-existe\.git/.test(erro.stderr) && erro.message.length > 0);
});

test('limpar: remove o que subiu; recusa mudança sem commit e commit sem push', async (t) => {
  const { a, wtA } = montar(t);

  const limpa = await wtA.criar(MAC, { repo: a, branch: 'painel/limpa-55555555' });
  writeFileSync(join(limpa.worktree, 'feito.txt'), 'feito\n');
  await wtA.subir(MAC, limpa);
  assert.deepEqual(await wtA.limpar(MAC, limpa), { removido: true });
  assert.equal(existsSync(limpa.worktree), false);
  assert.equal(git(a, 'branch', '--list', 'painel/limpa-55555555'), '', 'a branch local saiu');

  // Sem nenhum turno: nada além da base, que já está no remoto.
  const vazia = await wtA.criar(MAC, { repo: a, branch: 'painel/vazia-66666666' });
  assert.deepEqual(await wtA.limpar(MAC, vazia), { removido: true });

  const suja = await wtA.criar(MAC, { repo: a, branch: 'painel/suja-77777777' });
  writeFileSync(join(suja.worktree, 'rascunho.txt'), 'não salvo\n');
  assert.deepEqual(await wtA.limpar(MAC, suja), { removido: false, motivo: 'mudança sem commit' });
  assert.equal(existsSync(join(suja.worktree, 'rascunho.txt')), true, 'o trabalho ficou');

  const semPush = await wtA.criar(MAC, { repo: a, branch: 'painel/sem-push-88888888' });
  writeFileSync(join(semPush.worktree, 'local.txt'), 'só aqui\n');
  git(semPush.worktree, 'add', '-A');
  git(semPush.worktree, 'commit', '--quiet', '-m', 'local');
  assert.deepEqual(await wtA.limpar(MAC, semPush), { removido: false, motivo: 'commit sem push' });
  assert.equal(git(a, 'branch', '--list', 'painel/sem-push-88888888').replace(/^[*+ ]+/, ''), 'painel/sem-push-88888888');

  // Já limpa (a pasta sumiu): nada a fazer.
  assert.deepEqual(await wtA.limpar(MAC, limpa), { removido: true });
});

test('limpar com a pasta apagada à mão (#246): o registro do worktree e a branch local saem se ela subiu; com commit sem push, fica', async (t) => {
  const { a, wtA } = montar(t);
  const subiu = await wtA.criar(MAC, { repo: a, branch: 'painel/subiu-aaaaaaaa' });
  writeFileSync(join(subiu.worktree, 'feito.txt'), 'feito\n');
  await wtA.subir(MAC, subiu);
  rmSync(subiu.worktree, { recursive: true, force: true });
  assert.deepEqual(await wtA.limpar(MAC, { ...subiu, repo: a }), { removido: true });
  assert.equal(git(a, 'branch', '--list', 'painel/subiu-aaaaaaaa'), '', 'a branch local saiu');
  assert.doesNotMatch(git(a, 'worktree', 'list'), /subiu-aaaaaaaa/, 'e o registro do worktree no clone');

  const local = await wtA.criar(MAC, { repo: a, branch: 'painel/local-bbbbbbbb' });
  writeFileSync(join(local.worktree, 'local.txt'), 'só aqui\n');
  git(local.worktree, 'add', '-A');
  git(local.worktree, 'commit', '--quiet', '-m', 'local');
  rmSync(local.worktree, { recursive: true, force: true });
  assert.deepEqual(await wtA.limpar(MAC, { ...local, repo: a }), { removido: false, motivo: 'commit sem push' });
  assert.match(git(a, 'branch', '--list', 'painel/local-bbbbbbbb'), /painel\/local-bbbbbbbb/, 'o commit continua na branch');
});

test('limpar: o git que a Máquina recusou volta como motivo (a Máquina respondeu); o ssh que não conecta lança', async (t) => {
  const { a, wtA } = montar(t);
  const travado = await wtA.criar(MAC, { repo: a, branch: 'painel/travado-cccccccc' });
  git(a, 'worktree', 'lock', travado.worktree);
  const { removido, motivo } = await wtA.limpar(MAC, travado);
  assert.equal(removido, false);
  assert.match(motivo, /locked/);
  assert.equal(existsSync(travado.worktree), true);

  const semSsh = criarWorktrees({ run: async () => { throw Object.assign(new Error('ssh: connect to host vps-dev: Operation timed out'), { codigo: 255 }); } });
  await assert.rejects(semSsh.limpar(MAC, travado), /timed out/);
});
