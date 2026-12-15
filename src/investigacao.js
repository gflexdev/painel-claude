// src/investigacao.js
// A Investigação de uma Divergência (spec-investigar-divergencia, 2 e 3; ADR 0008): o primeiro pedido da sessão (a
// skill e o retrato da Divergência) e as leituras do servidor `painel` dessa sessão. As leituras são travadas no código:
// não têm argumento, então só leem a Ação da sessão, e nenhuma escreve. Uma leitura nova (#175) entra em
// LEITURAS_DA_INVESTIGACAO (o servidor e a trava a leem dali) e em leiturasDaInvestigacao.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { passoDaAcao } from './acoes-conferencia.js';
import { REGRAS_DE_ALARME } from './alarmes.js';
import { MAC_ID } from './config.js';
import { eventosDaSaida, rascunhosDaSaida } from './mesa-plugin.js';
import { describeTool } from './tools.js';

/** O log da Investigação começa 30 min antes do pedido da Ação: o que ia mal antes de ela começar também conta. */
export const JANELA_ANTES_MS = 30 * 60_000;
/** As últimas linhas do log que vão à sessão (o contexto não estoura numa noite de ssh caindo). */
export const MAX_LINHAS_DO_LOG = 300;
/** Os alarmes e as rodadas do Checkup que vão à sessão, os mais novos (uma noite de alarmes não estoura o contexto). 48 rodadas são 12 h de Checkup. */
export const MAX_ALARMES = 50;
export const MAX_CHECKUPS = 48;
/**
 * O transcript de cada sessão da Ação: os últimos itens (o fim é o que conta: o que ela fez por último e se terminou),
 * cada um com no máximo este tanto de caracteres. 40 × 1.200 dá ~48 KB por sessão no pior caso.
 */
export const MAX_ITENS_DO_TRANSCRIPT = 40;
export const MAX_TEXTO_DO_TRANSCRIPT = 1200;
/** Os eventos de cada PR que vão à sessão: os mais novos. */
export const MAX_EVENTOS_DO_PR = 30;
/** Os sonos e despertares que vão à sessão (os mais novos) e o tamanho do detalhe de cada um. */
export const MAX_EVENTOS_DO_SONO = 200;
const MAX_DETALHE_DO_SONO = 200;
/**
 * O `pmset -g log` passa de 10 MB e leva ~3 s: o awk deixa só Sleep, Wake e DarkWake (não o "Wake Requests").
 * shortcut: o tail guarda as ~2.000 últimas (umas 7 semanas a ~270 por semana); se a janela de uma Ação passar disso, filtrar pela data no awk.
 */
export const SCRIPT_DO_SONO = `pmset -g log | awk '$4 ~ /^(Sleep|Wake|DarkWake)$/ && $5 != "Requests"' | tail -n 2000`;
const TEMPO_DO_SONO_MS = 30_000;
export const ARQUIVO_DA_SKILL = fileURLToPath(new URL('../skills/investigar-divergencia/SKILL.md', import.meta.url));

/** As leituras, na ordem em que a skill as usa, com a descrição que o agente lê. */
export const LEITURAS_DA_INVESTIGACAO = Object.freeze([
  Object.freeze({ nome: 'historico_da_acao', descricao: 'O histórico da Ação desta Investigação: a Ação (regra, motivo, Changes, máquina, comando), cada transição com hora (UTC), porquê e regra, as sessões dela e a Ação que ela tentou de novo.' }),
  Object.freeze({ nome: 'log', descricao: 'O log do painel (JSON Lines) na janela da Ação, de 30 min antes do pedido até agora: só as linhas da Ação, da Raia dela, da máquina dela e o sono do Mac (mac.acordou, mac.dormiu).' }),
  Object.freeze({ nome: 'transcript_da_acao', descricao: 'O fim do transcript de cada sessão da Ação, lido na máquina dela: os pedidos, o texto do Claude, as ferramentas e os resultados (do resultado longo fica o fim), cortados. A sessão que não deu para ler traz o erro.' }),
  Object.freeze({ nome: 'devflow', descricao: 'O Dev-flow agora, pela medição da Mesa: as Sessões de passo da Raia e o passo desta Ação, os eventos de cada PR das Changes dela (horas em UTC) e os rascunhos de review na máquina dela. A parte que não deu para ler traz o erro.' }),
  Object.freeze({ nome: 'sono_do_mac', descricao: 'Os sonos e despertares do Mac (pmset: Sleep, Wake, DarkWake) na janela da Ação, horas em UTC, com o motivo de cada um.' }),
  Object.freeze({ nome: 'alarmes_e_checkups', descricao: 'Os alarmes do painel sobre a Raia, a máquina, as sessões ou o passo desta Ação (regra, alvo, detalhe, quando abriu e fechou; os ainda abertos também) e as rodadas do Checkup (gatilho, situação, achados) na janela da Ação, em ordem de hora (UTC).' }),
]);

/** A skill, lida do repositório: o painel a lê ao subir e a manda no primeiro pedido. */
export const lerSkill = (arquivo = ARQUIVO_DA_SKILL) => readFileSync(arquivo, 'utf8');

/** As regras que têm seção na skill: os títulos "### `chave`". */
export const secoesDasRegras = (skill) => [...skill.matchAll(/^### `([a-z_]+)`/gm)].map((m) => m[1]);

/** "2026-12-13 19:05:12 -0300 Sleep␠␠␠\tEntering…": a hora com o fuso do Mac, o tipo e o motivo. */
const LINHA_DO_PMSET = /^(\d{4}-\d\d-\d\d) (\d\d:\d\d:\d\d) ([+-]\d\d)(\d\d) (Sleep|Wake|DarkWake) *\t(.*)$/;

/** A saída do SCRIPT_DO_SONO → [{ em (ms), tipo, detalhe }], em ordem de hora; a linha que não casa fica de fora. */
export function sonosDoPmset(texto) {
  return String(texto).split('\n').flatMap((linha) => {
    const m = LINHA_DO_PMSET.exec(linha);
    if (!m) return [];
    const em = Date.parse(`${m[1]}T${m[2]}${m[3]}:${m[4]}`);
    return Number.isFinite(em) ? [{ em, tipo: m[5], detalhe: m[6].trim().slice(0, MAX_DETALHE_DO_SONO) }] : [];
  }).sort((x, y) => x.em - y.em);
}

// O cortar de src/checkup.js não serve aqui: checkup.js importa motor.js, que importa este arquivo.
const doComeco = (t) => (t.length > MAX_TEXTO_DO_TRANSCRIPT ? `${t.slice(0, MAX_TEXTO_DO_TRANSCRIPT - 1)}…` : t);
const doFim = (t) => (t.length > MAX_TEXTO_DO_TRANSCRIPT ? `…${t.slice(-(MAX_TEXTO_DO_TRANSCRIPT - 1))}` : t);
const blocos = (conteudo) => (Array.isArray(conteudo) ? conteudo : typeof conteudo === 'string' ? [{ type: 'text', text: conteudo }] : []);
const textoDe = (conteudo) => blocos(conteudo).filter((b) => b?.type === 'text').map((b) => b.text).join('\n').trim();

/**
 * As mensagens de uma sessão (getSessionMessages, ou mensagensDoJsonl na VPS) → [{ tipo, texto, erro? }]: `pedido`,
 * `claude`, `ferramenta` e `resultado`. O lembrete do sistema (texto que abre com "<"), a linha meta (o corpo da skill) e
 * o que é de um subagente ficam de fora, como em itensDoHistorico (src/motor-eventos.js).
 */
export function itensDoTranscript(mensagens) {
  return (mensagens ?? []).flatMap((m) => {
    if (m?.isMeta === true || m?.parent_tool_use_id) return [];
    const conteudo = m?.message?.content;
    if (m?.type === 'assistant') {
      return blocos(conteudo).flatMap((b) => {
        if (b?.type === 'text' && b.text?.trim()) return [{ tipo: 'claude', texto: doComeco(b.text.trim()) }];
        if (b?.type === 'tool_use') return [{ tipo: 'ferramenta', texto: doComeco(describeTool(b.name, b.input)) }];
        return [];
      });
    }
    if (m?.type !== 'user') return [];
    return blocos(conteudo).flatMap((b) => {
      if (b?.type === 'tool_result') return [{ tipo: 'resultado', texto: doFim(textoDe(b.content)), ...(b.is_error && { erro: true }) }];
      if (b?.type === 'text' && b.text?.trim() && !b.text.trimStart().startsWith('<')) return [{ tipo: 'pedido', texto: doComeco(b.text.trim()) }];
      return [];
    });
  });
}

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
 *   agora: () => number, rodarNoMac: (script: string, opcoes: object) => Promise<string>,
 *   lerMensagens: (sessao: object) => Promise<object[]>, medicao: { passosAgora: Function, rodar: Function } }} fontes
 *   `lerMensagens` lê na máquina da sessão (src/motor.js); `medicao` é a da Mesa (src/mesa-medicao.js)
 */
export function leiturasDaInvestigacao({ acaoId, banco, lerLog, raiaDe, agora, rodarNoMac, lerMensagens, medicao }) {
  const acao = () => {
    const a = banco.lerAcao(acaoId);
    if (!a) throw new Error('a Ação não existe mais no banco');
    return a;
  };
  /** A janela da Ação: de 30 min antes do pedido até agora. */
  const janela = (a) => [a.pedidaEm - JANELA_ANTES_MS, agora()];
  return {
    historico_da_acao: () => historicoDaInvestigacao(banco, acao()),
    log() {
      const a = acao();
      const [desde, ate] = janela(a);
      const raia = raiaDe(a);
      // O sono do Mac (mac.acordou, mac.dormiu) não tem alvo e vale para toda Ação: o painel roda nele.
      const daAcao = (l) => l.acao === a.id || (raia != null && l.raia === raia) || (a.maquina != null && l.maquina === a.maquina)
        || String(l.evento).startsWith('mac.');
      const linhas = lerLog({ desde, ate }).filter(daAcao);
      return { desde: iso(desde), ate: iso(ate), total: linhas.length, linhas: linhas.slice(-MAX_LINHAS_DO_LOG) };
    },
    async transcript_da_acao() {
      // A própria Investigação também pertence à Ação: ela não lê a si mesma.
      const sessoes = banco.sessoesDaAcao(acao().id).filter((s) => s.modo !== 'investigacao');
      return {
        sessoes: await Promise.all(sessoes.map(async (s) => {
          const base = { sessao: s.id, maquina: s.maquina, modo: s.modo };
          try {
            const itens = itensDoTranscript(await lerMensagens(s));
            return { ...base, abertaEm: iso(s.abertaEm), encerradaEm: iso(s.encerradaEm), total: itens.length, itens: itens.slice(-MAX_ITENS_DO_TRANSCRIPT) };
          } catch (erro) {
            return { ...base, erro: erro.message };
          }
        })),
      };
    },
    async devflow() {
      const a = acao();
      const raia = raiaDe(a);
      if (!raia) throw new Error('a Ação está sem Raia na Mesa');
      /** Cada parte lida à parte: a que falha vira { erro }, e as outras chegam. */
      const parte = async (ler) => {
        try {
          return await ler();
        } catch (erro) {
          return { erro: erro.message };
        }
      };
      const prs = [...new Set((a.changes ?? []).map((c) => c.pr).filter((pr) => pr != null))];
      const [passos, eventosDosPrs, rascunhos] = await Promise.all([
        parte(() => medicao.passosAgora(raia)),
        Promise.all(prs.map((pr) => parte(async () => eventosDaSaida(await medicao.rodar(raia, MAC_ID, 'eventos', { pr }))
          .slice(-MAX_EVENTOS_DO_PR).map((e) => ({ ...e, em: iso(e.em) }))))),
        a.maquina ? parte(async () => rascunhosDaSaida(await medicao.rodar(raia, a.maquina, 'rascunhos'))) : null,
      ]);
      return {
        raia, passos, passoDaAcao: Array.isArray(passos) ? passoDaAcao(a, passos) : null,
        eventos: Object.fromEntries(prs.map((pr, i) => [pr, eventosDosPrs[i]])), rascunhos,
      };
    },
    async sono_do_mac() {
      const [desde, ate] = janela(acao());
      const sonos = sonosDoPmset(await rodarNoMac(SCRIPT_DO_SONO, { timeout: TEMPO_DO_SONO_MS })).filter((e) => e.em >= desde && e.em <= ate);
      return { desde: iso(desde), ate: iso(ate), total: sonos.length, eventos: sonos.slice(-MAX_EVENTOS_DO_SONO).map((e) => ({ ...e, em: iso(e.em) })) };
    },
    alarmes_e_checkups() {
      const a = acao();
      const [desde, ate] = janela(a);
      // Os alarmes desta Ação: o alvo é a Raia, a máquina ou uma sessão dela; o do passo sem sinal leva o título dela.
      const alvos = new Set([raiaDe(a), a.maquina, ...banco.sessoesDaAcao(a.id).map((s) => s.id)].filter(Boolean));
      const daAcao = (l) => alvos.has(l.alvo) || l.rotulo === a.titulo;
      // O banco devolve do mais novo ao mais antigo: os mais novos ficam, e vão em ordem de hora, como o log.
      return {
        desde: iso(desde),
        ate: iso(ate),
        alarmes: banco.alarmesDesde(desde, MAX_ALARMES * 4).filter(daAcao).slice(0, MAX_ALARMES).reverse().map((l) => ({
          regra: REGRAS_DE_ALARME[l.regra] ?? l.regra, alvo: l.rotulo, detalhe: l.detalhe, abertoEm: iso(l.abertoEm), fechadoEm: iso(l.fechadoEm),
        })),
        // Os achados do Checkup não têm alvo fixo (texto do agente): vão todos os da janela.
        checkups: banco.checkupsDesde(desde, MAX_CHECKUPS).reverse().map((c) => ({ em: iso(c.em), gatilho: c.gatilho, situacao: c.situacao, erro: c.erro, achados: c.achados })),
      };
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
