import { test } from 'node:test';
import assert from 'node:assert/strict';
import { motivoDoMapa } from '../src/mapa.js';

test('motivoDoMapa: a falha que Tentar de novo não resolve diz o passo', () => {
  const falha = (stderr, extra = {}) => Object.assign(new Error('gh falhou'), { stderr }, extra);
  assert.equal(motivoDoMapa(falha('GraphQL: Could not resolve to an Issue with the number of 999.'), 'dono/repo#999'),
    'a issue dono/repo#999 não existe; troque a Spec no ⋯ da Demanda');
  assert.match(motivoDoMapa(falha('GraphQL: Could not resolve to a Repository'), 'dono/x#1'), /confira a Spec no ⋯ da Demanda/);
  assert.match(motivoDoMapa(falha('', { codigo: 127 }), 'dono/x#1'), /instale-o .* e tente de novo$/);
  assert.equal(motivoDoMapa(falha('To get started with GitHub CLI, please run:  gh auth login'), 'dono/x#1'),
    'o gh do Mac está sem login; rode gh auth login no Mac e tente de novo');
  assert.equal(motivoDoMapa(new Error('gh: timeout.'), 'dono/x#1'), 'timeout');
});
