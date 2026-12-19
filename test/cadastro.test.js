// test/cadastro.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  MAX_CLIENTE, SEM_PROJETO, cadastroDoProjeto, caminhoValido, normalizar, pastaDaSaida, pastaUtil, pastasDoClaudeJson,
  scriptDaPasta,
} from '../src/cadastro.js';
import { aspas } from '../src/remoto.js';

test('normalizar: NFC, barras juntadas, sem o ponto e sem a barra do fim', () => {
  assert.equal(normalizar('/u/dev/Conve\u0301nios/'), '/u/dev/Conv\u00e9nios', 'o macOS grava em NFD');
  assert.equal(normalizar('/u//dev/./loja//'), '/u/dev/loja');
  assert.equal(normalizar('/'), '/');
  assert.equal(normalizar(''), '');
  assert.equal(normalizar(3), '');
});

test('caminhoValido: absoluto, sem .., sem caracteres de shell e até 300 caracteres', () => {
  assert.equal(caminhoValido('/Users/eu/development/workspace/gflex/oabrj/pagamento'), true);
  assert.equal(caminhoValido('/home/dev/projects/convênios @2+x'), true);
  for (const ruim of ['relativo/pasta', '/', '/u/dev/../etc', '/u/dev/a;rm -rf', '/u/dev/$(id)', "/u/dev/it's", '/u/dev/a`b`', '/u/dev/a\nb', `/${'a'.repeat(300)}`]) {
    assert.equal(caminhoValido(ruim), false, ruim);
  }
});

test('pastaUtil: worktree vira o repositório; node_modules e pastas temporárias ficam de fora', () => {
  assert.equal(pastaUtil('/u/dev/loja/.claude/worktrees/x'), '/u/dev/loja');
  assert.equal(pastaUtil('/u/dev/loja/'), '/u/dev/loja');
  assert.equal(pastaUtil('/u/dev/loja/node_modules/pacote'), '');
  assert.equal(pastaUtil('/tmp/pr5-fumaca'), '');
  assert.equal(pastaUtil('/private/tmp/claude-501/s/1/scratchpad'), '');
  assert.equal(pastaUtil('/private/var/folders/xy/T/abc'), '');
  assert.equal(pastaUtil('/tmpx/loja'), '/tmpx/loja');
});

test('pastasDoClaudeJson: só as chaves de projects, úteis e válidas, sem repetir; texto quebrado dá []', () => {
  const conteudo = JSON.stringify({
    oauthAccount: { emailAddress: 'nao@aparece' },
    projects: {
      '/u/dev/loja': { allowedTools: [] },
      '/u/dev/loja/.claude/worktrees/a': {},
      '/u/dev/loja/node_modules/x': {},
      '/tmp/teste': {},
      '/u/dev/$(id)': {},
    },
  });
  assert.deepEqual(pastasDoClaudeJson(conteudo), ['/u/dev/loja']);
  assert.deepEqual(pastasDoClaudeJson('{"projects": {"/u/dev/a"'), []);
  assert.deepEqual(pastasDoClaudeJson('{}'), []);
});

test('scriptDaPasta no shell: pasta-mãe com repositórios e worktree (.git arquivo); pasta que não existe', () => {
  const dir = mkdtempSync(join(tmpdir(), 'painel-cadastro-'));
  try {
    const mae = join(dir, 'intranet');
    mkdirSync(join(mae, 'intranet-frontend', '.git'), { recursive: true });
    mkdirSync(join(mae, 'intranet-backend', '.git'), { recursive: true });
    mkdirSync(join(mae, 'intranet-backend-wellhub-key'), { recursive: true });
    writeFileSync(join(mae, 'intranet-backend-wellhub-key', '.git'), 'gitdir: ../intranet-backend/.git/worktrees/w\n');
    mkdirSync(join(mae, 'docs'));
    const rodar = (caminho) => pastaDaSaida(execFileSync('/bin/sh', ['-c', scriptDaPasta(caminho, aspas)], { encoding: 'utf8' }));
    assert.deepEqual(rodar(mae), {
      existe: true, repositorio: false, repositorios: ['intranet-backend', 'intranet-backend-wellhub-key', 'intranet-frontend'],
    });
    assert.deepEqual(rodar(join(mae, 'intranet-backend')), { existe: true, repositorio: true, repositorios: [] });
    assert.deepEqual(rodar(join(dir, 'nao-existe')), { existe: false, repositorio: false, repositorios: [] });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('pastaDaSaida: linha solta antes da resposta (um rc da VPS) não apaga a pasta; nomes em NFC', () => {
  assert.deepEqual(pastaDaSaida('Bem-vindo!\nsim\npasta\nconve\u0302nios\n'), { existe: true, repositorio: false, repositorios: ['convênios'] });
  assert.deepEqual(pastaDaSaida('Bem-vindo!\n'), { existe: false, repositorio: false, repositorios: [] });
});

const INTRANET = Object.freeze({
  nome: 'intranet', cliente: 'OAB-RJ', escondido: false, pastas: { mac: '/u/dev/oabrj/intranet', 'vps-dev': '/home/dev/oabrj-intranet' },
  repositorios: ['intranet-backend', 'intranet-frontend'], apelidos: ['oabrj-intranet'],
});
const MAQUINAS = ['mac', 'vps-dev'];
const CLIENTES = [{ nome: 'OAB-RJ' }, { nome: 'OAB' }];

test('cadastroDoProjeto: criar limpa os textos e normaliza as pastas; máquina sem pasta sai', () => {
  const corpo = {
    nome: '  pagamento ', cliente: ' OAB-RJ ', pastas: { mac: '/u/dev/oabrj/pagamento/', 'vps-dev': '' },
    repositorios: [' java-oabrj-pagamento '], apelidos: [],
  };
  assert.deepEqual(cadastroDoProjeto(corpo, null, [INTRANET], MAQUINAS, CLIENTES), {
    nome: 'pagamento', cliente: 'OAB-RJ', escondido: false, pastas: { mac: '/u/dev/oabrj/pagamento' },
    repositorios: ['java-oabrj-pagamento'], apelidos: [],
  });
  // NFD (o macOS) e NFC são o mesmo nome; pasta só com espaços é pasta vazia.
  assert.equal(cadastroDoProjeto({ ...corpo, nome: 'Conve\u0302nios', pastas: { ...corpo.pastas, 'vps-dev': '  ' } }, null, [INTRANET], MAQUINAS, CLIENTES).nome, 'Convênios');
  assert.throws(() => cadastroDoProjeto({ ...corpo, nome: 'Conve\u0302nios' }, null, [{ ...INTRANET, nome: 'Convênios' }], MAQUINAS, CLIENTES), /já existe um projeto "Convênios"/);
});

test('cadastroDoProjeto: as recusas, cada uma com a mensagem para a pessoa', () => {
  const base = { nome: 'pagamento', cliente: null, pastas: { mac: '/u/dev/oabrj/pagamento' }, repositorios: [], apelidos: [] };
  const recusa = (corpo, mensagem) => assert.throws(() => cadastroDoProjeto({ ...base, ...corpo }, null, [INTRANET], MAQUINAS, CLIENTES), mensagem);
  recusa({ nome: '  ' }, /dê um nome/);
  recusa({ nome: 'SEM-PROJETO' }, new RegExp(`"${SEM_PROJETO}" é reservado`));
  recusa({ nome: 'a/b' }, /barra/);
  recusa({ nome: '..' }, /não pode ser \. nem \.\./);
  recusa({ nome: 'Intranet' }, /já existe um projeto "Intranet"/);
  recusa({ nome: 'oabrj-intranet' }, /"oabrj-intranet" já é do projeto "intranet"/);
  recusa({ cliente: 'x'.repeat(MAX_CLIENTE + 1) }, /60 caracteres/);
  recusa({ pastas: {} }, /ao menos uma máquina/);
  recusa({ pastas: { mac: '' } }, /ao menos uma máquina/);
  recusa({ pastas: { 'vps-qa': '/home/dev/x' } }, /vps-qa não está nos Ajustes/);
  recusa({ pastas: { mac: '/u/dev/a;b' } }, /não é um caminho válido/);
  recusa({ pastas: { mac: '/u/dev/../etc' } }, /não é um caminho válido/);
  recusa({ pastas: { mac: '/u/dev/oabrj/intranet/' } }, /da mac já é do projeto "intranet"/);
  recusa({ repositorios: ['INTRANET-BACKEND'] }, /"INTRANET-BACKEND" já é do projeto "intranet"/);
  recusa({ apelidos: ['intranet'] }, /"intranet" já é do projeto "intranet"/);
  recusa({ repositorios: ['api'], apelidos: ['API'] }, /"API" aparece duas vezes/);
  recusa({ repositorios: ['a/b'] }, /tem barra/);
  recusa({ repositorios: 'api' }, /numa lista/);
  recusa({ escondido: 'sim' }, /escondido/);
});

test('cadastroDoProjeto: a mesma pasta em outra máquina e o mesmo nome de pasta em outro cliente passam', () => {
  const backendA = { ...INTRANET, nome: 'a', pastas: { mac: '/u/dev/clienteA/backend' }, repositorios: [], apelidos: [] };
  const corpo = { nome: 'b', cliente: null, pastas: { mac: '/u/dev/clienteB/backend', 'vps-dev': '/u/dev/clienteA/backend' }, repositorios: [], apelidos: [] };
  assert.deepEqual(cadastroDoProjeto(corpo, null, [backendA], MAQUINAS, CLIENTES).pastas, corpo.pastas);
});

test('cadastroDoProjeto: editar com corpo parcial mantém o resto; renomear só a grafia passa', () => {
  assert.deepEqual(cadastroDoProjeto({ cliente: null }, INTRANET, [INTRANET], MAQUINAS, CLIENTES), { ...INTRANET, cliente: null });
  assert.deepEqual(cadastroDoProjeto({ escondido: true }, INTRANET, [INTRANET], MAQUINAS, CLIENTES), { ...INTRANET, escondido: true });
  assert.equal(cadastroDoProjeto({ nome: 'Intranet' }, INTRANET, [INTRANET], MAQUINAS, CLIENTES).nome, 'Intranet');
  const comApelido = cadastroDoProjeto({ apelidos: ['oabrj-intranet', 'intranet-legado'] }, INTRANET, [INTRANET], MAQUINAS, CLIENTES);
  assert.deepEqual(comApelido.apelidos, ['oabrj-intranet', 'intranet-legado']);
});

test('cadastroDoProjeto: a pasta gravada de uma máquina que saiu dos Ajustes não trava a edição; trocá-la, sim', () => {
  const comQa = { ...INTRANET, pastas: { ...INTRANET.pastas, 'vps-qa': '/home/qa/intranet' } };
  assert.deepEqual(cadastroDoProjeto({ pastas: comQa.pastas, cliente: 'OAB' }, comQa, [comQa], MAQUINAS, CLIENTES).pastas, comQa.pastas);
  assert.throws(() => cadastroDoProjeto({ pastas: { ...comQa.pastas, 'vps-qa': '/home/qa/outra' } }, comQa, [comQa], MAQUINAS, CLIENTES), /vps-qa não está nos Ajustes/);
});
