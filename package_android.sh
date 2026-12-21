#!/bin/bash
# Φτιάχνει το πακέτο για Android (Termux) και το σερβίρει στο Wi-Fi για να το κατεβάσεις από το κινητό.
cd "$(dirname "$0")" || exit 1
cat > start_android.sh <<'EOF_A'
#!/data/data/com.termux/files/usr/bin/bash
cd "$(dirname "$0")" || exit 1
termux-wake-lock 2>/dev/null
nohup python3 serve.py 8081 > server.log 2>&1 &
PID=$!
sleep 1
kill -0 "$PID" 2>/dev/null && echo "$PID" > server.pid
termux-open-url "http://localhost:8081/" 2>/dev/null || echo "Άνοιξε στον browser: http://localhost:8081"
EOF_A
cat > stop_android.sh <<'EOF_A'
#!/data/data/com.termux/files/usr/bin/bash
cd "$(dirname "$0")" || exit 1
if [ -f server.pid ]; then kill "$(cat server.pid)" 2>/dev/null && echo "Ο server σταμάτησε."; rm -f server.pid; else echo "Ο server δεν έτρεχε."; fi
termux-wake-unlock 2>/dev/null
EOF_A
chmod +x start_android.sh stop_android.sh
python3 - <<'EOF_ZIP'
import glob, os, zipfile
files = set()
for pat in ('*.html', 'rtv-*.js', 'app.js', 'config.js', 'style.css', 'serve.py', 'icon.svg', 'greek.json', 'bumpers.json', 'start_android.sh', 'stop_android.sh'):
    files.update(glob.glob(pat))
files = sorted(f for f in files if not f.startswith('test_') and not f.endswith('.backup.html'))
with zipfile.ZipFile('retro-tv-gr-android.zip', 'w', zipfile.ZIP_DEFLATED) as z:
    for f in files:
        z.write(f)
print('retro-tv-gr-android.zip: %d αρχεία, %.1f MB' % (len(files), os.path.getsize('retro-tv-gr-android.zip') / 1e6))
if not os.path.exists('bumpers.json'):
    print('(σημείωση: δεν υπάρχει ακόμα bumpers.json, τρέξε python3 build_bumpers.py και ξανά αυτό το script)')
EOF_ZIP
mkdir -p /tmp/rtvgr_share && cp retro-tv-gr-android.zip /tmp/rtvgr_share/
IP=$(hostname -I | awk '{print $1}')
echo
echo "Στο κινητό (ίδιο Wi-Fi) άνοιξε:  http://$IP:9001/retro-tv-gr-android.zip"
echo "Όταν κατέβει, πάτα Ctrl+C εδώ."
cd /tmp/rtvgr_share && python3 -m http.server 9001
