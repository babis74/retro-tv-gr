/* RETRO TV ΕΛΛΑΔΑ - θέμα VHS (mobile-first).
   Μοιράζεται το greek.json και τις ρυθμίσεις (αγαπημένα, ένταση, υπότιτλοι) με το κλασικό θέμα. */
const $ = id => document.getElementById(id);
function lsGet(k, def) { try { const x = localStorage.getItem(k); return x === null ? def : x; } catch (e) { return def; } }
function lsSet(k, val) { try { localStorage.setItem(k, val); } catch (e) {} }

const DECADES = [1970, 1980, 1990, 2000];
// Οπτικά φίλτρα ανά δεκαετία. Άλλαξέ τα ελεύθερα ('' = κανένα φίλτρο).
const DECADE_FILTERS = {
  1970: 'grayscale(100%) contrast(125%)',
  1980: 'saturate(118%) sepia(14%) contrast(106%)',
  1990: 'saturate(112%) contrast(104%)',
  2000: 'saturate(105%)'
};
const SRC_NAME = { yt: 'YouTube', dm: 'Dailymotion' };

let channels = [], cur = 0, token = 0, fails = 0, slotT = null, isOn = false, playing = null;
let sheet = null, toastTimer = null, barsT = null, manualBars = false;
let favs = new Set(); try { favs = new Set(JSON.parse(lsGet('retrotv_gr_fav', '[]'))); } catch (e) {}
let favOnly = lsGet('retrotv_gr_favonly', '0') === '1';
let volume = parseInt(lsGet('retrotv_gr_vol', '100'), 10); if (isNaN(volume)) volume = 100;
let muted = false;
let ccOn = lsGet('retrotv_gr_cc', '0') === '1';
let ccLang = lsGet('retrotv_gr_cclang', 'el');
let ccTok = -1;

// ---------- Βοηθητικά ----------
function esc(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function hhmm(ms) { return new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); }
function pad(n) { return String(n).padStart(2, '0'); }
function fmt(sec) {
  sec = Math.max(0, Math.floor(sec));
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return (h ? h + ':' + pad(m) : m) + ':' + pad(s);
}
function decLabel(d) { return d + 's'; }
function kindName(ch) { return ch.label || ch.kind; }
function chKey(ch) { return ch.decade + '|' + ch.kind; }
function decChans(d) { const r = []; channels.forEach((c, i) => { if (c.decade === d) r.push(i); }); return r; }
function presentDecades() { return DECADES.filter(d => channels.some(c => c.decade === d)); }

function slot(ch) {
  const t = (Date.now() / 1000) % ch.total;
  let acc = 0;
  for (let i = 0; i < ch.items.length; i++) {
    const d = ch.items[i].dur;
    if (t < acc + d) return { i, off: t - acc };
    acc += d;
  }
  return { i: 0, off: 0 };
}
function schedule(ch, count) {
  const s = slot(ch);
  const out = [];
  let start = Date.now() - s.off * 1000;
  let i = s.i;
  for (let k = 0; k < count; k++) {
    const it = ch.items[i % ch.items.length];
    out.push({ item: it, start, end: start + it.dur * 1000 });
    start += it.dur * 1000;
    i++;
  }
  return out;
}

// ---------- Pills ----------
function centerElementInScroll(container, target) {
  if (!container || !target) return;
  const left = target.offsetLeft - (container.clientWidth / 2) + (target.clientWidth / 2);
  container.scrollTo({ left, behavior: 'smooth' });
}
function renderDecadePills() {
  const box = $('decade-pills');
  box.innerHTML = '';
  const ch = channels[cur];
  presentDecades().forEach(d => {
    const active = ch && ch.decade === d;
    const b = document.createElement('button');
    b.id = 'pill-dec-' + d;
    b.onclick = () => selectDecade(d);
    b.className = 'min-h-[44px] px-5 rounded-xl font-mono-tv font-bold text-sm shrink-0 transition-all border ' +
      (active ? 'bg-rose-600 text-white border-rose-400 shadow-[0_0_15px_rgba(225,29,72,0.45)]'
              : 'bg-[#151b28] text-slate-300 border-slate-800 active:bg-slate-800');
    b.textContent = decLabel(d);
    box.appendChild(b);
  });
  if (ch) centerElementInScroll(box, $('pill-dec-' + ch.decade));
}
function renderChannelPills() {
  const box = $('channel-pills');
  box.innerHTML = '';
  const cur0 = channels[cur];
  if (!cur0) return;
  decChans(cur0.decade).forEach(i => {
    const c = channels[i];
    const active = i === cur;
    const b = document.createElement('button');
    b.id = 'pill-ch-' + i;
    b.onclick = () => selectChannel(i);
    b.className = 'min-h-[46px] px-3.5 rounded-xl font-mono-tv text-xs sm:text-sm shrink-0 flex items-center gap-2 transition-all border ' +
      (active ? 'bg-amber-400 text-slate-950 font-extrabold border-amber-200 shadow-[0_0_15px_rgba(251,191,36,0.4)]'
              : 'bg-[#151b28] text-slate-200 border-slate-800 active:bg-slate-800');
    b.innerHTML = '<span class="w-5 h-5 rounded-md text-xs font-extrabold flex items-center justify-center ' +
      (active ? 'bg-slate-950 text-amber-400' : 'bg-slate-800 text-cyan-400') + '">' + c.pos + '</span>' +
      '<span>' + esc(kindName(c)) + (favs.has(chKey(c)) ? ' ★' : '') + '</span>';
    box.appendChild(b);
  });
  centerElementInScroll(box, $('pill-ch-' + cur));
}

// ---------- Ενημέρωση οθόνης ----------
function updateClock() {
  const now = new Date();
  let h = now.getHours();
  const m = pad(now.getMinutes());
  const suffix = h >= 12 ? 'μ.μ.' : 'π.μ.';
  h = h % 12 || 12;
  $('tv-clock').textContent = h + ':' + m + ' ' + suffix;
}
function updateEPG() {
  if (!playing) return;
  const ch = playing.ch, n = ch.items.length;
  const it = ch.items[playing.i];
  const el = Math.min(it.dur, Math.max(0, (Date.now() - playing.start) / 1000));
  $('epg-now-title').textContent = it.title;
  $('epg-timer').textContent = fmt(el) + ' / ' + fmt(it.dur) + ' (-' + fmt(it.dur - el) + ')';
  $('epg-progress-fill').style.width = (100 * el / it.dur) + '%';
  const s1 = playing.start + it.dur * 1000;
  const it1 = ch.items[(playing.i + 1) % n];
  const s2 = s1 + it1.dur * 1000;
  const it2 = ch.items[(playing.i + 2) % n];
  $('epg-next').textContent = hhmm(s1) + ' ' + it1.title + ' (' + fmt(it1.dur) + ')';
  $('epg-later').textContent = hhmm(s2) + ' ' + it2.title + ' (' + fmt(it2.dur) + ')';
}
function updateUI() {
  const ch = channels[cur];
  if (!ch) return;
  $('osd-ch-badge').textContent = ch.pos;
  $('osd-ch-label').textContent = kindName(ch).toUpperCase() + ' • ' + decLabel(ch.decade);
  $('station-logo').textContent = decLabel(ch.decade);
  $('tape-format-tag').textContent = 'VHS PAL • ' + decLabel(ch.decade);
  $('remote-dec-badge').textContent = decLabel(ch.decade);

  $('sub-quick-btn').textContent = 'ΥΠΟΤΙΤΛΟΙ: ' + (ccOn ? 'ON (' + ccLang.toUpperCase() + ')' : 'OFF');
  $('cc-badge').textContent = 'CC ' + ccLang.toUpperCase();
  $('cc-badge').classList.toggle('hidden', !ccOn);
  $('remote-cclang').textContent = 'ΓΛΩΣΣΑ ΥΠΟΤ.: ' + ccLang.toUpperCase();
  $('remote-cc').classList.toggle('text-[#39ff14]', ccOn);

  if (playing) {
    const it = playing.ch.items[playing.i];
    $('archive-note').textContent = 'Πηγή: ' + (SRC_NAME[it.src] || it.src) + ' • ' + kindName(ch) + ' ' + decLabel(ch.decade);
  }

  const barsBtn = $('dock-bars-btn');
  barsBtn.classList.toggle('border-amber-400', manualBars);
  barsBtn.classList.toggle('text-amber-300', manualBars);
  const muteBtn = $('dock-mute-btn');
  muteBtn.classList.toggle('border-rose-500', muted);
  muteBtn.classList.toggle('text-rose-400', muted);
  $('dock-mute-icon').textContent = muted ? '🔇' : '🔊';
  $('mute-pill').classList.toggle('hidden', !muted);
  $('remote-favonly').classList.toggle('border-yellow-400', favOnly);
}
function applyFilter(dec) { $('screen-content').style.filter = DECADE_FILTERS[dec] || ''; }

function triggerStaticFlash() {
  const f = $('static-flash');
  f.classList.remove('hidden', 'static-flash-anim');
  void f.offsetWidth;
  f.classList.add('static-flash-anim');
  setTimeout(() => f.classList.add('hidden'), 290);
}
function showToast(text) {
  const t = $('osd-toast');
  t.textContent = text;
  t.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add('hidden'), 1800);
}

// ---------- Μπάρες χρωμάτων + μπιπ ----------
let actx = null, osc = null;
function startBeep() {
  try {
    if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
    if (actx.state === 'suspended') actx.resume();
    stopBeep();
    osc = actx.createOscillator();
    const g = actx.createGain();
    osc.frequency.value = 1000;
    g.gain.value = muted ? 0 : 0.04;
    osc.connect(g).connect(actx.destination);
    osc.start();
  } catch (e) {}
}
function stopBeep() { try { if (osc) { osc.stop(); osc.disconnect(); osc = null; } } catch (e) {} }
function showBars(label, ms, retry) {
  $('barsTxt').textContent = label;
  $('bars').classList.remove('hidden');
  startBeep();
  clearTimeout(barsT);
  barsT = setTimeout(() => { hideBars(); if (retry && isOn) tune(cur); }, ms);
}
function hideBars() {
  clearTimeout(barsT);
  manualBars = false;
  $('bars').classList.add('hidden');
  stopBeep();
}
function toggleTestBars() {
  if (!isOn) return;
  if (manualBars) {
    hideBars();
    showToast('ΕΠΙΣΤΡΟΦΗ ΣΤΗΝ ΕΚΠΟΜΠΗ');
  } else {
    clearTimeout(barsT); stopBeep();
    manualBars = true;
    $('barsTxt').textContent = 'ΕΡΤ-2 // ΔΟΚΙΜΑΣΤΙΚΟ ΣΗΜΑ 1kHz';
    $('bars').classList.remove('hidden');
    triggerStaticFlash();
    showToast('ΜΠΑΡΕΣ ΔΟΚΙΜΗΣ (ΕΡΤ-2)');
  }
  updateUI();
}

// ---------- Players: YouTube (IFrame API) + Dailymotion (iframe) ----------
let ytPlayer = null, ytReady = false, ytPending = null, ytFailed = false;
(function loadYT() {
  const t = document.createElement('script');
  t.src = 'https://www.youtube.com/iframe_api';
  t.onerror = () => { ytFailed = true; };
  document.head.appendChild(t);
})();
window.onYouTubeIframeAPIReady = function () {
  ytPlayer = new YT.Player('yt', {
    width: '100%', height: '100%',
    playerVars: { autoplay: 1, controls: 0, disablekb: 1, fs: 0, rel: 0, playsinline: 1,
                  modestbranding: 1, iv_load_policy: 3, origin: location.origin,
                  hl: 'el', cc_lang_pref: ccLang, cc_load_policy: ccOn ? 1 : 0 },
    events: {
      onReady: () => {
        ytReady = true;
        if (ytPending) { const p = ytPending; ytPending = null; ytPlay(p.id, p.off); }
      },
      onStateChange: ytState,
      onApiChange: () => { if (ccOn) applyCC(); },
      onError: e => { if (playing && playing.tk === token) onPlayError(e.data); },
      onAutoplayBlocked: () => {
        showToast('ΠΑΤΑ ΟΠΟΥΔΗΠΟΤΕ');
        document.addEventListener('click', () => { try { ytPlayer.playVideo(); } catch (e) {} }, { once: true });
      }
    }
  });
};
function applyVol() {
  if (!ytReady) return;
  try { ytPlayer.setVolume(volume); if (muted) ytPlayer.mute(); else ytPlayer.unMute(); } catch (e) {}
}
function applyCC() {
  if (!ytReady || !ytPlayer) return;
  try {
    if (ccOn) {
      ytPlayer.loadModule('captions');
      ytPlayer.setOption('captions', 'track', { languageCode: ccLang });
    } else {
      ytPlayer.unloadModule('captions');
    }
  } catch (e) {}
}
function ytPlay(id, off) {
  if (ytFailed) { showBars('ΧΩΡΙΣ ΣΗΜΑ · δεν φορτώνει το YouTube', 8000, true); return; }
  if (!ytReady) { ytPending = { id, off }; return; }
  ytPlayer.loadVideoById({ videoId: id, startSeconds: Math.max(0, Math.floor(off)) });
  applyVol();
}
function ytState(e) {
  if (!playing || playing.tk !== token) return;
  if (e.data === 1) { fails = 0; if (ccTok !== token) { ccTok = token; applyCC(); } }   // PLAYING
  else if (e.data === 0) tune(cur, { auto: true, afterEnd: true });                      // ENDED
}
function dmPlay(id, off) {
  const o = Math.max(0, Math.floor(off));
  const q = encodeURIComponent(id);
  const url = window.DM_PLAYER_ID
    ? 'https://geo.dailymotion.com/player/' + encodeURIComponent(window.DM_PLAYER_ID) + '.html?video=' + q + '&startTime=' + o + '&autoplay=true&mute=' + (muted ? 1 : 0)
    : 'https://www.dailymotion.com/embed/video/' + q + '?autoplay=1&start=' + o + '&mute=' + (muted ? 1 : 0);
  $('dmwrap').innerHTML = '<iframe allow="autoplay; fullscreen; picture-in-picture" allowfullscreen src="' + url + '"></iframe>';
}
function showSrc(src) {
  $('ytwrap').style.visibility = src === 'yt' ? 'visible' : 'hidden';
  $('dmwrap').style.display = src === 'dm' ? 'block' : 'none';
  if (src !== 'yt') { ytPending = null; if (ytReady) { try { ytPlayer.stopVideo(); } catch (e) {} } }
  if (src !== 'dm') $('dmwrap').innerHTML = '';
}
function onPlayError(code) {
  fails++;
  if (code === 153) { showSrc('none'); showBars('ΣΦΑΛΜΑ 153 · άνοιξε από http://localhost', 10000, true); return; }
  if (fails >= 3) { showSrc('none'); showBars('ΧΩΡΙΣ ΣΗΜΑ', 10000, true); return; }
  const tk = token, i = playing ? playing.i : 0;
  setTimeout(() => { if (tk === token) tune(cur, { auto: true, next: i + 1 }); }, 800);
}

// ---------- Συντονισμός ----------
function tune(n, opts) {
  opts = opts || {};
  if (!opts.auto) fails = 0;
  hideBars();
  clearTimeout(slotT);
  cur = (n + channels.length) % channels.length;
  const ch = channels[cur];
  const tk = ++token;
  applyFilter(ch.decade);
  if (!opts.auto) triggerStaticFlash();

  const len = ch.items.length;
  let s = slot(ch);
  if (opts.next != null) s = { i: opts.next % len, off: 0 };
  else if (opts.afterEnd && playing && playing.ch === ch && playing.i === s.i) s = { i: (s.i + 1) % len, off: 0 };
  else if (s.off > ch.items[s.i].dur - 3) s = { i: (s.i + 1) % len, off: 0 };
  const it = ch.items[s.i];
  playing = { ch, i: s.i, start: Date.now() - s.off * 1000, tk };

  renderDecadePills(); renderChannelPills(); updateUI(); updateEPG();
  showSrc(it.src);
  if (it.src === 'dm') dmPlay(it.id, s.off); else ytPlay(it.id, s.off);

  // Αυστηρό πρόγραμμα: στο τέλος της θέσης πάμε στο επόμενο
  const remain = Math.max(1, it.dur - s.off);
  slotT = setTimeout(() => { if (tk === token) tune(cur, { auto: true }); }, remain * 1000 + 300);

  lsSet('retrotv_gr_chkey', chKey(ch));
  if (sheet === 'guide') renderGuideSheet();
}

function selectChannel(i) {
  tune(i);
  const ch = channels[cur];
  showToast('CH 0' + ch.pos + ' • ' + kindName(ch).toUpperCase());
}
function selectPos(n) {
  if (!isOn) return;
  const idx = decChans(channels[cur].decade).find(i => channels[i].pos === n);
  if (idx !== undefined) selectChannel(idx);
  else showBars('ΧΩΡΙΣ ΣΗΜΑ  ' + n, 2000, false);
}
function zap(dir) {
  if (!isOn) return;
  let list = decChans(channels[cur].decade);
  if (favOnly) { const f = list.filter(i => favs.has(chKey(channels[i]))); if (f.length) list = f; }
  const p = list.indexOf(cur);
  selectChannel(p < 0 ? list[dir > 0 ? 0 : list.length - 1] : list[(p + dir + list.length) % list.length]);
}
function prevChannel() { zap(-1); }
function nextChannel() { zap(1); }

function selectDecade(d) {
  if (!isOn) return;
  const list = decChans(d);
  if (!list.length) return;
  const ch = channels[cur];
  if (ch.decade === d) return;
  let target = list.find(i => channels[i].kind === ch.kind);
  if (target === undefined) target = list.find(i => channels[i].pos === ch.pos);
  if (target === undefined) target = list[0];
  tune(target);
  showToast('ΔΕΚΑΕΤΙΑ ' + decLabel(d));
}
function cycleDecade() {
  if (!isOn) return;
  const decs = presentDecades();
  const p = decs.indexOf(channels[cur].decade);
  selectDecade(decs[(p + 1) % decs.length]);
}

// ---------- Ήχος / υπότιτλοι / αγαπημένα ----------
function vol(d) {
  muted = false;
  volume = Math.min(100, Math.max(0, volume + Math.round(d * 100)));
  lsSet('retrotv_gr_vol', volume);
  applyVol(); updateUI();
  const n = Math.round(volume / 10);
  showToast('ΕΝΤΑΣΗ ' + '▮'.repeat(n) + '▯'.repeat(10 - n));
}
function toggleMute() {
  muted = !muted;
  applyVol(); updateUI();
  showToast(muted ? '🔇 ΣΙΓΑΣΗ' : '🔊 ΗΧΟΣ ΕΝΕΡΓΟΣ');
}
function toggleSubtitles() {
  ccOn = !ccOn;
  lsSet('retrotv_gr_cc', ccOn ? '1' : '0');
  applyCC(); updateUI();
  const it = playing && playing.ch.items[playing.i];
  if (ccOn && it && it.src === 'dm') showToast('ΔΕΝ ΥΠΟΣΤΗΡΙΖΕΤΑΙ ΣΤΟ DAILYMOTION');
  else showToast(ccOn ? 'ΥΠΟΤΙΤΛΟΙ: ON (' + ccLang.toUpperCase() + ')' : 'ΥΠΟΤΙΤΛΟΙ: OFF');
}
function toggleCCLang() {
  ccLang = ccLang === 'el' ? 'en' : 'el';
  lsSet('retrotv_gr_cclang', ccLang);
  if (ccOn) applyCC();
  updateUI();
  showToast('ΓΛΩΣΣΑ ΥΠΟΤΙΤΛΩΝ: ' + ccLang.toUpperCase());
}
function toggleFav() {
  if (!isOn) return;
  const k = chKey(channels[cur]);
  if (favs.has(k)) favs.delete(k); else favs.add(k);
  lsSet('retrotv_gr_fav', JSON.stringify([...favs]));
  renderChannelPills();
  showToast(favs.has(k) ? '★ ΑΓΑΠΗΜΕΝΟ' : '☆ ΑΦΑΙΡΕΘΗΚΕ');
}
function toggleFavOnly() {
  if (!favOnly && favs.size === 0) { showToast('ΔΕΝ ΥΠΑΡΧΟΥΝ ΑΓΑΠΗΜΕΝΑ'); return; }
  favOnly = !favOnly;
  lsSet('retrotv_gr_favonly', favOnly ? '1' : '0');
  updateUI();
  showToast(favOnly ? '★ ΜΟΝΟ ΑΓΑΠΗΜΕΝΑ: ΝΑΙ' : '★ ΜΟΝΟ ΑΓΑΠΗΜΕΝΑ: ΟΧΙ');
}
function toggleFullscreen() {
  const el = $('crt-screen');
  if (!document.fullscreenElement) { if (el.requestFullscreen) el.requestFullscreen().catch(() => {}); }
  else if (document.exitFullscreen) document.exitFullscreen();
}
function goTheme(t) {
  lsSet('retrotv_gr_theme', t);
  location.href = (t === 'classic') ? 'index.html?theme=classic' : 'mobile.html';
}

// ---------- Power ----------
async function loadChannels() {
  let list = [];
  try {
    const r = await fetch('greek.json?t=' + Date.now(), { cache: 'no-store' });
    if (!r.ok) throw new Error('nojson');
    list = (await r.json()).channels;
  } catch (e) { channels = []; return false; }
  list = list.filter(c => c.items && c.items.length);
  list.forEach(c => {
    c.decade = Number(c.decade);
    c.order = Number(c.order) || 99;
    c.total = c.items.reduce((s, i) => s + i.dur, 0);
  });
  channels = list.filter(c => DECADES.includes(c.decade));
  channels.sort((a, b) => (DECADES.indexOf(a.decade) - DECADES.indexOf(b.decade)) || (a.order - b.order));
  let last = null, p = 0;
  channels.forEach(c => { if (c.decade !== last) { last = c.decade; p = 0; } c.pos = ++p; });
  return channels.length > 0;
}
async function powerOn() {
  if (isOn) return;
  if (!channels.length) {
    const ok = await loadChannels();
    if (!ok) { $('power-msg').textContent = 'Δεν βρέθηκε το greek.json. Τρέξε: python3 build_greek.py'; return; }
  }
  isOn = true;
  $('power-splash').classList.add('hidden');
  const c = $('screen-content');
  c.classList.remove('crt-power-off');
  c.classList.add('crt-power-on');
  setTimeout(() => c.classList.remove('crt-power-on'), 600);
  const saved = lsGet('retrotv_gr_chkey', '');
  const idx = channels.findIndex(x => chKey(x) === saved);
  tune(idx >= 0 ? idx : 0);
  showToast('POWER ON');
}
function powerOff() {
  if (!isOn) return;
  isOn = false;
  token++;
  clearTimeout(slotT);
  hideBars(); closeSheets();
  const c = $('screen-content');
  c.classList.remove('crt-power-on');
  c.classList.add('crt-power-off');
  setTimeout(() => {
    showSrc('none');
    c.classList.remove('crt-power-off');
    $('power-splash').classList.remove('hidden');
  }, 420);
}
function togglePower() { isOn ? powerOff() : powerOn(); }

function irPulse(callback) {
  const led = $('remote-ir-led');
  led.classList.remove('bg-rose-950');
  led.classList.add('bg-rose-500', 'shadow-[0_0_10px_#f43f5e]');
  setTimeout(() => {
    led.classList.remove('bg-rose-500', 'shadow-[0_0_10px_#f43f5e]');
    led.classList.add('bg-rose-950');
  }, 140);
  callback();
}

// ---------- Bottom sheets ----------
function openSheet(name) {
  closeSheets();
  sheet = name;
  const el = $('sheet-' + name);
  if (el) el.classList.remove('sheet-closed');
  if (name === 'guide') renderGuideSheet();
}
function closeSheets() {
  sheet = null;
  $('sheet-guide').classList.add('sheet-closed');
  $('sheet-remote').classList.add('sheet-closed');
}
function renderGuideSheet() {
  const ch0 = channels[cur];
  if (!ch0) return;
  $('guide-decade-label').textContent = decLabel(ch0.decade);
  $('guide-dec-row').innerHTML = presentDecades().map(d =>
    '<button onclick="selectDecade(' + d + ')" class="py-1.5 rounded-lg font-mono-tv text-xs font-bold ' +
    (d === ch0.decade ? 'bg-rose-600 text-white' : 'bg-slate-800 text-slate-300') + '">' + decLabel(d) + '</button>').join('');
  const list = $('guide-list-container');
  list.innerHTML = '';
  decChans(ch0.decade).forEach(i => {
    const ch = channels[i];
    const sc = schedule(ch, 2);
    const isCur = i === cur;
    const card = document.createElement('button');
    card.onclick = () => { selectChannel(i); closeSheets(); };
    card.className = 'w-full text-left p-3.5 rounded-2xl border transition-all ' +
      (isCur ? 'bg-amber-500/15 border-amber-400/70' : 'bg-[#171d2b] border-slate-800 active:bg-slate-800');
    const el = Math.max(0, (Date.now() - sc[0].start) / 1000);
    card.innerHTML =
      '<div class="flex items-center justify-between gap-2 mb-1">' +
        '<div class="flex items-center gap-2">' +
          '<span class="w-6 h-6 rounded-md font-mono-tv text-xs font-extrabold flex items-center justify-center ' +
            (isCur ? 'bg-amber-400 text-black' : 'bg-slate-800 text-cyan-400') + '">' + ch.pos + '</span>' +
          '<span class="font-bold text-sm text-white">' + esc(kindName(ch)) + (favs.has(chKey(ch)) ? ' ★' : '') + '</span>' +
        '</div>' +
        '<span class="font-mono-tv text-[11px] text-[#39ff14]">' + fmt(el) + '</span>' +
      '</div>' +
      '<div class="text-sm font-semibold text-amber-200 mb-1">' + esc(sc[0].item.title) + '</div>' +
      '<div class="text-xs text-slate-400 truncate">Επόμενο: ' + hhmm(sc[1].start) + ' ' + esc(sc[1].item.title) + '</div>';
    list.appendChild(card);
  });
}

// ---------- Swipe στην οθόνη ----------
function initTouchSwipe() {
  const layer = $('touch-layer');
  let sx = 0, sy = 0;
  layer.addEventListener('touchstart', e => {
    if (e.touches.length === 1) { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }
  }, { passive: true });
  layer.addEventListener('touchend', e => {
    if (!sx || e.changedTouches.length === 0) return;
    const dx = e.changedTouches[0].clientX - sx;
    const dy = e.changedTouches[0].clientY - sy;
    if (Math.abs(dx) > 42 && Math.abs(dx) > Math.abs(dy) * 1.3) {
      const hint = $('swipe-hint');
      if (hint) hint.classList.add('hidden');
      if (dx < 0) nextChannel(); else prevChannel();
    }
    sx = 0; sy = 0;
  }, { passive: true });
}

// ---------- Πληκτρολόγιο (για δοκιμή σε υπολογιστή) ----------
document.addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const c = e.code;
  if (!isOn) { if (c === 'Enter' || c === 'Space') { powerOn(); e.preventDefault(); } return; }
  if (c === 'ArrowUp' || c === 'PageUp') { nextChannel(); e.preventDefault(); }
  else if (c === 'ArrowDown' || c === 'PageDown') { prevChannel(); e.preventDefault(); }
  else if (c === 'ArrowLeft') { selectDecade(presentDecades()[(presentDecades().indexOf(channels[cur].decade) - 1 + presentDecades().length) % presentDecades().length]); e.preventDefault(); }
  else if (c === 'ArrowRight') { cycleDecade(); e.preventDefault(); }
  else if (c === 'Escape') closeSheets();
  else if (c === 'KeyG') { sheet === 'guide' ? closeSheets() : openSheet('guide'); }
  else if (c === 'KeyR') { sheet === 'remote' ? closeSheets() : openSheet('remote'); }
  else if (c === 'KeyC') toggleSubtitles();
  else if (c === 'KeyM') toggleMute();
  else if (c === 'KeyF') toggleFullscreen();
  else if (c === 'KeyS') toggleFav();
  else if (c === 'KeyV') toggleFavOnly();
  else if (c === 'KeyB') toggleTestBars();
  else if (c === 'KeyP') powerOff();
  else if (c === 'KeyT') goTheme('classic');
  else if (c === 'Minus' || c === 'NumpadSubtract') vol(-0.1);
  else if (c === 'Equal' || c === 'NumpadAdd') vol(0.1);
  else if (/^(Digit|Numpad)[1-9]$/.test(c)) selectPos(parseInt(c.slice(-1), 10));
});

// ---------- Εκκίνηση ----------
window.addEventListener('DOMContentLoaded', async () => {
  updateClock();
  setInterval(() => { updateClock(); updateEPG(); }, 1000);
  initTouchSwipe();
  $('power-btn').onclick = powerOn;
  const ok = await loadChannels();
  if (!ok) {
    $('power-msg').textContent = 'Δεν βρέθηκε το greek.json. Τρέξε: python3 build_greek.py';
    return;
  }
  const saved = lsGet('retrotv_gr_chkey', '');
  const idx = channels.findIndex(x => chKey(x) === saved);
  cur = idx >= 0 ? idx : 0;
  applyFilter(channels[cur].decade);
  renderDecadePills(); renderChannelPills(); updateUI();
  $('power-msg').textContent = channels.length + ' κανάλια έτοιμα';
});
