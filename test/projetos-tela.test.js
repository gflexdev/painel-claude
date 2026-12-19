// test/projetos-tela.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  avisoDaGaveta, avisoDosRegistros, linhaDaAcao, resumoDasAcoes, cabecaDeLigar, botoesDaGaveta, chipDoEstado, chipsDaSessao, detalheDoEstado,
  clienteDaGaveta, clienteDoEndereco, fichaDoEndereco, opcoesDoCliente, rotaDaFicha, rotaDaProposta, recusaDoApagarCliente, rotaDoCliente,
  comApelido, contaDoProjeto, estadoDaPasta, linhasDoDevflow, linhaCurtaDoProjeto, metaDaDemanda, metaDaSessao, nomeDoGrupo, projetoDaGaveta,
  projetoDoEndereco, projetoDePartida, quandoFoi, resumoDaGaveta, resumoDaLista, resumoDasSessoes, rotaDoProjeto, subtituloDoGrupo,
} from '../public/projetos.js';

const MIN = 60_000;
const AGORA = Date.UTC(2026, 11, 7, 15, 0);

test('o endereço da página: #/projeto/<nome> codificado, e de volta; outro endereço dá null', () => {
  assert.equal(rotaDoProjeto('meu projeto'), '#/projeto/meu%20projeto');
  assert.equal(projetoDoEndereco('#/projeto/meu%20projeto'), 'meu projeto');
  assert.equal(projetoDoEndereco('#/projeto/%E0%A4%A'), null);
  assert.equal(projetoDoEndereco('#/projeto/'), null);
  assert.equal(projetoDoEndereco('#sessao=abc'), null);
  assert.equal(projetoDoEndereco(''), null);
});

test('o endereço da Ficha do projeto (#236): #/projeto/<nome>/ficha, e de volta; ele não abre a página do projeto', () => {
  assert.equal(rotaDaFicha('meu projeto'), '#/projeto/meu%20projeto/ficha');
  // A proposta da Análise da ficha se responde na subpágina da Ficha do projeto, ou na página do Cliente (#249).
  assert.equal(rotaDaProposta({ projeto: 'meu projeto' }), '#/projeto/meu%20projeto/ficha');
  assert.equal(rotaDaProposta({ projeto: '', cliente: 'OAB RJ' }), '#/cliente/OAB%20RJ');
  assert.equal(fichaDoEndereco('#/projeto/meu%20projeto/ficha'), 'meu projeto');
  assert.equal(fichaDoEndereco('#/projeto/meu%20projeto'), null);
  assert.equal(fichaDoEndereco('#/projeto//ficha'), null);
  assert.equal(fichaDoEndereco('#/cliente/x/ficha'), null);
  assert.equal(projetoDoEndereco('#/projeto/meu%20projeto/ficha'), null);
});

test('o endereço da página do Cliente: #/cliente/<nome> codificado, e de volta; outro endereço dá null', () => {
  assert.equal(rotaDoCliente('Reserva Aquático'), '#/cliente/Reserva%20Aqu%C3%A1tico');
  assert.equal(clienteDoEndereco('#/cliente/Reserva%20Aqu%C3%A1tico'), 'Reserva Aquático');
  assert.equal(clienteDoEndereco('#/cliente/%E0%A4%A'), null);
  assert.equal(clienteDoEndereco('#/cliente/'), null);
  assert.equal(clienteDoEndereco('#/projeto/loja'), null);
});

test('quandoFoi: agora, minutos, horas, ontem, dias e semanas; sem marca, nada', () => {
  assert.equal(quandoFoi(AGORA - 20_000, AGORA), 'agora');
  assert.equal(quandoFoi(AGORA - 4 * MIN, AGORA), 'há 4 min');
  assert.equal(quandoFoi(AGORA - 60 * MIN, AGORA), 'há 1 h');
  assert.equal(quandoFoi(AGORA - 30 * 60 * MIN, AGORA), 'ontem');
  assert.equal(quandoFoi(AGORA - 3 * 24 * 60 * MIN, AGORA), 'há 3 dias');
  assert.equal(quandoFoi(AGORA - 21 * 24 * 60 * MIN, AGORA), 'há 3 semanas');
  assert.equal(quandoFoi('2026-12-07T14:20:00Z', AGORA), 'há 40 min');
  assert.equal(quandoFoi(null, AGORA), '');
});

test('lista: o resumo do topo, o nome e o subtítulo do grupo', () => {
  const grupos = [
    { cliente: 'OAB-RJ', projetos: [{ suaVez: true, rodando: 1 }, { suaVez: false, rodando: 2 }] },
    { cliente: null, projetos: [{ suaVez: true, rodando: 1 }] },
  ];
  assert.deepEqual(resumoDaLista(grupos), [{ texto: '3 projetos de 1 Cliente' }, { texto: '2 esperando você', forte: true }, { texto: '4 sessões rodando' }]);
  assert.deepEqual(resumoDaLista([{ cliente: null, projetos: [{ suaVez: false, rodando: 0 }] }]), [{ texto: '1 projeto' }]);
  assert.deepEqual(resumoDaLista([...grupos, { cliente: 'Reserva', projetos: [] }])[0], { texto: '3 projetos de 2 Clientes' });
  assert.deepEqual(resumoDaLista([{ cliente: 'Reserva', projetos: [] }]), [{ texto: '0 projetos de 1 Cliente' }]);
  assert.equal(nomeDoGrupo('OAB-RJ'), 'OAB-RJ');
  assert.equal(nomeDoGrupo(null), 'Sem cliente');
  assert.equal(subtituloDoGrupo({ ...grupos[0], rede: 'oab-vpn' }), '2 projetos · rede oab-vpn');
  assert.equal(subtituloDoGrupo({ ...grupos[0], rede: 'internet' }), '2 projetos · internet');
  assert.equal(subtituloDoGrupo({ cliente: 'Reserva', projetos: [], rede: 'internet' }), 'nenhum projeto · internet');
  assert.equal(subtituloDoGrupo(grupos[1]), '1 projeto · o Cliente se escolhe na página do projeto');
});

test('a conta de cada projeto, larga e curta (celular)', () => {
  assert.deepEqual(contaDoProjeto({ demandasAbertas: 2, rodando: 1 }), {
    demandas: [{ texto: '2', forte: true }, { texto: ' demandas abertas' }], rodando: [{ texto: '1', forte: true }, { texto: ' rodando' }],
  });
  assert.deepEqual(contaDoProjeto({ demandasAbertas: 1, rodando: 0 }), {
    demandas: [{ texto: '1', forte: true }, { texto: ' demanda aberta' }], rodando: [{ texto: 'nenhuma rodando' }],
  });
  assert.deepEqual(contaDoProjeto({ demandasAbertas: 0, rodando: 0 }), { demandas: [{ texto: 'nenhuma demanda aberta' }], rodando: null });
  assert.equal(linhaCurtaDoProjeto({ demandasAbertas: 2, rodando: 1, ultimaAtividade: AGORA - 4 * MIN }, AGORA), '2 demandas · 1 rodando · há 4 min');
  assert.equal(linhaCurtaDoProjeto({ demandasAbertas: 1, rodando: 0, ultimaAtividade: AGORA - 60 * MIN }, AGORA), '1 demanda · há 1 h');
  assert.equal(linhaCurtaDoProjeto({ demandasAbertas: 0, rodando: 0, ultimaAtividade: null }, AGORA), 'sem atividade');
});

test('página: os chips e a linha de cada sessão aberta', () => {
  const doMotor = { deFora: false, modo: 'investigacao', status: 'working', maquina: null, desligada: false, demanda: null };
  assert.deepEqual(chipsDaSessao(doMotor), [{ classe: 'anda', texto: 'Investigação · rodando' }]);
  assert.deepEqual(chipsDaSessao({ ...doMotor, desligada: true, status: 'idle' }), [{ classe: 'parada', texto: 'Investigação · desligada' }]);
  assert.equal(metaDaSessao(doMotor), 'Mac · pelo painel');
  const deFora = { deFora: true, modo: null, status: 'waiting', maquina: null, origem: 'app', demanda: null };
  assert.deepEqual(chipsDaSessao(deFora), [{ classe: 'fora', texto: 'fora do painel · app' }, { classe: 'vez', texto: 'esperando você' }]);
  assert.deepEqual(chipsDaSessao({ ...deFora, origem: 'cli', status: 'idle' }), [{ classe: 'fora', texto: 'fora do painel · terminal' }]);
  assert.deepEqual(chipsDaSessao({ ...deFora, origem: null, status: 'working' }), [{ classe: 'fora', texto: 'fora do painel' }, { classe: 'anda', texto: 'rodando' }]);
  assert.equal(metaDaSessao(deFora), 'Mac · sem demanda');
  assert.equal(metaDaSessao({ ...deFora, maquina: 'vps-dev', demanda: { id: 'd1', titulo: 'Boletos' } }), 'vps-dev · ligada a');
  assert.equal(resumoDasSessoes([{ status: 'working' }, { status: 'waiting' }, { status: 'idle' }]), '3 · 2 rodando');
  assert.equal(resumoDasSessoes([]), 'nenhuma');
});

test('página: o chip do estado da demanda e a linha dela', () => {
  assert.deepEqual(chipDoEstado({ estado: 'sua-vez' }, true), { classe: 'vez', texto: 'Sua vez · entrega nova' });
  assert.deepEqual(chipDoEstado({ estado: 'em-andamento' }, false), { classe: 'anda', texto: 'Em andamento' });
  assert.deepEqual(chipDoEstado({ estado: 'entregue' }, false), { classe: 'entregue', texto: 'Entregue' });
  assert.deepEqual(chipDoEstado({ estado: 'parada' }, false), { classe: 'parada', texto: 'Parada' });
  // #240: a cor do terminou (a sessão terminou) e o texto diz o que faltou; o link leva ao Detalhe da sessão.
  assert.deepEqual(chipDoEstado({ estado: 'sem-entrega', sessaoId: 's 1' }, false), { classe: 'entregue', texto: 'Terminou sem entrega' });
  assert.equal(detalheDoEstado({ estado: 'sem-entrega', sessaoId: 's 1' }), '#sessao=s%201');
  assert.equal(detalheDoEstado({ estado: 'parada' }), null);
  assert.equal(detalheDoEstado(null), null);
  const sessoes = [{ deFora: false, viva: true }, { deFora: true, viva: true }];
  assert.equal(metaDaDemanda({ sessoes, entregas: 1, criadaEm: AGORA - 120 * MIN }, AGORA), '2 sessões (1 de fora) · 1 entrega · aberta há 2 h');
  assert.equal(metaDaDemanda({ sessoes: [{ deFora: false, viva: false }], entregas: 0, criadaEm: AGORA - 30 * 60 * MIN }, AGORA), '1 sessão · encerrada · aberta ontem');
  assert.equal(metaDaDemanda({ sessoes: [], entregas: 0, criadaEm: AGORA }, AGORA), 'sem sessão · aberta agora');
});

test('os avisos do bloco de registros, por motivo', () => {
  assert.deepEqual(avisoDosRegistros('fora do ar'), { partes: [{ texto: 'O log-job não respondeu. O resto da página não depende dele.' }], tentar: true });
  assert.deepEqual(avisoDosRegistros('chave recusada'), {
    partes: [{ texto: 'O log-job recusou a chave. Confira ' }, { codigo: 'LOG_JOB_API_KEY' }, { texto: ' e reinstale o painel.' }], tentar: false,
  });
  assert.deepEqual(avisoDosRegistros('desligado').partes.filter((p) => p.codigo).map((p) => p.codigo), ['LOG_JOB_URL', 'LOG_JOB_API_KEY']);
  assert.match(avisoDosRegistros('desligado').partes[0].texto, /^Log-job não configurado\./);
  assert.deepEqual(avisoDosRegistros('resposta inválida'), { partes: [{ texto: 'O log-job respondeu algo que o painel não entende.' }], tentar: true });
});

test('Ligar: a linha da sessão no topo da janela', () => {
  assert.equal(cabecaDeLigar({ origem: 'app', maquina: null }, 'oabrj'), 'Sessão de fora · app · Mac · oabrj');
  assert.equal(cabecaDeLigar({ origem: 'cli', maquina: 'vps-dev' }, 'loja'), 'Sessão de fora · terminal · vps-dev · loja');
});

test('Nova demanda pela página: o projeto pedido, sem diferença de maiúsculas; sem pedido, o que já estava', () => {
  const projetos = [{ nome: 'Loja' }, { nome: 'site' }];
  assert.equal(projetoDePartida(projetos, 'loja', 'site'), 'Loja');
  assert.equal(projetoDePartida(projetos, null, 'site'), 'site');
  // Pedido sem pasta conhecida não cai em outro projeto: a demanda abriria no lugar errado.
  assert.equal(projetoDePartida(projetos, 'nao-existe', 'site'), null);
  assert.equal(projetoDePartida(projetos, null, 'sumiu'), null);
});

test('estadoDaPasta: vazia, lendo, inválida, sem resposta, não encontrada e encontrada com os repositórios', () => {
  assert.deepEqual(estadoDaPasta(null), { estado: 'vazia', texto: 'sem pasta' });
  assert.equal(estadoDaPasta({ lendo: true }).texto, 'conferindo a pasta…');
  assert.deepEqual(estadoDaPasta({ invalido: 'caminho inválido (absoluto, sem .. e sem caracteres especiais)' }), {
    estado: 'erro', texto: 'caminho inválido', ajuda: 'Caminho inválido (absoluto, sem .. e sem caracteres especiais).',
  });
  assert.deepEqual(estadoDaPasta({ erro: 'não consegui falar com a vps-qa agora' }), {
    estado: 'erro', texto: 'sem resposta', ajuda: 'Não consegui falar com a vps-qa agora. Dá para salvar mesmo assim.', tentar: true,
  });
  assert.equal(estadoDaPasta({ existe: false, repositorio: false, repositorios: [] }).estado, 'falta');
  assert.deepEqual(estadoDaPasta({ existe: true, repositorio: true, repositorios: [] }), { estado: 'achou', texto: 'pasta encontrada', proprio: true });
  assert.equal(estadoDaPasta({ existe: true, repositorio: false, repositorios: ['a', 'b', 'c'] }).texto, 'pasta encontrada · 3 repositórios');
  assert.equal(estadoDaPasta({ existe: true, repositorio: false, repositorios: ['a'] }).texto, 'pasta encontrada · 1 repositório');
});

test('comApelido: sem repetir, sem diferença de maiúsculas', () => {
  assert.deepEqual(comApelido(['loja-hml'], ' loja-velha, '), ['loja-hml', 'loja-velha']);
  assert.deepEqual(comApelido(['loja-hml'], 'LOJA-HML'), ['loja-hml']);
  assert.deepEqual(comApelido(['loja-hml'], ' , '), ['loja-hml']);
});

test('gaveta: o resumo, o aviso do log-job e a linha do cliente', () => {
  assert.equal(resumoDaGaveta({ linhas: [{}, {}, {}, {}], aviso: null }), '4 nomes com atividade nos últimos 90 dias');
  assert.equal(resumoDaGaveta({ linhas: [{}], aviso: 'fora do ar' }), '1 pasta com atividade nos últimos 90 dias');
  assert.equal(resumoDaGaveta({ linhas: [], aviso: null }), 'nada com atividade nos últimos 90 dias');
  assert.equal(avisoDaGaveta('fora do ar'), 'Só as pastas: o log-job não respondeu (fora do ar). Os nomes dele voltam quando ele responder.');
  assert.equal(avisoDaGaveta('desligado'), 'Só as pastas: o log-job não está ligado neste painel.');
  assert.deepEqual(clienteDaGaveta({ cliente: 'onebeat', clienteCadastrado: 'Onebeat' }, null), [
    { texto: 'log-job: ' }, { texto: 'onebeat', forte: true }, { texto: ' · ' }, { texto: 'é o Cliente Onebeat', casou: true },
  ]);
  assert.deepEqual(clienteDaGaveta({ cliente: 'Hering', clienteCadastrado: null }, null), [
    { texto: 'log-job: ' }, { texto: 'Hering', forte: true }, { texto: ' · nenhum Cliente com esse nome' },
  ]);
  assert.deepEqual(clienteDaGaveta({ cliente: null, clienteCadastrado: null }, null), [{ texto: 'o log-job não diz o cliente' }]);
  assert.deepEqual(clienteDaGaveta({ cliente: 'Onebeat' }, 'fora do ar'), [{ texto: 'cliente do log-job indisponível' }]);
  // O projeto da gaveta já vem com o Cliente escolhido só quando ele está cadastrado.
  const linha = { nome: 'jaguar-beta', cliente: 'hering', clienteCadastrado: 'Hering', pastas: [{ maquina: 'mac', caminho: '/u/dev/jaguar-beta' }] };
  assert.deepEqual(projetoDaGaveta(linha), { nome: 'jaguar-beta', cliente: 'Hering', pastas: { mac: '/u/dev/jaguar-beta' }, repositorios: [], apelidos: [] });
  assert.equal(projetoDaGaveta({ ...linha, clienteCadastrado: null }).cliente, null);
});

test('bloco Dev-flow: só as raias com topologia deste projeto (sem diferença de maiúsculas), com as três chaves', () => {
  const repositorios = [
    { id: 'jaguar/beta', nome: 'jaguar-beta', projeto: 'Jaguar', repositorio: 'beta', topologia: true, naMesa: true, vigiado: false, auto: true, ordem: 1 },
    { id: 'jaguar/alfa', nome: 'jaguar-alfa', projeto: 'Jaguar', repositorio: 'alfa', topologia: false, naMesa: false, vigiado: false, auto: true, ordem: null },
    { id: 'outro', nome: 'outro', projeto: 'Outro', repositorio: '', topologia: true, naMesa: false, vigiado: false, auto: true, ordem: null },
  ];
  assert.deepEqual(linhasDoDevflow(repositorios, 'jaguar'), [{
    nome: 'jaguar-beta',
    chaves: [
      { nome: 'Na Mesa', dica: 'cria a raia e mede agora', ligada: true, pedido: { projeto: 'Jaguar', repositorio: 'beta', na_mesa: false } },
      { nome: 'Repositório vigiado', dica: 'um Aviso por medição com Change nova', ligada: false, pedido: { projeto: 'Jaguar', repositorio: 'beta', vigiado: true } },
      { nome: 'Medição automática', dica: 'Fila a cada 20 min', ligada: true, pedido: { projeto: 'Jaguar', repositorio: 'beta', auto: false } },
    ],
  }]);
  assert.deepEqual(linhasDoDevflow(repositorios, 'Sem raia'), []);
});

test('Ações da Mesa na página (#127): o chip do estado, quem e quando; o resumo conta as em curso', () => {
  const acao = (estado, o = {}) => ({ id: 'a1', raia: 'BETA', titulo: 'Review #1015 · BETA', estado, quem: 'mac', pedidaEm: AGORA - 30 * MIN, encerradaEm: null, ...o });
  assert.deepEqual(linhaDaAcao(acao('executando'), AGORA), { titulo: 'Review #1015 · BETA', chip: { classe: 'anda', texto: 'Executando' }, meta: 'você, pelo Mac · pedida há 30\u00a0min' });
  assert.deepEqual(linhaDaAcao(acao('divergencia', { quem: 'celular' }), AGORA).chip, { classe: 'erro', texto: '⚠ Divergência' });
  assert.equal(linhaDaAcao(acao('confirmando'), AGORA).chip.classe, 'entregue');
  assert.deepEqual(linhaDaAcao(acao('validada', { quem: 'auto', encerradaEm: AGORA - 120 * MIN }), AGORA), { titulo: 'Review #1015 · BETA', chip: { classe: 'validada', texto: 'Validada' }, meta: 'automática · validada há 2\u00a0h' });
  assert.equal(linhaDaAcao(acao('resolvida', { encerradaEm: AGORA - 120 * MIN }), AGORA).meta, 'você, pelo Mac · resolvida há 2\u00a0h');
  assert.equal(resumoDasAcoes([acao('executando'), acao('divergencia'), acao('validada')]), '2 em curso');
  assert.equal(resumoDasAcoes([acao('validada')]), 'nenhuma em curso');
});

test('gaveta: os botões sugerem o Cliente cadastrado, ou a criação dele, antes do Criar projeto', () => {
  assert.deepEqual(botoesDaGaveta({ cliente: 'onebeat', clienteCadastrado: 'Onebeat' }, null), [
    { acao: 'projeto', texto: 'Criar projeto em Onebeat' }, { acao: 'ligar', texto: 'Ligar a…' },
  ]);
  assert.deepEqual(botoesDaGaveta({ cliente: 'Hering', clienteCadastrado: null }, null), [
    { acao: 'cliente', texto: 'Criar o Cliente Hering' }, { acao: 'projeto', texto: 'Criar projeto' }, { acao: 'ligar', texto: 'Ligar a…' },
  ]);
  assert.deepEqual(botoesDaGaveta({ cliente: null, clienteCadastrado: null }, null).map((b) => b.acao), ['projeto', 'ligar']);
  assert.deepEqual(botoesDaGaveta({ cliente: 'Hering', clienteCadastrado: null }, 'fora do ar').map((b) => b.acao), ['projeto', 'ligar']);
});

test('a escolha do Cliente na página do projeto: os Clientes com a conta, o Sem cliente e o Novo cliente… separado', () => {
  const clientes = [{ nome: 'OAB-RJ', projetos: 3 }, { nome: 'Reserva', projetos: 0 }, { nome: 'Hering', projetos: 1 }];
  assert.deepEqual(opcoesDoCliente(clientes, 'oab-rj'), [
    { valor: 'OAB-RJ', texto: 'OAB-RJ', conta: '3 projetos', marcada: true },
    { valor: 'Reserva', texto: 'Reserva', conta: 'nenhum', marcada: false },
    { valor: 'Hering', texto: 'Hering', conta: '1 projeto', marcada: false },
    { valor: null, texto: 'Sem cliente', conta: '', marcada: false },
    { novo: true, texto: 'Novo cliente…', conta: '', marcada: false },
  ]);
  assert.equal(opcoesDoCliente(clientes, null).find((o) => o.marcada).texto, 'Sem cliente');
});

test('apagar o Cliente: com projetos, o motivo da recusa; sem, nada', () => {
  assert.equal(recusaDoApagarCliente('OAB-RJ', 3), 'O Cliente OAB-RJ ainda tem 3 projetos. Troque o Cliente deles na página de cada um antes de apagar.');
  assert.equal(recusaDoApagarCliente('OAB-RJ', 1), 'O Cliente OAB-RJ ainda tem 1 projeto. Troque o Cliente dele na página do projeto antes de apagar.');
  assert.equal(recusaDoApagarCliente('OAB-RJ', 0), null);
});
