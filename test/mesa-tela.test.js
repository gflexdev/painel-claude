// test/mesa-tela.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CAIXAS, acaoAberta, notaDoCampo, andamento, efeitoVisto, saidaRecomendada, historicoDaRaia, rotaDoHistorico, pipelineDaVista, pilulaDaDivergencia, rotaDaAcao, seloDaAcao, achadosDoDevflow, botoesDaPergunta, esteiraDaTrain, inicioDaTrain, leituraDoRascunho, avisoDaMesa, buscar, caixasDaRaia, chaveDeAbrindo, estadoDaRaia, foraDaMesa, gaveta, mapaOuEstado,
  maquinasDaRaia, mesaDoEndereco, movimentosDeFora, resumoDasLinhas, ordemNova, pilulaDaVez, porqueDaEspera, pulso, raiaNoCelular, resumoNoCelular, reviewDaChange, rotaDaMesa, selosDaRaia, sincroniaDaRaia, suaVez,
} from '../public/mesa.js';

const MIN = 60_000;
const AGORA = Date.UTC(2026, 11, 10, 13, 0);
const MAQUINAS = [{ id: 'mac', nome: 'Mac' }, { id: 'vps-dev', nome: 'vps-dev' }];
const SEM_ESPERA = { em_espera: false, segura: 0, raizes: [] };
const linha = (prod, o = {}) => ({
  hml: prod - 1, prod, review: prod - 1, titulo: `PR ${prod}`, autor: 'igor', branch: 'b', state: '4a', label: 'aguardando o review do revisor',
  acao: 'review', rotulo: '1ª rodada', rodadas: 0, vez: true, desde: '2026-12-08T10:00:00Z', parada: '2d', urls: null, alerta: false,
  conjunto: null, espera: SEM_ESPERA, em_preparo: false, ...o,
});
const espera = (repo, numero, login = 'pedro') => ({ em_espera: true, segura: 0, raizes: [{ tipo: 'author', repo, numero, login }] });
const raia = (o = {}) => ({
  id: 'BETA', nome: 'BETA', projeto: 'BETA', cor: 1, repo: 'jaguar-beta', vigiado: true, auto: true, clones: ['mac', 'vps-dev'],
  leitura: {
    em: AGORA - 8 * MIN, versao: '0.49.2', souRevisor: true, ambienteUnico: false, github: 'onebeatco/jaguar-beta', setas: [false, false, true],
    grupos: {
      revisar: [linha(1016, { desde: '2026-12-07T10:00:00Z' }), linha(1164, { review: 1163, hml: 1163 }), linha(1176, { review: 1175, rotulo: 'rodada 2' })],
      publicarHml: [linha(1185, { acao: 'release_staging', state: '5', conjunto: { membros: 2 } }), linha(1170, { acao: 'release_staging', espera: espera('onebeatco/jaguar-plus', 3649) })],
      validacao: [linha(1120, { state: '6', parada: '2d' })],
      publicarProd: [],
    },
  },
  erro: null,
  medindo: null,
  naFila: false,
  sincronia: { lidaEm: AGORA - 8 * MIN, lendo: false, motivo: null },
  semClone: [],
  passos: [{ id: 'p1', passo: 'review', pr: 1175, ambiente: null, login: 'batista', maquina: 'vps-dev', desde: new Date(AGORA - 12 * MIN).toISOString(), rascunhoPronto: false }],
  rascunhos: [{ pr: 1163, veredito: 'aprovado', achados: 1, em: '2026-12-10T10:00:00Z', maquina: 'mac' }, { pr: 525, veredito: 'review', achados: 1, em: '2026-10-13T19:08:23Z', maquina: 'mac' }],
  ...o,
});

test('o endereço da Mesa: #/mesa, a raia, a caixa e a ficha, codificados, e de volta', () => {
  assert.equal(rotaDaMesa(), '#/mesa');
  assert.equal(rotaDaMesa('HER · BETA', 'staging'), '#/mesa/HER%20%C2%B7%20BETA/staging');
  assert.equal(rotaDaMesa('BETA', null, 1170), '#/mesa/BETA/ficha/1170');
  assert.deepEqual(mesaDoEndereco('#/mesa'), { raia: null, caixa: null, pr: null });
  assert.deepEqual(mesaDoEndereco('#/mesa/HER%20%C2%B7%20BETA/staging'), { raia: 'HER · BETA', caixa: 'staging', pr: null });
  assert.deepEqual(mesaDoEndereco('#/mesa/BETA/ficha/1170'), { raia: 'BETA', caixa: null, pr: 1170 });
  assert.deepEqual(mesaDoEndereco('#/mesa/BETA/outra'), { raia: 'BETA', caixa: null, pr: null }, 'caixa desconhecida abre a raia');
  assert.equal(mesaDoEndereco('#/mesa/%E0%A4%A'), null);
  assert.equal(mesaDoEndereco('#/projeto/x'), null);
  assert.deepEqual(mesaDoEndereco(rotaDaAcao('HER · BETA', '4f1c-9a')), { raia: 'HER · BETA', caixa: null, pr: null, acao: '4f1c-9a' });
  assert.deepEqual(mesaDoEndereco('#/mesa/BETA/acao/../x'), { raia: 'BETA', caixa: null, pr: null }, 'id torto abre a raia');
  // O Investigar do Aviso da Divergência: abre a Ação e pede a Investigação dela.
  assert.deepEqual(mesaDoEndereco('#/mesa/HER%20%C2%B7%20BETA/acao/4f1c-9a/investigar'), { raia: 'HER · BETA', caixa: null, pr: null, acao: '4f1c-9a', investigar: true });
  assert.deepEqual(mesaDoEndereco('#/mesa/BETA/acao/4f1c-9a/outra'), { raia: 'BETA', caixa: null, pr: null }, 'outro pedaço abre a raia');
  assert.equal(mesaDoEndereco('#sessao=abc'), null);
  assert.deepEqual(CAIXAS.map((c) => c.id), ['revisar', 'staging', 'validacao', 'production']);
});

test('caixas: contagem sem as em Espera, selos, Sessões de passo de fora e a linha de cada uma', () => {
  const [revisar, staging, validacao, production] = caixasDaRaia(raia(), MAQUINAS, AGORA);
  assert.equal(revisar.n, 3);
  assert.equal(revisar.tipo, 'wait', 'um rascunho pronto é a sua vez, e vence a sessão rodando');
  assert.deepEqual(revisar.selos, [{ tipo: 'vez', t: '1 sua vez' }, { tipo: 'sobras', t: '1 rascunho sem uso' }]);
  assert.equal(revisar.linha, '1 em review · 1 rascunho pronto para o seu OK');
  assert.deepEqual(revisar.sessoes, [{ tipo: 'fora', modo: 'revisao', titulo: 'Review #1175 · @batista · vps-dev · fora da Mesa' }]);
  assert.equal(revisar.quem, 'fora da Mesa · vps-dev');
  assert.equal(staging.n, 1);
  assert.equal(staging.tipo, 'livre');
  assert.deepEqual(staging.selos, [{ tipo: 'espera', t: '‖ 1' }]);
  assert.equal(staging.linha, 'a mais antiga parada há 2d');
  assert.equal(validacao.tipo, 'autor');
  assert.equal(validacao.linha, 'com os autores · a mais antiga parada há 2d');
  assert.equal(production.tipo, 'vazia');
  assert.equal(production.linha, 'nada para subir');
  assert.deepEqual([revisar.seta, staging.seta, validacao.seta], [false, false, true], 'a seta depois de cada caixa');
});

test('caixas: Train viva deixa Staging rodando; alerta vira selo; caixa vazia diz o que falta', () => {
  const comTrain = raia({
    passos: [{ id: 't', passo: 'train', pr: null, ambiente: 'staging', login: 'batista', maquina: 'mac', desde: '2026-12-10T10:40:00Z', rascunhoPronto: false }],
    rascunhos: [],
  });
  comTrain.leitura.grupos.publicarProd = [linha(990, { alerta: true, acao: 'release_production' })];
  const [revisar, staging, , production] = caixasDaRaia(comTrain, MAQUINAS, AGORA);
  assert.equal(revisar.tipo, 'livre');
  assert.equal(revisar.linha, 'a mais antiga parada há 2d');
  assert.equal(staging.tipo, 'run');
  assert.equal(staging.linha, 'Train de Staging de @batista no Mac');
  assert.deepEqual(staging.sessoes, [{ tipo: 'fora', modo: 'publicacao', titulo: 'Train de Staging · @batista · Mac · fora da Mesa' }]);
  assert.deepEqual(production.selos, [{ tipo: 'alerta', t: '1 em alerta' }]);
  const vazia = raia({ passos: [], rascunhos: [{ pr: 1, veredito: 'x', achados: 0, em: null, maquina: 'mac' }] });
  vazia.leitura.grupos = { revisar: [], publicarHml: [], validacao: [], publicarProd: [] };
  const caixas = caixasDaRaia(vazia, MAQUINAS, AGORA);
  assert.deepEqual(caixas.map((c) => c.linha), ['nada esperando review', 'nada aprovado', 'ninguém validando', 'nada para subir']);
  assert.deepEqual(caixas[0].selos, [{ tipo: 'sobras', t: '1 rascunho sem uso' }]);
  assert.deepEqual(caixasDaRaia(raia({ leitura: null }), MAQUINAS, AGORA).map((c) => c.n), [null, null, null, null], 'sem leitura, sem número');
});

test('pulso e sua vez: a soma das raias', () => {
  const outra = raia({ id: 'FRONT', passos: [], rascunhos: [] });
  assert.deepEqual(pulso([raia(), outra], MAQUINAS, AGORA), [
    { n: 6, nome: 'para revisar' }, { n: 2, nome: 'para Staging' }, { n: 0, nome: 'para Production' },
  ]);
  assert.equal(suaVez([raia(), outra], MAQUINAS, AGORA), 1);
});

test('estado da raia: a ordem dos casos e o texto de cada um', () => {
  const caso = (o, logins = {}) => estadoDaRaia(raia(o), logins, MAQUINAS, AGORA);
  assert.equal(caso({}), null, 'raia comum: o mapa');
  assert.deepEqual(caso({ leitura: null, medindo: { desde: AGORA - 24_000 } }), {
    tipo: 'medindo', caso: 'MEDINDO', texto: 'Medindo a Fila pela primeira vez, 24 s.', botao: null,
  });
  assert.deepEqual(caso({ medindo: { desde: AGORA - 24_000 } }), {
    tipo: 'medindo', caso: 'MEDINDO', texto: 'Medindo a Fila, 24 s. Os números são da leitura de há 8 min.', botao: null,
  });
  assert.deepEqual(caso({ erro: { tipo: 'formato', texto: 'x', versao: '0.50.0', em: AGORA } }), {
    tipo: 'formato', caso: 'FORMATO NOVO DO PLUGIN', botao: { t: '↻ medir de novo', acao: 'medir' },
    texto: 'O jp 0.50.0 mudou a Fila e a Mesa não entendeu a resposta. Ficam os números da última leitura boa (0.49.2, há 8 min).',
  });
  assert.equal(caso({ erro: { tipo: 'fora', texto: 'x', em: AGORA } }), null, 'com leitura, o mapa fica: a Sincronia diz desatualizada (spec 3.4)');
  assert.deepEqual(caso({ leitura: null, erro: { tipo: 'fora', texto: 'x', em: AGORA } }), {
    tipo: 'fora', caso: 'DEV-FLOW FORA DO AR', botao: { t: '↻ tentar de novo', acao: 'medir' }, texto: 'O Dev-flow não respondeu.',
  });
  assert.equal(caso({ erro: { tipo: 'login', texto: 'x', em: AGORA } }).texto, 'O Dev-flow pediu login no Mac. Ficam os números de há 8 min.');
  assert.equal(caso({ erro: { tipo: 'recusa', texto: 'sem acesso', em: AGORA } }).texto, 'A medição falhou: sem acesso. Ficam os números de há 8 min.');
  const soLer = raia();
  soLer.leitura.souRevisor = false;
  assert.deepEqual(estadoDaRaia(soLer, {}, MAQUINAS, AGORA), { tipo: 'so-ler', caso: 'SÓ PARA LER', texto: 'Você não é Maintainer aqui: dá para ver a Fila.', botao: null });
  assert.deepEqual(caso({}, { 'vps-dev': { estado: 'vencido' } }), {
    tipo: 'login', caso: 'LOGIN VENCIDO NA VPS-DEV', texto: 'O Dev-flow pediu login na vps-dev.', botao: { t: 'Entrar na VPS', acao: 'login', maquina: 'vps-dev' },
  });
  assert.equal(caso({}, { mac: { estado: 'vencido' } }).botao, null, 'no Mac, o login é no terminal');
  assert.deepEqual(caso({ semClone: [{ maquina: 'vps-dev', caminho: '/home/dev/projects/jaguar-beta' }] }), {
    tipo: 'sem-clone', caso: 'SEM O CLONE NA VPS-DEV', texto: 'A vps-dev não tem o clone em /home/dev/projects/jaguar-beta.',
    botao: { t: 'Cadastrar a pasta', acao: 'projeto' },
  });
  assert.equal(caso({ semClone: [{ maquina: 'vps-dev', caminho: null }] }).texto, 'A vps-dev não tem o clone deste repositório.');
  assert.equal(caso({ semClone: [{ maquina: 'mac', caminho: null }], leitura: null }).caso, 'SEM O CLONE NO MAC');
  const emDia = raia({ rascunhos: [], passos: [] });
  emDia.leitura.grupos = { revisar: [], publicarHml: [], validacao: [linha(1)], publicarProd: [] };
  assert.deepEqual(estadoDaRaia(emDia, {}, MAQUINAS, AGORA), {
    tipo: 'em-dia', caso: 'TUDO EM DIA', texto: 'Nada esperando você. A Validação é a vez do autor.', botao: null,
  });
});

test('porqueDaEspera: o PR de quem segura, ou a dependência sem PR', () => {
  assert.equal(porqueDaEspera(espera('onebeatco/jaguar-plus', 3649), 'onebeatco/jaguar-beta'), 'espera jaguar-plus#3649');
  assert.equal(porqueDaEspera(espera('onebeatco/jaguar-beta', 542, 'pedro'), 'onebeatco/jaguar-beta'), 'espera uma dependência sem PR, a cargo de @pedro');
  assert.equal(porqueDaEspera({ em_espera: true, raizes: [] }, 'x'), 'espera uma dependência de Release');
});

test('busca: número dos dois PRs, título e autor; as caixas achadas acendem; sem nada, o Dev-flow', () => {
  const outra = raia({ id: 'HER', nome: 'HER · BETA', passos: [], rascunhos: [] });
  outra.leitura.grupos = { revisar: [linha(117, { titulo: 'saldo negativo' })], publicarHml: [], validacao: [], publicarProd: [] };
  const achado = buscar([raia(), outra], '#117', MAQUINAS, AGORA);
  assert.deepEqual(achado.resultados.map((r) => [r.pr, r.raia, r.caixa]), [[1176, 'BETA', 'revisar'], [1170, 'BETA', 'staging'], [117, 'HER', 'revisar']]);
  assert.deepEqual([...achado.acesas], ['BETA/revisar', 'BETA/staging', 'HER/revisar']);
  assert.equal(achado.resumo, '3 PRs em 2 repositórios · a caixa de cada um está acesa na Mesa');
  assert.equal(achado.resultados[1].situacao, '‖ em Espera: espera jaguar-plus#3649');
  assert.equal(achado.resultados[1].raiaNome, 'BETA');
  assert.equal(achado.resultados[1].caixaNome, 'Staging');
  assert.equal(buscar([raia()], 'PR 1016', MAQUINAS, AGORA).resultados[0].situacao, 'aguardando o review do revisor, parada há 2d');
  assert.equal(buscar([raia()], '1163', MAQUINAS, AGORA).resultados[0].situacao, 'rascunho pronto para o seu OK · Mac');
  assert.equal(buscar([raia()], '1176', MAQUINAS, AGORA).resultados[0].situacao, 'em review por @batista na vps-dev');
  assert.equal(buscar([raia()], 'IGOR', MAQUINAS, AGORA).resultados.length, 6, 'até 6 resultados');
  const nada = buscar([raia()], '1102', MAQUINAS, AGORA);
  assert.deepEqual([nada.resultados, nada.devflow, nada.resumo], [[], 1102, 'Nenhum PR com “1102” na Mesa. Enter procura no Dev-flow.']);
  assert.equal(buscar([raia()], 'xyz', MAQUINAS, AGORA).devflow, null);
  assert.equal(buscar([raia()], '  ', MAQUINAS, AGORA), null);
});

test('gaveta de Revisar: as em review em cima, mais antigas primeiro, a sessão de fora e o rascunho em cada linha, e os sem uso', () => {
  const g = gaveta(raia(), 'revisar', MAQUINAS, AGORA);
  assert.equal(g.titulo, 'Revisar · BETA');
  assert.equal(g.n, 3);
  assert.equal(g.frase, 'self-review feito, esperando você');
  assert.deepEqual(g.linhas.map((l) => [l.pr, l.sub, l.status, l.statusTipo, l.grupo]), [
    [1164, 'review em #1163 · @igor · 1ª rodada', 'rascunho pronto: aprovado · 1 achado · Mac', 'wait', 'vez'],
    [1176, 'review em #1175 · @igor · rodada 2', 'em review por @batista · vps-dev · há 12 min', 'fora', 'anda'],
    [1016, 'review em #1015 · @igor · 1ª rodada', '', null, 'livre'],
  ]);
  assert.deepEqual(g.sobras, [{ pr: 525, texto: 'rascunho: pedindo mudanças · 1 achado · Mac', botoes: [] }], 'sem podeAgir, nenhum botão');
  assert.equal(g.train, null);
  assert.deepEqual(g.resumo.map((r) => [r.id, r.n, r.nome]), [['vez', 1, 'sua vez'], ['anda', 1, 'andando'], ['livre', 1, 'para revisar'], ['nao', 0, 'ainda não dá']]);
  assert.deepEqual(g.grupos.map((x) => [x.nome, x.linhas.map((l) => l.pr)]), [['Sua vez', [1164]], ['Andando', [1176]], ['Para revisar', [1016]], ['Ainda não dá', []]]);
});

test('gaveta de Staging: a Train de fora em cima, o Bundle, e as em Espera à parte com o porquê', () => {
  const comTrain = raia({ passos: [{ id: 't', passo: 'train', pr: null, ambiente: 'staging', login: 'eu', maquina: 'vps-dev', desde: '2026-12-10T12:00:00Z', rascunhoPronto: false }] });
  const g = gaveta(comTrain, 'staging', MAQUINAS, AGORA);
  assert.equal(g.titulo, 'Staging · BETA');
  assert.equal(g.n, 1);
  assert.equal(g.emEspera, '+ 1 em Espera');
  assert.deepEqual(g.train, { titulo: 'Train de Staging · vps-dev', sub: 'de @eu · fora da Mesa · há 1 h', botoes: [] });
  assert.deepEqual(g.linhas.map((l) => [l.pr, l.sub, l.bundle]), [[1185, 'review em #1184 · @igor', 'Bundle de 2']]);
  assert.deepEqual(g.espera, [{ pr: 1170, titulo: 'PR 1170', idade: '2d', porque: 'espera jaguar-plus#3649', status: null, botoes: [] }]);
  assert.equal(gaveta(raia(), 'validacao', MAQUINAS, AGORA).linhas.length, 1);
  assert.equal(gaveta(raia({ leitura: null }), 'revisar', MAQUINAS, AGORA), null);
});

test('sincroniaDaRaia (spec 3.4): sincronizando…, sincronizado há X até 25 min, ou desatualizada · motivo', () => {
  const s = (sincronia) => sincroniaDaRaia(raia({ sincronia }), AGORA);
  assert.deepEqual(s({ lidaEm: AGORA - 40_000, lendo: false, motivo: null }), { tipo: 'ok', t: 'sincronizado há 40 s', curto: 'sincronizado há 40 s' });
  assert.equal(s({ lidaEm: AGORA - 25 * MIN, lendo: false, motivo: null }).t, 'sincronizado há 25 min');
  assert.deepEqual(s({ lidaEm: AGORA - 26 * MIN, lendo: false, motivo: null }), { tipo: 'velha', t: 'desatualizada · lida há 26 min', curto: 'desatualizada' });
  assert.equal(s({ lidaEm: AGORA - MIN, lendo: false, motivo: 'o Dev-flow não respondeu' }).t, 'desatualizada · o Dev-flow não respondeu', 'a falha vale mesmo com a leitura nova');
  assert.equal(s({ lidaEm: null, lendo: false, motivo: null }).t, 'desatualizada · ainda não lida');
  assert.deepEqual(s({ lidaEm: AGORA - 40 * MIN, lendo: true, motivo: 'x' }), { tipo: 'lendo', t: 'sincronizando…', curto: 'sincronizando…' });
  assert.equal(sincroniaDaRaia(raia({ sincronia: undefined }), AGORA).t, 'desatualizada · ainda não lida', 'sem a sincronia (servidor velho)');
});

test('caixas: o endereço da gaveta e o nome para o leitor de tela; as colunas do mapa', () => {
  const [revisar, staging] = caixasDaRaia(raia({ id: 'HER · BETA', nome: 'HER · BETA' }), MAQUINAS, AGORA);
  assert.equal(revisar.href, '#/mesa/HER%20%C2%B7%20BETA/revisar');
  assert.equal(staging.rotulo, 'Abrir Staging de HER · BETA');
  assert.deepEqual(CAIXAS.map((c) => c.coluna), ['self-review feito, esperando você', 'aprovadas, falta o merge', 'validar ou reprovar', 'validadas em Staging']);
});

test('mapaOuEstado: medindo com leitura fica no mapa, com a frase ao lado; o resto troca o mapa pela linha', () => {
  const medindo = { tipo: 'medindo', caso: 'MEDINDO', texto: 'Medindo a Fila, 24 s.', botao: null };
  assert.deepEqual(mapaOuEstado(raia(), medindo), { estado: null, nota: 'Medindo a Fila, 24 s.' });
  assert.deepEqual(mapaOuEstado(raia({ leitura: null }), medindo), { estado: medindo, nota: null });
  const fora = { tipo: 'fora', caso: 'DEV-FLOW FORA DO AR', texto: 'x', botao: null };
  assert.deepEqual(mapaOuEstado(raia(), fora), { estado: fora, nota: null });
  assert.deepEqual(mapaOuEstado(raia(), null), { estado: null, nota: null });
});

test('selosDaRaia: vigiado e a Sincronia (no lugar do "auto 20 min"), na coluna do nome', () => {
  assert.deepEqual(selosDaRaia(raia(), AGORA), [
    { tipo: 'vigiado', t: 'vigiado', dica: 'Repositório vigiado: Aviso quando entra Change nova' },
    { tipo: 'sync', estado: 'ok', t: 'sincronizado há 8 min', dica: 'Sincronia da Raia: quando ela leu o Dev-flow' },
  ]);
  assert.deepEqual(selosDaRaia(raia({ vigiado: false, auto: false }), AGORA).map((x) => x.tipo), ['sync']);
});

test('pilulaDaVez: quantos rascunhos esperam o seu OK e a gaveta da primeira raia com um', () => {
  const sem = raia({ id: 'FRONT', rascunhos: [] });
  assert.deepEqual(pilulaDaVez([sem, raia()]), { n: 1, texto: 'sua vez', href: '#/mesa/BETA/revisar' });
  assert.equal(pilulaDaVez([sem]), null);
  // Sem rascunho pronto, só a Train parada: a pílula leva à caixa dela (antes, quebrava a Mesa inteira).
  const pergunta = { id: 'q', questions: [{ question: 'Subo?', kind: 'choice', multiSelect: false, options: [{ label: 'Sim' }] }] };
  const train = raia({ id: 'FRONT', rascunhos: [], andamento: [nova({ tipo: 'train', caixa: 'staging', changes: [{ change: 1172, pr: 1171 }], situacao: 'idle', pergunta })] });
  assert.deepEqual(pilulaDaVez([train]), { n: 1, texto: 'sua vez', href: '#/mesa/FRONT/staging' });
});

test('o review publicado pela Mesa: até a leitura alcançar, a linha segue a Ação validada, sem rascunho nem sua vez', () => {
  // O rascunho do #1163 ainda está na leitura velha; a publicação dele já validou (raia.recentes).
  const publicado = nova({ id: 'p1', tipo: 'publicar_review', estado: 'validada', changes: [{ change: 1164, pr: 1163 }], change: 1164, pr: 1163, efeito: 'review publicado', situacao: null });
  const r = raia({ recentes: [publicado] });
  assert.equal(pilulaDaVez([r]), null, 'o OK já foi dado');
  assert.equal(reviewDaChange(r, r.leitura.grupos.revisar[1], MAQUINAS).tipo, 'acao');
  const linhaDa = (x) => gaveta(x, 'revisar', MAQUINAS, AGORA, { podeAgir: true }).linhas.find((l) => l.pr === 1164);
  assert.ok(!linhaDa(r).botoes.some((b) => b.acao), 'nem Publicar review de novo, nem Descartar, nem o ▶');
  assert.equal(linhaDa(r).selo.t, 'review publicado');
  assert.ok(linhaDa(raia()).botoes.some((b) => b.acao === 'descartar_rascunho'));
  // Sem a Ação recente, o rascunho volta a ser a sua vez.
  assert.equal(pilulaDaVez([raia()]).n, 1);
});

test('a Ação recente não segue a Change para a caixa seguinte: aprovada e já em Staging, a linha é livre para subir', () => {
  const publicado = nova({ id: 'p2', tipo: 'publicar_review', estado: 'validada', changes: [{ change: 1185, pr: 1184 }], change: 1185, pr: 1184, efeito: 'review publicado', situacao: null });
  const r = raia({ recentes: [publicado] });
  const l = gaveta(r, 'staging', MAQUINAS, AGORA, { podeAgir: true }).linhas.find((x) => x.pr === 1185);
  assert.equal(l.selo, null, 'sem o selo "aprovada · Publicar review"');
  assert.notEqual(l.grupo, 'anda');
});

test('a Ação recente de outro PR não volta: a Change de volta a Revisar com o review num PR novo é outra rodada', () => {
  // O #1164 foi aprovado no #1160, subiu e voltou a Revisar com o review no #1163: o "aprovada" do #1160 não é desta rodada.
  const antiga = nova({ id: 'p3', tipo: 'publicar_review', estado: 'validada', changes: [{ change: 1164, pr: 1160 }], change: 1164, pr: 1160, efeito: 'aprovada', situacao: null });
  const r = raia({ recentes: [antiga] });
  const l = gaveta(r, 'revisar', MAQUINAS, AGORA, { podeAgir: true }).linhas.find((x) => x.pr === 1164);
  assert.equal(l.selo, null, 'sem o selo "aprovada · Publicar review #1160"');
  assert.ok(l.botoes.some((b) => b.acao === 'publicar_review'), 'o rascunho do #1163 volta a ser a sua vez');
});

test('o review de fora cujo PR saiu de Revisar: o cartão conta, e a gaveta mostra à parte, com o Descartar o registro', () => {
  const velho = { id: 'p9', passo: 'review', pr: 1090, ambiente: 'staging', login: 'gui', maquina: 'vps-dev', desde: new Date(AGORA - 26 * 60 * MIN).toISOString(), semSinal: true, rascunhoPronto: true };
  const r = raia({ passos: [...raia().passos, velho] });
  assert.equal(caixasDaRaia(r, MAQUINAS, AGORA)[0].linha.split(' · ')[0], '2 em review');
  const g = gaveta(r, 'revisar', MAQUINAS, AGORA, { podeAgir: true });
  assert.equal(g.reviewsSemLinha.length, 1, 'o da linha #1176 (review #1175) fica na linha');
  const [s] = g.reviewsSemLinha;
  assert.equal(s.pr, 1090);
  assert.match(s.texto, /^@gui · vps-dev · aberto .+ · sem sinal$/);
  assert.deepEqual(s.botoes.map((b) => [b.acao, b.alvo, b.t, b.nomeAcessivel]), [['descartar_registro', 'p9', 'Descartar o registro', 'Descartar o registro do #1090']]);
  // Com o descarte já pedido, a linha diz e o botão sai; sem poder agir, nenhum botão.
  const pedido = nova({ id: 'd1', tipo: 'descartar_registro', caixa: 'revisar', changes: [{ change: 1090, pr: 1090 }], change: 1090, pr: 1090, situacao: null });
  const [d] = gaveta(raia({ passos: [velho], andamento: [pedido] }), 'revisar', MAQUINAS, AGORA, { podeAgir: true }).reviewsSemLinha;
  assert.deepEqual([d.texto.endsWith('descartando o registro'), d.botoes], [true, []]);
  assert.deepEqual(gaveta(r, 'revisar', MAQUINAS, AGORA).reviewsSemLinha[0].botoes, []);
  assert.deepEqual(gaveta(r, 'staging', MAQUINAS, AGORA, { podeAgir: true }).reviewsSemLinha, []);
});

test('ordemNova: arrastar uma raia para o lugar de outra grava a ordem das que mudaram', () => {
  const r = (id, ordem, projeto = id, repositorio = '') => ({ id, projeto, repositorio, ordem });
  const raias = [r('BETA', 1), r('FRONT', 2), r('hering-beta', 3, 'Hering', 'hering-beta')];
  assert.deepEqual(ordemNova(raias, 'hering-beta', 'BETA'), [
    { projeto: 'Hering', repositorio: 'hering-beta', ordem: 1 }, { projeto: 'BETA', repositorio: '', ordem: 2 }, { projeto: 'FRONT', repositorio: '', ordem: 3 },
  ]);
  assert.deepEqual(ordemNova(raias, 'BETA', 'FRONT'), [{ projeto: 'FRONT', repositorio: '', ordem: 1 }, { projeto: 'BETA', repositorio: '', ordem: 2 }]);
  assert.deepEqual(ordemNova(raias, 'BETA', 'BETA'), []);
  assert.deepEqual(ordemNova(raias, 'nada', 'BETA'), []);
  assert.deepEqual(ordemNova([r('A', null), r('B', null)], 'B', 'A'), [{ projeto: 'B', repositorio: '', ordem: 1 }, { projeto: 'A', repositorio: '', ordem: 2 }]);
});

test('avisoDaMesa: sem o plugin, as raias saem e fica o bloco; sem raia, como pôr uma; senão, nada', () => {
  const sem = avisoDaMesa({ pluginProcurado: true, plugin: null, raias: [raia()] });
  assert.equal(sem.tipo, 'sem-plugin');
  assert.equal(sem.titulo, 'O plugin jp não está neste Mac');
  assert.match(sem.texto, /^A Mesa lê a Fila pelos scripts do jp, da versão 0\.49 em diante\./);
  assert.equal(sem.nota, 'procurado em ~/.claude/plugins/installed_plugins.json');
  assert.equal(sem.botao, '↻ procurar de novo');
  assert.equal(avisoDaMesa({ pluginProcurado: true, plugin: { versao: '0.48.0', serve: false }, raias: [] }).titulo, 'O jp 0.48.0 deste Mac é velho para a Mesa');
  assert.equal(avisoDaMesa({ pluginProcurado: false, plugin: null, raias: [raia()] }), null, 'ainda não procurado: as raias');
  const vazia = avisoDaMesa({ pluginProcurado: true, plugin: { versao: '0.49.2', serve: true }, raias: [] });
  assert.equal(vazia.tipo, 'vazia');
  assert.equal(vazia.titulo, 'Nenhum repositório na Mesa');
  assert.match(vazia.texto, /“Na Mesa”/);
  assert.equal(avisoDaMesa({ pluginProcurado: true, plugin: { versao: '0.49.2', serve: true }, raias: [raia()] }), null);
});

test('foraDaMesa: o "+ repositório" lista os com topologia fora da Mesa, cada um com a página do projeto', () => {
  const lista = [
    { id: 'BETA', nome: 'BETA', projeto: 'BETA', repositorio: '', topologia: true, naMesa: true },
    { id: 'hering-beta', nome: 'Hering · hering-beta', projeto: 'Hering', repositorio: 'hering-beta', topologia: true, naMesa: false },
    { id: 'site', nome: 'site', projeto: 'site', repositorio: '', topologia: false, naMesa: false },
  ];
  assert.deepEqual(foraDaMesa(lista), { linhas: [{ id: 'hering-beta', nome: 'Hering · hering-beta', href: '#/projeto/Hering' }], vazio: null });
  assert.deepEqual(foraDaMesa([]).linhas, []);
  assert.equal(foraDaMesa([]).vazio, 'Nenhum repositório com a topologia do Dev-flow fora da Mesa.');
});

test('achadosDoDevflow: uma linha por raia que conhece o PR, com o endereço da ficha; o resumo diz as que falharam', () => {
  const resposta = {
    achados: [{ raia: 'BETA', nome: 'BETA', ficha: { state: { label: 'entregue em Production' } } }],
    falhas: [{ raia: 'FRONT', tipo: 'fora' }],
  };
  assert.deepEqual(achadosDoDevflow(1102, resposta), {
    linhas: [{ raia: 'BETA', nome: 'BETA', href: '#/mesa/BETA/ficha/1102', situacao: 'entregue em Production' }],
    resumo: '#1102 em 1 repositório · 1 não respondeu',
  });
  assert.equal(achadosDoDevflow(9, { achados: [], falhas: [] }).resumo, 'Nenhum repositório da Mesa conhece o #9.');
  assert.equal(achadosDoDevflow(9, { achados: [], falhas: [{}, {}] }).resumo, 'Nenhum repositório da Mesa conhece o #9 · 2 não responderam');
});

test('busca: o tom da situação de cada resultado (sua vez, em review fora, em Espera ou calmo)', () => {
  const tom = (termo) => buscar([raia()], termo, MAQUINAS, AGORA).resultados[0].tom;
  assert.equal(tom('1163'), 'vez');
  assert.equal(tom('1176'), 'fora');
  assert.equal(tom('1170'), 'espera');
  assert.equal(tom('1016'), null);
});

test('raiaNoCelular: o cartão da raia empilhada, com a nota (o caso do estado ou a Sincronia) e as quatro caixas', () => {
  const cartao = raiaNoCelular(raia(), caixasDaRaia(raia(), MAQUINAS, AGORA), null, AGORA);
  assert.deepEqual(cartao.nota, { t: 'sincronizado há 8\u00a0min', tipo: 'sync-ok', dica: 'sincronizado há 8\u00a0min' }, 'a Sincronia em todo cartão (Cel-Mesa-Acoes)');
  assert.deepEqual(cartao.caixas.map((c) => [c.nome, c.n, c.tipo, c.extra]), [
    ['Revisar', 3, 'wait', ''], ['Staging', 1, 'livre', '‖1'], ['Validação', 1, 'autor', ''], ['Production', 0, 'vazia', ''],
  ]);
  assert.equal(cartao.caixas[0].href, '#/mesa/BETA/revisar');
  assert.equal(cartao.caixas[0].rotulo, 'Revisar: 3');
  const calma = raia({ rascunhos: [], passos: [] });
  assert.deepEqual(raiaNoCelular(calma, caixasDaRaia(calma, MAQUINAS, AGORA), null, AGORA).nota, { t: 'sincronizado há 8\u00a0min', tipo: 'sync-ok', dica: 'sincronizado há 8\u00a0min' });
  const estado = { tipo: 'fora', caso: 'DEV-FLOW FORA DO AR', texto: 'x', botao: null };
  assert.deepEqual(raiaNoCelular(calma, caixasDaRaia(calma, MAQUINAS, AGORA), estado, AGORA).nota, { t: 'DEV-FLOW FORA DO AR', tipo: 'fora' });
  const fora = raia({ sincronia: { lidaEm: AGORA - MIN, lendo: false, motivo: 'o Dev-flow não respondeu' } });
  assert.deepEqual(raiaNoCelular(fora, caixasDaRaia(fora, MAQUINAS, AGORA), null, AGORA).nota,
    { t: 'desatualizada', tipo: 'sync-velha', dica: 'desatualizada · o Dev-flow não respondeu' });
  const semLeitura = raia({ leitura: null });
  assert.equal(raiaNoCelular(semLeitura, caixasDaRaia(semLeitura, MAQUINAS, AGORA), null, AGORA).caixas[0].rotulo, 'Revisar: sem leitura');
});

test('resumoNoCelular: quantos repositórios (a idade da leitura foi para a Sincronia de cada raia)', () => {
  assert.equal(resumoNoCelular([raia(), raia({ id: 'FRONT' })]), '2 repositórios');
  assert.equal(resumoNoCelular([raia({ leitura: null })]), '1 repositório');
});

const AGIR = { podeAgir: true };
/** Uma Ação (tabela acao) como o GET /api/mesa a entrega em `andamento`. */
const nova = (o) => ({
  id: 'n1', tipo: 'review', estado: 'executando', caixa: 'revisar', changes: [{ change: 1016, pr: 1015 }], change: 1016, pr: 1015, titulo: 'Review #1163 · BETA',
  assunto: 'feat: mínimo em valor', efeito: 'em revisão', motivo: null, quem: 'mac', maquina: 'mac', modelo: 'opus', pedidaEm: AGORA - 12 * MIN,
  sessionId: 's1', situacao: 'working', ...o,
});

test('o ▶ da caixa (Desvio 5): review / revisar N, release / Train (N), Train (N); nenhum na Validação nem sem podeAgir', () => {
  const r = raia();
  r.leitura.grupos.publicarProd = [linha(1150), linha(1152)];
  const [revisar, staging, validacao, production] = caixasDaRaia(r, MAQUINAS, AGORA, AGIR);
  assert.deepEqual(revisar.botao, { t: 'review', acao: 'review', prs: [1016], maquinas: ['mac', 'vps-dev'] }, 'só a 1016 está livre (1164 tem rascunho, 1176 está em review)');
  assert.deepEqual([staging.botao.t, staging.botao.prs, staging.botao.titulo], ['release', [1185], 'Subir só o #1185 para Staging?']);
  assert.equal(validacao.botao, null);
  assert.deepEqual([production.botao.t, production.botao.acao, production.botao.titulo], ['Train (2)', 'train', 'Subir 2 Changes aprovadas para Production?']);
  assert.match(production.botao.confirma, /uma por vez.*em Espera ficam de fora.*espera o seu OK antes do primeiro merge/);
  const varias = raia({ passos: [], rascunhos: [] });
  assert.deepEqual(caixasDaRaia(varias, MAQUINAS, AGORA, AGIR)[0].botao, { t: 'revisar 3', acao: 'review', prs: [1016, 1164, 1176], maquinas: ['mac', 'vps-dev'] }, 'mais antigas primeiro');
  assert.ok(caixasDaRaia(r, MAQUINAS, AGORA).every((c) => c.botao === null), 'sem podeAgir');
  for (const o of [{ erro: { tipo: 'fora', texto: 'x' } }, { erro: { tipo: 'formato', texto: 'x' } }, { leitura: null }]) {
    assert.ok(caixasDaRaia(raia(o), MAQUINAS, AGORA, AGIR).every((c) => c.botao === null), JSON.stringify(o));
  }
  const soLer = raia();
  soLer.leitura.souRevisor = false;
  assert.ok(caixasDaRaia(soLer, MAQUINAS, AGORA, AGIR).every((c) => c.botao === null));
  assert.deepEqual(caixasDaRaia(raia({ medindo: { desde: AGORA } }), MAQUINAS, AGORA, AGIR)[0].botao.acao, 'review', 'medindo mantém');
});

test('Train viva (de fora ou da Mesa): sem ▶ em Staging e Production, e a linha diz quando ele volta', () => {
  const r = raia({ passos: [{ id: 't', passo: 'train', ambiente: 'staging', login: 'eu', maquina: 'vps-dev', desde: '2026-12-10T12:00:00Z' }] });
  r.leitura.grupos.publicarProd = [linha(1150)];
  const caixas = caixasDaRaia(r, MAQUINAS, AGORA, AGIR);
  assert.deepEqual([caixas[1].botao, caixas[3].botao], [null, null]);
  assert.equal(caixas[3].linha, 'validadas em Staging · o ▶ volta quando a Train de Staging acabar');
  const daMesa = raia({ passos: [], andamento: [nova({ tipo: 'train', caixa: 'production', changes: [{ change: 1150, pr: 1150 }], titulo: 'Train Production · BETA (1)', efeito: 'subindo para Production' })] });
  assert.equal(caixasDaRaia(daMesa, MAQUINAS, AGORA, AGIR)[1].botao, null);
  const divergente = raia({ passos: [], andamento: [nova({ tipo: 'train', caixa: 'production', estado: 'divergencia', changes: [{ change: 1150, pr: 1150 }] })] });
  assert.notEqual(caixasDaRaia(divergente, MAQUINAS, AGORA, AGIR)[1].botao, null, 'a Divergência não segura a esteira');
});

test('a Ação da Mesa na caixa: o selo no lugar do ▶, e o passo dela não volta como "fora da Mesa"', () => {
  const r = raia({
    passos: [{ id: 'p1', passo: 'review', pr: 1015, login: 'eu', maquina: 'mac', desde: new Date(AGORA - MIN).toISOString() }],
    rascunhos: [],
    andamento: [nova({ pr: 1015 })],
  });
  const [revisar] = caixasDaRaia(r, MAQUINAS, AGORA, AGIR);
  assert.equal(revisar.tipo, 'run');
  assert.deepEqual(revisar.selos, []);
  assert.equal(revisar.quem, null, 'o passo é da Mesa');
  assert.equal(revisar.estado.t, 'em revisão');
  assert.equal(revisar.botao, null, 'o selo fica no lugar do ▶');
});
test('gaveta com podeAgir: os botões de cada linha, a cabeça e a Ação aguardando, que se cancela', () => {
  const r = raia({
    andamento: [nova({ id: 'w', changes: [{ change: 1176, pr: 1175 }], change: 1176, pr: 1175, estado: 'aguardando', motivo: 'aguardando máquina livre', maquina: null, sessionId: null, situacao: null })],
    passos: [{ id: 'p9', passo: 'review', pr: 1163, login: 'batista', maquina: 'vps-dev', desde: new Date(AGORA - 12 * MIN).toISOString() }],
  });
  const g = gaveta(r, 'revisar', MAQUINAS, AGORA, AGIR);
  const [pronto, esperando, livre] = g.linhas;
  assert.deepEqual(livre.botoes, [{ t: '▶ review', acao: 'review', prs: [1016], classe: 'cheio', maquinas: ['mac', 'vps-dev'] }], 'um ▶ só; a máquina se escolhe na confirmação');
  assert.deepEqual(pronto.botoes.map((b) => b.t), ['Publicar review', 'Descartar']);
  assert.match(pronto.botoes[1].confirma, /Descartar o rascunho do review do #1163 no Mac/);
  assert.deepEqual([esperando.statusTipo, esperando.selo.t], ['acao', 'em revisão']);
  assert.deepEqual(esperando.botoes, [{ t: 'Cancelar', cancelar: 'w', classe: 'leve' }]);
  assert.deepEqual(pronto.botoes[1].acao, 'descartar_rascunho');
  assert.deepEqual(pronto.botoes[1].prs, [1164], 'o descarte da linha vai pela Change');
  assert.deepEqual(g.sobras[0].botoes.map((b) => [b.acao, b.prs]), [['descartar_rascunho', [525]]], 'o da sobra, pelo PR do rascunho');
  // Os "Descartar" repetem de linha em linha: para o leitor de tela, cada um diz de qual rascunho é.
  assert.deepEqual([pronto.botoes[1].nomeAcessivel, g.sobras[0].botoes[0].nomeAcessivel], ['Descartar o rascunho do #1163', 'Descartar o rascunho do #525']);
  assert.equal(g.cabeca, null, 'uma só livre: o ▶ fica na linha');
  const fora = gaveta(raia({ rascunhos: [] }), 'revisar', MAQUINAS, AGORA, AGIR).linhas[0];
  assert.equal(fora.status, 'em review por @batista · vps-dev · há 12 min');
  assert.deepEqual(fora.botoes.map((b) => [b.acao, b.alvo]), [['descartar_registro', 'p1']]);
  const todas = gaveta(raia({ passos: [], rascunhos: [] }), 'revisar', MAQUINAS, AGORA, AGIR);
  assert.deepEqual(todas.cabeca, {
    botao: { t: '▶ revisar 3', acao: 'review', prs: [1016, 1164, 1176], maquinas: ['mac', 'vps-dev'], classe: 'cheio' },
    nota: 'uma Ação por Change; a máquina se escolhe antes de abrir',
  });
});

test('gaveta de Staging com podeAgir: release, reexecutar nas follow_* (só com o token), conferir e publicar assim mesmo na Espera', () => {
  const r = raia({ passos: [] });
  r.leitura.grupos.publicarHml.push(linha(1190, { acao: 'follow_staging' }), linha(1192, { espera: espera('onebeatco/jaguar-plus', 1) }));
  assert.deepEqual(gaveta(r, 'staging', MAQUINAS, AGORA, AGIR).linhas.map((l) => l.botoes.map((b) => b.t)), [['▶ release'], []], 'sem o token do Woodpecker, nada');
  const g = gaveta(r, 'staging', MAQUINAS, AGORA, { ...AGIR, woodpecker: true });
  assert.deepEqual(g.linhas.map((l) => l.botoes.map((b) => b.t)), [['▶ release'], ['▶ reexecutar']]);
  const { confirma, ...bt } = g.linhas[1].botoes[0];
  assert.deepEqual(bt, { t: '▶ reexecutar', acao: 'reexecutar_pipeline', caixa: 'staging', prs: [1190], classe: 'aceso', titulo: 'Reexecutar o Pipeline do #1189?', botao: 'Reexecutar' });
  assert.match(confirma, /Woodpecker.*execução nova.*verde.*subida para Staging/);
  assert.deepEqual(g.espera[0].botoes.map((b) => [b.t, b.acao, b.classe]), [['▶ conferir a linha', 'conferir', 'aceso'], ['publicar assim mesmo', 'release', 'so-hover']]);
  assert.match(g.espera[0].botoes[1].confirma, /mesmo em Espera\? Ele espera jaguar-plus#3649\./);
  assert.deepEqual(g.conferirTodas, { t: '▶ conferir todas 2', acao: 'conferir_todas', caixa: 'staging', classe: 'aceso' });
  assert.deepEqual([g.cabeca.botao.t, g.cabeca.botao.classe, g.cabeca.nota], ['▶ Train (2)', 'cheio', 'sobe todas, uma por vez; a ordem espera o seu OK antes do primeiro merge']);
  const comTrain = raia({ passos: [{ id: 't', passo: 'train', ambiente: 'staging', login: 'eu', maquina: 'vps-dev', desde: '2026-12-10T12:00:00Z' }] });
  const gt = gaveta(comTrain, 'staging', MAQUINAS, AGORA, AGIR);
  assert.deepEqual(gt.linhas[0].botoes, [], 'a Train viva esconde o release');
  assert.deepEqual(gt.train.botoes.map((b) => [b.acao, b.alvo]), [['descartar_registro', 't']]);
  assert.equal(gt.cabeca, null);
  const fora = gaveta(raia({ passos: [], erro: { tipo: 'fora', texto: 'x' } }), 'revisar', MAQUINAS, AGORA, AGIR);
  assert.deepEqual(fora.linhas[0].botoes.map((b) => b.t), ['Descartar'], 'o Dev-flow fora: os descartes seguem, o resto some');
});

test('o ▶ review oferece só as máquinas com o clone do projeto: nem a VPS sem pasta, nem a pasta que falta no disco', () => {
  const tres = [...MAQUINAS, { id: 'vps-x', nome: 'VPS X' }];
  assert.deepEqual(maquinasDaRaia(raia(), tres).map((m) => m.id), ['mac', 'vps-dev']);
  assert.deepEqual(maquinasDaRaia(raia({ semClone: [{ maquina: 'vps-dev', caminho: null }] }), tres).map((m) => m.id), ['mac']);
  assert.deepEqual(maquinasDaRaia(raia({ clones: undefined }), tres).map((m) => m.id), ['mac', 'vps-dev', 'vps-x'], 'servidor velho: todas');
  const g = gaveta(raia({ passos: [], rascunhos: [], clones: ['mac'] }), 'revisar', tres, AGORA, AGIR);
  assert.deepEqual(g.linhas[0].botoes[0].maquinas, ['mac']);
});

test('abrindo: do clique à resposta do POST a Change sai das livres, a linha diz onde abre e a caixa conta', () => {
  const r = raia({ passos: [], rascunhos: [] });
  const abrindo = new Map([[chaveDeAbrindo('BETA', 1016), 'vps-dev']]);
  const g = gaveta(r, 'revisar', MAQUINAS, AGORA, { ...AGIR, abrindo });
  assert.deepEqual([g.linhas[0].pr, g.linhas[0].status, g.linhas[0].statusTipo, g.linhas[0].botoes, g.linhas[0].grupo],
    [1016, 'abrindo a sessão de review na vps-dev…', 'abrindo', [], 'anda']);
  const [revisar] = caixasDaRaia(r, MAQUINAS, AGORA, { ...AGIR, abrindo });
  assert.deepEqual(revisar.botao.prs, [1164, 1176]);
  assert.equal(revisar.linha, '1 abrindo…');
  const pelaEscolha = gaveta(r, 'revisar', MAQUINAS, AGORA, { ...AGIR, abrindo: new Map([[chaveDeAbrindo('BETA', 1016), null]]) });
  assert.equal(pelaEscolha.linhas[0].status, 'abrindo a sessão de review onde a Escolha sugerir…');
});

test('reviewDaChange: quem revisa agora, ou null quando ninguém', () => {
  const r = raia({ andamento: [nova()] });
  const [l1016, l1164, l1176] = r.leitura.grupos.revisar;
  assert.deepEqual(reviewDaChange(r, l1016, MAQUINAS), { tipo: 'acao', curto: 'em revisão', texto: 'em revisão no Mac' });
  assert.equal(reviewDaChange(r, l1164, MAQUINAS).tipo, 'wait');
  assert.equal(reviewDaChange(r, l1176, MAQUINAS).texto, 'em review por @batista na vps-dev');
  assert.equal(reviewDaChange(raia({ passos: [], rascunhos: [] }), l1016, MAQUINAS), null);
});

test('o review da Mesa pronto (Desvio 16): os motivos na linha e a decisão em um clique, que vai à sessão', () => {
  const rascunho = {
    pr: 1163, veredito: 'approved', achados: 1, maquina: 'mac', resumo: 'aprovado. Há 1 sugestão LOW.', relatorio: 'texto todo',
    motivos: [{ texto: 'a.ts:9 — decil nos Cards — LOW', bloqueia: false }], decidir: ['as colunas são da Ethos.'],
  };
  const pronto = (o) => raia({ rascunhos: [rascunho], andamento: [nova({ changes: [{ change: 1164, pr: 1163 }], change: 1164, pr: 1163, situacao: 'idle', ...o })] });
  const l = gaveta(pronto(), 'revisar', MAQUINAS, AGORA, AGIR).linhas.find((x) => x.pr === 1164);
  assert.equal(l.status, 'review pronto: aprovado · pela Mesa · Mac · esperando a sua decisão');
  assert.equal(l.statusTipo, 'wait');
  assert.deepEqual(l.rascunho, {
    aprovado: true, veredito: 'aprovado', resumo: 'Há 1 sugestão LOW.', motivos: rascunho.motivos, decidir: rascunho.decidir, relatorio: 'texto todo',
  });
  assert.deepEqual(l.botoes.map((b) => [b.t, b.decisao ?? b.href, b.pr ?? null]), [
    ['Publicar aprovado', 'publicar', 1164], ['Pedir mudanças', 'trocar', 1164], ['Descartar', 'descartar', 1164], ['Abrir a sessão', '#sessao=s1', null],
  ]);
  assert.equal(l.botoes[0].titulo, 'Publicar o review do #1163?');
  assert.deepEqual(gaveta(pronto(), 'revisar', MAQUINAS, AGORA).linhas.find((x) => x.pr === 1164).botoes.map((b) => b.t), ['Abrir a sessão'], 'sem podeAgir, só abrir');
  const mudancas = gaveta(raia({ rascunhos: [{ ...rascunho, veredito: 'review', resumo: 'review (1 achado MEDIUM)' }], andamento: [nova({ changes: [{ change: 1164, pr: 1163 }], change: 1164, pr: 1163, situacao: 'waiting' })] }), 'revisar', MAQUINAS, AGORA, AGIR)
    .linhas.find((x) => x.pr === 1164);
  assert.deepEqual([mudancas.rascunho.resumo, mudancas.botoes[0].t, mudancas.botoes[1].t], ['1 achado MEDIUM', 'Publicar pedindo mudanças', 'Aprovar']);
  const publicando = gaveta(pronto({ situacao: 'working' }), 'revisar', MAQUINAS, AGORA, AGIR).linhas.find((x) => x.pr === 1164);
  assert.deepEqual([publicando.status, publicando.statusTipo, publicando.selo.t], ['Review #1163 · BETA · Mac', 'acao', 'em revisão'], 'trabalhando: o selo, sem botões de decisão');
  assert.equal(reviewDaChange(pronto(), pronto().leitura.grupos.revisar[1], MAQUINAS).texto, 'review pronto pela Mesa no Mac · esperando a sua decisão');
  assert.equal(leituraDoRascunho({ veredito: 'review', achados: 2 }).resumo, '2 achados', 'sem relatório, o número de achados');
});

test('botoesDaPergunta: uma pergunta de escolha única vira um botão por opção; as outras formas ficam para a sessão', () => {
  const pergunta = {
    id: 'q1',
    questions: [{ question: 'Posso mergear o #170 em master?', header: 'Merge', kind: 'choice', multiSelect: false, options: [{ label: 'Sim, mergear o #170', description: 'merge em produção' }, { label: 'Não, parar aqui', description: '' }] }],
  };
  const botoes = botoesDaPergunta(pergunta);
  assert.deepEqual(botoes.map((b) => [b.t, b.classe]), [['Sim, mergear o #170', 'cheio'], ['Não, parar aqui', 'leve']]);
  assert.deepEqual(botoes[0].responder, { id: 'q1', pergunta: 'Posso mergear o #170 em master?', opcao: 'Sim, mergear o #170' });
  assert.match(botoes[0].confirma, /merge em produção/);
  const varias = { id: 'q2', questions: [{ ...pergunta.questions[0], multiSelect: true }] };
  assert.deepEqual(botoesDaPergunta(varias), [], 'várias escolhas: responde na sessão');
  assert.deepEqual(botoesDaPergunta(null), []);
});
const noPlano = (prod, extra = {}) => ({ prod, hml: prod - 1, titulo: `PR ${prod}`, autor: 'igor', state: '5', desde: null, migracao: false, encosta: false, espera: false, ...extra });
const FALHOU = { execucoes: [{ workflow: 'staging-frontend', status: 'completed', conclusao: 'failure', url: 'https://ci/p/17' }], avisos: [] };

test('Por vez na Staging com o plano: a ordem da Train, o Pipeline que falhou é a sua vez e o porquê vai no ▶ Train', () => {
  const r = raia({ passos: [] });
  r.leitura.grupos.publicarHml.push(linha(1190, { acao: 'follow_staging' }), linha(1192), linha(1193, { em_preparo: true }));
  const plano = {
    emCurso: [noPlano(1190, { state: '5c', pipeline: FALHOU })],
    ordem: [noPlano(1192), noPlano(1185, { encosta: true })], espera: [noPlano(1170, { espera: true })], motivo: null,
  };
  const g = gaveta(r, 'staging', MAQUINAS, AGORA, { ...AGIR, plano, woodpecker: true });
  assert.deepEqual(g.grupos.map((x) => [x.id, x.linhas.map((l) => l.pr)]), [['vez', [1190]], ['anda', []], ['livre', [1192, 1185]], ['nao', [1193]]]);
  const presa = g.grupos[0].linhas[0];
  assert.equal(presa.status, 'merge feito · o Pipeline de Staging falhou: staging-frontend');
  assert.deepEqual(presa.workflows, [{ nome: 'staging-frontend', url: 'https://ci/p/17', estado: 'falhou' }]);
  assert.deepEqual(presa.botoes.map((b) => b.t), ['Abrir no Woodpecker', '▶ reexecutar']);
  // Rodando, não há o que reexecutar (nem o link do que falhou).
  const rodando = { execucoes: [{ ...FALHOU.execucoes[0], status: 'in_progress', conclusao: null }], avisos: [] };
  const andando = gaveta(r, 'staging', MAQUINAS, AGORA, { ...AGIR, woodpecker: true, plano: { ...plano, emCurso: [noPlano(1190, { state: '5c', pipeline: rodando })] } });
  assert.deepEqual(andando.grupos.flatMap((x) => x.linhas).find((l) => l.pr === 1190).botoes, []);
  assert.match(g.grupos[2].linhas[1].sub, /por último na Train: mexe nos arquivos de outra$/);
  assert.equal(g.grupos[2].nota, 'na ordem da Train');
  assert.equal(g.grupos[3].linhas[0].status, 'PR em rascunho no GitHub: o autor ainda não liberou');
  assert.deepEqual(g.resumo.map((x) => x.n), [1, 0, 2, 2], 'a Espera conta em "ainda não dá"');
  assert.match(g.porqueDaTrain, /^Nada da ordem sobe enquanto o #1190 não terminar o Pipeline: o staging-frontend de Staging falhou\./);
  assert.equal(g.esteira, null, 'sem Train viva, sem Esteira');
});

test('o Pipeline cancelado não é falha; só é a sua vez se, relido, nada publicou depois', () => {
  const CORTADO = { execucoes: [{ workflow: 'staging-frontend', status: 'completed', conclusao: 'cancelled', url: 'https://ci/p/17' }], avisos: [] };
  const ver = (relido) => esteiraDaTrain({ emCurso: [noPlano(1071, { pipeline: CORTADO, relido })], ordem: [noPlano(1072)], espera: [], motivo: null }, 'staging');
  const conferindo = ver(false);
  assert.deepEqual([conferindo.passos[0].estado, conferindo.passos[0].botoes, conferindo.passos[0].workflows[0].estado], ['agora', [], 'cancelado']);
  assert.equal(conferindo.passos[0].texto, 'merge feito · o Pipeline de Staging foi cancelado; conferindo se outro publicou');
  assert.equal(conferindo.porque, null);
  const orfao = ver(true);
  assert.deepEqual([orfao.passos[0].estado, orfao.passos[0].botoes[0].href, orfao.passos[0].botoes[0].t], ['falhou', 'https://ci/p/17', 'Ver a execução cancelada']);
  assert.equal(orfao.passos[0].texto, 'merge feito · o Pipeline de Staging foi cancelado, e nada publicou depois');
  assert.match(orfao.porque, /^Nada da ordem sobe enquanto o #1071 não for publicado.*rode o Pipeline na branch de Staging\.$/);
});

test('a Esteira com a Train viva: as que subiram, a em curso com cada workflow, a fila e as de fora; e quando ela começou', () => {
  const comTrain = raia({ passos: [{ id: 't', passo: 'train', ambiente: 'staging', login: 'eu', maquina: 'vps-dev', desde: '2026-12-10T12:00:00Z' }] });
  assert.equal(inicioDaTrain(comTrain, 'staging'), Date.parse('2026-12-10T12:00:00Z'));
  assert.equal(inicioDaTrain(comTrain, 'revisar'), null);
  const pelaMesa = raia({ passos: [], andamento: [nova({ tipo: 'train', caixa: 'staging', pedidaEm: 5 })] });
  assert.equal(inicioDaTrain(pelaMesa, 'staging'), 5);
  const rodando = { execucoes: [{ workflow: 'staging-api', status: 'completed', conclusao: 'success' }, { workflow: 'staging-frontend', status: 'in_progress', conclusao: null }], avisos: [] };
  const plano = {
    subiram: [noPlano(825)], emCurso: [noPlano(1187, { pipeline: rodando })], ordem: [noPlano(912)], espera: [noPlano(1170)], motivo: null,
  };
  const g = gaveta(comTrain, 'staging', MAQUINAS, AGORA, { ...AGIR, plano });
  assert.deepEqual(g.esteira.progresso, { feitas: 1, total: 3, texto: '1 de 3 subiram · 2 faltam · 1 fora, em Espera' });
  assert.deepEqual(g.esteira.passos.map((p) => [p.pr, p.estado, p.texto]), [
    [825, 'feito', 'subiu · saiu da Train'], [1187, 'agora', 'merge feito · Pipeline de Staging rodando'], [912, 'fila', 'na fila'],
  ]);
  assert.deepEqual(g.esteira.passos[1].workflows.map((w) => [w.nome, w.estado]), [['staging-api', 'ok'], ['staging-frontend', 'rodando']]);
  assert.equal(g.esteira.porque, null);
  assert.equal(g.porqueDaTrain, null);
  const presa = esteiraDaTrain({ emCurso: [noPlano(1071, { pipeline: FALHOU })], ordem: [], espera: [], motivo: null }, 'production');
  assert.deepEqual([presa.passos[0].estado, presa.passos[0].botoes[0].href, presa.progresso.texto], ['falhou', 'https://ci/p/17', '0 de 1 subiram · 1 falta']);
});

test('a Train da Mesa: em segundo plano anda com o selo; parada com a pergunta do OK, é sua vez com uma resposta por botão', () => {
  const questions = [{ question: 'Subo as 2?', kind: 'choice', multiSelect: false, options: [{ label: 'Subir' }, { label: 'Parar' }] }];
  const train = (o) => nova({ tipo: 'train', caixa: 'staging', changes: [{ change: 1172, pr: 1171 }], change: 1172, pr: 1171, titulo: 'Train Staging · BETA (1)', efeito: 'subindo para Staging', situacao: 'idle', ...o });
  const fundo = raia({ rascunhos: [], andamento: [train({ emFundo: true, pergunta: { id: 'p1', questions } })] });
  fundo.leitura.grupos.publicarHml = [linha(1172)];
  assert.equal(suaVez([fundo]), 0);
  assert.equal(pilulaDaVez([fundo]), null);
  const l = gaveta(fundo, 'staging', MAQUINAS, AGORA, AGIR).linhas[0];
  assert.deepEqual([l.statusTipo, l.selo.t], ['acao', 'subindo para Staging']);
  const parada = raia({ rascunhos: [], andamento: [train({ pergunta: { id: 'p1', questions } })] });
  parada.leitura.grupos.publicarHml = [linha(1172)];
  assert.equal(suaVez([parada]), 1);
  const p = gaveta(parada, 'staging', MAQUINAS, AGORA, AGIR).linhas[0];
  assert.deepEqual([p.statusTipo, p.grupo, p.pergunta.curto, p.botoes.map((b) => b.t)], ['wait', 'vez', 'Subo as 2?', ['Subir', 'Parar', 'Outra resposta']]);
});

test('o publicar assim mesmo pede a nota; a Ação de conferir aparece com o selo na Espera e tira o conferir todas', () => {
  const r = raia({ rascunhos: [] });
  r.leitura.grupos.publicarHml = [linha(1172), linha(1170, { espera: { em_espera: true } }), linha(1168, { espera: { em_espera: true } })];
  const g = gaveta(r, 'staging', MAQUINAS, AGORA, AGIR);
  const assim = g.espera[0].botoes.find((b) => b.t === 'publicar assim mesmo');
  assert.deepEqual([assim.acao, assim.nota, assim.botao], ['release', true, 'Publicar']);
  assert.notEqual(g.conferirTodas, null);
  r.andamento = [nova({ tipo: 'conferir', caixa: 'staging', changes: [{ change: 1170, pr: 1170 }], change: 1170, pr: 1170, titulo: 'Conferir a Espera #1170 · BETA', efeito: 'conferindo a linha' })];
  const com = gaveta(r, 'staging', MAQUINAS, AGORA, AGIR);
  assert.deepEqual([com.espera[0].statusTipo, com.espera[0].selo.t], ['acao', 'conferindo a linha']);
  assert.equal(com.conferirTodas, null);
});

test('a publicação de uma Change pela Mesa anda a Esteira: o cartão dela vira a cabeça, não "de fora da Mesa"', () => {
  // O passo da Train que a Ação abriu não aparece de novo como "de fora da Mesa".
  const r = raia({ passos: [{ id: 't', passo: 'train', ambiente: 'staging', login: 'eu', maquina: 'mac', desde: '2026-12-10T12:00:00Z' }], rascunhos: [],
    andamento: [nova({ tipo: 'release', caixa: 'staging', changes: [{ change: 678, pr: 677 }], change: 678, pr: 677, titulo: 'Publicar #677 em HML · BETA', efeito: 'subindo para Staging' })] });
  const plano = { emCurso: [{ prod: 678, hml: 677, titulo: 'PR 678', autor: 'batista', state: '5c', desde: null, migracao: false, encosta: false, espera: false }], ordem: [], espera: [], motivo: null };
  const g = gaveta(r, 'staging', MAQUINAS, AGORA, { ...AGIR, plano });
  assert.deepEqual(g.esteira.passos.map((p) => p.pr), [678]);
  assert.equal(g.train, null);
  assert.equal(g.daEsteira.titulo, 'Publicar #677 em HML · BETA');
  assert.deepEqual([g.daEsteira.statusTipo, g.daEsteira.selo.t], ['acao', 'subindo para Staging']);
  assert.equal(gaveta(r, 'staging', MAQUINAS, AGORA, AGIR).daEsteira, null, 'sem plano, sem Esteira: o cartão fica na linha');
});

test('o selo da Ação: o Efeito esperado em texto, a cor pelo estado, ⚠ na Divergência e os pontos de quem confirma', () => {
  assert.deepEqual(seloDaAcao(nova()), { t: 'em revisão', estado: 'executando', rotulo: 'Executando', alerta: false, pontos: false });
  assert.deepEqual(seloDaAcao(nova({ estado: 'confirmando' })), { t: 'em revisão', estado: 'confirmando', rotulo: 'Confirmando', alerta: false, pontos: true });
  assert.deepEqual(seloDaAcao(nova({ estado: 'divergencia' })), { t: 'Divergência', estado: 'divergencia', rotulo: 'Divergência', alerta: true, pontos: false });
});

test('a caixa com Ação mostra o selo no lugar do ▶, e a Change da Ação sai do ▶ e da linha "fora da Mesa"', () => {
  const r = raia({ andamento: [nova({ id: 'n2', pedidaEm: AGORA - MIN }), nova({ id: 'n3', estado: 'confirmando', change: 1164, pr: 1163, changes: [{ change: 1164, pr: 1163 }] })] });
  const revisar = caixasDaRaia(r, MAQUINAS, AGORA, AGIR).find((c) => c.id === 'revisar');
  assert.equal(revisar.botao, null);
  assert.deepEqual([revisar.estado.t, revisar.estado.estado, revisar.estado.href], ['em revisão · mais 1', 'executando', rotaDaMesa(r.id, 'revisar')]);
  const l = gaveta(r, 'revisar', MAQUINAS, AGORA, AGIR).linhas.find((x) => x.pr === 1016);
  assert.deepEqual([l.statusTipo, l.selo.t, l.botoes.map((b) => b.href)], ['acao', 'em revisão', ['#sessao=s1']]);
});

test('o Andamento: Divergência primeiro, a mais antiga antes, com quem pediu, há quanto tempo e aonde leva', () => {
  const hora = (ms) => new Date(ms).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const linhas = andamento([raia({ passos: [], andamento: [
    nova({ id: 'exe', pedidaEm: AGORA - 30_000 }),
    nova({ id: 'div', estado: 'divergencia', motivo: 'o Dev-flow recusou: sem rascunho', quem: 'celular', pedidaEm: AGORA - 5 * MIN }),
    nova({ id: 'con', estado: 'confirmando', quem: 'auto', changes: [{ change: 1 }, { change: 2 }, { change: 3 }], pedidaEm: AGORA - 2 * MIN }),
  ] })], MAQUINAS, AGORA);
  assert.deepEqual(linhas.map((l) => [l.id, l.selo.t, l.frase]), [
    ['div', 'Divergência', 'o Dev-flow recusou: sem rascunho'], ['exe', 'Executando', 'em revisão no Mac · Opus'], ['con', 'Confirmando', 'em revisão; esperando o Dev-flow'],
  ]);
  assert.deepEqual(linhas.map((l) => l.quem), [`você · celular · ${hora(AGORA - 5 * MIN)}`, `você · Mac · ${hora(AGORA - 30_000)}`, `automática, pedida às ${hora(AGORA - 2 * MIN)}`]);
  assert.deepEqual([linhas[1].tempo, linhas[1].changes, linhas[2].changes], ['há 30 s', 'feat: mínimo em valor', '#1, #2 e mais 1']);
  assert.equal(linhas[0].href, rotaDaAcao(raia().id, 'div'), 'a Divergência abre a Ação');
  assert.equal(linhas[1].href, rotaDaMesa(raia().id, 'revisar'));
});

test('o movimento de fora: a Sessão de passo viva sem Ação nossa entra por último no Andamento e tira o ▶ da Change', () => {
  const hora = (ms) => new Date(ms).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const desde = AGORA - 54 * MIN;
  const train = { id: 't', passo: 'train', pr: null, ambiente: 'staging', login: 'igor', maquina: 'mac', desde: new Date(desde).toISOString() };
  const nossa = { id: 'p2', passo: 'review', pr: 1015, login: 'eu', maquina: 'mac', desde: new Date(AGORA - MIN).toISOString() };
  const r = raia({ passos: [...raia().passos, train, nossa], andamento: [nova()] });
  assert.deepEqual(movimentosDeFora(r).map((p) => p.id), ['p1', 't'], 'o review #1015 é da Ação nossa (mesma chave e máquina)');
  assert.deepEqual(movimentosDeFora(raia({ passos: [{ ...nossa, maquina: 'vps-dev' }], andamento: [nova()] })).map((p) => p.id), ['p2'], 'outra máquina é de fora');

  for (const estado of ['aguardando', 'divergencia']) {
    assert.deepEqual(movimentosDeFora(raia({ passos: [nossa], andamento: [nova({ estado })] })).map((p) => p.id), ['p2'], `a ${estado} não tem sessão viva`);
  }
  const linhas = andamento([r], MAQUINAS, AGORA);
  assert.deepEqual(linhas.map((l) => [l.selo.t, Boolean(l.fora)]), [['Executando', false], ['De fora', true], ['De fora', true]], 'os de fora por último');
  assert.equal(resumoDasLinhas(linhas), '1 Ação · 2 de fora', 'o Movimento de fora não é uma Ação');
  assert.equal(resumoDasLinhas(linhas.slice(1)), '2 de fora');
  const [, review, deFora] = linhas;
  assert.deepEqual([review.titulo, review.changes, review.frase], ['Review #1175 · BETA', '#1176', 'aberta fora da Mesa por @batista na vps-dev; o ▶ volta quando ela terminar']);
  assert.deepEqual([deFora.titulo, deFora.quem, deFora.tempo.replace(/\s/g, ' '), deFora.href], ['Train Staging · BETA', `movimento de fora · ${hora(desde)}`, 'há 54 min', rotaDaMesa('BETA', 'staging')]);
  assert.equal(review.href, rotaDaMesa('BETA', 'revisar'));

  const [revisar, staging, , production] = caixasDaRaia(r, MAQUINAS, AGORA, AGIR);
  assert.equal(revisar.botao, null, 'a 1016 tem a Ação, a 1164 o rascunho e a 1176 o review de fora');
  assert.deepEqual([staging.botao, production.botao], [null, null], 'a Train de fora segura a esteira');
  const l1176 = gaveta(r, 'revisar', MAQUINAS, AGORA, AGIR).linhas.find((x) => x.pr === 1176);
  assert.ok(!l1176.botoes.some((b) => b.acao === 'review'));
  assert.ok(!gaveta(r, 'staging', MAQUINAS, AGORA, AGIR).linhas.some((x) => x.botoes.some((b) => b.acao === 'release')));
});

test('a Divergência: a pílula ⚠ N leva à mais antiga; o selo da caixa, da linha e do Andamento abrem a Ação', () => {
  assert.equal(pilulaDaDivergencia([raia({ andamento: [nova()] })]), null);
  const r = raia({ andamento: [
    nova({ id: 'd2', estado: 'divergencia', pedidaEm: AGORA - MIN }), nova({ id: 'd1', estado: 'divergencia', change: 1164, changes: [{ change: 1164, pr: 1163 }], pedidaEm: AGORA - 9 * MIN }),
  ] });
  assert.deepEqual(pilulaDaDivergencia([raia(), r]), { n: 2, rotulo: '2 Ações em Divergência', href: rotaDaAcao('BETA', 'd1') });
  assert.equal(caixasDaRaia(r, MAQUINAS, AGORA, AGIR).find((c) => c.id === 'revisar').estado.href, rotaDaAcao('BETA', 'd1'));
  assert.equal(gaveta(r, 'revisar', MAQUINAS, AGORA, AGIR).linhas.find((x) => x.pr === 1016).selo.href, rotaDaAcao('BETA', 'd2'));
  assert.equal(andamento([r], MAQUINAS, AGORA)[0].href, rotaDaAcao('BETA', 'd1'));
  assert.equal(andamento([raia({ andamento: [nova()] })], MAQUINAS, AGORA)[0].href, rotaDaMesa('BETA', 'revisar'), 'a ativa abre a gaveta da caixa');
});

test('a Ação aberta: esperado × o que o Dev-flow mostra, quem, quando, como, por quê, contexto, histórico e as saídas', () => {
  const hora = (ms) => new Date(ms).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const a = nova({
    estado: 'divergencia', motivo: 'a sessão acabou sem rascunho do review', raia: 'BETA', esperado: '#1016 com o review pronto', mostra: 'a sessão acabou sem rascunho do review',
    lidaEm: AGORA - 40_000, comando: '/jp:pr-review 1015 --session', porQue: null, contexto: { prod: 1016, review: 1015, titulo: 'feat: mínimo em valor', autor: 'ana' },
    refeitaDe: 'n0', refeitaPor: null,
    historico: [{ em: AGORA - 12 * MIN, de: null, para: 'registrada', porQue: 'pedida por você no Mac' }, { em: AGORA - MIN, de: 'executando', para: 'divergencia', porQue: 'sem rascunho' }],
  });
  const v = acaoAberta(a, MAQUINAS, AGORA);
  assert.deepEqual([v.titulo, v.selo.t, v.frase, v.esperado, v.mostra, v.lido], [
    'Review #1163 · BETA', 'Divergência', 'a sessão acabou sem rascunho do review', '#1016 com o review pronto', 'a sessão acabou sem rascunho do review',
    `lido às ${hora(AGORA - 40_000)} · há 40 s`,
  ]);
  assert.deepEqual(v.ficha.map((f) => f.rotulo), ['Quem', 'Quando', 'Como', 'Contexto']);
  assert.deepEqual(v.ficha.map((f) => f.texto), ['você, pelo Mac', `hoje, ${hora(AGORA - 12 * MIN)}`, 'no Mac · Opus', '#1016 feat: mínimo em valor · @ana, em Revisar']);
  assert.equal(v.ficha[2].comando, '/jp:pr-review 1015 --session');
  assert.equal(v.ficha[2].sessao, '#sessao=s1');
  assert.deepEqual(v.historico.map((h) => [h.estado, h.rotulo, h.porQue]), [['registrada', 'Registrada', 'pedida por você no Mac'], ['divergencia', 'Divergência', 'sem rascunho']]);
  assert.deepEqual([v.saidas, v.refeitaDe, v.refeitaPor], [true, rotaDaAcao('BETA', 'n0'), null]);
  // A Divergência pode ser investigada; a Investigação aberta muda só a dica (o Investigar volta a ela).
  assert.deepEqual(v.investigar, { aberta: false, dica: 'Uma sessão no Mac lê o histórico e o log desta Ação e diz a causa. A saída continua sendo sua.' });
  assert.deepEqual(acaoAberta({ ...a, investigacao: 's9' }, MAQUINAS, AGORA).investigar, { aberta: true, dica: 'A Investigação está aberta: Investigar volta para a sessão dela.' });
  const resolvida = acaoAberta({ ...a, estado: 'resolvida', nota: 'subi à mão', refeitaPor: 'n9', lidaEm: null }, MAQUINAS, AGORA);
  assert.deepEqual([resolvida.saidas, resolvida.nota, resolvida.refeitaPor, resolvida.lido], [false, 'subi à mão', rotaDaAcao('BETA', 'n9'), null]);
  assert.equal(resolvida.selo.t, 'Resolvida');
  assert.equal(resolvida.investigar, null, 'só a Divergência se investiga');
});

test('a Divergência recomenda a saída pelo motivo: perdeu o contato, recusou, falta confirmar, sem rascunho', () => {
  const div = (motivo, porQue = motivo) => nova({ estado: 'divergencia', motivo, historico: [{ em: AGORA, de: 'executando', para: 'divergencia', porQue }] });
  const saida = (a) => saidaRecomendada(a).saida;
  assert.equal(saida(div('parou de dar sinal há 20 min: sessão parada')), null, 'perdeu o contato: conferir antes de escolher');
  assert.equal(saida(div('a máquina da Ação sumiu')), null);
  assert.equal(saida(div('a sessão foi encerrada enquanto a máquina não respondia')), null);
  assert.match(saidaRecomendada(div('a máquina da Ação sumiu')).texto, /Confira na conversa ou no Dev-flow: se terminou, dê por resolvida/);
  assert.equal(saida(div('o Dev-flow recusou: a Change não está aprovada')), 'refazer');
  assert.match(saidaRecomendada(div('o Dev-flow recusou: x')).texto, /Corrija a causa acima e tente de novo/);
  assert.equal(saida(div('30 min sem o Dev-flow confirmar: #1185 sem confirmação')), null, 'o prazo venceu: ver o que falta');
  assert.equal(saida(div('a execução #12 do Pipeline falhou: build', 'a leitura contradiz: a execução #12 do Pipeline falhou: build')), null, 'a leitura contradiz, pelo histórico');
  assert.match(saidaRecomendada(div('30 min sem o Dev-flow confirmar')).texto, /Veja no Dev-flow o que falta/);
  assert.equal(saida(div('a sessão acabou sem rascunho do review')), 'refazer');
  assert.equal(saida(div('não abriu: sem máquina')), 'refazer', 'nada indica trabalho feito');
});

test('a Divergência com o Efeito já visto: o rascunho do review pronto e a Train que subiu tiram o "Tentar de novo" do principal', () => {
  // O Review #1277 de 14/12: o rascunho ficou pronto, a conexão caiu e o Mac dormiu.
  const review = nova({ estado: 'divergencia', changes: [{ change: 1164, pr: 1163 }], motivo: 'a máquina da Ação sumiu' });
  const r = raia();
  assert.deepEqual(efeitoVisto(review, r), { texto: 'o rascunho do review do #1164 está pronto: aprovado, 1 achado', review: 1164 });
  const g = acaoAberta(review, MAQUINAS, AGORA, r).guia;
  assert.equal(g.saida, 'resolver');
  assert.equal(g.efeito, 'o rascunho do review do #1164 está pronto: aprovado, 1 achado');
  assert.match(g.texto, /a linha do #1164 em Revisar volta a mostrar o rascunho pronto, com ▶ Publicar review/);
  assert.equal(acaoAberta(review, MAQUINAS, AGORA, raia({ rascunhos: [] })).guia.saida, null, 'sem rascunho, o contato perdido pede conferir');
  assert.equal(acaoAberta(review, MAQUINAS, AGORA).guia.efeito, undefined, 'sem a raia, nada visto');
  assert.equal(acaoAberta({ ...review, estado: 'resolvida' }, MAQUINAS, AGORA, r).guia, null);

  // A Train de Staging: #1172 saiu da caixa numa leitura depois do pedido; #1185 segue lá.
  const train = (changes, motivo = 'o Dev-flow recusou: merge travado') => nova({ tipo: 'train', caixa: 'staging', estado: 'divergencia', changes, motivo, pedidaEm: AGORA - 12 * MIN });
  const parte = saidaRecomendada(train([{ change: 1172, pr: 1171 }, { change: 1185, pr: 1184 }]), efeitoVisto(train([{ change: 1172, pr: 1171 }, { change: 1185, pr: 1184 }]), r));
  assert.deepEqual([parte.efeito, parte.saida], ['#1172 já subiu para Staging; #1185 ainda não', null], 'parte subiu: tentar de novo deixa de ser o principal');
  const semMotivo = train([{ change: 1172, pr: 1171 }, { change: 1185, pr: 1184 }], 'não abriu: sem máquina');
  const guiaSemMotivo = saidaRecomendada(semMotivo, efeitoVisto(semMotivo, r));
  assert.match(guiaSemMotivo.texto, /Veja no Dev-flow o que falta/, 'parte subiu: o texto não diz que nada indica trabalho feito');
  assert.equal(guiaSemMotivo.saida, null);
  const toda = train([{ change: 1172, pr: 1171 }, { change: 1173, pr: 1172 }], 'parou de dar sinal há 20 min');
  assert.deepEqual(efeitoVisto(toda, r), { texto: '#1172 e #1173 já subiram para Staging', completo: true });
  assert.equal(saidaRecomendada(toda, efeitoVisto(toda, r)).saida, 'resolver');
  assert.equal(efeitoVisto({ ...toda, pedidaEm: AGORA }, r), null, 'a leitura de antes do pedido não conta');
});

test('a recomendação da Investigação manda na saída do cartão: resolver com a nota, refazer com o porquê, inconclusiva sem saída', () => {
  // O motivo sozinho recomendaria tentar de novo (sem rascunho); a Investigação viu outra coisa e vence.
  const div = (recomendacao) => nova({ estado: 'divergencia', motivo: 'a sessão acabou sem rascunho do review', recomendacao });
  const rec = { id: 3, em: AGORA, origem: 'painel', causa: 'o Mac dormiu às 09:50', porque: 'o rascunho de 09:45 existe', nota: null, falta: null };
  const resolver = acaoAberta(div({ ...rec, saida: 'resolver', nota: 'o review foi salvo; o painel dormiu' }), MAQUINAS, AGORA).guia;
  assert.equal(resolver.saida, 'resolver');
  assert.deepEqual(resolver.investigacao, {
    id: 3, rotulo: 'Causa', causa: 'o Mac dormiu às 09:50', origem: 'Origem: o painel', detalhe: 'o rascunho de 09:45 existe', nota: 'o review foi salvo; o painel dormiu',
  });
  assert.match(resolver.texto, /dar por resolvida/);
  assert.match(resolver.texto, /nota/);

  const refazer = acaoAberta(div({ ...rec, saida: 'refazer', origem: 'maquina', causa: 'a vps-dev reiniciou' }), MAQUINAS, AGORA).guia;
  assert.equal(refazer.saida, 'refazer');
  assert.deepEqual([refazer.investigacao.causa, refazer.investigacao.origem, refazer.investigacao.detalhe, refazer.investigacao.nota], [
    'a vps-dev reiniciou', 'Origem: a máquina', 'o rascunho de 09:45 existe', null,
  ]);

  const inconclusiva = acaoAberta(div({ ...rec, saida: 'inconclusiva', origem: 'devflow', falta: 'o transcript da vps-dev, que não respondeu' }), MAQUINAS, AGORA).guia;
  assert.equal(inconclusiva.saida, null, 'nenhum botão principal');
  assert.deepEqual([inconclusiva.investigacao.rotulo, inconclusiva.investigacao.origem, inconclusiva.investigacao.detalhe], [
    'Causa provável', 'Origem: o Dev-flow', 'Faltou ver: o transcript da vps-dev, que não respondeu',
  ]);

  assert.equal(acaoAberta(div(null), MAQUINAS, AGORA).guia.investigacao, undefined, 'sem recomendação, o guia de sempre');
  assert.equal(acaoAberta(div(null), MAQUINAS, AGORA).guia.saida, 'refazer');
  assert.equal(acaoAberta({ ...div({ ...rec, saida: 'resolver', nota: 'x' }), estado: 'resolvida' }, MAQUINAS, AGORA).guia, null, 'fora da Divergência, nada');
});

test('a nota da Investigação entra no campo sem apagar o que o dono escreveu; a recomendação nova sem nota limpa a antiga', () => {
  assert.equal(notaDoCampo('', '', 'publicado'), 'publicado', 'campo vazio: a nota dela');
  assert.equal(notaDoCampo('publicado', 'publicado', 'o Mac dormiu'), 'o Mac dormiu', 'a nota dela, intocada: segue a nova');
  assert.equal(notaDoCampo('publiquei à mão', 'publicado', 'o Mac dormiu'), 'publiquei à mão', 'o que o dono escreveu fica');
  assert.equal(notaDoCampo('publicado', 'publicado', null), '', 'a nova recomendação (refazer) não deixa a nota velha para o resolver');
  assert.equal(notaDoCampo('minha nota', '', null), 'minha nota');
});

test('Validação (#124, Web-Mesa-Acao-Estados): Reprovar e Validar na linha; Reprovar pede o motivo; a coluna diz "validar ou reprovar"', () => {
  assert.equal(CAIXAS.find((c) => c.id === 'validacao').coluna, 'validar ou reprovar');
  const [l] = gaveta(raia(), 'validacao', MAQUINAS, AGORA, AGIR).linhas;
  assert.deepEqual(l.botoes.map((b) => [b.t, b.acao, b.caixa, b.prs, b.classe]), [
    ['Reprovar', 'reprovar', 'validacao', [1120], 'leve'],
    ['Validar', 'validar', 'validacao', [1120], 'cheio'],
  ]);
  const [reprovar, validar] = l.botoes;
  assert.deepEqual([reprovar.botao, reprovar.manter], ['Reprovar #1120', 'Manter']);
  assert.deepEqual(reprovar.nota, { rotulo: 'Por que reprova?', dica: 'O motivo volta para o autor.', exemplo: 'Ex.: o rateio ainda zera a loja 12 com estoque mínimo', vazia: 'escreva o motivo' });
  assert.deepEqual([validar.botao, validar.manter], ['Validar #1120', 'Manter']);
  assert.match(validar.confirma, /Grava a Validação do #1120 no Dev-flow/);
  assert.deepEqual(gaveta(raia(), 'validacao', MAQUINAS, AGORA).linhas[0].botoes, [], 'sem poder agir, nada');
  const pedida = raia({ andamento: [nova({ tipo: 'reprovar', caixa: 'validacao', changes: [{ change: 1120, pr: 1120 }], change: 1120, pr: 1120, efeito: 'reprovada', estado: 'confirmando' })] });
  const [comAcao] = gaveta(pedida, 'validacao', MAQUINAS, AGORA, AGIR).linhas;
  assert.equal(comAcao.selo.t, 'reprovada', 'o selo no lugar dos botões');
  assert.deepEqual(comAcao.botoes.filter((b) => b.acao === 'validar' || b.acao === 'reprovar'), []);
});

test('pipelineDaVista: sem token, status e link de cada workflow; com token, os passos e o log', () => {
  const execucoes = [{ workflow: 'staging-web', status: 'completed', conclusao: 'failure', url: 'https://ci.x/repos/5/pipeline/17/1' }];
  const sem = pipelineDaVista({ configurado: false, prs: [{ pr: 1070, execucoes, detalhe: null }] });
  assert.deepEqual(sem, [{ pr: 1070, link: 'https://ci.x/repos/5/pipeline/17/1', erro: null, log: null, botao: null, passos: [{ nome: 'staging-web', estado: 'falhou', tempo: '' }] }]);
  const detalhe = {
    workflows: [{ nome: 'staging-web', situacao: 'falhou', passos: [
      { id: 1, nome: 'clone', situacao: 'ok', duracao: 8 }, { id: 2, nome: 'build', situacao: 'ok', duracao: 180 },
      { id: 3, nome: 'push-image', situacao: 'falhou', duracao: 12 }, { id: 4, nome: 'deploy', situacao: 'nao_rodou', duracao: null },
    ] }],
    log: { passo: 'push-image', linhas: ['denied', 'exit 1'] },
  };
  const com = pipelineDaVista({ configurado: true, prs: [{ pr: 1070, execucoes, detalhe }, { pr: 1071, execucoes, detalhe }] }, 1071);
  assert.equal(com.length, 1);
  assert.deepEqual(com[0].passos, [
    { nome: 'clone', estado: 'ok', tempo: '8 s' }, { nome: 'build', estado: 'ok', tempo: '3 min' },
    { nome: 'push-image', estado: 'falhou', tempo: '12 s' }, { nome: 'deploy', estado: 'nao_rodou', tempo: '' },
  ]);
  assert.deepEqual(com[0].log, { passo: 'push-image', texto: 'denied\nexit 1' });
  // Com execução mais nova na branch, sem o Reexecutar e com o porquê.
  const velha = pipelineDaVista({ change: 1070, prs: [{ pr: 1070, caixa: 'staging', execucoes, detalhe: { ...detalhe, antigo: true } }] });
  assert.equal(velha[0].botao, null);
  assert.match(velha[0].aviso, /reexecutar esta publicaria código antigo.*rode o Pipeline na branch/);
  // Dois workflows: o nome do passo leva o do workflow.
  const dois = pipelineDaVista({ prs: [{ pr: 1, execucoes, detalhe: { workflows: [detalhe.workflows[0], { nome: 'prod', situacao: 'ok', passos: [{ nome: 'clone', situacao: 'ok', duracao: 1 }] }], log: null } }] });
  assert.equal(dois[0].passos.at(-1).nome, 'prod · clone');
  // O erro do Woodpecker (token vencido) fica, com o status de cada workflow no lugar dos passos.
  const vencido = pipelineDaVista({ prs: [{ pr: 1, execucoes, detalhe: { erro: 'o token do Woodpecker venceu; troque nos Ajustes' } }] });
  assert.equal(vencido[0].erro, 'o token do Woodpecker venceu; troque nos Ajustes');
  assert.equal(vencido[0].passos[0].nome, 'staging-web');
  // O Reexecutar (#126): com token, sem erro do Woodpecker e com a caixa da Change (o PR do ambiente dela).
  const daCaixa = { configurado: true, change: 1072, prs: [{ pr: 1071, caixa: 'production', execucoes, detalhe }] };
  assert.deepEqual([pipelineDaVista(daCaixa)[0].botao.acao, pipelineDaVista(daCaixa)[0].botao.caixa, pipelineDaVista(daCaixa)[0].botao.prs], ['reexecutar_pipeline', 'production', [1072]]);
  assert.equal(pipelineDaVista({ ...daCaixa, prs: [{ ...daCaixa.prs[0], caixa: null }] })[0].botao, null, 'PR que não é do ambiente da caixa');
  const rodando = { ...detalhe, workflows: [{ ...detalhe.workflows[0], situacao: 'rodando' }] };
  assert.equal(pipelineDaVista({ ...daCaixa, prs: [{ ...daCaixa.prs[0], detalhe: rodando }] })[0].botao, null, 'rodando: nada a reexecutar');
  assert.equal(pipelineDaVista({ ...daCaixa, prs: [{ ...daCaixa.prs[0], detalhe: null }] })[0].botao, null, 'sem token');
  assert.equal(pipelineDaVista({ ...daCaixa, prs: [{ ...daCaixa.prs[0], detalhe: { erro: 'o token do Woodpecker venceu; troque nos Ajustes' } }] })[0].botao, null, 'token vencido');
  // O PR que não está na lista: mostra todos.
  assert.equal(pipelineDaVista({ prs: [{ pr: 1, execucoes, detalhe: null }] }, 99).length, 1);
  assert.deepEqual(pipelineDaVista(null), []);
});

test('o histórico das Ações (#127): o endereço da gaveta e as linhas encerradas, com o estado, quem, quando e o link da Ação', () => {
  assert.equal(rotaDoHistorico('HER · BETA'), '#/mesa/HER%20%C2%B7%20BETA/historico');
  assert.deepEqual(mesaDoEndereco('#/mesa/BETA/historico'), { raia: 'BETA', caixa: null, pr: null, historico: true });
  assert.deepEqual(mesaDoEndereco('#/mesa/historico'), { raia: 'historico', caixa: null, pr: null }, 'sem raia é só uma raia com esse nome');
  const acao = (id, estado, o = {}) => ({
    id, tipo: 'review', estado, changes: [{ change: 1016, pr: 1015 }], change: 1016, titulo: `Review #1015 · BETA`, assunto: 'Ajusta o frete', quem: 'mac', pedidaEm: AGORA - 3 * 60 * MIN, ...o,
  });
  const linhas = historicoDaRaia('BETA', [
    acao('v1', 'validada', { encerradaEm: AGORA - 2 * 60 * MIN }),
    acao('r1', 'resolvida', { quem: 'celular', encerradaEm: AGORA - 5 * MIN, changes: [{ change: 1, pr: 1 }, { change: 2, pr: 2 }, { change: 3, pr: 3 }] }),
  ], AGORA);
  assert.deepEqual(linhas.map((l) => [l.selo.t, l.selo.estado, l.changes, l.quem, l.quando, l.href]), [
    ['Validada', 'validada', 'Ajusta o frete', 'você · Mac', 'há 2\u00a0h', '#/mesa/BETA/acao/v1'],
    ['Resolvida', 'resolvida', '#1, #2 e mais 1', 'você · celular', 'há 5\u00a0min', '#/mesa/BETA/acao/r1'],
  ]);
  assert.equal(historicoDaRaia('BETA', [acao('a1', 'cancelada', { quem: 'auto', encerradaEm: AGORA - MIN })], AGORA)[0].quem, 'automática');
});
