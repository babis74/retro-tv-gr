#!/usr/bin/env python3
"""RETRO TV ΕΛΛΑΔΑ: διαφημιστικά διαλείμματα (bumpers) -> bumpers.json
Βρίσκει σύντομα βίντεο (8-35'', κατά προτίμηση 10-30'') με παλιές διαφημίσεις και σήματα σταθμών, ανά δεκαετία.
Χρησιμοποιεί τις συναρτήσεις και το cache του build_greek.py (ίδιος φάκελος).
Χρήση:
  python3 build_bumpers.py            πλήρες
  python3 build_bumpers.py --quick    γρήγορη δοκιμή
  python3 build_bumpers.py --sample   τίτλοι ανά δεκαετία (έλεγχος ποιότητας)
"""
import json, os, random, sys, time
from concurrent.futures import ThreadPoolExecutor

HERE = os.path.dirname(os.path.abspath(__file__))
os.chdir(HERE)
sys.path.insert(0, HERE)
import build_greek as bg

# ---- ΡΥΘΜΙΣΕΙΣ ----
MIN_LEN, MAX_LEN = 8, 35          # δευτερόλεπτα (αποδεκτό εύρος)
PREFER = (10, 30)                 # προτιμώμενο εύρος: μπαίνουν πρώτα
MAX_PER_DECADE = 80
REQUIRE_GREEK = True              # ο τίτλος πρέπει να έχει ελληνικά γράμματα
WORKERS = 5
DECADES = [1970, 1980, 1990, 2000]
TERMS = ["ελληνική διαφήμιση", "διαφημιστικό σποτ", "παλιά ελληνική διαφήμιση",
         "σήμα σταθμού", "ΕΡΤ σήμα αρχή εκπομπής", "διαφήμιση τηλεόραση"]
# -------------------

ARGS = set(sys.argv[1:])
OUT = "bumpers.json"

def sample():
    try:
        d = json.load(open(OUT, encoding="utf-8"))["bumpers"]
    except Exception as e:
        print("Δεν υπάρχει bumpers.json ακόμα: %s" % e)
        return
    for dec in DECADES:
        its = d.get(str(dec), [])
        print("\n== %ds (%d διαλείμματα)" % (dec, len(its)))
        for i in random.sample(its, min(10, len(its))):
            print("   - [%2ds] %s" % (i["dur"], i["title"]))

def main():
    if "--sample" in ARGS:
        sample()
        return
    for n in ("search", "primary_decade", "greek_ok", "embeddable"):
        if not hasattr(bg, n):
            print("Το build_greek.py δεν έχει τη συνάρτηση '%s'. Χρειάζεται η τελευταία έκδοση." % n)
            return
    if bg.YT is None:
        print("Δεν βρέθηκε το yt-dlp (τρέξε πρώτα το build_greek.py ή κατέβασε το yt-dlp).")
        return
    quick = "--quick" in ARGS
    emb_path = os.path.join(bg.CACHE, "embed.json")
    os.makedirs(bg.CACHE, exist_ok=True)
    try:
        EMB = json.load(open(emb_path, encoding="utf-8"))
    except Exception:
        EMB = {}

    per, appear = {}, {}
    for dec in DECADES:
        years = [dec + 2, dec + 5, dec + 8] if quick else list(range(dec, dec + 10))
        terms = TERMS[:2] if quick else TERMS
        queries = ["%s %d" % (t, y) for y in years for t in terms]
        print("[%ds] ψάχνω (%d αναζητήσεις)..." % (dec, len(queries)), flush=True)
        with ThreadPoolExecutor(WORKERS) as ex:
            results = list(ex.map(bg.search, queries))
        cands, raw = [], 0
        for r in results:
            for n in r["res"]:
                raw += 1
                if MIN_LEN <= n["dur"] <= MAX_LEN:
                    cands.append(n)
                    appear.setdefault((n["src"], n["id"]), set()).add(dec)
        per[dec] = (cands, raw)

    out = {}
    for dec in DECADES:
        cands, raw = per[dec]
        c1 = [n for n in cands if not REQUIRE_GREEK or bg.greek_ok(n["title"])]
        c2 = []
        for n in c1:
            pd = bg.primary_decade(n["title"])
            if pd == dec or (pd is None and appear.get((n["src"], n["id"])) == {dec}):
                c2.append(n)
        seen, c3 = set(), []
        for n in c2:
            k = (n["src"], n["id"])
            if k not in seen:
                seen.add(k)
                c3.append(n)
        c3.sort(key=lambda n: (not (PREFER[0] <= n["dur"] <= PREFER[1]), -n.get("views", 0)))
        pool = c3[:MAX_PER_DECADE * 2]
        need = [n["id"] for n in pool if n["src"] == "yt" and n["id"] not in EMB]
        if need:
            with ThreadPoolExecutor(12) as ex:
                for vid, ok in zip(need, ex.map(bg.embeddable, need)):
                    if ok is not None:
                        EMB[vid] = ok
            with open(emb_path, "w", encoding="utf-8") as f:
                json.dump(EMB, f)
        final = [n for n in pool if not (n["src"] == "yt" and EMB.get(n["id"]) is False)][:MAX_PER_DECADE]
        out[str(dec)] = [{"src": n["src"], "id": n["id"], "title": n["title"], "dur": n["dur"]} for n in final]
        print("[%ds] σύντομα %d → ελληνικά %d → δεκαετία %d → μοναδικά %d | ΤΕΛΙΚΑ %d διαλείμματα"
              % (dec, len(cands), len(c1), len(c2), len(c3), len(final)), flush=True)
        with open("bumpers.tmp.json", "w", encoding="utf-8") as f:
            json.dump({"generated": int(time.time()), "bumpers": out}, f, ensure_ascii=False)
        os.replace("bumpers.tmp.json", OUT)
    print("\nΈτοιμο! Έλεγχος:  python3 build_bumpers.py --sample")

if __name__ == "__main__":
    main()
