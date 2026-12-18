#!/bin/sh
# Guarda a Chave de aparelho (service token do Cloudflare Access) de um aparelho, sem mostrá-la na tela.
#   scripts/chave-aparelho.sh relogio|bancada|vps-dev|macbook
# Pede o Client ID e o Client Secret (cole e aperte Enter; nada aparece) e grava em
# ~/.config/painel-claude/chaves/<aparelho>.env (0600), que os scripts de build e de instalação leem.
set -eu

APARELHO="${1:-}"
case "$APARELHO" in
  relogio|bancada|vps-dev|macbook) ;;
  *) echo "uso: $0 relogio|bancada|vps-dev|macbook" >&2; exit 2 ;;
esac

DIR="${PAINEL_DIR:-$HOME/.config/painel-claude}/chaves"
ARQ="$DIR/$APARELHO.env"
umask 077
mkdir -p "$DIR"

ler() {
  printf '%s: ' "$1" >&2
  stty -echo 2>/dev/null || true
  IFS= read -r valor
  stty echo 2>/dev/null || true
  printf '\n' >&2
  printf '%s' "$valor" | tr -d '[:space:]'
}

ID=$(ler "Client ID")
SEGREDO=$(ler "Client Secret")

case "$ID" in *.access) ;; *) echo "o Client ID termina em .access; confira o que foi colado" >&2; exit 1 ;; esac
[ "${#SEGREDO}" -ge 32 ] || { echo "o Client Secret parece curto demais; confira o que foi colado" >&2; exit 1; }

printf 'CF_ACCESS_CLIENT_ID=%s\nCF_ACCESS_CLIENT_SECRET=%s\n' "$ID" "$SEGREDO" > "$ARQ.tmp"
chmod 600 "$ARQ.tmp"
mv "$ARQ.tmp" "$ARQ"
echo "guardada em $ARQ"
