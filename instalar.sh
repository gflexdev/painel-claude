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

# 1. Node 22.13 ou mais novo
if ! command -v node >/dev/null 2>&1; then
  if command -v brew >/dev/null 2>&1 && ask "Falta o Node.js. Instalar com o Homebrew agora? [S/n]" s; then
    brew install node
  else
    say "Instale o Node.js 22.13 ou mais novo (https://nodejs.org, versão LTS) e rode este script de novo."
    exit 1
  fi
fi
# Node 22.13 ou mais novo: o banco usa o node:sqlite, que existe sem flag a partir dele.
if ! node -e 'const [a, b] = process.versions.node.split(".").map(Number); process.exit(a > 22 || (a === 22 && b >= 13) ? 0 : 1)'; then
  say "O Node.js daqui é a versão $(node -v); o painel precisa da 22.13 ou mais nova. Atualize e rode de novo."
  exit 1
fi
say "✔ Node.js $(node -v)"

# 2. Claude Code
if [[ ! -d "$HOME/.claude" ]]; then
  say "Aviso: não achei ~/.claude. Instale o Claude Code e abra uma vez antes; os hooks vão para ~/.claude/settings.json."
  ask "Continuar mesmo assim? [s/N]" n || exit 1
fi

# 2b. O reinício derruba as sessões do motor com processo: a pergunta ou permissão na tela chega ao Claude como
#     negada e o turno em andamento para (scripts/em-curso.js). Sem resposta (sem terminal), não reinstala.
EM_CURSO="$(node "$SRC/scripts/em-curso.js" || true)"
if [[ -n "$EM_CURSO" ]]; then
  say "Atenção: reinstalar reinicia o painel, e estas sessões do motor morrem junto (pergunta pendente vira \"negado\"):"
  while IFS= read -r linha; do say "  • $linha"; done <<< "$EM_CURSO"
  ask "Reinstalar mesmo assim? [s/N]" n || { say "Nada mudou. Responda ou espere essas sessões e rode de novo."; exit 1; }
fi

# 3. Copia o app para um lugar fixo (a pasta baixada pode ser apagada depois)
if [[ "$DEST" != "$SRC" ]]; then
  mkdir -p "$DEST"
  rsync -a --delete \
    --exclude '.git' --exclude 'node_modules' --exclude 'dist' \
    --exclude 'docs/ideia-bancada.md' \
    --exclude 'firmware/.pio' --exclude 'firmware/include/secrets.h' \
    "$SRC/" "$DEST/"
  say "✔ app copiado para $DEST"
fi

# 3b. Dependências: só o Agent SDK (o motor de sessões). Sem os binários opcionais (~390 MB): o painel usa o
#     claude instalado.
( cd "$DEST" && npm ci --omit=dev --omit=optional --no-audit --no-fund >/dev/null ) \
  || { say "Não consegui instalar as dependências em $DEST (npm ci). Confira a internet e rode de novo."; exit 1; }
say "✔ dependências instaladas"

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

say
say "Pronto. Abra o painel:"
say "  neste Mac:  http://127.0.0.1:$PORT/?t=$TOKEN"
[[ -n "$LINK" ]] && say "  de fora:    $LINK (pareie o celular pelo QR dos Ajustes, no painel do Mac)"
say
say "Guarde o link: quem tiver o token pode aprovar comandos no seu Mac. Não compartilhe."
say "Sessões do Claude Code que já estavam abertas aparecem em até 1 min; mensagens, abrir e fechar sessões ficam desligados até você ligar em Ajustes, no painel do Mac."
