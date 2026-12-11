#!/usr/bin/env node
// O jp falso dos testes da Mesa: quem responde é o jp-falso.mjs, na raiz da fixture.
import { rodar } from '../../../jp-falso.mjs';

rodar('train', process.argv.slice(2));
