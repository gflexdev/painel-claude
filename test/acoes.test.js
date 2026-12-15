// test/acoes.test.js
// A máquina de estado da Ação (spec da Mesa com Ações, 3.1 e 3.2): pura, um teste por linha da tabela.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ATIVOS, CATALOGO, ESPERA_FORA, ESTADOS, PRAZO_MS, REGRAS_DE_DIVERGENCIA, SEM_SINAL_MS, aplicar, efeitoDe, relogio } from '../src/acoes.js';

const AGORA = 50_000;
const acao = (estado, o = {}) => ({ id: 'a1', tipo: 'review', estado, motivo: null, changes: [{ change: 1185, pr: 1184 }], ...o });
const para = (a, fato) => aplicar(a, fato, AGORA)?.campos.estado ?? null;

test('os estados e os ativos são os da spec', () => {
  assert.deepEqual(ESTADOS, ['registrada', 'aguardando', 'executando', 'confirmando', 'validada', 'divergencia', 'cancelada', 'resolvida']);
  assert.deepEqual([...ATIVOS], ['registrada', 'aguardando', 'executando', 'confirmando', 'divergencia']);
});

test('o catálogo traz o review, com o Efeito esperado "em revisão"', () => {
  assert.equal(CATALOGO.review.executa, 'sessao');
  assert.equal(CATALOGO.review.modo, 'revisao');
  assert.equal(efeitoDe(acao('executando')), 'em revisão');
  assert.equal(efeitoDe(acao('executando', { tipo: 'desconhecido' })), null);
});

test('registrada sem máquina livre (ou com o Dev-flow fora) vai a aguardando com o motivo', () => {
  const r = aplicar(acao('registrada'), { tipo: 'espera', motivo: 'sem máquina livre' }, AGORA);
  assert.deepEqual(r.campos, { estado: 'aguardando', motivo: 'sem máquina livre' });
  assert.deepEqual(r.evento, { em: AGORA, de: 'registrada', para: 'aguardando', porQue: 'sem máquina livre' });
});

test('devflowFora: registrada, aguardando ou o script executando voltam a aguardando até o Dev-flow responder (crit. 6)', () => {
  for (const de of ['registrada', 'aguardando', 'executando']) {
    const r = aplicar(acao(de, { motivo: de === 'aguardando' ? 'aguardando máquina livre' : null }), { tipo: 'devflowFora' }, AGORA);
    assert.deepEqual([r.campos.estado, r.campos.motivo, r.evento.porQue], ['aguardando', ESPERA_FORA, 'o Dev-flow não respondeu (saída 3)']);
  }
  assert.equal(aplicar(acao('aguardando', { motivo: ESPERA_FORA }), { tipo: 'devflowFora' }, AGORA), null, 'repetir não muda nada');
  assert.equal(aplicar(acao('confirmando'), { tipo: 'devflowFora' }, AGORA), null, 'confirmando: só o relógio para');
});

test('registrada e aguardando vão a executando quando a sessão abre, com a máquina', () => {
  for (const de of ['registrada', 'aguardando']) {
    const r = aplicar(acao(de), { tipo: 'abriu', maquina: 'vps-dev' }, AGORA);
    assert.equal(r.campos.estado, 'executando');
    assert.equal(r.campos.maquina, 'vps-dev');
    assert.match(r.evento.porQue, /vps-dev/);
  }
});

test('aguardando: cancelar dá cancelada; a máquina sumida dá divergência', () => {
  assert.equal(para(acao('aguardando'), { tipo: 'cancelou' }), 'cancelada');
  // A máquina sumida: só a Ação que espera a máquina dela, e só depois de 15 min esperando.
  const semMaquina = { ...acao('aguardando'), maquina: 'vps-dev', motivo: 'a máquina vps-dev não responde' };
  assert.equal(para(semMaquina, { tipo: 'maquinaSumiu', desde: AGORA - 15 * 60_000 + 1 }), null);
  assert.equal(para(semMaquina, { tipo: 'maquinaSumiu', desde: AGORA - 15 * 60_000 }), 'divergencia');
  assert.equal(para(acao('aguardando'), { tipo: 'maquinaSumiu', desde: 0 }), null);
  assert.equal(para(acao('executando'), { tipo: 'cancelou' }), null);
});

test('executando: o fim da sessão ou o script com 0 dão confirmando; o script com 1 dá divergência com a recusa', () => {
  assert.equal(para(acao('executando'), { tipo: 'sessaoFim' }), 'confirmando');
  assert.equal(para(acao('executando'), { tipo: 'saiu', codigo: 0, texto: '' }), 'confirmando');
  const r = aplicar(acao('executando'), { tipo: 'saiu', codigo: 1, texto: 'o Pipeline ainda roda' }, AGORA);
  assert.equal(r.campos.estado, 'divergencia');
  assert.match(r.campos.motivo, /o Pipeline ainda roda/);
});

test('executando com a máquina sem responder volta a aguardando, dizendo a máquina', () => {
  const r = aplicar(acao('executando', { maquina: 'vps-dev' }), { tipo: 'maquinaNaoResponde' }, AGORA);
  assert.deepEqual(r.campos, { estado: 'aguardando', motivo: 'a máquina vps-dev não responde' });
});

test('confirmando: a leitura com todas as Changes valida; a que contradiz dá divergência', () => {
  assert.equal(para(acao('confirmando'), { tipo: 'leitura', confirmadas: [1185], contradiz: null }), 'validada');
  const r = aplicar(acao('confirmando'), { tipo: 'leitura', confirmadas: [], contradiz: 'o PR foi fechado' }, AGORA);
  assert.deepEqual(r.campos, { estado: 'divergencia', motivo: 'o PR foi fechado', regra: 'leitura_contradiz' });
});

test('a leitura com parte das Changes segue confirmando e cita as que faltam', () => {
  const train = acao('confirmando', { tipo: 'train', changes: [1185, 1172, 1170].map((change) => ({ change, pr: change })) });
  const r = aplicar(train, { tipo: 'leitura', confirmadas: [1172, 1170], contradiz: null }, AGORA);
  assert.equal(r.campos.estado, 'confirmando');
  assert.match(r.campos.motivo, /#1185 sem confirmação/);
  assert.equal(aplicar({ ...train, motivo: r.campos.motivo }, { tipo: 'leitura', confirmadas: [1172, 1170], contradiz: null }, AGORA), null);
});

test('a falha ao abrir vira divergência com o texto', () => {
  for (const de of ['registrada', 'aguardando', 'executando']) {
    const r = aplicar(acao(de), { tipo: 'falhou', texto: 'a pasta não existe' }, AGORA);
    assert.deepEqual(r.campos, { estado: 'divergencia', motivo: 'a pasta não existe', regra: 'falhou' });
  }
});

test('divergência: tentar de novo e dar por resolvida (só com nota) levam a resolvida', () => {
  assert.equal(para(acao('divergencia'), { tipo: 'refazer' }), 'resolvida');
  const r = aplicar(acao('divergencia'), { tipo: 'resolver', nota: 'subi à mão' }, AGORA);
  assert.deepEqual(r.campos, { estado: 'resolvida', nota: 'subi à mão', resolvidaEm: AGORA });
  assert.throws(() => aplicar(acao('divergencia'), { tipo: 'resolver', nota: '  ' }, AGORA), (e) => e.status === 400);
});

test('nada sai de validada, cancelada ou resolvida, e o fato repetido não muda nada', () => {
  for (const fim of ['validada', 'cancelada', 'resolvida']) {
    for (const fato of [{ tipo: 'abriu', maquina: 'mac' }, { tipo: 'falhou', texto: 'x' }, { tipo: 'resolver', nota: 'x' }, { tipo: 'leitura', confirmadas: [1185] }]) {
      assert.equal(aplicar(acao(fim), fato, AGORA), null);
    }
  }
  assert.equal(aplicar(acao('aguardando', { motivo: 'sem máquina livre' }), { tipo: 'espera', motivo: 'sem máquina livre' }, AGORA), null);
  assert.equal(para(acao('confirmando'), { tipo: 'sessaoFim' }), null);
  assert.equal(para(acao('executando'), { tipo: 'desconhecido' }), null);
});

test('entrar em confirmando liga o prazo do tipo; o review tem 10 min', () => {
  assert.equal(PRAZO_MS.review, 10 * 60_000);
  const r = aplicar(acao('executando'), { tipo: 'sessaoFim' }, AGORA);
  assert.equal(r.campos.prazoAte, AGORA + PRAZO_MS.review);
  assert.equal(r.campos.prazoParadoEm, null);
  // Seguir confirmando (parte das Changes) não reinicia o prazo.
  const train = acao('confirmando', { prazoAte: 99, changes: [{ change: 1, pr: 1 }, { change: 2, pr: 2 }] });
  assert.equal(aplicar(train, { tipo: 'leitura', confirmadas: [1] }, AGORA).campos.prazoAte, undefined);
});

test('o prazo vencido em confirmando vira divergência com o motivo; antes do prazo, nada muda', () => {
  const a = acao('confirmando', { prazoAte: AGORA - 1 });
  const r = aplicar(a, { tipo: 'prazo' }, AGORA);
  assert.equal(r.campos.estado, 'divergencia');
  assert.equal(r.campos.motivo, '10 min sem o Dev-flow confirmar');
  assert.equal(r.evento.porQue, 'o prazo de 10 min venceu sem o Dev-flow confirmar');
  assert.equal(aplicar(acao('confirmando', { prazoAte: AGORA + 1 }), { tipo: 'prazo' }, AGORA), null);
  assert.equal(aplicar(acao('confirmando', { prazoAte: null }), { tipo: 'prazo' }, AGORA), null);
  // A leitura parcial vira o motivo: a Divergência nomeia as Changes que faltam.
  const parcial = acao('confirmando', { prazoAte: 1, motivo: '#2 sem confirmação; #1 confirmada' });
  assert.equal(aplicar(parcial, { tipo: 'prazo' }, AGORA).campos.motivo, '10 min sem o Dev-flow confirmar: #2 sem confirmação; #1 confirmada');
});

test('com o Dev-flow fora o relógio para: o prazo não vence e, na volta, anda o tempo que ficou parado', () => {
  const a = acao('confirmando', { prazoAte: AGORA + 1000, prazoParadoEm: null });
  assert.deepEqual(relogio(a, true, AGORA), { prazoParadoEm: AGORA });
  const parada = { ...a, prazoParadoEm: AGORA };
  assert.equal(relogio(parada, true, AGORA + 5000), null);
  assert.equal(aplicar({ ...parada, prazoAte: AGORA - 1 }, { tipo: 'prazo' }, AGORA + 5000), null);
  assert.deepEqual(relogio(parada, false, AGORA + 5000), { prazoAte: AGORA + 6000, prazoParadoEm: null });
  assert.equal(relogio(a, false, AGORA), null);
  assert.equal(relogio(acao('executando'), true, AGORA), null);
});

test('executando tem prazo por falta de sinal: 20 min para review, release e Train; 10 min para as demais (spec-auditoria, 2)', () => {
  assert.deepEqual(Object.keys(SEM_SINAL_MS).sort(), Object.keys(CATALOGO).sort(), 'todo tipo do catálogo tem prazo em executando');
  for (const tipo of ['review', 'release', 'train']) assert.equal(SEM_SINAL_MS[tipo], 20 * 60_000);
  for (const tipo of Object.keys(CATALOGO).filter((t) => !['review', 'release', 'train'].includes(t))) assert.equal(SEM_SINAL_MS[tipo], 10 * 60_000, tipo);
  const r = aplicar(acao('registrada', { tipo: 'train' }), { tipo: 'abriu', maquina: 'mac' }, AGORA);
  assert.deepEqual([r.campos.prazoAte, r.campos.prazoParadoEm], [AGORA + 20 * 60_000, null], 'entrar em executando liga o prazo');
});

test('o prazo vencido em executando vira divergência dizendo o que parou; antes do prazo ou com o relógio parado, nada', () => {
  const parou = 'sessão parada, passo da Train sem heartbeat desde 00:24';
  const r = aplicar(acao('executando', { tipo: 'train', prazoAte: AGORA }), { tipo: 'prazo', parou }, AGORA);
  assert.equal(r.campos.estado, 'divergencia');
  assert.equal(r.campos.motivo, `parou de dar sinal há 20 min: ${parou}`);
  assert.equal(r.evento.porQue, `parou de dar sinal há 20 min: ${parou}`);
  assert.equal(aplicar(acao('executando', { prazoAte: AGORA + 1 }), { tipo: 'prazo', parou }, AGORA), null);
  assert.equal(aplicar(acao('executando', { prazoAte: AGORA - 1, prazoParadoEm: AGORA - 10 }), { tipo: 'prazo', parou }, AGORA), null);
  assert.equal(aplicar(acao('executando', { prazoAte: null }), { tipo: 'prazo', parou }, AGORA), null, 'a de antes do prazo novo espera a conferência dar um');
  assert.equal(aplicar(acao('executando', { tipo: 'validar', prazoAte: AGORA }), { tipo: 'prazo' }, AGORA).campos.motivo, 'parou de dar sinal há 10 min');
  assert.deepEqual(relogio(acao('executando', { prazoAte: AGORA + 1 }), true, AGORA), { prazoParadoEm: AGORA }, 'o Dev-flow fora para o relógio');
});

test('o catálogo traz publicar_review, descartar_rascunho e descartar_registro, com o Efeito esperado de cada um (spec 3.2)', () => {
  assert.deepEqual([CATALOGO.publicar_review.executa, CATALOGO.descartar_rascunho.executa, CATALOGO.descartar_registro.executa], ['sessao', 'script', 'script']);
  assert.equal(efeitoDe(acao('confirmando', { tipo: 'publicar_review', contexto: { veredito: 'approved' } })), 'aprovada');
  assert.equal(efeitoDe(acao('confirmando', { tipo: 'publicar_review', contexto: { veredito: 'review' } })), 'mudança pedida');
  assert.equal(efeitoDe(acao('confirmando', { tipo: 'descartar_rascunho' })), 'sem rascunho');
  assert.equal(efeitoDe(acao('confirmando', { tipo: 'descartar_registro' })), 'sem registro');
  assert.equal(PRAZO_MS.descartar_registro, 2 * 60_000);
});

test('o review decidido pela Mesa: publicar valida o review (a publicação segue como Ação própria); descartar cancela', () => {
  const publicar = aplicar(acao('executando'), { tipo: 'decidiu', decisao: 'trocar' }, 5);
  assert.equal(publicar.campos.estado, 'validada');
  assert.match(publicar.evento.porQue, /trocar.*Ação própria/);
  assert.equal(aplicar(acao('executando'), { tipo: 'decidiu', decisao: 'descartar' }, 5).campos.estado, 'cancelada');
});

test('o script começou (executando, com a máquina); a decisão entregue à sessão do review vai a confirmando com o porquê dado', () => {
  const r = aplicar(acao('registrada'), { tipo: 'comecou', maquina: 'vps-dev' }, 5);
  assert.deepEqual([r.campos.estado, r.campos.maquina, r.evento.porQue], ['executando', 'vps-dev', 'o script começou na máquina vps-dev']);
  assert.equal(aplicar(acao('registrada'), { tipo: 'comecou', maquina: 'mac', porQue: 'a decisão foi à sessão do review' }, 5).evento.porQue, 'a decisão foi à sessão do review');
  assert.equal(aplicar(acao('executando'), { tipo: 'saiu', codigo: 0, porQue: 'a sessão recebeu a decisão' }, 5).evento.porQue, 'a sessão recebeu a decisão');
});

test('cada regra que produz Divergência grava a sua chave na Ação e no evento (spec-investigar-divergencia, 1)', () => {
  const sumida = acao('aguardando', { maquina: 'vps-dev', motivo: 'a máquina vps-dev não responde' });
  const casos = [
    [acao('executando', { prazoAte: AGORA }), { tipo: 'prazo' }, 'prazo_executando'],
    [acao('confirmando', { prazoAte: AGORA }), { tipo: 'prazo' }, 'prazo_confirmando'],
    [acao('confirmando'), { tipo: 'leitura', confirmadas: [], contradiz: 'o Pipeline ficou vermelho' }, 'leitura_contradiz'],
    [acao('executando'), { tipo: 'saiu', codigo: 1, texto: 'o Pipeline ainda roda' }, 'saiu_recusado'],
    [acao('registrada'), { tipo: 'falhou', texto: 'a pasta não existe' }, 'falhou'],
    [sumida, { tipo: 'maquinaSumiu', desde: AGORA - 15 * 60_000 }, 'maquina_sumiu'],
    [acao('executando'), { tipo: 'semRascunho' }, 'sem_rascunho'],
  ];
  for (const [a, fato, regra] of casos) {
    const r = aplicar(a, fato, AGORA);
    assert.equal(r.campos.estado, 'divergencia', regra);
    assert.equal(r.campos.regra, regra);
    assert.equal(r.evento.regra, regra);
  }
  assert.deepEqual([...REGRAS_DE_DIVERGENCIA].sort(), casos.map(([, , regra]) => regra).sort(), 'a lista exportada é a das sete regras');
});

test('a transição que não vai a Divergência não leva regra', () => {
  const r = aplicar(acao('executando'), { tipo: 'sessaoFim' }, AGORA);
  assert.equal(r.campos.regra, undefined);
  assert.equal(r.evento.regra, undefined);
  assert.equal(aplicar(acao('divergencia', { regra: 'falhou' }), { tipo: 'refazer' }, AGORA).campos.regra, undefined, 'sair dela não apaga a regra');
});
