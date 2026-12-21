// [src/js/app] 80-load-groups-list.js: loading playlists, groups and channel list. Part of ONE closure (joined by build.js), see README.md.
  // ---------- Loading the playlist ----------
  function resetState() { // clears everything that belongs to the previously shown playlist
    epgToken++;
    if (epgWorker) { epgWorker.terminate(); epgWorker = null; }
    clearTimeout(pTimer); pClose(); setPMsg(''); info.preview = '';
    sel = null; selBtn = null; rowBtns = new Map(); nowEls = [];
    channels = []; allCh = []; sorted = []; view = []; starred = new Set();
    epg = new Map(); epgNames = new Map(); epgIds = new Map(); epgMatched = 0; playlistEpg = '';
    st.epg = 'idle'; info.epg = ''; info.playlist = '';
    group = ''; query = ''; $('#q').value = ''; limit = 200; updateFilterBtn();
    $('#list').textContent = ''; $('#groups').textContent = ''; groupBtns = new Map();
    $('#gTitle').textContent = 'All channels'; $('#gCount').textContent = '';
    updatePreviewInfo(); renderEpgPanel(); updateScope();
  }
  function setListMsg(t) { const l = $('#list'); l.textContent = ''; l.append(mk('div', 'empty', t)); }
  // Fetches the active playlist (mhub.fetch = no CORS), parses it, builds the groups, then starts
  // the EPG load in the background. `loadToken` drops results of an older, superseded load.
  // Text of a local playlist: read again from the linked file (desktop) or taken from the copy kept in this app.
  async function localText(c) {
    if (c.local === 'copy') {
      const t = await idbGet('pl:' + c.id);
      if (typeof t !== 'string' || !t) throw new Error('The stored copy of this playlist is gone. Choose the file again (Manage playlists > Edit).');
      return t;
    }
    const h = await idbGet('fh:' + c.id);
    const copy = async () => { const t = await idbGet('pl:' + c.id); return typeof t === 'string' && t ? t : null; }; // saved when the file was chosen
    if (!h || typeof h.getFile !== 'function') {
      const t = await copy(); if (t) { info.note = 'The link to the file is gone: showing the saved copy. Choose the file again to link it.'; return t; }
      throw new Error('The link to this playlist file is gone. Choose the file again (Manage playlists > Edit).');
    }
    let perm = 'prompt', why = '';
    try { perm = await h.queryPermission({ mode: 'read' }); if (perm !== 'granted') perm = await h.requestPermission({ mode: 'read' }); } catch (e) { why = ', ' + ((e && e.name) || 'error'); }
    if (perm !== 'granted') {
      const t = await copy();
      if (perm === 'denied' && !noLink) { noLink = true; kv.set('nolink', '1'); } // linking files cannot work here: from now on a chosen file is stored as a copy
      if (t) { info.note = 'The host did not allow access to the file (' + perm + why + '): showing the saved copy. ' + (perm === 'denied' ? 'This host does not allow linked files: choose the file again to update the copy.' : 'Reload asks again.'); return t; }
      const e = new Error('Allow access to the file "' + (c.fname || h.name) + '" to load this playlist.'); e.needPerm = h; throw e;
    }
    let f;
    try { f = await h.getFile(); } catch (e) {
      const t = await copy(); if (t) { info.note = 'The file cannot be read (' + ((e && e.name) || 'error') + '): showing the saved copy.'; return t; }
      throw new Error('The file "' + (c.fname || h.name) + '" cannot be read (moved or deleted?). Choose it again (Manage playlists > Edit).');
    }
    info.note = '';
    return f.text();
  }
  async function load() {
    const my = ++loadToken;
    const pid = activeId;
    playlistRoute = (await kv.get('route:' + pid)) || '';
    routeMem = new Map(Object.entries(parse(await kv.get('rt:' + pid), {}) || {}));
    engMem = new Map(Object.entries(parse(await kv.get('eng:' + pid), {}) || {}));
    playerMode = (await kv.get('pmode:' + pid)) === 'hls' ? 'hls' : 'native';
    updatePlayerBtn();
    resetState();
    if (!cfg.url && !cfg.local) { st.playlist = 'idle'; renderTop(); if (lists.length) showManager(); else showEdit(null); return; }
    st.playlist = 'loading'; info.playlist = 'Loading playlist\u2026'; renderTop();
    screen('browse');
    $('#note').hidden = hosted;
    setListMsg('Loading playlist\u2026');
    try {
      let text, base;
      if (cfg.local) {
        text = await localText(cfg); base = undefined; // (relative entries cannot be resolved without an address)
        if (!/#EXTINF/i.test(text)) throw new Error('That file is not a channel playlist (no #EXTINF lines found)');
      } else {
        const res = await mhub.fetch(cfg.url);
        if (!res.ok) throw new Error('Playlist HTTP ' + res.status);
        text = await res.text(); base = res.url || cfg.url;
      }
      if (my !== loadToken) return;
      const chs = parseM3U(text, base);
      if (!chs.length) throw new Error('No channels found in the playlist');
      chs.forEach((c, i) => { c.num = i + 1; c._n = fold(c.name); });
      const sg = parse(await kv.get('sg:' + pid), []);
      if (my !== loadToken) return;
      starred = new Set(Array.isArray(sg) ? sg : []);
      chs.forEach(c => { c.url0 = c.url; c.headers0 = c.headers; }); // original source of every entry (merging changes c.url)
      deadMap = new Map(Object.entries(parse(await kv.get('dead:' + pid), {}) || {}));
      srcPref = new Map(Object.entries(parse(await kv.get('sp:' + pid), {}) || {}));
      if (my !== loadToken) return;
      allCh = chs;
      channels = mergeDup ? mergeChannels(allCh) : allCh;
      migrateFavs();
      buildSorted();
      group = favCount() ? FAV : ''; // start on the Favorites group (All channels if there are no favorites yet)
      st.playlist = 'ok'; info.playlist = channels.length + ' channels loaded' + (channels.length < allCh.length ? ' (' + (allCh.length - channels.length) + ' duplicate sources merged)' : '');
      buildGroups(); render(); renderTop();
      const first = $('#list .ch'); if (first) first.focus();
      loadEpg(); // in the background; uses the saved guide when it is fresh
    } catch (e) {
      if (my !== loadToken) return;
      channels = []; allCh = []; sorted = [];
      st.playlist = 'fail';
      info.playlist = 'Could not load playlist: ' + explain(e); info.err = info.playlist;
      setListMsg(info.playlist);
      if (e && e.needPerm) { // the browser wants a click before it reads the file again
        const b = mk('button', 'ch', 'Allow access to the file');
        b.onclick = async () => { let p = 'denied'; try { p = await e.needPerm.requestPermission({ mode: 'read' }); } catch (x) {} if (p === 'granted') load(); else setListMsg('Access to the file was not allowed.'); };
        $('#list').append(b); b.focus();
      }
      renderTop();
    }
  }

  // ---------- Groups and channel list ----------
  const groupMatch = c => group === '' ? true : group === FAV ? isFav(c) : group === NOGROUP ? !c.group : c.group === group;
  const favCount = () => { let n = 0; for (const c of channels) if (isFav(c) && !hid(c)) n++; return n; };
  function markGroup() { for (const [k, v] of groupBtns) v.b.classList.toggle('on', k === group); }
  function setGroup(g) {
    group = g; limit = 200; markGroup(); syncRail(); render();
    $('#list').scrollTop = 0;
  }
  function toggleStar(g) { // star or un-star a group; starred groups sit at the top, below Favorites
    starred.has(g) ? starred.delete(g) : starred.add(g);
    kv.set('sg:' + activeId, JSON.stringify([...starred]));
    buildGroups();
    const x = groupBtns.get(g); if (x && x.gs) x.gs.focus();
    refreshLog();
  }
  function buildGroups() {
    const box = $('#groups'); box.textContent = ''; groupBtns = new Map();
    const counts = new Map(); let ungrouped = 0;
    for (const c of channels) { if (c.group) counts.set(c.group, (counts.get(c.group) || 0) + 1); else ungrouped++; }
    // order: All channels, Favorites, starred groups, the other groups, Ungrouped
    const items = [['', 'All channels', channels.length, false], [FAV, FAV + ' Favorites', favCount(), false]];
    const names = [...counts.keys()];
    for (const g of names) if (starred.has(g)) items.push([g, g, counts.get(g), true]);
    for (const g of names) if (!starred.has(g)) items.push([g, g, counts.get(g), true]);
    if (ungrouped && counts.size) items.push([NOGROUP, 'Ungrouped', ungrouped, false]);
    const frag = document.createDocumentFragment();
    for (const [key, label, n, canStar] of items) {
      const row = mk('div', 'grow');
      const b = mk('button', 'grp');
      const s = mk('small', '', 'Total : ' + n); // updateGroupCounts() adds "/<matched>" in green
      b.append(mk('span', '', label), s);
      b.onclick = () => setGroup(key);
      row.append(b);
      let gs = null;
      if (canStar) {
        gs = mk('button', 'gstar', starred.has(key) ? '\u2605' : '\u2606');
        gs.title = starred.has(key) ? 'Un-star group' : 'Star group';
        gs.onclick = () => toggleStar(key);
        row.append(gs);
      }
      groupBtns.set(key, { b, s, gs });
      frag.append(row);
    }
    box.append(frag);
    updateGroupCounts();
    markGroup(); syncRail();
  }
  // Writes "Total : 22/20" on every group button: 22 channels, 20 of them with guide data (green).
  // The "/20" part only appears once a guide is loaded. Called after the groups are built, when the guide
  // changes (epgDone) and when favorites change.
  function updateGroupCounts() {
    const t = new Map(), e = new Map();
    const add = (k, c) => { t.set(k, (t.get(k) || 0) + 1); if (c.epgId) e.set(k, (e.get(k) || 0) + 1); };
    for (const c of channels) {
      if (hid(c)) continue;
      add('', c);
      add(c.group || NOGROUP, c);
      if (isFav(c)) add(FAV, c);
    }
    const haveEpg = epg.size > 0;
    for (const [k, x] of groupBtns) {
      x.s.textContent = 'Total : ' + (t.get(k) || 0);
      if (haveEpg) { x.s.append('/'); x.s.append(mk('span', 'eg', String(e.get(k) || 0))); }
    }
  }
  // Channel name match, or a programme (on now / in the next 3h) matching title or description.
  // `m` is a tester made by makeMatcher (null = no search).
  function matches(c, m) {
    c._hit = null;
    if (!m) return true;
    if (epg.size && c.epgId) {
      const t = Date.now(), until = scope === 'soon' ? t + 3 * 3600e3 : t;
      for (const p of epg.get(c.epgId) || []) {
        if (p.start > until) break;
        if (p.end > t && (m(fold(p.title)) || m(fold(p.desc)))) { c._hit = p; break; }
      }
    }
    return c._hit !== null || m(c._n || (c._n = fold(c.name)));
  }
  function render() {
    const m = makeMatcher(query);
    const src = sortMode === 'az' ? sorted : channels; // alphabetical (default) or playlist order
    const base = src.filter(c => groupMatch(c) && !hid(c));               // every channel of the selected group, in order
    base.forEach((c, i) => { c.dn = i + 1; });         // numbers count inside the group, from 1 (searching does not renumber)
    view = base.filter(c => matches(c, m));
    const list = $('#list'); list.textContent = ''; nowEls = []; rowBtns = new Map(); selBtn = null;
    const frag = document.createDocumentFragment();
    view.slice(0, limit).forEach(c => {
      const row = mk('div', 'row');
      const b = mk('button', 'ch');
      if (c.logo) {
        const im = new Image(); im.src = c.logo; im.loading = 'lazy'; im.referrerPolicy = 'no-referrer';
        im.onerror = () => im.remove(); b.append(im);
      }
      const t = mk('div', 'txt');
      const nw = mk('span', 'now', nowText(c));
      t.append(mk('span', 'nm', c.name), nw); b.append(t, mk('span', 'num', String(c.dn)));
      if (chTags(c)) t.append(mk('span', 'tagx', chTags(c)));
      if (isDead(c)) row.classList.add('dead');
      nowEls.push({ el: nw, c });
      rowBtns.set(c, b);
      if (c === sel) { b.classList.add('sel'); selBtn = b; }
      b.onclick = () => { if (sel === c) openFull(c); else select(c); }; // first press previews, second goes fullscreen
      const s = mk('button', 'heart', isFav(c) ? '\u2665' : '\u2661'); s.title = 'Favorite';
      s.onclick = () => {
        toggleFav(c);
        s.textContent = isFav(c) ? '\u2665' : '\u2661';
        updateGroupCounts();
      };
      row.append(b, s); frag.append(row);
    });
    if (view.length > limit) {
      const more = mk('button', '', 'Show more (' + (view.length - limit) + ')');
      more.onclick = () => { const old = limit; limit += 200; render(); const r = $('#list').querySelectorAll('.ch')[old]; if (r) r.focus(); };
      frag.append(more);
    }
    if (!view.length && channels.length) frag.append(mk('div', 'empty', group === FAV && !query.trim() ? 'No favorites yet. Use the heart next to a channel.' : 'No channels match.'));
    list.append(frag);
    $('#gTitle').textContent = group === '' ? 'All channels' : group === FAV ? 'Favorites' : group === NOGROUP ? 'Ungrouped' : group;
    $('#gCount').textContent = view.length + (view.length !== base.length ? ' / ' + base.length : '');
    refreshLog();
  }

