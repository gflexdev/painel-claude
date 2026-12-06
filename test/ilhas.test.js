import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NIVEIS, mapaEmIlhas, nivelGuardado, ordemDasIlhas } from '../public/ilhas.js';
import { CORE_RADIUS, buildTree } from '../public/orbit.js';

const s = (id, project, status = 'idle', extra = {}) => ({ id, name: id, project, status, machine: '', unseen: false, ...extra });

/** As 9 Sessões do quadro Web-Mapa: 4 projetos, o painel com uma Sessão principal e duas filhas. */
const NOVE = [
  s('Deploy do site', 'loja-web', 'waiting'),
  s('Refatorar o checkout', 'api-pagamentos', 'waiting'),
  s('Testes do carrinho', 'loja-web', 'working', { activity: 'delegate' }),
  s('Documentação da API', 'api-pagamentos', 'idle', { unseen: true }),
  s('Migração do banco', 'api-pagamentos', 'working', { activity: 'web' }),
  s('Painel de agentes', 'painel', 'working', { subagents: [{ id: 'x1', type: 'Explore', status: 'working', activity: 'read' }] }),
  s('Filha: testes', 'painel', 'working', { parentId: 'Painel de agentes' }),
  s('Filha: revisão', 'painel', 'idle', { parentId: 'Painel de agentes' }),
  s('Onboarding de clientes', 'site'),
];

/** 40 Sessões em 7 projetos de tamanhos diferentes, com famílias (filhas e netas) e Subagentes. */
function quarenta() {
  const sessoes = [];
  const tamanhos = [12, 9, 7, 5, 4, 2, 1];
  const situacoes = ['waiting', 'working', 'idle', 'error', 'ended'];
  tamanhos.forEach((n, p) => {
    for (let i = 0; i < n; i += 1) {
      const extra = { subagents: i % 3 === 0 ? [{ id: `a${i}`, type: 'test-runner', status: 'working' }, { id: `b${i}`, type: 'Explore', status: 'waiting' }] : [] };
      if (i > 0 && i % 4 === 1) extra.parentId = `p${p}-s${i - 1}`;
      if (i > 0 && i % 4 === 2 && n > 3) extra.parentId = `p${p}-s${i - 1}`;
      sessoes.push(s(`p${p}-s${i}`, `projeto-${p}`, situacoes[(p + i) % situacoes.length], extra));
    }
  });
  assert.equal(sessoes.length, 40);
  return sessoes;
}

/**
 * O que cada item ocupa na tela, pelas medidas do quadro Web-Mapa (não pelas do módulo): a Sessão é o astro e, embaixo
 * dele (6 px), o nome e a linha numa caixa de 150 px; o Subagente é o losango de 22 px e o nome em 130 px; o projeto é
 * a pílula do tamanho que o mapa deu a ela.
 */
function caixaDe(item) {
  if (item.node.kind === 'project') {
    return { esquerda: item.x - item.largura / 2, direita: item.x + item.largura / 2, cima: item.y - item.altura / 2, baixo: item.y + item.altura / 2 };
  }
  const [meia, alto] = item.node.kind === 'subagente' ? [65, 11] : [75, item.raio];
  return { esquerda: item.x - meia, direita: item.x + meia, cima: item.y - alto, baixo: item.y + alto + 6 + 35 };
}
const cobrem = (a, b) => a.esquerda < b.direita && b.esquerda < a.direita && a.cima < b.baixo && b.cima < a.baixo;
const dentroDaElipse = (ilha, x, y) => ((x - ilha.x) / ilha.rx) ** 2 + ((y - ilha.y) / ilha.ry) ** 2 <= 1 + 1e-9;
const cantos = (c) => [[c.esquerda, c.cima], [c.direita, c.cima], [c.esquerda, c.baixo], [c.direita, c.baixo]];

/** Ninguém cobre ninguém, cada item fica inteiro dentro da ilha do seu projeto e as ilhas não se tocam nem tocam o núcleo. */
function conferir(mapa) {
  const caixas = mapa.itens.map((item) => ({ item, caixa: caixaDe(item) }));
  caixas.forEach((a, i) => caixas.slice(i + 1).forEach((b) => {
    assert.ok(!cobrem(a.caixa, b.caixa), `${a.item.node.label} cobre ${b.item.node.label}`);
  }));
  caixas.forEach(({ item, caixa }) => {
    const ilha = mapa.ilhas.find((i) => i.id === item.ilha);
    assert.ok(ilha, `${item.node.label} sem ilha`);
    cantos(caixa).forEach(([x, y]) => assert.ok(dentroDaElipse(ilha, x, y), `${item.node.label} sai da ilha ${ilha.node.label}`));
  });
  // As elipses, amostradas na borda: nenhuma entra em outra nem no núcleo (o raio dele mais a legenda embaixo).
  const borda = (ilha) => Array.from({ length: 180 }, (_, k) => {
    const t = (k / 180) * 2 * Math.PI;
    return [ilha.x + ilha.rx * Math.cos(t), ilha.y + ilha.ry * Math.sin(t)];
  });
  mapa.ilhas.forEach((a, i) => {
    assert.ok(borda(a).every(([x, y]) => Math.hypot(x, y) > CORE_RADIUS + 10), `a ilha ${a.node.label} entra no núcleo`);
    mapa.ilhas.slice(i + 1).forEach((b) => {
      assert.ok(!borda(a).some(([x, y]) => dentroDaElipse(b, x, y)) && !borda(b).some(([x, y]) => dentroDaElipse(a, x, y)),
        `as ilhas ${a.node.label} e ${b.node.label} se tocam`);
    });
  });
}

test('ilhas: 9 Sessões como no quadro, sem nada se cobrindo e cada Sessão dentro da ilha do seu projeto', () => {
  const mapa = mapaEmIlhas(buildTree(NOVE), { nivel: 'sessoes' });
  assert.deepEqual(mapa.ilhas.map((i) => i.node.label), ['loja-web', 'api-pagamentos', 'painel', 'site']);
  assert.equal(mapa.itens.filter((i) => i.node.kind === 'session').length, 9);
  conferir(mapa);
});

test('ilhas: 40 Sessões em 7 projetos, com filhas, netas e Subagentes, sem nada se cobrindo, em pé ou deitado', () => {
  ['sessoes', 'subagentes'].forEach((nivel) => [0.75, 1.4, 1.9].forEach((aspecto) => {
    const mapa = mapaEmIlhas(buildTree(quarenta()), { nivel, aspecto });
    assert.equal(mapa.ilhas.length, 7);
    assert.equal(mapa.itens.filter((i) => i.node.kind === 'session').length, 40);
    conferir(mapa);
  }));
});

test('ilhas: na tela em pé (celular) as ilhas ficam mais estreitas, com menos Sessões por fileira', () => {
  const tres = buildTree([s('a', 'p'), s('b', 'p'), s('c', 'p')]);
  const deitada = mapaEmIlhas(tres, { aspecto: 1.6 }).ilhas[0];
  const emPe = mapaEmIlhas(tres, { aspecto: 0.75 }).ilhas[0];
  assert.ok(emPe.rx < deitada.rx && emPe.ry > deitada.ry, `em pé ${Math.round(emPe.rx)}×${Math.round(emPe.ry)}`);
});

test('ilhas: os níveis são Projetos (só ilhas e rótulos), Sessões (principais e filhas) e Subagentes (mais os losangos)', () => {
  assert.deepEqual(NIVEIS, ['projetos', 'sessoes', 'subagentes']);
  const tree = buildTree(NOVE);
  const nomes = (nivel) => mapaEmIlhas(tree, { nivel }).itens.map((i) => i.node.label).sort().join(',');
  assert.equal(nomes('projetos'), 'api-pagamentos,loja-web,painel,site');
  assert.ok(nomes('sessoes').includes('Filha: testes') && nomes('sessoes').includes('Filha: revisão'), 'as filhas já aparecem em Sessões');
  assert.ok(!nomes('sessoes').includes('Explore'));
  assert.ok(nomes('subagentes').includes('Explore'));
  assert.equal(mapaEmIlhas(tree, { nivel: 'projetos' }).ilhas.length, 4, 'em Projetos as ilhas continuam');
});

test('ilhas: um nível guardado com o nome ou o número antigo abre como o equivalente novo', () => {
  assert.equal(nivelGuardado('filhas'), 'subagentes');
  assert.equal(nivelGuardado(3), 'subagentes');
  assert.equal(nivelGuardado(2), 'sessoes');
  assert.equal(nivelGuardado(1), 'projetos');
  assert.equal(nivelGuardado('subagentes'), 'subagentes');
  [undefined, null, 0, 9, 'toString', '__proto__', {}, 'qualquer'].forEach((valor) => assert.equal(nivelGuardado(valor), 'sessoes'));
});

test('ilhas: as filhas pendem da principal e os Subagentes da Sessão que os chamou, com o fio saindo dela', () => {
  const { itens } = mapaEmIlhas(buildTree(NOVE), { nivel: 'subagentes' });
  const item = (label) => itens.find((i) => i.node.label === label);
  const mae = item('Painel de agentes');
  ['Filha: testes', 'Filha: revisão', 'Explore'].forEach((label) => {
    assert.equal(item(label).parent, mae, `${label} pende da principal`);
    assert.ok(item(label).y > mae.y + mae.raio, `${label} embaixo da principal`);
  });
  assert.ok(mae.mae && mae.raio > item('Deploy do site').raio && item('Filha: testes').raio < item('Deploy do site').raio,
    'a principal com filhas é maior; as filhas, menores');
  assert.equal(item('Deploy do site').parent, item('loja-web'), 'a principal liga no rótulo da ilha');
  assert.equal(item('loja-web').parent, null, 'o rótulo liga no núcleo');
  assert.ok(item('loja-web').y < item('Deploy do site').y && item('loja-web').y < item('Testes do carrinho').y, 'o rótulo no alto da ilha');
});

test('ilhas: a ilha cresce com as Sessões e o mapa todo cabe nos limites, com o núcleo', () => {
  const ilhaCom = (n) => mapaEmIlhas(buildTree(Array.from({ length: n }, (_, i) => s(`s${i}`, 'p')))).ilhas[0];
  const area = ({ rx, ry }) => rx * ry;
  assert.ok(area(ilhaCom(1)) < area(ilhaCom(3)) && area(ilhaCom(3)) < area(ilhaCom(9)));
  const mapa = mapaEmIlhas(buildTree(quarenta()), { nivel: 'subagentes', aspecto: 1.5 });
  const { minX, maxX, minY, maxY } = mapa.limites;
  mapa.ilhas.forEach(({ x, y, rx, ry, node }) => assert.ok(x - rx >= minX && x + rx <= maxX && y - ry >= minY && y + ry <= maxY, node.label));
  assert.ok(minX <= -CORE_RADIUS && maxX >= CORE_RADIUS && minY <= -CORE_RADIUS && maxY >= CORE_RADIUS);
});

test('ilhas: cada projeto no seu setor, a primeira ilha no alto à esquerda, girando no sentido do relógio', () => {
  const [lojaWeb, api, painel, site] = mapaEmIlhas(buildTree(NOVE)).ilhas;
  assert.ok(lojaWeb.x < 0 && lojaWeb.y < 0, 'alto à esquerda');
  assert.ok(api.x > 0 && api.y < 0, 'alto à direita');
  assert.ok(painel.x > 0 && painel.y > 0, 'embaixo à direita');
  assert.ok(site.x < 0 && site.y > 0, 'embaixo à esquerda');
  assert.ok(mapaEmIlhas(buildTree([s('a', 'p')])).ilhas[0].x > 0, 'uma ilha só fica ao lado do núcleo');
});

test('as ilhas giram na ordem do pino e depois do nome, não da urgência', () => {
  const p = (label, machine = '') => ({ label, groupKey: `${machine}|${label}` });
  const projetos = [p('site'), p('api-pagamentos'), p('painel'), p('loja-web'), p('loja-web', 'vps-dev')];
  const ordem = ordemDasIlhas(projetos, ['|painel']).map((n) => n.groupKey);
  assert.deepEqual(ordem, ['|painel', '|api-pagamentos', '|loja-web', 'vps-dev|loja-web', '|site']);
  assert.equal(projetos[0].label, 'site', 'não muda a lista recebida');
});
