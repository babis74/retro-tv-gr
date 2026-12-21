#!/bin/bash
DIR="$(cd "$(dirname "$0")" && pwd)"
PORT=8081
URL="http://localhost:$PORT/"
cd "$DIR" || exit 1
if [ ! -f greek.json ] && command -v notify-send >/dev/null; then
  notify-send "RETRO TV ΕΛΛΑΔΑ" "Δεν υπάρχει greek.json. Τρέξε: python3 build_greek.py"
fi
if ! ss -ltn 2>/dev/null | grep -q ":$PORT "; then
  nohup python3 "$DIR/serve.py" $PORT > "$DIR/server.log" 2>&1 &
  for i in $(seq 1 30); do
    ss -ltn 2>/dev/null | grep -q ":$PORT " && break
    sleep 0.2
  done
fi
xdg-open "$URL" >/dev/null 2>&1 || firefox "$URL" >/dev/null 2>&1 &
