// Mapa em ilhas (quadro Web-Mapa): cada projeto é uma ilha num setor em volta do núcleo, com o rótulo (a pílula) no
// alto e as Sessões em arco embaixo dele, dentro de uma elipse que cresce com elas. As Sessões filhas ficam penduradas
// na principal, dentro da mesma ilha; no nível Subagentes, os losangos ficam pendurados na Sessão que os chamou.
// Só a conta, pura: em px do mapa, com o centro do núcleo em (0, 0). Nada se cobre, por construção: dentro de uma
// família os filhos vão lado a lado numa fileira embaixo do pai; as famílias vão em fileiras que não se cruzam; as
// ilhas se afastam do núcleo até nenhuma tocar outra.
import { CORE_RADIUS, linhaDoProjeto } from './orbit.js';

/** Até onde o Mapa mostra: só as ilhas e os rótulos; mais as Sessões (principais e filhas); mais os Subagentes. */
export const NIVEIS = Object.freeze(['projetos', 'sessoes', 'subagentes']);
const NIVEL_PADRAO = 'sessoes';
/** O nível guardado antes das ilhas era o número (1, 2, 3); o terceiro chamava-se "filhas" (Filhas e subagentes). */
const NIVEL_ANTIGO = Object.freeze({ 1: 'projetos', 2: 'sessoes', 3: 'subagentes', filhas: 'subagentes' });

/** O nível guardado neste aparelho, com os valores antigos lidos como o equivalente novo; o resto vira Sessões. */
export function nivelGuardado(valor) {
  if (NIVEIS.includes(valor)) return valor;
  const chave = String(valor);
  return Object.hasOwn(NIVEL_ANTIGO, chave) ? NIVEL_ANTIGO[chave] : NIVEL_PADRAO;
}

/** Raio do astro (58 px; 46 nas filhas e netas; 66 em quem tem filhas à vista), em px do mapa. */
const RAIO_DO_ASTRO = Object.freeze({ sessao: 29, filha: 23, mae: 33 });
/** O nome e a linha embaixo do astro (orbit.css): 150 px de largura (130 no Subagente), 6 px abaixo e ~35 de altura. */
const LARGURA_DO_NOME = Object.freeze({ session: 150, subagente: 130 });
const ABAIXO_DO_ASTRO = 6 + 36;
/** Meio losango do Subagente (22 px). */
const MEIO_LOSANGO = 11;
/** Pílula do projeto: altura, folga dos lados e o texto mais largo que ela mostra (o resto vira reticências). */
const PILULA = Object.freeze({ altura: 50, folga: 28, texto: 240, minimo: 90, letraNome: 8.4, letraResumo: 6.6 });
/** Espaços: entre irmãos numa fileira, do pai até a fileira dos filhos, entre famílias e entre fileiras da ilha. */
const ENTRE_IRMAOS = 16;
const ATE_OS_FILHOS = 14;
const ENTRE_FAMILIAS = 20;
const ENTRE_FILEIRAS = 18;
const ABAIXO_DA_PILULA = 16;
/** Quanto o meio de uma fileira desce em relação às pontas: é o que faz o arco em volta do rótulo. */
const ARCO = 40;
/** Fileira mínima de uma ilha com a tela deitada (em pé, ela encolhe junto); com muitas Sessões ela alarga para a ilha
 * ficar mais ou menos redonda. */
const FILEIRA_MINIMA = 500;
const FILEIRA_POR_AREA = 1.6;
/** Folga entre o que está dentro e a borda tracejada da ilha. */
const BORDA_DA_ILHA = 14;
/** Distância mínima das ilhas ao centro: o núcleo e a legenda embaixo dele. */
const NUCLEO_LIVRE = CORE_RADIUS + 30;
/** Folga entre duas ilhas e passo com que elas se afastam do núcleo até caber. */
const ENTRE_ILHAS = 16;
const PASSO = 1.03;
const VOLTAS = 600;
const AMOSTRAS = 96;

/** Os filhos que aparecem no nível: Sessões filhas a partir de Sessões; Subagentes só no último. */
const filhosNoNivel = (node, nivel) => node.children
  .filter((filho) => filho.kind === 'session' || (filho.kind === 'subagente' && nivel === 'subagentes'));

/** O que um item ocupa em volta do ponto dele (o centro do astro, do losango ou da pílula). */
function caixaDoItem(node, raio, pilula) {
  if (node.kind === 'project') return { e: -pilula.largura / 2, d: pilula.largura / 2, c: -pilula.altura / 2, b: pilula.altura / 2 };
  const meia = LARGURA_DO_NOME[node.kind] / 2;
  const alto = node.kind === 'subagente' ? MEIO_LOSANGO : raio;
  return { e: -meia, d: meia, c: -alto, b: alto + ABAIXO_DO_ASTRO };
}

const mover = (itens, dx, dy) => itens.map((item) => ({ ...item, x: item.x + dx, y: item.y + dy }));

/**
 * Uma Sessão e o que pende dela: os filhos lado a lado numa fileira embaixo, cada um com a própria família.
 * Devolve os itens em volta do ponto da Sessão (0, 0) e a caixa da família inteira.
 */
function familia(node, nivel, depth, pai) {
  const filhos = node.kind === 'session' ? filhosNoNivel(node, nivel) : [];
  const mae = filhos.some((filho) => filho.kind === 'session');
  const raio = node.kind === 'subagente' ? MEIO_LOSANGO : mae ? RAIO_DO_ASTRO.mae : depth >= 3 ? RAIO_DO_ASTRO.filha : RAIO_DO_ASTRO.sessao;
  const caixa = caixaDoItem(node, raio);
  const proprio = { id: node.id, node, depth, raio, mae, pai, x: 0, y: 0 };
  if (!filhos.length) return { itens: [proprio], ...caixa };
  const ramos = filhos.map((filho) => familia(filho, nivel, depth + 1, node.id));
  const largura = ramos.reduce((soma, ramo) => soma + ramo.d - ramo.e, 0) + ENTRE_IRMAOS * (ramos.length - 1);
  const topo = caixa.b + ATE_OS_FILHOS;
  let esquerda = -largura / 2;
  const itens = [proprio];
  let baixo = caixa.b;
  ramos.forEach((ramo) => {
    const x = esquerda - ramo.e;
    const y = topo - ramo.c;
    itens.push(...mover(ramo.itens, x, y));
    baixo = Math.max(baixo, y + ramo.b);
    esquerda += ramo.d - ramo.e + ENTRE_IRMAOS;
  });
  return { itens, e: Math.min(caixa.e, -largura / 2), d: Math.max(caixa.d, largura / 2), c: caixa.c, b: baixo };
}

/** Largura da pílula pelo texto mais comprido (nome ou resumo), como a CSS desenha, com o teto das reticências. */
function larguraDaPilula(projeto) {
  const nome = projeto.machine ? `${projeto.label} · ${projeto.machine}` : projeto.label;
  const texto = Math.max(nome.length * PILULA.letraNome, linhaDoProjeto(projeto).length * PILULA.letraResumo);
  return Math.max(PILULA.minimo, Math.min(PILULA.texto, texto) + PILULA.folga);
}

/** Divide as famílias em fileiras de até `limite` de largura, na ordem. */
function emFileiras(familias, limite) {
  return familias.reduce((fileiras, fam) => {
    const ultima = fileiras[fileiras.length - 1];
    const largura = fam.d - fam.e;
    if (ultima && ultima.largura + ENTRE_FAMILIAS + largura <= limite) {
      return [...fileiras.slice(0, -1), { largura: ultima.largura + ENTRE_FAMILIAS + largura, familias: [...ultima.familias, fam] }];
    }
    return [...fileiras, { largura, familias: [fam] }];
  }, []);
}

/**
 * Uma ilha montada em volta do próprio centro: a pílula no alto e as famílias em fileiras embaixo; na primeira, as das
 * pontas sobem ao lado da pílula quando há espaço, e o meio de cada fileira desce um pouco (o arco).
 */
function ilhaLocal(projeto, nivel, aspecto) {
  const pilula = { largura: larguraDaPilula(projeto), altura: PILULA.altura };
  const caixaPilula = caixaDoItem(projeto, 0, pilula);
  const itens = [{ id: projeto.id, node: projeto, depth: 1, raio: 0, mae: false, pai: null, x: 0, y: 0, ...pilula }];
  const familias = nivel === 'projetos' ? [] : projeto.children.map((filho) => familia(filho, nivel, 2, projeto.id));
  const area = familias.reduce((soma, fam) => soma + (fam.d - fam.e) * (fam.b - fam.c), 0);
  const minima = FILEIRA_MINIMA * Math.min(1, aspecto);
  const redonda = Math.sqrt(area * FILEIRA_POR_AREA * Math.min(1, aspecto));
  const limite = Math.max(minima, redonda, ...familias.map((fam) => fam.d - fam.e));
  let fundo = caixaPilula.b;
  emFileiras(familias, limite).forEach((fileira, n) => {
    let esquerda = -fileira.largura / 2;
    const lugares = fileira.familias.map((fam) => {
      const lugar = { fam, esquerda, meio: esquerda + (fam.d - fam.e) / 2 };
      esquerda += fam.d - fam.e + ENTRE_FAMILIAS;
      return lugar;
    });
    const ponta = Math.max(...lugares.map(({ meio }) => Math.abs(meio))) || 1;
    let fundoDaFileira = fundo;
    lugares.forEach(({ fam, esquerda: inicio, meio }) => {
      // Na primeira fileira, quem fica embaixo da pílula (com folga) começa abaixo dela; as pontas sobem ao lado.
      const sobAPilula = inicio < caixaPilula.d + ENTRE_FAMILIAS && inicio + fam.d - fam.e > caixaPilula.e - ENTRE_FAMILIAS;
      const topo = n > 0 ? fundo + ENTRE_FILEIRAS : sobAPilula ? caixaPilula.b + ABAIXO_DA_PILULA : caixaPilula.c;
      const arco = lugares.length > 1 ? ARCO * (1 - (meio / ponta) ** 2) : 0;
      const x = inicio - fam.e;
      const y = topo - fam.c + arco;
      itens.push(...mover(fam.itens, x, y));
      fundoDaFileira = Math.max(fundoDaFileira, y + fam.b);
    });
    fundo = fundoDaFileira;
  });
  return { node: projeto, ...elipseEmVolta(itens) };
}

/** Proporções (largura / altura) que a elipse de uma ilha experimenta para abraçar o que há dentro. */
const PROPORCOES = Object.freeze(Array.from({ length: 49 }, (_, k) => 0.6 + k * 0.05));

/**
 * A menor elipse (das proporções acima) com todos os cantos de todos os itens dentro, mais a borda; os itens voltam
 * em volta do centro dela.
 */
function elipseEmVolta(itens) {
  const cantos = itens.flatMap((item) => {
    const c = caixaDoItem(item.node, item.raio, item);
    return [[item.x + c.e, item.y + c.c], [item.x + c.d, item.y + c.c], [item.x + c.e, item.y + c.b], [item.x + c.d, item.y + c.b]];
  });
  const xs = cantos.map(([x]) => x);
  const ys = cantos.map(([, y]) => y);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
  const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  const melhor = PROPORCOES.map((proporcao) => {
    const ry = Math.max(...cantos.map(([x, y]) => Math.hypot((x - cx) / proporcao, y - cy)));
    return { rx: proporcao * ry, ry };
  }).reduce((a, b) => (b.rx * b.ry < a.rx * a.ry ? b : a));
  return { rx: melhor.rx + BORDA_DA_ILHA, ry: melhor.ry + BORDA_DA_ILHA, itens: mover(itens, -cx, -cy) };
}

/** Pontos da borda de uma elipse (crescida de `folga`), para conferir se ela toca o núcleo ou outra ilha. */
const bordaDe = ({ x, y, rx, ry }, folga = 0) => Array.from({ length: AMOSTRAS }, (_, k) => {
  const t = (k / AMOSTRAS) * 2 * Math.PI;
  return [x + (rx + folga) * Math.cos(t), y + (ry + folga) * Math.sin(t)];
});
const dentro = ({ x, y, rx, ry }, px, py, folga = 0) => ((px - x) / (rx + folga)) ** 2 + ((py - y) / (ry + folga)) ** 2 <= 1;
const livreDoNucleo = (ilha) => !dentro(ilha, 0, 0) && bordaDe(ilha).every(([px, py]) => Math.hypot(px, py) > NUCLEO_LIVRE);
const seTocam = (a, b) => bordaDe(a, ENTRE_ILHAS / 2).some(([px, py]) => dentro(b, px, py, ENTRE_ILHAS / 2))
  || bordaDe(b, ENTRE_ILHAS / 2).some(([px, py]) => dentro(a, px, py, ENTRE_ILHAS / 2));

/** O setor de cada ilha: começa no alto à esquerda e segue no sentido do relógio; uma só fica à direita. */
const anguloDe = (i, n) => (n === 1 ? 0 : -Math.PI / 2 - Math.PI / n + (i * 2 * Math.PI) / n);

/**
 * Põe as ilhas no anel: cada uma sai do núcleo pelo raio do seu setor até ficar livre dele; depois as que se tocam
 * se afastam juntas, um passo por vez, até nenhuma tocar outra.
 */
function noAnel(locais, aspecto) {
  const n = locais.length;
  const direcoes = locais.map((_, i) => [aspecto * Math.cos(anguloDe(i, n)), Math.sin(anguloDe(i, n))]);
  const lugar = (i, d) => ({ ...locais[i], x: d * direcoes[i][0], y: d * direcoes[i][1] });
  const distancias = locais.map((_, i) => {
    let d = CORE_RADIUS;
    for (let volta = 0; volta < VOLTAS && !livreDoNucleo(lugar(i, d)); volta += 1) d *= PASSO;
    return d;
  });
  for (let volta = 0; volta < VOLTAS; volta += 1) {
    const ilhas = distancias.map((d, i) => lugar(i, d));
    const tocam = new Set();
    ilhas.forEach((a, i) => ilhas.slice(i + 1).forEach((b, k) => {
      if (seTocam(a, b)) { tocam.add(i); tocam.add(i + 1 + k); }
    }));
    if (!tocam.size) break;
    tocam.forEach((i) => { distancias[i] *= PASSO; });
  }
  const media = n ? distancias.reduce((soma, d) => soma + d, 0) / n : CORE_RADIUS;
  return { ilhas: distancias.map((d, i) => lugar(i, d)), anel: { rx: media * aspecto, ry: media } };
}

/**
 * A ordem em que as ilhas giram: os projetos fixados (o mesmo pino dos Quadros) primeiro, na ordem do pino; depois os
 * outros pelo nome. Não segue a urgência: uma ilha não troca de lugar porque uma Sessão dela passou a esperar você.
 * @param {object[]} projetos nós de projeto da árvore (`label`, `groupKey`)
 * @param {string[]} pins as chaves dos projetos fixados
 */
export function ordemDasIlhas(projetos, pins = []) {
  const rank = (node) => { const at = pins.indexOf(node.groupKey); return at === -1 ? pins.length : at; };
  return [...projetos].sort((a, b) => rank(a) - rank(b)
    || String(a.label).localeCompare(String(b.label), 'pt-BR')
    || String(a.groupKey).localeCompare(String(b.groupKey)));
}

/**
 * Árvore (orbit.js#buildTree) → o Mapa em ilhas no nível pedido.
 * @param {object} tree a árvore, com os projetos na ordem em que as ilhas giram (a primeira no alto à esquerda)
 * @param {{ nivel?: string, aspecto?: number }} [opcoes] `aspecto` deita o anel das ilhas (largura / altura)
 * @returns {{ ilhas: object[], itens: object[], anel: { rx: number, ry: number },
 *   limites: { minX: number, maxX: number, minY: number, maxY: number } }}
 *   Cada item: `{ id, node, x, y, depth, raio, mae, ilha, parent }` (a pílula tem também `largura` e `altura`); o
 *   `parent` é o item de onde sai o fio (a pílula, para a Sessão principal; nenhum, para a pílula: o fio sai do núcleo).
 */
export function mapaEmIlhas(tree, { nivel = NIVEL_PADRAO, aspecto = 1.4 } = {}) {
  const qual = nivelGuardado(nivel);
  const { ilhas, anel } = noAnel(tree.children.map((projeto) => ilhaLocal(projeto, qual, aspecto)), aspecto);
  const soltos = ilhas.flatMap((ilha) => ilha.itens.map((item) => ({
    ...item, x: item.x + ilha.x, y: item.y + ilha.y, ilha: ilha.node.id,
  })));
  const itens = soltos.map(({ pai, ...item }) => item);
  const porId = new Map(itens.map((item) => [item.id, item]));
  // O `parent` é o próprio objeto do pai (o fio sai dele), montado aqui mesmo.
  itens.forEach((item, k) => { item.parent = porId.get(soltos[k].pai) ?? null; });
  const limites = ilhas.reduce((t, { x, y, rx, ry }) => ({
    minX: Math.min(t.minX, x - rx), maxX: Math.max(t.maxX, x + rx), minY: Math.min(t.minY, y - ry), maxY: Math.max(t.maxY, y + ry),
  }), { minX: -NUCLEO_LIVRE, maxX: NUCLEO_LIVRE, minY: -NUCLEO_LIVRE, maxY: NUCLEO_LIVRE });
  return { ilhas: ilhas.map(({ node, x, y, rx, ry }) => ({ id: node.id, node, x, y, rx, ry })), itens, anel, limites };
}
