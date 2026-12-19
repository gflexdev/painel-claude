// src/trava-leitura.js
// A trava dos modos de leitura (Investigação e Análise, spec 3.3): para cada ferramenta que o agente vai usar, diz se
// passa (o resto segue como hoje: settings, modo auto, canUseTool), se pergunta (o cartão Permitir/Negar) ou se é
// recusada. Lista do que pode, não do que não pode: na dúvida, pergunta; nunca passa. Puro.
// O Bash é lido como o shell leria (zsh no Mac, bash na VPS): o que muda onde a aspa fecha ou o que o programa
// recebe (escape, expansão, subshell, chaves, comentário, heredoc, redireção para arquivo, fundo) pergunta antes de
// qualquer outra regra; o resto é partido em partes e palavras, e cada parte tem de estar na lista de leitura.
import { LEITURAS_DA_INVESTIGACAO } from './investigacao.js';

const RECUSADAS = new Set(['Write', 'Edit', 'NotebookEdit', 'EnterWorktree']);
const SUBAGENTE = new Set(['Agent', 'Task']);
/**
 * As ferramentas do servidor `painel` (src/ferramentas-painel.js): passam sem cartão. As leituras da Investigação
 * (só na sessão de uma Divergência) vêm da lista delas; outra ferramenta nova do servidor entra aqui (o teste confere).
 */
export const FERRAMENTAS_DO_PAINEL = Object.freeze(['entregar', 'propor_modo', 'propor_saida', 'abrir_filha', 'relatar', ...LEITURAS_DA_INVESTIGACAO.map((l) => l.nome)].map((n) => `mcp__painel__${n}`));
const LIVRES = new Set([
  'Read', 'Glob', 'Grep', 'WebFetch', 'WebSearch', 'TodoWrite', 'AskUserQuestion', 'Skill', 'ToolSearch', 'SubagentHandback',
  ...FERRAMENTAS_DO_PAINEL,
]);

/** Comandos que só leem, com qualquer argumento (redireção e expansão já foram barradas antes). */
const LEITURA = new Set(['ls', 'cat', 'head', 'tail', 'wc', 'grep', 'pwd', 'echo', 'printf', 'which', 'whoami', 'uname',
  'stat', 'du', 'df', 'cut', 'tr', 'diff', 'cmp', 'basename', 'dirname', 'realpath']);
const RG_SOLTAS = new Set(['-i', '-s', '-S', '-w', '-v', '-n', '-N', '-l', '-c', '-o', '-F', '-x', '-U', '-L', '-u', '-uu',
  '-uuu', '--hidden', '--no-ignore', '--files', '--follow', '--json', '--multiline']);
const RG_COM_VALOR = new Set(['-e', '-g', '--glob', '-t', '--type', '-T', '--type-not', '-A', '-B', '-C', '-m',
  '--max-count', '--max-depth']);
const FIND_SOLTAS = new Set(['-empty', '-print', '-print0', '-prune', '-not', '!', '-o', '-a', '-or', '-and', '(', ')',
  '-L', '-H']);
const FIND_COM_VALOR = new Set(['-name', '-iname', '-path', '-ipath', '-type', '-maxdepth', '-mindepth', '-mtime', '-mmin',
  '-newer', '-size']);
const GIT_LEITURA = new Set(['log', 'show', 'diff', 'status', 'blame', 'rev-parse', 'ls-files']);
const GIT_GRAVA = /^(?:--output(?:=|$)|-O|--open-files-in-pager|--ext-diff$)/;
const GIT_BRANCH = new Set(['-a', '-r', '-v', '-vv', '--list', '--show-current', '--all', '--remotes']);
const GH_GRUPOS = new Set(['pr', 'issue', 'run', 'repo', 'release']);
const GH_ACOES = new Set(['view', 'list', 'diff', 'checks', 'status']);
const DB_ACOES = new Set(['query', 'ls', 'show', 'test']);
/** O `env` e o `$ENV` do jq leem o ambiente do processo (do painel): isso pergunta. */
const JQ_AMBIENTE = /\$ENV|\benv\b/;

/** As únicas redireções aceitas: jogar fora a saída. */
const DESCARTE = '/dev/null';
const FIM_DE_PALAVRA = /[\s;|&]/;
/** Fora de aspas simples, estes caracteres mudam o que o programa recebe (escape, expansão, subshell, chaves). */
const EXPANSAO = new Set(['\\', '$', '`', '(', ')', '{', '}']);

const passa = () => ({ decisao: 'passa' });
const pergunta = (motivo) => ({ decisao: 'pergunta', motivo });
const recusa = (motivo) => ({ decisao: 'recusa', motivo });

/** A redireção que começa em `i` (o `>`), com o fd já lido em `palavra`: quantos caracteres ela ocupa, ou 0 se não é aceita. */
function redirecaoAceita(texto, i, palavra) {
  const resto = texto.slice(i);
  const fimOk = (n) => n >= resto.length || FIM_DE_PALAVRA.test(resto[n]);
  if ((palavra === '' || palavra === '2') && resto.startsWith(`>${DESCARTE}`) && fimOk(DESCARTE.length + 1)) return DESCARTE.length + 1;
  if (palavra === '2' && resto.startsWith('>&1') && fimOk(3)) return 3;
  return 0;
}

/**
 * O comando → { partes: [[palavras]] } ou { motivo } (pergunta). As palavras saem sem as aspas, como o programa as
 * recebe; partes vazias (linha em branco, `;` no fim) somem.
 */
function partesDoComando(texto) {
  const partes = [];
  let palavras = [];
  let palavra = '';
  let comecou = false;
  let citada = false; // a palavra teve aspas: o shell só lê como fd (`2>`) um número sem aspas
  let aspa = null;
  const fecharPalavra = () => {
    if (comecou) palavras.push(palavra);
    palavra = '';
    comecou = false;
    citada = false;
  };
  const fecharParte = () => {
    fecharPalavra();
    if (palavras.length) partes.push(palavras);
    palavras = [];
  };
  for (let i = 0; i < texto.length; i += 1) {
    const c = texto[i];
    if (aspa === "'") {
      if (c === "'") aspa = null;
      else palavra += c;
      continue;
    }
    if (EXPANSAO.has(c)) return { motivo: `o comando tem ${c} fora de aspas simples` };
    if (aspa === '"') {
      if (c === '"') aspa = null;
      else palavra += c;
      continue;
    }
    if (c === "'" || c === '"') {
      aspa = c;
      comecou = true;
      citada = true;
    } else if (c === '#' && !comecou) {
      return { motivo: 'o comando tem # (comentário)' };
    } else if (c === '\n' || c === ';') {
      fecharParte();
    } else if (c === '|') {
      if (texto[i + 1] === '|') i += 1;
      fecharParte();
    } else if (c === '&') {
      if (texto[i + 1] !== '&') return { motivo: 'o comando tem & (roda em segundo plano)' };
      i += 1;
      fecharParte();
    } else if (c === '<') {
      if (texto[i + 1] === '<' || texto[i + 1] === '>') return { motivo: `o comando tem <${texto[i + 1]}` };
      // `2<f`: o shell tira o número dos argumentos, e o parser os veria deslocados.
      if (comecou && !citada && /^\d+$/.test(palavra)) return { motivo: 'o comando redireciona um fd com <' };
      fecharPalavra();
    } else if (c === '>') {
      // Palavra com aspas colada no `>` ("2">f) é argumento, não fd: nunca é aceita como redireção.
      const tamanho = redirecaoAceita(texto, i, comecou ? (citada ? null : palavra) : '');
      if (!tamanho) return { motivo: 'o comando grava a saída num arquivo (>)' };
      palavra = '';
      comecou = false;
      citada = false;
      i += tamanho - 1;
    } else if (/\s/.test(c)) {
      fecharPalavra();
    } else {
      palavra += c;
      comecou = true;
    }
  }
  if (aspa) return { motivo: 'o comando tem aspas que não fecham' };
  fecharParte();
  return { partes };
}

/** As opções do rg e do find: cada uma da lista; as com valor levam a palavra seguinte junto. */
function opcoesPermitidas(argumentos, soltas, comValor, ehOpcao, { fimComDoisTracos = false } = {}) {
  for (let i = 0; i < argumentos.length; i += 1) {
    const arg = argumentos[i];
    // Só o rg para de ler opções no `--`; no find o `--` vem antes dos caminhos e o que segue ainda é expressão.
    if (arg === '--' && fimComDoisTracos) return null;
    if (!ehOpcao(arg)) continue;
    if (comValor.has(arg)) i += 1;
    else if (!soltas.has(arg) && !comValor.has(arg.split('=')[0])) return arg;
  }
  return null;
}

const opcaoDoRg = (arg) => arg.startsWith('-') && arg !== '-';
const opcaoDoFind = (arg) => arg.startsWith('-') || ['!', '(', ')'].includes(arg);

function decidirGit(palavras) {
  // `-C <pasta>` uma vez só muda a pasta; o subcomando que vem depois segue as mesmas regras.
  const [, opcao, pasta] = palavras;
  const comPasta = opcao === '-C' && pasta && !pasta.startsWith('-');
  const [sub, ...resto] = palavras.slice(comPasta ? 3 : 1);
  if (!sub || sub.startsWith('-')) return pergunta('git com opção antes do subcomando');
  if (GIT_LEITURA.has(sub)) {
    const grava = resto.find((arg) => GIT_GRAVA.test(arg));
    return grava ? pergunta(`git ${sub} com ${grava}`) : passa();
  }
  if (sub === 'branch') return resto.every((arg) => GIT_BRANCH.has(arg)) ? passa() : pergunta('git branch com argumento fora da lista de leitura');
  return pergunta(`git ${sub} não está na lista de leitura`);
}

function decidirSsh([, alias, ...remoto], profundidade) {
  if (!alias || alias.startsWith('-')) return pergunta('ssh com opção antes do host');
  if (!remoto.length) return pergunta('ssh sem comando abre um shell');
  // O ssh junta as palavras com espaço e o shell de lá lê de novo: a mesma regra vale para o comando inteiro.
  return decidirComando(remoto.join(' '), profundidade + 1);
}

function decidirParte(palavras, profundidade) {
  const [primeira] = palavras;
  if (primeira.includes('=')) return pergunta('variável antes do comando');
  if (primeira === 'cd') return palavras.length <= 2 ? passa() : pergunta('cd com mais de uma pasta');
  if (LEITURA.has(primeira)) return passa();
  if (primeira === 'jq') return palavras.some((arg) => JQ_AMBIENTE.test(arg)) ? pergunta('jq lendo o ambiente (env)') : passa();
  if (primeira === 'rg') {
    const fora = opcoesPermitidas(palavras.slice(1), RG_SOLTAS, RG_COM_VALOR, opcaoDoRg, { fimComDoisTracos: true });
    return fora ? pergunta(`rg ${fora} não está na lista de leitura`) : passa();
  }
  if (primeira === 'find') {
    const fora = opcoesPermitidas(palavras.slice(1), FIND_SOLTAS, FIND_COM_VALOR, opcaoDoFind);
    return fora ? pergunta(`find ${fora} não está na lista de leitura`) : passa();
  }
  if (primeira === 'git') return decidirGit(palavras);
  if (primeira === 'gh') return GH_GRUPOS.has(palavras[1]) && GH_ACOES.has(palavras[2]) ? passa() : pergunta('gh fora de view, list, diff, checks e status');
  if (primeira === 'db') return DB_ACOES.has(palavras[1]) ? passa() : pergunta(`db ${palavras[1] ?? ''} não está na lista de leitura`.trim());
  if (primeira === 'ssh') return decidirSsh(palavras, profundidade);
  return pergunta(`${primeira} não está na lista de leitura`);
}

/** Um comando inteiro do Bash (ou o comando remoto de um ssh): passa só se toda parte passar. */
function decidirComando(texto, profundidade = 0) {
  if (profundidade > 4) return pergunta('ssh dentro de ssh demais');
  const { partes, motivo } = partesDoComando(texto);
  if (motivo) return pergunta(motivo);
  if (!partes.length) return pergunta('comando vazio');
  for (const palavras of partes) {
    const decisao = decidirParte(palavras, profundidade);
    if (decisao.decisao !== 'passa') return decisao;
  }
  return passa();
}

/**
 * @param {string} toolName o nome da ferramenta (o do hook; o `PreSkillShellCommand` chama com 'Bash')
 * @param {object} toolInput a entrada dela
 * @returns {{ decisao: 'passa' | 'pergunta' | 'recusa', motivo?: string }}
 */
export function classificar(toolName, toolInput) {
  if (RECUSADAS.has(toolName)) return recusa(`${toolName} muda arquivo; só leitura`);
  if (SUBAGENTE.has(toolName)) return toolInput?.isolation ? recusa(`subagente com isolation (${toolInput.isolation}) foge da trava; só leitura`) : passa();
  if (LIVRES.has(toolName)) return passa();
  if (toolName === 'Bash') {
    const comando = toolInput?.command;
    return typeof comando === 'string' ? decidirComando(comando) : pergunta('Bash sem comando');
  }
  return pergunta(`${toolName} não está na lista de leitura`);
}
