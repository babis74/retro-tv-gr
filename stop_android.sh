#!/data/data/com.termux/files/usr/bin/bash
cd "$(dirname "$0")" || exit 1
if [ -f server.pid ]; then kill "$(cat server.pid)" 2>/dev/null && echo "Ο server σταμάτησε."; rm -f server.pid; else echo "Ο server δεν έτρεχε."; fi
termux-wake-unlock 2>/dev/null
