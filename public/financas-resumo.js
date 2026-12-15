// O Resumo de Finanças (#/financas, quadros Web-Fin-Resumo e Cel-Fin-Resumo, gflexdev/financas#32 e #33): Para você, os
// quatro números do dia, o caixa projetado, os próximos 7 dias e, no celular, a lista das outras áreas. Puro, sem DOM: diz os textos e as
// contas sobre a Projeção (e o relatório dos Gastos da Casa no mês); o financas-view.js desenha.
import { contagemDaAba } from './financas-divergencias.js';
import { AREAS, dia, diasEntre, dinheiro, linhaDoAviso, mesDeHoje, plural, semAviso, soOMes, valorComSinal } from './financas.js';

/** Para você mostra no máximo tantos itens. */
export const ITENS_DE_PARA_VOCE = 5;
/** Os próximos dias da lista do Resumo. */
const DIAS_DA_LISTA = 7;
/** Até tantos por cento de diferença, o gasto está "no ritmo da média". */
const RITMO_IGUAL = 5;

export const TITULO_PARA_VOCE = (n) => (n ? `Para você, ${n}` : 'Para você');

/** Os Avisos de hoje (os que já chegaram ao celular), pelo prazo, até 5, como a tela os mostra (linhaDoAviso). */
export function paraVoce(p) {
  return p.avisos
    .filter((a) => a.from <= p.today)
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, ITENS_DE_PARA_VOCE)
    .map((a) => linhaDoAviso(a, p));
}

/** Nada para hoje: neutro. Com um Aviso que ainda vai chegar, diz quando; sem nenhum, o texto do "Sem Aviso" de antes. */
export function nadaParaVoce(p) {
  const proximo = p.avisos.filter((a) => a.from > p.today).sort((a, b) => a.from.localeCompare(b.from))[0];
  return {
    titulo: 'Nada precisa de você hoje',
    texto: proximo ? `O próximo Aviso chega em ${dia(proximo.from)}.` : semAviso(p).texto,
  };
}

const LISTA = new Intl.ListFormat('pt-BR', { type: 'conjunction' });
const NOME_DO_LADO = { casa: 'Casa', gflex: 'GFLEX' };

/**
 * O gasto do mês até hoje contra a média até o mesmo dia. `destaque` vai em negrito (sem cor, como a Diferença).
 * shortcut: a média até o dia é a do mês inteiro na proporção dos dias; troque pela média acumulada por dia quando o
 * serviço der a série dos Gastos (gflexdev/financas#48).
 */
export function ritmoDoGasto(total, media, hoje) {
  if (!media) return { destaque: '', texto: 'sem média dos 3 meses anteriores' };
  const [ano, mes, diaDoMes] = String(hoje).slice(0, 10).split('-').map(Number);
  const diasDoMes = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  const porcento = Math.round((total / (media * diaDoMes / diasDoMes) - 1) * 100);
  const ate = `média até o dia ${diaDoMes}`;
  if (Math.abs(porcento) < RITMO_IGUAL) return { destaque: '', texto: `no ritmo da ${ate}` };
  return porcento > 0 ? { destaque: `+${porcento}%`, texto: ` sobre a ${ate}` } : { destaque: `${-porcento}%`, texto: ` abaixo da ${ate}` };
}

/** O caixa de um lado hoje: a soma dos saldos das contas correntes (a Conta de passagem fica fora). */
function caixaDoLado(p, lado) {
  const contas = p.accounts.map((l) => l.account).filter((c) => c.side === lado && !c.passThrough);
  const comSaldo = contas.filter((c) => typeof c.balance === 'number');
  const semSaldo = contas.filter((c) => typeof c.balance !== 'number');
  const soma = comSaldo.reduce((s, c) => s + c.balance, 0);
  // shortcut: sem a variação desde ontem, que pede o saldo de ontem; entra com os saldos para trás (gflexdev/financas#47).
  let nota = plural(contas.length, 'conta', 'contas');
  if (!contas.length) nota = `nenhuma conta da ${NOME_DO_LADO[lado]}`;
  else if (semSaldo.length) nota = `sem o saldo da ${LISTA.format(semSaldo.map((c) => c.name))}`;
  return {
    id: lado, rotulo: `Caixa da ${NOME_DO_LADO[lado]} hoje`, valor: comSaldo.length ? dinheiro(soma) : '—', destaque: '', nota,
    negativo: comSaldo.length > 0 && Math.round(soma * 100) < 0, href: rotaDa('contas'),
  };
}

const rotaDa = (id) => AREAS.find((a) => a.id === id).rota;
const todosOsEventos = (p) => [...p.accounts.flatMap((l) => l.events), ...(p.unassigned ?? [])];

/** As faturas que vencem nos 30 dias da Projeção, de todas as contas. */
function faturas(p) {
  const lista = todosOsEventos(p).filter((e) => e.kind === 'fatura');
  const dias = [...new Set(lista.map((e) => e.date).sort())].map(dia);
  let nota = `nenhuma fatura até ${dia(p.until)}`;
  if (lista.length) nota = `${plural(lista.length, 'fatura', 'faturas')}, ${dias.length === 1 ? 'vence' : 'vencem'} ${dias.length > 3 ? `a partir de ${dias[0]}` : LISTA.format(dias)}`;
  return {
    id: 'faturas', rotulo: 'Faturas nos próximos 30 dias', valor: dinheiro(lista.reduce((s, e) => s - e.amount, 0)), destaque: '', nota,
    negativo: false, href: rotaDa('cartoes'),
  };
}

/** O gasto da Casa no mês. `gasto`: null (lendo), { erro } ou { relatorio } (GET /api/financas/gastos do mês de hoje). */
function gastoDoMes(p, gasto) {
  const base = { id: 'gasto', rotulo: `Gasto da Casa em ${soOMes(mesDeHoje(p))}`, negativo: false, href: rotaDa('gastos') };
  if (!gasto?.relatorio) return { ...base, valor: '—', destaque: '', nota: gasto?.erro ? 'não consegui ler os Gastos' : 'lendo os Gastos…' };
  const { destaque, texto } = ritmoDoGasto(gasto.relatorio.total, gasto.relatorio.average, p.today);
  return { ...base, valor: dinheiro(gasto.relatorio.total), destaque, nota: texto };
}

/** Os quatro números do dia, na ordem do quadro; cada um leva à área de onde ele vem. */
export const numerosDoDia = (p, gasto) => [caixaDoLado(p, 'casa'), caixaDoLado(p, 'gflex'), faturas(p), gastoDoMes(p, gasto)];

/** O que entra e sai nos próximos 7 dias, de todas as contas, pela data; e o total ("−R$ 439,90 no total"). */
export function proximos7Dias(p) {
  const nomes = new Map(p.accounts.map((l) => [l.account.ref, l.account.name]));
  const eventos = todosOsEventos(p)
    .filter((e) => diasEntre(p.today, e.date) <= DIAS_DA_LISTA)
    .sort((a, b) => a.date.localeCompare(b.date));
  return {
    linhas: eventos.map((e) => ({ dia: dia(e.date), titulo: e.title, conta: nomes.get(e.accountRef) ?? 'sem conta', valor: valorComSinal(e.amount) })),
    total: eventos.length ? `${dinheiro(eventos.reduce((s, e) => s + e.amount, 0))} no total` : '',
  };
}

/** No celular, o Resumo termina na lista das outras áreas, cada uma com uma nota curta quando a Projeção já diz algo. */
export function areasDoCelular(p, divergencias = null) {
  const notas = {
    divergencias: contagemDaAba(divergencias).nota,
    contas: plural(p.accounts.length, 'conta', 'contas'),
    gastos: soOMes(mesDeHoje(p)),
    compromissos: Array.isArray(p.commitments) && p.commitments.length ? plural(p.commitments.length, 'Compromisso', 'Compromissos') : '',
  };
  return AREAS.filter((a) => a.id !== 'resumo').map((a) => ({ id: a.id, nome: a.nome, rota: a.rota, nota: notas[a.id] ?? '' }));
}

/** As saídas grandes do caixa, que levam uma marca com o nome curto no gráfico. */
const SAIDA_GRANDE = new Set(['fatura', 'parcela']);
/** O nome curto de uma marca cabe em tantas letras (as palavras inteiras que couberem). */
const NOME_CURTO = 16;
const UM_DIA_MS = 86_400_000;

/** "a fatura do Cartão B" → "Fatura Cartão B"; "Sítio: 5ª parcela" → "Sítio"; cortado nas palavras que cabem. */
function nomeCurto(evento) {
  const nome = evento.kind === 'fatura' ? evento.title.replace(/^a fatura do\s+/i, 'Fatura ') : evento.title.split(':')[0];
  const palavras = nome.trim().split(/\s+/);
  let curto = palavras[0];
  for (const p of palavras.slice(1)) {
    if (`${curto} ${p}`.length > NOME_CURTO) break;
    curto = `${curto} ${p}`;
  }
  return curto;
}

/**
 * O caixa projetado de um lado (o gráfico em degraus do Resumo, gflexdev/financas#33): a soma dos saldos das contas
 * correntes com saldo, que muda no dia de cada evento. A Conta de passagem não soma o saldo, mas as saídas dela contam
 * (o dinheiro vem de uma conta corrente do lado). Devolve os dados do degraus() de financas-graficos.js e a frase do
 * leitor de tela; sem conta com saldo, só o `vazio`.
 * shortcut: as parcelas sem conta (Projeção.unassigned) ficam fora, porque não têm lado; entram quando tiverem plano.
 */
export function caixaProjetado(p, lado) {
  const nome = NOME_DO_LADO[lado];
  const doLado = p.accounts.filter((l) => l.account.side === lado);
  const comSaldo = doLado.filter((l) => !l.account.passThrough && typeof l.account.balance === 'number');
  if (!comSaldo.length) return { nome, vazio: `Nenhuma conta da ${nome} tem saldo ainda: informe o saldo ao agente para ver o caixa.` };
  const eventos = [...comSaldo, ...doLado.filter((l) => l.account.passThrough)]
    .flatMap((l) => l.events)
    .sort((a, b) => a.date.localeCompare(b.date));
  let y = Math.round(comSaldo.reduce((s, l) => s + l.account.balance, 0) * 100) / 100;
  // Um ponto por dia, com o saldo no fim do dia; o que já passou (ou é hoje) fica no ponto de hoje.
  const pontos = [{ x: 0, y, data: p.today, titulos: [] }];
  for (const e of eventos) {
    y = Math.round((y + e.amount) * 100) / 100;
    const data = e.date < p.today ? p.today : e.date;
    if (pontos.at(-1).data !== data) pontos.push({ x: diasEntre(p.today, data), data, titulos: [] });
    Object.assign(pontos.at(-1), { y }).titulos.push(e.title);
  }
  const fim = diasEntre(p.today, p.until);
  const rotuloX = (x) => dia(new Date(Date.parse(`${p.today}T12:00:00Z`) + x * UM_DIA_MS).toISOString());

  // Os trechos negativos: do primeiro dia negativo ao dia antes de voltar a zero ou mais.
  const trechos = [];
  let desde = null;
  for (const q of pontos) {
    const falta = Math.round(q.y * 100) < 0;
    if (falta && desde === null) desde = q.x;
    if (!falta && desde !== null) {
      trechos.push(desde === q.x - 1 ? `em ${rotuloX(desde)}` : `de ${rotuloX(desde)} a ${rotuloX(q.x - 1)}`);
      desde = null;
    }
  }
  if (desde !== null) trechos.push(`a partir de ${rotuloX(desde)}`);
  const menor = pontos.reduce((i, q, j) => (q.y < pontos[i].y ? j : i), 0);
  const noMenor = `o menor saldo é ${dinheiro(pontos[menor].y)}, em ${rotuloX(pontos[menor].x)}`;
  const frase = trechos.length
    ? `O caixa da ${nome} fica negativo ${LISTA.format(trechos)}; ${noMenor}.`
    : `O caixa da ${nome} não fica negativo nos próximos ${fim} dias; ${noMenor}.`;

  const destaques = [{ ponto: 0, texto: `hoje, ${dinheiro(pontos[0].y)}` }];
  if (menor) destaques.push({ ponto: menor, texto: `menor saldo: ${rotuloX(pontos[menor].x)}, ${dinheiro(pontos[menor].y)}` });
  return {
    nome,
    frase,
    pontos: pontos.map((q) => ({ x: q.x, y: q.y, valor: dinheiro(q.y), nota: q.titulos.join('; ') })),
    fim,
    rotuloX,
    marcas: eventos.filter((e) => SAIDA_GRANDE.has(e.kind) && e.amount < 0).map((e) => ({ x: Math.max(0, diasEntre(p.today, e.date)), nome: nomeCurto(e) })),
    destaques,
  };
}
