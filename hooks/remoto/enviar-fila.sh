#!/bin/sh
# Manda ao painel, na ordem, os eventos que o evento.sh deixou na fila. Uma instância por vez (trava por diretório,
# que funciona no Linux e no macOS); quem chega com a trava ocupada espera e drena o que sobrar, então nenhum
# evento fica parado. Evento que não foi aceito (Mac fora do ar, rede) é descartado, como sempre foi.
#   enviar-fila.sh [prazo-em-segundos]   com prazo, para de mandar quando ele acaba (o permissao.sh usa 3 s)
CONF="${PAINEL_REMOTO_DIR:-$HOME/.config/painel-claude}"
URL=$(sed -n 's/^PAINEL_URL=//p' "$CONF/remoto.conf" 2>/dev/null)
[ -n "$URL" ] && [ -r "$CONF/remoto.header" ] || exit 0
FILA="$CONF/fila"
TRAVA="$FILA/.trava"
[ -d "$FILA" ] || exit 0
case "$URL" in https://*) LIMITE=2 ;; *) LIMITE=1 ;; esac
PRAZO=""
[ -n "${1:-}" ] && PRAZO=$(( $(date +%s) + $1 ))

ESPERAS=0
until mkdir "$TRAVA" 2>/dev/null; do
  # Trava de mais de 1 min é de um envio que morreu no meio: solta.
  [ -n "$(find "$TRAVA" -maxdepth 0 -mmin +1 2>/dev/null)" ] && rmdir "$TRAVA" 2>/dev/null && continue
  ESPERAS=$((ESPERAS + 1))
  [ "$ESPERAS" -ge 300 ] && exit 0
  [ -n "$PRAZO" ] && [ "$(date +%s)" -ge "$PRAZO" ] && exit 0
  sleep 0.1
done
trap 'rmdir "$TRAVA" 2>/dev/null' EXIT INT TERM

while :; do
  [ -n "$PRAZO" ] && [ "$(date +%s)" -ge "$PRAZO" ] && break
  PROXIMO=$(ls "$FILA" 2>/dev/null | grep '\.json$' | sort | head -n 1)
  [ -n "$PROXIMO" ] || break
  ARQUIVO="$FILA/$PROXIMO"
  RESPOSTA=$(curl -s -f --connect-timeout "$LIMITE" -m "$LIMITE" -X POST \
    -H 'Content-Type: application/json' -H "@$CONF/remoto.header" \
    --data-binary @"$ARQUIVO" "$URL/remote/hook" 2>/dev/null)
  case "$RESPOSTA" in
    *'"transcript":true'*)
      if command -v jq >/dev/null 2>&1; then
        CAMPOS=$(jq -r '[.session_id // "", .transcript_path // ""] | @tsv' "$ARQUIVO" 2>/dev/null)
        SID=$(printf '%s' "$CAMPOS" | cut -f1)
        CAMINHO=$(printf '%s' "$CAMPOS" | cut -f2-)
        if [ -n "$SID" ] && [ -n "$CAMINHO" ]; then
          ( "$(dirname "$0")/transcript.sh" "$SID" "$CAMINHO" </dev/null >/dev/null 2>&1 & )
        fi
      fi
      ;;
  esac
  rm -f "$ARQUIVO"
done
exit 0
