#!/bin/bash
# Publica a main do GitHub no Mac do painel (o mac-m4). Quem chama é o passo deploy do Woodpecker
# (.woodpecker/ci.yaml), pela chave woodpecker-painel-deploy, que no authorized_keys só atualiza o clone e roda este script (ADR 0012).
# À mão, no mac-m4:  bash ~/.local/share/painel-claude/fonte/scripts/publicar.sh
#
# Usa um clone só dele (~/.local/share/painel-claude/fonte), sempre igual à origin/main, e não o checkout de trabalho.
# O instalar.sh roda sem terminal: com sessão do motor em curso ele recusa, nada muda e o passo fica vermelho.
# O fim do instalar.sh mostra o link com o token do painel: essa linha não sai daqui (o log do CI fica guardado).
# Tudo entre chaves: o bash lê o bloco inteiro antes de rodar, então o reset que troca este arquivo não o atrapalha.
{
  # O ssh do comando forçado traz só o PATH do sistema; o node e o npm vêm do nvm (que não aguenta o set -u).
  export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
  # shellcheck source=/dev/null
  . "$HOME/.nvm/nvm.sh" >/dev/null 2>&1 || true
  set -euo pipefail

  FONTE="${PAINEL_FONTE:-$HOME/.local/share/painel-claude/fonte}"
  [ -d "$FONTE/.git" ] || git clone -q --branch main git@github.com:gflexdev/painel-claude.git "$FONTE"
  git -C "$FONTE" fetch -q origin main
  git -C "$FONTE" reset -q --hard origin/main
  git -C "$FONTE" clean -qfdx
  echo "main em $(git -C "$FONTE" log --oneline -1)"

  bash "$FONTE/instalar.sh" </dev/null 2>&1 | sed -e '/[?&]t=/d'
  exit 0
}
