#!/bin/bash
# Tira o Painel Claude deste Mac: hooks, status line (volta a sua de antes) e o serviço.
#   bash desinstalar.sh           mantém o token e o histórico em ~/.config/painel-claude
#   bash desinstalar.sh --tudo    apaga também o app copiado e ~/.config/painel-claude
set -euo pipefail

APP="${PAINEL_APP_DIR:-$HOME/.local/share/painel-claude/app}"
HERE="$(cd "$(dirname "$0")" && pwd)"
[[ -f "$APP/scripts/uninstall.js" ]] || APP="$HERE"

node "$APP/scripts/uninstall.js"

if [[ " $* " == *" --tudo "* ]]; then
  rm -rf "$HOME/.local/share/painel-claude" "$HOME/.config/painel-claude"
  echo "✔ app e dados apagados"
fi
echo "O túnel e o app do Access continuam na sua conta da Cloudflare; apague por lá se não for usar mais."
echo "Se você instalou o widget do Mac numa versão antiga, apague ~/Applications/Painel Claude.app."
