// src/mapa.js
// A Spec da demanda e o Mapa da demanda (#250, GLOSSARY): a issue do GitHub `dono/repo#N` que a Demanda guarda, e os
// Tickets (as sub-issues dela) lidos do GitHub pelo `gh` do Mac do painel a cada abertura da página, nunca guardados.
// O estado de cada Ticket é o do GitHub: fechado é feito; aberto com algum bloqueio nativo aberto é bloqueado (por
// eles); o resto é livre. O fechado como não planejado ou duplicado não é Ticket da Spec e sai do Mapa.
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
const CONSULTA = `query($o: String!, $r: String!, $n: Int!) { repository(owner: $o, name: $r) { issue(number: $n) {
  number title url subIssues(first: 100) { nodes { number title url state stateReason repository { nameWithOwner }
  assignees(first: 10) { nodes { login } } blockedBy(first: 50) { nodes { number state repository { nameWithOwner } } }
  closedByPullRequestsReferences(first: 5, includeClosedPrs: true) { nodes { number url state } } } } } } }`;

/** O script do `gh` (o dono e o repo vão como texto, `-f`, para um nome só de dígitos não virar número). */
export function scriptDoMapa(spec) {
  const { dono, repo, numero } = partes(spec);
  return `gh api graphql -f query=${aspas(CONSULTA)} -f o=${aspas(dono)} -f r=${aspas(repo)} -F n=${numero}`;
}

/** O PR de um Ticket: o mergeado, senão o aberto; o fechado sem merge não conta. */
const prDe = (nodes) => {
  const pr = nodes.find((p) => p.state === 'MERGED') ?? nodes.find((p) => p.state === 'OPEN');
  return pr ? { numero: pr.number, url: pr.url } : null;
};

/** A resposta do GraphQL → o Mapa. `#N` quando a issue é do repositório da Spec; senão `dono/repo#N`. */
export function mapaDoGitHub(json, spec) {
  const issue = json?.data?.repository?.issue;
  if (!issue) throw new Error(`a issue ${spec} não existe ou o gh do Mac não a enxerga`);
  const { dono, repo } = partes(spec);
  const rotulo = (n) => (n.repository.nameWithOwner.toLowerCase() === `${dono}/${repo}`.toLowerCase() ? `#${n.number}` : `${n.repository.nameWithOwner}#${n.number}`);
  const tickets = issue.subIssues.nodes.filter((t) => !(t.state === 'CLOSED' && FORA_DO_MAPA.has(t.stateReason))).map((t) => {
    const bloqueadoPor = t.state === 'OPEN' ? t.blockedBy.nodes.filter((b) => b.state === 'OPEN').map(rotulo) : [];
    return {
      rotulo: rotulo(t),
      titulo: t.title,
      url: t.url,
      estado: t.state === 'CLOSED' ? 'feito' : bloqueadoPor.length ? 'bloqueado' : 'livre',
      bloqueadoPor,
      responsaveis: t.assignees.nodes.map((a) => a.login),
      pr: prDe(t.closedByPullRequestsReferences.nodes),
    };
  });
  return { spec: { texto: spec, numero: issue.number, titulo: issue.title, url: issue.url }, tickets };
}

/** O motivo da falha em uma linha, para o bloco do Mapa (o runner já diz "demorou demais" e "o Mac dormiu"). */
export function motivoDoMapa(error, spec) {
  const texto = `${error.stderr ?? ''}\n${error.message}`;
  if (/Could not resolve to an Issue/i.test(texto)) return `a issue ${spec} não existe`;
  if (/Could not resolve to a Repository/i.test(texto)) return `o repositório de ${spec} não existe ou o gh do Mac não tem acesso a ele`;
  if (error.codigo === 127 || /gh: (command )?not found/.test(texto)) return 'o gh não está instalado no Mac';
  if (/gh auth login|GH_TOKEN/.test(texto)) return 'o gh do Mac está sem login';
  return error.message.replace(/^gh:\s*/, '').replace(/[.\s]+$/, '') || 'o gh falhou';
}

/** Lê o Mapa da Spec pelo runner, no Mac do painel. Lança Error com o motivo para a pessoa. */
export async function lerMapa({ run, spec }) {
  let json;
  try {
    json = JSON.parse(await run({ id: MAC_ID, tipo: 'mac' }, scriptDoMapa(spec), { timeout: LER_MS }));
  } catch (error) {
    throw new Error(error instanceof SyntaxError ? 'o gh do Mac respondeu algo que não é JSON' : motivoDoMapa(error, spec));
  }
  return mapaDoGitHub(json, spec);
}
