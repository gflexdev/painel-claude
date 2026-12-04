#!/bin/sh
# Capturas dos quatro estados do widget (normal, esperando você, sem sessão, sem conexão) nos três tamanhos, sem
# Xcode: compila as telas com o swiftc das Command Line Tools e desenha com o ImageRenderer.
# Uso: ./previas.sh [pasta de saída, padrão build/previas]
set -eu
cd "$(dirname "$0")"
SAIDA="${1:-build/previas}"
BIN="$(mktemp -d)"
trap 'rm -rf "$BIN"' EXIT
# Pacote.swift fica de fora: o @main da extensão não entra no programa das prévias.
swiftc -swift-version 5 -target "$(uname -m)-apple-macos14.0" -o "$BIN/previas" \
  Shared/*.swift $(ls Widget/*.swift | grep -v Pacote.swift) Previas/main.swift
"$BIN/previas" "$SAIDA"
