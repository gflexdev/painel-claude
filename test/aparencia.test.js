import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import {
  SITUACOES, aparenciaDe, aparenciaDoAviso, compararUrgencia, maisUrgente, palavraCurta, temClawd, urgenciaDe,
} from '../public/aparencia.js';
import { groupFamilies } from '../public/families.js';
import { etapasDaFamilia } from '../public/linha-familia.js';

const PUBLIC = join(import.meta.dirname, '..', 'public');
/** O arquivo que o painel serve num caminho lógico ("/pesados/loops/x.mp4" → public/pesados/loops/x.mp4). */
const servido = (caminho) => existsSync(join(PUBLIC, caminho));
/** Uma Sessão de exemplo em cada Situação, na ordem de urgência. */
const exemplo = Object.freeze({
  esperando: { status: 'waiting' },
  rodando: { status: 'working' },
  terminou: { status: 'idle', unseen: true },
  erro: { status: 'error', unseen: true },
  parada: { status: 'idle' },
  encerrada: { status: 'ended' },
});

test('cada status da Sessão vira uma das seis Situações', () => {
  assert.equal(aparenciaDe({ status: 'working' }).situacao, 'rodando');
  assert.equal(aparenciaDe({ status: 'waiting' }).situacao, 'esperando');
  assert.equal(aparenciaDe({ status: 'idle', unseen: true }).situacao, 'terminou');
  assert.equal(aparenciaDe({ status: 'error', unseen: true }).situacao, 'erro');
  assert.equal(aparenciaDe({ status: 'idle', unseen: false }).situacao, 'parada');
  assert.equal(aparenciaDe({ status: 'ended' }).situacao, 'encerrada');
});

test('a cor de cada Situação é a do plano', () => {
  const cor = (sessao) => aparenciaDe(sessao).cor;
  assert.equal(cor({ status: 'waiting' }), '#FF6B7A');
  assert.equal(cor({ status: 'working' }), '#FFC24D');
  assert.equal(cor({ status: 'idle', unseen: true }), '#7FB2FF');
  assert.equal(cor({ status: 'error', unseen: true }), '#E070FF');
  assert.equal(cor({ status: 'idle' }), '#5BD6A0');
  assert.equal(cor({ status: 'ended' }), '#5E6280');
});

test('ordem de urgência: esperando você, erro, terminou sem ver, rodando, parada, encerrada', () => {
  const sessoes = [
    { id: 'parada', status: 'idle' },
    { id: 'encerrada', status: 'ended' },
    { id: 'rodando', status: 'working' },
    { id: 'terminou', status: 'idle', unseen: true },
    { id: 'erro', status: 'error', unseen: true },
    { id: 'esperando', status: 'waiting' },
  ];
  const ordem = [...sessoes].sort(compararUrgencia).map((s) => s.id);
  assert.deepEqual(ordem, ['esperando', 'erro', 'terminou', 'rodando', 'parada', 'encerrada']);
});

test('na mesma Situação a ordem não muda (sort estável)', () => {
  const sessoes = [{ id: 'b', status: 'working' }, { id: 'a', status: 'working' }];
  assert.deepEqual([...sessoes].sort(compararUrgencia).map((s) => s.id), ['b', 'a']);
});

test('pedido em aberto é esperando você, mesmo antes de o status chegar', () => {
  const pedido = { id: 'p1', kind: 'permission', count: 1 };
  assert.equal(aparenciaDe({ status: 'working', permission: pedido }).situacao, 'esperando');
  assert.equal(aparenciaDe({ status: 'idle', unseen: true, permission: { ...pedido, kind: 'question' } }).pose, 'acena');
  assert.equal(urgenciaDe({ status: 'working', permission: pedido }), 0);
});

test('pedido de um Subagente deixa a Sessão dele esperando você', () => {
  const sessao = { status: 'working', permission: { id: 'p2', kind: 'permission', agentType: 'Explore', count: 1 } };
  assert.equal(aparenciaDe(sessao).situacao, 'esperando');
});

test('sessão arquivada guarda a Situação, mas sai do movimento', () => {
  const arquivada = aparenciaDe({ status: 'idle', unseen: true, archived: true });
  assert.equal(arquivada.situacao, 'terminou');
  assert.equal(arquivada.emMovimento, false);
  assert.equal(aparenciaDe({ status: 'idle', unseen: true }).emMovimento, true);
});

test('em movimento: rodando, esperando você, erro e terminou; parada e encerrada não', () => {
  const mov = (sessao) => aparenciaDe(sessao).emMovimento;
  assert.equal(mov({ status: 'working' }), true);
  assert.equal(mov({ status: 'waiting' }), true);
  assert.equal(mov({ status: 'error', unseen: true }), true);
  assert.equal(mov({ status: 'idle' }), false);
  assert.equal(mov({ status: 'ended' }), false);
});

test('loop e arte parada de cada Situação são os arquivos pesados que o painel serve', () => {
  Object.entries(exemplo).forEach(([situacao, sessao]) => {
    const { loop, arte } = aparenciaDe(sessao);
    assert.ok(servido(loop), `${situacao}: ${loop}`);
    assert.ok(servido(arte), `${situacao}: ${arte}`);
  });
  assert.equal(aparenciaDe(exemplo.esperando).loop, '/pesados/loops/esperando-loop.mp4');
  assert.equal(aparenciaDe(exemplo.parada).arte, '/pesados/situacoes/parada.jpg');
});

test('o ícone do Aviso é um arquivo servido, um por Situação', () => {
  const icones = Object.values(exemplo).map((s) => aparenciaDe(s).iconeAviso);
  icones.forEach((icone) => assert.ok(servido(icone), icone));
  assert.equal(new Set(icones).size, 6);
});

test('o corpo do Clawd usa a cor da Situação; só o da encerrada é um cinza mais claro, para não sumir no céu', () => {
  assert.equal(aparenciaDe(exemplo.esperando).corCorpo, '#FF6B7A');
  assert.equal(aparenciaDe(exemplo.encerrada).corCorpo, '#7A7E9E');
});

test('nome da Situação e anel em volta do Clawd', () => {
  assert.deepEqual(
    Object.values(exemplo).map((s) => [aparenciaDe(s).nome, aparenciaDe(s).anel]),
    [
      ['esperando você', 'halo'], ['rodando', 'gira'], ['terminou', 'tracejado'],
      ['erro', 'cheio'], ['parada', 'cheio'], ['encerrada', 'nenhum'],
    ],
  );
});

test('Subagente nunca ganha Clawd próprio; Sessão principal e filha ganham (pelo tipo da etapa)', () => {
  const sessao = (id, extra = {}) => ({ id, name: id, status: 'working', detail: '', ...extra });
  const subagente = { id: 'a1', type: 'Explore', description: 'achar o bug', status: 'working', detail: '', activity: 'read' };
  const membros = groupFamilies([
    sessao('pai', { subagents: [subagente] }),
    sessao('filha', { parentId: 'pai', status: 'waiting', permission: { id: 'p1', kind: 'permission', tool: 'git push', toolName: 'Bash' } }),
  ]).find((item) => item.kind === 'family').members;
  const { etapas } = etapasDaFamilia(membros);
  assert.deepEqual(etapas.map((e) => [e.tipo, temClawd(e)]), [
    ['principal', true], ['filha', true], ['decisao', false], ['subagente', false],
  ]);
  // O que decide é o tipo, não a falta de um campo: um Subagente com Situação continua sem Clawd.
  assert.equal(temClawd({ tipo: 'subagente', situacao: 'rodando' }), false);
  assert.equal(temClawd(null), false);
});

test('a pose diz o mesmo que a cor: anda, acena, comemora, treme, dorme, apagada', () => {
  const pose = (sessao) => aparenciaDe(sessao).pose;
  assert.equal(pose({ status: 'working' }), 'anda');
  assert.equal(pose({ status: 'waiting' }), 'acena');
  assert.equal(pose({ status: 'idle', unseen: true }), 'comemora');
  assert.equal(pose({ status: 'error', unseen: true }), 'treme');
  assert.equal(pose({ status: 'idle' }), 'dorme');
  assert.equal(pose({ status: 'ended' }), 'apagada');
});

test('o ícone do Aviso é o Clawd de 192 px da Situação, guardado com os pesados', () => {
  assert.equal(aparenciaDe(exemplo.esperando).iconeAviso, '/pesados/avisos/esperando.png');
  assert.equal(aparenciaDe(exemplo.encerrada).iconeAviso, '/pesados/avisos/encerrada.png');
});

test('cada Aviso do payload (ADR 0001) mostra a Situação que anuncia: Clawd no ícone, CB na barra, arte ao expandir', () => {
  assert.deepEqual(aparenciaDoAviso('done'), {
    situacao: 'terminou',
    icone: '/pesados/avisos/terminou.png',
    badge: '/pesados/avisos/badge-cb.png',
    imagem: '/pesados/situacoes/terminou.jpg',
  });
  assert.equal(aparenciaDoAviso('error').situacao, 'erro');
  assert.equal(aparenciaDoAviso('waiting').icone, '/pesados/avisos/esperando.png');
  // O turno acabou deixando só comandos em segundo plano: a Sessão continua rodando.
  assert.equal(aparenciaDoAviso('background').imagem, '/pesados/situacoes/rodando.jpg');
});

test('Aviso de teste ou de status desconhecido: o ícone do app e o CB na barra, sem arte', () => {
  const doApp = { situacao: null, icone: '/icon-192.png', badge: '/pesados/avisos/badge-cb.png', imagem: null };
  assert.deepEqual(aparenciaDoAviso('test'), doApp);
  assert.deepEqual(aparenciaDoAviso('qualquer'), doApp);
  assert.deepEqual(aparenciaDoAviso(undefined), doApp);
  assert.deepEqual(aparenciaDoAviso('toString'), doApp);
});

test('ícones, badge e artes dos Avisos são arquivos servidos', () => {
  ['done', 'error', 'waiting', 'background'].forEach((status) => {
    const { icone, badge, imagem } = aparenciaDoAviso(status);
    [icone, badge, imagem].forEach((caminho) => assert.ok(servido(caminho), `${status}: ${caminho}`));
  });
});

test('maisUrgente: a Sessão que precisa do dono primeiro; nenhuma quando não há Sessão', () => {
  const rodando = { id: 'r', status: 'working' };
  const terminou = { id: 't', status: 'idle', unseen: true };
  const pedido = { id: 'p', status: 'working', permission: { id: 'x' } };
  assert.equal(maisUrgente([rodando, terminou]), terminou);
  assert.equal(maisUrgente([rodando, terminou, pedido]), pedido);
  assert.equal(maisUrgente([{ id: 'a', status: 'idle' }, { id: 'b', status: 'idle' }]).id, 'a');
  assert.equal(maisUrgente([]), null);
});

test('a palavra curta dos Quadros e do Mapa: o pedido em aberto, terminou para ver, a atividade ou a Situação', () => {
  assert.equal(palavraCurta({ status: 'waiting', permission: { kind: 'permission' } }), 'aprovar?');
  assert.equal(palavraCurta({ status: 'waiting', permission: { kind: 'plan' } }), 'aprovar plano');
  assert.equal(palavraCurta({ status: 'waiting', permission: { kind: 'question', count: 2 } }), 'responder (2)');
  assert.equal(palavraCurta({ status: 'working', permission: { kind: 'permission', agentType: 'test-runner' } }), 'aprovar? · ◇ test-runner');
  assert.equal(palavraCurta({ status: 'idle', unseen: true }), 'terminou · ver');
  assert.equal(palavraCurta({ status: 'working', activity: 'web' }), 'na web');
  assert.equal(palavraCurta({ status: 'working' }), 'rodando');
  assert.equal(palavraCurta({ status: 'idle' }), 'parada');
  assert.equal(palavraCurta({ status: 'error', unseen: true }), 'erro');
  assert.equal(palavraCurta({ status: 'ended' }), 'encerrada');
});
