# RETRO TV ΕΛΛΑΔΑ

Ελληνική ρετρό τηλεόραση 1970s – 2000s που παίζει συνεχώς, σαν πραγματικά κανάλια: δεκαετίες × κατηγορίες,
πρόγραμμα με ώρες, διαφημιστικά διαλείμματα, OSD και πολλά θέματα εμφάνισης. Όλα τα κανάλια είναι συγχρονισμένα με το ρολόι.
Η εφαρμογή **δεν περιέχει βίντεο**: παίζει δημόσια βίντεο μέσω των επίσημων ενσωματωμένων players (YouTube / Dailymotion).

## Γρήγορη εκκίνηση (υπολογιστής)
```bash
python3 serve.py          # άνοιξε http://localhost:8081
```
Πάτα **ΕΝΑΡΞΗ**. Πλήκτρα: ←/→ δεκαετία, ↑/↓ κατηγορία, 1-7, G οδηγός, C υπότιτλοι, S αγαπημένο, T θέμα, F πλήρης οθόνη.

## Κινητό Android (τοπικά, με Termux)
```bash
pkg update -y && pkg install -y python git gh
gh auth login
gh repo clone <χρήστης>/retro-tv-gr ~/retro-tv-gr
bash ~/retro-tv-gr/start_android.sh
```
Μετά, από το Chrome: ⋮ → **Εγκατάσταση εφαρμογής** (εικονίδιο στην αρχική οθόνη).

## Φτιάχνοντας τις λίστες
Τα `greek.json` (προγράμματα) και `bumpers.json` (διαλείμματα) φτιάχνονται με το [yt-dlp](https://github.com/yt-dlp/yt-dlp) (μόνο metadata):
```bash
curl -L -o yt-dlp https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp && chmod +x yt-dlp
python3 build_greek.py      # προγράμματα (--status, --sample για έλεγχο)
python3 build_bumpers.py    # διαλείμματα
```
Δικές σου πηγές μπαίνουν στο `greek_sources.txt`.

## Αρχεία
- `index.html`, `app.js`: κλασικό θέμα · `theme-*.html`: θέματα-σχέδια · `themes.html`: επιλογή θέματος
- `rtv-core.js`: κοινός πυρήνας (πρόγραμμα, players, διαλείμματα, OSD) · `rtv-skin.js`: σύνδεση θεμάτων
- `sw.js`, `manifest.webmanifest`: εγκατάσταση ως εφαρμογή κινητού

## Σημείωση
Τα βίντεο ανήκουν στους δημιουργούς / κατόχους τους. Το project μόνο τα ενσωματώνει με τους επίσημους players και δεν τα αποθηκεύει ή αναδιανέμει.

![RETRO TV ΕΛΛΑΔΑ](docs/screenshot.png)

**▶ Άνοιξε την εφαρμογή τώρα:** <https://babis74.github.io/retro-tv-gr/>

Σε κινητό: άνοιξε το link στο Chrome, πάτα **ΕΝΑΡΞΗ** και μετά **⋮ → Εγκατάσταση εφαρμογής**. Δεν χρειάζεται Termux.
