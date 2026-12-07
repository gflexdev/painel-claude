#!/bin/sh
# Hook do Claude Code numa máquina remota (ex.: vps-dev): repassa o evento ao painel no Mac pelo Túnel da Cloudflare.
# Nunca falha nem segura o Claude: grava o evento numa fila local e sai na hora; o enviar-fila.sh manda em segundo
# plano, na ordem (pelo Túnel, cada envio leva ~0,7 s). Saída sempre 0.
# Sessão aberta pelo motor do painel (pelo ssh): ele já manda os eventos e os pedidos dela; aqui sai na hora.
[ -n "$PAINEL_MOTOR" ] && exit 0
CONF="${PAINEL_REMOTO_DIR:-$HOME/.config/painel-claude}"
URL=$(sed -n 's/^PAINEL_URL=//p' "$CONF/remoto.conf" 2>/dev/null)
[ -n "$URL" ] && [ -r "$CONF/remoto.header" ] || { cat >/dev/null; exit 0; }
FILA="$CONF/fila"
mkdir -p "$FILA" 2>/dev/null || { cat >/dev/null; exit 0; }

# Nome que ordena no tempo: nanossegundos (GNU date; no macOS, pelo perl) e o PID para não colidir.
AGORA=$(date +%s%N)
case "$AGORA" in *N | '') AGORA=$(perl -MTime::HiRes=time -e 'printf "%d", time * 1e9' 2>/dev/null) ;; esac
NOME=$(printf '%020d-%07d' "${AGORA:-0}" "$$")
cat > "$FILA/.$NOME.tmp" && mv "$FILA/.$NOME.tmp" "$FILA/$NOME.json"

# Em segundo plano, sem stdin/stdout herdados: o Claude não espera por ele.
( "$(dirname "$0")/enviar-fila.sh" </dev/null >/dev/null 2>&1 & )
exit 0
