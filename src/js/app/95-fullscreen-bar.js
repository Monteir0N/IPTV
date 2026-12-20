// [src/js/app] 95-fullscreen-bar.js: fullscreen player, navigation bar, pause/sound/exit. Part of ONE closure (joined by build.js), see README.md.
  // ---------- Fullscreen player ----------
  const setMsg = t => { $('#msg').textContent = t || ''; };
  function updateTitle(c) {
    const p = nowOf(c);
    $('#title').textContent = c.name + (p ? ' \u2014 ' + p.title + ' (' + fmt(p.start) + '\u2013' + fmt(p.end) + ')' : '');
    updateBar(c);
  }
  const fEng = createEngine(video,
    e => fail(e),
    () => { setMsg(''); if (active) { fullPlaying(active.c); info.full = active.c.name + ' \u00b7 playing'; refreshLog(); } },
    why => { // hls.js has sound but no picture: with automatic switching on, move this channel to the native player
      const a = active; if (!a) return;
      info.note = a.c.name + ': ' + why;
      if (autoEng && canNative() && !a.triedNative && !a.c._engSw) { a.c._engSw = 'native'; start(a.c, true); }
      refreshLog();
    });
  function stopFull() {
    fEng.close();
    if (sid) { try { mhub.video.close(sid); } catch (e) {} sid = null; }
    document.documentElement.classList.remove('native');
  }
  function start(c, triedNative) {
    stopFull();
    const headers = headersFor(c);
    active = { c, headers };
    const a0 = { triedNative: !!triedNative };
    active.triedNative = a0.triedNative;
    setMsg('Loading\u2026');
    info.full = c.name + ' (' + hostOf(c.url) + ') \u00b7 loading';
    refreshLog();

    // Same engine as the preview used: if hls.js played the preview, fullscreen uses hls.js too (same route and
    // VLC user-agent); if only the native player worked (or nothing was previewed), use the native player.
    const w = winMap.get(c.url);
    const fr = engineFor(c) === 'native' ? 'native' : ((w && ROUTES[w.route] && ROUTES[w.route].hls && w.route) || routeOrder(c)[0]); // chosen player; for hls the route that played the preview
    if (ROUTES[fr].hls && !a0.triedNative) {
      active.headers = previewHeaders(c, true);
      fEng.open(c, active.headers, ROUTES[fr].mode);
      return;
    }
    // Native path: the host's native player plays the stream behind the page
    // (no hls.js, no proxy, headers sent natively).
    if (hosted && mhub.capabilities.includes('video')) {
      sid = 'v' + Date.now();
      app.hidden = true;
      mhub.video.open({ sid, url: c.url, headers, isLive: true, title: c.name, poster: c.logo || undefined, muted: !soundOn, volume: 1 });
      nPaused = false;
      return;
    }
    // Fallback: hls.js through the host's stream proxy.
    fEng.open(c, headers);
  }
  let fTimer = null; // delayed start of the fullscreen player
  const ZAP_WAIT = 500; // ms between closing one stream and opening the next (raise it if a provider refuses quick reconnects)
  // Fullscreen WITHOUT a second connection: when the preview of this very channel is playing, the same stream is
  // enlarged to the whole screen (hls.js: the preview box is pinned over the window and the browser goes
  // fullscreen; native: the host's picture is un-zoomed and the host window goes fullscreen).
  function adoptPreview(c) {
    clearTimeout(pTimer); clearTimeout(fTimer);
    adopted = pNativeNow ? 'native' : 'hls';
    active = { c, headers: headersFor(c) };
    player.hidden = false;
    updateTitle(c); setMsg('');
    if (hosted) mhub.setImmersive(true);
    updateDepth();
    const root = document.documentElement;
    if (adopted === 'native') {
      sid = pSid; pSid = null; pLast = '';
      root.classList.remove('nprev'); root.classList.add('native');
      app.hidden = true;
      vsend(sid, 'zoom', { s: 1, x: 0, y: 0 });
      vsend(sid, 'fullscreen', { on: true });
    } else {
      root.classList.add('pfull');
      try { const r = root.requestFullscreen && root.requestFullscreen(); if (r && r.catch) r.catch(() => {}); } catch (e) {}
    }
    updateCtl();
    info.full = c.name + ' \u00b7 playing (same connection as the preview, ' + (adopted === 'native' ? 'native' : 'hls.js ' + pRoute) + ')';
    refreshLog();
  }
  // Gives the shared stream back to the preview (native) or shrinks it back into the box (hls.js).
  function releaseAdopted() {
    const a = adopted; adopted = '';
    const root = document.documentElement;
    if (a === 'native') {
      vsend(sid, 'fullscreen', { on: false });
      const back = sid; setTimeout(() => { if (pSid === back) vsend(back, 'fullscreen', { on: false }); }, 300); // repeat once in case the host missed it
      pSid = sid; sid = null; pLast = '';
      root.classList.remove('native'); root.classList.add('nprev');
    } else {
      root.classList.remove('pfull');
    }
    leaveBrowserFullscreen();
  }
  // Leaves browser fullscreen if it is on. Called whenever the player closes, whatever happened before
  // (for example after zapping with the arrow keys the stream is no longer "shared" but fullscreen is still on).
  function leaveBrowserFullscreen() {
    try { if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {}); } catch (e) {}
  }
  // Esc / the browser leaving fullscreen on its own also closes the shared fullscreen view.
  document.addEventListener('fullscreenchange', () => { if (adopted === 'hls' && !document.fullscreenElement && !player.hidden) closePlayer(); });
  function openFull(c) {
    lastFocus = document.activeElement;
    const same = sel === c && pPlaying && (pNativeNow ? !!pSid : ROUTES[pRoute].hls);
    if (sel !== c) select(c, true);
    cur = view.indexOf(c); c._exh = false;
    showBar(); toggleList(false);
    if (same) { adoptPreview(c); return; }
    clearTimeout(pTimer); const wasOn = pOn; pOn = false; pClose(); setPMsg(''); info.preview = 'stopped (fullscreen open)'; // providers often allow one connection
    player.hidden = false;
    updateTitle(c);
    if (hosted) mhub.setImmersive(true);
    updateDepth();
    // If a preview was just running, give the provider a moment to release that connection before the
    // native player connects (otherwise a one-connection provider can refuse the fullscreen stream).
    if (wasOn) { clearTimeout(fTimer); setMsg('Loading\u2026'); fTimer = setTimeout(() => { if (!player.hidden && cur === view.indexOf(c)) start(c); }, ZAP_WAIT); }
    else start(c);
  }
  // A source that fails in fullscreen moves on to the next untried source by itself, like the preview does (the
  // Left/Right arrows stay for choosing a better one by hand). Returns true when it moved on. Marks the failing
  // source (nextSource does it for channels with several sources). false = nothing left to try.
  function fullNext(c, msg) {
    if (!c || player.hidden || c._exh) return false; // _exh: every source already failed; wait for the viewer (arrows, channel change) instead of looping
    if (!(c.srcs && c.srcs.length > 1)) { markFail(c.url); return false; }
    if (!nextSource(c)) { c._exh = true; markRow(c); return false; }
    markRow(c); updateTitle(c);
    info.err = 'Fullscreen: source failed (' + msg + '), trying backup ' + (c.si + 1) + '/' + c.srcs.length;
    info.full = c.name + ' \u00b7 trying backup source ' + (c.si + 1) + '/' + c.srcs.length;
    setMsg('Source failed, trying backup ' + (c.si + 1) + '/' + c.srcs.length + '\u2026');
    refreshLog(); reopenFull(c);
    return true;
  }
  function fullPlaying(c) { if (c) { markOk(c.url); c._tried = null; c._exh = false; markRow(c); } } // this source works: forget earlier failures
  function fail(e) {
    const a = active; if (!a) return;
    if (fullNext(a.c, explain(e))) return;
    info.err = 'Fullscreen: ' + explain(e); info.full = a.c.name + ' \u00b7 error: ' + explain(e); markRow(a.c); refreshLog();
    // hls.js fullscreen failed: try the native player once (and remember that hls.js is no good for this channel).
    // Last resort: hand the stream to the host's own player if it has one.
    if (hosted && mhub.capabilities.includes('player') &&
        mhub.openPlayer({ url: a.c.url, headers: a.headers, name: a.c.name, logo: a.c.logo })) {
      closePlayer(true); return;
    }
    setMsg(explain(e));
  }
  function closePlayer(noResume) {
    clearTimeout(fTimer); dialEnd(false);
    const kept = !!adopted; // the shared stream stays connected and goes back to the preview
    if (adopted) releaseAdopted(); else stopFull();
    leaveBrowserFullscreen();
    active = null; setMsg(''); info.full = '';
    app.hidden = false;
    player.hidden = true;
    if (hosted) mhub.setImmersive(false);
    updateDepth();
    if (selBtn) { selBtn.scrollIntoView({ block: 'nearest' }); selBtn.focus(); }
    else if (lastFocus && lastFocus.focus) lastFocus.focus();
    if (kept) schedPlace(true);
    else if (noResume !== true && sel && viewName === 'browse') startPreview(sel, 1500); // the preview picks up again once the provider has released the stream
    refreshLog();
  }
  // Re-open the fullscreen stream for channel c after a change (other channel or other source): the current stream is
  // closed at once and the new one opens ZAP_WAIT ms later; changing again within that time only connects the last one.
  function reopenFull(c) {
    const a = adopted; adopted = '';
    if (a === 'hls') { pClose(); document.documentElement.classList.remove('pfull'); } // leave the shared stream
    stopFull();                                                                         // (native: closes the shared session too)
    pOn = false; active = { c, headers: headersFor(c) }; setMsg('Loading\u2026');
    clearTimeout(fTimer); fTimer = setTimeout(() => { if (!player.hidden && view[cur] === c) start(c); }, ZAP_WAIT);
  }
  function gotoIndex(i) { // jump to the i-th channel of the current list (arrows, bar buttons, channel list)
    if (!view.length) return;
    cur = (i + view.length) % view.length;
    const c = view[cur];
    c._exh = false; select(c, true); updateTitle(c); showBar(); reopenFull(c);
  }
  const zap = d => gotoIndex(cur + d); // Up / Down arrows, channel buttons
  function fSource(d) { // Left / Right arrows, source buttons
    const c = view[cur]; showBar();
    if (!c || !cycleSource(c, d)) return;
    updateTitle(c); reopenFull(c);
  }
  function fWrong() {
    const c = view[cur]; if (!c) return;
    markWrong(c); if (c.srcs && c.srcs.length > 1) fSource(1); else updateTitle(c);
  }
  // ---- Navigation bar (fullscreen) ----
  const fbar = $('#fbar');
  let barTimer = null, listOpen = false;
  // Line icons for the bar (24x24 viewBox, drawn with strokes so they follow the text colour).
  const IC = {
    play: '<path d="M7 5l12 7-12 7z"/>', pause: '<path d="M8 5v14M16 5v14"/>',
    soundOn: '<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16.5 8.5a5 5 0 010 7M19 6a8.5 8.5 0 010 12"/>',
    soundOff: '<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M17 9l5 6M22 9l-5 6"/>',
    heart: '<path d="M12 20s-7-4.6-9-9.2C1.7 7.4 3.6 4 7 4c2 0 3.5 1.1 5 3 1.5-1.9 3-3 5-3 3.4 0 5.3 3.4 4 6.8-2 4.6-9 9.2-9 9.2z"/>',
    up: '<path d="M5 15l7-7 7 7"/>', down: '<path d="M5 9l7 7 7-7"/>',
    left: '<path d="M15 5l-7 7 7 7"/>', right: '<path d="M9 5l7 7-7 7"/>',
    list: '<path d="M4 6h16M4 12h16M4 18h16"/>',
    exit: '<path d="M9 4H5a1 1 0 00-1 1v14a1 1 0 001 1h4"/><path d="M16 8l4 4-4 4M20 12H9"/>',
    flag: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>'
  };
  const icon = k => '<svg viewBox="0 0 24 24" aria-hidden="true">' + IC[k] + '</svg>';
  function guideFor(c) { // {now, next} programmes of a channel (now may be null when the next one has not started)
    const l = c.epgId && epg.get(c.epgId); if (!l) return null;
    const t = Date.now(), i = l.findIndex(p => p.end > t); if (i < 0) return null;
    const p = l[i], isNow = p.start <= t;
    return { now: isNow ? p : null, first: p, next: isNow ? l[i + 1] : null, t };
  }
  function renderBarEpg(c) { // programme now (time, title, minutes left, red progress bar) and what comes next
    const box = $('#fEpg'), g = guideFor(c);
    const nowRow = box.querySelector('.fnow'), bar = box.querySelector('.fprog'), nextRow = box.querySelector('.fnext');
    const put = (row, p, left) => {
      row.hidden = !p;
      if (!p) return;
      row.querySelector('.ft').textContent = fmt(p.start) + ' \u2013 ' + fmt(p.end);
      row.querySelector('.fn').textContent = p.title || '';
      const l = row.querySelector('.fl'); if (l) l.textContent = left || '';
    };
    if (!g) { put(nowRow, null); bar.hidden = true; put(nextRow, null); box.hidden = !epg.size; if (epg.size) { nowRow.hidden = false; nowRow.querySelector('.ft').textContent = ''; nowRow.querySelector('.fn').textContent = 'No guide data for this channel'; nowRow.querySelector('.fl').textContent = ''; } return; }
    box.hidden = false;
    if (g.now) {
      const mins = Math.max(1, Math.round((g.now.end - g.t) / 60000));
      put(nowRow, g.now, mins >= 90 ? Math.floor(mins / 60) + ' h ' + (mins % 60) + ' min left' : mins + ' min left');
      bar.hidden = false; bar.firstChild.style.width = Math.min(100, Math.max(0, (g.t - g.now.start) / (g.now.end - g.now.start) * 100)) + '%';
      put(nextRow, g.next);
    } else { put(nowRow, null); bar.hidden = true; put(nextRow, g.first); }
  }
  function updateBar(c) {
    if (!c) return;
    $('#fNum').textContent = c.dn || c.num || '';
    $('#fName').textContent = c.name;
    const multi = !!(c.srcs && c.srcs.length > 1);
    $('#fSrc').textContent = 'Stream #' + (multi ? (c.si + 1) + '/' + c.srcs.length : '1') + ' \u00b7 ' + hostOf(c.url) + (deadN(c.url) >= DEAD_AFTER ? ' \u00b7 \u26a0 failing' : '');
    renderBarEpg(c);
    const f = $('#fFav'); f.innerHTML = icon('heart'); f.classList.toggle('on', isFav(c));
    $('#fSrcPrev').innerHTML = icon('left'); $('#fSrcNext').innerHTML = icon('right'); $('#fWrong').innerHTML = icon('flag');
    $('#fChPrev').innerHTML = icon('up'); $('#fChNext').innerHTML = icon('down'); $('#fListBtn').innerHTML = icon('list'); $('#fExit').innerHTML = icon('exit');
    updateCtl();
    for (const id of ['#fSrcPrev', '#fSrcNext', '#fWrong']) $(id).disabled = !multi;
    if (listOpen) buildList();
  }
  function showBar() { // show the bar and hide it again after a few seconds (not while the channel list is open)
    fbar.hidden = false; fbar.classList.remove('hide');
    clearTimeout(barTimer);
    if (!listOpen) barTimer = setTimeout(() => fbar.classList.add('hide'), 4500);
  }
  function buildList() { // channels of the current list (group + search), a window around the current one
    const box = $('#fList'), lo = Math.max(0, cur - 150), hi = Math.min(view.length, cur + 150);
    box.textContent = '';
    for (let i = lo; i < hi; i++) {
      const c = view[i], b = mk('button', i === cur ? 'cur' : '', (c.dn || c.num) + '  ' + c.name);
      b.onclick = e => { e.stopPropagation(); toggleList(false); if (i !== cur) gotoIndex(i); };
      box.append(b);
    }
    const here = box.querySelector('.cur'); if (here) here.scrollIntoView({ block: 'center' });
  }
  function toggleList(on) {
    listOpen = on === undefined ? !listOpen : on;
    $('#fList').hidden = !listOpen;
    if (listOpen) buildList();
    showBar();
  }
  $('#fSrcPrev').onclick = () => fSource(-1);
  $('#fSrcNext').onclick = () => fSource(1);
  $('#fWrong').onclick = fWrong;
  $('#fChPrev').onclick = () => zap(-1);
  $('#fChNext').onclick = () => zap(1);
  $('#fListBtn').onclick = () => toggleList();
  // Pause / sound / exit. The element that shows the picture is the preview's (pv) when the preview stream was enlarged, else #video.
  const fEl = () => adopted === 'hls' ? pv : video;
  const nativeFull = () => !!sid && (adopted === 'native' || (!adopted && document.documentElement.classList.contains('native')));
  function isPaused() { return nativeFull() ? nPaused : fEl().paused; }
  function updateCtl() {
    const p = isPaused();
    $('#fPause').innerHTML = icon(p ? 'play' : 'pause'); $('#fPause').title = p ? 'Play (Space)' : 'Pause (Space)';
    $('#fSound').innerHTML = icon(soundOn ? 'soundOn' : 'soundOff'); $('#fSound').title = soundOn ? 'Mute (M)' : 'Unmute (M)';
  }
  function togglePause() {
    if (nativeFull()) { nPaused = !nPaused; vsend(sid, nPaused ? 'pause' : 'play'); }
    else { const el = fEl(); if (el.paused) { const q = el.play(); if (q && q.catch) q.catch(() => {}); } else el.pause(); }
    updateCtl(); showBar();
  }
  function applySound() { // push the sound state to whatever is playing now
    for (const el of [pv, video]) { el.muted = !soundOn; el.volume = 1; }
    if (sid) vsend(sid, 'muted', { m: !soundOn });
    if (pSid) vsend(pSid, 'muted', { m: !soundOn });
  }
  function toggleSound() {
    soundOn = !soundOn; autoMuted = false; kv.set('sound', soundOn ? '1' : '0');
    applySound(); updateCtl(); showBar(); refreshLog();
  }
  // The browser may start a stream muted (autoplay rule); the first click or key press gives the sound back.
  for (const t of ['pointerdown', 'keydown']) addEventListener(t, () => { if (autoMuted && soundOn) { autoMuted = false; applySound(); refreshLog(); } }, true);
  for (const el of [pv, video]) for (const t of ['pause', 'play', 'playing']) el.addEventListener(t, () => { if (!player.hidden) updateCtl(); });
  $('#fPause').onclick = togglePause;
  $('#fSound').onclick = toggleSound;
  $('#fExit').onclick = () => closePlayer();
  // Channel by number: type digits (number row or keypad) while watching; the channel of that number in the current list
  // is shown under the digits and opens after 1.5 s of no typing, or at once with Enter. Esc cancels, Backspace deletes a digit.
  let dial = '', dialTimer = null;
  const dialActive = () => dial !== '';
  function findByNumber(n) { return view.findIndex(c => String(c.dn || c.num) === String(n)); }
  function dialShow() {
    const box = $('#fDial'), i = findByNumber(Number(dial));
    box.hidden = false; box.classList.toggle('none', i < 0);
    box.querySelector('b').textContent = dial;
    box.querySelector('small').textContent = i < 0 ? 'No channel ' + Number(dial) : view[i].name;
  }
  function dialEnd(go) {
    clearTimeout(dialTimer); dialTimer = null;
    const n = Number(dial); dial = '';
    $('#fDial').hidden = true;
    if (!go) return;
    const i = findByNumber(n);
    if (i >= 0 && i !== cur) gotoIndex(i);
  }
  function dialKey(e) { // returns true when the key was used
    if (e.ctrlKey || e.altKey || e.metaKey) return false;
    if (/^[0-9]$/.test(e.key) && e.target.tagName !== 'INPUT') {
      if (dial.length >= 5) dial = '';
      dial += e.key; dialShow(); showBar();
      clearTimeout(dialTimer); dialTimer = setTimeout(() => dialEnd(true), 1500);
      return true;
    }
    if (!dialActive()) return false;
    if (e.key === 'Enter') { dialEnd(true); return true; }
    if (e.key === 'Escape') { dialEnd(false); return true; }
    if (e.key === 'Backspace') {
      dial = dial.slice(0, -1);
      if (!dial) dialEnd(false); else { dialShow(); clearTimeout(dialTimer); dialTimer = setTimeout(() => dialEnd(true), 1500); }
      return true;
    }
    return false;
  }
  $('#fFav').onclick = () => { const c = view[cur]; if (!c) return; toggleFav(c); $('#fFav').classList.toggle('on', isFav(c)); updateGroupCounts(); showBar(); };
  player.addEventListener('mousemove', showBar);
  player.addEventListener('pointerdown', showBar);
  // Preview: choose another source of a merged channel
  $('#psPrev').onclick = () => { const c = sel; if (c && cycleSource(c, -1)) { updatePsrc(); startPreview(c, ZAP_WAIT); } };
  $('#psNext').onclick = () => { const c = sel; if (c && cycleSource(c, 1)) { updatePsrc(); startPreview(c, ZAP_WAIT); } };
  $('#psBad').onclick = () => { const c = sel; if (!c) return; markWrong(c); if (cycleSource(c, 1)) { updatePsrc(); startPreview(c, ZAP_WAIT); } };

  // Events from the host (mhub emits 'mhubupdate' with detail.kind = device | lock | video):
  // device insets, whether playback is switched off, native player state.
  addEventListener('mhubupdate', e => {
    const d = e.detail;
    if (d.kind === 'device') { applyInsets(); schedPlace(true); return; }
    if (d.kind === 'lock') { playbackOff = d.locked || d.playback === false; return; }
    if (d.kind !== 'video') return;
    if (pSid && d.sid === pSid) { onNativePreview(d); return; }
    if (d.sid !== sid) return;
    if (d.ev === 'frame') { document.documentElement.classList.add('native'); setMsg(''); if (active) { info.full = active.c.name + ' \u00b7 playing (native)'; refreshLog(); } }
    else if (d.ev === 'playing') { setMsg(''); if (active) fullPlaying(active.c); nPaused = false; vsend(sid, 'muted', { m: !soundOn }); updateCtl(); }
    else if (d.ev === 'pause') { nPaused = true; updateCtl(); }
    else if (d.ev === 'fullscreen' && !d.on && adopted === 'native') closePlayer(); // the host left fullscreen (title bar, shortcut)
    else if (d.ev === 'waiting') setMsg('Loading\u2026');
    else if (d.ev === 'error') {
      const m = d.message || 'unknown error';
      if (active && fullNext(active.c, m)) return;
      setMsg('Playback failed: ' + m); info.err = 'Native player: ' + m; if (active) markRow(active.c); refreshLog();
    }
  });

