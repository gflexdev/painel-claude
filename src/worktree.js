// src/worktree.js
// Worktree próprio de toda sessão que escreve (ADR 0015): o painel o cria na Máquina da sessão depois de um `fetch`,
// a partir de `origin/<base>`, numa pasta do painel fora dos repositórios dos clientes; ao fim de cada turno faz o
// commit do que sobrou e sobe a branch `painel/…`; ao encerrar, remove o worktree e a branch local só se tudo subiu.
// Os scripts rodam pelo runner da Carga (no Mac pelo /bin/sh, numa Máquina remota pelo ssh).
import { aspas } from './remoto.js';

/** Onde ficam os worktrees em cada Máquina: o `$HOME` é o de lá. */
export const PASTA_DOS_WORKTREES = '$HOME/.local/share/painel-claude/worktrees';
/** Branch que o painel cria; a limpeza recusa qualquer outra. */
const BRANCH_DO_PAINEL = /^painel\/[a-z0-9][a-z0-9-]*$/;
/** Saída do script de criar quando a pasta não é um clone git com `origin`: a sessão abre na pasta, como antes. */
export const SEM_GIT = 3;
/** Saída da limpeza quando há trabalho que não subiu: o worktree fica. */
export const FICOU = 5;
/** fetch e push podem demorar numa rede ruim. */
const GIT_MS = 120_000;

/** Um trecho do título da Demanda que cabe num nome de branch: sem acento, minúsculo, com hífens. */
export function trechoDoTitulo(titulo) {
  const trecho = String(titulo ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').slice(0, 40).replace(/^-+|-+$/g, '');
  return trecho || 'sessao';
}

/**
 * `painel/<trecho do título>-<Ticket>-<8 do id>` (o número do Ticket só na filha de um): o id deixa duas sessões da
 * mesma Demanda com branches diferentes.
 */
export const nomeDaBranch = (titulo, id, ticket = null) => `painel/${trechoDoTitulo(titulo)}-${ticket ? `${ticket}-` : ''}${String(id).slice(0, 8)}`;

/**
 * A limpeza do worktree de uma sessão do motor (src/banco.js): null enquanto ela está aberta ou sem worktree;
 * encerrada, 'limpa', 'ficou', 'pendente' ou 'limpando' (a tentativa ainda não voltou). Sem 'limpa', é Sobra.
 */
export const limpezaDe = (sessao) => (sessao.encerradaEm && sessao.worktree ? sessao.limpeza ?? 'limpando' : null);

function conferirBranch(branch) {
  if (!BRANCH_DO_PAINEL.test(branch)) throw new Error(`branch fora do padrão do painel: ${branch}`);
}

/**
 * Cria o worktree da branch: parte de `origin/<branch>` se ela já está no remoto (outra Máquina continua o trabalho),
 * senão de `origin/<base>` (sem base, a branch padrão do origin). Imprime `<pasta absoluta>\t<base>\t<URL do origin>`.
 */
export function scriptDoWorktree({ repo, branch, base = '', pasta = PASTA_DOS_WORKTREES }) {
  conferirBranch(branch);
  const nome = branch.slice('painel/'.length);
  return [
    `cd ${aspas(repo)} 2>/dev/null && git rev-parse --is-inside-work-tree >/dev/null 2>&1 && git remote get-url origin >/dev/null 2>&1 \\`,
    `  || { echo 'a pasta não é um clone git com origin' >&2; exit ${SEM_GIT}; }`,
    'git fetch --quiet --prune origin || exit 1',
    `BASE=${aspas(base)}`,
    `[ -n "$BASE" ] || BASE=$(git ls-remote --symref origin HEAD | sed -n 's|^ref: refs/heads/\\([^[:space:]]*\\)[[:space:]]*HEAD$|\\1|p')`,
    `[ -n "$BASE" ] || { echo 'não achei a branch padrão do origin' >&2; exit 1; }`,
    `BRANCH=${aspas(branch)}`,
    'if git rev-parse --verify --quiet "refs/remotes/origin/$BRANCH" >/dev/null; then INICIO="origin/$BRANCH"; else INICIO="origin/$BASE"; fi',
    `DIR="${pasta}"`,
    'mkdir -p "$DIR" || exit 1',
    `WT="$DIR/${nome}"`,
    'git worktree add --quiet --no-track -b "$BRANCH" "$WT" "$INICIO" >&2 || exit 1',
    `cd "$WT" && printf '%s\\t%s\\t%s\\n' "$(pwd -P)" "$BASE" "$(git remote get-url origin)"`,
  ].join('\n');
}

/** Fim do turno: commit do que ficou sem commit (trabalho em andamento) e push da branch. Imprime o commit. */
export function scriptDoFimDoTurno({ worktree, branch }) {
  conferirBranch(branch);
  return [
    `cd ${aspas(worktree)} || exit 1`,
    'git add -A || exit 1',
    // --no-verify: um hook do time (lint, testes) não pode impedir de guardar o trabalho; o agente faz os commits de verdade.
    "git diff --cached --quiet || git commit --quiet --no-verify -m 'wip: trabalho em andamento (fim do turno no painel)' || exit 1",
    `git push --quiet --no-verify -u origin ${aspas(branch)} || exit 1`,
    'git rev-parse HEAD',
  ].join('\n');
}

/**
 * Encerrar: remove o worktree e a branch local só se não há mudança sem commit e todo commit está em alguma branch
 * do origin (depois de um fetch). Senão sai com FICOU e o motivo no stderr. Sem a pasta (apagada à mão, ou o painel
 * caiu no meio), tira do clone `repo` o registro do worktree e a branch local, se ela subiu.
 */
export function scriptDaLimpeza({ worktree, branch, repo = '' }) {
  conferirBranch(branch);
  const subiu = (ref) => `[ -z "$(git rev-list -n 1 ${ref} --not --remotes=origin)" ] || { echo 'commit sem push' >&2; exit ${FICOU}; }`;
  const conferirRemoto = `git fetch --quiet --prune origin || { echo 'não consegui conferir o remoto' >&2; exit ${FICOU}; }`;
  return [
    `WT=${aspas(worktree)}`,
    `BRANCH=${aspas(branch)}`,
    'if ! cd "$WT" 2>/dev/null; then',
    `  REPO=${aspas(repo)}`,
    '  [ -n "$REPO" ] && cd "$REPO" 2>/dev/null && git rev-parse --git-dir >/dev/null 2>&1 || exit 0',
    '  git worktree prune || exit 1',
    '  git rev-parse --verify --quiet "refs/heads/$BRANCH" >/dev/null || exit 0',
    `  ${conferirRemoto}`,
    `  ${subiu('"refs/heads/$BRANCH"')}`,
    '  git branch -D "$BRANCH" >/dev/null || exit 1',
    '  exit 0',
    'fi',
    `[ -z "$(git status --porcelain)" ] || { echo 'mudança sem commit' >&2; exit ${FICOU}; }`,
    conferirRemoto,
    subiu('HEAD'),
    'COMUM=$(cd "$(git rev-parse --git-common-dir)" && pwd -P) || exit 1',
    'cd / || exit 1',
    'git --git-dir="$COMUM" worktree remove "$WT" || exit 1',
    'git --git-dir="$COMUM" branch -D "$BRANCH" >/dev/null || exit 1',
  ].join('\n');
}

/**
 * As três operações pelo runner da Carga (`run(maquina, script, { timeout })`). `pasta` muda onde os worktrees nascem
 * (os testes usam uma pasta temporária).
 */
export function criarWorktrees({ run, pasta = PASTA_DOS_WORKTREES }) {
  return {
    /** { worktree, branch, base, origem }, ou null se a pasta não é um clone git com origin. Lança se o git falhar. */
    async criar(maquina, { repo, branch, base }) {
      try {
        const saida = await run(maquina, scriptDoWorktree({ repo, branch, base, pasta }), { timeout: GIT_MS });
        const [worktree, baseUsada, origem] = saida.trim().split('\n').at(-1).split('\t');
        return { worktree, branch, base: baseUsada, origem };
      } catch (erro) {
        if (erro.codigo === SEM_GIT) return null;
        throw erro;
      }
    },
    /** O commit que subiu. Lança se o commit ou o push falhar. */
    async subir(maquina, { worktree, branch }) {
      return (await run(maquina, scriptDoFimDoTurno({ worktree, branch }), { timeout: GIT_MS })).trim().split('\n').at(-1);
    },
    /**
     * { removido: true }, ou { removido: false, motivo } quando a Máquina respondeu e o worktree ficou (trabalho que
     * não subiu, ou o git recusou, que sai com 1). Lança quando a Máquina não respondeu (o ssh sai com 255, o tempo
     * esgotado vem sem código). `repo`: o clone, para quando a pasta do worktree sumiu.
     */
    async limpar(maquina, { worktree, branch, repo }) {
      try {
        await run(maquina, scriptDaLimpeza({ worktree, branch, repo }), { timeout: GIT_MS });
        return { removido: true };
      } catch (erro) {
        if (erro.codigo === FICOU || erro.codigo === 1) return { removido: false, motivo: erro.message };
        throw erro;
      }
    },
  };
}
