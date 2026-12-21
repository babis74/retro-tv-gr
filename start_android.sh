#!/data/data/com.termux/files/usr/bin/bash
cd "$(dirname "$0")" || exit 1
termux-wake-lock 2>/dev/null
nohup python3 serve.py 8081 > server.log 2>&1 &
PID=$!
sleep 1
kill -0 "$PID" 2>/dev/null && echo "$PID" > server.pid
termux-open-url "http://localhost:8081/" 2>/dev/null || echo "Άνοιξε στον browser: http://localhost:8081"
