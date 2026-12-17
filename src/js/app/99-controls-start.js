// [src/js/app] 99-controls-start.js: controls, host events, startup. Part of ONE closure (joined by build.js), see README.md.
  // ---------- Controls ----------
  $('#rAll').onclick = () => { applyQuery(''); screen('browse'); setGroup(''); };
  $('#rFav').onclick = () => { screen('browse'); setGroup(FAV); };
  $('#rReload').onclick = load;
  // Manage playlists (rail button and the list bar on top) toggles the panel: a second press goes back to the channels.
  const toggleManager = () => { if (viewName === 'setup' && lists.length) screen('browse'); else showManager(); };
  $('#rSet').onclick = toggleManager;
  $('#rSettings').onclick = () => { if (viewName === 'settings') screen('browse'); else showSettings(); }; // toggles like the others
  $('#rLog').onclick = () => screen('log');
  $('#rPlayer').onclick = () => { // toggle native <-> hls.js, remember it for this playlist, restart the preview
    playerMode = useNative() ? 'hls' : 'native';
    if (activeId) kv.set('pmode:' + activeId, playerMode);
    winMap.clear(); updatePlayerBtn();
    if (sel && viewName === 'browse') startPreview(sel, 1000); else { pClose(); }
    refreshLog();
  };
  $('#curList').onclick = toggleManager;
  // Search is applied on demand (Enter or the filter button), not on every keystroke: the button shows a magnifier
  // while the text differs from the applied filter and turns into a clear (x) button once it is applied.
  const ICON_SEARCH = '<svg viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5 21 21"/></svg>';
  const ICON_CLEAR = '<svg viewBox="0 0 24 24"><path d="M5 5l14 14M19 5 5 19"/></svg>';
  function updateFilterBtn() {
    const b = $('#apply'); if (!b) return;
    const applied = !!query.trim() && $('#q').value.trim() === query.trim();
    b.innerHTML = applied ? ICON_CLEAR : ICON_SEARCH;
    b.classList.toggle('on', applied);
    b.title = b.ariaLabel = applied ? 'Clear search' : 'Apply filter';
  }
  function applyQuery(text) { // set the filter (also used by the host's search box and by "All")
    query = text; $('#q').value = text; limit = 200; render(); updateFilterBtn();
  }
  $('#q').oninput = e => { if (!e.target.value && query) applyQuery(''); else updateFilterBtn(); }; // emptying the box clears the filter
  $('#q').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); applyQuery($('#q').value); } };
  $('#apply').onclick = () => { if ($('#apply').classList.contains('on')) applyQuery(''); else applyQuery($('#q').value); };
  updateFilterBtn();
  $('#sort').onclick = () => {
    sortMode = sortMode === 'az' ? 'pl' : 'az';
    kv.set('sort', sortMode);
    updateSortBtn(); limit = 200; render();
    $('#list').scrollTop = 0;
  };
  $('#scope').onclick = () => { scope = scope === 'now' ? 'soon' : 'now'; updateScope(); if (query.trim()) render(); };
  $('#epgRefresh').onclick = () => {
    if (channels.length) { screen('browse'); loadEpg(true); } else load();
  };
  $('#logCopy').onclick = async () => {
    const t = logText();
    try { await navigator.clipboard.writeText(t); $('#logCopy').textContent = 'Copied'; }
    catch (e) {
      const r = document.createRange(); r.selectNodeContents($('#logText'));
      const s = getSelection(); s.removeAllRanges(); s.addRange(r);
      $('#logCopy').textContent = 'Selected, copy it manually';
    }
    setTimeout(() => { $('#logCopy').textContent = 'Copy'; }, 2500);
  };
  if (hosted) mhub.setSearch({
    placeholder: 'Search Channels & Program Guide',
    onQuery: q => { if (viewName !== 'browse') screen('browse'); applyQuery(q); }
  });

  // Clock, "now" labels, guide panel and fullscreen title stay current; the guide refreshes every 6 hours
  // (not while a channel is open fullscreen).
  tickClock(); setInterval(tickClock, 10000);
  setInterval(() => { updateNowEls(); renderEpgPanel(); if (active) updateTitle(active.c); schedPlace(); }, 30000);
  setInterval(() => { if (channels.length && player.hidden) loadEpg(true); }, 6 * 3600e3);

  // D-pad: arrow keys move focus spatially; Back closes the player or goes up one screen.
  addEventListener('keydown', e => {
    if (!player.hidden && dialKey(e)) { e.preventDefault(); return; } // typing a channel number in fullscreen
    const isBack = ['Escape', 'GoBack', 'BrowserBack', 'XF86Back'].includes(e.key) ||
      [10009, 461].includes(e.keyCode) ||
      (e.key === 'Backspace' && !/INPUT/.test(e.target.tagName));
    if (isBack && depth() > 0) { e.preventDefault(); back(); return; }
    if (!player.hidden) { // fullscreen keys: Up/Down = channel, Left/Right = source, Enter = channel list
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); zap(e.key === 'ArrowUp' ? -1 : 1); return; }
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); fSource(e.key === 'ArrowLeft' ? -1 : 1); return; }
      if (e.target.tagName !== 'BUTTON' && (e.key === ' ' || e.key === 'p' || e.key === 'P')) { e.preventDefault(); togglePause(); return; }
      if (e.key === 'm' || e.key === 'M') { e.preventDefault(); toggleSound(); return; }
      if (e.key === 'Enter' && e.target.tagName !== 'BUTTON') { e.preventDefault(); toggleList(); return; }
      showBar();
    }
    const dirs = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const d = dirs[e.key]; if (!d) return;
    if (e.target.tagName === 'INPUT' && d[1] === 0) return; // keep caret movement
    const root = !player.hidden ? player : app;
    const els = [...root.querySelectorAll('button,input')].filter(el => !el.disabled && el.getClientRects().length);
    const here = els.includes(document.activeElement) ? document.activeElement : null;
    if (!here) { if (els[0]) { e.preventDefault(); els[0].focus(); } return; }
    const r = here.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    let best = null, bs = Infinity;
    for (const el of els) {
      if (el === here) continue;
      const b = el.getBoundingClientRect();
      const dx = b.left + b.width / 2 - cx, dy = b.top + b.height / 2 - cy;
      const along = dx * d[0] + dy * d[1]; if (along <= 1) continue;
      const score = along + Math.abs(dx * d[1] - dy * d[0]) * 2;
      if (score < bs) { bs = score; best = el; }
    }
    if (best) { e.preventDefault(); best.focus(); best.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
  });

  // ---------- Go ----------
  // Startup order: first paint of the chrome, then load() fetches the active playlist; load()
  // calls loadEpg() when the playlist is ready. Any startup exception shows in the red box.
  updateSortBtn();
  renderTop();
  renderEpgPanel();
  updatePreviewInfo();
  load();
})().catch(e => window.__boot.err('Startup: ' + ((e && e.message) || e)));
