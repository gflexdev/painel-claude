// src/cadastro.js
// O cadastro de projetos à mão (spec do PR 6, 3.4 e 3.6): os caminhos (normalizar, validar e filtrar), a validação do
// que chega pelo formulário e o que se lê de uma pasta numa máquina. Puro: o banco, o runner e o disco são de quem
// chama (src/cadastro-rotas.js, src/projetos-rotas.js). Nome de projeto, repositório e apelido não diferenciam maiúsculas.
import { posix } from 'node:path';
import { projectRoot } from './state.js';

export const MAX_NOME = 200;
export const MAX_CLIENTE = 60;
export const MAX_CAMINHO = 300;
export const MAX_NOME_DE_DENTRO = 100;
/** O nome da gaveta na URL (GET /api/projetos/sem-projeto): nenhum projeto pode ter. */
export const SEM_PROJETO = 'sem-projeto';
/** A leitura do ~/.claude.json numa VPS: sem node (o do nvm não está no PATH do ssh); o Mac faz o parse. */
export const SCRIPT_DO_CLAUDE_JSON = 'head -c 2000000 ~/.claude.json';

const CARACTERES = /^[\p{L}\p{N}_ .\/@+-]+$/u;
const TEMPORARIAS = ['/tmp/', '/private/tmp/', '/private/var/folders/'];
const LIBRARY_DO_MAC = /^\/Users\/[^/]+\/Library\//;
const chave = (nome) => String(nome ?? '').toLowerCase();
const texto = (valor) => (typeof valor === 'string' ? valor.normalize('NFC').trim().replace(/\s+/g, ' ') : '');

/** NFC (o macOS grava em NFD), `//` e `.` juntados e sem a barra do fim. Vale para tudo que é comparado ou gravado. */
export function normalizar(caminho) {
  if (typeof caminho !== 'string' || !caminho) return '';
  const limpo = posix.normalize(caminho.normalize('NFC'));
  return limpo.length > 1 ? limpo.replace(/\/+$/, '') : limpo;
}

/**
 * Absoluto, até 300 caracteres, sem `..` e só com letras, números e `_ . / @ + -`: o que entra num script. O `..` é
 * olhado antes de normalizar, que o resolveria (/u/dev/../etc viraria /u/etc).
 */
export function caminhoValido(caminho) {
  const normal = normalizar(caminho);
  return normal.startsWith('/') && normal.length > 1 && normal.length <= MAX_CAMINHO
    && !String(caminho).split('/').includes('..') && CARACTERES.test(normal);
}

/** A raiz do projeto (worktree conta como o repositório), sem node_modules, pastas temporárias nem ~/Library do Mac
 * (as pastas dos apps, como as notas de sessão do app do Claude); '' se não serve. */
export function pastaUtil(caminho) {
  const raiz = normalizar(projectRoot(normalizar(caminho)));
  if (!raiz || raiz.split('/').includes('node_modules')) return '';
  const fora = TEMPORARIAS.some((prefixo) => `${raiz}/`.startsWith(prefixo)) || LIBRARY_DO_MAC.test(`${raiz}/`);
  return fora ? '' : raiz;
}

/** As chaves de `projects` do ~/.claude.json (nunca os valores), válidas e úteis; texto malformado dá []. */
export function pastasDoClaudeJson(conteudo) {
  let projetos;
  try {
    projetos = JSON.parse(conteudo)?.projects;
  } catch {
    return [];
  }
  if (!projetos || typeof projetos !== 'object') return [];
  return [...new Set(Object.keys(projetos).map(pastaUtil).filter((caminho) => caminho && caminhoValido(caminho)))];
}

/**
 * O script que diz, numa VPS, se a pasta existe, se ela mesma é repositório e quais subpastas de um nível são
 * (`-e .git`: o worktree tem um arquivo .git). Uma resposta por linha: o nome das subpastas pode ter aspas.
 * @param {string} caminho já validado (caminhoValido)
 * @param {(valor: string) => string} aspas a de src/remoto.js
 */
export function scriptDaPasta(caminho, aspas) {
  return [
    `p=${aspas(caminho)}`,
    '[ -d "$p" ] || { echo nao; exit 0; }',
    'echo sim',
    'if [ -e "$p/.git" ]; then echo repo; else echo pasta; fi',
    'for d in "$p"/*/; do [ -e "$d.git" ] && basename "$d"; done',
    'exit 0',
  ].join('\n');
}

/** A saída do scriptDaPasta → { existe, repositorio, repositorios } (em ordem de nome). */
export function pastaDaSaida(saida) {
  const linhas = String(saida).split('\n').map((linha) => linha.trim().normalize('NFC'));
  // Um rc da VPS pode escrever algo antes: a resposta começa no primeiro sim/nao.
  const [existe, tipo, ...nomes] = linhas.slice(Math.max(0, linhas.findIndex((linha) => linha === 'sim' || linha === 'nao')));
  if (existe !== 'sim') return { existe: false, repositorio: false, repositorios: [] };
  return { existe: true, repositorio: tipo === 'repo', repositorios: nomes.filter(Boolean).sort((a, b) => a.localeCompare(b)) };
}

const ehDeOutro = (atual) => (projeto) => !atual || chave(projeto.nome) !== chave(atual.nome);
const nomesDe = (projeto) => [projeto.nome, ...projeto.repositorios, ...projeto.apelidos];

function listaDeNomes(valor, rotulo) {
  if (!Array.isArray(valor)) throw new Error(`${rotulo} devem vir numa lista`);
  return valor.map((item) => {
    const nome = texto(item);
    if (!nome) throw new Error(`há ${rotulo} vazios`);
    if (nome.includes('/')) throw new Error(`"${nome}" tem barra: ${rotulo} são nomes, não caminhos`);
    if (nome.length > MAX_NOME_DE_DENTRO) throw new Error(`"${nome.slice(0, 20)}…" passa de ${MAX_NOME_DE_DENTRO} caracteres`);
    return nome;
  });
}

function pastasDoCorpo(corpoPastas, atual, maquinas) {
  if (!corpoPastas || typeof corpoPastas !== 'object' || Array.isArray(corpoPastas)) throw new Error('as pastas devem vir por máquina');
  const pastas = {};
  Object.entries(corpoPastas).forEach(([maquina, valor]) => {
    if (valor === null || (typeof valor === 'string' && !valor.trim())) return;
    if (typeof valor !== 'string') throw new Error(`a pasta da ${maquina} deve ser um texto`);
    const bruto = valor.trim().normalize('NFC');
    const caminho = normalizar(bruto);
    // A pasta já gravada de uma máquina que saiu dos Ajustes fica como está; pasta nova, só nas máquinas da escolha.
    if (!maquinas.includes(maquina) && atual?.pastas[maquina] !== caminho) throw new Error(`a máquina ${maquina} não está nos Ajustes`);
    if (!caminhoValido(bruto)) throw new Error(`a pasta da ${maquina} não é um caminho válido (absoluto, sem .. e sem caracteres especiais)`);
    pastas[maquina] = caminho;
  });
  if (!Object.keys(pastas).length) throw new Error('cadastre a pasta de ao menos uma máquina');
  return pastas;
}

/**
 * Corpo de POST /api/clientes (criar) ou /api/clientes/<nome> (renomear) → o nome a gravar (#233). O nome não
 * diferencia maiúsculas; trocar só a grafia do próprio Cliente vale. Lança Error com a mensagem para a pessoa.
 * @param {object} corpo { nome }
 * @param {{ nome: string } | null} atual o Cliente gravado (renomear) ou null (criar)
 * @param {{ nome: string }[]} clientes todos (banco.clientes())
 */
export function cadastroDoCliente(corpo, atual, clientes) {
  const nome = texto(corpo.nome);
  if (!nome) throw new Error('dê um nome ao Cliente');
  if (nome.length > MAX_CLIENTE) throw new Error(`o nome passa de ${MAX_CLIENTE} caracteres`);
  const outro = clientes.find((c) => chave(c.nome) === chave(nome) && (!atual || chave(c.nome) !== chave(atual.nome)));
  if (outro) throw new Error(`já existe o Cliente "${outro.nome}"`);
  return nome;
}

/**
 * Corpo de POST /api/projetos (criar, inteiro) ou /api/projetos/<nome> (editar: o campo ausente fica como está) →
 * o projeto a gravar. Confere o resultado da junção com o atual contra os outros projetos do cadastro. Lança Error
 * com a mensagem para a pessoa.
 * @param {object} corpo { nome?, cliente?, escondido?, pastas?, repositorios?, apelidos? }
 * @param {object | null} atual o projeto gravado (editar) ou null (criar)
 * @param {object[]} cadastro todos os projetos (banco.cadastro())
 * @param {string[]} maquinas os ids da escolha
 * @param {{ nome: string }[]} clientes os Clientes cadastrados: o projeto aponta para um deles, na grafia dele
 */
export function cadastroDoProjeto(corpo, atual, cadastro, maquinas, clientes) {
  const tem = (campo) => Object.hasOwn(corpo, campo) || !atual;
  const nome = tem('nome') ? texto(corpo.nome) : atual.nome;
  if (!nome) throw new Error('dê um nome ao projeto');
  if (nome.length > MAX_NOME) throw new Error(`o nome passa de ${MAX_NOME} caracteres`);
  if (nome.includes('/')) throw new Error('o nome do projeto não pode ter barra');
  if (nome === '.' || nome === '..') throw new Error('o nome do projeto não pode ser . nem ..');
  if (chave(nome) === SEM_PROJETO) throw new Error(`"${SEM_PROJETO}" é reservado; escolha outro nome`);

  let cliente = atual?.cliente ?? null;
  if (tem('cliente')) {
    if (corpo.cliente != null && typeof corpo.cliente !== 'string') throw new Error('o cliente deve ser um texto ou null');
    cliente = texto(corpo.cliente) || null;
    if (cliente && cliente.length > MAX_CLIENTE) throw new Error(`o cliente passa de ${MAX_CLIENTE} caracteres`);
    if (cliente) {
      const cadastrado = clientes.find((c) => chave(c.nome) === chave(cliente));
      if (!cadastrado) throw new Error(`o Cliente "${cliente}" não está cadastrado; crie-o antes`);
      cliente = cadastrado.nome;
    }
  }
  let escondido = atual?.escondido ?? false;
  if (Object.hasOwn(corpo, 'escondido')) {
    if (typeof corpo.escondido !== 'boolean') throw new Error('escondido deve ser true ou false');
    escondido = corpo.escondido;
  }
  const pastas = tem('pastas') ? pastasDoCorpo(corpo.pastas, atual, maquinas) : atual.pastas;
  const repositorios = tem('repositorios') ? listaDeNomes(corpo.repositorios ?? [], 'os repositórios') : atual.repositorios;
  const apelidos = tem('apelidos') ? listaDeNomes(corpo.apelidos ?? [], 'os apelidos') : atual.apelidos;
  const repetido = [...repositorios, ...apelidos].find((n, i, todos) => todos.findIndex((m) => chave(m) === chave(n)) !== i);
  if (repetido) throw new Error(`"${repetido}" aparece duas vezes`);

  const outros = cadastro.filter(ehDeOutro(atual));
  const donoDoNome = (n) => outros.find((p) => nomesDe(p).some((m) => chave(m) === chave(n)));
  if (outros.some((p) => chave(p.nome) === chave(nome))) throw new Error(`já existe um projeto "${nome}"`);
  [nome, ...repositorios, ...apelidos].forEach((n) => {
    const dono = donoDoNome(n);
    if (dono) throw new Error(`"${n}" já é do projeto "${dono.nome}"`);
  });
  Object.entries(pastas).forEach(([maquina, caminho]) => {
    const dono = outros.find((p) => p.pastas[maquina] === caminho);
    if (dono) throw new Error(`a pasta ${caminho} da ${maquina} já é do projeto "${dono.nome}"`);
  });
  return { nome, cliente, escondido, pastas, repositorios, apelidos };
}
