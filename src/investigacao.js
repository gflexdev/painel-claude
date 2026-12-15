// src/investigacao.js
// A Investigação de uma Divergência (spec-investigar-divergencia, 2 e 3; ADR 0008): o primeiro pedido da sessão (a
// skill e o retrato da Divergência) e as leituras do servidor `painel` dessa sessão. As leituras são travadas no código:
// não têm argumento, então só leem a Ação da sessão, e nenhuma escreve. Uma leitura nova (#175) entra em
// LEITURAS_DA_INVESTIGACAO (o servidor e a trava a leem dali) e em leiturasDaInvestigacao.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** O log da Investigação começa 30 min antes do pedido da Ação: o que ia mal antes de ela começar também conta. */
export const JANELA_ANTES_MS = 30 * 60_000;
/** As últimas linhas do log que vão à sessão (o contexto não estoura numa noite de ssh caindo). */
export const MAX_LINHAS_DO_LOG = 300;
export const ARQUIVO_DA_SKILL = fileURLToPath(new URL('../skills/investigar-divergencia/SKILL.md', import.meta.url));

/** As leituras, na ordem em que a skill as usa, com a descrição que o agente lê. */
export const LEITURAS_DA_INVESTIGACAO = Object.freeze([
  Object.freeze({ nome: 'historico_da_acao', descricao: 'O histórico da Ação desta Investigação: a Ação (regra, motivo, Changes, máquina, comando), cada transição com hora (UTC), porquê e regra, as sessões dela e a Ação que ela tentou de novo.' }),
  Object.freeze({ nome: 'log', descricao: 'O log do painel (JSON Lines) na janela da Ação, de 30 min antes do pedido até agora: só as linhas da Ação, da Raia dela, da máquina dela e o sono do Mac (mac.acordou, mac.dormiu).' }),
]);

/** A skill, lida do repositório: o painel a lê ao subir e a manda no primeiro pedido. */
export const lerSkill = (arquivo = ARQUIVO_DA_SKILL) => readFileSync(arquivo, 'utf8');

/** As regras que têm seção na skill: os títulos "### `chave`". */
export const secoesDasRegras = (skill) => [...skill.matchAll(/^### `([a-z_]+)`/gm)].map((m) => m[1]);

const iso = (ms) => (ms == null ? null : new Date(ms).toISOString());
const eventos = (historico) => historico.map((e) => ({ em: iso(e.em), de: e.de, para: e.para, porQue: e.porQue, regra: e.regra ?? null }));
const resumo = (a) => ({
  id: a.id, titulo: a.titulo, tipo: a.tipo, estado: a.estado, regra: a.regra ?? null, motivo: a.motivo, caixa: a.caixa, changes: a.changes,
  maquina: a.maquina, comando: a.comando, pedidaEm: iso(a.pedidaEm), nota: a.nota ?? null,
});

/** A Ação, para a Investigação: o retrato do primeiro pedido (`acao`, `historico`) e a leitura historico_da_acao. */
export function historicoDaInvestigacao(banco, a) {
  const velha = a.refeitaDe ? banco.lerAcao(a.refeitaDe) : null;
  return {
    acao: resumo(a),
    historico: eventos(banco.historicoDaAcao(a.id)),
    sessoes: banco.sessoesDaAcao(a.id).map((s) => ({ id: s.id, modo: s.modo, maquina: s.maquina, cwd: s.cwd, abertaEm: iso(s.abertaEm), encerradaEm: iso(s.encerradaEm) })),
    refeitaDe: velha && { ...resumo(velha), historico: eventos(banco.historicoDaAcao(velha.id)) },
    refeitaPor: banco.refeitaPor(a.id),
  };
}

/**
 * As leituras de uma sessão que investiga a Ação `acaoId`. Cada uma lança quando não consegue ler; o servidor devolve
 * o erro como resultado (src/ferramentas-painel.js), e isso já é um achado.
 * @param {{ acaoId: string, banco: object, lerLog: (filtros: object) => object[], raiaDe: (acao: object) => string | null,
 *   agora: () => number }} fontes
 */
export function leiturasDaInvestigacao({ acaoId, banco, lerLog, raiaDe, agora }) {
  const acao = () => {
    const a = banco.lerAcao(acaoId);
    if (!a) throw new Error('a Ação não existe mais no banco');
    return a;
  };
  return {
    historico_da_acao: () => historicoDaInvestigacao(banco, acao()),
    log() {
      const a = acao();
      const [desde, ate] = [a.pedidaEm - JANELA_ANTES_MS, agora()];
      const raia = raiaDe(a);
      // O sono do Mac (mac.acordou, mac.dormiu) não tem alvo e vale para toda Ação: o painel roda nele.
      const daAcao = (l) => l.acao === a.id || (raia != null && l.raia === raia) || (a.maquina != null && l.maquina === a.maquina)
        || String(l.evento).startsWith('mac.');
      const linhas = lerLog({ desde, ate }).filter(daAcao);
      return { desde: iso(desde), ate: iso(ate), total: linhas.length, linhas: linhas.slice(-MAX_LINHAS_DO_LOG) };
    },
  };
}

const horaZ = (texto) => `${texto.slice(11, 16)}Z`;
const changes = (cs) => cs.map((c) => (c.pr != null && c.pr !== c.change ? `#${c.change} (PR #${c.pr})` : `#${c.change}`)).join(', ') || 'nenhuma';

/**
 * O primeiro pedido da Investigação (a instrução do modo vem na frente, src/modos.js): a skill e o retrato da
 * Divergência. `acao` e `historico` como historico_da_acao os devolve.
 */
export function pedidoDaInvestigacao({ acao, historico, skill }) {
  const retrato = [
    '## A Divergência',
    `- Ação: ${acao.titulo} (id ${acao.id}, tipo ${acao.tipo}${acao.caixa ? `, caixa ${acao.caixa}` : ''})`,
    `- ${acao.regra ? `regra ${acao.regra}` : 'regra não gravada (Divergência de antes da regra): deduza pelo motivo e pelo histórico'}`,
    `- Motivo: ${acao.motivo ?? '—'}`,
    `- Changes: ${changes(acao.changes ?? [])}`,
    `- ${acao.maquina ? `máquina ${acao.maquina}` : 'sem máquina (não chegou a abrir)'}`,
    acao.comando && `- Comando: ${acao.comando}`,
    acao.pedidaEm && `- Pedida em ${acao.pedidaEm}`,
    '',
    '## O porquê de cada transição (UTC)',
    ...historico.map((e) => `- ${horaZ(e.em)} ${e.de ?? '∅'} → ${e.para}: ${e.porQue}`),
  ].filter((l) => l != null && l !== false);
  // O cabeçalho (name, description) é da skill como arquivo; ao agente vai só o texto.
  const texto = skill.replace(/^---\n[\s\S]*?\n---\n/, '').trim();
  return `${texto}\n\n${retrato.join('\n')}\n\nInvestigue esta Divergência seguindo o roteiro da skill.`;
}
