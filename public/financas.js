// A visão Finanças (#/financas): o dinheiro da Casa e da GFLEX nos próximos 30 dias, lido do serviço `financas` pelo Mac
// (src/financas.js). Puro, sem DOM: diz os textos e as contas; o financas-view.js desenha.
// Valores em reais. A única ação é o Enviar extrato das Contas manuais; o resto só mostra. Entrada e saída levam só o
// sinal, sem cor.
import { quandoFoi } from './projetos.js';

export const ENDERECO_DE_FINANCAS = '#/financas';

/** O endereço é o de Finanças (#/financas)? */
export const ehFinancas = (hash) => /^#\/financas\/?$/.test(hash ?? '');

const NBSP = '\u00a0';
const MENOS = '−';
/** Saldo com mais de tantos dias já não diz se falta dinheiro: a tela avisa. */
export const DIAS_DE_SALDO_ANTIGO = 10;
/** As parcelas de um Compromisso que a tela lista (as próximas); o resto vira uma linha de conta. */
export const PARCELAS_LISTADAS = 6;

const REAIS = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const NUMERO = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const plural = (n, um, varios) => `${n}${NBSP}${n === 1 ? um : varios}`;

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

/** O dia antes de uma data (yyyy-mm-dd), para "transfira até". */
export function diaAntes(data) {
  return new Date(meioDia(data) - 86_400_000).toISOString().slice(0, 10);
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
const nomeDaConta = (p, ref) => p.accounts.find((l) => l.account.ref === ref)?.account.name ?? '';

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
  const valor = dinheiro(aviso.detail?.amount ?? 0);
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
  return { ...base, detalhe: frasesDaParcela(p, String(aviso.id).replace(/^parcela:/, '')).join(' ') };
}

// ---------- Contas ----------

/** O nome de um movimento: o título, com "estimada" e de onde vem o dinheiro como nota. */
export function movimento(evento, p) {
  const origem = evento.sourceRef ? nomeDaConta(p, evento.sourceRef) : '';
  return {
    titulo: evento.title,
    nota: [evento.estimated ? 'estimada' : '', origem ? `vem do ${origem}` : ''].filter(Boolean).join(' · '),
    dia: dia(evento.date),
    valor: valorComSinal(evento.amount),
    saldo: saldoNaTabela(evento.balanceAfter),
    negativo: typeof evento.balanceAfter === 'number' && evento.balanceAfter < 0,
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

const semPonto = (texto) => String(texto ?? '').trim().replace(/[.\s]+$/, '');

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
