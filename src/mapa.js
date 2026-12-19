// src/mapa.js
// A Spec da demanda e o Mapa da demanda (#250, GLOSSARY): a issue do GitHub `dono/repo#N` que a Demanda guarda, e os
// Tickets (as sub-issues dela) lidos do GitHub pelo `gh` do Mac do painel a cada abertura da página, nunca guardados.
// O estado de cada Ticket é o do GitHub: fechado é feito; aberto com algum bloqueio nativo aberto é bloqueado (por
// eles); o resto é livre. O fechado como não planejado ou duplicado não é Ticket da Spec e sai do Mapa. O PR de um
// Ticket é o da branch da filha dele (#251), lido junto; sem filha (ou sem PR na branch dela), o que fecha o Ticket.
import { MAC_ID } from './config.js';
import { aspas } from './remoto.js';

const SPEC = /^([A-Za-z0-9][A-Za-z0-9-]{0,38})\/([\w.-]{1,100})#([1-9]\d{0,8})$/;
const LER_MS = 20_000;
const FORA_DO_MAPA = new Set(['NOT_PLANNED', 'DUPLICATE']);

/** O texto do dono → `dono/repo#N` limpo, ou null quando vem vazio. Lança Error com a mensagem para a pessoa. */
export function specDe(valor) {
  const texto = typeof valor === 'string' ? valor.trim() : '';
  if (!texto) return null;
  if (!SPEC.test(texto)) throw new Error('a Spec deve ser a issue no formato dono/repo#N');
  return texto;
}

/** `dono/repo#N` → { dono, repo, numero }. */
const partes = (spec) => {
  const [, dono, repo, numero] = SPEC.exec(spec);
  return { dono, repo, numero: Number(numero) };
};

/** O endereço da issue no GitHub (vai na resposta: a interface não monta endereço de fora). */
export const enderecoDaSpec = (spec) => {
  const { dono, repo, numero } = partes(spec);
  return `https://github.com/${dono}/${repo}/issues/${numero}`;
};

// Uma página só basta: 100 sub-issues e 50 bloqueios por issue são os tetos do próprio GitHub. Dos PRs, 5 por Ticket.
const TICKETS = `repository(owner: $o, name: $r) { issue(number: $n) {
  number title url subIssues(first: 100) { nodes { number title url state stateReason repository { nameWithOwner }
  assignees(first: 10) { nodes { login } } blockedBy(first: 50) { nodes { number state repository { nameWithOwner } } }
  closedByPullRequestsReferences(first: 5, includeClosedPrs: true) { nodes { number url state } } } } } }`;
// O PR da branch de cada filha, no repositório do Ticket dela: `p<i>`, com o dono, o repo e a branch em variáveis.
const DA_BRANCH = (i) => `p${i}: repository(owner: $o${i}, name: $r${i}) { pullRequests(headRefName: $b${i}, first: 5, states: [OPEN, MERGED]) { nodes { number url state } } }`;

/** `dono/repo#N` → { dono, repo, numero }, sem diferença de maiúsculas no dono e no repo para comparar. */
const doTicket = (ticket) => {
  const [repo, numero] = ticket.split('#');
  const [dono, nome] = repo.split('/');
  return { dono, repo: nome, numero: Number(numero) };
};
const mesmoTicket = (a, b) => a.toLowerCase() === b.toLowerCase();

/**
 * As branches das filhas de Ticket da Demanda (do banco, em ordem de abertura): a da mais nova de cada Ticket.
 * @param {{ ticket?: string | null, branch?: string | null }[]} sessoes
 * @returns {{ ticket: string, branch: string }[]}
 */
export function branchesDasFilhas(sessoes) {
  const porTicket = new Map();
  for (const s of sessoes) if (s.ticket && s.branch) porTicket.set(s.ticket.toLowerCase(), { ticket: s.ticket, branch: s.branch });
  return [...porTicket.values()];
}

/** O script do `gh` (os nomes vão como texto, `-f`, para um nome só de dígitos não virar número). */
export function scriptDoMapa(spec, branches = []) {
  const { dono, repo, numero } = partes(spec);
  const declaracoes = branches.map((_, i) => `, $o${i}: String!, $r${i}: String!, $b${i}: String!`).join('');
  const consulta = `query($o: String!, $r: String!, $n: Int!${declaracoes}) { ${[TICKETS, ...branches.map((_, i) => DA_BRANCH(i))].join(' ')} }`;
  const variaveis = branches.map(({ ticket, branch }, i) => {
    const t = doTicket(ticket);
    return ` -f o${i}=${aspas(t.dono)} -f r${i}=${aspas(t.repo)} -f b${i}=${aspas(branch)}`;
  }).join('');
  return `gh api graphql -f query=${aspas(consulta)} -f o=${aspas(dono)} -f r=${aspas(repo)} -F n=${numero}${variaveis}`;
}

/** O PR de um Ticket: o mergeado, senão o aberto; o fechado sem merge não conta. */
const prDe = (nodes) => {
  const pr = nodes.find((p) => p.state === 'MERGED') ?? nodes.find((p) => p.state === 'OPEN');
  return pr ? { numero: pr.number, url: pr.url } : null;
};

/**
 * A resposta do GraphQL → o Mapa. `#N` quando a issue é do repositório da Spec; senão `dono/repo#N`. `ref` é sempre
 * `dono/repo#N`, o formato do Ticket gravado na filha.
 */
export function mapaDoGitHub(json, spec, branches = []) {
  const issue = json?.data?.repository?.issue;
  if (!issue) throw new Error(`a issue ${spec} não existe ou o gh do Mac não a enxerga`);
  const { dono, repo } = partes(spec);
  const rotulo = (n) => (n.repository.nameWithOwner.toLowerCase() === `${dono}/${repo}`.toLowerCase() ? `#${n.number}` : `${n.repository.nameWithOwner}#${n.number}`);
  const prDaFilha = (ref) => {
    const i = branches.findIndex((b) => mesmoTicket(b.ticket, ref));
    return i < 0 ? null : prDe(json.data[`p${i}`]?.pullRequests.nodes ?? []);
  };
  const tickets = issue.subIssues.nodes.filter((t) => !(t.state === 'CLOSED' && FORA_DO_MAPA.has(t.stateReason))).map((t) => {
    const bloqueadoPor = t.state === 'OPEN' ? t.blockedBy.nodes.filter((b) => b.state === 'OPEN').map(rotulo) : [];
    const ref = `${t.repository.nameWithOwner}#${t.number}`;
    return {
      rotulo: rotulo(t),
      ref,
      titulo: t.title,
      url: t.url,
      estado: t.state === 'CLOSED' ? 'feito' : bloqueadoPor.length ? 'bloqueado' : 'livre',
      bloqueadoPor,
      responsaveis: t.assignees.nodes.map((a) => a.login),
      pr: prDaFilha(ref) ?? prDe(t.closedByPullRequestsReferences.nodes),
    };
  });
  return { spec: { texto: spec, numero: issue.number, titulo: issue.title, url: issue.url }, tickets };
}

/** O motivo da falha em uma linha, para o bloco do Mapa (o runner já diz "demorou demais" e "o Mac dormiu"). */
export function motivoDoMapa(error, spec) {
  const texto = `${error.stderr ?? ''}\n${error.message}`;
  // Tentar de novo não resolve estas: o motivo já diz o passo.
  if (/Could not resolve to an Issue/i.test(texto)) return `a issue ${spec} não existe; troque a Spec no ⋯ da Demanda`;
  if (/Could not resolve to a Repository/i.test(texto)) return `o repositório de ${spec} não existe ou o gh do Mac não tem acesso a ele; confira a Spec no ⋯ da Demanda ou o acesso do gh`;
  if (error.codigo === 127 || /gh: (command )?not found/.test(texto)) return 'o gh não está instalado no Mac; instale-o (brew install gh) e tente de novo';
  if (/gh auth login|GH_TOKEN/.test(texto)) return 'o gh do Mac está sem login; rode gh auth login no Mac e tente de novo';
  return error.message.replace(/^gh:\s*/, '').replace(/[.\s]+$/, '') || 'o gh falhou';
}

/**
 * Lê o Mapa da Spec pelo runner, no Mac do painel, com o PR da branch de cada filha (`branches`, de branchesDasFilhas).
 * Lança Error com o motivo para a pessoa.
 */
export async function lerMapa({ run, spec, branches = [] }) {
  let json;
  try {
    json = JSON.parse(await run({ id: MAC_ID, tipo: 'mac' }, scriptDoMapa(spec, branches), { timeout: LER_MS }));
  } catch (error) {
    throw new Error(error instanceof SyntaxError ? 'o gh do Mac respondeu algo que não é JSON' : motivoDoMapa(error, spec));
  }
  return mapaDoGitHub(json, spec, branches);
}

/** Assume o Ticket `dono/repo#N` no GitHub pelo `gh` do Mac (#251): o dono passa a ser o responsável. Lança com o motivo. */
export async function assumirTicket({ run, ticket }) {
  const { dono, repo, numero } = doTicket(ticket);
  try {
    await run({ id: MAC_ID, tipo: 'mac' }, `gh issue edit ${numero} --repo ${aspas(`${dono}/${repo}`)} --add-assignee @me`, { timeout: LER_MS });
  } catch (error) {
    throw new Error(`não consegui assumir a issue ${ticket}: ${motivoDoMapa(error, ticket)}`);
  }
}
