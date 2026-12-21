/* RETRO TV ΕΛΛΑΔΑ - προσαρμογέας (adapter): συνδέει τα θέματα-σχέδια (state / ARCHIVE_DATA / canvas) με τον πυρήνα RTV */
(function (global) {
  'use strict';
  const R = global.RTV;
  const SK = global.RTV_SKIN || { slug: 'skin', name: 'Θέμα' };
  const q = new URLSearchParams(location.search).get('theme');
  if (q === 'classic') { R.lsSet('retrotv_gr_theme', 'classic'); location.replace('index.html'); return; }
  R.lsSet('retrotv_gr_theme', SK.slug);

  // --- Έλεγχος ότι το θέμα έχει την αναμενόμενη δομή ---
  const S = typeof state !== 'undefined' ? state : null;
  const AD = typeof ARCHIVE_DATA !== 'undefined' ? ARCHIVE_DATA : (typeof ARCHIVE_DB !== 'undefined' ? ARCHIVE_DB : null);
  const canvas = document.getElementById('broadcast-canvas') || document.getElementById('tv-canvas');
  if (!S || !AD || !canvas) { console.error('[RTV] Το θέμα δεν έχει την αναμενόμενη δομή', { S: !!S, AD: !!AD, canvas: !!canvas }); return; }

  const DEC_KEYS = ['1970s', '1980s', '1990s', '2000s'];
  const call = (n, ...a) => { const f = global[n]; return typeof f === 'function' ? f(...a) : undefined; };
  const UPDATE_FN = ['updateUI', 'updateDisplay', 'updateProgramDisplay'].find(n => typeof global[n] === 'function');
  const GUIDE_FN = ['renderGuideSheet', 'renderEpgDrawer', 'renderGuideDrawer', 'renderGuideModal'].find(n => typeof global[n] === 'function');
  const BARS_KEY = ['testBars', 'smpteBars', 'testCard', 'colorBars', 'barsEnabled'].find(k => k in S);
  const GUIDE_KEY = ['guideOpen', 'epgOpen', 'drawerOpen'].find(k => k in S);

  // --- Κρύβουμε ό,τι είναι ψεύτικο: υπότιτλοι, δικό τους OSD ---
  const st = document.createElement('style');
  st.textContent = ['subtitle-wrapper', 'subtitle-text', 'subtitle-bar', 'subtitle-box', 'crt-subtitles', 'crt-captions',
                    'osd-popup', 'crt-osd', 'osd-overlay', 'osd-banner', 'osd-toast']
    .map(id => '#' + id).join(',') + '{display:none !important}';
  document.head.appendChild(st);

  // --- Απενεργοποίηση του ψεύτικου canvas ---
  ['initCanvas', 'initBroadcastCanvas'].forEach(n => { if (typeof global[n] === 'function') global[n] = function () {}; });
  canvas.style.display = 'none';
  const host = canvas.parentNode;
  R.mount(host, { before: canvas });
  R.osdMount(host);

  // --- Τα δεδομένα του σχεδίου αντικαθίστανται με πραγματικά ---
  function blank(msg) {
    return { now: msg, next: '—', later: '—', sub: '', scene: 'studio', note: '', elapsed: '0:00', total: '0:00', rem: '-0:00',
             time: '0:00 / 0:00', dur: '0:00 / 0:00', counter: '00:00:00', pct: 0 };
  }
  function entry(dec, order) {
    const ch = R.chan(dec, order);
    if (!ch) return blank('Δεν υπάρχει υλικό σε αυτό το κανάλι');
    const e = R.epg(ch, 2), it = e.cur.item, el = Math.min(it.dur, e.cur.off), f = R.fmt;
    const line = x => x ? R.hhmm(x.start) + ' ' + x.item.title + ' (' + f(x.item.dur) + ')' : '—';
    return { now: it.bumper ? '📺 Διαφημιστικό διάλειμμα · ' + it.title : it.title, next: line(e.list[0]), later: line(e.list[1]),
             sub: '', scene: 'studio', note: 'Πηγή: ' + (it.src === 'dm' ? 'Dailymotion' : 'YouTube'),
             elapsed: f(el), total: f(it.dur), rem: '-' + f(it.dur - el), time: f(el) + ' / ' + f(it.dur),
             dur: f(el) + ' / ' + f(it.dur), counter: R.hms(el), pct: Math.round(100 * el / it.dur) };
  }
  function fillData(loaded) {
    DEC_KEYS.forEach((dk, di) => {
      AD[dk] = AD[dk] || {};
      for (let order = 1; order <= 7; order++) AD[dk][order] = loaded ? entry(R.DECADES[di], order) : blank('Φόρτωση...');
    });
  }
  function refresh() {
    fillData(true);
    if (UPDATE_FN) call(UPDATE_FN);
    if (GUIDE_FN && GUIDE_KEY && S[GUIDE_KEY]) call(GUIDE_FN);
  }
  fillData(false);

  // --- Παρακολούθηση των επιλογών του χρήστη στο σχέδιο ---
  const lastSel = { dec: null, id: null }, last = { bars: false, muted: false, power: true, sub: false, vol: null, favs: '' };
  function selChannel() { return R.chan(parseInt(S.decade, 10), S.channelId); }
  function tuneToState() {
    const dec = parseInt(S.decade, 10), id = S.channelId;
    lastSel.dec = dec; lastSel.id = id;
    const ch = R.chan(dec, id);
    R.setFilter(FILTERS[dec]);
    if (!ch) { R.stop(); R.showBars('ΧΩΡΙΣ ΣΗΜΑ · κανάλι ' + R.pad(id), 0); R.osd(['CH ' + R.pad(id) + '  ' + R.stereo(dec), 'ΧΩΡΙΣ ΣΗΜΑ']); return; }
    R.tune(ch);
  }
  const FILTERS = { 1970: 'grayscale(100%) contrast(125%)', 1980: 'saturate(118%) sepia(14%) contrast(106%)',
                    1990: 'saturate(112%) contrast(104%)', 2000: 'saturate(105%)' };
  function sync() {
    if (!R.active) return;
    if (S.powerOn === false) { if (last.power) { last.power = false; R.stop(); R.el.stage.style.visibility = 'hidden'; } return; }
    if (!last.power) { last.power = true; R.el.stage.style.visibility = 'visible'; tuneToState(); }
    if (parseInt(S.decade, 10) !== lastSel.dec || S.channelId !== lastSel.id) tuneToState();
    if (BARS_KEY && !!S[BARS_KEY] !== last.bars) { last.bars = !!S[BARS_KEY]; R.setManualBars(last.bars); }
    if ('muted' in S && !!S.muted !== last.muted) { last.muted = !!S.muted; R.setMuted(last.muted); R.osd(last.muted ? 'MUTE' : 'VOL ' + R.volume); }
    if (typeof S.volume === 'number' && S.volume !== last.vol) {
      if (last.vol !== null) { R.setVolume(S.volume); const n = Math.round(S.volume / 10); R.osd('VOL ' + '▮'.repeat(n) + '▯'.repeat(10 - n)); }
      last.vol = S.volume;
    }
    if ('subtitles' in S && !!S.subtitles !== last.sub) { last.sub = !!S.subtitles; R.setCC(last.sub); R.osd(last.sub ? 'ΥΠΟΤΙΤΛΟΙ: ON (' + R.cc.lang.toUpperCase() + ')' : 'ΥΠΟΤΙΤΛΟΙ: OFF'); }
    if (S.favorites instanceof Set) {
      const k = [...S.favorites].sort().join(',');
      if (k !== last.favs) { last.favs = k; R.lsSet('retrotv_gr_skinfav', k); }
    }
  }
  setInterval(sync, 250);

  // --- Το OSD των σχεδίων περνά από τον δικό μας (πράσινο, πάνω δεξιά, 2 δευτερόλεπτα) ---
  const routeOsd = function (msg) {
    msg = String(msg == null ? '' : msg);
    if (/^(CH\s*0?\d|ΔΕΚΑΕΤΙΑ)/i.test(msg)) return;          // το κανάλι/δεκαετία τα δείχνει ο πυρήνας
    R.osd(msg);
  };
  global.showOSD = routeOsd;
  global.showToast = routeOsd;

  R.on('tune', a => {
    if (!a.auto) R.osd(R.osdTune(a.ch));
    R.lsSet('retrotv_gr_chkey', R.key(a.ch));
    if (a.ch) R.setFilter(FILTERS[a.ch.decade]);
  });
  R.on('tick', () => { if (R.active) refresh(); });
  R.on('cc', c => { if ('subtitles' in S) { S.subtitles = c.on; last.sub = c.on; if (UPDATE_FN) call(UPDATE_FN); } });

  // --- Εκκίνηση ---
  let sp = null;
  function alignState(ch) {
    const dk = ch.decade + 's';
    if (S.decade !== dk) call('selectDecade', dk);
    if (S.channelId !== ch.order) call('selectChannel', ch.order);
    S.decade = dk; S.channelId = ch.order;
  }
  function start() {
    const saved = R.lsGet('retrotv_gr_chkey', '');
    const ch = R.channels.find(c => R.key(c) === saved) || R.channels[0];
    sp.hide();
    R.active = true;
    S.powerOn = S.powerOn === false ? true : S.powerOn;
    if (S.favorites instanceof Set) {
      const k = R.lsGet('retrotv_gr_skinfav', '');
      if (k) { S.favorites.clear(); k.split(',').filter(Boolean).forEach(x => S.favorites.add(Number(x))); }
      last.favs = [...S.favorites].sort().join(',');
    }
    last.power = true; last.bars = false; last.muted = !!S.muted; last.sub = R.cc.on;
    if ('subtitles' in S) S.subtitles = R.cc.on;
    if (S.muted) R.setMuted(true);
    alignState(ch);
    tuneToState();
    R.fab();
    refresh();
  }
  sp = R.splash({ themeName: SK.name, onStart: start });
  R.load().then(ok => {
    if (!ok) { sp.fail('Δεν βρέθηκε το greek.json. Τρέξε: python3 build_greek.py'); return; }
    fillData(true);
    if (UPDATE_FN) call(UPDATE_FN);
    sp.ready(R.channels.length + ' κανάλια έτοιμα');
  });
  global.RTV_SKIN_STATE = { S, AD, sync, refresh };
})(window);
