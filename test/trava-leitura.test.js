// test/trava-leitura.test.js
// A tabela da trava de leitura (spec 3.3 e critério 10): cada linha é um caso; a decisão tem de ser exatamente a da
// tabela. Na dúvida a trava pergunta, nunca passa: um caso novo que passe tem de entrar aqui de propósito.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classificar } from '../src/trava-leitura.js';

const bash = (command) => ['Bash', { command }];

/** [rótulo, toolName, toolInput, decisão esperada] */
const FERRAMENTAS = [
  ['Write recusa', 'Write', { file_path: '/u/a.js', content: 'x' }, 'recusa'],
  ['Edit recusa', 'Edit', { file_path: '/u/a.js', old_string: 'a', new_string: 'b' }, 'recusa'],
  ['NotebookEdit recusa', 'NotebookEdit', { notebook_path: '/u/a.ipynb' }, 'recusa'],
  ['EnterWorktree recusa', 'EnterWorktree', {}, 'recusa'],
  ['Agent com isolation worktree recusa', 'Agent', { prompt: 'x', isolation: 'worktree' }, 'recusa'],
  ['Task com isolation remote recusa', 'Task', { prompt: 'x', isolation: 'remote' }, 'recusa'],
  ['Read passa', 'Read', { file_path: '/u/a.js' }, 'passa'],
  ['Glob passa', 'Glob', { pattern: '**/*.js' }, 'passa'],
  ['Grep passa', 'Grep', { pattern: 'x' }, 'passa'],
  ['WebFetch passa', 'WebFetch', { url: 'https://x' }, 'passa'],
  ['WebSearch passa', 'WebSearch', { query: 'x' }, 'passa'],
  ['TodoWrite passa', 'TodoWrite', { todos: [] }, 'passa'],
  ['Agent sem isolation passa', 'Agent', { prompt: 'x' }, 'passa'],
  ['Task sem isolation passa', 'Task', { prompt: 'x' }, 'passa'],
  ['AskUserQuestion passa', 'AskUserQuestion', { questions: [] }, 'passa'],
  ['Skill passa', 'Skill', { skill: 'x' }, 'passa'],
  ['ToolSearch passa', 'ToolSearch', { query: 'x' }, 'passa'],
  ['SubagentHandback passa (Task 1)', 'SubagentHandback', {}, 'passa'],
  ['entregar do painel passa', 'mcp__painel__entregar', { tipo: 'achados', texto: 'x' }, 'passa'],
  ['propor_modo do painel passa', 'mcp__painel__propor_modo', { modo: 'livre', motivo: 'x' }, 'passa'],
  ['MCP de outro servidor pergunta', 'mcp__github__create_issue', {}, 'pergunta'],
  ['nome parecido com o do painel pergunta', 'mcp__painel_falso__entregar', {}, 'pergunta'],
  ['ferramenta desconhecida pergunta', 'Inventada', {}, 'pergunta'],
  ['Bash sem comando pergunta', 'Bash', {}, 'pergunta'],
];

/** [comando, decisão esperada] */
const COMANDOS = [
  // Passam (critério 2 e a lista da spec 3.3).
  ['git log --oneline -5', 'passa'],
  ['git status', 'passa'],
  ['git diff HEAD~1 -- src/a.js', 'passa'],
  ['git show HEAD:src/a.js', 'passa'],
  ['git blame src/a.js', 'passa'],
  ['git rev-parse HEAD', 'passa'],
  ['git ls-files src', 'passa'],
  ['git branch', 'passa'],
  ['git branch -a -vv', 'passa'],
  ['git branch --show-current', 'passa'],
  ['rg -n "consulta" src', 'passa'],
  ['rg -i -g "*.js" -A 3 filtro .', 'passa'],
  ['rg --glob=*.java --max-count 5 -e trava -- src', 'passa'],
  ['rg --files --hidden', 'passa'],
  ['find . -name "*.js" -type f -maxdepth 2', 'passa'],
  ["find src '(' -name a -o -name b ')' -print", 'passa'],
  ['find . -mtime -1 -not -path "./node_modules/*"', 'passa'],
  ['db query oab-mysql-hml "SELECT id FROM boleto LIMIT 5"', 'passa'],
  ['db ls oab', 'passa'],
  ["ssh polaris 'cat /etc/hosts'", 'passa'],
  ['ssh vps-dev ls /home/dev/projects', 'passa'],
  ["ssh polaris 'git log -1' 2>/dev/null", 'passa'],
  ["ssh polaris 'git -C /srv/app log -1'", 'passa'],
  ['gh pr view 85', 'passa'],
  ['gh run list --limit 5', 'passa'],
  ['ls -la src && wc -l src/*.js', 'passa'],
  ['cat package.json | jq .version', 'passa'],
  ['grep -rn trava src 2>/dev/null | head -20', 'passa'],
  ['ls src >/dev/null 2>&1; echo feito', 'passa'],
  ['cd src && ls', 'passa'],
  ['pwd\nls', 'passa'],
  ['echo "a > b"', 'passa'],
  ["echo 'tem $HOME e (parênteses) e {chaves}'", 'passa'],
  ['git log --format=%H -1', 'passa'],
  // Perguntam (critério 1).
  ['git commit -m "x"', 'pergunta'],
  ['db write oab-mysql-hml "DELETE FROM x" --confirmado', 'pergunta'],
  ['rm -rf src', 'pergunta'],
  ['echo x > f', 'pergunta'],
  ['date', 'pergunta'],
  ['', 'pergunta'],
  ['   ', 'pergunta'],
  ['ssh polaris', 'pergunta'],
  ["ssh polaris 'docker logs boletos-job --since 48h'", 'pergunta'],
  ['cd /tmp extra', 'pergunta'],
  ['echo "$HOME"', 'pergunta'],
  ['echo "(a)"', 'pergunta'],
  ['ls >>/dev/null', 'pergunta'],
  ['ls >/dev/nullx', 'pergunta'],
  ['ls 1>&2', 'pergunta'],
  ['cat << EOF', 'pergunta'],
  ['echo "aberta', 'pergunta'],
  ["echo 'aberta", 'pergunta'],
  ['rg -in trava', 'pergunta'],
  ['gh pr merge 85', 'pergunta'],
  ['gh api repos/x/y', 'pergunta'],
  ['db', 'pergunta'],
  ['git', 'pergunta'],
  ['git tag -d v1', 'pergunta'],
  ['git remote add x y', 'pergunta'],
  ['git config core.pager rm', 'pergunta'],
  ['git log -O f', 'pergunta'],
  ['git log --open-files-in-pager=rm', 'pergunta'],
  ['git diff --ext-diff', 'pergunta'],
  ['git diff --output f', 'pergunta'],
  ['uniq a b', 'pergunta'],
  ['tree -o f', 'pergunta'],
  ['xargs rm < lista', 'pergunta'],
  ['ls |& cat', 'pergunta'],
  ['ls &> f', 'pergunta'],
  // A tabela do critério 10 (os buracos achados na revisão).
  ['ls & rm -rf src', 'pergunta'],
  ['env rm -rf src', 'pergunta'],
  ['find . -delete', 'pergunta'],
  ['find . -exec rm {} +', 'pergunta'],
  ['find -- . -delete', 'pergunta'],
  ['find . -- -delete', 'pergunta'],
  ['find d -maxdepth "2">/dev/null -delete', 'pergunta'],
  ['rg -e "">/dev/null --pre=rm x', 'pergunta'],
  ['rg -m "2">/dev/null --pre=sh x', 'pergunta'],
  ['find . -maxdepth 2"">/dev/null -delete', 'pergunta'],
  ["ls ''>/dev/null", 'pergunta'],
  ['rg 2<-g --pre=rm x', 'pergunta'],
  ['rg -- --pre foo .', 'passa'],
  ['fd . -x rm', 'pergunta'],
  ['rg --pre rm foo .', 'pergunta'],
  ["sed -n 'w f' a", 'pergunta'],
  [`awk 'BEGIN{print "x" > "f"}'`, 'pergunta'],
  ['sort -o f a', 'pergunta'],
  ['git branch -D main', 'pergunta'],
  ['git grep -Orm TODO', 'pergunta'],
  ['git diff --output=f', 'pergunta'],
  ['git -c core.pager=rm log', 'pergunta'],
  ["jq -n '$ENV'", 'pergunta'],
  ['jq -n env', 'pergunta'],
  ["jq '.dependencies' package.json", 'passa'],
  ['git -C src log', 'passa'],
  ["git -C '/Users/x/meu projeto' status --short", 'passa'],
  ['git -C src -c core.pager=x log', 'pergunta'],
  ['git -C src -C lib log', 'pergunta'],
  ['git -C src commit', 'pergunta'],
  ['git -C src diff --output=f', 'pergunta'],
  ['git -C', 'pergunta'],
  ['git -C -c core.pager=x log', 'pergunta'],
  ['git --git-dir=x log', 'pergunta'],
  ['git --exec-path=x log', 'pergunta'],
  ['GIT_EXTERNAL_DIFF=x git diff', 'pergunta'],
  ['ssh -o ProxyCommand=x h ls', 'pergunta'],
  ['ssh h -oProxyCommand=x ls', 'pergunta'],
  ["ssh h ls ';' rm -rf x", 'pergunta'],
  ['ls >&f', 'pergunta'],
  ['cat <>f', 'pergunta'],
  ["echo \\'; rm -rf src; echo \\'", 'pergunta'],
  ["echo $'\\'' ; rm -rf src ; echo $'\\''", 'pergunta'],
  ['git diff ${X:=--output=f}', 'pergunta'],
  ["ls *(e:'rm -rf src':)", 'pergunta'],
  ['cat =(rm -rf src)', 'pergunta'],
  ['file -C -m x', 'pergunta'],
  ['find d {-delete,-print}', 'pergunta'],
  ['git diff {--output=f,HEAD}', 'pergunta'],
  ['rg {--pre=rm,foo} .', 'pergunta'],
  ['rg --hostname-bin=x foo', 'pergunta'],
  ["ls # '\nrm -rf src\n'", 'pergunta'],
];

for (const [rotulo, nome, entrada, esperada] of FERRAMENTAS) {
  test(`ferramenta: ${rotulo}`, () => {
    assert.equal(classificar(nome, entrada).decisao, esperada);
  });
}

for (const [comando, esperada] of COMANDOS) {
  test(`Bash ${esperada}: ${JSON.stringify(comando)}`, () => {
    assert.equal(classificar(...bash(comando)).decisao, esperada);
  });
}

test('pergunta e recusa sempre dizem o motivo; passa não precisa', () => {
  assert.match(classificar('Edit', { file_path: '/u/a.js' }).motivo, /só leitura/);
  assert.match(classificar('Agent', { isolation: 'worktree' }).motivo, /isolation/);
  assert.match(classificar(...bash("ssh polaris 'docker ps'")).motivo, /docker não está na lista de leitura/);
  assert.match(classificar(...bash('ls & rm x')).motivo, /&/);
  assert.match(classificar('mcp__x__y', {}).motivo, /mcp__x__y/);
  assert.equal(classificar('Read', { file_path: '/u/a' }).motivo, undefined);
});

test('o comando de skill usa a mesma regra do Bash', () => {
  assert.equal(classificar('Bash', { command: 'git log -1' }).decisao, 'passa');
  assert.equal(classificar('Bash', { command: 'npm publish' }).decisao, 'pergunta');
});
