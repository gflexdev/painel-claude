// Os gráficos de Finanças (gflexdev/financas#33; estudo financas-areas, seção 4): SVG feito à mão, sem biblioteca, com as
// três formas que se repetem. Cada forma é pura: recebe os dados já escritos (o texto de cada valor vem de quem chama) e
// devolve uma Figura, sem DOM: o que desenhar, a frase que diz a conclusão e a tabela equivalente. `figura(f)` desenha.
//
// API
//   degraus({ frase, legenda, colunas, pontos, fim?, rotuloX, marcas?, destaques? }) → Figura
//     Linha em degraus: o valor muda no ponto e fica até o próximo. pontos = [{ x, y, valor, nota? }] em ordem de x
//     (x é um número, ex.: dias desde hoje; `valor` é o y escrito; `nota`, o que houve no ponto). `fim` é o x onde a
//     linha acaba (padrão: o do último ponto). A escala inclui o zero, que tem a linha mais forte; o trecho abaixo de
//     zero fica no erro. rotuloX(x) escreve um x ("23/01"). marcas = [{ x, nome }]: um tique no eixo com o nome curto
//     (no celular, só o tique). destaques = [{ ponto, texto }]: o índice de um ponto e o rótulo dele (o menor saldo).
//     Tabela: `colunas` (2 ou 3) com [rotuloX(x), valor, nota].
//     tracejada = { nome, pontos }: uma segunda linha em degraus, tracejada (a média), na mesma escala e com o nome no
//     fim; a linha dos `pontos` acaba no `fim` dela e a escala vai até o fim da tracejada. Tabela: [rotuloX(x), valor
//     da linha (— depois do fim dela), valor da tracejada], uma linha por ponto da tracejada.
//   barras({ frase, legenda, rotulo, series, grupos, formatar, horizontal?, aparte?, corte? }) → Figura
//     series = [{ nome, cor, tracejada? }], cor de 1 a 6 ou 'outras' (a cor da coisa, nunca a da posição); `tracejada`
//     é o previsto (só o contorno, tracejado), na mesma cor do real; grupos = [{ rotulo,
//     valores }], um número ≥ 0 por série. Com mais de uma série, empilha e mostra a legenda. `horizontal` deita as
//     barras (o rótulo do grupo fica em cima da barra). Tabela: [rotulo, ...as séries, 'Total' quando empilha].
//     aparte = { nome } (só de pé): cada grupo traz `aparte`, um valor desenhado tracejado ao lado da pilha, fora dela
//     (o Extraordinário), na mesma escala; entra na legenda e por último na tabela.
//     `corte` (de pé): a barra que não cabe (mais que o dobro da segunda) é cortada com a marca e o valor escrito.
//   bala({ frase, legenda, colunas, linhas, formatar }) → Figura
//     linhas = [{ rotulo, valor, alvo, cor? }]: a barra do valor e o tique do alvo (a média), todas na mesma escala;
//     `cor` (1 a 6 ou 'outras') é a da coisa, sem ela a barra fica neutra.
//     Tabela: `colunas` (3) com [rotulo, formatar(valor), formatar(alvo)].
//   linhas({ frase, legenda, colunas, rotulosX, series, formatar }) → Figura
//     Uma linha por série que desce até zero (quanto falta pagar de cada contrato), cada uma parando no primeiro zero,
//     com o nome no fim (cada nome num andar); mais de 4, só a soma, numa linha neutra. series = [{ nome, cor, valores, fim }], um valor por
//     rotulosX (pontos igualmente espaçados); `fim` é o texto de quando a série acaba. Tabela: `colunas` (3) com
//     [nome, formatar(primeiro valor), fim], uma linha por série e o 'Total'.
//   figura(f, escolha?) → <figure>: o SVG com role="img" e a frase, a dica ao passar o mouse (ou tocar e arrastar) e o
//     "Ver como tabela". escolha = { rotulo(i), foco(i), atual, escolher(i) } (barras de pé): cada nome embaixo vira um
//     botão que escolhe o grupo (o mês), e o clique no gráfico escolhe o grupo sob o ponteiro.
//
// Cor por classe (financas.css, com os tokens --cb-fin-*), nunca hex aqui. Nada anima: a visão repinta a cada troca
// (30/60/90, lado, mês), e o gráfico que entrasse de novo a cada clique piscaria.
import { el } from './format.js';

const SVG = 'http://www.w3.org/2000/svg';
/** O respiro (em % da altura) acima e abaixo da linha em degraus. */
const RESPIRO = 8;
/** A barra mais alta ocupa tanto da altura (ou da largura, deitada). */
const CHEIO = 90;
/** Dois nomes de marca mais perto que isto (em % da largura) se cobririam: o segundo fica só no tique. */
const ENTRE_NOMES = 12;
/** O vão mínimo (px) entre dois nomes na tela; o que encostaria no anterior some (o nome fica no tique e na dica). */
const VAO_ENTRE_NOMES = 8;

/** Os 12% não bastam num gráfico estreito com muitas marcas (o caixa de 90 dias): mede na tela a cada mudança de largura. */
function semEncostar(nomes) {
  new ResizeObserver(() => {
    let fim = -Infinity;
    for (const span of nomes.children) {
      span.hidden = false;
      const caixa = span.getBoundingClientRect();
      if (caixa.left < fim + VAO_ENTRE_NOMES) span.hidden = true;
      else fim = caixa.right;
    }
  }).observe(nomes);
}

const r = (n) => Math.round(n * 100) / 100;
const negativo = (v) => Math.round(v * 100) < 0;
const entre = (n, de, ate) => Math.min(ate, Math.max(de, n));

export function degraus({ frase, legenda, colunas, pontos, fim, rotuloX, marcas = [], destaques = [], tracejada }) {
  const x0 = pontos[0].x;
  const x1 = Math.max(fim ?? pontos.at(-1).x, tracejada?.pontos.at(-1).x ?? x0, x0 + 1);
  // Sem a tracejada, a linha vai até o fim da escala, como sempre.
  const fimDaLinha = tracejada ? (fim ?? pontos.at(-1).x) : x1;
  const ys = [...pontos, ...(tracejada?.pontos ?? [])].map((p) => p.y);
  const baixo = Math.min(0, ...ys);
  const alto = Math.max(0, ...ys) > baixo ? Math.max(0, ...ys) : baixo + 1;
  const px = (x) => r(((x - x0) / (x1 - x0)) * 100);
  const py = (v) => r(RESPIRO + ((alto - v) / (alto - baixo)) * (100 - 2 * RESPIRO));

  // Dois caminhos: acima e abaixo de zero; o traço vertical que cruza o zero se parte nele.
  const d = { acima: '', abaixo: '' };
  const traco = (v, de, ate) => { d[negativo(v) ? 'abaixo' : 'acima'] += `M${de}L${ate}`; };
  pontos.forEach((p, i) => {
    const prox = pontos[i + 1];
    const xa = px(p.x);
    const xb = px(prox?.x ?? fimDaLinha);
    traco(p.y, `${xa} ${py(p.y)}`, `${xb} ${py(p.y)}`);
    if (!prox) return;
    if (negativo(p.y) === negativo(prox.y)) traco(p.y, `${xb} ${py(p.y)}`, `${xb} ${py(prox.y)}`);
    else {
      traco(p.y, `${xb} ${py(p.y)}`, `${xb} ${py(0)}`);
      traco(prox.y, `${xb} ${py(0)}`, `${xb} ${py(prox.y)}`);
    }
  });
  let media = '';
  tracejada?.pontos.forEach((p, i) => {
    const prox = tracejada.pontos[i + 1];
    const xb = px(prox?.x ?? x1);
    media += `M${px(p.x)} ${py(p.y)}L${xb} ${py(p.y)}${prox ? `L${xb} ${py(prox.y)}` : ''}`;
  });
  const formas = [
    ['line', { x1: 0, x2: 100, y1: py(0), y2: py(0), class: 'fin-grafico-zero' }],
    ...(media ? [['path', { d: media, class: 'fin-grafico-linha tracejada' }]] : []),
    ...marcas.map((m) => ['line', { x1: px(m.x), x2: px(m.x), y1: 100 - RESPIRO / 2, y2: 100, class: 'fin-grafico-tique' }]),
    ...Object.entries(d).filter(([, caminho]) => caminho).map(([lado, caminho]) => ['path', { d: caminho, class: lado === 'abaixo' ? 'fin-grafico-linha abaixo' : 'fin-grafico-linha' }]),
  ];
  let ultimo = -Infinity;
  const nomes = [];
  for (const m of [...marcas].sort((a, b) => a.x - b.x)) {
    if (px(m.x) - ultimo < ENTRE_NOMES) continue;
    ultimo = px(m.x);
    nomes.push({ x: ultimo, texto: m.nome });
  }
  const rotulos = destaques.map((t) => ({ x: px(pontos[t.ponto].x), y: py(pontos[t.ponto].y), texto: t.texto, ponto: true }));
  const ultima = tracejada?.pontos.at(-1);
  if (ultima) rotulos.push({ x: px(ultima.x), y: py(ultima.y), texto: tracejada.nome, ponto: true });
  const tabela = {
    legenda,
    colunas,
    linhas: tracejada
      ? tracejada.pontos.map((t) => [rotuloX(t.x), (t.x <= fimDaLinha && pontos.findLast((q) => q.x <= t.x)?.valor) || '—', t.valor])
      : pontos.map((p) => [rotuloX(p.x), p.valor, p.nota ?? ''].slice(0, colunas.length)),
  };
  return {
    tipo: 'degraus',
    frase,
    tabela,
    // A nota (o que houve) é texto e fica à esquerda; com a tracejada, a terceira coluna é número.
    colunaDeNota: tracejada ? -1 : 2,
    formas,
    rotulos,
    nomes,
    eixo: [rotuloX(x0), rotuloX(x1)],
    eixoDaDica: 'x',
    /** O dia sob o ponteiro (fração da largura): o valor que vale nele e, se é o dia de um ponto, o que houve. */
    dicaEm(fracao) {
      const x = Math.round(x0 + fracao * (x1 - x0));
      if (tracejada) {
        const i = Math.max(0, tracejada.pontos.findLastIndex((q) => q.x <= x));
        return { pos: px(x), linhas: dicaDaLinha(tabela, i) };
      }
      const p = pontos.findLast((q) => q.x <= x) ?? pontos[0];
      return { pos: px(x), linhas: [rotuloX(x), p.valor, p.x === x ? p.nota : ''].filter(Boolean) };
    },
  };
}

/** A dica de um grupo (barras) ou de uma linha (bala): o rótulo e "coluna: valor" de cada célula da tabela. */
function dicaDaLinha(tabela, i) {
  const [rotulo, ...celulas] = tabela.linhas[i];
  return [rotulo, ...celulas.map((c, j) => `${tabela.colunas[j + 1]}: ${c}`)];
}

/** Faixas iguais, uma por grupo: a fração do ponteiro diz o grupo. */
function dicaPorFaixa(tabela) {
  const n = tabela.linhas.length;
  return (fracao) => {
    const i = entre(Math.floor(fracao * n), 0, n - 1);
    return { pos: r(((i + 0.5) / n) * 100), linhas: dicaDaLinha(tabela, i) };
  };
}

export function barras({ frase, legenda, rotulo, series, grupos, formatar, horizontal = false, aparte, corte = false }) {
  const empilha = series.length > 1;
  const total = (g) => g.valores.reduce((s, v) => s + v, 0);
  const maximo = (corte && !horizontal && tetoDoCorte(grupos.map(total))) || Math.max(0, ...grupos.map((g) => Math.max(total(g), aparte ? g.aparte : 0))) || 1;
  const faixa = 100 / grupos.length;
  // Com o que fica à parte, a pilha estreita para a barra dele caber ao lado.
  const [inicio, largura] = aparte ? [0.12, 0.45] : [0.2, 0.6];
  const formas = grupos.flatMap((g, i) => {
    let base = 0;
    return g.valores.map((v, j) => {
      // Acima do teto (a barra cortada) não se desenha.
      const de = (Math.min(base, maximo) / maximo) * CHEIO;
      const tamanho = (Math.min(base + v, maximo) / maximo) * CHEIO - de;
      base += v;
      const caixa = horizontal
        ? { x: r(de), y: r(i * faixa + faixa * 0.5), width: r(tamanho), height: r(faixa * 0.4) }
        : { x: r(i * faixa + faixa * inicio), y: r(100 - de - tamanho), width: r(faixa * largura), height: r(tamanho) };
      // Um grupo pode trazer a cor da sua coisa (a Categoria); `cor: null` (a cor ainda não lida) fica neutro.
      const cor = 'cor' in g ? g.cor : series[j].cor;
      return ['rect', { ...caixa, class: `fin-grafico-barra ${cor == null ? 'fin-grafico-valor' : `fin-serie-${cor}`}${series[j].tracejada ? ' tracejada' : ''}` }];
    });
  });
  const cortes = grupos.flatMap((g, i) => (total(g) > maximo ? [corteDaBarra(i, faixa, formatar(total(g)))] : []));
  if (aparte) {
    grupos.forEach((g, i) => {
      const tamanho = (Math.min(g.aparte, maximo) / maximo) * CHEIO;
      if (tamanho) formas.push(['rect', { x: r(i * faixa + faixa * 0.62), y: r(100 - tamanho), width: r(faixa * 0.26), height: r(tamanho), class: 'fin-grafico-barra fin-serie-aparte' }]);
    });
  }
  const tabela = {
    legenda,
    colunas: [rotulo, ...series.map((s) => s.nome), ...(empilha ? ['Total'] : []), ...(aparte ? [aparte.nome] : [])],
    linhas: grupos.map((g) => [g.rotulo, ...g.valores.map(formatar), ...(empilha ? [formatar(total(g))] : []), ...(aparte ? [formatar(g.aparte)] : [])]),
  };
  return {
    tipo: horizontal ? 'barras deitadas' : 'barras',
    frase,
    tabela,
    formas: [...formas, ...cortes.map((c) => c.forma)],
    series: empilha || aparte ? [...series, ...(aparte ? [{ nome: aparte.nome, cor: 'aparte' }] : [])] : [],
    // Deitada, o rótulo vai em cima da barra; de pé, embaixo, no lugar do eixo (e o valor da barra cortada em cima).
    rotulos: horizontal ? grupos.map((g, i) => ({ x: 0, y: r(i * faixa), texto: g.rotulo })) : cortes.map((c) => c.rotulo),
    nomes: horizontal ? [] : grupos.map((g, i) => ({ x: r((i + 0.5) * faixa), texto: g.rotulo })),
    linhas: horizontal ? grupos.length : 0,
    eixoDaDica: horizontal ? 'y' : 'x',
    dicaEm: dicaPorFaixa(tabela),
  };
}

export function bala({ frase, legenda, colunas, linhas, formatar }) {
  const maximo = Math.max(0, ...linhas.flatMap((l) => [l.valor, l.alvo])) || 1;
  const faixa = 100 / linhas.length;
  const x = (v) => r((v / maximo) * CHEIO);
  const formas = linhas.flatMap((l, i) => [
    ['rect', { x: 0, y: r(i * faixa + faixa * 0.5), width: x(l.valor), height: r(faixa * 0.4), class: `fin-grafico-barra ${l.cor ? `fin-serie-${l.cor}` : 'fin-grafico-valor'}` }],
    ['line', { x1: x(l.alvo), x2: x(l.alvo), y1: r(i * faixa + faixa * 0.4), y2: r(i * faixa + faixa * 0.98), class: 'fin-grafico-alvo' }],
  ]);
  const tabela = { legenda, colunas, linhas: linhas.map((l) => [l.rotulo, formatar(l.valor), formatar(l.alvo)]) };
  return {
    tipo: 'bala',
    frase,
    tabela,
    formas,
    rotulos: linhas.map((l, i) => ({ x: 0, y: r(i * faixa), texto: l.rotulo })),
    nomes: [],
    linhas: linhas.length,
    eixoDaDica: 'y',
    dicaEm: dicaPorFaixa(tabela),
  };
}

// ---------- O desenho (DOM) ----------

function noSvg(tag, atributos) {
  const no = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(atributos)) no.setAttribute(k, String(v));
  return no;
}

/** A tabela equivalente; `nota` é o índice da coluna de texto (a nota da linha em degraus), que fica à esquerda. */
function tabelaEquivalente({ legenda, colunas, linhas }, nota) {
  const t = el('table', 'fin-tabela fin-grafico-tabela');
  const cabeca = el('tr');
  cabeca.append(...colunas.map((c, j) => {
    const th = el('th', j && j !== nota ? 'fin-direita' : '', c);
    th.scope = 'col';
    return th;
  }));
  const topo = el('thead');
  topo.append(cabeca);
  const corpo = el('tbody');
  corpo.append(...linhas.map(([primeira, ...resto]) => {
    const tr = el('tr');
    const th = el('th', 'fin-quem', primeira);
    th.scope = 'row';
    tr.append(th, ...resto.map((c, j) => {
      const td = el('td', j + 1 === nota ? 'fin-nota-curta' : 'fin-num fin-direita', c);
      td.dataset.coluna = colunas[j + 1];
      return td;
    }));
    return tr;
  }));
  // Mais de 3 colunas não cabem em 320 px: no celular cada linha vira um bloco, com o nome da coluna em cada valor.
  if (colunas.length > 3) t.classList.add('larga');
  t.append(el('caption', 'fin-so-leitor', legenda), topo, corpo);
  return t;
}

/** Desenha uma Figura: o SVG (role="img", com a frase), os rótulos, a dica e o "Ver como tabela". */
export function figura(f, escolha) {
  const no = el('figure', `fin-grafico ${f.tipo}`);
  if (f.series?.length) {
    const legenda = el('ul', 'fin-grafico-legenda');
    legenda.setAttribute('aria-hidden', 'true');
    legenda.append(...f.series.map((s) => {
      const item = el('li');
      item.append(el('span', `fin-grafico-cor fin-serie-${s.cor}${s.tracejada ? ' tracejada' : ''}`), s.nome);
      return item;
    }));
    no.append(legenda);
  }
  const plot = el('div', 'fin-grafico-plot');
  if (f.linhas) plot.style.setProperty('--fin-linhas', String(f.linhas));
  const svg = noSvg('svg', { viewBox: '0 0 100 100', preserveAspectRatio: 'none', role: 'img', 'aria-label': f.frase });
  svg.append(...f.formas.map(([tag, atributos]) => noSvg(tag, atributos)));
  plot.append(svg);
  for (const rotulo of f.rotulos) {
    // O rótulo de um ponto é uma âncora sem tamanho no ponto (o círculo) e o texto ao lado, para dentro do gráfico.
    const span = rotulo.ponto
      ? el('span', ['fin-grafico-ponto', rotulo.x > 50 && 'direita', rotulo.y < 35 && 'baixo'].filter(Boolean).join(' '))
      : el('span', ['fin-grafico-rotulo', rotulo.classe].filter(Boolean).join(' '), rotulo.texto);
    if (rotulo.ponto) span.append(el('span', '', rotulo.texto));
    span.setAttribute('aria-hidden', 'true');
    span.style.left = `${rotulo.x}%`;
    span.style.top = `${rotulo.y}%`;
    if (rotulo.andar) span.style.setProperty('--andar', String(rotulo.andar));
    plot.append(span);
  }
  const mira = el('span', 'fin-grafico-mira');
  const dica = el('div', 'fin-grafico-dica');
  for (const parte of [mira, dica]) {
    parte.hidden = true;
    parte.setAttribute('aria-hidden', 'true');
  }
  plot.append(mira, dica);
  const esconder = () => { mira.hidden = true; dica.hidden = true; };
  const mostrar = (evento) => {
    const caixa = plot.getBoundingClientRect();
    const fracao = f.eixoDaDica === 'y' ? (evento.clientY - caixa.top) / caixa.height : (evento.clientX - caixa.left) / caixa.width;
    const { pos, linhas } = f.dicaEm(entre(fracao, 0, 1));
    dica.replaceChildren(...linhas.map((l, i) => el(i ? 'span' : 'strong', '', l)));
    plot.dataset.eixo = f.eixoDaDica;
    // Da metade em diante a dica abre para o outro lado, para não passar da borda.
    dica.classList.toggle('depois', pos > 50);
    for (const parte of [mira, dica]) {
      parte.style.setProperty('--pos', `${pos}%`);
      parte.hidden = false;
    }
    if (f.eixoDaDica === 'y') mira.hidden = true;
  };
  plot.addEventListener('pointerdown', mostrar);
  plot.addEventListener('pointermove', mostrar);
  plot.addEventListener('pointerleave', esconder);
  plot.addEventListener('pointercancel', esconder);
  // O dedo que solta some com a dica; o mouse só quando sai.
  plot.addEventListener('pointerup', (e) => e.pointerType !== 'mouse' && esconder());
  // O clique escolhe o grupo sob o ponteiro; pelo teclado, os botões dos nomes fazem o mesmo.
  if (escolha) {
    plot.addEventListener('click', (evento) => {
      const caixa = plot.getBoundingClientRect();
      escolha.escolher(entre(Math.floor(((evento.clientX - caixa.left) / caixa.width) * f.nomes.length), 0, f.nomes.length - 1));
    });
    plot.classList.add('escolhe');
  }
  no.append(plot);
  if (f.nomes.length) {
    const nomes = el('div', 'fin-grafico-nomes');
    if (!escolha) nomes.setAttribute('aria-hidden', 'true');
    nomes.append(...f.nomes.map((n, i) => {
      const lugar = n.x < 10 ? 'inicio' : n.x > 90 ? 'fim' : '';
      if (!escolha) {
        const span = el('span', lugar, n.texto);
        span.style.left = `${n.x}%`;
        return span;
      }
      const botao = el('button', `fin-grafico-escolha${i === escolha.atual ? ' atual' : ''}`, n.texto);
      botao.type = 'button';
      botao.style.left = `${n.x}%`;
      botao.dataset.foco = escolha.foco(i);
      // O nome começa pelo texto que se vê ("nov"), para o comando de voz achar o botão (WCAG 2.5.3).
      botao.setAttribute('aria-label', `${n.texto}, ${escolha.rotulo(i)}`);
      if (i === escolha.atual) botao.setAttribute('aria-current', 'true');
      botao.addEventListener('click', () => escolha.escolher(i));
      return botao;
    }));
    no.append(nomes);
    semEncostar(nomes);
  }
  if (f.eixo) {
    const eixo = el('div', 'fin-grafico-eixo');
    eixo.setAttribute('aria-hidden', 'true');
    eixo.append(el('span', '', f.eixo[0]), el('span', '', f.eixo[1]));
    no.append(eixo);
  }
  const detalhes = el('details', 'fin-grafico-detalhes');
  // Cada gráfico tem o seu "Ver como tabela": o leitor de tela ouve também de qual tabela é (a legenda).
  const ver = el('summary', 'fin-grafico-ver', 'Ver como tabela');
  ver.append(el('span', 'fin-so-leitor', `: ${f.tabela.legenda}`));
  detalhes.append(ver, tabelaEquivalente(f.tabela, f.colunaDeNota ?? -1));
  no.append(detalhes);
  return no;
}

// ---------- A linha pequena (gflexdev/financas#47) ----------
// linhaPequena({ frase, passado, futuro }) → { tipo, frase, formas }
//   O saldo de uma conta no cartão dela: só a forma, sem eixo, dica nem tabela (os números ficam no cartão; estudo,
//   seção 3.2). passado e futuro = [{ x, y }] em ordem de x, x em dias desde hoje (o passado acaba em 0, o futuro
//   começa em 0). Em degraus, o passado contínuo, o futuro tracejado (o previsto) e a marca de hoje.
// linhaPequenaNo(f) → <svg role="img"> com a frase.

export function linhaPequena({ frase, passado, futuro }) {
  const todos = [...passado, ...futuro];
  const x0 = Math.min(...todos.map((p) => p.x));
  const x1 = Math.max(x0 + 1, ...todos.map((p) => p.x));
  const baixo = Math.min(...todos.map((p) => p.y));
  const alto = Math.max(...todos.map((p) => p.y));
  const px = (x) => r(((x - x0) / (x1 - x0)) * 100);
  // Saldo que não muda fica no meio, não colado numa borda.
  const py = (v) => (alto === baixo ? 50 : r(RESPIRO + ((alto - v) / (alto - baixo)) * (100 - 2 * RESPIRO)));
  const caminho = (pontos) => pontos.map((p, i) => (i ? `H${px(p.x)}V${py(p.y)}` : `M${px(p.x)} ${py(p.y)}`)).join('');
  return {
    tipo: 'linha-pequena',
    frase,
    formas: [
      ['line', { x1: px(0), x2: px(0), y1: 0, y2: 100, class: 'fin-grafico-hoje' }],
      ...(passado.length ? [['path', { d: caminho(passado), class: 'fin-grafico-linha' }]] : []),
      ...(futuro.length ? [['path', { d: caminho(futuro), class: 'fin-grafico-linha previsto' }]] : []),
    ],
  };
}

export function linhaPequenaNo(f) {
  const svg = noSvg('svg', { viewBox: '0 0 100 100', preserveAspectRatio: 'none', role: 'img', 'aria-label': f.frase, class: 'fin-linha-pequena' });
  svg.append(...f.formas.map(([tag, atributos]) => noSvg(tag, atributos)));
  return svg;
}

// ---------- Compromissos (gflexdev/financas#39): a barra cortada e as linhas que descem até zero ----------

/** O teto da escala quando a maior barra passa do dobro da segunda: um quarto acima da segunda; senão, 0 (sem corte). */
function tetoDoCorte(totais) {
  const [maior, segunda] = [...totais].sort((a, b) => b - a);
  return segunda > 0 && maior > 2 * segunda ? segunda * 1.25 : 0;
}

/** A marca de corte (uma faixa inclinada da cor do fundo, perto do topo) e o valor escrito em cima da barra. */
function corteDaBarra(i, faixa, texto) {
  const x = i * faixa + faixa * 0.2;
  const largura = faixa * 0.6;
  const y = 100 - CHEIO + 12;
  const pontos = [[x - 1, y + 3], [x + largura + 1, y], [x + largura + 1, y - 3], [x - 1, y]];
  // Perto da borda o valor se alinha à barra, para dentro do gráfico.
  const centro = x + largura / 2;
  const lado = centro < 15 ? 'inicio' : centro > 85 ? 'fim' : '';
  return {
    forma: ['polygon', { points: pontos.map((p) => p.map(r).join(',')).join(' '), class: 'fin-grafico-corte' }],
    rotulo: { x: r(lado === 'inicio' ? x : lado === 'fim' ? x + largura : centro), y: 100 - CHEIO, texto, classe: `corte ${lado}`.trim() },
  };
}

/** Até tantas linhas, cada uma com o nome no fim; mais que isso, só a soma. */
const LINHAS_COM_NOME = 4;

export function linhas({ frase, legenda, colunas, rotulosX, series, formatar }) {
  const n = rotulosX.length;
  const somaEm = (i) => Math.round(series.reduce((s, x) => s + x.valores[i] * 100, 0)) / 100;
  const soma = { nome: 'Todos os contratos', cor: null, valores: rotulosX.map((_, i) => somaEm(i)) };
  const vistas = series.length > LINHAS_COM_NOME ? [soma] : series;
  const alto = Math.max(0, ...vistas.flatMap((s) => s.valores)) || 1;
  const px = (i) => r(n > 1 ? (i / (n - 1)) * 100 : 0);
  const py = (v) => r(RESPIRO + ((alto - v) / alto) * (100 - 2 * RESPIRO));
  // A linha para no primeiro zero: o contrato acabou ali.
  const fimDe = (s) => {
    const i = s.valores.findIndex((v) => Math.round(v * 100) <= 0);
    return i < 0 ? n - 1 : i;
  };
  const caminho = (s) => s.valores.slice(0, fimDe(s) + 1).map((v, i) => `${i ? 'L' : 'M'}${px(i)} ${py(v)}`).join('');
  // Todas acabam no zero: cada nome num andar, na ordem em que acabam, para não se cobrirem.
  const ordem = vistas.map((s, i) => [fimDe(s), i]).sort((a, b) => a[0] - b[0]).map(([, i]) => i);
  const ultima = series.reduce((a, s) => (fimDe(s) > fimDe(a) ? s : a), series[0]);
  return {
    tipo: 'linhas',
    frase,
    tabela: {
      legenda,
      colunas,
      linhas: [
        ...series.map((s) => [s.nome, formatar(s.valores[0]), s.fim]),
        ...(series.length > 1 ? [['Total', formatar(soma.valores[0]), ultima.fim]] : []),
      ],
    },
    formas: [
      ['line', { x1: 0, x2: 100, y1: py(0), y2: py(0), class: 'fin-grafico-zero' }],
      ...vistas.map((s) => ['path', { d: caminho(s), class: s.cor ? `fin-grafico-linha fin-serie-${s.cor}` : 'fin-grafico-linha' }]),
    ],
    // Mais de uma linha: a legenda liga a cor ao nome (docs/interface.md), além do nome no fim de cada uma.
    series: vistas.length > 1 ? vistas : [],
    rotulos: vistas.map((s, i) => ({ x: px(fimDe(s)), y: py(s.valores[fimDe(s)]), texto: s.nome, ponto: true, andar: ordem.indexOf(i) })),
    nomes: [],
    eixo: [rotulosX[0], rotulosX.at(-1)],
    eixoDaDica: 'x',
    dicaEm(fracao) {
      const i = Math.round(fracao * (n - 1));
      return { pos: px(i), linhas: [rotulosX[i], ...vistas.map((s) => `${s.nome}: ${formatar(s.valores[i])}`)] };
    },
  };
}
