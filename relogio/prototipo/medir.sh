#!/usr/bin/env bash
# PROTÓTIPO DESCARTÁVEL (#64): compila uma variante, roda no simulador do fr165 e guarda o console em
# relogio/bin/prototipo-<variante>.log (as linhas MEM trazem a memória do app e o pico).
# Uso: relogio/prototipo/medir.sh base|g-cor|g-paleta|p-cor|p-paleta [segundos]   (padrão: 35 s)
# Sem rede e sem token: as constantes são de mentira, como no scripts/test.sh.
set -euo pipefail
VARIANTE="${1:?uso: medir.sh base|g-cor|g-paleta|p-cor|p-paleta [segundos]}"
SEGUNDOS="${2:-35}"
source "$(dirname "$0")/../scripts/sdk-env.sh"

if [[ ! -f "$SEGREDOS" ]]; then
    mkdir -p "$(dirname "$SEGREDOS")"
    printf '%s\n' '// Constantes de mentira (protótipo #64). A build de verdade regrava (scripts/build.sh).' \
        'import Toybox.Lang;' 'module Segredos {' \
        '    const URL as String = "https://painel.invalid";' \
        '    const TOKEN as String = "sem-token";' \
        '    const CF_ID as String = "";' \
        '    const CF_SECRET as String = "";' '}' > "$SEGREDOS"
fi

SAIDA="$APP_DIR/bin/Prototipo-$VARIANTE-$DEVICE.prg"
LOG="$APP_DIR/bin/prototipo-$VARIANTE.log"
mkdir -p "$APP_DIR/bin"
"$SDK_BIN/monkeyc" \
    --jungles "$APP_DIR/prototipo/$VARIANTE.jungle" \
    --device "$DEVICE" \
    --output "$SAIDA" \
    --private-key "$DEVELOPER_KEY" \
    --warn
echo "PRG: $(wc -c < "$SAIDA") bytes"

# Simulador novo a cada variante: com o mesmo app id, o simulador já aberto não troca o .prg (o monkeydo fica mudo).
pkill -f "ConnectIQ.app/Contents/MacOS/simulator" 2>/dev/null && sleep 2 || true
"$APP_DIR/scripts/abrir-simulador.sh"
"$SDK_BIN/monkeydo" "$SAIDA" "$DEVICE" > "$LOG" 2>&1 &
MONKEYDO=$!
sleep "$SEGUNDOS"
kill "$MONKEYDO" 2>/dev/null || true
# O monkeydo é um script que deixa o java filho vivo; sem matar, a próxima variante não entra no simulador.
pkill -f "MonkeyDoDeux -f $SAIDA" 2>/dev/null || true
grep -E '^(MEM|SPRITES|POOL)' "$LOG" || { echo "sem linhas MEM; veja $LOG" >&2; exit 1; }
