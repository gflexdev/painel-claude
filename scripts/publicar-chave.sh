#!/bin/bash
# A chave do deploy do painel pelo Woodpecker (ADR 0012), do jeito do scripts/16 do gflexdev/vps-development.
# Roda num Mac com os aliases ssh `vps-dev` e `mac-m4` e o `gh` logado:  bash scripts/publicar-chave.sh
#
# 1. Ativa o gflexdev/painel-claude no Woodpecker da vps-dev (cria o webhook no GitHub), se ainda não estiver.
# 2. Gera a chave na vps-dev e põe a pública no authorized_keys do mac-m4, presa ao scripts/publicar.sh e só vinda do
#    IP da vps-dev no tailnet. Sem shell, sem pty, sem túnel.
# 3. Grava a privada no segredo mac_m4_deploy_key do repo (evento push, imagem appleboy/drone-ssh) e apaga a cópia da
#    vps-dev. A privada não passa por este Mac.
# Idempotente. Rotacionar: `woodpecker-cli repo secret rm --repository gflexdev/painel-claude --name mac_m4_deploy_key`
# na vps-dev e rodar de novo (a linha do authorized_keys é trocada pelo comentário). Revogar: apagar no mac-m4 a linha
# que termina em woodpecker-painel-deploy.
set -euo pipefail

REPO="gflexdev/painel-claude"
SEGREDO="mac_m4_deploy_key"
COMENTARIO="woodpecker-painel-deploy"
VPS_TAILNET_IP="100.75.63.114"
CLI="~/.local/bin/woodpecker-cli"
# Atualiza o clone antes: assim roda sempre o publicar.sh da main nova (e o primeiro deploy acha o script).
COMANDO='cd $HOME/.local/share/painel-claude/fonte && git fetch -q origin main && git reset -q --hard origin/main && exec /bin/bash scripts/publicar.sh'

log() { printf '\n==> %s\n' "$*"; }

log "Woodpecker: $REPO ativo"
if ssh vps-dev "$CLI repo show $REPO >/dev/null 2>&1"; then
  echo "  já ativo"
else
  ssh vps-dev "$CLI repo add $(gh api "repos/$REPO" --jq .id)" | sed 's/^/  /'
fi

log "Woodpecker: segredo $SEGREDO"
if ssh vps-dev "$CLI repo secret ls --repository $REPO 2>/dev/null | grep -q $SEGREDO"; then
  echo "  já existe; nada a fazer"
  exit 0
fi

log "mac-m4: o clone do publicar.sh (o comando forçado aponta para ele)"
ssh mac-m4 'f=~/.local/share/painel-claude/fonte; [ -d "$f/.git" ] || git clone -q --branch main git@github.com:gflexdev/painel-claude.git "$f"; git -C "$f" log --oneline -1'

pub=$(ssh vps-dev "d=~/.local/state/woodpecker-deploy/$COMENTARIO; mkdir -p -m 700 \$d
  [ -f \$d/id_ed25519 ] || ssh-keygen -q -t ed25519 -N '' -C $COMENTARIO -f \$d/id_ed25519; cat \$d/id_ed25519.pub")
pub="${pub% *}"

log "mac-m4: authorized_keys (só o publicar.sh, só do IP da vps-dev)"
printf '%s\n' "from=\"$VPS_TAILNET_IP\",restrict,command=\"$COMANDO\" $pub $COMENTARIO" |
  ssh mac-m4 "
    f=\$HOME/.ssh/authorized_keys; read -r line
    grep -v ' $COMENTARIO\$' \"\$f\" > \"\$f.tmp\" || true
    printf '%s\n' \"\$line\" >> \"\$f.tmp\" && chmod 600 \"\$f.tmp\" && mv \"\$f.tmp\" \"\$f\"
    grep ' $COMENTARIO\$' \"\$f\" | ssh-keygen -lf - | sed 's/^/  /'"

log "Woodpecker: grava a privada e apaga a cópia da vps-dev"
ssh vps-dev "d=~/.local/state/woodpecker-deploy/$COMENTARIO
  $CLI repo secret add --repository $REPO --name $SEGREDO \
    --value @\$d/id_ed25519 --event push --image appleboy/drone-ssh >/dev/null &&
  shred -u \$d/id_ed25519 && rm -rf \$d && echo '  segredo gravado, chave apagada da vps-dev'"
