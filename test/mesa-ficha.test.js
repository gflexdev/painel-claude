// test/mesa-ficha.test.js
// A Ficha da Change (spec do PR 8, 3.12 e 4.2 critério 10): o que ela mostra, com a saída de `flow.sh --json --pr 1170`
// do jp 0.49.2 gravada no jp falso. Horários do Rio (o canvas foi desenhado nele).
process.env.TZ = 'America/Sao_Paulo';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ABRE_O_PASSO, diasUteis, erroDaFicha, fichaDaChange, textoDoAviso } from '../public/mesa-ficha.js';

const DADOS = JSON.parse(readFileSync(new URL('./fixtures/jp-falso/dados/fichas/jaguar-beta-1170.json', import.meta.url), 'utf8'));
const AGORA = Date.parse(DADOS.obs.now);
/** A linha do #1170 na última leitura da raia, como o jp falso a monta (em Espera do jaguar-plus#3649). */
const LINHA = {
  prod: 1170, hml: 1171, review: 1171, titulo: 'feat(npi-range-expansion): tela NPI & Range Expansion, fase 1', autor: 'batistaonebeat',
  espera: {
    em_espera: true, segura: 0, ambiente: 'HML',
    raizes: [{ tipo: 'pr', repo: 'onebeatco/jaguar-plus', numero: 3649 }],
    linhas: [{ ordem: 1, ambiente: 'HML', oque: 'endpoints do NPI no jaguar-plus', situacao: 'pending', quem: 'jaguar-plus#3649', texto: 'Staging PR in Draft', pr: { repo: 'onebeatco/jaguar-plus', numero: 3649 } }],
    cobranca: { papel: 'author', login: 'igormeloonebeat' },
  },
};
const RAIA = {
  id: 'BETA', nome: 'BETA', cor: 1,
  leitura: { github: 'onebeatco/jaguar-beta', grupos: { revisar: [], publicarHml: [LINHA], validacao: [], publicarProd: [] } },
};
const naMesa = () => fichaDaChange(DADOS, { raia: 'BETA', pr: 1170, agora: AGORA, mesa: RAIA });
const foraDaMesa = () => fichaDaChange(DADOS, { raia: 'BETA', pr: 1170, agora: AGORA, mesa: null });

test('ficha: o cabeçalho, o Par, os links e a volta para a gaveta', () => {
  const f = naMesa();
  assert.equal(f.pr, 1170);
  assert.equal(f.titulo, 'feat(npi-range-expansion): tela NPI & Range Expansion, fase 1');
  assert.deepEqual(f.raia, { nome: 'BETA', cor: 1 });
  assert.equal(f.branch, 'feat/npi-range-expansion-f1');
  assert.equal(f.autor, 'batistaonebeat');
  assert.deepEqual(f.par, [
    { rot: 'Staging', pr: 1171, href: 'https://github.com/onebeatco/jaguar-beta/pull/1171' },
    { rot: 'Production', pr: 1170, href: 'https://github.com/onebeatco/jaguar-beta/pull/1170' },
  ]);
  assert.equal(f.toca, 'toca web · sem migração');
  assert.equal(f.github, 'https://github.com/onebeatco/jaguar-beta/pull/1170');
  assert.equal(f.devflow, null, 'a página não tem o DEVFLOW_URL: sem link inventado');
  assert.deepEqual(f.volta, { texto: '← Staging · BETA', href: '#/mesa/BETA/staging' });
  assert.deepEqual(foraDaMesa().volta, { texto: '← BETA', href: '#/mesa/BETA' });
  assert.equal(f.rodape, 'GitHub lido pelo Dev-flow até 10:02 · fonte: flow.sh --json --pr 1170');
  const semEsquema = fichaDaChange({ ...DADOS, url: 'github.com/onebeatco/jaguar-beta' }, { raia: 'BETA', pr: 1170, agora: AGORA, mesa: RAIA });
  assert.equal(semEsquema.github, null, 'o url torto tira os links, não a ficha');
});

test('ficha: a situação, a Vez e os selos do canvas', () => {
  const f = naMesa();
  assert.equal(f.situacao.numero, '5');
  assert.equal(f.situacao.frase, 'Revisado e aprovado, aguardando o revisor merjar o PR de HML');
  assert.deepEqual(f.situacao.vez, { texto: 'a Vez é sua', sua: true });
  assert.equal(f.situacao.texto, 'Aprovada por @eu há 2 dias úteis. Não sobe para Staging porque depende do jaguar-plus#3649 '
    + '(endpoints do NPI no jaguar-plus), que ainda está em Draft com @igormeloonebeat.');
  assert.deepEqual(f.selos.map((s) => [s.tipo, s.t]), [
    ['espera', '‖ em Espera'],
    ['prazo', '2 de 1 dia útil · passou do prazo'],
    ['rodadas', '2 rodadas de review'],
    ['aviso', 'aprovação de um head anterior'],
    ['bundle', 'Bundle com jaguar-plus'],
  ]);
  assert.equal(f.criticidade, 'yellow');
  const autor = fichaDaChange({ ...DADOS, state: { ...DADOS.state, next_actor: 'author', trilha: { ...DADOS.state.trilha, atual: { ...DADOS.state.trilha.atual, quem: { sua: false } } } } },
    { raia: 'BETA', pr: 1170, agora: AGORA, mesa: RAIA });
  assert.deepEqual(autor.situacao.vez, { texto: 'a Vez é de @batistaonebeat', sua: false });
  const parada = fichaDaChange({ ...DADOS, state: { ...DADOS.state, estacionada: { ate: '2026-12-20' }, dormente: true } }, { raia: 'BETA', pr: 1170, agora: AGORA, mesa: RAIA });
  assert.deepEqual(parada.selos.slice(0, 2).map((s) => s.t), ['estacionada', 'dormente']);
});

test('ficha: os 8 passos do Track, com a marca, a nota e a pausa da Espera', () => {
  const { passos, quadro } = naMesa().trilha;
  assert.deepEqual(passos.map((p) => [p.nome, p.marca]), [
    ['Implementar', 'done'], ['Abrir o Par', 'done'], ['Self-review', 'done'], ['Review até a Aprovação', 'done'],
    ['Publicar em Staging', 'current'], ['Validação em Staging', 'pending'], ['Publicar em Production', 'pending'], ['Fechar o ciclo', 'pending'],
  ]);
  assert.deepEqual(passos.map((p) => p.nota), ['03/12', '03/12', '03/12', '2 rodadas · 08/12', 'parada · ‖ Espera', 'Vez do autor', '', '']);
  assert.deepEqual(passos.map((p) => p.pausa), [false, false, false, false, true, false, false, false]);
  assert.deepEqual(quadro, [
    { rot: 'ANTES', tipo: 'antes', t: 'jaguar-plus#3649 em Staging (Pipeline verde lá)' },
    { rot: 'AGORA', tipo: 'agora', t: 'flow train staging --only 1171, na sua Vez' },
    { rot: 'DESTRAVA', tipo: 'destrava', t: 'merge do #1171 com o Pipeline de HML verde' },
    { rot: 'DEPOIS', tipo: 'depois', t: 'Validação em Staging (autor), depois Publicar em Production' },
  ]);
});

test('ficha: a tabela de que evento abre cada passo, e os dias úteis', () => {
  const { obs } = DADOS;
  assert.equal(ABRE_O_PASSO.implement(obs), null);
  assert.equal(ABRE_O_PASSO.self_review(obs), Date.parse('2026-12-03T13:00:00Z'), 'o Par aberto');
  assert.equal(ABRE_O_PASSO.review(obs), Date.parse('2026-12-03T19:42:00Z'), 'o primeiro selfreview');
  assert.equal(ABRE_O_PASSO.release_staging(obs), Date.parse('2026-12-08T17:18:00Z'), 'o approved');
  assert.equal(ABRE_O_PASSO.validation_staging(obs), null, 'o PR de Staging não foi merjado');
  const merjado = { ...obs, prs: obs.prs.map((p) => (p.base === 'staging' ? { ...p, mergedAt: '2026-12-09T12:00:00Z' } : p)) };
  assert.equal(ABRE_O_PASSO.validation_staging(merjado), Date.parse('2026-12-09T12:00:00Z'));
  assert.equal(ABRE_O_PASSO.release_production({ ...obs, events: [...obs.events, { type: 'validated', at: '2026-12-09T15:00:00Z' }] }), Date.parse('2026-12-09T15:00:00Z'));
  // sexta 12h → segunda 12h: o fim de semana não conta.
  assert.equal(diasUteis(new Date(2026, 11, 4, 12), new Date(2026, 11, 7, 12)), 1);
  assert.equal(diasUteis(new Date(2026, 11, 5, 9), new Date(2026, 11, 6, 20)), 0);
});

test('ficha: o tempo no passo contra o prazo, listrado na Espera, e as fatias do Track', () => {
  const { tempo, fatias } = naMesa();
  assert.equal(tempo.numero, '2');
  assert.equal(tempo.de, 'de 1 dia útil de prazo');
  assert.equal(tempo.barra, 40);
  assert.equal(tempo.prazo, 20);
  assert.equal(tempo.listrada, true);
  assert.deepEqual([tempo.inicio, tempo.fim], ['08/12, aprovada por @eu', '5 dias úteis']);
  assert.equal(tempo.nota, 'Listrada porque está em Espera: a idade desta conta para quem segura (jaguar-plus#3649), não para a Mesa.');
  assert.equal(fatias.titulo, 'Onde foram os 5 dias úteis desde a abertura');
  assert.deepEqual(fatias.lista.map((f) => [f.id, f.t, f.curto]), [
    ['self_review', 'Self-review: 0,3 dia', 'Self-review · 0,3'],
    ['review', 'Review até a Aprovação: 2,9 dias, 2 rodadas', 'Review · 2,9'],
    ['release_staging', 'Publicar em Staging: 1,8 dia, até agora', 'Publicar · 1,8'],
  ]);
  const soma = fatias.lista.reduce((t, f) => t + f.w, 0);
  assert.ok(Math.abs(soma - 100) < 0.01, `as fatias somam 100% (${soma})`);
  const semEspera = fichaDaChange(DADOS, { raia: 'BETA', pr: 1170, agora: AGORA, mesa: { ...RAIA, leitura: { ...RAIA.leitura, grupos: { ...RAIA.leitura.grupos, publicarHml: [{ ...LINHA, espera: { em_espera: false, raizes: [] } }] } } } });
  assert.equal(semEspera.tempo.listrada, false);
  assert.equal(semEspera.tempo.nota, null);
  assert.equal(semEspera.espera, null);
});

test('ficha: a linha do tempo nas raias Autor, Maintainer e GitHub, e a lista do mais novo ao mais velho', () => {
  const { linhaDoTempo: l } = naMesa();
  assert.equal(l.titulo, 'Linha do tempo · 2 rodadas de review');
  assert.deepEqual(l.raias.map((r) => [r.nome, r.pontos.length]), [['Autor', 3], ['Maintainer', 3], ['GitHub', 2]]);
  assert.deepEqual(l.dias.map((d) => d.t), ['03/12', '04/12', '07/12', '08/12', '09/12', '10/12']);
  const [abertura, leitura] = l.raias[2].pontos;
  assert.equal(abertura.x.toFixed(1), '6.9', '03/12 10:00 no primeiro de 6 dias úteis');
  assert.ok(leitura.x > 90 && leitura.x < 100);
  assert.deepEqual(l.lista.map((h) => [h.quando, h.t, h.quem, h.tipo]), [
    ['08/12 14:18', 'aprovou', 'você', 'ok'],
    ['08/12 10:12', 'self-review PRONTO, respondeu a rodada 2', '@batistaonebeat', 'self'],
    ['05/12 15:00', 'review, rodada 2: 1 achado', 'você', 'review'],
    ['05/12 09:30', 'self-review PRONTO, respondeu a rodada 1', '@batistaonebeat', 'self'],
    ['04/12 11:18', 'review, rodada 1: 4 achados', 'você', 'review'],
    ['03/12 16:42', 'self-review PRONTO', '@batistaonebeat', 'self'],
    ['03/12 10:00', 'abriu o #1170 (Production) e o #1171 (Staging)', '@batistaonebeat', 'github'],
  ]);
  const estranho = fichaDaChange({ ...DADOS, obs: { ...DADOS.obs, events: [{ type: 'novo_tipo', at: '2026-12-09T12:00:00Z', actor: 'eu' }] } },
    { raia: 'BETA', pr: 1170, agora: AGORA, mesa: RAIA });
  assert.equal(estranho.linhaDoTempo.lista[0].t, 'evento novo_tipo do Dev-flow');
});

test('ficha: a Espera como corrente sai da linha na leitura; fora da Mesa, de state.dependencias', () => {
  assert.deepEqual(naMesa().espera, {
    esta: { rot: 'esta · BETA', pr: '#1170', sit: 'aprovada, parada' },
    quem: { rot: 'jaguar-plus', pr: '#3649', href: 'https://github.com/onebeatco/jaguar-plus/pull/3649', sit: 'Draft · @igormeloonebeat' },
    linha: 'Linha 1, Staging: "endpoints do NPI no jaguar-plus", antes: merge do PR de Staging deste par.',
    segura: null,
  });
  const fora = foraDaMesa();
  assert.equal(fora.espera.quem.sit, 'Draft');
  assert.equal(fora.espera.linha, naMesa().espera.linha);
  assert.equal(fora.tempo.listrada, true);
  assert.ok(fora.situacao.texto.endsWith('que ainda está em Draft.'));
  const outra = { ...LINHA, prod: 1168, hml: 1169 };
  const duas = fichaDaChange(DADOS, { raia: 'BETA', pr: 1170, agora: AGORA, mesa: { ...RAIA, leitura: { ...RAIA.leitura, grupos: { ...RAIA.leitura.grupos, publicarHml: [LINHA, outra] } } } });
  assert.equal(duas.espera.segura, 'Quem segura: o #3649 segura 2 Publicações (esta e a #1168).');
  const semPr = { ...LINHA, espera: { ...LINHA.espera, raizes: [{ tipo: 'author', repo: 'onebeatco/jaguar-beta', numero: 1170, login: 'pedro' }], cobranca: { papel: 'author', login: 'pedro' } } };
  const dba = fichaDaChange(DADOS, { raia: 'BETA', pr: 1170, agora: AGORA, mesa: { ...RAIA, leitura: { ...RAIA.leitura, grupos: { ...RAIA.leitura.grupos, publicarHml: [semPr] } } } });
  assert.deepEqual(dba.espera.quem, { rot: 'sem PR', pr: '@pedro', href: null, sit: 'dependência sem PR' });
});

test('ficha: o Bundle e os avisos traduzidos pelo código, nunca o texto em inglês do plugin', () => {
  const f = naMesa();
  assert.deepEqual(f.bundle, [
    { repo: 'jaguar-beta', pr: 1170, href: 'https://github.com/onebeatco/jaguar-beta/pull/1170', este: '(esta)', sit: 'aprovada', tom: 'ok' },
    { repo: 'jaguar-plus', pr: 3650, href: 'https://github.com/onebeatco/jaguar-plus/pull/3650', este: '', sit: 'em preparo', tom: 'espera' },
  ]);
  assert.deepEqual(f.avisos.map((a) => [a.tipo, a.t, a.d]), [
    ['aviso', 'Aprovação de um head anterior', 'A aprovação foi no 4e1c9a2; o PR está no 9b07d31. Ela vale; olhe o que entrou depois antes do merge.'],
    ['aviso', 'Sem QA local no head atual', 'O último QA local foi no 4e1c9a2. A Validação em Staging vai pedir um QA do ambiente.'],
  ]);
  const desconhecido = textoDoAviso({ code: 'novo_aviso', msg: 'Something in English' }, 'aviso');
  assert.equal(desconhecido.t, 'Aviso do Dev-flow');
  assert.ok(desconhecido.d.includes('novo_aviso') && !desconhecido.d.includes('English'));
  assert.equal(textoDoAviso({ code: 'novo', msg: 'x' }, 'bloqueio').t, 'Bloqueio do Dev-flow');
  const bloqueada = fichaDaChange({ ...DADOS, state: { ...DADOS.state, blockers: [{ code: 'gh_unavailable', msg: 'gh missing' }] } }, { raia: 'BETA', pr: 1170, agora: AGORA, mesa: RAIA });
  assert.deepEqual(bloqueada.avisos[0].tipo, 'bloqueio');
  assert.ok(!bloqueada.avisos[0].d.includes('gh missing'));
  assert.equal(fichaDaChange({ ...DADOS, obs: { ...DADOS.obs, bundle: null } }, { raia: 'BETA', pr: 1170, agora: AGORA, mesa: RAIA }).bundle, null);
});

test('ficha: o erro de GET /api/mesa/ficha em português, pelo tipo', () => {
  assert.equal(erroDaFicha({ tipo: 'recusa', message: 'the Dev-flow has no Change' }, 1102), 'O Dev-flow não conhece o #1102 neste repositório.');
  assert.equal(erroDaFicha({ tipo: 'fora' }, 1170), 'O Dev-flow não respondeu.');
  assert.equal(erroDaFicha({ tipo: 'login' }, 1170), 'O Dev-flow pediu login no Mac.');
  assert.equal(erroDaFicha({ message: 'HTTP 500' }, 1170), 'Não deu para ler a ficha do #1170 (HTTP 500).');
});

test('a Ficha age: os botões da linha da Change na gaveta e as Ações da Mesa em curso sobre ela, cada uma abrindo', () => {
  const raia = { ...RAIA, leitura: { ...RAIA.leitura, souRevisor: true } };
  const f = fichaDaChange(DADOS, { raia: 'BETA', pr: 1170, agora: AGORA, mesa: raia, maquinas: [{ id: 'mac', nome: 'Mac' }], podeAgir: true });
  assert.deepEqual(f.mesa.acoes.map((b) => [b.t, b.acao]), [['▶ conferir a Espera', 'conferir'], ['publicar assim mesmo', 'release']]);
  assert.deepEqual(fichaDaChange(DADOS, { raia: 'BETA', pr: 1170, agora: AGORA, mesa: raia }).mesa.acoes, [], 'sem podeAgir, só lê');
  const andamento = [
    { id: 'a1', tipo: 'conferir', estado: 'divergencia', caixa: 'staging', changes: [{ change: 1170, pr: 1170 }], titulo: 'Conferir a Espera #1170 · BETA', motivo: 'a Espera não mudou' },
    { id: 'a2', tipo: 'review', estado: 'executando', caixa: 'revisar', changes: [{ change: 1, pr: 1 }], titulo: 'Review #1 · BETA', efeito: 'em revisão' },
  ];
  const comAcao = fichaDaChange(DADOS, { raia: 'BETA', pr: 1170, agora: AGORA, mesa: { ...raia, andamento }, maquinas: [{ id: 'mac', nome: 'Mac' }], podeAgir: true });
  assert.deepEqual(comAcao.mesa.emCurso, [{ titulo: 'Conferir a Espera #1170 · BETA', estado: 'Divergência', resumo: 'a Espera não mudou', href: '#/mesa/BETA/acao/a1' }]);
  assert.deepEqual(foraDaMesa().mesa, { acoes: [], emCurso: [], fora: [] });
});

test('a Ficha mostra o movimento de fora sobre a Change (a Train viva da caixa dela), sem gravar nada', () => {
  const desde = AGORA - 30 * 60_000;
  const hora = new Date(desde).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const raia = { ...RAIA, passos: [{ id: 't', passo: 'train', pr: null, ambiente: 'staging', login: 'igor', maquina: 'mac', desde: new Date(desde).toISOString() },
    { id: 'p', passo: 'review', pr: 9, login: 'igor', maquina: 'mac', desde: new Date(desde).toISOString() }] };
  const f = fichaDaChange(DADOS, { raia: 'BETA', pr: 1170, agora: AGORA, mesa: raia, maquinas: [{ id: 'mac', nome: 'Mac' }] });
  assert.deepEqual(f.mesa.fora, [{ titulo: 'Train Staging · BETA', frase: 'aberta fora da Mesa por @igor no Mac; o ▶ volta quando ela terminar', quem: `movimento de fora · ${hora}` }]);
  const deProd = { ...raia, passos: [{ ...raia.passos[0], ambiente: 'production' }] };
  assert.deepEqual(fichaDaChange(DADOS, { raia: 'BETA', pr: 1170, agora: AGORA, mesa: deProd, maquinas: [{ id: 'mac', nome: 'Mac' }] }).mesa.fora.map((m) => m.titulo),
    ['Train Production · BETA'], 'a Train de Production também tira o ▶ de Staging (uma por repositório)');
  assert.deepEqual(naMesa().mesa.fora, []);
});

test('ficha: no passo de review, a trilha diz se alguém revisa de fato (a Mesa sabe) ou se ninguém começou', () => {
  const marca = (id) => {
    const ordem = ['implement', 'pair', 'self_review', 'review'];
    if (id === 'review') return 'current';
    return ordem.includes(id) ? 'done' : 'pending';
  };
  const trilha = { ...DADOS.state.trilha, passos: DADOS.state.trilha.passos.map((p) => ({ ...p, marca: marca(p.id) })), atual: { ...DADOS.state.trilha.atual, passo: 'review', depois: [] } };
  const dados = { ...DADOS, state: { ...DADOS.state, state: '4a', label: 'aguardando o review do revisor', desde: { at: '2026-12-09T10:00:00Z', fato: 'selfreview by @batistaonebeat' }, prazo: null, trilha } };
  const linha = { ...LINHA, espera: { em_espera: false, raizes: [] } };
  const mesa = (o = {}) => ({ ...RAIA, leitura: { ...RAIA.leitura, grupos: { revisar: [linha], publicarHml: [], validacao: [], publicarProd: [] } }, passos: [], rascunhos: [], ...o });
  const ficha = (m) => fichaDaChange(dados, { raia: 'BETA', pr: 1170, agora: AGORA, mesa: m, maquinas: [{ id: 'mac', nome: 'Mac' }] });
  const review = (f) => f.trilha.passos.find((p) => p.id === 'review');

  const ninguem = ficha(mesa());
  assert.deepEqual([review(ninguem).nota, review(ninguem).parado], ['esperando um revisor · sua Vez', true]);
  assert.match(ninguem.situacao.texto, /Ninguém está revisando ainda\./);

  const pelaMesa = ficha(mesa({ andamento: [{ id: 'a', tipo: 'review', estado: 'executando', caixa: 'revisar', changes: [{ change: 1170, pr: 1169 }], efeito: 'em revisão', maquina: 'mac', situacao: 'working' }] }));
  assert.deepEqual([review(pelaMesa).nota, review(pelaMesa).parado], ['em revisão', false], 'a Ação de review da Mesa: o Efeito esperado');
  assert.match(pelaMesa.situacao.texto, /Em revisão no Mac/);

  const comRascunho = ficha(mesa({ rascunhos: [{ pr: 1171, veredito: 'aprovado', achados: 0, maquina: 'mac' }] }));
  assert.equal(review(comRascunho).nota, 'review feito, rascunho pronto');

  const foraDaMesa = fichaDaChange(dados, { raia: 'BETA', pr: 1170, agora: AGORA, mesa: null });
  assert.deepEqual([review(foraDaMesa).nota, review(foraDaMesa).parado], ['sua Vez', false], 'sem a Mesa não dá para saber quem revisa');
});

test('o Pipeline cancelado não aparece como falha na Ficha, e a falha de verdade continua', () => {
  const com = (conclusao) => fichaDaChange({
    ...DADOS,
    state: { ...DADOS.state, desde: { at: DADOS.obs.now, fato: 'Pipeline failed in Staging' }, warnings: [{ code: 'pipeline_failed', pr: 1 }] },
    obs: { ...DADOS.obs, prs: [...DADOS.obs.prs, { number: 1, pipeline: { execucoes: [{ workflow: 'w', status: 'completed', conclusao }] } }] },
  }, { raia: 'BETA', pr: 1170, agora: AGORA });
  const cortada = JSON.stringify(com('cancelled'));
  assert.match(cortada, /Pipeline cancelado/);
  assert.doesNotMatch(cortada, /Pipeline falhou/);
  assert.match(JSON.stringify(com('failure')), /Pipeline falhou/);
});
