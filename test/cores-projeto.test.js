import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createCoresDeProjeto, darCores, projetosAtivos } from '../src/cores-projeto.js';

const tempFile = () => join(mkdtempSync(join(tmpdir(), 'painel-cores-')), 'cores-dos-projetos.json');

test('darCores: projetos novos não repetem cor enquanto houver cor livre', () => {
  const cores = darCores({}, ['loja', 'site', 'api', 'painel', 'bot', 'docs']);
  assert.deepEqual(Object.values(cores).sort(), [1, 2, 3, 4, 5, 6]);
});

test('darCores: projeto conhecido mantém a sua, e o novo fica com a menos usada entre os ativos', () => {
  const guardadas = { loja: 1, site: 2, velho: 3 };
  // "velho" não está ativo: a cor 3 está livre de novo.
  const cores = darCores(guardadas, ['loja', 'site', 'novo']);
  assert.deepEqual(cores, { loja: 1, site: 2, velho: 3, novo: 3 });
});

test('darCores: com mais de 6 projetos ativos, repete a menos usada', () => {
  const seis = { a: 1, b: 2, c: 3, d: 4, e: 5, f: 6 };
  const cores = darCores({ ...seis, g: 1 }, ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']);
  assert.equal(cores.h, 2, 'a 1 já tem dois projetos; a 2, só um');
});

test('darCores: projeto fora dos ativos também ganha cor, sem ocupar a dos ativos', () => {
  const cores = darCores({ loja: 1 }, ['loja'], ['encerrado', 'outro']);
  assert.deepEqual(cores, { loja: 1, encerrado: 2, outro: 2 });
});

test('cores guardadas: sobrevivem a reiniciar o servidor, em arquivo 600 sem .tmp sobrando', () => {
  const file = tempFile();
  let ativos = ['loja', 'site'];
  const antes = createCoresDeProjeto({ file, ativos: () => ativos });
  assert.equal(antes.corDe('loja'), 1);
  assert.equal(antes.corDe('site'), 2);
  assert.equal(statSync(file).mode & 0o777, 0o600);
  assert.throws(() => statSync(`${file}.tmp`));
  // Depois de reiniciar, com outros projetos à vista, a cor de cada um continua a mesma.
  ativos = ['api', 'site', 'loja'];
  const depois = createCoresDeProjeto({ file, ativos: () => ativos });
  assert.equal(depois.corDe('site'), 2);
  assert.equal(depois.corDe('loja'), 1);
  assert.equal(depois.corDe('api'), 3);
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), { loja: 1, site: 2, api: 3 });
});

test('cores guardadas: arquivo estragado ou com cor fora de 1 a 6 não vale', () => {
  const file = tempFile();
  writeFileSync(file, JSON.stringify({ loja: 4, site: 9, api: 'x', docs: 0 }));
  const cores = createCoresDeProjeto({ file, ativos: () => ['loja', 'site'] });
  assert.equal(cores.corDe('loja'), 4);
  assert.equal(cores.corDe('site'), 1);
  writeFileSync(file, '{ não é json');
  assert.equal(createCoresDeProjeto({ file, ativos: () => [] }).corDe('loja'), 1);
});

test('cores guardadas: projeto chamado constructor ou __proto__ ganha cor como qualquer outro', () => {
  const file = tempFile();
  const cores = createCoresDeProjeto({ file, ativos: () => ['constructor', '__proto__'] });
  assert.equal(cores.corDe('constructor'), 1);
  assert.equal(cores.corDe('__proto__'), 2);
  assert.equal(createCoresDeProjeto({ file, ativos: () => [] }).corDe('__proto__'), 2);
});

test('projetosAtivos: só os de Sessões que não estão encerradas nem arquivadas', () => {
  const sessoes = [
    { project: 'loja', status: 'working' },
    { project: 'site', status: 'ended' },
    { project: 'api', status: 'idle', archived: true },
    { project: 'loja', status: 'waiting' },
    { project: '', status: 'idle' },
  ];
  assert.deepEqual(projetosAtivos(sessoes), ['loja', '']);
});
