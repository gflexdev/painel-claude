// O modelo da tela da Mesa: puro, sem DOM. Recebe as raias como o GET /api/mesa as entrega e devolve o que cada caixa,
// gaveta, estado e busca mostram. A vista (mesa-view.js) só desenha.
import { quandoFoi, rotaDoProjeto } from './projetos.js';

const PREFIXO = '#/mesa';

/** As quatro caixas, na ordem do mapa, e o grupo da Fila que cada uma lê. */
export const CAIXAS = [
  { id: 'revisar', nome: 'Revisar', grupo: 'revisar', vazia: 'nada esperando review', frase: 'self-review feito, esperando você', coluna: 'self-review feito, esperando você' },
  { id: 'staging', nome: 'Staging', grupo: 'publicarHml', vazia: 'nada aprovado', frase: 'aprovadas, esperando subir para Staging', coluna: 'aprovadas, falta o merge' },
  { id: 'validacao', nome: 'Validação', grupo: 'validacao', vazia: 'ninguém validando', frase: 'com os autores, validando em Staging', coluna: 'vez do autor' },
  { id: 'production', nome: 'Production', grupo: 'publicarProd', vazia: 'nada para subir', frase: 'validadas, esperando subir para Production', coluna: 'validadas em Staging' },
];
const AMBIENTE = { staging: 'Staging', production: 'Production' };

const contar = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const nomeDa = (maquinas, id) => maquinas.find((m) => m.id === id)?.nome ?? id;
const noNa = (maquinas, id) => `${id === 'mac' ? 'no' : 'na'} ${nomeDa(maquinas, id)}`;
const artigo = (maquinas, id) => `${id === 'mac' ? 'O' : 'A'} ${nomeDa(maquinas, id)}`;
const emEspera = (l) => Boolean(l.espera?.em_espera);
const linhasDe = (raia, caixa) => raia.leitura?.grupos?.[caixa.grupo] ?? [];
const daLinha = (l, pr) => pr != null && (l.review === pr || l.hml === pr || l.prod === pr);
const rascunhoDe = (raia, l) => (raia.rascunhos ?? []).find((r) => r.pr === l.review || r.pr === l.hml);
const passoDe = (raia, l) => (raia.passos ?? []).find((p) => p.passo === 'review' && daLinha(l, p.pr));
const maisAntiga = (linhas) => [...linhas].sort((a, b) => Date.parse(a.desde) - Date.parse(b.desde));

/** O endereço da Mesa: #/mesa, a raia aberta, a gaveta de uma caixa ou a Ficha de um PR. */
export function rotaDaMesa(raia, caixa, pr) {
  if (!raia) return PREFIXO;
  const base = `${PREFIXO}/${encodeURIComponent(raia)}`;
  if (pr) return `${base}/ficha/${pr}`;
  return caixa ? `${base}/${caixa}` : base;
}

/** O que o endereço abre na Mesa, ou null se ele não é da Mesa. Caixa desconhecida abre só a raia. */
export function mesaDoEndereco(hash) {
  const h = String(hash ?? '');
  if (h !== PREFIXO && !h.startsWith(`${PREFIXO}/`)) return null;
  const [raiaCrua, caixa, pr] = h.slice(PREFIXO.length + 1).split('/');
  let raia = null;
  try {
    raia = raiaCrua ? decodeURIComponent(raiaCrua) : null;
  } catch {
    return null;
  }
  if (caixa === 'ficha' && /^\d+$/.test(pr ?? '')) return { raia, caixa: null, pr: Number(pr) };
  return { raia, caixa: CAIXAS.some((c) => c.id === caixa) ? caixa : null, pr: null };
}

/** Rascunhos de review prontos que têm linha em Revisar: é a sua vez de dar o OK. */
function prontos(raia) {
  return linhasDe(raia, CAIXAS[0]).filter((l) => rascunhoDe(raia, l));
}

/** Rascunhos sem linha em Revisar: sobraram de PRs que já andaram. */
function sobras(raia) {
  const revisar = linhasDe(raia, CAIXAS[0]);
  return (raia.rascunhos ?? [])
    .filter((r) => !revisar.some((l) => r.pr === l.review || r.pr === l.hml));
}

/** As Sessões de passo que rodam fora da Mesa, na caixa de cada uma. */
function sessoesDa(raia, caixa, maquinas) {
  return (raia.passos ?? []).flatMap((p) => {
    const onde = nomeDa(maquinas, p.maquina);
    if (caixa.id === 'revisar' && p.passo === 'review') {
      return [{ tipo: 'fora', modo: 'revisao', titulo: `Review #${p.pr} · @${p.login} · ${onde} · fora da Mesa`, passo: p }];
    }
    if (p.passo === 'train' && p.ambiente === caixa.id) {
      return [{ tipo: 'fora', modo: 'publicacao', titulo: `Train de ${AMBIENTE[p.ambiente]} · @${p.login} · ${onde} · fora da Mesa`, passo: p }];
    }
    return [];
  });
}

/** As quatro caixas de uma raia: número (sem as em Espera), tipo da caixa, selos, sessões e a linha de baixo. */
export function caixasDaRaia(raia, maquinas, agora) {
  return CAIXAS.map((caixa, i) => {
    const todas = linhasDe(raia, caixa);
    const ativas = todas.filter((l) => !emEspera(l));
    const n = raia.leitura ? ativas.length : null;
    const vez = caixa.id === 'revisar' ? prontos(raia).length : 0;
    const espera = todas.length - ativas.length;
    const sobrou = caixa.id === 'revisar' ? sobras(raia).length : 0;
    const alerta = todas.filter((l) => l.alerta).length;
    const comPasso = sessoesDa(raia, caixa, maquinas);
    const sessoes = comPasso.map(({ tipo, modo, titulo }) => ({ tipo, modo, titulo }));
    const selos = [
      vez && { tipo: 'vez', t: `${vez} sua vez` },
      espera && { tipo: 'espera', t: `‖ ${espera}` },
      sobrou && { tipo: 'sobras', t: contar(sobrou, 'rascunho sem uso', 'rascunhos sem uso') },
      alerta && { tipo: 'alerta', t: `${alerta} em alerta` },
    ].filter(Boolean);
    let tipo = 'vazia';
    if (caixa.id === 'validacao' && n) tipo = 'autor';
    else if (vez) tipo = 'wait';
    else if (sessoes.length) tipo = 'run';
    else if (n) tipo = 'livre';
    const maquinasFora = [...new Set(comPasso.map((s) => nomeDa(maquinas, s.passo.maquina)))];
    return {
      id: caixa.id, nome: caixa.nome, n, tipo, selos, sessoes,
      href: rotaDaMesa(raia.id, caixa.id), rotulo: `Abrir ${caixa.nome} de ${raia.nome}`,
      linha: raia.leitura ? linhaDaCaixa(caixa, ativas, comPasso, vez, maquinas) : '',
      quem: maquinasFora.length ? `fora da Mesa · ${maquinasFora.join(', ')}` : null,
      seta: Boolean(raia.leitura?.setas?.[i]),
    };
  });
}

function linhaDaCaixa(caixa, ativas, comPasso, vez, maquinas) {
  const train = comPasso.find((s) => s.passo.passo === 'train')?.passo;
  if (train) return `Train de ${AMBIENTE[train.ambiente]} de @${train.login} ${noNa(maquinas, train.maquina)}`;
  const partes = [];
  if (comPasso.length) partes.push(`${comPasso.length} em review`);
  if (vez) partes.push(contar(vez, 'rascunho pronto para o seu OK', 'rascunhos prontos para o seu OK'));
  if (partes.length) return partes.join(' · ');
  if (!ativas.length) return caixa.vazia;
  const antiga = `a mais antiga parada há ${maisAntiga(ativas)[0].parada}`;
  return caixa.id === 'validacao' ? `com os autores · ${antiga}` : antiga;
}

/** O pulso do topo: quantas esperam review, Staging e Production, somadas as raias. */
export function pulso(raias, maquinas, agora) {
  const soma = (i) => raias.reduce((t, r) => t + (caixasDaRaia(r, maquinas, agora)[i].n ?? 0), 0);
  return [{ n: soma(0), nome: 'para revisar' }, { n: soma(1), nome: 'para Staging' }, { n: soma(3), nome: 'para Production' }];
}

/** Quantos rascunhos prontos esperam o seu OK, em todas as raias. */
export function suaVez(raias) {
  return raias.reduce((t, r) => t + prontos(r).length, 0);
}

/**
 * O estado que troca o mapa da raia por uma linha de aviso, ou null para o mapa.
 * Ordem: sem clone, medindo, erro da última medição, login vencido, só ler, tudo em dia.
 */
export function estadoDaRaia(raia, logins, maquinas, agora) {
  const { leitura, erro } = raia;
  const idade = leitura ? quandoFoi(leitura.em, agora) : null;
  const ficam = idade ? ` Ficam os números de ${idade}.` : '';
  const estado = (tipo, caso, texto, botao = null) => ({ tipo, caso, texto, botao });
  const falta = raia.semClone?.[0];
  if (falta) {
    const onde = falta.caminho ? ` em ${falta.caminho}.` : ' deste repositório.';
    return estado('sem-clone', `SEM O CLONE ${noNa(maquinas, falta.maquina).toUpperCase()}`,
      `${artigo(maquinas, falta.maquina)} não tem o clone${onde}`, { t: 'Cadastrar a pasta', acao: 'projeto' });
  }
  if (raia.medindo) {
    const s = Math.round((agora - raia.medindo.desde) / 1000);
    return estado('medindo', 'MEDINDO', leitura
      ? `Medindo a Fila, ${s} s. Os números são da leitura de ${idade}.`
      : `Medindo a Fila pela primeira vez, ${s} s.`);
  }
  const medir = (t) => ({ t, acao: 'medir' });
  if (erro?.tipo === 'formato') {
    const boa = leitura ? ` Ficam os números da última leitura boa (${leitura.versao}, ${idade}).` : '';
    return estado('formato', 'FORMATO NOVO DO PLUGIN', `O jp ${erro.versao} mudou a Fila e a Mesa não entendeu a resposta.${boa}`, medir('↻ medir de novo'));
  }
  if (erro?.tipo === 'fora') {
    return estado('fora', 'DEV-FLOW FORA DO AR', idade ? `Dados de ${idade}: o Dev-flow não respondeu.` : 'O Dev-flow não respondeu.', medir('↻ tentar de novo'));
  }
  if (erro?.tipo === 'login') {
    const onde = noNa(maquinas, erro.maquina ?? 'mac');
    return estado('login', `LOGIN VENCIDO ${onde.toUpperCase()}`, `O Dev-flow pediu login ${onde}.${ficam}`);
  }
  if (erro) return estado('falha', 'A MEDIÇÃO FALHOU', `A medição falhou: ${erro.texto}.${ficam}`, medir('↻ medir de novo'));
  const vencido = Object.entries(logins ?? {}).find(([, l]) => l?.estado === 'vencido')?.[0];
  if (vencido) {
    const onde = noNa(maquinas, vencido);
    return estado('login', `LOGIN VENCIDO ${onde.toUpperCase()}`, `O Dev-flow pediu login ${onde}.`);
  }
  if (!leitura) return null;
  if (!leitura.souRevisor) return estado('so-ler', 'SÓ PARA LER', 'Você não é Maintainer aqui: dá para ver a Fila.');
  const g = leitura.grupos;
  if (!g.revisar.length && !g.publicarHml.length && !g.publicarProd.length && !(raia.passos ?? []).length) {
    return estado('em-dia', 'TUDO EM DIA', g.validacao.length ? 'Nada esperando você. A Validação é a vez do autor.' : 'Nada esperando você.');
  }
  return null;
}

/** Por que uma Change está em Espera: o PR de outro repositório que a segura, ou a dependência sem PR. */
export function porqueDaEspera(espera, github) {
  const raiz = espera?.raizes?.[0];
  if (!raiz) return 'espera uma dependência de Release';
  if (raiz.repo && raiz.repo !== github && raiz.numero) return `espera ${raiz.repo.split('/').pop()}#${raiz.numero}`;
  return `espera uma dependência sem PR, a cargo de @${raiz.login}`;
}

/** A situação de uma Change na busca e o tom dela: sua vez, em review fora da Mesa, em Espera ou calmo (null). */
function situacao(raia, l, maquinas) {
  if (emEspera(l)) return { texto: `‖ em Espera: ${porqueDaEspera(l.espera, raia.leitura.github)}`, tom: 'espera' };
  const r = rascunhoDe(raia, l);
  if (r) return { texto: `rascunho pronto para o seu OK · ${nomeDa(maquinas, r.maquina)}`, tom: 'vez' };
  const p = passoDe(raia, l);
  if (p) return { texto: `em review por @${p.login} ${noNa(maquinas, p.maquina)}`, tom: 'fora' };
  return { texto: `${l.label}, parada há ${l.parada}`, tom: null };
}

/**
 * A busca do topo: número de um dos PRs (o da review ou o de Staging), título ou autor.
 * @returns {null | {resultados: object[], acesas: Set<string>, resumo: string, devflow: number | null}}
 */
export function buscar(raias, termo, maquinas, agora) {
  const t = String(termo ?? '').trim();
  if (!t) return null;
  const numero = t.match(/\d+/)?.[0] ?? null;
  const texto = t.toLowerCase();
  const resultados = [];
  for (const raia of raias) {
    for (const caixa of CAIXAS) {
      for (const l of linhasDe(raia, caixa)) {
        const peloNumero = numero && [l.prod, l.review, l.hml].some((n) => n != null && String(n).includes(numero));
        const peloTexto = [l.titulo, l.autor].some((s) => String(s ?? '').toLowerCase().includes(texto));
        if (!peloNumero && !peloTexto) continue;
        const { texto: sit, tom } = situacao(raia, l, maquinas);
        resultados.push({
          pr: l.prod, raia: raia.id, caixa: caixa.id, raiaNome: raia.nome, caixaNome: caixa.nome,
          titulo: l.titulo, autor: l.autor, situacao: sit, tom, href: rotaDaMesa(raia.id, caixa.id),
        });
      }
    }
  }
  const seis = resultados.slice(0, 6);
  const acesas = new Set(seis.map((r) => `${r.raia}/${r.caixa}`));
  if (!seis.length) {
    return {
      resultados: [], acesas, devflow: numero ? Number(numero) : null,
      resumo: `Nenhum PR com “${t}” na Mesa.${numero ? ' Enter procura no Dev-flow.' : ''}`,
    };
  }
  const repos = new Set(seis.map((r) => r.raia)).size;
  const resumo = seis.length === 1
    ? `1 PR em 1 repositório · a caixa dele está acesa na Mesa`
    : `${seis.length} PRs em ${contar(repos, 'repositório', 'repositórios')} · a caixa de cada um está acesa na Mesa`;
  return { resultados: seis, acesas, resumo, devflow: null };
}

/** A gaveta de uma caixa: as Changes mais antigas primeiro, com a sessão de fora e o rascunho de cada uma. */
export function gaveta(raia, caixaId, maquinas, agora) {
  const caixa = CAIXAS.find((c) => c.id === caixaId);
  if (!caixa || !raia.leitura) return null;
  const todas = linhasDe(raia, caixa);
  const ativas = maisAntiga(todas.filter((l) => !emEspera(l)));
  const esperando = todas.filter(emEspera);
  const linhas = ativas.map((l) => {
    const r = caixa.id === 'revisar' ? rascunhoDe(raia, l) : null;
    const p = caixa.id === 'revisar' ? passoDe(raia, l) : null;
    let status = '';
    let statusTipo = null;
    if (r) {
      status = `rascunho pronto: ${r.veredito} · ${contar(r.achados, 'achado', 'achados')} · ${nomeDa(maquinas, r.maquina)}`;
      statusTipo = 'wait';
    } else if (p) {
      status = `em review por @${p.login} · ${nomeDa(maquinas, p.maquina)} · ${quandoFoi(p.desde, agora)}`;
      statusTipo = 'fora';
    }
    return {
      pr: l.prod, titulo: l.titulo, autor: l.autor, idade: l.parada, alerta: l.alerta, status, statusTipo,
      sub: caixa.id === 'revisar' ? `review em #${l.review} · @${l.autor} · ${l.rotulo}` : `review em #${l.review} · @${l.autor}`,
      bundle: l.conjunto ? `Bundle de ${l.conjunto.membros}` : null,
    };
  });
  const train = (raia.passos ?? []).find((p) => p.passo === 'train' && p.ambiente === caixa.id);
  return {
    titulo: `${caixa.nome} · ${raia.nome}`,
    n: ativas.length,
    frase: `${caixa.frase} · mais antigas primeiro`,
    linhas,
    sobras: caixa.id === 'revisar'
      ? sobras(raia).map((r) => ({ pr: r.pr, texto: `rascunho: ${r.veredito} · ${contar(r.achados, 'achado', 'achados')} · ${nomeDa(maquinas, r.maquina)}` }))
      : [],
    train: train
      ? { titulo: `Train de ${AMBIENTE[train.ambiente]} · ${nomeDa(maquinas, train.maquina)}`, sub: `de @${train.login} · fora da Mesa · ${quandoFoi(train.desde, agora)}` }
      : null,
    emEspera: esperando.length ? `+ ${esperando.length} em Espera` : null,
    espera: esperando.map((l) => ({ pr: l.prod, titulo: l.titulo, idade: l.parada, porque: porqueDaEspera(l.espera, raia.leitura.github) })),
  };
}

/** O texto do botão de medir, no topo. */
export function idadeDaLeitura(em, agora) {
  return em ? `medido ${quandoFoi(em, agora)}` : 'ainda não medido';
}

/**
 * O mapa ou a linha de estado de uma raia. Medindo com leitura fica no mapa (os números seguem valendo), com a frase
 * na coluna do nome: senão a medição automática esconderia o mapa a cada 20 min. Só a primeira medição vira linha.
 * @returns {{ estado: object | null, nota: string | null }}
 */
export function mapaOuEstado(raia, estado) {
  if (estado?.tipo === 'medindo' && raia.leitura) return { estado: null, nota: estado.texto };
  return { estado: estado ?? null, nota: null };
}

/** Os selos da coluna do nome: Repositório vigiado e Medição automática. */
export function selosDaRaia(raia) {
  return [
    raia.vigiado && { tipo: 'vigiado', t: 'vigiado', dica: 'Repositório vigiado: Aviso quando entra Change nova' },
    raia.auto && { tipo: 'auto', t: 'auto 20 min', dica: 'Medição automática' },
  ].filter(Boolean);
}

/** A pílula "sua vez" do topo: quantos rascunhos esperam o seu OK, levando à Revisar da primeira raia com um. */
export function pilulaDaVez(raias) {
  const n = suaVez(raias);
  if (!n) return null;
  const raia = raias.find((r) => prontos(r).length);
  return { n, texto: 'sua vez', href: rotaDaMesa(raia.id, 'revisar') };
}

/**
 * A ordem depois de arrastar a raia `de` para o lugar da `para`: o corpo de cada POST /api/mesa/chaves, só das que
 * mudam de lugar (a ordem guardada conta de 1).
 */
export function ordemNova(raias, de, para) {
  const i = raias.findIndex((r) => r.id === de);
  const j = raias.findIndex((r) => r.id === para);
  if (i < 0 || j < 0 || i === j) return [];
  const lista = [...raias];
  lista.splice(j, 0, ...lista.splice(i, 1));
  return lista
    .map((r, k) => ({ r, ordem: k + 1 }))
    .filter(({ r, ordem }) => r.ordem !== ordem)
    .map(({ r, ordem }) => ({ projeto: r.projeto, repositorio: r.repositorio ?? '', ordem }));
}

/** O bloco que toma o lugar das raias: o plugin jp ausente (ou velho) neste Mac, ou a Mesa sem raia nenhuma. */
export function avisoDaMesa({ plugin, pluginProcurado, raias }) {
  if (pluginProcurado && !plugin?.serve) {
    return {
      tipo: 'sem-plugin',
      titulo: plugin ? `O jp ${plugin.versao} deste Mac é velho para a Mesa` : 'O plugin jp não está neste Mac',
      texto: 'A Mesa lê a Fila pelos scripts do jp, da versão 0.49 em diante. Instale ou atualize o plugin no Claude Code e procure de novo. As raias voltam com a última leitura de cada repositório.',
      nota: 'procurado em ~/.claude/plugins/installed_plugins.json',
      botao: '↻ procurar de novo',
    };
  }
  if (!raias.length) {
    return {
      tipo: 'vazia',
      titulo: 'Nenhum repositório na Mesa',
      texto: 'Ligue “Na Mesa” no bloco Dev-flow da página do projeto, ou escolha um repositório em “+ repositório”. A raia aparece com a primeira medição.',
      nota: null,
      botao: null,
    };
  }
  return null;
}

/** O "+ repositório": as raias candidatas com a topologia do Dev-flow que estão fora da Mesa, cada uma com a página do projeto. */
export function foraDaMesa(repositorios) {
  const linhas = repositorios.filter((r) => r.topologia && !r.naMesa).map((r) => ({ id: r.id, nome: r.nome, href: rotaDoProjeto(r.projeto) }));
  return { linhas, vazio: linhas.length ? null : 'Nenhum repositório com a topologia do Dev-flow fora da Mesa.' };
}

/** A resposta de GET /api/mesa/pr/<pr>: uma linha por raia que conhece o PR, com o endereço da ficha, e o resumo. */
export function achadosDoDevflow(pr, { achados, falhas }) {
  const linhas = achados.map((a) => ({ raia: a.raia, nome: a.nome, href: rotaDaMesa(a.raia, null, pr), situacao: a.ficha?.state?.label ?? '' }));
  const base = linhas.length
    ? `#${pr} em ${contar(linhas.length, 'repositório', 'repositórios')}`
    : `Nenhum repositório da Mesa conhece o #${pr}`;
  const falhou = falhas.length ? ` · ${falhas.length} ${falhas.length === 1 ? 'não respondeu' : 'não responderam'}` : '';
  return { linhas, resumo: falhou || linhas.length ? `${base}${falhou}` : `${base}.` };
}

/**
 * O cartão de uma raia no celular (Cel-Mesa): a nota ao lado do nome e as quatro caixas pequenas, cada uma com o
 * número e o que sobra (as em Espera). Com estado, a nota é o caso dele.
 */
export function raiaNoCelular(raia, caixas, estado) {
  const vez = caixas.flatMap((c) => c.selos).find((s) => s.tipo === 'vez');
  const train = (raia.passos ?? []).some((p) => p.passo === 'train');
  let nota = null;
  if (estado) nota = { t: estado.caso, tipo: estado.tipo };
  else if (vez) nota = { t: vez.t, tipo: 'vez' };
  else if (train) nota = { t: 'Train rodando', tipo: 'run' };
  return {
    nota,
    caixas: caixas.map((c) => ({
      id: c.id, nome: c.nome, n: c.n, tipo: c.tipo, href: c.href,
      extra: c.selos.find((s) => s.tipo === 'espera')?.t.replace(' ', '') ?? '',
      rotulo: `${c.nome}: ${c.n ?? 'sem leitura'}`,
    })),
  };
}

/** A linha de baixo do título no celular: a idade da leitura mais velha e quantos repositórios a Mesa tem. */
export function resumoNoCelular(raias, agora) {
  const ems = raias.map((r) => r.leitura?.em).filter(Boolean);
  return `${idadeDaLeitura(ems.length ? Math.min(...ems) : null, agora)} · ${contar(raias.length, 'repositório', 'repositórios')}`;
}
