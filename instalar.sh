#!/bin/bash
# Instala o Painel Claude neste Mac, para o usuário que rodar. De dentro da pasta baixada:
#   bash instalar.sh            instala (ou atualiza) em ~/.local/share/painel-claude/app
#   bash instalar.sh --aqui     usa esta pasta mesmo (para quem mexe no código)
# Pode rodar de novo quantas vezes quiser: o token e as sessões ficam em ~/.config/painel-claude.
set -euo pipefail

SRC="$(cd "$(dirname "$0")" && pwd)"
DEST="${PAINEL_APP_DIR:-$HOME/.local/share/painel-claude/app}"
PORT="${PAINEL_PORT:-7777}"
[[ " $* " == *" --aqui "* ]] && DEST="$SRC"

say() { printf '%s\n' "$*"; }
ask() { # ask "pergunta" padrão(s|n) → 0 se sim
  local answer default="$2"
  read -r -p "$1 " answer || answer=""
  answer="$(printf '%s' "${answer:-$default}" | tr '[:upper:]' '[:lower:]')"
  [[ "$answer" == s* || "$answer" == y* ]]
}

[[ "$(uname)" == "Darwin" ]] || { say "Este instalador é para macOS."; exit 1; }

say "== Painel Claude =="

# 1. Node 20 ou mais novo
if ! command -v node >/dev/null 2>&1; then
  if command -v brew >/dev/null 2>&1 && ask "Falta o Node.js. Instalar com o Homebrew agora? [S/n]" s; then
    brew install node
  else
    say "Instale o Node.js 20 ou mais novo (https://nodejs.org, versão LTS) e rode este script de novo."
    exit 1
  fi
fi
NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
if (( NODE_MAJOR < 20 )); then
  say "O Node.js daqui é a versão $(node -v); o painel precisa da 20 ou mais nova. Atualize e rode de novo."
  exit 1
fi
say "✔ Node.js $(node -v)"

# 2. Claude Code
if [[ ! -d "$HOME/.claude" ]]; then
  say "Aviso: não achei ~/.claude. Instale o Claude Code e abra uma vez antes; os hooks vão para ~/.claude/settings.json."
  ask "Continuar mesmo assim? [s/N]" n || exit 1
fi

# 3. Copia o app para um lugar fixo (a pasta baixada pode ser apagada depois)
if [[ "$DEST" != "$SRC" ]]; then
  mkdir -p "$DEST"
  rsync -a --delete \
    --exclude '.git' --exclude 'node_modules' --exclude 'dist' \
    --exclude 'docs/ideia-bancada.md' \
    --exclude 'firmware/.pio' --exclude 'firmware/include/secrets.h' \
    --exclude 'widget-mac/build' \
    "$SRC/" "$DEST/"
  say "✔ app copiado para $DEST"
fi

# 4. Hooks, status line e serviço (sobe com o Mac e reinicia se cair)
cd "$DEST"
FLAGS=()
for flag in "$@"; do
  case "$flag" in --sem-servico|--sem-statusline) FLAGS+=("$flag") ;; esac
done
node scripts/install.js ${FLAGS[@]+"${FLAGS[@]}"}

TOKEN="$(node -e 'process.stdout.write(JSON.parse(require("fs").readFileSync(require("os").homedir()+"/.config/painel-claude/config.json","utf8")).token)')"
LINK=""

# 5. Acesso de fora pelo túnel da Cloudflare (ADR 0004): o celular usa o Endereço do painel e pareia pelo QR dos
#    Ajustes. O túnel e o Access são criados uma vez (veja docs/acesso-de-fora-plano.md, parte 0) e ligados com
#    node scripts/tunel.js ligar; daí em diante este instalador mantém o serviço.
TUNNEL_HOST="$(node -e 'const c=JSON.parse(require("fs").readFileSync(require("os").homedir()+"/.config/painel-claude/config.json","utf8"));process.stdout.write(c.tunnel?.host||"")')"
if [[ -n "$TUNNEL_HOST" ]]; then
  LINK="https://$TUNNEL_HOST"
  say "✔ acesso de fora pelo túnel da Cloudflare: $LINK (pede o seu login no Access)"
  say "  Para parear o celular sem copiar o token: painel no Mac → Ajustes (⚙) → Parear um aparelho."
else
  say "• sem acesso de fora: o painel abre neste Mac e na rede local. Para o celular de qualquer lugar, veja"
  say "  \"Abrir no celular\" no README (túnel da Cloudflare)."
fi

# 6. Widget do Mac (opcional, precisa do Xcode e do XcodeGen)
if [[ -d widget-mac ]] && command -v xcodebuild >/dev/null 2>&1 && command -v xcodegen >/dev/null 2>&1; then
  say
  if ask "Compilar e instalar o widget do Mac (leva uns minutos)? [s/N]" n; then
    bash widget-mac/instalar.sh
  fi
fi

say
say "Pronto. Abra o painel:"
say "  neste Mac:  http://127.0.0.1:$PORT/?t=$TOKEN"
[[ -n "$LINK" ]] && say "  de fora:    $LINK (pareie o celular pelo QR dos Ajustes, no painel do Mac)"
say
say "Guarde o link: quem tiver o token pode aprovar comandos no seu Mac. Não compartilhe."
say "Sessões do Claude Code que já estavam abertas aparecem em até 1 min; mensagens, abrir e fechar sessões ficam desligados até você ligar em Ajustes, no painel do Mac."
