// test/fixtures/git-real.js
// Git de verdade em pastas temporárias (Spec #223, ponto 3): um repositório bare faz o papel do GitHub e dois clones
// fazem o das duas Máquinas. Nada sobe para fora da pasta temporária.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const git = (pasta, ...args) => execFileSync('git', args, { cwd: pasta, encoding: 'utf8' }).trim();

/** { raiz, remoto, a, b, pastaA, pastaB }: o bare com a main e um commit, os dois clones e uma pasta de worktrees para cada. */
export function repositorioDeTeste(t) {
  const raiz = realpathSync(mkdtempSync(join(tmpdir(), 'painel-wt-')));
  t.after(() => rmSync(raiz, { recursive: true, force: true }));
  const remoto = join(raiz, 'github.git');
  execFileSync('git', ['init', '--quiet', '--bare', '-b', 'main', remoto]);
  const clonar = (nome) => {
    const pasta = join(raiz, nome);
    execFileSync('git', ['clone', '--quiet', remoto, pasta], { stdio: 'ignore' });
    // A assinatura global do dono (ssh) não vale aqui: o teste não pode pedir chave.
    [['user.name', 'Teste'], ['user.email', 'teste@exemplo.invalid'], ['commit.gpgsign', 'false']].forEach(([k, v]) => git(pasta, 'config', k, v));
    return pasta;
  };
  const a = clonar('maquina-a');
  writeFileSync(join(a, 'LEIAME.md'), 'loja\n');
  git(a, 'add', '-A');
  git(a, 'commit', '--quiet', '-m', 'inicio');
  git(a, 'push', '--quiet', 'origin', 'main');
  const b = clonar('maquina-b');
  const pastaA = join(raiz, 'worktrees-a');
  const pastaB = join(raiz, 'worktrees-b');
  mkdirSync(pastaA);
  mkdirSync(pastaB);
  return { raiz, remoto, a, b, pastaA, pastaB };
}
