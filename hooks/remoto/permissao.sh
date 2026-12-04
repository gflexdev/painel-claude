#!/bin/sh
# Hook PermissionRequest numa máquina remota: pergunta ao painel no Mac e espera o toque em Permitir/Negar.
# O diálogo de lá aparece ao mesmo tempo; quem responder primeiro vale.
# Mac fora do ar: desiste logo, sem imprimir nada (fica valendo o diálogo). -f: erro HTTP não vira saída.
#
# Dois jeitos, conforme o remoto.conf:
# - pela tailnet: um POST que fica esperando a decisão (até 590 s);
# - PAINEL_PERMISSAO=fatias (pelo Túnel da Cloudflare, ADR 0003): a Cloudflare corta uma resposta que fica ~125 s sem
#   dado, então registra o pedido e pergunta em fatias de até 55 s. Sem perguntas, o painel tira o pedido da tela.
CONF="${PAINEL_REMOTO_DIR:-$HOME/.config/painel-claude}"
URL=$(sed -n 's/^PAINEL_URL=//p' "$CONF/remoto.conf" 2>/dev/null)
MODO=$(sed -n 's/^PAINEL_PERMISSAO=//p' "$CONF/remoto.conf" 2>/dev/null)
[ -n "$URL" ] && [ -r "$CONF/remoto.header" ] || { cat >/dev/null; exit 0; }

# Os eventos de antes (o PreToolUse deste pedido) vão primeiro, senão chegariam depois e tirariam a sessão de
# "esperando você". Prazo de 3 s para não segurar o pedido se a fila estiver presa.
"$(dirname "$0")/enviar-fila.sh" 3 </dev/null >/dev/null 2>&1

if [ "$MODO" != "fatias" ]; then
  curl -s -f --connect-timeout 1 -m 590 -X POST \
    -H 'Content-Type: application/json' -H "@$CONF/remoto.header" \
    --data-binary @- "$URL/remote/permission" 2>/dev/null
  exit 0
fi

INICIO=$(curl -s -f --connect-timeout 2 -m 10 -X POST \
  -H 'Content-Type: application/json' -H "@$CONF/remoto.header" \
  --data-binary @- "$URL/remote/permission/start" 2>/dev/null)
ID=$(printf '%s' "$INICIO" | sed -n 's/.*"id":"\([A-Za-z0-9_-]*\)".*/\1/p')
[ -n "$ID" ] || exit 0

RESPOSTA=$(mktemp "${TMPDIR:-/tmp}/painel-permissao.XXXXXX") || exit 0
trap 'rm -f "$RESPOSTA"' EXIT INT TERM
LIMITE=$(( $(date +%s) + 585 ))
FALHAS=0
while [ "$(date +%s)" -lt "$LIMITE" ]; do
  CODIGO=$(curl -s -o "$RESPOSTA" -w '%{http_code}' --connect-timeout 2 -m 70 \
    -H "@$CONF/remoto.header" "$URL/remote/permission/$ID?wait=55" 2>/dev/null)
  case "$CODIGO" in
    200) cat "$RESPOSTA"; exit 0 ;;
    204) FALHAS=0 ;;
    000 | 5*)
      # Rede piscou ou o Mac sumiu: tenta mais duas vezes antes de deixar o diálogo de lá valendo.
      FALHAS=$((FALHAS + 1))
      [ "$FALHAS" -ge 3 ] && exit 0
      sleep 2
      ;;
    *) exit 0 ;;
  esac
done
exit 0
