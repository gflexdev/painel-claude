#!/bin/sh
# O jp falso dos testes da Mesa: como o de verdade, grava o `validated` pelo event.sh.
PR="$1"; shift
exec sh "$(dirname "$0")/../../../scripts/lib/event.sh" "$PR" validated "$@"
