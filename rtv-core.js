/* RETRO TV ΕΛΛΑΔΑ - κοινός πυρήνας (engine): δεδομένα, πρόγραμμα, players, διαλείμματα, OSD, θέματα */
(function (global) {
  'use strict';
  const R = { VERSION: 3, DECADES: [1970, 1980, 1990, 2000], channels: [], bumpers: {}, cur: null, playing: null,
              token: 0, fails: 0, active: false, manualBars: false };
  global.RTV = R;

  // ---------- βοηθητικά ----------
  function lsGet(k, d) { try { const x = localStorage.getItem(k); return x === null ? d : x; } catch (e) { return d; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  R.lsGet = lsGet; R.lsSet = lsSet;
  R.pad = n => String(n).padStart(2, '0');
  R.fmt = function (sec) {
    sec = Math.max(0, Math.floor(sec));
    const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    return (h ? h + ':' + R.pad(m) : m) + ':' + R.pad(s);
  };
  R.hms = function (sec) {
    sec = Math.max(0, Math.floor(sec));
    return R.pad(Math.floor(sec / 3600)) + ':' + R.pad(Math.floor((sec % 3600) / 60)) + ':' + R.pad(sec % 60);
  };
  R.hhmm = ms => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  R.esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  R.decLabel = d => d + 's';
  R.kindName = ch => ch.label || ch.kind;
  R.key = ch => ch.decade + '|' + ch.kind;
  R.stereo = dec => (dec === 1970 ? 'MONO' : 'STEREO');
  function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  R.hash = hash;

  // ---------- γεγονότα ----------
  const H = {};
  R.on = (n, f) => { (H[n] = H[n] || []).push(f); };
  function emit(n, a) { (H[n] || []).forEach(f => { try { f(a); } catch (e) { console.error('[RTV]', n, e); } }); }
  R.emit = emit;
  setInterval(() => emit('tick'), 1000);

  // ---------- δεδομένα ----------
  R.chan = (dec, order) => R.channels.find(c => c.decade === dec && c.order === order) || null;
  R.inDecade = dec => R.channels.filter(c => c.decade === dec);
  R.presentDecades = () => R.DECADES.filter(d => R.channels.some(c => c.decade === d));

  function interleave(ch, pool) {
    if (!pool || !pool.length) return;
    const out = [];
    const h = hash(ch.decade + '|' + ch.kind);
    let last = -1;
    ch.items.forEach((it, idx) => {
      out.push(it);
      let k = (h + idx * 7 + Math.floor(idx / 3)) % pool.length;
      if (pool.length > 1 && k === last) k = (k + 1) % pool.length;
      last = k;
      const b = pool[k];
      out.push({ src: b.src, id: b.id, title: b.title, dur: b.dur, bumper: true });
    });
    ch.items = out;
  }
  R.load = async function () {
    let list = [], bum = {};
    try {
      const r = await fetch('greek.json?t=' + Date.now(), { cache: 'no-store' });
      if (!r.ok) throw new Error('nojson');
      list = (await r.json()).channels || [];
    } catch (e) { R.channels = []; return false; }
    try {
      const r = await fetch('bumpers.json?t=' + Date.now(), { cache: 'no-store' });
      if (r.ok) bum = (await r.json()).bumpers || {};
    } catch (e) {}
    R.bumpers = bum;
    list = list.filter(c => c.items && c.items.length);
    list.forEach(c => {
      c.decade = Number(c.decade);
      c.order = Number(c.order) || 99;
      c.programs = c.items.length;
      interleave(c, bum[String(c.decade)]);
      c.total = c.items.reduce((s, i) => s + i.dur, 0);
    });
    R.channels = list.filter(c => R.DECADES.includes(c.decade));
    R.channels.sort((a, b) => (R.DECADES.indexOf(a.decade) - R.DECADES.indexOf(b.decade)) || (a.order - b.order));
    return R.channels.length > 0;
  };

  R.slot = function (ch, now) {
    const t = ((now || Date.now()) / 1000) % ch.total;
    let acc = 0;
    for (let i = 0; i < ch.items.length; i++) {
      const d = ch.items[i].dur;
      if (t < acc + d) return { i, off: t - acc };
      acc += d;
    }
    return { i: 0, off: 0 };
  };
  // Τρέχον στοιχείο (πρόγραμμα ή διάλειμμα) + επόμενα ΠΡΟΓΡΑΜΜΑΤΑ (χωρίς διαλείμματα)
  R.epg = function (ch, n) {
    n = n || 2;
    const s = R.slot(ch), items = ch.items, len = items.length;
    const start0 = Date.now() - s.off * 1000;
    const cur = { item: items[s.i], i: s.i, start: start0, off: s.off };
    const list = [];
    let t = start0 + items[s.i].dur * 1000, i = (s.i + 1) % len, guard = 0;
    while (list.length < n && guard++ < len * 2 + 2) {
      const it = items[i];
      if (!it.bumper) list.push({ item: it, i, start: t });
      t += it.dur * 1000;
      i = (i + 1) % len;
    }
    return { cur, list };
  };

  // ---------- CSS ----------
  R.injectCSS = function () {
    if (document.getElementById('rtv-core-css')) return;
    const st = document.createElement('style');
    st.id = 'rtv-core-css';
    st.textContent =
      '#rtv-stage{position:absolute;inset:0;z-index:0;background:#000;overflow:hidden}' +
      '#rtv-ytwrap,#rtv-dmwrap{position:absolute;inset:0;overflow:hidden;background:#000;z-index:1}' +
      '#rtv-ytwrap iframe,#rtv-yt,#rtv-dmwrap iframe{position:absolute;left:0;width:100%;border:0;' +
        'top:calc(0px - max(76px,14%));height:calc(100% + 2 * max(76px,14%))}' +
      '#rtv-dmwrap{display:none}' +
      '#rtv-bars{position:absolute;inset:0;z-index:2;display:none;background:linear-gradient(90deg,#c0c0c0 0 14.28%,#c0c000 0 28.57%,#00c0c0 0 42.85%,#00c000 0 57.14%,#c000c0 0 71.43%,#c00000 0 85.71%,#0000c0 0)}' +
      '#rtv-bars.on{display:block}' +
      '#rtv-bars::after{content:"";position:absolute;left:0;right:0;bottom:0;height:22%;background:linear-gradient(90deg,#0000c0 0 14.28%,#111 0 28.57%,#c000c0 0 42.85%,#111 0 57.14%,#00c0c0 0 71.43%,#111 0 85.71%,#c0c0c0 0)}' +
      '#rtv-bars-txt{position:absolute;left:50%;top:44%;transform:translate(-50%,-50%);background:#000;color:#fff;padding:.3em .8em;font:14px "Courier New",monospace;letter-spacing:.12em;white-space:nowrap;z-index:1}' +
      '#rtv-noise{position:absolute;inset:0;width:100%;height:100%;z-index:3;image-rendering:pixelated;display:none;background:#000}' +
      '#rtv-noise.on{display:block}' +
      '#rtv-shield{position:absolute;inset:0;z-index:4;background:transparent;touch-action:pan-y;-webkit-user-select:none;user-select:none}' +
      '#rtv-osd{position:absolute;top:5%;right:5%;z-index:60;pointer-events:none;text-align:right;white-space:pre;line-height:.95;' +
        'font-family:"VT323","Courier New",monospace;color:#4dff4d;font-size:clamp(18px,4.6vw,34px);' +
        'text-shadow:0 0 6px rgba(77,255,77,.85),2px 2px 0 #000,-1px -1px 0 #000;opacity:0;transition:opacity .15s}' +
      '#rtv-osd.on{opacity:1}' +
      '#rtv-osd small{display:block;font-size:.55em;letter-spacing:.06em;opacity:.9}' +
      '#rtv-fab{position:fixed;z-index:99990;width:40px;height:40px;border-radius:50%;background:rgba(10,10,30,.78);color:#4dff4d;' +
        'border:1px solid rgba(77,255,77,.5);font:20px/38px monospace;text-align:center;cursor:pointer;touch-action:none;user-select:none}' +
      '#rtv-panel{position:fixed;z-index:99991;min-width:230px;max-width:86vw;max-height:80vh;overflow:auto;background:#0b0e14;color:#eee;' +
        'border:1px solid #4dff4d;border-radius:12px;padding:10px;font:13px "Courier New",monospace;display:none;box-shadow:0 8px 30px #000}' +
      '#rtv-panel.on{display:block}' +
      '#rtv-panel h4{margin:6px 0 4px;color:#ffd400;font-size:12px;letter-spacing:.1em}' +
      '#rtv-panel button,#rtv-panel a{display:block;width:100%;text-align:left;margin:3px 0;padding:8px 10px;border-radius:8px;' +
        'background:#1a2030;color:#ddd;border:1px solid #333;font:inherit;cursor:pointer;text-decoration:none;box-sizing:border-box}' +
      '#rtv-panel button.on{background:#b00020;color:#fff;border-color:#e0405a}' +
      '#rtv-splash{position:fixed;inset:0;z-index:99999;background:#000;display:flex;flex-direction:column;align-items:center;' +
        'justify-content:center;gap:14px;text-align:center;padding:20px;color:#4dff4d;font-family:"Courier New",monospace}' +
      '#rtv-splash h1{margin:0;font-size:clamp(26px,7vw,52px);letter-spacing:.2em;text-shadow:0 0 12px #0f0}' +
      '#rtv-splash button{font:bold 20px "Courier New",monospace;padding:14px 30px;border-radius:10px;border:1px solid #e0405a;background:#b00020;color:#fff;cursor:pointer}' +
      '#rtv-splash p,#rtv-splash a{color:#999;font-size:13px;margin:0}' +
      '#rtv-splash a{color:#ffd400}';
    document.head.appendChild(st);
  };

  // ---------- OSD ----------
  let osdEl = null, osdT = null;
  R.osdMount = function (host) {
    R.injectCSS();
    if (osdEl && osdEl.parentNode) osdEl.parentNode.removeChild(osdEl);
    osdEl = document.createElement('div');
    osdEl.id = 'rtv-osd';
    host.appendChild(osdEl);
  };
  // lines: string ή [γραμμή1, γραμμή2]. Εμφανίζεται 2 δευτερόλεπτα πάνω δεξιά.
  R.osd = function (lines, ms) {
    if (!osdEl) return;
    if (!Array.isArray(lines)) lines = [lines];
    osdEl.innerHTML = R.esc(lines[0] || '') + (lines[1] ? '<small>' + R.esc(lines[1]) + '</small>' : '');
    osdEl.classList.add('on');
    clearTimeout(osdT);
    osdT = setTimeout(() => osdEl.classList.remove('on'), ms || 2000);
  };
  R.osdTune = ch => ['CH ' + R.pad(ch.order) + '  ' + R.stereo(ch.decade), R.kindName(ch).toUpperCase() + ' • ' + R.decLabel(ch.decade)];

  // ---------- οθόνη (stage) ----------
  R.el = null;
  let noiseOn = false, noiseImg = null, revealT = null, revealT2 = null, barsT = null, slotT = null;
  R.mount = function (host, opts) {
    opts = opts || {};
    R.injectCSS();
    if (host.ownerDocument.defaultView.getComputedStyle(host).position === 'static') host.style.position = 'relative';
    const st = document.createElement('div');
    st.id = 'rtv-stage';
    st.innerHTML = '<div id="rtv-ytwrap"><div id="rtv-yt"></div></div><div id="rtv-dmwrap"></div>' +
      '<div id="rtv-bars"><div id="rtv-bars-txt"></div></div><canvas id="rtv-noise" width="160" height="120"></canvas><div id="rtv-shield"></div>';
    if (opts.before && opts.before.parentNode === host) host.insertBefore(st, opts.before); else host.appendChild(st);
    R.el = { stage: st, ytwrap: st.querySelector('#rtv-ytwrap'), dmwrap: st.querySelector('#rtv-dmwrap'),
             bars: st.querySelector('#rtv-bars'), barsTxt: st.querySelector('#rtv-bars-txt'),
             noise: st.querySelector('#rtv-noise'), shield: st.querySelector('#rtv-shield') };
    R.el.shield.addEventListener('contextmenu', e => e.preventDefault());
    R.el.shield.addEventListener('click', () => { try { if (R.yt) R.yt.playVideo(); } catch (e) {} });
    ytInit();
  };
  R.setFilter = function (f) { if (R.el) { R.el.ytwrap.style.filter = f || ''; R.el.dmwrap.style.filter = f || ''; } };

  function drawNoise() {
    const c = R.el.noise, ctx = c.getContext && c.getContext('2d');
    if (!ctx) return;
    if (!noiseImg) noiseImg = ctx.createImageData(c.width, c.height);
    const d = noiseImg.data;
    for (let k = 0; k < d.length; k += 4) { const g = Math.random() * 255; d[k] = d[k + 1] = d[k + 2] = g; d[k + 3] = 255; }
    ctx.putImageData(noiseImg, 0, 0);
  }
  function noiseStart() {
    if (!R.el || noiseOn) return;
    noiseOn = true;
    R.el.noise.classList.add('on');
    (function frame() { if (!noiseOn) return; drawNoise(); requestAnimationFrame(frame); })();
  }
  function noiseStop() { noiseOn = false; if (R.el) R.el.noise.classList.remove('on'); }
  let pollT = null;
  function hideStage(wait) {
    if (!R.el) return;
    R._tuneAt = Date.now();
    R._quiet = true; applyVol();   // σιωπή όσο φαίνεται το χιόνι: ήχος και εικόνα ξεκινούν μαζί
    noiseStart();   // το «χιόνι» ΚΑΛΥΠΤΕΙ το iframe, δεν το κρύβει (το opacity:0 μπορεί να μπλοκάρει το YouTube)
    clearTimeout(revealT); clearTimeout(revealT2); clearInterval(pollT);
    revealT = setTimeout(reveal, wait || 2200);
    pollT = setInterval(() => {   // αν χαθεί το γεγονός PLAYING, ελέγχουμε μόνοι μας την κατάσταση
      try { if (R.ytReady && R.playing && R.playing.item.src === 'yt' && R.yt.getPlayerState() === 1) reveal(); } catch (e) {}
    }, 250);
  }
  function reveal() {
    if (!R.el) return;
    clearTimeout(revealT); clearInterval(pollT);
    const wait = Math.max(0, 300 - (Date.now() - (R._tuneAt || 0)));
    clearTimeout(revealT2);
    revealT2 = setTimeout(() => { noiseStop(); R._quiet = false; applyVol(); }, wait);
  }

  // ---------- μπάρες χρωμάτων + μπιπ ----------
  let actx = null, osc = null;
  function startBeep() {
    try {
      if (!actx) actx = new (global.AudioContext || global.webkitAudioContext)();
      if (actx.state === 'suspended') actx.resume();
      stopBeep();
      osc = actx.createOscillator();
      const g = actx.createGain();
      osc.frequency.value = 1000;
      g.gain.value = R.muted ? 0 : 0.04;
      osc.connect(g).connect(actx.destination);
      osc.start();
    } catch (e) {}
  }
  function stopBeep() { try { if (osc) { osc.stop(); osc.disconnect(); osc = null; } } catch (e) {} }
  R.showBars = function (label, ms, retry) {
    if (!R.el) return;
    R.el.barsTxt.textContent = label;
    R.el.bars.classList.add('on');
    noiseStop();
    startBeep();
    clearTimeout(barsT);
    if (ms) barsT = setTimeout(() => { R.hideBars(); if (retry && R.active && R.cur) R.tune(R.cur); }, ms);
  };
  R.hideBars = function () {
    clearTimeout(barsT);
    if (R.el) R.el.bars.classList.remove('on');
    stopBeep();
    R.manualBars = false;
  };
  R.setManualBars = function (on) {
    if (!R.el) return;
    if (on) {
      clearTimeout(barsT); stopBeep();
      R.manualBars = true;
      R.el.barsTxt.textContent = 'ΕΡΤ-2 // ΔΟΚΙΜΑΣΤΙΚΟ ΣΗΜΑ 1kHz';
      R.el.bars.classList.add('on');
      R.osd(['AV-1', 'ΔΟΚΙΜΑΣΤΙΚΟ ΣΗΜΑ']);
    } else R.hideBars();
  };

  // ---------- ήχος / υπότιτλοι ----------
  R.muted = false;
  R.volume = parseInt(lsGet('retrotv_gr_vol', '100'), 10); if (isNaN(R.volume)) R.volume = 100;
  R.cc = { on: lsGet('retrotv_gr_cc', '0') === '1', lang: lsGet('retrotv_gr_cclang', 'el') };
  let ccTok = -1;
  function applyVol() {
    if (!R.ytReady) return;
    try { R.yt.setVolume(R._quiet ? 0 : R.volume); if (R.muted) R.yt.mute(); else R.yt.unMute(); } catch (e) {}
  }
  function applyCC() {
    if (!R.ytReady) return;
    try {
      if (R.cc.on) { R.yt.loadModule('captions'); R.yt.setOption('captions', 'track', { languageCode: R.cc.lang }); }
      else R.yt.unloadModule('captions');
    } catch (e) {}
  }
  R.setMuted = function (m) { R.muted = !!m; applyVol(); };
  R.setVolume = function (v) { R.volume = Math.min(100, Math.max(0, Math.round(v))); lsSet('retrotv_gr_vol', R.volume); applyVol(); };
  R.setCC = function (on) { R.cc.on = !!on; lsSet('retrotv_gr_cc', R.cc.on ? '1' : '0'); applyCC(); emit('cc', R.cc); };
  R.setCCLang = function (l) { R.cc.lang = l; lsSet('retrotv_gr_cclang', l); if (R.cc.on) applyCC(); emit('cc', R.cc); };

  // ---------- players ----------
  R.yt = null; R.ytReady = false;
  let ytPending = null, ytFailed = false;
  function ytInit() {
    if (R.yt || global.__rtvYtLoading) return;
    global.__rtvYtLoading = true;
    global.onYouTubeIframeAPIReady = function () {
      R.yt = new global.YT.Player('rtv-yt', {
        width: '100%', height: '100%',
        playerVars: { autoplay: 1, controls: 0, disablekb: 1, fs: 0, rel: 0, playsinline: 1, modestbranding: 1,
                      iv_load_policy: 3, origin: location.origin, hl: 'el', cc_lang_pref: R.cc.lang, cc_load_policy: R.cc.on ? 1 : 0 },
        events: {
          onReady: () => { R.ytReady = true; applyVol(); if (ytPending) { const p = ytPending; ytPending = null; ytPlay(p.id, p.off); } },
          onStateChange: ytState,
          onApiChange: () => { if (R.cc.on) applyCC(); },
          onError: e => { if (R.playing && R.playing.tk === R.token) onPlayError(e.data); },
          onAutoplayBlocked: () => R.osd(['ΠΑΤΑ ΟΠΟΥΔΗΠΟΤΕ', 'για αναπαραγωγή'])
        }
      });
    };
    const t = document.createElement('script');
    t.src = 'https://www.youtube.com/iframe_api';
    t.onerror = () => { ytFailed = true; };
    document.head.appendChild(t);
  }
  function ytPlay(id, off) {
    if (ytFailed) { R.showBars('ΧΩΡΙΣ ΣΗΜΑ · δεν φορτώνει το YouTube', 8000, true); return; }
    if (!R.ytReady) { ytPending = { id, off }; return; }
    R.yt.loadVideoById({ videoId: id, startSeconds: Math.max(0, Math.floor(off)) });
    applyVol();
  }
  function ytState(e) {
    const p = R.playing;
    if (!p || p.tk !== R.token) return;
    if (e.data === 1) {                      // PLAYING
      R.fails = 0; reveal();
      if (ccTok !== R.token) { ccTok = R.token; applyCC(); }
      emit('play', p);
    } else if (e.data === 0) R.tune(R.cur, { auto: true, afterEnd: true });   // ENDED
  }
  function dmPlay(id, off) {
    const o = Math.max(0, Math.floor(off)), q = encodeURIComponent(id);
    const url = global.DM_PLAYER_ID
      ? 'https://geo.dailymotion.com/player/' + encodeURIComponent(global.DM_PLAYER_ID) + '.html?video=' + q + '&startTime=' + o + '&autoplay=true&mute=' + (R.muted ? 1 : 0)
      : 'https://www.dailymotion.com/embed/video/' + q + '?autoplay=1&start=' + o + '&mute=' + (R.muted ? 1 : 0);
    R.el.dmwrap.innerHTML = '<iframe allow="autoplay; fullscreen; picture-in-picture" allowfullscreen src="' + url + '"></iframe>';
  }
  function showSrc(src) {
    if (!R.el) return;
    R.el.ytwrap.style.visibility = src === 'yt' ? 'visible' : 'hidden';
    R.el.dmwrap.style.display = src === 'dm' ? 'block' : 'none';
    if (src !== 'yt') { ytPending = null; if (R.ytReady) { try { R.yt.stopVideo(); } catch (e) {} } }
    if (src !== 'dm') R.el.dmwrap.innerHTML = '';
  }
  function onPlayError(code) {
    R.fails++;
    emit('error', { code });
    if (code === 153) { showSrc('none'); R.showBars('ΣΦΑΛΜΑ 153 · άνοιξε από http://localhost', 10000, true); return; }
    if (R.fails >= 3) { showSrc('none'); R.showBars('ΧΩΡΙΣ ΣΗΜΑ', 10000, true); return; }
    const tk = R.token, i = R.playing ? R.playing.i : 0;
    setTimeout(() => { if (tk === R.token && R.cur) R.tune(R.cur, { auto: true, next: i + 1 }); }, 800);
  }

  // ---------- συντονισμός ----------
  R.tune = function (ch, opts) {
    opts = opts || {};
    if (!opts.auto) R.fails = 0;
    clearTimeout(slotT);
    if (!R.manualBars) R.hideBars();
    const tk = ++R.token;
    R.cur = ch;
    const len = ch.items.length;
    let s = R.slot(ch);
    if (opts.next != null) s = { i: opts.next % len, off: 0 };
    else if (opts.afterEnd && R.playing && R.playing.ch === ch && R.playing.i === s.i) s = { i: (s.i + 1) % len, off: 0 };
    else if (s.off > ch.items[s.i].dur - 3) s = { i: (s.i + 1) % len, off: 0 };
    const it = ch.items[s.i];
    R.playing = { ch, i: s.i, item: it, start: Date.now() - s.off * 1000, tk, bumper: !!it.bumper };
    hideStage(it.src === 'dm' ? 2500 : 2200);
    showSrc(it.src);
    if (it.src === 'dm') dmPlay(it.id, s.off); else ytPlay(it.id, s.off);
    slotT = setTimeout(() => { if (tk === R.token) R.tune(ch, { auto: true }); }, Math.max(1, it.dur - s.off) * 1000 + 300);
    emit('tune', { ch, playing: R.playing, auto: !!opts.auto });
  };
  R.stop = function () {
    R.token++;
    clearTimeout(slotT); clearTimeout(revealT); clearTimeout(revealT2); clearInterval(pollT); R._quiet = false;
    showSrc('none');
    noiseStop();
    R.playing = null;
  };

  // ---------- θέματα ----------
  R.themes = () => global.RTV_THEMES || [{ slug: 'classic', file: 'index.html', name: 'Κλασικό', colors: [] }];
  R.theme = () => lsGet('retrotv_gr_theme', 'classic');
  R.goTheme = function (slug) {
    lsSet('retrotv_gr_theme', slug);
    const t = R.themes().find(x => x.slug === slug);
    location.href = t ? t.file : 'index.html';
  };

  // ---------- πλωτό κουμπί ⚙ (θέμα, υπότιτλοι) για τα θέματα-σχέδια ----------
  R.fab = function () {
    R.injectCSS();
    if (document.getElementById('rtv-fab')) return;
    const b = document.createElement('div');
    b.id = 'rtv-fab'; b.textContent = '⚙'; b.title = 'Ρυθμίσεις / Θέμα';
    const p = document.createElement('div');
    p.id = 'rtv-panel';
    document.body.appendChild(b); document.body.appendChild(p);
    let pos = null; try { pos = JSON.parse(lsGet('retrotv_gr_fabpos', 'null')); } catch (e) {}
    function place() {
      if (pos) { b.style.left = pos.x + 'px'; b.style.top = pos.y + 'px'; b.style.right = b.style.bottom = 'auto'; }
      else { b.style.right = '10px'; b.style.bottom = '96px'; }
    }
    place();
    function renderPanel() {
      const cur = R.theme();
      p.innerHTML = '<h4>ΘΕΜΑ</h4>' +
        R.themes().map(t => '<button data-theme="' + t.slug + '" class="' + (t.slug === cur ? 'on' : '') + '">' + R.esc(t.name) + '</button>').join('') +
        '<h4>ΥΠΟΤΙΤΛΟΙ</h4>' +
        '<button id="rtv-cc" class="' + (R.cc.on ? 'on' : '') + '">ΥΠΟΤΙΤΛΟΙ: ' + (R.cc.on ? 'ON' : 'OFF') + '</button>' +
        '<button id="rtv-ccl">ΓΛΩΣΣΑ ΥΠΟΤΙΤΛΩΝ: ' + R.cc.lang.toUpperCase() + '</button>' +
        '<a href="themes.html">Όλα τα θέματα…</a>';
    }
    p.addEventListener('click', e => {
      const t = e.target.closest('[data-theme]');
      if (t) { R.goTheme(t.dataset.theme); return; }
      if (e.target.closest('#rtv-cc')) { R.setCC(!R.cc.on); R.osd(R.cc.on ? 'ΥΠΟΤΙΤΛΟΙ: ON (' + R.cc.lang.toUpperCase() + ')' : 'ΥΠΟΤΙΤΛΟΙ: OFF'); renderPanel(); }
      else if (e.target.closest('#rtv-ccl')) { R.setCCLang(R.cc.lang === 'el' ? 'en' : 'el'); renderPanel(); }
    });
    function openPanel() {
      renderPanel();
      p.classList.add('on');
      const r = b.getBoundingClientRect();
      p.style.left = Math.max(8, Math.min(window.innerWidth - 250, r.left - 200)) + 'px';
      p.style.top = Math.max(8, Math.min(window.innerHeight - 260, r.top - 250)) + 'px';
    }
    let drag = null;
    b.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY, moved: false, r: b.getBoundingClientRect() }; try { b.setPointerCapture(e.pointerId); } catch (x) {} });
    b.addEventListener('pointermove', e => {
      if (!drag) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 6) drag.moved = true;
      if (drag.moved) {
        pos = { x: Math.max(0, Math.min(window.innerWidth - 40, drag.r.left + dx)), y: Math.max(0, Math.min(window.innerHeight - 40, drag.r.top + dy)) };
        place(); p.classList.remove('on');
      }
    });
    b.addEventListener('pointerup', () => {
      if (!drag) return;
      if (drag.moved) lsSet('retrotv_gr_fabpos', JSON.stringify(pos));
      else if (p.classList.contains('on')) p.classList.remove('on'); else openPanel();
      drag = null;
    });
    R.on('cc', () => { if (p.classList.contains('on')) renderPanel(); });
  };

  // ---------- οθόνη εκκίνησης (για τα θέματα-σχέδια) ----------
  R.splash = function (opts) {
    R.injectCSS();
    const d = document.createElement('div');
    d.id = 'rtv-splash';
    d.innerHTML = '<h1>RETRO TV ΕΛΛΑΔΑ</h1><p>Θέμα: ' + R.esc(opts.themeName || '') + '</p><button id="rtv-start" disabled>⏻ ΕΝΑΡΞΗ</button>' +
      '<p id="rtv-splash-msg">Φόρτωση καναλιών...</p><a href="themes.html">Αλλαγή θέματος</a>';
    document.body.appendChild(d);
    const btn = d.querySelector('#rtv-start'), msg = d.querySelector('#rtv-splash-msg');
    btn.addEventListener('click', () => opts.onStart && opts.onStart());
    return { el: d, ready(text) { btn.disabled = false; msg.textContent = text || ''; }, fail(text) { msg.textContent = text; }, hide() { d.style.display = 'none'; } };
  };
  // ---------- Service worker: η εφαρμογή ανοίγει και χωρίς server (αφού φορτωθεί μία φορά) ----------
  try {
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
      navigator.serviceWorker.register('sw.js').catch(function () {});
    }
  } catch (e) {}
})(window);
