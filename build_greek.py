#!/usr/bin/env python3
"""RETRO TV ΕΛΛΑΔΑ: φτιάχνει το greek.json από YouTube/Dailymotion (yt-dlp, μόνο metadata).
Χρήση:
  python3 build_greek.py               πλήρες build (αναζήτηση + playlists + greek_sources.txt)
  python3 build_greek.py --quick       γρήγορη δοκιμή (λίγα έτη/όροι ανά δεκαετία)
  python3 build_greek.py --manual-only μόνο οι πηγές του greek_sources.txt
  python3 build_greek.py --status      πίνακας: πόσα βίντεο έχει κάθε δεκαετία × κατηγορία
  python3 build_greek.py --sample      8 τυχαίοι τίτλοι από κάθε κανάλι (έλεγχος ποιότητας)
"""
import hashlib, json, os, random, re, shutil, subprocess, sys, time, unicodedata
import urllib.error, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor

HERE = os.path.dirname(os.path.abspath(__file__))
os.chdir(HERE)

# ---- ΡΥΘΜΙΣΕΙΣ ----
YEAR_MODE = "strict"        # "strict": ο τίτλος πρέπει να δηλώνει τη δεκαετία (έτος, '80, 80s, "δεκαετία του 80") | "off"
CATEGORY_MODE = "strict"    # "strict": ο τίτλος πρέπει να έχει λέξεις της κατηγορίας | "off"
REQUIRE_GREEK = True        # ο τίτλος πρέπει να έχει ελληνικά γράμματα (όχι για greek_sources.txt)
USE_PLAYLIST_CONTEXT = True # τα βίντεο playlist παίρνουν δεκαετία/κατηγορία από τον τίτλο του playlist
PLAYLISTS = True            # αναζήτηση και άνοιγμα playlists
MIN_LEN = 60                # δευτερόλεπτα
MAX_LEN = 3 * 3600
MOVIE_MIN = 2400            # οι "Ταινίες" πρέπει να διαρκούν τουλάχιστον 40 λεπτά
MAX_PER_CHANNEL = 200
SEARCH_RESULTS = 50
PL_TOP = 6
PL_MAX = 12
PL_ITEMS = 200
SEARCH_WORKERS = 5
EMBED_WORKERS = 12
CACHE = "cache_gr"
DECADES = [1970, 1980, 1990, 2000]
DECADE_PHRASES = {1970: ["δεκαετία του 70", "1970s"], 1980: ["δεκαετία του 80", "1980s"],
                  1990: ["δεκαετία του 90", "1990s"], 2000: ["δεκαετία του 2000", "2000s"]}
# (κλειδί, ονομασία στην οθόνη, όροι αναζήτησης). Η σειρά = αρίθμηση 1-7.
KINDS = [
    ("Shows",  "Εκπομπές",               ["ελληνική τηλεοπτική εκπομπή", "εκπομπή ΕΡΤ αρχείο", "ελληνική τηλεοπτική σειρά επεισόδιο", "τηλεπαιχνίδι εκπομπή"]),
    ("Kids",   "Παιδικά",                ["παιδική εκπομπή", "ελληνικά κινούμενα σχέδια παιδικά", "παιδικά της τηλεόρασης", "κινούμενα σχέδια"]),
    ("Horror", "Τρόμου & Sci-Fi",        ["ελληνική ταινία τρόμου", "ελληνική ταινία επιστημονικής φαντασίας", "ελληνικό θρίλερ ταινία", "ταινία τρόμου"]),
    ("Sports", "Αθλητικά",               ["αθλητικά ΕΡΤ αρχείο", "ποδόσφαιρο αγώνας ελληνικό αρχείο", "ΠΑΟΚ Ολυμπιακός Παναθηναϊκός αγώνας", "μπάσκετ αγώνας"]),
    ("Music",  "Μουσική",                ["ελληνική μουσική εκπομπή", "ελληνικό τραγούδι τηλεοπτική εμφάνιση", "ελληνικά τραγούδια συναυλία", "τραγούδι συναυλία"]),
    ("Movies", "Ταινίες",                ["ελληνική ταινία", "Φίνος Φιλμ ελληνική ταινία", "παλιά ελληνική ταινία", "ελληνική κωμωδία ταινία"]),
    ("Docs",   "Ντοκιμαντέρ & Ειδήσεις", ["ΕΡΤ ειδήσεις δελτίο", "ελληνικό ντοκιμαντέρ", "ελληνική ιστορία ντοκιμαντέρ αρχείο", "ντοκιμαντέρ"]),
]
# Λέξεις-κλειδιά ανά κατηγορία (αρχές λέξεων, χωρίς τόνους/πεζά-κεφαλαία). Πρόσθεσε ό,τι θες.
KW = {
    "Shows":  ["εκπομπ", "επεισοδι", "σειρα", "σειρες", "σηριαλ", "σιριαλ", "τηλεπαιχνιδ", "κουιζ", "quiz",
               "talk show", "σοου", "show", "τηλεοπτικ", "ριαλιτι", "σατιρ", "επιθεωρησ", "ψυχαγωγ", "μαγειρικ"],
    "Kids":   ["παιδικ", "κινουμεν", "καρτουν", "cartoon", "παραμυθ", "animation", "νηπι", "anime", "ανιμε",
               "ντισνεϊ", "disney", "πινοκιο"],
    "Horror": ["τρομου", "τρομος", "θριλερ", "thriller", "horror", "επιστημονικη φαντασια", "sci-fi", "sci fi",
               "scifi", "φαντασμα", "βαμπιρ", "δρακουλα", "ζομπι", "zombie", "τερατ", "εξωγηιν", "φρικη",
               "διαστημικ", "μυστηριου"],
    "Sports": ["αθλητικ", "αθλητη", "ποδοσφαιρ", "μπασκετ", "basket", "βολεϊ", "volley", "γκολ", "goal",
               "πρωταθλ", "κυπελλ", "αγωνα", "αγωνες", "αγωνων", "αγωνισ", "εθνικη ομαδα", "παοκ", "παναθηναικ",
               "ολυμπιακ", "αεκ ", "ευρωμπασκετ", "τεννις", "στιβος", "πυγμαχι", "κολυμβ", "ποδηλασι",
               "ματς", "match", "football", "soccer"],
    "Music":  ["μουσικ", "τραγουδ", "συναυλ", "δισκ", "live", "λαικ", "ρεμπετικ", "ορχηστρ", "κλιπ", "clip",
               "τραγουδιστ", "ηχογραφ", "album", "hits", "χορευτικ", "μπαντα", "ροκ", "rock", "pop", "disco"],
    "Movies": ["ταινι", "φιλμ", "film", "movie", "κινηματογραφ", "φινοσ φιλμ", "ολοκληρη ταινια", "full movie",
               "κωμωδια", "μελοδραμα", "δραμα"],
    "Docs":   ["ντοκιμαντερ", "ντοκυμαντερ", "documentary", "ειδησ", "δελτι", "ρεπορταζ", "χρονικο", "ιστορι",
               "αρχειακ", "αφιερωμα", "επικαιροτητ", "news"],
}
# -------------------

UA = {"User-Agent": "retro-tv-gr/3.0"}
ARGS = set(sys.argv[1:])
KEYMAP = {}
for _k, _label, _ in KINDS:
    KEYMAP[_k.lower()] = _k
    KEYMAP[_label.lower()] = _k

def nrm(s):
    s = unicodedata.normalize("NFD", str(s).lower())
    s = "".join(c for c in s if unicodedata.category(c) != "Mn")
    return s.replace("ς", "σ")

KWRE = {k: re.compile(r"(?<![α-ωa-z0-9])(?:" + "|".join(re.escape(nrm(x)) for x in v) + ")") for k, v in KW.items()}

def classify(title, dur=None):
    t = nrm(title)
    sc = {}
    for k, rx in KWRE.items():
        if k == "Movies" and dur is not None and dur < MOVIE_MIN:
            continue
        s = len(set(rx.findall(t)))
        if s:
            sc[k] = s
    return sc

def best_kind(title):
    sc = classify(title)
    if not sc:
        return None
    m = max(sc.values())
    top = [k for k, v in sc.items() if v == m]
    return top[0] if len(top) == 1 else None

def _two(v):
    v = int(v)
    if v in (70, 80, 90):
        return 1900 + v
    return 2000 if v == 0 else None

def primary_decade(text):
    t = nrm(text)
    hits = []
    for m in re.finditer(r"(?<!\d)((?:19[5-9]|20[0-2])\d)(?!\d)", t):
        hits.append((m.start(), int(m.group(1)) // 10 * 10))
    for m in re.finditer(r"δεκαετι\w*\s+(?:του\s+)?['’]?(\d{2,4})(?!\d)", t):
        v = m.group(1)
        d = int(v) // 10 * 10 if len(v) == 4 else _two(v)
        if d:
            hits.append((m.start(), d))
    for m in re.finditer(r"(?<!\d)['’](\d0)(?!\d)", t):
        d = _two(m.group(1))
        if d:
            hits.append((m.start(), d))
    for m in re.finditer(r"(?<!\d)(2000|\d0)['’]?s(?![a-zα-ω])", t):
        v = m.group(1)
        d = 2000 if v == "2000" else _two(v)
        if d:
            hits.append((m.start(), d))
    if not hits:
        return None
    hits.sort()
    return hits[0][1]

def find_ytdlp():
    local = os.path.join(HERE, "yt-dlp")
    if os.path.exists(local):
        return [sys.executable, local]
    p = shutil.which("yt-dlp")
    return [p] if p else None

YT = find_ytdlp()
_err_shown = [0]

def note_error(err):
    if err and _err_shown[0] < 4:
        _err_shown[0] += 1
        print("    (yt-dlp: %s)" % err[:200], flush=True)

def run_flat(target, extra=()):
    cmd = YT + ["--flat-playlist", "--dump-json", "--no-warnings", "--ignore-errors", "--no-color"] + list(extra) + [target]
    try:
        r = subprocess.run(cmd, capture_output=True, text=True, timeout=300)
    except Exception as e:
        return [], str(e)
    items = []
    for line in r.stdout.splitlines():
        try:
            items.append(json.loads(line))
        except ValueError:
            pass
    err = (r.stderr or "").strip().splitlines()
    return items, (err[-1] if err else "")

def norm(e):
    vid = e.get("id")
    dur = e.get("duration")
    if not vid or not dur:
        return None
    ie = (e.get("ie_key") or e.get("extractor_key") or "").lower()
    url = (e.get("url") or e.get("webpage_url") or "").lower()
    if "youtube" in ie or "youtube.com" in url or "youtu.be" in url:
        src = "yt"
    elif "dailymotion" in ie or "dailymotion.com" in url:
        src = "dm"
    else:
        return None
    return {"src": src, "id": str(vid), "title": str(e.get("title") or vid)[:90],
            "dur": int(dur), "views": int(e.get("view_count") or 0)}

def cache_path(sub, key):
    d = os.path.join(CACHE, sub)
    os.makedirs(d, exist_ok=True)
    return os.path.join(d, hashlib.sha1(key.encode("utf-8")).hexdigest() + ".json")

def cache_get(p):
    if os.path.exists(p):
        try:
            with open(p, encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            return None
    return None

def cache_put(p, obj):
    with open(p, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False)

GREEK = re.compile(r"[Α-Ωα-ωΆ-Ώά-ώ]")

def greek_ok(t):
    return len(GREEK.findall(t)) >= 3

def search(q):
    p = cache_path("search", "%d|%s" % (SEARCH_RESULTS, q))
    c = cache_get(p)
    if c is not None:
        return c
    items, err = run_flat("ytsearch%d:%s" % (SEARCH_RESULTS, q))
    res = [n for n in (norm(e) for e in items) if n]
    out = {"raw": len(items), "res": res}
    if res:
        cache_put(p, out)
    else:
        note_error(err)
    return out

def search_playlists(q):
    p = cache_path("plsearch", "%d|%s" % (PL_TOP, q))
    c = cache_get(p)
    if c is not None:
        return c
    url = "https://www.youtube.com/results?search_query=%s&sp=EgIQAw%%3D%%3D" % urllib.parse.quote(q)
    items, err = run_flat(url, ["--playlist-end", str(PL_TOP)])
    res = []
    for e in items:
        u = e.get("url") or ""
        pid = str(e.get("id") or "")
        title = str(e.get("title") or "")
        if "list=" in u:
            pl = u
        elif re.match(r"^(PL|OL|FL|UU)", pid):
            pl = "https://www.youtube.com/playlist?list=" + pid
        else:
            continue
        if REQUIRE_GREEK and not greek_ok(title):
            continue
        res.append({"url": pl, "title": title[:80]})
    if res:
        cache_put(p, res)
    else:
        note_error(err)
    return res

def expand_playlist(pl):
    p = cache_path("plitems", "%d|%s" % (PL_ITEMS, pl["url"]))
    c = cache_get(p)
    if c is not None:
        return c
    items, err = run_flat(pl["url"], ["--playlist-end", str(PL_ITEMS)])
    res = [n for n in (norm(e) for e in items) if n]
    if res:
        cache_put(p, res)
    else:
        note_error(err)
    return res

def embeddable(vid):
    u = "https://www.youtube.com/oembed?format=json&url=" + urllib.parse.quote("https://www.youtube.com/watch?v=" + vid, safe="")
    try:
        with urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=15) as r:
            return r.status == 200
    except urllib.error.HTTPError as e:
        return False if e.code in (401, 403, 404) else None
    except Exception:
        return None

def read_manual():
    res = []
    try:
        lines = open("greek_sources.txt", encoding="utf-8").read().splitlines()
    except OSError:
        return res
    for ln in lines:
        ln = ln.strip()
        if not ln or ln.startswith("#"):
            continue
        parts = [p.strip() for p in ln.split("|")]
        if len(parts) != 3:
            print("  ! παράλειψη γραμμής (θέλει 3 πεδία): " + ln)
            continue
        try:
            dec = int(parts[0])
        except ValueError:
            print("  ! άκυρη δεκαετία: " + ln)
            continue
        kind = KEYMAP.get(parts[1].lower())
        if dec not in DECADES or not kind:
            print("  ! άκυρη δεκαετία/κατηγορία: " + ln)
            continue
        res.append((dec, kind, parts[2]))
    return res

def load_old():
    try:
        d = json.load(open("greek.json", encoding="utf-8"))
        return [c for c in d.get("channels", []) if c.get("items")]
    except Exception:
        return []

OLD = load_old()

def save(out):
    keys = {(c["decade"], c["kind"]) for c in out}
    merged = out + [c for c in OLD if (c["decade"], c["kind"]) not in keys]
    with open("greek.tmp.json", "w", encoding="utf-8") as f:
        json.dump({"generated": int(time.time()), "channels": [c for c in merged if c["items"]]}, f, ensure_ascii=False)
    os.replace("greek.tmp.json", "greek.json")

def status():
    try:
        d = json.load(open("greek.json", encoding="utf-8"))
    except Exception as e:
        print("Δεν υπάρχει greek.json ακόμα: %s" % e)
        return
    cnt = {(c["decade"], c["kind"]): (len(c["items"]), sum(i["dur"] for i in c["items"]) // 60) for c in d["channels"]}
    print("%-26s" % "Κατηγορία" + "".join("%16s" % ("%ds" % x) for x in DECADES))
    for k, label, _ in KINDS:
        row = "%-26s" % label
        for dec in DECADES:
            n = cnt.get((dec, k))
            row += "%16s" % (("%d βίντεο/%dλ" % n) if n else "-")
        print(row)

def sample():
    try:
        d = json.load(open("greek.json", encoding="utf-8"))
    except Exception as e:
        print("Δεν υπάρχει greek.json ακόμα: %s" % e)
        return
    for c in sorted(d["channels"], key=lambda c: (c["decade"], c.get("order", 99))):
        its = c["items"]
        print("\n== %ds · %s (%d βίντεο)" % (c["decade"], c["label"], len(its)))
        for i in random.sample(its, min(8, len(its))):
            print("   - %s" % i["title"])

def gather(dec, kind, terms, manual, auto, quick, stat):
    cands = []
    for (d, k, url) in manual:
        if d == dec and k == kind:
            items, err = run_flat(url, ["--playlist-end", "500"])
            ns = [n for n in (norm(e) for e in items) if n]
            for n in ns:
                n["trusted"] = True
            cands += ns
            print("    πηγή: %d βίντεο από %s" % (len(ns), url[:70]), flush=True)
            if not ns:
                note_error(err)
    if auto:
        years = [dec + 2, dec + 5, dec + 8] if quick else list(range(dec, dec + 10))
        tt = terms[:1] if quick else terms
        queries = ["%s %d" % (t, y) for y in years for t in tt]
        with ThreadPoolExecutor(SEARCH_WORKERS) as ex:
            results = list(ex.map(search, queries))
        for r in results:
            stat["raw"] += r["raw"]
            for n in r["res"]:
                cands.append(dict(n))
        if PLAYLISTS:
            pq = ["%s %s" % (t, ph) for t in tt for ph in DECADE_PHRASES[dec]]
            with ThreadPoolExecutor(SEARCH_WORKERS) as ex:
                pls = list(ex.map(search_playlists, pq))
            urls, seen_u = [], set()
            for lst in pls:
                for p in lst:
                    if p["url"] not in seen_u:
                        seen_u.add(p["url"])
                        urls.append(p)
            urls = urls[:PL_MAX]
            stat["pls"] = len(urls)
            with ThreadPoolExecutor(SEARCH_WORKERS) as ex:
                exps = list(ex.map(expand_playlist, urls))
            for p, res in zip(urls, exps):
                pdec = primary_decade(p["title"])
                pkind = best_kind(p["title"])
                for n in res:
                    n = dict(n)
                    n["pl"] = True
                    n["pl_dec"] = pdec
                    n["pl_kind"] = pkind
                    cands.append(n)
    return cands

def decade_ok(n, dec):
    if n.get("trusted") or YEAR_MODE == "off":
        return True
    d = primary_decade(n["title"])
    if d is None and USE_PLAYLIST_CONTEXT:
        d = n.get("pl_dec")
    return d == dec

def category_ok(n, kind):
    if n.get("trusted") or CATEGORY_MODE == "off":
        return True
    sc = classify(n["title"], n["dur"])
    pk = n.get("pl_kind") if USE_PLAYLIST_CONTEXT else None
    if pk:
        sc[pk] = sc.get(pk, 0) + 2
    if not sc:
        return False
    return sc.get(kind, 0) == max(sc.values())

def main():
    if "--status" in ARGS:
        status()
        return
    if "--sample" in ARGS:
        sample()
        return
    if YT is None:
        print("Δεν βρέθηκε το yt-dlp. Τρέξε: curl -L -o yt-dlp https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp && chmod +x yt-dlp")
        return
    manual = read_manual()
    auto = "--manual-only" not in ARGS
    quick = "--quick" in ARGS
    print("Χειροκίνητες πηγές: %d | αναζήτηση: %s%s | δεκαετία: %s | κατηγορία: %s" %
          (len(manual), "ΝΑΙ" if auto else "ΟΧΙ", " (γρήγορη)" if quick else "", YEAR_MODE, CATEGORY_MODE), flush=True)

    emb_path = os.path.join(CACHE, "embed.json")
    os.makedirs(CACHE, exist_ok=True)
    try:
        EMB = json.load(open(emb_path, encoding="utf-8"))
    except Exception:
        EMB = {}

    seen, out = set(), []
    for order, (kind, label, terms) in enumerate(KINDS, 1):
        for dec in DECADES:
            tag = "[%s %ds]" % (label, dec)
            print("%s ψάχνω..." % tag, flush=True)
            stat = {"raw": 0, "pls": 0}
            cands = gather(dec, kind, terms, manual, auto, quick, stat)
            c0 = len(cands)
            c1 = [n for n in cands if MIN_LEN <= n["dur"] <= MAX_LEN]
            c2 = [n for n in c1 if n.get("trusted") or not REQUIRE_GREEK or greek_ok(n["title"])]
            c3 = [n for n in c2 if decade_ok(n, dec)]
            c4 = [n for n in c3 if category_ok(n, kind)]
            pool, ids = [], set()
            for n in c4:
                key = (n["src"], n["id"])
                if key in seen or key in ids:
                    continue
                ids.add(key)
                pool.append(n)
            pool.sort(key=lambda n: (not n.get("trusted"), -n["views"]))
            pool = pool[:MAX_PER_CHANNEL * 2]

            need = [n["id"] for n in pool if n["src"] == "yt" and n["id"] not in EMB]
            if need:
                with ThreadPoolExecutor(EMBED_WORKERS) as ex:
                    for vid, ok in zip(need, ex.map(embeddable, need)):
                        if ok is not None:
                            EMB[vid] = ok
                with open(emb_path, "w", encoding="utf-8") as f:
                    json.dump(EMB, f)
            final = [n for n in pool if not (n["src"] == "yt" and EMB.get(n["id"]) is False)][:MAX_PER_CHANNEL]
            for n in final:
                seen.add((n["src"], n["id"]))
            random.Random(dec * 10 + order).shuffle(final)
            items = [{"src": n["src"], "id": n["id"], "title": n["title"], "dur": n["dur"]} for n in final]
            total = sum(i["dur"] for i in items) // 60
            print("%s υποψήφια %d (playlists %d) → διάρκεια %d → ελληνικά %d → δεκαετία %d → κατηγορία %d → μοναδικά %d | ΤΕΛΙΚΑ %d βίντεο, %d λεπτά"
                  % (tag, c0, stat["pls"], len(c1), len(c2), len(c3), len(c4), len(pool), len(items), total), flush=True)
            out.append({"decade": dec, "kind": kind, "label": label, "order": order, "items": items})
            save(out)
    print("\nΈτοιμο! Έλεγχος:  python3 build_greek.py --status   και   python3 build_greek.py --sample")

if __name__ == "__main__":
    main()
