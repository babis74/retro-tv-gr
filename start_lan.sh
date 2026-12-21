#!/bin/bash
# Ανοίγει την τηλεόραση στο τοπικό δίκτυο (Wi-Fi), ώστε να τη δεις από οποιοδήποτε κινητό (Android, iPhone).
DIR="$(cd "$(dirname "$0")" && pwd)"
PORT=8081
cd "$DIR" || exit 1
pkill -f "retro-tv-gr/serve.py" 2>/dev/null
sleep 0.5
nohup python3 "$DIR/serve.py" $PORT --lan > "$DIR/server.log" 2>&1 &
sleep 1
IP=$(hostname -I | awk '{print $1}')
echo
echo "Στο κινητό (ΙΔΙΟ Wi-Fi) άνοιξε τον browser και γράψε:"
echo
echo "     http://$IP:$PORT/"
echo
echo "Για σταμάτημα: ~/retro-tv-gr/stop.sh"
