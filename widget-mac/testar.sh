#!/bin/sh
# Testes das partes puras do widget (Shared/Aparencia.swift), sem Xcode: compila com o swiftc das Command Line
# Tools e roda. Uso: ./testar.sh
set -eu
cd "$(dirname "$0")"
SAIDA="$(mktemp -d)"
trap 'rm -rf "$SAIDA"' EXIT
swiftc -swift-version 5 -target "$(uname -m)-apple-macos14.0" -o "$SAIDA/testes" \
  Shared/Modelo.swift Shared/Aparencia.swift Testes/*.swift
"$SAIDA/testes"
