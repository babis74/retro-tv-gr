/* RETRO TV ΕΛΛΑΔΑ - κλασικό θέμα (πάνω στον κοινό πυρήνα rtv-core.js) */
(function () {
  'use strict';
  const R = window.RTV;
  const $ = id => document.getElementById(id);
  const tv = $('tv'), guide = $('guide'), scr = $('screen');
  const FILTERS = { 1970: 'sepia(.35) saturate(1.2) contrast(.95)', 1980: 'saturate(1.35) contrast(1.05)', 1990: 'saturate(1.1) contrast(1.05)', 2000: '' };

  let isOn = false, guideOpen = false, sel = null, guideTimer = null, numBuf = '', numT = null;
  let favs = new Set(); try { favs = new Set(JSON.parse(R.lsGet('retrotv_gr_fav', '[]'))); } catch (e) {}
  let favOnly = R.lsGet('retrotv_gr_favonly', '0') === '1';

  R.mount(scr);
  R.osdMount(scr);

  // ---------- Πλοήγηση ----------
  function renderNav() {
    const ch = R.cur;
    if (!ch) return;
    $('decs').innerHTML = R.presentDecades().map(d =>
      '<div class="tab' + (d === ch.decade ? ' on' : '') + '" data-dec="' + d + '">' + R.decLabel(d) + '</div>').join('');
    $('cats').innerHTML = R.inDecade(ch.decade).map(c =>
      '<div class="chip' + (c === ch ? ' on' : '') + '" data-ck="' + R.esc(R.key(c)) + '">' + c.order + ' ' + R.esc(R.kindName(c)) + (favs.has(R.key(c)) ? ' ★' : '') + '</div>').join('');
  }
  $('nav').addEventListener('click', e => {
    if (!isOn) return;
    const t = e.target.closest('[data-dec]');
    if (t) { goDec(parseInt(t.dataset.dec, 10)); return; }
    const c = e.target.closest('[data-ck]');
    if (c) { const ch = R.channels.find(x => R.key(x) === c.dataset.ck); if (ch) go(ch); }
  });
  function go(ch) { R.hideBars(); R.tune(ch); }
  function goDec(d) {
    const list = R.inDecade(d);
    if (!list.length) return;
    const ch = R.cur;
    go(list.find(c => c.kind === ch.kind) || list.find(c => c.order === ch.order) || list[0]);
  }
  function changeDec(dir) {
    const decs = R.presentDecades(), p = decs.indexOf(R.cur.decade);
    goDec(decs[(p + dir + decs.length) % decs.length]);
  }
  function zap(dir) {
    let list = R.inDecade(R.cur.decade);
    if (favOnly) { const f = list.filter(c => favs.has(R.key(c))); if (f.length) list = f; }
    const p = list.indexOf(R.cur);
    go(p < 0 ? list[dir > 0 ? 0 : list.length - 1] : list[(p + dir + list.length) % list.length]);
  }
  function byNumber(n) {
    const ch = R.inDecade(R.cur.decade).find(c => c.order === n);
    if (ch) go(ch); else R.showBars('ΧΩΡΙΣ ΣΗΜΑ  ' + n, 2500, false);
  }
  function typeDigit(d) {
    numBuf += d;
    R.osd('CH ' + numBuf);
    clearTimeout(numT);
    numT = setTimeout(() => { const n = parseInt(numBuf, 10); numBuf = ''; byNumber(n); }, 900);
  }

  // ---------- Μπάρες πάνω/κάτω ----------
  function updateBars() {
    const ch = R.cur;
    if (!ch || !isOn) return;
    const e = R.epg(ch, 2), c = e.cur, it = c.item, el = Math.min(it.dur, c.off), f = R.fmt;
    $('chNum').textContent = R.pad(ch.order);
    $('chFav').textContent = favs.has(R.key(ch)) ? '★' : '';
    $('chName').textContent = R.kindName(ch).toUpperCase();
    $('chDec').textContent = R.decLabel(ch.decade);
    $('clock').textContent = R.hhmm(Date.now());
    $('npTitle').textContent = it.bumper ? '📺 ΔΙΑΦΗΜΙΣΤΙΚΟ ΔΙΑΛΕΙΜΜΑ · ' + it.title : it.title;
    $('npTime').textContent = f(el) + ' / ' + f(it.dur) + '  (-' + f(it.dur - el) + ')';
    $('progFill').style.width = (100 * el / it.dur) + '%';
    const line = x => x ? R.hhmm(x.start) + '  ' + x.item.title + '  (' + f(x.item.dur) + ')' : '—';
    $('n1').textContent = line(e.list[0]);
    $('n2').textContent = line(e.list[1]);
  }

  // ---------- Οδηγός (EPG) ----------
  function renderGuide(keepSel) {
    const top = guide.scrollTop;
    let h = '<h2><span>ΟΔΗΓΟΣ RETRO TV ΕΛΛΑΔΑ</span><span>' + R.esc(R.hhmm(Date.now())) + '</span></h2>';
    h += '<div class="grow ghead"><div>ΚΑΤΗΓΟΡΙΑ</div><div>ΤΩΡΑ</div><div>ΜΕΤΑ</div><div>ΜΕΤΑ</div></div>';
    let lastDec = null;
    R.channels.forEach((ch, idx) => {
      if (ch.decade !== lastDec) { lastDec = ch.decade; h += '<div class="gdec">' + R.decLabel(ch.decade) + '</div>'; }
      const e = R.epg(ch, 2);
      const nowT = (e.cur.item.bumper ? '📺 ' : '') + e.cur.item.title;
      h += '<div class="grow' + (ch === sel ? ' sel' : '') + (ch === R.cur ? ' cur' : '') + '" data-i="' + idx + '">';
      h += '<div class="gch">' + ch.order + (favs.has(R.key(ch)) ? ' ★' : '') + ' ' + R.esc(R.kindName(ch)) + '</div>';
      h += '<div class="gp"><b>' + R.hhmm(e.cur.start) + '</b>' + R.esc(nowT) + '</div>';
      e.list.forEach(p => { h += '<div class="gp"><b>' + R.hhmm(p.start) + '</b>' + R.esc(p.item.title) + '</div>'; });
      h += '</div>';
    });
    h += '<div class="gfoot">↑↓ επιλογή · ENTER μετάβαση · G / ESC κλείσιμο</div>';
    guide.innerHTML = h;
    guide.scrollTop = top;
    if (keepSel) { const el = guide.querySelector('.grow.sel'); if (el) el.scrollIntoView({ block: 'nearest' }); }
  }
  function openGuide() { guideOpen = true; sel = R.cur; guide.classList.add('on'); renderGuide(true); guideTimer = setInterval(() => renderGuide(false), 15000); }
  function closeGuide() { guideOpen = false; guide.classList.remove('on'); clearInterval(guideTimer); }
  function toggleGuide() { guideOpen ? closeGuide() : openGuide(); }
  guide.addEventListener('click', e => {
    const row = e.target.closest('.grow[data-i]');
    if (row) { const ch = R.channels[parseInt(row.dataset.i, 10)]; closeGuide(); if (ch) go(ch); }
  });

  // ---------- Γεγονότα πυρήνα ----------
  R.on('tune', a => {
    const ch = a.ch;
    tv.className = 'd' + ch.decade;
    R.setFilter(FILTERS[ch.decade]);
    if (!a.auto) R.osd(R.osdTune(ch));
    R.lsSet('retrotv_gr_chkey', R.key(ch));
    renderNav(); updateBars();
    if (guideOpen) renderGuide(false);
  });
  R.on('tick', () => { updateBars(); });

  // ---------- Ένταση / υπότιτλοι / αγαπημένα ----------
  function vol(d) {
    R.setMuted(false);
    R.setVolume(R.volume + Math.round(d * 100));
    const n = Math.round(R.volume / 10);
    R.osd('VOL ' + '▮'.repeat(n) + '▯'.repeat(10 - n));
  }
  function toggleMute() { R.setMuted(!R.muted); R.osd(R.muted ? 'MUTE' : 'SOUND ON'); }
  function ccLabels() {
    document.querySelectorAll('[data-act="cc"]').forEach(b => { b.textContent = 'ΥΠΟΤΙΤΛΟΙ: ' + (R.cc.on ? 'ON' : 'OFF'); b.style.color = R.cc.on ? '#4dff4d' : ''; });
    document.querySelectorAll('[data-act="cclang"]').forEach(b => { b.textContent = 'ΥΠ: ' + R.cc.lang.toUpperCase(); });
  }
  function toggleCC() {
    R.setCC(!R.cc.on); ccLabels();
    const it = R.playing && R.playing.item;
    R.osd(R.cc.on ? (it && it.src === 'dm' ? 'ΔΕΝ ΥΠΟΣΤΗΡΙΖΕΤΑΙ (Dailymotion)' : 'ΥΠΟΤΙΤΛΟΙ: ON (' + R.cc.lang.toUpperCase() + ')') : 'ΥΠΟΤΙΤΛΟΙ: OFF');
  }
  function toggleCCLang() { R.setCCLang(R.cc.lang === 'el' ? 'en' : 'el'); ccLabels(); R.osd('ΥΠΟΤΙΤΛΑ: ' + R.cc.lang.toUpperCase()); }
  function toggleFav() {
    const k = R.key(R.cur);
    if (favs.has(k)) favs.delete(k); else favs.add(k);
    R.lsSet('retrotv_gr_fav', JSON.stringify([...favs]));
    R.osd(favs.has(k) ? '★ ΑΓΑΠΗΜΕΝΟ' : '☆ ΑΦΑΙΡΕΘΗΚΕ');
    updateBars(); renderNav();
    if (guideOpen) renderGuide(false);
  }
  function toggleFavOnly() {
    if (!favOnly && favs.size === 0) { R.osd('ΔΕΝ ΥΠΑΡΧΟΥΝ ΑΓΑΠΗΜΕΝΑ'); return; }
    favOnly = !favOnly;
    R.lsSet('retrotv_gr_favonly', favOnly ? '1' : '0');
    R.osd(favOnly ? '★ ΜΟΝΟ ΑΓΑΠΗΜΕΝΑ' : 'ΟΛΑ ΤΑ ΚΑΝΑΛΙΑ');
  }
  function toggleFull() { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(() => {}); }
  function toggleInfoBars() { document.body.classList.toggle('nobars'); }

  // ---------- Power ----------
  async function powerOn() {
    const ok = await R.load();
    if (!ok) { alert('Δεν βρέθηκε το greek.json. Τρέξε πρώτα: python3 build_greek.py'); return; }
    $('power').classList.add('hide');
    isOn = true; R.active = true;
    scr.classList.remove('crt-off'); scr.classList.add('crt-on');
    setTimeout(() => scr.classList.remove('crt-on'), 900);
    const saved = R.lsGet('retrotv_gr_chkey', '');
    R.tune(R.channels.find(c => R.key(c) === saved) || R.channels[0]);
  }
  function powerOff() {
    if (!isOn) return;
    isOn = false; R.active = false;
    R.stop(); R.hideBars(); closeGuide();
    $('rc').classList.remove('on');
    scr.classList.add('crt-off');
    setTimeout(() => { scr.classList.remove('crt-off'); $('power').classList.remove('hide'); }, 650);
  }

  // ---------- Είσοδος ----------
  function act(a) {
    switch (a) {
      case 'ch+': zap(1); break;
      case 'ch-': zap(-1); break;
      case 'dec+': changeDec(1); break;
      case 'dec-': changeDec(-1); break;
      case 'vol+': vol(0.1); break;
      case 'vol-': vol(-0.1); break;
      case 'mute': toggleMute(); break;
      case 'guide': toggleGuide(); break;
      case 'fav': toggleFav(); break;
      case 'favonly': toggleFavOnly(); break;
      case 'cc': toggleCC(); break;
      case 'cclang': toggleCCLang(); break;
      case 'info': toggleInfoBars(); break;
      case 'power': powerOff(); break;
      case 'full': toggleFull(); break;
      case 'remote': $('rc').classList.toggle('on'); break;
      case 'theme': location.href = 'themes.html'; break;
    }
  }
  document.querySelectorAll('[data-act]').forEach(b => b.addEventListener('click', () => { if (isOn) act(b.dataset.act); }));
  document.querySelectorAll('[data-d]').forEach(b => b.addEventListener('click', () => { if (isOn) typeDigit(b.dataset.d); }));
  $('pwr').onclick = powerOn;

  document.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey || !isOn) return;
    const c = e.code;
    if (c === 'KeyG') { toggleGuide(); return; }
    if (guideOpen) {
      const i = R.channels.indexOf(sel);
      if (c === 'Escape') closeGuide();
      else if (c === 'ArrowUp') { sel = R.channels[(i - 1 + R.channels.length) % R.channels.length]; renderGuide(true); }
      else if (c === 'ArrowDown') { sel = R.channels[(i + 1) % R.channels.length]; renderGuide(true); }
      else if (c === 'Enter' || c === 'NumpadEnter') { const ch = sel; closeGuide(); go(ch); }
      e.preventDefault();
      return;
    }
    if (c === 'ArrowUp' || c === 'PageUp') { zap(1); e.preventDefault(); }
    else if (c === 'ArrowDown' || c === 'PageDown') { zap(-1); e.preventDefault(); }
    else if (c === 'ArrowLeft') { changeDec(-1); e.preventDefault(); }
    else if (c === 'ArrowRight') { changeDec(1); e.preventDefault(); }
    else if (c === 'Minus' || c === 'NumpadSubtract') vol(-0.1);
    else if (c === 'Equal' || c === 'NumpadAdd') vol(0.1);
    else if (c === 'KeyM') toggleMute();
    else if (c === 'KeyF') toggleFull();
    else if (c === 'KeyI') toggleInfoBars();
    else if (c === 'KeyS') toggleFav();
    else if (c === 'KeyV') toggleFavOnly();
    else if (c === 'KeyC') toggleCC();
    else if (c === 'KeyT') location.href = 'themes.html';
    else if (c === 'KeyR') $('rc').classList.toggle('on');
    else if (c === 'KeyP') powerOff();
    else if (/^(Digit|Numpad)[0-9]$/.test(c)) typeDigit(c.slice(-1));
  });

  R.lsSet('retrotv_gr_theme', 'classic');
  ccLabels();
})();
