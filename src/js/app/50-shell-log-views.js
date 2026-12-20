// [src/js/app] 50-shell-log-views.js: shell, Log text, views. Part of ONE closure (joined by build.js), see README.md.
  // ---------- Top bar, status chip, log ----------
  function stateText() {
    if (st.playlist === 'idle') return 'No playlist';
    if (st.playlist === 'loading') return 'Loading playlist\u2026';
    if (st.playlist === 'fail') return 'Playlist failed';
    if (st.epg === 'loading') return 'Loading EPG\u2026';
    if (st.epg === 'fail') return 'Ready \u00b7 EPG failed';
    return 'Ready';
  }
  function logText() {
    const L = [];
    const dev = hosted && mhub.device ? mhub.device : null;
    L.push('My Web IPTV Player v' + VERSION);
    L.push('State: ' + stateText());
    L.push('');
    L.push(view.length + ' of ' + channels.length + ' channels \u00b7 ' + (info.epg || 'EPG: -'));
    L.push('Sort: ' + (sortMode === 'az' ? 'alphabetical' : 'playlist order') + ' \u00b7 Search: ' + (query.trim() ? JSON.stringify(query.trim()) : '-') + (/^\/.+\/$/.test(query.trim()) ? ' (raw regex)' : ' (fuzzy)'));
    L.push('Favorites: ' + favCount() + ' channels \u00b7 Starred groups: ' + (starred.size ? [...starred].join(', ') : '-'));
    L.push('');
    L.push('Playlist: ' + (cfg.name || '-') + (cfg.url ? ' (' + hostOf(cfg.url) + ')' : cfg.local ? ' (local ' + (cfg.local === 'file' ? 'file link' : 'copy') + ': ' + (cfg.fname || '') + ')' : ''));
    L.push('Playlist status: ' + (info.playlist || '-'));
    const eu = cfg.epg || playlistEpg;
    const eus = epgUrlList(eu);
    L.push('EPG source' + (eus.length > 1 ? 's (' + eus.length + ')' : '') + ': ' + (eus.length ? eus.map(hostOf).join(', ') + (cfg.epg ? '' : ' (from playlist)') : 'none'));
    L.push('Stream user-agent: ' + (cfg.ua ? cfg.ua : '(not set)') + ' \u00b7 referer: ' + (cfg.referer ? 'set' : '(not set)'));
    L.push('Automatic player switch: ' + (autoEng ? 'on' : 'off') + (autoEng ? ' \u00b7 remembered for ' + engMem.size + ' channels' + (sel && engMem.get(favKey(sel)) ? ' (this channel: ' + engMem.get(favKey(sel)) + ')' : '') : ''));
    L.push('Sound: ' + (soundOn ? 'on' : 'off') + (autoMuted ? ' (browser started the stream muted; click or press a key to unmute)' : ''));
    L.push('Preview engine: ' + (nativePrev() ? 'native (host player)' : 'web (hls.js)'));
    L.push('Preview: ' + (info.preview || '-'));
    L.push('Duplicates: ' + (mergeDup ? (allCh.length - channels.length) + ' sources merged' : 'merging off') + ' \u00b7 Failing sources: ' + [...deadMap.values()].filter(d => d.n >= DEAD_AFTER).length + (hideDead ? ' (hidden)' : ''));
    if (activeId) L.push('Remembered hls.js routes: ' + routeMem.size + ' channels' + (sel && routeMem.get(favKey(sel)) ? ' \u00b7 this channel: ' + routeMem.get(favKey(sel)) : '') + (playlistRoute ? ' \u00b7 playlist default: ' + playlistRoute : ''));
    if (info.tries.length) L.push('Preview attempts (this channel): ' + info.tries.join(' | '));
    L.push(nativePrev() ? 'Preview placement: ' + (info.pgeo || '-') : 'Preview route: ' + (pEng.route() || '-'));
    L.push('Fullscreen: ' + (info.full || '-'));
    L.push('Last error: ' + (info.err || '-'));
    if (info.note) L.push('Note: ' + info.note);
    L.push('');
    L.push('Host: ' + (hosted ? 'mHub app/browser' : 'plain browser'));
    if (dev) {
      L.push('Platform: ' + dev.platform + (dev.isTV ? ' (TV)' : ''));
      L.push('Capabilities: ' + ((mhub.capabilities || []).join(', ') || '-'));
      if (dev.insets) L.push('Insets: top ' + dev.insets.top + ', bottom ' + dev.insets.bottom);
    }
    L.push('Viewport: ' + innerWidth + 'x' + innerHeight);
    L.push('User agent: ' + navigator.userAgent);
    return L.join('\n');
  }
  function refreshLog() { if (!vLog.hidden) $('#logText').textContent = logText(); }
  function renderTop() {
    const t = stateText();
    $('#stateText').textContent = t;
    $('#dot').className = /Loading/.test(t) ? 'load' : (/failed|No playlist/.test(t) ? 'bad' : 'ok');
    $('#curName').textContent = cfg.name || '\u2014';
    const parts = [];
    if (channels.length) parts.push(channels.length + ' channels');
    if (epgMatched) parts.push('EPG ' + epgMatched);
    $('#curInfo').textContent = parts.length ? '\u00b7 ' + parts.join(' \u00b7 ') : '';
    refreshLog();
  }
  const tickClock = () => { $('#clock').textContent = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); };

  // ---------- Views, rail, back handling ----------
  const depth = () => !player.hidden ? 1 : (viewName !== 'browse' && lists.length ? 1 : 0);
  const updateDepth = () => { if (hosted) mhub.setBackHandler(depth()); };
  function syncRail() {
    $('#rAll').classList.toggle('on', viewName === 'browse' && group === '');
    $('#rFav').classList.toggle('on', viewName === 'browse' && group === FAV);
    $('#rSet').classList.toggle('on', viewName === 'setup' || viewName === 'edit');
    $('#rSettings').classList.toggle('on', viewName === 'settings');
    $('#rLog').classList.toggle('on', viewName === 'log');
  }
  function screen(w) { // 'browse' | 'setup' (manage playlists) | 'settings' | 'edit' | 'log'
    const was = viewName;
    viewName = w;
    vBrowse.hidden = w !== 'browse'; setup.hidden = w !== 'setup'; vSettings.hidden = w !== 'settings'; edit.hidden = w !== 'edit'; vLog.hidden = w !== 'log';
    syncRail();
    if (w === 'log') refreshLog();
    // the preview only plays while the channel browser is on screen
    if (w !== 'browse' && was === 'browse') { clearTimeout(pTimer); pClose(); setPMsg(''); }
    else if (w === 'browse' && was !== 'browse' && sel && player.hidden) startPreview(sel, 1000);
    updateDepth();
  }
  function back() {
    if (!player.hidden) closePlayer();
    else if (viewName === 'edit') { if (lists.length) showManager(); }
    else if (viewName === 'setup' || viewName === 'settings' || viewName === 'log') { if (lists.length) screen('browse'); }
    updateDepth();
  }
  addEventListener('mhubback', back);

