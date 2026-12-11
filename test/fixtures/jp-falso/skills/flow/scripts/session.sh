#!/bin/sh
# O jp falso dos testes da Mesa: quem responde é o jp-falso.mjs, na raiz da fixture.
exec node "$(dirname "$0")/../../../jp-falso.mjs" registro "$@"
