// A visão Finanças (#/financas): o dinheiro da Casa e da GFLEX nos próximos 30 dias, lido do serviço `financas` pelo Mac
// (src/financas.js). Puro, sem DOM: diz os textos e as contas; o financas-view.js desenha.
// Valores em reais. As ações são o Enviar extrato das Contas manuais e, nos Gastos do mês, o Corrigir e o Classificar de
// uma Transação; o resto só mostra. Entrada e saída levam só o sinal, sem cor.
import { quandoFoi } from './projetos.js';

export const ENDERECO_DE_FINANCAS = '#/financas';

/**
 * As áreas da visão (gflexdev/financas#30), na ordem das abas, cada uma com a sua rota. `vazio` é o estado da área cujo
 * conteúdo não veio; Extrato, Cartões e Divergências desenham o vazio delas (sem Transação, sem cartão, nada na fila).
 */
export const AREAS = Object.freeze([
  { id: 'resumo', nome: 'Resumo' },
  { id: 'contas', nome: 'Contas' },
  { id: 'extrato', nome: 'Extrato' },
  {
    id: 'gastos', nome: 'Gastos',
    // Só antes da primeira leitura: depois, o painel largo mostra os Gastos do mês e o celular a subtela de leitura (#35).
    vazio: { titulo: 'Os Gastos ainda não foram lidos', texto: 'Eles aparecem aqui quando o serviço de Finanças responder; o painel tenta de novo a cada minuto.' },
  },
  { id: 'cartoes', nome: 'Cartões' },
  {
    id: 'compromissos', nome: 'Compromissos',
    vazio: { titulo: 'Nenhum Compromisso ainda', texto: 'Os Compromissos com parcelas entram conversando com o agente de Finanças.' },
  },
  { id: 'divergencias', nome: 'Divergências' },
].map((a) => Object.freeze({ ...a, rota: a.id === 'resumo' ? ENDERECO_DE_FINANCAS : `${ENDERECO_DE_FINANCAS}/${a.id}` })));

// O filtro do Extrato vai depois do `?` (#/financas/extrato?conta=…).
const ROTA_DE_AREA = new RegExp(`^#/financas(?:/(${AREAS.slice(1).map((a) => a.id).join('|')}))?/?(?:\\?[^#]*)?$`);

/** O endereço é o de Finanças (uma das áreas, ou o link de cadastro da Chave: #/financas/chave/<código>)? */
export const ehFinancas = (hash) => ROTA_DE_AREA.test(hash ?? '') || /^#\/financas\/chave\/[\w-]+\/?$/.test(hash ?? '');

/** A área que o endereço abre; o Resumo, a casa da visão, para #/financas e o resto. */
export const areaDoEndereco = (hash) => ROTA_DE_AREA.exec(hash ?? '')?.[1] ?? 'resumo';

/** Os campos do endereço que levam a um item de cada área (o "ir até lá" de Para você e das Divergências, #45). */
const ALVOS_DA_AREA = Object.freeze({ contas: ['conta', 'conexao'], compromissos: ['financiamento', 'contaFixa', 'compromisso'] });
/** O item que o endereço pede (`conta:<ref>`, `conexao:<id>`, `financiamento:<id>`, `contaFixa:<id>`, `compromisso:<id>`), ou null. */
export function alvoDoEndereco(hash) {
  const campos = ALVOS_DA_AREA[areaDoEndereco(hash)];
  if (!campos) return null;
  const consulta = new URLSearchParams(String(hash).split('?')[1] ?? '');
  const campo = campos.find((c) => consulta.get(c));
  const valor = campo ? consulta.get(campo) : '';
  return campo && valor.length <= 200 ? `${campo}:${valor}` : null;
}

/** "Todos" os cartões: a área Cartões sem o parâmetro. */
export const TODOS_OS_CARTOES = 'todos';
/** O endereço da área Cartões num cartão (`?cartao=<ref>`); sem cartão, ou Todos, a área. */
export const enderecoDoCartao = (ref) => {
  const rota = rotaDaArea('cartoes');
  return !ref || ref === TODOS_OS_CARTOES ? rota : `${rota}?cartao=${encodeURIComponent(ref)}`;
};
/**
 * O cartão de um evento de fatura da Projeção: o serviço põe o ref no id (`fatura:<ref do cartão>:<AAAA-MM>`, a fatura
 * do Open Finance); a Fatura importada (`fatura:<id da Fatura>`) não o traz, e fica ''.
 */
export const cartaoDaFatura = (evento) => (evento?.kind === 'fatura' ? /^fatura:((?:pluggy|manual):.+):\d{4}-\d{2}$/.exec(evento.id ?? '')?.[1] ?? '' : '');

/** A rota de uma área (`#/financas/<área>`). */
export const rotaDaArea = (id) => AREAS.find((a) => a.id === id).rota;

/** O código do link de cadastro da Chave, ou ''. */
export const codigoDaChave = (hash) => /^#\/financas\/chave\/([\w-]+)\/?$/.exec(hash ?? '')?.[1] ?? '';

const NBSP = '\u00a0';
const MENOS = '−';
/** Saldo com mais de tantos dias já não diz se falta dinheiro: a tela avisa. */
export const DIAS_DE_SALDO_ANTIGO = 10;
/** As parcelas de um Compromisso que a tela lista (as próximas); o resto vira uma linha de conta. */
export const PARCELAS_LISTADAS = 6;

const REAIS = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const NUMERO = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const INTEIRO = new Intl.NumberFormat('pt-BR');
/** A soma de valores em reais, feita em centavos (0,1 + 0,2 dá 0,3); o que não é número conta zero. */
export const soma = (valores) => valores.reduce((total, v) => total + Math.round(Number(v ?? 0) * 100), 0) / 100;
export const plural = (n, um, varios) => `${INTEIRO.format(n)}${NBSP}${n === 1 ? um : varios}`;

/** O valor grande dos números do dia: só pode quebrar entre o "R$" e o número, nunca no meio dos dígitos. */
export const quebraNoSimbolo = (valor) => String(valor).replace(NBSP, ' ');

/** "R$ 4.712,00"; negativo com o sinal de menos de verdade: "−R$ 4.712,00". */
export function dinheiro(valor) {
  const texto = REAIS.format(Math.abs(valor)).replace(/\s/g, NBSP);
  return valor < 0 && Math.round(Math.abs(valor) * 100) > 0 ? `${MENOS}${texto}` : texto;
}

/** O valor de uma linha da tabela, sem o R$ e com o sinal: "+12.000,00", "−5.230,00". */
export function valorComSinal(valor) {
  const texto = NUMERO.format(Math.abs(valor));
  if (Math.round(Math.abs(valor) * 100) === 0) return texto;
  return `${valor < 0 ? MENOS : '+'}${texto}`;
}

/** Um saldo na coluna Saldo da tabela: "−4.267,00" ou "12.868,00"; sem saldo, o traço. */
export const saldoNaTabela = (valor) => (valor === null || valor === undefined ? '—' : `${valor < 0 ? MENOS : ''}${NUMERO.format(Math.abs(valor))}`);

/** "2026-12-20" → "20/12"; "2026-12-31T…" também. */
export function dia(data) {
  const [, m, d] = String(data ?? '').slice(0, 10).split('-');
  return m && d ? `${d}/${m}` : '';
}

/** "2026-12-31" → "31/12/2026". */
export function diaCompleto(data) {
  const [a, m, d] = String(data ?? '').slice(0, 10).split('-');
  return a && m && d ? `${d}/${m}/${a}` : '';
}

const meioDia = (data) => Date.parse(`${String(data).slice(0, 10)}T12:00:00Z`);

/** Quantos dias de `de` até `ate` (yyyy-mm-dd); 0 se a data não vale. */
export function diasEntre(de, ate) {
  const n = Math.round((meioDia(ate) - meioDia(de)) / 86_400_000);
  return Number.isFinite(n) ? n : 0;
}

/** Tantos dias antes de uma data (yyyy-mm-dd); sem `dias`, a véspera (o "transfira até"). */
export function diaAntes(data, dias = 1) {
  return new Date(meioDia(data) - dias * 86_400_000).toISOString().slice(0, 10);
}

/**
 * O saldo de uma conta e de quando ele é.
 * @returns {{ semSaldo: boolean, valor: string, quando: string, antigo: boolean, dias: number }}
 */
export function saldoDaConta(conta, hoje) {
  if (conta.balance === null || conta.balance === undefined) return { semSaldo: true, valor: '', quando: '', antigo: false, dias: 0 };
  const dias = conta.balanceAt ? Math.max(0, diasEntre(conta.balanceAt, hoje)) : 0;
  let quando = '';
  if (conta.balanceAt) quando = dias === 0 ? 'hoje' : `em ${dia(conta.balanceAt)}, há ${plural(dias, 'dia', 'dias')}`;
  return { semSaldo: false, valor: dinheiro(conta.balance), quando, antigo: dias > DIAS_DE_SALDO_ANTIGO, dias };
}

/** O período no topo: "próximos 30 dias, de 13/12 a 12/01". */
export const periodo = (p) => `próximos 30 dias, de ${dia(p.today)} a ${dia(p.until)}`;

/** Quando o painel leu o serviço: "lido há 2 min". */
export const lidoQuando = (lidoEm, agora) => (lidoEm ? `lido ${quandoFoi(lidoEm, agora)}` : '');

/** A hora local de uma marca de tempo, "14:02". */
export function horaDe(marca) {
  const d = new Date(marca);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

// ---------- Avisos ----------

const SUFIXO_DO_TEXTO = /\s*Abra Finanças\.?\s*$/;
/** O texto do Aviso do serviço sem o "Abra Finanças." do fim (que existe para quem lê na tela bloqueada). */
export const tituloDoAviso = (aviso) => String(aviso.text ?? '').replace(SUFIXO_DO_TEXTO, '').replace(/[.\s]+$/, '');

const todosOsEventos = (p) => [...p.accounts.flatMap((l) => l.events), ...(p.unassigned ?? [])];
export const nomeDaConta = (p, ref) => p.accounts.find((l) => l.account.ref === ref)?.account.name ?? '';

/** A frase das parcelas de um grupo: o que sai de cada conta e o que ainda não tem conta. */
function frasesDaParcela(p, chave) {
  const partes = todosOsEventos(p).filter((e) => e.kind === 'parcela' && (e.groupId ?? e.id) === chave);
  const porConta = new Map();
  let semConta = 0;
  for (const e of partes) {
    const nome = e.accountRef ? nomeDaConta(p, e.accountRef) : '';
    if (nome) porConta.set(nome, (porConta.get(nome) ?? 0) - e.amount);
    else semConta -= e.amount;
  }
  const frases = [...porConta].map(([nome, valor]) => `${dinheiro(valor)} do ${nome}.`);
  if (semConta > 0) {
    frases.push(porConta.size
      ? `Os outros ${dinheiro(semConta)} ainda não têm conta: combine com o agente de onde saem.`
      : `${dinheiro(semConta)} ainda sem conta: diga ao agente de onde saem.`);
  }
  return frases;
}

/**
 * Um Aviso da Projeção como a tela o mostra: o título (o texto do serviço), a frase de apoio, o valor e quando chega ao
 * celular. `falta` pinta no erro; a transferência e a parcela ficam neutras (Aviso que antecipa, não alarme).
 * @returns {{ id: string, tipo: string, falta: boolean, titulo: string, detalhe: string, valor: string, quando: string }}
 */
export function linhaDoAviso(aviso, p) {
  // O Aviso de Conexão não tem valor (gflexdev/financas#45).
  const valor = typeof aviso.detail?.amount === 'number' ? dinheiro(aviso.detail.amount) : '';
  const quando = aviso.from <= p.today ? `no celular desde ${dia(aviso.from)}` : `no celular em ${dia(aviso.from)}`;
  const base = { id: aviso.id, tipo: aviso.kind, falta: aviso.kind === 'falta_de_saldo', titulo: tituloDoAviso(aviso), valor, quando };
  if (aviso.kind === 'falta_de_saldo') {
    const linha = p.accounts.find((l) => l.account.ref === aviso.accountRef);
    const saldo = linha ? saldoDaConta(linha.account, p.today) : null;
    // O valor é o pior saldo do aperto, não o do dia em que ele começa. Aperto que começa hoje: transfira hoje.
    const prazo = aviso.date <= p.today ? 'Transfira hoje.' : `Transfira até ${dia(diaAntes(aviso.date))}.`;
    const partes = [`A conta fica negativa em ${dia(aviso.date)} e chega a ${dinheiro(-(aviso.detail?.amount ?? 0))}. ${prazo}`];
    if (saldo?.antigo) partes.push(`O saldo tem ${plural(saldo.dias, 'dia', 'dias')}: informe o de hoje ao agente para conferir.`);
    return { ...base, detalhe: partes.join(' ') };
  }
  if (aviso.kind === 'transferencia') {
    const evento = todosOsEventos(p).find((e) => e.id === aviso.detail?.eventId);
    const de = aviso.detail?.sourceRef ? nomeDaConta(p, aviso.detail.sourceRef) : '';
    const para = [evento ? `${evento.title}, de ${dia(aviso.date)}.` : `Até ${dia(aviso.date)}.`, de ? `Sai do ${de}.` : ''].filter(Boolean).join(' ');
    return { ...base, detalhe: `${para} O Aviso some quando você disser ao agente que já fez a transferência.` };
  }
  // A causa vem no id (conexao_vencendo ou conexao_falhando), e a frase é a mesma das Conexões em Contas.
  if (aviso.kind === 'conexao') return { ...base, detalhe: String(aviso.id).startsWith('conexao_falhando') ? 'Reconecte o banco no Meu Pluggy.' : 'Renove o consentimento no app do banco.' };
  return { ...base, detalhe: frasesDaParcela(p, String(aviso.id).replace(/^parcela:/, '')).join(' ') };
}

// ---------- Contas ----------

/** O nome de um movimento: o título, com "estimada" e de onde vem o dinheiro como nota; a fatura leva ao cartão dela. */
export function movimento(evento, p) {
  const origem = evento.sourceRef ? nomeDaConta(p, evento.sourceRef) : '';
  const cartao = cartaoDaFatura(evento);
  return {
    titulo: evento.title,
    nota: [evento.estimated ? 'estimada' : '', origem ? `vem do ${origem}` : ''].filter(Boolean).join(' · '),
    dia: dia(evento.date),
    valor: valorComSinal(evento.amount),
    saldo: saldoNaTabela(evento.balanceAfter),
    negativo: typeof evento.balanceAfter === 'number' && evento.balanceAfter < 0,
    href: cartao ? enderecoDoCartao(cartao) : '',
  };
}

/**
 * Uma conta pronta para desenhar. `resumo` é a linha do celular: onde o saldo fica negativo, ou quantos movimentos.
 * @returns {{ ref: string, nome: string, passagem: boolean, saldo: object, linhas: object[], resumo: string, resumoCelular: string,
 *   falta: boolean, aviso: string }}
 */
export function linhaDaConta(linha, p) {
  const { account: conta, events } = linha;
  const saldo = saldoDaConta(conta, p.today);
  const linhas = events.map((e) => movimento(e, p));
  const primeiraNegativa = conta.passThrough ? null : events.find((e) => typeof e.balanceAfter === 'number' && e.balanceAfter < 0);
  const falta = Boolean(primeiraNegativa);
  let resumo;
  if (!events.length) resumo = 'nada nos 30 dias';
  else if (falta) {
    const fundo = events.filter((e) => typeof e.balanceAfter === 'number').reduce((menor, e) => (e.balanceAfter < menor.balanceAfter ? e : menor));
    resumo = `chega a ${dinheiro(fundo.balanceAfter)} em ${dia(fundo.date)}`;
  }
  else if (saldo.semSaldo) resumo = `${plural(events.length, 'movimento', 'movimentos')}, saldo não informado`;
  else resumo = `${plural(events.length, 'movimento', 'movimentos')}${linha.lowest === null ? '' : `, menor saldo ${dinheiro(linha.lowest)}`}`;
  // A linha do celular: o resumo e, com saldo de outro dia, de quando ele é (o desenho apagado do saldo não basta).
  const desde = !saldo.semSaldo && saldo.quando && saldo.quando !== 'hoje' ? `saldo ${saldo.quando}` : '';
  const resumoCelular = [conta.passThrough ? TEXTOS.passagem : '', resumo, desde].filter(Boolean).join(', ');
  let aviso = '';
  if (saldo.semSaldo) aviso = TEXTOS.contaSemSaldo;
  else if (saldo.antigo) aviso = TEXTOS.saldoAntigo;
  // A Conta manual (ref `manual:<id>`) recebe o extrato: `extrato` é o id que vai à rota do envio.
  const extrato = String(conta.ref).startsWith('manual:') ? String(conta.ref).slice('manual:'.length) : '';
  return { ref: conta.ref, nome: conta.name, passagem: conta.passThrough === true, saldo, saldoEm: conta.balanceAt ?? null, linhas, resumo, resumoCelular, falta, aviso, extrato };
}

/** As contas de um lado ('casa' ou 'gflex'), na ordem do serviço. */
export const contasDoLado = (p, lado) => p.accounts.filter((l) => l.account.side === lado).map((l) => linhaDaConta(l, p));

/** Eventos sem conta (parcela sem plano): uma linha de cada, com a data e o valor. */
export const semConta = (p) => (p.unassigned ?? []).map((e) => ({ titulo: e.title, dia: diaCompleto(e.date), valor: dinheiro(-e.amount) }));

// ---------- Compromissos ----------

/** O plano de uma parcela em palavras: de que conta sai e quanto, e o que falta sem conta. */
export function planoDaParcela(parcela, p) {
  const plano = Array.isArray(parcela.plan) ? parcela.plan : [];
  if (!plano.length) return 'sem plano';
  const total = Math.abs(parcela.amount);
  const somado = plano.reduce((soma, parte) => soma + Math.abs(parte.amount), 0);
  const nomes = plano.map((parte) => ({ nome: nomeDaConta(p, parte.accountRef) || 'conta que o painel não conhece', valor: Math.abs(parte.amount) }));
  if (nomes.length === 1 && somado >= total) return nomes[0].nome;
  const partes = nomes.map((n) => `${n.nome}: ${dinheiro(n.valor)}`);
  if (somado < total) partes.push(`sem conta: ${dinheiro(total - somado)}`);
  return partes.join('; ');
}

/**
 * Um Compromisso: quantas parcelas pagas, quanto falta e as próximas (a primeira, a que vem, em destaque).
 * @returns {{ id: string, nome: string, quem: string, pagas: number, total: number, resumo: string, faltam: string, segmentos: string[],
 *   parcelas: object[], restantes: string }}
 */
export function linhaDoCompromisso(c, p) {
  const parcelas = Array.isArray(c.installments) ? [...c.installments].sort((a, b) => a.number - b.number) : [];
  const abertas = parcelas.filter((i) => !i.paidAt);
  const pagas = parcelas.length - abertas.length;
  const falta = abertas.reduce((soma, i) => soma + Math.abs(i.amount), 0);
  return {
    id: c.id,
    nome: c.name,
    quem: [c.creditor, c.note].filter(Boolean).join(', '),
    pagas,
    total: parcelas.length,
    resumo: `${pagas} de ${parcelas.length} ${pagas === 1 ? 'paga' : 'pagas'}`,
    faltam: abertas.length ? `faltam ${dinheiro(falta)}` : 'nada a pagar',
    segmentos: parcelas.map((i, k) => (i.paidAt ? 'paga' : k === parcelas.indexOf(abertas[0]) ? 'proxima' : 'aberta')),
    parcelas: abertas.slice(0, PARCELAS_LISTADAS).map((i, k) => ({
      numero: `${i.number}ª`,
      vence: diaCompleto(i.due),
      valor: NUMERO.format(Math.abs(i.amount)),
      plano: planoDaParcela(i, p),
      proxima: k === 0,
      semPlano: !i.plan?.length,
    })),
    restantes: abertas.length > PARCELAS_LISTADAS ? `e mais ${plural(abertas.length - PARCELAS_LISTADAS, 'parcela', 'parcelas')}` : '',
  };
}

// ---------- Textos e estados ----------

/** Os textos fixos da tela, os dos quadros (Web-Financas e Financas-Estados). */
export const TEXTOS = Object.freeze({
  avisos: 'Avisos',
  casa: 'Casa',
  casaOrigem: 'do Open Finance, todo dia',
  gflex: 'GFLEX',
  gflexOrigem: 'do extrato que você importa',
  compromissos: 'Compromissos',
  passagem: 'conta de passagem',
  semSaldo: 'saldo não informado',
  saldoAntigo: `O saldo tem mais de ${DIAS_DE_SALDO_ANTIGO} dias. Envie o extrato ou informe o saldo de hoje ao agente.`,
  contaSemSaldo: 'Sem o saldo, a tela não sabe se falta dinheiro. Informe o saldo ao agente.',
  nadaNosDias: 'nada nos 30 dias',
  rodape: 'Contas fixas, Compromissos e saldos entram conversando com o agente de Finanças. Aqui só entra o extrato das contas da GFLEX, pelo Enviar extrato de cada conta.',
  enviarExtrato: 'Enviar extrato',
  enviando: 'Enviando…',
  dicaDoExtrato: 'o arquivo OFX que o banco exporta',
  lendo: 'Lendo Finanças…',
  todasPagas: 'Todas as parcelas estão pagas.',
  semConta: 'Parcelas sem conta',
  semContaTexto: 'Ainda sem conta de onde saem. Diga ao agente de qual conta, inteira ou dividida entre a Casa e a GFLEX.',
});

/** O Aviso zero: o quadro "Sem Aviso". */
export function semAviso(p) {
  const semSaldo = (p.accounts ?? []).map((l) => l.account).filter((c) => !c.passThrough && (c.balance === null || c.balance === undefined));
  const nomes = new Intl.ListFormat('pt-BR', { type: 'conjunction' }).format(semSaldo.map((c) => c.name));
  const texto = semSaldo.length
    ? `As contas com saldo cobrem o que sai nos próximos 30 dias. Sem o saldo ${semSaldo.length > 1 ? 'de' : 'do'} ${nomes}, a tela não sabe se falta dinheiro.`
    : 'O saldo de cada conta cobre o que sai nos próximos 30 dias.';
  return { titulo: `Nenhum Aviso até ${dia(p.until)}`, texto };
}

/** O lado sem contas. */
export const LADO_VAZIO = Object.freeze({
  casa: { titulo: 'Nenhuma conta da Casa ainda', texto: 'As contas da Casa vêm do Open Finance. Confira se o serviço de Finanças está lendo os bancos.' },
  gflex: { titulo: 'Nenhuma conta da GFLEX ainda', texto: 'Peça ao agente de Finanças para cadastrar o Nubank PJ e o Sicredi PJ, com a conta fixa de cada um.' },
});

/** O serviço não está configurado no painel: o que fazer, sem repetir segredo. */
export const NAO_CONFIGURADO = Object.freeze({
  titulo: 'Finanças ainda não está ligada neste painel',
  texto: 'No Mac, abra o config.json do painel (~/.config/painel-claude) e acrescente "financas" com url, token, accessId e accessSecret: o endereço do serviço e o service token do Access dele. Depois reinicie o painel; ele lê a cada minuto.',
});

/** O serviço de Finanças não respondeu. Com dados de antes, eles ficam na tela e este aviso vai ao alto. */
export function foraDoAr(lida) {
  const hora = lida.tentouEm ? ` às ${horaDe(lida.tentouEm)}` : '';
  const motivo = lida.erro ? ` (${lida.erro})` : '';
  return {
    titulo: 'Não consegui ler o serviço de Finanças',
    texto: lida.projecao
      ? `A última tentativa falhou${hora}${motivo}. O que se vê é da última leitura; o painel tenta de novo a cada minuto.`
      : `A última tentativa falhou${hora}${motivo}. O painel tenta de novo a cada minuto e mostra os dados quando ele responder.`,
    comDados: Boolean(lida.projecao),
  };
}

/** A contagem do cabeçalho dos Avisos: "Avisos, 4". */
export const tituloDosAvisos = (n) => (n ? `${TEXTOS.avisos}, ${n}` : TEXTOS.avisos);

// ---------- Envio do extrato (Financas-Extrato, #151) ----------

/** O mesmo limite da rota e do serviço: arquivo maior nem sai do aparelho. */
export const LIMITE_DO_EXTRATO = 2 * 1024 * 1024;

/** O nome acessível do botão: diz de que conta é o extrato. */
export const rotuloDoEnvio = (nome) => `Enviar extrato do ${nome}`;

/** Enquanto envia, ao lado do botão: "Importando extrato-dezembro.ofx". */
export const importando = (arquivo) => `Importando ${arquivo}`;

function contagensDoExtrato({ added, repeated, period }) {
  const novas = added === 0 ? 'Nenhuma Transação nova' : added === 1 ? `1${NBSP}Transação nova` : `${added}${NBSP}Transações novas`;
  const repetidas = repeated === 0 ? 'nenhuma repetida' : `${repeated} que já ${repeated === 1 ? 'estava' : 'estavam'} aqui`;
  const quando = period ? `, de ${dia(period.start)} a ${dia(period.end)}` : '';
  return `${novas} e ${repetidas}${quando}.`;
}

/** O saldo depois do envio: o do arquivo, ou o de antes quando ele é mais recente que o arquivo. */
function saldoDepoisDoExtrato({ balanceUpdated, period }, saldoEm) {
  if (!saldoEm) return balanceUpdated ? 'O saldo agora é o do arquivo.' : 'O arquivo não trouxe o saldo: informe o de hoje ao agente.';
  if (balanceUpdated) return `O saldo agora é o de ${dia(saldoEm)}.`;
  const maisRecente = period && String(period.end).slice(0, 10) < String(saldoEm).slice(0, 10);
  return `O saldo continua o de ${dia(saldoEm)}${maisRecente ? ', que é mais recente que o arquivo' : ''}.`;
}

/** O texto sem o ponto (e o espaço) do fim, para entrar no meio de outra frase. */
export const semPonto = (texto) => String(texto ?? '').trim().replace(/[.\s]+$/, '');

/**
 * O resultado do envio como a conta o mostra até o próximo envio: importado é neutro (✓); recusa e falha são o erro (⚠)
 * e começam por "Nada foi importado:". `resultado` é { contagens } (a resposta do serviço) ou { tipo, mensagem }.
 * `conta` é a da tela depois de reler (o nome e a data do saldo); `relido: false` diz que a releitura falhou.
 * @returns {{ erro: boolean, titulo: string, texto: string }}
 */
export function resultadoDoEnvio(resultado, conta) {
  if (resultado.contagens) {
    // Saldo novo sem a releitura depois do envio: a data na tela ainda é a de antes, e o texto não a usa.
    const saldoEm = resultado.relido === false && resultado.contagens.balanceUpdated ? null : conta.saldoEm;
    return { erro: false, titulo: 'Extrato importado.', texto: `${contagensDoExtrato(resultado.contagens)} ${saldoDepoisDoExtrato(resultado.contagens, saldoEm)}` };
  }
  const nada = (motivo, texto = '') => ({ erro: true, titulo: `Nada foi importado: ${motivo}.`, texto });
  switch (resultado.tipo) {
    case 'outra-conta':
      return nada('o arquivo é de outra conta', `O ${conta.nome} só aceita o extrato da conta que entrou na primeira importação. Baixe o OFX do ${conta.nome} e envie de novo.`);
    case 'invalido':
      return nada('o arquivo não é um OFX válido', 'Ele pode ser de outro formato (CSV, PDF) ou ter vindo quebrado. Baixe de novo no banco, no formato OFX, e envie.');
    case 'grande':
      return nada(`o arquivo passa de 2${NBSP}MB`, 'Baixe no banco um período menor e envie.');
    case 'fora':
      return nada('o serviço de Finanças não respondeu', 'O arquivo não chegou. Envie de novo daqui a alguns minutos.');
    case 'credenciais':
      return nada('o serviço de Finanças recusou o painel', 'Confira "financas" no config.json do painel, no Mac, e envie de novo.');
    case 'sem-conta':
      return nada('o serviço não conhece esta conta', 'Peça ao agente de Finanças para conferir as Contas manuais.');
    case 'recusado': {
      // A mensagem do serviço já diz o que fazer; o "nada foi importado" dela sai, porque o título já diz.
      const texto = semPonto(String(resultado.mensagem ?? '').replace(/[;.]?\s*nada foi importado\.?/gi, '.'));
      return nada('o serviço recusou o arquivo', texto ? `${texto}.` : '');
    }
    default:
      return nada(semPonto(resultado.mensagem) || 'o envio falhou');
  }
}

// ---------- Gastos do mês (Web-Financas-Gastos e Financas-Gastos-Estados, #153) ----------

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const partesDoMes = (mes) => String(mes).split('-').map(Number);
const LADOS = Object.freeze({ casa: 'Casa', gflex: 'GFLEX' });

/** O mês de hoje (AAAA-MM), pelo dia da Projeção. */
export const mesDeHoje = (p) => String(p.today).slice(0, 7);

/** Anda `n` meses: mudarMes('2026-01', -1) = '2025-12'. */
export function mudarMes(mes, n) {
  const [a, m] = partesDoMes(mes);
  return new Date(Date.UTC(a, m - 1 + n, 1)).toISOString().slice(0, 7);
}

/** "novembro de 2026". */
export const nomeDoMes = (mes) => `${MESES[partesDoMes(mes)[1] - 1]} de ${partesDoMes(mes)[0]}`;
/** "novembro". */
export const soOMes = (mes) => MESES[partesDoMes(mes)[1] - 1];
/** O cabeçalho da coluna do mês: "Novembro". */
export const colunaDoMes = (mes) => soOMes(mes).replace(/^./, (c) => c.toUpperCase());
const curto = (mes) => soOMes(mes).slice(0, 3);
/** A média dos 3 meses anteriores: "média de ago a out". */
export const rotuloDaMedia = (mes) => `média de ${curto(mudarMes(mes, -3))} a ${curto(mudarMes(mes, -1))}`;

/**
 * A Diferença do mês para a média: só o sinal; +25% ou mais fica em negrito (`forte`), sem cor.
 * @returns {{ texto: string, forte: boolean }}
 */
export function diferenca(total, media) {
  if (!media) return { texto: total ? 'sem média' : 'igual', forte: false };
  const pct = Math.round(((total - media) / Math.abs(media)) * 100);
  if (pct === 0) return { texto: 'igual', forte: false };
  return { texto: `${pct < 0 ? MENOS : '+'}${Math.abs(pct)}%`, forte: pct >= 25 };
}

/**
 * As linhas da tabela de um lado: as Categorias e, na Casa, o Repasse à esposa (sem Categoria: não abre), na ordem do
 * maior gasto do mês.
 */
export function linhasDosGastos(relatorio) {
  const linhas = relatorio.categories.map((c) => ({ id: c.categoryId, nome: c.name || 'Categoria sem nome', total: c.total, media: c.average, abre: true }));
  const repasse = relatorio.spouseTransfer;
  if (repasse && (repasse.total || repasse.average)) linhas.push({ id: 'repasse_esposa', nome: 'Repasse à esposa', total: repasse.total, media: repasse.average, abre: false });
  return linhas
    .sort((a, b) => b.total - a.total || b.media - a.media || a.nome.localeCompare(b.nome, 'pt-BR'))
    .map((l) => ({ ...l, valor: saldoNaTabela(l.total), valorDaMedia: saldoNaTabela(l.media), diferenca: diferenca(l.total, l.media) }));
}

/** O lado não teve nada no mês: nenhum Gasto, nada em aberto, nada à parte. */
export const mesSemGastos = (r) => !r.categories.some((c) => c.total) && !r.spouseTransfer?.total && !r.extraordinary.transactions.length && !r.openCount;

export const ORIGEM = Object.freeze({ regra: 'pela sua Regra', correcao: 'pela sua correção', pluggy: 'pela categoria da Pluggy', automatico: 'automática' });

/**
 * Uma Transação das listas: o dia, a descrição, a conta (e se veio de Regra ou correção sua) e o valor com o sinal.
 * `p` é a Projeção, de onde vem o nome da conta.
 */
export function linhaDaTransacao(t, p) {
  const conta = p ? nomeDaConta(p, t.accountRef) : '';
  const origem = t.source === 'regra' || t.source === 'correcao' ? ORIGEM[t.source] : '';
  return {
    ref: t.ref,
    dia: dia(t.date),
    titulo: String(t.description ?? '').trim() || 'Transação sem descrição',
    conta,
    nota: [conta, origem].filter(Boolean).join(' · '),
    valor: valorComSinal(t.amount),
  };
}

/** De onde veio a classificação de agora, na janela: "Hoje: Mercado, pela categoria da Pluggy." */
export function classificacaoDeHoje({ categoria = '', source = null, emAberto = false, extraordinario = false }) {
  if (emAberto) return 'Hoje: em aberto, fora dos totais.';
  if (extraordinario && !categoria) return 'Hoje: no Extraordinário, fora do total e da média.';
  const origem = ORIGEM[source] ? `, ${ORIGEM[source]}` : '';
  return `Hoje: ${categoria}${origem}${extraordinario ? ', no Extraordinário' : ''}.`;
}

/** As naturezas da janela; o Repasse à esposa só na Casa. */
export const naturezasDoLado = (lado) => [
  { valor: 'gasto', rotulo: 'Gasto' },
  { valor: 'movimentacao_interna', rotulo: 'Movimentação interna' },
  { valor: 'retirada', rotulo: 'Retirada' },
  ...(lado === 'casa' ? [{ valor: 'repasse_esposa', rotulo: 'Repasse à esposa' }] : []),
];

/**
 * O que a janela manda ao serviço: a correção (com a Regra, se pedida) e a marca de Extraordinário, só o que mudou.
 * `inicial` é a classificação de agora ({ natureza, categoriaId, extraordinario, emAberto }; natureza null se não se
 * sabe). Classificar uma Transação em aberto pede uma escolha; corrigir sem mudar nada não vai ao serviço.
 * @returns {{ erro: string, campo: string } | { nada: true } | { correcao: object | null, extraordinario: boolean | null }}
 */
export function pedidoDaCorrecao({ inicial, natureza, categoriaId, extraordinario, regra, trecho, lado }) {
  if (natureza === 'gasto' && !categoriaId) return { erro: 'Escolha a Categoria do Gasto.', campo: 'categoria' };
  if (regra && !natureza) return { erro: 'Escolha o que é a Transação para criar a Regra.', campo: 'natureza' };
  const match = String(trecho ?? '').trim();
  if (regra && !match) return { erro: 'Escreva o trecho da descrição que a Regra procura.', campo: 'trecho' };
  const decisao = natureza === 'gasto' ? { categoryId: categoriaId } : natureza ? { nature: natureza } : null;
  const mudou = decisao && (inicial.natureza !== natureza || (natureza === 'gasto' && inicial.categoriaId !== categoriaId));
  const correcao = regra ? { ...decisao, createRule: { match, side: lado } } : mudou ? decisao : null;
  const marca = extraordinario === inicial.extraordinario ? null : extraordinario;
  if (correcao || marca !== null) return { correcao, extraordinario: marca };
  return inicial.emAberto && !natureza ? { erro: 'Escolha o que é a Transação.', campo: 'natureza' } : { nada: true };
}

/** O nome do que a Transação passou a ser: a Categoria ou a natureza. */
export function destinoDaCorrecao(correcao, categorias, lado) {
  if (correcao.categoryId) return categorias.find((c) => c.id === correcao.categoryId)?.nome ?? 'a Categoria escolhida';
  return naturezasDoLado(lado).find((n) => n.valor === correcao.nature)?.rotulo ?? '';
}

/**
 * O resultado no lado depois de salvar (Financas-Gastos-Estados, "Correção salva"): neutro com ✓. Se a correção foi e a
 * marca de Extraordinário não, o erro diz o que ficou de fora.
 * @returns {{ erro: boolean, titulo: string, texto: string }}
 */
export function resultadoDaCorrecao({ pedido, destino, transacao, lado, decididas = null, falhaDaMarca = null }) {
  const frases = [];
  if (pedido.correcao?.createRule) {
    const regra = `A Regra “${pedido.correcao.createRule.match}”`;
    // `decididas` (o serviço conta no histórico inteiro); sem ela, o texto não inventa número.
    frases.push(Number.isInteger(decididas)
      ? `${regra} passou ${plural(decididas, 'Transação', 'Transações')} para ${destino} e vale também para as novas da ${LADOS[lado]}.`
      : `${regra} passa para ${destino} as Transações da ${LADOS[lado]} com esse trecho, as antigas e as novas.`);
  } else if (pedido.correcao) frases.push(`${transacao.titulo}, de ${transacao.dia}, agora é ${destino}.`);
  if (falhaDaMarca) {
    return {
      erro: true,
      titulo: 'A correção foi salva, mas o Extraordinário não.',
      texto: [...frases, `${semPonto(falhaDaMarca)}. Abra o Corrigir de novo para marcar.`].join(' '),
    };
  }
  if (pedido.extraordinario !== null) {
    // Logo depois da frase da correção da mesma Transação, "Ela" basta; depois da Regra, o nome diz de qual se fala.
    const quem = pedido.correcao && !pedido.correcao.createRule ? 'Ela' : transacao.titulo;
    frases.push(pedido.extraordinario ? `${quem} foi para o Extraordinário, fora do total e da média.` : `${quem} voltou para os Gastos do mês.`);
  }
  return { erro: false, titulo: 'Correção salva.', texto: frases.join(' ') };
}

/** O que salvar não deu (Financas-Gastos-Estados, "Correção não salva"): no erro, começando por "Nada foi salvo". */
export function erroDaCorrecao({ tipo, mensagem }) {
  if (tipo === 'fora') {
    return { titulo: 'Nada foi salvo: o serviço de Finanças não respondeu.', texto: 'A janela continua aberta com o que você escolheu. Tente salvar de novo daqui a alguns minutos.' };
  }
  if (tipo === 'credenciais') return { titulo: 'Nada foi salvo: o serviço de Finanças recusou o painel.', texto: 'Confira "financas" no config.json do painel, no Mac, e salve de novo.' };
  if (tipo === 'recusado') return { titulo: 'Nada foi salvo.', texto: semPonto(mensagem) ? `${semPonto(mensagem)}.` : '' };
  return { titulo: `Nada foi salvo: ${semPonto(mensagem) || 'o pedido falhou'}.`, texto: 'A janela continua aberta com o que você escolheu.' };
}

/**
 * As Transações em aberto do lado: "5 Transações em aberto", e o botão que mostra e esconde a lista. O nome do botão
 * começa pelo texto que se vê e diz o lado: "Ver as 5 Transações em aberto da Casa".
 */
export function emAberto(n, lado) {
  const da = `em aberto da ${LADOS[lado]}`;
  return {
    titulo: `${plural(n, 'Transação', 'Transações')} em aberto`,
    ver: n === 1 ? 'Ver' : `Ver as ${INTEIRO.format(n)}`,
    rotuloVer: n === 1 ? `Ver a Transação ${da}` : `Ver as ${INTEIRO.format(n)} Transações ${da}`,
    rotuloEsconder: `Esconder ${n === 1 ? 'a Transação' : 'as Transações'} ${da}`,
  };
}

/**
 * O que ficou fora dos Gastos no mês (`outsideSpending` do serviço): "Fora dos Gastos: 6 Movimentações internas (…) e
 * 2 Retiradas." Na Casa, o parêntese diz o que costuma ser Movimentação interna. Nada fora: ''.
 */
export function foraDosGastos(lado, fora) {
  const internas = Number.isInteger(fora?.internalMovements) ? fora.internalMovements : 0;
  const retiradas = Number.isInteger(fora?.withdrawals) ? fora.withdrawals : 0;
  const partes = [];
  if (internas) {
    const exemplo = lado === 'casa' ? ' (fatura, aplicação, PIX entre as suas contas)' : '';
    partes.push(`${plural(internas, 'Movimentação interna', 'Movimentações internas')}${exemplo}`);
  }
  if (retiradas) partes.push(plural(retiradas, 'Retirada', 'Retiradas'));
  return partes.length ? `Fora dos Gastos: ${partes.join(' e ')}.` : '';
}

/**
 * O alcance da Regra, na ajuda do trecho ("Hoje casa com 9."): `matches` é quantas Transações o trecho casa; se outra
 * correção ou Regra mais específica segura algumas, diz quantas passam a seguir esta.
 */
export function alcanceDaRegra({ matches, decides }) {
  if (!matches) return 'Hoje não casa com nenhuma Transação: confira o trecho.';
  const casa = `Hoje casa com ${INTEIRO.format(matches)}`;
  if (decides >= matches) return `${casa}.`;
  return `${casa}; ${INTEIRO.format(decides)} ${decides === 1 ? 'passa' : 'passam'} a seguir esta Regra.`;
}

/** O mês sem nada num lado (Financas-Gastos-Estados, "Mês sem Gastos"). Na GFLEX, o link para o Enviar extrato, em Contas. */
export function semGastos(lado, mes) {
  const gflex = lado === 'gflex';
  const proximo = gflex ? `Envie o extrato de ${soOMes(mes)} de cada conta da GFLEX em Contas.` : 'As Transações da Casa vêm do Open Finance, todo dia.';
  return {
    titulo: `Nenhum Gasto da ${LADOS[lado]} em ${soOMes(mes)}`,
    texto: `Ainda não chegou nenhuma Transação deste mês. ${proximo}`,
    link: gflex ? { href: rotaDaArea('contas'), texto: 'Abrir Contas' } : null,
  };
}

/** Os Gastos não vieram (Financas-Gastos-Estados, "Serviço fora do ar"). Com dados de antes, eles ficam e o aviso vai em cima. */
export function gastosForaDoAr(mes, { tentouEm, erro, comDados }) {
  const hora = tentouEm ? ` às ${horaDe(tentouEm)}` : '';
  const motivo = erro ? ` (${semPonto(erro)})` : '';
  return {
    titulo: `Não consegui ler os Gastos de ${soOMes(mes)}`,
    texto: `A última tentativa falhou${hora}${motivo}. ${comDados ? 'O que se vê é da última leitura; o painel tenta de novo a cada minuto.' : 'O painel tenta de novo a cada minuto e mostra os Gastos quando o serviço responder.'}`,
  };
}

/**
 * O que a leitura de um lado dos Gastos guarda. Só o erro leva a hora, que o aviso mostra: a leitura certa e igual à
 * anterior deixa o retrato igual, e a visão não repinta a cada minuto.
 */
export function leituraDoLado(antes, mes, { relatorio = null, erro = null, agora = null }) {
  if (!erro) return { mes, relatorio, erro: null };
  return { mes, relatorio: antes?.mes === mes ? antes.relatorio : null, erro, tentouEm: agora };
}

/** Uma lista de Transações que não veio: o motivo e o que o painel faz. */
export const erroDaLista = (erro) => `Não consegui ler as Transações (${semPonto(erro) || 'o pedido falhou'}). O painel tenta de novo a cada minuto.`;

/** Os textos fixos dos Gastos do mês (quadros Web-Financas-Gastos e Financas-Gastos-Estados). */
export const TEXTOS_DOS_GASTOS = Object.freeze({
  titulo: 'Gastos do mês',
  navegacao: 'Mês dos Gastos',
  categoria: 'Categoria',
  media: 'Média',
  diferenca: 'Diferença',
  foraDosTotais: ', fora dos totais até você classificar.',
  classifiqueAqui: 'Classifique aqui ou peça ao agente de Finanças para perguntar uma a uma.',
  tudoClassificado: 'Tudo classificado: nenhuma Transação em aberto.',
  esconder: 'Esconder',
  extraordinario: 'Extraordinário',
  extraordinarioNota: 'à parte, fora da média e do total',
  lendo: 'Lendo os Gastos…',
  lendoLista: 'Lendo as Transações…',
  contando: 'Contando as Transações…',
  corrigir: 'Corrigir',
  classificar: 'Classificar',
  rodape: 'Categorias, Regras e a tradução da Pluggy mudam conversando com o agente de Finanças. Aqui você corrige uma Transação, cria a Regra junto e marca o Extraordinário.',
  // A janela (Financas-Gastos-Estados).
  janelaCorrigir: 'Corrigir Transação',
  janelaClassificar: 'Classificar Transação',
  oQueE: 'O que é',
  escolhaCategoria: 'Escolha a Categoria',
  extraordinarioAjuda: 'Fica à parte, fora do total e da média.',
  criarRegra: 'Criar Regra com esta correção',
  trecho: 'Trecho da descrição',
  cancelar: 'Cancelar',
  salvar: 'Salvar correção',
  salvarComRegra: 'Salvar e criar Regra',
  salvando: 'Salvando…',
});

/** O rótulo do campo da Categoria: "Categoria da Casa". */
export const rotuloDaCategoria = (lado) => `Categoria da ${LADOS[lado]}`;
/** A ajuda do trecho da Regra: para que lado vale e que pega as Transações de antes. */
export const ajudaDoTrecho = (lado) => `Vale para a ${LADOS[lado]}, nas Transações antigas e nas novas.`;
/** Os nomes acessíveis da navegação do mês. */
export const rotuloDoMesAnterior = (mes) => `Mês anterior, ${nomeDoMes(mudarMes(mes, -1))}`;
export const rotuloDoProximoMes = (mes) => `Próximo mês, ${nomeDoMes(mudarMes(mes, 1))}`;
/** "Nenhum Extraordinário em novembro." */
export const semExtraordinario = (mes) => `Nenhum Extraordinário em ${soOMes(mes)}.`;
export { LADOS as NOMES_DOS_LADOS };

// ---------- A Chave de Finanças (ADR 0009) ----------

export const TEXTOS_DA_CHAVE = Object.freeze({
  destravar: 'Destravar com o 1Password',
  cadastrar: 'Cadastrar a chave no 1Password',
  travar: 'Travar agora',
  noCelular: 'Cadastrar no celular',
  abrindo: 'Esperando o 1Password…',
  qr: 'QR code para cadastrar a chave de Finanças no celular',
});

/** O aviso de 1 minuto antes da trava, na faixa e na janela dos Gastos. */
export const avisoDaTrava = (fimEm) => `Finanças trava às ${horaDe(fimEm)}. Salve antes disso o que estiver editando.`;

/** "aberta até 14:32": a sessão de 15 minutos, contada no relógio do aparelho (o do Mac pode estar diferente). */
export const abertaAte = (restaMs, agora) => `aberta até ${horaDe(agora + restaMs)}`;

/**
 * O que a tela travada mostra: título, texto e o botão (`destravar`, `cadastrar`) ou o link (127.0.0.1 → localhost).
 * @param {{ endereco: boolean, chaves: number, primeira: boolean, podeCadastrar: boolean, doMac: boolean }} estado
 * @param {{ codigo?: string, hostname: string, porta: string, token?: string }} local
 */
export function telaDaTrava(estado, { codigo = '', hostname, porta, token = '' }) {
  if (!estado.endereco) {
    if (hostname === '127.0.0.1') {
      return {
        titulo: 'Abra Finanças pelo localhost',
        texto: 'A passkey do 1Password não funciona num endereço como 127.0.0.1. Abra o painel em localhost, no mesmo Mac, para destravar Finanças.',
        link: { texto: 'Abrir em localhost', href: `http://localhost:${porta}/${token ? `?t=${encodeURIComponent(token)}` : ''}#/financas` },
      };
    }
    return { titulo: 'Finanças não abre por este endereço', texto: 'A passkey do 1Password só funciona no Endereço do painel e no localhost do Mac. Abra Finanças por um deles.' };
  }
  if (estado.chaves && !codigo) {
    return { titulo: 'Finanças está travada', texto: 'Abre com a passkey guardada no seu 1Password e fica aberta por 15 minutos.', botao: 'destravar' };
  }
  if (estado.podeCadastrar || codigo) {
    return {
      titulo: 'Cadastre a chave de Finanças',
      texto: estado.primeira
        ? 'Finanças vai abrir só com uma chave guardada no seu 1Password. Cadastre a chave deste endereço: é uma passkey, e o 1Password pede para salvá-la.'
        : 'Cadastre a chave deste endereço: é uma passkey, e o 1Password pede para salvá-la. Depois, Finanças abre com ela aqui.',
      botao: 'cadastrar',
    };
  }
  if (estado.primeira) {
    return { titulo: 'Finanças ainda não tem chave', texto: 'A primeira chave se cadastra no Mac: abra o painel em localhost e entre em Finanças.' };
  }
  return { titulo: 'Este endereço ainda não tem chave', texto: 'Destrave Finanças no painel do Mac e use o Cadastrar no celular: ele mostra o link para cadastrar a chave daqui.' };
}

/** A frase do erro da Chave: o que houve e o que fazer. */
export function erroDaChave(error) {
  if (error?.name === 'NotAllowedError') return 'O 1Password não confirmou (cancelado ou demorou demais). Tente de novo.';
  if (error?.name === 'InvalidStateError') return 'Esta passkey já está cadastrada neste endereço. Use o Destravar.';
  const motivo = String(error?.message ?? 'algo deu errado').replace(/\.$/, '');
  return `Não deu: ${motivo}.`;
}

const bytes = (b64url) => Uint8Array.from(atob(b64url.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const base64url = (buffer) => btoa(String.fromCharCode(...new Uint8Array(buffer))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const comIds = (lista) => (lista ?? []).map((c) => ({ ...c, id: bytes(c.id) }));

/** As opções do servidor (base64url) no formato do navigator.credentials (bytes). */
export function opcoesDaPasskey(para, opcoes) {
  if (para === 'destravar') return { ...opcoes, challenge: bytes(opcoes.challenge), allowCredentials: comIds(opcoes.allowCredentials) };
  return { ...opcoes, challenge: bytes(opcoes.challenge), user: { ...opcoes.user, id: bytes(opcoes.user.id) }, excludeCredentials: comIds(opcoes.excludeCredentials) };
}

/** A resposta da passkey em base64url, para o servidor conferir. */
export function credencialDaPasskey(cred) {
  const r = cred.response;
  const saida = { id: cred.id, clientDataJSON: base64url(r.clientDataJSON) };
  if (r.attestationObject) saida.attestationObject = base64url(r.attestationObject);
  else Object.assign(saida, { authenticatorData: base64url(r.authenticatorData), signature: base64url(r.signature) });
  return saida;
}
