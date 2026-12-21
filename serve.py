#!/usr/bin/env python3
"""Τοπικός server. Χρήση:  python3 serve.py [πόρτα] [--lan]
   --lan : ακούει σε όλο το δίκτυο, ώστε να ανοίγει και από άλλο κινητό/υπολογιστή (http://IP:8081)"""
import http.server, socketserver, os, sys
args = [a for a in sys.argv[1:] if not a.startswith('--')]
PORT = int(args[0]) if args and args[0].isdigit() else 8081
HOST = '0.0.0.0' if '--lan' in sys.argv else '127.0.0.1'
os.chdir(os.path.dirname(os.path.abspath(__file__)))

class H(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store, must-revalidate")
        super().end_headers()
    def log_message(self, *a):
        pass

socketserver.ThreadingTCPServer.allow_reuse_address = True
with socketserver.ThreadingTCPServer((HOST, PORT), H) as s:
    s.serve_forever()
