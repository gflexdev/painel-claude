// A área Contas de Finanças (gflexdev/financas#34, quadro Web-Fin-Contas): as seções das Conexões e das Reservas,
// abaixo das contas de cada lado (que o financas-view.js desenha). Lê GET /api/financas/conexoes e
// GET /api/financas/investimentos a cada Projeção nova (a sincronização que muda uma muda a outra) e repinta. E a linha
// pequena do saldo de cada conta (gflexdev/financas#47), de GET /api/financas/contas/<ref>/saldos, também a cada Projeção;
// os mesmos saldos dão ao Resumo a variação do caixa desde ontem.
// Só mostra; nada vai ao log.
import { el } from './format.js';
import { linhaDoSaldo, linhasDasConexoes, reservasPorTipo } from './financas-contas.js';
import { linhaPequena, linhaPequenaNo } from './financas-graficos.js';

/**
 * @param {{ api: object, agora: () => number, repintar: () => void, caixa: Function, secao: Function }} deps
 * @returns {{ secoes: (p: object) => HTMLElement[], saldos: (p: object) => Map<string, object>, linhaDoSaldo: Function }}
 */
export function createContas({ api, agora, repintar, caixa, secao }) {
  /** A Projeção da última leitura: outra (a releitura do minuto que mudou algo, ou depois de destravar) lê de novo. */
  let lidaPara = null;
  /** Por seção: null (lendo), { data } ou { erro } (com o dado de antes, se havia). */
  const lidas = { conexoes: null, reservas: null };

  async function ler() {
    const para = lidaPara;
    const [conexoes, reservas] = await Promise.allSettled([api.get('/api/financas/conexoes'), api.get('/api/financas/investimentos')]);
    // Travou (ou leu outra Projeção) enquanto lia: o que chegou não fica.
    if (para !== lidaPara) return;
    for (const [chave, r] of [['conexoes', conexoes], ['reservas', reservas]]) {
      lidas[chave] = r.status === 'fulfilled' ? { data: r.value } : { data: lidas[chave]?.data, erro: r.reason?.message ?? 'sem resposta' };
    }
    repintar();
  }

  /** O estado de uma seção sem dado: lendo, ou o erro que diz o que fazer. */
  function semDado(lida, oQue) {
    if (lida?.erro) return caixa(`Não consegui ler ${oQue}`, `${lida.erro}. O painel tenta de novo na próxima leitura.`, { erro: true });
    const lendo = el('div', 'fin-caixa');
    lendo.setAttribute('aria-busy', 'true');
    lendo.append(el('p', 'fin-caixa-texto', `Lendo ${oQue}…`));
    return lendo;
  }

  function conexoes() {
    const { no } = secao('Conexões');
    const data = lidas.conexoes?.data;
    const linhas = data ? linhasDasConexoes(data, agora()) : [];
    if (!linhas.length) {
      no.append(data ? caixa('Nenhuma Conexão ainda', 'Os bancos entram ligando o consentimento do Open Finance no Meu Pluggy.') : semDado(lidas.conexoes, 'as Conexões'));
      return no;
    }
    const lista = el('ul', 'fin-conta fin-conexoes');
    lista.append(...linhas.map((c) => {
      const li = el('li', 'fin-conexao');
      li.dataset.alvo = `conexao:${c.id}`;
      const cabeca = el('div', 'fin-conta-cabeca');
      cabeca.append(el('p', 'fin-conta-nome', c.banco), el('span', 'fin-folga'), el('span', 'fin-quando', c.atualizada));
      li.append(cabeca, el('p', 'fin-aviso-conta', [c.consentimento, c.falha].filter(Boolean).join('; ')));
      return li;
    }));
    no.append(lista);
    return no;
  }

  function reservas() {
    const { no } = secao('Reservas');
    const data = lidas.reservas?.data;
    const r = data ? reservasPorTipo(data, agora()) : null;
    if (!r) {
      no.append(data ? caixa('Nenhuma Reserva', 'Os investimentos das Conexões aparecem aqui depois da sincronização.') : semDado(lidas.reservas, 'as Reservas'));
      return no;
    }
    const cartao = el('div', 'fin-conta');
    const cabeca = el('div', 'fin-conta-cabeca');
    cabeca.append(el('p', 'fin-conta-nome', 'No total'), el('span', 'fin-quando', r.lidas), el('span', 'fin-folga'), el('span', 'fin-saldo', r.total));
    // As barras só repetem a proporção dos valores escritos: ficam fora do leitor de tela.
    const lista = el('ul', 'fin-reservas');
    lista.append(...r.grupos.map((g) => {
      const li = el('li', 'fin-reserva');
      const linha = el('div', 'fin-conta-cabeca');
      linha.append(el('span', 'fin-reserva-nome', g.nome), el('span', 'fin-quando', g.quantas), el('span', 'fin-folga'), el('span', 'fin-num', g.valor));
      const barra = el('span', 'fin-reserva-barra');
      barra.setAttribute('aria-hidden', 'true');
      const cheio = el('span');
      cheio.style.setProperty('--fracao', String(g.fracao));
      barra.append(cheio);
      li.append(linha, barra);
      return li;
    }));
    cartao.append(cabeca, lista, el('p', 'fin-aviso-conta', 'As Reservas não entram no caixa dos próximos 30 dias.'));
    no.append(cartao);
    return no;
  }

  /** A Projeção dos saldos lidos e, por conta, a resposta da rota; a conta cuja leitura falhou fica sem linha. */
  let saldosPara = null;
  let saldos = new Map();

  async function lerSaldos(p) {
    const refs = p.accounts.map((l) => l.account.ref);
    const lidos = await Promise.allSettled(refs.map((ref) => api.get(`/api/financas/contas/${encodeURIComponent(ref)}/saldos`)));
    if (p !== saldosPara) return;
    const novos = new Map(refs.flatMap((ref, i) => (lidos[i].status === 'fulfilled' ? [[ref, lidos[i].value]] : [])));
    // Igual ao de antes (a releitura do minuto), não repinta: o foco e o leitor de tela ficam onde estão.
    const mudou = JSON.stringify([...novos]) !== JSON.stringify([...saldos]);
    saldos = novos;
    if (mudou) repintar();
  }

  /** Os saldos para trás de cada conta (ref → resposta), lidos a cada Projeção nova; os de antes enquanto lê. */
  function saldosDe(p) {
    if (p !== saldosPara) {
      saldosPara = p;
      lerSaldos(p);
    }
    return saldos;
  }

  return {
    /** Ao travar a Chave: esquece as Conexões, as Reservas e os saldos (ADR 0009); a leitura em curso é descartada. */
    limpar() {
      lidaPara = null;
      lidas.conexoes = null;
      lidas.reservas = null;
      saldosPara = null;
      saldos = new Map();
    },
    /** Para a variação do caixa desde ontem, no Resumo (gflexdev/financas#30). */
    saldos: saldosDe,
    /** (conta) => a linha pequena do saldo, ou null enquanto lê, sem saldo ou se a leitura falhou: só reforço. */
    linhaDoSaldo(p) {
      saldosDe(p);
      return (conta) => {
        const linha = p.accounts.find((l) => l.account.ref === conta.ref);
        const dados = linha && linhaDoSaldo(saldos.get(conta.ref), linha, p);
        return dados ? linhaPequenaNo(linhaPequena(dados)) : null;
      };
    },
    secoes(p) {
      if (p !== lidaPara) {
        lidaPara = p;
        ler();
      }
      return [conexoes(), reservas()];
    },
  };
}
