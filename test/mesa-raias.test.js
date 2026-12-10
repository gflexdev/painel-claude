// test/mesa-raias.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { raiaPeloId, raiasCandidatas, raiasDaMesa, repositorioValido } from '../src/mesa-raias.js';

const CADASTRO = [
  { nome: 'BETA', cliente: 'Onebeat', escondido: false, pastas: { mac: '/u/onebeat/jaguar-beta', 'vps-dev': '/home/dev/projects/jaguar-beta' }, repositorios: [], apelidos: [] },
  { nome: 'Intranet', cliente: 'OAB', escondido: true, pastas: { mac: '/u/oab/intranet' }, repositorios: ['intranet-backend', 'intranet-frontend'], apelidos: ['oab-intranet'] },
  { nome: 'Só VPS', cliente: null, escondido: false, pastas: { 'vps-dev': '/home/dev/projects/so-vps' }, repositorios: [], apelidos: [] },
];

test('raiasCandidatas: projeto sem repositórios é uma raia com o nome dele; com repositórios, uma por repositório', () => {
  assert.deepEqual(raiasCandidatas(CADASTRO), [
    { id: 'BETA', projeto: 'BETA', repositorio: '', nome: 'BETA', clones: { mac: '/u/onebeat/jaguar-beta', 'vps-dev': '/home/dev/projects/jaguar-beta' } },
    { id: 'intranet-backend', projeto: 'Intranet', repositorio: 'intranet-backend', nome: 'Intranet · intranet-backend', clones: { mac: '/u/oab/intranet/intranet-backend' } },
    { id: 'intranet-frontend', projeto: 'Intranet', repositorio: 'intranet-frontend', nome: 'Intranet · intranet-frontend', clones: { mac: '/u/oab/intranet/intranet-frontend' } },
    { id: 'Só VPS', projeto: 'Só VPS', repositorio: '', nome: 'Só VPS', clones: { 'vps-dev': '/home/dev/projects/so-vps' } },
  ]);
});

test('raiasDaMesa: só as chaves com Na Mesa cujo par existe no cadastro, na ordem gravada; o escondido fica', () => {
  const chaves = [
    { projeto: 'intranet', repositorio: 'INTRANET-FRONTEND', naMesa: true, vigiado: false, auto: true, ordem: 2 },
    { projeto: 'beta', repositorio: '', naMesa: true, vigiado: true, auto: true, ordem: 1 },
    { projeto: 'Intranet', repositorio: 'intranet-backend', naMesa: false, vigiado: false, auto: true, ordem: 0 },
    { projeto: 'Intranet', repositorio: '', naMesa: true, vigiado: false, auto: true, ordem: 0 },
    { projeto: 'Sumiu', repositorio: '', naMesa: true, vigiado: false, auto: true, ordem: 0 },
  ];
  const raias = raiasDaMesa(CADASTRO, chaves);
  assert.deepEqual(raias.map((r) => [r.id, r.vigiado, r.auto, r.ordem]), [['BETA', true, true, 1], ['intranet-frontend', false, true, 2]]);
  assert.equal(raiaPeloId(raias, 'beta').id, 'BETA');
  assert.equal(raiaPeloId(raias, 'intranet-backend'), null, 'fora da Mesa');
});

test('repositorioValido: vazio para o projeto sem repositórios, ou um dos repositórios dele', () => {
  assert.equal(repositorioValido(CADASTRO[0], ''), true);
  assert.equal(repositorioValido(CADASTRO[0], 'x'), false);
  assert.equal(repositorioValido(CADASTRO[1], 'Intranet-Backend'), true);
  assert.equal(repositorioValido(CADASTRO[1], ''), false);
  assert.equal(repositorioValido(CADASTRO[1], 3), false);
});
